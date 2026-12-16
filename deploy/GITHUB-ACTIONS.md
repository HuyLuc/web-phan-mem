# Triển khai NOVIX từ GitHub

Push hoặc merge vào `main` kích hoạt [NOVIX production](https://github.com/HuyLuc/web-phan-mem/actions/workflows/production.yml). Có thể chọn **Run workflow** trên nhánh main để chạy lại. Nhánh khác không được triển khai. Không chạy lại commit cũ để quay lui. Hãy revert thay đổi qua một commit mới trên main.

## Quy trình

1. GitHub kiểm thử backend Python 3.11 và frontend Node 22 song song. Chỉ hai job thành công mới mở job triển khai. Bản dựng giao diện được lưu 3 ngày.
2. Job triển khai dùng môi trường GitHub `production`, giới hạn nhánh `main`. GitHub và máy chủ đều xác minh commit mới nhất. Mỗi lần chỉ chạy một đợt triển khai.
3. Máy chủ lấy mã backend từ GitHub và nhận bản dựng frontend qua SSH. Máy chủ kiểm tra tệp, dung lượng và cấu hình. Nếu mã backend hoặc requirements thay đổi, máy chủ dựng image ARM64 và kiểm tra import. Nếu không thay đổi, giữ nguyên container đang chạy.
4. Trước khi chuyển liên kết `/opt/novix/current`, máy chủ lưu cấu hình và bản sao PostgreSQL dạng custom trong `/opt/novix/backups/ci-*`. Kiểm tra danh mục bản sao bằng pg_restore. Các tệp này thuộc thư mục riêng trên cùng máy chủ, chưa phải bản sao ngoài máy chủ.
5. Máy chủ kiểm tra API, danh mục, HTML, JS và CSS qua HTTPS. Khi kiểm tra tại máy chủ thất bại sau khi chuyển bản, máy chủ khôi phục liên kết và cấu hình image trước. Job trên GitHub kiểm tra lại từ bên ngoài. Nếu chỉ bước kiểm tra bên ngoài lỗi thì cần đối chiếu trạng thái máy chủ trước khi chạy lại.

## Vận hành

- Trong **Settings → Environments → production**, giữ chính sách chỉ cho nhánh main. Ba secret là `NOVIX_DEPLOY_KEY`, `NOVIX_HOST`, `NOVIX_KNOWN_HOSTS`. Khóa riêng dành riêng cho workflow. Khóa công khai trên máy chủ dùng tùy chọn SSH `restrict` và lệnh cố định `/usr/bin/python3 -I /opt/novix/automation/receive.py`. Không cấp shell tự do.
- Repository variable `VITE_TURNSTILE_SITE_KEY` là mã công khai. Chỉ thêm `VITE_GOOGLE_CLIENT_ID` khi bật đăng nhập Google. Giữ cấu hình riêng của ứng dụng trong `/opt/novix/production.env`. Không đưa thông tin bí mật vào biến Vite.
- Kiểm tra thông báo lỗi trong Actions và nhật ký riêng `/opt/novix/automation/deploy.log`. Kiểm tra `readlink -f /opt/novix/current`, trạng thái Docker, dung lượng đĩa và API health. Máy chủ từ chối chạy nếu còn dưới 3 GiB. Theo dõi dung lượng các bản phát hành, image và backup định kỳ.
- Thay đổi Alembic, Dockerfile hoặc Compose cần triển khai có giám sát và cập nhật mốc so sánh trên máy chủ. Không tự hạ phiên bản cơ sở dữ liệu. Thay đổi chính trình nhận `deploy/receive.py` phải được kiểm thử và cài riêng vào `/opt/novix/automation` bằng tài khoản quản trị máy chủ.
- Muốn tạm dừng, mở Actions → NOVIX production → Disable workflow. Khi thu hồi quyền, xóa khóa công khai có nhãn `novix-actions-production` trong authorized_keys và secret tương ứng. Không sửa khóa quản trị.
