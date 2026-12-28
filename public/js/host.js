// Host dashboard: create a session with a creation key, share the join code/QR/TV
// link, watch members join, configure & start games, run the live clock, and see
// points settle into players' global accounts after each game.
import { detectBase, makeSocket, forceReconnect, apiGet, apiPost, emitAck } from '/js/shared/conn.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';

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

const params = new URLSearchParams(location.search);
let form = {
  creationKey: (params.get('key') || '').trim(),
  hostName: '',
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

function applyHostState(p) {
  state = p;
  lastStateSig = stateSig(p);
  clockSkew = p.serverNow - Date.now();
  screen = 'dashboard';
  if (!state?.session?.hostLog) hostLogOpen = false;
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
    render();
  });
  socket.on('host:closed', (d) => {
    state = null;
    lastRev = -1;
    lastEpoch = '';
    createError = d?.reason || 'Your session was closed.';
    screen = 'create';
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
      if (screen === 'dashboard') toast('Connection lost — reconnecting… Tap Reconnect if it doesn’t return.', 'error');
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
    const res = await apiGet(base, '/host/state');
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

function render() {
  if (screen === 'loading') {
    app.innerHTML = `<div class="auth-wrap"><div class="auth-head"><div class="eyebrow">HOST DASHBOARD</div><h1>Loading…</h1></div></div>`;
    return;
  }
  if (screen === 'create') renderCreate();
  else renderDashboard();
  updateConnUI();
}

// ---------------------------------------------------------------------------
// Create session screen
// ---------------------------------------------------------------------------

function buyPassUrl() {
  return /^play\.whisoo\.com$/i.test(location.hostname) ? 'https://whisoo.com/#pricing' : '/#pricing';
}

function renderCreate() {
  document.title = 'Host — Whisoo';
  const passHref = buyPassUrl();
  app.innerHTML = `
    <div class="auth-wrap">
      <header class="auth-head">
        <div class="eyebrow"><img src="/icons/whisoo.svg" alt="" width="24" height="24" style="vertical-align:-6px;border-radius:5px;margin-right:8px">WHISOO · HOST DECK</div>
        <h1>Host a game night</h1>
        <p>One session runs your whole night: players join on their phones, everyone shares one scoreboard, and you pick from 6 games on the fly.</p>
      </header>
      <div class="card auth-card host-pass-cta">
        <div class="hpc-copy">
          <span class="pill">No subscriptions</span>
          <div>
            <b>Need a session creation key?</b>
            <span>Grab a prepaid Game Night Pass (from $5.99) — friends always join free.</span>
          </div>
        </div>
        <div class="hpc-actions">
          <a class="btn primary small" id="buy-pass-cta" href="${esc(passHref)}">Buy a Pass</a>
          <a class="btn ghost small" href="/play">Join as Player</a>
        </div>
      </div>
      <form id="create-form" class="card auth-card" autocomplete="off">
        <label class="field">Session creation key (UUID)
          <input id="f-key" class="mono" placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx" value="${esc(form.creationKey)}" required>
        </label>
        <p class="hint" style="margin-top:-6px;margin-bottom:12px">Paste the single-use host key from your Whisoo Pass email (or open the 1-click host link from your receipt). Each key works once. Open this page as <code>/host?key=YOUR-UUID</code> to prefill it.</p>
        <div class="setup-row">
          <label class="field">Your name (host)
            <input id="f-host" maxlength="24" placeholder="e.g. Alex" value="${esc(form.hostName)}" required>
          </label>
          <label class="field">Session name
            <input id="f-session" maxlength="40" placeholder="e.g. Friday game night" value="${esc(form.sessionName)}">
          </label>
        </div>
        <div class="setup-row">
          <label class="field">Starting points for every player
            <input id="f-points" type="number" min="0" step="1" placeholder="Leave blank for default" value="${esc(form.startingPoints)}">
          </label>
          <label class="field">Recovery PIN (optional, 4–8 digits)
            <input id="f-pin" inputmode="numeric" pattern="[0-9]{4,8}" maxlength="8" placeholder="e.g. 2468" value="${esc(form.hostPin)}">
          </label>
        </div>
        <p class="hint" style="margin-top:-6px;margin-bottom:12px">Optional: set a short recovery PIN so you can resume hosting from another phone or laptop if your browser closes.</p>
        ${
          claimedKeys.length > 1
            ? `<div class="claimed-bundle"><span class="eyebrow">Your bundle keys (${claimedKeys.length})</span><p class="hint" style="margin:4px 0 6px">Key #1 is prefilled above. Save your remaining keys for future game nights:</p>${claimedKeys
                .map((k, i) => `<div class="cb-row"><span>#${i + 1}</span><code>${esc(k.id)}</code></div>`)
                .join('')}</div>`
            : ''
        }
        <p id="create-error" class="form-error" ${createError ? '' : 'hidden'}>${esc(createError)}</p>
        <button class="btn primary big block" id="create-btn" type="submit" ${createBusy ? 'disabled' : ''}>${createBusy ? 'Creating…' : 'Create session'}</button>
        <p class="hint">Once created, you'll get a session code, a QR code for players, and a private locked link for the TV screen.</p>
      </form>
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
            : '<p class="hint" style="margin:6px 0 0">Switched devices mid-game? Resume your host dashboard using your session code and recovery PIN.</p>'
        }
      </div>
      <p class="hint" style="text-align:center;margin-top:14px">Questions or need help with a pass? Email <a href="mailto:hello@whisoo.com">hello@whisoo.com</a>.</p>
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
    const res = await apiPost(base, '/host/create', {
      creationKey: form.creationKey,
      hostName: form.hostName,
      sessionName: form.sessionName,
      startingPoints: form.startingPoints === '' ? undefined : Number(form.startingPoints),
      hostPin: form.hostPin || undefined,
    });
    createBusy = false;
    if (!res.ok) {
      showErr(res.error || 'Could not create the session.');
      btn.disabled = false;
      btn.textContent = 'Create session';
      return;
    }
    form.creationKey = '';
    form.hostPin = '';
    reconnectSocket(); // host:state will arrive on the new socket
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
          <button class="btn ghost small conn-btn" data-fg-reconnect type="button" title="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span> <span class="conn-label">Reconnect</span></button>
          <button class="btn ghost small" id="end-session-btn" ${g && !g.ended ? 'disabled title="Finish the active game first"' : ''}>End session</button>
        </div>
      </header>
      <div class="layout">
        <div class="col">
          ${renderJoinCard(s, joinUrl, tvUrl)}
          ${g ? renderGamePanel(p, g) : renderSetupCard(p, s, games, selectedGameId, selectedMeta)}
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
            <div class="eyebrow">GAME NIGHT OVER · SESSION ${esc(s.code)}</div>
            <h1>${esc(s.name)}</h1>
          </div>
        </div>
        <div class="d-top-actions">
          <span class="pill gold">Final standings</span>
          <button class="btn ghost small conn-btn" data-fg-reconnect type="button" title="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span> <span class="conn-label">Reconnect</span></button>
          <button class="btn ghost small" id="reopen-session-btn">↩ Return to lobby</button>
          <button class="btn danger small" id="close-session-btn">Close session</button>
        </div>
      </header>
      <section class="card final-hero">
        <div class="eyebrow">${winners.length === 1 ? 'WINNER' : 'WINNERS'}</div>
        <h2 class="final-winner">${esc(winnerNames)}</h2>
        <p class="muted">${esc(String(topPts))} point${Math.abs(Number(topPts)) === 1 ? '' : 's'} · ${ranking.length} player${ranking.length === 1 ? '' : 's'} · ${hist} game${hist === 1 ? '' : 's'} played</p>
        ${quoteHTML}
      </section>
      <section class="card">
        <div class="card-head"><h2>Final ranking</h2><span class="muted small">live on the TV and every phone</span></div>
        <div class="final-rows">
          ${
            ranking.length
              ? ranking
                  .map(
                    (r) => `<div class="final-row ${r.rank === 1 ? 'champ' : ''}">
                      <span class="fr-rank">${r.rank}</span>
                      <span class="fr-name">${esc(r.name)}</span>
                      <span class="fr-games muted small">${r.gamesPlayed || 0} game${(r.gamesPlayed || 0) === 1 ? '' : 's'}</span>
                      <b class="fr-pts">${r.points}</b>
                    </div>`,
                  )
                  .join('')
              : '<p class="empty-note">No players joined this session.</p>'
          }
        </div>
      </section>
      <p class="hint">“Return to lobby” undoes the ending and keeps everyone’s scores; “Close session” disconnects everyone and frees the session key.</p>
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
        <span class="pill ${tvCount > 0 ? 'live' : ''}" title="Only TVs opened with your private TV link or approved by you can attach">🔒 ${tvCount > 0 ? `${tvCount} TV paired` : 'TV locked'}</span>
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
      <p class="hint">The TV screen is locked: open the private <b>TV screen</b> link above to connect instantly, or enter code <b>${esc(s.code)}</b> on <code>/tv</code> and tap <b>Approve TV</b> here.</p>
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
        <span class="pill ${ready ? 'live' : ''}">${n} joined${meta ? ` · needs ${limitLabel}` : ''}</span>
      </div>
      <div class="members-list">
        ${
          n === 0
            ? '<p class="empty-note">No one has joined yet. Players appear here as soon as they scan the QR / enter the code.</p>'
            : members
                .map(
                  (m) => `
          <div class="member-row">
            <div style="flex:1;min-width:0">
              <div class="m-name">${esc(m.name)}${m.hasWinningPhrase === false ? ' <span class="pill red" style="margin-left:6px;font-size:10px">Needs phrase</span>' : ''}</div>
              <div class="m-sub">${m.gamesPlayed} game${m.gamesPlayed === 1 ? '' : 's'} · ${m.wins || 0} win${(m.wins || 0) === 1 ? '' : 's'} · ${m.globalPoints ?? 0} all-time</div>
            </div>
            <span class="m-pts">${m.points}</span>
            <button class="btn small ghost" data-remove-member="${esc(m.id)}" title="${inPlay ? 'Remove this player from the game and the session' : 'Remove from session'}">Remove</button>
          </div>`,
                )
                .join('')
        }
      </div>
      <div class="inline-form" style="margin-top:12px">
        <label class="field">Starting points for players who join
          <input id="starting-points-input" type="number" min="0" step="1" value="${s.startingPoints}" ${gameActive ? 'disabled' : ''}>
        </label>
        <button class="btn small ${gameActive ? '' : 'primary'}" id="save-points-btn" ${gameActive ? 'disabled' : ''}>Save</button>
      </div>
      <p class="hint">Everyone starts their game night with this many points when they join. Changing it applies to players who join from now on; current players keep tonight’s scores. <b>Remove</b> takes a player out of the session immediately${inPlay ? ' — and out of the running game' : ''}.</p>
    </section>`;
}

function renderSetupCard(p, s, games, selectedGameId, meta) {
  const n = s.members.length;
  const limitLabel = meta ? (meta.maxPlayers != null ? `${meta.minPlayers}–${meta.maxPlayers}` : `${meta.minPlayers}+`) : '';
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
  const missingPhrase = s.members.filter((m) => m.hasWinningPhrase === false);
  let reason;
  let canStart = true;
  if (s.expired) {
    reason = 'This game night pass has expired. End the session to reveal final standings, or open a new pass.';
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
  } else {
    reason = `${n} players ready — ${meta.title} supports ${limitLabel}.`;
  }
  return `
    <section class="card">
      <div class="card-head"><h2>Game setup</h2><span class="pill gold">${games.length} game${games.length === 1 ? '' : 's'} available</span></div>
      <div class="setup-row">
        <label class="field">Game
          <select id="game-select">
            ${games.map((gm) => `<option value="${esc(gm.id)}" ${gm.id === selectedGameId ? 'selected' : ''}>${esc(gm.title)} · ${esc(gm.playersLabel || (gm.maxPlayers != null ? gm.minPlayers + '–' + gm.maxPlayers : gm.minPlayers + '+') + ' players')}</option>`).join('')}
          </select>
        </label>
        ${opts}
      </div>
      ${meta ? `<p class="hint" style="margin-top:0;margin-bottom:8px">${esc(meta.description || '')}</p>` : ''}
      <div class="start-box">
        <p class="start-reason ${canStart ? 'ok' : ''}">${esc(reason)}</p>
        <button class="btn primary big block" id="start-game-btn" ${canStart ? '' : 'disabled'}>Start ${meta ? esc(meta.title) : 'game'} with ${n} player${n === 1 ? '' : 's'}</button>
        <p class="hint">All current session members play. Timers and options apply to this game and can be changed any time before you press Start. New players who join mid-game wait for the next game.</p>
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
          <div><div class="eyebrow">PRE-GAME BRIEFING</div><h2>${esc(g.title)}</h2></div>
          <span class="pill gold">Briefing on TV</span>
        </div>
        <p class="hint" style="margin-bottom:10px">Pre-game briefing on TV — players read the rules on their phones and the TV guide. Start the game when ready.</p>
        <div class="live-controls" style="margin-top:12px">
          <button class="btn primary big" id="start-dealing-btn">▶ Start game — open the draw</button>
          <button class="btn ghost" id="finish-game-btn">↩ Return to lobby</button>
        </div>
        <p class="hint">The card draw and Round 1 stay locked until you start the game. Players can read the full rules on their phone during the briefing and at any point in the game.</p>
      </section>`;
  }

  if (g.phase === 'dealing') {
    return `
      <section class="card">
        <div class="live-head">
          <div><div class="eyebrow">THE DRAW · DEALING CARDS</div><h2>${esc(g.title)}</h2></div>
          <span class="pill gold">${g.drawnCount} / ${g.totalPlayers} drawn</span>
        </div>
        <p class="hint" style="margin-bottom:10px">${esc(g.host?.hint || 'Everyone taps the face-down card on their phone. Their number and secret character appear only on their own screen. Once everyone has drawn, begin Round 1.')}</p>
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
          <p class="hint" style="margin-top:0">Round ${Math.max(1, nextRound - 1)} is over — the TV and phones are paused until you start Round ${nextRound}.</p>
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
          <p class="hint" style="margin-top:0">Ending the round resolves cure, virus spread &amp; deaths, then pauses for your go-ahead.</p>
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
        <button class="btn primary big block" id="finish-game-btn">↩ Return to lobby</button>
        <p class="hint">The TV and phones show the final reveal until you return to the lobby. Game-night totals are already updated.</p>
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
        <div><div class="eyebrow">${roundEyebrow}</div><h2>${esc(g.title)}</h2></div>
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
            awaiting
              ? `<button class="btn primary big" id="start-round-btn">▶ Start Round ${nextRound}</button>`
              : `<button class="btn ${paused ? 'primary' : 'ghost'}" id="${paused ? 'resume-btn' : 'pause-btn'}">${paused ? '▶ Resume clock' : '⏸ Pause clock'}</button>
          <button class="btn ghost" id="end-round-btn">⏭ Force this step to resolve</button>`
          }
          <button class="btn ghost" id="restart-game-btn">↻ Restart game</button>
          <button class="btn ghost" id="return-lobby-btn">↩ Return to lobby</button>
        </div>
        <p class="hint" style="margin-top:0">${awaiting ? (isRulesRace ? `Round ${roundNo} is complete — every racer has taken their turn. The TV and phones wait for you; start Round ${nextRound} when everyone is ready.` : `Round ${g.round} results are in. The TV and phones wait for you — start Round ${nextRound} when everyone is ready.`) : esc(g.host.hint || 'When the clock hits zero (or you force it) the step resolves: missing plays auto-play the two lowest available cards, missing keeps keep the lower card.')}</p>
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
        <button class="btn primary big block" id="finish-game-btn">↩ Return to lobby</button>
        <p class="hint">The TV and phones show the final reveal until you return to the lobby. Game-night totals are already updated.</p>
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
      <div class="card-head"><h2>Tonight’s standings</h2><span class="muted small">game-night points · highest wins</span></div>
      <div class="leader-list">
        ${
          rows.length
            ? rows
                .map(
                  (r) => `<div class="leader-row in-session ${r.rank === 1 ? 'lead' : ''}">
                    <span class="lr-rank">${r.rank}</span>
                    <span class="lr-name">${esc(r.name)} <span class="muted small">· ${r.gamesPlayed} game${r.gamesPlayed === 1 ? '' : 's'}</span></span>
                    <span class="lr-pts">${r.points}</span>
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
                    <span class="lr-name">${esc(u.name)}</span>
                    <span class="lr-pts">${u.points}</span>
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
      if (!Number.isFinite(value) || value < 0) {
        toast('Starting points must be a non-negative number.', 'error');
        return;
      }
      await hostAct({ type: 'setStartingPoints', startingPoints: Math.trunc(value) }, { okMessage: 'Starting points saved.' });
    });
  }

  const gameSel = document.getElementById('game-select');
  if (gameSel) {
    gameSel.addEventListener('change', async () => {
      await hostAct({ type: 'setGameSetup', gameId: gameSel.value });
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
      const res = await hostAct({ type: 'startGame', gameId });
      if (res.ok) toast(s.sandbox ? 'Game started — players are drawing their cards.' : 'Game started — the pre-game briefing is on the TV and phones.', 'ok');
    });
  }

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
