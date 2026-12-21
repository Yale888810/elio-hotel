import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import { appSecret, publicUrl } from "./env";
import { Problem } from "./problem";

export function sha256(value: string) {
  return createHash("sha256").update(value).digest("hex");
}

export function hmac(value: string) {
  return createHmac("sha256", appSecret()).update(value).digest("base64url");
}

export function equalsSecret(actual: string, expected: string) {
  const left = Buffer.from(actual);
  const right = Buffer.from(expected);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function verifyOrigin(request: Request) {
  if (request.headers.get("origin") !== publicUrl().origin) {
    throw new Problem("FORBIDDEN", 403);
  }
}

export const privateHeaders = { "Cache-Control": "private, no-store" };

export function privateCookie(maxAge: number) {
  return { httpOnly: true, secure: publicUrl().protocol === "https:", sameSite: "lax" as const, path: "/", maxAge };
}
