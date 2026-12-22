import { randomBytes, randomUUID } from "node:crypto";
import type { z } from "zod";
import type { Booking, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { intakeEnabled, localPreview } from "@/lib/env";
import { queueBookingMail } from "@/modules/mail/jobs";
import { audit } from "@/modules/operations/audit";
import { Problem } from "@/lib/problem";
import { equalsSecret, hmac, sha256 } from "@/lib/security";
import { BRANCH_ID } from "@/modules/catalog/settings";
import { getQuote } from "./availability";
import { claimVoucherSlot } from "./prices";
import type { holdInput } from "./input";
import { holdDeadline, HOLD_DURATION } from "./time";

export const POLICY_VERSION = "local-preview-1";
export const GUEST_SESSION_SECONDS = 2 * 60 * 60;
export type HoldRequest = z.infer<typeof holdInput>;
export const guestCookie = (id: string) => "elio_guest_" + id;

export function guestToken(id: string, key: string) {
  return hmac(["guest", id, key].join(":"));
}

export async function lockRoom(tx: Prisma.TransactionClient, roomId: string) {
  await tx.$queryRaw`SELECT id FROM rooms WHERE id = ${roomId} FOR UPDATE`;
}

export async function expireRoom(tx: Prisma.TransactionClient, roomId: string, now: Date) {
  const extensions = { booking: { roomId }, status: "HELD" as const, expiresAt: { lte: now } };
  await tx.occupancy.updateMany({ where: { roomId, active: true, kind: "EXTENSION", extension: extensions }, data: { active: false } });
  await tx.stayExtension.updateMany({ where: extensions, data: { status: "EXPIRED" } });
  const where = { roomId, status: "HELD" as const, holdExpiresAt: { lte: now } };
  await tx.occupancy.updateMany({
    where: { roomId, active: true, kind: "HOLD", booking: { is: where } },
    data: { active: false },
  });
  return tx.booking.updateMany({ where, data: { status: "EXPIRED" } });
}

export async function expireHolds(now = new Date()) {
  const expired = await db().booking.findMany({
    where: { OR: [{ status: "HELD", holdExpiresAt: { lte: now } }, { extensions: { some: { status: "HELD", expiresAt: { lte: now } } } }] },
    select: { roomId: true },
    distinct: ["roomId"],
  });
  for (const { roomId } of expired) {
    await db().$transaction(async (tx) => {
      await lockRoom(tx, roomId);
      await expireRoom(tx, roomId, now);
    });
  }
}

export async function holdRoom(input: HoldRequest, key: string, staff?: { id: string; source: "PHONE" | "ZALO" | "FACEBOOK" }, customerId?: string) {
  if (!staff && !intakeEnabled()) throw new Problem("ORDER_CLOSED", 403);
  const client = db();
  const requestHash = sha256(JSON.stringify([
    input.roomId, input.date, input.time, input.package,
    input.name, input.phone, input.expectedAmount, POLICY_VERSION,
    ...(input.recoveryEmail || input.voucher || staff ? [input.recoveryEmail, input.voucher, staff?.id, staff?.source] : []),
  ]));
  return client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"key:" + key}, 0))`;
    const existing = await tx.booking.findUnique({ where: { idempotencyKey: key } });
    if (existing) {
      if (!equalsSecret(existing.requestHash, requestHash) || existing.customerId !== (customerId ?? null)) throw new Problem("KEY_REUSED", 409);
      return { booking: existing, created: false };
    }

    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"phone:" + input.phone}, 0))`;
    await lockRoom(tx, input.roomId);
    const now = new Date();
    await expireRoom(tx, input.roomId, now);
    const recent = await tx.booking.count({
      where: { guestPhone: input.phone, createdAt: { gt: new Date(now.valueOf() - HOLD_DURATION) } },
    });
    if (!staff && recent >= 3) throw new Problem("TOO_MANY_HOLDS", 429);

    const quote = await getQuote(tx, input.roomId, input, now, input.voucher, true);
    if (!staff && !localPreview()) {
      const hotel = await tx.branch.findUniqueOrThrow({ where: { id: BRANCH_ID } });
      if (!hotel.policyVi || !hotel.policyEn || (!hotel.contactPhone && !hotel.contactEmail)) throw new Problem("ORDER_CLOSED", 403);
      if (!input.recoveryEmail) throw new Problem("INVALID_INPUT", 400);
    }
    if (quote.amount !== input.expectedAmount) throw new Problem("QUOTE_CHANGED", 409);
    const slot = input.voucher ? await claimVoucherSlot(tx, input.voucher, now) : undefined;
    const id = randomUUID();
    const booking = await tx.booking.create({
      data: {
        id, branchId: BRANCH_ID, roomId: quote.roomId, package: quote.package,
        startAt: quote.startAt, endAt: quote.endAt, amount: quote.amount, currency: quote.currency,
        holdExpiresAt: holdDeadline(now, quote.startAt), policyVersion: quote.policyVersion, policySnapshotVi: quote.policyVi, policySnapshotEn: quote.policyEn,
        paymentCode: "ELIO" + randomBytes(8).toString("hex").toUpperCase(),
        environment: localPreview() ? "TEST" : "LIVE", guestEmail: input.recoveryEmail, createdBy: staff?.id, source: staff?.source ?? "WEB", customerId,
        baseAmount: quote.baseAmount, surchargeAmount: quote.surcharge, discountAmount: quote.discount,
        voucherUse: input.voucher ? { create: { code: input.voucher, slot } } : undefined,
        guestName: input.name, guestPhone: input.phone, idempotencyKey: key, requestHash,
        guestTokenHash: sha256(guestToken(id, key)),
        occupancy: {
          create: { roomId: quote.roomId, kind: "HOLD", startAt: quote.startAt, endAt: quote.endAt, blockedTo: quote.blockedTo },
        },
      },
    });
    await queueBookingMail(tx, booking, "MAIL_HELD");
    await audit(tx, "hold.created", booking.id, staff?.id, { source: booking.source });
    return { booking, created: true };
  }, { isolationLevel: "ReadCommitted" }).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes("occupancies_no_overlap")) {
      throw new Problem("ROOM_UNAVAILABLE", 409);
    }
    if (input.voucher && error instanceof Error && "code" in error && error.code === "P2002") {
      throw new Problem("VOUCHER_UNAVAILABLE", 409);
    }
    throw error;
  });
}

export function bookingSummary(booking: Booking, now = new Date()) {
  const status = booking.status === "HELD" && booking.holdExpiresAt <= now ? "EXPIRED" : booking.status;
  return {
    id: booking.id, amount: booking.amount, currency: booking.currency, package: booking.package, status,
    baseAmount: booking.baseAmount ?? booking.amount, surcharge: booking.surchargeAmount, discount: booking.discountAmount,
    version: booking.version, stayStatus: booking.stayStatus,
    startAt: booking.startAt.toISOString(), endAt: booking.endAt.toISOString(),
    holdExpiresAt: booking.holdExpiresAt.toISOString(), serverNow: now.toISOString(),
  };
}

export async function guestBooking(id: string, token: string | undefined, customerId?: string) {
  const guestSession = token && /^[a-zA-Z0-9_-]{43}$/.test(token);
  if (!guestSession && !customerId) throw new Problem("NOT_FOUND", 404);
  const booking = await db().booking.findUnique({ where: { id }, include: { room: { include: { roomType: true } } } });
  if (booking && customerId && booking.customerId === customerId) return booking;
  if (!booking || !token || !guestSession
    || (booking.guestSessionEnd?.valueOf() ?? booking.createdAt.valueOf() + GUEST_SESSION_SECONDS * 1000) <= Date.now()
    || !equalsSecret(sha256(token), booking.guestTokenHash)) {
    throw new Problem("NOT_FOUND", 404);
  }
  return booking;
}
