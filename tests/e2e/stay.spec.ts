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
const date = localParts(new Date(Date.now() + 47 * DAY)).date;
const phone = "+8490" + randomInt(1_000_000, 10_000_000);
const owner = "e2e-" + randomBytes(5).toString("hex");
const password = randomBytes(24).toString("base64url");

test.afterAll(async () => {
  const where = { booking: { guestPhone: phone } };
  const bookings = await database.booking.findMany({ where: { guestPhone: phone }, select: { id: true } });
  const ids = bookings.map((item) => item.id);
  await database.$transaction([
    database.outboxJob.deleteMany({ where: { bookingId: { in: ids } } }),
    database.auditEvent.deleteMany({ where: { entityId: { in: ids } } }),
    database.paymentAttempt.deleteMany({ where }),
    database.occupancy.deleteMany({ where }),
    database.booking.deleteMany({ where: { guestPhone: phone } }),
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
  await expect(page.locator("[data-stay-search]")).toHaveAttribute("data-enhanced", "true");
  const datePicker = page.getByRole("button", { name: /^Ngày nhận phòng/ });
  await datePicker.click();
  const calendar = page.getByRole("dialog", { name: "Ngày nhận phòng" });
  await expect(calendar).toBeVisible();
  const day = calendar.locator('[data-day="' + date + '"]');
  for (let offset = 0; offset < 3 && await day.count() === 0; offset++) {
    await calendar.getByRole("button", { name: "Tháng sau" }).click();
  }
  await day.click();
  await expect(datePicker).toBeFocused();
  await expect(page).toHaveURL(new RegExp("date=" + date));
  await page.getByRole("button", { name: /^Giờ nhận phòng/ }).click();
  const sheet = page.getByRole("dialog", { name: "Giờ nhận phòng" });
  await expect(sheet).toBeVisible();
  const bottom = await sheet.evaluate((dialog) => Math.round(window.innerHeight - dialog.getBoundingClientRect().bottom));
  expect(bottom).toBe(0);
  await page.screenshot({ path: test.info().outputPath("time-picker-mobile.png"), caret: "initial" });
  await sheet.getByRole("button", { name: "21:30", exact: true }).click();
  await page.getByRole("radio", { name: "24 giờ" }).check();
  await expect(page).toHaveURL(/package=FULL/);
  await page.getByRole("link", { name: "English", exact: true }).click();
  await expect(page.getByRole("button", { name: /^Arrival date/ })).toContainText(date.split("-").reverse().join("/"));
  await expect(page.getByRole("button", { name: /^Arrival time/ })).toContainText("21:30");
  await expect(page.getByRole("radio", { name: "24 hr" })).toBeChecked();
  await expect(page.locator("[data-stay-search]")).toHaveAttribute("data-enhanced", "true");
  await page.getByRole("link", { name: "Tiếng Việt", exact: true }).click();
  await page.getByRole("button", { name: "Xem phòng trống" }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Tìm phòng nghỉ");
  await expect(page.locator(".room-row")).toHaveCount(5);
  await page.getByRole("link", { name: "English", exact: true }).click();
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("Find your room");
  await expect(page.locator("html")).toHaveAttribute("lang", "en");
  await expect(page.getByRole("button", { name: /^Arrival date/ })).toContainText(date.split("-").reverse().join("/"));
  await expect(page.getByRole("button", { name: /^Arrival time/ })).toContainText("21:30");
  await expect(page.getByRole("radio", { name: "24 hr" })).toBeChecked();
});

test("desktop calendar popover supports arrow navigation, dismissal and focus restoration", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 960 });
  await page.goto("/vi?date=" + date + "&time=09%3A00&package=SHORT");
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
  const time = "21:30";
  let arrival: string | undefined;
  for (let days = 53; days <= 62; days++) {
    const candidate = localParts(new Date(Date.now() + days * DAY)).date;
    const startAt = localStart(candidate, time);
    const blocked = await database.occupancy.count({ where: {
      roomId: "room-101", active: true, startAt: { lt: new Date(+startAt + 330 * MINUTE) }, blockedTo: { gt: startAt },
    } });
    if (!blocked) { arrival = candidate; break; }
  }
  if (!arrival) throw new Error("No free overnight fixture slot. Prepare an empty *_test database.");
  const parameters = new URLSearchParams({ date: arrival, time, package: "SHORT" });
  const origin = "http://localhost:3105";
  const intent = { date: arrival, time, package: "SHORT", roomId: "room-101" };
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

  await page.screenshot({ path: test.info().outputPath("checkout-fixture.png"), fullPage: true });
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
  await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
  await page.getByRole("button", { name: "Đăng nhập" }).click();
  await expect(page.getByRole("heading", { name: "Lịch phòng" })).toBeVisible();
  await page.getByLabel("Ngày hiển thị").fill(arrival);
  await page.getByRole("button", { name: "Xem lịch" }).click();
  await expect(page.getByText("Khách kiểm thử", { exact: false })).toBeVisible();
  await expect(page.locator(".timeline-row")).toHaveCount(6);
  await page.screenshot({ path: test.info().outputPath("timeline-fixture.png"), fullPage: true });
  await database.staffSession.updateMany({ where: { staff: { username: owner } }, data: { expiresAt: new Date(0) } });
  await page.reload();
  await expect(page.getByRole("button", { name: "Đăng nhập" })).toBeVisible();
});

test("changes duration without navigation, ignores delayed responses and synchronizes two guests", async ({ page, browser, request }, info) => {
  const day = localParts(new Date(Date.now() + 49 * DAY)).date;
  const params = new URLSearchParams({ date: day, time: "06:30", package: "SHORT" });
  const follow = await browser.newContext({ baseURL: "http://localhost:3105" });
  const second = await follow.newPage();
  const startAt = new Date(day + "T14:00:00+07:00");
  const endAt = new Date(day + "T15:00:00+07:00");
  const block = await database.occupancy.create({ data: {
    roomId: "room-101", kind: "MAINTENANCE", startAt, endAt, blockedTo: endAt,
  } });
  let held: string | undefined;
  try {
    let navigations = 0;
    await page.goto("/vi/rooms?" + params);
    page.on("request", (req) => { if (req.isNavigationRequest() && req.frame() === page.mainFrame()) navigations++; });
    const row = page.locator('[data-room="101"]');
    await expect(row).toContainText("275.000");
    await expect(row).toContainText("11:30");
    await expect(page.locator('[data-room="201"]')).toContainText("325.000");
    await page.screenshot({ path: info.outputPath("rooms-before.png"), fullPage: true });
    await page.route("**/api/availability?*", async (route) => {
      if (new URL(route.request().url()).searchParams.get("package") === "SHORT") {
        await new Promise((resolve) => setTimeout(resolve, 650));
      }
      await route.continue().catch(() => undefined);
    });
    const mark = Date.now();
    await page.getByRole("radio", { name: "24 giờ" }).check();
    await expect(row).toContainText("550.000");
    await expect(row).toContainText("06:30");
    await expect(row).toContainText("Chưa trống");
    await expect(row.getByRole("link", { name: "Chọn phòng" })).toHaveCount(0);
    const larger = page.locator('[data-room="201"]');
    await expect(larger).toContainText("650.000");
    await expect(larger.getByRole("link", { name: "Chọn phòng" })).toHaveAttribute("href", /package=FULL/);
    const packageMs = Date.now() - mark;
    await page.getByRole("radio", { name: "5 giờ" }).check();
    await page.getByRole("radio", { name: "24 giờ" }).check();
    await expect(larger.getByRole("link", { name: "Chọn phòng" })).toHaveAttribute("href", /package=FULL/);
    expect(navigations).toBe(0);
    await page.screenshot({ path: info.outputPath("rooms-after.png"), fullPage: true });
    await larger.getByRole("link", { name: "Chọn phòng" }).click();
    await expect(page.getByRole("region", { name: "Chi tiết lưu trú" })).toContainText("650.000");
    await page.getByLabel("Họ và tên").fill("Khách minh họa");
    await page.getByLabel("Số điện thoại").fill("+84901250081");
    await page.getByRole("button", { name: "Chỉnh thời gian" }).click();
    await page.getByRole("radio", { name: "5 giờ" }).check();
    await expect(page.getByRole("region", { name: "Chi tiết lưu trú" })).toContainText("325.000");
    await expect(page.getByLabel("Họ và tên")).toHaveValue("Khách minh họa");
    await expect(page.getByLabel("Số điện thoại")).toHaveValue("+84901250081");
    await page.screenshot({ path: info.outputPath("review-stay.png"), fullPage: true });

    await second.goto("/vi/rooms?" + params);
    const other = second.locator('[data-room="102"]');
    await expect(other.getByRole("link", { name: "Chọn phòng" })).toBeVisible();
    const origin = "http://localhost:3105";
    const response = await request.post("/api/bookings", {
      headers: { Origin: origin, "Idempotency-Key": randomUUID() },
      data: { date: day, time: "06:30", package: "SHORT", roomId: "room-102",
        name: "Khách minh họa", phone, expectedAmount: 275_000, acceptedPolicy: true },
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
    await second.getByRole("radio", { name: "24 giờ" }).check();
    await expect(second.getByRole("status")).toContainText("Mất kết nối");
    await expect(other.getByRole("link", { name: "Chọn phòng" })).toHaveCount(0);
    await second.unroute("**/api/availability?*");
    await second.getByRole("button", { name: "Thử lại" }).click();
    await expect(other.getByRole("link", { name: "Chọn phòng" })).toHaveAttribute("href", /package=FULL/);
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
    const day = localParts(new Date(Date.now() + 51 * DAY)).date;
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
    await expect(panel.locator("output")).toContainText("275.000");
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
    await expect(editor.locator("output")).toContainText(/275\.000.*300\.000/);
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
