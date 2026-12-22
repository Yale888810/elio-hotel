import assert from "node:assert/strict";
import { test } from "node:test";
import { randomUUID } from "node:crypto";
import { checkPancake } from "@/modules/payments/pancake";
import { findRehearsalCredit } from "@/modules/payments/pancake-rehearsal";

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

test("rehearsal checks the observed POS status, exact reference and amount", () => {
  const code = "ELIO0011223344556677";
  const credit = { type: "techcombank", result_code: "0", order: null, amount: 2000, partner_code: "0000000000",
    date: "2026-12-22T12:48:23", trans_id: "provider-test-ref", payment_content: "Credit " + code.toLowerCase() };
  const match = (rows: unknown[]) => findRehearsalCredit(rows, code, 2000, "0000000000");
  const expected = { reference: credit.trans_id, amount: 2000, at: new Date(credit.date + "Z") };
  assert.deepEqual(match([credit, credit]), expected);
  assert.equal(match([{ ...credit, payment_content: code + "X" }, { ...credit, result_code: "1" },
    { ...credit, payment_content: code + " ELIO0101010101010101" }, { ...credit, order: { id: 1 } }]), null);
  assert.throws(() => match([{ ...credit, amount: 1999 }]), /PANCAKE_AMOUNT_MISMATCH/);
  assert.throws(() => match([{ ...credit, partner_code: "0000000001" }]), /PANCAKE_RECIPIENT_MISMATCH/);
  assert.throws(() => match([credit, { ...credit, trans_id: "another-ref" }]), /PANCAKE_MULTIPLE_MATCHES/);
});
