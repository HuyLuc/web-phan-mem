# Cộng đồng NOVIX

- Trang /y-tuong nhận đề xuất không cần tài khoản. Khách cần vượt qua Turnstile trên production. Mọi đề xuất của khách đều chờ duyệt.
- Vào Quản trị → Cộng đồng, đọc toàn văn và kiểm tra dữ liệu riêng tư trước khi duyệt. Có thể ẩn lại. Mỗi tài khoản được một phiếu cho từng ý tưởng và có thể rút phiếu. Bảng sắp theo số phiếu, sau đó theo thời điểm gửi. Ba ý tưởng ban đầu là gợi ý của NOVIX.
- Trang /nhan-tin cho phép đăng ký độc lập. Người nhận phải xác nhận trong 24 giờ. Sau 15 phút có thể yêu cầu lại nếu chưa xác nhận. Yêu cầu chưa xác nhận quá 7 ngày được dọn khi có đăng ký tiếp theo. Không chia sẻ liên kết xác nhận hoặc hủy nhận tin.
- Khi sản phẩm đã công khai và có bộ cài, quản trị viên mở **Cộng đồng → Thông báo sản phẩm mới**, chọn sản phẩm và kiểm tra số người nhận. Với phần mềm trả phí cần có gói giá đang bật. Xác nhận riêng từng lượt tối đa 50 người. Địa chỉ đã gửi thành công được bỏ qua khi gửi lại cho cùng sản phẩm. Không tự gửi khi lưu sản phẩm.
- Có thể xem trước số người nhận bằng `python -m app.cli announce-product SLUG` trong container backend. Chỉ dùng `--send` nếu chủ ý gửi thư thật.
- Bài viết và giới thiệu ở `frontend/src/Editorial.tsx`. Khi chạy npm run build, prerender.mjs xuất HTML, thẻ mô tả, canonical, Open Graph, JSON-LD, robots.txt và sitemap.xml. Caddy phục vụ URL không đuôi qua quy tắc trong Caddyfile.novix. Kiểm tra /blog và từng bài khi tắt JavaScript.
- Migration 0013 chỉ thêm bảng. Đã kiểm thử trên PostgreSQL cô lập. Không downgrade trên hệ thống đang có người đăng ký vì thao tác đó xóa dữ liệu cộng đồng. Khi gặp sự cố, giữ schema và quay lại mã ứng dụng trước đó.
