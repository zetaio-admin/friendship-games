// Remove One — copy, rules and waiting-room slides shared by the phone and TV UIs.

export const STEP_LABELS = {
  play: 'Play two',
  keep: 'Keep one',
  result: 'Round result',
  ended: 'Game over',
  idle: 'Get ready',
};

export const PAYOUT_LINES = [
  { rank: '1st', pts: '+4', note: 'Champion of the night’s game' },
  { rank: '2nd', pts: '+2', note: '' },
  { rank: '3rd', pts: '+1', note: '' },
  { rank: 'Second-last', pts: '−1', note: 'Caught at the bottom' },
  { rank: 'Last', pts: '−2', note: '' },
  { rank: 'Everyone else', pts: '0', note: '' },
];

export const rulesSections = () => [
  {
    heading: 'The idea',
    html: `<p>Every player starts with one card of each number, <b>1 to 8</b>. Each round you play <b>two cards face down</b>, see everyone else’s pairs, then secretly <b>keep one and return the other</b>.</p>
      <p>Kept cards are revealed together. Any number kept by two or more players is <b>void</b>. The <b>lowest unique number</b> wins: its owner scores that number in points plus <b>1 victory mark</b>. If every number is void, nobody scores.</p>`,
  },
  {
    heading: 'Card economy',
    html: `<ul>
        <li>The card you <b>keep</b> is used up until your deck resets.</li>
        <li>The card you <b>return</b> sits out <b>next round</b>, then returns to your hand.</li>
        <li>All 8 cards come back after rounds <b>6, 12 and 18</b> (every 6 rounds).</li>
        <li>In the 6th round of each cycle only 2 cards remain — your play is forced.</li>
      </ul>`,
  },
  {
    heading: 'Checkpoints',
    html: `<p>Every 3 rounds is a checkpoint. Your <b>tally</b> = points scored since the last checkpoint + <b>1 per victory mark you hold</b>.</p>
      <p>The highest tally is <b>Safe</b> and earns a <b>+2 bonus</b> toward your final score. Ties go to more marks → most recent round win → lower pre-game draw. Then round points reset (marks stay).</p>`,
  },
  {
    heading: 'Final score & game points',
    html: `<p>After the last round, your <b>final score</b> = card points + victory marks + <b>2 per checkpoint title</b>. Ties: more marks → most recent round win → lower pre-game draw.</p>
      <p>Final rank pays out game-night points: <b>1st +4</b>, <b>2nd +2</b>, <b>3rd +1</b>; <b>second-last −1</b>, <b>last −2</b>; everyone else 0.</p>`,
  },
  {
    heading: 'Timeouts',
    html: `<p>If the play timer runs out, your two lowest available cards are played for you. If the keep timer runs out, the lower of the two cards you played is kept.</p>
      <p>The host can pause the clock or force the current step to resolve.</p>`,
  },
];

export function renderRulesHTML() {
  return rulesSections()
    .map((s) => `<section class="ro-rule-sec"><h3>${s.heading}</h3>${s.html}</section>`)
    .join('');
}

export function tvSlides() {
  return [
    {
      kicker: 'REMOVE ONE · THE SECRET',
      title: 'Two cards down. One card kept.',
      html: `<p class="ro-slide-lead">Each player holds the cards <b>1–8</b>. Every round you play two cards face down — then, once you see the whole table, secretly keep one and return the other.</p>
        <div class="ro-slide-two">
          <div class="ro-slide-pill"><b>Step 1</b><span>Play 2 cards face down</span></div>
          <div class="ro-slide-pill"><b>Step 2</b><span>See the table, then keep 1</span></div>
        </div>
        <p class="ro-slide-note">Duplicates are void. The lowest number nobody else kept wins.</p>`,
    },
    {
      kicker: 'ROUND FLOW',
      title: 'A round in four moves',
      html: `<ul class="ro-slide-list">
          <li><b>1 · Play two.</b> Secretly choose two available cards from 1–8 and lock them in. Nobody sees them until everyone has locked in, then all pairs flip face up.</li>
          <li><b>2 · See the table.</b> Every player's pair is on the TV. Work out what everyone else is likely to keep.</li>
          <li><b>3 · Keep one.</b> Secretly keep one of your two cards and return the other. Kept cards reveal together.</li>
          <li><b>4 · Score.</b> Duplicates are void; the lowest unique kept number wins its value in card points + 1 victory mark. Then the host starts the next round.</li>
        </ul>`,
    },
    {
      kicker: 'WINNING A ROUND',
      title: 'Be unique — and be low',
      html: `<ul class="ro-slide-list">
          <li><b>Keep a number someone else also keeps → it’s void.</b> Duplicates score nothing.</li>
          <li><b>The lowest unique kept number wins.</b> Its owner scores the card’s value in points + 1 victory mark.</li>
          <li><b>Every number voided?</b> Nobody scores that round.</li>
          <li><b>Example:</b> kept cards are 2, 2, 3, 5, 5, 6, 7, 8 → 2 and 5 are void; <b>3 wins</b> (+3 points, +1 mark).</li>
        </ul>`,
    },
    {
      kicker: 'CARDS',
      title: 'Kept cards burn. Returned cards rest.',
      html: `<ul class="ro-slide-list">
          <li>A <b>kept</b> card is used up until the deck resets.</li>
          <li>A <b>returned</b> card sits out the next round, then comes back.</li>
          <li>All 8 cards reset after rounds <b>6, 12 and 18</b>.</li>
          <li>In the last round before a reset you have only <b>2 cards left</b> — no choice.</li>
        </ul>`,
    },
    {
      kicker: 'CHECKPOINTS',
      title: 'Every 3 rounds someone is Safe',
      html: `<p class="ro-slide-lead">At each checkpoint, tally = <b>points scored since the last checkpoint</b> + <b>1 per victory mark held</b>. The highest tally is <b>Safe</b> and banks <b>+2</b> toward the final score.</p>
        <p class="ro-slide-note">Ties: more marks → most recent round win → lower pre-game draw. Then round points reset — victory marks stay.</p>`,
    },
    {
      kicker: 'FINAL SCORE',
      title: 'How the winner is decided',
      html: `<p class="ro-slide-lead"><b>Final score</b> = card points + victory marks + 2 per checkpoint title.</p>
        <div class="ro-slide-table">
          <div><span>1st place</span><b>+4 game points</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
          <div><span>Everyone else</span><b>0</b></div>
        </div>
        <p class="ro-slide-note">Ranks feed the game-night scoreboard. The host picks what plays next.</p>`,
    },
  ];
}

export function stepInstruction(step) {
  if (step === 'play') return 'Pick two cards to play face down.';
  if (step === 'keep') return 'Keep one card. Return the other.';
  if (step === 'result') return 'The round resolves…';
  return '';
}
