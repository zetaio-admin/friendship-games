# Treasure Island — S2 · Day 4

| | |
|---|---|
| **Season** | The Devil's Plan: Death Room S2 (2025), Day 4 main match |
| **Players** | 8 in the show → **8** (exactly — perfect for 8-player nights) |
| **Tier** | A |
| **Priority** | 8 |
| **Effort** | M |
| **Suggested id** | `treasure-island` |

## Premise
An auction-and-routing treasure hunt: players buy arrow pieces at auction, then lay them head-to-tail across a 9×9 island to open clue boxes for points. The route to the treasure chest is hidden among the clues — and whoever finds it can rob another player.

## Show rules (per the S2 episode summaries)
- **Board:** 9×9 island grid with fences, water, walls and 10 clue boxes.
- **Auction:** players bid for directional arrow cards / hook pieces that become their route-building inventory (verify the exact auction format and counts from the episode).
- **Routes:** starting from the start point, join arrows head-to-tail to reach clue boxes. Opening a box **first** gives its original point value; some boxes give clues towards the treasure chest.
- **Penalty:** finishing with **≤ 20 points** incurs a Piece penalty.
- **Treasure:** finding the treasure chest lets the finder **steal 4 Pieces** (from the leader / per the show's rule — verify target).
- **End:** the game ends when the treasure chest is found or after at most 9 rounds.

## Party adaptation
- Exactly 8 players (8–12 if we adapt the board; keep 8 as `minPlayers: 8, maxPlayers: 8`? The platform supports min/max; an 8-player session is required — document that for sessions with 9+ this game is unavailable).
- TV renders the 9×9 island at full size; phones show your arrow inventory and let you pick/place the next arrow head-to-tail (highlight legal next cells on the TV / phone mini-map); auctions are secret bid inputs with a countdown.
- `optionDefs`: `rounds` (max 9), `auctionSeconds` (20–40), `placementSeconds`.
- Timeouts: no bid = pass; no placement in time = auto-place the first legal arrow if one exists, else pass.
- Payout: by final score ranking (or by show: map final points + treasure steal into deltas) — suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**, plus the show's ≤20-point penalty folded into the final score used for ranking. Decide whether the "treasure steal" affects game-night points directly or only the in-game ranking (simpler: in-game score only, then rank payout).

## TV / phone split
- **TV:** the 9×9 island, all routes in player colours, auctions (lots + winning bids), opened clue boxes with point values, clue card reveals, the treasure chest reveal, live scores + penalty line.
- **Phone:** your arrow cards, bid input, legal placement choices, clue notes, your score.

## Engine sketch
- State: `grid` (walls/water/fences, start, 10 boxes with values + clue flags, treasure cell), `routes[playerId]` (cells + directions), `inventory[playerId]` (arrow counts), `scores`, `phase: 'auction' | 'place' | 'ended'`, `round`, `events`, timer.
- Actions: `{ type:'bid', amount, arrowType? }`, `{ type:'place_arrow', direction, fromCell }` (head-to-tail from the route's open end; validate against map obstacles), `{ type:'open_box', boxId }` (if route reaches it).
- Host `endRound` advances a stalled auction/placement; pause/resume.
- Result: final scores incl. penalty; treasure finder gets steal applied (in-game); payout by ranking; `players[{ id, name, rank, score, boxesOpened, points }]`; `headline`.
- Redaction: treasure cell and clue contents server-only until opened/revealed; other players' unplaced inventory secret; routes public.

## Build notes
- Board authoring: ship 2–3 handcrafted 9×9 maps (walls/water/start/boxes/treasure) rather than generating, so routes are solvable and clues meaningful.
- Arrow placement needs clear legal-move hints; server must validate every move (the map + occupied cells).
- Verify auction format, arrow counts, box values, clue contents and penalty wording from the transcript before coding.

## Test checklist
- Map obstacles & arrow chaining legality; box opening first-come scoring; clue reveal privacy; auction resolution; penalty & treasure steal math; round cap ending; payout; redaction of treasure/clues; socket test with 8 players; browser QA on the island.

## Sources
- [The Devil's Plan: Death Room — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S2 guide](https://games.einverne.info/guides/the-devils-plan-2)
- [Dexerto — S2 match results](https://www.dexerto.com/tv-movies/the-devils-plan-season-2-winners-eliminations-match-results-3190302/)
- [tradergod/DevilsPlan — S2 index](https://github.com/tradergod/DevilsPlan)
