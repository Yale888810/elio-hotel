import assert from "node:assert/strict";
import { createHmac, randomInt, randomUUID } from "node:crypto";
import { readFile, rm } from "node:fs/promises";
import { join } from "node:path";
import { after, test } from "node:test";
import { db } from "@/lib/db";
import { holdRoom, guestBooking, type HoldRequest } from "@/modules/booking/holds";
import { DAY, localParts } from "@/modules/booking/time";
import { testDatabaseUrl } from "../test-database-url";
import { localInbox, requestRecovery, verifyRecovery } from "@/modules/booking/recovery";
import { changeBooking, changeStayStatus, verifyGuest,
  requestCancellation, decideCancellation, recordRefund, moveCleaning } from "@/modules/operations/orders";
import { simulatePayment } from "@/modules/payments/mock";
import { extensionQuote, holdExtension } from "@/modules/booking/extensions";
import { guestAccess, processAccessJob } from "@/modules/operations/access";
import { recordDoorCode, revokeDoorCode } from "@/modules/operations/manual-access";
import { parseSePay, reconcileSePay, verifySePay, type SePayConfig } from "@/modules/payments/sepay";
import { processBookingMail } from "@/modules/mail/booking-mail";

process.env.DATABASE_URL = testDatabaseUrl();
process.env.APP_MODE = "local";
process.env.PAYMENT_PROVIDER = "mock";
process.env.PUBLIC_URL = "http://localhost:3105";
const database = db();
const owner = { id: randomUUID(), role: "OWNER" as const };
const ids: string[] = [];
const maintenance: string[] = [];
const eventIds: string[] = [];
const codes: string[] = [];
const today = new Date();
const date = (offset: number) => localParts(new Date(+today + offset * DAY)).date;
const email = "fixture-" + randomUUID() + "@example.test";
const previewFile = (id: string) => join(".local", "mail-preview", id + ".eml");

function draft(roomId: string, offset: number, time = "14:00", amount = roomId === "room-201" ? 249_000 : 199_000): HoldRequest {
  return { roomId, date: date(offset), time, package: "AFTERNOON", expectedAmount: amount,
    name: "Synthetic guest", phone: "+8490" + randomInt(1_000_000, 10_000_000), acceptedPolicy: true };
}

async function create(input: HoldRequest) {
  const { booking } = await holdRoom(input, randomUUID());
  ids.push(booking.id);
  return booking;
}

after(async () => {
  const mail = await database.outboxJob.findMany({ where: { bookingId: { in: ids }, kind: { startsWith: "MAIL_" } } });
  await Promise.all(mail.map((job) => rm(previewFile(job.id), { force: true })));
  await database.$transaction(async (tx) => {
    const extensions = await tx.stayExtension.findMany({ where: { bookingId: { in: ids } }, select: { id: true } });
    await tx.occupancy.deleteMany({ where: { OR: [{ id: { in: maintenance } }, { bookingId: { in: ids } }, { extensionId: { in: extensions.map((item) => item.id) } }] } });
    await tx.paymentEvent.deleteMany({ where: { transaction: { in: eventIds } } });
    await tx.paymentAttempt.deleteMany({ where: { bookingId: { in: ids } } });
    await tx.localMail.deleteMany({ where: { bookingId: { in: ids } } });
    await tx.outboxJob.deleteMany({ where: { bookingId: { in: ids } } });
    await tx.doorCodeUse.deleteMany({ where: { bookingId: { in: ids } } });
    await tx.booking.deleteMany({ where: { id: { in: ids } } });
    await tx.voucher.deleteMany({ where: { code: { in: codes } } });
    await tx.auditEvent.deleteMany({ where: { OR: [{ actorId: owner.id }, { entityId: { in: ids } }] } });
  });
  await database.$disconnect();
});

test("recovery is one-use and a fresh guest session cannot access another reservation", async () => {
  const order = await create({ ...draft("room-101", 13), recoveryEmail: email });
  await requestRecovery(order.id, "wrong@example.test");
  assert.equal(await localInbox(order.id, email), null);
  await requestRecovery(order.id, email);
  const item = await localInbox(order.id, email);
  assert.ok(item);
  const token = await verifyRecovery(order.id, item.code);
  assert.equal((await guestBooking(order.id, token)).id, order.id);
  await assert.rejects(verifyRecovery(order.id, item.code), /NOT_FOUND/);
  await assert.rejects(guestBooking(randomUUID(), token), /NOT_FOUND/);
});

test("one remaining voucher cannot be used by concurrent reservations in different rooms", async () => {
  const code = "TEST-" + randomInt(10_000_000, 99_999_999);
  codes.push(code);
  await database.voucher.create({ data: {
    branchId: "can-tho", code, amount: 20_000, maxUses: 1, startsAt: new Date(Date.now() - DAY), endsAt: new Date(Date.now() + DAY),
  } });
  const result = await Promise.allSettled([create({ ...draft("room-201", 14), voucher: code, expectedAmount: 229_000 }),
    create({ ...draft("room-101", 14), voucher: code, expectedAmount: 179_000 })]);
  assert.equal(result.filter((value) => value.status === "fulfilled").length, 1);
  const blocked = result.find((value) => value.status === "rejected");
  assert.match(String(blocked?.reason), /VOUCHER_UNAVAILABLE/);
});

test("fixed-slot paid orders cannot be extended into arbitrary hours", async () => {
  const booking = await simulatePayment(await create(draft("room-101", 15)));
  await assert.rejects(extensionQuote(database, booking, "SHORT"), /INVALID_STATE/);
  await assert.rejects(holdExtension(booking, "SHORT", booking.amount, booking.version), /INVALID_STATE/);
  assert.equal(+(await database.booking.findUniqueOrThrow({ where: { id: booking.id } })).endAt, +booking.endAt);
});

test("concurrent staff changes keep a single version and paid cancellation requires a separate refund record", async () => {
  const booking = await simulatePayment(await create(draft("room-101", 16)));
  const attempts = await Promise.allSettled([16, 17].map((offset) =>
    changeBooking(owner, booking, booking.version, "room-101", draft("room-101", offset))));
  assert.equal(attempts.filter((item) => item.status === "fulfilled").length, 1);
  const current = await database.booking.findUniqueOrThrow({ where: { id: booking.id } });
  assert.equal(current.version, booking.version + 1);
  await requestCancellation(current, current.version, "Synthetic request");
  const pending = await database.booking.findUniqueOrThrow({ where: { id: booking.id } });
  await decideCancellation(owner, pending, pending.version, true, pending.amount, "Approved from fixture policy");
  await recordRefund(owner, pending.id, "test-" + randomUUID());
  await assert.rejects(recordRefund(owner, pending.id, "test-" + randomUUID()), /VERSION_CONFLICT/);
  assert.equal((await database.occupancy.findUniqueOrThrow({ where: { bookingId: pending.id } })).active, false);
});

test("SePay authenticates raw bytes and reconciles duplicate, mismatched, and late deposits without resurrecting a room", async () => {
  const config: SePayConfig = { auth: "hmac", secret: randomUUID(), account: "0000000000", subAccount: "TESTVA", bank: "FIXTURE", qrAccount: "0000000001", mode: "test" };
  const order = await create(draft("room-101", 17));
  const other = await create(draft("room-201", 20));
  const now = new Date();
  const local = localParts(now);
  const second = String(now.getUTCSeconds()).padStart(2, "0");
  const payload = { id: randomInt(10_000_000, 99_999_999), transactionDate: local.date + " " + local.time + ":" + second,
    accountNumber: config.account, subAccount: config.subAccount, code: order.paymentCode, transferType: "in", transferAmount: order.amount };
  const bytes = Buffer.from(JSON.stringify(payload));
  const time = String(Math.floor(+now / 1000));
  const headers = new Headers({
    "x-sepay-timestamp": time,
    "x-sepay-signature": "sha256=" + createHmac("sha256", config.secret).update(time + ".").update(bytes).digest("hex"),
  });
  verifySePay(config, headers, bytes, now);
  assert.throws(() => verifySePay(config, headers, Buffer.concat([bytes, Buffer.from(" ")]), now), /FORBIDDEN/);
  assert.throws(() => verifySePay(config, headers, bytes, new Date(+now + 301_000)), /FORBIDDEN/);
  const parsed = parseSePay(bytes);
  eventIds.push(parsed.id);
  const deliveries = await Promise.all([reconcileSePay(config, parsed, now), reconcileSePay(config, parsed, now)]);
  assert.deepEqual(deliveries, ["APPLIED", "APPLIED"]);
  const wrong = { ...parsed, id: String(payload.id + 1), code: other.paymentCode, transferAmount: 1 };
  const late = { ...parsed, id: String(payload.id + 2), code: other.paymentCode, transferAmount: other.amount };
  eventIds.push(wrong.id, late.id);
  assert.equal(await reconcileSePay(config, wrong, now), "PENDING");
  assert.equal(await reconcileSePay(config, late, new Date(+other.holdExpiresAt + 1)), "PENDING");
  assert.equal(await database.paymentAttempt.count({ where: { bookingId: { in: [order.id, other.id] } } }), 1);
  assert.equal((await database.booking.findUniqueOrThrow({ where: { id: other.id } })).status, "EXPIRED");
});

test("simulator retries after an offline attempt, protects the PIN window, and revokes access on checkout", async () => {
  process.env.LOCK_PROVIDER = "mock";
  process.env.LOCK_SIM_OFFLINE = "true";
  try {
    const booking = await simulatePayment(await create(draft("room-201", 18)));
    await verifyGuest(owner, booking, booking.version);
    for (let i = 0; i < 60 && await processAccessJob(); i++) { /* bounded drain */ }
    const offline = await database.outboxJob.findFirst({ where: { bookingId: booking.id, lastError: "SIMULATOR_OFFLINE" } });
    assert.ok(offline);
    assert.equal((await database.booking.findUniqueOrThrow({ where: { id: booking.id } })).status, "PAID");
    delete process.env.LOCK_SIM_OFFLINE;
    const simulated = new Date(Date.now() + 120_000);
    for (let i = 0; i < 60 && await processAccessJob(simulated); i++) { /* bounded drain */ }
    assert.equal(await guestAccess(booking.id), null);
    assert.equal((await guestAccess(booking.id, new Date(+booking.startAt + 1000)))?.simulated, true);
    const occupied = await database.booking.update({ where: { id: booking.id }, data: { stayStatus: "IN_HOUSE" } });
    await changeStayStatus(owner, occupied, occupied.version, "check-out");
    assert.equal(await guestAccess(booking.id, new Date(+booking.startAt + 1000)), null);
    const task = await database.housekeepingTask.findUniqueOrThrow({ where: { bookingId: booking.id } });
    const cleaner = { id: owner.id, role: "HOUSEKEEPING" as const };
    await moveCleaning(cleaner, task.id, task.version, "CLEANING");
    await moveCleaning(cleaner, task.id, task.version + 1, "READY");
    assert.equal((await database.housekeepingTask.findUniqueOrThrow({ where: { id: task.id } })).status, "READY");
  } finally {
    delete process.env.LOCK_SIM_OFFLINE;
    process.env.LOCK_PROVIDER = "disabled";
  }
});

test("manual PIN needs confirmation, cannot be reused, and can be replaced and revoked with audit", async () => {
  const first = await simulatePayment(await create(draft("room-101", 19)));
  const second = await simulatePayment(await create(draft("room-201", 19)));
  const pin = String(randomInt(1_000_000, 9_999_999));
  const replacement = String(Number(pin) + 1);
  const options = { version: first.version, pin, start: first.startAt, end: first.endAt, confirmed: true, oldRemoved: false };
  await assert.rejects(recordDoorCode(owner, first, { ...options, confirmed: false }), /INVALID_INPUT/);
  await assert.rejects(recordDoorCode({ id: owner.id, role: "HOUSEKEEPING" }, first, options), /FORBIDDEN/);
  await recordDoorCode(owner, first, options);
  assert.equal(await guestAccess(first.id, new Date(+first.startAt + 1000)), null);
  await assert.rejects(recordDoorCode(owner, second, { ...options, version: second.version }), /PIN_REUSED/);
  const latest = () => database.booking.findUniqueOrThrow({ where: { id: first.id } });
  await verifyGuest(owner, first, (await latest()).version);
  assert.equal(await guestAccess(first.id, new Date(+first.startAt - 1)), null);
  assert.equal((await guestAccess(first.id, new Date(+first.startAt + 1)))?.code, pin);
  assert.equal(await guestAccess(first.id, first.endAt), null);
  await recordDoorCode(owner, first, { ...options, version: (await latest()).version, pin: replacement });
  const stored = await database.accessGrant.findUniqueOrThrow({ where: { bookingId: first.id } });
  assert.notEqual(stored.secret, replacement);
  assert.equal((await guestAccess(first.id, new Date(+first.startAt + 1)))?.code, replacement);
  await revokeDoorCode(owner, first, (await latest()).version, false);
  assert.equal(await guestAccess(first.id, new Date(+first.startAt + 1)), null);
  await assert.rejects(recordDoorCode(owner, second, { ...options, version: second.version, pin: replacement }), /PIN_REUSED/);
  const events = await database.auditEvent.findMany({ where: { entityId: first.id, action: { startsWith: "access.manual_" } } });
  assert.equal(events.length, 3);
  assert.equal(JSON.stringify(events).includes(replacement), false);
});

test("booking and manual check-in emails follow the payment, verification, and PIN window", async () => {
  const order = await create({ ...draft("room-101", 24), recoveryEmail: email });
  const mail = (kind: string) => database.outboxJob.findFirst({ where: { bookingId: order.id, kind } });
  async function drain(at = new Date()) {
    for (let i = 0; i < 60 && await processBookingMail(at); i++) { /* bounded drain */ }
  }
  async function preview(kind: string) {
    const job = await mail(kind);
    assert.ok(job?.doneAt);
    const body = await readFile(previewFile(job.id), "utf-8");
    assert.ok(body.includes(email));
    assert.ok(body.replace(/=\r?\n/g, "").includes("checkout?id=3D" + order.id));
    return body;
  }

  await drain();
  assert.match(await preview("MAIL_HELD"), /^Subject: .*(?:\[TEST\]|=5BTEST=5D)/m);
  const paid = await simulatePayment(order);
  await drain();
  await preview("MAIL_PAID");

  const pin = String(randomInt(1_000_000, 9_999_999));
  await recordDoorCode(owner, paid, { version: paid.version, pin, start: paid.startAt, end: paid.endAt, confirmed: true, oldRemoved: false });
  assert.equal(await mail("MAIL_ACCESS"), null);
  const latest = await database.booking.findUniqueOrThrow({ where: { id: order.id } });
  await verifyGuest(owner, latest, latest.version);
  const scheduled = await mail("MAIL_ACCESS");
  assert.ok(scheduled);
  assert.equal(+scheduled.dueAt, +paid.startAt);
  await drain(new Date(+paid.startAt - 1));
  assert.equal((await mail("MAIL_ACCESS"))?.doneAt, null);
  await drain(paid.startAt);
  await drain(new Date(+paid.startAt + 30_000));
  assert.equal((await mail("MAIL_ACCESS"))?.attempts, 1);
  assert.ok(!(await preview("MAIL_ACCESS")).includes(pin));
  assert.equal((await guestAccess(order.id, paid.startAt))?.code, pin);
});
