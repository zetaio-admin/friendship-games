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
};

export function flashcardsForGame(gameId) {
  return GAME_FLASHCARDS[gameId] || null;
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
