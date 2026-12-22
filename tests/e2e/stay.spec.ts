import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { unlink } from "node:fs/promises";
import { join } from "node:path";
import sharp from "sharp";
import { expect, test } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { hashPassword } from "@/modules/staff/password";
import { DAY, localParts, localStart, MINUTE } from "@/modules/booking/time";
import { testDatabaseUrl } from "../test-database-url";

const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
const date = localParts(new Date(Date.now() + 4 * DAY)).date;
const phone = "+8490" + randomInt(1_000_000, 10_000_000);
const comboPhone = "+8491" + randomInt(1_000_000, 10_000_000);
const owner = "e2e-" + randomBytes(5).toString("hex");
const password = randomBytes(24).toString("base64url");

test.afterAll(async () => {
  const phones = { guestPhone: { in: [phone, comboPhone] } };
  const where = { booking: phones };
  const bookings = await database.booking.findMany({ where: phones, select: { id: true } });
  const ids = bookings.map((item) => item.id);
  await database.$transaction([
    database.outboxJob.deleteMany({ where: { bookingId: { in: ids } } }),
    database.auditEvent.deleteMany({ where: { entityId: { in: ids } } }),
    database.paymentAttempt.deleteMany({ where }),
    database.occupancy.deleteMany({ where }),
    database.booking.deleteMany({ where: phones }),
    database.staff.deleteMany({ where: { username: owner } }),
  ]);
  await database.$disconnect();
});

for (const width of [360, 390, 768, 1440, 1920]) {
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
      await page.locator(".faq").evaluate((section) => section.scrollIntoView({ block: "start" }));
      await expect(shortcut).toBeVisible();
      await shortcut.click();
      await expect(shortcut).toBeHidden();
    }
  });
}

test("room booking jumps to the shared calendar and shows the bill before review", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/vi?date=" + date);
  const book = page.getByRole("link", { name: "Đặt phòng Elio Lumière" });
  await book.click();
  await expect(page).toHaveURL(/#dat-phong$/);
  const schedule = page.getByRole("region", { name: "Lịch đặt phòng" });
  await expect(schedule.getByRole("heading", { name: "Lịch đặt phòng" })).toBeInViewport();
  const bill = schedule.getByRole("complementary", { name: "Chi tiết đặt phòng" });
  await expect(bill).toContainText("Chọn một ca của Elio Lumière");
  await expect(bill.getByRole("button", { name: "Tiếp tục đặt" })).toBeDisabled();

  const evening = schedule.getByRole("button", { name: /Lumière · 18:00/ });
  await evening.click();
  await expect(evening).toHaveAttribute("aria-pressed", "true");
  await expect(bill).toContainText("249.000");
  const overnight = schedule.getByRole("button", { name: /Lumière · 22:00/ });
  await overnight.click();
  await expect(bill).toContainText("698.000");
  await evening.click();
  await expect(evening).toHaveAttribute("aria-pressed", "false");
  await expect(bill).toContainText("449.000");
  await expect(bill).toContainText("hôm sau");
  await expect(bill.getByRole("link", { name: "Tiếp tục đặt" })).toBeInViewport();
  await page.screenshot({ path: info.outputPath("mobile-booking-summary.png"), caret: "initial" });

  await page.getByRole("link", { name: "English", exact: true }).click();
  const translated = page.getByRole("complementary", { name: "Your stay" });
  await expect(translated).toContainText("449,000");
  await expect(page.getByRole("button", { name: /Lumière · 22:00/ })).toHaveAttribute("aria-pressed", "true");
  await translated.getByRole("link", { name: "Continue booking" }).click();
  await expect(page).toHaveURL(/\/en\/book\?date=.*package=OVERNIGHT&roomId=room-201/);
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Review your stay");
  await expect(page.getByRole("region", { name: "Stay details" })).toContainText("449,000");
});

test("switching dates clears the bill and the calendar prevents a newly blocked booking", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  const tomorrow = localParts(new Date(+localStart(date, "00:00") + DAY)).date;
  await page.goto("/vi?date=" + date + "#dat-phong");
  const first = page.getByRole("button", { name: /Serein · 14:00/ });
  await first.click();
  const bill = page.getByRole("complementary", { name: "Chi tiết đặt phòng" });
  await expect(bill).toContainText("199.000");
  const dateButton = page.getByRole("button", { name: /^Ngày nhận phòng/ });
  await dateButton.click();
  await page.getByRole("dialog", { name: "Ngày nhận phòng" }).locator('[data-day="' + tomorrow + '"]').click();
  await expect(dateButton).toBeFocused();
  await expect(page).toHaveURL(new RegExp("date=" + tomorrow));
  await expect(bill.getByRole("button", { name: "Tiếp tục đặt" })).toBeDisabled();

  await first.click();
  const startAt = localStart(tomorrow, "14:00");
  const endAt = localStart(tomorrow, "17:00");
  const block = await database.occupancy.create({
    data: { roomId: "room-101", kind: "MAINTENANCE", startAt, endAt, blockedTo: endAt },
  });
  try {
    await expect(first).toContainText("Hết chỗ", { timeout: 18000 });
    await expect(bill.getByRole("button", { name: "Tiếp tục đặt" })).toBeDisabled();
    await page.getByRole("button", { name: /Lumière · 14:00/ }).click();
    await expect(bill).toContainText("249.000");
    await page.locator("#dat-phong").screenshot({ path: info.outputPath("desktop-booking-calendar.png") });
  } finally {
    await database.occupancy.delete({ where: { id: block.id } });
  }
});

test("desktop calendar popover supports arrow navigation, dismissal and focus restoration", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/vi?date=" + date + "&time=14%3A00&package=AFTERNOON");
  const trigger = page.getByRole("button", { name: /^Ngày nhận phòng/ });
  await trigger.click();
  const calendar = page.getByRole("dialog", { name: "Ngày nhận phòng" });
  await expect(calendar.locator('[data-day="' + date + '"]')).toBeFocused();
  const next = localParts(new Date(+localStart(date, "00:00") + DAY)).date;
  await page.keyboard.press("ArrowRight");
  await expect(calendar.locator('[data-day="' + next + '"]')).toBeFocused();
  const width = await calendar.evaluate((dialog) => dialog.getBoundingClientRect().width);
  expect(width).toBeLessThan(500);
  await page.screenshot({ path: info.outputPath("calendar-desktop.png"), caret: "initial" });
  await page.keyboard.press("Escape");
  await expect(calendar).toBeHidden();
  await expect(trigger).toBeFocused();
  await expect(page).toHaveURL(new RegExp(date));
});

test("quotes, hold, private access, network recovery, mock payment and staff calendar", async ({ page, browser, request }) => {
  const time = "22:00";
  let arrival: string | undefined;
  for (let days = 8; days <= 12; days++) {
    const candidate = localParts(new Date(Date.now() + days * DAY)).date;
    const startAt = localStart(candidate, time);
    const blocked = await database.occupancy.count({ where: {
      roomId: "room-101", active: true, startAt: { lt: new Date(+startAt + 870 * MINUTE) }, blockedTo: { gt: startAt },
    } });
    if (!blocked) { arrival = candidate; break; }
  }
  if (!arrival) throw new Error("No free overnight fixture slot. Prepare an empty *_test database.");
  const parameters = new URLSearchParams({ date: arrival, time, package: "OVERNIGHT" });
  const origin = "http://localhost:3105";
  const intent = { date: arrival, time, package: "OVERNIGHT", roomId: "room-101" };
  const quote = await request.post("/api/quotes", { headers: { Origin: origin }, data: intent });
  expect(quote.status()).toBe(200);
  expect((await quote.json()).amount).toBe(349_000);
  const rejected = await request.post("/api/quotes", { headers: { Origin: "http://example.invalid" }, data: intent });
  expect(rejected.status()).toBe(403);

  await page.goto("/vi/rooms?" + parameters);
  await page.locator(".room-row").filter({ has: page.getByLabel("Phòng 101", { exact: true }) })
    .getByRole("link", { name: "Chọn phòng" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Xác nhận lựa chọn");
  await expect(page.getByText("12:00", { exact: false })).toBeVisible();
  await page.getByLabel("Họ và tên").fill("Khách kiểm thử");
  await page.getByLabel("Số điện thoại").fill(phone);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Giữ phòng", exact: true }).click();
  await expect(page.getByText("Đang giữ phòng", { exact: true })).toBeVisible();

  await page.screenshot({ path: test.info().outputPath("checkout-fixture.png"), fullPage: true });
  await page.setViewportSize({ width: 320, height: 720 });
  await page.getByRole("button", { name: "Chế độ tối" }).click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
  await page.screenshot({ path: test.info().outputPath("checkout-dark-320.png"), fullPage: true, caret: "initial" });
  await page.getByRole("button", { name: "Chế độ tối" }).click();
  await page.setViewportSize({ width: 1280, height: 720 });
  const id = new URL(page.url()).searchParams.get("id");
  expect(id).toBeTruthy();
  const isolated = await browser.newContext({ baseURL: origin });
  try {
    const sameSlot = await isolated.request.post("/api/bookings", {
      headers: { Origin: origin, "Idempotency-Key": randomUUID() },
      data: { ...intent, name: "Other guest", phone: "+84901230123", expectedAmount: 349_000, acceptedPolicy: true },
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
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Lịch phòng" })).toBeVisible();
  await page.getByLabel("Ngày hiển thị").fill(arrival);
  await page.getByRole("button", { name: "Xem lịch" }).click();
  await expect(page.getByText("Khách kiểm thử", { exact: false })).toBeVisible();
  await expect(page.locator(".timeline-row")).toHaveCount(3);
  await page.screenshot({ path: test.info().outputPath("timeline-fixture.png"), fullPage: true });
  await database.staffSession.updateMany({ where: { staff: { username: owner } }, data: { expiresAt: new Date(0) } });
  await page.reload();
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
});

test("changes slots without navigation, ignores delayed responses and synchronizes two guests", async ({ page, browser, request }, info) => {
  const day = localParts(new Date(Date.now() + 6 * DAY)).date;
  const params = new URLSearchParams({ date: day, time: "14:00", package: "AFTERNOON" });
  const follow = await browser.newContext({ baseURL: "http://localhost:3105" });
  const second = await follow.newPage();
  const startAt = new Date(day + "T22:00:00+07:00");
  const endAt = new Date(day + "T23:00:00+07:00");
  const block = await database.occupancy.create({ data: {
    roomId: "room-101", kind: "MAINTENANCE", startAt, endAt, blockedTo: endAt,
  } });
  let held: string | undefined;
  try {
    let navigations = 0;
    await page.goto("/vi/rooms?" + params);
    page.on("request", (req) => { if (req.isNavigationRequest() && req.frame() === page.mainFrame()) navigations++; });
    const row = page.locator('[data-room="101"]');
    await expect(row).toContainText("199.000");
    await expect(row).toContainText("17:00");
    await expect(page.locator('[data-room="201"]')).toContainText("249.000");
    await page.screenshot({ path: info.outputPath("rooms-before.png"), fullPage: true });
    await page.route("**/api/availability?*", async (route) => {
      if (new URL(route.request().url()).searchParams.get("package") === "AFTERNOON") {
        await new Promise((resolve) => setTimeout(resolve, 650));
      }
      await route.continue().catch(() => undefined);
    });
    const mark = Date.now();
    await page.getByRole("radio", { name: /22:00/ }).check();
    await expect(row).toContainText("349.000");
    await expect(row).toContainText("12:00");
    await expect(row).toContainText("Chưa trống");
    await expect(row.getByRole("link", { name: "Chọn phòng" })).toHaveCount(0);
    const larger = page.locator('[data-room="201"]');
    await expect(larger).toContainText("449.000");
    await expect(larger.getByRole("link", { name: "Chọn phòng" })).toHaveAttribute("href", /package=OVERNIGHT/);
    const packageMs = Date.now() - mark;
    await page.getByRole("radio", { name: /14:00/ }).check();
    await page.getByRole("radio", { name: /22:00/ }).check();
    await expect(larger.getByRole("link", { name: "Chọn phòng" })).toHaveAttribute("href", /package=OVERNIGHT/);
    expect(navigations).toBe(0);
    await page.screenshot({ path: info.outputPath("rooms-after.png"), fullPage: true });
    await larger.getByRole("link", { name: "Chọn phòng" }).click();
    await expect(page.getByRole("region", { name: "Chi tiết lưu trú" })).toContainText("449.000");
    await page.getByLabel("Họ và tên").fill("Khách minh họa");
    await page.getByLabel("Số điện thoại").fill("+84901250081");
    await page.getByRole("button", { name: "Chỉnh thời gian" }).click();
    await page.getByRole("radio", { name: /14:00/ }).check();
    await expect(page.getByRole("region", { name: "Chi tiết lưu trú" })).toContainText("249.000");
    await expect(page.getByLabel("Họ và tên")).toHaveValue("Khách minh họa");
    await expect(page.getByLabel("Số điện thoại")).toHaveValue("+84901250081");
    await page.screenshot({ path: info.outputPath("review-stay.png"), fullPage: true });

    await second.goto("/vi/rooms?" + params);
    const other = second.locator('[data-room="201"]');
    await expect(other.getByRole("link", { name: "Chọn phòng" })).toBeVisible();
    const origin = "http://localhost:3105";
    const response = await request.post("/api/bookings", {
      headers: { Origin: origin, "Idempotency-Key": randomUUID() },
      data: { date: day, time: "14:00", package: "AFTERNOON", roomId: "room-201",
        name: "Khách minh họa", phone, expectedAmount: 249_000, acceptedPolicy: true },
    });
    expect(response.status()).toBe(201);
    held = (await response.json()).id;
    const heldAt = Date.now();
    await expect(other).toContainText("Chưa trống", { timeout: 7000 });
    const propagationMs = Date.now() - heldAt;
    await database.booking.update({ where: { id: held }, data: { holdExpiresAt: new Date() } });
    const expiredAt = Date.now();
    await expect(other.getByRole("link", { name: "Chọn phòng" })).toBeVisible({ timeout: 7000 });
    const expiryMs = Date.now() - expiredAt;
    await second.route("**/api/availability?*", (route) => route.abort());
    await second.getByRole("radio", { name: /22:00/ }).check();
    await expect(second.getByRole("status")).toContainText("Mất kết nối");
    await expect(other.getByRole("link", { name: "Chọn phòng" })).toHaveCount(0);
    await second.unroute("**/api/availability?*");
    await second.getByRole("button", { name: "Thử lại" }).click();
    await expect(other.getByRole("link", { name: "Chọn phòng" })).toHaveAttribute("href", /package=OVERNIGHT/);
    const metrics = { packageMs, propagationMs, expiryMs, documentNavigationsDuringSelection: 0 };
    await info.attach("availability-metrics", { body: JSON.stringify(metrics), contentType: "application/json" });
    console.log("Availability metrics " + JSON.stringify(metrics));
  } finally {
    await follow.close();
    await database.occupancy.delete({ where: { id: block.id } });
    if (held) await database.occupancy.deleteMany({ where: { bookingId: held } });
  }
});

test("owner books by phone, uploads a real fixture image and housekeeping stays scoped", async ({ page, browser }, info) => {
  const stamp = randomBytes(5).toString("hex");
  const operator = "e2e-op-" + stamp;
  const cleaner = "e2e-clean-" + stamp;
  const digest = await hashPassword(password);
  await database.staff.createMany({ data: [
    { username: operator, passwordHash: digest, role: "OWNER" },
    { username: cleaner, passwordHash: digest, role: "HOUSEKEEPING" },
  ] });
  const browserContext = await browser.newContext({ baseURL: "http://localhost:3105" });
  let imageId: string | undefined;
  try {
    const day = localParts(new Date(Date.now() + 7 * DAY)).date;
    await page.goto("/admin?date=" + day);
    await page.getByLabel("Tên đăng nhập").fill(operator);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(page.getByRole("heading", { name: "Lịch phòng" })).toBeVisible();
    await page.getByLabel("Ngày hiển thị").fill(day);
    await page.getByRole("button", { name: "Xem lịch" }).click();
    const panel = page.locator("details").filter({ has: page.locator("summary").getByText("Nhập đơn hộ", { exact: true }) });
    await panel.locator("summary").click();
    await panel.getByRole("combobox", { name: "Phòng", exact: true }).selectOption("room-101");
    await panel.getByLabel("Ngày đến").fill(day);
    await panel.getByLabel("Tên khách").fill("Khách đặt hộ kiểm thử");
    await panel.getByLabel("Số điện thoại").fill(phone);
    await panel.getByRole("button", { name: "Kiểm tra giá" }).click();
    await expect(panel.locator("output")).toContainText("199.000");
    await panel.getByRole("checkbox").check();
    await panel.getByRole("button", { name: "Giữ phòng cho khách" }).click();
    await expect(page.getByText("Khách đặt hộ kiểm thử", { exact: false })).toBeVisible();
    const saved = await database.booking.findFirstOrThrow({ where: { guestPhone: phone, source: "PHONE" } });
    expect(saved.status).toBe("HELD");
    expect(saved.environment).toBe("TEST");
    const image = await sharp({ create: { width: 32, height: 20, channels: 3, background: "#ad8c54" } }).png().toBuffer();
    const upload = await page.request.post("/api/staff/photos", {
      headers: { Origin: "http://localhost:3105" },
      multipart: { roomId: "room-101", altVi: "Ảnh fixture", altEn: "Fixture photo", cover: "on",
        photo: { name: "fixture.png", mimeType: "image/png", buffer: image } },
    });
    expect(upload.status()).toBe(201);
    const imageResponse = await upload.json();
    imageId = imageResponse.id;
    const retrieved = await browserContext.request.get("/api/room-images/" + imageId);
    expect(retrieved.headers()["content-type"]).toBe("image/webp");

    const pricing = page.locator("details").filter({ has: page.locator("summary").getByText("Gói, giá và phụ thu", { exact: true }) });
    await pricing.locator(":scope > summary").click();
    const editor = pricing.locator("form").filter({ has: page.getByRole("button", { name: "Lưu mức giá", exact: true }) });
    await editor.getByRole("combobox", { name: "Hạng phòng", exact: true }).selectOption("serein");
    await editor.getByLabel("Ngày áp dụng").fill(day);
    await editor.getByLabel("Giá mới (đ)").fill("300000");
    await editor.getByRole("button", { name: "Xem giá trước khi lưu" }).click();
    await expect(editor.locator("output")).toContainText(/199\.000.*300\.000/);
    await expect(editor.locator("output")).toContainText("1 đơn đã giữ giá trong ngày");
    expect(await database.rateRule.count({ where: { kind: "DATE", date: new Date(day + "T00:00:00Z") } })).toBe(0);
    await pricing.locator(":scope > summary").click();

    const other = await browserContext.newPage();
    await other.goto("/admin");
    await other.getByLabel("Tên đăng nhập").fill(cleaner);
    await other.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await other.getByRole("button", { name: "Đăng nhập" }).click();
    await expect(other.getByRole("heading", { name: "Công việc buồng phòng" })).toBeVisible();
    const clean = await other.request.get("/api/staff/calendar?date=" + day);
    expect(clean.status()).toBe(200);
    expect(await clean.text()).not.toContain(saved.guestName);
    expect((await other.request.get("/api/staff/config")).status()).toBe(403);
    expect((await other.request.post("/api/staff/operations", {
      headers: { Origin: "http://localhost:3105" },
      data: { action: "verify", id: saved.id, version: saved.version },
    })).status()).toBe(403);
    await page.setViewportSize({ width: 390, height: 844 });
    await panel.locator("summary").click();
    await page.locator(".timeline-event").first().scrollIntoViewIfNeeded();
    await page.screenshot({ path: info.outputPath("timeline-mobile-fixture.png"), fullPage: true });
  } finally {
    await browserContext.close();
    if (imageId) {
      const item = await database.roomImage.delete({ where: { id: imageId } });
      await unlink(join(".local", "test-uploads", item.path)).catch(() => undefined);
    }
    await database.staff.deleteMany({ where: { username: { in: [operator, cleaner] } } });
  }
});

test("guests pick three slots, see the original price and pay the single combo total", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/vi?date=" + date + "#dat-phong");
  const calendar = page.getByRole("region", { name: "Lịch đặt phòng" });
  const summary = calendar.getByRole("complementary", { name: "Chi tiết đặt phòng" });
  const morning = calendar.getByRole("button", { name: /Lumière · 14:00/ });
  const evening = calendar.getByRole("button", { name: /Lumière · 18:00/ });
  const night = calendar.getByRole("button", { name: /Lumière · 22:00/ });
  await morning.click();
  await night.click();
  await expect(summary).toContainText("Thêm ca tối");
  await expect(summary.getByRole("button", { name: "Tiếp tục đặt" })).toBeDisabled();
  await evening.click();
  await expect(summary.locator("del")).toContainText("947.000");
  await expect(summary.locator(".booking-total strong")).toContainText("852.300");
  await expect(summary).toContainText("94.700");
  await expect(summary.getByRole("link", { name: "Tiếp tục đặt" })).toBeVisible();
  await page.screenshot({ path: info.outputPath("combo-bill-mobile.png") });
  await summary.getByRole("link", { name: "Tiếp tục đặt" }).click();
  await expect(page).toHaveURL(/package=FULL_DAY/);
  const review = page.getByRole("region", { name: "Chi tiết lưu trú" });
  await expect(review).toContainText("852.300");
  await expect(review).toContainText("Giảm giá combo");
  await page.getByLabel("Họ và tên").fill("Khách thử combo");
  await page.getByLabel("Số điện thoại").fill(comboPhone);
  await page.getByRole("checkbox").check();
  await page.getByRole("button", { name: "Giữ phòng", exact: true }).click();
  await expect(page.getByRole("button", { name: "Mô phỏng đã thanh toán" })).toBeVisible();
  await page.getByRole("button", { name: "Mô phỏng đã thanh toán" }).click();
  await expect(page.getByText("Đã xác nhận mô phỏng", { exact: true })).toBeVisible();
  const booking = await database.booking.findFirstOrThrow({ where: { guestPhone: comboPhone, package: "FULL_DAY" }, include: { occupancy: true } });
  expect(booking.amount).toBe(852300);
  expect(booking.occupancy?.kind).toBe("BOOKING");
  expect(localParts(booking.startAt).time).toBe("14:00");
  expect(localParts(booking.endAt).time).toBe("12:00");
});

test("hero carousel has six photos with swipe, arrows and wrapping", async ({ page }, info) => {
  await page.setViewportSize({ width: 390, height: 844 });
  await page.goto("/vi");
  const hero = page.getByRole("region", { name: "Không gian ELIO" });
  const controls = hero.getByRole("group", { name: "Điều khiển bộ ảnh" });
  await expect(controls.getByRole("button", { name: "Phát tự động" })).toBeVisible();
  await expect(controls.getByRole("button", { name: /^Ảnh [1-6]/ })).toHaveCount(6);
  await controls.getByRole("button", { name: "Ảnh trước" }).click();
  await expect(controls.getByRole("button", { name: /^Ảnh 6/ })).toHaveAttribute("aria-current", "true");
  await controls.getByRole("button", { name: "Ảnh sau" }).click();
  await expect(controls.getByRole("button", { name: /^Ảnh 1/ })).toHaveAttribute("aria-current", "true");
  const rect = await hero.boundingBox();
  if (!rect) throw new Error("Hero not visible");
  await page.mouse.move(rect.x + rect.width * .8, rect.y + 45);
  await page.mouse.down();
  await page.mouse.move(rect.x + rect.width * .3, rect.y + 48, { steps: 8 });
  await page.mouse.up();
  await expect(controls.getByRole("button", { name: /^Ảnh 2/ })).toHaveAttribute("aria-current", "true");
  await hero.screenshot({ path: info.outputPath("hero-slide-mobile.png") });
  await hero.getByRole("link", { name: "Đặt phòng" }).click();
  await expect(page).toHaveURL(/#dat-phong$/);
});

test("hero autoplays, can pause, and the logo uses Be Vietnam Pro", async ({ page }) => {
  await page.emulateMedia({ reducedMotion: "no-preference" });
  await page.clock.install();
  await page.goto("/vi");
  const hero = page.getByRole("region", { name: "Không gian ELIO" });
  await expect(page.locator("header .wordmark-main")).toHaveCSS("font-family", /Be Vietnam Pro/);
  const first = hero.getByRole("button", { name: /^Ảnh 1/ });
  const second = hero.getByRole("button", { name: /^Ảnh 2/ });
  const pause = hero.getByRole("button", { name: "Tạm dừng tự chuyển ảnh" });
  await expect(pause).toBeVisible();
  await expect(first).toHaveAttribute("aria-current", "true");
  await expect(second).toHaveAttribute("aria-current", "true", { timeout: 12000 });
  await pause.click();
  await page.mouse.move(0, 0);
  const play = hero.getByRole("button", { name: "Phát tự động" });
  await expect(play).toBeVisible();
  await page.clock.runFor(6500);
  await expect(second).toHaveAttribute("aria-current", "true");
  await play.click();
  await page.mouse.move(0, 0);
  const third = hero.getByRole("button", { name: /^Ảnh 3/ });
  await expect(third).toHaveAttribute("aria-current", "true", { timeout: 12000 });
});
