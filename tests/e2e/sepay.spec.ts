import { spawn } from "node:child_process";
import { once } from "node:events";
import { createHmac, randomBytes, randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { DAY, localParts } from "@/modules/booking/time";
import { hashPassword } from "@/modules/staff/password";
import { testDatabaseUrl } from "../test-database-url";

const dbUrl = testDatabaseUrl();
const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: dbUrl }) });
const origin = "http://localhost:3105";

test.afterAll(() => database.$disconnect());

test("signed SePay notifications update the active checkout and unlock a test code after verification", async ({ page, browser, request }, info) => {
  const bookingIds: string[] = [];
  const transactionIds: string[] = [];
  const password = randomBytes(24).toString("base64url");
  const operator = await database.staff.create({ data: { role: "MANAGER", username: "e2e-sepay-" + randomBytes(4).toString("hex"), passwordHash: await hashPassword(password) } });
  const staffContext = await browser.newContext({ baseURL: origin });
  let worker: ReturnType<typeof spawn> | undefined;
  const secret = process.env.ELIO_SEPAY_FIXTURE_SECRET;
  if (!secret) throw new Error("Missing Playwright fixture secret");

  async function hold(roomId: string, expectedAmount: number, offset = 21) {
    const date = localParts(new Date(Date.now() + offset * DAY)).date;
    const created = await page.request.post("/api/bookings", { headers: { Origin: origin, "Idempotency-Key": randomUUID() }, data: {
      name: "Khách thử SePay", phone: "+8490" + randomInt(1_000_000, 10_000_000), expectedAmount, acceptedPolicy: true,
      roomId, date, time: "14:00", package: "AFTERNOON",
    } });
    expect(created.status()).toBe(201);
    const { id } = await created.json() as { id: string };
    bookingIds.push(id);
    return database.booking.findUniqueOrThrow({ where: { id } });
  }

  let nextId = randomInt(100_000_000, 999_990_000);
  function notice(code: string | null, amount: number) {
    const now = new Date();
    const local = localParts(now);
    const id = nextId++;
    transactionIds.push(String(id));
    return { id, transactionDate: local.date + " " + local.time + ":" + String(now.getUTCSeconds()).padStart(2, "0"),
      accountNumber: "0000000000", subAccount: null, code, transferType: "in", transferAmount: amount };
  }

  function deliver(body: ReturnType<typeof notice>, valid = true) {
    const data = JSON.stringify(body);
    const timestamp = String(Math.floor(Date.now() / 1000));
    const signature = createHmac("sha256", valid ? secret! : "unrelated-fixture-key").update(timestamp + ".").update(data).digest("hex");
    return request.post("/api/payments/sepay", { data, headers: {
      "Content-Type": "application/json", "X-SePay-Timestamp": timestamp, "X-SePay-Signature": "sha256=" + signature,
    } });
  }

  try {
    const target = await hold("room-101", 199_000);
    const other = await hold("room-201", 249_000);
    const late = await hold("room-101", 199_000, 22);
    await page.goto("/vi/checkout?id=" + target.id);
    await expect(page.getByText("Đang giữ phòng", { exact: true })).toBeVisible();
    await expect(page.getByText("Thanh toán mô phỏng bằng webhook SePay.", { exact: false })).toBeVisible();
    await expect(page.getByRole("img", { name: "Mã QR chuyển khoản" })).toHaveCount(0);

    const denied = notice(target.paymentCode, target.amount);
    expect((await deliver(denied, false)).status()).toBe(401);
    expect(await database.paymentEvent.count({ where: { transaction: String(denied.id) } })).toBe(0);
    const wrong = notice(other.paymentCode, other.amount - 1);
    const missing = notice(null, other.amount);
    const overdue = notice(late.paymentCode, late.amount);
    await database.booking.update({ where: { id: late.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    for (const item of [wrong, missing, overdue]) expect((await deliver(item)).status()).toBe(200);
    for (const [item, reason] of [[wrong, "AMOUNT_MISMATCH"], [missing, "MISSING_PAYMENT_CODE"], [overdue, "HOLD_EXPIRED"]] as const) {
      const row = await database.paymentEvent.findUniqueOrThrow({ where: { provider_transaction: { provider: "sepay", transaction: String(item.id) } } });
      expect(row.status).toBe("PENDING");
      expect(row.reason).toBe(reason);
    }
    expect(await database.paymentAttempt.count({ where: { bookingId: { in: [other.id, late.id] } } })).toBe(0);
    expect((await database.booking.findUniqueOrThrow({ where: { id: late.id } })).status).toBe("EXPIRED");

    const good = notice(target.paymentCode, target.amount);
    const delivery = await deliver(good);
    expect(delivery.status()).toBe(200);
    expect(await delivery.json()).toEqual({ success: true });
    const sentAt = Date.now();
    expect((await deliver(good)).status()).toBe(200);
    await expect(page.getByText("Đã xác nhận đặt phòng", { exact: true })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Đặt phòng của bạn", level: 1 })).toBeVisible();
    const paidDelayMs = Date.now() - sentAt;
    expect(await database.paymentAttempt.count({ where: { bookingId: target.id } })).toBe(1);
    expect((await database.booking.findUniqueOrThrow({ where: { id: other.id } })).status).toBe("HELD");
    await expect(page.getByText("Mã nhận phòng thử nghiệm", { exact: true })).toHaveCount(0);

    const staff = await staffContext.newPage();
    await staff.goto("/admin");
    await staff.getByLabel("Tên đăng nhập").fill(operator.username);
    await staff.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await staff.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(staff.getByRole("heading", { name: "Lịch phòng" })).toBeVisible();
    const startAt = new Date(Date.now() - 60_000);
    const endAt = new Date(+startAt + 5 * 60 * 60_000);
    const [arrived] = await database.$transaction([
      database.booking.update({ where: { id: target.id }, data: { startAt, endAt, holdExpiresAt: startAt } }),
      database.occupancy.update({ where: { bookingId: target.id }, data: { startAt, endAt, blockedTo: new Date(+endAt + 30 * 60_000) } }),
    ]);
    await expect(page.getByText("Mã nhận phòng thử nghiệm", { exact: true })).toHaveCount(0);
    expect((await staff.request.post("/api/staff/operations", { headers: { Origin: origin },
      data: { action: "verify", id: target.id, version: arrived.version },
    })).status()).toBe(200);
    worker = spawn(process.execPath, ["--import", "tsx", "scripts/worker.ts"], { windowsHide: true, stdio: "ignore",
      env: { ...process.env, DATABASE_URL: dbUrl, PUBLIC_URL: origin, APP_MODE: "local", PAYMENT_PROVIDER: "sepay", LOCK_PROVIDER: "mock" },
    });
    const workerAt = Date.now();
    await expect(page.getByText("Mã nhận phòng thử nghiệm", { exact: true })).toBeVisible({ timeout: 30_000 });
    const pinDelayMs = Date.now() - workerAt;
    const view = await (await page.request.get("/api/bookings/" + target.id)).json();
    expect(view.access.simulated).toBe(true);
    expect(view.access.code).toMatch(/^\d{6}$/);
    expect((await request.get("/api/bookings/" + target.id)).status()).toBe(404);
    await page.screenshot({ path: info.outputPath("sepay-confirmed-fixture.png"), caret: "initial", fullPage: true,
      mask: [page.locator(".access-card strong")], maskColor: "#101010" });
    console.log("SePay browser metrics", JSON.stringify({ paidDelayMs, pinDelayMs, paymentRows: 1 }));
  } finally {
    if (worker && worker.exitCode === null && worker.signalCode === null) {
      const stopped = once(worker, "exit");
      worker.kill();
      await stopped;
    }
    await staffContext.close();
    await database.$transaction([
      database.doorCodeUse.deleteMany({ where: { bookingId: { in: bookingIds } } }),
      database.outboxJob.deleteMany({ where: { bookingId: { in: bookingIds } } }),
      database.paymentEvent.deleteMany({ where: { transaction: { in: transactionIds } } }),
      database.paymentAttempt.deleteMany({ where: { bookingId: { in: bookingIds } } }),
      database.occupancy.deleteMany({ where: { bookingId: { in: bookingIds } } }),
      database.auditEvent.deleteMany({ where: { entityId: { in: bookingIds } } }),
      database.booking.deleteMany({ where: { id: { in: bookingIds } } }),
      database.staff.delete({ where: { id: operator.id } }),
    ]);
  }
});
