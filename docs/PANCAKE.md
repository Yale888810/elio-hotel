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

Lệnh `npm.cmd run pancake:check` dùng khóa riêng của shop có quyền đọc thông tin cửa hàng và lịch sử. Kết quả trên máy ELIO xác nhận shop VND và trả về 0 dòng lịch sử. Khóa nằm trong `.env` cục bộ. [Xác thực Pancake Open API](https://pos.pancake.vn/developers/api/authentication)

Pancake công bố QR tự động cho Webcake Storefront. Open API tài chính có endpoint đọc lịch sử nhưng ví dụ chỉ có mảng rỗng. Webhook `orders` được gửi khi tạo hoặc sửa đơn, kể cả thao tác nhân viên. Endpoint nhận sự kiện đơn hiện chỉ ghi nhật ký. [QR tự động trong Webcake](https://docs.pancake.biz/webcake/st-f6/st-p4/st-s1?lang=vi) · [Lịch sử giao dịch](https://pos.pancake.vn/developers/api/transaction) · [Webhook Open API](https://pos.pancake.vn/developers/api/webhooks)

Để nghiệm thu thanh toán thật, cần Pancake cung cấp luồng tạo QR Techcombank có số tiền và mã riêng cho booking trên website ELIO cùng mẫu báo có từ ngân hàng. Mẫu cần có định danh giao dịch duy nhất, tài khoản QR, mã đối soát, số tiền VND, chiều giao dịch và thời điểm. Có thể dùng sandbox chính thức hoặc dữ liệu mẫu đã che thông tin. Nếu dùng webhook, cần thêm cách xác thực và thử gửi lặp. Nếu dùng API lịch sử, cần biết quy tắc phân trang và thời điểm giao dịch xuất hiện. Sau khi có tài liệu, kiểm tra nguồn dữ liệu rồi mới mở luồng thu tiền.
