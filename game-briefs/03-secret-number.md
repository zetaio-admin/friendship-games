# Secret Number — S1 · Day 3

| | |
|---|---|
| **Season** | The Devil's Plan S1 (2023), Day 3 main match |
| **Players** | 12 in the show (11 participants at that point) → **8–12** |
| **Tier** | A |
| **Priority** | 2 |
| **Effort** | M |
| **Suggested id** | `secret-number` |

## Premise
A deduction-and-negotiation game: everyone holds a secret number from 1–100 **that they cannot see themselves**. They spend ticket-based contacts with other players to learn fragments about sums, products, quotients and zeros, then all guess everyone's numbers (including their own) under a penalty system that punishes being cracked.

## Show rules (from the S1E05 transcript)
- **Setup:** each player draws one card from 1–100; the card is hidden from everyone — including its holder.
- **Contact rooms & tickets:** two players who want to make contact each submit one ticket. Each player starts with one of each ticket type:
  - **Addition** — the sum of the two numbers (shown as range 180–199 if > 180; range 3–20 if < 20).
  - **Multiplication** — only the last digit of the product.
  - **Division** — integer quotient of the larger number divided by the smaller (remainder omitted).
  - **Zero** — total count of zeros appearing in all numbers between the two numbers (inclusive).
  - A player may buy one extra full ticket set for **1 Piece** during the game.
- **Trading:** players may swap information and guesses freely by voice (no in-app chat).
- **Scoring (answer sheet at the end):**
  - Your own number: correct **+5**, wrong **−5**.
  - Other players' numbers: **+1** each correct, **−1** each wrong (blanks cost nothing).
  - Correctly guessing **every** player's number: extra **+5**.
  - **Secrecy penalty:** −1 for each other player who correctly guessed your number.
  - **Pieces (show):** final score ≥ 6 → +1 Piece; ≥ 11 → +2; ≥ 16 → +3; ≤ 4 → −1; ≤ −1 → −2. The lowest scorer is penalized/eliminated in the show; ties handled by the host.

## Party adaptation
- **Shorten the clock:** the show ran 120 minutes; use 15–25 min of negotiation + a short answer window. Offer `optionDefs`: `minutes` (10/15/20/25, default 20), `extraTicketCost` (default 1).
- **Result points:** map the show's thresholds straight to `result.points`: ≥ 16 → +3, ≥ 11 → +2, ≥ 6 → +1, ≤ −1 → −2, ≤ 4 → −1, else 0. Subtract 1 for each bought extra ticket set (capped at 1 set). `winnerName` = highest final score.
- **Tickets:** pair contact is initiated from one phone: choose partner + ticket type you're spending; the partner receives a prompt to co-sign with the same ticket type (or the request shows which of their tickets it consumes). On accept, both tickets are consumed and the result appears privately on both phones.
- **All 8–12 play**; numbers 1–100 with 8–12 draws are unique within the table (sample without replacement).

## TV / phone split
- **TV:** timer; a public "contact log" of which pairs met (no ticket type, no results); count of answered sheets; standings placeholder; cinematic final reveal: the whole grid of players × numbers, the correct secret numbers, and each player's guess matrix with +/− scoring.
- **Phone:** your hidden number (only after the game ends!), your ticket wallet, contact composer (pick player + ticket), pending contact requests, private results inbox, your answer sheet (own guess + every other player's guess; editable until you lock), buy-extra-ticket-set button.

## Engine sketch
- State: `players[id] = { number, tickets: {add, mul, div, zero}, extraBought, results: [{ withId, type, value, at }], pendingRequests, answers: { own, others: {id: number} }, locked }`, timer, `events`.
- Actions: `{ type:'request_contact', targetId, ticket:'add'|'mul'|'div'|'zero' }`, `{ type:'respond_contact', requestId, accept }`, `{ type:'buy_tickets' }` (once), `{ type:'save_answers', own, others }`, `{ type:'lock_answers' }`. Auto-lock at timer end.
- Contact resolution: compute the pairwise fact server-side and append it to **both** players' private `results` — `publicView` only gets the pair/time (never the value).
- Answer sheet validation: own ∈ 1..100 or null; each other guess ∈ 1..100 or null; cannot guess self in others.
- Result: compute `score` and delta per rules above; `players[{ id, name, number, score, points, correctOwn, correctOthers, timesCracked }]`, top score = winner; `headline` e.g. "Maya cracks the table".
- Redaction: numbers must never appear in `publicView`, events or the TV payload until `ended`.

## Build notes
- Rate-limit contact requests (one open request per player; timeouts auto-decline after 20s).
- The show's range-truncation rules for Addition and the exact Zero definition should be copied into the phone rules overlay; tests should pin them.
- Players can physically talk, so **do not** add chat; the app is just private info + ticketing.
- Extra ticket purchase: deduct 1 from the result delta (max 1 per player).

## Test checklist
- Ticket consumption & paired consent; each ticket type's formula incl. range rules; direct visibility (both see result, nobody else); answer scoring matrix (+5/−5, ±1, +5 all-correct, −1 secrecy, thresholds, extra ticket −1); privacy of numbers in publicView before end; timer auto-lock; payout ties; socket integration 8–12 players; QA screenshots for contact flow + final reveal.

## Sources
- [The Devil's Plan — Wikipedia (S1)](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [S01E05 transcript — Secret Number rules](https://www.springfieldspringfield.co.uk/view_episode_scripts.php?episode=s01e05&tv-show=the-devils-plan-2023)
- [Einverne — S1 guide](https://games.einverne.info/guides/the-devils-plan-1)
