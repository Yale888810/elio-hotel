import { message, type Locale } from "@/lib/locale";
import { timeLabel } from "@/modules/booking/time";
import { money } from "@/modules/pricing/pricing";

export function BookingDetails({ locale, detail }: { locale: Locale; detail: {
  roomName: string; roomCode: string; startAt: Date | string; endAt: Date | string; amount: number;
} }) {
  const t = (vi: string, en: string) => message(locale, vi, en);
  return <section className="booking-details" aria-label={t("Chi tiết lưu trú", "Stay details")}>
    <p className="eyebrow eyebrow-line">{t("Phòng", "Room")} {detail.roomCode}</p>
    <h2>{detail.roomName}</h2>
    <dl>
      <div><dt>{t("Nhận phòng", "Arrival")}</dt><dd>{timeLabel(detail.startAt, locale)}</dd></div>
      <div><dt>{t("Trả phòng", "Departure")}</dt><dd>{timeLabel(detail.endAt, locale)}</dd></div>
      <div><dt>{t("Múi giờ", "Time zone")}</dt><dd>GMT+7 · {t("Việt Nam", "Vietnam")}</dd></div>
      <div className="total"><dt>{t("Tổng giá", "Total price")}</dt><dd>{money(detail.amount, locale)}</dd></div>
    </dl>
  </section>;
}
