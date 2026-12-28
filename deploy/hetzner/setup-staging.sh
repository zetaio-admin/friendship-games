#!/usr/bin/env bash
# One-time setup for Whisoo Staging / Sandbox on the existing Hetzner VPS.
# Runs completely isolated on port 3001 (/opt/whisoo-staging, /var/lib/whisoo-staging,
# /etc/whisoo-staging/env) with ZERO access to the production SQLite database.
#
# Usage: sudo whisoo staging setup
set -euo pipefail

PROD_DIR="/opt/friendship-games"
STG_DIR="/opt/whisoo-staging"
STG_STATE="/var/lib/whisoo-staging"
STG_ENV_DIR="/etc/whisoo-staging"
STG_ENV="$STG_ENV_DIR/env"
SERVICE_NAME="whisoo-staging"

if [[ $EUID -ne 0 ]]; then
  echo "Run as root: sudo whisoo staging setup"
  exit 1
fi

echo "==> 1/5 Preparing isolated staging directories..."
mkdir -p "$STG_STATE" "$STG_ENV_DIR"
chown -R friendship:friendship "$STG_STATE"

if [[ ! -d "$STG_DIR/.git" ]]; then
  REPO_URL="$(sudo -u friendship git -C "$PROD_DIR" remote get-url origin)"
  echo "==> 2/5 Cloning $REPO_URL into $STG_DIR..."
  mkdir -p "$STG_DIR"
  chown friendship:friendship "$STG_DIR"
  sudo -u friendship git clone "$REPO_URL" "$STG_DIR"
else
  echo "==> 2/5 Staging repo already exists at $STG_DIR — fetching latest origin..."
  sudo -u friendship git -C "$STG_DIR" fetch --tags --prune origin
fi

echo "==> 3/5 Installing production dependencies in $STG_DIR..."
sudo -u friendship npm --prefix "$STG_DIR" ci --omit=dev

if [[ ! -f "$STG_ENV" ]]; then
  echo "==> 4/5 Creating isolated $STG_ENV..."
  STG_ADMIN_KEY="$(openssl rand -hex 20)"
  cp "$STG_DIR/deploy/hetzner/env.staging.example" "$STG_ENV"
  sed -i "s|^ADMIN_KEY=.*|ADMIN_KEY=$STG_ADMIN_KEY|" "$STG_ENV"

  # Optionally carry over OPENAI_API_KEY so Hidden Word works on staging too (never copies prod Gumroad/R2)
  if [[ -f /etc/friendship-games/env ]]; then
    OAI="$(grep -E '^OPENAI_API_KEY=' /etc/friendship-games/env | head -n 1 || true)"
    if [[ -n "$OAI" ]]; then
      echo "$OAI" >> "$STG_ENV"
    fi
  fi

  chown root:friendship "$STG_ENV"
  chmod 640 "$STG_ENV"
  echo "    Generated staging ADMIN_KEY: $STG_ADMIN_KEY"
  echo "    (Saved in $STG_ENV — edit anytime with: sudo whisoo staging env)"
else
  echo "==> 4/5 Keeping existing $STG_ENV."
fi

echo "==> 5/5 Installing systemd service & syncing Caddyfile..."
cp "$STG_DIR/deploy/hetzner/whisoo-staging.service" "/etc/systemd/system/${SERVICE_NAME}.service"
systemctl daemon-reload
systemctl enable --now "$SERVICE_NAME"

if [[ -f "$PROD_DIR/deploy/hetzner/Caddyfile" ]]; then
  caddy validate --config "$PROD_DIR/deploy/hetzner/Caddyfile" --adapter caddyfile
  cp "$PROD_DIR/deploy/hetzner/Caddyfile" /etc/caddy/Caddyfile
  systemctl reload caddy
fi

sleep 2
echo -n "==> Staging health check: "
curl -fsS http://127.0.0.1:3001/api/health
echo ""
echo ""
echo "DONE! Next step in Cloudflare DNS:"
echo "  Add an A record:  staging  ->  $(curl -4 -fsS ifconfig.me 2>/dev/null || echo '<your-hetzner-ip>')"
echo "  Then open: https://staging.whisoo.com"
