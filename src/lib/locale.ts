import { notFound } from "next/navigation";

export type Locale = "vi" | "en";
export type Query = Record<string, string | string[] | undefined>;

export function localeFrom(value: string): Locale {
  if (value !== "vi" && value !== "en") notFound();
  return value;
}

export function one(value: Query[string]) {
  return typeof value === "string" ? value : undefined;
}

export function message(locale: Locale, vi: string, en: string) {
  return locale === "vi" ? vi : en;
}

export function errorMessage(locale: Locale, code: string) {
  const messages: Record<string, [string, string]> = {
    NETWORK: ["Mất kết nối. Vui lòng thử lại.", "Connection lost. Please try again."],
    VERSION_CONFLICT: ["Dữ liệu vừa thay đổi. Hãy tải thông tin mới và kiểm tra lại.", "The record changed. Refresh and review again."],
    VOUCHER_UNAVAILABLE: ["Voucher đã hết hạn, hết lượt hoặc không áp dụng cho lựa chọn này.", "The voucher expired, reached its limit, or does not apply to this stay."],
    ORDER_CLOSED: ["Elio chưa mở nhận đặt phòng qua web.", "Online booking is currently closed."],
    RATE_LIMIT: ["Vui lòng đợi trước khi thử lại.", "Please wait before trying again."],
    INVALID_STATE: ["Thao tác không phù hợp với trạng thái hiện tại.", "This action is unavailable in the current state."],
    PIN_REUSED: ["Mã này đã được dùng. Hãy thiết lập và xác nhận một mã mới.", "This PIN has already been used. Set and verify a new code."],
    LOCK_REVOCATION_REQUIRED: ["Hãy thu hồi mã cũ trên khóa và xác nhận trước khi tiếp tục.", "Revoke the previous code on the lock and confirm before continuing."],
    PAYMENT_REVIEW: ["Giao dịch cần nhân viên đối soát.", "The payment needs staff review."],
    PAYMENT_UNAVAILABLE: ["Chưa mở được trang thanh toán. Thử lại hoặc liên hệ ELIO.", "The payment page is unavailable. Try again or contact ELIO."],
    PAYMENT_PENDING: ["Đơn đang chờ Pancake xác nhận. Nếu vẫn chưa có liên kết, hãy liên hệ ELIO.", "The payment order is awaiting Pancake. Contact ELIO if the link remains unavailable."],
    INVALID_INPUT: ["Vui lòng kiểm tra các thông tin đã nhập.", "Check the information you entered."],
    INVALID_START: ["Giờ nhận phòng đã qua hoặc nằm ngoài khung đặt. Hãy chọn giờ khác.", "This time has passed or is outside the booking window. Choose a different time."],
    NOT_FOUND: ["Không tìm thấy thông tin trong phiên này.", "We couldn't find these details in this session."],
    ROOM_UNAVAILABLE: ["Phòng đã có lịch trong khung giờ này. Vui lòng chọn lại.", "This room is taken at that time. Please choose another slot."],
    QUOTE_CHANGED: ["Giá đã thay đổi. Hãy tải lại báo giá trước khi giữ phòng.", "The price changed. Refresh your quote before holding the room."],
    HOLD_EXPIRED: ["Lượt giữ phòng đã hết hạn. Hãy tìm lại phòng trống.", "Your hold expired. Search for an available room again."],
    TOO_MANY_HOLDS: ["Đã có nhiều lượt giữ gần đây cho số này. Vui lòng thử lại sau.", "This phone number has several recent holds. Please try again later."],
    KEY_REUSED: ["Lượt gửi đã thay đổi. Hãy tải lại trang và thử lại.", "Your request changed. Reload the page and try again."],
  };
  const copy = messages[code] ?? ["Không thể hoàn tất. Vui lòng thử lại.", "We couldn't complete your request. Try again."];
  return copy[locale === "vi" ? 0 : 1];
}
