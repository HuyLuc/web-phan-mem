# Module Tích Hợp Client Tauri Desktop App

Bộ module mẫu hoàn chỉnh dành cho ứng dụng Desktop viết bằng **Tauri (Rust + React/Vue/Svelte)** để kết nối trực tiếp với License Server Ed25519, quản lý thiết bị và cập nhật tự động qua Cloudflare R2.

---

## 1. Cấu trúc Module

```
tauri-client-module/
├── src-tauri/
│   ├── src/
│   │   └── license.rs        # Xác thực chữ ký số Ed25519 offline, HWID máy
│   └── tauri.conf.json       # Mẫu cấu hình tauri-plugin-updater
└── ui/
    └── LicenseModal.tsx      # Giao diện kích hoạt, gỡ máy chuẩn Dub Style
```

---

## 2. Các tính năng cốt lõi

1. **Xác thực Offline bằng Chữ ký số Ed25519**:
   - Khi client kích hoạt online lần đầu, server ký số chứng chỉ token định dạng `<payload_base64>.<signature_base64>`.
   - Client lưu token vào `AppData`. Trong những lần mở app sau, client dùng hàm `verify_offline_token` kiểm tra chữ ký với **Public Key Ed25519** được embed cứng trong binary Rust. Rút dây mạng app vẫn chạy bình thường.

2. **Chính sách Heartbeat & Offline Grace Period (7 ngày)**:
   - Mỗi token có hạn `offline_grace_until` (mặc định 7 ngày kể từ lần online cuối).
   - Khi có mạng, ứng dụng âm thầm gọi `POST /api/v1/licenses/validate` (Heartbeat). Server kiểm tra key chưa bị admin thu hồi thì sẽ cấp mới token gia hạn thêm 7 ngày offline.

3. **Bảo vệ chống sao chép trái phép bằng HWID**:
   - Hàm `get_hardware_id()` đọc UUID phần cứng của máy (trên Windows dùng `wmic csproduct get UUID`, trên macOS dùng `ioreg IOPlatformUUID`).
   - Token chỉ có hiệu lực trên đúng máy đã được cấp phép. Sao chép file token sang máy khác sẽ bị từ chối ngay lập tức.

4. **Tự động cập nhật chuẩn Tauri (`tauri-plugin-updater`)**:
   - Trỏ vào endpoint: `https://api.software.vn/api/v1/releases/{{product_slug}}/{{target}}/{{current_version}}`.
   - Khi Admin đẩy bản cập nhật lên Cloudflare R2 qua Admin Panel, client sẽ tự động nhận diện và cập nhật trong nền.
