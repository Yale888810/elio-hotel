"use server";

import { cookies } from "next/headers";
import { redirect } from "next/navigation";
import { z } from "zod";
import { db } from "@/lib/db";
import { privateCookie } from "@/lib/security";
import { bookingIdInput, guestPhone } from "@/modules/booking/input";
import { guestCookie } from "@/modules/booking/holds";
import { attachBooking } from "@/modules/customer/booking";
import { getCustomer, signOutCustomer } from "@/modules/customer/session";

function accountPath(form: FormData) {
  return (form.get("lang") === "en" ? "/en" : "/vi") + "/account";
}

export async function updateProfile(form: FormData) {
  const next = accountPath(form);
  const customer = await getCustomer();
  if (!customer) redirect(next);
  const data = z.object({ name: z.string().trim().min(2).max(100),
    phone: z.union([z.literal("").transform(() => null), guestPhone]) }).safeParse({
    name: form.get("name"), phone: String(form.get("phone") ?? "").trim(),
  });
  if (!data.success) redirect(next + "?profile=invalid");
  await db().customer.update({ where: { id: customer.id }, data: data.data });
  redirect(next + "?profile=saved");
}

export async function logoutCustomer(form: FormData) {
  await signOutCustomer();
  redirect(accountPath(form));
}

export async function saveGuestBooking(form: FormData) {
  const next = accountPath(form);
  const customer = await getCustomer();
  const id = bookingIdInput.safeParse(form.get("booking"));
  if (!customer || !id.success) redirect(next);
  let saved = false;
  try {
    const jar = await cookies();
    await attachBooking(id.data, jar.get(guestCookie(id.data))?.value, customer.id);
    jar.set(guestCookie(id.data), "", privateCookie(0));
    saved = true;
  } catch {
    // A different account, an expired guest session, or another claim may have won.
  }
  redirect(next + "?booking=" + (saved ? "saved" : "unavailable"));
}
