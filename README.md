# Friendship Games 🎭☣️

A **session-based, multi-game party platform** (TV + phones). Six games ship today — **The Virus Game**, **Rules Race**, **Remove One**, **Hidden Word**, **Gem Black Market** and **Time Auction** — and every game is a drop-in module that runs on the same server, the same Vercel deployment, and the same persistent player profiles. Game briefs for the remaining games (sourced from The Devil's Plan S1–S3) live in [`game-briefs/`](./game-briefs/README.md); the shortlist with season + episode positions is in [`game-briefs/SUGGESTIONS.md`](./game-briefs/SUGGESTIONS.md). Inspired by the Devil's Plan games.

- 🏠 **Landing page** (`/`) — mobile-responsive, platform-first marketing homepage: hero, how-it-works, a **live game shelf** (hydrated from `/api/games`, so any game registered in `src/games.js` gets a card automatically), The Virus Game spotlight, roles, features, FAQ and CTAs into `/play`, `/host` and `/tv`. Self-contained (no external fonts/scripts). Old join links like `/?session=CODE` automatically redirect to `/play?session=CODE`.
- 🎙️ **Host dashboard** (`/host`) — a session is one **game night**. A session host (authorised by a one-time **creation UUID**) creates the session, sets the **starting points every player joins with**, shares the join code / QR / TV link, manages members, and picks **which game to play next — any game, any order, as many times as they like**. During a game the host controls the live clock (pause / resume / force-resolve), can **↻ Restart game mid-play** (discards the running game with no points awarded and starts the same game fresh — everyone redraws), can **↩ Return to lobby** from any in-game panel (briefing, draw, play or result) to send everyone back to the waiting room — unfinished games award no points/history, finished games keep their settled points — and can **Remove** a player at any time (between games, during the briefing/draw, mid-game or after the result: removed from the live game immediately where applicable, phone kicked out of the session, and removed from the session). Host actions apply immediately with **no native browser alert/confirm dialogs**. Between games the host sees **tonight's standings**. Pressing **End session** freezes and reveals the **final ranking** on the host dashboard, TV and every phone — highest game-night score wins — with *Return to lobby* (undo) and *Close session* (disconnect everyone).
- 🛡️ **Admin console** (`/admin`, protected by `ADMIN_KEY`) — **numbers-first**: the overview shows only the important numbers (Open sessions, Global users, Games played, Points in circulation) plus a compact sessions list. Click a session to open its **detail drawer** (host, players, games, starting points, log entries, current game + round/waiting, last game, created) with **Activity log**, **Share log with host**, **Close** and **Delete**. Everything else lives in tabs: **Sessions · Test bench · Keys · Users & points · Settings · Games** (deep-linkable via `/admin#test-bench`, `#keys`, `#users`, `#settings`, `#games`, `#sessions`). **Game test bench** spins up a sandbox room filled with auto-playing bots (or join one phone as a human seat); the **privileged action log** lets admin see what every player did for any game, live or finished, and share it with the host.
- 📱 **Players** (`/play`) — join a session on their phone with the code/QR. Every player **starts the game night with the session's configured starting points**; each finished game adds its point delta to their **game-night score** (tracked per session) and to their **all-time profile** (opaque HttpOnly cookie, persists across sessions on the same phone). The phone UI is deliberately decluttered: `/play` landing is just the join card; after joining the waiting room says **"You're in, {name} · Waiting for the host"** with the session code/next game and buttons **How to play** (`#rules-btn`, lazy-loads the game's real rules), **Roles & characters** (`#characters-btn` when the upcoming game exports `showCharacters`, e.g. Virus character cards) and **Leave** — rosters, standings and points live on the TV. **Instructions are always on the phone:** when a game starts the phone opens on the pre-game **briefing** screen (full scrollable rules via the game's `briefingHTML`, plus **Roles & characters**), and a **?** rules button stays in the header during the draw, play and result screens so anyone can re-read the rules mid-game. When the host ends the session they get a personal summary ("You finished #N", points tonight/all-time, "Final ranking and standings are on the TV").
- 📺 **TV screen** (`/tv`) — enter the session code; shows the join QR, a bold auto-fit **player-name grid** (up to 20 players fit in 4×5 without scrolling or clipping), the global leaderboard and a rules carousel while waiting, then plays the game's full **pre-game briefing guide** (slide deck with Prev/Next + auto-advance) before the draw opens, and hands the screen to the active game's TV module (draw, live dashboard, cinematic reveals, sounds, final reveal). In **The Virus Game** the live dashboard seats every player on a true **circle**: living players show a classical cameo human emblem + name + number; when eliminated, the cameo is **disabled and very faint** and replaced by an ornate emblem of their true role (plague-star virion, laurel wreath, alembic, all-seeing eye, duelling pistol, flame), with the round hub at the centre. The right rail is a **PUBLIC LOG** — deaths and cure-research results grouped by round, latest round first — with a clickable **Full log** tab (or `L`) that opens the complete log overlay; the same public log is available on every phone (Log → **Public info**; eliminated viewers get a **Public log** nav tab).
- 🎮 **Pluggable games** — each game is one self-contained folder `public/games/<id>/` (engine + phone UI + TV UI + CSS + copy). Register one import in `src/games.js`; it appears in the host dashboard picker and works in every session. Shipping: **`virus` — The Virus Game** (S1), **`rules-race` — Rules Race** (S1), **`remove-one` — Remove One** (S2), **`time-auction` — Time Auction** (S2), **`hidden-word` — Hidden Word** (S3) and **`gem-black-market` — Gem Black Market** (S3).
- 🗃️ **In-memory live games + backend database** — live game rooms are fast process memory, written through to a KV database after every mutation (and rehydrated from it on demand). Users, sessions, keys, settings, history and room snapshots live in the database. Zero-config in-memory by default; **one env var pair enables Upstash Redis** (free tier) — see “Database / free backend service” below.
- 🎨 **Midnight Studio theme** — deep slate canvas (`#0a0c11`), layered panels, off-white type and one electric-indigo accent (`#9a8cff`), heavy grotesk display type, hairline borders, soft elevation, no halftone/hard-sticker styling. Kahoot-like clarity: the TV is the big show, phones stay quiet and focused. Theme tokens live in `public/css/kit.css`; landing (`landing.css`), TV, phone, host and admin all share them.
- 🔊 Procedural Web Audio on the TV (no files), 📱 installable PWA that also works as a plain web page, 🔒 no player URLs, server-side redaction, 💬 no in-app chat (players scheme face-to-face).

> Fan-made project, not affiliated with Netflix or the show.

---

## Quick start (local game night)

```bash
npm install
npm start            # → http://localhost:3000  (landing page)
```

1. **Admin** — open **http://localhost:3000/admin** and log in with the admin key (local dev default: `dev-admin`; set `ADMIN_KEY` in production). Generate a **session creation key** (UUID) and copy it.
2. **Host** — open **http://localhost:3000/host** (on your phone or laptop), paste the creation key, enter your name, a session name, and the **starting points every player joins the game night with** (blank = platform default). You get a **session code**, a **QR code** for phones, and a **TV link**.
3. **TV** — on the laptop connected/mirrored to the TV open **http://localhost:3000/tv** and enter the session code (or open the TV link from the dashboard, which pre-fills it). Click once anywhere to allow sound; `F` toggles fullscreen.
4. **Players** — players scan the QR / open the URL on their phones (**`/play?session=CODE`**), enter a name, and wait in the session waiting room. Games have a meaningful **minimum** and **no upper limit**: The Virus Game needs **7+**; Rules Race, Remove One, Hidden Word and Time Auction start at **2+**; Gem Black Market needs **8+**. New players' global balance starts at the configured starting points. The marketing homepage lives at **`/`**; players who open `/` can tap **Join a session** to get to `/play`.
5. **Start a game** — the host dashboard shows the live member count vs. the game's limits. Pick the game (The Virus Game, Rules Race, Remove One, Time Auction, Hidden Word, Gem Black Market, …) and its options, then **Start** — **every game clock is set by the host in Game setup before each game starts**: The Virus Game round length; Remove One play-two/keep-one timers; Time Auction lots, time budget, bid window and reveal timers; Hidden Word pick/clue/guessing timers; Rules Race track length, turn, office-choice, rule-draft and rule-change timers; Gem Black Market rounds, swap-turn timer, opening-bid timer and peek cost. The TV and every phone open on the **pre-game briefing** (full rules on phones, how-to-play slides on the TV); when everyone is ready the host taps **▶ Start game — open the draw** (`#start-dealing-btn`), phones show the game's draw/ready screen, and the host taps **Begin Round 1** once everyone has drawn. During play the host can pause/resume the clock or force the current step to resolve. When the game ends, the point deltas are immediately added to every player's **game-night score** (and all-time profile); the host taps **Return everyone to the waiting room** and picks the next game — any game, any order.
6. **End the game night** — when the host presses **End session**, the final ranking is revealed on the host dashboard, TV and every phone: the highest game-night score wins (ties share the rank). *Return to lobby* undoes it; *Close session* disconnects everyone and the closing message names the winner(s).

Requirements: Node 20+. No database, no accounts, no external services needed for local play.

**PWA:** over HTTPS (Vercel/deployed) or localhost, phones can “Add to Home Screen”. On plain LAN HTTP it still works in the browser — installing just isn't offered. Refreshing is always safe (seated via cookie).

---

## How The Virus Game works

Full beginner-friendly instructions, role cards, tips, a secrecy guide, and the points table are in the app (TV rules carousel / `R` overlay, and the phone's **My card** tab). Short version:

### Roles (7+ players, no upper limit)

| Players | Terrorists | Ordinary Citizens (1 secretly has antibodies) | Researchers | Journalist | Officer | Fanatic |
|--------:|-----------:|---------------------------------------------:|------------:|-----------:|--------:|--------:|
| 7  | 2 | 2 | 1 | 1 | 1 | — |
| 8  | 2 | 2 | 2 | 1 | 1 | — |
| 9  | 2 | 2 | 2 | 1 | 1 | 1 |
| 10 | 2 | 3 | 2 | 1 | 1 | 1 |
| 11 | 2 | 4 | 2 | 1 | 1 | 1 |
| 12 | 2 | 5 | 2 | 1 | 1 | 1 |
| 15 | 2 | 7 | 3 | 1 | 1 | 1 |
| 16 | 2 | 6 | 3 | 2 | 2 | 1 |
| 18 | 3 | 6 | 3 | 2 | 2 | 2 |
| 24 | 4 | 8 | 4 | 3 | 3 | 2 |
| 25 | 4 | 7 | 5 | 3 | 3 | 3 |

The minimum is **7** because a real game needs the full core (Terrorists, Researcher, Journalist, Officer) plus at least two Ordinary Citizens so the antibody holder stays hidden. Above that the role counts **scale automatically with no upper limit**:
- **Terrorists:** 2, +1 per 6 players (3 at 18–23, 4 at 24–29, 5 at 30–35…).
- **Researchers:** 1 at 7, 2 at 8–14, then +1 per 5 players (3 at 15–19, 4 at 20–24…).
- **Journalists:** 1, +1 per 8 players (2 at 16–23, 3 at 24–31…).
- **Officers:** 1, +1 per 8 players (2 at 16–23, 3 at 24–31…).
- **Fanatics:** none at 7–8, then 1 at 9–16, 2 at 17–24, 3 at 25–32….
- **Ordinary Citizens:** everyone else (always at least 2).

Every player has a **public number** (1–N). The antibody holder is chosen secretly among ordinary citizens — nobody knows who, not even them, until the end.

### Teams & winning

- **Citizens win immediately** when **all Terrorists are dead** OR the **cure is developed**.
- **Terrorists win immediately** when **all citizens are dead** — every Ordinary Citizen (including the antibody holder), every Researcher and the Journalist. Living neutrals (Officer, Fanatic) do not keep the game alive.
- **8-player round limit:** an 8-player game ends at the **end of round 7** — if any Terrorist is still alive, the Terrorists win; otherwise the Citizens win. (Only 8-player games have this cap; 7 and 9+ player games do not.)
- **Officer** and **Fanatic** are neutrals chasing points; they don't win/lose with a team.
- If the **antibody holder dies before the cure is complete, the cure becomes impossible** — Citizens can only win by eliminating all Terrorists.
- **TV hints:** every secret phone action (virus, bullet, antidote, research, investigate, shoot, self-test) shows a faint **“Secret action performed”** side note on the TV with no names or details. A sealed role guess is **not** shown as a secret action: the TV states **“Someone guessed #N Name’s role”** — naming the guessed player only, never the guesser and never the guessed role.

### Actions (phone, during any round)

- **Terrorists** (all know each other): one **shared Virus** (once per game, seeds patient zero) · each has one **Bullet** and one **Antidote**.
- **Researchers** (know each other; a 7-player game has a single Researcher): **Develop Cure** — one mission per round, shared. Success only on the living antibody holder. Result announced at the end of the round in the round results; two successes complete the cure and win immediately.
- **Journalist**: **Investigate** once per round — privately learn a character (never antibody status).
- **Officer**: **Shoot** once per round, every round.
- **Everyone**: **Test Yourself** once per game; **Seal a Role Guess** once per game.
- **Fanatic**: no abilities (6–8 player games have none).

### Virus & circle

- Spreads along the **circle of numbers** (1 and N are neighbours): from the round **after** seeding, one new number each direction per round; **dead players are skipped**.
- Infected in round R → **dies at the start of round R + 2** unless cured. **Antidote** given to an infected player cures them immediately; if given in the same round they were infected (while they are the wave's advancing front) it **stops the virus spreading in that direction forever**. Given in a later round it still cures them (saving their life) but the wave has already passed and keeps spreading. Given to a healthy player it is wasted silently. The privileged action log records which of these happened.
- The **antibody holder** recovers every round and never dies from the virus (a bullet still kills them) but passes it on.
- At the start of every round from round 2 the TV announces: **cure progress**, **virus deaths**, **infected count** (a count, never names). Deaths always reveal name + number + character — never antibody status. The **infected count reported when a round ends is for that just-concluded round** (captured before the next round's spread/deaths): seeded in round 1 → 1 infected at the end of round 1, then 3 at the end of round 2 (patient zero + the two neighbours infected at the start of round 2). If the virus is seeded in round 2, round 1 ends with 0, round 2 with 1, round 3 with 3.
- **Public info log:** the TV's right rail lists every round's cure-research result and deaths (virus or eliminated, with revealed role), grouped by round newest-first; the **Full log** tab / `L` key opens the full-screen version. Players can read the exact same log on their phone (Log tab → **Public log**; eliminated players get a dedicated **Public log** nav tab). Each player's **Private log** items carry an `HH:MM` timestamp. Public-event alerts are **loud sound + haptic only on phones** — no blocking visual overlay, so a player mid-action is never interrupted (private self-test/investigation results and your own elimination overlay still appear on your phone).

### Result screen — how the win happened

When the game ends, the TV result screen (`HOW THE WIN HAPPENED` / `.tvr-why`) and every phone result screen (`WHY THIS RESULT` / `.res-why`) explain the outcome from the engine's `result.win` data (`winExplanation`):

- **Cure developed** — names the Researchers and each successful mission (round, Researcher, target = antibody holder), the round the cure completed, how many Terrorists were still alive and any earlier misses.
- **All Terrorists eliminated** — each Terrorist with the round and cause (shot by the Officer, the Terrorists' bullet, the virus, removed by the host) and the round the last one went out.
- **All citizens eliminated** — how many citizens were down, the round the last one went out and a breakdown by cause.
- **8-player round-7 cap** — states the round-7 outcome (a living Terrorist wins; with no Terrorist alive the Citizens win).

The TV shows up to four compact evidence rows; the phone keeps the two most important rows visible and puts the rest under an expandable **More detail (N)** row.

### Points

| Role | Points |
|---|---|
| **Terrorist** | **4** each if Terrorists win (even dead). 0 otherwise. |
| **Ordinary Citizen** | **1** if Citizens win, **+1** if they survive. |
| **Researcher** | **1** if Citizens win, **+1** if the cure is developed. |
| **Journalist** | **1** if Citizens win, **+1** if they survive. |
| **Officer** (neutral) | Only if the Officer **personally shoots BOTH Terrorists**: 4/3/2/1/0 by round of the second kill (R2/R3/R4/R5/R6+). Else 0. |
| **Fanatic** (neutral) | Any death: round 1 → 3, rounds 2–3 → 2, round 4 → 1, round 5+ or alive → 0. |
| **Sealed Role Guess** (everyone) | Once per game guess a living player's character (not yourself or partner). Sealed until game end. **Correct:** guesser **+2**, target **−1**. **Wrong:** guesser **−1**. |
| **Secret Keeper bonus** (everyone) | Every player correctly guessed the **fewest** times (0 if nobody got it right) receives **+3** (ties share). |

Sealed guesses are the built-in incentive not to reveal identities. The TV only announces that a player's role was guessed (never the guesser or the guessed role); guesses resolve and score at the end, so they don't act as a second investigation. Points can go negative. Game-night totals = the session's starting points + every game delta played in that session (the highest total wins when the host ends the session); the all-time profile total on that phone accumulates every delta across sessions.

**Edge decisions:** abilities via phone buttons; rounds default 60 min (host picks 10–60); dead Terrorist's personal bullet/antidote are lost while the shared Virus stays with the survivor; dead Researchers' surviving partner keeps going; antidote on a healthy player is consumed silently; guesses can't target yourself/your partner/dead players and ignore antibodies ("Ordinary Citizen" is correct for the holder).

---

## How Remove One works

Full rules are in the app (TV rules carousel / phone rules overlay, `public/games/remove-one/content.js`). Short version (**2+ players, no upper limit**):

- **Hand:** every player starts with the cards **1–8**. (Cards are rendered on your phone; no physical deck.)
- **Each round, step 1 — play two:** secretly pick **two available cards** and lock them in. Nobody sees them until every player has locked in, then all pairs flip face up.
- **Step 2 — keep one:** after seeing the whole table, secretly **keep one** of your two cards and return the other. Kept cards are revealed together. On the TV, the **player selections** (every pair, face up) now claim most of the centre stage: huge bold names + cards sized to **60–80% of the available middle space** for 8 players (6 players = 3×2), scaling down to a 3-row grid (9 = 3×3) for 9–12 players so every pair fits without clipping.
- **Winning the round:** any number kept by 2+ players is **void**. The **lowest unique kept number** wins: its owner scores that number in **card points** + **1 victory mark**. If every kept number is void, nobody scores.
- **Card economy:** the kept card is used up until the deck resets; the returned card sits out the next round, then comes back. All 8 cards reset after **rounds 6, 12 and 18** (every 6 rounds). In the 6th round of a cycle only two cards remain — the play is forced.
- **Checkpoints every 3 rounds:** tally = points scored since the last checkpoint + **1 per victory mark held**. The highest tally is **Safe** and earns **+2 toward the final score** (ties: more marks → most recent round win → lower pre-game draw). Then round points reset (marks stay).
- **Final score** = card points + victory marks + **2 per checkpoint title**. Ties: more marks → most recent round win → lower pre-game draw.
- **Game-night points by final rank:** 1st **+4**, 2nd **+2**, 3rd **+1**; second-last **−1**, last **−2**; everyone else 0.
- **The Draw:** the dealing phase draws a secret tie-break number (1–N) per phone — only it breaks a complete tie on score.
- **Options:** deck cycles (1/2/3 → 6/12/18 rounds, default 3), play-two timer (90/120/180/240 s; default 180 s), keep-one timer (40/60/90/120 s; default 90 s). The round-result screen waits for the host to press **Start next round**.
- **Timeouts / host force:** missing plays auto-play the two lowest available cards; missing keeps keep the lower played card. The host can pause/resume the clock or force the current step to resolve.

---

## How Rules Race works

Adapted from *The Devil's Plan* S1 Day 2 for **2+ players** on phones + a shared TV (no upper limit). Full rules are in the app (TV briefing slides / phone rules overlay, `public/games/rules-race/content.js`). Short version:

- **Dealing & prep draft:** every phone draws a private racer/seat number (used only as the draft tiebreak). Each phone is then dealt **4 pool personal rule cards** and may either secretly keep **1** of them or open **Build your own** and compose a custom rule from **WHEN** (I / anyone × roll faces 1–3 / prison / escape / office) + **THEN** — helpful (**move +1/+2**, **gain 1–2 escape tickets**, **ignore prison as a 1/2** when I roll prison) or **sabotage** (**retreat 1/2**, **lose all/1 tickets**, **miss next turn**, or — watching anyone — **steal 1 ticket**). A built rule gets canonical text, letter count and category (live preview + sticky confirm) and stays pinned to that phone until a rule-change window (draft timer 60/90/120 s; if it runs out, the first card is auto-picked). **Turn order** = letter count (A–Z) of the chosen rule, shortest first; ties go to the lower seat draw. Turn order stays fixed for the whole race.
- **Rule cards & builder:** **32** machine-executable pool **personal** rules + **22** pool **group** rules (`rules.js`), mixing helpful and sabotage cards, each with a trigger (`roll` faces / `prison` / `escape` / `office`, self or anyone) and an effect (`+move`, `+escape ticket`, everyone-else ticket, ignore prison as a 1/2, `retreat`, `lose_tickets`, `steal_ticket`, `skip_turn`, `lose_tickets_others`). `rules.js` also exports `buildPersonalRule(trigger, effect)` / `buildGroupRule(trigger, effect)` (deterministic `built_p_…` / `built_g_…` ids, canonical text/letters/category, validated grammar), stored in `state.customRules` (JSON/KV safe). The phone builder exposes the helpful and sabotage effect blocks. On every roll, matching **personal** rules fire in registration (pick) order, then the current public **group** rule last. A finished player's personal rules stop firing.
- **Rule-change windows:** after every **3 complete rounds** (each active player has taken one turn per round), a rule-change window opens before the host starts the next round. Every racing player gets **4 fresh pool cards** (never their current rule) and can secretly **swap** to one, **build a new custom rule** from the trigger+effect blocks, or **keep** their current rule; built rules are private like pool cards and appear in the final result. Finished players sit out and turn order never changes. The window has its own timer (30/60/90/120 s; default 60 s); if it runs out or the host forces it, undecided players keep their current rule.
- **Secrecy:** personal rule cards/text/ids — pool or built — live only in the owner's phone view (revealed in the final result; the privileged action log records the built rule text). TV/other phones/host payloads only show “<Name>'s personal rule fired” with no text; the owner gets a private alert.
- **Board & dice:** a rectangular perimeter frame track runs clockwise from Start to Finish around the board; the hollow centre is the large centre-stage **big die + current roller** (cameo, name, seat; idle states like *Now to roll* / *Pick your rule* / *Swap or keep?* / *Waiting for host*), and the **prison cell sits in the spare perimeter frame cell beside Start/Finish**. The configurable track (20 / 24 / 28 / 32 tiles, default 20) has **3 evenly spaced office tiles** and large faint office/finish watermarks. Standard die faces **1 · 1 · 2 · 3 · PRISON · ESCAPE PRISON**: numbers move; PRISON sends you to the prison cell (position saved; numbers do nothing while jailed) **except while you are still on the START tile (tile 0), where PRISON is ignored as `prison_blocked` (the face still counts for rules)**; ESCAPE PRISON frees a prisoner who rolls immediately; spending an **escape ticket** frees you and you roll immediately.
- **Offices & group rule:** landing on an office **by die roll** offers **take an escape ticket**, **bonus roll** (never opens another office), or **replace the group rule** — choose one of two offered pool cards (never the current rule) or **Build your own group rule** (anyone × roll/prison/escape/office → they move +1/+2, they gain 1–2 tickets, everyone else gains 1 ticket, ignore prison as a 1/2 on prison only, or sabotage: they retreat 1/2, lose all/1 tickets, miss their next turn, or everyone else loses 1 ticket). Rule movement onto an office gives no benefit. The group rule is public and shown persistently on the TV + every phone; changes trigger a loud flash-framed TV big-reveal.
- **Rounds vs turns (host-started rounds):** a **round** is one full cycle in which every active racer takes exactly one **turn**, in the fixed rule-letter order. A **turn** is a single player's roll (plus any office choice) — players take their turns one at a time, so the TV and phones show both the fixed **Round N** and whose turn it is (`TURN 2/8` / `Turn 2 of 8`). When every active racer has taken their turn, the round is complete and the race pauses (`step: 'wait'`, `awaitingNextRound: true`); the **host** moves the race on by pressing **Start Round N** (admin test bench: **Start round N**). The host dashboard shows separate **Round** and **Turn** readouts plus the phase (`ROUND 1 · TURN 2/8 · ROLL · Name`). After rounds 3, 6, 9… a rule-change window opens before the host gate. Finished players are skipped.
- **Sequential TV replay & phone HUD:** the TV replays every roll first (big centre die + roller), then each consequence one at a time before the next action; the finish reveal shows the die face, rolled result and `from → FINISH` tile. Every phone carries a persistent tile-position HUD (tile, progress bar with office/finish markers, tickets, prison/skip status), a sticky secret personal rule card and a compact public group rule; a jailed player with tickets sees the primary **USE TICKET & ROLL** button highlighted. Sabotage/prison-blocked notices are calm inline alerts (TV big-reveals stay on the TV only).
- **Finish & payout:** reaching the finish tile finishes that player (finish order = placing); the race ends when everyone finishes (remaining players rank by furthest tile, tickets, seat draw). Final rank pays **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**, everyone else 0.
- **Host controls & timers:** the turn timer (30/40/60/90 s, default 40) auto-rolls when it expires; an office-choice timeout/force takes the escape ticket; a rule-change window timeout keeps current rules. The host can pause/resume the clock, force the current step (`endRound`), exclude a player (`excludePlayer`) or restart. The final result reveals all personal + group rules.
- **Options (all configured by the host before the game):** race length (`trackLength` 20/24/28/32, default 20), turn timer (`turnSeconds` 30/40/60/90, default 40), office-choice timer (`officeSeconds` 20/30/40/60, default 30), rule-draft timer (`prepSeconds` 60/90/120, default 90) and rule-change timer (`changeSeconds` 30/60/90/120, default 60). Sandbox test rooms pick the quickest numeric options (20/30/20/60/30).

**Files:** `public/games/rules-race/{rules,engine,content,player,tv}.js`, `player.css`, `tv.css`, `bot.js` · engine tests `test/rules-race-engine.test.js` (+ `test/rules-race-round-turn.test.js`) · socket integration `test/rules-race-socket.test.js` · browser QA `npm run qa:rules-race` (screenshots in `qa/rules-race/`).

---

## Pre-game briefing gate (every game)

Every game in a **real session** opens in a pre-game **briefing** phase (`room.phase === 'briefing'`) before the draw. The host must always click a button before play can start, and the TV shows the game's guide while every phone shows the full rules.

- **TV** — `tv:state` arrives with `phase: 'briefing'` and `game = { code, gameId, title, tagline, room, view: null }`. The TV plays the game's how-to-play slides (`mod.briefingSlides?.({ memberCount }) || mod.waitingSlides?.({ memberCount })`, looping with Prev/Next controls and a 12 s auto-advance).
- **Phones** — members receive `player:state` with `mode: 'game'` and `room.phase = 'briefing'`; the shell renders a scrollable briefing screen calling `mod.briefingHTML({ playersCount })` (plus **Roles & characters** when the game exports `showCharacters`). `view` is the safe pre-draw dealing view — `view.phase === 'dealing'`, `view.drawn === false`, `view.you === null` — so no role or card is ever sent before the host opens the draw.
- **Host** — the dashboard shows a **PRE-GAME BRIEFING** panel with **▶ Start game — open the draw** (`#start-dealing-btn` → `host:action { type: 'startDealing' }`, which sets `room.phase = 'dealing'`) and **↩ Return to lobby** (`host:action { type: 'returnToLobby' }`). `Start game` on the setup panel only opens the briefing.
- **Locked during briefing** — `game:draw`, `game:action`, `revealAll`, `beginRound1`, `pause`/`resume`/`endRound`/`startRound` and `excludePlayer` are all rejected until `startDealing`; no round timer or bot runs. `finishGame` and `endSession` are allowed from the briefing (no points or history awarded); `restartGame` starts a fresh briefing. Admin test-bench sandbox rooms skip the briefing and still start straight in `dealing`.
- **Instructions on every game screen** — after the draw opens, each game keeps its rules one tap away: a **?** button (`data-open-rules`) in the draw, play and result headers opens the full rules overlay (Virus `#v-rules-btn`, Rules Race `[data-rr-rules]`, Remove One `#ro-rules-btn`, Hidden Word `#hw-rules-btn`, Gem Black Market `[data-gbm-rules]`, Time Auction `#ta-rules-btn`), in addition to the waiting room's **How to play** and **Roles & characters** buttons.

---

## Round pacing (host-started rounds)

Five of the six games are **host-paced** (Rules Race pauses between full rounds; its rule-change windows run on their own timer; Gem Black Market pauses after every round reveal). **Time Auction** runs on its own lot clock instead: the bid window closes and the reveal timer starts the next lot automatically (the host can pause/resume or force the current step):

- **Round 1** starts when the host presses **Begin Round 1** after the draw.
- When a round resolves (the clock hits zero, the host presses **End round**, or all submissions are in for Remove One's play/keep steps) the results are announced and the game **waits**: the clock stops (`timer = { endsAt: null, remainingMs: null, paused: false }`), players cannot act, and the TV/host/phones show the waiting state.
- The host then presses **Start Round N** (host socket action `host:action { type: 'startRound' }`; admin test bench: `POST /api/admin/action { type: 'testNextRound', sessionId }`). That starts the next round's clock and emits the `round_started` announcement.

Engine details:

- **The Virus Game** — `resolveRound(state, now)` resolves the round (cure, spread, deaths) and emits `round_ended { round, nextRound, cureProgress, progressed, completed, virusDeaths, infectedCount }`; `startNextRound(state, now)` starts the waiting round and emits `round_started { round }`. `advanceRound(state, now)` remains as a convenience = resolve + start immediately (used by simulations/tests). Host actions: `pause`, `resume`, `endRound` (resolves only), `startRound`.
- **Remove One** — after `resolveKeep` the state sits in `step: 'result'` with no clock; `{ type: 'startRound' }` calls `startRound(state, round + 1, now)` (`endRound` on the result screen is kept as an alias). `onTimer` only auto-resolves the `play` and `keep` steps.
- **Hidden Word** — after every word resolves (`finishTurn`: guessed, 3 stages failed, or clue-stage failure) the state sits in `step: 'result'` with no clock and `awaitingNextRound: true` / `awaitingRound: word + 1`; `{ type: 'startRound' }` starts the setter's next given word, or the next setter's run when the current run is done (`awaitingNextSetter`), (`endRound` on the result screen is an alias). During play `endRound` forces the current step: pick → random remaining given word; clue → failed clue stage (−2, run ends, next setter starts — same as a 20-clue or timeout failure); guess → reveal. If the **last setter**'s run ends, the game ends immediately and settles. Engine hooks are `async`-capable because clue scoring calls `ctx.similarity` (`createAppServer({ similarity })` injects the scorer; the server awaits `createGame`, `beginRound1`, `handleAction`, `handleHostAction`, `onTimer`, `excludePlayer` and passes `actionCtx = { similarity }`).
- **Rules Race** — every active player takes one turn per round (in fixed turn order); when the round completes the state sits in `step: 'wait'` with `awaitingNextRound: true` / `awaitingRound: round + 1`, and `{ type: 'startRound' }` starts the next round. `publicView`/`playerView` expose the explicit `roundNumber` (host-started full round), `nextRound`, and `turnNumber`/`turnTotal` (the active player's turn within that round); the legacy `round` field remains the per-action turn counter. After every 3 complete rounds a `step: 'change'` window opens first (players swap or keep their secret personal rule on a `changeSeconds` clock; `startRound` is rejected until the window closes into the host gate; timer/force keeps current rules). During play `endRound` forces the current step (prep auto-picks, turn auto-rolls, office defaults to escape ticket, change keeps current rules); host `pause`/`resume`, `excludePlayer` and `restartGame` all work; the race ends when everyone finishes.
- **Gem Black Market** — after every non-final round reveal (`step: 'reveal'`) the state sits with `awaitingNextRound: true` / `awaitingRound: round + 1`; `{ type: 'startRound' }` deals the next round fresh at the leader set by the reveal (Bomb −6 holder, else Bomb −4 holder, else the previous first player) and opens the clockwise swap pass immediately (the opening bid exists only before Round 1). During play `endRound` forces the current step (bid → missing bids count as 0 and the deal resolves; swap → auto-swap with the next other player in the pass; reveal → starts the next round); host `pause`/`resume`, `excludePlayer` (reconnects the secret Manitto ring and re-derives the next leader), `restartGame` and the final-round end all work.
- **Time Auction** — each lot runs `bidding` (bid window) → `reveal` (reveal timer) → next lot automatically, so `awaitingNextRound` stays `false`. `onTimer` resolves an expired bid window (closing active holds at the exact deadline) or advances past an expired reveal (next lot, or ends after the final reveal). `endRound` force-closes bidding at the force time (active holds count as bids ended then) or skips the reveal; `pause` during bidding closes active holds at the pause moment and freezes the remaining window; `excludePlayer` removes a holder/bidder from the lot/order and from the final result; `restartGame` works through the platform.
- **Views** — all six games include `awaitingNextRound: boolean` and `nextRound: number | null` in `publicView` and `playerView`; the clock elements render `--:--` while waiting (shared `timerAttrs` emits `data-idle="1"`).
- **TV announcements are loud**: `public/js/tv-sound.js` routes one-shot effects (round gong, deaths, cure, win fanfares) through a dedicated `fx` bus (gain 1.55) on top of a 0.9 master gain with a gentler compressor, while ambience stays low; phones have their own procedural sound engine (`public/js/phone-sound.js`) plus the Big Reveal alert layer (`public/js/shared/reveal.js`).

**Files:** `public/games/remove-one/{engine,content,player,tv}.js`, `player.css`, `tv.css` · engine tests `test/remove-one-engine.test.js` · socket integration in `test/platform-socket.test.js` · browser QA `npm run qa:remove-one` (screenshots in `qa/remove-one/`).

---

## How Hidden Word works

Adapted from *The Devil's Plan: Dead Again* S3 Day 5 (Ep 11) for **2+ players** with rotating setters (no upper limit). The word pool is a curated list of **500 everyday, common nouns** (no rare, archaic or trick words). Full rules are in the app (TV rules carousel / phone rules overlay, `public/games/hidden-word/content.js`). Short version:

- **Setter runs:** the dealing phase draws a private setter order (1–N). Each setter gets **5 given words** (an envelope of 5 common nouns) and works through **all 5**, one word-round at a time, choosing the order from their remaining given words (pick timer is host-configurable: 20/30/40/60/90/120 s, default 40 s; timeout picks one at random). Everyone else only sees that the setter is choosing. When a setter finishes their 5 words (or fails out — see below), the next player in draw order becomes setter with a fresh envelope of 5. The game ends after every player's setter run.
- **Clues — keep going until 95%:** for each word the setter gives **one-word clues** (1–3 plain words; no repeats across the word's stages; can't contain the hidden word). Every clue is scored **0–100%** by the AI similarity service. The setter **must keep giving clues until a clue reaches 95%** — there is no stop button, no auto-revealed word, and the threshold is fixed at 95%.
- **20-clue limit & clue clock:** each clue stage allows **20 clues** and an overall clue clock (configurable: 4 / 6 / **10** / 14 / 20 minutes; default **10 minutes**). If 20 clues pass without a 95% clue, or the clock runs out (or the host forces the clue stage), the clue stage **fails**: the setter **loses 2 points**, their setter run **ends early** (remaining given words are forfeited), and the **next player** becomes setter. The word is revealed on the result screen.
- **Guessing:** the moment a clue hits **95%+**, guessing opens immediately. Every non-setter locks in simultaneously — guessing stays open for at least **10 minutes** (default 10 min; the host can pick 10, 14 or 20 in game setup) — and exact words or simple plurals count; the setter never guesses. During each guess phase a player may buy **one extra answer slot for 1 point** (before locking in) to submit two guesses.
- **Setter bank 1 → 2 → 6:** if anyone guesses correctly, each correct guesser scores **+1**, the word ends, and the setter keeps any points already banked for that word. If nobody guesses correctly, the setter's bank for the word grows cumulatively by stage:
  - stage 1 fails → **1 point** (setter has 1),
  - stage 2 fails → previous ×2 = **2 points** (setter has 2),
  - stage 3 fails → previous ×3 = **6 points** (setter has 6).
  After stage 1 or 2 fails the **same hidden word continues** into the next stage: a fresh clue stage (new 20-clue budget + fresh 5-minute clock) on which the setter must reach 95% again to reopen guessing. After stage 3 fails the setter has 6 for that word and moves on to their next given word.
- **Final score & game-night points:** rank by total hidden-word score; ties break by more correct guesses → fewer extras bought → lower pre-game draw. Final rank pays **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**, minus **1 per extra answer** bought.
- **TV-only reveals:** word starts, stage advances and word reveals are big-reveal alerts on the **TV only**; phones stay calm with sound/haptic cues and inline state changes (no blocking alert overlays), so a player mid-clue or mid-guess is never interrupted.
- **Options:** pick timer (default 40 s; 20/30/40/60/90/120 s), clue timer per stage (default 10 minutes; 4/6/10/14/20 min) and guessing timer (default **10 minutes**, minimum **10 minutes**; 10/14/20 min). The word-result screen waits for the host to press **Start next word** (same for the next setter after a run ends). The host can pause/resume, force the current step (`endRound` — forcing a clue stage counts as a failed clue stage), or start the next word (`startRound`). The last setter's final word ends the game as soon as it resolves (guessed, 3 stages failed, or clue-stage failure).

### How the AI word score is calculated

The scorer lives in **`src/similarity.js`** and works in three layers:

1. **Embeddings + percentile calibration (primary).** When an embeddings provider is configured, each word/phrase is embedded via any OpenAI-compatible `/embeddings` endpoint. The service computes the **cosine similarity** between the clue vector and the hidden-word vector, then turns it into the 0–100% gauge by **percentile against a fixed reference vocabulary of common nouns** (`public/games/hidden-word/words.js`, ~500 words):

   `score% = percentile of cos(clue, hidden) among { cos(reference word, hidden) }`

   In other words, a clue scores **95%** when it is closer to the hidden word than **95% of common nouns** are. The hidden word itself is excluded from the reference set and a non-exact clue is capped at **99.9%** (only typing the exact hidden word would be 100%, and that is rejected as a clue). In Hidden Word the guessing line is fixed at **95%**. Because the score is a percentile, the same threshold works across models — no raw-cosine calibration needed. Embeddings of the reference vocabulary and target/clue words are cached in process memory; `prepare(target)` warms the cache while the setter is choosing so the first clue is fast.
2. **WordNet relatedness fallback (keyless).** With no provider key configured (or when the provider errors, with a 60 s cooldown and a single warning), clues are scored with Datamuse's WordNet-backed `ml=` relatedness endpoint: forward rank 0 ≈ 96.8%, dropping ≈ 1.15 per rank (floor 62), reverse lookups capped at 93.8%, and unanswered lookups fall back to lexical similarity. The game stays fully playable with zero API keys; the active scorer is shown on the TV rail and in the rules overlay.
3. **Lexical similarity (last resort).** Character prefix/bigram similarity capped at 60%, used if the network is unavailable — it can never reach the 95% line by itself.

Score bands shown everywhere (always with the % number, never colour alone): **90%+ very close** (flame) · **70–89% close** (spot) · **45–69% related** (mint) · **20–44% a bit far** (sky) · **<20% far** (paper). The TV shows a big similarity gauge with a threshold marker plus the clue ladder; phones show score feedback and the clue list.

**Configuring a real embeddings provider (Vercel):**

| Variable | Purpose |
|---|---|
| `AI_GATEWAY_API_KEY` | Vercel AI Gateway key → `https://ai-gateway.vercel.sh/v1`, default model `openai/text-embedding-3-small`. Recommended on Vercel. |
| `OPENAI_API_KEY` | Direct OpenAI key → `https://api.openai.com/v1`, default model `text-embedding-3-small`. |
| `HIDDEN_WORD_EMBEDDINGS_API_KEY`, `HIDDEN_WORD_EMBEDDINGS_URL`, `HIDDEN_WORD_EMBEDDINGS_MODEL` | Any custom OpenAI-compatible provider (`URL` may be a base like `https://host/v1` or the full `.../embeddings` endpoint). |
| `HIDDEN_WORD_SCORER` | `auto` (default) · `embeddings` · `wordnet` · `lexical` — force a layer. |
| `HIDDEN_WORD_PROVIDER_TIMEOUT_MS` / `HIDDEN_WORD_PROVIDER_COOLDOWN_MS` | Provider request timeout (default 8000 ms) and fallback cooldown after a failure (default 60000 ms). |

If no provider is configured the server logs nothing and uses the keyless WordNet fallback. Embeddings requests are made server-side only; keys are never sent to browsers or logged. Tests and QA inject a deterministic fake via `createAppServer({ similarity: { score, prepare, closest, describe } })`.

**Files:** `public/games/hidden-word/{words,engine,content,player,tv}.js`, `player.css`, `tv.css` · `src/similarity.js` · engine tests `test/hidden-word-engine.test.js` · scorer tests `test/similarity.test.js` · socket integration `test/hidden-word-socket.test.js` · browser QA `npm run qa:hidden-word` (screenshots in `qa/hidden-word/`).

## How Gem Black Market works

Adapted from *The Devil's Plan: Dead Again* S3 Day 3 for **8+ players** on phones + a shared TV (no upper limit). Full rules are in the app (TV briefing slides / phone rules sheet, `public/games/gem-black-market/content.js`). Short version:

- **Deck & deal:** every round is dealt fresh from **N + 2 gems + 2 bombs** (N+4 cards): one hidden card per player, **3 cards in the Buyers’ slot**, **1 card in the trash**. The 9-player base is 11 gems (Copper 1, 1, 2, 2 · Silver 2, 3, 4 · Gold 4, 5 · Diamond 5, 6) + **Bomb −6** and **Bomb −4**; 8 players drops one Copper 1; N > 9 appends gems cycling Diamond 7+, Gold 6+, Silver 5+, Copper 3+.
- **Private draw & opening bid:** every phone taps to draw a secret 1–N number (base swap order + bid tiebreak). Before Round 1 everyone secretly bids **0–10 points** to lead first; highest bid wins (ties: lower draw), **only the winner pays their bid** in Round 1, losing bids cost nothing, missing bids count as 0 at timeout/force. No bidding after Round 1.
- **Two mandatory swap passes:** **clockwise** from the first player, then **reverse** (last player first, so the first player swaps first and last). On your turn you must swap your card with **another player**, a **Buyers’ slot** card (1–3), or the **trash**. Bombs can **only** be swapped with another player; whenever your outgoing card in a player swap is a bomb, **you immediately gain +3 points** (both sides if both hold bombs; slot/trash swaps never trigger it). A bomb held at reveal subtracts its value (−6 / −4).
- **Peeking:** during either swap pass anyone may peek at a Buyers’ slot card or the trash for **`peekCost` points** (1 or 2; repeats cost again). Only the peeker sees the card on their phone; the table hears that they peeked. Peeking does not use the swap turn.
- **Round scoring:** flip all cards. A gem scores **value × number of Buyers’ slot cards of its type** when present (else 0); a scoring **Diamond adds +1**; a bomb subtracts its value; subtract peek costs and the Round 1 winning bid. Own totals carry across rounds. **Next leader:** holder of **Bomb −6**, else holder of **Bomb −4**, else the previous first player.
- **Manitto & final score:** setup assigns a secret single-cycle Manitto ring (never yourself, hidden from everyone until the end). **Final score = own total × Manitto’s own total** (negatives multiply too). Ties: higher own total, then lower draw. Payout: **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**, everyone else 0.
- **Timers & host control:** the swap timer is per turn (45/60/90/120 s, default 60) and auto-swaps with the next other player in the pass when it expires; the opening bid timer (20/30/45/60 s, default 30) fills missing bids with 0. The host pauses/resumes the clock, forces the current step (`endRound`), removes a player (`excludePlayer`) or restarts; every non-final round reveal pauses for the host’s **Start Round N**.
- **Options:** `rounds` (2/3/4, default 3), `swapSeconds` (45/60/90/120, default 60), `bidSeconds` (20/30/45/60, default 30), `peekCost` (1/2, default 1). Sandbox test rooms pick 2 rounds / 45 s / 20 s / 1 point.
- **TV:** seat draw, bid race (count only, no amounts), the hidden swap table with pass/turn chips and live ticker/feed, the round-reveal board with per-player scoring breakdowns and next leader, and a staged Manitto multiplication result. **Phone:** private draw, bid picker + locked-bid privacy screen, your card hero, swap-target chooser (Players / Buyers’ slot / Trash with bomb restrictions), private peeks, running ledger, reveal breakdown + all hands + next leader, and the final equation, ranking, Manitto reveal, payout and round-by-round reveal.

**Files:** `public/games/gem-black-market/{engine,content,player,tv,bot}.js`, `player.css`, `tv.css` · engine tests `test/gem-black-market-engine.test.js` · socket integration `test/gem-black-market-socket.test.js` · browser QA `npm run qa:gem-black-market` (screenshots in `qa/gem-black-market/`).

## How Time Auction works

Adapted from *The Devil's Plan: Death Room* S2 Day 2 for **2+ players** on phones + a shared TV (no upper limit). Full rules are in the app (TV briefing slides / phone rules sheet, `public/games/time-auction/content.js`). Short version:

- **The clock is the currency:** everyone starts with a private time budget (default **10:00**), and a run of **gemstone tokens** goes up for auction one at a time (default **19** lots). Every token has a gemstone picture, a **type** (Gold ×2 · Ruby ×3 · Emerald ×4 · Sapphire ×5 · Diamond ×6), a **karat** and a value = **type multiplier × karat** (Diamond 2K = 12 pts, Gold 6K = 12 pts). Auctions of 9/13/19 lots take evenly spread subsets of a 19-token catalogue; **the auction order is shuffled and hidden**.
- **Private full-token preview:** before any bidding starts, every phone **privately shows all tokens on auction** during the deal/draw screen (catalogue-sorted; no lot order). The same catalogue reopens from the **TOKENS** sheet during play. TV/public views never receive the preview, and tokens carry no baked-in lot number, so the upcoming order is never revealed.
- **Blind hold-to-bid:** during each lot's bid window, press and hold **HOLD TO BID** on your phone. The length of the hold is your bid, measured by the server. **Release to lock it in**; one hold per lot. Passing costs nothing — just don't touch the button. While holding there is **no elapsed hold timer and the budget clock stays frozen** (it drops only when the bid locks), so holds cannot be measured to the tenth. If you are still holding when the window closes (or when the host force-closes / pauses the lot), your hold ends at that moment and counts as your bid.
- **No live holding status:** while a lot is open the TV shows **only the participants** and a single **green BIDDING WINDOW OPEN light** (amber/PAUSED when the host pauses) — never who is holding, who has bid, or for how long, and no live holding/bid counts. Phones show the same green window indicator (no live holding note); public, opponent and host payloads contain no `holding`/`placed` fields and no public hold/bid-locked events. Only your own private view knows your hold and, after release, your own bid duration.
- **All-pay:** every hold is deducted from your clock when it locks, win or lose. Bids are clamped to what remains; at **0:00** you cannot bid any more. Losing connection mid-hold is safe — the server closes the hold no later than the bid deadline.
- **Winner:** the longest **positive** bid wins the gemstone and adds its **value** to your total. Ties go to the player with **more time remaining**; if still tied, the lower **secret tie-break draw** (drawn on phones before Round 1) wins. If nobody bids above 0, the lot is passed in.
- **Reveal & flow:** after each lot the reveal shows the gemstone’s picture, label, type × karat formula and value, every bid duration and every player's remaining clock (to the tenth of a second). A short reveal timer then starts the next lot automatically; after the final lot the result follows. The host can **pause/resume** the clock (pausing during bidding closes active holds at the pause moment) or **force-close** the current lot / skip its reveal (`endRound`).
- **Final score:** rank by **total gem value won** → **remaining time** → **secret draw**. One high-value Diamond outranks several smaller gems. Payout: **1st +4, 2nd +2, 3rd +1, second-last −1, last −2**, everyone else 0; with exactly 2 players, 1st **+4** and last **−2**.
- **Options (`optionDefs`):** `lots` **9 / 13 / 19** (default 19) · `startSeconds` **300 / 600 / 900** (default 600 → 10:00) · `bidWindowSeconds` **8 / 10 / 12 / 15** (default 10) · `revealSeconds` **3 / 4 / 5** (default 4). Admin test-bench quick options pick 9 lots / 5:00 / 8 s / 3 s.
- **TV:** ready-check draw, gemstone lot card (gem picture, label, `type × karat = value`), green **BIDDING WINDOW OPEN** lamp with participants-only tiles, full reveal table (gem value, winner, every hold duration, exact remaining clocks), **gem value leaders** rail, and the payout board. **Phone:** private tie-break draw + private token catalogue, gemstone lot card, green window indicator and green HOLD TO BID button, locked-bid card, private **TOKENS** sheet (catalogue · my bids · gem value leaders), gemstone reveal table, and final standings by gem value. **Bot:** holds for one scheduler tick, then releases on the next (`hold_start` → `hold_end`), so test-bench rooms play themselves.

**Files:** `public/games/time-auction/{engine,content,player,tv,bot}.js`, `player.css`, `tv.css` · engine tests `test/time-auction-engine.test.js` · browser QA `npm run qa:time-auction` (screenshots in `qa/time-auction/`).

**Adding more games:** see [`game-briefs/README.md`](./game-briefs/README.md) for the filtered list of suitable Devil's Plan games, per-game rules/scoring/engine briefs, [`game-briefs/SUGGESTIONS.md`](./game-briefs/SUGGESTIONS.md) for the season + episode table, and `game-briefs/_excluded.md` for what was ruled out and why.

---

## Testing a game without 8 phones (Admin → Game test bench)

Open **`/admin`** → **Game test bench**. It creates a **sandbox test room**: a normal session filled with at least the game minimum number of **bot players** (no upper limit) (`Bot Ava`, `Bot Ben`, …) whose profiles are throwaway — they never appear on the global leaderboard, in the admin users list or in global stats, and they are deleted when the room is closed.

1. Pick a game (only games with a registered bot brain are offered — all six shipped games: **The Virus Game**, **Rules Race**, **Remove One**, **Hidden Word**, **Gem Black Market** and **Time Auction**), the bot count and a speed (**Watchable · slow turns** — default — or **Fast · quick run**), then **Create test room**.
2. The bench lists the open room with: **Start game** / **Start round N**, **Host dashboard ↗** (uses the `dp_host` cookie the admin API just set for your browser), **TV screen ↗**, **Phone join ↗** and **Close**, plus a live **Bot moves** log showing what each bot just did (e.g. `R1 Bot Cleo (Terrorist) released the virus on #3 Bot Kai`, `R1 Bot Ana played cards 2 & 5 face down`). The log is admin-only — it is never included in host/TV/player payloads. The same moves also appear in the full **Action log** (Sessions → **Activity log**; see “Privileged action log” below).
3. Open the TV link, press **Start game** and watch: bots tap their draw, Round 1 begins automatically once everyone is drawn, and bots then take their turns one at a time (watchable pacing: draws ~0.9 s apart, bots think ~3 s then act one at a time ~1.8 s apart; fast pacing is for smoke runs). Remove One and Hidden Word resolve the step once every bot has submitted; **Virus rounds never end automatically after the bots act** — the round clock keeps counting down and the round only ends when time runs out or the host presses **End round now** on the host dashboard; Rules Race and Gem Black Market bots also pause at each full-round gate (Rules Race handles rule-change windows automatically) — press **Start round N** on the bench row to continue. Time Auction bots hold the button for one scheduler tick and release on the next; lots auto-advance on their own timers (host pause/force still works). After a host-paced round resolves, the TV/phones stop on the results or waiting screen; press **Start round N** on the bench row (or **Start Round N** on the host dashboard) to start the next round. Test rooms always use the **quickest options** (e.g. Remove One = 1 deck cycle / 6 rounds; Virus = 5-minute rounds) and stay paused when you pause the clock from the host dashboard.
4. Want to try a human seat? Open **Phone join ↗** on one phone/tablet (or another browser) **before** starting and join with your name — up to the game's max players (`8 bots + you` = 9 works; leave room by choosing fewer bots). Humans play the real phone UI; bots still act automatically and the game waits for the host between rounds, so you can follow (or play alongside) at your own pace. **In a sandbox room with a human seat the clock never auto-resolves steps**: bots take their turns one at a time in strict turn order and wait for the human's draw, rule pick/change, roll or office choice. On mixed tables the bench does not auto-end Virus rounds, so the host's **End round** control (or the game clock) resolves them. A phone seat is a normal player profile (its all-time profile and points persist after the room closes) — only bots are throwaway. Sandbox rooms and their games are also excluded from the platform stats (open sessions / games played / users / points in circulation).

**How bots work (the contract):** each game's optional `public/games/<id>/bot.js` exports `actions(view, ctx)` where `view` is exactly the player's private `playerView(...)` (same as a phone — no hidden state) and `ctx = { round, rng?, similarity? }`. It returns candidate action(s) in priority order (the function may be `async`); the server (`src/server.js` → `scheduleBots`) trial-validates them on a cloned state via the real `handleAction`, applies the first accepted one on a timer, and only ever queues actions for bots. Bots stop scheduling whenever `state.awaitingNextRound` is true (host-paced rounds). An optional `describe(action, view)` export returns a short human-readable line for the bench activity log (stored on the live room as `room.botLog`, capped and snapshotted). Register a brain in `src/bots.js` (`getBot(gameId)`, `hasBot(gameId)`); `listGameMetas()` then advertises `bots: true` so the bench offers the game automatically. `public/games/remove-one/bot.js` and `public/games/virus/bot.js` are the reference sync implementations; Virus terrorist bots only use their antidote after a positive self-test (never while healthy). `public/games/hidden-word/bot.js` is async: it uses the injected `ctx.similarity.closest/score` scorer to give a related clue for the setter's hidden word and to guess a word related to the public clues (falling back to the word bank if no scorer is available). `public/games/rules-race/bot.js` picks its shortest personal rule, swaps or keeps rules in rule-change windows, spends tickets when jailed, rolls, and picks ticket / bonus-roll / group-rule at offices. `public/games/gem-black-market/bot.js` bids 0 (occasionally 1) for first player and makes legal swaps — bombs only to another player, gems to players/slots/trash — and never peeks. `public/games/time-auction/bot.js` always bids: `hold_start` on one tick, then `hold_end` on the next scheduler tick (the server times the hold like a real phone). Pacing defaults live in `TEST_TIMING` inside `createAppServer` and can be overridden with `createAppServer({ testTiming: { dealStartMs, drawMs, beginRoundMs, tickMs, stepMs } })` (used by tests).

**Admin API actions** (all `POST /api/admin/action`): `testSession { gameId, bots, botSpeed }` (creates the sandbox room, sets the caller's `dp_host` cookie, returns the room + links), `testStart { sessionId }` (starts / plays-again the quickest game, cleaning up an ended room first), `testNextRound { sessionId }` (host action `startRound` for an awaiting test game — returns `{ ok, round }`), `testHostCookie { sessionId }`, `getLog { sessionId }` (privileged action log for live + finished games of the session), `setHostLog { sessionId, enabled }` (share/hide the log on the host dashboard), plus the existing `closeSession` / `deleteSession` (closing a sandbox room removes its bots). Admin overview includes `activeGame.awaitingNextRound`, `activeGame.nextRound`, a sandbox-only `botLog` per room and `hostLog` / `logCount` on session rows. Sandbox sessions are flagged `sandbox: true` on the session document and show a **Test room · bots** pill on the host dashboard.

**Tests & QA:** `test/remove-one-engine.test.js` covers the Remove One bot brain and host-paced result step; `test/virus-engine.test.js` covers timer expiry → waiting → `startRound`; `test/rules-race-socket.test.js` runs a full bot-played Rules Race sandbox to settlement + cleanup; `test/gem-black-market-socket.test.js` runs an 8-phone Gem Black Market game with privacy checks plus a bot-bench game to settlement + cleanup; `test/time-auction-engine.test.js` covers the Time Auction hold/bid/reveal engine and bot brain; `test/platform-socket.test.js` runs full bot-played Remove One, Virus and Hidden Word rooms through the admin API, pressing `testNextRound` at every round boundary (auto draw → auto begin → bot turns → awaiting host → start round → … → settle → close → bots deleted, bots excluded from users, bot activity log admin-only). The Hidden Word bench test injects a fake similarity scorer so the async bot proof is deterministic. Browser QA: `npm run qa:bench` (Phase A: all-bots room watched on TV with Start round clicks and the bot log; Phase B: one phone joins a bot room; also asserts the bench picker offers all six games) → screenshots in `qa/test-bench/`.

## Privileged action log (admin always; host when shared)

Every game room keeps an ordered, truthful **action log** of what players actually did — the track behind what happens on screen: Virus virus releases, bullets, Officer shots, Journalist investigations (with the true role found), cure research, self-tests, antidotes (with truthful outcome: cured + stopped a direction / cured late / no effect when not infected) and sealed role guesses; Remove One plays/keeps; Hidden Word hidden-word picks, clues (with score), extra answers and guesses (correct/wrong); Rules Race personal-rule picks/builds and rule changes, dice rolls, ticket escapes, office choices (including built group rules) and group-rule changes; Gem Black Market opening bids, swaps (player/slot/trash) and peeks; Time Auction hold starts and releases (with the server-measured bid duration). Host pacing moves (`Host started Round 3`, `Host ended Round 2 early`, pause/resume) are logged too, and sandbox bot moves carry a **bot** tag. Entries include round, timestamp, actor name, number (when the game has them) and the actor's true role where applicable.

- **Admin** — the admin always sees the log for **any session and any game**, live or finished. In `/admin`, every session row has **Activity log** (opens the log viewer: session + game picker, newest first) and open sessions have **Share log with host** / **✓ Host sees log** (also inside the viewer). `getLog { sessionId }` returns `{ session, activeCode, games: [{ code, gameId, title, startedAt, endedAt, live, entries }] }`; finished games are snapshotted into `session.gameLogs` when the game settles, so the log survives **Finish game**, room deletion, session close, and server/Vercel restarts. Closing a session keeps its logs readable; deleting the session removes them.
- **Host** — the host dashboard stays decluttered: as soon as the admin switches sharing on for that session (`setHostLog { sessionId, enabled }`, stored as `session.hostLog`, default `false`), a topbar **Activity log** button (with entry count once a game is running) appears; clicking it opens the shared log in a modal (`Shared by admin`, live-updating, newest first), closed with ✕ / backdrop / Esc. While shared, `host:state` includes `game.actionLog` (last 120 entries); toggling sharing broadcasts immediately and hides the button/modal when switched off. While sharing is off the host payload contains no log at all. The host dashboard also resyncs via `GET /api/host/state` (dp_host cookie, same redaction rules) every few seconds and on focus/visibility change, so an admin share/toggle is picked up even if a socket broadcast was missed (e.g. before a game starts or across serverless instances).
- **Privacy** — the log is a privileged game-master view (it includes hidden roles and hidden words). It lives on the server-side room/session only: `tv:state`, `player:state`, public views and session history never include it. `POST /api/admin/action { type: 'getLog', sessionId }` requires an admin session; `setHostLog` requires admin auth and an open session. Rooms persist `actionLog` in their room snapshot (capped at 300 entries).
- **Engines** — each game's `engine.js` exports `describePlayerAction(state, playerId, action)` (also on the default export). The server calls it after a successful `handleAction` in `game:action` and in the bot loop (`scheduleBots`), then stamps `round`, `ts`, actor identity/role and source. Host actions are recorded by the server (`pause`/`resume`/`endRound`/`startRound`/`beginRound1`/`revealAll`). Without a hook the log falls back to the raw action type.

---

## Architecture

```
┌────────── Host dashboard (/host) ──────────┐     ┌──── Player phone (/play) ────┐
│ create session (creation UUID) · members   │     │ join by session code · wait  │
│ game setup · start · clock · finish        │     │ play active game module      │
└──────────────────┬─────────────────────────┘     └──────────────┬───────────────┘
                   │ host:state / host:action                     │ player:state / game:action / game:draw
                   ▼                                              ▼
        ┌────────────────────────  Node / Vercel Function  ─────────────────────────┐
        │  src/server.js — REST API + Socket.IO (one WebSocket Function on Vercel)  │
        │  rooms: live in memory → write-through snapshots     sessions: DB         │
        │  src/core/data.js — users, sessions, keys, settings, tokens, rooms        │
        │  src/core/store.js — KV JSON. MemoryStore | UpstashStore (REST, fetch)    │
        └──────────────┬───────────────────────────────────────────────┬────────────┘
                       │ public/tv (waiting room + game overlay)       │ /admin console (ADMIN_KEY)
                       ▼                                               ▼
        ┌──── TV screen (/tv) ────┐                          ┌── Admin (/admin) ──┐
        │ waiting QR · slides ·   │                          │ creation keys ·    │
        │ game module (draw,      │                          │ settings · sessions│
        │ dashboard, reveals)     │                          │ users & points     │
        └─────────────────────────┘                          └────────────────────┘
```

### Request / realtime protocol

- Cookies (HttpOnly, SameSite=Lax, Secure on HTTPS): `dp_user` (global player, 1 year), `dp_host` (session host, 7 days), `dp_admin` (admin console, 2 days). There are **no player URLs**.
- Socket.IO clients pass `auth: { role: 'player' | 'host' | 'tv' }`:
  - **player**: server validates `dp_user` → `player:state` (`mode: waiting | spectator | game | final`). Events: `game:draw`, `game:action`, `session:leave`. Session closed/kicked → `session:closed` / `session:kicked` + `player:no_session`. `you.points` is the **game-night (session) score**; `you.globalPoints` is the all-time profile total.
  - **host**: validates `dp_host` → `host:state` (session, members with game-night + all-time points, `standings`, game summary, leaderboard, games). Events: `host:action` (`setGameSetup`, `setStartingPoints`, `removeMember`, `excludePlayer`, `restartGame`, `startGame`, `startDealing`, `revealAll`, `beginRound1`, `pause`, `resume`, `endRound`, `startRound`, `returnToLobby`, `finishGame`, `endSession`, `cancelEndSession`, `closeSession`). Real-session rooms start in `game.phase: 'briefing'`; `startDealing` moves them to `dealing`. `host:closed` when the session ends.
  - **tv**: public display; `tv:attach { code }` → `tv:state` (`phase: 'waiting'` with join info/standings/slides, `phase: 'briefing'` with `{ game: { code, gameId, title, room, view: null } }`, `dealing | playing | ended` with the game's public view, or `phase: 'final'` with `finalRanking`). `tv:session_closed` on close.
- REST under `/api` (or `/api/server/api` on Vercel): `health`, `games`, `qr`, `join`, `host/create`, `host/state` (host dashboard resync), `admin/login|logout|session|overview|action`.
- **Realtime state sync & ordering** — every `host:state`, `tv:state`, `player:state` broadcast (including the `briefing` phase) and every `GET /api/host/state` response is stamped with `rev` (strictly increasing integer) + `epoch` (server boot UUID). `tv.js`, `phone.js` and `host.js` drop snapshots with a lower `rev` from the same `epoch` and reset rev tracking on connect / reconnect / TV attach / leave (payloads without `rev`/`epoch` pass straight through; `phone.js` also uses a monotonic seq token so an older async module render cannot overwrite newer state). On the server, game/host mutations are serialized per session (`withSessionLock` for host actions, player actions, draws, timers, bots and admin test-bench rounds), broadcast bursts are coalesced per session to the latest state, and hot-path broadcasts are built synchronously from in-memory caches (session/user 5 s, roster+leaderboard 20 s, leaderboard 8 s) and emitted **before** the action ack — no KV reads on the ack path.
- **Connection heartbeat & reconnect:** Socket.IO's defaults are `pingInterval: 25s` + `pingTimeout: 20s` (a dead socket is dropped after ~45s of missed heartbeats). The server now uses **`pingInterval: 30s` + `pingTimeout: 60s`** (~90s grace), and the browser clients use a **30s** initial connection timeout (default 20s) with automatic reconnection backoff capped at **8s** (default 5s). Every surface also has a **↻ Reconnect** button to force a fresh handshake and load the latest status without refreshing: phone `#phone-reconnect` (floating pill; above the bottom nav in games), TV `[data-fg-reconnect]` in the corner controls (visible on landing/waiting/briefing/final and in every game's in-game corner), host `[data-fg-reconnect]` in the dashboard and final-standings topbar (forces a fresh socket snapshot plus a `GET /api/host/state` resync). The button turns into **Reconnect now** when the socket drops and spins while reconnecting; existing `rev`/`epoch` guards keep late snapshots from rolling state back.
- **Persistence**: room snapshots are written through to the store after mutations, coalesced so the latest snapshot always saves; session/user changes are saved before acknowledging. A second instance or a restarted process rehydrates live rooms from `dp:room:<code>` on demand and reschedules timers.

### Store keys (`src/core/data.js`)

| Key | Value |
|---|---|
| `dp:settings` | `{ defaultStartingPoints, updatedAt }` |
| `dp:createkey:<uuid>` | `{ id, label, createdAt, usedAt, usedBySessionId, revokedAt }` |
| `dp:user:<uuid>` / `dp:usertoken:<token>` | global user (`points`, `gamesPlayed`, `wins`, `sessionId`, …) / token→id |
| `dp:session:<uuid>` | session (code, hostName, startingPoints, members, **`scores`** per-member game-night points, gameCode, gameOptions, history, status, **`finalRanking`/`finalizedAt`**) |
| `dp:sessioncode:<CODE>` / `dp:hosttoken:<token>` | lookups → session id |
| `dp:room:<code>` | live game snapshot (gameState, players, phase, options, settled) |
| `dp:adminsession:<token>` | admin login session |

---

## Database / free backend service

**Recommendation: Upstash Redis (serverless Redis), connected through the Vercel Marketplace (free tier).** It is built for serverless/Vercel Functions, needs no server or pooling, speaks plain HTTP REST, and the free tier is plenty for party sessions. `UpstashStore` is already implemented with zero npm dependencies (it uses `fetch`).

1. In the Vercel project → **Storage / Marketplace → Upstash for Redis** (free plan) → connect to the project. Vercel injects `UPSTASH_REDIS_REST_URL` + `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` + `KV_REST_API_TOKEN`); the server picks them up automatically.
2. Locally, put the same two variables in your environment (or `.env` via your shell) and restart — `/api/health` reports `"store":"UpstashStore"`.

Without those env vars the server uses **MemoryStore** (process memory): perfect for local play and tests, but state resets on restart and is not shared between serverless instances.

Alternatives that fit the same `Store` interface (`get/set/del/getMany/list` of JSON values): **Supabase Postgres** or **Neon** (free tiers — a single `kv(key text primary key, value jsonb)` table + upsert/select-by-prefix is enough), Cloudflare KV, etc. Implement the five methods (see `src/core/store.js`) and pass `createAppServer({ store })`.

> Live game rooms stay in process memory for realtime speed and are synced to the database after each mutation. On Vercel, WebSocket connections are pinned to one Function instance and drop when the function hits `maxDuration` (currently **800s / 13m20s** on Pro; 300s Hobby). The client heartbeat is 25s with a 300s pong grace and fast 300ms–2s reconnect backoff with wake triggers, so the cutover reconnects and reloads `rev`/`epoch` state almost instantly; with a shared Upstash store, REST/joins/history/points always work across instances. For multi-instance **live** fan-out add `@socket.io/redis-adapter` with pub/sub, or run the same code as a long-running Node process (`npm start`) / managed realtime provider if you need connections to last a whole game night without cuts.

---

## Adding another game (same repo, same server, same Vercel deploy)

Each game is **one folder** `public/games/<game-id>/`:

1. **`engine.js`** — pure rules module, default export:
   ```js
   export default {
     meta: { id: 'rules-race', title: 'Rules Race', tagline: '…', description: '…',
             minPlayers: 4, maxPlayers: 12, playersLabel: '4–12 players', durationLabel: '20 min',
             accent: '#3ddc97',
             optionDefs: [{ key: 'roundMinutes', label: 'Round length', type: 'select', default: 60,
                            choices: [{ value: 10, label: '10 minutes' }, { value: 60, label: '60 minutes (1 hour)' }] }] },
     createGame({ players, options, now }) { /* → JSON-serializable state */ },
     beginRound1(state, now) { /* set state.timer = { endsAt, remainingMs: null, paused: false }; push events */ },
     handleAction(state, playerId, action, now) { /* mutate; return { ok: true } | { ok: false, error } */ },
     handleHostAction(state, action, now) { /* 'pause' | 'resume' | 'endRound' | 'startRound' → { ok } */ },
     onTimer(state, now) { /* resolve the round/step when the clock expires (host then starts the next round) */ },
     isEnded(state) { return state.ended; },            // set state.ended + state.result
     publicView(state, ctx) { /* TV-safe data: NO secrets; ctx.phase/drawnCount/totalPlayers/now */ },
     playerView(state, playerId, ctx) { /* that player's private data; ctx.drawn etc. */ },
   };
   ```
   `state.result` must be `{ points: { [playerId]: delta }, players: [{ id, name, points, ... }], ... }` — the platform adds `points[playerId]` to each player's **game-night score** (session.scores) and all-time profile (`user.points`), increments `gamesPlayed` / `wins` (team wins match `row.team` against `result.winner`; solo winners use `row.team = 'champion'` with `result.winner = 'champion'`), and stores a history entry. Optional result fields `winnerLabel`, `headline`, `subline` drive host history/result copy. Player ids in the game are global **user ids**.
   Optional `publicView(...).host = { hint?, stepLabel, stats: [{ label, value }], feed: [{ tone, text }], roster: [{ rank, name, right, sub }] }` switches the host dashboard to its **generic** live/dealing/ended panels (see `public/games/remove-one/engine.js`); without it the Virus-specific host panel is used. **Never put secrets in `host`** — it is rendered on the host dashboard.
2. **`player.js`** — default export `{ mount(root, ctx), update(payload, skewMs), unmount(), showRules?(opts), showCharacters?(opts), briefingHTML?(opts) }`. `ctx = { send(action), draw(), leave(), toast(msg, kind), haptic(pattern) }`. The platform handles landing, waiting room, **pre-game briefing** (`room.phase === 'briefing'` → renders `briefingHTML({ playersCount })` inside the scrollable briefing screen), spectator mode, and result/lobby transitions; your module renders `dealing | playing | ended` from `payload.room` and `payload.view`. `showRules` powers the waiting-room **How to play** button and should also be wired to a **?** rules button (`data-open-rules`) on your draw/play/result headers so instructions stay one tap away; an optional `showCharacters({ roleTable, playersCount })` powers **Roles & characters** (Virus renders the real character cards; games without secret characters omit it and the button stays hidden). Named export `briefingHTML({ playersCount })` returns the full rules HTML shown on the phone briefing screen.
3. **`tv.js`** — default export `{ mount(root, ctx), update(payload), unmount() }` with `ctx = { sound, apiBase, closeRoom }`. It receives `{ room, view, serverNow }` for `dealing | playing | ended` and owns the full TV screen during a game. Optional named exports `waitingSlides({ memberCount }) → [{ kicker, title, html }]` (waiting-room rules carousel) and `briefingSlides({ memberCount })` (pre-game briefing guide on the TV; the shell falls back to `waitingSlides` when absent). Reuse `public/js/tv-sound.js` (`playDraw`, `playRoundStart`, `playDeath`, `playWin`, `scene('lobby'|'deal'|'game'|'result')`, …).
4. **`player.css`** / **`tv.css`** — optional styles; the shells inject them automatically when the game is opened.
5. Register in `src/games.js`:
   ```js
   import rulesRace from '../public/games/rules-race/engine.js';
   export const games = { [virus.meta.id]: virus, [rulesRace.meta.id]: rulesRace };
   ```
   The host dashboard picker, `/api/games`, session start (member count validation against `meta.minPlayers/maxPlayers`, options from `optionDefs`), timers, host controls, point settlement, history, TV, phones and Vercel deployment all work automatically.
6. Optional — **action-log descriptions**: export `describePlayerAction(state, actorId, action)` (called right after a successful `handleAction`; returns `{ kind, text, actorRoleLabel? }`). The server records the entry on the room's privileged `actionLog` (admin always sees it; host when the admin shares it). All six shipped engines implement it (e.g. Virus returns `investigated #4 Nia — found Terrorist`, `shot #3 Rex — eliminated (Ordinary Citizen)`, `sealed a role guess: …`).
7. Optional — **admin test bench support**: add `public/games/<id>/bot.js` exporting `actions(view, ctx)` (private playerView in, candidate actions out — may be `async`; `ctx.similarity` is available for scoring games) and `describe(action, view)` (short text for the admin bot log), and register it in `src/bots.js`. `listGameMetas()` then reports `bots: true`, the game appears in the admin Game test bench, and sandbox rooms drive its bots automatically.
   For host-paced rounds, expose `awaitingNextRound`/`nextRound` in `publicView`/`playerView`, stop the clock (no `endsAt`) while waiting, refuse player actions until `{ type: 'startRound' }` restarts the clock, and emit a results event (`round_ended`) separately from `round_started`.
7. Add `test/<game>.test.js`; see `test/platform-socket.test.js` for driving rooms over real sockets.

---

## Security & privacy

- **No player URLs** — identity is an opaque random token in an HttpOnly cookie; secrets are redacted server-side per audience (TV/host dashboard receive only public-quality views; each phone gets only its own role/notices; for sealed guesses only the guessed player's name is public via the TV hint — the guesser and guessed role stay sealed until the final result).
- **Session creation is gated** by single-use UUID keys generated in the admin console. A key can be revoked before use; a host can hold only one open session; closed session codes stop resolving.
- **Admin console** requires `ADMIN_KEY`; login creates an HttpOnly admin session. **Always set `ADMIN_KEY` in production** — locally it defaults to `dev-admin` with a startup warning.
- **Host dashboard shows no secrets** (no living roles, no infection info) so a host who also joins as a player on their phone can't cheat from the dashboard.
- **Lobby hygiene**: duplicate names per session rejected (case-insensitive); names/limits validated; host can remove members between games; players can leave unless they're in an active game; eliminated phone views lock; a join during an active game becomes a spectator until the next game.
- **Not a vault**: anyone with the session code can join a seat (the host can remove them). Don't share the admin key or creation keys.

---

## Project structure

```
├── server.js                 # local entry: `npm start` (prints /host, /tv, /admin, LAN URLs)
├── api/server.js             # Vercel Function entry (Express API + Socket.IO over WebSockets)
├── vercel.json               # framework:null, fluid, cleanUrls, /api/server/(.*) rewrite
├── src/                      # PLATFORM (shared by every game)
│   ├── server.js             # createAppServer(): REST API, sessions, sockets, rooms, timers, bots, settlement
│   ├── games.js              # game registry — import each game's engine.js here
│   ├── bots.js               # bot registry for the admin Game test bench (game id → bot.js)
│   ├── similarity.js         # Hidden Word AI scorer (embeddings + percentile calibration, WordNet/lexical fallback)
│   └── core/
│       ├── data.js           # Data layer: users, sessions, keys, settings, admin sessions, room snapshots
│       └── store.js          # KV JSON store: MemoryStore, UpstashStore (REST), createStoreFromEnv()
├── public/
│   ├── index.html            # marketing landing page (/)       → js/landing.js, css/landing.css
│   ├── play.html             # player phone shell (PWA, /play)   → js/phone.js
│   ├── tv.html               # TV shell (waiting room + game)    → js/tv.js
│   ├── host.html             # host dashboard                    → js/host.js
│   ├── admin.html            # platform admin console            → js/admin.js
│   ├── css/{landing,app,tv,dash}.css  # landing / phone / TV / host+admin styles
│   ├── js/{landing,phone,tv,host,admin,tv-sound}.js, js/shared/{util,conn}.js
│   ├── manifest.webmanifest, sw.js, icons/, vendor/socket.io.min.js
│   ├── games/virus/          # ONE FOLDER PER GAME — The Virus Game
│   │   ├── engine.js, content.js, player.js, player.css, tv.js, tv.css, bot.js
│   ├── games/remove-one/     # Remove One — engine, content, phone & TV modules, bot.js + CSS
│   ├── games/hidden-word/    # Hidden Word — words, engine, bot brain, content, phone & TV modules + CSS
│   ├── games/rules-race/     # Rules Race — rules, engine, content, bot, phone & TV modules + CSS
│   ├── games/gem-black-market/  # Gem Black Market — engine, content, bot, phone & TV modules + CSS
│   ├── games/time-auction/   # Time Auction — engine, content, bot, phone & TV modules + CSS
├── game-briefs/              # Research briefs: suitable Devil's Plan S1–S3 games (README, SUGGESTIONS.md, 19 briefs, _excluded.md)
├── scripts/{gen-icons.mjs, qa-smoke.mjs, qa-remove-one.mjs, qa-hidden-word.mjs, qa-rules-race.mjs, qa-gem-black-market.mjs, qa-time-auction.mjs, qa-test-bench.mjs, qa-action-log.mjs, qa-redesign.mjs}
└── test/                     # node --test: engine rules, similarity scorer, store, platform & game socket integration
```

---

## Deploying to Vercel (Git push)

`vercel.json` + `api/server.js` are ready for Vercel's WebSocket Functions:

- `"framework": null` prevents Vercel from treating the local root `server.js` as an Express app.
- Static files (`public/`: shells, icons, games, docs) are served by the CDN; `cleanUrls` maps `/tv`, `/host`, `/admin` to their `.html`.
- The single rewrite `"/api/server/(.*)" → "/api/server"` hands **all** REST + Socket.IO subpaths to one Node Function (`api/server.js`) while preserving the original URL path. Clients auto-detect the base path: on HTTPS they call `/api/server/api/*` and connect Socket.IO with `path: '/api/server/socket.io'` + `transports: ['websocket']`; locally they use `/api/*` and `/socket.io`.
- **Deploy via GitHub push:** push this repo to GitHub, then in Vercel **Add New → Project → Import** `zetaio-admin/friendship-games`. No build command, no output directory override (Vercel serves `public/` automatically from the detected settings — keep `vercel.json` as is). Every push to `main` then deploys automatically.
- **Environment variables to set in Vercel:**
  | Variable | Why |
  |---|---|
  | `ADMIN_KEY` | **Required** — your secret key for `/admin` (otherwise the dev default `dev-admin` is used). |
  | `UPSTASH_REDIS_REST_URL`, `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL`, `KV_REST_API_TOKEN`) | From Vercel Marketplace → Upstash Redis (free) → makes users/sessions/keys/points persist across instances & deploys. Without them, state is per-instance memory. |
  | `PUBLIC_URL` (optional) | Public origin used for QR/join links in emails/TV if not using the request origin (e.g. `https://games.example.com`). |
- **WebSocket lifetime / reconnects:** the team is on **Vercel Pro**; `vercel.json` sets `functions["api/server.js"].maxDuration = 800` — Pro's GA maximum (connections cut every **13m20s**; Hobby is capped at 300s). The 1800s (30 min) extended beta requires Static IPs (a **$100/month per project** add-on plus Private Data Transfer) or Enterprise Secure Compute — not enabled here. Static IPs are outbound-only and not needed for WebSocket durability. Vercel still closes every WebSocket when the Function reaches its max duration — no Vercel plugin or Marketplace integration removes that limit. For a connection that never cuts, move Socket.IO to a long-running Node host (the same code runs with `npm start` on Railway/Render/Fly/Cloud Run/VPS) or use a managed realtime provider from the Vercel Marketplace (Ably, Pusher, PubNub, Supabase Realtime, Liveblocks) for the socket transport. Note Pro bills provisioned memory for the whole lifetime of a live WebSocket instance (Active CPU pauses while idle).
- **What the cutover feels like:** the server heartbeat is **pingInterval 25s / pingTimeout 300s** (~325s of grace before the server drops a silent socket — enough to survive a phone screen lock or a frozen background tab), and clients retry **every 300ms** (backoff max 2s, infinite attempts) with immediate retries when the phone/tab comes back online or regains focus, plus a stale-transport refresh on phone wake (no server ping for 75s). The reconnect pill stays in "Reconnecting…" for a 2s grace window before showing offline / an error toast, so the expected Vercel rollover is effectively invisible: Socket.IO reconnects and reloads the latest `rev`/`epoch` state in a few hundred ms. With Upstash configured, rooms rehydrate across instances; for multi-instance live push fan-out add `@socket.io/redis-adapter` (requires a long-running Node/Redis host).

---

## Environment variables

| Variable | Purpose |
|---|---|
| `ADMIN_KEY` | Admin console key for `/admin`. Local default `dev-admin` (warns). |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` / `KV_REST_API_TOKEN`) | Enable Upstash Redis persistence. |
| `PUBLIC_URL` | Public base URL for QR/join links. |
| `PORT` | Local port (default `3000`). |
| `AI_GATEWAY_API_KEY` | **Optional (Hidden Word)** — Vercel AI Gateway key for embeddings (default model `openai/text-embedding-3-small`). |
| `OPENAI_API_KEY` | **Optional (Hidden Word)** — direct OpenAI embeddings (default model `text-embedding-3-small`). |
| `HIDDEN_WORD_EMBEDDINGS_API_KEY` / `_URL` / `_MODEL` | **Optional (Hidden Word)** — custom OpenAI-compatible embeddings provider (URL may be a `.../v1` base or full `.../embeddings` URL). |
| `HIDDEN_WORD_SCORER` | **Optional** — `auto` (default), `embeddings`, `wordnet`, `lexical`. Without any provider key Hidden Word uses the keyless WordNet/Datamuse fallback. |
| `HIDDEN_WORD_PROVIDER_TIMEOUT_MS` / `HIDDEN_WORD_PROVIDER_COOLDOWN_MS` | **Optional** — embeddings request timeout (default 8000 ms) and fallback cooldown after a failure (default 60000 ms). |

---

## Tests & QA

```bash
npm test        # 264 node:test cases: Virus / Rules Race / Remove One / Hidden Word / Gem Black Market / Time Auction engines & bots, action-log hooks, antidote/self-test/win-condition rules, mid-game exclude/restart, similarity scorer, state sync, store, platform + game sockets
npm run qa      # headless-Chrome E2E: admin → key → host session → TV → 8 phones → full Virus game → points → admin
npm run qa:remove-one  # headless-Chrome E2E: Remove One + session scoring + End-session final ranking
npm run qa:hidden-word # headless-Chrome E2E: Hidden Word (scripted scorer) + session scoring + End-session final ranking
npm run qa:rules-race  # headless-Chrome E2E: full 8-phone Rules Race (briefing, deal, draft, round/turn labels on TV + phones + host, host-started round gates, rule-change window, office/group rule, prison, finish reveal + payout)
npm run qa:gem-black-market  # headless-Chrome E2E: full 8-phone Gem Black Market (briefing, private draw, opening bid, swaps + peek, round reveal + host-started Round 2, Manitto result/payout)
npm run qa:time-auction  # headless-Chrome E2E: full 4-phone Time Auction (briefing, private draw + private token catalogue, gemstone values, green bidding-window light without live holding status, blind holds, natural 15s deadline, pause/resume, force-closed active holds, reveals, gem-value final payout + settlement, 320px phone check)
npm run qa:bench       # headless-Chrome E2E: admin Game test bench (all-bots room on TV, then one phone joins)
npm run qa:log         # headless-Chrome E2E: action log (admin viewer → share with host → host click-modal → hide) + TV circle geometry + TV public log rail/overlay
npm run qa:redesign    # visual regression: 125 shots across phone 390/320, TV 1920/1366 (theme, waiting, briefing, characters, Virus/Remove One, all 4 Virus endings with win explanations; Rules Race has its own qa:rules-race screenshots)
npm run icons   # regenerate PWA icons
```

- **Time Auction engine** (`test/time-auction-engine.test.js`): 35 tests — setup/options (2+ and 24-player tables, option fallbacks), gemstone token catalogue (type multipliers × karat values, unique ids, 9/13/19-lot subsets, no baked-in order), private full-token preview from the deal phase (catalogue-sorted, hidden auction order, never in public views), private deal draw, hold_start/hold_end state machine and server-measured all-pay deductions, budget clamping/0-budget blocks, one-hold-per-lot and zero-duration bids, auto-close at the bid deadline (including late releases capped at the deadline), longest-positive-bid winner + remaining-time and secret-draw tie-breaks, winning a lot adds its gem value (reveal token details, value totals), passed-in lots, reveal-timer auto-advance through 9 lots to the final ranking, host pause/resume (closes active holds and the green window), force-close/skip and final-reveal end, live privacy/redaction (no budgets, bid durations, holding/placed state or holding events in public/opponent/host views), precise reveal data, 2–6-player payouts (including 2-player), highest-gem-value ranking (a single high-value gem outranks several small gems) + `highest_value`/`time_tiebreak`/`draw_tiebreak` reasons, mid-lot and mid-reveal exclusion, full-game simulation via timers, action descriptions and the hold/release bot brain.
- **Gem Black Market engine** (`test/gem-black-market-engine.test.js`): 38 tests — setup/options (rounds/swap/bid timers, peek cost, fallback defaults), scaled deck for 8/9/10/12/16 players, secret single-cycle Manitto, opening bid (winner pays, ties by draw, timeout/force fills 0), fresh round deals and rotated turn order, clockwise + reverse swap passes, bomb restrictions (+3 bomb bonus), auto-swap on timeout, peek cost/privacy/repeats, round-reveal scoring (gem × buyers, Diamond +1, bombs, costs), next-leader rules (−6 → −4 → previous), redaction, host pause/resume/force/exclude/startRound, final multiplication ranking/tiebreaks/payout, host panel data and the bot brain.
- **Gem Black Market sockets** (`test/gem-black-market-socket.test.js`): 2 tests — briefing gate → private draw → secret opening bid privacy → 8-player swap passes (slot/trash/player swaps, bomb restrictions, private peek matching the revealed board) → host-gated Round 1 reveal → host starts Round 2 → final Manitto multiplication, payouts and session settlement; plus the all-bots admin test bench run to settlement, log checks and bot cleanup.
- **Rules Race engine** (`test/rules-race-engine.test.js`): 54 tests — setup/options (track/turn/office/draft/change timers), seat deal, prep draft + timeout, rule builder (`buildPersonalRule`/`buildGroupRule` grammar, canonical text/letters/category, deterministic ids, invalid builds rejected without consuming a pick, built personal/group rules firing and redaction, `state.customRules`), 32 personal + 22 group cards including sabotage effects (retreat, lose/steal tickets, lose_tickets_others, skip_turn) and START-tile prison immunity (`prison_blocked`), turn order by rule letter length with seat tiebreak, standard die faces + deterministic RNG, prison/escape flow + tickets, office benefits only on die-roll landings (3 offices), rule movement and office rule, personal + group rule firing order, group-rule replacement (pool or built), host-gated full rounds (`step: 'wait'` + `startRound`), rule-change windows every 3 complete rounds (fresh secret hands, swap/build/keep, timeout/force, finished/excluded handling, fixed turn order), personal-rule secrecy/redaction, host pause/resume/force/exclude/restart, finish order + payout, `describePlayerAction`, host panel data (Turn stat + `TURN n/t` / `ROUND n` copy).
- **Rules Race round vs turn** (`test/rules-race-round-turn.test.js`): 4 tests — `roundNumber` stays fixed on Round 1 while `turnNumber` advances 1→2/8; the host gate reports the completed Round 1 + nextRound 2 and `startRound` moves the race to Round 2 with turns restarting at 1/8; a skipped turn still consumes turn 1 of 8 before the next racer gets turn 2/8; the round-3 rule-change window reports `roundNumber: 3` / `nextRound: 4`.
- **Rules Race sockets** (`test/rules-race-socket.test.js`): 3 tests — briefing gate → draw → private prep draft → first roll over 8 phones with privacy assertions; full bot-bench race across host-gated rounds and rule-change windows → settlement → cleanup; **mixed sandbox (human + 8 bots)** proving strict sequential roll order, bots waiting for the human's draw/pick/roll/office and host-started rounds, with no clock auto-resolve in human sandbox rooms.
- **Hidden Word engine** (`test/hidden-word-engine.test.js`): 2+ players (no upper limit), private draw/setter order, 5 given words per setter run, pick from remaining given words + pick timeout, hidden-word & future-envelope secrecy, clue validation/scoring, fixed 95% threshold → guessing, 20-clue failure & clue-timeout failure (−2 penalty, setter run ends, next setter), refusal of early stop, cumulative setter bank 1 → 2 → 6 across 3 stages on the same word (same word continues after stages 1–2), setter keeps bank if guessed later, extra answers (max 1 per guess phase, −1 at payout, reset each stage), host pause/resume/force/startRound, setter completing all 5 words then next setter, full-game ranking + payout minus extras, last-setter end, `excludePlayer`, `describePlayerAction`, view redaction, host panel data.
- **Similarity scorer** (`test/similarity.test.js`): fake embeddings provider (OpenAI-compatible payloads, batching, caching, percentile calibration, exact word, 99.9 cap), custom/gateway/OpenAI env config, provider failure → WordNet fallback with single warning + cooldown, malformed payloads, WordNet rank mapping / reverse cap / keyless `closest`, lexical last resort.
- **Hidden Word sockets** (`test/hidden-word-socket.test.js`): injected fake scorer through the real server (static assets, `/api/games`, dealing draw, pick/clue/threshold/guess flow, extra answer, sealed guesses, host-paced result + `startRound`, 3-stage cumulative bank 1 → 2 → 6, 20-clue penalty end-of-run, remaining setters failing out, final settlement + session points/history, scorer failure handled cleanly).
- **Remove One engine** (`test/remove-one-engine.test.js`): setup/options, play/keep validation & secrecy, duplicates void & lowest unique wins, card economy (held one round, 2-card round 6, deck reset), checkpoints & tie-breaks, timeouts, host pause/resume/force, final ranking payout table, 12-player game, view redaction, host feed, bot brain (`bot.js` actions + full bot-only game).
- **Virus engine** (`test/virus-engine.test.js`): roles 7+ (no upper limit, automatically scaled Terrorists/Researchers/Journalists/Officers/Fanatics/Citizens), antibody, spread/wrap/dead-skip/convergence/death timing, antidote timing, antibody recovery, cure, antibody-death, win conditions, officer/fanatic scoring, sealed guesses, Secret Keeper bonus, redaction, timer, action validation, `result.win` / `winExplanation` coverage for all endings (cure, all Terrorists eliminated, all citizens eliminated, round-7 cap, death causes, mission rounds, phone `More detail` rows).
- **Store** (`test/store.test.js`): MemoryStore & UpstashStore KV/getMany/list isolation, Upstash REST command shapes, env selection, full Data-layer flows on both stores.
- **State sync** (`test/state-sync.test.js`): every emitted host/TV/player payload has numeric `rev` + string `epoch` with strictly increasing revs per socket; concurrent draws/plays/keeps are serialized without lost or double-applied transitions; double `startRound` lets exactly one win; REST `/api/host/state` is versioned and current; final state is consistent across host/TV/players.
- **Platform** (`test/platform-socket.test.js`): admin login/keys/settings/users/sessions, **host screen Remove + Return to lobby** (Remove during briefing rebuilds the room for remaining members; Return to lobby aborts dealing/playing games with no points/history and removes snapshots; mid-play Remove kicks the phone and drops the seat), **pre-game briefing gate** (real sessions start in `briefing` with TV `view: null`, safe phone pre-draw view, locked draw/actions/reveal/begin, `startDealing` → `dealing`, finishGame/endSession from briefing award nothing, hydration of a briefing room on a second instance), **host mid-game controls** (`restartGame` creates a fresh room with no points settled; `excludePlayer` removes a bot seat mid-play, cleans up its sandbox profile, and restart is rejected below the game's minimum), **privileged action log** (admin always sees live + finished snapshots via `getLog`; host payload hides it until `setHostLog` enables sharing and the host button/state updates; TV never receives it; snapshot survives `finishGame` and session close; hidden after sharing off), **admin test bench** (game registry includes Rules Race, Gem Black Market and Time Auction + their optionDefs; sandbox Remove One, Virus and Hidden Word rooms created with bots, auto-draw/auto-begin/auto-play → settled, second run, 409 while running, bots excluded from users/leaderboard, cleanup on close), key-gated host creation, member join/limits/removal/leave, TV attach, host actions, full Virus game over sockets with redaction checks, point settlement (game-night + global, with independent point math), history, finish→waiting, second game, admin force-delete, cross-session profiles (each night restarts at the session's starting points while all-time points persist), **Remove One end-to-end over sockets** (draw, play/keep, host force-resolve, two games of accumulating game-night scores, End session final ranking on host/TV/phones, cancel/reopen, close message), hydration from a shared store by a second server instance, timer auto-advance, admin permission failures.
- **Host screen controls:** **Remove** (button on every member row; `host:action { type: 'excludePlayer', userId }`) works in every phase: while playing, it calls the game engine's optional `excludePlayer(state, userId, now, ctx)` hook (Virus: eliminates + reveals role + win check + scores 0; Remove One: removes from order/pending and resolves if everyone left has submitted; Hidden Word: removes guesser or skips an excluded setter; Rules Race: removes the racer from the order/turn order and resolves the current turn if needed; Gem Black Market: removes their card/bid/peek, reconnects the Manitto ring and passes the turn / re-derives the next leader; Time Auction: removes their hold/bid from the current lot and order and excludes them from the result), deletes them from the room/session/scores, kicks their phone (`session:kicked`) and deletes throwaway sandbox bots; during the briefing/card draw the room is rebuilt for the remaining members (fresh roles/cards/draw; returns to the waiting room if below the game minimum); after the game has ended only the session roster/scores are updated. **Restart game** (`restartGame`) discards the active non-ended game (no points/history) and starts the same game/options fresh with the current members, subject to the game's min/max player limits. **Return to lobby** (`returnToLobby`) is on every in-game panel: it aborts a briefing/draw/playing game or leaves a finished game's result screen, returns everyone to the waiting room, discards an unfinished game with no points/history, and preserves settled points for a finished game. Play moves made by the host are logged as host entries in the privileged action log.
- **QA** (`scripts/qa-smoke.mjs`, `qa-remove-one.mjs`, `qa-hidden-word.mjs`, `qa-rules-race.mjs`, `qa-gem-black-market.mjs`, `qa-time-auction.mjs`, `qa-test-bench.mjs`, `qa-action-log.mjs`, `qa-redesign.mjs`): real browser UI flow across admin, host, TV and phone contexts; saves screenshots to `qa/`, `qa/theme/`, `qa/redesign/`, `qa/action-log/` etc. (Hidden Word uses a deterministic scripted similarity scorer injected via `createAppServer({ similarity })`; includes 1366×768 TV and 320px phone layout checks and the numbers-first admin tab/drawer flow). `qa-action-log.mjs` drives the admin log viewer + host-sharing toggle (host opens the log from the topbar button), asserts the Virus TV circle is a true ring (8 equal radii, centred hub, dead medallions very faint, no overflow at 1920×1080 and 1366×768) and checks the TV PUBLIC LOG rail + Full log overlay show the same entries; `qa-smoke.mjs` also checks private-log timestamps, the phone Public info sub-tab and the eliminated viewer's Public log tab, the pre-game briefing gate (TV guide, phone instructions, locked draw, host `#start-dealing-btn`), the **?** rules overlay on the deal/play/result phone screens, the win-explanation blocks (TV `.tvr-why`, phone `.res-why`) on the cure result, the reconnect buttons on phone/TV/host (clicking keeps the latest state), `qa-rules-race.mjs` plays a full 8-phone Rules Race (briefing, deal, draft, rule builder on phone 0 and 320px, center-stage big die, round-vs-turn labels on TV/phones/host, host-gated rounds, rule-change window, turn, office + built group-rule reveal, prison, finish reveal, result) saving screenshots to `qa/rules-race/`, `qa-gem-black-market.mjs` plays a full 8-phone Gem Black Market (briefing, private draw, opening bid, swaps with a private peek and bomb rules, Round 1 reveal, host-started Round 2, Manitto result/payout) saving screenshots to `qa/gem-black-market/`, and `qa-time-auction.mjs` plays a full 4-phone Time Auction (briefing, private draw + private full token catalogue, gemstone lot values, green BIDDING WINDOW OPEN light with participants only, blind holds with frozen budget clock and no elapsed timer, real hold-to-bid privacy, natural bid-deadline auto-close, host pause/resume, force-closed active holds, paused-reveal checks, 9 lots to gem-value final payout + settlement, 320 px phone overflow check) saving screenshots to `qa/time-auction/` → screenshots in `qa/action-log/` and `qa/`.

### Landing page design notes

The landing page (`public/index.html` + `public/css/landing.css` + `public/js/landing.js`) is plain HTML/CSS/JS with **zero external requests** (inline SVG icon sprite, system grotesk stack, no web fonts or images). It uses the **Midnight Studio** palette (deep slate `#0a0c11`, off-white `#f3f5f9`, electric indigo `#9a8cff`, muted red `#f0645f`, emerald `#34d399`, blue `#60a5fa`, amber `#f0a35c`), is built mobile-first with fluid type, and includes:

- Sticky header with a keyboard-accessible mobile menu (`aria-expanded`, `Escape` closes, closes on outside click/link tap).
- Hero product mock (TV scoreboard + floating role/sealed-guess cards) laid out so cards never cover the mock's content at any width from 360 px to 1440 px+.
- **Game shelf** (`#game-shelf`) is rendered from `GET /api/games` (`title`, `tagline`, `description`, `playersLabel`, `durationLabel`, `accent` from each game's `engine.js` meta, HTML-escaped, accent validated). The static HTML inside `#game-shelf` is the no-JS/offline fallback; the "More games on the way" card always sits last. To add a game to the landing page, just register it in `src/games.js` — no landing edits needed.
- Platform-first copy: The Virus Game is presented as "Featured game · 01" inside its own spotlight and roles section; everything else (hero, how-it-works, features, FAQ, CTA) talks about the platform.
- Scroll-reveal animations that are disabled under `prefers-reduced-motion` (and content stays visible without JS).
- Native `<details>` FAQ (one open at a time), semantic landmarks/headings, visible focus rings, and 44 px+ touch targets for primary controls.

Design guidance was generated with the `ui-ux-pro-max` skill (`--design-system`: "Feature-Rich Showcase" landing pattern, dark-mode contrast checks, 375/768/1024/1440 breakpoints, reduced-motion rules).

---

## Troubleshooting

- **QR/link points to `localhost`** — open the host dashboard via your LAN IP, or set `PUBLIC_URL`; the server also falls back to detected LAN IPs when opened on localhost.
- **Phone can't reach the server** — same Wi-Fi; laptop firewall must allow Node; guest Wi-Fi with client isolation blocks phone↔laptop traffic (use hotspot or deployed host).
- **No sound on the TV** — click anywhere once (browser gesture rule); check tab/system output.
- **Forgot admin key** — set `ADMIN_KEY` and restart/redeploy.
- **A session key is rejected** — keys are single-use and revocable; generate a new one in `/admin`.
- **Player lost their points** — the global profile lives in that phone browser's `dp_user` cookie; clearing cookies/switching browsers creates a new profile. An admin can adjust points in `/admin`.
- **Vercel “session expired”** — the room lived on another/evicted instance; with Upstash configured, persistent data survives and rooms rehydrate; reload/rejoin if a live socket was lost.

---

## Credits

Inspired by the Devil's Plan games. All code and copy here are original. Built with Node.js, Express, Socket.IO, and zero-dependency browser modules (plus optional Upstash Redis over REST).
