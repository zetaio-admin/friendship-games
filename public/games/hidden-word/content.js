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
  { rank: 'Extra answer', pts: '−1', note: 'Per extra slot bought' },
];

// Cumulative setter bank for a word after 0 / 1 / 2 / 3 failed guess stages:
// stage 1 → 1, stage 2 → previous ×2 = 2, stage 3 → previous ×3 = 6.
export const STAGE_BANK = [0, 1, 2, 6];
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
    html: `<p>Every player takes one <b>setter run</b>. A setter receives an envelope of <b>5 given words</b> (common nouns) and works through all five, one word at a time, choosing the order from their remaining given words.</p>
      <p>For each word the setter gives <b>one-word clues</b>. An AI scores every clue <b>0–100%</b>. The setter <b>must keep giving clues until a clue reaches 95%</b> — then guessing opens for the table.</p>`,
  },
  {
    heading: 'How the AI score works',
    html: `<p>Each word is turned into an <b>embedding</b> — a list of numbers that captures its meaning. The AI compares the clue and the hidden word by <b>semantic similarity</b>, then places that similarity on a <b>0–100% scale</b> against a fixed vocabulary of common nouns.</p>
      <p>In plain terms: a clue scores 95% when it is closer to the hidden word than 95% of common nouns are. A setter can&rsquo;t say the hidden word itself (or a plural of it).</p>
      <ul>
        <li><b>90%+</b> — very close (95%+ opens guessing)</li>
        <li><b>70–89%</b> — close</li>
        <li><b>45–69%</b> — related</li>
        <li><b>20–44%</b> — a bit far</li>
        <li><b>Under 20%</b> — far</li>
      </ul>`,
  },
  {
    heading: 'Clues · 20 tries · the 10-minute clock',
    html: `<p>Each <b>clue stage</b> has a <b>20-clue limit</b> and an overall clue clock (default <b>10 minutes</b> per stage). The setter can&rsquo;t stop early or pass — clues must reach <b>95%</b>.</p>
      <ul>
        <li>Clues must be 1–3 plain words; no repeats (across stages of the same word) and no hidden word.</li>
        <li>If <b>20 clues</b> pass without 95%, or the clock runs out, the clue stage <b>fails</b>: the setter <b>loses 2 points</b>, their setter run ends (remaining given words are forfeited), and the <b>next player</b> becomes setter.</li>
        <li>The moment a clue hits <b>95% or more</b>, guessing opens immediately.</li>
        <li>There is no auto-revealed word.</li>
      </ul>`,
  },
  {
    heading: 'Guessing & the setter bank (1 → 2 → 6)',
    html: `<p>Every non-setter locks in a guess simultaneously — guessing stays open for at least <b>10 minutes</b> (default 10 min; the host can make it 14 or 20). Exact words or simple plurals count; the setter never guesses their own word.</p>
      <p><b>If someone guesses right:</b> each correct guesser scores <b>+1</b>; the word ends and the setter keeps any points already banked from earlier failed stages of that word.</p>
      <p><b>If nobody guesses right:</b> the setter&rsquo;s bank for the word grows cumulatively by stage —</p>
      <ul>
        <li><b>Stage 1 fails → 1 point</b> (setter has 1)</li>
        <li><b>Stage 2 fails → 2 points</b> (previous ×2)</li>
        <li><b>Stage 3 fails → 6 points</b> (previous ×3)</li>
      </ul>
      <p>After stage 1 or 2 fails, the <b>same word continues</b> into the next stage: a fresh clue stage (new 20-clue budget and clock) on the same hidden word — the setter must reach 95% again to reopen guessing. After stage 3 fails the setter has <b>6</b> for that word and moves on to their next given word.</p>`,
  },
  {
    heading: 'Extra answers',
    html: `<p>During a guess phase you may buy <b>one extra answer slot</b> for <b>1 point</b> to submit two guesses. Max one per guess phase, and it must be bought before locking in.</p>
      <p>The cost is deducted from your <b>final game-night payout</b>.</p>`,
  },
  {
    heading: 'Final score & game points',
    html: `<p>The game ends after every player has had their setter run (5 given words — or earlier if they fail a clue stage). Players rank by total hidden-word score. Ties break by: more correct guesses → fewer extras bought → lower pre-game draw.</p>
      <p>Final rank pays game-night points: <b>1st +4</b>, <b>2nd +2</b>, <b>3rd +1</b>; <b>second-last −1</b>, <b>last −2</b>; everyone else 0. Subtract <b>1 per extra answer</b> bought.</p>`,
  },
  {
    heading: 'Timeouts & the host',
    html: `<p>The host sets the pick timer before the game (default 40 s). If it runs out, one of the setter&rsquo;s remaining given words is chosen at random. If the clue clock runs out, the clue stage fails (setter −2, next player starts). If the guess timer runs out, the guess phase resolves with whatever was locked in.</p>
      <p>The host can pause the clock, force the current step (forcing a clue stage counts as a failed stage), and starts each next word or setter run from the dashboard.</p>`,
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
      title: 'Five given words. Keep clueing until 95%.',
      html: `<p class="tv-lead">Each player takes one <b>setter run</b>: an envelope of <b>5 given nouns</b>, worked through one word at a time. For each word the setter gives <b>one-word clues</b> until a clue scores <b>95% or more</b> — then the table guesses.</p>
        <div class="tv-two-col">
          <div class="tv-pill gold"><strong>95% opens guessing</strong><span>Keep giving clues until one hits the line</span></div>
          <div class="tv-pill blue"><strong>5 given words</strong><span>Every setter works through them all</span></div>
        </div>
        <p class="tv-note">An AI rates every clue from 0% to 100%. No auto-reveal — the setter must get there.</p>`,
    },
    {
      kicker: 'THE AI SCORE',
      title: 'How close is your clue?',
      html: `<p class="tv-lead">Each word becomes an <b>embedding</b> — numbers that capture meaning. The AI measures how close the clue sits to the hidden word, scaled against a common-noun vocabulary.</p>
        <ul class="tv-rules">
          <li><b>90%+</b> — very close (95%+ opens guessing)</li>
          <li><b>70–89%</b> — close</li>
          <li><b>45–69%</b> — related</li>
          <li><b>20–44%</b> — a bit far</li>
          <li><b>Under 20%</b> — far</li>
        </ul>
        <p class="tv-note">Only the word matters, not the clue giver&rsquo;s acting.</p>`,
    },
    {
      kicker: '20 CLUES · 10 MINUTES',
      title: 'Reach 95% — or the setter pays',
      html: `<p class="tv-lead">Each clue stage gives the setter <b>20 clues</b> and an overall <b>10-minute</b> clock. The setter must keep going until a clue reaches 95%.</p>
        <div class="tv-points">
          <div><b>20 clues, no 95%</b><span>Setter loses 2 points</span></div>
          <div><b>Clock runs out</b><span>Setter loses 2 points</span></div>
        </div>
        <p class="tv-note">A failed clue stage ends that setter&rsquo;s run — their remaining given words are forfeited and the next player steps up.</p>`,
    },
    {
      kicker: 'GUESSING & THE SETTER BANK',
      title: 'Guessers score — or the bank grows 1 → 2 → 6',
      html: `<p class="tv-lead">A clue at 95%+ opens guessing for everyone except the setter. Right guess → <b>+1</b> per correct guesser, word over. Nobody right? The setter&rsquo;s bank grows:</p>
        <div class="tv-points">
          <div><b>Stage 1 fails</b><span>Setter has 1 point</span></div>
          <div><b>Stage 2 fails</b><span>Previous ×2 → 2 points</span></div>
          <div><b>Stage 3 fails</b><span>Previous ×3 → 6 points</span></div>
          <div><b>Correct guess</b><span>+1 per correct guesser</span></div>
        </div>
        <p class="tv-note">Stages 1–2: same word continues with a fresh clue stage (setter must hit 95% again). The setter keeps banked points if the word is guessed later.</p>`,
    },
    {
      kicker: 'FINAL SCORE',
      title: 'How the winner is decided',
      html: `<p class="tv-lead">The game ends after every player&rsquo;s setter run. Rank by total hidden-word score. Ties: more correct guesses → fewer extras bought → lower draw.</p>
        <div class="tv-points">
          <div><b>1st place</b><span>+4 game points</span></div>
          <div><b>2nd place</b><span>+2</span></div>
          <div><b>3rd place</b><span>+1</span></div>
          <div><b>Second-last</b><span>−1</span></div>
          <div><b>Last place</b><span>−2</span></div>
          <div><b>Extra answer</b><span>−1 each</span></div>
        </div>
        <p class="tv-note">Ranks feed the game-night scoreboard. The host starts each new word.</p>`,
    },
  ];
}

export function stepInstruction(step) {
  if (step === 'pick') return 'The setter is choosing a hidden word.';
  if (step === 'clue') return 'The setter must keep giving clues until 95%.';
  if (step === 'guess') return 'Lock in your guess.';
  if (step === 'result') return 'The word is revealed.';
  return '';
}
