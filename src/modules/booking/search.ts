import { Problem } from "@/lib/problem";
import type { Query } from "@/lib/locale";
import { bookingOption, type StayConfig } from "@/modules/catalog/settings";
import { availability } from "./availability";
import { stayInput } from "./input";
import { defaultStay } from "./stay-selection";

export type Availability = Awaited<ReturnType<typeof availability>>;

export async function searchStay(query: Query, configs: StayConfig[]) {
  const now = new Date();
  const selected = typeof query.package === "string" ? bookingOption(query.package) : undefined;
  const parsed = stayInput.safeParse({ ...query, time: query.time ?? selected?.time });
  const stay = parsed.success && bookingOption(parsed.data.package)?.time === parsed.data.time ? parsed.data : defaultStay(configs, now);
  try {
    return { stay, result: await availability(stay, now), issue: "", serverNow: now.toISOString() };
  } catch (error) {
    if (!(error instanceof Problem)) throw error;
    return { stay, result: null, issue: error.code, serverNow: now.toISOString() };
  }
}

export type InitialSearch = Awaited<ReturnType<typeof searchStay>>;
