# 06. Thiết Kế Trang Quản Trị (Admin Panel)

Thiết kế tối ưu cho **Solo Founder** (vận hành một mình), tập trung giảm thao tác thủ công, xử lý nhanh sự cố thanh toán/bản quyền và đối soát cuối tháng gọn gàng.

---

## 1. Các phân hệ cốt lõi

### 1.1. Dashboard Tổng quan
* Chỉ số tài chính theo ngày/tháng: Tổng tiền nạp VietQR thực nhận, Tổng doanh thu bán/gia hạn phần mềm, Tổng tiền hoàn.
* Chỉ số hệ thống: Số đơn hàng mới, số License đang active, số Webhook `UNMATCHED` cần xử lý, số Báo cáo lỗi (`open`) mới gửi từ khách.

### 1.2. Quản lý Sản phẩm & Gói giá
* Tạo/Sửa sản phẩm, viết mô tả bằng Markdown, bật/tắt cờ **`is_free`** (miễn phí tải thẳng vs. trả phí/Freemium), chuyển trạng thái `draft` / `published`.
* Quản lý nhiều gói giá cho từng sản phẩm (gói Tháng, Năm, Vĩnh viễn, giới hạn số máy `max_devices`).

### 1.3. Quản lý Bản phát hành & Upload Tauri lên R2
* **Kỹ thuật Upload trực tiếp (Direct-to-R2):** Để không làm nghẽn VPS khi upload file `.exe`/`.dmg` hàng trăm MB, Admin Panel gọi FastAPI xin **Presigned PUT URL** rồi đẩy file thẳng từ trình duyệt lên Cloudflare R2.
* Kèm ô dán nội dung file chữ ký `.sig` (cho Tauri Auto-Updater), mã SHA-256 và soạn Changelog.
* Nút công tắc **"Phát hành (Publish)"**: Chỉ khi bật Publish, API Auto-Update mới trả về phiên bản mới cho máy khách.

### 1.4. Quản lý Ví & Đối soát Webhook VietQR
* Xem danh sách lệnh nạp (`deposit_orders`) với bộ lọc nhanh: `PAID`, `PAID_MISMATCH` (khách sửa tiền), `EXPIRED`.
* **Tab Đối soát Webhook (`webhook_logs`):**
  * Hiển thị nổi bật các giao dịch `UNMATCHED` (khách gõ sai nội dung chuyển khoản) và `REUSED_QR`.
  * Nút **"Gán cho khách & Cộng ví"** ngay trên dòng Webhook lỗi: chọn email khách, hệ thống tự động cộng đúng số tiền thực nhận vào ví, ghi `external_tx_ref` chống trùng và bắt buộc nhập `admin_note`.
* Chức năng **"Điều chỉnh số dư thủ công"** (tặng thưởng/khấu trừ) luôn yêu cầu nhập lý do (`admin_note`) và tự động lưu `performed_by`.

### 1.5. Quản lý Đơn hàng & Hoàn tiền Nguyên tử (Atomic Refund)
* Xem danh sách đơn hàng mua mới (`NEW`) và gia hạn (`RENEWAL`).
* **Hành động "Hoàn tiền đơn hàng" riêng biệt:** Thực hiện trọn gói trong 1 Database Transaction:
  1. Chọn phương thức hoàn: **Hoàn về Ví web** (tự động cộng lại số dư vào ví và ghi sổ cái `REFUND_TO_WALLET`) hoặc **Hoàn ra Tài khoản ngân hàng thực** (ghi nhận sổ sách, Admin tự chuyển khoản ngoài).
  2. Hệ thống **tự động thu hồi (`revoke`) License Key** gắn với đơn hàng (hoặc trừ lại thời hạn nếu là đơn gia hạn).
  3. Bắt buộc nhập `refund_reason` và tự động lưu `performed_by`.

### 1.6. Quản lý License & Thiết bị
* Tìm kiếm License theo mã Key, Email khách, hoặc Tên phần mềm.
* Các thao tác nhanh (đều ghi nhận `performed_by` và `admin_note`):
  * **Cấp Key thủ công** (dùng để tặng reviewer, đối tác, hoặc test).
  * **Gia hạn tay** (cộng thêm ngày sử dụng).
  * **Thu hồi Key (`Revoke`)** ngay lập tức.
  * Xem danh sách thiết bị (`license_activations`) và bấm gỡ máy cho khách nếu họ nhờ hỗ trợ.

### 1.7. Trung tâm Tra cứu Sự cố & Báo cáo Lỗi
* Ô tìm kiếm tổng hợp: nhập `trace_id` (`ERR-xxxxxx`), Email khách, `license_key` hoặc mã nạp `NAPxxxxxx` để xem toàn cảnh lịch sử của khách.
* Xem chi tiết báo cáo lỗi gửi lên từ Tauri App (`client_error_reports`): phiên bản app, hệ điều hành, mô tả của khách và khung đọc log đính kèm.
* Đổi trạng thái xử lý (`open` $ightarrow$ `investigating` $ightarrow$ `resolved`).

### 1.8. Xuất Báo cáo CSV Đối soát
* Nút **"Xuất CSV"** (streaming từ FastAPI) theo khoảng thời gian chọn (tháng/quý) cho 3 loại dữ liệu:
  1. Lịch sử nạp tiền VietQR thực nhận (`actual_amount_vnd`).
  2. Danh sách đơn hàng mua/gia hạn & hoàn tiền.
  3. Sổ cái biến động ví (`wallet_transactions`).

### 1.9. Cài đặt Hệ thống Động (`system_settings`)
* Giao diện chỉnh sửa trực tiếp các tham số vận hành mà không cần sửa code hay restart server:
  * Thông tin tài khoản nhận VietQR (Ngân hàng, Số tài khoản, Tên chủ tài khoản).
  * Ngưỡng nạp tối thiểu, thời gian hết hạn hiển thị QR.
  * Số ngày cho phép dùng Offline (`offline_grace_days`).
  * Bật/tắt chế độ bảo trì website, link kênh hỗ trợ (Zalo/Telegram/Email).
