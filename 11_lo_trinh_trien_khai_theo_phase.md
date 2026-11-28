# 11. Lộ Trình Triển Khai Theo Từng Phase

Chia dự án thành **6 giai đoạn rõ ràng (Phase 0 $ightarrow$ Phase 5 để Go-Live, và Phase 6 mở rộng)** giúp bạn xây dựng từng khối chắc chắn, kiểm thử cuốn chiếu và sớm đưa sản phẩm ra thị trường.

---

## Phase 0: Khởi tạo Nền tảng & Kiến trúc lõi
* **Tài liệu cần mở:** `04_tech_stack_va_thanh_toan.md`, `05_thiet_ke_database.md`, `07_he_thong_logging_va_debug.md`, `09_quan_ly_cau_hinh_va_chuan_code.md`.
* **Đầu việc cụ thể:**
  1. Khởi tạo cấu trúc Monorepo (hoặc 2 repo riêng): `backend/` (FastAPI) và `frontend/` (React + Vite + TailwindCSS).
  2. Dựng `docker-compose.yml` cho môi trường dev (PostgreSQL).
  3. Thiết lập hệ thống cấu hình 3 tầng (`pydantic-settings`, `.env.example`, bảng `system_settings` + `SettingsService` có cache).
  4. Thiết lập `loguru` ghi log JSON, Middleware gắn `trace_id` xuyên suốt và Global Exception Handler.
  5. Viết toàn bộ SQLAlchemy Models và chạy Migration đầu tiên bằng Alembic.
* **Tiêu chí hoàn thành (DoD):** Backend khởi động sạch, chạy migration tạo đủ các bảng trong PostgreSQL, gọi API test sinh log JSON có `trace_id`, đọc/ghi được cấu hình động.

---

## Phase 1: Xác thực, Storefront & Quản lý Sản phẩm
* **Tài liệu cần mở:** `01_tong_quan_website.md`, `05_thiet_ke_database.md`, `06_admin_panel.md`, `08_kien_truc_bao_mat_toan_dien.md`, `10_dac_ta_tinh_nang_va_man_hinh.md`.
* **Đầu việc cụ thể:**
  1. Xây dựng Auth: Đăng nhập Google OAuth 2.0, Đăng ký/Đăng nhập Email (Argon2id + Cloudflare Turnstile + Rate Limit), JWT Access + HttpOnly Refresh Cookie.
  2. Xây dựng API & Giao diện Admin cho CRUD Sản phẩm, Gói giá (`product_plans`) và Cài đặt hệ thống động.
  3. Xây dựng Giao diện Khách hàng: Header, Footer, Trang chủ (Storefront có lọc Miễn phí/Trả phí), Trang chi tiết sản phẩm, Docs/Changelog và 3 trang Pháp lý (Điều khoản, Bảo mật, Chính sách hoàn tiền).
* **Tiêu chí hoàn thành (DoD):** Admin tạo được cả sản phẩm Miễn phí và Trả phí; khách truy cập xem được Storefront, đăng nhập Google mượt mà, sản phẩm Miễn phí hiển thị đúng luồng tải thẳng.

---

## Phase 2: Hệ thống Ví số dư & Thanh toán Dynamic VietQR
* **Tài liệu cần mở:** `04_tech_stack_va_thanh_toan.md`, `05_thiet_ke_database.md`, `06_admin_panel.md`, `08_kien_truc_bao_mat_toan_dien.md`, `10_dac_ta_tinh_nang_va_man_hinh.md`.
* **Đầu việc cụ thể:**
  1. Code API tạo lệnh nạp (`deposit_orders`) và sinh URL/ảnh Dynamic VietQR từ thông tin ngân hàng trong `system_settings`.
  2. Code Webhook Receiver (xác thực Secret/HMAC, xử lý khóa dòng `FOR UPDATE`, chống trùng bằng `external_tx_ref`).
  3. Xử lý trọn vẹn 5 kịch bản bất thường: Lệch số tiền (`PAID_MISMATCH` — cộng đúng `actual_amount`), QR hết hạn, Quét lại QR cũ (`REUSED_QR`), Sai nội dung (`UNMATCHED`), Chặn gian lận khuyến mãi.
  4. Dựng giao diện Ví tối ưu di động (nút Lưu ảnh QR, Copy nhanh, tự cập nhật trạng thái, form báo lỗi chưa thấy tiền) và Tab Đối soát Webhook trên Admin Panel.
* **Tiêu chí hoàn thành (DoD):** Chuyển thử 10.000đ thật qua ngân hàng $ightarrow$ Webhook tự cộng đúng 10.000đ vào ví trong vài giây; test gửi trùng Webhook không bị cộng 2 lần; test sửa số tiền cộng đúng số tiền thực nhận.

---

## Phase 3: Mua hàng, Gia hạn, Hoàn tiền Nguyên tử & Email
* **Tài liệu cần mở:** `04_tech_stack_va_thanh_toan.md`, `05_thiet_ke_database.md`, `06_admin_panel.md`, `10_dac_ta_tinh_nang_va_man_hinh.md`.
* **Đầu việc cụ thể:**
  1. Code luồng Checkout mua mới (`NEW`) trừ ví an toàn (khóa dòng `FOR UPDATE`) và tự sinh License Key.
  2. Code luồng "Nạp bù khi thiếu tiền" giữ `pending_checkout_id` và tự động quay lại Checkout sau khi nạp thành công.
  3. Code luồng **Gia hạn (`RENEWAL`)** cộng dồn thời gian vào chính License Key cũ.
  4. Code hành động **Hoàn tiền đơn hàng nguyên tử** trên Admin Panel (tách Hoàn về Ví vs. Hoàn ra Ngân hàng + tự động `revoke` Key + ghi lý do).
  5. Tích hợp Email giao dịch (Resend/Brevo): biên nhận nạp tiền, gửi Key sau khi mua, Cronjob nhắc gia hạn trước 5 ngày & 1 ngày.
  6. Thêm nút **Xuất báo cáo CSV** trên Admin Panel.
* **Tiêu chí hoàn thành (DoD):** Thực hiện khép kín 1 vòng đời khách hàng: Nạp bù $ightarrow$ Mua app $ightarrow$ Nhận email có Key $ightarrow$ Gia hạn Key $ightarrow$ Admin hoàn tiền & Key tự động bị thu hồi.

---

## Phase 4: License Server (Ed25519), Cloudflare R2 & Tích hợp Tauri App
* **Tài liệu cần mở:** `02_phan_phoi_va_van_hanh_desktop_app.md`, `03_he_thong_license_server.md`, `06_admin_panel.md`, `07_he_thong_logging_va_debug.md`, `10_dac_ta_tinh_nang_va_man_hinh.md`.
* **Đầu việc cụ thể:**
  1. Tạo cặp khóa Ed25519; code API License Server (`/activate`, `/validate`, `/deactivate`) ký chứng chỉ chứa `offline_grace_until`.
  2. Tích hợp Cloudflare R2: Presigned PUT URL cho Admin upload bộ cài Tauri, Presigned GET URL (5–10 phút) cho khách tải về, và API Auto-Update chuẩn Tauri.
  3. Dựng màn hình Thư viện & Quản lý Thiết bị trên Web (xem Key, gỡ máy cũ).
  4. Xây dựng module mẫu tái sử dụng trên **Tauri (Rust + React)**: Lấy HWID, xác thực chữ ký Ed25519 offline, màn hình Hết hạn Offline, nút "Gỡ kích hoạt máy này" (yêu cầu có mạng), `tauri-plugin-updater`, và `tauri-plugin-log` + nút "Gửi báo cáo lỗi 1-click".
* **Tiêu chí hoàn thành (DoD):** Tải app mẫu từ Web, kích hoạt bằng Key thật, rút mạng vẫn chạy được trong thời hạn offline, gỡ kích hoạt ngay trong app giải phóng đúng slot trên Web, đẩy bản cập nhật mới lên R2 và app tự cập nhật thành công.

---

## Phase 5: Bảo mật, Kiểm thử thực tế (E2E) & Go-Live
* **Tài liệu cần mở:** `07_he_thong_logging_va_debug.md`, `08_kien_truc_bao_mat_toan_dien.md`, `09_quan_ly_cau_hinh_va_chuan_code.md`.
* **Đầu việc cụ thể:**
  1. Thiết lập VPS Production: UFW, SSH key-only, Cloudflare Proxy/SSL Strict, Reverse Proxy (Caddy/Nginx) kèm Security Headers.
  2. Bật Telegram Alert cho lỗi 5xx, Webhook `UNMATCHED` và Báo cáo lỗi từ Tauri App.
  3. Thiết lập Cronjob sao lưu PostgreSQL mã hóa hàng ngày lên Cloudflare R2 và test khôi phục.
  4. Chạy toàn bộ Checklist Bảo mật trong file `08` (test gọi đồng thời mua hàng, test quyền Admin/Customer, tắt `/docs` trên Production).
* **Tiêu chí hoàn thành (DoD):** Website chạy ổn định trên domain chính thức, hoàn thành giao dịch thật từ đầu tới cuối, backup tự động hoạt động và hệ thống cảnh báo Telegram thông suốt.

---

## Phase 6: Mở rộng (Sau khi đã có doanh thu)
* Mã giảm giá (Coupon) và chương trình khuyến mãi nạp ví (xét trên `actual_amount`).
* Nâng cấp gói (Upgrade từ gói Tháng lên Năm/Vĩnh viễn có tính bù trừ).
* Hệ thống Cộng tác viên / Giới thiệu (Affiliate).
* Mua Code Signing Certificate cho Windows/macOS để bỏ cảnh báo SmartScreen.
* Tách bảng `audit_logs` riêng khi có thêm nhân sự vận hành CSKH.
