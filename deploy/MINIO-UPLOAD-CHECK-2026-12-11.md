# Kiểm upload từ web lên MinIO — 11/12/2026

Đã khởi động backend tại `http://127.0.0.1:8001` và frontend tại `http://localhost:5173`, dùng cấu hình MinIO local hiện có. Hai dịch vụ được giữ chạy sau kiểm. MinIO vẫn healthy ở cổng 9000/9001.

Database hiện tại là SQLite `backend/local_dev.db`. Trước khi chạy web, đã sao lưu bằng SQLite backup API vào `.local/minio-web-check/before-upload-20261211-211933.sqlite`, rồi áp dụng migration từ 0003 lên `0005_release_asset_created_at`. Không đổi cấu hình database sang PostgreSQL.

## Kết quả kiểm bằng trình duyệt thật

Playwright chạy Chrome headless, không mock API hoặc object storage. Tài khoản QA riêng được đăng ký bằng form web, cấp quyền qua CLI vận hành để kiểm quản trị.

| Bước | Kết quả |
| --- | --- |
| Mở web/backend | Frontend và `/api/v1/health` HTTP 200 |
| Tạo sản phẩm và release qua form quản trị | Thành công; cả hai giữ bản nháp |
| Chọn file và nhấn upload trong UI | File `minio-upload-smoke.txt`, 262144 bytes |
| Upload trực tiếp từ browser tới MinIO | PUT HTTP 200; không gửi Bearer token của web tới storage |
| Đăng ký metadata | API thành công; size và SHA-256 khớp file gốc |
| Reload màn quản trị | Vẫn hiển thị asset đã lưu |
| Đọc object từ MinIO và tải bằng URL ký | Thành công; SHA-256 khớp file gốc và database |
| Tải không có chữ ký | HTTP 403 |
| Lỗi JavaScript trong lượt upload | Không có |

SHA-256: `5ec9d6c00514100d605fcbabac46aa8e5ad9461c0936ab87d5be4ba799d2873f`.

## Dữ liệu giữ lại để xem

- Sản phẩm: **MinIO Upload QA**, slug `minio-upload-qa-1796998955076`, trạng thái `draft`.
- Release: `0.0.1-minio-qa`, chưa phát hành.
- Bucket: `software-releases`.
- Object: `releases/minio-upload-qa-1796998955076/0.0.1-minio-qa/windows-x86_64/minio-upload-smoke.txt`.
- Ảnh sau upload: `.local/minio-web-check/upload-success.png`; ảnh sau reload: `.local/minio-web-check/upload-after-reload.png`.
- Kết quả máy đọc: `.local/minio-web-check/upload-result.json`.

Đã vô hiệu hóa tài khoản QA mới, xóa refresh session và các file credential/browser state tạm. Không thay đổi tài khoản có sẵn. File thử được giữ trong bucket và bản nháp để người dùng kiểm tra; không đưa ra danh mục hoặc kênh cập nhật công khai. Đây là file văn bản thử upload, không phải bộ cài đã ký.

Một lượt đối chiếu DB ban đầu chạy sai thư mục làm việc và mở file SQLite rỗng ở thư mục gốc; đã sửa đường dẫn kiểm, đối chiếu thành công trên DB backend và xóa đúng file rỗng vừa tạo. Không sửa mã ứng dụng để hoàn thành lượt upload này.

Màn quản trị vẫn có nhãn R2 từ giao diện hiện hữu; request PUT thực tế đã được kiểm tới `http://127.0.0.1:9000/software-releases/...` của MinIO.
