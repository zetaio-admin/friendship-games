// Platform TV shell: enter session code → session waiting room (join QR, members,
// tonight's standings, game rules slides) → mount the active game's TV module for play.
// Visual language: "Midnight Studio" (see /css/kit.css + /css/tv.css).
import {
  detectBase,
  makeSocket,
  forceReconnect,
  emitAck,
  isEmbedded,
  safeStorageGet,
  safeStorageSet,
  safeStorageRemove,
} from '/js/shared/conn.js';
import { esc } from '/js/shared/util.js';
import { confetti } from '/js/shared/reveal.js';
import { TvSound } from '/js/tv-sound.js';
import { initTheme, refreshThemeUi, themeIconFor, toggleTheme } from '/js/shared/theme.js';
import { tGame } from '/js/shared/i18n.js';
import { avatarHTML, defaultAvatarFor } from '/js/shared/avatars.js';
import { mountFlashcardDeck, flashcardsForGame } from '/js/shared/flashcards.js';

initTheme();

const root = document.getElementById('tv');
const sound = new TvSound();
window.__dpSound = sound;

let base = '';
let socket = null;
let payload = null;
let phase = null; // 'waiting' | 'briefing' | 'dealing' | 'playing' | 'ended' | 'final'
const embedded = isEmbedded();
if (embedded) document.documentElement.dataset.embed = '1';

const tvParams = new URLSearchParams(location.search);
const urlTvCode = (tvParams.get('code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const urlTvToken = (tvParams.get('token') || '').trim();
const savedTvCode = (safeStorageGet('dp_tv_code') || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
const savedTvToken = (safeStorageGet('dp_tv_token') || '').trim();

let attachedCode = urlTvCode || savedTvCode;
let attachedToken = urlTvToken || (attachedCode && attachedCode === savedTvCode ? savedTvToken : '');
let pendingPair = null; // { code, pairCode, requestId } while awaiting host approval
let currentScreen = ''; // 'landing' | 'pairing' | 'waiting' | 'briefing' | 'game' | 'final'

function persistTvPairing(code, token) {
  attachedCode = code || '';
  attachedToken = token || '';
  if (attachedCode) safeStorageSet('dp_tv_code', attachedCode);
  else safeStorageRemove('dp_tv_code');
  if (attachedToken) safeStorageSet('dp_tv_token', attachedToken);
  else safeStorageRemove('dp_tv_token');
  // Strip secret token from the address bar once stored locally so over-the-shoulder
  // viewers or TV screenshots never expose the pairing token.
  try {
    const u = new URL(location.href);
    if (u.searchParams.has('token')) {
      u.searchParams.delete('token');
      if (attachedCode && !u.searchParams.has('code')) u.searchParams.set('code', attachedCode);
      history.replaceState(null, '', u.pathname + (u.searchParams.toString() ? `?${u.searchParams.toString()}` : ''));
    }
  } catch {}
}

let landingEl = null;
let waitingEl = null;
let gameLayerEl = null;
let cornerEl = null;
let hintEl = null;
let tournChyronEl = null;

let slides = [];
let slideIndex = 0;
let slideTimer = null;
let slideKey = '';
let prevMembers = new Set();
let prevSessionId = null;
let finalKey = '';
// Pre-game briefing gate (phase 'briefing'): full-screen slides before the draw.
let briefingSlides = [];
let briefingIndex = 0;
let briefingTimer = null;
let briefingKey = '';
// Snapshot ordering (server sends strictly increasing `rev` + boot `epoch` on
// every tv:state): drop out-of-order / duplicate snapshots from older emits.
let lastRev = -1;
let lastEpoch = '';
function resetRev() {
  lastRev = -1;
  lastEpoch = '';
}
// Connection status + manual reconnect (button is in the corner controls on
// every TV screen; the platform corner stays visible during the briefing).
let connState = 'connecting'; // 'online' | 'connecting' | 'offline'
let hadConnect = false;
let manualReconnect = false;
let offlineTimer = null;
let offlineNotified = false;
const OFFLINE_GRACE_MS = 2000; // fast auto-reconnect should not flash the offline pill
// Returns true when the payload is stale and should be ignored. Payloads
// without rev/epoch (older servers) pass straight through.
function isStaleState(p) {
  if (!p || typeof p.rev !== 'number' || typeof p.epoch !== 'string') return false;
  if (p.epoch === lastEpoch && p.rev < lastRev) return true;
  lastRev = p.rev;
  lastEpoch = p.epoch;
  return false;
}

let gameMod = null;
let gameModId = null;
let gameMounted = false;
let gameMountEl = null;
let mountedMod = null;
let mountedGameId = null;
let modPromises = new Map();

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
  if (!embedded && 'serviceWorker' in navigator) {
    try {
      navigator.serviceWorker.register('/sw.js').catch(() => {});
    } catch {}
  }
  if (!attachedCode) showLanding();
}

const TV_ICONS = {
  soundOn:
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><path d="M15.5 8.5a5 5 0 0 1 0 7"/><path d="M19 5a10 10 0 0 1 0 14"/></svg>',
  soundOff:
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polygon points="11 5 6 9 2 9 2 15 6 15 11 19 11 5"/><line x1="23" y1="9" x2="17" y2="15"/><line x1="17" y1="9" x2="23" y2="15"/></svg>',
  fullscreen:
    '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="15 3 21 3 21 9"/><polyline points="9 21 3 21 3 15"/><line x1="21" y1="3" x2="14" y2="10"/><line x1="3" y1="21" x2="10" y2="14"/></svg>',
  reconnect:
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><polyline points="23 4 23 10 17 10"/><path d="M20.49 15a9 9 0 1 1-2.12-9.36L23 10"/></svg>',
  close:
    '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" aria-hidden="true"><line x1="18" y1="6" x2="6" y2="18"/><line x1="6" y1="6" x2="18" y2="18"/></svg>',
};

function buildSkeleton() {
  root.innerHTML = `
    <canvas class="tv-bg" aria-hidden="true"></canvas>
    <div class="tv-layer" id="tv-landing"></div>
    <div class="tv-layer" id="tv-waiting" hidden></div>
    <div class="tv-layer tv-game-layer" id="tv-game-layer" hidden></div>
    <div class="tv-tourn-chyron" id="tv-tourn-chyron" hidden aria-live="polite"></div>
    <div class="tv-corner">
      <button type="button" data-theme-toggle title="Toggle light / dark mode (T)" aria-label="Toggle light or dark mode">${themeIconFor()}</button>
      <button type="button" data-tv-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">${TV_ICONS.soundOn}</button>
      <button type="button" data-tv-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen"${embedded ? ' hidden' : ''}>${TV_ICONS.fullscreen}</button>
      <button type="button" data-tv-btn="leave" class="tv-close-btn" title="Change session" aria-label="Leave this session" hidden>${TV_ICONS.close}</button>
    </div>
    <div class="tv-sound-hint" id="tv-sound-hint">${TV_ICONS.soundOn}<span>Click anywhere to switch sound on</span></div>`;
  landingEl = root.querySelector('#tv-landing');
  waitingEl = root.querySelector('#tv-waiting');
  gameLayerEl = root.querySelector('#tv-game-layer');
  cornerEl = root.querySelector('.tv-corner');
  hintEl = root.querySelector('#tv-sound-hint');
  tournChyronEl = root.querySelector('#tv-tourn-chyron');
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
    else if (!embedded && (k === 'f' || k === 'F')) toggleFullscreen();
    else if (k === 't' || k === 'T') toggleTheme();
    else if (currentScreen === 'briefing') {
      if (k === 'ArrowRight' || k === ' ' || k === 'Enter' || k === 'PageDown') {
        e.preventDefault();
        briefingStep(1);
      } else if (k === 'ArrowLeft' || k === 'PageUp') {
        e.preventDefault();
        briefingStep(-1);
      }
    } else if (currentScreen === 'waiting' && (k === 'ArrowRight' || k === 'ArrowLeft')) {
      slideIndex += k === 'ArrowRight' ? 1 : -1;
      updateSlideBox();
    }
  };
  window.addEventListener('keydown', keyHandler);
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-fg-reconnect]');
    if (!btn) return;
    e.preventDefault();
    manualReconnectNow();
  });
  // Briefing slide controls (delegated: the briefing DOM is re-rendered per slide)
  gameLayerEl?.addEventListener('click', (e) => {
    if (currentScreen !== 'briefing') return;
    if (e.target.closest?.('[data-briefing-prev]')) briefingStep(-1);
    else if (e.target.closest?.('[data-briefing-next]')) briefingStep(1);
  });
}

function toggleMute() {
  const muted = sound.toggleMute();
  const btn = cornerEl?.querySelector('[data-tv-btn="sound"]');
  if (btn) {
    btn.innerHTML = muted ? TV_ICONS.soundOff : TV_ICONS.soundOn;
    btn.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
  }
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}

function wireSocket() {
  socket.on('connect', () => {
    if (offlineTimer) clearTimeout(offlineTimer);
    offlineTimer = null;
    offlineNotified = false;
    resetRev();
    hadConnect = true;
    manualReconnect = false;
    setConnState('online');
    if (attachedCode) doAttach(attachedCode, true);
  });
  socket.on('tv:state', (p) => {
    pendingPair = null;
    onTvState(p);
  });
  socket.on('tv:paired', (d) => {
    pendingPair = null;
    if (d?.code && d?.token) persistTvPairing(d.code, d.token);
  });
  socket.on('tv:pair_denied', (d) => {
    pendingPair = null;
    persistTvPairing('', '');
    showLanding(d?.message || 'The host declined the TV pairing request.');
  });
  socket.on('tv:session_closed', (d) => {
    detachToLanding(d?.reason || 'The session was closed.');
  });
  socket.on('disconnect', () => {
    if (manualReconnect) {
      setConnState('connecting');
      return;
    }
    setConnState('connecting');
    if (offlineTimer) clearTimeout(offlineTimer);
    offlineTimer = setTimeout(() => {
      offlineTimer = null;
      if (socket && socket.connected) return;
      offlineNotified = true;
      setConnState('offline');
    }, OFFLINE_GRACE_MS);
  });
  socket.on('connect_error', () => {
    if (!hadConnect || offlineNotified) setConnState('offline');
    if (currentScreen === 'landing') showLanding('Cannot reach the game server. Check the connection.');
  });
  if (socket.io && typeof socket.io.on === 'function') {
    socket.io.on('reconnect_attempt', () => setConnState('connecting'));
  }
}

function updateConnUI() {
  document.querySelectorAll('[data-fg-reconnect]').forEach((btn) => {
    btn.classList.toggle('is-connecting', connState === 'connecting');
    btn.classList.toggle('is-offline', connState === 'offline');
    btn.setAttribute('aria-label', connState === 'offline' ? 'Connection lost — reconnect and load the latest state' : 'Reconnect and load the latest state');
    btn.title = connState === 'offline' ? 'Connection lost — click to reconnect' : 'Reconnect and load the latest state';
  });
}

function setConnState(next) {
  connState = next;
  root.dataset.conn = connState;
  updateConnUI();
}

let attachRetryTimer = null;

// Refresh latest tv:state immediately — tries tv:sync on the live socket first,
// falling back to a clean reconnect + tv:attach if disconnected or stalled.
async function manualReconnectNow() {
  if (!socket) return;
  manualReconnect = true;
  offlineNotified = false;
  if (offlineTimer) clearTimeout(offlineTimer);
  offlineTimer = null;
  if (attachRetryTimer) clearTimeout(attachRetryTimer);
  attachRetryTimer = null;
  resetRev();
  setConnState('connecting');
  if (socket.connected && attachedCode) {
    if (!attachedToken) {
      manualReconnect = false;
      setConnState('online');
      await doAttach(attachedCode, false);
      return;
    }
    const res = await emitAck(socket, 'tv:sync', { code: attachedCode, token: attachedToken }, 2500);
    if (res && res.ok) {
      manualReconnect = false;
      setConnState('online');
      return;
    }
    if (res && (res.notFound || res.invalidToken)) {
      manualReconnect = false;
      setConnState('online');
      persistTvPairing('', '');
      showLanding(res.invalidToken ? (res.error || 'TV pairing expired. Pair again from the host dashboard.') : '');
      return;
    }
  }
  forceReconnect(socket);
}

let tvHiddenAt = 0;
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'hidden') {
    tvHiddenAt = Date.now();
    return;
  }
  const away = tvHiddenAt ? Date.now() - tvHiddenAt : 0;
  tvHiddenAt = 0;
  if (away >= 5000 && socket?.connected && attachedCode && attachedToken) {
    emitAck(socket, 'tv:sync', { code: attachedCode, token: attachedToken }, 2500).catch(() => {});
  }
});

async function doAttach(code, silent = false) {
  const clean = String(code || '').toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
  if (!clean) return { ok: false, error: 'Enter the session code.' };
  if (attachRetryTimer) {
    clearTimeout(attachRetryTimer);
    attachRetryTimer = null;
  }
  const tokenToSend = clean === attachedCode ? attachedToken : '';
  const ack = await emitAck(socket, 'tv:attach', { code: clean, token: tokenToSend || undefined });
  if (ack.pending) {
    attachedCode = clean;
    attachedToken = '';
    pendingPair = { code: ack.code || clean, pairCode: ack.pairCode, requestId: ack.requestId };
    showPairingPending(pendingPair);
    return ack;
  }
  if (!ack.ok) {
    // Only clear the saved session code and return to landing if the server
    // explicitly confirmed the session does not exist / was closed or the
    // pairing token was revoked. On timeouts or transient network blips, keep
    // the code and retry automatically.
    if (ack.notFound || ack.invalidToken) {
      pendingPair = null;
      persistTvPairing('', '');
      if (!silent || ack.invalidToken) showLanding(ack.error || 'Session not found.');
      else showLanding('');
    } else if (silent) {
      setConnState('connecting');
      attachRetryTimer = setTimeout(() => {
        attachRetryTimer = null;
        if (attachedCode === clean && socket?.connected) doAttach(clean, true);
      }, 2000);
    }
    return ack;
  }
  if (clean !== attachedCode) resetRev();
  pendingPair = null;
  persistTvPairing(clean, tokenToSend);
  return ack;
}

function detachToLanding(message) {
  if (attachRetryTimer) clearTimeout(attachRetryTimer);
  attachRetryTimer = null;
  if (pendingPair && socket?.connected) {
    emitAck(socket, 'tv:cancel_pair', undefined, 1000).catch(() => {});
  }
  pendingPair = null;
  persistTvPairing('', '');
  payload = null;
  phase = null;
  resetRev();
  unmountGame();
  stopSlides();
  resetBriefing();
  sound.scene('none');
  forceReconnect(socket);
  showLanding(message || '');
}

function showPairingPending(info) {
  currentScreen = 'pairing';
  unmountGame();
  stopSlides();
  resetBriefing();
  landingEl.hidden = false;
  waitingEl.hidden = true;
  gameLayerEl.hidden = true;
  root.classList.remove('in-game', 'briefing');
  root.classList.add('on-landing');
  setLeaveVisible(false);
  landingEl.innerHTML = `
    <div class="tv-landing">
      <div class="tl-inner">
        <header class="tl-head">
          <div class="tl-bug">WHISOO · TV PAIRING LOCK</div>
          <h1 class="tl-title"><span>APPROVE</span><em>THIS TV</em></h1>
          <p class="tl-sub">Session <b>${esc(info.code)}</b> is protected by TV pairing lock. Confirm this code on the host dashboard to connect.</p>
        </header>
        <div class="tv-code-card tv-pair-card">
          <div class="tl-label">PAIRING CODE FOR HOST</div>
          <div class="tv-pair-code" aria-label="Pairing code ${esc(info.pairCode)}">${esc(info.pairCode)}</div>
          <p class="tv-pair-wait"><i class="pulse-dot" aria-hidden="true"></i> Waiting for the host to tap <strong>Approve TV</strong>…</p>
          <button class="btn big tv-pair-cancel" id="tv-cancel-pair-btn" type="button">Cancel</button>
        </div>
        <footer class="tl-foot">
          <div class="tl-tip"><b>1</b><span>Or open the private TV link from the host dashboard to connect instantly</span></div>
        </footer>
      </div>
    </div>`;
  landingEl.querySelector('#tv-cancel-pair-btn')?.addEventListener('click', () => {
    detachToLanding('');
  });
}

// ---------------------------------------------------------------------------
// Screens: landing
// ---------------------------------------------------------------------------

function showLanding(message = '') {
  currentScreen = 'landing';
  unmountGame();
  stopSlides();
  resetBriefing();
  landingEl.hidden = false;
  waitingEl.hidden = true;
  gameLayerEl.hidden = true;
  root.classList.remove('in-game', 'briefing');
  root.classList.add('on-landing');
  setLeaveVisible(false);
  const prefill = attachedCode || new URLSearchParams(location.search).get('code') || '';
  landingEl.innerHTML = `
    <div class="tv-landing">
      <div class="tl-inner">
        <header class="tl-head">
          <div class="tl-bug">WHISOO · THE BIG SCREEN</div>
          <h1 class="tl-title"><span>THE STAGE</span><em>IS LIVE</em></h1>
          <p class="tl-sub">Connect this TV to tonight’s session.</p>
        </header>
        <form id="tv-code-form" class="tv-code-card" autocomplete="off">
          <label class="tl-label" for="tv-code-input">Enter tonight’s session code</label>
          <input id="tv-code-input" name="code" maxlength="6" placeholder="CODE" autocapitalize="characters" autocomplete="off" spellcheck="false" value="${esc(prefill)}" required>
          <button class="btn primary big" type="submit">CONNECT THIS TV</button>
          <p class="form-error" id="tv-code-error" ${message ? '' : 'hidden'}>${esc(message)}</p>
        </form>
        <footer class="tl-foot">
          <div class="tl-tip"><b>1</b><span>Host opens <code>/host</code> and creates a session</span></div>
          <div class="tl-tip"><b>2</b><span>Players join at <code>/play</code> with the code</span></div>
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
    const tokenToSend = code === attachedCode ? attachedToken : '';
    const ack = await emitAck(socket, 'tv:attach', { code, token: tokenToSend || undefined });
    btn.disabled = false;
    if (ack.pending) {
      attachedCode = code;
      attachedToken = '';
      pendingPair = { code: ack.code || code, pairCode: ack.pairCode, requestId: ack.requestId };
      showPairingPending(pendingPair);
      return;
    }
    if (!ack.ok) {
      if (ack.invalidToken) persistTvPairing('', '');
      errEl.textContent = ack.error || 'Session not found.';
      errEl.hidden = false;
      return;
    }
    persistTvPairing(code, tokenToSend);
  });
  if (!prefill) input.focus();
}

// ---------------------------------------------------------------------------
// Screens: session waiting room
// ---------------------------------------------------------------------------

function syncTournamentChyron(p) {
  if (!tournChyronEl) return;
  const t = p?.tournament;
  const show = !!(t && t.status === 'active' && p.phase !== 'waiting' && p.phase !== 'final');
  tournChyronEl.hidden = !show;
  if (!show) return;
  tournChyronEl.innerHTML = `<span class="ttc-dot" aria-hidden="true"></span><b>${esc(t.stageLabel)}</b><span>Heat ${t.heatNumber} of ${t.heatTotal}</span><span class="ttc-adv">Top ${t.advanceCount} advance</span>`;
}

function onTvState(p) {
  if (!p || isStaleState(p)) return; // ignore stale/out-of-order snapshots
  payload = p;
  phase = p.phase;
  syncTournamentChyron(p);
  if (p.phase === 'waiting') {
    finalKey = '';
    stopBriefingTimer();
    unmountGame();
    showWaiting();
  } else if (p.phase === 'final') {
    stopBriefingTimer();
    unmountGame();
    stopSlides();
    showFinal(p);
  } else if (p.phase === 'briefing') {
    showBriefing(p);
  } else {
    stopBriefingTimer();
    showGame(p);
  }
  updateConnUI();
}

function showFinal(p) {
  const s = p.session;
  const ranking = p.finalRanking || [];
  const winners = ranking.filter((r) => r.rank === 1);
  const winnersWithPhrases = winners.filter((w) => w.winningPhrase);
  const winnerNames = winners.map((w) => w.name).join(' & ') || '—';
  const topPts = winners[0]?.points ?? 0;
  const key = `${s.code}:${p.finalizedAt || 0}`;
  const first = key !== finalKey;
  finalKey = key;

  currentScreen = 'final';
  root.classList.remove('in-game', 'on-landing', 'briefing');
  landingEl.hidden = true;
  gameLayerEl.hidden = true;
  waitingEl.hidden = false;
  setLeaveVisible(true);

  sound.scene('victory');
  if (first) {
    sound.playCelebrate();
  }

  // Podium: 2nd — 1st — 3rd
  const top3 = ranking.filter((r) => r.rank <= 3 && r.rank >= 1);
  const firstRows = top3.filter((r) => r.rank === 1);
  const second = top3.find((r) => r.rank === 2);
  const third = top3.find((r) => r.rank === 3);
  const podium = (r, cls, label) =>
    r
      ? `<div class="tv-pod ${cls}"><div class="tv-pod-av">${avatarHTML(r.avatar || defaultAvatarFor(r.id || r.name), { size: cls === 'p1' ? 76 : 58, animated: true, decorative: true })}</div><span class="tv-pod-name">${esc(r.name)}</span><span class="tv-pod-pts">◆ ${esc(String(r.points))} GEMS</span><div class="tv-pod-block">${label}</div></div>`
      : '';
  const podiumHTML = firstRows.length
    ? `<section class="tv-podium" aria-label="Top three">
        ${second ? podium(second, 'p2', '2') : ''}
        ${firstRows.map((r) => podium(r, 'p1', '1')).join('')}
        ${third ? podium(third, 'p3', '3') : ''}
      </section>`
    : '';
  const quoteHTML = winnersWithPhrases.length
    ? winnersWithPhrases.length === 1
      ? `<figure class="tvf-quote-box">
          <blockquote class="tvf-quote">“${esc(winnersWithPhrases[0].winningPhrase)}”</blockquote>
        </figure>`
      : `<div class="tvf-quotes">
          ${winnersWithPhrases
            .map(
              (w) => `<figure class="tvf-quote-box multi">
                <figcaption class="tvf-quote-by">${esc(w.name)}</figcaption>
                <blockquote class="tvf-quote">“${esc(w.winningPhrase)}”</blockquote>
              </figure>`,
            )
            .join('')}
        </div>`
    : '';

  waitingEl.innerHTML = `
    <div class="tv-final">
      ${confetti(48)}
      <header class="tvf-head">
        <div class="eyebrow">WHISOO · ${esc(s.name)} · SESSION ${esc(s.code)}</div>
        <h1 class="tvf-title">FINAL STANDINGS</h1>
      </header>
      <section class="tvf-hero">
        <div class="tvf-crown" aria-hidden="true">♛</div>
        <div class="tvf-winner">${esc(winnerNames)}</div>
        <div class="tvf-winner-sub">${winners.length === 1 ? 'takes the night' : 'tie for first'} with <b>◆ ${esc(String(topPts))}</b> gem${Math.abs(Number(topPts)) === 1 ? '' : 's'}</div>
        ${quoteHTML}
      </section>
      ${podiumHTML}
      <section class="tvf-rows ${ranking.length > 8 ? 'dense' : ''}">
        ${ranking
          .map(
            (r, i) => `<div class="tvf-row ${r.rank === 1 ? 'champ' : ''}" style="--i:${i}">
              <span class="tvf-rank">${r.rank}</span>
              <span class="tvf-name"><span class="wh-pl-id">${avatarHTML(r.avatar || defaultAvatarFor(r.id || r.name), { size: 32, animated: true, decorative: true })}<span>${esc(r.name)}</span></span></span>
              <span class="tvf-games">${r.gamesPlayed || 0} game${(r.gamesPlayed || 0) === 1 ? '' : 's'}</span>
              <b class="tvf-pts">◆ ${r.points}</b>
            </div>`,
          )
          .join('')}
      </section>
      <footer class="tvf-foot">Highest game-night gems (◆) wins · the host can close the session now. That’s a wrap!</footer>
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
  root.classList.remove('in-game', 'on-landing', 'briefing');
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
  sound.scene('lobby');

  let status;
  if (!gs) status = 'Waiting for the host to pick a game…';
  else {
    const range = gs.maxPlayers != null ? `${gs.minPlayers}–${gs.maxPlayers}` : `${gs.minPlayers}+`;
    if (members.length < gs.minPlayers) status = `Waiting for ${gs.minPlayers - members.length} more player${gs.minPlayers - members.length === 1 ? '' : 's'} — ${gs.title} needs ${range} players`;
    else if (gs.maxPlayers != null && members.length > gs.maxPlayers) status = `${members.length} players — over the ${gs.maxPlayers}-player limit. The host will trim the roster.`;
    else status = `Roster ready! Waiting for the host to start ${gs.title}…`;
  }

  waitingEl.innerHTML = `
    <div class="tw-root">
      <header class="ltv-head tw-head">
        <div class="ltv-brand">
          <span class="ltv-emblem" aria-hidden="true"><img src="/icons/whisoo-mark.svg" alt="" width="48" height="30" style="width:100%;height:auto;display:block"></span>
          <div>
            <div class="eyebrow">WHISOO · LIVE FROM ${esc(s.name)}</div>
            <h1>${esc(s.name)}</h1>
          </div>
        </div>
        <div class="ltv-count">
          <b>${members.length}</b>
          <span>player${members.length === 1 ? '' : 's'} in the room</span>
          <em>${gs ? esc(tGame(gs.gameId, 'title', gs.title)) : 'No game selected'}</em>
        </div>
      </header>
      <div class="ltv-grid tw-grid">
        <section class="ltv-join tw-join">
          <div class="ltv-kicker">JOIN THE GAME</div>
          <div class="ltv-code" data-no-i18n aria-label="Session code ${esc(s.code)}">${esc(s.code)}</div>
          <div class="ltv-qr"><img src="${esc(base)}/api/qr?data=${encodeURIComponent(joinUrl)}&size=320" width="320" height="320" alt="QR code to join the session"></div>
          <div class="ltv-url">${esc(joinUrl.replace(/^https?:\/\//, ''))}</div>
          <p class="ltv-scan-cue" style="margin:0.2rem 0 0.5rem;font-size:0.78rem;font-weight:700;color:#5C544B;text-align:center">Scan QR or enter code on your phone</p>
          <div class="ltv-players">
            ${
              members.length
                ? members
                    .map(
                      (m) =>
                        `<span class="ltv-player">${avatarHTML(m.avatar || defaultAvatarFor(m.id || m.name), { size: 32, animated: true, decorative: true })}<b>${esc(m.name)}</b><i title="Gems">◆${m.points}</i></span>`,
                    )
                    .join('')
                : '<span class="ltv-waiting">Waiting for the first player to join…</span>'
            }
          </div>
          <div class="ltv-status">${esc(status)}</div>
        </section>
        <section class="ltv-slides tw-slides" id="ltv-slide-box"></section>
      </div>
      <footer class="tw-foot">
        <div class="tw-board">
          <span class="tw-foot-label">TONIGHT’S STANDINGS</span>
          ${
            (p.standings || [])
              .slice(0, 5)
              .map((u, i) => `<span class="tw-leader"><i>${u.rank ?? i + 1}</i>${avatarHTML(u.avatar || defaultAvatarFor(u.id || u.name), { size: 22, animated: true, decorative: true })}<span>${esc(u.name)}</span> <b>◆ ${u.points}</b></span>`)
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
  refreshThemeUi();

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

function renderTvTournamentBracket(t) {
  const stages = (t.stages || [])
    .map(
      (st) => `<div class="tv-br-stage ${st.isCurrent ? 'is-current' : ''}">
        <div class="tv-br-head">${esc(st.label)}</div>
        <div class="tv-br-heats">
          ${st.heats
            .map((h) => {
              const adv = new Set(h.advancingIds || []);
              const elim = new Set(h.eliminatedIds || []);
              return `<div class="tv-br-heat is-${esc(h.status)}">
                <div class="tv-br-htop"><b>${esc(h.label)}</b><span>${h.status === 'done' ? 'Done' : h.status === 'active' ? 'Live' : 'Up next'} · top ${h.advanceCount}</span></div>
                <div class="tv-br-players">${(h.players || [])
                  .map((pl) => `<span class="tv-br-pl ${adv.has(pl.id) ? 'is-adv' : elim.has(pl.id) ? 'is-elim' : ''}">${adv.has(pl.id) ? '✓ ' : ''}${esc(pl.name)}</span>`)
                  .join('')}</div>
              </div>`;
            })
            .join('')}
        </div>
      </div>`,
    )
    .join('');
  return `<div class="slide-card tv-bracket-card">
    <div class="slide-top">
      <div class="slide-kicker">TOURNAMENT BRACKET · ${esc(t.gameTitle)}</div>
      <div class="slide-num">${t.status === 'completed' ? 'FINAL' : `${esc(t.stageLabel)} · ${t.heatNumber}/${t.heatTotal}`}</div>
    </div>
    <h2 class="slide-title">${
      t.status === 'completed' && (t.champions || []).length
        ? `♛ ${esc(t.champions.map((c) => c.name).join(' & '))} wins!`
        : t.nextActionLabel
          ? `Up next: ${esc(t.nextActionLabel.replace(/^Start\s+/i, ''))}`
          : esc(t.stageLabel)
    }</h2>
    <div class="slide-body"><div class="tv-br-grid">${stages}</div></div>
  </div>`;
}

function updateSlideBox() {
  const box = waitingEl?.querySelector('#ltv-slide-box');
  if (!box) return;
  if (payload?.tournament) {
    box.innerHTML = renderTvTournamentBracket(payload.tournament);
    return;
  }
  if (!slides.length) {
    box.innerHTML = `<div class="slide-card"><div class="slide-top"><div class="slide-kicker">GET READY</div></div><h2 class="slide-title">Waiting for the host</h2><div class="slide-body"><div class="slide-inner"><p class="tv-lead">Join on your phone, then keep your eyes on this screen. The host picks the game and starts it from the host dashboard.</p></div></div></div>`;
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
  const palette = ['var(--spot)', 'var(--sky)'];
  return palette[i % palette.length];
}

function setLeaveVisible(show) {
  const btn = cornerEl?.querySelector('.tv-close-btn');
  if (btn) btn.hidden = !show;
}

// ---------------------------------------------------------------------------
// Pre-game briefing gate (phase 'briefing') — the full how-to-play guide on
// the big screen while the host waits for the room to read the rules.
// Slide chrome/blocks are the shared rules-slide system (.slide-card etc.).
// ---------------------------------------------------------------------------

function stopBriefingTimer() {
  if (briefingTimer) {
    clearInterval(briefingTimer);
    briefingTimer = null;
  }
}

let briefingDeck = null;

function resetBriefing() {
  stopBriefingTimer();
  if (briefingDeck) {
    briefingDeck.destroy();
    briefingDeck = null;
  }
  briefingSlides = [];
  briefingIndex = 0;
  briefingKey = '';
}

function startBriefingTimer() {
  stopBriefingTimer();
  if (briefingSlides.length < 2) return;
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (reduced) return; // no auto-advance for reduced-motion viewers; ←/→ still works
  briefingTimer = setInterval(() => {
    if (currentScreen !== 'briefing' || briefingSlides.length < 2) return;
    briefingIndex = (briefingIndex + 1) % briefingSlides.length;
    renderBriefingSlide();
  }, 12000);
}

function briefingStep(delta) {
  if (currentScreen !== 'briefing') return;
  if (briefingDeck) {
    if (delta > 0) briefingDeck.next(true);
    else briefingDeck.prev(true);
    return;
  }
  if (briefingSlides.length < 2) return;
  briefingIndex = (briefingIndex + delta + briefingSlides.length) % briefingSlides.length;
  renderBriefingSlide();
  startBriefingTimer(); // restart the 12s auto-advance after manual navigation
}

function renderBriefingSlide() {
  const box = gameLayerEl?.querySelector('#tv-briefing-slide');
  if (!box) return;
  const counter = gameLayerEl.querySelector('.tbr-counter');
  const total = briefingSlides.length;
  if (!total) {
    if (counter) counter.textContent = '1 / 1';
    box.innerHTML = `<div class="slide-card tbr-card" style="--slide-accent:var(--spot)">
      <div class="slide-top"><div class="slide-kicker">GET READY</div><div class="slide-num">1 / 1</div></div>
      <h2 class="slide-title">Listen to the host</h2>
      <div class="slide-body"><div class="slide-inner"><p class="tv-lead">The host is about to explain this game. Read the rules on your phone, then the host will open the draw for everyone at once.</p></div></div>
    </div>`;
    return;
  }
  briefingIndex = ((briefingIndex % total) + total) % total;
  const sl = briefingSlides[briefingIndex] || {};
  if (counter) counter.textContent = `${briefingIndex + 1} / ${total}`;
  box.innerHTML = `<div class="slide-card tbr-card" style="--slide-accent:${slideAccent(briefingIndex)}">
    <div class="slide-top">
      <div class="slide-kicker">${esc(sl.kicker || 'PRE-GAME BRIEFING')}</div>
      <div class="slide-num">${briefingIndex + 1} / ${total}</div>
    </div>
    <h2 class="slide-title">${esc(sl.title || '')}</h2>
    <div class="slide-body"><div class="slide-inner">${sl.html || ''}</div></div>
    <div class="slide-dots">${briefingSlides.map((_, i) => `<span class="${i === briefingIndex ? 'on' : ''}"></span>`).join('')}</div>
  </div>`;
}

async function showBriefing(p) {
  currentScreen = 'briefing';
  landingEl.hidden = true;
  waitingEl.hidden = true;
  gameLayerEl.hidden = false;
  root.classList.remove('on-landing');
  root.classList.add('in-game', 'briefing');
  setLeaveVisible(false);
  stopSlides();
  // A briefing is always pre-draw: make sure no game module from a previous game stays mounted.
  if (gameMounted && mountedMod && typeof mountedMod.unmount === 'function') {
    try {
      mountedMod.unmount();
    } catch {}
  }
  gameMounted = false;
  mountedMod = null;
  mountedGameId = null;
  gameMountEl = null;

  const game = p.game || {};
  const gameId = game.gameId || '';
  const title = game.title || 'The game';
  const memberCount = game.room?.playerCount ?? p.room?.playerCount ?? p.session?.memberCount ?? 8;
  const key = `${game.code || ''}:${gameId}`;
  const first = key !== briefingKey;
  if (!first && briefingDeck && gameLayerEl.querySelector(`[data-briefing-game="${gameId}"]`)) {
    return;
  }
  if (briefingDeck) {
    briefingDeck.destroy();
    briefingDeck = null;
  }
  if (first) {
    briefingKey = key;
    briefingIndex = 0;
  }
  gameLayerEl.innerHTML = `<div class="tv-briefing" data-briefing-game="${esc(gameId)}">
    <header class="tbr-top">
      <div class="tbr-brand">
        <span class="tbr-mark" aria-hidden="true">?</span>
        <div>
          <div class="eyebrow">HOW IT WORKS</div>
          <h1 class="tv-briefing-title">HOW TO PLAY — ${esc(String(title).toUpperCase())}</h1>
        </div>
      </div>
      <div class="tbr-count" aria-hidden="true"><span>CARD</span><b class="tbr-counter">1 / 4</b></div>
    </header>
    <section class="tv-briefing-slide tbr-slide" id="tv-briefing-slide" tabindex="0" role="region" aria-label="How to play flashcards" aria-live="polite"></section>
    <footer class="tbr-foot">
      <button type="button" class="tbr-nav tbr-prev" data-briefing-prev aria-label="Previous card">← Prev</button>
      <p class="tbr-note">Swipe or use arrows — the host starts when everyone is ready.</p>
      <button type="button" class="tbr-nav tbr-next" data-briefing-next aria-label="Next card">Next →</button>
    </footer>
  </div>`;
  if (first) {
    sound.scene('lobby');
    try {
      sound.playOpen?.();
    } catch {}
  }

  // Mount swipeable visual flashcards immediately if available for this game!
  const slideBox = gameLayerEl.querySelector('#tv-briefing-slide');
  if (slideBox && flashcardsForGame(gameId)) {
    const counter = gameLayerEl.querySelector('.tbr-counter');
    briefingDeck = mountFlashcardDeck(slideBox, gameId, {
      variant: 'tv',
      autoAdvanceMs: 9000,
      onSlideChange: (idx, total) => {
        if (counter) counter.textContent = `${idx + 1} / ${total}`;
      },
    });
    return;
  }

  let mod = null;
  try {
    mod = await ensureTvModule(gameId);
  } catch {
    mod = null;
  }
  if (!payload || payload.phase !== 'briefing' || currentScreen !== 'briefing') return; // state changed while loading
  let list = [];
  try {
    if (typeof mod?.briefingSlides === 'function') list = mod.briefingSlides({ memberCount }) || [];
    if ((!Array.isArray(list) || !list.length) && typeof mod?.waitingSlides === 'function') list = mod.waitingSlides({ memberCount }) || [];
  } catch {
    list = [];
  }
  briefingSlides = Array.isArray(list) ? list : [];
  if (briefingIndex >= briefingSlides.length) briefingIndex = 0;
  renderBriefingSlide();
  startBriefingTimer();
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
    p = Promise.all([import(`/games/${gameId}/tv.js`), loadCss(`/games/${gameId}/tv.css`)]).then(([m]) => ({
      ...m,
      ...(m.default || {}),
    }));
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
  root.classList.remove('on-landing', 'briefing');
  root.classList.add('in-game');
  setLeaveVisible(false);
  stopSlides();

  stopBriefingTimer();
  const game = p.game;
  const mod = await ensureTvModule(game.gameId);
  if (!payload || payload.phase === 'waiting' || payload.phase === 'final' || payload.phase === 'briefing') return; // state changed while loading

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
    updateConnUI();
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
// Background particles — drifting studio dust in the broadcast palette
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
  const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  const palette = ['230,168,58', '244,239,228', '155,146,134', '224,60,49'];
  const parts = Array.from({ length: 42 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1 + Math.random() * 3,
    sp: 0.002 + Math.random() * 0.006,
    ph: Math.random() * Math.PI * 2,
    c: palette[Math.floor(Math.random() * palette.length)],
    star: Math.random() < 0.3,
  }));
  let raf = 0;
  let alive = true;
  const draw = (t) => {
    if (!alive) return;
    g.clearRect(0, 0, w, h);
    for (const p of parts) {
      if (!reduced) {
        p.y -= p.sp / 30;
        if (p.y < -0.05) p.y = 1.05;
      }
      const x = (p.x + Math.sin(t / 4000 + p.ph) * 0.025) * w;
      const y = p.y * h;
      const a = 0.08 + 0.14 * (0.5 + 0.5 * Math.sin(t / 1500 + p.ph));
      g.fillStyle = `rgba(${p.c},${a})`;
      g.beginPath();
      if (p.star) {
        g.arc(x, y, p.r * 0.55, 0, Math.PI * 2);
      } else {
        g.fillRect(x, y, p.r * 1.2, p.r * 1.2);
      }
      g.fill();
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
