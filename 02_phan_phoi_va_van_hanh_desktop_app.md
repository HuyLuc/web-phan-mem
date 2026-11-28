# 02. Phân Phối File Cài Đặt & Vận Hành Desktop App (Tauri)

Đặc thù của bán Desktop App nằm ở khâu lưu trữ bộ cài dung lượng lớn, cập nhật phiên bản tự động và xử lý các rào cản bảo mật của hệ điều hành.

---

## 1. Lưu trữ & Phân phối bộ cài an toàn (Object Storage)

* **Nền tảng lưu trữ:** Sử dụng **Cloudflare R2** (tương thích chuẩn S3 API, **miễn phí 100% băng thông tải xuống / Egress Fee = 0**). Không lưu file `.exe`, `.msi`, `.dmg` trực tiếp trên VPS chạy Web/API.
* **Cơ chế tải xuống an toàn:**
  * Với app **Miễn phí**: Có thể phân phối qua public bucket hoặc CDN domain riêng (ví dụ `dl.domain.vn`).
  * Với app **Trả phí / Yêu cầu bản quyền**: Đặt file trong private bucket. Khi khách bấm "Tải về" trong Customer Portal, FastAPI kiểm tra quyền sở hữu rồi sinh **Presigned URL** có thời hạn ngắn (5–10 phút) để chống chia sẻ link tải công khai.
* **Đa nền tảng:** Tổ chức đường dẫn file rõ ràng theo cấu trúc:
  `releases/{product_slug}/{version}/{platform}/{filename}` (ví dụ: `windows-x86_64`, `darwin-aarch64`, `darwin-x86_64`).

---

## 2. Cơ chế Cập nhật Tự động chuẩn Tauri (`tauri-plugin-updater`)

Tauri tích hợp sẵn cơ chế Auto-Updater dựa trên chữ ký số để đảm bảo file cập nhật không bị giả mạo:

1. **Ký bản build (Signing):**
   * Khi build release bằng Tauri CLI (hoặc GitHub Actions), dùng `TAURI_SIGNING_PRIVATE_KEY` để tự động tạo file gói cập nhật (ví dụ `.nsis.zip` / `.app.tar.gz`) kèm file chữ ký `.sig`.
   * Nhúng `pubkey` tương ứng vào file `tauri.conf.json` của Desktop App.
2. **Endpoint kiểm tra cập nhật trên FastAPI:**
   * Thiết kế API: `GET /api/v1/releases/{product_slug}/{target}/{arch}/{current_version}`
   * Nếu có bản mới hơn `current_version` (trạng thái `published`), Backend trả về HTTP `200 OK` theo đúng định dạng JSON mà Tauri yêu cầu:
     ```json
     {
       "version": "1.2.0",
       "notes": "- Sửa lỗi đồng bộ dữ liệu
- Cải thiện tốc độ xử lý",
       "pub_date": "2026-11-28T10:00:00Z",
       "url": "https://dl.domain.vn/releases/app-a/1.2.0/app-a_1.2.0_x64-setup.nsis.zip",
       "signature": "dW50cnVzdGVkIGNvbW1lbnQ6..."
     }
     ```
   * Nếu khách đang ở bản mới nhất, trả về HTTP `204 No Content`.
3. **Trải nghiệm trên App:** Mỗi khi khởi động (hoặc khi người dùng bấm "Kiểm tra cập nhật"), Tauri tự gọi API, tải bản vá, xác minh chữ ký và khởi động lại ứng dụng.

---

## 3. Các lưu ý thực tế khi phát hành Desktop App

### 3.1. Cảnh báo bảo mật hệ điều hành (Windows SmartScreen / macOS Gatekeeper)
* File cài đặt chưa ký bằng **Code Signing Certificate** (chứng chỉ EV/OV khá đắt ở giai đoạn đầu) sẽ bị Windows Defender SmartScreen hiện màn hình xanh cảnh báo *"Windows protected your PC"*.
* **Giải pháp giai đoạn đầu:**
  * Tạo hộp hướng dẫn trực quan (có ảnh chụp màn hình từng bước bấm *More info $ightarrow$ Run anyway*) đặt ngay tại trang Tải về và trong Docs.
  * Công khai mã băm **SHA-256** của file cài đặt và link quét VirusTotal để tăng niềm tin với người dùng kỹ thuật.
  * Khi doanh thu ổn định, nâng cấp mua Code Signing Certificate (hoặc Azure Trusted Signing) để xóa hoàn toàn cảnh báo.

### 3.2. Chiến lược Miễn phí & Dùng thử (Free vs. Freemium)
* **Phần mềm Miễn phí (Free):** Cho phép tải trực tiếp không cần đăng nhập và không cần nhập License Key để giảm tối đa rào cản, kéo người dùng biết đến hệ sinh thái.
* **Phần mềm Trả phí — Dùng mô hình Freemium thay vì Trial theo ngày:**
  * Không khuyến khích làm Free Trial 7 ngày theo đồng hồ máy tính vì dễ bị gian lận (đổi giờ hệ thống, chạy máy ảo, reset HWID) và tốn công quản lý thêm loại Trial Key.
  * Thay vào đó, cho khách tải app về dùng ngay ở chế độ **Free/Giới hạn tính năng** (ví dụ: giới hạn số lượng xuất file, đóng watermark, hoặc khóa tính năng Pro). Khi khách nhập License Key hợp lệ, app lập tức mở khóa toàn bộ tính năng Pro.
