"""Shared telemetry admission quotas."""
from alembic import op
import sqlalchemy as sa

revision = '0011_telemetry_rate_limits'
down_revision = '0010_verified_reviews'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('api_rate_buckets',
        sa.Column('key', sa.String(96), primary_key=True),
        sa.Column('window_start', sa.BigInteger(), nullable=False),
        sa.Column('count', sa.Integer(), nullable=False),
        sa.Column('expires_at', sa.BigInteger(), nullable=False))
    op.create_index('ix_api_rate_buckets_expires_at', 'api_rate_buckets', ['expires_at'])


def downgrade():
    op.drop_table('api_rate_buckets')
