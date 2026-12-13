"""Verified-purchase reviews with moderation."""
from alembic import op
import sqlalchemy as sa

revision = '0010_verified_reviews'
down_revision = '0009_customer_notifications'
branch_labels = None
depends_on = None


def upgrade():
    op.create_table('product_reviews',
        sa.Column('id',sa.Uuid(),primary_key=True),
        sa.Column('user_id',sa.Uuid(),sa.ForeignKey('users.id'),nullable=False,index=True),
        sa.Column('product_id',sa.Uuid(),sa.ForeignKey('products.id'),nullable=False,index=True),
        sa.Column('rating',sa.Integer(),nullable=False),sa.Column('body',sa.Text(),nullable=False),
        sa.Column('status',sa.String(20),nullable=False,server_default='pending'),
        sa.Column('moderated_by',sa.Uuid(),sa.ForeignKey('users.id')),
        sa.Column('moderation_note',sa.String(500)),
        sa.Column('created_at',sa.DateTime(timezone=True),server_default=sa.func.now(),nullable=False),
        sa.Column('updated_at',sa.DateTime(timezone=True),server_default=sa.func.now(),nullable=False),
        sa.UniqueConstraint('user_id','product_id'),
        sa.CheckConstraint('rating BETWEEN 1 AND 5',name='rating_range'),
        sa.CheckConstraint("status IN ('pending','approved','hidden')",name='status_values'))


def downgrade():
    op.drop_table('product_reviews')
