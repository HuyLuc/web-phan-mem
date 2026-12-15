# Thanh toán payOS cho NOVIX

NOVIX tạo QR/link qua SDK payOS chính thức (`payos==1.1.1`). Kênh phải dành riêng
cho NOVIX vì confirm webhook thay địa chỉ nhận thông báo của cả kênh.

## Khóa và triển khai

Chạy `bash /opt/novix/configure-payos.sh` qua SSH. Client ID, API Key và Checksum Key
được lưu trong `/opt/novix/production.env` quyền 0600; hai khóa bí mật không hiện
khi nhập. Không đưa khóa vào frontend, Git, ảnh hoặc nhật ký.

Các biến: PAYMENT_PROVIDER=`payos`, PAYOS_CLIENT_ID, PAYOS_API_KEY,
PAYOS_CHECKSUM_KEY. Mặc định vẫn dùng `bank` cho môi trường chưa tích hợp.
Sao lưu database trước khi migrate lên `0012_payos_payments`. Bảng mới giữ ánh xạ
deposit → orderCode → paymentLinkId và dữ liệu QR do payOS trả về.

Sau migration, chạy backend mới với khóa đã lưu, đăng ký webhook qua
`AsyncPayOS.webhooks.confirm('https://thieuhuyluc.cv/api/v1/webhooks/payos')`.
Chỉ bật PAYMENT_PROVIDER=payos khi confirm thành công; restart backend để nạp cấu hình.
Không dùng endpoint `/webhooks/bank` cho payOS; endpoint cũ bị tắt khi provider là payOS.

## Luồng tiền

- Khách nhập số tiền nạp; backend sinh orderCode nằm trong giới hạn số nguyên an toàn
  JavaScript và lưu ánh xạ trước khi gọi API. Không gửi email/tên khách sang payOS.
- Backend xác minh chữ ký response bằng SDK; kiểm amount, currency, orderCode và
  hostname checkout. Frontend nhận PNG QR được dựng từ chuỗi QR chính xác của payOS,
  tài khoản nhận, nội dung chuyển khoản và link checkout.
- Link quay về website chỉ mở lệnh nạp của người đang đăng nhập. Query status/code
  không có quyền đánh dấu đã thanh toán hoặc cộng ví.
- Webhook nhận raw body tối đa 64 KiB và dùng SDK kiểm chữ ký. Unknown order, kể cả
  payload mẫu confirm webhook, được ACK mà không thay đổi số dư.
- Với order đã biết: khớp orderCode, paymentLinkId, tài khoản, VND, số tiền dương;
  gọi API payOS lấy lại lệnh đã ký và kiểm đúng reference/amount trong transactions.
- Dùng khóa PostgreSQL và UNIQUE ledger với namespace `payos:<reference>`; chỉ cộng
  số tiền thực nhận. Webhook lặp không cộng trùng. Không tự mua hàng trong webhook.
- Email biên nhận payOS chạy sau response, sau khi giao dịch DB đã commit.
- Khuyến mãi, lệch tiền và tái dùng QR giữ quy tắc ví hiện có.

## Kiểm tra

```powershell
cd backend
.\.venv\Scripts\python.exe -m pytest tests/test_payos_payments.py tests/test_wallet_and_webhooks.py -q
```

Kiểm thử dùng SDK/chữ ký thật với MockTransport, không gọi payOS thật hoặc chuyển
tiền. Kiểm PostgreSQL phải chạy trên database QA trống, email memory, khóa giả.
Không gửi webhook giả vào database production để thử cộng tiền.

payOS không có sandbox thanh toán riêng. Có thể tạo rồi hủy một link chưa trả tiền
để xác minh khóa/kênh. Nghiệm thu đầy đủ cần chủ tài khoản tự nạp khoản nhỏ qua website,
kiểm ví, biên nhận và nhật ký webhook; agent không chuyển tiền thay người dùng.

Nguồn: [SDK Python](https://payos.vn/docs/sdks/back-end/python/),
[SDK chính thức](https://github.com/payOSHQ/payos-lib-python),
[Webhook](https://payos.vn/docs/du-lieu-tra-ve/webhook/).
