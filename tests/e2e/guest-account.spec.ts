import { randomBytes, randomInt, randomUUID } from "node:crypto";
import { expect, test } from "@playwright/test";
import { PrismaPg } from "@prisma/adapter-pg";
import { PrismaClient } from "@/generated/prisma/client";
import { sha256 } from "@/lib/security";
import { DAY, localParts } from "@/modules/booking/time";
import { hashPassword } from "@/modules/staff/password";
import { testDatabaseUrl } from "../test-database-url";

const database = new PrismaClient({ adapter: new PrismaPg({ connectionString: testDatabaseUrl() }) });
const origin = "http://localhost:3105";
const phone = () => "+8490" + String(randomInt(1_000_000, 10_000_000));

test.afterAll(() => database.$disconnect());

test("Google OAuth uses a private PKCE flow and rejects a mismatched callback", async ({ request }) => {
  const start = await request.get("/api/auth/google?lang=en", { maxRedirects: 0 });
  expect(start.status()).toBe(307);
  const redirect = new URL(start.headers().location);
  expect(redirect.origin).toBe("https://accounts.google.com");
  expect(redirect.searchParams.get("redirect_uri")).toBe(origin + "/api/auth/google/callback");
  expect(redirect.searchParams.get("code_challenge_method")).toBe("S256");
  expect(redirect.searchParams.get("code_challenge")).toMatch(/^[\w-]{43}$/);
  expect(redirect.searchParams.get("state")).toMatch(/^[\w-]{43}$/);
  expect(redirect.searchParams.get("nonce")).toMatch(/^[\w-]{43}$/);
  expect(start.headers()["set-cookie"]).toMatch(/HttpOnly/i);
  const response = await request.get("/api/auth/google/callback?state=" + randomBytes(32).toString("base64url") + "&code=fixture",
    { maxRedirects: 0 });
  expect(response.status()).toBe(307);
  expect(response.headers().location).toContain("/vi/account?login=failed");
  expect(response.headers()["set-cookie"]).toMatch(/Max-Age=0/i);
});

test("customer history, profile, guest claim and staff permissions stay isolated", async ({ page, browser }, info) => {
  const stamp = randomUUID();
  const customer = await database.customer.create({ data: { googleSub: "fixture-" + stamp, email: "fixture-" + stamp + "@example.test", name: "Khách thử tài khoản" } });
  const second = await database.customer.create({ data: { googleSub: "another-" + stamp, email: "second-" + stamp + "@example.test", name: "Khách khác" } });
  const secondBrowser = await browser.newContext({ baseURL: origin });
  const anonymous = await browser.newContext({ baseURL: origin });
  const bookingIds: string[] = [];
  async function authenticate(context: typeof secondBrowser, customerId: string) {
    const token = randomBytes(32).toString("base64url");
    await database.customerSession.create({ data: { customerId, tokenHash: sha256(token), expiresAt: new Date(Date.now() + DAY) } });
    await context.addCookies([{ name: "elio_customer", value: token, url: origin, httpOnly: true, sameSite: "Lax" }]);
  }
  async function hold(context: typeof secondBrowser, roomId: string) {
    const date = localParts(new Date(Date.now() + 15 * DAY)).date;
    const response = await context.request.post("/api/bookings", { headers: { Origin: origin, "Idempotency-Key": randomUUID() },
      data: { name: "Khách thử tài khoản", phone: phone(), date, time: "14:00", package: "AFTERNOON", roomId,
        expectedAmount: roomId === "room-201" ? 249_000 : 199_000, acceptedPolicy: true },
    });
    expect(response.status()).toBe(201);
    const { id } = await response.json() as { id: string };
    bookingIds.push(id);
    return id;
  }
  try {
    await authenticate(page.context(), customer.id);
    await authenticate(secondBrowser, second.id);
    const id = await hold(page.context(), "room-201");
    expect((await secondBrowser.request.get("/api/bookings/" + id)).status()).toBe(404);
    expect((await page.request.get("/api/staff/config")).status()).toBe(401);
    await page.goto("/vi/account");
    await expect(page.getByRole("heading", { name: "Lịch sử đặt phòng" })).toBeVisible();
    await expect(page.getByText("Elio Lumière · 201")).toBeVisible();
    await page.getByRole("link", { name: "Chi tiết", exact: true }).click();
    await expect(page.getByText("Đang giữ phòng", { exact: true })).toBeVisible();

    const guestId = await hold(anonymous, "room-101");
    const sessionBeforeClaim = await anonymous.cookies();
    await authenticate(anonymous, customer.id);
    const guestPage = await anonymous.newPage();
    await guestPage.goto("/vi/checkout?id=" + guestId);
    await guestPage.getByRole("button", { name: "Lưu đơn vào tài khoản" }).click();
    await expect(guestPage.getByText("Đã lưu đơn vào tài khoản.")).toBeVisible();
    await secondBrowser.addCookies(sessionBeforeClaim);
    expect((await secondBrowser.request.get("/api/bookings/" + guestId)).status()).toBe(404);

    await page.goto("/vi/account");
    await page.getByLabel("Họ và tên").fill("Khách đã cập nhật");
    await page.getByLabel("Số điện thoại").fill(phone());
    await page.getByRole("button", { name: "Lưu thông tin" }).click();
    await expect(page.getByText("Đã lưu thông tin.")).toBeVisible();
    await page.screenshot({ path: info.outputPath("customer-account.png"), fullPage: true, caret: "initial" });
    await page.setViewportSize({ width: 320, height: 720 });
    await page.getByRole("button", { name: "Chế độ tối" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("customer-account-dark-320.png"), fullPage: true, caret: "initial" });
    await page.getByRole("button", { name: "Đăng xuất", exact: true }).click();
    await expect(page.getByRole("link", { name: "Đăng nhập bằng Google" })).toBeVisible();
    expect((await page.request.get("/api/bookings/" + id)).status()).toBe(404);
  } finally {
    await anonymous.close();
    await secondBrowser.close();
    await database.$transaction([
      database.occupancy.deleteMany({ where: { bookingId: { in: bookingIds } } }),
      database.auditEvent.deleteMany({ where: { entityId: { in: bookingIds } } }),
      database.booking.deleteMany({ where: { id: { in: bookingIds } } }),
      database.customer.deleteMany({ where: { id: { in: [customer.id, second.id] } } }),
    ]);
  }
});

test("owner contact settings populate mobile support without covering booking controls", async ({ page }, info) => {
  const scope = { id: "can-tho" };
  const baseline = await database.branch.findUniqueOrThrow({ where: scope, select: { policyRevision: true, contactPhone: true,
    contactEmail: true, contactZalo: true, contactFacebook: true, contactMessenger: true, contactMaps: true, contactAddress: true } });
  const password = randomBytes(24).toString("base64url");
  const staff = await database.staff.create({ data: { role: "OWNER", username: "e2e-contact-" + randomBytes(5).toString("hex"), passwordHash: await hashPassword(password) } });
  try {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/admin");
    await page.getByLabel("Tên đăng nhập").fill(staff.username);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    await expect(page.getByRole("heading", { name: "Lịch phòng" })).toBeVisible();
    const contactPanel = page.locator("details").filter({ has: page.locator("summary").getByText("Kênh liên hệ", { exact: true }) });
    await contactPanel.locator(":scope > summary").click();
    await contactPanel.getByLabel("Email", { exact: true }).fill("support-fixture@example.test");
    await contactPanel.getByLabel("Địa chỉ", { exact: true }).fill("Địa chỉ dùng trong kiểm thử");
    await contactPanel.getByLabel("Zalo", { exact: true }).fill("https://zalo.me/fixture");
    await contactPanel.getByLabel("Messenger", { exact: true }).fill("");
    await contactPanel.getByRole("button", { name: "Lưu kênh liên hệ" }).click();
    await expect(contactPanel.getByText("Đã lưu.")).toBeVisible();
    await page.goto("/vi");
    await page.locator(".faq").first().evaluate((section) => section.scrollIntoView({ block: "start" }));
    const support = page.getByRole("link", { name: "Liên hệ hỗ trợ" });
    const booking = page.getByRole("link", { name: "Chọn giờ lưu trú" });
    await expect(support).toBeVisible();
    await expect(booking).toBeVisible();
    const positions = await Promise.all([support.boundingBox(), booking.boundingBox()]);
    expect(positions[0]!.x + positions[0]!.width).toBeLessThan(positions[1]!.x);
    await support.click();
    await expect(page.getByRole("heading", { name: "Liên hệ Elio" })).toBeVisible();
    await expect(page.getByRole("link", { name: "Zalo" })).toHaveAttribute("href", "https://zalo.me/fixture");
    await expect(page.getByRole("link", { name: "Messenger" })).toHaveCount(0);
    await expect(page.getByText("Địa chỉ dùng trong kiểm thử")).toHaveCount(2);
    await page.screenshot({ path: info.outputPath("contact-mobile.png"), fullPage: true, caret: "initial" });
  } finally {
    await database.branch.update({ where: scope, data: baseline });
    await database.staff.delete({ where: { id: staff.id } });
  }
});

test("manager records and revokes a manual test code from the calendar", async ({ page }, info) => {
  const password = randomBytes(24).toString("base64url");
  const staff = await database.staff.create({ data: { role: "MANAGER", username: "e2e-pin-" + randomBytes(5).toString("hex"), passwordHash: await hashPassword(password) } });
  const date = localParts(new Date(Date.now() + 16 * DAY)).date;
  let id: string | undefined;
  try {
    const created = await page.request.post("/api/bookings", { headers: { Origin: origin, "Idempotency-Key": randomUUID() }, data: {
      name: "Khách thử mã thủ công", phone: phone(), date, time: "14:00", package: "AFTERNOON", roomId: "room-101",
      expectedAmount: 199_000, acceptedPolicy: true,
    } });
    expect(created.status()).toBe(201);
    id = (await created.json()).id;
    expect((await page.request.post("/api/bookings/" + id + "/checkout", { headers: { Origin: origin } })).status()).toBe(200);
    await page.goto("/admin?date=" + date);
    await page.getByLabel("Tên đăng nhập").fill(staff.username);
    await page.getByLabel("Mật khẩu", { exact: true }).fill(password);
    await page.getByRole("button", { name: "Đăng nhập", exact: true }).click();
    const tools = page.locator(".access-tools");
    await tools.locator("summary").click();
    await tools.getByLabel("Mã PIN").fill(String(randomInt(1_000_000, 10_000_000)));
    await tools.getByLabel("Tôi xác nhận đây là mã thử nghiệm.").check();
    await tools.getByRole("button", { name: "Ghi mã thử nghiệm" }).click();
    await expect(tools.getByText("Mã thử nghiệm · hiệu lực", { exact: false })).toBeVisible();
    await expect(tools.getByLabel("Mã PIN")).toHaveValue("");
    await expect(tools.locator("input[name=pin]")).toHaveAttribute("type", "password");
    await tools.getByRole("button", { name: "Thu hồi mã thử nghiệm" }).click();
    await expect(tools.getByText("Chưa có mã đang hiển thị cho khách.")).toBeVisible();
    await tools.getByRole("button", { name: "Xem nhật ký mã" }).click();
    await expect(tools.getByText("Xác nhận thu hồi", { exact: false })).toBeVisible();
    await page.setViewportSize({ width: 320, height: 720 });
    await page.getByRole("button", { name: "Chế độ tối" }).click();
    expect(await page.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth)).toBe(true);
    await page.screenshot({ path: info.outputPath("admin-access.png"), fullPage: true, caret: "initial" });
  } finally {
    if (id) await database.$transaction([
      database.doorCodeUse.deleteMany({ where: { bookingId: id } }), database.outboxJob.deleteMany({ where: { bookingId: id } }),
      database.paymentAttempt.deleteMany({ where: { bookingId: id } }), database.occupancy.deleteMany({ where: { bookingId: id } }),
      database.auditEvent.deleteMany({ where: { entityId: id } }), database.booking.deleteMany({ where: { id } }),
    ]);
    await database.staff.delete({ where: { id: staff.id } });
  }
});
