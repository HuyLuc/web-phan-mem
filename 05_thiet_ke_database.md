# 05. Thiết Kế Cơ Sở Dữ Liệu (PostgreSQL Schema)

Thiết kế tối ưu cho **PostgreSQL + FastAPI (SQLAlchemy/SQLModel)**, đảm bảo tính toàn vẹn dữ liệu tài chính (ACID), chống race condition khi cộng/trừ ví, hỗ trợ đa nền tảng Tauri, gia hạn, hoàn tiền nguyên tử và truy vết lỗi.

---

## 1. Nhóm Người dùng & Cấu hình hệ thống

### 1.1. `users`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | Mã định danh người dùng |
| `email` | VARCHAR(255) UNIQUE | Email đăng nhập |
| `password_hash` | VARCHAR(255) NULL | Argon2id hash (NULL nếu chỉ đăng nhập Google) |
| `google_id` | VARCHAR(255) UNIQUE NULL | ID từ Google OAuth |
| `full_name` | VARCHAR(150) | Tên hiển thị |
| `role` | VARCHAR(20) | `customer`, `admin` |
| `is_active` | BOOLEAN | Mặc định `true` |
| `created_at` | TIMESTAMPTZ | Ngày tạo |

### 1.2. `system_settings` (Cấu hình động chống hardcode)
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `key` | VARCHAR(100) (PK) | Ví dụ: `vietqr_bank_id`, `vietqr_account_no`, `offline_grace_days`, `min_deposit_vnd` |
| `value` | JSONB | Giá trị cấu hình linh hoạt |
| `description` | TEXT | Mô tả ý nghĩa tham số |
| `updated_by` | UUID (FK -> users) | Admin cập nhật gần nhất |
| `updated_at` | TIMESTAMPTZ | Thời gian cập nhật |

---

## 2. Nhóm Sản phẩm & Phân phối Tauri

### 2.1. `products`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `slug` | VARCHAR(100) UNIQUE | Dùng cho URL và API Auto-Update |
| `name` | VARCHAR(200) | Tên phần mềm |
| `short_description` | TEXT | Mô tả ngắn trên Storefront |
| `content_md` | TEXT | Nội dung trang chi tiết (Markdown) |
| `is_free` | BOOLEAN | `true`: Tải thẳng không cần đăng nhập/key; `false`: Trả phí/Freemium |
| `status` | VARCHAR(20) | `draft`, `published`, `archived` |
| `created_at` | TIMESTAMPTZ | |

### 2.2. `product_plans`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `product_id` | UUID (FK -> products) | |
| `code` | VARCHAR(50) | Ví dụ: `pro_monthly`, `pro_yearly`, `pro_lifetime` |
| `name` | VARCHAR(100) | Tên hiển thị gói |
| `price_vnd` | BIGINT | Giá bán (VNĐ, số nguyên) |
| `duration_days` | INT NULL | `30`, `365`, hoặc `NULL` (vĩnh viễn) |
| `max_devices` | INT | Số máy tối đa được kích hoạt cùng lúc |
| `is_active` | BOOLEAN | Cho phép mua mới/gia hạn |

### 2.3. `releases` & `release_assets`
* **`releases`**: `id`, `product_id`, `version` (SemVer, ví dụ `1.2.0`), `changelog_md`, `is_published`, `published_at`.
* **`release_assets`**: `id`, `release_id`, `platform` (`windows-x86_64`, `darwin-aarch64`, ...), `file_type` (`installer` hoặc `updater_bundle`), `r2_object_key`, `file_size_bytes`, `sha256_hash`, `tauri_signature` (TEXT, nội dung file `.sig`).

---

## 3. Nhóm Ví tiền, Sổ cái (Ledger) & Thanh toán VietQR

> **Quy tắc chống Race Condition:** Mọi thao tác thay đổi `wallets.balance_vnd` bắt buộc chạy trong 1 Database Transaction và thực hiện khóa dòng bằng `SELECT * FROM wallets WHERE user_id = :uid FOR UPDATE` trước khi kiểm tra số dư và cập nhật.

### 3.1. `wallets`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `user_id` | UUID (PK, FK -> users) | 1-1 với user |
| `balance_vnd` | BIGINT | Số dư hiện tại (`CHECK (balance_vnd >= 0)`) |
| `updated_at` | TIMESTAMPTZ | |

### 3.2. `deposit_orders` (Lệnh nạp VietQR)
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `user_id` | UUID (FK -> users) | |
| `deposit_code` | VARCHAR(30) UNIQUE | Mã nội dung chuyển khoản, ví dụ `NAP839201` |
| `expected_amount_vnd` | BIGINT | Số tiền dự kiến lúc tạo QR |
| `actual_amount_vnd` | BIGINT NULL | Số tiền thực nhận từ Webhook ngân hàng |
| `status` | VARCHAR(20) | `PENDING`, `PAID`, `PAID_MISMATCH`, `EXPIRED` |
| `expires_at` | TIMESTAMPTZ | Thời gian hết hạn hiển thị QR |
| `paid_at` | TIMESTAMPTZ NULL | Thời điểm Webhook xác nhận |
| `created_at` | TIMESTAMPTZ | |

### 3.3. `wallet_transactions` (Sổ cái bất biến - Ledger)
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `user_id` | UUID (FK -> users) | |
| `tx_type` | VARCHAR(30) | `DEPOSIT`, `PURCHASE`, `RENEWAL`, `REFUND_TO_WALLET`, `ADMIN_ADJUST` |
| `amount_vnd` | BIGINT | Dương (`+`) khi cộng tiền, Âm (`-`) khi trừ tiền |
| `balance_before_vnd` | BIGINT | Số dư trước giao dịch |
| `balance_after_vnd` | BIGINT | Số dư sau giao dịch |
| `reference_id` | UUID NULL | Trỏ tới `deposit_orders.id` hoặc `orders.id` |
| `external_tx_ref` | VARCHAR(150) UNIQUE NULL | Mã giao dịch ngân hàng (`bank_tx_id`) để chống cộng trùng (Idempotency) kể cả khi khách quét lại QR cũ |
| `tag` | VARCHAR(30) NULL | Ví dụ: `REUSED_QR`, `AMOUNT_MISMATCH`, `PROMO_BONUS` |
| `performed_by` | UUID NULL (FK -> users) | ID Admin nếu là thao tác thủ công |
| `admin_note` | TEXT NULL | Lý do điều chỉnh/ghi chú đối soát |
| `created_at` | TIMESTAMPTZ | |

---

## 4. Nhóm Đơn hàng & Quản lý Bản quyền (License)

### 4.1. `orders`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `order_code` | VARCHAR(30) UNIQUE | Ví dụ `ORD-20261128-001` |
| `user_id` | UUID (FK -> users) | |
| `product_id` | UUID (FK -> products) | |
| `plan_id` | UUID (FK -> product_plans) | |
| `order_type` | VARCHAR(20) | `NEW` (mua mới) hoặc `RENEWAL` (gia hạn) |
| `target_license_id` | UUID NULL (FK -> licenses) | Gắn với License được cấp hoặc được gia hạn |
| `amount_vnd` | BIGINT | Số tiền thanh toán |
| `status` | VARCHAR(20) | `COMPLETED`, `REFUNDED` |
| `refund_method` | VARCHAR(20) NULL | `WALLET` (hoàn về ví web) hoặc `BANK_TRANSFER` (hoàn ra NH thực) |
| `refund_reason` | TEXT NULL | Lý do hoàn tiền |
| `refunded_at` | TIMESTAMPTZ NULL | |
| `performed_by` | UUID NULL (FK -> users) | Admin thực hiện hoàn tiền |
| `admin_note` | TEXT NULL | Ghi chú nội bộ |
| `created_at` | TIMESTAMPTZ | |

### 4.2. `licenses`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `user_id` | UUID (FK -> users) | |
| `product_id` | UUID (FK -> products) | |
| `plan_id` | UUID (FK -> product_plans) | |
| `license_key` | VARCHAR(64) UNIQUE | Mã kích hoạt |
| `status` | VARCHAR(20) | `active`, `expired`, `revoked` |
| `max_devices` | INT | Giới hạn số máy |
| `expires_at` | TIMESTAMPTZ NULL | `NULL` nếu vĩnh viễn |
| `performed_by` | UUID NULL (FK -> users) | Admin cấp tay/thu hồi |
| `admin_note` | TEXT NULL | Lý do cấp tay/thu hồi |
| `created_at` | TIMESTAMPTZ | |

### 4.3. `license_activations`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `license_id` | UUID (FK -> licenses) | |
| `hwid` | VARCHAR(128) | Mã băm phần cứng |
| `device_name` | VARCHAR(150) | Tên máy tính khách hàng |
| `app_version` | VARCHAR(30) | Phiên bản Tauri app |
| `activated_at` | TIMESTAMPTZ | |
| `last_seen_at` | TIMESTAMPTZ | Cập nhật mỗi lần Heartbeat |
| `revoked_at` | TIMESTAMPTZ NULL | Khác NULL khi thiết bị đã bị gỡ |

---

## 5. Nhóm Đối soát Webhook & Truy vết Sự cố

### 5.1. `webhook_logs`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `provider` | VARCHAR(30) | `sepay`, `payos`, `casso` |
| `external_tx_ref` | VARCHAR(150) | Mã giao dịch từ ngân hàng |
| `raw_payload` | JSONB | Toàn bộ dữ liệu gốc nhận được |
| `match_status` | VARCHAR(30) | `MATCHED`, `MISMATCH_AMOUNT`, `REUSED_QR`, `UNMATCHED`, `DUPLICATE` |
| `error_message` | TEXT NULL | |
| `processed_at` | TIMESTAMPTZ | |

### 5.2. `client_error_reports`
| Cột | Kiểu dữ liệu | Ghi chú |
| :--- | :--- | :--- |
| `id` | UUID (PK) | |
| `trace_id` | VARCHAR(32) UNIQUE | Mã truy vết hiển thị cho khách (ví dụ `ERR-8F92A1`) |
| `source` | VARCHAR(20) | `web_frontend`, `backend_api`, `tauri_app` |
| `user_id` | UUID NULL (FK -> users) | |
| `license_key` | VARCHAR(64) NULL | Nếu lỗi phát sinh từ Desktop App |
| `app_version` | VARCHAR(30) NULL | |
| `os_info` | VARCHAR(100) NULL | Ví dụ `Windows 11 23H2 x64` |
| `error_summary` | TEXT | Mô tả ngắn của lỗi / lời nhắn khách |
| `log_payload` | TEXT | 100–200 dòng log gần nhất hoặc stack trace |
| `status` | VARCHAR(20) | `open`, `investigating`, `resolved` |
| `created_at` | TIMESTAMPTZ | |
