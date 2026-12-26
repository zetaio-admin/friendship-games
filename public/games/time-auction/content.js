// Time Auction — copy, rules and slides shared by the phone and TV UIs.
import { formatBid, formatClock } from './engine.js';

export { formatBid, formatClock };

/** Precise remaining-time label for reveals: 299200 → "4:59.2" (mm:ss.t). */
export function formatRemaining(ms) {
  const n = Math.max(0, Math.round(Number(ms) || 0));
  const m = Math.floor(n / 60000);
  const sec = Math.floor((n % 60000) / 1000);
  const tenth = Math.floor((n % 1000) / 100);
  return `${m}:${String(sec).padStart(2, '0')}.${tenth}`;
}

export const PAYOUT_LINES = [
  { rank: '1st', pts: '+4', note: 'Most tokens — champion of the game' },
  { rank: '2nd', pts: '+2', note: '' },
  { rank: '3rd', pts: '+1', note: '' },
  { rank: 'Second-last', pts: '−1', note: 'With 5+ players' },
  { rank: 'Last', pts: '−2', note: 'With 2 players: 2nd place is −2' },
  { rank: 'Everyone else', pts: '0', note: '' },
];

export const rulesSections = ({ playersCount } = {}) => [
  {
    heading: 'The idea',
    html: `<p>You don’t bid points — you bid <b>your own time</b>. Everyone starts with a private clock (default <b>10:00</b>). A run of numbered tokens goes up for auction, one at a time.</p>
      <p>Each lot is a <b>blind all-pay auction</b>: players bid by <b>holding the button</b> on their phone, and the length of the hold is the bid. The <b>longest bid wins the token</b> — and every second you held is spent, whether you win or lose.</p>`,
  },
  {
    heading: 'How to bid',
    html: `<ul>
      <li><b>Press and hold</b> HOLD TO BID during the lot’s bid window. Keep holding for as long as you want to bid.</li>
      <li><b>Release to lock it in.</b> Your hold length is measured by the server, deducted from your clock immediately, and cannot be changed.</li>
      <li><b>One hold per lot.</b> Once you release, your bid is in for that lot. Don’t touch the button if you want to pass (0 spent).</li>
      <li>If you are still holding when the bid window closes (or the host force-closes the lot), your hold ends at that moment and counts as your bid.</li>
      <li>The TV shows <b>who is holding</b> while the lot is live, but never the amounts.</li>
    </ul>`,
  },
  {
    heading: 'Winning a lot',
    html: `<ul>
      <li>The <b>longest positive bid</b> wins the token.</li>
      <li>If two or more bids are tied on length, the win goes to the player with <b>more time remaining</b> after the bids.</li>
      <li>If they are still tied, the winner is the player with the <b>lower secret tie-break draw</b> (drawn on your phone before Round 1).</li>
      <li>If nobody bids more than 0, the lot is <b>passed in</b> — no token is awarded.</li>
      <li>After the reveal, every bid length and every player’s remaining clock is shown on the TV.</li>
    </ul>`,
  },
  {
    heading: 'Your clock',
    html: `<ul>
      <li>Your remaining time is <b>private</b> until each lot reveal. Your budget can never go below zero — a hold longer than your remaining time is clamped to what you have left.</li>
      <li>When your budget reaches <b>0:00</b>, you can no longer bid. You still keep every token you have won.</li>
      <li>Each lot: a short <b>bid window</b> (default 10 seconds), then a <b>reveal</b> (default 4 seconds), then the next lot starts automatically.</li>
      <li>The host can <b>pause the clock</b> (active holds end at the pause moment and lock in) or <b>force-close</b> the current lot early.</li>
      <li>Losing connection mid-hold is safe: the server closes your hold automatically no later than the bid deadline.</li>
    </ul>`,
  },
  {
    heading: 'Final score & game points',
    html: `<p>When the last lot is revealed, players are ranked by <b>tokens won</b>. Ties go to <b>more remaining time</b>, then the <b>lower secret draw</b>.</p>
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
      html: `<p class="ta-slide-lead">Everyone starts with a <b>private time budget</b> — ten minutes by default. A run of numbered tokens goes under the hammer, one lot at a time.</p>
        <div class="ta-slide-two">
          <div class="ta-slide-pill"><b>HOLD</b><span>Press and keep holding to bid</span></div>
          <div class="ta-slide-pill"><b>RELEASE</b><span>Your bid locks and your time is spent</span></div>
        </div>
        <p class="ta-slide-note">Every bid is all-pay: win or lose, the seconds you held are gone.</p>`,
    },
    {
      kicker: 'HOW TO BID',
      title: 'Longest hold wins the token',
      html: `<ul class="ta-slide-list">
          <li><b>One hold per lot.</b> Hold the button on your phone; the length of your hold is your bid.</li>
          <li><b>Release to lock in.</b> Your remaining clock drops immediately and the bid can’t be changed.</li>
          <li><b>The TV watches the table.</b> You’ll see who is holding, never how much time they are spending.</li>
          <li><b>Still holding when time’s up?</b> Your hold closes at the deadline and counts as your bid.</li>
        </ul>`,
    },
    {
      kicker: 'WINNING A LOT',
      title: 'Longest bid. Then most time left. Then the draw.',
      html: `<ul class="ta-slide-list">
          <li><b>Longest positive bid</b> wins the token.</li>
          <li><b>Tied on length?</b> The player with <b>more remaining time</b> wins.</li>
          <li><b>Still tied?</b> The lower secret tie-break draw (taken on phones before Round 1) decides it.</li>
          <li><b>Nobody bids above 0?</b> The lot is passed in and no token is awarded.</li>
        </ul>
        <p class="ta-slide-note">After each lot the reveal shows every bid length and every player’s remaining clock.</p>`,
    },
    {
      kicker: 'THE REVEAL',
      title: 'A blind auction, opened every few seconds',
      html: `<p class="ta-slide-lead">Each lot runs on a short <b>bid window</b> (ten seconds by default), then a <b>reveal</b> (four seconds). The next lot starts automatically.</p>
        <div class="ta-slide-two">
          <div class="ta-slide-pill"><b>BIDDING</b><span>Hold to bid · amounts hidden</span></div>
          <div class="ta-slide-pill"><b>REVEAL</b><span>Bids &amp; clocks revealed · token awarded</span></div>
        </div>
        <p class="ta-slide-note">The host can pause the clock or force a lot closed early.</p>`,
    },
    {
      kicker: 'YOUR CLOCK',
      title: 'Spend carefully — the clock never refills',
      html: `<ul class="ta-slide-list">
          <li>Your remaining time is <b>private</b> until the lot reveal.</li>
          <li>Bids are clamped to what you have left; at <b>0:00</b> you can’t bid any more.</li>
          <li>Passing costs nothing — simply don’t touch the button.</li>
          <li>The host’s pause closes active holds at the pause moment; force-close ends bidding immediately.</li>
        </ul>`,
    },
    {
      kicker: 'FINAL SCORE',
      title: 'Most tokens takes the crown',
      html: `<p class="ta-slide-lead">Final ranking: <b>tokens won</b> → <b>remaining time</b> → <b>secret draw</b>.</p>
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
  return 'Draw your private tie-break number. It only matters if players finish level on tokens and remaining time.';
}

export function stepInstruction(step) {
  if (step === 'bidding') return 'Hold the button to bid. Release to lock it in.';
  if (step === 'reveal') return 'The lot reveals — watch the bids and clocks.';
  return '';
}
