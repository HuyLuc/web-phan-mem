"""Persist payOS payment link identity separately from the immutable ledger."""
from alembic import op
import sqlalchemy as sa

revision = '0012_payos_payments'
down_revision = '0011_telemetry_rate_limits'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('payos_payments',
        sa.Column('deposit_id', sa.Uuid(), sa.ForeignKey('deposit_orders.id'), primary_key=True),
        sa.Column('order_code', sa.BigInteger(), nullable=False, unique=True),
        sa.Column('payment_link_id', sa.String(64), unique=True),
        sa.Column('checkout_url', sa.Text()),
        sa.Column('qr_code', sa.Text()),
        sa.Column('bank_bin', sa.String(20)),
        sa.Column('account_number', sa.String(64)),
        sa.Column('account_name', sa.String(200)),
        sa.Column('description', sa.String(200)),
        sa.Column('created_at', sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))


def downgrade():
    op.drop_table('payos_payments')
