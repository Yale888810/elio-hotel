import type { Metadata } from "next";
import { Footer, Header } from "@/components/site-shell";
import { localeFrom, message } from "@/lib/locale";

export async function generateMetadata({ params }: { params: Promise<{ locale: string }> }): Promise<Metadata> {
  const locale = localeFrom((await params).locale);
  return {
    description: message(locale, "Chọn giờ nhận phòng và thời lượng lưu trú tại Elio Hotel, Cần Thơ.",
      "Choose your arrival time and stay length at Elio Hotel in Can Tho."),
  };
}

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const locale = localeFrom((await params).locale);
  return <>
    <a className="skip-link" href="#main">{message(locale, "Đến nội dung", "Skip to content")}</a>
    <Header locale={locale} />
    <main id="main">{children}</main>
    <Footer locale={locale} />
  </>;
}
