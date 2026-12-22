import { z } from "zod";
import { failure, jsonBody, rawBody, response } from "@/lib/http";
import { Problem } from "@/lib/problem";
import { verifyOrigin } from "@/lib/security";
import { enforceLimit } from "@/lib/traffic";
import { requireRole } from "@/modules/operations/orders";
import { getStaff } from "@/modules/staff/session";
import { makeCover, storeRoomImage } from "@/modules/catalog/photos";

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const actor = await getStaff();
    if (!actor) throw new Problem("FORBIDDEN", 401);
    requireRole(actor, ["OWNER", "MANAGER"]);
    await enforceLimit("photo:" + actor.id, 15, 60_000);
    const contentType = request.headers.get("content-type") ?? "";
    if (contentType.startsWith("application/json")) {
      const input = z.object({ id: z.uuid() }).parse(await jsonBody(request));
      await makeCover(actor, input.id);
      return response({ ok: true });
    }
    if (!contentType.startsWith("multipart/form-data")) throw new Problem("INVALID_INPUT", 415);
    const bytes = await rawBody(request, 8 * 1024 * 1024 + 32768);
    const form = await new Response(new Uint8Array(bytes), { headers: { "Content-Type": contentType } }).formData();
    const file = form.get("photo");
    if (!(file instanceof File)) throw new Problem("INVALID_INPUT", 400);
    const input = z.object({ roomId: z.string().min(1).max(64), altVi: z.string().trim().max(160), altEn: z.string().trim().max(160) })
      .parse({ roomId: form.get("roomId"), altVi: form.get("altVi"), altEn: form.get("altEn") });
    return response({ id: await storeRoomImage(actor, input.roomId, file, { ...input, cover: form.get("cover") === "on" }) }, 201);
  } catch (error) {
    return failure(error);
  }
}
