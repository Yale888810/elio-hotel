"use client";

import { ArrowRight } from "lucide-react";
import { useSyncExternalStore } from "react";
import { message, type Locale } from "@/lib/locale";
import { BOOKING_SLOTS, bookingSlot, type StayConfig, type StayRequest } from "@/modules/catalog/settings";
import { localParts, BOOKING_HORIZON } from "@/modules/booking/time";
import { availableTimes } from "@/modules/booking/stay-selection";
import { StayDatePicker } from "./stay-pickers";

const staticSubscription = () => () => undefined;

export function StayForm({ locale, configs, stay, action, roomId, now, change, submit, label }: {
  locale: Locale; configs: StayConfig[]; stay: StayRequest; action: string; roomId?: string;
  now: Date; change: (stay: StayRequest, delay?: number) => void; submit?: () => void; label?: string;
}) {
  const enhanced = useSyncExternalStore(staticSubscription, () => true, () => false);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const min = localParts(now).date;
  const max = localParts(new Date(+now + BOOKING_HORIZON)).date;
  const slots = BOOKING_SLOTS.filter(({ code }) => configs.some((cfg) => cfg.code === code));
  const allowed = (date: string, code: string) => availableTimes(date, configs.find((cfg) => cfg.code === code), now).length > 0;

  function changeDate(date: string) {
    const selected = bookingSlot(stay.package);
    const next = selected && allowed(date, selected.code) ? selected : slots.find((slot) => allowed(date, slot.code));
    change({ date, package: next?.code ?? stay.package, time: next?.time ?? "" }, 100);
  }

  return <form className="stay-form fixed-stay-form" data-stay-search data-enhanced={enhanced} action={action}
    aria-label={t("Tìm phòng trống", "Find a room")} onSubmit={submit ? (event) => { event.preventDefault(); submit(); } : undefined}>
    {roomId && <input type="hidden" name="roomId" value={roomId} />}
    {enhanced ? <>
      <input type="hidden" name="date" value={stay.date} />
      <input type="hidden" name="time" value={stay.time} />
      <StayDatePicker date={stay.date} min={min} max={max} locale={locale} onChange={changeDate} />
    </> : <label>
      <span>{t("Ngày nhận phòng", "Arrival date")}</span>
      <input name="date" type="date" min={min} max={max} defaultValue={stay.date} required />
    </label>}
    <fieldset className="stay-packages fixed-slots">
      <legend>{t("Khung giờ", "Time slot")}</legend>
      <div>{slots.map((slot) => <label key={slot.code} className="stay-package">
        <input type="radio" name="package" checked={stay.package === slot.code && (!enhanced || Boolean(stay.time))}
          disabled={enhanced && !allowed(stay.date, slot.code)} value={slot.code}
          onChange={() => change({ date: stay.date, time: slot.time, package: slot.code })} />
        <span><strong>{slot.time}–{slot.end}</strong><small>{slot.code === "OVERNIGHT" ? t("Hôm sau", "Next day") : t(slot.vi, slot.en)}</small></span>
      </label>)}</div>
    </fieldset>
    <button className="button stay-submit" type="submit" disabled={!slots.length || enhanced && !stay.time}>
      {label ?? t("Xem phòng trống", "Find availability")}<ArrowRight size={17} aria-hidden />
    </button>
  </form>;
}
