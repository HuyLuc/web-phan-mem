# Khôi phục chuyển động cụm N — 15/12/2026

Theo yêu cầu người dùng, khôi phục hiệu ứng trên cụm minh họa N lớn ở hero,
giữ nguyên các hiệu ứng cuộn hiện có và logo nhỏ ở thanh điều hướng.

- Cụm hình nổi lên xuống 10px theo chu kỳ 7 giây, áp dụng cả giao diện sáng/tối.
- Trên thiết bị có chuột chính xác, cụm hình dịch nhẹ theo chuột trong hero,
  tối đa ±8px ngang và ±5px dọc. Reset khi chuột rời vùng hoặc thay đổi thiết bị.
- Không điều khiển hình N theo vị trí cuộn. Android vẫn có chuyển động nổi;
  thao tác chạm không điều khiển parallax và không cản cuộn.
- Dừng chuyển động khi hero ra khỏi màn hình hoặc tab ẩn. Tôn trọng thay đổi
  `prefers-reduced-motion` ngay trong phiên. Hủy observer/listener/frame khi unmount.

Kiểm tra: TypeScript và Vite build thành công; 48/48 frontend tests đạt.
Playwright Chrome riêng kiểm 8 tổ hợp desktop 1440×900 / Android giả lập 412×915,
sáng/tối, giảm chuyển động bật/tắt: chuyển động thực thay đổi theo thời gian,
pointer offset/reset, dừng ngoài viewport, đổi preference ngay trong phiên,
không tràn ngang và không có pageerror. Đây là kiểm giả lập, chưa thử máy Android thật.
Đã lặp lại cả 8 tổ hợp trực tiếp trên production sau triển khai: tất cả đạt.
Build còn cảnh báo chunk JavaScript trên 500 kB như trước.

Triển khai frontend tại `/opt/novix/releases/a1b31e7-hero-motion-20261215`, chuyển
symlink `current` theo atomic replace. Bản trước để rollback:
`/opt/novix/releases/6aefa72-mobile-review-20261215`.
Giữ lại asset hash cũ; không restart backend hoặc sửa database/cấu hình bí mật.
Build có site key Turnstile production công khai. Kiểm HTTP xác nhận HTML trỏ
asset mới, asset trả 200, backend health ok và website cũ trả 200.

Artifact: CSS `index-Dr_zwrLL.css`, JS `index-Ce9gk8u7.js`.
Lần đối chiếu toàn bộ HTML ban đầu không khớp và đã tự rollback; xác minh lại
bằng danh sách asset thực sự được HTML public tham chiếu rồi bật release mới.
Không dùng kết quả so sánh toàn bộ chuỗi HTML làm tiêu chí nghiệm thu.
