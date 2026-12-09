# Hoàn thiện frontend và module tích hợp Tauri — 08/12/2026

## Phạm vi và kết quả

Dự án `D:\web-ban-phan-mem`; giữ thay đổi đợt trước, HEAD chưa commit `e9f493e`. Chỉ sửa `frontend/` và `tauri-client-module/`. Đã đọc tài liệu 01–11 theo phạm vi liên quan và hợp đồng `backend/ADMIN-CONTRACT.md`, đối chiếu mã `admin_ops.py`, `admin.py`, `releases.py`, `telemetry.py`. Không có AGENTS.md trong kết quả tìm dự án. Không đọc .env, sửa backend/scripts/deploy/README gốc, commit, triển khai, restart backend hoặc gửi email/thanh toán/R2 thật.

Đã bổ sung UI và logic local cho vận hành quản trị, direct upload, và module Tauri tái sử dụng. Frontend build thành công. Đây không phải xác nhận go-live hoặc toàn bộ nghiệp vụ đã E2E với hạ tầng thật.

## Đường dẫn và thay đổi đợt này

- `frontend/src/AdminOperations.tsx` mới: tổng quan tài chính/hệ thống có khoảng ngày; license tìm theo email/key/tên sản phẩm/sản phẩm/trạng thái; cấp thủ công theo gói; gia hạn ngày; revoke license và gỡ activation có lý do, xác nhận thao tác ảnh hưởng quyền. Có trạng thái chờ/lỗi/thành công/rỗng, phân trang và khóa thao tác khi đang xử lý.
- Cùng module: tra cứu email/key/NAP/ERR với các nhóm kết quả; danh sách telemetry có trạng thái/nội dung/khoảng ngày, xem chi tiết/log và đổi open/investigating/resolved; danh sách nạp/đơn hàng/sổ cái có filter và phân trang; xuất đủ ba CSV qua Bearer, refresh nếu 401. CSV lọc khoảng ngày theo hợp đồng, không quảng cáo lọc trạng thái/email khi backend không hỗ trợ chúng trong CSV. Điều chỉnh ví có tiền cộng/trừ, lý do và xác nhận.
- `frontend/src/ReleaseUpload.tsx` mới: chọn File thật, SHA-256 từ bytes, size từ File.size, đọc .sig hoặc nhập chữ ký; updater bundle bắt buộc signature. Xin PUT URL bằng API hiện hữu, PUT trực tiếp File không gửi Bearer web tới storage, chỉ đăng ký metadata asset sau PUT thành công. Thông báo riêng khi PUT thành công nhưng đăng ký thất bại, không tự retry gây bản trùng. URL ký không được in lên UI.
- `frontend/src/AdminPanel.tsx`: nối module vận hành/upload; release mặc định tạo draft, bỏ đường nhập hash/size/object key giả; nút publish/unpublish riêng qua PATCH có xác nhận. Chặn publish nếu thiếu installer hoặc updater bundle chưa có signature. Chọn lại release được reset khi đổi sản phẩm để tránh upload vào release cũ. Webhook có filter/provider/status/phân trang, form gán đúng manual-credit hiện hữu chỉ cho UNMATCHED, yêu cầu email/số tiền thực nhận/lý do. Bổ sung lựa chọn cấu hình ngân hàng/offline/support, remount input khi đổi setting để không giữ giá trị của setting trước; lỗi API có mã trace khi server trả.
- `frontend/src/style.css`: lưới admin trên màn hình nhỏ và thẻ chỉ số tổng quan; giữ thiết kế hiện có.
- `frontend/tests/release-upload.test.mjs`: bốn kiểm tra chính hàm production uploadAsset, không gọi R2.
- `tauri-client-module/src-tauri/Cargo.toml`, `Cargo.lock`, `src/lib.rs`, `.gitignore`: crate thư viện core có thể cargo test, bỏ target khỏi git. Không tạo binary/host sản phẩm mới.
- `tauri-client-module/src-tauri/src/license.rs`: thêm ba test cryptographic; HWID lấy UUID rồi SHA-256 với domain separator và product_slug, không gửi UUID thô. Giữ kiểm base64url/Ed25519/HWID/issued_at/hạn license/offline đã sửa đợt trước.
- `tauri-client-module/src-tauri/src/tauri_commands.rs`: mã tích hợp host cho lấy HWID, verify với khóa/product cấu hình ở Rust, đọc/lưu token ở app_data_dir cố định; xác minh lại trước lưu. Không nhận public key/product/path tùy ý từ JS.
- `tauri-client-module/ui/nativeAdapter.ts`: adapter invoke cho LicenseHost.
- `tauri-client-module/ui/DesktopSupport.tsx`: UI tái sử dụng cho check update/changelog/progress/install/restart và gửi báo lỗi có lựa chọn log, giới hạn tối đa 200 dòng/100.000 ký tự, hiển thị ERR. Host phải cung cấp updater/restart và đọc log đã lọc bí mật.
- `tauri-client-module/README.md`: đăng ký state/commands vào host Tauri 2 hiện có, adapter React, dependencies, updater/log/capabilities và kiểm thử cần thiết. Nêu rõ core compile khác host tích hợp.

Các file Account/Checkout/LibraryActions/Wallet/main/session và LicenseModal sửa ở đợt trước được giữ nguyên luồng đã bàn giao; không ghi đè thay đổi backend/QA.

## Hợp đồng API đã nối

Prefix `/api/v1/admin`, Bearer admin:

- GET dashboard; GET licenses; POST licenses/manual; POST licenses/{id}/extend; POST licenses/{id}/revoke; GET licenses/{id}/activations; POST licenses/{id}/activations/{activation_id}/revoke.
- GET support/search; GET telemetry/reports; GET telemetry/reports/{id}; PATCH telemetry/reports/{id} với `{status}`.
- GET deposits/orders/wallet-transactions; GET reports/{orders|deposits|wallet-transactions}/export-csv. `from_date` bao gồm, `to_date` không bao gồm, datetime-local đổi ISO UTC trước gửi; có ghi rõ ý nghĩa trên form.
- POST wallets/adjust `{user_email,amount_vnd,admin_note}`.
- GET webhooks filter provider/match_status; POST webhooks/{id}/manual-credit `{user_email,amount_vnd,admin_note}`. Không tự tạo route assign khác hợp đồng. Server quyết định tiền thực nhận và chống trùng.
- POST releases/{id}/assets/upload-url với filename/platform; PUT URL trả về; POST releases/{id}/assets với platform/file_type/size/SHA/object key/signature; PATCH releases/{id} `{is_published}` để publish/unpublish.

UI hợp đồng theo file và source hiện có lúc kiểm. Chưa xác nhận các route bằng tài khoản admin thật trong lượt này.

## Bằng chứng kiểm tra mới

1. `npm.cmd run build` tại `D:\web-ban-phan-mem\frontend`: **exit 0** ở bản cuối, TypeScript và Vite qua; 196 modules, JS `459.40 kB`, gzip `134.37 kB`, build `6.54s`.
2. `node --test tests/release-upload.test.mjs`: **exit 0, 4/4 pass**. Đúng thứ tự xin URL → PUT → metadata; SHA-256 bytes `abc` khớp giá trị chuẩn và size 3; không gửi Bearer tới storage; PUT 503 không tạo asset; thiếu .sig chặn trước xin URL; đăng ký lỗi sau PUT báo đúng, không tự retry. Fetch/API đều mock.
3. `cargo test --offline --manifest-path tauri-client-module/src-tauri/Cargo.toml` tại gốc dự án: **exit 0, 3/3 pass** sau thay đổi HWID. Compile core native Windows; kiểm token backend base64url và Unix seconds hợp lệ/sai HWID, license/offline hết hạn, payload bị sửa và input lỗi. Không gọi server hay R2.
4. `npx.cmd tsc --noEmit --jsx react-jsx --moduleResolution bundler --module esnext --target es2022 --esModuleInterop --skipLibCheck ../tauri-client-module/ui/LicenseModal.tsx ../tauri-client-module/ui/nativeAdapter.ts ../tauri-client-module/ui/DesktopSupport.tsx --typeRoots ./node_modules/@types`: **exit 0**.
5. `git diff --check -- frontend/ tauri-client-module/` tại gốc dự án: **exit 0**.
6. Browser trên bản preview local, dữ liệu/account/fetch mô phỏng: tìm license, xem activation, POST extend đúng `{days:15,admin_note}`; support search trả kết quả liên quan; GET telemetry list/detail hiển thị log fixture và PATCH `{status:'resolved'}` đúng route; sổ cái lọc email và CSV gọi đúng tuyến; publish PATCH `{is_published:true}` đúng release khi có installer. Thao tác được ghi nhận bước trong Browser. Screenshot trực quan desktop cho thấy form quản trị hiện theo thiết kế hiện có. Đã dùng cuộn và bàn phím để thao tác phần form dưới nếp màn hình.
7. Khi mở trang thật trước mock, refresh tài khoản trả 500; không diễn giải thành kết quả E2E server. Các test Browser trên không chứng minh authorization, audit, cộng tiền/refund hay R2 production thật. Bản preview tạm do mình mở đã được dừng sau kiểm tra.

## Giới hạn và phần cần xác minh thật

- QA/Backend cần chạy vòng đời admin thật với DB và kiểm quyền 401/403, audit actor/lý do, concurrency/chống cộng trùng, manual credit theo tiền thực nhận, refund, CSV nội dung/BOM/formula và bộ lọc. Browser mock chỉ chứng minh tương tác và payload/tuyến gọi đã nêu.
- Direct PUT thực cần R2 đã cấu hình, bucket CORS cho origin web và PUT, signed URL còn hạn, policy content headers phù hợp. Không upload R2 thật theo giới hạn công việc. Tính SHA-256 bằng arrayBuffer có thể dùng RAM xấp xỉ kích thước bộ cài; chưa benchmark file hàng trăm MB. Không tự xác nhận chữ ký .sig khớp bytes trên UI; updater plugin/chuỗi phát hành phải xác minh thật.
- Publish UI chặn thiếu installer/chữ ký và yêu cầu xác nhận; bảo vệ nghiệp vụ và quyền cuối cùng vẫn thuộc server. Chưa publish bản thật.
- Core Rust đã native compile/test; `tauri_commands.rs` là source tích hợp vào host, không nằm trong lib.rs nên chưa compile cùng Tauri 2/runtime/capabilities. Chưa có host được giao để kiểm registration, ACL, app_data_dir, license heartbeat/native Pro gates, clock rollback, updater/log plugins, restart, log rotation/redaction và gói cài đặt ký thật. Không tuyên bố có app desktop hoàn chỉnh.
- HWID mới băm theo product_slug khác prototype cũ dùng UUID/raw/random. Nếu đã có activation mẫu từ prototype thì có thể phải gỡ activation cũ rồi kích hoạt lại; giữ product_slug ổn định qua nâng cấp.
- DesktopSupport cần host adapter thật; readSanitizedLogLines phải lọc bí mật ở Rust trước trả về JS. Typecheck UI không chứng minh adapter thực thi đúng hay telemetry/log/update đã gửi/chạy thật.
- Chưa kiểm trên thiết bị di động/viewport mobile thật hoặc screen reader; có mã responsive/focus nhưng cần QA accessibility/device.
- Giữ các gap hạ tầng/ngoài tài khoản của Phase 5–6; không dùng build xanh để xác nhận thanh toán, email, backup, code signing hoặc go-live.

## Kết luận bàn giao

Mã local quản trị/upload đã nối theo hợp đồng hiện có, build và kiểm core/module khả thi đạt. Không có hành động ngoài, restart dịch vụ dùng chung, commit hoặc deploy. Cần QA tích hợp thực và host Tauri thực để đóng các DoD vận hành phía trên.
