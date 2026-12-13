# NOVIX — nâng cấp giao diện theo bản thảo

Đã triển khai trên web local tại `http://localhost:5173`, theo hình tham chiếu NOVIX người dùng cung cấp. Thương hiệu hiển thị là **NOVIX — SOFTWARE. SIMPLIFIED.**

## Thiết kế

Hướng thiết kế: marketplace phần mềm hiện đại, nền sáng thoáng và bản tối xanh navy. Điểm nhận diện là chữ N gấp khối, xanh điện và minh họa N trên bệ khối với các biểu tượng phần mềm xung quanh. DFII 14/15: impact 4, context 4, feasibility 4, performance 4, consistency risk 2.

- Font chính: Plus Jakarta Sans; mã/checksum giữ JetBrains Mono.
- Xanh thương hiệu `#006BFF`, xanh nhạt `#4DA6FF`, nền sáng `#F5F7FA`, navy tối `#080F23`.
- Hero hai cột trên desktop và xếp dọc trên mobile; CTA khám phá dẫn tới danh mục thật, CTA hướng dẫn mở trang tài liệu.
- Thẻ ứng dụng có icon vector, viền nhẹ, giá rõ và nền tương ứng chủ đề. Khoảng cách theo nhịp 8px; bo góc nút 9px, card 16px.
- Có nút chuyển sáng/tối, lưu lựa chọn vào localStorage và áp dụng trước khi React khởi tạo để hạn chế nháy nền. Màu browser chrome đồng bộ với theme.
- Hover nhẹ; hiệu ứng chuyển động được giảm khi người dùng chọn reduced motion.

Logo, favicon và hai hero sáng/tối là SVG trong `frontend/public/`; hiển thị sắc nét, không phụ thuộc vào ảnh chụp bản thảo. Component thương hiệu/hero/icon/theme ở `frontend/src/Novix.tsx`; bảng màu và lớp giao diện NOVIX ở `frontend/src/novix.css`.

Header, footer, tiêu đề tab, mô tả trang, quản trị và tiêu đề API đã đổi sang NOVIX. Các bề mặt trang sản phẩm, tài khoản, ví, quản trị, thiết bị và thông báo được nối vào token để hỗ trợ nền tối. Đã loại hero minh họa cũ và CSS không còn dùng của hero đó; các thẻ thống kê admin dùng class riêng.

## Kiểm chứng

- Build TypeScript/Vite đạt, **44/44 test frontend đạt** ở bản cuối.
- Kiểm **48 màn/trạng thái thật** của trang sản phẩm, đăng nhập, hướng dẫn, ví/affiliate và quản trị danh mục/coupon/MinIO/cấu hình, cả sáng và tối. Các màn tài khoản/quản trị được kiểm ở 320, 390 và 1440px; không ghi nhận tràn ngang hoặc lỗi JavaScript. Thẻ chính không còn nền trắng trong dark mode.
- Trang chủ đã kiểm sáng/tối tại 320/390/768/1440px; lượt chụp cuối kiểm thêm ảnh tải thành công, trạng thái theme, tìm kiếm/lọc dữ liệu và CTA tới danh mục.
- Kiểm lại Tab/Shift+Tab, Enter/Space cho hai gói/hai release ở 320/390/1440px bằng fixture UI: đúng lựa chọn/tổng thanh toán, focus rõ, không kích hoạt phát hành và reset file khi đổi release.
- Backend đã nạp lại: `/api/v1/health` HTTP 200, OpenAPI title là NOVIX. Frontend tiếp tục chạy.
- Tài khoản QA tạo trong lượt kiểm đã vô hiệu hóa, refresh session và credential tạm đã xóa. Không thực hiện thanh toán, phát hành sản phẩm hoặc upload mới trong đợt thiết kế.

## Ảnh xem trước

- [Desktop sáng](/D:/web-ban-phan-mem/.local/novix-review/novix-1440-light.png)
- [Desktop tối](/D:/web-ban-phan-mem/.local/novix-review/novix-1440-dark.png)
- [Mobile sáng](/D:/web-ban-phan-mem/.local/novix-review/novix-390-light.png)
- [Mobile tối](/D:/web-ban-phan-mem/.local/novix-review/novix-390-dark.png)
- [Quản trị MinIO tối](/D:/web-ban-phan-mem/.local/novix-review/admin-releases-390-dark.png)

Kết quả và script trong `.local/novix-review/`. Kiểm responsive là mô phỏng viewport Chrome; chưa kiểm Safari/thiết bị vật lý. Đã thay giao diện local, chưa triển khai production.
