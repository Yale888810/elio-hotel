import { failure, jsonBody, response } from "@/lib/http";
import { privateCookie, verifyOrigin } from "@/lib/security";
import { bookingSummary, guestCookie, guestToken, GUEST_SESSION_SECONDS, holdRoom } from "@/modules/booking/holds";
import { holdInput, keyInput } from "@/modules/booking/input";

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const key = keyInput.parse(request.headers.get("idempotency-key"));
    const input = holdInput.parse(await jsonBody(request));
    const { booking, created } = await holdRoom(input, key);
    const result = response(bookingSummary(booking), created ? 201 : 200);
    result.cookies.set(guestCookie(booking.id), guestToken(booking.id, key), privateCookie(GUEST_SESSION_SECONDS));
    return result;
  } catch (error) {
    return failure(error);
  }
}
