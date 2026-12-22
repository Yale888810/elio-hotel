# Nghiệm thu ELIO trên localhost

## Chạy trên Windows

Dùng Node.js 24 và PostgreSQL local đã cấu hình. Trong PowerShell từ thư mục dự án, chạy các lệnh sau.

```powershell
npm.cmd run db:migrate
npm.cmd run dev
```

Mở http://localhost:3000/vi. Mở PowerShell thứ hai và chạy `npm.cmd run worker`. Bản xem thử giữ `PAYMENT_PROVIDER=mock` và `LOCK_PROVIDER=disabled`. Các tác vụ buồng phòng, owner và xác minh khách sử dụng trang `/admin`.

## Quy tắc đặt mới

- Serein và Lumière có các ca 14:00–17:00, 18:00–21:00 và 22:00–12:00 hôm sau theo giờ Việt Nam.
- Nút Đặt phòng trên trang chủ đưa khách xuống lịch hai phòng. Khách chọn ngày, chọn ca và xem tổng tiền tạm tính trước khi chuyển sang xác nhận. Lịch đọc trạng thái và giá từng ca từ PostgreSQL. Giá thường tạm thời là 199.000đ và 349.000đ cho Serein, 249.000đ và 449.000đ cho Lumière. Owner có thể chỉnh từng ca, cuối tuần và theo ngày.
- Một đặt phòng cho một phòng và một hoặc nhiều ca liền nhau trong cùng ngày bắt đầu. Khi đủ ba ca, ưu đãi tạm tính bằng 10% tổng giá các ca, làm tròn xuống tới đồng. Hai ca liền nhau tính giá thường. Server kiểm tra cả khoảng nối giữa các ca khi báo giá và giữ phòng. Giới hạn 30 ngày, tối đa 10 phút giữ chỗ. Đơn ca cố định đang hoạt động cần nhân viên hỗ trợ đổi lịch. Ngày giờ, giá đã ghi và dữ liệu phòng cũ được giữ. Migration ẩn ba phòng mẫu dư khỏi bán mới.
- Trang test hiển thị ảnh minh họa. Chủ khách sạn cung cấp ảnh thật, kênh liên hệ đang hoạt động và chính sách trước khi mở bán.

## Thanh toán

Pancake đã trả kết quả đúng cửa hàng VND; lịch sử trả về 0 giao dịch. Tiếp tục kiểm tra trên [Open API Pancake](https://pos.pancake.vn/developers/api/transaction) khi shop có dữ liệu kiểm thử do Pancake cấp. Cần xác nhận QR theo booking và một mẫu báo có có mã giao dịch, tài khoản QR, mã booking, số tiền và thời điểm. Trạng thái đã chỉnh tay trong POS không đáp ứng yêu cầu này.

Phương án vận hành khi cần là nhân viên kiểm tra báo có qua kênh ngân hàng đã được chủ cấp quyền, dùng **Ghi nhận tiền đã đối soát** và bàn giao phòng sau khi xác minh khách. Xem [kiểm tra Pancake](PANCAKE.md) và [runbook triển khai](../deploy/RUNBOOK.md).

## Nhận phòng

Chọn nhân viên hỗ trợ làm chế độ mặc định. Khi phần cứng phù hợp và đã thử trên cửa thật, owner có thể chuyển sang PIN thủ công, ghi mã theo từng lượt và xác nhận đã đặt mã trên khóa. Xác thực khách trước khi cấp quyền xem mã. Vô hiệu hóa trên khóa và xác nhận trong ELIO khi trả phòng hoặc thu hồi.

Trước khi chọn TTLock, nhà cung cấp xác nhận model từng cửa, TTLock hay TTHotel, vùng tài khoản, quyền quản trị của khách sạn, thiết bị Wi-Fi hoặc gateway, khả năng đặt và thu hồi mã có hạn từ xa. Bàn giao định danh từng khóa và khóa tích hợp qua kênh riêng. Thử thêm tình huống mất Internet và kiểm tra PIN thật hết hiệu lực khi kết thúc ca. [Tài liệu nhà cung cấp](https://euopen.ttlock.com/document-pages/en/userGuide/getStarted)

## Google Login

Đã kiểm tra đăng nhập và trang tài khoản trên Chrome với callback localhost. Mỗi môi trường cần redirect URI riêng khớp với PUBLIC_URL. Đổi client secret thử nghiệm đã chia sẻ qua chat trước khi dùng OAuth client trên môi trường công khai. Lưu khóa mới trong cấu hình riêng, tải lại web và kiểm tra lại. [Tài liệu OAuth Google](https://developers.google.com/identity/protocols/oauth2/web-server)

## VinaHost

Sử dụng cấu hình Compose hiện có gồm Caddy, Next.js, PostgreSQL và worker. Bắt đầu xem xét VPS Linux 4 GB RAM, rồi chốt dung lượng theo số đo của bản build, ảnh phòng và bản sao lưu. Sao lưu PostgreSQL cùng volume ảnh và lưu một bản ngoài VPS. Phải kiểm tra khôi phục trước khi đổi phiên bản. Xem [runbook](../deploy/RUNBOOK.md) và [gói VPS VinaHost](https://vinahost.vn/thue-vps-gia-re/).

## Kết quả kiểm thử

- 8 kiểm thử đơn vị và 12 kiểm thử tích hợp PostgreSQL đạt.
- Chromium đạt 18 kiểm thử Playwright cho đặt phòng, tài khoản, mobile và vận hành. Sau khi sửa nhãn ca ở kích thước nhỏ, đo lại chính nhãn và lịch phòng trên Chromium, WebKit và Firefox ở 320, 390 và 844 px. Đã lưu ảnh chụp trong thư mục .local.
- Một ca mô phỏng chạy trên nhánh này để xác minh đường thanh toán dự phòng vẫn nhận đúng quy tắc ca mới. Pancake được kiểm tra bằng Open API chỉ đọc và sự kiện đơn giả lập trong database thử.
- Build và smoke production cục bộ đạt. Bài smoke xác minh web đóng nhận đặt, MFA chống dùng lại và nhân viên ghi nhận thanh toán mẫu. Compose đã qua kiểm tra cấu hình; kiểm thử container trên VinaHost và thiết bị iOS/Android thật thuộc lượt nghiệm thu hạ tầng.
- Khôi phục bản dump PostgreSQL local vào database riêng thành công. Đối chiếu trước và sau migration cho thấy cùng 2 đơn và 2 bản ghi thanh toán. Migration chỉ giảm danh mục đang bán từ 5 phòng mẫu xuống 2 phòng.
