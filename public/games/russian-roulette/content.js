// Russian Roulette (Cylinder Strategy) — shared copy, rules, tips, TV slides & event formatters.
import { bulletCountFor, chamberLabel, EXTRA_OPEN_COST, EXTRA_SECRET_COST } from './engine.js';

export { bulletCountFor, chamberLabel };

export const PAYOUT_LINES = [
  { rank: '1st', pts: '+4', note: 'Last player standing — table champion' },
  { rank: '2nd', pts: '+2', note: 'Final runner-up' },
  { rank: '3rd', pts: '+1', note: 'Third-to-last eliminated' },
  { rank: 'Second-last', pts: '−1', note: 'Second player eliminated' },
  { rank: 'Last', pts: '−2', note: 'First player eliminated' },
  { rank: 'Extra moves', pts: '−1 / −2', note: 'Deducted at end of game (Open −1, Secret −2)' },
];

export function rulesSections({ playersCount } = {}) {
  const n = Math.max(3, Math.min(12, Number(playersCount) || 6));
  const b = bulletCountFor(n);
  const lastLetter = chamberLabel(n - 1);
  return [
    {
      heading: 'The circular table & chambers (A–' + lastLetter + ')',
      html: `<p>Every player privately draws a seat number <b>#1 to #${n}</b> and sits around the central revolver. The cylinder always has <b>one chamber per surviving player</b> labeled <b>A to ${lastLetter}</b>.</p>
        <ul>
          <li><b>6+ players alive:</b> <b>2 live bullets</b> are loaded (2 players eliminated per round).</li>
          <li><b>5 or fewer alive:</b> <b>1 live bullet</b> is loaded (1 player eliminated per round).</li>
          <li>At the start of each round, <b>Chamber A points at #1, B at #2</b>, and so on clockwise.</li>
        </ul>`,
    },
    {
      heading: 'Snake turns: #1 → #N, then #N → #1',
      html: `<p>Before any shot is fired, survivors take turns in order from <b>#1 to #${n}</b> and then immediately back from <b>#${n} to #1</b>.</p>
        <p>Every round, each player receives <b>1 free Open move</b> and <b>1 free Secret move</b>. On your turn, you may also spend cumulative game-night points for extra moves:</p>
        <ul>
          <li><b>Extra Open move (${EXTRA_OPEN_COST} pt):</b> Announced publicly to the room.</li>
          <li><b>Extra Secret move (${EXTRA_SECRET_COST} pts):</b> Completely silent — never announced!</li>
        </ul>
        <p>All spent points are deducted <b>only at the end of the game</b> so nobody knows who bought secret moves during play.</p>`,
    },
    {
      heading: 'The 3 cylinder moves (Open or Secret)',
      html: `<ul>
        <li><b>Peek Chambers:</b> Select <b>${b} chamber${b === 1 ? '' : 's'}</b> (${b === 2 ? '2 when 2 bullets are loaded; 1 when 1 bullet is loaded' : '1 when 1 bullet is loaded; 2 when 2 bullets are loaded'}). An <b>Open Peek</b> announces on TV which chambers you checked, while <b>ONLY your phone sees the answer</b> — so you can share the truth or bluff the room! A <b>Secret Peek</b> hides even which chambers you checked.</li>
        <li><b>Rotate Cylinder:</b> Spin the entire cylinder <b>1 notch clockwise or anticlockwise</b>, shifting which chamber points at every seat.</li>
        <li><b>Move 1 Bullet:</b> Pick any chamber and try to slide a bullet <b>1 step left or right</b> into the neighboring chamber. Open shifts announce which chambers you targeted, while only your phone sees whether a bullet actually moved.</li>
      </ul>`,
    },
    {
      heading: 'Clockwise firing & elimination',
      html: `<p>Once the #1 → #N → #1 cycle completes, the <b>Host presses Start Firing</b> and the central revolver automatically rotates clockwise from Player #1 to #N at dramatic human pace.</p>
        <ul>
          <li>Because of open and secret rotations, Chamber A may no longer point at Player #1!</li>
          <li><b>Blank (Click):</b> You survive and continue to the next round.</li>
          <li><b>Live (BANG!):</b> You are eliminated immediately.</li>
        </ul>
        <p>Survivors reload into a smaller cylinder until the final player standing wins.</p>`,
    },
    {
      heading: 'Final ranking & settlement',
      html: `<p>Ranked by last player standing, then reverse elimination order, then blank clicks survived, then seat number. Game-night payouts (<b>1st +4, 2nd +2, 3rd +1, second-last −1, last −2</b>) have all extra Open &amp; Secret move costs deducted at settlement.</p>`,
    },
  ];
}

export function renderRulesHTML(opts = {}) {
  return rulesSections(opts)
    .map((s) => `<section class="rr-rule-sec"><h3>${s.heading}</h3>${s.html}</section>`)
    .join('');
}

export function tipsCards() {
  return [
    {
      tag: 'MIND GAMES',
      title: 'Bluff your Secret Move',
      body: 'The table sees that you made a Secret Move, never whether you peeked, rotated, or slid a bullet. Let them panic over a secret peek that never moved the cylinder!',
    },
    {
      tag: 'SNAKE ORDER',
      title: 'Player #1 goes first AND last',
      body: 'Because Pass 2 reverses #N → #1, Seat #1 has the final move right before firing begins. Save your Secret Move for Pass 2 if you draw #1.',
    },
    {
      tag: 'COMBO',
      title: 'Secret Peek → Extra Secret Rotate',
      body: 'Have 2+ cumulative game points? Secretly peek your own chamber — if it is LIVE, silently buy an Extra Secret Move (2 pts) and rotate it onto your neighbor!',
    },
  ];
}

export function renderTipsHTML() {
  return tipsCards()
    .map(
      (c) => `<article class="rr-tip-card">
        <div class="rr-tip-tag">${c.tag}</div>
        <h4>${c.title}</h4>
        <p>${c.body}</p>
      </article>`,
    )
    .join('');
}

export function tvSlides() {
  return [
    {
      kicker: 'RUSSIAN ROULETTE · CYLINDER STRATEGY',
      title: 'One chamber per survivor. Outsmart the cylinder.',
      html: `<p class="rr-slide-lead">Players sit in a circle (#1 to #N) around a central revolver with chambers <b>A through N</b>. <b>6+ players: 2 bullets</b> die each round. <b>5 or fewer: 1 bullet</b> dies.</p>
        <div class="rr-slide-two">
          <div class="rr-slide-pill"><b>CLICK (BLANK)</b><span>Survive to next round</span></div>
          <div class="rr-slide-pill danger"><b>BANG (LIVE)</b><span>Eliminated immediately</span></div>
        </div>`,
    },
    {
      kicker: 'TWO-PASS SNAKE TURNS',
      title: 'Modify from #1 → #N, then #N → #1',
      html: `<ul class="rr-slide-list">
          <li><b>1 Free Open + 1 Free Secret move</b> every round.</li>
          <li><b>Peek:</b> Check 2 chambers (when 2 bullets) or 1 chamber (when 1 bullet).</li>
          <li><b>Rotate:</b> Spin the cylinder 1 notch clockwise or anticlockwise.</li>
          <li><b>Move Bullet:</b> Slide 1 bullet left or right to a neighboring chamber.</li>
        </ul>`,
    },
    {
      kicker: 'EXTRA MOVES & CLOCKWISE FIRING',
      title: 'Spend points quietly — then Host fires #1 → #N',
      html: `<p class="rr-slide-lead">Spend <b>1 game point</b> for an extra Open move (announced) or <b>2 game points</b> for an extra Secret move (silent — deducted only at game end).</p>
        <p class="rr-slide-note">When the cycle ends, the Host clicks to fire clockwise from #1 to #N. Anyone aligned with a live bullet is eliminated!</p>`,
    },
  ];
}

export function dealBlurb() {
  return 'Tap to draw your seat number (#1 to #N). Chamber A starts pointed at #1, B at #2, and turns run #1 → #N → #1.';
}

export function publicEventMeta(ev) {
  if (!ev) return null;
  switch (ev.type) {
    case 'round_started':
      return {
        tone: 'brass',
        badge: `RD ${ev.round}`,
        title: `Loaded ${ev.bullets} bullet${ev.bullets === 1 ? '' : 's'} in ${ev.chambers} chambers`,
        sub: `Pass 1 (#1 → #${ev.chambers}) opens with #${ev.starterNumber} ${ev.starterName}`,
      };
    case 'open_peek': {
      const labels = (ev.chambers || (ev.results || []).map((r) => r.label)).join(' & ');
      return {
        tone: 'sky',
        badge: 'OPEN PEEK',
        title: `#${ev.actorNumber} ${ev.actorName} checked Chamber ${labels}`,
        sub: 'Result sent privately to their phone',
      };
    }
    case 'open_rotate':
      return {
        tone: 'brass',
        badge: 'OPEN SPIN',
        title: `#${ev.actorNumber} ${ev.actorName} rotated 1 step ${ev.direction === 'cw' ? 'clockwise ↻' : 'anticlockwise ↺'}`,
        sub: 'Cylinder alignment shifted publicly',
      };
    case 'open_move_bullet':
      return {
        tone: 'brass',
        badge: 'OPEN SHIFT',
        title: `#${ev.actorNumber} ${ev.actorName} shifted ${ev.fromLabel} → ${ev.toLabel}`,
        sub: 'Outcome sent privately to their phone',
      };
    case 'secret_move':
      return {
        tone: 'secret',
        badge: 'SECRET',
        title: `#${ev.actorNumber} ${ev.actorName} made a secret move`,
        sub: 'Peek, rotate, or bullet shift — hidden from the table',
      };
    case 'extra_open_bought':
      return {
        tone: 'brass',
        badge: '+OPEN',
        title: `#${ev.actorNumber} ${ev.actorName} bought +1 OPEN move`,
        sub: `Costs ${ev.cost} game point (deducted at settlement)`,
      };
    case 'turn_skipped':
      return {
        tone: 'sky',
        badge: 'PASS',
        title: `#${ev.actorNumber} ${ev.actorName} passed their turn`,
        sub: ev.timeout ? 'Turn timer ran out' : 'No move taken',
      };
    case 'firing_started':
      return {
        tone: 'crimson',
        badge: 'LOCKED',
        title: 'Modifications locked — Ready to fire!',
        sub: `Host presses Start Firing to rotate & fire clockwise from #${ev.firstTargetNumber} ${ev.firstTargetName}`,
      };
    case 'firing_aim':
      return {
        tone: 'crimson',
        badge: 'AIMING',
        title: `Revolver rotating onto #${ev.actorNumber} ${ev.actorName}`,
        sub: `Chamber ${ev.chamberLabel} locked (${ev.shotNum}/${ev.shotTotal})…`,
      };
    case 'shot_blank':
      return {
        tone: 'mint',
        badge: 'CLICK',
        title: `#${ev.actorNumber} ${ev.actorName} survived!`,
        sub: `Chamber ${ev.chamberLabel} was BLANK`,
      };
    case 'shot_live':
      return {
        tone: 'crimson',
        badge: 'BANG!',
        title: `#${ev.actorNumber} ${ev.actorName} eliminated`,
        sub: `Chamber ${ev.chamberLabel} held a LIVE bullet · ${ev.aliveRemaining} left`,
      };
    case 'round_ended':
      return {
        tone: 'brass',
        badge: 'RELOAD',
        title: `Round ${ev.round} complete`,
        sub: `${ev.survivors} survivor${ev.survivors === 1 ? '' : 's'} advance (${ev.nextBullets} bullet${ev.nextBullets === 1 ? '' : 's'} next)`,
      };
    case 'game_over':
      return {
        tone: 'brass',
        badge: 'WIN',
        title: `${ev.winnerName} wins!`,
        sub: `Last survivor after ${ev.round} round${ev.round === 1 ? '' : 's'}`,
      };
    default:
      return null;
  }
}
