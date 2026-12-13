# Chức năng khách hàng NOVIX

Kế hoạch: [customer-features-plan.md](../customer-features-plan.md).

## Cập nhật cơ sở dữ liệu

Sao lưu database trước khi cập nhật. Dừng backend, chạy từ `backend`, rồi khởi động lại:

```powershell
.\.venv\Scripts\python.exe -m alembic upgrade head
.\.venv\Scripts\python.exe -m alembic check
```

Các revision 0006–0010 thêm dữ liệu lấy lại mật khẩu, hỗ trợ, phân loại sản phẩm, thông báo và đánh giá. Không thay đổi số dư, đơn mua hay mã bản quyền có sẵn. Sản phẩm cũ chưa được tự gán hệ điều hành: quản trị viên cần khai báo đúng thông tin thực tế. Tìm kiếm được lập chỉ mục nội dung chuẩn hóa không dấu từ tên/mô tả cũ.

## Email lấy lại mật khẩu

Provider được chọn cho NOVIX là **Brevo**. Xem [hướng dẫn cấu hình Brevo](BREVO-SETUP.md).

- Các trang `/quen-mat-khau` và `/dat-lai-mat-khau` dùng chung chính sách mật khẩu của đăng ký (10–128 ký tự).
- Bật một provider thật trong `.env`: `resend`, `brevo` hoặc `smtp`, cấu hình `EMAIL_FROM` và thông tin provider tương ứng; địa chỉ gửi phải được provider chấp nhận. `FRONTEND_URL` là domain khách truy cập, dùng HTTPS trong production.
- `disabled` trả thông báo chức năng tạm thời chưa sẵn sàng, không giả vờ gửi thành công. `memory` chỉ dùng development/test và không gửi ra Internet.
- Link hết hạn sau 30 phút, dùng một lần, token chỉ lưu bản băm trong DB; có giới hạn yêu cầu theo IP, cooldown từng tài khoản và Turnstile khi đã cấu hình. Phản hồi không tiết lộ email có tồn tại hay không.
- Sau đặt lại, thu hồi cả refresh session và access token cũ. Tài khoản chỉ dùng Google tiếp tục lấy lại quyền truy cập qua Google. Không tự đăng nhập sau đặt lại.
- Luồng tham khảo [OWASP Forgot Password](https://cheatsheetseries.owasp.org/cheatsheets/Forgot_Password_Cheat_Sheet.html).

## Hỗ trợ và FAQ

Trang `/ho-tro` cho phép xem/tìm FAQ khi chưa đăng nhập. Khách đăng nhập có thể gửi yêu cầu, chọn đơn hàng/bản quyền của mình và trả lời hội thoại. Quản trị → **Yêu cầu hỗ trợ** để trả lời, lọc trạng thái và đánh dấu đã giải quyết. Khách trả lời lại sẽ mở lại yêu cầu. Có phân trang danh sách/hội thoại và giới hạn gửi để giảm spam. Chưa hỗ trợ tệp đính kèm.

## Bộ lọc phần mềm

Trong quản trị, chọn sản phẩm đã lưu, khai báo **Phân loại & hệ điều hành**. Danh mục công khai kết hợp hệ điều hành, nhu cầu, miễn phí/trả phí và tìm kiếm trước phân trang. Sản phẩm chưa khai báo hệ điều hành không được giả định hỗ trợ Windows/macOS/Linux.

## Thông báo

Tài khoản → **Thông báo** hoặc `/thong-bao`. Có số chưa đọc, lọc chưa đọc, đánh dấu một/tất cả và liên kết chi tiết. Các sự kiện mới từ nạp tiền, đối soát cộng ví, mua/gia hạn/nâng cấp, hoàn tiền, phản hồi hỗ trợ, duyệt đánh giá và phát hành phiên bản sẽ tạo thông báo trong cùng giao dịch dữ liệu. Không phát lại toàn bộ lịch sử cũ.

Nhắc hết hạn được đồng bộ khi mở hộp thông báo và từ tác vụ nhắc hạn sẵn có; ngưỡng dùng `renewal_remind_days`. Mã sự kiện duy nhất ngăn thông báo trùng. Lịch chạy tự động của CLI vẫn cần cấu hình theo [OPERATIONS.md](OPERATIONS.md). Không yêu cầu email phải gửi thành công để khách nhận được thông báo trong web.

## Đánh giá đã mua

Trang chi tiết phần mềm hiển thị đánh giá và điểm trung bình từ những đánh giá đã duyệt, của khách có ít nhất một đơn `COMPLETED` cho sản phẩm đó. Một khách có một đánh giá/sản phẩm; chỉnh sửa đưa về chờ duyệt. Nếu mọi đơn mua liên quan đều hoàn tiền, đánh giá được loại khỏi danh sách và điểm trung bình công khai. Khách có thể xóa đánh giá của mình.

Quản trị → **Đánh giá khách hàng** để duyệt/ẩn, ghi lý do (người viết xem được). Không duyệt theo mức sao. Email và mã bản quyền không được công khai trong phần đánh giá.

## Kiểm chứng ngày 13/12/2026

- Lượt chạy toàn bộ backend: **137 passed**. Sau điều chỉnh cuối về thu hồi phiên, schema và múi giờ, chạy lại toàn bộ **11 kiểm thử mới**, đều đạt; gồm cả hai test bổ sung sau lượt full-suite.
- Frontend: **44/44 test đạt**, TypeScript/Vite build đạt. Bộ nạp module của test được cập nhật để nhận cả `.ts`/`.tsx` và bỏ CSS trong môi trường JSDOM.
- Migration từ schema 0005 lên 0010, kiểm schema không còn diff và round-trip trên DB tạm đều đạt. Local SQLite đã được sao lưu trước khi nâng cấp; đối chiếu các cột cũ của users/wallets/products/orders/licenses/refresh_sessions với backup không ghi nhận thay đổi.
- Chrome thật trên DB QA riêng: tìm kiếm không dấu, kết hợp bộ lọc/phân trang; gửi hỗ trợ gắn đơn mua và nhận phản hồi admin; đọc một/tất cả thông báo; gửi đánh giá và duyệt; mở link email memory, đổi mật khẩu và xác minh token cũ bị từ chối.
- Kiểm 30 trạng thái trang mới ở viewport 1440/390/320px, sáng/tối; không tràn ngang hoặc lỗi JavaScript. Kiểm thêm touch-mobile, đổi hệ điều hành trong admin và hiển thị giờ Việt Nam. Chưa kiểm Safari hoặc điện thoại vật lý.
- Server QA đã dừng, tài khoản QA vô hiệu hóa và refresh/reset session đã xóa. Dữ liệu giả chỉ nằm trong `.local/customer-features/`; không tạo đơn mua hay phản hồi hỗ trợ trên database ứng dụng đang dùng.
- Web local đang chạy với backend mới. `EMAIL_PROVIDER` thực tế vẫn là `disabled`: chưa xác minh gửi thư qua provider thật và chưa triển khai production.
