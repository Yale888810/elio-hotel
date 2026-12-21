import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight } from "lucide-react";
import { LanguageSwitch } from "./language-switch";
import { message, type Locale } from "@/lib/locale";

export function Wordmark({ href }: { href: string }) {
  return <Link href={href} className="wordmark" aria-label="Elio Hotel">
    <span className="wordmark-main">ELIO</span><span className="wordmark-sub">HOTEL</span>
  </Link>;
}

export function Header({ locale }: { locale: Locale }) {
  const home = "/" + locale;
  return <header className="site-header">
    <Wordmark href={home} />
    <nav aria-label={message(locale, "Điều hướng chính", "Main navigation")}>
      <Link href={home + "/rooms"}>{message(locale, "Phòng nghỉ", "Rooms")}</Link>
      <Link href={home + "/help"}>{message(locale, "Hướng dẫn", "Stay guide")}</Link>
      <Link href={home + "/lookup"}>{message(locale, "Tra cứu", "Find booking")}</Link>
    </nav>
    <div className="header-actions">
      <Suspense fallback={<span className="lang-switch">{locale.toUpperCase()}</span>}><LanguageSwitch locale={locale} /></Suspense>
      <Link className="button header-book" href={home + "#dat-phong"}>
        {message(locale, "Đặt phòng", "Book a room")} <ArrowUpRight size={15} aria-hidden />
      </Link>
    </div>
  </header>;
}

export function Footer({ locale }: { locale: Locale }) {
  const home = "/" + locale;
  return <footer className="site-footer">
    <div className="footer-inner">
      <div><Wordmark href={home} /><p>Cần Thơ, Việt Nam</p></div>
      <nav aria-label={message(locale, "Liên kết cuối trang", "Footer links")}>
        <Link href={home + "/help"}>{message(locale, "Hướng dẫn lưu trú", "Stay guide")}</Link>
        <Link href={home + "/lookup"}>{message(locale, "Tra cứu lượt giữ", "Find your hold")}</Link>
        <Link href={home + "/policies"}>{message(locale, "Điều khoản bản xem thử", "Preview terms")}</Link>
      </nav>
    </div>
  </footer>;
}
