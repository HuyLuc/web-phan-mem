# Thu gọn điều hướng header — 15/12/2026

Theo phản hồi trùng lặp giữa header và sidebar tài khoản:

- Header giữ logo, Phần mềm, Trợ giúp, thông báo (khi đăng nhập), sáng/tối và tài khoản.
- Bỏ lối tắt Thư viện, Đơn hàng và Ví khỏi phần header luôn hiển thị.
- Menu tài khoản có Ví & nạp tiền, Bản quyền của tôi, Đơn hàng và Tiếp thị liên kết.
  Quản trị chỉ hiển thị với admin; khách chưa đăng nhập có nút Đăng nhập.
- Sidebar trang tài khoản tiếp tục làm điều hướng chính giữa các mục cá nhân.
- Bỏ state/listener theo dõi tab ở header và CSS dành riêng cho nút ví/menu 4 cột cũ.
  Mobile có hai mục Phần mềm/Trợ giúp, liên kết menu tài khoản cao tối thiểu 44px.

Skill: frontend-design, webapp-testing, deployment-procedures.
Giữ palette/font NOVIX; phân biệt điều hướng cửa hàng và điều hướng cá nhân.

Build TypeScript/Vite thành công; 48 frontend tests đạt. Cảnh báo JS chunk trên
500 kB vẫn còn như trước. QA dùng Playwright Chrome riêng và fixture cho mọi
request API; không thao tác tài khoản thật, tạo giao dịch hoặc gửi email.
Kiểm 18 tổ hợp local: 320/412/1440px × khách/customer/admin × sáng/tối.
Xác minh menu cá nhân đủ liên kết, chỉ admin thấy quản trị, vào đơn hàng/ví đúng
tab, đóng bằng Escape, menu trợ giúp và account panel không vượt viewport,
không tràn ngang/pageerror/request API ngoài fixture. Đã xem screenshot desktop/mobile.
Sau deploy, kiểm lại 4 tổ hợp production: 412/1440px × sáng/tối, tất cả đạt.
Đây là Chrome giả lập màn hình cảm ứng, chưa thử trên điện thoại vật lý.

Triển khai frontend tại `/opt/novix/releases/111027b-header-navigation-20261215`,
giữ release trước `/opt/novix/releases/47faf05-account-layout-20261215` để rollback.
Chuyển symlink atomic, giữ asset cũ và không restart backend/thay database.
Artifact: CSS `index-CX_b5qwv.css`, JS `index-DxJTLdTk.js`.
HTTP kiểm HTML tham chiếu artifact mới, assets 200, API health ok, website cũ 200,
container backend không đổi.
