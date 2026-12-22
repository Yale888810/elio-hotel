import { z } from "zod";
import { failure, jsonBody, response } from "@/lib/http";
import { privateCookie, verifyOrigin } from "@/lib/security";
import { guestCookie, GUEST_SESSION_SECONDS } from "@/modules/booking/holds";
import { localInbox, requestRecovery, verifyRecovery } from "@/modules/booking/recovery";

const email = z.email().max(254).transform((text) => text.toLowerCase());
const payload = z.discriminatedUnion("action", [
  z.object({ action: z.literal("request"), id: z.uuid(), email }),
  z.object({ action: z.literal("inbox"), id: z.uuid(), email }),
  z.object({ action: z.literal("verify"), id: z.uuid(), code: z.string().regex(/^\d{6}$/) }),
]);

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const input = payload.parse(await jsonBody(request));
    if (input.action === "inbox") return response({ mail: await localInbox(input.id, input.email) });
    if (input.action === "request") {
      await requestRecovery(input.id, input.email);
      return response({ accepted: true });
    }
    const token = await verifyRecovery(input.id, input.code);
    const result = response({ id: input.id });
    result.cookies.set(guestCookie(input.id), token, privateCookie(GUEST_SESSION_SECONDS));
    return result;
  } catch (error) {
    return failure(error);
  }
}
