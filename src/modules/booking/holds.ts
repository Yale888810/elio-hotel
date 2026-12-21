import { randomUUID } from "node:crypto";
import type { z } from "zod";
import type { Booking, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { equalsSecret, hmac, sha256 } from "@/lib/security";
import { BRANCH_ID } from "@/modules/catalog/settings";
import { getQuote } from "./availability";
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
  const where = { roomId, status: "HELD" as const, holdExpiresAt: { lte: now } };
  await tx.occupancy.updateMany({
    where: { roomId, active: true, kind: "HOLD", booking: { is: where } },
    data: { active: false },
  });
  return tx.booking.updateMany({ where, data: { status: "EXPIRED" } });
}

export async function expireHolds(now = new Date()) {
  const expired = await db().booking.findMany({
    where: { status: "HELD", holdExpiresAt: { lte: now } },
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

export async function holdRoom(input: HoldRequest, key: string) {
  const client = db();
  const requestHash = sha256(JSON.stringify([
    input.roomId, input.date, input.time, input.package,
    input.name, input.phone, input.expectedAmount, POLICY_VERSION,
  ]));
  return client.$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"key:" + key}, 0))`;
    const existing = await tx.booking.findUnique({ where: { idempotencyKey: key } });
    if (existing) {
      if (!equalsSecret(existing.requestHash, requestHash)) throw new Problem("KEY_REUSED", 409);
      return { booking: existing, created: false };
    }

    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"phone:" + input.phone}, 0))`;
    await lockRoom(tx, input.roomId);
    const now = new Date();
    await expireRoom(tx, input.roomId, now);
    const recent = await tx.booking.count({
      where: { guestPhone: input.phone, createdAt: { gt: new Date(now.valueOf() - HOLD_DURATION) } },
    });
    if (recent >= 3) throw new Problem("TOO_MANY_HOLDS", 429);

    const quote = await getQuote(tx, input.roomId, input, now);
    if (quote.amount !== input.expectedAmount) throw new Problem("QUOTE_CHANGED", 409);
    const id = randomUUID();
    const booking = await tx.booking.create({
      data: {
        id, branchId: BRANCH_ID, roomId: quote.roomId, package: quote.package,
        startAt: quote.startAt, endAt: quote.endAt, amount: quote.amount, currency: quote.currency,
        holdExpiresAt: holdDeadline(now, quote.startAt), policyVersion: POLICY_VERSION,
        guestName: input.name, guestPhone: input.phone, idempotencyKey: key, requestHash,
        guestTokenHash: sha256(guestToken(id, key)),
        occupancy: {
          create: { roomId: quote.roomId, kind: "HOLD", startAt: quote.startAt, endAt: quote.endAt, blockedTo: quote.blockedTo },
        },
      },
    });
    return { booking, created: true };
  }).catch((error: unknown) => {
    if (error instanceof Error && error.message.includes("occupancies_no_overlap")) {
      throw new Problem("ROOM_UNAVAILABLE", 409);
    }
    throw error;
  });
}

export function bookingSummary(booking: Booking, now = new Date()) {
  const status = booking.status === "HELD" && booking.holdExpiresAt <= now ? "EXPIRED" : booking.status;
  return {
    id: booking.id, amount: booking.amount, currency: booking.currency, status,
    startAt: booking.startAt.toISOString(), endAt: booking.endAt.toISOString(),
    holdExpiresAt: booking.holdExpiresAt.toISOString(), serverNow: now.toISOString(),
  };
}

export async function guestBooking(id: string, token: string | undefined) {
  if (!token || !/^[a-zA-Z0-9_-]{43}$/.test(token)) throw new Problem("NOT_FOUND", 404);
  const booking = await db().booking.findUnique({ where: { id }, include: { room: { include: { roomType: true } } } });
  if (!booking || booking.createdAt.valueOf() + GUEST_SESSION_SECONDS * 1000 <= Date.now()
    || !equalsSecret(sha256(token), booking.guestTokenHash)) {
    throw new Problem("NOT_FOUND", 404);
  }
  return booking;
}
