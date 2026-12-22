import { db } from "@/lib/db";
import { response } from "@/lib/http";

export async function GET() {
  try {
    await db().$queryRaw`SELECT 1`;
    return response({ ok: true });
  } catch {
    return response({ ok: false }, 503);
  }
}
