import { db } from "@/lib/db";
import { localMockEnabled } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { expireRoom, lockRoom } from "@/modules/booking/holds";
import type { Booking } from "@/generated/prisma/client";

export async function simulatePayment(booking: Booking) {
  if (!localMockEnabled()) throw new Problem("NOT_FOUND", 404);
  const updated = await db().$transaction(async (tx) => {
    await lockRoom(tx, booking.roomId);
    const now = new Date();
    await expireRoom(tx, booking.roomId, now);
    const current = await tx.booking.findUniqueOrThrow({ where: { id: booking.id } });
    if (current.status === "PAID") return current;
    if (current.status !== "HELD") return null;
    await tx.paymentAttempt.create({
      data: { bookingId: current.id, amount: current.amount, provider: "mock", reference: "mock-" + current.id },
    });
    await tx.occupancy.update({ where: { bookingId: current.id }, data: { kind: "BOOKING" } });
    return tx.booking.update({ where: { id: current.id }, data: { status: "PAID" } });
  });
  if (!updated) throw new Problem("HOLD_EXPIRED", 409);
  return updated;
}
