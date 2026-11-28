# 01. Tổng Quan Website Bán Phần Mềm (Desktop App Storefront)

## 1. Mục tiêu & Định hướng
Xây dựng một website bán phần mềm độc lập (Self-hosted Storefront & Hub) hướng tới **thị trường Việt Nam**, tập trung phân phối các sản phẩm đa dạng mà trọng tâm là **Desktop App (xây dựng bằng Tauri)**.

* **Mô hình kinh doanh:** Ví số dư nội bộ (khách nạp tiền trước qua Dynamic VietQR tự động, dùng số dư để mua hoặc gia hạn nhiều phần mềm chỉ với 1 click).
* **Chiến lược kiến trúc:** Tự xây dựng Hub riêng (**React + FastAPI + PostgreSQL + Cloudflare R2**) để toàn quyền kiểm soát dữ liệu, tích hợp mượt VietQR, dùng chung 1 tài khoản (SSO) cho mọi phần mềm và tự vận hành License Server miễn phí.

---

## 2. Cấu trúc các trang cốt lõi (Frontend)

1. **Trang chủ (Storefront):**
   * Giới thiệu ngắn gọn thương hiệu và vấn đề các phần mềm giải quyết.
   * Danh sách sản phẩm kèm bộ lọc phân loại (Miễn phí, Trả phí/Freemium, Mới ra mắt).
   * Các yếu tố tạo độ tin cậy: ảnh/video demo thực tế, số lượt tải/người dùng, cam kết hỗ trợ.
2. **Trang chi tiết sản phẩm (Product Landing Page):**
   * Video hoặc ảnh GIF demo ngắn (15–30 giây) minh họa luồng hoạt động thực tế.
   * Danh sách tính năng cốt lõi, yêu cầu hệ thống (Windows/macOS).
   * Bảng giá minh bạch: Mua đứt (One-time), Thuê bao theo tháng/năm (Subscription), hoặc Miễn phí.
   * Câu hỏi thường gặp (FAQ) và liên kết rõ ràng tới Chính sách hoàn tiền.
3. **Cổng khách hàng (Customer Portal / Dashboard):**
   * **Thư viện phần mềm:** Tải file cài đặt phiên bản mới nhất (qua Presigned URL an toàn).
   * **Quản lý License:** Xem/copy License Key, ngày hết hạn, nút **Gia hạn**, và danh sách thiết bị đang kích hoạt (có nút gỡ máy cũ).
   * **Ví & Lịch sử giao dịch:** Nạp tiền bằng Dynamic VietQR, xem sổ cái cộng/trừ tiền và lịch sử đơn hàng.
4. **Tài liệu & Lịch sử cập nhật (Docs & Changelog):**
   * Hướng dẫn cài đặt (bao gồm xử lý cảnh báo SmartScreen), hướng dẫn kích hoạt bản quyền.
   * Changelog công khai cho từng sản phẩm nhằm chứng minh phần mềm được duy trì và nâng cấp đều đặn.
5. **Các trang pháp lý & Chân trang (Legal & Footer):**
   * Điều khoản sử dụng, Chính sách bảo mật, Chính sách hoàn tiền (đặc thù cho sản phẩm số & số dư ví), kênh liên hệ hỗ trợ.

---

## 3. Hệ thống vận hành phía sau (Backend & Nghiệp vụ)

* **Xác thực người dùng (Auth):** Ưu tiên đăng nhập bằng Google (OAuth 2.0) để giảm rào cản và chống spam; hỗ trợ Email/Password có bảo vệ Cloudflare Turnstile và Rate Limiting.
* **Ví số dư & Thanh toán (Wallet & Dynamic VietQR):** Tích hợp Webhook ngân hàng (SePay / PayOS / Casso), hạch toán qua Sổ cái (Ledger) an toàn tuyệt đối.
* **Cấp quyền & Bàn giao (Licensing & Delivery):** License Server tự code dùng chữ ký số bất đối xứng Ed25519 (hỗ trợ dùng offline), lưu trữ bộ cài trên Cloudflare R2 và API Auto-Update chuẩn Tauri.
* **Email giao dịch (Transactional Email):** Tự động gửi biên nhận nạp tiền, xác nhận đơn hàng kèm License Key và email nhắc gia hạn trước khi hết hạn.
* **Truy vết & Bảo trì:** Logging có cấu trúc JSON, mã truy vết `trace_id`, báo cáo lỗi 1-click từ Desktop App và cảnh báo Telegram cho Admin.
