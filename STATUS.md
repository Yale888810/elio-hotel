# Trạng thái ELIO HOTEL

## Các mốc đã triển khai

| Mốc | Hiện trạng |
|---|---|
| Phase 1 · Đặt phòng local | Catalog năm phòng, bốn giá mẫu, giữ phòng và lịch PostgreSQL. Commit gốc `111b5be`. |
| Phase 2 · Trải nghiệm khách | Tìm phòng động, gói 5h/24h, trạng thái giữa hai khách, chọn phòng và xác nhận VI/EN. Mốc giao diện `02d6c01`. |
| Phase 3 · Vận hành | Đặt hộ Facebook/Zalo/điện thoại, lịch nhân viên, đổi phòng/giờ, bảo trì, dọn phòng, ảnh, cấu hình, tài khoản, báo cáo và tra cứu thiết bị mới trên local. |
| Phase 4 · Tiền và quyền vào phòng | SePay có adapter và đối soát đã test với dữ liệu giả. Có vận hành manual, tách test/live, hàng đợi quyền vào phòng, mô phỏng khóa local, voucher, gia hạn và sổ hoàn tiền. Luồng nhận phòng tại quầy dùng vai trò nhân viên. |
| Phase 5 · Nghiệm thu | Kiểm thử Windows, bản build production local, phương án sao lưu và cấu hình Compose. Kết quả theo SHA trong [REVIEW-HANDOFF.md](REVIEW-HANDOFF.md). |

## Local đang dùng

- [Trang khách VI](http://localhost:3000/vi), [trang khách EN](http://localhost:3000/en) và [quản trị](http://localhost:3000/admin).
- PostgreSQL 18.1 native chạy tại `127.0.0.1:55433`. Ba migration bổ sung đã áp dụng sau diễn tập restore vào database riêng. Giữ đủ năm phòng và nguyên số bản ghi đặt phòng, chiếm lịch và thanh toán. Seed chỉ dùng khi chuẩn bị DB thử.
- Worker hết hạn và xử lý hàng đợi đang chạy. Xem [README.md](README.md) nếu cần mở lại PowerShell.

## Điều kiện trước khi nhận khách

- Chủ xác nhận catalog, ảnh thật, tên và mã phòng, bảng giá, đệm dọn, hotline, chính sách hủy/hoàn và quy trình xác minh khách. Cần tài khoản nhân viên có MFA trước khi mở dịch vụ.
- Đối chiếu hợp đồng dữ liệu SePay cho tài khoản chính hoặc VA và kiểm tra bằng bộ webhook sandbox của nhà cung cấp. TTLock chờ model, vùng, gateway và nghiệm thu đọc lại, mất kết nối, thu hồi quyền.
- Bản production vẫn đóng mở bán theo mặc định. Chưa triển khai staging trên Docker vì Docker Desktop không trả lời từ engine. Sau khi engine sẵn sàng, tiếp tục ở [runbook](deploy/RUNBOOK.md).
