import { z } from "zod";
import { equalsSecret, sha256 } from "@/lib/security";
import { Problem } from "@/lib/problem";

const id = z.union([z.int().positive(), z.string().regex(/^[1-9]\d{0,18}$/)]).transform(String);
const shop = z.object({ success: z.literal(true), shop: z.object({ id, currency: z.string() }) });
const history = z.object({ success: z.literal(true), data: z.array(z.unknown()) });

// POS requires a query credential. Never forward redirects, errors, URLs or raw responses.
function shopReader(shopId: string, key: string, send: typeof fetch) {
  id.parse(shopId);
  if (!key.trim() || key.startsWith("pos_user_")) throw new Error("SHOP_KEY_REQUIRED");
  return async function request(path: string, options?: Pick<RequestInit, "method" | "body">) {
    const url = new URL("https://pos.pages.fm/api/v1/shops/" + shopId + path);
    url.searchParams.set("api_key", key);
    try {
      const res = await send(url, { ...options, redirect: "error", cache: "no-store", signal: AbortSignal.timeout(10000),
        headers: options?.body ? { "Content-Type": "application/json" } : undefined,
      });
      if (!res.ok) throw new Problem("SERVER_ERROR", res.status);
      return await res.json() as unknown;
    } catch (error) {
      if (error instanceof Problem) throw new Error("POS_HTTP_" + error.status);
      throw new Error("POS_UNAVAILABLE");
    }
  };
}

export const pancakeId = id;
export const pancakeOrderId = z.union([id, z.string().regex(/^ELIO[A-F0-9]{16}$/)]);

export function pancakePaymentLink(value: string) {
  const url = new URL(value);
  if (url.protocol !== "https:" || url.username || url.password || url.port
    || !["pke.gg", "order.pke.gg"].includes(url.hostname)) throw new Error("POS_LINK_UNVERIFIED");
  return url.href;
}

export function pancakeOrders(shopId: string, key: string, send = fetch) {
  const request = shopReader(shopId, key, send);
  const envelope = z.object({ success: z.literal(true), data: z.unknown() });
  const record = z.object({ id: pancakeOrderId, shop_id: id, status: z.int(), cod: z.int(), note: z.string().nullish(),
    payment_link: z.string().nullish() });
  function verify(payload: unknown) {
    const data = record.parse(envelope.parse(payload).data);
    if (data.shop_id !== shopId) throw new Error("SHOP_MISMATCH");
    return data;
  }
  return {
    async create(input: { amount: number; item: string; code: string; warehouseId: string }) {
      const body = {
        shop_id: Number(shopId), status: 0, bill_full_name: "ELIO HOTEL",
        received_at_shop: true, warehouse_id: z.uuid().parse(input.warehouseId),
        shipping_fee: 0, total_discount: 0, cash: 0, custom_id: input.code, note: input.code,
        items: [{ one_time_product: true, quantity: 1, variation_info: {
          name: input.item, retail_price: z.int().positive().parse(input.amount), weight: 0,
        } }],
      };
      return verify(await request("/orders", { method: "POST", body: JSON.stringify(body) })).id;
    },
    async details(orderId: string) {
      const order = verify(await request("/orders/" + pancakeOrderId.parse(orderId)));
      if (order.id !== orderId) throw new Error("POS_ORDER_MISMATCH");
      return order;
    },
  };
}

async function paymentHistory(get: ReturnType<typeof shopReader>) {
  const payments = history.safeParse(await get("/payment_accounts/get_payment_histories"));
  if (!payments.success) throw new Error("HISTORY_UNVERIFIED");
  return payments.data.data;
}

export async function readPancakeHistory(shopId: string, key: string, send = fetch) {
  return paymentHistory(shopReader(shopId, key, send));
}

export async function checkPancake(shopId: string, key: string, send = fetch) {
  const get = shopReader(shopId, key, send);
  const info = shop.safeParse(await get(""));
  if (!info.success || info.data.shop.id !== shopId) throw new Error("SHOP_MISMATCH");
  if (info.data.shop.currency !== "VND") throw new Error("CHECK_CURRENCY");
  const rows = await paymentHistory(get);
  return { shopVerified: true, currency: "VND", historyRows: rows.length };
}

const order = z.object({ shop_id: id, id, updated_at: z.iso.datetime({ offset: true }) });
const notification = z.union([z.object({ data: z.object({ record: order }) }).transform(v => v.data.record), order]);

export function verifyPancake(headers: Headers, secret: string) {
  if (!/^[a-f0-9]{64}$/i.test(secret)) throw new Problem("NOT_FOUND", 404);
  if (!equalsSecret(headers.get("x-elio-pancake") ?? "", secret)) throw new Problem("FORBIDDEN", 403);
}

// Orders can be edited manually. Never treat this notification as a bank receipt.
export function orderObservation(payload: unknown, shopId: string) {
  const record = notification.parse(payload);
  if (record.shop_id !== id.parse(shopId)) throw new Problem("FORBIDDEN", 403);
  const entityId = sha256("pancake:" + shopId + ":" + record.id);
  const updatedAt = new Date(record.updated_at).toISOString();
  const digest = sha256(entityId + ":" + updatedAt);
  const eventId = [digest.slice(0,8), digest.slice(8,12), "8" + digest.slice(13,16),
    "a" + digest.slice(17,20), digest.slice(20,32)].join("-");
  return { id: eventId, entityId, action: "PANCAKE_ORDER_OBSERVED", detail: { updatedAt } };
}
