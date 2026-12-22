import { cookies } from "next/headers";
import { failure, response } from "@/lib/http";
import { guestBooking, guestCookie } from "@/modules/booking/holds";
import { guestView } from "@/modules/booking/guest-view";
import { bookingIdInput } from "@/modules/booking/input";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = bookingIdInput.parse((await params).id);
    const booking = await guestBooking(id, (await cookies()).get(guestCookie(id))?.value);
    return response(await guestView(booking));
  } catch (error) {
    return failure(error);
  }
}
