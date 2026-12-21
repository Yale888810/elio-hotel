import assert from "node:assert/strict";
import { after, test } from "node:test";
import { randomInt, randomUUID } from "node:crypto";
import { db } from "@/lib/db";
import { testDatabaseUrl } from "../test-database-url";
import { availability, getQuote } from "@/modules/booking/availability";
import { expireHolds, guestBooking, guestToken, holdRoom, type HoldRequest } from "@/modules/booking/holds";
import { DAY, localParts } from "@/modules/booking/time";
import { simulatePayment } from "@/modules/payments/mock";

process.env.DATABASE_URL = testDatabaseUrl();
const client = db();
const numbers = new Set<string>();

function request(roomId: string, days: number, time: string, expectedAmount = 275_000): HoldRequest {
  const phone = "+8490" + randomInt(1_000_000, 10_000_000);
  numbers.add(phone);
  return {
    roomId, date: localParts(new Date(Date.now() + days * DAY)).date, time, package: "SHORT",
    name: "Integration guest", phone, expectedAmount, acceptedPolicy: true,
  };
}

after(async () => {
  const where = { booking: { guestPhone: { in: [...numbers] } } };
  await client.$transaction([
    client.paymentAttempt.deleteMany({ where }),
    client.occupancy.deleteMany({ where }),
    client.booking.deleteMany({ where: { guestPhone: { in: [...numbers] } } }),
  ]);
  await client.$disconnect();
});

test("visible catalog has five rooms and the server quotes all four seed prices", async () => {
  const short = request("room-101", 80, "07:00");
  const results = await availability(short);
  assert.equal(results.rooms.length, 5);
  for (const [room, pack, price] of [
    ["room-101", "SHORT", 275000], ["room-101", "FULL", 550000],
    ["room-201", "SHORT", 325000], ["room-201", "FULL", 650000],
  ] as const) {
    assert.equal((await getQuote(client, room, { ...short, package: pack }, new Date())).amount, price);
  }
  await assert.rejects(holdRoom({ ...short, expectedAmount: 1 }, randomUUID()), /QUOTE_CHANGED/);
});

test("concurrent holds are exclusive, retries are idempotent, and the cleaning boundary is half-open", async () => {
  const first = request("room-101", 81, "21:30");
  const second = request("room-101", 81, "21:30");
  const ids = [randomUUID(), randomUUID()];
  const results = await Promise.allSettled([holdRoom(first, ids[0]), holdRoom(second, ids[1])]);
  assert.equal(results.filter((result) => result.status === "fulfilled").length, 1);
  const winnerIndex = results.findIndex((result) => result.status === "fulfilled");
  const winner = results[winnerIndex];
  const loser = results[1 - winnerIndex];
  assert.equal(winner.status, "fulfilled");
  assert.equal(loser.status, "rejected");
  assert.equal((loser.reason as Error).message, "ROOM_UNAVAILABLE");
  const { booking } = winner.value;
  const replay = await holdRoom(winnerIndex === 0 ? first : second, ids[winnerIndex]);
  assert.equal(replay.created, false);
  assert.equal(replay.booking.id, booking.id);
  const occupancy = await client.occupancy.findUniqueOrThrow({ where: { bookingId: booking.id } });
  await assert.rejects(client.occupancy.create({
    data: { roomId: booking.roomId, kind: "MAINTENANCE", startAt: occupancy.startAt, endAt: occupancy.endAt, blockedTo: occupancy.endAt },
  }), /occupancies_no_overlap/);

  const before = request("room-101", 82, "02:30");
  await assert.rejects(holdRoom(before, randomUUID()), /ROOM_UNAVAILABLE/);
  const exact = await holdRoom({ ...before, time: "03:00" }, randomUUID());
  assert.equal(exact.booking.startAt.toISOString(), occupancy.blockedTo.toISOString());

  await assert.rejects(guestBooking(booking.id, undefined), /NOT_FOUND/);
  await assert.rejects(guestBooking(booking.id, guestToken(booking.id, randomUUID())), /NOT_FOUND/);
  assert.equal((await guestBooking(booking.id, guestToken(booking.id, ids[winnerIndex]))).id, booking.id);
});

test("the worker releases a completed ten-minute hold and an expired hold cannot be paid", async () => {
  const input = request("room-102", 83, "07:00");
  const { booking } = await holdRoom(input, randomUUID());
  assert.ok(booking.holdExpiresAt.valueOf() - booking.createdAt.valueOf() <= 600_000);
  await expireHolds(booking.holdExpiresAt);
  const expired = await client.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { occupancy: true } });
  assert.equal(expired.status, "EXPIRED");
  assert.equal(expired.occupancy?.active, false);
  await assert.rejects(simulatePayment(expired), /HOLD_EXPIRED/);
  const replacement = await holdRoom({ ...input, phone: request("room-102", 83, "07:00").phone }, randomUUID());
  assert.notEqual(replacement.booking.id, expired.id);
});

test("two same-price bookings and repeat mock payment remain distinct and consistent", async () => {
  const first = await holdRoom(request("room-102", 84, "11:00"), randomUUID());
  const second = await holdRoom(request("room-103", 84, "11:00"), randomUUID());
  const payments = await Promise.all([simulatePayment(first.booking), simulatePayment(first.booking)]);
  assert.ok(payments.every((item) => item.status === "PAID"));
  assert.equal((await simulatePayment(second.booking)).status, "PAID");
  const attempts = await client.paymentAttempt.findMany({ where: { bookingId: { in: [first.booking.id, second.booking.id] } } });
  assert.equal(attempts.length, 2);
  assert.notEqual(attempts[0].reference, attempts[1].reference);
});
