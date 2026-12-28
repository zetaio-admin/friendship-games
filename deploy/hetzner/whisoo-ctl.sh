#!/usr/bin/env bash
# Convenience CLI for managing Whisoo (Production + Staging) on the Hetzner VPS.
# Installed to /usr/local/bin/whisoo by setup.sh and deploy.sh.
set -euo pipefail

APP_DIR="/opt/friendship-games"
STATE_DIR="/var/lib/friendship-games"
ENV_FILE="/etc/friendship-games/env"
STG_DIR="/opt/whisoo-staging"
STG_STATE="/var/lib/whisoo-staging"
STG_ENV="/etc/whisoo-staging/env"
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
    echo "=== PRODUCTION (whisoo.com / play.whisoo.com :3000) ==="
    echo "Release:  $(cat "$STATE_DIR/current-release" 2>/dev/null || git -C "$APP_DIR" describe --tags --always 2>/dev/null || echo unknown)"
    echo "Previous: $(cat "$STATE_DIR/prev-release" 2>/dev/null || echo none)"
    echo "App:      $(systemctl is-active friendship-games || true)"
    echo "Caddy:    $(systemctl is-active caddy || true)"
    echo "Backups:  $(systemctl is-active friendship-games-backup.timer || true)"
    echo -n "Health:   "
    curl -fsS http://127.0.0.1:3000/api/health || echo "UNHEALTHY"
    echo ""
    if systemctl list-unit-files whisoo-staging.service >/dev/null 2>&1 && systemctl list-unit-files whisoo-staging.service | grep -q whisoo-staging; then
      echo ""
      echo "=== STAGING (staging.whisoo.com :3001) ==="
      echo "Release:  $(cat "$STG_STATE/current-release" 2>/dev/null || git -C "$STG_DIR" describe --tags --always 2>/dev/null || echo unknown)"
      echo "App:      $(systemctl is-active whisoo-staging || true)"
      echo -n "Health:   "
      curl -fsS http://127.0.0.1:3001/api/health || echo "UNHEALTHY"
      echo ""
    fi
    systemctl list-timers friendship-games-backup.timer --no-pager 2>/dev/null | sed -n '1,3p' || true
    ;;
  staging)
    sub="${1:-help}"
    shift || true
    case "$sub" in
      setup)
        exec bash "$APP_DIR/deploy/hetzner/setup-staging.sh" "$@"
        ;;
      deploy)
        exec bash "$APP_DIR/deploy/hetzner/deploy-staging.sh" "$@"
        ;;
      rollback)
        exec bash "$APP_DIR/deploy/hetzner/deploy-staging.sh" --rollback
        ;;
      logs)
        exec journalctl -u whisoo-staging -f
        ;;
      restart)
        systemctl restart whisoo-staging
        sleep 1
        curl -fsS http://127.0.0.1:3001/api/health
        echo ""
        ;;
      env)
        "${EDITOR:-nano}" "$STG_ENV"
        echo "Tip: run 'sudo whisoo staging restart' after editing $STG_ENV."
        ;;
      status)
        echo "Staging Release:  $(cat "$STG_STATE/current-release" 2>/dev/null || git -C "$STG_DIR" describe --tags --always 2>/dev/null || echo not-installed)"
        echo "Staging Previous: $(cat "$STG_STATE/prev-release" 2>/dev/null || echo none)"
        echo "Staging Service:  $(systemctl is-active whisoo-staging || true)"
        echo -n "Staging Health:   "
        curl -fsS http://127.0.0.1:3001/api/health || echo "UNHEALTHY"
        echo ""
        ;;
      reset-db)
        echo "==> Resetting ONLY Staging SQLite database ($STG_STATE/data.db)..."
        systemctl stop whisoo-staging
        rm -f "$STG_STATE/data.db" "$STG_STATE/data.db-wal" "$STG_STATE/data.db-shm"
        systemctl start whisoo-staging
        sleep 1
        curl -fsS http://127.0.0.1:3001/api/health
        echo ""
        echo "==> Staging sandbox DB reset cleanly (Production untouched)."
        ;;
      *)
        cat <<'EOF'
Whisoo Staging CLI — usage:
  sudo whisoo staging setup                   One-time isolated staging setup (:3001)
  sudo whisoo staging deploy [tag|--branch X] Deploy latest main (default) or a tag to staging
  sudo whisoo staging rollback                Roll back staging to previous release
  sudo whisoo staging status                  Show staging release & health
  sudo whisoo staging logs                    Follow live staging logs
  sudo whisoo staging restart                 Restart staging & check health
  sudo whisoo staging env                     Edit /etc/whisoo-staging/env
  sudo whisoo staging reset-db                Wipe ONLY staging SQLite DB for a fresh sandbox
EOF
        ;;
    esac
    ;;
  help|-h|--help|*)
    cat <<'EOF'
Whisoo Hetzner CLI — usage:
  sudo whisoo status                  Show production (+ staging) release, health & Caddy status
  sudo whisoo deploy <tag>            Deploy a git tag to PRODUCTION (with backup & auto-rollback)
  sudo whisoo rollback                Roll back PRODUCTION immediately to previous release
  sudo whisoo backup                  Run WAL-safe SQLite backup + Cloudflare R2 upload now
  sudo whisoo restore <file.db.gz>    Safely restore a SQLite backup
  sudo whisoo caddy-sync              Validate & copy repo Caddyfile to /etc/caddy and reload
  sudo whisoo caddy-logs [N]          Show last N Caddy logs (default 50)
  sudo whisoo logs                    Follow live production app logs
  sudo whisoo backup-logs [N]         Show last N backup service logs
  sudo whisoo env                     Edit /etc/friendship-games/env
  sudo whisoo restart                 Restart production and check health
  sudo whisoo staging <cmd>           Manage isolated staging sandbox (setup|deploy|status|logs|env|reset-db)
EOF
    ;;
esac
