// Equation High-Low — copy, SVG icons, card helpers, rules & TV briefing slides.
import { esc } from '/js/shared/util.js';
import { opSymbol, formatNumber } from './engine.js';

export const COLOR_META = {
  gold: { label: 'GOLD', rank: 4, short: 'G' },
  silver: { label: 'SILVER', rank: 3, short: 'S' },
  bronze: { label: 'BRONZE', rank: 2, short: 'B' },
  dirt: { label: 'DIRT', rank: 1, short: 'D' },
};

export const ICONS = {
  brand:
    '<svg viewBox="0 0 48 48" fill="none" aria-hidden="true"><rect x="6" y="8" width="22" height="30" rx="4" stroke="currentColor" stroke-width="2.6"/><rect x="20" y="10" width="22" height="30" rx="4" fill="#161412" stroke="currentColor" stroke-width="2.6"/><path d="M26 21h10M31 16v10M26 32h10" stroke="currentColor" stroke-width="2.5" stroke-linecap="round"/></svg>',
  chip:
    '<svg class="ehl-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true"><circle cx="12" cy="12" r="9" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="5" stroke="currentColor" stroke-width="1.6" stroke-dasharray="2.2 2.2"/></svg>',
  lock:
    '<svg class="ehl-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true"><rect x="5" y="11" width="14" height="9" rx="2.2" fill="currentColor"/><path d="M8.2 11V8.2a3.8 3.8 0 0 1 7.6 0V11" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  up: '<svg class="ehl-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 5l7 7h-4.5v7h-5v-7H5l7-7z" fill="currentColor"/></svg>',
  down: '<svg class="ehl-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M12 19l-7-7h4.5V5h5v7H19l-7 7z" fill="currentColor"/></svg>',
  swing:
    '<svg class="ehl-svg" viewBox="0 0 24 24" fill="none" aria-hidden="true"><path d="M7 4l4 4H8.5v8H11l-4 4-4-4h2.5V8H3l4-4zm10 0l4 4h-2.5v8H21l-4 4-4-4h2.5V8H13l4-4z" fill="currentColor"/></svg>',
};

export function cardHTML(card, { size = 'md', showHiddenBadge = false, selected = false, used = false, sqrt = false, interactive = false } = {}) {
  if (!card) return '';
  if (card.hidden && card.value === undefined) {
    return `<span class="ehl-card is-back is-${size}" aria-label="Hidden card">
      <span class="ehl-card-back-mark">?</span>
      <span class="ehl-card-tier">HIDDEN</span>
    </span>`;
  }
  const tier = COLOR_META[card.color] || COLOR_META.dirt;
  const tag = interactive ? 'button' : 'span';
  const attrs = interactive ? `type="button" data-card-id="${esc(card.id)}"` : '';
  const cls = [
    'ehl-card',
    `is-${card.color || 'dirt'}`,
    `is-${size}`,
    card.hidden ? 'is-secret' : '',
    selected ? 'is-selected' : '',
    used ? 'is-used' : '',
    sqrt ? 'has-sqrt' : '',
  ]
    .filter(Boolean)
    .join(' ');
  return `<${tag} class="${cls}" ${attrs}>
    ${sqrt ? '<span class="ehl-card-sqrt">√</span>' : ''}
    ${showHiddenBadge && card.hidden ? '<span class="ehl-card-eye">SECRET</span>' : ''}
    <span class="ehl-card-val">${esc(card.value)}</span>
    <span class="ehl-card-tier">${esc(tier.label)}</span>
  </${tag}>`;
}

export function eventLine(ev) {
  if (!ev) return null;
  switch (ev.type) {
    case 'hand_started':
      return { tag: `HAND ${ev.hand}`, tone: 'spot', text: `Hand ${ev.hand}/${ev.totalHands} dealt · Pot ${ev.pot} chips (Dealer: ${ev.dealerName}).` };
    case 'special_drawn':
      return { tag: 'MODIFIER', tone: 'sky', text: `${ev.playerName} drew ${ev.special === 'mul' ? '× Multiply' : '√ Square Root'}!` };
    case 'bet_action':
      if (ev.action === 'fold') return { tag: 'FOLD', tone: 'flame', text: `${ev.playerName} folded.` };
      if (ev.action === 'check') return { tag: 'CHECK', tone: 'paper', text: `${ev.playerName} checked.` };
      if (ev.action === 'all_in') return { tag: 'ALL-IN', tone: 'flame', text: `${ev.playerName} went ALL-IN (${ev.amount} · Pot ${ev.pot}).` };
      if (ev.action === 'call') return { tag: 'CALL', tone: 'sky', text: `${ev.playerName} called ${ev.amount} (Pot ${ev.pot}).` };
      return {
        tag: ev.action === 'bet' ? 'BET' : 'RAISE',
        tone: 'spot',
        text: `${ev.playerName} ${ev.action === 'bet' ? 'bet' : 'raised'} to ${ev.currentBet} (Pot ${ev.pot}).`,
      };
    case 'street2_dealt':
      return { tag: 'DEAL', tone: 'mint', text: `2 more open cards dealt to every contender · Final betting round!` };
    case 'build_opened':
      return { tag: 'BUILD', tone: 'spot', text: `All bets locked — ${ev.contenders} players building secret formulas (${ev.seconds}s).` };
    case 'equation_locked':
      return { tag: 'LOCKED', tone: 'mint', text: `${ev.playerName} locked in their equation (${ev.lockedCount}/${ev.totalContenders}).` };
    case 'hand_resolved':
      if (ev.reason === 'fold') return { tag: 'POT WON', tone: 'mint', text: `${ev.winnerName} took ${ev.pot} chips (table folded).` };
      if (ev.reason === 'swing') return { tag: 'SWING SWEEP', tone: 'spot', text: `${(ev.swingWinners || []).join(', ')} swept ALL ${ev.pot} chips!` };
      return {
        tag: 'SHOWDOWN',
        tone: 'mint',
        text: `Pot ${ev.pot} · High (20): ${(ev.highWinners || []).join(', ') || '—'} · Low (1): ${(ev.lowWinners || []).join(', ') || '—'}.`,
      };
    case 'player_busted':
      return { tag: 'BUSTED', tone: 'flame', text: `${ev.playerName} ran out of chips.` };
    case 'game_over':
      return { tag: 'GAME OVER', tone: 'mint', text: `${ev.winnerName} wins Equation High-Low!` };
    default:
      return null;
  }
}

export function rulesSections() {
  return [
    {
      heading: 'The idea',
      html: `<p><b>Equation High-Low</b> is a math-poker showdown inspired by <i>The Devil’s Plan</i>. Every hand, you receive <b>4 number cards</b> (1 hidden on your phone, 3 face-up on TV) and <b>math operators</b>. Bet poker-style across two streets, then secretly arrange your cards into an equation targeting <b>HIGH (closest to 20)</b>, <b>LOW (closest to 1)</b>, or <b>SWING (both!)</b>.</p>`,
    },
    {
      heading: 'Cards, colors & special modifiers',
      html: `<ul>
        <li><b>Number cards (0–10)</b> come in 4 tie-break color tiers: <b>Gold</b> (highest) &gt; <b>Silver</b> &gt; <b>Bronze</b> &gt; <b>Dirt</b> (lowest).</li>
        <li><b>Base operators:</b> every player starts each hand with <b>+</b>, <b>−</b>, and <b>÷</b>.</li>
        <li><b>Special draws:</b> when face-up cards are dealt, drawing <b>× (Multiply)</b> adds multiplication to your operator pool, and drawing <b>√ (Square Root)</b> lets you optionally apply √ to any single number card (e.g. √9 = 3). You immediately draw a replacement number card so everyone always holds 4 numbers.</li>
      </ul>`,
    },
    {
      heading: 'Betting streets (Check / Call / Raise / Fold)',
      html: `<ul>
        <li>Every active player posts a <b>1-chip ante</b> to start the hand and receives <b>1 Hidden + 1 Open</b> card.</li>
        <li><b>Street 1 Betting:</b> clockwise from the Dealer’s left — Check, Bet/Raise, Call, or Fold.</li>
        <li><b>Street 2 Deal &amp; Final Betting:</b> every contender receives <b>2 more Open cards</b> (4 numbers total), followed by the final betting round.</li>
        <li>If everyone else folds, the last player standing immediately wins the entire pot without revealing their hidden card.</li>
      </ul>`,
    },
    {
      heading: 'Building your equation & Order of Operations',
      html: `<ul>
        <li>Use all <b>4 number cards</b> once each and <b>3 distinct operators</b> between them: <code>N1 op1 N2 op2 N3 op3 N4</code>.</li>
        <li>Standard <b>order of operations</b> applies: <b>×</b> and <b>÷</b> are evaluated left-to-right before <b>+</b> and <b>−</b>. Division by zero is not allowed.</li>
        <li>If you hold <b>√</b>, tap any one number slot to apply √ to that card first.</li>
      </ul>`,
    },
    {
      heading: 'High (20), Low (1) & Swing',
      html: `<ul>
        <li><b>HIGH (20):</b> compete for the closest value to <b>20</b> — wins the High half (50%) of the pot.</li>
        <li><b>LOW (1):</b> compete for the closest value to <b>1</b> — wins the Low half (50%) of the pot.</li>
        <li><b>SWING (High + Low):</b> build <b>two separate equations</b> from your same 4 cards — one for 20 and one for 1. Win <b>both</b> sides to sweep <b>100% of the pot</b>; miss even one side and you win <b>0</b>!</li>
        <li><b>Ties:</b> broken first by smaller distance to target, then by card color hierarchy (<b>Gold &gt; Silver &gt; Bronze &gt; Dirt</b>), then split evenly. Odd split chips carry into the next hand’s pot.</li>
      </ul>`,
    },
    {
      heading: 'Final ranking & game-night points',
      html: `<p>After all hands finish (or only 1 player has chips left), players rank by <b>final chip count</b>.</p>
        <div class="ehl-pay-table">
          <div><span>1st place</span><b>+4</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
          <div><span>Everyone else</span><b>0</b></div>
        </div>`,
    },
  ];
}

export function renderRulesHTML() {
  return `<div class="rules-doc ehl-rules-doc">${rulesSections()
    .map((s) => `<details class="rule-sec" open><summary>${s.heading}</summary><div class="rule-body">${s.html}</div></details>`)
    .join('')}</div>`;
}

export function tvSlides() {
  return [
    {
      kicker: 'EQUATION HIGH-LOW · THE PREMISE',
      title: 'Math meets poker. Closest to 20 or 1 wins.',
      html: `<p class="ehl-slide-lead">Every player gets <b>1 hidden number card</b> and <b>3 open number cards (0–10)</b> plus math operators (<b>+ − ÷</b>, and rare <b>×</b> or <b>√</b> draws).</p>
        <div class="ehl-slide-three">
          <div class="ehl-slide-pill"><b>HIGH · 20</b><span>Closest to 20 wins 50% of the pot</span></div>
          <div class="ehl-slide-pill"><b>LOW · 1</b><span>Closest to 1 wins 50% of the pot</span></div>
          <div class="ehl-slide-pill is-gold"><b>SWING · BOTH</b><span>Build two equations from your 4 cards — win BOTH to take 100%, or win 0!</span></div>
        </div>`,
    },
    {
      kicker: 'TWO STREETS OF POKER',
      title: 'Read the open cards. Bet your edge.',
      html: `<ul class="ehl-slide-list">
        <li><b>Street 1:</b> 1-chip ante → 1 Hidden card + 1 Open card → Check, Bet/Raise, Call, or Fold.</li>
        <li><b>Street 2:</b> 2 more Open cards dealt (plus any public <b>×</b> or <b>√</b> modifiers) → Final betting round.</li>
        <li><b>Showdown Build:</b> remaining contenders secretly arrange their 4 cards + 3 operators (standard order of operations: <b>× ÷</b> before <b>+ −</b>) and lock in <b>HIGH</b>, <b>LOW</b>, or <b>SWING</b>.</li>
      </ul>`,
    },
    {
      kicker: 'COLOR HIERARCHY & PAYOUT',
      title: 'Gold beats Silver beats Bronze beats Dirt',
      html: `<p class="ehl-slide-lead">Exact numerical ties break by card color tier (<b>Gold &gt; Silver &gt; Bronze &gt; Dirt</b>). Final chip standings award game-night points:</p>
        <div class="ehl-slide-table">
          <div><span>1st place</span><b>+4 pts</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
        </div>`,
    },
  ];
}

export { opSymbol, formatNumber };
