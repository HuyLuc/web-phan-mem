"""One-use password recovery and access-token revocation."""
from alembic import op
import sqlalchemy as sa

revision = "0006_password_recovery"
down_revision = "0005_release_asset_created_at"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("users", sa.Column("auth_version", sa.Integer(), nullable=False, server_default="0"))
    op.create_table("password_resets",
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("token_hash", sa.String(64), nullable=False, unique=True),
        sa.Column("expires_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False))


def downgrade():
    op.drop_table("password_resets")
    with op.batch_alter_table("users") as batch:
        batch.drop_column("auth_version")
