# Product Marketing Context — Whisoo

**Document version:** v1  
**Last updated:** 2026-12-30  
**Research status:** Grounded in live product codebase (`src/billing.js`, `src/games.js`, `src/leads.js`, `public/games/*/engine.js`, `public/js/shared/flashcards.js`, `public/marketing.html`, `public/terms.html`). Personas, switching dynamics, and voice-of-customer phrasing are tagged with provenance (**Codebase Fact** vs. **Proxy Research / Hypothesis**) until replaced by first-party host interviews and post-night survey verbatims.

---

## Product Overview

**One-liner:** Put Whisoo on your TV; everyone scans a QR code free on their phone to bluff, cut deals, and play 8 live social-strategy games on one scoreboard.

**What it does:** Whisoo turns any living-room TV, projector, or shared conference-room screen into a live game-show stage while every player's smartphone becomes their private hand, secret role, or hidden bidding clock. Guests join in ~15 seconds via Safari or Chrome with zero app downloads and zero accounts, and visual 4-card briefings on the TV teach every game before Round 1. Because Whisoo intentionally includes no in-app text chat, all the scheming, bluffing, and dealmaking happens out loud across the real room — chaining fast 15-minute warmups into big hidden-role thrillers on one cumulative scoreboard that ends with the champion's sealed Winning Phrase flashing on TV.

**Product category:** Live TV + Smartphone Social-Strategy Party Game Platform (the "second-screen party game" shelf next to Jackbox, but built for bluffing, social deduction, and real-room mind games rather than trivia or joke-writing).

**Product type:** Browser-based multiplayer consumer & commercial event software (prepaid host-key access; no app install, no SaaS subscription).

**Live Game Library (8 Playable Games Today — verified in `src/games.js` & `public/games/*/engine.js`):**

| # | Game | Players | Duration | Core Loop & Social Feel |
|---|------|---------|----------|-------------------------|
| 1 | **Remove One** | 2+ (heats 2–8) | 15–30 min | Best 15-minute opener; zero eliminations. Play 2 number cards (1–8) face down, reveal both on TV, talk trash, then secretly keep 1. Matching numbers cancel out; lowest unique number wins points. |
| 2 | **Russian Roulette** | 3–12 (heats 3–8) | 15–30 min | Strategic rotating-cylinder deduction around a seated revolver (6+ alive = 2 live bullets; ≤5 alive = 1). Snake turns `#1→#N→#1` with 1 Open + 1 Secret move (Peek, Rotate, or Shift Bullet) plus silent extra moves bought with points before clockwise Host firing. |
| 3 | **The Virus Game** | 7+ (heats 7–12) | 45–120 min | Flagship hidden-role outbreak hunt. Citizens race to finish 2 cure missions or catch hidden Terrorists while infection jumps to adjacent seat numbers every round (eliminated in 2 rounds without antidote). Neutral Fanatic joins at 9+. |
| 4 | **Time Auction** | 2+ (no cap) | 15–35 min | Blind all-pay clock auction; zero eliminations. Everyone gets a private 5:00 clock on their phone and presses & holds to bid real seconds for 10–24 gemstone lots. Longest hold wins the gem; every burned second is gone forever, win or lose. |
| 5 | **Equation High-Low** | 2+ (heats 2–8) | 15–30 min | Math meets poker. 1 secret card + 3 open cards + math operators (`+`, `−`, `÷`, rare `×` and `√`). Bet poker-style across 2 streets, then build a formula closest to **20 (High)** or **1 (Low)** — or gamble on **Swing** to win both halves or zero. Live calculator runs on your phone as you tap. |
| 6 | **Hidden Word** | 2+ (heats 2–8) | 20–45 min | Round-robin AI word deduction. Clue-giver feeds one-word clues to a live AI similarity meter until hitting **95%+**, opening a simultaneous timed guessing window (+1 pt per right guess, speed doesn't matter). Stumping the room stacks `+2 → +4 → +6` bonuses. |
| 7 | **Rules Race** | 2+ (heats 2–8) | 20–35 min | Chaotic board race where every player secretly drafts a Personal Rule (shorter card rolls earlier). Roll `1, 1, 2, 3, Prison, Escape`; land on Office tiles to rewrite the public Group Rule (which overrides Personal Rules) and deduce rivals' hidden rules from sudden board jumps. |
| 8 | **Gem Black Market** | 8+ (heats 8–12) | 30–45 min | Forced-swap trading floor. Bid for turn order, pass Gems and explosive Bombs (`−6` / `−4`) in two snake passes, dump Bombs for `+3 pts`, pay `1–2 pts` to spy privately on 3 sealed Buyer slots, and multiply your final score by a secret partner revealed at the end. |

**Business model & pricing (verified in `src/billing.js`, `src/leads.js`, `public/terms.html`):**
- **Prepaid one-time host passes in USD** (excl. VAT/sales tax, calculated and remitted by **Gumroad** as Merchant of Record). **Zero subscriptions. Zero auto-renew. Only the host pays; guests always join free.**
- **Free Host Pass (First Night Free):** `$0` (email only, no card) · 1 single-use personal key · up to **10 players** · **12-hour room** · valid **14 days** from issue · all 8 games included. Timer only starts when the host opens a live room (can preview solo on TV first).
- **Game Night Pass:** `$5.99` one-time · 1 single-use key · up to **12 players** · 12-hour room · valid 180 days.
- **5-Night Bundle *(Most Popular / Best Value)*:** `$15.99` one-time (~`$3.20`/night) · **5 shareable single-use keys** · up to **12 players** each · 12-hour room · valid 365 days.
- **Big Party Pass:** `$19.99` one-time · 1 single-use key (personal, campus, or club) · up to **40 players** with automatic **Tournament Batches** · 24-hour room · valid 180 days.
- **Team & Offsite Pass:** `$69` one-time · 1 single-use commercial key · up to **40 players** · 24-hour room · valid 365 days · includes Tournament Batches, instant Gumroad PDF tax receipt, 60-minute Host Run-of-Show guide emailed instantly, and printable QR table cards.
- **Venue & Campus Season Pass:** `$99` one-time · **1 reusable commercial key** · **unlimited 40-player / 24-hour nights for 90 days** · commercial venue/campus license + PDF receipt + Tournament Batches + printable QR table cards.

**Remote Video-Call Status (Important Accuracy Guardrail):**
- Any remote group can screen-share the TV browser tab over Google Meet, Zoom, or Teams today while players use their phones.
- Native **Google Meet & Zoom Apps** embeds (`public/embed/meet`, `public/embed/zoom`, `public/zoom-docs.html`) are built in-repo and progressing toward public Marketplace rollout; on `whisoo.com`, native Remote Video-Call Play is currently positioned as **Coming Soon / Remote Beta waitlist** until Marketplace approvals are live.

---

## Target Audience

**Target segments (3 Primary ICPs + 1 Commercial Venue Expansion):**

1. **ICP 1 — Home Game-Night Hosts (B2C Core / High-Frequency Word-of-Mouth Engine)** *[Proxy Hypothesis: board-game, Jackbox, and social-deduction host communities]*
   - **Who:** Ages 22–38; the designated "group planner" who hosts Friday/Saturday nights, birthdays, Airbnb trips, or holiday dinners for 4–12 friends.
   - **Buyer tier:** Free Host Pass → **5-Night Bundle ($15.99)** or **Game Night Pass ($5.99)**; upgrades to **Big Party Pass ($19.99)** for birthdays/house parties.
   - **Primary use case:** Replacing awkward silence, worn-out trivia/joke games, or 45-minute board-game rule explanations with an electric 1–3 hour living-room game night where everyone stays locked in.

2. **ICP 2 — Campus, Dorm & Student Club Organizers (High-Volume Multi-Player Seeding)** *[Proxy Hypothesis: Residence Life RAs, student union officers, club social chairs]*
   - **Who:** Resident Assistants (RAs), Residence Life coordinators, Greek/club social chairs, orientation leads, and grad-school lounge hosts running socials for 12–40 students.
   - **Buyer tier:** Free Host Pass (test on dorm lounge TV) → **Big Party Pass ($19.99)** or **Venue & Campus Season Pass ($99 / 90 days)**.
   - **Primary use case:** Getting 15–40 mixed-familiarity students talking, laughing, and plotting within 2 minutes on a dorm lounge TV without buying $200 of physical board games that lose pieces.

3. **ICP 3 — Work Team, Offsite & Remote Social Leads (High-ARPU Commercial Engine)** *[Proxy Hypothesis: People Ops, Office Managers, Engineering/Product Leads, Startup Chiefs of Staff]*
   - **Who:** Team leads, People Ops / Workplace Experience managers, and offsite planners running quarterly offsites, conference-room socials, or distributed Meet/Zoom/Teams hangouts for 10–40 coworkers.
   - **Buyer tier:** Free Host Pass / Run-of-Show Kit → **Team & Offsite Pass ($69)** (expensable on corporate card with instant Gumroad PDF tax receipt; no procurement cycle) or **Venue & Campus Season Pass ($99)** for recurring office happy hours.
   - **Primary use case:** Delivering a smart, memorable 60-minute team social where quiet engineers and loud salespeople compete on equal footing — without paying $1,000–$2,500 for an external trivia vendor or inflicting cringey icebreakers.

4. **ICP 3B — Recurring Venues, Coliving & Meetup Hosts (High-Retention Repeat Hosts)** *[Proxy Hypothesis: board-game cafés, coliving lounges, Meetup organizers, social bars]*
   - **Who:** Hosts running weekly or bi-weekly group game nights for 15–40 rotating guests.
   - **Buyer tier:** **Venue & Campus Season Pass ($99 / 90 days unlimited nights)**.

**Primary use case (across all ICPs):** Turning a shared screen and the phones already in everyone's pockets into a tense, zero-prep, real-room bluffing and strategy night for 2 to 40 people.

**Jobs to be done (Functional / Emotional / Social):**
- **Functional job:** Launch a game everyone understands in under 60 seconds, with zero app downloads, zero rulebook homework, and automatic scorekeeping across the whole night.
- **Emotional job:** Feel the adrenaline of reading a friend's face, pulling off a secret double-cross, and hearing the whole room erupt when the TV flips the reveal — without the host sweating over whether the night will flop.
- **Social job (for the Host):** Look like the friend, RA, or manager who always brings the coolest, sharpest thing to the party — the night people are still arguing about in the group chat on Sunday morning.

**Specific scenarios:**
- Friday night around a living-room TV with 6–10 friends and drinks (start with 15-min *Remove One*, escalate to *Russian Roulette* or *The Virus Game*).
- Cabin/Airbnb weekend with 8–14 people where nobody packed board games.
- 30-person dorm floor social or club mixer using **Tournament Batches** (Quarterfinals → Semifinals → Grand Final) so nobody sits out bored.
- 60-minute company offsite or Friday afternoon conference-room social run from a laptop via HDMI with the emailed **Run-of-Show guide**.
- Distributed remote team social on Google Meet / Zoom / Teams (screen-sharing TV tab today; native Meet/Zoom app beta waitlist).

---

## Personas (B2B / Commercial & Campus Stakeholders)

*Provenance: Provisional personas derived from Whisoo's commercial differentiators (`$69` self-serve expensable pass, instant Gumroad PDF receipt, 60-min Run-of-Show, Tournament Batches up to 40p) and proxy competitor reviews (Jackbox, Kahoot, corporate event vendors). Replace with first-party interview quotes after 5+ calls per segment.*

| Persona | Role / Segment | Cares about | Challenge | Value we promise |
|---------|----------------|-------------|-----------|------------------|
| **The Group Planner** *(B2C Champion & Buyer)* | Friend-group host (22–38, 4–12 players) | Everyone actually getting off Instagram, playing together, and talking about the night after | Half the group refuses to download apps or sit through a 20-minute board-game rules lecture | QR join in 15s, TV teaches every game in 4 visual cards, 8 games on one scoreboard from $5.99 (or free first night). |
| **The Team Social Owner** *(B2B Champion & User)* | People Ops, Office Manager, Eng/Product Lead (12–40 coworkers) | Running a 60-minute offsite/Friday social that isn't childish, awkward, or expensive | Corporate event vendors cost $1,500+; trivia favors pop-culture extroverts; IT blocks downloads | Browser-only (zero installs), 60-min Run-of-Show emailed instantly, Tournament Batches for 40 people, $69 flat with instant PDF tax receipt. |
| **The Campus / Venue Organizer** *(Campus/Venue Buyer)* | RA, Student Activities Lead, Coliving / Café Host (15–40 rotating guests) | High participation with strangers, fast turnover, repeatable weekly programming on a tiny budget | Physical games lose cards and cap at 6–8 players; recurring SaaS subscriptions get rejected by student finance | Up to 40 players with Tournament Batches, reusable 90-day Season Pass ($99 one-time, no auto-renew), printable QR table cards. |
| **The Reluctant / Distracted Guest** *(End-User Influencer)* | Tired coworker, tipsy friend, or non-gamer at the table | Not looking dumb, not typing passwords, having fun within 2 minutes | Hates reading walls of rules, creating accounts, or getting eliminated in minute 3 and waiting 40 minutes | Zero login, private 1-tap phone prompts, non-elimination openers (*Remove One*, *Time Auction*, *Hidden Word*), and a secret Winning Phrase to chase. |
| **The Finance / IT Gatekeeper** *(B2B Financial & Technical Blocker)* | Finance approver / IT admin (when team size > 20) | No sneaky recurring SaaS subscriptions, valid tax receipt, no software installed on company laptops | Rejects recurring seat-based licenses and downloadable `.exe`/app-store installers | One-time `$69` charge below expense threshold, instant Gumroad VAT/tax PDF receipt, 100% browser-based with anonymous session cookies and no guest PII. |

---

## Problems & Pain Points

### The #1 Newcomer Comprehension Problem (Critical Conversion Diagnosis)

When someone who has **never watched social-strategy or mind-game reality TV** lands on `whisoo.com`, four specific comprehension gaps block them from converting:

1. **The "Mind-Games" Category Fog:** Without a familiar shelf anchor, the phrase *"mind-games"* sounds either intimidating (Mensa IQ tests, heavy math, chess-nerd territory), abstract (brain-training apps like Lumosity), or vaguely unsettling (psychological manipulation). Newcomers know *trivia*, *Jackbox comedy*, *poker*, and *Mafia/Werewolf* — they don't immediately know what a "live mind-game" feels like in a living room.
2. **Missing the Dual-Screen "Secret vs. Public" Mental Model:** Most visitors have never experienced asymmetric TV + phone gameplay. They either assume *"phones = everyone staring down silently at screens"* (the opposite of a good party) or *"TV party game = Jackbox typing funny captions."* Until they see **private info on your phone (a secret card, a secret peek, a hidden role) triggering a loud real-room bluff and a simultaneous TV reveal**, the product sounds like a tech gimmick instead of a social catalyst.
3. **The "After-Click Black Box" on "Claim a Free Host Pass":** A visitor browsing alone on Tuesday night hesitates to click because they imagine:
   - *"If I claim this now, does my 12-hour timer start counting down immediately while nobody is here?"*
   - *"Will I get trapped in a signup wizard, credit-card wall, or app download?"*
   - *"When Friday comes, will I have to study a rulebook and act like an awkward MC while 8 friends stare at me?"*
   - *(Note: Whisoo already solves every one of these in the product — 14-day key validity, timer only starts when a room opens, solo TV preview works first, 4-card visual TV briefings teach Round 1 automatically — so any lingering hesitation is purely a pre-click clarity gap.)*
4. **The Cognitive-Load Fear ("My friends are tired / tipsy / non-gamers"):** Listing complex mechanics upfront ("snake-order cylinder modification", "semantic embeddings", "blind all-pay clock auction") makes a newcomer think *"I'm too dumb for this"* or *"my friends will check out."*
   - **What makes a brand-new visitor instantly *feel* Whisoo in 5 seconds:** Experiencing **one concrete micro-dilemma with real-room dialogue** — seeing a friend bluff across the couch (*"Save yourself the trouble, I'm keeping 1"*), making a 1-tap choice on their phone, watching the TV flip everyone's cards at once, and seeing the room react (*"No way you called that!"*). Once they feel that **gasp → bluff → flip → laugh** loop, the entire platform clicks immediately.

*(Codebase Alignment Note for Downstream Stages: In `public/marketing.html`, the hero simulator's Channel 02 still simulates an older "Peek or Pass the Gun" mechanic whereas the live `russian-roulette` engine was upgraded to the 3–12 player rotating-cylinder deduction game; also static HTML fallbacks still say "7 live games" / "7-Game Cheat Sheet" before `/api/games` hydrates to 8. Downstream UX/copy stages should align these to the 8-game live reality.)*

### Core Customer Pain Points

**Core problem:** Hosting a genuinely memorable group game night (at home, in a dorm, or at a company offsite) currently forces hosts to choose between **low-effort games that feel shallow/repetitive** (trivia, drinking cards, stale joke prompts) and **deep strategy/deduction games that die in setup** (30-minute rulebook lectures, lost pieces, 6-player caps, mandatory app downloads, or moderator burnout).

**Why alternatives fall short:**
- **Trivia & quiz apps (Kahoot, Quizizz, pub trivia):** Reward whoever memorized random facts; quiet or non-trivia people check out; zero bluffing, alliances, or human drama.
- **Comedy/prompt TV games (Jackbox):** Hilarious the first two times, then repetitive; favors the 2 funniest writers in the room; requires buying a $30 pack per console/Steam install; no real strategic tension or cumulative season arc.
- **Mobile/PC social-deduction apps (Among Us):** Everyone stares down at their own screen running virtual avatars instead of reading faces across the room; requires every guest to install an app and manage updates.
- **Physical board & bluffing games (Secret Hitler, Werewolf, Coup, Catan):** $30–$60 per single box, 20–40 minutes of painful rules explanation, someone usually has to sit out as moderator (Werewolf/Mafia), hard cap at 6–10 players, and easy to misdeal or cheat accidentally.
- **Corporate team-building vendors:** Cost $1,000–$2,500+ per 60-minute session, require booking weeks ahead, and often feel forced or cheesy.

**What it costs them:**
- **Time & energy:** 30+ minutes killed teaching rules or troubleshooting app-store passwords while drinks get warm and momentum dies.
- **Money:** $30+ per physical board game or Jackbox pack (often played once), or $1,000+ for corporate event hosts.
- **Social capital:** Hosting a night that fizzles out into everyone scrolling TikTok on the couch, or running an offsite activity coworkers secretly dread.

**Emotional tension:**
- **Host dread:** *"What if nobody gets the rules, we waste 20 minutes setting up, and I look like I ruined Friday night?"*
- **Tech anxiety:** *"What if my phone dies mid-game, the Wi-Fi hiccups, or half the table has an old Android and can't install the app?"*
- **Inclusion fear:** *"What if half my friends aren't 'gamers' and feel stupid — or what if 18 people show up and 10 have to sit on the sidelines?"*

---

## Competitive Landscape

### Direct Competitors (Same TV + Phone Second-Screen Party Category)
- **Jackbox Party Packs** — Strong brand recognition and polished comedy, but falls short because it requires a console/Steam/Epic install ($25–$35 per pack), skews heavily toward comedy-writing extroverts rather than bluffing/strategy, caps most games at 8 players, and has no unified all-night scoreboard or 40-player tournament heats.
- **Kahoot / Quizizz / Crowdpurr** — Easy browser join and large room sizes, but falls short because they are single-mechanic trivia/polling tools: no secret hands, no bluffing, no real-room dealmaking, and strong "classroom / corporate webinar" baggage.

### Secondary Competitors (Different Format, Same Group-Fun / Deduction Job)
- **Among Us / Goose Goose Duck** — Nails hidden-role paranoia, but falls short for real-room gatherings because every player must download an app, stare down at their phone controlling a virtual character, and navigate updates/lobbies — killing eye contact and table banter.
- **Codenames Online / Spyfall / Gartic Phone (free web games)** — Free and browser-based, but fall short because they are single-mechanic games without a broadcast TV stage, studio audio, visual Round-1 onboarding, cumulative multi-game scoreboards, or 40-player tournament infrastructure.
- **Board Game Arena / Tabletopia** — Deep strategy library, but falls short because guests need accounts, interfaces are cluttered on phones, and learning curves are brutal for casual/mixed groups.

### Indirect Competitors (Conflicting Approach to Group Nights / Offsites)
- **Physical board & hidden-role boxes (Werewolf, Mafia, Coup, Secret Hitler, Catan)** — Tactile and familiar, but fall short due to $30–$60 cost per single game, 20–40 min rulebook setup, manual score/role tracking, moderator burnout (in Werewolf/Mafia, the host doesn't even get to play), and hard player caps (usually 6–10).
- **External corporate trivia / event facilitators** — Zero host prep, but fall short on cost ($1,000–$2,500/event), scheduling lead time, and stiff "forced fun" energy.
- **Doing nothing / casual drinks + YouTube / generic drinking card decks** — Zero friction, but falls short whenever a host wants an actual shared story and competitive arc that keeps the whole room engaged.

---

## Differentiation

**Key differentiators (capabilities alternatives lack):**
1. **True Real-Room Asymmetric Play (No In-App Chat by Design):** Private secrets live on phones; public drama erupts on the TV; zero text chat forces real eye contact, whispered couch alliances, and face-reading.
2. **8 Distinct Mind-Games on One Cumulative Evening Scoreboard:** Warm up with a 15-minute zero-elimination bluff (*Remove One*) and escalate into hidden-role outbreaks (*The Virus Game*), blind clock auctions (*Time Auction*), math-poker (*Equation High-Low*), AI word deduction (*Hidden Word*), or rotating-cylinder roulette (*Russian Roulette*) — all feeding one podium finale where the winner's secret **Winning Phrase** flashes on TV with confetti and studio music.
3. **Zero-Friction Guest Entry + Zero-Prep Host Onboarding:** 15-second QR scan in Safari/Chrome (no app store, no guest account, no guest payment) paired with 4-card visual flashcards on the TV and phone before Round 1 so the host never lectures from a manual.
4. **Scales Seamlessly from 2 to 40 Players:** Five games start at just 2 players (*Remove One*, *Time Auction*, *Equation High-Low*, *Hidden Word*, *Rules Race*), *Russian Roulette* starts at 3, flagship social-deduction games thrive at 7–8+ (*The Virus Game*, *Gem Black Market*), and built-in **Tournament Batches** auto-split 15–40 person parties or offsites into Quarterfinal → Semifinal → Grand Final heats.
5. **Prepaid, Zero-Subscription Economics:** One host buys a `$5.99` night pass (or `$15.99` for 5 shareable nights, `$69` for a 40-person corporate offsite, `$99` for 90 days unlimited at a venue). Guests never pay, and nobody forgets to cancel a monthly subscription.
6. **Live-Room Reliability Engineering:** Built-in **TV Pairing Lock** (4-digit approval blocks code-guessing hijacks), optional **4-digit Host Recovery PIN** (reclaim control from another phone if the host's battery dies mid-round), and anonymous device cookies so players keep their score on refresh/reconnect.

**How we do it differently:** Instead of turning phones into mini video-game consoles (which pulls eyes down) or trivia clickers (which rewards memorization), Whisoo uses the phone strictly as a **secret dossier** and the TV as a **broadcast director** that handles rules, timers, audio, and reveals automatically.

**Why that's better:** Hosts get the depth and unforgettable betrayal stories of heavy tabletop strategy games with the 60-second launch speed of a party app — and even the host gets to play instead of moderating.

**Why customers choose us:** Because for less than the price of a single drink (or 1/20th of a corporate event vendor), anyone can turn their existing TV and friends' phones into a full-evening game show that works for 4 people or 40.

---

## Objections & Anti-Personas

| Objection | Root Fear | Evidence-Backed Response |
|-----------|-----------|--------------------------|
| **"Do my friends need to download an app or create an account?"** | Momentum-killing app-store friction at the start of the party. | Never. Everyone points their camera at the QR code on your TV and plays inside Safari or Chrome in ~15 seconds. Zero app install, zero signup, zero password, and friends always play free. |
| **"Will this be too complicated for tired, tipsy, or non-gamer friends?"** | Looking foolish hosting a game nobody understands; 20-minute rules lecture. | You never read a rulebook aloud. Before Round 1, the TV runs 4 visual, plain-English briefing cards while private tips sit on every phone. Start with **Remove One** (pick 2 numbers, drop 1 — learned in 30 seconds) and work up from there. |
| **"What if I only have 2–5 friends — or what if 25–40 people show up?"** | Buying a pass that breaks for a small couch group or leaves people watching at a big party. | Five of the 8 games start at **2 players** (*Remove One*, *Time Auction*, *Equation High-Low*, *Hidden Word*, *Rules Race*) and *Russian Roulette* starts at **3**. For 15–40 people, built-in **Tournament Batches** automatically split the room into Quarterfinal → Semifinal → Grand Final heats. |
| **"Is this a sneaky subscription? Will I forget to cancel?"** | Subscription fatigue from SaaS & streaming services. | Zero subscriptions, zero auto-renew. Every pass is a one-time prepaid host key — from **$5.99** for a single night or **$15.99** for 5 shareable keys valid 12 months. Unused single-use keys have a 14-day refund window. |
| **"What happens right after I click 'Claim a Free Host Pass'? Does my timer start immediately?"** | Burning the free trial on a Tuesday afternoon when friends aren't coming until Saturday. | No. We email your 1-click host link in 10 seconds (no credit card). The key stays valid for **14 days** (up to 10 players, all 8 games), you can preview solo on your TV beforehand, and the 12-hour room timer only starts when you open your live game night. |
| **"Do we need a fancy Smart TV? What if we only have a laptop or projector?"** | Hardware incompatibility right as guests walk in. | Any big screen works: plug a laptop into your TV via HDMI, cast a Chrome tab via AirPlay/Chromecast, open the TV link in any smart TV browser, or run it on a conference-room projector or monitor. |
| **"What if my phone dies mid-game or someone hijacks our room?"** | Tech disaster ruining a tense final round. | Set a 4-digit **Host Recovery PIN** to reclaim full host control from any other phone or laptop in seconds without pausing the game. Built-in **TV Pairing Lock** prevents outsiders from ever hijacking your screen, and players auto-reconnect with scores intact. |
| **"Can we play remotely over Zoom, Google Meet, or Teams?"** | Distributed teams or long-distance friends wondering if they can play tonight. | Yes via screen-share today (put the TV view in a shared browser tab while everyone plays on their phones). Dedicated native Google Meet & Zoom Apps integrations are in active beta — join the Remote Beta list on `whisoo.com` for early access. |
| **"Are these just nerdy math games?"** | Non-math guests feeling intimidated after seeing *Equation High-Low*. | No — 7 of the 8 games use zero math equations (bluffing cards, spinning revolver deduction, hidden-role outbreak hunt, holding a button to bid time, AI word clues, chaotic board rules, secret gem swaps). Even in *Equation High-Low*, your phone calculates your formula live as you tap. |

**Anti-personas (Who is NOT a good fit):**
- **Solo gamers looking for single-player puzzles or online matchmaking with strangers:** Whisoo has no public lobby matchmaking and no in-app text chat — it requires a real group talking out loud (in person or on voice/video).
- **Zero-talk, phones-down-only traditionalists:** People who ban all screens from game night on principle won't enjoy a TV + phone hybrid, even though Whisoo keeps eyes up and hands off keyboards.
- **Pure trivia or crude party-card seekers:** Groups who only want fast-fire pop-culture trivia or Cards Against Humanity–style shock humor (without any bluffing, deduction, or reading the room) are better served by Kahoot or Jackbox.
- **People seeking free-forever ad-supported games for commercial events:** Whisoo charges prepaid host passes (no ads, no guest data harvesting) and requires commercial passes (`$69` / `$99`) for company offsites and venues.

---

## Switching Dynamics (JTBD Four Forces)

*Provenance: Synthesized from product architecture and proxy reviews of Jackbox, board games, and corporate social tools.*

- **Push (Frustrations driving hosts away from current solutions):**
  - Spending 30 minutes teaching board-game rules while half the room checks their phones.
  - Playing the same Jackbox trivia/quip prompts for the fifth time until everyone stops laughing.
  - Having 10–30 people at a party or offsite when physical games cap at 6–8 players.
  - Getting stuck as the Werewolf/Mafia moderator who never gets to play.
  - Paying $1,500+ for an awkward virtual/offsite corporate trivia vendor.
- **Pull (What attracts them to Whisoo):**
  - Instant 15-second QR join with zero guest app installs or accounts.
  - High-stakes social tension (bluffing, secret peeks, whispered deals, dramatic TV reveals) that feels like starring in a studio strategy show.
  - 8 varied games on one continuous evening scoreboard ending with a confetti Victory Podium and the winner's secret Winning Phrase.
  - Risk-free First Night Free Pass (10 players, 14 days, no card) and honest `$5.99–$15.99` one-time pricing (or `$69` expensable corporate pass with Run-of-Show).
- **Habit (What keeps them stuck with current approach):**
  - Already owning Jackbox on a Switch/PS5 or a closet full of board games they know by heart.
  - Defaulting to casual drinks + music because introducing a new game feels like social risk for the host.
  - Corporate teams repeating the same monthly trivia deck because nobody wants to research a replacement.
- **Anxiety (What worries them about switching to Whisoo):**
  - *"Will it be too complicated to explain to my group?"*
  - *"Will my free pass expire before Friday if I claim it right now?"*
  - *"Will HDMI/casting to my TV be annoying, or will Wi-Fi glitches ruin the night?"*
  - *"Will my friends think it's weird that we're playing a browser game on the TV?"*

---

## Customer Language

*Provenance: Extracted from live product copy (`public/marketing.html`, `public/js/shared/flashcards.js`, `src/email-templates.js`) and proxy social-deduction/party-game host phrasing. Mark real host interview quotes here as they arrive.*

**How they describe the problem (proxy verbatims):**
- *"I love social deduction games, but I'm so tired of spending 30 minutes explaining rules to people who aren't listening."*
- *"Half my friends refuse to download another app just to play one game."*
- *"We played Jackbox to death — we want something where you actually have to read people and bluff."*
- *"Every time we have 12+ people over, half the room has to sit out and watch."*
- *"Our team offsite needs an hour of actual fun that isn't cringey icebreakers or a $2,000 trivia host."*

**How they describe the Whisoo emotional moments (real-room triggers to mirror in copy):**
- **The Bluff:** *"Save yourself the trouble, I'm keeping 1."*
- **The Secret Peek & Paranoia:** *"Wait… why are you smiling? Did you just peek?!"*
- **The Reveal Gasp:** *"No way you actually called that. Who plays a 1?!"*
- **The Table-Wide Deal:** *"I swear I don't have the bomb — swap with Leo, not me."*
- **The Winning Phrase Finale:** *"Wait, what did Maya write two hours ago?" → "Stop trusting me just because I poured your drink." → "I knew it. Rematch right now."*

**Words & phrases to use:**
- Plain physical scenes: *"across the couch"*, *"around the table"*, *"loud rooms"*, *"read their face"*, *"whisper a deal"*, *"flip the reveal on TV"*.
- Concrete zero-friction facts: *"scan a QR code"*, *"15 seconds"*, *"Safari or Chrome"*, *"zero app install"*, *"friends play free"*, *"no auto-renew"*, *"timer only starts when you open a room"*.
- Visceral game verbs: *"bluff"*, *"peek"*, *"bid"*, *"swap"*, *"betray"*, *"call their bluff"*, *"outsmart"*, *"dump the bomb"*, *"crown the night"*.

**Words & phrases to avoid:**
- **Any third-party TV show trademarks or studio names** (strict legal & trademark hygiene — never claim affiliation or use third-party show titles in public copy, ads, emails, or landing pages; use *"broadcast social-strategy shows"* or *"studio mind-games"* instead).
- **Abstract SaaS/AI jargon:** *"gamified engagement platform"*, *"seamless"*, *"synergy"*, *"leverage AI"*, *"unlock next-level entertainment"*, *"cutting-edge"*.
- **Intimidating academic/rulebook jargon in top-of-funnel copy:** *"semantic embeddings"*, *"blind all-pay auction mechanics"*, *"asymmetric information architecture"*, *"snake-order cylinder modification"* (translate to *"AI closeness meter"*, *"hold your phone to bid seconds"*, *"secret hand on your phone, big reveal on TV"*, *"peek, spin, or slide bullets in secret"*).
- **Hype/AI tells:** *"It's not just a game, it's an experience"*, *"No downloads, no accounts, no hassle"* (avoid formulaic triads), *"revolutionize game night"*.

**Glossary of Whisoo terms:**

| Term | Meaning |
|------|---------|
| **Host Pass / Host Key** | A prepaid one-time (or 90-day reusable Venue) access key that lets one host open a live Whisoo room; guests never need one. |
| **TV Stage** | The shared big screen (TV, projector, laptop, or shared call tab) displaying QR join, visual briefings, timers, public boards, reveals, and studio audio. |
| **Private Hand / Phone Deck** | Each player's browser controller on their smartphone holding secret cards, hidden roles, private peeks, or Hold-to-Bid clocks. |
| **Winning Phrase** | A secret boast or trash-talk line every player seals when joining; it flashes onto the TV with confetti and victory music if they win the night. |
| **Tournament Batches** | Automatic heat splitting (Quarterfinals → Semifinals → Grand Final) for 15–40 player rooms so big parties and offsites stay fast and inclusive. |
| **TV Pairing Lock** | 4-digit host screen approval / private TV link that stops strangers from guessing a room code and hijacking your TV. |
| **Host Recovery PIN** | Optional 4-digit PIN set at room creation so the host can reclaim full control from another phone or laptop if their battery dies mid-game. |
| **Run-of-Show Kit** | The 60-minute timed facilitation guide + printable QR table cards included with Team & Offsite passes (and preview lead kits). |

---

## Brand Values

*Derived strictly from what Whisoo has already built, published in `public/terms.html`, or deliberately refused in code.*

**1. Eyes up, not thumbs down.**  
Whisoo keeps your phone to a quick secret glance so the real game happens across the table with voices, poker faces, and loud reveals.  
*Costs us:* We deliberately refuse to build in-app text chat, emoji spam walls, or solo online matchmaking — giving up daily solo engagement metrics to protect real-room energy.

**2. Only the host pays; nobody subscribes.**  
You buy a pass for the nights you actually host, and every friend who scans into your room plays free with zero accounts and zero auto-renewals.  
*Costs us:* We give up recurring SaaS MRR, guest-account email harvesting, and "forgot to cancel" breakage revenue.

**3. Sixty seconds to Round 1, zero homework.**  
You should never have to read a rulebook aloud or spend 20 minutes troubleshooting app installs before the first bluff lands.  
*Costs us:* We build and maintain custom 4-card plain-English visual flashcards, interactive phone guides, and zero-login browser sync for every single game we ship instead of shipping faster with text-only manuals.

**4. Built to survive real living rooms.**  
Dead phone batteries, shaky Wi-Fi, 25 unexpected guests, and random pranksters shouldn't crash the climax of your night.  
*Costs us:* Engineering time spent on unsexy reliability infrastructure (Recovery PINs, TV Pairing Locks, state snapshots, anonymous reconnect cookies, and Tournament Batches) instead of flashy vanity features.

**5. Plain deals, no fine-print traps.**  
We state exact player caps, exact prices in USD with VAT shown upfront at checkout, and refund unused keys or broken nights without hoops.  
*Costs us:* Higher refund exposure and less urgency-hack conversion tricks, traded for long-term host trust and word-of-mouth referrals.

**Where each one is enforced:**
1. *No in-app chat architecture:* Verified across all 8 game engines (`public/games/*/engine.js`) and `docs/WHISOO-PRODUCT-BRIEF.md`.
2. *Prepaid non-recurring keys & free guests:* Verified in `src/billing.js` (`reusable: false` on personal/team keys; zero subscription endpoints) and `public/terms.html` Section 1.
3. *Zero-prep visual onboarding & zero-login browser join:* Verified in `public/js/shared/flashcards.js` (32 custom visual flashcards across all 8 games) and `public/js/phone.js` (anonymous `dp_user` cookie).
4. *Living-room fault tolerance:* Verified in `public/js/host.js` (Host Recovery PIN, TV Pairing Lock, Tournament Batches, auto-reconnect state revisioning).
5. *Fair pricing & refund policy:* Verified in `public/terms.html` Sections 1–2 (14-day unused key refunds, technical interruption replacement/refund guarantee, transparent Gumroad VAT notice).

---

## Brand Voice

*Grounded in live copy from `public/marketing.html`, `public/js/shared/flashcards.js`, `src/email-templates.js`, and `public/terms.html`.*

| Attribute | Means | Doesn't mean | Example line from live codebase |
|-----------|-------|--------------|---------------------------------|
| **Stage-director sharp** | Crisp, broadcast-cue rhythm; sets a visual scene in few words (TV vs. phone, couch vs. screen) | Theatrical cheese, exclamation-mark hype, or movie-trailer clichés | *"Secret alliances on your phones. Big reveals on TV."* (`marketing.html`) |
| **Grade-4 plainspoken** | Short concrete verbs and numbers; explains clever mechanics so anyone gets it in 15 seconds | Dumbed-down baby talk or academic game-theory jargon | *"Pick two, then drop one. If two players keep the same number, both cancel out."* (`flashcards.js`) |
| **Conspiratorial, human warmth** | Sounds like a sharp friend setting up the best night of the month — knows the exact joy of catching a bluff | Snarky, exclusionary, or lecturing the host | *"Stop trusting me just because I poured your drink."* (`marketing.js`) |
| **Straight-shooter on money & logistics** | Exact dollars, player limits, timers, and refund rules stated calmly with zero asterisks | Legalistic coldness or salesy scarcity urgency | *"Claim a free pass. Timer only starts when you open a room."* (`marketing.html`) |

**Tone by context:**
- **Landing page & launches:** Crisp, visual, kinetic — lead with the real-room tension and exact specs (8 games, 15s QR join, $5.99).
- **In-game TV & phone UI / flashcards:** Ultra-short, scannable, zero ambiguity — every screen tells you what's public, what's private, and your next tap.
- **Support & refunds:** Calm, first-line ownership, zero hoops (*"Email your order receipt and we'll send a fresh replacement key or refund — no hoops."*).
- **Errors & reconnects:** One plain sentence on what happened, one action to fix it (no jokes when a live room is stalled).
- **B2B / Offsite & Campus outbound:** Peer-to-peer operator tone — focus on 60-minute Run-of-Show, zero installs, 40-player Tournament Batches, and instant `$69` PDF tax receipt.
- **Social / short-form video:** Let real table reactions carry the hook (the gasp, the bluff, the Winning Phrase reveal) — never sound like a corporate ad.

**Terms we own:** *Whisoo*, *TV Stage*, *Private Hand*, *Winning Phrase*, *Host Pass*, *Tournament Batches*, *TV Pairing Lock*, *Host Recovery PIN*.

**Never use (and why):**
- **Third-party TV show titles** — Trademark and non-affiliation legal risk (`public/terms.html` Section 6).
- **"Seamless" / "Revolutionary" / "Next-level"** — Generic AI/SaaS filler that hides concrete facts.
- **"Platform for engagement" / "Icebreaker"** — Smells like mandatory HR webinars and kills B2C/B2B excitement alike.
- **"Subscription" (except to say "zero subscriptions")** — Whisoo is strictly prepaid passes.
- **"Free" without specifying "Free First Night (up to 10 players)" or "Friends join free"** — Prevents confusion when hosts see paid passes.

---

## Proof Points

**Verified Product Metrics & Capabilities (Safe to Cite Today):**
- **8 live playable games** in one browser room (ranging from 15-min openers to 120-min social-deduction thrillers).
- **~15-second QR join** on Safari & Chrome with **0 app downloads** and **0 guest accounts**.
- **2 to 40 players** supported natively (with automatic **Tournament Batches** for large rooms).
- **32 custom visual onboarding flashcards** (4 per game) built directly into TV & phones.
- **Free First Night Pass:** up to **10 players**, **14-day validity**, **12-hour room**, **no credit card**.
- **Paid passes from $5.99** (~`$3.20`/night in the 5-Night Bundle); **commercial 40-player offsite pass at $69** (~1/20th the cost of typical external event facilitators); **90-day unlimited Venue Season Pass at $99**.

**Customers & Logos:** *None published yet — early-stage bootstrapped launch. Do not fabricate logos or counts.*

**Testimonials:** *None collected yet — add verbatim host & guest quotes after first 10 real game nights and post-night follow-up emails (`trialPostNightFollowupEmail`).*

**Value themes & factual proof:**

| Theme | Proof (Codebase-Verified) |
|-------|---------------------------|
| **Zero-friction setup** | Browser-only QR scan in Safari/Chrome; anonymous `dp_user` cookie; no app-store download or guest signup. |
| **Zero-homework hosting** | 4-card visual flashcards per game on TV + phone (`flashcards.js`) plus 60-minute Run-of-Show emailed for Team passes. |
| **Works for any group size** | 5 games start at 2 players, 1 at 3, 2 at 7–8+; Tournament Batches scale up to 40 players seamlessly. |
| **No subscription lock-in** | One-time prepaid Gumroad host keys (`src/billing.js`), 14-day unused-key refund policy (`public/terms.html`). |
| **Live-night reliability** | TV Pairing Lock, 4-digit Host Recovery PIN, automatic socket reconnect with state revisioning. |

---

## Goals

**Business goal:** Build a self-sustaining, word-of-mouth growth loop where hosts try Whisoo risk-free (Free Host Pass), blow their group's minds on Night 1 (turning 8–40 guests in the room into future hosts via the Victory Podium guest capture), and convert into prepaid **5-Night Bundles ($15.99)**, **Big Party Passes ($19.99)**, **Team & Offsite Passes ($69)**, and **Venue Season Passes ($99)**.

**Key conversion actions (ordered by funnel stage):**
1. **Primary (Cold B2C / Unsure Newcomer):** Interact with the Hero TV+Phone micro-round → **Claim a Free Host Pass** (email only, 14-day validity, zero card).
2. **Primary (High-Intent B2C / Ready Tonight):** Buy **5-Night Bundle ($15.99)**, **Game Night Pass ($5.99)**, or **Big Party Pass ($19.99)** via Gumroad.
3. **Primary (B2B / Campus / Venue):** Request **60-min Run-of-Show Kit + TV Preview Pass** or buy **Team & Offsite Pass ($69)** / **Venue Season Pass ($99)**.
4. **Secondary (Not Hosting This Week / Remote):** Join the **Cheat Sheet / Later Host** capture or **Remote Video-Call Beta** waitlist.
5. **Activation Milestone (Critical):** Host actually opens their first live room with ≥2 real players within 14 days of claiming a Free Host Pass (preventing unredeemed trial decay).

**Current metrics:** *Tracked live in first-party SQLite analytics at `/admin#analytics` (page views, UTMs, scroll depth, simulator interactions, trial opens/claims, buy clicks). Baseline conversion benchmarks to be logged in Learnings once live traffic sample reaches ≥500 visitors per arm.*

---

## Research Gaps & Validation Priorities

*Per `customer-research` guardrails, close these gaps before locking major positioning pivots:*
1. **5–10 Post-Night Host Interviews (Mode 3):** Talk to the first hosts who redeem a Free Host Pass. Ask what almost stopped them from claiming, which game they started with, what confused their group in Minute 1, and what made the room loudest.
2. **Newcomer 5-Second Comprehension Test:** Show `whisoo.com` to 5 people who have never watched mind-game reality TV. Measure whether they can explain (a) what Whisoo is, (b) what happens after clicking "Claim Free Host Pass," and (c) whether they'd trust it with non-gamer friends.
3. **Trial-to-Room-Open Drop-off Audit:** Track what % of Free Host Pass email claims actually open a room within 14 days (and whether solo TV preview increases Night-1 completion).
4. **Segment Revenue Mix:** Validate whether B2C (`$15.99` 5-Night Bundle), Campus/Party (`$19.99` / `$99`), or Work Offsites (`$69`) produces the highest conversion × referral velocity.

---

## Learnings
*Decisions and tested lessons. Newest first. Keep it to about 20 active entries.*

| Date | Learning | Evidence | Applies to | Status |
|------|----------|----------|------------|--------|
| 2026-12-30 | Live catalog has 8 games (`Equation High-Low` shipped; `Russian Roulette` upgraded to 3–12p rotating-cylinder strategy), so all copy, cheat sheets, and simulator scenarios must reflect 8 live games and the current Roulette rules rather than legacy 7-game / "Pass the Gun" references. | Codebase audit of `src/games.js`, `public/games/russian-roulette/engine.js`, `public/marketing.html`, `public/js/marketing.js`. | Landing page, CRO, copywriting, email templates | active |
| 2026-12-30 | Never reference third-party reality TV show trademarks in any public-facing copy, ads, or landing pages; use "broadcast social-strategy shows" or plain living-room scenarios instead. | Legal hygiene & non-affiliation policy in `public/terms.html` Section 6. | All marketing skills | active |
| 2026-12-30 | Never hardcode game counts ("8 games") in static landing-page headlines or pass bullets because catalog size changes; use evergreen copy ("Every game, one scoreboard", "Every game included") and hydrate live counts dynamically (`All (N)`) from `/api/games`. | Founder directive during landing-page revamp (`feat/landing-ux-revamp`). | Landing page, pricing, copywriting | active |
| 2026-12-30 | Follow `docs/MEETING-APPS-LAUNCH-UPDATES.md` as Google Meet, Zoom, and Microsoft Teams clear Marketplace review (order-agnostic Waves 0→3, outline install links only, strict vendor brand compliance, optional `/api/embed/config` env auto-flip). | Meeting Apps Launch Playbook authored by Journey Architect + Conversion Copywriter. | Landing page, GTM, marketplace listings | active |

---

## Changelog
*Newest first. One line per revision: what changed and why.*
- v1.1 (2026-12-30) — Added evergreen game-count rule and cross-referenced `docs/MEETING-APPS-LAUNCH-UPDATES.md` for Google Meet, Zoom, and Microsoft Teams approval rollouts.
- v1 (2026-12-30) — Initial product marketing & customer research context synthesized from live codebase (8 games, 5 paid pass tiers + Free Host Pass, ICPs, Newcomer Comprehension diagnosis, objections, competitive landscape, brand values, and brand voice).
