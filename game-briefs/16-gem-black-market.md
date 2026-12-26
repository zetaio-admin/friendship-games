# Gem Black Market — S3 · Day 3

| | |
|---|---|
| **Season** | The Devil's Plan: Dead Again S3 (2026), Day 3 main match |
| **Players** | 9 in the show → **8+** (no upper limit) |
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
- **Built as 8+ players, no upper limit** (`minPlayers: 8, maxPlayers: null`, `playersLabel: '8+ players'`); N+2 gems + 2 bombs for any N — the 9-player base is 11 gems + 2 bombs, 8 drops one Copper 1, and larger tables append gems (see Implemented below).
- TV: round tracker, timer for each swap pass, "X passed to Y" ticker (card faces hidden), buyer-slot reveals at round end, score breakdowns, final manitto multiplication reveal — this is a great TV moment.
- Phone: your current card (gem/bomb), the swap target prompt (must choose who to swap with), secret peek buttons, your score components, your secret partner (shown only to you? The show keeps partners secret until the end — decide: keep secret from everyone including self, or reveal only at the end; the show's "manitto" pairs were secret). Recommended: **secret partner assigned randomly, revealed only at the final scoring reveal**.
- `optionDefs`: `rounds` 2/3/4 (default 3), `swapSeconds` 45/60/90/120 per turn (default 60), `bidSeconds` 20/30/45/60 (default 30), `peekCost` 1/2 (default 1).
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

## ✅ Implemented (this repo)
Shipped as `gem-black-market` — **8+ players, no upper limit** (`minPlayers: 8`, `maxPlayers: null`, `playersLabel: '8+ players'`). Files: `public/games/gem-black-market/{engine,content,player,tv,bot}.js`, `player.css`, `tv.css` · engine tests `test/gem-black-market-engine.test.js` (38) · socket integration `test/gem-black-market-socket.test.js` (2) · browser QA `npm run qa:gem-black-market` (screenshots in `qa/gem-black-market/`).

**Final rules as implemented** (also in the in-app TV briefing slides / phone rules sheet via `content.js`):
- **Deck:** each round deals a fresh deck of **N + 2 gems + 2 bombs** (N+4 cards): one card per player, **3 cards in the Buyers’ slot**, **1 card in the trash**. The 9-player base is 11 gems (Copper 1, 1, 2, 2 · Silver 2, 3, 4 · Gold 4, 5 · Diamond 5, 6) + **Bomb −6** and **Bomb −4**; 8 players drops one Copper 1; N > 9 appends gems cycling Diamond 7+, Gold 6+, Silver 5+, Copper 3+ (N < 8 only reachable after host exclusions trims the cheapest gems).
- **Draw & opening bid:** every phone privately draws 1–N (sets base swap order and breaks bid ties). Before Round 1 everyone secretly bids **0–10 points** to lead first; highest bid wins (ties: lower draw), **only the winner pays their bid** (−points in Round 1), losing bids cost 0; missing bids count as 0 at timeout or when the host forces. **No further bids after Round 1.**
- **Two mandatory swap passes:** first **clockwise** (in order from the first player), then **reverse** (last player first — so the first player swaps first and last in a round). On your turn you must swap your card with one target: **another player**, a **Buyers’ slot** card (1–3), or the **trash**. Every swap happens as one-step card exchange (you receive the target’s card).
- **Bombs:** a bomb may **only be swapped with another player** (slot/trash targets are rejected and hidden on the phone while holding a bomb). Whenever your outgoing card in a player swap is a bomb, **you gain +3 points immediately** (applies to both sides if both hold bombs; slot/trash swaps never trigger it). Holding a bomb at reveal subtracts its value (**−6** or **−4**).
- **Peeking:** during either swap pass any player can **peek** at a Buyers’ slot card or the trash for **`peekCost` points** (configurable 1 or 2; default 1), repeated peeks cost again. Only the peeker sees the card (private notice + phone panel); the table only hears that they peeked. Peeking does not consume the swap turn.
- **Round reveal scoring:** flip every card and the Buyers’ slot. A gem scores **card value × number of Buyers’ slot cards of the same type** when its type is present (else 0); a scoring **Diamond adds +1**; a **bomb subtracts its value**; subtract **peek costs** and the **Round 1 winning bid**. Your **own total** carries across rounds.
- **Next-round leader:** the holder of **Bomb −6**; if it sits in a Buyers’ slot/trash, the holder of **Bomb −4**; if neither is held, the **previous first player** stays first. The next round is dealt fresh and starts immediately in the clockwise pass.
- **Host-paced rounds:** after every non-final reveal the game pauses (`step: 'reveal'` with `awaitingNextRound` / `awaitingRound`); the host presses **Start Round N** (`{ type: 'startRound' }`) to deal the next round. The final round ends the game immediately at its reveal.
- **Manitto & final score:** setup assigns a secret single-cycle Manitto ring (never self, revealed only in the final result). **Final score = own total × Manitto’s own total** (negatives multiply too). Ranking: final total desc → own total desc → lower draw. Payout: **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**, everyone else 0.
- **Timer fallbacks:** bid timeout (or host endRound) fills missing bids with 0; swap timeout (or host endRound) auto-swaps the current actor with the next other player in the pass order. Host `pause`/`resume` work in the bid and swap steps; `excludePlayer` cleans bids/hands/peeks, reconnects the Manitto ring and passes the turn / re-derives the next leader; `restartGame` works through the platform.
- **Options (`optionDefs`):** `rounds` **2 / 3 / 4** (default 3) · `swapSeconds` **45 / 60 / 90 / 120** (default 60, per turn) · `bidSeconds` **20 / 30 / 45 / 60** (default 30) · `peekCost` **1 / 2** (default 1). Test-bench quick options pick 2 rounds / 45s / 20s / 1 point.
- **UI:** TV shows the seat draw, secret-bid race (count only, no amounts before resolution), the swap table with **all cards face down**, pass/turn chips, live ticker/feed, the round-reveal board with per-player scoring breakdowns and next leader, and a staged Manitto multiplication result. Phone shows the private draw, bid picker + locked-bid privacy screen, your card hero, swap-target chooser (Players / Buyers’ slot / Trash, bomb restrictions enforced), private peek buttons + results, running ledger, round-reveal breakdown/all hands/next leader, and the final equation, ranking, Manitto reveal, payout and round-by-round reveal. Bots bid 0 (occasionally 1) and make legal swaps (bomb → player only), never peek.

## Sources
- [Einverne — S3 guide](https://games.einverne.info/guides/the-devils-plan-3)
- [tradergod/DevilsPlan — S3 index](https://github.com/tradergod/DevilsPlan)
- [魔鬼的計謀3 — Chinese Wikipedia](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%803)
