// Whisoo Live Homepage Controller (/)
// - Legacy /#pricing & /?kit=1 forwarding to /pricing (zero broken links)
// - Dual interactive playable demo on the REAL game engines:
//     1) Remove One (3-round match vs. Maya & Kenji bots)
//     2) Time Auction (1 live hold-to-bid blind clock round vs. Maya & Kenji)
// - Mobile full-screen 100dvh app demo with "Host for Free" close/finish layer
// - Dynamic "How many are coming?" lineup picker + horizontal swipeable Game Explorer
// - Shared swipeable 4-card Flashcard bottom sheet (flashcards.js)
import { detectBase, apiGet } from '/js/shared/conn.js';
import { initMarketingShell, esc, track } from '/js/shared/marketing-shell.js';
import { LIVE_GAME_ORDER, LIVE_GAMES, NIGHT_LINEUPS } from '/js/shared/catalog.js';
import { mountFlashcardDeck, plainRulesHTML } from '/js/shared/flashcards.js';
import { createRemoveOneDemo } from '/js/demo/remove-one-demo.js';
import { createTimeAuctionDemo, formatClock, formatSec } from '/js/demo/time-auction-demo.js';

// Preserve every legacy inbound link (/#pricing, /?plan=team#pricing, /?kit=1)
(() => {
  const params = new URLSearchParams(location.search);
  const hash = (location.hash || '').toLowerCase();
  if (hash === '#pricing' || params.has('plan') || params.get('kit') === '1') {
    const dest = new URL('/pricing', location.origin);
    for (const [k, v] of params.entries()) dest.searchParams.set(k, v);
    if (params.get('plan') === 'team' || params.get('plan') === 'venue' || params.get('utm_medium') === 'marketplace') {
      dest.searchParams.set('tab', 'teams');
    }
    location.replace(dest.pathname + dest.search);
  }
})();

const { wireSheet, openTrialSheet } = initMarketingShell();

// Deep link /?trial=1 opens Free Trial sheet directly
if (new URLSearchParams(location.search).get('trial') === '1') {
  setTimeout(() => openTrialSheet('deep_link'), 150);
}

// ---------------------------------------------------------------------------
// Dual Interactive Demo Engine: Remove One (3 rounds) + Time Auction (1 round)
// ---------------------------------------------------------------------------
let activeDemoGame = 'remove-one'; // 'remove-one' | 'time-auction'
let roDemo = createRemoveOneDemo();
let taDemo = createTimeAuctionDemo();
let demoPlayedAny = false;
let mobileCloseBridge = false;

// Live Time Auction hold timer state
let taHolding = false;
let taHoldStart = 0;
let taHoldElapsed = 0;
let taRafId = null;

const desktopTv = document.getElementById('desktop-tv-surface');
const desktopPhone = document.getElementById('desktop-phone-surface');
const desktopScores = document.getElementById('desktop-scores');

const mobileOverlay = document.getElementById('mobile-demo-overlay');
const mdoScores = document.getElementById('mdo-scores');
const mdoTv = document.getElementById('mdo-tv');
const mdoPhone = document.getElementById('mdo-phone');
const dockCta = document.getElementById('dock-cta');

function shiftDockToHost() {
  if (!dockCta) return;
  dockCta.textContent = 'Host Free';
  dockCta.dataset.mode = 'host';
}

function stopTaHoldLoop() {
  if (taRafId) {
    cancelAnimationFrame(taRafId);
    taRafId = null;
  }
}

function syncDemoTabs() {
  document.querySelectorAll('[data-demo-game-tab]').forEach((btn) => {
    btn.setAttribute('aria-selected', String(btn.dataset.demoGameTab === activeDemoGame));
  });
}

// --- Remove One Renderers ---
function renderRoTvHTML(snap) {
  if (snap.step === 'play') {
    return `
      <div>
        <div class="surface-label"><span>LIVE TV STAGE</span><span>ROUND ${snap.round} OF ${snap.totalRounds}</span></div>
        <h3 class="tv-prompt">Pick 2 cards in secret.</h3>
        <p class="tv-sub">Lowest unique card wins the round. Matching numbers cancel out.</p>
        <div class="tv-players-grid">
          <div class="tv-seat">
            <div class="tv-seat-name">You</div>
            <div class="tv-card-row">
              <span class="tv-card-chip ${snap.selectedPair[0] ? '' : 'is-back'}">${snap.selectedPair[0] || '?'}</span>
              <span class="tv-card-chip ${snap.selectedPair[1] ? '' : 'is-back'}">${snap.selectedPair[1] || '?'}</span>
            </div>
            <div class="tv-seat-tag">${snap.selectedPair.length === 2 ? 'READY' : 'CHOOSING'}</div>
          </div>
          <div class="tv-seat">
            <div class="tv-seat-name">Maya</div>
            <div class="tv-card-row"><span class="tv-card-chip is-back">?</span><span class="tv-card-chip is-back">?</span></div>
            <div class="tv-seat-tag">LOCKED</div>
          </div>
          <div class="tv-seat">
            <div class="tv-seat-name">Kenji</div>
            <div class="tv-card-row"><span class="tv-card-chip is-back">?</span><span class="tv-card-chip is-back">?</span></div>
            <div class="tv-seat-tag">LOCKED</div>
          </div>
        </div>
      </div>
      <div class="banter-box">
        <span class="banter-speaker">LIVE PRACTICE VS. 2 BOTS</span>
        <p class="banter-quote">“Everyone picks two cards from 1–8 face down. Once revealed, you secretly drop one.”</p>
      </div>`;
  }

  if (snap.step === 'keep') {
    const seats = (snap.played || [])
      .map(
        (p) => `
      <div class="tv-seat">
        <div class="tv-seat-name">${esc(p.name)}</div>
        <div class="tv-card-row">
          <span class="tv-card-chip">${p.cards[0]}</span>
          <span class="tv-card-chip">${p.cards[1]}</span>
        </div>
        <div class="tv-seat-tag">${p.isYou ? 'DROP ONE' : 'THINKING'}</div>
      </div>`,
      )
      .join('');
    return `
      <div>
        <div class="surface-label"><span>PAIRS REVEALED ON TV</span><span>ROUND ${snap.round} OF ${snap.totalRounds}</span></div>
        <h3 class="tv-prompt">Now keep 1 card in secret.</h3>
        <div class="tv-players-grid">${seats}</div>
      </div>
      ${
        snap.tableTalk
          ? `<div class="banter-box">
              <span class="banter-speaker">${esc(snap.tableTalk.speaker)} says across the room:</span>
              <p class="banter-quote">${esc(snap.tableTalk.quote)}</p>
            </div>`
          : ''
      }`;
  }

  const r = snap.lastRound;
  const voidSet = new Set(r?.voidNumbers || []);
  const seats = (r?.kept || [])
    .map((k) => {
      const isWin = r.winnerId === k.playerId;
      const isVoid = voidSet.has(k.number);
      const cls = isWin ? 'is-win' : isVoid ? 'is-void' : '';
      const tag = isWin ? `WINS +${k.number}` : isVoid ? 'CLASH · VOID' : 'SAFE';
      return `
        <div class="tv-seat ${cls}">
          <div class="tv-seat-name">${esc(k.name)}</div>
          <div class="tv-card-row"><span class="tv-card-chip ${cls}">${k.number}</span></div>
          <div class="tv-seat-tag">${tag}</div>
        </div>`;
    })
    .join('');

  const headline =
    r?.winnerId === 'you'
      ? `You win Round ${r.round} with ${r.winningNumber}!`
      : r?.winnerName
        ? `${r.winnerName} wins Round ${r.round} with ${r.winningNumber}!`
        : `Round ${r?.round}: Every card clashed!`;

  return `
    <div>
      <div class="surface-label"><span>TV REVEAL</span><span>ROUND ${r?.round || snap.round} OF ${snap.totalRounds}</span></div>
      <h3 class="tv-prompt">${esc(headline)}</h3>
      <div class="tv-players-grid">${seats}</div>
    </div>
    <div class="banter-box">
      <span class="banter-speaker">${r?.winnerId === 'you' ? 'CLEAN READ' : 'TABLE REACTION'}</span>
      <p class="banter-quote">${
        r?.winnerId === 'you'
          ? '“No way you called that bluff.”'
          : r?.voidNumbers?.length
            ? `“${r.voidNumbers.join(' & ')} clashed and cancelled out!”`
            : '“Played too safe — stole it right under our noses.”'
      }</p>
    </div>`;
}

function renderRoPhoneHTML(snap, showCloseBridge = false) {
  if (snap.ended || showCloseBridge) {
    const podium = snap.standings
      .map(
        (s) => `
      <div class="demo-podium-row ${s.rank === 1 ? 'is-first' : ''}">
        <span><strong>#${s.rank} ${esc(s.name)}</strong></span>
        <span class="mono-num"><strong>${s.score} pts</strong></span>
      </div>`,
      )
      .join('');
    const title = snap.ended
      ? snap.winner?.isYou
        ? 'You won the 3-round match!'
        : `${snap.winner?.name || 'Maya'} took the match.`
      : 'Ready to host tonight?';
    return `
      <div class="demo-end-box">
        <div class="surface-label"><span>${snap.ended ? 'FINAL SCORE (PRACTICE)' : 'HOST TONIGHT FOR FREE'}</span></div>
        <h3 class="demo-end-title">${esc(title)}</h3>
        <div class="demo-podium-list">${podium}</div>
        <p class="demo-end-sub">That was against 2 bots. In a living room, that’s where friends start lying to each other’s faces.</p>
        <button type="button" class="btn btn-brass" style="width:100%" data-demo-host>Host Tonight for Free (14 Days)</button>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-outline btn-sm" style="flex:1" data-demo-replay>Replay ↺</button>
          <button type="button" class="btn btn-outline btn-sm" style="flex:1" data-switch-ta>Try Time Auction →</button>
          ${showCloseBridge ? '<button type="button" class="btn btn-outline btn-sm" data-demo-dismiss>Close</button>' : ''}
        </div>
      </div>`;
  }

  if (snap.step === 'play') {
    const cardsHtml = [1, 2, 3, 4, 5, 6, 7, 8]
      .map((n) => {
        const st = snap.cards[n]?.status || 'available';
        const sel = snap.selectedPair.includes(n);
        const disabled = st !== 'available';
        const sub = st === 'used' ? 'used' : st === 'held' ? 'hold' : '';
        return `<button type="button" class="hand-card ${sel ? 'is-selected' : ''}" data-pick-card="${n}" ${disabled ? 'disabled' : ''}>
          <span>${n}</span>${sub ? `<span class="hand-card-sub">${sub}</span>` : ''}
        </button>`;
      })
      .join('');
    const ready = snap.selectedPair.length === 2;
    return `
      <div>
        <div class="surface-label"><span>YOUR SECRET PHONE HAND</span><span>PICK 2</span></div>
        <div class="hand-grid">${cardsHtml}</div>
      </div>
      <button type="button" class="btn btn-brass" style="width:100%" data-demo-play ${ready ? '' : 'disabled'}>
        ${ready ? `Play ${snap.selectedPair[0]} & ${snap.selectedPair[1]} face down` : `Tap ${2 - snap.selectedPair.length} more card${snap.selectedPair.length === 1 ? '' : 's'}`}
      </button>`;
  }

  if (snap.step === 'keep') {
    const [a, b] = snap.keepOptions;
    return `
      <div>
        <div class="surface-label"><span>YOUR SECRET PHONE HAND</span><span>KEEP 1</span></div>
        <p style="margin:0;font-size:13.5px;color:var(--chalk-soft)">Tap the card you want to <strong>keep</strong>. The other returns to your hand.</p>
        <div class="keep-pair">
          <button type="button" class="keep-choice" data-keep-card="${a}">
            <span class="keep-choice-num">${a}</span>
            <span class="keep-choice-lbl">Keep ${a}</span>
          </button>
          <button type="button" class="keep-choice" data-keep-card="${b}">
            <span class="keep-choice-num">${b}</span>
            <span class="keep-choice-lbl">Keep ${b}</span>
          </button>
        </div>
      </div>
      <p style="margin:0;font-size:12px;color:var(--tungsten);text-align:center">Matching another player cancels both cards.</p>`;
  }

  return `
    <div style="display:flex;flex-direction:column;gap:12px;justify-content:space-between;height:100%">
      <div>
        <div class="surface-label"><span>SCOREBOARD</span><span>ROUND ${snap.round}/${snap.totalRounds}</span></div>
        <div class="demo-podium-list">
          ${snap.standings
            .map(
              (s) => `<div class="demo-podium-row ${s.isYou ? 'is-first' : ''}">
              <span>${esc(s.name)}</span><strong class="mono-num">${s.score} pts</strong>
            </div>`,
            )
            .join('')}
        </div>
      </div>
      <button type="button" class="btn btn-brass" style="width:100%" data-demo-next>
        Start Round ${snap.round + 1} →
      </button>
    </div>`;
}

// --- Time Auction 1-Round Renderers ---
function renderTaTvHTML(snap) {
  if (snap.step === 'bidding') {
    return `
      <div>
        <div class="surface-label"><span>LIVE TV STAGE · BLIND AUCTION</span><span>LOT 1 OF 1</span></div>
        <div class="ta-lot-card">
          <div>
            <div class="ta-lot-name">${esc(snap.lot.label)}</div>
            <div style="font-size:12px;color:#9B9286;margin-top:3px">${esc(snap.lot.note)}</div>
          </div>
          <span class="ta-lot-pts">+${snap.lot.value} pts</span>
        </div>
        <p class="tv-sub">Everyone bids in silence by holding their phone button. Longest hold wins — and <strong>everyone loses the time they spent</strong>.</p>
      </div>
      <div class="banter-box">
        <span class="banter-speaker">Kenji whispers across the couch:</span>
        <p class="banter-quote">“Go ahead, burn five seconds on Lot 1. I’m saving my clock.”</p>
      </div>`;
  }

  const r = snap.result;
  const seats = r.rows
    .map((row) => {
      const isWin = row.id === r.winnerId;
      return `
        <div class="tv-seat ${isWin ? 'is-win' : ''}">
          <div class="tv-seat-name">${esc(row.name)}</div>
          <div class="tv-card-row"><span class="tv-card-chip ${isWin ? 'is-win' : ''}">${formatSec(row.bidMs)}</span></div>
          <div class="tv-seat-tag">${isWin ? `WINS +${r.lot.value}` : `${formatClock(row.remainingMs)} left`}</div>
        </div>`;
    })
    .join('');

  const headline = r.youWon
    ? `You won ${r.lot.label}!`
    : r.winnerName
      ? `${r.winnerName} outheld you!`
      : 'Nobody bid on this lot.';

  return `
    <div>
      <div class="surface-label"><span>TV BID REVEAL</span><span>${esc(r.lot.label)}</span></div>
      <h3 class="tv-prompt">${esc(headline)}</h3>
      <div class="tv-players-grid">${seats}</div>
    </div>
    <div class="banter-box">
      <span class="banter-speaker">${esc(r.reaction.speaker)} reacts:</span>
      <p class="banter-quote">${esc(r.reaction.quote)}</p>
    </div>`;
}

function renderTaPhoneHTML(snap, showCloseBridge = false) {
  if (snap.step === 'revealed' || showCloseBridge) {
    const r = snap.result;
    return `
      <div class="demo-end-box">
        <div class="surface-label"><span>${r ? 'ROUND COMPLETE' : 'HOST TONIGHT FOR FREE'}</span></div>
        <h3 class="demo-end-title">${r ? (r.youWon ? 'Pure nerve.' : 'Every second hurts.') : 'Ready to host tonight?'}</h3>
        <p class="demo-end-sub">In a real room, nobody knows who is actually holding their button — you have to read faces across the couch.</p>
        <button type="button" class="btn btn-brass" style="width:100%" data-demo-host>Host Tonight for Free (14 Days)</button>
        <div style="display:flex;gap:8px">
          <button type="button" class="btn btn-outline btn-sm" style="flex:1" data-ta-replay>Bid again ↺</button>
          <button type="button" class="btn btn-outline btn-sm" style="flex:1" data-switch-ro>Try Remove One →</button>
          ${showCloseBridge ? '<button type="button" class="btn btn-outline btn-sm" data-demo-dismiss>Close</button>' : ''}
        </div>
      </div>`;
  }

  const remain = snap.startBankMs - taHoldElapsed;
  return `
    <div>
      <div class="surface-label"><span>YOUR PRIVATE CLOCK</span><span>ALL-PAY BID</span></div>
      <div class="ta-clock-readout">
        <div class="ta-clock-num" data-ta-clock>${formatClock(remain)}</div>
        <div class="ta-clock-spent" data-ta-spent>${taHoldElapsed > 0 ? `Bidding ${formatSec(taHoldElapsed)}…` : 'Hold below to spend seconds'}</div>
      </div>
    </div>
    <button type="button" class="ta-hold-btn ${taHolding ? 'is-holding' : ''}" data-ta-hold>
      <span>${taHolding ? 'RELEASE TO LOCK BID' : 'HOLD TO BID'}</span>
      <span class="ta-hold-sub">${taHolding ? 'Seconds burning from your clock…' : 'Press & hold (release when your nerve breaks)'}</span>
    </button>`;
}

function wireDemoControls(root) {
  if (!root) return;
  // Remove One controls
  root.querySelectorAll('[data-pick-card]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!demoPlayedAny) track('demo_start', 'remove-one');
      roDemo.toggleCard(Number(btn.dataset.pickCard));
      renderDemo();
    });
  });
  root.querySelector('[data-demo-play]')?.addEventListener('click', () => {
    roDemo.submitPlay();
    renderDemo();
  });
  root.querySelectorAll('[data-keep-card]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const res = roDemo.submitKeep(Number(btn.dataset.keepCard));
      demoPlayedAny = true;
      shiftDockToHost();
      if (res.snapshot?.ended) track('demo_complete', 'remove-one');
      renderDemo();
    });
  });
  root.querySelector('[data-demo-next]')?.addEventListener('click', () => {
    roDemo.nextRound();
    renderDemo();
  });
  root.querySelector('[data-demo-replay]')?.addEventListener('click', () => {
    roDemo = createRemoveOneDemo();
    mobileCloseBridge = false;
    renderDemo();
  });
  root.querySelector('[data-switch-ta]')?.addEventListener('click', () => {
    activeDemoGame = 'time-auction';
    taDemo = createTimeAuctionDemo();
    mobileCloseBridge = false;
    syncDemoTabs();
    renderDemo();
  });
  root.querySelector('[data-switch-ro]')?.addEventListener('click', () => {
    activeDemoGame = 'remove-one';
    mobileCloseBridge = false;
    syncDemoTabs();
    renderDemo();
  });
  root.querySelector('[data-ta-replay]')?.addEventListener('click', () => {
    taDemo = createTimeAuctionDemo();
    taHoldElapsed = 0;
    mobileCloseBridge = false;
    renderDemo();
  });
  root.querySelector('[data-demo-host]')?.addEventListener('click', () => {
    track('demo_cta', activeDemoGame);
    closeMobileDemo(false);
    openTrialSheet(`demo_${activeDemoGame}`);
  });
  root.querySelector('[data-demo-dismiss]')?.addEventListener('click', () => closeMobileDemo(false));

  // Time Auction real hold-to-bid pointer controls
  const holdBtn = root.querySelector('[data-ta-hold]');
  if (holdBtn) {
    const startHold = (e) => {
      e.preventDefault();
      if (taHolding || taDemo.snapshot().step !== 'bidding') return;
      taHolding = true;
      taHoldStart = performance.now();
      taHoldElapsed = 0;
      holdBtn.classList.add('is-holding');
      holdBtn.setPointerCapture?.(e.pointerId);
      const clockEl = root.querySelector('[data-ta-clock]');
      const spentEl = root.querySelector('[data-ta-spent]');
      const tick = () => {
        if (!taHolding) return;
        taHoldElapsed = Math.min(taDemo.snapshot().maxHoldMs, performance.now() - taHoldStart);
        if (clockEl) clockEl.textContent = formatClock(taDemo.snapshot().startBankMs - taHoldElapsed);
        if (spentEl) spentEl.textContent = `Bidding ${formatSec(taHoldElapsed)}…`;
        if (taHoldElapsed >= taDemo.snapshot().maxHoldMs) {
          finishHold();
          return;
        }
        taRafId = requestAnimationFrame(tick);
      };
      taRafId = requestAnimationFrame(tick);
    };

    const finishHold = () => {
      if (!taHolding) return;
      taHolding = false;
      stopTaHoldLoop();
      const bidMs = Math.max(120, Math.round(performance.now() - taHoldStart));
      taDemo.resolve(bidMs);
      demoPlayedAny = true;
      shiftDockToHost();
      track('demo_time_auction', String(Math.round(bidMs / 100) / 10));
      renderDemo();
    };

    holdBtn.addEventListener('pointerdown', startHold);
    holdBtn.addEventListener('pointerup', finishHold);
    holdBtn.addEventListener('pointercancel', finishHold);
    holdBtn.addEventListener('keydown', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && !taHolding) startHold(e);
    });
    holdBtn.addEventListener('keyup', (e) => {
      if ((e.key === 'Enter' || e.key === ' ') && taHolding) finishHold();
    });
  }
}

function renderDemo() {
  syncDemoTabs();
  if (activeDemoGame === 'remove-one') {
    const snap = roDemo.snapshot();
    const pills = snap.standings
      .map((s) => `<span class="stage-score-pill ${s.isYou ? 'is-you' : ''}">${esc(s.name)} ${s.score}</span>`)
      .join('');
    if (desktopScores) desktopScores.innerHTML = pills;
    if (desktopTv) desktopTv.innerHTML = renderRoTvHTML(snap);
    if (desktopPhone) {
      desktopPhone.innerHTML = renderRoPhoneHTML(snap, false);
      wireDemoControls(desktopPhone);
    }
    if (mdoScores) mdoScores.innerHTML = pills;
    if (mdoTv) mdoTv.innerHTML = renderRoTvHTML(snap);
    if (mdoPhone) {
      mdoPhone.innerHTML = renderRoPhoneHTML(snap, mobileCloseBridge);
      wireDemoControls(mdoPhone);
    }
  } else {
    const snap = taDemo.snapshot();
    const pills = `<span class="stage-score-pill is-you">Bank 5:00</span><span class="stage-score-pill">${esc(snap.lot.label)}</span><span class="stage-score-pill">+${snap.lot.value} pts</span>`;
    if (desktopScores) desktopScores.innerHTML = pills;
    if (desktopTv) desktopTv.innerHTML = renderTaTvHTML(snap);
    if (desktopPhone) {
      desktopPhone.innerHTML = renderTaPhoneHTML(snap, false);
      wireDemoControls(desktopPhone);
    }
    if (mdoScores) mdoScores.innerHTML = pills;
    if (mdoTv) mdoTv.innerHTML = renderTaTvHTML(snap);
    if (mdoPhone) {
      mdoPhone.innerHTML = renderTaPhoneHTML(snap, mobileCloseBridge);
      wireDemoControls(mdoPhone);
    }
  }
}

document.querySelectorAll('[data-demo-game-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    stopTaHoldLoop();
    taHolding = false;
    activeDemoGame = btn.dataset.demoGameTab === 'time-auction' ? 'time-auction' : 'remove-one';
    mobileCloseBridge = false;
    renderDemo();
  });
});

function openMobileDemo(game = null) {
  if (!mobileOverlay) return;
  if (game) activeDemoGame = game;
  mobileCloseBridge = false;
  mobileOverlay.classList.add('is-open');
  mobileOverlay.setAttribute('aria-hidden', 'false');
  document.body.classList.add('demo-fullscreen', 'sheet-open');
  renderDemo();
}

function closeMobileDemo(allowBridge = true) {
  stopTaHoldLoop();
  taHolding = false;
  if (!mobileOverlay || !mobileOverlay.classList.contains('is-open')) return;
  const roEnded = activeDemoGame === 'remove-one' && roDemo.snapshot().ended;
  const taEnded = activeDemoGame === 'time-auction' && taDemo.snapshot().step === 'revealed';
  if (allowBridge && demoPlayedAny && !roEnded && !taEnded && !mobileCloseBridge) {
    mobileCloseBridge = true;
    renderDemo();
    return;
  }
  mobileOverlay.classList.remove('is-open');
  mobileOverlay.setAttribute('aria-hidden', 'true');
  document.body.classList.remove('demo-fullscreen', 'sheet-open');
  shiftDockToHost();
}

document.getElementById('mdo-close')?.addEventListener('click', () => closeMobileDemo(true));
document.querySelectorAll('[data-launch-demo]').forEach((btn) => {
  btn.addEventListener('click', () => {
    const requested = btn.dataset.launchDemo || '';
    if (requested === 'time-auction' || requested === 'remove-one') activeDemoGame = requested;
    if (window.innerWidth < 768) {
      openMobileDemo(activeDemoGame);
    } else {
      renderDemo();
      document.getElementById('desktop-stage')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
    }
  });
});

dockCta?.addEventListener('click', () => {
  if (dockCta.dataset.mode === 'host') openTrialSheet('mobile_dock');
  else openMobileDemo('remove-one');
});

renderDemo();

// ---------------------------------------------------------------------------
// Lineup Picker, Game Explorer & Shared 4-Card Flashcard Sheet
// ---------------------------------------------------------------------------
const gameSheet = wireSheet('game-sheet');
let activeDeckCleanup = null;

function openGameSheet(gameId) {
  const g = LIVE_GAMES[gameId];
  if (!g) return;
  track('game_select', gameId);
  const titleEl = document.getElementById('sheet-game-title');
  const metaEl = document.getElementById('sheet-game-meta');
  const deckHost = document.getElementById('sheet-flashcard-host');
  const rulesHost = document.getElementById('sheet-rules-host');
  const guideLink = document.getElementById('sheet-guide-link');
  const demoBtn = document.getElementById('sheet-try-demo-btn');

  if (titleEl) titleEl.textContent = g.title;
  if (metaEl) metaEl.textContent = `${g.players} · ${g.time} · ${g.energy}`;
  if (typeof activeDeckCleanup === 'function') {
    activeDeckCleanup();
    activeDeckCleanup = null;
  }
  if (deckHost) {
    const deck = mountFlashcardDeck(deckHost, gameId);
    activeDeckCleanup = deck?.destroy || null;
  }
  if (rulesHost) rulesHost.innerHTML = plainRulesHTML(gameId);
  if (guideLink) guideLink.href = g.seoPath;
  if (demoBtn) {
    demoBtn.hidden = !g.playableDemo;
    demoBtn.textContent = gameId === 'time-auction' ? 'Try 1-round auction demo' : 'Play 3-round demo';
    demoBtn.onclick = () => {
      gameSheet.close();
      activeDemoGame = gameId;
      if (window.innerWidth < 768) openMobileDemo(gameId);
      else {
        renderDemo();
        document.getElementById('desktop-stage')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
      }
    };
  }
  gameSheet.open();
}

function renderLineup(bucket = 'table') {
  const grid = document.getElementById('lineup-grid');
  const note = document.getElementById('lineup-note');
  if (!grid) return;
  const conf = NIGHT_LINEUPS[bucket] || NIGHT_LINEUPS.table;
  if (note) note.textContent = conf.note;
  grid.innerHTML = conf.slots
    .map(({ slot, id }) => {
      const g = LIVE_GAMES[id];
      return `
        <button type="button" class="lineup-card" data-open-game="${id}">
          <span class="lineup-slot">${esc(slot)}</span>
          <div class="lineup-card-top">
            <img class="game-emblem" src="/icons/games/${id}.svg" alt="" width="44" height="44" />
            <h3>${esc(g.title)}</h3>
          </div>
          <p>${esc(g.hook)}</p>
          <div class="meta-pills">
            <span class="meta-pill">${esc(g.players)}</span>
            <span class="meta-pill">${esc(g.time)}</span>
            <span class="meta-pill">${esc(g.energy)}</span>
          </div>
        </button>`;
    })
    .join('');
  grid.querySelectorAll('[data-open-game]').forEach((el) => {
    el.addEventListener('click', () => openGameSheet(el.dataset.openGame));
  });
}

function renderGames(filter = 'all') {
  const grid = document.getElementById('games-grid');
  if (!grid) return;
  const ids = LIVE_GAME_ORDER.filter((id) => filter === 'all' || LIVE_GAMES[id].sizes.includes(filter));
  grid.innerHTML = ids
    .map((id) => {
      const g = LIVE_GAMES[id];
      return `
        <button type="button" class="game-card" data-open-game="${id}">
          <div class="game-card-head">
            <img class="game-emblem" src="/icons/games/${id}.svg" alt="" width="44" height="44" />
            ${g.featured ? '<span class="game-badge-featured">Host favorite</span>' : ''}
          </div>
          <h3>${esc(g.title)}</h3>
          <p>${esc(g.hook)}</p>
          <div class="meta-pills">
            <span class="meta-pill">${esc(g.players)}</span>
            <span class="meta-pill">${esc(g.time)}</span>
            <span class="meta-pill">${esc(g.energy)}</span>
          </div>
          <div class="game-card-foot">
            <span>${esc(g.bestFor)}</span>
            <span>4-card guide →</span>
          </div>
        </button>`;
    })
    .join('');
  grid.querySelectorAll('[data-open-game]').forEach((el) => {
    el.addEventListener('click', () => openGameSheet(el.dataset.openGame));
  });
}

document.querySelectorAll('[data-lineup-tab]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-lineup-tab]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
    renderLineup(btn.dataset.lineupTab);
  });
});

document.querySelectorAll('[data-game-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('[data-game-filter]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
    renderGames(btn.dataset.gameFilter);
  });
});

renderLineup('table');
renderGames('all');

// Hydrate live game count dynamically from /api/games (evergreen rule)
(async () => {
  try {
    const base = await detectBase();
    const r = await apiGet(base, '/games');
    const count = Array.isArray(r.json?.games) ? r.json.games.length : LIVE_GAME_ORDER.length;
    const allBtn = document.getElementById('games-filter-all');
    if (allBtn && count) allBtn.textContent = `All (${count})`;
  } catch {}
})();
