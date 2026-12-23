import { localMockEnabled } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { failure, response } from "@/lib/http";
import { verifyOrigin } from "@/lib/security";
import { bookingSummary } from "@/modules/booking/holds";
import { currentGuestBooking } from "@/modules/customer/booking";
import { bookingIdInput } from "@/modules/booking/input";
import { simulatePayment } from "@/modules/payments/mock";
import { beginPancakeCheckout, pancakeMode } from "@/modules/payments/pancake-checkout";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    const pancake = pancakeMode();
    if (!pancake && !localMockEnabled()) throw new Problem("NOT_FOUND", 404);
    verifyOrigin(request);
    const id = bookingIdInput.parse((await params).id);
    const booking = await currentGuestBooking(id);
    if (pancake) {
      const paymentLink = await beginPancakeCheckout(booking, booking.room.roomType.name);
      return response({ paymentLink });
    }
    return response(bookingSummary(await simulatePayment(booking)));
  } catch (error) {
    return failure(error);
  }
}
