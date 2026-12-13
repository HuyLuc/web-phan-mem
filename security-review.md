# Rà soát bảo mật NOVIX

Ngày: 13/12/2026. Mốc mã nguồn: `37cfd6f` trên `main`.

## Kết luận

Audit ban đầu xác nhận 2 vấn đề: chống lạm dụng API telemetry và escape nội dung cảnh báo Telegram. Hai vấn đề đã được sửa trong workspace theo phần cập nhật bên dưới. Có thêm một điểm cần quyết định chính sách phân phối updater của sản phẩm trả phí, cùng các hạng mục tăng cường bảo vệ trước production.

Chưa xác nhận lỗi nghiêm trọng cho phép chiếm tài khoản, vượt quyền admin hoặc tự cộng tiền ví trong phạm vi kiểm tra. Đây không phải cam kết website không có lỗ hổng.

## Phạm vi và giới hạn

- Đọc mã FastAPI/React, cấu hình Caddy/Docker, luồng xác thực, phục hồi mật khẩu, RBAC, tải bộ cài/updater, hỗ trợ/đánh giá/thông báo và webhook ngân hàng.
- Kiểm thử bằng FastAPI TestClient với SQLite riêng; email/Telegram và mạng ra ngoài bị chặn hoặc thay bằng bộ ghi nhận trong kiểm thử. Không gửi thư thật, không chuyển tiền, không đổi mật khẩu tài khoản thật trong đợt audit này.
- Quét dependency frontend theo `package-lock.json` và 54 distribution Python đang cài trong `backend/.venv`; quét tĩnh 33 file trong `backend/app` bằng Bandit.
- Kiểm tra mẫu secret trong 186 file Git đang theo dõi, kiểm tra lịch sử Git của các đường dẫn `.env` phổ biến. Không thực hiện quét secret toàn bộ nội dung từng commit lịch sử.
- Chưa kiểm tra hạ tầng production, TLS/DNS đang vận hành, WAF, quyền bucket thực tế, phục hồi backup, concurrency trên PostgreSQL hoặc binary ứng dụng desktop. Kết quả dependency của môi trường đang cài không bảo đảm cho lần build mới vì Python requirements dùng khoảng phiên bản.

## Các vấn đề đã xác nhận

Các bằng chứng dưới đây mô tả mã tại thời điểm audit, trước bản sửa SEC-01/SEC-02.

### SEC-01 — API telemetry công khai không hạn chế tần suất và tạo cảnh báo theo từng request

**Mức độ: Trung bình; ưu tiên sửa trước khi public.**

Vị trí: `backend/app/telemetry.py:28`, `:41–78`; `backend/app/telegram_service.py:22–44`; giới hạn body chung ở `deploy/Caddyfile:42`.

- `POST /api/v1/telemetry/client-error` cho phép không đăng nhập, không có rate limit/challenge, ghi DB và tạo tác vụ Telegram cho mỗi báo cáo.
- Một báo cáo cho phép `log_payload` 100.000 ký tự. Trong kiểm thử riêng, 12 request liên tiếp đều trả 201, tạo 12 bản ghi (~1,2 triệu ký tự log payload) và 12 lần gọi bộ gửi cảnh báo.
- Debounce hiện hash cả nội dung có trace ID ngẫu nhiên; cùng một lỗi vẫn tạo các khóa debounce khác nhau. `_recent_alerts` cũng chưa có bước xóa khóa cũ.
- Caddy giới hạn 100 MB/request không thay thế quota/rate limit ở endpoint.

Ảnh hưởng: có thể bị lợi dụng để tăng dữ liệu lưu, tác vụ nền, cảnh báo và tài nguyên; có thể làm giảm khả năng phục vụ. Chưa tiến hành thử tải hay làm cạn tài nguyên thật.

Khắc phục: giới hạn theo IP và danh tính bằng kho dùng chung nếu có nhiều worker; hạn mức theo thời gian và tổng dung lượng; giảm kích thước log; loại trùng theo dấu vân tay lỗi không chứa trace ID; TTL và giới hạn số khóa debounce; queue cảnh báo có giới hạn. Các API license công khai và tạo đơn nạp cũng nên có quota phù hợp, tránh dùng chung ngưỡng khiến heartbeat hợp lệ bị chặn.

Kiểm chứng sau sửa: request vượt quota trả 429, không ghi thêm bản ghi/không tạo tác vụ Telegram; báo cáo hợp lệ vẫn được tiếp nhận; kiểm tra tách IP và nhiều worker.

### SEC-02 — Nội dung người dùng được chèn nguyên dạng vào HTML của cảnh báo Telegram

**Mức độ: Trung bình; chỉ ảnh hưởng cảnh báo khi Telegram được cấu hình.**

Vị trí: `backend/app/telegram_service.py:44`, `:64–101`; đầu vào công khai tại `backend/app/telemetry.py:42`.

- Cảnh báo dùng `parse_mode="HTML"`, nhưng `error_summary`, `os_info`, `app_version` và một số trường webhook/exception chưa được HTML-escape.
- Kiểm thử với chuỗi đóng `</code>` rồi thêm thẻ liên kết tới `example.invalid` xác nhận chuỗi được giữ nguyên trong tham số gửi Telegram. Không gọi Telegram thật trong kiểm thử này.

Ảnh hưởng: có thể giả định dạng/liên kết trong cảnh báo gửi người vận hành, hoặc làm Telegram từ chối nội dung do HTML không hợp lệ. Đây là chèn markup Telegram, không phải xác nhận XSS hay thực thi JavaScript trên website.

Khắc phục: dùng `html.escape` cho mọi dữ liệu động trước khi ghép HTML, hoặc chuyển sang plain text; không đưa nguyên văn exception có khả năng chứa tham số truy vấn/secret sang dịch vụ bên ngoài; lọc hoặc giảm dữ liệu nhạy cảm trong log người dùng gửi lên.

Kiểm chứng sau sửa: `<`, `>`, `&` trong lỗi/phiên bản/OS/nội dung chuyển khoản trở thành văn bản; bố cục cảnh báo vẫn hợp lệ và không tạo được liên kết từ đầu vào người dùng.

## Điểm cần quyết định chính sách

### SEC-03 — Updater của sản phẩm trả phí có thể lấy link khi chưa đăng nhập

**Mức độ: Trung bình nếu updater cần phân phối riêng; chấp nhận được nếu chủ đích phát hành binary công khai.**

Vị trí: `backend/app/releases.py:309–364`.

- Endpoint bộ cài kiểm tra đăng nhập/license còn hiệu lực với sản phẩm trả phí.
- Hai endpoint updater không kiểm tra danh tính/license. Kiểm thử tạo release trả phí và updater giả trong DB riêng: anonymous tải installer nhận 401, nhưng yêu cầu updater với phiên bản cũ nhận 200 cùng URL S3 được ký.
- Không tải object thật; không sử dụng hoặc phát hành binary. Không chứng minh kích hoạt được phần mềm khi không có license.

Quyết định: nếu binary được phép công khai và ứng dụng kiểm license độc lập, ghi rõ đây là chủ đích. Nếu updater chứa tài sản cần giữ riêng, xác thực yêu cầu bằng phiên hoặc bằng chứng license/device, đồng thời kiểm thử tương thích Tauri updater trước khi thay đổi API.

## Tăng cường bảo vệ trước production

| Ưu tiên | Hạng mục | Bằng chứng / hành động |
|---|---|---|
| Trung bình | Rate limit đăng nhập dùng chung | `auth.py:30,57` lưu bộ đếm trong RAM tiến trình, theo IP; nhiều worker/restart không chia sẻ ngưỡng. Production đã yêu cầu Turnstile cho đăng ký/đăng nhập/quên mật khẩu, nhưng Google login và reset có đường đi khác. Dùng backend rate limit chung và quota phù hợp từng luồng. Chưa kiểm thử vượt hạn mức trên production. |
| Trung bình | Xác minh email đăng ký | Đăng ký bằng mật khẩu cấp phiên ngay; chưa có luồng xác minh quyền sở hữu email. Tài khoản Google có kiểm `email_verified`. Cần xác minh email trước các hành động mà doanh nghiệp dựa vào danh tính email; chưa có bằng chứng chiếm được tài khoản đã tồn tại. |
| Thấp | Siết CSP | `deploy/Caddyfile:20` cho `script-src 'unsafe-inline'`, `connect-src https:` rộng, thiếu `object-src 'none'`, `base-uri 'self'`, `form-action` và `frame-ancestors`. X-Frame-Options DENY đã có. Chuyển script khởi tạo theme ra file ngoài hoặc dùng hash; triển khai CSP report-only trước khi siết để giữ Google/Turnstile hoạt động. Không xác nhận XSS từ riêng cấu hình này. |
| Thấp | Khóa phiên bản dependency Python | `requirements.txt` dùng khoảng phiên bản, chưa lock/hash; cần lock tái lập và quét trong CI. |
| Trước public | Cấu hình production | Chỉ public Caddy; giữ backend/DB nội bộ; giữ `APP_ENV=production`, secret riêng đủ mạnh, bucket riêng, HTTPS và URL frontend thật. `--forwarded-allow-ips=*` chỉ phù hợp khi backend thực sự chỉ nhận kết nối từ proxy tin cậy. |

## Những kiểm tra đang đạt

- Mật khẩu dùng Argon2; JWT kiểm thuật toán HS256, issuer, hạn và user đang active. Refresh token ngẫu nhiên được lưu dưới dạng hash, xoay khi dùng; cookie HttpOnly, SameSite=Lax, Secure ngoài development.
- Khôi phục mật khẩu: token lưu hash, có hạn, dùng một lần; đổi mật khẩu thu hồi access/refresh cũ; phản hồi quên mật khẩu chung, có cooldown gửi theo tài khoản.
- Các API admin được thử từ anonymous trả 401 và customer trả 403; các kiểm thử sở hữu ticket, thông báo và đánh giá tiếp tục đạt.
- Webhook production thiếu secret bị từ chối 503; webhook sai token/giao dịch chi/trùng giao dịch đã có kiểm thử. Local SQLite không thay cho thử đua giao dịch PostgreSQL.
- S3 URL có hạn; key chặn traversal; installer trả phí yêu cầu quyền; URL storage production yêu cầu HTTPS.
- Frontend dùng React/React Markdown, không thấy `dangerouslySetInnerHTML` hoặc `eval` trong phạm vi đã tìm. Không coi việc không tìm thấy mẫu nguy hiểm là chứng minh không thể XSS.
- Secret-pattern scan không tìm thấy mẫu khóa thật trong file được Git theo dõi; `.env` và DB local không bị track.
- `npm audit`: 0 advisory. `pip-audit`: 54 distribution, 0 advisory, không có gói bị skip tại thời điểm kiểm tra.

## Diễn giải kết quả quét tĩnh

Bandit báo 7 mục. Đã đọc lại ngữ cảnh:

- MD5 trong debounce Telegram bị gắn HIGH, nhưng ở đây không dùng MD5 để xác thực/chữ ký/mật khẩu; không báo thành lỗi mật mã nghiêm trọng. Vấn đề thực là debounce/quota ở SEC-01.
- Hai `assert` trong checkout nằm sau các nhánh kiểm điều kiện và trả lỗi; chưa xác nhận bypass khi chạy Python tối ưu.
- Chuỗi token rỗng trong webhook là giá trị khởi tạo, không phải secret hardcode.
- Các `except ...: pass` cần cải thiện quan sát lỗi, nhưng chưa xác nhận thành đường vượt quyền; nhánh optional auth trả về anonymous khi lỗi.

## Kiểm thử và chứng cứ

- Kiểm thử bổ sung: 5 probe audit trên DB riêng (chống phân quyền, fail-closed webhook, telemetry, Telegram markup, updater công khai).
- Kiểm thử liên quan: phục hồi mật khẩu, support, notifications, verified reviews, delivery adapters, security/telemetry.
- Kết quả lần chạy cuối: **39/39 kiểm thử đạt** trong 37,85 giây; có một cảnh báo deprecation của Starlette/httpx, không phải phát hiện bảo mật. Những probe xác nhận điểm yếu đạt không có nghĩa điểm yếu đã được sửa.
- Báo cáo thô giữ trong thư mục `.local` bị Git bỏ qua: `security-npm-audit.json`, `security-pip-audit.json`, `security-bandit.json`, `security_review_probes.py`. Probe mô tả hành vi trước khi sửa, không phải regression test để giữ hành vi yếu.
- Đợt audit ban đầu chỉ tạo báo cáo/backlog. Theo yêu cầu tiếp theo, đã sửa SEC-01/SEC-02; chưa commit/push.

## Cập nhật khắc phục SEC-01 và SEC-02

- Migration `0011_telemetry_rate_limits` thêm bảng `api_rate_buckets`. Hạn mức được cập nhật nguyên tử trong DB và cùng transaction với báo cáo, chia sẻ giữa các worker dùng chung DB. Không phụ thuộc bộ đếm RAM hoặc header IP do client tự gửi.
- Cửa sổ cố định: mỗi IP và mỗi tài khoản có tối đa **5 báo cáo/phút, 20/ngày**; toàn hệ thống **30/phút, 1.000/ngày**. Trả 429 với `Retry-After` nếu vượt hạn mức; không lưu thêm báo cáo hoặc gọi cảnh báo. Các cửa sổ cố định có thể cho phép burst tại thời điểm đổi cửa sổ.
- Các bucket hết hạn được dọn trên request được tiếp nhận tiếp theo. IP được băm trước khi đưa vào khóa bucket; hash không được xem là mã hóa danh tính IP.
- Middleware chặn body telemetry trên **32 KiB**, kể cả không có Content-Length/body chunked, trước khi parse JSON. Log tối đa **16.000 ký tự**, mô tả lỗi **2.000 ký tự**; request vẫn phải nằm trong giới hạn byte tổng.
- Dùng `BackgroundTasks` thay vì tạo task độc lập cho từng telemetry. Telegram chỉ có tối đa **4 lần gửi đồng thời/worker**; nếu đã đầy thì bỏ cảnh báo lần đó, báo cáo vẫn được lưu để admin xem. Đây là cơ chế giới hạn tải, chưa có queue retry bền vững.
- Chống lặp 5 phút theo fingerprint nội dung lỗi không chứa trace ID, dùng SHA-256. Cache có TTL và tối đa **1.024 khóa/worker**; giải phóng slot kể cả khi gửi lỗi.
- Escape mọi trường động trong các cảnh báo client/server/webhook trước khi ghép HTML. Lỗi kết nối Telegram chỉ log loại lỗi/mã HTTP, không log exception/response body. Cảnh báo server chỉ nhận tên loại exception thay vì nguyên văn lỗi có thể chứa tham số bí mật.
- Đã sao lưu DB local vào `.local/security-before-0011-*.sqlite`, nâng migration lên 0011 và chạy `alembic check` không còn diff. Số hàng ở users/wallets/orders/licenses không đổi.
- Bandit sau sửa không còn phát hiện mức medium/high. Việc không có finding của scanner không thay thế các kiểm thử hành vi.
- Toàn bộ backend sau sửa: **153/153 kiểm thử đạt** (208,77 giây), gồm 13 trường hợp mới cho quota, yêu cầu đồng thời, body chunked, escape HTML, chống lặp/TTL/cache, giới hạn gửi và bảo vệ nội dung secret khi log lỗi. Kiểm tra HTTP local: health 200, body telemetry quá lớn trả 413 với security headers. Không gửi Telegram/email thật trong kiểm thử.

### Khi triển khai bản sửa

1. Sao lưu DB và chạy `python -m alembic upgrade head` trước khi khởi động backend mới.
2. Chỉ cho backend nhận kết nối từ proxy tin cậy; Caddy hiện có nhiệm vụ thay header IP của client. Không public trực tiếp backend với cấu hình tin mọi forwarded IP.
3. Kiểm tra lại quota trên staging PostgreSQL/nhiều worker. Test concurrency hiện chạy SQLite; nhánh PostgreSQL dùng atomic `INSERT ... ON CONFLICT ... RETURNING` nhưng chưa kiểm thử trên server PostgreSQL thật trong lượt này.
4. Quan sát số báo cáo bị chặn/dung lượng DB; điều chỉnh các ngưỡng trong `backend/app/telemetry_limits.py` nếu lưu lượng hợp lệ cần cao hơn. Auth rate limit và chính sách updater chưa được thay đổi.

## Kế hoạch xử lý

- [x] SEC-01: quota dùng chung DB, giới hạn body/log, tải gửi cảnh báo, chống trùng và TTL.
- [x] SEC-02: escape markup và giảm dữ liệu nhạy cảm trong Telegram.
- [ ] Chốt SEC-03: updater public là chủ đích hay cần riêng tư.
- [ ] Tăng cường rate limit chung, xác minh email và CSP theo nhu cầu production.
- [ ] Sau sửa, thêm regression test kiểm hành vi an toàn, rồi kiểm tra lại trên staging HTTPS/PostgreSQL.

## Tài liệu đối chiếu

- [OWASP API4: Unrestricted Resource Consumption](https://api-security.owasp.org/editions/2023/en/0xa4-unrestricted-resource-consumption/) — định hướng quota/rate limit cho SEC-01.
- [OWASP Logging Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Logging_Cheat_Sheet.html) — đầu vào không tin cậy và dữ liệu nhạy cảm khi ghi log/cảnh báo.
- [OWASP Content Security Policy Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Content_Security_Policy_Cheat_Sheet.html) — tăng cường CSP, không thay thế kiểm soát XSS ở ứng dụng.
