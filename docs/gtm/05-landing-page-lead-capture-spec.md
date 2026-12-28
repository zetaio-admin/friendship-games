# 05 — Landing Page Lead Capture, Follow-Up & Attribution Spec (GTM → Product Architect Handoff)

> **From:** Whisoo Independent GTM & Growth Lead
> **To:** Whisoo Product Architect
> **Date:** December 28, 2026
> **Codebase Audited (Read-Only):** `public/marketing.html`, `src/leads.js`, `src/analytics.js`, `src/campaigns.js`, `src/server.js`
> **Goal:** Upgrade `whisoo.com` + `play.whisoo.com` from a single 7-day trial form into a segmented, high-converting, fully attributed lead capture, automated Resend follow-up, and viral referral engine — without adding third-party SaaS bloat or breaking our cookie-free privacy posture.

---

## 1. Current State Audit (What Already Works vs. What Leaks)

**Strong foundation already built:**
- Progressive 2-step `#trial-modal` in `public/marketing.html` (email + honeypot + opt-in -> confirmation + optional phone/WhatsApp).
- Solid anti-abuse in `src/leads.js` (`normalizeEmail`, DNS MX check, disposable-domain blocking, subnet + HMAC device fingerprint).
- Hourly `runLifecycleEmailSweep` in `src/server.js` sending Day-6 expiry reminders (`expiryReminderSentAt`) and +20h post-session follow-ups (`followupSentAt`).
- Cookie-free SQLite `analytics_events` in `src/analytics.js` + Resend Batch campaigns in `src/campaigns.js`.

**Critical growth leaks we need to plug:**
1. **Single-intent capture cliff:** Visitors who are not hosting within the next 7 days (corporate offsite planners 3 weeks out, campus RAs planning Welcome Week, venue managers, or remote teams waiting for Zoom/Meet) have no capture path and bounce silently.
2. **Zero lead segmentation or dark-social attribution:** We capture an email, but we do not know whether the lead is a Friday friend-group host ($5.99), a campus RA ($19.99–$99), or a corporate People Ops manager ($69+), nor which TikTok creator / podcast / friend's living room drove Direct traffic.
3. **Missing `utm_content` and `ref_code` persistence:** `analytics_events` and `leads` store `utm_source`, `utm_medium`, and `utm_campaign`, but drop `utm_content` (needed for per-creator handles and outbound test slots) and `ref_code` (needed for host/creator referrals). Gumroad checkout links also need attribution passthrough so Gumroad Ping webhooks tie revenue back to the originating lead/source.
4. **Thin Resend follow-up cadence:** Only 2 automated post-claim emails exist (Day-6 expiry and +20h post-night). There is no Day-1 game-lineup guidance, no Day-4 date-extension rescue, no Day-14 win-back, and no instant founder alert when a high-value corporate/campus/venue lead signs up.
5. **Zero in-room Victory Podium guest capture:** Every session puts 7–39 warm guests on phones at peak emotion and lets them close Safari without capturing them as next weekend's hosts.

---

## 2. Landing Page Capture Architecture (`public/marketing.html`)

Keep the primary CTA fast and frictionless, and add **4 targeted capture touchpoints** mapped to real visitor intents:

### Capture Surface 1 — Upgrade `#trial-modal` Step 2 (Zero Added Friction on Step 1!)
- **Step 1 stays clean** (email + optional marketing opt-in -> instant Free Host Pass).
- **In Step 2** (right after *"Check your inbox!"*, above or alongside the optional WhatsApp box), add two optional 1-click micro-questions saved via `PATCH /api/leads/enrich`:
  1. **Use-case chip picker** (`lead_segment`): `"What are you hosting?"`
     - `Friends / House Party` (`friends`)
     - `Campus / Dorm / Club` (`campus`)
     - `Work Team / Offsite` (`team`)
     - `Café / Meetup / Coliving` (`venue`)
  2. **Self-reported attribution** (`heard_from`): `"Quick bonus: how did you find Whisoo?"` (1-tap chips: `TikTok / Reels`, `YouTube`, `Reddit`, `Friend's game night`, `Google`, `Other` + optional 60-char text input for creator/podcast name).
- **Why Step 2:** Adds zero friction to email capture conversion while unlocking automated segment-specific Resend follow-ups and capturing dark-social creator lift that UTMs miss.
- **Recommended Trial Term Adjustment (for founder sign-off):** Bump `TRIAL_PLAN.maxPlayers` from `8` → `10` (so 10-person apartment parties do not hit a paywall mid-trial on *Gem Black Market* / *Virus Game*) and `TRIAL_PLAN.keyValidDays` from `7` → `14` (so weekday planners hosting next weekend do not expire early).

### Capture Surface 2 — High-Value "Team, Campus & Venue Pass" Capture (`#team-lead-modal` / Pricing Section)
- Place a dedicated card/CTA in the pricing section (and optional `/teams` anchor/route): **"Hosting 15–40 for Work, Campus, or a Venue?"**
- Captures: `Work / .edu Email`, `Name`, `Organization`, `Group Size` (`12–20`, `20–40`, `40+`), `Target Event Date` (optional), `Segment` (`team`, `campus`, `venue`).
- **Instant payoff (Lead Magnet + Fast Path):**
  - Sends an immediate Resend email with: (a) **60-Minute Zero-Prep Host Run-of-Show guide**, (b) direct link to the **$69 Team & Offsite Pass** (or **$99 Quarterly Venue/Campus Pass**) with instant Gumroad PDF tax receipt, AND (c) an instant **preview sandbox/host pass** so the organizer can test on their office/lounge TV right away.
  - Fires an **instant founder alert** (`hello@whisoo.com` or optional `FOUNDER_ALERT_WEBHOOK_URL` for Slack/Discord) within 60 seconds so the founder can reply 1:1 while intent is hot!

### Capture Surface 3 — "Not Hosting This Week?" Low-Commitment Capture (Mid-Page / Footer)
- For visitors who browse games or interact with the simulator (`sim_interact` / `scroll_50`) without claiming a time-limited pass:
- Compact inline bar: **"Planning a night later this month? Save Whisoo + get the 7-Game Cheat Sheet (and claim your free pass whenever you're ready)."**
- Captures `email` + `marketing_opt_in: true` (`lead_type: 'later_host'`), does **not** burn a 7/14-day host key yet! Sends the 7-Game Cheat Sheet email with a 1-click **"Activate My Free Host Pass"** link valid whenever they host.

### Capture Surface 4 — Remote Video-Call Play Waitlist (Zoom / Google Meet / Teams)
- Compact inline waitlist input in the Roadmap/FAQ area: **"Want Whisoo inside Zoom, Google Meet, or Teams? Join the Remote Beta list."**
- Captures `email` + optional `team_size` (`lead_type: 'remote_waitlist'`). Quantifies demand for Roadmap #2 and builds a warm launch list without claiming remote play is live today.

### Capture Surface 5 (In-App Viral Multiplier) — Victory Podium Guest-to-Host Card (`play.html`)
- When the host clicks *End Session* and the Victory Podium flashes on TV, every guest's phone displays:
  1. A shareable **9:16 Winner / Night Recap Card** (room champion, Winning Phrase, games played, subtle `whisoo.com` studio frame).
  2. One-tap CTA: **"Host this for your own crew — claim a Free First-Night Pass"** -> inline email capture calling `/api/leads/trial` with `lead_type: 'podium_guest'`, `utm_source: 'in_room'`, `utm_medium: 'podium'`, and `referred_by_session_id` / `referred_by_lead_id`.
  3. **Double-sided reward:** When a referred guest actually activates a room with `≥4` players (`session_created` + `player_joined >= 4`), automatically email the original host **+1 bonus 12-player Game Night Key** (`referral_key_awarded`).

---

## 3. Automated Follow-Up Engine (`src/server.js`, `src/leads.js`, `src/campaigns.js`)

Upgrade `runLifecycleEmailSweep` (strictly on `mail.whisoo.com`, never touching cold outbound domains, disabled on `staging`/`sandbox`) to a clean **event-gated 5-touch Resend lifecycle**:

| Touch | Trigger & Guard Condition | Tracking Timestamp on `lead` | Job & Content Direction |
| :--- | :--- | :--- | :--- |
| **Email 0 (Instant)** | Free Pass claimed (`trial`) | `createdAt` | Deliver 1-click host key + 60-second TV/QR dry-run checklist + Winning Phrase tip. |
| **Email 1 (+24h)** | `!sessionCreatedAt && !paidOrderId && !day1LineupSentAt` | `day1LineupSentAt` | **"Pick your opener in 30 seconds"** — tailored evening playlists by group size (4–6 vs 7–8 vs 9+). If `lead_segment === 'team'` or `'campus'`, swap in the 20–40 player Tournament Batches lineup! |
| **Email 2 (Day 4)** | `!sessionCreatedAt && !paidOrderId && !midTrialRescueSentAt` (when valid window ≥7d) | `midTrialRescueSentAt` | **Date-Extension Rescue:** *"Hosting next weekend instead? Reply with your date and I'll extend your pass."* Drives human replies (massive deliverability boost + saves expiring leads). |
| **Email 3 (24h pre-expiry)** | Existing Day-6/T-24h unused reminder | `expiryReminderSentAt` | Final clean reminder with 1-click host link. |
| **Email 4 (+12h–20h post-session)** | `(gameFinishedAt || sessionCreatedAt) && !paidOrderId && !followupSentAt` | `followupSentAt` | Ask 1 quick reply question (*"Which game got the loudest reaction?"*) + upsell **5-Night Bundle ($15.99)** for `friends` OR **$69 Team / $99 Venue Pass** for `team`/`campus`/`venue` leads. |
| **Email 5 (Day 14 Win-Back)** | `marketingOptIn && !paidOrderId && !winbackSentAt && now - createdAt >= 14d` | `winbackSentAt` | Next-event angle (40-player Tournament Batches / birthday / offsite / new game drop). |

### Instant High-Value Lead Alert (Concierge Follow-Up)
- Add a lightweight helper `notifyFounderHighIntentLead(lead)` triggered whenever:
  - `lead_type === 'team_kit'` OR `lead_segment` is `team` / `campus` / `venue`, OR
  - Email domain is `.edu` or a non-freemail corporate domain (`!FREEMAIL_DOMAINS.has(domain)`).
- Sends a concise alert to `env.FOUNDER_ALERT_EMAIL || env.REPLY_TO` containing: email, org, segment, group size, UTM source/campaign/content, and direct `mailto:` reply link.

### New Audience Segments in `src/campaigns.js` (`selectCampaignRecipients`)
Extend segment filters so `/admin#campaigns` can target:
- Existing: `test`, `all` (opted-in), `unused_trial`, `played_trial`, `buyers`
- **Add:** `team_leads` (`leadSegment === 'team'`), `campus_venue` (`campus` or `venue`), `later_hosts` (`leadType === 'later_host'`), `remote_waitlist` (`leadType === 'remote_waitlist'`), `podium_guests` (`leadType === 'podium_guest'`).

---

## 4. Tracking, Attribution & `/admin#analytics` Upgrades

### A. Schema Additions (`analytics_events` + `leads`)
1. **`analytics_events` (`src/analytics.js`):**
   - Add columns: `utm_content TEXT NOT NULL DEFAULT ''`, `ref_code TEXT NOT NULL DEFAULT ''` (migrate safely via `ALTER TABLE` if missing).
   - Expand `ALLOWED_EVENTS` with:
     - `segment_selected`, `heard_from_saved`, `team_lead_submitted`, `later_host_saved`, `waitlist_joined`, `podium_cta_shown`, `podium_cta_claimed`, `referral_key_awarded`
2. **`leads` table (`src/leads.js` / store):**
   - Add fields: `leadType` (`trial` | `team_kit` | `later_host` | `remote_waitlist` | `podium_guest`), `leadSegment` (`friends` | `campus` | `team` | `venue` | `''`), `organization`, `groupSize`, `eventDate`, `heardFrom`, `utmContent`, `refCode`, `referredByLeadId`, `day1LineupSentAt`, `midTrialRescueSentAt`, `winbackSentAt`, `revenueCents`.
   - Include all new fields in `leadsToCsv()` export (keeping existing formula-injection sanitization!).

### B. Client-Side First-Touch & Last-Touch Attribution (`public/js/shared/analytics.js` + `public/js/marketing.js`)
- On landing (`whisoo.com`), parse `utm_source`, `utm_medium`, `utm_campaign`, `utm_content`, and `ref` from `location.search`.
- Persist **`whisoo_attr_first`** (write-once in `localStorage`, 30-day TTL) and **`whisoo_attr_last`** (overwrite in `sessionStorage`) — zero cookies, zero PII.
- Automatically attach `utmSource`, `utmMedium`, `utmCampaign`, `utmContent`, `refCode`, and `referrer` to:
  1. Every `/api/analytics/event` beacon.
  2. Every `/api/leads/*` POST payload.
  3. Every outbound **Gumroad checkout link** on `marketing.html` (append `?whisoo_src=...&whisoo_camp=...&whisoo_content=...&whisoo_ref=...` via Gumroad's supported `url_params` passthrough!) so Gumroad Ping webhooks (`src/billing.js` / `src/server.js`) record exact **attributed revenue by source, campaign, and creator** and automatically mark matching leads `status = 'paid'` with `paidOrderId` + `revenueCents`!

### C. `/admin#analytics` & `/admin#leads` Dashboard Upgrades
1. **Closed-Window Cohort Metrics:** Separate leads whose 7/14-day window is still open (`pending`) from closed cohorts so the dashboard reports truthful **Closed Activation Rate** (`claimed -> session_created with >=4 players`) and **Closed Paid Conversion Rate** (`claimed -> paid`).
2. **Source & Creator Attribution Table (`topContent` / `refCode`):** Show `visitors`, `trial_claims`, `rooms_hosted`, `paid_orders`, and `revenue_usd` grouped by `utm_source` + `utm_campaign` + `utm_content` / `ref_code` (instantly reveals which creator, subreddit, TikTok clip, or cold-email slot actually makes money).
3. **Lead Pipeline Filter Tabs in `/admin#leads`:** Filter by `leadType` (`trial`, `team_kit`, `later_host`, `remote_waitlist`, `podium_guest`), `leadSegment` (`team`, `campus`, `venue`, `friends`), and `status` (`sent`, `redeemed`, `played`, `paid`, `expired`), with 1-click **"Extend Key +7d"** and **"Send VIP Key"** buttons for fast founder follow-up.

---

## 5. Recommended Implementation Order (Fastest ROI First)

| Priority | Scope | Est. Effort | GTM Impact |
| :--- | :--- | :--- | :--- |
| **P0** | Persist `utm_content` + `ref_code` client-side -> `/api/leads/*` -> Gumroad URL params -> Gumroad Ping webhook revenue attribution + `/admin#analytics` creator/content breakdown. | Small | Unlocks full attribution before Week 1–4 creator & community drops go live. |
| **P0** | Upgrade `#trial-modal` Step 2 with 1-tap `lead_segment` + `heard_from` chips + instant founder email alert on `team`/`campus`/`venue`/work-domain leads. | Small | Captures B2B/campus high-value leads + dark-social attribution with zero Step-1 drop-off. |
| **P0** | Add Day-1 lineup email + Day-4 date-extension rescue + Day-14 win-back to `runLifecycleEmailSweep` (plus optional 10-player / 14-day `TRIAL_PLAN` bump). | Small | Lifts trial-to-room activation and saves weekend-planner expirations. |
| **P1** | Add `#team-lead-modal` (for $69 Team / $99 Venue passes), inline `later_host` cheat-sheet bar, and `remote_waitlist` capture on `marketing.html`. | Medium | Stops non-immediate B2B, campus, and remote visitors from bouncing empty-handed. |
| **P1** | Ship **Victory Podium Guest-to-Host Card** on `play.html` + automated bonus host key on referred room activation (`>=4` players). | Medium | Engineers Whisoo's `K > 1.0` room-to-room viral loop. |
