#!/usr/bin/env bash
# Safe tag/release deployment script for Hetzner VPS with:
#   1. Pre-deploy WAL-safe SQLite snapshot (+ Cloudflare R2 upload if configured)
#   2. Immutable git tag checkout (or --latest / --rollback)
#   3. Health-check verification + automatic rollback on failure
#
# Usage:
#   sudo bash /opt/friendship-games/deploy/hetzner/deploy.sh v1.2.0
#   sudo bash /opt/friendship-games/deploy/hetzner/deploy.sh --latest
#   sudo bash /opt/friendship-games/deploy/hetzner/deploy.sh --rollback
#   sudo bash /opt/friendship-games/deploy/hetzner/deploy.sh --branch main
set -euo pipefail

APP_DIR="/opt/friendship-games"
STATE_DIR="/var/lib/friendship-games"
PREV_FILE="$STATE_DIR/prev-release"
CURR_FILE="$STATE_DIR/current-release"
HEALTH_URL="http://127.0.0.1:3000/api/health"

MODE="tag"
TARGET="${1:-}"

if [[ -z "$TARGET" ]]; then
  echo "Usage:"
  echo "  sudo bash $0 <tag>            # Deploy a specific release tag (e.g. v1.2.0)"
  echo "  sudo bash $0 --latest         # Deploy the newest v* release tag"
  echo "  sudo bash $0 --rollback       # Roll back to the previous deployed release"
  echo "  sudo bash $0 --branch main    # Deploy latest commit on a branch"
  exit 1
fi

case "$TARGET" in
  --latest)
    MODE="latest"
    ;;
  --rollback)
    MODE="rollback"
    ;;
  --branch)
    MODE="branch"
    TARGET="${2:-main}"
    ;;
  *)
    MODE="tag"
    ;;
esac

mkdir -p "$STATE_DIR"

PREV_SHA="$(sudo -u friendship git -C "$APP_DIR" rev-parse HEAD)"
PREV_DESC="$(sudo -u friendship git -C "$APP_DIR" describe --tags --exact-match 2>/dev/null || echo "$PREV_SHA")"

echo "==> Current release: $PREV_DESC ($PREV_SHA)"

echo "==> 1/5 Fetching tags & refs..."
sudo -u friendship git -C "$APP_DIR" fetch --tags --prune origin

if [[ "$MODE" == "latest" ]]; then
  TARGET="$(sudo -u friendship git -C "$APP_DIR" tag -l 'v*' --sort=-v:refname | head -n 1)"
  if [[ -z "$TARGET" ]]; then
    echo "ERROR: No v* git tags found in origin. Create a tag first (e.g. git tag -a v1.0.0 -m 'Release' && git push origin v1.0.0)."
    exit 1
  fi
  echo "==> Resolved --latest tag: $TARGET"
elif [[ "$MODE" == "rollback" ]]; then
  if [[ ! -f "$PREV_FILE" ]]; then
    echo "ERROR: No previous release recorded at $PREV_FILE."
    exit 1
  fi
  TARGET="$(cat "$PREV_FILE")"
  echo "==> Rolling back to: $TARGET"
elif [[ "$MODE" == "tag" ]]; then
  if ! sudo -u friendship git -C "$APP_DIR" rev-parse -q --verify "refs/tags/$TARGET" >/dev/null; then
    echo "ERROR: Tag '$TARGET' not found. Available recent tags:"
    sudo -u friendship git -C "$APP_DIR" tag -l 'v*' --sort=-v:refname | head -n 10
    exit 1
  fi
fi

echo "==> 2/5 Taking pre-deploy SQLite backup..."
if [[ -f "$APP_DIR/deploy/hetzner/backup.sh" ]]; then
  bash "$APP_DIR/deploy/hetzner/backup.sh" --tag "pre-${TARGET}"
fi

echo "==> 3/5 Checking out $TARGET..."
if [[ "$MODE" == "branch" ]]; then
  sudo -u friendship git -C "$APP_DIR" checkout "$TARGET"
  sudo -u friendship git -C "$APP_DIR" pull --ff-only origin "$TARGET"
else
  sudo -u friendship git -C "$APP_DIR" checkout --detach "$TARGET"
fi

echo "==> 4/5 Installing production dependencies, syncing Caddyfile, backup timer & whisoo CLI..."
sudo -u friendship npm --prefix "$APP_DIR" ci --omit=dev

if [[ -f "$APP_DIR/deploy/hetzner/whisoo-ctl.sh" ]]; then
  chmod +x "$APP_DIR/deploy/hetzner/whisoo-ctl.sh"
  ln -sf "$APP_DIR/deploy/hetzner/whisoo-ctl.sh" /usr/local/bin/whisoo
fi

if [[ -f "$APP_DIR/deploy/hetzner/Caddyfile" ]] && ! cmp -s "$APP_DIR/deploy/hetzner/Caddyfile" /etc/caddy/Caddyfile 2>/dev/null; then
  if caddy validate --config "$APP_DIR/deploy/hetzner/Caddyfile" --adapter caddyfile >/dev/null 2>&1; then
    cp "$APP_DIR/deploy/hetzner/Caddyfile" /etc/caddy/Caddyfile
    systemctl reload caddy || true
    echo "==> Synced /etc/caddy/Caddyfile and reloaded Caddy."
  else
    echo "WARN: Repo Caddyfile failed validation — keeping existing /etc/caddy/Caddyfile."
  fi
fi

if [[ -f "$APP_DIR/deploy/hetzner/friendship-games-backup.timer" ]]; then
  cp "$APP_DIR/deploy/hetzner/friendship-games-backup.service" /etc/systemd/system/friendship-games-backup.service
  cp "$APP_DIR/deploy/hetzner/friendship-games-backup.timer" /etc/systemd/system/friendship-games-backup.timer
  systemctl daemon-reload
  systemctl enable --now friendship-games-backup.timer
fi

echo "==> 5/5 Restarting friendship-games (graceful SQLite flush + room rehydration)..."
systemctl restart friendship-games

check_health() {
  for _ in $(seq 1 15); do
    if curl -fsS "$HEALTH_URL" >/dev/null 2>&1; then
      return 0
    fi
    sleep 1
  done
  return 1
}

if check_health; then
  echo "$PREV_DESC" > "$PREV_FILE"
  echo "$TARGET" > "$CURR_FILE"
  echo "==> Health check OK! Deployed $TARGET:"
  curl -fsS "$HEALTH_URL"
  echo ""
  exit 0
fi

echo "ERROR: Health check failed after deploying $TARGET! Auto-rolling back to $PREV_DESC ($PREV_SHA)..."
sudo -u friendship git -C "$APP_DIR" checkout --detach "$PREV_SHA"
sudo -u friendship npm --prefix "$APP_DIR" ci --omit=dev
systemctl restart friendship-games
if check_health; then
  echo "==> Auto-rollback to $PREV_DESC succeeded. Check logs: journalctl -u friendship-games -n 100"
else
  echo "CRITICAL: Rollback health check also failed! Check logs immediately: journalctl -u friendship-games -n 150"
fi
exit 1
