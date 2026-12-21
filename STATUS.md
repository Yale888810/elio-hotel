# Elio Hotel

## Phase 1 · Hoàn tất phạm vi chạy local

- Trang chủ boutique VI/EN có bộ ảnh minh họa riêng và nhận diện chữ tạm. Ảnh minh họa có nhãn trên trang.
- Tìm 5 phòng theo ngày, giờ, thời lượng và hạng. Báo giá từ server, xem rõ giờ vào/ra theo Asia/Ho_Chi_Minh. Trang kết quả gợi ý khung giờ tiếp theo nếu có.
- Giữ chỗ thật trong PostgreSQL. Khóa giao dịch theo phòng, tự giải phóng giữ hết hạn và dùng ràng buộc exclusion PostgreSQL cho khoảng phòng bận kể cả đệm dọn. Worker quét giữ hết hạn định kỳ.
- Checkout có đồng hồ theo mốc server, cập nhật trạng thái, phục hồi khi rớt mạng và thanh toán mô phỏng local. Có thể mở lại lượt giữ qua cùng trình duyệt bằng mã lượt giữ.
- Lịch quản trị có phiên nhân viên và xem năm phòng theo ngày. Tài khoản chủ tạo bằng PowerShell với mật khẩu riêng. Các lượt đã thanh toán mô phỏng xuất hiện trên cùng lịch.
- Bàn giao README PowerShell, .env.example, npm lockfile, schema Prisma, migration, seed, Docker Compose cho database, Dockerfile và chỉ dẫn sao lưu khôi phục. Mã nguồn ở D:/KHACHSAN/elio-hotel.

## Kiểm chứng thực chạy

| Kiểm tra | Kết quả |
|---|---|
| Windows PowerShell, Node v24.9.0, npm 11.6.0 | Trang khách VI/EN và quản trị trả 200 trên cổng 3000. API trả đủ 5 phòng. |
| Migration và seed | Đã chạy trên PostgreSQL 17 trong Docker và PostgreSQL 18 trực tiếp trên Windows. Mỗi cụm có database demo và test riêng. |
| Unit | 6/6. Kiểm tra gói 5 giờ qua đêm, gói 24 giờ, mốc hết hạn, bước giờ, giá ngày cụ thể và chặn mock ngoài localhost hoặc trong production. |
| Tích hợp PostgreSQL thật | 4/4. Kiểm tra bốn giá, kiểm tra giá client, hai lượt đồng thời chỉ một thành công, giữ lặp, exclusion, ranh giới hết đệm, worker và thời hạn thanh toán, hai đơn đồng giá và thanh toán mô phỏng lặp. |
| Playwright Chromium | 6/6. Kiểm tra 360, 390, 768 và 1440px, bàn phím, reduced motion, nút mobile tránh đè biểu mẫu, đổi VI/EN giữ lựa chọn, chặn trùng phòng từ cửa sổ riêng, lỗi mạng, cookie riêng, tải lại và lịch quản trị, từ chối phiên nhân viên đã hết hạn. |
| Lint, TypeScript, build, npm audit | Đã chạy thành công trên Windows. Audit trả về 0 lỗ hổng tại thời điểm kiểm tra. |
| Cài từ source sạch | Docker đã chạy npm ci và build từ source cùng package-lock.json, trong môi trường build không chứa .env của máy. Lần dựng lại sau khi bổ sung OpenSSL bị gián đoạn do Docker Desktop ngừng phản hồi. Bản source cuối đã build thành công trên Windows. |
| Khôi phục PostgreSQL | Đã sao lưu database demo native, khôi phục vào database local riêng và xác nhận đủ 5 phòng. |

Web đang dùng cụm PostgreSQL 18 dành riêng cho Elio ở 127.0.0.1:55433 sau khi Docker Desktop ngừng phản hồi. Cụm này nằm trong .local/postgres-data. Cấu hình Docker gốc được giữ ở .local/docker.env. Hai cụm có dữ liệu riêng. Worker và web dev đã khởi động lại với database native.

## Giả định của bản xem thử

Tên hạng Elio Serein và Elio Lumière, số phòng, giá, 5 giờ và 24 giờ, bước 30 phút và đệm 30 phút lấy theo dữ liệu đề xuất. Bản xem thử cho tìm lịch trước tối đa 180 ngày. Giữ phòng giới hạn 3 lượt trên mỗi số điện thoại trong 10 phút. Chủ xác nhận lại tên hạng, bảng giá, giờ và đệm trước khi nhận đặt thật.

## Giai đoạn tiếp theo

- Hoàn thiện Phase 2 với đặt hộ, tra cứu qua kênh đã xác minh, quản lý đơn và xử lý ngoại lệ trước khi vận hành.
- Phase 3 có quản trị giá, ảnh và điều phối dọn phòng. Verify loại ảnh, metadata, kích thước và volume ảnh khi triển khai upload.
- Phase 4 và 5 mới triển khai SePay, đối soát, TTLock, xác minh khách, gia hạn, hủy và hoàn tiền. Kiểm thử webhook sai hoặc muộn, lỗi khóa và thu hồi quyền chờ các tích hợp tương ứng.
- Website đang ở chế độ local với ảnh minh họa, dữ liệu mẫu và thanh toán mô phỏng. Việc kiểm chứng trên Internet, HTTPS, backup VPS, chính sách thật và thiết bị thật thuộc các giai đoạn mở bán.
