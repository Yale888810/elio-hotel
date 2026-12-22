import { bookingOption, HOTEL_ZONE, type StayConfig, type StayRequest } from "@/modules/catalog/settings";
import { Problem } from "@/lib/problem";

export const MINUTE = 60_000;
export const DAY = 1_440 * MINUTE;
const localOffset = 420 * MINUTE;
export const BOOKING_HORIZON = 30 * DAY;
export const HOLD_DURATION = 10 * MINUTE;

export function localParts(instant: Date) {
  const local = new Date(instant.valueOf() + localOffset).toISOString();
  return { date: local.slice(0, 10), time: local.slice(11, 16) };
}

export function timeSlots(config: StayConfig) {
  const fixed = bookingOption(config.code);
  if (fixed) return [fixed.time];
  const slots: string[] = [];
  for (let minute = config.firstStartMinute; minute <= config.lastStartMinute; minute += config.stepMinutes) {
    slots.push(String(Math.floor(minute / 60)).padStart(2, "0") + ":" + String(minute % 60).padStart(2, "0"));
  }
  return slots;
}

export function localStart(date: string, time: string) {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || !/^(?:[01]\d|2[0-3]):[0-5]\d$/.test(time)) {
    throw new Problem("INVALID_START", 422);
  }
  const start = new Date(date + "T" + time + ":00+07:00");
  if (Number.isNaN(start.valueOf()) || localParts(start).date !== date) throw new Problem("INVALID_START", 422);
  return start;
}

export function stayWindow(
  request: StayRequest, config: StayConfig, bufferMinutes: number, now: Date, horizon = BOOKING_HORIZON,
) {
  const startAt = localStart(request.date, request.time);
  const fixed = bookingOption(request.package);
  if (!fixed || config.code !== fixed.code || startAt <= now || +startAt > +now + Math.min(horizon, BOOKING_HORIZON) || request.time !== fixed.time) {
    throw new Problem("INVALID_START", 422);
  }
  const endAt = new Date(startAt.valueOf() + fixed.durationMinutes * MINUTE);
  return { startAt, endAt, blockedTo: new Date(endAt.valueOf() + bufferMinutes * MINUTE) };
}

export function holdDeadline(now: Date, startAt: Date) {
  return new Date(Math.min(now.valueOf() + HOLD_DURATION, startAt.valueOf()));
}

export function timeLabel(value: Date | string, locale: string) {
  return new Intl.DateTimeFormat(locale === "vi" ? "vi-VN" : "en-GB", {
    timeZone: HOTEL_ZONE, day: "2-digit", month: "2-digit", year: "numeric", hour: "2-digit", minute: "2-digit", hourCycle: "h23",
  }).format(new Date(value));
}
