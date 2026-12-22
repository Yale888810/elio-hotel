import { localMockEnabled } from "@/lib/env";
import { Problem } from "@/lib/problem";
import { failure, response } from "@/lib/http";
import { verifyOrigin } from "@/lib/security";
import { bookingSummary } from "@/modules/booking/holds";
import { currentGuestBooking } from "@/modules/customer/booking";
import { bookingIdInput } from "@/modules/booking/input";
import { simulatePayment } from "@/modules/payments/mock";

export async function POST(request: Request, { params }: { params: Promise<{ id: string }> }) {
  try {
    if (!localMockEnabled()) throw new Problem("NOT_FOUND", 404);
    verifyOrigin(request);
    const id = bookingIdInput.parse((await params).id);
    const booking = await currentGuestBooking(id);
    return response(bookingSummary(await simulatePayment(booking)));
  } catch (error) {
    return failure(error);
  }
}
