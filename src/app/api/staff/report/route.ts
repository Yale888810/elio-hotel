import { failure, response } from "@/lib/http";
import { Problem } from "@/lib/problem";
import { getStaff } from "@/modules/staff/session";
import { selectedDate } from "@/modules/operations/calendar";
import { report } from "@/modules/operations/report";

export async function GET(request: Request) {
  try {
    const actor = await getStaff();
    if (!actor) throw new Problem("FORBIDDEN", 401);
    const query = new URL(request.url).searchParams;
    const requested = query.get("period");
    const period = requested === "month" || requested === "year" ? requested : "day";
    return response(await report(actor, selectedDate(query.get("date") ?? undefined), period));
  } catch (error) {
    return failure(error);
  }
}
