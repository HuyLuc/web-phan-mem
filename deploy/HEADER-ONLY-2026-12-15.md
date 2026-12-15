# Điều hướng tập trung trên header — 15/12/2026

Người dùng yêu cầu đưa các mục lên header và bỏ sidebar trong trang tài khoản.

- Khi đăng nhập, header có Phần mềm, Thư viện, Đơn hàng, Ví & nạp tiền,
  Tiếp thị liên kết và Trợ giúp. Hiển thị mục hiện tại theo đường dẫn/tab.
- Menu tài khoản giữ danh tính, Quản trị (chỉ admin) và Đăng xuất, không lặp lại
  bốn lối vào cá nhân. Khách chưa đăng nhập có Phần mềm, Trợ giúp và Đăng nhập.
- Xóa markup/sidebar, nút tab và handler đổi tab cũ khỏi Account; giữ nội dung
  và tiêu đề theo query string. Vùng tài khoản dùng toàn chiều rộng 1200px.
- Trên màn hình ≤600px, nút điều hướng mở menu hai cột, có aria-expanded/controls,
  đóng bằng Escape/click ngoài. Trên tablet, menu ngang xuống hàng khi cần.
- Giữ nguyên API, phân quyền, ví, bản quyền và chuyển động N; bỏ CSS sidebar
  trong account-layout.css. Giữ typography và palette NOVIX sáng/tối.

Skill: frontend-design, webapp-testing, deployment-procedures.

## Kiểm tra

- TypeScript/Vite build thành công, 48/48 frontend tests đạt.
- Chrome QA: 320/412/1440px × guest/customer/admin × sáng/tối (18 tổ hợp);
  thêm admin sáng tại 1024/1280px (2 tổ hợp). Tất cả đạt.
- Kiểm đủ link cá nhân trên header, không có sidebar/tab cũ; vào đơn hàng/ví
  đúng nội dung và đánh dấu hiện tại. Menu tài khoản không lặp link cá nhân,
  Quản trị chỉ có với admin. Menu mobile/Escape/help đúng; không tràn ngang,
  pageerror hoặc API ngoài fixture. Đã xem screenshot 412px và 1280px.
- Mọi request API trong QA được mock; không tạo giao dịch, không gửi thư hoặc
  thao tác tài khoản thật. Kiểm màn hình cảm ứng giả lập, chưa thử thiết bị thật.
- Vite vẫn có cảnh báo JS chunk trên 500 kB như trước.
- Sau deploy, kiểm lại trên production 412/1440px × sáng/tối: cả 4 tổ hợp đạt.

## Production

Release `/opt/novix/releases/1cd70ee-header-only-20261215`.
Rollback về `/opt/novix/releases/111027b-header-navigation-20261215` bằng symlink
atomic. Giữ hash asset cũ, backend container không đổi, không sửa database.
Đã kiểm HTML tham chiếu asset mới, CSS/JS 200, health ok và website cũ 200.

Artifact: CSS `index-CVHn9nFD.css`; JS `index-DtXg4Ikk.js`.

## Bỏ liên kết quay lại ở đầu trang

Theo yêu cầu tiếp theo, bỏ 7 liên kết `back-link` ở tài khoản, thông báo,
hỗ trợ, chi tiết sản phẩm, tài liệu, các trang chính sách và khôi phục mật khẩu;
đồng thời bỏ nút “Trở về Storefront” của admin. Header tiếp tục phục vụ điều hướng.
Bỏ CSS back-link không còn dùng; không thay nút phân trang hoặc thao tác nghiệp vụ.

TypeScript/Vite build thành công, diff check sạch. Không thêm test riêng hoặc
chạy lại suite cho thay đổi xóa liên kết đơn giản này. Kiểm trực tiếp artifact
production bằng Chrome riêng, API fixture, trên 360/1440px: trang thông báo,
đơn hàng, tài liệu, điều khoản, bảo mật và hoàn tiền; header/tiêu đề hiển thị,
không có back-link/tràn ngang/pageerror. Không thao tác dữ liệu thật.

Release đang phục vụ: `/opt/novix/releases/1cd70ee-remove-back-links-20261215`.
Bản trước để rollback: `/opt/novix/releases/1cd70ee-header-only-20261215`.
CSS `index-ByVFI7N0.css`; JS `index-DhyLTvMP.js`. Kiểm HTTP assets/health/website
cũ đạt; backend container không đổi.
