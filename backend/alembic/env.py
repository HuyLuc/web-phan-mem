import asyncio

from alembic import context
from sqlalchemy import pool
from sqlalchemy.ext.asyncio import create_async_engine

from app.config import get_settings
from app.models import Base


def run_migrations(connection=None):
    options = {"target_metadata": Base.metadata, "compare_type": True}
    if connection is None:
        options.update(url=get_settings().database_url, literal_binds=True)
    else:
        options.update(connection=connection)
    context.configure(**options)
    with context.begin_transaction():
        context.run_migrations()


async def run_online():
    engine = create_async_engine(get_settings().database_url, poolclass=pool.NullPool)
    try:
        async with engine.connect() as connection:
            await connection.run_sync(run_migrations)
    finally:
        await engine.dispose()


if context.is_offline_mode():
    run_migrations()
else:
    asyncio.run(run_online())
