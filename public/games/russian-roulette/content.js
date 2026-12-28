// Russian Roulette — shared copy, rules, private strategy tips, TV slides & log helpers.
import { bulletCountFor } from './engine.js';

export { bulletCountFor };

export const PAYOUT_LINES = [
  { rank: '1st', pts: '+4', note: 'Last player standing — table champion' },
  { rank: '2nd', pts: '+2', note: 'Final runner-up' },
  { rank: '3rd', pts: '+1', note: 'Third-to-last eliminated' },
  { rank: 'Second-last', pts: '−1', note: 'Second player eliminated' },
  { rank: 'Last', pts: '−2', note: 'First player eliminated' },
  { rank: 'Everyone else', pts: '0', note: '' },
];

export function bulletScalingExamples() {
  return [6, 7, 8, 9, 10, 12].map((n) => {
    const b = bulletCountFor(n);
    const pct = Math.round((b / n) * 100);
    return { players: n, bullets: b, pct };
  });
}

export function rulesSections({ playersCount } = {}) {
  const n = Number(playersCount) >= 6 ? Number(playersCount) : 8;
  const b = bulletCountFor(n);
  const pct = Math.round((b / n) * 100);
  return [
    {
      heading: 'The table & cylinder',
      html: `<p>Every round loads a fresh revolver cylinder with <b>one chamber per surviving player</b> and roughly <b>33% live rounds</b> (for ${n} players, that is <b>${b} live rounds in ${n} chambers — ${pct}%</b>).</p>
        <p>Before Round 1, every player privately draws a <b>seat number (1 to N)</b> on their phone. Turns move clockwise in seat order, and the starting shooter rotates clockwise each new round.</p>`,
    },
    {
      heading: 'On your turn',
      html: `<ul>
        <li><b>Pull Trigger:</b> Fire the current chamber.
          <ul>
            <li><b>Blank (Click):</b> You survive, earn <b>+1 Nerve Point</b>, and the revolver moves clockwise to the next alive player.</li>
            <li><b>Live (BANG!):</b> You are <b>eliminated immediately</b>.</li>
          </ul>
        </li>
        <li>If your turn timer hits <b>0:00</b>, the trigger pulls automatically — stalled phones never freeze the table.</li>
      </ul>`,
    },
    {
      heading: 'Tactical tokens (1× each per game)',
      html: `<p>In <b>Tactical Mode</b>, every player starts with three single-use tokens for the entire game:</p>
        <ul>
          <li><b>Peek (Secret):</b> Privately inspect the current chamber (<b>LIVE</b> or <b>BLANK</b>) on your phone. The TV shows only a faint anonymous alert — nobody knows who peeked or what they saw. Does not end your turn.</li>
          <li><b>Spin (Public):</b> Re-shuffle all remaining unfired chambers in place. Clears any peek; does not end your turn.</li>
          <li><b>Pass (Public):</b> Immediately hand the loaded revolver to the next alive player clockwise without pulling.</li>
        </ul>
        <p>In <b>Classic Mode</b>, tactical tokens are off — it is pure nerve and Pull Trigger only.</p>`,
    },
    {
      heading: 'Rounds & reloading',
      html: `<ul>
        <li>A round ends as soon as <b>every live round</b> in the current cylinder has been fired (or all chambers are spent).</li>
        <li>Between rounds, the game pauses so the room can breathe. The <b>Host starts the next round</b>, reloading a smaller cylinder scaled to the survivors (e.g. 4 alive → 1 live in 4; 2 alive → 1 live in 2).</li>
        <li>When only <b>one survivor</b> remains, the game ends immediately.</li>
      </ul>`,
    },
    {
      heading: 'Ranking & game-night points',
      html: `<p>Final ranking: <b>last player standing</b> 1st, then eliminated players in <b>reverse elimination order</b>. Any ties are broken by <b>Nerve Points</b> (blanks survived), then lower seat number.</p>
        <p>Payouts: <b>1st +4</b>, <b>2nd +2</b>, <b>3rd +1</b>, <b>second-last −1</b>, <b>last −2</b>; everyone else <b>0</b>.</p>`,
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
      tag: 'COMBO',
      title: 'The Peek → Pass trap',
      body: 'Peek costs nothing publicly except a faint anonymous TV alert. If you spot a LIVE round, Pass immediately — the next seat inherits a loaded chamber unless they burn their Spin.',
    },
    {
      tag: 'DEFENSE',
      title: 'Save Spin for a hostile Pass',
      body: 'If the player on your right suddenly passes the revolver to you, assume the chamber is live. Spend your Spin to scramble the remaining chambers back to normal odds before pulling.',
    },
    {
      tag: 'TABLE TALK',
      title: 'Whisper & bluff out loud',
      body: 'There is no in-app chat. Talk across the living room — announce a fake peek, dare your neighbor to pull, or force someone to burn their Pass early in Round 1.',
    },
    {
      tag: 'PRIVACY',
      title: 'Shield your Peek screen',
      body: 'When you Peek, tap the result card immediately to mask it so neighbors cannot read LIVE or BLANK off your phone.',
    },
    {
      tag: 'TIEBREAKS',
      title: 'Nerve Points matter',
      body: 'Every blank you survive earns +1 Nerve Point. When multiple players fall or survive evenly, higher Nerve breaks ties — taking a safe peeked Blank is free Nerve.',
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
      kicker: 'RUSSIAN ROULETTE · HIGH-TENSION ELIMINATION',
      title: 'One cylinder. ~33% live rounds. Last standing wins.',
      html: `<p class="rr-slide-lead">Every round loads a revolver with <b>one chamber per surviving player</b> and roughly a third of them live — 2 in 6, 3 in 9, 4 in 12.</p>
        <div class="rr-slide-two">
          <div class="rr-slide-pill"><b>CLICK (BLANK)</b><span>Survive + earn 1 Nerve Point</span></div>
          <div class="rr-slide-pill danger"><b>BANG (LIVE)</b><span>Immediate elimination</span></div>
        </div>
        <p class="rr-slide-note">Eyes up on the TV cylinder. Secrets stay down on your phone.</p>`,
    },
    {
      kicker: 'SEATING & ROTATION',
      title: 'Draw your seat. Clockwise on the trigger.',
      html: `<ul class="rr-slide-list">
          <li><b>Private seat draw:</b> Every player taps their phone to claim Seat 1 through N.</li>
          <li><b>Clockwise turns:</b> After a blank click, the revolver passes to the next alive seat.</li>
          <li><b>Rotating opener:</b> Each new round starts one alive seat further clockwise — Seat #1 does not always shoot first.</li>
          <li><b>No stalling:</b> If a turn clock hits 0:00, the trigger pulls automatically.</li>
        </ul>`,
    },
    {
      kicker: 'TACTICAL MODE · ONCE PER GAME EACH',
      title: 'Peek in secret. Spin in public. Pass the chamber.',
      html: `<div class="rr-slide-three">
          <div class="rr-slide-pill"><b>PEEK 1×</b><span>Privately see LIVE or BLANK on your phone (anonymous TV alert)</span></div>
          <div class="rr-slide-pill"><b>SPIN 1×</b><span>Shuffle all remaining unfired chambers publicly</span></div>
          <div class="rr-slide-pill danger"><b>PASS 1×</b><span>Hand the loaded chamber directly to the next seat</span></div>
        </div>
        <p class="rr-slide-note">Use tokens carefully — you only get one of each for the entire match.</p>`,
    },
    {
      kicker: 'RELOADING ROUNDS',
      title: 'When the bullets are spent, survivors reload.',
      html: `<p class="rr-slide-lead">As soon as every live round in the cylinder has fired, the round ends immediately. The Host loads the next round with a tighter cylinder.</p>
        <div class="rr-slide-table">
          <div><span>6 alive</span><b>2 live / 6 (33%)</b></div>
          <div><span>4 alive</span><b>1 live / 4 (25%)</b></div>
          <div><span>3 alive</span><b>1 live / 3 (33%)</b></div>
          <div><span>2 alive</span><b>1 live / 2 (50%)</b></div>
        </div>`,
    },
    {
      kicker: 'FINAL PAYOUT',
      title: 'Survive longest. Bank Nerve Points.',
      html: `<p class="rr-slide-lead">Ranked by last player standing, then reverse elimination order, then Nerve Points, then seat number.</p>
        <div class="rr-slide-table">
          <div><span>1st place</span><b>+4 game points</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
          <div><span>Everyone else</span><b>0</b></div>
        </div>`,
    },
  ];
}

export function dealBlurb() {
  return 'Tap to draw your seat number (1 to N). Seats set the clockwise turn order around the cylinder and break final ties.';
}

export function publicEventMeta(ev) {
  if (!ev) return null;
  switch (ev.type) {
    case 'round_started':
      return {
        tone: 'brass',
        badge: `RD ${ev.round}`,
        title: `Cylinder loaded · ${ev.bullets} live / ${ev.chambers}`,
        sub: `#${ev.starterNumber} ${ev.starterName} opens (${ev.oddsPercent ?? Math.round((ev.bullets / Math.max(1, ev.chambers)) * 100)}% odds)`,
      };
    case 'shot_blank':
      return {
        tone: 'mint',
        badge: 'CLICK',
        title: `#${ev.actorNumber} ${ev.actorName} survived`,
        sub: `Blank chamber · +1 Nerve (${ev.nerve} total)${ev.auto ? ' · auto-pull' : ''}`,
      };
    case 'shot_live':
      return {
        tone: 'crimson',
        badge: 'BANG',
        title: `#${ev.actorNumber} ${ev.actorName} eliminated`,
        sub: `Live round · ${ev.aliveRemaining} survivor${ev.aliveRemaining === 1 ? '' : 's'} left${ev.auto ? ' · auto-pull' : ''}`,
      };
    case 'cylinder_spun':
      return {
        tone: 'sky',
        badge: 'SPIN',
        title: `#${ev.actorNumber} ${ev.actorName} spun the cylinder`,
        sub: `${ev.remainingBullets} live in ${ev.remainingChambers} remaining chambers`,
      };
    case 'gun_passed':
      return {
        tone: 'brass',
        badge: 'PASS',
        title: `#${ev.fromNumber} ${ev.fromName} → #${ev.toNumber} ${ev.toName}`,
        sub: 'Revolver passed clockwise without firing',
      };
    case 'secret_action':
      return {
        tone: 'secret',
        badge: 'PEEK',
        title: 'Secret chamber check',
        sub: ev.text || 'Someone secretly checked the chamber…',
      };
    case 'round_ended':
      return {
        tone: 'brass',
        badge: 'RELOAD',
        title: `Round ${ev.round} complete`,
        sub: `${ev.survivors} survivor${ev.survivors === 1 ? '' : 's'} advance · waiting for host`,
      };
    case 'player_excluded':
      return {
        tone: 'crimson',
        badge: 'OUT',
        title: `#${ev.actorNumber} ${ev.actorName} removed`,
        sub: 'Excluded from the table by host',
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
