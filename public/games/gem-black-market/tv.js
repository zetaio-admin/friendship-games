// Gem Black Market — TV screen UI ("Midnight Studio" / "Game Night Broadcast").
// Public view only: the seat draw, the secret opening bid, the swap-table board
// (every card face down), the round reveal board and the staged Manitto result.
// Never renders private hands, peeks, bids or Manitto partners before their reveal.
import {
  CARD_META,
  cardMeta,
  cardLabel,
  cardShort,
  prettyDelta,
  eventTicker,
  renderRulesHTML,
  tvSlides,
  STEP_LABELS,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { bigReveal, confetti } from '/js/shared/reveal.js';

// ---------------------------------------------------------------------------
// Module state
// ---------------------------------------------------------------------------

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
let sceneName = 'none'; // 'none' | 'deal' | 'bid' | 'swap' | 'reveal' | 'pending' | 'result'
let prevDrawn = new Set();

let eventsInit = false;
let lastEventId = 0;
let feedTopId = 0;

let stageSig = '';
let resultShown = false;
let resultKey = '';

let rulesOpen = false;
let rulesIndex = 0;
let rulesMode = 'slides'; // 'slides' | 'sheet'

let lastTickSec = null;
let lastTimeUpKey = '';
let tickTimer = null;
let keyHandler = null;
let unlockHandler = null;

const SCENE_AMBIENCE = {
  deal: 'deal',
  bid: 'game',
  swap: 'game',
  reveal: 'game',
  pending: 'game',
  result: 'result',
};

// ---------------------------------------------------------------------------
// Icon marks (inline SVG so they render identically on every TV browser)
// ---------------------------------------------------------------------------

const GEM_MARK = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.5 3h11L22 9l-10 12L2 9l4.5-6Z" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linejoin="round"/><path d="M2 9h20M9 3l3 18M15 3l-3 18M6.5 3 8.6 9M17.5 3l-2.1 6" fill="none" stroke="currentColor" stroke-width="1.4" stroke-linejoin="round"/></svg>`;

const EYE_ICON = `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M2.2 12S5.8 5.6 12 5.6 21.8 12 21.8 12 18.2 18.4 12 18.4 2.2 12 2.2 12Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="2.9" fill="currentColor"/></svg>`;

const CARD_ICONS = {
  diamond: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M7 3.5h10l4 5.8-9 11.7L3 9.3l4-5.8Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M3 9.3h18M9.2 3.5 12 21M14.8 3.5 12 21M7 3.5l2.2 5.8M17 3.5l-2.2 5.8" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round"/></svg>`,
  gold: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="m12 2.4 2.9 6 6.6.9-4.8 4.6 1.2 6.5L12 17.3 6.1 20.4l1.2-6.5L2.5 9.3l6.6-.9L12 2.4Z" fill="currentColor"/></svg>`,
  silver: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="12" cy="12" r="8.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="12" cy="12" r="4.3" fill="none" stroke="currentColor" stroke-width="2"/></svg>`,
  copper: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M12 2.6 20 7.3v9.4L12 21.4 4 16.7V7.3L12 2.6Z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><circle cx="12" cy="12" r="3.3" fill="currentColor"/></svg>`,
  bomb: `<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><circle cx="10.4" cy="14.4" r="6.4" fill="currentColor"/><path d="M14.9 10.2 18.4 6.7M18.9 3.5v2.2M21.6 6.2h-2.2M21.2 3.7l-1.5 1.5" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>`,
};

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function num(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '0';
  return v < 0 ? `−${Math.abs(v)}` : String(v);
}

function intOrNull(x) {
  if (x == null || x === '') return null;
  const n = Number(x);
  return Number.isFinite(n) ? n : null;
}

function sfx(name, ...args) {
  try {
    const fn = sound && sound[name];
    if (typeof fn === 'function') fn.apply(sound, args);
  } catch {}
}

function maxEventId(events) {
  let m = 0;
  if (Array.isArray(events)) {
    for (const e of events) {
      const id = Number(e && e.id);
      if (Number.isFinite(id) && id > m) m = id;
    }
  }
  return m;
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c && c.sound ? c.sound : null;
  resetAll();
  root.innerHTML = `
    <div class="gbm-tv-stage" id="gbm-tv-stage"></div>
    <div class="tv-reveal gbm-tv-reveal" id="gbm-tv-reveal" aria-live="polite"></div>
    <div class="tv-rules-overlay gbm-tv-rules" id="gbm-tv-rules" role="dialog" aria-modal="true" aria-label="How to play Gem Black Market"></div>
    <div class="tv-corner">
      <button type="button" data-gbm-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound" aria-pressed="false">🔊</button>
      <button type="button" data-gbm-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-gbm-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
      <button type="button" data-fg-reconnect title="Reconnect and load the latest state" aria-label="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span></button>
    </div>
    <div class="tv-sound-hint" id="gbm-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#gbm-tv-stage');
  revealEl = root.querySelector('#gbm-tv-reveal');
  rulesEl = root.querySelector('#gbm-tv-rules');
  hintEl = root.querySelector('#gbm-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  const soundBtn = cornerEl?.querySelector('[data-gbm-btn="sound"]');
  if (soundBtn && sound && sound.muted) {
    soundBtn.textContent = '🔇';
    soundBtn.setAttribute('aria-pressed', 'true');
  }

  tickTimer = setInterval(tick, 150);

  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gbm-btn]');
    if (!btn) return;
    if (sound?.ctx) sfx('playClick');
    const action = btn.dataset.gbmBtn;
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
  });

  rulesEl?.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-gbm-rules-act]');
    if (!btn) return;
    if (sound?.ctx) sfx('playClick');
    const act = btn.dataset.gbmRulesAct;
    if (act === 'sheet') {
      rulesMode = 'sheet';
      renderRulesOverlay();
    } else if (act === 'slides') {
      rulesMode = 'slides';
      renderRulesOverlay();
    } else if (act === 'next') {
      rulesMode = 'slides';
      rulesIndex++;
      renderRulesOverlay();
    } else if (act === 'prev') {
      rulesMode = 'slides';
      rulesIndex--;
      renderRulesOverlay();
    }
  });

  unlockHandler = () => {
    try {
      sound?.unlock?.();
    } catch {}
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound?.ctx) {
    try {
      sound.unlock?.();
    } catch {}
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetAll() {
  payload = null;
  skew = 0;
  sceneName = 'none';
  prevDrawn = new Set();
  eventsInit = false;
  lastEventId = 0;
  feedTopId = 0;
  stageSig = '';
  resultShown = false;
  resultKey = '';
  rulesOpen = false;
  rulesIndex = 0;
  rulesMode = 'slides';
  lastTickSec = null;
  lastTimeUpKey = '';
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
  try {
    sound?.scene?.('none');
  } catch {}
  root = null;
  ctx = null;
  sound = null;
  stageEl = null;
  revealEl = null;
  rulesEl = null;
  hintEl = null;
  cornerEl = null;
  payload = null;
}

// ---------------------------------------------------------------------------
// Scene transitions & sound cues
// ---------------------------------------------------------------------------

function playSceneCue(prev, next) {
  if (!sound) return;
  if (next === 'deal') {
    sfx('playAlert');
    return;
  }
  if (next === 'bid') {
    if (prev === 'deal' || prev === 'result') sfx('playRoundStart');
    else sfx('playAlert');
    return;
  }
  if (next === 'swap') {
    if (prev === 'reveal' || prev === 'deal') sfx('playRoundStart');
    else sfx('playAlert');
    return;
  }
  if (next === 'reveal') {
    sfx('playCardFlip');
    sfx('playStinger', true);
    return;
  }
  if (next === 'result') {
    sfx('playCelebrate');
    return;
  }
  if (next === 'pending') {
    sfx('playAlert');
  }
}

function setScene(next, { cue = true } = {}) {
  const prev = sceneName;
  if (prev === next) return;
  sceneName = next;
  stageSig = '';
  feedTopId = 0;
  try {
    sound?.scene?.(SCENE_AMBIENCE[next] || 'none');
  } catch {}
  if (cue) playSceneCue(prev, next);
}

function playEventCues(fresh, scene) {
  if (!sound || !Array.isArray(fresh) || !fresh.length) return;
  for (const ev of fresh) {
    if (!ev || typeof ev !== 'object') continue;
    if (ev.type === 'bid_resolved' && scene === 'bid') sfx('playStinger', true);
    else if (ev.type === 'pass_changed' && scene === 'swap') sfx('playAlert');
    else if (ev.type === 'bomb_bonus' && scene === 'swap') sfx('playDraw');
  }
}

// ---------------------------------------------------------------------------
// State updates
// ---------------------------------------------------------------------------

function desiredScene(v, isEnded) {
  if (isEnded) return 'result';
  switch (v.step) {
    case 'bid':
      return 'bid';
    case 'swap':
      return 'swap';
    case 'reveal':
      return 'reveal';
    case 'ended':
      return v.roundReveal ? 'reveal' : 'pending';
    default:
      return 'pending';
  }
}

function update(p) {
  if (!root) return;
  if (!p || !p.room || !p.view) return; // partial / initial payloads
  payload = p;
  skew = Number.isFinite(Number(p.serverNow)) ? Number(p.serverNow) - Date.now() : 0;
  const room = p.room;
  const v = p.view;
  const isDealing = v.phase === 'dealing' || room.phase === 'dealing';
  const isEnded = !isDealing && (v.phase === 'ended' || room.phase === 'ended' || !!v.result);

  if (isDealing) {
    handleDealing(room, v);
    return;
  }

  const wasScene = sceneName;

  // Coming out of the seat draw: replay the opening events (fresh game sounds).
  if (wasScene === 'deal') {
    eventsInit = true;
    lastEventId = 0;
    closeRules();
  } else if (!eventsInit) {
    // Direct entry (TV refreshed mid-game): skip history so old cues don't fire.
    eventsInit = true;
    lastEventId = maxEventId(v.events);
  }

  const events = Array.isArray(v.events) ? v.events : [];
  const fresh = [];
  for (const e of events) {
    if (!e || typeof e !== 'object') continue;
    const id = Number(e.id);
    if (Number.isFinite(id) && id > lastEventId) fresh.push(e);
  }
  if (fresh.length) {
    let m = lastEventId;
    for (const e of fresh) m = Math.max(m, Number(e.id) || 0);
    lastEventId = m;
  }

  const next = desiredScene(v, isEnded);

  if (next === 'result') {
    const res = v.result;
    if (!res) {
      // Phase flipped before the result payload arrived.
      if (resultShown) hideResult();
      if (wasScene !== 'pending' && wasScene !== 'deal') setScene('pending', { cue: wasScene !== 'none' });
      renderStageIfChanged();
      return;
    }
    const key = resultKeyOf(res);
    if (wasScene !== 'result') setScene('result', { cue: false });
    if (!resultShown || resultKey !== key) {
      showResult(wasScene !== 'none' && wasScene !== 'result');
    }
    renderStageIfChanged();
    return;
  }

  if (resultShown) hideResult();

  if (next !== wasScene) {
    setScene(next, { cue: wasScene !== 'none' });
  }
  if (fresh.length) playEventCues(fresh, next);

  renderStageIfChanged();
}

function handleDealing(room, v) {
  if (!stageEl) return;
  const players = Array.isArray(room?.players) ? room.players.filter(Boolean) : [];
  const drawnNames = new Set(players.filter((x) => x && x.drawn).map((x) => x.name));

  if (sceneName !== 'deal') {
    if (resultShown) hideResult();
    closeRules();
    eventsInit = false;
    lastEventId = 0;
    prevDrawn = new Set();
    setScene('deal');
    renderDealing(room, players, v, new Set());
    prevDrawn = drawnNames;
    return;
  }

  const newly = new Set();
  for (const n of drawnNames) if (!prevDrawn.has(n)) newly.add(n);
  for (const _ of newly) sfx('playDraw');
  if (players.length > 0 && drawnNames.size === players.length && prevDrawn.size < players.length) {
    sfx('playAllDrawn');
  }
  prevDrawn = drawnNames;
  renderDealing(room, players, v, newly);
}

// ---------------------------------------------------------------------------
// Card components
// ---------------------------------------------------------------------------

function cardBackHTML(size = 'md', extraClass = '') {
  const extra = extraClass ? ` ${extraClass}` : '';
  return `<div class="gbm-card is-back size-${esc(size)}${extra}" role="img" aria-label="Face-down card"><span class="gbm-card-back-emblem" aria-hidden="true">${GEM_MARK}</span></div>`;
}

function cardHTML(card, opts = {}) {
  const size = opts.size || 'md';
  const extra = opts.extraClass ? ` ${opts.extraClass}` : '';
  if (!card || card.hidden) return cardBackHTML(size, opts.extraClass || '');
  const meta = cardMeta(card);
  const isBomb = card.kind === 'bomb' || card.type === 'bomb';
  const icon = isBomb ? CARD_ICONS.bomb : CARD_ICONS[card.type] || CARD_ICONS.diamond;
  const typeText = isBomb ? 'BOMB' : String(meta.label || 'GEM').toUpperCase();
  const aria = cardLabel(card);
  return `<div class="gbm-card size-${esc(size)} tone-${esc(meta.tone)}${isBomb ? ' is-bomb' : ''}${extra}" role="img" aria-label="${esc(aria)}">
    <span class="gbm-card-glyph" aria-hidden="true">${icon}</span>
    <span class="gbm-card-val">${esc(num(card.value))}</span>
    <span class="gbm-card-type" aria-hidden="true">${esc(typeText)}</span>
  </div>`;
}

// ---------------------------------------------------------------------------
// THE SEAT DRAW — stage 0
// ---------------------------------------------------------------------------

function renderDealing(room, players, v, newly) {
  if (!stageEl) return;
  const total = players.length || Number(v?.totalPlayers) || 0;
  const drawn = players.filter((p) => p && p.drawn).length;
  const all = total > 0 && drawn === total;
  const waitingOn = players.filter((p) => p && !p.drawn).map((p) => p.name).filter(Boolean);
  const rawCols = total <= 4 ? Math.max(1, total) : total <= 12 ? Math.ceil(total / 2) : Math.ceil(total / 3);
  const cols = Math.max(2, Math.min(8, rawCols));
  const pct = total > 0 ? Math.round((drawn / total) * 100) : 0;

  const cards = players.length
    ? players
        .map((p) => {
          const isDrawn = !!p.drawn;
          const just = !!(newly && newly.has(p.name));
          return `<div class="gbm-dt-card ${isDrawn ? 'drawn' : ''} ${just ? 'just' : ''}">
            <div class="gbm-dt-back" aria-hidden="true">
              <span class="gbm-dt-emblem">${isDrawn ? GEM_MARK : '<span class="gbm-dt-q">?</span>'}</span>
              ${isDrawn ? '<span class="gbm-dt-check">✓</span>' : ''}
            </div>
            <div class="gbm-dt-name">${esc(p.name || 'Player')}</div>
            <div class="gbm-dt-status">${isDrawn ? 'SEAT DRAWN ✓' : 'DRAWING…'}</div>
          </div>`;
        })
        .join('')
    : '<div class="gbm-deal-empty">Waiting for players to join…</div>';

  stageEl.innerHTML = `
    <div class="gbm-screen gbm-deal">
      <header class="gbm-deal-head">
        <div class="deal-bug"><span class="deal-stage-chip">SEAT DRAW</span><span class="deal-step-chip">GEM BLACK MARKET</span></div>
        <h1 class="deal-title gbm-deal-title">DRAW YOUR <em>SEAT</em></h1>
        <p class="gbm-deal-sub">Tap the card on your phone. Your draw number sets the base swap order and breaks ties — the opening bid decides who leads Round 1.</p>
      </header>
      <div class="gbm-deal-grid" style="--cols:${cols}">${cards}</div>
      <div class="gbm-deal-foot ${all ? 'all' : ''}">
        <b>${esc(drawn)} / ${esc(total)}</b>
        <div class="gbm-progress gbm-deal-progress" role="progressbar" aria-label="Seats drawn" aria-valuemin="0" aria-valuemax="${esc(total)}" aria-valuenow="${esc(drawn)}"><div style="width:${pct}%"></div></div>
        <span>${
          all
            ? 'ALL SEATS DRAWN — WAITING FOR THE HOST TO OPEN THE BID'
            : waitingOn.length
              ? `STILL TO DRAW: ${esc(waitingOn.join(' · '))}`
              : 'WAITING FOR PLAYERS…'
        }</span>
      </div>
    </div>`;
  tickCountdowns(stageEl, skew);
}

// ---------------------------------------------------------------------------
// Stage signature — skip redundant DOM rebuilds so pulses/animations stay calm
// ---------------------------------------------------------------------------

function viewSignature(v, isEnded) {
  const evs = Array.isArray(v.events) ? v.events : [];
  const firstEv = evs.length ? Number(evs[0]?.id) || 0 : 0;
  const lastEv = evs.length ? Number(evs[evs.length - 1]?.id) || 0 : 0;
  const players = (Array.isArray(v.players) ? v.players : []).map((p) => [
    p && p.id,
    p && p.name,
    p && p.draw,
    p && p.bidSubmitted ? 1 : 0,
    p && p.isCurrent ? 1 : 0,
  ]);
  const bid = v.bid ? [v.bid.submittedCount, v.bid.totalPlayers, v.bid.resolved ? 1 : 0, v.bid.winnerId, v.bid.amount] : null;
  let rr = null;
  if (v.roundReveal) {
    const r = v.roundReveal;
    rr = [
      r.round,
      r.finalRound ? 1 : 0,
      r.nextFirstPlayerId,
      r.nextFirstPlayerName,
      r.nextFirstReason,
      (r.buyersSlot || []).map((c) => (c && !c.hidden ? `${c.type}:${c.value}` : 'h')),
      r.trash && !r.trash.hidden ? `${r.trash.type}:${r.trash.value}` : 'h',
      (r.scores || []).map((s) => [
        s && s.playerId,
        s && s.name,
        s && s.card ? `${s.card.type}:${s.card.value}` : 'h',
        s && s.matchedType,
        s && s.matchedCount,
        s && s.gemPoints,
        s && s.bombPoints,
        s && s.bombBonus,
        s && s.diamondBonus,
        s && s.peekCost,
        s && s.bidCost,
        s && s.roundScore,
        s && s.ownTotal,
      ]),
    ];
  }
  return JSON.stringify([
    sceneName,
    isEnded ? 1 : 0,
    v.phase,
    v.round,
    v.roundsTotal,
    v.step,
    v.pass,
    v.turnIndex,
    v.turnTotal,
    v.currentPlayerId,
    v.currentPlayerName,
    v.awaitingNextRound ? 1 : 0,
    v.awaitingRound ? 1 : 0,
    v.nextRound,
    v.firstPlayerName,
    v.peekCost,
    v.roundMs,
    v.timer ? [v.timer.endsAt ?? 0, v.timer.paused ? 1 : 0, v.timer.remainingMs ?? 0] : null,
    bid,
    players,
    evs.length,
    firstEv,
    lastEv,
    rr,
    payload?.room?.code,
    payload?.room?.playerCount,
  ]);
}

function renderStageIfChanged() {
  if (!stageEl || !payload || sceneName === 'deal') return;
  const v = payload.view;
  if (!v) return;
  const sig = viewSignature(v, sceneName === 'result');
  if (sig === stageSig) return;
  stageSig = sig;
  stageEl.innerHTML = stageHTML(v);
  tickCountdowns(stageEl, skew);
}

// ---------------------------------------------------------------------------
// Header, ribbon, step chips
// ---------------------------------------------------------------------------

function stepInfo(v, isEnded) {
  const step = v.step;
  if (isEnded) return { key: 'ended', label: 'ROUND REVEAL' };
  if (step === 'ended') {
    return v.roundReveal ? { key: 'reveal', label: 'ROUND REVEAL' } : { key: 'ended', label: 'ROUND REVEAL' };
  }
  if (step === 'bid') return { key: 'bid', label: 'OPENING BID' };
  if (step === 'swap') {
    return v.pass === 'ccw' ? { key: 'ccw', label: 'REVERSE PASS' } : { key: 'cw', label: 'SWAP · CLOCKWISE' };
  }
  if (step === 'reveal') return { key: 'reveal', label: 'ROUND REVEAL' };
  return { key: 'idle', label: String(STEP_LABELS[step] || 'Get ready').toUpperCase() };
}

function nowInfo(v, isEnded) {
  const t = v.timer || {};
  const step = v.step;
  const nn = (name) => String(name || 'Player').toUpperCase();
  const gate = isEnded || step === 'reveal' || step === 'ended' || !!v.awaitingNextRound || !!v.awaitingRound;
  const paused = !!t.paused && !gate;
  let text = '';
  let cls = '';
  let note = '';

  if (isEnded) {
    text = `GAME OVER — ${nn(v.result?.winnerName)} WINS GEM BLACK MARKET`;
    cls = 'is-result';
    note = 'FINAL';
  } else if (step === 'bid') {
    const b = v.bid || {};
    const players = Array.isArray(v.players) ? v.players : [];
    const total = Number.isFinite(Number(b.totalPlayers)) ? Number(b.totalPlayers) : Number(v.totalPlayers) || players.length;
    const sub = Number.isFinite(Number(b.submittedCount)) ? Number(b.submittedCount) : players.filter((p) => p && p.bidSubmitted).length;
    if (v.awaitingRound || v.awaitingNextRound) {
      text = `WAITING FOR THE HOST TO START ROUND ${v.nextRound ?? v.round ?? 1}`;
      cls = 'is-wait';
      note = 'HOST GATE';
    } else if (b.resolved && b.winnerName) {
      const amt = intOrNull(b.amount);
      text = `${nn(b.winnerName)} WINS THE OPENING BID${amt != null ? ` — ${Math.abs(amt)} PT${Math.abs(amt) === 1 ? '' : 'S'}` : ''} · LEADS ROUND 1`;
      cls = 'is-bid';
      note = 'BID RESOLVED';
    } else {
      text = `OPENING BID — ${sub} / ${total} BIDS LOCKED`;
      cls = 'is-bid';
      note = 'SECRET BIDS';
    }
  } else if (step === 'swap') {
    const ti = intOrNull(v.turnIndex);
    const tt = Math.max(1, Number(v.turnTotal) || (Array.isArray(v.players) ? v.players.length : 0) || 1);
    const rev = v.pass === 'ccw';
    const passLbl = v.pass === 'cw' || v.pass === 'ccw' ? (rev ? 'REVERSE PASS' : 'CLOCKWISE') : 'SWAP PASS';
    if (v.awaitingNextRound || v.awaitingRound) {
      const rNo = Number(v.round) || 1;
      const nextNo = v.nextRound ?? rNo + 1;
      text = v.awaitingNextRound
        ? `ROUND ${v.round ?? rNo} COMPLETE — WAITING FOR THE HOST TO START ROUND ${nextNo}`
        : `WAITING FOR THE HOST TO START ROUND ${v.nextRound ?? v.round ?? 1}`;
      cls = 'is-wait';
      note = 'HOST GATE';
    } else if (v.currentPlayerName) {
      if (rev && ti === 0) {
        text = `PASS REVERSED — ${nn(v.currentPlayerName)} MUST SWAP — 1 OF ${tt}`;
        cls = 'is-reverse';
      } else {
        text = `${nn(v.currentPlayerName)} MUST SWAP — ${ti != null ? ti + 1 : 1} OF ${tt}`;
        cls = rev ? 'is-reverse' : 'is-swap';
      }
      note = passLbl;
    } else {
      text = `${passLbl} — GET READY FOR THE NEXT SWAP`;
      cls = rev ? 'is-reverse' : 'is-swap';
      note = passLbl;
    }
  } else if (step === 'reveal' || (step === 'ended' && v.roundReveal)) {
    const rr = v.roundReveal || {};
    const rnum = rr.round ?? v.round ?? 1;
    const roundsTotal = v.roundsTotal ?? 3;
    const isFinal = !!rr.finalRound || rnum >= roundsTotal || step === 'ended';
    if (isFinal) {
      const host = v.awaitingNextRound || step === 'ended';
      text = host
        ? `ROUND ${rnum} REVEAL — FINAL ROUND SCORED · WAITING FOR THE HOST TO REVEAL THE MANITTO`
        : `ROUND ${rnum} REVEAL — FINAL ROUND SCORED · MANITTO REVEAL NEXT`;
      cls = 'is-reveal is-final';
      note = 'FINAL ROUND';
    } else if (v.awaitingNextRound) {
      text = `ROUND ${rnum} REVEAL — WAITING FOR THE HOST TO START ROUND ${v.nextRound ?? rnum + 1}`;
      cls = 'is-reveal is-wait';
      note = 'HOST GATE';
    } else {
      text = `ROUND ${rnum} REVEAL — EVERY CARD IS FACE UP`;
      cls = 'is-reveal';
      note = 'SCORES IN';
    }
  } else if (step === 'ended') {
    text = 'FINAL REVEAL — THE TABLE IS FLIPPING';
    cls = 'is-wait';
    note = 'HOLD TIGHT';
  } else {
    text = `ROUND ${v.round ?? 1} — GET READY`;
    cls = 'is-idle';
  }

  if (paused) {
    cls += ' is-paused';
    note = 'PAUSED';
  }
  return { text, cls, note };
}

// ---------------------------------------------------------------------------
// Live feed (latest first, eventTicker from content.js)
// ---------------------------------------------------------------------------

function feedItems(events) {
  const evs = Array.isArray(events) ? events.filter((e) => e && typeof e === 'object') : [];
  const anyId = evs.some((e) => Number.isFinite(Number(e.id)));
  const sorted = anyId
    ? evs.slice().sort((a, b) => (Number(b.id) || 0) - (Number(a.id) || 0))
    : evs.slice().reverse();
  const out = [];
  for (const ev of sorted) {
    let t = null;
    try {
      t = eventTicker(ev);
    } catch {
      t = null;
    }
    if (t && t.text) {
      out.push({ id: Number(ev.id) || 0, tag: t.tag || 'UPDATE', tone: t.tone || 'spot', text: t.text });
    }
    if (out.length >= 24) break;
  }
  return out;
}

function feedListHTML(events) {
  const items = feedItems(events);
  if (!items.length) {
    return '<div class="gbm-feed-empty">The trading floor is quiet… every bid, swap and peek lands here.</div>';
  }
  const topId = items[0].id || items.length;
  const isNew = topId !== feedTopId;
  feedTopId = topId;
  return items
    .map(
      (it, i) => `<div class="gbm-feed-item tone-${esc(it.tone)}${i === 0 && isNew ? ' is-new' : ''}">
        <span class="gbm-feed-tag">${esc(it.tag)}</span>
        <span class="gbm-feed-text">${esc(it.text)}</span>
      </div>`,
    )
    .join('');
}

// ---------------------------------------------------------------------------
// Rail — Secret Manitto teaser, round tracker, live feed
// ---------------------------------------------------------------------------

function railHTML(v, scene) {
  const rev = v.pass === 'ccw';
  const ti = intOrNull(v.turnIndex);
  const players = Array.isArray(v.players) ? v.players : [];
  const tt = Math.max(1, Number(v.turnTotal) || players.length || 1);
  const done = !!v.awaitingNextRound || !!v.awaitingRound;
  const roundsTotal = v.roundsTotal ?? 3;

  let p1 = { cls: 'is-next', st: 'NEXT' };
  let p2 = { cls: 'is-next', st: 'NEXT' };
  if (scene === 'swap') {
    if (rev) {
      if (done) {
        p1 = { cls: 'is-done', st: 'DONE' };
        p2 = { cls: 'is-done', st: 'DONE' };
      } else {
        p1 = { cls: 'is-done', st: 'DONE' };
        p2 = { cls: 'is-active', st: 'ON NOW' };
      }
    } else if (done) {
      p1 = { cls: 'is-done', st: 'DONE' };
    } else {
      p1 = { cls: 'is-active', st: 'ON NOW' };
    }
  }
  const turnPct = done ? 100 : ti != null && tt > 0 ? Math.min(100, Math.round(((ti + 1) / tt) * 100)) : 0;
  const turnNow = ti != null ? Math.min(tt, ti + 1) : 0;

  return `<aside class="gbm-rail" aria-label="Round information">
    <section class="gbm-rail-card gbm-manitto">
      <div class="gbm-rail-head"><h3>SECRET MANITTO</h3><span class="gbm-locked">LOCKED</span></div>
      <div class="gbm-manitto-stage" aria-hidden="true">
        <span class="gbm-manitto-chip">?</span><span class="gbm-manitto-op">×</span><span class="gbm-manitto-chip">?</span><span class="gbm-manitto-op">=</span><span class="gbm-manitto-chip is-total">?</span>
      </div>
      <p class="gbm-manitto-copy">Your final score is <b>your total × your Manitto’s total</b>. Partners stay secret until after Round ${esc(roundsTotal)}.</p>
    </section>
    <section class="gbm-rail-card gbm-tracker">
      <div class="gbm-rail-head"><h3>ROUND TRACKER</h3><span class="gbm-rail-meta">ROUND ${esc(v.round ?? 1)} / ${esc(roundsTotal)}</span></div>
      <div class="gbm-passrows">
        <div class="gbm-passrow pass-cw ${p1.cls}">
          <span class="gbm-pass-num" aria-hidden="true">1</span>
          <div class="gbm-pass-info"><b>CLOCKWISE</b><small>in order from first player</small></div>
          <span class="gbm-pass-state">${p1.st}</span>
        </div>
        <div class="gbm-passrow pass-ccw ${p2.cls}">
          <span class="gbm-pass-num" aria-hidden="true">2</span>
          <div class="gbm-pass-info"><b>REVERSE PASS</b><small>last player swaps first</small></div>
          <span class="gbm-pass-state">${p2.st}</span>
        </div>
      </div>
      <div class="gbm-turns">
        <div class="gbm-turns-top"><span>TURN</span><b>${ti != null ? `${esc(ti + 1)} / ${esc(tt)}` : '— / —'}</b></div>
        <div class="gbm-progress" role="progressbar" aria-label="Turn progress" aria-valuemin="0" aria-valuemax="${esc(tt)}" aria-valuenow="${esc(turnNow)}"><div style="width:${turnPct}%"></div></div>
      </div>
      ${scene === 'bid' ? '<p class="gbm-track-note">The opening bid decides who leads Round 1 and swaps first.</p>' : ''}
    </section>
    <section class="gbm-rail-card gbm-feedcard">
      <div class="gbm-rail-head"><h3>LIVE FEED</h3><span class="gbm-live"><i aria-hidden="true"></i>LIVE</span></div>
      <div class="gbm-feed" role="log" aria-live="off" aria-label="Live feed">${feedListHTML(v.events)}</div>
    </section>
  </aside>`;
}

// ---------------------------------------------------------------------------
// Opening bid panel
// ---------------------------------------------------------------------------

function bidCounts(v) {
  const b = v.bid && typeof v.bid === 'object' ? v.bid : {};
  const players = Array.isArray(v.players) ? v.players.filter(Boolean) : [];
  const total = Number.isFinite(Number(b.totalPlayers))
    ? Number(b.totalPlayers)
    : Number.isFinite(Number(v.totalPlayers))
      ? Number(v.totalPlayers)
      : players.length;
  const submitted = Number.isFinite(Number(b.submittedCount))
    ? Number(b.submittedCount)
    : players.filter((p) => p.bidSubmitted).length;
  return { submitted, total, resolved: !!b.resolved, winnerName: b.winnerName || '', amount: intOrNull(b.amount) };
}

function bidPanelHTML(v) {
  const players = Array.isArray(v.players) ? v.players.filter(Boolean) : [];
  const b = bidCounts(v);
  const pct = b.total > 0 ? Math.min(100, Math.round((b.submitted / b.total) * 100)) : 0;
  const chips = players
    .map(
      (p) =>
        `<span class="gbm-bidchip ${p.bidSubmitted ? 'in' : 'out'}">${esc(p.name || 'Player')}${p.bidSubmitted ? ' <i aria-hidden="true">✓</i>' : ''}</span>`,
    )
    .join('');
  return `<div class="gbm-bid-panel ${b.resolved ? 'is-resolved' : ''}">
    <div class="gbm-panel-kicker">OPENING BID · ROUND 1</div>
    <h2 class="gbm-panel-title">SECRET <em>BIDS</em></h2>
    <p class="gbm-panel-sub">Everyone bids points in secret on their phone — the highest bid leads Round 1.</p>
    <div class="gbm-big-count"><b>${esc(b.submitted)}</b><span>/ ${esc(b.total)} LOCKED</span></div>
    <div class="gbm-progress gbm-bid-progress" role="progressbar" aria-label="Bids locked" aria-valuemin="0" aria-valuemax="${esc(b.total)}" aria-valuenow="${esc(b.submitted)}"><div style="width:${pct}%"></div></div>
    <div class="gbm-bid-chips" aria-label="Player bid status">${chips || '<span class="gbm-bidchip out">Waiting for players…</span>'}</div>
    <p class="gbm-rule-hint"><b>Highest bid leads Round 1</b> · winner pays their bid · ties go to the lower draw number</p>
    ${
      b.resolved
        ? `<div class="gbm-bid-winner" role="status">
            <span class="gbm-bid-winner-kicker">OPENING BID WON</span>
            <b>${esc(b.winnerName || '—')}</b>
            <span class="gbm-bid-winner-amt">${b.amount != null ? `−${esc(Math.abs(b.amount))} PT · ` : ''}LEADS ROUND 1</span>
          </div>`
        : ''
    }
  </div>`;
}

// ---------------------------------------------------------------------------
// Swap table board — every card face down, seats around the table
// ---------------------------------------------------------------------------

function seatLayout(n) {
  const c = Math.max(1, Number(n) || 1);
  let cols;
  if (c <= 4) cols = c;
  else if (c <= 8) cols = 4;
  else if (c <= 10) cols = 5;
  else if (c <= 12) cols = 4;
  else if (c <= 16) cols = Math.ceil(c / 4);
  else cols = Math.min(6, Math.ceil(Math.sqrt(c * 1.6)));
  const rows = Math.ceil(c / cols);
  return { cols, rows };
}

function seatPlayers(v) {
  const players = Array.isArray(v.players) ? v.players.filter(Boolean) : [];
  const order = Array.isArray(v.turnOrder) ? v.turnOrder.filter(Boolean) : [];
  if (!order.length) return players;
  const pos = new Map();
  order.forEach((o, i) => {
    if (o && o.id != null) pos.set(o.id, i);
  });
  return players
    .map((p, i) => ({ p, i, k: pos.has(p.id) ? pos.get(p.id) : 1000 + i }))
    .sort((a, b) => a.k - b.k)
    .map((x) => x.p);
}

function seatsHTML(v) {
  const players = seatPlayers(v);
  const layout = seatLayout(players.length);
  const curId = v.currentPlayerId;
  const done = !!v.awaitingNextRound || !!v.awaitingRound;
  const rowsCls = `rows-${Math.min(5, Math.max(1, layout.rows))}`;
  const big = layout.rows <= 2;
  const cardSize = big ? 'sm' : 'xs';
  const cells = players
    .map((p) => {
      const cur = !done && (p.isCurrent === true || (curId != null && p.id === curId));
      return `<div class="gbm-seat ${cur ? 'is-current' : ''}"${cur ? ' aria-current="true"' : ''}>
        <span class="gbm-seat-arrow" aria-hidden="true">▶</span>
        ${cardBackHTML(cardSize)}
        <div class="gbm-seat-info">
          <b class="gbm-seat-name">${esc(p.name || 'Player')}</b>
          <span class="gbm-seat-sub">${p.draw != null ? `DRAW #${esc(p.draw)}` : 'PLAYER'}${cur ? ' · <em>MUST SWAP</em>' : ''}</span>
        </div>
      </div>`;
    })
    .join('');
  return `<div class="gbm-seats ${rowsCls} ${big ? 'is-big' : ''}" data-cols="${layout.cols}" data-rows="${layout.rows}" style="--seat-cols:${layout.cols}" aria-label="Players around the table">${
    cells || '<div class="gbm-seat"><div class="gbm-seat-info"><b class="gbm-seat-name">Waiting for players…</b></div></div>'
  }</div>`;
}

function swapMainHTML(v) {
  const known = v.pass === 'cw' || v.pass === 'ccw';
  const rev = v.pass === 'ccw';
  const passCls = rev ? 'ccw' : 'cw';
  const passLbl = known ? (rev ? 'REVERSE PASS' : 'CLOCKWISE') : 'SWAP PASS';
  const passGlyph = rev ? '↺' : '↻';
  const passDir = rev
    ? 'Reverse pass — last player swaps first, first player swaps last.'
    : 'Clockwise — in order from the first player.';
  const cur = v.currentPlayerName || '';
  const ti = intOrNull(v.turnIndex);
  const players = Array.isArray(v.players) ? v.players : [];
  const tt = Math.max(1, Number(v.turnTotal) || players.length || 1);
  const done = !!v.awaitingNextRound || !!v.awaitingRound;
  const showTurn = !!cur && !done;
  const peek = intOrNull(v.peekCost);
  const peekTxt = peek == null ? '' : peek === 0 ? 'PEEK · FREE' : `PEEK · −${Math.abs(peek)} PT`;
  const roundNo = Number(v.round) || 1;
  const nextNo = v.nextRound ?? roundNo + 1;

  const heroHTML = showTurn
    ? `<div class="gbm-hero pass-${passCls}">
        <div class="gbm-hero-kicker">
          <span class="gbm-hero-pill pass-${passCls}"><i aria-hidden="true">${passGlyph}</i> ${esc(passLbl)}</span>
          <span class="gbm-hero-turns">TURN ${esc((ti ?? 0) + 1)} OF ${esc(tt)}</span>
          <span class="gbm-hero-turns">ROUND ${esc(v.round ?? 1)}</span>
        </div>
        <h2 class="gbm-hero-title"><span class="gbm-hero-name">${esc(cur)}</span> <em>MUST SWAP</em></h2>
        <p class="gbm-hero-sub">${esc(passDir)} Swap with a player, a Buyers’ slot card, or the trash — bombs only swap with players.</p>
      </div>`
    : `<div class="gbm-hero pass-${passCls} is-waiting">
        <div class="gbm-hero-kicker">
          <span class="gbm-hero-pill pass-${passCls}"><i aria-hidden="true">${passGlyph}</i> ${esc(passLbl)}</span>
          <span class="gbm-hero-turns">ROUND ${esc(v.round ?? 1)}</span>
        </div>
        <h2 class="gbm-hero-title"><span class="gbm-hero-name">${done ? 'PASS COMPLETE' : 'GET READY'}</span></h2>
        <p class="gbm-hero-sub">${done ? `Waiting for the host to start Round ${esc(nextNo)}.` : 'The next player steps up to swap in a moment.'}</p>
      </div>`;

  return `<div class="gbm-swap-main">
    ${heroHTML}
    <div class="gbm-table pass-${passCls}" role="group" aria-label="Swap table — face-down cards">
      <div class="gbm-table-head">
        <span class="gbm-table-label">THE TABLE <i>· all cards face down</i></span>
        <span class="gbm-table-tags">
          <span class="gbm-table-dir pass-${passCls}"><i aria-hidden="true">${passGlyph}</i> ${esc(passLbl)}</span>
          ${peek != null ? `<span class="gbm-peek-chip" title="Points to peek at a hidden card"><i class="gbm-peek-ico" aria-hidden="true">${EYE_ICON}</i> ${esc(peekTxt)}</span>` : ''}
        </span>
      </div>
      <div class="gbm-table-body">
        <div class="gbm-buyers">
          <div class="gbm-buyers-title">BUYERS’ SLOT <span>3 hidden cards · slots 1–3</span></div>
          <div class="gbm-buyers-row">
            ${[0, 1, 2]
              .map(
                (i) =>
                  `<div class="gbm-slot" role="group" aria-label="Buyers' slot ${i + 1} — face-down card"><span class="gbm-slot-num" aria-hidden="true">${i + 1}</span>${cardBackHTML('md')}</div>`,
              )
              .join('')}
          </div>
        </div>
        <div class="gbm-trash">
          <div class="gbm-buyers-title">TRASH <span>1 hidden card</span></div>
          <div class="gbm-slot" role="group" aria-label="Trash — face-down card">${cardBackHTML('md')}</div>
        </div>
      </div>
    </div>
    ${seatsHTML(v)}
  </div>`;
}

// ---------------------------------------------------------------------------
// Round reveal board
// ---------------------------------------------------------------------------

function revealGridLayout(n) {
  const c = Math.max(1, Number(n) || 1);
  if (c <= 4) return { cols: 1, rows: c };
  if (c <= 6) return { cols: 2, rows: Math.ceil(c / 2) };
  if (c <= 9) return { cols: 3, rows: Math.ceil(c / 3) };
  if (c <= 16) return { cols: 4, rows: Math.ceil(c / 4) };
  const cols = Math.min(6, Math.ceil(c / 4));
  return { cols, rows: Math.ceil(c / cols) };
}

function nextReasonText(reason) {
  const r = String(reason || '').toLowerCase();
  if (r === 'minus6' || r === '-6' || r === 'bomb6' || r === 'bomb-6') return 'Holds the −6 bomb — leads the next round';
  if (r === 'minus4' || r === '-4' || r === 'bomb4' || r === 'bomb-4') return 'Holds the −4 bomb — leads the next round';
  if (r === 'bid') return 'Won the opening bid — leads Round 1';
  if (r.includes('stay') || r === 'first' || r === 'previous' || r === 'none') return 'Stays first — no bomb in hand';
  if (!r) return 'Leads the next round';
  return String(reason);
}

function scoreBreakdown(s) {
  const parts = [];
  const card = s.card || null;
  const hidden = !card || card.hidden;
  const isBomb = !hidden && (card.kind === 'bomb' || card.type === 'bomb');
  const gp = Number(s.gemPoints) || 0;
  const mc = Number(s.matchedCount) || 0;
  const mt = s.matchedType ? String(s.matchedType).toLowerCase() : '';

  if (!isBomb && !hidden) {
    if (mt && mc > 0) {
      const tm = CARD_META[mt] || null;
      const name = tm ? tm.short || tm.label : mt || cardShort(card);
      const valStr = tm || mt ? ` ${num(card.value)}` : '';
      parts.push({ cls: 'gem', text: `${name}${valStr} × ${mc} = ${num(gp)}` });
    } else if (gp > 0) {
      parts.push({ cls: 'gem', text: `Gem match +${num(gp)}` });
    } else {
      parts.push({ cls: 'miss', text: 'No buyer match · 0' });
    }
  } else if (!isBomb && hidden && gp > 0) {
    parts.push({ cls: 'gem', text: `Gem match +${num(gp)}` });
  }

  const bp = Number(s.bombPoints) || 0;
  if (bp !== 0 || isBomb) {
    const bAmt = Math.abs(bp) || Math.abs(Number(card?.value) || 0);
    parts.push({ cls: 'bomb', text: `Bomb −${bAmt}` });
  }

  const db = Number(s.diamondBonus) || 0;
  if (db !== 0) parts.push({ cls: 'dia', text: `Diamond +${Math.abs(db)}` });

  const bb = Number(s.bombBonus) || 0;
  if (bb !== 0) parts.push({ cls: 'bonus', text: `Passed bomb +${Math.abs(bb)}` });

  const peek = intOrNull(s.peekCost);
  if (peek != null && Math.abs(peek) !== 0) parts.push({ cls: 'cost', text: `Peek −${Math.abs(peek)}` });

  const bidC = intOrNull(s.bidCost);
  if (bidC != null && Math.abs(bidC) !== 0) parts.push({ cls: 'cost', text: `Bid −${Math.abs(bidC)}` });

  return parts;
}

function revealBoardHTML(v, rr) {
  const buyersRaw = Array.isArray(rr.buyersSlot) ? rr.buyersSlot : [];
  const trash = rr.trash || { hidden: true };
  const scores = (Array.isArray(rr.scores) ? rr.scores : []).filter(Boolean);
  const roundNo = rr.round ?? v.round ?? 1;
  const roundsTotal = v.roundsTotal ?? 3;
  const isFinal = !!rr.finalRound || roundNo >= roundsTotal || (!v.result && v.step === 'ended');

  const typeCounts = new Map();
  for (const c of buyersRaw) {
    if (c && !c.hidden && c.type) {
      const key = String(c.type).toLowerCase();
      typeCounts.set(key, (typeCounts.get(key) || 0) + 1);
    }
  }
  const matchedTypes = new Set();
  const matchedCountByType = new Map();
  for (const s of scores) {
    const mc = Number(s.matchedCount) || 0;
    if (s.matchedType && mc > 0) {
      const key = String(s.matchedType).toLowerCase();
      matchedTypes.add(key);
      matchedCountByType.set(key, Math.max(matchedCountByType.get(key) || 0, mc));
    }
  }

  const buyers = [0, 1, 2]
    .map((i) => {
      const c = buyersRaw[i];
      const hidden = !c || c.hidden;
      let matched = false;
      let chip = '';
      if (!hidden && c.type) {
        const key = String(c.type).toLowerCase();
        const count = typeCounts.get(key) || matchedCountByType.get(key) || 1;
        const meta = cardMeta(c);
        const nm = meta.short || meta.label || c.type;
        if (matchedTypes.has(key)) {
          matched = true;
          chip = `<span class="gbm-match-chip">${esc(nm)} ×${esc(count)}</span>`;
        } else if (count > 1) {
          chip = `<span class="gbm-match-chip is-idle">${esc(nm)} ×${esc(count)} · NO MATCH</span>`;
        }
      }
      return `<div class="gbm-rv-buyer ${matched ? 'is-matched' : ''}" role="group" aria-label="Buyers' slot ${i + 1}">
        <span class="gbm-slot-num" aria-hidden="true">${i + 1}</span>
        ${cardHTML(hidden ? { hidden: true } : c, { size: 'lg' })}
        ${chip || '<span class="gbm-match-chip is-empty" aria-hidden="true">&nbsp;</span>'}
      </div>`;
    })
    .join('');

  const layout = revealGridLayout(scores.length);
  const gridCls = `rows-${Math.min(6, Math.max(1, layout.rows))} cols-${Math.min(6, Math.max(1, layout.cols))}`;
  const rows = scores
    .map((s, idx) => {
      const card = s.card && !s.card.hidden ? s.card : null;
      const meta = cardMeta(card || { hidden: true });
      const parts = scoreBreakdown(s)
        .map((p) => `<span class="gbm-brk ${p.cls}">${esc(p.text)}</span>`)
        .join('');
      const rs = Number(s.roundScore) || 0;
      const own = Number(s.ownTotal) || 0;
      return `<div class="gbm-rvw-row tone-${esc(meta.tone)}" style="--i:${idx}">
        ${cardHTML(card || { hidden: true }, { size: 'sm' })}
        <div class="gbm-rvw-main">
          <div class="gbm-rvw-top">
            <b class="gbm-rvw-name">${esc(s.name || 'Player')}</b>
            <span class="gbm-rvw-cardlbl">${esc(card ? cardLabel(card) : 'No card')}</span>
          </div>
          <div class="gbm-rvw-break">${parts || '<span class="gbm-brk miss">No points this round</span>'}</div>
        </div>
        <div class="gbm-rvw-scores">
          <div class="gbm-rvw-sc"><small>ROUND</small><b class="${rs > 0 ? 'pos' : rs < 0 ? 'neg' : ''}">${esc(prettyDelta(rs))}</b></div>
          <div class="gbm-rvw-sc is-own"><small>OWN TOTAL</small><b class="${own < 0 ? 'neg' : ''}">${esc(num(own))}</b></div>
        </div>
      </div>`;
    })
    .join('');

  let nextPanel;
  if (isFinal) {
    nextPanel = `<div class="gbm-rv-next is-final">
      <span class="gbm-rv-next-kicker">FINAL ROUND SCORED</span>
      <b class="gbm-rv-next-name">MANITTO REVEAL NEXT</b>
      <span class="gbm-rv-next-why">Every secret partner is about to be unmasked — own total × Manitto’s total.</span>
      <span class="gbm-waitpill">${esc(v.awaitingNextRound ? 'WAITING FOR THE HOST TO REVEAL THE MANITTO' : 'THE MANITTO REVEAL IS COMING UP')}</span>
    </div>`;
  } else {
    const nextNo = v.nextRound ?? roundNo + 1;
    const leader = rr.nextFirstPlayerName || '—';
    const why = nextReasonText(rr.nextFirstReason);
    nextPanel = `<div class="gbm-rv-next">
      <span class="gbm-rv-next-kicker">NEXT ROUND LEADER</span>
      <b class="gbm-rv-next-name">${esc(leader)}</b>
      <span class="gbm-rv-next-why">${esc(why)}</span>
      <span class="gbm-waitpill">${v.awaitingNextRound ? `WAITING FOR THE HOST TO START ROUND ${esc(nextNo)}` : `ROUND ${esc(nextNo)} STARTS WHEN THE HOST SAYS GO`}</span>
    </div>`;
  }

  return `<div class="gbm-reveal-board">
    <div class="gbm-reveal-top">
      <div class="gbm-rv-slotpanel">
        <div class="gbm-rv-buyers">
          <span class="gbm-rv-group-lbl">BUYERS’ SLOT <i>· 3 cards decide what scores</i></span>
          <div class="gbm-rv-buyers-row" role="group" aria-label="Buyers' slot cards revealed">${buyers}</div>
        </div>
        <div class="gbm-rv-trash">
          <span class="gbm-rv-group-lbl">TRASH</span>
          <div class="gbm-rv-trashwrap">${cardHTML(trash, { size: 'md' })}</div>
        </div>
      </div>
      ${nextPanel}
    </div>
    <div class="gbm-reveal-grid ${gridCls}" data-cols="${layout.cols}" data-rows="${layout.rows}" style="--rvw-cols:${layout.cols}">${
      rows || '<div class="gbm-reveal-empty">Scores will appear here in a moment.</div>'
    }</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Pending / get-ready panel (uses the shared Big Reveal card)
// ---------------------------------------------------------------------------

function pendingPanelHTML(v, isEnded) {
  const step = v.step;
  let o;
  if (isEnded || step === 'ended') {
    o = {
      tone: 'spot',
      kicker: 'GEM BLACK MARKET',
      title: 'FINAL REVEAL',
      sub: 'The whole table is flipping — the Manitto reveal is next.',
      foot: 'Hold tight…',
    };
  } else if (step === 'reveal') {
    o = {
      tone: 'spot',
      kicker: `ROUND ${v.round ?? 1} REVEAL`,
      title: 'FLIPPING THE TABLE',
      sub: 'Every card lands here in a moment.',
      foot: '',
    };
  } else {
    o = {
      tone: 'spot',
      kicker: 'GEM BLACK MARKET',
      title: String(STEP_LABELS[step] || 'GET READY').toUpperCase(),
      sub:
        v.awaitingRound || v.awaitingNextRound
          ? `Waiting for the host to start Round ${v.nextRound ?? v.round ?? 1}.`
          : 'Waiting for the host to start the action.',
      foot: 'Eyes on the big screen.',
    };
  }
  return `<div class="gbm-pending"><div class="rv-wrap gbm-pending-reveal">${bigReveal(o)}</div></div>`;
}

// ---------------------------------------------------------------------------
// Stage assembly
// ---------------------------------------------------------------------------

function stageHTML(v) {
  const room = payload?.room || {};
  const isEnded = sceneName === 'result';
  const players = Array.isArray(v.players) ? v.players.filter(Boolean) : [];
  const totalPlayers = Number(v.totalPlayers ?? room.playerCount ?? players.length) || players.length || 0;
  const steps = stepInfo(v, isEnded);
  const ribbon = nowInfo(v, isEnded);
  const t = v.timer && typeof v.timer === 'object' ? v.timer : {};
  const gate =
    isEnded ||
    !!v.awaitingNextRound ||
    !!v.awaitingRound ||
    v.step === 'reveal' ||
    v.step === 'ended' ||
    sceneName === 'pending' ||
    (v.step !== 'bid' && v.step !== 'swap');
  const timerCls = gate ? (t.paused ? 'paused' : 'waiting') : t.paused ? 'paused' : '';
  const timerLabel = gate
    ? t.paused
      ? 'PAUSED'
      : isEnded
        ? 'GAME OVER'
        : 'WAITING'
    : t.paused
      ? 'PAUSED'
      : 'TIME LEFT';
  const stepMs = v.step === 'bid' ? v.durations?.bid : v.durations?.swap;
  const roundMs = Number(v.roundMs) || Number(stepMs) || 0;
  const round = v.round ?? 1;
  const roundsTotal = v.roundsTotal ?? 3;
  const code = room.code || '—';

  let body = '';
  if (isEnded || sceneName === 'reveal') {
    const rr = v.roundReveal && Array.isArray(v.roundReveal.scores) ? v.roundReveal : null;
    const inner = rr ? revealBoardHTML(v, rr) : pendingPanelHTML(v, isEnded);
    body = `<section class="gbm-center gbm-center-wide" aria-label="Round ${esc(rr?.round ?? round)} reveal">${inner}</section>`;
  } else if (sceneName === 'bid') {
    body = `<div class="gbm-grid"><section class="gbm-center">${bidPanelHTML(v)}</section>${railHTML(v, 'bid')}</div>`;
  } else if (sceneName === 'swap') {
    body = `<div class="gbm-grid"><section class="gbm-center">${swapMainHTML(v)}</section>${railHTML(v, 'swap')}</div>`;
  } else {
    body = `<section class="gbm-center gbm-center-wide">${pendingPanelHTML(v, false)}</section>`;
  }

  return `
    <div class="gbm-screen gbm-dash gbm-dash-${esc(sceneName)} ${t.paused ? 'is-paused' : ''} ${gate ? 'is-gated' : ''}" data-scene="${esc(sceneName)}">
      <h1 class="sr-only">Gem Black Market — round ${esc(round)} of ${esc(roundsTotal)} — ${esc(steps.label)}</h1>
      <header class="gbm-top">
        <div class="gbm-brand">
          <span class="gbm-mark" aria-hidden="true">${GEM_MARK}</span>
          <div class="gbm-brand-txt">
            <div class="gbm-title">GEM BLACK MARKET</div>
            <div class="gbm-sub">ROOM ${esc(code)} · ${esc(totalPlayers)} PLAYERS</div>
          </div>
        </div>
        <div class="gbm-roundbox">
          <div class="gbm-round"><span class="lbl">ROUND</span><span class="num">${esc(round)}<small>/${esc(roundsTotal)}</small></span></div>
          <span class="gbm-stepchip step-${esc(steps.key)}">${esc(steps.label)}</span>
        </div>
        <div class="gbm-timer ${timerCls}" role="timer" aria-label="Step clock">
          <div class="time" ${timerAttrs(t, roundMs, skew)}>--:--</div>
          <div class="lbl">${esc(timerLabel)}</div>
        </div>
      </header>
      <div class="gbm-now ${ribbon.cls}">
        <span class="gbm-now-kicker">NOW ON STAGE</span>
        <b class="gbm-now-text">${esc(ribbon.text)}</b>
        ${ribbon.note ? `<span class="gbm-now-note">${esc(ribbon.note)}</span>` : ''}
      </div>
      <div class="gbm-body">${body}</div>
      <footer class="gbm-foot">
        <span>Swap twice · match the buyers · your total × your Manitto’s total.</span>
        <span class="gbm-keys"><kbd>R</kbd> how to play · <kbd>M</kbd> mute · <kbd>F</kbd> fullscreen</span>
      </footer>
    </div>`;
}

// ---------------------------------------------------------------------------
// Final result / Manitto reveal
// ---------------------------------------------------------------------------

function resultKeyOf(res) {
  try {
    const ppl = (Array.isArray(res.players) ? res.players : [])
      .map((p) => [p && p.id, p && p.rank, p && p.ownScore, p && p.partnerScore, p && p.total, p && p.points].join(','))
      .join('|');
    return `${res.winnerId}:${res.round}:${ppl}`;
  } catch {
    return 'result';
  }
}

function showResult(withSound) {
  if (!revealEl || !payload) return;
  const res = payload.view?.result;
  if (!res) return;
  resultShown = true;
  resultKey = resultKeyOf(res);
  closeRules();
  revealEl.className = 'tv-reveal gbm-tv-reveal show result';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = resultHTML(res);
  if (withSound) sfx('playCelebrate');
}

function hideResult() {
  resultShown = false;
  resultKey = '';
  if (!revealEl) return;
  revealEl.className = 'tv-reveal gbm-tv-reveal';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = '';
}

function resultHTML(res) {
  const players = (Array.isArray(res.players) ? res.players.filter(Boolean) : [])
    .slice()
    .sort((a, b) => (Number(a.rank) || 999) - (Number(b.rank) || 999));
  const roundsTotal = Math.max(1, Number(res.roundsTotal) || 3);
  const roundPlayed = Math.max(1, Number(res.round) || roundsTotal);
  const winner = players.find((p) => p.id === res.winnerId) || players[0] || null;
  const winnerName = String(res.winnerName || winner?.name || 'Winner');
  const ptsMap = res.points && typeof res.points === 'object' ? res.points : {};
  const pointsOf = (p) => {
    const raw = p && p.points != null ? p.points : p ? ptsMap[p.id] : null;
    const n = Number(raw);
    return Number.isFinite(n) ? n : 0;
  };

  if (!players.length) {
    return `<div class="gbm-result-wrap"><div class="gbm-result"><div class="gbm-res-hero">
      <div class="gbm-res-kicker">GEM BLACK MARKET · GAME OVER</div>
      <h1 class="gbm-res-title">${esc(winnerName.toUpperCase())} <em>WINS GEM BLACK MARKET</em></h1>
    </div></div></div>`;
  }

  const manitto = Array.isArray(res.manitto) && res.manitto.length
    ? res.manitto.filter(Boolean)
    : players.map((p) => ({ fromId: p.id, fromName: p.name, toId: p.partnerId, toName: p.partnerName }));

  const roundSet = new Set();
  for (let r = 1; r <= roundsTotal; r++) roundSet.add(r);
  for (const p of players) {
    for (const rs of Array.isArray(p.roundScores) ? p.roundScores : []) {
      if (rs && Number.isFinite(Number(rs.round))) roundSet.add(Number(rs.round));
    }
  }
  const rounds = [...roundSet].sort((a, b) => a - b);

  const heroHtml = winner
    ? `<div class="gbm-res-hero">
        <div class="gbm-res-kicker">GEM BLACK MARKET · GAME OVER · ${esc(roundPlayed)} ROUND${roundPlayed === 1 ? '' : 'S'} · MANITTO REVEAL</div>
        <h1 class="gbm-res-title">${esc(winnerName.toUpperCase())} <em>WINS GEM BLACK MARKET</em></h1>
        <p class="gbm-res-sub">${esc(res.subline || res.headline || 'Every final score is your own total multiplied by your secret Manitto’s total.')}</p>
        <div class="gbm-res-multstrip" aria-label="Winning multiplication: ${esc(num(winner.ownScore))} times ${esc(num(winner.partnerScore))} equals ${esc(num(winner.total))}">
          <div class="gbm-res-mblock"><small>${esc(winner.name)}’S TOTAL</small><b>${esc(num(winner.ownScore))}</b></div>
          <span class="gbm-res-mop" aria-hidden="true">×</span>
          <div class="gbm-res-mblock"><small>MANITTO ${esc(winner.partnerName || '—')}’S TOTAL</small><b>${esc(num(winner.partnerScore))}</b></div>
          <span class="gbm-res-mop" aria-hidden="true">=</span>
          <div class="gbm-res-mblock is-total"><small>FINAL SCORE</small><b>${esc(num(winner.total))}</b></div>
          <span class="gbm-res-mpay ${pointsOf(winner) > 0 ? 'pos' : pointsOf(winner) < 0 ? 'neg' : ''}"><b>${esc(prettyDelta(pointsOf(winner)))}</b><small>GAME PTS</small></span>
        </div>
      </div>`
    : '';

  const cols = players.length <= 2 ? 1 : 2;
  const rows = players
    .map((p, i) => {
      const pts = pointsOf(p);
      const pc = pts > 0 ? 'pos' : pts < 0 ? 'neg' : '';
      const champ = !!winner && p.id === winner.id;
      return `<div class="gbm-res-row ${champ ? 'is-champ' : ''}" role="listitem" style="--i:${i}">
        <span class="gbm-res-rank">${esc(p.rank ?? i + 1)}</span>
        <span class="gbm-res-who">
          <b class="gbm-res-name">${esc(p.name || 'Player')}</b>
          <span class="gbm-res-mult"><i>${esc(num(p.ownScore))}</i> × Manitto <em>${esc(p.partnerName || '—')}</em>’s <i>${esc(num(p.partnerScore))}</i> = <strong>${esc(num(p.total))}</strong></span>
        </span>
        <span class="gbm-res-pts ${pc}"><b>${esc(prettyDelta(pts))}</b><small>GAME PTS</small></span>
      </div>`;
    })
    .join('');

  const chains = manitto
    .map(
      (m, i) =>
        `<span class="gbm-chain-item" role="listitem" style="--i:${i}"><b>${esc(m.fromName || '—')}</b><i aria-hidden="true">→</i><span>${esc(m.toName || '—')}</span></span>`,
    )
    .join('');

  const rtHead = `<div class="gbm-rt-row gbm-rt-head"><span class="gbm-rt-name">ROUND SCORES</span>${rounds
    .map((r) => `<span class="gbm-rt-val">R${esc(r)}</span>`)
    .join('')}<span class="gbm-rt-val gbm-rt-tot">OWN</span></div>`;
  const rtRows = players
    .map((p) => {
      const byRound = new Map();
      for (const rs of Array.isArray(p.roundScores) ? p.roundScores : []) {
        if (rs && rs.round != null) byRound.set(Number(rs.round), Number(rs.score) || 0);
      }
      const champ = !!winner && p.id === winner.id;
      const own = Number(p.ownScore) || 0;
      return `<div class="gbm-rt-row ${champ ? 'is-champ' : ''}">
        <span class="gbm-rt-name">${esc(p.name || 'Player')}</span>
        ${rounds
          .map((r) => {
            const sc = byRound.has(r) ? byRound.get(r) : 0;
            return `<span class="gbm-rt-val ${sc < 0 ? 'neg' : sc > 0 ? 'pos' : ''}">${esc(num(sc))}</span>`;
          })
          .join('')}
        <span class="gbm-rt-val gbm-rt-tot ${own < 0 ? 'neg' : ''}">${esc(num(own))}</span>
      </div>`;
    })
    .join('');

  return `<div class="gbm-result-wrap">
    ${confetti(44)}
    <div class="gbm-result" style="--rt-cols:${rounds.length};--res-cols:${cols}">
      ${heroHtml}
      <div class="gbm-res-grid">
        <section class="gbm-res-list" role="list" aria-label="Manitto reveal — every player’s final multiplication">${rows}</section>
        <aside class="gbm-res-side">
          <section class="gbm-res-card">
            <div class="gbm-res-card-head"><span>MANITTO CHAINS</span><em>A → B · A’S SCORE × B’S SCORE</em></div>
            <div class="gbm-res-chains" role="list">${chains || '<span class="gbm-chain-item"><span>No chains</span></span>'}</div>
          </section>
          <section class="gbm-res-card gbm-res-rounds">
            <div class="gbm-rt-grid">${rtHead}${rtRows}</div>
          </section>
        </aside>
      </div>
      <footer class="gbm-res-foot">
        <div class="gbm-res-payout" aria-label="Game points payout"><span>PAYOUT</span><b>1st +4</b><b>2nd +2</b><b>3rd +1</b><b>2nd-last −1</b><b>last −2</b></div>
        <div class="gbm-res-host">Host: return everyone to the waiting room — there are more games on the shelf.</div>
      </footer>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Rules overlay — briefing carousel + full rule sheet
// ---------------------------------------------------------------------------

function slidesList() {
  try {
    const s = tvSlides();
    return Array.isArray(s) ? s : [];
  } catch {
    return [];
  }
}

function openRules() {
  if (!rulesEl) return;
  rulesOpen = true;
  rulesMode = 'slides';
  rulesIndex = 0;
  rulesEl.classList.add('show');
  renderRulesOverlay();
}

function closeRules() {
  if (!rulesOpen) return;
  rulesOpen = false;
  rulesMode = 'slides';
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
  if (!rulesEl) return;
  const slides = slidesList();

  if (rulesMode === 'sheet') {
    const peekRaw = payload?.view?.peekCost;
    const peekCost = intOrNull(peekRaw);
    let doc = '';
    try {
      doc = renderRulesHTML({ peekCost: peekCost != null ? Math.abs(peekCost) : 1 });
    } catch {
      doc = '';
    }
    rulesEl.innerHTML = `<div class="rvt gbm-rvt">
      <div class="rvt-top">
        <div>
          <div class="slide-kicker">GEM BLACK MARKET · FULL RULE SHEET</div>
          <h2 class="slide-title">EVERY RULE, IN FULL</h2>
        </div>
        <div class="rvt-nav"><span>RULE SHEET</span><span class="rvt-keys">S slides · Esc close · scroll for more</span></div>
      </div>
      <div class="rvt-body slide-body"><div class="gbm-rules-sheet">${doc}</div></div>
      <div class="gbm-rvt-foot">
        <div class="gbm-rvt-foot-left"><button type="button" class="gbm-rvt-btn" data-gbm-rules-act="slides">← Back to slides</button></div>
        <div class="slide-dots" aria-hidden="true">${slides.map(() => '<span></span>').join('')}</div>
        <div class="gbm-rvt-foot-right"><button type="button" class="gbm-rvt-btn is-primary" data-gbm-rules-act="slides">Done</button></div>
      </div>
    </div>`;
    return;
  }

  const len = slides.length;
  if (!len) {
    rulesEl.innerHTML = `<div class="rvt gbm-rvt"><div class="rvt-top"><div><div class="slide-kicker">GEM BLACK MARKET</div><h2 class="slide-title">HOW TO PLAY</h2></div></div><div class="rvt-body slide-body"><div class="slide-inner"><p>Press Esc to close.</p></div></div></div>`;
    return;
  }
  rulesIndex = ((rulesIndex % len) + len) % len;
  const s = slides[rulesIndex] || {};
  rulesEl.innerHTML = `<div class="rvt gbm-rvt">
    <div class="rvt-top">
      <div>
        <div class="slide-kicker">${esc(s.kicker || 'GEM BLACK MARKET')}</div>
        <h2 class="slide-title">${esc(s.title || 'How to play')}</h2>
      </div>
      <div class="rvt-nav"><span>${rulesIndex + 1} / ${len}</span><span class="rvt-keys">← → change slide · S full rule sheet · Esc close</span></div>
    </div>
    <div class="rvt-body slide-body"><div class="slide-inner">${s.html || ''}</div></div>
    <div class="gbm-rvt-foot">
      <div class="gbm-rvt-foot-left"><button type="button" class="gbm-rvt-btn" data-gbm-rules-act="prev" aria-label="Previous slide">← Prev</button></div>
      <div class="slide-dots" aria-hidden="true">${slides.map((_, i) => `<span class="${i === rulesIndex ? 'on' : ''}"></span>`).join('')}</div>
      <div class="gbm-rvt-foot-right">
        <button type="button" class="gbm-rvt-btn" data-gbm-rules-act="sheet">Full rule sheet</button>
        <button type="button" class="gbm-rvt-btn is-primary" data-gbm-rules-act="next" aria-label="Next slide">Next →</button>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Keyboard & corner controls
// ---------------------------------------------------------------------------

function onKey(e) {
  if (!e || !e.key) return;
  const tgt = e.target;
  if (tgt && /INPUT|TEXTAREA|SELECT/.test(tgt.tagName || '')) return;
  const k = e.key;
  if (k === 'm' || k === 'M') {
    toggleMute();
    return;
  }
  if (k === 'f' || k === 'F') {
    toggleFullscreen();
    return;
  }
  if (k === 'r' || k === 'R' || k === '?') {
    toggleRules();
    return;
  }
  if (rulesOpen) {
    if (k === 's' || k === 'S') {
      rulesMode = rulesMode === 'sheet' ? 'slides' : 'sheet';
      renderRulesOverlay();
      return;
    }
    if (rulesMode !== 'sheet') {
      if (k === 'ArrowRight' || k === ' ' || k === 'PageDown') {
        e.preventDefault();
        rulesIndex++;
        renderRulesOverlay();
        return;
      }
      if (k === 'ArrowLeft' || k === 'PageUp') {
        e.preventDefault();
        rulesIndex--;
        renderRulesOverlay();
        return;
      }
    }
    if (k === 'Escape') {
      closeRules();
      return;
    }
  }
}

function toggleMute() {
  if (!sound || typeof sound.toggleMute !== 'function') return;
  let muted = false;
  try {
    const res = sound.toggleMute();
    muted = typeof res === 'boolean' ? res : !!sound.muted;
  } catch {
    muted = !!sound.muted;
  }
  const btn = cornerEl?.querySelector('[data-gbm-btn="sound"]');
  if (btn) {
    btn.textContent = muted ? '🔇' : '🔊';
    btn.setAttribute('aria-pressed', muted ? 'true' : 'false');
  }
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}

// ---------------------------------------------------------------------------
// Ticker — countdowns, final-10s ticks, time-up cue
// ---------------------------------------------------------------------------

function tick() {
  if (!root) return;
  if (stageEl) tickCountdowns(stageEl, skew);
  if (revealEl) tickCountdowns(revealEl, skew);

  // Bid + swap timers are short (20–30s), so tickCountdowns' 60s "urgent"
  // window would paint the clock red for the whole step. We add our own
  // `.is-low` class for the final 10 seconds instead.
  const timerEl = stageEl ? stageEl.querySelector('.gbm-timer') : null;
  const clearLow = () => {
    if (timerEl) timerEl.classList.remove('is-low');
  };

  const v = payload?.view;
  if (!v || sceneName === 'deal' || sceneName === 'result' || sceneName === 'pending' || v.phase !== 'playing') {
    lastTickSec = null;
    clearLow();
    return;
  }
  if (v.step === 'reveal' || v.step === 'ended' || v.awaitingNextRound || v.awaitingRound) {
    lastTickSec = null;
    clearLow();
    return;
  }
  const t = v.timer;
  if (!t || t.paused || !t.endsAt) {
    lastTickSec = null;
    clearLow();
    return;
  }
  const rem = t.endsAt - (Date.now() + skew);
  const sec = Math.ceil(rem / 1000);
  const low = sec <= 10 && sec > 0;
  if (timerEl) timerEl.classList.toggle('is-low', low);
  if (low) {
    if (sec !== lastTickSec) {
      lastTickSec = sec;
      sfx('playTick');
    }
  } else if (sec <= 0) {
    lastTickSec = null;
    const key = `${v.round}:${v.step}:${v.pass || ''}:${v.turnIndex ?? ''}:${t.endsAt}`;
    if (lastTimeUpKey !== key) {
      lastTimeUpKey = key;
      sfx('playTimeUp');
    }
  } else {
    lastTickSec = null;
  }
}

// Used by the platform TV waiting room / briefing (before a game starts).
export function waitingSlides() {
  return tvSlides();
}

export function briefingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides, briefingSlides };
