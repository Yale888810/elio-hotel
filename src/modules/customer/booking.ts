import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { guestBooking, guestCookie } from "@/modules/booking/holds";
import { getCustomer } from "./session";

export async function currentGuestBooking(id: string) {
  const [jar, customer] = await Promise.all([cookies(), getCustomer()]);
  return guestBooking(id, jar.get(guestCookie(id))?.value, customer?.id);
}

export async function attachBooking(id: string, token: string | undefined, customerId: string) {
  const booking = await guestBooking(id, token);
  const result = await db().booking.updateMany({
    where: { id, customerId: null, guestTokenHash: booking.guestTokenHash },
    data: { customerId, guestSessionEnd: new Date(), version: { increment: 1 } },
  });
  if (!result.count) throw new Problem("NOT_FOUND", 404);
}
