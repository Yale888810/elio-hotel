import { db } from "@/lib/db";
import { localPreview } from "@/lib/env";
import { failure, rawBody, response } from "@/lib/http";
import { Problem } from "@/lib/problem";
import { orderObservation, verifyPancake } from "@/modules/payments/pancake";

export async function POST(request: Request) {
  try {
    const shopId = process.env.PANCAKE_SHOP_ID;
    if (!localPreview() || !shopId) throw new Problem("NOT_FOUND", 404);
    verifyPancake(request.headers, process.env.PANCAKE_WEBHOOK_SECRET ?? "");
    if (request.headers.get("content-type")?.split(";")[0].trim() !== "application/json")
      throw new Problem("INVALID_INPUT", 415);
    const event = orderObservation(JSON.parse((await rawBody(request, 131072)).toString("utf8")), shopId);
    await db().auditEvent.createMany({ data: [event], skipDuplicates: true });
    return response({ observed: true, settled: false });
  } catch (error) {
    return failure(error);
  }
}
