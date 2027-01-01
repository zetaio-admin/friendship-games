# 11 — Whisoo SEO & AI Search (ChatGPT, Gemini & Google) Playbook

> **Prepared by:** Whisoo Independent GTM & Growth Lead
> **Date:** December 31, 2026
> **Codebase Audited:** `public/marketing.html`, `public/sitemap.xml`, `src/server.js` (`/robots.txt`)
> **Goal:** Make `whisoo.com` rank organically on **Google Search** AND get actively recommended/cited by **ChatGPT Search, Google Gemini, Google AI Overviews, and Perplexity** for high-intent group-game, *Devil's Plan*, large-party, and corporate-offsite queries.

---

## 1. Live Baseline Audit (What We Just Found Today)

| Surface | Current Live State (Dec 31, 2026) | Verdict / Gap |
| :--- | :--- | :--- |
| **Rendering** | Static HTML (`public/marketing.html`), fast, zero SPA hydration trap | **STRONG** — Googlebot, Bingbot, and `OAI-SearchBot` read full HTML cleanly. |
| **Structured Data** | `Organization`, `WebSite`, `WebApplication`, `FAQPage` JSON-LD live in `marketing.html` | **GOOD START** — missing `sameAs` social/directory entity links and `ItemList` of the 7 games. |
| **Indexed Surface Area** | Only **4 URLs** in `public/sitemap.xml` (`/`, `/support`, `/terms`, `/privacy`) | **MAJOR GAP** — 1 homepage cannot rank for 25 distinct comparison, game, and group-size queries. |
| **AI Crawler Access** | `robots.txt` allows `*` (good!), **no `/llms.txt` yet** | **CHECK CLOUDFLARE** — verify Cloudflare's AI Bot Fight Mode is NOT blocking `OAI-SearchBot` or `Bingbot`. |
| **Off-Site Consensus** | Live search for `"whisoo.com"` returns Reddit mentions ONLY (not `whisoo.com` or directories yet) | **BIGGEST AI-RANKING LEVER** — LLMs recommend brands backed by multi-source consensus (AlternativeTo, Product Hunt, Reddit, YouTube, G2, tabletop blogs). |

---

## 2. Pillar 1 — Day-1 Technical & Indexing Unlocks (Do Today — 30 Minutes)

### Founder Dashboard Actions (No Code Needed)
1. **Google Search Console (`search.google.com/search-console`):**
   - Verify `whisoo.com` (Domain property via Cloudflare TXT).
   - Submit `https://whisoo.com/sitemap.xml`.
   - Use **URL Inspection → Request Indexing** on `https://whisoo.com/`.
2. **Bing Webmaster Tools (`bing.com/webmasters`) — CRITICAL FOR CHATGPT SEARCH:**
   - ChatGPT Search relies heavily on Bing's index alongside `OAI-SearchBot`. Import directly from Google Search Console in 2 clicks, submit `https://whisoo.com/sitemap.xml`, and enable **IndexNow** (Cloudflare also has a 1-click **Crawler Hints / IndexNow** toggle under Caching → Configuration!).
3. **Cloudflare Bot Settings Check (CRITICAL):**
   - Open Cloudflare Dashboard for `whisoo.com` → **Security → Bots** (and **AI Audit**).
   - Confirm **`OAI-SearchBot`**, **`ChatGPT-User`**, **`PerplexityBot`**, **`Googlebot`**, **`Google-Extended`**, and **`Bingbot`** are **ALLOWED** (not blocked by "Block AI Bots" or Super Bot Fight Mode).
   - *(Note: Blocking `OAI-SearchBot` removes you completely from ChatGPT Search answers.)*

### Engineering / Product Architect Upgrades (Quick Static Additions)
1. **Add `/llms.txt` at `https://whisoo.com/llms.txt`:**
   - Clean, factual markdown brief summarizing: what Whisoo is, exact player counts (`2–40`), how TV + QR phone play works, all 7 live games with durations/mechanics, exact USD prepaid pricing (`$0` 10p/14d trial, `$5.99`, `$15.99`, `$19.99`, `$69` Team, `$99/90d` Venue), and canonical URLs to every comparison/use-case/game page.
2. **Upgrade JSON-LD in `public/marketing.html`:**
   - Add **`sameAs`** array inside `Organization` linking your verified live profiles (`YouTube`, `Instagram`, `TikTok`, `X`, `LinkedIn`, `Product Hunt`, `AlternativeTo`, `Crunchbase`) so Google's Knowledge Graph and LLMs connect Whisoo as one unified entity.
   - Add an **`ItemList`** / **`VideoGame`** schema listing all 7 live games with player counts and descriptions.
3. **Add `lastmod` timestamps** to every URL in `public/sitemap.xml` and update `sitemap.xml` whenever new pages ship.

---

## 3. Pillar 2 — High-Intent Page Architecture (Brand Surface Area)

> **AI Citation Formatting Rule (Apply to EVERY Page Below):**
> LLMs retrieve and lift self-contained chunks. Under every `H2` heading:
> 1. Answer the query directly in **2 to 4 crisp, factual sentences** (inverted pyramid — zero fluff intros).
> 2. Include **structured HTML comparison tables** (player count, download required, price, best for, moderator needed) and clear bulleted facts.
> 3. Display a visible **`Last updated: Month Year`** timestamp and unique **Information Gain** (real group-size math, real game mechanics, real setup timing — never generic filler copy).

### Batch A — Comparison / Alternative Pages (`/vs/*` — Highest Commercial & ChatGPT Prompt Intent)
| URL | Target Search & AI Prompts | Information Gain / Comparison Angle | Priority |
| :--- | :--- | :--- | :--- |
| **`/vs/jackbox`** | *"Jackbox alternatives"*, *"games like Jackbox for 12+ players"*, *"strategy version of Jackbox"* | Honest side-by-side table: Jackbox ($29.99/pack, PC/console install, ~8p cap, comedy/drawing) vs. Whisoo ($5.99–$19.99, browser TV, 2–40p Tournament Batches, psychological bluffing). Say clearly when Jackbox is better (silly comedy/drawing) vs. when Whisoo wins (strategy, hidden roles, 10–40p, zero install). | **P0** |
| **`/vs/kahoot`** | *"Kahoot alternative for adults"*, *"Kahoot alternative corporate offsite"*, *"team building without trivia"* | Side-by-side pricing & energy table: Kahoot! One-Time Event ($199) & Crowdpurr ($49.99/mo) vs. Whisoo Team & Offsite Pass ($69 one-time, up to 40 coworkers, face-to-face negotiation instead of silent multiple-choice quizzes). | **P0** |
| **`/vs/blood-on-the-clocktower`** | *"games like Blood on the Clocktower without a Storyteller"*, *"social deduction no moderator"* | Respectful comparison for BotC fans: BotC ($150 box, human Storyteller required, 20–40m teach) vs. Whisoo (TV automates rules/roles/timers so everyone plays, 15s QR join, 7 games). | **P0** |
| **`/vs/browser-party-games`** | *"best browser party games no app download"*, *"alternatives to Codenames Online and Gartic Phone"* | Fair roundup comparing Gartic Phone, Codenames Online, Netgames.io, AirConsole, and Whisoo by player cap, TV stage support, in-person vs. remote fit, and price. *(Fair multi-tool comparisons get cited by LLMs 3–5× more than self-serving ads!)* | **P1** |

### Batch B — Use-Case & Group-Size Landing Pages (`/for/*` — Matches Exact Conversational Prompts)
| URL | Target Search & AI Prompts | Core Conversion Hook | Priority |
| :--- | :--- | :--- | :--- |
| **`/for/devils-plan-game-night`** | *"how to play The Devil's Plan with friends"*, *"Devil's Plan party games at home"*, *"Virus Game rules"* | Complete DIY vs. TV-automated guide to running *The Virus Game*, *Time Auction*, and *Gem Black Market* at home with 7–40 friends. | **P0** |
| **`/for/large-groups`** | *"party games for 15 people"*, *"party games for 20 people"*, *"party games for 30–40 people on TV"* | Solves the #1 hosting cliff ("every good game breaks past 8 people") with exact group-size playlists (10–15, 16–25, 26–40) + Tournament Batches explanation. | **P0** |
| **`/for/team-offsites`** | *"in-person team building games 20–40 people"*, *"non-cringe company retreat activities"* | Dedicated B2B landing page anchored to the **$69 Team & Offsite Pass** (PDF receipt, 60-min Run-of-Show, zero IT whitelisting, `#team-lead-modal`). | **P0** |
| **`/for/college-dorm-events`** | *"RA floor program ideas 25 residents"*, *"college club night games no app"*, *"welcome week games"* | Practical RA / campus activities guide (lists 3 free classics + Whisoo 40-player Big Party $19.99 / $99 Semester Venue Pass). | **P1** |
| **`/for/board-game-cafes-and-coliving`** | *"board game cafe midweek event ideas"*, *"coliving community night games"* | Midweek zero-staff social event playbook + **$99 / 90-day Venue Pass** + printable QR table cards. | **P1** |

### Batch C — Individual Game Rules & Strategy Pages (`/games/*` — Long-Tail Discovery)
Create clean static rules & strategy pages under `/games/` (linked from homepage cards + `sitemap.xml`):
- `/games/the-virus-game` · `/games/time-auction` · `/games/gem-black-market` · `/games/russian-roulette` · `/games/remove-one` · `/games/rules-race` · `/games/hidden-word`
- Every page gives: **2-sentence summary**, **Specs table** (Players, Duration, Best Vibe, Setup Time), **How to Play (4 steps)**, **3 Pro Strategy Tips**, **FAQ Schema**, and **Play Free CTA**.

---

## 4. Pillar 3 — Off-Site Multi-Source Consensus (How You Actually Win ChatGPT & Gemini)

ChatGPT and Gemini rarely recommend a startup solely from its own homepage. They verify claims across independent, high-trust web domains. Execute these **8 zero-cost entity & citation placements in Weeks 1–4**:

| # | Consensus Source | Why LLMs & Google Trust It | Exact Action |
| :--- | :--- | :--- | :--- |
| **1** | **AlternativeTo (`alternativeto.net`)** | One of the **#1 sources ChatGPT & Gemini cite** for *"alternatives to [X]"* prompts! | Submit Whisoo and tag it specifically as an alternative to **Jackbox Games**, **Kahoot!**, **Gartic Phone**, **Codenames Online**, **AirConsole**, and **Crowdpurr**. |
| **2** | **Product Hunt (`producthunt.com`)** | High domain authority (DR 90+), indexed within hours by Google, Bing, and OpenAI; creates a permanent entity profile. | Launch once you have 1 crisp 45s living-room demo video + 3–5 real host quotes (Week 4–6). |
| **3** | **SaaSHub, BetaList, Futurepedia / There's An AI For That** *(for Hidden Word's OpenAI semantic meter)* | Fast, clean authoritative do-follow/entity listings that feed Bing & LLM knowledge graphs. | Submit identical canonical brand description + `whisoo.com` link across all 3 in Week 2. |
| **4** | **G2 & Capterra** (B2B Team-Building / Employee Engagement category) | Primary consensus source when HR/People Ops asks ChatGPT *"best corporate team building software."* | Create free vendor listing in Month 2 once 3–5 corporate/event hosts can leave honest verified reviews. |
| **5** | **Crunchbase + LinkedIn Company Page** | Core Knowledge Graph identity anchors (`sameAs` loop back to `whisoo.com`). | Create free Crunchbase organization profile matching exact `whisoo.com` description, founder name, and HQ (Netherlands). |
| **6** | **Reddit Organic Discussions** | Both Google (AI Overviews/Gemini) and OpenAI weight authentic Reddit threads heavily when synthesizing recommendations. | Keep answering real `"party games for 15 people"`, `"Jackbox alternative"`, and `"Devil's Plan IRL"` threads helpfully and transparently (never spam). |
| **7** | **YouTube Videos with Spoken Keywords & Transcripts** | Google Gemini natively parses YouTube transcripts and cites YouTube videos directly inside AI Overviews. | Publish 3–5 searchable videos on `@playwhisoo` with exact titles like *"How to Play The Devil's Plan Virus Game at Home (TV + Phones)"* and *"Best Jackbox Alternative for 15–40 Players (No App Download)"*. |
| **8** | **Third-Party Tabletop & HR Blog Mentions** | Editorial backlinks lift Domain Rating AND provide independent LLM corroboration. | Pitch **Board Game Quest** and indie party-game / HR newsletters for honest inclusion in *"Best Large-Group Party Games"* roundups (offering free VIP test keys). |

---

## 5. Pillar 4 — Monthly AI Search & Google Tracking Routine (10 Min / Month)

Track this fixed **12-Prompt Benchmark Set** once a month across **Google Search (incognito), Google Gemini, ChatGPT (Search ON), and Perplexity** in `docs/gtm/trackers/seo-ai-visibility.csv`:

1. `"games like The Devil's Plan to play with friends"`
2. `"how to play Virus Game from The Devil's Plan at home"`
3. `"best TV party games for 15 people no app download"`
4. `"party games for 20 to 40 people on one TV"`
5. `"Jackbox alternatives for strategy and bluffing"`
6. `"Jackbox alternative for more than 8 players"`
7. `"social deduction games like Blood on the Clocktower without a Storyteller"`
8. `"Kahoot alternatives for corporate team offsites"`
9. `"in-person team building games for 30 coworkers no icebreakers"`
10. `"college dorm floor event games for 25 students no app"`
11. `"best browser multiplayer bluffing games on phone and TV"`
12. `"what is Whisoo game"` *(brand-entity accuracy check — verify pricing & features aren't hallucinated!)*

Log for each prompt: `whisoo_mentioned (Y/N)`, `rank_position`, `cited_url`, `competitors_named`, and `accuracy_check`.

---

## 6. Recommended Execution Sequence (Zero Wasted Effort)

1. **Today (15 min — Founder):** Set up **Google Search Console** + **Bing Webmaster Tools** (submit `sitemap.xml`) + verify Cloudflare is NOT blocking `OAI-SearchBot` / `Bingbot`.
2. **Week 1 (Product Architect Subagent):** Ship `/llms.txt`, upgrade JSON-LD (`sameAs` + 7-game `ItemList`), and ship **6 P0 static SEO/GEO pages**:
   - `/vs/jackbox`
   - `/vs/kahoot`
   - `/vs/blood-on-the-clocktower`
   - `/for/devils-plan-game-night`
   - `/for/large-groups`
   - `/for/team-offsites`
   *(Plus update `public/sitemap.xml` with all new URLs + `lastmod` dates and clean internal footer links from `marketing.html`!)*
3. **Week 2 (Founder — 45 min):** Submit Whisoo to **AlternativeTo**, **Crunchbase**, **SaaSHub**, and **BetaList** using identical entity phrasing so Google/Bing/OpenAI build consensus immediately.
4. **Weeks 3–4 (Product Architect + Content):** Ship `/games/*` (7 individual game rules/strategy pages) + `/for/college-dorm-events` + `/for/board-game-cafes-and-coliving` + 3 searchable YouTube videos.
