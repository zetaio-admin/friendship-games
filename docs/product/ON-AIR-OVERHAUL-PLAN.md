# Whisoo — Complete `ON-AIR STUDIO` Overhaul Plan (`0.0.1.*`)

> Synthesized from three deep `ui-ux-critic` audits covering all core shells, Admin Console, Legal/Error pages, and all 6 playable games across Host, TV, and Phone — strictly enforcing [DESIGN-PRINCIPLES.md](./DESIGN-PRINCIPLES.md) and preserving 100% of socket/engine contracts & all 279 tests.

---

## Unified `ON-AIR STUDIO` Token System
- **Surfaces:** `#0C0B0A` Soundstage Obsidian · `#161412` Control Deck Charcoal · `#1E1B18` Raised Deck · `#F4EFE4` Studio Chalk (tactile cards, QR plates, mini ticket strips)
- **Signals:** `#E6A83A` Studio Brass (primary CTA / active focus / 1st podium) · `#E03C31` Tally Crimson (`ON AIR`, danger, Terrorist, Bombs) · `#34D399` / `#2FB37E` Signal Green (strictly semantic: live connected, Cure safe, Time Auction bid-open lamp) · `#7BA7D9` Broadcast Steel-Blue (Officer / info) · `#C88A4B` Burnished Copper (3rd podium / Fanatic) · `#9B9286` Tungsten Grey (secondary copy & 1px hairlines `rgba(244,239,228,0.13)`)
- **Typography (loaded via Google Fonts across every HTML entrypoint):** `Barlow Condensed` (700/800 display) · `Hanken Grotesk` (400–700 UI) · `JetBrains Mono` (500/700 `tabular-nums`)
- **Brand Mark (`public/icons/whisoo.svg`):** Retire the violet gradient square → Matte Obsidian square with subtle warm-chalk inner frame, geometric Chalk `W`, and top-right Tally Crimson `ON AIR` dot.

---

## Phase 1 — Foundation, Core Shells, Host Deck, Admin Console & Legal/Error Pages
1. **Shared Foundation (`kit.css`, `whisoo.svg`, `manifest.webmanifest`, `reveal.js`, all HTML heads):**
   - Remap `kit.css` `:root` to `ON-AIR STUDIO` tokens while keeping all legacy variable aliases & `.big-reveal` / `.slide-card` / `.rules-overlay` contracts intact.
   - Load `Barlow Condensed` + `Hanken Grotesk` + `JetBrains Mono` in `host.html`, `admin.html`, `play.html`, `tv.html`, `privacy.html`, `terms.html`, `404.html`, `500.html`; update `theme-color` to `#0C0B0A`.
   - Swap `tv.js` canvas dust & `reveal.js` confetti from purple/blue to warm tungsten/brass/chalk/crimson.
2. **Host Dashboard (`/host` — Broadcast Producer Deck):**
   - Load `kit.css` before `dash.css`; strip purple radial washes, purple gradients, and hardcoded skull `☠` icon.
   - Create screen: bold `Barlow Condensed` Chalk heading, mini **Warm-Chalk Admission Ticket** pass strip, matte `#161412` create form, solid Studio Brass CTA.
   - Live deck: crisp `JetBrains Mono` join code (no glow), Brass priority **TV Pairing Lock** alert banner, recessed obsidian live-clock telemetry bar, strictly ONE solid Brass primary action per state, clean Brass-accented Final Podium.
3. **Admin Console (`/admin` — Broadcast Operations Console):**
   - Replace rounded gradient cards with a single 4-column 1px-ruled KPI telemetry rail, flush Brass-underlined section tabs, 1px-ruled ledger rows (sessions, creation keys, players, games, bot test bench), matte slide-over drill-down drawer, and crisp monospace bot log terminal.
4. **TV Shell (`/tv`) & Phone Shell (`/play`):**
   - **TV:** Matte obsidian stage (remove purple blobs), blinking crimson `ON AIR` tally bug, Warm-Chalk QR/Pairing & Lobby Admission boards, Brass-railed Briefing guide, dramatic Brass/Chalk/Copper Victory Podium with framed Winning Phrase plaque.
   - **Phone:** Pure matte obsidian ground, crimson `ON AIR` topbar dot, decluttered calm `"Waiting…"` lobby (never duplicating TV roster/leaderboard), crisp Brass primary actions, matte reconnect pill (crimson only when offline).
5. **Legal & Error Pages (`/privacy`, `/terms`, `/404`, `/500`):**
   - Strip every remaining `#080a10` / `#121726` / `#9a8cff` accent and `Whisoo Games` suffix; unify with `ON-AIR STUDIO` obsidian/chalk/brass and `whisoo.svg` while keeping 404 room-code jump & 500 `/api/health` auto-probe intact.

---

## Phase 2 — Strategy & Deduction Games (The Virus Game · Remove One · Gem Black Market)
1. **The Virus Game (`public/games/virus/`):**
   - Purge purple particles (`tv.js`), purple CSS overrides, and Journalist `#9a8cff` (`content.js` → Studio Brass `#E6A83A`).
   - **TV:** Fold `NOW ON STAGE` into top chrome so **THE CIRCLE owns ~70% of stage height**; crisp Chalk medallions for alive players vs unmistakably faint/hollow obsidian rings (`opacity: 0.28–0.42`) for dead players; right-side round-grouped Public Log + 2 Cure tally lamps; ultra-subtle obsidian whisper slips for secret actions vs Brass target-only role-guess slips.
   - **Phone:** Add client-local **Tap-to-Veil privacy cover** on `hero-card` so neighbors can't shoulder-surf your role; drop duplicate TV announcements fold from `Table` tab; turn `My Card` into a scannable Role Dossier + highlighted Whisper/Secrecy Tips card with secondary prose collapsed.
   - **Host:** Tighten Virus live panel with 1-line pacing cue, 8-player Round 7 cap badge, and faint eliminated chips.
2. **Remove One (`public/games/remove-one/`):**
   - Purge all purple washes and heavy shadows.
   - **TV:** Narrow standings rail & fold `NOW ON STAGE` into top bar; expand `.keep-pairs` to **70–80% center stage** with portrait **Studio Chalk playing cards**; scale Step 3 `.ro-kept-grid` dynamically via `pairsLayout()` with crimson `VOID` stamps & Brass winner frame; tighten `cards_revealed` splash so it hands straight into the giant flip wave.
   - **Phone:** Collapse `<details class="ro-table">` by default during `Keep One` (eyes up on TV!); upgrade `LOCK_ICON` face-down sealed cards to matte obsidian + etched brass padlock; slim top header so `1–8` hand + Brass `LOCK IN` CTA fit without scroll; add concise Strategy Tips card.
   - **Host:** Add concise `waitingNames` straggler cue to `host.hint` in `engine.js`.
3. **Gem Black Market (`public/games/gem-black-market/`):**
   - Eliminate casino-yellow `#fbbf24` gradients, neon glows, purple accents, and diagonal hazard stripes; unify TV & Phone gem cards onto **matte obsidian collector slabs** (`Diamond` Ice Chalk, `Gold` Studio Brass, `Silver` Pewter, `Copper` Bronze, `Bomb` Charred Crimson).
   - **TV:** Cut Swap view from 6 competing modules to 3 clear zones (Turn Callout → 55% Vault Table Buyers' Slot & Trash → Seats Row) + 2-card right rail (`Secret Manitto` seal + latest-first Floor Log); dim no-match hands on Reveal so winners pop; add 3-beat staggered Manitto Unmasked final reveal.
   - **Phone:** Add client-local **Tap-to-Peek privacy veil** on `YOUR CARD` and `YOUR PEEKS` (critical anti-peep fix!); collapse `Bid Roster`, `Peek Panel` (on your turn), and `All Hands` (on reveal) into `<details>` drawers so the active Swap/Bid job owns the screen.
   - **Host:** Replace static `"Buyers: 3 hidden"` / `"Trash: Hidden"` with `Round`, `Pass`, `On Clock`, `Peek Cost`, and crisp `stepLabel`.

---

## Phase 3 — Word, Board & Auction Games (Hidden Word · Rules Race · Time Auction)
1. **Hidden Word (`public/games/hidden-word/`):**
   - **Real Bugs Fixed:** Add missing `host.hint` + `Best clue` stat in `engine.js` (stops Host Dashboard falling back to Remove One's copy!); fix hardcoded `"5-min"` TV footer to read actual `v.durations?.clue`.
   - **TV:** Replace passive donut with a **full-width horizontal 95% Semantic Proximity Thermometer** (`0% → 70% Brass → 90% Crimson Siren → 95% Breach Gate`) + 2-col ranked Clue Ladder + `X/20` pip meter; add Public Word Log to bottom of right rail.
   - **Phone:** Add tap/hold privacy shutter on Setter `.hw-secret` and Guesser locked `.hw-locked-guesses`; pin Top 3 clues above Guesser input; keep Setter rapid-fire clue pad anchored in thumb zone.
2. **Rules Race (`public/games/rules-race/`):**
   - Fix malformed CSS trapped inside `@media (max-width: 360px)` in `player.css`; purge all purple washes & purple full-screen rule blast (→ Obsidian + Brass Breaking Rule Banner).
   - **TV:** Delete redundant `.rr-dice-panel` below board (frees ~65px for perimeter track); elevate **large faint Brass Office & Signal-Green Finish watermarks**; add 420ms Finish-tile arrival beat *before* Finish modal fires (Action First, Drama Second); group right-rail Public Log by `raceRound` with Active Group Rule pinned top.
   - **Phone:** Reorder `Tile HUD → Secret Personal Rule (with 1-tap Hide/Peek shutter) → Primary Action Hero (ROLL THE DIE) → Compact Group Rule below`.
   - **Host:** Trim verbose `host.hint` paragraphs to 1-line cues and surface `[PRISON]` / `[SKIP]` badges in `roster[].right`.
3. **Time Auction (`public/games/time-auction/`):**
   - Purge casino gold-coin glare & dead legacy hold-indicator CSS.
   - **TV:** Replace wasted 50% blank participant grid with a **70% Museum-Vault Gemstone Pedestal** (giant faceted gem + crisp `TYPE × KARAT = PTS` equation + wide **Green `BIDDING WINDOW OPEN` Signal Lamp** with zero hold-time leaks) + compact neutral seated roster ribbon; replace `"The rules in ten seconds"` rail box with a **Lot-by-Lot Public Auction Log**.
   - **Phone:** Replace casino hold bar with a matte obsidian-and-brass **Broadcast Hold-to-Bid Plunger** (depresses cleanly to active ON-AIR state without leaking elapsed seconds); add tap-to-peek mask on `.ta-locked-card` so neighbors can't read `"14.2s held"` before the lot closes; split `VAULT` sheet into `Still in Vault` vs `Already Auctioned` (strictly keeping auction order hidden!).
   - **Host:** Reverse `hostFeed` to latest-first and replace redundant `Phase` stat with `Vault left (lots · pts)`.

---

## Phase 4 — Final Cross-Surface Playwright QA, `ui-ux-critic` Sign-Off & Release
- Run full 279-test suite (`npm test`).
- Run Playwright visual captures across `/host`, `/admin`, `/tv`, `/play`, `/privacy`, `/terms`, `/404`, `/500`, AND live bot-driven TV + Phone captures of all 6 games.
- Run final `ui-ux-critic` visual review on rendered screenshots, fix any rough edges, bump `sw.js` cache, commit & tag `0.0.1.<hash>`, and push!
