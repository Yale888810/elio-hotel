import type { Metadata } from "next";
import { Footer, Header, MobileSupport } from "@/components/site-shell";
import { localeFrom, message } from "@/lib/locale";
import { guestSettings } from "@/modules/catalog/guest-settings";
import { getCustomer } from "@/modules/customer/session";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = localeFrom((await params).locale);
  return {
    description: message(locale, "Chọn giờ nhận phòng và thời lượng lưu trú tại Elio Hotel, Cần Thơ.",
      "Choose your arrival time and stay length at Elio Hotel in Can Tho."),
  };
}

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const locale = localeFrom((await params).locale);
  const [hotel, customer] = await Promise.all([guestSettings(), getCustomer()]);
  return <>
    <a className="skip-link" href="#main">{message(locale, "Đến nội dung", "Skip to content")}</a>
    <Header locale={locale} signedIn={Boolean(customer)} />
    <main id="main">{children}</main>
    <Footer locale={locale} hotel={hotel} />
    <MobileSupport locale={locale} hotel={hotel} />
  </>;
}
