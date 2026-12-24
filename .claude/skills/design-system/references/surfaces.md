# Surfaces

Phone `/play`, TV `/tv`, the two games, and the out-of-scope legacy surfaces
(landing `/`, host `/host`, admin `/admin`). Each section lists files, the layout
shell, density caps and acceptance checks. **Density rule first:** one dominant thing
per screen — phone hero + ≤2–3 supporting chips/rows; TV one focal area + ≤1–2 rails.

## 0. Legacy surfaces (not redesigned; keep working)

- **Landing `/`** — `public/index.html`, `public/css/landing.css`, `public/js/landing.js`.
  Own `:root` (`--serif` Bodoni, `--gold-2`, `--panel`, `--ease`); dark cinematic.
  Don't import its tokens into game surfaces or restyle it during game work.
- **Host `/host`** — `public/host.html`, `public/css/dash.css`, `public/js/host.js`.
  Uses `dash.css` tokens (`--gold`, `--txt`…). Hooks owned by engine/host work:
  `#begin-btn`, `#end-round-btn`, `#start-round-btn`, `#finish-game-btn`,
  `#end-session-btn`, `#close-session-btn`, `#game-select`, `[data-opt]`.
- **Admin `/admin`** — `public/admin.html`, `public/css/dash.css`, `public/js/admin.js`.
  Bench hooks `[data-test-*]`, `.test-bot-log` belong to admin work.

## 1. Phone shell `/play` — `public/play.html`, `css/app.css`, `js/phone.js`

- Loads `css/kit.css` → `css/app.css`; game modules dynamically add
  `games/<id>/player.css` + `player.js`.
- **Landing (join)**: flame marquee strip, bug pill, giant "GAME NIGHT" display,
  one cream `join-card` with code + name + primary button + one hint line, two-line
  footer. Hooks: `#join-form`, `#code-input` (uppercase 0.32em), `#name-input`,
  `#join-error`, `#join-btn`.
- **Waiting room** `.waiting-room`: topbar (brand + sound toggle + session chip),
  hero "YOU'RE IN, NAME!", spot **points card** (`.pc-value`), "Up next" card with
  upcoming game + status line, compact "Players in this session" list (`.wm-row`
  shows every member incl. bots — QA checks names in innerText), Rules + Leave
  actions. No duplicate standings card on phone (standings live in the TV / final).
- **Final** `.final-screen`: "GAME NIGHT OVER" eyebrow, confetti winner banner
  (`.final-banner`), "Your finish" points card, "Final ranking" list, footnote.
- **Spectator**: hero "A GAME IS ON", points card, players list, leave.
- Density: 3 blocks max (hero + points hero + one list). Palette tokens so game CSS
  can reuse (`--spot`, `--mint`, `--flame`, `--sky`).
- Acceptance: 320px no horizontal scroll; inputs ≥16px; buttons ≥48px; names
  truncate; long session names wrap.

## 2. TV shell `/tv` — `public/tv.html`, `css/tv.css`, `js/tv.js`

- Loads `css/kit.css` → `css/tv.css`; game modules add `games/<id>/tv.css` + `tv.js`.
- **Landing**: flame marquee, bulbs strip, bug pill, giant "GAME NIGHT / IS LIVE",
  one cream `.tv-code-card` (label, code input, primary button), 3 slim tips at the
  bottom. Hooks: `#tv-code-form`, `#tv-code-input`, `#tv-code-error`. Corner
  buttons drop below the marquee (`#tv.on-landing > .tv-corner`).
- **Waiting room** `.tw-root`: header (brand block + session name + big player
  count), 2-col grid — cream join panel (`.ltv-code`, QR, URL, 3 steps, `.ltv-player`
  chips, status) + rules `.slide-card` carousel (auto-advances; ←/→ keys); footer:
  "TONIGHT’S STANDINGS" label + top-5 chips + last game. Exactly 2 content blocks.
- **Final** `.tv-final`: "FINAL STANDINGS" display title, winner `.tvf-winner`, podium
  (2nd–1st–3rd blocks `.tv-pod`), compact full list `.tvf-rows` (`dense` when >8),
  confetti + `playCelebrate()`. Hooks: `.tv-final`, text "FINAL STANDINGS".
- Shared TV classes available to games: `.tv-corner` (+ `.tv-sound-hint`), `.tv-bg`,
  `.tv-reveal` / `.ro-tv-reveal` + `.rv-wrap` / `.rv-skip`, `.tv-rules-overlay` /
  `.ro-tv-rules` + `.rvt*`, `.slide-card` and slide content blocks (`.tv-lead`,
  `.tv-two-col`, `.tv-pill`, `.tv-role-grid`, `.tv-steps`, `.tv-points`, `.tv-win`,
  `.ro-slide-*`, `.rc-row`), `.deal-bug`/`.deal-stage-chip`/`.deal-step-chip`/
  `.deal-title`/`.deal-sub`, `.dash-sec-head`, `.tv-banner`, `.tv-ticker`.
- Acceptance: 1920×1080 and 1366×768; no scroll; headers reserve ~9.6rem on the
  right for corner buttons; all rem.

## 3. The Virus Game — `public/games/virus/`

- **TV** (`tv.js`, `tv.css`): stages DEAL → PLAY → VERDICT.
  - Deal `.deal-tv`: stage chip row, "DRAW YOUR FATE", player card grid
    (`.dt-card`, `.drawn`, `.just`), one progress line (`x / N`, "STILL TO DRAW:
    names").
  - Dashboard `.dash` (+ `.paused`, `.waiting`): top bar (brand, `ROUND` + `.dr-num`
    = round number text, spot timer block), `.dash-now` ribbon (NOW ON STAGE =
    latest event / paused / waiting for host / round running), focal **THE CIRCLE**
    roster (`.dash-roster`, 4-col medallion tiles; dead tiles two-line name + role
    icon/name in `--rc`), right rail: 3 stat tiles (ALIVE / INFECTED / CURE) + last
    3 announcements. Footer: whisper line + key hints. No legends/tickers/walls.
  - Reveals (`.tv-reveal`): `round_started` → spot "ROUND N" (+ round 1 "READ YOUR
    CARD" mint card); `round_ended` → sky "ROUND N OVER" → cure card (mint PROGRESS
    / CURE COMPLETE, plain NO PROGRESS, with pips) → each virus death as a **flame
    shake Big Reveal** ("DEAD BY THE VIRUS", number, name, role sticker, team) →
    plain "NO ONE FELL" if none → flame "N INFECTED" → spot "WAITING FOR HOST" when
    `nextRound`; `death` (bullet/officer) → flame shake card; `game_over` → result.
  - Result `.tv-reveal.show.result` → `.tv-result`: giant "CITIZENS WIN" (mint) /
    "TERRORISTS WIN" (flame) with confetti, 2-col role+points grid, one notes line
    (guesses / Secret Keeper / host instruction). `playWin`, `playElimination`,
    `playStageSlam`, `playCheckpoint`.
- **Phone** (`player.js`, `player.css`): stages = `stageSteps(['Draw','Play','Verdict'])`.
  - Stage bar `.v-head`: `.round-pill` "ROUND N", stage name, sound button, clock;
    stepper; banners `.v-banner.waiting/.paused`.
  - Deal `.deal-screen`: header + "DRAW YOUR FATE" + giant flame draw card
    (`#draw-btn`) or `.reveal-card` (number, role icon/team/name/tagline, partner)
    + one progress line.
  - Play tab (default): `.hero-card` (number medallion, team eyebrow, `.hero-role h2`
    role name, one status line, partner strip) + `.action-list` one-tap rows
    (`[data-open-action]` buttons with READY/USED chip and a one-line limit/status;
    descriptions and rules live in sheets / My card). Self-test row last.
  - Table tab: 3 stat chips + roster grid + `<details>` announcements.
  - Log tab: private notices (`.log-item`). My card tab: full role card, abilities,
    tips, secrecy, folds for general tips / full rules (reference book).
  - Sheets: target / rolepick / confirm (`.sheet`, `.target-row`, `#confirm-btn`)
    with short subtitles. Notice modals `.result-modal` (+ `.neg`/`.pos`/
    `.reveal-role`) use Big Reveal inside + `[data-close-modal]` button.
  - Alerts on every phone (from new `view.events`): round start, cure result
    (PROGRESS / NO PROGRESS / CURE COMPLETE), elimination cards (flame, shake;
    personal overlay `.elim-overlay` for the eliminated player), "NO ONE FELL",
    "N INFECTED". `.v-alert-layer[data-dismiss-alert]`, auto-dismiss, tap to
    dismiss, sound + haptic, queue paused while a sheet is open.
  - Result `.result-screen`: stage bar "STAGE 3 OF 3 VERDICT", `.res-banner` winner,
    `.res-you` verdict ("Victory!"…), FINAL REVEAL list, sealed guesses, Secret
    Keeper bonus, footnote.

## 4. Remove One — `public/games/remove-one/`

- **TV** (`tv.js`, `tv.css`): stages DRAW → PLAY 2 → KEEP 1 → RESULT.
  - Deal `.ro-tv-deal`: same stage chip row, card grid (`.ro-dt-card`, `.drawn`),
    progress line. Never prints "Secret tie-break number" or any draw value.
  - Dashboard `.ro-tv-dash` (+ `.paused`, `.waiting`): top bar (brand, ROUND x/y +
    step chip, timer), `.ro-tv-now` ribbon (step + locked count / waiting for host
    / round result), focal `.ro-stage-panel` (play: big `x / N LOCKED IN` + progress
    + chips IN/CHOOSING from `lockedNames`/`waitingNames`; keep: pairs grid + progress;
    result: winner line, kept chips with void/win, checkpoint strip, reset strip,
    waiting strip), rail: compact standings rows. Footer: one rule line + key hints.
  - Reveals (`.ro-tv-reveal`): round banner (spot), pairs revealed ("KEEP ONE CARD",
    sky, pairs grid), round resolved (spot/plain winner/void + kept chips), checkpoint
    ("SAFE!" mint with champion), waiting for host (spot). Click/Space skips.
  - Result `.ro-tv-reveal.show.result` → `.ro-tv-result`: spot hero winner `wins!`
    (authored case) + confetti, 2-col payout rows (score + delta incl. `+4`), footer.
- **Phone** (`player.js`, `player.css`): `stageSteps(['Draw','Play 2','Keep 1','Result'])`.
  - Stage bar `.ro-head`: `.ro-round` "ROUND n/total", `.ro-step`, sound, rules `?`,
    clock; stepper; banners `.ro-banner.waiting/.paused`. Score strip `.ro-strip`
    (YOUR SCORE, marks/checkpoints, STANDINGS button) is the only supporting row.
  - Play step: "Choose two cards to play face down" + 8-card hand `.ro-hand`
    (`[data-card]`, states available/selected/used/held) + one primary button
    `#ro-play-confirm`; locked panel `.ro-panel.locked` (2 mini cards, progress,
    "x of N locked in · choosing: names").
  - Keep step: two big cards `[data-keep]` + `#ro-keep-confirm`; the table pairs
    in an open `<details class="card ro-table">` (supporting, collapsible).
  - Result step `.ro-result-step`: authored-case `.ro-winner-line` ("Ana wins with
    1"), kept chips, checkpoint card, reset note, `.ro-next-line.waiting` when host
    hasn't started next round.
  - Non-blocking `.ro-flash` stage cue + sound/haptic on step change; no blocking
    alert layer. Standings sheet (button) holds breakdown + schedule.
  - Ended `.ro-ended`: "X wins" banner, your finish line, final standings list.
  - Rules overlay from waiting room + `?` button.

## 5. New games (e.g. hidden-word)

Follow the remove-one layout contract: prefix all classes, use `kit.css` tokens +
`bigReveal`/`stageSteps`/`confetti`, phone stage bar with `stageSteps`, TV header +
NOW ON STAGE ribbon + 1 focal panel + ≤1 rail, `.tv-reveal`/`#tv-reveal` overlay
with click-to-skip, `.tv-rules-overlay`, `waitingSlides()`, expose
`lockedNames/waitingNames` (or equivalent) for "who is still to act". Register
files in `sw.js` CORE cache.

## Acceptance matrix (all games)

- Phone 390×844 and 320×568: one hero + ≤3 supporting items; no horizontal scroll;
  controls reachable above the fixed bottom nav; status line under top bar when
  waiting/paused; long names ellipsize.
- TV 1920×1080 and 1366×768: one focal area + one rail; no scroll on deal,
  dashboard, final; header right padding keeps clear of `.tv-corner`; legible from
  a couch (display ≥1.3rem for stage/major text, body ≥0.72rem).
- Every stage announces itself (text + colour + sound) and shows the timer state.
