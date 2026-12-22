import { randomBytes } from "node:crypto";
import type { Booking, Prisma, StaffRole } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { getQuote } from "@/modules/booking/availability";
import { expireRoom, lockRoom } from "@/modules/booking/holds";
import type { StayRequest } from "@/modules/catalog/settings";
import { BRANCH_ID } from "@/modules/catalog/settings";
import { holdDeadline, localStart } from "@/modules/booking/time";
import { audit, queueAccess } from "./audit";

export type Actor = { id: string; role: StaffRole };

export function requireRole(actor: Actor, roles: StaffRole[]) {
  if (!roles.includes(actor.role)) throw new Problem("FORBIDDEN", 403);
}

export async function currentBooking(tx: Prisma.TransactionClient, target: Booking, version: number) {
  const current = await tx.booking.findUniqueOrThrow({ where: { id: target.id } });
  if (current.version !== version || current.roomId !== target.roomId) throw new Problem("VERSION_CONFLICT", 409);
  return current;
}

export async function getBooking(id: string) {
  const booking = await db().booking.findUnique({ where: { id } });
  if (!booking || booking.branchId !== BRANCH_ID) throw new Problem("NOT_FOUND", 404);
  return booking;
}

async function ensureNoExtension(tx: Prisma.TransactionClient, id: string, now: Date) {
  if (await tx.stayExtension.findFirst({ where: { bookingId: id, status: "HELD", expiresAt: { gt: now } } })) {
    throw new Problem("INVALID_STATE", 409);
  }
}

async function revokeLocalAccess(tx: Prisma.TransactionClient, bookingId: string) {
  const grant = await tx.accessGrant.findUnique({ where: { bookingId } });
  if (grant?.status === "REVOCATION_PENDING" || (grant?.status === "ACTIVE" && grant.endsAt > new Date()
    && grant.provider !== "mock" && grant.provider !== "manual-test")) throw new Problem("LOCK_REVOCATION_REQUIRED", 409);
  await tx.accessGrant.updateMany({ where: { bookingId }, data: { status: "REVOKED", secret: null } });
}

export async function createMaintenance(actor: Actor, roomId: string, startAt: Date, endAt: Date, reason: string) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  if (startAt >= endAt || endAt <= new Date()) throw new Problem("INVALID_START", 422);
  return db().$transaction(async (tx) => {
    await lockRoom(tx, roomId);
    if (!await tx.room.findFirst({ where: { id: roomId, branchId: BRANCH_ID } })) throw new Problem("NOT_FOUND", 404);
    await expireRoom(tx, roomId, new Date());
    const item = await tx.occupancy.create({ data: { roomId, kind: "MAINTENANCE", startAt, endAt, blockedTo: endAt, reason } });
    await audit(tx, "maintenance.opened", item.id, actor.id, { roomId });
    return item;
  }).catch(scheduleConflict);
}

export async function closeMaintenance(actor: Actor, id: string) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  return db().$transaction(async (tx) => {
    const item = await tx.occupancy.findFirst({ where: { id, kind: "MAINTENANCE", room: { branchId: BRANCH_ID } } });
    if (!item?.active) throw new Problem("NOT_FOUND", 404);
    await lockRoom(tx, item.roomId);
    const changed = await tx.occupancy.updateMany({ where: { id, active: true }, data: { active: false } });
    if (!changed.count) throw new Problem("VERSION_CONFLICT", 409);
    await audit(tx, "maintenance.closed", id, actor.id);
  });
}

export function scheduleConflict(error: unknown): never {
  if (error instanceof Error && error.message.includes("occupancies_no_overlap")) throw new Problem("ROOM_UNAVAILABLE", 409);
  throw error;
}

export async function changeBooking(actor: Actor, target: Booking, version: number, roomId: string, stay: StayRequest) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  return db().$transaction(async (tx) => {
    for (const id of [...new Set([target.roomId, roomId])].sort()) await lockRoom(tx, id);
    const now = new Date();
    await expireRoom(tx, target.roomId, now);
    if (roomId !== target.roomId) await expireRoom(tx, roomId, now);
    const booking = await currentBooking(tx, target, version);
    if (booking.stayStatus !== "SCHEDULED" || !["HELD", "PAID"].includes(booking.status)
      || +booking.startAt <= +now || booking.discountAmount > 0) throw new Problem("INVALID_STATE", 409);
    await ensureNoExtension(tx, booking.id, now);
    await revokeLocalAccess(tx, booking.id);
    await tx.occupancy.update({ where: { bookingId: booking.id }, data: { active: false } });
    const quote = await getQuote(tx, roomId, stay, now);
    if (booking.status === "PAID" && quote.amount !== booking.amount) throw new Problem("QUOTE_CHANGED", 409);
    const newExpiry = booking.status === "HELD" ? new Date(Math.min(+booking.holdExpiresAt, +holdDeadline(now, quote.startAt))) : booking.holdExpiresAt;
    if (newExpiry > quote.startAt) throw new Problem("INVALID_START", 422);
    await tx.occupancy.update({ where: { bookingId: booking.id }, data: {
      active: true, roomId, startAt: quote.startAt, endAt: quote.endAt, blockedTo: quote.blockedTo,
    } });
    const changed = await tx.booking.update({ where: { id: booking.id }, data: {
      roomId, package: quote.package, startAt: quote.startAt, endAt: quote.endAt, holdExpiresAt: newExpiry,
      paymentCode: booking.status === "HELD" ? "ELIO" + randomBytes(8).toString("hex").toUpperCase() : undefined,
      amount: quote.amount, baseAmount: quote.baseAmount, surchargeAmount: quote.surcharge, version: { increment: 1 },
    } });
    await audit(tx, "stay.changed", changed.id, actor.id, { from: target.roomId, to: roomId });
    if (changed.status === "PAID") await queueAccess(tx, changed.id, changed.version);
    return changed;
  }).catch(scheduleConflict);
}

export async function changeStayStatus(actor: Actor, target: Booking, version: number, transition: "check-in" | "check-out") {
  requireRole(actor, ["OWNER", "MANAGER"]);
  return db().$transaction(async (tx) => {
    await lockRoom(tx, target.roomId);
    const booking = await currentBooking(tx, target, version);
    if (booking.status !== "PAID") throw new Problem("INVALID_STATE", 409);
    const now = new Date();
    if (transition === "check-in") {
      if (booking.stayStatus !== "SCHEDULED" || now < booking.startAt || now >= booking.endAt) throw new Problem("INVALID_STATE", 409);
      if (!await tx.guestVerification.findUnique({ where: { bookingId: booking.id } })) throw new Problem("INVALID_STATE", 409);
      if (await tx.housekeepingTask.findFirst({ where: { roomId: booking.roomId, status: { not: "READY" } } })) {
        throw new Problem("INVALID_STATE", 409);
      }
    } else {
      if (booking.stayStatus !== "IN_HOUSE") throw new Problem("INVALID_STATE", 409);
      await ensureNoExtension(tx, booking.id, now);
      await revokeLocalAccess(tx, booking.id);
      const occupancy = await tx.occupancy.findUniqueOrThrow({ where: { bookingId: booking.id } });
      const buffer = +occupancy.blockedTo - +occupancy.endAt;
      const dueAt = new Date(Math.max(+now, +occupancy.endAt) + buffer);
      await tx.housekeepingTask.create({ data: { bookingId: booking.id, roomId: booking.roomId, dueAt } });
    }
    const updated = await tx.booking.update({ where: { id: booking.id }, data: {
      stayStatus: transition === "check-in" ? "IN_HOUSE" : "CHECKED_OUT",
      checkedOutAt: transition === "check-out" ? now : undefined, version: { increment: 1 },
    } });
    await audit(tx, "stay." + transition, updated.id, actor.id);
    return updated;
  });
}

export async function verifyGuest(actor: Actor, target: Booking, version: number) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  await db().$transaction(async (tx) => {
    await lockRoom(tx, target.roomId);
    const booking = await currentBooking(tx, target, version);
    if (booking.status !== "PAID" || booking.stayStatus === "CHECKED_OUT") throw new Problem("INVALID_STATE", 409);
    await tx.guestVerification.upsert({ where: { bookingId: target.id }, update: {}, create: { bookingId: target.id, staffId: actor.id } });
    const updated = await tx.booking.update({ where: { id: target.id }, data: { version: { increment: 1 } } });
    await audit(tx, "guest.verified_in_person", target.id, actor.id);
    await queueAccess(tx, updated.id, updated.version);
  });
}

export async function requestCancellation(target: Booking, version: number, reason: string, actor?: Actor) {
  if (actor) requireRole(actor, ["OWNER", "MANAGER"]);
  return db().$transaction(async (tx) => {
    await lockRoom(tx, target.roomId);
    const booking = await currentBooking(tx, target, version);
    if (booking.stayStatus !== "SCHEDULED" || !["HELD", "PAID"].includes(booking.status)) throw new Problem("INVALID_STATE", 409);
    const previous = await tx.cancellation.findUnique({ where: { bookingId: booking.id } });
    if (previous) return previous;
    const auto = booking.status === "HELD";
    const now = new Date();
    const item = await tx.cancellation.create({ data: {
      bookingId: booking.id, reason, approved: auto ? true : null, decidedAt: auto ? now : undefined, refundAmount: auto ? 0 : undefined,
    } });
    if (auto) await tx.occupancy.updateMany({ where: { bookingId: booking.id }, data: { active: false } });
    await tx.booking.update({ where: { id: booking.id }, data: { status: auto ? "CANCELLED" : undefined, version: { increment: 1 } } });
    await audit(tx, "cancellation.requested", booking.id, actor?.id, { immediatelyReleased: auto });
    return item;
  });
}

export async function decideCancellation(actor: Actor, target: Booking, version: number, approve: boolean, amount: number, note: string) {
  requireRole(actor, ["OWNER"]);
  return db().$transaction(async (tx) => {
    await lockRoom(tx, target.roomId);
    const booking = await currentBooking(tx, target, version);
    if (booking.status !== "PAID" || booking.stayStatus !== "SCHEDULED" || amount > booking.amount) throw new Problem("INVALID_STATE", 409);
    if (approve) {
      await ensureNoExtension(tx, booking.id, new Date());
      await revokeLocalAccess(tx, booking.id);
      await tx.occupancy.updateMany({ where: { bookingId: booking.id }, data: { active: false } });
    }
    const decided = await tx.cancellation.updateMany({ where: { bookingId: booking.id, decidedAt: null }, data: {
      approved: approve, decidedAt: new Date(), refundAmount: approve ? amount : null, decisionNote: note,
    } });
    if (!decided.count) throw new Problem("VERSION_CONFLICT", 409);
    await tx.booking.update({ where: { id: booking.id }, data: { status: approve ? "CANCELLED" : undefined, version: { increment: 1 } } });
    await audit(tx, "cancellation.decided", booking.id, actor.id, { approve, amount });
  });
}

export async function recordRefund(actor: Actor, bookingId: string, reference: string) {
  requireRole(actor, ["OWNER"]);
  await db().$transaction(async (tx) => {
    const updated = await tx.cancellation.updateMany({ where: {
      bookingId, approved: true, refundAmount: { gt: 0 }, refundedAt: null, booking: { branchId: BRANCH_ID, status: "CANCELLED" },
    }, data: { refundReference: reference, refundedAt: new Date() } });
    if (!updated.count) throw new Problem("VERSION_CONFLICT", 409);
    await audit(tx, "refund.recorded", bookingId, actor.id);
  });
}

export async function moveCleaning(actor: Actor, id: string, version: number, status: "CLEANING" | "READY") {
  requireRole(actor, ["OWNER", "MANAGER", "HOUSEKEEPING"]);
  await db().$transaction(async (tx) => {
    const current = await tx.housekeepingTask.findFirst({ where: { id, booking: { branchId: BRANCH_ID } } });
    if (!current) throw new Problem("NOT_FOUND", 404);
    await lockRoom(tx, current.roomId);
    const changed = await tx.housekeepingTask.updateMany({
      where: { id, version, status: status === "CLEANING" ? "DIRTY" : "CLEANING" },
      data: { status, version: { increment: 1 } },
    });
    if (!changed.count) throw new Problem("VERSION_CONFLICT", 409);
    await audit(tx, "housekeeping." + status.toLowerCase(), id, actor.id);
  });
}

export function localWindow(date: string, time: string) {
  return localStart(date, time);
}
