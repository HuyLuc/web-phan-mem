# Triển khai NOVIX ngày 15/12/2026

## Kết quả

- Website: https://thieuhuyluc.cv, DNS A `52.220.94.9`, TTL 300 tại ola.cv.
- Server: `ubuntu@52.220.94.9`, ARM64; ứng dụng cũ `huyluc.duckdns.org` được giữ nguyên.
- Mã nền `6aefa72`; mã triển khai, payOS và mobile được lưu trong Git cùng báo cáo này.
- Release hiện tại: `/opt/novix/releases/6aefa72-mobile-review-20261215`; `current` liên kết tới release này.
- Backend image: `novix-backend:6aefa72-payos1`; MinIO image: `novix-minio:2025-10-15-novix1`.
- Stack Compose `novix`: backend, PostgreSQL 16 và MinIO đều healthy.
- PostgreSQL: migration `0012_payos_payments` (head), volume riêng, không mở cổng ra host.
- API loopback `127.0.0.1:8011`, MinIO loopback `127.0.0.1:9012`.
- Caddy hiện hữu phục vụ cả hai domain, NOVIX có chứng chỉ HTTPS hợp lệ.
- Backup Caddy trước thay đổi: `/etc/caddy/Caddyfile.before-novix-20261215T035958Z`.
- Production environment `/opt/novix/production.env`, quyền 0600; khóa riêng cho NOVIX.

## MinIO

Build từ mã nguồn chính thức đã ghim trong Dockerfile; không dùng image, tài khoản
hoặc volume của ứng dụng cũ. Console tắt, Admin API không có route công khai.

Bucket `novix-releases` và `novix-backups` đều private, mỗi bucket có service account
riêng. Backend chỉ có khóa của bucket bộ cài. Adapter vẫn dùng tên biến `R2_*`,
nhưng endpoint thực tế là MinIO qua `https://thieuhuyluc.cv/novix-releases/...`.
Caddy giữ nguyên đường dẫn và Host để chữ ký S3 hợp lệ; bucket backup không được
đưa ra qua Caddy. CORS chỉ cho phép origin website NOVIX.

## Kiểm chứng trực tiếp

- Backend: **160 passed**, 249,94 giây; một cảnh báo deprecation Starlette/httpx.
- Frontend: **48/48 test đạt**, TypeScript/Vite build đạt với Site Key thật.
  Vite cảnh báo bundle JavaScript lớn hơn 500 kB; không chặn build.
- Caddy validate đạt; Compose config `--quiet` đạt.
- Kiểm HTTPS tin cậy, HTML NOVIX, JS/CSS và Site Key trong bundle, SPA
  `/tai-khoan` và `/ho-tro`, health với DB, public config, API 404 trả JSON,
  refresh chưa đăng nhập trả 401 đều đạt.
- Turnstile negative control: token sai bị từ chối, không có lỗi secret không hợp lệ.
  Không xem kiểm này là nghiệm thu đăng ký/đăng nhập với token trình duyệt thật.
- MinIO: ký URL từ backend, PUT/GET qua HTTPS Caddy, checksum SHA-256, CORS đúng
  origin và từ chối origin khác đạt. Tải anonymous bị 403. Khóa release bị từ chối
  khi truy cập bucket backup. File kiểm tra tạm đã xóa.
- Helper khởi tạo MinIO chạy lại thành công, không tạo tài khoản/bucket trùng.
- Website cũ HTTPS vẫn HTTP 200 sau triển khai.
- Backend khoảng 106 MiB, MinIO 128 MiB, PostgreSQL 16 MiB tại lần đo cuối;
  server còn khoảng 877 MiB RAM khả dụng. Đây là ảnh chụp thời điểm kiểm, không phải benchmark.

## Chưa hoàn tất

- Đã cấp quản trị cho tài khoản người dùng đăng ký theo yêu cầu; không tạo
  tài khoản mặc định hoặc chuyển database/tài khoản demo từ local.
- Chưa nghiệm thu luồng tài khoản bằng trình duyệt: công cụ browser hiện không khả dụng.
- Email production đã bật Brevo, người gửi `no-reply@thieuhuyluc.cv`, tên NOVIX,
  logo HTTPS. API key chỉ lưu trong production.env (0600), không đưa vào Git.
  Sau khi người dùng đồng ý, gửi đúng một email thử đến email quản trị đã cung cấp;
  Brevo nhận thư và log `delivered` lúc 11:12:58 +07:00 ngày 15/12/2026.
  Quyền API không cho đọc resource account/senders; không mở rộng quyền API.
- Đã bật thanh toán payOS; chi tiết và phần nghiệm thu còn lại ở mục bên dưới.
- Chưa cấu hình Google OAuth hoặc Telegram.
- Bucket backup có sẵn; chưa cài lịch backup/nhắc hạn hoặc diễn tập restore trong đợt triển khai này.
- Chỉ bật domain gốc; chưa cấu hình `www`.
- Mã nguồn, cấu hình mẫu và báo cáo được lưu trong đợt commit triển khai NOVIX;
  khóa bí mật và dữ liệu local được giữ ngoài Git.

Xem `SHARED-HOST.md` để vận hành và rollback. Không khôi phục Caddyfile cũ trừ khi
muốn gỡ site NOVIX; không downgrade database tự động.

## Cập nhật thanh toán payOS

- Người dùng xác nhận kênh dành riêng cho NOVIX và tự nhập ba khóa qua script SSH.
  Khóa trong production.env (0600), không chép từ ảnh hoặc đưa vào frontend/Git.
- SDK payOS chính thức 1.1.1; QR PNG dựng từ chuỗi QR chính xác của gateway.
- Live API tạo thành công một link kiểm tra 10.000đ, xác minh chữ ký response;
  đã hủy khi amount_paid=0. Không có chuyển tiền hay cộng ví giả vào production.
- Webhook `https://thieuhuyluc.cv/api/v1/webhooks/payos` đã được API payOS confirm.
  Tài khoản nhận được đồng bộ từ kênh: MBBank, số tài khoản kết thúc 2003.
- Backup trước migration: `/opt/novix/backups/novix-before-payos-20261215T043246Z.sql.gz`,
  thư mục 0700/file 0600; đây là backup nén trên server, chưa phải backup ngoài server
  hoặc bản Fernet theo lịch vận hành. Environment trước thay đổi cũng lưu riêng quyền 0600.
- Full suite backend đạt **173 tests** trước các điều chỉnh cuối; sau điều chỉnh
  gửi biên nhận sau response và hỗ trợ tài khoản ảo, chạy lại nhóm thanh toán
  **17 tests**, đều đạt. Frontend 48/48 test đạt và build production đạt.
- PostgreSQL QA trống: migration thật, SDK/signature thật với mock payOS, 8 webhook
  đồng thời → đúng một credit/sổ cái, 7 duplicate; số thực nhận lệch dự kiến được
  ghi đúng; chữ ký giả bị từ chối. QA dùng email memory/khóa giả và đã xóa database QA.
- Sau kích hoạt: backend/PostgreSQL/MinIO healthy; trusted HTTPS, asset/SPA, health,
  từ chối webhook giả và lệnh nạp chưa đăng nhập, MinIO PUT/GET/CORS/private/scoped
  credential và website cũ đều kiểm lại đạt. Email production vẫn dùng Brevo.
- Chưa nghiệm thu chuyển tiền thật qua ngân hàng. Chủ tài khoản cần tự tạo lệnh nạp
  trong `/tai-khoan`, chuyển khoản nhỏ, xác nhận ví, biên nhận và webhook.
- Xem `PAYOS-SETUP.md`; không dùng endpoint bank chung cho payOS và không tin
  query returnUrl để cộng tiền. Không downgrade schema tự động khi rollback.

## Cập nhật giao diện tài khoản

Đã cải thiện tài khoản, ví và nạp tiền theo phạm vi người dùng chọn. Chỉ đổi
frontend static; backend image vẫn `novix-backend:6aefa72-payos1`.
Xem `ACCOUNT-UI-2026-12-15.md` để biết phạm vi, kiểm chứng và giới hạn kiểm thị giác.

Đã kiểm tiếp 280 trạng thái mobile trên Chrome (gồm cấu hình Android) và WebKit, sửa modal khi cuộn,
vùng chạm, lịch sử giao dịch và số dư dài. Xem `MOBILE-ACCOUNT-REVIEW-2026-12-15.md`.
