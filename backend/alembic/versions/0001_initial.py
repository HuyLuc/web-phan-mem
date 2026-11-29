"""Create the initial storefront schema."""

from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects import postgresql

revision = "0001_initial"
down_revision = None
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "products",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("slug", sa.String(length=100), nullable=False),
        sa.Column("name", sa.String(length=200), nullable=False),
        sa.Column("short_description", sa.Text(), nullable=False),
        sa.Column("content_md", sa.Text(), nullable=False),
        sa.Column("is_free", sa.Boolean(), nullable=False),
        sa.Column(
            "status", sa.String(length=20), server_default="draft", nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('draft', 'published', 'archived')",
            name=op.f("ck_products_status_values"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_products")),
        sa.UniqueConstraint("slug", name=op.f("uq_products_slug")),
    )
    op.create_table(
        "users",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("email", sa.String(length=255), nullable=False),
        sa.Column("password_hash", sa.String(length=255), nullable=True),
        sa.Column("google_id", sa.String(length=255), nullable=True),
        sa.Column("full_name", sa.String(length=150), nullable=False),
        sa.Column(
            "role", sa.String(length=20), server_default="customer", nullable=False
        ),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "role IN ('customer', 'admin')", name=op.f("ck_users_role_values")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_users")),
        sa.UniqueConstraint("email", name=op.f("uq_users_email")),
        sa.UniqueConstraint("google_id", name=op.f("uq_users_google_id")),
    )
    op.create_table(
        "webhook_logs",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("provider", sa.String(length=30), nullable=False),
        sa.Column("external_tx_ref", sa.String(length=150), nullable=False),
        sa.Column(
            "raw_payload",
            sa.JSON().with_variant(postgresql.JSONB(), "postgresql"),
            nullable=False,
        ),
        sa.Column("match_status", sa.String(length=30), nullable=False),
        sa.Column("error_message", sa.Text(), nullable=True),
        sa.Column(
            "processed_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "match_status IN ('MATCHED', 'MISMATCH_AMOUNT', 'REUSED_QR', 'UNMATCHED', 'DUPLICATE')",
            name=op.f("ck_webhook_logs_match_status_values"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_webhook_logs")),
    )
    op.create_index(
        op.f("ix_webhook_logs_external_tx_ref"),
        "webhook_logs",
        ["external_tx_ref"],
        unique=False,
    )
    op.create_table(
        "client_error_reports",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("trace_id", sa.String(length=32), nullable=False),
        sa.Column("source", sa.String(length=20), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=True),
        sa.Column("license_key", sa.String(length=64), nullable=True),
        sa.Column("app_version", sa.String(length=30), nullable=True),
        sa.Column("os_info", sa.String(length=100), nullable=True),
        sa.Column("error_summary", sa.Text(), nullable=False),
        sa.Column("log_payload", sa.Text(), nullable=False),
        sa.Column(
            "status", sa.String(length=20), server_default="open", nullable=False
        ),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "source IN ('web_frontend', 'backend_api', 'tauri_app')",
            name=op.f("ck_client_error_reports_source_values"),
        ),
        sa.CheckConstraint(
            "status IN ('open', 'investigating', 'resolved')",
            name=op.f("ck_client_error_reports_status_values"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_client_error_reports_user_id_users"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_client_error_reports")),
        sa.UniqueConstraint("trace_id", name=op.f("uq_client_error_reports_trace_id")),
    )
    op.create_index(
        op.f("ix_client_error_reports_user_id"),
        "client_error_reports",
        ["user_id"],
        unique=False,
    )
    op.create_table(
        "deposit_orders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("deposit_code", sa.String(length=30), nullable=False),
        sa.Column("expected_amount_vnd", sa.BigInteger(), nullable=False),
        sa.Column("actual_amount_vnd", sa.BigInteger(), nullable=True),
        sa.Column(
            "status", sa.String(length=20), server_default="PENDING", nullable=False
        ),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("paid_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('PENDING', 'PAID', 'PAID_MISMATCH', 'EXPIRED')",
            name=op.f("ck_deposit_orders_status_values"),
        ),
        sa.CheckConstraint(
            "actual_amount_vnd > 0",
            name=op.f("ck_deposit_orders_positive_actual_amount"),
        ),
        sa.CheckConstraint(
            "expected_amount_vnd > 0",
            name=op.f("ck_deposit_orders_positive_expected_amount"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_deposit_orders_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_deposit_orders")),
        sa.UniqueConstraint(
            "deposit_code", name=op.f("uq_deposit_orders_deposit_code")
        ),
    )
    op.create_index(
        op.f("ix_deposit_orders_user_id"), "deposit_orders", ["user_id"], unique=False
    )
    op.create_table(
        "product_plans",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=50), nullable=False),
        sa.Column("name", sa.String(length=100), nullable=False),
        sa.Column("price_vnd", sa.BigInteger(), nullable=False),
        sa.Column("duration_days", sa.Integer(), nullable=True),
        sa.Column("max_devices", sa.Integer(), nullable=False),
        sa.Column("is_active", sa.Boolean(), server_default=sa.true(), nullable=False),
        sa.CheckConstraint(
            "duration_days > 0", name=op.f("ck_product_plans_positive_duration")
        ),
        sa.CheckConstraint(
            "max_devices > 0", name=op.f("ck_product_plans_positive_device_limit")
        ),
        sa.CheckConstraint(
            "price_vnd >= 0", name=op.f("ck_product_plans_nonnegative_price")
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_product_plans_product_id_products"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_product_plans")),
        sa.UniqueConstraint(
            "product_id", "code", name=op.f("uq_product_plans_product_id")
        ),
    )
    op.create_table(
        "refresh_sessions",
        sa.Column("token_hash", sa.String(length=64), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.ForeignKeyConstraint(
            ["user_id"],
            ["users.id"],
            name=op.f("fk_refresh_sessions_user_id_users"),
            ondelete="CASCADE",
        ),
        sa.PrimaryKeyConstraint("token_hash", name=op.f("pk_refresh_sessions")),
    )
    op.create_index(
        op.f("ix_refresh_sessions_expires_at"),
        "refresh_sessions",
        ["expires_at"],
        unique=False,
    )
    op.create_index(
        op.f("ix_refresh_sessions_user_id"),
        "refresh_sessions",
        ["user_id"],
        unique=False,
    )
    op.create_table(
        "releases",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("version", sa.String(length=64), nullable=False),
        sa.Column("changelog_md", sa.Text(), nullable=False),
        sa.Column(
            "is_published", sa.Boolean(), server_default=sa.false(), nullable=False
        ),
        sa.Column("published_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_releases_product_id_products"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_releases")),
        sa.UniqueConstraint(
            "product_id", "version", name=op.f("uq_releases_product_id")
        ),
    )
    op.create_table(
        "system_settings",
        sa.Column("key", sa.String(length=100), nullable=False),
        sa.Column(
            "value",
            sa.JSON().with_variant(postgresql.JSONB(), "postgresql"),
            nullable=False,
        ),
        sa.Column("description", sa.Text(), nullable=False),
        sa.Column("updated_by", sa.Uuid(), nullable=True),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.ForeignKeyConstraint(
            ["updated_by"],
            ["users.id"],
            name=op.f("fk_system_settings_updated_by_users"),
        ),
        sa.PrimaryKeyConstraint("key", name=op.f("pk_system_settings")),
    )
    op.create_table(
        "wallet_transactions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("tx_type", sa.String(length=30), nullable=False),
        sa.Column("amount_vnd", sa.BigInteger(), nullable=False),
        sa.Column("balance_before_vnd", sa.BigInteger(), nullable=False),
        sa.Column("balance_after_vnd", sa.BigInteger(), nullable=False),
        sa.Column("reference_id", sa.Uuid(), nullable=True),
        sa.Column("external_tx_ref", sa.String(length=150), nullable=True),
        sa.Column("tag", sa.String(length=30), nullable=True),
        sa.Column("performed_by", sa.Uuid(), nullable=True),
        sa.Column("admin_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "tx_type IN ('DEPOSIT', 'PURCHASE', 'RENEWAL', 'UPGRADE', 'REFUND_TO_WALLET', 'ADMIN_ADJUST', 'BONUS', 'AFFILIATE_COMMISSION')",
            name=op.f("ck_wallet_transactions_tx_type_values"),
        ),
        sa.CheckConstraint(
            "balance_after_vnd = balance_before_vnd + amount_vnd",
            name=op.f("ck_wallet_transactions_balanced_entry"),
        ),
        sa.CheckConstraint(
            "balance_before_vnd >= 0 AND balance_after_vnd >= 0",
            name=op.f("ck_wallet_transactions_nonnegative_balances"),
        ),
        sa.ForeignKeyConstraint(
            ["performed_by"],
            ["users.id"],
            name=op.f("fk_wallet_transactions_performed_by_users"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_wallet_transactions_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_wallet_transactions")),
        sa.UniqueConstraint(
            "external_tx_ref", name=op.f("uq_wallet_transactions_external_tx_ref")
        ),
    )
    op.create_index(
        op.f("ix_wallet_transactions_user_id"),
        "wallet_transactions",
        ["user_id"],
        unique=False,
    )
    op.create_table(
        "wallets",
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("balance_vnd", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column(
            "updated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "balance_vnd >= 0", name=op.f("ck_wallets_nonnegative_balance")
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_wallets_user_id_users")
        ),
        sa.PrimaryKeyConstraint("user_id", name=op.f("pk_wallets")),
    )
    op.create_table(
        "licenses",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("plan_id", sa.Uuid(), nullable=False),
        sa.Column("license_key", sa.String(length=64), nullable=False),
        sa.Column(
            "status", sa.String(length=20), server_default="active", nullable=False
        ),
        sa.Column("max_devices", sa.Integer(), nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("performed_by", sa.Uuid(), nullable=True),
        sa.Column("admin_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "status IN ('active', 'expired', 'revoked')",
            name=op.f("ck_licenses_status_values"),
        ),
        sa.CheckConstraint(
            "max_devices > 0", name=op.f("ck_licenses_positive_device_limit")
        ),
        sa.ForeignKeyConstraint(
            ["performed_by"], ["users.id"], name=op.f("fk_licenses_performed_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["plan_id"],
            ["product_plans.id"],
            name=op.f("fk_licenses_plan_id_product_plans"),
        ),
        sa.ForeignKeyConstraint(
            ["product_id"],
            ["products.id"],
            name=op.f("fk_licenses_product_id_products"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_licenses_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_licenses")),
        sa.UniqueConstraint("license_key", name=op.f("uq_licenses_license_key")),
    )
    op.create_index(op.f("ix_licenses_plan_id"), "licenses", ["plan_id"], unique=False)
    op.create_index(
        op.f("ix_licenses_product_id"), "licenses", ["product_id"], unique=False
    )
    op.create_index(op.f("ix_licenses_user_id"), "licenses", ["user_id"], unique=False)
    op.create_table(
        "release_assets",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("release_id", sa.Uuid(), nullable=False),
        sa.Column("platform", sa.String(length=64), nullable=False),
        sa.Column("file_type", sa.String(length=30), nullable=False),
        sa.Column("r2_object_key", sa.Text(), nullable=False),
        sa.Column("file_size_bytes", sa.BigInteger(), nullable=False),
        sa.Column("sha256_hash", sa.String(length=64), nullable=False),
        sa.Column("tauri_signature", sa.Text(), nullable=True),
        sa.CheckConstraint(
            "file_type IN ('installer', 'updater_bundle')",
            name=op.f("ck_release_assets_file_type_values"),
        ),
        sa.CheckConstraint(
            "file_size_bytes >= 0", name=op.f("ck_release_assets_nonnegative_size")
        ),
        sa.ForeignKeyConstraint(
            ["release_id"],
            ["releases.id"],
            name=op.f("fk_release_assets_release_id_releases"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_release_assets")),
        sa.UniqueConstraint(
            "release_id",
            "platform",
            "file_type",
            name=op.f("uq_release_assets_release_id"),
        ),
    )
    op.create_table(
        "license_activations",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("license_id", sa.Uuid(), nullable=False),
        sa.Column("hwid", sa.String(length=128), nullable=False),
        sa.Column("device_name", sa.String(length=150), nullable=False),
        sa.Column("app_version", sa.String(length=30), nullable=False),
        sa.Column(
            "activated_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column(
            "last_seen_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.Column("revoked_at", sa.DateTime(timezone=True), nullable=True),
        sa.ForeignKeyConstraint(
            ["license_id"],
            ["licenses.id"],
            name=op.f("fk_license_activations_license_id_licenses"),
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_license_activations")),
    )
    op.create_index(
        op.f("ix_license_activations_license_id"),
        "license_activations",
        ["license_id"],
        unique=False,
    )
    op.create_index(
        "uq_license_activations_active_device",
        "license_activations",
        ["license_id", "hwid"],
        unique=True,
        postgresql_where=sa.text("revoked_at IS NULL"),
        sqlite_where=sa.text("revoked_at IS NULL"),
    )
    op.create_table(
        "orders",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("order_code", sa.String(length=30), nullable=False),
        sa.Column("user_id", sa.Uuid(), nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=False),
        sa.Column("plan_id", sa.Uuid(), nullable=False),
        sa.Column("order_type", sa.String(length=20), nullable=False),
        sa.Column("target_license_id", sa.Uuid(), nullable=True),
        sa.Column("amount_vnd", sa.BigInteger(), nullable=False),
        sa.Column(
            "status", sa.String(length=20), server_default="COMPLETED", nullable=False
        ),
        sa.Column("refund_method", sa.String(length=20), nullable=True),
        sa.Column("refund_reason", sa.Text(), nullable=True),
        sa.Column("refunded_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("performed_by", sa.Uuid(), nullable=True),
        sa.Column("admin_note", sa.Text(), nullable=True),
        sa.Column(
            "created_at",
            sa.DateTime(timezone=True),
            server_default=sa.func.now(),
            nullable=False,
        ),
        sa.CheckConstraint(
            "order_type IN ('NEW', 'RENEWAL', 'UPGRADE')", name=op.f("ck_orders_order_type_values")
        ),
        sa.CheckConstraint(
            "refund_method IN ('WALLET', 'BANK_TRANSFER')",
            name=op.f("ck_orders_refund_method_values"),
        ),
        sa.CheckConstraint(
            "status IN ('COMPLETED', 'REFUNDED')", name=op.f("ck_orders_status_values")
        ),
        sa.CheckConstraint(
            "amount_vnd >= 0", name=op.f("ck_orders_nonnegative_amount")
        ),
        sa.ForeignKeyConstraint(
            ["performed_by"], ["users.id"], name=op.f("fk_orders_performed_by_users")
        ),
        sa.ForeignKeyConstraint(
            ["plan_id"],
            ["product_plans.id"],
            name=op.f("fk_orders_plan_id_product_plans"),
        ),
        sa.ForeignKeyConstraint(
            ["product_id"], ["products.id"], name=op.f("fk_orders_product_id_products")
        ),
        sa.ForeignKeyConstraint(
            ["target_license_id"],
            ["licenses.id"],
            name=op.f("fk_orders_target_license_id_licenses"),
        ),
        sa.ForeignKeyConstraint(
            ["user_id"], ["users.id"], name=op.f("fk_orders_user_id_users")
        ),
        sa.PrimaryKeyConstraint("id", name=op.f("pk_orders")),
        sa.UniqueConstraint("order_code", name=op.f("uq_orders_order_code")),
    )
    op.create_index(op.f("ix_orders_plan_id"), "orders", ["plan_id"], unique=False)
    op.create_index(
        op.f("ix_orders_product_id"), "orders", ["product_id"], unique=False
    )
    op.create_index(
        op.f("ix_orders_target_license_id"),
        "orders",
        ["target_license_id"],
        unique=False,
    )
    op.create_index(op.f("ix_orders_user_id"), "orders", ["user_id"], unique=False)

    # JSON literals represent the same settings on PostgreSQL and SQLite.
    op.execute("""
        INSERT INTO system_settings (key, value, description) VALUES
            ('vietqr_bank_id', '""', 'Mã ngân hàng thụ hưởng'),
            ('vietqr_account_no', '""', 'Số tài khoản nhận tiền'),
            ('vietqr_account_name', '""', 'Tên chủ tài khoản thụ hưởng'),
            ('min_deposit_vnd', '10000', 'Số tiền tối thiểu khi tạo lệnh nạp'),
            ('qr_expire_minutes', '15', 'Thời hạn hiển thị mã QR theo phút'),
            ('deposit_code_prefix', '"NAP"', 'Tiền tố nội dung chuyển khoản'),
            ('offline_grace_days', '7', 'Số ngày được phép sử dụng ngoại tuyến'),
            ('renewal_remind_days', '[5,1]', 'Các mốc nhắc trước ngày hết hạn'),
            ('maintenance_mode', 'false', 'Chế độ bảo trì cửa hàng'),
            ('support_contact_url', '""', 'Đường dẫn liên hệ hỗ trợ'),
            ('support_email', '""', 'Địa chỉ email hỗ trợ')
    """)
    if op.get_context().dialect.name == "postgresql":
        op.execute("""
            CREATE FUNCTION reject_ledger_mutation() RETURNS trigger LANGUAGE plpgsql AS $$
            BEGIN
                RAISE EXCEPTION 'Wallet transactions are immutable';
            END;
            $$
        """)
        op.execute("""
            CREATE TRIGGER wallet_transactions_append_only
            BEFORE UPDATE OR DELETE OR TRUNCATE ON wallet_transactions
            FOR EACH STATEMENT EXECUTE FUNCTION reject_ledger_mutation()
        """)


def downgrade():
    if op.get_context().dialect.name == "postgresql":
        op.execute(
            "DROP TRIGGER wallet_transactions_append_only ON wallet_transactions"
        )
        op.execute("DROP FUNCTION reject_ledger_mutation()")
    op.drop_index(op.f("ix_orders_user_id"), table_name="orders")
    op.drop_index(op.f("ix_orders_target_license_id"), table_name="orders")
    op.drop_index(op.f("ix_orders_product_id"), table_name="orders")
    op.drop_index(op.f("ix_orders_plan_id"), table_name="orders")
    op.drop_table("orders")
    op.drop_index(
        "uq_license_activations_active_device",
        table_name="license_activations",
        postgresql_where=sa.text("revoked_at IS NULL"),
        sqlite_where=sa.text("revoked_at IS NULL"),
    )
    op.drop_index(
        op.f("ix_license_activations_license_id"), table_name="license_activations"
    )
    op.drop_table("license_activations")
    op.drop_table("release_assets")
    op.drop_index(op.f("ix_licenses_user_id"), table_name="licenses")
    op.drop_index(op.f("ix_licenses_product_id"), table_name="licenses")
    op.drop_index(op.f("ix_licenses_plan_id"), table_name="licenses")
    op.drop_table("licenses")
    op.drop_table("wallets")
    op.drop_index(
        op.f("ix_wallet_transactions_user_id"), table_name="wallet_transactions"
    )
    op.drop_table("wallet_transactions")
    op.drop_table("system_settings")
    op.drop_table("releases")
    op.drop_index(op.f("ix_refresh_sessions_user_id"), table_name="refresh_sessions")
    op.drop_index(op.f("ix_refresh_sessions_expires_at"), table_name="refresh_sessions")
    op.drop_table("refresh_sessions")
    op.drop_table("product_plans")
    op.drop_index(op.f("ix_deposit_orders_user_id"), table_name="deposit_orders")
    op.drop_table("deposit_orders")
    op.drop_index(
        op.f("ix_client_error_reports_user_id"), table_name="client_error_reports"
    )
    op.drop_table("client_error_reports")
    op.drop_index(op.f("ix_webhook_logs_external_tx_ref"), table_name="webhook_logs")
    op.drop_table("webhook_logs")
    op.drop_table("users")
    op.drop_table("products")
