# Trạng thái ELIO HOTEL

## QR động Techcombank qua Pancake POS

- Checkout ELIO tạo một đơn POS cho mỗi lượt giữ, mở Payment Link và cập nhật trạng thái từ worker. Khoản thu lệch điều kiện vào hàng đối soát của owner.
- Đã xác minh shop ELIO tạo được đơn thử và trang Pancake hiển thị Techcombank QR động với 2.000đ. Bản kiểm thử chạy trên `elio_pancake_dynamic_test` ở cổng 3107. Giá thử chỉ nằm trong database đó.
- Ngày 23/12/2026, chủ khách sạn chuyển 2.000đ qua QR động của đơn thử. Pancake trả báo có kèm mã đơn tùy chỉnh. ELIO xác nhận `PAID`, ghi đúng một lần khi đọc lại và xử lý email xác nhận cục bộ. [Hồ sơ nghiệm thu Pancake](docs/PANCAKE.md)
- 12 unit, 15 tích hợp PostgreSQL, 22 kịch bản Chromium, lint, typecheck và build đạt. Checkout mới đã kiểm tra trên desktop và hai kích thước điện thoại. Vẫn cần nghiệm thu email theo domain, PIN trên khóa thật và triển khai hosting trước khi mở bán.

## Chuẩn bị mở website và vận hành admin

- Owner có lối tắt vào lịch, mã nhận phòng, voucher và đối soát. Dashboard hiển thị hàng đợi email và số thư đang chờ thử lại.
- Worker ghi email khi giữ phòng, khi xác nhận thanh toán và khi quyền xem PIN có hiệu lực. Email dẫn về trang đơn đã xác thực. Ba mốc đã được kiểm tra bằng PostgreSQL test và bản `.eml` cục bộ. Khách đặt online trên bản public cần điền email.
- Gmail SMTP của ELIO đã xác thực qua TLS trên máy Windows. Chủ khách sạn xác nhận thư kiểm tra đã vào hộp thư đến. Nghiệm thu email tự động từ đơn đặt phòng trên domain thật chờ máy chủ.
- Cấu hình Compose có SMTP và khởi tạo catalog hai phòng trên VPS mới khi nhận đặt còn đóng. Đã kiểm tra cấu hình, build và smoke test bản production trên Windows. Chưa có VPS để triển khai qua VinaHost.
- Pancake đã qua kịch bản QR theo đơn và báo có mô phỏng. QR cửa hàng Techcombank đã qua thử nhận 2.000đ thật và ELIO đọc được báo có qua Open API. Checkout live cần kiểm chứng cách ghép báo có với từng booking. [Nghiệm thu và triển khai](deploy/RUNBOOK.md)

## QR và đối soát Pancake trên localhost

- Checkout thử tạo QR riêng theo mã đơn và số tiền, nhận báo có mô phỏng rồi tự cập nhật. Preview chạy ở cổng 3106 với database riêng.
- Báo có sai được lưu để đối soát. Báo có gửi lặp chỉ ghi một lần. Sự kiện chỉnh đơn Pancake chỉ ghi nhật ký.
- Open API trả số tiền, mã giao dịch và nội dung của khoản 2.000đ. Trường `order` trống và nội dung mặc định của lượt thử chưa có mã booking ELIO. [Kết quả thử](docs/PANCAKE.md)

## Combo nhiều ca và bộ ảnh trang chủ

- Khách chọn một hoặc nhiều ca liền nhau cho cùng phòng và ngày. Combo đủ ba ca giảm 10% tạm thời, hiển thị giá gốc, giá sau giảm và khoản tiết kiệm.
- Giá lấy từ từng ca theo ngày đã chọn. Một combo giữ phòng theo một khoảng liên tục, có một mã đặt phòng và một tổng cần thanh toán. Combo dùng ưu đãi riêng và không cộng voucher.
- Khu vực đầu trang có sáu ảnh minh họa, tự chuyển mỗi 6 giây. Khách có thể tạm dừng, dùng nút, phím mũi tên hoặc vuốt ngang. Tự chuyển mặc định tắt khi thiết bị ưu tiên giảm chuyển động. ELIO dùng Be Vietnam Pro cho toàn bộ giao diện và chữ trong logo.

## Lịch đặt phòng trên trang chủ

- Nút Đặt phòng ở thẻ phòng đưa khách xuống lịch và đánh dấu phòng tương ứng. Khách chọn ngày, chọn ca và thấy tổng tạm tính ngay trên trang chủ.
- Lịch đọc trạng thái và giá từ PostgreSQL. Khi ca hết chỗ, giao diện tắt nút tiếp tục cho lựa chọn đó. Trang xác nhận vẫn kiểm tra lại giá và chỗ trước khi giữ phòng.
- Màn hình nhỏ giữ số tiền và nút tiếp tục ở chân màn hình sau khi chọn ca. Tiêu đề, tên phòng và thông tin đặt phòng dùng Be Vietnam Pro, với cỡ chữ riêng cho màn hình nhỏ.

## Bản phát hành trên localhost

- Đặt hai phòng theo ba ca cố định. Lịch trên trang chủ so sánh giá và trạng thái từng ca. Các đơn đã lập giữ nguyên dữ liệu.
- Đã xác minh Google OAuth với Chrome trên máy. Pancake xác nhận quyền đọc cửa hàng. Phần thu tiền tự động và khóa thật đang chờ nghiệm thu.
- Xem [tiêu chí bàn giao](docs/RELEASE-CHECKLIST.md) và [runbook](deploy/RUNBOOK.md).

## Pancake POS trên localhost

- Nhánh `feature/payment-pancake` kiểm tra quyền đọc shop và lịch sử giao dịch, nhận thông báo đơn hàng thử. Chưa kiểm chứng dữ liệu thật, QR theo booking hoặc báo có của ngân hàng.
- Chưa bật thanh toán Pancake. Xem [hướng dẫn kiểm tra](docs/PANCAKE.md).

## Mốc tài khoản khách và nhận phòng thủ công

- Trang chọn thời gian dùng lịch tùy chỉnh, popover desktop và bảng giờ dạng bottom sheet trên mobile. Chọn ngày, giờ và gói vẫn cập nhật báo giá, giờ trả và phòng trống tại chỗ.
- Menu tài khoản có lịch sử đặt phòng, chi tiết đơn và cập nhật hồ sơ. Khách vãng lai đặt phòng bằng phiên riêng. Có luồng Google OAuth và trang quản trị nhân viên giữ MFA riêng.
- Chủ hoặc quản lý ghi mã PIN đã kiểm tra, thay thế, ẩn, thu hồi và xem nhật ký. PIN hiển thị trong khung giờ của đơn sau thanh toán, xác minh khách và kiểm tra phòng sẵn sàng. PIN thử có nhãn riêng trên dev. Khóa thật vẫn cần thử tại cơ sở.
- Contact VI/EN sử dụng hotline, email, Facebook, Messenger, Zalo, địa chỉ và Google Maps từ cấu hình quản trị. Giao diện hỗ trợ mobile đặt ở phía đối diện nút đặt phòng.
- Webhook SePay mô phỏng đã được nghiệm thu từ HTTP đến checkout trên PostgreSQL test. Người phụ trách ngân hàng dùng [báo cáo nghiệm thu SePay](docs/SEPAY-ACCEPTANCE.md) để chốt tài khoản chính hoặc VA và bộ sự kiện sandbox trước khi bật live.
- Migration `20261222040000_guest_accounts_and_manual_access` đã qua bản khôi phục thử và áp dụng lên PostgreSQL native. Số phòng, đơn, khoảng chiếm phòng và khoản thanh toán trước/sau được đối chiếu. Xem [hồ sơ review](REVIEW-HANDOFF.md).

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
