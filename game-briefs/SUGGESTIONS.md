# Suitable games — full suggestion table (with season & episode)

This is the research shortlist from the first pass, re-checked with broadcast positions so you can verify each game against the episodes. Only games that passed all four filters are listed:

1. **8+ players** can play together (or a small, documented scaling tweak).
2. **Individual points** are gained or lost.
3. **TV + individual phones only** — no boards, cards, dice, pens or other props.
4. **Buildable** as a game module on this repo and deployable on Vercel.

Each row links to its brief in this folder; the excluded games and reasons are in [`_excluded.md`](./_excluded.md).

> **Episode accuracy:** S1 episode numbers come from per-episode game listings (high confidence). S2/S3 numbers are reconstructed from recaps and transcripts — main matches usually run across two adjacent episodes (`≈`), and finale / hidden-stage placements are approximate. S3 (*Dead Again*, 2026) aired Nov 10 / 17 / 24, 2026 (14 episodes).

---

## Master table — suitable games

| # | Game | Season | Day | Episode(s) | Show players → target | Tier | Status | Effort |
|---|---|---|---|---|---:|---|---|---|
| 00 | [The Virus Game](./00-virus-game.md) | S1 (2023) | Day 1 | Ep 1–2 | 12 → 7+ | A | **Implemented** | — |
| 01 | [Remove One](./01-remove-one.md) | S2 *Death Room* (2025) | Day 1 (prison match) | Ep 1–2 | 7 → 2+ | B→A | **Implemented** | — |
| 07 | [Hidden Word](./07-hidden-word.md) | S3 *Dead Again* (2026) | Day 5 | Ep 11 | 6 → 2+ (rotating setters) | B | **Implemented** | — |
| 02 | [Either Or](./02-either-or.md) | S3 *Dead Again* | Day 1 | Ep 1 | 16 | A | Brief | S–M |
| 03 | [Secret Number](./03-secret-number.md) | S1 | Day 3 | Ep 5–6 | 11–12 | A | Brief | M |
| 04 | [Mystery Exchange](./04-mystery-exchange.md) | S3 *Dead Again* | Day 2 | Ep 4 | 12 | A | Brief | M |
| 05 | [Rules Race](./05-rules-race.md) | S1 | Day 2 | Ep 3–4 | 12 | A | Brief | M |
| 06 | [Laying Grass](./06-laying-grass.md) | S1 (+ S3 variant) | Day 5 | S1 Ep 9–10 · S3 variant see brief | 9 · 16 | A | Brief | M–L / M |
| 08 | [Zoo](./08-zoo.md) | S1 | Day 4 | Ep 7–8 | 9 | A | Brief | M–L |
| 09 | [Treasure Island](./09-treasure-island.md) | S2 *Death Room* | Day 4 | Ep 7–8 ≈ | 8 | A | Brief | M |
| 10 | [Unknown](./10-unknown.md) | S2 *Death Room* | Day 2 | Ep 3–4 ≈ | 12 | A | Brief | M |
| 11 | [Halloween Monster](./11-halloween-monster.md) | S2 *Death Room* | Day 3 | Ep 5–6 ≈ | 11 | A | Brief | M–L |
| 12 | [Auction Bingo](./12-auction-bingo.md) | S3 *Dead Again* | Day 4 | Ep 9 | 7 → 8–12 | B | Brief | S–M |
| 13 | [Time Auction](./13-time-auction.md) | S2 *Death Room* | Day 2 (prison match) | Ep 3–4 ≈ | 6 → 2+ (no upper limit) | B→A | **Implemented** | — |
| 14 | [Doubt and Bet](./14-doubt-and-bet.md) | S2 *Death Room* | Day 6 | Ep 11–12 ≈ | 4 → 8+ | B | Brief | M |
| 15 | [Equation High-Low](./15-equation-high-low.md) | S1 | Day 6 | Ep 11–12 | 7 → 8+ | B | Brief | M |
| 16 | [Gem Black Market](./16-gem-black-market.md) | S3 *Dead Again* | Day 3 | Ep 7 | 9 | A | Brief | M–L |
| 17 | [Crooked Cops](./17-crooked-cops.md) | S2 *Death Room* | Day 1 | Ep 1–2 ≈ | 14 | A | Brief | L |
| 18 | [Russian Roulette](./18-russian-roulette.md) | S3 *Dead Again* (2026) | Prison match | Ep 5 | 6 → 2+ | B | Brief | M |

**Tier A** = the show played it with 8+ players. **Tier B** = TV + phones + points fit perfectly, but the show used fewer than 8 players; every brief includes the scaling tweak.

**Effort** is a rough estimate for one coding agent: S–M = quick, M = medium, L = flagship.

### Implemented in this repo
- **The Virus Game** — `public/games/virus/` (S1 Day 1, original platform game).
- **Remove One** — `public/games/remove-one/` (S2 Day 1, 2+ players, game-night points, admin test bench bots).
- **Hidden Word** — `public/games/hidden-word/` (S3 Day 5, Ep 11, 2+ players, AI similarity scoring with percentile calibration + keyless WordNet fallback; see below).
- **Time Auction** — `public/games/time-auction/` (S2 Day 2, 2+ players, blind all-pay hold-to-bid time auctions; see the brief).

---

## Episode index — where each suitable game aired

### Season 1 (2023, 12 episodes)
| Day | Episode(s) | Main match | Side / other games |
|---|---|---|---|
| Day 1 | Ep 1–2 | **The Virus Game** | Cooperative Puzzle |
| Day 2 | Ep 3–4 | **Rules Race** | Fragments of Memory |
| Day 3 | Ep 5–6 | **Secret Number** | Word Tower |
| Day 4 | Ep 7–8 | **Zoo** | Scale Game |
| Day 5 | Ep 9–10 | **Laying Grass** | Montage |
| Day 6 | Ep 11–12 | **Equation High-Low** | Four-Player 3-in-a-Row |
| Final | end of S1 | Nine Men's Morris, Hexagon, Dice Poker | — |
| Hidden stage | — | Blind Gomoku | — |

### Season 2 — *Death Room* (2025, ~12 episodes)
| Day | Episode(s) | Main match(es) | Notes |
|---|---|---|---|
| Day 1 | Ep 1–2 ≈ | **Crooked Cops** + **Remove One** | Remove One is the prison match |
| Day 2 | Ep 3–4 ≈ | **Unknown** + **Time Auction** | Time Auction is the prison match |
| Day 3 | Ep 5–6 ≈ | **Halloween Monster** + Sniper Hold'em | |
| Day 4 | Ep 7–8 ≈ | **Treasure Island** + Triple Dice | |
| Day 5 | Ep 9–10 ≈ | Balance Mancala + Wall Go | |
| Day 6 | Ep 11–12 ≈ | **Doubt and Bet** + Equation Pyramid | |
| Final | Ep 12 ≈ | Big or Small, Bagh-Chal, Question and Truth | |
| Hidden stages | — | Knight's Tour, Find the Key | |

### Season 3 — *Dead Again* (2026, 14 episodes)
| Day / Episode | Main match | Exiles / side notes |
|---|---|---|
| Day 1 · Ep 1 | **Either Or** | — |
| Ep 2 | Heavy 13 | prison match |
| Ep 3 | hidden stage | — |
| Ep 4 | **Mystery Exchange** | — |
| Ep 5 | [Russian Roulette](./18-russian-roulette.md) | prison match |
| Ep 6 | exiles | Piece Puzzle / Spot the Difference |
| Ep 7 | **Gem Black Market** | Secret Code (exile) |
| Ep 8 | Piggy Bank | Loop Fence (exile) |
| Ep 9 | **Auction Bingo** | — |
| Ep 10 | Wall Go II | Symmetrical Puzzle (exile) |
| Day 5 · Ep 11 | **Hidden Word** + Tower of Equations | World Flags / Point Gomoku (exile) |
| Day 6 · ≈ Ep 13 | Hits, Stay | — |
| Final · Ep 14 | Card Janggi, Colour Link, Equation Traffic Light | Divine Test / God's Trial |

---

## Why the three Tier-B scaling tweaks work
- **Remove One** (show: 7): same rules with 2+ players — everyone plays every round; payout by final rank.
- **Hidden Word** (show: 6): one shared table with **rotating setters**. Each turn one player is the setter and everyone else guesses; the setter order follows the pre-game draw. Turn count is configurable (3–12); after the setter order wraps (round 2+), all points double.
- **Time Auction** (show: 6): unchanged for 2+ — budgets are independent and private, so the lot count and bid/reveal clocks are the only pacing limits.
- **Russian Roulette** (show: 6): chambers = players, bullets = max(1, ceil(N/3)), trigger at ceil(N/2) exhausted players — 6 players reproduces the show's 6 chambers / 2 bullets / 3 exhausted threshold.
- **Auction Bingo / Doubt and Bet / Equation High-Low**: see each brief for the specific tweak.

## Excluded
Games that did **not** pass the filters (physical props, team-only, no individual points, <8 players without a clean scale, or not a game) are listed in [`_excluded.md`](./_excluded.md) with a one-line reason each.

## Sources
- [The Devil's Plan (S1) — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [tradergod/DevilsPlan — S1–S3 game index](https://github.com/tradergod/DevilsPlan)
- [Einverne guides — S1](https://games.einverne.info/guides/the-devils-plan-1) · [S2](https://games.einverne.info/guides/the-devils-plan-2) · [S3](https://games.einverne.info/guides/the-devils-plan-3)
- [魔鬼的計謀2 — Chinese Wikipedia](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%802) · [魔鬼的計謀3](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%803)
- [Dexerto — S2 match results](https://www.dexerto.com/tv-movies/the-devils-plan-season-2-winners-eliminations-match-results-3190302/) · [Dexerto — S1 games explained](https://www.dexerto.com/tv-movies/the-devils-plan-games-explained-2310672/)
- [S03E11 transcript — Hidden Word](https://scrapsfromtheloft.com/tv-series/the-devils-plan-s03e11-episode-11-transcript/)
