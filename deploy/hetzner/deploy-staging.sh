#!/usr/bin/env bash
# Deploy a branch (default: main) or git tag to the isolated Whisoo Staging environment.
# Never touches Production (/opt/friendship-games, port 3000, prod DB, or prod R2 backups).
#
# Usage:
#   sudo whisoo staging deploy                   # Deploy latest origin/main
#   sudo whisoo staging deploy 0.0.1.b3c868b     # Deploy a specific git tag
#   sudo whisoo staging deploy --branch staging  # Deploy a specific branch
#   sudo whisoo staging rollback                 # Roll back staging to previous ref
set -euo pipefail

STG_DIR="/opt/whisoo-staging"
STG_STATE="/var/lib/whisoo-staging"
PREV_FILE="$STG_STATE/prev-release"
CURR_FILE="$STG_STATE/current-release"
SERVICE_NAME="whisoo-staging"
HEALTH_URL="http://127.0.0.1:3001/api/health"

if [[ ! -d "$STG_DIR/.git" ]]; then
  echo "Staging is not initialized yet. Run: sudo whisoo staging setup"
  exit 1
fi

MODE="branch"
TARGET="${1:-}"

if [[ -z "$TARGET" ]]; then
  MODE="branch"
  TARGET="main"
elif [[ "$TARGET" == "--rollback" || "$TARGET" == "rollback" ]]; then
  MODE="rollback"
elif [[ "$TARGET" == "--branch" ]]; then
  MODE="branch"
  TARGET="${2:-main}"
else
  MODE="tag"
fi

mkdir -p "$STG_STATE"
PREV_SHA="$(sudo -u friendship git -C "$STG_DIR" rev-parse HEAD)"
PREV_DESC="$(sudo -u friendship git -C "$STG_DIR" describe --tags --exact-match 2>/dev/null || echo "$PREV_SHA")"

echo "==> [STAGING] Current release: $PREV_DESC ($PREV_SHA)"
echo "==> [STAGING] 1/4 Fetching tags & refs..."
sudo -u friendship git -C "$STG_DIR" fetch --tags --prune origin

if [[ "$MODE" == "rollback" ]]; then
  if [[ ! -f "$PREV_FILE" ]]; then
    echo "ERROR: No previous staging release recorded at $PREV_FILE."
    exit 1
  fi
  TARGET="$(cat "$PREV_FILE")"
  echo "==> [STAGING] Rolling back to: $TARGET"
elif [[ "$MODE" == "tag" ]]; then
  if ! sudo -u friendship git -C "$STG_DIR" rev-parse -q --verify "refs/tags/$TARGET" >/dev/null; then
    echo "ERROR: Tag '$TARGET' not found."
    exit 1
  fi
fi

echo "==> [STAGING] 2/4 Checking out $TARGET..."
if [[ "$MODE" == "branch" ]]; then
  sudo -u friendship git -C "$STG_DIR" checkout -B "$TARGET" "origin/$TARGET"
else
  sudo -u friendship git -C "$STG_DIR" checkout --detach "$TARGET"
fi

echo "==> [STAGING] 3/4 Installing dependencies..."
sudo -u friendship npm --prefix "$STG_DIR" ci --omit=dev

if [[ -f "$STG_DIR/deploy/hetzner/whisoo-staging.service" ]]; then
  cp "$STG_DIR/deploy/hetzner/whisoo-staging.service" "/etc/systemd/system/${SERVICE_NAME}.service"
  systemctl daemon-reload
fi

echo "==> [STAGING] 4/4 Restarting $SERVICE_NAME & verifying health..."
systemctl restart "$SERVICE_NAME"

HEALTHY=0
for i in $(seq 1 15); do
  if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
    HEALTHY=1
    break
  fi
  sleep 1
done

if [[ "$HEALTHY" -ne 1 ]]; then
  echo "ERROR: Staging failed health check — rolling back to $PREV_SHA..."
  sudo -u friendship git -C "$STG_DIR" checkout --detach "$PREV_SHA"
  sudo -u friendship npm --prefix "$STG_DIR" ci --omit=dev >/dev/null 2>&1 || true
  systemctl restart "$SERVICE_NAME"
  exit 1
fi

NEW_SHA="$(sudo -u friendship git -C "$STG_DIR" rev-parse --short HEAD)"
echo "$PREV_DESC" > "$PREV_FILE"
echo "${TARGET} (${NEW_SHA})" > "$CURR_FILE"
echo -n "==> [STAGING] Live & healthy: "
curl -fsS "$HEALTH_URL"
echo ""
