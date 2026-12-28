# Whisoo — Product Architecture & Fact Sheet (Clean-Slate Handoff)

> **Prepared by:** Whisoo Product Architect
> **Purpose:** Pure factual product reference for independent Go-To-Market (GTM) & Growth strategy. This document intentionally omits prior marketing copy decisions, landing-page debates, and positioning assumptions so GTM leadership can reason from first principles and challenge anything — including target audience, pricing, packaging, and channel bets.

---

## 1. What Whisoo Is (Live Product Today)
- **Live URLs:** `https://whisoo.com` (public site), `https://play.whisoo.com` (game host & player app), `https://staging.whisoo.com` (staging sandbox).
- **Core Format:** A live **TV + Smartphone** multiplayer mind-game platform.
  - One screen (living-room TV via HDMI/AirPlay/Chromecast/smart TV browser, or a laptop/projector) acts as the **shared broadcast stage** running rules briefings, timers, public boards, reveals, confetti, and studio audio/soundtrack.
  - Every player joins in **~15 seconds by scanning a QR code** on the TV with Safari or Chrome. **No app store download. No guest account or password.** Anonymous device cookies preserve each player's identity and cumulative score across games.
  - **Core Social Dynamic:** Secret information, hidden roles, private bids, and secret alliances live exclusively on each player's phone. Public consequences, timers, bluffs, and dramatic reveals happen on the TV. **There is intentionally no in-app text chat** — players whisper, negotiate, bluff, and read faces across the real room.
- **Session & Host Features Built Today:**
  - **Zero-Prep Onboarding:** Visual TV briefing slides teach each game before Round 1, paired with private strategy tips on each phone.
  - **Cumulative Evening Scoreboard & Victory Podium:** Hosts chain multiple games in one room while points accumulate. At join time, every player enters a secret **Winning Phrase**; hitting *End Session* plays a continuous victory theme, drops confetti, and flashes the champion's secret phrase on TV.
  - **Tournament Batches (Up to 40 Players):** Large groups automatically split into Quarterfinal → Semifinal → Grand Final heats, with waiting players seeing their live turn status on their phones.
  - **Security & Reliability:** Built-in **TV Pairing Lock** (private host TV link or 4-digit host approval prevents code-guessing hijacks) + optional **4-digit Host Recovery PIN** (reclaim host control from another device if battery dies mid-game).
  - **Visual & Theme Support:** Full Dark Mode (`ON-AIR STUDIO`) and Light Mode (`Studio Daylight`) across web, TV, and phone.

---

## 2. Live Game Library (7 Playable Games Today)

| # | Game | Players | Duration | Core Mechanic & Social Feel |
| :--- | :--- | :--- | :--- | :--- |
| 1 | **Remove One** | 2+ (up to pass limit) | 15–30 min | Fast bluffing opener. Play 2 cards face down, talk trash, secretly keep 1. Duplicate numbers cancel out; lowest unique number wins points. |
| 2 | **Russian Roulette** | 6+ (or tournament heats) | 10–25 min | High-nerve elimination. Rotating cylinder loaded to ~33% live chambers. Pull trigger for Nerve points, or burn 1× private **Peek**, 1× **Pass the Gun** betrayal, or 1× **Spin**. |
| 3 | **The Virus Game** | 7+ (scales dynamically) | 45–120 min | Flagship hidden-role social deduction (*The Devil's Plan* S1 style). Citizens hunt the hidden **Terrorists** and race to synthesize a 2-sample cure while a virus spreads around the seat circle and neutral roles chase personal points. |
| 4 | **Time Auction** | 2+ | 15–35 min | Psychological blind all-pay auction. Everyone gets a private 5-minute clock on their phone and holds to bid seconds for 10+ gemstone lots — longest hold wins the gem, every burned second is gone forever. |
| 5 | **Hidden Word** | 2+ | 30–60 min | Powered by OpenAI semantic embeddings (5,000-word bank). One setter feeds one-word clues to an AI closeness meter; hitting 95%+ similarity triggers an all-room phone guessing race. |
| 6 | **Rules Race** | 2+ | 20–35 min | Strategic board race where every player secretly drafts a personal movement/sabotage rule before rolling dice, and can rewrite the public Group Rule mid-game. |
| 7 | **Gem Black Market** | 8+ | 30–45 min | Dealmaking & forced swaps. Pass gems and explosive bombs around the table, pay to spy on sealed buyer demand, dump bombs for +3 pts, and multiply scores with a secret ally revealed at the end. |

---

## 3. Current Monetization & Trial Mechanics *(Open to GTM Critique)*
- **Model:** Prepaid, one-time single-use host keys in **USD** (no subscriptions; only the host pays, guests always join free). Checkout via **Gumroad** (self-serve; solo founder does not yet have a corporate entity for Stripe).
- **Current Tiers:**
  - **Free First-Night Host Pass:** Email capture (+ optional WhatsApp/SMS opt-in for game drops), disposable-email & rate-limit protected, valid 7 days, all 7 games, up to 8 players.
  - **Game Night Pass:** `$5.99` — 1 host key, up to 12 players, 12-hour room.
  - **5-Night Bundle:** `$15.99` — 5 shareable host keys, up to 12 players each, valid 12 months.
  - **Party & Team Pass:** `$12.99` — 1 host key, up to 40 players, 24-hour room (includes Tournament Batches).

---

## 4. Built-In Growth & Marketing Infrastructure Ready Today
- **Email Stack (Resend):** Transactional & marketing email live via `mail.whisoo.com` (`hello@mail.whisoo.com`, reply-to `hello@whisoo.com`). Includes branded HTML/plain-text templates, Resend Audience contact sync, and an **Admin Campaigns** sender with opt-in & unsubscribe controls. *(Note for GTM: cold outbound must NEVER be sent from the primary `whisoo.com` / `mail.whisoo.com` domain.)*
- **First-Party Analytics:** Cookie-free SQLite visitor & journey tracking live at `/admin#analytics` (page views, UTM source/medium/campaign, referrers, scroll depth, simulator interactions, trial opens/claims, buy clicks, CSV export) plus 1-line `.env` drop-in support for GA4, Cloudflare Web Analytics, Plausible, Umami, or PostHog.
- **Brand & Media Assets:** Exportable logo marks, game icons, printable table cards, letterhead, and social templates ready in `public/brand/` and `/admin#brand`.

---

## 5. Product Roadmap (Not Built Yet — Do Not Claim as Live Today)
1. **More *Devil's Plan* & *Devil's Plan*–Style Games:** Additional mind-games in production, auto-included in passes.
2. **Remote Video-Call Play (Google Meet / Zoom / Teams):** Shared TV stage joining directly inside video meetings for distributed corporate teams and long-distance friends.
3. **Long-Term North Star (Experimental Horizon):** A **Human × AI Social Playground** where humans and AI agents/models/video AIs/future humanoids sit at the same table to bluff, negotiate, and collaborate via strict server-enforced enum actions.

---

## 6. Founder Constraints & Operating Reality
- **Team:** Solo founder / builder, bootstrapped.
- **Budget:** Lean / bootstrap (high-leverage organic, community, creator seeding, partnerships, and targeted compliant outreach beat heavy paid ad burn early on).
- **Content Assets:** No studio filming crew yet — can shoot authentic smartphone living-room clips with friends or seed free host passes to creators/hosts who already film game nights.
- **Goal:** Build a repeatable, measurable Go-To-Market engine that drives real game-night hosts, viral word-of-mouth from players-in-the-room, and paid pass revenue (and/or high-value B2B/campus/event segments if GTM research proves a stronger beachhead).
