// Time Auction — copy, rules, gemstone-token art and slides shared by phone + TV.
import { formatBid, formatClock, GEM_TYPES, GEM_TYPE_ORDER, TOKEN_CATALOG } from './engine.js';

export { formatBid, formatClock, GEM_TYPES, GEM_TYPE_ORDER, TOKEN_CATALOG };

/** Precise remaining-time label for reveals: 299200 → "4:59.2" (mm:ss.t). */
export function formatRemaining(ms) {
  const n = Math.max(0, Math.round(Number(ms) || 0));
  const m = Math.floor(n / 60000);
  const sec = Math.floor((n % 60000) / 1000);
  const tenth = Math.floor((n % 1000) / 100);
  return `${m}:${String(sec).padStart(2, '0')}.${tenth}`;
}

export const GEM_COLORS = Object.freeze({
  bronze:  { main: '#D48446', dark: '#6E3812', light: '#F7C69C', rim: '#A35822', text: '#2B1304', label: 'BRONZE' },
  silver:  { main: '#CBD5E1', dark: '#475569', light: '#F8FAFC', rim: '#94A3B8', text: '#0F172A', label: 'SILVER' },
  emerald: { main: '#34D399', dark: '#065F46', light: '#A7F3D0', rim: '#059669', text: '#03291E', label: 'EMERALD' },
  gold:    { main: '#FBBF24', dark: '#92400E', light: '#FEF08A', rim: '#D97706', text: '#351A03', label: 'GOLD' },
  diamond: { main: '#7DD3FC', dark: '#075985', light: '#F0F9FF', rim: '#38BDF8', text: '#06283D', label: 'DIAMOND' },
});

/**
 * Animated colored auction coin (Bronze, Silver, Emerald, Gold, Diamond)
 * with the karat stamped boldly right in the center of the coin face.
 */
export function coinHTML(token, { size = 'stage', animated = true } = {}) {
  const type = token?.type || 'diamond';
  const karat = Math.max(1, Math.trunc(Number(token?.karat) || 1));
  const tone = GEM_COLORS[type] || GEM_COLORS.diamond;
  const uid = `taCoin_${type}_${karat}_${size}`;
  return `<div class="ta-coin is-${size} type-${type}${animated ? ' is-anim' : ''}" style="--coin-main:${tone.main};--coin-hi:${tone.light};--coin-dark:${tone.dark};--coin-rim:${tone.rim};--coin-ink:${tone.text}" aria-hidden="true">
    <div class="ta-coin-disc">
      <svg class="ta-coin-svg" viewBox="0 0 120 120" focusable="false">
        <defs>
          <radialGradient id="${uid}_face" cx="34%" cy="28%" r="72%">
            <stop offset="0%" stop-color="${tone.light}"/>
            <stop offset="46%" stop-color="${tone.main}"/>
            <stop offset="100%" stop-color="${tone.dark}"/>
          </radialGradient>
          <linearGradient id="${uid}_rim" x1="0%" y1="0%" x2="100%" y2="100%">
            <stop offset="0%" stop-color="${tone.light}"/>
            <stop offset="50%" stop-color="${tone.rim}"/>
            <stop offset="100%" stop-color="${tone.dark}"/>
          </linearGradient>
          <clipPath id="${uid}_clip"><circle cx="60" cy="60" r="52"/></clipPath>
        </defs>
        <circle cx="60" cy="60" r="56" fill="url(#${uid}_rim)"/>
        <circle cx="60" cy="60" r="52" fill="url(#${uid}_face)" stroke="${tone.light}" stroke-opacity="0.55" stroke-width="1.6"/>
        <circle cx="60" cy="60" r="44" fill="none" stroke="${tone.dark}" stroke-opacity="0.45" stroke-width="2" stroke-dasharray="4 3"/>
        <circle cx="60" cy="60" r="39" fill="none" stroke="${tone.light}" stroke-opacity="0.42" stroke-width="1.2"/>
        <text x="60" y="34" text-anchor="middle" fill="${tone.text}" fill-opacity="0.78" font-family="IBM Plex Mono, monospace" font-weight="800" font-size="9.5" letter-spacing="1.6">${tone.label}</text>
        <text x="60" y="72" text-anchor="middle" fill="${tone.text}" font-family="Bricolage Grotesque, system-ui, sans-serif" font-weight="900" font-size="38" letter-spacing="-1">${karat}K</text>
        <g clip-path="url(#${uid}_clip)">
          <rect class="ta-coin-shine" x="-40" y="-10" width="32" height="140" fill="#FFFFFF" fill-opacity="0.34" transform="rotate(24 60 60)"/>
        </g>
      </svg>
    </div>
  </div>`;
}

/** Inline mini SVG coin icon for compact vault chips and legacy callers. */
export function gemIcon(type, cls = '', karat = null) {
  const tone = GEM_COLORS[type] || GEM_COLORS.diamond;
  const c = `class="ta-gem-ico ${cls}" viewBox="0 0 28 28" aria-hidden="true" focusable="false"`;
  return `<svg ${c}>
    <circle cx="14" cy="14" r="12.5" fill="${tone.rim}"/>
    <circle cx="14" cy="14" r="10.8" fill="${tone.main}" stroke="${tone.light}" stroke-width="1.2"/>
    <circle cx="14" cy="14" r="8.2" fill="none" stroke="${tone.dark}" stroke-opacity="0.45" stroke-width="1" stroke-dasharray="2 1.5"/>
    ${
      karat != null
        ? `<text x="14" y="17.3" text-anchor="middle" fill="${tone.text}" font-family="Bricolage Grotesque, system-ui, sans-serif" font-weight="900" font-size="9.2">${karat}K</text>`
        : `<path d="M14 8.5 17.8 14 14 19.5 10.2 14Z" fill="${tone.light}" stroke="${tone.dark}" stroke-width="0.9"/>`
    }
  </svg>`;
}

/** "6 × 2K = 12 pts" for a token. */
export function tokenFormula(token) {
  if (!token) return '';
  return `${token.multiplier} × ${token.karat}K = ${token.value} pts`;
}

/** "12 pts" or "1 pt". */
export function tokenValueText(value) {
  const n = Math.max(0, Math.round(Number(value) || 0));
  return `${n} pt${n === 1 ? '' : 's'}`;
}

export const PAYOUT_LINES = [
  { rank: '1st', pts: '+4 ◆', note: 'Highest total auction points — champion' },
  { rank: '2nd', pts: '+2 ◆', note: '' },
  { rank: '3rd', pts: '+1 ◆', note: '' },
  { rank: 'Second-last', pts: '−1 ◆', note: 'With 5+ players' },
  { rank: 'Last', pts: '−2 ◆', note: 'With 2 players: 2nd place is −2 ◆' },
  { rank: 'Everyone else', pts: '0 ◆', note: '' },
];

export const rulesSections = ({ playersCount } = {}) => [
  {
    heading: 'The idea',
    html: `<p>You don’t bid points — you bid <b>your own time</b>. Everyone starts with a private clock (default <b>5:00</b>). Collectible <b>auction coins</b> (Bronze, Silver, Emerald, Gold, Diamond) go up for sale on TV, one lot at a time.</p>
      <p>Each lot is a <b>blind all-pay auction</b>: players bid by <b>holding the button</b> on their phone, and the length of the hold is the bid. The <b>longest bid wins the coin</b> — and every second you held is spent, whether you win or lose.</p>
      <p>The winner of the auction is the player with the <b>highest total auction points</b> — not simply the most coins.</p>`,
  },
  {
    heading: 'Auction coins & points',
    html: `<p>Five coin tiers go on sale on TV: <b>Bronze</b>, <b>Silver</b>, <b>Emerald</b>, <b>Gold</b>, and <b>Diamond</b>. Each coin shows its karat in the center and its exact <b>point value</b> boldly below it.</p>
      <ul>
        <li>Higher tiers and higher karats pay bigger auction points (from 3 pts up to 24 pts).</li>
        <li>Before the first bid, your phone <b>privately shows every coin in the vault</b> — sorted like a catalogue. <b>The auction order stays hidden</b> until each lot opens.</li>
      </ul>`,
  },
  {
    heading: 'How to bid',
    html: `<ul>
      <li><b>Press and hold</b> HOLD TO BID during the lot’s bid window. Keep holding for as long as you want to bid.</li>
      <li><b>Release to lock it in.</b> Your hold length is measured by the server, deducted from your clock immediately, and cannot be changed.</li>
      <li><b>One hold per lot — or tap Pass (0s).</b> Once every player has released their bid or passed, the lot resolves immediately without waiting for the timer.</li>
      <li>If you are still holding when the bid window closes (or the host force-closes the lot), your hold ends at that moment and counts as your bid.</li>
      <li>The TV only shows the table and a green <b>BIDDING WINDOW OPEN</b> light while the lot is live — it never shows who is holding, who has bid, or how long anyone has held.</li>
    </ul>`,
  },
  {
    heading: 'Winning a lot',
    html: `<ul>
      <li>The <b>longest positive bid</b> wins the token.</li>
      <li>If two or more bids are tied on length, the win goes to the player with <b>more time remaining</b> after the bids.</li>
      <li>If they are still tied, the winner is the player with the <b>lower secret tie-break draw</b> (drawn on your phone before Round 1).</li>
      <li>If nobody bids more than 0, the lot is <b>passed in</b> — no token is awarded.</li>
      <li>After the reveal, the token’s value, every bid length and every player’s remaining clock are shown on the TV.</li>
    </ul>`,
  },
  {
    heading: 'Your clock',
    html: `<ul>
      <li>Your remaining time is <b>private</b> until each lot reveal. Your budget can never go below zero — a hold longer than your remaining time is clamped to what you have left.</li>
      <li>When your budget reaches <b>0:00</b>, you can no longer bid. You still keep every gemstone you have won.</li>
      <li>Each lot: a <b>45-second bid window</b> (host configurable up to 2 minutes) that resolves <b>immediately</b> once all bids are in, then displays the <b>lot reveal</b> while waiting for the host to press <b>Start Round</b> for the next lot.</li>
      <li>The host can <b>pause the clock</b> (active holds end at the pause moment and lock in) or <b>force-close</b> the current lot early.</li>
      <li>Losing connection mid-hold is safe: the server closes your hold automatically no later than the bid deadline.</li>
    </ul>`,
  },
  {
    heading: 'Final score & session gems (◆)',
    html: `<p>When the last lot is revealed, players are ranked by <b>total auction points won</b>. Ties go to <b>more remaining time</b>, then the <b>lower secret draw</b>.</p>
      <p>Final rank pays out cross-game <b>Gems (◆)</b>: <b>1st +4 ◆</b>, <b>2nd +2 ◆</b>, <b>3rd +1 ◆</b>, <b>second-last −1 ◆</b>, <b>last −2 ◆</b>; everyone else 0 ◆. With exactly 2 players: 1st <b>+4 ◆</b>, last <b>−2 ◆</b>.</p>`,
  },
];

export function renderRulesHTML(opts = {}) {
  return rulesSections(opts)
    .map((s) => `<section class="ta-rule-sec"><h3>${s.heading}</h3>${s.html}</section>`)
    .join('');
}

export function tvSlides() {
  return [
    {
      kicker: 'TIME AUCTION · THE CLOCK IS YOUR CURRENCY',
      title: 'You don’t bid chips. You bid your time.',
      html: `<p class="ta-slide-lead">Everyone starts with a <b>private time budget</b> — ten minutes by default. A run of <b>gemstone tokens</b> goes under the hammer, one lot at a time.</p>
        <div class="ta-slide-two">
          <div class="ta-slide-pill"><b>HOLD</b><span>Press and keep holding to bid</span></div>
          <div class="ta-slide-pill"><b>RELEASE</b><span>Your bid locks and your time is spent</span></div>
        </div>
        <p class="ta-slide-note">Every bid is all-pay: win or lose, the seconds you held are gone.</p>`,
    },
    {
      kicker: 'AUCTION COINS',
      title: 'Five tiers. Bold points. Live on TV.',
      html: `<p class="ta-slide-lead"><b>Bronze · Silver · Emerald · Gold · Diamond</b> coins go up for auction one by one — each stamped with its karat and point value.</p>
        <p class="ta-slide-note">Before the first bid, every phone privately shows every coin in the vault — with <b>the auction order hidden</b>.</p>`,
    },
    {
      kicker: 'HOW TO BID',
      title: 'Longest hold wins the gemstone',
      html: `<ul class="ta-slide-list">
          <li><b>One hold per lot.</b> Hold the button on your phone; the length of your hold is your bid.</li>
          <li><b>Release to lock in.</b> Your remaining clock drops immediately and the bid can’t be changed.</li>
          <li><b>No live peeking at the table.</b> The TV only shows the participants and a green <b>BIDDING WINDOW OPEN</b> light — never who is holding, who bid, or for how long.</li>
          <li><b>Still holding when time’s up?</b> Your hold closes at the deadline and counts as your bid.</li>
        </ul>`,
    },
    {
      kicker: 'WINNING A LOT',
      title: 'Longest bid. Then most time left. Then the draw.',
      html: `<ul class="ta-slide-list">
          <li><b>Longest positive bid</b> wins the gemstone token and adds its value to your total.</li>
          <li><b>Tied on length?</b> The player with <b>more remaining time</b> wins.</li>
          <li><b>Still tied?</b> The lower secret tie-break draw (taken on phones before Round 1) decides it.</li>
          <li><b>Nobody bids above 0?</b> The lot is passed in and no token is awarded.</li>
        </ul>
        <p class="ta-slide-note">After each lot the reveal shows the gem’s value, every bid length and every player’s remaining clock.</p>`,
    },
    {
      kicker: 'THE REVEAL',
      title: 'A blind auction, opened every few seconds',
      html: `<p class="ta-slide-lead">Each lot runs on a <b>bid window</b>, then reveals the winner while waiting for the host to click <b>Start Round</b> for the next lot.</p>
        <div class="ta-slide-two">
          <div class="ta-slide-pill"><b>BIDDING</b><span>Green window light · holds &amp; bids hidden</span></div>
          <div class="ta-slide-pill"><b>REVEAL</b><span>Gem value, bids &amp; clocks revealed</span></div>
        </div>
        <p class="ta-slide-note">The host can pause the clock or force a lot closed early.</p>`,
    },
    {
      kicker: 'FINAL SCORE & GEMS',
      title: 'Highest auction points takes the crown',
      html: `<p class="ta-slide-lead">Final ranking: <b>total auction points</b> → <b>remaining time</b> → <b>secret draw</b>. Final rank pays out session <b>Gems (◆)</b>.</p>
        <div class="ta-slide-table">
          <div><span>1st place</span><b>+4 ◆ gems</b></div>
          <div><span>2nd place</span><b>+2 ◆</b></div>
          <div><span>3rd place</span><b>+1 ◆</b></div>
          <div><span>Second-last</span><b>−1 ◆</b></div>
          <div><span>Last place</span><b>−2 ◆</b></div>
          <div><span>Everyone else</span><b>0 ◆</b></div>
        </div>
        <p class="ta-slide-note">With 2 players: winner +4 ◆, last −2 ◆. Gems carry across all games tonight.</p>`,
    },
  ];
}

export function dealBlurb() {
  return 'Draw your private tie-break number. While the table draws, privately study every gemstone token on auction — their values, not their order.';
}

export function stepInstruction(step) {
  if (step === 'bidding') return 'Bidding window open — hold the button to bid. Release to lock it in.';
  if (step === 'reveal') return 'The lot reveals — watch the gem value, bids and clocks.';
  return '';
}
