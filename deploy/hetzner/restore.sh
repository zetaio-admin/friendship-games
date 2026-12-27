#!/usr/bin/env bash
# Safely restore a verified SQLite backup (.db.gz or .db) on the Hetzner VPS.
# Usage:
#   sudo bash /opt/friendship-games/deploy/hetzner/restore.sh /var/backups/friendship-games/data-20261227-120000Z.db.gz
set -euo pipefail

BACKUP_FILE="${1:-}"
APP_DIR="/opt/friendship-games"
ENV_FILE="/etc/friendship-games/env"

if [[ -z "$BACKUP_FILE" || ! -f "$BACKUP_FILE" ]]; then
  echo "Usage: sudo bash $0 /path/to/data-YYYYMMDD-HHMMSSZ.db.gz"
  exit 1
fi

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

SQLITE_PATH="${SQLITE_PATH:-/var/lib/friendship-games/data.db}"
TMP_RESTORE="$(mktemp /tmp/fg-restore-XXXXXX.db)"
trap 'rm -f "$TMP_RESTORE"' EXIT

echo "==> Preparing & verifying backup integrity..."
if [[ "$BACKUP_FILE" == *.gz ]]; then
  gzip -dc "$BACKUP_FILE" > "$TMP_RESTORE"
else
  cp "$BACKUP_FILE" "$TMP_RESTORE"
fi
node "$APP_DIR/scripts/backup-sqlite.mjs" --verify "$TMP_RESTORE"

echo "==> Stopping friendship-games..."
systemctl stop friendship-games

if [[ -f "$SQLITE_PATH" ]]; then
  SAFETY="${SQLITE_PATH}.before-restore-$(date -u +%Y%m%d-%H%M%SZ)"
  cp "$SQLITE_PATH" "$SAFETY"
  echo "==> Saved safety copy of previous DB at $SAFETY"
fi

rm -f "${SQLITE_PATH}-wal" "${SQLITE_PATH}-shm"
cp "$TMP_RESTORE" "$SQLITE_PATH"
chown friendship:friendship "$SQLITE_PATH"
chmod 640 "$SQLITE_PATH"

echo "==> Starting friendship-games..."
systemctl start friendship-games
sleep 2
echo "==> Health check:"
curl -fsS http://127.0.0.1:3000/api/health
echo ""
echo "==> Restore complete!"
