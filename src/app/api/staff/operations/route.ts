import { z } from "zod";
import { db } from "@/lib/db";
import { localPreview } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { failure, jsonBody, response } from "@/lib/http";
import { verifyOrigin } from "@/lib/security";
import { getStaff } from "@/modules/staff/session";
import { holdInput, stayInput } from "@/modules/booking/input";
import { holdRoom } from "@/modules/booking/holds";
import { issueVerifiedRecovery } from "@/modules/booking/recovery";
import { settleExtension } from "@/modules/booking/extensions";
import { audit } from "@/modules/operations/audit";
import {
  changeBooking, changeStayStatus, closeMaintenance, createMaintenance, decideCancellation, getBooking,
  localWindow, moveCleaning, recordRefund, requestCancellation, requireRole, verifyGuest,
} from "@/modules/operations/orders";
import { ensureSettlement, settleBooking } from "@/modules/payments/settlement";

const booking = z.object({ id: z.uuid(), version: z.number().int().positive() });
const amount = z.number().int().min(0).max(100_000_000);
const note = z.string().trim().min(3).max(250);
const ref = z.string().trim().min(4).max(80);
const payload = z.discriminatedUnion("action", [
  z.object({ action: z.literal("phone-booking"), source: z.enum(["PHONE", "ZALO", "FACEBOOK"]), request: holdInput, key: z.uuidv4() }),
  z.object({ action: z.literal("maintenance"), roomId: z.string().min(1).max(64), date: z.iso.date(), from: z.string(), toDate: z.iso.date(), to: z.string(), reason: note }),
  z.object({ action: z.literal("close-maintenance"), id: z.uuid() }),
  booking.extend({ action: z.literal("change"), roomId: z.string().max(64), stay: stayInput }),
  booking.extend({ action: z.literal("verify") }),
  booking.extend({ action: z.literal("check-in") }),
  booking.extend({ action: z.literal("check-out") }),
  booking.extend({ action: z.literal("request-cancellation"), reason: note }),
  booking.extend({ action: z.literal("decide-cancellation"), approve: z.boolean(), amount, note }),
  z.object({ action: z.literal("refund"), id: z.uuid(), reference: ref }),
  booking.extend({ action: z.literal("cleaning"), status: z.enum(["CLEANING", "READY"]) }),
  z.object({ action: z.literal("recover-in-person"), id: z.uuid() }),
  booking.extend({ action: z.literal("manual-confirm"), amount, reference: ref, reason: note, extensionId: z.uuid().optional() }),
  z.object({ action: z.literal("resolve-payment-review"), id: z.uuid(), reason: note }),
]);

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const actor = await getStaff();
    if (!actor) throw new Problem("FORBIDDEN", 401);
    const input = payload.parse(await jsonBody(request));
    if (input.action === "cleaning") {
      await moveCleaning(actor, input.id, input.version, input.status);
      return response({ ok: true });
    }
    requireRole(actor, ["OWNER", "MANAGER"]);
    if (input.action === "phone-booking") {
      const { booking: item } = await holdRoom(input.request, input.key, { id: actor.id, source: input.source });
      return response({ id: item.id });
    }
    if (input.action === "maintenance") {
      await createMaintenance(actor, input.roomId, localWindow(input.date, input.from), localWindow(input.toDate, input.to), input.reason);
      return response({ ok: true });
    }
    if (input.action === "close-maintenance") {
      await closeMaintenance(actor, input.id);
      return response({ ok: true });
    }
    if (input.action === "resolve-payment-review") {
      requireRole(actor, ["OWNER"]);
      await db().$transaction(async (tx) => {
        const changed = await tx.paymentEvent.updateMany({ where: { id: input.id, status: "PENDING" },
          data: { status: "RESOLVED", decision: input.reason } });
        if (!changed.count) throw new Problem("VERSION_CONFLICT", 409);
        await audit(tx, "payment.review_resolved", input.id, actor.id);
      });
      return response({ ok: true });
    }
    const target = await getBooking(input.id);
    switch (input.action) {
      case "change": await changeBooking(actor, target, input.version, input.roomId, input.stay); break;
      case "verify": await verifyGuest(actor, target, input.version); break;
      case "check-in":
      case "check-out": await changeStayStatus(actor, target, input.version, input.action); break;
      case "request-cancellation": await requestCancellation(target, input.version, input.reason, actor); break;
      case "decide-cancellation": await decideCancellation(actor, target, input.version, input.approve, input.amount, input.note); break;
      case "refund": await recordRefund(actor, target.id, input.reference); break;
      case "recover-in-person": return response(await issueVerifiedRecovery(target.id, actor.id));
      case "manual-confirm": {
        if (!localPreview() && process.env.PAYMENT_PROVIDER !== "manual") throw new Problem("INVALID_STATE", 409);
        if (target.version !== input.version) throw new Problem("VERSION_CONFLICT", 409);
        const now = new Date();
        const receipt = { provider: "manual" as const, amount: input.amount, reference: input.reference.trim().toUpperCase(),
          at: now, actorId: actor.id, reason: input.reason, version: input.version };
        const result = await db().$transaction(async (tx) => {
          if (!input.extensionId) return settleBooking(tx, target, receipt, now);
          const extension = await tx.stayExtension.findFirst({ where: { bookingId: target.id, id: input.extensionId } });
          if (!extension) throw new Problem("NOT_FOUND", 404);
          return settleExtension(tx, extension, receipt, now);
        });
        ensureSettlement(result);
        break;
      }
    }
    return response({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
