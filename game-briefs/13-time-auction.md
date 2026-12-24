# Time Auction — S2 · Death Room Day 2

| | |
|---|---|
| **Season** | The Devil's Plan: Death Room S2 (2025), Day 2 prison match |
| **Players** | 6 in the show → **8–12** |
| **Tier** | B (show count 6; scales independently) |
| **Priority** | 12 (cheap scalable filler) |
| **Effort** | S–M |
| **Suggested id** | `time-auction` |

## Premise
You don't bid chips — you bid your own clock. Everyone starts with ten minutes of time, and nineteen blind all-pay auctions go by in a blink. The longest bid wins the token; win or lose, the time you spent is gone.

## Show rules (per the S2 episode summaries)
- **Budgets:** each player starts with a **10:00 (600 s) time budget**, hidden from others.
- **19 blind auctions:** each lot is a token. Players bid by **holding a button**; the length of your hold is your bid. **Every bid costs budget** (all-pay, even if you lose).
- **Winner:** the **longest bid** wins the token; ties are broken by **remaining time**.
- **End:** highest token count ranks first; when your budget runs out you can no longer bid. (Show: ranking decides survival.)

## Party adaptation
- Works for **8–12** unchanged: budgets are independent and private.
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

## Sources
- [The Devil's Plan: Death Room — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S2 guide](https://games.einverne.info/guides/the-devils-plan-2)
- [tradergod/DevilsPlan — S2 index](https://github.com/tradergod/DevilsPlan)
