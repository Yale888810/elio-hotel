"use client";

import { useState } from "react";
import { money } from "@/modules/pricing/pricing";
import { field, formStay, RoomPicker, StaffForm, staffRequest, StayInputs } from "./forms";
import { errorMessage } from "@/lib/locale";

export function ManualHold({ rooms, date, send }: { rooms: { id: string; code: string }[]; date: string; send: (body: object) => Promise<unknown> }) {
  const [quote, setQuote] = useState<{ key: string; amount: number }>();
  const [issue, setIssue] = useState("");
  async function preview(form: FormData) {
    setIssue("");
    try {
      const stay = { ...formStay(form), roomId: field(form, "roomId") };
      const result = await staffRequest("/api/quotes", stay);
      setQuote({ key: JSON.stringify(stay), amount: result.amount });
    } catch (error) {
      setQuote(undefined);
      setIssue(errorMessage("vi", error instanceof Error ? error.message : ""));
    }
  }
  return <StaffForm label="Giữ phòng cho khách" send={async (form) => {
    const stay = { ...formStay(form), roomId: field(form, "roomId") };
    if (!quote || quote.key !== JSON.stringify(stay)) throw new Error("QUOTE_CHANGED");
    await send({
      source: field(form, "source"), key: crypto.randomUUID(),
      request: { ...stay, phone: field(form, "phone"), name: field(form, "name"), recoveryEmail: field(form, "email") || undefined,
        expectedAmount: quote.amount, acceptedPolicy: form.get("consent") === "on" },
    });
  }}>
    <RoomPicker rooms={rooms} /><StayInputs date={date} />
    <label>Nguồn<select name="source"><option value="PHONE">Điện thoại</option><option value="ZALO">Zalo</option><option value="FACEBOOK">Facebook</option></select></label>
    <label>Tên khách<input name="name" required minLength={2} /></label><label>Số điện thoại<input name="phone" type="tel" required /></label>
    <label>Email khôi phục<input name="email" type="email" /></label>
    <button className="text-link" type="button" onClick={(event) => { if (event.currentTarget.form) void preview(new FormData(event.currentTarget.form)); }}>Kiểm tra giá</button>
    {quote && <output className="notice" role="status">Giá toàn kỳ {money(quote.amount, "vi")}</output>}
    {issue && <p role="alert" className="notice">{issue}</p>}
    <label className="check-row"><input type="checkbox" name="consent" required /> Khách đồng ý giá và điều khoản</label>
  </StaffForm>;
}
