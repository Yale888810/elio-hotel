"use client";

import { ArrowRight, CalendarDays, Clock3 } from "lucide-react";
import { useSyncExternalStore } from "react";
import { message, type Locale } from "@/lib/locale";
import type { StayConfig, StayRequest } from "@/modules/catalog/settings";
import { localParts, BOOKING_HORIZON } from "@/modules/booking/time";
import { availableTimes } from "@/modules/booking/stay-selection";
import { StayDatePicker, StayTimePicker } from "./stay-pickers";

const staticSubscription = () => () => undefined;
const clientSnapshot = () => true;
const serverSnapshot = () => false;

export function durationText(minutes: number, locale: Locale) {
  return minutes % 60 === 0 ? minutes / 60 + message(locale, " giờ", " hr") : minutes + message(locale, " phút", " min");
}

export function StayForm({ locale, configs, stay, action, roomId, now, change, submit, label }: {
  locale: Locale; configs: StayConfig[]; stay: StayRequest; action: string; roomId?: string;
  now: Date; change: (stay: StayRequest, delay?: number) => void; submit?: () => void; label?: string;
}) {
  const enhanced = useSyncExternalStore(staticSubscription, clientSnapshot, serverSnapshot);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const min = localParts(now).date;
  const max = localParts(new Date(+now + BOOKING_HORIZON)).date;
  const slots = availableTimes(stay.date, configs.find((item) => item.code === stay.package), now);
  const changeWindow = (form: HTMLFormElement | null, update: Partial<StayRequest> = {}) => {
    const selected = form && new FormData(form);
    const date = update.date ?? selected?.get("date")?.toString() ?? stay.date;
    const time = update.time ?? selected?.get("time")?.toString() ?? stay.time;
    const code = update.package ?? stay.package;
    const nextSlots = availableTimes(date, configs.find((item) => item.code === code), now);
    change({ date, package: code, time: nextSlots.includes(time) ? time : nextSlots[0] ?? "" }, date !== stay.date ? 180 : 0);
  };
  return <form className="stay-form" data-stay-search data-enhanced={enhanced} action={action} aria-label={t("Tìm phòng trống", "Find a room")}
    onSubmit={submit ? (event) => { event.preventDefault(); submit(); } : undefined}>
    {roomId && <input type="hidden" name="roomId" value={roomId} />}
    {enhanced ? <>
      <input type="hidden" name="date" value={stay.date} />
      <input type="hidden" name="time" value={stay.time} />
      <StayDatePicker date={stay.date} min={min} max={max} locale={locale} onChange={(date) => changeWindow(null, { date })} />
      <StayTimePicker time={stay.time} slots={slots} locale={locale} onChange={(time) => changeWindow(null, { time })} />
    </> : <><label>
      <span><CalendarDays size={16} aria-hidden />{t("Ngày nhận phòng", "Arrival date")}</span>
      <span className="local-date"><input name="date" type="date" lang={locale === "vi" ? "vi-VN" : "en-GB"} min={min}
        max={max} value={stay.date}
        onChange={(event) => changeWindow(event.currentTarget.form, { date: event.currentTarget.value })} required />
        <span className="date-value" aria-hidden>{stay.date ? stay.date.split("-").reverse().join("/") : "DD/MM/YYYY"}</span></span>
    </label>
    <label>
      <span><Clock3 size={16} aria-hidden />{t("Giờ nhận phòng", "Arrival time")}</span>
      <select name="time" value={stay.time} onChange={(event) => changeWindow(event.currentTarget.form, { time: event.currentTarget.value })} required>
        {!slots.includes(stay.time) && <option value={stay.time}>{stay.time || t("Chọn ngày khác", "Choose another date")}</option>}
        {slots.map((time) => <option key={time}>{time}</option>)}
      </select>
    </label></>}
    <fieldset className="stay-packages">
      <legend>{t("Thời lượng", "Stay length")}</legend>
      <div>{configs.map((config) => <label key={config.code} className="stay-package">
        <input type="radio" name="package" checked={stay.package === config.code} value={config.code}
          onChange={(event) => changeWindow(event.currentTarget.form, { package: config.code })} />
        <span>{durationText(config.durationMinutes, locale)}</span>
      </label>)}</div>
    </fieldset>
    <button className="button stay-submit" type="submit" disabled={enhanced && !stay.time}>{label ?? t("Xem phòng trống", "Find availability")}<ArrowRight size={17} aria-hidden /></button>
  </form>;
}
