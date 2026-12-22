import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { setTimeout as delay } from "node:timers/promises";
import { chromium } from "@playwright/test";
import { Secret } from "otpauth";
import { db } from "@/lib/db";
import { seal } from "@/lib/sealed";
import { holdRoom } from "@/modules/booking/holds";
import { DAY, localParts } from "@/modules/booking/time";
import { hashPassword } from "@/modules/staff/password";
import { staffTotp } from "@/modules/staff/mfa";
import { testDatabaseUrl } from "./test-database-url";

process.env.DATABASE_URL = testDatabaseUrl();
Object.assign(process.env, { APP_MODE: "local", PUBLIC_URL: "http://localhost:3110", PAYMENT_PROVIDER: "mock", LOCK_PROVIDER: "disabled" });
const client = db();
const identity = "prod-fixture-" + randomBytes(6).toString("hex");
const date = localParts(new Date(Date.now() + 27 * DAY)).date;
const draft = { date, time: "14:00", package: "AFTERNOON" as const, roomId: "room-201", name: "Synthetic production smoke",
  phone: "+8490" + randomInt(1_000_000, 10_000_000), expectedAmount: 249_000, acceptedPolicy: true as const };

async function server(port: number, mode: "disabled" | "manual", check: (base: string) => Promise<void>) {
  const base = "http://localhost:" + port;
  const child = spawn(process.execPath, ["node_modules/next/dist/bin/next", "start", "--hostname", "127.0.0.1", "--port", String(port)], {
    env: { ...process.env, NODE_ENV: "production", APP_MODE: "staging", PUBLIC_URL: base, PAYMENT_PROVIDER: mode, LOCK_PROVIDER: "disabled", BOOKING_OPEN: "false" },
    stdio: "ignore", windowsHide: true,
  });
  try {
    for (let index = 0; index < 60; index++) {
      if (child.exitCode !== null) throw new Error("Production server exited before readiness");
      const health = await fetch(base + "/api/health", { signal: AbortSignal.timeout(1500) }).catch(() => null);
      if (health?.ok) { await check(base); return; }
      await delay(350);
    }
    throw new Error("Production server failed its health check");
  } finally {
    child.kill();
  }
}

async function run() {
  const { booking } = await holdRoom(draft, randomUUID());
  try {
    await server(3110, "disabled", async (base) => {
      const page = await fetch(base + "/vi");
      assert.equal(page.status, 200);
      const csp = page.headers.get("content-security-policy") ?? "";
      const nonce = /'nonce-([^']+)'/.exec(csp)?.[1];
      const markup = await page.text();
      assert.ok(nonce && markup.includes('nonce="' + nonce + '"'));
      const response = await fetch(base + "/api/bookings", { method: "POST",
        headers: { Origin: base, "Content-Type": "application/json", "Idempotency-Key": randomUUID() }, body: JSON.stringify(draft),
      });
      assert.equal(response.status, 403);
      assert.equal((await response.json()).code, "ORDER_CLOSED");
      assert.equal((await fetch(base + "/api/bookings/" + booking.id + "/checkout", { method: "POST", headers: { Origin: base } })).status, 404);
      console.log("Production local disabled: health, CSP nonce, booking closed, mock endpoint blocked.");
    });

    const password = randomBytes(24).toString("base64url");
    const secret = new Secret({ size: 20 }).base32;
    const staff = await client.staff.create({ data: { username: identity, passwordHash: await hashPassword(password), role: "OWNER" } });
    await client.staff.update({ where: { id: staff.id }, data: { mfaSecret: seal("mfa:" + staff.id, secret) } });
    await server(3111, "manual", async (base) => {
      const browser = await chromium.launch();
      try {
        const page = await browser.newPage();
        await page.goto(base + "/admin");
        await page.getByLabel("Tên đăng nhập").fill(identity);
        await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
        const code = staffTotp(identity, secret).generate();
        await page.getByLabel("Mã xác thực MFA").fill(code);
        await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
        await page.getByRole("heading", { name: "Quản trị khách sạn" }).waitFor();
        const receipt = { action: "manual-confirm", id: booking.id, version: booking.version, amount: booking.amount,
          reference: "fixture-" + randomUUID(), reason: "Verified synthetic fixture" };
        const result = await page.request.post(base + "/api/staff/operations", { headers: { Origin: base }, data: receipt });
        assert.equal(result.status(), 200);
        assert.equal((await client.booking.findUniqueOrThrow({ where: { id: booking.id } })).status, "PAID");
        const second = await browser.newPage();
        await second.goto(base + "/admin");
        await second.getByLabel("Tên đăng nhập").fill(identity);
        await second.getByLabel("Mật khẩu", { exact: true }).fill(password);
        await second.getByLabel("Mã xác thực MFA").fill(code);
        await second.getByRole("button", { name: "Đăng nhập", exact: true }).click();
        await second.getByRole("alert").filter({ hasText: "Không thể đăng nhập" }).waitFor();
        console.log("Production local manual: MFA login, replay rejection, staff confirmation against test DB.");
      } finally {
        await browser.close();
      }
    });
  } finally {
    await client.$transaction([
      client.outboxJob.deleteMany({ where: { bookingId: booking.id } }),
      client.paymentAttempt.deleteMany({ where: { bookingId: booking.id } }),
      client.occupancy.deleteMany({ where: { bookingId: booking.id } }),
      client.auditEvent.deleteMany({ where: { entityId: booking.id } }),
      client.booking.delete({ where: { id: booking.id } }),
      client.staff.deleteMany({ where: { username: identity } }),
    ]);
  }
}
run().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Production smoke failed");
  process.exitCode = 1;
}).finally(() => client.$disconnect());
