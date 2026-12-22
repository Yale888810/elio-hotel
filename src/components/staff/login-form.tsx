"use client";

import { useState } from "react";
import { Eye, EyeOff } from "lucide-react";
import { login } from "@/app/admin/actions";
import { SubmitButton } from "@/components/submit-button";

export function StaffLoginForm({ failed, preview, calendarDate }: { failed: boolean; preview: boolean; calendarDate?: string }) {
  const [visible, setVisible] = useState(false);
  return <form action={login} className="stack-form">
    {calendarDate && <input type="hidden" name="date" value={calendarDate} />}
    <label>Tên đăng nhập<input name="username" required autoComplete="username" maxLength={48} autoCapitalize="none" spellCheck={false} /></label>
    <label htmlFor="staff-password">Mật khẩu</label>
    <div className="password-control">
      <input id="staff-password" name="password" type={visible ? "text" : "password"} required autoComplete="current-password" maxLength={128} />
      <button type="button" className="picker-icon" onClick={() => setVisible((value) => !value)}
        aria-label={visible ? "Ẩn mật khẩu" : "Hiện mật khẩu"} aria-pressed={visible}>{visible ? <EyeOff size={19} aria-hidden /> : <Eye size={19} aria-hidden />}</button>
    </div>
    <label>Mã xác thực MFA<input name="code" inputMode="numeric" autoComplete="one-time-code" pattern="[0-9]{6}" maxLength={6} required={!preview} /></label>
    {preview && <p className="muted">Nhập mã 6 chữ số nếu tài khoản đã cài MFA.</p>}
    {failed && <p className="notice" role="alert">Không thể đăng nhập. Hãy kiểm tra thông tin hoặc thử lại sau.</p>}
    <SubmitButton label="Đăng nhập" working="Đang đăng nhập…" />
  </form>;
}
