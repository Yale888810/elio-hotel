import type { Booking, Prisma } from "@/generated/prisma/client";
import { queueBookingMail } from "@/modules/mail/jobs";
import { Problem } from "@/lib/problem";
import { audit, queueAccess } from "@/modules/operations/audit";
import { expireRoom, lockRoom } from "@/modules/booking/holds";

export type Receipt = {
  provider: "mock" | "sepay" | "manual" | "pancake-sandbox" | "pancake-rehearsal" | "pancake"; reference: string; amount: number; at: Date; actorId?: string; reason?: string;
  version?: number; paymentCode?: string; environment?: string;
};

export async function settleBooking(tx: Prisma.TransactionClient, target: Booking, receipt: Receipt, now: Date) {
  await lockRoom(tx, target.roomId);
  now = new Date(Math.max(+now, Date.now()));
  const booking = await tx.booking.findUniqueOrThrow({ where: { id: target.id } });
  if (booking.roomId !== target.roomId) return { issue: "ROOM_CHANGED" as const };
  if (receipt.environment && receipt.environment !== booking.environment) return { issue: "ENVIRONMENT_MISMATCH" as const };
  if (receipt.paymentCode && receipt.paymentCode !== booking.paymentCode) return { issue: "PAYMENT_CODE_CHANGED" as const };
  const reference = receipt.provider + ":" + receipt.reference;
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"payment:" + reference}, 0))`;
  const prior = await tx.paymentAttempt.findUnique({ where: { reference } });
  if (prior) {
    if (prior.bookingId === booking.id && prior.amount === receipt.amount) return { booking };
    return { issue: "REFERENCE_CONFLICT" as const };
  }
  if (receipt.version !== undefined && booking.version !== receipt.version) return { issue: "VERSION_CONFLICT" as const };
  if (booking.status === "EXPIRED") return { issue: "HOLD_EXPIRED" as const };
  if (receipt.amount !== booking.amount) return { issue: "AMOUNT_MISMATCH" as const };
  if (+receipt.at < Math.floor(+booking.createdAt / 1000) * 1000 || receipt.at > now || receipt.at >= booking.holdExpiresAt || now >= booking.holdExpiresAt) {
    await expireRoom(tx, target.roomId, now);
    return { issue: "HOLD_EXPIRED" as const };
  }
  if (booking.status !== "HELD") return { issue: "NO_ACTIVE_HOLD" as const };
  await tx.paymentAttempt.create({ data: { bookingId: booking.id, amount: receipt.amount, provider: receipt.provider, reference } });
  await tx.occupancy.update({ where: { bookingId: target.id }, data: { kind: "BOOKING" } });
  const paid = await tx.booking.update({ where: { id: target.id }, data: { status: "PAID", version: { increment: 1 } } });
  await audit(tx, "payment.applied", paid.id, receipt.actorId, { provider: receipt.provider, amount: receipt.amount, reason: receipt.reason ?? null });
  await queueAccess(tx, paid.id, paid.version);
  await queueBookingMail(tx, paid, "MAIL_PAID");
  return { booking: paid };
}

export function ensureSettlement<T extends { issue?: string; booking?: Booking }>(result: T) {
  if (result.issue === "VERSION_CONFLICT") throw new Problem("VERSION_CONFLICT", 409);
  if (!result.booking) throw new Problem(result.issue === "HOLD_EXPIRED" ? "HOLD_EXPIRED" : "PAYMENT_REVIEW", 409);
  return result.booking;
}
