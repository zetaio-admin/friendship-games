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
  gold: { main: '#fbbf24', dark: '#92400e', light: '#fde68a' },
  ruby: { main: '#f0645f', dark: '#991b1b', light: '#fca5a5' },
  emerald: { main: '#34d399', dark: '#065f46', light: '#a7f3d0' },
  sapphire: { main: '#60a5fa', dark: '#1e3a8a', light: '#bfdbfe' },
  diamond: { main: '#7dd3fc', dark: '#075985', light: '#e0f2fe' },
});

/** Inline SVG picture for a gemstone type (gold bar, ruby, emerald, sapphire, diamond). */
export function gemIcon(type, cls = '') {
  const tone = GEM_COLORS[type] || GEM_COLORS.diamond;
  const c = `class="ta-gem-ico ${cls}" viewBox="0 0 24 24" aria-hidden="true" focusable="false"`;
  switch (type) {
    case 'gold':
      return `<svg ${c}>
        <path d="M5.2 14.6 7.9 7.8h8.2l2.7 6.8-1.7 4.2H6.9z" fill="${tone.main}" stroke="${tone.dark}" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M7.9 7.8 10 11.5h6.1l-1.3-3.7zM5.2 14.6h13.6M10 11.5l-1.2 7.3M14 11.5l1.3 7.3" fill="none" stroke="${tone.dark}" stroke-width="1.2" stroke-linejoin="round" opacity=".75"/>
        <path d="M9.6 9.4h3.2" stroke="${tone.light}" stroke-width="1.4" stroke-linecap="round"/>
      </svg>`;
    case 'ruby':
      return `<svg ${c}>
        <path d="M7.4 4.2h9.2l4.2 5-8.8 11.4L3.2 9.2z" fill="${tone.main}" stroke="${tone.dark}" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M3.2 9.2h17.6M7.4 4.2l3 5 1.6 11.4M16.6 4.2l-3 5-1.6 11.4M10.4 9.2h3.2" fill="none" stroke="${tone.light}" stroke-width="1.15" stroke-linejoin="round" opacity=".85"/>
      </svg>`;
    case 'emerald':
      return `<svg ${c}>
        <path d="M7.2 3.6h9.6l3.6 3.6v9.6l-3.6 3.6H7.2l-3.6-3.6V7.2z" fill="${tone.main}" stroke="${tone.dark}" stroke-width="1.6" stroke-linejoin="round"/>
        <rect x="8.1" y="7.5" width="7.8" height="9" rx="1.1" fill="none" stroke="${tone.dark}" stroke-width="1.2" opacity=".7"/>
        <path d="M9.2 5.5h4.4l-1.1 3.1h-2.2z" fill="${tone.light}" opacity=".85"/>
      </svg>`;
    case 'sapphire':
      return `<svg ${c}>
        <circle cx="12" cy="12" r="8.6" fill="${tone.main}" stroke="${tone.dark}" stroke-width="1.6"/>
        <circle cx="12" cy="12" r="5.2" fill="none" stroke="${tone.light}" stroke-width="1.25" opacity=".9"/>
        <path d="M12 3.4v17.2M3.4 12h17.2M5.9 5.9l12.2 12.2M18.1 5.9 5.9 18.1" stroke="${tone.dark}" stroke-width="1.05" opacity=".55"/>
        <path d="M8 8.4a5.3 5.3 0 0 1 2.7-1.4" fill="none" stroke="${tone.light}" stroke-width="1.5" stroke-linecap="round"/>
      </svg>`;
    default:
      return `<svg ${c}>
        <path d="M6.4 3.4h11.2L22 9.2 12 20.8 2 9.2z" fill="${tone.main}" stroke="${tone.dark}" stroke-width="1.6" stroke-linejoin="round"/>
        <path d="M2 9.2h20M8.7 3.4 12 20.8M15.3 3.4 12 20.8M6.4 3.4l2.3 5.8M17.6 3.4l-2.3 5.8" fill="none" stroke="${tone.dark}" stroke-width="1.15" stroke-linejoin="round" opacity=".7"/>
        <path d="M8.4 6 7.3 9.2h2.4z" fill="${tone.light}" opacity=".85"/>
      </svg>`;
  }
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
  { rank: '1st', pts: '+4', note: 'Highest total gem value — champion of the game' },
  { rank: '2nd', pts: '+2', note: '' },
  { rank: '3rd', pts: '+1', note: '' },
  { rank: 'Second-last', pts: '−1', note: 'With 5+ players' },
  { rank: 'Last', pts: '−2', note: 'With 2 players: 2nd place is −2' },
  { rank: 'Everyone else', pts: '0', note: '' },
];

export const rulesSections = ({ playersCount } = {}) => [
  {
    heading: 'The idea',
    html: `<p>You don’t bid points — you bid <b>your own time</b>. Everyone starts with a private clock (default <b>10:00</b>). A run of <b>gemstone tokens</b> goes under the hammer, one lot at a time.</p>
      <p>Each lot is a <b>blind all-pay auction</b>: players bid by <b>holding the button</b> on their phone, and the length of the hold is the bid. The <b>longest bid wins the gemstone</b> — and every second you held is spent, whether you win or lose.</p>
      <p>The winner of the whole auction is the player with the <b>highest total value of gemstones won</b> — not simply the most tokens.</p>`,
  },
  {
    heading: 'Gemstones & value',
    html: `<p>Every token is a gemstone with a <b>type</b> and a <b>karat</b>. Its value is <b>type multiplier × karat</b>:</p>
      <ul>
        <li><b>Gold ×2</b> · <b>Ruby ×3</b> · <b>Emerald ×4</b> · <b>Sapphire ×5</b> · <b>Diamond ×6</b></li>
        <li>Examples: Diamond 2K = 6 × 2 = <b>12 pts</b> · Gold 6K = 2 × 6 = <b>12 pts</b> · Emerald 4K = 4 × 4 = <b>16 pts</b>.</li>
        <li>Before the first bid, your phone <b>privately shows every gemstone token on auction</b> — sorted like a catalogue. <b>The auction order stays hidden</b> until each lot opens.</li>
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
    heading: 'Final score & game points',
    html: `<p>When the last lot is revealed, players are ranked by <b>total gemstone value won</b>. Ties go to <b>more remaining time</b>, then the <b>lower secret draw</b>.</p>
      <p>Final rank pays out game-night points: <b>1st +4</b>, <b>2nd +2</b>, <b>3rd +1</b>, <b>second-last −1</b>, <b>last −2</b>; everyone else 0. With exactly 2 players: 1st <b>+4</b>, last <b>−2</b>.</p>`,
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
      kicker: 'GEMSTONES & VALUE',
      title: 'Every token is a gemstone. Type × karat = value.',
      html: `<p class="ta-slide-lead">Gold ×2 · Ruby ×3 · Emerald ×4 · Sapphire ×5 · Diamond ×6. A <b>Diamond 2K</b> is worth 6 × 2 = <b>12 pts</b>; a <b>Gold 6K</b> is worth 2 × 6 = <b>12 pts</b>.</p>
        <p class="ta-slide-note">Before the first bid, every phone privately shows the full set of tokens on auction — sorted like a catalogue, with <b>the auction order hidden</b>.</p>`,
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
      kicker: 'FINAL SCORE',
      title: 'Highest total gem value takes the crown',
      html: `<p class="ta-slide-lead">Final ranking: <b>total gem value</b> → <b>remaining time</b> → <b>secret draw</b>. Winning three small gems is not enough if someone takes one big Diamond.</p>
        <div class="ta-slide-table">
          <div><span>1st place</span><b>+4 game points</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
          <div><span>Everyone else</span><b>0</b></div>
        </div>
        <p class="ta-slide-note">With 2 players: winner +4, last −2. Ranks feed the game-night scoreboard.</p>`,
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
