# Zoo — S1 · Day 4

| | |
|---|---|
| **Season** | The Devil's Plan S1 (2023), Day 4 main match |
| **Players** | 9 in the show → **8–10** |
| **Tier** | A |
| **Priority** | 7 |
| **Effort** | M–L |
| **Suggested id** | `zoo` |

## Premise
A hidden-goal auction game: everyone has a secret sequence of three animals they must connect on a shared 5×5 board, plus a quantity condition that can double their score. Tiles arrive through blind reverse auctions, and the highest bidder places them according to a plan written before the bids.

## Show rules (per the S1 Wikipedia / guide summaries)
- **Private setup:** each player holds a **secret target sequence of three animals** and a **condition card** (e.g. "have more lions than monkeys"). They also write a placement **plan** in advance.
- **Board:** shared 5×5 grid; several animal tile types (five in the show).
- **Auction:** players bid with limited chips (blind bids) on **one of two tile lots** each round. Only the lot with the **lower total bid** proceeds. The **top bidder of that lot** places its tiles — following their pre-written plan.
- **Scoring:** linking your three target animals in order scores; meeting your personal quantity condition **doubles** that score.
- Piece changes by ranking (exact conversion to verify from the episode).

## Party adaptation
- 8–10 players: every round has two lots; each phone submits (a) which lot you bid on and (b) your secret chip bid; server reveals both lots' total bids and the winning (lower-total) lot; the top bidder then executes their placement plan (tiles auto-placed by the server per the plan, or choose cells if the plan allows).
- Keep the plan step simple: at setup, each player writes an ordered list of cells per animal tile (or "auto-plan" — place each tile on the next free cell in the plan matching its animal). Simplify if needed while keeping the blind reverse-auction core.
- Chips: fixed starting stack (e.g. 20 chips), bids are paid (all-pay) — verify show detail.
- `optionDefs`: `rounds` (e.g. 6–8), `bidSeconds` (20–40), `chips` (default 20).
- Payout: by final score ranking — suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**.

## TV / phone split
- **TV:** 5×5 board with all animals, both lots each round, live "bids in" count, the reveal of both lots' totals and winning lot, the top bidder's placement animation, standings.
- **Phone:** your secret target sequence + condition card, your chip stack, bid composer (lot A/B + amount), your written plan, "placed" confirmation; your current score estimate; final score breakdown.

## Engine sketch
- State: `board[5][5]` (animal or null), `lots` per round, `players[id] = { target:[a,b,c], condition, plan, chips, bids, score }`, `phase: 'bid' | 'placement' | 'reveal'`, `events`, timer.
- Actions: `{ type:'bid', lot:'A'|'B', amount }` (secret until resolution; validate chips), `{ type:'plan', ... }` at setup, placement confirmation if manual.
- Resolution: sum bids per lot; winning lot = lower total; top bidder = highest bid on that lot (tie-break: earliest bid, then draw); transfer/pay chips per rule; place tiles per bidder's plan; score sequences + condition; advance.
- Result: final scores → payout; `players[{ id, name, rank, score, points, conditionMet }]`; `headline`.
- Redaction: targets/conditions/plans/bids are private until resolved; only board, lot contents and totals are public.

## Build notes
- Verify exact number of rounds, tile counts per lot, bid payment rules and score→Piece table from the episode transcript before coding.
- Placement-plan UX is the risky part — a structured plan editor (per animal, ordered cells) on a phone with the 5×5 board preview is workable; offer "auto-plan" for casual tables.
- All scoring (sequence linking, condition doubling) must be deterministic and unit-tested.

## Test checklist
- Secret targets/plans not leaked; bid validation & chip accounting; lower-total-lot rule; top-bidder tie-breaks; placement legality & plan execution; sequence/condition scoring; round advancement; payout; socket test + browser QA with auto-plans.

## Sources
- [The Devil's Plan — Wikipedia (S1)](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S1 guide](https://games.einverne.info/guides/the-devils-plan-1)
- [tradergod/DevilsPlan — S1 index](https://github.com/tradergod/DevilsPlan)
