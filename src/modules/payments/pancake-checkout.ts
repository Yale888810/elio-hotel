import { z } from "zod";
import type { Booking, Prisma } from "@/generated/prisma/client";
import { db } from "@/lib/db";
import { localPreview, publicUrl } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { sha256 } from "@/lib/security";
import { lockRoom } from "@/modules/booking/holds";
import { settleBooking } from "./settlement";
import { pancakeId, pancakeOrderId, pancakeOrders, pancakePaymentLink, readPancakeHistory } from "./pancake";

const provider = "pancake";
const rehearsalAmount = 2000;

export function pancakeMode() {
  if (process.env.PAYMENT_PROVIDER === "pancake" && process.env.APP_MODE !== "local" && publicUrl().protocol === "https:") return "LIVE";
  if (process.env.PAYMENT_PROVIDER === "pancake-test" && localPreview()) {
    const target = new URL(process.env.DATABASE_URL ?? "postgresql://localhost/");
    if (["localhost", "127.0.0.1", "[::1]"].includes(target.hostname)
      && target.pathname === "/elio_pancake_dynamic_test") return "TEST";
  }
  return null;
}

function connection() {
  const config = z.object({
    shopId: pancakeId, key: z.string().trim().min(1),
    warehouseId: z.uuid(), partnerCode: z.string().regex(/^\d{5,32}$/),
  }).safeParse({
    shopId: process.env.PANCAKE_SHOP_ID?.trim(), key: process.env.PANCAKE_API_KEY,
    warehouseId: process.env.PANCAKE_WAREHOUSE_ID?.trim(), partnerCode: process.env.PANCAKE_PARTNER_CODE?.trim(),
  });
  if (!config.success) throw new Problem("PAYMENT_UNAVAILABLE", 503);
  return config.data;
}

export function pancakeCheckoutAvailable(booking: Booking) {
  const mode = pancakeMode();
  return Boolean(mode && mode === booking.environment && booking.currency === "VND"
    && (mode === "LIVE" || booking.amount === rehearsalAmount) && booking.amount > 0);
}

export async function beginPancakeCheckout(booking: Booking, item: string) {
  if (!pancakeCheckoutAvailable(booking)) throw new Problem("PAYMENT_UNAVAILABLE", 503);
  const config = connection();
  const client = db();
  const claim = await client.$transaction(async (tx) => {
    await lockRoom(tx, booking.roomId);
    const current = await tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
    if (current.status !== "HELD" || current.holdExpiresAt <= new Date()) throw new Problem("HOLD_EXPIRED", 409);
    if (current.version !== booking.version || !current.paymentCode) throw new Problem("VERSION_CONFLICT", 409);
    const existing = await tx.pancakeOrder.findUnique({ where: { bookingId: booking.id } });
    if (existing) return { order: existing, claimed: false, code: current.paymentCode };
    const order = await tx.pancakeOrder.create({ data: {
      bookingId: booking.id, shopId: config.shopId, partnerCode: config.partnerCode, amount: current.amount,
    } });
    return { order, claimed: true, code: current.paymentCode };
  });
  const { order } = claim;
  if (order.shopId !== config.shopId) throw new Problem("PAYMENT_REVIEW", 409);
  if (order.paymentLink) return pancakePaymentLink(order.paymentLink);
  const pos = pancakeOrders(config.shopId, config.key);
  try {
    // The custom ID is also the order ID in POS. Recover with GET if a prior POST lost its response.
    const orderId = order.orderId ?? (claim.claimed ? await pos.create({
      amount: order.amount, item, code: claim.code, warehouseId: config.warehouseId,
    }) : claim.code);
    if (claim.claimed) await client.pancakeOrder.update({ where: { bookingId: booking.id }, data: { orderId } });
    const details = await pos.details(orderId);
    if (details.status !== 0 && details.status !== 1) throw new Error("POS_ORDER_NOT_PAYABLE");
    if (details.note !== claim.code || details.cod !== order.amount || !details.payment_link) {
      throw new Error("POS_ORDER_UNVERIFIED");
    }
    const paymentLink = pancakePaymentLink(details.payment_link);
    const current = await client.booking.findUniqueOrThrow({ where: { id: booking.id } });
    if (current.status !== "HELD" || current.holdExpiresAt <= new Date()) throw new Problem("HOLD_EXPIRED", 409);
    if (current.version !== booking.version) throw new Problem("VERSION_CONFLICT", 409);
    await client.pancakeOrder.update({ where: { bookingId: booking.id }, data: { orderId, paymentLink } });
    return paymentLink;
  } catch (error) {
    if (error instanceof Problem) throw error;
    if (!claim.claimed && !order.orderId && error instanceof Error && error.message === "POS_HTTP_404") {
      throw new Problem("PAYMENT_PENDING", 409);
    }
    throw new Problem("PAYMENT_UNAVAILABLE", 503);
  }
}

const creditSchema = z.object({
  id: pancakeId, type: z.literal("techcombank"), result_code: z.literal("0"),
  order: z.object({ id: pancakeOrderId, custom_id: z.string().nullish() }).nullish(),
  amount: z.int().positive().max(2_147_483_647),
  partner_code: z.string().trim().max(64), date: z.string().max(40),
});

export function readPancakeCredit(row: unknown) {
  const parsed = creditSchema.safeParse(row);
  if (!parsed.success) return null;
  const credit = parsed.data;
  // The naive timestamp in POS history is UTC, as verified against the original bank receipt.
  const utc = credit.date.replace(/^(\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,3})?)$/, "$1Z");
  if (!z.iso.datetime({ offset: true }).safeParse(utc).success) return null;
  // History exposes an internal ID. For orders with a custom ID, it also returns
  // the same custom ID that the documented order API uses as the lookup key.
  const customId = credit.order?.custom_id;
  const orderId = customId && /^ELIO[A-F0-9]{16}$/.test(customId) ? customId : credit.order?.id ?? null;
  return { id: credit.id, orderId, amount: credit.amount, at: new Date(utc), partner: credit.partner_code };
}

type Credit = NonNullable<ReturnType<typeof readPancakeCredit>>;

async function reconcileCredit(tx: Prisma.TransactionClient, shopId: string, environment: string, credit: Credit) {
  const transaction = shopId + ":" + credit.id;
  await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${provider + ":" + transaction}, 0))`;
  const fingerprint = sha256(JSON.stringify([credit.partner, credit.amount, +credit.at]));
  const where = { provider_transaction: { provider, transaction } };
  const previous = await tx.paymentEvent.findUnique({ where });
  if (previous && previous.fingerprint !== fingerprint) {
    if (previous.reason !== "CONFLICTING_DELIVERY") {
      await tx.paymentEvent.update({ where, data: { status: "PENDING", reason: "CONFLICTING_DELIVERY", decision: null } });
    }
    return;
  }
  const order = credit.orderId ? await tx.pancakeOrder.findUnique({
    where: { shopId_orderId: { shopId, orderId: credit.orderId } },
    include: { booking: true },
  }) : null;
  if (previous) {
    if (previous.status === "APPLIED" && order && previous.bookingId !== order.bookingId) {
      await tx.paymentEvent.update({ where, data: { status: "PENDING", reason: "CONFLICTING_DELIVERY" } });
    }
    if (previous.status !== "PENDING" || previous.decision || previous.reason !== "UNMATCHED_POS_ORDER" || !order) return;
  }
  let reason = "UNMATCHED_POS_ORDER";
  if (order) {
    if (order.partnerCode !== credit.partner) reason = "RECIPIENT_MISMATCH";
    else if (order.amount !== credit.amount) reason = "AMOUNT_MISMATCH";
    else {
      const result = await settleBooking(tx, order.booking, {
        provider, reference: transaction, amount: credit.amount, at: credit.at, environment,
      }, new Date());
      reason = result.issue ?? "MATCHED";
    }
  }
  const status = reason === "MATCHED" ? "APPLIED" : "PENDING";
  const fields = { status, reason, bookingId: order?.bookingId } as const;
  if (previous) await tx.paymentEvent.update({ where, data: fields });
  else await tx.paymentEvent.create({ data: { ...fields, provider, transaction, fingerprint, amount: credit.amount } });
}

export async function reconcilePancakeHistory(config: { shopId: string; partnerCode: string }, environment: string, fetchRows: () => Promise<unknown[]>) {
  const scope = { shopId: config.shopId, orderId: { not: null }, booking: { environment } };
  const first = await db().pancakeOrder.findFirst({ where: scope, orderBy: { createdAt: "asc" }, select: { createdAt: true } });
  if (!first) return;
  const rows = await fetchRows();
  for (const row of rows) {
    const credit = readPancakeCredit(row);
    if (!credit || +credit.at < Math.floor(+first.createdAt / 1000) * 1000) continue;
    if (!credit.orderId && credit.partner !== config.partnerCode) continue;
    // The shop may also have counter sales. Only ELIO-mapped orders enter booking settlement.
    if (credit.orderId && !await db().pancakeOrder.findFirst({
      where: { shopId: config.shopId, orderId: credit.orderId, booking: { environment } }, select: { bookingId: true },
    })) continue;
    await db().$transaction(tx => reconcileCredit(tx, config.shopId, environment, credit));
  }
}

export async function syncPancakePayments() {
  const environment = pancakeMode();
  if (!environment) return;
  const config = connection();
  await reconcilePancakeHistory(config, environment, () => readPancakeHistory(config.shopId, config.key));
}
