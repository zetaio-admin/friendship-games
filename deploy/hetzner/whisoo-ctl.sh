#!/usr/bin/env bash
# Convenience CLI for managing Whisoo (Friendship Games) on the Hetzner VPS.
# Installed to /usr/local/bin/whisoo by setup.sh and deploy.sh.
set -euo pipefail

APP_DIR="/opt/friendship-games"
STATE_DIR="/var/lib/friendship-games"
ENV_FILE="/etc/friendship-games/env"
REPO_CADDY="$APP_DIR/deploy/hetzner/Caddyfile"
SYS_CADDY="/etc/caddy/Caddyfile"

cmd="${1:-help}"
shift || true

case "$cmd" in
  deploy)
    exec bash "$APP_DIR/deploy/hetzner/deploy.sh" "$@"
    ;;
  rollback)
    exec bash "$APP_DIR/deploy/hetzner/deploy.sh" --rollback
    ;;
  backup)
    exec bash "$APP_DIR/deploy/hetzner/backup.sh" "$@"
    ;;
  restore)
    exec bash "$APP_DIR/deploy/hetzner/restore.sh" "$@"
    ;;
  caddy-sync|caddy-reload)
    echo "==> Validating & syncing Caddyfile..."
    caddy validate --config "$REPO_CADDY" --adapter caddyfile
    cp "$REPO_CADDY" "$SYS_CADDY"
    systemctl reload caddy
    echo "==> Caddy reloaded successfully."
    ;;
  caddy-logs)
    exec journalctl -u caddy -n "${1:-50}" --no-pager
    ;;
  logs)
    exec journalctl -u friendship-games -f
    ;;
  backup-logs)
    exec journalctl -u friendship-games-backup -n "${1:-40}" --no-pager
    ;;
  restart)
    systemctl restart friendship-games
    sleep 1
    curl -fsS http://127.0.0.1:3000/api/health
    echo ""
    ;;
  env)
    "${EDITOR:-nano}" "$ENV_FILE"
    echo "Tip: run 'sudo whisoo restart' after editing $ENV_FILE."
    ;;
  status)
    echo "Release:  $(cat "$STATE_DIR/current-release" 2>/dev/null || git -C "$APP_DIR" describe --tags --always 2>/dev/null || echo unknown)"
    echo "Previous: $(cat "$STATE_DIR/prev-release" 2>/dev/null || echo none)"
    echo "App:      $(systemctl is-active friendship-games || true)"
    echo "Caddy:    $(systemctl is-active caddy || true)"
    echo "Backups:  $(systemctl is-active friendship-games-backup.timer || true)"
    echo -n "Health:   "
    curl -fsS http://127.0.0.1:3000/api/health || echo "UNHEALTHY"
    echo ""
    systemctl list-timers friendship-games-backup.timer --no-pager 2>/dev/null | sed -n '1,3p' || true
    ;;
  help|-h|--help|*)
    cat <<'EOF'
Whisoo Hetzner CLI — usage:
  sudo whisoo status                  Show release, service health, Caddy & backup timer
  sudo whisoo deploy <tag>            Deploy a git tag (with pre-deploy backup & auto-rollback)
  sudo whisoo rollback                Roll back immediately to previous release
  sudo whisoo backup                  Run WAL-safe SQLite backup + Cloudflare R2 upload now
  sudo whisoo restore <file.db.gz>    Safely restore a SQLite backup
  sudo whisoo caddy-sync              Validate & copy repo Caddyfile to /etc/caddy and reload
  sudo whisoo caddy-logs [N]          Show last N Caddy logs (default 50)
  sudo whisoo logs                    Follow live app logs
  sudo whisoo backup-logs [N]         Show last N backup service logs
  sudo whisoo env                     Edit /etc/friendship-games/env
  sudo whisoo restart                 Restart friendship-games and check health
EOF
    ;;
esac
