// TV shell (open on the laptop connected/mirrored to the TV): game picker → game module.
import { detectBase, makeSocket, apiPost } from '/js/shared/conn.js';
import { esc } from '/js/shared/util.js';
import { TvSound } from '/js/tv-sound.js';

const root = document.getElementById('tv');
const sound = new TvSound();
window.__dpSound = sound;

let base = '';
let socket = null;
let payload = null;
let mod = null;
let modGameId = null;
let modPromise = null;
let pendingGameId = null;

boot();

async function boot() {
  base = await detectBase();
  socket = makeSocket(base);
  wireSocket();

  const unlock = () => {
    sound.init();
    window.removeEventListener('pointerdown', unlock);
    window.removeEventListener('keydown', unlock);
  };
  window.addEventListener('pointerdown', unlock);
  window.addEventListener('keydown', unlock);

  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

function makeCtx() {
  return {
    sound,
    apiBase: base,
    closeRoom: async () => {
      const res = await apiPost(base, '/tv/close', {});
      if (!res.ok) {
        window.alert(res.error || 'The room cannot be closed right now.');
        return;
      }
      unmountMod();
      payload = null;
      socket.disconnect();
      socket.connect();
    },
  };
}

function unmountMod() {
  if (mod && typeof mod.unmount === 'function') {
    try {
      mod.unmount();
    } catch {}
  }
  mod = null;
  modGameId = null;
  modPromise = null;
  pendingGameId = null;
}

const gameCssPromises = new Map();
function loadGameCss(href) {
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

async function ensureMod(gameId) {
  if (mod && modGameId === gameId) return mod;
  if (modPromise && pendingGameId === gameId) return modPromise;
  pendingGameId = gameId;
  modPromise = Promise.all([
    import(`/games/${gameId}/tv.js`),
    loadGameCss(`/games/${gameId}/tv.css`),
  ]).then(([m]) => m.default);
  const m = await modPromise;
  if (pendingGameId === gameId && !mod) {
    mod = m;
    modGameId = gameId;
    modPromise = null;
    root.innerHTML = '';
    mod.mount(root, makeCtx());
  }
  return mod || m;
}

function wireSocket() {
  socket.on('tv:state', async (p) => {
    payload = p;
    try {
      const m = await ensureMod(p.room.gameId);
      if (payload && payload.room.gameId === p.room.gameId && mod === m) m.update(payload);
    } catch (err) {
      console.error('[tv] failed to load game module', err);
      root.innerHTML = '<div class="tv-error">Could not load the game screen. Refresh the page.</div>';
    }
  });
  socket.on('no_session', () => {
    unmountMod();
    payload = null;
    sound.scene('none');
    renderLanding();
  });
  socket.on('connect_error', () => {
    if (!payload && !mod) renderLanding(true);
  });
}

async function renderLanding(connIssue = false) {
  document.body.dataset.screen = 'landing';
  root.innerHTML = `
    <div class="tv-landing">
      <canvas class="tv-bg" aria-hidden="true"></canvas>
      <div class="tl-inner">
        <header class="tl-head">
          <div class="eyebrow">THE DEVIL'S PLAN · PARTY EDITION</div>
          <h1>Devil's Plan <em>Party</em></h1>
          <p>One TV screen. Everyone plays on their phone. Pick a game to open a room.</p>
        </header>
        <div id="tv-games" class="tv-games"><div class="tv-loading">Loading games…</div></div>
        <footer class="tl-foot">
          <span>💻 Open this page on the laptop connected to your TV, then press <kbd>F</kbd> for fullscreen.</span>
          <span>📱 Players join by scanning the QR code shown in the lobby.</span>
          <span>🔊 Sound needs one click anywhere on this page (browser rule).</span>
        </footer>
      </div>
    </div>`;

  landingParticles(root.querySelector('.tv-bg'));

  let games = [];
  try {
    const res = await fetch(`${base}/api/games`, { cache: 'no-store' });
    const json = await res.json();
    games = json.games || [];
  } catch {
    /* ignore */
  }
  const box = document.getElementById('tv-games');
  if (!box || payload || mod) return;
  if (!games.length) {
    box.innerHTML = `<div class="tv-error">${connIssue ? 'Cannot reach the game server. Is the room server running?' : 'No games found.'}</div>`;
    return;
  }
  box.innerHTML =
    games
      .map(
        (g) => `
    <button class="tv-game-card" data-game="${esc(g.id)}" style="--accent:${esc(g.accent || '#e5484d')}">
      <div class="tgc-art">☣</div>
      <div class="tgc-title">${esc(g.title)}</div>
      <div class="tgc-tag">${esc(g.tagline || '')}</div>
      <div class="tgc-desc">${esc(g.description || '')}</div>
      <div class="tgc-meta"><span>${esc(g.playersLabel || `${g.minPlayers}–${g.maxPlayers} players`)}</span><span>${esc(g.durationLabel || '')}</span></div>
      <div class="tgc-cta">Open TV Screen →</div>
    </button>`,
      )
      .join('') +
    `<div class="tv-game-card coming" aria-disabled="true">
      <div class="tgc-art">✦</div>
      <div class="tgc-title">More games coming soon</div>
      <div class="tgc-tag">The same TV + phone system powers every game.</div>
      <div class="tgc-desc">New games are added as modules — each brings its own rules, TV screen, and phone UI.</div>
      <div class="tgc-meta"><span>Extensible</span><span>Drop-in game modules</span></div>
      <div class="tgc-cta muted">Coming soon</div>
    </div>`;

  box.querySelectorAll('[data-game]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      sound.init();
      sound.unlock();
      sound.playClick();
      if (btn.dataset.busy) return;
      btn.dataset.busy = '1';
      btn.disabled = true;
      const res = await apiPost(base, '/tv/room', { gameId: btn.dataset.game });
      if (!res.ok) {
        delete btn.dataset.busy;
        btn.disabled = false;
        window.alert(res.error || 'Could not create the room. Try again.');
        return;
      }
      socket.disconnect();
      socket.connect();
    });
  });
}

function landingParticles(canvas) {
  if (!canvas) return;
  const g = canvas.getContext('2d');
  let w = 0;
  let h = 0;
  const dpr = Math.min(2, window.devicePixelRatio || 1);
  const resize = () => {
    w = canvas.clientWidth;
    h = canvas.clientHeight;
    canvas.width = Math.floor(w * dpr);
    canvas.height = Math.floor(h * dpr);
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
  };
  resize();
  const parts = Array.from({ length: 36 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1 + Math.random() * 3,
    sp: 0.002 + Math.random() * 0.007,
    ph: Math.random() * Math.PI * 2,
    red: Math.random() < 0.6,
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
      p.y -= p.sp / 30;
      if (p.y < -0.05) p.y = 1.05;
      const x = (p.x + Math.sin(t / 4000 + p.ph) * 0.025) * w;
      const y = p.y * h;
      const a = 0.06 + 0.1 * (0.5 + 0.5 * Math.sin(t / 1500 + p.ph));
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
  window.addEventListener('resize', resize);
  // stop if the landing is replaced
  const check = setInterval(() => {
    if (!canvas.isConnected) {
      alive = false;
      cancelAnimationFrame(raf);
      clearInterval(check);
      window.removeEventListener('resize', resize);
    }
  }, 800);
}
