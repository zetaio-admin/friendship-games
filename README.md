# Friendship Games 🎭☣️

A **session-based, multi-game party platform** (TV + phones). The first game is **The Virus Game**; every game is a drop-in module that runs on the same server, the same Vercel deployment, and the same persistent player profiles. Inspired by the Devil's Plan games.

- 🏠 **Landing page** (`/`) — mobile-responsive, platform-first marketing homepage: hero, how-it-works, a **live game shelf** (hydrated from `/api/games`, so any game registered in `src/games.js` gets a card automatically), The Virus Game spotlight, roles, features, FAQ and CTAs into `/play`, `/host` and `/tv`. Self-contained (no external fonts/scripts). Old join links like `/?session=CODE` automatically redirect to `/play?session=CODE`.
- 🎙️ **Host dashboard** (`/host`) — a session host (authorised by a one-time **creation UUID**) creates a session, configures starting points, shares the join code / QR / TV link, manages members, picks a game, starts it when satisfied, and controls the live clock (pause / resume / end round) until results are settled.
- 🛡️ **Admin console** (`/admin`, protected by `ADMIN_KEY`) — platform-wide controls across games: generate / revoke session creation keys, default starting points, all sessions (close/delete), all global users & points (set points, delete), registered games.
- 📱 **Players** (`/play`) — join a session on their phone with the code/QR. Each phone keeps a **global player profile** (opaque HttpOnly cookie) so **points accumulate across games and sessions** on the same phone. A brand-new player starts with the session's configured **starting points**. Between games they see the waiting room, session members, upcoming game, and the global leaderboard.
- 📺 **TV screen** (`/tv`) — enter the session code; shows the join QR, member list, global leaderboard and a rules carousel while waiting, then hands the screen to the active game's TV module (lobby-free: draw, live dashboard, cinematic reveals, sounds, final reveal).
- 🎮 **Pluggable games** — each game is one self-contained folder `public/games/<id>/` (engine + phone UI + TV UI + CSS + copy). Register one import in `src/games.js`; it appears in the host dashboard picker and works in every session.
- 🗃️ **In-memory live games + backend database** — live game rooms are fast process memory, written through to a KV database after every mutation (and rehydrated from it on demand). Users, sessions, keys, settings, history and room snapshots live in the database. Zero-config in-memory by default; **one env var pair enables Upstash Redis** (free tier) — see “Database / free backend service” below.
- 🔊 Procedural Web Audio on the TV (no files), 📱 installable PWA that also works as a plain web page, 🔒 no player URLs, server-side redaction, 💬 no in-app chat (players scheme face-to-face).

> Fan-made project, not affiliated with Netflix or the show.

---

## Quick start (local game night)

```bash
npm install
npm start            # → http://localhost:3000  (landing page)
```

1. **Admin** — open **http://localhost:3000/admin** and log in with the admin key (local dev default: `dev-admin`; set `ADMIN_KEY` in production). Generate a **session creation key** (UUID) and copy it.
2. **Host** — open **http://localhost:3000/host** (on your phone or laptop), paste the creation key, enter your name, a session name, and the **starting points** for new players (blank = platform default). You get a **session code**, a **QR code** for phones, and a **TV link**.
3. **TV** — on the laptop connected/mirrored to the TV open **http://localhost:3000/tv** and enter the session code (or open the TV link from the dashboard, which pre-fills it). Click once anywhere to allow sound; `F` toggles fullscreen.
4. **Players** — 8–12 players scan the QR / open the URL on their phones (**`/play?session=CODE`**), enter a name, and wait in the session waiting room. New players' global balance starts at the configured starting points. The marketing homepage lives at **`/`**; players who open `/` can tap **Join a session** to get to `/play`.
5. **Start a game** — the host dashboard shows the live member count vs. the game's limits. Pick the game and options (e.g. round length), then **Start**. Phones show **The Draw**; the host taps **Begin Round 1** once all cards are drawn. During play the host can pause/resume the clock or end the round early. When the game ends, points are immediately added to each player's global profile; the host taps **Return everyone to the waiting room** for the next game.

Requirements: Node 20+. No database, no accounts, no external services needed for local play.

**PWA:** over HTTPS (Vercel/deployed) or localhost, phones can “Add to Home Screen”. On plain LAN HTTP it still works in the browser — installing just isn't offered. Refreshing is always safe (seated via cookie).

---

## How The Virus Game works

Full beginner-friendly instructions, role cards, tips, a secrecy guide, and the points table are in the app (TV rules carousel / `R` overlay, and the phone's **My card** tab). Short version:

### Roles (8–12 players)

| Players | Terrorists | Ordinary Citizens (1 secretly has antibodies) | Researchers | Journalist | Officer | Fanatic |
|--------:|-----------:|---------------------------------------------:|------------:|-----------:|--------:|--------:|
| 8  | 2 | 2 | 2 | 1 | 1 | — |
| 9  | 2 | 2 | 2 | 1 | 1 | 1 |
| 10 | 2 | 3 | 2 | 1 | 1 | 1 |
| 11 | 2 | 4 | 2 | 1 | 1 | 1 |
| 12 | 2 | 5 | 2 | 1 | 1 | 1 |

Every player has a **public number** (1–N). The antibody holder is chosen secretly among ordinary citizens — nobody knows who, not even them, until the end.

### Teams & winning

- **Citizens** win when **both Terrorists are dead** OR the **cure is developed**.
- **Terrorists** win when **at least one Terrorist is alive** AND **every player except the antibody holder is dead**.
- **Officer** and **Fanatic** are neutrals chasing points; they don't win/lose with a team.
- If the **antibody holder dies before the cure is complete, the cure becomes impossible** — Citizens can only win by killing both Terrorists.

### Actions (phone, during any round)

- **Terrorists** (know each other): one **shared Virus** (once per game, seeds patient zero) · each has one **Bullet** and one **Antidote**.
- **Researchers** (know each other): **Develop Cure** — one mission per round, shared. Success only on the living antibody holder. Result announced at the start of the next round; two successes complete the cure and win at the next round start.
- **Journalist**: **Investigate** once per round — privately learn a character (never antibody status).
- **Officer**: **Shoot** once per round, every round.
- **Everyone**: **Test Yourself** once per game; **Seal a Role Guess** once per game.
- **Fanatic**: no abilities (8-player games have none).

### Virus & circle

- Spreads along the **circle of numbers** (1 and N are neighbours): from the round **after** seeding, one new number each direction per round; **dead players are skipped**.
- Infected in round R → **dies at the start of round R + 2** unless cured. **Antidote** in the infection round stops that direction forever.
- The **antibody holder** recovers every round and never dies from the virus (a bullet still kills them) but passes it on.
- At the start of every round from round 2 the TV announces: **cure progress**, **virus deaths**, **infected count** (a count, never names). Deaths always reveal name + number + character — never antibody status.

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

Sealed guesses are the built-in incentive not to reveal identities, and they only resolve at the end so they don't act as a second investigation. Points can go negative. Global totals = starting points + all game deltas (across games and sessions on that phone's profile).

**Edge decisions:** abilities via phone buttons; rounds default 30 min (host picks 5–30); dead Terrorist's personal bullet/antidote are lost while the shared Virus stays with the survivor; dead Researchers' surviving partner keeps going; antidote on a healthy player is consumed silently; guesses can't target yourself/your partner/dead players and ignore antibodies ("Ordinary Citizen" is correct for the holder).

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
  - **player**: server validates `dp_user` → `player:state` (`mode: waiting | spectator | game`). Events: `game:draw`, `game:action`, `session:leave`. Session closed/kicked → `session:closed` / `session:kicked` + `player:no_session`.
  - **host**: validates `dp_host` → `host:state` (session, members, game summary, leaderboard, games). Events: `host:action` (`setGameSetup`, `setStartingPoints`, `removeMember`, `startGame`, `revealAll`, `beginRound1`, `pause`, `resume`, `endRound`, `finishGame`, `closeSession`). `host:closed` when the session ends.
  - **tv**: public display; `tv:attach { code }` → `tv:state` (`phase: 'waiting'` with join info/slides, or `dealing | playing | ended` with the game's public view). `tv:session_closed` on close.
- REST under `/api` (or `/api/server/api` on Vercel): `health`, `games`, `qr`, `join`, `host/create`, `admin/login|logout|session|overview|action`.
- **Persistence**: every mutation writes the room snapshot and/or the session/users to the store before acknowledging/broadcasting. A second instance or a restarted process rehydrates live rooms from `dp:room:<code>` on demand and reschedules timers.

### Store keys (`src/core/data.js`)

| Key | Value |
|---|---|
| `dp:settings` | `{ defaultStartingPoints, updatedAt }` |
| `dp:createkey:<uuid>` | `{ id, label, createdAt, usedAt, usedBySessionId, revokedAt }` |
| `dp:user:<uuid>` / `dp:usertoken:<token>` | global user (`points`, `gamesPlayed`, `wins`, `sessionId`, …) / token→id |
| `dp:session:<uuid>` | session (code, hostName, startingPoints, members, gameCode, gameOptions, history, status) |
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

> Live game rooms stay in process memory for realtime speed and are synced to the database after each mutation. On Vercel, WebSocket connections are pinned to one Function instance and drop at the function max duration (Socket.IO clients reconnect and reload state; with a shared Upstash store, REST/joins/history/points always work across instances). For multi-instance **live** fan-out add `@socket.io/redis-adapter` with pub/sub; for the most reliable big-game-night experience run the same code as a long-running Node process (`npm start`).

---

## Adding another game (same repo, same server, same Vercel deploy)

Each game is **one folder** `public/games/<game-id>/`:

1. **`engine.js`** — pure rules module, default export:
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
     isEnded(state) { return state.ended; },            // set state.ended + state.result
     publicView(state, ctx) { /* TV-safe data: NO secrets; ctx.phase/drawnCount/totalPlayers/now */ },
     playerView(state, playerId, ctx) { /* that player's private data; ctx.drawn etc. */ },
   };
   ```
   `state.result` must be `{ points: { [playerId]: delta }, ... }` — the platform adds `points[playerId]` to each global user, increments `gamesPlayed` / `wins`, and stores a history entry. Player ids in the game are global **user ids**.
2. **`player.js`** — default export `{ mount(root, ctx), update(payload, skewMs), unmount(), showRules?(opts) }`. `ctx = { send(action), draw(), leave(), toast(msg, kind), haptic(pattern) }`. The platform handles landing, waiting room, spectator mode, and result/lobby transitions; your module renders `dealing | playing | ended` from `payload.room` and `payload.view`. `showRules` is used by the waiting-room “Rules” button.
3. **`tv.js`** — default export `{ mount(root, ctx), update(payload), unmount() }` with `ctx = { sound, apiBase, closeRoom }`. It receives `{ room, view, serverNow }` for `dealing | playing | ended` and owns the full TV screen during a game. Optional named export `waitingSlides({ memberCount }) → [{ kicker, title, html }]` feeds the waiting-room rules carousel. Reuse `public/js/tv-sound.js` (`playDraw`, `playRoundStart`, `playDeath`, `playWin`, `scene('lobby'|'deal'|'game'|'result')`, …).
4. **`player.css`** / **`tv.css`** — optional styles; the shells inject them automatically when the game is opened.
5. Register in `src/games.js`:
   ```js
   import rulesRace from '../public/games/rules-race/engine.js';
   export const games = { [virus.meta.id]: virus, [rulesRace.meta.id]: rulesRace };
   ```
   The host dashboard picker, `/api/games`, session start (member count validation against `meta.minPlayers/maxPlayers`, options from `optionDefs`), timers, host controls, point settlement, history, TV, phones and Vercel deployment all work automatically.
6. Add `test/<game>.test.js`; see `test/platform-socket.test.js` for driving rooms over real sockets.

---

## Security & privacy

- **No player URLs** — identity is an opaque random token in an HttpOnly cookie; secrets are redacted server-side per audience (TV/host dashboard receive only public-quality views; each phone gets only its own role/notices; guesses stay sealed until the final result).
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
│   ├── server.js             # createAppServer(): REST API, sessions, sockets, rooms, timers, settlement
│   ├── games.js              # game registry — import each game's engine.js here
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
│   └── games/virus/          # ONE FOLDER PER GAME
│       ├── engine.js, content.js, player.js, player.css, tv.js, tv.css
├── scripts/{gen-icons.mjs, qa-smoke.mjs}
└── test/                     # node --test: engine rules, store, platform socket integration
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
- **Caveats:** WebSocket connections close at the function max duration and are pinned to an instance; Socket.IO auto-reconnects and reloads state, and with Upstash persistent data is shared across instances (rooms rehydrate from snapshots). For multi-instance live push fan-out add `@socket.io/redis-adapter`, or host the same code on a long-running Node host for the most reliable big-night experience.

---

## Environment variables

| Variable | Purpose |
|---|---|
| `ADMIN_KEY` | Admin console key for `/admin`. Local default `dev-admin` (warns). |
| `UPSTASH_REDIS_REST_URL` / `UPSTASH_REDIS_REST_TOKEN` (or `KV_REST_API_URL` / `KV_REST_API_TOKEN`) | Enable Upstash Redis persistence. |
| `PUBLIC_URL` | Public base URL for QR/join links. |
| `PORT` | Local port (default `3000`). |

---

## Tests & QA

```bash
npm test        # 34 node:test cases: engine, store (Memory + fake Upstash), full platform sockets
npm run qa      # headless-Chrome E2E: admin → key → host session → TV → 8 phones → full game → points → admin
npm run icons   # regenerate PWA icons
```

- **Engine** (`test/virus-engine.test.js`): roles 8–12, antibody, spread/wrap/dead-skip/convergence/death timing, antidote timing, antibody recovery, cure, antibody-death, win conditions, officer/fanatic scoring, sealed guesses, Secret Keeper bonus, redaction, timer, action validation.
- **Store** (`test/store.test.js`): MemoryStore & UpstashStore KV/getMany/list isolation, Upstash REST command shapes, env selection, full Data-layer flows on both stores.
- **Platform** (`test/platform-socket.test.js`): admin login/keys/settings/users/sessions, key-gated host creation, member join/limits/removal/leave, TV attach, host actions, full Virus game over sockets with redaction checks, point settlement (with independent point math), history, finish→waiting, second game, admin force-delete, cross-session global users & points, hydration from a shared store by a second server instance, timer auto-advance, admin permission failures.
- **QA** (`scripts/qa-smoke.mjs`): real browser UI flow across admin, host, TV and 8 phone contexts; saves screenshots to `qa/`.

### Landing page design notes

The landing page (`public/index.html` + `public/css/landing.css` + `public/js/landing.js`) is plain HTML/CSS/JS with **zero external requests** (inline SVG icon sprite, system/Bodoni serif stack, no web fonts or images). It keeps the platform's dark cinematic palette (gold `#e8b85a`, crimson `#ff5a5f`, near-black `#07070b`), is built mobile-first with fluid type, and includes:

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
