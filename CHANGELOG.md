# Whisoo — Historic Changelog, Decision Log & Agent Spin-Off Chronicle

> **Purpose:** Complete chronological record of **what we built, why we built or changed it, what specialized agents/branches we spun off, and why certain ideas were rejected or parked.** Paired with [AGENTS.md](./AGENTS.md) and [docs/product/FUTURE-PLANS.md](./docs/product/FUTURE-PLANS.md), this file gives any new agent (of any model or vendor) full institutional memory from Day 1.
>
> **Maintenance Rule for Future Agents:** Whenever you ship a notable milestone, make a major product/architecture decision, revert a feature, or spin off a new branch/agent, append a concise entry under the current date with **What · Why · Decision/Spin-Off**.

---

## 2027-01-02 — Homepage, Pricing, Game Library, Dual Live Demo & Trial v2 Rebuild (`feat/home-onboarding-revamp`)

### Demo-First Mobile-App Landing Page, Dedicated `/pricing` & `/games` Pages, Trial v2 & Email-Code Host Wallet (`feat/home-onboarding-revamp`)
- **What:**
  - **Competitor Audit & Strategy (`docs/product/competitors/`, `docs/product/HOME-ONBOARDING-REVAMP-PLAN.md`):** Audited competitor teardowns against live code (rejected false "nobody eliminated / nobody watching" copy; logged parallel heats as a future product feature).
  - **Dual Browser-Native Playable Hero Demo (`public/js/demo/remove-one-demo.js`, `public/js/demo/time-auction-demo.js`):** Real 3-round Remove One vs. 2 bots running on the production engine + 1-round live hold-to-bid Time Auction blind clock demo, playable inline on desktop and in a `100dvh` full-screen app experience on mobile, bridging into "Host Tonight for Free" on finish or close.
  - **Mobile App-Shell UX (`public/marketing.html`, `public/css/marketing.css`, `public/js/marketing.js`, `public/js/shared/marketing-shell.js`):** Single frosted-glass floating bottom dock (`Home · Games · Pricing` + integrated Studio Brass CTA), swipe-to-dismiss bottom sheets with 1:1 pointer drag, "How many are coming?" interactive lineup picker, horizontal swipeable game cards, and smart Open-Inbox Step 2 button (Gmail/Outlook/Yahoo/iCloud/Proton + iOS `message://`, never `mailto:`).
  - **Dedicated `/pricing` Page (`public/pricing.html`, `public/js/pricing.js`, `src/billing.js`):** Removed pricing table from `/` (with legacy `/#pricing` and `/?kit=1` auto-redirect). Home & Parties tab streamlined to **Free Trial ($0) · Host Year Pass ($29 one-time, reusable, 12p) · Big Party Pass ($19.99)** (legacy `$5.99` Night & `$15.99` 5-Night Bundle hidden from UI while preserved for webhooks/refunds). Teams & Venues tab streamlined to **Team & Offsite ($69) · Venue Season ($99) · Annual Team & Venue Pass ($299 one-time, reusable, 40p)**.
  - **Dedicated `/games` Explorer (`public/games/index.html`, `public/js/games-page.js`, `public/js/shared/catalog.js`):** Desktop master-detail inspector + mobile swipeable 4-card flashcard bottom sheet across all 8 live games (Remove One & Time Auction first) plus all 11 upcoming studio briefs listed as **Coming Soon**.
  - **Trial v2 + Concurrency Guard + Email-Code OTP Host Wallet (`src/core/data.js`, `src/leads.js`, `src/server.js`, `src/email-templates.js`, `public/js/host.js`, `public/js/admin.js`, `public/terms.html`):** New trials grant **14 days full access up to 12 players** (unlimited test & play rooms, **1 active room at a time**), then seamlessly step down to **free hosting up to 4 players** (worded without *"forever"*). Added reusable-key 1-active-room concurrency guard (admin/marketplace reviewer test keys exempt) and 6-digit email-code Host Pass Wallet on `/host` (zero enumeration, canonical email match, 5-attempt lockout). Legacy v1 keys and pending marketplace reviewer keys verified backward-compatible.
  - **SEO & Lineup Expansion (`scripts/seo/content-lineups.mjs`, `scripts/gen-seo-pages.mjs`):** Added 3 player-count lineup guides (`/lineups/8-players`, `/lineups/12-players`, `/lineups/20-plus-players`), updated all 20 SEO pages + 26-URL `sitemap.xml` + `llms.txt` to point to `/pricing` and `/games`.
- **Why:** Close the biggest newcomer conversion gaps surfaced by the competitor teardown (cold mobile visitors needing instant play before signup, email-only host verification without dead-end buttons, eliminating "$5.99/night vs $5.99/yr" anchoring, and removing test-room burn on free trials).
- **Decision:** Built on isolated feature branch `feat/home-onboarding-revamp` for staging verification before merging to `main` and tagging `0.0.3.<hash>`.

---

## 2027-01-01 — Repo Cleanup, SEO & AI-Search Pillars Merged & Clean `main` Baseline

### SEO & AI-Search Pillars 1–3 Reviewed, Trademark-Hardened & Merged (`feat/seo-ai-search-pillars` → `main`)
- **What:** Reviewed and merged `feat/seo-ai-search-pillars` into `main`: 17 static SEO/GEO guide pages (`public/vs/*` 4 comparisons, `public/for/*` 5 use cases, `public/games/*` 8 per-game guides), `/llms.txt`, 21-URL `/sitemap.xml` with `<lastmod>`, `ItemList` + `sameAs` JSON-LD on `public/marketing.html`, footer directory + modal guide links + deep links (`/?trial=1`, `/?kit=1`, `/?plan=team#pricing`), clean-URL Express routing in `src/server.js`, generator `npm run seo:gen`, `docs/gtm/12-offsite-consensus-execution-kit.md`, and 21 automated SEO tests (`test/seo.test.js`).
- **Critical Review Fix:** Caught a P0 third-party TV show trademark issue on `/for/devils-plan-game-night` before deploy. Reframed the page cleanly to `/for/mind-game-night` (*"How to Run a TV-Style Mind-Game Night at Home with Friends"*), regenerated all 17 static HTML pages + `sitemap.xml` + `llms.txt`, and added automated zero-trademark assertions across every SEO page and `llms.txt` in `test/seo.test.js`.

### Repo Reorganization & Branch Cleanup (`83c1143`)
- **What:** Organized `docs/` into dedicated per-agent subfolders (`product/`, `brand/`, `gtm/`, `social/carousels/`, `legal/`, `security/`, `marketplaces/google-meet/`, `marketplaces/zoom/`) with a root [docs/README.md](./docs/README.md) index, removed stale untracked leftovers (`deploy/teams/`, `.DS_Store`), updated `test/i18n.test.js` & Continuity Pack paths, preserved parked Microsoft Teams work permanently under git tag **`archive/teams-app`** (`f77eb54`), and deleted all stale local & remote branches so only **`main`** remains ahead of the next major version rebuild.

### Universal Agent Handoff System (`22e9690` → `708e01c`)
- **What:** Created root [AGENTS.md](./AGENTS.md), [CLAUDE.md](./CLAUDE.md), this historic [CHANGELOG.md](./CHANGELOG.md), and the future roadmap architecture registry [docs/product/FUTURE-PLANS.md](./docs/product/FUTURE-PLANS.md), and organized `docs/` into dedicated per-agent subfolders (`product/`, `brand/`, `gtm/`, `social/`, `legal/`, `security/`, `marketplaces/` with [docs/README.md](./docs/README.md)).
- **Why:** Multiple AI agents across different sessions, models, and vendors work on Whisoo in parallel (core engineering, GTM, Legal/CLO, Brand, CRO/UX, Remotion promo video). Without a single canonical handoff manual and clean per-agent folder boundaries, fresh agents risk violating founder rules or mixing deliverables together.
- **Decision:** Every future session starts by reading `AGENTS.md` → `CHANGELOG.md` → `docs/product/FUTURE-PLANS.md`.

---

## 2026-12-31 — Email Deliverability Protection & Official Social Carousels

### Default Pause on Marketing & Lifecycle Email Campaigns (`0.0.2.60dd118`)
- **What:** Added `EMAIL_CAMPAIGNS_ENABLED` (default **`false`** / fail-closed) and `CAMPAIGN_EMAIL_FROM` across `src/campaigns.js`, `src/server.js`, `public/js/admin.js`, and `.env.example`. Both `runLifecycleEmailSweep()` and `POST /api/admin/campaigns/send` now stay paused unless explicitly enabled. Instant transactional emails (Free Host Pass claims, Gumroad receipts, Host Kit delivery) stay active.
- **Why:** Per the Independent GTM Lead's deliverability guidance, marketing blasts and automated lifecycle sweeps must **never** send from the primary `whisoo.com` domain while dedicated secondary sending mailboxes are still warming up.
- **Decision:** Keep campaigns paused until warmed secondary mailboxes are ready, then flip `EMAIL_CAMPAIGNS_ENABLED=true` + `CAMPAIGN_EMAIL_FROM=<warmed-domain>`.

### 48 Official 1080×1350 Social Media Game Carousels (`docs/social/carousels/`)
- **What:** Captured clean live TV (`1280×720`) + Phone (`390×720`) gameplay screenshots across all 8 games (stripping `"Bot "` prefixes and audio-unlock pills) and rendered **48 `1080×1350` (4:5) cards** (6 slides × 8 games) plus ready-to-post captions in `docs/social/carousels/CAPTIONS.md`.
- **Why:** Founder needed ready-to-post official game carousels for Instagram, TikTok Photo Mode, LinkedIn, and Facebook.
- **Design Pivot (Founder Feedback):** First draft of Slide 1 (`01-cover.png`) had too much copy/quotes. Redesigned all 8 cover cards into **bold emblem posters** where each game's official SVG icon dominates **60–70% of the card face** inside a studio spotlight ring, with only the bold game title and compact `Players · Duration · Vibe` pills underneath.

---

## 2026-12-30 — Landing Page UX Revamp, Studio Green Room, Russian Roulette Overhaul, Teams (Parked), Slack (Reverted), & Remotion Video Spin-Off

### Remotion 3-Minute Promo Video Session Spun Off
- **What:** Spun off dedicated handoff conversation **`6c7f8786-a393-47b8-9522-f207c4d446b4`** (`Whisoo 3-Min Remotion Promo Video`) owning isolated workspace `promo-video/` + installed official `remotion-dev/skills` (`.agents/skills/remotion-*`).
- **Why:** Video production (Blank + Tailwind + TypeScript Remotion app, ElevenLabs `/with-timestamps` voiceover with local TTS fallback, `@remotion/captions`, 1920×1080@30fps animated device frames) is heavy and independent from the core zero-build Express server; isolating it in `promo-video/` with a mandatory **Storyboard Artifact approval gate** protects both contexts.

### Google Workspace Marketplace Review Iteration (`13174449196`)
- **What:** Updated all 7 languages in `docs/marketplaces/google-meet/GOOGLE-MEET-STORE-LISTING-I18N.md` to append `™` to every Google product (`Google Meet™`, `Google Drive™`, `Gmail™`, `Google Calendar™` + localized equivalents) + Google LLC attribution footnotes; drafted plain-text reviewer reply (`docs/marketplaces/google-meet/google-meet-reviewer-reply.txt`) with reusable 90-day Test Host Key + workflow video slot.
- **Result:** Google cleared the **Trademark (`™`)** rejection on resubmission. Remaining 2 portal items: match OAuth Consent Screen App Name (`Whisoo`) to Store Listing, and confirm credential/video submission channel with `gwm-review@google.com`.

### Landing Page (`whisoo.com`) Full UX & Conversion Revamp + Technical SEO (`63464dd`, `0.0.2.3c3d82d`)
- **What:** Installed 10 SOTA design/motion/CRO skills (`apple-design`, `emil-design-eng`, `choreograph`, `improve-animations`, `taste-skill`, `taste-copywriting`, `cro`, `signup`, `onboarding`, `copy-editing`) and orchestrated a **4-stage multi-agent pipeline** on branch **`feat/landing-ux-revamp`**:
  1. *Product & User Researcher* → wrote `.agents/product-marketing.md` + audited live page (found 7 P0 flaws: 2,537 words, 6 competing forms, broken mobile simulator, Step-2 phone keyboard hijack, outdated Russian Roulette copy).
  2. *CRO & Onboarding Journey Architect* → compressed to 6 focused sections (~1,020 words), unified CTA (`Host a Free Night`), 2-tab Pricing (`Home & Parties` vs `Teams & Venues`), 8→40+ filterable Game Explorer with tap-to-open `flashcards.js` modal sheet, calm 2-step `#trial-modal`.
  3. *Conversion Copywriter* → rewrote all copy with zero AI tells and **evergreen game counts** (`Every game, one scoreboard`, `Every game included`, dynamic `All (N)` from `/api/games`) per founder directive so adding/removing games never breaks static copy.
  4. *UI/UX Director & Prototype Engineer* → built interactive preview + 8 Playwright screenshots for founder approval *before* shipping into `public/marketing.html`, `public/css/marketing.css`, and `public/js/marketing.js`.
- **Also Prepared:** Authored `docs/marketplaces/MEETING-APPS-LAUNCH-UPDATES.md` (order-agnostic Waves 0→3 copy, marketplace compliance rules, and optional `/api/embed/config` env auto-flip for when Meet/Zoom/Teams approve).
- **SEO & Staging Fix (`3c3d82d`):** Fixed `[hidden] { display: none !important }` specificity bug that broke `See Passes` on staging, made `#pricing` previewable on staging (while keeping live checkout/emails safely locked), and shipped `<link rel="canonical">`, JSON-LD `@graph` (`Organization`, `WebSite`, `WebApplication`, 5-item `FAQPage`), dynamic host/env-aware `/robots.txt`, and `/sitemap.xml`.

### Phone Waiting Lobby Redesign — Studio Green Room (`2a3c59f`, `0.0.2.ff90cee`)
- **What:** Replaced legacy Virus-Game-only lobby buttons on `/play` with the **Studio Green Room**: live overlapping avatar cluster, slim winning phrase card, single swipeable **Game Spotlight** card (`How to Play` + `↻ Next`), and a scalable **40+ Game Library Drawer** with group-size/vibe filters, auto-search at 12+ games, 4 swipeable visual flashcards (`flashcards.js`), and plain-English detailed rules.
- **Why:** Players joining a fresh room shouldn't see Virus Game rules when the table might only have 4 players—and the UI needed to scale gracefully from 8 games to 40+ games without becoming a wall of text.

### Slack Integration Reverted & Microsoft Teams App Built & Parked (`919a37c` → `d351457`, `feat/teams-app` `f77eb54`)
- **What Happened:** Built a `/whisoo` Slack launcher directly on `main`, tested it, and **rolled it back (`d351457`)** while preserving the `public/terms.html` / `public/privacy.html` legal redlines and `?code=` / finalized-session phone fixes (`eb1fafa`). Then built a full native **Microsoft Teams Meeting App** (Side Panel + Meeting Stage via `shareAppContentToStage`, v1.17 manifests, `.zip` packager, 342/342 tests passing) on isolated branch **`feat/teams-app` (`f77eb54`)**.
- **Why:** Slack has no live embedded video/stage surface (everything still happened outside Slack), making it poor UX. Meanwhile, Microsoft Teams worked natively, but the founder chose to **park Teams off `main`** for now to stay focused on **Google Meet + Zoom + core web launch**.
- **Process Decision Born Here:** Triggered the strict founder **Git Branching Policy** — *every new integration, big UI/UX change, or big feature MUST go on its own `feat/<name>` branch and verify on staging before touching `main`.*

### Russian Roulette Overhaul — Cylinder Strategy Edition (`0.0.2.53e448a`, `0.0.2.7edec27`)
- **What:** Completely replaced legacy "Pass the Gun" Russian Roulette with **Cylinder Strategy Edition** (3–12 seated players around an animated top-down steel Revolver SVG, chambers `A..N`, `6+` alive → 2 bullets / `≤5` → 1 bullet, snake turns `#1→#N→#1` with Open & Secret Peek / Rotate / Move Bullet, silent extra-move point purchases settled at game end, and one-click auto-paced human-speed clockwise firing: `3.2s` aim / `3.8s` blank / `5.0s` live, plus gunshot/click/spin SFX and personal phone results).
- **Why:** Legacy version felt too passive and lacked the social deduction & hidden-information mind-games that define Whisoo.

### Hidden Word v3, CLO Legal Fixes & Phone Join Hygiene (`0.0.2.8203557`, `0.0.2.f042217`, `0.0.2.1a0244b`, `0.0.2.eb1fafa`)
- **Hidden Word (`f042217`):** Changed from first-to-guess to round-robin `#1..#N` (2–5 turns/player) with simultaneous timed guessing when the AI similarity meter hits 95% (trimmed guesses, +1 per right guesser, spend 1 live point for extra guess, +2/+4/+6 clue-giver bonus if stumped).
- **CLO P0/P1 Legal & Security Fixes (`8203557`):** Applied Chief Legal Officer audit fixes across Zoom compliance, GDPR explicit marketing opt-in, RFC 8058 1-click unsubscribe, ePrivacy zero-cookie session-only attribution, and removal of all third-party TV show trademarks (`test/staging.test.js`).
- **Phone Join Hygiene (`1a0244b`, `eb1fafa`):** Fixed blank-page `ReferenceError`, fixed `?code=` query join links, detached players cleanly from finalized sessions on `session:leave` without looping back to old podiums, and added `Join another room` CTA on final podium.

---

## 2026-12-29 — Meeting Plugins (`0.0.2.*`), 8th Game, Flashcards, Audio Overhaul & Security Compliance

### Pre-Game Swipeable Visual Flashcards (`0.0.2.3d9646b`) & Equation High-Low (`0.0.2.7fa5245`)
- **What:** Shipped **Equation High-Low** (8th live game — math-poker showdown chasing High 20, Low 1, or Swing) and replaced dense rule text walls with **32 swipeable visual flashcards** (`public/js/shared/flashcards.js`, 4 visual cards × 8 games) written in Grade-4 plain English.
- **Rules Race & Time Auction Tuning (`bd8fff3`, `bb17e58`):** Gave Group Rules precedence over Personal Rules, excluded rule owners from `who:'any'` personal rules, added persistent bold roll display + human-paced sequential rule resolution, made Rules Race auto-advance rounds while giving Time Auction a Host Start-Round gate.

### Zoom App Integration, SSDLC & Real SAST/SCA Security Pipeline (`c75b565` → `0.0.2.e993950`)
- **What:** Shipped native **Zoom Apps SDK** integration (`src/zoom.js`, `public/embed/zoom/`, AES-256-GCM `x-zoom-app-context`, Collaborate/Share, `app_deauthorized` webhook + Data Compliance API, OAuth flow, `/docs/zoom`, 1824×176 cover + 5 gallery 1200×780 renders). Built real static security scanner (`npm run security:scan`), fixed static SQLite `getMany` issue, authored truthful 1-page SSDLC Policy PDF & dated SAST Report PDF (`docs/security/`), and confirmed **5-business-day support/security remediation SLA** (`ee18ebf`).
- **Spun Off:** Created SOTA **Chief Legal Officer (CLO)** skill (`.agents/skills/whisoo-chief-legal-officer/SKILL.md` + 10 installed legal skills) and spun off dedicated CLO session (`docs/legal/`).

### Google Meet Add-on (`0.0.2.5e3af6b`), 7-Language i18n (`5046080`) & Psychoacoustic Audio (`0.0.1.2606471`)
- **What:** Merged Phase 1 Google Meet Add-on into `main` (opening the `0.0.2.*` release line and cutting permanent `release/0.0.1.2606471`). Added app-wide **7-language i18n** (`en`, `fr`, `zh`, `es`, `ko`, `ja`, `pt`), dedicated `/support` page, exhaustive sectioned `.env.example`, replaced `"Host a Game Night"` with time-neutral `"Host a Game"` inside meeting plugins, removed manual Reconnect buttons (`184cb95`), and shipped game-sound-psychology WebAudio SFX overhaul (`public/js/shared/sfx.js`).
- **Remove One Tuning (`708925e`, `0a4d480`):** Fixed Round-7 infinite loop and kept **3 rounds** default.

---

## 2026-12-28 — ON-AIR STUDIO Redesign, Dual-OO Brand, 5-Tier GTM Pricing, Staging & Independent GTM Lead Spin-Off

### Brand & Design System Overhaul (`0.0.1.c150ec9` → `0.0.1.b3c868b`)
- **What:** Cut `release/0.0.0.040949c`, unified currency to **USD** (migrating from EUR), and overhauled the entire platform (landing, Host, Admin, TV, Phone, all games) into **`ON-AIR STUDIO` Dark** + **`Studio Daylight` Light Mode** (`b3c868b`).
- **Spun Off Brand Director:** Installed brand skills (`cofoundy/brand-skills`) + created `.agents/skills/whisoo-brand-director/SKILL.md`. Used Nano Banana (`image-generator`) for concept sheets, then hand-crafted mathematical vector assets: containerless **Eclipse Dual-OO (`○●`)** mark (`whisoo-mark.svg`) + 50/50 split-state game & equal-seat SVG icon system (`9f7f563`) + `Studio Eclipse` typography (`48b5991`).
- **UX & Security Hardening:** ADHD-friendly cognitive declutter (`c01c184`), locked `/admin` behind custom `ADMIN_PATH` (`33bbc35`), ETag `no-cache, must-revalidate` for instant Cloudflare deploys (`77081d5`).

### GTM Infrastructure, Free Host Pass, Tournament Mode & Staging (`399d227` → `905dd34`)
- **What:** Shipped **Free Host Pass** trial with multi-layer anti-abuse (`5250d56`), **Tournament Batch Mode** across all games (`3f654bf`, scaling 2–40 players into automatic heats → Grand Final), **Resend** templates + campaign engine (`2d02f04`), first-party SQLite Website Analytics (`/admin#analytics`, `7914f92`), isolated Hetzner **Staging environment** (`staging.whisoo.com :3001`, `64e7cf5`, `0bc6286`), **Phase 0 Universal Embed Core** (iframe Bearer/Socket auth + OWASP CSP headers, `960cc64`), and **5-tier GTM pricing** (`$5.99 / $15.99 / $19.99 / $69 / $99 90-day reusable`, `905dd34`).
- **Spun Off Independent GTM Lead:** Created `.agents/skills/whisoo-gtm-lead/SKILL.md` + 14 marketing skills (`593435a`) and spun off an independent GTM Lead session owning `docs/gtm/` to reason from first principles without bias from earlier marketing work.

---

## 2026-12-24 to 2026-12-27 — Core Platform Genesis, First 6 Games & Hetzner VPS Migration (`0.0.0.*`)

- **2026-12-24 (`089b1f7` → `f8c52d5`):** Built the original multi-game TV + Phone PWA platform (`public/games/<id>/` modular engine/tv/player/bot split), sessions, global leaderboard, Host dashboard, Admin console + Game Test Bench, and first 4 games (**The Virus Game**, **Remove One**, **Hidden Word**, **Rules Race**). Removed third-party show name from game screens early (`2ec4c25`).
- **2026-12-25 to 2026-12-26 (`b277ada`, `5be280b`):** Added **Gem Black Market** (8+p) and **Time Auction** (2+p), drafted 19 future game briefs in `game-briefs/`, and hit Vercel Serverless WebSocket timeout ceilings (`300s`/`800s`).
- **2026-12-27 (`4c63bd4` → `26528d5`):** **Major Infra Pivot — Left Vercel Serverless for Hetzner VPS + SQLite WAL + Caddy + Cloudflare R2 daily encrypted backups (`whisoo` CLI).** Why: Real-time 2-hour multiplayer rooms need persistent WebSockets and zero-latency SQLite state without serverless cold starts or 800s disconnects. Shipped Gumroad prepaid billing, Winning Phrases, TV Pairing Lock, and split `whisoo.com` (marketing) vs `play.whisoo.com` (`/host`).
