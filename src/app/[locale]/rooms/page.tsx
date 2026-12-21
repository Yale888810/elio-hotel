import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { defaultStay, StayForm } from "@/components/stay-form";
import { errorMessage, localeFrom, message, one, type Query } from "@/lib/locale";
import { Problem } from "@/lib/problem";
import { availability } from "@/modules/booking/availability";
import { stayInput } from "@/modules/booking/input";
import { timeLabel } from "@/modules/booking/time";
import { hotelPackages } from "@/modules/catalog/catalog";
import { money } from "@/modules/pricing/pricing";

export default async function Rooms({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<Query>;
}) {
  const locale = localeFrom((await params).locale);
  const query = await searchParams;
  const configs = await hotelPackages();
  const parsed = stayInput.safeParse(query);
  const stay = parsed.success ? parsed.data : defaultStay(configs);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const base = "/" + locale;
  const url = new URLSearchParams(stay).toString();
  let result: Awaited<ReturnType<typeof availability>> | undefined;
  let issue = !parsed.success && (query.date || query.time || query.package) ? "INVALID_INPUT" : "";
  if (!issue) {
    try {
      result = await availability(stay);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      issue = error.code;
    }
  }
  const type = one(query.type);
  const rows = result?.rooms.filter((room) => !type || room.type === type) ?? [];
  const types = Array.from(new Map(result?.rooms.map((room) => [room.type, room.name])).entries());
  return <div className="content page-space">
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Tìm phòng nghỉ", "Find your room")}</h1></div>
    <div className="inline-search"><StayForm locale={locale} configs={configs} stay={stay} action={base + "/rooms"} /></div>
    {issue && <p role="alert" className="notice">{errorMessage(locale, issue)}</p>}
    {result && <>
      <div className="result-heading">
        <div>
          <h2>{t("Phòng theo giờ bạn chọn", "Rooms for your selected time")}</h2>
          <p>{timeLabel(result.startAt, locale)} → {timeLabel(result.endAt, locale)} <span className="muted">· GMT+7</span></p>
        </div>
        <nav aria-label={t("Lọc hạng phòng", "Filter room categories")} className="filters">
          <Link aria-current={!type ? "page" : undefined} href={base + "/rooms?" + url}>{t("Tất cả", "All rooms")}</Link>
          {types.map(([slug, name]) => <Link key={slug} aria-current={type === slug ? "page" : undefined} href={base + "/rooms?" + url + "&type=" + slug}>{name}</Link>)}
        </nav>
      </div>
      {!rows.some((room) => room.available) && <p className="notice">
        {t("Chưa có phòng trống trong lựa chọn này. Hãy đổi giờ hoặc xem hạng phòng khác.", "No rooms match this selection. Try another time or room category.")}
      </p>}
      <ul className="room-list">
        {rows.map((room) => <li key={room.id} className="room-row">
          <div className="room-number" aria-label={t("Phòng ", "Room ") + room.code}>{room.code}</div>
          <div className="room-identity"><h3><Link href={base + "/rooms/" + room.slug + "?" + url}>{room.name}</Link></h3>
            <p className={room.available ? "status-open" : "status-busy"}>{room.available ? t("Còn trống", "Available") : t("Chưa trống", "Unavailable")}</p>
            {room.nextOpening && <Link className="text-link next-slot" href={base + "/rooms?" + new URLSearchParams({ ...stay, date: room.nextOpening.date, time: room.nextOpening.time })}>
              {t("Giờ gần nhất", "Next opening")} · {timeLabel(room.nextOpening.startAt, locale)}
            </Link>}
          </div>
          <p className="room-price">{room.amount === null ? "—" : money(room.amount, locale)}</p>
          {room.available && <Link className="button" href={base + "/book?" + url + "&roomId=" + room.id}>
            {t("Chọn phòng", "Choose room")} <ArrowRight aria-hidden size={16} />
          </Link>}
        </li>)}
      </ul>
    </>}
  </div>;
}
