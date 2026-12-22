import { test } from "node:test";
import assert from "node:assert/strict";
import { holdDeadline, localParts, stayWindow, timeSlots } from "@/modules/booking/time";
import { rateFor, type Rate } from "@/modules/pricing/pricing";
import { localMockEnabled } from "@/lib/env";

const config = { code: "OVERNIGHT", durationMinutes: 300, stepMinutes: 30, firstStartMinute: 0, lastStartMinute: 1410 } as const;
const start = { date: "2030-01-10", time: "22:00", package: "OVERNIGHT" } as const;
const now = new Date("2030-01-10T14:25:00Z");

test("an overnight booking crosses midnight and includes the configured cleaning buffer", () => {
  const window = stayWindow(start, config, 30, now);
  assert.equal(window.startAt.toISOString(), "2030-01-10T15:00:00.000Z");
  assert.deepEqual(localParts(window.endAt), { date: "2030-01-11", time: "12:00" });
  assert.deepEqual(localParts(window.blockedTo), { date: "2030-01-11", time: "12:30" });
});

test("day slots end on the same date and cannot be forged", () => {
  const fresh = new Date("2030-01-09T12:00:00Z");
  for (const [code, time, end] of [["AFTERNOON", "14:00", "17:00"], ["EVENING", "18:00", "21:00"]] as const) {
    const offer = { ...config, code };
    assert.deepEqual(localParts(stayWindow({ ...start, package: code, time }, offer, 30, fresh).endAt), { date: start.date, time: end });
    assert.throws(() => stayWindow({ ...start, package: code, time: "22:00" }, offer, 30, fresh), /INVALID_START/);
  }
});

test("hold deadline is capped at ten minutes or the start, whichever comes first", () => {
  assert.equal(holdDeadline(now, new Date("2030-01-10T14:30:00Z")).toISOString(), "2030-01-10T14:30:00.000Z");
  assert.equal(holdDeadline(now, new Date("2030-01-10T20:30:00Z")).toISOString(), "2030-01-10T14:35:00.000Z");
});

test("invalid dates, past times, and off-grid times are rejected", () => {
  assert.throws(() => stayWindow({ ...start, date: "2030-02-30" }, config, 30, now), /INVALID_START/);
  assert.throws(() => stayWindow({ ...start, time: "21:00" }, config, 30, now), /INVALID_START/);
  assert.throws(() => stayWindow({ ...start, time: "21:31" }, config, 30, now), /INVALID_START/);
  assert.deepEqual(timeSlots({ ...config, firstStartMinute: 420, lastStartMinute: 500 }), ["22:00"]);
});

test("a local holiday rate outranks weekend and weekday rates", () => {
  const rates: Rate[] = [
    { package: "SHORT", kind: "BASE", date: null, amount: 275_000 },
    { package: "SHORT", kind: "WEEKEND", date: null, amount: 300_000 },
    { package: "SHORT", kind: "DATE", date: new Date("2030-01-12T00:00:00Z"), amount: 350_000 },
  ];
  assert.equal(rateFor(rates, "SHORT", "2030-01-12")?.amount, 350_000);
  assert.equal(rateFor(rates, "SHORT", "2030-01-13")?.amount, 300_000);
  assert.equal(rateFor(rates, "SHORT", "2030-01-11")?.amount, 275_000);
});

test("mock payment and access are refused in production and at non-loopback origins", () => {
  const keys = ["NODE_ENV", "APP_MODE", "PAYMENT_PROVIDER", "LOCK_PROVIDER", "PUBLIC_URL"];
  const original = keys.map((key) => process.env[key]);
  try {
    Object.assign(process.env, { NODE_ENV: "production", APP_MODE: "local", PAYMENT_PROVIDER: "mock", LOCK_PROVIDER: "disabled", PUBLIC_URL: "http://localhost:3000" });
    assert.throws(localMockEnabled, /restricted/);
    Object.assign(process.env, { NODE_ENV: "development", PUBLIC_URL: "https://example.invalid" });
    assert.throws(localMockEnabled, /restricted/);
    process.env.PUBLIC_URL = "http://localhost:3000";
    assert.equal(localMockEnabled(), true);
  } finally {
    keys.forEach((key, index) => {
      if (original[index] === undefined) delete process.env[key];
      else process.env[key] = original[index];
    });
  }
});
