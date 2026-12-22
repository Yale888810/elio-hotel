"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { errorMessage, message, type Locale } from "@/lib/locale";
import type { StayRequest } from "@/modules/catalog/settings";

export function HoldForm({ locale, intent, amount, voucher, preview, disabled, onConflict }: {
  locale: Locale; intent: StayRequest & { roomId: string }; amount: number; voucher?: string; preview: boolean; disabled: boolean; onConflict: (code: string) => void;
}) {
  const t = (vi: string, en: string) => message(locale, vi, en);
  const router = useRouter();
  const retry = useRef<{ key: string; body: string }>(null);
  const submitting = useRef(false);
  const [pending, setPending] = useState(false);
  const [issue, setIssue] = useState<{ key: string; code: string }>();
  const currentKey = JSON.stringify([intent, amount]);
  const error = issue?.key === currentKey ? errorMessage(locale, issue.code) : "";

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (submitting.current || disabled) return;
    const fields = new FormData(event.currentTarget);
    const body = JSON.stringify({
      ...intent, name: fields.get("name"), phone: fields.get("phone"),
      recoveryEmail: fields.get("email") || undefined, voucher,
      expectedAmount: amount, acceptedPolicy: fields.get("policy") === "on",
    });
    if (retry.current?.body !== body) retry.current = { key: crypto.randomUUID(), body };
    submitting.current = true;
    setPending(true);
    setIssue(undefined);
    let redirecting = false;
    try {
      const response = await fetch("/api/bookings", {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": retry.current.key }, body,
      });
      const data = await response.json() as { id?: string; code?: string };
      if (response.ok && data.id) {
        redirecting = true;
        router.push("/" + locale + "/checkout?id=" + data.id);
        return;
      }
      setIssue({ key: currentKey, code: data.code ?? "" });
      if (data.code === "QUOTE_CHANGED" || data.code === "ROOM_UNAVAILABLE") onConflict(data.code);
    } catch {
      setIssue({ key: currentKey, code: "NETWORK" });
    } finally {
      if (!redirecting) {
        submitting.current = false;
        setPending(false);
      }
    }
  }

  return <form className="stack-form" onSubmit={submit} method="post" aria-busy={pending}>
    <h2>{t("Thông tin người đặt", "Your details")}</h2>
    {preview && <p className="muted">{t("Bản xem thử. Vui lòng dùng thông tin thử nghiệm.", "Preview. Please use test details.")}</p>}
    <label>{t("Họ và tên", "Full name")}<input name="name" autoComplete="name" required minLength={2} maxLength={100} /></label>
    <label>{t("Số điện thoại", "Phone number")}<input name="phone" type="tel" autoComplete="tel" required maxLength={32} /></label>
    <label>{t("Email nhận xác nhận và thông báo nhận phòng", "Email for booking and check-in updates")}<input name="email" type="email" autoComplete="email" maxLength={254} required={!preview} /></label>
    <div className="check-row"><input type="checkbox" id="policy" name="policy" required />
      <label htmlFor="policy">{t("Tôi đồng ý với ", "I agree to the ")}
        <Link href={"/" + locale + "/policies"} target="_blank">{preview ? t("điều khoản bản xem thử", "preview terms") : t("điều khoản đặt phòng", "booking terms")}</Link>
      </label>
    </div>
    {error && <p role="alert" className="notice">{error}</p>}
    <button className="button" disabled={pending || disabled} type="submit" aria-busy={pending}>
      {pending && <span className="button-spinner" aria-hidden />}
      {pending ? t("Đang giữ phòng…", "Placing your hold…") : t("Giữ phòng", "Hold this room")} {!pending && <ArrowRight size={16} aria-hidden />}
    </button>
  </form>;
}
