#!/usr/bin/env bash
# =========================================================================
# CRONJOB SAO LƯU DỰ PHÒNG POSTGRESQL HÀNG NGÀY
# Chạy mỗi ngày lúc 3h sáng trên VPS:
# 0 3 * * * /opt/web-ban-phan-mem/scripts/backup.sh >> /var/log/db_backup.log 2>&1
# =========================================================================

set -euo pipefail

DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
PROJECT_ROOT="$(dirname "$DIR")"

echo "=== [$(date '+%Y-%m-%d %H:%M:%S')] Bắt đầu chạy sao lưu cơ sở dữ liệu ==="

# Kích hoạt virtualenv nếu có
if [ -f "$PROJECT_ROOT/backend/.venv/bin/activate" ]; then
    source "$PROJECT_ROOT/backend/.venv/bin/activate"
fi

cd "$PROJECT_ROOT"
python3 "$DIR/backup_postgres_r2.py"

echo "=== [$(date '+%Y-%m-%d %H:%M:%S')] Sao lưu hoàn tất thành công ==="
