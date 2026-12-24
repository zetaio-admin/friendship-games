# Unknown — S2 · Day 2

| | |
|---|---|
| **Season** | The Devil's Plan: Death Room S2 (2025), Day 2 main match |
| **Players** | 12 in the show → **8–12** |
| **Tier** | A |
| **Priority** | 9 |
| **Effort** | M |
| **Suggested id** | `unknown` |

## Premise
An induction race: players roll a six-coloured cube across a colour board toward the centre while hidden rules — revealed only piece by piece every few rounds — keep changing what landing squares, the top face and neighbouring spaces actually do.

## Show rules (per the S2 episode summaries)
- **Board:** a colour-coded board with a centre/finish; six-colour cube pieces.
- **Movement:** roll the cube and move; the landing square, the cube's top face and its neighbours can trigger effects.
- **Hidden rules:** the dealer applies effects first and **progressively reveals the hidden rules** as the game goes (every 5 rounds in the recaps). Players race to infer the rules while racing to the centre.
- **Scoring:** the first to reach the centre/finish earns Pieces (3 Pieces in the show, per the recap).

## Party adaptation
- 8–12 players; each player has a colour-cube token on the shared TV board; phones show "Roll" and any choices; server rolls the cube (seedable rng for tests) and applies the hidden rule set for the game.
- Rule sets: write 3–4 handcrafted rule packs for a board (e.g., white square = back to start; white-top piece = back to start; matching neighbour = extra step; etc. — **verify the show's rules before coding**). One pack is chosen at `createGame`; a schedule reveals one rule every N rounds (default 5; `optionDefs`: `rulesRevealEvery`, `roundSeconds`, `maxRounds`).
- Host can pause or force-advance rounds (`endRound` resolves any pending choice with the default).
- Payout: instead of first-only, rank by finish order (finishers by finish round, then furthest progress) — suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2** (or keep first +3 and pay 2nd/3rd if the table agrees; document it).

## TV / phone split
- **TV:** the colour board with all tokens, the cube roll animation + result, the rule reveal card when a hidden rule is disclosed, the rulebook (known rules list), finish order, standings.
- **Phone:** Roll button when it's your turn (or simultaneous rolls per round — pick one and document; the show suggests per-player rolls in turn order), pending effect notices ("slide 2", "back to start"), your known-rules notes, your position.

## Engine sketch
- State: `board` cells with colours + neighbours, `rules[]` (hidden rule pack, indices + reveal schedule), `revealedRuleIds`, `players[id] = { pos, finishedAtRound, roll }`, `turnIndex` or per-round rolls, `events`, timer.
- Actions: `{ type:'roll' }`, optional `{ type:'choose_effect', option }` when a rule presents a choice. Server computes roll via deterministic rng and applies the rule chain (cap chain length to avoid loops).
- Host: `endRound` force-advances (auto-roll / default effect), pause/resume.
- Result: ranking by finish order then progress; payout; `headline` = "<name> solves the Unknown".
- Redaction: hidden rules never sent until revealed (TV gets only revealed rules + rule-reveal events).

## Build notes
- Board design and rule packs are the content work; keep the rule set explainable in 1 sentence each so TV reveals land.
- Deterministic rng & rule chain tests are essential (the rules are the whole game).

## Test checklist
- Rule pack application & chaining caps; reveal schedule; roll & movement validation; finish detection & ranking; host force/pause; redaction of hidden rules; payout; socket test + browser QA.

## Sources
- [The Devil's Plan: Death Room — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S2 guide](https://games.einverne.info/guides/the-devils-plan-2)
- [tradergod/DevilsPlan — S2 index](https://github.com/tradergod/DevilsPlan)
