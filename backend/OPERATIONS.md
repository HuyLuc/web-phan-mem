# Vận hành backend

Đọc `ADMIN-CONTRACT.md` để tích hợp API. Tất cả cấu hình bên dưới là tên biến; không chứa credential thật. Không có lịch chạy nào được tạo trên máy người dùng trong đợt này.

## Cài đặt

Từ `backend/`: `python -m pip install -r requirements.txt`; kiểm thử dùng `requirements-dev.txt`. Trước khi chạy kiểm thử với Python trong venv, đặt PATH ưu tiên thư mục `backend/.venv/Scripts` trên Windows vì vài test cũ gọi subprocess theo tên chương trình. Bộ pytest ghi đè DB/provider bằng cấu hình thử nghiệm trước khi import ứng dụng; R2 được ký offline với credential mẫu, email HTTP/SMTP kiểm bằng mock.

## Email

- `EMAIL_PROVIDER`: `disabled` mặc định; trả false và không báo thư đã gửi. `memory` chỉ cho development/test, tuyệt đối không dùng để xác minh giao hàng thực.
- `EMAIL_FROM`, `EMAIL_FROM_NAME`: email/domain gửi đã được xác minh tại nhà cung cấp.
- Resend: `EMAIL_PROVIDER=resend`, `RESEND_API_KEY`. API HTTPS `/emails`; xác nhận bằng ID nhà cung cấp. Nhắc hạn gửi kèm Idempotency-Key ổn định.
- Brevo: `EMAIL_PROVIDER=brevo`, `BREVO_API_KEY`. API HTTPS `/v3/smtp/email`; xác nhận bằng messageId.
- SMTP: `EMAIL_PROVIDER=smtp`, `SMTP_HOST`, `SMTP_PORT` (mặc định 587), `SMTP_USERNAME`, `SMTP_PASSWORD`; `SMTP_SECURITY=starttls` hoặc `ssl`. TLS xác minh chứng chỉ bằng CA hệ thống. Không có chế độ SMTP plaintext.

HTTP timeout, 4xx/5xx, SMTP lỗi, thiếu credential hoặc thiếu xác nhận đều trả false; không ghi token, nội dung email hoặc phản hồi provider vào log. Mật khẩu, API key phải được cung cấp bằng cơ chế secrets của môi trường triển khai, không đặt vào query URL hay gửi qua chat. Email template escape nội dung sản phẩm/gói/key trước khi chèn HTML và có liên kết thư viện `/tai-khoan` trên FRONTEND_URL.

## R2

`R2_ENDPOINT_URL` (HTTPS) hoặc `R2_ACCOUNT_ID`; `R2_ACCESS_KEY_ID`, `R2_SECRET_ACCESS_KEY`, `R2_BUCKET_NAME`. Dùng credential quyền tối thiểu theo bucket. API ký S3 SigV4 thật bằng boto3, không gọi kho khi ký; không tự tra credential của máy qua metadata. Thiếu cấu hình trả 503.

PUT hạn 3600 giây, GET hạn 600 giây. Presigned URL là quyền truy cập tạm thời: không lưu vào log hoặc chia sẻ công khai. Cấu hình CORS bucket cho origin quản trị thực, phương thức PUT/GET và các header upload cần thiết. Upload dùng nguyên URL và phương thức PUT trả về; sau khi upload thành công mới gọi API add asset kèm SHA-256 và chữ ký `.sig` tạo từ quy trình build Tauri. Backend không tự tạo chữ ký updater và bỏ qua bản thiếu chữ ký; chỉ client Tauri có khóa public build mới xác minh được file thật.

## Migration và quay lui

Migration mới `0004_audit_and_license_reminders` chỉ thêm `audit_logs` và `license_reminders`, không sửa/xóa bảng nghiệp vụ có sẵn. Chạy `python -m alembic upgrade head` sau khi đã sao lưu DB; sau đó `python -m alembic check`. Không chạy migration DB thật trong đợt hoàn thiện local này.

Trước migration production: tạm ngừng tác vụ gửi nhắc và ghi quản trị, tạo backup PostgreSQL đầy đủ theo quy trình vận hành đã có; xác minh restore trên DB thử. Chỉ khi có backup kiểm được mới nâng migration. Nếu phải quay lui, ưu tiên quay mã ứng dụng trước và giữ hai bảng bổ sung. `python -m alembic downgrade 0003_deposit_bonus_and_affiliate` sẽ xóa nhật ký audit và trạng thái chống lặp; sao lưu riêng hai bảng và ngừng gửi nhắc trước thao tác này. Sau restore/quay lên, phải phục hồi trạng thái sent trước khi bật lịch nhắc để tránh gửi lại. Test downgrade chỉ chạy trên SQLite dùng một lần.

## Nhắc hết hạn một lần

Từ `backend/`, cùng môi trường DB/secrets của backend:

```text
python -m app.cli remind-expiring-licenses
```

Hoặc gọi `POST /api/v1/admin/cron/check-expiring-licenses` bằng access token admin. Kết quả `{ok,reminded_count,failed_count}`; CLI exit 0 khi không có lỗi gửi, exit 2 khi có lỗi/cấu hình email không sẵn sàng và tồn tại nhắc đến hạn. Lịch của môi trường triển khai có thể gọi CLI một lần mỗi ngày theo quy trình được phê duyệt; không dùng phiên chat này làm lịch production.

Mốc đọc từ `renewal_remind_days`; danh sách rỗng tắt nhắc. Khóa duy nhất là license + hạn hiện tại + mốc nhắc: chạy lại hoặc restart không gửi lại mục đã xác nhận sent; gia hạn tạo mốc mới theo hạn mới. Claim có lease 5 phút, tránh hai worker cùng gửi; lỗi được ghi failed, chạy lại sẽ thử tiếp kể cả đã qua ngày đầu của mốc đó (nếu license vẫn còn hạn). License bị thu hồi/gia hạn đổi hạn không gửi reminder cũ. Mỗi lần gửi mạng có timeout 15 giây.

Giới hạn phân tán: nếu provider đã nhận email nhưng tiến trình chết trước khi ghi sent, không thể chứng minh exactly-once chỉ với DB. Resend dùng khóa idempotency để giảm lặp trong thời gian bảo lưu của provider; SMTP/Brevo không được giả định có exactly-once. Claim hết lease có thể thử lại, vì vậy cần đối soát provider khi có kết quả gửi không rõ ràng. Giao dịch mua/nạp không rollback tiền nếu email lỗi; trạng thái gửi nhắc được lưu bền vững, email biên nhận/mua vẫn gửi theo best effort.

## Kiểm thật trước vận hành

Chưa gọi provider thật: cần kiểm tài khoản gửi/domain xác minh, inbox, upload/download R2 thật và CORS, chữ ký Tauri từ build thật. Cần chạy migration và các kịch bản đồng thời trên PostgreSQL hoạt động; SQLite không kiểm chứng FOR UPDATE. Không coi mock HTTP/SMTP, ký URL offline hoặc SQL PostgreSQL render offline là E2E dịch vụ thật.

Tham khảo giao thức đã đối chiếu ngày 08/12/2026: [Resend idempotency](https://resend.com/changelog/idempotency-keys), [Brevo send email](https://developers.brevo.com/reference/send-transac-email), [boto3 presigned URL](https://docs.aws.amazon.com/boto3/latest/reference/services/s3/client/generate_presigned_url.html).
