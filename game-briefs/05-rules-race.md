# Rules Race — S1 · Day 2

| | |
|---|---|
| **Season** | The Devil's Plan S1 (2023), Day 2 main match |
| **Players** | 12 in the show → **8–12** |
| **Tier** | A |
| **Priority** | 4 |
| **Effort** | M |
| **Suggested id** | `rules-race` |

## Premise
A chaotic dice race where players don't just move — they write the rules. Each player secretly writes a personal rule, the table shares one group rule, and office squares let players bend the game further. Finish order decides big point swings.

## Show rules (from the show recap / Namu Wiki)
- **Prep phase (120 min in show):** each player builds one **personal rule** from coloured letter blocks (at most one block of each colour). Rules must be grammatical, name subject/action/object, and not contradict the game state (e.g. "prisoners move forward" is rejected). Rules are registered privately; only the fact that a rule *fires* is revealed. **Turn order = number of letters in the personal rule** (shortest first; ties by RPS).
- **Group rule:** one rule applying to everyone, chosen at an office from colour-coded phrase categories — yellow = who takes a turn; blue = prison/dice conditions; green = actions (gain an escape ticket, roll the special die, move to the player ahead, reverse one…). Landing on an office can instead change the current group rule.
- **Dice:** standard die faces **1, 1, 2, 3, prison, escape prison**; special die **1, 2, 2, 3, 3, 3** (used only when a special rule triggers).
- **Board:** 4 offices. Rolling `prison` sends your token to the prison cell; prisoners leave on their next turn by rolling `escape prison` or spending an escape ticket, then roll immediately. Landing on an office **by die roll** grants one of: gain an escape ticket, roll again, register/change the group rule. Landing on an office via a rule gives no benefit. Your turn ends right after the basic roll; group-rule activation and ticket escapes happen before rolling. Personal rules can fire multiple times; several firing rules apply in registration order.
- **Scoring (show, 12 players):** 1st **+3**, 2nd **+2**, 3rd **+1**; 10th **−1**, 11th **−3**, 12th **−5**.

## Party adaptation
- **Free-text letter-block rules cannot be auto-adjudicated.** Replace them with a **curated pool of machine-executable rule cards** (personal rules + group rules), each with a clear `trigger`/`effect` schema the engine can run deterministically (e.g. "When I roll a 1: move +1 extra", "When anyone rolls prison: I gain a ticket", "Rolls of 1 count as 2 for me"). Show a "rule fired" event so the table sees it.
- Shorten prep to a draft: each phone sees 4 random personal rule cards and picks 1 (secret); reveal firing only. Group rule is picked at offices via a modal list.
- `optionDefs`: `roundSeconds` / race length (e.g., "first to the finish" with a hard round cap), `personalRuleCards` on/off, `dice` speed.
- Payout scaled to N: suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**.
- Timeouts: if a player doesn't roll/choose an office option within their turn timer, auto-roll and default to "gain escape ticket"; host `endRound`/force skips stalls.

## TV / phone split
- **TV:** race track with all tokens, animated dice faces, prison cells, public "rule fired" ticker, office markers, finish order and live placings.
- **Phone:** your secret personal rule (always visible), your current options (Roll, use ticket / escape, office choice, group-rule choice when applicable), "waiting for X's turn", ticket count, your position.

## Engine sketch
- State: `track` length + office/prison indices, `players[id] = { pos, inPrison, tickets, personalRuleId, ruleFiredCount, finishedAt }`, `groupRule`, `turnOrder[]`, `turnIndex`, `pendingChoice` (office / group rule / ticket escape), `diceSequence` via seeded rng, `events[]`, `timer`.
- Actions: `{ type:'choose_personal_rule', ruleId }` (prep), `{ type:'roll' }`, `{ type:'office_choice', choice:'ticket'|'reroll'|'group_rule', ruleId? }`, `{ type:'escape' }`. Host `endRound` = force current player's turn default; pause/resume clock.
- Rule engine: pure `applyRules(state, context)` over personal rules (for the roller) in registration order, then the group rule; emits `rule_fired` events (id + display text) without revealing the full rule text.
- Result: finish order (finish time; anyone unfinished ranked by position, then furthest progress); `points` per suggested payout; `headline` = "<name> wins Rules Race".

## Build notes
- Design **12–16 personal rule cards** and **8–10 group rule cards** with small composable triggers/effects; keep them funny but simple to test. Avoid rules that create infinite loops (cap chain depth).
- Dice RNG must be server-authoritative and deterministic per turn for tests.
- Check the show's exact phrase categories if you want closer flavour; the engine does not depend on them.

## Test checklist
- Turn order by rule length; dice face distributions & prison/escape flow; office benefits only on die-roll landings; ticket escape before rolling; rule card firing order & visibility; group rule replacement; finish order & payout; force/timeout defaults; redaction of personal rules from other phones; socket integration over a 8-player race; QA screenshot of track + race finish.

## Sources
- [The Devil's Plan — Wikipedia (S1)](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Namu Wiki — S1 Day 2 (Rules Race detail)](https://en.namu.wiki/w/%EB%8D%B0%EB%B8%94%EC%8A%A4%20%ED%94%8C%EB%9E%9C(%EC%8B%9C%EC%A6%8C%201)/2%EC%9D%BC%EC%B0%A8)
- [Dexerto — Rules Race & S1 games explained](https://www.dexerto.com/tv-movies/the-devils-plan-games-explained-2310672/)
- [S01E03 transcript](https://www.springfieldspringfield.co.uk/view_episode_scripts.php?episode=s01e03&tv-show=the-devils-plan-2023)
