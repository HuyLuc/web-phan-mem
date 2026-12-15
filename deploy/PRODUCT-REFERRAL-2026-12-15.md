# Chia sẻ phần mềm và nhập mã giới thiệu — 15/12/2026

## Hành vi

- Nút “Chia sẻ phần mềm” nằm trong phần đầu trang chi tiết của mỗi sản phẩm.
  Người đã đăng nhập nhận link `/san-pham/<slug>?ref=<mã của mình>`, lấy mã từ
  API affiliate có xác thực. Không dùng mã người khác từ link đang mở.
- Người chưa đăng nhập sao chép link sản phẩm thông thường, có hướng dẫn đăng
  nhập/đăng ký để chia sẻ kèm mã của mình. Không tự mở ứng dụng bên ngoài.
- Khi clipboard bị từ chối, vẫn hiển thị URL để người dùng tự chọn/sao chép.
  Chương trình affiliate tạm dừng hoặc API lỗi được báo rõ, không báo sao chép thành công.
- Form đăng ký có “Mã giới thiệu (không bắt buộc)”, điền từ query/localStorage,
  cho sửa hoặc xóa. Payload lấy mã đang hiển thị, không đọc lại mã cũ khi submit.
  Xóa mã lưu trình duyệt sau khi đăng ký thành công; lỗi không xóa bản nháp.
- Backend chuẩn hóa khoảng trắng/chữ hoa, chỉ nhận mã của tài khoản đang hoạt
  động. Mã không tồn tại, bị khóa hoặc tự giới thiệu trả 400 trước tạo user/ví.
  Mã trống vẫn cho đăng ký bình thường. Không nhận vai trò quản trị từ form.
- Giữ cơ chế affiliate hiện tại: gắn người giới thiệu lúc đăng ký email, không
  đổi người giới thiệu cho tài khoản cũ hoặc theo từng đơn hàng. Ô Coupon ở sản
  phẩm giữ riêng; không coi mã giới thiệu là mã giảm giá. Google OAuth chưa bật
  trên production và thay đổi này không thêm luồng referral cho Google.

## Kiểm tra

Skill: frontend-design, auth-implementation-patterns, webapp-testing,
deployment-procedures. Giữ typography/palette NOVIX và vùng bấm ít nhất 44px.

- 3 test mới kiểm attribution lưu trong DB, mã sai/bị khóa không tạo tài khoản,
  sửa/xóa mã để thử lại, mã trống, tự giới thiệu và vai trò customer.
- Chạy cùng suite affiliate/nạp khuyến mại: 7 test đạt.
- Frontend TypeScript/Vite build thành công; 48 frontend tests đạt.
- Toàn bộ backend suite sau sửa: 177 test đạt (214,90 giây); chỉ còn cảnh báo
  deprecation Starlette/httpx đã có, không có lỗi test.
- Chrome giả lập 360/1440px × sáng/tối: chia sẻ bằng tài khoản/khách, dùng mã
  của chính người chia sẻ, clipboard từ chối, affiliate tạm dừng, mã từ link được
  điền vào form, sửa mã, lỗi đăng ký, retry thành công và xóa mã lưu cũ. Đã xem
  screenshot mobile. Mọi request API trong QA dùng fixture, không gửi thư,
  đăng ký hoặc tạo giao dịch thật trên production.
- Vite vẫn có cảnh báo JS chunk trên 500 kB. Production hiện chưa có sản phẩm
  công khai; kiểm trang sản phẩm bằng fixture, không tạo sản phẩm giả trong DB thật.

## Triển khai

Release đã bật `/opt/novix/releases/e70a3b1-product-referral-20261215`.
Backend mới `novix-backend:e70a3b1-referral1` dùng image hiện hành làm base và
chỉ thay `app/auth.py`, không cài dependency mới hoặc đổi schema.
Helper tạo backup database và environment quyền 0600, chỉ đổi NOVIX_RELEASE,
chạy lại backend NOVIX với Compose, chuyển frontend atomic khi backend ready.
Có rollback environment/backend/frontend về release trước nếu kiểm HTTP thất bại.
Không thay website cũ hoặc bucket MinIO.
Backend mới healthy; assets/HTML, API health và website cũ đều qua kiểm tra HTTP.
Lặp lại kiểm UI bằng artifact production trên 360/1440px sáng/tối: cả 4 tổ hợp
đạt, không pageerror hoặc request API ngoài fixture.
Bản trước để rollback: `/opt/novix/releases/1cd70ee-remove-back-links-20261215`.

Artifact: CSS `index-DSQiq6gg.css`; JS `index-BNre_qrv.js`.
