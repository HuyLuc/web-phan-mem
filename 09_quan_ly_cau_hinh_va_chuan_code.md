# 09. Quản Lý Cấu Hình & Chuẩn Code (Zero-Hardcoding)

Nguyên tắc cốt lõi: **Không hardcode** bất kỳ thông tin nhạy cảm, tham số hạ tầng hay quy tắc nghiệp vụ có thể thay đổi nào trong mã nguồn.

---

## 1. Kiến trúc Cấu hình 3 Tầng

### Tầng 1: Biến môi trường & Secrets (`.env` / Environment Variables)
Chứa các thông số gắn với môi trường triển khai (Local / Staging / Production) và khóa bảo mật:
* `DATABASE_URL`, `REDIS_URL` (nếu dùng)
* `JWT_SECRET_KEY`, `ED25519_PRIVATE_KEY`
* `R2_ACCOUNT_ID`, `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`
* `VIETQR_WEBHOOK_SECRET`, `GOOGLE_CLIENT_ID`, `GOOGLE_CLIENT_SECRET`
* `RESEND_API_KEY`, `TURNSTILE_SECRET_KEY`, `TELEGRAM_BOT_TOKEN`, `TELEGRAM_CHAT_ID`
* `APP_ENV` (`development` / `production`), `FRONTEND_URL`, `BACKEND_URL`

**Chuẩn thực thi trên FastAPI:**
* Dùng **`pydantic-settings`** (`BaseSettings`) để nạp và validate toàn bộ biến môi trường ngay khi khởi động ứng dụng (**Fail-Fast**: thiếu biến bắt buộc thì dừng app và báo lỗi rõ ràng ngay lập tức).
* Duy trì file `.env.example` (chỉ chứa tên biến, không chứa giá trị thật) trên Git; đưa `.env` vào `.gitignore`.

### Tầng 2: Cấu hình Nghiệp vụ Động (Database `system_settings`)
Chứa các tham số có thể thay đổi trong quá trình kinh doanh mà **không cần sửa code hay deploy lại**:
* Thông tin tài khoản nhận VietQR: `vietqr_bank_id`, `vietqr_account_no`, `vietqr_account_name`.
* Quy tắc Ví & Thanh toán: `min_deposit_vnd`, `qr_expire_minutes`, `deposit_code_prefix` (ví dụ `NAP`).
* Quy tắc License: `offline_grace_days` (mặc định 7 ngày), `renewal_remind_days` (ví dụ `[5, 1]`).
* Vận hành: `maintenance_mode` (`true`/`false`), `support_contact_url`, `support_email`.

**Tối ưu hiệu năng:** Viết một `SettingsService` đọc từ bảng `system_settings` có cache trong bộ nhớ (TTL 60 giây) và tự động xóa cache ngay khi Admin bấm Lưu trên Admin Panel.

### Tầng 3: Hằng số & Enum tập trung (Code Constants)
* Mọi trạng thái đơn hàng, loại giao dịch sổ cái, mã lỗi nghiệp vụ phải định nghĩa tập trung trong `enums.py` (Backend) và `constants.ts` (Frontend).
* Tuyệt đối không viết rải rác chuỗi thô (magic string) như `"PAID_MISMATCH"` hay con số cứng như `86400` ở nhiều file khác nhau.

---

## 2. Quy chuẩn Cấu hình cho Frontend (React) & Desktop App (Tauri)

### Frontend (React + Vite)
* Chỉ đưa thông tin công khai vào biến `VITE_*` (ví dụ: `VITE_API_BASE_URL`, `VITE_GOOGLE_CLIENT_ID`, `VITE_TURNSTILE_SITE_KEY`).
* **Không bao giờ** đặt Secret Key ở phía React vì toàn bộ mã JS đều bị đóng gói công khai về trình duyệt.
* Các thông số hiển thị như số tiền nạp gợi ý, link hỗ trợ, trạng thái bảo trì sẽ được Frontend lấy từ endpoint công khai `GET /api/v1/public/config`.

### Desktop App (Tauri)
* **Build-time config:** Nhúng `API_BASE_URL`, `PRODUCT_SLUG`, `ED25519_PUBLIC_KEY` và `TAURI_UPDATER_PUBKEY` qua biến môi trường lúc build (tách biệt cấu hình bản Dev trỏ về `localhost` và bản Prod trỏ về domain thật).
* **Runtime config:** App không hardcode số ngày offline; thời hạn `offline_grace_until` được Server tính toán động từ `system_settings` và ký trực tiếp vào License Token trả về cho App.
