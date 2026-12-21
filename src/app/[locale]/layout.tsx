import { Footer, Header } from "@/components/site-shell";
import { localeFrom, message } from "@/lib/locale";

export default async function Layout({ children, params }: { children: React.ReactNode; params: Promise<{ locale: string }> }) {
  const locale = localeFrom((await params).locale);
  return <>
    <a className="skip-link" href="#main">{message(locale, "Đến nội dung", "Skip to content")}</a>
    <Header locale={locale} />
    <main id="main">{children}</main>
    <Footer locale={locale} />
  </>;
}
