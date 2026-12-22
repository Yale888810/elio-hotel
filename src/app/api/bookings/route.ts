import { failure, jsonBody, response } from "@/lib/http";
import { privateCookie, verifyOrigin } from "@/lib/security";
import { bookingSummary, guestCookie, guestToken, GUEST_SESSION_SECONDS, holdRoom } from "@/modules/booking/holds";
import { enforceLimit, sourceKey } from "@/lib/traffic";
import { localPreview } from "@/lib/env";
import { holdInput, keyInput } from "@/modules/booking/input";
import { getCustomer } from "@/modules/customer/session";

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    if (!localPreview()) await enforceLimit("booking-origin:" + sourceKey(request), 40, 60_000);
    const key = keyInput.parse(request.headers.get("idempotency-key"));
    const input = holdInput.parse(await jsonBody(request));
    const customer = await getCustomer();
    const { booking, created } = await holdRoom(input, key, undefined, customer?.id);
    const result = response(bookingSummary(booking), created ? 201 : 200);
    if (!customer) result.cookies.set(guestCookie(booking.id), guestToken(booking.id, key), privateCookie(GUEST_SESSION_SECONDS));
    return result;
  } catch (error) {
    return failure(error);
  }
}
