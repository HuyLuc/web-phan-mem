"""Add opt-in shopping features without changing historical orders."""
from alembic import op
import sqlalchemy as sa
from sqlalchemy.dialects.postgresql import JSONB

revision = "0015_shopping"
down_revision = "0014_console"
branch_labels = None
depends_on = None


def upgrade():
    def created():
        return sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now())

    def pair():
        return (sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True),
                sa.Column("product_id", sa.Uuid(), sa.ForeignKey("products.id"), primary_key=True))

    op.create_table("favorites", *pair(), created())
    op.create_table("trial_claims", *pair(),
        sa.Column("license_id", sa.Uuid(), sa.ForeignKey("licenses.id"), nullable=False, unique=True))
    op.create_table("shop_offers",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("kind", sa.String(10), nullable=False),
        sa.Column("title", sa.String(100), nullable=False),
        sa.Column("plan_id", sa.Uuid(), sa.ForeignKey("product_plans.id"), nullable=False),
        sa.Column("second_id", sa.Uuid(), sa.ForeignKey("product_plans.id")),
        sa.Column("percent", sa.Integer(), nullable=False),
        sa.Column("days", sa.Integer(), nullable=False),
        sa.Column("starts_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("ends_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("enabled", sa.Boolean(), nullable=False), created())
    value = sa.JSON().with_variant(JSONB(), "postgresql")
    op.create_table("shop_purchases",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), nullable=False, index=True),
        sa.Column("deposit_id", sa.Uuid(), sa.ForeignKey("deposit_orders.id"), unique=True),
        sa.Column("request", value, nullable=False),
        sa.Column("quote", value, nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("orders", value, nullable=False), created())


def downgrade():
    for name in ("shop_purchases", "shop_offers", "trial_claims", "favorites"):
        op.drop_table(name)
