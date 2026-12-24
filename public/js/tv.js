// Platform TV shell: enter session code → session waiting room (join QR, members,
// leaderboard, game rules slides) → mount the active game's TV module for play.
import { detectBase, makeSocket, emitAck } from '/js/shared/conn.js';
import { esc } from '/js/shared/util.js';
import { TvSound } from '/js/tv-sound.js';

const root = document.getElementById('tv');
const sound = new TvSound();
window.__dpSound = sound;

let base = '';
let socket = null;
let payload = null;
let phase = null; // 'waiting' | 'dealing' | 'playing' | 'ended'
let attachedCode = (new URLSearchParams(location.search).get('code') || localStorage.getItem('dp_tv_code') || '').toUpperCase();
let currentScreen = ''; // 'landing' | 'waiting' | 'game'

let landingEl = null;
let waitingEl = null;
let gameLayerEl = null;
let cornerEl = null;
let hintEl = null;

let slides = [];
let slideIndex = 0;
let slideTimer = null;
let slideKey = '';
let prevMembers = new Set();
let prevSessionId = null;
let finalKey = '';

let gameMod = null;
let gameModId = null;
let gameMounted = false;
let gameMountEl = null;
let mountedMod = null;
let mountedGameId = null;
let modPromises = new Map();
const cssPromises = new Map();

let particles = null;
let keyHandler = null;
let unlockHandler = null;

boot();

// ---------------------------------------------------------------------------
// Boot & socket
// ---------------------------------------------------------------------------

async function boot() {
  base = await detectBase();
  buildSkeleton();
  wireChrome();
  socket = makeSocket(base, 'tv');
  wireSocket();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
  if (!attachedCode) showLanding();
}

function buildSkeleton() {
  root.innerHTML = `
    <canvas class="tv-bg" aria-hidden="true"></canvas>
    <div class="tv-layer" id="tv-landing"></div>
    <div class="tv-layer" id="tv-waiting" hidden></div>
    <div class="tv-layer tv-game-layer" id="tv-game-layer" hidden></div>
    <div class="tv-corner">
      <button type="button" data-tv-btn="sound" title="Mute / unmute (M)">🔊</button>
      <button type="button" data-tv-btn="fullscreen" title="Fullscreen (F)">⛶</button>
      <button type="button" data-tv-btn="leave" class="tv-close-btn" title="Change session" hidden>✕</button>
    </div>
    <div class="tv-sound-hint" id="tv-sound-hint">🔊 Click anywhere to enable sound</div>`;
  landingEl = root.querySelector('#tv-landing');
  waitingEl = root.querySelector('#tv-waiting');
  gameLayerEl = root.querySelector('#tv-game-layer');
  cornerEl = root.querySelector('.tv-corner');
  hintEl = root.querySelector('#tv-sound-hint');
  particles = initParticles(root.querySelector('.tv-bg'));
}

function wireChrome() {
  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tv-btn]');
    if (!btn) return;
    if (sound.ctx) sound.playClick();
    const action = btn.dataset.tvBtn;
    if (action === 'sound') toggleMute();
    else if (action === 'fullscreen') toggleFullscreen();
    else if (action === 'leave') detachToLanding('');
  });

  unlockHandler = () => {
    sound.init();
    sound.unlock();
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound.ctx) hintEl.classList.add('hidden');

  keyHandler = (e) => {
    if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
    if (currentScreen === 'game') return; // the game module handles its own keys (R/M/F/arrows)
    const k = e.key;
    if (k === 'm' || k === 'M') toggleMute();
    else if (k === 'f' || k === 'F') toggleFullscreen();
    else if (currentScreen === 'waiting' && (k === 'ArrowRight' || k === 'ArrowLeft')) {
      slideIndex += k === 'ArrowRight' ? 1 : -1;
      updateSlideBox();
    }
  };
  window.addEventListener('keydown', keyHandler);
}

function toggleMute() {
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

function wireSocket() {
  socket.on('connect', () => {
    if (attachedCode) doAttach(attachedCode, true);
  });
  socket.on('tv:state', (p) => onTvState(p));
  socket.on('tv:session_closed', (d) => {
    detachToLanding(d?.reason || 'The session was closed.');
  });
  socket.on('connect_error', () => {
    if (currentScreen === 'landing') showLanding('Cannot reach the game server. Check the connection.');
  });
}

async function doAttach(code, silent = false) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (!clean) return { ok: false, error: 'Enter the session code.' };
  const ack = await emitAck(socket, 'tv:attach', { code: clean });
  if (!ack.ok) {
    attachedCode = '';
    localStorage.removeItem('dp_tv_code');
    if (!silent) showLanding(ack.error || 'Session not found.');
    else showLanding('');
    return ack;
  }
  attachedCode = clean;
  localStorage.setItem('dp_tv_code', clean);
  return ack;
}

function detachToLanding(message) {
  attachedCode = '';
  localStorage.removeItem('dp_tv_code');
  payload = null;
  phase = null;
  unmountGame();
  stopSlides();
  sound.scene('none');
  socket.disconnect();
  socket.connect();
  showLanding(message || '');
}

// ---------------------------------------------------------------------------
// Screens: landing
// ---------------------------------------------------------------------------

function showLanding(message = '') {
  currentScreen = 'landing';
  unmountGame();
  stopSlides();
  landingEl.hidden = false;
  waitingEl.hidden = true;
  gameLayerEl.hidden = true;
  root.classList.remove('in-game');
  setLeaveVisible(false);
  const prefill = attachedCode || new URLSearchParams(location.search).get('code') || '';
  landingEl.innerHTML = `
    <div class="tv-landing">
      <div class="tl-inner">
        <header class="tl-head">
          <div class="eyebrow">FRIENDSHIP GAMES</div>
          <h1>Friendship <em>Games</em></h1>
          <p>This is the TV screen. The host creates a session at <code>/host</code>; enter the session code below to show the join QR, rules, and live game announcements.</p>
        </header>
        <form id="tv-code-form" class="tv-code-card" autocomplete="off">
          <label class="eyebrow" for="tv-code-input">Session code</label>
          <input id="tv-code-input" maxlength="6" placeholder="ABCD" autocapitalize="characters" spellcheck="false" value="${esc(prefill)}" required>
          <button class="btn primary big" type="submit">Connect this TV</button>
          <p class="form-error" id="tv-code-error" ${message ? '' : 'hidden'}>${esc(message)}</p>
        </form>
        <footer class="tl-foot">
          <span>🎙️ Host: open <code>/host</code> on your phone or laptop and create a session.</span>
          <span>📱 Players join at the phone app with the session code or QR.</span>
          <span>🔊 Click once anywhere to enable sound.</span>
        </footer>
      </div>
    </div>`;
  const form = landingEl.querySelector('#tv-code-form');
  const input = landingEl.querySelector('#tv-code-input');
  input.addEventListener('input', () => {
    input.value = input.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    sound.init();
    sound.unlock();
    const errEl = landingEl.querySelector('#tv-code-error');
    const btn = form.querySelector('button[type="submit"]');
    btn.disabled = true;
    const code = input.value.trim().toUpperCase();
    const ack = await emitAck(socket, 'tv:attach', { code });
    btn.disabled = false;
    if (!ack.ok) {
      errEl.textContent = ack.error || 'Session not found.';
      errEl.hidden = false;
      return;
    }
    attachedCode = code;
    localStorage.setItem('dp_tv_code', code);
  });
  if (!prefill) input.focus();
}

// ---------------------------------------------------------------------------
// Screens: session waiting room
// ---------------------------------------------------------------------------

function onTvState(p) {
  payload = p;
  phase = p.phase;
  if (p.phase === 'waiting') {
    finalKey = '';
    unmountGame();
    showWaiting();
  } else if (p.phase === 'final') {
    unmountGame();
    stopSlides();
    showFinal(p);
  } else {
    showGame(p);
  }
}

function showFinal(p) {
  const s = p.session;
  const ranking = p.finalRanking || [];
  const winners = ranking.filter((r) => r.rank === 1);
  const winnerNames = winners.map((w) => w.name).join(' & ') || '—';
  const topPts = winners[0]?.points ?? 0;
  const key = `${s.code}:${p.finalizedAt || 0}`;
  const first = key !== finalKey;
  finalKey = key;

  currentScreen = 'final';
  root.classList.remove('in-game');
  landingEl.hidden = true;
  gameLayerEl.hidden = true;
  waitingEl.hidden = false;
  setLeaveVisible(true);

  if (first) {
    sound.scene('result');
    sound.playWin('citizens');
  }
  waitingEl.innerHTML = `
    <div class="tv-final">
      <header class="tvf-head">
        <div class="eyebrow">FRIENDSHIP GAMES · ${esc(s.name)} · SESSION ${esc(s.code)}</div>
        <h1 class="tvf-title">FINAL STANDINGS</h1>
      </header>
      <section class="tvf-hero">
        <div class="tvf-crown" aria-hidden="true">♛</div>
        <div class="tvf-winner">${esc(winnerNames)}</div>
        <div class="tvf-winner-sub">${winners.length === 1 ? 'wins' : 'tie for first'} with <b>${esc(String(topPts))}</b> point${Math.abs(Number(topPts)) === 1 ? '' : 's'}</div>
      </section>
      <section class="tvf-rows ${ranking.length > 8 ? 'dense' : ''}">
        ${ranking
          .map(
            (r, i) => `<div class="tvf-row ${r.rank === 1 ? 'champ' : ''}" style="--i:${i}">
              <span class="tvf-rank">${r.rank}</span>
              <span class="tvf-name">${esc(r.name)}</span>
              <span class="tvf-games">${r.gamesPlayed || 0} game${(r.gamesPlayed || 0) === 1 ? '' : 's'}</span>
              <b class="tvf-pts">${r.points}</b>
            </div>`,
          )
          .join('')}
      </section>
      <footer class="tvf-foot">Highest game-night score wins · the host can close the session now. Great game, everyone.</footer>
    </div>`;
}

function computeJoinUrl(session, joinUrls, publicUrl) {
  const code = session.code;
  if (publicUrl) return `${publicUrl.replace(/\/$/, '')}/play?session=${code}`;
  const h = location.hostname;
  if (h && h !== 'localhost' && h !== '127.0.0.1' && h !== '::1' && h !== '[::1]') {
    return `${location.origin}/play?session=${code}`;
  }
  if (joinUrls && joinUrls.length) return joinUrls[0];
  return `${location.origin}/play?session=${code}`;
}

function showWaiting() {
  const p = payload;
  if (!p) return;
  currentScreen = 'waiting';
  root.classList.remove('in-game');
  landingEl.hidden = true;
  gameLayerEl.hidden = true;
  waitingEl.hidden = false;
  setLeaveVisible(true);
  const muteBtn = cornerEl?.querySelector('[data-tv-btn="sound"]');
  if (muteBtn) muteBtn.textContent = sound.muted ? '🔇' : '🔊';

  const s = p.session;
  const gs = p.gameSetup;
  const joinUrl = computeJoinUrl(s, p.joinUrls, p.publicUrl);
  const members = s.members || [];

  // Join chime for new members (not on first render / session change)
  const names = new Set(members.map((m) => m.name));
  if (prevSessionId === s.code) {
    for (const n of names) if (!prevMembers.has(n)) sound.playJoin();
  }
  prevMembers = names;
  prevSessionId = s.code;
  if (sound.ctx || true) sound.scene('lobby');

  let status;
  if (!gs) status = 'Waiting for the host to choose a game…';
  else if (members.length < gs.minPlayers) status = `Waiting for ${gs.minPlayers - members.length} more player${gs.minPlayers - members.length === 1 ? '' : 's'} — ${gs.title} needs ${gs.minPlayers}–${gs.maxPlayers} players`;
  else if (members.length > gs.maxPlayers) status = `${members.length} players — over the ${gs.maxPlayers}-player limit. The host will trim the roster.`;
  else status = `Ready! Waiting for the host to start ${gs.title} from the host dashboard…`;

  waitingEl.innerHTML = `
    <div class="tw-root">
      <header class="ltv-head tw-head">
        <div class="ltv-brand">
          <span class="ltv-emblem">☠</span>
          <div>
            <div class="eyebrow">FRIENDSHIP GAMES · SESSION</div>
            <h1>${esc(s.name)}</h1>
          </div>
        </div>
        <div class="ltv-count">
          <b>${members.length}</b>
          <span>player${members.length === 1 ? '' : 's'} in session</span>
          <em>${gs ? esc(gs.title) : 'No game selected'}</em>
        </div>
      </header>
      <div class="ltv-grid tw-grid">
        <section class="ltv-join tw-join">
          <div class="ltv-kicker">JOIN THE SESSION</div>
          <div class="ltv-code">${esc(s.code)}</div>
          <div class="ltv-qr"><img src="${esc(base)}/api/qr?data=${encodeURIComponent(joinUrl)}&size=320" alt="QR code to join the session"></div>
          <div class="ltv-url">${esc(joinUrl.replace(/^https?:\/\//, ''))}</div>
          <ol class="ltv-steps">
            <li>Open the URL on your phone (or scan the QR)</li>
            <li>Enter your name — points are saved to your profile</li>
            <li>Wait for the host to start a game</li>
          </ol>
          <div class="ltv-players">
            ${
              members.length
                ? members
                    .map(
                      (m) =>
                        `<span class="ltv-player"><i>${m.points}</i>${esc(m.name)}</span>`,
                    )
                    .join('')
                : '<span class="ltv-waiting">Waiting for players to join…</span>'
            }
          </div>
          <div class="ltv-status">${esc(status)}</div>
        </section>
        <section class="ltv-slides tw-slides" id="ltv-slide-box"></section>
      </div>
      <footer class="tw-foot">
        <div class="tw-board">
          <span class="tw-foot-label">Tonight’s standings</span>
          ${
            (p.standings || [])
              .slice(0, 5)
              .map((u, i) => `<span class="tw-leader"><i>${u.rank ?? i + 1}</i>${esc(u.name)} <b>${u.points}</b></span>`)
              .join('') || '<span class="tw-foot-muted">No players yet</span>'
          }
        </div>
        <div class="tw-recent">${
          s.history && s.history.length
            ? `Last game: <b>${esc(s.history[0].title)}</b> — ${esc(
                s.history[0].winnerLabel ||
                  (s.history[0].winner === 'citizens' ? 'Citizens win' : s.history[0].winner === 'terrorists' ? 'Terrorists win' : 'complete'),
              )}`
            : `<span class="tw-foot-muted">No games finished yet</span>`
        }</div>
      </footer>
    </div>`;

  prepareSlides(p);
}

async function prepareSlides(p) {
  const gs = p.gameSetup;
  const memberCount = p.session.memberCount;
  const key = `${gs?.gameId || 'none'}:${p.session.code}`;
  if (key !== slideKey) {
    slideKey = key;
    slideIndex = 0;
  }
  if (!gs) {
    slides = [];
    updateSlideBox();
    return;
  }
  try {
    const mod = await ensureTvModule(gs.gameId);
    if (!payload || payload.phase !== 'waiting') return;
    slides = typeof mod?.waitingSlides === 'function' ? mod.waitingSlides({ memberCount }) : [];
  } catch {
    slides = [];
  }
  if (slideIndex >= slides.length) slideIndex = 0;
  updateSlideBox();
  startSlides();
}

function startSlides() {
  stopSlides();
  if (slides.length < 2) return;
  slideTimer = setInterval(() => {
    if (currentScreen !== 'waiting' || !slides.length) return;
    slideIndex = (slideIndex + 1) % slides.length;
    updateSlideBox();
  }, 11000);
}

function stopSlides() {
  if (slideTimer) {
    clearInterval(slideTimer);
    slideTimer = null;
  }
}

function updateSlideBox() {
  const box = waitingEl?.querySelector('#ltv-slide-box');
  if (!box) return;
  if (!slides.length) {
    box.innerHTML = `<div class="slide-card"><div class="slide-top"><div class="slide-kicker">GET READY</div></div><h2 class="slide-title">Waiting for the host</h2><div class="slide-body"><div class="slide-inner"><p class="tv-lead">Join on your phone, then watch this screen. The host starts the game from the host dashboard.</p></div></div></div>`;
    return;
  }
  slideIndex = ((slideIndex % slides.length) + slides.length) % slides.length;
  const s = slides[slideIndex];
  box.innerHTML = `
    <div class="slide-card" style="--slide-accent:${slideAccent(slideIndex)}">
      <div class="slide-top">
        <div class="slide-kicker">${esc(s.kicker)}</div>
        <div class="slide-num">${slideIndex + 1} / ${slides.length}</div>
      </div>
      <h2 class="slide-title">${esc(s.title)}</h2>
      <div class="slide-body"><div class="slide-inner">${s.html}</div></div>
      <div class="slide-dots">${slides.map((_, i) => `<span class="${i === slideIndex ? 'on' : ''}"></span>`).join('')}</div>
    </div>`;
}

function slideAccent(i) {
  const palette = ['#e5484d', '#e8b85a', '#e5484d', '#3ddc97', '#e8b85a', '#98a8ff', '#e8b85a', '#e5484d', '#d17cff', '#e8b85a'];
  return palette[i % palette.length];
}

function setLeaveVisible(show) {
  const btn = cornerEl?.querySelector('.tv-close-btn');
  if (btn) btn.hidden = !show;
}

// ---------------------------------------------------------------------------
// Game layer (delegates to the active game's TV module)
// ---------------------------------------------------------------------------

const gameCssPromises = new Map();
function loadCss(href) {
  if (!gameCssPromises.has(href)) {
    gameCssPromises.set(
      href,
      new Promise((resolve) => {
        const link = document.createElement('link');
        link.rel = 'stylesheet';
        link.href = href;
        link.onload = () => resolve();
        link.onerror = () => resolve();
        document.head.appendChild(link);
      }),
    );
  }
  return gameCssPromises.get(href);
}

function ensureTvModule(gameId) {
  if (gameMod && gameModId === gameId) return Promise.resolve(gameMod);
  let p = modPromises.get(gameId);
  if (!p) {
    p = Promise.all([import(`/games/${gameId}/tv.js`), loadCss(`/games/${gameId}/tv.css`)]).then(([m]) => m.default);
    modPromises.set(gameId, p);
  }
  // A TV can switch games between nights: always make the latest requested
  // module the active one so mounting checks compare against the right game.
  return p.then((mod) => {
    if (gameModId !== gameId) {
      gameMod = mod;
      gameModId = gameId;
    }
    return mod;
  });
}

async function showGame(p) {
  currentScreen = 'game';
  landingEl.hidden = true;
  waitingEl.hidden = true;
  gameLayerEl.hidden = false;
  root.classList.add('in-game');
  setLeaveVisible(false);
  stopSlides();

  const game = p.game;
  const mod = await ensureTvModule(game.gameId);
  if (!payload || payload.phase === 'waiting' || payload.phase === 'final') return; // state changed while loading

  if (!gameMounted || mountedGameId !== game.gameId || !gameMountEl) {
    if (gameMounted && mountedMod && typeof mountedMod.unmount === 'function') {
      try {
        mountedMod.unmount();
      } catch {}
    }
    gameLayerEl.innerHTML = '';
    gameMountEl = document.createElement('div');
    gameMountEl.className = 'tv-game-mount';
    gameLayerEl.appendChild(gameMountEl);
    mod.mount(gameMountEl, { sound, apiBase: base, closeRoom: () => {} });
    gameMounted = true;
    mountedMod = mod;
    mountedGameId = game.gameId;
  }
  mod.update({ room: game.room, view: game.view, serverNow: p.serverNow });
}

function unmountGame() {
  if (gameMounted && mountedMod && typeof mountedMod.unmount === 'function') {
    try {
      mountedMod.unmount();
    } catch {}
  }
  gameMounted = false;
  mountedMod = null;
  mountedGameId = null;
  gameMountEl = null;
  if (gameLayerEl) {
    gameLayerEl.innerHTML = '';
    gameLayerEl.hidden = true;
  }
  if (currentScreen !== 'game') sound.scene('lobby');
}

// ---------------------------------------------------------------------------
// Background particles (landing + waiting)
// ---------------------------------------------------------------------------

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
  const parts = Array.from({ length: 40 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1 + Math.random() * 3,
    sp: 0.002 + Math.random() * 0.007,
    ph: Math.random() * Math.PI * 2,
    red: Math.random() < 0.55,
  }));
  let raf = 0;
  let alive = true;
  const draw = (t) => {
    if (!alive) return;
    g.clearRect(0, 0, w, h);
    for (const p of parts) {
      p.y -= p.sp / 30;
      if (p.y < -0.05) p.y = 1.05;
      const x = (p.x + Math.sin(t / 4000 + p.ph) * 0.025) * w;
      const y = p.y * h;
      const a = 0.05 + 0.09 * (0.5 + 0.5 * Math.sin(t / 1500 + p.ph));
      if (p.red) {
        g.strokeStyle = `rgba(229,72,77,${a + 0.04})`;
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(x, y, p.r * 2, 0, Math.PI * 2);
        g.stroke();
      } else {
        g.fillStyle = `rgba(232,184,90,${a})`;
        g.beginPath();
        g.arc(x, y, p.r * 0.5, 0, Math.PI * 2);
        g.fill();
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
