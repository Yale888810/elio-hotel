import { createHmac } from "node:crypto";
import { z } from "zod";
import { db } from "@/lib/db";
import { equalsSecret, sha256 } from "@/lib/security";
import { Problem } from "@/lib/problem";
import { databaseUrl, localPreview } from "@/lib/env";
import { audit } from "@/modules/operations/audit";
import { localStart } from "@/modules/booking/time";
import { settleBooking } from "./settlement";
import { settleExtension } from "@/modules/booking/extensions";

export type SePayConfig = {
  secret: string; auth: "hmac" | "apikey"; account: string; subAccount: string | null;
  bank: string; qrAccount: string; mode: "test" | "live";
};

export function sePayConfig(): SePayConfig | null {
  if (process.env.PAYMENT_PROVIDER !== "sepay") return null;
  const simulation = process.env.SEPAY_SIMULATION === "true";
  if (simulation) {
    if (!localPreview()) return null;
    const url = new URL(databaseUrl());
    if (!["127.0.0.1", "localhost", "[::1]"].includes(url.hostname) || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)) return null;
  } else if (process.env.SEPAY_LIVE_VERIFIED !== "true") return null;
  const auth = process.env.SEPAY_AUTH;
  const secret = process.env.SEPAY_WEBHOOK_SECRET ?? "";
  const account = process.env.SEPAY_EXPECTED_ACCOUNT ?? "";
  const bank = process.env.SEPAY_QR_BANK ?? "";
  const qrAccount = process.env.SEPAY_QR_ACCOUNT ?? "";
  const match = process.env.SEPAY_ACCOUNT_MATCH;
  const subAccount = process.env.SEPAY_EXPECTED_SUBACCOUNT?.trim() ?? "";
  if ((auth !== "hmac" && auth !== "apikey") || secret.length < 24 || !/^\d{5,32}$/.test(account)
    || !/^[A-Za-z\d]{2,30}$/.test(bank) || !/^[A-Za-z\d]{5,32}$/.test(qrAccount)
    || (match !== "main" && match !== "subaccount")
    || (match === "subaccount" && !/^[A-Za-z\d-]{2,48}$/.test(subAccount))
    || (match === "main" && qrAccount !== account)) return null;
  return { auth, secret, account, bank, qrAccount, subAccount: match === "subaccount" ? subAccount : null, mode: simulation ? "test" : "live" };
}

export function verifySePay(config: SePayConfig, headers: Headers, bytes: Buffer, now: Date) {
  if (config.auth === "apikey") {
    if (!equalsSecret(headers.get("authorization") ?? "", "Apikey " + config.secret)) throw new Problem("FORBIDDEN", 401);
    return;
  }
  const timestamp = headers.get("x-sepay-timestamp") ?? "";
  if (!/^\d{10}$/.test(timestamp) || Math.abs(Math.floor(+now / 1000) - Number(timestamp)) > 300) throw new Problem("FORBIDDEN", 401);
  const proof = "sha256=" + createHmac("sha256", config.secret).update(timestamp + ".").update(bytes).digest("hex");
  if (!equalsSecret(headers.get("x-sepay-signature") ?? "", proof)) throw new Problem("FORBIDDEN", 401);
}

const notice = z.object({
  id: z.number().int().positive().max(Number.MAX_SAFE_INTEGER),
  transactionDate: z.string().regex(/^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/),
  accountNumber: z.string().max(64),
  subAccount: z.string().max(64).nullish(),
  code: z.string().max(64).nullish(),
  transferType: z.enum(["in", "out"]),
  transferAmount: z.number().int().positive().max(2_147_483_647),
});

export function parseSePay(bytes: Buffer) {
  const item = notice.parse(JSON.parse(bytes.toString("utf8")));
  const seconds = Number(item.transactionDate.slice(17));
  if (seconds > 59) throw new Problem("INVALID_INPUT", 400);
  const at = new Date(+localStart(item.transactionDate.slice(0, 10), item.transactionDate.slice(11, 16)) + seconds * 1000);
  return { ...item, at, subAccount: item.subAccount || null, code: item.code || null, id: String(item.id) };
}

export async function reconcileSePay(config: SePayConfig, item: ReturnType<typeof parseSePay>, now: Date) {
  const fingerprint = sha256(JSON.stringify([item.accountNumber, item.subAccount, item.code, item.transferType, item.transferAmount, item.transactionDate]));
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${"sepay:" + item.id}, 0))`;
    const previous = await tx.paymentEvent.findUnique({ where: { provider_transaction: { provider: "sepay", transaction: item.id } } });
    if (previous) {
      if (previous.fingerprint !== fingerprint && previous.reason !== "CONFLICTING_DELIVERY") {
        await tx.paymentEvent.update({ where: { id: previous.id }, data: { status: "PENDING", reason: "CONFLICTING_DELIVERY" } });
        await audit(tx, "payment.conflicting_delivery", previous.id);
      }
      return previous.status;
    }
    const code = item.code && /^(?:ELIO|ELIX)[A-F0-9]{16}$/.test(item.code) ? item.code : null;
    let issue = "";
    if (item.accountNumber !== config.account || item.subAccount !== config.subAccount) issue = "RECIPIENT_MISMATCH";
    else if (item.transferType !== "in") issue = "NOT_INCOMING";
    else if (!code) issue = "MISSING_PAYMENT_CODE";
    const booking = !issue && code?.startsWith("ELIO") ? await tx.booking.findUnique({ where: { paymentCode: code } }) : null;
    const extension = !issue && code?.startsWith("ELIX") ? await tx.stayExtension.findUnique({ where: { paymentCode: code } }) : null;
    const receipt = { provider: "sepay" as const, reference: item.id, amount: item.transferAmount, at: item.at,
      paymentCode: code ?? undefined, environment: config.mode === "test" ? "TEST" : "LIVE" };
    if (!issue) {
      if (booking) issue = (await settleBooking(tx, booking, receipt, now)).issue ?? "";
      else if (extension) issue = (await settleExtension(tx, extension, receipt, now)).issue ?? "";
      else issue = "UNKNOWN_PAYMENT_CODE";
    }
    const event = await tx.paymentEvent.create({ data: {
      provider: "sepay", transaction: item.id, fingerprint, amount: item.transferAmount,
      bookingId: booking?.id ?? extension?.bookingId,
      status: issue ? "PENDING" : "APPLIED", reason: issue || "MATCHED",
    } });
    return event.status;
  });
}

export function paymentInstructions(paymentCode: string | null, amount: number) {
  const config = sePayConfig();
  if (!config || config.mode !== "live" || !paymentCode || !/^(?:ELIO|ELIX)[A-F0-9]{16}$/.test(paymentCode)) return null;
  const url = new URL("https://vietqr.app/img");
  url.search = new URLSearchParams({ acc: config.qrAccount, bank: config.bank, amount: String(amount), des: paymentCode }).toString();
  return { code: paymentCode, bank: config.bank, account: config.qrAccount, qr: url.toString() };
}
