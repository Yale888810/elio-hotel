# Pancake POS trên localhost

Giữ nguyên PAYMENT_PROVIDER. Chức năng dưới đây không tạo đơn POS, không tạo QR và không xác nhận thanh toán.

## Kiểm tra quyền truy cập

1. Chủ shop cấp [khóa riêng cho cửa hàng](https://pos.pancake.vn/developers/api/authentication) với quyền tối thiểu để đọc thông tin shop và lịch sử thanh toán. Không dùng khóa cấp tài khoản.
2. Đặt PANCAKE_SHOP_ID và PANCAKE_API_KEY trong .env cục bộ. Không đưa khóa vào lệnh, ảnh hoặc log. Tránh bật log HTTP vì POS yêu cầu khóa trên URL.
3. Chạy `npm.cmd run pancake:check` từ thư mục dự án với Node 24. Lệnh gọi hai GET theo [Open API](https://pos.pancake.vn/developers/api/llms-full.txt). Chỉ in kết quả khớp shop, loại tiền VND và số dòng trả về. Kết quả thành công chưa xác minh liên kết ngân hàng.

## Kiểm thử webhook

Đặt PANCAKE_WEBHOOK_SECRET bằng 32 byte ngẫu nhiên mã hóa hex, khác API key. Trong dev local, POST /api/payments/pancake yêu cầu header X-Elio-Pancake. Kiểm thử bằng `node_modules\.bin\tsx.cmd --env-file=.env --test tests/integration/pancake.test.ts` trên database test riêng.

Dữ liệu mẫu giả định đơn nằm trong data.record hoặc ở gốc, gồm id, shop_id, updated_at theo ISO có múi giờ. Cần xác minh bằng mẫu thật đã che thông tin. Chỉ lưu dấu nhận diện đã băm và thời điểm cập nhật vào nhật ký. [Pancake yêu cầu HTTPS công khai](https://pos.pancake.vn/developers/api/webhooks) để gửi từ bên ngoài. Endpoint hiện chỉ bật khi chạy local, chưa mở đường dẫn ra Internet.

## Điều kiện trước khi bật thu tiền

Xác minh cách tạo QR theo đơn trên website riêng và đối chiếu báo có do ngân hàng xác nhận với mã giao dịch duy nhất, tài khoản QR, mã booking, tiền VND và hạn giữ chỗ. Kiểm thử sai số tiền, nhầm đơn, quá hạn, thao tác sửa đơn và gửi lặp. Giữ nguyên trạng thái khi thiếu bằng chứng. Chưa cho phép phát PIN theo sự kiện đơn POS.


## Kiểm tra cửa hàng ELIO

API xác nhận đúng cửa hàng VND và trả về 0 dòng lịch sử trong lượt kiểm tra tại máy. Trang quản trị hiển thị đối tác Techcombank đang hoạt động. Hộp cấu hình QR đồng thời hiển thị nút ghi đã tạm ngừng thanh toán QR. Cần chủ shop xác nhận ý nghĩa trạng thái đó với Pancake trước khi bật thu tiền. Tab Tích hợp của QR liệt kê email và Telegram. Cần Pancake xác nhận riêng chức năng tạo QR theo đơn qua API và nguồn dữ liệu báo có có thể đối chiếu.

Nếu chưa xác minh được, dùng phương án nhân viên kiểm tra báo có trong tài khoản được cấp quyền rồi ghi nhận trạng thái từ trang quản trị. Bảng QR của cửa hàng không được gắn vào checkout ELIO khi chưa có quy trình đối soát. Khi chọn phương án manual, cần duyệt nội dung hướng dẫn nhận tiền cho khách trước khi mở nhận đặt.
