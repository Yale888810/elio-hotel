import { StaySearch } from "@/components/stay-search";
import { localeFrom, message, one, type Query } from "@/lib/locale";
import { searchStay } from "@/modules/booking/search";
import { hotelPackages, roomTypes } from "@/modules/catalog/catalog";

export default async function Rooms({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<Query>;
}) {
  const locale = localeFrom((await params).locale);
  const query = await searchParams;
  const [configs, types] = await Promise.all([hotelPackages(), roomTypes()]);
  const initial = await searchStay(query, configs);
  return <div className="content page-space">
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{message(locale, "Tìm phòng nghỉ", "Find your room")}</h1></div>
    <StaySearch locale={locale} configs={configs} initial={initial} mode="rooms" initialType={one(query.type)}
      categories={types.map(({ slug, name }) => ({ slug, name }))} />
  </div>;
}
