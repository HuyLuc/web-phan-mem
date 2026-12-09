# Hoàn thiện backend ngày 08/12/2026

## Phạm vi và kết quả

Đã giữ các sửa đợt trước và hoàn thiện phần mã local được giao trong `D:\web-ban-phan-mem\backend`. Đối chiếu tài liệu 01–11 và `INTEGRATION-REVIEW-2026-12-08.md`; hợp đồng `ADMIN-CONTRACT.md` được viết trước triển khai và cập nhật theo mã. Không commit, restart, triển khai, sửa `.env` hoặc thực hiện giao dịch thật. Không sửa frontend/scripts/deploy/README gốc hay ba file `local_dev.db`, `uvicorn_err.log`, `uvicorn_out.log`.

## Đã thực hiện

1. Email: adapter Resend/Brevo qua HTTPS và SMTP có TLS, timeout và kiểm tra xác nhận provider. Thiếu cấu hình, disabled hoặc gửi lỗi không báo thành công. Memory chỉ cho development/test. Escape HTML template, thêm liên kết thư viện vào email bàn giao license; không log credential/body/provider response.
2. R2: boto3 ký PUT/GET S3 SigV4 thật với credential cấu hình, TTL 3600/600 giây. Không trả URL mẫu. Thiếu cấu hình trả 503; chặn traversal/tên file upload sai. Updater bỏ qua bản thiếu chữ ký; chọn phiên bản ổn định cao nhất, hỗ trợ đường dẫn target/arch theo tài liệu; không sinh chữ ký fallback. Thêm publish/unpublish release có audit.
3. Nhắc hạn: migration `0004_audit_and_license_reminders` thêm trạng thái nhắc bền vững và audit. Unique theo license/hạn/mốc ngày, claim có lease, lưu attempts/sent/failed, thử lại lỗi hoặc claim hết lease; kiểm tra lại license còn active và chưa đổi hạn. Mốc đọc cấu hình, hỗ trợ UTC SQLite. CLI `python -m app.cli remind-expiring-licenses` và API cron dùng cùng service, không tạo lịch trên máy này.
4. Quản trị: list/search license, cấp key theo gói, gia hạn, revoke key và gỡ thiết bị; các thay đổi lưu actor/lý do/audit cùng transaction. Điều chỉnh ví có khóa dòng, chặn âm số dư, lưu ledger/audit. Có dashboard thống kê. Sửa net revenue để không trừ đơn refund hai lần.
5. Đối soát: giữ route `/admin/webhooks/{id}/manual-credit`; amount phải khớp tiền vào thực nhận đã lưu; chỉ xử lý UNMATCHED. Dùng external_tx_ref gốc và UNIQUE để chống lặp cả giữa gán thủ công và xử lý tự động; giữ kiểm tra mã MANUAL cũ để không cộng lại dữ liệu lịch sử. Từ chối giao dịch chi, số lẻ/boolean/tiền sai. Không thay chính sách hoa hồng refund.
6. Hỗ trợ: tìm trace/email/key/mã nạp và liên kết tài khoản cùng lịch sử; danh sách không trả password_hash/raw payload/log. Có chi tiết telemetry và đổi trạng thái có audit. Filter thời gian và CSV cho orders/deposits/ledger, UTF-8 BOM, streaming theo dòng và bảo vệ công thức spreadsheet.

## Hợp đồng và vận hành

- `ADMIN-CONTRACT.md`: method/path/request/response, status lỗi và hành vi tương thích; giữ route cũ. Frontend nên đọc file này.
- `OPERATIONS.md`: tên biến cấu hình, CLI một lần, cài dependency, giới hạn provider, backup trước migration và phương án rollback. Không chứa khóa thật.
- Migration chỉ thêm hai bảng, không đổi dữ liệu nghiệp vụ cũ. Downgrade xóa audit/trạng thái chống lặp: phải ngừng nhắc, sao lưu, kiểm restore và phục hồi trạng thái trước khi bật lại. Trong đợt này chỉ downgrade DB tạm bỏ đi.

## Kiểm tra đã chạy

- Nhóm adapter/hồi quy: `python -m pytest tests/test_delivery_adapters.py tests/test_backend_regressions.py -q --tb=short`: **42 passed, exit 0**, 20,47 giây.
- Nhóm admin lần đầu: `python -m pytest tests/test_admin_completion.py -q --tb=short -x`: **11 passed, exit 0**, 12,59 giây.
- Nhóm kiểm lại sau đồng bộ test backup mã hóa: `python -m pytest tests/test_admin_completion.py tests/test_delivery_adapters.py tests/test_phase5_security_and_telemetry.py -q --tb=short`: **37 passed, exit 0**, 32,35 giây.
- Toàn bộ trước kiểm cuối: `python -m pytest tests -q --tb=short`: **88 passed, exit 0**, 133,57 giây. Log `pytest-backend-completion-final.txt`. Có 1 cảnh báo deprecation Starlette/httpx.
- Kiểm cuối sau bổ sung rào chặn HTTP/SMTP thật, kiểm publish/updater và lease tính theo thời điểm claim: `python -m pytest tests -q --tb=short`: **88 passed, exit 0**, 132,98 giây, 1 cảnh báo deprecation Starlette/httpx. Log `pytest-backend-completion-verified.txt`. Đây là kết quả trên phiên bản mã cuối của đợt hoàn thiện.
- Alembic SQLite tạm: upgrade head → check → downgrade base → upgrade head: **exit 0**, không phát hiện chênh lệch model. Test migration trong pytest còn kiểm tra CLI nhắc một lần trên DB trống và check sau vòng nâng lại.
- PostgreSQL offline `alembic upgrade head --sql`: **exit 0**, 19.151 ký tự DDL, có hai bảng mới; không kết nối DB.
- `python -m pip check`: **exit 0**, không dependency hỏng. `git diff --check` trong backend: **exit 0**; chỉ cảnh báo LF/CRLF của Git trên Windows.

Lượt test đầu đã phát hiện tiêu đề CSV tiếng Việt bị mất dấu khi ghi file và test backup cũ chưa theo định dạng Fernet của QA; đã sửa và kiểm lại. Không coi những lần lỗi đó là kết quả đạt.

## Mức kiểm chứng và giới hạn còn lại

- HTTP email kiểm bằng MockTransport (thành công, 401/429/5xx, timeout/thiếu cấu hình); SMTP bằng mock TLS/login/gửi lỗi. Không gửi email thật. R2 ký offline bằng SDK với credential mẫu; không upload/download thật, không xác minh CORS bucket thật. Chữ ký updater trong test là mẫu do test cung cấp, không phải build đã ký thật.
- Bộ pytest dùng DB/file tạm và ghi đè cấu hình provider; lượt kiểm cuối còn chặn HTTP/SMTP thật, gồm các test Telegram cũ. Kiểm backup trong backend chỉ mock pg_dump, kiểm mã hóa/giải mã file tạm; không chạy PostgreSQL/restore thật.
- Cần PostgreSQL hoạt động để xác minh khóa dòng và các kịch bản đồng thời. Chưa kiểm email tới inbox, R2 thật/CORS, OAuth/Turnstile/provider ngân hàng, domain/VPS/TLS hay E2E Tauri.
- Không thể bảo đảm exactly-once giữa DB và provider nếu provider đã nhận thư nhưng tiến trình chết trước khi lưu sent. Có claim/lease và Resend Idempotency-Key ổn định; SMTP/Brevo không được giả định có exactly-once. Hướng dẫn đối soát trường hợp không rõ kết quả đã ghi trong OPERATIONS.md.
- Email biên nhận/mua gửi best effort sau commit tiền, không rollback giao dịch khi email lỗi; chỉ nhắc hạn có trạng thái retry bền vững trong yêu cầu này.
- Chính sách đảo hoa hồng khi refund giữ nguyên, chờ quyết định sản phẩm theo phân công. Không thay đổi giá/chính sách thương mại.
- Đã kiểm tra bot không có automation; không tạo lịch chạy nhắc trên máy này.

## File chính

Mới: `app/admin_ops.py`, `app/admin_common.py`, `app/bank_payload.py`, `app/csv_export.py`, `app/reminders.py`, `app/storage.py`, migration `0004_audit_and_license_reminders.py`, `tests/conftest.py`, `tests/test_admin_completion.py`, `tests/test_delivery_adapters.py`, `tests/test_completion_migration.py`, các tài liệu trong backend nêu trên.

Cập nhật: `app/admin.py`, `app/cli.py`, `app/config.py`, `app/email_service.py`, `app/main.py`, `app/models.py`, `app/releases.py`, `app/telemetry.py`, `app/wallet.py`, `requirements.txt`, `alembic.ini`, test backup trong `tests/test_phase5_security_and_telemetry.py`. Các file sửa đợt trước vẫn giữ trong working tree.
