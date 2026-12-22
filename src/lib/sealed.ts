import { createCipheriv, createDecipheriv, createHmac, randomBytes } from "node:crypto";
import { appSecret } from "./env";

function key(scope: string) {
  return createHmac("sha256", appSecret()).update("elio-sealing-v1:" + scope).digest();
}

export function seal(scope: string, value: string) {
  const iv = randomBytes(12);
  const cipher = createCipheriv("aes-256-gcm", key(scope), iv);
  const ciphertext = Buffer.concat([cipher.update(value, "utf8"), cipher.final()]);
  return Buffer.concat([iv, cipher.getAuthTag(), ciphertext]).toString("base64url");
}

export function unseal(scope: string, value: string) {
  const payload = Buffer.from(value, "base64url");
  if (payload.length < 29) throw new Error("Invalid protected value");
  const cipher = createDecipheriv("aes-256-gcm", key(scope), payload.subarray(0, 12));
  cipher.setAuthTag(payload.subarray(12, 28));
  return Buffer.concat([cipher.update(payload.subarray(28)), cipher.final()]).toString("utf8");
}
