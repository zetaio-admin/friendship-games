# Game briefs — Devil's Plan Party / Friendship Games

Research + build briefs for every game from *The Devil's Plan* (S1 2023, S2 *Death Room* 2025, S3 *Dead Again* 2026) that fits this platform's game-night format:

**Filter**
1. **8+ players** can play at the same time (or a small, explicit scaling tweak).
2. **Individual points** are gained or lost (Pieces in the show → game-night points here).
3. **Only a TV + individual phones** are needed — no boards, cards, dice, pens or props (all of it rendered on the shared TV and private phones).
4. **Buildable as a game module** on this repo and deployable on Vercel with the existing session/socket/KV stack.

The full list of excluded games and the reason for each is in [`_excluded.md`](./_excluded.md). The same shortlist with **season + episode** positions is in [`SUGGESTIONS.md`](./SUGGESTIONS.md) for easy fact-checking.

---

## Status & index

| # | Game | Season | Players (show → target) | Tier | Status | Effort |
|---|---|---|---:|---|---|---|
| 00 | [The Virus Game](./00-virus-game.md) | S1 · Day 1 | 12 → 7+ | A | **Implemented** | — |
| 01 | [Remove One](./01-remove-one.md) | S2 · Death Room Day 1 | 7 → 2+ | B→A | **Implemented** | — |
| 02 | [Either Or](./02-either-or.md) | S3 · Day 1 | 16 | A | Brief | S–M |
| 03 | [Secret Number](./03-secret-number.md) | S1 · Day 3 | 11–12 | A | Brief | M |
| 04 | [Mystery Exchange](./04-mystery-exchange.md) | S3 · Day 2 | 12 | A | Brief | M |
| 05 | [Rules Race](./05-rules-race.md) | S1 · Day 2 | 12 | A | **Implemented** | — |
| 06 | [Laying Grass](./06-laying-grass.md) | S1 · Day 5 (+ S3 variant) | 9 · 16 | A | Brief | M–L / M |
| 07 | [Hidden Word](./07-hidden-word.md) | S3 · Day 5 (Ep 11) | 6 → 2+ | B | **Implemented** | — |
| 08 | [Zoo](./08-zoo.md) | S1 · Day 4 | 9 | A | Brief | M–L |
| 09 | [Treasure Island](./09-treasure-island.md) | S2 · Day 4 | 8 | A | Brief | M |
| 10 | [Unknown](./10-unknown.md) | S2 · Day 2 | 12 | A | Brief | M |
| 11 | [Halloween Monster](./11-halloween-monster.md) | S2 · Day 3 | 11 | A | Brief | M–L |
| 12 | [Auction Bingo](./12-auction-bingo.md) | S3 · Day 4 | 7 → 8–12 | B | Brief | S–M |
| 13 | [Time Auction](./13-time-auction.md) | S2 · Death Room Day 2 | 6 → 2+ | B→A | **Implemented** | — |
| 14 | [Doubt and Bet](./14-doubt-and-bet.md) | S2 · Day 6 | 4 → 8+ | B | Brief | M |
| 15 | [Equation High-Low](./15-equation-high-low.md) | S1 · Day 6 | 7 → 8+ | B | Brief | M |
| 16 | [Gem Black Market](./16-gem-black-market.md) | S3 · Day 3 | 9 → 8+ | A | **Implemented** | — |
| 17 | [Crooked Cops](./17-crooked-cops.md) | S2 · Day 1 | 14 | A | Brief | L |
| 18 | [Russian Roulette](./18-russian-roulette.md) | S3 · Ep 5 (prison match) | 6 → 2+ | B | Brief | M |

**Tier A** = played with 8+ players in the show. **Tier B** = TV + phones + points fit perfectly, but the show used fewer than 8 players; each brief includes the scaling tweak.

**Effort** is a rough estimate for one coding agent: S–M = quick, M = medium, L = flagship.

### Recommended build order (after Virus + Remove One)
1. **Either Or** (S–M) — the most Jackbox-native format: pure TV + phones, 16 players, vote-and-reveal.
2. **Secret Number** (M) — 12-player deduction + negotiation; phones hide numbers and tickets perfectly.
3. **Mystery Exchange** (M) — 12-player hidden-rule market; great TV board, simple phone trade pad.
4. **Laying Grass / Lay the Grass** (M–L) — shared board on TV, tile placement on phones; the S3 114-cell variant is the lighter build.
5. **Rules Race** (M) — chaotic dice race; use a curated rule-card pool instead of the show's free-text rules.
6. **Hidden Word** (S–M) — AI similarity word game; needs an embeddings API and two tables (or rotating setters) for 8+.
7. **Zoo**, **Treasure Island**, **Unknown** (M–L, M, M) — auction/grid/board games.
8. **Auction Bingo** (S–M) — cheap scalable filler (Time Auction shipped ✅).
9. **Halloween Monster**, **Doubt and Bet**, **Equation High-Low** (M–L) — medium-complexity.
10. **Gem Black Market** (shipped ✅) and **Crooked Cops** (L) — heavy flagships for when the shelf wants depth.
11. **Russian Roulette** (M) — S3 prison push-your-luck deduction; scales around a player-count chamber ring.

---

## Platform contract (what every brief's "Engine sketch" refers to)

One folder per game: `public/games/<id>/` — `engine.js`, `player.js`, `player.css`, `tv.js`, `tv.css`, optional `content.js`. Register the engine in `src/games.js`; it then appears on the landing page, host picker, TV, phones, admin and `/api/games` automatically. See the root `README.md` ("Adding another game") for the full contract.

- **Engine** (pure, JSON-serializable state): `meta` (`id, title, tagline, description, minPlayers, maxPlayers, playersLabel, durationLabel, accent, optionDefs`), `createGame({players, options, now})`, `beginRound1(state, now)`, `handleAction(state, playerId, action, now)`, `handleHostAction(state, action, now)` (`pause | resume | endRound`), `onTimer(state, now)`, `isEnded(state)`, `publicView(state, ctx)`, `playerView(state, playerId, ctx)`.
- **Phases** are platform-driven: `dealing` (each phone calls `game:draw`; host `revealAll` / `beginRound1`) → `playing` → `ended`. `state.round`, `state.roundMs`, `state.timer = { endsAt, remainingMs, paused }` drive the host/TV clocks.
- **Settlement**: when `state.ended` and `state.result` exist, the platform settles **once**:
  - `result.points = { [playerId]: delta }` — added to each player's **game-night score** (starts at the session's `startingPoints` on join) and to their all-time profile total.
  - `result.players` — must include `{ id, name, points }`; optional `team`, `rank`, `score`, `detail`, `breakdown`, `number`, `role`, `alive`.
  - `result.winner`, `result.reason`, plus optional `winnerLabel`, `headline`, `subline` for the host history / result banners. Team-style wins increment `user.wins` when `row.team` matches `result.winner` (`citizen`/`citizens`, `terrorist`/`terrorists`) or when `row.team === 'champion' && result.winner === 'champion'` (solo-winner style, as in Remove One).
- **Host dashboard genericity**: a game **without** a `host` block renders the Virus-tailored host panel. A game that returns `publicView(...).host = { hint?, stepLabel, stats:[{label,value}], feed:[{tone,text}], roster:[{rank,name,right,sub}] }` gets the generic live panel, generic dealing hint and generic ended panel (headline/subline, rank/name/detail/points rows). Private state must never appear in `publicView` or the `host` block.
- **Views**: `publicView(state, ctx)` is TV-safe (no secrets); `playerView(state, playerId, ctx)` returns only that player's private data. `ctx = { phase, drawn?, drawnCount, totalPlayers, now }`.
- **Phone module**: `{ mount(root, ctx), update(payload, skewMs), unmount(), closeOverlays?(), showRules?(opts) }` with `ctx = { send(action), draw(), leave(), toast(msg, kind), haptic(pattern) }`. The shell handles join, waiting room, spectator mode and lobby transitions.
- **TV module**: `{ mount(root, ctx), update({ room, view, serverNow }), unmount(), waitingSlides?({ memberCount }) }` with `ctx = { sound, apiBase, closeRoom }`. Public data only. Reuse `public/js/tv-sound.js` helpers where useful.
- **Vercel**: no extra build step. Anything long-running (websockets, room timers) fits the existing single Function + Socket.IO setup; call external APIs (e.g. embeddings for Hidden Word) from engine/route code with env vars set in Vercel.
- **Admin test bench (optional but recommended):** add `public/games/<id>/bot.js` exporting `actions(view, ctx)` where `view` is the player's private `playerView` (same as a phone — never hidden state) and `ctx = { round, rng? }`; return candidate actions in priority order (the platform trial-validates them with `handleAction`). Register the brain in `src/bots.js` (`getBot(id)` / `hasBot(id)`) and listGameMetas advertises `bots: true`, so the admin Game test bench can spin up a sandbox room with at least the game minimum number of auto-playing bots — no phones needed — and the host/TV can watch the game play itself. Shipped games (Virus, Remove One, Hidden Word, Rules Race, Gem Black Market, Time Auction) all include one as a reference.

## Session model (how points fit a game night)

- A **session = one game night**: players join with the session code/QR and **start at the session's `startingPoints`** (default from platform settings). Their game-night score is tracked per session (`session.scores`); all-time profile points keep accumulating separately.
- The **host decides which games to play and in what order**, dynamically between games — there is no fixed playlist. `setGameSetup` / `startGame` accept any registered game; `meta.minPlayers/maxPlayers` are validated against the current roster.
- Every finished game settles its `result.points` deltas into the session scores and the session history.
- When the host clicks **End session**, the **final ranking is revealed** on the host dashboard, TV and every phone — highest game-night score wins (equal scores share the rank / tie for first). The host can **Return to lobby** (undo) or **Close session** (disconnect everyone; the closing message names the winner(s)). No new joins or games while the final reveal is showing.
- Host controls while a game runs: pause/resume the clock, force-resolve the current step (`endRound`), and return everyone to the waiting room once ended.

## Conventions used in these briefs

- "Pieces" = the show's point currency; here everything pays out in **game-night points** through `result.points`.
- Suggested payout tables use the same shape as Remove One: **1st +4, 2nd +2, 3rd +1, second-last −1, last −2, everyone else 0** (adjust per game in the engine; keep it documented in the in-game rules copy and in the brief).
- Each brief ends with a **test checklist** (engine unit tests + a socket integration test where useful). Engine rules must be deterministic given `now`/`rng` so `node --test` stays reliable.
- S3 rule notes come from episode recaps/transcripts (the season is recent); double-check exact numbers before coding anything marked "verify".

## Sources
- [The Devil's Plan — Wikipedia (S1)](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [tradergod/DevilsPlan — S1–S3 game index](https://github.com/tradergod/DevilsPlan)
- [Einverne guides — S1](https://games.einverne.info/guides/the-devils-plan-1) · [S2](https://games.einverne.info/guides/the-devils-plan-2) · [S3](https://games.einverne.info/guides/the-devils-plan-3)
- [魔鬼的計謀2 — Chinese Wikipedia](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%802) · [魔鬼的計謀3](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%803)
- [Dexerto — S2 match results](https://www.dexerto.com/tv-movies/the-devils-plan-season-2-winners-eliminations-match-results-3190302/) · [Dexerto — S1 games explained](https://www.dexerto.com/tv-movies/the-devils-plan-games-explained-2310672/)
- [S03E11 transcript — Hidden Word](https://scrapsfromtheloft.com/tv-series/the-devils-plan-s03e11-episode-11-transcript/)
- [S01E05 transcript — Secret Number](https://www.springfieldspringfield.co.uk/view_episode_scripts.php?episode=s01e05&tv-show=the-devils-plan-2023)
- [games.einverne.info — One Out / Remove One rules](https://games.einverne.info/en/g/one-out/rules)
