"""Add creation timestamps for releases and assets without publishing drafts.

Historical timestamps are inferred, not recovered creation times.
"""
from alembic import op
import sqlalchemy as sa

revision = "0005_release_asset_created_at"
down_revision = "0004_audit_and_license_reminders"
branch_labels = None
depends_on = None


def upgrade():
    op.add_column("releases", sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))
    op.add_column("release_assets", sa.Column("created_at", sa.DateTime(timezone=True), nullable=True))
    # No historical creation time exists. Prefer known publication time; otherwise migration time.
    op.execute(sa.text("UPDATE releases SET created_at = COALESCE(published_at, CURRENT_TIMESTAMP)"))
    op.execute(sa.text("""UPDATE release_assets SET created_at = COALESCE(
        (SELECT releases.created_at FROM releases WHERE releases.id = release_assets.release_id),
        CURRENT_TIMESTAMP)"""))
    for table in ("releases", "release_assets"):
        with op.batch_alter_table(table) as batch:
            batch.alter_column("created_at", existing_type=sa.DateTime(timezone=True),
                nullable=False, server_default=sa.func.now())


def downgrade():
    for table in ("release_assets", "releases"):
        with op.batch_alter_table(table) as batch:
            batch.drop_column("created_at")
