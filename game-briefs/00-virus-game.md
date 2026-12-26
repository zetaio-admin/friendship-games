# The Virus Game — S1 · Day 1 (implemented)

| | |
|---|---|
| **Season** | The Devil's Plan S1 (2023), Day 1 main match |
| **Players** | 12 in the show → **7+** here (no upper limit) |
| **Status** | **Implemented** — the reference game module and the template for every other game |
| **Files** | `public/games/virus/{engine,content,player,tv}.js`, `player.css`, `tv.css`; `test/virus-engine.test.js` |
| **Players label / duration** | 7+ players · 45–120 min |

## Party composition (7+ players, no upper limit)
- 7 players (minimum): 2 Terrorists, 1 Researcher, 1 Journalist, 1 Officer, 2 Ordinary Citizens (1 antibody holder), no Fanatic.
- 8 players: 2 Terrorists, 2 Researchers, 1 Journalist, 1 Officer, 2 Ordinary Citizens, no Fanatic.
- 9–12 players: 2 Terrorists, 2 Researchers, 1 Journalist, 1 Officer, 1 Fanatic + (N − 7) Ordinary Citizens.
- Scaling formula (any N ≥ 7): Terrorists = max(2, floor(N/6)); Researchers = N==7 ? 1 : max(2, floor(N/5)); Journalists = max(1, floor(N/8)); Officers = max(1, floor(N/8)); Fanatics = N ≥ 9 ? max(1, floor((N−1)/8)) : 0; Ordinary Citizens fill the rest (always ≥ 2 so the antibody holder stays hidden). Examples: 15 → 2T/3R/1J/1O/1F/7C; 16 → 2T/3R/2J/2O/1F/6C; 18 → 3T/3R/2J/2O/2F/6C; 24 → 4T/4R/3J/3O/2F/8C.

## Show rules (summary)
- 12 players each hold a public number (1–N, 1 and N adjacent) and a secret role: Terrorists (2), Ordinary Citizens (one secretly carries antibodies), Researchers (2), Journalist, Officer, Fanatic.
- Terrorists spread a virus along the circle of numbers; infected players die two rounds later unless cured; Researchers run cure missions on the antibody holder; the Officer hunts Terrorists; the Journalist investigates; the Fanatic wants to die. Citizens win when both Terrorists die or the cure is completed; Terrorists win when everyone but the antibody holder is dead.
- Pieces reward winners and role goals; sealed role guesses add bluffing incentives.

## Party implementation (what exists)
- **Dealing → playing → ended** with 10–60 minute rounds driven by the engine timer; host pause/resume/end-round.
- Phones: role card, abilities (Virus, Bullet, Antidote, Develop Cure, Investigate, Shoot, Test, Sealed role guess), private notices, table/log views.
- TV: dramatic draw, live dashboard, round-transition reveal queue, role/death reveals, final reveal with role breakdown, sealed guesses and Secret Keeper bonus.
- Points: Terrorist 4 on win; Citizen +1 win/+1 survive; Researcher +1 win/+1 cure; Journalist +1 win/+1 survive; Officer 4/3/2/1/0 for killing both Terrorists by round; Fanatic 3/2/1/0 by death round; sealed guess ±2/−1; Secret Keeper +3; results as `result.points` deltas settled into the session score and profile.

## Why it is on the shelf
12 players, individual point deltas, zero props (roles, numbers and actions all live on phones + TV), and a pure engine that already runs over the platform's socket contract.

## Reference for new games
Use this module as the pattern for:
- pure engine + `publicView`/`playerView` redaction,
- `state.round` / `state.roundMs` / `state.timer` for host clocks,
- event queues on the TV for reveals and sounds,
- `result.points` + `result.players` + `winnerLabel/headline/subline`,
- unit tests in `test/virus-engine.test.js`, socket integration in `test/platform-socket.test.js`, browser QA in `scripts/qa-smoke.mjs`.
