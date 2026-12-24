// Phone shell: landing → join → lobby → (game module owns dealing/playing/ended).
// Identity is an HttpOnly cookie set by the server; there are no per-player URLs.
import { detectBase, makeSocket, apiPost } from '/js/shared/conn.js';
import { esc } from '/js/shared/util.js';

const app = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');

let base = '';
let socket = null;
let payload = null;
let clockSkew = 0;
let screenKey = ''; // 'landing' | 'lobby' | 'game'
let gameMod = null;
let gameModId = null;
let gameMounted = false;
let gameRoot = null;
let gameKey = null;
let landError = '';
let landName = '';
let landBusy = false;
let hostBusy = false;
let connectedOnce = false;

const params = new URLSearchParams(location.search);
let landCode = (params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

// ---------------------------------------------------------------------------
// Toast
// ---------------------------------------------------------------------------

function toast(message, kind = 'info') {
  if (!message) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  setTimeout(() => {
    el.classList.remove('show');
    setTimeout(() => el.remove(), 320);
  }, 3400);
}

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

boot();

async function boot() {
  base = await detectBase();
  socket = makeSocket(base);
  wireSocket();
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.register('/sw.js').catch(() => {});
  }
}

function wireSocket() {
  socket.on('connect', () => {
    connectedOnce = true;
  });
  socket.on('connect_error', () => {
    if (screenKey === 'landing' && !landBusy) {
      landError = 'Cannot reach the game server. Check your Wi-Fi and refresh the page.';
      renderLanding();
    }
  });
  socket.on('disconnect', () => {
    if (screenKey !== 'landing') toast('Connection lost — reconnecting…', 'error');
  });
  socket.on('no_session', () => {
    if (screenKey === 'landing') return; // already on landing
    leaveGameUi();
    landError = '';
    renderLanding();
  });
  socket.on('kicked', (msg) => {
    leaveGameUi();
    landError = msg || 'You were removed from the room.';
    renderLanding();
  });
  socket.on('state', (p) => {
    payload = p;
    clockSkew = p.serverNow - Date.now();
    if (p.room.phase === 'lobby') {
      if (screenKey === 'game') teardownGameUi();
      screenKey = 'lobby';
      renderLobby();
    } else {
      enterGameUi(p);
    }
  });
}

function reconnectSocket() {
  payload = null;
  socket.disconnect();
  socket.connect();
}

function teardownGameUi() {
  if (gameMod && typeof gameMod.unmount === 'function') {
    try { gameMod.unmount(); } catch {}
  }
  if (gameMod && typeof gameMod.closeOverlays === 'function') {
    try { gameMod.closeOverlays(); } catch {}
  }
  gameMod = null;
  gameModId = null;
  gameMounted = false;
  gameRoot = null;
  gameKey = null;
  screenKey = '';
  app.replaceChildren();
}

function leaveGameUi() {
  teardownGameUi();
  payload = null;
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

async function ensureGame(gameId) {
  if (gameMod && gameModId === gameId) return gameMod;
  const [m] = await Promise.all([
    import(`/games/${gameId}/player.js`),
    loadGameCss(`/games/${gameId}/player.css`),
  ]);
  if (!gameMod || gameModId !== gameId) {
    gameMod = m.default;
    gameModId = gameId;
  }
  return gameMod;
}

const gameCtx = {
  send: (action, extra) => emitAck('action', { ...action, ...(extra || {}) }),
  host: (action) => emitAck('host', action),
  draw: () => emitAck('draw'),
  leave: async () => {
    await apiPost(base, '/leave', {});
    landError = '';
    leaveGameUi();
    renderLanding();
    reconnectSocket();
  },
  toast,
  haptic: (pattern) => {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {}
  },
  formatTime: (ms) => ms,
};

function emitAck(event, data) {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) {
      resolve({ ok: false, error: 'You are offline. Wait for the connection to come back.' });
      return;
    }
    const cb = (err, res) => {
      if (err) resolve({ ok: false, error: 'The server did not respond. Try again.' });
      else resolve(res || { ok: false, error: 'No response from the server.' });
    };
    if (data === undefined) socket.timeout(6000).emit(event, cb);
    else socket.timeout(6000).emit(event, data, cb);
  });
}

// ---------------------------------------------------------------------------
// Landing
// ---------------------------------------------------------------------------

function renderLanding() {
  screenKey = 'landing';
  document.body.dataset.screen = 'landing';
  app.innerHTML = `
    <main class="landing">
      <div class="landing-orbs" aria-hidden="true"><span></span><span></span><span></span></div>
      <header class="landing-brand">
        <div class="eyebrow">THE DEVIL'S PLAN · PARTY EDITION</div>
        <h1 class="display">The Virus<br><em>Game</em></h1>
        <p class="tagline">A game of whispers, numbers, and infection.</p>
      </header>
      <form id="join-form" class="card join-card" autocomplete="off">
        <h2>Join the room</h2>
        <p class="muted">Enter the room code shown on the TV — or just scan the QR code on the TV.</p>
        <label class="field">Room code
          <input id="code-input" name="code" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="4" placeholder="ABCD" value="${esc(landCode)}" required>
        </label>
        <label class="field">Your name
          <input id="name-input" name="name" maxlength="24" placeholder="e.g. Maya" value="${esc(landName)}" required>
        </label>
        <p id="join-error" class="form-error" ${landError ? '' : 'hidden'}>${esc(landError)}</p>
        <button class="btn primary big" id="join-btn" type="submit" ${landBusy ? 'disabled' : ''}>${landBusy ? 'Joining…' : 'Join the room'}</button>
        <p class="hint">This page is your private player console. No install needed — add it to your home screen if you like.</p>
      </form>
      <footer class="landing-foot">
        <span>📺 On the TV? Open <code>/tv</code> on the laptop connected to the TV.</span>
        <span>👥 8–12 players · no in-app chat · phones + one TV screen</span>
      </footer>
    </main>`;
  const form = document.getElementById('join-form');
  const codeInput = document.getElementById('code-input');
  const nameInput = document.getElementById('name-input');
  if (landCode && !landName) nameInput.focus();
  else if (!landCode) codeInput.focus();
  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 4);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (landBusy) return;
    const code = codeInput.value.trim().toUpperCase();
    const name = nameInput.value.trim();
    landCode = code;
    landName = name;
    const errEl = document.getElementById('join-error');
    const showErr = (msg) => {
      landError = msg;
      errEl.textContent = msg;
      errEl.hidden = false;
    };
    if (!code) return showErr('Enter the room code from the TV.');
    if (!name) return showErr('Enter your name.');
    landBusy = true;
    landError = '';
    const btn = document.getElementById('join-btn');
    btn.disabled = true;
    btn.textContent = 'Joining…';
    const res = await apiPost(base, '/join', { code, name });
    landBusy = false;
    if (!res.ok) {
      showErr(res.error || 'Could not join. Check the code and try again.');
      btn.disabled = false;
      btn.textContent = 'Join the room';
      return;
    }
    reconnectSocket();
  });
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------

function renderLobby() {
  if (!payload) return;
  document.body.dataset.screen = 'lobby';
  const { room } = payload;
  const isHost = room.you.isHost;
  const n = room.playerCount;
  const players = room.players;
  const hostName = players.find((p) => p.isHost)?.name || 'the host';
  const opts = (room.optionDefs || [])
    .map((def) => {
      if (def.type !== 'select') return '';
      return `<label class="field">${esc(def.label)}
        <select data-option="${esc(def.key)}" ${isHost ? '' : 'disabled'}>
          ${def.choices.map((c) => `<option value="${c.value}" ${Number(room.options[def.key]) === Number(c.value) ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
        </select>
      </label>`;
    })
    .join('');
  const empties = Math.max(0, room.minPlayers - n);
  app.innerHTML = `
    <div class="lobby-screen">
      <header class="topbar">
        <div class="brand-mini">☠ Devil's Plan Party</div>
        <div class="room-chip">ROOM <b>${esc(room.code)}</b></div>
      </header>
      <main class="lobby-main">
        <div class="lobby-hero">
          <div class="eyebrow">${esc(room.gameTitle || 'Game')}</div>
          <h1>${isHost ? 'You are the host' : `Hi ${esc(room.you.name)} — you're in!`}</h1>
          <p class="muted">${isHost ? 'Wait for 8–12 players, pick the round length, then start the game.' : `Waiting for ${esc(hostName)} to start the game.`}</p>
        </div>

        <section class="card">
          <div class="card-head">
            <h2>Players</h2>
            <span class="pill ${room.canStart ? 'ok' : ''}">${n} / ${room.minPlayers}–${room.maxPlayers}</span>
          </div>
          <div class="lobby-players">
            ${players
              .map(
                (p, i) => `
              <div class="lp-row ${p.isYou ? 'you' : ''}">
                <span class="lp-num">${i + 1}</span>
                <span class="lp-name">${esc(p.name)}${p.isYou ? ' <em>you</em>' : ''}</span>
                ${p.isHost ? '<span class="badge gold">Host</span>' : ''}
                ${isHost && !p.isYou ? `<button class="icon-btn danger" data-kick="${esc(p.id)}" aria-label="Remove ${esc(p.name)}">✕</button>` : ''}
              </div>`,
              )
              .join('')}
            ${Array.from({ length: empties })
              .map(() => '<div class="lp-row empty"><span class="lp-num">·</span><span class="lp-name">Waiting for a player…</span></div>')
              .join('')}
          </div>
        </section>

        ${
          isHost
            ? `<section class="card host-card">
                <h2>Host controls</h2>
                ${opts}
                <button class="btn primary big" id="start-btn" ${room.canStart && !hostBusy ? '' : 'disabled'}>${hostBusy ? 'Starting…' : 'Start Game — deal the cards'}</button>
                <p class="hint">${
                  room.canStart
                    ? 'Everyone will then tap their phone to draw a character card at the same time.'
                    : `You need at least ${room.minPlayers} players to start — ${room.minPlayers}–${room.maxPlayers} supported (${room.minPlayers - n} more to go).`
                }</p>
              </section>`
            : `<section class="card waiting-card">
                <div class="pulse-dot" aria-hidden="true"></div>
                <div>
                  <b>Waiting for ${esc(hostName)}…</b>
                  <p class="muted">Read the rules while you wait — tap “Rules &amp; how to play”.</p>
                </div>
              </section>`
        }

        <div class="lobby-actions">
          <button class="btn ghost" id="rules-btn">📖 Rules &amp; how to play</button>
          <button class="btn ghost subtle" id="leave-btn">Leave room</button>
        </div>
        <p class="footnote">Keep this page open. Refreshing is safe — your seat comes back automatically.</p>
      </main>
    </div>`;

  app.querySelectorAll('[data-option]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const res = await emitAck('host', { type: 'setOption', key: sel.dataset.option, value: Number(sel.value) });
      if (!res.ok) toast(res.error || 'Could not change that setting.', 'error');
    });
  });
  app.querySelectorAll('[data-kick]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const row = btn.closest('.lp-row');
      const name = row?.querySelector('.lp-name')?.textContent?.replace('you', '').trim() || 'this player';
      if (!window.confirm(`Remove ${name} from the room?`)) return;
      const res = await emitAck('host', { type: 'removePlayer', playerId: btn.dataset.kick });
      if (!res.ok) toast(res.error || 'Could not remove that player.', 'error');
    });
  });
  const startBtn = document.getElementById('start-btn');
  if (startBtn) {
    startBtn.addEventListener('click', async () => {
      if (hostBusy) return;
      hostBusy = true;
      startBtn.disabled = true;
      startBtn.textContent = 'Dealing…';
      const res = await emitAck('host', { type: 'start' });
      hostBusy = false;
      if (!res.ok) {
        toast(res.error || 'Could not start the game.', 'error');
        if (payload) renderLobby();
      }
    });
  }
  document.getElementById('rules-btn').addEventListener('click', async () => {
    const mod = await ensureGame(room.gameId);
    if (mod && typeof mod.showRules === 'function') {
      mod.showRules({ roleTable: mod.roleTableForClient ? mod.roleTableForClient(n) : null, playersCount: n });
    }
  });
  document.getElementById('leave-btn').addEventListener('click', async () => {
    const res = await apiPost(base, '/leave', {});
    if (!res.ok) {
      toast(res.error || 'Could not leave right now.', 'error');
      return;
    }
    leaveGameUi();
    renderLanding();
    reconnectSocket();
  });
}

// ---------------------------------------------------------------------------
// Game (handled by the game module)
// ---------------------------------------------------------------------------

async function enterGameUi(p) {
  const code = p.room.code;
  if (screenKey !== 'game' || gameKey !== code) {
    // Fresh game entry
    if (gameMod && typeof gameMod.unmount === 'function') {
      try { gameMod.unmount(); } catch {}
    }
    if (gameMod && typeof gameMod.closeOverlays === 'function') {
      try { gameMod.closeOverlays(); } catch {}
    }
    gameMounted = false;
    gameMod = null;
    gameModId = null;
    gameRoot = document.createElement('div');
    gameRoot.className = 'game-root';
    app.replaceChildren(gameRoot);
    gameKey = code;
    screenKey = 'game';
    document.body.dataset.screen = 'game';
  }
  const mod = await ensureGame(p.room.gameId);
  if (screenKey !== 'game' || !gameRoot) return;
  if (!gameMounted) {
    mod.mount(gameRoot, gameCtx);
    gameMounted = true;
  }
  mod.update(payload, clockSkew);
}
