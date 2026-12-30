# Whisoo — Microsoft Teams Meeting App Setup & Sideload Guide (Staging → Prod)

Whisoo runs **100% natively inside Microsoft Teams meetings**:
- **Teams Meeting Stage (`/embed/teams/stage`):** Full animated Whisoo Broadcast TV Stage (`/tv?embed=teams`) shared to everyone in the call with 1 click (`shareAppContentToStage`).
- **Teams Side Panel (`/embed/teams/sidepanel`):** Host controls + Player controller (`/play?embed=teams`) with automatic room detection for every participant in the meeting.
- **Zero Microsoft Graph / OAuth permissions:** Whisoo only hashes the active Teams `meeting.id` (SHA-256, 6h TTL) to connect players in the same call and stores zero Teams user PII, messages, or tokens.

---

## Step 1 — Deploy the `feat/teams-app` Branch to Staging (Hetzner VPS)
SSH into your Hetzner VPS and deploy the dedicated feature branch to staging:
```bash
sudo whisoo staging deploy --branch feat/teams-app
```
Verify all 3 Teams endpoints & config are live on staging:
```bash
curl -sS https://staging.whisoo.com/api/embed/config
curl -sSI https://staging.whisoo.com/embed/teams/config | head -n 10
curl -sSI https://staging.whisoo.com/embed/teams/sidepanel | head -n 10
curl -sSI https://staging.whisoo.com/embed/teams/stage | head -n 10
```
Confirm `Content-Security-Policy` includes `https://teams.microsoft.com`, `https://*.cloud.microsoft`, and `https://res.cdn.office.net`.

---

## Step 2 — Build the Sideloadable Staging `.zip` Package (on your Mac)
From your repo root:
```bash
node scripts/build-teams-package.mjs staging
```
This creates **`deploy/teams/dist/whisoo-teams-staging.zip`** containing:
- `manifest.json` (from `deploy/teams/manifest.staging.json`)
- `color.png` (192×192)
- `outline.png` (32×32)

---

## Step 3 — Upload (Sideload) the App in Microsoft Teams
> **Prerequisite:** Custom app uploading must be enabled in your Microsoft 365 / Teams tenant (or free [Microsoft 365 Developer Program](https://developer.microsoft.com/en-us/microsoft-365/dev-program) / Teams Developer Portal sandbox).

### Option A — Directly inside the Microsoft Teams Client (Fastest)
1. Open **Microsoft Teams** (desktop or `https://teams.microsoft.com`).
2. In the left navigation bar, click **Apps**.
3. At the bottom-left of the Apps sidebar, click **Manage your apps** → **Upload an app** → **Upload a custom app**.
4. Select `deploy/teams/dist/whisoo-teams-staging.zip`.
5. Click **Add** → choose **Add to a meeting** (or pick an existing calendar meeting and click **Set up a tab**).
6. On the Whisoo configuration screen, click **Save**.

### Option B — Via Microsoft Teams Developer Portal (`dev.teams.microsoft.com`)
1. Go to [https://dev.teams.microsoft.com/apps](https://dev.teams.microsoft.com/apps).
2. Click **Import app** and upload `deploy/teams/dist/whisoo-teams-staging.zip`.
3. Click **Preview in Teams** (top-right) → **Add to a meeting** → **Save**.

---

## Step 4 — Test End-to-End Inside a Live Teams Meeting
1. Join the Teams meeting where you added **Whisoo (Staging)**.
2. Click the **Whisoo** icon in the top meeting toolbar → the **Side Panel** opens on the right.
3. Click **Host a Game** → paste a staging Host Key (minted from `staging.whisoo.com<ADMIN_PATH>#keys`) → click **Create session**.
4. Click the brass **Share TV to Meeting Stage** button at the top of the Side Panel.
   - Whisoo's full live animated TV stage opens natively on the **Teams Meeting Stage** for everyone in the call!
5. Join the same Teams call from a second Teams account (or open **Play** tab in your own Side Panel):
   - When another participant opens **Whisoo** in the Side Panel, it **automatically detects** the active room bound to that Teams meeting and opens `/play` with the room code and their Teams name pre-filled—zero external browser needed!
6. Start **Remove One** or **Russian Roulette** and watch the live TV stage animate on the Teams Meeting Stage while everyone plays from their Side Panel.

---

## Step 5 — Promote to Production (Only After Staging Verification!)
1. Merge `feat/teams-app` into `main` and tag a new release.
2. Deploy to Production (`sudo whisoo deploy <tag>`).
3. Build the Production package:
   ```bash
   node scripts/build-teams-package.mjs prod
   ```
   This outputs `deploy/teams/dist/whisoo-teams-prod.zip` ready for submission in **Microsoft Partner Center (Microsoft Teams Store / AppSource)**.
