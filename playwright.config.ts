import "dotenv/config";
import { defineConfig } from "@playwright/test";
import { testDatabaseUrl } from "./tests/test-database-url";

const baseURL = "http://localhost:3105";
export default defineConfig({
  testDir: "./tests/e2e",
  timeout: 90_000,
  expect: { timeout: 12_000 },
  workers: 1,
  outputDir: process.env.ELIO_BROWSER === "firefox" ? "test-results/firefox" : "test-results/chromium",
  use: { baseURL, browserName: process.env.ELIO_BROWSER === "firefox" ? "firefox" : "chromium", reducedMotion: "reduce", trace: "retain-on-failure" },
  webServer: {
    command: "npm run dev -- --port 3105",
    url: baseURL + "/vi",
    timeout: 120_000,
    env: {
      DATABASE_URL: testDatabaseUrl(), PUBLIC_URL: baseURL, ELIO_TEST_DIST: "1",
      APP_MODE: "local", PAYMENT_PROVIDER: "mock", LOCK_PROVIDER: "disabled", IMAGE_VOLUME: ".local/test-uploads",
    },
  },
});
