# 07. Hệ Thống Logging, Truy Vết & Debug Toàn Diện

Thiết kế hệ thống ghi log nhất quán trên cả 3 tầng (**FastAPI Backend — React Frontend — Tauri Desktop App**) giúp phát hiện lỗi sớm, truy vết nguyên nhân trong vài giây và bảo trì dài hạn dễ dàng.

---

## 1. Nguyên tắc Cốt lõi

1. **Structured Logging (Định dạng JSON):** Toàn bộ log trên server xuất theo định dạng JSON để dễ dàng lọc, tìm kiếm theo trường (`level`, `trace_id`, `user_id`, `endpoint`, `duration_ms`).
2. **Mã truy vết xuyên suốt (`trace_id`):**
   * Mỗi request vào FastAPI được Middleware gắn một `trace_id` duy nhất (ví dụ: `ERR-7A9B2C` khi có lỗi).
   * Khi xảy ra lỗi 500 hoặc lỗi nghiệp vụ nghiêm trọng, API trả về mã `trace_id` này cho giao diện để khách chỉ cần gửi mã cho bạn tra cứu.
3. **Che giấu dữ liệu nhạy cảm (Secret & PII Masking):**
   * Tuyệt đối **không bao giờ ghi vào log**: mật khẩu, JWT Token, Ed25519 Private Key, Webhook Secret, R2 Secret Key.
   * Tự động mask các trường nhạy cảm trong request body trước khi ghi log.

---

## 2. Tầng Backend (FastAPI + Loguru)

* **Thư viện:** Dùng **`loguru`** kết hợp cấu hình intercept log mặc định của `uvicorn` và `sqlalchemy`.
* **Phân tách luồng & Xoay vòng file (Rotation & Retention):**
  * `logs/app.jsonl`: Ghi log mức `INFO` trở lên (xoay vòng mỗi ngày hoặc khi đạt 50MB, giữ 14 ngày, tự nén `.gz`).
  * `logs/error.jsonl`: Chỉ ghi log mức `ERROR` / `CRITICAL` kèm đầy đủ stack trace (giữ 30–60 ngày).
* **Global Exception Handler:** Bắt mọi ngoại lệ chưa được xử lý, ghi log chi tiết kèm `trace_id`, đồng thời gửi cảnh báo ngay về Telegram nếu là lỗi 5xx.
* **Log nghiệp vụ quan trọng:** Luôn ghi log rõ ràng tại các điểm nóng: Nhận Webhook VietQR, Cộng/Trừ ví, Kích hoạt/Thu hồi License, Hoàn tiền đơn hàng.

---

## 3. Tầng Frontend Web (React)

* **React Error Boundary:** Bọc toàn bộ ứng dụng và các khối quan trọng (Checkout, Ví) để tránh màn hình trắng khi có lỗi JS. Hiển thị thông báo thân thiện kèm nút tải lại và mã lỗi.
* **Báo lỗi tự động về Server:** Khi gặp lỗi runtime bất ngờ (`window.onerror`, `unhandledrejection`) hoặc lỗi API 5xx, Frontend gửi bản tin gọn nhẹ về `POST /api/v1/telemetry/client-error` (có rate limit để tránh spam).

---

## 4. Tầng Desktop App (Tauri)

Vì Desktop App chạy trên máy cá nhân của khách với nhiều cấu hình Windows/macOS khác nhau, việc tự thu thập log là bắt buộc:

* **Ghi log local bằng `tauri-plugin-log`:**
  * Lưu file log xoay vòng vào thư mục dữ liệu ứng dụng (`app_log_dir`), giới hạn dung lượng (ví dụ tối đa 5MB/file, giữ 3 file gần nhất).
  * Ghi nhận rõ các sự kiện: khởi động app, kiểm tra License (không ghi raw key đầy đủ, chỉ ghi 4 ký tự cuối), kiểm tra Auto-Update, và các lỗi Panic/Exception.
* **Nút "Gửi báo cáo lỗi (1-Click)" trong App:**
  * Khi app gặp sự cố, khách chỉ cần bấm nút **"Báo lỗi cho hỗ trợ"**, nhập vài dòng mô tả (tùy chọn) và bấm Gửi.
  * Tauri tự động đóng gói: `app_version`, `os_info`, `hwid` (hoặc 4 ký tự cuối của key), kèm **200 dòng log gần nhất** gửi lên `POST /api/v1/telemetry/client-error`.
  * Server lưu vào `client_error_reports`, trả về mã `ERR-xxxxxx` hiển thị cho khách và bắn thông báo sang Telegram cho bạn.

---

## 5. Cảnh báo Chủ động (Telegram Alert)

Tạo 1 Telegram Bot riêng (lưu Token và Chat ID trong `.env`) để nhận cảnh báo tức thì (có cơ chế debounce/gom nhóm để tránh spam khi lỗi lặp lại liên tục):
* Lỗi hệ thống 5xx trên FastAPI.
* Webhook VietQR trả về `UNMATCHED` (khách chuyển sai nội dung) hoặc `PAID_MISMATCH`.
* Báo cáo lỗi mới gửi lên từ Desktop App Tauri.
* Cảnh báo dung lượng đĩa VPS vượt quá 85%.
