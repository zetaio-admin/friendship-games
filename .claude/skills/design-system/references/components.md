# Components

Restyle existing components in place. Never add a second class for the same job. The
shared kit lives in `public/css/kit.css` + `public/js/shared/reveal.js` — game CSS
(`public/games/<id>/*.css`) adds only game-specific panels and uses a game prefix
(`.v-`, `.ro-`, …).

## Contract for every component

Every interactive component ships with: default, hover, active (press), `:focus-visible`,
disabled, loading/busy, error; containers also need empty and long-text handling.

- `:focus-visible` is global: `3px solid var(--spot)`, offset 3px (inputs use
  gold border + ring).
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
  number: '#4', name: 'Zoe',                       // subject row (tilted number sticker + display name)
  role: { name, color, teamLabel, icon },          // paper role sticker (SVG icon + team + role name)
  extra: '<div class="br-pips">…</div>',           // trusted HTML block (pips, chips, grids, gauges)
  sub: 'One supporting sentence.', foot: 'Small footer line',
  fx: 'shake',                                     // danger shake
});
```

- Base size: set `--br-base` on the card. Phone overlays use `16px`; TV `.rv-wrap`
  uses `1.3rem` (rem-scaled).
- Tone drives border, top bar, kicker, title colour and halo. `flame` gets hazard
  stripes on top and a red framed backdrop when inside a `.tv-reveal`; `plain` is
  quiet.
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
| `.btn` | phone, TV | base: 2px border, hard shadow, uppercase 800, min-height 48px phone / 2.9rem TV |
| `.btn.primary` | all | `--spot` fill, `--on-gold` ink |
| `.btn.danger` | phone, TV | `--flame` fill, `--on-gold` ink |
| `.btn.gold` | phone, TV | ink-3 with spot outline/text |
| `.btn.ghost` / `.btn.subtle` | phone, TV | transparent / muted |
| `.btn.big` | phone, TV | 56px phone; TV 3.2rem |
| `.snd-btn` | phone anywhere | 38–42px square, `data-sound-toggle` — phone.js's delegated handler toggles sound and syncs all buttons |
| `.icon-btn` / `.ro-icon-btn` / `.tv-corner button` | phone / TV | 40–42px square; TV 2.5rem |

One primary action per screen. Press state translates down and drops the shadow.

## Cards, chips, rows

- `.card` — `--ink-2`, 2px `--line`, radius 18px, hard shadow, 16px padding. Titles
  `.card h2` 1.45rem display, `h3` 1.3rem display — authored case.
- `.card-head` (space-between row, margin-bottom 10px), `.section-head`.
- `.pill` (999px, uppercase 11.5px) variants `.gold`, `.live`/`.ok`, `.red`; `.badge`
  variants `.gold`, `.secret`.
- `.eyebrow` — 11px 800 tracking .18em uppercase spot.
- `.fold` (`<details>`) — 2px `--line` border, 14px radius, summary 12.5px 800 with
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
  (z-index 150, `rgba(8,7,12,.93)`), one Big Reveal at a time, auto-dismiss 1.2–3.6s
  (death 3.6s, cure 1.7–2.8s), tap to dismiss, sound + haptic, paused while a sheet
  is open, driven by new IDs in `view.events`. Personal elimination uses
  `.elim-overlay` (z-index 160) with `[data-close-elim]`.
- Remove One uses a non-blocking `.ro-flash` cue + in-page stage change + sound/haptic
  instead of a blocking layer; the round result is the step panel (`.ro-result-step`,
  `.ro-winner-line` authored case) with checkpoint card.

## Copy

- Buttons verb-led, 1–3 words, uppercase styling in CSS (`LOCK IN 3 & 7`, `KEEP CARD 1`).
- One instruction line per stage; rules/role detail lives in `My card` / rules sheet.
- Errors: what happened + next step.
- No placeholder lorem, no raw codes alone.
