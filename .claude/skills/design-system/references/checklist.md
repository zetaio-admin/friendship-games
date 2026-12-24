# Critique checklist

Run this after every design change and before calling it done. Pair it with the
`web-design-guidelines` skill for the exhaustive rule pass; this list is the
project-specific must-pass.

## Information density & progressive disclosure (first pass)

User feedback: pages were overwhelming. Keep every screen simple; make subsequent
information easy to find, not shown up front.

- [ ] **One dominant thing per screen**: the current stage + what to do right now
      (phone), or what just happened / what's next (TV), is unmistakably the hero.
- [ ] **Phone**: count the information blocks. Target = 1 hero + **at most 2–3 small
      supporting chips/rows**. If you count more, move the rest behind a tab,
      `<details>` fold, sheet or the rules overlay.
- [ ] **TV**: one focal area + **at most 1–2 supporting rails** (e.g. 3 stat chips +
      last 3 announcements). No walls of panels, legends, tickers or duplicate stats.
      Reads at a glance from a couch at 1920×1080.
- [ ] **No paragraphs on play screens**: one short instruction/status line max. Role
      descriptions, rules, tips, schedules and full breakdowns live in `My card` /
      rules sheet / standings sheet / folds.
- [ ] **Stage awareness**: stage name + step X of Y visible on every phone and TV
      screen; "what to do now" line; progress (locked/choosing names where known);
      timer state (running / paused / urgent / waiting for host).
- [ ] **Stage changes are loud**: TV reveal/slam + sound; phone stage bar updates,
      sound + haptic, flash/alert card. Public events (elimination, cure, round
      result, checkpoint, infected count) alert on the TV **and** every phone.
- [ ] **Elimination drama**: flame Big Reveal with solid red top bar, frame flash,
      shake, boom sting; personal overlay for the eliminated player, public alert card
      on every other phone.
- [ ] **Big Reveal is one shared component** (`bigReveal` + `.big-reveal`) used for
      every announcement in every game — no bespoke reveal cards per game.
- [ ] Secondary info is still reachable in **≤1 tap** (fold summary, tab, sheet,
      rules overlay, corner `?`) and keyboard reachable.
- [ ] Copy is minimal: short labels, no repeated explanations, no lorem, no filler.

## Accessibility

- [ ] Every button, link, input, summary and `[role=button]` shows the global
      `:focus-visible` outline (`2.5px solid var(--spot)`, offset 3px) — inputs get an
      accent border + ring.
- [ ] Text contrast ≥4.5:1 body, ≥3:1 large (≥24px or ≥18.66px bold) — check
      `--muted` on `--ink-2`, `--dim` labels, `--danger-text` / `--warn-text` on ink,
      `--on-gold` on `--spot` / `--flame` / `--mint` / `--sky`, `#5d6678` on light
      stock. Dead/eliminated TV medallions are intentionally very faint.
- [ ] UI borders/icons carrying meaning are ≥3:1; score bands never rely on colour
      alone (number/% always shown).
- [ ] Keyboard order matches visual order; sheets/folds/rules overlays close on
      Escape or focusable close; alerts reachable/dismissible (`[data-dismiss-alert]`,
      auto-dismiss timer, tap).
- [ ] Every animation and transition is disabled under `prefers-reduced-motion:
      reduce` (global kit rule; JS particles/landing guards; `.fx-confetti` hidden).
- [ ] Phone tap targets ≥44×44px (primary buttons 48–56px); spacing ≥8px.
- [ ] Inputs have labels; clue/name inputs ≥16px (no iOS zoom); errors associated
      and not colour-only.
- [ ] Decorative SVG/canvas `aria-hidden="true"`; alerts/result/live regions use
      `aria-live` / `role="alertdialog"` where appropriate.
- [ ] Page has one `<h1>`; headings descend; 200% zoom / 320px keeps content.
- [ ] **Text-transform**: authored case preserved on QA-asserted strings
      (`innerText` reflects CSS transform) — result lines, headings, role names.

## Layout and responsiveness

- [ ] Landing `/`: 1440×900, 768×1024, 390×844, 320×568 — Midnight Studio palette
      (`landing.css`); shelf hooks `#game-shelf`, `.shelf-card h3` intact.
- [ ] Phone: 390×844 and 320×568 with 12 players and a 20-char name — rows ellipsize,
      stage stepper fits (3–5 steps), no horizontal scroll, no overlap with fixed
      bottom nav or safe areas; hero + ≤3 supporting blocks visible above the fold.
- [ ] TV: 1920×1080 and 1366×768 — deal, dashboard, final fit without scroll; header
      reserves ~9.6rem right padding for `.tv-corner` (no overlap with timer);
      focal panel and rail aligned; no truncated names on roster tiles.
- [ ] Host: 1320×940, 920×900, 520×800 — `.layout` collapses at 920px; primary game
      controls visible without scrolling at 1320×940.
- [ ] Admin: 1320×940, 720×900 — KPI `.stat-row` 4→2; sessions list wraps its
      numbers; session drawer + log modal open/close with Escape and focus return; no
      horizontal overflow on any tab.
- [ ] Text never clips inside fixed-height controls; long strings wrap or ellipsize.

## States

- [ ] default / hover / active / focus-visible / disabled for every control.
- [ ] loading/busy state for async actions (join, create, start, save, draw, lock).
- [ ] empty states for every list (players, feed, history, keys, users, games).
- [ ] error states for every form and socket failure path (`.form-error`, toast).
- [ ] paused / urgent / ended timer states; waiting-for-host banner + idle `--:--`.
- [ ] champion / leader / "you" highlights on ranking rows; void/win kept chips.
- [ ] TV sound hint, corner controls, rules overlay open/close, reveal queue skip.
- [ ] Alert queue: one Big Reveal at a time, auto-dismiss, tap dismiss, paused while
      a sheet is open, never replays history on rejoin/refresh.

## Consistency

- [ ] No hex/rgba values outside `:root` except documented ink/paper text colours and
      `--rc` role colours from game data.
- [ ] No new fonts, icons, CDN links or npm UI packages; game CSS uses `.hw-`/`.v-`/
      `.ro-` prefixes and never restyles shared kit classes.
- [ ] Existing component classes reused (`.card`, `.btn`, `.sheet`, `.big-reveal`,
      `.steps`, `.tv-reveal`, `.fold`).
- [ ] Radii, hairline borders, soft elevation, fonts (display weight 800) and
      motion come from `tokens.md` ranges; no gold/yellow, hazard stripes, halftone,
      marquees, bulb rows, rotated cards, hard-offset shadows or text-shadows.
- [ ] Colour roles: spot = action/value, flame = danger/elimination, mint =
      cure/success, sky = info/pairs, paper = neutral; one primary action per screen.
- [ ] Legacy surfaces (`landing.css`, `dash.css`) use the same Midnight Studio
      palette/type as the game surfaces; host dashboard stays decluttered (action log
      behind the topbar button; no roster/standings cards on the phone waiting room).

## Motion and performance

- [ ] One signature motion moment per screen (Big Reveal slam, elimination shake +
      flash, confetti podium); routine state changes ≤250ms.
- [ ] Animate only `transform` and `opacity`; no animating layout properties.
- [ ] No external network requests on page load (fonts, images, scripts) beyond the
      vendored Socket.IO client; sounds are procedural Web Audio.
- [ ] No layout shift when dynamic content arrives (reserve space; alerts overlay).
- [ ] TV canvas/particles cheap and static under reduced motion; no polling spam.

## Sound & alerts

- [ ] Phone audio unlocks on first gesture (never throws before unlock); mute toggle
      on every phone screen; preference persists (`fg_sound_muted`); TV mute via
      corner button / M.
- [ ] Distinct cues for: round start, stage slam, lock-in, reveal, elimination (TV
      boom + shake; phone alert + vibration), cure progress/complete, checkpoint,
      win/lose, urgent tick.
- [ ] Phone alerts fire for elimination / cure / round result / checkpoint even for
      tabs left open; eliminated player gets the personal overlay.

## Copy

- [ ] Sentence case in body; display headings uppercase only when authored; verb-led
      buttons (1–3 words).
- [ ] One instruction line per stage; no explanatory paragraphs on play screens.
- [ ] Empty states say what will appear and what to do next.
- [ ] Errors say what happened and the next step; no raw stack traces or codes alone.

## Evidence

- [ ] `npm test` (105+) passes.
- [ ] `npm run qa`, `npm run qa:remove-one`, `npm run qa:hidden-word`, `npm run qa:bench`,
      `npm run qa:log` pass with no console/page errors.
- [ ] `npm run qa:redesign` produces `qa/redesign/*.png`; the changed screens were
      viewed at TV 1920 + 1366 and phone 390 + 320 and compared against the rule
      above (block count / focal area).
- [ ] `web-design-guidelines` audit run over changed files; findings fixed or noted.
- [ ] `references/*.md` and `SKILL.md` debt list updated if a decision was canonical.
