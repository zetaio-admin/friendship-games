# Deploying Friendship Games on Hetzner Cloud (~$5–$8/mo)

One always-on Hetzner VPS running a single Node.js process + built-in SQLite (WAL mode) + Caddy (automatic HTTPS) comfortably supports **1,000+ concurrent WebSocket players** with zero forced disconnects and zero split-brain state loss.

## Recommended Server
* **Provider:** Hetzner Cloud
* **Plan:** **CX22** (2 vCPU, **4 GB RAM**, 40 GB NVMe, 20 TB traffic — ~€4–€5/mo) or **CPX21** (3 vCPU, 4 GB RAM — ~€8/mo)
* **OS:** Ubuntu 24.04 LTS
* **Location:** Closest to your players (Falkenstein/Nuremberg/Helsinki for EU; Ashburn/Hillsboro for US)

## 1. Point your domain
Create an **A** record (and optional **AAAA** record) in your DNS provider pointing your domain (e.g. `games.yourdomain.com`) to your Hetzner server's IPv4 (and IPv6) address.

*(If using Cloudflare DNS, WebSockets are supported on the Free plan — either "DNS only" grey cloud or "Proxied" orange cloud with SSL mode set to **Full (strict)** works.)*

## 2. SSH into your Hetzner server & run bootstrap
```bash
ssh root@YOUR_SERVER_IP

# Clone the repo first or pass the repo URL to setup.sh:
git clone <YOUR_REPO_URL> /opt/friendship-games
bash /opt/friendship-games/deploy/hetzner/setup.sh games.yourdomain.com
```

What `setup.sh` sets up automatically:
* Installs **Node.js 24 LTS** (includes built-in `node:sqlite` — no external database needed)
* Installs **Caddy** with automatic Let's Encrypt HTTPS and native WebSocket proxying
* Tunes OS socket limits (`somaxconn`, `LimitNOFILE=65536`) for 1,000–10,000+ simultaneous sockets
* Creates `/etc/friendship-games/env` with a generated `ADMIN_KEY` and `SQLITE_PATH=/var/lib/friendship-games/data.db`
* Starts `friendship-games` as a `systemd` service with graceful `SIGTERM` room flushing + automatic room rehydration on boot
* Enables the UFW firewall (ports 22, 80, 443 only)

## 3. Verify it's live
```bash
curl -s https://games.yourdomain.com/api/health
```
Expected response:
```json
{"ok":true,"app":"dp-party","mode":"local","store":"SqliteStore","now":...}
```
Note: `"store":"SqliteStore"` confirms durable local SQLite persistence is active.

## 4. Deploying code updates
```bash
ssh root@YOUR_SERVER_IP "bash /opt/friendship-games/deploy/hetzner/deploy.sh"
```
Active games are flushed to SQLite on `SIGTERM` and automatically rehydrated (with timers resumed) on startup. Players auto-reconnect within ~1 second and receive the exact current round.

## 5. Useful commands
```bash
# View live logs
journalctl -u friendship-games -f

# Edit secrets (ADMIN_KEY, OPENAI_API_KEY / GEMINI_API_KEY, etc.)
nano /etc/friendship-games/env
systemctl restart friendship-games

# Hot backup of the SQLite database (safe while live in WAL mode)
sqlite3 /var/lib/friendship-games/data.db ".backup '/var/lib/friendship-games/backup-$(date +%F).db'"
```
