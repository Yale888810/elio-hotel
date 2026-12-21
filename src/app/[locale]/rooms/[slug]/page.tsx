import Image from "next/image";
import Link from "next/link";
import { notFound } from "next/navigation";
import { defaultStay, durationText, StayForm } from "@/components/stay-form";
import { localeFrom, message, type Query } from "@/lib/locale";
import { hotelPackages, roomBySlug } from "@/modules/catalog/catalog";
import { stayInput } from "@/modules/booking/input";
import { money } from "@/modules/pricing/pricing";

export default async function Room({ params, searchParams }: {
  params: Promise<{ locale: string; slug: string }>; searchParams: Promise<Query>;
}) {
  const { slug, locale: language } = await params;
  const locale = localeFrom(language);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const [room, configs] = await Promise.all([roomBySlug(slug), hotelPackages()]);
  if (!room) notFound();
  const query = stayInput.safeParse(await searchParams);
  return <div className="content page-space">
    <Link className="text-link" href={"/" + locale + "/rooms" + (query.success ? "?" + new URLSearchParams(query.data) : "")}>← {t("Danh sách phòng", "All rooms")}</Link>
    <div className="page-heading"><p className="eyebrow eyebrow-line">{t("Phòng", "Room")} {room.code}</p><h1>{room.roomType.name}</h1></div>
    <div className="room-detail-grid">
      <figure><div className="editorial-photo">
        <Image src={room.roomType.slug === "serein" ? "/images/serein.webp" : "/images/lumiere.webp"} fill alt="" sizes="(max-width: 700px) 100vw, 65vw" />
      </div><figcaption>{t("Hình minh họa kiến trúc", "Architectural concept image")}</figcaption></figure>
      <dl className="detail-rates">{configs.map((config) => {
        const rate = room.roomType.rates.find((item) => item.package === config.code);
        return rate && <div key={config.code}><dt>{durationText(config.durationMinutes, locale)}</dt><dd>{money(rate.amount, locale)}</dd></div>;
      })}</dl>
    </div>
    <div className="inline-search"><StayForm locale={locale} configs={configs} stay={query.success ? query.data : defaultStay(configs)} roomId={room.id} action={"/" + locale + "/book"} /></div>
  </div>;
}
