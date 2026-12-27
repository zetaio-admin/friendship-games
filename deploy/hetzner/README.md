# Deploying Whisoo (Friendship Games) on Hetzner Cloud (~$5–$8/mo)

One always-on Hetzner VPS running a single Node.js process + built-in SQLite (WAL mode) + Caddy (automatic HTTPS for both `whisoo.com` and `play.whisoo.com`) comfortably supports **1,000+ concurrent WebSocket players**.

## Recommended Server
* **Provider:** Hetzner Cloud
* **Plan:** **CX22** (2 vCPU, **4 GB RAM**, 40 GB NVMe, 20 TB traffic — ~€4–€5/mo) or **CPX21** (3 vCPU, 4 GB RAM — ~€8/mo)
* **OS:** Ubuntu 24.04 LTS

## 1. Point your domains (Same Repo, $0 Extra)
Create **A** records (and optional **AAAA** records) pointing:
* `@` (`whisoo.com`) → Hetzner server IP (serves `public/marketing.html` — the Whisoo marketing landing page)
* `www` (`www.whisoo.com`) → Hetzner server IP (redirects to `https://whisoo.com`)
* `play` (`play.whisoo.com`) → Hetzner server IP (serves `public/index.html` — the Friendship Games homepage + all `/play`, `/host`, `/tv`, `/admin` routes)

*(If using Cloudflare DNS, keep SSL mode on **Full (strict)** or use grey-cloud "DNS only" so Caddy provisions Let's Encrypt certs cleanly.)*

## 2. Bootstrap a fresh VPS
```bash
ssh root@YOUR_SERVER_IP
git clone <YOUR_REPO_URL> /opt/friendship-games
bash /opt/friendship-games/deploy/hetzner/setup.sh play.whisoo.com
```

## 3. Release & Deploy with Git Tags (Recommended)
1. **Cut a release tag locally:**
   ```bash
   git tag -a v1.0.0 -m "Launch release"
   git push origin v1.0.0
   ```
2. **Deploy that exact tag on Hetzner** (takes an automatic pre-deploy SQLite + R2 backup, checks health, and auto-rolls back on failure):
   ```bash
   ssh root@YOUR_SERVER_IP "bash /opt/friendship-games/deploy/hetzner/deploy.sh v1.0.0"
   # Or deploy the newest v* tag automatically:
   ssh root@YOUR_SERVER_IP "bash /opt/friendship-games/deploy/hetzner/deploy.sh --latest"
   ```
3. **Instant 1-command rollback if anything looks off:**
   ```bash
   ssh root@YOUR_SERVER_IP "bash /opt/friendship-games/deploy/hetzner/deploy.sh --rollback"
   ```

## 4. Automated WAL-Safe Backups → Cloudflare R2 ($0/mo)
`setup.sh` and `deploy.sh` automatically install `friendship-games-backup.timer`, which runs `deploy/hetzner/backup.sh` **once daily at 04:00 UTC** (plus automatically before every deploy) — staying well inside Cloudflare R2's free tier (10 GB storage, 1M PUTs/month):
* Runs SQLite `VACUUM INTO` via built-in `node:sqlite` (100% safe while live games are writing in WAL mode)
* Verifies `PRAGMA integrity_check` on the snapshot
* Compresses to `/var/backups/friendship-games/data-YYYYMMDD-HHMMSSZ.db.gz`
* Uploads off-server to **Cloudflare R2** using zero-dependency SigV4 (`scripts/r2-upload.mjs`) when R2 env vars are set in `/etc/friendship-games/env`

**Manual backup / restore:**
```bash
# Run backup now
bash /opt/friendship-games/deploy/hetzner/backup.sh

# Check hourly timer status
systemctl list-timers friendship-games-backup.timer

# Restore from a snapshot (stops app, verifies integrity, keeps safety copy, restarts)
bash /opt/friendship-games/deploy/hetzner/restore.sh /var/backups/friendship-games/data-20261227-120000Z.db.gz
```

## 5. `whisoo` CLI Shortcuts (auto-installed to `/usr/local/bin/whisoo`)
```bash
sudo whisoo status                  # Current release, health, Caddy & backup timer
sudo whisoo deploy 1.0.0.abc1234    # Deploy tag (auto-backups DB + syncs Caddyfile)
sudo whisoo rollback                # Instant rollback to previous release
sudo whisoo backup                  # Manual WAL-safe SQLite + R2 backup
sudo whisoo caddy-sync              # Validate & copy repo Caddyfile + reload Caddy
sudo whisoo caddy-logs              # Check Caddy / Let's Encrypt cert logs
sudo whisoo logs                    # Live app logs
sudo whisoo env                     # Edit /etc/friendship-games/env
sudo whisoo restart                 # Restart app + health check
```
