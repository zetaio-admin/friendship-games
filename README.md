# Devil's Plan Party 🎭☣️

A **TV + phone party-game platform** inspired by *The Devil's Plan* (Netflix).
The first game is **The Virus Game** (Season 1, Episode 1): 8–12 players sit in a room with one **TV screen** that shows the rules, timer, and official announcements, while everyone else uses their **phone** as a private console for secret roles, abilities, and sealed role guesses.

- 📺 **TV screen** — open `/tv` on the laptop connected / mirrored to your TV. Join QR, auto-rotating rules slides, dramatic card-draw, live dashboard, cinematic round-transition reveals, sound effects & ambience, final reveal.
- 📱 **Phone** — a mobile-first PWA (also works as a plain web page — no install required): private role card with full instructions, tips & secrecy guide, secret actions, private results, log, public board, elimination screen.
- 🔊 **Sound** — procedural Web Audio only (no audio files): lobby ambience, join chimes, card-draw sounds, round gongs, death stings, cure chimes, win fanfares, final-10-seconds ticks. Press `M` to mute, `F` for fullscreen, `R` for rules overlay; click / press Space to skip reveal cards.
- 🔒 **No player URLs** — there are no per-player links to guess. Identity is an opaque, random, **HttpOnly cookie** issued by the server; every payload is redacted server-side. The TV never receives secrets.
- 💬 **No in-app chat** — players must scheme face-to-face (whisper, pass notes, use signals). The rules and tips teach them how.
- 🧩 **Not a one-game app** — games are drop-in modules in their own folders (`public/games/<id>/`); the TV picker lists every registered game.
- 🗃️ **In-memory by default** — zero external services. A tiny async store interface makes adding Redis/Postgres a ~20-line adapter.

> Fan-made project, not affiliated with Netflix or the show.

---

## Quick start (local game night)

```bash
npm install
npm start            # → http://localhost:3000
```

1. Connect your laptop to the TV (HDMI, AirPlay mirroring, or cast the browser tab) and open **http://localhost:3000/tv**.
2. Press **F** (fullscreen) and **click once anywhere** so the browser allows audio. The lobby shows a **room code + QR code** that points at your laptop's LAN IP.
3. Players (8–12) join on their phones on the **same Wi-Fi** by scanning the QR (or opening the shown URL and typing the code).
4. The **first player to join is the host** (host controls live on their phone, including if they get eliminated). The host picks the round length, then hits **Start Game — deal the cards**.
5. Everyone taps the card on their phone at the same time (**The Draw**). Once all cards are drawn, the host taps **Begin Round 1**.

Requirements: Node 20+. No database, no accounts, no external services.

**PWA install:** over HTTPS (any deployment) or `localhost`, phones can "Add to Home Screen". On a plain LAN HTTP address it still works perfectly as a web page in the browser — installing just isn't offered. Refreshing a phone is always safe: the cookie restores the seat and private view.

---

## How The Virus Game works

Full beginner-friendly instructions, role cards, tips, a secrecy guide, and the points table are in the app itself (TV slides in the lobby / press `R`, and the phone's **My card** tab). This is the short version.

### Roles (by player count — 8–12 supported)

| Players | Terrorists | Ordinary Citizens (1 secretly has antibodies) | Researchers | Journalist | Officer | Fanatic |
|--------:|-----------:|---------------------------------------------:|------------:|-----------:|--------:|--------:|
| 8  | 2 | 2 | 2 | 1 | 1 | — |
| 9  | 2 | 2 | 2 | 1 | 1 | 1 |
| 10 | 2 | 3 | 2 | 1 | 1 | 1 |
| 11 | 2 | 4 | 2 | 1 | 1 | 1 |
| 12 | 2 | 5 | 2 | 1 | 1 | 1 |

Every player also has a **public number** (1–N, shown on the TV). The antibody holder is chosen secretly among the ordinary citizens — **nobody knows who it is, not even them**, until the game ends.

### Teams & winning

- **Citizens** (ordinary citizens, researchers, journalist) win when **both Terrorists are dead** OR the **cure is developed**.
- **Terrorists** win when **at least one Terrorist is alive** AND **every player except the antibody holder is dead**.
- **Neutrals** (Officer, Fanatic) don't win or lose with a team — they chase points using their own rules.
- If the **antibody holder dies before the cure is complete, the cure becomes impossible** — the Citizens can only win by eliminating both Terrorists.

### Actions (all on the phone, during any round)

- **Terrorists** (know each other): one **shared Virus** (once per game, seeds patient zero) · each has one **Bullet** (instant kill) and one **Antidote** (cures a player; stops the spread in that direction only if given in the round they were infected).
- **Researchers** (know each other): **Develop Cure** — once per round, together, pick a living player. Success only on the living antibody holder. **No immediate feedback** — progress is announced at the start of the next round. Two successes complete the cure and win immediately at the next round start.
- **Journalist**: **Investigate** once per round — privately learn a living player's character (antibody status is never shown).
- **Officer**: **Shoot** once per round, every round, with no total limit.
- **Everyone**: **Test Yourself** once per game — privately learn whether you are infected right now.
- **Everyone**: **Seal a Role Guess** once per game (see below).

### The virus & the circle

- The virus spreads along the **circle of numbers** (1 and N are neighbours): starting the round **after** the seed, one new number in each direction is infected every round (two per round; one fewer if the fronts meet).
- **Dead players are skipped** in the spread.
- Infected in round R → **dies at the start of round R + 2** unless cured.
- The **antibody holder** can be infected and passes the virus on, but recovers after every round and never dies from the virus (a bullet can still kill them).
- At the start of every round from round 2 the TV announces: **cure progress**, **virus deaths**, and the **total number of infected players** (a count, never names).
- Deaths always reveal **name + number + character** — **never antibody status**.

### Points (the show calls them Pieces; here they're points)

| Role | Points |
|---|---|
| **Terrorist** | **4** each if Terrorists win (even a dead Terrorist). 0 otherwise. |
| **Ordinary Citizen** | **1** if Citizens win, **+1** if they survive. 0 otherwise. |
| **Researcher** | **1** if Citizens win, **+1** if the cure is developed. 0 otherwise. |
| **Journalist** | **1** if Citizens win, **+1** if they survive. 0 otherwise. |
| **Officer** (neutral) | Points **only if the Officer personally shoots BOTH Terrorists**. Second kill by round 2 → **4**, round 3 → **3**, round 4 → **2**, round 5 → **1**, round 6+ → **0**. If either Terrorist dies another way → **0**. |
| **Fanatic** (neutral) | Points for dying from **any** cause (virus, Terrorist bullet, or the Officer's bullet): round 1 → **3**, rounds 2–3 → **2**, round 4 → **1**, round 5+ or alive → **0**. |
| **Sealed Role Guess** (everyone) | Once per game, guess another living player's character (not yourself or your partner). Sealed until game end. **Correct:** guesser **+2**, guessed player **−1**. **Wrong:** guesser **−1**. |
| **Secret Keeper bonus** (everyone) | At game end, count correct guesses made against each player. Every player tied for the **fewest** (0 if nobody guessed their character right) receives **+3**. Ties share it. |

**Why sealed guesses exist:** they are the built-in incentive not to reveal your identity. Tell someone your role (or let them work it out) and they can lock in +2 for themselves and −1 for you — and being correctly guessed can cost you the +3 Secret Keeper bonus. Lies and bluffs still matter: guesses check the character you actually hold, not what you claimed. Guesses are only revealed in the final scoring, so they don't turn into a second investigation ability during play. Points can go below zero. Correct guesses still count if the target (or guesser) dies later.

### Rule adaptations & edge decisions

- **8 players** has no Fanatic (the role table above is the only difference).
- Abilities are triggered by **phone buttons**, not the show's physical hidden tasks.
- Rounds default to 30 minutes; the host can choose 5/10/15/20/30 minutes in the lobby. When the clock hits zero (or the host ends the round) the server resolves: antibody recovery → cure mission result → virus spread → virus deaths → win check → TV announcement → fresh clock.
- Cure results are announced only at the **start of the next round** (as in the show). Bullet/Officer deaths are announced immediately.
- Fanatic scores on **any** death (in the show the Officer shot the Fanatic in round 4 and he still earned his point).
- A dead Terrorist's unused **personal** bullet/antidote are lost; the **shared** Virus stays usable by the surviving Terrorist if unused. A surviving Researcher can keep running missions alone.
- Once the antibody holder is dead, every mission fails (targets must be alive); the only citizen win is killing both Terrorists.
- Antidote on a non-infected player is consumed with no effect — and the app deliberately does **not** tell the Terrorist whether it worked.
- Guess restriction: not yourself, not your partner (Terrorist/Researcher teammate), target must be alive, character must exist in this game's role table. Guessing "Ordinary Citizen" for the antibody holder is correct — antibodies are not part of a guess.

---

## Security & privacy model

- **No player URLs.** The phone app lives at `/`; nothing in the URL identifies a player. Join via `POST /api/join` (room code + name) and the server sets `dp_player` — a random 192-bit token in an **HttpOnly, SameSite=Lax** cookie. The TV gets its own `dp_tv` cookie from `POST /api/tv/room`. Socket.IO authenticates from the handshake cookie; forged/missing cookies get `no_session`.
- **Server-authoritative redaction.** Roles, partners, infection status, guesses, pending cure missions and antibody ownership never leave the server except to the one player who owns them. Alive players' roles are `null` in every view; dead roles are public; antibody status is revealed only in the final result. Sealed guesses are never leaked by the TV or to the target.
- **Reset-safe.** Refreshing a phone reconnects with the same cookie and restores the private view (including mid-game). The TV is display-only; nothing secret is ever sent to it.
- **Lobby moderation.** Duplicate names (case-insensitive) are rejected, the room locks at 12 players, and joins are refused once the game starts (until the host starts a rematch). The host can remove a lobby player; removal invalidates that player's cookie and disconnects their socket. Players can leave in the lobby or after the game ends.
- **Eliminated phones lock.** Dead players' views lose actions/log; their phone shows the elimination card and a public spectator board. (The host keeps clock controls even if eliminated.)
- **Not a vault.** Anyone in the lobby can create a new seat on a new browser — that's normal for a party game; the host can kick them. A tech-savvy player who inspects their own browser storage/WebSocket frames only ever sees what they're entitled to, because the server never sends more.

---

## Project structure

```
├── server.js                 # local entry: `npm start` on PORT (default 3000)
├── api/server.js             # Vercel Function entry (Express API + Socket.IO over WebSockets)
├── vercel.json               # fluid compute, static outputDirectory=public, cleanUrls
├── src/                      # PLATFORM (shared by every game)
│   ├── server.js             # createAppServer(): HTTP API, rooms, sessions, timers, broadcasting
│   ├── games.js              # game registry — import each game's engine.js here
│   └── core/store.js         # MemoryStore + Store interface docs (plug a database here)
├── public/                   # static root (CDN on Vercel)
│   ├── index.html            # phone shell (PWA)
│   ├── tv.html               # TV shell
│   ├── manifest.webmanifest, sw.js, icons/, vendor/socket.io.min.js
│   ├── css/app.css           # platform phone styles (landing, lobby, buttons, cards, toast)
│   ├── css/tv.css            # platform TV styles (canvas, corner controls, sound hint, game picker)
│   ├── js/phone.js           # landing → join → lobby → loads the game's player.js/css
│   ├── js/tv.js              # game picker → loads the game's tv.js/css
│   ├── js/tv-sound.js        # procedural Web Audio engine
│   ├── js/shared/{util,conn}.js
│   └── games/                # ONE FOLDER PER GAME (drop-in modules)
│       └── virus/
│           ├── engine.js     # pure rules engine (server-imported, no I/O)
│           ├── content.js    # role cards, tips, secrecy guide, rules, TV slides, formatters
│           ├── player.js     # phone UI (deal, play, log, card, host sheet, result)
│           ├── player.css    # phone styles for this game (loaded on demand)
│           ├── tv.js         # TV UI (lobby slides, draw, dashboard, reveals, result)
│           └── tv.css        # TV styles for this game (loaded on demand)
├── scripts/
│   ├── gen-icons.mjs         # pure-Node PNG icon generator (npm run icons)
│   └── qa-smoke.mjs          # headless-Chrome 10-phone + TV end-to-end QA (npm run qa)
└── test/                     # node --test: engine rules + Socket.IO integration + redaction
```

Runtime model: a **Room** holds lobby membership, host, phase (`lobby → dealing → playing → ended`), options, timer handle and an opaque `gameState`. Game modules are the only code that understands `gameState`. The core handles rooms/cookies/sockets/timers/views and calls the module.

---

## Adding another game (same repo, same server, same Vercel deploy)

Every game is **a single self-contained folder** — `public/games/<game-id>/` — and every game runs on the same Node/Vercel server and shares the same TV picker, lobby, QR, dealing ceremony, timers, cookies, host controls and rematch. To add one:

1. Create `public/games/<game-id>/` with:
   - **`engine.js`** — pure rules module, default export:
     ```js
     export default {
       meta: { id: 'rules-race', title: 'Rules Race', tagline: '…', description: '…',
               minPlayers: 4, maxPlayers: 12, playersLabel: '4–12 players', durationLabel: '20 min',
               accent: '#3ddc97',
               optionDefs: [{ key: 'roundMinutes', label: 'Round length', type: 'select', default: 10,
                              choices: [{ value: 10, label: '10 minutes' }] }] },
       createGame({ players, options, now }) { /* → JSON-serializable state */ },
       beginRound1(state, now) { /* set state.timer = { endsAt, remainingMs: null, paused: false }; push events */ },
       handleAction(state, playerId, action, now) { /* mutate; return { ok: true } | { ok: false, error } */ },
       handleHostAction(state, action, now) { /* 'pause' | 'resume' | 'endRound' → { ok } */ },
       onTimer(state, now) { /* advance the round when the clock expires */ },
       isEnded(state) { return state.ended; },            // set state.ended/state.result to finish
       publicView(state, ctx) { /* TV-safe data: NO secrets */ },
       playerView(state, playerId, ctx) { /* that player's private data (ctx.phase/drawn/drawnCount/…) */ },
     };
     ```
   - **`player.js`** — default export `{ mount(root, ctx), update(payload, skewMs), unmount(), showRules?(opts) }`. `ctx = { send(action), host(action), draw(), leave(), toast(msg, kind), haptic(pattern) }`. The platform shell handles landing/join/lobby; your module renders `dealing | playing | ended` from `payload.room` and `payload.view`.
   - **`tv.js`** — default export `{ mount(root, ctx), update(payload), unmount() }`. `ctx = { sound, apiBase, closeRoom() }`. Reuse `public/js/tv-sound.js` (`playJoin`, `playDraw`, `playDeath`, `playWin`, `scene('lobby'|'deal'|'game'|'result')`, …).
   - **`player.css`** and **`tv.css`** — optional styles; the shells inject them automatically the first time the game is opened.
2. Register the engine with **one import** in `src/games.js`:
   ```js
   import rulesRace from '../public/games/rules-race/engine.js';
   export const games = { [virus.meta.id]: virus, [rulesRace.meta.id]: rulesRace };
   ```
   That's it: the TV landing picker, `/api/games`, lobby, dealing, timers, sessions, host controls, rematch and redaction infrastructure work automatically, and Vercel serves the new folder from the same deployment + bundles its `engine.js` into the same Function.
3. Optionally add the new files to `public/sw.js` `CORE` for offline caching and bump `CACHE`.
4. Add `test/<game>.test.js` — the pure engine is trivial to unit test; `test/virus-socket.test.js` shows how to drive rooms over real sockets with bot clients.

## Adding a database

By default rooms and sessions live in **process memory** (`MemoryStore`) — nothing to configure, lost on restart. The server only talks to a small async store interface (documented in `src/core/store.js`):

```js
getRoom(code) / putRoom(snapshot) / deleteRoom(code)
getPlayerSession(token) / putPlayerSession(token, s) / deletePlayerSession(token)
getTvSession(token) / putTvSession(token, roomCode) / deleteTvSession(token)
```

Rooms are plain JSON snapshots. Writes go through a per-room promise chain; on a cache miss the server rehydrates a live room from `store.getRoom(code)`, reschedules its timer, and socket sessions keep working after a restart. To add a database:

```js
// e.g. Redis / Upstash
class RedisStore {
  constructor(redis) { this.redis = redis; }
  async getRoom(code) { const v = await this.redis.get('dp:room:' + code); return v ? JSON.parse(v) : null; }
  async putRoom(r) { await this.redis.set('dp:room:' + r.code, JSON.stringify(r)); }
  async deleteRoom(code) { await this.redis.del('dp:room:' + code); }
  // …same pattern for sessions (dp:psess:<token>, dp:tv:<token>)
}
const { httpServer } = createAppServer({ store: new RedisStore(redis) });
```

If you run **multiple server instances** (e.g., Vercel with several concurrent WebSocket Function instances, or a cluster), also add Socket.IO fan-out — e.g. `@socket.io/redis-adapter` on `io` with Redis pub/sub — and share the store across instances so any instance can serve any room and any reconnect. That's a natural next step; the room/broadcast/timer logic here is single-instance.

---

## Deploying to Vercel

`vercel.json` + `api/server.js` are set up for Vercel's WebSocket Functions (Socket.IO over WebSockets, `fluid: true`, static `public/`, `cleanUrls`):

- `"framework": null` stops Vercel from auto-detecting the local root `server.js`/Express as an Express app (which would try to run the local entrypoint as a function).
- Vercel serves everything in `public/` from the CDN (`/`, `/tv` → `tv.html` with `cleanUrls`), and every game folder under `public/games/<id>/` is served from the same static root.
- `api/server.js` exports an `http.Server` with Express + Socket.IO under `/api/server/*` (API at `/api/server/api/...`, Socket.IO at `/api/server/socket.io`). The single `rewrites` rule in `vercel.json` — `"/api/server/(.*)" → "/api/server"` — is what lets Vercel hand **all subpaths** (including Socket.IO's trailing-slash URLs) to that one Function while preserving the original URL path. The clients **auto-detect** this base: they probe `/api/health`, fall back to `/api/server/api/health`, then connect with `path: '/api/server/socket.io'` and `transports: ['websocket']` (required on Vercel — polling handshakes can hit different instances).
- Set `PUBLIC_URL=https://your-domain` if you want the TV QR to use a fixed public URL (otherwise the TV uses `location.origin`, which is already correct on Vercel).
- Deploy: push this repo to GitHub and import it in Vercel (Framework preset: **Other**, no build command, output directory `public`), or run `npx vercel deploy` while logged in. `vercel deploy --temporary` also produces a claimable deployment without login.

### ⚠️ Vercel + in-memory caveats (read before a real game night)

Vercel WebSocket Functions are powerful but have two platform behaviours that matter for an in-memory multiplayer game:

1. **Connections are pinned to one function instance, and instances do not share memory.** Clients in the same room can land on different instances (cold starts, scale-out, or reconnects), and a room that lives in one instance's memory won't exist on another. For a single small pilot room traffic usually stays on one warm instance — but it is **not guaranteed**.
2. **WebSocket connections close at the function max duration** (300 s on Hobby / default; up to 800 s on Pro if configured). Socket.IO on the phones/TV reconnects automatically and reloads state from the server — but if the reconnect lands on a different instance, that instance has no in-memory room, so players see "session expired" and the room is lost.

For a **pilot / party night where reliability matters**, the smooth option is to run the same code as a normal Node process (`npm start`) on a long-running host (Render, Railway, Fly.io, a VPS, or a laptop on the LAN with a tunnel for HTTPS/PWA install), or plug in a shared store + Socket.IO Redis adapter as described above. Locally everything runs in one process with zero caveats. On Vercel, keep one room at a time, use the same deployment, and expect reconnects at the max-duration boundary.

---

## Tests & QA

```bash
npm test        # 28 node:test cases — engine rules, scoring, redaction, Socket.IO flows, 8/10/12 players
npm run qa      # full browser QA: launches Chrome (macOS path), drives a TV + 10 phones through a whole game
npm run icons   # regenerate PWA icons
```

`npm test` covers: role tables for 8–12; secret antibody assignment; virus spread, wrap-around, dead-skip, wave convergence, death timing; antidote timing; antibody recovery/passing; cure success/failure/win; antibody-holder death; both win conditions; officer & fanatic scoring; sealed guesses (validation, privacy, scoring, dead guessers); Secret Keeper bonus + ties; timer pause/resume/expiry; views redaction (no secrets in TV/public/other players' payloads); dealing-phase hiding; cookie auth, joins/limits, kick/leave, rematch, and a timer auto-advance over real sockets. The QA script exercises the real UI (draw, actions, sheets, toasts, eliminations, host controls, reveals, result, rematch) and saves screenshots to `qa/`.

---

## Environment variables

| Variable | Purpose |
|---|---|
| `PORT` | Local HTTP port (default `3000`). |
| `PUBLIC_URL` | Public base URL (e.g. `https://games.example.com`) used for the TV's join QR/URL and links. |
| `VERCEL` etc. | Automatic on Vercel; no config needed. |

---

## Troubleshooting

- **QR points to `localhost`** — open `/tv` via your LAN IP or set `PUBLIC_URL`; the server prints LAN URLs on startup and falls back to the LAN IP when the TV is opened on `localhost`.
- **Phone can't reach the room** — phones and laptop must be on the same Wi-Fi; check the laptop firewall allows Node on the port; corporate/guest Wi-Fi with client isolation blocks phone↔laptop traffic (use a hotspot or a deployed host).
- **No sound on the TV** — browsers require a gesture: click anywhere on the page once (the pill disappears). Check the tab isn't muted and system output is routed to the TV.
- **Phone refreshed / switched browsers** — refreshing is safe. Clearing cookies or switching browsers creates a new seat; if the game has started you can only rejoin after the host returns to the lobby (rematch).
- **Stale PWA files after an update** — bump `CACHE` in `public/sw.js` and reload twice.
- **Session expired on Vercel** — the room lived on a different/evicted function instance (see the Vercel caveats above); reload or rejoin. Use a long-running host or a shared store for multi-instance reliability.

---

## Credits

Inspired by **The Devil's Plan** (Netflix, Season 1, Episode 1 — "The Virus Game"), created by Jeong Jong-yeon. This is an unofficial fan-made party adaptation for phones + a TV; all copy and code here are original. Built with Node.js, Express, Socket.IO, and zero-dependency browser modules.
