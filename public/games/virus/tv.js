// The Virus Game — TV screen UI ("Midnight Studio").
// Public info only: the draw, live dashboard (one focal area: THE CIRCLE, one
// supporting rail: live stats + last announcements), cinematic reveal cards
// (round slam, cure status, dramatic elimination, infected count, waiting for
// host) and the final verdict.
import {
  ROLE_META, HUMAN_ICON, roleName, roleTableForClient, tvSlides, tvEventLine, publicInfoLog, winExplanation,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { bigReveal, confetti } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let sound = null;
let stage = null;
let revealEl = null;
let rulesEl = null;
let publogEl = null;
let hintsEl = null;
const hintTimers = new Set();
let hintEl = null;
let cornerEl = null;

let payload = null;
let skew = 0;
let phase = null;
let sceneName = 'none';

let prevDrawn = new Set();
let newlyDrawn = new Set();

let eventsInit = false;
let lastEventId = 0;
let queue = [];
let queueRunning = false;
let showingResult = false;
let waitResolve = null;

let rulesOpen = false;
let rulesIndex = 0;
let publogOpen = false;

let lastTickSec = null;
let tickTimer = null;
let stopParticles = null;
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
    <canvas class="tv-bg" aria-hidden="true"></canvas>
    <div class="tv-stage" id="tv-stage"></div>
    <div class="tv-reveal" id="tv-reveal" aria-live="polite"></div>
    <div class="tv-rules-overlay" id="tv-rules"></div>
    <div class="tv-publog-overlay" id="tv-publog"></div>
    <div class="tv-hints" id="tv-hints" aria-live="polite"></div>
    <div class="tv-corner">
      <button type="button" data-tv-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-tv-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-tv-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
      <button type="button" data-fg-reconnect title="Reconnect and load the latest state" aria-label="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span></button>
      <button type="button" data-tv-btn="close" title="Close room and pick another game" class="tv-close-btn" hidden>✕</button>
    </div>
    <div class="tv-sound-hint" id="tv-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stage = root.querySelector('#tv-stage');
  revealEl = root.querySelector('#tv-reveal');
  rulesEl = root.querySelector('#tv-rules');
  publogEl = root.querySelector('#tv-publog');
  hintsEl = root.querySelector('#tv-hints');
  hintEl = root.querySelector('#tv-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  stopParticles = initParticles(root.querySelector('.tv-bg'));
  tickTimer = setInterval(tick, 150);

  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tv-btn]');
    if (!btn) return;
    const action = btn.dataset.tvBtn;
    if (sound.ctx) sound.playClick();
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
    else if (action === 'close') {
      if (phase === 'lobby') ctx.closeRoom();
    }
  });

  revealEl.addEventListener('click', () => {
    if (waitResolve) waitResolve();
  });

  stage.addEventListener('click', (e) => {
    if (e.target.closest && e.target.closest('[data-tv-publog-open]')) {
      if (sound.ctx) sound.playClick();
      openPublicLog();
    }
  });

  if (publogEl) {
    publogEl.addEventListener('click', (e) => {
      if (e.target === publogEl || (e.target.closest && e.target.closest('[data-close-publog]'))) closePublicLog();
    });
  }

  unlockHandler = () => {
    sound.unlock();
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound.ctx) {
    sound.unlock();
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetAll() {
  payload = null;
  skew = 0;
  phase = null;
  sceneName = 'none';
  prevDrawn = new Set();
  newlyDrawn = new Set();
  eventsInit = false;
  lastEventId = 0;
  queue = [];
  queueRunning = false;
  showingResult = false;
  waitResolve = null;
  rulesOpen = false;
  rulesIndex = 0;
  publogOpen = false;
  clearHints();
  lastTickSec = null;
}

function unmount() {
  cancelReveal();
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (stopParticles) stopParticles();
  stopParticles = null;
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  keyHandler = null;
  unlockHandler = null;
  if (sound) sound.scene('none');
  root = null;
  stage = null;
  revealEl = null;
  clearHints();
  rulesEl = null;
  publogEl = null;
  hintsEl = null;
  hintEl = null;
  cornerEl = null;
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
  skew = p.serverNow - Date.now();
  const room = p.room;
  const view = p.view;

  if (room.phase === 'dealing') {
    const drawnNames = new Set(room.players.filter((x) => x.drawn).map((x) => x.name));
    if (phase !== 'dealing') {
      closeRules();
      closePublicLog();
      clearHints();
      hideReveal();
      cancelReveal();
      queue = [];
      queueRunning = false;
      showingResult = false;
      eventsInit = false;
      phase = 'dealing';
      prevDrawn = new Set(drawnNames);
      newlyDrawn = new Set();
      setCloseVisible(false);
      swapScene('deal');
      sound.playAlert();
      renderDealing(room, newlyDrawn);
      return;
    }
    newlyDrawn = new Set([...drawnNames].filter((n) => !prevDrawn.has(n)));
    for (const n of newlyDrawn) sound.playDraw();
    if (drawnNames.size === room.players.length && prevDrawn.size < room.players.length) sound.playAllDrawn();
    prevDrawn = drawnNames;
    renderDealing(room, newlyDrawn);
    return;
  }

  // playing / ended
  const events = view?.events || [];
  if (phase !== 'playing' && phase !== 'ended') {
    const fromDeal = phase === 'dealing';
    closeRules();
    closePublicLog();
    cancelReveal();
    queue = [];
    queueRunning = false;
    showingResult = false;
    setCloseVisible(false);
    phase = room.phase;
    if (fromDeal) {
      eventsInit = true;
      lastEventId = 0;
      swapScene('game');
      renderDashboard();
    } else {
      // Direct entry (TV refreshed mid-game): skip historical reveal animations.
      eventsInit = true;
      lastEventId = events.reduce((m, e) => Math.max(m, e.id), 0);
      if (view?.phase === 'ended') {
        showResult(false);
      } else {
        swapScene('game');
        renderDashboard();
      }
    }
  } else {
    phase = room.phase;
  }

  if (!eventsInit) {
    eventsInit = true;
    lastEventId = 0;
  }
  const fresh = events.filter((e) => e.id > lastEventId);
  if (fresh.length) {
    lastEventId = Math.max(...fresh.map((e) => e.id));
    for (const e of fresh) {
      if (e.type === 'secret_action') pushTvHint('Secret action performed', 'secret');
      else if (e.type === 'role_guess') pushTvHint(`Someone guessed #${e.targetNumber} ${e.targetName}'s role`, 'guess');
    }
    queue.push(...fresh);
  }
  if (!queueRunning && !showingResult) renderDashboard();
  if (queue.length && !queueRunning) {
    processQueue();
  } else if (room.phase === 'ended' && !queueRunning && !showingResult) {
    showResult(true);
  }
}

function swapScene(name) {
  if (sceneName === name) return;
  sceneName = name;
  if (sound) sound.scene(name);
}

function setCloseVisible(show) {
  if (!cornerEl) return;
  const btn = cornerEl.querySelector('.tv-close-btn');
  if (btn) btn.hidden = !show;
}

// ---------------------------------------------------------------------------
// Dealing (the draw) — one focal grid, one progress line
// ---------------------------------------------------------------------------

function renderDealing(room, newly) {
  if (!stage) return;
  const players = room.players;
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  const waitingOn = players.filter((p) => !p.drawn).map((p) => p.name);
  stage.innerHTML = `
    <div class="deal-tv">
      <header class="deal-tv-head">
        <div class="deal-bug"><span class="deal-stage-chip">STAGE 1 OF 3</span><span class="deal-step-chip">THE DRAW</span></div>
        <h1 class="deal-title">DRAW YOUR <em>FATE</em></h1>
        <p class="deal-sub">Tap the card on your phone. Your number and role stay on your own screen.</p>
      </header>
      <div class="deal-tv-grid" style="--cols:${Math.min(6, Math.max(4, Math.ceil(total / 2)))}">
        ${players
          .map(
            (p) => `
          <div class="dt-card ${p.drawn ? 'drawn' : ''} ${newly.has(p.name) ? 'just' : ''}">
            <div class="dt-back"><span class="dt-mark">${p.drawn ? '★' : '☠'}</span></div>
            <div class="dt-name">${esc(p.name)}</div>
            <div class="dt-status">${p.drawn ? 'DRAWN' : 'DRAWING…'}</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="deal-tv-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL CARDS DEALT — WAITING FOR THE HOST TO START ROUND 1' : `STILL TO DRAW: ${esc(waitingOn.join(' · '))}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Dashboard — focal: THE CIRCLE · rail: live stats + last announcements
// ---------------------------------------------------------------------------

function cureDots(progress) {
  return `<span class="cure-dot ${progress >= 1 ? 'on' : ''}"></span><span class="cure-dot ${progress >= 2 ? 'on' : ''}"></span>`;
}

function dashboardHTML() {
  const v = payload?.view;
  if (!v || v.phase === 'dealing') return '';
  const t = v.timer || {};
  const cur = v.current || {};
  const waiting = !!v.awaitingNextRound;

  // THE CIRCLE — players sit on a true ring, player #1 at the top, clockwise.
  const ring = v.players.slice().sort((a, b) => a.number - b.number);
  const count = ring.length || 1;
  const RING_RADIUS = 34.5; // % of the square stage, measured to medallion centres
  const crowded = count >= 10; // 10–12 seats: slightly smaller medallions + labels
  const roster = ring
    .map((p, i) => {
      const angle = ((-90 + (360 / count) * i) * Math.PI) / 180;
      const x = (50 + Math.cos(angle) * RING_RADIUS).toFixed(2);
      const y = (50 + Math.sin(angle) * RING_RADIUS).toFixed(2);
      const pos = `--x:${x}%;--y:${y}%`;
      // Upper arc: flip labels above the medallion so they never tuck under the hub.
      const up = Math.sin(angle) < -0.15;
      if (p.alive) {
        return `<div class="circle-node alive${up ? ' up' : ''}" style="${pos}" role="listitem" aria-label="Number ${p.number}, ${esc(p.name)}, alive">
          <span class="cn-medal" aria-hidden="true"><span class="cn-ico">${HUMAN_ICON}</span></span>
          <span class="cn-num" aria-hidden="true">${p.number}</span>
          <span class="cn-name" aria-hidden="true">${esc(p.name)}</span>
        </div>`;
      }
      const m = ROLE_META[p.role] || ROLE_META.citizen;
      return `<div class="circle-node dead${up ? ' up' : ''}" style="${pos};--rc:${m.color}" role="listitem" aria-label="Number ${p.number}, ${esc(p.name)}, eliminated, was ${esc(roleName(p.role))}">
        <span class="cn-medal" aria-hidden="true"><span class="cn-ico">${m.icon}</span><span class="cn-out">✕</span></span>
        <span class="cn-num" aria-hidden="true">${p.number}</span>
        <span class="cn-name" aria-hidden="true">${esc(p.name)}</span>
        <span class="cn-role" aria-hidden="true">${esc(roleName(p.role))}</span>
      </div>`;
    })
    .join('');

  // Hints (secret action / role guess) are transient side toasts, not stage lines.
  const announceLines = (v.events || []).filter((e) => e.type !== 'secret_action' && e.type !== 'role_guess');
  const allLines = announceLines.slice().reverse();
  const latest = allLines.length ? tvEventLine(allLines[0]) : null;
  const publicLog = publicLogGroupsHTML(announceLines);

  const nowLine = waiting
    ? `ROUND ${v.nextRound ?? v.round} IS READY — WAITING FOR THE HOST`
    : t.paused
      ? 'CLOCK PAUSED BY THE HOST'
      : latest
        ? latest.text
        : `ROUND ${v.round} · THE CLOCK IS RUNNING`;

  return `
    <div class="dash ${t.paused ? 'paused' : ''} ${waiting ? 'waiting' : ''}">
      <h1 class="sr-only">The Virus Game — round ${v.round}${waiting ? ' — waiting for the host' : ''}</h1>
      <header class="dash-top">
        <div class="dash-brand">
          <span class="db-mark" aria-hidden="true">☠</span>
          <div>
            <div class="db-title">THE VIRUS GAME</div>
            <div class="db-sub">ROOM ${esc(payload.room.code)} · ${payload.room.playerCount} PLAYERS</div>
          </div>
        </div>
        <div class="dash-round"><span class="dr-label">ROUND</span><span class="dr-num">${v.round}</span></div>
        <div class="dash-timer ${t.paused ? 'paused' : ''} ${waiting ? 'waiting' : ''}">
          <div class="dt-time" ${timerAttrs(t, v.roundMs, skew)}>--:--</div>
          <div class="dt-label">${waiting ? 'WAITING' : t.paused ? 'PAUSED' : 'TIME LEFT'}</div>
        </div>
      </header>
      <div class="dash-now ${waiting ? 'waiting' : t.paused ? 'paused' : ''}">
        <span class="dn-kicker">NOW ON STAGE</span>
        <b>${esc(nowLine)}</b>
      </div>
      <div class="dash-grid">
        <section class="dash-roster-wrap">
          <div class="dash-sec-head"><h3>THE CIRCLE</h3><span>numbers are public · roles revealed on death</span></div>
          <div class="dash-roster">
            <div class="circle-stage ${waiting ? 'waiting' : t.paused ? 'paused' : ''}${crowded ? ' crowded' : ''}" role="list" aria-label="Player circle">
              <span class="circle-ring ring-orbit" aria-hidden="true"></span>
              <span class="circle-ring ring-inner" aria-hidden="true"></span>
              ${roster}
              <div class="circle-core" aria-hidden="true">
                <span class="cc-kicker">ROUND</span>
                <span class="cc-num">${v.round}</span>
                <span class="cc-state">${waiting ? 'WAITING' : t.paused ? 'PAUSED' : 'IN PLAY'}</span>
              </div>
            </div>
          </div>
        </section>
        <aside class="dash-rail">
          <div class="dash-stats">
            <div class="stat-tile alive"><span class="st-label">ALIVE</span><b class="st-value">${cur.aliveCount ?? '—'}</b></div>
            <div class="stat-tile red"><span class="st-label">INFECTED</span><b class="st-value">${cur.infectedCount == null ? '—' : cur.infectedCount}</b></div>
            <div class="stat-tile green"><span class="st-label">CURE</span><b class="st-value"><span class="cure-dots">${cureDots(cur.cureProgress || 0)}</span>${cur.cureProgress || 0}/2</b></div>
          </div>
          <div class="dash-publog">
            <div class="publog-head">
              <h3>PUBLIC LOG</h3>
              <button type="button" class="publog-tab" data-tv-publog-open aria-label="Open the full public info log">
                <span>Full log</span><span class="publog-tab-key">L</span>
              </button>
            </div>
            <div class="publog-list">${publicLog || '<div class="dash-empty">No public events yet — deaths and research results appear here after each round.</div>'}</div>
          </div>
        </aside>
      </div>
      <footer class="dash-foot">
        <span>Whisper in person — no chat in the app.</span>
        <span class="dash-keys"><kbd>R</kbd> how to play · <kbd>L</kbd> public log · <kbd>M</kbd> mute · <kbd>F</kbd> fullscreen</span>
      </footer>
    </div>`;
}

function renderDashboard() {
  if (!stage || !payload) return;
  const v = payload.view;
  if (!v || v.phase === 'dealing') return;
  stage.innerHTML = dashboardHTML();
  if (publogOpen) renderPublicLogOverlay();
  tickCountdowns(stage, skew);
}

// ---------------------------------------------------------------------------
// Faint side hints — public notices for secret actions and sealed role guesses
// ---------------------------------------------------------------------------

function clearHints() {
  for (const t of hintTimers) clearTimeout(t);
  hintTimers.clear();
  if (hintsEl) hintsEl.innerHTML = '';
}

function pushTvHint(text, kind = 'secret') {
  if (!hintsEl || !text) return;
  const el = document.createElement('div');
  el.className = `tv-hint ${kind}`;
  el.dataset.hint = kind;
  const dot = document.createElement('span');
  dot.className = 'tv-hint-dot';
  dot.setAttribute('aria-hidden', 'true');
  const label = document.createElement('span');
  label.textContent = text;
  el.append(dot, label);
  hintsEl.appendChild(el);
  while (hintsEl.children.length > 4) hintsEl.firstElementChild.remove();
  requestAnimationFrame(() => el.classList.add('show'));
  const ttl = kind === 'guess' ? 5200 : 4200;
  const timer = setTimeout(() => {
    hintTimers.delete(timer);
    el.classList.add('out');
    const rm = setTimeout(() => el.remove(), 420);
    hintTimers.add(rm);
  }, ttl);
  hintTimers.add(timer);
}

// ---------------------------------------------------------------------------
// Public info log — shared by the TV rail, the TV full-log overlay (click the
// Full log tab / press L) and the phone Log tab. Deaths + research by round,
// latest round first.
// ---------------------------------------------------------------------------

const PUBLIC_LOG_TAGS = { research: 'Research', death: 'Death', result: 'Result' };

function publicLogGroupsHTML(events) {
  const groups = publicInfoLog(events);
  if (!groups.length) return '';
  return groups
    .map((g) => {
      const head = g.final ? 'Final' : `Round ${g.round}`;
      const infected = typeof g.infectedCount === 'number' ? `<span class="pl-infected">${g.infectedCount} infected</span>` : '';
      const entries = g.entries
        .map(
          (e) => `<div class="pl-entry ${esc(e.tone || 'neutral')}">
            <span class="pl-tag">${esc(PUBLIC_LOG_TAGS[e.kind] || 'Info')}</span>
            <span class="pl-text">${esc(e.text)}</span>
          </div>`,
        )
        .join('');
      return `<div class="pl-group">
        <div class="pl-group-head"><span class="pl-round">${esc(head)}</span>${infected}</div>
        ${entries}
      </div>`;
    })
    .join('');
}

function renderPublicLogOverlay() {
  if (!publogEl || !payload?.view) return;
  const groupsHtml = publicLogGroupsHTML(payload.view.events || []);
  publogEl.innerHTML = `<div class="publog-panel">
    <div class="publog-top">
      <div>
        <div class="slide-kicker">THE VIRUS GAME · PUBLIC INFO</div>
        <h2 class="publog-full-title">Public log</h2>
        <p class="publog-full-sub">Deaths and cure-research results, grouped by round · latest round first</p>
      </div>
      <button type="button" class="publog-close" data-close-publog aria-label="Close public log">✕ Close</button>
    </div>
    <div class="publog-full-body" tabindex="0" role="region" aria-label="Public log entries, latest round first">${
      groupsHtml
        ? `<div class="publog-full-grid">${groupsHtml}</div>`
        : '<div class="dash-empty">No public events yet — deaths and research results appear here after each round.</div>'
    }</div>
    <div class="publog-foot"><span>Same public info log as every phone · <kbd>L</kbd> toggle · <kbd>Esc</kbd> close</span></div>
  </div>`;
}

function openPublicLog() {
  if (!publogEl || !payload?.view) return;
  publogOpen = true;
  renderPublicLogOverlay();
  publogEl.classList.add('show');
}

function closePublicLog() {
  if (!publogOpen) return;
  publogOpen = false;
  if (publogEl) {
    publogEl.classList.remove('show');
    publogEl.innerHTML = '';
  }
}

function togglePublicLog() {
  if (publogOpen) closePublicLog();
  else openPublicLog();
}

// ---------------------------------------------------------------------------
// Reveal queue — one big card at a time
// ---------------------------------------------------------------------------

function showReveal(html, { tone = '', fx = '' } = {}) {
  if (!revealEl) return;
  revealEl.className = 'tv-reveal';
  if (tone) revealEl.dataset.tone = tone;
  else delete revealEl.dataset.tone;
  void revealEl.offsetWidth; // restart the slam/shake animation
  revealEl.className = `tv-reveal show${fx === 'shake' ? ' is-shake' : ''}`;
  revealEl.innerHTML = `<div class="rv-wrap">${html}<div class="rv-skip">Tap or press Space to continue</div></div>`;
}

function hideReveal() {
  if (!revealEl) return;
  revealEl.className = 'tv-reveal';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = '';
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
    console.error('[tv] reveal failed', err);
  } finally {
    queueRunning = false;
  }
  if (!root || !payload) return;
  if (payload.room?.phase === 'ended') {
    if (!showingResult) showResult(true);
  } else {
    hideReveal();
    renderDashboard();
    if (phase === 'playing') swapScene('game');
  }
}

async function handleEvent(ev) {
  lastTickSec = null;
  if (ev.type === 'round_started') {
    sound.playStageSlam();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: ev.round === 1 ? 'THE VIRUS GAME · LIVE' : 'THE CLOCK IS RUNNING',
        title: `ROUND ${ev.round}`,
        sub: ev.round === 1 ? 'Read your secret role card. Then start talking.' : 'Act in secret on your phone. Watch this TV.',
      }),
      { tone: 'spot' },
    );
    if (ev.round === 1) {
      await wait(1900);
      showReveal(
        bigReveal({
          tone: 'mint',
          kicker: 'ROUND 1 · YOUR PHONE IS PRIVATE',
          title: 'READ YOUR CARD',
          sub: 'Your number is public. Your role is not. Check your abilities — some are once per game.',
        }),
        { tone: 'mint' },
      );
      await wait(2100);
      return;
    }
    await wait(1600);
    return;
  }
  if (ev.type === 'round_ended') {
    sound.playStageSlam();
    showReveal(
      bigReveal({
        tone: 'sky',
        kicker: 'ROUND COMPLETE',
        title: `ROUND ${ev.round} OVER`,
        sub: 'The clock has stopped. Here is what the night did.',
      }),
      { tone: 'sky' },
    );
    await wait(1500);
    await revealCure(ev);
    if (ev.completed) return;
    if (ev.virusDeaths && ev.virusDeaths.length) {
      for (const d of ev.virusDeaths) {
        showReveal(deathCard(d, 'virus'), { tone: 'flame', fx: 'shake' });
        sound.playElimination('virus');
        await wait(3600);
      }
    } else {
      sound.playStinger(false);
      showReveal(
        bigReveal({
          tone: 'plain',
          kicker: 'THE VIRUS',
          title: 'NO ONE FELL',
          sub: 'Nobody died from the virus this round.',
        }),
        { tone: 'plain' },
      );
      await wait(1300);
    }
    showReveal(infectedCard(ev.infectedCount), { tone: 'flame' });
    sound.playInfected(ev.infectedCount);
    await wait(1900);
    if (ev.nextRound) {
      showReveal(
        bigReveal({
          tone: 'spot',
          kicker: 'STAND BY',
          title: 'WAITING FOR HOST',
          sub: `Round ${ev.nextRound} starts when the host says so.`,
          foot: 'Actions do not count while the clock is stopped',
        }),
        { tone: 'spot' },
      );
      await wait(1500);
    }
    return;
  }
  if (ev.type === 'death') {
    for (const d of ev.deaths || []) {
      showReveal(deathCard(d, 'shot'), { tone: 'flame', fx: 'shake' });
      sound.playElimination('shot');
      await wait(3600);
    }
    return;
  }
  if (ev.type === 'game_over') {
    sound.playAlert();
    await wait(500);
  }
}

async function revealCure(ev) {
  const p = ev.cureProgress || 0;
  const pips = `<div class="br-pips"><span class="br-pip ${p >= 1 ? 'on' : ''}"></span><span class="br-pip ${p >= 2 ? 'on' : ''}"></span></div>`;
  if (ev.completed) {
    showReveal(
      bigReveal({
        tone: 'mint',
        kicker: 'CURE RESEARCH',
        title: 'CURE COMPLETE',
        extra: `<div class="rv-cure-row">${pips}<span class="rv-cure-count">2 / 2</span></div>`,
        sub: 'The Citizens win the game.',
      }),
      { tone: 'mint' },
    );
    sound.playCure(true, true);
    sound.playCheckpoint();
    await wait(2700);
    return;
  }
  if (ev.progressed) {
    showReveal(
      bigReveal({
        tone: 'mint',
        kicker: 'CURE RESEARCH',
        title: 'PROGRESS',
        extra: `<div class="rv-cure-row">${pips}<span class="rv-cure-count">${p} / 2</span></div>`,
        sub: 'One more successful mission wins the game for the Citizens.',
      }),
      { tone: 'mint' },
    );
    sound.playCure(true, false);
    await wait(2100);
    return;
  }
  showReveal(
    bigReveal({
      tone: 'plain',
      kicker: 'CURE RESEARCH',
      title: 'NO PROGRESS',
      extra: `<div class="rv-cure-row">${pips}<span class="rv-cure-count">${p} / 2</span></div>`,
      sub: 'The mission missed the antibody holder.',
    }),
    { tone: 'plain' },
  );
  sound.playCure(false, false);
  await wait(1700);
}

function deathCard(d, kind) {
  const m = ROLE_META[d.role] || ROLE_META.citizen;
  const isVirus = kind === 'virus';
  return bigReveal({
    tone: 'flame',
    fx: 'shake',
    kicker: isVirus ? 'THE VIRUS CLAIMED THEM' : 'ELIMINATED',
    tag: `ROUND ${payload?.view?.round ?? ''}`,
    title: isVirus ? 'DEAD BY THE VIRUS' : 'ELIMINATED',
    number: `#${d.number}`,
    name: d.name,
    role: { name: m.name, color: m.color, teamLabel: m.teamLabel, icon: m.icon },
    sub: isVirus ? 'The virus reached them at the top of the round.' : 'They are out of the game — immediately.',
    foot: 'Their character is now public · the room has been told',
  });
}

function infectedCard(count) {
  return bigReveal({
    tone: 'flame',
    kicker: 'INFECTED RIGHT NOW',
    tag: 'NAMES STAY SECRET',
    title: `${count ?? 0} INFECTED`,
    sub: 'That is the total count of carriers. The TV never names them.',
  });
}

// ---------------------------------------------------------------------------
// Result screen — the verdict, then everyone's role card
// ---------------------------------------------------------------------------

function showResult(withSound) {
  if (!revealEl || !payload) return;
  const res = payload.view?.result;
  if (!res) return;
  closePublicLog();
  clearHints();
  showingResult = true;
  swapScene('result');
  cancelReveal();
  revealEl.className = 'tv-reveal show result';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = resultHTML(res);
  if (withSound) sound.playWin(res.winner);
}

function resultHTML(res) {
  const winnerCitizens = res.winner === 'citizens';
  const rows = res.players
    .slice()
    .sort((a, b) => b.points - a.points || a.number - b.number)
    .map((p) => {
      const m = ROLE_META[p.role] || ROLE_META.citizen;
      const keeper = res.secretBonus?.recipients?.includes(p.id);
      return `<div class="tvr-row ${p.alive ? '' : 'dead'} ${keeper ? 'keeper' : ''}" style="--rc:${m.color}">
        <span class="tvr-num">${p.number}</span>
        <span class="tvr-ico" aria-hidden="true">${m.icon}</span>
        <span class="tvr-who">
          <b>${esc(p.name)}</b>
          <span>${esc(m.name)}${p.antibody ? ' · <em class="tvr-ab">antibody</em>' : ''}${p.alive ? '' : ` · died R${p.deathRound ?? '?'}`}</span>
        </span>
        <span class="tvr-pts"><b>${p.points > 0 ? '+' : ''}${p.points}</b><small>PT${Math.abs(p.points) === 1 ? '' : 'S'}</small>${keeper ? `<em class="tvr-keeper">+3</em>` : ''}</span>
      </div>`;
    })
    .join('');
  const totalTerrorists = res.win?.terrorists?.total ?? res.win?.terrorists?.dead?.length ?? 2;
  const reasonText =
    res.reason === 'cure'
      ? 'The cure was developed'
      : res.reason === 'terrorists_dead'
        ? totalTerrorists === 1
          ? 'The Terrorist was eliminated'
          : totalTerrorists === 2
            ? 'Both Terrorists were eliminated'
            : `All ${totalTerrorists} Terrorists were eliminated`
        : res.reason === 'citizens_dead'
          ? 'All citizens were eliminated'
          : res.reason === 'round_limit'
            ? winnerCitizens
              ? 'Round 7 ended with no Terrorist alive'
              : 'Round 7 ended with a Terrorist still alive'
            : 'Everyone except the antibody holder was eliminated';
  const guesses = res.guesses || [];
  const sb = res.secretBonus;
  const guessLine = guesses.length
    ? `Sealed guesses: ${guesses.filter((g) => g.correct).length} of ${guesses.length} right`
    : 'No sealed role guesses this game';
  const keepers = (sb?.recipients || [])
    .map((id) => res.players.find((p) => p.id === id))
    .filter(Boolean)
    .map((p) => `#${p.number} ${esc(p.name)}`)
    .join(' · ');
  const why = winExplanation(res);
  const whyRows = why.rows
    .slice(0, 4)
    .map(
      (r) => `<li class="tvr-why-row tone-${esc(r.tone)}">
        <span class="tvr-why-label">${esc(r.label)}</span>
        <span class="tvr-why-text">${esc(r.text)}</span>
      </li>`,
    )
    .join('');
  return `<div class="tv-result-wrap">
    ${winnerCitizens ? confetti(40) : ''}
    <div class="tv-result ${res.winner}">
      <header class="tvr-head ${res.winner}">
        <div class="tvr-kicker">GAME OVER · ROUND ${res.round} · ${esc(reasonText)}</div>
        <h1>${winnerCitizens ? 'CITIZENS WIN' : 'TERRORISTS WIN'}</h1>
      </header>
      <section class="tvr-why ${esc(res.winner)}" aria-label="How the win happened">
        <div class="tvr-why-top">
          <span class="tvr-why-kicker">HOW THE WIN HAPPENED</span>
          <h2 class="tvr-why-headline">${esc(why.headline)}</h2>
        </div>
        <ul class="tvr-why-rows">${whyRows}</ul>
      </section>
      <div class="tvr-grid">${rows}</div>
      <div class="tvr-notes">
        <span>${esc(guessLine)}</span>
        <span>Secret Keeper bonus +${sb?.points ?? 0}: ${keepers || '—'}</span>
        <span>Host: press “Play again” or “Finish game” to return everyone to the lobby.</span>
      </div>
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
  const slides = tvSlides(roleTableForClient(payload.room.playerCount));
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
  if (k === 'l' || k === 'L') {
    if (!rulesOpen) togglePublicLog();
    return;
  }
  if (publogOpen) {
    if (k === 'Escape') {
      e.preventDefault();
      closePublicLog();
    }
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
    if (waitResolve) {
      e.preventDefault();
      waitResolve();
    }
  }
}

function toggleMute() {
  if (!sound) return;
  const muted = sound.toggleMute();
  const btn = cornerEl?.querySelector('[data-tv-btn="sound"]');
  if (btn) btn.textContent = muted ? '🔇' : '🔊';
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}

// ---------------------------------------------------------------------------
// Ticker & background particles
// ---------------------------------------------------------------------------

function tick() {
  if (!root) return;
  if (stage) tickCountdowns(stage, skew);
  if (revealEl) tickCountdowns(revealEl, skew);

  const v = payload?.view;
  if (!v || v.phase !== 'playing' || showingResult || queueRunning || revealEl?.classList.contains('show')) {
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
  if (sec <= 10 && sec > 0) {
    if (sec !== lastTickSec) {
      lastTickSec = sec;
      sound.playTick();
    }
  } else {
    lastTickSec = null;
  }
}

function initParticles(canvas) {
  if (!canvas) return () => {};
  const g = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const resize = () => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.max(1, Math.floor(w * dpr));
    canvas.height = Math.max(1, Math.floor(h * dpr));
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  window.addEventListener('resize', resize);
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const palette = ['154,140,255', '243,245,249', '96,165,250', '120,130,155'];
  const parts = Array.from({ length: 44 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1 + Math.random() * 3,
    sp: 0.004 + Math.random() * 0.01,
    ph: Math.random() * Math.PI * 2,
    c: palette[Math.floor(Math.random() * palette.length)],
    star: Math.random() < 0.3,
  }));
  let raf = 0;
  let alive = true;
  const draw = (t) => {
    if (!alive || !canvas.isConnected) {
      alive = false;
      return;
    }
    g.clearRect(0, 0, w, h);
    for (const p of parts) {
      if (!reduced) {
        p.y -= p.sp / 60 * 3;
        if (p.y < -0.05) {
          p.y = 1.05;
          p.x = Math.random();
        }
      }
      const x = (p.x + Math.sin(t / 3800 + p.ph) * 0.02) * w;
      const y = p.y * h;
      const a = 0.06 + 0.12 * (0.5 + 0.5 * Math.sin(t / 1400 + p.ph));
      g.fillStyle = `rgba(${p.c},${a})`;
      if (p.star) {
        g.beginPath();
        g.arc(x, y, p.r * 0.5, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillRect(x, y, p.r * 1.1, p.r * 1.1);
      }
    }
    raf = requestAnimationFrame(draw);
  };
  raf = requestAnimationFrame(draw);
  return () => {
    alive = false;
    cancelAnimationFrame(raf);
    window.removeEventListener('resize', resize);
  };
}

// Used by the platform TV waiting room (before a game starts) for the rules carousel.
export function waitingSlides({ memberCount = 10 } = {}) {
  return tvSlides(roleTableForClient(Math.max(6, Math.min(12, Number(memberCount) || 10))));
}

// Pre-game briefing guide on the TV (phase 'briefing'): the same detailed
// how-to-play slides the lobby plays, sized to the current player count.
export function briefingSlides({ memberCount = 10 } = {}) {
  return waitingSlides({ memberCount });
}

export default { mount, update, unmount, waitingSlides, briefingSlides };
