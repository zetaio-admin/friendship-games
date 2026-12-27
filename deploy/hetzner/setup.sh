#!/usr/bin/env bash
# One-shot Ubuntu 24.04 Hetzner VPS bootstrap for Friendship Games.
# Run as root on a fresh Hetzner CX22 / CPX21 server:
#   sudo bash deploy/hetzner/setup.sh <your-domain> <git-repo-url>
set -euo pipefail

DOMAIN="${1:-}"
REPO_URL="${2:-}"

if [[ -z "$DOMAIN" ]]; then
  echo "Usage: sudo bash $0 <your-domain> [git-repo-url]"
  echo "Example: sudo bash $0 games.yourdomain.com https://github.com/you/devils-plan-party.git"
  exit 1
fi

echo "==> 1/7 Installing base packages & Node.js 24 LTS..."
apt-get update -y
apt-get install -y curl git ca-certificates gnupg ufw debian-keyring debian-archive-keyring apt-transport-https

if ! command -v node >/dev/null 2>&1 || [[ "$(node -v | sed 's/^v//' | cut -d. -f1)" -lt 22 ]]; then
  curl -fsSL https://deb.nodesource.com/setup_24.x | bash -
  apt-get install -y nodejs
fi
echo "    Node version: $(node -v)"

echo "==> 2/7 Installing Caddy (automatic HTTPS + WebSockets)..."
if ! command -v caddy >/dev/null 2>&1; then
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
  curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' | tee /etc/apt/sources.list.d/caddy-stable.list >/dev/null
  apt-get update -y
  apt-get install -y caddy
fi

echo "==> 3/7 Tuning kernel socket limits for 1,000+ concurrent WebSockets..."
cat >/etc/sysctl.d/99-friendship-games.conf <<'EOF'
net.core.somaxconn = 8192
net.ipv4.tcp_max_syn_backlog = 8192
fs.file-max = 131072
EOF
sysctl --system >/dev/null

echo "==> 4/7 Creating service user & directories..."
id -u friendship >/dev/null 2>&1 || useradd --system --home /opt/friendship-games --shell /usr/sbin/nologin friendship
mkdir -p /opt/friendship-games /var/lib/friendship-games /etc/friendship-games
chown -R friendship:friendship /opt/friendship-games /var/lib/friendship-games

if [[ -n "$REPO_URL" && ! -d /opt/friendship-games/.git ]]; then
  echo "==> Cloning repository into /opt/friendship-games..."
  sudo -u friendship git clone "$REPO_URL" /opt/friendship-games
fi

if [[ -f /opt/friendship-games/package.json ]]; then
  echo "==> Installing production npm dependencies..."
  sudo -u friendship npm --prefix /opt/friendship-games ci --omit=dev
fi

echo "==> 5/7 Writing /etc/friendship-games/env (preserving existing if present)..."
if [[ ! -f /etc/friendship-games/env ]]; then
  ADMIN_SECRET="$(openssl rand -hex 24)"
  cat >/etc/friendship-games/env <<EOF
NODE_ENV=production
HOST=127.0.0.1
PORT=3000
SQLITE_PATH=/var/lib/friendship-games/data.db
PUBLIC_URL=https://${DOMAIN}
ADMIN_KEY=${ADMIN_SECRET}
EOF
  chown root:friendship /etc/friendship-games/env
  chmod 640 /etc/friendship-games/env
  echo "    Generated ADMIN_KEY: ${ADMIN_SECRET}"
  echo "    (Saved in /etc/friendship-games/env — copy it somewhere safe!)"
else
  echo "    /etc/friendship-games/env already exists — left untouched."
fi

echo "==> 6/7 Configuring Caddy, systemd service & hourly SQLite backup timer..."
sed "s/games\.example\.com/${DOMAIN}/g" /opt/friendship-games/deploy/hetzner/Caddyfile >/etc/caddy/Caddyfile
cp /opt/friendship-games/deploy/hetzner/friendship-games.service /etc/systemd/system/friendship-games.service
cp /opt/friendship-games/deploy/hetzner/friendship-games-backup.service /etc/systemd/system/friendship-games-backup.service
cp /opt/friendship-games/deploy/hetzner/friendship-games-backup.timer /etc/systemd/system/friendship-games-backup.timer
chmod +x /opt/friendship-games/deploy/hetzner/whisoo-ctl.sh
ln -sf /opt/friendship-games/deploy/hetzner/whisoo-ctl.sh /usr/local/bin/whisoo
mkdir -p /var/backups/friendship-games
chmod 750 /var/backups/friendship-games

systemctl daemon-reload
systemctl enable --now friendship-games
systemctl enable --now friendship-games-backup.timer
systemctl reload caddy || systemctl restart caddy

echo "==> 7/7 Enabling UFW firewall (SSH 22, HTTP 80, HTTPS 443)..."
ufw allow OpenSSH
ufw allow 80/tcp
ufw allow 443/tcp
ufw --force enable

echo ""
echo "Done! Verify health:"
echo "  curl -s http://127.0.0.1:3000/api/health"
echo "  curl -s https://${DOMAIN}/api/health"
echo "Logs:"
echo "  journalctl -u friendship-games -f"
