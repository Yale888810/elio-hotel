import { Suspense } from "react";
import Link from "next/link";
import { ArrowUpRight, MessageCircle, UserRound } from "lucide-react";
import { LanguageSwitch } from "./language-switch";
import { ThemeToggle } from "./theme-toggle";
import { message, type Locale } from "@/lib/locale";
import type { GuestSettings } from "@/modules/catalog/guest-settings";
import { logoutCustomer } from "@/app/[locale]/account/actions";

export function Wordmark({ href }: { href: string }) {
  return <Link href={href} className="wordmark" aria-label="Elio Hotel">
    <span className="wordmark-main">ELIO</span><span className="wordmark-sub">HOTEL</span>
  </Link>;
}

export function Header({ locale, signedIn }: { locale: Locale; signedIn: boolean }) {
  const home = "/" + locale;
  return <header className="site-header">
    <Wordmark href={home} />
    <nav aria-label={message(locale, "Điều hướng chính", "Main navigation")}>
      <Link href={home + "/rooms"}>{message(locale, "Phòng nghỉ", "Rooms")}</Link>
      <Link href={home + "/help"}>{message(locale, "Hướng dẫn", "Stay guide")}</Link>
      <Link href={home + "/lookup"}>{message(locale, "Tra cứu", "Find booking")}</Link>
      <Link href={home + "/contact"}>{message(locale, "Liên hệ", "Contact")}</Link>
    </nav>
    <div className="header-actions">
      <Suspense fallback={<span className="lang-switch">{locale.toUpperCase()}</span>}><LanguageSwitch locale={locale} /></Suspense>
      <ThemeToggle locale={locale} />
      {signedIn ? <details className="account-menu">
        <summary className="header-account" aria-label={message(locale, "Tài khoản", "Account")}>
          <UserRound size={16} aria-hidden /><span>{message(locale, "Tài khoản", "Account")}</span></summary>
        <div className="account-menu-panel">
          <Link href={home + "/account#bookings"}>{message(locale, "Lịch sử đặt phòng", "Booking history")}</Link>
          <Link href={home + "/account#profile"}>{message(locale, "Thông tin cá nhân", "Personal details")}</Link>
          <form action={logoutCustomer}><input type="hidden" name="lang" value={locale} />
            <button type="submit" className="text-link">{message(locale, "Đăng xuất", "Sign out")}</button></form>
        </div>
      </details> : <Link href={home + "/account"} className="header-account" aria-label={message(locale, "Đăng nhập", "Sign in")}>
        <UserRound size={16} aria-hidden /><span>{message(locale, "Đăng nhập", "Sign in")}</span></Link>}
      <Link className="button header-book" href={home + "#dat-phong"}>
        {message(locale, "Đặt phòng", "Book a room")} <ArrowUpRight size={15} aria-hidden />
      </Link>
    </div>
  </header>;
}

export function Footer({ locale, hotel }: { locale: Locale; hotel: GuestSettings }) {
  const home = "/" + locale;
  return <footer className="site-footer">
    <div className="footer-inner">
      <div><Wordmark href={home} /><p>{hotel?.contactAddress || message(locale, "Cần Thơ, Việt Nam", "Can Tho, Vietnam")}</p></div>
      <nav aria-label={message(locale, "Liên kết cuối trang", "Footer links")}>
        <Link href={home + "/help"}>{message(locale, "Hướng dẫn lưu trú", "Stay guide")}</Link>
        <Link href={home + "/lookup"}>{message(locale, "Tra cứu lượt giữ", "Find your hold")}</Link>
        <Link href={home + "/policies"}>{message(locale, "Điều khoản bản xem thử", "Preview terms")}</Link>
        <Link href={home + "/contact"}>{message(locale, "Liên hệ", "Contact")}</Link>
      </nav>
    </div>
  </footer>;
}

export function MobileSupport({ locale, hotel }: { locale: Locale; hotel: GuestSettings }) {
  if (!hotel || !(hotel.contactPhone || hotel.contactEmail || hotel.contactFacebook || hotel.contactMessenger || hotel.contactZalo || hotel.contactMaps)) return null;
  return <Link href={"/" + locale + "/contact"} className="mobile-support"
    aria-label={message(locale, "Liên hệ hỗ trợ", "Contact support")}><MessageCircle size={21} aria-hidden /></Link>;
}
