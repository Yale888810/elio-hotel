import Link from "next/link";
import { guestSettings } from "@/modules/catalog/guest-settings";
import { localeFrom, message } from "@/lib/locale";

export default async function Help({ params }: { params: Promise<{ locale: string }> }) {
  const locale = localeFrom((await params).locale);
  const hotel = await guestSettings();
  const t = (vi: string, en: string) => message(locale, vi, en);
  return <div className="content page-space narrow">
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Hướng dẫn lưu trú", "Stay guide")}</h1></div>
    <div className="reading">
      <p>{t("Elio Hotel · Cần Thơ, Việt Nam", "Elio Hotel · Can Tho, Vietnam")}</p>
      <ol>
        <li>{t("Chọn ngày, giờ nhận phòng và thời lượng lưu trú.", "Select your arrival date, time and stay length.")}</li>
        <li>{t("Xem giờ vào, giờ ra và giá trước khi giữ phòng.", "Review arrival, departure and price before holding a room.")}</li>
        <li>{t("Mở lại trang xác nhận trên cùng trình duyệt để xem trạng thái.", "Reopen the confirmation page in the same browser to check your status.")}</li>
      </ol>
      <p className="notice">{t("Nhân viên hỗ trợ nhận phòng sau khi xác minh khách.", "Staff assist with check-in after guest verification.")}</p>
      {hotel?.contactPhone && <a className="text-link" href={"tel:" + hotel.contactPhone}>{hotel.contactPhone}</a>}
      {hotel?.contactEmail && <a className="text-link" href={"mailto:" + hotel.contactEmail}>{hotel.contactEmail}</a>}
      <Link className="text-link" href={"/" + locale + "/lookup"}>{t("Tra cứu lượt giữ", "Find your hold")}</Link>
    </div>
  </div>;
}
