import { z } from "zod";
import { availability, bookingSchedule } from "@/modules/booking/availability";
import { stayInput } from "@/modules/booking/input";
import { failure, response } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    if (query.view === "schedule") return response(await bookingSchedule(z.iso.date().parse(query.date)));
    const stay = stayInput.parse(query);
    return response(await availability(stay));
  } catch (error) {
    return failure(error);
  }
}
