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

## ✅ Implemented (this repo)

Shipped as `public/games/rules-race/` (`rules.js`, `engine.js`, `content.js`, `player.js`, `player.css`, `tv.js`, `tv.css`, `bot.js`), registered in `src/games.js` + `src/bots.js`.

- **Players & flow:** 8–12 players. **Dealing** draws a private racer/seat number (only used as the turn-order tiebreak). **Prep draft** (configurable 30/45/60 s; default 45): each phone is dealt **4 personal rule cards** and secretly picks 1 — the card stays pinned to that phone for the whole race. **Turn order** = letter count of the chosen personal rule (A–Z only; shorter acts first), ties by lower seat draw. If the draft timer or host force resolves first, unpicked hands auto-pick their first card.
- **Rule-card pool:** 16 curated machine-executable **personal** rules + 9 **group** rules (`rules.js`), each with a trigger (`roll` faces / `prison` / `escape` / `office`, self or anyone) and effect (`+move`, `+escape ticket`, everyone-else ticket, ignore-prison-as-1). Personal rules can fire on anyone's roll and fire in **registration (pick) order**, then the current **group rule** last. A finished player's personal rules stop firing.
- **Secrecy:** personal rule text/cards are only ever in the owner's phone view (and revealed in the final result). Public events show “<Name>'s personal rule fired” with no text; the owner gets a private notice + dramatic alert. TV, other phones and host payloads never contain personal rule text/id while the race is live.
- **Board & dice:** 4 evenly spaced **office tiles** inside a configurable track (10/14/18/24 tiles; default 14). Standard die faces **1, 1, 2, 3, PRISON, ESCAPE PRISON**. Numbers move; PRISON sends the token to the separate **prison cell** (position saved); ESCAPE PRISON frees a prisoner who then rolls immediately (free players rolling it do nothing); spending an **escape ticket** frees you before rolling and rolls immediately. While in prison numbers do nothing; tickets can still be gained from rules.
- **Offices & group rule:** landing on an office **by die roll** offers **escape ticket**, **bonus roll** (never opens another office), or **replace the group rule** with one of two offered cards (current rule never offered). Rule movement onto an office gives no benefit. The current group rule has no initial value; the first office choice can set one and it is shown persistently on the TV and every phone. Group-rule changes trigger a TV big-reveal.
- **Timers/host controls:** per-turn timer (15/20/30/45 s; default 20) auto-rolls when it expires; office choice timeout/force defaults to an escape ticket; host can pause/resume, force the current step, exclude a player, or restart. No between-round waiting (turn-based continuous).
- **Finish & payout:** reaching the finish tile finishes the player; finish order sets placing; finished players are skipped. The race ends when everyone has finished. Payout: **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**, everyone else 0. Result players include rank/seat/pos/finishOrder/letters/ruleId/ruleText/ruleFiredCount/points/team; result headline `<name> WINS RULES RACE`.
- **TV UI:** serpentine **tile board** (Start → offices → Finish; numbered tiles with readable corner numbers/labels, office flags + briefcase mark, checkered finish), animated racer tokens with cameo + seat + short name (dense cluster on the start tile, current player ringed), separate **prison cell** holding jailed tokens, dice panel with current player + animated die face + last roll, persistent prominent **GROUP RULE** card, finish-order rail, live feed ticker (personal-rule fired lines tagged, not colour-only) and the final 2-column ranking screen with all personal rules + group rule revealed. Dealing draw screen and 7-slide TV briefing included.
- **Phone UI:** draw the racer card; prep 4-card draft with select + confirm (sticky confirm, no truncation, readable at 320 px); pinned secret **PERSONAL RULE** card (only-you-see cue, letters, category, FIRED ×N badge after firing); compact public **GROUP RULE** strip; one hero: big **ROLL THE DIE** / **ROLL TO ESCAPE**, ticket escape button, office choice (ticket / roll again / two group-rule cards), or calm waiting card with last roll; 3-stat strip (tile / tickets / status); own-rule dramatic alert, calm non-blocking alerts for others' fired rules / group-rule changes / finishes; rules overlay + pre-game briefing (`briefingHTML`).
- **Options:** `trackLength` (10/14/18/24, default 14), `turnSeconds` (15/20/30/45, default 20), `prepSeconds` (30/45/60, default 45). Sandbox test rooms pick the quickest numeric options (10/15/30).
- **Bot brain (`bot.js`):** picks its shortest rule, spends a ticket when jailed, rolls, and picks ticket/bonus-roll/group-rule at offices; full sandbox test-bench races auto-play and settle.
- **Tests/QA:** `test/rules-race-engine.test.js` (22 tests: turn order, dice/prison/escape, ticket, office benefits, rule movement/office rule, group rule, registration order, redaction, timeouts, host force/pause/resume, exclusion, finish order/payout, RNG, describePlayerAction); `test/rules-race-socket.test.js` (2: briefing gate → draw → private draft → first roll over 8 phones + full bot-bench race/settle/cleanup); `npm run qa:rules-race` browser QA (full 8-phone race; screenshots in `qa/rules-race/`: briefing, deal, prep, turn, waiting, office, group-rule reveal, prison, race mid, result at TV 1920/1366 + phone 390/320, rules overlay).


## Sources
- [The Devil's Plan — Wikipedia (S1)](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Namu Wiki — S1 Day 2 (Rules Race detail)](https://en.namu.wiki/w/%EB%8D%B0%EB%B8%94%EC%8A%A4%20%ED%94%8C%EB%9E%9C(%EC%8B%9C%EC%A6%8C%201)/2%EC%9D%BC%EC%B0%A8)
- [Dexerto — Rules Race & S1 games explained](https://www.dexerto.com/tv-movies/the-devils-plan-games-explained-2310672/)
- [S01E03 transcript](https://www.springfieldspringfield.co.uk/view_episode_scripts.php?episode=s01e03&tv-show=the-devils-plan-2023)
