import { z } from "zod";
import { BOOKING_SLOTS } from "@/modules/catalog/settings";
import { Problem } from "@/lib/problem";
import { availability } from "@/modules/booking/availability";
import { stayInput } from "@/modules/booking/input";
import { failure, response } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const query = Object.fromEntries(new URL(request.url).searchParams);
    if (query.view === "schedule") {
      const date = z.iso.date().parse(query.date);
      const now = new Date();
      const slots = await Promise.all(BOOKING_SLOTS.map(async ({ code, time }) => {
        try {
          const slot = await availability({ date, time, package: code }, now);
          return { code, rooms: slot.rooms.map(({ id, type, available, amount }) => ({ id, type, available, amount })) };
        } catch (error) {
          if (error instanceof Problem && error.code === "INVALID_START") return { code, rooms: null };
          throw error;
        }
      }));
      return response({ slots });
    }
    const stay = stayInput.parse(query);
    return response(await availability(stay));
  } catch (error) {
    return failure(error);
  }
}
