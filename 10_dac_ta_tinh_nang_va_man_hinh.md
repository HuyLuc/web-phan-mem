# 10. Đặc Tả Chi Tiết Tính Năng & Màn Hình (Functional Spec)

Tài liệu danh sách đối chiếu đầy đủ các màn hình và hành vi chức năng để phục vụ việc tự thiết kế giao diện (UI/UX) và lập trình.

---

## Phần A: Quy tắc Miễn phí & Dùng thử (Free vs. Freemium)
* **Phần mềm Miễn phí (`is_free = true`):** Khách bấm **"Tải về miễn phí"** là tải file cài đặt trực tiếp ngay, **không bắt đăng nhập** và **không yêu cầu License Key**.
* **Phần mềm Trả phí (`is_free = false`):** Áp dụng mô hình **Freemium** — khách vẫn có thể tải bộ cài về dùng bản giới hạn tính năng; khi mua gói trả phí sẽ nhận License Key nhập vào app để mở khóa toàn bộ tính năng Pro.

---

## Phần B: Giao diện Khách hàng (Web Storefront & Customer Portal)

### 1. Thanh điều hướng (Header) & Chân trang (Footer)
* **Header:** Logo thương hiệu, menu (Sản phẩm, Tài liệu & Changelog, Hỗ trợ). Nếu chưa đăng nhập: nút Đăng nhập. Nếu đã đăng nhập: hiển thị **Số dư Ví hiện tại** (bấm vào đi tới trang Nạp tiền), link **Thư viện**, và Avatar menu.
* **Footer (Bắt buộc):** Liên kết tới **Điều khoản sử dụng**, **Chính sách bảo mật**, **Chính sách hoàn tiền**, kênh hỗ trợ (Zalo/Telegram/Email) và thông tin bản quyền.

### 2. Trang chủ (Storefront)
* Khu vực Hero giới thiệu ngắn gọn giá trị sản phẩm.
* Danh sách phần mềm dạng lưới thẻ (Card): Ảnh đại diện, tên, mô tả 1–2 dòng, nhãn phân loại (`Miễn phí` / `Trả phí`), hệ điều hành hỗ trợ (Windows/macOS), nút xem chi tiết.
* Bộ lọc nhanh theo loại (Tất cả / Miễn phí / Trả phí).

### 3. Trang chi tiết Sản phẩm (Product Detail)
* Video/GIF demo ngắn, mô tả tính năng chi tiết (Markdown), yêu cầu hệ thống.
* **Khu vực hành động:**
  * Nếu là app Miễn phí: Nút chọn hệ điều hành và tải thẳng + mã SHA-256.
  * Nếu là app Trả phí: Bảng chọn gói giá (Tháng / Năm / Vĩnh viễn — ghi rõ số máy tối đa) kèm nút **"Mua ngay"** và nút **"Tải bản cài đặt (Freemium)"**.
* Tab/Mục **Changelog** (lịch sử phiên bản) và **FAQ** (câu hỏi thường gặp, bao gồm hướng dẫn vượt SmartScreen).

### 4. Đăng nhập & Đăng ký (Auth)
* Nút **"Tiếp tục với Google"** đặt làm lựa chọn chính.
* Form đăng nhập/đăng ký bằng Email & Mật khẩu tích hợp widget **Cloudflare Turnstile**.
* Hỗ trợ tham số `return_url` để sau khi đăng nhập xong tự động đưa khách quay lại đúng trang sản phẩm/checkout trước đó.

### 5. Trang Thanh toán (Checkout — Ưu tiên Di động)
* Hiển thị tóm tắt: Tên phần mềm, Gói đã chọn, Thời hạn, Số máy tối đa, Giá tiền.
* Hiển thị **Số dư Ví hiện tại**:
  * **Trường hợp Đủ tiền:** Nút **"Xác nhận thanh toán bằng Ví"** (kèm dòng nhắc ngắn gọn đồng ý với Chính sách hoàn tiền). Thanh toán xong chuyển ngay tới Thư viện và hiện License Key.
  * **Trường hợp Thiếu tiền:** Tính chính xác số tiền còn thiếu $ightarrow$ Nút **"Nạp bù [số tiền thiếu] qua VietQR"**. Lưu lại `pending_checkout_id` để sau khi nạp tiền thành công, hệ thống **tự động đưa khách quay lại đúng màn hình Checkout này** bấm xác nhận thanh toán.

### 6. Trang Ví & Nạp tiền Dynamic VietQR (Ưu tiên Di động)
* Hiển thị số dư hiện tại nổi bật.
* Chọn nhanh các mốc nạp phổ biến (50k, 100k, 200k, 500k) hoặc nhập số tiền tùy ý (kiểm tra mức tối thiểu từ cấu hình động).
* **Màn hình mã QR (Mobile-First):**
  * Ảnh Dynamic VietQR rõ nét, đồng hồ đếm ngược thời gian hiển thị QR.
  * **Nút "Lưu ảnh mã QR"** (quan trọng cho khách mở web ngay trên điện thoại).
  * Khung thông tin chuyển khoản kèm nút **Copy nhanh** từng dòng: Số tài khoản, Số tiền, Nội dung (`NAPxxxxxx`).
  * Tự động cập nhật trạng thái (Polling/WebSocket):
    * Thành công khớp tiền $ightarrow$ Hiện thông báo thành công (và tự chuyển về Checkout nếu đang nạp bù).
    * Thành công nhưng khách sửa tiền $ightarrow$ Thông báo rõ số tiền thực nhận đã được cộng vào ví.
  * **Hỗ trợ sự cố nạp tiền:** Link/nút **"Đã chuyển nhưng sau 2 phút chưa thấy tiền? Gửi mã giao dịch cho hỗ trợ"** mở form gửi mã tham chiếu / ảnh biên lai.
* **Lịch sử Sổ cái:** Bảng/Danh sách chi tiết mọi lần Nạp tiền, Mua hàng, Gia hạn, Hoàn tiền kèm số dư trước/sau.

### 7. Thư viện & Quản lý License (Customer Portal)
* Danh sách phần mềm đã mua:
  * Nút **Tải bản cài đặt mới nhất** (chọn Windows/macOS, lấy Presigned URL).
  * Ô hiển thị **License Key** (mặc định che 1 phần, có nút Ẩn/Hiện và nút Copy nhanh).
  * Trạng thái gói (`Đang hoạt động` / `Sắp hết hạn` / `Đã hết hạn` / `Đã thu hồi`) và Ngày hết hạn.
  * **Nút "Gia hạn"**: Cho phép chọn gói thời hạn để cộng dồn trực tiếp vào License Key hiện tại (trừ qua Ví).
  * **Quản lý Thiết bị:** Hiển thị số máy đang dùng (ví dụ `1/2 máy`), danh sách tên máy + lần online cuối, kèm nút **"Gỡ kích hoạt"** cho từng máy.
* Tab **Lịch sử Đơn hàng**: Xem danh sách đơn đã mua, đơn gia hạn và trạng thái hoàn tiền (nếu có).

### 8. Các trang Pháp lý & Tài liệu
* Trang **Điều khoản sử dụng**, **Chính sách bảo mật**, **Chính sách hoàn tiền** (quy định rõ điều kiện hoàn tiền sản phẩm số và số dư ví).
* Trang **Tài liệu hướng dẫn (Docs)**: Hướng dẫn cài đặt, xử lý Windows SmartScreen, cách kích hoạt & chuyển máy.

---

## Phần C: Giao diện Quản trị (Admin Panel)
Bao gồm 9 màn hình tương ứng với tài liệu `06_admin_panel.md`:
1. Dashboard tổng quan.
2. Quản lý Sản phẩm & Gói giá.
3. Quản lý Bản phát hành & Upload Tauri lên R2.
4. Quản lý Ví & Tab Đối soát Webhook VietQR.
5. Quản lý Đơn hàng & Hoàn tiền nguyên tử.
6. Quản lý License & Thiết bị.
7. Tra cứu sự cố & Báo cáo lỗi (`client_error_reports`).
8. Xuất báo cáo CSV đối soát.
9. Cài đặt Hệ thống động (`system_settings`).

---

## Phần D: Các điểm chạm giao diện trên Desktop App (Tauri)
1. **Màn hình Kích hoạt Bản quyền:** Ô nhập License Key, nút Kích hoạt, hiển thị gói hiện tại và ngày hết hạn.
2. **Nút "Gỡ kích hoạt máy này" (trong phần Cài đặt tài khoản của App):** Hiển thị xác nhận; kiểm tra kết nối Internet $ightarrow$ gọi API gỡ HWID trên server $ightarrow$ nhận `200 OK` mới xóa chứng chỉ local.
3. **Màn hình Hết hạn xác thực Offline:** Khi quá số ngày dùng offline cho phép, hiển thị rõ ràng thông điệp *"Cần kết nối Internet để xác thực định kỳ bản quyền"* kèm nút **"Thử kết nối lại"** (không báo sai key).
4. **Hộp thoại Cập nhật Tự động:** Thông báo có phiên bản mới kèm Changelog, thanh tiến trình tải và nút Khởi động lại để áp dụng.
5. **Nút "Gửi báo cáo lỗi (1-Click)":** Cho phép khách nhập mô tả ngắn và tự động gửi kèm thông tin máy + 200 dòng log gần nhất, trả về mã `ERR-xxxxxx`.
