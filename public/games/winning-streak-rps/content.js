// Winning Streak: Rock Paper Scissors — SVG Hand Emblems, TV Briefing Slides & Rules.

export const MOVE_META = Object.freeze({
  rock: {
    id: 'rock',
    label: 'ROCK',
    beats: 'Crushes Scissors',
    color: '#E6A83A',
    svg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <rect x="14" y="22" width="36" height="28" rx="11" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="3.2"/>
      <path d="M22 22v-5a4 4 0 0 1 8 0v5M30 22v-6a4 4 0 0 1 8 0v6M38 22v-4a4 4 0 0 1 8 0v7M14 31h-2a4 4 0 0 0 0 8h4" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M22 36h20" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>
    </svg>`,
  },
  paper: {
    id: 'paper',
    label: 'PAPER',
    beats: 'Covers Rock',
    color: '#7BA7D9',
    svg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M18 32V16a3.5 3.5 0 0 1 7 0v13M25 29V12a3.5 3.5 0 0 1 7 0v17M32 29V14a3.5 3.5 0 0 1 7 0v16M39 30V19a3.5 3.5 0 0 1 7 0v19c0 10-6.5 16-16 16h-2c-8.5 0-14-5.5-15-13l-2-8a3.5 3.5 0 0 1 6.7-1.9L18 34" fill="currentColor" fill-opacity=".15" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
    </svg>`,
  },
  scissors: {
    id: 'scissors',
    label: 'SCISSORS',
    beats: 'Cuts Paper',
    color: '#F25C54',
    svg: `<svg viewBox="0 0 64 64" fill="none" aria-hidden="true">
      <path d="M25 32L17 12a3.8 3.8 0 0 1 7-2.8L31 28" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <path d="M32 28l7-18.8a3.8 3.8 0 0 1 7 2.8L38 32" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round"/>
      <rect x="17" y="30" width="28" height="22" rx="10" fill="currentColor" fill-opacity=".16" stroke="currentColor" stroke-width="3.2"/>
      <path d="M25 40h12" stroke="currentColor" stroke-width="2.6" stroke-linecap="round" opacity=".55"/>
    </svg>`,
  },
});

export function moveIconHTML(moveId, cls = '') {
  const m = MOVE_META[moveId];
  if (!m) return `<span class="ws-move-ico is-hidden ${cls}">?</span>`;
  return `<span class="ws-move-ico is-${m.id} ${cls}" style="--move-accent:${m.color}">${m.svg}</span>`;
}

export function tvSlides(view) {
  const n = view?.totalPlayers || 5;
  const turnSec = Math.round((view?.durations?.turn || 15000) / 1000);
  return [
    {
      kicker: 'WINNING STREAK SERIES · 1 OF 4',
      title: 'Step up and run the table',
      body: `Every player gets one full run as the Challenger in seat order (#1 through #${n}). When it is your turn, you face every other player one by one at Rock Paper Scissors.`,
      accent: '#F25C54',
    },
    {
      kicker: 'WINNING STREAK SERIES · 2 OF 4',
      title: 'Win to keep going. One loss ends it.',
      body: `Player #1 faces #2, #3, #4... in order. Player #2 faces #1, #3, #4... Every win adds +1 to your streak. Draws replay immediately. One loss ends your run right there.`,
      accent: '#E6A83A',
    },
    {
      kicker: 'WINNING STREAK SERIES · 3 OF 4',
      title: `${turnSec} seconds to read your rival`,
      body: 'Only the two players on stage pick secretly on their phones. Everyone else watches live on the TV as both hands reveal together.',
      accent: '#7BA7D9',
    },
    {
      kicker: 'WINNING STREAK SERIES · 4 OF 4',
      title: 'Longest streak wins — ties fight it out',
      body: 'Highest streak takes 1st place and +4 ◆ Gems. Tied for 1st between 2 players? Best of 3 face-off! 3 or more tied for 1st? They run their own Winning Streak!',
      accent: '#2FB37E',
    },
  ];
}

export function renderRulesHTML() {
  return `
    <div class="ws-rules-doc">
      <h3>Winning Streak: Rock Paper Scissors</h3>
      <p>A live head-to-head gauntlet for 5+ players. Every player takes a turn in the spotlight trying to chain the longest undefeated Rock Paper Scissors streak against the rest of the room.</p>
      <h4>1. Seat Order &amp; The Gauntlet</h4>
      <ul>
        <li>Everyone draws a secret seat number (#1 to #N) before Round 1.</li>
        <li><strong>#1 starts</strong> and faces #2, #3, #4, #5... in order.</li>
        <li>Next, <strong>#2 starts</strong> and faces #1, #3, #4, #5... in order — and so on until everyone has had a run.</li>
      </ul>
      <h4>2. Clashes &amp; Streaks</h4>
      <ul>
        <li>Rock crushes Scissors, Scissors cuts Paper, Paper covers Rock.</li>
        <li><strong>Win:</strong> +1 to your streak and move immediately to the next rival.</li>
        <li><strong>Draw:</strong> Throw again right away — no streak lost.</li>
        <li><strong>Loss:</strong> Your run ends immediately and your streak is locked in.</li>
      </ul>
      <h4>3. Tiebreakers for 1st Place</h4>
      <ul>
        <li><strong>2 players tied for 1st:</strong> Sudden-death <strong>Best of 3</strong> face-off (first to 2 wins takes the crown).</li>
        <li><strong>3+ players tied for 1st:</strong> Those tied players play their own mini <strong>Winning Streak</strong> against each other!</li>
      </ul>
      <h4>4. Game-Night ◆ Gems Payout</h4>
      <p>1st: <strong>+4 ◆</strong> · 2nd: <strong>+2 ◆</strong> · 3rd: <strong>+1 ◆</strong> · 2nd-last: <strong>−1 ◆</strong> · Last: <strong>−2 ◆</strong></p>
    </div>`;
}
