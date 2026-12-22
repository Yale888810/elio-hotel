import { guestSettings } from "@/modules/catalog/guest-settings";
import { localeFrom, message } from "@/lib/locale";

export default async function Policies({ params }: { params: Promise<{ locale: string }> }) {
  const locale = localeFrom((await params).locale);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const hotel = await guestSettings();
  const policy = locale === "vi" ? hotel?.policyVi : hotel?.policyEn;
  if (policy) return <div className="content page-space narrow"><div className="page-heading"><h1>{t("Chính sách lưu trú", "Stay policy")}</h1></div><div className="reading whitespace-pre-wrap">{policy}</div></div>;
  return <div className="content page-space narrow">
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Điều khoản bản xem thử", "Preview terms")}</h1></div>
    <div className="reading">
      <p>{t("Dùng thông tin thử nghiệm khi nhập tên và số điện thoại. Hai trường này được lưu cùng lượt giữ trên máy chạy bản xem thử.", "Enter test details for the name and phone fields. They are stored with the room hold on the preview computer.")}</p>
      <h2>{t("Giữ phòng", "Room holds")}</h2>
      <p>{t("Lượt giữ hết hạn sau tối đa 10 phút hoặc đến giờ nhận phòng nếu sớm hơn. Giá và thời gian hiển thị trước khi giữ.", "Holds expire after up to 10 minutes or at arrival time, whichever comes first. Price and times are shown before the hold.")}</p>
      <h2>{t("Thanh toán thử", "Test payments")}</h2>
      <p>{t("Nút mô phỏng chỉ cập nhật đơn thử. Quy trình nhận phòng, hủy và hoàn tiền thực tế chờ khách sạn xác nhận.", "The simulation button only updates a test reservation. The hotel will confirm arrival, cancellation and refund policies before opening.")}</p>
    </div>
  </div>;
}
