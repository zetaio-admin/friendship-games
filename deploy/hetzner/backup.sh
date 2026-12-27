#!/usr/bin/env bash
# WAL-safe online SQLite backup + optional Cloudflare R2 off-server upload.
# Usage:
#   sudo bash /opt/friendship-games/deploy/hetzner/backup.sh
#   sudo bash /opt/friendship-games/deploy/hetzner/backup.sh --tag pre-deploy
set -euo pipefail

APP_DIR="/opt/friendship-games"
ENV_FILE="/etc/friendship-games/env"
BACKUP_DIR="/var/backups/friendship-games"
TAG=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tag) TAG="${2:-}"; shift 2 ;;
    --pre-deploy) TAG="pre-deploy"; shift ;;
    *) shift ;;
  esac
done

if [[ -f "$ENV_FILE" ]]; then
  set -a
  # shellcheck disable=SC1090
  source "$ENV_FILE"
  set +a
fi

SQLITE_PATH="${SQLITE_PATH:-/var/lib/friendship-games/data.db}"
RETENTION_DAYS="${BACKUP_RETENTION_DAYS:-14}"
KEEP_MIN="${BACKUP_KEEP_MIN:-48}"

if [[ ! -f "$SQLITE_PATH" ]]; then
  echo "==> No SQLite database at $SQLITE_PATH yet — skipping backup."
  exit 0
fi

mkdir -p "$BACKUP_DIR"
chmod 750 "$BACKUP_DIR"

ARGS=(--src "$SQLITE_PATH" --out "$BACKUP_DIR")
if [[ -n "$TAG" ]]; then
  ARGS+=(--tag "$TAG")
fi

GZ_FILE="$(node "$APP_DIR/scripts/backup-sqlite.mjs" "${ARGS[@]}")"
chmod 640 "$GZ_FILE"
echo "==> Local SQLite backup verified: $GZ_FILE ($(du -h "$GZ_FILE" | awk '{print $1}'))"

if [[ -n "${R2_BUCKET:-}" && -n "${R2_ACCESS_KEY_ID:-}" && -n "${R2_SECRET_ACCESS_KEY:-}" && ( -n "${R2_ACCOUNT_ID:-}" || -n "${R2_ENDPOINT:-}" ) ]]; then
  node "$APP_DIR/scripts/r2-upload.mjs" "$GZ_FILE"
else
  echo "==> R2 not configured (set R2_ACCOUNT_ID, R2_BUCKET, R2_ACCESS_KEY_ID, R2_SECRET_ACCESS_KEY in $ENV_FILE for off-server backups)."
fi

# Prune local backups older than RETENTION_DAYS while always keeping the newest KEEP_MIN snapshots.
mapfile -t ALL_BACKUPS < <(ls -1t "$BACKUP_DIR"/data-*.db.gz 2>/dev/null || true)
if [[ "${#ALL_BACKUPS[@]}" -gt "$KEEP_MIN" ]]; then
  find "$BACKUP_DIR" -maxdepth 1 -name 'data-*.db.gz' -type f -mtime +"$RETENTION_DAYS" -delete
fi
