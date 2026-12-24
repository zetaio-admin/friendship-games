# Tokens — "Game Night Broadcast"

Canonical tokens live in `public/css/kit.css` `:root` (loaded before `tv.css` /
`app.css` and every game stylesheet). Never hardcode a hex/rgba that is not in the
tables below; if a new value is needed, add it here and to `kit.css` in the same
change. Legacy aliases (`--gold`, `--red`, `--green`, `--blue`, `--violet`,
`--display`, `--body`, `--mono`, `--radius`, `--safe-b`) remain as mappings for old
rules; prefer canonical names.

Landing `/`, host `/host` and admin `/admin` still own their `:root` blocks
(`landing.css`, `dash.css`) with the previous palette — do not assume these tokens
exist there.

## Colour

| Role | Token | Value | Notes |
|---|---|---|---|
| Stage (canvas) | `--ink` | `#0d0c12` | studio black — page background |
| Panel | `--ink-2` | `#17151f` | cards, tiles, sheets |
| Raised / pressed | `--ink-3` | `#23202f` | rows, inputs, chips |
| Deep shadow | `--black` | `#08070c` | hard offset shadows, vignettes |
| Card stock | `--paper` | `#f7eed9` | primary text on ink + paper cards |
| Card stock 2 | `--paper-2` | `#eadcc0` | secondary paper fills |
| Card stock 3 | `--paper-3` | `#d6c6a4` | paper borders / depth |
| Text on paper | `--on-paper` | `#17130b` | ink text on any paper fill |
| Broadcast yellow | `--spot` | `#ffc93c` | primary actions, values, timers, journalist |
| Signal red | `--flame` | `#ff5436` | danger, elimination, urgent, terrorist |
| Mint | `--mint` | `#2ce3b8` | cure, success, ready, live, researcher |
| Cobalt | `--sky` | `#6a94ff` | info, pairs on the table, officer, keep step |
| Acid lime | `--lime` | `#b8f14a` | fanatic, highlight |
| Text on fills | `--on-gold` | `#1a1206` | text on spot / flame / mint / sky fills |
| Body text | `--txt` | `var(--paper)` | |
| Muted text | `--muted` | `#b1aabf` | secondary copy, labels |
| Dim text | `--dim` | `#8d87a0` | tertiary, disabled, hints |
| Danger text | `--danger-text` | `#ff9d8a` | small danger copy on ink |
| Success text | `--ok-text` | `#7ff0c9` | |
| Warning text | `--warn-text` | `#ffd76a` | waiting / paused copy |
| Hairline | `--line` | `rgba(247,238,217,0.16)` | |
| Hairline strong | `--line-2` | `rgba(247,238,217,0.34)` | inputs, chip borders |
| Hairline heavy | `--line-strong` | `rgba(247,238,217,0.55)` | |
| Gold line | `--line-spot` | `rgba(255,201,60,0.55)` | |
| Flame line | `--line-flame` | `rgba(255,84,54,0.55)` | |
| Mint line | `--line-mint` | `rgba(44,227,184,0.5)` | |

Role colours (Virus `ROLE_META.color`, also used for `--rc` on cards/tiles):
terrorist `#ff5436` · citizen `#f7eed9` · researcher `#2ce3b8` · journalist
`#ffc93c` · officer `#6a94ff` · fanatic `#b8f14a`.

Score band colours (rules / future games): 90+ `--flame`, 70–89 `--spot`,
45–69 `--mint`, 20–44 `--sky`, <20 `--paper`/`--plain`.

### Surface recipes

- Page background: `--ink` + two soft radial accents (spot ~0.17 at top, flame ~0.16
  bottom-right, mint ~0.10 bottom-left) + a 14–16px halftone dot grid
  (`radial-gradient(rgba(247,238,217,.06) 1px, transparent 1.4px)`).
- Panel: flat `--ink-2`, `2px solid var(--line)` (or `var(--rc)` for game accents),
  `border-radius 14–20px`, hard shadow `0 4px 0 var(--black)` (dash/TV `0 0.24–0.3rem`).
- Paper card: `--paper` fill, `3px solid var(--on-paper)` border, `box-shadow 6px 6px 0
  var(--black)` (strong moments: join card, TV join panel, role sticker).
- Tints: `color-mix(in srgb, var(--rc) 12–14%, var(--ink-2))` for role-tinted tiles;
  `rgba(255,201,60,.10–.14)` gold tint for selected/waiting strips;
  `rgba(255,84,54,.14–.16)` flame tint for danger/paused strips.
- No soft gradients, no blur/glass, no glow except the existing page radial accents.

### Button fills

| Variant | Background | Text | Border / shadow |
|---|---|---|---|
| Primary | `--spot` | `--on-gold` | `2px solid var(--on-gold)` + `0 4px 0 var(--black)` (presses down 3px) |
| Danger | `--flame` | `--on-gold` | `2px solid var(--on-gold)` + hard shadow |
| Gold outline | `--ink-3` | `--spot` | `2px solid var(--spot)` |
| Default / ghost | `transparent` / `--ink-3` | `--paper` | `2px solid var(--line-2)` |
| Paper-card primary | `--spot` | `--on-gold` | `0 5px 0 var(--on-gold)` |

## Typography

```
--font-display: "Impact", "Haettenschweiler", "Arial Narrow Bold", "Franklin Gothic Medium",
                "Avenir Next Condensed", "Helvetica Neue", sans-serif;
--font-ui:      "Avenir Next", "Avenir", "Segoe UI", system-ui, -apple-system, "Helvetica Neue", Arial, sans-serif;
--font-mono:    ui-monospace, "SF Mono", SFMono-Regular, Menlo, Consolas, monospace;
```

- `--font-display` — Impact, `font-weight: 400` (single weight; do not faux-bold),
  uppercase with `letter-spacing .01–.04em`, `line-height .86–.96`. Headlines,
  stage names, round numbers, big counts, names, scores, timers blocks, role names
  in Big Reveal. **Do not apply `text-transform: uppercase` to text QA reads
  case-sensitively** (e.g. result lines like "Ana wins with 1", "wins!", headings
  "Final ranking", "Secret Keeper bonus", role names in Big Reveal) — authored case
  must survive `innerText`.
- `--font-ui` — labels/body/buttons. Labels 9–12px, weight 800, `letter-spacing
  .08–.2em`, uppercase. Body 13–14.5px phone / 0.78–1rem TV.
- `--font-mono` — clocks, codes, scores, keys. Timers use `font-variant-numeric:
  tabular-nums`.

Scale by surface:

| Surface | Display | Body / UI | Small print |
|---|---|---|---|
| Phone | hero 30–38px, deal/ended H1 42–58px, big counts 62px, result winner 32px, card numbers 34px (keep 58px, draw 96px) | buttons 15–16px uppercase, inputs ≥16px, rows 13–15px | hints 12.5–13px, meta 10–11px, eyebrow 11px |
| TV (`rem` scale) | deal title 4.4rem, panel title 2.2–2.9rem, big count 5rem, winner 3.4–6rem | body 0.78–1.05rem, buttons 1rem | eyebrow 0.6–0.72rem, foot 0.62–0.72rem |

## Radii, edges, shadows

- Radii: chips 8–12px, cards/panels 14–20px (phone shell cards 18px), sheets 20–22px,
  pills 999px. TV uses rem equivalents (0.6–1.4rem).
- Edges: 2px default, 2.5–3px for paper cards/reveal cards, 4px accent bar on active
  step/stage chips.
- Shadows: hard only — `0 4px 0 var(--black)` phone cards/buttons (small: `0 3px`);
  TV `0 0.24–0.3rem 0 var(--black)`; paper cards `5–6px 5–6px 0 var(--black)`; Big
  Reveal `0 0.55em 0 var(--black), 0 0 0 0.3em var(--ink)`.

## Motion

- `--ease-pop: cubic-bezier(0.2, 1.35, 0.4, 1)` — slams, pops, cards.
- `--ease-out: cubic-bezier(0.2, 0.8, 0.2, 1)` — state changes.
- Press: translateY(3–4px) + shadow removed — 80ms.
- State changes: 150–250ms. Entrances: `fg-slam` 0.35–0.5s, `fg-rise` 0.3–0.35s,
  `fg-pop` 0.3s. Loops: `fg-pulse` 1.3–1.6s, `fg-blink` 0.9–1.2s, `fg-marquee`
  25–34s, `fg-confetti` 2.4–4.2s.
- Elimination reveal: `fg-shake` 0.75s on the overlay + `fg-flash` 1.1s frame flash.
- Every animation/transition is disabled under `prefers-reduced-motion: reduce`
  (global switch in `kit.css`, `.fx-confetti { display: none }`).
