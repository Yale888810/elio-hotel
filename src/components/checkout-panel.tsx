"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import { BookingDetails } from "./booking-details";
import { errorMessage, message, type Locale } from "@/lib/locale";

export type CheckoutView = {
  id: string; roomName: string; roomCode: string; startAt: string; endAt: string;
  amount: number; status: "HELD" | "PAID" | "EXPIRED"; holdExpiresAt: string; serverNow: string;
};

export function CheckoutPanel({ locale, initial, mock }: { locale: Locale; initial: CheckoutView; mock: boolean }) {
  const t = (vi: string, en: string) => message(locale, vi, en);
  const [booking, setBooking] = useState(initial);
  const [remaining, setRemaining] = useState(Math.max(0, Date.parse(initial.holdExpiresAt) - Date.parse(initial.serverNow)));
  const [issue, setIssue] = useState("");
  const [network, setNetwork] = useState(false);
  const [pending, setPending] = useState(false);
  const active = booking.status === "HELD";
  const path = "/api/bookings/" + booking.id;

  useEffect(() => {
    if (!active) return;
    const duration = Math.max(0, Date.parse(booking.holdExpiresAt) - Date.parse(booking.serverNow));
    const sampled = performance.now();
    const tick = window.setInterval(() => setRemaining(Math.max(0, duration - (performance.now() - sampled))), 250);
    return () => window.clearInterval(tick);
  }, [active, booking.holdExpiresAt, booking.serverNow]);

  useEffect(() => {
    if (!active) return;
    let stopped = false;
    const controller = new AbortController();
    let timer = 0;
    async function poll() {
      try {
        const response = await fetch(path, { cache: "no-store", signal: controller.signal });
        if (stopped) return;
        if (!response.ok) throw new Error("status unavailable");
        const data = await response.json() as CheckoutView;
        if (stopped) return;
        setNetwork(false);
        setBooking((current) => current.status === "HELD" ? data : current);
        if (data.status !== "HELD") return;
      } catch {
        if (!stopped) setNetwork(true);
      }
      if (!stopped) timer = window.setTimeout(poll, 3000);
    }
    timer = window.setTimeout(poll, 3000);
    return () => { stopped = true; controller.abort(); window.clearTimeout(timer); };
  }, [active, path]);

  async function pay() {
    setPending(true);
    setIssue("");
    try {
      const response = await fetch(path + "/checkout", { method: "POST" });
      const next = await response.json() as { status?: CheckoutView["status"]; code?: string };
      if (response.ok && next.status) {
        setBooking((current) => ({ ...current, status: next.status ?? current.status }));
      } else {
        setIssue(errorMessage(locale, next.code ?? ""));
      }
    } catch {
      setIssue(errorMessage(locale, ""));
    } finally {
      setPending(false);
    }
  }

  const seconds = Math.ceil(remaining / 1000);
  const countdown = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const title = booking.status === "PAID" ? t("Đã xác nhận mô phỏng", "Mock payment confirmed")
    : booking.status === "EXPIRED" ? t("Đã hết hạn", "Hold expired") : t("Đang giữ phòng", "Room held");
  return <div className="checkout-layout">
    <BookingDetails locale={locale} detail={booking} />
    <section className="checkout-panel">
      <h2 role="status">{title}</h2>
      <p className="muted">{t("Mã lượt giữ", "Hold reference")} <code className="break-all">{booking.id}</code></p>
      {active && <>
        <p className="countdown" aria-label={t("Thời gian giữ còn lại", "Time remaining")}>{countdown}</p>
        {mock ? <>
          <p className="notice">{t("Thanh toán mô phỏng trên localhost. Giao dịch này không thu tiền.", "Local payment simulation. No funds are collected.")}</p>
          <button className="button" onClick={pay} disabled={pending || remaining === 0}>
            {pending ? t("Đang xác nhận…", "Confirming…") : t("Mô phỏng đã thanh toán", "Simulate payment")}
          </button>
        </> : <p className="notice">{t("Chưa có kênh thanh toán cho lượt giữ này.", "Payment is unavailable for this hold.")}</p>}
      </>}
      {booking.status === "PAID" && <p className="notice">{t("Lượt đặt thử đã lưu vào lịch quản trị. Tính năng cấp mã cửa chưa bật.", "The test booking is saved in the staff calendar. Door access is disabled.")}</p>}
      {booking.status === "EXPIRED" && <Link className="button" href={"/" + locale + "/rooms"}>{t("Tìm lại phòng", "Search again")}</Link>}
      {issue && <p role="alert" className="notice">{issue}</p>}
      {network && active && <p role="status" className="notice">{t("Mất kết nối. Đang thử cập nhật lại…", "Connection lost. Retrying status updates…")}</p>}
    </section>
  </div>;
}
