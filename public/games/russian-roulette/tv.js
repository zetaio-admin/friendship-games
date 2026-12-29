// Russian Roulette — TV screen UI ("ON-AIR STUDIO").
// Public info only: precision SVG revolver cylinder (60–80% center stage),
// live odds readout, current shooter spotlight, seated player strip with
// unmistakably faint eliminated players, right-side Public Info Log grouped by
// round (latest first), faint anonymous toast for secret peeks, and
// action-first dramatic elimination reveals.
import { tvSlides, publicEventMeta } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { bigReveal, confetti } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let sound = null;
let stageEl = null;
let revealEl = null;
let rulesEl = null;
let hintsEl = null;
let hintEl = null;
let cornerEl = null;

let payload = null;
let skew = 0;
let prevPhase = null;
let sceneName = 'none';
let showingResult = false;
let eventsInit = false;
let lastEventId = 0;
let prevDrawn = new Set();

let queue = [];
let queueRunning = false;
let waitResolve = null;
const hintTimers = new Set();

let activeFx = null; // { kind: 'click'|'bang'|'spin'|'pass', headline, sub, chamberIndex }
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
    <div class="rr-tv-stage" id="rr-tv-stage"></div>
    <div class="rr-tv-reveal" id="rr-tv-reveal" aria-live="polite"></div>
    <div class="rr-tv-rules" id="rr-tv-rules"></div>
    <div class="rr-tv-hints" id="rr-tv-hints" aria-live="polite"></div>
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
  hintsEl = root.querySelector('#rr-tv-hints');
  hintEl = root.querySelector('#rr-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);
  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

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
    if (waitResolve) waitResolve();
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
  cancelReveal();
  for (const t of hintTimers) clearTimeout(t);
  hintTimers.clear();
  payload = null;
  skew = 0;
  prevPhase = null;
  sceneName = 'none';
  showingResult = false;
  eventsInit = false;
  lastEventId = 0;
  prevDrawn = new Set();
  queue = [];
  queueRunning = false;
  activeFx = null;
  rulesOpen = false;
  rulesIndex = 0;
  lastTickSec = null;
  timeUpKey = '';
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  cancelReveal();
  for (const t of hintTimers) clearTimeout(t);
  hintTimers.clear();
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  keyHandler = null;
  unlockHandler = null;
  sound?.scene?.('none');
  root = null;
  stageEl = null;
  revealEl = null;
  rulesEl = null;
  hintsEl = null;
  hintEl = null;
  cornerEl = null;
  ctx = null;
  sound = null;
  payload = null;
}

function swapScene(name) {
  if (sceneName === name) return;
  sceneName = name;
  sound?.scene?.(name);
}

function wait(ms) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      if (waitResolve === done) waitResolve = null;
      resolve();
    };
    const timer = setTimeout(done, ms);
    waitResolve = done;
  });
}

function cancelReveal() {
  if (waitResolve) waitResolve();
  waitResolve = null;
}

function showReveal(html, { tone = '', fx = '' } = {}) {
  if (!revealEl) return;
  revealEl.className = 'rr-tv-reveal';
  if (tone) revealEl.dataset.tone = tone;
  else delete revealEl.dataset.tone;
  void revealEl.offsetWidth;
  revealEl.className = `rr-tv-reveal show${fx === 'shake' ? ' is-shake' : ''}`;
  revealEl.innerHTML = `<div class="rv-wrap">${html}<div class="rv-skip">Click or press Space to continue</div></div>`;
}

function hideReveal() {
  if (!revealEl) return;
  revealEl.className = 'rr-tv-reveal';
  revealEl.innerHTML = '';
  delete revealEl.dataset.tone;
  showingResult = false;
}

function showHint(text) {
  if (!hintsEl) return;
  const el = document.createElement('div');
  el.className = 'rr-tv-hint';
  el.innerHTML = `<span class="rr-tv-hint-dot" aria-hidden="true"></span><span>${esc(text)}</span>`;
  hintsEl.appendChild(el);
  while (hintsEl.children.length > 3) hintsEl.firstChild.remove();
  const t = setTimeout(() => {
    hintTimers.delete(t);
    el.classList.add('out');
    const t2 = setTimeout(() => {
      hintTimers.delete(t2);
      el.remove();
    }, 320);
    hintTimers.add(t2);
  }, 3600);
  hintTimers.add(t);
}

// ---------------------------------------------------------------------------
// State Updates & Event Queue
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
      cancelReveal();
      queue = [];
      queueRunning = false;
      activeFx = null;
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

  if (prevPhase === 'dealing') {
    eventsInit = true;
    lastEventId = 0;
  }
  if (!eventsInit) {
    eventsInit = true;
    const events = view.events || [];
    lastEventId = events.reduce((m, e) => Math.max(m, e.id), 0);
  }
  prevPhase = view.phase;

  const events = view.events || [];
  const fresh = events.filter((e) => e.id > lastEventId);
  if (fresh.length) {
    lastEventId = Math.max(...fresh.map((e) => e.id));
    for (const ev of fresh) {
      if (ev.type === 'secret_action') {
        showHint('Secret chamber check performed');
        if (typeof sound?.playWhisperPing === 'function') sound.playWhisperPing();
        else sound?.playTick?.();
      } else {
        queue.push(ev);
      }
    }
    if (queue.length && !queueRunning) processQueue();
  }

  if (queueRunning) {
    // Keep dashboard fresh behind any in-flight action animation.
    if (!showingResult && view.phase !== 'dealing') renderDashboard(view);
    return;
  }

  if (view.phase === 'ended' || view.ended) {
    if (!showingResult) showResult(true);
    return;
  }

  if (showingResult) hideReveal();
  swapScene('game');
  renderDashboard(view);
}

async function processQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (queue.length) {
      if (!root || !payload) break;
      const ev = queue.shift();
      await handleEvent(ev);
    }
  } catch (err) {
    console.error('[rr-tv] reveal error', err);
  } finally {
    queueRunning = false;
    activeFx = null;
  }
  if (!root || !payload) return;
  const view = payload.view;
  if (!view) return;
  if (view.phase === 'ended' || view.ended) {
    if (!showingResult) showResult(true);
  } else {
    hideReveal();
    swapScene('game');
    renderDashboard(view);
  }
}

async function handleEvent(ev) {
  if (!ev || !payload?.view) return;
  lastTickSec = null;
  const view = payload.view;

  if (ev.type === 'round_started') {
    activeFx = null;
    hideReveal();
    renderDashboard(view);
    sound?.playRoundStart?.();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: `RUSSIAN ROULETTE · ROUND ${ev.round}`,
        tag: `${ev.bullets} LIVE / ${ev.chambers}`,
        title: `ROUND ${ev.round}`,
        sub: `${ev.bullets} live round${ev.bullets === 1 ? '' : 's'} loaded into ${ev.chambers} chambers (${ev.oddsPercent ?? Math.round((ev.bullets / Math.max(1, ev.chambers)) * 100)}% odds). #${ev.starterNumber} ${ev.starterName} opens.`,
      }),
      { tone: 'spot' },
    );
    await wait(1650);
    hideReveal();
    return;
  }

  if (ev.type === 'shot_blank') {
    // Action first: animate the dry click right on the cylinder.
    activeFx = {
      kind: 'click',
      headline: `CLICK · #${ev.actorNumber} ${ev.actorName} SURVIVED`,
      sub: `Blank chamber · +1 Nerve (${ev.nerve} total)`,
      chamberIndex: ev.chamberIndex,
    };
    renderDashboard(view);
    if (typeof sound?.playDryClick === 'function') sound.playDryClick();
    else {
      sound?.playClick?.();
      sound?.playStinger?.(true);
    }
    await wait(650);
    activeFx = null;
    renderDashboard(view);
    return;
  }

  if (ev.type === 'shot_live') {
    // Action first: show muzzle flash & crimson recoil on the cylinder BEFORE the big card!
    activeFx = {
      kind: 'bang',
      headline: `BANG! · #${ev.actorNumber} ${ev.actorName} HIT A LIVE ROUND`,
      sub: `Eliminated in Round ${ev.round}`,
      chamberIndex: ev.chamberIndex,
    };
    renderDashboard(view);
    if (typeof sound?.playGunshot === 'function') sound.playGunshot();
    else sound?.playDeath?.('shot');
    await wait(850);

    // Drama second: full-screen elimination card.
    activeFx = null;
    sound?.playElimination?.('shot');
    showReveal(
      bigReveal({
        tone: 'flame',
        fx: 'shake',
        kicker: `ROUND ${ev.round} · LIVE ROUND`,
        tag: `${ev.aliveRemaining} ALIVE`,
        title: 'BANG!',
        number: `#${ev.actorNumber}`,
        name: ev.actorName,
        sub:
          ev.aliveRemaining <= 1
            ? 'Eliminated — only one survivor remains!'
            : `Eliminated from the table · ${ev.aliveRemaining} survivors remain.`,
      }),
      { tone: 'flame', fx: 'shake' },
    );
    await wait(2600);
    hideReveal();
    renderDashboard(payload.view);
    return;
  }

  if (ev.type === 'cylinder_spun') {
    activeFx = {
      kind: 'spin',
      headline: `CYLINDER SPUN · #${ev.actorNumber} ${ev.actorName}`,
      sub: `${ev.remainingBullets} live in ${ev.remainingChambers} remaining chambers reshuffled`,
      chamberIndex: null,
    };
    renderDashboard(view);
    if (typeof sound?.playCylinderSpin === 'function') sound.playCylinderSpin();
    else sound?.playCardFlip?.();
    await wait(850);
    activeFx = null;
    renderDashboard(payload.view);
    return;
  }

  if (ev.type === 'gun_passed') {
    activeFx = {
      kind: 'pass',
      headline: `REVOLVER PASSED · #${ev.fromNumber} ${ev.fromName} → #${ev.toNumber} ${ev.toName}`,
      sub: 'Loaded chamber handed clockwise without firing',
      chamberIndex: null,
    };
    renderDashboard(view);
    if (typeof sound?.playGunPass === 'function') sound.playGunPass();
    else sound?.playAlert?.();
    await wait(900);
    activeFx = null;
    renderDashboard(payload.view);
    return;
  }

  if (ev.type === 'round_ended') {
    activeFx = null;
    sound?.playStageSlam?.();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: 'ALL LIVE ROUNDS SPENT',
        tag: `${ev.survivors} SURVIVORS`,
        title: `ROUND ${ev.round} OVER`,
        sub: `${ev.survivors} players advance to Round ${ev.nextRound} (${ev.nextBullets} live in ${ev.survivors} chambers).`,
        foot: 'Host: click Start Next Round when the table is ready.',
      }),
      { tone: 'spot' },
    );
    await wait(2200);
    hideReveal();
    renderDashboard(payload.view);
    return;
  }

  if (ev.type === 'game_over') {
    if (!showingResult) showResult(true);
  }
}

// ---------------------------------------------------------------------------
// Stage 1: The Draw (private seat numbers — never exposed on TV yet)
// ---------------------------------------------------------------------------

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
  const bullets = payload?.view?.initialBullets ?? Math.max(1, Math.round(total / 3));

  stageEl.innerHTML = `
    <div class="rr-tv-deal">
      <header class="rr-tv-deal-head">
        <div class="rr-deal-bug">
          <span class="rr-deal-chip">STAGE 1 OF 3</span>
          <span class="rr-deal-chip alt">SEAT DRAW · ${bullets} LIVE IN ${total}</span>
        </div>
        <h1 class="rr-deal-title">TAKE YOUR <em>SEAT</em></h1>
        <p class="rr-deal-sub">Tap your phone to draw a private seat number (<b>1–${total}</b>). Seats set the clockwise firing order around the cylinder.</p>
      </header>
      <div class="rr-tv-deal-grid size-${size}" style="--cols:${cols}">
        ${players
          .map(
            (p) => `
          <div class="rr-dt-card ${p.drawn ? 'drawn' : ''} ${newly.has(p.name) ? 'just' : ''}">
            <div class="rr-dt-coin"><span>${p.drawn ? '✓' : '?'}</span></div>
            <div class="rr-dt-name">${esc(p.name)}</div>
            <div class="rr-dt-status">${p.drawn ? 'SEATED' : 'DRAWING…'}</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="rr-tv-deal-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL SEATED — WAITING FOR THE HOST TO LOAD ROUND 1' : `STILL TO DRAW: ${esc(waitingOn.join(' · ')) || '…'}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Stage 2: Live Dashboard — Precision Revolver Cylinder + Seated Strip + Log
// ---------------------------------------------------------------------------

function cylinderSVG(cyl, fx) {
  if (!cyl || !cyl.total) {
    return `<div class="rr-cyl-empty">Loading cylinder…</div>`;
  }
  const n = cyl.total;
  const cx = 180;
  const cy = 180;
  const drumR = 144;
  const orbitR = 92;
  const chamberR = Math.max(10, Math.min(27, ((Math.PI * orbitR) / n) * 0.72));

  // Rotate drum so the active chamber (or just-fired chamber during FX) sits at 12 o'clock.
  let focusIdx = cyl.currentIndex != null ? cyl.currentIndex : Math.max(0, cyl.fired - 1);
  if (fx && Number.isInteger(fx.chamberIndex)) focusIdx = fx.chamberIndex;
  const stepDeg = 360 / n;
  const drumAngle = -(focusIdx * stepDeg);

  // Decorative outer flutes between chambers
  const flutes = [];
  for (let i = 0; i < n; i++) {
    const a = (((i + 0.5) * stepDeg - 90) * Math.PI) / 180;
    const fxX = cx + Math.cos(a) * (drumR + 4);
    const fxY = cy + Math.sin(a) * (drumR + 4);
    const fr = Math.max(7, Math.min(18, chamberR * 0.62));
    flutes.push(`<circle cx="${fxX.toFixed(1)}" cy="${fxY.toFixed(1)}" r="${fr.toFixed(1)}" fill="#0C0B0A"/>`);
  }

  const chambersHtml = cyl.chambers
    .map((ch) => {
      const a = ((ch.index * stepDeg - 90) * Math.PI) / 180;
      const x = cx + Math.cos(a) * orbitR;
      const y = cy + Math.sin(a) * orbitR;
      const isHighlight = fx && Number.isInteger(fx.chamberIndex) ? ch.index === fx.chamberIndex : ch.isCurrent;
      let fill = '#0B0A09';
      let stroke = 'rgba(244,239,228,0.28)';
      let strokeW = 2.2;
      let inner = '';

      if (ch.state === 'fired-blank') {
        fill = 'rgba(47,179,126,0.16)';
        stroke = '#2FB37E';
        inner = `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(chamberR * 0.34).toFixed(1)}" fill="none" stroke="#2FB37E" stroke-width="2" opacity="0.85"/>`;
      } else if (ch.state === 'fired-live') {
        fill = 'rgba(224,60,49,0.26)';
        stroke = '#E03C31';
        const d = chamberR * 0.38;
        inner = `<path d="M${(x - d).toFixed(1)} ${(y - d).toFixed(1)}L${(x + d).toFixed(1)} ${(y + d).toFixed(1)}M${(x + d).toFixed(1)} ${(y - d).toFixed(1)}L${(x - d).toFixed(1)} ${(y + d).toFixed(1)}" stroke="#FFABA5" stroke-width="2.6" stroke-linecap="round"/>`;
      } else if (isHighlight) {
        fill = '#181410';
        stroke = '#E6A83A';
        strokeW = 3.2;
        inner = `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(chamberR * 0.42).toFixed(1)}" fill="rgba(230,168,58,0.22)" stroke="#E6A83A" stroke-width="1.6"/>
                 <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${Math.max(2.5, chamberR * 0.14).toFixed(1)}" fill="#E6A83A"/>`;
      } else {
        inner = `<circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${(chamberR * 0.32).toFixed(1)}" fill="#191613" stroke="rgba(244,239,228,0.12)" stroke-width="1"/>`;
      }

      const ringClass = isHighlight ? 'rr-ch is-active' : `rr-ch state-${ch.state}`;
      return `<g class="${ringClass}">
        <circle cx="${x.toFixed(1)}" cy="${y.toFixed(1)}" r="${chamberR.toFixed(1)}" fill="${fill}" stroke="${stroke}" stroke-width="${strokeW}"/>
        ${inner}
      </g>`;
    })
    .join('');

  const fxClass = fx ? `fx-${fx.kind}` : '';
  const centerMain =
    fx?.kind === 'bang'
      ? 'BANG'
      : fx?.kind === 'click'
        ? 'CLICK'
        : fx?.kind === 'spin'
          ? 'SPIN'
          : cyl.remaining > 0
            ? `${cyl.oddsPercent}%`
            : 'DONE';
  const centerSub =
    fx?.kind === 'bang'
      ? 'LIVE'
      : fx?.kind === 'click'
        ? 'SAFE'
        : fx?.kind === 'spin'
          ? 'SHUFFLED'
          : cyl.remaining > 0
            ? 'LIVE ODDS'
            : 'RELOAD';

  return `<div class="rr-cyl-wrap ${fxClass}">
    <svg class="rr-cyl-svg" viewBox="0 0 360 360" role="img" aria-label="Revolver cylinder: ${cyl.remainingBullets} live in ${cyl.remaining} remaining chambers">
      <defs>
        <radialGradient id="rr-drum-grad" cx="42%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#2A2520"/>
          <stop offset="68%" stop-color="#171513"/>
          <stop offset="100%" stop-color="#0E0D0C"/>
        </radialGradient>
        <radialGradient id="rr-axle-grad" cx="40%" cy="35%" r="65%">
          <stop offset="0%" stop-color="#25211D"/>
          <stop offset="100%" stop-color="#110F0D"/>
        </radialGradient>
      </defs>

      <!-- Outer studio calibration ring -->
      <circle cx="${cx}" cy="${cy}" r="168" fill="none" stroke="rgba(244,239,228,0.08)" stroke-width="1.2" stroke-dasharray="4 6"/>

      <!-- Stationary 12 o'clock firing-pin pointer -->
      <g class="rr-firing-pin">
        <path d="M168 6 L192 6 L180 28 Z" fill="${fx?.kind === 'bang' ? '#E03C31' : fx?.kind === 'click' ? '#2FB37E' : '#E6A83A'}"/>
        <rect x="174" y="2" width="12" height="4" rx="1.5" fill="#F4EFE4" opacity="0.65"/>
      </g>

      <!-- Rotating cylinder drum -->
      <g class="rr-cyl-drum" style="transform: rotate(${drumAngle.toFixed(2)}deg); transform-origin: ${cx}px ${cy}px;">
        <circle cx="${cx}" cy="${cy}" r="${drumR}" fill="url(#rr-drum-grad)" stroke="rgba(244,239,228,0.22)" stroke-width="2.5"/>
        <circle cx="${cx}" cy="${cy}" r="${drumR - 8}" fill="none" stroke="rgba(230,168,58,0.16)" stroke-width="1"/>
        ${flutes.join('')}
        ${chambersHtml}
        <!-- Center ratchet hub -->
        <circle cx="${cx}" cy="${cy}" r="42" fill="url(#rr-axle-grad)" stroke="rgba(230,168,58,0.38)" stroke-width="1.8"/>
        <circle cx="${cx}" cy="${cy}" r="35" fill="none" stroke="rgba(244,239,228,0.12)" stroke-width="1" stroke-dasharray="3 4"/>
      </g>

      <!-- Stationary center HUD readout -->
      <g class="rr-cyl-hud">
        <text x="${cx}" y="${cy - 1}" text-anchor="middle" class="rr-hud-val ${fx?.kind === 'bang' ? 'danger' : fx?.kind === 'click' ? 'safe' : ''}">${esc(centerMain)}</text>
        <text x="${cx}" y="${cy + 16}" text-anchor="middle" class="rr-hud-sub">${esc(centerSub)}</text>
      </g>
    </svg>
  </div>`;
}

function spotlightHTML(v) {
  const cyl = v.cylinder;
  const cur = v.currentPlayer;
  const paused = !!v.timer?.paused;

  if (activeFx) {
    return `<div class="rr-spotlight fx-${esc(activeFx.kind)}" role="status">
      <div class="rr-spot-left">
        <span class="rr-spot-badge">${activeFx.kind === 'bang' ? 'LIVE ROUND' : activeFx.kind === 'click' ? 'BLANK' : activeFx.kind === 'spin' ? 'SPUN' : 'PASSED'}</span>
        <div class="rr-spot-copy">
          <b>${esc(activeFx.headline)}</b>
          <span>${esc(activeFx.sub)}</span>
        </div>
      </div>
      ${cyl ? `<div class="rr-odds-pill"><b>${cyl.remainingBullets}</b> LIVE IN <b>${cyl.remaining}</b> · ${cyl.oddsPercent}%</div>` : ''}
    </div>`;
  }

  if (v.step === 'round_end' || v.awaitingNextRound) {
    const sum = v.lastRoundSummary;
    const nextRd = v.nextRound || v.round + 1;
    return `<div class="rr-spotlight is-reload" role="status">
      <div class="rr-spot-left">
        <span class="rr-spot-badge">RELOAD</span>
        <div class="rr-spot-copy">
          <b>ROUND ${v.round} COMPLETE · ${v.aliveCount} SURVIVORS ADVANCE</b>
          <span>Waiting for Host to load Round ${nextRd}${sum ? ` (${sum.nextBullets} live in ${sum.survivors} chambers)` : ''}</span>
        </div>
      </div>
      <div class="rr-odds-pill reload">HOST TO START RD ${nextRd}</div>
    </div>`;
  }

  if (paused) {
    return `<div class="rr-spotlight is-paused" role="status">
      <div class="rr-spot-left">
        <span class="rr-spot-badge">PAUSED</span>
        <div class="rr-spot-copy">
          <b>CLOCK PAUSED${cur ? ` · #${cur.number} ${esc(cur.name)}` : ''}</b>
          <span>Waiting for the Host to resume the round.</span>
        </div>
      </div>
      ${cyl ? `<div class="rr-odds-pill"><b>${cyl.remainingBullets}</b> LIVE IN <b>${cyl.remaining}</b> · ${cyl.oddsPercent}%</div>` : ''}
    </div>`;
  }

  return `<div class="rr-spotlight is-live" role="status">
    <div class="rr-spot-left">
      <span class="rr-spot-badge">ON TRIGGER</span>
      <div class="rr-spot-copy">
        <b>${cur ? `#${cur.number} ${esc(cur.name)}` : 'Preparing turn…'}</b>
        <span>${v.options?.tactics === 1 ? 'Pull Trigger — or spend 1× Peek, Spin, or Pass' : 'Classic mode — Pull Trigger on your phone'}</span>
      </div>
    </div>
    ${cyl ? `<div class="rr-odds-pill ${cyl.oddsPercent >= 50 ? 'hot' : ''}"><b>${cyl.remainingBullets}</b> LIVE IN <b>${cyl.remaining}</b> · ${cyl.oddsPercent}%</div>` : ''}
  </div>`;
}

function seatedStripHTML(v) {
  const players = v.players || [];
  const dense = players.length > 10;
  return `<div class="rr-roster-wrap">
    <div class="rr-roster-label">
      <span>CLOCKWISE TABLE ORDER · ${v.aliveCount} OF ${v.totalPlayers} ALIVE</span>
      <span>⚡ NERVE = BLANKS SURVIVED</span>
    </div>
    <div class="rr-roster-grid ${dense ? 'dense' : ''}">
      ${players
        .map((p) => {
          const dead = !p.alive || p.excluded;
          const cls = `rr-seat ${p.isCurrent ? 'is-current' : ''} ${dead ? 'is-dead' : 'is-alive'}`;
          const badge = dead
            ? `<span class="rr-seat-status dead">${p.excluded ? 'REMOVED' : `OUT R${p.deathRound ?? '—'}`}</span>`
            : p.isCurrent
              ? `<span class="rr-seat-status live">TRIGGER</span>`
              : `<span class="rr-seat-nerve" title="Nerve points">⚡${p.nerve || 0}</span>`;
          return `<div class="${cls}">
            <span class="rr-seat-num">#${p.number}</span>
            <span class="rr-seat-name">${esc(p.name)}</span>
            ${badge}
          </div>`;
        })
        .join('')}
    </div>
  </div>`;
}

function publicLogHTML(events) {
  const items = (events || [])
    .map((ev) => ({ ev, info: publicEventMeta(ev) }))
    .filter((x) => x.info)
    .reverse();

  if (!items.length) {
    return `<div class="rr-log-empty">Table events appear here live.</div>`;
  }

  // Group by round, latest round first.
  const groups = new Map();
  for (const item of items) {
    const rd = item.ev.round || 1;
    if (!groups.has(rd)) groups.set(rd, []);
    groups.get(rd).push(item);
  }
  const rounds = [...groups.keys()].sort((a, b) => b - a);

  return `<div class="rr-log-groups">${rounds
    .map((rd) => {
      const rows = groups
        .get(rd)
        .map(
          ({ info }) => `<div class="rr-log-row tone-${esc(info.tone)}">
            <span class="rr-log-badge">${esc(info.badge)}</span>
            <div class="rr-log-copy">
              <b>${esc(info.title)}</b>
              <span>${esc(info.sub)}</span>
            </div>
          </div>`,
        )
        .join('');
      return `<div class="rr-log-group">
        <div class="rr-log-rd">ROUND ${rd}</div>
        ${rows}
      </div>`;
    })
    .join('')}</div>`;
}

function renderDashboard(v) {
  if (!stageEl) return;
  const paused = !!v.timer?.paused;
  const waitingHost = v.step === 'round_end' || v.awaitingNextRound;
  const cyl = v.cylinder;
  const timerLabel = paused ? 'PAUSED' : waitingHost ? 'HOST NEXT' : 'TURN CLOCK';
  const modeSub =
    v.options?.tactics === 1
      ? 'TACTICAL · 1× PEEK · 1× SPIN · 1× PASS'
      : 'CLASSIC · PULL TRIGGER ONLY';

  stageEl.innerHTML = `<div class="rr-tv-dash">
    <header class="rr-tv-top">
      <div class="rr-tv-brand">
        <span class="rr-tv-mark" aria-hidden="true">
          <svg viewBox="0 0 24 24" width="24" height="24">
            <circle cx="12" cy="12" r="9.5" fill="none" stroke="currentColor" stroke-width="2"/>
            <circle cx="12" cy="6.2" r="2" fill="currentColor"/>
            <circle cx="17" cy="9.2" r="2" fill="currentColor"/>
            <circle cx="17" cy="14.8" r="2" fill="currentColor"/>
            <circle cx="12" cy="17.8" r="2" fill="currentColor"/>
            <circle cx="7" cy="14.8" r="2" fill="currentColor"/>
            <circle cx="7" cy="9.2" r="2" fill="currentColor"/>
          </svg>
        </span>
        <div>
          <div class="rr-tv-title">Russian Roulette</div>
          <div class="rr-tv-sub">${modeSub}</div>
        </div>
      </div>
      <div class="rr-tv-round">
        <span class="lbl">ROUND</span>
        <span class="num">${v.round}</span>
        <span class="rr-tv-stepchip ${waitingHost ? 'step-reload' : 'step-live'}">${waitingHost ? 'RELOAD' : 'ON AIR'}</span>
      </div>
      <div class="rr-tv-clock ${paused ? 'paused' : ''}">
        <div class="rr-tv-ring" data-ring="1" ${timerAttrs(v.timer, v.roundMs, skew)}>--:--</div>
        <div class="rr-tv-clock-lbl">${timerLabel}</div>
      </div>
    </header>

    <div class="rr-tv-main">
      <section class="rr-tv-center">
        ${spotlightHTML(v)}
        <div class="rr-cyl-stage">
          ${cylinderSVG(cyl, activeFx)}
          ${
            cyl
              ? `<div class="rr-cyl-legend">
                  <span><i class="dot rem"></i>Unfired (${cyl.remaining})</span>
                  <span><i class="dot blk"></i>Blank (${cyl.fired - cyl.bulletsFired})</span>
                  <span><i class="dot liv"></i>Live fired (${cyl.bulletsFired}/${cyl.bulletsLoaded})</span>
                </div>`
              : ''
          }
        </div>
        ${seatedStripHTML(v)}
      </section>

      <aside class="rr-tv-rail">
        <div class="rr-rail-stats">
          <div class="rr-stat"><span>ALIVE</span><b>${v.aliveCount}<small>/${v.totalPlayers}</small></b></div>
          <div class="rr-stat danger"><span>LIVE LEFT</span><b>${cyl ? cyl.remainingBullets : 0}</b></div>
          <div class="rr-stat"><span>CHAMBERS</span><b>${cyl ? cyl.remaining : 0}<small>/${cyl ? cyl.total : 0}</small></b></div>
        </div>
        <section class="rr-rail-log">
          <div class="rr-rail-head">
            <h3>Public Info Log</h3>
            <span>LATEST FIRST</span>
          </div>
          ${publicLogHTML(v.events)}
        </section>
      </aside>
    </div>

    <footer class="rr-tv-foot">
      <span class="rr-tv-foot-dot" aria-hidden="true"></span>
      <span class="rr-tv-foot-text">Eyes up on the TV cylinder · Secret peeks stay on your phone · Auto-pull at 0:00</span>
      <span class="rr-tv-foot-right">${v.aliveCount} alive · Round ${v.round}</span>
    </footer>
  </div>`;
}

// ---------------------------------------------------------------------------
// Stage 3: Final Result
// ---------------------------------------------------------------------------

function showResult(withSound) {
  if (!revealEl || !payload) return;
  const res = payload.view?.result;
  if (!res) return;
  showingResult = true;
  swapScene('result');
  revealEl.className = 'rr-tv-reveal show result';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = resultHTML(res);
  if (withSound) sound?.playWin?.();
}

function resultHTML(res) {
  const many = res.players.length > 10;
  const rows = res.players
    .map(
      (p) => `<div class="rr-tvr-row ${p.rank === 1 ? 'champ' : ''} ${!p.alive ? 'dead' : ''}">
        <span class="rk">${p.rank}</span>
        <span class="who">
          <b>#${p.number} ${esc(p.name)}</b>
          <small>${esc(p.detail || '')}</small>
        </span>
        <span class="nerve">⚡${p.nerve ?? 0}</span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}<small>PTS</small></span>
      </div>`,
    )
    .join('');

  return `<div class="rr-tv-result-wrap">
    ${confetti(44)}
    <div class="rr-tv-result">
      <header class="rr-tvr-head">
        <div class="eyebrow">RUSSIAN ROULETTE · GAME OVER · ${res.round} ROUND${res.round === 1 ? '' : 'S'}</div>
        <h1>${esc(res.winnerName)} survives!</h1>
        <p>${esc(res.subline || '')}</p>
      </header>
      <div class="rr-tvr-grid ${many ? 'many' : ''}">${rows}</div>
      <footer class="rr-tvr-foot">Host: return everyone to the waiting room when ready.</footer>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Rules Overlay & Keyboard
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
  rulesEl.innerHTML = `<div class="rr-rvt">
    <div class="rr-rvt-top">
      <div>
        <div class="slide-kicker">${esc(s.kicker)}</div>
        <h2 class="slide-title">${esc(s.title)}</h2>
      </div>
      <div class="rr-rvt-nav"><span>${rulesIndex + 1} / ${len}</span><span class="rr-rvt-keys">← → change slide · Esc close</span></div>
    </div>
    <div class="rr-rvt-body slide-body"><div class="slide-inner">${s.html}</div></div>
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
    return;
  }
  if (k === ' ' && waitResolve) {
    e.preventDefault();
    waitResolve();
  }
}

function toggleMute() {
  if (!sound) return;
  const muted = sound.toggleMute();
  const btn = cornerEl?.querySelector('[data-rr-btn="sound"]');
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
  if (v.step === 'turn' && sec <= 5 && sec > 0) {
    if (sec !== lastTickSec) {
      lastTickSec = sec;
      sound?.playTick?.(sec);
    }
  } else {
    lastTickSec = null;
  }
  if (v.step === 'turn' && rem <= 0) {
    const key = `${v.round}:${v.turnSeq}`;
    if (timeUpKey !== key) {
      timeUpKey = key;
      sound?.playTimeUp?.();
    }
  }
}

export function waitingSlides() {
  return tvSlides();
}

export function briefingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides, briefingSlides };
