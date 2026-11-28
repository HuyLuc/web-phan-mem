# 04. Tech Stack, Hệ Thống Ví & Thanh Toán Dynamic VietQR

## 1. Kiến trúc Công nghệ (Tech Stack)

Tận dụng tối đa bộ công cụ quen thuộc (**Python + React + Tauri**) để đạt tốc độ phát triển cao và dễ bảo trì một mình:

| Thành phần | Công nghệ đề xuất | Vai trò chính |
| :--- | :--- | :--- |
| **Frontend Web** | React + Vite + TypeScript + TailwindCSS | Storefront, Customer Portal, Admin Panel (tối ưu Mobile-First cho Ví & Checkout) |
| **Backend API** | Python FastAPI + SQLAlchemy (Async) + Alembic | REST API bán hàng, Ví/Sổ cái, Webhook VietQR, License Server, Auto-Update API |
| **Database** | PostgreSQL | Lưu trữ dữ liệu giao dịch chuẩn ACID, hỗ trợ khóa dòng `FOR UPDATE` chống race condition |
| **File Storage** | Cloudflare R2 | Lưu bộ cài Desktop App & bản cập nhật Tauri (miễn phí băng thông tải xuống) |
| **Desktop App** | Tauri (Rust + React/TS) | Ứng dụng cài đặt trên máy khách, xác thực Ed25519 ở lõi Rust, `tauri-plugin-updater` |
| **Email Giao dịch** | Resend hoặc Brevo | Gửi biên nhận nạp tiền, License Key sau khi mua, email nhắc gia hạn |
| **Chống Spam / Bot** | Cloudflare Turnstile + FastAPI Rate Limit | Bảo vệ form đăng ký email, đăng nhập, gửi báo cáo lỗi |
| **Cảnh báo vận hành** | Telegram Bot API | Bắn thông báo tức thì khi có lỗi 5xx, lỗi Webhook thanh toán, hoặc khách gửi yêu cầu hỗ trợ |

---

## 2. Xác thực Người dùng (Auth) & Email Giao dịch

* **Ưu tiên Đăng nhập Google (OAuth 2.0):** Đặt làm lựa chọn nổi bật nhất để khách không phải tạo mật khẩu hay chờ xác minh email, đồng thời giảm mạnh tài khoản rác.
* **Đăng ký bằng Email thường:** Bắt buộc gắn **Cloudflare Turnstile** (miễn phí, mượt mà không bắt chọn ảnh) + giới hạn tốc độ gọi API theo IP.
* **Các Email giao dịch bắt buộc:**
  1. Biên nhận nạp tiền thành công vào Ví (kèm số dư mới).
  2. Xác nhận mua hàng / gia hạn thành công (kèm License Key và link tải phần mềm).
  3. Nhắc gia hạn tự động qua Cronjob chạy hàng ngày (gửi trước khi hết hạn **5 ngày** và **1 ngày**).

---

## 3. Hệ thống Ví số dư (Wallet) & Dynamic VietQR Tự Động

### 3.1. Tại sao dùng mô hình Ví số dư?
Khách hàng nạp tiền vào Ví 1 lần qua chuyển khoản ngân hàng, sau đó dùng số dư để mua nhiều phần mềm hoặc gia hạn nhanh chỉ bằng 1 click mà không cần quét QR lặp lại.

### 3.2. Luồng Dynamic VietQR (Không cần nhập tay)
* Sử dụng chuẩn API/URL sinh ảnh **VietQR động** (kết hợp cổng đối soát tự động như **SePay**, **PayOS** hoặc **Casso**).
* Khi khách chọn số tiền nạp (hoặc bấm "Nạp bù phần tiền còn thiếu" lúc Checkout), Backend tạo một bản ghi `deposit_orders` với mã định danh duy nhất `NAPxxxxxx` (ngắn gọn, tránh ký tự dễ nhầm như `0/O`, `1/I`).
* Ảnh QR sinh ra được nhúng sẵn **Số tài khoản, Số tiền và Nội dung `NAPxxxxxx`**. Khách mở app ngân hàng quét và bấm xác nhận.
* **Tối ưu trên di động:** Cung cấp nút **"Lưu ảnh mã QR"** (để chọn từ thư viện trong app ngân hàng) kèm nút **Copy nhanh** từng thông tin (STK, Số tiền, Nội dung).

---

## 4. Quy tắc Xử lý Thanh toán Bất thường & Chống lỗi Lệch tiền

Vì chuẩn VietQR chỉ điền sẵn (pre-fill) chứ **không khóa cứng được số tiền** trên app ngân hàng, Backend bắt buộc tuân thủ nguyên tắc vàng:
> **Tuyệt đối chỉ tin vào số tiền thực nhận (`actual_amount`) từ Webhook ngân hàng, không bao giờ dùng số tiền dự kiến (`expected_amount`) lúc tạo QR để cộng ví.**

1. **Khách sửa số tiền khi quét QR (`actual_amount != expected_amount`):**
   * **Không treo đơn:** Tự động cộng đúng `actual_amount` vào ví của khách.
   * Lưu cả `expected_amount_vnd` và `actual_amount_vnd` vào `deposit_orders`, đổi trạng thái thành `PAID_MISMATCH` để Admin dễ lọc đối soát.
   * Giao diện thông báo rõ: *"Hệ thống đã nhận được X đ (lệch so với lệnh tạo Y đ) và đã cộng đúng X đ vào ví của bạn."*
2. **Luồng "Nạp bù để mua app" (Pending Checkout):**
   * **Không bao giờ tự động trừ tiền mua app bên trong Webhook.**
   * Webhook chỉ làm đúng 1 việc là cộng tiền vào ví và đẩy tín hiệu (Polling/WebSocket) cho Frontend.
   * Frontend tự động đưa khách quay lại đúng trang Checkout đang dở (`return_url` / `pending_checkout_id`) và kiểm tra lại `wallet.balance >= product.price`. Nếu vẫn thiếu, hiển thị đúng số tiền còn thiếu kèm nút tạo QR mới.
3. **Chống gian lận khuyến mãi (Promo Abuse):**
   * Nếu chạy khuyến mãi nạp tiền (ví dụ nạp $\ge$ 500k tặng 10%), điều kiện xét thưởng **bắt buộc kiểm tra trên `actual_amount`**, tuyệt đối không kiểm tra trên `expected_amount`.
   * Giao dịch nhỏ hơn ngưỡng tối thiểu (`MIN_DEPOSIT_AMOUNT` trong `system_settings`) vẫn cộng ví bình thường nhưng không hưởng khuyến mãi.
4. **Chuyển tiền sau khi QR hết hạn:**
   * Nếu Webhook về trễ nhưng nội dung vẫn khớp mã `NAPxxxxxx` hợp lệ, hệ thống vẫn tự động cộng tiền vào ví thay vì từ chối.
5. **Khách lưu ảnh QR cũ và chuyển lại lần 2 (`REUSED_QR`):**
   * Dùng mã giao dịch ngân hàng (`bank_tx_id` lưu ở cột `external_tx_ref` có ràng buộc `UNIQUE`) làm khóa chống trùng (Idempotency).
   * Nếu nhận được một `bank_tx_id` hoàn toàn mới nhưng mã `NAPxxxxxx` thuộc về một đơn đã `PAID` trước đó: tra ra `user_id` chủ sở hữu mã đó, cộng đúng `actual_amount` vào ví và ghi một dòng sổ cái mới gắn tag `REUSED_QR`.
6. **Khách chuyển sai nội dung (mất mã `NAPxxxxxx`):**
   * Lưu toàn bộ payload vào `webhook_logs` với trạng thái `UNMATCHED` để Admin xử lý tại tab đối soát.
   * Phía khách hàng luôn có nút **"Đã chuyển nhưng chưa thấy tiền? Gửi mã giao dịch cho hỗ trợ"** kèm form nhập mã giao dịch / tải ảnh biên lai.

---

## 5. Luồng Gia hạn (Renewal)
* Nút **"Gia hạn"** xuất hiện ngay cạnh phần mềm sắp hết hạn (hoặc đã hết hạn) trong Thư viện.
* Khi khách bấm gia hạn và thanh toán bằng Ví: Hệ thống trừ tiền ví, tạo đơn hàng mới với `order_type = 'RENEWAL'` và **cộng dồn thời gian vào `expires_at` của chính License Key cũ** (nếu key đã hết hạn thì tính từ thời điểm hiện tại; nếu còn hạn thì cộng nối tiếp từ `expires_at` cũ). Khách không cần nhập lại key trên Desktop App.
