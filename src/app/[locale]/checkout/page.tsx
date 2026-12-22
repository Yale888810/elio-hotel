import Link from "next/link";
import { CheckoutPanel } from "@/components/checkout-panel";
import { SubmitButton } from "@/components/submit-button";
import { guestView } from "@/modules/booking/guest-view";
import { localeFrom, message, one, type Query } from "@/lib/locale";
import { Problem } from "@/lib/problem";
import { currentGuestBooking } from "@/modules/customer/booking";
import { getCustomer } from "@/modules/customer/session";
import { googleEnabled } from "@/modules/customer/google";
import { bookingIdInput } from "@/modules/booking/input";
import { saveGuestBooking } from "../account/actions";

export default async function Checkout({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<Query>;
}) {
  const locale = localeFrom((await params).locale);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const id = bookingIdInput.safeParse(one((await searchParams).id));
  let booking: Awaited<ReturnType<typeof currentGuestBooking>> | undefined;
  if (id.success) {
    try {
      booking = await currentGuestBooking(id.data);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
    }
  }
  const customer = booking ? await getCustomer() : null;
  return <div className="content page-space">
    {booking ? <CheckoutPanel locale={locale} initial={await guestView(booking)} /> : <>
      <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Tra cứu đặt phòng", "Find your booking")}</h1></div>
      <p role="alert" className="notice">{t("Không tìm thấy lượt giữ trong phiên này. Hãy mở lại trên trình duyệt đã tạo lượt giữ.", "This hold is unavailable in this session. Reopen it in the browser used to place the hold.")}</p>
      <p><Link href={"/" + locale + "/account"} className="text-link">{t("Mở tài khoản để xem đơn đã lưu", "Open your account to find a saved booking")}</Link></p>
      <p><Link href={"/" + locale + "/lookup"} className="text-link">{t("Khôi phục quyền xem đơn", "Recover booking access")}</Link></p>
    </>}
    {booking && !booking.customerId && <div className="account-booking-save">
      {customer ? <form action={saveGuestBooking}>
        <input type="hidden" name="lang" value={locale} /><input type="hidden" name="booking" value={booking.id} />
        <SubmitButton className="text-link" label={t("Lưu đơn vào tài khoản", "Save booking to my account")}
          working={t("Đang lưu…", "Saving…")} />
      </form> : googleEnabled() && <a className="text-link" href={"/api/auth/google?lang=" + locale + "&booking=" + booking.id}>
        {t("Đăng nhập để lưu đơn", "Sign in to save this booking")}
      </a>}
    </div>}
  </div>;
}
