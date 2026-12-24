# Either Or — S3 · Day 1

| | |
|---|---|
| **Season** | The Devil's Plan: Dead Again S3 (2026), Day 1 main match |
| **Players** | 16 in the show → **8–16** |
| **Tier** | A (played with 16) |
| **Priority** | 1 — the most Jackbox-native game in all three seasons |
| **Effort** | S–M (build the 4 minigames as separate modules) |
| **Suggested id** | `either-or` |

## Premise
A fast party gauntlet: the table makes a sequence of binary choices, with surprise minigames dropped between them. The rules of each choice and each minigame are only revealed when it starts, and total points decide the ranking.

## Show rules (per recaps / S3 guide)
- **10 rounds of either/or choices:** every player picks one of two options; choices and their scoring rules are revealed live during play. Choices are scored into a running total.
- **Surprise minigames** are inserted between choices (and their rules are revealed only when they appear):
  - **Count the Cubes** — count stacked 3D cubes including hidden ones; a wrong answer costs a 20-second wait; speed breaks main-match ties.
  - **Count the Rectangles** — find every rectangle whose enclosed numbers sum to the target and call the total; solo or three-person team; first to two correct answers wins the round.
  - **Lay the Grass (Turf Grab)** — choose numbered tiles and place them in ascending order into a 114-cell park; a placed tile scores its number; high numbers may no longer fit.
  - **Memory Poker** — 1v1: memorize 16 cards for 20 seconds, then combine two of your remembered cards with three new public cards for the best five-card hand; a trailing player may challenge a higher-ranked opponent.
- The lowest-ranked player(s) are eliminated from the season in the show (two players on Day 1). Exact scoring table per choice should be **verified from the episode transcripts** before coding.

## Party adaptation
- No elimination: all 8–16 players play all 10 choices + the minigames; **total points** rank everyone at the end.
- Each stage has a server timer; a phone submits one action per stage (`choose`, `answer`, `place`, `pick`). Wrong answers add the show's penalty to the next stage rather than blocking a phone forever.
- Keep the whole thing **vote-and-reveal**: TV shows the prompt and timer, phones show two big buttons or the minigame input, TV reveals counts/answers/highlighted correct results and a running leaderboard.
- Option: skip minigames or choose which subset is in play (`optionDefs`: `choices` 5/10, `minigames` on/off — or a per-stage playlist generated at createGame).

## TV / phone split
- **TV:** prompt card, option A/B, live "locked in" count, reveal bar chart, minigame boards (cube diagrams, rectangle grid, 114-cell park, card grid), running leaderboard, final standings.
- **Phone:** A/B buttons, cube-count stepper, rectangle-total keypad, tile selection grid, memory-pick cards; big "Locked in — wait" state; private note of your own score.

## Engine sketch
- `state.stages[]`: ordered list built in `createGame` (10 choices + minigames interleaved); each stage `{ id, type, prompt?, options?, target?, board?, seconds, deadline }`.
- `state.answers[stageId][playerId]` private until resolution; `resolveStage()` at timeout or when all answered → awards points, records a `stage_resolved` event, advances to the next stage (or a short `result` pause).
- Actions: `{ type:'choose', option:'a'|'b' }`, `{ type:'answer', value }` etc. with per-type validation. Host `endRound` force-resolves the current stage (missing answers score 0).
- `publicView`: current stage def, submitted count, revealed results/leaderboard, events. `playerView`: your own answer/score + your input state. **Never expose other players' pending answers.**
- `publicView.host` block: hint, `stepLabel` (e.g. `CHOICE 4 OF 10`), stats (submitted x/y, your score), feed of stage results, roster of standings.
- Result: `points` payout by total score ranking — suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**; `headline` = "<name> wins Either Or", `subline`.
- Suggested `optionDefs`: `stages` (10 default), `choiceSeconds` (30–60), `minigameSeconds`.

## Build notes
- Start with the shell + 10 choices; add minigames as pluggable stage renderers (engine + phone/tv partials). Count the Cubes and Count the Rectangles are the quickest; Lay the Grass (114 cells) and Memory Poker are heavier.
- Put the rule copy for every choice in `content.js` since rules are revealed live.
- Tie-break ranking by total score, then earliest final-stage score, then draw.

## Test checklist
- Stage sequence and timer transitions (onTimer / host force); one action per player per stage; wrong answers & penalties; scoring math per minigame; private answers never leak in public/TV views; ended result payout; socket test of a 16-player session; phone/TV QA for at least the choice shell + one minigame.

## Sources
- [Einverne — S3 guide](https://games.einverne.info/guides/the-devils-plan-3)
- [tradergod/DevilsPlan — S3 index](https://github.com/tradergod/DevilsPlan)
- [魔鬼的計謀3 — Chinese Wikipedia](https://zh.wikipedia.org/wiki/%E9%AD%94%E9%AC%BC%E7%9A%84%E8%A8%88%E8%AC%803)
