// Rules Race — TV screen UI ("Midnight Studio").
// Public info only: the draw, a serpentine tile board with tokens, the
// persistent public GROUP RULE card, dice panel, finish rail, a public ticker
// and the final ranking (where personal rules are revealed).
import {
  tvSlides, dieFaceHTML, faceLabel, categoryMeta, eventTicker, RACER_ICON, ICONS,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { bigReveal, confetti } from '/js/shared/reveal.js';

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
let phase = null; // 'dealing' | 'playing' | 'ended'
let skeletonKey = '';
let tokenLayer = null;
let tokenEls = new Map();
let tileEls = new Map();
let firstLayout = true;
let layoutRaf = null;

let eventsInit = false;
let lastEventId = 0;
let revealQueue = [];
let queueRunning = false;
let revealOpen = false;
let revealWaitResolve = null;
let revealWaitTimer = null;

let rulesOpen = false;
let rulesIndex = 0;
let tickTimer = null;
let keyHandler = null;
let unlockHandler = null;
let resizeHandler = null;

let prevPositions = new Map();
let rollPulse = null;
let rollPulseTimer = null;
let lastSoundRoll = '';
let resultShownFor = '';

const TOKEN_COLORS = ['spot', 'sky', 'mint', 'lime', 'flame'];

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c.sound;
  resetAll();
  root.innerHTML = `
    <div class="rr-tv-stage" id="rr-tv-stage"></div>
    <div class="tv-reveal rr-tv-reveal" id="rr-tv-reveal" aria-live="polite"></div>
    <div class="tv-rules-overlay rr-tv-rules" id="rr-tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-rr-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-rr-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-rr-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
      <button type="button" data-fg-reconnect title="Reconnect and load the latest state" aria-label="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span></button>
    </div>
    <div class="tv-sound-hint" id="rr-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#rr-tv-stage');
  revealEl = root.querySelector('#rr-tv-reveal');
  rulesEl = root.querySelector('#rr-tv-rules');
  hintEl = root.querySelector('#rr-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);
  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);
  resizeHandler = () => {
    if (payload) positionTokens();
  };
  window.addEventListener('resize', resizeHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rr-btn]');
    if (!btn) return;
    const action = btn.dataset.rrBtn;
    if (sound?.ctx) sound.playClick?.();
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
  });

  revealEl.addEventListener('click', () => {
    if (revealWaitResolve) revealWaitResolve();
  });

  unlockHandler = () => {
    sound?.unlock?.();
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound?.ctx) {
    sound.unlock?.();
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetAll() {
  payload = null;
  skew = 0;
  phase = null;
  skeletonKey = '';
  tokenLayer = null;
  tokenEls = new Map();
  tileEls = new Map();
  firstLayout = true;
  eventsInit = false;
  lastEventId = 0;
  revealQueue = [];
  queueRunning = false;
  revealOpen = false;
  if (revealWaitResolve) revealWaitResolve();
  revealWaitResolve = null;
  if (revealWaitTimer) clearTimeout(revealWaitTimer);
  revealWaitTimer = null;
  rulesOpen = false;
  rulesIndex = 0;
  prevPositions = new Map();
  rollPulse = null;
  if (rollPulseTimer) clearTimeout(rollPulseTimer);
  rollPulseTimer = null;
  lastSoundRoll = '';
  resultShownFor = '';
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  keyHandler = null;
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  unlockHandler = null;
  if (resizeHandler) window.removeEventListener('resize', resizeHandler);
  resizeHandler = null;
  if (layoutRaf) cancelAnimationFrame(layoutRaf);
  layoutRaf = null;
  if (rollPulseTimer) clearTimeout(rollPulseTimer);
  rollPulseTimer = null;
  if (revealWaitTimer) clearTimeout(revealWaitTimer);
  revealWaitTimer = null;
  cancelReveal();
  if (sound) sound.scene('none');
  root = null;
  stageEl = null;
  revealEl = null;
  rulesEl = null;
  hintEl = null;
  cornerEl = null;
  tokenLayer = null;
  tokenEls = new Map();
  tileEls = new Map();
  ctx = null;
  sound = null;
  payload = null;
}

// ---------------------------------------------------------------------------
// State updates
// ---------------------------------------------------------------------------

function update(p) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(p?.serverNow) ? p.serverNow - Date.now() : 0;
  const room = p?.room;
  const view = p?.view;
  if (!room || !view) return;

  if (room.phase === 'dealing' || view.phase === 'dealing') {
    if (phase !== 'dealing') {
      clearReveals();
      rulesOpen = false;
    }
    phase = 'dealing';
    skeletonKey = '';
    tokenEls = new Map();
    tileEls = new Map();
    tokenLayer = null;
    renderDeal(room, view);
    return;
  }

  if (view.phase === 'ended' || room.phase === 'ended') {
    const res = view.result;
    const key = `${room.code}:${res?.endedAt || res?.round || 'ended'}`;
    if (phase !== 'ended' || resultShownFor !== key) {
      clearReveals();
      closeRules();
      phase = 'ended';
      if (res) {
        renderResult(res, view);
        if (resultShownFor !== key) {
          resultShownFor = key;
          sound?.playCelebrate?.();
        }
      }
    }
    return;
  }

  // playing (prep / turn / office)
  const events = view.events || [];
  if (phase !== 'playing') {
    const fromDeal = phase === 'dealing';
    closeRules();
    clearReveals();
    phase = 'playing';
    eventsInit = true;
    lastEventId = events.reduce((m, e) => Math.max(m, e.id), 0);
    lastSoundRoll = '';
    resultShownFor = '';
    if (fromDeal) {
      sound?.playRoundStart?.();
    }
  }
  if (!eventsInit) {
    eventsInit = true;
    lastEventId = events.reduce((m, e) => Math.max(m, e.id), 0);
  }
  const fresh = events.filter((e) => e.id > lastEventId);
  if (fresh.length) {
    lastEventId = Math.max(...fresh.map((e) => e.id));
    for (const ev of fresh) handleFreshEvent(ev, view);
  }
  renderGame(view);
  scheduleLayout();
}

function handleFreshEvent(ev, view) {
  const rollKey = ev.type === 'roll' ? `${ev.id}:${ev.playerId}:${ev.face}:${ev.extra ? 1 : 0}` : '';
  if (ev.type === 'roll') {
    if (rollKey !== lastSoundRoll) {
      lastSoundRoll = rollKey;
      rollPulse = { at: Date.now(), key: rollKey };
      if (rollPulseTimer) clearTimeout(rollPulseTimer);
      rollPulseTimer = setTimeout(() => {
        rollPulse = null;
        rollPulseTimer = null;
        if (payload && phase === 'playing') renderGame(payload.view);
      }, 900);
      sound?.playDraw?.();
    }
    return;
  }
  if (ev.type === 'player_imprisoned') {
    sound?.playStinger?.(false);
    return;
  }
  if (ev.type === 'prison_escape') {
    sound?.playCheckpoint?.();
    return;
  }
  if (ev.type === 'office_landed') {
    sound?.playAlert?.();
    return;
  }
  if (ev.type === 'group_rule_changed') {
    sound?.playStageSlam?.();
    enqueueReveal(
      bigReveal({
        tone: 'spot',
        kicker: 'NEW GROUP RULE',
        title: 'THE RULES HAVE CHANGED',
        sub: ev.ruleText,
        foot: `Set by ${ev.byName} · applies to every player from the next roll`,
      }),
      { tone: 'spot', ms: 2100 },
    );
    return;
  }
  if (ev.type === 'player_finished') {
    const remaining = (view?.players || []).filter((p) => !p.finished).length;
    sound?.playCheckpoint?.();
    enqueueReveal(
      bigReveal({
        tone: 'mint',
        kicker: 'FINISH LINE',
        title: `${String(ev.playerName || '').toUpperCase()} FINISHES`,
        tag: `PLACE ${ev.place}`,
        sub: remaining > 0 ? `${remaining} racer${remaining === 1 ? '' : 's'} still on the track.` : 'That is everyone — the race is over!',
      }),
      { tone: 'mint', ms: 1500 },
    );
    return;
  }
  if (ev.type === 'race_started') {
    sound?.playRoundStart?.();
  }
}

// ---------------------------------------------------------------------------
// Reveal queue
// ---------------------------------------------------------------------------

function enqueueReveal(html, { tone = 'spot', ms = 1600 } = {}) {
  revealQueue.push({ html, tone, ms });
  if (!queueRunning) runRevealQueue();
}

async function runRevealQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (revealQueue.length && root && phase === 'playing') {
      const item = revealQueue.shift();
      showReveal(item.html, item.tone);
      await waitReveal(item.ms);
      hideReveal();
    }
    if (!revealQueue.length) hideReveal();
  } finally {
    queueRunning = false;
  }
  if (root && payload) {
    const room = payload.room;
    const view = payload.view;
    if (room?.phase === 'dealing' || view?.phase === 'dealing') renderDeal(room, view);
    else if (view?.phase === 'ended' && view.result) renderResult(view.result, view);
    else if (view) renderGame(view);
  }
}

function showReveal(html, tone) {
  if (!revealEl) return;
  revealOpen = true;
  revealEl.dataset.tone = tone || '';
  revealEl.className = `tv-reveal rr-tv-reveal show${tone ? ` tone-${tone}` : ''}`;
  revealEl.innerHTML = `<div class="rv-wrap">${html}<div class="rv-skip">Tap or press Space to continue</div></div>`;
}

function hideReveal() {
  revealOpen = false;
  if (!revealEl) return;
  revealEl.className = 'tv-reveal rr-tv-reveal';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = '';
}

function waitReveal(ms) {
  return new Promise((resolve) => {
    const done = () => {
      if (revealWaitTimer) clearTimeout(revealWaitTimer);
      revealWaitTimer = null;
      if (revealWaitResolve === done) revealWaitResolve = null;
      resolve();
    };
    revealWaitResolve = done;
    revealWaitTimer = setTimeout(done, ms);
  });
}

function cancelReveal() {
  if (revealWaitResolve) revealWaitResolve();
  revealWaitResolve = null;
  if (revealWaitTimer) clearTimeout(revealWaitTimer);
  revealWaitTimer = null;
}

function clearReveals() {
  revealQueue = [];
  cancelReveal();
  queueRunning = false;
  hideReveal();
}

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

function renderDeal(room, view) {
  if (!stageEl) return;
  stageEl.className = 'rr-tv-stage is-deal';
  const players = room.players || [];
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  const waitingOn = players.filter((p) => !p.drawn).map((p) => p.name);
  // Balanced card rows: 8 → 4×2, 10 → 5×2, 12 → 6×2 (never an orphan card).
  const dealCols = total <= 8 ? 4 : total <= 10 ? 5 : 6;
  stageEl.innerHTML = `
    <div class="rr-deal-tv">
      <header class="rr-deal-head">
        <div class="rr-deal-bug"><span class="rr-stage-chip">STAGE 1 OF 4</span><span class="rr-step-chip">THE DRAW</span></div>
        <h1 class="rr-deal-title">DRAW YOUR <em>RACER</em></h1>
        <p class="rr-deal-sub">Tap the card on your phone. Your racer number is your tiebreak — the personal-rule draft starts once everyone has drawn.</p>
      </header>
      <div class="rr-deal-grid" style="--rr-deal-cols:${dealCols}">
        ${players
          .map(
            (p) => `<div class="rr-dt-card ${p.drawn ? 'drawn' : ''}">
              <div class="rr-dt-back"><span>${p.drawn ? '★' : '?'}</span></div>
              <div class="rr-dt-name">${esc(p.name)}</div>
              <div class="rr-dt-status">${p.drawn ? 'DRAWN' : 'DRAWING…'}</div>
            </div>`,
          )
          .join('')}
      </div>
      <div class="rr-deal-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL DRAWN — WAITING FOR THE HOST TO BEGIN' : `STILL TO DRAW: ${esc(waitingOn.join(' · '))}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Playing screen — board, tokens, dice, rail
// ---------------------------------------------------------------------------

function ensureSkeleton(view) {
  const key = `${view.trackLength}:${view.offices.join(',')}:${(view.players || []).map((p) => `${p.id}:${p.name}`).join(',')}`;
  if (skeletonKey === key && stageEl.querySelector('.rr-tv-grid')) return false;
  skeletonKey = key;
  tokenEls = new Map();
  tileEls = new Map();
  firstLayout = true;
  stageEl.className = 'rr-tv-stage is-game';
  stageEl.innerHTML = `
    <header class="rr-tv-top">
      <div class="rr-tv-brand">
        <span class="rr-brand-mark" aria-hidden="true">${RACER_ICON}</span>
        <div><div class="rr-brand-kicker">FRIENDSHIP GAMES · RULES RACE</div><div class="rr-brand-title">RULES RACE</div></div>
      </div>
      <div class="rr-tv-chips">
        <span class="rr-chip rr-chip-turn" id="rr-turn-chip">TURN 1</span>
        <span class="rr-chip rr-chip-clock" id="rr-clock" ${timerAttrs(view.timer, view.roundMs, skew)}>--:--</span>
        <span class="rr-chip rr-chip-fin" id="rr-fin-chip">0 FINISHED</span>
      </div>
    </header>
    <div class="rr-now-ribbon" id="rr-now-ribbon"><span class="rr-now-kicker">NOW ON STAGE</span><span class="rr-now-text" id="rr-now-text"></span></div>
    <div class="rr-tv-grid">
      <section class="rr-tv-main">
        <div class="rr-board-wrap" id="rr-board-wrap">
          <div class="rr-prison" id="rr-prison">
            <div class="rr-prison-head"><span class="rr-prison-ico" aria-hidden="true">${ICONS.bars}</span><span>PRISON CELL</span></div>
            <div class="rr-prison-sub" id="rr-prison-sub">Empty</div>
          </div>
          <div class="rr-track-wrap">
            <div class="rr-track" id="rr-track"></div>
          </div>
          <div class="rr-token-layer" id="rr-token-layer" aria-hidden="true"></div>
        </div>
        <div class="rr-dice-panel" id="rr-dice-panel"></div>
      </section>
      <aside class="rr-tv-rail">
        <section class="rr-group-card is-empty" id="rr-group-card" aria-live="polite"></section>
        <section class="rr-finish-card" id="rr-finish-card"></section>
        <section class="rr-ticker-card">
          <div class="rr-rail-kicker">LIVE FEED</div>
          <div class="rr-ticker" id="rr-ticker"></div>
        </section>
      </aside>
    </div>`;
  buildTrack(view);
  buildTokens(view);
  return true;
}

function buildTrack(view) {
  const track = stageEl.querySelector('#rr-track');
  if (!track) return;
  const L = view.trackLength;
  const count = L + 1;
  const rows = count >= 22 ? 4 : 3;
  const cols = Math.ceil(count / rows);
  const offices = new Set(view.offices || []);
  track.style.setProperty('--rr-cols', String(cols));
  track.style.setProperty('--rr-rows', String(rows));
  let html = '';
  for (let i = 0; i < count; i++) {
    const row = Math.floor(i / cols);
    const inRow = i % cols;
    const col = row % 2 === 0 ? inRow + 1 : cols - inRow;
    const isStart = i === 0;
    const isFinish = i === L;
    const isOffice = offices.has(i);
    const kind = isStart ? 'start' : isFinish ? 'finish' : isOffice ? 'office' : 'plain';
    const label = isStart ? 'START' : isFinish ? 'FINISH' : isOffice ? 'OFFICE' : '';
    // Icon + label carry the tile kind (never colour alone): offices show a
    // briefcase, the finish shows a flag, plain tiles are just big numbers.
    const num = isFinish
      ? `<span class="rr-tile-ico rr-tile-ico-finish" aria-hidden="true">${ICONS.flag}</span>`
      : `<span class="rr-tile-num">${isStart ? 'GO' : i}</span>`;
    const officeIco = isOffice
      ? `<span class="rr-tile-ico rr-tile-ico-office" aria-hidden="true">${ICONS.briefcase}</span>`
      : '';
    html += `<div class="rr-tile is-${kind}" data-tile="${i}" data-kind="${kind}" style="grid-column:${col};grid-row:${row + 1}">
      ${num}${officeIco}
      <span class="rr-tile-label">${label}</span>
    </div>`;
  }
  track.innerHTML = html;
  tileEls = new Map();
  track.querySelectorAll('.rr-tile').forEach((el) => tileEls.set(Number(el.dataset.tile), el));
  tokenLayer = stageEl.querySelector('#rr-token-layer');
}

function shortName(name) {
  const s = String(name || '').trim();
  return s.length > 8 ? s.slice(0, 7) + '…' : s;
}

function buildTokens(view) {
  if (!tokenLayer) return;
  tokenLayer.innerHTML = '';
  tokenEls = new Map();
  for (const p of view.players || []) {
    const el = document.createElement('div');
    el.className = `rr-token rr-tok-${TOKEN_COLORS[(p.seat - 1) % TOKEN_COLORS.length]}`;
    el.dataset.playerId = p.id;
    el.innerHTML = `
      <span class="rr-token-orbit">
        <span class="rr-token-cameo">${RACER_ICON}</span>
        <span class="rr-token-seat">#${p.seat}</span>
      </span>
      <span class="rr-token-name">${esc(shortName(p.name))}</span>`;
    tokenLayer.appendChild(el);
    tokenEls.set(p.id, el);
  }
}

function tokenTargetKey(p) {
  return p.inPrison ? 'prison' : `tile:${p.pos}`;
}

function positionTokens() {
  if (!tokenLayer || !stageEl || !payload?.view || phase !== 'playing') return;
  const view = payload.view;
  const layerRect = tokenLayer.getBoundingClientRect();
  if (!layerRect.width || !layerRect.height) return;
  const groups = new Map();
  for (const p of view.players || []) {
    if (p.finished) continue;
    const key = tokenTargetKey(p);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const prisonEl = stageEl.querySelector('#rr-prison');
  // Spacing in rem so the 1920 TV (larger rem) never packs tokens on top of
  // each other or their name plates; dense groups hide names and use a tight grid.
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const currentShown = view.step === 'turn' || view.step === 'office';
  for (const [key, list] of groups.entries()) {
    let rect = null;
    if (key === 'prison') {
      if (!prisonEl) continue;
      rect = prisonEl.getBoundingClientRect();
    } else {
      const tile = tileEls.get(Number(key.split(':')[1]));
      if (!tile) continue;
      rect = tile.getBoundingClientRect();
    }
    const centerX = rect.left - layerRect.left + rect.width / 2;
    const centerY = rect.top - layerRect.top + rect.height / 2;
    const dense = list.length >= 5 || (key === 'prison' && list.length >= 3);
    const cols = dense ? Math.ceil(Math.sqrt(list.length * 1.35)) : Math.ceil(Math.sqrt(list.length));
    const rows = Math.ceil(list.length / cols);
    const stepX = (dense ? 1.72 : 3.6) * rem;
    const stepY = (dense ? 1.72 : 3.25) * rem;
    const lift = (dense ? 0.05 : 0.42) * rem;
    list.forEach((p, i) => {
      const el = tokenEls.get(p.id);
      if (!el) return;
      el.classList.toggle('is-dense', dense);
      el.classList.toggle('is-current', !!p.isCurrent && currentShown);
      el.classList.toggle('in-prison', key === 'prison');
      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = centerX + (c - (cols - 1) / 2) * stepX;
      const y = centerY + (r - (rows - 1) / 2) * stepY - lift;
      el.style.setProperty('--tx', `${x.toFixed(1)}px`);
      el.style.setProperty('--ty', `${y.toFixed(1)}px`);
    });
  }
  // Hide finished tokens (they live in the finish rail).
  for (const [id, el] of tokenEls.entries()) {
    const p = (view.players || []).find((x) => x.id === id);
    const gone = !p || p.finished;
    el.classList.toggle('is-finished', !!gone);
  }
  firstLayout = false;
}

function scheduleLayout() {
  if (layoutRaf) cancelAnimationFrame(layoutRaf);
  layoutRaf = requestAnimationFrame(() => {
    layoutRaf = null;
    if (firstLayout) {
      if (tokenLayer) tokenLayer.classList.add('no-anim');
      positionTokens();
      requestAnimationFrame(() => {
        if (tokenLayer) tokenLayer.classList.remove('no-anim');
      });
    } else {
      positionTokens();
    }
  });
}

function renderGame(view) {
  if (!stageEl) return;
  const freshSkeleton = ensureSkeleton(view);
  const isPrep = view.step === 'prep';
  const isOffice = view.step === 'office';
  const cur = (view.players || []).find((p) => p.id === view.currentPlayerId) || null;
  const pending = view.pending || null;

  // Header chips
  const turnChip = stageEl.querySelector('#rr-turn-chip');
  if (turnChip) turnChip.textContent = isPrep ? 'DRAFT' : `TURN ${view.round}`;
  const finChip = stageEl.querySelector('#rr-fin-chip');
  if (finChip) finChip.textContent = `${(view.finishOrder || []).length} FINISHED`;
  const clock = stageEl.querySelector('#rr-clock');
  if (clock) {
    clock.setAttribute('data-deadline', '');
    clock.outerHTML = `<span class="rr-chip rr-chip-clock" id="rr-clock" ${timerAttrs(view.timer, view.roundMs, skew)}>--:--</span>`;
  }

  // NOW ON STAGE ribbon
  const ribbon = stageEl.querySelector('#rr-now-ribbon');
  const nowText = stageEl.querySelector('#rr-now-text');
  if (ribbon && nowText) {
    let text = '';
    if (view.timer?.paused) text = 'CLOCK PAUSED — waiting for the host';
    else if (isPrep) {
      const picked = (view.players || []).filter((p) => p.hasPicked).length;
      text = `${picked}/${(view.players || []).length} players picked a secret personal rule — shorter rule acts first`;
    } else if (isOffice && pending) {
      text = `${pending.playerName} landed on office tile ${pending.tile} — choosing a benefit`;
    } else if (cur) {
      text = cur.inPrison
        ? `${cur.name} is in the prison cell — roll for escape or spend a ticket`
        : `${cur.name} to roll — tile ${cur.pos} / ${view.trackLength}`;
    }
    nowText.textContent = text;
    ribbon.classList.toggle('is-paused', !!view.timer?.paused);
  }

  // Dice panel
  const diceEl = stageEl.querySelector('#rr-dice-panel');
  if (diceEl) {
    const lr = view.lastRoll;
    const rollAt = rollPulse && Date.now() - rollPulse.at < 850;
    diceEl.classList.toggle('is-rolling', !!rollAt);
    let faceHtml = dieFaceHTML(lr?.face || null, rollAt ? 'is-rolling' : '');
    let whoName = 'Drafting rules';
    let meta = 'Pick your secret rule on your phone';
    if (isOffice && pending) {
      whoName = `${pending.playerName} · OFFICE`;
      meta = `Choosing a benefit on tile ${pending.tile}`;
    } else if (cur) {
      whoName = cur.name;
      meta = `Tile ${cur.pos} / ${view.trackLength}${cur.inPrison ? ' · IN PRISON' : ''} · ${cur.tickets} ticket${cur.tickets === 1 ? '' : 's'}`;
    } else if (isPrep) {
      whoName = 'Personal-rule draft';
      meta = '4 cards on every phone → pick 1';
    }
    const lastLine = lr
      ? `${esc(lr.playerName)} rolled ${esc(faceLabel(lr.face))}${lr.extra ? ' · bonus roll' : ''}`
      : 'Waiting for the first roll';
    diceEl.innerHTML = `
      <div class="rr-dice-who">
        <span class="rr-rail-kicker">${isPrep ? 'PREP' : isOffice ? 'OFFICE CHOICE' : 'NOW ROLLING'}</span>
        <b class="rr-dice-name">${esc(whoName)}</b>
        <span class="rr-dice-meta">${esc(meta)}</span>
      </div>
      <div class="rr-dice-face-wrap">${faceHtml}</div>
      <div class="rr-dice-last"><span class="rr-dice-last-k">LAST ROLL</span><span>${lastLine}</span></div>`;
  }

  // Group rule card — always visible, prominent
  const groupCard = stageEl.querySelector('#rr-group-card');
  if (groupCard) {
    const g = view.groupRule;
    groupCard.className = `rr-group-card ${g ? 'has-rule' : 'is-empty'}`;
    if (g) {
      const cm = categoryMeta(g.category);
      groupCard.innerHTML = `
        <div class="rr-group-head"><span class="rr-rail-kicker">GROUP RULE</span><span class="rr-public-pill">PUBLIC · EVERYONE</span></div>
        <p class="rr-group-text">“${esc(g.text)}”</p>
        <div class="rr-group-meta"><span class="rr-cat tone-${cm.tone}">${esc(cm.label)}</span><span>Applies to every roll until an office changes it</span></div>`;
    } else {
      groupCard.innerHTML = `
        <div class="rr-group-head"><span class="rr-rail-kicker">GROUP RULE</span><span class="rr-public-pill is-empty">NONE YET</span></div>
        <p class="rr-group-empty">No group rule yet — land on an office by die roll to set one.</p>`;
    }
  }

  // Finish order rail
  const finishCard = stageEl.querySelector('#rr-finish-card');
  if (finishCard) {
    const fo = view.finishOrder || [];
    finishCard.innerHTML = `
      <div class="rr-rail-kicker">FINISH ORDER</div>
      ${
        fo.length
          ? `<ol class="rr-finish-list">${fo
              .map((f) => {
                const pl = (view.players || []).find((p) => p.id === f.id);
                const tone = pl ? TOKEN_COLORS[(pl.seat - 1) % TOKEN_COLORS.length] : 'spot';
                return `<li class="rr-finish-row"><span class="rr-finish-place">${f.place}</span><span class="rr-finish-dot rr-tok-${tone}">${RACER_ICON}</span><b>${esc(f.name)}</b></li>`;
              })
              .join('')}</ol>`
          : '<p class="rr-rail-empty">No one has reached the finish yet.</p>'
      }`;
  }

  // Ticker (newest first)
  const ticker = stageEl.querySelector('#rr-ticker');
  if (ticker) {
    const events = view.events || [];
    const lines = [];
    for (let i = events.length - 1; i >= 0 && lines.length < 5; i--) {
      const line = eventTicker(events[i]);
      if (line) lines.push(line);
    }
    ticker.innerHTML = lines.length
      ? lines
          .map(
            (l) => `<div class="rr-feed-line tone-${esc(l.tone)}${l.personal ? ' is-personal' : ''}">
              <span class="rr-feed-tag">${esc(l.tag)}</span><span class="rr-feed-text">${esc(l.text)}</span>
            </div>`,
          )
          .join('')
      : '<div class="rr-rail-empty">The race feed appears here.</div>';
  }

  // Prison sub-label
  const prisonSub = stageEl.querySelector('#rr-prison-sub');
  if (prisonSub) {
    const jailed = (view.players || []).filter((p) => !p.finished && p.inPrison);
    prisonSub.textContent = jailed.length ? `${jailed.length} inside` : 'Empty';
    const prisonEl = stageEl.querySelector('#rr-prison');
    if (prisonEl) prisonEl.classList.toggle('has-prisoners', jailed.length > 0);
  }

  // Tile hints: mark tiles holding the current player / occupied
  const occupied = new Set((view.players || []).filter((p) => !p.finished && !p.inPrison).map((p) => p.pos));
  for (const [idx, el] of tileEls.entries()) {
    el.classList.toggle('is-occupied', occupied.has(idx));
    el.classList.toggle('is-current-tile', !!(cur && !cur.finished && !cur.inPrison && cur.pos === idx));
  }

  if (freshSkeleton) firstLayout = true;
  scheduleLayout();
}

// ---------------------------------------------------------------------------
// Final result screen
// ---------------------------------------------------------------------------

function renderResult(res, view) {
  if (!stageEl) return;
  stageEl.className = 'rr-tv-stage is-result';
  const players = (res.players || []).slice().sort((a, b) => a.rank - b.rank);
  const winner = players[0];
  const rows = players
    .map((p) => {
      const tone = TOKEN_COLORS[((p.seat || p.rank) - 1) % TOKEN_COLORS.length];
      const status = p.finished ? `Finished ${ordinal(p.finishOrder)}` : `Tile ${p.pos}/${res.trackLength}`;
      const rule = p.ruleText
        ? `<span class="rr-res-rule"><b>Rule (${p.letters} letters):</b> “${esc(p.ruleText)}”</span>`
        : '';
      return `<div class="rr-res-row ${p.rank === 1 ? 'is-winner' : ''}" style="--tc:var(--${tone})">
        <span class="rr-res-rank">${p.rank}</span>
        <span class="rr-res-cameo rr-tok-${tone}">${RACER_ICON}</span>
        <span class="rr-res-who">
          <b>${esc(p.name)}</b>
          <span class="rr-res-sub">#${esc(p.seat)} · ${esc(status)} · ${esc(p.ruleFiredCount || 0)} rule fire${(p.ruleFiredCount || 0) === 1 ? '' : 's'}</span>
          ${rule}
        </span>
        <span class="rr-res-pts ${p.points < 0 ? 'neg' : p.points > 0 ? 'pos' : ''}"><b>${p.points > 0 ? '+' : ''}${p.points}</b><small>GAME PTS</small></span>
      </div>`;
    })
    .join('');
  const g = res.groupRule;
  const gMeta = g ? categoryMeta(g.category) : null;
  stageEl.innerHTML = `
    <div class="rr-tv-result-wrap">
      ${winner ? confetti(40) : ''}
      <div class="rr-tv-result">
        <header class="rr-tv-res-head">
          <div class="rr-tv-res-kicker">RULES RACE · GAME OVER · ${esc(res.round)} TURNS · ${esc(res.trackLength)} TILES</div>
          <h1>${esc((winner?.name || 'WINNER').toUpperCase())} WINS</h1>
          <p class="rr-tv-res-sub">${esc(res.subline || '')}</p>
        </header>
        <div class="rr-tv-res-grid">
          <section class="rr-tv-res-list">${rows}</section>
          <aside class="rr-tv-res-side">
            <section class="rr-group-card ${g ? 'has-rule' : 'is-empty'}">
              <div class="rr-group-head"><span class="rr-rail-kicker">FINAL GROUP RULE</span><span class="rr-public-pill">${g ? 'PUBLIC' : 'NONE SET'}</span></div>
              ${g ? `<p class="rr-group-text">“${esc(g.text)}”</p><div class="rr-group-meta"><span class="rr-cat tone-${gMeta.tone}">${esc(gMeta.label)}</span></div>` : '<p class="rr-group-empty">No one set a group rule this race.</p>'}
            </section>
            <section class="rr-tv-res-note">
              <div class="rr-rail-kicker">PERSONAL RULES REVEALED</div>
              <p>Every personal rule is now public on the TV and on every phone. Game-night points are added to each player’s total.</p>
              <p class="rr-tv-res-host">Host: press “Return everyone to the waiting room” to finish.</p>
            </section>
          </aside>
        </div>
      </div>
    </div>`;
}

function ordinal(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  const s = ['th', 'st', 'nd', 'rd'];
  const mod = v % 100;
  return v + (s[(mod - 20) % 10] || s[mod] || s[0]);
}

// ---------------------------------------------------------------------------
// Tick / keyboard / rules overlay / corner helpers
// ---------------------------------------------------------------------------

function tick() {
  if (!root) return;
  if (stageEl) tickCountdowns(stageEl, skew);
  if (revealEl) tickCountdowns(revealEl, skew);
}

function rulesSlides() {
  return tvSlides();
}

function renderRulesOverlay() {
  if (!rulesEl) return;
  const slides = rulesSlides();
  const len = slides.length;
  rulesIndex = ((rulesIndex % len) + len) % len;
  const s = slides[rulesIndex];
  rulesEl.innerHTML = `<div class="rvt">
    <div class="rvt-top">
      <div>
        <div class="slide-kicker">${esc(s.kicker)}</div>
        <h2 class="slide-title">${esc(s.title)}</h2>
      </div>
      <div class="rvt-nav"><span>${rulesIndex + 1} / ${len}</span><span class="rvt-keys">← → change slide · Esc close</span></div>
    </div>
    <div class="rvt-body slide-body"><div class="slide-inner">${s.html}</div></div>
    <div class="slide-dots">${slides.map((_, i) => `<span class="${i === rulesIndex ? 'on' : ''}"></span>`).join('')}</div>
  </div>`;
}

function openRules() {
  if (!rulesEl) return;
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
    return;
  }
  if (k === ' ' || k === 'Enter') {
    if (revealWaitResolve) {
      e.preventDefault();
      revealWaitResolve();
    }
  }
}

function toggleMute() {
  if (!sound) return;
  const muted = sound.toggleMute?.();
  const btn = cornerEl?.querySelector('[data-rr-btn="sound"]');
  if (btn) btn.textContent = muted ? '🔇' : '🔊';
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}

// Used by the platform TV waiting room + pre-game briefing carousel.
export function waitingSlides() {
  return tvSlides();
}

export function briefingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides, briefingSlides };
