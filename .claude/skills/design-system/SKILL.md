---
name: design-system
description: Design tokens, per-surface layout rules, component contracts and a critique checklist for Friendship Games — landing page (/), phone app (/play), TV display (/tv), host dashboard (/host), admin console (/admin) and per-game screens. Use before writing, restyling, redesigning or reviewing any HTML/CSS/JS UI in this repo, and when checking accessibility, contrast, motion, information density, progressive disclosure or responsive behavior.
---

# Friendship Games design system — "Game Night Broadcast"

Late-night TV game-show poster: studio-black stage, cream card stock, thick ink
edges, hard offset shadows, halftone dots, hazard stripes. **Display type is
condensed poster caps (Impact stack); UI is heavy Avenir/system sans; clocks, codes
and scores are mono.** Flat colour blocks — no soft gradients, no glass, no glow.
Plain HTML/CSS/JS — no build step, no framework, no external assets (no Google
Fonts, no CDN, no icon library; icons are inline SVG, sounds are procedural Web
Audio).

The game surfaces (TV `/tv` + phone `/play`, both games) were redesigned in this
language in Dec 2026. The landing `/`, host `/host` and admin `/admin` still use
the previous dark-gold style and their own tokens (`landing.css`, `dash.css`) —
do not copy their styles into game surfaces.

## The first rule: one dominant thing per screen

Users told us the pages were overwhelming. Every surface must read at a glance:

- **Phone**: the current stage + what the player should do right now (or their
  score/result) is the hero. At most **1 hero + 2–3 small supporting chips/rows**.
  Everything else — rules, role descriptions, logs, announcements feed, detailed
  breakdowns, schedule, settings — lives behind tabs, folds (`<details>`), sheets
  or the "My card" tab. Never show it inline next to the primary task during play.
- **TV**: **one focal area + at most 1–2 supporting rails**. The TV always narrates
  the room: a "NOW ON STAGE" ribbon says what just happened / what's next; the
  focal panel shows the current stage (roster / center-stage panel); a slim rail
  holds compact stats + last 2–3 announcements. No walls of panels.
- **Copy**: short labels; one instruction line max per screen. Detailed text belongs
  in the rules sheet, "My card" tab, or a fold.
- **Tests** assert some rendered text case-sensitively (`innerText` is affected by
  `text-transform`). Do not add `text-transform: uppercase` to headings/labels that
  QA reads (e.g. "Ana wins with 1", "Final ranking", "Secret Keeper bonus", "wins!").

## How to use this skill

1. **Read the surface** you are changing and its section in
   [references/surfaces.md](references/surfaces.md).
2. **Read [references/tokens.md](references/tokens.md)** before picking any colour,
   font, radius, shadow or duration. Shared tokens live in `public/css/kit.css`
   (`:root`); `tv.css` / `app.css` and game CSS consume them. Never introduce a raw
   hex/rgba that is not in the tables; if a new value is needed, add it to
   `tokens.md` and `kit.css` in the same change.
3. **Use the component contract** in [references/components.md](references/components.md)
   — especially the shared **Big Reveal card** (`public/js/shared/reveal.js` +
   `.big-reveal` in `kit.css`), the phone stage stepper (`.steps`) and the stage bar.
4. **Follow the workflow** in [references/workflow.md](references/workflow.md):
   audit → direction → tokens → one surface → screenshot loop → harden → roll out.
5. **Verify with screenshots you actually view** — see Verify below. `npm run qa:redesign`
   captures both games at TV 1920×1080 + 1366×768 and phone 390×844 + 320×568 into
   `qa/redesign/`. If a phone screen shows more than ~3 information blocks or a TV
   screen reads busy, simplify before finishing.
6. **Run the review pass** in [references/checklist.md](references/checklist.md) and
   the `web-design-guidelines` skill (`.claude/skills/web-design-guidelines`) for a
   rule-by-rule audit.

## Non-negotiables

- **Dark only.** Studio-black (`--ink`) canvas, cream (`--paper`) and signal colours.
- **No external assets or libraries.** No font CDNs, icon packs, CSS frameworks,
  build tooling or npm UI packages. Only third-party runtime asset: vendored
  Socket.IO client. Sounds are procedural Web Audio (`tv-sound.js`, `phone-sound.js`).
- **TV is rem-only.** `public/css/tv.css` scales everything with
  `html { font-size: clamp(11px, 1.08vw + 0.2vh, 25px); }`. Use `rem` for all type,
  spacing, radii, shadows on TV and in `public/games/<id>/tv.css` — never `px`.
- **Phone is 320px-safe and thumb-first.** Shells max 560px; inputs ≥16px; primary
  targets ≥44–46px (action buttons are 54px); honour `--safe-b` / `--safe-t`
  (`env(safe-area-inset-*)`); no horizontal scroll at 320px.
- **Focus is always visible.** Global `:focus-visible { outline: 3px solid var(--spot);
  outline-offset: 3px; }` in `kit.css`; inputs get a gold border + ring.
- **Every animation and transition respects `prefers-reduced-motion: reduce`** (global
  kill switch in `kit.css`, confetti hidden, JS guards in landing/particles).
- **Every component covers its states**: default, hover, active, focus-visible,
  disabled, loading, empty, error, long text.
- **Gold (`--spot`) and flame (`--flame`) fills always carry `--on-gold` (#1a1206)
  text.** Paper fills carry `--on-paper` (#17130b) text.
- **Stage awareness is mandatory**: every game screen shows where we are (round /
  step X of Y), what to do now, and what is pending (timer, submissions, waiting for
  host). Big Reveal alerts fire on TV **and** every phone for eliminations, cure
  results, round results, checkpoints and infected counts.
- **Copy is specific, sentence case in body, verb-led buttons**; errors say what
  happened and the next step.

## Verify

```bash
npm start            # http://localhost:3000 → / /host /tv /play /admin (dev admin key: dev-admin)
npm run qa           # virus + platform Playwright smoke → screenshots in ./qa
npm run qa:remove-one
npm run qa:bench
npm run qa:redesign  # redesign capture matrix → ./qa/redesign (both games, 4 viewports)
npm test             # 58 engine/store/socket tests
```

Screenshot matrix:

| Surface | Viewports |
|---|---|
| Landing `/` (outdated style) | 1440×900, 768×1024, 390×844, 320×568 |
| Phone `/play` | 390×844, 320×568 (long names, 12 players) |
| TV `/tv` | 1920×1080, 1366×768 |
| Host `/host` (outdated style) | 1320×940, 920×900, 520×800 |
| Admin `/admin` (outdated style) | 1320×940, 720×900 |

## File map

| Surface | Markup | Styles | JS |
|---|---|---|---|
| Landing `/` | `public/index.html` | `public/css/landing.css` | `public/js/landing.js` |
| Phone `/play` | `public/play.html` | `css/kit.css` → `css/app.css` → `games/<id>/player.css` | `js/phone.js`, `js/phone-sound.js`, `js/shared/reveal.js`, `games/<id>/player.js` |
| TV `/tv` | `public/tv.html` | `css/kit.css` → `css/tv.css` → `games/<id>/tv.css` | `js/tv.js`, `js/tv-sound.js`, `js/shared/reveal.js`, `games/<id>/tv.js` |
| Host `/host` | `public/host.html` | `public/css/dash.css` | `public/js/host.js` |
| Admin `/admin` | `public/admin.html` | `public/css/dash.css` | `public/js/admin.js` |

Shared modules: `public/css/kit.css` (tokens, Big Reveal, steps, confetti, animations),
`public/js/shared/reveal.js` (`bigReveal`, `stageSteps`, `confetti`),
`public/js/phone-sound.js` (`PhoneSound`), `public/js/tv-sound.js` (`TvSound`).

## Known debt — fix when you touch it, don't copy it

- Landing `/`, host `/host`, admin `/admin` still use the old dark-gold identities
  (`landing.css`, `dash.css` with their own `:root`, Bodoni serif display). Game
  surfaces no longer share those tokens. Migrating them is a separate project.
- `public/games/virus/content.js` slide HTML uses inline role colours from
  `ROLE_META` (now the broadcast palette) — fine, but keep them in sync with
  `tokens.md`.
- Voice: `.tv-corner` buttons still use emoji glyphs (🔊/🔇/⛶/✕) rather than inline
  SVG icons; acceptable on TV chrome but replace if you touch them.
- Old compatibility aliases remain in `kit.css` (`--gold`, `--red`, `--green`,
  `--blue`, `--violet`, `--display`, `--body`, `--mono`, `--radius`) for legacy
  rules; prefer the canonical names in new code.
- `renderRulesHTML` doc uses generic `details.rule-sec` markup styled in `app.css`;
  the TV slide carousel (`tvSlides`) is styled in `tv.css` and shared by both games.
- Host/admin dashboards do not use `kit.css`; do not assume `--spot`/`--paper` exist
  there (they use `--gold` etc. from `dash.css`).

## Reference files

- [references/tokens.md](references/tokens.md) — palette, type, radius, shadow, motion.
- [references/surfaces.md](references/surfaces.md) — per-surface shells, stages, density caps, acceptance checks.
- [references/components.md](references/components.md) — Big Reveal, stage bar/steps, buttons, sheets, alerts, state contract.
- [references/workflow.md](references/workflow.md) — the redesign loop, step by step.
- [references/checklist.md](references/checklist.md) — critique / review rubric incl. information density.
