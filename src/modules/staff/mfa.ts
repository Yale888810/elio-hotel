import { Secret, TOTP } from "otpauth";
import { unseal } from "@/lib/sealed";

export function staffTotp(username: string, base32: string) {
  return new TOTP({ issuer: "Elio Hotel", label: username, secret: Secret.fromBase32(base32), algorithm: "SHA1", digits: 6, period: 30 });
}

export function staffMfaStep(id: string, username: string, protectedSecret: string, code: string, now = Date.now()) {
  if (!/^\d{6}$/.test(code)) return null;
  const otp = staffTotp(username, unseal("mfa:" + id, protectedSecret));
  const delta = otp.validate({ token: code, timestamp: now, window: 1 });
  return delta === null ? null : Math.floor(now / 30_000) + delta;
}
