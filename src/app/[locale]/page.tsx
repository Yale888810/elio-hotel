import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { MobileBook } from "@/components/mobile-book";
import { StaySearch } from "@/components/stay-search";
import { localeFrom, message, type Query } from "@/lib/locale";
import { searchStay } from "@/modules/booking/search";
import { hotelPackages, roomTypes } from "@/modules/catalog/catalog";
import { guestSettings } from "@/modules/catalog/guest-settings";
import { localPreview } from "@/lib/env";

export default async function Home({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Query> }) {
  const locale = localeFrom((await params).locale);
  const [configs, types, hotel] = await Promise.all([hotelPackages(), roomTypes(), guestSettings()]);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const base = "/" + locale;
  const preview = localPreview();
  const initial = await searchStay(await searchParams, configs);
  return <>
    <section className="hero outer">
      <Image src="/images/hero.webp" alt="" fill priority sizes="100vw" className="hero-image" />
      <div className="hero-shade" />
      <div className="hero-content">
        <p className="eyebrow hero-kicker"><span /> {t("Cần Thơ, Việt Nam", "Can Tho, Vietnam")}</p>
        <h1>{t("Một khoảng riêng", "A moment of your own")}<br /><em>{t("giữa Cần Thơ", "in Cần Thơ")}</em></h1>
        <p className="hero-intro">{t("Chọn giờ đến và khoảng lưu trú phù hợp với nhịp ngày của bạn.", "Choose an arrival time and stay length that fit your day.")}</p>
        <Link href="#dat-phong" className="hero-link">{t("Xem phòng trống", "Find availability")} <ArrowDown aria-hidden size={16} /></Link>
      </div>
      <p className="hero-caption">{preview ? t("Hình minh họa · Bản xem thử", "Concept image · Preview") : t("Hình minh họa", "Concept image")}</p>
    </section>
    <StaySearch locale={locale} configs={configs} initial={initial} mode="home" categories={types.map(({ slug, name }) => ({ slug, name }))} />
    <section className="stay-guide outer">
      <div className="content">
        <p className="eyebrow eyebrow-line">{t("Hướng dẫn", "Stay guide")}</p>
        <div className="section-heading"><h2>{t("Từ chọn giờ đến nhận phòng", "From search to arrival")}</h2>
          <Link className="text-link" href={base + "/help"}>{t("Xem hướng dẫn", "Read the guide")} <ArrowUpRight size={16} aria-hidden /></Link></div>
        <ol>
          <li><h3>{t("Chọn giờ đến", "Choose your arrival")}</h3><p>{t("Chọn ngày, giờ nhận phòng và gói lưu trú.", "Select an arrival date, time and stay length.")}</p></li>
          <li><h3>{t("Kiểm tra và giữ phòng", "Review and hold")}</h3><p>{t("Xem giờ trả phòng và tổng giá trước khi xác nhận lượt giữ.", "Review your departure time and price before placing the hold.")}</p></li>
          <li><h3>{t("Nhận phòng có hỗ trợ", "Staff-assisted check-in")}</h3><p>{t("Nhân viên hỗ trợ nhận phòng sau khi xác minh khách.", "Staff will assist with check-in after verifying your details.")}</p></li>
        </ol>
      </div>
    </section>
    <section className="faq content">
      <h2>{t("Câu hỏi thường gặp", "Frequently asked questions")}</h2>
      <details><summary>{t("Giờ trả phòng được tính thế nào?", "How is departure time calculated?")}</summary>
        <p>{t("Giờ trả phòng tính từ giờ bạn chọn cộng với thời lượng của gói. Bạn sẽ thấy cả ngày và giờ trước khi giữ phòng.", "Departure is your selected arrival time plus the stay length. You’ll see the date and time before placing a hold.")}</p></details>
      <details><summary>{t("Tôi cần tài khoản để giữ phòng không?", "Do I need an account to hold a room?")}</summary>
        <p>{t("Bạn có thể giữ phòng và tra cứu đơn trên cùng trình duyệt.", "You can hold a room and reopen your booking in the same browser.")} <Link className="text-link" href={base + "/lookup"}>{t("Tra cứu đặt phòng", "Find your booking")}</Link></p></details>
      <details><summary>{t("Tôi kiểm tra thanh toán ở đâu?", "Where can I check my payment?")}</summary>
        <p>{preview ? t("Trang xác nhận hiển thị trạng thái thanh toán thử trên máy này.", "The confirmation page shows the test payment status on this device.") : t("Trang xác nhận hiển thị hướng dẫn thanh toán và trạng thái đặt phòng. Khi đang đối soát, hãy chờ cập nhật trước khi chuyển thêm.", "The confirmation page shows payment instructions and your booking status. While a payment is under review, wait for an update before sending more.")}</p></details>
      <details><summary>{t("Tôi có thể đổi giờ hoặc yêu cầu hủy không?", "Can I change my time or request cancellation?")}</summary>
        <p>{t("Bạn có thể đổi giờ trước khi giữ phòng. Sau khi giữ, hãy mở đơn để yêu cầu hủy hoặc liên hệ nhân viên về đổi lịch.", "You can change your time before placing a hold. Afterward, open your booking to request cancellation or contact staff about changing your stay.")} <Link className="text-link" href={base + "/policies"}>{t("Xem chính sách lưu trú", "Read the stay policies")}</Link></p></details>
    </section>
    {(hotel?.contactPhone || hotel?.contactEmail) && <section className="faq content">
      <h2>{t("Liên hệ Elio", "Contact Elio")}</h2>
      {hotel.contactPhone && <p><a className="text-link" href={"tel:" + hotel.contactPhone}>{hotel.contactPhone}</a></p>}
      {hotel.contactEmail && <p><a className="text-link" href={"mailto:" + hotel.contactEmail}>{hotel.contactEmail}</a></p>}
    </section>}
    <MobileBook locale={locale} />
  </>;
}
