"use client";

import { useState, type FormEvent, type ReactNode } from "react";
import { BOOKING_SLOTS, bookingSlot } from "@/modules/catalog/settings";
import { errorMessage } from "@/lib/locale";

export function field(form: FormData, name: string) {
  return String(form.get(name) ?? "");
}

export function StaffForm({ children, send, label = "Lưu", resetOnSuccess }: {
  children?: ReactNode; send: (form: FormData) => Promise<unknown>; label?: string; resetOnSuccess?: boolean;
}) {
  const [working, setWorking] = useState(false);
  const [result, setResult] = useState("");
  const [failed, setFailed] = useState(false);

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (working) return;
    const element = event.currentTarget;
    const form = new FormData(element);
    setWorking(true); setFailed(false); setResult("");
    try {
      const output = await send(form) as { code?: string } | undefined;
      if (resetOnSuccess) element.reset();
      setResult(output?.code ? "Mã dùng một lần · " + output.code : "Đã lưu.");
    } catch (error) {
      setFailed(true);
      setResult(errorMessage("vi", error instanceof Error ? error.message : ""));
    } finally {
      setWorking(false);
    }
  }

  return <form className="staff-form" onSubmit={submit}>
    {children}
    <button className="button" type="submit" disabled={working} aria-busy={working}>{working && <span className="button-spinner" aria-hidden />}{working ? "Đang lưu…" : label}</button>
    {result && <p role={failed ? "alert" : "status"} className={failed ? "notice" : "staff-feedback"}>{result}</p>}
  </form>;
}

export async function staffRequest(path: string, body?: object, method = "POST") {
  let response: Response;
  try {
    response = await fetch(path, body ? { method, headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) } : { cache: "no-store" });
  } catch {
    throw new Error("NETWORK");
  }
  const result = await response.json();
  if (!response.ok) throw new Error(result.code ?? "SERVER_ERROR");
  return result;
}

export function RoomPicker({ rooms, initial }: { rooms: { id: string; code: string }[]; initial?: string }) {
  return <label>Phòng<select name="roomId" defaultValue={initial} required>
    {rooms.map((room) => <option key={room.id} value={room.id}>{room.code}</option>)}
  </select></label>;
}

export function StayInputs({ date, code = "AFTERNOON" }: { date: string; time?: string; code?: string }) {
  return <>
    <label>Ngày đến<input name="date" type="date" defaultValue={date} required /></label>
    <label>Khung giờ<select name="package" defaultValue={bookingSlot(code)?.code ?? "AFTERNOON"}>
      {BOOKING_SLOTS.map((slot) => <option key={slot.code} value={slot.code}>{slot.time}–{slot.end} {slot.code === "OVERNIGHT" ? "hôm sau" : ""}</option>)}
    </select></label>
  </>;
}

export function formStay(form: FormData) {
  return { date: field(form, "date"), time: bookingSlot(field(form, "package"))?.time ?? "", package: field(form, "package") };
}
