"use client";

import { BOOKING_SLOTS, bookingSlot } from "@/modules/catalog/settings";
import { useState } from "react";
import { errorMessage } from "@/lib/locale";
import type { ownerConfig, previewRate } from "@/modules/operations/config";
import type { report } from "@/modules/operations/report";
import { money } from "@/modules/pricing/pricing";
import { field, RoomPicker, StaffForm, staffRequest } from "./forms";

type Settings = Awaited<ReturnType<typeof ownerConfig>>;

function RateEditor({ types, date, save }: { types: Settings["branch"]["roomTypes"]; date: string; save: (change: object) => Promise<void> }) {
  const [preview, setPreview] = useState<Awaited<ReturnType<typeof previewRate>>>();
  const [issue, setIssue] = useState("");
  const [loading, setLoading] = useState(false);
  const [rule, setRule] = useState("DATE");
  function change(form: FormData) {
    return { kind: "rate", roomTypeId: field(form, "type"), package: field(form, "package"),
      rule: field(form, "rule"), date: field(form, "date") || undefined, amount: Number(field(form, "amount")) };
  }

  async function quote(form: HTMLFormElement) {
    if (!form.reportValidity() || loading) return;
    const data = new FormData(form);
    setLoading(true);
    setPreview(undefined);
    setIssue("");
    try {
      const proposed = change(data);
      const previewDate = proposed.rule === "DATE" ? proposed.date : field(data, "previewDate");
      setPreview(await staffRequest("/api/staff/config", { change: proposed, previewDate }));
    } catch (error) {
      setIssue(errorMessage("vi", error instanceof Error ? error.message : ""));
    } finally {
      setLoading(false);
    }
  }

  return <StaffForm label="Lưu mức giá" send={async (form) => { await save(change(form)); setPreview(undefined); setIssue(""); }}>
    <label>Hạng phòng<select name="type">{types.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
    <label>Gói<select name="package">{BOOKING_SLOTS.map((slot) => <option key={slot.code} value={slot.code}>{slot.vi}</option>)}</select></label>
    <label>Quy tắc<select name="rule" value={rule} onChange={(event) => { setRule(event.target.value); setPreview(undefined); }}>
      <option value="DATE">Ngày cụ thể</option><option value="BASE">Giá thường</option><option value="WEEKEND">Cuối tuần</option>
    </select></label>
    {rule === "DATE" ? <label key="rate-date">Ngày áp dụng<input name="date" type="date" required /></label>
      : <label key="preview-date">Ngày xem trước<input name="previewDate" type="date" defaultValue={date} required /></label>}
    <label>Giá mới (đ)<input name="amount" type="number" min="1" required /></label>
    <button type="button" className="text-link" disabled={loading}
      onClick={(event) => { if (event.currentTarget.form) void quote(event.currentTarget.form); }}>{loading ? "Đang tính…" : "Xem giá trước khi lưu"}</button>
    {preview && <output className="notice" role="status">
      {preview.date.split("-").reverse().join("/")} · {preview.current === null ? "Chưa có giá" : money(preview.current, "vi")} → {preview.next === null ? "Chưa có giá" : money(preview.next, "vi")} (gồm phụ thu).
      {!preview.applies && " Ngày này dùng quy tắc khác."}
      {preview.reserved > 0 && " " + preview.reserved + " đơn đã giữ giá trong ngày."}
    </output>}
    {issue && <p className="notice" role="alert">{issue}</p>}
  </StaffForm>;
}

export function OwnerConsole({ initial, date }: { initial: Settings; date: string }) {
  const [data, setData] = useState(initial);
  const [summary, setSummary] = useState<Awaited<ReturnType<typeof report>>>();
  async function reload() {
    setData(await staffRequest("/api/staff/config"));
  }

  async function save(change: object) {
    await staffRequest("/api/staff/config", { revision: data.branch.policyRevision, change }, "PATCH");
    await reload();
  }

  async function send(path: string, body: object) {
    const answer = await staffRequest(path, body);
    await reload();
    return answer;
  }

  const branch = data.branch;
  return <section className="owner-console">
    <h2>Quản lý khách sạn</h2>
    <div className="staff-quick">
      <details><summary>Cấu hình lưu trú</summary>
        <StaffForm send={(f) => save({ kind: "hotel", buffer: Number(field(f, "buffer")), horizon: Number(field(f, "horizon")),
          phone: branch.contactPhone ?? "", email: branch.contactEmail ?? "", policyVi: field(f, "vi"), policyEn: field(f, "en") })}>
          <label>Đệm dọn (phút)<input name="buffer" type="number" min="0" max="180" defaultValue={branch.cleaningBufferMinutes} required /></label>
          <label>Ngày đặt trước tối đa<input name="horizon" type="number" min="1" max="30" defaultValue={Math.min(30, branch.horizonDays)} required /></label>
          <label>Chính sách VI<textarea name="vi" defaultValue={branch.policyVi ?? ""} maxLength={4000} /></label>
          <label>Chính sách EN<textarea name="en" defaultValue={branch.policyEn ?? ""} maxLength={4000} /></label>
        </StaffForm>
      </details>
      <details><summary>Kênh liên hệ</summary>
        <StaffForm label="Lưu kênh liên hệ" send={(f) => save({ kind: "contact", phone: field(f, "phone"), email: field(f, "email"),
          address: field(f, "address"), facebook: field(f, "facebook"), messenger: field(f, "messenger"),
          zalo: field(f, "zalo"), maps: field(f, "maps") })}>
          <label>Hotline<input name="phone" type="tel" maxLength={32} defaultValue={branch.contactPhone ?? ""} /></label>
          <label>Email<input name="email" type="email" maxLength={254} defaultValue={branch.contactEmail ?? ""} /></label>
          <label>Địa chỉ<input name="address" maxLength={240} defaultValue={branch.contactAddress ?? ""} /></label>
          <label>Facebook<input name="facebook" type="url" maxLength={500} defaultValue={branch.contactFacebook ?? ""} /></label>
          <label>Messenger<input name="messenger" type="url" maxLength={500} defaultValue={branch.contactMessenger ?? ""} /></label>
          <label>Zalo<input name="zalo" type="url" maxLength={500} defaultValue={branch.contactZalo ?? ""} /></label>
          <label>Google Maps<input name="maps" type="url" maxLength={500} defaultValue={branch.contactMaps ?? ""} /></label>
        </StaffForm>
      </details>
      <details><summary>Gói, giá và phụ thu</summary>
        <ul className="staff-list">{branch.roomTypes.flatMap((item) => item.rates.map((rate) =>
          <li key={rate.id}>{item.name} · {bookingSlot(rate.package)?.vi ?? (rate.package === "SHORT" ? "Gói ngắn cũ" : "Gói dài cũ")} · {rate.kind === "DATE" ? String(rate.date).slice(0, 10) : rate.kind === "BASE" ? "Thường" : "Cuối tuần"} · {money(rate.amount, "vi")}</li>))}</ul>
        <RateEditor types={branch.roomTypes} date={date} save={save} />
        {data.surcharge.map((item) => <p key={String(item.date)}>{String(item.date).slice(0, 10)} · {money(item.amount, "vi")}</p>)}
        <StaffForm label="Lưu phụ thu" send={(f) => save({ kind: "surcharge", date: field(f, "date"), amount: Number(field(f, "amount")) })}>
          <label>Ngày phụ thu<input name="date" type="date" required /></label>
          <label>Phụ thu (đ)<input name="amount" type="number" min="0" required /></label>
        </StaffForm>
      </details>
      <details><summary>Hạng, phòng và ảnh</summary>
        {branch.roomTypes.map((item) => <details key={item.id}><summary>{item.name}</summary>
          <StaffForm send={(f) => save({ kind: "type", roomTypeId: item.id, name: field(f, "name"), vi: field(f, "vi"), en: field(f, "en"),
            amenitiesVi: field(f, "amenitiesVi"), amenitiesEn: field(f, "amenitiesEn") })}>
            <label>Tên hạng<input name="name" defaultValue={item.name} required /></label>
            <label>Mô tả VI<textarea name="vi" defaultValue={item.descriptionVi ?? ""} /></label>
            <label>Mô tả EN<textarea name="en" defaultValue={item.descriptionEn ?? ""} /></label>
            <label>Tiện nghi VI, phân cách dấu phẩy<input name="amenitiesVi" defaultValue={item.amenitiesVi.join(", ")} /></label>
            <label>Tiện nghi EN, phân cách dấu phẩy<input name="amenitiesEn" defaultValue={item.amenitiesEn.join(", ")} /></label>
          </StaffForm>
        </details>)}
        {branch.rooms.map((item) => <details key={item.id}><summary>Phòng {item.code}</summary>
          <StaffForm send={(f) => save({ kind: "room", roomId: item.id, code: field(f, "code"), enabled: f.get("enabled") === "on" })}>
            <label>Mã phòng<input name="code" required defaultValue={item.code} /></label>
            <label className="check-row"><input name="enabled" type="checkbox" defaultChecked={item.enabled} /> Mở tìm phòng</label>
          </StaffForm>
          {item.images.map((photo) => <StaffForm key={photo.id} label={photo.cover ? "Đặt lại ảnh bìa" : "Chọn làm ảnh bìa"} send={() => send("/api/staff/photos", { id: photo.id })}>
            <a className="text-link" href={"/api/room-images/" + photo.id} target="_blank">{photo.altVi || "Xem ảnh phòng"}</a>
          </StaffForm>)}
        </details>)}
        <StaffForm label="Tải ảnh lên" send={async (form) => {
          const result = await fetch("/api/staff/photos", { method: "POST", body: form });
          if (!result.ok) throw new Error((await result.json()).code ?? "SERVER_ERROR");
          await reload();
        }}>
          <RoomPicker rooms={branch.rooms} />
          <label>Ảnh JPEG, PNG hoặc WebP<input type="file" name="photo" accept="image/jpeg,image/png,image/webp" required /></label>
          <label>Chú thích VI<input name="altVi" maxLength={160} /></label>
          <label>Chú thích EN<input name="altEn" maxLength={160} /></label>
          <label className="check-row"><input name="cover" type="checkbox" /> Làm ảnh bìa</label>
        </StaffForm>
      </details>
      <details><summary>Voucher</summary>
        {data.vouchers.map((item) => <p key={item.code}>{item.code} · {money(item.amount, "vi")} · {item.enabled ? "Đang bật" : "Đã tắt"}</p>)}
        <div id="admin-vouchers" className="admin-jump">
        <StaffForm label="Lưu voucher" send={(f) => save({ kind: "voucher", code: field(f, "code").toUpperCase(), amount: Number(field(f, "amount")),
          maxUses: Number(field(f, "maximum")), starts: field(f, "starts"), ends: field(f, "ends"), package: field(f, "package") || undefined,
          roomTypeId: field(f, "roomTypeId") || undefined, enabled: f.get("enabled") === "on" })}>
          <label>Mã<input name="code" minLength={3} maxLength={24} required /></label>
          <label>Mức giảm (đ)<input name="amount" type="number" min="1" required /></label>
          <label>Số lượt tối đa<input name="maximum" type="number" min="1" required /></label>
          <label>Ngày đầu<input type="date" name="starts" required /></label>
          <label>Ngày cuối<input type="date" name="ends" required /></label>
          <label>Gói<select name="package"><option value="">Tất cả</option>{BOOKING_SLOTS.map((slot) => <option key={slot.code} value={slot.code}>{slot.vi}</option>)}</select></label>
          <label>Hạng<select name="roomTypeId"><option value="">Tất cả</option>{branch.roomTypes.map((item) => <option key={item.id} value={item.id}>{item.name}</option>)}</select></label>
          <label className="check-row"><input type="checkbox" name="enabled" defaultChecked /> Bật voucher</label>
        </StaffForm>
        </div>
      </details>
      <details><summary>Nhân viên</summary>
        <ul className="staff-list">{data.staff.map((member) => <li key={member.id}>{member.username} · {member.role} · {member.enabled ? "Đang bật" : "Đã tắt"}
          {member.role !== "OWNER" && <StaffForm label={member.enabled ? "Tắt quyền đăng nhập" : "Bật tài khoản"} send={() =>
            send("/api/staff/accounts", { action: "enable", id: member.id, enabled: !member.enabled })} />}</li>)}</ul>
        <StaffForm label="Tạo tài khoản" send={(f) => send("/api/staff/accounts", { action: "create", username: field(f, "username"), role: field(f, "role"), password: field(f, "password") })}>
          <label>Tên đăng nhập<input name="username" minLength={3} required /></label>
          <label>Quyền<select name="role"><option value="HOUSEKEEPING">Dọn phòng</option><option value="MANAGER">Quản lý</option><option value="OWNER">Chủ</option></select></label>
          <label>Mật khẩu<input name="password" type="password" minLength={14} autoComplete="new-password" required /></label>
        </StaffForm>
      </details>
      <details><summary>Đối soát và báo cáo</summary>
        <div id="admin-payment-review" className="admin-jump">
        <StaffForm label="Xem báo cáo" send={async (f) => {
          setSummary(await staffRequest("/api/staff/report?" + new URLSearchParams({ date: field(f, "date"), period: field(f, "period") })));
        }}>
          <label>Ngày trong kỳ<input type="date" name="date" defaultValue={date} required /></label>
          <label>Kỳ báo cáo<select name="period"><option value="day">Ngày</option><option value="month">Tháng</option><option value="year">Năm</option></select></label>
        </StaffForm>
        {summary && <dl className="staff-list">
          <dt>Đã thu</dt><dd>{money(summary.collected, "vi")}</dd><dt>Đã hoàn</dt><dd>{money(summary.refunded, "vi")}</dd>
          <dt>Thực thu</dt><dd>{money(summary.net, "vi")}</dd><dt>Đơn đang chờ</dt><dd>{summary.holds}</dd>
          <dt>Công suất bán</dt><dd>{summary.occupancy === null ? "—" : summary.occupancy + "%"}</dd><dt>Thu thử nghiệm</dt><dd>{money(summary.mockCollected, "vi")}</dd>
        </dl>}
        <button type="button" className="text-link" onClick={() => void reload()}>Làm mới đối soát</button>
        {data.pancakeOrders.length > 0 && <details>
          <summary>Đơn Pancake gần đây</summary>
          <ul className="staff-list">{data.pancakeOrders.map((order) => <li key={order.bookingId}>
            <strong>{order.orderId ?? "Đang xác minh đơn POS"}</strong> · {money(order.amount, "vi")} · {
              { HELD: "Đang giữ", PAID: "Đã thanh toán", EXPIRED: "Hết hạn", CANCELLED: "Đã hủy" }[order.booking.status]
            }{order.booking.environment === "TEST" && " · Thử nghiệm"}
            <small className="break-all"> · ELIO {order.bookingId}</small>
          </li>)}</ul>
        </details>}
        {data.review.length ? <ul className="staff-list">{data.review.map((event) => <li key={event.id}>
          {event.provider} · {event.transaction} · {event.reason} · {money(event.amount, "vi")}
          {event.bookingId && <small className="break-all"> · ELIO {event.bookingId}</small>}
          <StaffForm label="Ghi kết quả đối soát" send={(f) => send("/api/staff/operations", {
            action: "resolve-payment-review", id: event.id, reason: field(f, "reason"),
          })}><label>Kết quả và mã tham chiếu<input name="reason" required minLength={3} /></label></StaffForm>
        </li>)}</ul> : <p>Hàng đợi đối soát trống.</p>}
        </div>
      </details>
    </div>
  </section>;
}
