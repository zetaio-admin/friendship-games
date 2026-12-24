// Phone shell: landing (join session) → session waiting room / spectator →
// game module (dealing / playing / ended) → session final ranking.
// Identity is the global dp_user cookie. Visual language: "Game Night Broadcast"
// (/css/kit.css + /css/app.css). Sound: /js/phone-sound.js (unlocked on first tap).
import { detectBase, makeSocket, apiPost, emitAck } from '/js/shared/conn.js';
import { esc } from '/js/shared/util.js';
import { confetti } from '/js/shared/reveal.js';
import { PhoneSound } from '/js/phone-sound.js';

const app = document.getElementById('app');
const toastRoot = document.getElementById('toast-root');
const sound = new PhoneSound();
window.__fgPhoneSound = sound;

let base = '';
let socket = null;
let payload = null;
let clockSkew = 0;
let screenKey = ''; // 'landing' | 'waiting' | 'spectator' | 'game' | 'final'
let gameMod = null;
let gameModId = null;
let gameMounted = false;
let gameRoot = null;
let gameKey = null;
let landError = '';
let landName = '';
let landBusy = false;
let finalSoundKey = '';

const params = new URLSearchParams(location.search);
let landCode = (params.get('session') || params.get('room') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);

// ---------------------------------------------------------------------------
// Sound unlock + shared sound toggle (delegated, works on every screen)
// ---------------------------------------------------------------------------

function unlockSound() {
  sound.unlock();
}
window.addEventListener('pointerdown', unlockSound, { passive: true });
window.addEventListener('keydown', unlockSound);

document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('[data-sound-toggle]');
  if (!btn) return;
  sound.unlock();
  const muted = sound.toggleMute();
  syncSoundButtons(muted);
  if (!muted) sound.playTap();
});

function syncSoundButtons(muted = sound.muted) {
  document.querySelectorAll('[data-sound-toggle]').forEach((b) => {
    b.textContent = muted ? '🔇' : '🔊';
    b.setAttribute('aria-pressed', muted ? 'true' : 'false');
    b.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    b.title = muted ? 'Unmute sound' : 'Mute sound';
  });
}

function soundToggleHTML() {
  return `<button type="button" class="snd-btn" data-sound-toggle aria-pressed="${sound.muted ? 'true' : 'false'}" aria-label="${sound.muted ? 'Unmute sound' : 'Mute sound'}" title="${sound.muted ? 'Unmute sound' : 'Mute sound'}">${sound.muted ? '🔇' : '🔊'}</button>`;
}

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
// Boot + socket
// ---------------------------------------------------------------------------

boot();

async function boot() {
  base = await detectBase();
  socket = makeSocket(base, 'player');
  wireSocket();
  if ('serviceWorker' in navigator) navigator.serviceWorker.register('/sw.js').catch(() => {});
}

function wireSocket() {
  socket.on('connect_error', () => {
    if (screenKey === 'landing' && !landBusy) {
      landError = 'Cannot reach the game server. Check your Wi-Fi and refresh the page.';
      renderLanding();
    }
  });
  socket.on('disconnect', () => {
    if (screenKey !== 'landing') toast('Connection lost — reconnecting…', 'error');
  });
  socket.on('player:no_session', () => {
    if (screenKey === 'landing') return;
    leaveToLanding('');
  });
  socket.on('session:kicked', (data) => {
    leaveToLanding(data?.message || 'You were removed from the session.');
  });
  socket.on('session:closed', (data) => {
    leaveToLanding(data?.reason || 'The session was closed.');
  });
  socket.on('player:state', (p) => onPlayerState(p));
}

function leaveToLanding(message) {
  teardownGameUi();
  payload = null;
  screenKey = '';
  landError = message || '';
  renderLanding();
  reconnectSocket();
}

function reconnectSocket() {
  payload = null;
  socket.disconnect();
  socket.connect();
}

function onPlayerState(p) {
  payload = p;
  clockSkew = p.serverNow - Date.now();
  if (p.mode === 'final') {
    if (screenKey === 'game') teardownGameUi();
    screenKey = 'final';
    renderFinal();
    return;
  }
  if (p.mode === 'waiting') {
    if (screenKey === 'game') teardownGameUi();
    screenKey = 'waiting';
    renderWaiting();
  } else if (p.mode === 'spectator') {
    if (screenKey === 'game') teardownGameUi();
    screenKey = 'spectator';
    renderSpectator();
  } else {
    enterGameUi(p);
  }
}

// ---------------------------------------------------------------------------
// Landing (join a session)
// ---------------------------------------------------------------------------

function renderLanding() {
  screenKey = 'landing';
  document.body.dataset.screen = 'landing';
  const marquee = '<span>FRIENDSHIP GAMES</span><span>ONE TV · EVERYONE’S PHONE</span><span>GAME NIGHT LIVE</span><span>NO DOWNLOADS</span>';
  app.innerHTML = `
    <main class="landing">
      <div class="landing-marquee" aria-hidden="true"><div class="landing-marquee-track">${marquee}${marquee}</div></div>
      <header class="landing-brand">
        <div class="landing-bug">FRIENDSHIP GAMES · PLAY</div>
        <h1 class="display">GAME<br><em>NIGHT</em></h1>
        <p class="tagline">One TV. Everyone’s phone. One scoreboard.</p>
      </header>
      <form id="join-form" class="card join-card" autocomplete="off">
        <h2>JOIN THE ROOM</h2>
        <p class="muted">Type the code on the TV — or point your camera at its QR code and follow the link.</p>
        <label class="field">Session code
          <input id="code-input" name="code" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="6" placeholder="CODE" value="${esc(landCode)}" required>
        </label>
        <label class="field">Your name
          <input id="name-input" name="name" maxlength="24" placeholder="e.g. Maya" value="${esc(landName)}" required>
        </label>
        <p id="join-error" class="form-error" ${landError ? '' : 'hidden'}>${esc(landError)}</p>
        <button class="btn primary big" id="join-btn" type="submit" ${landBusy ? 'disabled' : ''}>${landBusy ? 'JOINING…' : 'JOIN THE GAME →'}</button>
        <p class="hint">This page is your private player console. Your name keeps your all-time points on this phone.</p>
      </form>
      <footer class="landing-foot">
        <span>📺 On the TV? Open <code>/tv</code> on the laptop plugged into it and enter the session code.</span>
        <span>🎙️ Hosting? Open <code>/host</code> and create a session with your creation key.</span>
      </footer>
    </main>`;
  const form = document.getElementById('join-form');
  const codeInput = document.getElementById('code-input');
  const nameInput = document.getElementById('name-input');
  if (landCode && !landName) nameInput.focus();
  else if (!landCode) codeInput.focus();
  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (landBusy) return;
    sound.unlock();
    const code = codeInput.value.trim().toUpperCase();
    const name = nameInput.value.trim();
    landCode = code;
    landName = name;
    const errEl = document.getElementById('join-error');
    const showErr = (msg) => {
      landError = msg;
      errEl.textContent = msg;
      errEl.hidden = false;
      sound.playLose();
    };
    if (!code) return showErr('Enter the session code — it is on the TV. If there is none, wait for the host to create a session.');
    if (!name) return showErr('Type your name so the room knows who you are.');
    landBusy = true;
    landError = '';
    const btn = document.getElementById('join-btn');
    btn.disabled = true;
    btn.textContent = 'JOINING…';
    const res = await apiPost(base, '/join', { code, name });
    landBusy = false;
    if (!res.ok) {
      showErr(res.error || 'Could not join. Check the code and try again.');
      btn.disabled = false;
      btn.textContent = 'JOIN THE GAME →';
      return;
    }
    sound.playLock();
    reconnectSocket();
  });
}

// ---------------------------------------------------------------------------
// Session waiting room (between games)
// ---------------------------------------------------------------------------

function renderWaiting() {
  document.body.dataset.screen = 'session';
  const p = payload;
  const s = p.session;
  const you = p.you;
  const gs = p.gameSetup;
  const members = s.members || [];
  const n = members.length;
  let statusLine;
  if (!gs) statusLine = 'Waiting for the host to pick the next game.';
  else if (n < gs.minPlayers) statusLine = `Waiting for ${gs.minPlayers - n} more player${gs.minPlayers - n === 1 ? '' : 's'} — the host can start at ${gs.minPlayers}.`;
  else if (n > gs.maxPlayers) statusLine = `${n} players — over the ${gs.maxPlayers}-player limit for ${gs.title}. The host may trim the roster.`;
  else statusLine = `Roster is ready! The host can start ${gs.title} at any moment.`;
  const sortedBoard = p.standings || [];

  app.innerHTML = `
    <div class="lobby-screen waiting-room">
      <header class="topbar">
        <div class="brand-mini">FRIENDSHIP GAMES</div>
        <div class="topbar-right">${soundToggleHTML()}<div class="room-chip">SESSION <b>${esc(s.code)}</b></div></div>
      </header>
      <main class="lobby-main">
        <div class="lobby-hero">
          <div class="eyebrow">${esc(s.name)} · STAND BY</div>
          <h1>YOU’RE IN, ${esc(you.name)}!</h1>
          <p class="muted">Keep this page open. The moment the host starts a game, it takes over your phone.</p>
        </div>

        <section class="card points-card">
          <div class="pc-main">
            <span class="pc-label">YOUR POINTS TONIGHT</span>
            <b class="pc-value">${you.points}</b>
          </div>
          <div class="pc-side">
            <span><b>${you.gamesPlayed}</b> game${you.gamesPlayed === 1 ? '' : 's'} played</span>
            <span><b>${you.wins || 0}</b> win${(you.wins || 0) === 1 ? '' : 's'}</span>
          </div>
        </section>

        <section class="card upcoming-card">
          <div class="card-head"><h2>Up next</h2><span class="pill">${n} player${n === 1 ? '' : 's'} in the room</span></div>
          ${
            gs
              ? `<div class="upcoming-game"><div><b>${esc(gs.title)}</b><span class="muted">${esc(gs.tagline || '')}</span></div><span class="pill gold">${gs.minPlayers}–${gs.maxPlayers} players</span></div>`
              : ''
          }
          <div class="waiting-line"><span class="pulse-dot"></span><span>${esc(statusLine)}</span></div>
        </section>

        <section class="card">
          <div class="card-head"><h2>Players in this session</h2><span class="muted small">game-night points</span></div>
          <div class="waiting-members">
            ${members
              .map(
                (m) => `<div class="wm-row ${m.isYou ? 'you' : ''}">
                  <span class="wm-name">${esc(m.name)}${m.isYou ? ' <em>you</em>' : ''}</span>
                  <span class="wm-pts">${m.points} pts</span>
                </div>`,
              )
              .join('')}
          </div>
        </section>

        ${
          sortedBoard.length
            ? `<section class="card">
                <div class="card-head"><h2>Tonight’s standings</h2><span class="muted small">highest score wins the night</span></div>
                <div class="waiting-members">${sortedBoard
                  .map(
                    (u2) => `<div class="wm-row ${u2.id === you.id ? 'you' : ''} ${u2.rank === 1 ? 'champ' : ''}"><span class="wm-rank">${u2.rank}</span><span class="wm-name">${esc(u2.name)}${u2.id === you.id ? ' <em>you</em>' : ''}</span><span class="wm-pts">${u2.points} pts</span></div>`,
                  )
                  .join('')}</div>
              </section>`
            : ''
        }

        <div class="lobby-actions">
          <button class="btn ghost" id="rules-btn">RULES &amp; HOW TO PLAY</button>
          <button class="btn ghost subtle" id="leave-btn">LEAVE</button>
        </div>
        <p class="footnote">Refreshing is safe — your seat and points come back from this phone’s cookie.</p>
      </main>
    </div>`;
  syncSoundButtons();

  document.getElementById('rules-btn').addEventListener('click', async () => {
    if (!gs) return;
    const mod = await ensureGame(gs.gameId);
    if (mod && typeof mod.showRules === 'function') {
      mod.showRules({ roleTable: mod.roleTableForClient ? mod.roleTableForClient(Math.max(8, n)) : null, playersCount: n });
    }
  });
  document.getElementById('leave-btn').addEventListener('click', async () => {
    const res = await emitAck(socket, 'session:leave');
    if (!res.ok) {
      toast(res.error || 'Could not leave right now.', 'error');
      return;
    }
    leaveToLanding('');
  });
}

function renderFinal() {
  document.body.dataset.screen = 'session';
  screenKey = 'final';
  const p = payload;
  const s = p.session;
  const you = p.you || {};
  const ranking = p.finalRanking || [];
  const winners = ranking.filter((r) => r.rank === 1);
  const winnerNames = winners.map((w) => w.name).join(' & ') || '—';
  const topPts = winners[0]?.points ?? 0;
  const myPlace = p.finalPlace || ranking.find((r) => r.id === you.id) || null;
  const key = `${s.code}:${p.finalizedAt || 0}`;
  if (key !== finalSoundKey) {
    finalSoundKey = key;
    sound.playWin();
  }
  app.innerHTML = `
    <div class="lobby-screen waiting-room final-screen">
      <header class="topbar">
        <div class="brand-mini">FRIENDSHIP GAMES</div>
        <div class="topbar-right">${soundToggleHTML()}<div class="room-chip">SESSION <b>${esc(s.code)}</b></div></div>
      </header>
      <main class="lobby-main">
        <div class="lobby-hero final-hero-m">
          <div class="eyebrow">GAME NIGHT OVER</div>
          <h1>${esc(winnerNames)} ${winners.length === 1 ? 'wins!' : 'tie for first!'}</h1>
          <p class="muted">${esc(String(topPts))} point${Math.abs(Number(topPts)) === 1 ? '' : 's'} · ${esc(s.name)}</p>
        </div>
        <section class="final-banner">
          ${confetti(28)}
          <div class="fb-crown" aria-hidden="true">♛</div>
          <h1>${esc(winnerNames)} ${winners.length === 1 ? 'wins!' : 'tie for first!'}</h1>
          <p>TOP SCORE <b>${esc(String(topPts))}</b> PT${Math.abs(Number(topPts)) === 1 ? '' : 'S'} · ${esc(s.name)}</p>
        </section>
        ${
          myPlace
            ? `<section class="card points-card final-you">
                <div class="pc-main">
                  <span class="pc-label">YOUR FINISH</span>
                  <b class="pc-value">#${myPlace.rank}</b>
                </div>
                <div class="pc-side">
                  <span><b>${myPlace.points}</b> point${Math.abs(myPlace.points) === 1 ? '' : 's'} tonight</span>
                  <span><b>${you.globalPoints ?? 0}</b> all-time</span>
                </div>
              </section>`
            : ''
        }
        <section class="card">
          <div class="card-head"><h2>Final ranking</h2><span class="pill gold">${ranking.length} player${ranking.length === 1 ? '' : 's'}</span></div>
          <div class="waiting-members">
            ${ranking
              .map(
                (r) => `<div class="wm-row ${r.id === you.id ? 'you' : ''} ${r.rank === 1 ? 'champ' : ''}">
                  <span class="wm-rank">${r.rank}</span>
                  <span class="wm-name">${esc(r.name)}${r.id === you.id ? ' <em>you</em>' : ''}</span>
                  <span class="wm-pts">${r.points} pts</span>
                </div>`,
              )
              .join('')}
          </div>
        </section>
        <p class="footnote">The host will close the session soon. Thanks for playing!</p>
      </main>
    </div>`;
  syncSoundButtons();
}

function renderSpectator() {
  document.body.dataset.screen = 'session';
  const p = payload;
  const s = p.session;
  const you = p.you;
  const g = p.game;
  app.innerHTML = `
    <div class="lobby-screen waiting-room">
      <header class="topbar">
        <div class="brand-mini">FRIENDSHIP GAMES</div>
        <div class="topbar-right">${soundToggleHTML()}<div class="room-chip">SESSION <b>${esc(s.code)}</b></div></div>
      </header>
      <main class="lobby-main">
        <div class="lobby-hero">
          <div class="eyebrow">${esc(s.name)} · IN PROGRESS</div>
          <h1>A GAME IS ON</h1>
          <p class="muted">${esc(g?.title || 'A game')} is being played right now${g?.round ? ` · round ${g.round}` : ''}. You joined after the start — you’re first in line for the next one.</p>
        </div>
        <section class="card points-card">
          <div class="pc-main"><span class="pc-label">YOUR POINTS TONIGHT</span><b class="pc-value">${you.points}</b></div>
          <div class="pc-side"><span><b>${you.gamesPlayed}</b> game${you.gamesPlayed === 1 ? '' : 's'} played</span></div>
        </section>
        <section class="card">
          <div class="card-head"><h2>Players in this session</h2></div>
          <div class="waiting-members">
            ${(s.members || []).map((m) => `<div class="wm-row ${m.isYou ? 'you' : ''}"><span class="wm-name">${esc(m.name)}${m.isYou ? ' <em>you</em>' : ''}</span><span class="wm-pts">${m.points} pts</span></div>`).join('')}
          </div>
        </section>
        <div class="lobby-actions">
          <button class="btn ghost subtle" id="leave-btn">LEAVE SESSION</button>
        </div>
      </main>
    </div>`;
  syncSoundButtons();
  document.getElementById('leave-btn').addEventListener('click', async () => {
    const res = await emitAck(socket, 'session:leave');
    if (!res.ok) {
      toast(res.error || 'Could not leave right now.', 'error');
      return;
    }
    leaveToLanding('');
  });
}

// ---------------------------------------------------------------------------
// Game (handled by the game module)
// ---------------------------------------------------------------------------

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

function teardownGameUi() {
  if (gameMod && typeof gameMod.unmount === 'function') {
    try {
      gameMod.unmount();
    } catch {}
  }
  if (gameMod && typeof gameMod.closeOverlays === 'function') {
    try {
      gameMod.closeOverlays();
    } catch {}
  }
  gameMod = null;
  gameModId = null;
  gameMounted = false;
  gameRoot = null;
  gameKey = null;
  screenKey = '';
  app.replaceChildren();
}

const gameCtx = {
  send: (action) => emitAck(socket, 'game:action', action),
  draw: () => emitAck(socket, 'game:draw'),
  leave: async () => {
    const res = await emitAck(socket, 'session:leave');
    if (res.ok) leaveToLanding('');
  },
  toast,
  sound,
  haptic: (pattern) => {
    try {
      if (navigator.vibrate) navigator.vibrate(pattern);
    } catch {}
  },
};

async function enterGameUi(p) {
  const code = p.room.code;
  if (screenKey !== 'game' || gameKey !== code) {
    if (gameMod && typeof gameMod.unmount === 'function') {
      try {
        gameMod.unmount();
      } catch {}
    }
    if (gameMod && typeof gameMod.closeOverlays === 'function') {
      try {
        gameMod.closeOverlays();
      } catch {}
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
    if (p.room.phase === 'dealing') sound.playAlert();
  }
  const mod = await ensureGame(p.room.gameId);
  if (screenKey !== 'game' || !gameRoot) return;
  if (!gameMounted) {
    mod.mount(gameRoot, gameCtx);
    gameMounted = true;
  }
  mod.update(payload, clockSkew);
}
