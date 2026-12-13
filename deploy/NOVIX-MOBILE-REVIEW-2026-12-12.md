# Kiểm tra NOVIX trên mobile — 12/12/2026

Cập nhật: **các lỗi tràn/cắt nội dung ở mục 1–3 đã được sửa**, kiểm 32 trạng thái sáng/tối trên tám chiều rộng đều đạt. Xem [báo cáo sửa tràn mobile](NOVIX-OVERFLOW-FIX-2026-12-12.md). Nội dung dưới giữ lại làm lịch sử kiểm tra.

Đã kiểm lại web đang chạy bằng Chrome với `isMobile` và `hasTouch`, gồm 320×740, 360×800, 390×844, 430×932 và màn ngang 844×390, ở cả chế độ sáng/tối.

Tổng 94 màn/trạng thái: 50 trường hợp công khai (trang chủ, sản phẩm, đăng nhập, đăng ký, tài liệu), 44 trường hợp ví, affiliate, modal nạp tiền và tám tab quản trị ở 390px/màn ngang. Không sửa mã ứng dụng trong lượt kiểm tra.

## Các vấn đề cần ưu tiên

1. **Bảng coupon bị cắt cột trên mobile, mất thao tác bằng chạm.** [account.css:147](/D:/web-ban-phan-mem/frontend/src/account.css:147) đặt `.tx-table-wrap { overflow: hidden; }`. Tại 390px, bảng có dữ liệu chỉ thấy Mã code/Ưu đãi/Áp dụng/Lượt dùng; Hạn dùng/Trạng thái/Hành động nằm ngoài phần hiển thị. Các nút Khóa/Xóa vẫn trong DOM nhưng bị cắt khỏi màn hình. Cần vùng cuộn ngang thực sự hoặc chuyển hàng bảng thành card cho mobile.

   [Ảnh coupon 390px](/D:/web-ban-phan-mem/.local/novix-mobile-review/admin-3-390-light.png)

2. **Coupon ở màn ngang 844px làm layout rộng thành 976px.** [AdminPanel.tsx:602](/D:/web-ban-phan-mem/frontend/src/AdminPanel.tsx:602) giữ grid `360px 1fr`, trong khi [style.css:800](/D:/web-ban-phan-mem/frontend/src/style.css:800) chỉ xếp một cột khi ≤768px. Với dữ liệu bảng hiện tại, nội dung tràn ra bên phải và Chrome mobile mở rộng layout viewport. Nên tăng breakpoint cho dạng grid này và giới hạn chiều rộng bảng/cột bằng `min-width: 0` cùng vùng cuộn phù hợp.

   [Ảnh coupon màn ngang](/D:/web-ban-phan-mem/.local/novix-mobile-review/admin-3-844-light.png)

3. **Trang sản phẩm ở 320px tràn ngang khoảng 7px.** Browser đo document 327px trên viewport cấu hình 320px; cột `.detail-main`, `.detail-sidebar` và card có cạnh phải x≈327,36. [style.css:775](/D:/web-ban-phan-mem/frontend/src/style.css:775) dùng grid một cột `1fr`, vẫn bị min-content của nội dung kéo rộng. Cần xử lý khả năng co của grid/cột và các hàng input, đặc biệt khu vực coupon tại [main.tsx:343](/D:/web-ban-phan-mem/frontend/src/main.tsx:343). Không tái hiện tràn ngang này ở 360/390/430px trong các trang công khai đã kiểm.

   [Ảnh sản phẩm 320px](/D:/web-ban-phan-mem/.local/novix-mobile-review/product-320-light.png)

## Điểm nên tinh chỉnh cho thao tác chạm

4. **Chữ phụ nhỏ.** [novix.css:183](/D:/web-ban-phan-mem/frontend/src/novix.css:183), [novix.css:187](/D:/web-ban-phan-mem/frontend/src/novix.css:187): eyebrow và chú thích hero 8px, nhãn lợi ích 9px; menu 11px. Nên tăng chữ nội dung phụ lên khoảng 11–12px và menu 13–14px, cân đối lại bố cục thay vì thu chữ.

5. **Một số vùng bấm nhỏ.** Đo thực tế ở 390px: đổi theme 32×32px, link menu cao 29px, nút đăng nhập cao 35px, tab lọc/tài khoản cao 37px, link footer cao 17px, nút đóng modal khoảng 29×28px. Tab quản trị cao 32px; các nút Khóa/Xóa coupon chỉ khoảng 23px. Đề xuất vùng chạm khoảng 44px cho các thao tác chính. Đây là khuyến nghị về sự thuận tiện, không phải kết luận vi phạm tiêu chuẩn dựa riêng vào kích thước.

6. **Ô nhập tài khoản 13px và chưa khai báo autocomplete.** [account.css:57](/D:/web-ban-phan-mem/frontend/src/account.css:57), [Account.tsx:803](/D:/web-ban-phan-mem/frontend/src/Account.tsx:803): có label đúng, nhưng nên nâng chữ nhập trên mobile và khai báo `email`, `current-password`/`new-password` để hỗ trợ bàn phím/trình quản lý mật khẩu. Chưa kiểm hành vi bàn phím iOS thực.

Tùy chọn tinh chỉnh: ở 390px, hero cao khoảng 744px, đầu danh mục nằm ở y≈984px. Nếu muốn người dùng thấy phần mềm sớm hơn, có thể giảm khoảng trống/chiều cao minh họa trên mobile. Nút Khám phá vẫn hoạt động và đưa người dùng tới danh mục.

## Các phần đã đạt trong lượt này

- Logo/menu nằm trọn header; trang chủ không tràn ngang tại các kích thước đã kiểm.
- Chạm đổi sáng/tối hoạt động; ảnh/vector hiển thị phù hợp cả hai nền.
- Chạm Khám phá, nhập tìm kiếm, trạng thái không có kết quả và lọc Bản quyền thương mại hoạt động. Script kiểm đã chờ dữ liệu React cập nhật xong; lần đọc quá sớm ban đầu không được tính thành lỗi sản phẩm.
- Vuốt tab quản trị bằng touch event tại 390px làm `scrollLeft` tăng từ 0 lên 277px; các tab đều chạm/mở được.
- Modal nạp tiền mở/đóng bằng chạm; ở màn ngang 390px chiều cao, modal nằm từ y=16 tới y=374, có vùng cuộn nội dung riêng, không vượt chiều cao viewport. Không tạo lệnh nạp hoặc giao dịch.
- Không ghi nhận lỗi JavaScript trong lượt kiểm các trang công khai. Các vấn đề nổi bật còn lại là layout bảng, chiều rộng nhỏ và độ dễ đọc/vùng bấm.

Tài khoản QA đã vô hiệu hóa, refresh session/credential tạm đã xóa. Không thay đổi coupon, ví, sản phẩm hoặc release có sẵn. Script, ảnh và số đo ở `.local/novix-mobile-review/`.

Đây là mô phỏng Chrome mobile, chưa phải kiểm điện thoại vật lý, Safari/iOS hoặc bàn phím ảo thật. Quy tắc tham khảo: [Web Interface Guidelines](https://raw.githubusercontent.com/vercel-labs/web-interface-guidelines/main/command.md); các kết luận lỗi ở trên dựa trên ảnh và số đo thực tế của ứng dụng.
