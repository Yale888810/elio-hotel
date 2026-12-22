import { RecoveryForm } from "@/components/recovery-form";
import { localPreview } from "@/lib/env";
import { localeFrom, message } from "@/lib/locale";

export default async function Lookup({ params }: { params: Promise<{ locale: string }> }) {
  const locale = localeFrom((await params).locale);
  const t = (vi: string, en: string) => message(locale, vi, en);
  return <div className="content page-space narrow">
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Tra cứu lượt giữ", "Find your hold")}</h1></div>
    <form className="stack-form" action={"/" + locale + "/checkout"}>
      <p>{t("Dùng trình duyệt đã tạo lượt giữ. Mã lượt giữ nằm trên trang xác nhận.", "Use the browser that placed the hold. The confirmation page shows your hold reference.")}</p>
      <label>{t("Mã lượt giữ", "Hold reference")}<input name="id" required minLength={36} maxLength={36} autoComplete="off" /></label>
      <button className="button w-fit">{t("Xem lượt giữ", "View hold")}</button>
    </form>
    <RecoveryForm locale={locale} local={localPreview()} />
  </div>;
}
