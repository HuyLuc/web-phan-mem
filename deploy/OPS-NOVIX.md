# Vận hành NOVIX trên máy chủ dùng chung

Tài khoản ubuntu chạy các tác vụ bằng systemd. Mã tác vụ được cài riêng tại `/opt/novix/operations`. Sau khi cập nhật các script, kiểm tra lại quyền, chạy các test trong deploy rồi cài bản mới bằng tài khoản quản trị. Không đặt khóa vào Git. Cấu hình webhook, tên miền và tài khoản thanh toán vẫn thuộc ứng dụng.

## Lịch theo giờ Việt Nam

| Tác vụ | Lịch | Kết quả |
|---|---|---|
| backup | 02:10 mỗi ngày | PostgreSQL 16 dạng custom, mã hóa Fernet, kiểm tra giải mã, giữ 30 tệp |
| drill | Chủ nhật 03:10 | Khôi phục trong container tạm, không mạng ngoài, kiểm tra phiên bản và sổ ví |
| cleanup | 04:10 mỗi ngày | Giữ 5 phiên bản CI và 5 tag backend mới nhất, 30 backup CI. Chỉ dọn mục CI cũ hơn 7 ngày, giữ bản đang chạy |
| reconcile | 5 phút | Dùng SDK payOS đối chiếu tối đa 20 lệnh mỗi đợt, luân phiên theo trang |
| monitor | 2 phút | Trang chủ, API, Docker, đĩa, RAM, tải hệ thống và hạn tác vụ |

Dùng `systemctl list-timers 'novix-ops-*'` để xem lịch. Kiểm tra nhật ký bằng `sudo journalctl -u novix-ops-backup.service -n 30`. Thay backup bằng tên tác vụ muốn xem. Dừng đối soát tự động bằng `sudo systemctl stop novix-ops-reconcile.timer`. Trong thư mục operations, chạy `python3 -I novix_ops.py cleanup` để chỉ liệt kê mục đủ điều kiện dọn. Không xóa các bản triển khai thủ công hoặc volume Docker.

## Đối soát nạp ví

Chạy `docker exec novix-backend-1 python -m app.cli reconcile-payos` để kiểm tra chỉ đọc. Chỉ lịch tự động dùng thêm `--apply`. Lệnh đang chờ hoặc hết hạn từ 2 phút đến 48 giờ được kiểm tra qua [API payOS](https://payos.vn/docs/api/). Chỉ tự ghi nhận khi có đúng một giao dịch PAID, khớp mã, liên kết, tài khoản, số tiền yêu cầu và số thực nhận. Dùng chung khóa giao dịch và mã tham chiếu với webhook. Dữ liệu không nhất quán cần đối chiếu trên payOS, trang quản trị và sổ ví trước khi xử lý. Không tự nạp bù khi chưa kiểm tra. Các lệnh ngoài cửa sổ thời gian cần kiểm tra thủ công.

## Sao lưu và khôi phục

Bản sao hằng ngày nằm ở `/opt/novix/backups/daily`. Khóa Fernet tại `/opt/novix/operations/backup.key`, quyền 0600. Giữ khóa tách khỏi tệp backup. Đây là bản sao cơ sở dữ liệu. Bộ cài MinIO, khóa ký và cấu hình hạ tầng cần kế hoạch sao lưu riêng.

Trên Windows, tác vụ **NOVIX Encrypted Backup Sync** chạy mỗi giờ dưới tài khoản đã đăng nhập. Mở `%LOCALAPPDATA%\NOVIX\Backups` và xem `status.json`. Lệnh đồng bộ lấy các bản còn thiếu, kiểm SHA-256 và giải mã bản mới nhất trong bộ nhớ. Khóa khôi phục `recovery.dpapi` gắn với hồ sơ Windows hiện tại. Trước khi đổi máy hoặc cài lại Windows, lưu thêm khóa vào kho bí mật an toàn. Không chia sẻ tệp khóa.

Để thử phục hồi, dùng `sudo systemctl start novix-ops-drill.service`. Đây là phép thử trên bản mới nhất ở máy chủ. Nếu chỉ còn máy Windows, dùng Python cùng tài khoản đã đăng nhập, nhập mô-đun sync_windows trong thư mục NOVIX, lấy khóa trong bộ nhớ bằng `dpapi(SECRET.read_bytes(), False)`, kiểm tra tệp bằng `verify`, giải mã phần sau MAGIC bằng Fernet rồi truyền trực tiếp vào pg_restore trên PostgreSQL 16 trống, cô lập. Kiểm tra dữ liệu trước khi chuyển ứng dụng. Không chạy phục hồi đè production. Khi dữ liệu lớn, tăng giới hạn tmpfs 160 MiB và RAM 320 MiB của container thử trên máy phù hợp.

## Bật Telegram sau

Đăng nhập máy chủ bằng SSH, mở `nano /opt/novix/operations/telegram.json` rồi điền hai trường `bot_token` và `chat_id` của bot và nơi nhận đã chọn. Giữ quyền 0600. Không đưa token vào lệnh, Git, ảnh chụp hoặc chat. Tác vụ đọc lại tệp mỗi lần chạy. Khi chưa cấu hình, cảnh báo được ghi trong journal. Lỗi giống nhau chỉ nhắc lại sau một giờ, có thông báo phục hồi khi hết lỗi.

Cảnh báo khi đĩa còn dưới 15% hoặc 3 GiB, RAM khả dụng dưới 150 MiB, tải trung bình 5 phút vượt hai lần số CPU, lỗi dịch vụ, backup trễ 26 giờ, thử phục hồi trễ 8 ngày, đối soát trễ 30 phút hoặc Windows chưa đồng bộ trong 72 giờ. Monitor chạy trên máy chủ nên khi cả máy tắt hoặc mất mạng hoàn toàn, cần một dịch vụ giám sát độc lập để phát cảnh báo.

## Bảng quản trị nhóm 3

Trang `/quan-tri` yêu cầu quyền quản trị. Có thể mở trực tiếp `?tab=waitlist`, `?tab=community`, `?tab=activity` và `?tab=catalog`. Danh sách chờ dựa trên đăng ký nhận tin riêng biệt với tài khoản khách. Hủy nhận tin sẽ xóa đăng ký và lịch sử thông báo sản phẩm liên quan. Muốn nhận lại, khách phải tự đăng ký và xác nhận email.

Kỳ 7 hoặc 30 ngày bắt đầu lúc 00:00 theo giờ Việt Nam và bao gồm ngày hiện tại. Dùng nút **Làm mới** để xem số liệu mới nhất.

| Chỉ số | Nguồn và giới hạn |
|---|---|
| Lượt xem | Trình duyệt gửi nhóm trang khi trang công khai hiện ra. Bảng `daily_page_views` chỉ giữ ngày, nhóm trang, tổng lượt và thời điểm đầu tiên. Có lọc bot cơ bản, giới hạn tần suất riêng, bỏ qua DNT/GPC. Chỉ số có thể thiếu hoặc thừa, không dùng để tính phí. |
| Khách mới và hoạt động | Tài khoản khách tạo trong kỳ và tài khoản khách còn hiệu lực có lần cấp phiên gần nhất trong kỳ. Hoạt động và lượt xem chỉ đo từ phiên bản 0014. |
| Doanh thu | Cộng số tiền thực tế của các đơn tạo trong kỳ còn ở trạng thái COMPLETED. Loại trừ nạp ví và đơn đã hoàn. |
| Đề xuất và danh sách chờ | Tổng đề xuất đang chờ duyệt và địa chỉ đang xác nhận thành công tại thời điểm xem, độc lập với kỳ. |

Tác vụ monitor ghi `ops-status.json` qua docker exec vào volume log của backend, không cấp quyền Docker cho web. Báo cáo quá 6 phút được đánh dấu cũ. Kiểm tra timer và nhật ký monitor nếu thiếu dữ liệu. Mốc đối soát phản ánh lần chạy thành công gần nhất. `mail-status.json` chỉ ghi lần thử gửi cuối, nhà cung cấp và kết quả tiếp nhận. Nhật ký quản trị hiển thị các thao tác đã ghi trong `audit_logs`, không trả nội dung ghi chú hay giá trị cấu hình.

Khi triển khai lần đầu, thử khôi phục bản sao lưu trước khi nâng cấp Alembic lên `0014_console`. Cập nhật bản novix_ops.py của systemd riêng và kiểm tra monitor. Nếu cần quay lại bản web cũ, giữ nguyên cơ sở dữ liệu vì thay đổi này chỉ thêm bảng và cột cho phép null.
