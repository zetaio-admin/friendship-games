# Whisoo — Future Planned Work Registry (File Residences & Envisioned Solutions)

> **Purpose:** Every planned, paused, parked, or horizon initiative for Whisoo has a **defined file/branch residence** and a **concrete envisioned technical & product solution** here so any future agent can resume immediately without re-inventing the architecture or hunting through old chats.
>
> **Maintenance Rule:** Whenever a new planned feature is discussed or deferred, add an entry here naming its **Residence**, **Status**, and **Envisioned Solution**, and move completed items to [CHANGELOG.md](../../CHANGELOG.md).

---

## 1. Meeting Apps Marketplace Launch Waves (Google Meet™, Zoom & Microsoft Teams)
- **Status:** Google Meet™ (`13174449196`) & Zoom App in Marketplace review · Microsoft Teams **built & parked** on branch `feat/teams-app`.
- **File / Branch Residence:**
  - Launch copy & wave playbook: `docs/marketplaces/MEETING-APPS-LAUNCH-UPDATES.md`
  - Google Meet™ embed & store kit: `public/embed/meet/`, `deploy/meet/`, `docs/marketplaces/google-meet/GOOGLE-MEET-SETUP.md`, `docs/marketplaces/google-meet/GOOGLE-MEET-STORE-LISTING-I18N.md`, `docs/marketplaces/google-meet/google-meet-reviewer-reply.txt`
  - Zoom App embed & review docs: `src/zoom.js`, `public/embed/zoom/`, `docs/marketplaces/zoom/ZOOM-APP-SETUP.md`, `docs/marketplaces/zoom/zoom-technical-design.txt`, `docs/marketplaces/zoom/zoom-reviewer-notes.txt`, `docs/security/`
  - Microsoft Teams App (parked): git tag **`archive/teams-app`** (`f77eb54`) — `src/teams.js`, `public/embed/teams/`, `deploy/teams/`, `scripts/build-teams-package.mjs`, `docs/TEAMS-APP-SETUP.md` (restore anytime via `git checkout -b feat/teams-app archive/teams-app`)
- **Envisioned Solution:**
  1. **Zero-Redeploy Env Auto-Flip (`GET /api/embed/config`):** Add `MARKETPLACE_MEET_URL`, `MARKETPLACE_ZOOM_URL`, and `MARKETPLACE_TEAMS_URL` in `.env` (validated against strict host allowlists `workspace.google.com`, `marketplace.zoom.us`, `appsource.microsoft.com`, `teams.microsoft.com`). Expose `marketplaceUrls` + `marketplaceLive` on `/api/embed/config` (`Cache-Control: public, max-age=300`) so `public/js/marketing.js` automatically transitions `.remote-note`, `#teams-marketplace-bar`, `#faq` Q5, and `.hero-reassure` across **Waves 0 → 3** without breaking the single-primary-CTA hierarchy.
  2. **Inbound Marketplace Routing:** Configure store portal links with `?utm_medium=marketplace` so visitors arriving from Google Workspace, Zoom, or Teams marketplaces get a compact context ribbon, auto-selected Pricing Tab 2 (`Teams & Venues`), and pre-tagged `team` attribution.
  3. **Google Meet™ `Resync TV` Polish (small upcoming fix):** Update `broadcastToMainStage()` in `public/embed/meet/sidepanel.js` to call `sidePanelClient.setActivityStartingState(...)` when `stageLive === true` (instead of calling `startActivity()` twice), and evaluate setting `"supportsScreenSharing": true` in `deploy/meet/deployment.prod.json`.
  4. **Microsoft Teams Promotion (later):** Rebase/merge `feat/teams-app` onto `main`, verify on staging, build `node scripts/build-teams-package.mjs prod`, and submit `deploy/teams/dist/whisoo-teams-prod.zip` to Microsoft Partner Center.

---

## 2. Outbound & Lifecycle Email Campaign Resumption (Warmed Secondary Domains)
- **Status:** **Paused by default** (`EMAIL_CAMPAIGNS_ENABLED=false` in `0.0.2.60dd118`) while dedicated secondary sending mailboxes warm up.
- **File Residence:**
  - App campaign engine & kill-switch: `src/campaigns.js`, `src/email-templates.js`, `src/server.js`, `public/js/admin.js`, `.env.example`
  - GTM outbound, lead-sourcing & 90-day sequences: `docs/gtm/03-compliant-lead-sourcing-playbook.md`, `docs/gtm/04-campaign-execution-90-day-plan.md`, `docs/gtm/08-creator-outreach-wave1-emails.md`
- **Envisioned Solution:**
  - Keep `whisoo.com` / `mail.whisoo.com` strictly reserved for **instant transactional emails** (Free Host Pass claims, Gumroad pass receipts, Host Kit PDFs).
  - Once secondary sending domains finish warm-up (SPF/DKIM/DMARC verified, clean deliverability), resume Resend lifecycle & marketing campaigns via `sudo whisoo env`:
    ```bash
    EMAIL_CAMPAIGNS_ENABLED=true
    CAMPAIGN_EMAIL_FROM=Whisoo <hello@warmed-secondary-domain.com>
    ```
  - Keep `RESEND_DAILY_LIMIT=100` and `RESEND_TRANSACTIONAL_RESERVE=25` so automated sweeps never starve transactional pass delivery. Verify all cold prospect lists before sending (zero unverified scraping).

---

## 3. SEO & AI-Search Pillar Content Expansion (Pillar 3 Off-Site Consensus & Ongoing Updates)
- **Status:** **Pillars 1–2 shipped on `main`** (17 static `/vs/*`, `/for/*`, `/games/*` pages, `/llms.txt`, 21-URL `/sitemap.xml`, `ItemList` + `sameAs` JSON-LD, trademark-cleaned `/for/mind-game-night`, `npm run seo:gen`, `test/seo.test.js`). **Pillar 3 (Off-site multi-source consensus)** is ready for external directory/community execution.
- **File Residence:**
  - Strategy & execution kits: `docs/gtm/11-seo-and-ai-search-playbook.md`, `docs/gtm/12-offsite-consensus-execution-kit.md`, `docs/gtm/trackers/offsite-consensus-tracker.csv`, `docs/gtm/trackers/seo-ai-visibility.csv`
  - Generator & content sources: `scripts/gen-seo-pages.mjs`, `scripts/seo/content-games.mjs`, `scripts/seo/content-pages.mjs`
  - Generated pages & sitemap: `public/vs/`, `public/for/`, `public/games/*.html`, `public/llms.txt`, `public/sitemap.xml`, `test/seo.test.js`
- **Envisioned Solution:**
  - Re-run `npm run seo:gen` whenever a new game ships, pricing changes, or competitor data updates (with `SEO_UPDATED_ISO=YYYY-MM-DD`).
  - Execute Pillar 3 off-site profiles (`AlternativeTo`, `Product Hunt`, `Crunchbase`, `SaaSHub`, `G2/Capterra`) and append each verified live URL to `sameAs` in `public/marketing.html`.
  - Keep every page 100% free of third-party TV show trademarks and AI copy tells (enforced automatically by `test/seo.test.js` & `test/staging.test.js`).

---

## 4. 3-Minute Remotion Promo Video & 20-Second Living-Room Hero Clip
- **Status:** Remotion workspace (`promo-video/`) actively scaffolded in dedicated handoff session `6c7f8786-a393-47b8-9522-f207c4d446b4`; 20s live-action hero clip scripted and ready to film.
- **File Residence:**
  - Remotion project: `promo-video/` (isolated Blank + Tailwind + TypeScript workspace; skills in `.agents/skills/remotion-*`)
  - 20-second real-room clip script & FFmpeg/R2 hosting guide: `docs/brand/WHISOO-CLIP-SCRIPT.md`
- **Envisioned Solution:**
  - **Remotion 3-Min Explainer (`1920×1080 @ 30fps`, 170–190s):** Playwright 2× real app captures inside sleek TV/Phone bezels over an animated `#0C0B0A` studio grid, `spring()`/`interpolate()` camera pans & zooms, SVG `strokeDashoffset` callouts, animated cursor clicks, ElevenLabs `/with-timestamps` voiceover (graceful fallback to local TTS if credits/key unavailable), and synced `@remotion/captions`. Pause at Storyboard Artifact before audio/render.
  - **20-Second Muted Hero Loop:** Film 4–6 friends on a couch with TV + phones, compress to `<2.5 MB` H.264 MP4 + WebM + WebP poster via `ffmpeg`, host free on Cloudflare R2 (`media.whisoo.com`, zero egress fees), and drop into `public/marketing.html` with `prefers-reduced-motion` fallback.

---

## 5. Expanding the Game Library (Games #9 → #40+)
- **Status:** 8 games live on `main`; **11+ additional game designs already briefed** in `game-briefs/`.
- **File Residence:**
  - Design briefs & candidate backlog: `game-briefs/` (`02-either-or.md`, `03-secret-number.md`, `04-mystery-exchange.md`, `06-laying-grass.md`, `08-zoo.md`, `09-treasure-island.md`, `10-unknown.md`, `11-halloween-monster.md`, `12-auction-bingo.md`, `14-doubt-and-bet.md`, `17-crooked-cops.md`, `SUGGESTIONS.md`, `_excluded.md`)
  - Engine & UI wiring: `public/games/<id>/{engine.js, tv.js, player.js, bot.js}`, `src/games.js`, `src/bots.js`, `public/js/shared/flashcards.js`, `public/icons/games/<id>.svg`
- **Envisioned Solution:**
  - Every new game follows the strict modular plugin contract (`engine.js` pure rules + `playerView`/`tvView` redaction + `bot.js` brain for Admin Test Bench + 4 visual cards & plain-English rules in `flashcards.js` + 50/50 split-state SVG icon + `node --test` suite + `feat/<game-id>` branch verified on staging).
  - **Zero marketing/lobby HTML maintenance needed:** Both the Studio Green Room phone drawer (`public/js/phone.js`) and the revamped landing page (`public/js/marketing.js`) hydrate dynamically from `/api/games`, update `All (N)` automatically, and automatically reveal a search bar once the catalog reaches **12+ games**.
  - Re-run the social carousel pipeline for each newly shipped game so `docs/social/carousels/<id>/` stays in sync (keeping the 60–70% emblem cover rule).

---

## 6. Human + AI Social Playground (10-Year North Star — Experimental)
- **Status:** Architectural blueprint finalized; **zero code shipped yet** (strict rule: *zero public claims about AI play on `whisoo.com` until shipped*).
- **File Residence:**
  - Full architectural brief: `docs/product/roadmap-briefs.md` (**Brief 2**)
  - Visual grammar & equal-seat SVG glyphs (`○` human, `●` AI agent, `◉` voice/humanoid, `◐` Turing masked): `public/brand/WHISOO-AGENT-BRIEF.md`, `public/icons/`
- **Envisioned Solution (3 Experimental Milestones):**
  1. **Milestone 1 — "Bring Your Own Agent" Sandbox:** Add optional `legalActions(state, playerId, ctx)` enum menus per engine (inverting the contract so agents can only submit server-issued `actionId`s + `stateSeq`—never raw state or illegal payloads). Mint revocable per-seat bearer tokens (`dp_agent_<token>`), expose thin **MCP + REST/SSE** adapters over `withSessionLock`, enforce `playerView` redaction parity, and auto-fallback to `public/games/*/bot.js` on timeout/disconnect so a slow model never stalls a table.
  2. **Milestone 2 — Social Negotiation Playtest:** Add **Tier A** typed speech-act enum pills (`CLAIM_ROLE`, `ACCUSE`, `VOUCH`, `OFFER_DEAL`, `ACCEPT/REJECT`) + opt-in **Tier B** ephemeral rate-limited table-talk feed (wrapped as untrusted data to prevent prompt injection) + optional **Turing / Mystery Mode** toggle.
  3. **Milestone 3 — Living-Room Voice AI Pilot:** Connect one OpenAI Realtime API / voice agent to the TV client's mic/speaker + the exact same MCP `submit_action` gateway so the AI talks aloud in the room while playing secret moves invisibly.

---

## 7. Legal Entity, Formal IP, Gumroad Polish & B2B Procurement Readiness
- **Status:** Terms & Privacy redlined on `main`; awaiting founder legal entity details & manual Gumroad portal settings.
- **File Residence:**
  - Risk register & CLO deliverables: `docs/legal/01-legal-risk-audit.md`
  - Live legal pages: `public/terms.html`, `public/privacy.html`, `public/support.html`
  - Active checklist: `docs/product/TODO.md` (Sections 1 & 2)
- **Envisioned Solution:**
  - **Manual Gumroad Portal:** Confirm all 5 passes (`$5.99`, `$15.99`, `$19.99`, `$69`, `$99`) are unified in USD with active Ping webhooks, change seller display name from `zetauser5` → `Whisoo`, disable optional tip prompt, and verify receipts display `Whisoo`.
  - **Operator Identity:** Once legal entity & physical notice address are finalized, populate them in `public/terms.html`, `public/privacy.html`, and `src/email-templates.js` footers.
  - **B2B Procurement Pack (CLO):** Draft lightweight 1-page B2B Data Processing Addendum (DPA) & Security/Privacy One-Pager under `docs/legal/` for corporate `$69` / `$99` buyers.
  - **Post-Validation Defensive Brand Assets:** Secure `whisoo.app`, `whisoo.nl`, `@whisoo` / `@playwhisoo`, and commission formal trademark clearance/filing.

---

## 8. Post-Validation Social Proof, Cohort Analytics & Paid Experiments
- **Status:** First-party cookieless SQLite analytics & closed-window cohorts already live at `/admin#analytics` (`src/analytics.js`, `public/js/shared/analytics.js`); waiting on real user volume.
- **File Residence:**
  - Conversion & cohort measurement plan: `.agents/product-marketing.md`, `src/analytics.js`, `public/js/shared/analytics.js`, `public/js/admin.js`
  - Optional external analytics env hooks: `.env.example` (Cloudflare Web Analytics, Plausible, Umami, GA4, PostHog — auto-disabled on staging)
- **Envisioned Solution:**
  - Measure real **Day 0–14 activation** (`host_night_activated`: ≥1 round with ≥2 joined devices) against separate **Day 15–45 paid conversion** cohorts before iterating pricing or hero copy.
  - Once validated with real hosts, add genuine permissioned host testimonials, an authentic living-room photo, and a real hosted-nights counter to `public/marketing.html` (never fabricate social proof).

---

## 9. Parallel Tournament Heats & Event/Lineup Builder (Post-0.0.3 Product P1)
- **Status:** Planned after `0.0.3` homepage + onboarding validation.
- **File Residence:** `src/core/tournament.js`, `public/js/host.js`, `docs/product/HOME-ONBOARDING-REVAMP-PLAN.md`
- **Envisioned Solution:**
  - **Parallel Heats (`src/core/tournament.js`):** Allow multiple heats to run simultaneously on phones while the TV broadcasts a multi-heat live ticker, so 15–40 player events have zero long spectator waits before we ever make "nobody just watching" copy claims.
  - **Saved Event/Lineup Builder:** Let hosts name an evening, queue 3–5 games with a weighted finale, and save/re-host favorite lineups across Trial, Host Year, and Annual Team & Venue passes.
  - **New Gumroad Products for 0.0.3 Yearly Passes:** Create live Gumroad products & set `CHECKOUT_URL_YEAR` / `GUMROAD_PERMALINK_YEAR` (`$29`) and `CHECKOUT_URL_ORG_YEAR` / `GUMROAD_PERMALINK_ORG_YEAR` (`$299`) in production `.env`.
