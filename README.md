# Elio Hotel

Website đặt phòng theo giờ của Elio Hotel tại Cần Thơ. Phase 1 lưu báo giá, lượt giữ và thanh toán mô phỏng vào PostgreSQL. Bản xem thử dành cho localhost.

## Chạy trên Windows PowerShell

Cài Node.js 24 LTS và Docker Desktop. Máy triển khai đã dùng Node v24.9.0, npm 11.6.0 và PostgreSQL 17 trong Docker. Dùng npm.cmd để tránh chính sách chạy script PowerShell chặn npm.ps1.

Trong thư mục dự án, tạo .env nếu chưa có. Hai secret dưới đây được sinh ngay tại máy, mỗi máy tạo một bộ.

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

Bản đang mở ở localhost dùng PostgreSQL 18 trực tiếp trên cổng 55433 sau khi Docker Desktop ngừng phản hồi. DATABASE_URL trong .env đã trỏ tới cụm riêng của Elio. Khi mở lại PowerShell, dùng Node 24. Nếu máy đang chọn Node 22, có thể dùng phiên bản có sẵn cho cửa sổ hiện tại bằng các lệnh sau.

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

1. Chọn ngày, giờ và gói ở trang chủ rồi bấm **Xem phòng trống**.
2. Chọn một phòng, xem ngày giờ vào/ra và số tiền, sau đó nhập tên thử cùng số điện thoại thử dạng 0901234567.
3. Sau khi giữ phòng, mở lại cùng khung giờ ở cửa sổ riêng tư. Phòng đó phải hiện chưa trống.
4. Trở về cửa sổ ban đầu, chọn **Mô phỏng đã thanh toán** và tải lại trang xác nhận. Mã lượt giữ có thể dùng ở trang tra cứu trên cùng trình duyệt trong tối đa hai giờ.

Giá mẫu là 275.000đ và 550.000đ cho Elio Serein, 325.000đ và 650.000đ cho Elio Lumière. Gói mặc định dài 5 giờ hoặc 24 giờ, bắt đầu mỗi 30 phút, có 30 phút đệm. Ngày bắt đầu theo giờ Việt Nam quyết định giá. Giá theo ngày cụ thể được ưu tiên trước giá cuối tuần, rồi đến giá thường. Dữ liệu mẫu chỉ có giá thường. Lượt giữ hết hạn sau tối đa 10 phút hoặc tới giờ nhận nếu đến sớm hơn.

## Tài khoản chủ và lịch phòng

Tạo tài khoản chủ cục bộ trước khi mở [lịch quản trị](http://localhost:3000/admin).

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

Đăng nhập bằng tên owner và mật khẩu vừa đặt. Chuyển lịch sang ngày nhận phòng đã chọn. Lịch hiển thị giữ chỗ, đặt thử, đệm dọn và bảo trì khi có dữ liệu. Phần vận hành hiện cho phép xem lịch và chi tiết các lượt thử.

## Kiểm thử và build

```powershell
npm.cmd run lint
npm.cmd run typecheck
npm.cmd test
npm.cmd run db:test:prepare
npm.cmd run test:integration
npm.cmd exec -- playwright install chromium
npm.cmd run test:e2e
npm.cmd run build
npm.cmd audit --audit-level=high
```

Test tích hợp và E2E dùng database riêng tên elio_test. Nếu cần đường dẫn riêng, đặt ELIO_TEST_DATABASE_URL tới một database localhost có tên kết thúc bằng _test. Playwright khởi động web riêng ở cổng 3105.

Build là bước xác minh mã nguồn. Khi chạy bằng npm.cmd run start, đặt PAYMENT_PROVIDER=disabled và LOCK_PROVIDER=disabled. Kiểm tra cấu hình lúc khởi động từ chối provider mock trong NODE_ENV=production. Để thử thanh toán mô phỏng, dùng npm.cmd run dev.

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

- src/app chứa trang khách, màn hình lịch và API. src/modules chứa catalog, giá, giữ phòng, thanh toán mô phỏng và xác thực nhân viên.
- prisma/migrations áp dụng ràng buộc chồng lịch. Occupancy gộp các khoảng giữ, đặt và bảo trì. Khoảng chặn gồm thời gian ở cộng đệm dọn và dùng mốc kết thúc mở.
- public/images chứa ba ảnh minh họa do công cụ ImageGen tạo. Chủ có thể thay ảnh thật và logo khi sẵn sàng.

Các prompt dùng với ImageGen tích hợp

- Hero. Use case: photorealistic-natural. A single wide 3:2 editorial architectural concept photograph for a quiet boutique hotel in Can Tho, Vietnam. Interior with rich dark smoked-walnut slatted walls and quiet shadow in the left half (text overlay will be added in HTML), low cream linen seating, tall opening and honey sunlight in the right half, tropical greenery just beyond a large window, travertine floor, careful restrained Vietnamese modernist detailing. Magazine-grade architectural photography, realistic material grain, late-afternoon chiaroscuro, elegant and intimate, substantial dark negative space to the left. No people, no logos, no text, no watermark. The scene is an illustrative concept, not an existing property.
- Serein. Photorealistic architectural concept of a restrained Vietnamese boutique hotel guest room for editorial website imagery. Wide landscape composition, intimate room with linen and a dark walnut headwall, subtle rice paper bedside lantern and warm natural light, taupe plaster, soft olive accents, absolutely uncluttered. Architectural editorial film photography with natural material texture and no people or text. This is an illustrative concept for a hotel website, not an existing property.
- Lumière. One distinctive original landscape 3:2 photorealistic editorial architectural concept for a Vietnamese boutique hotel, a room with a broad low ivory bed in the foreground, textured olive-brown lacquer screen, a simple sculptural clay vessel and an expansive floor-to-ceiling amber-lit linen curtain. View framed obliquely from the left, daylight filtering from the right, subtly refined, ample negative space and visual calm. Dark wood and warm muted cream palette. No words, no logo, no people. Illustrative hotel concept, no representation of an actual property.

Xem STATUS.md để biết các bước đã kiểm thử và phạm vi từng giai đoạn.
