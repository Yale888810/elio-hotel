import { randomInt, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { db } from "@/lib/db";
import { localPreview } from "@/lib/env";
import { sha256 } from "@/lib/security";
import { holdRoom } from "@/modules/booking/holds";
import { DAY, localParts } from "@/modules/booking/time";
import { checkPancake, readPancakeHistory } from "@/modules/payments/pancake";
import { findRehearsalCredit, pancakeBookingCode } from "@/modules/payments/pancake-rehearsal";
import { settleBooking } from "@/modules/payments/settlement";
import { testDatabaseUrl } from "../tests/test-database-url";

const amount = 2_000;
const phonePrefix = "+8492";
const testName = "Pancake Techcombank rehearsal";

async function start() {
  const date = localParts(new Date(Date.now() + 2 * DAY)).date;
  const room = await db().room.findUniqueOrThrow({ where: { id: "room-101" } });
  const id = "pancake-rehearsal-" + date;
  await db().rateRule.upsert({ where: { id }, update: {}, create: {
    id, roomTypeId: room.roomTypeId, kind: "DATE", date: new Date(date + "T00:00:00Z"), package: "AFTERNOON", amount,
  } });
  const { booking } = await holdRoom({ roomId: room.id, date, time: "14:00", package: "AFTERNOON", name: testName,
    phone: phonePrefix + randomInt(1_000_000, 10_000_000), expectedAmount: amount, acceptedPolicy: true }, randomUUID());
  console.log(JSON.stringify({ code: booking.paymentCode, amount, deadline: booking.holdExpiresAt.toISOString() }));
}

async function watch(code: string, shopId: string, key: string, partner: string) {
  if (!pancakeBookingCode.test(code)) throw new Error("INVALID_BOOKING_CODE");
  const client = db();
  const booking = await client.booking.findUnique({ where: { paymentCode: code } });
  if (!booking || booking.environment !== "TEST" || booking.guestName !== testName || booking.amount !== amount) {
    throw new Error("REHEARSAL_BOOKING_REQUIRED");
  }
  console.log("Waiting for Pancake to report the rehearsal transfer.");
  while (true) {
    const credit = findRehearsalCredit(await readPancakeHistory(shopId, key), code, amount, partner);
    if (credit) {
      const reference = sha256(shopId + ":" + credit.reference);
      const result = await client.$transaction((tx) => settleBooking(tx, booking, {
        ...credit, reference, provider: "pancake-rehearsal", paymentCode: code, environment: "TEST",
      }, new Date()));
      if (result.issue || !result.booking) throw new Error(result.issue ?? "REHEARSAL_FAILED");
      const receipts = await client.paymentAttempt.count({ where: { bookingId: booking.id, provider: "pancake-rehearsal" } });
      console.log(JSON.stringify({ amount, status: result.booking.status, receipts }));
      return;
    }
    if (booking.holdExpiresAt <= new Date()) throw new Error("REHEARSAL_HOLD_EXPIRED");
    await delay(5000);
  }
}

async function main() {
  if (!localPreview()) throw new Error("LOCAL_PREVIEW_REQUIRED");
  const target = new URL(process.env.DATABASE_URL!);
  target.pathname = "/elio_pancake_rehearsal_test";
  process.env.ELIO_TEST_DATABASE_URL = target.href;
  process.env.DATABASE_URL = testDatabaseUrl();
  const [action, code] = process.argv.slice(2);
  const shopId = process.env.PANCAKE_SHOP_ID?.trim();
  const key = process.env.PANCAKE_API_KEY?.trim();
  const partner = process.env.PANCAKE_REHEARSAL_PARTNER?.trim();
  if (!shopId || !key || !partner || !/^\d{5,32}$/.test(partner)) throw new Error("REHEARSAL_CONFIG_REQUIRED");
  if (action === "start") {
    await checkPancake(shopId, key);
    await start();
  } else if (action === "watch" && code) await watch(code, shopId, key, partner);
  else throw new Error("USE_START_OR_WATCH");
}

main().catch((error: unknown) => {
  console.error(error instanceof Error && /^[A-Z_0-9]+$/.test(error.message) ? error.message : "Pancake rehearsal failed.");
  process.exitCode = 1;
}).finally(() => process.env.DATABASE_URL?.includes("/elio_pancake_rehearsal_test") ? db().$disconnect() : undefined);
