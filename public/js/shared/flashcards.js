// Shared Swipeable "How It Works" Visual Flashcards for all 8 Whisoo games.
// Every card pairs authentic in-game visuals (cards, dice, revolver cylinder,
// hold-to-bid clock, 95% AI meter, equation cards, virus seat ring, gems/bombs)
// with Grade-4 plain-English copy so any newcomer gets the game in 15 seconds.
import { esc } from './util.js';

// ---------------------------------------------------------------------------
// 8 Games × 4 Flashcards (32 cards total)
// ---------------------------------------------------------------------------

export const GAME_FLASHCARDS = {
  'remove-one': [
    {
      tag: '1 · THE GOAL',
      title: 'Keep the lowest unique number',
      body: 'You want the smallest card left on the table that nobody else picked.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-ro-reveal">
          <div class="fc-ro-card is-clash"><span>1</span><em>CLASH</em></div>
          <div class="fc-ro-card is-clash"><span>1</span><em>CLASH</em></div>
          <div class="fc-ro-card is-win"><span>2</span><em>WINS +1</em></div>
          <div class="fc-ro-card"><span>4</span><em>SAFE</em></div>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Pick two, then drop one',
      body: 'Tap two cards in secret. Everyone sees both on TV, then you drop one.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-ro-hand">
          <div class="fc-ro-row">
            <span class="fc-mini-card">1</span>
            <span class="fc-mini-card is-lift">2</span>
            <span class="fc-mini-card">3</span>
            <span class="fc-mini-card is-drop">4<i>DROP</i></span>
            <span class="fc-mini-card">5</span>
            <span class="fc-mini-card">6</span>
          </div>
          <div class="fc-caption-pill">PICK 2 IN SECRET → DROP 1 AFTER REVEAL</div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'Matching cards cancel out',
      body: 'If two players keep the same number, both cancel out. Read the room before you lock in.',
      tone: 'flame',
      scene: `
        <div class="fc-scene fc-ro-clash">
          <div class="fc-clash-pair">
            <span class="fc-ro-card is-clash"><span>1</span></span>
            <span class="fc-x-badge">✕</span>
            <span class="fc-ro-card is-clash"><span>1</span></span>
          </div>
          <span class="fc-arrow">→</span>
          <div class="fc-ro-card is-win"><span>3</span><em>WINNER</em></div>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Score most in 3 rounds',
      body: 'Win rounds to stack points over 3 rounds. Highest total score takes the win.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-bars">
          <div class="fc-bar-row is-top"><b>Maya</b><i style="width:92%"></i><span>3 PTS · #1</span></div>
          <div class="fc-bar-row"><b>Leo</b><i style="width:62%"></i><span>2 PTS</span></div>
          <div class="fc-bar-row"><b>Zoe</b><i style="width:34%"></i><span>1 PT</span></div>
        </div>`,
    },
  ],

  'russian-roulette': [
    {
      tag: '1 · THE GOAL',
      title: 'Outsmart the spinning gun',
      body: 'Sit around the gun with one chamber per player. Six or more players load 2 bullets; five or fewer load 1.',
      tone: 'flame',
      scene: `
        <div class="fc-scene fc-rr-cyl">
          <svg class="fc-cyl-svg" viewBox="0 0 120 120" aria-hidden="true">
            <circle cx="60" cy="60" r="52" fill="#161412" stroke="#E6A83A" stroke-width="3"/>
            <circle cx="60" cy="60" r="10" fill="#2A2622" stroke="#E6A83A" stroke-width="2"/>
            <circle cx="60" cy="24" r="13" fill="#E03C31" stroke="#F4EFE4" stroke-width="2"/>
            <circle cx="91" cy="42" r="13" fill="#0C0B0A" stroke="#5A534A" stroke-width="2"/>
            <circle cx="91" cy="78" r="13" fill="#0C0B0A" stroke="#5A534A" stroke-width="2"/>
            <circle cx="60" cy="96" r="13" fill="#E03C31" stroke="#F4EFE4" stroke-width="2"/>
            <circle cx="29" cy="78" r="13" fill="#0C0B0A" stroke="#5A534A" stroke-width="2"/>
            <circle cx="29" cy="42" r="13" fill="#0C0B0A" stroke="#5A534A" stroke-width="2"/>
          </svg>
          <div class="fc-cyl-legend">
            <span class="fc-dot-pill is-red">● 6+ ALIVE: 2 BULLETS</span>
            <span class="fc-dot-pill">○ ≤5 ALIVE: 1 BULLET</span>
          </div>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Peek, rotate, or move bullets',
      body: 'Take turns from #1 to #N and back. Use 1 Open move and 1 Secret move to peek, rotate, or slide a bullet.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-trio">
          <div class="fc-token-card is-sky"><b>PEEK</b><span>Check 1–2 slots</span><em>OPEN/SECRET</em></div>
          <div class="fc-token-card is-spot"><b>ROTATE</b><span>Spin 1 step</span><em>CW / CCW</em></div>
          <div class="fc-token-card is-mint"><b>SHIFT</b><span>Slide 1 bullet</span><em>LEFT / RIGHT</em></div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'Buy extra moves in secret',
      body: 'Spend 1 point for an extra Open move, or 2 points for a silent Secret move. Costs come off at the end.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-rr-pull">
          <div class="fc-split-outcomes">
            <span class="fc-pill is-mint">+1 OPEN · 1 PT (PUBLIC)</span>
            <span class="fc-pill is-flame">+1 SECRET · 2 PTS (SILENT)</span>
          </div>
          <div class="fc-caption-pill">SNAKE ORDER: #1 → #N → #1</div>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Survive clockwise firing',
      body: 'When turns end, the Host fires clockwise from #1 to #N. Dodge live bullets and be the last player standing.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-ring">
          <span class="fc-seat is-out">#1</span>
          <span class="fc-seat is-out">#2</span>
          <span class="fc-seat is-winner">#3 ★</span>
          <span class="fc-seat is-out">#4</span>
          <span class="fc-seat is-out">#5</span>
          <span class="fc-seat is-out">#6</span>
        </div>`,
    },
  ],

  virus: [
    {
      tag: '1 · THE GOAL',
      title: 'Cure the virus or hide',
      body: 'Citizens try to stop a deadly outbreak. Secret Terrorists try to infect the room without getting caught.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-versus">
          <div class="fc-team-box is-sky">
            <span class="fc-team-ico">✚</span>
            <b>CITIZENS</b>
            <span>Find the cure</span>
          </div>
          <span class="fc-vs">VS</span>
          <div class="fc-team-box is-flame">
            <span class="fc-team-ico">☣</span>
            <b>TERRORISTS</b>
            <span>Hide &amp; infect</span>
          </div>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Check your secret phone role',
      body: 'Your phone shows your secret role. Talk to friends, trade clues, and tap your move each round.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-secret-role">
          <div class="fc-role-card">
            <span class="fc-role-lock">PRIVATE · YOUR PHONE</span>
            <b>RESEARCHER</b>
            <span>Work with your partner to build the cure</span>
          </div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'The virus jumps between neighbors',
      body: 'Every round, the virus spreads to nearby seat numbers. Infected players are out two rounds later.',
      tone: 'flame',
      scene: `
        <div class="fc-scene fc-virus-spread">
          <span class="fc-seat is-safe">#2</span>
          <span class="fc-spread-arr">←</span>
          <span class="fc-seat is-infected">#3 ☣</span>
          <span class="fc-spread-arr">→</span>
          <span class="fc-seat is-infected">#4 ☣</span>
          <div class="fc-caption-pill is-flame">OUT IN 2 ROUNDS WITHOUT ANTIDOTE</div>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Cure it or catch both',
      body: 'Citizens win by finishing 2 cure missions or catching both Terrorists. Terrorists win if the room falls.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-virus-win">
          <div class="fc-win-track">
            <span>CURE MISSIONS</span>
            <div class="fc-checks"><b class="is-on">✓</b><b class="is-on">✓</b></div>
          </div>
          <div class="fc-caption-pill is-mint">CURE 2 / 2 OR CATCH BOTH TERRORISTS</div>
        </div>`,
    },
  ],

  'time-auction': [
    {
      tag: '1 · THE GOAL',
      title: 'Spend seconds to buy gems',
      body: 'Everyone starts with 5 minutes on their phone. Use your clock like money to win gems on TV.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-ta-clock">
          <div class="fc-clock-box"><span>YOUR CLOCK</span><b>05:00</b></div>
          <span class="fc-arrow">→</span>
          <div class="fc-gem-box"><span>RUBY LOT</span><b>18 PTS</b></div>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Hold your button in secret',
      body: 'When a gem appears on TV, hold your phone button. Let go when you want to stop bidding.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-ta-hold">
          <div class="fc-hold-btn">
            <b>HOLD TO BID</b>
            <span>04.20s SPENT…</span>
          </div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'Every second spent is gone',
      body: 'Longest hold wins the gem. Win or lose, you never get back the seconds you burned.',
      tone: 'flame',
      scene: `
        <div class="fc-scene fc-bars">
          <div class="fc-bar-row is-top"><b>Maya</b><i style="width:88%"></i><span>4.2s · WINS GEM</span></div>
          <div class="fc-bar-row is-loss"><b>Kai</b><i style="width:81%"></i><span>3.9s · LOST TIME</span></div>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Collect the highest gem score',
      body: 'Save time for big gems and bait rivals into overspending. Highest gem total wins the game.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-ta-shelf">
          <span class="fc-gem-pill is-gold">◆ RUBY 18</span>
          <span class="fc-gem-pill is-sky">◆ SAPPHIRE 12</span>
          <span class="fc-gem-pill is-mint">TOTAL: 30 PTS ★</span>
        </div>`,
    },
  ],

  'equation-high-low': [
    {
      tag: '1 · THE GOAL',
      title: 'Make 20 or make 1',
      body: 'Build a math answer close to 20 or close to 1. Bet your chips like poker along the way.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-ehl-targets">
          <div class="fc-ehl-pill is-high"><span>HIGH</span><b>20</b></div>
          <div class="fc-ehl-pot"><span>POT</span><b>42</b></div>
          <div class="fc-ehl-pill is-low"><span>LOW</span><b>1</b></div>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Bet chips, then build math',
      body: 'Get 1 secret card, 3 open numbers, and math signs. Check, Call, Raise, or Fold, then make your math.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-ehl-formula">
          <div class="fc-ehl-eq">
            <span class="fc-eq-card is-gold">8</span>
            <span class="fc-eq-op">×</span>
            <span class="fc-eq-card is-silver">2</span>
            <span class="fc-eq-op">+</span>
            <span class="fc-eq-card is-bronze">4</span>
            <span class="fc-eq-op">÷</span>
            <span class="fc-eq-card is-dirt">1</span>
            <span class="fc-eq-res">= 20</span>
          </div>
          <div class="fc-caption-pill">1 SECRET CARD + 3 OPEN CARDS</div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'Go High, Low, or Swing',
      body: 'Closest to 20 or 1 wins half the pot. Pick Swing to win both, or get zero if you miss.',
      tone: 'flame',
      scene: `
        <div class="fc-scene fc-trio">
          <div class="fc-token-card is-spot"><b>HIGH</b><span>Close to 20</span><em>50%</em></div>
          <div class="fc-token-card is-sky"><b>LOW</b><span>Close to 1</span><em>50%</em></div>
          <div class="fc-token-card is-flame"><b>SWING</b><span>Win BOTH</span><em>100% or 0</em></div>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Finish with the most chips',
      body: 'Bluff weak hands, trap greedy players, and stack the pot. The player with the most chips wins.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-bars">
          <div class="fc-bar-row is-top"><b>Zoe</b><i style="width:94%"></i><span>54 CHIPS · #1</span></div>
          <div class="fc-bar-row"><b>Maya</b><i style="width:62%"></i><span>36 CHIPS</span></div>
          <div class="fc-bar-row"><b>Leo</b><i style="width:30%"></i><span>18 CHIPS</span></div>
        </div>`,
    },
  ],

  'hidden-word': [
    {
      tag: '1 · THE GOAL',
      title: 'Hit 95% to open guessing',
      body: 'The clue-giver gives clues until the meter hits 95%. Then everyone else gets a timed window to guess.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-hw-link">
          <div class="fc-hw-secret"><span>SECRET WORD</span><b>OCEAN</b></div>
          <span class="fc-arrow">→</span>
          <div class="fc-hw-meter-box"><span>AI METER</span><b>95%+</b></div>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Give clues, then everyone guesses',
      body: 'Everyone submits a guess before time runs out. Every right guess earns 1 point — speed does not matter.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-bars">
          <div class="fc-bar-row"><b>water</b><i style="width:74%"></i><span>74%</span></div>
          <div class="fc-bar-row"><b>wave</b><i style="width:88%"></i><span>88%</span></div>
          <div class="fc-bar-row is-top"><b>pacific</b><i style="width:96%"></i><span>96% 🔥</span></div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'Stump the room for big points',
      body: 'If nobody guesses right, the clue-giver scores +2, then +4 more, then +6 more. Spend 1 point for a 2nd guess.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-trio">
          <div class="fc-token-card is-spot"><b>STAGE 1</b><span>No right guess</span><em>+2 PTS</em></div>
          <div class="fc-token-card is-sky"><b>STAGE 2</b><span>No right guess</span><em>+4 EXTRA</em></div>
          <div class="fc-token-card is-mint"><b>STAGE 3</b><span>No right guess</span><em>+6 EXTRA</em></div>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Take turns from #1 to #N',
      body: 'After each word, the next player becomes clue-giver. Most points after all turns wins.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-bars">
          <div class="fc-bar-row is-top"><b>Maya</b><i style="width:94%"></i><span>14 PTS · #1</span></div>
          <div class="fc-bar-row"><b>Leo</b><i style="width:66%"></i><span>10 PTS</span></div>
          <div class="fc-bar-row"><b>Sam</b><i style="width:40%"></i><span>6 PTS</span></div>
        </div>`,
    },
  ],

  'rules-race': [
    {
      tag: '1 · THE GOAL',
      title: 'Race to the finish tile',
      body: 'Move your piece across the board from Start to Finish. Use secret rules to jump ahead of the pack.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-race-track">
          <span class="fc-tile is-start">GO</span>
          <span class="fc-tile">1</span>
          <span class="fc-tile is-p1">2<i>#1</i></span>
          <span class="fc-tile is-office">OFF</span>
          <span class="fc-tile is-p2">4<i>#2</i></span>
          <span class="fc-tile is-finish">FIN</span>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Pick a rule and roll',
      body: 'Pick 1 secret rule (shorter goes earlier). Roll 1, 2, 3, Prison, or Escape to move.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-race-roll">
          <div class="fc-die-mini"><b>3</b><span>DIE</span></div>
          <div class="fc-die-mini is-red"><b>|||</b><span>PRISON</span></div>
          <div class="fc-die-mini is-sky"><b>⇥</b><span>ESCAPE</span></div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'Group Rules beat Personal Rules',
      body: 'Land on an Office tile to set a public Group Rule. Group Rules always beat Personal Rules.',
      tone: 'flame',
      scene: `
        <div class="fc-scene fc-race-override">
          <div class="fc-rule-pill is-group">GROUP RULE · WINS FIRST</div>
          <span class="fc-override-arrow">▲ BEATS</span>
          <div class="fc-rule-pill is-personal">SECRET PERSONAL RULE</div>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Cross the finish line first',
      body: 'Watch how other players move, guess their secret rules, and block them. First piece to Finish wins.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-race-win">
          <div class="fc-tile is-finish is-big">FINISH ★</div>
          <div class="fc-caption-pill is-mint">1ST +4 · 2ND +2 · 3RD +1</div>
        </div>`,
    },
  ],

  'gem-black-market': [
    {
      tag: '1 · THE GOAL',
      title: 'Hold hot gems, ditch bombs',
      body: 'Everyone starts with 1 secret Gem or Bomb. Trade up before the market closes.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-versus">
          <div class="fc-team-box is-mint">
            <span class="fc-team-ico">◆</span>
            <b>EMERALD</b>
            <span>Score big pts</span>
          </div>
          <span class="fc-vs">VS</span>
          <div class="fc-team-box is-flame">
            <span class="fc-team-ico">●</span>
            <b>BOMB</b>
            <span>−6 pts trap</span>
          </div>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Bid early, then force swaps',
      body: 'Bid for an early turn, then pick anyone to swap cards with. Spend 1 point to spy on top-paying gems.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-gbm-swap">
          <span class="fc-seat is-winner">YOU</span>
          <span class="fc-swap-ico">⇄</span>
          <span class="fc-seat">RIVAL</span>
          <div class="fc-caption-pill">SPY ON BUYERS (−1 PT)</div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'Dump bombs for +3 points',
      body: 'Pass a Bomb onto someone else to score +3 points right away. Just make sure it never comes back.',
      tone: 'flame',
      scene: `
        <div class="fc-scene fc-gbm-bomb">
          <div class="fc-bomb-card">BOMB</div>
          <span class="fc-arrow">→</span>
          <span class="fc-seat is-infected">RIVAL</span>
          <span class="fc-pill is-mint">+3 PTS NOW</span>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Win big with your partner',
      body: 'At the end, your score multiplies with one secret partner. Highest final total wins.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-gbm-mult">
          <span class="fc-mult-box"><b>YOU</b><em>12</em></span>
          <span class="fc-mult-x">×</span>
          <span class="fc-mult-box"><b>PARTNER</b><em>10</em></span>
          <span class="fc-mult-eq">= 120 ★</span>
        </div>`,
    },
  ],

  'winning-streak-rps': [
    {
      tag: '1 · THE GOAL',
      title: 'Chain the longest win streak',
      body: 'Every player gets one turn as the Challenger. Beat rivals one by one at Rock Paper Scissors — longest streak wins.',
      tone: 'flame',
      scene: `
        <div class="fc-scene fc-versus">
          <div class="fc-team-box is-spot">
            <span class="fc-team-ico">#1</span>
            <b>CHALLENGER</b>
            <span>Faces #2→#3→#4→#5</span>
          </div>
          <span class="fc-vs">VS</span>
          <div class="fc-team-box is-flame">
            <span class="fc-team-ico">⚡</span>
            <b>THE TABLE</b>
            <span>1 loss ends run</span>
          </div>
        </div>`,
    },
    {
      tag: '2 · WHAT YOU DO',
      title: 'Throw in secret on your phone',
      body: 'Player #1 faces #2, #3, #4, #5 in order. Then #2 faces #1, #3, #4, #5. Draws replay right away until someone wins.',
      tone: 'spot',
      scene: `
        <div class="fc-scene fc-trio">
          <div class="fc-token-card is-spot"><b>ROCK</b><span>Crushes Scissors</span><em>THROW</em></div>
          <div class="fc-token-card is-sky"><b>PAPER</b><span>Covers Rock</span><em>THROW</em></div>
          <div class="fc-token-card is-flame"><b>SCISSORS</b><span>Cuts Paper</span><em>THROW</em></div>
        </div>`,
    },
    {
      tag: '3 · THE TWIST',
      title: 'Ties for 1st fight it out',
      body: '2 tied for 1st play a Best of 3. 3 or more tied run their own mini Winning Streak.',
      tone: 'sky',
      scene: `
        <div class="fc-scene fc-rr-pull">
          <div class="fc-split-outcomes">
            <span class="fc-pill is-spot">2-WAY TIE → BEST OF 3</span>
            <span class="fc-pill is-flame">3+ TIED → MINI STREAK</span>
          </div>
        </div>`,
    },
    {
      tag: '4 · HOW YOU WIN',
      title: 'Hold the crown for +4 ◆ Gems',
      body: 'Outlast every challenger to finish #1 and collect +4 ◆ Gems toward tonight’s scoreboard.',
      tone: 'mint',
      scene: `
        <div class="fc-scene fc-bars">
          <div class="fc-bar-row is-top"><b>Maya</b><i style="width:94%"></i><span>4 STREAK · #1</span></div>
          <div class="fc-bar-row"><b>Leo</b><i style="width:68%"></i><span>3 STREAK</span></div>
          <div class="fc-bar-row"><b>Zoe</b><i style="width:44%"></i><span>2 STREAK</span></div>
        </div>`,
    },
  ],
};

export function flashcardsForGame(gameId) {
  return GAME_FLASHCARDS[gameId] || null;
}

// ---------------------------------------------------------------------------
// Short Plain-English Intros & Detailed Dumb-Simple Rulebooks for All 8 Games
// ---------------------------------------------------------------------------

export const GAME_EXPLORE_DETAILS = {
  'remove-one': {
    intro: 'Pick 2 number cards, reveal both, then drop 1. Lowest card nobody else kept wins!',
    inPlay: 'On TV you see everyone’s 2 revealed cards. On your phone you pick and drop in secret.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'Everyone has the exact same set of number cards (1 through 8). Each round, you want to finish with the smallest number that nobody else kept.',
      },
      {
        heading: 'How Each Round Plays (Step by Step)',
        steps: [
          'Pick 2 cards on your phone in secret and tap Lock In.',
          'Once everyone locks in, the TV shows both cards each player picked.',
          'Now look at the TV and guess what others will drop! Pick 1 of your 2 cards to keep, and drop the other back to your hand.',
          'The TV reveals everyone’s final kept card at the same time.',
        ],
      },
      {
        heading: 'The Clash Rule',
        bullets: [
          'If two or more players keep the same number, those matching cards cancel out and score nothing.',
          'Whoever holds the smallest unique number left wins the round and scores 1 point.',
          'If every single card clashes, nobody scores that round.',
          'The card you kept is used up for the rest of the game; the card you dropped returns to your hand.',
        ],
      },
      {
        heading: 'How You Win',
        body: 'Score the exact number of each card you win with. Highest total score takes 1st place (+4 ◆ gems, 2nd +2 ◆, 3rd +1 ◆, last −2 ◆).',
      },
    ],
  },

  'russian-roulette': {
    intro: 'Sit around a spinning revolver. Peek, rotate, or move bullets openly or in secret before it fires clockwise.',
    inPlay: 'The TV shows everyone seated around the central gun. Your phone holds your secret moves and private notebook.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'Players sit in a circle (#1 to #N) around a revolver. The gun always has one chamber per living player, labeled A, B, C, and so on. Dodge live bullets and be the last player standing.',
      },
      {
        heading: 'How the Gun Loads',
        bullets: [
          '6 or more players alive: 2 live bullets are loaded (2 people are eliminated this round).',
          '5 or fewer players alive: 1 live bullet is loaded (1 person is eliminated this round).',
          'At the start of each round, Chamber A points at Seat #1, Chamber B points at Seat #2, and so on around the circle.',
        ],
      },
      {
        heading: 'Step-by-Step: Modifying the Gun (#1 → #N → #1)',
        steps: [
          'Before any shots fire, players take turns from Seat #1 up to #N, and then immediately back down from #N to #1.',
          'Each round, you get 1 free Open move (the TV announces what action you took, while any peek or shift answer stays private on your phone) and 1 free Secret move (completely hidden from the table).',
          'On your turn, pick any move: Peek (check 2 chambers when 2 bullets are loaded, or 1 chamber when 1 bullet is loaded), Rotate (spin the cylinder 1 notch left or right), or Move 1 Bullet (try sliding a bullet 1 slot left or right).',
          'Need another move? On your turn you can buy +1 Open move for 1 game point (announced to everyone) or +1 Secret move for 2 game points (100% silent — nobody knows!). All spent points come off only at the very end of the game.',
        ],
      },
      {
        heading: 'Clockwise Firing & Winning',
        body: 'After all turns finish, the Host starts firing. The gun rotates clockwise from #1 to #N on its own. Click means you survived! Bang means you are out. Survivors keep playing in smaller cylinders until 1 player is left (+4 points for 1st, +2 for 2nd, +1 for 3rd, minus any extra-move points spent).',
      },
    ],
  },

  virus: {
    intro: 'A secret outbreak hits the room. Citizens work together to cure it while hidden Terrorists spread the infection.',
    inPlay: 'The TV shows who is healthy, infected, or out. Your phone hides your secret role, partner, and night actions.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'Every player gets a secret seat number (#1 to #N) and a secret role on their phone. Citizens try to stop the virus or catch both Terrorists. Secret Terrorists try to infect everyone without getting caught.',
      },
      {
        heading: 'The Two Teams (Plus Wildcards)',
        bullets: [
          'Citizens (Ordinary Citizens, Researchers, Officer, Reporter, Journalist): Win by finishing 2 cure missions OR catching both Terrorists.',
          'Terrorists (2 secret partners): Know each other. Win if all Citizens fall (or if a Terrorist survives to the end of Round 7 in an 8-player game).',
          'Fanatic (in 9+ player games): Wants to get infected and survive on their own terms — check your phone card if you draw them!',
        ],
      },
      {
        heading: 'How Each Round Plays',
        steps: [
          'Talk out loud with the room! Bluff, share clues, or make deals while the round clock ticks.',
          'On your phone, tap your secret action (for example: test yourself, give an antidote, investigate someone, run a cure mission, or spread the virus).',
          'At the end of the round, the virus jumps 1 seat left and 1 seat right to neighbors (wrapping around from #N back to #1).',
          'Anyone infected without an antidote is eliminated 2 rounds later. One secret Citizen holds natural Antibodies and cures the virus when passing through them!',
        ],
      },
      {
        heading: 'Secret Role Guesses & Winning',
        body: 'Once per game, you can seal a secret guess on who holds another role. Winning team members earn game points, and players whose roles stay unguessed earn a Secret Keeper bonus!',
      },
    ],
  },

  'time-auction': {
    intro: 'You start with 5 minutes on your clock. Hold your button in secret to bid seconds and buy gems!',
    inPlay: 'The TV puts one precious gem up for auction at a time. Your phone is your private countdown clock and Hold-to-Bid button.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'Your clock is your wallet. Everyone starts with 5:00 on their phone and spends real seconds to outbid everyone else for gems shown on TV.',
      },
      {
        heading: 'How Each Auction Round Plays',
        steps: [
          'A gem appears on the TV showing how many points it is worth.',
          'When bidding opens, press and hold the big Hold-to-Bid button on your phone for as long as you want to spend.',
          'Watch your personal seconds drain while you hold. Let go whenever you want to stop bidding.',
          'Nobody can see how long anyone else held until everyone lets go (or the timer runs out).',
        ],
      },
      {
        heading: 'The Big Catch',
        bullets: [
          'The single player who held the longest wins the gem and adds its points to their score.',
          'Win or lose, every second you spent is gone forever! Do not burn your whole clock fighting over one small gem.',
          'If two players tie to the exact millisecond, the gem goes unclaimed and both still lose the time they spent.',
        ],
      },
      {
        heading: 'How You Win',
        body: 'After all gem lots are auctioned, the player with the highest total gem score wins (+4 for 1st, +2 for 2nd, +1 for 3rd).',
      },
    ],
  },

  'equation-high-low': {
    intro: 'Poker meets simple math. Bet chips, then arrange your 4 number cards to hit close to 20 or close to 1.',
    inPlay: 'The TV shows everyone’s 3 open cards and the chip pot. Your phone hides your 1 secret card and lets you bet & build your equation.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'You get 4 number cards (1 secret card only you see + 3 open cards everyone sees) and math signs (+, −, ×, ÷, and sometimes √). Bet chips like poker, then build an answer close to 20 (High) or close to 1 (Low).',
      },
      {
        heading: 'How Each Hand Plays',
        steps: [
          'Everyone pays a small ante into the pot and gets their cards.',
          'Betting rounds work just like poker: Check, Call, Raise, or Fold on your phone.',
          'If everyone else folds, the last player left wins the whole pot without showing their secret card!',
          'If 2+ players stay in, everyone privately arranges their 4 numbers + signs on their phone and chooses High (aim for 20), Low (aim for 1), or Swing (try to win BOTH!).',
        ],
      },
      {
        heading: 'Splitting the Pot & Swing',
        bullets: [
          'Standard math order applies (× and ÷ happen before + and −). Your phone calculates your live answer as you tap!',
          'Closest answer to 20 wins half the pot (High). Closest answer to 1 wins the other half (Low).',
          'Pick Swing to go for 100% of the pot — you must beat everyone on BOTH High and Low, or you win zero!',
          'Ties break by card rank/color (Gold beats Silver beats Bronze).',
        ],
      },
      {
        heading: 'How You Win',
        body: 'After all hands finish, the player holding the most chips wins the game (+4 for 1st, +2 for 2nd, +1 for 3rd).',
      },
    ],
  },

  'hidden-word': {
    intro: 'Give clever clues until the AI meter hits 95%. Then everyone races the clock to guess your secret word!',
    inPlay: 'The TV shows every clue and its closeness meter (0–100%). Your phone lets you type clues or submit guesses.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'Players take turns from #1 to #N being the Clue-Giver. The Clue-Giver tries to reach 95% on the AI closeness meter using tricky clues, while everyone else tries to guess the secret word.',
      },
      {
        heading: 'How Each Turn Plays',
        steps: [
          'The Clue-Giver secretly picks a hidden word on their phone.',
          'They type one-word clues. The AI scores each clue from 0% to 100% based on how closely it connects to the secret word.',
          'The moment a clue hits 95% or higher, a guessing timer opens! Every other player submits their guess on their phone.',
          'Speed does not matter — every single player who submits the exact right word before time runs out scores +1 point!',
        ],
      },
      {
        heading: 'Stumping the Room & Extra Guesses',
        bullets: [
          'If nobody guesses the word on the 1st clue window, the Clue-Giver scores +2 points and gives another 95%+ clue.',
          'Stump the room a 2nd time → +4 extra points! Stump them a 3rd time → +6 extra points!',
          'Any guesser who already has at least 1 point can spend 1 point during guessing to submit 1 extra guess.',
          'As soon as at least one person guesses right, the turn ends and the next player in order becomes the Clue-Giver.',
        ],
      },
      {
        heading: 'How You Win',
        body: 'Every player gets the same number of turns as Clue-Giver (2–5 turns, chosen by the Host). Highest score at the end wins!',
      },
    ],
  },

  'rules-race': {
    intro: 'Race across a board where players secretly write the rules. Guess rivals’ rules and override them with Group Rules!',
    inPlay: 'The TV shows the live race board, dice rolls, and public Group Rules. Your phone holds your secret Personal Rule.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'Roll a special die to move your piece from Start to Finish. The twist: every player secretly chooses a Personal Rule that triggers extra moves, swaps, or traps when certain things happen!',
      },
      {
        heading: 'How Each Turn Plays',
        steps: [
          'Before racing, pick 1 secret Personal Rule from 4 choices on your phone. Shorter rules let you roll earlier in turn order!',
          'On your turn, roll the die: 1, 2, 3 (move forward), Prison (go to Jail), or Escape (get out of Jail and roll again).',
          'Watch the TV carefully after every roll: first all public Group Rules fire in order (#1 to #N), and then secret Personal Rules fire in order (#1 to #N).',
          'Pay attention to sudden jumps or setbacks — that is how you figure out your friends’ secret rules!',
        ],
      },
      {
        heading: 'Group Rules Beat Personal Rules',
        bullets: [
          'Land on an Office tile to create a public Group Rule that affects the whole board.',
          'If a Group Rule and a Personal Rule ever clash, the Group Rule always wins.',
          'Personal rules that say "anyone" apply only to other players — never to the person who owns that rule.',
        ],
      },
      {
        heading: 'How You Win',
        body: 'First player to reach the Finish tile takes 1st place (+4 points), followed by 2nd (+2) and 3rd (+1).',
      },
    ],
  },

  'gem-black-market': {
    intro: 'Trade secret Gems and Bombs around the table, spy on what buyers want, and multiply your score with a secret partner.',
    inPlay: 'The TV shows the open market and swap turn order. Your phone hides your Gem/Bomb card, spy clues, and secret partner.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'Everyone starts with 1 hidden card — either a valuable Gem or a −6 point Bomb. Force swaps with other players so you finish holding high-value Gems and zero Bombs.',
      },
      {
        heading: 'How Each Round Plays',
        steps: [
          'Secretly bid points on your phone to go earlier in the swap order (highest bid goes first).',
          'On your turn, you MUST swap your card with another player, one of the market buyer slots, or the trash pile.',
          'Swaps run once down the turn order (#1 to #N) and then once back in reverse (#N to #1).',
          'Need inside info? Spend 1 point on your phone to spy privately on which gems pay the highest bonus this round.',
        ],
      },
      {
        heading: 'Passing Bombs & Secret Partners',
        bullets: [
          'Pass a Bomb onto someone else during a swap to earn +3 points right away — just hope nobody passes it back to you!',
          'Holding a Bomb when the round closes costs you −6 points.',
          'Every player is secretly linked to 1 partner (your phone shows who). At the end of the game, your final score multiplies with your partner’s score!',
        ],
      },
      {
        heading: 'How You Win',
        body: 'Help your secret partner finish strong while dumping Bombs on rivals. Highest final multiplied score wins!',
      },
    ],
  },

  'winning-streak-rps': {
    intro: 'Step up in seat order and challenge every other player one by one at Rock Paper Scissors. One loss ends your run — longest streak takes 1st.',
    inPlay: 'The TV spotlights the live 1v1 clash, streak counter, and rival queue. Only the two active players lock in secretly on their phones.',
    rules: [
      {
        heading: 'The Big Idea',
        body: 'Winning Streak: Rock Paper Scissors (part of the Winning Streak Series) is a fast, loud gauntlet for 5+ players. Everyone gets one full shot at running the table.',
      },
      {
        heading: 'How the Gauntlet Runs',
        steps: [
          'Before Round 1, every player taps their phone to draw a secret Gauntlet Seat (#1 to #N).',
          'Seat #1 steps up first and faces #2, #3, #4, #5… one by one in order.',
          'Each clash is standard Rock Paper Scissors locked in secretly on phones. Win to add +1 to your streak and move straight to the next rival. Draws replay immediately.',
          'One loss ends your run and locks in your streak. Then Seat #2 steps up to face #1, #3, #4, #5… until everyone has had a turn.',
        ],
      },
      {
        heading: 'Tiebreakers for 1st Place',
        bullets: [
          'Exactly 2 players tied for 1st: they battle head-to-head in a Best of 3 face-off (first to 2 wins takes the crown).',
          '3 or more players tied for 1st: only the tied players enter their own mini Winning Streak against each other until 1st place is decided!',
        ],
      },
      {
        heading: 'How You Win',
        body: 'Finish with the longest winning streak (or win the tiebreaker) to take 1st place and +4 ◆ Gems toward tonight’s scoreboard.',
      },
    ],
  },
};

export function gameExploreDetails(gameId) {
  return GAME_EXPLORE_DETAILS[gameId] || null;
}

export function plainRulesHTML(gameId) {
  const details = GAME_EXPLORE_DETAILS[gameId];
  if (!details || !Array.isArray(details.rules)) return '';
  return details.rules
    .map((sec) => {
      let inner = '';
      if (sec.body) inner += `<p>${esc(sec.body)}</p>`;
      if (Array.isArray(sec.steps) && sec.steps.length) {
        inner += `<ol>${sec.steps.map((s) => `<li>${esc(s)}</li>`).join('')}</ol>`;
      }
      if (Array.isArray(sec.bullets) && sec.bullets.length) {
        inner += `<ul>${sec.bullets.map((b) => `<li>${esc(b)}</li>`).join('')}</ul>`;
      }
      return `<section class="plain-rule-sec"><h3>${esc(sec.heading)}</h3>${inner}</section>`;
    })
    .join('');
}

/**
 * Mount a swipeable + keyboard/button-navigable Flashcard Deck inside `container`.
 * Supports touch swipe, pointer drag, Prev/Next buttons, clickable dots, and optional auto-advance.
 */
export function mountFlashcardDeck(container, gameId, opts = {}) {
  const cards = flashcardsForGame(gameId);
  if (!container || !cards || !cards.length) return null;

  const variant = opts.variant || 'phone'; // 'phone' | 'tv' | 'host'
  const autoAdvanceMs = Number(opts.autoAdvanceMs) || 0;
  let index = Math.max(0, Math.min(cards.length - 1, Number(opts.initialIndex) || 0));
  let hasSwiped = false;
  let autoTimer = null;
  let dragStartX = null;
  let dragDeltaX = 0;
  let dragging = false;

  container.innerHTML = `
    <div class="fc-deck is-${esc(variant)}" tabindex="0" role="region" aria-roledescription="carousel" aria-label="How to play flashcards">
      <div class="fc-viewport">
        <div class="fc-track">
          ${cards
            .map(
              (c, i) => `
            <article class="fc-card tone-${esc(c.tone || 'spot')}" data-fc-index="${i}" aria-label="Card ${i + 1} of ${cards.length}: ${esc(c.title)}">
              <div class="fc-card-top">
                <span class="fc-tag">${esc(c.tag)}</span>
                <span class="fc-count">${i + 1} / ${cards.length}</span>
              </div>
              <div class="fc-visual">${c.scene}</div>
              <div class="fc-copy">
                <h2 class="fc-title">${esc(c.title)}</h2>
                <p class="fc-body">${esc(c.body)}</p>
              </div>
            </article>`,
            )
            .join('')}
        </div>
      </div>
      <div class="fc-controls">
        <button type="button" class="fc-nav-btn fc-prev" aria-label="Previous card">←</button>
        <div class="fc-dots" role="tablist" aria-label="Choose card">
          ${cards
            .map(
              (_, i) =>
                `<button type="button" class="fc-dot ${i === 0 ? 'is-on' : ''}" data-fc-dot="${i}" role="tab" aria-selected="${i === 0}" aria-label="Card ${i + 1}"></button>`,
            )
            .join('')}
        </div>
        <button type="button" class="fc-nav-btn fc-next" aria-label="Next card">→</button>
      </div>
      ${variant === 'phone' ? '<div class="fc-swipe-hint">Swipe cards left or right</div>' : ''}
    </div>`;

  const deckEl = container.querySelector('.fc-deck');
  const viewport = container.querySelector('.fc-viewport');
  const track = container.querySelector('.fc-track');
  const dots = [...container.querySelectorAll('.fc-dot')];
  const prevBtn = container.querySelector('.fc-prev');
  const nextBtn = container.querySelector('.fc-next');
  const hintEl = container.querySelector('.fc-swipe-hint');

  function updateUI(animate = true) {
    track.classList.toggle('no-anim', !animate);
    track.style.transform = `translate3d(${-index * 100}%, 0, 0)`;
    dots.forEach((d, i) => {
      d.classList.toggle('is-on', i === index);
      d.setAttribute('aria-selected', String(i === index));
    });
    if (prevBtn) prevBtn.disabled = variant !== 'tv' && index === 0;
    if (nextBtn) nextBtn.disabled = variant !== 'tv' && index === cards.length - 1;
    if (hintEl && hasSwiped) hintEl.classList.add('is-hidden');
    opts.onSlideChange?.(index, cards.length);
  }

  function goTo(nextIdx, wrap = false) {
    if (wrap) {
      index = ((nextIdx % cards.length) + cards.length) % cards.length;
    } else {
      index = Math.max(0, Math.min(cards.length - 1, nextIdx));
    }
    hasSwiped = true;
    updateUI(true);
    restartAuto();
  }

  function next(wrap = variant === 'tv') {
    goTo(index + 1, wrap);
  }

  function prev(wrap = variant === 'tv') {
    goTo(index - 1, wrap);
  }

  function stopAuto() {
    if (autoTimer) {
      clearInterval(autoTimer);
      autoTimer = null;
    }
  }

  function restartAuto() {
    stopAuto();
    if (autoAdvanceMs <= 0 || cards.length < 2) return;
    if (window.matchMedia?.('(prefers-reduced-motion: reduce)').matches) return;
    autoTimer = setInterval(() => {
      index = (index + 1) % cards.length;
      updateUI(true);
    }, autoAdvanceMs);
  }

  prevBtn?.addEventListener('click', () => prev());
  nextBtn?.addEventListener('click', () => next());
  dots.forEach((d) => {
    d.addEventListener('click', () => goTo(Number(d.dataset.fcDot) || 0));
  });

  // Smooth touch & pointer swipe gestures
  function onStart(clientX) {
    dragStartX = clientX;
    dragDeltaX = 0;
    dragging = true;
    track.classList.add('no-anim');
    stopAuto();
  }

  function onMove(clientX) {
    if (!dragging || dragStartX === null) return;
    dragDeltaX = clientX - dragStartX;
    const width = viewport.clientWidth || 320;
    const pct = (dragDeltaX / width) * 100;
    // Slight rubber-band resistance at deck edges
    const resisted =
      (index === 0 && pct > 0) || (index === cards.length - 1 && pct < 0) ? pct * 0.28 : pct;
    track.style.transform = `translate3d(calc(${-index * 100}% + ${resisted}%), 0, 0)`;
  }

  function onEnd() {
    if (!dragging) return;
    dragging = false;
    const threshold = 42;
    if (dragDeltaX <= -threshold) {
      next(false);
    } else if (dragDeltaX >= threshold) {
      prev(false);
    } else {
      updateUI(true);
      restartAuto();
    }
    dragStartX = null;
    dragDeltaX = 0;
  }

  const touchStart = (e) => {
    if (e.touches.length === 1) onStart(e.touches[0].clientX);
  };
  const touchMove = (e) => {
    if (e.touches.length === 1) onMove(e.touches[0].clientX);
  };
  const touchEnd = () => onEnd();

  const pointerDown = (e) => {
    if (e.pointerType === 'touch' || e.button !== 0) return;
    if (e.target.closest('button')) return;
    onStart(e.clientX);
  };
  const pointerMove = (e) => {
    if (e.pointerType === 'touch') return;
    onMove(e.clientX);
  };
  const pointerUp = (e) => {
    if (e.pointerType === 'touch') return;
    onEnd();
  };

  const onKeyDown = (e) => {
    if (e.key === 'ArrowRight') {
      e.preventDefault();
      next();
    } else if (e.key === 'ArrowLeft') {
      e.preventDefault();
      prev();
    }
  };

  viewport.addEventListener('touchstart', touchStart, { passive: true });
  viewport.addEventListener('touchmove', touchMove, { passive: true });
  viewport.addEventListener('touchend', touchEnd);
  viewport.addEventListener('touchcancel', touchEnd);
  viewport.addEventListener('pointerdown', pointerDown);
  window.addEventListener('pointermove', pointerMove);
  window.addEventListener('pointerup', pointerUp);
  deckEl.addEventListener('keydown', onKeyDown);

  updateUI(false);
  restartAuto();

  return {
    next,
    prev,
    goTo,
    count: cards.length,
    destroy() {
      stopAuto();
      window.removeEventListener('pointermove', pointerMove);
      window.removeEventListener('pointerup', pointerUp);
    },
  };
}
