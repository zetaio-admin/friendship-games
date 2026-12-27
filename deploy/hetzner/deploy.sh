#!/usr/bin/env bash
# Fast update script on the Hetzner VPS:
#   sudo bash /opt/friendship-games/deploy/hetzner/deploy.sh
set -euo pipefail

APP_DIR="/opt/friendship-games"

echo "==> Pulling latest code..."
sudo -u friendship git -C "$APP_DIR" pull --ff-only

echo "==> Installing production dependencies..."
sudo -u friendship npm --prefix "$APP_DIR" ci --omit=dev

echo "==> Restarting friendship-games (graceful SQLite flush + room rehydration)..."
systemctl restart friendship-games

sleep 1
echo "==> Health check:"
curl -fsS http://127.0.0.1:3000/api/health
echo ""
