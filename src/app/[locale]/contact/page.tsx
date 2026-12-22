import { ArrowUpRight, Mail, MapPin, MessageCircle, Phone } from "lucide-react";
import { localeFrom, message } from "@/lib/locale";
import { guestSettings } from "@/modules/catalog/guest-settings";

export default async function Contact({ params }: { params: Promise<{ locale: string }> }) {
  const locale = localeFrom((await params).locale);
  const hotel = await guestSettings();
  const t = (vi: string, en: string) => message(locale, vi, en);
  const channels = [
    { title: t("Hotline", "Phone"), detail: hotel?.contactPhone, href: hotel?.contactPhone && "tel:" + hotel.contactPhone.replace(/[^+\d]/g, ""), icon: Phone },
    { title: "Email", detail: hotel?.contactEmail, href: hotel?.contactEmail && "mailto:" + hotel.contactEmail, icon: Mail },
    { title: "Facebook", href: hotel?.contactFacebook, icon: MessageCircle },
    { title: "Messenger", href: hotel?.contactMessenger, icon: MessageCircle },
    { title: "Zalo", href: hotel?.contactZalo, icon: MessageCircle },
    { title: "Google Maps", href: hotel?.contactMaps, icon: MapPin },
  ].filter((item) => item.href);

  return <div className="content page-space contact-page">
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Liên hệ Elio", "Contact Elio")}</h1></div>
    <div className="account-grid">
      <section className="account-card">
        <h2><MapPin size={22} aria-hidden />{t("Địa chỉ", "Location")}</h2>
        <p>{hotel?.contactAddress || t("Cần Thơ, Việt Nam", "Can Tho, Vietnam")}</p>
      </section>
      <section className="account-card">
        <h2>{t("Kênh hỗ trợ", "Support channels")}</h2>
        {channels.length ? <ul className="contact-channels">{channels.map(({ title, href, detail, icon: Icon }) => <li key={title}>
          <a href={href ?? undefined} className="contact-link" rel={href?.startsWith("https:") ? "noreferrer" : undefined}>
            <Icon size={17} aria-hidden /><span><strong>{title}</strong>{detail && <small>{detail}</small>}</span>
            <ArrowUpRight size={15} aria-hidden />
          </a>
        </li>)}</ul> : <p>{t("Thông tin hỗ trợ đang được khách sạn cập nhật.", "The hotel is updating its contact details.")}</p>}
      </section>
    </div>
  </div>;
}
