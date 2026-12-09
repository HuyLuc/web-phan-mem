# Sửa blocker PostgreSQL ngày 08/12/2026

## Phạm vi

Theo giao việc của trưởng nhóm: sửa checkout ghi ledger trái trigger append-only và xử lý webhook trùng khi chạy đồng thời. Giữ toàn bộ thay đổi trước. Không sửa migration/trigger PostgreSQL, không gọi harness QA, không kết nối/chỉnh DB hoặc container `qa-pg-drill-20261208`; không đọc/in `.env`, không sửa `local_dev.db`/`uvicorn*.log`, không commit, deploy hay restart.

## Thay đổi

- `app/orders.py`: tạo/flush License và Order trước; sau khi Order có ID mới tạo WalletTransaction với reference_id đầy đủ ngay trong INSERT. Bỏ bước flush ledger rồi UPDATE reference_id. Áp dụng cho NEW/RENEWAL/UPGRADE; giữ nguyên hợp đồng API và quy tắc giá. Affiliate cũng dùng Order ID đã tồn tại. Ví/đơn/license/ledger vẫn trong cùng transaction.
- `app/payment_lock.py` mới: trên PostgreSQL dùng `pg_advisory_xact_lock` theo khóa số 64 bit ổn định từ external_tx_ref có namespace bank. Khóa ở mức transaction, tự nhả khi commit/rollback; hash collision chỉ làm hai giao dịch không liên quan chờ nhau.
- `app/wallet.py`: lấy khóa trước mọi kiểm tra duplicate hoặc UNMATCHED, không dựa vào kết quả kiểm trùng trước khi chờ khóa wallet/deposit. UNIQUE external_tx_ref vẫn giữ làm hàng rào cuối. Nếu writer khác thắng UNIQUE race, rollback đầy đủ ví/deposit/bonus/ledger của phần thua, chỉ trả duplicate HTTP 200 sau khi đọc thấy ledger gốc đã được ghi; IntegrityError khác vẫn được ném lại.
- `app/admin.py`: gán tiền thủ công cũng lấy cùng khóa reference trước kiểm trùng và trước thay đổi ví. Giữ kiểm tra UNIQUE, audit và HTTP 409 cho thao tác gán lặp.
- Retry của reference đã có UNMATCHED trả duplicate, lưu DUPLICATE; bản UNMATCHED gốc vẫn được gán thủ công sau đối soát. Không dùng retry để tự thay đổi nội dung/số tiền cũ. Bổ sung 422 cho reference vượt độ dài cột 150 ký tự.
- `ADMIN-CONTRACT.md`: ghi rõ hành vi webhook retry trên PostgreSQL; không thêm route hoặc đổi response thành công lần đầu.

Đã rà các đường tạo ledger trong checkout/affiliate/refund/đối soát/điều chỉnh ví/webhook: không sửa ledger đã INSERT để bổ sung reference. Trigger `wallet_transactions_append_only` và hàm `reject_ledger_mutation` trong migration gốc được giữ nguyên; không tắt hoặc giảm bảo vệ.

## Test hồi quy

`tests/test_pg_blocker_regressions.py` mới, 11 trường hợp:

- Sáu trường hợp checkout NEW/RENEWAL/UPGRADE, có và không affiliate. SQLite tạm cài trigger cấm UPDATE/DELETE ledger và trigger quan sát reference_id tại thời điểm INSERT. Kiểm Order đã tồn tại trước INSERT ledger, tiền ví đúng, reference đúng và trigger vẫn từ chối UPDATE sau checkout thành công.
- Kiểm câu SQL advisory lock ở mức transaction, cùng reference cho cùng khóa giữa các lần gọi; khác reference khác khóa. Chỉ mock câu lệnh, không kết nối PostgreSQL.
- Ba trường hợp webhook nạp thường, QR cũ, có thưởng: hai HTTP request chạy đồng thời và được đồng bộ để cả hai đều đã đọc kết quả kiểm trùng ban đầu trước khi ghi. Kiểm một request thành công, một duplicate, đều HTTP 200; ghi nhận đúng một rollback phần thua; không nhân đôi tiền/bonus/ledger, deposit và log đúng.
- Retry UNMATCHED, sau đó gán thủ công, rồi retry lại: chỉ cộng tiền một lần và giữ đường đối soát hợp lệ.

Các test HTTP dùng TestClient, SQLite/file tạm và rào chặn HTTP/SMTP thật từ conftest. Các trigger SQLite là guard hồi quy local, không thay thế xác minh trigger và FOR UPDATE trên PostgreSQL.

## Bằng chứng chạy

- `.venv/Scripts/python.exe -m pytest tests/test_pg_blocker_regressions.py -q --tb=short`: **11 passed, exit 0**, 13,59 giây; log `pytest-pg-blocker-focused.txt`.
- `.venv/Scripts/python.exe -m pytest tests -q --tb=short`: **99 passed, exit 0**, 208,84 giây; log `pytest-pg-blocker-full.txt`. Có 1 cảnh báo deprecation Starlette/httpx. Đây là kết quả mới sau thay đổi cuối của đợt sửa blocker.
- `git diff --exit-code -- alembic/versions/0001_initial.py`: **exit 0**, không đổi trigger/migration gốc.
- `git diff --check -- app/orders.py app/wallet.py app/admin.py`: **exit 0**.
- `python -m compileall -q app/payment_lock.py tests/test_pg_blocker_regressions.py`: **exit 0**.

Không có thay đổi schema hoặc migration trong đợt sửa blocker này.

## Handoff và giới hạn

Trưởng nhóm cần kiểm diff hiện tại rồi chuyển QA chạy lại lifecycle NEW/RENEWAL/UPGRADE, webhook trùng/khác reference cùng QR/UNMATCHED đồng thời, và restore trên PostgreSQL 16 QA đang giữ. Tôi chưa chạy các kiểm PG thật đó và không tuyên bố chúng đã đạt. Guard advisory được kiểm bằng mock SQL; nhánh UNIQUE-race/rollback và append-only được kiểm trên SQLite tạm. Các kiểm email/R2/Telegram thật vẫn không được thực hiện.

File sửa của riêng đợt này: `app/orders.py`, `app/wallet.py`, `app/admin.py`, `app/payment_lock.py`, `tests/test_pg_blocker_regressions.py`, `ADMIN-CONTRACT.md`, báo cáo này. Working tree còn các thay đổi đợt trước của cả đội; không gộp chúng thành kết quả riêng của đợt sửa blocker.
