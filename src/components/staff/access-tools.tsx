"use client";

import { useState } from "react";
import { errorMessage } from "@/lib/locale";
import { localParts, timeLabel } from "@/modules/booking/time";
import { field, StaffForm, staffRequest } from "./forms";

type Grant = { provider: string; status: string; startsAt: Date | string; endsAt: Date | string };
type Event = { id: string; action: string; createdAt: string; operator?: string };
export type AccessMode = "manual" | "manual-test" | null;
const actionLabels: Record<string, string> = {
  "access.manual_recorded": "Ghi mã",
  "access.manual_replaced": "Thay mã",
  "access.manual_hidden": "Ẩn mã, chờ thu hồi trên khóa",
  "access.manual_revoked": "Xác nhận thu hồi",
};

function localInput(value: string) {
  const part = localParts(new Date(value));
  return part.date + "T" + part.time;
}

export function AccessTools({ booking, start, end, mode, refresh }: {
  booking: { id: string; version: number; accessGrant: Grant | null };
  start: string; end: string; mode: AccessMode; refresh: () => void;
}) {
  const [events, setEvents] = useState<Event[]>();
  const [issue, setIssue] = useState("");
  const [loading, setLoading] = useState(false);
  const grant = booking.accessGrant;
  const active = grant?.status === "ACTIVE";
  const waiting = grant?.status === "REVOCATION_PENDING";
  const real = grant?.provider === "manual";
  const key = { id: booking.id, version: booking.version };

  async function send(body: object) {
    await staffRequest("/api/staff/access", { ...key, ...body });
    setEvents(undefined);
    refresh();
  }

  async function history() {
    setLoading(true);
    setIssue("");
    try {
      setEvents(await staffRequest("/api/staff/access?id=" + booking.id));
    } catch (error) {
      setIssue(errorMessage("vi", error instanceof Error ? error.message : ""));
    } finally {
      setLoading(false);
    }
  }

  return <details className="access-tools">
    <summary>Mã nhận phòng</summary>
    {waiting ? <p className="notice">Mã đã ẩn với khách. Thu hồi trên khóa rồi xác nhận để tiếp tục đổi hoặc trả phòng.</p>
      : active && grant ? <p className="notice">{real ? "Mã đã ghi nhận" : "Mã thử nghiệm"} · hiệu lực {timeLabel(grant.startsAt, "vi")} – {timeLabel(grant.endsAt, "vi")}</p>
      : <p className="muted">Chưa có mã đang hiển thị cho khách.</p>}
    {(active || waiting) && <StaffForm label={real ? "Cập nhật thu hồi mã" : "Thu hồi mã thử nghiệm"}
      send={(form) => send({ action: "revoke", removed: form.get("removed") === "on" })}>
      {real && <label className="check-row"><input type="checkbox" name="removed" required={waiting} />
        Tôi đã xóa mã trên khóa và kiểm tra mã không còn mở được cửa.</label>}
    </StaffForm>}
    {mode && <StaffForm label={active || waiting ? "Ghi nhận mã thay thế" : mode === "manual-test" ? "Ghi mã thử nghiệm" : "Ghi nhận mã đã kiểm tra"}
      resetOnSuccess send={(form) => send({ action: "assign", pin: field(form, "pin"), starts: field(form, "starts"), ends: field(form, "ends"),
        confirmed: form.get("confirmed") === "on", oldRemoved: form.get("oldRemoved") === "on" })}>
      <label>Mã PIN<input type="password" name="pin" inputMode="numeric" autoComplete="off" pattern="[0-9]{6,10}" minLength={6} maxLength={10} required /></label>
      <label>Hiệu lực từ (GMT+7)<input type="datetime-local" name="starts" defaultValue={localInput(start)} required /></label>
      <label>Hiệu lực tới (GMT+7)<input type="datetime-local" name="ends" defaultValue={localInput(end)} required /></label>
      <label className="check-row"><input type="checkbox" name="confirmed" required />{mode === "manual-test"
        ? "Tôi xác nhận đây là mã thử nghiệm." : "Tôi đã thiết lập và kiểm tra mã trên đúng khóa, đúng thời hạn."}</label>
      {real && (active || waiting) && <label className="check-row"><input type="checkbox" name="oldRemoved" />
        Tôi đã thu hồi mã cũ trên khóa.</label>}
    </StaffForm>}
    <button className="text-link" type="button" disabled={loading} onClick={() => void history()}>{loading ? "Đang tải…" : "Xem nhật ký mã"}</button>
    {issue && <p className="notice" role="alert">{issue}</p>}
    {events && (events.length ? <ul className="staff-list">{events.map((item) => <li key={item.id}>
      {timeLabel(item.createdAt, "vi")} · {actionLabels[item.action] ?? item.action} · {item.operator ?? "Nhân viên"}
    </li>)}</ul> : <p role="status">Chưa có thao tác mã thủ công.</p>)}
  </details>;
}
