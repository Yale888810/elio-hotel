import { z } from "zod";
import { db } from "@/lib/db";
import { Problem } from "@/lib/problem";
import { failure, jsonBody, response } from "@/lib/http";
import { verifyOrigin } from "@/lib/security";
import { getStaff } from "@/modules/staff/session";
import { hashPassword } from "@/modules/staff/password";
import { audit } from "@/modules/operations/audit";
import { requireRole } from "@/modules/operations/orders";

const account = z.discriminatedUnion("action", [
  z.object({ action: z.literal("create"), username: z.string().trim().toLowerCase().regex(/^[a-z0-9._-]{3,40}$/),
    role: z.enum(["OWNER", "MANAGER", "HOUSEKEEPING"]), password: z.string().min(14).max(128) }),
  z.object({ action: z.literal("enable"), id: z.uuid(), enabled: z.boolean() }),
]);

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const staff = await getStaff();
    if (!staff) throw new Problem("FORBIDDEN", 401);
    requireRole(staff, ["OWNER"]);
    const input = account.parse(await jsonBody(request));
    const digest = input.action === "create" ? await hashPassword(input.password) : "";
    await db().$transaction(async (tx) => {
      if (input.action === "create") {
        const member = await tx.staff.create({ data: { username: input.username, role: input.role, passwordHash: digest } });
        await audit(tx, "staff.created", member.id, staff.id, { role: member.role });
      } else {
        if (staff.id === input.id) throw new Problem("INVALID_STATE", 409);
        const member = await tx.staff.findUnique({ where: { id: input.id } });
        if (!member) throw new Problem("NOT_FOUND", 404);
        if (member.role === "OWNER") throw new Problem("FORBIDDEN", 403);
        await tx.staff.update({ where: { id: input.id }, data: { enabled: input.enabled } });
        if (!input.enabled) await tx.staffSession.deleteMany({ where: { staffId: input.id } });
        await audit(tx, "staff.enabled_changed", input.id, staff.id, { enabled: input.enabled });
      }
    });
    return response({ ok: true });
  } catch (error) {
    return failure(error);
  }
}
