"""Add moderated ideas and opt-in product announcements."""
from uuid import UUID
import sqlalchemy as sa
from alembic import op

revision = "0013_community"
down_revision = "0012_payos_payments"
branch_labels = None
depends_on = None


def upgrade():
    ideas = op.create_table("community_ideas",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("title", sa.String(100), nullable=False),
        sa.Column("body", sa.String(1500), nullable=False),
        sa.Column("status", sa.String(16), nullable=False),
        sa.Column("editorial", sa.Boolean(), nullable=False),
        sa.Column("created_at", sa.DateTime(timezone=True), nullable=False, server_default=sa.func.now()))
    op.create_table("idea_votes",
        sa.Column("idea_id", sa.Uuid(), sa.ForeignKey("community_ideas.id"), primary_key=True),
        sa.Column("user_id", sa.Uuid(), sa.ForeignKey("users.id"), primary_key=True))
    op.create_table("subscribers",
        sa.Column("id", sa.Uuid(), primary_key=True),
        sa.Column("email", sa.String(255), nullable=False, unique=True),
        sa.Column("token_hash", sa.String(64), unique=True),
        sa.Column("requested_at", sa.DateTime(timezone=True), nullable=False),
        sa.Column("confirmed_at", sa.DateTime(timezone=True)))
    op.create_table("product_notices",
        sa.Column("product_id", sa.Uuid(), sa.ForeignKey("products.id"), primary_key=True),
        sa.Column("subscriber_id", sa.Uuid(), sa.ForeignKey("subscribers.id", ondelete="CASCADE"), primary_key=True),
        sa.Column("created_at", sa.DateTime(timezone=True), server_default=sa.func.now(), nullable=False))
    topics = [
        ("Đổi tên tệp hàng loạt", "Đặt tên theo ngày, thêm số thứ tự và xem trước thay đổi để tránh nhầm tệp."),
        ("Nén ảnh theo dung lượng", "Chọn một thư mục ảnh và giới hạn dung lượng cho từng ảnh, giữ nguyên bản gốc."),
        ("Sắp xếp thư mục Tải xuống", "Gom tài liệu, ảnh và bộ cài vào các thư mục riêng sau khi bạn xem và duyệt danh sách."),
    ]
    op.bulk_insert(ideas, [dict(id=UUID(int=i), title=t, body=b, editorial=True, status="public")
                           for i, (t, b) in enumerate(topics, 1)])


def downgrade():
    for table in ("product_notices", "subscribers", "idea_votes", "community_ideas"):
        op.drop_table(table)
