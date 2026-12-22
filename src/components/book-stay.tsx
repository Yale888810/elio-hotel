"use client";

import { useState } from "react";
import { BookingDetails } from "./booking-details";
import { HoldForm } from "./hold-form";
import { StayForm } from "./stay-form";
import { useLiveStay } from "./use-live-stay";
import { errorMessage, message, type Locale } from "@/lib/locale";
import { bookingOption, type StayConfig } from "@/modules/catalog/settings";
import type { InitialSearch } from "@/modules/booking/search";
import { timeLabel } from "@/modules/booking/time";

export function BookStay({ locale, configs, initial, roomId, preview }: { locale: Locale; configs: StayConfig[]; initial: InitialSearch; roomId: string; preview: boolean }) {
  const live = useLiveStay(initial, configs);
  const initialRoom = initial.result?.rooms.find((room) => room.id === roomId);
  const [selected, setSelected] = useState(roomId);
  const [voucherText, setVoucherText] = useState("");
  const [discount, setDiscount] = useState<{ code: string; key: string; amount: number; baseAmount: number; surcharge: number; discount: number }>();
  const [voucherBusy, setVoucherBusy] = useState(false);
  const [voucherError, setVoucherError] = useState("");
  const [edit, setEdit] = useState(false);
  const [accepted, setAccepted] = useState({ key: live.key, amount: initialRoom?.amount });
  const combo = (bookingOption(live.stay.package)?.slots.length ?? 0) > 1;
  const room = live.result?.rooms.find((item) => item.id === selected);
  const t = (vi: string, en: string) => message(locale, vi, en);
  const needsPriceAcceptance = accepted.key === live.key && accepted.amount !== room?.amount;

  const key = live.key + ":" + selected + ":" + room?.amount;
  const applied = discount?.key === key ? discount : undefined;

  async function applyVoucher() {
    setVoucherBusy(true);
    setVoucherError("");
    try {
      const response = await fetch("/api/quotes", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ ...live.stay, roomId: selected, voucher: voucherText }),
      });
      const quote = await response.json();
      if (!response.ok) throw new Error(quote.code);
      setDiscount({ ...quote, code: voucherText.trim().toUpperCase(), key });
    } catch (error) {
      setVoucherError(errorMessage(locale, error instanceof Error ? error.message : ""));
    } finally {
      setVoucherBusy(false);
    }
  }

  function changeRoom(id: string) {
    setSelected(id);
    const url = new URL(window.location.href);
    url.searchParams.set("roomId", id);
    window.history.replaceState(null, "", url);
    setAccepted({ key: live.key, amount: live.result?.rooms.find((item) => item.id === id)?.amount });
  }

  return <div className="review-stay">
    {!combo && <button className="text-link edit-stay-toggle" type="button" aria-expanded={edit} onClick={() => setEdit((value) => !value)}>
      {edit ? t("Đóng chọn thời gian", "Close time selection") : t("Chỉnh thời gian", "Edit time")}
    </button>}
    {edit && !combo && <div className="inline-search"><StayForm locale={locale} configs={configs} stay={live.stay} action={"/" + locale + "/book"}
      roomId={selected} now={live.now} change={live.choose}
      label={t("Xong", "Done")} submit={() => setEdit(false)} /></div>}
    <div className="checkout-layout">
      <div className="review-summary" aria-busy={live.pending}>
        {room && live.result && room.amount !== null && <BookingDetails locale={locale} detail={{
          roomName: room.name, roomCode: room.code, startAt: live.result.startAt, endAt: live.result.endAt, amount: applied?.amount ?? room.amount,
          baseAmount: applied?.baseAmount ?? room.baseAmount ?? undefined, surcharge: applied?.surcharge ?? room.surcharge, discount: applied?.discount ?? room.discount,
          combo,
          image: room.imageId ? "/api/room-images/" + room.imageId : room.type === "serein" ? "/images/serein.webp" : room.type === "lumiere" ? "/images/lumiere.webp" : null,
        }} />}
        {live.pending && <p role="status">{t("Đang kiểm tra giá và phòng…", "Checking price and availability…")}</p>}
        {live.issue && <p role="alert">{errorMessage(locale, live.issue)} <button className="text-link" type="button" onClick={live.retry}>{t("Thử lại", "Retry")}</button></p>}
        {!live.endAt && <p role="status">{t("Vui lòng chọn ngày và giờ hợp lệ.", "Choose a valid arrival date and time.")}</p>}
        {live.ready && room && !room.available && <div className="notice">
          <p role="status">{errorMessage(locale, "ROOM_UNAVAILABLE")}</p>
          {room.nextOpening && <button className="text-link" type="button" onClick={() => {
            live.choose({ ...live.stay, date: room.nextOpening!.date, time: room.nextOpening!.time });
          }}>{t("Chọn giờ gần nhất", "Choose next opening")} · {timeLabel(room.nextOpening.startAt, locale)}</button>}
          {live.result?.rooms.filter((item) => item.type === room.type && item.available).map((item) =>
            <button className="text-link" type="button" key={item.id} onClick={() => changeRoom(item.id)}>
              {t("Chọn phòng", "Choose room")} {item.code}</button>)}
        </div>}
        {live.ready && room?.available && needsPriceAcceptance && <div className="notice">
          <p>{t("Vui lòng xác nhận tổng giá mới phía trên.", "Please confirm the updated total above.")}</p>
          <button type="button" className="button" onClick={() => {
            setAccepted({ key: live.key, amount: room.amount });
          }}>{t("Xác nhận giá mới", "Accept updated price")}</button>
        </div>}
        {!combo && live.ready && room?.available && <div className="voucher-entry">
          <label>{t("Mã voucher", "Voucher code")} <input maxLength={24} value={voucherText} onChange={(event) => setVoucherText(event.target.value)} /></label>
          <button type="button" className="text-link" disabled={voucherBusy || voucherText.trim().length < 3} onClick={() => void applyVoucher()}>{t("Áp dụng", "Apply")}</button>
          {applied && <button type="button" className="text-link" onClick={() => setDiscount(undefined)}>{t("Bỏ voucher", "Remove voucher")}</button>}
          {voucherError && <p role="alert">{voucherError}</p>}
        </div>}
      </div>
      <HoldForm locale={locale} preview={preview} intent={{ ...live.stay, roomId: selected }} amount={applied?.amount ?? room?.amount ?? 0} voucher={applied?.code}
        disabled={!live.ready || !room?.available || needsPriceAcceptance || voucherBusy}
        onConflict={() => { setDiscount(undefined); live.retry(); }} />
    </div>
  </div>;
}
