import { cookies } from "next/headers";
import { failure, response } from "@/lib/http";
import { bookingSummary, guestBooking, guestCookie } from "@/modules/booking/holds";
import { bookingIdInput } from "@/modules/booking/input";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = bookingIdInput.parse((await params).id);
    const booking = await guestBooking(id, (await cookies()).get(guestCookie(id))?.value);
    return response({ ...bookingSummary(booking), roomName: booking.room.roomType.name, roomCode: booking.room.code });
  } catch (error) {
    return failure(error);
  }
}
