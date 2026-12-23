"use client";

import Image from "next/image";
import Link from "next/link";
import { useEffect, useState } from "react";
import { BookingDetails } from "./booking-details";
import { errorMessage, message, type Locale } from "@/lib/locale";
import type { GuestView } from "@/modules/booking/guest-view";
import { timeLabel } from "@/modules/booking/time";
import { money } from "@/modules/pricing/pricing";
import { bookingOption, type StayCode } from "@/modules/catalog/settings";

function Transfer({ details, locale }: { details: NonNullable<GuestView["payment"]>; locale: Locale }) {
  const [copied, setCopied] = useState("");
  const t = (vi: string, en: string) => message(locale, vi, en);
  async function copy(value: string, label: string) {
    try {
      await navigator.clipboard.writeText(value);
      setCopied(t("Đã sao chép ", "Copied ") + label);
    } catch {
      setCopied(t("Hãy chọn và sao chép nội dung phía trên.", "Select and copy the text above."));
    }
  }
  return <div className="transfer-panel">
    {"sandbox" in details && <p className="notice">{t("QR thử nghiệm Pancake. Mã này chỉ chứa mã đơn và số tiền mẫu.", "Pancake test QR. It contains a sample order reference and amount.")}</p>}
    <Image src={details.qr} width={220} height={220} unoptimized alt={"sandbox" in details ? t("Mã QR thử nghiệm của đơn", "Test QR for this booking") : t("Mã QR chuyển khoản", "Bank transfer QR")} />
    <dl>
      <div><dt>{t("Ngân hàng", "Bank")}</dt><dd>{details.bank}</dd></div>
      {"amount" in details && typeof details.amount === "number" && <div><dt>{t("Số tiền thử", "Test amount")}</dt><dd>{money(details.amount, locale)}</dd></div>}
      <div><dt>{"sandbox" in details ? t("Tài khoản thử", "Test recipient") : t("Số tài khoản", "Account number")}</dt><dd>{details.account} <button type="button" className="text-link" onClick={() => void copy(details.account, t("số tài khoản", "account number"))}>{t("Sao chép", "Copy")}</button></dd></div>
      <div><dt>{t("Nội dung", "Transfer reference")}</dt><dd><code>{details.code}</code> <button type="button" className="text-link" onClick={() => void copy(details.code, t("nội dung", "reference"))}>{t("Sao chép", "Copy")}</button></dd></div>
    </dl>
    {copied && <p role="status" className="form-toast">{copied}</p>}
    <p className="notice">{"sandbox" in details ? t("Đang chờ báo có mô phỏng từ terminal. Trang sẽ tự cập nhật.", "Waiting for a simulated credit from the terminal. This page updates automatically.") : t("Nếu đã chuyển khoản, vui lòng chờ đối soát trước khi thực hiện thêm giao dịch.", "If you already transferred, wait for reconciliation before sending another payment.")}</p>
  </div>;
}

export function CheckoutPanel({ locale, initial }: { locale: Locale; initial: GuestView }) {
  const t = (vi: string, en: string) => message(locale, vi, en);
  const [booking, setBooking] = useState(initial);
  const [remaining, setRemaining] = useState(Math.max(0, Date.parse(initial.holdExpiresAt) - Date.parse(initial.serverNow)));
  const [issue, setIssue] = useState("");
  const [network, setNetwork] = useState(false);
  const [pending, setPending] = useState(false);
  const [paymentLink, setPaymentLink] = useState<string | null>(initial.pancake?.link ?? null);
  const [revision, setRevision] = useState(0);
  const [hiddenAccess, setHiddenAccess] = useState("");
  const [reason, setReason] = useState("");
  const [extensionCode, setExtensionCode] = useState<StayCode>("SHORT");
  const [quote, setQuote] = useState<{ amount: number; endAt: string } | null>(null);
  const active = booking.status === "HELD";
  const paid = booking.status === "PAID";
  const refreshable = booking.status !== "EXPIRED";
  const path = "/api/bookings/" + booking.id;
  const accessKey = booking.access ? booking.version + ":" + booking.access.endsAt : "";
  const accessValidFor = booking.access ? Date.parse(booking.access.endsAt) - Date.parse(booking.serverNow) : 0;
  const access = !network && hiddenAccess !== accessKey ? booking.access : null;
  const openPayment = paymentLink ?? booking.pancake?.link;

  useEffect(() => {
    if (!accessKey) return;
    const hidden = window.setTimeout(() => setHiddenAccess(accessKey), Math.max(0, accessValidFor));
    return () => window.clearTimeout(hidden);
  }, [accessKey, accessValidFor]);

  useEffect(() => {
    if (!active) return;
    const duration = Math.max(0, Date.parse(booking.holdExpiresAt) - Date.parse(booking.serverNow));
    const sampled = performance.now();
    const tick = window.setInterval(() => setRemaining(Math.max(0, duration - (performance.now() - sampled))), 250);
    return () => window.clearInterval(tick);
  }, [active, booking.holdExpiresAt, booking.serverNow]);

  useEffect(() => {
    if (!refreshable) return;
    let stopped = false;
    let ongoing: AbortController | undefined;
    let timer = 0;
    let errors = 0;
    const schedule = (delay: number) => {
      window.clearTimeout(timer);
      if (!stopped && !document.hidden) timer = window.setTimeout(poll, delay);
    };
    async function poll() {
      if (ongoing || stopped || document.hidden) return;
      const controller = new AbortController();
      ongoing = controller;
      try {
        const response = await fetch(path, { cache: "no-store", signal: controller.signal });
        if (!response.ok) throw new Error("status unavailable");
        const data = await response.json() as GuestView;
        if (stopped || controller.signal.aborted) return;
        errors = 0;
        setNetwork(false);
        setBooking((current) => current.version <= data.version ? data : current);
      } catch {
        if (!stopped && !controller.signal.aborted) { errors++; setNetwork(true); }
      } finally {
        ongoing = undefined;
        schedule(Math.min(24000, 3000 * (errors ? 2 ** (errors - 1) : 1)));
      }
    }
    const wake = () => {
      if (document.hidden) { ongoing?.abort(); window.clearTimeout(timer); }
      else schedule(0);
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    schedule(revision ? 0 : 3000);
    return () => {
      stopped = true;
      ongoing?.abort();
      window.clearTimeout(timer);
      document.removeEventListener("visibilitychange", wake);
      window.removeEventListener("online", wake);
    };
  }, [refreshable, path, revision]);

  async function command(suffix: string, data?: Record<string, unknown>) {
    setPending(true);
    setIssue("");
    try {
      const result = await fetch(path + suffix, {
        method: "POST", headers: data ? { "Content-Type": "application/json" } : undefined,
        body: data ? JSON.stringify(data) : undefined,
      });
      const next = await result.json();
      if (!result.ok) { setIssue(errorMessage(locale, next.code ?? "")); return; }
      if (data?.action === "quote-extension") setQuote(next);
      else {
        if (typeof next.paymentLink === "string") setPaymentLink(next.paymentLink);
        setQuote(null);
        setRevision((value) => value + 1);
      }
    } catch {
      setIssue(errorMessage(locale, "NETWORK"));
    } finally {
      setPending(false);
    }
  }

  const seconds = Math.ceil(remaining / 1000);
  const countdown = Math.floor(seconds / 60) + ":" + String(seconds % 60).padStart(2, "0");
  const title = paid ? booking.simulatedPayment ? t("Đã xác nhận mô phỏng", "Mock payment confirmed") : t("Đã xác nhận đặt phòng", "Booking confirmed")
    : booking.status === "CANCELLED" ? t("Đã hủy", "Cancelled")
    : booking.status === "EXPIRED" ? t("Đã hết hạn", "Hold expired") : t("Đang giữ phòng", "Room held");
  return <>
    <div className="page-heading"><p className="eyebrow eyebrow-line">ELIO HOTEL</p>
      <h1>{paid ? t("Đặt phòng của bạn", "Your booking") : t("Lượt giữ phòng", "Your room hold")}</h1>
    </div>
    <div className="checkout-layout">
      <BookingDetails locale={locale} detail={{ ...booking, combo: booking.package === "FULL_DAY" }} />
      <section className="checkout-panel">
        <h2 role="status">{title}</h2>
        <p className="muted">{paid ? t("Mã đặt phòng", "Booking reference") : t("Mã lượt giữ", "Hold reference")} <code className="break-all">{booking.id}</code></p>
        {booking.pancakeSandbox && <p className="notice">{t("Môi trường thử Pancake · Không chuyển tiền.", "Pancake test environment · Do not transfer money.")}</p>}
        {booking.simulatedWebhook && <p className="notice">{t("Thanh toán mô phỏng bằng webhook SePay. Không chuyển tiền.", "SePay webhook simulation. Do not send money.")}</p>}
        {active && <>
          <p className="countdown" aria-label={t("Thời gian giữ còn lại", "Time remaining")}>{countdown}</p>
          {remaining > 0 && booking.payment && <Transfer details={booking.payment} locale={locale} />}
          {booking.mock && <><p className="notice">{t("Thanh toán mô phỏng trên localhost. Giao dịch này không thu tiền.", "Local payment simulation. No funds are collected.")}</p>
            <button className="button" onClick={() => void command("/checkout")} disabled={pending || remaining === 0}>
              {pending ? t("Đang xác nhận…", "Confirming…") : t("Mô phỏng đã thanh toán", "Simulate payment")}
            </button></>}
          {booking.pancake && remaining > 0 && <div>
            {booking.pancake.rehearsal && <p className="notice">{t("Đơn thử nghiệm · QR Techcombank nhận 2.000đ thật.", "Test order · Techcombank QR accepts a real ₫2,000 transfer.")}</p>}
            {openPayment
              ? <a className="button" href={openPayment} target="_blank" rel="noopener noreferrer">{t("Mở trang thanh toán Pancake ↗", "Open Pancake payment ↗")}</a>
              : <button className="button" disabled={pending} onClick={() => void command("/checkout")}>
                {pending ? t("Đang tạo liên kết…", "Preparing payment…") : t("Thanh toán Techcombank", "Pay with Techcombank")}
              </button>}
            <p className="notice">{t("Quay lại trang này sau khi chuyển khoản. ELIO sẽ tự cập nhật khi nhận được tiền.", "Return after transferring. ELIO will update when payment arrives.")}</p>
          </div>}
          {!booking.mock && !booking.payment && !booking.simulatedWebhook && !booking.pancake && <p className="notice">{booking.manual
            ? t("Nhân viên xác nhận thanh toán sau khi đối soát. Vui lòng chờ hướng dẫn.", "Staff confirm payment after reconciliation. Please wait for instructions.")
            : t("Chưa có kênh thanh toán cho lượt giữ này.", "Payment is unavailable for this hold.")}</p>}
        </>}
        {paid && <div className="notice access-card" role="status">{access ? <>
          <span>{access.simulated ? t("Mã nhận phòng thử nghiệm", "Test check-in code") : t("Mã nhận phòng", "Check-in code")}</span>
          <strong>{access.code}</strong>
          <small>{t("Hết hiệu lực lúc", "Valid until")} {timeLabel(access.endsAt, locale)}</small>
        </> : t("Nhận phòng với sự hỗ trợ của nhân viên.", "Staff will assist you during check-in.")}</div>}
        {paid && (!bookingOption(booking.package) || booking.extension) && !booking.cancellation && booking.stayStatus !== "CHECKED_OUT" && new Date(booking.endAt) > new Date(booking.serverNow) &&
          <details className="checkout-tools">
            <summary>{t("Gia hạn lưu trú", "Extend your stay")}</summary>
            {booking.extension ? <>
              <p>{t("Giữ phần gia hạn đến", "Extension held until")} {timeLabel(booking.extension.expiresAt, locale)} · {money(booking.extension.amount, locale)}</p>
              {booking.extension.payment && <Transfer details={booking.extension.payment} locale={locale} />}
              {booking.mock && <button className="button" disabled={pending} onClick={() => void command("/manage", { action: "mock-extension", id: booking.extension?.id })}>{t("Mô phỏng trả phần gia hạn", "Simulate paying for extension")}</button>}
              {!booking.mock && !booking.extension.payment && <p>{t("Liên hệ nhân viên để đối soát phần gia hạn.", "Contact staff to settle this extension.")}</p>}
              <button className="text-link" disabled={pending} onClick={() => void command("/manage", { action: "cancel-extension", id: booking.extension?.id })}>{t("Bỏ lượt giữ gia hạn", "Release extension hold")}</button>
            </> : <>
              <label>{t("Gói gia hạn", "Extension length")} <select value={extensionCode} onChange={(event) => {
                setExtensionCode(event.target.value as StayCode); setQuote(null);
              }}><option value="SHORT">{t("Gói ngắn", "Short stay")}</option><option value="FULL">{t("Gói dài", "Long stay")}</option></select></label>
              <button className="text-link" disabled={pending} onClick={() => void command("/manage", { action: "quote-extension", package: extensionCode })}>{t("Xem giá gia hạn", "Get extension price")}</button>
              {quote && <><p>{timeLabel(quote.endAt, locale)} · {money(quote.amount, locale)}</p>
                <button className="button" disabled={pending} onClick={() => void command("/manage", {
                  action: "hold-extension", package: extensionCode, amount: quote.amount, version: booking.version,
                })}>{t("Giữ phần gia hạn", "Hold extension")}</button></>}
            </>}
          </details>}
        {booking.cancellation && <p role="status">{booking.cancellation.approved === null
          ? t("Yêu cầu hủy chờ nhân viên duyệt.", "Cancellation awaits staff review.")
          : booking.cancellation.approved ? t("Đã duyệt hủy.", "Cancellation approved.") : t("Yêu cầu hủy chưa được chấp nhận.", "Cancellation was declined.")}
          {booking.cancellation.refundedAt && " " + t("Đã ghi nhận hoàn tiền.", "Refund recorded.")}</p>}
        {(active || paid) && booking.stayStatus === "SCHEDULED" && !booking.cancellation &&
          <details className="checkout-tools">
            <summary>{t("Yêu cầu hủy", "Request cancellation")}</summary>
            <p>{active ? t("Hủy sẽ trả phòng về lịch trống.", "Cancellation releases the hold.")
              : t("Nhân viên xem xét yêu cầu và xác nhận số tiền hoàn theo chính sách áp dụng.", "Staff review the request and confirm the refund under the applicable policy.")}</p>
            <label>{t("Lý do", "Reason")}<input maxLength={250} value={reason} onChange={(event) => setReason(event.target.value)} /></label>
            <button className="button" disabled={pending || reason.trim().length < 2} onClick={() => void command("/manage", {
              action: "cancel", version: booking.version, reason,
            })}>{t("Gửi yêu cầu hủy", "Submit cancellation")}</button>
          </details>}
        {(locale === "vi" ? booking.policyVi : booking.policyEn) && <details className="checkout-tools"><summary>{t("Chính sách áp dụng cho đơn", "Policy for this booking")}</summary><p className="whitespace-pre-wrap">{locale === "vi" ? booking.policyVi : booking.policyEn}</p></details>}
        {booking.status === "EXPIRED" && <Link className="button" href={"/" + locale + "/rooms"}>{t("Tìm lại phòng", "Search again")}</Link>}
        {issue && <p role="alert" className="notice">{issue}</p>}
        {network && refreshable && <p role="status" className="notice">{t("Mất kết nối. Đang thử cập nhật lại…", "Connection lost. Retrying status updates…")}</p>}
      </section>
    </div>
  </>;
}
