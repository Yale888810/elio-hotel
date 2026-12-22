import { createHash, randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaClient } from "@/generated/prisma/client";
import { PrismaPg } from "@prisma/adapter-pg";
import { DAY, localParts } from "@/modules/booking/time";
import { testDatabaseUrl } from "../test-database-url";

const origin = "http://localhost:3105";
const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
test.afterAll(() => database.$disconnect());

test("Pancake test QR stays unique and checkout follows verified credit exactly once", async ({ page, request }, info) => {
  const bookingIds: string[] = [];
  const transactions: string[] = [];
  const orderId = randomInt(100000, 900000000);
  const secret = process.env.ELIO_PANCAKE_FIXTURE_SECRET;
  if (!secret) throw new Error("Missing local fixture secret");

  async function hold(roomId: string, offset: number, amount: number) {
    const date = localParts(new Date(Date.now() + offset * DAY)).date;
    const result = await page.request.post("/api/bookings", {
      headers: { Origin: origin, "Idempotency-Key": randomUUID() },
      data: { date, roomId, time: "14:00", package: "AFTERNOON", name: "Pancake test guest",
        phone: "+8493" + randomInt(1_000_000, 9_999_999), expectedAmount: amount, acceptedPolicy: true },
    });
    expect(result.status()).toBe(201);
    const { id } = await result.json();
    bookingIds.push(id);
    const booking = await database.booking.findUniqueOrThrow({ where: { id } });
    if (!booking.paymentCode) throw new Error("Missing payment reference");
    return { ...booking, paymentCode: booking.paymentCode };
  }

  function credit(reference: string | null, amount: number) {
    const transaction = randomUUID();
    transactions.push(transaction);
    return { transaction, reference, amount, recipient: "ELIO-TEST-QR", direction: "credit", currency: "VND", occurredAt: new Date().toISOString() };
  }

  async function deliver(data: ReturnType<typeof credit>, key = secret) {
    return request.post("/api/payments/pancake/sandbox", { data, headers: { "X-Elio-Sandbox": key! } });
  }

  try {
    const first = await hold("room-101", 25, 199000);
    const other = await hold("room-101", 26, 199000);
    expect(first.paymentCode).not.toBe(other.paymentCode);
    const firstView = await page.request.get("/api/bookings/" + first.id);
    const secondView = await page.request.get("/api/bookings/" + other.id);
    const firstQr = (await firstView.json()).payment.qr;
    const secondQr = (await secondView.json()).payment.qr;
    expect(firstQr).toMatch(/^data:image\/png;base64,/);
    expect(firstQr).not.toBe(secondQr);

    await page.goto("/vi/checkout?id=" + first.id);
    await expect(page.getByRole("img", { name: "Mã QR thử nghiệm của đơn" })).toBeVisible();
    await expect(page.locator(".transfer-panel")).toContainText(first.paymentCode);
    await expect(page.getByRole("button", { name: "Mô phỏng đã thanh toán" })).toHaveCount(0);
    await page.setViewportSize({ width: 390, height: 844 });
    await page.screenshot({ path: info.outputPath("pancake-test-qr.png"), fullPage: true });

    const payment = credit(first.paymentCode, first.amount);
    expect((await deliver(payment, "invalid")).status()).toBe(403);
    for (const [notice, reason] of [
      [credit(null, first.amount), "MISSING_PAYMENT_CODE"],
      [credit("ELIO0000000000000000", first.amount), "UNKNOWN_PAYMENT_CODE"],
      [credit(first.paymentCode, first.amount - 1), "AMOUNT_MISMATCH"],
      [{ ...credit(first.paymentCode, first.amount), recipient: "WRONG-QR" }, "RECIPIENT_MISMATCH"],
      [{ ...credit(first.paymentCode, first.amount), direction: "debit" }, "NOT_INCOMING"],
      [{ ...credit(first.paymentCode, first.amount), currency: "USD" }, "CURRENCY_MISMATCH"],
    ] as const) {
      expect(await (await deliver(notice)).json()).toEqual({ status: "PENDING" });
      const review = await database.paymentEvent.findUniqueOrThrow({
        where: { provider_transaction: { provider: "pancake-sandbox", transaction: notice.transaction } },
      });
      expect(review.reason).toBe(reason);
    }

    const editedOrder = await request.post("/api/payments/pancake", {
      headers: { "X-Elio-Pancake": secret },
      data: { id: orderId, shop_id: 17, updated_at: new Date().toISOString(), charged_by_qrpay: first.amount },
    });
    expect(await editedOrder.json()).toEqual({ observed: true, settled: false });
    await expect(page.locator(".checkout-panel h2")).toHaveText("Đang giữ phòng");
    expect(await database.paymentAttempt.count({ where: { bookingId: first.id } })).toBe(0);

    await database.booking.update({ where: { id: other.id }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    expect(await (await deliver(credit(other.paymentCode, other.amount))).json()).toEqual({ status: "PENDING" });
    expect((await database.booking.findUniqueOrThrow({ where: { id: other.id } })).status).toBe("EXPIRED");

    const receipts = await Promise.all([deliver(payment), deliver(payment)]);
    for (const receipt of receipts) expect(await receipt.json()).toEqual({ status: "APPLIED" });
    // The browser stays on the same checkout URL and picks up the DB update through its normal polling.
    await expect(page.locator(".checkout-panel h2")).toHaveText("Đã xác nhận mô phỏng");
    await expect(page.getByRole("img", { name: "Mã QR thử nghiệm của đơn" })).toHaveCount(0);
    await page.screenshot({ path: info.outputPath("pancake-test-confirmed.png"), fullPage: true });
    expect(await database.paymentAttempt.count({ where: { bookingId: first.id } })).toBe(1);
    expect(await database.paymentAttempt.count({ where: { bookingId: other.id } })).toBe(0);
    expect(await (await deliver({ ...payment, amount: payment.amount + 1 })).json()).toEqual({ status: "PENDING" });
    expect((await database.booking.findUniqueOrThrow({ where: { id: first.id } })).status).toBe("PAID");
  } finally {
    const noticeId = createHash("sha256").update("pancake:17:" + orderId).digest("hex");
    await database.$transaction([
      database.paymentEvent.deleteMany({ where: { provider: "pancake-sandbox", transaction: { in: transactions } } }),
      database.auditEvent.deleteMany({ where: { entityId: { in: [...bookingIds, noticeId] } } }),
      database.outboxJob.deleteMany({ where: { bookingId: { in: bookingIds } } }),
      database.paymentAttempt.deleteMany({ where: { bookingId: { in: bookingIds } } }),
      database.occupancy.deleteMany({ where: { bookingId: { in: bookingIds } } }),
      database.booking.deleteMany({ where: { id: { in: bookingIds } } }),
    ]);
  }
});
