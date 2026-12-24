# Doubt and Bet — S2 · Day 6

| | |
|---|---|
| **Season** | The Devil's Plan: Death Room S2 (2025), Day 6 main match |
| **Players** | 4 in the show → **8+ with a bigger deck / more colours** |
| **Tier** | B (show count 4) |
| **Priority** | 13 |
| **Effort** | M |
| **Suggested id** | `doubt-and-bet` |

## Premise
Liar's-dice energy with a poker wallet: each player holds a hand of coloured cards, declarations are made about counts of a colour across *all* hands, and the next player either raises the claim or calls the bluff. Bets are settled with Pieces or with card slots themselves.

## Show rules (per the S2 episode summaries)
- **Hands:** each player gets **5 coloured cards** (six card colours in recaps; verify the exact 4-player deck).
- **Turn:** the active player **declares a minimum count of one colour across all players' cards** and stakes **Pieces or a slot chip**. The next player may **raise the claim** (higher count and/or different colour, matching the stake rules) or **doubt/call** (and may raise).
- **Reveal:** on a doubt, all hands are revealed; **rainbow cards count as the declared colour**. If the claim holds, the doubter loses the stake; if not, the declarer loses.
- **Slot chips:** staking/losing a slot chip **removes one of your card slots**, cutting the number of cards you receive in later rounds (verify the exact hand-refresh mechanic from the transcript).
- **End:** the show's Day 6 main match; exact win condition/rounds to verify.

## Party adaptation
- 8+ players: scale the deck — more copies per colour and/or more colours (e.g., 8 colours + wilds for 8–10 players) so hidden counts stay uncertain. The declaration/doubt/raise loop scales linearly.
- TV: the current claim (count + colour + stake), challenge result reveal (all hands flipped, rainbow highlighted), chip/slot tallies, standings.
- Phone: your hand (colours only), raise composer (colour + count + stake), Doubt button, your Pieces & slot chips.
- `optionDefs`: `rounds` (or target), `cardsPerHand` (default 5), `turnSeconds` (default 30), `wilds` (on/off).
- Payout: suggested by final ledger ranking — **1st +4, 2nd +2, 3rd +1, second-last −1, last −2** (or direct Piece deltas folded into the result — pick one and document).
- Turn timeout: auto-doubt if a claim is on the table, otherwise a forced low declaration (documented).

## TV / phone split
- **TV:** the evolving claim chain, stakes, the big "DOUBT!" moment, full reveal of all hands with wilds highlighted, wallets/standings.
- **Phone:** your cards, claim builder (colour, count, stake type), "Raise" / "Doubt" buttons, your wallet, last claim summary.

## Engine sketch
- State: `deck` (colours + rainbows), `hands[playerId]`, `players[id] = { pieces, slots, cards }`, `currentClaim { count, colour, stakeType, byId }`, `turnId`, `phase: 'declare' | 'doubt_resolve' | 'ended'`, `events`, timer.
- Actions: `{ type:'claim', count, colour, stake: { type:'piece'|'slot' } }` (must beat the previous claim & match stake), `{ type:'doubt' }`. Server resolves reveals and payouts, re-deals for the next round according to the slot mechanic.
- Result: ranking by final Pieces (+ tie-break) → payout; `players[{ id, name, rank, pieces, points }]`; `headline`.
- Redaction: hands server-only to their owner; reveal only at round resolution.

## Build notes
- Verify the show's exact stake/raise rules, wild-card handling, hand refresh & slot-chip loss, and end condition from the transcript before coding — the summary is structural.
- For 8+ balance, simulate the deck in a quick script (how often claims hold with N colours × M copies + W wilds).

## Test checklist
- Deck composition vs. player count; claim validation (must raise, stake matching); doubt resolution with wilds; piece & slot accounting; re-deal with reduced slots; round loop/end; payout; redaction; socket test + browser QA with a small scripted hand.

## Sources
- [The Devil's Plan: Death Room — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S2 guide](https://games.einverne.info/guides/the-devils-plan-2)
- [tradergod/DevilsPlan — S2 index](https://github.com/tradergod/DevilsPlan)
