import "dotenv/config";
import { randomBytes } from "node:crypto";
import { defineConfig } from "@playwright/test";
import { testDatabaseUrl } from "./tests/test-database-url";

const baseURL = "http://localhost:3105";
const sepay = process.env.ELIO_E2E_MODE === "sepay";
const pancake = process.env.ELIO_E2E_MODE === "pancake";
const requestedBrowser = process.env.ELIO_BROWSER;
const engine = requestedBrowser === "firefox" || requestedBrowser === "webkit" ? requestedBrowser : "chromium";
const webhookSecret = sepay ? (process.env.ELIO_SEPAY_FIXTURE_SECRET ||= randomBytes(32).toString("hex")) : "";
const sandboxSecret = pancake ? (process.env.ELIO_PANCAKE_FIXTURE_SECRET ||= randomBytes(32).toString("hex")) : "";
export default defineConfig({
  testDir: "./tests/e2e",
  testMatch: sepay ? "**/sepay.spec.ts" : pancake ? "**/pancake-sandbox.spec.ts" : ["**/stay.spec.ts", "**/guest-account.spec.ts", "**/mobile-theme.spec.ts"],
  timeout: 90_000,
  expect: { timeout: 12_000 },
  workers: 1,
  outputDir: "test-results/experience-" + (sepay ? "sepay-" : pancake ? "pancake-" : "") + engine,
  use: { baseURL, browserName: engine, reducedMotion: "reduce", trace: "retain-on-failure" },
  webServer: {
    command: "npm run dev -- --port 3105",
    url: baseURL + "/vi",
    timeout: 120_000,
    env: {
      DATABASE_URL: testDatabaseUrl(), PUBLIC_URL: baseURL, ELIO_TEST_DIST: "1",
      APP_MODE: "local", PAYMENT_PROVIDER: sepay ? "sepay" : pancake ? "pancake-sandbox" : "mock", LOCK_PROVIDER: sepay ? "mock" : "disabled", IMAGE_VOLUME: ".local/test-uploads",
      GOOGLE_CLIENT_ID: "fixture-google-client.apps.googleusercontent.com", GOOGLE_CLIENT_SECRET: "fixture-only",
      PANCAKE_SHOP_ID: pancake ? "17" : "", PANCAKE_API_KEY: "",
      PANCAKE_WEBHOOK_SECRET: sandboxSecret, PANCAKE_SANDBOX_SECRET: sandboxSecret,
      SEPAY_SIMULATION: sepay ? "true" : "false", SEPAY_LIVE_VERIFIED: "false",
      SEPAY_AUTH: "hmac", SEPAY_WEBHOOK_SECRET: webhookSecret, SEPAY_EXPECTED_ACCOUNT: "0000000000",
      SEPAY_ACCOUNT_MATCH: "main", SEPAY_EXPECTED_SUBACCOUNT: "", SEPAY_QR_BANK: "FIXTURE", SEPAY_QR_ACCOUNT: "0000000000",
    },
  },
});
