# Hoàn thiện chức năng khách hàng NOVIX

Triển khai tuần tự các mục 1, 3, 4, 5, 6 đã chọn, giữ giao diện NOVIX và tương thích dữ liệu hiện có.

- [x] 1. Lấy lại mật khẩu: API yêu cầu/đặt lại, email có token băm lưu DB, hết hạn 30 phút, dùng một lần; form khách hàng; kiểm token sai/hết hạn/tái sử dụng, thu hồi phiên cũ.
- [x] 3. Hỗ trợ/FAQ: trang `/ho-tro`, yêu cầu gắn đơn hàng/bản quyền thuộc khách; hội thoại khách–admin, trạng thái xử lý; kiểm quyền truy cập và phản hồi.
- [x] 4. Bộ lọc: metadata hệ điều hành/nhu cầu trong quản trị; lọc và tìm kiếm phía API trước phân trang; giao diện lọc responsive; kiểm kết hợp bộ lọc và trang kết quả.
- [x] 5. Thông báo: hộp thư tài khoản, số chưa đọc/đánh dấu đã đọc; thông báo nạp tiền, mua/gia hạn/hoàn tiền, phản hồi hỗ trợ, nhắc hạn và phiên bản mới; kiểm quyền riêng tư và tránh trùng.
- [x] 6. Đánh giá: quyền đánh giá từ đơn mua đã hoàn tất, một đánh giá/sản phẩm/người; sửa đánh giá cần kiểm duyệt lại; admin duyệt/ẩn và tổng hợp công khai; kiểm mua hợp lệ, hoàn tiền và quyền quản trị.
- [x] Kiểm chứng cuối: migration nâng cấp DB cũ, toàn bộ backend/frontend tests và build, kiểm trình duyệt desktop/mobile sáng/tối. Cập nhật kết quả và hướng dẫn cấu hình email.

Email thật cần provider đã cấu hình. Kiểm thử dùng hộp thư memory và DB tạm; không gửi email tới khách hiện có. Trước migration local, sao lưu DB SQLite hiện tại. Không tự triển khai production.
