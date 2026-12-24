# Tokens — "Midnight Studio"

Canonical tokens live in `public/css/kit.css` `:root` (loaded before `tv.css` /
`app.css` and every game stylesheet). Never hardcode a hex/rgba that is not in the
tables below; if a new value is needed, add it here and to `kit.css` in the same
change. Legacy aliases (`--gold`, `--red`, `--green`, `--blue`, `--violet`,
`--display`, `--body`, `--mono`, `--radius`, `--safe-b`) remain as mappings for old
rules; prefer canonical names.

Landing `/`, host `/host` and admin `/admin` own their `:root` blocks
(`landing.css`, `dash.css`) and carry the same Midnight Studio values under their
local names (`--gold` there means the indigo accent). Do not assume the `kit.css`
names exist on those pages.

## Direction

Mature late-night studio: deep neutral slate canvas, layered slate panels, crisp
off-white type, **one confident accent (electric indigo)** plus muted semantic
red / emerald / blue / amber. Heavy grotesk display, system UI, mono data.
Hairline borders, soft elevation, flat fills. Retired on purpose: gold/yellow
accents, Impact poster caps, halftone dot grids, hazard stripes, scrolling
marquees, bulb rows, hard-offset "sticker" shadows, rotated cards.

## Colour

| Role | Token | Value | Notes |
|---|---|---|---|
| Stage (canvas) | `--ink` | `#0a0c11` | deep slate-ink — page background |
| Panel | `--ink-2` | `#12151d` | cards, tiles, sheets |
| Raised / pressed | `--ink-3` | `#1a1f2b` | rows, inputs, chips |
| Deep shadow | `--black` | `#05070b` | vignettes, deep shadow |
| Light stock | `--paper` | `#f3f5f9` | primary text on ink + light cards |
| Light stock 2 | `--paper-2` | `#d5dbe6` | secondary light fills (silver / 2nd place) |
| Light stock 3 | `--paper-3` | `#a9b3c4` | light-card borders / depth |
| Text on light | `--on-paper` | `#0f1219` | ink text on any light fill |
| Accent (indigo) | `--spot` | `#9a8cff` | primary actions, values, timers, active step, waiting |
| Signal red | `--flame` | `#f0645f` | danger, elimination, urgent, terrorist |
| Emerald | `--mint` | `#34d399` | cure, success, ready, live, researcher |
| Blue | `--sky` | `#60a5fa` | info, pairs on the table, officer, keep step |
| Soft amber | `--lime` | `#f0a35c` | fanatic, warm highlight, 3rd place |
| Text on fills | `--on-gold` | `#0b0d16` | ink text on spot / flame / mint / sky / paper fills |
| Body text | `--txt` | `var(--paper)` | |
| Muted text | `--muted` | `#a6afbf` | secondary copy, labels |
| Dim text | `--dim` | `#8791a3` | tertiary, disabled, hints |
| Danger text | `--danger-text` | `#ffa29e` | small danger copy on ink |
| Success text | `--ok-text` | `#86efc9` | |
| Warning text | `--warn-text` | `#e9c99a` | paused copy |
| Hairline | `--line` | `rgba(243,245,249,0.10)` | |
| Hairline strong | `--line-2` | `rgba(243,245,249,0.20)` | inputs, chip borders |
| Hairline heavy | `--line-strong` | `rgba(243,245,249,0.36)` | |
| Accent line | `--line-spot` | `rgba(154,140,255,0.5)` | |
| Flame line | `--line-flame` | `rgba(240,100,95,0.5)` | |
| Mint line | `--line-mint` | `rgba(52,211,153,0.45)` | |

Role colours (Virus `ROLE_META.color`, also used for `--rc` on cards/tiles):
terrorist `#f0645f` · citizen `#e6eaf2` · researcher `#34d399` · journalist
`#9a8cff` · officer `#60a5fa` · fanatic `#f0a35c`.

Score band colours (Hidden Word): 90+ `--flame`, 70–89 `--spot`, 45–69 `--mint`,
20–44 `--sky`, <20 `--paper`.

### Surface recipes

- Page background: `--ink` + one or two very soft radial accents (indigo ~0.13–0.16
  at top, blue ~0.07 bottom-right). No dot grid / halftone.
- Panel: flat `--ink-2`, `1px solid var(--line)` (or `var(--line-2)` for focal
  cards), `border-radius 14–18px`. No shadow on flat panels; soft elevation
  `0 12px 30px rgba(0,0,0,.35)` only for floating/focal cards and overlays.
- Light card: `--paper` fill, `1px solid rgba(15,18,25,.10)` or none, soft shadow
  `0 14px 36px rgba(0,0,0,.38)` (join card, TV join panel, role sticker).
- Tints: `color-mix(in srgb, var(--rc) 12–14%, var(--ink-2))` for role-tinted tiles;
  `rgba(154,140,255,.10–.14)` indigo tint for selected/waiting strips;
  `rgba(240,100,95,.12–.16)` flame tint for danger/paused strips.
- No gradients on controls (only the subtle top wash inside Big Reveal / dark
  overlays), no glow, no neon shadows.

### Button fills

| Variant | Background | Text | Border / shadow |
|---|---|---|---|
| Primary | `--spot` | `--on-gold` | border transparent; hover `#a99dff`; press translateY(1px) |
| Danger | `--flame` | `--on-gold` | border transparent |
| Accent outline | `--ink-3` | `--spot` | `1px solid var(--line-spot)` |
| Default | `--ink-3` | `--paper` | `1px solid var(--line-2)` |
| Ghost | `transparent` | `--paper` | `1px solid var(--line-2)` |
| Subtle | `transparent` | `--muted` | border transparent |

## Typography

```
--font-display: "SF Pro Display", -apple-system, "Avenir Next", "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif;
--font-ui:      -apple-system, "SF Pro Text", "Avenir Next", "Helvetica Neue", "Segoe UI", Roboto, Arial, sans-serif;
--font-mono:    ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
```

- `--font-display` — heavy grotesk, `font-weight: 800`, tight tracking
  (`letter-spacing -0.02 to 0.02em`), `line-height .9–.98`. Headlines, stage names,
  round numbers, big counts, names, scores, role names in Big Reveal. **Every rule
  that sets `font-family: var(--font-display)` must also set `font-weight: 800`**
  (there is no single-weight display face any more). **Do not apply
  `text-transform: uppercase` to text QA reads case-sensitively** (e.g. result lines
  like "Ana wins with 1", "wins!", headings "Final ranking", "Secret Keeper bonus",
  role names in Big Reveal) — authored case must survive `innerText`.
- `--font-ui` — labels/body/buttons. Labels 9–12px, weight 700–800, `letter-spacing
  .08–.16em`, uppercase. Body 13–14.5px phone / 0.78–1rem TV.
- `--font-mono` — clocks, codes, scores, keys. Timers use `font-variant-numeric:
  tabular-nums`.

Scale by surface:

| Surface | Display | Body / UI | Small print |
|---|---|---|---|
| Phone | hero 32–40px, deal/ended H1 42–58px, big counts 60px, result winner 30px, card numbers 34px | buttons 13–14px uppercase, inputs ≥16px, rows 13–15px | hints 12.5–13px, meta 10–11px, eyebrow 10.5–11px |
| TV (`rem` scale) | deal title 4.4rem, panel title 2.2–3rem, big count 4.4–5rem, winner 3.4–6rem | body 0.78–1.05rem, buttons 1rem | eyebrow 0.6–0.72rem, foot 0.62–0.72rem |

## Radii, edges, shadows

- Radii: chips/pins 8–12px, cards/panels 14–18px, sheets 20–22px, pills 999px.
  TV uses rem equivalents (0.6–1.4rem).
- Edges: `1px solid var(--line)` default, `var(--line-2)` for focal cards and
  controls, `1px solid color-mix(in srgb, var(--rc) 55%, transparent)` for role/state
  accents, `0.3–0.45rem` solid tone bar for active step/Big Reveal top strip.
  Filled accent chips carry no dark outline (border transparent).
- Shadows: soft only — panels flat; floating/focal cards `0 12px 30px rgba(0,0,0,.35)`;
  overlays/light cards `0 14px 36px rgba(0,0,0,.38)`; Big Reveal `0 1.4em 3.2em
  rgba(0,0,0,.5)`. No `0 Npx 0 var(--black)` hard-offset shadows. No text-shadows.

## Motion

- `--ease-pop: cubic-bezier(0.22, 1.2, 0.36, 1)` — pops, cards (slight scale, no
  rotation).
- `--ease-out: cubic-bezier(0.2, 0.8, 0.2, 1)` — state changes.
- Press: translateY(1–2px), 80ms. State changes: 150–250ms. Entrances: `fg-slam`
  0.35–0.5s (scale 1.06 → 1, no rotate), `fg-rise` 0.3–0.35s, `fg-pop` 0.3s. Loops:
  `fg-pulse` 1.3–1.6s (waiting dot, urgent timer), `fg-blink` 0.9ms steps for
  indicators, `fg-confetti` 2.4–4.2s.
- Urgent timer: the timer block turns `--flame` (`:has(.urgent)`) and the digits use
  `fg-pulse`; never dim the digits below readable contrast.
- Elimination reveal: `fg-shake` 0.75s on the overlay (translate only) + `fg-flash`
  1.1s red frame flash; tone bar solid `--flame`.
- Every animation/transition is disabled under `prefers-reduced-motion: reduce`
  (global switch in `kit.css`, `.fx-confetti { display: none }`).
