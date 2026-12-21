import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { StaySearch } from "@/components/stay-search";
import { localeFrom, message, type Query } from "@/lib/locale";
import { hotelPackages, roomBySlug } from "@/modules/catalog/catalog";
import { searchStay } from "@/modules/booking/search";
import { stayQuery } from "@/modules/booking/stay-selection";

export default async function Room({ params, searchParams }: {
  params: Promise<{ locale: string; slug: string }>; searchParams: Promise<Query>;
}) {
  const { slug, locale: language } = await params;
  const locale = localeFrom(language);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const [room, configs] = await Promise.all([roomBySlug(slug), hotelPackages()]);
  if (!room) notFound();
  const initial = await searchStay(await searchParams, configs);
  const photo = room.roomType.slug === "serein" ? "/images/serein.webp" : room.roomType.slug === "lumiere" ? "/images/lumiere.webp" : null;
  return <div className="content page-space">
    <Link className="text-link" href={"/" + locale + "/rooms?" + stayQuery(initial.stay)}>← {t("Danh sách phòng", "All rooms")}</Link>
    <div className="page-heading"><p className="eyebrow eyebrow-line">{t("Phòng", "Room")} {room.code}</p><h1>{room.roomType.name}</h1></div>
    {photo && <figure className="room-detail-photo">
      <div className="editorial-photo"><Image src={photo} fill alt="" sizes="(max-width: 700px) 100vw, 65vw" /></div>
      <figcaption>{t("Hình minh họa kiến trúc", "Architectural concept image")}</figcaption>
    </figure>}
    <StaySearch locale={locale} initial={initial} configs={configs} mode="detail" roomId={room.id} />
  </div>;
}
