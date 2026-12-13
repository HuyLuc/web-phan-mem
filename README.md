# NOVIX — Software. Simplified.

Storefront tiếng Việt với React, Vite, Tailwind CSS, FastAPI và PostgreSQL. Khách có thể duyệt danh mục, xem gói giá và đăng ký tài khoản. Quản trị viên có thể xuất bản sản phẩm, quản lý gói giá và cập nhật cấu hình nghiệp vụ.

## Chạy trên Windows

Cần Python 3.11 trở lên, Node.js 22.12 trở lên và Docker Desktop chạy Linux containers. Từ thư mục dự án, tạo cấu hình phát triển và khởi động PostgreSQL.

```powershell
.\scripts\init-dev.ps1
docker compose up -d --wait db
cd backend
python -m venv .venv
.\.venv\Scripts\python -m pip install -r requirements.txt
.\.venv\Scripts\python -m alembic upgrade head
.\.venv\Scripts\python -m app.cli seed-catalog
.\.venv\Scripts\python -m uvicorn app.main:app --reload --port 8001
```

Mở terminal thứ hai tại thư mục dự án.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Mở [cửa hàng](http://localhost:5173) hoặc [tài liệu API phát triển](http://127.0.0.1:8001/docs). Ba ứng dụng do lệnh seed tạo là dữ liệu minh họa. Bạn có thể bỏ qua bước seed để dùng danh mục trống.

## Tài khoản quản trị

Đăng ký tại `/tai-khoan`. Trong terminal ở thư mục `backend`, chạy lệnh sau với email tài khoản của bạn rồi mở `/quan-tri`. Sản phẩm mới ở trạng thái bản nháp cho đến khi quản trị viên chọn **Công khai** và lưu.

```powershell
.\.venv\Scripts\python -m app.cli promote-admin ten-ban@example.com
```

## Cấu hình dịch vụ ngoài

Để dùng **MinIO local bằng Docker** cho bộ cài và file tải xuống, chạy `.\scripts\start-minio.ps1` từ thư mục gốc, rồi khởi động lại backend. Script tạo bucket riêng tư, cấu hình `.env` và kiểm upload/download thực tế. Giao diện MinIO tại `http://127.0.0.1:9001`; tài khoản nằm trong `.env`. Xem [hướng dẫn MinIO local](deploy/MINIO-LOCAL.md).

- Để bật Google Identity, khai báo cùng một OAuth web client ID trong `GOOGLE_CLIENT_ID` ở tệp `.env` gốc và `VITE_GOOGLE_CLIENT_ID` ở `frontend/.env`. Thêm origin của frontend vào danh sách JavaScript origins của client.
- Để bật Turnstile, đặt `TURNSTILE_SECRET_KEY` ở backend và `VITE_TURNSTILE_SITE_KEY` ở frontend. Môi trường development cho phép chạy form email trên máy cá nhân khi bỏ trống hai biến này. Production yêu cầu secret và HTTPS cho refresh cookie.
- Đặt `FRONTEND_URL` đúng origin trình duyệt. Trong production, reverse proxy chuyển tiếp `/api/` đến FastAPI và phục vụ `frontend/dist` với fallback về `index.html` cho các route của React.

## Tiến độ

Đã bổ sung lấy lại mật khẩu, hỗ trợ/FAQ và hội thoại khách–admin, bộ lọc hệ điều hành/nhu cầu, thông báo trong tài khoản và đánh giá từ đơn mua hợp lệ. Xem [cấu hình và sử dụng](deploy/CUSTOMER-FEATURES.md), [kế hoạch triển khai](customer-features-plan.md). Khi cập nhật mã nguồn, cần chạy migration lên head trước khi khởi động backend.

Mã nguồn đã có các luồng thuộc Phase 0–6: tài khoản/danh mục, ví/webhook, mua/gia hạn/hoàn tiền, license Ed25519, coupon/nâng cấp/affiliate và khung triển khai. Có mã nguồn chưa đồng nghĩa đã đạt tiêu chí nghiệm thu từng phase.

Đợt hoàn thiện ngày 08/12/2026 đã sửa checkout/gia hạn, webhook, khóa ký license và nạp bù; bổ sung adapter email Resend/Brevo/SMTP, URL R2 ký S3, upload file từ admin, quản trị license/đối soát/telemetry và ba báo cáo CSV. Nhắc hạn có trạng thái bền vững, claim/retry và CLI. Backup/restore mã hóa xác thực và retention 30 bản đã có mã và kiểm thử dữ liệu tạm.

Tauri là module mẫu tái sử dụng đúng tài liệu 11, gồm core Rust, UI và mã đăng ký vào host; core đã compile/test, mã lệnh Tauri chưa compile cùng host. Không tạo ứng dụng desktop độc lập trong đợt này. Updater/log/restart và gói cài đặt ký cần kiểm trong host thực.

Chưa xác minh PostgreSQL đồng thời, gửi email/R2/CORS thật, backup/restore PostgreSQL thật, OAuth/Turnstile, ngân hàng, Telegram và môi trường production. Lịch vận hành được hướng dẫn, chưa cài trên máy này. Chính sách đảo hoa hồng khi hoàn tiền chờ chủ sản phẩm quyết định; chưa sửa số dư theo chính sách mới. Chưa nghiệm thu Go-Live.

Xem [báo cáo kiểm tra tích hợp](INTEGRATION-REVIEW-2026-12-08.md), [hướng dẫn vận hành](deploy/OPERATIONS.md) và [tiêu chí nghiệm thu từng phase](11_lo_trinh_trien_khai_theo_phase.md).

## Kiểm tra local

```powershell
cd backend
.\.venv\Scripts\python -m pip install -r requirements-dev.txt
.\.venv\Scripts\python -m pytest -q
cd ..
.\backend\.venv\Scripts\python -m unittest discover -s scripts -p test_backup_postgres_r2.py -v
cd frontend
npm.cmd run build
```

Các test dùng cơ sở dữ liệu tạm và dịch vụ giả lập. Chúng không xác nhận thanh toán, email, lưu trữ R2 hoặc khóa dòng PostgreSQL thật. Launcher `.\start-local.ps1 -CheckOnly` kiểm điều kiện trước khi chạy; frontend dev proxy API đến cổng backend 8001. Khi chạy uvicorn thủ công để dùng frontend dev, thêm `--port 8001`.
