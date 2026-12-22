import { failure, rawBody, response } from "@/lib/http";
import { Problem } from "@/lib/problem";
import { parseSePay, reconcileSePay, sePayConfig, verifySePay } from "@/modules/payments/sepay";

export async function POST(request: Request) {
  try {
    const config = sePayConfig();
    if (!config) throw new Problem("NOT_FOUND", 404);
    if (!request.headers.get("content-type")?.startsWith("application/json")) throw new Problem("INVALID_INPUT", 415);
    const bytes = await rawBody(request, 16_384);
    const now = new Date();
    verifySePay(config, request.headers, bytes, now);
    await reconcileSePay(config, parseSePay(bytes), now);
    return response({ success: true });
  } catch (error) {
    return failure(error);
  }
}
