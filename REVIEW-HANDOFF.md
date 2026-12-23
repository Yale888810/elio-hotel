# ELIO HOTEL · Hồ sơ review kỹ thuật

Bản trên nhánh `release/next` dùng hai phòng và ba ca cố định. Xem [tiêu chí và kết quả nghiệm thu](docs/RELEASE-CHECKLIST.md) cho bản này. Các mốc bên dưới ghi lại cấu hình và kết quả trước khi thay đổi nghiệp vụ đặt phòng.

## Mốc QR động Techcombank

- Kiểm tra trên cửa hàng ELIO thật, với booking giá 2.000đ trên DB test riêng. Checkout tạo đơn, đọc Payment Link, xác nhận số tiền trên trang Pancake và mở QR Techcombank theo đơn.
- Chủ khách sạn quét QR và chuyển 2.000đ từ ứng dụng ngân hàng. API trả báo có đúng tài khoản. Quan sát thấy `order.id` là ID nội bộ, còn `order.custom_id` là mã đã dùng khi tạo đơn. Sau khi sửa ánh xạ và chạy lại đối soát, ELIO ghi `PAID` và đọc lặp chỉ tạo một khoản thu. Worker xử lý email xác nhận cục bộ. PIN thử vẫn dùng quy trình xác minh và thời hạn có sẵn.
- Owner có danh sách liên kết đơn Pancake và hàng đợi khoản thu cần xem lại. Cần review cách giữ chỗ khi POST sang POS thiếu phản hồi, giới hạn danh sách lịch sử từ nhà cung cấp, và xử lý khoản thu sau khi phòng được giải phóng.
- Đã chạy lint, typecheck, build, 12 unit, 15 tích hợp và 22 kịch bản Chromium. Checkout mới được kiểm tra trên desktop và layout iPhone 13, Pixel 7. [Luồng và cách tái hiện](docs/PANCAKE.md)

## Mốc dashboard và email giao dịch

| Hạng mục | Kết quả |
|---|---|
| Kiểm tra source | Lint, typecheck, build, 9 unit và 14 tích hợp PostgreSQL đều đạt. |
| Trình duyệt | 22 kịch bản Chromium đạt. Dashboard được kiểm tra ở 1440px trên Chromium và 390px trên WebKit. Tạo voucher từ dashboard và báo giá giảm đúng 15.000đ trên DB thử. Kịch bản Pancake qua kiểm tra sai mã, sai số tiền, báo có lặp, quá hạn và checkout tự chuyển trạng thái. |
| Bản production cục bộ | Smoke test đạt với nhận đặt đã đóng, MFA và ghi tiền thủ công trên DB thử. Compose đã qua kiểm tra cấu hình. VPS chưa được cấp. |
| Email | Kiểm thử tạo và xử lý ba mốc trên database thử. Email nhận phòng chỉ được gửi khi đủ điều kiện xem mã, chứa liên kết đến đơn. Gmail SMTP đã xác thực TLS và chủ khách sạn đã xác nhận thư kiểm tra vào hộp thư đến. Nghiệm thu email tự động từ đơn đặt phòng trên domain thật còn chờ triển khai. |

Review hàng đợi trong [booking-mail.ts](src/modules/mail/booking-mail.ts), nghiệp vụ lên lịch trong [jobs.ts](src/modules/mail/jobs.ts) và các ca tại [operations.test.ts](tests/integration/operations.test.ts). SMTP xử lý thử lại theo lease. Nếu máy dừng sau khi máy chủ mail đã chấp nhận thư, lần thử lại dùng cùng Message-ID. Cần nghiệm thu thư ở inbox trước khi mở bán. Khách vãng lai đổi thiết bị cần quy trình tra cứu đã xác minh hoặc đơn đã lưu vào tài khoản.

Checkout Pancake đã có QR và thông báo báo có ở chế độ thử. Báo có 2.000đ từ QR cửa hàng Techcombank đã xuất hiện trong Open API. Tự xác nhận từng đơn live chờ kiểm chứng mã booking trong nội dung chuyển khoản hoặc QR theo đơn trên checkout ELIO. [Phạm vi và cách thử](docs/PANCAKE.md)

## Mốc tài khoản, chọn giờ và nhận phòng thủ công

SHA chức năng `5c2954a3173a4661c4e5bc661515862831db0f0d`. SHA code bàn giao `fd2bbd437b48524a4964b02d4de16560a08c2c4d` cập nhật tiêu đề checkout sau khi thanh toán. [Diff của mốc này](https://github.com/Yale888810/elio-hotel/compare/35ceb7dd907cb39fd818d5740787072db2ac5d3b...fd2bbd437b48524a4964b02d4de16560a08c2c4d)

| Hạng mục | Cách nghiệm thu và nơi review |
|---|---|
| Lịch và bảng giờ | Mở `/vi`, thử phím mũi tên, đổi tháng, Escape và quay lại tiêu điểm trên desktop. Trên mobile mở bảng giờ ở đáy màn hình, đổi gói và chuyển VI/EN. Giá, giờ trả và số phòng cập nhật qua luồng có sẵn. [Picker](src/components/stay-pickers.tsx) · [Kịch bản trình duyệt](tests/e2e/stay.spec.ts) |
| Tài khoản khách | Mở `/vi/account`. OAuth Google dùng state, nonce, PKCE, kiểm chứng ID token qua thư viện Google và cookie riêng với token phiên được băm tại server. Các đơn gắn bằng ID tài khoản. Đơn vãng lai có thể lưu vào tài khoản khi còn phiên đúng của đơn. [OAuth](src/modules/customer/google.ts) · [Quyền đặt phòng](src/modules/customer/booking.ts) · [Quản lý hồ sơ](src/app/%5Blocale%5D/account/page.tsx) |
| Đăng nhập và tạo owner | Mở `/admin`, kiểm tra hiển thị mật khẩu, MFA và thông báo khi sai thông tin. Trên máy Elio chạy `./scripts/create-owner.ps1 -Username owner` và nhập mật khẩu ẩn. CLI đã được kiểm tra riêng trên DB test, gồm từ chối mật khẩu trống và lưu giá trị dẫn xuất cho vai trò OWNER. [Bootstrap PowerShell](scripts/create-owner.ps1) · [Đăng nhập](src/components/staff/login-form.tsx) |
| PIN thủ công | Với đơn đã thanh toán, vào Lịch phòng → Mã nhận phòng. Nhập PIN đã kiểm tra, gắn đúng phòng và thời hạn, ghi mã mới hoặc thay thế và kiểm tra nhật ký. Khách chỉ thấy mã khi đúng phiên, đã xác minh, trong khung giờ và phòng sẵn sàng. Ghi PIN mã hóa, chống cấp lại bằng chỉ mục duy nhất. Ẩn mã thật chuyển sang chờ thu hồi trên khóa. [Nghiệp vụ mã](src/modules/operations/manual-access.ts) · [Kiểm quyền nhận mã](src/modules/operations/access.ts) |
| Liên hệ | Owner chỉnh trong mục Kênh liên hệ. Trang `/vi/contact` và `/en/contact` ẩn từng kênh trống, kiểm tra tên miền phù hợp khi lưu. Trên 390px kiểm tra nút hỗ trợ và nút đặt phòng có vùng bấm riêng. [Trang khách](src/app/%5Blocale%5D/contact/page.tsx) · [Cấu hình](src/modules/operations/config.ts) |
| SePay mô phỏng | Chạy `ELIO_E2E_MODE=sepay` với `npm.cmd run test:e2e`. Signed webhook HTTP, PostgreSQL và worker chạy thật trên DB thử. Checkout tự chuyển PAID và chỉ hiện PIN thử sau xác minh. [Kịch bản SePay](tests/e2e/sepay.spec.ts) · [Báo cáo người phụ trách ngân hàng](docs/SEPAY-ACCEPTANCE.md) |

Migration mới `20261222040000_guest_accounts_and_manual_access` bổ sung tài khoản khách, phiên, kênh liên hệ, liên kết khách với lịch đặt, thông tin phòng của grant và sổ chống dùng lại PIN. Đã sao lưu và khôi phục bản riêng `elio_restore_20261222011241_test`, chạy migration ở bản khôi phục rồi áp dụng `elio_dev` native. Sau migration vẫn có năm phòng, số lượng đơn, khoảng chiếm phòng và khoản thanh toán khớp với trước. Test chỉ ghi DB riêng.

Web dev đã được khởi động lại sau khi tạo Prisma Client cho schema mới để bỏ client cũ trong bộ nhớ. Kiểm tra trực tiếp tại cổng 3000 gồm trang chủ, tài khoản, liên hệ, quản trị và health PostgreSQL. Worker tiếp tục chạy cùng database local.

| Kiểm tra | Kết quả |
|---|---|
| `npm.cmd run lint`, `npm.cmd run typecheck`, `npm.cmd run build` | Exit 0. Windows và Node 24.9.0. |
| `npm.cmd test`, `npm.cmd run test:integration` | 6 unit và 11 tích hợp PostgreSQL đạt. |
| Playwright Chromium và Firefox | Mỗi engine 14 bài UI và 1 bài webhook SePay đạt. Kiểm tra responsive ở 360, 390, 768, 1440 và 1920px, bàn phím, focus và tách nút hỗ trợ khỏi nút đặt. |
| `npm.cmd run test:production` | Hai chế độ local `disabled` và `manual` đạt, gồm kiểm chứng CSP, MFA, chống dùng lại mã MFA và ghi thanh toán thử. |
| `npm ci` và `npm run build` từ archive source | Đạt trên ổ D ở SHA chức năng `5c2954a`. SHA `fd2bbd4` có build trên repo và kiểm thử riêng cho tiêu đề checkout. |
| Audit và Compose | `npm audit --audit-level=high` trả 0 lỗ hổng. Compose qua `config --quiet`. Docker engine chưa được dùng để dựng staging. |

Ảnh desktop/mobile, trang tài khoản, trang liên hệ, giao diện nhập mã và checkout SePay được giao riêng trong `.local/review/experience/screenshots.zip`. Ảnh dùng dữ liệu thử và phần PIN được che. [Cách chạy lại bài SePay](docs/SEPAY-ACCEPTANCE.md)

Đổi 5 giờ → 24 giờ mất 227 ms trên Chromium và 328 ms trên Firefox, không phát sinh điều hướng document. Ngữ cảnh thứ hai thấy phòng vừa giữ sau 5,443–5,533 giây. Checkout SePay xác nhận đã thanh toán khoảng 4 giây sau ACK trong hai lượt đo. [Bảng số đo SePay](docs/SEPAY-ACCEPTANCE.md#kết-quả-chạy-trên-windows)

**Giới hạn nghiệm thu.** Google chưa có OAuth client thật của khách sạn trong cấu hình máy. Đã kiểm tra redirect OAuth, PKCE, từ chối callback sai state và toàn bộ trang tài khoản bằng phiên thử. Bước đăng nhập qua tài khoản Google thật chờ cấu hình trong [README.md](README.md). Trạng thái mã thật trên khóa do nhân viên xác nhận, TTLock vẫn chờ thiết bị. Chưa mở thanh toán thật và chưa deploy production.

## Hồ sơ của mốc vận hành trước

## Repo và môi trường

- Nhánh `main` trên repository public theo thiết lập hiện tại của chủ. [Yale888810/elio-hotel](https://github.com/Yale888810/elio-hotel)
- SHA gốc `111b5be899d15bd480d0d702b16fcf695c59a3f4`. Mốc giao diện `02d6c013b0b7fd19aca41cb77971956b12948ed4`. Mốc nghiệp vụ `79fd39a9cedba4eea6a5991c2eefbddcfca3f220`. SHA code nghiệm thu `526a190f89d536bdea9bf67c4d4dcc8cb28cc6f2`. [Diff kể từ bản gốc](https://github.com/Yale888810/elio-hotel/compare/111b5be899d15bd480d0d702b16fcf695c59a3f4...526a190f89d536bdea9bf67c4d4dcc8cb28cc6f2)
- Windows PowerShell, Node 24.9.0, npm 11.6.0, Next.js 16.5.3, Prisma 7.10.1, PostgreSQL 18.1 native. Playwright 1.66.1 với Chromium 161.0.8219.4 và Firefox 162.0.1.
- Local dùng PostgreSQL tại `127.0.0.1:55433` và web tại [localhost:3000](http://localhost:3000/vi). Quản trị dùng [localhost:3000/admin](http://localhost:3000/admin). Web và worker được kiểm tra trước bàn giao.

## Chạy lại trên Windows

Trên máy Elio đang dùng, kiểm tra máy đang chọn Node 24 và mở hai cửa sổ PowerShell. Khi web và worker đã hoạt động có thể mở URL ở trên ngay. Các lệnh khởi động thủ công khi cần có trong [README.md](README.md).

```powershell
Set-Location 'D:\KHACHSAN\elio-hotel'
$node24 = Join-Path $env:LOCALAPPDATA 'nvm\v24.9.0'
$env:Path = $node24 + ';' + $env:Path
npm.cmd run dev
```

Trong cửa sổ thứ hai, chuyển đến cùng thư mục, chọn Node 24 và chạy `npm.cmd run worker`. Dùng catalog thử riêng nếu cài mới. Database Elio hiện có đã chạy migration và có bản sao xác minh. Các test ghi chỉ dùng DB với hậu tố `_test`.

## Bản đồ nghiệm thu

| Nhóm | Trạng thái | Điểm review và cách tái hiện |
|---|---|---|
| Tìm phòng và báo giá VI/EN | Kiểm tra local trên PostgreSQL và 2 engine | [stay-form](src/components/stay-form.tsx), [use-live-stay](src/components/use-live-stay.ts), [availability](src/modules/booking/availability.ts). Mở `/vi` hoặc `/en/rooms`, chọn 06:30, đổi 5h → 24h và đổi ngôn ngữ. Kiểm tra giá, giờ ra, nút đặt và lịch bảo trì chỉ chồng gói dài. |
| Giữ chỗ, đổi giờ và khôi phục | Kiểm tra local | [holds](src/modules/booking/holds.ts), [book-stay](src/components/book-stay.tsx), [recovery](src/modules/booking/recovery.ts). Giữ một phòng ở hai ngữ cảnh trình duyệt, xác nhận một giữ thành công. Giá được chốt trên server. Tra cứu dùng phiên riêng, email OTP local hoặc hỗ trợ trực tiếp. |
| Lịch, đặt hộ, đổi phòng và bảo trì | Kiểm tra local | [calendar UI](src/components/staff/calendar.tsx), [orders](src/modules/operations/orders.ts), [staff operations API](src/app/api/staff/operations/route.ts). Đăng nhập quản trị, chọn ngày, nhập đơn nguồn điện thoại/Zalo/Facebook. Hai thao tác đồng thời trên cùng version được phân xử ở server. |
| Cấu hình, giá và gallery | Kiểm tra local | [owner console](src/components/staff/owner.tsx), [cấu hình](src/modules/operations/config.ts), [photos](src/modules/catalog/photos.ts). Xem trước giá ngày cụ thể và số đơn đã giữ giá. Chủ lưu thay đổi theo version cấu hình. Ảnh upload được chuyển WebP, bỏ metadata và lưu ngoài build. |
| Buồng phòng, tài khoản và báo cáo | Kiểm tra local | [calendar queries](src/modules/operations/calendar.ts), [report](src/modules/operations/report.ts), [MFA](src/modules/staff/mfa.ts). Tài khoản dọn chỉ thấy nhiệm vụ, giờ và mã phòng. Kiểm thử sản xuất local dùng MFA. Báo cáo tách giao dịch thử với doanh thu thực, có ngày/tháng/năm. |
| Voucher, gia hạn và hủy/hoàn | Kiểm tra local với dữ liệu giả | [prices](src/modules/booking/prices.ts), [extensions](src/modules/booking/extensions.ts), [orders](src/modules/operations/orders.ts). Xem giá chênh lệch trong checkout, hạn giữ phần kéo dài và xác nhận test. Chủ ghi quyết định hủy và số dự kiến hoàn rồi ghi mã đối soát khi hoàn thủ công. |
| Thanh toán thủ công | Kiểm thử production local | [settlement](src/modules/payments/settlement.ts), [production smoke](tests/production-smoke.ts). Nhân viên xác minh tiền độc lập trước khi ghi nhận. Smoke dùng một khoản tổng hợp trên test DB. |
| SePay và VPBank | Adapter chạy với webhook giả có ký, chờ xác minh bên thứ ba | [sepay adapter](src/modules/payments/sepay.ts), [webhook route](src/app/api/payments/sepay/route.ts). Kiểm tra định danh tài khoản, VA, mã đơn, số tiền, chiều và mốc thời gian. Lỗi đối soát vào hàng chờ. Cần xác nhận dữ liệu thực từ tài khoản chính hoặc VA trước khi bật. |
| Quyền vào phòng và TTLock | Nhân viên hỗ trợ và simulator local đã kiểm tra. Thiết bị thật đang chờ. | [access và outbox](src/modules/operations/access.ts), [worker](scripts/worker.ts). Test mất kết nối, retry, khung hiển thị và thu hồi mô phỏng. Adapter gọi thiết bị thật cần model, vùng API, gateway và kiểm chứng ghi/đọc lại. |
| Sao lưu và hạ tầng | Restore PostgreSQL native đạt. Compose qua kiểm tra cấu hình. | [Compose](compose.production.yaml), [Caddy](deploy/Caddyfile), [runbook](deploy/RUNBOOK.md). Docker Desktop chưa trả lời từ engine, nên chưa chạy build image, Caddy HTTPS, volume hoặc healthcheck trong container. |

## Migration và bảo toàn dữ liệu

- `20261222010000_operations` bổ sung vận hành, chiếm lịch gia hạn, ảnh, đối soát, audit, xác minh, dọn phòng, hủy, quyền vào phòng, khôi phục, voucher và cấu hình. Giữ exclusion constraint PostgreSQL cùng quy ước khoảng thời gian nửa mở.
- `20261222020000_security` thêm trường MFA, snapshot chính sách trên booking và trường phục vụ duyệt hủy. Đơn cũ được bảo toàn với trường bổ sung nullable hoặc có mặc định.
- `20261222030000_voucher_slots` tạo ràng buộc chống cấp hai lượt cho cùng vị trí voucher. Luồng tạo giữ phòng khóa hàng voucher rồi phân bổ lượt.
- `npm.cmd run db:backup-local` tạo bản sao custom dưới `.local/backups` và khôi phục vào database riêng có tên kết thúc `_test`. Sau khi xác nhận đủ năm phòng và áp dụng thành công ba migration trên bản khôi phục, đã chạy migration lên `elio_dev` trên cổng 55433. Đối chiếu số phòng, đơn, khoảng chiếm phòng và thanh toán trước/sau đều khớp. Cách quay lại và đối soát giao dịch sau thời điểm backup nằm trong [runbook](deploy/RUNBOOK.md).

## Ảnh và số đo

Ảnh dùng dữ liệu kiểm thử và được giao riêng trong `.local/review/screenshots.zip`, với hai thư mục `chromium` và `firefox`. Mỗi thư mục có `home-360.png`, `home-390.png`, `home-768.png`, `home-1440.png`, `home-1920.png`, `rooms-before.png`, `rooms-after.png`, `review-stay.png`, `checkout-fixture.png`, `timeline-fixture.png` và `timeline-mobile-fixture.png`.

Test bắt đầu từ 06:30. Gói 5h trả 11:30 với giá 275.000đ và 325.000đ. Gói 24h trả 06:30 hôm sau với giá 550.000đ và 650.000đ. Một khoảng bảo trì cho phòng 101 chỉ chồng gói dài. Playwright đo từ click đến kết quả mới, từ lúc ngữ cảnh A giữ thành công đến khi B thấy không đặt được và từ lúc fixture đổi thời hạn đến khi B thấy phòng lại. Test đếm lần document navigation trước khi chuyển ngôn ngữ hoặc sang checkout. [Kịch bản Playwright](tests/e2e/stay.spec.ts)

| Engine | 5h → 24h | B thấy mất chỗ | B thấy trả chỗ | Điều hướng document |
|---|---:|---:|---:|---:|
| Chromium | 916 ms | 5.139 ms | 4.496 ms | 0 |
| Firefox | 819 ms | 5.133 ms | 4.995 ms | 0 |

Đây là số đo của lượt nghiệm thu cuối trong lúc máy còn chạy cài đặt và build. Mốc nghiệp vụ trước đó ghi nhận 173–264 ms cho đổi gói và 5,447–5,469 giây để ngữ cảnh thứ hai thấy phòng vừa giữ.

## Kết quả chạy

| Lệnh | Kết quả |
|---|---|
| `npm.cmd run lint`, `npm.cmd run typecheck` | Exit 0 |
| `npm.cmd test` | Exit 0, 6 pass, 0 fail, 0 skip |
| `npm.cmd run db:test:prepare`, `npm.cmd run test:integration` | Hai lệnh exit 0. 10 pass, 0 fail, 0 skip trên PostgreSQL thật. |
| `npm.cmd run test:e2e` | Cả hai lần chạy exit 0. Chromium và Firefox, mỗi engine 9 pass, 0 fail, 0 skip. |
| `npm.cmd run build`, `npm.cmd run test:production` | Hai lệnh exit 0. Chế độ disabled kiểm tra health, CSP nonce, đóng nhận đặt và chặn mock. Chế độ manual kiểm tra MFA, chặn dùng lại mã và ghi nhận khoản thử. |
| `npm.cmd ci --prefer-offline --no-audit`, `npm.cmd run build` từ git archive | Hai lệnh exit 0. Cài 624 gói từ lockfile, build trên ổ D với SHA code nghiệm thu và source sạch. Audit chạy ở bước riêng. |
| `npm.cmd audit --audit-level=high` | Exit 0, 0 lỗ hổng theo kết quả npm audit tại thời điểm chạy. |
| `docker compose --env-file .env.example -f compose.production.yaml config --quiet` | Exit 0. Docker Engine Windows không trả kết quả cho lệnh kiểm tra phiên bản server. |
| Gitleaks | Các thay đổi từ SHA gốc qua SHA code nghiệm thu được quét với kết quả 0 phát hiện. |

Đã xem ảnh Playwright thực của trang chủ, danh sách trước/sau, checkout và lịch nhân viên. Kiểm thử trình duyệt chạy ở các chiều rộng nêu trên, có bàn phím và reduced motion. Bản build chạy trên Windows với PostgreSQL native. Firefox có cảnh báo hydration trong lúc Playwright chèn `caret-color` khi chụp ảnh. Phần nhìn trên thiết bị di động vật lý, Caddy và TLS, gửi thư thật, SePay live và khóa thật chờ nghiệm thu riêng. Lượt cài đầu trên ổ C gặp `ENOSPC`, đã chuyển thư mục kiểm thử sang ổ D và chạy lại. Cảnh báo deprecation của ESLint 9 xuất hiện ở clean install. Giữ phiên bản đang tương thích với cấu hình dự án.

## Quyết định mở bán

- **Chạy thử local**. Có thể dùng với dữ liệu mẫu và nhà cung cấp mô phỏng. Các URL, lệnh và ảnh được ghi ở trên.
- **Nhận đặt với nhân viên**. Có luồng thu tiền manual, đặt hộ, kiểm tra danh tính và nhận phòng tại quầy. Trước khi dùng với khách, chủ xác nhận giá, ngày lễ/phụ thu, giờ, đệm dọn, mã/tên phòng, ảnh thật, số liên hệ, chính sách hủy/hoàn, xác minh lưu trú và kênh khôi phục. Cần diễn tập staging riêng với HTTPS, backup và MFA. Chưa bật mở bán production.
- **Tự nhận phòng**. Chưa sẵn sàng do TTLock chưa có model, vùng, gateway và thử thực tế. QR SePay cần mẫu webhook và cấu hình tài khoản chính hoặc VA đã được xác nhận. Tích hợp email thật chờ kênh đã duyệt.
- Tên biến thanh toán để nối khi có thông tin gồm `SEPAY_AUTH`, `SEPAY_WEBHOOK_SECRET`, `SEPAY_ACCOUNT_MATCH`, `SEPAY_EXPECTED_ACCOUNT`, `SEPAY_EXPECTED_SUBACCOUNT`, `SEPAY_QR_BANK`, `SEPAY_QR_ACCOUNT`, `SEPAY_LIVE_VERIFIED`. Môi trường staging dùng cấu hình riêng cho `PUBLIC_URL`, `APP_SECRET`, `POSTGRES_PASSWORD`, `PAYMENT_PROVIDER`, `LOCK_PROVIDER`, `BOOKING_OPEN`. Cài MFA dùng `ELIO_TOTP_SECRET` tại máy vận hành.

Tài liệu dùng để triển khai và xác định bước còn chờ. [SePay Webhooks](https://docs.sepay.vn/tich-hop-webhooks.html) · [Xác thực webhook](https://developer.sepay.vn/vi/sepay-webhooks/xac-thuc) · [Tài khoản và VA](https://developer.sepay.vn/vi/sepay-webhooks/tai-khoan-ngan-hang) · [TTLock Passcode Guide](https://euopen.ttlock.com/document-pages/en/userGuide/passcode)
