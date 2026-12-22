import { cookies } from "next/headers";
import { z } from "zod";
import { db } from "@/lib/db";
import { localMockEnabled } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { failure, jsonBody, response } from "@/lib/http";
import { verifyOrigin } from "@/lib/security";
import { bookingSummary, guestBooking, guestCookie } from "@/modules/booking/holds";
import { cancelExtension, extensionQuote, holdExtension, settleExtension } from "@/modules/booking/extensions";
import { PACKAGES } from "@/modules/catalog/settings";
import { requestCancellation } from "@/modules/operations/orders";
import { ensureSettlement } from "@/modules/payments/settlement";
import { paymentInstructions } from "@/modules/payments/sepay";

const input = z.discriminatedUnion("action", [
  z.object({ action: z.literal("cancel"), version: z.number().int(), reason: z.string().trim().min(2).max(250) }),
  z.object({ action: z.literal("quote-extension"), package: z.enum(PACKAGES) }),
  z.object({ action: z.literal("hold-extension"), package: z.enum(PACKAGES), amount: z.number().int().positive(), version: z.number().int() }),
  z.object({ action: z.literal("cancel-extension"), id: z.uuid() }),
  z.object({ action: z.literal("mock-extension"), id: z.uuid() }),
]);

export async function POST(request: Request, ctx: { params: Promise<{ id: string }> }) {
  try {
    verifyOrigin(request);
    const id = z.uuid().parse((await ctx.params).id);
    const booking = await guestBooking(id, (await cookies()).get(guestCookie(id))?.value);
    const body = input.parse(await jsonBody(request));
    if (body.action === "cancel") {
      await requestCancellation(booking, body.version, body.reason);
      return response({ accepted: true });
    }
    if (body.action === "cancel-extension") {
      await cancelExtension(booking, body.id);
      return response({ accepted: true });
    }
    if (body.action === "mock-extension") {
      if (!localMockEnabled()) throw new Problem("NOT_FOUND", 404);
      const extension = await db().stayExtension.findFirst({ where: { bookingId: id, id: body.id } });
      if (!extension) throw new Problem("NOT_FOUND", 404);
      const now = new Date();
      const updated = await db().$transaction((tx) => settleExtension(tx, extension, {
        provider: "mock", reference: extension.id, amount: extension.amount, at: now,
      }, now));
      return response(bookingSummary(ensureSettlement(updated)));
    }
    if (body.action === "quote-extension") {
      if (booking.status !== "PAID" || booking.stayStatus === "CHECKED_OUT" || booking.endAt <= new Date()) throw new Problem("INVALID_STATE", 409);
      return response(await extensionQuote(db(), booking, body.package));
    }
    const item = await holdExtension(booking, body.package, body.amount, body.version);
    return response({
      id: item.id, expiresAt: item.expiresAt.toISOString(), amount: item.amount, endAt: item.newEnd.toISOString(),
      payment: paymentInstructions(item.paymentCode, item.amount),
    });
  } catch (error) {
    return failure(error);
  }
}
