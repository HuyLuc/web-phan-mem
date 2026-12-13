"""Persistent, idempotent customer notifications."""
from alembic import op
import sqlalchemy as sa

revision = '0009_customer_notifications'
down_revision = '0008_product_discovery'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('notifications',
        sa.Column('id',sa.Uuid(),primary_key=True),
        sa.Column('user_id',sa.Uuid(),sa.ForeignKey('users.id',ondelete='CASCADE'),nullable=False,index=True),
        sa.Column('event_key',sa.String(180),nullable=False),
        sa.Column('title',sa.String(160),nullable=False),
        sa.Column('body',sa.Text(),nullable=False),
        sa.Column('href',sa.String(500),nullable=False),
        sa.Column('read_at',sa.DateTime(timezone=True)),
        sa.Column('created_at',sa.DateTime(timezone=True),server_default=sa.func.now(),nullable=False),
        sa.UniqueConstraint('user_id','event_key'))


def downgrade():
    op.drop_table('notifications')
