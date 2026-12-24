# Surfaces

Phone `/play`, TV `/tv`, the two games, and the out-of-scope legacy surfaces
(landing `/`, host `/host`, admin `/admin`). Each section lists files, the layout
shell, density caps and acceptance checks. **Density rule first:** one dominant thing
per screen — phone hero + ≤2–3 supporting chips/rows; TV one focal area + ≤1–2 rails.

## 0. Landing, host and admin (separate `:root`, same Midnight Studio look)

- **Landing `/`** — `public/index.html`, `public/css/landing.css`, `public/js/landing.js`.
  Own `:root` (`--gold` = indigo `#9a8cff`, `--gold-2` = `#b7adff`, `--panel` slate,
  `--serif` = SF display stack, weight 800). Hero (one TV / everyone's phone), game
  shelf (`#game-shelf`, `.shelf-card h3` — hydrated from `/api/games`; old engine
  accents mapped to the Midnight palette in `landing.js`), how it works, roles,
  features, FAQ. Muted orbs (indigo/blue) — no gold, no crimson glow.
- **Host `/host`** — `public/host.html`, `public/css/dash.css`, `public/js/host.js`.
  Decluttered: left column = Invite players (QR + code), live game panel (setup when
  waiting), session history; right column = Members, Tonight's standings. When the
  admin shares the action log, the topbar shows `Action log <count>`
  (`[data-open-host-log]`) → `.log-modal.host-log-modal` (reuses admin log classes),
  close `[data-close-host-log]` / backdrop / Esc; auto-closes when sharing is turned
  off. Hooks owned by engine/host work: `#begin-btn`, `#end-round-btn`,
  `#start-round-btn`, `#finish-game-btn`, `#end-session-btn`, `#close-session-btn`,
  `#game-select`, `[data-opt]`.
- **Admin `/admin`** — `public/admin.html`, `public/css/dash.css`, `public/js/admin.js`.
  Numbers-first: `.stat-row` KPI tiles always on top, then `.admin-tabs` (Sessions ·
  Test bench · Keys · Users & points · Settings · Games; `[data-admin-tab]`,
  panels `[data-admin-panel]` hidden when inactive, hash deep links `#test-bench`
  etc.). Default Sessions tab = compact `.session-row[data-open-session]` rows
  (name, code, status, players, games, current game). Clicking opens the
  `.session-detail` drawer (stats, host, current game + round, last game, created;
  actions `[data-open-log]`, `[data-toggle-hostlog]`, `[data-close-session]`,
  `[data-delete-session]`; close `[data-close-detail]` / backdrop / Esc, focus
  returns to the row). Test bench keeps every hook (`#test-form`, `#test-game`,
  `#test-bots`, `#test-speed`, `.test-room-row`, `[data-test-start|next|host]`,
  `.pill.blue`, `.test-bot-log`, `[data-open-log]` on each row) and stays one click
  away. Keys (`#keys-form`, `.key-row .key-id`), Users (`section.card` "Global users
  & points", `.data-row`, `.dr-pts-input`, `[data-set-points]`), Settings
  (`#settings-form`, `#default-points`), Games live in their tabs. Action-log modal:
  `.log-modal` (`.al-row`, `.al-role`, `.log-toolbar`, `[data-toggle-hostlog]`,
  `[data-close-log]`, "Admin only" / "Share this log with host" /
  "Host can see this log").

## 1. Phone shell `/play` — `public/play.html`, `css/app.css`, `js/phone.js`

- Loads `css/kit.css` → `css/app.css`; game modules dynamically add
  `games/<id>/player.css` + `player.js`.
- **Landing (join)** — one task, calm: brand dot + "Join the room", dark `join-card`
  with code (`#code-input`, uppercase, display 800) + name (`#name-input`) + primary
  Join (`#join-btn`) + inline `#join-error` (`role="alert"`, also shows the closing
  reason from `leaveToLanding`). No marquee, hero, hints or footer. Hook class
  `.landing` is kept.
- **Waiting room** `.waiting-room` (`data-you`, `data-points`, `data-players`,
  `data-game`) — personal status only: topbar (brand dot + sound toggle + `CODE xxxx`
  chip), `.waiting-hero` ("Waiting for the host" pill, "You're in, NAME", one line
  "Next up: <game>…"), `.waiting-actions` (primary `#rules-btn` "How to play";
  `#characters-btn` "Roles & characters" revealed only when the upcoming game
  exports `showCharacters`), subtle `#leave-btn`. No roster, points, standings or
  marketing — those live on the TV. The 6s/state refresh re-renders freely.
- **Briefing** `.briefing-screen[data-briefing-game][data-room]` (room.phase
  `briefing`, members only): topbar, "Pre-game briefing" pill, `.briefing-title`
  game title, `.briefing-sub` "Read the rules — the host will open the draw when
  everyone is ready.", optional `#briefing-characters-btn` (games with
  `showCharacters`), and one scroll region `.briefing-scroll` (`tabindex=0`,
  role=region) rendering `mod.briefingHTML({ playersCount })` as `.briefing-doc`
  (rules-doc/rule-sec or ro-rule-sec at 15px; fallback message + "Open full rules"
  when a game has no briefingHTML). `height: 100dvh` shell, scroll stays inside.
- **Spectator** `.waiting-room.spectator-screen` — "You're in line for the next
  game", one line of context, Leave.
- **Session final** `.waiting-room.final-screen` — personal result only: "Game night
  over" eyebrow, "You finished #N" (`.final-place` indigo), points tonight + all-time,
  one pointer line "Final ranking and full standings are on the TV." (QA matches
  `/final ranking|on the TV/i`). No winner banner or ranking list (TV owns them).
- Density: 1 hero + 0–2 actions. Palette tokens so game CSS can reuse (`--spot`,
  `--mint`, `--flame`, `--sky`).
- Rules & characters overlays (shared chrome `.rules-overlay` / `.rules-panel` /
  `.rules-head` / `.rules-scroll`, bottom sheet max 92dvh, `.rule-sec` accordions).
  Virus adds `showCharacters` → `#characters-overlay` `.chars-list` of
  `<details class="char-card">`.
- Acceptance: 320px no horizontal scroll (brand wordmark hides ≤360px); inputs ≥16px;
  buttons ≥48px, subtabs ≥44px; names truncate; long session names wrap.

## 2. TV shell `/tv` — `public/tv.html`, `css/tv.css`, `js/tv.js`

- Loads `css/kit.css` → `css/tv.css`; game modules add `games/<id>/tv.css` + `tv.js`.
- **Landing**: bug pill, big "GAME NIGHT / IS LIVE" (indigo em, no marquee/bulbs —
  `.tl-marquee`/`.tl-bulbs` are hidden no-ops), light `.tv-code-card` (label, code
  input, indigo primary), 3 slim dark tips. Hooks: `#tv-code-form`,
  `#tv-code-input`, `#tv-code-error`. `#tv.on-landing > .tv-corner` sits at top 1rem.
- **Waiting room** `.tw-root`: header (brand block + session name + big player
  count), 2-col grid — light join panel (`.ltv-code`, QR, URL, 3 steps, dark
  `.ltv-player` chips, `.ltv-status`) + rules `.slide-card` carousel (auto-advances;
  ←/→ keys); footer: "TONIGHT’S STANDINGS" label + top-5 chips + last game. Exactly
  2 content blocks.
- **Pre-game briefing** `.tv-briefing` (phase `briefing`, real sessions only):
  eyebrow "PRE-GAME BRIEFING", `.tv-briefing-title` "HOW TO PLAY — <GAME>", guide
  counter `.tbr-counter`, focal `.tv-briefing-slide` reusing `.slide-card` +
  slide blocks at briefing sizes (title ~2.9rem, body ≥1.05–1.12rem rem-scaled),
  prev/next `.tbr-nav` (`[data-briefing-prev|next]`), note "Read the guide — the
  host will start the game when everyone is ready." Slides from
  `mod.briefingSlides?.() || mod.waitingSlides?.()`; ←/→/Space step, auto-advance
  12s (skipped under reduced motion). No game module mounted until phase `dealing`.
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
    = round number text, spot timer block that turns flame + pulses when urgent),
    `.dash-now` ribbon (NOW ON STAGE = latest event / paused / waiting for host /
    round running), focal **THE CIRCLE** (`.circle-stage`: players on a true ring
    around the `.circle-core` round hub; alive = light medallion with the cameo
    `HUMAN_ICON` + indigo ring; dead = very faint `opacity .46` medallion with the
    ornate role emblem in a muted role tint, `✕` pin, faint number/name/role pill;
    upper-arc labels flip above the medallion; 10–12 players use `.crowded` sizes),
    right rail: 3 stat tiles (ALIVE / INFECTED / CURE) + **PUBLIC LOG**
    (`.dash-publog`: `Full log [L]` button, `.publog-list` of `.pl-group` by round,
    latest first, `.pl-entry` with `.pl-tag` Research/Death/Result). Footer: whisper
    line + key hints (`L public log`). No legends/tickers/walls.
  - Public log overlay `.tv-publog-overlay.show` (`#tv-publog`): 2-col full log
    `.publog-full-grid`, `[data-close-publog]` `.publog-close`, Esc / L / backdrop
    close, focusable `.publog-full-body`.
  - Reveals (`.tv-reveal`): `round_started` → spot "ROUND N" (+ round 1 "READ YOUR
    CARD" mint card); `round_ended` → sky "ROUND N OVER" → cure card (mint PROGRESS
    / CURE COMPLETE, plain NO PROGRESS, with pips) → each virus death as a **flame
    shake Big Reveal** ("DEAD BY THE VIRUS", number, name, role sticker, team) →
    plain "NO ONE FELL" if none → flame "N INFECTED" → spot "WAITING FOR HOST" when
    `nextRound`; `death` (bullet/officer) → flame shake card; `game_over` → result.
  - Result `.tv-reveal.show.result` → `.tv-result`: giant "CITIZENS WIN" (mint) /
    "TERRORISTS WIN" (flame) with confetti; under the hero the `.tvr-why` card
    (kicker "HOW THE WIN HAPPENED", `h2.tvr-why-headline`, 2-col `.tvr-why-row`
    evidence grid, up to 4 rows, tone bar + text label); then the 2-col role+points
    grid and one notes line (guesses / Secret Keeper / host instruction). Must fit
    1366×768 with 12 players. `playWin`, `playElimination`, `playStageSlam`,
    `playCheckpoint`.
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
  - Log tab: `.log-subtabs` (Private log / Public log, `[data-log-tab]`, 44px) for
    living players; private notices `.log-item` with `<time class="log-time">`; the
    public view reuses `.publog-card` + `.pl-*`. Eliminated spectators get a 3rd
    bottom-nav tab **Public log** (Table · Public log · My card) showing the same
    log as the TV. My card tab: full role card, abilities, tips, secrecy, folds for
    general tips / full rules (reference book).
  - Sheets: target / rolepick / confirm (`.sheet`, `.target-row`, `#confirm-btn`)
    with short subtitles. Notice modals `.result-modal` (+ `.neg`/`.pos`/
    `.reveal-role`) use Big Reveal inside + `[data-close-modal]` button.
  - Alerts on every phone (from new `view.events`): round start, cure result
    (PROGRESS / NO PROGRESS / CURE COMPLETE), elimination cards (flame, shake;
    personal overlay `.elim-overlay` for the eliminated player), "NO ONE FELL",
    "N INFECTED". `.v-alert-layer[data-dismiss-alert]`, auto-dismiss, tap to
    dismiss, sound + haptic, queue paused while a sheet is open.
  - Result `.result-screen`: stage bar "STAGE 3 OF 3 VERDICT", `.res-banner` winner,
    `.res-why` card ("WHY THIS RESULT", `h2.res-why-headline`, summary, 2 primary
    `.res-why-row`s, `<details class="res-why-more">` "More detail (N)" 44px summary
    row with chevron for the rest), `.res-you` verdict ("Victory!"…), FINAL REVEAL
    list, sealed guesses, Secret Keeper bonus, footnote. At ≤360px the stage bar
    shrinks pill/stage name/clock (stage name ellipsizes) so it never clips.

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

## 5. Rules Race — `public/games/rules-race/`

Phones draft a secret personal rule (letter count = turn order), then race tokens
along a serpentine tile track from GO to FINISH; landing on an office by die roll
grants a benefit or replaces the public group rule.

- **TV** (`tv.js`, `tv.css`): default `{ mount, update, unmount, waitingSlides,
  briefingSlides }`; `briefingSlides()` = 7 slides from `tvSlides()` (`content.js`,
  shared `.tv-briefing` + `.rr-slide-*`).
  - Deal `.rr-deal-tv` → `.rr-deal-grid` (`--rr-deal-cols`: 4 for 8 players, 5 for
    10, 6 for 12 — balanced rows, never an orphan card).
  - Game `.rr-tv-stage.is-game`: `.rr-tv-top` (brand + TURN / clock / FINISHED
    chips), `.rr-now-ribbon#rr-now-ribbon` ("NOW ON STAGE …"), `.rr-tv-grid` =
    focal `.rr-board-wrap` + rail (`.rr-group-card#rr-group-card` `.has-rule` /
    `.is-empty`, `.rr-finish-card`, `.rr-ticker-card` latest-first 5 lines) and the
    `.rr-dice-panel#rr-dice-panel` (`.is-rolling` panel lift + `.rr-die-face`
    `.is-prison`/`.is-escape`/`.is-rolling`; PRISON/ESCAPE words use text + icon).
  - Board: `.rr-prison#rr-prison` (`.has-prisoners`, bars icon, "N inside", tokens
    overlay the cell) + `.rr-track#rr-track` of `.rr-tile[data-tile][data-kind=
    start|office|finish|plain]` (`.is-office` briefcase icon + OFFICE, `.is-finish`
    flat mint + flag + FINISH, `.is-current-tile` indigo ring) + `.rr-token-layer
    #rr-token-layer` of `.rr-token[data-player-id]` (`.is-current` ring + caret +
    indigo name, `.in-prison` dashed ring, `.is-dense` tight grid for ≥5 on a tile
    or ≥3 in prison — names hidden except the current player, `.is-finished`).
    Token spacing is computed in `rem` so 1366 and 1920 never overlap.
  - Reveals `.rr-tv-reveal`: group rule changed ("THE RULES HAVE CHANGED", spot) /
    finisher ("NAME FINISHES", mint). Result `.rr-tv-result` → `.rr-tv-res-list
    .rr-res-row` (rank, cameo, rule + letters, points) + FINAL GROUP RULE + note.
- **Phone** (`player.js`, `player.css`): default `{ mount, update, unmount,
  closeOverlays, showRules }` + named `briefingHTML()`; `stageSteps(['Draw',
  'Draft','Race','Verdict'])`; header `.rr-head` (`.rr-round` pill, `.rr-step`
  name, 44px `?` `[data-rr-rules]` + sound, `.rr-clock`; at ≤360px pill/step/clock
  tighten so nothing clips).
  - Prep `.rr-hero.rr-prep`: 4 `.rr-rule-card[data-pick-rule]` (`role=radio`,
    `.is-selected`), `#rr-confirm-rule` inside `.rr-confirm-dock` (sticky bottom
    dock with fade so scrolling cards slide under it; `.rr-step-prep` lifts the
    shell Reconnect button clear of the dock).
  - Race `.rr-playing .rr-body` scrolls; sticky `.rr-my-rule` (secret rule: lock
    pill "ONLY YOU SEE THIS", `.rr-armed-badge` until fired, `.rr-fired-badge
    FIRED ×N` + `.has-fired` only after firing) sits above `.rr-group-strip`
    (`.has-rule` lime tint), one hero (`.rr-hero.rr-turn` `#rr-roll-btn` 64px +
    `#rr-escape-btn`; `.rr-hero.rr-office` `[data-office]` / `[data-office-group]`;
    `.rr-hero.rr-waiting`; `.rr-hero.rr-finished`), `.rr-you-strip` 3 chips.
  - Alerts `.rr-alert-overlay[data-dismiss-alert]`: own rule fired = `.is-dramatic`
    full overlay (takes focus, Enter/Space/Escape or tap dismisses, restores focus);
    other players' news / group rule / finishes = `.is-calm` non-blocking (`role=
    status`, `pointer-events: none`) flash bar anchored just under the pinned
    secret-rule card, auto-dismiss 1.6s (group 2.6s).
  - Ended `.rr-ending` `.rr-result-banner` (mint when you win) + `.rr-result-you` +
    FINAL RANKING `.rr-res-row` (all rules revealed) + GROUP RULE. Rules overlay
    `.rr-rules-overlay` (`.rr-rules-doc`, 44px close, Esc + Tab trap + focus return).
- Icons are inline SVG from `ICONS` in `content.js` (lock, ticket, die, again,
  briefcase, bars, flag) + `RACER_ICON` — no emoji.

## 6. Hidden Word — `public/games/hidden-word/`

Same contract: `stageSteps(['Draw','Pick','Clue','Guess','Result'])`, phone stage
bar (`TURN n/total` + short step chip Pick/Clues/Guess/Reveal — chip hides ≤360px),
one hero per step, clue list chips `88.4% · word · Close · S1`, compact stage-cue
pill (`.hw-flash`), folds for earlier clues, standings sheet (Escape closes).
TV: focal gauge + clue ladder (centered when few clues) + standings rail, Big Reveal
on every scored clue / word reveal, final result centred on `.hw-tv-result-wrap`.
Tone bands: flame ≥90 / spot (indigo) ≥70 / mint ≥45 / sky ≥20 / paper below.

## 7. New games

Follow the remove-one layout contract: prefix all classes, use `kit.css` tokens +
`bigReveal`/`stageSteps`/`confetti`, phone stage bar with `stageSteps`, TV header +
NOW ON STAGE ribbon + 1 focal panel + ≤1 rail, `.tv-reveal`/`#tv-reveal` overlay
with click-to-skip, `.tv-rules-overlay`, `waitingSlides()`, expose
`lockedNames/waitingNames` (or equivalent) for "who is still to act". Optional
`showCharacters({ roleTable, playersCount })` adds a "Roles & characters" button on
the waiting screen. Register client files in `sw.js` CORE cache (server-only
engine/words are not cached).

## Acceptance matrix (all games)

- Phone 390×844 and 320×568: one hero + ≤3 supporting items; no horizontal scroll;
  controls reachable above the fixed bottom nav; status line under top bar when
  waiting/paused; long names ellipsize.
- TV 1920×1080 and 1366×768: one focal area + one rail; no scroll on deal,
  dashboard, final; header right padding keeps clear of `.tv-corner`; legible from
  a couch (display ≥1.3rem for stage/major text, body ≥0.72rem).
- Every stage announces itself (text + colour + sound) and shows the timer state.
