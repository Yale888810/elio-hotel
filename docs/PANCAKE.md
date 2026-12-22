# Pancake POS trên ELIO

## Chạy thử trên Windows

Dùng Node 24 và PostgreSQL local. Từ thư mục dự án, mở môi trường thử bằng lệnh dưới đây. Lệnh khởi tạo dữ liệu mẫu trên database riêng `elio_pancake_preview_test`, chạy web ở cổng 3106 và mở worker cho đơn thử.

```powershell
npm.cmd run pancake:preview
```

1. Mở [ELIO Pancake thử](http://localhost:3106/vi). Chọn ngày, phòng, ca và dùng thông tin khách mẫu để giữ phòng.
2. Checkout hiển thị QR, số tiền và mã đơn. QR mã hóa văn bản thử nghiệm, chỉ chứa mã đơn và số tiền mẫu. Giữ tab checkout mở.
3. Trong PowerShell thứ hai, từ cùng thư mục dự án, dùng mã đơn và số tiền hiện trên trang. Lệnh sau gửi báo có mô phỏng qua loopback. Thay các giá trị mẫu bằng thông tin của lượt giữ đang mở.

```powershell
npm.cmd run pancake:receive -- ELIO0123456789ABCDEF 199000
```

4. Checkout tự đổi từ **Đang giữ phòng** sang **Đã xác nhận mô phỏng**. Lượt giữ sai mã, sai số tiền hoặc quá hạn chuyển báo có vào hàng chờ đối soát. Một giao dịch được ghi nhận tối đa một lần.
5. Mở dashboard tại cổng 3106 để xem đơn thử đúng database. Owner hoặc quản lý ghi PIN thử và xác minh khách. Nếu điền email thử khi đặt, worker ghi thư vào `.local/mail-preview`. PIN chỉ xuất hiện trong phiên đơn đủ quyền, trong đúng ca nhận phòng.

Môi trường thử chỉ chạy với ứng dụng local và PostgreSQL loopback có tên kết thúc bằng `_test`. Token nhận báo có nằm trong `.local` và dùng riêng cho fixture. Chạy Playwright với `$env:ELIO_E2E_MODE='pancake'` và `npm.cmd run test:e2e` để kiểm tra QR riêng theo đơn, trường hợp sai mã hoặc sai số tiền, gửi lặp và việc checkout tự cập nhật.

## API Pancake thật

Lệnh `npm.cmd run pancake:check` dùng khóa riêng của shop có quyền đọc thông tin cửa hàng và lịch sử. Khóa nằm trong `.env` cục bộ. [Xác thực Pancake Open API](https://pos.pancake.vn/developers/api/authentication)

### Kiểm tra báo có Techcombank từ QR cửa hàng

Ngày 22/12/2026, chủ khách sạn chuyển 2.000đ từ app ngân hàng qua QR cửa hàng trong Pancake POS. `GET /payment_accounts/get_payment_histories` của shop trả HTTP 200. Lịch sử chuyển từ 0 sang 1 dòng. Dòng mới có `type: "techcombank"`, `amount: 2000`, `result_code: "0"` và `order: null`. Thời gian sau khi đổi sang giờ Việt Nam, tài khoản đối tác và nội dung chuyển khoản khớp biên lai. API trả `id`, `trans_id`, `date`, `partner_code` và `payment_content`. `trans_id` trả về khác mã giao dịch trên biên lai của ngân hàng gửi. [Lịch sử giao dịch Open API](https://pos.pancake.vn/developers/api/transaction)

### Ghép khoản thu với đơn ELIO

QR cửa hàng đã chứng minh đường báo có đến Open API. Mẫu giao dịch có nội dung chuyển khoản mặc định, nên chưa kiểm chứng được mã booking do ELIO đặt có đi qua `payment_content` nguyên vẹn hay không. Cần xác minh thêm cách đọc `result_code`, chiều giao dịch, tính duy nhất của mã giao dịch và phân trang trước khi dùng endpoint để xác nhận đơn tự động.

Pancake hỗ trợ mở link thanh toán từ đơn POS để hiển thị QR theo đơn. Theo phản hồi hỗ trợ mà chủ khách sạn cung cấp, Pancake chưa phát hành API tạo QR Techcombank theo đơn cho website ngoài POS. Hỗ trợ xác nhận website có thể đọc lịch sử và ghép theo nội dung chuyển khoản cùng số tiền. Thông báo `orders` vẫn có thể đến từ thao tác chỉnh sửa của nhân viên. [Cấu hình thanh toán Pancake POS](https://docs.pancake.biz/pos/st-f2/st-p7/st-s2?lang=vi) · [Webhook Open API](https://pos.pancake.vn/developers/api/webhooks)

### Nghiệm thu mã nội dung trên cơ sở dữ liệu thử

`scripts/pancake-rehearse.ts` dùng cơ sở dữ liệu cục bộ `elio_pancake_rehearsal_test` và tài khoản nhận do quản trị cấp qua `PANCAKE_REHEARSAL_PARTNER`. Chuẩn bị database bằng `db:test:prepare` với `ELIO_TEST_DATABASE_URL` trỏ vào database đó. Dùng `node --env-file=.env --import tsx scripts/pancake-rehearse.ts start` để mở lượt giữ thử 2.000đ và lấy mã. Dùng lệnh đó với `watch <mã>` để đọc lịch sử. Quản trị xác nhận người nhận trong app ngân hàng và nhập đúng mã thử khi sử dụng QR cửa hàng.

Lượt thử chỉ xác nhận booking mang nhãn nghiệm thu khi lịch sử trả đúng tài khoản đối tác, mã, số tiền và thời hạn. Nếu lịch sử trả hai giao dịch cùng mã, lệnh dừng để người vận hành đối chiếu. Chạy lại cùng một mã giao dịch phải vẫn chỉ có một bản ghi thanh toán thử. Kết quả này phục vụ kiểm tra đường dữ liệu trước khi triển khai worker thu tiền live.
