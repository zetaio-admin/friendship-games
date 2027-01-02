// Time Auction — TV screen UI ("Game Night Broadcast").
// Public info only: the draw, the participants table with a single green
// BIDDING WINDOW OPEN light (never who is holding or how long), the gemstone
// lot card with its type × karat value, the full lot reveal (every bid +
// remaining clock), the gem-value leaderboard and the final payout board.
import {
  tvSlides,
  formatBid,
  formatClock,
  formatRemaining,
  gemIcon,
  tokenFormula,
  tokenValueText,
  GEM_COLORS,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { confetti } from '/js/shared/reveal.js';
import { avatarHTML, avatarFromRoom } from '/js/shared/avatars.js';

let root = null;
let ctx = null;
let sound = null;
let stageEl = null;
let revealEl = null;
let rulesEl = null;
let hintEl = null;
let cornerEl = null;

let payload = null;
let skew = 0;
let prevPhase = null; // 'dealing' | 'playing' | 'ended' | null
let sceneName = 'none';
let showingResult = false;
let eventsInit = false;
let lastEventId = 0;
let prevDrawn = new Set();

let rulesOpen = false;
let rulesIndex = 0;
let lastTickSec = null;
let timeUpKey = '';
let tickTimer = null;
let keyHandler = null;
let unlockHandler = null;

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c.sound;
  resetAll();
  root.innerHTML = `
    <div class="ta-tv-stage" id="ta-tv-stage"></div>
    <div class="ta-tv-reveal" id="ta-tv-reveal" aria-live="polite"></div>
    <div class="ta-tv-rules" id="ta-tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-ta-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-ta-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-ta-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
      <button type="button" data-fg-reconnect title="Reconnect and load the latest state" aria-label="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span></button>
    </div>
    <div class="tv-sound-hint" id="ta-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#ta-tv-stage');
  revealEl = root.querySelector('#ta-tv-reveal');
  rulesEl = root.querySelector('#ta-tv-rules');
  hintEl = root.querySelector('#ta-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);
  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ta-btn]');
    if (!btn) return;
    const action = btn.dataset.taBtn;
    if (sound?.ctx) sound.playClick();
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
  });

  unlockHandler = () => {
    sound?.unlock?.();
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound?.ctx) {
    sound.unlock();
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetAll() {
  payload = null;
  skew = 0;
  prevPhase = null;
  sceneName = 'none';
  showingResult = false;
  eventsInit = false;
  lastEventId = 0;
  prevDrawn = new Set();
  rulesOpen = false;
  rulesIndex = 0;
  lastTickSec = null;
  timeUpKey = '';
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  keyHandler = null;
  unlockHandler = null;
  if (sound) sound.scene('none');
  root = null;
  stageEl = null;
  revealEl = null;
  rulesEl = null;
  hintEl = null;
  cornerEl = null;
  ctx = null;
  sound = null;
  payload = null;
}

function swapScene(name) {
  if (sceneName === name) return;
  sceneName = name;
  if (sound) sound.scene(name);
}

function hideReveal() {
  if (!revealEl) return;
  revealEl.className = 'ta-tv-reveal';
  revealEl.innerHTML = '';
  delete revealEl.dataset.tone;
  showingResult = false;
}

// ---------------------------------------------------------------------------
// State updates
// ---------------------------------------------------------------------------

function update(p) {
  if (!root) return;
  payload = p;
  skew = p.serverNow - Date.now();
  const room = p.room;
  const view = p.view;
  if (!room || !view) return;

  if (view.phase === 'dealing') {
    if (prevPhase !== 'dealing') {
      hideReveal();
      closeRules();
      swapScene('deal');
      eventsInit = false;
      lastEventId = 0;
      prevDrawn = new Set();
      prevPhase = 'dealing';
      sound?.playAlert?.();
      handleDealing(room, new Set());
      return;
    }
    handleDealing(room, null);
    return;
  }

  // Entering the live game from the draw: consume events from the start.
  if (prevPhase === 'dealing') {
    eventsInit = true;
    lastEventId = 0;
  }
  if (!eventsInit) {
    // Direct entry (TV refreshed mid-game): skip historical event sounds.
    eventsInit = true;
    const events = view.events || [];
    lastEventId = events.reduce((m, e) => Math.max(m, e.id), 0);
  }
  prevPhase = view.phase;

  const events = view.events || [];
  const fresh = events.filter((e) => e.id > lastEventId);
  if (fresh.length) {
    lastEventId = Math.max(...fresh.map((e) => e.id));
    for (const ev of fresh) onFreshEvent(ev);
  }

  if (view.phase === 'ended' || view.ended) {
    if (!showingResult) showResult(true);
    return;
  }

  if (showingResult) hideReveal();
  swapScene('game');
  renderDashboard(view);
}

function onFreshEvent(ev) {
  if (!ev) return;
  if (ev.type === 'lot_started') {
    lastTickSec = null;
    sound?.playRoundStart?.();
  } else if (ev.type === 'lot_revealed') {
    if (typeof sound?.playGavel === 'function') sound.playGavel();
    else sound?.playCardFlip?.();
    if (ev.winnerId) sound?.playStinger?.(true);
    else sound?.playStinger?.(false);
  }
}

function handleDealing(room, newlyArg) {
  const players = room.players || [];
  const drawnNames = new Set(players.filter((x) => x.drawn).map((x) => x.name));
  let newly = newlyArg;
  if (newly == null) {
    newly = new Set([...drawnNames].filter((n) => !prevDrawn.has(n)));
    for (const _ of newly) sound?.playDraw?.();
    if (players.length > 0 && drawnNames.size === players.length && prevDrawn.size < players.length) {
      sound?.playAllDrawn?.();
    }
  }
  prevDrawn = drawnNames;
  renderDealing(room, newly);
  prevPhase = 'dealing';
}

// ---------------------------------------------------------------------------
// THE DRAW — stage 1 (never exposes anyone's secret number)
// ---------------------------------------------------------------------------

function playerGridCols(n) {
  const count = Math.max(1, Number(n) || 1);
  if (count <= 4) return count;
  if (count <= 6) return 3;
  if (count <= 8) return 4;
  if (count <= 12) return 4;
  return Math.max(4, Math.ceil(Math.sqrt(count * 1.5)));
}

function gridSizeClass(n) {
  if (n > 16) return 'dense';
  if (n > 8) return 'compact';
  return 'normal';
}

function renderDealing(room, newly) {
  if (!stageEl) return;
  const players = room.players || [];
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  const waitingOn = players.filter((p) => !p.drawn).map((p) => p.name);
  const cols = playerGridCols(total);
  const size = gridSizeClass(total);
  stageEl.innerHTML = `
    <div class="ta-tv-deal">
      <header class="ta-tv-deal-head">
        <div class="ta-deal-bug"><span class="ta-deal-chip">STAGE 1 OF 4</span><span class="ta-deal-chip alt">THE DRAW</span></div>
        <h1 class="ta-deal-title">TAKE YOUR <em>PADDLE</em></h1>
        <p class="ta-deal-sub">Tap the card on your phone to draw a private tie-break number. It only matters if players finish level on gem value <b>and</b> remaining time.</p>
      </header>
      <div class="ta-tv-deal-grid size-${size}" style="--cols:${cols}">
        ${players
          .map(
            (p) => `
          <div class="ta-dt-card ${p.drawn ? 'drawn' : ''} ${newly.has(p.name) ? 'just' : ''}">
            <div class="ta-dt-coin">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 42, animated: true, decorative: true })}</div>
            <div class="ta-dt-name">${esc(p.name)}</div>
            <div class="ta-dt-status">${p.drawn ? 'READY' : 'DRAWING…'}</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="ta-tv-deal-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL DRAWN — WAITING FOR THE HOST TO BEGIN ROUND 1' : `STILL TO DRAW: ${esc(waitingOn.join(' · ')) || '…'}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Dashboard — focal center stage + token rail
// ---------------------------------------------------------------------------

function renderDashboard(v) {
  if (!stageEl) return;
  const step = v.step === 'reveal' ? 'reveal' : 'bidding';
  const paused = !!v.timer?.paused;
  const isLast = v.round >= v.totalRounds;
  const timerLabel = paused
    ? 'PAUSED'
    : step === 'bidding'
      ? 'BID CLOSES'
      : v.awaitingNextRound
        ? 'HOST TO START'
        : isLast
          ? 'RESULT IN'
          : 'NEXT LOT';
  const center = step === 'bidding' ? stageBidding(v) : stageReveal(v);
  const footer =
    step === 'bidding'
      ? 'Hold the button on your phone — release locks your bid. Every second you hold is spent, win or lose.'
      : v.awaitingNextRound
        ? `Waiting for the host to start Lot ${v.nextRound || v.round + 1}.`
        : 'Longest positive bid wins the gemstone · ties → more time left → lower secret draw.';

  stageEl.innerHTML = `<div class="ta-tv-dash">
      <header class="ta-tv-top">
        <div class="ta-tv-brand">
          <span class="ta-tv-mark" aria-hidden="true"><b>★</b></span>
          <div>
            <div class="ta-tv-title">Time Auction</div>
            <div class="ta-tv-sub">HOLD TO BID · ALL-PAY · THE CLOCK IS THE CURRENCY</div>
          </div>
        </div>
        <div class="ta-tv-round">
          <span class="lbl">LOT</span>
          <span class="num">${v.round}<small>/${v.totalRounds}</small></span>
          <span class="ta-tv-stepchip step-${step}">${step === 'bidding' ? 'BIDDING' : 'REVEAL'}</span>
        </div>
        <div class="ta-tv-clock ${paused ? 'paused' : ''}">
          <div class="ta-tv-ring" data-ring="1" ${timerAttrs(v.timer, v.roundMs, skew)}>${v.awaitingNextRound ? `LOT ${v.nextRound || v.round + 1}` : '--:--'}</div>
          <div class="ta-tv-clock-lbl">${timerLabel}</div>
        </div>
      </header>
      <div class="ta-tv-main">
        <section class="ta-tv-center">${center}</section>
        ${railHTML(v, step === 'reveal')}
      </div>
      <footer class="ta-tv-foot">
        <span class="ta-tv-foot-dot" aria-hidden="true"></span>
        <span class="ta-tv-foot-text">${footer}</span>
        <span class="ta-tv-foot-right">${v.totalPlayers} players · ${v.totalLots} lots · ${v.totalTokensAwarded ?? 0} gem${(v.totalTokensAwarded ?? 0) === 1 ? '' : 's'} · ${v.totalValueAwarded ?? 0} pts awarded</span>
      </footer>
    </div>`;
}

function gemStyle(type) {
  const c = GEM_COLORS[type] || GEM_COLORS.diamond;
  return `--tone:${c.main};--tone-hi:${c.light};--tone-ink:${c.dark};`;
}

function stageBidding(v) {
  const players = v.players || [];
  const type = (v.lot && v.lot.type) || 'diamond';
  const lot = v.lot || {
    number: v.round,
    label: 'Gemstone',
    type,
    karat: 1,
    multiplier: 6,
    value: 6,
  };
  const paused = !!v.timer?.paused;
  const open = v.biddingOpen !== false && !paused;

  const lamp = `<div class="ta-window-light ${open ? 'is-open' : paused ? 'is-paused' : ''}" role="status" aria-live="polite">
      <span class="ta-window-lamp" aria-hidden="true"><i></i></span>
      <div class="ta-window-copy">
        <b>${open ? '● BIDDING WINDOW OPEN · ALL HOLDS &amp; TIMES SEALED' : paused ? 'BIDDING PAUSED · ACTIVE HOLDS LOCKED' : 'BIDDING WINDOW CLOSED'}</b>
        <span>${open ? 'Every second held is spent, win or lose.' : paused ? 'The host paused the clock. Wait to resume.' : 'Wait for the next lot.'}</span>
      </div>
      <span class="ta-window-meta">${open ? 'BLIND ALL-PAY' : paused ? 'PAUSED' : 'SEALED'}</span>
    </div>`;

  const seats = players
    .map(
      (p) => `<div class="ta-roster-pill">
          ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 24, animated: true, decorative: true })}
          <span class="nm">${esc(p.name)}</span>
          <span class="pts">${Number(p.tokenValue) || 0}<small>PTS</small></span>
          <span class="cnt">${p.tokens || 0}g</span>
        </div>`,
    )
    .join('');

  return `<div class="ta-tv-stage-panel step-bidding ${open ? 'is-open' : ''}">
      ${lamp}
      <div class="ta-vault-pedestal" style="${gemStyle(type)}">
        <div class="ta-vault-top">
          <span>LOT ${v.round} OF ${v.totalLots}</span>
          <span>MUSEUM VAULT · GEMSTONE ON THE BLOCK</span>
        </div>
        <div class="ta-vault-core">
          <div class="ta-vault-plinth" aria-hidden="true">
            ${gemIcon(type, 'ta-gem-pedestal')}
          </div>
          <div class="ta-vault-info">
            <div class="ta-stage-kicker">ON THE BLOCK</div>
            <h2 class="ta-vault-title">${esc(lot.label)}</h2>
            <div class="ta-eq-bar" aria-label="Gem value equation: ${esc(tokenFormula(lot))}">
              <span class="ta-eq-term"><b>${esc(String(type).toUpperCase())}</b><small>×${esc(lot.multiplier)}</small></span>
              <span class="ta-eq-op" aria-hidden="true">×</span>
              <span class="ta-eq-term"><b>${esc(lot.karat)}K</b><small>KARAT</small></span>
              <span class="ta-eq-op" aria-hidden="true">=</span>
              <span class="ta-eq-total"><b>${esc(lot.value)}</b><small>PTS</small></span>
            </div>
            <p class="ta-vault-sub">Longest positive hold wins this gemstone.</p>
          </div>
        </div>
      </div>
      <div class="ta-roster-ribbon-wrap">
        <div class="ta-roster-ribbon-label"><span>SEATED TABLE · ${players.length}</span><span>NO LIVE HOLD INDICATORS</span></div>
        <div class="ta-roster-ribbon">${seats}</div>
      </div>
    </div>`;
}

function bidRowHTML(b, isYou = false) {
  return `<div class="ta-tv-bid-row ${b.isWinner ? 'win' : ''} ${!b.hasBid ? 'nobid' : ''}">
      <span class="nm"><span class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, b), { size: 24, animated: true, decorative: true })}<span>${b.isWinner ? '<i class="crown" aria-hidden="true">★</i>' : ''}${esc(b.name)}</span></span></span>
      <span class="dur">${b.hasBid ? formatBid(b.durationMs) : 'no bid'}</span>
      <span class="rem">${formatRemaining(b.remainingMs)}</span>
    </div>`;
}

function bidColHTML(bids) {
  return `<div class="ta-tv-bid-col">
      <div class="ta-tv-bid-head"><span>PLAYER</span><span>HOLD</span><span>TIME LEFT</span></div>
      ${bids.map((b) => bidRowHTML(b)).join('')}
    </div>`;
}

function stageReveal(v) {
  const r = v.lastReveal;
  const lot = r?.token || v.lot || { number: v.round, label: 'Gemstone', type: 'diamond', karat: 1, multiplier: 6, value: 6 };
  const type = lot.type || 'diamond';
  if (!r) {
    return `<div class="ta-tv-stage-panel step-reveal"><div class="ta-tv-reveal-empty">Revealing lot ${v.round}…</div></div>`;
  }
  const tieNote =
    r.tieBreak === 'remaining'
      ? 'Tie on hold length — more time left wins'
      : r.tieBreak === 'draw'
        ? 'Level on hold length and time — lower secret draw wins'
        : '';
  const valTxt = tokenValueText(r.winningValue ?? lot.value ?? 0);
  const winnerCopy = r.winnerId
    ? `<h2 class="ta-tv-reveal-title"><span class="ta-tv-reveal-name">${esc(r.winnerName)}</span> wins ${esc(r.label)} <em class="ta-tv-reveal-val">+${esc(valTxt)}</em></h2>
       <p class="ta-tv-reveal-sub">${esc(tokenFormula(lot))} · winning hold <b>${formatBid(r.winningDurationMs)}</b>${tieNote ? ` · ${esc(tieNote)}` : ''}</p>`
    : `<h2 class="ta-tv-reveal-title"><span class="ta-tv-reveal-name">Passed in</span></h2>
       <p class="ta-tv-reveal-sub">Nobody bid more than 0 — ${esc(r.label)} (${esc(tokenValueText(lot.value))}) stays on the table.</p>`;
  const bids = r.bids || [];
  const twoCols = bids.length > 10;
  let bidsHTML;
  if (twoCols) {
    const half = Math.ceil(bids.length / 2);
    bidsHTML = `<div class="ta-tv-bid-cols">${bidColHTML(bids.slice(0, half))}${bidColHTML(bids.slice(half))}</div>`;
  } else {
    bidsHTML = bidColHTML(bids);
  }
  const nextTxt =
    v.round >= v.totalRounds
      ? 'Final result next — all lots complete'
      : 'Next lot starts automatically — stay on your phones';
  return `<div class="ta-tv-stage-panel step-reveal ${r.winnerId ? '' : 'passed'}">
      <div class="ta-tv-reveal-hero" style="${gemStyle(type)}">
        <div class="ta-tv-gem-badge" aria-hidden="true">
          ${gemIcon(type, 'ta-gem-hero')}
        </div>
        <div class="ta-tv-reveal-copy">
          <div class="ta-stage-kicker">LOT ${r.round} OF ${r.totalLots} · ${esc(lot.label)} · ${esc(tokenValueText(lot.value))} · REVEAL</div>
          ${winnerCopy}
        </div>
      </div>
      <div class="ta-tv-bids ${twoCols ? 'two-col' : ''} ${bids.length > 14 ? 'many' : ''}">
        ${bidsHTML}
      </div>
      <div class="ta-tv-next"><span class="pulse-dot" aria-hidden="true"></span>${nextTxt}</div>
    </div>`;
}

function auctionLogHTML(events) {
  const revealed = (events || []).filter((e) => e.type === 'lot_revealed').slice().reverse();
  if (!revealed.length) {
    return `<div class="ta-tv-log-empty">Completed lots appear here.</div>`;
  }
  return `<div class="ta-tv-log-list">${revealed
    .map((ev) => {
      const won = !!ev.winnerId;
      const val = ev.token?.value ?? ev.winningValue ?? 0;
      return `<div class="ta-tv-log-row ${won ? 'won' : 'passed'}">
        <span class="lot">L${ev.round}</span>
        <div class="main">
          <b>${esc(ev.label || ev.token?.label || 'Gem')} <small>${val} PTS</small></b>
          <span>${won ? `${esc(ev.winnerName)} · ${formatBid(ev.winningDurationMs)}` : 'Passed in · no bids'}</span>
        </div>
      </div>`;
    })
    .join('')}</div>`;
}

function railHTML(v, showTimes) {
  const standings = v.standings || [];
  const many = standings.length > 10;
  const rows = standings
    .map(
      (s) => `<div class="ta-tv-stand-row ${(s.tokenValue ?? 0) > 0 && s.rank === 1 ? 'leader' : ''}" title="${s.tokens ?? 0} gem${(s.tokens ?? 0) === 1 ? '' : 's'} won">
        <span class="rk">${s.rank}</span>
        <span class="nm"><span class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, s), { size: 22, animated: true, decorative: true })}<span>${esc(s.name)}</span></span></span>
        <span class="tm">${showTimes && Number.isFinite(s.remainingMs) ? formatRemaining(s.remainingMs) : '—'}</span>
        <span class="tk">${s.tokenValue ?? 0}<small>PTS</small></span>
      </div>`,
    )
    .join('');
  return `<aside class="ta-tv-rail">
      <section class="ta-tv-rail-card ta-tv-stand-card">
        <div class="ta-tv-rail-head">
          <h3>Gem value leaders</h3>
          <span>${showTimes ? 'TIME LEFT' : 'TIME HIDDEN'}</span>
        </div>
        <div class="ta-tv-stands ${many ? 'many' : ''}">${rows}</div>
      </section>
      <section class="ta-tv-rail-card ta-tv-log-card">
        <div class="ta-tv-rail-head">
          <h3>Auction log</h3>
          <span>LATEST FIRST</span>
        </div>
        ${auctionLogHTML(v.events)}
      </section>
    </aside>`;
}

// ---------------------------------------------------------------------------
// Final result — winner board + payout
// ---------------------------------------------------------------------------

function showResult(withSound) {
  if (!revealEl || !payload) return;
  const res = payload.view?.result;
  if (!res) return;
  showingResult = true;
  swapScene('result');
  revealEl.className = 'ta-tv-reveal show result';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = resultHTML(res);
  if (withSound) sound?.playWin?.();
}

function resultHTML(res) {
  const many = res.players.length > 10;
  const rows = res.players
    .map(
      (p) => `<div class="ta-tvr-row ${p.rank === 1 ? 'champ' : ''}">
        <span class="rk">${p.rank}</span>
        ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 32, animated: true, decorative: true })}
        <span class="who"><b>${esc(p.name)}</b><small>${p.tokenValue ?? 0} gem value · ${p.tokens} gem${p.tokens === 1 ? '' : 's'} · ${formatClock(p.remainingMs)} left · ${formatBid(p.spentMs)} spent</small></span>
        <span class="tk">${p.tokenValue ?? 0}<small>PTS</small></span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}<small>PTS</small></span>
      </div>`,
    )
    .join('');
  return `<div class="ta-tv-result-wrap">
      ${confetti(44)}
      <div class="ta-tv-result">
        <header class="ta-tvr-head">
          <div class="eyebrow">TIME AUCTION · GAME OVER · ${res.totalLots} LOTS · HIGHEST GEM VALUE WINS</div>
          <h1>${esc(res.winnerName)} wins!</h1>
          <p>${esc(res.subline || '')}</p>
        </header>
        <div class="ta-tvr-grid ${many ? 'many' : ''}">${rows}</div>
        <footer class="ta-tvr-foot">Host: return everyone to the waiting room — there are more games on the shelf.</footer>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Rules overlay & keyboard
// ---------------------------------------------------------------------------

function openRules() {
  if (!payload) return;
  rulesOpen = true;
  rulesIndex = 0;
  rulesEl.classList.add('show');
  renderRulesOverlay();
}

function closeRules() {
  if (!rulesOpen) return;
  rulesOpen = false;
  if (rulesEl) {
    rulesEl.classList.remove('show');
    rulesEl.innerHTML = '';
  }
}

function toggleRules() {
  if (rulesOpen) closeRules();
  else openRules();
}

function renderRulesOverlay() {
  if (!rulesEl || !payload) return;
  const slides = tvSlides();
  const len = slides.length;
  rulesIndex = ((rulesIndex % len) + len) % len;
  const s = slides[rulesIndex];
  rulesEl.innerHTML = `<div class="ta-rvt">
      <div class="ta-rvt-top">
        <div>
          <div class="slide-kicker">${esc(s.kicker)}</div>
          <h2 class="slide-title">${esc(s.title)}</h2>
        </div>
        <div class="ta-rvt-nav"><span>${rulesIndex + 1} / ${len}</span><span class="ta-rvt-keys">← → change slide · Esc close</span></div>
      </div>
      <div class="ta-rvt-body slide-body"><div class="slide-inner">${s.html}</div></div>
      <div class="slide-dots">${slides.map((_, i) => `<span class="${i === rulesIndex ? 'on' : ''}"></span>`).join('')}</div>
    </div>`;
}

function onKey(e) {
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const k = e.key;
  if (k === 'm' || k === 'M') {
    toggleMute();
    return;
  }
  if (k === 'f' || k === 'F') {
    toggleFullscreen();
    return;
  }
  if (k === 'r' || k === 'R') {
    toggleRules();
    return;
  }
  if (rulesOpen) {
    if (k === 'ArrowRight' || k === ' ') {
      e.preventDefault();
      rulesIndex++;
      renderRulesOverlay();
    } else if (k === 'ArrowLeft') {
      e.preventDefault();
      rulesIndex--;
      renderRulesOverlay();
    } else if (k === 'Escape') {
      closeRules();
    }
  }
}

function toggleMute() {
  if (!sound) return;
  const muted = sound.toggleMute();
  const btn = cornerEl?.querySelector('[data-ta-btn="sound"]');
  if (btn) btn.textContent = muted ? '🔇' : '🔊';
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}

// ---------------------------------------------------------------------------
// Ticker
// ---------------------------------------------------------------------------

function tick() {
  if (!root) return;
  if (stageEl) tickCountdowns(stageEl, skew);

  const v = payload?.view;
  if (!v || v.phase !== 'playing' || showingResult || rulesOpen) {
    lastTickSec = null;
    return;
  }
  const t = v.timer;
  if (!t || t.paused || !t.endsAt) {
    lastTickSec = null;
    return;
  }
  const rem = t.endsAt - (Date.now() + skew);
  const sec = Math.ceil(rem / 1000);
  if (v.step === 'bidding' && sec <= 5 && sec > 0) {
    if (sec !== lastTickSec) {
      lastTickSec = sec;
      sound?.playTick?.(sec);
    }
  } else {
    lastTickSec = null;
  }
  if (v.step === 'bidding' && rem <= 0) {
    const key = `${v.round}:${v.step}`;
    if (timeUpKey !== key) {
      timeUpKey = key;
      sound?.playTimeUp?.();
    }
  }
}

// Used by the platform TV waiting room and briefing (rules carousel).
export function waitingSlides() {
  return tvSlides();
}
export function briefingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides, briefingSlides };
