import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomInt } from "node:crypto";
import { POST } from "@/app/api/payments/pancake/route";
import { db } from "@/lib/db";
import { orderObservation } from "@/modules/payments/pancake";
import { testDatabaseUrl } from "../test-database-url";

test("POS notifications are authenticated, redacted and idempotent even for an edited paid order", async () => {
  process.env.DATABASE_URL = testDatabaseUrl();
  process.env.APP_MODE = "local";
  process.env.PUBLIC_URL = "http://localhost:3000";
  const secret = process.env.PANCAKE_WEBHOOK_SECRET = randomBytes(32).toString("hex");
  process.env.PANCAKE_SHOP_ID = "17";
  const record = { shop_id: 17, id: randomInt(1, 1e9), updated_at: new Date().toISOString(),
    charged_by_qrpay: 249000, bill_full_name: "Private" };
  const event = orderObservation(record, "17");
  const client = db();
  const deliver = (key: string, data: unknown) => POST(new Request("http://localhost/api/payments/pancake", {
    method: "POST", headers: { "x-elio-pancake": key, "content-type": "application/json" },
    body: JSON.stringify({ data: { record: data } }),
  }));
  try {
    assert.equal((await deliver("wrong", record)).status, 403);
    assert.equal((await deliver(secret, { ...record, shop_id: 18 })).status, 403);
    assert.equal((await deliver(secret, {})).status, 400);
    assert.equal(await client.auditEvent.count({ where: { id: event.id } }), 0);
    const results = await Promise.all([deliver(secret, record), deliver(secret, record)]);
    for (const result of results) assert.deepEqual(await result.json(), { observed: true, settled: false });
    const saved = await client.auditEvent.findMany({ where: { entityId: event.entityId } });
    assert.equal(saved.length, 1);
    assert.deepEqual(saved[0].detail, { updatedAt: record.updated_at });
    process.env.APP_MODE = "production";
    assert.equal((await deliver(secret, record)).status, 404);
  } finally {
    await client.auditEvent.deleteMany({ where: { id: event.id } });
    await client.$disconnect();
  }
});
