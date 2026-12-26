# Russian Roulette — S3 · Ep 5 prison match

| | |
|---|---|
| **Season** | The Devil's Plan: Dead Again S3 (2026), Episode 5 prison match |
| **Players** | 6 in the show → **2+ (no upper limit)** with chamber/credit scaling |
| **Tier** | B (show count 6; scales naturally around the circle) |
| **Priority** | 18 (fast deduction + push-your-luck auction) |
| **Effort** | M (hidden state, turn actions, tamper pool, trigger reveal) |
| **Suggested id** | `russian-roulette` |

## Premise
Six prisoners share one revolver with **six chambers, two of them secretly loaded**. Everyone starts with **16 hidden credits** and takes turns spending them on information, rotating the cylinder, or secretly tampering with the chambers. When half the table has burned through their credits, the trigger is pulled — the players standing at the loaded chambers are eliminated, and every survivor earns a Piece.

## Show rules (S3 Ep 5 prison match)
From the episode rules explanation and transcript:

- **Seating & turn order:** draw numbered balls **1–6**. The #1 drawer goes first; the first-player position **rotates clockwise each round**, and play proceeds clockwise in the drawn order.
- **Credits:** each player has a personal device holding **16 virtual credits**. Remaining credits are **never revealed** to the table. A player with 0 credits automatically passes; the pass is announced only as a **“hidden action.”**
- **The gun:** six chambers (`1–6` around the cylinder / player circle); **2 chambers are randomly loaded with bullets** (1-in-3 chance per position). The nozzle points at one chamber position; the gun’s orientation and chamber states are tracked secretly.
- **Turn actions & costs:**

| Action | Cost | Effect |
|---|---:|---|
| **Open investigation** | 1 credit | Choose **two adjacent chambers**; publicly reveal whether each contains a bullet. |
| **Hidden investigation** | 2 credits | Choose **two adjacent chambers**; check them privately on your phone. |
| **Rotate 1 position** | 3 credits | Rotate the gun clockwise by one chamber (publicly visible action). |
| **Rotate 2 positions** | 4 credits | Rotate the gun clockwise by two chambers; the result is revealed to all players. |
| **Tamper** | 6 credits total | Secretly **swap the status of two adjacent chambers**. |

- **Tamper details:** a player **cannot submit 6 credits at once** — they may contribute **up to 3 credits per turn**, and contributions accumulate in the public tamper pool. The player who submits the **6th credit** performs the hidden adjacent-chamber swap. If a contribution pushes the pool **over 6**, the excess is lost and the pool **resets to 0**. Swapping two chambers where both are bullets (or both empty) changes nothing; only a bullet + empty pair moves a bullet.
- **Trigger / end:** the game ends once **3 of the 6 players have used up all their credits** (half the table). The trigger is pulled, starting at **the player the nozzle points at** and continuing clockwise around the circle. The **two players at loaded-chamber positions are eliminated**; **survivors each receive 1 Piece** (the eliminated players hand in their Pieces).
- **Hidden information:** remaining credits, hidden investigations and tamper swaps are private. Open investigations, rotate-2 results and public actions are visible to everyone.

## Party adaptation
- **Players:** any table of **2+** (no upper limit). Scale the circle with N:
  - **Chambers = N** (one chamber per player standing around the circle).
  - **Bullets = max(1, ceil(N / 3))** — for the show’s 6 players this is exactly **2 bullets in 6 chambers**; 7–9 → 3 bullets, 10–12 → 4 bullets, etc.
  - **Starting credits = 16** (keep the show number; shorter/faster variant can offer 12/16/20 in options).
  - **End trigger = ceil(N / 2)** players exhausted — exactly **3 of 6** in the show.
  - **Eliminated = the bullet count** (2 in the show); all survivors get the survival reward; keep it a game-night points payout rather than actual elimination.
- **Table vs phone:** the gun, chamber ring, public actions, open-investigation results and tamper pool live on the **TV**. Each phone holds that player’s credits, private investigation results, turn action buttons, contribution slider (1–3) and any secret swap choice.
- **Turn loop:** on a player’s turn they choose one action they can afford (or pass); costs are deducted immediately. Exhausted players auto-pass as a “hidden action.” After every full lap the first-player marker rotates clockwise (show rule); the host clock can be per-turn (default 45–60 s) with auto-pass on timeout.
- **Elimination & payout:** replace the show’s elimination with game-night points so everyone keeps playing:
  - Suggested payout: **each survivor +2**, **each eliminated player −1**; if exactly one survivor remains, a small **last-one-standing bonus +1** (optional). Keep it simple and documented; the final result reveals every player’s credits spent, hidden actions, chamber layout and who was at the loaded chambers.
- **No dead players mid-game:** unlike the show’s red door/exile twist, all players stay in the session and continue to the next game night match.
- **Optional variant:** **sudden-death** mode (single bullet? or no credits regeneration) is not needed; keep one faithful mode.

## TV / phone split
- **TV:** circular table of N players; six/n chamber cylinder visual (chambers shown face-down with spent/empty status; public open-investigation results pinned); nozzle pointer; turn spotlight & turn timer; credits hidden as `?` or empty bars; public log of actions (hidden actions shown generically); tamper pool meter with credit count; trigger reveal — chamber-by-chamber sweep, loaded chambers, eliminated players, survivors + points, final standings.
- **Phone:** your public number/seat, **remaining credits** (private), current turn status, action panel:
  - Open investigation (1) → choose adjacent pair → result shown publicly.
  - Hidden investigation (2) → choose adjacent pair → private result on your phone.
  - Rotate 1 (3) / Rotate 2 (4) → public result.
  - Tamper (contribute 1–3 credits; if it completes 6, choose adjacent pair to swap privately).
  - Pass; private log; reveal screen; final result with your points.
- **Spectating the dead:** nobody is out until the trigger; after the reveal the round ends.

## Engine sketch
- **State:** `order` + `seat`/ball draw, `chambers` length N with `bullet: boolean`, `nozzle` index, `turnIndex`/`firstPlayerIndex`, `round` (lap count), `step: 'idle' | 'turn' | 'reveal' | 'ended'`, `players[id] = { credits, actions, privateFindings[], spent, isExhausted }`, `tamperPool` (0–5 + contributions), `timer`, `events`, `result`.
- **Actions:** `{type:'open_investigate', start}`, `{type:'hidden_investigate', start}`, `{type:'rotate', steps:1|2}`, `{type:'tamper_contribute', amount:1..3, swap?:{a,b}}`, `{type:'pass'}`.
- **Turn advance:** after an action, deduct credits, apply public/private result; if `exhaustedCount >= ceil(N/2)` → reveal trigger; otherwise next clockwise player; if lap completes, rotate first-player marker and increment lap.
- **Trigger resolution:** sweep from nozzle clockwise; players at bullet chambers are eliminated; survivors get rewards; build final result. `publicView` redacts remaining credits/bullets/private actions until the reveal; `playerView` adds the caller’s own credits/findings/pending tamper choice.
- **Host:** pause/resume turn clock, force current turn auto-pass, exclude/restart handled by platform; `startRound` not needed (auto-advancing turns).
- **Randomness:** seeded `rng` for bullet chambers and ball draw; deterministic tests with a `dice`/`chambers` injection option.

## Build notes
- Server-authoritative gun state: never send hidden chamber contents or other players’ credits to phones/TV before reveal. Emit public events for open investigations/rotate-2/tamper pool changes only; private notices to the actor for hidden investigation and completed tamper.
- TV should show chamber labels around the cylinder and a rotating nozzle so viewers can follow clockwise statements.
- Keep turn pacing quick (45–60 s default, auto-pass) so 2–12 players finish 2–4 laps in 10–20 min. Add host timers in `optionDefs`: `credits` (12/16/20), `turnSeconds` (30/45/60), `bullets`? keep auto-scaled; `revealSeconds`.
- Timer edge: if credits are exhausted by several players in a row, resolve the trigger immediately after the action that hits the threshold.

## Test checklist
- Chamber/bullet setup by N (6 → 2 bullets in 6; scaling); no duplicate bullets; deterministic RNG.
- Turn order & first-player rotation after each full lap; exhausted players auto-pass as hidden action.
- Credits deduction/clamping/rejection when insufficient; all actions' costs; rotate wrap-around; open vs hidden investigation results & redaction; tamper pool accumulation, 6th-credit performer, over-6 reset/lost excess, adjacent swap including bullet↔bullet/empty↔empty no-op.
- Trigger threshold `ceil(N/2)`, nozzle sweep elimination, survivor rewards, payout, result ordering & tie-breaks.
- Privacy/redaction for TV/phones during play; full reveal at end; host pause/resume/force; exclude/restart hooks; socket flow + browser QA.

## Sources
- [The Devil's Plan S03E05 transcript — scrapsfromtheloft](https://scrapsfromtheloft.com/tv-series/the-devils-plan-s03e05-episode-5-transcript/)
- [The Devil's Plan: Dead Again — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Devil's Plan 3 game summaries — CineNote](https://cinenote.org/the-devils-plan/)
- [John Park / Russian Roulette controversy — Chosun](https://www.chosun.com/english/kpop-culture-en/2026/11/21/FGU55DQ2GNE2BBU5DXNIGNH5IE/)
