# Các hạng mục để làm sau

Cập nhật ngày 16/12/2026. Các thay đổi trong mã nguồn ngày 16/12 chưa triển khai lên production.

- [x] Triển khai website công khai tại `thieuhuyluc.cv` theo [báo cáo 15/12](deploy/NOVIX-DEPLOYMENT-2026-12-15.md).
- [x] Thêm trạng thái sắp ra mắt, nhận đề xuất qua hỗ trợ, quản lý gói giá và kiểm tra bộ cài trước thanh toán trong mã nguồn.
- [ ] Triển khai bản cập nhật sau khi kiểm thử trên staging và xác nhận liên kết email về đúng domain.
- [ ] Hoàn thiện trang chi tiết sản phẩm: ảnh chụp ứng dụng thật, tính năng, yêu cầu hệ thống, hướng dẫn cài đặt và kích hoạt.
- [ ] Kiểm tra toàn bộ hành trình mua hàng trước khi mở bán: đăng ký → nạp ví → mua → nhận bản quyền → tải phần mềm. Đã có kiểm thử local nhưng chưa xác nhận vận hành đầy đủ trên production với thanh toán thực tế.
- [ ] Chuẩn bị vận hành: sao lưu tự động, kiểm tra khôi phục, theo dõi lỗi và cảnh báo. Một số thành phần log/cảnh báo đã có trong mã; cần cấu hình và xác nhận khi triển khai thật.

## Ưu tiên hiện tại

- [x] Rà soát bảo mật mã nguồn, dependency và cấu hình triển khai; xem kết quả và giới hạn tại [security-review.md](security-review.md).
- [x] Sửa SEC-01 (lạm dụng telemetry) và SEC-02 (markup trong Telegram) trong workspace.
- [ ] Chốt chính sách updater và kiểm tra bản sửa bảo mật trên staging trước khi public.
