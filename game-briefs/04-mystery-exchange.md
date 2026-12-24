# Mystery Exchange (Mystery Stock Market) — S3 · Day 2

| | |
|---|---|
| **Season** | The Devil's Plan: Dead Again S3 (2026), Day 2 main match |
| **Players** | 12 in the show → **8–12** |
| **Tier** | A |
| **Priority** | 3 |
| **Effort** | M |
| **Suggested id** | `mystery-exchange` |

## Premise
A deduction market: seven stocks each follow a hidden up/down rule that players must infer from four clue drops while trading across 24 rounds. Final rank is by total assets.

## Show rules (per S3 recaps / guide)
- **7 stocks**, each with a hidden pattern governing its price movement (up/down rules — the exact generator must be **verified from the episode transcripts**).
- **Clues** about the hidden stock rules are revealed in **4 batches** during the game.
- **24 trading rounds**: players buy and sell stocks at the current prices using their starting cash.
- Final ranking is by **total assets** (cash + holdings at final prices). In the show, rankings decide living quarters/prison; here they pay game-night points.

## Party adaptation
- 8–12 players; all trading happens on phones; the TV is the market floor: stock board with 7 tickers and price sparklines, clue cards as they drop, per-round timer, leaderboard.
- `optionDefs`: `rounds` (12/24, default 24), `roundSeconds` (15/20/30/45, default 20), `clueEvery` (e.g., clue batches at rounds 1, 7, 13, 19; configurable), `startCash` (e.g., 1000).
- Prices are deterministic per game: `createGame` generates a hidden rule per stock (from a curated pool) and computes the full price path up front; clues are pre-written fragments of those rules (e.g., "Stock C never falls two rounds in a row", "Stock E moves opposite Gold on odd rounds").
- Trading: during each round's window a phone can submit `{ type:'trade', stockId, qty }` where positive qty = buy, negative = sell; server validates cash and holdings; orders execute immediately at the current round's price (optional: batch at round close — simpler is immediate).
- On timeout, no action is taken. Host can pause or force-advance the round (`endRound`).

## TV / phone split
- **TV:** ticker grid with prices and % change; hidden-rule clue cards (latest 4); round counter and timer; top-assets leaderboard; final standings with each player's asset breakdown.
- **Phone:** your cash, holdings per stock, current prices, trade pad (stock picker + qty + Buy/Sell), your net worth and rank, clue history. No hidden rules leaked.

## Engine sketch
- State: `stocks[{ id, name, prices[], ruleIndex }]`, `clues[{ round, text }]`, `round`, `phase: 'trade' | 'reveal'`, `players[id] = { cash, holdings{} }`, `trades[]`, `events[]`, `timer`.
- Actions: `{ type:'trade', stockId, qty }` validated against cash/holdings and current price. Each trade appends to `events` for the TV tape (public).
- Host action `endRound`: closes trading, advances price to next round (or reveals clue), starts the next window; when the last round closes → `ended`.
- Result: sort by `netWorth = cash + Σ holdings × finalPrice`; payouts suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**; include `{ id, name, rank, netWorth, points }` and `detail` (net worth, trades); `headline` = "<name> tops the market".
- Redaction: stock rules are never sent to clients until `ended`; only prices/clues go out.

## Build notes
- Keep the rule pool small and legible (8–12 rules: always up, always down, alternating, mirror of another stock, rises on even rounds, random-looking seeded pattern, etc.) and write clues that genuinely narrow them down across the 4 drops.
- Price path is independent of trades (the show's rules move the stocks); document that clearly in rules copy.
- Tests should pin: rule/clue consistency, trade validation & cash conservation, net worth math, round advancement & timer, result payout, no rule leakage in views.

## Test checklist
- Deterministic price paths for a seeded rng; clue batch schedule; buy/sell validation (oversell, over-spend, zero qty); immediate vs. round-close pricing; host force advance across all rounds; final ranking + tie-break (net worth, then cash); redaction tests; socket integration and a browser QA of a 12-round quick game.

## Sources
- [Einverne — S3 guide](https://games.einverne.info/guides/the-devils-plan-3)
- [tradergod/DevilsPlan — S3 index](https://github.com/tradergod/DevilsPlan)
- [魔鬼的計謀3 — Chinese Wikipedia](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%803)
