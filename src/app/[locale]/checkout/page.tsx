import { cookies } from "next/headers";
import Link from "next/link";
import { CheckoutPanel } from "@/components/checkout-panel";
import { localMockEnabled } from "@/lib/env";
import { localeFrom, message, one, type Query } from "@/lib/locale";
import { Problem } from "@/lib/problem";
import { bookingSummary, guestBooking, guestCookie } from "@/modules/booking/holds";
import { bookingIdInput } from "@/modules/booking/input";

export default async function Checkout({ params, searchParams }: {
  params: Promise<{ locale: string }>; searchParams: Promise<Query>;
}) {
  const locale = localeFrom((await params).locale);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const id = bookingIdInput.safeParse(one((await searchParams).id));
  let booking: Awaited<ReturnType<typeof guestBooking>> | undefined;
  if (id.success) {
    try {
      booking = await guestBooking(id.data, (await cookies()).get(guestCookie(id.data))?.value);
    } catch (error) {
      if (!(error instanceof Problem)) throw error;
    }
  }
  return <div className="content page-space">
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Lượt giữ phòng", "Your room hold")}</h1></div>
    {booking ? <CheckoutPanel locale={locale} mock={localMockEnabled()} initial={{
      ...bookingSummary(booking), roomName: booking.room.roomType.name, roomCode: booking.room.code,
    }} /> : <>
      <p role="alert" className="notice">{t("Không tìm thấy lượt giữ trong phiên này. Hãy mở lại trên trình duyệt đã tạo lượt giữ.", "This hold is unavailable in this session. Reopen it in the browser used to place the hold.")}</p>
      <Link href={"/" + locale + "/rooms"} className="text-link">{t("Tìm phòng trống", "Find available rooms")}</Link>
    </>}
  </div>;
}
