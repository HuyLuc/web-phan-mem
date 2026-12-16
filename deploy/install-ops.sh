#!/usr/bin/env bash
# Run explicitly as the NOVIX operator, after the tested backend has been deployed.
set -euo pipefail
umask 077
cd /opt/novix/operations
test -s backup.key
test -f novix_ops.py
docker exec novix-backend-1 python -m app.cli reconcile-payos
tmp=$(mktemp -d)
trap 'rm -f "$tmp"/novix-ops-*.{timer,service}; rmdir "$tmp"' EXIT
install_job() {
    local job=$1 schedule=$2 option=${3:-}
    local name="novix-ops-$job"
    cat > "$tmp/$name.service" <<EOF
[Unit]
Description=NOVIX $job
After=docker.service network-online.target
Wants=network-online.target

[Service]
Type=oneshot
User=ubuntu
WorkingDirectory=/opt/novix/operations
UMask=0077
NoNewPrivileges=yes
PrivateTmp=yes
TimeoutStartSec=20min
ExecStart=/usr/bin/python3 -I /opt/novix/operations/novix_ops.py $job $option
EOF
    cat > "$tmp/$name.timer" <<EOF
[Unit]
Description=Schedule NOVIX $job

[Timer]
OnCalendar=$schedule
Persistent=true
AccuracySec=10s

[Install]
WantedBy=timers.target
EOF
}
install_job backup '*-*-* 02:10:00 Asia/Ho_Chi_Minh'
install_job drill 'Sun *-*-* 03:10:00 Asia/Ho_Chi_Minh'
install_job cleanup '*-*-* 04:10:00 Asia/Ho_Chi_Minh' --apply
install_job monitor '*-*-* *:0/2:00'
install_job reconcile '*-*-* *:0/5:00'
systemd-analyze verify "$tmp"/novix-ops-*.{timer,service}
sudo -n install -m 0644 "$tmp"/novix-ops-*.{timer,service} /etc/systemd/system/
sudo -n systemctl daemon-reload
sudo -n systemctl enable --now novix-ops-{backup,drill,cleanup,monitor,reconcile}.timer
