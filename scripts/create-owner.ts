import { db } from "@/lib/db";
import { hashPassword } from "@/modules/staff/password";

async function main() {
  const username = process.argv[2]?.trim().toLowerCase() ?? "";
  const password = process.env.ELIO_OWNER_PASSWORD ?? "";
  if (!/^[a-z0-9._-]{3,48}$/.test(username) || password.length < 14 || password.length > 128) {
    throw new Error("Supply a username and ELIO_OWNER_PASSWORD containing 14–128 characters.");
  }
  const existing = await db().staff.findUnique({ where: { username }, select: { id: true } });
  if (existing) throw new Error("This username already exists.");
  await db().staff.create({ data: { username, passwordHash: await hashPassword(password), role: "OWNER" } });
  console.log("Owner created: " + username);
}

main().catch((error: unknown) => {
  console.error(error instanceof Error ? error.message : "Owner creation failed");
  process.exitCode = 1;
}).finally(() => db().$disconnect());
