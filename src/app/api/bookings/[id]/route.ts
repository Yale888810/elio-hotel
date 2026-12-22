import { failure, response } from "@/lib/http";
import { currentGuestBooking } from "@/modules/customer/booking";
import { guestView } from "@/modules/booking/guest-view";
import { bookingIdInput } from "@/modules/booking/input";

export async function GET(_request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const id = bookingIdInput.parse((await params).id);
    const booking = await currentGuestBooking(id);
    return response(await guestView(booking));
  } catch (error) {
    return failure(error);
  }
}
