# 03 — Compliant Email Lead Sourcing & Cold-Outbound Deliverability Playbook

> **Prepared by:** Independent GTM & Growth Lead
> **Date:** December 28, 2026
> **Primary Directive:** Build legally compliant, high-intent verified prospect lists across 4 tracks (Corporate Offsites, Campus Housing/Clubs, Coliving/Cafés/Meetups, and Creators/Podcasts) while **100% protecting `whisoo.com` and `mail.whisoo.com` sender reputation**.
> **Note:** Operational guidance, not formal legal counsel. Consult a privacy attorney before scaling high-volume EU/UK outbound.

---

## 1. Non-Negotiable Deliverability & Domain Protection Rules

**NEVER send a single cold email from `whisoo.com` or `mail.whisoo.com`.** Your Resend transactional Host Pass keys, receipts, and lifecycle emails depend on `mail.whisoo.com` staying spotless.

### A. Secondary Domain & Mailbox Architecture (Bootstrap Starter Stack)
1. **Buy 2–3 lookalike secondary domains** (~$10–$12/yr each on Cloudflare/Namecheap):
   - Examples: `trywhisoo.com`, `getwhisoo.com`, `whisoohq.com`
   - Set a **301 redirect** on every secondary domain to `https://whisoo.com` so curious prospects who check the domain land on your real site.
2. **Authenticate every domain before sending a single email:**
   - **SPF** (authorized sender IPs/Google Workspace only)
   - **DKIM** (2048-bit key enabled per domain)
   - **DMARC** (`v=DMARC1; p=none; rua=mailto:dmarc@trywhisoo.com` to start, then tighten to `p=quarantine`)
3. **Create 2–3 Google Workspace mailboxes per domain** (4–6 total starter mailboxes):
   - Use real sender personas (e.g., `ebuka@trywhisoo.com`, `ebuka.o@getwhisoo.com`) with a real photo and clean plain-text signature.
   - **Licensed tenants only:** Buy directly from Google Workspace (or reputable managed providers like Zapmail/Mailforge). Never buy cheap resold EDU/nonprofit/legacy inboxes — Google actively mass-suspends them.
   - **Never use aliases** of one mailbox to fake multiple senders.
4. **CRITICAL 2027 NOTICE — Google Retiring Personal Gmail Third-Party "Send As":**
   - Google is ending personal Gmail's third-party "Send as" feature in **January 2027**. Do **not** route custom-domain outbound through a personal `@gmail.com` account. Connect your licensed Google Workspace mailboxes directly via native OAuth/SMTP inside **Instantly** or **Smartlead** (or send natively from Google Workspace).
5. **Warmup Ramp (3–4 Weeks Mandatory):**
   - **Weeks 1–2:** Warmup network ON only (Instantly/Smartlead built-in warmup) + send 5–10 genuine emails to friends/partners who reply. Zero cold emails.
   - **Weeks 3–4:** Start cold sends at **5–10 emails/mailbox/day** (follow-ups count toward daily total!). Ramp slowly up to **15–20/mailbox/day** max (4 mailboxes × 20 = 80 sends/day = ~400/week = plenty for a solo founder's high-signal cohorts!).
   - Keep warmup running lightly in the background forever, and hold **1 spare warmed domain** idle as a hot swap.
6. **Provider Matching:** Check MX records where possible — Google Workspace mailboxes get substantially better inbox placement sending to Google Workspace companies (most startups, tech, universities, and coliving operators).
7. **Hard Sending Hygiene Rules:**
   - **Plain text ONLY** (no HTML templates, no logos, no images, no attachments).
   - **Turn OFF open tracking and click tracking.** Open pixels are an active spam signal and Apple Mail Privacy makes open rates fake anyway. Measure **human positive replies** and **UTM/vanity visits**.
   - **No links in Email 1** (at most 1 clean, non-shortened link in Email 2 if requested/relevant).
   - **Verify every single email within 7 days of upload**, drop invalid AND unresolved catch-all addresses by default, and pause any campaign immediately if bounce rate crosses **2%**.

### B. Stop-Loss Thresholds (Enforce Automatically)

| Signal | Threshold | Mandatory Immediate Action |
| :--- | :--- | :--- |
| Campaign bounce rate | **> 2.0%** | Pause campaign immediately; re-verify remaining leads. |
| Spam complaints (Postmaster Tools or "spam"/"stop" replies) | **Approaching 0.1%** (never hit 0.3%) | Pause sending, cut daily volume 50%, audit targeting & copy. |
| Inbox placement (GlockApps / MailReach / Instantly seed test) | **< 70%** | Pull mailbox/domain from rotation; return to warmup; inspect DNS/copy. |
| Warmup score | **< 90** | Pause cold sends on that mailbox until score recovers. |
| Total reply rate (incl. OOO) after 100+ sends | **< 0.5%** | Likely landing in spam; run seed placement test before sending another email. |
| Positive replies after an 80-lead cohort completes Step 2 | **0 positives** | Kill that source/angle combination; do not add volume to a broken offer. |

---

## 2. Legal & Compliance Matrix (Country Gating & Data Lineage)

*Capture and retain `source_url`, `collected_date`, and `lawful_basis` for every single row in your CSV.*

| Jurisdiction | Governing Law | Operational Rule for Whisoo Cold Email |
| :--- | :--- | :--- |
| **United States** | **CAN-SPAM** | Allowed for B2B/organizations with honest From/Subject, plain-text opt-out honored within 10 business days, and a **valid physical postal address** in the footer (use a commercial PO Box / registered mail drop listed in Whisoo's privacy policy — **never your personal home address**). |
| **United Kingdom** | **UK GDPR + PECR** | **Corporate subscribers (Ltd, PLC, LLP, universities, public bodies):** Allowed under Legitimate Interest with clear opt-out + source notice. **Sole traders & partnerships:** **HARD EXCLUDE** from cold email without prior consent (PECR fines rose up to £17.5M under the Data Use and Access Act 2025). Verify entity type before sending! |
| **Canada** | **CASL** | Rely strictly on the **conspicuously published business address exception** (email publicly published on the organization's own website with no "no unsolicited messages" notice, directly relevant to their role) + sender ID + postal address + working opt-out. |
| **Australia** | **Spam Act 2003** | Same conspicuously published business-role address rule; address-harvesting software is strictly prohibited; sender ID + working opt-out required. |
| **European Union (General)** | **GDPR (Art. 6(1)(f) + Art. 14)** | Allowed for B2B roles under documented Legitimate Interest Assessment (LIA). Must include a 1-line **Article 14 source disclosure** in Email 1 (e.g., *"Found your work email via [University directory / Apollo]; reply 'remove' and I will delete it."*). |
| **Germany, Italy, Austria** | **UWG §7 (DE), Art. 130 (IT), TKG 2021 §174 (AT)** | **HARD EXCLUDE FROM COLD EMAIL (B2B INCLUDED).** Prior opt-in consent is legally required even for business addresses. Reach German/Italian/Austrian prospects (e.g., Berlin/Vienna Habyt or The Social Hub managers) via **manual 1:1 LinkedIn or Instagram DM** instead. |
| **Platform ToS Bans** | **LinkedIn & Google Maps** | **NEVER scrape LinkedIn** (LinkedIn sued Proxycurl into shutdown in July 2025 and bans accounts permanently). Use Sales Navigator to *define* audiences and pull contacts from licensed databases. **NEVER bulk-scrape Google Maps** — use Maps manually (or via Places API within terms) to discover local venues, then pull the public contact email directly from each venue's own website. |
| **US SMS / Phone** | **TCPA / 10DLC** | Never send cold SMS to US mobile numbers. Use WhatsApp/SMS strictly for Free Pass users who explicitly opted in on `whisoo.com`. |

---

## 3. Bootstrap Tool Stack & Live 2026 Cost Breakdown

You can run Whisoo's entire first 90 days of compliant lead sourcing for **~$40–$120/month**:

| Function | Recommended Tools (Live 2026 Pricing) | Bootstrap Strategy |
| :--- | :--- | :--- |
| **B2B Contact Discovery** | **Apollo.io** (Free: 75–100 credits/mo; Basic: $49/mo annual or $65/mo monthly) · **Prospeo** (Free: 100/mo; Starter: $37/mo annual / $49/mo monthly = 2,000 verified emails) · **Hunter.io** (Free: 50/mo; Starter: $34/mo annual / $49/mo monthly = 2,000 credits; find = 1, verify = 0.5) | Month 1: Stack **Apollo Free + Prospeo Free + Hunter Free** = **225–250 free verified leads/mo** ($0) while warming domains! Upgrade to Prospeo Starter ($49/mo) or Apollo Basic in Month 2. |
| **Multi-Source Waterfall** | **Clay** (Free: 500 Actions + 100 Data Credits/mo, 200-row cap; Flex: $50/mo; Launch: $167/mo annual) | Use **Clay Free** for enriching your first 100–200 Tier-1 corporate & coliving accounts; wait on paid Clay until B2B revenue clears $1,000/mo. |
| **Mandatory Email Verification** | **MillionVerifier** (100 free signup credits; **$39 one-time for 10,000 checks**, credits never expire, unknowns refunded) · **NeverBounce** (~$8 / 1,000 PAYG) · **ZeroBounce** (100 free/mo; $39 / 2,000) · **Truelist** *(disclosure: built by the `marketingskills` repository maintainer; supports catch-all resolution)* | Buy one **$39 MillionVerifier pack (10k credits)** on Day 1 — it will last the entire first year! Always verify every list right before upload even if Apollo/Hunter marked it "verified." |
| **Cold Email Sending + Warmup** | **Instantly** or **Smartlead** (~$37–$39/mo starter plan) | Connects unlimited mailboxes, handles automated warmup, rotation, spintax, and reply-stop webhooks cleanly. |
| **Creator & Podcast Discovery** | **ListenNotes** (free search + paid export for podcast emails) · **Modash** / **SparkToro** (free trials/tiers for creator audience vetting) · **YouTube Channel "About" tab** (free public business emails) | Manual YouTube "About" + ListenNotes free searches cover your first 100 creators/podcasts at $0. |

---

## 4. Exact Sourcing Playbooks by Segment (Filters, Directories & Boolean Queries)

> **Rule from `prospecting`:** One campaign per source/signal. Build cohorts of **~80 verified leads** per segment so results are statistically readable. For every lead with a public signal, capture a **3+ word verbatim quote (`signal_quote`)**, `signal_url`, and `signal_date` for Email 1 personalization!

### Track 1: Corporate People Ops, Office Managers & Team Event Planners (US / UK Ltd / CA / AU)
- **Target Buyer:** Head of People, People Operations Manager, Workplace Experience Manager, Office Manager, Culture & Events Coordinator, Executive Assistant at **30–250 employee** companies (hybrid or in-office — big enough to have team-event budgets, small enough to buy on a corporate card without a 6-month procurement review).
- **Apollo.io / Sales Navigator Filter Stack** *(define in Sales Nav -> pull verified work emails from Apollo/Prospeo/Hunter)*:
  - **Titles:** `"People Operations" OR "Office Manager" OR "Workplace Experience" OR "Employee Experience" OR "Culture Manager" OR "Internal Events" OR "Executive Assistant"`
  - **Headcount:** `30–250`
  - **Geography:** United States, United Kingdom *(exclude sole traders/partnerships)*, Canada, Australia, Ireland, Netherlands *(exclude DE/IT/AT)*
  - **High-Intent Buying Signals (Prioritize First!):**
    1. Recently hired (`< 90 days` in role — new Office/People Ops managers immediately look for fresh culture wins).
    2. Company recently raised Seed / Series A / Series B (post-funding team offsites & all-hands).
    3. Job posts mentioning `"in-office"`, `"hybrid"`, `"company offsites"`, or `"team socials"` (use Apollo job filters or TheirStack).
- **Google X-Ray Boolean for Event/Offsite Signals:**
  - `site:linkedin.com/posts ("company offsite" OR "team social" OR "office game night") ("People Ops" OR "Office Manager") -hiring` *(research signal manually to grab 3-word verbatim quote, then enrich company domain via Apollo/Hunter — never scrape LinkedIn!)*

### Track 2: University Residence Life, Student Activities & Board-Game / Esports Clubs (`.edu` Public Directories)
- **Why Goldmine:** Universities publish staff directories and student-club officer emails openly on public `.edu` pages — **100% public institutional addresses, high deliverability, zero LinkedIn friction, huge 20–40 person room sizes.**
- **Exact Google Boolean Queries (Copy-Paste Straight Into Google):**
  1. **CampusLabs / Anthology Engage Student Clubs:**
     - `site:campuslabs.com/engage ("board game" OR "tabletop" OR "social deduction" OR "esports") "contact"`
     - `site:edu "campuslabs" ("board game club" OR "game night" OR "campus activities board")`
  2. **University Student Activities & Programming Boards:**
     - `site:edu ("Office of Student Activities" OR "Campus Activities Board" OR "Student Engagement") ("email" OR "@") ("programming" OR "events")`
  3. **Residence Life / Dorm Programming Directors (who oversee 30–100 RAs each!):**
     - `site:edu ("Residence Life" OR "Residential Life") ("Assistant Director" OR "Hall Director" OR "Residence Hall Director") "@"`
  4. **Greek Life / Student Union Event Coordinators:**
     - `site:edu ("Student Union" OR "Campus Life") ("Late Night" OR "Welcome Week" OR "Social Programming") "@"`
- **Qualification Check:** Prefer verified `.edu` staff or official club addresses (`boardgames@university.edu`, `reslife@university.edu`). Capture exact club name or Welcome Week / Spring Kickoff event date as your verbatim signal!

### Track 3: Board-Game Cafés, Coliving Spaces, Social Hostels & Local Meetup Organizers
- **Workflow (Maps-Compliant):**
  1. Discover venues manually on Google Maps (`"board game cafe [city]"`, `"coliving [city]"`, `"social hostel [city]"`), Meetup (`"board games"`, `"social deduction"`), or Luma (`lu.ma/[city]`).
  2. Visit **each venue's own public website** (Contact / Events / Private Parties page) to grab their published `events@`, `hello@`, or named Community Manager email + a verbatim phrase from their event calendar (e.g., *"Wednesday Social Mixer"* or *"Thursday Board Game Night"*).
  3. **Target Chains & Directories to Mine Directly:**
     - **Coliving:** `thesocialhub.co` *(use LinkedIn/IG DM for DE/AT locations, email for NL/UK/ES/FR)*, `outsite.co`, `habyt.com` *(non-DE/AT)*, `staygenerator.com`, `nodeliving.com`, plus `coliving.com` directory (filter by operator website -> pull public contact email).
     - **Board-Game Cafés:** Snakes & Lattes, Draughts London, Mox Boarding House, Hex & Co, plus Google search:
       - `("board game cafe" OR "board game bar") ("events@" OR "bookings@" OR "private events") (London OR Toronto OR "New York" OR Austin OR Seattle OR Chicago OR Melbourne)`
     - **Trivia / Event Hosts:**
       - `("trivia night" OR "pub quiz" OR "game night host") ("book us" OR "private events") ("@" OR "contact")`

### Track 4: Creators, Streamers & Reality-TV / Tabletop Podcasts
- **YouTube Business Emails:** Open each target channel from Playbook `02` -> **About -> View Email Address** (manual lookup only — never bypass CAPTCHAs!).
- **Podcast Host Emails (ListenNotes):** Search `listennotes.com` for `"The Devil's Plan"`, `"The Traitors"`, `"Blood on the Clocktower"`, `"social deduction"`, `"party board games"`. Check the RSS feed / show website for the host's public contact email.
- **TikTok / Instagram Micro-Creators:** Many list their business/collab email right in their bio (`collabs@...`, `mgmt@...`). For creators without public email, use a warm **comment-first + native DM** (see Playbook `04`).

---

## 5. Pre-Send Verification Waterfall & Shared Suppression Ledger

### 5-Step Hygiene Pipeline (Run Before Every Campaign Upload)
1. **Segment & Dedupe:** Keep one CSV per signal/source. Dedupe by email AND by company domain (strict **1 contact per company per campaign**).
2. **Suppression Check (BEFORE verification to save credits):** Cross-check every row against your master `suppression-ledger.csv`. Remove anyone who:
   - Previously bounced or unsubscribed (permanent ban across all campaigns)
   - Is already active/staged in another sequence
   - Was contacted within the last **90 days**
   - Resides in **Germany, Italy, Austria**, or is a **UK sole trader/partnership**
3. **Verify via MillionVerifier** (within 7 days of send):
   - Keep `ok` (valid).
   - Drop `invalid`, `disposable`, `unknown`.
   - For `catch_all`: drop by default (or run a secondary catch-all resolver before keeping — never blind-send to unverified catch-alls).
4. **Upload with Sending Tool's Native Verifier OFF** (to avoid double-charging or stuck "pending" rows), then spot-check 5 loaded rows in the sender UI to confirm variables (`{{firstName}}`, `{{companyName}}`, `{{signalQuote}}`) and spintax brackets render cleanly.
5. **Write Survivors Back to `suppression-ledger.csv`** as `status=staged` with today's date.

### Standard Prospect & Suppression CSV Schema
```csv
score,segment,wave,source_tool,company,domain,country,contact_name,contact_title,contact_email,email_status,signal_type,signal_date,signal_quote,signal_url,lawful_basis,verified_date,status,last_contacted_date
```
- `signal_quote`: **3+ exact verbatim words** copied from their website, job post, event page, or social post. If no public signal exists, leave blank and use a direct problem-first opener (never fake a compliment!).
- `signal_url`: Audit trail + GDPR lineage (never pasted into email copy).
