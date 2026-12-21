import type { StayConfig, StayRequest } from "@/modules/catalog/settings";
import { BOOKING_HORIZON, DAY, localParts, timeSlots } from "./time";

export function availableTimes(date: string, config: StayConfig | undefined, now: Date) {
  if (!config) return [];
  const today = localParts(now);
  if (date < today.date || date > localParts(new Date(+now + BOOKING_HORIZON)).date) return [];
  return timeSlots(config).filter((slot) => date !== today.date || slot > today.time);
}

export function defaultStay(configs: StayConfig[], now = new Date()): StayRequest {
  const preferred = configs.find((config) => config.code === "SHORT") ?? configs[0];
  const today = localParts(now).date;
  const time = availableTimes(today, preferred, now)[0];
  return {
    date: time ? today : localParts(new Date(+now + DAY)).date,
    time: time ?? (preferred ? timeSlots(preferred)[0] : "09:00"),
    package: preferred?.code ?? "SHORT",
  };
}

export function stayQuery(stay: StayRequest) {
  return new URLSearchParams({ date: stay.date, time: stay.time, package: stay.package }).toString();
}

export function urlStay(params: URLSearchParams, fallback: StayRequest): StayRequest {
  const date = params.get("date");
  const time = params.get("time");
  const code = params.get("package");
  return date && time && (code === "SHORT" || code === "FULL") ? { date, time, package: code } : fallback;
}
