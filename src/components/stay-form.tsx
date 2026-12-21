import { ArrowRight, CalendarDays, Clock3, Hourglass } from "lucide-react";
import { message, type Locale } from "@/lib/locale";
import type { StayConfig, StayRequest } from "@/modules/catalog/settings";
import { localParts, timeSlots, BOOKING_HORIZON, DAY } from "@/modules/booking/time";

export function defaultStay(configs: StayConfig[], now = new Date()): StayRequest {
  const preferred = configs.find((config) => config.code === "SHORT") ?? configs[0];
  const current = localParts(now);
  const slots = preferred ? timeSlots(preferred) : [];
  const time = slots.find((slot) => slot > current.time);
  return {
    date: time ? current.date : localParts(new Date(now.valueOf() + DAY)).date,
    time: time ?? slots[0] ?? "09:00",
    package: preferred?.code ?? "SHORT",
  };
}

export function durationText(minutes: number, locale: Locale) {
  if (minutes % 60 === 0) return minutes / 60 + message(locale, " giờ", " hr");
  return minutes + message(locale, " phút", " min");
}

export function StayForm({ locale, configs, stay, action, roomId }: {
  locale: Locale; configs: StayConfig[]; stay: StayRequest; action: string; roomId?: string;
}) {
  const now = new Date();
  const slots = Array.from(new Set(configs.flatMap(timeSlots))).sort();
  return <form className="stay-form" data-stay-search action={action} aria-label={message(locale, "Tìm phòng trống", "Find a room")}>
    {roomId && <input type="hidden" name="roomId" value={roomId} />}
    <label>
      <span><CalendarDays size={16} aria-hidden />{message(locale, "Ngày nhận phòng", "Arrival date")}</span>
      <input name="date" type="date" min={localParts(now).date} max={localParts(new Date(now.valueOf() + BOOKING_HORIZON)).date} defaultValue={stay.date} required />
    </label>
    <label>
      <span><Clock3 size={16} aria-hidden />{message(locale, "Giờ nhận phòng", "Arrival time")}</span>
      <select name="time" defaultValue={stay.time} required>{slots.map((time) => <option key={time}>{time}</option>)}</select>
    </label>
    <label>
      <span><Hourglass size={16} aria-hidden />{message(locale, "Thời lượng", "Stay length")}</span>
      <select name="package" defaultValue={stay.package} required>
        {configs.map((config) => <option key={config.code} value={config.code}>
          {config.code === "SHORT" ? message(locale, "Nửa ngày", "Half day") : message(locale, "Một ngày", "Full day")} · {durationText(config.durationMinutes, locale)}
        </option>)}
      </select>
    </label>
    <button className="button" type="submit">
      {roomId ? message(locale, "Xem báo giá", "Get a quote") : message(locale, "Xem phòng trống", "Find availability")}
      <ArrowRight size={17} aria-hidden />
    </button>
  </form>;
}
