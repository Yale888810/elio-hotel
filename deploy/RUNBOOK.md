# Nghiệm thu và vận hành Elio Hotel

Triển khai thử dùng Compose tách riêng. Mặc định Caddy chỉ nhận kết nối trên loopback và ứng dụng khóa mở bán. Các lệnh dưới đây dành cho người vận hành khi có môi trường được duyệt.

## Staging

1. Dùng máy riêng, domain staging hoặc cổng loopback. Chọn đúng SHA đã kiểm thử, dùng file cấu hình riêng ngoài Git. Ưu tiên dựng image ở máy build nếu VPS chỉ có 4 GB RAM.
2. Đặt PUBLIC_URL khớp địa chỉ người thử truy cập. Với staging loopback mặc định dùng http://localhost:8088 và CADDY_SITE=:80. Giữ BOOKING_OPEN=false, PAYMENT_PROVIDER=disabled, LOCK_PROVIDER=disabled, ELIO_APP_MODE=staging. Dùng mật khẩu PostgreSQL dạng hex và APP_SECRET 64 ký tự hex, bảo vệ file cấu hình theo quyền của người triển khai.
3. Kiểm tra cấu hình, dựng image, khởi động PostgreSQL riêng và sao lưu trước khi chạy migration. Khôi phục bản sao vào database thử và xem số phòng, đơn mẫu và ràng buộc chiếm lịch. Chạy migration trước khi khởi động web và worker.
4. Xác minh /api/health trả 200 qua Caddy. Dùng docker compose ps để kiểm tra PostgreSQL, web và nhịp worker. Kiểm tra các trang cá nhân có no-store, nóc trang có noindex, trình duyệt không có lỗi script CSP.
5. Đăng nhập owner bằng MFA. Dùng tài khoản dọn để xác minh chỉ thấy mã phòng, giờ và nhiệm vụ. Kiểm tra bằng hai tab, một thiết bị điện thoại và desktop. Dùng fixture trên database thử. Đối soát cần khớp vào lịch mà không làm lệch số tiền hoặc thời hạn của đơn khác.

```bash
docker compose --env-file /secure/elio-staging.env -f compose.production.yaml config --quiet
docker compose --env-file /secure/elio-staging.env -f compose.production.yaml build
docker compose --env-file /secure/elio-staging.env -f compose.production.yaml up -d db
docker compose --env-file /secure/elio-staging.env -f compose.production.yaml run --rm migrate
# Khởi tạo catalog hai phòng trên database mới khi nhận đặt còn đóng.
docker compose --env-file /secure/elio-staging.env -f compose.production.yaml run --rm migrate node --import tsx prisma/seed.ts --bootstrap-deployment
docker compose --env-file /secure/elio-staging.env -f compose.production.yaml up -d web worker caddy
docker compose --env-file /secure/elio-staging.env -f compose.production.yaml ps
```

## Chuẩn bị production

- Dùng môi trường và secret riêng cho production. Gắn volume PostgreSQL, ảnh đã tải lên và dữ liệu chứng chỉ Caddy. PostgreSQL và web nằm trong mạng Compose. Caddy là điểm vào từ Internet.
- Chỉ sau khi có quyền triển khai, đặt bản ghi A và AAAA phù hợp, CADDY_SITE là hostname được duyệt, PUBLIC_URL là URL HTTPS tương ứng, PUBLISH_ADDRESS=0.0.0.0, HTTP_PORT=80 và HTTPS_PORT=443. Giới hạn SSH theo quy trình máy chủ, mở cổng Caddy và xác minh gia hạn TLS.
- Giữ website đóng nhận đặt cho tới khi owner kiểm tra giá, quy trình hoàn, ảnh, số liên hệ, thông tin khách, MFA và tối thiểu một lần thử từ mạng ngoài được cấp quyền. Điền chính sách VI và EN trong quản trị. Chỉ bật BOOKING_OPEN sau khi owner ra quyết định mở bán. Khi tắt bán, nhân viên vẫn có thể xử lý đơn đã có.
- Tạo chủ bằng tập lệnh staff:create-owner. Dùng ELIO_TOTP_SECRET trong môi trường cục bộ an toàn để nạp seed Base32 đã lưu trong ứng dụng xác thực, chạy staff:set-mfa qua container có cấu hình database đúng. Lệnh ghi seed ở dạng mã hóa và đóng các phiên cũ. Không đưa mật khẩu, seed, OTP hoặc token vào đối số dòng lệnh, log lưu trữ hoặc báo cáo.
- Xem /api/health và trạng thái healthy của worker. Cấu hình báo động ngoài VPS khi health thất bại, worker không cập nhật, dung lượng DB/ảnh sắp đầy, webhook trả lỗi tăng hoặc hàng đối soát còn tồn. Chủ vào Đối soát và báo cáo để xem lý do từng khoản cần kiểm tra. Không đẩy body webhook hay URL cá nhân vào hệ thống log bên thứ ba.
- Cấu hình SMTP với địa chỉ gửi đã được xác thực và cổng TLS 465 hoặc STARTTLS 587. Kiểm tra bằng `docker compose --env-file /secure/elio.env -f compose.production.yaml exec worker node --import tsx scripts/mail-check.ts`. Sau đó nghiệm thu hộp thư từ một booking được duyệt và kiểm tra liên kết dẫn về domain HTTPS. Xem số thư đang chờ và số thư đang thử lại tại dashboard owner.
- Trên VPS mới khởi tạo PostgreSQL trống. Catalog khởi tạo từ mã nguồn khi nhận đặt còn đóng. Lệnh giữ cấu hình giá và phòng đã tồn tại. Xác nhận giá, ảnh, thông tin liên hệ và quy định với owner trước khi mở nhận khách.

## Thanh toán và nhận phòng

**Pancake POS.** Sau khi HTTPS và worker hoạt động, cấu hình cùng shop, khóa API, kho và tài khoản nhận cho web và worker. Áp dụng migration trước khi bật `PAYMENT_PROVIDER=pancake`. Trang checkout mở Payment Link của Pancake. Kiểm tra một đơn thử trên domain, đối chiếu giao dịch và email xác nhận trước khi mở bán. Xem [nghiệm thu Pancake](../docs/PANCAKE.md) để chạy thử localhost và xử lý tiền đến muộn.

**Pancake.** Trang thử tạo QR riêng và nhận báo có mô phỏng trên PostgreSQL test. Website công khai có thể chạy với chế độ nhận đặt tắt trước. Open API đã trả báo có thật từ QR cửa hàng Techcombank. Trước khi bật tự đối soát, nghiệm thu cách ghép báo có với đúng booking ELIO. Nếu khách sạn chọn nhận chuyển khoản do nhân viên đối soát, bật thủ công sau khi duyệt quy trình và nhập giao dịch chỉ khi nhân viên đã kiểm tra tiền thực nhận. [Điểm nghiệm thu Pancake](../docs/PANCAKE.md)

**SePay.** Giữ PAYMENT_PROVIDER=disabled hoặc dùng manual theo quy trình đã duyệt. Để bật SePay, đối chiếu tài khoản webhook chính, định danh subAccount nếu dùng VA, tài khoản thực sự in trên QR, mã ngân hàng trên host QR và cấu hình trích mã ELIO/ELIX. Adapter chấp nhận JSON và HMAC-SHA256 hoặc API Key. Tài khoản, mã đơn, chiều vào và số tiền đều phải hợp lệ. Xác nhận chính xác thời điểm, định dạng mã, nghĩa của tiền vào/ra và một bộ webhook sandbox đã được SePay gửi lại. Chỉ đặt SEPAY_LIVE_VERIFIED=true sau khi chủ có đủ bằng chứng và chấp thuận. Trong trường hợp sai số tiền, sai mã, đến muộn hoặc payload cùng ID bị đổi, nhân viên kiểm tra dòng tiền độc lập. [SePay Webhooks](https://docs.sepay.vn/tich-hop-webhooks.html) · [Tài khoản và VA](https://developer.sepay.vn/vi/sepay-webhooks/tai-khoan-ngan-hang)

**TTLock.** Phương án staging là nhân viên hỗ trợ và xác nhận tại quầy. Cần xác nhận model, vùng tài khoản, khả năng gateway/Wi-Fi, chế độ ghi đồng bộ hoặc bất đồng bộ và mã nhận diện từng phòng. Nghiệm thu thiết bị phải xác nhận đã ghi và đọc lại quyền, thử khi offline và xác nhận thu hồi. Không bật tự check-in trước các bằng chứng này. [TTLock Passcode Guide](https://euopen.ttlock.com/document-pages/en/userGuide/passcode)

**Dự phòng.** Nếu mất mạng, dùng kênh liên hệ đã duyệt, kiểm tra danh sách tại quầy và đối soát thanh toán từ hệ thống ngân hàng được cấp quyền. Ghi nhận ngoại lệ cần nhập lại sau khi kết nối. Không tạo giao dịch lặp từ ảnh chụp màn hình. Với tra cứu từ thiết bị mới ở chế độ nhân viên hỗ trợ, chỉ cấp mã một lần sau khi đối chiếu khách.

## Sao lưu và khôi phục

- Sao lưu PostgreSQL bằng pg_dump định dạng custom. Sao lưu volume ảnh tại cùng mốc và giữ cấu hình secret tách riêng. Mã hóa và chuyển bản sao ra ngoài VPS theo quy trình của chủ. Không lưu các bộ dump trong Git hoặc dưới đường dẫn được web phục vụ.
- Diễn tập khôi phục vào database mới, sau đó đọc số phòng, đơn, thanh toán, yêu cầu hoàn và các file ảnh. Chạy migration trên bản sao nếu cần. Không ghi fixture hoặc seed lên dữ liệu đang vận hành.
- Khi cần quay lui, đóng nhận đặt và ghi nhận các khoản thanh toán đang chờ. Kiểm tra version DB và khả năng chạy code trước đó với schema hiện tại. Nếu cần restore, dùng database và volume mới, đối chiếu đơn/thanh toán phát sinh sau mốc sao lưu rồi mới chuyển kết nối khi owner duyệt. Giữ lại bản dữ liệu bị thay thế để đối soát. Không gỡ ràng buộc lịch hoặc chạy migration ngược trực tiếp trên dữ liệu đang nhận đặt.

## Kết quả máy nghiệm thu

Kiểm tra cấu hình Compose chạy trên Windows. Trạng thái chạy thực tế, các phần chưa chạy và SHA nghiệm thu nằm trong REVIEW-HANDOFF.md.
