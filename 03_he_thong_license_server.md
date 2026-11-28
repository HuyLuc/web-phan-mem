# 03. Thiết Kế Hệ Thống License Server Tự Code (Miễn Phí & Bảo Mật)

Thay vì phụ thuộc vào dịch vụ bên thứ 3 tính phí hàng tháng (như Keygen, Cryptlex), bạn có thể tự xây dựng License Server tích hợp thẳng vào Backend FastAPI với chi phí 0đ, tận dụng thế mạnh lõi **Rust của Tauri** để bảo mật bản quyền.

---

## 1. Kiến trúc Chữ ký số Bất đối xứng (Ed25519)

Cốt lõi của hệ thống là thuật toán chữ ký số **Ed25519**:
* **Private Key:** Chỉ lưu duy nhất trên Backend Server (biến môi trường bảo mật), dùng để **ký** chứng chỉ bản quyền (License Token).
* **Public Key:** Nhúng trực tiếp trong mã nguồn Rust của Desktop App Tauri, dùng để **xác minh** chứng chỉ bản quyền ngay trên máy khách mà không cần lộ bí mật.
* **Ưu điểm:** Kẻ xấu không thể tự tạo chứng chỉ giả mạo dù có dịch ngược (reverse engineer) file thực thi của app; đồng thời hỗ trợ khách dùng **Offline** mượt mà.

---

## 2. Luồng Kích hoạt Bản quyền (Activation Flow)

1. **Sinh Key:** Khi khách mua gói trả phí thành công, FastAPI sinh một `License Key` định dạng dễ đọc (ví dụ: `AFVN-XXXX-XXXX-XXXX-XXXX`) và lưu vào bảng `licenses` kèm `max_devices` và `expires_at`.
2. **Lấy mã định danh phần cứng (HWID):** Khi khách mở Tauri App và nhập Key, lõi Rust thu thập thông tin phần cứng ổn định (Machine GUID trên Windows / IOPlatformUUID trên macOS) rồi băm SHA-256 kèm salt riêng của app để tạo `hwid`.
3. **Gửi yêu cầu kích hoạt:** App gọi `POST /api/v1/licenses/activate` gửi `{ license_key, hwid, device_name, app_version }`.
4. **Kiểm tra trên Server:**
   * Key có tồn tại và trạng thái là `active` không?
   * Key có còn hạn sử dụng (`expires_at > now` hoặc `NULL` nếu vĩnh viễn) không?
   * `hwid` này đã được kích hoạt cho key này chưa? Nếu chưa, số lượng thiết bị đang active có nhỏ hơn `max_devices` không?
5. **Cấp chứng chỉ (Signed License Token):**
   * Nếu hợp lệ, Server lưu bản ghi vào `license_activations`, tạo payload JSON:
     ```json
     {
       "license_key": "AFVN-...",
       "product_slug": "app-a",
       "plan_code": "pro_yearly",
       "hwid": "sha256_hash...",
       "issued_at": 1764300000,
       "expires_at": 1795836000,
       "offline_grace_until": 1764904800
     }
     ```
   * Ký payload bằng **Ed25519 Private Key** và trả về cho App.
   * App lưu token này vào thư mục dữ liệu local (`app_data_dir`).

---

## 3. Cơ chế Dùng Offline & Gia hạn tự động (Heartbeat)

* **Xác thực lúc khởi động (Offline Verification):**
  * Khi mở app, lõi Rust đọc token local, kiểm tra chữ ký bằng **Ed25519 Public Key**, đối chiếu `hwid` hiện tại có khớp không và kiểm tra thời gian hệ thống (có cơ chế chống tua ngược đồng hồ cơ bản bằng cách lưu `last_run_timestamp` mã hóa local).
* **Gia hạn ngầm (Background Heartbeat):**
  * Nếu máy có Internet (hoặc đã qua 24h kể từ lần check gần nhất), app gọi ngầm `POST /api/v1/licenses/validate`.
  * Server kiểm tra xem key có bị thu hồi (`revoked`), bị gỡ thiết bị từ web, hoặc vừa được khách **gia hạn thêm thời gian** hay không $ightarrow$ Trả về token mới có `offline_grace_until` được đẩy lùi thêm `N` ngày (mặc định 7 ngày, đọc từ `system_settings`).
* **Xử lý khi hết hạn dùng Offline:**
  * Nếu quá `offline_grace_until` mà máy vẫn chưa kết nối lại server, app tạm khóa tính năng Pro và hiện thông báo rõ ràng: *"Cần kết nối Internet để xác thực định kỳ bản quyền"* kèm nút **"Thử kết nối lại"** (tránh báo "Key không hợp lệ" gây hoang mang).

---

## 4. Quản lý & Gỡ kích hoạt Thiết bị (Deactivation)

Hỗ trợ gỡ thiết bị theo 2 chiều để giảm tối đa công việc support:

1. **Gỡ từ Web (Customer Portal):** Khách xem danh sách máy đang kích hoạt (tên máy, ngày kích hoạt, lần cuối online) và bấm **"Gỡ thiết bị"** để giải phóng slot chuyển sang máy mới. Lần tới máy cũ online gọi Heartbeat sẽ tự bị thu hồi quyền.
2. **Gỡ trực tiếp từ Desktop App ("Gỡ kích hoạt máy này"):**
   * **Quy tắc bắt buộc:** Phải có kết nối Internet. App gọi `POST /api/v1/licenses/deactivate` gửi `{ license_key, hwid }`.
   * Chỉ khi Server trả về `200 OK` (đã giải phóng slot thành công trong DB), App mới xóa file token local. Nếu mất mạng, báo lỗi và không xóa local để tránh tình trạng máy mất quyền nhưng trên server vẫn bị kẹt slot.
