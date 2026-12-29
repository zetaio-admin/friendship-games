# Whisoo — Zoom App Setup & Marketplace Guide (Staging → Prod)

This guide walks you through registering **Whisoo** in the **Zoom App Marketplace**, testing live in a Zoom meeting on **Staging** (`staging.whisoo.com`), and publishing to **Production** (`play.whisoo.com`).

---

## 1. Create a Zoom General App (5 minutes)
1. Go to [Zoom App Marketplace → Build App](https://marketplace.zoom.us/develop/create).
2. Choose **General App** → **Create**.
3. Under **Basic Information**:
   - **App Name:** `Whisoo` (or `Whisoo (Staging)` for your staging test app)
   - **Select how the app is managed:** **User-managed**
   - Copy your **Client ID** and **Client Secret** (you’ll put these in Whisoo’s env file).
4. Under **OAuth Information**:
   - **OAuth Redirect URL:**
     - Staging: `https://staging.whisoo.com/api/embed/zoom/oauth`
     - Production: `https://play.whisoo.com/api/embed/zoom/oauth`
   - **OAuth Allow Lists:** add the same URL above.

---

## 2. Configure Surfaces (Zoom Apps in Meetings)
Under **Features → Surface**:
1. Enable **Meetings** (and optionally **Zoom Client / In-meeting**).
2. Enable **Zoom App SDK** (`In-client App Features`).
3. Set **Home URL**:
   - Staging: `https://staging.whisoo.com/embed/zoom`
   - Production: `https://play.whisoo.com/embed/zoom`
4. Set **Domain Allow List** (exact hostnames):
   - Staging: `staging.whisoo.com`, `whisoo.com`, `fonts.googleapis.com`, `fonts.gstatic.com`, `appssdk.zoom.us`
   - Production: `play.whisoo.com`, `whisoo.com`, `fonts.googleapis.com`, `fonts.gstatic.com`, `appssdk.zoom.us`
5. Click **Add APIs** under **Zoom App SDK** and enable these capabilities:
   - `getMeetingUUID`
   - `getMeetingContext`
   - `getRunningContext`
   - `getUserContext`
   - `shareApp`
   - `startCollaborate`
   - `joinCollaborate`
   - `onCollaborateChange`
   - `sendAppInvitationToAllParticipants`
   - `openUrl`

> **Scopes:** Keep OAuth scopes minimal — Whisoo does **not** need Zoom Cloud Recordings, Chat, or Calendar scopes. If Zoom requires at least one user scope for install, select only `zoomapp:inmeeting` (or basic `user:read:user` if prompted; Whisoo discards the token and stores zero Zoom user PII).

---

## 3. Configure Webhook & Deauthorization (Required for Marketplace)
Under **Features → Access** (copy your **Secret Token**) and **Event Subscriptions / Deauthorization**:
- **Event notification endpoint URL / Deauthorization Notification URL:**
  - Staging: `https://staging.whisoo.com/api/embed/zoom/webhook`
  - Production: `https://play.whisoo.com/api/embed/zoom/webhook`
- Click **Validate** — Whisoo automatically answers Zoom’s `endpoint.url_validation` HMAC-SHA256 challenge once `ZOOM_WEBHOOK_SECRET_TOKEN` is set in env!

---

## 4. Add Zoom Env Vars to Staging (or Production)
SSH into your Hetzner server and edit staging env:
```bash
sudo whisoo staging env
```
Add:
```dotenv
ZOOM_CLIENT_ID=<your-zoom-client-id>
ZOOM_CLIENT_SECRET=<your-zoom-client-secret>
ZOOM_WEBHOOK_SECRET_TOKEN=<your-zoom-secret-token>
ZOOM_REDIRECT_URI=https://staging.whisoo.com/api/embed/zoom/oauth
# Optional: if Zoom asks you to verify domain via /zoomverify/verifyzoom.html
ZOOM_VERIFY_TOKEN=<paste-zoom-verify-token-here>
```
Deploy `feat/meeting-plugins` to Staging:
```bash
sudo whisoo staging deploy --branch feat/meeting-plugins
```
Verify configuration:
```bash
curl -sS https://staging.whisoo.com/api/embed/config
# Expect: "zoom": { "configured": true, "clientId": "...", "webhookConfigured": true }
```

---

## 5. Test Live in a Real Zoom Meeting
1. In the Zoom Developer Portal → **Local Test**, click **Add App Now** (this opens OAuth → redirects to `https://staging.whisoo.com/embed/zoom?installed=1`).
2. Start a Zoom meeting in the **Zoom Desktop Client** (or Zoom Web Client).
3. Click **Apps → My Apps → Whisoo**.
4. Click **Host a Game** → paste a staging Host Key → create a session.
   - Whisoo automatically binds the room to your Zoom meeting’s `meetingUUID`.
5. Click **Invite All** (`sendAppInvitationToAllParticipants`) to prompt everyone in the meeting to open Whisoo — they automatically detect the live room and join in 1 tap!
6. Click **Share TV Stage to Call** (`startCollaborate` / `shareApp`) to project the live TV stage into the Zoom meeting while switching seamlessly between **Host**, **TV**, and **Play** tabs without dropping your connection.

---

## 6. Submitting to Zoom App Marketplace (Production)
Once tested on Staging and merged into `main`:
1. Deploy to Production (`sudo whisoo deploy <tag>`).
2. Add your **Production** Zoom credentials to `sudo whisoo env` (`ZOOM_CLIENT_ID`, `ZOOM_CLIENT_SECRET`, `ZOOM_WEBHOOK_SECRET_TOKEN`, `ZOOM_REDIRECT_URI=https://play.whisoo.com/api/embed/zoom/oauth`, optional `ZOOM_VERIFY_TOKEN`).
3. Verify domain ownership via Cloudflare DNS TXT or `https://play.whisoo.com/zoomverify/verifyzoom.html`.
4. Reuse the branding assets in `public/brand/marketplace/`, Support URL `https://whisoo.com/support`, Privacy Policy `https://whisoo.com/privacy`, and Terms `https://whisoo.com/terms`.
5. Include a reusable Production Reviewer Host Key in Zoom’s **Test Account & Instructions** section before submitting for review.
