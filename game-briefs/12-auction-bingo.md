# Auction Bingo — S3 · Day 4

| | |
|---|---|
| **Season** | The Devil's Plan: Dead Again S3 (2026), Day 4 main match |
| **Players** | 7 in the show → **8–12** |
| **Tier** | B (show count 7; scales cleanly) |
| **Priority** | 10 |
| **Effort** | S–M |
| **Suggested id** | `auction-bingo` |

## Premise
An all-pay secret auction dressed as bingo: each round the table openly picks a shape, then everyone walks to the "dealing room" and secretly bids fixed-denomination chips. How many shapes you win depends on how crowded your shape choice was. Seven rounds of shapes later, they land on a 3×3 bingo card and lines score.

## Show rules (per the S3 recaps / guide)
- **Each round:** everyone openly chooses one of the shapes (triangle / circle / star), then submits a **secret all-pay bid** using fixed-denomination chips (all bids are paid regardless of outcome).
- **Allocation:** the number of shapes you win depends on **how many players chose the same shape** as you (the auction is per-shape group; exact allocation formula needs **verification from transcripts**: e.g., a higher bid gets more copies of your chosen shape, and crowding affects the size/pool of that shape's lot).
- **7 rounds total.** At the end, place the shapes you won onto your **3×3 bingo card**; lines score (rows/columns/diagonals).
- In the show a guest (ORBIT from S1) played as a wildcard; ignore for the party version.

## Party adaptation
- 8–12 players works fine — more players per shape just increases the group size and changes the allocation; keep chip denominations small and readable.
- Keep it snappy: each round = 15 s open shape choice + 25 s secret bid + reveal. `optionDefs`: `rounds` (default 7), `choiceSeconds`, `bidSeconds`, `chips` (starting stack).
- TV: round board with the three shape buttons, "bids in" count, the reveal (who chose which shape, bid amounts, shapes won), a live bingo-card preview, standings.
- Phone: shape picker → bid composer (fixed chip denominations, all-pay warning) → "you won N× shape" → at the end, place shapes on your 3×3 card (auto-fill option for casual tables).
- Payout: by bingo score (lines, with leftover shapes as tie-break) ranking — suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**.

## TV / phone split
- **TV:** the shared "dealing room" stage (shapes, counts, bid totals), bingo cards reveal at the end, lines highlighted, standings.
- **Phone:** shape picker, secret bid keypad with remaining chips, your chip ledger, your won shapes, your 3×3 card placement, bingo line counter.

## Engine sketch
- State: `round`, `players[id] = { chips, choice, bid, shapesWon[], card[9] }`, `phase: 'choose' | 'bid' | 'reveal' | 'bingo'`, `events`, timer.
- Actions: `{ type:'choose_shape', shape }` (open), `{ type:'bid', amount }` (secret, chips only, all-pay — deduct whether or not you win), `{ type:'place_shape', cell, shape }` (bingo phase; validate cell empty + shape in hand).
- Resolution: for each shape group, sort bids desc, allocate shape copies per the (verified) formula; ties broken deterministically (earliest bid / draw).
- Result: lines per card → ranking → payout; `players[{ id, name, rank, lines, points }]`; `headline`.
- Redaction: bids secret until reveal; other players' cards hidden during placement, revealed at the end.

## Build notes
- Most of the game is one small auction resolver + a 3×3 card — ideal quick win. Verify the allocation formula and starting chip stack from the S3 transcripts first.
- Timeout: no shape choice → random shape; no bid → pass/no bid (still keep chips).

## Test checklist
- Shape choice/crowding allocation formula; all-pay chip deduction; tie-breaks; bingo line detection (rows/cols/2 diagonals); payout; privacy of bids/cards; timers & host force; socket test + browser QA.

## Sources
- [Einverne — S3 guide](https://games.einverne.info/guides/the-devils-plan-3)
- [tradergod/DevilsPlan — S3 index](https://github.com/tradergod/DevilsPlan)
- [魔鬼的計謀3 — Chinese Wikipedia](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%803)
