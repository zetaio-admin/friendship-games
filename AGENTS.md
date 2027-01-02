# Whisoo — Universal Agent & Engineering Handoff Manual (`AGENTS.md`)

> **Purpose:** Single source of truth so any AI agent or engineer—across **any model or vendor** (Antigravity, Claude Code, Codex, Cursor, Windsurf, Gemini, GPT)—can pick up **Whisoo** reliably from zero context without violating founder rules, repeating resolved debates, or stepping on parallel workstreams.
>
> **Mandatory Reading Order (3-File Continuity Pack):**
> 1. **[AGENTS.md](./AGENTS.md)** *(this file)* — Rules, hard caps, past decisions, directory map, and specialized agent respawn prompts.
> 2. **[CHANGELOG.md](./CHANGELOG.md)** — Full chronological history of what we built, why we built/reverted it, and every agent/branch we spun off.
> 3. **[docs/product/FUTURE-PLANS.md](./docs/product/FUTURE-PLANS.md)** — Every planned, paused, parked, or horizon initiative, its exact file/branch residence, and how we envision solving it.
> 4. **[docs/README.md](./docs/README.md)** — Clean index of every specialized agent subfolder under `docs/`.
>
> **Last updated:** `2027-01-02` · **Current `main` release:** `0.0.2.4ea0bf9` (`4ea0bf9`) · **Next major rebuild line:** `0.0.3.<hash>` (new feature branch)

---

## 1. Product & Tech Stack Snapshot

- **Product:** **Whisoo** (`https://whisoo.com` marketing · `https://play.whisoo.com` live app · `https://staging.whisoo.com` staging sandbox).
- **What it does today:** Turns any TV, projector, or video-call stage into a live broadcast bluffing & social-strategy game show while **2–40 players** scan a QR code in Safari or Chrome and play secret hands/moves from their phones (zero app installs, zero guest accounts).
- **10-Year North Star:** Build the cultural social arena where humans and AI agents/models bluff, ally, negotiate, and play as equals at the same table (`docs/product/roadmap-briefs.md`). *Rule: zero public claims about AI agent play on the marketing site until shipped.*
- **Core Stack (Zero Build Step on Core App):**
  - **Runtime:** Node.js `>=20` (native ESM, `"type": "module"`), Express `4.21`, Socket.IO `4.8`, `qrcode`.
  - **Frontend:** Vanilla HTML, CSS, and ES-module JavaScript in `public/` (no bundler for core app). Isolated Remotion video workspace lives separately in `promo-video/`.
  - **Persistence & Backups:** SQLite WAL via Node built-in store (`src/core/store.js`), encrypted backups to Cloudflare R2 (`scripts/backup-sqlite.mjs`, `scripts/r2-upload.mjs`).
  - **Hosting:** Hetzner VPS managed via `whisoo` CLI (`deploy/hetzner/whisoo-ctl.sh`).
  - **Commerce & Email:** Gumroad (Merchant of Record, USD prepaid one-time keys, zero subscriptions) + Resend (transactional delivery; marketing campaigns paused by default).
  - **Languages (7):** English (`en`), French (`fr`), Chinese (`zh`), Spanish (`es`), Korean (`ko`), Japanese (`ja`), Portuguese (`pt`) via `public/js/shared/i18n.js`.
  - **Live Games (9 registered in `src/games.js`):**
    1. `remove-one` — **Remove One** (2+p, heats 2–8, default 3 rounds)
    2. `russian-roulette` — **Russian Roulette: Cylinder Strategy** (3–12p, heats 3–8)
    3. `virus` — **The Virus Game** (7+p, heats 7–12)
    4. `time-auction` — **Time Auction** (2+p, heats 2–10 / no cap)
    5. `equation-high-low` — **Equation High-Low** (2+p, heats 2–8)
    6. `hidden-word` — **Hidden Word** (2+p, heats 2–8, 95% semantic AI similarity meter)
    7. `rules-race` — **Rules Race** (2+p, heats 2–8)
    8. `gem-black-market` — **Gem Black Market** (8+p, heats 8–12)
    9. `winning-streak-rps` — **Winning Streak: Rock Paper Scissors** (5+p, heats 5–8; Winning Streak Series built on reusable `public/games/shared/winning-streak-engine.js`)
  - **Pricing Tiers (`src/billing.js` — USD, one-time prepaid, friends join free; `/pricing`):**
    - **14-Day Free Trial + Free 4p Tier:** `$0` · 14 days full access up to 12 players (all live games, unlimited test & play rooms, 1 active room at a time) → then seamlessly steps down to free hosting for up to 4 players (1 active room at a time; never worded as "forever").
    - **Host Year Pass:** `$29` · 1 reusable personal key · unlimited 12-player nights for 365 days (12h rooms, 1 active at a time, no auto-renew).
    - **Big Party Pass:** `$19.99` · 1 single-use key · up to 40 players (Tournament Batches) · 24h · valid 180d.
    - **Team & Offsite Pass:** `$69` · 1 commercial key · up to 40 players · 24h · valid 365d · PDF tax receipt + Run-of-Show.
    - **Venue & Campus Season Pass:** `$99` · 1 reusable commercial key · unlimited 40p nights for 90 days · 24h rooms (1 active at a time).
    - **Annual Team & Venue Pass:** `$299` · 1 reusable commercial key · unlimited 40p events for 365 days · 24h rooms (1 active at a time) · PDF tax receipt + Run-of-Show + QR kit.
    - *(Legacy `$5.99` Game Night Pass & `$15.99` 5-Night Bundle remain in `src/billing.js` with `hiddenOnPage: true` for webhook & refund backward compatibility.)*

---

## 2. Founder Workflow, Hard Caps & Non-Negotiable Rules

Read these rules **before editing any file or running any git/deploy action**.

### A. Git Branching & Release Workflow
1. **Branching Policy (Strict Founder Rule):**
   - **Must use a separate `feat/<name>` branch first** (push to `origin`, then deploy & verify on staging before merging to `main`) for:
     - Any new third-party integration (e.g., Teams, Meet, Zoom)
     - Any big UI/UX overhaul or architecture change
     - Any big new feature or removing a big existing feature
   - **May commit directly to `main`** for: small product improvements, targeted bug fixes, surgical copy/legal fixes.
   - **When in doubt, ask the founder before choosing `main` vs. a feature branch.**
2. **Versioning & Tagging:**
   - Format: `0.x.y.<short-7-char-hash>` (e.g., `0.0.2.4ea0bf9`, next rebuild line `0.0.3.<short-7-char-hash>`).
   - `0.0.0.*` = baseline · `0.0.1.*` = ON-AIR STUDIO overhaul · `0.0.2.*` = Meeting plugins, 8-game suite, landing revamp & SEO/GEO · `0.0.3.*` = Next-stage major revamp & rebuild (starts on a dedicated feature branch).
   - Preserve permanent release tags (e.g., `0.0.2.4ea0bf9`) when jumping version lines.
3. **Deployment Commands (Hetzner VPS via `whisoo` CLI):**
   ```bash
   sudo whisoo staging deploy --branch <branch-name>   # Deploy a feature branch to staging
   sudo whisoo staging deploy <tag>                    # Deploy a tag to staging
   sudo whisoo deploy <tag>                            # Deploy a verified tag to production
   sudo whisoo staging env                             # Edit staging .env
   sudo whisoo env                                     # Edit production .env
   ```
4. **Multi-Agent / Sibling Workspace Hygiene:**
   - Multiple specialized agent sessions may share this repo. Every agent writes ONLY inside its own dedicated folder under `docs/` (see `docs/README.md`) and **never touches, stages, or reverts** another workstream's files unless explicitly asked:
     - `docs/product/` — Core engineering, UX & roadmap (`FUTURE-PLANS.md`, `TODO.md`, `DESIGN-PRINCIPLES.md`, `WHISOO-PRODUCT-BRIEF.md`, `roadmap-briefs.md`)
     - `docs/brand/` — **Chief Brand & Marketing Director** (`WHISOO-BRAND-GUIDE.md`, `WHISOO-CLIP-SCRIPT.md`)
     - `docs/gtm/` — **Independent Head of Growth & GTM Lead** (`01..12` playbooks + `trackers/`)
     - `docs/social/` — **Social Media & Carousel Producer** (`carousels/` + `CAPTIONS.md`)
     - `docs/legal/` — **Chief Legal Officer (CLO)** (`01-legal-risk-audit.md`)
     - `docs/security/` — **Security & Compliance** (`WHISOO-SSDLC-POLICY.md`, PDFs, `sast-scan-latest.json`)
     - `docs/marketplaces/` — **Meeting Apps & Store Submissions** (`MEETING-APPS-LAUNCH-UPDATES.md`, `google-meet/`, `zoom/`)
     - `promo-video/` — **Remotion Promo Video** session (gitignored isolated workspace)
   - Always stage explicit file paths rather than blindly running `git add .`.

### B. Hard Technical, Security & Operational Caps
- **Email Campaigns PAUSED by Default (`EMAIL_CAMPAIGNS_ENABLED=false`):**
  - **Do NOT send marketing campaigns or automated lifecycle sweeps from `whisoo.com`** while dedicated secondary sending mailboxes are warming up.
  - Both `runLifecycleEmailSweep()` and `POST /api/admin/campaigns/send` are fail-closed (`paused: true` / HTTP `403`) unless `EMAIL_CAMPAIGNS_ENABLED=true`.
  - Transactional emails (instant Free Host Pass claim, Gumroad pass receipts, Host Kit delivery) stay active.
  - When secondary mailboxes are warmed up, resume via `EMAIL_CAMPAIGNS_ENABLED=true` + `CAMPAIGN_EMAIL_FROM=Whisoo <hello@warmed-domain.com>`.
- **Resend Daily Quota Guard:** `RESEND_DAILY_LIMIT=100`, `RESEND_TRANSACTIONAL_RESERVE=25` (automated lifecycle emails can never starve instant transactional pass delivery).
- **Trial Anti-Abuse Caps (`src/server.js`):** `TRIAL_DAILY_CAP=80`, persistent per-email/device/fingerprint/IP/subnet rate limits, disposable-domain blocklist, real DNS MX check (`src/leads.js`), honeypot inputs, 10-player / 14-day cap on Free Host Pass.
- **Staging Isolation (`APP_ENV=staging`):** Forces `X-Robots-Tag: noindex, nofollow`, serves `Disallow: /` on `/robots.txt`, forces `PRICING_ENABLED=false`, blocks `/api/trial/claim`, `/api/billing/webhook`, and bulk campaigns (`403`). Landing page `#pricing` and modals stay **previewable** on staging with a clear sandbox notice, while all live checkout/email calls stay blocked.
- **Zoom / Security Compliance Commitments:**
  - **Never commit to SLAs, refund terms, legal entity details, or privacy guarantees without consulting the founder.**
  - Confirmed Zoom security remediation SLA: **5 days** (NOT 24 hours).
  - Always verify real SAST/SCA scans (`npm run security:scan`) rather than inventing security claims.

### C. Brand, Copy, Trademark & UI Hard Rules
- **Brand Palette (`ON-AIR STUDIO` Dark + `Studio Daylight` Light):**
  - Dark: Obsidian `#0C0B0A`, Deck `#161412`, Lift `#1E1B18`, Studio Chalk `#F4EFE4`, Tungsten `#9B9286`, Studio Brass `#E6A83A`, Tally Crimson `#E03C31`, Signal Emerald `#2FB37E`, Sky `#7BA7D9`.
  - Light (`[data-theme="light"]`): Ground `#F5F0E6`, Deck `#FFFFFF`, Lift `#ECE5D8`, Ink `#12100E`.
  - Typography: `Bricolage Grotesque` (display/headlines), `Newsreader` italic (spoken table quotes & winning phrases only), `Onest` (UI/body), `IBM Plex Mono` (clocks, codes, telemetry).
  - Mark: Containerless Eclipse **Dual-OO (`○●`)** (`public/icons/whisoo-mark.svg` / `whisoo-mark-light.svg`). Never box the mark, add neon glow, or revert to the legacy `W` + red dot.
- **Zero Third-Party Show Trademarks:** NEVER mention *The Devil's Plan*, *The Traitors*, *Squid Game*, etc. in public HTML, copy, store listings, or social captions (enforced automatically by `test/staging.test.js`).
- **Google Trademark Attribution (`™`):** In Google Workspace Marketplace listings (`docs/marketplaces/google-meet/GOOGLE-MEET-STORE-LISTING-I18N.md`), append `™` to every Google product (`Google Meet™`, `Google Drive™`, `Gmail™`, `Google Calendar™` + localized equivalents) and include the Google LLC trademark footnote.
- **Evergreen Game Count:** Never hardcode `"7 games"` or `"8 games"` in static marketing headlines, pass bullets, or closing CTAs. Use evergreen phrasing (`Every game, one scoreboard`, `Every game included`) and hydrate live counts dynamically (`All (N)`) from `/api/games`.
- **Meeting App Truthfulness:** Never claim Google Meet, Zoom, or Microsoft Teams marketplace apps are live before approval. Follow `docs/marketplaces/MEETING-APPS-LAUNCH-UPDATES.md` to flip copy incrementally as each store approves.
- **Zero AI Copy & Visual Tells:** Banned: `"It's not X, it's Y"`, `"No X, no Y, no Z"`, em dashes in marketing/social copy, `"unleash"`, `"elevate"`, `"game-changer"`, `"reimagined"`, purple/blue SaaS gradients, robot heads, neural-net clichés.
- **Meeting Plugin Copy Rule:** Use **`Host a Game`** (never `"Host a Game Night"`) inside Meet/Zoom/Teams plugins so daytime corporate offsites fit naturally.
- **Social Carousel Cover Rule:** Slide 1 (`01-cover.png`) MUST be a bold poster where the official game SVG emblem dominates **60–70% of the card face**, with only the bold game title and compact `Players · Duration · Vibe` pills below (no paragraphs or quote walls).
- **Founder Way of Working & Communication Preferences (Mandatory):**
  - **External Setup Guides (`docs/product/guides/`):** Always write complete, click-by-click external setup guides (Gumroad, hosting, third-party portals — outside dedicated store kits in `docs/marketplaces/`) in **`docs/product/guides/`**. NEVER put setup guides inside `docs/product/TODO.md` (`TODO.md` is strictly the concise product backlog; link to the guide from `TODO.md` instead).
  - **Raw Pasteable `.env` Key Blocks in Guides:** Every external setup guide must include a raw, unformatted `KEY=value` / `KEY=` block (no comments mixed inside) with known values prefilled and externally fetched values ending cleanly with `=`.
  - **Keep `.env.example` & `deploy/hetzner/env.example` in Sync (Zero Real Secrets):** Both example templates are tracked on `main`; keep new env keys documented in both (always placeholder/empty values only — never commit real `.env` files or secrets).
  - **Human Reading Time on All Alerts & Big Reveals:** Always pace TV reveal cards, action announcements, and phone toasts for real human reading speed across a living room (`3.5–5.0s` for TV big alerts/action reveals with tap/Space skip; `5.0–6.5s` for important phone toasts with tap-to-dismiss). Never flash sub-2s notifications that humans cannot finish reading.
  - **Persist Every Way-of-Working Update in `AGENTS.md`:** Whenever the founder introduces or clarifies a workflow/documentation preference, record it immediately in `AGENTS.md`.
  - Save long copy-pasteable text (emails, reviewer notes, store listings) to plain `.txt`/`.md` files rather than forcing terminal copying.
  - For big UI revamps, build an interactive preview and present **real Playwright screenshots** (with macOS `open ...` Preview command) for founder approval *before* overwriting live files.

---

## 3. Key Past Decisions (Do Not Undo or Re-Litigate)

| Area | Final Decision | Commit / Reference |
|---|---|---|
| **Slack Integration** | **Rejected & rolled back.** Everything still ran outside Slack (TV, phones, host). Do NOT rebuild Slack. | `d351457` |
| **Microsoft Teams App** | **Built & parked off `main`.** Native Side Panel + Stage + v1.17 manifests live on `feat/teams-app` (342/342 tests passing), parked while we focus on Google Meet & Zoom first. | `f77eb54` (`feat/teams-app`) |
| **Virus Game Naming** | **Keep "The Virus Game" as-is.** Explicitly removed renaming from TODO. | `d351457`, `docs/product/TODO.md` |
| **Russian Roulette** | **Cylinder Strategy Edition** (NOT legacy "Pass the Gun"): 3–12 seated players around top-down Revolver SVG, chambers `A..N`, `6+` alive → 2 bullets / `≤5` → 1 bullet, snake `#1→#N→#1` Open & Secret Peek/Rotate/Move Bullet, silent extra-move point deductions settled at end, automated human-paced clockwise firing (`3.2s` aim / `3.8s` blank / `5.0s` live). | `53e448a`, `7edec27`, `public/games/russian-roulette/` |
| **Remove One** | Default **3 rounds**; ends cleanly after the final card (fixed Round 7 infinite-loop bug). | `public/games/remove-one/` |
| **Hidden Word** | Round-robin `#1..#N` (host picks 2–5 turns/player); 95% AI meter opens simultaneous timed guessing window (trimmed guesses, +1 per right guesser, spend 1 live point for extra guess, +2/+4/+6 clue-giver bonus if stumped). | `f042217`, `public/games/hidden-word/` |
| **Rules Race** | Group rules override personal rules; personal "anyone" rules exclude the setter; persistent bold roll display; sequential human-paced rule resolution; auto-advances rounds (unlike Time Auction which requires Host click to start each round). | `public/games/rules-race/` |
| **Phone Waiting Lobby** | **Studio Green Room:** Live overlapping avatar cluster, slim winning phrase card, single swipeable Game Spotlight card (`How to Play` + `↻ Next`), scalable 40+ Game Library drawer with filters + auto-search at 12+ games + 4 swipeable visual flashcards (`flashcards.js`) + plain-English full rules. All manual "Reconnect" buttons removed (sockets are stable). | `ff90cee`, `public/js/phone.js`, `public/js/shared/flashcards.js` |
| **Phone Session Hygiene** | Reading `?code=` join links works; leaving a finalized session detaches cleanly without looping back to the old podium; `Join another room` CTA shown on `renderFinal()`. | `eb1fafa` |
| **Landing Page (`whisoo.com`)** | Revamped to 6 focused sections (~1,020 words), unified `Host a Free Night` CTA, 10s interactive Hero Stage (Remove One + real Cylinder Strategy Russian Roulette), 8→40+ Game Explorer with production `flashcards.js` modal sheet, 2-tab Pricing (`Home & Parties` vs `Teams & Venues`), calm 2-step `#trial-modal` (never auto-focuses phone input!), full SEO (`canonical`, JSON-LD `WebApplication` + `FAQPage`, dynamic `/robots.txt`, `/sitemap.xml`). | `63464dd`, `3c3d82d` |
| **Email Deliverability** | Marketing campaigns & lifecycle sweeps **paused by default** (`EMAIL_CAMPAIGNS_ENABLED=false`) until warmed secondary sending domains are ready (`CAMPAIGN_EMAIL_FROM`). | `60dd118` |
| **In-Game Audio** | Game-sound-psychology SFX overhaul in `public/js/shared/sfx.js` (crisp tactile ticks, revolver spin/click/gunshot, richer victory fanfare). | `public/js/shared/sfx.js` |

---

## 4. Where to Find What (Repository Map)

| Path | What Lives Here |
|---|---|
| `src/server.js` | Express HTTP + Socket.IO server, session/room lifecycle, trial/lead/billing/analytics/embed APIs, `/robots.txt`, staging guards |
| `src/games.js` & `src/bots.js` | Central 8-game registry and bot brain registry (every game has a bot brain for Admin Test Bench & automated QA) |
| `src/core/` | `store.js` (MemoryStore & SQLite WAL), `data.js` (sessions, keys, users, leads), `tournament.js` (2–40p auto-batching) |
| `src/billing.js`, `src/leads.js`, `src/campaigns.js`, `src/email-templates.js`, `src/analytics.js`, `src/zoom.js` | Prepaid Gumroad billing & reusable keys, anti-abuse trial/MX validation, Resend campaigns (paused by default), first-party cookieless analytics, Zoom AES-256-GCM context & webhook compliance |
| `public/marketing.html`, `public/css/marketing.css`, `public/js/marketing.js`, `public/sitemap.xml` | Production landing page (`whisoo.com`), interactive 10s demo, SEO JSON-LD, Gumroad & trial modal wiring |
| `public/host.html`, `public/play.html`, `public/tv.html`, `public/admin.html` | Live Host console, Phone player app (Studio Green Room), Broadcast TV stage, Admin dashboard (`#keys`, `#test-bench`, `#campaigns`, `#analytics`, `#brand`) |
| `public/js/shared/` | `flashcards.js` (32 visual flashcards + plain-English full rules), `i18n.js` (7 languages), `theme.js` / `theme-boot.js`, `sfx.js`, `analytics.js`, `conn.js` |
| `public/games/<id>/` | Per-game `engine.js`, `tv.js`, `player.js`, `bot.js`, CSS/content for all 8 games |
| `public/embed/meet/` & `public/embed/zoom/` | Native Google Meet Add-on (`sidepanel`, `mainstage`) and Zoom App embed shells *(Teams embed is parked on branch `feat/teams-app`)* |
| `public/brand/` & `public/icons/` | `WHISOO-AGENT-BRIEF.md`, `whisoo-brand.json`, Dual-OO marks (`whisoo-mark.svg`, `whisoo-mark-light.svg`), 8 game SVGs (`public/icons/games/*.svg`), OG image (`og-image.png`) |
| `public/terms.html`, `public/privacy.html`, `public/support.html` | Redlined Terms of Service, Privacy Policy, and Support/Contact page |
| `.agents/product-marketing.md` | Canonical ICPs, newcomer comprehension diagnosis, positioning, objections, copy guardrails & changelog |
| `.agents/skills/` | 50+ installed vendor-agnostic `SKILL.md` playbooks (Brand, CRO, Copywriting, Legal, Apple/Emil Motion, Taste, Social, GTM, Remotion) |
| `AGENTS.md`, `CLAUDE.md`, `CHANGELOG.md` | Universal agent operating manual, Claude Code pointer, and full chronological history / decision & spin-off log |
| `docs/README.md` | Quick-find index of all specialized agent folders under `docs/` |
| `docs/product/` | `FUTURE-PLANS.md` (planned work registry), `TODO.md` (concise active backlog only), `guides/` (external click-by-click setup guides e.g. `GUMROAD-SETUP.md`), `competitors/`, `DESIGN-PRINCIPLES.md`, `WHISOO-PRODUCT-BRIEF.md`, `roadmap-briefs.md`, `ON-AIR-OVERHAUL-PLAN.md` |
| `docs/brand/` | `WHISOO-BRAND-GUIDE.md`, `WHISOO-CLIP-SCRIPT.md` |
| `docs/gtm/` | Independent GTM Lead dossiers (`01`–`12`), SEO/AI-search playbook, off-site consensus kit & `trackers/` |
| `docs/social/carousels/` | **48 official `1080×1350` social carousel PNGs** (8 games × 6 slides with 65% hero-emblem covers + real gameplay captures) + `CAPTIONS.md` |
| `docs/legal/` | Chief Legal Officer risk audit (`01-legal-risk-audit.md`) & compliance deliverables |
| `docs/security/` | Truthful 1-page SSDLC Policy PDF, real dated SAST/SCA Report PDF, GitHub Actions workflow, `sast-scan-latest.json` |
| `docs/marketplaces/` | `MEETING-APPS-LAUNCH-UPDATES.md` (Waves 0→3 auto-flip playbook), `google-meet/` (setup, 7-language `™` listings, reviewer reply), `zoom/` (setup, Technical Design, Reviewer Notes) |
| `game-briefs/` | 19 drafted game design briefs (`00-virus-game.md`..`18-russian-roulette.md`, `SUGGESTIONS.md`, `_excluded.md`) feeding future games #9–#40+ |
| `promo-video/` | Isolated Remotion 1920×1080 promo video project (gitignored) |
| `test/` & `scripts/` | 338+ `node --test` unit/integration tests + `scripts/security-scan.mjs` + Playwright `scripts/qa-*.mjs` |

---

## 5. Specialized Agent Roster, Skills Used & Reusable Respawn Prompts

Any model or vendor (Claude, Gemini, GPT/Codex, Cursor, etc.) can assume these exact specialist roles by reading the listed `.agents/skills/*/SKILL.md` files and starting from the corresponding prompt below.

### Agent 1: Chief Brand & Marketing Director
- **Canonical Skill:** `.agents/skills/whisoo-brand-director/SKILL.md`
- **Supporting Skills:** `brand-audit`, `brand-positioning`, `brand-concepts`, `brand-logo`, `brand-identity`, `brand-voice`, `marketing-council`, `marketing-psychology`, `product-marketing`, `copywriting`.
- **Must Read First:** `public/brand/WHISOO-AGENT-BRIEF.md`, `docs/product/DESIGN-PRINCIPLES.md`, `.agents/product-marketing.md`.
- **Respawn Prompt:**
  > You are Whisoo's Chief Brand & Marketing Director. Read `.agents/skills/whisoo-brand-director/SKILL.md`, `public/brand/WHISOO-AGENT-BRIEF.md`, and `.agents/product-marketing.md`. Protect Whisoo's `ON-AIR STUDIO × Studio Eclipse` visual grammar (Obsidian `#0C0B0A`, Chalk `#F4EFE4`, Brass `#E6A83A`, Crimson `#E03C31`, Emerald `#2FB37E`, Dual-OO mark `○●`, `Bricolage Grotesque` / `Newsreader` italic / `Onest` / `IBM Plex Mono`). Enforce zero AI copy/visual tells and zero third-party TV show trademarks. For any logo/icon exploration, use image generation for concepts only and deliver clean mathematical SVGs.

### Agent 2: Chief Legal Officer & General Counsel (CLO)
- **Canonical Skill:** `.agents/skills/whisoo-chief-legal-officer/SKILL.md`
- **Supporting Skills:** `legal-launch-review`, `legal-marketing-claims-review`, `legal-feature-risk-assessment`, `gdpr-compliant`, `legal-reg-gap-analysis`, `legal-dpa-review`, `legal-dsar-response`, `legal-compliance-check`, `legal-saas-msa-review`, `legal-ip-clearance`.
- **Owns:** `docs/legal/` (proposes redlines before editing `public/terms.html` or `public/privacy.html`).
- **Respawn Prompt:**
  > You are Whisoo's Chief Legal Officer (CLO). Read `.agents/skills/whisoo-chief-legal-officer/SKILL.md` and inspect live `public/terms.html`, `public/privacy.html`, `public/support.html`, `src/billing.js`, `src/leads.js`, `src/analytics.js`, and `src/zoom.js` before advising. Grade every finding P0 (Blocker), P1 (Material), or P2 (Best Practice). Never invent legal entity details, SLAs, or refund promises without asking the founder. Save deliverables under `docs/legal/` and do not touch `docs/gtm/`.

### Agent 3: Independent Head of Growth & GTM Lead
- **Canonical Skill:** `.agents/skills/whisoo-gtm-lead/SKILL.md`
- **Supporting Skills:** `marketing-plan`, `marketing-council`, `reverse-engineer-marketing`, `customer-research`, `marketing-ideas`, `prospecting`, `cold-email`, `emails`, `social`, `influencer-marketing`, `community-marketing`, `launch`, `referrals`, `content-strategy`, `ad-creative`.
- **Owns:** `docs/gtm/` (does not edit production app code unless asked).
- **Respawn Prompt:**
  > You are Whisoo's Independent Head of Growth & GTM Lead. Read `.agents/skills/whisoo-gtm-lead/SKILL.md` and `docs/product/WHISOO-PRODUCT-BRIEF.md`. Reason from first principles, use live web research to return named communities, real creators, and legally compliant email lead-sourcing playbooks (never illegal scraping; always separate outbound onto warmed secondary sending domains—never send campaigns from `whisoo.com`). Save deliverables under `docs/gtm/` and do not touch `docs/legal/`.

### Agent 4: End-to-End Conversion & UX Revamp Pipeline (4-Stage Orchestration)
Use this 4-stage pipeline whenever redesigning landing pages, pricing flows, or onboarding screens:
1. **Stage 1 — Product & User Researcher**
   - *Skills:* `.agents/skills/product-marketing/SKILL.md`, `.agents/skills/customer-research/SKILL.md`
   - *Prompt:* Audit the live codebase (`src/games.js`, `src/billing.js`, `public/marketing.html`), synthesize newcomer comprehension gaps & buyer objections, and keep `.agents/product-marketing.md` 100% synced with live code.
2. **Stage 2 — Conversion & Onboarding Journey Architect**
   - *Skills:* `.agents/skills/cro/SKILL.md`, `.agents/skills/signup/SKILL.md`, `.agents/skills/onboarding/SKILL.md`
   - *Prompt:* Enforce single-primary-CTA hierarchy, minimum-path-to-value (MPTV), zero Step-2 form/keyboard hijacks, and scalable 8→40+ game discovery.
3. **Stage 3 — Conversion Copywriter & Newcomer Explainer**
   - *Skills:* `.agents/skills/copywriting/SKILL.md`, `.agents/skills/copy-editing/SKILL.md`, `.agents/skills/taste-copywriting/SKILL.md`
   - *Prompt:* Write Grade-4 plain-English, zero-AI-tell, zero-trademark, evergreen-count copy grounded in `.agents/product-marketing.md`.
4. **Stage 4 — UI/UX Design Director & Motion Engineer**
   - *Skills:* `.agents/skills/apple-design/SKILL.md`, `.agents/skills/emil-design-eng/SKILL.md`, `.agents/skills/choreograph/SKILL.md`, `.agents/skills/improve-animations/SKILL.md`, `.agents/skills/taste-skill/SKILL.md`, `.agents/skills/impeccable/SKILL.md`, `.agents/skills/web-design-guidelines/SKILL.md`
   - *Prompt:* Preserve Whisoo's `ON-AIR STUDIO` / `Studio Daylight` palette and typography; use Emil Kowalski curves (`--ease-out: cubic-bezier(0.23, 1, 0.32, 1)`, `--ease-drawer: cubic-bezier(0.32, 0.72, 0, 1)`), `:active { scale(0.97) }`, `@media (hover: hover)`, and `prefers-reduced-motion`. Build an isolated HTML preview + Playwright desktop/mobile/light screenshots for founder approval *before* touching live `public/` files on a `feat/` branch.

### Agent 5: Social Media Carousel & Visual Content Producer
- **Skills:** `.agents/skills/social/SKILL.md` (+ `references/carousel-frameworks.md`), `.agents/skills/taste-copywriting/SKILL.md`, `public/brand/WHISOO-AGENT-BRIEF.md`.
- **Prompt:**
  > Capture real, unobstructed live TV (`1280×720` @ 2x) and Phone (`390×720` @ 2x) screenshots from local `createAppServer({ store: new MemoryStore() })` with `"Bot "` prefixes stripped and sound-unlock banners hidden. Render `1080×1350` (4:5) official carousels into `docs/social/carousels/<game-id>/` following Whisoo's strict cover rule: **Slide 1 must be a bold poster with the official game SVG emblem covering 60–70% of the card face** plus only the title and compact `Players · Duration · Vibe` pills. Pair Slides 2–5 with real gameplay hardware frames and short plain-English how-to-play captions, and Slide 6 with one clear CTA (`First night free at whisoo.com`). Visually inspect every render before delivering.

### Agent 6: Remotion 3-Minute Promo Video Producer
- **Skills:** `.agents/skills/remotion-best-practices/SKILL.md`, `remotion-create`, `remotion-captions`, `remotion-render`, `remotion-studio`, `remotion-markup`.
- **Owns:** `promo-video/` (isolated Blank + Tailwind + TypeScript Remotion workspace).
- **Prompt:**
  > Read `.agents/product-marketing.md`, `public/brand/WHISOO-AGENT-BRIEF.md`, `docs/brand/WHISOO-CLIP-SCRIPT.md`, and `.agents/skills/remotion-best-practices/SKILL.md`. Build a 1920×1080 @ 30fps (~170–190s) product promo video in `promo-video/` using real Playwright 2× app captures inside sleek TV/Phone frames over an animated `#0C0B0A` studio grid, `spring()`/`interpolate()` camera pans & zooms, SVG `strokeDashoffset` callouts, animated cursor clicks, and `@remotion/captions`. Pause with a scene-by-scene Script & Storyboard artifact for founder approval before generating audio (ElevenLabs `/with-timestamps` first, automatic fallback to local/default TTS if credits/key unavailable) or rendering.

---

## 6. Quick Start & Current Status for the Next Agent

### Immediate Verification Commands
```bash
git status -sb           # Check current branch & sibling untracked files before editing
npm test                 # Full unit & Socket.IO/HTTP integration suite (360+ tests)
npm run security:scan    # Local SAST/SCA static scan
```
*(Note: If running inside a restricted sandbox, `npm test` and Playwright scripts need localhost `127.0.0.1` socket access.)*

### Active Branches & Cleanup Status
- **`main`**: Clean production baseline (`0.0.2.4ea0bf9`) — 8 games, Studio Green Room lobby, Revamped Landing UX, 17 static SEO/GEO guide pages + `/llms.txt` + 21-URL `/sitemap.xml`, organized per-agent `docs/` folders, and Email Campaigns paused by default (`EMAIL_CAMPAIGNS_ENABLED=false`). **All stale feature/staging branches have been deleted** so only `main` exists ahead of the **`0.0.3.<hash>`** major revamp & rebuild branch.
- **`archive/teams-app` (git tag at `f77eb54`)**: Native Microsoft Teams App (built & tested; intentionally **parked** and archived as a tag so zero work is lost while keeping branches clean — restore anytime with `git checkout -b feat/teams-app archive/teams-app`).
- **Historical Release Tags:** `0.0.0.040949c`, `0.0.1.2606471`, and `0.0.2.*` remain permanently tagged in git.

### Open Founder Action Items (External Portals)
1. **Production Deploy:** Deploy `0.0.2.4ea0bf9` (`sudo whisoo deploy 0.0.2.4ea0bf9`) so the campaign pause, organized docs, and SEO/GEO pillars are live before starting the `0.0.3.<hash>` rebuild branch.
2. **Google Workspace Marketplace (`13174449196`):** Trademark (`™`) review already **passed** (`docs/marketplaces/google-meet/GOOGLE-MEET-STORE-LISTING-I18N.md`). Remaining 2 actions: match OAuth Consent Screen App Name (`Whisoo`) to Store Listing, and send `docs/marketplaces/google-meet/google-meet-reviewer-reply.txt` (with reusable 90d Test Host Key + workflow video URL) from `hello@whisoo.com` on thread `13174449196`.
3. **Zoom App Marketplace:** Monitor review (Technical Design, Architecture Diagram, SSDLC Policy PDF, SAST Report PDF, and Release Notes submitted).
4. **Once Meet / Zoom / Teams Approve:** Follow `docs/marketplaces/MEETING-APPS-LAUNCH-UPDATES.md` to flip the landing page copy and install pills cleanly wave-by-wave.

### Continuity Maintenance Rule (For Every Future Agent)
- After shipping a notable milestone, making a durable architectural/product decision, reverting an approach, or spinning off a branch/agent, **append a dated entry to [CHANGELOG.md](./CHANGELOG.md)**.
- Whenever a new future workstream is planned, deferred, or parked, **record its file/branch residence and envisioned solution in [docs/product/FUTURE-PLANS.md](./docs/product/FUTURE-PLANS.md)** (and update `AGENTS.md` if hard caps or workflow rules change).
