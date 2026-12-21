import { availability } from "@/modules/booking/availability";
import { stayInput } from "@/modules/booking/input";
import { failure, response } from "@/lib/http";

export async function GET(request: Request) {
  try {
    const stay = stayInput.parse(Object.fromEntries(new URL(request.url).searchParams));
    return response(await availability(stay));
  } catch (error) {
    return failure(error);
  }
}
