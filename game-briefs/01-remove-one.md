# Remove One — S2 · Death Room Day 1 (implemented)

| | |
|---|---|
| **Season** | The Devil's Plan: Death Room S2 (2025), Day 1 prison match |
| **Players** | 7 in the show (3–8) → **8–12** here |
| **Tier** | B in the show → adapted for 8–12; **implemented** |
| **Status** | **Implemented** — `public/games/remove-one/` |
| **Duration** | ~15–30 min (6 / 12 / 18 rounds) |
| **Files** | `engine.js`, `content.js`, `player.js`, `player.css`, `tv.js`, `tv.css`, `bot.js` (admin test-bench brain); tests in `test/remove-one-engine.test.js`; integration in `test/platform-socket.test.js`; browser QA `scripts/qa-remove-one.mjs` + `scripts/qa-test-bench.mjs` (screenshots in `qa/`) |

## Show rules (faithful core)
- Every player has one card of each number **1–8**.
- **Each round, step 1 — play two:** every player secretly plays **two available cards face down**. When everyone has locked in, all pairs are revealed.
- **Step 2 — keep one:** after seeing the whole table, each player secretly **keeps one of their two cards** and returns the other. Kept cards are revealed together.
- **Winning:** any number kept by 2+ players is **void**. The **lowest unique kept number** wins: its owner scores that number in points **+ 1 victory mark**. If every kept number is void, nobody scores.
- **Card economy:** the kept card is **used up** until the deck resets; the returned card is **on hold for the next round**, then comes back. All 8 cards return after **rounds 6, 12 and 18** (every 6). In the 6th round of a cycle only two cards remain — the play is forced.
- **Checkpoints every 3 rounds:** tally = points scored since the previous checkpoint **+ 1 per victory mark held**. The highest tally is **Safe** and leaves the game in the show (earns a benefit here). Ties: more marks → most recent round win → lower pre-game draw. Round points reset; marks stay.
- **Final (show):** when 3 players remain, a 6-round finale decides 1st (a Piece), 2nd (safe) and 3rd (eliminated). Total rounds in the show = 3 × (players − 3) + 6.

## Party adaptation (what we implemented)
- **No eliminations:** every player plays all rounds; the show's "Safe" exit becomes a **+2 bonus toward the final score** for winning each checkpoint.
- **Pre-game draw** becomes the platform's dealing phase: each phone taps to draw a **secret tie-break number** (1–N); lower draw wins ties.
- **Final score** = card points + victory marks + **2 per checkpoint title**. Ties: more marks → most recent round win → lower pre-game draw (deterministic total order).
- **Game-night points payout by final rank:** 1st **+4**, 2nd **+2**, 3rd **+1**, second-last **−1**, last **−2**, everyone else 0. A checkpoint title is worth +2 in the ranking score, not direct session points.
- **Options (`optionDefs`):** `cycles` (default 3 → 18 rounds; choices 1/2/3 cycles = 6/12/18 rounds), `playSeconds` (default 180; 90/120/180/240), `keepSeconds` (default 90; 40/60/90/120). Result pause is fixed at 6 s (`RESULT_MS`).
- **Timeouts / force:** if the play timer expires (or host presses endRound) the two lowest available cards are auto-played; if the keep timer expires the lower of the two played cards is kept.
- **Host:** pause/resume clock, force-resolve the current step (`endRound`: play → keep → result → next round), generic live panel fed by `publicView.host` (stats, feed, live roster, hints).

## Engine sketch (as built)
- State: `players[id] = { draw, cards[1..8]: {status: available|used|held, heldRound}, marks, segmentPoints, cardPoints, checkpoints, lastWinRound }`, `round`, `totalRounds`, `step: idle|play|keep|result|ended`, `pendingPlay`, `pendingKeep`, `roundState`, `lastRound`, `rounds[]`, `events[]`, `timer`, `durations`.
- Actions: `{ type:'play', cards:[a,b] }` (two distinct available cards; state is private until all submit), `{ type:'keep', card:n }` (one of your two played cards; private until all submit). The last submission resolves the step immediately.
- Events (public): `round_started`, `cards_revealed` (all pairs), `round_resolved` (kept cards, void/valid numbers, winner, checkpoint, deckReset), `game_over`.
- Result: `{ winner:'champion', winnerId, winnerName, winnerLabel, headline, subline, reason:'highest_score', round, totalRounds, points, players[{ id, name, rank, draw, score, cardPoints, marks, checkpoints, points, detail, team }] }`.
- Redaction: `publicView` never includes pending plays/keeps or draw numbers; `playerView` adds your cards, available cards, own pending choices, keep options and the `you` summary.
- Exports for tests: `meta, createGame, beginRound1, handleAction, handleHostAction, onTimer, isEnded, publicView, playerView, payoutFor, scoreOf, availableCards, DECK, CHECKPOINT_BONUS, POINTS_PAYOUT, RESULT_MS, MIN_PLAYERS, MAX_PLAYERS`.

## Screens
- **Phone:** The Draw (tap card → secret draw number); play step (8-card hand with in hand / used / on hold states, pick 2, lock in, progress); keep step (your two cards, all pairs on the table, choose one, progress); round result step (kept chips highlighted win/void, checkpoint card, deck-reset note, next-round countdown); standings sheet; rules overlay; final standings with per-player score breakdown and game-point delta.
- **TV:** the draw grid; dashboard (round x/y, step chip, timer, 4 stat tiles, centre panel per step — locked-in count / revealed pairs grid / round result, announcements feed, live standings with score = card pts + marks + 2 × checkpoint titles); reveal queue (round banner, all pairs face up, kept cards with void/win + checkpoint/deck-reset banners); final standings with payout deltas; waiting-room rules carousel (`waitingSlides`).

## Rules copy (single source in `content.js`)
Idea; card economy (returned card sits out one round; deck resets rounds 6/12/18; forced two-card round 6); checkpoints (tally = segment points + marks; champion +2; tie-breaks); final score & payout; timeout defaults.

## Test checklist (all passing)
- `test/remove-one-engine.test.js`: meta/options; setup validation; play/keep validation + privacy; duplicates void, lowest unique wins; all-void round; held one round then returns; round-6 forced pair + deck reset; checkpoint tally/tie-breaks (marks → recent win → draw) + segment reset; timeouts; host pause/resume/force; final ranking payout table; 12-player game; dealing/playing view redaction; host feed.
- `test/platform-socket.test.js`: full game over sockets (draw, play, keep, host force-resolve rounds 2–6), settlement across two games in one session (session scores accumulate), endSession final ranking on host/TV/phones with finalPlace, join/start blocked in final state, closeSession message.
- `scripts/qa-remove-one.mjs`: real browser flow (landing shelf → admin → host → TV → 8 phones → Remove One → draw → round 1 via UI → host force finish → ended screens → waiting room scores → End session final ranking → close); screenshots in `qa/remove-one/`.

## Edge cases / notes for maintainers
- A player's held card from round R is released at the start of round R+2 (`heldRound <= round - 2`); deck reset at round 6 clears every card status.
- Checkpoint tally counts **all marks held** (marks are never spent); `segmentPoints` resets after each checkpoint.
- Tie-break `lastWinRound`: null never-won players sort last; `draw` is unique 1..N so the comparator is total.
- `state.roundMs` is updated each step (play / keep / result) so the platform progress ring is accurate.
- Result `players[0].team = 'champion'` + `result.winner = 'champion'` lets the platform credit a "win" to the champion.

## Sources
- [The Devil's Plan S2 — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S2 guide](https://games.einverne.info/guides/the-devils-plan-2)
- [Einverne — One Out / Remove One rules](https://games.einverne.info/en/g/one-out/rules)
- [Dexerto — S2 match results](https://www.dexerto.com/tv-movies/the-devils-plan-season-2-winners-eliminations-match-results-3190302/)
- [tradergod/DevilsPlan — S2 index](https://github.com/tradergod/DevilsPlan)
