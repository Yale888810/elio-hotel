"use client";

import { useEffect, useState, type MouseEvent } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight, Check } from "lucide-react";
import { message, type Locale } from "@/lib/locale";
import type { BookingSchedule } from "@/modules/booking/availability";
import { stayQuery } from "@/modules/booking/stay-selection";
import { DAY, localParts, localStart } from "@/modules/booking/time";
import type { HomeRoom } from "@/modules/catalog/catalog";
import { BOOKING_SLOTS, bookingOption, comboDiscount, optionForSlots, THREE_SLOT_DISCOUNT_PERCENT, type SlotCode } from "@/modules/catalog/settings";
import { money } from "@/modules/pricing/pricing";
import { StayDatePicker } from "./stay-pickers";

const concept: Record<string, string> = { serein: "/images/serein.webp", lumiere: "/images/lumiere.webp" };

function useSchedule(date: string, initial: BookingSchedule) {
  const [schedule, setSchedule] = useState<BookingSchedule | null>(initial);
  const [failedDate, setFailedDate] = useState<string>();
  const [retry, setRetry] = useState(0);

  useEffect(() => {
    let active = true;
    let controller: AbortController | undefined;

    async function refresh() {
      if (document.hidden || controller) return;
      controller = new AbortController();
      try {
        const query = new URLSearchParams({ date, view: "schedule" });
        const response = await fetch("/api/availability?" + query, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("Schedule unavailable");
        const result: BookingSchedule = await response.json();
        if (active) {
          setSchedule(result);
          setFailedDate(undefined);
        }
      } catch {
        if (active) setFailedDate(date);
      } finally {
        controller = undefined;
      }
    }

    void refresh();
    const timer = window.setInterval(refresh, 10000);
    document.addEventListener("visibilitychange", refresh);
    return () => {
      active = false;
      controller?.abort();
      window.clearInterval(timer);
      document.removeEventListener("visibilitychange", refresh);
    };
  }, [date, retry]);

  const failed = failedDate === date;
  return {
    slots: !failed && schedule?.date === date ? schedule.slots : undefined,
    failed,
    retry: () => { setFailedDate(undefined); setRetry((count) => count + 1); },
  };
}

const weekdays = {
  vi: ["CN", "Thứ 2", "Thứ 3", "Thứ 4", "Thứ 5", "Thứ 6", "Thứ 7"],
  en: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"],
};

function weekday(date: string, locale: Locale) {
  return weekdays[locale][new Date(date + "T00:00:00Z").getUTCDay()];
}

function dayMonth(date: string) {
  return date.slice(8, 10) + "/" + date.slice(5, 7);
}

function putSelection(date: string, roomId?: string, code?: string) {
  const url = new URL(window.location.href);
  url.hash = "dat-phong";
  url.searchParams.set("date", date);
  url.searchParams.delete("time");
  if (roomId) url.searchParams.set("roomId", roomId);
  else url.searchParams.delete("roomId");
  if (code) url.searchParams.set("package", code);
  else url.searchParams.delete("package");
  window.history.replaceState(null, "", url);
}

export function HomeBooking({ locale, rooms, today, max, initial, initialRoom, initialSlot }: {
  locale: Locale; rooms: HomeRoom[]; today: string; max: string; initial: BookingSchedule;
  initialRoom?: string; initialSlot?: string;
}) {
  const [date, setDate] = useState(initial.date);
  const [roomId, setRoomId] = useState(initialRoom);
  const [codes, setCodes] = useState<readonly SlotCode[]>(() => bookingOption(initialSlot ?? "")?.slots ?? []);
  const { slots, failed, retry } = useSchedule(date, initial);
  const room = rooms.find((item) => item.id === roomId);
  const choice = optionForSlots(codes);
  const offers = codes.map((code) => slots?.find((item) => item.code === code)?.rooms?.find((item) => item.id === room?.id));
  const gross = codes.length && offers.every((offer) => offer?.available && offer.amount !== null)
    ? offers.reduce((sum, offer) => sum + (offer?.amount ?? 0), 0) : null;
  const quoted = choice && gross !== null ? gross - comboDiscount(choice.code, gross) : null;
  const bundleKey = room && choice && codes.length > 1 && quoted !== null ? [date, room.id, choice.code, quoted].join(":") : "";
  const [checked, setChecked] = useState<{ key: string; ok: boolean }>();
  useEffect(() => {
    if (!bundleKey) return;
    const [selectedDate, selectedRoom, selectedCode, estimated] = bundleKey.split(":");
    const selected = bookingOption(selectedCode);
    if (!selected) return;
    const time = selected.time;
    const abort = new AbortController();
    async function verify() {
      try {
        const response = await fetch("/api/quotes", {
          method: "POST", signal: abort.signal, headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ date: selectedDate, roomId: selectedRoom, package: selectedCode, time }),
        });
        const result = await response.json();
        if (!abort.signal.aborted) setChecked({ key: bundleKey, ok: response.ok && result.amount === Number(estimated) });
      } catch {
        if (!abort.signal.aborted) setChecked({ key: bundleKey, ok: false });
      }
    }
    void verify();
    const timer = window.setInterval(verify, 10000);
    return () => { abort.abort(); window.clearInterval(timer); };
  }, [bundleKey]);
  const base = "/" + locale;
  const t = (vi: string, en: string) => message(locale, vi, en);
  const start = +localStart(today, "00:00");
  const week = Math.floor((+localStart(date, "00:00") - start) / (7 * DAY));
  const days = Array.from({ length: 7 }, (_, index) => localParts(new Date(start + (week * 7 + index) * DAY)).date)
    .filter((day) => day <= max);
  const selected = room && choice && gross !== null && quoted !== null ? { room, choice, gross, amount: quoted } : undefined;
  const ready = Boolean(selected && (!bundleKey || checked?.key === bundleKey && checked.ok));
  const adjacent = Boolean(choice) || codes.length < 2;
  const hasEstimate = gross !== null && room && codes.length > 0;
  const failedQuote = bundleKey && checked?.key === bundleKey && !checked.ok;

  function selectDay(next: string) {
    if (next === date) return;
    setDate(next);
    setCodes([]);
    putSelection(next, roomId);
  }

  function chooseRoom(event: MouseEvent<HTMLAnchorElement>, next: string) {
    if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
    event.preventDefault();
    if (next !== roomId) setCodes([]);
    setRoomId(next);
    putSelection(date, next, next === roomId ? choice?.code : undefined);
    const calendar = document.getElementById("dat-phong");
    calendar?.focus({ preventScroll: true });
    calendar?.scrollIntoView({ block: "start" });
  }

  return <>
    <section className="content rooms-editorial">
      <div className="section-heading">
        <div>
          <p className="eyebrow eyebrow-line">{t("Phòng nghỉ", "The rooms")}</p>
          <h2>{t("Không gian lưu trú", "Spaces to stay")}</h2>
        </div>
      </div>
      <div className="editorial-grid">
        {rooms.map((item) => {
          const photo = item.imageId ? "/api/room-images/" + item.imageId : concept[item.type];
          const amenities = locale === "vi" ? item.amenitiesVi : item.amenitiesEn;
          return <article className="editorial-room" key={item.id}>
            {photo && <div className="editorial-photo">
              <Image src={photo} alt="" fill sizes="(max-width: 700px) 95vw, 47vw" unoptimized={Boolean(item.imageId)} />
              {!item.imageId && <span>{t("Hình minh họa", "Concept image")}</span>}
            </div>}
            <div className="editorial-desc home-room-desc">
              <div>
                <h3>{item.name}</h3>
                {amenities.length > 0 && <p className="muted">{amenities.slice(0, 3).join(" · ")}</p>}
              </div>
              <div className="home-room-actions">
                <Link className="text-link" href={base + "/rooms/" + item.slug + "?date=" + date}>{t("Chi tiết phòng", "Room details")}</Link>
                <a className="button" href="#dat-phong" aria-label={t("Đặt phòng ", "Book ") + item.name} onClick={(event) => chooseRoom(event, item.id)}>
                  {t("Đặt phòng", "Book")} <ArrowUpRight size={15} aria-hidden />
                </a>
              </div>
            </div>
          </article>;
        })}
      </div>
    </section>

    <section id="dat-phong" className="content home-booking" aria-labelledby="home-booking-title" tabIndex={-1}>
      <div className="section-heading home-booking-heading">
        <div><h2 id="home-booking-title">{t("Lịch đặt phòng", "Booking calendar")}</h2>
          <p className="muted">{t("Chọn các ca liền nhau. Giảm " + THREE_SLOT_DISCOUNT_PERCENT + "% khi đặt đủ ba ca.",
            "Choose consecutive slots. Save " + THREE_SLOT_DISCOUNT_PERCENT + "% when you book all three.")}</p></div>
        <StayDatePicker locale={locale} date={date} min={today} max={max} onChange={selectDay} />
      </div>
      <div className="booking-days" role="group" aria-label={t("Chọn ngày nhanh", "Choose a date")}>
        {days.map((day) => <button type="button" key={day} aria-pressed={day === date} onClick={() => selectDay(day)}>
          <strong>{dayMonth(day)}</strong>
          <span>{day === today ? t("Hôm nay", "Today") : weekday(day, locale)}</span>
        </button>)}
      </div>

      <div className="home-booking-grid">
        <div className="booking-room-list" aria-busy={!slots && !failed}>
          {failed && <p className="notice" role="status">{t("Chưa tải được lịch.", "The schedule could not load.")}{" "}
            <button type="button" className="text-link" onClick={retry}>{t("Thử lại", "Retry")}</button>
          </p>}
          {rooms.map((item) => <section className="booking-room" key={item.id} data-preferred={roomId === item.id}>
            <h3>{item.name}</h3>
            <div className="booking-room-slots">
              {BOOKING_SLOTS.map((option) => {
                const entry = slots?.find((row) => row.code === option.code);
                const quote = entry?.rooms?.find((row) => row.id === item.id);
                const available = Boolean(quote?.available && quote.amount !== null);
                const chosen = roomId === item.id && codes.includes(option.code);
                const price = available && quote?.amount != null ? money(quote.amount, locale) : null;
                const state = !slots ? failed ? t("Chưa có dữ liệu", "No data") : t("Đang kiểm tra", "Checking")
                  : entry?.rooms === null ? t("Đã đóng", "Closed") : t("Hết chỗ", "Unavailable");
                return <button type="button" className="booking-slot" key={option.code} aria-pressed={chosen}
                  disabled={!available && !chosen} aria-label={[item.name, option.time + "–" + option.end, price ?? state].join(" · ")}
                  onClick={() => {
                    const next = roomId === item.id
                      ? chosen ? codes.filter((code) => code !== option.code) : [...codes, option.code]
                      : [option.code];
                    setRoomId(item.id);
                    setCodes(next);
                    putSelection(date, item.id, optionForSlots(next)?.code);
                  }}>
                  <span><strong>{option.time}–{option.end}</strong>
                    {option.code === "OVERNIGHT" && <small>{t("Trả hôm sau", "Next-day checkout")}</small>}</span>
                  <span>{price ?? state}{chosen && <Check size={15} aria-hidden />}</span>
                </button>;
              })}
            </div>
          </section>)}
        </div>

        <div className="booking-summary-wrap">
          <aside className="booking-summary" aria-labelledby="booking-summary-title" data-active={Boolean(hasEstimate)}
            data-discounted={Boolean(selected && selected.amount < selected.gross)}>
            <h3 id="booking-summary-title">{t("Chi tiết đặt phòng", "Your stay")}</h3>
            <div className="booking-summary-detail" role="status" aria-atomic="true">
              {room && codes.length > 0 ? <>
                <strong>{room.name}</strong>
                <p>{weekday(date, locale) + " " + dayMonth(date)} · {codes.length === 1 && choice
                  ? choice.time + "–" + choice.end + (choice.slots.some((code) => code === "OVERNIGHT") ? " " + t("hôm sau", "next day") : "")
                  : codes.length + t(" ca đã chọn", " slots selected")}</p>
              </> : <p>{room ? t("Chọn một ca của ", "Select a slot for ") + room.name
                : t("Chọn phòng và khung giờ.", "Select a room and time slot.")}</p>}
              {hasEstimate && codes.length > 1 && !adjacent &&
                <p className="combo-note">{t("Thêm ca tối để đặt liền mạch.", "Add the evening slot for a continuous stay.")}</p>}
              {failedQuote && <p className="combo-note">{t("Chưa thể xác nhận combo. Vui lòng chọn lại ca hoặc ngày khác.",
                "This combination is unavailable. Choose another time or date.")}</p>}
              {!failedQuote && bundleKey && !ready && <p className="combo-note">{t("Đang xác nhận combo…", "Checking your combination…")}</p>}
              {codes.length > 0 && gross === null && <p className="combo-note">{t("Một ca chưa sẵn sàng. Chọn lại ca để tiếp tục.", "A selected slot is unavailable. Update your selection.")}</p>}
              <div className="booking-total">
                <span>{t("Tổng tạm tính", "Estimated total")}</span>
                <div className="booking-total-prices">
                  {selected && selected.amount < selected.gross && <del aria-label={t("Giá gốc", "Original price") + " " + money(selected.gross, locale)}>{money(selected.gross, locale)}</del>}
                  <strong>{hasEstimate ? money(selected?.amount ?? gross, locale) : "—"}</strong>
                </div>
              </div>
              {selected && selected.amount < selected.gross && <p className="booking-saving">
                <span>−{THREE_SLOT_DISCOUNT_PERCENT}%</span>
                {t("Tiết kiệm ", "You save ") + money(selected.gross - selected.amount, locale)}
              </p>}
            </div>
            {selected && ready ? <Link className="button booking-next" href={base + "/book?" + stayQuery({
              date, time: selected.choice.time, package: selected.choice.code,
            }) + "&roomId=" + encodeURIComponent(selected.room.id)}>
              {t("Tiếp tục đặt", "Continue booking")} <ArrowRight size={16} aria-hidden />
            </Link> : <button className="button booking-next" disabled>{t("Tiếp tục đặt", "Continue booking")}</button>}
          </aside>
        </div>
      </div>
    </section>
  </>;
}
