# Cải thiện giao diện tài khoản, ví và nạp tiền

Người dùng chọn phạm vi tài khoản/ví/nạp tiền. Đã triển khai frontend tại
https://thieuhuyluc.cv/tai-khoan.

## Thiết kế

Hướng NOVIX dashboard: thẻ số dư xanh làm điểm nhận diện, nền trung tính, phần
thông tin và thao tác có thứ bậc rõ. Font Plus Jakarta Sans và các token màu hiện
có; nhịp khoảng cách 8/12/20/24/32px. DFII 15: impact 4, fit 5, feasibility 5,
performance 5, consistency risk 4.

- Bỏ khung ngoài lồng khung; tiêu đề, avatar/tài khoản và điều hướng thành các vùng riêng.
- Thẻ số dư xanh, chữ số lớn, CTA nạp tiền trắng; lịch sử có tiêu đề và empty state riêng.
- Tab mobile ngắn hơn, hai cột, icon cạnh nhãn; email dài có thể xuống dòng.
- Chọn nhanh số tiền và nhập tùy ý trong form gọn; trên điện thoại preset thành 2×2.
- Cửa sổ QR hai cột trên desktop, một cột có cuộn giới hạn trên điện thoại.
  Giữ nền QR trắng ở cả sáng/tối, thông tin copy, timer, link payOS và hỗ trợ rõ ràng.
- Focus trap hiện có, khóa cuộn nền khi mở modal, nhãn cho input/nút, timer không
  đọc liên tục bằng screen reader; giảm chuyển động theo thiết lập hệ thống.
- Ghi chú giao dịch dùng tiếng Việt thay mã nội bộ.

## Triển khai và kiểm chứng

- Frontend 48/48 kiểm thử hiện có đạt. TypeScript/Vite production build đạt.
- CSS mới khoảng 2,2 kB gzip thêm so với trước; không thêm thư viện frontend.
- Release `/opt/novix/releases/6aefa72-account-ui-20261215`.
- Release trước `/opt/novix/releases/6aefa72-payos-20261215` được giữ để rollback.
- Đổi symlink current sau kiểm HTML/CSS/JS; kiểm HTTPS, asset, SPA, API health,
  refresh chưa đăng nhập và website cũ đạt. ID container backend giống trước khi đổi.
- Artifact hiện tại: `index-BhmYZwWL.css`, `index-DiXQDdio.js`.
- Đợt triển khai đầu chưa kiểm bằng trình duyệt do browser/native host không khả dụng.
  Đợt tiếp theo đã dùng skill webapp-testing với trình duyệt headless riêng để
  kiểm và sửa mobile. Xem `MOBILE-ACCOUNT-REVIEW-2026-12-15.md`; chưa kiểm thiết bị vật lý.
- Không chạy giao dịch thanh toán hoặc gửi email để kiểm thử giao diện.
- Các thay đổi được lưu trong đợt commit triển khai NOVIX; cấu hình bí mật và dữ liệu local được Git bỏ qua.
