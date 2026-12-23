import assert from "node:assert/strict";
import { randomInt, randomUUID } from "node:crypto";
import { test } from "node:test";
import { db } from "@/lib/db";
import { holdRoom } from "@/modules/booking/holds";
import { DAY, localParts } from "@/modules/booking/time";
import { reconcilePancakeHistory } from "@/modules/payments/pancake-checkout";
import { testDatabaseUrl } from "../test-database-url";

test("POS updates a held booking once and sends ambiguous or late credits to staff review", async () => {
  process.env.DATABASE_URL = testDatabaseUrl();
  process.env.APP_MODE = "local";
  process.env.PUBLIC_URL = "http://localhost:3107";
  const client = db();
  const shopId = String(randomInt(1_000_000, 2_000_000_000));
  const partnerCode = "0000000000";
  const date = localParts(new Date(Date.now() + 29 * DAY)).date;
  const ids: string[] = [];
  try {
    for (const roomId of ["room-101", "room-201"]) {
      const { booking } = await holdRoom({ date, roomId, time: "14:00", package: "AFTERNOON", name: "POS test",
        phone: "+8490" + randomInt(1_000_000, 10_000_000), expectedAmount: roomId === "room-101" ? 199000 : 249000,
        acceptedPolicy: true, recoveryEmail: "pancake-fixture@example.invalid",
      }, randomUUID());
      ids.push(booking.id);
      await client.pancakeOrder.create({ data: {
        bookingId: booking.id, shopId, orderId: booking.paymentCode, partnerCode, amount: booking.amount,
      } });
    }
    await client.booking.update({ where: { id: ids[1] }, data: { holdExpiresAt: new Date(Date.now() - 1000) } });
    const [order, late] = await Promise.all(ids.map(bookingId => client.pancakeOrder.findUniqueOrThrow({ where: { bookingId } })));
    const credit = { id: 1, type: "techcombank", result_code: "0", amount: order.amount,
      date: new Date().toISOString(), partner_code: partnerCode, order: { id: 121, custom_id: order.orderId } };
    const reconcile = (rows: unknown[]) => reconcilePancakeHistory({ shopId, partnerCode }, "TEST", async () => rows);
    await reconcile([{ ...credit, order: null }, { ...credit, id: 2, amount: 2000 },
      { ...credit, id: 3, partner_code: "9999999999" }, { ...credit, id: 4, amount: late.amount, order: { id: late.orderId } },
      { ...credit, id: 5, result_code: "1" }, { ...credit, id: 6, order: { id: 110 } },
    ]);
    const booking = () => client.booking.findUniqueOrThrow({ where: { id: ids[0] } });
    assert.equal((await booking()).status, "HELD");
    await Promise.all([reconcile([credit]), reconcile([credit])]);
    assert.equal((await booking()).status, "PAID");
    assert.equal(await client.paymentAttempt.count({ where: { bookingId: ids[0], provider: "pancake" } }), 1);
    assert.equal(await client.outboxJob.count({ where: { bookingId: ids[0], kind: "MAIL_PAID" } }), 1);
    assert.equal((await client.booking.findUniqueOrThrow({ where: { id: ids[1] } })).status, "EXPIRED");
    const events = await client.paymentEvent.findMany({ where: { provider: "pancake", transaction: { startsWith: shopId + ":" } },
      orderBy: { transaction: "asc" } });
    assert.deepEqual(events.map(row => [row.status, row.reason]), [
      ["APPLIED", "MATCHED"], ["PENDING", "AMOUNT_MISMATCH"], ["PENDING", "RECIPIENT_MISMATCH"], ["PENDING", "HOLD_EXPIRED"],
    ]);
  } finally {
    const bookingId = { in: ids };
    await client.$transaction([
      client.paymentEvent.deleteMany({ where: { provider: "pancake", transaction: { startsWith: shopId + ":" } } }),
      client.paymentAttempt.deleteMany({ where: { bookingId } }),
      client.outboxJob.deleteMany({ where: { bookingId } }),
      client.pancakeOrder.deleteMany({ where: { bookingId } }),
      client.occupancy.deleteMany({ where: { bookingId } }),
      client.booking.deleteMany({ where: { id: bookingId } }),
    ]);
    await client.$disconnect();
  }
});
