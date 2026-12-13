# Chọn gói và release bằng bàn phím — 11/12/2026

Đã sửa mục 3 trong [báo cáo giao diện](UI-REVIEW-2026-12-11.md).

- Gói giá dùng `button type="button"` trong nhóm có tên “Chọn gói bản quyền”, với `aria-pressed` phản ánh gói đang chọn. Tab/Shift+Tab di chuyển; Enter/Space chọn gói và cập nhật nội dung/tổng thanh toán. Giữ logic xóa coupon khi đổi gói.
- Mỗi release có nút chọn riêng ở phần tiêu đề, có tên “Chọn phiên bản …”, trạng thái `aria-pressed` và `aria-controls` trỏ tới form upload. Nút phát hành là phần tử độc lập, không nằm trong nút chọn. Container card không còn giả làm control bằng `div onClick`.
- Focus dùng viền hiện hữu; kiểu trình bày gói/release và viền release đang chọn được giữ. Chuyển release tiếp tục reset file trong form upload theo release ID.

File thay đổi: `frontend/src/main.tsx`, `AdminPanel.tsx`, `style.css`, `account.css`.

## Kiểm chứng

- TypeScript/Vite build đạt; **44/44 kiểm thử frontend đạt**; diff check đạt.
- Chrome thật ở viewport **1440, 390 và 320px**, chạy component production với fixture gồm hai gói và hai release. Fixture API dùng riêng cho kiểm tương tác UI; không coi đây là nghiệm thu thanh toán hoặc upload backend lần nữa.
- Bắt đầu bằng Tab từ document, kiểm Tab/Shift+Tab tới từng nút; dùng cả Enter và Space để đổi lựa chọn, kiểm chỉ một lựa chọn đang pressed.
- Khi chọn gói B, phần thanh toán đổi sang gói B/99.000đ; khi chọn lại A, phần thanh toán trở lại A.
- Khi đổi release, `aria-pressed` thay đổi đúng và file đã chọn trong form upload được xóa. Cả trường hợp nút phát hành đang bật cũng được kiểm: chọn release không kích hoạt phát hành.
- Focus có outline, `:focus-visible` đúng và tâm nút không bị phần tử khác che. Không có button lồng button, tràn ngang, lỗi JS, lỗi HTTP trong fixture cuối hoặc request ghi nghiệp vụ.

[Ảnh focus chọn gói trên mobile](/D:/web-ban-phan-mem/.local/keyboard-fix/plans-390.png) · [Ảnh focus chọn release trên mobile](/D:/web-ban-phan-mem/.local/keyboard-fix/releases-390.png).

Script và kết quả: `.local/keyboard-fix/check.cjs`, `results.json`. Không tạo tài khoản QA, order, release hoặc object storage mới trong lượt này. Chưa kiểm bằng screen reader thực hay Safari.
