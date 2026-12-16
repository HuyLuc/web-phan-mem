"""Local operator commands. Run from backend with python -m app.cli."""

import argparse
import asyncio
import json
from uuid import uuid4

from sqlalchemy.dialects.postgresql import insert as pg_insert
from sqlalchemy.dialects.sqlite import insert as sqlite_insert

from .config import get_settings
from .db import SessionLocal, engine
from .enums import ProductStatus, Role
from .models import Product, ProductPlan, User
from .settings_service import settings_service

SAMPLES = (
    ("nep-tep", "Nếp Tệp", "Sắp xếp thư mục và phân loại tệp ngay trên máy.",
     "Chọn thư mục làm việc, xem trước cách phân nhóm rồi xác nhận sắp xếp.", True),
    ("anh-gon", "Ảnh Gọn", "Đổi kích thước và nén nhiều ảnh trong một lượt.",
     "Chọn ảnh đầu vào, đặt kích thước mong muốn và xuất bản sao để giữ nguyên ảnh gốc.", False),
    ("so-muc", "Sổ Mực", "Soạn và lưu ghi chú Markdown trên máy tính.",
     "Viết ghi chú bằng Markdown và lưu từng tài liệu vào thư mục cá nhân.", True),
)


async def seed_catalog(session):
    if get_settings().app_env not in {"development", "test"}:
        raise ValueError("Dữ liệu minh họa chỉ dùng trong môi trường development hoặc test.")
    insert = sqlite_insert if session.get_bind().dialect.name == "sqlite" else pg_insert
    count = 0
    async with session.begin():
        for slug, name, description, content, free in SAMPLES:
            product_id = await session.scalar(
                insert(Product).values(
                    id=uuid4(), slug=slug, name=name, short_description=description,
                    content_md=content, is_free=free, status=ProductStatus.PUBLISHED,
                ).on_conflict_do_nothing(index_elements=["slug"]).returning(Product.id)
            )
            if product_id is None:
                continue
            count += 1
            if not free:
                session.add(ProductPlan(
                    product_id=product_id, code="pro_monthly", name="Theo tháng",
                    price_vnd=49000, duration_days=30, max_devices=1, is_active=True,
                ))
    print(f"Đã thêm {count} sản phẩm minh họa.")


async def promote_admin(session, email: str):
    from sqlalchemy import select

    user = await session.scalar(select(User).where(User.email == email))
    if user is None:
        raise ValueError(f"Không tìm thấy tài khoản {email}.")
    user.role = Role.ADMIN.value
    await session.commit()
    print(f"Đã cấp quyền quản trị viên cho {email}.")


async def run(args):
    try:
        async with SessionLocal() as session:
            if args.command == "seed-catalog":
                await seed_catalog(session)
            elif args.command == "promote-admin":
                await promote_admin(session, args.email)
            elif args.command == "announce-product":
                from .community import announce
                stats = await announce(session, args.slug, args.send)
                print(json.dumps(stats))
                if stats["failed"]:
                    raise ValueError("Có thư chưa gửi được.")
            elif args.command == "reconcile-payos":
                from .reconcile import reconcile
                stats = await reconcile(apply=args.apply)
                print(json.dumps(stats))
                if stats["failed"] or stats["review"]:
                    raise ValueError("Có lệnh nạp cần đối soát lại.")
            elif args.command == "remind-expiring-licenses":
                from .reminders import send_expiring_reminders
                result = await send_expiring_reminders(session)
                print(json.dumps(result))
                if result["failed_count"]:
                    raise ValueError("Có email nhắc hạn chưa gửi thành công; sẽ thử lại ở lần chạy sau.")
            elif args.action == "get":
                settings = await settings_service.read(session)
                if args.key not in settings:
                    raise ValueError("Không tìm thấy cấu hình.")
                print(json.dumps(settings[args.key], ensure_ascii=True))
            else:
                await settings_service.write(session, args.key, json.loads(args.value))
                print("Đã lưu cấu hình.")
    finally:
        await engine.dispose()


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    commands = parser.add_subparsers(dest="command", required=True)
    commands.add_parser("seed-catalog", help="Thêm sản phẩm minh họa trong môi trường phát triển.")
    commands.add_parser("remind-expiring-licenses", help="Gửi nhắc hạn một lần, ghi trạng thái chống lặp trong DB.")
    notice = commands.add_parser("announce-product", help="Kiểm tra số người đăng ký nhận tin.")
    notice.add_argument("slug")
    notice.add_argument("--send", action="store_true", help="Gửi tối đa 50 thư cho người đã xác nhận.")
    payos = commands.add_parser("reconcile-payos", help="Kiểm tra lệnh payOS trong 48 giờ qua.")
    payos.add_argument("--apply", action="store_true", help="Ghi nhận lệnh đã xác minh vào ví.")
    promote = commands.add_parser("promote-admin", help="Cấp quyền quản trị viên cho tài khoản.")
    promote.add_argument("email", help="Email của tài khoản cần cấp quyền.")
    actions = commands.add_parser("settings").add_subparsers(dest="action", required=True)
    actions.add_parser("get").add_argument("key")
    write = actions.add_parser("set")
    write.add_argument("key")
    write.add_argument("value", help="Giá trị JSON.")
    try:
        asyncio.run(run(parser.parse_args()))
    except ValueError as exc:
        parser.exit(2, f"{exc}\n")


if __name__ == "__main__":
    main()
