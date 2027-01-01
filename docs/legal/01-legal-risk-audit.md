# Whisoo Legal & Compliance Risk Audit

**Prepared by:** Chief Legal Officer (CLO) — Whisoo  
**Date:** December 29, 2026  
**Scope:** Byte-for-byte review of live legal pages (`public/terms.html`, `public/privacy.html`, `public/support.html`), public marketing & store listings (`public/marketing.html`, `docs/GOOGLE-MEET-STORE-LISTING-I18N.md`, `docs/GOOGLE-MEET-SETUP.md`, `docs/ZOOM-APP-SETUP.md`, `docs/WHISOO-PRODUCT-BRIEF.md`), and production data-handling code (`src/billing.js`, `src/leads.js`, `src/analytics.js`, `src/zoom.js`, `src/server.js`, `src/campaigns.js`, `src/email-templates.js`, `src/similarity.js`, `src/core/data.js`, `public/js/shared/analytics.js`, `public/js/shared/conn.js`, `public/js/phone.js`, `public/embed/`, `deploy/hetzner/backup.sh`, `scripts/r2-upload.mjs`).

> **Scope & Counsel Boundary:** This audit is an internal CLO risk assessment and first-pass triage grounded directly in Whisoo's codebase and public pages. It is **not** a formal legal opinion or trademark clearance opinion. Specific jurisdictional decisions — entity incorporation, local VAT/tax filings, EU/UK representative appointments, formal trademark clearance/registration, and negotiated enterprise agreements — should be confirmed with a licensed attorney in Whisoo's operating jurisdiction before final commitment. Platform policies cited below carry `[platform policy — verify against live docs]` and should be spot-checked against current Google/Zoom reviewer portals at submission time.

---

## Executive Summary & Risk Scorecard

Whisoo's core architecture is unusually privacy-friendly (no player accounts, no passwords, no Google Drive/Gmail/Calendar OAuth scopes, zero stored Zoom user PII). However, **rapid product, monetization, growth, and marketplace shipping has outpaced Whisoo's legal pages and consent plumbing**, leaving **11 P0 blockers** that create immediate risk of:
1. **Google Workspace Marketplace & Zoom App Marketplace rejection** (undisclosed Meet/Zoom data flows in `privacy.html`, missing Zoom Data Compliance API call on `app_deauthorized`, fail-open Zoom webhook signature check, `"Hidden terrorists"` in the English Meet listing, and missing Zoom instructions on `support.html`);
2. **EU/UK GDPR, ePrivacy & US CAN-SPAM exposure** (hardcoded/default-on `marketingOptIn: true` across 4 capture flows, unconsented commercial upsells in automated lifecycle emails, broken RFC 8058 1-click `POST` unsubscribe endpoint, missing CAN-SPAM physical postal address, undisclosed 30-day `localStorage` marketing attribution, undisclosed sub-processors including Hetzner/Cloudflare/Resend/Datamuse/Google Fonts);
3. **Trademark infringement / C&D exposure** (`"More Devil's Plan & Devil's Plan–style games"` headline on `marketing.html` and `"Adapted from The Devil's Plan Season X Day Y"` comments in publicly served client JS files); and
4. **Unprotected commercial contracts** (`terms.html` omits the 5-tier catalog, 90-day reusable Venue key terms, limitation of liability, age limits, governing law, legal entity identity, and third-party platform disclaimers).

| Severity | Meaning | Count |
| :--- | :--- | :---: |
| **P0** | Blocker — Immediate legal, consumer-law, IP, or Google/Zoom Marketplace rejection risk | **11** |
| **P1** | Material Gap — Fix before scaling paid traffic, B2B/campus deals, or EU/UK volume | **9** |
| **P2** | Best Practice — Operational hardening & housekeeping | **5** |

---

## 1. Terms of Service, Commerce & Refunds (`public/terms.html`)

### P0 Findings

#### P0-1. Missing Legal Entity Identity, Jurisdiction, Physical Address & Governing Law
- **Where:** `public/terms.html` (entire document), `public/privacy.html`, `src/email-templates.js:68`.
- **Issue:** No legal operator name (company or sole proprietor), registration country/state, business/service address, or governing law / dispute resolution clause appears anywhere. Under the EU E-Commerce Directive (Art. 5) `[settled]`, UK E-Commerce Regulations `[settled]`, GDPR Art. 13(1)(a) `[settled]`, and US CAN-SPAM (15 U.S.C. § 7704(a)(5)(A)(iii)) `[settled]`, identifying the legal operator and a valid postal address is mandatory.
- **Remediation:** Obtain founder entity details (see Section 6) and insert an explicit Operator Identity, Notice Address, and Governing Law & Venue clause (preserving non-waivable local consumer rights for EU/UK consumers).

#### P0-2. Live `terms.html` Contradicts the Actual 5-Tier Catalog & Omits the 90-Day Reusable Venue Key
- **Where:** `public/terms.html:95-96` vs. `src/billing.js:7-105` & `public/marketing.html:815-1035`.
- **Issue:** `terms.html` still references the retired *"Party & Team Pass"* and claims every pass is a *"single-use host key"* with 6-month or 12-month validity. In production code (`src/billing.js`), Whisoo sells **5 paid tiers + Free Host Pass**:
  - **Free Host Pass (`trial`):** 1 single-use key, up to 10 players, 12h room, 14-day validity.
  - **Game Night Pass (`$5.99`):** 1 single-use key, up to 12 players, 12h room, 180-day validity.
  - **5-Night Bundle (`$15.99`):** 5 shareable single-use keys, up to 12 players each, 12h room, 365-day validity.
  - **Big Party Pass (`$19.99`):** 1 single-use key, up to 40 players, 24h room, 180-day validity (personal/campus/club).
  - **Team & Offsite Pass (`$69`):** 1 single-use commercial key, up to 40 players, 24h room, 365-day validity.
  - **Venue & Campus Season Pass (`$99`):** **1 reusable commercial key**, unlimited 40-player / 24h rooms for **90 days**.
- **Commercial Exposure:** There are currently **no license boundaries** on the `$99` reusable Venue key — nothing prohibits a buyer from posting the key publicly, reselling rooms, or running dozens of simultaneous events across unrelated organizations.
- **Remediation:** Update Section 1 of `terms.html` to reflect all live tiers accurately, separate Personal/Non-Commercial vs. Commercial licenses, prohibit public redistribution/resale of keys, and add a fair-use / single-organization scope clause (plus right to revoke abused keys) for the 90-day reusable Venue key.

#### P0-3. Missing Limitation of Liability, Minimum Age, UGC Indemnity & Platform Disclaimers
- **Where:** `public/terms.html:102-110`.
- **Issue:**
  - **No Limitation of Liability:** Zero cap on damages (e.g., fees paid in the prior 12 months or $100) and no exclusion of indirect/consequential damages (with mandatory EU/UK carve-outs for fraud, willful misconduct, gross negligence, or death/personal injury).
  - **No Minimum Age Requirement:** No 13+ (US COPPA) / 16+ (EU GDPR Art. 8, or applicable local digital consent age) restriction or parental-consent requirement. Because Whisoo is marketed to dorms/campuses and includes *Russian Roulette* and hidden-role elimination themes, an explicit age & parental-supervision clause is essential.
  - **Incomplete UGC & Host Conduct Terms:** Only mentions player names and Winning Phrases on TV. Omits custom rules in *Rules Race*, custom clues in *Hidden Word*, live video-call conduct on Google Meet / Zoom, prohibition of unlawful/harassing/infringing UGC, and Whisoo's right to suspend abusive sessions.
  - **No Third-Party Platform Disclaimers:** No disclaimer that Whisoo is independent of and not endorsed by Gumroad, Google LLC (Google Meet), Zoom Video Communications, Inc., or any television show/production studio.
- **Remediation:** Add concise, plain-English clauses for Age & Eligibility, User Content & Host Conduct, Limitation of Liability & Warranty Disclaimer, Intellectual Property, and Third-Party Platforms & Non-Affiliation.

### P1 Findings

#### P1-1. EU/UK 14-Day Digital Content Withdrawal Right & Partial-Use Refund Rules
- **Where:** `public/terms.html:99-100`.
- **Issue:** Under EU Consumer Rights Directive (2011/83/EU Art. 16(m)) `[settled]` and UK Consumer Contracts Regulations `[settled]`, digital content carries a 14-day statutory right of withdrawal unless the buyer expressly consents to immediate delivery/performance and acknowledges losing the withdrawal right upon redemption. Whisoo's 14-day unused-key refund promise is consumer-friendly, but `terms.html` does not specify:
  - That redeeming/opening a room with a key starts immediate digital performance (waiving no-fault withdrawal for that consumed key, while keeping Whisoo's technical-interruption guarantee);
  - How refunds work on a **partially used 5-Night Bundle** (e.g., pro-rata or unused-keys-only within 14 days) or a **90-day Venue Season Pass** once the first session is launched;
  - That Gumroad, as Merchant of Record, executes all refunds and associated VAT/sales tax reversals.
- **Remediation:** Clarify exact refund eligibility across single-use keys, multi-key bundles, and the 90-day reusable Venue pass, and state that Gumroad processes refunds as MoR.

#### P1-2. Pricing, VAT & Roadmap Claim Hygiene on Marketing Pages
- **Where:** `public/marketing.html:664, 668-675, 709-714, 1070`, `docs/WHISOO-PRODUCT-BRIEF.md:39-44`.
- **Issue:**
  - **EU/UK VAT display:** Under the EU Price Indication Directive (98/6/EC) `[verify]` and UK consumer guidance, B2C prices should generally include VAT or clearly signal tax-exclusive checkout right beside the price. Currently `"Prices in USD, excl. VAT (applied at checkout)"` appears only in the bottom pricing footer (`marketing.html:1070`), not adjacent to the consumer price figures.
  - **Forward-looking library promise:** `marketing.html:664` states *"Every new title drops straight into your pass at no extra cost."* Qualify to *"New games added to the standard library during your pass window are included at no extra cost"* so it does not create a perpetual warranty of future releases.
  - **Stale "Coming soon" Remote Play copy:** Once Google Meet and Zoom add-ons publish, `marketing.html:668-675` & `709-714` will contradict live availability.
  - **Internal brief drift:** `docs/WHISOO-PRODUCT-BRIEF.md:41-44` still lists `$12.99 Party & Team Pass` and `7 days / 8 players` free trial (out of sync with live `src/billing.js` and `src/leads.js`).

---

## 2. Privacy Policy, GDPR / UK GDPR / CCPA-CPRA / ePrivacy & Email Compliance (`public/privacy.html`)

### P0 Findings

#### P0-4. Severe Privacy Policy Drift: Undisclosed Sub-Processors, First-Party Analytics, Fingerprinting & Data Flows
- **Where:** `public/privacy.html` vs. `src/analytics.js`, `src/leads.js`, `src/server.js`, `src/similarity.js`, `public/js/shared/analytics.js`, `deploy/hetzner/backup.sh`.
- **Issue:** Live `privacy.html` omits major active data processing and third-party recipients — violating GDPR Art. 13/14 transparency `[settled]` and CCPA/CPRA notice-at-collection `[settled]`:

| Category | Actual Code Reality | Disclosed in `privacy.html`? |
| :--- | :--- | :--- |
| **Hosting / DB** | Hetzner VPS + SQLite (`deploy/hetzner/`) | **No** |
| **CDN / WAF / Backups** | Cloudflare proxy (`CF-Connecting-IP`) + **Cloudflare R2** hourly `.db.gz` backups (`scripts/r2-upload.mjs`, server-side encrypted by R2, *not* client-side encrypted) | **No** |
| **Email & CRM** | **Resend** (`api.resend.com`) for transactional mail, lifecycle sequences, marketing broadcasts, Resend Audience contact sync, and `/support/contact` forwarding (`src/campaigns.js`, `src/server.js:2935`) | **No** |
| **Hidden Word AI / Fallback** | OpenAI embeddings API (or Vercel AI Gateway if configured) **AND** keyless **Datamuse API** (`api.datamuse.com`, `src/similarity.js:61`) | Partial (only "such as OpenAI"; Datamuse & Vercel omitted) |
| **Web Fonts** | **Google Fonts** (`fonts.googleapis.com` / `fonts.gstatic.com`) loaded live on every HTML page — transfers visitor IP to Google US without consent (flagged under German LG München I 2022 `[verify]`) | **No** |
| **First-Party Analytics** | `analytics_events` SQLite table: daily-salted SHA-256 `visitor_id` (IP+UA), `session_id`, page views, clicks, scroll, UTMs, 90-day retention (`src/analytics.js`) | **No** |
| **Device Fingerprinting & Persistent IP/Subnet Limits** | `collectDeviceHints()` (`tz`, `lang`, `plat`, `scr`, `cores`) + UA + Accept-Language → HMAC-SHA256 stored in SQLite (`trial:fp:<subnet>:<hash>` 14d), exact IP (`trial:ip:<ip>` 7d), subnet (`trial:net:<subnet>` 7d) (`src/leads.js:230`, `src/server.js:3871, 4189`) | Misleading (only mentions 10-min in-memory IP rate limit + vague "hashed limits") |
| **Support & Lead Forms** | `/support/contact` (name, email, message + **raw IP in email body** `src/server.js:2934`), `/leads/team` (name, work/.edu email, org, size, event date), `/leads/enrich` (segment, heard-from, creator/friend detail), `/leads/later-host`, `/leads/waitlist`, `/play` podium guest referral link (`referredBySessionId` / `referredByEmail`), optional Slack/Discord founder webhook (`FOUNDER_ALERT_WEBHOOK_URL`) | **No** |
| **Optional 3P Analytics** | `public/js/shared/analytics.js:244-308` auto-injects GA4 / PostHog / Cloudflare / Plausible / Umami whenever env vars are set — **with zero consent gate** | **No** (if GA4/PostHog ever enabled without a CMP, immediate ePrivacy violation) |

#### P0-5. Undisclosed Client Storage & Non-Essential 30-Day `localStorage` Attribution (ePrivacy Art. 5(3))
- **Where:** `public/js/shared/analytics.js:11-126`, `public/js/shared/conn.js:46-59`, `public/js/marketing.js:912-976`, `public/js/shared/theme.js`, `public/js/shared/i18n.js`, `public/js/phone-sound.js`.
- **Issue:** Under the EU ePrivacy Directive Art. 5(3) `[settled]` and UK PECR `[settled]`, storing or reading *any* non-strictly-necessary information on a user's device — whether via cookies **or** `localStorage`/`sessionStorage` — requires prior opt-in consent.
- **Complete Live Storage Audit:**
  - *Strictly Necessary / Functional (exempt from consent banner, MUST be disclosed):*
    - Cookies (HttpOnly): `dp_user` (365d player seat/points), `dp_host` (7d host auth), `dp_trial` (30d anti-abuse), `dp_did` (365d anti-abuse), `dp_admin` (2d internal admin only).
    - `localStorage`: `whisoo_did_v1` (anti-abuse), `dp_tv_code` & `dp_tv_token` (TV pairing), `whisoo_theme` (light/dark preference), `whisoo_lang` (language preference), `fg_sound_muted` (audio mute preference).
    - `sessionStorage`: `whisoo_host_token` & `whisoo_player_token` (iframe Bearer auth fallback for Google Meet & Zoom).
  - *Non-Essential Marketing / Analytics Storage (**ePrivacy Consent Risk!**):*
    - `whisoo_attr_first` (`localStorage`, **30-day persistent first-touch UTM/referrer attribution** in `public/js/shared/analytics.js:12, 76`) — this is cross-session marketing attribution persisted on the user's device without consent and decorated onto outbound Gumroad checkout URLs (`whisoo_src`, `whisoo_camp`, `whisoo_ref`).
    - `whisoo_sid`, `whisoo_attr_last` (`sessionStorage`, `analytics.js`) and `whisoo_utm_v1`, `whisoo_visit_sent_v1` (`sessionStorage`, `marketing.js`).
- **Remediation:**
  1. Disclose every strictly necessary key accurately in `privacy.html`.
  2. **Cleanest zero-banner fix:** Keep analytics strictly cookie-less and server-side/ephemeral — either eliminate 30-day `localStorage` persistence (`whisoo_attr_first`) in favor of same-session `sessionStorage` or URL pass-through, **or** gate `whisoo_attr_first` (and any future GA4/PostHog) behind an EU/UK consent banner.
  3. **Self-host fonts** (`Bricolage Grotesque`, `IBM Plex Mono`, `Newsreader`, `Onest`) from `whisoo.com` instead of `fonts.googleapis.com` to eliminate third-party IP leakage to Google on every page load.

#### P0-6. Silent / Hardcoded Marketing Opt-Ins & Unconsented Lifecycle Commercial Upsells (GDPR Art. 7 / ePrivacy / PECR)
- **Where:** `public/js/phone.js:875`, `src/server.js:3589, 4412, 4552, 4652, 462-610`, `src/campaigns.js:211-220`, `src/email-templates.js:289-495`, `public/privacy.html:115`.
- **Issue:**
  1. **Silent / Forced `marketingOptIn: true` (4 violations):**
     - **Victory Podium Guest Claim (`public/js/phone.js:875`):** Hardcodes `marketingOptIn: true` with no opt-in checkbox.
     - **Team / Campus / Venue Kit (`src/server.js:4412`):** Defaults `marketingOptIn: req.body?.marketingOptIn !== false` (`true`) with no checkbox in `public/marketing.html:1244-1294`.
     - **Later-Host Cheat Sheet (`src/server.js:4552`) & Remote Beta Waitlist (`src/server.js:4652`):** Both hardcode `marketingOptIn: true` and immediately add the user to Resend Audience (`syncResendContact`) with no explicit marketing opt-in checkbox or notice.
     - **Paid Buyers (`src/server.js:3589` & `src/campaigns.js:211-220`):** Automatically adds all buyers to Resend Audience (`unsubscribed: false`) and allows sending marketing campaigns (`segment: 'buyers'`) without an opt-out mechanism presented at Gumroad checkout (required for EU/UK "soft opt-in" under ePrivacy Art. 13(2) / UK PECR Reg. 22(3) `[settled]`).
  2. **False Privacy Policy Statement on Email Count + Unconsented Commercial Pitches:**
     - `public/privacy.html:115` promises *"up to two follow-up emails (a 24-hour expiry reminder if unused, and a next-day feedback check-in)"* and *"marketing messages are sent only if you explicitly opt in."*
     - Live `src/server.js:462-610` actually sends **up to 4 automated follow-ups** regardless of `marketingOptIn`: Day-1 Lineup (contains paid pass pricing upsells), Day-4 Rescue, T-24h Expiry Reminder, and Next-Day Post-Night Follow-Up (contains bold `$15.99` / `$69` / `$99` commercial offer box and CTA). Sending promotional upsells to EU/UK free-trial leads who explicitly left `marketingOptIn` unchecked violates strict opt-in direct marketing law (e.g., Germany UWG § 7, UK PECR Reg. 22 `[settled]`).
- **Remediation:**
  - Remove hardcoded `marketingOptIn: true` in `phone.js`, `/leads/team`, `/leads/later-host`, and `/leads/waitlist` — add explicit unchecked opt-in checkboxes (or clear single-purpose waitlist notice for Remote Beta only, separated from general marketing broadcasts).
  - Restrict commercial upgrade boxes/CTAs in Day-1 and Post-Night emails to `marketingOptIn === true` (keeping non-opted-in trial emails strictly transactional: pass delivery, 24h expiry notice, pure service feedback).
  - Update `privacy.html` to accurately match the exact transactional vs. opted-in email flows.

#### P0-7. Broken RFC 8058 One-Click Unsubscribe (`POST` Returns 404) & Missing CAN-SPAM Physical Address
- **Where:** `src/email-templates.js:17-20, 68` vs. `src/server.js:4755`.
- **Issue:**
  1. **Broken 1-Click Unsubscribe:** Every lifecycle/marketing email includes `List-Unsubscribe-Post: List-Unsubscribe=One-Click` (`src/email-templates.js:18`), which per RFC 8058 instructs Gmail, Yahoo, and Apple Mail to send an **HTTP `POST`** request to `/api/leads/unsubscribe?token=...`. However, `src/server.js:4755` only defines `api.get('/leads/unsubscribe', ...)`, so all mail-client 1-click unsubscribes fail with **404 Not Found** — violating Gmail/Yahoo bulk-sender mandates `[platform policy — verify against live docs]` and risking CAN-SPAM / GDPR opt-out failure!
  2. **Missing Physical Postal Address:** Email footers (`src/email-templates.js:68`) contain no street/PO-box postal address, violating US CAN-SPAM Act (15 U.S.C. § 7704(a)(5)(A)(iii)) `[settled]` for every commercial email sent to US recipients.
- **Remediation:** Add an `api.post('/leads/unsubscribe', ...)` handler (accepting query `token` and returning `200 OK`), and add Whisoo's legal entity name and valid physical/registered mailing address to the `emailShell()` footer.

### P1 Findings

#### P1-3. Missing GDPR Legal Bases, Data Subject Rights, CCPA/CPRA Notice & International Transfer Disclosures
- **Where:** `public/privacy.html`.
- **Issue:** Missing GDPR Art. 13/14 mandatory disclosures: lawful basis table (Contract, Legitimate Interest, Consent, Legal Obligation), full EEA/UK rights list (access, rectification, erasure, restriction, portability, objection, withdraw consent, complaint to a supervisory authority), international transfer safeguards (EEA/UK → US transfers to Resend, OpenAI, Gumroad, Cloudflare via SCCs / EU-US DPF), and CCPA/CPRA notice ("Whisoo does not sell or share personal information for cross-context behavioral advertising").

#### P1-4. Missing Explicit Retention Schedule & Automated Purge / DSAR Workflow
- **Where:** `public/privacy.html:120`, `src/core/data.js`, `deploy/hetzner/backup.sh`.
- **Issue:** Only `analytics_events` (90 days) and local SQLite backups (14 days, min 48 snapshots) auto-prune. `dp:user:*`, `dp:lead:*`, closed `dp:session:*`, and `dp:order:*` currently persist indefinitely in SQLite (and in Cloudflare R2 backups, which have no automated retention lifecycle configured in `scripts/r2-upload.mjs`).
- **Remediation:** Define explicit retention ceilings in `privacy.html` and enforce via scheduled cleanup: e.g., closed sessions & Winning Phrases purged within 7–30 days; inactive guest player records purged after 12 months; unsubscribed/expired non-buyer leads purged/anonymized after 12–24 months; purchase/order records retained 7–10 years as required by tax/accounting law; R2 bucket lifecycle rule set to 14–30 days so DSAR erasures roll off backups predictably. Also stop logging/emailing raw visitor IPs in `/support/contact` (`src/server.js:2934`).

---

## 3. Google Workspace Marketplace & Zoom App Marketplace Compliance (Active Submissions!)

> **Urgency:** Both add-ons are being submitted right now (`docs/GOOGLE-MEET-SETUP.md`, `docs/ZOOM-APP-SETUP.md`, `docs/GOOGLE-MEET-STORE-LISTING-I18N.md`). Every P0 item below is a direct app-review rejection trigger.

### P0 Findings

#### P0-8. Privacy Policy Lacks Mandatory Google Meet & Zoom Add-On Disclosures
- **Where:** `public/privacy.html` vs. `src/server.js:2975-3115, 5447-5479`, `public/embed/meet/sidepanel.js`, `public/embed/zoom/app.js`.
- **Issue:** Both Google Workspace Marketplace and Zoom App Marketplace reviewers verify that the published Privacy Policy (`https://whisoo.com/privacy`) specifically describes how the add-on processes platform data `[platform policy — verify against live docs]`. Currently `privacy.html` does **not even mention Google Meet or Zoom**.
- **Exact Byte-for-Byte Truth to Disclose in `privacy.html`:**
  - **Google Meet Add-on:** Requests zero Google OAuth scopes and zero access to Google Drive, Gmail, Calendar, or Google user profiles. Uses the Google Meet Add-ons SDK (`startActivity`, `getActivityStartingState`) solely to sync the Whisoo 4-letter room code, session name, and TV pairing token (`additionalData`) between participants in the active call. Complies with Google API Services User Data Policy (including Limited Use requirements, should any Google API data ever be processed).
  - **Zoom App:** Decrypts Zoom's `x-zoom-app-context` header transiently in server memory (extracting only meeting ID `mid`, type `typ`, timestamp `ts` to route the room; never stored to disk). Reads `zoomSdk.getUserContext().screenName` client-side only to pre-fill the participant's display name field (editable by the user). Stores only a one-way **SHA-256 hash** of the `meetingUUID` (`zoom:meeting:<hash>`) mapped to the Whisoo room code for **6 hours** (auto-deleted on session close or expiry) to enable 1-click guest auto-join. During Zoom Marketplace OAuth install (`/api/embed/zoom/oauth`), Whisoo exchanges the authorization code as required by Zoom and **immediately discards the OAuth token** — storing zero Zoom user PII, tokens, recordings, chat, or meeting content. Handles `app_deauthorized` webhooks with zero retained Zoom user data.

#### P0-9. Zoom Webhook Security Gaps & Missing Zoom Data Compliance API Callback (`app_deauthorized`)
- **Where:** `src/server.js:3082-3115`, `src/zoom.js:97-110`.
- **Issue:** Three concrete Zoom Marketplace technical review risks:
  1. **Missing Zoom Data Compliance API callback:** When a user uninstalls a Zoom App, Zoom sends `app_deauthorized` (`payload.user_data_retention: false`). Zoom's Marketplace review checklist `[platform policy — verify against live docs]` requires apps to confirm compliance by calling `POST https://api.zoom.us/oauth/data/compliance` (authenticated with Basic `clientId:clientSecret` and echoing `client_id`, `user_id`, `account_id`, `deauthorization_event_received`, `compliance_completed: true`). Right now `src/server.js:3107-3109` only logs the event and returns `200 OK` without calling Zoom's Data Compliance endpoint — a frequent Zoom review blocker!
  2. **Fail-Open Webhook Signature Verification (`src/server.js:3098`):** `if (secret) { ... }` silently skips signature verification if `ZOOM_WEBHOOK_SECRET_TOKEN` is unset. Must fail closed (`503`) if `secret` is missing.
  3. **No Timestamp Replay Protection (`src/zoom.js:97-110`):** `verifyZoomWebhookSignature` verifies the HMAC over `v0:<ts>:<body>` but never checks that `x-zm-request-timestamp` is within a fresh replay window (e.g., ±5 minutes). Zoom's OWASP security review explicitly checks replay resistance.

#### P0-10. Sensitive Terminology ("Hidden terrorists" / "Russian Roulette") in Marketplace Listings & In-Game Copy
- **Where:** `docs/GOOGLE-MEET-STORE-LISTING-I18N.md:36, 42`, `public/index.html`, `public/js/host.js:29`, `public/404.html:235`, `public/marketing.html:152`.
- **Issue:**
  - The **English** Google Meet store listing (`GOOGLE-MEET-STORE-LISTING-I18N.md:36`) describes *The Virus Game* as *"Hidden **terrorists** spread an infection around the table"*, whereas the French, Spanish, and Portuguese translations in the very same file already use **"saboteurs" / "sabotadores"**!
  - Both Google Workspace Marketplace (used by schools/universities/enterprises) and Zoom App Marketplace enforce strict Content & Acceptable Use policies `[platform policy — verify against live docs]` against terrorism/violent extremism and self-harm references. Using `"terrorists"` in a store description — and `"Russian Roulette"` without clear stylized strategy-game framing — risks automated or manual marketplace rejection and triggers corporate/school IT domain blocks.
- **Remediation:**
  - **Immediate (before submission):** Change `"Hidden terrorists"` → `"Hidden saboteurs"` (or `"Hidden infiltrators"`) in the English Google Meet listing and Zoom Marketplace listing, and frame *Russian Roulette* clearly as a stylized strategic bluffing/elimination game (or consider renaming the role `"Terrorist"` → `"Saboteur"` / `"Carrier"` globally and fixing `public/404.html:235`).

### P1 Findings

#### P1-5. `public/support.html` Omits Zoom App Support & Uninstallation Instructions
- **Where:** `public/support.html:267-360`.
- **Issue:** Zoom Marketplace review checks the Support URL (`https://whisoo.com/support`) for Zoom-specific help, installation/removal instructions (`Zoom App Marketplace → Manage → Added Apps → Whisoo → Remove`), and support response SLA `[platform policy — verify against live docs]`. Currently `support.html` mentions only living-room TV and Google Meet (not Zoom) and has no `zoom` option in the topic dropdown.
- **Remediation:** Add Zoom to the `support.html` lead copy, topic dropdown, and Quick Answers (including exact Zoom uninstall/deauthorization steps).

#### P1-6. CSP `'unsafe-inline'` Flag During Zoom OWASP Security Review & Manifest Name Alignment
- **Where:** `src/server.js:2863`, `deploy/meet/deployment.prod.json:4` vs. `docs/GOOGLE-MEET-STORE-LISTING-I18N.md:17`.
- **Issue:**
  - `src/server.js:2860-2885` already sets strong OWASP headers (`HSTS`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`, `CSP` with tight `frame-ancestors`), which is great for Zoom review. However, `script-src` includes `'unsafe-inline'`, which Zoom's automated/manual OWASP scan sometimes flags. Plan to remove `'unsafe-inline'` from `/embed/zoom` (move inline scripts to external JS or CSP nonce) if flagged.
  - `deploy/meet/deployment.prod.json` lists `"name": "Whisoo — Live Game Show"` while `GOOGLE-MEET-STORE-LISTING-I18N.md` uses `"Whisoo"`. Align both to `"Whisoo"` (cleanest for Google Workspace Marketplace branding review).
  - Verify external pricing disclosure in both marketplaces ("Free to install; guests always join free; optional prepaid host passes available at whisoo.com").

---

## 4. IP, Trademark & Brand Risk Audit

> **Trademark Clearance Triage Disclaimer (First Pass — NOT a Clearance Opinion):** This section is a structured IP/trademark risk triage, **not** a formal clearance opinion. **No trademark registry database search was run** (this triage did not query USPTO TESS/TSDR, EUIPO, UK IPO, WIPO Madrid, state registries, CourtListener, or common-law/domain/social databases). A registered trademark attorney must conduct a full professional clearance search before filing trademark applications or making major brand investments.

### P0 Findings

#### P0-11. Direct Third-Party Trademark Infringement / False Endorsement Risk (`The Devil's Plan` / `The Traitors`)
- **Where:**
  - `public/marketing.html:661-664`: `<h3>More Devil’s Plan &amp; Devil’s Plan–style games</h3>` and *"New deduction, bluffing, and alliance games inspired by The Devil’s Plan are in active production."*
  - `public/marketing.html:604`: *"Inspired by mind-game shows like The Devil’s Plan and The Traitors..."*
  - Publicly served client JS files (`public/games/hidden-word/engine.js:2`, `public/games/gem-black-market/engine.js:2`, `public/games/rules-race/engine.js:2`, `public/games/remove-one/engine.js:2`): `// Adapted from The Devil's Plan S1 Day 2...`, `// Adapted from The Devil's Plan: Death Room (Season 2, Day 1 prison match)...`, `// Adapted from The Devil's Plan: Dead Again (Season 3, Day 5)...`.
- **Legal Analysis:**
  - **Game Mechanics vs. IP:** Under US copyright law (17 U.S.C. § 102(b)) `[settled]` and EU/UK copyright principles `[settled]`, abstract game rules, mathematical systems, and deduction mechanics are **not copyrightable**, provided the rules text, UI, visual trade dress, audio, and branding are independently expressed. Whisoo's original *ON-AIR STUDIO* aesthetic is a major asset here.
  - **Trademark & Trade Dress Danger:** Calling upcoming releases **"More Devil's Plan ... games"** (`marketing.html:661`) goes **far beyond** nominative fair use (Lanham Act § 43(a) `[settled]`, EU Trademark Regulation Art. 9 `[settled]`). It creates a direct likelihood of confusion / false association with **Netflix** and **TEO Corp.** (*The Devil's Plan*) and **IDTV / All3Media / Studio Lambert** (*The Traitors*), and exposes Whisoo to an immediate cease-and-desist, domain/marketplace takedown, or Google/Zoom Marketplace rejection for third-party IP misuse.
  - **Public JS Admission Risk:** Serving comments like `// Adapted from The Devil's Plan: Death Room (Season 2, Day 1 prison match)` over public HTTPS (`play.whisoo.com/games/*/engine.js`) hands any claimant ready-made evidence of intentional copying/association.
- **Remediation:**
  1. **Immediately rewrite `public/marketing.html:661-664`** to remove `"More Devil's Plan & Devil's Plan–style games"` → replace with original category positioning (e.g., *"More live mind-games in production — new social deduction, bluffing, and alliance games drop straight into active passes"*).
  2. **Either remove** third-party show names entirely from `marketing.html:604` (safest, zero-C&D posture — recommended for marketplace approval and B2B credibility) **or**, if the founder deliberately keeps an editorial comparison, restrict it strictly to non-prominent descriptive text paired with a prominent **Non-Affiliation Disclaimer** (*"Whisoo is an independent game platform and is not affiliated with, endorsed by, or sponsored by Netflix, TEO, Studio Lambert, or any television series."*).
  3. **Strip all `// Adapted from The Devil's Plan...` headers** from `public/games/*/engine.js` (and minify/clean comments in publicly served client assets).

### P1 Findings

#### P1-7. `Whisoo` Brand & Dual-OO Mark Protection (First-Pass Knockout & Adjacent-Family Triage)
- **Proposed Mark:** `WHISOO` (word mark) + Dual-OO studio monogram (design mark).
- **Goods / Services & Likely Nice Classes:**
  - **Class 41:** Providing online non-downloadable multiplayer social strategy and party games; live interactive entertainment services.
  - **Class 9 / Class 42:** Software / SaaS / video-conferencing add-ons (Google Meet, Zoom) for hosting interactive multiplayer games.
- **Knockout Issues (Intrinsic Bars):**
  - Generic / Descriptive / Geographic / Surname / False Connection / Functional: **No obvious intrinsic bar identified in English** (`WHISOO` reads as a coined/fanciful mark, which sits at the strongest end of the distinctiveness spectrum).
- **Adjacent Families & Cross-Language Equivalents to Sweep (for Professional Search):**
  - Phonetic & spelling twins: `WISU`, `WHIZOO`, `WHISSOO`, `WIZOO`, `WHISPER`, `WHISTLE`, `WHIS`.
  - Cross-language / script equivalents (critical given Whisoo's 7-language marketplace launch — EU foreign-equivalents doctrine & CJK phonetic conflicts): Korean `위수` / `휘수`, Japanese `ウィスー` / `ホイスー`, Chinese `威苏` / `微苏`, plus EU/UK phonetic equivalents.
- **Confusion Conclusion:** *This triage does not conclude whether `WHISOO` is clear.* Before investing in paid scale-up or filing USPTO/EUIPO/UKIPO applications, commission a professional clearance search + attorney review in Classes 9, 41, and 42 in Whisoo's primary markets.

#### P1-8. B2B / Procurement & DPA Readiness
- **Where:** `public/marketing.html:963-1045` (`Team & Offsite Pass $69`, `Venue & Campus Season Pass $99`).
- **Issue:** Whisoo actively markets commercial passes to corporate HR / People Ops and universities (`.edu`), yet has no lightweight **B2B Privacy & Security One-Pager** or **Data Processing Addendum (DPA) summary** explaining why Whisoo processes minimal personal data (no employee accounts, no corporate SSO/OAuth scopes, anonymous gameplay).
- **Remediation:** Once `terms.html` and `privacy.html` are upgraded, publish a 1-page `Security, Privacy & B2B Procurement FAQ` (and lightweight DPA template upon request) to speed up corporate/university approval.

#### P1-9. Outbound Email Legality Guardrail (B2B Cold Outreach vs. Primary Domain)
- **Where:** `src/campaigns.js`, `src/leads.js`.
- **Issue:** Whisoo's Resend stack (`mail.whisoo.com`) is designed for transactional and opted-in lifecycle mail. Any future cold B2B outbound (campus Residence Life, HR/People Ops, cafés) must comply with:
  - **US (CAN-SPAM):** Honest headers, clear commercial identification, physical postal address, 1-click opt-out honored within 10 business days `[settled]`;
  - **EU/UK (GDPR Art. 6(1)(f) + ePrivacy/PECR):** In UK/many EU member states, cold email to *corporate* addresses (`name@company.com`) requires documented Legitimate Interest Assessment (LIA) + opt-out, while **Germany (UWG § 7), Austria, Italy, and sole-trader addresses strictly prohibit unsolicited B2B email without prior opt-in** `[verify]`;
  - **Canada (CASL):** Strict opt-in / documented B2B conspicuous-publication exception `[verify]`.
  - Never import unconsented cold prospects into Whisoo's primary Resend Audience or send cold mail from `whisoo.com` / `mail.whisoo.com`.

---

## 5. P2 Operational Hardening & Housekeeping

| ID | Area | Finding | Recommended Fix |
| :--- | :--- | :--- | :--- |
| **P2-1** | `public/terms.html` & `public/privacy.html` | Light-mode CSS block defines `--obsidian/--deck/--chalk` instead of `--bg/--surface/--ink`, so light mode does not render properly on legal pages. | Align light-mode CSS variables when redlining both pages. |
| **P2-2** | `public/support.html` | Support form has no privacy notice beneath the submit button. | Add a 1-line link: *"We use your details solely to answer your request. See our Privacy Policy."* |
| **P2-3** | `src/server.js:2934` | Support contact endpoint appends raw submitter IP (`IP: ${ip}`) inside plain-text email sent through Resend. | Remove raw IP from support email body (keep only in-memory hourly rate limit). |
| **P2-4** | `scripts/r2-upload.mjs` & `deploy/hetzner/backup.sh` | Backups rely on Cloudflare R2 server-side encryption only (no client-side encryption) and have no R2 bucket expiration check documented. | Configure a 14–30 day R2 lifecycle rule; optionally add `age` encryption for off-server `.db.gz` files. |
| **P2-5** | Legacy `dp_*` Identifiers | Browser cookies (`dp_user`, `dp_host`, `dp_trial`, `dp_did`), `dp_tv_*`, and repo directory (`devils-plan-party`) still carry legacy `dp` prefix. | Low risk internally, but plan graceful migration of user-visible `dp_*` cookie/storage names to `whisoo_*` over time. |

---

## 6. Prioritized Action Sequence

1. **Immediate (Before Google Meet & Zoom Marketplace Reviews):**
   - Answer the 5 founder governance questions below.
   - Redline & publish `public/terms.html` and `public/privacy.html` (adding entity/jurisdiction, 5-tier + 90-day reusable Venue terms, liability/age/UGC/platform disclaimers, complete cookie/storage/sub-processor/analytics/Google Meet/Zoom disclosures).
   - Patch `docs/GOOGLE-MEET-STORE-LISTING-I18N.md` (`"Hidden terrorists"` → `"Hidden saboteurs"`) and align `deploy/meet/deployment.prod.json` name.
   - Patch `public/support.html` to include Zoom App help & uninstall instructions.
   - Patch Zoom backend (`src/server.js` + `src/zoom.js`): add Zoom Data Compliance API call on `app_deauthorized`, fail-closed webhook secret check, and ±5-minute timestamp replay check.
   - Strip `"More Devil's Plan & Devil's Plan–style games"` from `public/marketing.html` and `// Adapted from The Devil's Plan...` comments from `public/games/*/engine.js`.
2. **Pre-Scale Paid / Email Compliance Sprint:**
   - Add `POST /api/leads/unsubscribe` (RFC 8058 compliance) and add physical mailing address to `src/email-templates.js`.
   - Fix hardcoded/default-on `marketingOptIn: true` in `public/js/phone.js`, `src/server.js` (`/leads/team`, `/leads/later-host`, `/leads/waitlist`, `/billing/webhook`), and gate commercial upsells in automated trial emails behind `marketingOptIn`.
   - Remove 30-day `localStorage` `whisoo_attr_first` (or gate behind EU/UK cookie banner) and self-host Google Fonts.
   - Configure automated SQLite/R2 retention cleanup and publish a 1-page B2B Privacy & Security summary.
