# Kiểm tra giao diện mobile NOVIX — 13/12/2026

Mốc ban đầu: `039ab58`. Đã chỉnh trong workspace, chưa commit/push tại thời điểm ghi nhận.

## Phạm vi

- Chromium/Chrome với viewport cảm ứng: 320×740, 390×844, 430×932 và ngang 844×390; giao diện tối kiểm thêm ở 390×844.
- 50 trường hợp gồm trạng thái khách/chưa đăng nhập và khách hàng đã đăng nhập: trang chủ, đăng nhập, quên mật khẩu, tài liệu, chi tiết sản phẩm, ví, bản quyền, đơn hàng, thông báo và hỗ trợ.
- Kiểm tra thêm popup VietQR ở 320×568 và ngang 844×390; mở/đóng bằng Escape, không tạo đơn nạp.
- Kiểm tra quản trị chỉ đọc ở 390×844: danh mục sản phẩm, yêu cầu hỗ trợ, đánh giá khách hàng. Không sửa sản phẩm/cấu hình hoặc thao tác thanh toán.
- Đây là mô phỏng viewport/touch bằng trình duyệt desktop, chưa kiểm trên iPhone/Safari/Android thật hoặc bàn phím hệ điều hành.

## Kết quả và các chỉnh sửa

1. **Không phát hiện tràn ngang hoặc lỗi JavaScript** trong 50 trường hợp. Menu tài khoản và trợ giúp nằm trong khung nhìn ở các kích thước đã thử.
2. **Ô nhập còn nhỏ 12–13px.** Đã tăng lên 16px và cao tối thiểu 44px trên màn hình nhỏ/cảm ứng, gồm tìm kiếm, bộ lọc, đăng nhập, khôi phục mật khẩu, hỗ trợ và mã ưu đãi. Ô mã ưu đãi có style inline ghi đè nên đã chuyển cỡ chữ sang CSS; kiểm lại riêng cả 4 viewport đều 16px, không tràn.
3. **Tab tài khoản bị khuất do phải vuốt ngang.** Trên màn hình ≤600px đã chuyển thành lưới 2 cột, hiển thị đủ 4 chức năng, cao ít nhất 44px. Rút gọn nhãn và giảm padding thẻ/khung ví để tăng không gian ở 320px.
4. **Tab nội dung và mục đang chọn trên header chưa đồng bộ.** Khi đổi tab tài khoản, cập nhật query `tab` bằng replaceState và thông báo cho header; kiểm tra lần lượt bản quyền → đơn hàng → ví, mục được chọn hiển thị đúng và tải lại giữ đúng tab.
5. **Vùng chạm icon header.** Các nút ví, chuông, giao diện và avatar trên mobile đạt ít nhất 44×44px.
6. **Hỗ trợ nhập tài khoản.** Thêm autocomplete cho tên/email/mật khẩu hiện tại hoặc mật khẩu mới, cùng giới hạn độ dài phù hợp backend.

## Xác minh

- `npm test`: 48/48 kiểm thử đạt.
- `npm run build`: TypeScript/Vite build thành công. Vite vẫn cảnh báo chunk chính trên 500 kB; chưa thay đổi cách chia bundle trong lượt này.
- Kiểm tra browser sau chỉnh: menu không bị cắt, không tràn trang; tab tài khoản đủ mục và đồng bộ header; popup VietQR vừa khung; form đăng ký có autocomplete phù hợp.
- Dữ liệu kiểm tra, ảnh và JSON lưu ở `.local/mobile-review/` bị Git bỏ qua. Snapshot JSON tổng hợp được ghi trước chỉnh cuối cho ô mã ưu đãi; đã có kiểm tra riêng sau chỉnh xác nhận font 16px.
- Không tạo giao dịch, yêu cầu hỗ trợ, đánh giá hoặc đơn mua thật trong lượt kiểm tra.

## Cần kiểm thêm khi có thiết bị thật

- Bàn phím và autofill trên Safari/iOS, thay đổi thanh địa chỉ khi cuộn.
- Safe area trên thiết bị có tai thỏ và thao tác vuốt trong popup.
- Danh sách dài với dữ liệu production và thiết bị cấu hình thấp.
