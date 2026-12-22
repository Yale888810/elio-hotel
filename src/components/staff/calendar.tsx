"use client";

import { useEffect, useState } from "react";
import type { Calendar } from "@/modules/operations/calendar";
import { DAY, localParts, MINUTE, timeLabel } from "@/modules/booking/time";
import { money } from "@/modules/pricing/pricing";
import { ManualHold } from "./manual-hold";
import { field, formStay, RoomPicker, StaffForm, staffRequest, StayInputs } from "./forms";
import { AccessTools, type AccessMode } from "./access-tools";

type Event = Calendar["rooms"][number]["occupancies"][number];
type Operate = (action: string, body: object) => Promise<unknown>;

function eventLabel(event: Event) {
  if (event.kind === "MAINTENANCE") return "Bảo trì";
  if (event.kind === "HOLD") return "Giữ chỗ";
  if (event.kind === "EXTENSION") return "Giữ gia hạn";
  if (event.booking?.stayStatus === "IN_HOUSE") return "Đang ở";
  if (event.booking?.stayStatus === "CHECKED_OUT") return "Đã trả phòng";
  return "Đã đặt";
}

function BookingTools({ event, date, roomId, rooms, operate, owner, accessMode, refresh }: {
  event: Event; date: string; roomId: string; rooms: Calendar["roomList"]; operate: Operate; owner: boolean;
  accessMode: AccessMode; refresh: () => void;
}) {
  const item = event.booking;
  if (!item) return event.kind === "MAINTENANCE" ? <StaffForm label="Kết thúc bảo trì" send={() => operate("close-maintenance", { id: event.id })} /> : null;
  const key = { id: item.id, version: item.version };
  return <div className="booking-tools">
    {item.status === "HELD" && <details><summary>Đối soát thủ công</summary>
      <StaffForm label="Ghi nhận tiền đã đối soát" send={(form) => operate("manual-confirm", {
        ...key, amount: Number(field(form, "amount")), reference: field(form, "reference"), reason: field(form, "reason"),
      })}>
        <label>Tiền thực nhận<input type="number" name="amount" min={1} required /></label>
        <label>Mã giao dịch ngân hàng<input name="reference" required minLength={4} /></label>
        <label>Nguồn đối soát<input name="reason" required minLength={3} /></label>
      </StaffForm>
    </details>}
    {item.status === "PAID" && item.stayStatus !== "CHECKED_OUT" && <details><summary>Xác minh và nhận phòng</summary>
      {item.verification ? <p>Đã xác minh khách trực tiếp</p> : <StaffForm label="Xác nhận đã kiểm tra khách" send={() => operate("verify", key)} />}
      {item.stayStatus === "SCHEDULED" && item.verification && <StaffForm label="Xác nhận nhận phòng" send={() => operate("check-in", key)} />}
      {item.stayStatus === "IN_HOUSE" && <StaffForm label="Xác nhận trả phòng" send={() => operate("check-out", key)} />}
      {item.verification && <StaffForm label="Cấp mã khôi phục tại quầy" send={() => operate("recover-in-person", { id: item.id })} />}
    </details>}
    {item.status === "PAID" && (accessMode || item.accessGrant) && <AccessTools booking={item}
      mode={item.stayStatus === "CHECKED_OUT" ? null : accessMode} start={event.startAt} end={event.endAt} refresh={refresh} />}
    {item.stayStatus === "SCHEDULED" && <details><summary>Đổi phòng hoặc giờ</summary>
      <StaffForm label="Cập nhật lịch" send={(form) => operate("change", {
        ...key, roomId: field(form, "roomId"), stay: formStay(form),
      })}>
        <RoomPicker rooms={rooms} initial={roomId} />
        <StayInputs date={localParts(new Date(event.startAt)).date || date} time={localParts(new Date(event.startAt)).time} code={item.package} />
      </StaffForm>
    </details>}
    {item.stayStatus === "SCHEDULED" && !item.cancellation && <details><summary>Yêu cầu hủy</summary>
      <StaffForm label="Ghi yêu cầu hủy" send={(form) => operate("request-cancellation", { ...key, reason: field(form, "reason") })}>
        <label>Lý do<input name="reason" required minLength={3} /></label>
      </StaffForm>
    </details>}
    {owner && item.cancellation && item.cancellation.approved === null && <CancellationTools item={item} operate={operate} />}
  </div>;
}

type Cancellable = { id: string; version: number; cancellation: { approved: boolean | null; refundAmount: number | null; refundedAt: Date | null; reason: string } | null };

function CancellationTools({ item, operate }: { item: Cancellable; operate: Operate }) {
  if (!item.cancellation) return null;
  if (item.cancellation.approved === null) return <StaffForm label="Ghi quyết định" send={(form) => operate("decide-cancellation", {
    id: item.id, version: item.version, approve: field(form, "decision") === "yes", amount: Number(field(form, "amount")), note: field(form, "reason"),
  })}>
    <label>Quyết định<select name="decision"><option value="no">Từ chối</option><option value="yes">Duyệt hủy</option></select></label>
    <label>Số tiền dự kiến hoàn (đ)<input type="number" name="amount" min="0" defaultValue="0" required /></label>
    <label>Căn cứ chính sách<input name="reason" minLength={3} required /></label>
  </StaffForm>;
  if (item.cancellation.approved && item.cancellation.refundAmount && !item.cancellation.refundedAt) {
    return <StaffForm label="Ghi nhận đã hoàn thủ công" send={(form) => operate("refund", { id: item.id, reference: field(form, "reference") })}>
      <label>Mã giao dịch hoàn {money(item.cancellation.refundAmount, "vi")}<input name="reference" minLength={4} required /></label>
    </StaffForm>;
  }
  return null;
}

export function StaffCalendar({ initial }: { initial: Calendar }) {
  const [date, setDate] = useState(initial.date);
  const [selection, setSelection] = useState(initial.date);
  const [data, setData] = useState(initial);
  const [network, setNetwork] = useState(false);
  const [cycle, setCycle] = useState(0);
  const cleanOnly = data.role === "HOUSEKEEPING";
  useEffect(() => {
    let stop = false;
    let timer = 0;
    let abort: AbortController | undefined;
    let misses = 0;
    const schedule = (ms: number) => {
      window.clearTimeout(timer);
      if (!stop && !document.hidden) timer = window.setTimeout(refresh, ms);
    };
    async function refresh() {
      if (stop || abort || document.hidden) return;
      const active = new AbortController();
      abort = active;
      try {
        const response = await fetch("/api/staff/calendar?date=" + encodeURIComponent(date), { signal: active.signal, cache: "no-store" });
        if (response.status === 401) { window.location.reload(); return; }
        if (!response.ok) throw new Error();
        const next = await response.json() as Calendar;
        if (!stop && !active.signal.aborted) { setData(next); setNetwork(false); misses = 0; }
      } catch {
        if (!stop && !active.signal.aborted) { setNetwork(true); misses++; }
      } finally {
        abort = undefined;
        schedule(Math.min(30000, 5000 * 2 ** Math.min(misses, 3)));
      }
    }
    const wake = () => {
      if (document.hidden) { window.clearTimeout(timer); abort?.abort(); }
      else schedule(0);
    };
    document.addEventListener("visibilitychange", wake);
    window.addEventListener("online", wake);
    schedule(date === initial.date && !cycle ? 5000 : 0);
    return () => { stop = true; abort?.abort(); window.clearTimeout(timer); document.removeEventListener("visibilitychange", wake); window.removeEventListener("online", wake); };
  }, [date, initial.date, cycle]);

  function show(next: string) {
    setDate(next);
    setSelection(next);
    const url = new URL(window.location.href);
    url.searchParams.set("date", next);
    window.history.replaceState(null, "", url);
  }

  function offset(days: number) {
    const value = new Date(date + "T00:00:00Z");
    if (Number.isFinite(+value)) show(new Date(+value + DAY * days).toISOString().slice(0, 10));
  }

  const operate: Operate = async (action, body) => {
    const result = await staffRequest("/api/staff/operations", { action, ...body });
    setCycle((value) => value + 1);
    return result;
  };

  function position(value: string) {
    return Math.min(1440, Math.max(0, Math.floor((Date.parse(value) - Date.parse(data.start)) / MINUTE))) + 1;
  }

  const today = localParts(new Date(data.now));
  const events = data.rooms.flatMap((room) => room.occupancies.map((event) => ({ ...event, roomCode: room.code, roomId: room.id })));

  return <>
    {!cleanOnly && <form className="date-filter" action="/admin" onSubmit={(event) => { event.preventDefault(); if (selection) show(selection); }}>
      <button className="text-link" type="button" onClick={() => offset(-1)}>← Ngày trước</button>
      <label>Ngày hiển thị · GMT+7<input type="date" name="date" value={selection} onChange={(event) => setSelection(event.target.value)} required /></label>
      <button className="button">Xem lịch</button>
      <button className="text-link" type="button" onClick={() => offset(1)}>Ngày sau →</button>
    </form>}
    {network && <p role="status" className="notice">Chưa kết nối lại. Lịch đang hiển thị lần cập nhật gần nhất.</p>}
    {!cleanOnly && <>
      <section className="timeline" aria-label="Lịch theo phòng" aria-busy={data.date !== date} tabIndex={0}>
        <div className="timeline-grid">
          <div className="timeline-row"><div /><div className="timeline-hours">
            {Array.from({ length: 12 }, (_, index) => <span key={index}>{String(index * 2).padStart(2, "0")}:00</span>)}
          </div></div>
          {data.rooms.map((room) => <div className="timeline-row" key={room.id}>
            <strong className="timeline-room">{room.code}</strong>
            <div className="timeline-track">
              {today.date === data.date && <span className="calendar-now" style={{ gridColumn: position(data.now), gridRow: 1 }} title={"Hiện tại " + today.time} />}
              {room.occupancies.flatMap((event) => {
                const start = position(event.startAt), end = position(event.endAt), blocked = position(event.blockedTo);
                return [
                  end > start && <a key={event.id} className={"timeline-event " + (event.kind === "BOOKING" ? "paid" : event.kind === "MAINTENANCE" ? "maintenance" : "held")}
                    style={{ gridColumn: start + " / " + end, gridRow: 1 }} href={"#event-" + event.id}>{eventLabel(event)}</a>,
                  blocked > end && <a key={event.id + "-buffer"} className="timeline-event cleaning" style={{ gridColumn: end + " / " + blocked, gridRow: 1 }}
                    href={"#event-" + event.id} aria-label={"Đệm dọn phòng " + room.code}>Đệm dọn</a>,
                ];
              })}
            </div>
          </div>)}
        </div>
      </section>
      <div className="staff-quick">
        <details><summary>Nhập đơn hộ</summary>
          <ManualHold rooms={data.roomList} date={date} send={(body) => operate("phone-booking", body)} />
        </details>
        <details><summary>Chặn lịch bảo trì</summary>
          <StaffForm label="Lưu khoảng bảo trì" send={(form) => operate("maintenance", Object.fromEntries(form))}>
            <RoomPicker rooms={data.roomList} />
            <label>Ngày bắt đầu<input name="date" type="date" defaultValue={date} required /></label>
            <label>Giờ bắt đầu<input name="from" type="time" defaultValue="12:00" required /></label>
            <label>Ngày kết thúc<input name="toDate" type="date" defaultValue={date} required /></label>
            <label>Giờ kết thúc<input name="to" type="time" defaultValue="13:00" required /></label>
            <label>Lý do<input name="reason" minLength={3} required /></label>
          </StaffForm>
        </details>
      </div>
      <section className="admin-bookings">
        <h2>Chi tiết trong ngày</h2>
        {events.length ? <ul>{events.map((event) => <li key={event.id} id={"event-" + event.id}>
          <strong>{event.roomCode} · {eventLabel(event)}</strong> · {timeLabel(event.startAt, "vi")} → {timeLabel(event.endAt, "vi")}
          {event.booking && <div>{event.booking.guestName} · {money(event.booking.amount, "vi")} · <code>{event.booking.id}</code></div>}
          <BookingTools event={event} date={date} roomId={event.roomId} rooms={data.roomList} operate={operate} owner={data.role === "OWNER"}
            accessMode={data.accessMode} refresh={() => setCycle((value) => value + 1)} />
        </li>)}</ul> : <p>Chưa có lượt giữ hoặc đặt trong ngày này.</p>}
        {data.exceptions.length > 0 && <><h3>Ngoại lệ cần xử lý</h3><ul>{data.exceptions.map((item) => <li key={item.id}>
          {item.room.code} · {item.cancellation ? item.cancellation.reason : "Đang ở quá giờ"} · {item.id}
          {!item.cancellation && item.stayStatus === "IN_HOUSE" && <StaffForm label="Xác nhận trả phòng" send={() => operate("check-out", { id: item.id, version: item.version })} />}
          {data.role === "OWNER" && <CancellationTools item={item} operate={operate} />}
        </li>)}</ul></>}
      </section>
    </>}
    <section className="admin-bookings">
      <h2>Dọn phòng</h2>
      {!data.tasks.length && <p>Chưa có phòng cần xử lý trong lịch.</p>}
      <ul>{data.tasks.map((task) => <li key={task.id}>
        <strong>Phòng {data.roomList.find((room) => room.id === task.roomId)?.code ?? task.roomId}</strong> · {timeLabel(task.dueAt, "vi")} · {task.status === "DIRTY" ? "Chờ dọn" : task.status === "CLEANING" ? "Đang dọn" : "Sẵn sàng"}
        {task.status !== "READY" && +new Date(task.dueAt) <= +new Date(data.now) && " · Quá giờ"}
        {task.status !== "READY" && <StaffForm label={task.status === "DIRTY" ? "Bắt đầu dọn" : "Xác nhận sẵn sàng"}
          send={() => operate("cleaning", { id: task.id, version: task.version, status: task.status === "DIRTY" ? "CLEANING" : "READY" })} />}
      </li>)}</ul>
    </section>
  </>;
}
