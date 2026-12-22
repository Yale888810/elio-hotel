import { randomBytes } from "node:crypto";
import type { Booking, Prisma, StayExtension } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { bookingOption, type StayCode } from "@/modules/catalog/settings";
import { quotedRate } from "@/modules/pricing/pricing";
import { audit, queueAccess } from "@/modules/operations/audit";
import type { Receipt } from "@/modules/payments/settlement";
import { expireRoom, lockRoom } from "./holds";
import { surchargeFor } from "./prices";
import { holdDeadline, localParts, MINUTE } from "./time";

export async function extensionQuote(tx: Prisma.TransactionClient, booking: Booking, code: StayCode) {
  if (bookingOption(booking.package)) throw new Problem("INVALID_STATE", 409);
  if (bookingOption(code)) throw new Problem("INVALID_INPUT", 422);
  const config = await tx.stayPackage.findUnique({ where: { branchId_code: { branchId: booking.branchId, code } } });
  if (!config) throw new Problem("NOT_FOUND", 404);
  const room = await tx.room.findUniqueOrThrow({ where: { id: booking.roomId }, include: { roomType: { include: { rates: true } } } });
  const date = localParts(booking.endAt).date;
  const price = quotedRate(room.roomType.rates, code, date).amount + await surchargeFor(tx, date);
  return { amount: price, endAt: new Date(+booking.endAt + config.durationMinutes * MINUTE) };
}

export async function holdExtension(target: Booking, code: StayCode, expectedAmount: number, version: number) {
  try {
    return await db().$transaction(async (tx) => {
      await lockRoom(tx, target.roomId);
      const now = new Date();
      const booking = await tx.booking.findUniqueOrThrow({ where: { id: target.id }, include: { occupancy: true } });
      if (booking.version !== version || booking.roomId !== target.roomId) throw new Problem("VERSION_CONFLICT", 409);
      if (booking.status !== "PAID" || booking.stayStatus === "CHECKED_OUT" || !booking.occupancy?.active || now >= booking.endAt) {
        throw new Problem("INVALID_STATE", 409);
      }
      await expireRoom(tx, booking.roomId, now);
      const quote = await extensionQuote(tx, booking, code);
      if (quote.amount !== expectedAmount) throw new Problem("QUOTE_CHANGED", 409);
      const prior = await tx.stayExtension.findFirst({ where: { bookingId: booking.id, status: "HELD" } });
      if (prior) {
        if (+prior.newEnd !== +quote.endAt || prior.amount !== quote.amount) throw new Problem("INVALID_STATE", 409);
        return prior;
      }
      const startAt = booking.occupancy.blockedTo;
      const blockedTo = new Date(+quote.endAt + (+startAt - +booking.endAt));
      const hold = await tx.stayExtension.create({
        data: {
          bookingId: booking.id, originalEnd: booking.endAt, newEnd: quote.endAt, amount: quote.amount,
          expiresAt: holdDeadline(now, booking.endAt), paymentCode: "ELIX" + randomBytes(8).toString("hex").toUpperCase(),
          occupancy: { create: { roomId: booking.roomId, kind: "EXTENSION", startAt, endAt: blockedTo, blockedTo } },
        },
      });
      await audit(tx, "extension.held", booking.id, undefined, { extension: hold.id });
      return hold;
    });
  } catch (error) {
    if (error instanceof Error && error.message.includes("occupancies_no_overlap")) throw new Problem("ROOM_UNAVAILABLE", 409);
    throw error;
  }
}

export async function settleExtension(tx: Prisma.TransactionClient, extension: StayExtension, receipt: Receipt, now: Date) {
  const target = await tx.booking.findUniqueOrThrow({ where: { id: extension.bookingId } });
  await lockRoom(tx, target.roomId);
  now = new Date(Math.max(+now, Date.now()));
  const booking = await tx.booking.findUniqueOrThrow({ where: { id: target.id } });
  const current = await tx.stayExtension.findUniqueOrThrow({ where: { id: extension.id }, include: { occupancy: true } });
  if (receipt.environment && receipt.environment !== booking.environment) return { issue: "ENVIRONMENT_MISMATCH" };
  if (receipt.paymentCode && receipt.paymentCode !== current.paymentCode) return { issue: "PAYMENT_CODE_CHANGED" };
  const reference = receipt.provider + ":" + receipt.reference;
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"payment:" + reference}, 0))`;
  const prior = await tx.paymentAttempt.findUnique({ where: { reference } });
  if (prior) return prior.bookingId === booking.id && prior.amount === receipt.amount ? { booking } : { issue: "REFERENCE_CONFLICT" };
  if (receipt.version !== undefined && booking.version !== receipt.version) return { issue: "VERSION_CONFLICT" };
  if (receipt.amount !== current.amount) return { issue: "AMOUNT_MISMATCH" };
  if (receipt.at > now || receipt.at >= current.expiresAt || current.expiresAt <= now) return { issue: "EXTENSION_EXPIRED" };
  if (booking.roomId !== target.roomId || current.status !== "HELD" || !current.occupancy?.active
    || booking.status !== "PAID" || booking.stayStatus === "CHECKED_OUT" || +booking.endAt !== +current.originalEnd) {
    return { issue: "INVALID_EXTENSION" };
  }
  await tx.occupancy.update({ where: { extensionId: current.id }, data: { active: false } });
  await tx.occupancy.update({ where: { bookingId: booking.id }, data: { endAt: current.newEnd, blockedTo: current.occupancy.blockedTo } });
  await tx.stayExtension.update({ where: { id: current.id }, data: { status: "APPLIED" } });
  await tx.paymentAttempt.create({ data: { bookingId: booking.id, amount: receipt.amount, provider: receipt.provider, reference } });
  const updated = await tx.booking.update({ where: { id: booking.id }, data: {
    endAt: current.newEnd, amount: { increment: receipt.amount }, baseAmount: (booking.baseAmount ?? booking.amount) + receipt.amount,
    version: { increment: 1 },
  } });
  await audit(tx, "extension.applied", booking.id, receipt.actorId, { amount: receipt.amount });
  await queueAccess(tx, booking.id, updated.version);
  return { booking: updated };
}

export async function cancelExtension(target: Booking, id: string) {
  await db().$transaction(async (tx) => {
    await lockRoom(tx, target.roomId);
    const extension = await tx.stayExtension.findFirst({ where: { id, bookingId: target.id, status: "HELD" }, include: { booking: true } });
    if (!extension || extension.booking.roomId !== target.roomId) throw new Problem("INVALID_STATE", 409);
    await tx.occupancy.update({ where: { extensionId: extension.id }, data: { active: false } });
    await tx.stayExtension.update({ where: { id }, data: { status: "CANCELLED" } });
    await audit(tx, "extension.cancelled", target.id, undefined, { extension: id });
  });
}
