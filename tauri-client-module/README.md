# Module mẫu client Tauri — chưa có ứng dụng chủ

Đây là mã tích hợp tham khảo, chưa phải ứng dụng desktop chạy được. Có Cargo.toml cho thư viện Rust độc lập, lệnh tích hợp mẫu và adapter React. Chưa có binary/entry point Tauri, UI host, capabilities hay gói updater/log. Không thể dùng kết quả build storefront để kết luận module desktop chạy được.

## Hợp đồng đã đối chiếu với backend local

- POST `/api/v1/licenses/activate` và `/validate`: gửi `license_key`, `hwid`, `app_version`; activate có `device_name`. Nhận `signed_token`, payload dùng Unix seconds.
- POST `/api/v1/licenses/deactivate`: gửi `license_key`, `hwid`. Chỉ xóa token local sau phản hồi thành công.
- Token là base64url không padding của JSON, dấu chấm, chữ ký Ed25519. Rust kiểm tra chữ ký strict, HWID, issued_at, hạn bản quyền và hạn offline.
- UI không dùng payload localStorage hay HWID ngẫu nhiên để cấp quyền. `LicenseHost` bắt buộc do ứng dụng chủ cung cấp: đọc/lưu token ở AppData, lấy HWID ổn định và xác minh token ở Rust bằng public key ghim trong binary. Host cũng phải kiểm tra product_slug, bảo vệ các lệnh Pro ở Rust và kiểm tra lại hạn theo thời gian; ẩn nút trên React không phải kiểm soát quyền.
- Windows lấy UUID qua CIM; macOS qua ioreg; module băm SHA-256 với domain separator và product_slug để không truyền UUID thô. Nếu không có HWID ổn định thì trả lỗi, không thay bằng hostname.

## Host còn phải triển khai và kiểm tra

1. Gắn thư viện core hoặc chép license.rs và tauri_commands.rs vào host Tauri 2 hiện có; dependencies core đã khai báo trong src-tauri/Cargo.toml. Public key license phải ghim lúc build, không lấy từ mạng rồi tin ngay.
2. Truyền adapter `LicenseHost` ổn định vào `LicenseModal`; gọi onLicenseActive(null) phải khóa quyền Pro. Thực hiện heartbeat ở khởi động/định kỳ; fallback offline chỉ với chứng chỉ còn hạn và chữ ký hợp lệ. Chặn clock rollback ở lớp lưu trạng thái tin cậy.
3. Cài `tauri-plugin-updater`, `tauri-plugin-log`, plugin process nếu cần restart; khai báo capabilities tối thiểu. Cấu hình plugins hiện để trống vì chưa có key và host. Với API local hiện tại, endpoint updater là `/api/v1/releases/<slug-thật>/{{target}}/{{current_version}}`, không có placeholder product_slug được Tauri tự thay. Map target với platform backend và ghim pubkey updater thật (khác key license).
4. Làm hộp thoại updater có tiến trình, xác minh chữ ký và restart; chức năng gửi báo lỗi phải có sự đồng ý người dùng, lọc bí mật và tối đa 200 dòng log.
5. Kiểm chứng activate, heartbeat, token giả/sai máy/sai sản phẩm/hết hạn, gỡ máy mất mạng và thành công; update ký thật qua R2, lưu token và báo lỗi trên host Windows/macOS.

Đã biên dịch/kiểm thử native core; chưa xác minh tích hợp host hoặc cập nhật thật. Không có khóa ký, cấu hình R2 hoặc tài khoản ngoài nào được tạo trong công việc này.

## Đăng ký lệnh vào host Tauri 2 hiện có

`src-tauri/src/tauri_commands.rs` là mã nguồn tích hợp tham khảo; crate core không phụ thuộc Tauri nên không biên dịch file này trong cargo test core. Host thêm `tauri = { version = "2" }`, chép module `license.rs`, khai báo `mod license; mod tauri_commands;` rồi đăng ký:

```rust
use tauri_commands::*;
// Trong builder hiện có của host, ghép với state/handler của sản phẩm, không thay chúng.
let builder = tauri::Builder::default()
    .manage(LicenseConfig {
        public_key_hex: env!("ED25519_PUBLIC_KEY").to_owned(),
        product_slug: env!("PRODUCT_SLUG").to_owned(),
    })
    .invoke_handler(tauri::generate_handler![
        license_hardware_id, license_verify, license_read, license_save
    ]);
```

Public key là hex 32 bytes, không phải private key hoặc updater key. Các lệnh không nhận public key, product hoặc đường dẫn ghi từ JavaScript. Token lưu trong app_data_dir của host; khi read phải gọi verify trước khi dùng quyền. `license_save` kiểm lại chữ ký/HWID/sản phẩm trước lưu. Host cần dùng kiểm tra native tương tự bên trong các lệnh Pro, kiểm hạn định kỳ và chống clock rollback; không dựa vào callback React để bảo vệ tính năng.

```tsx
import { invoke } from '@tauri-apps/api/core'
import { createLicenseHost } from './nativeAdapter'
const licenseHost = createLicenseHost(invoke) // khai báo một lần ngoài render
// <LicenseModal host={licenseHost} serverUrl={API_BASE_URL} productSlug={PRODUCT_SLUG} ... />
```

Host phải khai báo ACL/capabilities cho các command/plugin được dùng; không bật filesystem tổng quát chỉ để lưu token. Các command này chỉ truy cập một file cố định thuộc app_data_dir. Không có sản phẩm/host desktop độc lập nào được thêm trong đợt hoàn thiện.

## Kiểm tra core/module

- `cargo test --offline --manifest-path tauri-client-module/src-tauri/Cargo.toml`: compile core và 3 test token backend hợp lệ/sai HWID, hết hạn license/offline, payload bị sửa/đầu vào lỗi.
- Typecheck `ui/LicenseModal.tsx` và `ui/nativeAdapter.ts` bằng TypeScript của frontend.
- Kết quả core không chứng minh command host, updater, telemetry hoặc package desktop đã chạy. Cần host thực để xác minh registration/capabilities, lưu token, cài đặt/cập nhật ký thật.

## Giao diện updater và báo lỗi tái sử dụng

`ui/DesktopSupport.tsx` nhận adapter `DesktopHost`: `checkUpdate`, `restart`, `readSanitizedLogLines`. Màn hình có changelog, tiến trình tải, cài bản cập nhật và nút restart; báo lỗi có mô tả, lựa chọn log và mã ERR trả về. Chỉ gửi tối đa 200 dòng/100.000 ký tự, không gửi License Key thô.

Host ánh xạ `checkUpdate` sang `check()` của tauri-plugin-updater; `install(onProgress)` gọi `downloadAndInstall()` và cộng dồn chunkLength từ sự kiện Progress, lấy total từ Started.contentLength. Chỉ đánh dấu cài xong sau khi plugin resolve (bao gồm kiểm chữ ký); `restart` ánh xạ `relaunch()` của plugin process. `readSanitizedLogLines` do Rust đọc đường dẫn log cố định của app, lọc JWT/password/key/token và thông tin cá nhân trước khi trả. Không đưa quyền đọc file tùy ý cho WebView. Log plugin của host cần cấu hình rotate 5MB/file, giữ 3 file, không ghi raw license/credential.

UI này đã typecheck; chưa có host/plugin adapter cụ thể để kiểm updater hoặc gửi log native thật. Gói module vẫn chưa phải một app desktop độc lập.
