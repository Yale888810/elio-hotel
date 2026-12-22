import { z } from "zod";
import { failure, jsonBody, response } from "@/lib/http";
import { Problem } from "@/lib/problem";
import { verifyOrigin } from "@/lib/security";
import { getStaff } from "@/modules/staff/session";
import { getBooking, localWindow, requireRole } from "@/modules/operations/orders";
import { doorCodeHistory, recordDoorCode, revokeDoorCode } from "@/modules/operations/manual-access";

const booking = z.object({ id: z.uuid(), version: z.number().int().positive() });
const time = z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}$/);
const payload = z.discriminatedUnion("action", [
  booking.extend({ action: z.literal("assign"), pin: z.string().regex(/^\d{6,10}$/), starts: time, ends: time,
    confirmed: z.literal(true), oldRemoved: z.boolean() }),
  booking.extend({ action: z.literal("revoke"), removed: z.boolean() }),
]);

async function accessStaff() {
  const actor = await getStaff();
  if (!actor) throw new Problem("FORBIDDEN", 401);
  requireRole(actor, ["OWNER", "MANAGER"]);
  return actor;
}

export async function GET(request: Request) {
  try {
    const actor = await accessStaff();
    const target = await getBooking(z.uuid().parse(new URL(request.url).searchParams.get("id")));
    return response(await doorCodeHistory(actor, target.id));
  } catch (error) { return failure(error); }
}

export async function POST(request: Request) {
  try {
    verifyOrigin(request);
    const actor = await accessStaff();
    const input = payload.parse(await jsonBody(request));
    const target = await getBooking(input.id);
    if (input.action === "revoke") await revokeDoorCode(actor, target, input.version, input.removed);
    else {
      const [startDate, startTime] = input.starts.split("T");
      const [endDate, endTime] = input.ends.split("T");
      await recordDoorCode(actor, target, {
        version: input.version, pin: input.pin, confirmed: input.confirmed, oldRemoved: input.oldRemoved,
        start: localWindow(startDate, startTime), end: localWindow(endDate, endTime),
      });
    }
    return response({ ok: true });
  } catch (error) { return failure(error); }
}
