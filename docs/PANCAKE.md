# Pancake POS trên ELIO

## QR động Techcombank

ELIO giữ phòng và tính tiền trên PostgreSQL. Khi khách yêu cầu thanh toán, server tạo một đơn Pancake POS ở trạng thái Mới với giá đã chốt cho booking. Mỗi booking có một mã đơn POS riêng. Server đọc chi tiết đơn bằng GET, kiểm tra cửa hàng, mã đơn, ghi chú và số tiền còn phải thu, rồi mở đường dẫn `payment_link` trong tab riêng. Pancake cấp QR trong trang thanh toán của họ. [Pancake Open API cho đơn hàng](https://pos.pancake.vn/developers/api/order) · [Cấu hình QR động](https://docs.pancake.biz/pos/st-f2/st-p7/st-s2?lang=vi)

Worker đọc lịch sử giao dịch theo cửa hàng khoảng 5 giây một lần. ELIO chỉ xác nhận khi Techcombank báo có thành công, khớp mã đơn POS, đúng tài khoản cấu hình, đủ tiền và lượt giữ còn hiệu lực. Cặp shop và ID bản ghi POS ngăn xác nhận lặp. Giao dịch sai tiền, sai tài khoản, thiếu mã đơn hoặc đến muộn xuất hiện trong mục **Đối soát và báo cáo** của owner. Tiền chuyển sau khi QR được mở vẫn có thể về dù lượt giữ đã hết hạn. Admin xử lý khoản đó theo sao kê và ghi kết quả đối soát. [Lịch sử giao dịch Open API](https://pos.pancake.vn/developers/api/transaction)

Trong lần thử ngày 23/12/2026, Techcombank báo có 2.000đ vào tài khoản nhận cấu hình sau khi chủ khách sạn quét QR của Payment Link. Lịch sử trả ID nội bộ trong `order.id` và mã ELIO trong `order.custom_id`. Mã tùy chỉnh trùng khóa dùng để đọc đơn POS và được ưu tiên khi đối soát. Sau khi kiểm tra dữ liệu thực tế và cập nhật cách đọc mã, đã chạy lại bộ đối soát hai lần trước khi lượt giữ hết hạn. Booking chuyển `PAID`, có đúng một bản ghi thanh toán và một email xác nhận cục bộ.

### Nghiệm thu trên localhost với ngân hàng thật

1. Cấu hình `PANCAKE_SHOP_ID`, `PANCAKE_API_KEY`, `PANCAKE_WAREHOUSE_ID` và `PANCAKE_PARTNER_CODE` trên máy. API key của shop cần quyền tạo và đọc đơn, cùng quyền đọc lịch sử. Chỉ cấp quyền cần thiết. Kho POS là kho cho phép tạo đơn. Mã tài khoản đối tác phải khớp trường `partner_code` trong báo có.
2. Chạy `npm.cmd run pancake:local`. Lệnh chạy migration và seed trên `elio_pancake_dynamic_test`, mở web thử tại [localhost:3107](http://localhost:3107/vi) và khởi động worker. Terminal in ngày có ca thử 14:00–17:00 giá 2.000đ.
3. Tạo lượt giữ cho ca thử, chọn Techcombank và kiểm tra trang Pancake có đúng người nhận và đúng số tiền. Chủ tài khoản thực hiện chuyển khoản thử trong ứng dụng ngân hàng. Trang ELIO sau đó tự cập nhật dựa trên báo có.
4. Xem email mẫu trong `.local/mail-preview`. Mã nhận phòng tiếp tục được quản lý bằng quy trình xác minh khách, cấu hình PIN và kiểm tra khung giờ của ELIO.

`PAYMENT_PROVIDER=pancake` dành cho môi trường tự phục vụ có HTTPS. Cấu hình shop, khóa API, kho và tài khoản nhận ở cả web và worker. Bật mở bán sau khi đã nghiệm thu. Bản local riêng dùng `pancake-test`, database test cụ thể, và chỉ cho phép tạo đơn 2.000đ.

## Môi trường mô phỏng trên Windows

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
