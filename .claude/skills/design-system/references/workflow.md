# Redesign workflow

The loop a principal/staff UI engineer runs in this repo. Do not skip the screenshot
steps — the rendered pixels are the source of truth.

## 0. Ground the brief

- Which surfaces are in scope? (`/`, `/play`, `/tv`, `/host`, `/admin`, game screens.)
- Is this a restyle inside the current identity (Midnight Studio: slate canvas,
  off-white type, indigo accent + muted semantics, heavy grotesk display) or a new
  art direction? If new, write one sentence for the concept and 2–3 reference cues
  first.
- What must not change? Routes, DOM ids/hooks used by JS (`#app`, `#tv`, `#dash-app`,
  `#toast-root`, `#code-input`, `data-*` hooks, QA selectors and case-sensitive
  rendered text), engine/socket contracts, copy tests assert on.

## 1. Audit (before designing)

1. Run the QA suites and `npm run qa:redesign`; open the fresh PNGs in `qa/` and
   `qa/redesign/`.
2. List concrete defects: token drift, missing focus states, missing reduced-motion,
   sub-44px targets, contrast failures, overflow at 320px, **too many information
   blocks / competing cards**, copy paragraphs on play screens.
3. Check `public/css/*.css` and `public/games/*/*.css` for duplicated rules and
   component forks (see "Known debt" in `SKILL.md`).

## 2. Direction

- Commit to one concept before writing CSS: palette from `tokens.md`, type roles,
  layout idea (ASCII wireframe is fine), one signature element per surface (e.g.
  Big Reveal elimination card, TV NOW ON STAGE ribbon, phone stage stepper).
- Reject template/AI tells: gold/yellow accents, poster/Impact caps, halftone
  dots, hazard stripes, scrolling marquees, bulb rows, hard-offset sticker shadows,
  rotated cards, rainbow colour blocks, casino/betting energy, soft gradient cards,
  serif luxury clichés, uniform rounded-card grids with no hierarchy, scattered
  entrance animations.
- Colour must be functional: spot (indigo) = action/value/timer, flame = danger/
  elimination, mint = cure/success, sky = info/pairs, paper = neutral. One accent;
  don't invent new accents.

## 3. Tokens first

- Edit `public/css/kit.css` `:root` and `references/tokens.md` together. Legacy
  aliases in `kit.css` map old names (`--gold`→`--spot` etc.) for games; don't add
  new aliases.
- No hardcoded hex outside `:root` except `--rc` role colours coming from
  `ROLE_META`/engine data and documented text-on-light colours (`#0b0d16` on
  accent fills, `#0f1219` on light stock, `#5d6678` muted-on-light).

## 4. Apply the density rule before anything else

- **Phone**: design the screen as 1 hero + ≤2–3 supporting chips/rows. Move rules,
  role text, logs, feeds, schedules, breakdowns behind tabs, `<details>` folds,
  sheets or the rules overlay. Cut copy to short labels + one instruction line.
- **TV**: design 1 focal area + ≤1 supporting rail + a one-line NOW ON STAGE ribbon.
  Remove legends, tickers, redundant stats blocks.
- Document every stage in `references/surfaces.md`.

## 5. Build one surface, then the next

- Stage awareness on both phone and TV: stage name/step, what to do now, progress
  (locked / choosing names), timer state (running/paused/urgent/waiting-for-host).
- Public events trigger feedback on TV **and** every phone: TV reveal cards
  (`bigReveal`) + sound; phone alert layer with sound + `navigator.vibrate`.
  Eliminations get the dramatic flame shake card; the eliminated player gets the
  personal overlay; others get the public alert.
- Phone audio: `PhoneSound` unlocks on first gesture (phone.js listeners), mute
  persisted in localStorage, every render reads `ctx.sound.muted` for the
  `[data-sound-toggle]` icon. TV: `TvSound` `scene()` + one-shot cues.
- Remove One style: routine step changes use a non-blocking flash + sound/haptic;
  Virus style: public events queue blocking Big Reveal alerts (auto-dismiss + tap).
  Phone waiting/join/final stay personal-status only — shared info goes on the TV.

## 6. Screenshot → critique → fix loop

1. `npm run qa` / `qa:remove-one` / `qa:bench` for behaviour + 1920×1080 TV and
   390×844 phone shots; `npm run qa:redesign` for the full matrix into
   `qa/redesign/` (TV 1920×1080 + 1366×768, phone 390×844 + 320×568; waiting, deal,
   play with partial submissions, paused, waiting-for-host, elimination + alerts,
   cure/round result/checkpoint, final results, session final standings — both games).
2. **View the PNGs with the Read tool** (they cost tokens; pick the ones that could
   break layout: dashboards, overlays, results, 320px, 1366 TV).
3. Critique against `references/checklist.md`: hierarchy, density (count the blocks!),
   contrast, alignment, state coverage, overflow, corner overlaps.
4. Fix the top 3–5 issues; re-shoot. Iterate until it looks designed.
5. Run the `web-design-guidelines` skill over touched files for a rule-by-rule pass.

Minimal Playwright harness (system Chrome, same as QA scripts):

```js
import { chromium } from 'playwright-core';
const browser = await chromium.launch({
  executablePath: '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  headless: true,
});
const page = await browser.newPage({ viewport: { width: 390, height: 844 } });
await page.goto('http://localhost:3000/play');
await page.screenshot({ path: 'qa/check.png', fullPage: true });
await browser.close();
```

## 7. Harden

- Accessibility: focus-visible, keyboard order, labels, ARIA where needed, contrast,
  reduced-motion, touch targets, `aria-live` on reveals/alerts.
- Responsive: 320px, long names, 12 players, 1366×768 TV, host 920px collapse, admin
  720px.
- Performance: animate `transform`/`opacity`; no external assets; inline SVG icons;
  avoid layout thrash; CSS-only confetti.
- Copy: read every string aloud — short, specific, active voice, no explanations on
  play screens.
- **Text-transform check**: QA asserts some rendered strings case-sensitively
  (`innerText` reflects CSS `text-transform`). Keep authored case on result lines,
  headings and role names.

## 8. Roll out and lock in

- Update `references/tokens.md`, `components.md`, `surfaces.md`, `workflow.md`,
  `checklist.md` and the "Known debt" list in `SKILL.md` whenever a decision becomes
  canonical.
- Run `npm test` and all QA scripts; view the final screenshots before reporting done.
- Do not commit unless the user/coordinator asks.

## Guardrails

- The app is plain ES modules served by Express (`src/server.js`) and Vercel
  (`api/server.js`); there is no bundler. Don't add one.
- Dynamic HTML is built with template strings in `public/js/*.js`,
  `public/games/<id>/*.js` and must escape user text with the existing `esc()` helper.
- `public/sw.js` caches the app shell — bump `CACHE` and add new CSS/JS files.
- Uploaded/generated assets live under `public/`; icons via `scripts/gen-icons.mjs`.
- `qa/` is gitignored — screenshots are evidence, not deliverables.
