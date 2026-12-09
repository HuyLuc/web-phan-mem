# Hợp đồng quản trị và phân phối

Tất cả đường dẫn dưới đây bắt đầu bằng `/api/v1`. API admin yêu cầu `Authorization: Bearer <access_token>` của admin; customer nhận 403, thiếu/sai token nhận 401. UUID và thời gian ISO-8601 UTC. Lỗi có `{detail, trace_id}`; 422 cho input sai, 404 khi không tồn tại, 409 khi thao tác trùng/xung đột.

## License

- `GET /admin/licenses?email=&license_key=&product_id=&status=&q=&limit=50&offset=0`: mảng license `{id,user_id,user_email,product_id,plan_id,license_key,status,max_devices,expires_at,performed_by,admin_note}`. `q` tìm tên sản phẩm/email/key.
- `POST /admin/licenses/manual`: `{user_email,plan_id,admin_note}` → 201, license như trên. Hạn và số máy lấy từ plan; không trừ ví; bắt buộc lý do 3–1000 ký tự.
- `POST /admin/licenses/{id}/extend`: `{days:1..36500,admin_note}` → license. Cộng ngày vào max(now,expires_at); từ chối license revoked/vĩnh viễn bằng 400; không đổi key.
- `POST /admin/licenses/{id}/revoke`: `{admin_note}` → license; thu hồi tất cả kích hoạt; lặp lại không làm thay đổi kết quả quyền truy cập.
- `GET /admin/licenses/{id}/activations`: mảng `{id,device_name,hwid_masked,app_version,activated_at,last_seen_at,revoked_at}`.
- `POST /admin/licenses/{id}/activations/{activation_id}/revoke`: `{admin_note}` → `{ok:true}`; lặp lại an toàn. Mỗi thao tác lưu audit bền vững `{actor_id,action,target_id,note,created_at}`.

## Đối soát

Giữ `POST /admin/webhooks/{id}/manual-credit` hiện hữu, không tạo route `/assign` khác nghĩa. Request giữ `{user_email,amount_vnd,admin_note}`; backend bắt buộc đối chiếu amount với tiền vào thực nhận đã lưu, chỉ nhận UNMATCHED. Response `{ok:true,user_email,amount_vnd,new_balance_vnd}`. Giao dịch đã cộng tự động/thủ công hoặc lần gán lặp trả 409; không cộng thêm. Amount sai/giao dịch chi trả 400. Ledger dùng đúng external_tx_ref gốc.

`POST /webhooks/bank`: trên PostgreSQL khóa giao dịch theo external_tx_ref trước khi kiểm tra trùng; nhận lại mã đã cộng ví hoặc đã ghi UNMATCHED trả `{status:"duplicate",message}` HTTP 200 và lưu DUPLICATE. Bản UNMATCHED gốc vẫn dành cho admin đối soát; retry không tự thay đổi số tiền/nội dung đã ghi. Nếu gặp UNIQUE race với writer khác, rollback toàn bộ phần thua trước khi trả duplicate. Không đổi response thành công lần đầu.

## Tra cứu và telemetry

- `GET /admin/support/search?q=<trace/email/license/deposit>&limit=50`: `{users:[],licenses:[],deposits:[],orders:[],webhooks:[],reports:[]}`. Kết quả chứa dữ liệu liên quan; không trả raw_payload/log_payload trong danh sách.
- Giữ `GET /admin/telemetry/reports?status=&q=&from_date=&to_date=&limit=50&offset=0` → mảng báo cáo hiện hữu.
- `GET /admin/telemetry/reports/{id}` → báo cáo kèm `log_payload`.
- Giữ `PATCH /admin/telemetry/reports/{id}` request `{status:"open"|"investigating"|"resolved"}` → `{status:"success",report_id,new_status}`; lưu audit.

## Báo cáo

- `GET /admin/dashboard?from_date=&to_date=`: `{actual_deposits_vnd,completed_revenue_vnd,refunded_amount_vnd,net_revenue_vnd,total_orders,active_licenses,unmatched_webhooks,open_reports}`.
- `POST /admin/wallets/adjust`: `{user_email,amount_vnd,admin_note}` → `{ok:true,balance_vnd,transaction_id}`; amount nguyên khác 0 trong ±1 tỷ, trừ vượt số dư trả 400; ledger/audit lưu người thao tác và lý do.

`from_date` bao gồm, `to_date` không bao gồm; ISO-8601 datetime, thiếu múi giờ hiểu UTC. Sai khoảng thời gian trả 422.

- Giữ `GET /admin/orders?status=&order_type=&from_date=&to_date=&limit=50&offset=0`.
- `GET /admin/deposits?status=&from_date=&to_date=&limit=50&offset=0` → mảng lệnh nạp `{id,user_id,deposit_code,expected_amount_vnd,actual_amount_vnd,bonus_amount_vnd,status,expires_at,paid_at,created_at}`.
- `GET /admin/wallet-transactions?user_email=&from_date=&to_date=&limit=50&offset=0` → mảng ledger `{id,user_id,tx_type,amount_vnd,balance_before_vnd,balance_after_vnd,reference_id,external_tx_ref,tag,performed_by,admin_note,created_at}`.
- Giữ `GET /admin/reports/orders/export-csv?from_date=&to_date=`.
- Thêm `GET /admin/reports/deposits/export-csv?from_date=&to_date=` và `GET /admin/reports/wallet-transactions/export-csv?from_date=&to_date=`.
- Ba CSV trả `text/csv; charset=utf-8`, UTF-8 BOM, Content-Disposition attachment; bảo vệ ô công thức spreadsheet. Không có token trong query string.

## Email, nhắc hạn và R2

- Giữ `POST /admin/cron/check-expiring-licenses` → `{ok:boolean,reminded_count,failed_count}`; ok=false khi có lỗi gửi, số nhắc thành công chỉ tính lần chạy này. Một reminder được nhận diện bằng license + hạn hiện tại + mốc ngày. Lỗi gửi được lưu để lần sau thử lại; nhắc đã gửi không gửi lại. CLI `python -m app.cli remind-expiring-licenses` có cùng hành vi, exit 2 nếu có lỗi gửi.
- Email hỗ trợ cấu hình `EMAIL_PROVIDER=disabled|memory|resend|brevo|smtp`; disabled không báo đã gửi, memory chỉ development/test. Tên biến và hướng dẫn đầy đủ trong `backend/OPERATIONS.md` sau triển khai. Không có khóa thực trong tài liệu.
- Giữ `POST /admin/releases/{id}/assets/upload-url?filename=&platform=` → `{object_key,upload_url,expires_in_seconds:3600}`; URL PUT ký S3 thật. Thiếu R2 nhận 503.
- Giữ `POST /admin/releases/{id}/assets` theo schema hiện hữu.
- `PATCH /admin/releases/{id}`: `{is_published:boolean}` → release hiện hữu; lưu audit và published_at khi phát hành.

Release trả `{id,product_id,version,changelog_md,is_published,published_at,created_at}`; GET danh sách có thêm `assets`. Asset trả `{id,release_id,platform,file_type,file_size_bytes,sha256_hash,r2_object_key,tauri_signature,created_at}`. Timestamp là ISO-8601 UTC; created_at không đổi khi publish/unpublish. Admin sắp xếp release và assets theo created_at DESC, id DESC khi bằng thời gian; draft vẫn có published_at=null khi tạo. Tạo trùng version trong một sản phẩm hoặc trùng platform/file_type trong một release trả 409.

Cần migration `0005_release_asset_created_at` trước khi dùng mã mới: timestamp dữ liệu cũ chỉ suy diễn từ published_at/thời điểm migration, asset dùng timestamp suy diễn của release cha; không dùng làm bằng chứng thời điểm tạo/upload thực tế. Migration không sửa trạng thái publish. Với release cũ đã published nhưng thiếu published_at, updater dùng created_at suy diễn cho pub_date để trả ngày UTC hợp lệ, không ghi lại published_at vào DB.
- Giữ `GET /products/{slug}/downloads/{platform}` và `GET /releases/{slug}/{target}/{current_version}`. URL GET ký S3 thật, hạn 600 giây. Updater không có chữ ký thật không được cung cấp (204 nếu không có bản hợp lệ). Bổ sung alias chuẩn tài liệu `GET /releases/{slug}/{target}/{arch}/{current_version}`; ghép platform `target-arch`. Thành công updater vẫn `{version,notes,pub_date,url,signature}`.

`GET /admin/reports/revenue` hiện hữu: net_revenue_vnd bằng tổng đơn COMPLETED; đơn REFUNDED đã bị loại khỏi tổng COMPLETED nên không trừ hai lần. Dashboard dùng cùng quy tắc.

Tài liệu này được viết trước triển khai và cập nhật theo mã sau triển khai. Giới hạn gửi email sau khi tiến trình chết và hướng dẫn migration/quay lui nằm trong `OPERATIONS.md`.
