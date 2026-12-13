# MinIO local bằng Docker

Chạy PowerShell tại thư mục gốc dự án. Cần Docker Desktop ở chế độ Linux containers và backend đã cài dependency trong `backend/.venv`.

```powershell
.\scripts\start-minio.ps1
```

Script sinh mật khẩu ngẫu nhiên vào `.env` đã được Git bỏ qua, chuyển cấu hình lưu trữ của backend sang MinIO local, build/chạy container, tạo hai bucket và kiểm tra PUT/GET có chữ ký, SHA-256, CORS và việc từ chối tải không có chữ ký. Những thiết lập khác trong `.env` được giữ nguyên. Chạy lại script sử dụng lại tài khoản và dữ liệu hiện có. Script chỉ chấp nhận `APP_ENV=development` và frontend local.

- API S3: <http://127.0.0.1:9000>.
- Giao diện MinIO: <http://127.0.0.1:9001>. Đăng nhập bằng `MINIO_ROOT_USER` và `MINIO_ROOT_PASSWORD` trong `.env`.
- Bucket bộ cài: `software-releases`; bucket dự phòng: `software-backups`. Cả hai được tạo riêng tư, không bật quyền truy cập công khai.
- Dữ liệu nằm trong volume `storefront-minio_minio_data` và được giữ khi container dừng hoặc tạo lại.
- Cổng chỉ bind `127.0.0.1`. Có thể đổi `MINIO_API_PORT`/`MINIO_CONSOLE_PORT` trong `.env` rồi chạy lại script nếu cổng bị chiếm.

Sau khi cấu hình lần đầu, khởi động lại backend để nạp `.env` và mã ký URL mới. Frontend hiện có tiếp tục dùng luồng upload trong quản trị và link tải do backend cấp. Tên biến `R2_*` và trường `r2_object_key` được giữ để tương thích API, nhưng endpoint trỏ đến MinIO. Backend dùng region `us-east-1`; HTTP chỉ được chấp nhận cho localhost trong development/test. Staging/production vẫn yêu cầu HTTPS.

## Quản lý container

```powershell
docker compose -f docker-compose.minio.yml ps
docker compose -f docker-compose.minio.yml logs --tail 30 minio
docker compose -f docker-compose.minio.yml stop
docker compose -f docker-compose.minio.yml up -d --wait
```

Chạy lại kiểm tra độc lập:

```powershell
.\backend\.venv\Scripts\python.exe .\scripts\minio_local.py check
```

Kiểm tra tạo một object có tên ngẫu nhiên trong `local-checks/` rồi xóa đúng object đó. Không cần tạo sản phẩm/license hay đổi dữ liệu ứng dụng để kiểm storage. Sau đó có thể kiểm luồng thật qua `/quan-tri`: chọn sản phẩm, tạo release nháp, upload bộ cài, kiểm metadata và tải từ website.

CORS mặc định cho phép `http://localhost:5173`, `http://127.0.0.1:5173` và origin `FRONTEND_URL` local. Không dùng wildcard. URL ký phải giữ nguyên hostname/port; không sửa URL sau khi ký. Backup bucket đã tạo sẵn, nhưng script không cài lịch backup hoặc thực hiện backup database.

## Nguồn image

MinIO community được build từ mã nguồn chính thức, commit `9e49d5e7a648f00e26f2246f4dc28e6b07f8c84a`, tương ứng [RELEASE.2025-10-15T17-29-55Z](https://github.com/minio/minio/releases/tag/RELEASE.2025-10-15T17-29-55Z). Dockerfile hai stage tại `deploy/minio/Dockerfile`; runtime chạy bằng user riêng và giữ LICENSE. Lần đầu cần tải Go/dependency và biên dịch; những lần sau dùng cache. Cấu hình này dành cho phát triển local, chưa phải triển khai production.

## Đã kiểm ngày 11/12/2026

- Image build thành công từ commit trên; container `storefront-minio-minio-1` chạy healthy. API readiness và console đều trả HTTP 200.
- Hai bucket được tạo thành công. `minio_local.py check` đạt PUT/GET bằng URL do backend ký, SHA-256 khớp, CORS upload/download/preflight cho frontend, từ chối origin ngoài danh sách và HTTP 403 khi tải không có chữ ký. Object kiểm thử đã xóa.
- 33 kiểm thử backend liên quan đạt: `tests/test_minio_storage.py`, `tests/test_delivery_adapters.py`, `tests/test_release_timestamps.py`. Bao gồm giữ tương thích R2 và chỉ cho HTTP ở localhost trong development/test.
- Compose hợp lệ; PowerShell không có lỗi cú pháp; chạy lại bước cấu hình không đổi tài khoản hoặc thiết lập khác. Backend/frontend chưa được khởi động trong lượt này; chưa kiểm toàn bộ thao tác upload bằng giao diện web.

Lượt tiếp theo đã khởi động web và kiểm upload qua Chrome thật thành công. Xem [báo cáo kiểm upload](MINIO-UPLOAD-CHECK-2026-12-11.md).
