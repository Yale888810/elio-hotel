import { expect, test, type Page } from "@playwright/test";
import { DAY, localParts } from "@/modules/booking/time";

const origin = "http://localhost:3105";
const date = localParts(new Date(Date.now() + 5 * DAY)).date;
const query = new URLSearchParams({ date, time: "14:00", package: "AFTERNOON" });

async function screenFits(page: Page) {
  await expect.poll(() => page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth)).toBeLessThanOrEqual(1);
}

for (const viewport of [{ width: 320, height: 640 }, { width: 390, height: 844 }, { width: 844, height: 390 }]) {
  test("touch layout fits at " + viewport.width + " × " + viewport.height, async ({ browser, browserName }, info) => {
    const context = await browser.newContext({
      baseURL: origin, viewport, hasTouch: true, isMobile: browserName !== "firefox", deviceScaleFactor: 2,
      colorScheme: "dark", reducedMotion: "reduce",
    });
    try {
      const page = await context.newPage();
      const english = viewport.width === 320;
      const locale = english ? "en" : "vi";
      const home = "/" + locale;
      for (const path of [home, home + "/rooms?" + query, home + "/book?" + query + "&roomId=room-101",
        home + "/account", home + "/contact", "/admin"]) {
        const response = await page.goto(path);
        expect(response?.status(), path).toBe(200);
        await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
        await page.evaluate(() => document.fonts.ready.then(() => undefined));
        await screenFits(page);
      }
      await page.goto(home + "?" + query);
      const choices = page.getByRole("radio");
      await expect(choices).toHaveCount(3);
      const fitsLabels = await page.locator(".fixed-slots").evaluate((group) => {
        const items = [...group.querySelectorAll("label")];
        const firstRow = items[0].getBoundingClientRect().top;
        return items.every((item) => {
          const box = item.getBoundingClientRect();
          const text = item.querySelector("strong")!.getBoundingClientRect();
          return Math.abs(box.top - firstRow) <= 1 && text.left >= box.left && text.right <= box.right;
        });
      });
      expect(fitsLabels).toBe(true);
      await expect(page.locator(".room-slot-list li")).toHaveCount(6);
      await expect(page.locator('.room-slot-list a[href*="package=OVERNIGHT"]')).toHaveCount(2);

      await choices.last().check();
      await expect(page).toHaveURL(/package=OVERNIGHT/);
      await expect(page.locator("#stay-results")).toHaveAttribute("data-stay-ready", "true");
      await screenFits(page);
      await page.screenshot({ path: info.outputPath("dark-home-" + viewport.width + ".png"), fullPage: true, caret: "initial" });
    } finally {
      await context.close();
    }
  });
}

test("theme follows device and persists across customer, language and staff pages", async ({ page }, info) => {
  await page.setViewportSize({ width: 1440, height: 900 });
  await page.emulateMedia({ colorScheme: "light" });
  await page.goto("/vi");
  const toggle = page.getByRole("button", { name: "Chế độ tối" });
  await expect(toggle).toHaveAttribute("aria-pressed", "false");
  const light = await page.locator("body").evaluate((body) => getComputedStyle(body).backgroundColor);
  await page.emulateMedia({ colorScheme: "dark" });
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.locator("body")).not.toHaveCSS("background-color", light);
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "light");
  await expect(page.locator("body")).toHaveCSS("background-color", light);
  await toggle.click();
  await expect(page.locator("html")).toHaveAttribute("data-theme", "dark");
  const contrast = await page.locator(".stay-submit").evaluate((button) => {
    const style = getComputedStyle(button);
    const luminance = (color: string) => {
      const channels = color.match(/[0-9.]+/g)?.slice(0, 3).map((part) => Number(part) / 255) ?? [];
      return channels.map((channel) => channel <= .04045 ? channel / 12.92 : ((channel + .055) / 1.055) ** 2.4)
        .reduce((sum, channel, index) => sum + channel * [.2126, .7152, .0722][index], 0);
    };
    const colors = [luminance(style.color), luminance(style.backgroundColor)];
    return (Math.max(...colors) + .05) / (Math.min(...colors) + .05);
  });
  expect(contrast).toBeGreaterThanOrEqual(4.5);
  await page.emulateMedia({ colorScheme: "light" });
  await page.reload();
  await expect(toggle).toHaveAttribute("aria-pressed", "true");
  await page.getByRole("link", { name: "English", exact: true }).click();
  await expect(page.getByRole("button", { name: "Dark mode" })).toHaveAttribute("aria-pressed", "true");
  await page.screenshot({ path: info.outputPath("dark-home-desktop.png"), fullPage: true, caret: "initial" });
  await page.goto("/admin");
  const adminToggle = page.getByRole("button", { name: "Chế độ tối" });
  await expect(adminToggle).toHaveAttribute("aria-pressed", "true");
  await expect(page.getByLabel("Tên đăng nhập")).toBeVisible();
  await page.screenshot({ path: info.outputPath("dark-admin-desktop.png"), caret: "initial" });
  await adminToggle.click();
  await page.goto("/en/contact");
  await expect(page.getByRole("button", { name: "Dark mode" })).toHaveAttribute("aria-pressed", "false");
  await expect(page.locator("body")).toHaveCSS("background-color", light);
});
