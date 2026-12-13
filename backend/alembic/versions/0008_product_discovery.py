"""Explicit product platforms, categories, and accent-insensitive search."""
from alembic import op
import sqlalchemy as sa
import unicodedata

revision = '0008_product_discovery'
down_revision = '0007_customer_support'
branch_labels = None
depends_on = None


def upgrade():
    op.add_column('products', sa.Column('category', sa.String(32)))
    for platform in ('windows','macos','linux'):
        op.add_column('products', sa.Column('supports_'+platform, sa.Boolean(), nullable=False, server_default=sa.false()))
    op.add_column('products', sa.Column('search_text', sa.Text(), nullable=False, server_default=''))
    connection = op.get_bind()
    products = list(connection.execute(sa.text('SELECT id, name, short_description FROM products')).mappings())
    for product in products:
        value = (product['name'] + ' ' + product['short_description']).casefold().replace('đ','d')
        normalized = ''.join(c for c in unicodedata.normalize('NFD',value) if not unicodedata.combining(c))
        connection.execute(sa.text('UPDATE products SET search_text=:value WHERE id=:id'), {'value':normalized,'id':product['id']})


def downgrade():
    with op.batch_alter_table('products') as batch:
        for column in ('search_text','supports_linux','supports_macos','supports_windows','category'):
            batch.drop_column(column)
