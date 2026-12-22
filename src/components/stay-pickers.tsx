"use client";

import { useRef, useState, type KeyboardEvent } from "react";
import { CalendarDays, ChevronLeft, ChevronRight, Clock3 } from "lucide-react";
import { DAY } from "@/modules/booking/time";
import { message, type Locale } from "@/lib/locale";
import { PickerDialog } from "./picker-dialog";

const toDate = (value: string) => new Date(value + "T00:00:00Z");
const iso = (date: Date) => date.toISOString().slice(0, 10);
const displayDate = (value: string) => value.split("-").reverse().join("/");

function monthStart(value: string, delta = 0) {
  const date = toDate(value);
  return new Date(Date.UTC(date.getUTCFullYear(), date.getUTCMonth() + delta, 1));
}

export function StayDatePicker({ locale, date, min, max, onChange }: {
  locale: Locale; date: string; min: string; max: string; onChange: (value: string) => void;
}) {
  const initial = date && date >= min && date <= max ? date : min;
  const [cursor, setCursor] = useState(initial);
  const grid = useRef<HTMLDivElement>(null);
  const month = monthStart(cursor);
  const firstCell = +month - ((month.getUTCDay() + 6) % 7) * DAY;
  const cellDates = Array.from({ length: 42 }, (_, index) => new Date(firstCell + index * DAY));
  const t = (vi: string, en: string) => message(locale, vi, en);
  const language = locale === "vi" ? "vi-VN" : "en-GB";
  const monthLabel = new Intl.DateTimeFormat(language, { month: "long", year: "numeric", timeZone: "UTC" }).format(month);
  const labelDate = new Intl.DateTimeFormat(language, { dateStyle: "full", timeZone: "UTC" });
  const weekdays = locale === "vi" ? ["T2", "T3", "T4", "T5", "T6", "T7", "CN"] : ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];

  function move(next: string, focus: boolean) {
    const value = next < min ? min : next > max ? max : next;
    setCursor(value);
    if (focus) requestAnimationFrame(() => grid.current?.querySelector<HTMLElement>("[data-day='" + value + "']")?.focus());
  }

  function moveMonth(delta: number, focus: boolean) {
    const first = monthStart(cursor, delta);
    const day = toDate(cursor).getUTCDate();
    const last = new Date(+monthStart(iso(first), 1) - DAY).getUTCDate();
    move(iso(new Date(+first + (Math.min(day, last) - 1) * DAY)), focus);
  }

  function moveByKey(event: KeyboardEvent<HTMLButtonElement>, value: string) {
    const current = toDate(value);
    const offset: Record<string, number> = {
      ArrowLeft: -1, ArrowRight: 1, ArrowUp: -7, ArrowDown: 7,
      Home: -((current.getUTCDay() + 6) % 7), End: 6 - ((current.getUTCDay() + 6) % 7),
    };
    if (event.key === "PageUp" || event.key === "PageDown") {
      event.preventDefault();
      moveMonth((event.key === "PageUp" ? -1 : 1) * (event.shiftKey ? 12 : 1), true);
    } else if (Object.hasOwn(offset, event.key)) {
      event.preventDefault();
      move(iso(new Date(+current + offset[event.key] * DAY)), true);
    }
  }

  return <PickerDialog locale={locale} label={t("Ngày nhận phòng", "Arrival date")} value={date ? displayDate(date) : "DD/MM/YYYY"}
    icon={<CalendarDays size={17} aria-hidden />} onOpen={() => setCursor(initial)} wide>
    <>
      <div className="picker-month">
        <button type="button" className="picker-icon" disabled={iso(month) <= iso(monthStart(min))}
          aria-label={t("Tháng trước", "Previous month")} onClick={() => moveMonth(-1, false)}><ChevronLeft size={18} aria-hidden /></button>
        <span aria-live="polite">{monthLabel}</span>
        <button type="button" className="picker-icon" disabled={iso(month) >= iso(monthStart(max))}
          aria-label={t("Tháng sau", "Next month")} onClick={() => moveMonth(1, false)}><ChevronRight size={18} aria-hidden /></button>
      </div>
      <div className="picker-calendar" ref={grid} role="group" aria-label={monthLabel}>
        {weekdays.map((day) => <span key={day} className="picker-weekday" aria-hidden>{day}</span>)}
        {cellDates.map((day) => {
          const value = iso(day);
          return day.getUTCMonth() !== month.getUTCMonth() ? <span key={value} aria-hidden /> :
            <button type="button" key={value} data-day={value} data-picker-choice aria-label={labelDate.format(day)} aria-pressed={value === date}
              disabled={value < min || value > max} tabIndex={value === cursor ? 0 : -1} data-picker-focus={value === cursor ? "" : undefined}
              onKeyDown={(event) => moveByKey(event, value)}
              onClick={() => onChange(value)}>{day.getUTCDate()}</button>;
        })}
      </div>
    </>
  </PickerDialog>;
}

export function StayTimePicker({ locale, time, slots, onChange }: {
  locale: Locale; time: string; slots: string[]; onChange: (value: string) => void;
}) {
  const t = (vi: string, en: string) => message(locale, vi, en);
  const buttons = useRef<HTMLDivElement>(null);
  const first = Math.max(0, slots.indexOf(time));
  const [cursor, setCursor] = useState(first);

  function move(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const offset: Record<string, number> = { ArrowLeft: -1, ArrowRight: 1, ArrowUp: -4, ArrowDown: 4 };
    if (!Object.hasOwn(offset, event.key) && event.key !== "Home" && event.key !== "End") return;
    event.preventDefault();
    const next = event.key === "Home" ? 0 : event.key === "End" ? slots.length - 1 :
      Math.max(0, Math.min(slots.length - 1, index + offset[event.key]));
    setCursor(next);
    buttons.current?.querySelectorAll<HTMLButtonElement>("button")[next]?.focus();
  }

  return <PickerDialog locale={locale} label={t("Giờ nhận phòng", "Arrival time")} value={time || t("Chọn ngày khác", "Choose another date")}
    icon={<Clock3 size={17} aria-hidden />} onOpen={() => setCursor(first)}>
    {slots.length ? <div className="picker-times" ref={buttons} role="group" aria-label={t("Các giờ còn mở", "Arrival times")}>
      {slots.map((slot, index) => <button type="button" key={slot} data-picker-choice tabIndex={index === cursor ? 0 : -1}
        aria-pressed={slot === time} data-picker-focus={index === cursor ? "" : undefined}
        onKeyDown={(event) => move(event, index)} onClick={() => onChange(slot)}>{slot}</button>)}
    </div> : <p className="notice">{t("Hãy chọn ngày khác để xem các giờ còn mở.", "Choose another date to see arrival times.")}</p>}
  </PickerDialog>;
}
