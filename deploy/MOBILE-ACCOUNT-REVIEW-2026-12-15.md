# Kiểm tra tài khoản/ví/nạp tiền trên mobile — 15/12/2026

## Phát hiện và sửa

- Nút đóng modal bị cuộn khuất khi xem thông tin QR: header modal sticky trên
  màn hình cảm ứng, nút đóng giữ trong viewport.
- Vùng chạm của đóng/sao chép/lưu QR chưa đủ rộng: tăng lên tối thiểu 44px.
- Bảng lịch sử phải kéo ngang để thấy số tiền: dưới 600px, mỗi giao dịch thành
  một hàng dạng thẻ, hiện loại/số tiền/thời gian/số dư/ghi chú cùng lúc. Header
  bảng vẫn có trong markup và được ẩn thị giác.
- Số dư lớn có thể đẩy ký hiệu tiền xuống dòng: font thích ứng riêng cho số tiền dài.

## Phương pháp và kết quả

Skill `webapp-testing`, Python Playwright, trình duyệt headless riêng. Không dùng
profile hoặc session của người dùng. Tải HTML/JS/CSS production để kiểm baseline;
sau sửa kiểm local rồi kiểm lại artifact production đã triển khai.

Tất cả request `/api/**` được route vào fixture, không passthrough. Các ảnh chứa
tài khoản, số dư lớn, giao dịch và QR **giả lập**; không phải dữ liệu tài khoản thật.
Không tạo lệnh nạp, xác thực thanh toán hoặc gửi email trên production.

| Đợt sau sửa | Tổ hợp viewport/theme | Trạng thái |
|---|---:|---:|
| Chrome, local: 320×568, 375×667, 390×844, 430×932, 844×390; sáng/tối | 10 | 100 |
| WebKit mô phỏng iPhone, local: 390×844, 844×390; sáng/tối | 4 | 40 |
| Chrome, production: 390×844, 844×390; sáng/tối | 4 | 40 |
| WebKit mô phỏng iPhone, production: 390×844, 844×390; sáng/tối | 4 | 40 |
| Android/Chrome, production: 360×800, 412×915, 915×412; sáng/tối | 6 | 60 |
| Tổng sau sửa | **28** | **280** |

Trạng thái: ví có giao dịch, từng tab tài khoản, form số tiền, QR pending, QR sau
khi cuộn, thành công, ví trống. Đã mở và xem trực tiếp các screenshot kết quả.

- Không tràn ngang trang ở cả 280 trạng thái.
- Nút đóng giữ trong viewport sau cuộn ở mọi tổ hợp.
- Không lỗi JavaScript và không API ngoài fixture.
- Chọn preset, tạo QR giả lập, polling sang PAID giả lập, đóng modal và khôi phục
  cuộn trang đều hoạt động.
- Frontend **48/48** kiểm thử hiện có đạt; TypeScript/Vite build đạt.

Người dùng xác nhận dùng Android/Chrome. Đợt cuối dùng user agent Android (Pixel 7),
viewport/touch và bản production mới để kiểm riêng nhóm này.

Ảnh/metrics: `.local/mobile-account-review/{before,after,webkit,production-chrome,production-webkit,android-chrome}/`.
Script: `.local/mobile-account-review/review.py`. Chưa kiểm trên điện thoại vật lý,
bàn phím ảo thật, VoiceOver/TalkBack hoặc ứng dụng ngân hàng.

## Triển khai

- Release `/opt/novix/releases/6aefa72-mobile-review-20261215`.
- Rollback frontend: `/opt/novix/releases/6aefa72-account-ui-20261215`.
- Artifact: `index-DzOxem86.css`, `index-Cs4gekqt.js`.
- Chỉ cập nhật frontend và đổi symlink current. ID container backend được đối
  chiếu giống trước khi đổi; không migration hoặc chỉnh cấu hình payOS.
- HTTPS/asset/SPA/API health và website cũ đã kiểm lại đạt.
- Các thay đổi được lưu trong đợt commit triển khai NOVIX; ảnh và dữ liệu QA local được Git bỏ qua.
