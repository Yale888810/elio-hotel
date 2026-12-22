import { db } from "@/lib/db";
import { seal } from "@/lib/sealed";
import { staffTotp } from "@/modules/staff/mfa";
import { audit } from "@/modules/operations/audit";

async function run() {
  const username = process.argv[2]?.trim().toLowerCase();
  const value = process.env.ELIO_TOTP_SECRET?.trim().toUpperCase().replace(/=+$/, "");
  if (!username || !value || !/^[A-Z2-7]{32,64}$/.test(value)) throw new Error("Supply the staff username and a base32 secret through ELIO_TOTP_SECRET.");
  const app = db();
  const staff = await app.staff.findUniqueOrThrow({ where: { username } });
  staffTotp(username, value).generate();
  await app.$transaction(async (tx) => {
    await tx.staff.update({ where: { id: staff.id }, data: { mfaSecret: seal("mfa:" + staff.id, value), mfaStep: null } });
    await tx.staffSession.deleteMany({ where: { staffId: staff.id } });
    await audit(tx, "staff.mfa_enrolled_locally", staff.id);
  });
  console.log("MFA enrolled. Existing staff sessions were closed.");
}
run().catch(() => { console.error("MFA enrollment failed. Check the username, application settings and secret format."); process.exitCode = 1; })
  .finally(() => db().$disconnect());
