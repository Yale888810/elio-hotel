import { bookingOption, type StayConfig, type StayRequest } from "@/modules/catalog/settings";
import { BOOKING_HORIZON, DAY, localParts, timeSlots } from "./time";

export function availableTimes(date: string, config: StayConfig | undefined, now: Date) {
  if (!config) return [];
  const today = localParts(now);
  if (date < today.date || date > localParts(new Date(+now + BOOKING_HORIZON)).date) return [];
  return timeSlots(config).filter((slot) => {
    const instant = Date.parse(date + "T" + slot + ":00+07:00");
    return instant > +now && instant <= +now + BOOKING_HORIZON;
  });
}

export function defaultStay(configs: StayConfig[], now = new Date()): StayRequest {
  const today = localParts(now).date;
  for (const config of configs) {
    const next = availableTimes(today, config, now)[0];
    if (next) return { date: today, time: next, package: config.code };
  }
  const preferred = configs[0];
  return {
    date: localParts(new Date(+now + DAY)).date,
    time: preferred ? timeSlots(preferred)[0] : "14:00",
    package: preferred?.code ?? "AFTERNOON",
  };
}

export function stayQuery(stay: StayRequest) {
  return new URLSearchParams({ date: stay.date, time: stay.time, package: stay.package }).toString();
}

export function urlStay(params: URLSearchParams, fallback: StayRequest): StayRequest {
  const date = params.get("date");
  const time = params.get("time");
  const code = params.get("package");
  const slot = code ? bookingOption(code) : undefined;
  return date && slot && (!time || time === slot.time) ? { date, time: slot.time, package: slot.code } : fallback;
}
