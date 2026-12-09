# Hoàn thiện QA/vận hành local — 08/12/2026

## Kết luận

Đã hoàn thiện mã backup mã hóa xác thực, restore, retention local/R2 và hướng dẫn
vận hành trong phạm vi scripts/, deploy/. Bộ kiểm thử riêng scripts đạt 22/22.
Đây là bằng chứng mã hóa/giải mã thật với dữ liệu tạm, pg_dump/psql/S3 giả lập;
chưa phải nghiệm thu PostgreSQL/R2 thật hoặc Go-Live.

Đã đối chiếu tài liệu 01–11 từ đợt trước, đọc lại yêu cầu backup/bảo mật 07–09/11
và INTEGRATION-REVIEW-2026-12-08.md trong đợt này. Báo cáo tích hợp là thông tin
tham khảo; không nhận kết quả backend/frontend trong đó thành kiểm tra của QA.

## Thay đổi mới

- `scripts/backup_postgres_r2.py`: bắt buộc BACKUP_ENCRYPTION_KEY hợp lệ trước dump;
  gzip SQL rồi mã hóa Fernet AES-128-CBC + HMAC-SHA256, IV ngẫu nhiên. File mới
  `.sql.gz.fernet`, header định dạng v1, timestamp UTC có microsecond. Không in khóa.
- Dump SQL nằm trong thư mục tạm riêng và được dọn cả khi dump/mã hóa thất bại;
  ghi encrypted pending rồi atomic replace. Không tạo dump giả hoặc coi file rỗng
  là backup thành công. Khóa mã hóa không truyền vào pg_dump/psql.
- Thêm `scripts/restore_postgres.py`: cần target rõ và --confirm-restore; xác thực
  token, giải mã và giải nén trước khi gọi psql. Sai khóa/tamper/header/truncate
  không gọi psql. SQL giải mã đi qua stdin, không ghi ra file. psql dùng transaction,
  ON_ERROR_STOP, không đọc psqlrc/không hỏi password. Lỗi không bị nuốt và không in
  stderr có thể chứa bí mật. Password restore dùng RESTORE_POSTGRES_PASSWORD/pgpass.
- Retention đúng 30 bản mới nhất theo timestamp: local chỉ tên file sở hữu đúng
  định dạng; R2 list hết trang trong database_backups/<database>/, lọc tên và xóa
  đúng object cũ. Không đụng file legacy, file/database khác. Upload thành công
  mới prune R2; lỗi upload giữ local và không prune. Lỗi retention trả thất bại.
- BACKUP_REQUIRE_R2=1 buộc upload trong vận hành; local-only được báo riêng.
- `scripts/requirements.txt`: cryptography>=44,<51; boto3>=1.35,<2.
- `deploy/OPERATIONS.md`: cách cấp/escrow/đổi khóa, giới hạn định dạng, lịch 03:00
  Việt Nam để quản trị viên cài, quyền local/S3, retention, restore drill và rollback.
  Không tạo lịch hoặc automation thật trong lần thực hiện này.
- Giữ các sửa launcher/Compose/Caddy/Dockerfile từ đợt trước; đã kiểm lại launcher
  và cấu hình Compose. Không chạy launcher thực để tránh khởi động dịch vụ.

## Kết quả kiểm tra mới

| Lệnh/kiểm tra | Kết quả quan sát |
| --- | --- |
| `backend/.venv/Scripts/python.exe -m unittest discover -s scripts -p 'test_*.py' -v` | Exit 0, 22/22 đạt |
| Lặp lại bộ scripts với `-q` sau thay đổi cuối | Exit 0, 22/22, 0,472 giây |
| PowerShell Parser.ParseFile(start-local.ps1) | 0 lỗi cú pháp |
| Git Bash `bash -n scripts/backup.sh` | Exit 0 |
| `git diff --check -- scripts deploy start-local.ps1 start-local.bat` | Exit 0, chỉ cảnh báo chuẩn hóa LF/CRLF |
| `docker compose --env-file NUL -f deploy/docker-compose.prod.yml config --format json` với biến mẫu | Exit 0; assert PostgreSQL không publish cổng đạt; không đọc .env thật |
| Compose thiếu JWT_SECRET_KEY bắt buộc | Exit 1 như mong đợi |
| CLI backup thiếu BACKUP_ENCRYPTION_KEY | Exit 1 như mong đợi, trước dump |
| `start-local.bat -CheckOnly` | Exit 1, Docker engine chưa sẵn sàng; không migration/khởi động app |
| `docker version --format '{{.Server.Version}}'` | Exit 1; Docker Desktop Linux engine chưa kết nối được |
| Kiểm công cụ PG trong PATH | Không có pg_dump hoặc psql |

Một lần kiểm CLI đầu không khởi chạy được do đường dẫn executable tương đối trong
Python trên Windows; đã sửa harness dùng sys.executable và xác minh exit 1 như trên.
Không diễn giải lỗi harness đó là lỗi backup.

22 test kiểm: roundtrip Fernet/gzip và đúng SQL vào psql mock; thiếu/sai khóa;
tamper/truncate/header; thiếu pg_dump/psql; dump rỗng, dump lỗi, mã hóa lỗi và dọn
plaintext; restore lỗi và xác nhận đích; CLI exit; local retention 35→30; R2 qua
nhiều trang, giữ prefix/file khác; lỗi list/delete/upload; không prune khi upload
lỗi; bắt buộc R2; exception không chứa stderr nhạy cảm; không truyền khóa vào
tiến trình PG. Các dòng báo lỗi chung xuất hiện trong bộ test là nhánh lỗi có chủ đích.

## Phụ thuộc cần trưởng nhóm tích hợp

1. Backend đã có cryptography>=44,<51 tại thời điểm đọc. Runner backup cần thêm
   boto3>=1.35,<2 (đã khai báo riêng dưới scripts/requirements.txt). Chưa tự cài gói
   hay sửa requirements của backend. Nếu dùng chung môi trường, bổ sung boto3
   qua người sở hữu backend; cryptography không cần thêm lần nữa.
2. Test backend hiện tại
   `tests/test_phase5_security_and_telemetry.py::test_05_backup_script_execution`
   vẫn kỳ vọng `.sql.gz`, đọc gzip trực tiếp và mock dump bằng command[-1]. Cần
   cập nhật: cấp Fernet.generate_key() tạm qua env, mock ghi đường dẫn ngay sau
   `-f`, kỳ vọng `.sql.gz.fernet`, kiểm SQL qua decrypt_backup. Thiếu pg_dump test
   cũng nên có khóa hợp lệ để kiểm đúng nhánh. QA không sửa/chạy tests backend
   đang làm song song và không báo backend suite mới đã đạt.
3. Khóa thật, tài khoản PG, R2 bucket/quyền list-put-delete/endpoint, cron và theo
   dõi exit code phải cấp trên runner đích rồi mới chạy upload/restore drill thật.

## Giới hạn và điều kiện nghiệm thu thật

- Chưa kết nối PostgreSQL, chưa gọi pg_dump/psql thật, chưa upload/list/delete R2
  thật, chưa build container hoặc validate Caddy bằng runtime thật.
- Restore có --clean trong SQL, chỉ dùng database thử tách biệt; xác minh schema,
  số dòng, version Alembic, wallet/ledger, smoke API và đo RTO/RPO trước Go-Live.
- File legacy SQL/gzip chưa được tự mã hóa/xóa; quản trị viên xử lý riêng.
- Tên database hỗ trợ chữ/số/gạch ngang/gạch dưới. Đổi tên/database cần giữ
  namespace cũ để khôi phục và kiểm retention. Tên backup dùng UTC.
- SQL/định dạng Fernet hiện được xử lý trong RAM, cần dự trù RAM nhiều lần dung
  lượng SQL và kiểm kích thước trước vận hành. pg_dump/psql timeout 600 giây.
- Giữ khóa lịch sử để restore bản cũ sau đổi khóa; hiện chọn khóa thủ công qua
  môi trường, không có auto key-id/MultiFernet. Bảo vệ ACL/swap/volume plaintext tạm.
- Chạy đơn luồng cho mỗi database bằng lock scheduler; retention có thể xóa một
  phần bản cũ trước lỗi mạng, nhưng job sẽ báo thất bại để vận hành kiểm lại.

Không sửa backend/frontend/Tauri/README gốc/.env; không chạm DB/log gốc; không
commit, restart, restore database thật, deploy, tạo automation hay gọi R2/email/
thanh toán thật. Phase 5 có mã vận hành hoàn thiện hơn, vẫn chờ kiểm hạ tầng thật.
