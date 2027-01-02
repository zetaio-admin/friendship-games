// Host dashboard: create a session with a creation key, share the join code/QR/TV
// link, watch members join, configure & start games, run the live clock, and see
// points settle into players' global accounts after each game.
import {
  detectBase,
  makeSocket,
  forceReconnect,
  apiGet,
  apiPost,
  emitAck,
  isEmbedded,
  setAuthToken,
  getAuthToken,
  clearAuthToken,
} from '/js/shared/conn.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { initTooltips, tipBtn } from '/js/shared/tooltip.js';
import { initTheme, refreshThemeUi, themeIconFor } from '/js/shared/theme.js';
import { tGame, onLangChange } from '/js/shared/i18n.js';
import { mountFlashcardDeck, flashcardsForGame } from '/js/shared/flashcards.js';
import { avatarHTML, defaultAvatarFor } from '/js/shared/avatars.js';

initTooltips();
initTheme();

const app = document.getElementById('dash-app');
const toastRoot = document.getElementById('toast-root');
toastRoot.setAttribute('aria-live', 'polite');

const ROLE_NAMES = {
  terrorist: 'Terrorist',
  citizen: 'Ordinary Citizen',
  researcher: 'Researcher',
  journalist: 'Journalist',
  officer: 'Officer',
  fanatic: 'Fanatic',
};

let base = '';
let socket = null;
let state = null;
let screen = 'loading'; // loading | create | dashboard
let clockSkew = 0;
let busy = false;
let hostLogOpen = false; // action-log modal (only when the admin shares the log)
let formatChoice = 'auto'; // 'auto' | 'single' | 'tournament'
let hostBriefingDeck = null;
let hostBriefingGameId = '';
let hostBriefingIndex = 0;
let lastStateSig = '';
let lastRev = -1;
let lastEpoch = '';
// Connection status + manual reconnect.
let connState = 'connecting'; // 'online' | 'connecting' | 'offline'
let hadConnect = false;
let manualReconnect = false;
let offlineTimer = null;
let offlineNotified = false;
const OFFLINE_GRACE_MS = 2000; // fast auto-reconnect should not flash an error toast

const embedded = isEmbedded();
if (embedded) document.documentElement.dataset.embed = '1';

const params = new URLSearchParams(location.search);
const embedProvider = (params.get('embed') || '').toLowerCase();
if (embedProvider === 'zoom' && window.parent && window.parent !== window) {
  document.addEventListener('click', (e) => {
    const a = e.target?.closest?.('a[target="_blank"][href]');
    if (!a || !/^https?:\/\//i.test(a.href)) return;
    e.preventDefault();
    try {
      window.parent.postMessage({ type: 'whisoo:open-external', url: a.href }, location.origin);
    } catch {
      window.open(a.href, '_blank', 'noopener,noreferrer');
    }
  });
}
let form = {
  creationKey: (params.get('key') || '').trim(),
  hostName: (params.get('hostName') || params.get('name') || '').replace(/[\u0000-\u001f\u007f]/g, '').replace(/\s+/g, ' ').trim().slice(0, 24),
  sessionName: '',
  startingPoints: '',
  hostPin: '',
};
let claimOrderId = (params.get('order') || params.get('checkout_session') || '').trim();
let claimedKeys = [];
let recoverOpen = false;
let recoverCode = '';
let recoverPin = '';
let recoverError = '';
let recoverBusy = false;
let walletOpen = false;
let walletStep = 'email'; // 'email' | 'code' | 'passes'
let walletEmail = '';
let walletCode = '';
let walletMsg = '';
let walletError = '';
let walletBusy = false;
let walletPasses = [];
let createError = '';
let createBusy = false;

// ---------------------------------------------------------------------------
// Utilities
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
  }, 3200);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard', 'ok');
  } catch {
    toast('Could not copy — select and copy manually.', 'error');
  }
}

function fmtWhen(ts) {
  try {
    return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

const roleName = (r) => ROLE_NAMES[r] || r;

// ---------------------------------------------------------------------------
// Boot
// ---------------------------------------------------------------------------

boot();

async function boot() {
  base = await detectBase();
  if (claimOrderId && !form.creationKey) {
    try {
      const r = await apiGet(base, `/billing/claim?order=${encodeURIComponent(claimOrderId)}`);
      if (r.ok && r.json?.keys?.length) {
        claimedKeys = r.json.keys;
        const unused = claimedKeys.find((k) => !k.used && !k.revoked);
        if (unused) form.creationKey = unused.id;
      }
    } catch {}
  }
  socket = makeSocket(base, 'host');
  wireSocket();
  setInterval(tick, 200);
}

// Monotonic state revision guard: payloads from the server carry { rev, epoch }.
// Never let a late/out-of-order payload roll the dashboard back to an older state.
function isStaleState(p) {
  if (!p || typeof p.rev !== 'number' || typeof p.epoch !== 'string') return false;
  return p.epoch === lastEpoch && p.rev < lastRev;
}

function acceptState(p) {
  if (!p) return false;
  if (typeof p.rev === 'number' && typeof p.epoch === 'string') {
    if (p.epoch === lastEpoch && p.rev < lastRev) return false;
    lastRev = p.rev;
    lastEpoch = p.epoch;
  }
  return true;
}

function notifyEmbedHostSession(session) {
  if (!embedded || typeof window === 'undefined' || !window.parent || window.parent === window) return;
  try {
    if (session?.code && session?.tvToken) {
      window.parent.postMessage(
        {
          type: 'whisoo:host-session',
          code: session.code,
          tvToken: session.tvToken,
          sessionName: session.name || '',
          hostToken: getAuthToken('host') || '',
        },
        location.origin,
      );
    } else {
      window.parent.postMessage({ type: 'whisoo:host-session-closed' }, location.origin);
    }
  } catch {}
}

function applyHostState(p) {
  state = p;
  lastStateSig = stateSig(p);
  clockSkew = p.serverNow - Date.now();
  screen = 'dashboard';
  if (!state?.session?.hostLog) hostLogOpen = false;
  notifyEmbedHostSession(p?.session || null);
  render();
}

function wireSocket() {
  socket.on('connect', () => {
    // Fresh connection: the server sends a fresh snapshot (possibly a new epoch).
    if (offlineTimer) clearTimeout(offlineTimer);
    offlineTimer = null;
    lastRev = -1;
    lastEpoch = '';
    const wasNotified = offlineNotified;
    offlineNotified = false;
    const wasDown = hadConnect && (connState !== 'online' || wasNotified);
    const wasManual = manualReconnect;
    hadConnect = true;
    manualReconnect = false;
    setConnState('online');
    if ((wasNotified || wasManual) && screen === 'dashboard') toast(wasManual ? 'Reconnected — latest state loaded.' : 'Reconnected.', 'ok');
    if (wasManual || wasDown) resyncHostState(true);
  });
  socket.on('host:state', (p) => {
    if (!acceptState(p)) return;
    applyHostState(p);
  });
  socket.on('host:no_session', () => {
    state = null;
    screen = 'create';
    notifyEmbedHostSession(null);
    render();
  });
  socket.on('host:closed', (d) => {
    clearAuthToken('host');
    state = null;
    lastRev = -1;
    lastEpoch = '';
    createError = d?.reason || 'Your session was closed.';
    screen = 'create';
    notifyEmbedHostSession(null);
    reconnectSocket();
    render();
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
      if (screen === 'dashboard') toast('Connection lost — reconnecting…', 'error');
    }, OFFLINE_GRACE_MS);
  });
  socket.on('connect_error', () => {
    if (!hadConnect || offlineNotified) setConnState('offline');
    if (screen === 'loading') {
      createError = 'Cannot reach the game server. Retrying…';
      screen = 'create';
      render();
    }
  });
  if (socket.io && typeof socket.io.on === 'function') {
    socket.io.on('reconnect_attempt', () => setConnState('connecting'));
  }
}

function updateConnUI() {
  document.querySelectorAll('[data-fg-reconnect]').forEach((btn) => {
    btn.classList.toggle('is-connecting', connState === 'connecting');
    btn.classList.toggle('is-offline', connState === 'offline');
    const label = btn.querySelector('.conn-label');
    if (label) label.textContent = connState === 'connecting' ? 'Reconnecting…' : connState === 'offline' ? 'Reconnect now' : 'Reconnect';
    btn.setAttribute('aria-label', connState === 'offline' ? 'Connection lost — reconnect and load the latest state' : 'Reconnect and load the latest state');
    btn.title = connState === 'offline' ? 'Connection lost — click to reconnect' : 'Reconnect and load the latest state';
  });
}

function setConnState(next) {
  connState = next;
  updateConnUI();
}

function tick() {
  if (screen === 'dashboard' && state?.game) tickCountdowns(document, clockSkew);
}

// The host state normally arrives over the socket; this REST resync catches up on
// changes made via admin HTTP calls (e.g. sharing/unsharing the activity log) if
// a broadcast was missed. Skipped while the host is typing in a field.
let pollBusy = false;
function stateSig(p) {
  try {
    // Ignore transport metadata so the 4s resync only re-renders on real changes.
    return JSON.stringify({ ...p, serverNow: 0, rev: 0, epoch: 0 });
  } catch {
    return '';
  }
}
async function resyncHostState(force = false) {
  if (pollBusy || screen !== 'dashboard' || !state) return;
  if (!force && busy) return;
  if (!force && document.visibilityState === 'hidden') return;
  const active = document.activeElement;
  if (!force && active && /INPUT|TEXTAREA|SELECT/.test(active.tagName)) return;
  pollBusy = true;
  try {
    const res = await apiGet(base, '/host/state', { role: 'host' });
    if (res.ok && res.json && res.json.session && screen === 'dashboard') {
      const p = res.json;
      if (isStaleState(p)) return;
      const sig = stateSig(p);
      if (sig !== lastStateSig) {
        if (!acceptState(p)) return;
        state = p;
        lastStateSig = sig;
        clockSkew = state.serverNow - Date.now();
        if (!state.session.hostLog) hostLogOpen = false;
        render();
      } else if (typeof p.rev === 'number' && typeof p.epoch === 'string') {
        // Same visible state, newer revision: remember it so older socket
        // payloads still in flight are ignored.
        const sameEpoch = lastEpoch === p.epoch;
        lastEpoch = p.epoch;
        lastRev = Math.max(sameEpoch ? lastRev : -1, p.rev);
      }
    }
  } catch {
    /* transient — next tick retries */
  } finally {
    pollBusy = false;
  }
}
// Safety poll: every 4s only while disconnected; every 20s as a lightweight
// backup while the WebSocket is healthy.
let hostPollTick = 0;
setInterval(() => {
  hostPollTick += 1;
  if (!socket || !socket.connected || hostPollTick % 5 === 0) resyncHostState();
}, 4000);
document.addEventListener('visibilitychange', () => {
  if (document.visibilityState === 'visible') {
    if (socket?.connected && screen === 'dashboard') emitAck(socket, 'host:sync', undefined, 2500).catch(() => {});
    else resyncHostState();
  }
});
window.addEventListener('focus', () => {
  if (socket?.connected && screen === 'dashboard') emitAck(socket, 'host:sync', undefined, 2500).catch(() => {});
  else resyncHostState();
});

function reconnectSocket() {
  manualReconnect = true;
  offlineNotified = false;
  if (offlineTimer) clearTimeout(offlineTimer);
  offlineTimer = null;
  lastRev = -1;
  lastEpoch = '';
  setConnState('connecting');
  forceReconnect(socket);
}

// Refresh latest host:state immediately — tries a fast pull sync on the live
// socket first, falling back to a full reconnect + REST resync if needed.
async function manualReconnectNow() {
  if (!socket) return;
  manualReconnect = true;
  offlineNotified = false;
  if (offlineTimer) clearTimeout(offlineTimer);
  offlineTimer = null;
  lastRev = -1;
  lastEpoch = '';
  setConnState('connecting');
  if (socket.connected) {
    const res = await emitAck(socket, 'host:sync', undefined, 2500);
    if (res && res.ok) {
      manualReconnect = false;
      setConnState('online');
      if (screen === 'dashboard') toast('Synced — latest state loaded.', 'ok');
      return;
    }
  }
  forceReconnect(socket);
  setTimeout(() => resyncHostState(true), 300);
}

async function hostAct(action, { okMessage = '' } = {}) {
  // No native browser confirm/alert dialogs: host actions apply immediately.
  if (busy) return { ok: false, error: 'busy' };
  busy = true;
  const res = await emitAck(socket, 'host:action', action);
  busy = false;
  if (!res.ok) toast(res.error || 'That action failed.', 'error');
  else if (okMessage) toast(okMessage, 'ok');
  return res;
}

// ---------------------------------------------------------------------------
// Render entry
// ---------------------------------------------------------------------------

function destroyHostBriefingDeck() {
  if (hostBriefingDeck) {
    try {
      hostBriefingDeck.destroy();
    } catch {}
    hostBriefingDeck = null;
  }
}

function render() {
  if (screen === 'loading') {
    destroyHostBriefingDeck();
    hostBriefingGameId = '';
    hostBriefingIndex = 0;
    app.innerHTML = `<div class="auth-wrap"><div class="auth-head"><div class="eyebrow">HOST DASHBOARD</div><h1>Loading…</h1></div></div>`;
    return;
  }
  if (screen === 'create') {
    destroyHostBriefingDeck();
    hostBriefingGameId = '';
    hostBriefingIndex = 0;
    renderCreate();
  } else {
    renderDashboard();
  }
  updateConnUI();
}

// ---------------------------------------------------------------------------
// Create session screen
// ---------------------------------------------------------------------------

function buyPassUrl() {
  return /^play\.whisoo\.com$/i.test(location.hostname) ? 'https://whisoo.com/pricing' : '/pricing';
}

function trialPassUrl() {
  return /^play\.whisoo\.com$/i.test(location.hostname) ? 'https://whisoo.com/?trial=1' : '/?trial=1';
}

function renderCreate() {
  document.title = 'Host — Whisoo';
  const passHref = buyPassUrl();
  const trialHref = trialPassUrl();
  const extAttrs = embedded ? ' target="_blank" rel="noopener noreferrer"' : '';
  const playHref = embedded ? `/play?embed=${encodeURIComponent(embedProvider || '1')}` : '/play';
  const supportHref = /^play\.whisoo\.com$/i.test(location.hostname) ? 'https://whisoo.com/support' : '/support';
  const onStaging = /^(staging|play-staging)\./i.test(location.hostname);
  app.innerHTML = `
    <div class="auth-wrap">
      <header class="auth-head">
        <div class="eyebrow" style="display:inline-flex;align-items:center;gap:8px"><img src="/icons/whisoo.svg" alt="" width="24" height="24" style="border-radius:5px"><span>WHISOO · HOST DECK</span><button class="btn ghost small theme-btn-dash" type="button" data-theme-toggle aria-label="Toggle theme" title="Toggle light or dark mode" style="margin-left:6px">${themeIconFor()}</button></div>
        <h1>Host a game</h1>
        <p>One room, one scoreboard — every Whisoo game included.</p>
      </header>
      ${
        onStaging
          ? `<div class="card auth-card host-pass-cta">
              <div class="hpc-copy">
                <span class="pill">Staging Sandbox</span>
                <div>
                  <b>Admin-only pass minting</b>
                  <span>Public pricing &amp; trials are disabled on staging. Mint a single-use host key from Admin to test.</span>
                </div>
              </div>
              <div class="hpc-actions">
                <a class="btn primary small" href="/admin#keys">Open Admin Keys</a>
                <a class="btn ghost small" href="/play">Join as Player</a>
              </div>
            </div>`
          : `<div class="card auth-card host-pass-cta">
              <div class="hpc-copy">
                <span class="pill">14-day free trial</span>
                <div>
                  <b>Need a host key?</b>
                  <span>Start a 14-day free trial (up to 12 players, then free up to 4) or grab a $29 Host Year Pass.</span>
                </div>
              </div>
              <div class="hpc-actions">
                <a class="btn primary small" id="try-free-cta" href="${esc(trialHref)}"${extAttrs}>Start Free Trial</a>
                <a class="btn ghost small" id="buy-pass-cta" href="${esc(passHref)}"${extAttrs}>See Passes</a>
                <a class="btn ghost small" href="${esc(playHref)}">Join as Player</a>
              </div>
            </div>`
      }
      <form id="create-form" class="card auth-card" autocomplete="off">
        <label class="field"><span class="label-row">Session creation key ${tipBtn('Single-use host key from your Whisoo Pass email receipt.', 'About session creation key')}</span>
          <input id="f-key" class="mono" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value="${esc(form.creationKey)}" required>
        </label>
        <div class="setup-row">
          <label class="field">Your name (host)
            <input id="f-host" maxlength="24" placeholder="e.g. Alex" value="${esc(form.hostName)}" required>
          </label>
          <label class="field">Session name
            <input id="f-session" maxlength="40" placeholder="e.g. Friday game or Team offsite" value="${esc(form.sessionName)}">
          </label>
        </div>
        <div class="setup-row">
          <label class="field"><span class="label-row">Starting gems (◆) ${tipBtn('Optional starting gems (0–10) carried across games tonight. Leave blank for default.', 'About starting gems')}</span>
            <input id="f-points" type="number" min="0" max="10" step="1" placeholder="0–10 (default)" value="${esc(form.startingPoints)}">
          </label>
          <label class="field"><span class="label-row">Recovery PIN (optional) ${tipBtn('4–8 digit backup PIN so you can resume hosting on another device if your phone dies.', 'About recovery PIN')}</span>
            <input id="f-pin" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" placeholder="4–8 digits" value="${esc(form.hostPin)}">
          </label>
        </div>
        ${
          claimedKeys.length > 1
            ? `<div class="claimed-bundle"><span class="eyebrow">Your bundle keys (${claimedKeys.length})</span><p class="hint" style="margin:4px 0 6px">Key #1 is prefilled above. Save your remaining keys for future sessions:</p>${claimedKeys
                .map((k, i) => `<div class="cb-row"><span>#${i + 1}</span><code>${esc(k.id)}</code></div>`)
                .join('')}</div>`
            : ''
        }
        <p id="create-error" class="form-error" ${createError ? '' : 'hidden'}>${esc(createError)}</p>
        <button class="btn primary big block" id="create-btn" type="submit" ${createBusy ? 'disabled' : ''}>${createBusy ? 'Creating…' : 'Create session'}</button>
      </form>
      <div class="card auth-card" style="margin-top:14px">
        <div class="card-head" style="margin-bottom:${walletOpen ? '10px' : '0'}">
          <h2 style="font-size:17px">Sign in with email code</h2>
          <button class="btn small ghost" type="button" id="toggle-wallet-btn">${walletOpen ? 'Hide' : 'Find my passes'}</button>
        </div>
        ${
          walletOpen
            ? walletStep === 'email'
              ? `<form id="wallet-email-form" autocomplete="on">
                  <p class="hint" style="margin:0 0 10px">Have a Free Trial, Host Year Pass, or Annual Pass? Get a 6-digit code to see your active passes without hunting for your key.</p>
                  <label class="field">Your email address
                    <input id="w-email" type="email" inputmode="email" autocomplete="email" placeholder="alex@gmail.com" value="${esc(walletEmail)}" required>
                  </label>
                  <p id="wallet-error" class="form-error" ${walletError ? '' : 'hidden'}>${esc(walletError)}</p>
                  <button class="btn primary block" type="submit" ${walletBusy ? 'disabled' : ''}>${walletBusy ? 'Sending code…' : 'Email 6-digit sign-in code'}</button>
                </form>`
              : walletStep === 'code'
                ? `<form id="wallet-code-form" autocomplete="off">
                    <p class="hint" style="margin:0 0 10px">${esc(walletMsg || `Enter the 6-digit code sent to ${walletEmail}.`)}</p>
                    <label class="field">6-digit code
                      <input id="w-code" class="mono" inputmode="numeric" pattern="[0-9]{6}" maxlength="6" placeholder="123456" value="${esc(walletCode)}" required>
                    </label>
                    <p id="wallet-error" class="form-error" ${walletError ? '' : 'hidden'}>${esc(walletError)}</p>
                    <div style="display:flex;gap:8px">
                      <button class="btn primary" style="flex:1" type="submit" ${walletBusy ? 'disabled' : ''}>${walletBusy ? 'Checking…' : 'View my passes'}</button>
                      <button class="btn ghost" type="button" id="wallet-back-btn">Change email</button>
                    </div>
                  </form>`
                : `<div>
                    <p class="hint" style="margin:0 0 10px">Active passes for <strong>${esc(walletEmail)}</strong>. Tap one to prefill your host key:</p>
                    ${
                      walletPasses.length
                        ? `<div class="claimed-bundle" style="margin-bottom:10px">${walletPasses
                            .map(
                              (p) => `<div class="cb-row" style="justify-content:space-between;align-items:center;gap:8px;padding:8px 0">
                                <div>
                                  <strong>${esc(p.label)}</strong>
                                  <div class="hint" style="margin:2px 0 0">${p.maxPlayers ? `Up to ${p.maxPlayers} players` : 'Unlimited'}${p.inTrialWindow && p.trialEndsAt ? ` · full trial until ${esc(fmtWhen(p.trialEndsAt))}` : p.expiresAt ? ` · valid until ${esc(fmtWhen(p.expiresAt))}` : ''}</div>
                                </div>
                                <button class="btn small primary" type="button" data-use-pass="${esc(p.id)}">Use pass</button>
                              </div>`,
                            )
                            .join('')}</div>`
                        : '<p class="empty-note">No active passes found for this email.</p>'
                    }
                    <button class="btn small ghost" type="button" id="wallet-back-btn">Sign in with another email</button>
                  </div>`
            : ''
        }
      </div>
      <div class="card auth-card" style="margin-top:14px">
        <div class="card-head" style="margin-bottom:${recoverOpen ? '10px' : '0'}">
          <h2 style="font-size:17px">Resume an active session</h2>
          <button class="btn small ghost" type="button" id="toggle-recover-btn">${recoverOpen ? 'Hide' : 'Use recovery PIN'}</button>
        </div>
        ${
          recoverOpen
            ? `<form id="recover-form" autocomplete="off">
                <div class="setup-row">
                  <label class="field">Session code
                    <input id="r-code" maxlength="6" placeholder="CODE" value="${esc(recoverCode)}" required>
                  </label>
                  <label class="field">Recovery PIN
                    <input id="r-pin" inputmode="numeric" maxlength="8" placeholder="4–8 digits" value="${esc(recoverPin)}" required>
                  </label>
                </div>
                <p id="recover-error" class="form-error" ${recoverError ? '' : 'hidden'}>${esc(recoverError)}</p>
                <button class="btn primary block" id="recover-btn" type="submit" ${recoverBusy ? 'disabled' : ''}>${recoverBusy ? 'Resuming…' : 'Resume hosting'}</button>
              </form>`
            : ''
        }
      </div>
      <p class="hint" style="text-align:center;margin-top:14px">Need help? <a href="${esc(supportHref)}"${extAttrs}>Support Center</a> · <a href="mailto:hello@whisoo.com">hello@whisoo.com</a></p>
    </div>`;

  const fKey = document.getElementById('f-key');
  const fHost = document.getElementById('f-host');
  const fSession = document.getElementById('f-session');
  const fPoints = document.getElementById('f-points');
  const fPin = document.getElementById('f-pin');
  const formEl = document.getElementById('create-form');
  formEl.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (createBusy) return;
    form = {
      creationKey: fKey.value.trim(),
      hostName: fHost.value.trim(),
      sessionName: fSession.value.trim(),
      startingPoints: fPoints.value.trim(),
      hostPin: fPin.value.trim(),
    };
    const errEl = document.getElementById('create-error');
    const showErr = (msg) => {
      createError = msg;
      errEl.textContent = msg;
      errEl.hidden = false;
    };
    if (!form.creationKey) return showErr('Paste the session creation key (UUID).');
    if (!form.hostName) return showErr('Enter your name.');
    if (form.hostPin && !/^\d{4,8}$/.test(form.hostPin)) return showErr('Recovery PIN must be 4 to 8 digits.');
    createBusy = true;
    createError = '';
    const btn = document.getElementById('create-btn');
    btn.disabled = true;
    btn.textContent = 'Creating…';
    const res = await apiPost(
      base,
      '/host/create',
      {
        creationKey: form.creationKey,
        hostName: form.hostName,
        sessionName: form.sessionName,
        startingPoints: form.startingPoints === '' ? undefined : Number(form.startingPoints),
        hostPin: form.hostPin || undefined,
      },
      { role: 'host' },
    );
    createBusy = false;
    if (!res.ok) {
      showErr(res.error || 'Could not create the session.');
      btn.disabled = false;
      btn.textContent = 'Create session';
      return;
    }
    if (res.json?.hostToken) setAuthToken('host', res.json.hostToken);
    form.creationKey = '';
    form.hostPin = '';
    reconnectSocket(); // host:state will arrive on the new socket
  });

  document.getElementById('toggle-wallet-btn')?.addEventListener('click', () => {
    walletOpen = !walletOpen;
    walletError = '';
    renderCreate();
  });
  document.getElementById('wallet-back-btn')?.addEventListener('click', () => {
    walletStep = 'email';
    walletCode = '';
    walletError = '';
    renderCreate();
  });
  document.getElementById('wallet-email-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (walletBusy) return;
    walletEmail = (document.getElementById('w-email')?.value || '').trim();
    if (!walletEmail) return;
    walletBusy = true;
    walletError = '';
    renderCreate();
    const res = await apiPost(base, '/host/auth/request-code', { email: walletEmail });
    walletBusy = false;
    if (!res.ok) {
      walletError = res.error || 'Could not send code right now.';
      renderCreate();
      return;
    }
    walletMsg = res.json?.message || `Check ${walletEmail} for your 6-digit code.`;
    walletStep = 'code';
    renderCreate();
  });
  document.getElementById('wallet-code-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (walletBusy) return;
    walletCode = (document.getElementById('w-code')?.value || '').replace(/\D+/g, '').slice(0, 6);
    if (walletCode.length !== 6) {
      walletError = 'Enter the 6-digit code from your email.';
      renderCreate();
      return;
    }
    walletBusy = true;
    walletError = '';
    renderCreate();
    const res = await apiPost(base, '/host/auth/verify-code', { email: walletEmail, code: walletCode });
    walletBusy = false;
    if (!res.ok) {
      walletError = res.error || 'Invalid or expired code.';
      renderCreate();
      return;
    }
    walletPasses = Array.isArray(res.json?.passes) ? res.json.passes : [];
    walletStep = 'passes';
    renderCreate();
  });
  document.querySelectorAll('[data-use-pass]').forEach((btn) => {
    btn.addEventListener('click', () => {
      form.creationKey = btn.dataset.usePass || '';
      walletOpen = false;
      toast('Host pass loaded — enter your name to launch.', 'ok');
      renderCreate();
      document.getElementById('f-host')?.focus();
    });
  });

  document.getElementById('toggle-recover-btn')?.addEventListener('click', () => {
    recoverOpen = !recoverOpen;
    recoverError = '';
    renderCreate();
  });
  const recForm = document.getElementById('recover-form');
  if (recForm) {
    const rCode = document.getElementById('r-code');
    const rPin = document.getElementById('r-pin');
    rCode.addEventListener('input', () => {
      rCode.value = rCode.value.toUpperCase().replace(/[^A-Z0-9]/g, '').slice(0, 6);
    });
    recForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      if (recoverBusy) return;
      recoverCode = rCode.value.trim().toUpperCase();
      recoverPin = rPin.value.trim();
      const rErr = document.getElementById('recover-error');
      const showRecErr = (msg) => {
        recoverError = msg;
        rErr.textContent = msg;
        rErr.hidden = false;
      };
      if (!recoverCode || !/^\d{4,8}$/.test(recoverPin)) return showRecErr('Enter the session code and your 4–8 digit PIN.');
      recoverBusy = true;
      recoverError = '';
      const rBtn = document.getElementById('recover-btn');
      rBtn.disabled = true;
      rBtn.textContent = 'Resuming…';
      const res = await apiPost(base, '/host/recover', { code: recoverCode, pin: recoverPin });
      recoverBusy = false;
      if (!res.ok) {
        showRecErr(res.error || 'Could not resume session.');
        rBtn.disabled = false;
        rBtn.textContent = 'Resume hosting';
        return;
      }
      if (res.json?.hostToken) setAuthToken('host', res.json.hostToken);
      recoverOpen = false;
      recoverPin = '';
      reconnectSocket();
    });
  }
  if (!form.creationKey) fKey.focus();
  else fHost.focus();
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

function joinUrlFor(payload) {
  const s = payload.session;
  if (payload.publicUrl) return `${payload.publicUrl.replace(/\/$/, '')}/play?session=${s.code}`;
  const h = location.hostname;
  if (h && h !== 'localhost' && h !== '127.0.0.1' && h !== '::1' && h !== '[::1]') {
    return `${location.origin}/play?session=${s.code}`;
  }
  if (payload.joinUrls && payload.joinUrls.length) return payload.joinUrls[0];
  return `${location.origin}/play?session=${s.code}`;
}
function tvUrlFor(payload) {
  const s = payload.session;
  const tok = s.tvToken ? `&token=${encodeURIComponent(s.tvToken)}` : '';
  return `${location.origin}/tv?code=${s.code}${tok}`;
}

function renderDashboard() {
  destroyHostBriefingDeck();
  const p = state;
  if (!p) return;
  const s = p.session;
  if (s.finalized) {
    renderFinalView(p);
    return;
  }
  const g = p.game;
  const games = p.games || [];
  const selectedGameId = s.defaultGameId || games[0]?.id || 'virus';
  const selectedMeta = games.find((x) => x.id === selectedGameId) || games[0];
  const memberIds = new Set(s.members.map((m) => m.id));
  const joinUrl = joinUrlFor(p);
  const tvUrl = tvUrlFor(p);
  const statusPill = g ? (g.ended ? '<span class="pill red">Game over</span>' : '<span class="pill live">Game in progress</span>') : '<span class="pill gold">Waiting room</span>';

  if (!s.hostLog) hostLogOpen = false;
  const prevLog = app.querySelector('.host-log-modal .action-log');
  const prevLogTop = prevLog ? prevLog.scrollTop : 0;
  document.title = `${s.name} — Host`;
  app.innerHTML = `
    <div class="dash-wrap">
      <header class="d-top">
        <div class="d-brand">
          <span class="d-mark"><img src="/icons/whisoo.svg" alt="" width="28" height="28"></span>
          <div>
            <div class="eyebrow">HOST DECK · SESSION ${esc(s.code)}</div>
            <h1>${esc(s.name)}</h1>
          </div>
        </div>
        <div class="d-top-actions">
          ${statusPill}
          ${s.sandbox ? '<span class="pill blue">Test room · bots</span>' : ''}
          ${
            s.expiresAt || s.maxPlayers
              ? (() => {
                  const leftMs = s.expiresAt ? Math.max(0, s.expiresAt - Date.now()) : null;
                  const leftLabel =
                    leftMs == null
                      ? ''
                      : leftMs <= 0
                        ? 'Pass expired'
                        : `${Math.floor(leftMs / 3600000)}h ${Math.floor((leftMs % 3600000) / 60000)}m left`;
                  const capLabel = s.maxPlayers ? `max ${s.maxPlayers}` : '';
                  const parts = [capLabel, leftLabel].filter(Boolean).join(' · ');
                  return `<span class="pill ${s.expired ? 'red' : ''}">${esc(parts)}</span>`;
                })()
              : ''
          }
          <span class="pill">Host: ${esc(s.hostName)}</span>
          ${
            s.hostLog
              ? `<button class="btn small ghost" data-open-host-log aria-haspopup="dialog">Activity log${
                  g && Array.isArray(g.actionLog) ? ` <span class="pill live">${g.actionLog.length}</span>` : ''
                }</button>`
              : ''
          }
          <button class="btn ghost small theme-btn-dash" type="button" data-theme-toggle aria-label="Toggle theme" title="Toggle light or dark mode">${themeIconFor()}</button>
          <button class="btn ghost small" id="end-session-btn" ${g && !g.ended ? 'disabled title="Finish the active game first"' : ''}>End session</button>
        </div>
      </header>
      <div class="layout">
        <div class="col">
          ${renderJoinCard(s, joinUrl, tvUrl)}
          ${s.tournament ? renderTournamentCard(s.tournament, g) : ''}
          ${g ? renderGamePanel(p, g) : s.tournament?.status === 'active' ? '' : renderSetupCard(p, s, games, selectedGameId, selectedMeta)}
          ${renderHistoryCard(s)}
        </div>
        <div class="col">
          ${renderMembersCard(s, selectedMeta, g)}
          ${renderStandingsCard(p, memberIds)}
        </div>
      </div>
    </div>
    ${hostLogOpen && s.hostLog ? renderHostLogModal(g) : ''}`;

  bindDashboard(p, joinUrl, tvUrl);
  refreshThemeUi();
  const nextLog = app.querySelector('.host-log-modal .action-log');
  if (nextLog && prevLogTop) nextLog.scrollTop = prevLogTop;
}

// ---------------------------------------------------------------------------
// Final ranking view (host pressed “End session”)
// ---------------------------------------------------------------------------

function renderFinalView(p) {
  const s = p.session;
  const ranking = s.finalRanking || [];
  const winners = ranking.filter((r) => r.rank === 1);
  const winnersWithPhrases = winners.filter((w) => w.winningPhrase);
  const winnerNames = winners.map((w) => w.name).join(' & ') || 'No players';
  const topPts = winners[0]?.points ?? 0;
  const hist = (s.history || []).length;
  const quoteHTML = winnersWithPhrases.length
    ? winnersWithPhrases.length === 1
      ? `<blockquote class="final-quote">“${esc(winnersWithPhrases[0].winningPhrase)}”</blockquote>`
      : `<div class="final-quotes">${winnersWithPhrases
          .map((w) => `<div class="final-quote-item"><b>${esc(w.name)}:</b> <span>“${esc(w.winningPhrase)}”</span></div>`)
          .join('')}</div>`
    : '';
  document.title = `${s.name} — Final standings`;
  app.innerHTML = `
    <div class="dash-wrap final-wrap">
      <header class="d-top">
        <div class="d-brand">
          <span class="d-mark final-mark">♛</span>
          <div>
            <div class="eyebrow">SESSION OVER · ROOM ${esc(s.code)}</div>
            <h1>${esc(s.name)}</h1>
          </div>
        </div>
        <div class="d-top-actions">
          <span class="pill gold">Final standings</span>
          <button class="btn ghost small theme-btn-dash" type="button" data-theme-toggle aria-label="Toggle theme" title="Toggle light or dark mode">${themeIconFor()}</button>
          <button class="btn ghost small" id="reopen-session-btn">↩ Return to lobby</button>
          <button class="btn danger small" id="close-session-btn">Close session</button>
        </div>
      </header>
      <section class="card final-hero">
        <div class="eyebrow">${winners.length === 1 ? 'WINNER' : 'WINNERS'}</div>
        <h2 class="final-winner">${esc(winnerNames)}</h2>
        <p class="muted">◆ ${esc(String(topPts))} gem${Math.abs(Number(topPts)) === 1 ? '' : 's'} · ${ranking.length} player${ranking.length === 1 ? '' : 's'} · ${hist} game${hist === 1 ? '' : 's'} played</p>
        ${quoteHTML}
      </section>
      ${
        s.tier === 'trial' || s.tier === 'trial_free'
          ? `<section class="trial-upgrade-card" aria-label="Upgrade host pass">
              <div class="tuc-copy">
                <span class="tuc-tag">${s.tier === 'trial_free' ? 'FREE 4-PLAYER TIER' : '14-DAY FREE TRIAL'}</span>
                <h3>${s.tier === 'trial_free' ? 'Ready for a bigger table next time?' : 'Love hosting? Keep unlimited 12-player nights all year.'}</h3>
                <p>Upgrade to the one-time $29 Host Year Pass (no auto-renew) or a $19.99 Big Party Pass for up to 40 guests. Friends always play free.</p>
              </div>
              <div class="tuc-actions">
                <a class="tuc-btn-primary" href="${esc(buyPassUrl())}" target="_blank" rel="noopener">Host Year Pass — $29</a>
                <a class="tuc-btn-secondary" href="${esc(buyPassUrl())}" target="_blank" rel="noopener">See All Passes</a>
              </div>
            </section>`
          : ''
      }
      <section class="card">
        <div class="card-head"><h2>Final ranking</h2><span class="muted small">live on the TV and every phone</span></div>
        <div class="final-rows">
          ${
            ranking.length
              ? ranking
                  .map(
                    (r) => `<div class="final-row ${r.rank === 1 ? 'champ' : ''}">
                      <span class="fr-rank">${r.rank}</span>
                      <span class="fr-name"><span class="wh-pl-id">${avatarHTML(r.avatar || defaultAvatarFor(r.id || r.name), { size: 28, animated: true, decorative: true })}<span>${esc(r.name)}</span></span></span>
                      <span class="fr-games muted small">${r.gamesPlayed || 0} game${(r.gamesPlayed || 0) === 1 ? '' : 's'}</span>
                      <b class="fr-pts">◆ ${r.points}</b>
                    </div>`,
                  )
                  .join('')
              : '<p class="empty-note">No players joined this session.</p>'
          }
        </div>
      </section>
    </div>`;

  document.getElementById('close-session-btn')?.addEventListener('click', async () => {
    const res = await hostAct({ type: 'closeSession' }, { confirmText: 'Close the session and disconnect everyone?' });
    if (res.ok) {
      state = null;
      createError = '';
      screen = 'create';
      render();
    }
  });
  document.getElementById('reopen-session-btn')?.addEventListener('click', async () => {
    await hostAct({ type: 'cancelEndSession' }, { okMessage: 'Back to the lobby — scores are intact.' });
  });
}

function renderTvPairingBanner(s) {
  const reqs = Array.isArray(s.pendingTvPairs) ? s.pendingTvPairs : [];
  if (!reqs.length) return '';
  return `
    <div class="tv-pair-banner" role="region" aria-label="TV pairing requests">
      <div class="tpb-head">
        <span class="pill gold">TV pairing request</span>
        <span class="muted small">Check the 4-digit code shown on the TV screen before approving.</span>
      </div>
      ${reqs
        .map(
          (r) => `<div class="tpb-row" data-tv-pair-req="${esc(r.id)}">
            <div class="tpb-info">
              <span class="tpb-code">${esc(r.pairCode)}</span>
              <span class="tpb-desc">TV wants to connect to <b>${esc(s.code)}</b></span>
            </div>
            <div class="tpb-actions">
              <button class="btn small primary" type="button" data-approve-tv="${esc(r.id)}">Approve TV</button>
              <button class="btn small ghost" type="button" data-deny-tv="${esc(r.id)}">Deny</button>
            </div>
          </div>`,
        )
        .join('')}
    </div>`;
}

function renderJoinCard(s, joinUrl, tvUrl) {
  const tvCount = Number(s.tvCount) || 0;
  return `
    <section class="card join-card">
      <div class="card-head">
        <h2>Invite players</h2>
        <span class="label-row"><span class="pill ${tvCount > 0 ? 'live' : ''}">🔒 ${tvCount > 0 ? `${tvCount} TV paired` : 'TV locked'}</span>${tipBtn(`Open your private TV link to connect instantly, or enter code ${s.code} on /tv and tap Approve TV here.`, 'About TV pairing lock')}</span>
      </div>
      ${renderTvPairingBanner(s)}
      <div class="join-code-row">
        <div class="join-qr"><img src="${esc(base)}/api/qr?data=${encodeURIComponent(joinUrl)}&size=300" alt="Join QR code"></div>
        <div class="join-meta">
          <span class="jm-label">Session code</span>
          <div class="join-code">${esc(s.code)}</div>
          <span class="jm-label" style="margin-top:6px">Phone join link</span>
          <span class="jm-url">${esc(joinUrl.replace(/^https?:\/\//, ''))}</span>
          <div class="jm-row">
            <button class="btn small ghost" data-copy="${esc(joinUrl)}">Copy link</button>
            <a class="btn small ghost" id="open-tv-link" href="${esc(tvUrl)}" target="_blank" rel="noopener">Open TV screen ↗</a>
            <button class="btn small ghost" data-copy="${esc(tvUrl)}">Copy TV link</button>
            <button class="btn small ghost" id="reset-tv-btn" type="button" title="Disconnect all paired TVs and rotate the TV link">Reset TV lock</button>
          </div>
        </div>
      </div>
    </section>`;
}

function renderMembersCard(s, meta, g) {
  const gameActive = !!g;
  const inPlay = !!g && !g.ended && g.phase !== 'briefing';
  const members = s.members;
  const n = members.length;
  const limitLabel = meta ? (meta.maxPlayers != null ? `${meta.minPlayers}–${meta.maxPlayers}` : `${meta.minPlayers}+`) : '';
  const ready = !!meta && n >= meta.minPlayers && (meta.maxPlayers == null || n <= meta.maxPlayers);
  return `
    <section class="card">
      <div class="card-head">
        <h2>Members</h2>
        <span class="pill ${ready ? 'live' : ''}">${n}${s.maxPlayers ? ` / ${s.maxPlayers}` : ''} joined${meta ? ` · needs ${limitLabel}` : ''}</span>
      </div>
      ${
        (s.tier === 'trial' || s.tier === 'trial_free') && s.maxPlayers && n >= s.maxPlayers
          ? `<p class="trial-cap-note">${s.tier === 'trial_free' ? `Free tier limit reached (${n}/${s.maxPlayers}).` : `Trial cap reached (${n}/${s.maxPlayers}).`} <a href="${esc(buyPassUrl())}" target="_blank" rel="noopener">Upgrade to Host Year ($29) or Big Party ($19.99)</a> for 12–40 players.</p>`
          : ''
      }
      <div class="members-list">
        ${
          n === 0
            ? '<p class="empty-note">Waiting for players to scan the QR code…</p>'
            : members
                .map(
                  (m) => `
          <div class="member-row">
            ${avatarHTML(m.avatar || defaultAvatarFor(m.id || m.name), { size: 34, animated: true, decorative: true })}
            <div style="flex:1;min-width:0">
              <div class="m-name">${esc(m.name)}${m.hasWinningPhrase === false ? ' <span class="pill red" style="margin-left:6px;font-size:10px">Needs phrase</span>' : ''}</div>
              <div class="m-sub">${m.gamesPlayed} game${m.gamesPlayed === 1 ? '' : 's'} · ${m.wins || 0} win${(m.wins || 0) === 1 ? '' : 's'} · ${m.globalPoints ?? 0} all-time</div>
            </div>
            <span class="m-pts">◆ ${m.points}</span>
            <button class="btn small ghost" data-remove-member="${esc(m.id)}" title="${inPlay ? 'Remove this player from the game and the session' : 'Remove from session'}">Remove</button>
          </div>`,
                )
                .join('')
        }
      </div>
      <div class="inline-form" style="margin-top:12px">
        <label class="field"><span class="label-row">Starting gems (◆ max 10) ${tipBtn('Applies to players who join from now on (0–10); current players keep tonight’s gems.', 'About starting gems')}</span>
          <input id="starting-points-input" type="number" min="0" max="10" step="1" value="${s.startingPoints}" ${gameActive ? 'disabled' : ''}>
        </label>
        <button class="btn small ${gameActive ? '' : 'primary'}" id="save-points-btn" ${gameActive ? 'disabled' : ''}>Save</button>
      </div>
    </section>`;
}

function renderTournamentCard(t, g) {
  if (!t) return '';
  const liveHeatRunning = !!g && !g.ended;
  const canStartNext = t.status === 'active' && t.canAdvance && !liveHeatRunning;
  const stagesHtml = (t.stages || [])
    .map(
      (st) => `<div class="tourn-stage ${st.isCurrent ? 'is-current' : ''}">
        <div class="tourn-stage-head">
          <span>${esc(st.label)}</span>
          <small>${st.heats.length} heat${st.heats.length === 1 ? '' : 's'}</small>
        </div>
        <div class="tourn-heats">
          ${st.heats
            .map((h) => {
              const advSet = new Set(h.advancingIds || []);
              const elimSet = new Set(h.eliminatedIds || []);
              const badge =
                h.status === 'active'
                  ? '<span class="pill live">Live</span>'
                  : h.status === 'done'
                    ? '<span class="pill gold">Done</span>'
                    : '<span class="pill">Up next</span>';
              return `<div class="tourn-heat is-${esc(h.status)}">
                <div class="th-top">
                  <b>${esc(h.label)}</b>
                  <span class="th-meta">top ${h.advanceCount} advance</span>
                  ${badge}
                </div>
                <div class="th-players">
                  ${(h.players || [])
                    .map((pl) => {
                      const cls = advSet.has(pl.id) ? 'is-adv' : elimSet.has(pl.id) ? 'is-elim' : '';
                      return `<span class="th-player ${cls}">${advSet.has(pl.id) ? '✓ ' : ''}${esc(pl.name)}</span>`;
                    })
                    .join('')}
                </div>
              </div>`;
            })
            .join('')}
        </div>
      </div>`,
    )
    .join('');

  return `
    <section class="card tourn-card">
      <div class="card-head">
        <div>
          <div class="eyebrow">TOURNAMENT BRACKET · ${esc(t.gameTitle)}</div>
          <h2>${t.status === 'completed' ? 'Tournament Complete' : `${esc(t.stageLabel)} · Heat ${t.heatNumber} of ${t.heatTotal}`}</h2>
        </div>
        <span class="pill ${t.status === 'completed' ? 'gold' : 'live'}">${t.status === 'completed' ? 'Champion crowned' : `Top ${t.advanceCount} advance`}</span>
      </div>
      ${
        t.status === 'completed' && (t.champions || []).length
          ? `<div class="tourn-champ-banner">♛ Champion${t.champions.length > 1 ? 's' : ''}: <b>${esc(t.champions.map((c) => c.name).join(' & '))}</b></div>`
          : ''
      }
      <div class="tourn-stages">${stagesHtml}</div>
      <div class="live-controls" style="margin-top:12px">
        ${canStartNext ? `<button class="btn primary big" id="start-next-heat-btn" type="button">▶ ${esc(t.nextActionLabel)}</button>` : ''}
        <button class="btn ghost small" id="end-tournament-btn" type="button" ${liveHeatRunning ? 'disabled title="Finish or cancel the current heat first"' : ''}>${t.status === 'completed' ? 'Close bracket & return to lobby' : 'End tournament'}</button>
      </div>
    </section>`;
}

function renderSetupCard(p, s, games, selectedGameId, meta) {
  const n = s.members.length;
  const limitLabel = meta ? (meta.maxPlayers != null ? `${meta.minPlayers}–${meta.maxPlayers}` : `${meta.minPlayers}+`) : '';
  const tCfg = meta?.tournament || { minBatchSize: Math.max(2, meta?.minPlayers || 2), idealBatchSize: 6, maxBatchSize: 8 };
  const canTournament = !!meta && n >= tCfg.minBatchSize * 2;
  const suggestTournament = canTournament && n > tCfg.maxBatchSize;
  const effectiveFormat = !canTournament
    ? 'single'
    : formatChoice === 'auto'
      ? suggestTournament
        ? 'tournament'
        : 'single'
      : formatChoice;
  const opts = (meta?.optionDefs || [])
    .map((def) => {
      if (def.type !== 'select') return '';
      const current = Number(s.gameOptions?.[def.key] ?? def.default);
      return `<label class="field">${esc(def.label)}
        <select data-opt="${esc(def.key)}">
          ${def.choices.map((c) => `<option value="${c.value}" ${Number(c.value) === current ? 'selected' : ''}>${esc(c.label)}</option>`).join('')}
        </select>
      </label>`;
    })
    .join('');
  const formatField = canTournament
    ? `<label class="field"><span class="label-row">Play format ${tipBtn('Splits big teams into balanced elimination heats (Quarterfinals → Semifinals → Final). Waiting players see their exact turn status on their phone.', 'About tournament batches')}</span>
        <select id="format-select">
          <option value="single" ${effectiveFormat === 'single' ? 'selected' : ''}>Single table (all ${n} players)</option>
          <option value="tournament" ${effectiveFormat === 'tournament' ? 'selected' : ''}>Tournament batches (Quarter/Semifinals)${suggestTournament ? ' · Recommended' : ''}</option>
        </select>
      </label>`
    : '';
  const missingPhrase = s.members.filter((m) => m.hasWinningPhrase === false);
  let reason;
  let canStart = true;
  if (s.expired) {
    reason = 'This host pass has expired. End the session to reveal final standings, or open a new pass.';
    canStart = false;
  } else if (!meta) {
    reason = 'No games registered.';
    canStart = false;
  } else if (n < meta.minPlayers) {
    reason = `Waiting for ${meta.minPlayers - n} more member${meta.minPlayers - n === 1 ? '' : 's'} — ${meta.title} needs ${limitLabel} players.`;
    canStart = false;
  } else if (meta.maxPlayers != null && n > meta.maxPlayers) {
    reason = `${n} members is over the ${meta.maxPlayers}-player limit for ${meta.title}. Remove ${n - meta.maxPlayers} member(s) first.`;
    canStart = false;
  } else if (missingPhrase.length) {
    reason = `Waiting for winning phrase from ${missingPhrase.map((m) => m.name).join(', ')}.`;
    canStart = false;
  } else if (effectiveFormat === 'tournament') {
    reason = `${n} players ready — Tournament batches (~${tCfg.idealBatchSize}/heat, winners advance to the Grand Final).`;
  } else {
    reason = `${n} players ready — ${meta.title} supports ${limitLabel}.`;
  }
  return `
    <section class="card">
      <div class="card-head"><h2>Game setup</h2><span class="pill gold">${games.length} game${games.length === 1 ? '' : 's'} available</span></div>
      <div class="setup-row">
        <label class="field">Game
          <select id="game-select">
            ${games.map((gm) => `<option value="${esc(gm.id)}" ${gm.id === selectedGameId ? 'selected' : ''}>${esc(tGame(gm.id, 'title', gm.title))} · ${esc(gm.playersLabel || (gm.maxPlayers != null ? gm.minPlayers + '–' + gm.maxPlayers : gm.minPlayers + '+') + ' players')}</option>`).join('')}
          </select>
        </label>
        ${formatField}
        ${opts}
      </div>
      ${
        meta
          ? `<div class="hint" style="display:flex;align-items:center;gap:10px;margin-top:2px;margin-bottom:10px">
              <img src="/icons/games/${esc(meta.id)}.svg" alt="" width="28" height="28" onerror="this.src='/icons/whisoo-mark.svg'" style="flex-shrink:0;border-radius:5px;background:#0C0B0A;padding:3px;border:1px solid rgba(244,239,228,0.14)">
              <span>${esc(tGame(meta.id, 'tagline', meta.tagline || meta.description || ''))}</span>
            </div>`
          : ''
      }
      <div class="start-box">
        <p class="start-reason ${canStart ? 'ok' : ''}">${esc(reason)}</p>
        <button class="btn primary big block" id="start-game-btn" data-tournament-mode="${effectiveFormat === 'tournament' ? '1' : '0'}" ${canStart ? '' : 'disabled'}>${effectiveFormat === 'tournament' ? `Start ${meta ? esc(tGame(meta.id, 'title', meta.title)) : 'game'} Tournament (${n} players)` : `Start ${meta ? esc(tGame(meta.id, 'title', meta.title)) : 'game'} with ${n} player${n === 1 ? '' : 's'}`}</button>
      </div>
    </section>`;
}

function logTime(ts) {
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });
  } catch {
    return '';
  }
}

function actionLogRow(e) {
  const kind = String(e.kind || 'action').replace(/[^a-z0-9_-]/gi, '') || 'action';
  const role = String(e.actorRole || '').replace(/[^a-z0-9_-]/gi, '');
  const isHost = e.source === 'host';
  const who = isHost
    ? '<b>Host</b>'
    : `<b>${esc(e.actorName || 'Player')}</b>${e.actorNumber != null ? `<span class="al-num">#${esc(e.actorNumber)}</span>` : ''}${
        e.actorRoleLabel ? `<span class="al-role${role ? ' r-' + role : ''}">${esc(e.actorRoleLabel)}</span>` : ''
      }${e.bot ? '<span class="al-bot">bot</span>' : ''}`;
  return `<div class="al-row ${kind}${isHost ? ' host' : ''}">
    <span class="al-meta"><span class="al-round">R${esc(e.round ?? 0)}</span><span class="al-time">${esc(logTime(e.ts))}</span></span>
    <span class="al-body"><span class="al-who">${who}</span> <span class="al-text">${esc(e.text || '')}</span></span>
  </div>`;
}

// Host action log lives behind a click (topbar "Action log" button) so the
// dashboard homepage stays decluttered. Only available while the admin shares it.
function renderHostLogModal(g) {
  const hasLog = !!(g && Array.isArray(g.actionLog));
  const entries = hasLog ? g.actionLog.slice(-120).reverse() : [];
  return `<div class="log-modal host-log-modal" role="dialog" aria-modal="true" aria-labelledby="host-log-title">
    <div class="log-panel">
      <div class="log-panel-head">
        <div>
          <div class="eyebrow">ACTIVITY LOG${g ? ` · ${esc(g.title || '')}${g.round ? ` · ROUND ${esc(g.round)}` : ''}` : ''}</div>
          <h2 id="host-log-title">Activity log</h2>
          <span class="dr-sub">Shared with the host by the admin · updates live · newest first</span>
        </div>
        <button type="button" class="btn small ghost" data-close-host-log aria-label="Close activity log">✕ Close</button>
      </div>
      <div class="log-toolbar">
        <span class="pill live">Shared by admin</span>
        <span class="hint">The full track of what players did — kills, investigations, tests, research, clues — round by round.</span>
      </div>
      <div class="action-log">${
        entries.length
          ? entries.map((e) => actionLogRow(e)).join('')
          : g
            ? '<p class="log-empty" style="margin:0">No player actions yet. Every move appears here as it happens.</p>'
            : '<p class="log-empty" style="margin:0">The activity log starts as soon as the next game begins.</p>'
      }</div>
    </div>
  </div>`;
}

function feedLines(events) {
  const lines = [];
  for (const ev of (events || []).slice(-16)) {
    if (ev.type === 'round_ended') {
      lines.push({
        tone: 'round',
        text: `Round ${ev.round} ended · cure ${ev.cureProgress}/2${ev.progressed ? ' (progress made)' : ''} · infected ${ev.infectedCount}`,
      });
      for (const d of ev.virusDeaths || []) {
        lines.push({ tone: 'death', text: `#${d.number} ${d.name} (${roleName(d.role)}) died from the virus` });
      }
    } else if (ev.type === 'round_started') {
      lines.push({ tone: 'round', text: ev.round === 1 ? 'Round 1 began' : `Round ${ev.round} started by the host` });
    } else if (ev.type === 'death') {
      for (const d of ev.deaths || []) lines.push({ tone: 'death', text: `#${d.number} ${d.name} eliminated — ${roleName(d.role)}` });
    } else if (ev.type === 'game_over') {
      lines.push({ tone: 'round', text: `Game over — ${ev.winner === 'citizens' ? 'Citizens' : 'Terrorists'} win` });
    }
  }
  return lines;
}

function renderGamePanel(p, g) {
  if (g.phase === 'briefing') {
    return `
      <section class="card">
        <div class="live-head">
          <div><div class="eyebrow">HOW IT WORKS · BRIEFING</div><h2>${esc(g.title)}</h2></div>
          <span class="pill gold">Flashcards on TV &amp; phones</span>
        </div>
        <div id="host-briefing-deck" data-host-deck-game="${esc(g.gameId || '')}" style="margin:10px 0 12px"></div>
        <div class="live-controls" style="margin-top:10px">
          <button class="btn primary big" id="start-dealing-btn">▶ Start game — open the draw</button>
          <button class="btn ghost" id="finish-game-btn">↩ Return to lobby</button>
        </div>
      </section>`;
  }

  if (g.phase === 'dealing') {
    return `
      <section class="card">
        <div class="live-head">
          <div><div class="eyebrow">THE DRAW · DEALING CARDS</div><h2>${esc(g.title)}</h2></div>
          <span class="pill gold">${g.drawnCount} / ${g.totalPlayers} drawn</span>
        </div>
        <p class="hint" style="margin-bottom:10px">Wait for everyone to draw on their phone, then begin Round 1.</p>
        <div class="draw-grid">
          ${g.players
            .map(
              (pl) => `<div class="draw-chip ${pl.drawn ? 'done' : ''}"><span class="dc-mark">${pl.drawn ? '✓' : '…'}</span>${esc(pl.name)}</div>`,
            )
            .join('')}
        </div>
        <div class="live-controls" style="margin-top:12px">
          ${g.allDrawn ? '' : '<button class="btn ghost" id="reveal-all-btn">Reveal remaining cards for everyone</button>'}
          <button class="btn primary ${g.allDrawn ? 'big' : ''}" id="begin-btn" ${g.allDrawn ? '' : 'disabled'}>${g.allDrawn ? 'Begin Round 1' : `Waiting for ${g.totalPlayers - g.drawnCount} player(s) to draw`}</button>
          <button class="btn ghost" id="return-lobby-btn">↩ Return to lobby</button>
        </div>
      </section>`;
  }

  if (g.phase === 'playing') {
    if (g.host) return renderGenericLivePanel(p, g);
    const paused = !!g.timer?.paused;
    const awaiting = !!g.awaitingNextRound;
    const nextRound = g.nextRound ?? g.round;
    const lines = feedLines(g.events);
    if (awaiting) {
      return `
      <section class="card">
        <div class="live-head">
          <div><div class="eyebrow">BETWEEN ROUNDS</div><h2>${esc(g.title)}</h2></div>
          <span class="pill gold">Waiting for you</span>
        </div>
        <div class="live-panel">
          <div class="live-clock-row">
            <div class="live-round"><span>Next round</span><b>${nextRound}</b></div>
            <div class="live-timer" ${timerAttrs(g.timer, g.roundMs, clockSkew)}>--:--</div>
          </div>
          <div class="live-stats">
            <div class="live-stat"><span>Alive</span><b>${g.aliveCount}</b></div>
            <div class="live-stat"><span>Infected <em>(announced)</em></span><b>${g.infectedCount == null ? '—' : g.infectedCount}</b></div>
            <div class="live-stat"><span>Cure research</span><b>${g.cureProgress}/2</b></div>
          </div>
          <div class="live-controls">
            <button class="btn primary big" id="start-round-btn">▶ Start Round ${nextRound}</button>
            <button class="btn ghost" id="restart-game-btn">↻ Restart game</button>
            <button class="btn ghost" id="return-lobby-btn">↩ Return to lobby</button>
          </div>
          <div>
            <div class="eyebrow" style="margin-bottom:6px">Public announcements</div>
            <div class="feed">${lines.length ? lines.map((l) => `<div class="feed-line ${l.tone}">${esc(l.text)}</div>`).join('') : '<div class="feed-line">No announcements yet.</div>'}</div>
          </div>
          <p class="hint">${g.players.filter((x) => !x.alive).length ? `Eliminated: ${g.players.filter((x) => !x.alive).map((x) => esc(x.name)).join(', ')}` : 'No one has been eliminated yet.'}</p>
        </div>
      </section>`;
    }
    return `
      <section class="card">
        <div class="live-head">
          <div><div class="eyebrow">LIVE GAME</div><h2>${esc(g.title)}</h2></div>
          <span class="pill live">${paused ? 'Paused' : 'Playing'}</span>
        </div>
        <div class="live-panel">
          <div class="live-clock-row">
            <div class="live-round"><span>Round</span><b>${g.round}${g.players?.length === 8 ? ' <small style="font-size:16px;color:var(--muted)">/ 7</small>' : ''}</b></div>
            <div class="live-timer ${paused ? '' : ''}" ${timerAttrs(g.timer, g.roundMs, clockSkew)}>--:--</div>
          </div>
          <div class="live-stats">
            <div class="live-stat"><span>Alive</span><b>${g.aliveCount}</b></div>
            <div class="live-stat"><span>Infected <em>(last round)</em></span><b>${g.infectedCount == null ? '—' : g.infectedCount}</b></div>
            <div class="live-stat"><span>Cure research</span><b>${g.cureProgress}/2</b></div>
          </div>
          <div class="live-controls">
            <button class="btn ${paused ? 'primary' : 'ghost'}" id="${paused ? 'resume-btn' : 'pause-btn'}">${paused ? '▶ Resume clock' : '⏸ Pause clock'}</button>
            <button class="btn ghost" id="end-round-btn">⏭ End round now</button>
            <button class="btn ghost" id="restart-game-btn">↻ Restart game</button>
            <button class="btn ghost" id="return-lobby-btn">↩ Return to lobby</button>
          </div>
          <div>
            <div class="eyebrow" style="margin-bottom:6px">Public announcements</div>
            <div class="feed">${lines.length ? lines.map((l) => `<div class="feed-line ${l.tone}">${esc(l.text)}</div>`).join('') : '<div class="feed-line">No announcements yet.</div>'}</div>
          </div>
          <p class="hint">${g.players.filter((x) => !x.alive).length ? `Eliminated: ${g.players.filter((x) => !x.alive).map((x) => esc(x.name)).join(', ')}` : 'No one has been eliminated yet.'}</p>
        </div>
      </section>`;
  }

  // ended
  const res = g.result;
  if (res && !(res.winner === 'citizens' || res.winner === 'terrorists')) return renderGenericEndedPanel(p, g);
  const players = res?.players || [];
  const reasonText =
    res?.reason === 'cure'
      ? 'The cure was developed.'
      : res?.reason === 'terrorists_dead'
        ? 'Both Terrorists were eliminated.'
        : res?.reason === 'citizens_dead'
          ? 'All citizens were eliminated.'
          : res?.reason === 'round_limit'
            ? res?.winner === 'citizens'
              ? 'Round 7 ended with no Terrorist alive.'
              : 'Round 7 ended with a Terrorist still alive.'
            : 'Everyone except the antibody holder was eliminated.';
  return `
    <section class="card">
      <div class="live-head">
        <div><div class="eyebrow">GAME OVER</div><h2>${esc(g.title)}</h2></div>
        <span class="pill red">Round ${res?.round ?? g.round}</span>
      </div>
      <div class="live-panel">
        <div class="result-banner ${res?.winner || ''}">
          <h3>${res?.winner === 'citizens' ? 'CITIZENS WIN' : 'TERRORISTS WIN'}</h3>
          <p>${esc(reasonText)} Points are in each player’s game-night total.</p>
        </div>
        <div class="res-rows">
          ${players
            .slice()
            .sort((a, b) => a.number - b.number)
            .map((pl) => {
              const pts = pl.points || 0;
              const brk = (pl.breakdown || []).map((b) => `${b.label} ${b.value > 0 ? '+' : ''}${b.value}`).join(' · ');
              return `<div class="res-row">
                <span class="rr-num">${pl.number}</span>
                <span class="rr-who"><b>${esc(pl.name)}</b> — ${esc(roleName(pl.role))}${pl.antibody ? ' · antibody holder' : ''}${pl.alive ? '' : ` · died R${pl.deathRound ?? '?'}`}<span>${esc(brk)}</span></span>
                <span class="rr-pts ${pts < 0 ? 'neg' : ''}">${pts > 0 ? '+' : ''}${pts}<small>pts this game</small></span>
              </div>`;
            })
            .join('')}
        </div>
        ${
          p.session.tournament?.canAdvance
            ? `<button class="btn primary big block" data-start-next-heat="1" type="button">▶ ${esc(p.session.tournament.nextActionLabel)}</button>`
            : ''
        }
        <button class="btn ${p.session.tournament?.canAdvance ? 'ghost' : 'primary big'} block" id="finish-game-btn">↩ Return to lobby</button>
      </div>
    </section>`;
}

// Generic live panel for games that provide a `host` summary block in publicView
// (e.g. Remove One). The Virus Game keeps its own tailored panel above.
function renderGenericLivePanel(p, g) {
  const paused = !!g.timer?.paused;
  const awaiting = !!g.awaitingNextRound;
  const isRulesRace = g.gameId === 'rules-race';
  const nextRound = g.nextRound ?? g.round + 1;
  const roundNo = g.round && g.round > 0 ? g.round : 1;
  const turnNo = Number(g.turnNumber) || 0;
  const turnTotal = Number(g.turnTotal) || 0;
  const rawStep = String(g.host.stepLabel || '');
  const stepText = rawStep.replace(/^ROUND \d+ · /, '');
  const roundEyebrow = awaiting
    ? isRulesRace
      ? esc(rawStep || `ROUND ${roundNo} COMPLETE · WAITING FOR HOST`)
      : 'ROUND RESULTS'
    : isRulesRace
      ? `ROUND ${roundNo}${stepText ? ` · ${esc(stepText)}` : ''}`
      : `LIVE GAME · ${esc(rawStep)}`;
  const stats = (g.host.stats || [])
    .map((st) => `<div class="live-stat"><span>${esc(st.label)}</span><b>${esc(st.value)}</b></div>`)
    .join('');
  const feed = (g.host.feed || []).map((l) => `<div class="feed-line ${esc(l.tone || '')}">${esc(l.text)}</div>`).join('');
  const roster = (g.host.roster || [])
    .map(
      (r, i) => `<div class="res-row">
        <span class="rr-num">${r.rank ?? i + 1}</span>
        <span class="rr-who"><b>${esc(r.name)}</b><span>${esc(r.sub || '')}</span></span>
        <span class="rr-pts">${esc(r.right ?? '')}</span>
      </div>`,
    )
    .join('');
  return `
    <section class="card">
        <div class="live-head">
        <div><div class="eyebrow">${roundEyebrow}</div><h2 class="label-row">${esc(g.title)} ${tipBtn(awaiting ? 'TV and phones wait for your Start Round click.' : (g.host.hint || 'Forcing resolves the current step immediately using defaults for anyone who has not submitted.'), 'About host controls')}</h2></div>
        <span class="pill ${awaiting ? 'gold' : 'live'}">${awaiting ? 'Waiting for you' : paused ? 'Paused' : 'Playing'}</span>
      </div>
      <div class="live-panel">
        <div class="live-clock-row">
          <div class="live-round"><span>${awaiting ? 'Next round' : 'Round'}</span><b>${awaiting ? nextRound : roundNo}</b></div>
          ${isRulesRace && !awaiting && turnTotal ? `<div class="live-turn"><span>Turn</span><b>${turnNo || '—'}<small> / ${turnTotal}</small></b></div>` : ''}
          <div class="live-timer" ${timerAttrs(g.timer, g.roundMs, clockSkew)}>--:--</div>
        </div>
        <div class="live-stats">${stats}</div>
        <div class="live-controls">
          ${
            g.host.primaryAction
              ? `<button class="btn ${g.host.primaryAction.tone === 'danger' ? 'danger' : 'primary'} big" id="host-primary-act-btn" data-host-act="${esc(g.host.primaryAction.type)}">${esc(g.host.primaryAction.label)}</button>`
              : awaiting
                ? `<button class="btn primary big" id="start-round-btn">▶ Start Round ${nextRound}</button>`
                : `<button class="btn ${paused ? 'primary' : 'ghost'}" id="${paused ? 'resume-btn' : 'pause-btn'}">${paused ? '▶ Resume clock' : '⏸ Pause clock'}</button>
          <button class="btn ghost" id="end-round-btn">⏭ Force this step to resolve</button>`
          }
          <button class="btn ghost" id="restart-game-btn">↻ Restart game</button>
          <button class="btn ghost" id="return-lobby-btn">↩ Return to lobby</button>
        </div>
        <div>
          <div class="eyebrow" style="margin-bottom:6px">Announcements</div>
          <div class="feed">${feed || '<div class="feed-line">No announcements yet.</div>'}</div>
        </div>
        <div style="margin-top:10px">
          <div class="eyebrow" style="margin-bottom:6px">Live standings</div>
          <div class="res-rows">${roster}</div>
        </div>
      </div>
    </section>`;
}

function renderGenericEndedPanel(p, g) {
  const res = g.result;
  const players = res?.players || [];
  return `
    <section class="card">
      <div class="live-head">
        <div><div class="eyebrow">GAME OVER</div><h2>${esc(g.title)}</h2></div>
        <span class="pill gold">${res?.roundsPlayed != null && res?.turns != null ? `Round ${res.roundsPlayed} · ${res.turns} turns` : `Round ${res?.round ?? g.round}`}</span>
      </div>
      <div class="live-panel">
        <div class="result-banner">
          <h3>${esc(res?.headline || 'GAME OVER')}</h3>
          <p>${esc(res?.subline || '')} Points are in each player’s game-night total.</p>
        </div>
        <div class="res-rows">
          ${players
            .map((pl) => {
              const pts = pl.points || 0;
              return `<div class="res-row">
                <span class="rr-num">${pl.rank ?? '·'}</span>
                <span class="rr-who"><b>${esc(pl.name)}</b>${pl.detail ? `<span>${esc(pl.detail)}</span>` : ''}</span>
                <span class="rr-pts ${pts < 0 ? 'neg' : ''}">${pts > 0 ? '+' : ''}${pts}<small>pts this game</small></span>
              </div>`;
            })
            .join('')}
        </div>
        ${
          p.session.tournament?.canAdvance
            ? `<button class="btn primary big block" data-start-next-heat="1" type="button">▶ ${esc(p.session.tournament.nextActionLabel)}</button>`
            : ''
        }
        <button class="btn ${p.session.tournament?.canAdvance ? 'ghost' : 'primary big'} block" id="finish-game-btn">↩ Return to lobby</button>
      </div>
    </section>`;
}

function historyWinnerLabel(h) {
  return (
    h.winnerLabel ||
    (h.winner === 'citizens' ? 'Citizens win' : h.winner === 'terrorists' ? 'Terrorists win' : 'Game complete')
  );
}

function renderHistoryCard(s) {
  const hist = s.history || [];
  return `
    <section class="card">
      <div class="card-head"><h2>Session history</h2><span class="muted small">${hist.length} game${hist.length === 1 ? '' : 's'}</span></div>
      ${
        hist.length === 0
          ? '<p class="empty-note">No games finished in this session yet.</p>'
          : `<div class="history-list">${hist
              .slice(0, 8)
              .map(
                (h) => `<div class="history-item">
                  <div class="hi-top">
                    <span class="hi-title">${esc(h.title)} — ${esc(historyWinnerLabel(h))}</span>
                    <span class="hi-when">${esc(fmtWhen(h.finishedAt))}${h.round ? ` · R${h.round}` : ''}</span>
                  </div>
                  <div class="history-chips">${(h.points || [])
                    .map((pt) => `<span class="history-chip ${pt.delta > 0 ? 'pos' : pt.delta < 0 ? 'neg' : ''}">${esc(pt.name)} ${pt.delta > 0 ? '+' : ''}${pt.delta} → ${pt.total}</span>`)
                    .join('')}</div>
                </div>`,
              )
              .join('')}</div>`
      }
    </section>`;
}

function renderStandingsCard(p, memberIds) {
  const rows = p.standings || [];
  const board = p.leaderboard || [];
  return `
    <section class="card">
      <div class="card-head"><h2>Tonight’s standings</h2><span class="muted small">game-night gems (◆) · highest wins</span></div>
      <div class="leader-list">
        ${
          rows.length
            ? rows
                .map(
                  (r) => `<div class="leader-row in-session ${r.rank === 1 ? 'lead' : ''}">
                    <span class="lr-rank">${r.rank}</span>
                    <span class="lr-name"><span class="wh-pl-id">${avatarHTML(r.avatar || defaultAvatarFor(r.id || r.name), { size: 26, animated: true, decorative: true })}<span>${esc(r.name)} <span class="muted small">· ${r.gamesPlayed} game${r.gamesPlayed === 1 ? '' : 's'}</span></span></span></span>
                    <span class="lr-pts">◆ ${r.points}</span>
                  </div>`,
                )
                .join('')
            : '<p class="empty-note">No players in this session yet.</p>'
        }
      </div>
      <div class="alltime-block">
        <div class="eyebrow">ALL-TIME TOP 5</div>
        ${
          board.length
            ? board
                .slice(0, 5)
                .map(
                  (u, i) => `<div class="alltime-row">
                    <span class="lr-rank">${i + 1}</span>
                    <span class="lr-name"><span class="wh-pl-id">${avatarHTML(u.avatar || defaultAvatarFor(u.id || u.name), { size: 22, animated: true, decorative: true })}<span>${esc(u.name)}</span></span></span>
                    <span class="lr-pts">◆ ${u.points}</span>
                  </div>`,
                )
                .join('')
            : '<p class="empty-note">No players yet.</p>'
        }
      </div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Dashboard bindings
// ---------------------------------------------------------------------------

function bindDashboard(p, joinUrl, tvUrl) {
  const s = p.session;

  destroyHostBriefingDeck();
  const hostDeckSlot = app.querySelector('#host-briefing-deck');
  if (hostDeckSlot) {
    const gid = hostDeckSlot.dataset.hostDeckGame;
    if (gid && flashcardsForGame(gid)) {
      if (gid !== hostBriefingGameId) {
        hostBriefingGameId = gid;
        hostBriefingIndex = 0;
      }
      hostBriefingDeck = mountFlashcardDeck(hostDeckSlot, gid, {
        variant: 'host',
        initialIndex: hostBriefingIndex,
        onSlideChange: (idx) => {
          hostBriefingIndex = idx;
        },
      });
    }
  } else {
    hostBriefingGameId = '';
    hostBriefingIndex = 0;
  }

  const openHostLog = app.querySelector('[data-open-host-log]');
  if (openHostLog) {
    openHostLog.addEventListener('click', () => {
      hostLogOpen = true;
      render();
    });
  }
  app.querySelector('[data-close-host-log]')?.addEventListener('click', () => {
    hostLogOpen = false;
    render();
  });
  const hostLogModal = app.querySelector('.host-log-modal');
  if (hostLogModal) {
    hostLogModal.addEventListener('click', (e) => {
      if (e.target === hostLogModal) {
        hostLogOpen = false;
        render();
      }
    });
  }

  app.querySelectorAll('[data-copy]').forEach((btn) => {
    btn.addEventListener('click', () => copy(btn.dataset.copy));
  });

  app.querySelectorAll('[data-approve-tv]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await hostAct({ type: 'approveTvPair', requestId: btn.dataset.approveTv }, { okMessage: 'TV paired and connected!' });
    });
  });

  app.querySelectorAll('[data-deny-tv]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      await hostAct({ type: 'denyTvPair', requestId: btn.dataset.denyTv }, { okMessage: 'TV pairing request declined.' });
    });
  });

  const resetTvBtn = document.getElementById('reset-tv-btn');
  if (resetTvBtn) {
    resetTvBtn.addEventListener('click', async () => {
      await hostAct({ type: 'resetTvToken' }, { okMessage: 'TV pairing lock reset — old TV links disconnected.' });
    });
  }

  const endSessionBtn = document.getElementById('end-session-btn');
  if (endSessionBtn) {
    endSessionBtn.addEventListener('click', async () => {
      const res = await hostAct(
        { type: 'endSession' },
        { confirmText: `End "${s.name}" and reveal the final standings? The highest game-night score wins.` },
      );
      if (res.ok) toast('Final standings revealed!', 'ok');
    });
  }

  app.querySelectorAll('[data-remove-member]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const m = s.members.find((x) => x.id === btn.dataset.removeMember);
      if (!m) return;
      await hostAct({ type: 'excludePlayer', userId: m.id }, { okMessage: `${m.name} was removed.` });
    });
  });

  const restartBtn = document.getElementById('restart-game-btn');
  if (restartBtn) {
    restartBtn.addEventListener('click', () => hostAct({ type: 'restartGame' }, { okMessage: 'Game restarted — everyone draws again.' }));
  }

  const savePts = document.getElementById('save-points-btn');
  if (savePts) {
    savePts.addEventListener('click', async () => {
      const input = document.getElementById('starting-points-input');
      const value = Number(input.value);
      if (!Number.isFinite(value) || value < 0 || value > 10) {
        toast('Starting gems must be between 0 and 10.', 'error');
        return;
      }
      await hostAct({ type: 'setStartingPoints', startingPoints: Math.trunc(value) }, { okMessage: 'Starting gems saved.' });
    });
  }

  const gameSel = document.getElementById('game-select');
  if (gameSel) {
    gameSel.addEventListener('change', async () => {
      formatChoice = 'auto';
      await hostAct({ type: 'setGameSetup', gameId: gameSel.value });
    });
  }
  const formatSel = document.getElementById('format-select');
  if (formatSel) {
    formatSel.addEventListener('change', () => {
      formatChoice = formatSel.value;
      render();
    });
  }
  app.querySelectorAll('[data-opt]').forEach((sel) => {
    sel.addEventListener('change', async () => {
      const gameId = gameSel ? gameSel.value : s.defaultGameId;
      await hostAct({ type: 'setGameSetup', gameId, options: { [sel.dataset.opt]: Number(sel.value) } });
    });
  });

  const startBtn = document.getElementById('start-game-btn');
  if (startBtn) {
    startBtn.addEventListener('click', async () => {
      const gameId = gameSel ? gameSel.value : s.defaultGameId;
      const tournamentMode = startBtn.dataset.tournamentMode === '1';
      const res = await hostAct({ type: 'startGame', gameId, tournamentMode });
      if (res.ok) {
        toast(
          tournamentMode
            ? 'Tournament started — Heat 1 is live while other players wait their turn!'
            : s.sandbox
              ? 'Game started — players are drawing their cards.'
              : 'Game started — the pre-game briefing is on the TV and phones.',
          'ok',
        );
      }
    });
  }

  const launchNextHeat = async () => {
    const res = await hostAct({ type: 'startNextHeat' });
    if (res.ok) toast('Next tournament heat started!', 'ok');
  };
  document.getElementById('start-next-heat-btn')?.addEventListener('click', launchNextHeat);
  app.querySelectorAll('[data-start-next-heat]').forEach((b) => b.addEventListener('click', launchNextHeat));
  document.getElementById('end-tournament-btn')?.addEventListener('click', async () => {
    const res = await hostAct({ type: 'endTournament' });
    if (res.ok) toast('Returned to the session lobby.', 'ok');
  });

  const startDealingBtn = document.getElementById('start-dealing-btn');
  if (startDealingBtn) {
    startDealingBtn.addEventListener('click', async () => {
      const res = await hostAct({ type: 'startDealing' }, { okMessage: 'Game started — everyone can draw.' });
      if (res.ok) toast('Game started — the draw is open on every phone.', 'ok');
    });
  }

  const revealAll = document.getElementById('reveal-all-btn');
  if (revealAll) revealAll.addEventListener('click', () => hostAct({ type: 'revealAll' }));

  const beginBtn = document.getElementById('begin-btn');
  if (beginBtn) {
    beginBtn.addEventListener('click', async () => {
      const res = await hostAct({ type: 'beginRound1' });
      if (res.ok) toast('Round 1 has begun!', 'ok');
    });
  }

  const pauseBtn = document.getElementById('pause-btn');
  if (pauseBtn) pauseBtn.addEventListener('click', () => hostAct({ type: 'pause' }));

  const resumeBtn = document.getElementById('resume-btn');
  if (resumeBtn) resumeBtn.addEventListener('click', () => hostAct({ type: 'resume' }));

  const endRoundBtn = document.getElementById('end-round-btn');
  if (endRoundBtn) {
    endRoundBtn.addEventListener('click', () => {
      hostAct({ type: 'endRound' });
    });
  }

  const primaryActBtn = document.getElementById('host-primary-act-btn');
  if (primaryActBtn) {
    primaryActBtn.addEventListener('click', async () => {
      const actType = primaryActBtn.dataset.hostAct;
      if (actType) await hostAct({ type: actType });
    });
  }

  const startRoundBtn = document.getElementById('start-round-btn');
  if (startRoundBtn) {
    startRoundBtn.addEventListener('click', async () => {
      const res = await hostAct({ type: 'startRound' });
      if (res.ok) toast('Next round started!', 'ok');
    });
  }

  const returnToLobby = async () => {
    const res = await hostAct({ type: 'returnToLobby' });
    if (res.ok) toast('Everyone is back in the lobby.', 'ok');
  };
  const finishBtn = document.getElementById('finish-game-btn');
  if (finishBtn) finishBtn.addEventListener('click', returnToLobby);
  const returnLobbyBtn = document.getElementById('return-lobby-btn');
  if (returnLobbyBtn) returnLobbyBtn.addEventListener('click', returnToLobby);
}

document.addEventListener('click', (e) => {
  if (!e.target.closest?.('[data-fg-reconnect]')) return;
  e.preventDefault();
  manualReconnectNow();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && hostLogOpen) {
    hostLogOpen = false;
    render();
  }
});
