# Bố cục tài khoản — 15/12/2026

Người dùng phản hồi phần đầu trang tài khoản quá dài, thứ bậc thông tin chưa rõ.
Thay bố cục theo chiều dọc bằng workspace có điều hướng bên trái trên desktop.

- Gom danh tính, vai trò, menu tài khoản, quản trị/đăng xuất vào sidebar 240px.
- Nội dung bên phải có tiêu đề và mô tả theo mục đang chọn; bỏ tiêu đề chung
  “Tài khoản của tôi” và các tiêu đề con lặp ở đơn hàng/bản quyền.
- Đơn hàng trống có biểu tượng, giải thích và nút khám phá phần mềm.
- Dưới 700px, chuyển về một cột, menu hai cột và giữ vùng chạm tối thiểu 44px.
- Giữ nguyên đăng nhập, phân quyền, API, ví/nạp, bản quyền, affiliate và hiệu ứng N.
  Tên/email dài được xuống dòng; giữ palette và typography NOVIX sáng/tối.

Skill: frontend-design, webapp-testing, deployment-procedures. Hướng thiết kế:
workspace tối giản, nội dung chính rõ trước; sử dụng font/tokens thương hiệu sẵn có.

## Kiểm tra

- TypeScript/Vite build thành công; 48/48 frontend tests đạt; diff check sạch.
- Chrome desktop: 1440×900, 1024×768, 768×1024; Android/Chrome giả lập:
  360×800, 412×915, 915×412; mỗi viewport sáng/tối = 12 tổ hợp, 120 trạng thái.
- Kiểm các tab, số dư lớn, giao dịch có/không dữ liệu, form nạp, QR pending,
  cuộn QR, đóng modal, thanh toán thành công bằng fixture. Không tràn ngang,
  không pageerror, không API ngoài fixture; nút đóng vẫn hiển thị sau cuộn.
- Đã xem screenshot đơn hàng trên desktop và mobile. Dữ liệu trong ảnh là giả lập.
- Sau triển khai, kiểm lại trực tiếp artifact production trên 1440×900, 390×844,
  844×390 sáng/tối: 6 tổ hợp, 60 trạng thái, tất cả đạt các kiểm tra tương tự.
- Chỉ API fixture trong QA, không tạo giao dịch thật hoặc gửi thư. Android được
  giả lập trong Chrome, chưa thay cho thử thiết bị vật lý.
- Build còn cảnh báo JS chunk trên 500 kB như trước.

## Production

Release `/opt/novix/releases/47faf05-account-layout-20261215`, symlink `current`
đổi atomic, giữ release trước `/opt/novix/releases/a1b31e7-hero-motion-20261215`
để rollback. Không restart backend hoặc thay database/cấu hình bí mật.
Kiểm HTML tham chiếu asset mới, CSS/JS 200, API health và website cũ 200,
container backend không đổi. Giữ asset cũ cho các phiên đang mở.

Artifact CSS: `index-Do7nqLh8.css`; JS: `index-DeCDCzkM.js`.
