import assert from "node:assert/strict";
import { test } from "node:test";
import { randomBytes } from "node:crypto";
import { pancakeSandbox, sandboxInstructions } from "@/modules/payments/pancake-sandbox";

test("Pancake preview requires local development, loopback, and an isolated test database", async () => {
  const original = { ...process.env };
  try {
    Object.assign(process.env, {
      NODE_ENV: "production", APP_MODE: "local", PAYMENT_PROVIDER: "pancake-sandbox",
      PUBLIC_URL: "http://localhost:3106", DATABASE_URL: "postgres://localhost/elio_pancake_preview_test",
      PANCAKE_SANDBOX_SECRET: randomBytes(32).toString("hex"),
    });
    assert.equal(pancakeSandbox(), null);
    Object.assign(process.env, { NODE_ENV: "test" });
    process.env.DATABASE_URL = "postgres://localhost/elio";
    assert.equal(pancakeSandbox(), null);
    process.env.DATABASE_URL = "postgres://example.test/elio_pancake_preview_test";
    assert.equal(pancakeSandbox(), null);
    process.env.DATABASE_URL = "postgres://localhost/elio_pancake_preview_test";
    process.env.PUBLIC_URL = "https://example.test";
    assert.equal(pancakeSandbox(), null);
    process.env.PUBLIC_URL = "http://localhost:3106";
    assert.ok(pancakeSandbox());
    assert.equal(await sandboxInstructions({ environment: "LIVE", amount: 199000, paymentCode: "ELIO0123456789ABCDEF" }), null);
  } finally {
    process.env = original;
  }
});
