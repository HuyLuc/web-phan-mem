# Cấu hình Brevo cho NOVIX

Brevo là provider được chọn cho email đặt lại mật khẩu, biên nhận, bản quyền và nhắc gia hạn. Adapter dùng API HTTPS `https://api.brevo.com/v3/smtp/email`; không cần cấu hình SMTP song song.

## Các bước trên Brevo

1. Đăng ký hoặc đăng nhập tại [Brevo](https://www.brevo.com/).
2. Trong phần quản lý người gửi/domain, thêm địa chỉ gửi muốn dùng cho NOVIX và hoàn tất các bước xác minh. Nếu dùng tên miền riêng, thêm các bản ghi DNS mà Brevo cung cấp rồi chờ xác minh.
3. Tạo **API key** trong phần SMTP & API. Đây là API key dùng cho API HTTPS, không phải SMTP key.
4. Điền trực tiếp vào `.env` ở thư mục gốc dự án. Không đưa key vào mã frontend, ảnh chụp hoặc commit Git.

```dotenv
EMAIL_PROVIDER=brevo
EMAIL_FROM=dia-chi-gui-da-xac-minh@ten-mien-cua-ban.com
EMAIL_FROM_NAME=NOVIX
BREVO_API_KEY=
EMAIL_LOGO_URL=https://images.example.com/novix-email-logo.png
```

Thay địa chỉ ví dụ bằng email thực của bạn và điền API key sau dấu `=`. `FRONTEND_URL` phải là địa chỉ khách truy cập để liên kết đặt lại mật khẩu trỏ đúng website; production dùng domain HTTPS thật.

## Kiểm tra

Tại thư mục gốc, chạy:

```powershell
.\backend\.venv\Scripts\python.exe .\scripts\check_email_config.py
```

Lệnh chỉ kiểm biến cấu hình, không in giá trị bí mật, không gọi Brevo và không gửi thư. Nó chưa chứng minh API key hợp lệ hoặc người gửi đã được Brevo duyệt. Sau khi điền đầy đủ, khởi động lại backend để nạp `.env`; dùng một tài khoản thử thuộc quyền kiểm soát của bạn để yêu cầu link đặt lại mật khẩu, kiểm hộp thư/spam và nhật ký giao dịch trong Brevo.

`EMAIL_LOGO_URL` là URL HTTPS công khai trỏ trực tiếp đến ảnh PNG, ví dụ ảnh upload lên Content library của Brevo. Không dùng URL localhost, SVG, data URI base64 hoặc ảnh đính kèm CID cho Brevo. Nếu chưa cấu hình URL, đầu thư vẫn hiển thị tên NOVIX bằng chữ.

Để gửi một thư thử đến địa chỉ bạn kiểm soát:

```powershell
.\backend\.venv\Scripts\python.exe .\scripts\send_test_email.py --to dia-chi-nhan@example.com
```

Lệnh này gửi email thật và sử dụng hạn mức Brevo. Kết quả thành công chỉ xác nhận Brevo tiếp nhận; kiểm nhật ký `delivered` và hộp thư nhận để xác nhận việc giao thư. Gmail có thể chặn ảnh trong thư Spam; đánh dấu không phải thư rác và cho phép hiển thị ảnh nếu cần.

Đã kiểm thử luồng đặt lại mật khẩu với Brevo thật trên dữ liệu tách riêng: thư khôi phục và thông báo đổi mật khẩu được giao, mật khẩu cũ bị từ chối, mật khẩu mới đăng nhập được, token không tái sử dụng và phiên cũ bị thu hồi. Cấu hình key và địa chỉ gửi của từng môi trường vẫn phải thực hiện riêng, không lưu thông tin bí mật vào Git.

## Hạn mức gửi

Gói Free có 300 lượt gửi/ngày, không cộng dồn. Hạn mức dùng chung cho mọi loại email của website. Với email khôi phục tài khoản, nên chọn gói có đủ dung lượng để tránh thư quan trọng phải chờ khi hết hạn mức. Nâng gói thực hiện trong tài khoản Brevo; mã ứng dụng tiếp tục dùng cùng adapter.

Nguồn: [hướng dẫn gửi email giao dịch](https://developers.brevo.com/docs/send-a-transactional-email), [API và IdempotencyKey](https://developers.brevo.com/reference/send-transac-email), [giới hạn gói Free](https://help.brevo.com/hc/en-us/articles/208580669-FAQs-What-are-the-limits-of-the-Free-plan).
