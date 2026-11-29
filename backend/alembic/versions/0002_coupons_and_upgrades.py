"""Add coupons table and order discount/upgrade fields."""

from alembic import op
import sqlalchemy as sa

revision = "0002_coupons_and_upgrades"
down_revision = "0001_initial"
branch_labels = None
depends_on = None


def upgrade():
    op.create_table(
        "coupons",
        sa.Column("id", sa.Uuid(), nullable=False),
        sa.Column("code", sa.String(length=50), nullable=False),
        sa.Column("discount_type", sa.String(length=20), nullable=False),
        sa.Column("discount_value", sa.BigInteger(), nullable=False),
        sa.Column("max_discount_vnd", sa.BigInteger(), nullable=True),
        sa.Column("min_order_amount_vnd", sa.BigInteger(), server_default="0", nullable=False),
        sa.Column("max_uses", sa.Integer(), server_default="0", nullable=False),
        sa.Column("used_count", sa.Integer(), server_default="0", nullable=False),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=True),
        sa.Column("is_active", sa.Boolean(), server_default="true", nullable=False),
        sa.Column("product_id", sa.Uuid(), nullable=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.text("CURRENT_TIMESTAMP"), nullable=False),
        sa.PrimaryKeyConstraint("id", name="pk_coupons"),
        sa.ForeignKeyConstraint(["product_id"], ["products.id"], name="fk_coupons_product_id_products"),
        sa.UniqueConstraint("code", name="uq_coupons_code"),
        sa.CheckConstraint("discount_value > 0", name="ck_coupons_positive_discount_value"),
        sa.CheckConstraint("max_uses >= 0", name="ck_coupons_nonnegative_max_uses"),
        sa.CheckConstraint("used_count >= 0", name="ck_coupons_nonnegative_used_count"),
        sa.CheckConstraint("min_order_amount_vnd >= 0", name="ck_coupons_nonnegative_min_order"),
    )
    op.create_index("ix_coupons_code", "coupons", ["code"])

    with op.batch_alter_table("orders") as batch_op:
        batch_op.add_column(sa.Column("coupon_id", sa.Uuid(), nullable=True))
        batch_op.add_column(sa.Column("discount_amount_vnd", sa.BigInteger(), server_default="0", nullable=False))
        batch_op.add_column(sa.Column("original_amount_vnd", sa.BigInteger(), nullable=True))
        batch_op.create_foreign_key("fk_orders_coupon_id_coupons", "coupons", ["coupon_id"], ["id"])
        batch_op.create_index("ix_orders_coupon_id", ["coupon_id"])


def downgrade():
    with op.batch_alter_table("orders") as batch_op:
        batch_op.drop_constraint("fk_orders_coupon_id_coupons", type_="foreignkey")
        batch_op.drop_index("ix_orders_coupon_id")
        batch_op.drop_column("original_amount_vnd")
        batch_op.drop_column("discount_amount_vnd")
        batch_op.drop_column("coupon_id")

    op.drop_index("ix_coupons_code", table_name="coupons")
    op.drop_table("coupons")
