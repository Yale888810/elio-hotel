# Elio Hotel

[Nghiệm thu bản phát hành](docs/RELEASE-CHECKLIST.md) · [Kiểm tra Pancake POS trên localhost](docs/PANCAKE.md)

Website đặt phòng theo giờ của Elio Hotel tại Cần Thơ. Bản nghiệm thu chạy trên PostgreSQL, có lịch chọn ngày, bảng chọn giờ, đăng nhập Google cho khách, quản lý PIN có hỗ trợ và liên hệ cấu hình từ trang quản trị. Xem [REVIEW-HANDOFF.md](REVIEW-HANDOFF.md) để biết bằng chứng và phần chờ nghiệm thu thực tế.

## Chạy trên Windows PowerShell

Cài Node.js 24 LTS. Dùng `npm.cmd` trong PowerShell. Quy trình dưới đây dùng Docker Desktop và PostgreSQL 17 cho một database mới. Nếu đã có database trên máy Elio, dùng mục tiếp theo.

Trong thư mục dự án, tạo `.env` nếu chưa có. Hai secret dưới đây được sinh tại máy. Chỉ chạy seed khi tạo catalog mẫu trên database mới.

```powershell
Set-Location 'D:\KHACHSAN\elio-hotel'
if (-not (Test-Path -LiteralPath .env)) {
  $dbPassword = node -p "require('node:crypto').randomBytes(24).toString('hex')"
  $appSecret = node -p "require('node:crypto').randomBytes(32).toString('hex')"
  $content = (Get-Content .env.example -Raw).Replace('replace-with-local-db-password', $dbPassword).Replace('replace-with-64-hex-characters', $appSecret)
  [IO.File]::WriteAllText((Join-Path (Get-Location) '.env'), $content)
}
npm.cmd ci
docker compose up -d --wait db
npm.cmd run db:migrate
npm.cmd run db:seed
npm.cmd run dev
```

Mở [Elio Hotel](http://localhost:3000/vi) hoặc [tiếng Anh](http://localhost:3000/en). Dùng chính hostname và cổng trong PUBLIC_URL khi thử các nút giữ phòng và thanh toán. Hai hostname localhost và 127.0.0.1 có cookie riêng.

Trong PowerShell thứ hai, chạy `npm.cmd run worker` để chủ động giải phóng các lượt giữ hết hạn. Tìm phòng và giao dịch giữ mới cũng xử lý mốc hết hạn khi worker đang dừng.

Nếu Docker báo lỗi kết nối engine, mở Docker Desktop và chờ engine chạy. Nếu cổng 3000 bận, sửa PUBLIC_URL trong .env và dùng `npm.cmd run dev -- --port 3001`. Nếu cổng PostgreSQL 55432 bận, đổi cả POSTGRES_PORT và cổng trong DATABASE_URL. Với PostgreSQL cài trực tiếp, tạo database trống và đặt DATABASE_URL tương ứng. Role chạy migration cần quyền tạo extension btree_gist.

### Nếu đang tiếp tục trên máy đã bàn giao

Bản hiện tại dùng PostgreSQL 18 trực tiếp trên cổng 55433. `DATABASE_URL` trong `.env` trỏ tới cụm riêng của Elio. Dùng Node 24. Nếu PowerShell đang chọn Node 22, đổi PATH trong cửa sổ hiện tại.

```powershell
$node24 = Join-Path $env:LOCALAPPDATA 'nvm\v24.9.0'
$env:Path = $node24 + ';' + $env:Path
node --version
```

Nếu PostgreSQL local đã dừng, khởi động lại từ thư mục dự án. Chỉ chạy lệnh start khi status báo đã dừng. Sau đó chạy npm.cmd run dev và mở worker ở cửa sổ khác nếu cần.

```powershell
$pgCtl = 'D:\TOYS\POSTGRES\bin\pg_ctl.exe'
& $pgCtl -D .local\postgres-data status
& $pgCtl -D .local\postgres-data -l .local\postgres-native.log -o '-p 55433 -h 127.0.0.1' -w start
```

Để quay về cụm Docker đã khởi tạo khi Docker Desktop hồi phục, kiểm tra cấu hình được giữ trong .local/docker.env và dùng lại DATABASE_URL tương ứng. Hai cụm có dữ liệu riêng. Sao lưu bằng pg_dump trước khi chuyển dữ liệu giữa hai cụm.


## Thử luồng của khách

1. Chọn ngày, giờ và gói ở trang chủ. Giá và phòng trống cập nhật tự động. Bấm **Xem phòng trống** để mở danh sách.
2. Chọn một phòng, xem ngày giờ vào/ra và số tiền, sau đó nhập tên thử cùng số điện thoại thử dạng 0901234567.
3. Sau khi giữ phòng, mở lại cùng khung giờ ở cửa sổ riêng tư. Phòng đó phải hiện chưa trống.
4. Trở về cửa sổ ban đầu, chọn **Mô phỏng đã thanh toán** và tải lại trang xác nhận. Trang tra cứu hỗ trợ phiên hiện tại. Với email thử đã nhập khi giữ phòng, có thể nhận mã một lần trong hộp thư local và mở từ một trình duyệt khác.

ELIO bán hai phòng Serein và Lumière theo ba ca cố định. Ca chiều 14:00–17:00 và ca tối 18:00–21:00 có giá tạm 199.000đ cho Serein và 249.000đ cho Lumière. Ca qua đêm 22:00–12:00 hôm sau có giá tạm 349.000đ và 449.000đ. Quản trị chỉnh giá từng ca với ưu tiên ngày cụ thể, cuối tuần rồi đến giá thường. Khách chọn trong vòng 30 ngày và giữ phòng tối đa 10 phút, rút ngắn nếu sắp đến ca. Hệ thống giữ thời gian và giá của đơn cũ.

## Tài khoản chủ và lịch phòng

Tạo tài khoản chủ cục bộ trước khi mở [lịch quản trị](http://localhost:3000/admin).

Chạy `./scripts/create-owner.ps1 -Username owner` tại PowerShell để nhập mật khẩu ẩn trên terminal. Nếu PowerShell yêu cầu dùng các lệnh trực tiếp, chạy khối bên dưới từ thư mục dự án. Mật khẩu phải dài 14–128 ký tự.

```powershell
$ownerPassword = Read-Host 'Nhập mật khẩu chủ từ 14 ký tự' -AsSecureString
$passwordPointer = [Runtime.InteropServices.Marshal]::SecureStringToBSTR($ownerPassword)
try {
  $env:ELIO_OWNER_PASSWORD = [Runtime.InteropServices.Marshal]::PtrToStringBSTR($passwordPointer)
  npm.cmd run staff:create-owner -- owner
} finally {
  Remove-Item Env:ELIO_OWNER_PASSWORD -ErrorAction SilentlyContinue
  [Runtime.InteropServices.Marshal]::ZeroFreeBSTR($passwordPointer)
  $ownerPassword.Dispose()
}
```

Đăng nhập bằng tên owner và mật khẩu vừa đặt. Chuyển lịch sang ngày nhận phòng đã chọn. Lịch hiển thị giữ chỗ, đơn đặt, đệm dọn và bảo trì khi có dữ liệu. Owner và quản lý có thể nhập hộ, xử lý lịch, xác minh khách, nhận/trả phòng và theo dõi yêu cầu hủy. Owner quản lý giá, chính sách, voucher, tài khoản, đối soát, báo cáo và ghi nhận hoàn tiền đã thực hiện theo quy trình. Owner hoặc quản lý có thể tải ảnh phòng lên. Tài khoản dọn chỉ thấy phòng, giờ và nhiệm vụ.

Trong dashboard owner, chọn **Tạo voucher** để đặt mã, số tiền giảm, khoảng hiệu lực, số lượt và phạm vi áp dụng. Vào **Lịch và mã nhận phòng** để mở đơn đã thanh toán, xác minh khách và ghi PIN đã cài trên khóa. Checkout chỉ mở PIN trong khung giờ hợp lệ khi phòng sẵn sàng.

Mục **Kênh liên hệ** cho owner chỉnh hotline, email, địa chỉ và liên kết Facebook, Messenger, Zalo, Google Maps. Trang Liên hệ chỉ hiển thị kênh đã điền. Trên mobile, nút hỗ trợ nằm bên trái và thanh đặt phòng nằm bên phải.

## Đăng nhập Google cho khách

Tạo OAuth client loại Web application trên Google Cloud, cấu hình màn hình đồng ý và danh sách tài khoản thử. Điền `GOOGLE_CLIENT_ID` và `GOOGLE_CLIENT_SECRET` vào cấu hình riêng của môi trường. Với `PUBLIC_URL=http://localhost:3000`, đăng ký callback `http://localhost:3000/api/auth/google/callback`. Trên staging dùng đúng origin HTTPS của staging và cùng đường dẫn callback. Khởi động lại web sau khi thêm cấu hình. [Google OpenID Connect](https://developers.google.com/identity/openid-connect/openid-connect)

Menu Tài khoản có lịch sử, liên kết chi tiết đơn, tên và số điện thoại. Khách đặt khi đã đăng nhập thấy đơn trong lịch sử. Để lưu một đơn vãng lai, mở lại checkout từ trình duyệt đang có phiên của đơn, đăng nhập nếu cần và chọn **Lưu đơn vào tài khoản**. Email Google hiển thị theo tài khoản đã xác thực. Admin dùng tài khoản nhân viên và MFA riêng.

## Email đặt phòng và nhận phòng

Worker xử lý email ghi nhận yêu cầu đặt, xác nhận thanh toán và thông báo khi mã nhận phòng đã sẵn sàng. Khách mở liên kết vào đơn đã xác thực để xem PIN. Khách có thể mở đơn qua tài khoản đã lưu đơn hoặc dùng quy trình hỗ trợ tra cứu nếu đổi thiết bị. Trên localhost, dùng email mẫu và xem các file `.eml` trong `.local/mail-preview`. Mở `npm.cmd run worker` cùng web nếu chạy chế độ local thông thường. Lệnh `npm.cmd run pancake:preview` tự chạy worker cho database thử.

Trên VPS, cấu hình `MAIL_FROM`, `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`, `SMTP_PASSWORD` trong file môi trường riêng. Với Gmail dùng cổng 587 và mật khẩu ứng dụng của tài khoản gửi. `npm.cmd run mail:check` kiểm tra đăng nhập SMTP bằng TLS. Theo dõi hàng đợi email trong `/admin`. [Triển khai và nghiệm thu](deploy/RUNBOOK.md)

## Kiểm thử và build

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run db:test:prepare
npm.cmd run test:integration
npm.cmd exec -- playwright install chromium
npm.cmd run test:e2e
$env:ELIO_E2E_MODE = 'sepay'
npm.cmd run test:e2e
Remove-Item Env:ELIO_E2E_MODE
npm.cmd run build
npm.cmd run test:production
npm.cmd audit --audit-level=high
```

Test tích hợp và E2E dùng database riêng tên elio_test. Nếu cần đường dẫn riêng, đặt ELIO_TEST_DATABASE_URL tới một database localhost có tên kết thúc bằng _test. Playwright khởi động web riêng ở cổng 3105.

Build là bước xác minh mã nguồn. Khi chạy bằng npm.cmd run start, đặt PAYMENT_PROVIDER=disabled và LOCK_PROVIDER=disabled. Kiểm tra cấu hình lúc khởi động từ chối provider mock trong NODE_ENV=production. Để thử thanh toán mô phỏng, dùng npm.cmd run dev.

## Thiết lập vận hành và kiểm tra bổ sung

- Tìm phòng cập nhật tại chỗ và tự đồng bộ thay đổi mỗi 5 giây khi tab đang hiển thị. Checkout hỏi trạng thái sau mỗi khoảng 3 giây.
- Khi chạy ngoài bản xem thử, nhân viên cần MFA. Tạo seed TOTP 20 byte trong công cụ xác thực hoặc kho bí mật ở máy vận hành, đặt seed Base32 vào ELIO_TOTP_SECRET bằng môi trường an toàn và chạy npm.cmd run staff:set-mfa -- owner. Không gửi seed hay mã MFA qua chat. Tài khoản được nạp lại MFA cần đăng nhập lại.
- Chạy test Firefox bằng npm.cmd exec -- playwright install firefox, sau đó đặt $env:ELIO_BROWSER='firefox' rồi chạy npm.cmd run test:e2e. Bỏ biến này để quay lại Chromium.
- npm.cmd run db:backup-local sao lưu PostgreSQL Windows hiện tại vào .local/backups, khôi phục vào database riêng có hậu tố _test và kiểm chứng số phòng. PG_BIN cho phép đổi đường dẫn công cụ PostgreSQL. Sau khi migration có bản sao đã kiểm chứng, áp dụng npm.cmd run db:migrate lên database hiện có. Giữ nguyên dữ liệu, không chạy seed trên database đang vận hành.
- Cấu hình Compose Caddy + web + worker + PostgreSQL nằm trong compose.production.yaml. [Runbook staging và production](deploy/RUNBOOK.md) có các bước triển khai có điều kiện, sao lưu và khôi phục.

## Chế độ thanh toán và nhận phòng

- `PAYMENT_PROVIDER=mock` dùng cho dev trên loopback. `manual` cho nhân viên ghi nhận tiền đã kiểm tra độc lập. `disabled` khóa luồng thanh toán. `pancake` dùng Payment Link với QR động Techcombank và worker đối soát. Xem [hướng dẫn kiểm thử Pancake](docs/PANCAKE.md). `sepay` cần cấu hình tài khoản chính hoặc VA và xác nhận hợp đồng dữ liệu trước khi bật.
- Bộ test `ELIO_E2E_MODE=sepay` khởi động web với `SEPAY_SIMULATION=true`, database riêng có hậu tố `_test` và thông tin ký sinh cho từng lượt chạy. Trang checkout có nhãn mô phỏng và ẩn QR. [Báo cáo nghiệm thu SePay](docs/SEPAY-ACCEPTANCE.md)
- `LOCK_PROVIDER=disabled` chuyển khách sang nhận phòng có nhân viên hỗ trợ. Dev local có thể nhập PIN thử nghiệm từ lịch quản trị. Chế độ `mock` cho phép worker tạo PIN thử khi điều kiện nhận phòng đạt. Thiết lập PIN thật cần môi trường HTTPS đã được duyệt, `LOCK_PROVIDER=manual`, và nhân viên xác nhận đã thử mã trên đúng khóa trong khung giờ của đơn. TTLock chờ model, vùng API, gateway và nghiệm thu thiết bị.
- Khi đổi hoặc thu hồi PIN thật, nhân viên thao tác trên khóa và xác nhận trong lịch quản trị. Mã có thể được ẩn trước để chờ thu hồi thiết bị. Nhật ký ghi người, giờ, trạng thái và phòng. Sổ dấu vân tay của PIN chặn cấp lại PIN đã từng ghi nhận. Giữ `APP_SECRET` ổn định trong một môi trường để các giá trị đã bảo vệ và sổ PIN tiếp tục hoạt động khi khởi động lại.
- Email OTP dùng hộp thư thử ở local. Khi chạy cho khách thật, tra cứu từ thiết bị khác cần nhân viên xác minh và cấp mã dùng một lần theo quy trình đã duyệt.


## Sao lưu và khôi phục bản local

`docker compose stop db` dừng PostgreSQL và giữ volume. Nếu cần bản sao, dùng PowerShell sau từ thư mục dự án. Bản sao có thể chứa dữ liệu nhập khi thử, hãy lưu vào chỗ riêng.

```powershell
docker compose exec -T db pg_dump -U elio -d elio_dev -Fc -f /tmp/elio-dev.dump
docker compose cp db:/tmp/elio-dev.dump ./elio-dev.dump
```

Khôi phục vào database trống khác tên trước khi đổi DATABASE_URL. Ví dụ bên dưới giả định tài khoản Docker của database là elio.

```powershell
docker compose cp ./elio-dev.dump db:/tmp/elio-restore.dump
docker compose exec -T db createdb -U elio elio_restore
docker compose exec -T db pg_restore --exit-on-error -U elio -d elio_restore /tmp/elio-restore.dump
```

Nếu cần môi trường thử mới, đặt POSTGRES_DB và tên database trong DATABASE_URL thành tên mới, tạo database bằng createdb rồi chạy lại migration và seed. Cách này giữ dữ liệu thử cũ trong database cũ.

Với cụm PostgreSQL chạy trực tiếp trên Windows, dùng pg_dump.exe, createdb.exe và pg_restore.exe trong thư mục bin của PostgreSQL. Cụm đang chạy trên máy bàn giao ở 127.0.0.1:55433. Tùy chọn -W sẽ hỏi mật khẩu database trong PowerShell. Dùng mật khẩu POSTGRES_PASSWORD trong .env.

```powershell
$pgBin = 'D:\TOYS\POSTGRES\bin'
& (Join-Path $pgBin 'pg_dump.exe') -h 127.0.0.1 -p 55433 -U elio -W -d elio_dev -Fc -f .local\elio-dev.dump
& (Join-Path $pgBin 'createdb.exe') -h 127.0.0.1 -p 55433 -U elio -W elio_restore
& (Join-Path $pgBin 'pg_restore.exe') -h 127.0.0.1 -p 55433 -U elio -W --exit-on-error -d elio_restore .local\elio-dev.dump
```


## Mã nguồn và ảnh

- `src/app` chứa trang khách, lịch và API. `src/modules` chứa catalog, giá, giữ phòng, đổi đơn, thanh toán, đối soát, báo cáo, khôi phục và quyền truy cập.
- prisma/migrations áp dụng ràng buộc chồng lịch. Occupancy gộp các khoảng giữ, đặt và bảo trì. Khoảng chặn gồm thời gian ở cộng đệm dọn và dùng mốc kết thúc mở.
- public/images chứa ba ảnh minh họa do công cụ ImageGen tạo. Chủ có thể thay ảnh thật và logo khi sẵn sàng.

Các prompt dùng với ImageGen tích hợp

- Hero. Use case: photorealistic-natural. A single wide 3:2 editorial architectural concept photograph for a quiet boutique hotel in Can Tho, Vietnam. Interior with rich dark smoked-walnut slatted walls and quiet shadow in the left half (text overlay will be added in HTML), low cream linen seating, tall opening and honey sunlight in the right half, tropical greenery just beyond a large window, travertine floor, careful restrained Vietnamese modernist detailing. Magazine-grade architectural photography, realistic material grain, late-afternoon chiaroscuro, elegant and intimate, substantial dark negative space to the left. No people, no logos, no text, no watermark. The scene is an illustrative concept, not an existing property.
- Serein. Photorealistic architectural concept of a restrained Vietnamese boutique hotel guest room for editorial website imagery. Wide landscape composition, intimate room with linen and a dark walnut headwall, subtle rice paper bedside lantern and warm natural light, taupe plaster, soft olive accents, absolutely uncluttered. Architectural editorial film photography with natural material texture and no people or text. This is an illustrative concept for a hotel website, not an existing property.
- Lumière. One distinctive original landscape 3:2 photorealistic editorial architectural concept for a Vietnamese boutique hotel, a room with a broad low ivory bed in the foreground, textured olive-brown lacquer screen, a simple sculptural clay vessel and an expansive floor-to-ceiling amber-lit linen curtain. View framed obliquely from the left, daylight filtering from the right, subtly refined, ample negative space and visual calm. Dark wood and warm muted cream palette. No words, no logo, no people. Illustrative hotel concept, no representation of an actual property.

Xem STATUS.md để biết các bước đã kiểm thử và phạm vi từng giai đoạn.
