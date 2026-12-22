import type { Booking } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { localPreview, publicUrl } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { seal } from "@/lib/sealed";
import { lockRoom } from "@/modules/booking/holds";
import { queueAccessMail } from "@/modules/mail/jobs";
import { audit } from "./audit";
import { reserveDoorCode } from "./door-codes";
import { currentBooking, requireRole, type Actor } from "./orders";

export function manualAccessProvider() {
  if (localPreview()) return "manual-test" as const;
  if (process.env.LOCK_PROVIDER === "manual" && publicUrl().protocol === "https:") return "manual" as const;
  return null;
}

export async function recordDoorCode(actor: Actor, target: Booking, settings: {
  version: number; pin: string; start: Date; end: Date; confirmed: boolean; oldRemoved: boolean;
}) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  const provider = manualAccessProvider();
  if (!provider || (provider === "manual" ? target.environment !== "LIVE" : target.environment !== "TEST")) {
    throw new Problem("INVALID_STATE", 409);
  }
  if (!settings.confirmed || !/^\d{6,10}$/.test(settings.pin)) throw new Problem("INVALID_INPUT", 422);
  return db().$transaction(async (tx) => {
    await lockRoom(tx, target.roomId);
    const booking = await currentBooking(tx, target, settings.version);
    const now = new Date();
    if (booking.status !== "PAID" || booking.stayStatus === "CHECKED_OUT" || booking.endAt <= now
      || settings.start < booking.startAt || settings.end > booking.endAt || settings.start >= settings.end || settings.end <= now) {
      throw new Problem("INVALID_STATE", 409);
    }
    const previous = await tx.accessGrant.findUnique({ where: { bookingId: booking.id } });
    if (previous?.provider === "manual" && (previous.status === "REVOCATION_PENDING"
      || (previous.status === "ACTIVE" && previous.endsAt > now)) && !settings.oldRemoved) {
      throw new Problem("LOCK_REVOCATION_REQUIRED", 409);
    }
    if (!await reserveDoorCode(tx, booking.id, booking.roomId, settings.pin)) throw new Problem("PIN_REUSED", 409);
    const record = { provider, roomId: booking.roomId, recordedBy: actor.id, status: "ACTIVE" as const,
      secret: seal(booking.id, settings.pin), startsAt: settings.start, endsAt: settings.end };
    await tx.accessGrant.upsert({ where: { bookingId: booking.id }, create: { ...record, bookingId: booking.id }, update: record });
    await tx.booking.update({ where: { id: booking.id }, data: { version: { increment: 1 } } });
    await queueAccessMail(tx, booking.id);
    await audit(tx, previous ? "access.manual_replaced" : "access.manual_recorded", booking.id, actor.id,
      { provider, roomId: booking.roomId, startsAt: settings.start.toISOString(), endsAt: settings.end.toISOString() });
  });
}

export async function revokeDoorCode(actor: Actor, target: Booking, version: number, removed: boolean) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  return db().$transaction(async (tx) => {
    await lockRoom(tx, target.roomId);
    const booking = await currentBooking(tx, target, version);
    const grant = await tx.accessGrant.findUnique({ where: { bookingId: booking.id } });
    if (!grant || !["manual", "manual-test", "mock"].includes(grant.provider)
      || !["ACTIVE", "REVOCATION_PENDING"].includes(grant.status)) throw new Problem("INVALID_STATE", 409);
    const status = grant.provider === "manual" && !removed ? "REVOCATION_PENDING" : "REVOKED";
    if (grant.status === status) return;
    await tx.accessGrant.update({ where: { bookingId: booking.id }, data: { status, secret: null, recordedBy: actor.id } });
    await tx.booking.update({ where: { id: booking.id }, data: { version: { increment: 1 } } });
    await audit(tx, status === "REVOKED" ? "access.manual_revoked" : "access.manual_hidden", booking.id, actor.id,
      { provider: grant.provider, roomId: booking.roomId });
  });
}

export async function doorCodeHistory(actor: Actor, bookingId: string) {
  requireRole(actor, ["OWNER", "MANAGER"]);
  const events = await db().auditEvent.findMany({ where: { entityId: bookingId, action: { startsWith: "access.manual_" } },
    take: 20, orderBy: { createdAt: "desc" }, select: { id: true, action: true, createdAt: true, actorId: true } });
  const operators = await db().staff.findMany({ where: { id: { in: events.flatMap((event) => event.actorId ? [event.actorId] : []) } },
    select: { id: true, username: true } });
  const names = new Map(operators.map((item) => [item.id, item.username]));
  return events.map(({ actorId, ...event }) => ({ ...event, operator: actorId ? names.get(actorId) : undefined }));
}
