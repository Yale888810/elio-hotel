"use client";

import { useRouter } from "next/navigation";
import { useState, type FormEvent } from "react";
import { errorMessage, message, type Locale } from "@/lib/locale";

export function RecoveryForm({ locale, local }: { locale: Locale; local: boolean }) {
  const t = (vi: string, en: string) => message(locale, vi, en);
  const router = useRouter();
  const [id, setId] = useState("");
  const [email, setEmail] = useState("");
  const [code, setCode] = useState("");
  const [mail, setMail] = useState("");
  const [notice, setNotice] = useState("");
  const [busy, setBusy] = useState(false);

  async function send(action: "request" | "verify" | "inbox") {
    setBusy(true);
    setNotice("");
    setMail("");
    try {
      const result = await fetch("/api/recovery", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify(action === "verify" ? { action, id, code } : { action, id, email }),
      });
      const data = await result.json();
      if (!result.ok) setNotice(errorMessage(locale, data.code ?? ""));
      else if (action === "verify") router.push("/" + locale + "/checkout?id=" + encodeURIComponent(data.id));
      else if (action === "inbox") {
        if (data.mail?.code) setMail(data.mail.code);
        else setNotice(t("Chưa có thư thử.", "No test email yet."));
      } else setNotice(t("Nếu thông tin khớp, mã sẽ xuất hiện trong hộp thư thử.", "If the details match, a code appears in the local test inbox."));
    } catch {
      setNotice(errorMessage(locale, "NETWORK"));
    } finally {
      setBusy(false);
    }
  }

  function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    void send("verify");
  }

  return <form className="stack-form recovery-form" onSubmit={submit}>
    <h2>{t("Mở trên thiết bị khác", "Open on another device")}</h2>
    <label>{t("Mã đặt phòng", "Booking reference")}<input value={id} onChange={(event) => setId(event.target.value)} required maxLength={36} /></label>
    {local ? <>
      <label>Email<input type="email" value={email} onChange={(event) => setEmail(event.target.value)} /></label>
      <button type="button" className="button w-fit" disabled={busy || !id || !email} onClick={() => void send("request")}>{t("Gửi mã thử", "Request test code")}</button>
      <button type="button" className="text-link" disabled={busy || !id || !email} onClick={() => void send("inbox")}>{t("Xem hộp thư thử local", "Open local test inbox")}</button>
      {mail && <p className="notice" role="status">{t("Mã dùng một lần trong bản thử", "One-time test code")} <strong>{mail}</strong></p>}
    </> : <p>{t("Nhân viên cung cấp mã dùng một lần sau khi xác minh.", "Staff can provide a one-time code after verification.")}</p>}
    <label>{t("Mã dùng một lần", "One-time code")}<input inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" value={code} onChange={(event) => setCode(event.target.value)} required /></label>
    {notice && <p role="status">{notice}</p>}
    <button className="button w-fit" disabled={busy}>{t("Xác minh và mở đặt phòng", "Verify and open booking")}</button>
  </form>;
}
