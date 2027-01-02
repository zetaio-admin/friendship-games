// Phone shell: landing (join session) → session waiting room / spectator →
// game module (dealing / playing / ended) → session final ranking.
// Identity is the global dp_user cookie. Visual language: "Midnight Studio"
// (/css/kit.css + /css/app.css). Sound: /js/phone-sound.js (unlocked on first tap).
import { detectBase, makeSocket, forceReconnect, apiPost, emitAck, isEmbedded, setAuthToken, clearAuthToken } from '/js/shared/conn.js';
import { esc } from '/js/shared/util.js';
import { initTooltips } from '/js/shared/tooltip.js';
import { PhoneSound } from '/js/phone-sound.js';
import { initTheme, refreshThemeUi, themeIconFor } from '/js/shared/theme.js';
import { tGame } from '/js/shared/i18n.js';
import { mountFlashcardDeck, flashcardsForGame, gameExploreDetails, plainRulesHTML } from '/js/shared/flashcards.js';
import { avatarHTML, avatarPickerHTML, normalizeAvatarId, randomAvatarId, defaultAvatarFor } from '/js/shared/avatars.js';

initTooltips();
initTheme();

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
let briefingDeck = null;
let exploreDeck = null;
let exploreOverlayEl = null;
let libraryOverlayEl = null;
let spotlightIndex = -1; // preserved across lobby roster updates
let rosterOpen = false;
let libraryFilter = 'all'; // 'all' | 'ready' | 'quick' | 'big'
let libraryQuery = '';
let landError = '';
let landName = '';
let landPhrase = '';
let landStep = 'details'; // 'details' | 'avatar'
let landAvatar = (() => {
  try {
    const saved = normalizeAvatarId(localStorage.getItem('whisoo_avatar_v1'));
    if (saved) return saved;
  } catch {}
  return randomAvatarId();
})();
let landBusy = false;
let avatarSheetEl = null;
let editingPhrase = false;
let phraseDraft = '';
let phraseBusy = false;
let finalSoundKey = '';
let podiumShownKey = '';
let podiumClaimedEmail = '';
let podiumBusy = false;
// Snapshot ordering (server sends strictly increasing `rev` + boot `epoch` on
// every player:state): drop out-of-order snapshots and make sure an older
// async render (dynamic import) can never overwrite a newer state.
let lastRev = -1;
let lastEpoch = '';
let stateSeq = 0;
// Connection status + manual reconnect (button lives outside #app so it
// survives every screen/game render).
let connState = 'connecting'; // 'online' | 'connecting' | 'offline'
let hadConnect = false;
let manualReconnect = false;
let offlineTimer = null;
let offlineNotified = false;
const OFFLINE_GRACE_MS = 2000; // fast auto-reconnect should not flash an error toast
function resetRev() {
  lastRev = -1;
  lastEpoch = '';
}
function isStaleState(p) {
  if (!p || typeof p.rev !== 'number' || typeof p.epoch !== 'string') return false;
  if (p.epoch === lastEpoch && p.rev < lastRev) return true;
  lastRev = p.rev;
  lastEpoch = p.epoch;
  return false;
}

const embedded = isEmbedded();
if (embedded) document.documentElement.dataset.embed = '1';

const params = new URLSearchParams(location.search);
let scannedCode = (params.get('code') || params.get('session') || params.get('room') || '')
  .toUpperCase()
  .replace(/[^A-Z0-9]/g, '')
  .slice(0, 6);
let landCode = scannedCode;
landName = (params.get('name') || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24);

function clearUrlSessionParam() {
  try {
    const u = new URL(location.href);
    if (!u.searchParams.has('code') && !u.searchParams.has('session') && !u.searchParams.has('room')) return;
    u.searchParams.delete('code');
    u.searchParams.delete('session');
    u.searchParams.delete('room');
    history.replaceState(null, '', u.pathname + (u.search || '') + (u.hash || ''));
  } catch {}
}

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

document.addEventListener('click', (e) => {
  const btn = e.target.closest?.('[data-fg-reconnect]');
  if (!btn) return;
  e.preventDefault();
  manualReconnectNow();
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

function toast(message, kind = 'info', durationMs = 5500) {
  if (!message) return;
  const el = document.createElement('div');
  el.className = `toast ${kind}`;
  el.textContent = message;
  toastRoot.appendChild(el);
  requestAnimationFrame(() => el.classList.add('show'));
  let closed = false;
  const dismiss = () => {
    if (closed) return;
    closed = true;
    el.classList.remove('show');
    setTimeout(() => el.remove(), 320);
  };
  el.addEventListener('click', dismiss);
  setTimeout(dismiss, Math.max(3000, Number(durationMs) || 5500));
}

// ---------------------------------------------------------------------------
// Boot + socket
// ---------------------------------------------------------------------------

boot();

async function boot() {
  ensureThemeButton();
  // Show a lightweight connecting state immediately so #app is never blank while handshaking.
  if (app && !app.children.length) {
    app.innerHTML = `<main class="landing"><header class="landing-brand"><div class="landing-bug">WHISOO</div><h1>Connecting…</h1></header></main>`;
  }
  base = await detectBase();
  socket = makeSocket(base, 'player');
  wireSocket();
  if (!embedded && 'serviceWorker' in navigator) {
    try {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    } catch {}
  }
}

function ensureReconnectButton() {
  if (document.getElementById('phone-reconnect')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'phone-reconnect';
  btn.className = 'conn-reconnect phone-reconnect';
  btn.dataset.fgReconnect = '';
  btn.innerHTML = '<span class="conn-ico" aria-hidden="true">↻</span><span class="conn-label">Reconnect</span>';
  document.body.appendChild(btn);
  updateConnUI();
}

function ensureThemeButton() {
  if (document.getElementById('phone-theme-toggle')) return;
  const btn = document.createElement('button');
  btn.type = 'button';
  btn.id = 'phone-theme-toggle';
  btn.className = 'phone-theme-btn';
  btn.dataset.themeToggle = '';
  btn.innerHTML = themeIconFor();
  document.body.appendChild(btn);
}

function updateConnUI() {
  document.querySelectorAll('[data-fg-reconnect]').forEach((btn) => {
    btn.classList.toggle('is-connecting', connState === 'connecting');
    btn.classList.toggle('is-offline', connState === 'offline');
    const label = btn.querySelector('.conn-label');
    if (label) label.textContent = connState === 'connecting' ? 'Reconnecting…' : connState === 'offline' ? 'Reconnect now' : 'Reconnect';
    btn.setAttribute('aria-label', connState === 'offline' ? 'Connection lost — reconnect now' : 'Reconnect and refresh the latest state');
    btn.title = connState === 'offline' ? 'Connection lost — click to reconnect' : 'Reconnect and refresh the latest state';
  });
}

function setConnState(next) {
  connState = next;
  updateConnUI();
}

// Refresh latest player:state immediately — tries a fast pull sync on the
// live socket first, and tears down/re-handshakes if disconnected or stalled.
async function manualReconnectNow() {
  if (!socket) return;
  manualReconnect = true;
  offlineNotified = false;
  if (offlineTimer) clearTimeout(offlineTimer);
  offlineTimer = null;
  resetRev();
  setConnState('connecting');
  if (socket.connected) {
    const res = await emitAck(socket, 'player:sync', undefined, 2500);
    if (res && res.ok) {
      manualReconnect = false;
      setConnState('online');
      if (screenKey !== 'landing') toast('Synced — latest state loaded.', 'ok');
      return;
    }
  }
  forceReconnect(socket);
}

let phoneHiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    phoneHiddenAt = Date.now();
    return;
  }
  const away = phoneHiddenAt ? Date.now() - phoneHiddenAt : 0;
  phoneHiddenAt = 0;
  if (away >= 5000 && socket?.connected && screenKey && screenKey !== 'landing') {
    emitAck(socket, 'player:sync', undefined, 2500).catch(() => {});
  }
});

function wireSocket() {
  socket.on('connect', () => {
    if (offlineTimer) clearTimeout(offlineTimer);
    offlineTimer = null;
    resetRev();
    const wasNotified = offlineNotified;
    offlineNotified = false;
    const wasManual = manualReconnect;
    hadConnect = true;
    manualReconnect = false;
    setConnState('online');
    if ((wasManual || wasNotified) && screenKey !== 'landing') toast(wasManual ? 'Reconnected — latest state loaded.' : 'Reconnected.', 'ok');
  });
  socket.on('connect_error', () => {
    if (!hadConnect || offlineNotified) setConnState('offline');
    if (screenKey === 'landing' && !landBusy && !hadConnect) {
      landError = 'Cannot reach the game server. Check your Wi-Fi and refresh the page.';
      renderLanding();
    }
  });
  socket.on('disconnect', () => {
    if (manualReconnect) {
      setConnState('connecting');
      return;
    }
    // Vercel rolls over WebSockets every few minutes and phones change
    // networks; keep the pill in "connecting" and only flag offline if the
    // fast automatic retry hasn't recovered within the grace window.
    setConnState('connecting');
    if (offlineTimer) clearTimeout(offlineTimer);
    offlineTimer = setTimeout(() => {
      offlineTimer = null;
      if (socket && socket.connected) return;
      offlineNotified = true;
      setConnState('offline');
      if (screenKey !== 'landing') toast('Connection lost — reconnecting…', 'error');
    }, OFFLINE_GRACE_MS);
  });
  if (socket.io && typeof socket.io.on === 'function') {
    socket.io.on('reconnect_attempt', () => setConnState('connecting'));
  }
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

function closeExploreSheet({ closeLibrary = false } = {}) {
  if (exploreDeck) {
    try {
      exploreDeck.destroy();
    } catch {}
    exploreDeck = null;
  }
  if (exploreOverlayEl) {
    exploreOverlayEl.remove();
    exploreOverlayEl = null;
  }
  if (closeLibrary && libraryOverlayEl) {
    libraryOverlayEl.remove();
    libraryOverlayEl = null;
  }
}

function closeAllLobbySheets() {
  closeExploreSheet({ closeLibrary: true });
  closeAvatarSheet();
}

function leaveToLanding(message, { keepPrefill = false, reconnect = true } = {}) {
  closeAllLobbySheets();
  rosterOpen = false;
  spotlightIndex = -1;
  try {
    teardownGameUi();
  } catch {}
  clearAuthToken('player');
  payload = null;
  screenKey = '';
  editingPhrase = false;
  phraseDraft = '';
  phraseBusy = false;
  landStep = 'details';
  if (!keepPrefill && scannedCode) landCode = scannedCode;
  landError = message || '';
  resetRev();
  renderLanding();
  if (reconnect) reconnectSocket(false);
}

function reconnectSocket(showToast = true) {
  payload = null;
  resetRev();
  manualReconnect = !!showToast;
  offlineNotified = false;
  if (offlineTimer) clearTimeout(offlineTimer);
  offlineTimer = null;
  setConnState('connecting');
  forceReconnect(socket);
}

function onPlayerState(p) {
  if (!p || isStaleState(p)) return; // ignore stale/out-of-order snapshots entirely
  const currentCode = String(p.session?.code || '').trim().toUpperCase();
  if (scannedCode && currentCode && scannedCode === currentCode) {
    // Player is already in the scanned room — clean ?session= so reloads stay canonical.
    scannedCode = '';
    clearUrlSessionParam();
  } else if (scannedCode && currentCode && scannedCode !== currentCode && p.mode === 'final') {
    // Phone opened a NEW room link/QR while cookie still points to an already-finished session:
    // detach from the finished session and take the player straight to the Join form pre-filled.
    landCode = scannedCode;
    if (!landName && p.you?.name) landName = p.you.name;
    if (!landPhrase && p.you?.winningPhrase) landPhrase = p.you.winningPhrase;
    if (socket?.connected) emitAck(socket, 'session:leave').catch(() => {});
    leaveToLanding('', { keepPrefill: true, reconnect: false });
    return;
  }
  payload = p;
  clockSkew = p.serverNow - Date.now();
  const seq = ++stateSeq; // only the newest accepted state may finish an async render
  if (p.mode === 'final') {
    closeAllLobbySheets();
    if (screenKey === 'game' || screenKey === 'briefing') teardownGameUi();
    screenKey = 'final';
    renderFinal();
    return;
  }
  if (p.mode === 'waiting') {
    if (screenKey === 'game' || screenKey === 'briefing') teardownGameUi();
    screenKey = 'waiting';
    renderWaiting();
  } else if (p.mode === 'spectator') {
    closeAllLobbySheets();
    if (screenKey === 'game' || screenKey === 'briefing') teardownGameUi();
    screenKey = 'spectator';
    renderSpectator();
  } else if (p.room?.phase === 'briefing') {
    closeAllLobbySheets();
    // Pre-game briefing gate: rules on the phone, no draw yet.
    renderBriefing(p, seq);
  } else {
    closeAllLobbySheets();
    enterGameUi(p, seq);
  }
}

// ---------------------------------------------------------------------------
// Landing (join a session)
// ---------------------------------------------------------------------------

function closeAvatarSheet() {
  if (avatarSheetEl) {
    avatarSheetEl.remove();
    avatarSheetEl = null;
  }
}

function saveLocalAvatar(id) {
  const clean = normalizeAvatarId(id);
  if (!clean) return;
  landAvatar = clean;
  try {
    localStorage.setItem('whisoo_avatar_v1', clean);
  } catch {}
}

function openAvatarSwitcher(currentId) {
  closeAvatarSheet();
  let picked = normalizeAvatarId(currentId) || landAvatar;
  const overlay = document.createElement('div');
  overlay.className = 'av-sheet-overlay';
  overlay.innerHTML = `
    <div class="av-sheet" role="dialog" aria-modal="true" aria-label="Change your avatar">
      <div class="av-sheet-head">
        <h2>Pick your avatar</h2>
        <button type="button" class="explore-close-btn" id="av-sheet-close" aria-label="Close">✕</button>
      </div>
      ${avatarPickerHTML(picked, { compact: true })}
    </div>`;
  document.body.appendChild(overlay);
  avatarSheetEl = overlay;

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('#av-sheet-close')) {
      sound.playTap?.();
      closeAvatarSheet();
    }
  });

  overlay.querySelectorAll('[data-pick-avatar]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const next = normalizeAvatarId(btn.dataset.pickAvatar);
      if (!next) return;
      sound.playTap?.();
      saveLocalAvatar(next);
      closeAvatarSheet();
      const res = await emitAck(socket, 'player:set_avatar', { avatar: next });
      if (!res?.ok) {
        toast(res?.error || 'Could not change avatar right now.', 'error');
        return;
      }
      toast('Avatar updated!', 'ok');
    });
  });
}

function renderLanding() {
  closeAvatarSheet();
  screenKey = 'landing';
  document.body.dataset.screen = 'landing';
  if (landStep === 'avatar' && landCode && landName && landPhrase) {
    renderLandingAvatarStep();
    return;
  }
  landStep = 'details';
  app.innerHTML = `
    <main class="landing">
      <header class="landing-brand">
        <div style="display:flex;align-items:center;justify-content:space-between;gap:10px;width:100%">
          <div class="landing-bug">WHISOO</div>
          <span data-lang-slot></span>
        </div>
        <h1>Join the room</h1>
      </header>
      <form id="join-form" class="join-card" autocomplete="off">
        <label class="field">Session code
          <input id="code-input" name="code" inputmode="text" autocapitalize="characters" autocomplete="off" spellcheck="false" maxlength="6" placeholder="CODE" value="${esc(landCode)}" required>
        </label>
        <label class="field">Your name
          <input id="name-input" name="name" maxlength="24" placeholder="e.g. Maya" value="${esc(landName)}" required>
        </label>
        <label class="field">Winning phrase
          <input id="phrase-input" name="winningPhrase" maxlength="80" placeholder="e.g. Told you I’d win!" value="${esc(landPhrase)}" required>
          <span class="field-hint">Displayed on the TV if you win tonight’s session.</span>
        </label>
        <p id="join-error" class="form-error" role="alert" ${landError ? '' : 'hidden'}>${esc(landError)}</p>
        <button class="btn primary big" id="join-next-btn" type="submit">Next: Pick your avatar →</button>
      </form>
    </main>`;
  refreshThemeUi();
  const form = document.getElementById('join-form');
  const codeInput = document.getElementById('code-input');
  const nameInput = document.getElementById('name-input');
  const phraseInput = document.getElementById('phrase-input');
  if (landCode && landName && !landPhrase) phraseInput.focus();
  else if (landCode && !landName) nameInput.focus();
  else if (!landCode) codeInput.focus();
  codeInput.addEventListener('input', () => {
    codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  });

  form.addEventListener('submit', (e) => {
    e.preventDefault();
    sound.unlock();
    const code = codeInput.value.trim().toUpperCase();
    const name = nameInput.value.trim();
    const winningPhrase = phraseInput.value.replace(/\s+/g, ' ').trim();
    landCode = code;
    landName = name;
    landPhrase = winningPhrase;
    const errEl = document.getElementById('join-error');
    const showErr = (msg) => {
      landError = msg;
      errEl.textContent = msg;
      errEl.hidden = false;
      sound.playLose();
    };
    if (!code) return showErr('Enter the session code from the TV.');
    if (!name) return showErr('Enter your name.');
    if (!winningPhrase) return showErr('Enter your winning phrase — shown on the TV if you win!');
    landError = '';
    landStep = 'avatar';
    sound.playTap();
    renderLandingAvatarStep();
  });
}

function renderLandingAvatarStep() {
  screenKey = 'landing';
  document.body.dataset.screen = 'landing';
  app.innerHTML = `
    <main class="landing">
      <header class="landing-brand">
        <div class="av-step-top">
          <button type="button" class="av-step-back" id="join-av-back">← Back</button>
          <span class="av-step-pill">STEP 2 OF 2</span>
        </div>
        <h1>Pick your avatar</h1>
      </header>
      <div class="join-card">
        <div class="av-step-hero">
          <div class="av-step-identity" id="join-av-preview">
            ${avatarHTML(landAvatar, { size: 64, animated: true, decorative: true })}
            <div class="av-step-who">
              <b>${esc(landName)}</b>
              <span>“${esc(landPhrase)}”</span>
            </div>
          </div>
          <button type="button" class="av-shuffle-btn" id="join-av-shuffle" aria-label="Pick a random avatar">🎲 Random</button>
        </div>
        ${avatarPickerHTML(landAvatar)}
        <p id="join-error" class="form-error" role="alert" ${landError ? '' : 'hidden'}>${esc(landError)}</p>
        <button class="btn primary big" id="join-btn" type="button" ${landBusy ? 'disabled' : ''}>${landBusy ? 'Joining…' : `Join as ${esc(landName)}`}</button>
      </div>
    </main>`;
  refreshThemeUi();

  const selectLandingAvatar = (nextId) => {
    const clean = normalizeAvatarId(nextId);
    if (!clean) return;
    saveLocalAvatar(clean);
    const preview = document.getElementById('join-av-preview');
    if (preview) {
      preview.innerHTML = `${avatarHTML(clean, { size: 64, animated: true, decorative: true })}
        <div class="av-step-who">
          <b>${esc(landName)}</b>
          <span>“${esc(landPhrase)}”</span>
        </div>`;
    }
    app.querySelectorAll('[data-pick-avatar]').forEach((btn) => {
      const on = btn.dataset.pickAvatar === clean;
      btn.classList.toggle('is-selected', on);
      btn.setAttribute('aria-checked', on ? 'true' : 'false');
    });
  };

  document.getElementById('join-av-back')?.addEventListener('click', () => {
    sound.unlock();
    sound.playTap();
    landStep = 'details';
    renderLanding();
  });

  app.querySelectorAll('[data-pick-avatar]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sound.unlock();
      sound.playTap();
      selectLandingAvatar(btn.dataset.pickAvatar);
    });
  });

  document.getElementById('join-av-shuffle')?.addEventListener('click', () => {
    sound.unlock();
    sound.playTap();
    selectLandingAvatar(randomAvatarId([landAvatar]));
  });

  document.getElementById('join-btn')?.addEventListener('click', async () => {
    if (landBusy) return;
    sound.unlock();
    landBusy = true;
    landError = '';
    const btn = document.getElementById('join-btn');
    if (btn) {
      btn.disabled = true;
      btn.textContent = 'Joining…';
    }
    const res = await apiPost(
      base,
      '/join',
      { code: landCode, name: landName, winningPhrase: landPhrase, avatar: landAvatar },
      { role: 'player' },
    );
    landBusy = false;
    if (!res.ok) {
      // Return to Step 1 with the server error visible so they can fix code or duplicate name in 1 tap.
      landError = res.error || 'Could not join. Check the code and try again.';
      landStep = 'details';
      sound.playLose();
      renderLanding();
      return;
    }
    if (res.json?.playerToken) setAuthToken('player', res.json.playerToken);
    landStep = 'details';
    scannedCode = '';
    clearUrlSessionParam();
    sound.playLock();
    reconnectSocket();
  });
}

// ---------------------------------------------------------------------------
// Session waiting room (between games)
// ---------------------------------------------------------------------------

function formatPlayersRange(g, compact = false) {
  if (!g) return '';
  if (compact) {
    if (g.maxPlayers && Number.isFinite(g.maxPlayers)) return `${g.minPlayers}–${g.maxPlayers}`;
    return `${g.minPlayers}+`;
  }
  if (g.playersLabel) return g.playersLabel;
  if (g.maxPlayers && Number.isFinite(g.maxPlayers)) return `${g.minPlayers}–${g.maxPlayers} players`;
  return `${g.minPlayers}+ players`;
}

function formatDurationCompact(g) {
  return String(g?.durationLabel || '15–30 min').replace(/\s*min\b/i, 'm');
}

function isQuickGame(g) {
  const txt = String(g?.durationLabel || '');
  const nums = txt.match(/\d+/g)?.map(Number) || [];
  if (!nums.length) return false;
  return nums[0] <= 20 || Math.max(...nums) <= 30;
}

function initialsOf(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function openExploreSheet(game, roomPlayerCount, { fromLibrary = false } = {}) {
  if (!game) return;
  closeExploreSheet({ closeLibrary: false });
  const details = gameExploreDetails(game.id);
  const title = tGame(game.id, 'title', game.title);
  const rangeTxt = formatPlayersRange(game);
  const durationTxt = game.durationLabel || '15–30 min';
  const rulesHtml = plainRulesHTML(game.id);
  const accent = game.accent || '#E6A83A';
  const readyNow = roomPlayerCount >= (game.minPlayers || 2);

  const overlay = document.createElement('div');
  overlay.className = 'explore-sheet-overlay';
  overlay.id = 'explore-sheet-overlay';
  overlay.innerHTML = `
    <div class="explore-sheet" role="dialog" aria-modal="true" aria-label="${esc(title)} — How to play" style="--g-accent:${esc(accent)}">
      <header class="explore-sheet-head">
        <div class="explore-sheet-title">
          ${fromLibrary ? '<button type="button" class="explore-back-btn" id="explore-back-btn" aria-label="Back to Game Library">←</button>' : ''}
          <span class="explore-ico"><img src="/icons/games/${esc(game.id)}.svg" alt="" width="26" height="26"></span>
          <div>
            <h2>${esc(title)}</h2>
            <div class="explore-sheet-meta">
              <span>${esc(rangeTxt)}</span>
              <span>·</span>
              <span>${esc(durationTxt)}</span>
              ${readyNow ? '<span class="explore-ready-tag is-ready">Ready now</span>' : `<span class="explore-ready-tag">Needs ${esc(String(game.minPlayers))}+</span>`}
            </div>
          </div>
        </div>
        <button type="button" class="explore-close-btn" id="explore-close-btn" aria-label="Close">✕</button>
      </header>
      <div class="explore-sheet-body">
        <div id="explore-deck-slot"></div>
        ${
          details?.inPlay
            ? `<div class="explore-inplay-card">
                <span class="explore-inplay-kicker">IN PLAY · TV + YOUR PHONE</span>
                <p>${esc(details.inPlay)}</p>
              </div>`
            : ''
        }
        <div class="explore-sheet-actions">
          ${
            rulesHtml
              ? `<button type="button" class="btn primary big" id="explore-toggle-rules" aria-expanded="false">Read all the rules ▾</button>`
              : ''
          }
          <button type="button" class="btn big" id="explore-chars-btn" hidden>Roles &amp; characters</button>
        </div>
        <div class="briefing-doc explore-rules-doc" id="explore-rules-doc" hidden>${rulesHtml}</div>
      </div>
    </div>`;

  document.body.appendChild(overlay);
  exploreOverlayEl = overlay;

  const deckSlot = overlay.querySelector('#explore-deck-slot');
  if (deckSlot && flashcardsForGame(game.id)) {
    exploreDeck = mountFlashcardDeck(deckSlot, game.id, { variant: 'phone' });
  }

  overlay.addEventListener('click', (e) => {
    if (e.target.closest('#explore-back-btn')) {
      sound.playTap?.();
      closeExploreSheet({ closeLibrary: false });
      return;
    }
    if (e.target === overlay || e.target.closest('#explore-close-btn')) {
      sound.playTap?.();
      closeExploreSheet({ closeLibrary: !fromLibrary || !!e.target.closest('#explore-close-btn') });
    }
  });

  const toggleBtn = overlay.querySelector('#explore-toggle-rules');
  const rulesDoc = overlay.querySelector('#explore-rules-doc');
  toggleBtn?.addEventListener('click', () => {
    sound.playTap?.();
    const open = rulesDoc.hidden;
    rulesDoc.hidden = !open;
    toggleBtn.setAttribute('aria-expanded', String(open));
    toggleBtn.textContent = open ? 'Hide full rules ▴' : 'Read all the rules ▾';
    if (open) {
      rulesDoc.scrollIntoView({ behavior: 'smooth', block: 'nearest' });
    }
  });

  // Optional Roles & Characters button for games that expose it (e.g. The Virus Game)
  const charsBtn = overlay.querySelector('#explore-chars-btn');
  if (charsBtn && game.id === 'virus') {
    ensureGame(game.id)
      .then((mod) => {
        if (!exploreOverlayEl || !charsBtn.isConnected) return;
        if (mod && typeof mod.showCharacters === 'function') {
          charsBtn.hidden = false;
          charsBtn.addEventListener('click', () => {
            sound.playTap?.();
            mod.showCharacters({
              roleTable: mod.roleTableForClient ? mod.roleTableForClient(Math.max(7, roomPlayerCount)) : null,
              playersCount: Math.max(7, roomPlayerCount),
            });
          });
        }
      })
      .catch(() => {});
  }
}

function openLibraryDrawer(games, roomPlayerCount) {
  if (!games || !games.length) return;
  if (libraryOverlayEl) libraryOverlayEl.remove();

  const overlay = document.createElement('div');
  overlay.className = 'library-sheet-overlay';
  overlay.id = 'library-sheet-overlay';

  const renderDrawer = () => {
    const q = libraryQuery.trim().toLowerCase();
    const filtered = games.filter((g) => {
      if (libraryFilter === 'ready' && roomPlayerCount < (g.minPlayers || 2)) return false;
      if (libraryFilter === 'quick' && !isQuickGame(g)) return false;
      if (libraryFilter === 'big' && (g.minPlayers || 2) < 6 && (!g.maxPlayers || g.maxPlayers < 8)) return false;
      if (q) {
        const hay = `${g.title} ${tGame(g.id, 'title', g.title)} ${g.tagline || ''}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });
    const readyCount = games.filter((g) => roomPlayerCount >= (g.minPlayers || 2)).length;
    const showSearch = games.length >= 12;

    const tilesHtml = filtered.length
      ? filtered
          .map((g) => {
            const ready = roomPlayerCount >= (g.minPlayers || 2);
            const accent = g.accent || '#E6A83A';
            return `<button type="button" class="lib-tile ${ready ? 'is-ready' : ''}" data-explore-game="${esc(g.id)}" style="--g-accent:${esc(accent)}">
              <div class="lib-tile-top">
                <span class="lib-tile-ico"><img src="/icons/games/${esc(g.id)}.svg" alt="" width="24" height="24"></span>
                ${ready ? '<span class="lib-ready-dot" title="Ready for this room size" aria-label="Ready now"></span>' : ''}
              </div>
              <b class="lib-tile-title">${esc(tGame(g.id, 'title', g.title))}</b>
              <span class="lib-tile-meta">${esc(formatPlayersRange(g, true))} · ${esc(formatDurationCompact(g))}</span>
            </button>`;
          })
          .join('')
      : `<div class="lib-empty">No games match this filter right now.</div>`;

    overlay.innerHTML = `
      <div class="library-sheet" role="dialog" aria-modal="true" aria-label="Game Library">
        <header class="lib-head">
          <div>
            <span class="explore-kicker">GAME LIBRARY</span>
            <h2>Explore all ${games.length} games</h2>
          </div>
          <div class="lib-head-r">
            <button type="button" class="lib-surprise-btn" id="lib-surprise-btn">🎲 Surprise me</button>
            <button type="button" class="explore-close-btn" id="lib-close-btn" aria-label="Close">✕</button>
          </div>
        </header>
        <div class="lib-filters" role="tablist" aria-label="Filter games">
          <button type="button" class="lib-chip ${libraryFilter === 'all' ? 'is-on' : ''}" data-lib-filter="all">All (${games.length})</button>
          <button type="button" class="lib-chip ${libraryFilter === 'ready' ? 'is-on' : ''}" data-lib-filter="ready">Ready for ${roomPlayerCount} (${readyCount})</button>
          <button type="button" class="lib-chip ${libraryFilter === 'quick' ? 'is-on' : ''}" data-lib-filter="quick">Quick</button>
          <button type="button" class="lib-chip ${libraryFilter === 'big' ? 'is-on' : ''}" data-lib-filter="big">Big Table (6+)</button>
        </div>
        ${
          showSearch
            ? `<div class="lib-search-wrap"><input type="search" id="lib-search-input" class="lib-search" placeholder="Search ${games.length} games…" value="${esc(libraryQuery)}" aria-label="Search games"></div>`
            : ''
        }
        <div class="lib-body">
          <div class="lib-grid">${tilesHtml}</div>
        </div>
      </div>`;

    overlay.querySelectorAll('[data-lib-filter]').forEach((btn) => {
      btn.addEventListener('click', () => {
        sound.playTap?.();
        libraryFilter = btn.dataset.libFilter || 'all';
        renderDrawer();
      });
    });

    const searchInput = overlay.querySelector('#lib-search-input');
    if (searchInput) {
      searchInput.addEventListener('input', () => {
        libraryQuery = searchInput.value;
        renderDrawer();
        const nextInp = overlay.querySelector('#lib-search-input');
        if (nextInp) {
          nextInp.focus();
          nextInp.setSelectionRange(nextInp.value.length, nextInp.value.length);
        }
      });
    }

    overlay.querySelector('#lib-surprise-btn')?.addEventListener('click', () => {
      const pool = games.filter((g) => roomPlayerCount >= (g.minPlayers || 2));
      const pickList = pool.length ? pool : games;
      const pick = pickList[Math.floor(Math.random() * pickList.length)];
      if (!pick) return;
      sound.playTap?.();
      openExploreSheet(pick, roomPlayerCount, { fromLibrary: true });
    });

    overlay.querySelectorAll('[data-explore-game]').forEach((tile) => {
      tile.addEventListener('click', () => {
        const g = games.find((x) => x.id === tile.dataset.exploreGame);
        if (!g) return;
        sound.playTap?.();
        openExploreSheet(g, roomPlayerCount, { fromLibrary: true });
      });
    });
  };

  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('#lib-close-btn')) {
      sound.playTap?.();
      closeAllLobbySheets();
    }
  });

  document.body.appendChild(overlay);
  libraryOverlayEl = overlay;
  renderDrawer();
}

function pickInitialSpotlightIndex(games, roomPlayerCount) {
  if (!games.length) return 0;
  const readyIdxs = games
    .map((g, i) => (roomPlayerCount >= (g.minPlayers || 2) ? i : -1))
    .filter((i) => i >= 0);
  if (readyIdxs.length) return readyIdxs[Math.floor(Math.random() * readyIdxs.length)];
  return 0;
}

function renderWaiting() {
  document.body.dataset.screen = 'session';
  const p = payload;
  const s = p.session;
  const you = p.you;
  const games = Array.isArray(p.games) ? p.games : [];
  const members = Array.isArray(s.members) ? s.members : [];
  const n = s.memberCount ?? members.length;
  const savedPhrase = String(you.winningPhrase || '').trim();
  const mustSetPhrase = !savedPhrase;

  // Keep the mobile keyboard & draft intact while the player is typing a phrase.
  const existingInput = document.getElementById('waiting-phrase-input');
  if ((editingPhrase || mustSetPhrase) && existingInput && document.activeElement === existingInput) {
    const countEl = app.querySelector('#gr-room-count');
    if (countEl) countEl.textContent = `${n} in the room`;
    return;
  }

  if (games.length && (spotlightIndex < 0 || spotlightIndex >= games.length)) {
    spotlightIndex = pickInitialSpotlightIndex(games, n);
  }
  const spotGame = games.length ? games[spotlightIndex] : null;
  const spotReady = spotGame ? n >= (spotGame.minPlayers || 2) : false;

  const showEditor = editingPhrase || mustSetPhrase;
  const draftVal = showEditor ? (phraseDraft || savedPhrase) : savedPhrase;
  const phraseCardHTML = showEditor
    ? `<form class="waiting-phrase-card ${mustSetPhrase ? 'needs-phrase' : 'is-editing'}" id="waiting-phrase-form" autocomplete="off">
        <label class="wp-label" for="waiting-phrase-input">${mustSetPhrase ? 'Enter your winning phrase before the game starts' : 'Edit your winning phrase'}</label>
        <input id="waiting-phrase-input" name="winningPhrase" maxlength="80" placeholder="e.g. Told you I’d win!" value="${esc(draftVal)}" required>
        <div class="wp-actions">
          <button class="btn primary small" type="submit" id="waiting-phrase-save" ${phraseBusy ? 'disabled' : ''}>${phraseBusy ? 'Saving…' : 'Save phrase'}</button>
          ${mustSetPhrase ? '' : '<button class="btn ghost small" type="button" id="waiting-phrase-cancel">Cancel</button>'}
        </div>
      </form>`
    : `<div class="waiting-phrase-card" data-winning-phrase="${esc(savedPhrase)}">
        <div class="wp-top">
          <span class="wp-kicker">Your winning phrase</span>
          <button class="wp-edit-btn" id="waiting-phrase-edit" type="button">Edit</button>
        </div>
        <p class="wp-quote">“${esc(savedPhrase)}”</p>
      </div>`;

  const mismatchBannerHTML =
    scannedCode && scannedCode !== String(s.code || '').toUpperCase()
      ? `<div class="waiting-phrase-card needs-phrase" id="switch-room-banner" role="region" aria-label="Switch session">
          <div class="wp-top">
            <span class="wp-kicker">DIFFERENT ROOM SCANNED</span>
          </div>
          <p class="wp-quote" style="font-style:normal;font-size:0.95rem">You scanned room <b>${esc(scannedCode)}</b>, but this phone is still in room <b>${esc(s.code)}</b>.</p>
          <div class="wp-actions" style="margin-top:10px">
            <button class="btn primary small" id="switch-room-btn" type="button">Switch to ${esc(scannedCode)}</button>
            <button class="btn ghost small" id="stay-room-btn" type="button">Stay in ${esc(s.code)}</button>
          </div>
        </div>`
      : '';

  // Live Green Room avatar cluster (max 6 visible animated avatars + "+N" badge; tap to peek seated names)
  const maxChips = window.innerWidth <= 340 ? 5 : 6;
  const shownMembers = members.slice(0, maxChips);
  const extraCount = Math.max(0, n - shownMembers.length);
  const seatsClusterHTML = members.length
    ? `<button type="button" class="gr-seats-btn" id="gr-seats-toggle" aria-expanded="${rosterOpen ? 'true' : 'false'}">
        <span class="gr-avatars" aria-hidden="true">
          ${shownMembers
            .map(
              (m) =>
                `<span class="gr-av ${m.isYou ? 'is-you' : ''}" title="${esc(m.name)}" style="padding:0;overflow:hidden">${avatarHTML(m.avatar || defaultAvatarFor(m.id || m.name), { size: 28, animated: true, decorative: true })}</span>`,
            )
            .join('')}
          ${extraCount > 0 ? `<span class="gr-av is-more">+${extraCount}</span>` : ''}
        </span>
        <span class="gr-seats-label" id="gr-room-count">${n} in the room</span>
      </button>
      ${
        rosterOpen
          ? `<div class="gr-roster-pop" role="status">${members
              .map(
                (m) =>
                  `<span class="gr-roster-chip ${m.isYou ? 'is-you' : ''}"><span class="wh-pl-id">${avatarHTML(m.avatar || defaultAvatarFor(m.id || m.name), { size: 22, animated: true, decorative: true })}<span>${esc(m.name)}${m.isYou ? ' (you)' : ''}</span></span></span>`,
              )
              .join('')}</div>`
          : ''
      }`
    : `<p class="waiting-sub" id="gr-room-count">${n} in the room</p>`;

  // Single tactile Interactive Game Spotlight Card + scalable Library Door (works identically for 8 or 40+ games!)
  const miniIcons = games
    .slice(0, 3)
    .map((g) => `<span class="gr-mini-ico" style="--g-accent:${esc(g.accent || '#E6A83A')}"><img src="/icons/games/${esc(g.id)}.svg" alt="" width="14" height="14"></span>`)
    .join('');

  const spotlightHTML = spotGame
    ? `<section class="gr-discover" aria-label="Game Spotlight">
        <div class="gr-spotlight" id="gr-spotlight-card" style="--g-accent:${esc(spotGame.accent || '#E6A83A')}">
          <div class="gr-spot-top">
            <span class="gr-spot-kicker">GAME SPOTLIGHT</span>
            <span class="gr-spot-badges">
              <span class="gr-spot-pill ${spotReady ? 'is-ready' : ''}">${spotReady ? 'READY NOW' : `NEEDS ${spotGame.minPlayers}+`}</span>
              <span class="gr-spot-idx">${spotlightIndex + 1} / ${games.length}</span>
            </span>
          </div>
          <div class="gr-spot-face">
            <span class="gr-spot-ico"><img src="/icons/games/${esc(spotGame.id)}.svg" alt="" width="30" height="30"></span>
            <div class="gr-spot-info">
              <h2>${esc(tGame(spotGame.id, 'title', spotGame.title))}</h2>
              <span class="gr-spot-spec">${esc(formatPlayersRange(spotGame))} · ${esc(spotGame.durationLabel || '15–30 min')}</span>
            </div>
          </div>
          <div class="gr-spot-actions">
            <button type="button" class="btn primary small gr-spot-play" data-explore-game="${esc(spotGame.id)}">How to Play</button>
            <button type="button" class="btn ghost small gr-spot-next" id="gr-spot-next" aria-label="Next game">↻ Next</button>
          </div>
        </div>
        <button type="button" class="gr-library-btn" id="gr-open-library">
          <span class="gr-mini-stack" aria-hidden="true">${miniIcons}</span>
          <span class="gr-lib-label">Explore all ${games.length} games</span>
          <span class="gr-lib-chev" aria-hidden="true">›</span>
        </button>
      </section>`
    : '';

  app.innerHTML = `
    <div class="lobby-screen waiting-room" data-you="${esc(you.name)}" data-points="${esc(String(you.points ?? 0))}" data-players="${esc(String(n))}">
      <header class="topbar">
        <div class="brand-mini">WHISOO</div>
        <div class="topbar-right"><span data-lang-slot></span>${soundToggleHTML()}<div class="room-chip" data-no-i18n>CODE <b>${esc(s.code)}</b></div></div>
      </header>
      <main class="lobby-main waiting-main">
        ${mismatchBannerHTML}
        <div class="waiting-hero gr-presence">
          <span class="waiting-status"><i class="pulse-dot" aria-hidden="true"></i>${p.tournament?.status === 'active' ? `${esc(p.tournament.stageLabel)} · between heats` : 'Waiting for the host'}</span>
          <button type="button" class="gr-my-av-btn" id="gr-change-avatar-btn" aria-label="Change your avatar" title="Change your avatar">
            ${avatarHTML(you.avatar || landAvatar, { size: 70, animated: true, decorative: true })}
            <span class="gr-my-av-edit">EDIT</span>
          </button>
          <h1>You’re in, ${esc(you.name)}</h1>
          ${seatsClusterHTML}
        </div>
        ${renderTournamentPhoneBanner(p.tournament, p.tournamentYou)}
        ${phraseCardHTML}
        ${spotlightHTML}
        <button class="btn ghost subtle waiting-leave" id="leave-btn" type="button">Leave session</button>
      </main>
    </div>`;
  syncSoundButtons();
  refreshThemeUi();

  document.getElementById('gr-change-avatar-btn')?.addEventListener('click', () => {
    sound.playTap?.();
    openAvatarSwitcher(you.avatar || landAvatar);
  });

  document.getElementById('gr-seats-toggle')?.addEventListener('click', () => {
    sound.playTap?.();
    rosterOpen = !rosterOpen;
    renderWaiting();
  });

  const stepSpotlight = (delta) => {
    if (!games.length) return;
    sound.playTap?.();
    spotlightIndex = (spotlightIndex + delta + games.length) % games.length;
    renderWaiting();
    const card = document.getElementById('gr-spotlight-card');
    if (card) {
      card.classList.remove('is-dealt');
      void card.offsetWidth;
      card.classList.add('is-dealt');
    }
  };

  document.getElementById('gr-spot-next')?.addEventListener('click', () => stepSpotlight(1));
  document.getElementById('gr-open-library')?.addEventListener('click', () => {
    sound.playTap?.();
    openLibraryDrawer(games, n);
  });

  // Swipe left/right on the Spotlight card to deal next/prev game
  const spotEl = document.getElementById('gr-spotlight-card');
  if (spotEl && games.length > 1) {
    let sx = null;
    spotEl.addEventListener(
      'touchstart',
      (e) => {
        if (e.touches.length === 1) sx = e.touches[0].clientX;
      },
      { passive: true },
    );
    spotEl.addEventListener('touchend', (e) => {
      if (sx === null || !e.changedTouches.length) return;
      const dx = e.changedTouches[0].clientX - sx;
      sx = null;
      if (Math.abs(dx) >= 44) stepSpotlight(dx < 0 ? 1 : -1);
    });
  }

  app.querySelectorAll('[data-explore-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const id = btn.dataset.exploreGame;
      const g = games.find((x) => x.id === id);
      if (!g) return;
      sound.playTap?.();
      openExploreSheet(g, n, { fromLibrary: false });
    });
  });

  const switchBtn = document.getElementById('switch-room-btn');
  if (switchBtn) {
    switchBtn.addEventListener('click', async () => {
      const targetCode = scannedCode;
      switchBtn.disabled = true;
      switchBtn.textContent = `Switching to ${targetCode}…`;
      const name = String(you.name || landName || '').trim();
      const phrase = String(savedPhrase || landPhrase || '').trim();
      if (name && phrase) {
        const res = await apiPost(base, '/join', { code: targetCode, name, winningPhrase: phrase }, { role: 'player' });
        if (res.ok) {
          if (res.json?.playerToken) setAuthToken('player', res.json.playerToken);
          scannedCode = '';
          clearUrlSessionParam();
          sound.playLock();
          reconnectSocket(false);
          return;
        }
        landCode = targetCode;
        landName = name;
        landPhrase = phrase;
        leaveToLanding(res.error || '', { keepPrefill: true });
        return;
      }
      await emitAck(socket, 'session:leave').catch(() => {});
      landCode = targetCode;
      landName = name;
      landPhrase = phrase;
      leaveToLanding('', { keepPrefill: true });
    });
  }
  const stayBtn = document.getElementById('stay-room-btn');
  if (stayBtn) {
    stayBtn.addEventListener('click', () => {
      scannedCode = '';
      clearUrlSessionParam();
      renderWaiting();
    });
  }

  const editBtn = document.getElementById('waiting-phrase-edit');
  if (editBtn) {
    editBtn.addEventListener('click', () => {
      editingPhrase = true;
      phraseDraft = savedPhrase;
      renderWaiting();
      document.getElementById('waiting-phrase-input')?.focus();
    });
  }
  const phraseForm = document.getElementById('waiting-phrase-form');
  const phraseInput = document.getElementById('waiting-phrase-input');
  if (phraseInput) {
    phraseInput.addEventListener('input', () => {
      phraseDraft = phraseInput.value;
    });
  }
  const cancelBtn = document.getElementById('waiting-phrase-cancel');
  if (cancelBtn) {
    cancelBtn.addEventListener('click', () => {
      editingPhrase = false;
      phraseDraft = '';
      renderWaiting();
    });
  }
  if (phraseForm && phraseInput) {
    phraseForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (phraseBusy) return;
      const next = phraseInput.value.replace(/\s+/g, ' ').trim();
      if (!next) {
        toast('Enter your winning phrase first.', 'error');
        phraseInput.focus();
        return;
      }
      phraseBusy = true;
      const saveBtn = document.getElementById('waiting-phrase-save');
      if (saveBtn) {
        saveBtn.disabled = true;
        saveBtn.textContent = 'Saving…';
      }
      const res = await emitAck(socket, 'player:set_winning_phrase', { winningPhrase: next });
      phraseBusy = false;
      if (!res.ok) {
        toast(res.error || 'Could not save your winning phrase.', 'error');
        if (saveBtn) {
          saveBtn.disabled = false;
          saveBtn.textContent = 'Save phrase';
        }
        return;
      }
      editingPhrase = false;
      phraseDraft = '';
      landPhrase = res.winningPhrase || next;
      if (payload?.you) payload.you.winningPhrase = landPhrase;
      sound.playLock();
      toast('Winning phrase saved.', 'ok');
      renderWaiting();
    });
  }

  document.getElementById('leave-btn').addEventListener('click', async () => {
    const res = await emitAck(socket, 'session:leave');
    if (!res.ok) {
      toast(res.error || 'Could not leave right now.', 'error');
      return;
    }
    leaveToLanding('');
  });
}

function renderPodiumRecapPng({ sessionName, winnerNames, winningPhrase, gamesPlayed, yourPlace, yourPoints, playerCount }) {
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) return null;

  // Background — ON-AIR STUDIO midnight obsidian + warm spotlight glow
  ctx.fillStyle = '#0C0B0A';
  ctx.fillRect(0, 0, W, H);
  const glow = ctx.createRadialGradient(W / 2, 420, 40, W / 2, 420, 760);
  glow.addColorStop(0, 'rgba(230, 168, 58, 0.22)');
  glow.addColorStop(1, 'rgba(12, 11, 10, 0)');
  ctx.fillStyle = glow;
  ctx.fillRect(0, 0, W, H);

  // Studio border frame
  ctx.strokeStyle = 'rgba(244, 239, 228, 0.2)';
  ctx.lineWidth = 4;
  ctx.strokeRect(56, 56, W - 112, H - 112);

  // Header bar: WHISOO + ON AIR
  ctx.fillStyle = '#E6A83A';
  ctx.font = '700 32px ui-monospace, Menlo, monospace';
  ctx.fillText('WHISOO · NIGHT RECAP', 110, 148);
  ctx.fillStyle = '#E03C31';
  ctx.beginPath();
  ctx.arc(W - 230, 137, 10, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = '#F4EFE4';
  ctx.font = '700 28px ui-monospace, Menlo, monospace';
  ctx.fillText('ON AIR', W - 206, 147);

  ctx.strokeStyle = 'rgba(244, 239, 228, 0.14)';
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(110, 188);
  ctx.lineTo(W - 110, 188);
  ctx.stroke();

  // Session Title + Crown
  ctx.fillStyle = '#9B9286';
  ctx.font = '600 34px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(sessionName || 'Whisoo Session').slice(0, 34), 110, 270);

  ctx.fillStyle = '#E6A83A';
  ctx.font = '700 30px ui-monospace, Menlo, monospace';
  ctx.fillText('TONIGHT’S CHAMPION', 110, 390);

  ctx.fillStyle = '#F4EFE4';
  ctx.font = '800 84px system-ui, -apple-system, sans-serif';
  ctx.fillText(String(winnerNames || 'Champion').slice(0, 20), 110, 495);

  // Winning Phrase Quote Card
  const cardY = 580;
  const cardH = 440;
  ctx.fillStyle = '#161412';
  ctx.fillRect(110, cardY, W - 220, cardH);
  ctx.fillStyle = '#E6A83A';
  ctx.fillRect(110, cardY, 10, cardH);
  ctx.strokeStyle = 'rgba(244, 239, 228, 0.16)';
  ctx.strokeRect(110, cardY, W - 220, cardH);

  ctx.fillStyle = '#9B9286';
  ctx.font = '700 26px ui-monospace, Menlo, monospace';
  ctx.fillText('SEALED WINNING PHRASE', 156, cardY + 70);

  // Word-wrap winning phrase
  const quoteText = winningPhrase ? `“${winningPhrase}”` : '“Crowned on the Victory Podium.”';
  ctx.fillStyle = '#F4EFE4';
  ctx.font = 'italic 52px Georgia, serif';
  const words = quoteText.split(/\s+/);
  let line = '';
  let y = cardY + 158;
  const maxW = W - 310;
  for (const w of words) {
    const test = line ? `${line} ${w}` : w;
    if (ctx.measureText(test).width > maxW && line) {
      ctx.fillText(line, 156, y);
      line = w;
      y += 68;
      if (y > cardY + cardH - 40) break;
    } else {
      line = test;
    }
  }
  if (line && y <= cardY + cardH - 30) ctx.fillText(line, 156, y);

  // Games Played + Stats
  let statsY = 1130;
  ctx.fillStyle = '#9B9286';
  ctx.font = '700 26px ui-monospace, Menlo, monospace';
  ctx.fillText('LINEUP PLAYED', 110, statsY);
  statsY += 54;
  const uniqueGames = [...new Set((gamesPlayed || []).filter(Boolean))];
  const gameList = uniqueGames.length ? uniqueGames.slice(0, 5).join('  ·  ') : 'Whisoo Mind-Games';
  ctx.fillStyle = '#DDD5C7';
  ctx.font = '600 36px system-ui, -apple-system, sans-serif';
  ctx.fillText(gameList.slice(0, 44), 110, statsY);

  statsY += 120;
  ctx.fillStyle = '#161412';
  ctx.fillRect(110, statsY, W - 220, 170);
  ctx.strokeStyle = 'rgba(244, 239, 228, 0.14)';
  ctx.strokeRect(110, statsY, W - 220, 170);
  ctx.fillStyle = '#9B9286';
  ctx.font = '700 24px ui-monospace, Menlo, monospace';
  ctx.fillText('MY FINISH', 156, statsY + 62);
  ctx.fillText('ROOM SIZE', W / 2 + 40, statsY + 62);
  ctx.fillStyle = '#E6A83A';
  ctx.font = '800 56px system-ui, -apple-system, sans-serif';
  ctx.fillText(yourPlace ? `#${yourPlace} · ${yourPoints} pts` : `${yourPoints} pts`, 156, statsY + 132);
  ctx.fillStyle = '#F4EFE4';
  ctx.fillText(`${playerCount || 4} players`, W / 2 + 40, statsY + 132);

  // Footer Studio Frame
  ctx.strokeStyle = 'rgba(244, 239, 228, 0.14)';
  ctx.beginPath();
  ctx.moveTo(110, H - 230);
  ctx.lineTo(W - 110, H - 230);
  ctx.stroke();
  ctx.fillStyle = '#F4EFE4';
  ctx.font = '800 44px system-ui, -apple-system, sans-serif';
  ctx.fillText('PLAYED ON WHISOO.COM', 110, H - 152);
  ctx.fillStyle = '#9B9286';
  ctx.font = '500 28px system-ui, -apple-system, sans-serif';
  ctx.fillText('1 TV + every phone browser · zero app downloads · first night free', 110, H - 104);

  return canvas;
}

function renderFinal() {
  document.body.dataset.screen = 'session';
  screenKey = 'final';
  editingPhrase = false;
  phraseDraft = '';
  const p = payload;
  const s = p.session;
  const you = p.you || {};
  const ranking = p.finalRanking || [];
  const myPlace = p.finalPlace || ranking.find((r) => r.id === you.id) || null;
  const winners = ranking.filter((r) => r.rank === 1);
  const winnersWithPhrases = winners.filter((w) => w.winningPhrase);
  const youWon = myPlace?.rank === 1;
  const key = `${s.code}:${p.finalizedAt || 0}`;
  if (key !== finalSoundKey) {
    finalSoundKey = key;
    sound.playWin();
  }
  const ctaEnabled = p.podiumCtaEnabled !== false;
  if (ctaEnabled && key !== podiumShownKey) {
    podiumShownKey = key;
    if (typeof window.__whisooTrack === 'function') {
      window.__whisooTrack('podium_cta_shown', s.code || 'podium');
    }
  }
  const pts = myPlace?.points ?? you.points ?? 0;
  const gamesPlayed = Array.isArray(p.gamesPlayed) ? p.gamesPlayed : [];
  const winnerNames = winners.map((w) => w.name).join(' & ') || 'Champion';
  const leadPhrase = winnersWithPhrases[0]?.winningPhrase || '';

  const quoteCardHTML = winnersWithPhrases.length
    ? winnersWithPhrases.length === 1
      ? `<section class="final-quote-card ${youWon ? 'is-you' : ''}">
          <div class="fq-kicker">${youWon ? '♛ Your winning phrase' : `♛ ${esc(winnersWithPhrases[0].name)}’s winning phrase`}</div>
          <blockquote class="fq-text">“${esc(winnersWithPhrases[0].winningPhrase)}”</blockquote>
        </section>`
      : `<section class="final-quote-card ${youWon ? 'is-you' : ''}">
          <div class="fq-kicker">♛ Winning phrases</div>
          <div class="fq-list">
            ${winnersWithPhrases
              .map(
                (w) =>
                  `<div class="fq-item"><span class="fq-by">${esc(w.name)}</span><blockquote class="fq-text">“${esc(w.winningPhrase)}”</blockquote></div>`,
              )
              .join('')}
          </div>
        </section>`
    : '';

  const recapActionHTML = `
    <div class="podium-share-row">
      <button type="button" class="btn ghost big" id="podium-share-btn" style="width:100%">
        Share 9:16 Night Recap Card
      </button>
    </div>`;

  const hostCtaHTML = ctaEnabled
    ? `<section class="podium-host-cta" aria-label="Host Whisoo for your own crew">
        <div class="phc-kicker">HOST YOUR OWN NIGHT FREE</div>
        <h2 class="phc-title">Host this for your own crew</h2>
        <p class="phc-sub">Claim a Free First-Night Pass (all games, up to 10 players, valid 14 days). When your room runs with 4+ players, tonight’s host unlocks a bonus pass too.</p>
        ${
          podiumClaimedEmail
            ? `<p class="phc-success" role="status">✓ Sent your Free Host Pass to <b>${esc(podiumClaimedEmail)}</b> — check your inbox!</p>`
            : `<form class="phc-form" id="podium-claim-form" novalidate>
                <input
                  class="phc-input"
                  id="podium-email-input"
                  type="email"
                  autocomplete="email"
                  inputmode="email"
                  placeholder="you@example.com"
                  aria-label="Your email for a Free First-Night Pass"
                  required
                />
                <button type="submit" class="btn primary" id="podium-claim-btn">Email Free Pass</button>
              </form>
              <label class="phc-optin" style="display:flex;align-items:flex-start;gap:8px;margin-top:8px;font-size:0.78rem;color:var(--muted);cursor:pointer">
                <input type="checkbox" id="podium-optin" style="margin-top:2px" />
                <span>Send me new game drops &amp; host tips (optional — 1-click unsubscribe anytime)</span>
              </label>
              <p class="phc-error" id="podium-claim-err" role="alert" hidden></p>`
        }
      </section>`
    : '';

  app.innerHTML = `
    <div class="lobby-screen waiting-room final-screen" data-you="${esc(you.name || '')}" data-points="${esc(String(pts))}">
      <header class="topbar">
        <div class="brand-mini">WHISOO</div>
        <div class="topbar-right">${soundToggleHTML()}<div class="room-chip" data-no-i18n>CODE <b>${esc(s.code)}</b></div></div>
      </header>
      <main class="lobby-main final-main">
        <div class="eyebrow">Session over</div>
        <div style="margin:6px auto 4px">${avatarHTML(you.avatar || landAvatar, { size: 74, animated: true, decorative: true })}</div>
        <h1>${myPlace ? `You finished <span class="final-place">#${esc(String(myPlace.rank))}</span>` : 'That’s a wrap'}</h1>
        <p class="final-points"><b>◆ ${esc(String(pts))} gem${Math.abs(Number(pts)) === 1 ? '' : 's'} tonight</b>${you.globalPoints != null ? ` · ◆ ${esc(String(you.globalPoints))} all-time` : ''}</p>
        ${quoteCardHTML}
        ${recapActionHTML}
        ${hostCtaHTML}
        <p class="final-note">Final ranking and full standings are on the TV.</p>
        <button class="btn ghost subtle waiting-leave" id="final-join-another-btn" type="button">Join another room</button>
      </main>
    </div>`;
  syncSoundButtons();
  refreshThemeUi();

  document.getElementById('final-join-another-btn')?.addEventListener('click', async () => {
    landName = String(you.name || landName || '').trim();
    landPhrase = String(you.winningPhrase || landPhrase || '').trim();
    landCode = scannedCode || '';
    if (socket?.connected) await emitAck(socket, 'session:leave').catch(() => {});
    leaveToLanding('', { keepPrefill: true, reconnect: false });
  });

  document.getElementById('podium-share-btn')?.addEventListener('click', async () => {
    const canvas = renderPodiumRecapPng({
      sessionName: s.name,
      winnerNames,
      winningPhrase: leadPhrase,
      gamesPlayed,
      yourPlace: myPlace?.rank || null,
      yourPoints: pts,
      playerCount: s.memberCount || ranking.length,
    });
    if (!canvas) {
      toast('Recap card unavailable on this browser.', 'error');
      return;
    }
    canvas.toBlob(async (blob) => {
      if (!blob) return;
      const filename = `whisoo-night-${String(s.code || 'recap').toLowerCase()}.png`;
      try {
        const file = new File([blob], filename, { type: 'image/png' });
        if (navigator.canShare && navigator.canShare({ files: [file] })) {
          await navigator.share({
            files: [file],
            title: `${s.name || 'Whisoo'} — Night Recap`,
            text: `Played on whisoo.com`,
          });
          return;
        }
      } catch {}
      const url = URL.createObjectURL(blob);
      const a = document.createElement('a');
      a.href = url;
      a.download = filename;
      document.body.appendChild(a);
      a.click();
      a.remove();
      setTimeout(() => URL.revokeObjectURL(url), 1000);
      toast('9:16 Night Recap saved!', 'info');
    }, 'image/png');
  });

  const claimForm = document.getElementById('podium-claim-form');
  if (claimForm) {
    claimForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (podiumBusy) return;
      const input = document.getElementById('podium-email-input');
      const errEl = document.getElementById('podium-claim-err');
      const btn = document.getElementById('podium-claim-btn');
      const email = String(input?.value || '').trim();
      if (!email) {
        if (errEl) {
          errEl.textContent = 'Enter your email address.';
          errEl.hidden = false;
        }
        return;
      }
      podiumBusy = true;
      if (errEl) errEl.hidden = true;
      if (btn) {
        btn.disabled = true;
        btn.textContent = 'Sending…';
      }
      try {
        let did = '';
        try {
          did = localStorage.getItem('whisoo_did_v1') || '';
          if (!did) {
            did = crypto?.randomUUID ? crypto.randomUUID().replace(/-/g, '') : `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
            localStorage.setItem('whisoo_did_v1', did);
          }
        } catch {}
        const res = await apiPost(base, '/leads/trial', {
          email,
          leadType: 'podium_guest',
          marketingOptIn: !!document.getElementById('podium-optin')?.checked,
          utmSource: 'in_room',
          utmMedium: 'podium',
          utmCampaign: 'guest_to_host',
          utmContent: 'winner_card',
          referredBySessionId: p.sessionId || '',
          deviceId: did,
          sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
        });
        if (!res.ok) {
          if (errEl) {
            errEl.textContent = res.error || 'Could not send your Free Host Pass.';
            errEl.hidden = false;
          }
          return;
        }
        podiumClaimedEmail = res.json?.email || email;
        renderFinal();
      } catch {
        if (errEl) {
          errEl.textContent = 'Network error — try again.';
          errEl.hidden = false;
        }
      } finally {
        podiumBusy = false;
        if (btn) {
          btn.disabled = false;
          btn.textContent = 'Email Free Pass';
        }
      }
    });
  }
}

function renderTournamentPhoneBanner(t, tYou) {
  if (!t || !tYou) return '';
  if (tYou.status === 'champion') {
    return `<div class="tourn-phone-card is-gold">
      <div class="tpc-kicker">♛ TOURNAMENT CHAMPION</div>
      <h2>You won the ${esc(t.gameTitle)} Grand Final!</h2>
      <p>Eyes on the TV for the podium and points.</p>
    </div>`;
  }
  if (tYou.status === 'up_next') {
    const mates = (tYou.teammates || []).map((m) => m.name).join(', ');
    return `<div class="tourn-phone-card is-gold">
      <div class="tpc-kicker">UP NEXT · ${esc(tYou.stageLabel)}</div>
      <h2>You’re up next — ${esc(tYou.heatLabel)} of ${tYou.heatTotal}</h2>
      <p>Top ${tYou.advanceCount} from your heat advance. Stay ready while the current heat finishes on the TV.</p>
      ${mates ? `<div class="tpc-roster"><span>Your batch:</span> ${esc(mates)}</div>` : ''}
    </div>`;
  }
  if (tYou.status === 'waiting_heat') {
    const mates = (tYou.teammates || []).map((m) => m.name).join(', ');
    return `<div class="tourn-phone-card">
      <div class="tpc-kicker">WAITING YOUR TURN · ${esc(tYou.stageLabel)}</div>
      <h2>${esc(tYou.heatLabel)} of ${tYou.heatTotal}</h2>
      <p>${tYou.heatsAhead} heat${tYou.heatsAhead === 1 ? '' : 's'} ahead of you · Top ${tYou.advanceCount} advance. Watch the action on the TV!</p>
      ${mates ? `<div class="tpc-roster"><span>Your batch:</span> ${esc(mates)}</div>` : ''}
    </div>`;
  }
  if (tYou.status === 'qualified') {
    return `<div class="tourn-phone-card is-ok">
      <div class="tpc-kicker">✓ QUALIFIED · ${esc(tYou.nextStageLabel || 'NEXT STAGE')}</div>
      <h2>You advanced from ${esc(tYou.fromHeatLabel)}!</h2>
      <p>Waiting for the remaining ${esc(tYou.stageLabel)} heats to finish. Watch on the TV.</p>
    </div>`;
  }
  if (tYou.status === 'eliminated') {
    return `<div class="tourn-phone-card is-elim">
      <div class="tpc-kicker">ELIMINATED · ${esc(tYou.stageLabel)}</div>
      <h2>Knocked out in ${esc(tYou.heatLabel)}${tYou.rank ? ` (#${tYou.rank})` : ''}</h2>
      <p>Cheer on the remaining contenders on the TV — you’ll be back in for the next game!</p>
    </div>`;
  }
  return '';
}

function renderSpectator() {
  document.body.dataset.screen = 'session';
  const p = payload;
  const s = p.session;
  const you = p.you;
  const g = p.game;
  const t = p.tournament;
  const tYou = p.tournamentYou;
  const n = s.memberCount ?? (s.members || []).length;
  const liveNow = g?.players?.length ? g.players.join(', ') : '';
  const tCard = renderTournamentPhoneBanner(t, tYou);
  const headline = tYou
    ? tYou.status === 'up_next'
      ? 'You’re up next!'
      : tYou.status === 'waiting_heat'
        ? 'Wait your turn'
        : tYou.status === 'qualified'
          ? 'You qualified!'
          : tYou.status === 'eliminated'
            ? 'Out of this bracket'
            : 'Watch on the TV'
    : 'You’re in line for the next game';
  const sub = t
    ? `${t.stageLabel} · Heat ${t.heatNumber} of ${t.heatTotal} is live on the TV right now.`
    : `${g?.title || 'A game'} is being played now. The host will bring you in when it ends.`;

  app.innerHTML = `
    <div class="lobby-screen waiting-room spectator-screen" data-you="${esc(you.name)}" data-points="${esc(String(you.points ?? 0))}" data-players="${esc(String(n))}">
      <header class="topbar">
        <div class="brand-mini">WHISOO</div>
        <div class="topbar-right">${soundToggleHTML()}<div class="room-chip" data-no-i18n>CODE <b>${esc(s.code)}</b></div></div>
      </header>
      <main class="lobby-main spectator-main">
        <div class="eyebrow">${esc(g?.title || 'A game')} · ${t ? esc(t.stageLabel) : 'in progress'}</div>
        <h1>${esc(headline)}</h1>
        <p>${esc(sub)}</p>
        ${tCard}
        ${liveNow ? `<div class="tpc-live-strip"><span>Playing now on TV:</span> ${esc(liveNow)}</div>` : ''}
        ${g?.gameId ? '<button class="btn primary big" id="spec-rules-btn" type="button" style="width:100%;max-width:340px">How to play</button>' : ''}
        <button class="btn ghost subtle waiting-leave" id="leave-btn" type="button">Leave session</button>
      </main>
    </div>`;
  syncSoundButtons();
  refreshThemeUi();
  document.getElementById('spec-rules-btn')?.addEventListener('click', async () => {
    const mod = await ensureGame(g.gameId);
    if (mod && typeof mod.showRules === 'function') mod.showRules({ playersCount: n });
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

// ---------------------------------------------------------------------------
// Pre-game briefing gate (room.phase === 'briefing') — the full rules on the
// phone while the host waits for everyone to read, before the draw opens.
// ---------------------------------------------------------------------------

async function renderBriefing(p, seq) {
  const room = p.room || {};
  const code = room.code || '';
  const gameId = room.gameId || '';
  const title = room.gameTitle || room.title || 'The game';
  const playersCount = room.playerCount ?? 8;
  const first = screenKey !== 'briefing' || gameKey !== code;
  // Don't reset the user's current swipe card on routine heartbeat/roster updates.
  if (!first && briefingDeck && app.querySelector(`[data-briefing-game="${gameId}"]`)) {
    return;
  }
  if (briefingDeck) {
    briefingDeck.destroy();
    briefingDeck = null;
  }
  screenKey = 'briefing';
  gameKey = code;
  gameMounted = false;
  gameRoot = null;
  document.body.dataset.screen = 'game';
  app.innerHTML = `
    <div class="briefing-screen" data-briefing-game="${esc(gameId)}" data-room="${esc(code)}">
      <header class="topbar">
        <div class="brand-mini">WHISOO</div>
        <div class="topbar-right">${soundToggleHTML()}<div class="room-chip" data-no-i18n>CODE <b>${esc(p.session?.code || code)}</b></div></div>
      </header>
      <main class="lobby-main briefing-main">
        <div class="briefing-head">
          <span class="waiting-status"><i class="pulse-dot" aria-hidden="true"></i>How to play</span>
          <h1 class="briefing-title">${esc(title)}</h1>
          <p class="briefing-sub">Swipe through the 4 cards — the host starts when everyone is ready.</p>
        </div>
        <div class="briefing-actions">
          <button type="button" class="btn big" id="briefing-characters-btn" hidden>Roles &amp; characters</button>
        </div>
        <div class="briefing-scroll" id="briefing-rules" tabindex="0" role="region" aria-label="How to play">
          <div id="briefing-deck-slot"></div>
          <div id="briefing-more-slot"></div>
        </div>
      </main>
    </div>`;
  syncSoundButtons();
  refreshThemeUi();
  if (first) {
    try {
      sound.playOpen?.();
    } catch {}
  }

  // Mount swipeable visual flashcards immediately (zero wait!).
  const deckSlot = document.getElementById('briefing-deck-slot');
  if (deckSlot && flashcardsForGame(gameId)) {
    briefingDeck = mountFlashcardDeck(deckSlot, gameId, { variant: 'phone' });
  }

  let mod = null;
  try {
    mod = await ensureGame(gameId);
  } catch {
    mod = null;
  }
  if (seq !== stateSeq) return; // a newer state arrived while the module loaded
  if (screenKey !== 'briefing' || payload?.room?.code !== code || payload?.room?.phase !== 'briefing') return;

  const charsBtn = document.getElementById('briefing-characters-btn');
  if (charsBtn && mod && typeof mod.showCharacters === 'function') {
    charsBtn.hidden = false;
    charsBtn.addEventListener('click', () => {
      mod.showCharacters({ roleTable: mod.roleTableForClient ? mod.roleTableForClient(playersCount) : null, playersCount });
    });
  }

  let html = plainRulesHTML(gameId) || '';
  if (!html) {
    try {
      if (typeof mod?.briefingHTML === 'function') html = mod.briefingHTML({ playersCount }) || '';
    } catch {
      html = '';
    }
  }

  const moreSlot = document.getElementById('briefing-more-slot');
  if (briefingDeck) {
    if (moreSlot && html) {
      moreSlot.innerHTML = `
        <button type="button" class="btn ghost briefing-full-rules-btn" id="briefing-toggle-full" aria-expanded="false">Read all the rules ▾</button>
        <div class="briefing-doc briefing-full-doc" id="briefing-full-doc" hidden>${html}</div>`;
      const toggleBtn = document.getElementById('briefing-toggle-full');
      const fullDoc = document.getElementById('briefing-full-doc');
      toggleBtn?.addEventListener('click', () => {
        const open = fullDoc.hidden;
        fullDoc.hidden = !open;
        toggleBtn.setAttribute('aria-expanded', String(open));
        toggleBtn.textContent = open ? 'Hide full rules ▴' : 'Read all the rules ▾';
      });
    }
    return;
  }

  const box = document.getElementById('briefing-rules');
  if (!box) return;
  if (html) {
    box.innerHTML = `<div class="briefing-doc">${html}</div>`;
  }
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
    // Named exports (briefingHTML, roleTableForClient…) + the default module API.
    gameMod = { ...m, ...(m.default || {}) };
    gameModId = gameId;
  }
  return gameMod;
}

function destroyBriefingDeck() {
  if (briefingDeck) {
    try {
      briefingDeck.destroy();
    } catch {}
    briefingDeck = null;
  }
}

function teardownGameUi() {
  destroyBriefingDeck();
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

async function enterGameUi(p, seq) {
  destroyBriefingDeck();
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
  if (seq !== stateSeq) return; // a newer state arrived while the module loaded — never render stale state over it
  if (screenKey !== 'game' || !gameRoot) return;
  if (!gameMounted) {
    mod.mount(gameRoot, gameCtx);
    gameMounted = true;
  }
  mod.update(payload, clockSkew);
}
