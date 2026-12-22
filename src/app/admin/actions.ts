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
  if (!input.success || !(await signIn(input.data.username, input.data.password, input.data.code))) redirect("/admin?login=failed");
  redirect("/admin");
}

export async function logout() {
  await signOut();
  redirect("/admin");
}
