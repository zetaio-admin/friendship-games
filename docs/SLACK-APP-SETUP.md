# Whisoo — Slack `/whisoo` Integration Setup Guide (Staging → Prod)

Whisoo's Slack integration is a lightweight, zero-message-access workspace launcher (`commands` scope only — never reads Slack messages, channels, or user profiles).

## 1. Create the Staging Slack App (2 minutes)
1. Open [api.slack.com/apps](https://api.slack.com/apps) → **Create New App** → **From a manifest**.
2. Pick your test/dev Slack workspace.
3. Switch the manifest editor to **JSON** and paste the entire contents of `deploy/slack/manifest.staging.json`.
4. Click **Next → Create**.
5. Under **Basic Information → App Credentials**, copy:
   - **Client ID**
   - **Client Secret**
   - **Signing Secret**

## 2. Add Slack Credentials to Staging Server Env
SSH into your Hetzner VPS:
```bash
sudo whisoo staging env
# Add:
SLACK_CLIENT_ID=your_staging_client_id
SLACK_CLIENT_SECRET=your_staging_client_secret
SLACK_SIGNING_SECRET=your_staging_signing_secret
SLACK_REDIRECT_URI=https://staging.whisoo.com/api/embed/slack/oauth
```
Deploy the latest tag to staging:
```bash
sudo whisoo staging deploy <tag>
```
Verify `/api/embed/config` shows `"slack": { "configured": true }`:
```bash
curl -sS https://staging.whisoo.com/api/embed/config
```

## 3. Install & Test in Your Slack Workspace
1. In **api.slack.com/apps** → **Install App** → **Install to Workspace** → **Allow**.
2. In any Slack channel, test all 3 commands:
   - `/whisoo` → Private (ephemeral) launcher with **Host a Game** button.
   - `/whisoo games` → Private lineup of all 8 Whisoo games.
   - Create a room on `staging.whisoo.com/host` (e.g. code `ABCD`), then type `/whisoo ABCD` in Slack → posts a channel-visible **Join Room ABCD** invite card with live player count, TV Stage link, and a **🔄 Refresh** button!

## 4. Promote to Production (`play.whisoo.com`)
1. Create a second Slack App from `deploy/slack/manifest.prod.json` (or update URLs to `https://play.whisoo.com/api/embed/slack/...`).
2. Add `SLACK_CLIENT_ID`, `SLACK_CLIENT_SECRET`, `SLACK_SIGNING_SECRET`, and `SLACK_REDIRECT_URI=https://play.whisoo.com/api/embed/slack/oauth` to `sudo whisoo env`.
3. Deploy to production (`sudo whisoo deploy <tag>`) and submit to the **Slack App Directory** when ready.
