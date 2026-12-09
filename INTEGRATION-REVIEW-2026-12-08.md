# Ki?m tra t?ch h?p ng?y 08/12/2026 ? ??t ho?n thi?n ti?p

## K?t lu?n

?? t?ch h?p m? Backend, Frontend v? QA t?i `D:\web-ban-phan-mem`, gi? thay ??i ??t tr??c. HEAD n?n `e9f493e`; ch?a commit hay tri?n khai. Ph?n m? local ???c giao v? email/R2, ch?ng g?i l?p nh?c h?n, admin upload/qu?n tr? v? backup/restore m? h?a ?? ???c th?c hi?n. Ch?a nghi?m thu to?n b? Phase 0?6 ho?c Go-Live: c?c ti?u ch? c?n PostgreSQL, d?ch v? th?t v? host desktop v?n ch?a ???c ki?m ch?ng.

Tr??ng nh?m ?? ??c b?o c?o v? m? ngu?n, ??i chi?u h?p ??ng API v?i frontend, t? ch?y l?i ki?m tra. M?c d??i ph?n bi?t b?ng ch?ng tr?c ti?p v?i b?o c?o c?a ??ng ??i.

## Thay ??i ?? t?ch h?p

- **Backend:** adapter Resend/Brevo/SMTP c? c?u h?nh, timeout/TLS v? ki?m x?c nh?n; URL R2 PUT/GET k? S3 SigV4 b?ng boto3, kh?ng d?ng URL m?u; updater b? qua asset thi?u ch? k?. Dependency boto3 ?? c? trong requirements backend v? scripts.
- **Nh?c h?n:** migration `0004_audit_and_license_reminders` th?m audit v? reminder b?n v?ng; unique theo license/h?n/m?c ng?y, claim/lease, tr?ng th?i failed/sent, retry v? CLI `python -m app.cli remind-expiring-licenses`. API admin d?ng c?ng service. Kh?ng c?i l?ch tr?n m?y n?y.
- **Admin API/UI:** c?p license th? c?ng, gia h?n/revoke/g? m?y c? l? do v? audit; ??i so?t ti?n th?c nh?n v? ch?ng c?ng tr?ng theo external_tx_ref; ?i?u ch?nh v?; tra c?u email/key/NAP/ERR; telemetry v? ??i tr?ng th?i; dashboard v? ba CSV c? kho?ng ng?y/BOM/ch?ng c?ng th?c.
- **Upload/ph?t h?nh:** ch?n File, t?nh SHA-256/k?ch th??c, ??c ch? k? .sig; xin PUT URL ? PUT tr?c ti?p kh?ng g?i Bearer web t?i storage ? ??ng k? metadata; b?o ri?ng l?i ??ng k? sau upload. T?o release draft v? publish/unpublish ri?ng tr?n UI.
- **Backup:** pg_dump th?t, gzip + Fernet x?c th?c, kh?ng sinh dump gi?; restore x?c th?c/gi?i n?n tr??c psql, ON_ERROR_STOP v? single transaction; sai kh?a/tamper/thi?u c?ng c? kh?ng b?o th?nh c?ng. Retention ??ng 30 b?n m?i nh?t local/R2, namespace theo database, ch? prune sau upload th?nh c?ng; c? h??ng d?n kh?a/kh?i ph?c/l?ch trong deploy/OPERATIONS.md.
- **Tauri:** t?i li?u 11 ghi r? module m?u t?i s? d?ng Rust + React. C? crate core, ki?m Ed25519/offline/HWID b?m theo s?n ph?m, UI v? m? ??ng k? v?o host; c? adapter updater/log/report. Kh?ng t? th?m ?ng d?ng desktop ??c l?p. M? l?nh Tauri t?ch h?p host ch?a ???c compile c?ng runtime Tauri.
- **Tr??ng nh?m s?a khi t?ch h?p:** Compose tr??c ?? ch? truy?n RESEND_API_KEY/EMAIL_FROM, thi?u EMAIL_PROVIDER v? c?u h?nh Brevo/SMTP, khi?n provider m?i kh?ng ???c b?t qua c?u h?nh container. ?? th?m 10 bi?n email t??ng ?ng v? h??ng d?n; m?c ??nh disabled. Ki?m b?ng c?u h?nh m?u, kh?ng g?i provider. C?p nh?t README lo?i c?c gap m? ?? ???c x? l?, ph?n bi?t module v?i host v? ki?m local v?i ki?m th?t.

## B?ng ch?ng ch?y l?i tr?c ti?p

| Ki?m tra v? th? m?c | K?t qu? m?i |
| --- | --- |
| Backend: `.venv\Scripts\python.exe -m pytest tests -q --tb=short` | **88 passed, exit 0**, 136,04 gi?y; 1 c?nh b?o deprecation Starlette/httpx |
| G?c: `backend\.venv\Scripts\python.exe -m unittest discover -s scripts -p test_backup_postgres_r2.py -v` | **22/22 ??t, exit 0**, 0,577 gi?y; m? h?a th?t, file t?m; mock pg_dump/psql/S3 |
| Frontend: `npm.cmd run build` | **exit 0**, TypeScript + Vite; 196 modules; JS 459,40 kB, gzip 134,37 kB; Vite 7,06 gi?y |
| Frontend: `node --test tests/release-upload.test.mjs` | **4/4 ??t, exit 0**; th? t? PUT/metadata, SHA/size, kh?ng r? Bearer, l?i PUT/thi?u signature/??ng k? l?i |
| Frontend: `npx.cmd tsc --noEmit --jsx react-jsx --moduleResolution bundler --module esnext --target es2022 --esModuleInterop --skipLibCheck ../tauri-client-module/ui/LicenseModal.tsx ../tauri-client-module/ui/nativeAdapter.ts ../tauri-client-module/ui/DesktopSupport.tsx --typeRoots ./node_modules/@types` | **exit 0** |
| G?c: `cargo test --offline --manifest-path tauri-client-module/src-tauri/Cargo.toml` | **3/3 ??t, exit 0**, core native; kh?ng compile tauri_commands.rs/host |
| Backend: Alembic PostgreSQL `upgrade head --sql` qua API command v?i c?u h?nh m?u | **exit 0**, 19.151 k? t? DDL; c? audit_logs v? license_reminders; kh?ng k?t n?i PostgreSQL |
| G?c: `docker compose --env-file NUL -f deploy/docker-compose.prod.yml config --format json` qua subprocess v?i bi?n m?u | **exit 0**, ki?m c? 10 bi?n email trong c?u h?nh backend ??u kh?p m?u; kh?ng in c?u h?nh ho?c ??c .env |
| Backend: `python -m pip check` | **exit 0**, kh?ng dependency h?ng |
| PowerShell Parser.ParseFile c?a start-local.ps1 | **0 l?i c? ph?p** |
| G?c: `git diff --check` sau s?a Compose/README | **exit 0**, ch? c?nh b?o LF/CRLF |
| G?c: `docker version --format '{{.Server.Version}}'` | **exit 1**, kh?ng c? pipe Docker Desktop Linux engine; kh?ng ch?y container/PostgreSQL |

Test migration trong to?n pytest th?c hi?n SQLite t?m upgrade head ? check ? downgrade base ? upgrade head ? check v? CLI nh?c tr?n DB tr?ng. Kh?ng migration/rollback database ?ang d?ng. B? pytest ch?n HTTP/SMTP th?t v? d?ng DB/file t?m; kh?ng th? suy ra FOR UPDATE/PostgreSQL ??ng th?i t? SQLite.

Frontend b?o ?? ki?m browser b?ng mock c?c lu?ng qu?n tr?, telemetry v? publish. Tr??ng nh?m ?? ??c m?/test v? ch?y build/typecheck/test n?u tr?n, **kh?ng t? ch?y l?i browser**; kh?ng d?ng b?o c?o browser mock l?m b?ng ch?ng E2E th?t. Frontend t?ng g?p refresh API 500 tr??c mock, n?n ??ng nh?p/refresh tr?n d?ch v? ?ang d?ng ch?a ???c x?c minh v? kh?ng ???c ??nh d?u ??t.

## Vi?c c?n l?i v? gi?i h?n c? th?

| Vi?c | Tr?ng th?i / ?i?u ki?n ti?p t?c |
| --- | --- |
| PostgreSQL migration, kh?a d?ng v? mua/webhook/k?ch ho?t ??ng th?i | M?/test local c?; c?n Docker/PostgreSQL ho?t ??ng ?? ki?m th?t. SQLite v? DDL offline kh?ng thay th? ki?m n?y. |
| Email/R2/CORS | Adapter v? c?u h?nh ?? c?; c?n t?i kho?n/domain g?i v? bucket/CORS ?? ki?m inbox, upload/download th?t. Ch?a g?i d?ch v? th?t theo ph?m vi giao. |
| Nh?c h?n | Ch?ng l?p/retry DB c? m? v? ki?m th?. Ch?a c?i l?ch th?t. N?u provider nh?n th? r?i process ch?t tr??c l?u sent, SMTP/Brevo v?n c? kh? n?ng l?p; Resend c? idempotency key, kh?ng tuy?n b? exactly-once v? h?n. Email mua/n?p v?n best effort sau commit. |
| Backup/restore | Roundtrip m? h?a/gi?i m? v? l?i psql/S3 ki?m b?ng mock/file t?m. QA b?o thi?u pg_dump/psql; Docker kh?ng ch?y n?n ch?a dump/restore PostgreSQL hay R2 th?t, ch?a di?n t?p RTO/RPO v? l?ch production. |
| Tauri | Core ??t; c?n host t?ch h?p ?? compile commands/capabilities, native Pro gates, clock rollback, plugin updater/log, restart, ??c log ?? l?c v? build g?i k?. C?n ki?m t?i/k?ch ho?t/offline/g? m?y/update th?t theo DoD Phase 4. Kh?ng ??nh d?u app desktop ho?n ch?nh. HWID m?i kh?c prototype, activation m?u c? c? th? c?n g?/k?ch ho?t l?i. |
| V?ng ??i E2E | C?c API ???c test v?i SQLite/TestClient; browser ch? y?u mock. Ch?a ki?m to?n v?ng b?ng tr?nh duy?t + PostgreSQL + email/R2/ng?n h?ng th?t. Ch?a nghi?m thu mobile/screen reader ho?c benchmark RAM b? c?i/backup l?n. |
| H? t?ng Phase 5 | Domain/VPS/TLS/firewall, OAuth/Turnstile, ng?n h?ng, Telegram v? l?ch/c?nh b?o c?n m?i tr??ng ??ch v? c?u h?nh. Ch?a tri?n khai ho?c giao d?ch th?t. |
| Affiliate/refund v? code signing | Kh?ng t? thay ch?nh s?ch ??o hoa h?ng ?nh h??ng s? d?. Ch? ch? s?n ph?m quy?t ??nh ch?nh s?ch; ch?ng th?/build k? ch?a c? b?ng ch?ng. |

## ???ng d?n thay ??i v? t?i li?u

Gi? nguy?n to?n b? thay ??i ??t tr??c. C?c nh?m thay ??i ch?nh ??t n?y:

- `backend/app/{admin_ops,admin_common,bank_payload,csv_export,reminders,storage}.py`, c?c file admin/email/config/cli/models/releases/telemetry/wallet/main hi?n h?u; migration 0004; requirements v? tests; `backend/ADMIN-CONTRACT.md`, `backend/OPERATIONS.md`, `backend/BACKEND-COMPLETION-2026-12-08.md`.
- `frontend/src/{AdminOperations,ReleaseUpload,AdminPanel}.tsx`, style v? tests upload; `frontend/FRONTEND-COMPLETION-2026-12-08.md`.
- `tauri-client-module/src-tauri/{Cargo.toml,Cargo.lock,src/lib.rs,src/license.rs,src/tauri_commands.rs}`, UI/nativeAdapter/DesktopSupport v? README.
- `scripts/{backup_postgres_r2,restore_postgres,test_backup_postgres_r2}.py`, scripts requirements, backup.sh; c?u h?nh deploy, launcher v? `deploy/{OPERATIONS,QA-COMPLETION-2026-12-08}.md`.
- Tr??ng nh?m c?p nh?t `deploy/docker-compose.prod.yml`, `deploy/OPERATIONS.md`, `README.md` v? b?o c?o n?y.

Kh?ng s?a .env; kh?ng ch?m ba file DB/log g?c `backend/local_dev.db`, `backend/uvicorn_err.log`, `backend/uvicorn_out.log`; kh?ng restart d?ch v? ?ang d?ng, commit/deploy, g?i email hay giao d?ch th?t. C?c file pytest-*.txt l? b?ng ch?ng c?a Backend; s? trong b?ng tr?n l? l?nh tr??ng nh?m t? ch?y l?i.

?? ki?m tra automation c?a tr??ng nh?m: kh?ng c?, kh?ng c? monitor c?n t?m d?ng. L?ch backup/nh?c h?n trong t?i li?u l? h??ng d?n v?n h?nh, ch?a ???c c?i th?t trong ??t n?y.
# Kiểm lại bản sửa blocker PostgreSQL — 08/12/2026

Trưởng nhóm đã đọc mã checkout, webhook, khóa reference, gán tiền thủ công và 11 test hồi quy của Backend; tự chạy lại từ `backend/`: `.venv\Scripts\python.exe -m pytest tests -q --tb=short` — **99 passed, exit 0, 164,16 giây**, 1 cảnh báo deprecation Starlette/httpx. Đây là kết quả sau bản sửa blocker, thay cho số 88 test ở phần báo cáo trước.

Checkout NEW/RENEWAL/UPGRADE tạo và flush Order trước INSERT WalletTransaction, reference_id hoàn chỉnh ngay lúc INSERT. Không còn bước sửa reference của ledger đã ghi. Webhook dùng khóa advisory theo reference ở PostgreSQL trước kiểm trùng; lỗi UNIQUE được rollback trước khi xác nhận giao dịch gốc và trả duplicate. Gán tiền thủ công dùng chung khóa reference. Các file đợt này: `backend/app/orders.py`, `backend/app/wallet.py`, `backend/app/admin.py`, `backend/app/payment_lock.py`, `backend/tests/test_pg_blocker_regressions.py`, `backend/ADMIN-CONTRACT.md`; chi tiết ở `backend/PG-BLOCKER-FIX-2026-12-08.md`.

Kiểm `git diff --check -- backend/app/orders.py backend/app/wallet.py backend/app/admin.py` và `git diff --exit-code -- backend/alembic/versions/0001_initial.py` đạt exit 0; migration/trigger bất biến gốc không đổi. Test hồi quy SQLite cài trigger cấm UPDATE/DELETE, quan sát reference tại INSERT; kiểm NEW/RENEWAL/UPGRADE có/không affiliate, rollback webhook trùng và đối soát UNMATCHED. Không xem test SQLite/mock khóa advisory là bằng chứng PostgreSQL đồng thời đã đạt.

QA báo đã bật Docker và có PG16 tạm `qa-pg-drill-20261208`, migration thật đạt nhưng checkout từng lỗi 500 do UPDATE ledger. Thông tin Docker chưa hoạt động trong phần cũ bên dưới là trạng thái trước đợt QA mới. Trưởng nhóm chưa tự kiểm PostgreSQL thật, không chạy harness hoặc thay đổi DB/container QA. Chuyển QA kiểm lại lifecycle mua/gia hạn/nâng cấp; webhook trùng đồng thời, khác reference cùng QR, UNMATCHED/đối soát; sau đó backup mã hóa và restore vào DB tạm, đối chiếu dữ liệu. Chưa nghiệm thu các bước này, chưa commit/deploy; giữ nguyên DB/log gốc và các thay đổi trước.


## Kiểm lại BROWSER-01 — Trưởng nhóm, 08/12/2026

Đã đọc Account.tsx, LicenseDevices.tsx, licenseDeviceApi.ts và tests/license-devices.test.mjs; đối chiếu DeviceActivationView trong backend/app/license_server.py. Frontend dùng hwid_masked, không fallback HWID thô. Loader kiểm HTTP, JSON và shape trước khi lưu state; component có loading/error/retry và không hiện thao tác trên dữ liệu cũ khi lỗi/tải.

Trưởng nhóm tự chạy tại frontend/: `node --test tests/license-devices.test.mjs tests/release-upload.test.mjs` — 18/18 passed, exit 0 (14 regression thiết bị + 4 upload). `npm.cmd run build` — exit 0, TypeScript/Vite đạt, 198 modules. `git diff --check -- frontend/` — exit 0. Không tìm thấy AGENTS.md trong cây dự án qua rg. Regression dùng response fixture đúng hợp đồng và render React trên Node; không thay cho browser E2E.

File sửa theo báo cáo Frontend và mã đã rà: frontend/src/Account.tsx, frontend/src/LicenseDevices.tsx, frontend/src/licenseDeviceApi.ts, frontend/tests/license-devices.test.mjs. Báo cáo chi tiết: frontend/BROWSER-01-FIX-2026-12-08.md. Không sửa backend, DB, seed, harness hoặc restart dịch vụ QA; build chỉ tạo lại frontend/dist. Không commit/deploy.

Báo cáo QA deploy/PG-DRILL-2026-12-08.md ghi PostgreSQL/restore đã đạt và môi trường drill đó đã dọn; đây là bằng chứng QA, trưởng nhóm không chạy lại. Báo cáo browser deploy/BROWSER-E2E-2026-12-08.md vẫn CHƯA ĐẠT tại thời điểm rà. Chuyển QA kiểm lại bằng môi trường browser đang giữ: danh sách có activation không trắng trang; hiển thị mã đã che; gỡ máy cập nhật số đếm; validate máy đã gỡ bị từ chối; lỗi tải/thử lại; sau đó hoàn tất quản trị/phân quyền. Chờ kết quả QA trước nghiệm thu browser. Chưa nghiệm thu Go-Live.

Đã kiểm automation của trưởng nhóm: không có monitor/lịch cần tạm dừng.

## Kiểm lại BROWSER-02 — Trưởng nhóm, 08/12/2026

Đã đọc backend/app/admin.py, backend/app/settings_service.py, backend/tests/test_admin_settings.py và fixture DB/HTTP cô lập; đối chiếu frontend/src/AdminPanel.tsx. Endpoint GET /api/v1/admin/settings dùng AsyncSession qua get_session rồi gọi settings_service.read(session), response_model=dict[str, Any], giữ dependency admin_user của router. Không còn call settings_service.all() trong backend/app. Chưa thấy cần sửa frontend riêng cho blocker này: settings HTTP500 làm Promise.all không hoàn tất nạp danh mục; QA cần xác nhận lại giao diện sau sửa.

Trưởng nhóm tự chạy tại backend/: PATH ưu tiên .venv/Scripts; `.venv\Scripts\python.exe -m pytest tests -q --tb=short` — **113 passed, exit 0, 195,22 giây**, một cảnh báo deprecation Starlette/httpx. Kết quả bao gồm 14 regression BROWSER-02 qua endpoint thật/TestClient: GET admin đúng dữ liệu và kiểu JSON; khách 403, chưa đăng nhập 401 cho GET/PUT; PUT hợp lệ cập nhật DB, updated_by và cache đã prime; PUT sai không đổi value/updated_by/updated_at hoặc cache. DB SQLite tạm riêng, không phải PostgreSQL QA hay browser E2E.

`git diff --check -- backend/app/admin.py` đạt exit 0. Đã rà mã test mới; không sửa mã ứng dụng thêm. File sửa riêng BROWSER-02 theo bản Backend và kiểm tra trực tiếp: backend/app/admin.py, backend/tests/test_admin_settings.py; báo cáo backend/BROWSER-02-FIX-2026-12-08.md. Giữ nguyên các thay đổi trước; không đụng .env, local_dev.db, uvicorn logs, DB/container/seed/harness hoặc restart dịch vụ QA. Không commit/deploy.

Đã kiểm automation của trưởng nhóm: không có monitor/lịch cần tạm dừng. Chuyển QA tự nạp bản backend mới trong môi trường QA đang giữ, chạy lại browser_drill_verify_fix.py; xác nhận settings admin HTTP200/khách403; browser /quan-tri tải được danh mục và cấu hình, lưu cấu hình hợp lệ rồi reload vẫn đúng; hoàn tất quản trị/phân quyền còn lại và cập nhật deploy/BROWSER-E2E-2026-12-08.md. Đang chờ QA kiểm lại browser; chưa nghiệm thu E2E hoặc Go-Live. Email/R2 thật và host Tauri chưa được xác minh trong lượt này.

## Kiểm lại BROWSER-03 — Trưởng nhóm, 08/12/2026

Đã đọc frontend/src/SystemSettingsForm.tsx, phần tích hợp trong AdminPanel.tsx, tests/system-settings-form.test.mjs, package.json và báo cáo Frontend. Đối chiếu backend/app/settings_service.py và PUT settings trong backend/app/admin.py: boolean phải là JSON true/false; số nguyên theo miền từng khóa; chuỗi giữ nguyên số 0 đầu. Backend strict được giữ nguyên. Không tìm thấy AGENTS.md trong cây dự án hoặc tại các thư mục cha đã kiểm.

Form production dùng controlled input, chọn Bật/Tắt cho boolean, kiểm số nguyên không rỗng/thập phân/vượt miền trước khi gửi API; không dùng Boolean('false'). Chỉ cập nhật settings và báo thành công khi response key/value đúng giá trị và kiểu đã gửi. Chuyển khóa nạp giá trị đang lưu của khóa mới; đang lưu khóa điều khiển; API lỗi/response sai không ghi đè giá trị đang lưu. renewal_remind_days/deposit_code_prefix chưa nằm trong UI; không mở rộng phần này.

Trưởng nhóm tự chạy lại tại D:\web-ban-phan-mem\frontend:

- npm.cmd test: **34/34 passed, exit 0**, 9,823 giây; gồm 16 test form mới, 14 test thiết bị và 4 test upload. Regression mount form production qua ReactDOM/jsdom và submit DOM thật, API callback mô phỏng; kiểm int, boolean true/false, string, input không hợp lệ, lỗi API, response sai kiểu, chuyển khóa và trạng thái chờ lưu. Không thay thế Browser E2E/DB thật.
- npm.cmd run build: **exit 0**, TypeScript/Vite đạt, 199 modules, Vite 7,27 giây; index-iSHVsB0P.js 463,71 kB, gzip 135,86 kB.
- git diff --check -- frontend/: **exit 0**, chỉ cảnh báo LF/CRLF ở package files.

File riêng BROWSER-03: frontend/src/AdminPanel.tsx, frontend/src/SystemSettingsForm.tsx, frontend/tests/system-settings-form.test.mjs, frontend/package.json, frontend/package-lock.json; báo cáo frontend/BROWSER-03-FIX-2026-12-08.md. Trưởng nhóm không sửa thêm mã ứng dụng. Giữ mọi thay đổi trước; không đụng .env, DB/log gốc, container/DB QA, seed/harness hoặc restart dịch vụ. Build chỉ tạo lại frontend/dist. Không commit/deploy. Đã kiểm automation của trưởng nhóm: không có lịch/monitor cần tạm dừng.

BROWSER-01 và BROWSER-02 được QA báo đạt browser/PostgreSQL; trưởng nhóm không chạy lại các harness QA. Chuyển QA tự rebuild/nạp frontend trên môi trường đang giữ, kiểm /quan-tri: offline_grace_days nhập 8 lưu/reload đúng kiểu number và khớp SQL; maintenance_mode lưu cả false/true rồi khôi phục trạng thái QA; chuỗi giữ số 0 đầu; rỗng/thập phân/ngoài miền bị chặn trước API, không đổi DB; chuyển khóa không lẫn giá trị. Sau đó hoàn tất thao tác quản trị/phân quyền còn lại và cập nhật deploy/BROWSER-E2E-2026-12-08.md. Đang chờ QA kiểm lại; chưa nghiệm thu Browser E2E hoặc Go-Live. Email/R2 thật và host Tauri vẫn chưa xác minh.

## Kiểm lại BROWSER-04 — Trưởng nhóm, 08/12/2026

Đã đọc frontend/src/AdminPanel.tsx, frontend/tests/catalog-form.test.mjs và frontend/BROWSER-04-FIX-2026-12-08.md; đối chiếu ProductFields trong backend/app/admin.py. Không tìm thấy AGENTS.md qua rg trong cây dự án; các đường dẫn AGENTS trực tiếp ở thư mục cha/frontend/src/tests cũng không có.

Form dùng đúng draft/published/archived, mặc định draft. Key theo phiên chọn và dữ liệu product giúp remount đầy đủ name/slug/short_description/content_md/is_free/status khi chọn sản phẩm khác, chọn lại cùng sản phẩm, Hủy chọn hoặc nhận dữ liệu lưu mới. POST/PUT chọn đúng product.id; cập nhật danh sách từ response. Nút Sửa/Hủy chọn bị khóa trong lúc lưu. Không sửa backend strict hoặc thêm thay đổi mã ứng dụng trong lượt rà này.

Trưởng nhóm tự chạy tại D:\web-ban-phan-mem\frontend:

- npm.cmd test: **44/44 passed, exit 0**, runner 8180,3948 ms. Gồm 10 test catalog mới qua toàn AdminPanel production với ReactDOM/jsdom, 16 settings, 14 thiết bị và 4 upload.
- npm.cmd run build: **exit 0**, TypeScript/Vite đạt; 199 modules; Vite 7,24 giây; index-BpHwj11j.js 463,81 kB, gzip 135,88 kB.
- git diff --check -- frontend/ từ gốc dự án: **exit 0**, cảnh báo LF/CRLF ở package files.

Đã rà 10 regression catalog: tạo mặc định và cả ba status; sửa từ form rỗng; A→B→A với mọi field khác nhau, checkbox/status và bản nháp chưa lưu; đúng payload/id; chọn lại cùng mục; tạo rồi mount mới từ GET để mô phỏng mở lại; hủy về form trống và POST mới; response lưu cập nhật form/danh sách; khóa đổi mục tiêu trong khi request chờ. API được mock trong process; chưa thay thế Browser E2E hay PostgreSQL thật.

File BROWSER-04 theo bản Frontend đã rà: frontend/src/AdminPanel.tsx và frontend/tests/catalog-form.test.mjs. Giữ mọi thay đổi trước. Không đụng .env/DB/log gốc, container qa-browser-20261208 host61449/qa_browser hoặc dịch vụ15173/18001; không seed/harness/restart, commit hay deploy. Build chỉ tạo lại frontend/dist. Đã kiểm automation của trưởng nhóm: không có lịch/monitor cần tạm dừng.

QA báo BROWSER-03 đạt browser/PostgreSQL; đây là kết quả QA, trưởng nhóm không chạy lại môi trường đó. Chuyển QA tự rebuild/nạp frontend mới, kiểm tạo draft → reload → Sửa → đổi tên → lưu không còn422; kiểm đủ draft/published/archived, switch hai sản phẩm khác toàn bộ field/checkbox/status, Hủy chọn reset, payload đúng id và SQL/reload khớp. Tránh thay sản phẩm đã mua; sau đó hoàn tất hành động quản trị/phân quyền còn lại, cập nhật deploy/BROWSER-E2E-2026-12-08.md. Đang chờ QA kiểm browser; chưa nghiệm thu E2E hoặc Go-Live. Email/R2 thật, host Tauri và native confirm vẫn trong giới hạn chưa nghiệm thu đã nêu.


# Rà soát BROWSER-05 — Trưởng nhóm, 08/12/2026

Dự án: `D:\web-ban-phan-mem`. Bản sửa do Backend bàn giao; trưởng nhóm tự đọc mã và kiểm lại, không dùng số test của đồng đội làm kết quả chạy của mình.

## Mã và migration đã rà

- `backend/app/models.py`: cả Release và ReleaseAsset có created_at NOT NULL, server default thời gian DB; không tự cập nhật khi publish/unpublish.
- `backend/alembic/versions/0005_release_asset_created_at.py`: tăng tiến từ 0004, thêm nullable → backfill → NOT NULL/default. Release cũ lấy published_at nếu có, nếu không lấy thời điểm migration; asset lấy timestamp của release cha. Đây là timestamp suy diễn, không khôi phục lịch sử tạo/upload thực tế. Không thay is_published/published_at và dữ liệu nghiệp vụ cũ.
- `backend/app/releases.py`: POST/PATCH/GET dùng response model thống nhất, ISO-8601 UTC; GET lồng đầy đủ assets theo hợp đồng AdminPanel. Release/asset sắp created_at DESC, id DESC để ổn định khi trùng thời gian. Giữ admin_user và trạng thái draft được gửi khi tạo.
- `backend/app/catalog.py`: public/download giữ lọc release đã phát hành và thứ tự ổn định; updater vẫn chọn phiên bản mới nhất hợp lệ, không lộ draft. Updater của dữ liệu cũ thiếu published_at dùng created_at suy diễn cho pub_date.
- Đã đọc hai test mới, fixture cô lập và backend/ADMIN-CONTRACT.md; đối chiếu AdminPanel/ReleaseUpload. Không tìm thấy AGENTS.md trong cây dự án hoặc các thư mục cha đã kiểm.

## Kiểm chứng độc lập

- Trưởng nhóm tự chạy tại backend/, PATH ưu tiên .venv/Scripts: `.venv\Scripts\python.exe -m pytest tests -q --tb=short` — **122 passed, exit 0, 183,87 giây**, gồm 9 regression release/timestamp/migration. Một cảnh báo deprecation Starlette/httpx, không có test lỗi.
- Trưởng nhóm tự render PostgreSQL SQL offline chỉ từ 0004 đến head: exit 0; assert đủ ADD COLUMN, UPDATE backfill, SET NOT NULL cho cả hai bảng và revision 0005. Không kết nối PostgreSQL.
- `git diff --check -- backend/`: exit 0, chỉ cảnh báo LF/CRLF ở file có thay đổi trước. Kiểm riêng models/releases/catalog exit 0; `git diff --exit-code -- backend/alembic/versions/0001_initial.py` exit 0, migration gốc không đổi.
- Regression endpoint dùng route production trong TestClient và SQLite tạm; migration dùng SQLite tạm có dữ liệu cũ, upgrade/check/downgrade/upgrade. SQL offline và SQLite không thay thế kiểm PostgreSQL/browser thực tế.

## Bàn giao QA

Suite đã đạt: QA tự xác minh DB/container đang giữ, backup và áp dụng migration 0005 theo hướng dẫn backend/BROWSER-05-FIX-2026-12-08.md; kiểm head và alembic check rồi tự nạp backend mới. Không stamp bỏ qua migration. Nếu quay lui schema, hai cột timestamp sẽ bị xóa và phải phối hợp mã tương thích.

Chạy lại browser_drill_releases_verify.py trong môi trường QA đang giữ. Kiểm admin GET200 danh sách rỗng/có release/có asset; chưa đăng nhập401/khách403; bản nháp 1.0.0 đã tạo còn nguyên; tạo draft → GET → chọn release → upload/đăng ký asset → reload; kiểm timestamp/order và publish/unpublish trên dữ liệu QA phù hợp, đối chiếu PostgreSQL. Tiếp tục quản trị/phân quyền còn lại và cập nhật deploy/BROWSER-E2E-2026-12-08.md. Nếu upload dùng dịch vụ mô phỏng, ghi rõ, không tính là R2 thật đạt.

Trưởng nhóm không sửa thêm mã ứng dụng, không đụng .env/DB/log gốc, container qa-browser-20261208 host61449/qa_browser hoặc dịch vụ15173/18001; không seed/harness/restart QA, commit/deploy. Chưa áp dụng migration hay kiểm browser trên QA. Đang chờ QA sau bàn giao; chưa nghiệm thu Browser E2E hoặc Go-Live.

Đã kiểm automation của trưởng nhóm: không có lịch/monitor cần tạm dừng.
