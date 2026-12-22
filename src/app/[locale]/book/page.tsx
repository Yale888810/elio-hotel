import Link from "next/link";
import { BookStay } from "@/components/book-stay";
import { errorMessage, localeFrom, message, type Query } from "@/lib/locale";
import { roomInput } from "@/modules/booking/input";
import { searchStay } from "@/modules/booking/search";
import { stayQuery } from "@/modules/booking/stay-selection";
import { bookingOption } from "@/modules/catalog/settings";
import { hotelPackages } from "@/modules/catalog/catalog";
import { localPreview } from "@/lib/env";

export default async function Book({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<Query>;
}) {
  const locale = localeFrom((await params).locale);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const query = await searchParams;
  const slot = typeof query.package === "string" ? bookingOption(query.package) : undefined;
  const input = roomInput.safeParse({ ...query, time: query.time ?? slot?.time });
  const configs = await hotelPackages();
  const initial = await searchStay(query, configs);
  const reviewConfigs = slot && slot.slots.length > 1 && configs[0]
    ? [...configs, { ...configs[0], code: slot.code, durationMinutes: slot.durationMinutes }] : configs;
  const back = slot && slot.slots.length > 1 && input.success
    ? "/" + locale + "?" + stayQuery(initial.stay) + "&roomId=" + encodeURIComponent(input.data.roomId) + "#dat-phong"
    : "/" + locale + "/rooms?" + stayQuery(initial.stay);
  return <div className="content page-space">
    <Link className="text-link" href={back}>← {slot && slot.slots.length > 1 ? t("Quay về lịch đặt phòng", "Back to booking calendar") : t("Quay về danh sách phòng", "Back to rooms")}</Link>
    <div className="page-heading"><p className="eyebrow eyebrow-line">{t("Bước 1 · Kiểm tra thông tin", "Step 1 · Review details")}</p><h1>{t("Xác nhận lựa chọn", "Review your stay")}</h1></div>
    {input.success ? <BookStay locale={locale} initial={initial} configs={reviewConfigs} roomId={input.data.roomId} preview={localPreview()} />
      : <p className="notice" role="alert">{errorMessage(locale, "INVALID_INPUT")}</p>}
  </div>;
}
