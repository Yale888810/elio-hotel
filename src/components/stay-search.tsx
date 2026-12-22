"use client";

import { useEffect, useState } from "react";
import Image from "next/image";
import Link from "next/link";
import { ArrowRight, ArrowUpRight } from "lucide-react";
import { errorMessage, message, type Locale } from "@/lib/locale";
import { BOOKING_SLOTS, type StayConfig } from "@/modules/catalog/settings";
import type { InitialSearch } from "@/modules/booking/search";
import { stayQuery } from "@/modules/booking/stay-selection";
import { timeLabel } from "@/modules/booking/time";
import { money } from "@/modules/pricing/pricing";
import { StayForm } from "./stay-form";
import { useLiveStay } from "./use-live-stay";

type Schedule = { slots: { code: string; rooms: { id: string; type: string; available: boolean; amount: number | null }[] | null }[] };

function useSchedule(date: string, enabled: boolean) {
  const [view, setView] = useState<{ date: string; slots: Schedule["slots"] }>();
  useEffect(() => {
    if (!date || !enabled) return;
    let active = true;
    let controller: AbortController | undefined;
    async function load() {
      if (document.hidden || controller) return;
      const request = new AbortController();
      controller = request;
      try {
        const response = await fetch("/api/availability?" + new URLSearchParams({ date, view: "schedule" }), {
          cache: "no-store", signal: request.signal,
        });
        const data: Schedule = await response.json();
        if (active) setView({ date, slots: response.ok ? data.slots : [] });
      } catch {
        if (active) setView({ date, slots: [] });
      } finally { controller = undefined; }
    }
    void load();
    const timer = window.setInterval(load, 12000);
    document.addEventListener("visibilitychange", load);
    return () => { active = false; controller?.abort(); window.clearInterval(timer); document.removeEventListener("visibilitychange", load); };
  }, [date, enabled]);
  return view?.date === date ? view.slots : undefined;
}

const concept = { serein: "/images/serein.webp", lumiere: "/images/lumiere.webp" } as Record<string, string | undefined>;

export function StaySearch({ locale, configs, initial, mode, categories = [], roomId, initialType = "" }: {
  locale: Locale; configs: StayConfig[]; initial: InitialSearch; mode: "home" | "rooms" | "detail";
  categories?: { slug: string; name: string }[]; roomId?: string; initialType?: string;
}) {
  const live = useLiveStay(initial, configs);
  const schedule = useSchedule(live.stay.date, mode === "home");
  const [type, setType] = useState(initialType);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const base = "/" + locale;
  const list = base + "/rooms?" + live.key;
  const rows = live.result?.rooms ?? [];
  const filtered = rows.filter((row) => (!type || row.type === type) && (!roomId || roomId === row.id));
  const total = filtered.filter((row) => row.available).length;
  const target = base + (roomId ? "/book" : "/rooms");

  useEffect(() => {
    const reload = () => setType(new URLSearchParams(window.location.search).get("type") ?? "");
    window.addEventListener("popstate", reload);
    return () => window.removeEventListener("popstate", reload);
  }, []);

  function changeType(next: string) {
    const url = new URL(window.location.href);
    if (next) url.searchParams.set("type", next);
    else url.searchParams.delete("type");
    window.history.replaceState(null, "", url);
    setType(next);
  }

  const status = live.issue ? (live.issue === "NETWORK"
    ? t("Mất kết nối. Kết quả phòng cần được kiểm tra lại.", "Connection lost. Availability needs to be refreshed.")
    : errorMessage(locale, live.issue))
    : live.pending ? t("Đang kiểm tra…", "Checking availability…")
      : !live.endAt ? t("Hãy chọn ngày và giờ hợp lệ.", "Choose a valid arrival date and time.")
        : live.ready ? t("Còn " + total + "/" + filtered.length + " phòng", total + " of " + filtered.length + " rooms available") : "";

  return <>
    <div className={mode === "home" ? "booking-dock content" : "inline-search"} id={mode === "home" ? "dat-phong" : undefined}>
      <StayForm locale={locale} configs={configs} stay={live.stay} now={live.now} change={live.choose} roomId={roomId} action={target}
        label={mode === "rooms" && live.ready ? status : mode === "detail" ? t("Xem báo giá", "Get a quote") : undefined}
        submit={mode === "home" ? undefined : () => document.getElementById("stay-results")?.scrollIntoView({ block: "nearest" })} />
      <div className="search-feedback">
        <p>{live.endAt && <><span>{t("Dự kiến trả phòng", "Expected departure")} </span><time dateTime={live.endAt}>{timeLabel(live.endAt, locale)}</time><span> · GMT+7</span></>}</p>
        <p className={mode === "rooms" && live.ready ? "sr-only" : undefined} role="status">{status}{live.issue && <button className="text-link" type="button" onClick={live.retry}>{t("Thử lại", "Retry")}</button>}</p>
      </div>
    </div>
    <section id="stay-results" aria-busy={live.pending} data-stay-ready={live.ready}
      className={"live-results " + (mode === "home" ? "content rooms-editorial " : "") + (!live.ready ? "results-stale" : "")}>
      {mode === "home" ? <>
        <div className="section-heading">
          <div><p className="eyebrow eyebrow-line">{t("Phòng nghỉ", "The rooms")}</p><h2>{t("Không gian lưu trú", "Spaces to stay")}</h2></div>
          <Link className="text-link" href={list}>{t("Xem tất cả phòng", "View all rooms")} <ArrowUpRight size={16} aria-hidden /></Link>
        </div>
        <div className="editorial-grid">
          {categories.map((category) => {
            const rooms = rows.filter((room) => room.type === category.slug);
            const open = rooms.filter((room) => room.available);
            const amounts = (open.length ? open : rooms).flatMap((room) => room.amount === null ? [] : [room.amount]);
            const amount = amounts.length ? Math.min(...amounts) : null;
            const photographed = rooms.find((room) => room.imageId)?.imageId;
            const photo = photographed ? "/api/room-images/" + photographed : concept[category.slug];
            return <article className="editorial-room" key={category.slug}>
              {photo && <div className="editorial-photo"><Image src={photo} alt="" fill sizes="(max-width: 700px) 95vw, 47vw" unoptimized={Boolean(photographed)} />
                {!photographed && <span>{t("Hình minh họa", "Concept image")}</span>}</div>}
              <div className="editorial-desc">
                <div><h3>{category.name}</h3><p className="muted">{live.ready ? t("Còn " + open.length + " phòng", open.length + " rooms available") : "—"}</p></div>
                {amount !== null && <p className="stay-selected-price" data-price={category.slug}>{money(amount, locale)}</p>}
              </div>
              <ul className="room-slot-list" aria-label={t("Lịch ca", "Room schedule")}>
                {BOOKING_SLOTS.map((slot) => {
                  const result = schedule?.find((entry) => entry.code === slot.code);
                  const candidates = result?.rooms?.filter((room) => room.type === category.slug) ?? [];
                  const room = candidates.find((item) => item.available);
                  const text = !schedule ? t("Đang kiểm tra", "Checking") : !result ? t("Chưa tải được", "Unavailable to load")
                    : result.rooms === null ? t("Đã đóng", "Closed")
                      : t("Hết chỗ", "Unavailable");
                  const href = base + "/book?" + stayQuery({ date: live.stay.date, package: slot.code, time: slot.time }) +
                    "&roomId=" + encodeURIComponent(room?.id ?? "");
                  return <li key={slot.code}>
                    <span>{slot.time}–{slot.end}{slot.code === "OVERNIGHT" && <small>{t("Hôm sau", "Next day")}</small>}</span>
                    {room && room.amount !== null ? <Link className="text-link" href={href}
                      aria-label={category.name + " " + slot.time + " · " + money(room.amount, locale)}>
                      {money(room.amount, locale)} <ArrowRight size={14} aria-hidden />
                    </Link> : <small className="muted">{text}</small>}
                  </li>;
                })}
              </ul>
            </article>;
          })}
        </div>
      </> : <>
        {mode === "rooms" && <div className="result-heading">
          <h2>{t("Phòng theo giờ bạn chọn", "Rooms for your selected time")}</h2>
          <nav aria-label={t("Lọc hạng phòng", "Filter room categories")} className="filters">
            {[{ slug: "", name: t("Tất cả", "All rooms") }, ...categories].map((item) => <Link key={item.slug} aria-current={type === item.slug ? "page" : undefined}
              href={list + (item.slug ? "&type=" + encodeURIComponent(item.slug) : "")} onClick={(event) => {
                if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
                event.preventDefault();
                changeType(item.slug);
              }}>{item.name}</Link>)}
          </nav>
        </div>}
        {live.ready && !total && <p className="notice">{t("Chưa có phòng trống cho khung giờ này. Hãy chọn giờ gợi ý hoặc xem hạng khác.", "No rooms are available for this time. Try a suggested time or another room category.")}</p>}
        <ul className="room-list">
          {filtered.map((room) => {
            const photo = room.imageId ? "/api/room-images/" + room.imageId : concept[room.type];
            return <li key={room.id} className="room-row" data-room={room.code}>
              {photo && <div className="room-thumbnail" title={room.imageId ? room.name : t("Hình minh họa", "Concept image")}><Image src={photo} alt="" fill sizes="142px" unoptimized={Boolean(room.imageId)} /></div>}
              <div className="room-identity">
                <p aria-label={t("Phòng ", "Room ") + room.code} className="eyebrow">{t("Phòng", "Room")} {room.code}{photo && !room.imageId && <small> · {t("Ảnh minh họa", "Concept image")}</small>}</p>
                <h3>{mode === "rooms" && live.ready ? <Link href={base + "/rooms/" + room.slug + "?" + live.key}>{room.name}</Link> : room.name}</h3>
                {(locale === "vi" ? room.amenitiesVi : room.amenitiesEn).length > 0 && <small>{(locale === "vi" ? room.amenitiesVi : room.amenitiesEn).slice(0, 4).join(" · ")}</small>}
                <p className={room.available ? "status-open" : "status-busy"}>{room.available ? t("Còn trống", "Available") : t("Chưa trống", "Unavailable")}</p>
                {live.ready && room.nextOpening && <Link className="text-link next-slot" href={base + "/rooms?" + stayQuery({ ...live.stay, date: room.nextOpening.date, time: room.nextOpening.time })}
                  onClick={(event) => { if (event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return; event.preventDefault(); live.choose({ ...live.stay, date: room.nextOpening!.date, time: room.nextOpening!.time }); }}>
                  {t("Giờ gần nhất", "Next opening")} · {timeLabel(room.nextOpening.startAt, locale)}
                </Link>}
              </div>
              <div className="room-price">{room.amount !== null && <strong>{money(room.amount, locale)}</strong>}
                {live.result && <small>{t("Trả", "Out")} {timeLabel(live.result.endAt, locale)}</small>}</div>
              {live.ready && room.available && <Link className="button choose-room" href={base + "/book?" + live.key + "&roomId=" + encodeURIComponent(room.id)}>
                {t("Chọn phòng", "Choose room")} <ArrowRight aria-hidden size={16} /></Link>}
            </li>;
          })}
        </ul>
        {mode === "detail" && <Link className="text-link" href={list}>{t("Xem các phòng khác", "Browse other rooms")}</Link>}
      </>}
    </section>
  </>;
}
