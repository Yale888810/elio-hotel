import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { checkPancake } from "@/modules/payments/pancake";

test("POS checks only shop and history and never prints customer records", async () => {
  const key = randomUUID();
  const paths: string[] = [];
  const result = await checkPancake("17", key, async (input, init) => {
    const url = new URL(String(input));
    assert.equal(url.origin, "https://pos.pages.fm");
    assert.equal(url.searchParams.get("api_key"), key);
    assert.equal(init?.redirect, "error");
    assert.equal(init?.method ?? "GET", "GET");
    paths.push(url.pathname);
    return Response.json(paths.length === 1 ? { success: true, shop: { id: 17, currency: "VND" } }
      : { success: true, data: [{ private: true }] });
  });
  assert.deepEqual(paths, ["/api/v1/shops/17", "/api/v1/shops/17/payment_accounts/get_payment_histories"]);
  assert.deepEqual(result, { shopVerified: true, currency: "VND", historyRows: 1 });
});

test("POS refuses wrong shop, broad keys, ambiguous currency and secret-bearing errors", async () => {
  const key = randomUUID();
  const stub = (id: number, currency: string) => async () => Response.json({ success: true, shop: { id, currency } });
  await assert.rejects(checkPancake("17", key, stub(18, "VND")), /SHOP_MISMATCH/);
  await assert.rejects(checkPancake("17", key, stub(17, "VND100")), /CHECK_CURRENCY/);
  await assert.rejects(checkPancake("17", "pos_user_" + key, stub(17, "VND")), /SHOP_KEY_REQUIRED/);
  await assert.rejects(checkPancake("17", key, async () => { throw Error(key); }), { message: "POS_UNAVAILABLE" });
});
