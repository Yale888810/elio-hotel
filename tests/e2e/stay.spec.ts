import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { hashPassword } from "@/modules/staff/password";
import { DAY, localParts } from "@/modules/booking/time";
import { testDatabaseUrl } from "../test-database-url";

const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
const date = localParts(new Date(Date.now() + 47 * DAY)).date;
const phone = "+8490" + randomInt(1_000_000, 10_000_000);
const owner = "e2e-" + randomBytes(5).toString("hex");
const password = randomBytes(24).toString("base64url");

test.afterAll(async () => {
  const where = { booking: { guestPhone: phone } };
  await database.$transaction([
    database.paymentAttempt.deleteMany({ where }),
    database.occupancy.deleteMany({ where }),
    database.booking.deleteMany({ where: { guestPhone: phone } }),
    database.staff.deleteMany({ where: { username: owner } }),
  ]);
  await database.$disconnect();
});

for (const width of [360, 390, 768, 1440]) {
  test("homepage layout and keyboard at " + width + "px", async ({ page }, info) => {
    await page.setViewportSize({ width, height: 900 });
    const response = await page.goto("/vi");
    expect(response?.status()).toBe(200);
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Một khoảng riêng");
    await expect(page.locator("html")).toHaveAttribute("lang", "vi");
    const fits = await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth);
    expect(fits).toBe(true);
    await page.keyboard.press("Tab");
    await expect(page.getByRole("link", { name: "Đến nội dung" })).toBeFocused();
    await page.locator("body").click({ position: { x: 3, y: 3 } });
    await page.screenshot({ path: info.outputPath("home-" + width + ".png"), fullPage: true });
    if (width === 390) {
      const shortcut = page.getByRole("link", { name: "Chọn giờ lưu trú" });
      await expect(shortcut).toBeHidden();
      await page.locator(".faq").scrollIntoViewIfNeeded();
      await expect(shortcut).toBeVisible();
      await shortcut.click();
      await expect(shortcut).toBeHidden();
    }
  });
}

test("mobile search and language change preserve the dates and package", async ({ page }) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/vi");
  await page.getByLabel("Ngày nhận phòng").fill(date);
  await page.getByLabel("Giờ nhận phòng").selectOption("21:30");
  await page.getByLabel("Thời lượng").selectOption("FULL");
  await page.getByRole("link", { name: "English", exact: true }).click();
  await expect(page.getByLabel("Arrival date")).toHaveValue(date);
  await expect(page.getByLabel("Arrival time")).toHaveValue("21:30");
  await expect(page.getByLabel("Stay length")).toHaveValue("FULL");
  await page.getByRole("link", { name: "Tiếng Việt", exact: true }).click();
  await page.getByRole("button", { name: "Xem phòng trống" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tìm phòng nghỉ");
  await expect(page.locator(".room-row")).toHaveCount(5);
  await page.getByRole("link", { name: "English", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find your room");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByLabel("Arrival date")).toHaveValue(date);
  await expect(page.getByLabel("Arrival time")).toHaveValue("21:30");
  await expect(page.getByLabel("Stay length")).toHaveValue("FULL");
});

test("quotes, hold, private access, network recovery, mock payment and staff calendar", async ({ page, browser, request }) => {
  const parameters = new URLSearchParams({ date, time: "21:30", package: "SHORT" });
  const origin = "http://localhost:3105";
  const intent = { date, time: "21:30", package: "SHORT", roomId: "room-101" };
  const quote = await request.post("/api/quotes", { headers: { Origin: origin }, data: intent });
  expect(quote.status()).toBe(200);
  expect((await quote.json()).amount).toBe(275_000);
  const rejected = await request.post("/api/quotes", { headers: { Origin: "http://example.invalid" }, data: intent });
  expect(rejected.status()).toBe(403);

  await page.goto("/vi/rooms?" + parameters);
  await page.locator(".room-row").filter({ has: page.getByLabel("Phòng 101", { exact: true }) })
    .getByRole("link", { name: "Chọn phòng" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Xác nhận lựa chọn");
  await expect(page.getByText("02:30", { exact: false })).toBeVisible();
  await page.getByLabel("Họ và tên").fill("Khách kiểm thử");
  await page.getByLabel("Số điện thoại").fill(phone);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Giữ phòng", exact: true }).click();
  await expect(page.getByText("Đang giữ phòng", { exact: true })).toBeVisible();

  const id = new URL(page.url()).searchParams.get("id");
  expect(id).toBeTruthy();
  const isolated = await browser.newContext({ baseURL: origin });
  try {
    const sameSlot = await isolated.request.post("/api/bookings", {
      headers: { Origin: origin, "Idempotency-Key": randomUUID() },
      data: { ...intent, name: "Other guest", phone: "+84901230123", expectedAmount: 275_000, acceptedPolicy: true },
    });
    expect(sameSlot.status()).toBe(409);
    expect((await sameSlot.json()).code).toBe("ROOM_UNAVAILABLE");
    expect((await isolated.request.get("/api/bookings/" + id)).status()).toBe(404);
    const other = await isolated.newPage();
    await other.goto("/vi/checkout?id=" + id);
    await expect(other.getByRole("alert").filter({ hasText: "Không tìm thấy" })).toBeVisible();
    await other.goto("/vi/rooms?" + parameters);
    await expect(other.locator(".room-row").first()).toContainText("Chưa trống");
  } finally {
    await isolated.close();
  }

  const statusPath = "**/api/bookings/" + id;
  await page.route(statusPath, (route) => route.abort());
  await expect(page.getByText("Mất kết nối.", { exact: false })).toBeVisible();
  await page.unroute(statusPath);
  await expect(page.getByText("Mất kết nối.", { exact: false })).toHaveCount(0);
  await page.getByRole("button", { name: "Mô phỏng đã thanh toán" }).click();
  await expect(page.getByText("Đã xác nhận mô phỏng", { exact: true })).toBeVisible();
  await page.reload();
  await expect(page.getByText("Đã xác nhận mô phỏng", { exact: true })).toBeVisible();
  expect((await page.request.get("/api/bookings/" + id)).headers()["cache-control"]).toContain("no-store");

  await database.staff.create({ data: { username: owner, passwordHash: await hashPassword(password), role: "OWNER" } });
  await page.goto("/admin");
  await page.getByLabel("Tên đăng nhập").fill(owner);
  await page.getByLabel("Mật khẩu").fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Lịch phòng" })).toBeVisible();
  await page.getByLabel("Ngày hiển thị").fill(date);
  await page.getByRole("button", { name: "Xem lịch" }).click();
  await expect(page.getByText("Khách kiểm thử", { exact: false })).toBeVisible();
  await expect(page.locator(".timeline-row")).toHaveCount(6);
  await database.staffSession.updateMany({ where: { staff: { username: owner } }, data: { expiresAt: new Date(0) } });
  await page.reload();
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
});
