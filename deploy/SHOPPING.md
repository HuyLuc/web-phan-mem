# Trải nghiệm mua hàng NOVIX

## Khi chưa có sản phẩm

Không cần nhập dữ liệu mẫu. Mục **Quản trị → Ưu đãi & dùng thử** hiển thị hướng dẫn cho đến khi có ít nhất một phần mềm trả phí đã công khai, có bộ cài được phát hành và gói giá đang bật. Khách đăng nhập mở **Thư viện → Phần mềm yêu thích** để xem những sản phẩm đã lưu.

## Thiết lập chương trình

1. Mở `/quan-tri?tab=offers`. Chọn dùng thử, giảm giá theo giờ hoặc combo hai phần mềm khác nhau. Chọn gói và đặt tên hiển thị.
2. Nhập ngày bắt đầu và kết thúc theo giờ Việt Nam. Lưu bản nháp, kiểm tra tên, giá, thời hạn rồi bấm **Bật**. Chương trình áp dụng từ thời điểm bắt đầu đến ngay trước thời điểm kết thúc. Thời gian lấy theo máy chủ.
3. Có thể tắt bất cứ lúc nào. Để thay đổi nội dung, tắt chương trình cũ và tạo bản mới. Tắt chương trình không thu hồi các giấy phép đã cấp.

Dùng thử từ 1 đến 90 ngày, một lần cho mỗi tài khoản và phần mềm, một thiết bị. Thời hạn bắt đầu khi khách xác nhận. Hết thời gian nhận đăng ký không rút ngắn giấy phép đang dùng. Không tự gia hạn, trừ tiền hay cộng giá trị quy đổi cho bản thử. Khách mua gói chính thức bằng đơn mới.

Mỗi ưu đãi giảm từ 1 đến 99% trên từng gói, làm tròn xuống số tiền giảm đến đồng. Khách chọn ưu đãi hoặc dùng mã giảm giá riêng. Combo tạo hai đơn và hai bản quyền trong một giao dịch cơ sở dữ liệu. Hoàn tiền từng đơn theo số tiền thực trả. So sánh gói xuất hiện khi có từ hai gói đang bán.

## Thanh toán

- Mua mới bằng ví hoặc quét QR payOS cho toàn bộ số tiền phải trả. Gia hạn và nâng cấp tiếp tục dùng ví. Mỗi lần xác nhận có một mã yêu cầu. Gửi lại cùng yêu cầu trả về cùng kết quả.
- Trình duyệt chỉ hỏi trạng thái. Máy chủ kiểm tra chữ ký, truy vấn payOS và dùng chung quy trình đối soát khi thiếu webhook. Giao dịch QR mua hàng ghi có và ghi nợ qua sổ ví, không hưởng thưởng nạp tiền. Mã QR đang chờ có thể mở lại khi tải lại trang.
- Nếu đã xác minh tiền về nhưng mã hết hạn, ưu đãi mất hiệu lực, gói hoặc giá thay đổi, tiền được giữ trong ví và khách nhận thông báo. Nhiều giao dịch cho cùng mã hoặc khoản lệch chưa xác minh cần kiểm tra đối soát trước khi xử lý. Không chuyển tiền lần hai khi chưa rõ trạng thái.
- Bảng `shop_purchases` liên kết mã yêu cầu, báo giá, lệnh nạp và mã đơn. Trạng thái lưu gồm `pending`, `completed`, `credited`. API có thể trả về `expired` hoặc `preparing` trong khi chờ xác minh.

## Triển khai

Migration `0015_shopping` bổ sung bốn bảng trống. Trước khi nâng cấp, sao lưu mã hóa và thử khôi phục độc lập. Khi cần quay lại bản cũ, tạm dừng tạo QR và đối soát hết các khoản đang chờ trước khi chuyển ứng dụng. Giữ nguyên schema và dữ liệu. Chỉ thử downgrade trên bản sao cô lập vì thao tác đó xóa bốn bảng này.

Bộ kiểm thử tự động dùng payOS mô phỏng và email cục bộ. Trước khi mở bán, kiểm tra giao dịch thật được chủ cửa hàng cho phép, email, tải bộ cài và kích hoạt trên ứng dụng thật.
