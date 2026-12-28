# Whisoo — Google Meet Add-on Setup & Sideload Guide (Staging → Prod)

## 1. Create a Google Cloud Project (5 minutes)
1. Go to [Google Cloud Console](https://console.cloud.google.com/) and create a project (e.g., `whisoo-meet-staging` for staging, or one project with separate deployments).
2. Copy your **Project Number** (numeric, e.g., `123456789012`) from **IAM & Admin → Settings**.
3. Enable these two APIs under **APIs & Services → Library**:
   - **Google Workspace Add-ons API**
   - **Google Workspace Marketplace SDK**
4. Configure **OAuth Consent Screen** (External or Internal):
   - App name: `Whisoo`
   - Support email: `hello@whisoo.com`
   - Privacy Policy: `https://whisoo.com/privacy`
   - Terms of Service: `https://whisoo.com/terms`

## 2. Add `GOOGLE_CLOUD_PROJECT_NUMBER` to Staging Server Env
SSH into your Hetzner server and add the numeric project number to staging env:
```bash
sudo whisoo staging env
# Add:
GOOGLE_CLOUD_PROJECT_NUMBER=123456789012
```
Deploy the `feat/meeting-plugins` branch to staging:
```bash
sudo whisoo staging deploy --branch feat/meeting-plugins
```
Verify `/api/embed/config` returns `"configured": true`:
```bash
curl -sS https://staging.whisoo.com/api/embed/config
```

## 3. Deploy & Sideload into a Real Google Meet Call
Using `gcloud` (or the **Google Workspace Add-ons** UI in Cloud Console):
```bash
gcloud workspace-add-ons deployments create whisoo-meet-staging \
  --deployment-file=deploy/meet/deployment.staging.json
gcloud workspace-add-ons deployments install whisoo-meet-staging
```
Now open **Google Meet** (`meet.google.com/new`):
1. Click **Activities** (bottom-right shapes icon) → **Whisoo (Staging)**.
2. Click **Host a Game Night** → paste a staging host key minted from `staging.whisoo.com<ADMIN_PATH>` → create a session.
3. Click the brass **Broadcast TV to Everyone in Call** button → Whisoo's live TV stage appears natively on the Meet Main Stage for every participant!
4. Every other participant in the call opens **Whisoo** from the prompt and automatically lands in `/play` with the room code pre-filled (or scans the QR code on the Main Stage with their phone).

## 4. Submitting to Google Workspace Marketplace (When Ready for Prod)
1. Merge `feat/meeting-plugins` into `main` and deploy to Production (`play.whisoo.com`).
2. Add `GOOGLE_CLOUD_PROJECT_NUMBER=...` to Production env (`sudo whisoo env`).
3. Create a deployment using `deploy/meet/deployment.prod.json`.
4. Under **Google Workspace Marketplace SDK → App Configuration**, link your deployment ID, set visibility to **Public** (note: private/public choice cannot be changed later!), and provide a pre-minted reviewer Host Key in your review notes so Google reviewers can test end-to-end.
