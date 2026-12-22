"use server";

import { redirect } from "next/navigation";
import { z } from "zod";
import { signIn, signOut } from "@/modules/staff/session";

const credentials = z.object({
  username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,48}$/),
  password: z.string().min(1).max(128),
  code: z.string().trim().max(6).optional(),
});

export async function login(form: FormData) {
  const input = credentials.safeParse(Object.fromEntries(form));
  const query = new URLSearchParams();
  const date = z.iso.date().safeParse(form.get("date"));
  if (date.success) query.set("date", date.data);
  if (!input.success || !(await signIn(input.data.username, input.data.password, input.data.code))) query.set("login", "failed");
  redirect("/admin" + (query.size ? "?" + query.toString() : ""));
}

export async function logout() {
  await signOut();
  redirect("/admin");
}
