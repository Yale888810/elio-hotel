import { randomInt } from "node:crypto";
import { db } from "@/lib/db";
import { localPreview } from "@/lib/env";
import { seal, unseal } from "@/lib/sealed";
import { lockRoom } from "@/modules/booking/holds";
import { MINUTE } from "@/modules/booking/time";

const LEASE_MS = 30_000;

export async function processAccessJob(now = new Date()) {
  const job = await db().$transaction(async (tx) => {
    const [row] = await tx.$queryRaw<{ id: string }[]>`
      SELECT id FROM outbox_jobs
      WHERE "doneAt" IS NULL AND "dueAt" <= ${now} AND (lease IS NULL OR lease <= ${now})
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
      if (process.env.LOCK_PROVIDER !== "mock" || !localPreview()) return;
      if (process.env.LOCK_SIM_OFFLINE === "true") throw new Error("SIMULATOR_OFFLINE");
      const existing = booking.accessGrant;
      const protectedPin = existing?.provider === "mock" && existing.status === "ACTIVE" && existing.secret
        ? existing.secret : seal(booking.id, String(randomInt(100_000, 1_000_000)));
      const grant = { provider: "mock", status: "ACTIVE" as const, secret: protectedPin, startsAt: booking.startAt, endsAt: booking.endAt };
      await tx.accessGrant.upsert({ where: { bookingId: booking.id }, update: grant, create: { ...grant, bookingId: booking.id } });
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
    where: { id }, select: { status: true, stayStatus: true, verification: true, accessGrant: true },
  });
  const grant = booking?.accessGrant;
  if (!booking || booking.status !== "PAID" || booking.stayStatus === "CHECKED_OUT" || !booking.verification
    || grant?.provider !== "mock" || process.env.LOCK_PROVIDER !== "mock" || !localPreview()
    || grant.status !== "ACTIVE" || !grant.secret || now < grant.startsAt || now >= grant.endsAt) return null;
  return { code: unseal(id, grant.secret), simulated: true as const, endsAt: grant.endsAt.toISOString() };
}
