# Whisoo Homepage + Onboarding Rebuild: Plan v3 (Final Approved)

**Branch:** `feat/home-onboarding-revamp` (cut from `main` at `e871fb9`, no tag numbers until merge)
**Workflow** (`deploy/hetzner/deploy-staging.sh` + `whisoo-ctl.sh`):
- Iterate on staging: `sudo whisoo staging deploy --branch feat/home-onboarding-revamp`
- Accept: merge to `main` → tag `0.0.3.<hash>` → `sudo whisoo deploy 0.0.3.<hash>`
- Abandon: delete branch → `sudo whisoo staging deploy 0.0.2.4ea0bf9` (or `sudo whisoo staging rollback`)

---

## Locked Product & Pricing Decisions

### 1. Trial v2 — 14-Day Full-Table Trial → Free 4-Player Ongoing Tier
- **Days 1–14:** Full access to every live game, up to **12 players**, unlimited test/play rooms (**1 active room at a time**), 12-hour room windows. No card, no subscription.
- **After Day 14:** Same host key automatically steps down to **free hosting for up to 4 players** (1 active room at a time, 12-hour room windows). Never hits a 403 wall; naturally prompts upgrade when a 5th guest joins or when selecting 7+/8+ games (`The Virus Game`, `Gem Black Market`).
- **Copy rule:** Worded cleanly without *"forever"* (e.g., *"Try everything free for 14 days (up to 12 players). After that, keep hosting free for up to 4 players."*).
- **Concurrency security guard (`src/server.js`):** Enforce **1 active live room at a time per reusable key** (admin/marketplace reviewer test keys exempt or capped higher so Google Meet/Zoom reviewers are never blocked).
- **Backward compatibility:** Existing single-use Free 1st Night keys, legacy paid keys (`night`, `bundle`, `party`, `team`, `venue`), and pending Google Meet (`13174449196`) / Zoom marketplace reviewer keys remain 100% untouched and protected by regression tests.

### 2. Dedicated `/pricing` Page (Zero Pricing Table on `/`)
- **Landing page (`/`):** 100% focused on **playing Remove One vs. 2 bots** and **signing up for Host for Free**. No pricing cards on `/` — only a clean `Pricing` nav/dock link and a quiet reassurance line (*"Start free, no card, no subscription. Friends always play free. See passes →"*).
- **Legacy links preserved:** `/#pricing`, `/?plan=team#pricing`, and `/?kit=1` auto-redirect cleanly to `/pricing` preserving query params & UTMs. `#kit-modal` (Team Host Kit) lives on `/pricing`. All 17 SEO pages, `llms.txt`, `sitemap.xml`, email templates, `host.js`, and tests updated to `/pricing`.
- **Tab 1 — Home & Parties (3 cards; `$5.99` Night & `$15.99` 5-Night Bundle removed from UI, kept as legacy SKUs in `src/billing.js` webhook parser only):**
  1. **Free Trial — `$0`:** 14 days up to 12 players (all games, unlimited test/play rooms, 1 active at a time), then keep hosting free for up to 4 players.
  2. **Host Year Pass — `$29`** *(Featured)*: One-time payment, **no auto-renew** · unlimited nights for 365 days · up to 12 players · 12-hour rooms · 1 active room at a time.
  3. **Big Party Pass — `$19.99`:** One-time · 1 night · up to 40 players (Tournament Batches) · 24-hour room · valid 180 days.
- **Tab 2 — Teams & Venues (3 clean cards):**
  1. **Team & Offsite Pass — `$69`:** 1 commercial event · up to 40 players · 24h · PDF receipt + Run-of-Show.
  2. **Venue & Campus Season — `$99`:** 90 days · unlimited 40-player nights · 24h · reusable commercial license.
  3. **Annual Team & Venue Pass — `$299`** *(Featured)*: 365 days · unlimited 40-player events · 24h · reusable commercial license + PDF receipt + Run-of-Show + printable QR kit.

### 3. Hero, Demo & Email Onboarding Flow
- **Primary Hero CTA:** **`Play a round now`** → launches a real 3-round **Remove One vs. 2 bots** game running on the live browser-safe `public/games/remove-one/engine.js` + `bot.js`.
  - Mobile: full-screen native-app-feel experience (bottom dock hides during gameplay).
  - Desktop: inline TV + phone stage in hero.
  - Finish (or close after ≥1 round): shows the **"Host for Free"** bridge layer inside the demo (`Start my 14-day free trial` + `Play again`). Immediate `✕` (0 moves) closes cleanly without an intrusive popup and shifts the mobile dock pill to `Host Free`.
- **Email-verified Free Trial Link:** Key is emailed (never shown on screen). Step 2 removes the dead-end "Open Host Dashboard" button and shows **"Check your inbox"** + a **smart Open Inbox button** for major webmail providers (Gmail pre-filtered `from:whisoo`, Outlook, Yahoo, iCloud, Proton) + iOS Apple Mail (`message://`, never `mailto:`), plus `Resend link` and `Change email`.
- **Email-Code Host Sign-In (OTP Wallet) on `/host`:** Enter email → 6-digit one-time code (10 min expiry, rate-limited, 5-attempt lockout, zero email enumeration, canonical email match, counts against transactional Resend bucket) → list of active passes with 1-tap launch. Pasting a UUID still works.

### 4. Mobile App-Shell Experience (`< 768px`)
- One unified frosted-glass floating bottom dock (`Home · Games · Pricing` + integrated Studio Brass `Play` / `Host Free` pill), respecting `env(safe-area-inset-*)` and `100dvh`. Hidden during full-screen demo play.
- Swipe-to-dismiss bottom sheets (`--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`) for Game Flashcards, Free Trial signup, and Pass details, with pointer-drag tracking, `:active { transform: scale(0.97) }`, `@media (hover: hover)`, and `prefers-reduced-motion`.
- Swipeable scroll-snap game & lineup cards + **"How many are coming?"** interactive lineup picker (`2–5` / `6–12` / `13–40`) hydrated from `/api/games`.
- Remove One and Time Auction headlined first; every game card displays truthful **players · minutes · energy · best for** labels.

---

## Build Sequence & Approval Gates

1. **Step 1:** Update plan doc *(done)*.
2. **Step 2:** Build browser-native `public/js/demo/remove-one-demo.js` (real `engine.js` + `bot.js`) + unit tests.
3. **Step 3 (GATE):** Build isolated preview (`/preview/home-0.0.3` and `/preview/pricing-0.0.3`, `noindex`), capture real Playwright screenshots (iPhone 390, Android 412, Desktop 1440, Light Mode, Full-Screen Mobile Demo, Pricing Tabs) and **pause for founder approval** before overwriting live `public/marketing.*`.
4. **Step 4:** Implement Trial v2 (`src/leads.js`, `src/server.js`, `src/email-templates.js`, `src/campaigns.js`, `public/js/host.js`, `public/js/admin.js`), reusable-key concurrency guard, OTP Host Wallet, and new `billing.js` plans (`year`, `org_year`) + regression tests.
5. **Step 5:** Promote approved preview into live `public/marketing.*` + `public/pricing.html`, update SEO generator + 3 new lineup pages (`/lineups/8-players`, `/12-players`, `/20-plus-players`), update analytics events + Terms redline.
6. **Step 6:** Full `npm test`, `npm run security:scan`, and Playwright QA; push branch for staging deploy.
