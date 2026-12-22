import { isIP } from "node:net";
import { db } from "./db";
import { sha256 } from "./security";
import { Problem } from "./problem";

export async function enforceLimit(key: string, maximum: number, milliseconds: number) {
  const now = new Date();
  const reset = new Date(+now + milliseconds);
  const [entry] = await db().$queryRaw<{ attempts: number }[]>`
    INSERT INTO login_throttles (key, attempts, "resetAt") VALUES (${sha256(key)}, 1, ${reset})
    ON CONFLICT (key) DO UPDATE
    SET attempts = CASE WHEN login_throttles."resetAt" <= ${now} THEN 1 ELSE login_throttles.attempts + 1 END,
        "resetAt" = CASE WHEN login_throttles."resetAt" <= ${now} THEN ${reset} ELSE login_throttles."resetAt" END
    RETURNING attempts
  `;
  if (entry.attempts > maximum) throw new Problem("RATE_LIMIT", 429);
}

export function sourceKey(request: Request) {
  const address = process.env.TRUST_CADDY === "true" ? request.headers.get("x-forwarded-for")?.split(",").at(-1)?.trim() : undefined;
  return address && isIP(address) ? address : "shared";
}
