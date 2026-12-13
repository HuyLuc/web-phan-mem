# NOVIX — sửa tràn và cắt nội dung mobile

Đã sửa nhóm lỗi bảng coupon (mất cột thao tác và tràn màn ngang) và trang sản phẩm 320px trong [báo cáo mobile](NOVIX-MOBILE-REVIEW-2026-12-12.md).

- `.tx-table-wrap` cuộn ngang trong vùng riêng, có giới hạn chiều rộng; không còn cắt cột bằng `overflow: hidden`.
- Bảng coupon có chiều rộng tối thiểu 640px để giữ nội dung đọc được, vùng cuộn có tên truy cập và focus bằng bàn phím, cùng gợi ý vuốt trên màn nhỏ.
- Grid coupon dùng cột có thể co và chuyển sang một cột ở ≤1000px, bao gồm màn ngang 844px. Grid child có `min-width: 0` để bảng không đẩy rộng toàn trang.
- Grid trang sản phẩm dùng `minmax(0, 1fr)`; cột chính/sidebar được phép co. Badge hệ điều hành xuống hàng, ô coupon co vừa và nút Áp dụng giữ nguyên dòng chữ.

File sửa: `frontend/src/account.css`, `style.css`, `AdminPanel.tsx`, `main.tsx`.

## Kiểm chứng

- Build TypeScript/Vite đạt; **44/44 test frontend đạt**; diff check đạt.
- Chrome mobile/touch thật trong trình duyệt giả lập: **32/32 trạng thái đạt**, gồm hai màn sản phẩm/coupon × hai theme × tám chiều rộng 320/360/390/430/768/844/1024/1440px. Màn 844px kiểm chiều cao 390px để mô phỏng xoay ngang.
- `innerWidth` và document width đều khớp viewport ở mọi trường hợp; trang sản phẩm 320px không còn mở rộng thành 327px, coupon 844px không còn mở rộng thành 976px.
- Vuốt bảng bằng touch event, tiếp cận được cột thao tác; chạm Xóa mở confirm rồi hủy. Nút Khóa cùng cột hiển thị. Không gửi request ghi coupon và không ghi nhận lỗi JavaScript.
- Không sửa/xóa coupon có sẵn. Tài khoản QA mới đã vô hiệu hóa; session và credential tạm đã xóa.

| Viewport | Vùng bảng | Nội dung bảng | Cuộn ngang cuối lượt |
| --- | --- | --- | --- |
| 320px | 270px | 640px | 370px, thấy cột thao tác |
| 390px | 340px | 640px | 300px, thấy cột thao tác |
| 844px | 794px | 794px | Không cần cuộn |
| 1440px | 766px | 766px | Không cần cuộn |

[Sản phẩm 320px sau sửa](/D:/web-ban-phan-mem/.local/novix-overflow-fix/product-320-light.png) · [Bảng coupon sau khi vuốt](/D:/web-ban-phan-mem/.local/novix-overflow-fix/coupons-390-light.png) · [Coupon màn ngang](/D:/web-ban-phan-mem/.local/novix-overflow-fix/coupons-844-light.png).

Script/kết quả: `.local/novix-overflow-fix/check.cjs`, `results.json`. Đây là mô phỏng Chrome touch, chưa kiểm thiết bị vật lý/Safari. Các đề xuất về cỡ chữ/vùng bấm trong báo cáo trước không thuộc lượt sửa này.
