import Image from "next/image";
import Link from "next/link";
import { ArrowDown, ArrowUpRight } from "lucide-react";
import { MobileBook } from "@/components/mobile-book";
import { defaultStay, durationText, StayForm } from "@/components/stay-form";
import { localeFrom, message, type Query } from "@/lib/locale";
import { stayInput } from "@/modules/booking/input";
import { hotelPackages, roomTypes } from "@/modules/catalog/catalog";
import { money } from "@/modules/pricing/pricing";

export default async function Home({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Query> }) {
  const locale = localeFrom((await params).locale);
  const [configs, types] = await Promise.all([hotelPackages(), roomTypes()]);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const base = "/" + locale;
  const requested = stayInput.safeParse(await searchParams);
  return <>
    <section className="hero outer">
      <Image src="/images/hero.webp" alt="" fill priority sizes="100vw" className="hero-image" />
      <div className="hero-shade" />
      <div className="hero-content">
        <p className="eyebrow hero-kicker"><span /> CẦN THƠ, VIỆT NAM</p>
        <h1>{t("Một khoảng riêng", "A moment of your own")}<br /><em>{t("giữa Cần Thơ", "in Cần Thơ")}</em></h1>
        <p className="hero-intro">{t("Chọn giờ đến và khoảng lưu trú phù hợp với nhịp ngày của bạn.", "Choose an arrival time and stay length that fit your day.")}</p>
        <Link href="#dat-phong" className="hero-link">{t("Xem phòng trống", "Find availability")} <ArrowDown aria-hidden size={16} /></Link>
      </div>
      <p className="hero-caption">{t("Hình minh họa · Bản xem thử", "Concept image · Preview")}</p>
    </section>
    <section className="booking-dock content" id="dat-phong" aria-label={t("Chọn thời gian lưu trú", "Choose your stay")}>
      <StayForm locale={locale} configs={configs} stay={requested.success ? requested.data : defaultStay(configs)} action={base + "/rooms"} />
      <p className="timezone">{t("Giờ lưu trú theo giờ Việt Nam", "Stay times are shown in Vietnam time")} · GMT+7</p>
    </section>
    <section className="content rooms-editorial" aria-labelledby="rooms-title">
      <div className="section-heading">
        <div><p className="eyebrow eyebrow-line">{t("Phòng nghỉ", "The rooms")}</p>
          <h2 id="rooms-title">{t("Không gian lưu trú", "Spaces to stay")}</h2></div>
        <Link className="text-link" href={base + "/rooms"}>{t("Xem tất cả phòng", "View all rooms")} <ArrowUpRight size={16} aria-hidden /></Link>
      </div>
      <div className="editorial-grid">
        {types.map((type) => <article className="editorial-room" key={type.id}>
          <div className="editorial-photo">
            <Image src={type.slug === "serein" ? "/images/serein.webp" : "/images/lumiere.webp"} alt="" fill sizes="(max-width: 650px) 95vw, 47vw" />
            <span>{t("Hình minh họa", "Concept image")}</span>
          </div>
          <div className="editorial-desc">
            <div><p className="eyebrow">{type.slug === "serein" ? t("Hạng phòng nhỏ", "Small room category") : t("Hạng phòng lớn", "Large room category")}</p><h3>{type.name}</h3></div>
            <dl className="editorial-rates">
              {configs.map((config) => {
                const rate = type.rates.find((item) => item.package === config.code);
                return rate && <div key={config.code}><dt>{durationText(config.durationMinutes, locale)}</dt><dd>{money(rate.amount, locale)}</dd></div>;
              })}
            </dl>
          </div>
        </article>)}
      </div>
    </section>
    <section className="stay-guide outer">
      <div className="content">
        <p className="eyebrow eyebrow-line">{t("Hướng dẫn", "Stay guide")}</p>
        <div className="section-heading"><h2>{t("Từ chọn giờ đến nhận phòng", "From search to arrival")}</h2>
          <Link className="text-link" href={base + "/help"}>{t("Xem hướng dẫn", "Read the guide")} <ArrowUpRight size={16} aria-hidden /></Link></div>
        <ol>
          <li><h3>{t("Chọn giờ đến", "Choose your arrival")}</h3><p>{t("Chọn ngày, giờ nhận phòng và gói lưu trú.", "Select an arrival date, time and stay length.")}</p></li>
          <li><h3>{t("Kiểm tra và giữ phòng", "Review and hold")}</h3><p>{t("Xem giờ trả phòng và tổng giá trước khi xác nhận lượt giữ.", "Review your departure time and price before placing the hold.")}</p></li>
          <li><h3>{t("Theo dõi lượt giữ", "Check your hold")}</h3><p>{t("Trong bản xem thử, theo dõi trạng thái trên cùng trình duyệt.", "In the preview, check the status in the same browser.")}</p></li>
        </ol>
      </div>
    </section>
    <section className="faq content">
      <h2>{t("Câu hỏi thường gặp", "Frequently asked questions")}</h2>
      <details><summary>{t("Giờ trả phòng được tính thế nào?", "How is departure time calculated?")}</summary>
        <p>{t("Giờ trả phòng tính từ giờ bạn chọn cộng với thời lượng của gói. Bạn sẽ thấy cả ngày và giờ trước khi giữ phòng.", "Departure is your selected arrival time plus the stay length. You’ll see the date and time before placing a hold.")}</p></details>
      <details><summary>{t("Tôi cần tài khoản để giữ phòng không?", "Do I need an account to hold a room?")}</summary>
        <p>{t("Bạn có thể giữ phòng trực tiếp trên bản xem thử và xem lại trên cùng trình duyệt.", "You can hold a room directly in the preview and reopen it in the same browser.")}</p></details>
    </section>
    <MobileBook locale={locale} />
  </>;
}
