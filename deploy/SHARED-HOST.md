# NOVIX trên server dùng chung

Đích: `ubuntu@52.220.94.9`, ARM64, Ubuntu. Caddy trên host đang phục vụ
`huyluc.duckdns.org`. Dùng `docker-compose.shared.yml`, không dùng service Caddy
trong `docker-compose.prod.yml` vì cổng 80/443 đã có dịch vụ.

## Chuẩn bị

- DNS tại ola.cv: A `@` → `52.220.94.9`. Giữ MX/TXT và nameserver hiện có.
- Turnstile production cho `thieuhuyluc.cv`: secret ở server, site key khi build
  frontend. Không dùng test key hoặc bỏ xác minh trong production.
- Mỗi bản mã ở `/opt/novix/releases/<release>`, liên kết `current` chỉ đổi sau
  khi build và kiểm tra. Giữ ít nhất bản trước để rollback.
- File `/opt/novix/production.env` có quyền `0600`, không đưa vào Git/archive.
  Tạo riêng POSTGRES_PASSWORD, JWT_SECRET_KEY, BANK_WEBHOOK_SECRET và khóa ký
  Ed25519; không lấy khóa hoặc database của ứng dụng cũ/local.
- DATABASE_URL dùng `postgresql+asyncpg://novix:<URL-encoded-password>@postgres:5432/novix`.
  NOVIX_RELEASE là nhãn image tương ứng bản mã; TURNSTILE_SECRET_KEY bắt buộc.
  Các tích hợp tùy chọn dùng cùng tên biến như `docker-compose.shared.yml`.
- Build frontend với VITE_TURNSTILE_SITE_KEY thật, VITE_GOOGLE_CLIENT_ID tùy chọn.
  Không đưa dữ liệu demo, tài khoản test hoặc cấu hình `.env` local lên server.

## MinIO riêng

- Service `minio`, volume `novix_minio_data`, cổng loopback `127.0.0.1:9012`.
  Console tắt; không sửa MinIO của ứng dụng cũ.
- Build mã nguồn MinIO cố định trong `deploy/minio/Dockerfile`, kèm helper tạo
  bucket/tài khoản. Build giới hạn song song để phù hợp server RAM 2 GB.
- Tạo MINIO_ROOT_USER/MINIO_ROOT_PASSWORD riêng. R2_ACCESS_KEY_ID/R2_SECRET_ACCESS_KEY
  là service account chỉ truy cập bucket `novix-releases`; tên biến R2 được giữ
  vì backend dùng chung adapter S3. NOVIX_BACKUP_ACCESS_KEY/NOVIX_BACKUP_SECRET_KEY
  là tài khoản khác, chỉ truy cập `novix-backups`.
- R2_ENDPOINT_URL=`https://thieuhuyluc.cv`, R2_REGION=`us-east-1`,
  R2_BUCKET_NAME=`novix-releases`. Caddy chuyển nguyên đường dẫn bucket tới MinIO
  để giữ chữ ký S3. Không publish bucket backup hoặc MinIO Admin API.
- MINIO_API_CORS_ALLOW_ORIGIN chỉ cho `https://thieuhuyluc.cv`. Bucket không
  cấp quyền anonymous. API cấp URL ký có thời hạn cho upload/download.
- Helper `novix-minio-init` chạy trong container MinIO, qua loopback; không log khóa.
  Backup credential và file production.env phải lưu riêng, được bảo vệ.

## Kiểm tra và khởi động

Tại thư mục bản phát hành, đặt hàm shell:

```sh
dc() {
  docker compose --env-file /opt/novix/production.env -p novix \
    -f deploy/docker-compose.shared.yml "$@"
}
dc config --quiet
dc build minio backend
dc up -d --wait postgres minio
dc exec -T minio /usr/local/bin/novix-minio-init
dc run --rm --no-deps backend python -m alembic upgrade head
dc up -d --wait backend
curl --fail http://127.0.0.1:8011/api/v1/health
```

Không in `dc config` đầy đủ vì có secret. Backup database NOVIX trước mọi
migration trên database đã có dữ liệu. Không chạy downgrade tự động.

Sau khi DNS trỏ đúng, backend healthy và frontend build đạt, sao lưu Caddyfile
hiện tại, thêm site trong `Caddyfile.novix`, validate toàn bộ bằng `caddy validate`,
rồi reload. Giữ nguyên site cũ. Chỉ cấu hình www redirect khi DNS www đã sẵn sàng.
Kiểm HTTPS, trang sâu SPA, API, đăng ký/đăng nhập và site cũ sau reload.

## Sau triển khai

- Khách tạo tài khoản thật rồi cấp quyền bằng `python -m app.cli promote-admin <email>`
  trong container; không tạo tài khoản quản trị mặc định.
- Cấu hình/kiểm email, kho bộ cài, ngân hàng và cảnh báo trước khi bán hàng thật.
- Cài backup, diễn tập restore và nhắc hạn theo `OPERATIONS.md`.
- Rollback frontend bằng liên kết current và backend bằng NOVIX_RELEASE cũ,
  chỉ khi tương thích schema. Không khôi phục DB trên dữ liệu mới mà chưa có kế hoạch.
- Giữ stack `novix` riêng; không restart/stop/prune container hoặc volume của ShopVibe.
