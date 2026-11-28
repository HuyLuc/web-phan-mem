# Cửa hàng phần mềm desktop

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
.\.venv\Scripts\python -m uvicorn app.main:app --reload
```

Mở terminal thứ hai tại thư mục dự án.

```powershell
cd frontend
npm.cmd ci
npm.cmd run dev
```

Mở [cửa hàng](http://localhost:5173) hoặc [tài liệu API phát triển](http://127.0.0.1:8000/docs). Ba ứng dụng do lệnh seed tạo là dữ liệu minh họa. Bạn có thể bỏ qua bước seed để dùng danh mục trống.

## Tài khoản quản trị

Đăng ký tại `/tai-khoan`. Trong terminal ở thư mục `backend`, chạy lệnh sau với email tài khoản của bạn rồi mở `/quan-tri`. Sản phẩm mới ở trạng thái bản nháp cho đến khi quản trị viên chọn **Công khai** và lưu.

```powershell
.\.venv\Scripts\python -m app.cli promote-admin ten-ban@example.com
```

## Cấu hình dịch vụ ngoài

- Để bật Google Identity, khai báo cùng một OAuth web client ID trong `GOOGLE_CLIENT_ID` ở tệp `.env` gốc và `VITE_GOOGLE_CLIENT_ID` ở `frontend/.env`. Thêm origin của frontend vào danh sách JavaScript origins của client.
- Để bật Turnstile, đặt `TURNSTILE_SECRET_KEY` ở backend và `VITE_TURNSTILE_SITE_KEY` ở frontend. Môi trường development cho phép chạy form email trên máy cá nhân khi bỏ trống hai biến này. Production yêu cầu secret và HTTPS cho refresh cookie.
- Đặt `FRONTEND_URL` đúng origin trình duyệt. Trong production, reverse proxy chuyển tiếp `/api/` đến FastAPI và phục vụ `frontend/dist` với fallback về `index.html` cho các route của React.

## Tiến độ

Nền tảng gồm migration, mô hình dữ liệu, cấu hình động và log JSON có mã truy vết. Luồng tài khoản, quản trị danh mục và storefront là phần đầu của Phase 1. Lộ trình tiếp tục với phân phối bộ cài, ví VietQR, checkout, gia hạn, hoàn tiền và cấp license Tauri. Đối chiếu tiêu chí nghiệm thu từng giai đoạn trong [lộ trình triển khai](11_lo_trinh_trien_khai_theo_phase.md).
