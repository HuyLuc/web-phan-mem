# 08. Kiến Trúc Bảo Mật Toàn Diện (Defense in Depth)

Áp dụng mô hình **Phòng thủ nhiều lớp** cho toàn bộ hệ thống **React + FastAPI + PostgreSQL + Cloudflare R2 + Tauri** nhằm bảo vệ tuyệt đối Ví tiền, Thanh toán và Bản quyền phần mềm.

---

## Lớp 1: Mạng & Hạ tầng (Network & VPS)
* **Cloudflare Proxy & WAF:** Ẩn IP thật của VPS sau Cloudflare, bật SSL/TLS chế độ **Full (Strict)**, bật Bot Fight Mode và quy tắc chặn lưu lượng bất thường.
* **Bảo mật VPS Linux:**
  * Tắt hoàn toàn đăng nhập SSH bằng mật khẩu, chỉ dùng SSH Key (`ed25519`).
  * Bật tường lửa `UFW`: chỉ mở port `80`, `443` (chỉ nhận traffic từ dải IP Cloudflare nếu cấu hình chặt) và port SSH tùy chỉnh.
  * **Tuyệt đối không mở port PostgreSQL (`5432`) ra Internet.** Database chỉ lắng nghe trong mạng nội bộ Docker (`localhost` / private network).

## Lớp 2: Xác thực & Phân quyền (Auth & RBAC)
* **Mật khẩu:** Băm bằng **Argon2id** (chuẩn khuyến nghị hiện đại của OWASP).
* **Phiên đăng nhập (Session/JWT):**
  * Access Token thời hạn ngắn (15 phút).
  * Refresh Token lưu trong Cookie với cờ **`HttpOnly`, `Secure`, `SameSite=Lax`** (chống đánh cắp token qua XSS), có cơ chế xoay vòng (Refresh Token Rotation) và thu hồi khi đăng xuất.
* **Phân quyền (RBAC):** Kiểm tra quyền `admin` ở tầng Dependency của FastAPI cho mọi route `/api/v1/admin/*`. Tách riêng đường dẫn hoặc bảo vệ thêm bằng 2FA/Cloudflare Access cho trang Admin.
* **Chống Brute-force & Spam:** Gắn **Cloudflare Turnstile** cho form đăng ký/đăng nhập thường + Rate Limiting (ví dụ dùng `slowapi` / Redis) cho các API nhạy cảm (login, activate license, tạo lệnh nạp).

## Lớp 3: Bảo mật Thanh toán & Ví tiền (Financial Integrity)
* **Xác thực Webhook VietQR:** Kiểm tra bắt buộc Secret Token / Chữ ký HMAC trong Header từ SePay/PayOS/Casso; từ chối ngay các request không hợp lệ.
* **Chống cộng tiền trùng (Idempotency):** Ràng buộc `UNIQUE` trên cột `external_tx_ref` (`bank_tx_id`) trong bảng `wallet_transactions`.
* **Chống Race Condition (Double Spending):** Mọi thao tác cộng/trừ ví bắt buộc dùng `SELECT ... FOR UPDATE` trong 1 Database Transaction và có ràng buộc mức DB `CHECK (balance_vnd >= 0)`.
* **Không tin dữ liệu phía Client:** Giá sản phẩm, số tiền trừ ví, số tiền thực nhận nạp ví đều lấy từ Database và Webhook ngân hàng — tuyệt đối không tin tham số giá do Frontend gửi lên.

## Lớp 4: Bảo mật Bản quyền & File Cài đặt
* **Khóa ký số Ed25519:** `PRIVATE_KEY` chỉ nằm trong biến môi trường trên server, không bao giờ commit lên Git.
* **Tải file an toàn:** File cài đặt trả phí lưu trong Private Bucket trên Cloudflare R2, chỉ cấp phát qua **Presigned URL** hết hạn sau 5–10 phút sau khi xác minh quyền sở hữu.

## Lớp 5: Bảo mật Ứng dụng Web & API
* **Chống SQL Injection:** Sử dụng hoàn toàn ORM (SQLAlchemy) với truy vấn tham số hóa, không nối chuỗi SQL thô.
* **Chống XSS & CSRF:** React tự động escape HTML; làm sạch (sanitize) nội dung Markdown trước khi render; cấu hình CORS chỉ cho phép đúng domain chính thức của bạn.
* **Security Headers:** Thiết lập `Strict-Transport-Security (HSTS)`, `X-Content-Type-Options: nosniff`, `X-Frame-Options: DENY`, và `Content-Security-Policy (CSP)` tại Nginx/Caddy hoặc Cloudflare.
* **Validation nghiêm ngặt:** Dùng Pydantic v2 kiểm tra kiểu dữ liệu, giới hạn độ dài chuỗi và miền giá trị cho mọi input.

## Lớp 6: Sao lưu & Vận hành (Backup & Recovery)
* **Auto-Backup Database:** Thiết lập Cronjob chạy `pg_dump` mỗi ngày (vào 3:00 sáng), nén và mã hóa file backup rồi đẩy lên một Bucket Cloudflare R2 riêng biệt (giữ 30 bản gần nhất).
* **Kiểm thử khôi phục:** Định kỳ test restore file backup sang một môi trường thử nghiệm để đảm bảo file sao lưu thực sự dùng được.

---

## Checklist Kiểm tra Bảo mật Trước khi Go-Live
- [ ] `DEBUG=false` trên FastAPI, tắt tài liệu `/docs` và `/redoc` ở môi trường Production.
- [ ] Không còn bất kỳ secret, API key hay mật khẩu nào bị lộ trong lịch sử Git.
- [ ] Đã kiểm thử thực tế kịch bản gửi 2 request mua hàng đồng thời (kiểm tra khóa dòng `FOR UPDATE`).
- [ ] Đã kiểm thử giả lập gửi trùng 2 Webhook ngân hàng có cùng `bank_tx_id`.
- [ ] Đã kiểm tra truy cập trái phép vào API Admin bằng tài khoản Customer thường (phải trả về `403 Forbidden`).
- [ ] Backup PostgreSQL tự động đã chạy thành công và đẩy lên R2.
