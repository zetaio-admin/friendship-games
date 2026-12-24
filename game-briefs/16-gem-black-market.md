# Gem Black Market — S3 · Day 3

| | |
|---|---|
| **Season** | The Devil's Plan: Dead Again S3 (2026), Day 3 main match |
| **Players** | 9 in the show → **8–10** |
| **Tier** | A |
| **Priority** | 15 (flagship) |
| **Effort** | M–L |
| **Suggested id** | `gem-black-market` |

## Premise
A tense trading floor: 13 shuffled cards (11 gems with values, 2 bombs) pass around the table in forced swaps while secret buyer demands decide what scores. After three rounds, your score is multiplied by a secret partner's score — so you have no idea whether you're helping or hurting your "manitto".

## Show rules (per the S3 recaps / guide)
- **Deck of 13:** **11 gem cards** (diamond / gold / silver / bronze with different numbers) + **2 bomb cards (−6 and −4)**. Each player starts with one card.
- **Order:** draw numbers to set turn order; a **secret bid of Pieces** decides who picks first.
- **Each round has two swap passes:** clockwise then counter-clockwise (or "forward + reverse order"). Every player **must swap** (no passing). **Bombs can only be exchanged with another player** — if someone else ends up taking your bomb, you gain **+3 points** (verify this detail).
- **Peeking:** spend **1 Piece** to look at a buyer slot or the trash pile.
- **Round end reveal:** each player has a **buyer slot** demanding a gem type; your hand scores for matching gem kinds, with **multiplier bonuses for multiples of the same kind**; holding a bomb **subtracts** points. The player holding the **−6** bomb goes first next round.
- **Scoring:** after **3 rounds**, your total score = **your score × your secret partner's (manitto) score**. Highest combined ranks first (in the show the ranking fed housing/elimination).

## Party adaptation
- 8–10 players (`minPlayers: 8, maxPlayers: 10`); 11 cards + 2 bombs for 9 — extend the deck slightly for 8/10 or keep 9 as the sweet spot and pad zeros for other counts (document it; simplest is to support exactly 8–10 with adjusted gem counts: e.g. gems = players + 2, bombs = 2).
- TV: round tracker, timer for each swap pass, "X passed to Y" ticker (card faces hidden), buyer-slot reveals at round end, score breakdowns, final manitto multiplication reveal — this is a great TV moment.
- Phone: your current card (gem/bomb), the swap target prompt (must choose who to swap with), secret peek buttons, your score components, your secret partner (shown only to you? The show keeps partners secret until the end — decide: keep secret from everyone including self, or reveal only at the end; the show's "manitto" pairs were secret). Recommended: **secret partner assigned randomly, revealed only at the final scoring reveal**.
- `optionDefs`: `rounds` (default 3), `swapSeconds` (20–30), `peekCost` (default 1), `bidSeconds`.
- Payout: suggested by final combined-score ranking — **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**; the peek/bid Piece costs are in-game points (not session points) to keep settlement simple.

## TV / phone split
- **TV:** round x/3, which pass (clockwise/reverse), swap timer and who is mid-swap, round-end buyer reveals + per-player gem/bomb scores, running totals, the final manitto multiplication reveal.
- **Phone:** your card, the player grid to choose your forced swap target, peek buttons (slot/trash) with cost confirm, your round score breakdown, standings.

## Engine sketch
- State: `round`, `pass: 'cw' | 'ccw'`, `turnIndex`, `hands[playerId]` (single card each), `buyerSlots[playerId]`, `trash[]`, `peeks`, `scoresByRound`, `partners` (random derangement/pairing fixed at setup), `phase: 'bid_order' | 'swap' | 'reveal' | 'ended'`, `events`, timer.
- Actions: `{ type:'bid_order', amount }`, `{ type:'swap', targetId }` (validate target has not been swapped with yet this pass & must swap), `{ type:'peek', where:'slot'|'trash' }`.
- Resolution: round-end scoring per hand vs. buyer slot with the multiple multiplier and bomb penalties; −6 holder leads next round; after round 3, multiply by partner score → ranking → payout.
- Result: `players[{ id, name, rank, ownScore, partnerScore, total, points }]`; `headline`.
- Redaction: hands, buyer slots, partner identity, bids & peeks are all private to their owners until the appropriate reveal.

## Build notes
- Verify the exact scoring table (gem values, match multipliers, bomb values, +3 for passing a bomb) from the S3 transcripts before coding; the brief captures structure.
- UI is multi-phase and deserves careful pace controls (host can force-resolve swaps? The show requires physical swaps — on phones, auto-swap when the timer expires by the first legal target).
- The manitto multiplication reveal is the emotional payoff — design it as a staged TV reveal.

## Test checklist
- Deck/partner setup; forced swap pass mechanics (each player swaps once per pass; no self-swap unless rules allow); bomb exchange +3; peek cost & visibility; round scoring with multipliers; lead-next-round rule; 3-round end + multiplication; payout; redaction; socket test + browser QA.

## Sources
- [Einverne — S3 guide](https://games.einverne.info/guides/the-devils-plan-3)
- [tradergod/DevilsPlan — S3 index](https://github.com/tradergod/DevilsPlan)
- [魔鬼的計謀3 — Chinese Wikipedia](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%803)
