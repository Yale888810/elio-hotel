import QRCode from "qrcode";
import { z } from "zod";
import { db } from "@/lib/db";
import { databaseUrl, localPreview } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { equalsSecret, sha256 } from "@/lib/security";
import { audit } from "@/modules/operations/audit";
import { settleBooking } from "./settlement";

export const sandboxProvider = "pancake-sandbox";
export const sandboxRecipient = "ELIO-TEST-QR";
const referencePattern = /^ELIO[A-F0-9]{16}$/;
const loopback = ["localhost", "127.0.0.1", "[::1]"];

export function pancakeSandbox() {
  if (process.env.PAYMENT_PROVIDER !== sandboxProvider || !localPreview()) return null;
  const url = new URL(databaseUrl());
  const secret = process.env.PANCAKE_SANDBOX_SECRET;
  if (!loopback.includes(url.hostname) || !/^\/[a-z][a-z0-9_]*_test$/.test(url.pathname)
    || !secret || !/^[a-f0-9]{64}$/i.test(secret)) return null;
  return { secret };
}

export function authorizeSandbox(request: Request) {
  const config = pancakeSandbox();
  if (!config || !loopback.includes(new URL(request.url).hostname)) throw new Problem("NOT_FOUND", 404);
  if (!equalsSecret(request.headers.get("x-elio-sandbox") ?? "", config.secret)) throw new Problem("FORBIDDEN", 403);
}

export async function sandboxInstructions(booking: {
  paymentCode: string | null; amount: number; environment: string;
}) {
  const { paymentCode, amount, environment } = booking;
  if (!pancakeSandbox() || environment !== "TEST" || !paymentCode || !referencePattern.test(paymentCode)) return null;
  // Plain text deliberately incompatible with bank apps. The only destination is the local fixture.
  const payload = ["ELIO PAYMENT TEST", "NO BANK TRANSFER", paymentCode, amount + " VND"].join("\n");
  return {
    code: paymentCode, amount, bank: "Techcombank · Test", account: sandboxRecipient, sandbox: true as const,
    qr: await QRCode.toDataURL(payload, { width: 240, margin: 4, errorCorrectionLevel: "M" }),
  };
}

// ELIO fixture contract. This is separate from Pancake's public order webhook.
export const sandboxCredit = z.strictObject({
  transaction: z.string().regex(/^[a-zA-Z0-9-]{8,80}$/),
  recipient: z.string().min(1).max(64),
  direction: z.enum(["credit", "debit"]),
  reference: z.string().max(64).nullable(),
  occurredAt: z.iso.datetime({ offset: true }),
  amount: z.int().min(1).max(2_147_483_647),
  currency: z.string().regex(/^[A-Z]{3}$/),
});

export async function reconcileSandbox(input: z.infer<typeof sandboxCredit>, now: Date) {
  if (!pancakeSandbox()) throw new Problem("NOT_FOUND", 404);
  const { transaction, recipient, direction, reference, occurredAt, amount, currency } = input;
  const fingerprint = sha256(JSON.stringify([recipient, direction, reference, occurredAt, amount, currency]));
  return db().$transaction(async (tx) => {
    await tx.$queryRaw`SELECT 1 AS locked FROM pg_advisory_xact_lock(hashtextextended(${sandboxProvider + ":" + transaction}, 0))`;
    const previous = await tx.paymentEvent.findUnique({ where: { provider_transaction: { provider: sandboxProvider, transaction } } });
    if (previous) {
      if (previous.fingerprint !== fingerprint && previous.reason !== "CONFLICTING_DELIVERY") {
        await tx.paymentEvent.update({ where: { id: previous.id }, data: { status: "PENDING", reason: "CONFLICTING_DELIVERY" } });
        await audit(tx, "payment.conflicting_delivery", previous.id);
        return "PENDING";
      }
      return previous.status;
    }

    let issue = "";
    if (recipient !== sandboxRecipient) issue = "RECIPIENT_MISMATCH";
    else if (direction !== "credit") issue = "NOT_INCOMING";
    else if (currency !== "VND") issue = "CURRENCY_MISMATCH";
    else if (!reference || !referencePattern.test(reference)) issue = "MISSING_PAYMENT_CODE";
    const booking = !issue && reference ? await tx.booking.findUnique({ where: { paymentCode: reference } }) : null;
    if (!issue) {
      if (booking) {
        const result = await settleBooking(tx, booking, {
          provider: sandboxProvider, reference: transaction, amount, at: new Date(occurredAt),
          environment: "TEST", paymentCode: reference ?? undefined,
        }, now);
        issue = result.issue ?? "";
      } else {
        issue = "UNKNOWN_PAYMENT_CODE";
      }
    }
    const status = issue ? "PENDING" : "APPLIED";
    await tx.paymentEvent.create({ data: {
      provider: sandboxProvider, transaction, fingerprint, amount, bookingId: booking?.id,
      status, reason: issue || "MATCHED",
    } });
    return status;
  });
}
