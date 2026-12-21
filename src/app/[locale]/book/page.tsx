import Link from "next/link";
import { BookingDetails } from "@/components/booking-details";
import { HoldForm } from "@/components/hold-form";
import { db } from "@/lib/db";
import { errorMessage, localeFrom, message, type Query } from "@/lib/locale";
import { Problem } from "@/lib/problem";
import { getQuote } from "@/modules/booking/availability";
import { roomInput } from "@/modules/booking/input";

export default async function Book({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<Query>;
}) {
  const locale = localeFrom((await params).locale);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const input = roomInput.safeParse(await searchParams);
  let quote: Awaited<ReturnType<typeof getQuote>> | undefined;
  let issue = "INVALID_INPUT";
  if (input.success) {
    try {
      quote = await getQuote(db(), input.data.roomId, input.data, new Date());
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
      issue = error.code;
    }
  }
  const { date, time, package: packageCode } = input.success ? input.data : {};
  const back = "/" + locale + "/rooms" + (date && time && packageCode ? "?" + new URLSearchParams({ date, time, package: packageCode }) : "");
  return <div className="content page-space">
    <Link className="text-link" href={back}>← {t("Quay về danh sách phòng", "Back to rooms")}</Link>
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Xác nhận lựa chọn", "Review your stay")}</h1></div>
    {quote && input.success ? <div className="checkout-layout">
      <BookingDetails locale={locale} detail={quote} />
      <HoldForm locale={locale} intent={input.data} amount={quote.amount} />
    </div> : <p className="notice" role="alert">{errorMessage(locale, issue)}</p>}
  </div>;
}
