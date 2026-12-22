# Nghiệm thu tích hợp SePay · ELIO HOTEL

## Quyết định hiện tại

Luồng SePay đã được chuẩn bị cho đối soát đặt phòng đồng giá bằng mã riêng. Vòng nghiệm thu trên máy dùng dữ liệu giả trong PostgreSQL `_test`. Môi trường production vẫn đóng nhận đặt và SePay live chờ người phụ trách tài khoản kiểm tra. Báo cáo này chỉ dùng tên biến môi trường để trao đổi cấu hình.

## Kịch bản thử trên máy

```powershell
npm.cmd run db:test:prepare
$env:ELIO_E2E_MODE = 'sepay'
try { npm.cmd run test:e2e } finally { Remove-Item Env:ELIO_E2E_MODE }
```

Playwright khởi động web trên localhost với DB thử, xác thực HMAC qua endpoint webhook thực, rồi chạy worker với bộ khóa mô phỏng. Checkout phải ẩn QR và hiển thị nhãn thử nghiệm. Trình duyệt khách không thao tác nút giả lập thanh toán. Trạng thái đổi qua polling sau khi SePay giả lập được xử lý. [Mã kiểm thử](../tests/e2e/sepay.spec.ts)

| Tình huống | Kỳ vọng tại checkout và DB |
|---|---|
| HMAC sai | HTTP 401. Không ghi sự kiện và không đổi trạng thái đơn. |
| Đúng chữ ký nhưng sai số tiền | HTTP 200 sau khi ghi hàng chờ đối soát với lý do `AMOUNT_MISMATCH`. Đơn giữ nguyên. |
| Bỏ mã thanh toán | Thêm một bản ghi `MISSING_PAYMENT_CODE` vào hàng chờ. Không suy luận đơn từ số tiền. |
| Đơn đã quá giờ giữ | Ghi `HOLD_EXPIRED`. Giải phóng lịch giữ nếu đã tới hạn và không khôi phục đơn. |
| Nhận đúng tiền hai lần gửi cùng một ID | Có một khoản thu, một bản ghi sự kiện, và các lần gửi lặp nhận ACK. Đơn khác có cùng số tiền vẫn chưa thanh toán. |
| Khách đã trả tiền, chưa xác minh | Giao diện tự hiện xác nhận đặt phòng. PIN vẫn ẩn. |
| Nhân viên xác minh và tới khung nhận phòng | Worker tạo mã thử. Trang checkout tự hiển thị mã có nhãn thử nghiệm. Phiên không có quyền nhận HTTP 404 khi đọc đơn. |

## Kết quả chạy trên Windows

Cả Chromium và Firefox đều đạt bài kiểm thử trên SHA code `fd2bbd437b48524a4964b02d4de16560a08c2c4d`. Kiểm tra số hàng xác nhận chỉ ghi một khoản thu cho lần gửi lặp. Mã nhận phòng được che trong ảnh đính kèm checklist review.

| Lần đo | ACK webhook → checkout xác nhận | Worker bắt đầu sau xác minh → checkout hiện PIN thử |
|---|---:|---:|
| Chromium | 3.988 ms | 1.864 ms |
| Firefox | 4.196 ms | 967 ms |

Độ trễ là số đo trên localhost. Playwright lấy mốc đầu sau khi webhook trả ACK và mốc cuối lúc trang khách hiển thị nội dung. Mốc PIN tính từ lúc khởi động worker sau khi nhân viên đã xác minh và fixture ở trong khung giờ nhận phòng.

## Người phụ trách tài khoản cần xác nhận

1. Loại tài khoản VPBank dùng nhận tiền, tài khoản chính hoặc VA. Lưu thông tin trong kho cấu hình được bảo vệ. Xác nhận tài khoản nào xuất hiện trong webhook, VA có nằm ở `subAccount` và số nào phải đi vào QR.
2. Chế độ xác thực webhook. Ưu tiên HMAC theo hợp đồng đã được cấp. Xác nhận tên header chữ ký, mốc timestamp, cách ký trên body thô và chính sách retry. Nếu dùng API Key theo hợp đồng, xác nhận tiền tố và cơ chế xoay secret.
3. Hai mẫu sự kiện được lọc từ sandbox gồm thanh toán thành công và giao dịch cần đối soát. Xác nhận bên gửi điền đúng trường `code` khi nội dung có mã đơn ELIO hoặc mã gia hạn ELIX. Kiểm tra mã đơn, mã giao dịch, chiều tiền, số tiền nguyên VND, giờ giao dịch và đầy đủ định danh người nhận.
4. Diễn tập hai đơn đồng giá, trùng giao dịch, chậm webhook, thiếu mã và sai tài khoản trên staging đã duyệt. Xem hàng chờ ở mục **Đối soát và báo cáo**. Chỉ bật live sau khi người phụ trách đối chiếu báo cáo ngân hàng và owner chấp thuận.
5. Chốt người xử lý đối soát và phương án manual khi nhà cung cấp gián đoạn. Người vận hành xác nhận tiền nhận độc lập trước khi ghi nhận. Ghi rõ cách xử lý tiền đến muộn hoặc chuyển thêm.

Biến dùng khi cấu hình `PAYMENT_PROVIDER`, `SEPAY_AUTH`, `SEPAY_WEBHOOK_SECRET`, `SEPAY_ACCOUNT_MATCH`, `SEPAY_EXPECTED_ACCOUNT`, `SEPAY_EXPECTED_SUBACCOUNT`, `SEPAY_QR_BANK`, `SEPAY_QR_ACCOUNT` và `SEPAY_LIVE_VERIFIED`. Chế độ `SEPAY_SIMULATION` chỉ dành cho máy dev trên loopback và DB kết thúc `_test`.

[Webhook SePay](https://docs.sepay.vn/tich-hop-webhooks.html) · [Cách xác thực](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc) · [Tài khoản và VA](https://developer.sepay.vn/vi/sepay-webhooks/tai-khoan-ngan-hang) · [Quy trình staging](../deploy/RUNBOOK.md)
