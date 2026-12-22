import { queueAccessMail } from "@/modules/mail/jobs";
import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { localPreview, publicUrl } from "@/lib/env";
import { seal, unseal } from "@/lib/sealed";
import { lockRoom } from "@/modules/booking/holds";
import { MINUTE } from "@/modules/booking/time";
import { reserveDoorCode } from "./door-codes";

const LEASE_MS = 30_000;

export async function processAccessJob(now = new Date()) {
  const job = await db().$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM outbox_jobs
      WHERE kind = 'ACCESS' AND "doneAt" IS NULL AND "dueAt" <= ${now} AND (lease IS NULL OR lease <= ${now})
      ORDER BY "dueAt", id LIMIT 1 FOR UPDATE SKIP LOCKED
    `;
    if (!row) return null;
    return tx.outboxJob.update({ where: { id: row.id }, data: { lease: new Date(+now + LEASE_MS), attempts: { increment: 1 } } });
  });
  if (!job) return false;
  try {
    await db().$transaction(async (tx) => {
      const target = await tx.booking.findUnique({ where: { id: job.bookingId } });
      if (target) await lockRoom(tx, target.roomId);
      const claim = await tx.outboxJob.updateMany({ where: { id: job.id, lease: job.lease, doneAt: null }, data: { doneAt: now } });
      if (claim.count !== 1) return;
      if (!target || job.kind !== "ACCESS") return;
      const booking = await tx.booking.findUniqueOrThrow({ where: { id: target.id }, include: { verification: true, accessGrant: true } });
      if (booking.roomId !== target.roomId) return;
      if (booking.status !== "PAID" || booking.stayStatus === "CHECKED_OUT" || booking.endAt <= now || !booking.verification) return;
      if (process.env.LOCK_PROVIDER !== "mock" || !localPreview() || booking.environment !== "TEST") return;
      if (process.env.LOCK_SIM_OFFLINE === "true") throw new Error("SIMULATOR_OFFLINE");
      const existing = booking.accessGrant;
      if (existing && (existing.provider !== "mock" || (existing.status === "REVOKED" && existing.recordedBy))) return;
      let protectedPin = existing?.status === "ACTIVE" && existing.roomId === booking.roomId ? existing.secret : null;
      for (let attempt = 0; !protectedPin && attempt < 12; attempt++) {
        const pin = String(randomInt(100_000, 1_000_000));
        if (await reserveDoorCode(tx, booking.id, booking.roomId, pin)) protectedPin = seal(booking.id, pin);
      }
      if (!protectedPin) throw new Error("SIMULATOR_CODE_UNAVAILABLE");
      const grant = { provider: "mock", roomId: booking.roomId, status: "ACTIVE" as const, secret: protectedPin, startsAt: booking.startAt, endsAt: booking.endAt };
      await tx.accessGrant.upsert({ where: { bookingId: booking.id }, update: grant, create: { ...grant, bookingId: booking.id } });
      await queueAccessMail(tx, booking.id);
    });
  } catch (error) {
    const lastError = error instanceof Error && error.message === "SIMULATOR_OFFLINE" ? "SIMULATOR_OFFLINE" : "WORKER_ERROR";
    await db().outboxJob.updateMany({
      where: { id: job.id, lease: job.lease, doneAt: null },
      data: { lease: null, dueAt: new Date(+now + Math.min(15 * MINUTE, 2 ** Math.min(job.attempts, 10) * 1000)), lastError },
    });
  }
  return true;
}

export async function guestAccess(id: string, now = new Date()) {
  const booking = await db().booking.findUnique({
    where: { id }, select: { status: true, stayStatus: true, verification: true, accessGrant: true,
      roomId: true, startAt: true, endAt: true, environment: true },
  });
  const grant = booking?.accessGrant;
  if (!booking || booking.status !== "PAID" || booking.stayStatus === "CHECKED_OUT" || !booking.verification
    || !grant || grant.roomId !== booking.roomId || grant.status !== "ACTIVE" || !grant.secret
    || now < booking.startAt || now >= booking.endAt || now < grant.startsAt || now >= grant.endsAt) return null;
  const simulated = grant.provider !== "manual";
  if (simulated ? booking.environment !== "TEST" || !localPreview()
    || !(grant.provider === "manual-test" || (grant.provider === "mock" && process.env.LOCK_PROVIDER === "mock"))
    : booking.environment !== "LIVE" || process.env.LOCK_PROVIDER !== "manual" || publicUrl().protocol !== "https:") return null;
  if (await db().housekeepingTask.findFirst({ where: { roomId: booking.roomId, status: { not: "READY" } }, select: { id: true } })) return null;
  return { code: unseal(id, grant.secret), simulated, endsAt: grant.endsAt.toISOString() };
}
