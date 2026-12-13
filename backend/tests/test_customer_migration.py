import sqlite3
from pathlib import Path
from uuid import uuid4


def test_customer_migrations_preserve_legacy_data_and_roundtrip(tmp_path,monkeypatch):
    from alembic import command
    from alembic.config import Config
    from app.config import get_settings
    path=tmp_path/'customer-migration.db'
    monkeypatch.setenv('DATABASE_URL',f'sqlite+aiosqlite:///{path.as_posix()}')
    get_settings.cache_clear()
    cfg=Config(str(Path(__file__).resolve().parents[1]/'alembic.ini'))
    user_id,product_id=uuid4().hex,uuid4().hex
    try:
        command.upgrade(cfg,'0005_release_asset_created_at')
        with sqlite3.connect(path) as connection:
            connection.execute('INSERT INTO users(id,email,full_name,password_hash) VALUES(?,?,?,?)',(user_id,'legacy@example.invalid','Legacy','existing-password-hash'))
            connection.execute('INSERT INTO wallets(user_id,balance_vnd) VALUES(?,?)',(user_id,123456))
            connection.execute('INSERT INTO products(id,slug,name,short_description,content_md,is_free,status) VALUES(?,?,?,?,?,?,?)',(product_id,'legacy','Ảnh Đẹp','Chỉnh ảnh','Nội dung cũ',0,'published'))
        command.upgrade(cfg,'head')
        command.check(cfg)
        with sqlite3.connect(path) as connection:
            assert connection.execute('SELECT password_hash,auth_version FROM users WHERE id=?',(user_id,)).fetchone()==('existing-password-hash',0)
            assert connection.execute('SELECT balance_vnd FROM wallets WHERE user_id=?',(user_id,)).fetchone()[0]==123456
            product=connection.execute('SELECT category,supports_windows,supports_macos,supports_linux,search_text FROM products WHERE id=?',(product_id,)).fetchone()
            assert product==(None,0,0,0,'anh dep chinh anh')
        command.downgrade(cfg,'0005_release_asset_created_at')
        with sqlite3.connect(path) as connection:
            assert connection.execute('SELECT balance_vnd FROM wallets WHERE user_id=?',(user_id,)).fetchone()[0]==123456
            assert connection.execute('SELECT content_md FROM products WHERE id=?',(product_id,)).fetchone()[0]=='Nội dung cũ'
        command.upgrade(cfg,'head')
        command.check(cfg)
    finally:
        get_settings.cache_clear()
