# Kiểm tra vận hành và điều kiện phát hành

Xem [lịch systemd, đối soát payOS, đồng bộ Windows và bật Telegram](OPS-NOVIX.md) cho NOVIX production. Các mục dưới đây là hướng dẫn chung.

## Local

- Chạy `start-local.bat -CheckOnly` để kiểm tra Docker engine, Python virtualenv,
  npm, Vite và sự tồn tại của `.env`. Không đọc/in nội dung `.env`.
- `start-local.bat` kiểm tra cổng 8001/5173, đợi PostgreSQL healthy rồi mới migrate.
  Lỗi native command được trả bằng exit code khác 0. Hai ứng dụng chạy cửa sổ ẩn.
- Thông báo đã gửi lệnh không có nghĩa dịch vụ healthy. Xác minh riêng
  `http://localhost:8001/api/v1/health` và `http://localhost:5173`.
- Không có seed tài khoản mặc định trong launcher.

## Production: các bước chuẩn bị chưa thực thi

- Dùng Compose với `--env-file` trỏ rõ đến cấu hình production; không dùng lại
  `.env` local. DATABASE_URL phải trỏ hostname `postgres`, cổng 5432 trong mạng
  Compose; URL-encode username/password. PostgreSQL không publish cổng host.
- ED25519_PRIVATE_KEY_HEX phải là private key 32 byte, biểu diễn 64 ký tự hex;
  giữ ổn định giữa các lần khởi động. Compose chỉ kiểm tra không rỗng.
- Build frontend trước để có `frontend/dist/index.html`; cấu hình DOMAIN,
  FRONTEND_URL và các nhà cung cấp phải khớp domain thực.
- Compose chuyển tiếp EMAIL_PROVIDER, EMAIL_FROM/EMAIL_FROM_NAME, RESEND_API_KEY,
  BREVO_API_KEY và SMTP_HOST/PORT/USERNAME/PASSWORD/SECURITY vào backend. Mặc định
  EMAIL_PROVIDER=disabled; chỉ đặt API key không tự bật gửi. Chọn provider và kiểm
  cấu hình theo `backend/OPERATIONS.md` trước khi chạy trên môi trường đích.
- Compose dùng `deploy/backend.Dockerfile`, chỉ COPY requirements/app/alembic;
  không COPY file database, log hay `.env` local vào image.
- Cần build image thật, validate Caddy bằng binary/container đúng phiên bản,
  kiểm migration trên PostgreSQL thử nghiệm trước khi phát hành.
- Migration là bước vận hành riêng: `python -m alembic upgrade head` trong image
  backend với cấu hình môi trường đích. Không tự chạy lúc mọi replica boot.
- Ghi image digest và frontend artifact hiện hành trước phát hành. Khi rollback,
  dùng lại cả hai artifact; không tự downgrade schema nếu chưa chứng minh tương
  thích. Khôi phục database cần cửa sổ bảo trì và backup đã thử restore.

## Backup mã hóa và quản lý khóa

- Cài môi trường runner riêng bằng `python -m pip install -r scripts/requirements.txt`.
  Cần cryptography và boto3; pg_dump/psql phải tương thích PostgreSQL 16.
- BACKUP_ENCRYPTION_KEY là khóa Fernet (32 byte ngẫu nhiên, URL-safe base64).
  Sinh bằng Fernet.generate_key() và ghi trực tiếp vào kho bí mật/file quyền 0600,
  không in ra terminal, ticket hoặc log. Không dùng mật khẩu tự đặt làm khóa.
- Nạp khóa từ secret manager hoặc file bí mật vào environment của runner. Script
  không tự đọc `.env`, không nhận khóa qua command line, không log khóa; cũng không
  truyền BACKUP_ENCRYPTION_KEY vào tiến trình pg_dump/psql.
- Định dạng v1: header SOFTWARE-PG-BACKUP-v1 và Fernet token chứa gzip SQL;
  Fernet dùng AES-128-CBC + HMAC-SHA256, IV ngẫu nhiên và xác thực toàn bộ token.
  Sai khóa/header/ciphertext không thể dẫn đến chạy psql. Không dùng TTL cho restore
  để bản lưu trữ cũ vẫn khôi phục được. Timestamp Fernet không được mã hóa.
- SQL tạm nằm trong thư mục riêng, bị xóa cả khi dump hoặc mã hóa lỗi; file mã hóa
  được đưa vào đích bằng atomic replace. Linux: thư mục 0700/file 0600; Windows cần
  ACL chỉ tài khoản vận hành/backup đọc được. Bảo vệ volume, swap và bản sao hệ điều hành.
- Khóa lưu tách biệt bucket, có bản escrow ngoại tuyến và kiểm diễn tập lấy lại khóa.
  Khi đổi khóa, giữ khóa cũ đến khi không còn backup dùng nó; để restore backup cũ,
  cấp đúng khóa cũ cho riêng lệnh restore. Chưa có tự chọn nhiều khóa theo key-id.
- Mã hóa/giải mã hiện xử lý cả dump trong bộ nhớ; dự trù RAM nhiều lần kích thước SQL
  và kiểm dung lượng database trước khi đưa runner vào lịch. Timeout pg_dump/psql 600 giây.

## Cấu hình, lịch và retention

- Cấp POSTGRES_HOST/PORT/DB/USER/PASSWORD qua environment runner; local mặc định
  storefront/storefront. Production Compose mặc định software_store/app_user;
  phải cấp đúng database thực. Cron trên host không truy cập được cổng PG nội bộ
  Compose; bố trí runner cùng mạng Docker hoặc kênh mạng riêng, không mở cổng công khai.
- Cấp BACKUP_DIR trên đĩa bảo vệ, R2_ENDPOINT_URL, R2_ACCESS_KEY_ID,
  R2_SECRET_ACCESS_KEY, R2_BACKUP_BUCKET riêng. Quyền S3 tối thiểu: upload, list
  prefix và delete object thuộc database. Không dùng credential của frontend.
- BACKUP_REQUIRE_R2=1 bắt buộc upload: thiếu cấu hình, upload hoặc retention lỗi
  đều trả exit 1; giữ bản local để xử lý. Khi hoàn toàn không cấu hình R2 và không
  bắt buộc R2, script chỉ báo backup local, không báo đã lên cloud.
- Retention giữ đúng 30 bản mới nhất theo timestamp UTC trong tên file do script
  sinh: local `db_<database>_*.sql.gz.fernet`; R2 `database_backups/<database>/`.
  Liệt kê hết các trang R2 rồi lọc tên đúng định dạng; không đụng database khác,
  file legacy SQL/gzip hoặc prefix khác. Cần xử lý/mã hóa legacy riêng, không tự xóa.
- Upload thành công mới chạy retention R2; backup/upload thất bại không cleanup
  local. Retention lỗi làm job thất bại; một phần bản cũ có thể đã xóa trước lỗi.
  Chỉ chạy một job mỗi database tại một thời điểm (flock/lock của scheduler).
- Mẫu lịch để quản trị viên cài sau khi kiểm thật: cron `0 3 * * *` trong múi giờ
  Việt Nam, gọi runner đã nạp secret rồi `scripts/backup.sh`; ghi log chỉ tài khoản
  vận hành đọc được và cảnh báo exit khác 0. Chưa tạo cron/automation trên máy này.

## Restore an toàn và diễn tập

- Tải backup từ bucket về đĩa được bảo vệ; script restore không tự gọi R2.
  Dùng đúng khóa lịch sử trong BACKUP_ENCRYPTION_KEY; password database đích dùng
  RESTORE_POSTGRES_PASSWORD hoặc pgpass riêng, không dùng lại password backup ngầm.
- Tạo database thử rỗng và tài khoản riêng, xác nhận host/port/database/user.
  Lệnh mẫu (chưa chạy vào database thật):
  `python scripts/restore_postgres.py /secure/db_example_TIMESTAMP.sql.gz.fernet --host 127.0.0.1 --port 55432 --database restore_drill --user restore_operator --confirm-restore`
- Script xác thực Fernet rồi giải nén toàn bộ trước khi gọi psql; không viết SQL
  giải mã ra file. psql chạy --no-password, --no-psqlrc, ON_ERROR_STOP=on và
  --single-transaction; lỗi trả exit 1, không in stderr có thể chứa dữ liệu nhạy cảm.
- SQL chứa --clean/--if-exists, có thể xóa đối tượng trên DB đích; không trỏ vào DB
  đang dùng. Chỉ restore backup do mình quản lý và tin cậy, khóa ký không chứng minh
  SQL bên trong an toàn nếu người giữ khóa cố tình đưa SQL nguy hiểm vào backup.
- Sau restore so sánh schema, số dòng, version Alembic, bất biến ví/ledger, đọc API
  và vòng mua thử trên môi trường tách biệt; ghi RTO/RPO và khả năng lấy lại khóa.
  Diễn tập ít nhất hàng tháng và sau thay đổi schema/khóa/runner. Chỉ nghiệm thu
  Phase 5 sau upload + restore PostgreSQL thật và xác minh cảnh báo/lịch thật.

## Kiểm thử an toàn

`backend/.venv/Scripts/python.exe -m unittest discover -s scripts -p 'test_*.py' -v`
chỉ dùng thư mục tạm, mã hóa thật và mock pg_dump/psql/R2. Kết quả không thay cho restore PostgreSQL
hay xác minh dịch vụ cloud thật.
