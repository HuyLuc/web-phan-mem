# Sửa hai lỗi giao diện mobile — 11/12/2026

Đã sửa hai mục ưu tiên cao trong [báo cáo rà soát](UI-REVIEW-2026-12-11.md).

- Header tự tăng chiều cao khi navigation xuống hàng; logo, các link và nút tài khoản nằm trọn trong header. Ở mobile, nhóm link chiếm một hàng riêng.
- Tab tài khoản và quản trị cuộn ngang trong vùng riêng, không đẩy rộng document. Các tab giữ nhãn trên một dòng và có thể tiếp cận bằng bàn phím.
- Cụm tiêu đề/select sản phẩm/nút Làm mới của tab MinIO xếp dọc trên mobile; các cột quản trị có thể co lại.
- Khi kiểm thêm ở 320px, đã sửa giới hạn chiều rộng tối thiểu của thẻ danh mục và khối chia sẻ affiliate để tránh tràn ngang còn lại. Input/link và nút sao chép có thể co hoặc xuống hàng.

Thay đổi ở `frontend/src/style.css`, `account.css`, `Account.tsx`, `AdminPanel.tsx`. Các nhãn MinIO đã sửa ở lượt trước được giữ nguyên.

## Kiểm chứng

Build TypeScript/Vite đạt; **44/44 kiểm thử frontend đạt**; `git diff --check -- frontend/src` đạt.

Chrome headless kiểm 13 màn/trạng thái tại mỗi chiều rộng: trang chủ, bốn tab tài khoản và tám tab quản trị. Tổng **52/52 đạt** ở lượt kiểm cuối.

| Chiều rộng viewport | Document width ở các màn đã kiểm | Logo/nav nằm trọn trong header |
| --- | --- | --- |
| 320px | 320px | Đạt |
| 390px | 390px | Đạt |
| 768px | 768px | Đạt |
| 1440px | 1440px | Đạt |

Đã kiểm focus/Enter tới tab tài khoản cuối ở cả bốn kích thước; các tab quản trị đều bấm và tải được. Ảnh đã xem trực tiếp sau sửa:

- [Trang chủ 390px](/D:/web-ban-phan-mem/.local/mobile-fix/home-390.png)
- [Tài khoản 390px](/D:/web-ban-phan-mem/.local/mobile-fix/account-wallet-390.png)
- [Quản trị MinIO 390px](/D:/web-ban-phan-mem/.local/mobile-fix/admin-releases-390.png)
- [Trang chủ 320px](/D:/web-ban-phan-mem/.local/mobile-fix/home-320.png)

Kết quả chi tiết và script kiểm nằm trong `.local/mobile-fix/`. Tài khoản QA mới đã vô hiệu hóa, refresh session và credential tạm đã xóa. Không tạo giao dịch tài chính hoặc phát hành sản phẩm. Web/backend tiếp tục chạy. Đây là kiểm viewport trên Chrome, chưa phải kiểm điện thoại vật lý hoặc Safari.
