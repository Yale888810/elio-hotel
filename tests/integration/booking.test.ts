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

function request(roomId: string, days: number, time: string, expectedAmount = roomId === "room-201" ? 249_000 : 199_000): HoldRequest {
  const phone = "+8490" + randomInt(1_000_000, 10_000_000);
  numbers.add(phone);
  return {
    roomId, date: localParts(new Date(Date.now() + days * DAY)).date, time, package: "AFTERNOON",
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

test("visible catalog has two rooms and the server quotes all six prices", async () => {
  const short = request("room-101", 22, "14:00");
  const results = await availability(short);
  assert.equal(results.rooms.length, 2);
  for (const [room, base, overnight] of [["room-101", 199000, 349000], ["room-201", 249000, 449000]] as const) {
    for (const [pack, time, price] of [["AFTERNOON", "14:00", base], ["EVENING", "18:00", base], ["OVERNIGHT", "22:00", overnight]] as const) {
      assert.equal((await getQuote(client, room, { ...short, package: pack, time }, new Date())).amount, price);
    }
  }
  await assert.rejects(holdRoom({ ...short, expectedAmount: 1 }, randomUUID()), /QUOTE_CHANGED/);
});

test("concurrent holds are exclusive, retries are idempotent, and the cleaning boundary is half-open", async () => {
  const first = request("room-101", 23, "14:00");
  const second = request("room-101", 23, "14:00");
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

  const next = await holdRoom({ ...request("room-101", 23, "18:00"), package: "EVENING" }, randomUUID());
  assert.ok(next.booking.startAt >= occupancy.blockedTo);
  await assert.rejects(holdRoom(request("room-101", 23, "17:30"), randomUUID()), /INVALID_START/);

  await assert.rejects(guestBooking(booking.id, undefined), /NOT_FOUND/);
  await assert.rejects(guestBooking(booking.id, guestToken(booking.id, randomUUID())), /NOT_FOUND/);
  assert.equal((await guestBooking(booking.id, guestToken(booking.id, ids[winnerIndex]))).id, booking.id);
});

test("the worker releases a completed ten-minute hold and an expired hold cannot be paid", async () => {
  const input = request("room-101", 24, "14:00");
  const { booking } = await holdRoom(input, randomUUID());
  assert.ok(booking.holdExpiresAt.valueOf() - booking.createdAt.valueOf() <= 600_000);
  await expireHolds(booking.holdExpiresAt);
  const expired = await client.booking.findUniqueOrThrow({ where: { id: booking.id }, include: { occupancy: true } });
  assert.equal(expired.status, "EXPIRED");
  assert.equal(expired.occupancy?.active, false);
  await assert.rejects(simulatePayment(expired), /HOLD_EXPIRED/);
  const replacement = await holdRoom({ ...input, phone: request("room-101", 24, "14:00").phone }, randomUUID());
  assert.notEqual(replacement.booking.id, expired.id);
});

test("two bookings and repeat mock payment remain distinct and consistent", async () => {
  const first = await holdRoom(request("room-101", 25, "14:00"), randomUUID());
  const second = await holdRoom(request("room-201", 25, "14:00"), randomUUID());
  const payments = await Promise.all([simulatePayment(first.booking), simulatePayment(first.booking)]);
  assert.ok(payments.every((item) => item.status === "PAID"));
  assert.equal((await simulatePayment(second.booking)).status, "PAID");
  const attempts = await client.paymentAttempt.findMany({ where: { bookingId: { in: [first.booking.id, second.booking.id] } } });
  assert.equal(attempts.length, 2);
  assert.notEqual(attempts[0].reference, attempts[1].reference);
});

test("three adjacent slots produce one discounted booking that locks all hours and both gaps", async () => {
  const base = request("room-201", 28, "14:00");
  const input = { ...base, package: "FULL_DAY" as const, expectedAmount: 852300 };
  const now = new Date();
  const preview = await getQuote(client, input.roomId, input, now);
  assert.equal(preview.baseAmount, 947000);
  assert.equal(preview.discount, 94700);
  assert.equal(preview.amount, 852300);
  assert.equal(localParts(preview.endAt).time, "12:00");
  const consecutive = await getQuote(client, input.roomId, { ...base, package: "AFTERNOON_EVENING" }, now);
  assert.equal(consecutive.amount, 498000);
  assert.equal(consecutive.discount, 0);
  await assert.rejects(getQuote(client, input.roomId, { ...input, time: "18:00" }, now), /INVALID_START/);
  await assert.rejects(holdRoom({ ...input, expectedAmount: 1 }, randomUUID()), /QUOTE_CHANGED/);
  const result = await holdRoom(input, randomUUID());
  assert.equal(result.booking.amount, 852300);
  assert.equal(result.booking.discountAmount, 94700);
  for (const [code, time] of [["AFTERNOON", "14:00"], ["EVENING", "18:00"], ["OVERNIGHT", "22:00"]] as const) {
    await assert.rejects(getQuote(client, input.roomId, { date: input.date, package: code, time }, now), /ROOM_UNAVAILABLE/);
  }
  const gap = new Date(input.date + "T17:15:00+07:00");
  await assert.rejects(client.occupancy.create({ data: {
    roomId: input.roomId, kind: "MAINTENANCE", startAt: gap, endAt: new Date(+gap + 900000), blockedTo: new Date(+gap + 900000),
  } }), /occupancies_no_overlap/);
  const paid = await simulatePayment(result.booking);
  assert.equal(paid.amount, 852300);
  assert.equal(paid.status, "PAID");
});
