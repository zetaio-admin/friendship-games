# Components

Restyle existing components in place. Never add a second class for the same job. The
shared kit lives in `public/css/kit.css` + `public/js/shared/reveal.js` — game CSS
(`public/games/<id>/*.css`) adds only game-specific panels and uses a game prefix
(`.v-`, `.ro-`, …).

## Contract for every component

Every interactive component ships with: default, hover, active (press), `:focus-visible`,
disabled, loading/busy, error; containers also need empty and long-text handling.

- `:focus-visible` is global: `2.5px solid var(--spot)`, offset 3px (inputs use an
  accent border + 3px ring).
- Transitions ≤250ms, disabled under `prefers-reduced-motion`.
- Tap targets ≥44px on touch (46–54px preferred).
- Single-line text: `min-width: 0` + ellipsis; multi-line: `overflow-wrap: anywhere`.
- **Density rule**: a component must not pull secondary information (rules, logs,
  breakdowns) into the primary task area. Secondary = `<details>` fold, sheet, tab,
  or the big reveal.

## Big Reveal card — the shared announcement component

`bigReveal(opts)` from `/js/shared/reveal.js` returns `.big-reveal[data-tone]` HTML;
styles are in `kit.css`. Used for eliminations, cure results, round results,
checkpoints, infected count, winners, private role results, alerts.

```js
bigReveal({
  tone: 'flame' | 'spot' | 'mint' | 'sky' | 'lime' | 'paper' | 'plain',
  kicker: 'ELIMINATED', tag: 'ROUND 2',            // header row (kicker = tone dot + label)
  title: 'DEAD BY THE VIRUS',                      // huge display headline
  number: '#4', name: 'Zoe',                       // subject row (tone number chip + display name)
  role: { name, color, teamLabel, icon },          // paper role sticker (SVG icon + team + role name)
  extra: '<div class="br-pips">…</div>',           // trusted HTML block (pips, chips, grids, gauges)
  sub: 'One supporting sentence.', foot: 'Small footer line',
  fx: 'shake',                                     // danger shake
});
```

- Base size: set `--br-base` on the card. Phone overlays use `16px`; TV `.rv-wrap`
  uses `1.3rem` (rem-scaled).
- Tone drives border, top bar, kicker, title colour and top wash. `flame` gets a
  solid red top bar + soft red frame flash when inside a `.tv-reveal`; `plain` is
  quiet. No stripes, no rotated stickers, soft shadow only.
- Do **not** put `text-transform: uppercase` on role names (`br-role-txt b`) or any
  text QA reads case-sensitively.
- Containers: phone `.v-alert-layer` / `.elim-overlay` / `.result-modal`; TV
  `.tv-reveal[data-tone]` + `.rv-wrap`. One card at a time.

## Phone stage bar + stepper

- Sticky `.v-head` / `.ro-head` / `.hw-head`: 2 rows — (1) stage chip (round or
  `STAGE x OF y`, display font) + stage name + sound button `.snd-btn` + clock
  (mono, `timerAttrs()` driven, `.urgent` / `.ended` / `.paused` / `.waiting`);
  (2) `stageSteps(labels, currentIndex)` from `reveal.js` → `.steps` list (done
  mint check, now spot filled, next outline). 3 steps at 10.5px; 4–5 steps at 9.5–10px
  so they fit 320px.
- `.v-banner` / `.ro-banner` / `.hw-banner`: `waiting` (spot tint, "ROUND N IS
  READY") and `paused` (flame tint) strips under the bar.
- Stage cue: non-blocking flash banner (`.ro-flash`, `pointer-events: none`, auto
  clears in ~2s) for routine step changes; blocking alerts only for public events.
- Text contract: round pill contains the round number (`.round-pill` in Virus);
  keep author-visible case for headings QA asserts.

## Buttons

| Class | Surface | Notes |
|---|---|---|
| `.btn` | phone, TV | base: 1px border, no shadow, uppercase 800, min-height 48px phone / 2.9rem TV |
| `.btn.primary` | all | `--spot` indigo fill, `--on-gold` ink; hover `#a99dff` |
| `.btn.danger` | phone, TV | `--flame` fill, `--on-gold` ink; border transparent |
| `.btn.gold` | phone, TV | ink-3 with indigo outline/text (`--line-spot`) |
| `.btn.ghost` / `.btn.subtle` | phone, TV | transparent / muted |
| `.btn.big` | phone, TV | 56px phone; TV 3.2rem |
| `.snd-btn` | phone anywhere | 44px square, `data-sound-toggle` — phone.js's delegated handler toggles sound and syncs all buttons |
| `.icon-btn` / `.tv-corner button` | phone / TV | 44px square; TV 2.5rem |

One primary action per screen. Press state translates down 1–2px; no hard-offset shadow.

## Cards, chips, rows

- `.card` — `--ink-2`, 1px `--line`, radius 16px, flat, 16px padding. Titles
  `.card h2` 1.3rem display 800, `h3` 1.15rem — authored case.
- `.card-head` (space-between row, margin-bottom 10px), `.section-head`.
- `.pill` (999px, uppercase 11.5px) variants `.gold`, `.live`/`.ok`, `.red`; `.badge`
  variants `.gold`, `.secret`.
- `.eyebrow` — 10.5–11px 800 tracking .16em uppercase indigo (`--spot`).
- `.fold` (`<details>`) — 1px `--line` border, 14px radius, summary 12.5px 800 with
  `+`/`−` indicator; used for announcements, rules, general tips, full rules.
- `.sheet` / `.sheet-backdrop` — bottom sheet phone (max 86dvh, 22px top radius,
  `.sheet-grab`, `.sheet-head`, `.sheet-sub`, `.target-list` > `.target-row` 54px
  min-height, `.tr-num`, `.tr-ico`, `.tr-name`, `.tr-arrow`); centered variant
  `.sheet-backdrop.center` + `.confirm-sheet.danger`, `.confirm-actions`.
- Toasts `#toast-root` `.toast` (error flame tint, info spot border, ok mint border).
- TV-specific: `.deal-tv`/`.ro-tv-deal` (rem-only draw grids, `.dt-card` / `.ro-dt-card`
  with `.drawn`), `.dash` / `.ro-tv-dash` (top bar, `.dash-now`/`.ro-tv-now` NOW ON
  STAGE ribbon, focal panel + one rail, footer), `.dash-sec-head`, `.tv-banner`,
  `.tv-corner`, `.tv-sound-hint`, `.slide-card`/`.slide-*` rules carousel,
  `.tv-reveal`/`.ro-tv-reveal` reveal overlay (+ `.show`, `.result`, `[data-tone]`,
  `.is-shake`), `.tv-rules-overlay`/`.ro-tv-rules` + `.rvt*` rules overlay.

## Phone alerts & TV reveals

- **TV reveal** (both games): set `.tv-reveal.show` (+ `data-tone`, optional
  `is-shake`), inject `.rv-wrap` + Big Reveal card + `.rv-skip`; click or Space/Enter
  skips the current card (QA relies on it). `.tv-reveal.show.result` shows the final
  verdict (`.tv-result` / `.ro-tv-result`) with confetti and no skip.
- **Phone alerts** (Virus): `.v-alert-layer[data-dismiss-alert]` fixed overlay
  (z-index 150, `rgba(5,7,11,.93)`), one Big Reveal at a time, auto-dismiss 1.2–3.6s
  (death 3.6s, cure 1.7–2.8s), tap to dismiss, sound + haptic, paused while a sheet
  is open, driven by new IDs in `view.events`. Personal elimination uses
  `.elim-overlay` (z-index 160) with `[data-close-elim]`.
- Remove One uses a non-blocking `.ro-flash` cue + in-page stage change + sound/haptic
  instead of a blocking layer; the round result is the step panel (`.ro-result-step`,
  `.ro-winner-line` authored case) with checkpoint card.

## Rules Race — board, tokens, alerts

- **Tile kinds are icon + label, never colour alone**: plain tiles carry a big
  number, offices a briefcase icon (top-right) + OFFICE label, the finish tile a
  flag + FINISH on a flat mint-tint panel, GO/START on indigo. No hazard stripes.
- **Tokens** are positioned by `tv.js` (`positionTokens`) in `rem` units: normal
  groups use a 2-col grid with name plates, dense groups (≥5 on a tile, ≥3 in
  prison) switch to a tight nameless grid with only the current player's name.
  Current player = indigo ring + caret above + indigo name; prison = dashed ring.
- **Dice roll** is the signature moment: the die hops (`rr-dice-roll`, 0.55s), the
  panel lifts (`.rr-dice-panel.is-rolling` border + glow for ~0.85s), tokens glide
  with a spring transition. All of it is off under `prefers-reduced-motion`.
- **Calm vs dramatic alerts** (phone): own personal rule = `.rr-alert-overlay
  .is-dramatic` (blurred overlay, alertdialog, focus + Enter/Space/Esc/tap); other
  players' events = `.is-calm` slim status bar pinned just under the sticky secret
  rule card, `pointer-events: none`, auto-dismiss, no "tap to dismiss" hint.

## Win explanation (Virus verdict)

- Copy + evidence comes from `winExplanation(res)` in `public/games/virus/content.js`
  (reads `result.win`): `{ title, tone, headline, reasonTitle, summary, facts,
  rows[{ label, text, tone }] }`, Outcome row first, for `cure`, `terrorists_dead`,
  `citizens_dead` and `round_limit`. Tone is never colour-only: every row carries a
  text label + sentence.
- TV `.tvr-why` (between `.tvr-head` and `.tvr-grid`): kicker "HOW THE WIN HAPPENED",
  `h2.tvr-why-headline` (mint citizens / flame terrorists), `.tvr-why-rows` 2-col
  grid (first 4 rows), `.tvr-why-row.tone-mint/.tone-flame/.tone-neutral` with a left
  tone bar. Secondary to the winner hero and sized to stay inside 1366×768 at 12
  players.
- Phone `.res-why` (between `.res-banner` and `.res-you`): kicker "WHY THIS RESULT",
  `h2.res-why-headline`, `.res-why-summary`, two primary `.res-why-row`s, then
  `<details class="res-why-more">` whose `<summary>` is a full-width ≥44px tap row
  ("More detail (N)") with a rotating chevron, hover/active tint, focus-visible ring
  and Enter/Space toggle. Rows wrap at 320px with no horizontal scroll.

## Copy

- Buttons verb-led, 1–3 words, uppercase styling in CSS (`LOCK IN 3 & 7`, `KEEP CARD 1`).
- One instruction line per stage; rules/role detail lives in `My card` / rules sheet.
- Errors: what happened + next step.
- No placeholder lorem, no raw codes alone.

## Logs, public info, roles sheet (Virus / action log)

- **TV public log rail** (`.dash-publog`): right rail under the stat tiles — heading
  `PUBLIC LOG` + `Full log [L]` button (`[data-tv-publog-open]`), scrollable
  `.publog-list` of `.pl-group` (round header `.pl-round` + `.pl-infected`) with
  `.pl-entry` rows (`.pl-tag` Research/Death/Result + `.pl-text`). Latest round first.
  Full-log overlay `.tv-publog-overlay.show` (`#tv-publog`, `.publog-panel`,
  `.publog-close`, 2-col `.publog-full-grid`, focusable `.publog-full-body`); closes
  on Esc / L / ✕ / backdrop.
- **Phone logs**: alive players get `.log-subtabs` (Private log / Public log,
  `[data-log-tab]`, 44px, `.active` indigo); eliminated spectators get a `Public log`
  bottom-nav tab only. Public entries reuse `.publog-card` + `.pl-*`; private items
  `.log-item` carry `<time class="log-time">HH:MM</time>` and round pills.
- **Characters sheet**: `mod.showCharacters({ roleTable, playersCount })` optional
  game API; Virus renders `#characters-overlay` (`.rules-overlay.chars-overlay`,
  `.chars-panel`, `.chars-list` of `<details class="char-card r-<role>">` with
  `.char-head/.char-ico/.char-team/.char-name/.char-count` and `.char-body`). Opened
  from the waiting room's `#characters-btn` (hidden when a game has no roles); Escape
  and the close button dismiss it.
- **Action log** (admin + host): `.log-modal` / `.log-panel` / `.log-panel-head` /
  `.log-toolbar` / `.action-log` / `.al-row` (kind colour bar, `.al-meta` round+time,
  `.al-who`, `.al-num`, `.al-role.r-<role>` role-tinted chip, `.al-bot`, `.al-text`).
  Host gets a topbar `Action log <count>` button (`[data-open-host-log]`) opening
  `.host-log-modal` while shared; admin opens it from the session drawer or bench.
- **Admin shell**: `.admin-tabs` (`[data-admin-tab]`, `[data-admin-panel]`),
  `.session-row[data-open-session]`, `.session-detail` drawer (`.sd-stats`,
  `.sd-meta`, `.sd-actions`).

## Pre-game briefing gate

- **TV** `.tv-briefing`: `.tbr-top` (`.tbr-mark` "?" tile, eyebrow, `.tv-briefing-title`),
  `.tbr-count` counter, `.tv-briefing-slide` (a `.slide-card` with `.slide-title`,
  `.slide-body`, `.slide-dots`), `.tbr-foot` with `.tbr-nav.tbr-prev/.tbr-next`
  (`.tbr-next` indigo primary) + `.tbr-note`. Fits 1920×1080 and 1366×768 without
  clipping (`.slide-body` scrolls). Keys handled by tv.js only while
  `currentScreen === 'briefing'` (←/→/Space/PageUp/PageDown, M/F unchanged); timer
  stopped on any phase change / detach.
- **Phone** `.briefing-screen`: `.briefing-head` (`.waiting-status` pill,
  `.briefing-title`, `.briefing-sub`), `.briefing-actions` (`#briefing-characters-btn`),
  `.briefing-scroll` (`.briefing-doc` with `.rules-doc`/`.rule-sec` or
  `.ro-rule-sec`), fallback `.briefing-fallback` + `#briefing-open-rules`.
- **State ordering**: `tv:state` / `player:state` snapshots carry `rev` (strictly
  increasing) + `epoch` (server boot id); tv.js/phone.js ignore lower-rev snapshots
  from the same epoch and reset on connect/attach/leave. phone.js increments a seq
  token per accepted state; async `enterGameUi` / `renderBriefing` bail out if a
  newer state arrived while their module import was in flight.
