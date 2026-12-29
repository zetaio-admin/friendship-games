// Hidden Word — copy, score bands, rules and waiting-room slides shared by the phone and TV UIs.

export const STEP_LABELS = {
  pick: 'Pick word',
  clue: 'Give clues',
  guess: 'Guess',
  result: 'Word reveal',
  ended: 'Game over',
  idle: 'Get ready',
};

export const PAYOUT_LINES = [
  { rank: '1st', pts: '+4', note: 'Sharpest reader of the room' },
  { rank: '2nd', pts: '+2', note: '' },
  { rank: '3rd', pts: '+1', note: '' },
  { rank: 'Second-last', pts: '−1', note: '' },
  { rank: 'Last', pts: '−2', note: '' },
  { rank: 'Extra guess', pts: '−1 pt', note: 'Spent live from your score (if you have 1+ pt)' },
];

// Escalating clue-giver bonuses per unguessed stage: +2 → +4 extra (6) → +6 extra (12).
export const STAGE_BONUS = [0, 2, 4, 6];
export const STAGE_BANK = [0, 2, 6, 12];
export const THRESHOLD = 95;
export const MAX_CLUES_PER_STAGE = 20;
export const PENALTY = 2;

// Score bands used everywhere (TV ladder + phone badges). Colour is never the
// only signal — always print the % and the band label too.
export const BANDS = [
  { key: 'flame', min: 90, label: 'Very close' },
  { key: 'spot', min: 70, label: 'Close' },
  { key: 'mint', min: 45, label: 'Related' },
  { key: 'sky', min: 20, label: 'A bit far' },
  { key: 'paper', min: -Infinity, label: 'Far' },
];

export function scoreBand(score) {
  const n = Number(score) || 0;
  return BANDS.find((b) => n >= b.min) || BANDS[BANDS.length - 1];
}

export function fmtScore(score) {
  const n = Number(score);
  if (!Number.isFinite(n)) return '—';
  return `${Math.round(n * 10) / 10}%`;
}

export const rulesSections = () => [
  {
    heading: 'The idea',
    html: `<p>Every player draws a turn number (<b>#1 to #N</b>) and receives a private hand of <b>2 to 5 secret words</b> (chosen by the host). Players take turns in draw order — <b>#1 → #2 → … → #N</b> — across all cycles.</p>
      <p>On your turn, pick one secret word from your hand and give <b>one-word clues</b>. An AI scores every clue <b>0–100%</b>. Once a clue reaches <b>95% or higher</b>, a timed guessing window opens for every other player.</p>`,
  },
  {
    heading: 'Simultaneous timed guessing',
    html: `<p>Hidden Word is <b>not</b> first-to-guess. When a clue hits <b>95%+</b>, a guessing window opens and <b>every other player</b> submits their guess before time runs out.</p>
      <ul>
        <li>Guesses are trimmed automatically; exact words, simple plurals, and collapsed compounds count.</li>
        <li><b>If any guessers get it right:</b> every correct guesser scores <b>+1 point</b>, the clue-giver scores <b>0</b> for that stage, and the turn ends immediately.</li>
        <li>The next player in draw order becomes the new clue-giver, and everyone else (including the previous clue-giver) becomes a guesser.</li>
      </ul>`,
  },
  {
    heading: 'Escalating clue-giver bonus (+2 → +4 → +6)',
    html: `<p>If <b>nobody</b> guesses the hidden word in a guessing round, the clue-giver scores escalating bonus points and the same word continues:</p>
      <ul>
        <li><b>Stage 1 unguessed → +2 points</b> (2 total) — clue-giver gives another clue to hit 95%+</li>
        <li><b>Stage 2 unguessed → +4 points extra</b> (6 total) — clue-giver gets one more round to hit 95%+</li>
        <li><b>Stage 3 unguessed → +6 points extra</b> (12 total) — turn ends and rotates to the next player!</li>
      </ul>`,
  },
  {
    heading: 'Extra guesses (spend 1 point)',
    html: `<p>During any guessing stage, any guesser who currently has <b>at least 1 point</b> may spend <b>1 point</b> from their score to unlock a <b>2nd guess slot</b> before locking in (max 1 extra guess per stage).</p>`,
  },
  {
    heading: 'Clues · 20 tries · the clock',
    html: `<p>Each clue stage has a <b>20-clue limit</b> and an overall clue clock (default <b>10 minutes</b>). Clues must be 1–3 plain words with no repeats and cannot include the hidden word.</p>
      <p>If <b>20 clues</b> pass without hitting <b>95%</b>, or the clue clock runs out, the clue-giver <b>loses 2 points</b>, that turn ends, and the next player in draw order takes over.</p>`,
  },
  {
    heading: 'Final score & game points',
    html: `<p>The game ends once every player has taken all 2–5 turns from their dealt words. Players rank by total Hidden Word score (ties: more correct guesses → fewer extras spent → lower draw).</p>
      <p>Final rank pays game-night points: <b>1st +4</b>, <b>2nd +2</b>, <b>3rd +1</b>; <b>second-last −1</b>, <b>last −2</b>; everyone else 0.</p>`,
  },
];

export function renderRulesHTML() {
  return `<div class="rules-doc">${rulesSections()
    .map(
      (s) =>
        `<details class="rule-sec" open><summary>${s.heading}</summary><div class="rule-body hw-rule-body">${s.html}</div></details>`,
    )
    .join('')}</div>`;
}

export function tvSlides() {
  return [
    {
      kicker: 'HIDDEN WORD · THE SECRET',
      title: 'Rotate #1 to #N. Hit 95% to open guessing.',
      html: `<p class="tv-lead">Every player draws a turn order (<b>#1–#N</b>) and gets <b>2–5 secret words</b>. On your turn, pick a word and give clues until the AI meter hits <b>95%+</b>.</p>
        <div class="tv-two-col">
          <div class="tv-pill gold"><strong>95% opens guessing</strong><span>Timed window — not first-to-guess</span></div>
          <div class="tv-pill blue"><strong>Rotate every turn</strong><span>Player #1 → #2 → … → #N</span></div>
        </div>`,
    },
    {
      kicker: 'SIMULTANEOUS GUESSING',
      title: 'Every right guess scores +1',
      html: `<p class="tv-lead">When guessing opens, everyone else submits within the timer. Speed does not matter — <b>every correct guesser earns +1</b> and the clue-giver gets <b>0</b> for that round.</p>
        <p class="tv-note">Have at least 1 point? Spend <b>1 point</b> at any guessing stage to submit a 2nd guess.</p>`,
    },
    {
      kicker: 'STUMP THE TABLE',
      title: 'No correct guess? Bank +2, +4, +6',
      html: `<p class="tv-lead">If nobody guesses your word, your score climbs fast and the same word continues:</p>
        <div class="tv-points">
          <div><b>Stage 1 missed</b><span>+2 points (2 total)</span></div>
          <div><b>Stage 2 missed</b><span>+4 extra (6 total)</span></div>
          <div><b>Stage 3 missed</b><span>+6 extra (12 total)</span></div>
          <div><b>20 clues, no 95%</b><span>−2 penalty · next player</span></div>
        </div>`,
    },
    {
      kicker: 'FINAL SCORE',
      title: 'How the winner is decided',
      html: `<p class="tv-lead">After every player finishes their turns, rank by total Hidden Word score. Ties: more correct guesses → fewer extras spent → lower draw.</p>
        <div class="tv-points">
          <div><b>1st place</b><span>+4 game points</span></div>
          <div><b>2nd place</b><span>+2</span></div>
          <div><b>3rd place</b><span>+1</span></div>
          <div><b>Second-last</b><span>−1</span></div>
          <div><b>Last place</b><span>−2</span></div>
        </div>`,
    },
  ];
}

export function stepInstruction(step) {
  if (step === 'pick') return 'The clue-giver is choosing a hidden word.';
  if (step === 'clue') return 'The clue-giver must reach 95% to open guessing.';
  if (step === 'guess') return 'Submit your guess before the timer ends.';
  if (step === 'result') return 'The hidden word is revealed.';
  return '';
}
