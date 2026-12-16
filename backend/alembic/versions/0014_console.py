"""Anonymous daily page counts and latest customer session."""
from alembic import op
import sqlalchemy as sa

revision = "0014_console"
down_revision = "0013_community"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("last_session_at", sa.DateTime(timezone=True), nullable=True))
    op.create_table("daily_page_views",
        sa.Column("day", sa.Date(), primary_key=True),
        sa.Column("page", sa.String(24), primary_key=True),
        sa.Column("views", sa.BigInteger(), nullable=False),
        sa.Column("first_at", sa.DateTime(timezone=True), nullable=False))


def downgrade():
    op.drop_table("daily_page_views")
    op.drop_column("users", "last_session_at")
