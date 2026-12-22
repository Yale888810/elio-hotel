import { RoomGallery } from "@/components/room-gallery";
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
    <RoomGallery locale={locale} photos={room.images.length ? room.images.map((item) => ({
      source: "/api/room-images/" + item.id, alt: (locale === "vi" ? item.altVi : item.altEn) || room.roomType.name,
    })) : photo ? [{ source: photo, alt: t("Ảnh minh họa", "Concept image") }] : []} />
    {(locale === "vi" ? room.roomType.descriptionVi : room.roomType.descriptionEn) && <p>{locale === "vi" ? room.roomType.descriptionVi : room.roomType.descriptionEn}</p>}
    {(locale === "vi" ? room.roomType.amenitiesVi : room.roomType.amenitiesEn).length > 0 && <ul className="amenities-list">
      {(locale === "vi" ? room.roomType.amenitiesVi : room.roomType.amenitiesEn).map((item) => <li key={item}>{item}</li>)}
    </ul>}
    <StaySearch locale={locale} initial={initial} configs={configs} mode="detail" roomId={room.id} />
  </div>;
}
