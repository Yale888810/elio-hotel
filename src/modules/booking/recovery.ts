import { randomBytes, randomInt } from "node:crypto";
import type { Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { localPreview } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { seal, unseal } from "@/lib/sealed";
import { enforceLimit } from "@/lib/traffic";
import { equalsSecret, hmac, sha256 } from "@/lib/security";
import { audit } from "@/modules/operations/audit";
import { DAY, MINUTE } from "./time";
import { GUEST_SESSION_SECONDS, lockRoom } from "./holds";

const CODE_AGE = 8 * MINUTE;
const hash = (id: string, code: string) => hmac("recovery:" + id + ":" + code);

async function createChallenge(tx: Prisma.TransactionClient, bookingId: string) {
  const code = String(randomInt(0, 1_000_000)).padStart(6, "0");
  const expiresAt = new Date(Date.now() + CODE_AGE);
  const values = { digest: hash(bookingId, code), expiresAt, usedAt: null, attempts: 0 };
  await tx.recoveryChallenge.upsert({ where: { bookingId }, update: values, create: { bookingId, ...values } });
  return { code, expiresAt };
}

export async function requestRecovery(id: string, email: string) {
  if (!localPreview()) return;
  await enforceLimit("recovery:" + id, 4, 15 * MINUTE);
  await enforceLimit("recovery-email:" + email, 6, 15 * MINUTE);
  await db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${id}::uuid FOR UPDATE`;
    const booking = await tx.booking.findUnique({ where: { id } });
    if (!booking?.guestEmail || !equalsSecret(booking.guestEmail, email) || +booking.endAt + 30 * DAY < Date.now()) return;
    const { code, expiresAt } = await createChallenge(tx, id);
    await tx.localMail.create({ data: { bookingId: id, emailHash: sha256(email), secret: seal(id, code), expiresAt } });
  });
}

export async function issueVerifiedRecovery(id: string, staffId: string) {
  await enforceLimit("recovery-staff:" + id, 4, 15 * MINUTE);
  return db().$transaction(async (tx) => {
    const booking = await tx.booking.findUnique({ where: { id }, include: { verification: true } });
    if (!booking?.verification || +booking.endAt + 30 * DAY < Date.now()) throw new Problem("INVALID_STATE", 409);
    await lockRoom(tx, booking.roomId);
    await tx.$queryRaw`SELECT id FROM bookings WHERE id = ${id}::uuid FOR UPDATE`;
    const { code, expiresAt } = await createChallenge(tx, id);
    await audit(tx, "guest.recovery_issued_in_person", id, staffId);
    return { code, expiresAt };
  });
}

export async function verifyRecovery(id: string, code: string) {
  await enforceLimit("recovery-verification:" + id, 12, 15 * MINUTE);
  const token = await db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT "bookingId" FROM recovery_challenges WHERE "bookingId" = ${id}::uuid FOR UPDATE`;
    const challenge = await tx.recoveryChallenge.findUnique({ where: { bookingId: id } });
    if (!challenge || challenge.usedAt || challenge.attempts >= 5 || +challenge.expiresAt <= Date.now()) return null;
    if (!equalsSecret(challenge.digest, hash(id, code))) {
      await tx.recoveryChallenge.update({ where: { bookingId: id }, data: { attempts: { increment: 1 } } });
      return null;
    }
    const value = randomBytes(32).toString("base64url");
    await tx.recoveryChallenge.update({ where: { bookingId: id }, data: { usedAt: new Date() } });
    await tx.booking.update({ where: { id }, data: {
      guestTokenHash: sha256(value), guestSessionEnd: new Date(Date.now() + GUEST_SESSION_SECONDS * 1000),
    } });
    return value;
  });
  if (!token) throw new Problem("NOT_FOUND", 404);
  return token;
}

export async function localInbox(id: string, email: string) {
  if (!localPreview()) throw new Problem("NOT_FOUND", 404);
  const mail = await db().localMail.findFirst({
    where: { bookingId: id, emailHash: sha256(email), expiresAt: { gt: new Date() } },
    orderBy: { createdAt: "desc" },
  });
  return mail ? { code: unseal(id, mail.secret), expiresAt: mail.expiresAt.toISOString() } : null;
}
