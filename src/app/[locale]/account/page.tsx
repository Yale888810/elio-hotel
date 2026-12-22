import Link from "next/link";
import type { Metadata } from "next";
import { ArrowUpRight, CalendarDays, UserRound } from "lucide-react";
import { db } from "@/lib/db";
import { localeFrom, message, one, type Query } from "@/lib/locale";
import { googleEnabled } from "@/modules/customer/google";
import { getCustomer } from "@/modules/customer/session";
import { bookingIdInput } from "@/modules/booking/input";
import { timeLabel } from "@/modules/booking/time";
import { money } from "@/modules/pricing/pricing";
import { SubmitButton } from "@/components/submit-button";
import { logoutCustomer, updateProfile } from "./actions";

export const metadata: Metadata = { robots: { index: false, follow: false } };
const pageSize = 15;

export default async function Account({ params, searchParams }: { params: Promise<{ locale: string }>; searchParams: Promise<Query> }) {
  const locale = localeFrom((await params).locale);
  const query = await searchParams;
  const customer = await getCustomer();
  const t = (vi: string, en: string) => message(locale, vi, en);
  const base = "/" + locale;

  if (!customer) return <div className="content page-space account-entry">
    <section className="account-card">
      <div className="account-emblem"><UserRound aria-hidden size={22} /></div>
      <h1>{t("Tài khoản Elio", "Your Elio account")}</h1>
      <p>{t("Đăng nhập để xem lại các đơn đã lưu và quản lý thông tin cá nhân.", "Sign in to see your saved bookings and manage your details.")}</p>
      {query.login === "failed" && <p role="alert" className="notice">{t("Không thể đăng nhập Google. Hãy bắt đầu lại.", "Google sign-in could not be completed. Start again to retry.")}</p>}
      {googleEnabled() ? <a className="button" href={"/api/auth/google?lang=" + locale}>{t("Đăng nhập bằng Google", "Sign in with Google")}<ArrowUpRight size={16} aria-hidden /></a>
        : <p className="notice">{t("Đăng nhập Google chưa khả dụng. Bạn vẫn có thể đặt hoặc tra cứu phòng.", "Google sign-in is unavailable. You can still book a room or find your booking.")}</p>}
      <Link className="text-link" href={base + "/lookup"}>{t("Tra cứu đơn đặt phòng", "Find a booking")}</Link>
    </section>
  </div>;

  const requested = bookingIdInput.safeParse(one(query.after));
  const cursor = requested.success ? await db().booking.findFirst({
    where: { id: requested.data, customerId: customer.id }, select: { id: true },
  }) : null;
  const bookings = await db().booking.findMany({
    where: { customerId: customer.id }, orderBy: [{ createdAt: "desc" }, { id: "desc" }],
    ...(cursor ? { cursor, skip: 1 } : {}), take: pageSize + 1,
    select: { id: true, status: true, startAt: true, endAt: true, amount: true, holdExpiresAt: true,
      room: { select: { code: true, roomType: { select: { name: true } } } } },
  });
  const now = new Date();
  const statusLabel = (status: string) => ({
    PAID: t("Đã xác nhận", "Confirmed"), HELD: t("Đang giữ phòng", "Room held"),
    EXPIRED: t("Đã hết hạn", "Expired"), CANCELLED: t("Đã hủy", "Cancelled"),
  })[status];
  return <div className="content page-space account-page">
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p><h1>{t("Tài khoản Elio", "Your Elio account")}</h1></div>
    {query.booking === "saved" && <p className="form-toast" role="status">{t("Đã lưu đơn vào tài khoản.", "Your booking was saved to your account.")}</p>}
    {query.booking === "unavailable" && <p className="notice" role="alert">{t("Phiên đặt phòng đã hết hạn hoặc đơn đã được lưu.", "The guest session expired or the booking is already linked.")}</p>}
    <div className="account-grid">
      <section className="account-card" id="bookings">
        <h2><CalendarDays size={22} aria-hidden />{t("Lịch sử đặt phòng", "Booking history")}</h2>
        {bookings.length ? <ul className="account-bookings">
          {bookings.slice(0, pageSize).map((booking) => <li key={booking.id}>
            <div><strong>{booking.room.roomType.name} · {booking.room.code}</strong>
              <p>{timeLabel(booking.startAt, locale)} – {timeLabel(booking.endAt, locale)}</p>
              <small>{statusLabel(booking.status === "HELD" && booking.holdExpiresAt <= now ? "EXPIRED" : booking.status)} · {money(booking.amount, locale)}</small></div>
            <Link className="text-link" href={base + "/checkout?id=" + booking.id}>{t("Chi tiết", "View details")}<ArrowUpRight size={15} aria-hidden /></Link>
          </li>)}
        </ul> : <p>{t("Chưa có đơn đặt phòng trong trang này.", "There are no bookings on this page.")}</p>}
        <div className="account-pagination">
          {cursor && <Link href={base + "/account"} className="text-link">{t("Đơn gần nhất", "Most recent bookings")}</Link>}
          {bookings.length > pageSize && <Link href={base + "/account?after=" + bookings[pageSize - 1].id} className="text-link">{t("Đơn cũ hơn", "Older bookings")}</Link>}
        </div>
        <Link href={base + "/rooms"} className="text-link">{t("Tìm phòng trống", "Find available rooms")}</Link>
      </section>
      <section className="account-card" id="profile">
        <h2><UserRound size={21} aria-hidden />{t("Thông tin cá nhân", "Personal details")}</h2>
        <p>{t("Email Google", "Google email")} <strong className="account-email">{customer.email}</strong></p>
        <form action={updateProfile} className="stack-form">
          <input type="hidden" name="lang" value={locale} />
          <label>{t("Họ và tên", "Full name")}<input name="name" autoComplete="name" defaultValue={customer.name} minLength={2} maxLength={100} required /></label>
          <label>{t("Số điện thoại", "Phone number")}<input name="phone" type="tel" autoComplete="tel" defaultValue={customer.phone ?? ""} maxLength={32} /></label>
          {query.profile === "saved" && <p className="form-toast" role="status">{t("Đã lưu thông tin.", "Your details were saved.")}</p>}
          {query.profile === "invalid" && <p className="notice" role="alert">{t("Vui lòng kiểm tra tên và số điện thoại.", "Check your name and phone number.")}</p>}
          <SubmitButton label={t("Lưu thông tin", "Save details")} working={t("Đang lưu…", "Saving…")} />
        </form>
        <form action={logoutCustomer}><input type="hidden" name="lang" value={locale} />
          <button className="text-link" type="submit">{t("Đăng xuất", "Sign out")}</button>
        </form>
      </section>
    </div>
  </div>;
}
