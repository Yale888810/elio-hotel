import { db } from "@/lib/db";
import { failure, jsonBody, response } from "@/lib/http";
import { verifyOrigin } from "@/lib/security";
import { getQuote } from "@/modules/booking/availability";
import { roomInput, voucherInput } from "@/modules/booking/input";

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const input = roomInput.extend({ voucher: voucherInput }).parse(await jsonBody(request));
    return response(await getQuote(db(), input.roomId, input, new Date(), input.voucher));
  } catch (error) {
    return failure(error);
  }
}
