import { z } from "zod";
import { failure } from "@/lib/http";
import { photoData } from "@/modules/catalog/photos";

export async function GET(_request: Request, context: { params: Promise<{ id: string }> }) {
  try {
    const id = z.uuid().parse((await context.params).id);
    return new Response(new Uint8Array(await photoData(id)), { headers: {
      "Content-Type": "image/webp", "X-Content-Type-Options": "nosniff", "Cache-Control": "public,max-age=3600",
    } });
  } catch (error) {
    return failure(error);
  }
}
