import { randomBytes } from "node:crypto";
import { cookies } from "next/headers";
import { cache } from "react";
import { db } from "@/lib/db";
import { privateCookie, sha256 } from "@/lib/security";

export const customerCookie = "elio_customer";
const sessionAge = 30 * 24 * 60 * 60;
const publicProfile = { id: true, name: true, email: true, phone: true } as const;

export const getCustomer = cache(async () => {
  const token = (await cookies()).get(customerCookie)?.value;
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) return null;
  const session = await db().customerSession.findUnique({
    where: { tokenHash: sha256(token) }, select: { expiresAt: true, customer: { select: publicProfile } },
  });
  return session && session.expiresAt > new Date() ? session.customer : null;
});

export async function signInCustomer(identity: { sub: string; email: string; name: string }) {
  const token = randomBytes(32).toString("base64url");
  const jar = await cookies();
  const previous = jar.get(customerCookie)?.value;
  await db().$transaction(async (tx) => {
    const customer = await tx.customer.upsert({
      where: { googleSub: identity.sub },
      update: { email: identity.email },
      create: { googleSub: identity.sub, email: identity.email, name: identity.name },
      select: { id: true },
    });
    if (previous) await tx.customerSession.deleteMany({ where: { tokenHash: sha256(previous) } });
    await tx.customerSession.create({ data: {
      tokenHash: sha256(token), customerId: customer.id, expiresAt: new Date(Date.now() + sessionAge * 1000),
    } });
  });
  jar.set(customerCookie, token, privateCookie(sessionAge));
}

export async function signOutCustomer() {
  const jar = await cookies();
  const token = jar.get(customerCookie)?.value;
  if (token) await db().customerSession.deleteMany({ where: { tokenHash: sha256(token) } });
  jar.set(customerCookie, "", privateCookie(0));
}
