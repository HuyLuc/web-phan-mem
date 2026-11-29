"""Add referral system and deposit bonus fields."""

from alembic import op
import sqlalchemy as sa

revision = "0003_deposit_bonus_and_affiliate"
down_revision = "0002_coupons_and_upgrades"
branch_labels = None
depends_on = None


def upgrade():
    with op.batch_alter_table("users") as batch_op:
        batch_op.add_column(sa.Column("referral_code", sa.String(length=32), nullable=True))
        batch_op.add_column(sa.Column("referred_by_id", sa.Uuid(), nullable=True))
        batch_op.create_foreign_key("fk_users_referred_by_id_users", "users", ["referred_by_id"], ["id"])
        batch_op.create_unique_constraint("uq_users_referral_code", ["referral_code"])
        batch_op.create_index("ix_users_referral_code", ["referral_code"])

    with op.batch_alter_table("deposit_orders") as batch_op:
        batch_op.add_column(sa.Column("bonus_amount_vnd", sa.BigInteger(), server_default="0", nullable=False))

    op.create_table(
        "referral_commissions",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("referrer_id", sa.Uuid(), nullable=False),
        sa.Column("referred_user_id", sa.Uuid(), nullable=False),
        sa.Column("order_id", sa.Uuid(), nullable=False),
        sa.Column("order_amount_vnd", sa.BigInteger(), nullable=False),
        sa.Column("commission_rate_percent", sa.Integer(), nullable=False),
        sa.Column("commission_amount_vnd", sa.BigInteger(), nullable=False),
        sa.Column("status", sa.String(length=20), server_default="PAID", nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_referral_commissions"),
        sa.ForeignKeyConstraint(["referrer_id"], ["users.id"], name="fk_referral_commissions_referrer_id_users"),
        sa.ForeignKeyConstraint(["referred_user_id"], ["users.id"], name="fk_referral_commissions_referred_user_id_users"),
        sa.ForeignKeyConstraint(["order_id"], ["orders.id"], name="fk_referral_commissions_order_id_orders"),
        sa.UniqueConstraint("order_id", name="uq_referral_commissions_order_id"),
    )
    op.create_index("ix_referral_commissions_referrer_id", "referral_commissions", ["referrer_id"])
    op.create_index("ix_referral_commissions_referred_user_id", "referral_commissions", ["referred_user_id"])

    op.execute(
        sa.text("""
        INSERT INTO system_settings (key, value, description) VALUES
            ('deposit_promo_enabled', 'false', 'Bật/tắt chương trình khuyến mãi nạp tiền ví'),
            ('deposit_promo_percent', '10', 'Tỷ lệ % tiền thưởng khuyến mãi nạp ví'),
            ('deposit_promo_min_vnd', '200000', 'Mức nạp tối thiểu để được hưởng khuyến mãi (VNĐ)'),
            ('deposit_promo_title', '"Tặng 10% giá trị nạp ví từ 200.000đ"', 'Tiêu đề thông điệp khuyến mãi nạp ví'),
            ('affiliate_enabled', 'true', 'Bật/tắt hệ thống tiếp thị liên kết (Affiliate)'),
            ('affiliate_commission_percent', '10', 'Tỷ lệ % hoa hồng trích thưởng cho người giới thiệu')
        ON CONFLICT (key) DO NOTHING;
        """)
    )


def downgrade():
    op.drop_index("ix_referral_commissions_referred_user_id", table_name="referral_commissions")
    op.drop_index("ix_referral_commissions_referrer_id", table_name="referral_commissions")
    op.drop_table("referral_commissions")

    with op.batch_alter_table("deposit_orders") as batch_op:
        batch_op.drop_column("bonus_amount_vnd")

    with op.batch_alter_table("users") as batch_op:
        batch_op.drop_constraint("fk_users_referred_by_id_users", type_="foreignkey")
        batch_op.drop_constraint("uq_users_referral_code", type_="unique")
        batch_op.drop_index("ix_users_referral_code")
        batch_op.drop_column("referred_by_id")
        batch_op.drop_column("referral_code")
