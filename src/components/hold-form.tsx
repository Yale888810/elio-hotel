"use client";

import { useRef, useState, type FormEvent } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ArrowRight } from "lucide-react";
import { errorMessage, message, type Locale } from "@/lib/locale";
import type { StayRequest } from "@/modules/catalog/settings";

export function HoldForm({ locale, intent, amount }: { locale: Locale; intent: StayRequest & { roomId: string }; amount: number }) {
  const t = (vi: string, en: string) => message(locale, vi, en);
  const router = useRouter();
  const retry = useRef<{ key: string; body: string }>(null);
  const [pending, setPending] = useState(false);
  const [error, setError] = useState("");
  const [canReload, setCanReload] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (pending) return;
    const fields = new FormData(event.currentTarget);
    const body = JSON.stringify({
      ...intent, name: fields.get("name"), phone: fields.get("phone"),
      expectedAmount: amount, acceptedPolicy: fields.get("policy") === "on",
    });
    if (retry.current?.body !== body) retry.current = { key: crypto.randomUUID(), body };
    setPending(true);
    setError("");
    setCanReload(false);
    try {
      const response = await fetch("/api/bookings", {
        method: "POST", headers: { "Content-Type": "application/json", "Idempotency-Key": retry.current.key }, body,
      });
      const data = await response.json() as { id?: string; code?: string };
      if (response.ok && data.id) {
        router.push("/" + locale + "/checkout?id=" + data.id);
        return;
      }
      setError(errorMessage(locale, data.code ?? ""));
      setCanReload(data.code === "QUOTE_CHANGED" || data.code === "ROOM_UNAVAILABLE");
    } catch {
      setError(errorMessage(locale, ""));
    }
    setPending(false);
  }

  return <form className="stack-form" onSubmit={submit} method="post">
    <h2>{t("Thông tin người đặt", "Your details")}</h2>
    <p className="muted">{t("Bản xem thử. Vui lòng dùng thông tin thử nghiệm.", "Preview. Please use test details.")}</p>
    <label>{t("Họ và tên", "Full name")}<input name="name" autoComplete="name" required minLength={2} maxLength={100} /></label>
    <label>{t("Số điện thoại", "Phone number")}<input name="phone" type="tel" autoComplete="tel" required maxLength={32} /></label>
    <div className="check-row"><input type="checkbox" id="policy" name="policy" required />
      <label htmlFor="policy">{t("Tôi đồng ý với ", "I agree to the ")}
        <Link href={"/" + locale + "/policies"} target="_blank">{t("điều khoản bản xem thử", "preview terms")}</Link>
      </label>
    </div>
    {error && <p role="alert" className="notice">{error}</p>}
    {canReload && <button type="button" className="text-link" onClick={() => { setError(""); setCanReload(false); router.refresh(); }}>{t("Cập nhật báo giá", "Refresh quote")}</button>}
    <button className="button" disabled={pending} type="submit">{pending ? t("Đang giữ phòng…", "Placing your hold…") : t("Giữ phòng", "Hold this room")} <ArrowRight size={16} aria-hidden /></button>
  </form>;
}
