import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { db } from "@/lib/db";
import { privateCookie, sha256 } from "@/lib/security";
import { localPreview } from "@/lib/env";
import { staffMfaStep } from "./mfa";
import { checkPassword } from "./password";

const SESSION = "elio_staff";
const SESSION_AGE = 8 * 60 * 60;
const DUMMY = "a".repeat(32) + ":" + "f".repeat(128);

export async function getStaff() {
  const token = (await cookies()).get(SESSION)?.value;
  if (!token || !/^[\w-]{43}$/.test(token)) return null;
  const result = await db().staffSession.findUnique({ where: { tokenHash: sha256(token) }, include: { staff: true } });
  if (!result || result.expiresAt <= new Date() || !result.staff.enabled || (!localPreview() && !result.staff.mfaSecret)) return null;
  return { id: result.staff.id, username: result.staff.username, role: result.staff.role };
}

async function allowAttempt(username: string) {
  const now = new Date();
  const period = new Date(now.valueOf() + 15 * 60_000);
  const [{ attempts }] = await db().$queryRaw<{ attempts: number }[]>`
    INSERT INTO login_throttles (key, attempts, "resetAt") VALUES (${sha256(username)}, 1, ${period})
    ON CONFLICT (key) DO UPDATE
    SET attempts = CASE WHEN login_throttles."resetAt" <= ${now} THEN 1 ELSE login_throttles.attempts + 1 END,
        "resetAt" = CASE WHEN login_throttles."resetAt" <= ${now} THEN ${period} ELSE login_throttles."resetAt" END
    RETURNING attempts
  `;
  return attempts <= 8;
}

export async function signIn(username: string, password: string, code = "") {
  if (!(await allowAttempt(username))) return false;
  const staff = await db().staff.findUnique({ where: { username } });
  const valid = await checkPassword(password, staff?.passwordHash ?? DUMMY);
  if (!staff?.enabled || !valid) return false;
  if (!localPreview() && !staff.mfaSecret) return false;
  const step = staff.mfaSecret ? staffMfaStep(staff.id, staff.username, staff.mfaSecret, code) : null;
  if (staff.mfaSecret && step === null) return false;
  const token = randomBytes(32).toString("base64url");
  const jar = await cookies();
  const previous = jar.get(SESSION)?.value;
  const created = await db().$transaction(async (tx) => {
    if (step !== null) {
      const changed = await tx.staff.updateMany({ where: {
        id: staff.id, enabled: true, mfaSecret: staff.mfaSecret, OR: [{ mfaStep: null }, { mfaStep: { lt: step } }],
      }, data: { mfaStep: step } });
      if (!changed.count) return false;
    }
    if (previous) await tx.staffSession.deleteMany({ where: { tokenHash: sha256(previous) } });
    await tx.staffSession.create({ data: { tokenHash: sha256(token), staffId: staff.id, expiresAt: new Date(Date.now() + SESSION_AGE * 1000) } });
    return true;
  });
  if (!created) return false;
  jar.set(SESSION, token, privateCookie(SESSION_AGE));
  return true;
}

export async function signOut() {
  const jar = await cookies();
  const token = jar.get(SESSION)?.value;
  if (token) await db().staffSession.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.set(SESSION, "", privateCookie(0));
}
