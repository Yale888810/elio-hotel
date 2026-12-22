import Image from "next/image";
import { message, type Locale } from "@/lib/locale";
import { MINUTE, timeLabel } from "@/modules/booking/time";
import { money } from "@/modules/pricing/pricing";

export function BookingDetails({ locale, detail }: { locale: Locale; detail: {
  roomName: string; roomCode: string; startAt: Date | string; endAt: Date | string; amount: number;
  image?: string | null; baseAmount?: number; surcharge?: number; discount?: number; combo?: boolean;
} }) {
  const t = (vi: string, en: string) => message(locale, vi, en);
  const minutes = Math.round((+new Date(detail.endAt) - +new Date(detail.startAt)) / MINUTE);
  const duration = minutes % 60 === 0 ? minutes / 60 + t(" giờ", " hr") : minutes + t(" phút", " min");
  return <section className="booking-details" aria-label={t("Chi tiết lưu trú", "Stay details")}>
    <header className="booking-details-header">
      {detail.image && <div className="booking-photo"><Image src={detail.image} alt="" fill sizes="90px" unoptimized={detail.image.startsWith("/api/")} /></div>}
      <div><p className="eyebrow eyebrow-line">{t("Phòng", "Room")} {detail.roomCode} · {duration}</p><h2>{detail.roomName}</h2></div>
    </header>
    <dl>
      <div><dt>{t("Nhận phòng", "Arrival")}</dt><dd>{timeLabel(detail.startAt, locale)}</dd></div>
      <div><dt>{t("Trả phòng", "Departure")}</dt><dd>{timeLabel(detail.endAt, locale)}</dd></div>
      <div><dt>{t("Múi giờ", "Time zone")}</dt><dd>GMT+7 · {t("Việt Nam", "Vietnam")}</dd></div>
      {detail.baseAmount !== undefined && <div><dt>{t("Giá phòng", "Base price")}</dt><dd>{money(detail.baseAmount, locale)}</dd></div>}
      {Boolean(detail.surcharge) && <div><dt>{t("Phụ thu", "Surcharge")}</dt><dd>{money(detail.surcharge!, locale)}</dd></div>}
      {Boolean(detail.discount) && <div><dt>{detail.combo ? t("Giảm giá combo", "Combo saving") : "Voucher"}</dt><dd>−{money(detail.discount!, locale)}</dd></div>}
      <div className="total"><dt>{t("Tổng giá", "Total price")}</dt><dd>{money(detail.amount, locale)}</dd></div>
    </dl>
  </section>;
}
