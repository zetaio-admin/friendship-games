# Time Auction — S2 · Death Room Day 2

| | |
|---|---|
| **Season** | The Devil's Plan: Death Room S2 (2025), Day 2 prison match |
| **Players** | 6 in the show → **2+ (no upper limit)** |
| **Tier** | B→A (show count 6; budgets are independent and private, so 2+ works unchanged) |
| **Priority** | 12 (cheap scalable filler) |
| **Effort** | S–M · **Implemented** |
| **Suggested id** | `time-auction` |

## Premise
You don't bid chips — you bid your own clock. Everyone starts with ten minutes of time, and nineteen blind all-pay auctions go by in a blink. The longest bid wins the token; win or lose, the time you spent is gone.

## Show rules (per the S2 episode summaries)
- **Budgets:** each player starts with a **10:00 (600 s) time budget**, hidden from others.
- **19 blind auctions:** each lot is a token. Players bid by **holding a button**; the length of your hold is your bid. **Every bid costs budget** (all-pay, even if you lose).
- **Winner:** the **longest bid** wins the token; ties are broken by **remaining time**.
- **End:** highest token count ranks first; when your budget runs out you can no longer bid. (Show: ranking decides survival.)

## Party adaptation
- Works for **2+ with no upper limit** unchanged: budgets are independent and private; the host picks lots and clocks to fit the table.
- Real-time hold-to-bid on phones: phone sends `bid_start` and `bid_end` timestamps to the server; server measures the duration with its own clock (or accepts client press/release with server-side sanity checks) and records the bid. Show a live "HOLDING" indicator on TV without revealing amounts.
- `optionDefs`: `lots` (default 19), `startSeconds` (default 600; choices 300/600/900), `bidWindowSeconds` (e.g., 8–12 s to place a bid per lot), `revealSeconds`.
- Timeouts: no bid = 0 spent; host `endRound` closes the current lot early (remaining holds count as bids ended at force time).
- Payout: suggested by token count ranking — **1st +4, 2nd +2, 3rd +1, second-last −1, last −2** (remaining time as tie-break).

## TV / phone split
- **TV:** the lot (token card), the auction timer, a "players bidding" pulse (no amounts), then the reveal: every bid duration, the winner, each player's remaining time (or placeholder if hidden in the show — for the party version, showing remaining time after the reveal is fun), leaderboard.
- **Phone:** a big **HOLD TO BID** button that is active only during the lot window, your remaining time bar, how many tokens you've won, your bid history.

## Engine sketch
- State: `lotIndex`, `lots[]` (token ids), `players[id] = { remainingMs, tokens, currentHold: { startAt } | null, bids[] }`, `phase: 'ready' | 'bidding' | 'reveal' | 'ended'`, `events`, timer.
- Actions: `{ type:'hold_start' }` (only during bidding, budget > 0), `{ type:'hold_end' }` (closes current hold; duration deducted immediately from remainingMs; if duration > remaining at end, clamp to remaining). Losing your connection mid-hold: server auto-closes at the bid window deadline.
- Resolution: longest bid wins; tie → more remaining time; award token; next lot.
- Result: token counts → payout; `players[{ id, name, rank, tokens, remainingMs, points }]`; `headline`.
- Redaction: live bid amounts and remaining budgets are private until the lot reveal (per options `showBudgetsAtEnd`); tokens won are public.

## Build notes
- Measure hold durations carefully: store `holdStartedAt` on the server when `hold_start` arrives and compute duration on `hold_end` with the server clock (client clocks can drift). Add a small grace window for network jitter at the deadline.
- Keep lot reveals fast (3–4 s) so 19 lots don't drag; offer a shorter `lots` option (9/13/19).

## Test checklist
- Budget deduction & clamping at 0; all-pay behavior; longest-bid winner + remaining-time tie-break; hold state machine (double start/end, disconnect); lot sequencing; host force-close; payout; privacy during bidding; timer tests + browser QA (forced hold times via test hooks or direct engine tests).


## ✅ Implemented (this repo)
Shipped as `time-auction` — **2+ players, no upper limit** (`minPlayers: 2`, `maxPlayers: null`, `playersLabel: '2+ players'`). Files: `public/games/time-auction/{engine,content,player,tv,bot}.js`, `player.css`, `tv.css` · engine tests `test/time-auction-engine.test.js` (30) · browser QA `npm run qa:time-auction` (screenshots in `qa/time-auction/`).

**Final rules as implemented** (also in the in-app TV briefing slides / phone rules sheet via `content.js`):
- **Budget & lots:** every player starts with a private budget (default **10:00** / 600 s) and a random secret tie-break draw (1–N) taken on the phone during the draw. Lots default to **19**.
- **Hold to bid:** each player may place **one hold per lot** — pointer/key down sends `hold_start`, release sends `hold_end`. The **server measures the hold duration**; releasing locks the bid and deducts the time immediately (all-pay). Holds are clamped to remaining budget; a player at 0:00 cannot bid.
- **Deadline / disconnect:** an active hold closes automatically at the bid deadline (or host force-close / pause moment) and counts as a bid; late `hold_end` requests are capped at the deadline. If a player disconnects mid-hold, the server closes it at the deadline.
- **Winner:** longest **positive** bid wins the token. Ties go to **more remaining time** after bids; a still-tied pair goes to the **lower secret draw**. If nobody bids above 0, the lot is **passed in**.
- **Reveal:** every bid duration and every player's remaining clock (shown to tenths of a second) becomes public for the reveal timer; the next lot starts automatically. After the final lot the result follows automatically.
- **Ranking & payout:** **tokens won** → **remaining time** → **secret draw**. Payout: **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**, everyone else 0; with exactly 2 players, 1st **+4**, last **−2**.
- **Host controls:** pause/resume freezes the active timer (pausing during bidding closes active holds at the pause moment and locks them in); `endRound` force-closes bidding at the force time or skips the reveal; `excludePlayer` removes the player (and any active hold/bid) from the lot/order and final result; restart works through the platform.
- **Options (`optionDefs`):** `lots` **9 / 13 / 19** (default 19) · `startSeconds` **300 / 600 / 900** (default 600) · `bidWindowSeconds` **8 / 10 / 12 / 15** (default 10) · `revealSeconds` **3 / 4 / 5** (default 4). Test-bench quick options pick 9 lots / 5:00 / 8 s / 3 s.
- **Privacy:** live TV/phone public views show only who is **HOLDING** or has a **bid locked in** — never live durations or hidden budgets. Player views expose only the caller's own clock/bid; `playerView` returns null for non-players. Every player's clock and every bid is revealed at each lot reveal.
- **UI:** TV draws the ready grid, giant token coin, live holding/bid-in table, full bid reveal table, token-leader rail with revealed clocks, and final payout board; phone has the private draw, large **HOLD TO BID** button with live hold timer and private budget bar, lock card, reveal table, my-bids/token-leaders sheet and final standings. Bot holds for one server scheduler tick then releases.
- **Platform integration:** registered in `src/games.js` / `src/bots.js`, service worker `dp-party-v38` (all Time Auction assets in `CORE`), host/TV/phone screens, pre-game briefing slides + phone rules, `?` rules overlay, action-log descriptions (`started holding…`, `released — bid 2.4s…`), optional `excludePlayer`, and browser QA (`npm run qa:time-auction`).

## Sources
- [The Devil's Plan: Death Room — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S2 guide](https://games.einverne.info/guides/the-devils-plan-2)
- [tradergod/DevilsPlan — S2 index](https://github.com/tradergod/DevilsPlan)
