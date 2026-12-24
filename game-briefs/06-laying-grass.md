# Laying Grass (S1) / Lay the Grass (S3 variant) — S1 · Day 5

| | |
|---|---|
| **Season** | S1 (2023) Day 5 main match · S3 (2026) Day 1 subgame "Lay the Grass" / Turf Grab |
| **Players** | S1: 9 in the show → **8–12**. S3 variant: 16 → **8–16** |
| **Tier** | A |
| **Priority** | 5 (prefer the S3 114-cell variant first — lighter build) |
| **Effort** | M–L (S1 30×30 territory game) · M (S3 114-cell placement puzzle) |
| **Suggested id** | `laying-grass` |

## Premise
A spatial territory game: players grow connected patches of grass on a huge shared board, dodging each other's borders and enclosing special squares. The largest square you complete decides whether you gain or lose Pieces.

## Show rules — S1 Laying Grass
- **Board:** 30×30 grid; a queue of polyomino tiles is visible in advance.
- **Placing:** on your turn take the next tile from the queue; a new piece must share an **edge** with your own territory and must **not touch any opponent's territory by an edge**. (First tile: anywhere / a starting rule.)
- **Swap tickets** let you skip the queued piece (limited uses).
- **Special squares:** enclosing key squares in your territory gives a reward action (e.g., steal/block — check episode detail for exact reward set).
- **Scoring:** compare each player's **largest completed square**: **5×5 is neutral**; larger squares gain Pieces; smaller squares lose Pieces (exact table to verify from the episode).

## Show rules — S3 variant "Lay the Grass / Turf Grab" (inside Either Or)
- **114-cell park**, 7 tile types.
- Players choose numbered turf tiles and place them **in ascending order** into the park (reverse-order placement): when a tile is placed successfully, its number is scored; high numbers may no longer fit, so timing matters.

## Party adaptation
- **S1 version:** TV renders the 30×30 board (zoom + pan or fit); phone shows the incoming tile, rotate/swap controls and tap-to-confirm placement (or pick a coordinate row/col; show a ghost preview on TV). Turn queue with per-turn timer; timeout auto-skips or places the tile at the first legal spot (documented default). 8–12 players — keep the queue moving; `optionDefs`: `boardSize` (15×15 quick / 30×30 full), `turnSeconds`, `swaps`.
- **S3 version (recommended first):** 114-cell park on TV; phone selects a numbered tile from your rack when it's your turn; tile is placed in the next free cell or into a chosen cell; scores the tile number; runs in quick rounds inside Either Or or standalone.
- **Payout (suggested):** by ranking of each player's largest square (or total score in S3 variant): **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**; alternatively mirror the show's ±Pieces around the 5×5 neutral threshold (e.g., largest square ≥6×6 → +2, <4×4 → −1) — pick one and document in rules copy.

## TV / phone split
- **TV:** the board at 16:9 with player colours, queued tile preview, last placement highlight, ghost preview of the active phone's pending placement, largest-square indicator per player, standings.
- **Phone:** your tile + rotation buttons, coordinate selection (tap the minimap), swap ticket button, confirm placement, timer, your largest square so far, standings.

## Engine sketch
- State: `grid` (sparse map of cell → playerId), `territory[playerId]` (set of cells), `queue[]` of tile shapes (with orientation-free polyomino definitions), `turnIndex`, `pendingSwap`, `largestSquare[playerId]`, `events`, timer.
- Actions: `{ type:'place', cells:[[r,c],...] }` (validated: shape matches queued tile up to rotation only, all cells free, edge-connected to own territory (or first tile rule), no edge adjacency to any opponent), `{ type:'swap' }` (if tickets left), `{ type:'rotate' }` handled client-side only.
- Host: `endRound` = skip/auto-place the active turn; pause/resume.
- Result: compute each player's largest fully-owned square; rank; payout by the chosen table; `players[{ id, name, rank, largestSquare, points }]`; `headline` = "<name> grows the biggest square".
- Redaction: nothing secret during play (board is public) — phone views just add your own hand/controls.

## Build notes
- Largest-square computation: classic maximal-square DP over each player's ownership grid (fast for 30×30).
- Placement UX on phone is the main risk: consider "tap cell on phone mini-grid + rotate" with a TV ghost preview; allow pinch/zoom or row/col steppers for 30×30; the S3 114-cell variant avoids this entirely.
- Validate shape rotation server-side (precompute the 4 rotations of each polyomino).

## Test checklist
- Placement legality (overlap, shape mismatch, no own-edge contact, touching opponent, first tile); swap tickets; queue progression; largest-square DP; turn timeouts/force; device reset between rounds if any; payout; redaction (no secrets anyway); socket test + browser QA of a small-board 8-player game.

## Sources
- [The Devil's Plan — Wikipedia (S1)](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S1 guide](https://games.einverne.info/guides/the-devils-plan-1) · [S3 guide](https://games.einverne.info/guides/the-devils-plan-3)
- [tradergod/DevilsPlan — S1/S3 index](https://github.com/tradergod/DevilsPlan)
