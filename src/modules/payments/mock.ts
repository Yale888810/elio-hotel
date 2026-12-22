import { db } from "@/lib/db";
import { localMockEnabled } from "@/lib/env";
import { Problem } from "@/lib/problem";
import type { Booking } from "@/generated/prisma/client";
import { ensureSettlement, settleBooking } from "./settlement";

export async function simulatePayment(booking: Booking) {
  if (!localMockEnabled()) throw new Problem("NOT_FOUND", 404);
  const now = new Date();
  const result = await db().$transaction((tx) => settleBooking(tx, booking, {
    provider: "mock", amount: booking.amount, reference: booking.id, at: now,
  }, now));
  return ensureSettlement(result);
}
