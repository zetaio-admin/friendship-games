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

export function stagePointsFor(stage, mult = 1) {
  return stage * mult;
}

export const rulesSections = () => [
  {
    heading: 'The idea',
    html: `<p>One player is the <b>setter</b>. They receive an envelope of <b>5 common nouns</b> and secretly pick one as the <b>hidden word</b>.</p>
      <p>The setter then gives <b>one-word clues</b>. An AI scores each clue <b>0–100%</b> for how close it is to the hidden word. Once a clue reaches the <b>threshold</b> (default 95%), clues stop and everyone else races to <b>guess the hidden word</b>.</p>`,
  },
  {
    heading: 'How the AI score works',
    html: `<p>Each word is turned into an <b>embedding</b> — a list of numbers that captures its meaning. The AI compares the clue and the hidden word by <b>semantic similarity</b>, then places that similarity on a <b>0–100% scale</b> against a fixed vocabulary of common nouns.</p>
      <p>In plain terms: a clue scores 95% when it is closer to the hidden word than 95% of common nouns are. Your setter can&rsquo;t say the hidden word itself (or a plural of it).</p>
      <ul>
        <li><b>90%+</b> — very close (guessing opens at the threshold)</li>
        <li><b>70–89%</b> — close</li>
        <li><b>45–69%</b> — related</li>
        <li><b>20–44%</b> — a bit far</li>
        <li><b>Under 20%</b> — far</li>
      </ul>`,
  },
  {
    heading: 'Clues, stages & the auto-reveal',
    html: `<p>Each turn has up to <b>3 stages</b>. In a stage the setter has a clock and at most <b>10 clues</b>.</p>
      <ul>
        <li>If a clue reaches the <b>threshold</b>, guessing opens immediately.</li>
        <li>If the stage ends without reaching it (10 clues, the clock runs out, or the setter stops), the <b>closest unused word</b> is revealed as a final clue and guessing opens.</li>
        <li>Clues must be 1–3 plain words; no repeats and no hidden word.</li>
      </ul>`,
  },
  {
    heading: 'Scoring a turn',
    html: `<p><b>If someone guesses right:</b> every correct guesser scores <b>1 point</b> (×2 in round 2). The setter keeps any points banked from earlier failed stages.</p>
      <p><b>If nobody guesses right:</b> the setter banks the stage — <b>stage 1 = +1</b>, <b>stage 2 = +2</b>, <b>stage 3 = +3</b> (×2 in round 2). A word that survives all three stages pays the setter <b>1 + 2 + 3 = 6</b> points (12 in round 2).</p>
      <p>The setter does not guess their own word. Guesses are revealed together; exact words or simple plurals count.</p>`,
  },
  {
    heading: 'Extra answers',
    html: `<p>During the guess phase you may buy <b>one extra answer slot</b> for <b>1 point</b> — you can then submit two guesses.</p>
      <p>The cost is deducted from your <b>final game-night payout</b>. Max one extra slot per turn, and it must be bought before you lock in.</p>`,
  },
  {
    heading: 'Final score & game points',
    html: `<p>After the last turn, players rank by total hidden-word score. Ties break by: more correct guesses → fewer extras bought → lower pre-game draw (the number each player drew at the start).</p>
      <p>Final rank pays game-night points: <b>1st +4</b>, <b>2nd +2</b>, <b>3rd +1</b>; <b>second-last −1</b>, <b>last −2</b>; everyone else 0. Subtract <b>1 per extra answer</b> you bought.</p>`,
  },
  {
    heading: 'Timeouts & the host',
    html: `<p>If the pick timer runs out a word from the envelope is chosen at random. If the clue or guess timer runs out the phase resolves automatically. The host can pause the clock, force the current step, and starts each new turn from their dashboard.</p>`,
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
      title: 'One secret word. Clues that get hotter.',
      html: `<p class="tv-lead">The setter gets <b>5 common nouns</b>, secretly picks one as the hidden word, then gives <b>one-word clues</b>. An AI rates every clue from <b>0% to 100%</b> for how close it is to the hidden word.</p>
        <div class="tv-two-col">
          <div class="tv-pill gold"><strong>Threshold</strong><span>Reach the line (default 95%) and guessing opens</span></div>
          <div class="tv-pill blue"><strong>3 stages</strong><span>Clues get hotter — or the closest word is auto-revealed</span></div>
        </div>
        <p class="tv-note">The setter can&rsquo;t say the hidden word. Three stages, ten clues per stage.</p>`,
    },
    {
      kicker: 'THE AI SCORE',
      title: 'How close is your clue?',
      html: `<p class="tv-lead">Each word becomes an <b>embedding</b> — numbers that capture meaning. The AI measures how close the clue sits to the hidden word, scaled against a common-noun vocabulary.</p>
        <ul class="tv-rules">
          <li><b>90%+</b> — very close (opens guessing at 95%)</li>
          <li><b>70–89%</b> — close</li>
          <li><b>45–69%</b> — related</li>
          <li><b>20–44%</b> — a bit far</li>
          <li><b>Under 20%</b> — far</li>
        </ul>
        <p class="tv-note">Only the word matters, not the clue giver&rsquo;s acting.</p>`,
    },
    {
      kicker: 'GUESSING',
      title: 'Everyone locks in at once',
      html: `<p class="tv-lead">When a clue hits the threshold — or a stage runs out — the whole table guesses <b>simultaneously</b>.</p>
        <ul class="tv-rules">
          <li>Exact word or a simple plural counts.</li>
          <li>The setter never guesses their own word.</li>
          <li>One <b>extra answer slot</b> can be bought for <b>1 point</b> before locking in.</li>
          <li>Correct guessers score <b>1 point</b>; round 2 doubles it.</li>
        </ul>`,
    },
    {
      kicker: 'SCORING A TURN',
      title: 'Guessers score — or the setter banks',
      html: `<div class="tv-points">
          <div><b>Stage 1 failed</b><span>Setter banks +1</span></div>
          <div><b>Stage 2 failed</b><span>Setter banks +2</span></div>
          <div><b>Stage 3 failed</b><span>Setter banks +3</span></div>
          <div><b>Correct guess</b><span>+1 per correct guesser</span></div>
        </div>
        <p class="tv-note">Round 2 (after everyone has set once) doubles all of these. Setter keeps earlier stage points if the word is guessed later.</p>`,
    },
    {
      kicker: 'FINAL SCORE',
      title: 'How the winner is decided',
      html: `<p class="tv-lead">Rank by total hidden-word score. Ties: more correct guesses → fewer extras bought → lower draw.</p>
        <div class="tv-points">
          <div><b>1st place</b><span>+4 game points</span></div>
          <div><b>2nd place</b><span>+2</span></div>
          <div><b>3rd place</b><span>+1</span></div>
          <div><b>Second-last</b><span>−1</span></div>
          <div><b>Last place</b><span>−2</span></div>
          <div><b>Extra answer</b><span>−1 each</span></div>
        </div>
        <p class="tv-note">Ranks feed the game-night scoreboard. The host starts each new turn.</p>`,
    },
  ];
}

export function stepInstruction(step) {
  if (step === 'pick') return 'The setter is choosing a hidden word.';
  if (step === 'clue') return 'The setter is giving clues.';
  if (step === 'guess') return 'Lock in your guess.';
  if (step === 'result') return 'The word is revealed.';
  return '';
}
