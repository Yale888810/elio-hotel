import { failure, response } from "@/lib/http";
import { Problem } from "@/lib/problem";
import { calendar, selectedDate } from "@/modules/operations/calendar";
import { getStaff } from "@/modules/staff/session";

export async function GET(request: Request) {
  try {
    const staff = await getStaff();
    if (!staff) throw new Problem("FORBIDDEN", 401);
    return response(await calendar(staff, selectedDate(new URL(request.url).searchParams.get("date") ?? undefined)));
  } catch (error) {
    return failure(error);
  }
}
