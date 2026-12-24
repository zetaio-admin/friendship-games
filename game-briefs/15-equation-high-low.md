# Equation High-Low — S1 · Day 6

| | |
|---|---|
| **Season** | The Devil's Plan S1 (2023), Day 6 main match |
| **Players** | 7 in the show → **8+ with a bigger deck** |
| **Tier** | B (show count 7; scales with a bigger deck) |
| **Priority** | 14 |
| **Effort** | M |
| **Suggested id** | `equation-high-low` |

## Premise
Equation poker: players make arithmetic expressions from colour-coded number cards and operators, then bet poker-style on whether the best hand will land closest to **20** ("high") or closest to **1** ("low"). Players backing different targets split separate pots.

## Show rules (per the S1 episode summaries)
- **Cards:** number cards **0–9** in four colours (gold, silver, bronze, dirt) plus operator cards (**+ − × ÷ √**). Each colour has a value rank for tie-breaks (verify colour order).
- **Hands:** players form equations from their dealt number/operator cards.
- **Wagers:** each player bets on **high (closest to 20)** or **low (closest to 1)**; if players choose different targets, the closest player on each side splits that side's pot. Choosing both sides requires winning both.
- **Ties:** broken by card value, then colour.
- **Betting:** poker-style betting rounds happen between deals (verify structure: streets, check/call/raise, pot, and the number of hands).
- Game ends when the pot is won / bankroll resolves; Piece changes by final chip counts.

## Party adaptation
- 8+ players: expand the deck (more copies of each number/colour and operator cards) so hands and the shared community cards still work; keep the 20/1 target lanes.
- Turn-based phone actions: build your best equation from your hand (+ community cards if the show has them), then choose High/Low/Both and a wager; TV shows community cards, pot, bets, then the reveal of every equation and the closest-to-20 and closest-to-1 side winners.
- `optionDefs`: `hands` (number of deals, e.g. 4–6), `betSeconds` (25–40), `startChips`.
- Equation expression parsing must be server-validated (digits, operators, √ on a single number or parenthesised group; define precedence and rounding).
- Payout: by final chip count ranking — **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**.

## TV / phone split
- **TV:** community cards, deal number, pot and side pots (High pot / Low pot), player bets, big reveal of all equations with evaluated values, closest-side highlights, chip leaderboard.
- **Phone:** your cards, equation builder (tap cards into the expression bar with validity check), High/Low/Both selector, bet slider (call/raise/fold), your chips.

## Engine sketch
- State: `deck`, `community[]`, `players[id] = { hand[], chips, wager, target, expression, value }`, `potHigh`, `potLow`, `phase: 'deal' | 'build' | 'bet' | 'reveal' | 'ended'`, `events`, timer.
- Actions: `{ type:'submit_equation', expression }` (validated + evaluated server-side), `{ type:'wager', target:'high'|'low'|'both', amount }`, `{ type:'fold' }`. Host `endRound` forces defaults; pause/resume.
- Result: compare values to 20 / 1, split pots, update chips; after final deal rank chips → payout; `players[{ id, name, rank, chips, points }]`; `headline`.
- Redaction: hands & equations private until reveal; pot totals public.

## Build notes
- The expression parser/evaluator is the main code risk: restrict grammar (numbers from cards only, available operators only, one √ per operator card), evaluate left-to-right or with standard precedence — pick one and document. Test against every card usage case.
- Verify deck composition, colour tie-break order and betting streets from the episode transcript.

## Test checklist
- Expression validation (card availability, operator usage, √ rules, no malformed input); target distance math & ties; pot splitting for different targets / both sides; raise/call/fold & chip accounting; deal loop; payout; redaction; socket test + browser QA.

## Sources
- [The Devil's Plan — Wikipedia (S1)](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S1 guide](https://games.einverne.info/guides/the-devils-plan-1)
- [tradergod/DevilsPlan — S1 index](https://github.com/tradergod/DevilsPlan)
