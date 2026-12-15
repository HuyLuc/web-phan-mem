# NOVIX — Kiểm tra trước khi mở bán

Ngày kiểm tra: 15/12/2026. Production: https://thieuhuyluc.cv.

## Kết luận

Hạ tầng cửa hàng đã hoạt động và ledger đã ghi nhận một giao dịch nạp qua payOS.
Chưa đủ bằng chứng nghiệm thu để mở bán công khai: production chưa có sản phẩm,
gói giá, bộ cài, đơn mua hoặc giấy phép. Ưu tiên hoàn thiện một sản phẩm và chạy
trọn vòng mua–giao hàng–kích hoạt trước khi quảng bá hoặc nhận đơn đại trà.

## Bằng chứng kiểm tra trực tiếp

| Hạng mục | Kết quả |
| --- | --- |
| Trang chủ, API health | HTTPS GET trả 200; health `ok` |
| Website cũ huyluc.duckdns.org | GET trả 200 |
| Danh mục public | API trả `[]`; database có 0 sản phẩm |
| Gói trả phí đang hoạt động | 0 |
| Release / asset bộ cài / asset updater ký | 0 / 0 / 0 |
| Bucket phát hành MinIO | 0 object |
| Mapping payOS / giao dịch ví có tham chiếu payOS | 4 / 1 |
| Đơn hoàn tất / đơn hoàn tiền / giấy phép | 0 / 0 / 0 |
| Provider đang bật | payOS, Brevo; Turnstile và khóa ký license đã cấu hình |
| Liên hệ hỗ trợ trong settings | Email và URL đều trống |
| Affiliate | Đang bật |
| Lịch NOVIX trên host | Không tìm thấy trong systemd timers, user/root crontab và cron.d/daily/hourly |
| Backup database trên host | Một file gzip trước payOS, 7.229 byte, quyền 0600 |
| Tài nguyên tại thời điểm đo | RAM available ~873 MiB/1.834 MiB; swap dùng ~446 MiB; đĩa dùng 52%, còn ~14 GiB |

Số giao dịch payOS là số dòng ledger có external reference `payos:%`; chưa đối
chiếu độc lập sao kê ngân hàng. Không tạo giao dịch hoặc gửi email trong lần kiểm tra này.

## Cần hoàn tất trước đơn bán đầu tiên

1. **Đăng ít nhất một sản phẩm thật.** Có tên, ảnh/chụp màn hình, mô tả, yêu cầu
   hệ điều hành, giá, thời hạn, số thiết bị, hướng dẫn cài/kích hoạt và bộ cài đúng
   phiên bản trong MinIO. Kiểm hash, tải và cài trên máy sạch. Checkout hiện kiểm
   sản phẩm published/gói active nhưng không kiểm bộ cài tồn tại; chỉ publish khi
   đã sẵn sàng giao hàng, hoặc bổ sung điều kiện chặn bán thiếu bộ cài.
2. **Nghiệm thu một vòng mua hoàn chỉnh.** Tài khoản khách thường mua bằng ví →
   trừ đúng một lần → tạo đơn và license → nhận thông báo/email → tải file → kích
   hoạt trên phần mềm thật. Thử giới hạn thiết bị, chuyển/hủy thiết bị, hết hạn,
   offline grace, gia hạn và thu hồi sau hoàn tiền. Hiện chưa có đơn/license
   production để chứng minh vòng này. Không tự chuyển tiền hoặc hoàn tiền thật
   trong một tác vụ kiểm tra chỉ đọc.
3. **Tích hợp bản quyền vào phần mềm bán thực tế.** `tauri-client-module/README.md`
   xác nhận đây là module tham khảo, chưa phải desktop app chạy độc lập. Cần host
   thật và bảo vệ tính năng trong native code; kiểm chữ ký, sản phẩm, thiết bị và
   hạn sử dụng. Nếu bán ứng dụng đã tích hợp ở repo khác, nghiệm thu chính ứng
   dụng đó. Chỉ cam kết tự cập nhật sau khi thử bundle/chữ ký/updater thật.
4. **Thiết lập sao lưu và thử khôi phục.** Backup định kỳ database và dữ liệu
   phát hành; có bản mã hóa ngoài EC2 này, giữ khóa giải mã/khóa ký license tách
   biệt, cảnh báo khi job lỗi. Khôi phục vào database thử và đối chiếu ví, đơn,
   license, migration. MinIO ở cùng EC2 không bảo vệ trước mất cả server. Bản
   gzip trước payOS hiện có không bao phủ dữ liệu phát sinh sau đó. Repo có script
   và hướng dẫn backup, chưa thấy lịch triển khai trên host được kiểm tra.
5. **Chốt nội dung bán hàng và hỗ trợ.** Điền email/URL hỗ trợ được theo dõi; ghi
   rõ người bán, kênh liên hệ, thời gian xử lý, điều kiện license và hoàn tiền.
   `frontend/src/main.tsx` đang công bố hoàn 100% trong 7 ngày và cam kết không
   chuyển dữ liệu cho bất kỳ bên thứ ba nào. Cần xác nhận chính sách thực tế và
   sửa mô tả bảo mật để phản ánh Brevo/payOS cùng các nhà cung cấp thực sự dùng;
   chưa có căn cứ cho khẳng định mọi dữ liệu được mã hóa. Đây là nhận xét về nội
   dung/khả năng vận hành, chưa phải đánh giá tuân thủ pháp luật.

## Cần xử lý sớm khi nhận khách

- **Đối soát nạp tiền bị mất webhook:** GET trạng thái lệnh hiện chỉ đọc database;
  chưa thấy job đối soát payOS định kỳ. Cần retry/đối soát có chống cộng tiền trùng
  và quy trình xử lý khách đã chuyển nhưng ví chưa tăng.
- **Giới hạn tạo lệnh nạp:** endpoint yêu cầu đăng nhập nhưng chưa có quota/tần suất
  riêng trong luồng create_deposit. Thêm giới hạn theo tài khoản/IP và số lệnh
  pending để tránh spam link payOS.
- **Hoàn tiền và affiliate:** nhánh BANK/BANK_TRANSFER chỉ ghi nhận trạng thái,
  không gọi API chuyển tiền. Người vận hành phải thực chuyển và lưu bằng chứng;
  thử đầy đủ hoàn ví, thu hồi license và quy tắc xử lý hoa hồng. Affiliate đang
  bật; có thể tắt trong thời gian chưa nghiệm thu chính sách này.
- **Giám sát và nhắc hạn:** cần cảnh báo uptime, webhook lỗi, backup lỗi, dung
  lượng/RAM và lịch nhắc hết hạn. Có mã nhắc hạn nhưng chưa thấy lịch host;
  Telegram chưa cấu hình, có thể dùng kênh cảnh báo khác. Email receipt chạy
  background chưa có outbox bền vững để bảo đảm retry sau restart.
- **Chính sách tải updater:** endpoint updater hiện công khai, không kiểm license
  trước cấp URL bundle; cần xác nhận đây là chủ ý phân phối hay cần kiểm quyền.
  Installer trả phí có luồng kiểm quyền riêng. Bảo vệ tính năng trả phí vẫn phải
  nằm trong ứng dụng.
- **Rà quyền mạng EC2:** UFW inactive; chưa kiểm AWS Security Group trong lần này.
  Không thể kết luận cổng mở Internet chỉ từ thông tin UFW. Xác minh cổng DB/cache/
  storage của cả host, vì server dùng chung với website khác; NOVIX DB không publish
  và backend/MinIO bind loopback theo cấu hình triển khai hiện tại.

Google OAuth và Telegram chưa bật không tự thân chặn bán nếu đăng nhập email và
kênh hỗ trợ/cảnh báo thay thế hoạt động. Chưa có dấu hiệu tài nguyên buộc phải
nâng cấp server ngay; cần đo tải khi có file tải và khách thực tế.

## Phần đã có bằng chứng từ các lần nghiệm thu trước

- Email kiểm tra Brevo đã được người dùng xác nhận nhận; lần này chỉ kiểm provider.
- MinIO riêng, bucket private và presigned HTTPS PUT/GET đã được kiểm trước đó.
- payOS có kiểm chữ ký, đối chiếu giao dịch và chống ghi trùng; đã có kiểm thử
  webhook đồng thời trên PostgreSQL tách biệt. Không thay cho nghiệm thu mua phần mềm.
- UI tài khoản/ví/nạp đã kiểm responsive với Chrome Android giả lập và WebKit,
  sáng/tối, màn hình dọc/ngang. Không thay cho thử trên điện thoại vật lý.

## Phạm vi và giới hạn

Rà mã nguồn và truy vấn đọc metadata/database, liệt kê object MinIO, kiểm lịch
host và HTTP GET. Không sửa cấu hình, không restart, không ghi giao dịch, không
gửi email, không tạo tài khoản, không đọc nội dung khóa bí mật. Helper kiểm kê
được đặt ở `/opt/novix/` và `/tmp` container để thực thi truy vấn đọc. Không chạy
lại toàn bộ test suite vì lần này không thay đổi mã ứng dụng. Chưa kiểm tài khoản
AWS, sao kê ngân hàng, backup ngoài host, ứng dụng desktop ở repo khác hoặc tính
pháp lý của hoạt động kinh doanh.
