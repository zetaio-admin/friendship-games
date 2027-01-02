// Platform admin console: session creation keys (UUIDs), platform settings,
// sessions across games, global users & points, and the game registry.
import { detectBase, apiGet, apiPost } from '/js/shared/conn.js';
import { esc } from '/js/shared/util.js';
import { initTooltips, tipBtn } from '/js/shared/tooltip.js';
import { initTheme, refreshThemeUi, themeIconFor } from '/js/shared/theme.js';

initTooltips();
initTheme();

const app = document.getElementById('dash-app');
const toastRoot = document.getElementById('toast-root');
toastRoot.setAttribute('aria-live', 'polite');

let base = '';
let view = 'loading'; // loading | login | overview
let data = null;
let loginError = '';
let loginKey = '';
let busy = false;
let refreshTimer = null;
// Remember the test-bench & keys forms so the 6s overview refresh never wipes a selection.
let benchForm = { gameId: '', bots: null, botSpeed: 'normal' };
let keyForm = { label: '', preset: 'unlimited', count: '1' };
let campaignForm = {
  templateId: 'new-game',
  segment: 'test',
  testEmail: 'hello@whisoo.com',
  vars: null,
  previewHtml: '',
  previewSubject: '',
  sending: false,
  syncing: false,
};
let analyticsState = { range: '7d', loading: false, data: null, error: '' };
let leadFilter = { type: 'all', segment: 'all', status: 'all' };
// Open admin action-log viewer: null | { sessionId, loading, error, data, gameCode }.
let logState = null;
// Admin sections (tabs). Default is numbers + sessions; the hash deep-links a tab.
const ADMIN_TABS = [
  { id: 'analytics', label: 'Analytics' },
  { id: 'sessions', label: 'Sessions' },
  { id: 'leads', label: 'Leads & Funnel' },
  { id: 'campaigns', label: 'Emails & Campaigns' },
  { id: 'brand', label: 'Brand Kit' },
  { id: 'test-bench', label: 'Test bench' },
  { id: 'keys', label: 'Keys' },
  { id: 'users', label: 'Users & points' },
  { id: 'settings', label: 'Settings' },
  { id: 'games', label: 'Games' },
];
const hashTab = () => location.hash.replace(/^#/, '');
let adminTab = ADMIN_TABS.some((t) => t.id === hashTab()) ? hashTab() : 'sessions';
// Session drill-down drawer: null | sessionId.
let detailSessionId = null;

boot();
window.addEventListener('hashchange', () => {
  const id = hashTab();
  if (view !== 'overview' || !ADMIN_TABS.some((t) => t.id === id) || id === adminTab) return;
  adminTab = id;
  renderKeepScroll();
});

async function boot() {
  base = await detectBase();
  const s = await apiGet(base, '/admin/session');
  if (s.ok && s.json.authenticated) {
    await load();
  } else {
    view = 'login';
    render();
  }
}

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
  }, 3000);
}

async function copy(text) {
  try {
    await navigator.clipboard.writeText(text);
    toast('Copied to clipboard', 'ok');
  } catch {
    toast('Could not copy.', 'error');
  }
}

function fmtWhen(ts) {
  try {
    return new Date(ts).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function fmtClock(ts) {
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
    <span class="al-meta"><span class="al-round">R${esc(e.round ?? 0)}</span><span class="al-time">${esc(fmtClock(e.ts))}</span></span>
    <span class="al-body"><span class="al-who">${who}</span> <span class="al-text">${esc(e.text || '')}</span></span>
  </div>`;
}

function botOptions(min, max, pick) {
  const lo = Math.max(1, Number(min) || 1);
  const hi = Math.max(lo, max != null ? (Number(max) || lo) : 12);
  const chosen = Math.min(hi, Math.max(lo, Number(pick) || lo));
  let out = '';
  for (let n = lo; n <= hi; n++) out += `<option value="${n}" ${n === chosen ? 'selected' : ''}>${n} bots</option>`;
  return out;
}

function lastGameLabel(last) {
  if (!last) return '';
  const label =
    last.winnerLabel ||
    (last.winner === 'citizens' ? 'Citizens win' : last.winner === 'terrorists' ? 'Terrorists win' : 'complete');
  return `last game: ${last.title} (${label})`;
}

function stopRefresh() {
  if (refreshTimer) {
    clearInterval(refreshTimer);
    refreshTimer = null;
  }
}

function isEditingAdminForm() {
  const active = document.activeElement;
  if (!active || !app.contains(active)) return false;
  if (active.matches && active.matches('input, select, textarea')) return true;
  return !!(active.closest && active.closest('.test-bench, .campaigns-card, #keys-form, #settings-form'));
}

function startRefresh() {
  stopRefresh();
  refreshTimer = setInterval(async () => {
    if (view !== 'overview' || busy) return;
    // Don't re-render underneath an admin who is typing or picking from a dropdown.
    if (isEditingAdminForm()) return;
    const res = await apiGet(base, '/admin/overview');
    if (res.ok) {
      data = res.json;
      if (logState?.sessionId) await fetchLog(logState.sessionId, { quiet: true });
      // Re-check after async fetch in case the admin focused an input/select while the request was in flight.
      if (view === 'overview' && !isEditingAdminForm()) renderKeepScroll();
    } else if (res.status === 401) {
      view = 'login';
      data = null;
      logState = null;
      stopRefresh();
      render();
    }
  }, 6000);
}

async function load() {
  const res = await apiGet(base, '/admin/overview');
  if (res.ok) {
    data = res.json;
    view = 'overview';
    startRefresh();
    render();
  } else {
    view = 'login';
    data = null;
    if (res.status !== 401) loginError = res.error || '';
    stopRefresh();
    render();
  }
}

async function act(action, { okMessage = '' } = {}) {
  // No native browser confirm/alert dialogs: admin actions apply immediately.
  if (busy) return { ok: false };
  busy = true;
  const res = await apiPost(base, '/admin/action', action);
  busy = false;
  if (!res.ok) {
    toast(res.error || 'Action failed.', 'error');
    return res;
  }
  if (okMessage) toast(okMessage, 'ok');
  await refreshNow();
  return res;
}

async function refreshNow() {
  const res = await apiGet(base, '/admin/overview');
  if (res.ok) {
    data = res.json;
    view = 'overview';
    if (logState?.sessionId) await fetchLog(logState.sessionId, { quiet: true });
    renderKeepScroll();
  } else if (res.status === 401) {
    view = 'login';
    data = null;
    logState = null;
    stopRefresh();
    render();
  }
}

// Keep scroll position + keyboard focus across the 6s overview refresh and
// tab / drawer switches (render() replaces the whole tree).
function renderKeepScroll() {
  const prevLog = app.querySelector('.log-panel .action-log');
  const top = prevLog ? prevLog.scrollTop : 0;
  const active = document.activeElement;
  let sel = null;
  let scopeSel = null;
  if (active && app.contains(active)) {
    if (active.matches('[data-close-log]')) sel = '[data-close-log]';
    else if (active.matches('[data-log-game]')) sel = `[data-log-game="${CSS.escape(active.dataset.logGame)}"]`;
    else if (active.matches('#log-entries')) sel = '#log-entries';
    else if (active.matches('[data-toggle-hostlog]')) sel = `[data-toggle-hostlog="${CSS.escape(active.dataset.toggleHostlog)}"]`;
    else if (active.matches('[data-open-log]')) sel = `[data-open-log="${CSS.escape(active.dataset.openLog)}"]`;
    else if (active.matches('[data-admin-tab]')) sel = `[data-admin-tab="${CSS.escape(active.dataset.adminTab)}"]`;
    else if (active.matches('[data-open-session]')) sel = `[data-open-session="${CSS.escape(active.dataset.openSession)}"]`;
    else if (active.matches('[data-close-detail]')) sel = '[data-close-detail]';
    if (sel) {
      if (active.closest('.log-modal')) scopeSel = '.log-modal';
      else if (active.closest('.session-detail')) scopeSel = '.session-detail';
      else if (active.closest('.admin-tabs')) scopeSel = '.admin-tabs';
      else if (active.closest('.admin-panel')) scopeSel = `.admin-panel[data-admin-panel="${active.closest('.admin-panel').dataset.adminPanel}"]`;
    }
  }
  render();
  const nextLog = app.querySelector('.log-panel .action-log');
  if (nextLog && top) nextLog.scrollTop = top;
  if (sel) {
    const scope = scopeSel ? app.querySelector(scopeSel) : app;
    scope?.querySelector(sel)?.focus({ preventScroll: true });
  } else if (logState) {
    const modal = app.querySelector('.log-modal');
    if (modal && !modal.contains(document.activeElement)) modal.querySelector('[data-close-log]')?.focus({ preventScroll: true });
  } else if (detailSessionId) {
    const drawer = app.querySelector('.session-detail');
    if (drawer && !drawer.contains(document.activeElement)) drawer.querySelector('[data-close-detail]')?.focus({ preventScroll: true });
  }
}

async function fetchLog(sessionId, { quiet = false } = {}) {
  const res = await apiPost(base, '/admin/action', { type: 'getLog', sessionId });
  if (!res.ok) {
    if (logState && logState.sessionId === sessionId) {
      logState = { ...logState, loading: false, error: res.error || 'Could not load the action log.' };
    }
    if (!quiet) toast(res.error || 'Could not load the action log.', 'error');
    return;
  }
  if (!logState || logState.sessionId !== sessionId) return; // closed while loading
  logState = { ...logState, loading: false, error: '', data: res.json };
}

async function openLog(sessionId) {
  logState = { sessionId, loading: true, error: '', data: null, gameCode: null };
  render();
  app.querySelector('[data-close-log]')?.focus({ preventScroll: true });
  await fetchLog(sessionId);
  renderKeepScroll();
}

function closeLog() {
  const sid = logState?.sessionId;
  logState = null;
  render();
  if (!sid) return;
  const scope = app.querySelector('.session-detail') || app;
  scope.querySelector(`[data-open-log="${CSS.escape(sid)}"]`)?.focus({ preventScroll: true });
}

function openSessionDetail(id) {
  detailSessionId = id;
  render();
  app.querySelector('[data-close-detail]')?.focus({ preventScroll: true });
}

function closeSessionDetail() {
  const id = detailSessionId;
  detailSessionId = null;
  render();
  if (id) app.querySelector(`[data-open-session="${CSS.escape(id)}"]`)?.focus({ preventScroll: true });
}

function setAdminTab(id) {
  if (!ADMIN_TABS.some((t) => t.id === id) || adminTab === id) return;
  adminTab = id;
  if (location.hash.slice(1) !== id) history.replaceState(null, '', '#' + id);
  renderKeepScroll();
}

// Escape closes the top dialog (log viewer first, then session details);
// Tab stays inside whichever dialog is open.
document.addEventListener('keydown', (e) => {
  const dialog = logState ? app.querySelector('.log-modal') : detailSessionId ? app.querySelector('.session-detail') : null;
  if (!dialog) return;
  if (e.key === 'Escape') {
    e.preventDefault();
    if (logState) closeLog();
    else closeSessionDetail();
    return;
  }
  if (e.key !== 'Tab') return;
  const items = [...dialog.querySelectorAll('button:not([disabled]), a[href], input:not([disabled]), select:not([disabled]), textarea:not([disabled]), [tabindex]:not([tabindex="-1"])')].filter(
    (el) => el.getClientRects().length > 0,
  );
  if (!items.length) return;
  const first = items[0];
  const last = items[items.length - 1];
  const current = document.activeElement;
  if (!dialog.contains(current)) {
    e.preventDefault();
    (e.shiftKey ? last : first).focus();
  } else if (e.shiftKey && current === first) {
    e.preventDefault();
    last.focus();
  } else if (!e.shiftKey && current === last) {
    e.preventDefault();
    first.focus();
  }
});

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function render() {
  if (view === 'loading') {
    app.innerHTML = `<div class="auth-wrap"><div class="auth-head"><div class="eyebrow">WHISOO</div><h1>Loading…</h1></div></div>`;
    return;
  }
  if (view === 'login') renderLogin();
  else renderOverview();
}

function renderLogin() {
  app.innerHTML = `
    <div class="auth-wrap">
      <header class="auth-head">
        <div class="eyebrow">WHISOO · OPERATIONS</div>
        <h1>Admin console</h1>
      </header>
      <form id="admin-login" class="card auth-card" autocomplete="off">
        <label class="field">Admin key
          <input id="admin-key" type="password" placeholder="ADMIN_KEY" value="${esc(loginKey)}" required>
        </label>
        <p id="login-error" class="form-error" ${loginError ? '' : 'hidden'}>${esc(loginError)}</p>
        <button class="btn primary big block" type="submit">Log in</button>
      </form>
    </div>`;
  const form = document.getElementById('admin-login');
  form.addEventListener('submit', async (e) => {
    e.preventDefault();
    const key = document.getElementById('admin-key').value;
    loginKey = key;
    const errEl = document.getElementById('login-error');
    const btn = form.querySelector('button');
    btn.disabled = true;
    btn.textContent = 'Checking…';
    const res = await apiPost(base, '/admin/login', { key });
    btn.disabled = false;
    btn.textContent = 'Log in';
    if (!res.ok) {
      loginError = res.error || 'Wrong admin key.';
      errEl.textContent = loginError;
      errEl.hidden = false;
      return;
    }
    loginError = '';
    loginKey = '';
    await load();
  });
}

function sessionStatusPill(s) {
  if (s.status !== 'open') return '<span class="pill">Closed</span>';
  if (s.finalized) return '<span class="pill gold">Final standings</span>';
  if (s.activeGame) {
    const ag = s.activeGame;
    return ag.phase === 'ended'
      ? `<span class="pill">Game over · ${esc(ag.title)}${ag.round ? ` R${ag.round}` : ''}</span>`
      : `<span class="pill live">Playing · ${esc(ag.title)}${ag.round ? ` R${ag.round}` : ''}</span>`;
  }
  return '<span class="pill">Waiting for game</span>';
}

function sessionRow(s) {
  const ag = s.activeGame;
  return `<button type="button" class="session-row" data-open-session="${esc(s.id)}" aria-haspopup="dialog" aria-label="Open session ${esc(s.name)}">
    <span class="srow-main">
      <span class="srow-name">${esc(s.name)}</span>
      <span class="srow-tags"><span class="pill blue">${esc(s.code)}</span>${s.sandbox ? '<span class="pill">Test room</span>' : ''}${sessionStatusPill(s)}</span>
    </span>
    <span class="srow-nums">
      <span class="srow-num"><b>${s.memberCount}</b><small>player${s.memberCount === 1 ? '' : 's'}</small></span>
      <span class="srow-num"><b>${s.historyCount}</b><small>game${s.historyCount === 1 ? '' : 's'}</small></span>
      <span class="srow-num srow-game"><b>${ag ? `${esc(ag.title)}${ag.round ? ` · R${ag.round}` : ''}` : '—'}</b><small>current game</small></span>
    </span>
    <span class="srow-chev" aria-hidden="true">›</span>
  </button>`;
}

function renderSessionDetail(s) {
  if (!s) return '';
  const ag = s.activeGame;
  const hostLogOn = !!s.hostLog && s.status === 'open';
  return `
    <div class="session-detail-backdrop" data-close-detail-backdrop="1">
      <aside class="session-detail" role="dialog" aria-modal="true" aria-labelledby="sd-title">
        <header class="sd-head">
          <div class="sd-head-txt">
            <div class="eyebrow">SESSION · ${esc(s.code)}</div>
            <h2 id="sd-title">${esc(s.name)}</h2>
            <div class="sd-tags"><span class="pill blue">${esc(s.code)}</span>${s.sandbox ? '<span class="pill">Test room</span>' : ''}${sessionStatusPill(s)}</div>
          </div>
          <button type="button" class="icon-btn" data-close-detail aria-label="Close session details">✕</button>
        </header>
        <div class="sd-body">
          <div class="sd-stats">
            <div class="sd-stat"><span>Players</span><b>${s.memberCount}</b></div>
            <div class="sd-stat"><span>Games played</span><b>${s.historyCount}</b></div>
            <div class="sd-stat"><span>Starting gems (◆)</span><b>◆ ${s.startingPoints}</b></div>
            <div class="sd-stat"><span>Log entries</span><b>${s.logCount || 0}</b></div>
          </div>
          <dl class="sd-meta">
            <div><dt>Host</dt><dd>${esc(s.hostName)}</dd></div>
            <div><dt>Current game</dt><dd>${ag ? `${esc(ag.title)} · ${esc(ag.phase)}${ag.round ? ` · round ${ag.round}` : ''}${ag.awaitingNextRound ? ` · waiting for round ${ag.nextRound ?? ag.round + 1}` : ''}` : 'No game running'}</dd></div>
            <div><dt>Last game</dt><dd>${s.lastGame ? `${esc(s.lastGame.title)} · ${esc(lastGameLabel(s.lastGame).replace(/^last game: /, ''))}` : '—'}</dd></div>
            <div><dt>Created</dt><dd>${esc(fmtWhen(s.createdAt))}</dd></div>
          </dl>
          <div class="sd-actions">
            <button type="button" class="btn small primary" data-open-log="${esc(s.id)}">Activity log</button>
            ${s.status === 'open' ? `<span class="label-row"><button type="button" class="btn small ${hostLogOn ? 'hostlog-on' : 'ghost'}" data-toggle-hostlog="${esc(s.id)}" aria-pressed="${hostLogOn ? 'true' : 'false'}">${hostLogOn ? '✓ Host sees log' : 'Share log with host'}</button>${tipBtn('Admin always sees the action log. Sharing lets the host open it from their dashboard.', 'About log sharing')}</span>` : ''}
            ${s.status === 'open' ? `<button type="button" class="btn small ghost" data-close-session="${esc(s.id)}">Close session</button>` : ''}
            <button type="button" class="btn small ghost sd-delete" data-delete-session="${esc(s.id)}">Delete</button>
          </div>
        </div>
      </aside>
    </div>`;
}

function renderOverview() {
  const d = data;
  const sessions = d.sessions || [];
  const sessionById = Object.fromEntries(sessions.map((s) => [s.id, s]));
  if (detailSessionId && !sessionById[detailSessionId]) detailSessionId = null;
  const benchGames = (d.games || []).filter((g) => g.bots);
  const firstBench = benchGames[0] || null;
  const benchSelGame = benchGames.find((g) => g.id === benchForm.gameId) || firstBench;
  const testRooms = sessions.filter((s) => s.status === 'open' && s.sandbox);
  const gameTitle = (id) => (d.games || []).find((g) => g.id === id)?.title || id;
  const unusedKeys = d.keys.filter((k) => !k.usedAt && !k.revokedAt).length;
  const leadsList = Array.isArray(d.leads) ? d.leads : [];
  const funnel = d.funnel || { totals: {}, bySource: {} };
  const fTotals = funnel.totals || {};
  const fSources = Object.entries(funnel.bySource || {}).sort(
    (a, b) => (b[1].trial_claimed || b[1].landing_visit || 0) - (a[1].trial_claimed || a[1].landing_visit || 0),
  );
  const pct = (num, den) => (den > 0 ? `${Math.round((num / den) * 100)}%` : '—');
  const leadStatusBadge = (st) => {
    if (st === 'paid') return '<span class="pill live">Paid</span>';
    if (st === 'played') return '<span class="pill gold">Played</span>';
    if (st === 'redeemed') return '<span class="pill blue">Redeemed</span>';
    if (st === 'expired') return '<span class="pill red">Expired</span>';
    return '<span class="pill">Sent</span>';
  };
  const tabCount = (id) =>
    id === 'sessions'
      ? String(sessions.length)
      : id === 'leads'
        ? String(leadsList.length)
        : id === 'campaigns'
          ? String((d.campaigns || []).length || '')
          : id === 'keys'
            ? String(unusedKeys || d.keys.length)
            : '';
  const panel = (id, inner) =>
    `<section class="admin-panel" id="apanel-${id}" data-admin-panel="${id}" role="tabpanel" aria-labelledby="atab-${id}" ${adminTab === id ? '' : 'hidden'}>${inner}</section>`;
  app.innerHTML = `
    <div class="dash-wrap admin-wrap">
      <header class="d-top">
        <div class="d-brand">
          <span class="d-mark"><img src="/icons/whisoo.svg" alt="" width="28" height="28"></span>
          <div><div class="eyebrow">WHISOO · OPERATIONS</div><h1>Admin console</h1></div>
        </div>
        <div class="d-top-actions">
          <span class="pill">${esc(d.stats.openSessions)} open session${d.stats.openSessions === 1 ? '' : 's'}</span>
          <button class="btn ghost small theme-btn-dash" type="button" data-theme-toggle aria-label="Toggle theme" title="Toggle light or dark mode">${themeIconFor()}</button>
          <button class="btn ghost small" id="refresh-btn">↻ Refresh</button>
          <button class="btn ghost small" id="logout-btn">Log out</button>
        </div>
      </header>

      <div class="stat-row">
        <div class="stat-box"><span>Open sessions</span><b>${d.stats.openSessions}</b><em>${sessions.length} total</em></div>
        <div class="stat-box"><span>Global users</span><b>${d.stats.users}</b></div>
        <div class="stat-box"><span>Games played</span><b>${d.stats.totalGamesPlayed}</b></div>
        <div class="stat-box"><span>Points in circulation</span><b>${d.stats.totalPoints}</b></div>
      </div>

      <div class="admin-tabs" role="tablist" aria-label="Admin sections">
        ${ADMIN_TABS.map(
          (t) => `<button type="button" role="tab" class="admin-tab" id="atab-${t.id}" data-admin-tab="${t.id}" aria-selected="${adminTab === t.id ? 'true' : 'false'}" aria-controls="apanel-${t.id}" tabindex="${adminTab === t.id ? '0' : '-1'}">${t.label}${
            tabCount(t.id) ? `<span class="at-count">${esc(tabCount(t.id))}</span>` : ''
          }</button>`,
        ).join('')}
      </div>

      ${panel('analytics', renderAnalyticsTab())}

      ${panel(
        'sessions',
        `<section class="card admin-card sessions-card">
          <div class="card-head"><h2>Sessions</h2><span class="muted small">Tap a session for details and the action log</span></div>
          <div class="session-list">
            ${
              sessions.length
                ? sessions.map((s) => sessionRow(s)).join('')
                : `<p class="empty-note">No sessions yet. Generate a creation key in the <button type="button" class="linklike" data-goto-tab="keys">Keys</button> tab and give it to a host.</p>`
            }
          </div>
        </section>`,
      )}

      ${panel(
        'leads',
        (() => {
          const filteredLeads = leadsList.filter((l) => {
            if (leadFilter.type !== 'all' && (l.leadType || 'trial') !== leadFilter.type) return false;
            if (leadFilter.segment !== 'all' && (l.leadSegment || '') !== leadFilter.segment) return false;
            if (leadFilter.status !== 'all' && l.status !== leadFilter.status) return false;
            return true;
          });
          const eb = d.emailBudget;
          const typeOptions = [
            ['all', 'All types'],
            ['trial', 'Trial'],
            ['team_kit', 'Team Kit'],
            ['later_host', 'Later Host'],
            ['remote_waitlist', 'Remote Beta'],
            ['podium_guest', 'Podium Guest'],
          ];
          const segOptions = [
            ['all', 'All segments'],
            ['friends', 'Friends'],
            ['campus', 'Campus'],
            ['team', 'Team'],
            ['venue', 'Venue'],
          ];
          const statusOptions = [
            ['all', 'All statuses'],
            ['sent', 'Sent'],
            ['redeemed', 'Redeemed'],
            ['played', 'Played'],
            ['paid', 'Paid'],
            ['expired', 'Expired'],
          ];
          return `<section class="card admin-card sessions-card">
          <div class="card-head">
            <h2>Validation funnel</h2>
            <span class="label-row">
              ${d.trialBudget ? `<span class="pill">Daily trial cap: ${esc(d.trialBudget.dailyUsed)} / ${esc(d.trialBudget.dailyCap)}</span>` : ''}
              ${eb ? `<span class="pill ${eb.total >= eb.lifecycleCap ? 'gold' : ''}" title="Resend UTC daily sends · lifecycle auto-pauses at ${eb.lifecycleCap}/${eb.dailyLimit} to protect transactional headroom">Email budget (${esc(eb.day)}): ${esc(eb.total)} / ${esc(eb.dailyLimit)}</span>` : ''}
            </span>
          </div>
          <div class="funnel-grid">
            <div class="funnel-step">
              <span>Visits</span>
              <b>${fTotals.landing_visit || 0}</b>
              <small>landing</small>
            </div>
            <div class="funnel-step">
              <span>Claimed</span>
              <b>${fTotals.trial_claimed || 0}</b>
              <small>${pct(fTotals.trial_claimed || 0, fTotals.landing_visit || 0)} of visits</small>
            </div>
            <div class="funnel-step">
              <span>Phone</span>
              <b>${fTotals.phone_captured || 0}</b>
              <small>${pct(fTotals.phone_captured || 0, fTotals.trial_claimed || 0)} of trials</small>
            </div>
            <div class="funnel-step">
              <span>Redeemed</span>
              <b>${fTotals.key_redeemed || 0}</b>
              <small>${pct(fTotals.key_redeemed || 0, fTotals.trial_claimed || 0)} of trials</small>
            </div>
            <div class="funnel-step">
              <span>Played</span>
              <b>${fTotals.game_finished || 0}</b>
              <small>${pct(fTotals.game_finished || 0, fTotals.key_redeemed || 0)} of hosts</small>
            </div>
            <div class="funnel-step is-gold">
              <span>Paid</span>
              <b>${fTotals.paid_pass_bought || 0}</b>
              <small>${pct(fTotals.paid_pass_bought || 0, fTotals.game_finished || 0)} of played</small>
            </div>
          </div>
          ${
            fSources.length
              ? `<div class="funnel-sources">
                  <span class="fs-label">By source</span>
                  ${fSources
                    .slice(0, 10)
                    .map(
                      ([src, counts]) =>
                        `<span class="fs-chip"><b>${esc(src)}</b> ${counts.landing_visit || 0}v · ${counts.trial_claimed || 0}t · ${counts.game_finished || 0}p · ${counts.paid_pass_bought || 0}$</span>`,
                    )
                    .join('')}
                </div>`
              : ''
          }
        </section>

        <section class="card admin-card sessions-card" style="margin-top:14px">
          <div class="card-head">
            <div>
              <h2>Lead pipeline</h2>
              <span class="muted small">${filteredLeads.length} shown of ${leadsList.length} · ${leadsList.filter((l) => l.phone).length} with phone · ${leadsList.filter((l) => l.marketingOptIn && !l.unsubscribedAt).length} email opt-in</span>
            </div>
            <a class="btn small primary" href="${esc(base)}/api/admin/leads.csv" download="whisoo-leads.csv">Export CSV</a>
          </div>
          <div class="lead-filters-bar">
            <div class="lf-group">
              ${typeOptions
                .map(
                  ([val, lbl]) =>
                    `<button type="button" class="btn small ${leadFilter.type === val ? 'primary' : 'ghost'}" data-lf-type="${val}">${lbl}</button>`,
                )
                .join('')}
            </div>
            <div class="lf-group">
              ${segOptions
                .map(
                  ([val, lbl]) =>
                    `<button type="button" class="btn small ${leadFilter.segment === val ? 'primary' : 'ghost'}" data-lf-seg="${val}">${lbl}</button>`,
                )
                .join('')}
            </div>
            <div class="lf-group">
              ${statusOptions
                .map(
                  ([val, lbl]) =>
                    `<button type="button" class="btn small ${leadFilter.status === val ? 'primary' : 'ghost'}" data-lf-status="${val}">${lbl}</button>`,
                )
                .join('')}
            </div>
          </div>
          ${
            filteredLeads.length
              ? `<div class="leads-ledger">
                  ${filteredLeads
                    .map(
                      (l) => `<div class="lead-row">
                        <div class="lr-main">
                          <div class="lr-email-line">
                            <span class="lr-email">${esc(l.email)}</span>
                            ${leadStatusBadge(l.status)}
                            <span class="pill">${esc(l.leadType || 'trial')}</span>
                            ${l.leadSegment ? `<span class="pill gold">${esc(l.leadSegment)}</span>` : ''}
                            ${l.unsubscribedAt ? '<span class="pill red">Unsubscribed</span>' : ''}
                            ${l.marketingOptIn && !l.unsubscribedAt ? '<span class="pill">Email opt-in</span>' : ''}
                            ${l.phone ? `<span class="pill blue">${esc(l.phone)}</span>` : ''}
                            ${l.revenueCents ? `<span class="pill live">$${(l.revenueCents / 100).toFixed(2)}</span>` : ''}
                          </div>
                          <div class="lr-sub">
                            ${l.organization ? `<span>Org: <b>${esc(l.organization)}</b></span>` : ''}
                            ${l.groupSize ? `<span>Size: <b>${esc(l.groupSize)}</b></span>` : ''}
                            ${l.eventDate ? `<span>Date: <b>${esc(l.eventDate)}</b></span>` : ''}
                            ${l.heardFrom ? `<span>Found via: <b>${esc(l.heardFrom)}</b></span>` : ''}
                            <span>Source: <b>${esc(l.source || 'direct')}</b>${l.utmCampaign ? ` · ${esc(l.utmCampaign)}` : ''}${l.utmContent ? ` · ${esc(l.utmContent)}` : ''}${l.refCode ? ` · ref:${esc(l.refCode)}` : ''}</span>
                            <span>Claimed ${esc(fmtWhen(l.createdAt))}</span>
                            ${l.sessionCreatedAt ? `<span>Redeemed ${esc(fmtWhen(l.sessionCreatedAt))}</span>` : ''}
                            ${l.gameFinishedAt ? `<span>Played ${esc(fmtWhen(l.gameFinishedAt))}</span>` : ''}
                            ${l.paidOrderId ? `<span>Order ${esc(l.paidOrderId)}</span>` : ''}
                          </div>
                        </div>
                        <div class="lr-actions">
                          ${
                            l.keyId && !l.sessionCreatedAt && !l.paidOrderId
                              ? `<button type="button" class="btn small ghost" data-extend-lead="${esc(l.canonicalEmail || l.email)}">Extend Key +7d</button>`
                              : ''
                          }
                          <button type="button" class="btn small ghost" data-vip-lead="${esc(l.canonicalEmail || l.email)}">Send VIP Key</button>
                        </div>
                      </div>`,
                    )
                    .join('')}
                </div>`
              : '<p class="empty-note">No leads match the current filters.</p>'
          }
        </section>`;
        })(),
      )}

      ${panel('campaigns', renderCampaignsPanel(d))}

      ${panel(
        'test-bench',
        `<section class="card test-bench">
          <div class="card-head"><h2 class="label-row">Game test bench ${tipBtn('Spawns a throwaway bot sandbox room; rounds wait for your Start round click. Bots vanish on close.', 'About test bench')}</h2><span class="pill gold">No extra phones</span></div>
          ${
            firstBench
              ? `<form id="test-form" class="inline-form" autocomplete="off">
                  <label class="field" style="min-width:150px">Game
                    <select id="test-game">
                      ${benchGames.map((g) => `<option value="${esc(g.id)}" data-min="${g.minPlayers}" data-max="${g.maxPlayers != null ? g.maxPlayers : ''}" ${benchSelGame && g.id === benchSelGame.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}
                    </select>
                  </label>
                  <label class="field" style="max-width:120px">Bots
                    <select id="test-bots">${botOptions(benchSelGame.minPlayers, benchSelGame.maxPlayers, benchForm.bots ?? benchSelGame.minPlayers)}</select>
                  </label>
                  <label class="field" style="max-width:190px">Bot speed
                    <select id="test-speed">
                      <option value="normal" ${benchForm.botSpeed !== 'fast' ? 'selected' : ''}>Watchable · slow turns (~2s per bot move)</option>
                      <option value="fast" ${benchForm.botSpeed === 'fast' ? 'selected' : ''}>Fast · quick run</option>
                    </select>
                  </label>
                  <button class="btn primary small" type="submit">Create test room</button>
                </form>`
              : '<p class="empty-note">No games on this server support bot testing yet.</p>'
          }
          <div class="test-rooms">
            ${
              testRooms.length
                ? testRooms
                    .map((s) => {
                      const title = gameTitle(s.defaultGameId);
                      const awaiting = !!(s.activeGame && s.activeGame.awaitingNextRound);
                      const nextRound = s.activeGame?.nextRound ?? (s.activeGame ? s.activeGame.round + 1 : null);
                      const pill =
                        s.finalized
                          ? '<span class="pill gold">Final standings</span>'
                          : s.activeGame
                            ? s.activeGame.phase === 'ended'
                              ? `<span class="pill">${esc(s.activeGame.title)} · game over${s.activeGame.round ? ' R' + s.activeGame.round : ''}</span>`
                              : awaiting
                                ? `<span class="pill gold">Round ${nextRound} ready · waiting for you</span>`
                                : `<span class="pill live">${esc(s.activeGame.title)} · ${esc(s.activeGame.phase)}${s.activeGame.round ? ' R' + s.activeGame.round : ''}</span>`
                            : '<span class="pill gold">Lobby · not started</span>';
                      const log = Array.isArray(s.botLog) ? s.botLog.slice(-8).reverse() : [];
                      return `<div class="data-row test-room-row" data-test-room="${esc(s.id)}">
                        <div class="dr-top">
                          <span class="dr-title">${esc(title)}</span>
                          <span class="pill blue">${esc(s.code)}</span>
                          ${pill}
                          <span class="dr-actions">
                            ${!s.activeGame && !s.finalized ? `<button class="btn small primary" data-test-start="${esc(s.id)}">▶ Start game</button>` : ''}
                            ${awaiting ? `<button class="btn small primary" data-test-next="${esc(s.id)}">▶ Start round ${nextRound}</button>` : ''}
                            <a class="btn small ghost" data-test-host="${esc(s.id)}" href="${esc(base)}/api/admin/test-host?sessionId=${encodeURIComponent(s.id)}" target="_blank" rel="noopener" title="Open the host dashboard in a new tab">Host dashboard ↗</a>
                            <a class="btn small ghost" href="/tv?code=${esc(s.code)}${s.tvToken ? '&token=' + encodeURIComponent(s.tvToken) : ''}" target="_blank" rel="noopener">TV screen ↗</a>
                            <a class="btn small ghost" href="/play?session=${esc(s.code)}" target="_blank" rel="noopener">Phone join ↗</a>
                            <button class="btn small ghost" data-open-log="${esc(s.id)}">Activity log</button>
                            <button class="btn small ghost" data-close-session="${esc(s.id)}">Close</button>
                          </span>
                        </div>
                        <span class="dr-sub">${s.botSpeed === 'fast' ? 'Fast bots' : 'Watchable bots'} · ${s.memberCount} member${s.memberCount === 1 ? '' : 's'}${s.activeGame ? ` · ${esc(s.activeGame.title)} · ${esc(s.activeGame.phase)}${s.activeGame.round ? ' · round ' + s.activeGame.round : ''}` : ''}${s.lastGame ? ` · ${esc(lastGameLabel(s.lastGame))}` : ''} · created ${esc(fmtWhen(s.createdAt))}</span>
                        ${log.length ? `<div class="test-bot-log"><span class="tbl-label">Bot moves</span>${log.map((e) => `<div class="tbl-row"><span class="tbl-r">R${esc(e.round)}</span><b>${esc(e.bot)}</b> ${esc(e.text)}</div>`).join('')}</div>` : ''}
                      </div>`;
                    })
                    .join('')
                : '<p class="empty-note">No open test rooms. Create one above — bots draw automatically, make one move at a time, and every round waits for you to press “Start round”.</p>'
            }
          </div>
        </section>`,
      )}

      ${panel(
        'keys',
        `<section class="card admin-card">
          <div class="card-head"><h2 class="label-row">Session creation keys ${tipBtn('Single-use UUIDs hosts redeem at /host. Can be revoked anytime before use.', 'About creation keys')}</h2></div>
          <form id="keys-form" class="inline-form" style="margin-bottom:10px">
            <label class="field">Label (optional)<input id="key-label" maxlength="60" placeholder="e.g. Friday night" value="${esc(keyForm.label)}"></label>
            <label class="field" style="max-width:220px">Pass tier
              <select id="key-preset">
                <option value="unlimited"${keyForm.preset === 'unlimited' ? ' selected' : ''}>Unlimited (admin)</option>
                <option value="night"${keyForm.preset === 'night' ? ' selected' : ''}>Game Night ($5.99 · 12p · 12h)</option>
                <option value="party"${keyForm.preset === 'party' ? ' selected' : ''}>Big Party ($19.99 · 40p · 24h)</option>
                <option value="team"${keyForm.preset === 'team' ? ' selected' : ''}>Team &amp; Offsite ($69 · 40p · 24h)</option>
                <option value="venue"${keyForm.preset === 'venue' ? ' selected' : ''}>Venue Season ($99 · 90d Reusable 40p)</option>
              </select>
            </label>
            <label class="field" style="max-width:90px">How many<input id="key-count" type="number" min="1" max="20" value="${esc(keyForm.count)}"></label>
            <button class="btn primary small" type="submit">Generate</button>
          </form>
          <div class="key-list">
            ${
              d.keys.length
                ? d.keys
                    .map((k) => {
                      const usedSession = k.usedBySessionId ? sessionById[k.usedBySessionId] : null;
                      const status = k.revokedAt
                        ? '<span class="pill red">Revoked</span>'
                        : k.reusable
                          ? `<span class="pill live">Reusable · ${k.useCount || 0} night${(k.useCount || 0) === 1 ? '' : 's'}</span>`
                          : k.usedAt
                            ? `<span class="pill live">Used${usedSession ? ` · ${esc(usedSession.name)}` : ''}</span>`
                            : '<span class="pill gold">Unused</span>';
                      const canManage = !k.revokedAt && (k.reusable || !k.usedAt);
                      return `<div class="key-row ${k.revokedAt ? 'revoked' : !k.reusable && k.usedAt ? 'used' : ''}">
                        <span class="key-id">${esc(k.id)}</span>
                        ${status}
                        ${canManage ? `<button class="btn small ghost" data-copy="${esc(k.id)}">Copy</button><button class="btn small ghost" data-revoke-key="${esc(k.id)}">Revoke</button>` : ''}
                        <span class="key-meta">${esc(k.label || 'No label')}${k.trialVersion >= 2 ? ` · Trial v2 (${k.trialEndsAt && Date.now() >= k.trialEndsAt ? `post-trial ${k.postTrialMaxPlayers || 4}p` : `12p→${k.postTrialMaxPlayers || 4}p`})` : k.maxPlayers ? ` · max ${k.maxPlayers}p` : ''}${k.sessionHours ? ` · ${k.sessionHours}h pass` : ''}${k.reusable ? ' · reusable' : ''} · created ${esc(fmtWhen(k.createdAt))}${k.usedAt ? ` · used ${esc(fmtWhen(k.usedAt))}` : ''}${k.revokedAt ? ` · revoked ${esc(fmtWhen(k.revokedAt))}` : ''}</span>
                      </div>`;
                    })
                    .join('')
                : '<p class="empty-note">No keys yet. Generate one and give it to your first host.</p>'
            }
          </div>
        </section>`,
      )}

      ${panel(
        'users',
        `<section class="card admin-card">
          <div class="card-head"><h2>Global users &amp; points</h2><span class="muted small">${d.users.length} player${d.users.length === 1 ? '' : 's'}</span></div>
          <div class="row-list">
            ${
              d.users.length
                ? d.users
                    .map(
                      (u) => `<div class="data-row">
                        <div class="dr-top">
                          <span class="dr-title">${esc(u.name)}</span>
                          <span class="pill gold">${u.points} pts</span>
                          <span class="dr-actions">
                            <input class="dr-pts-input" type="number" step="1" value="${u.points}" data-points-for="${esc(u.id)}" aria-label="Points for ${esc(u.name)}">
                            <button class="btn small ghost" data-set-points="${esc(u.id)}">Set</button>
                            <button class="btn small ghost" data-delete-user="${esc(u.id)}">Delete</button>
                          </span>
                        </div>
                        <span class="dr-sub">${u.gamesPlayed} game${u.gamesPlayed === 1 ? '' : 's'} played · ${u.wins || 0} team win${(u.wins || 0) === 1 ? '' : 's'} · joined ${esc(fmtWhen(u.createdAt))}</span>
                      </div>`,
                    )
                    .join('')
                : '<p class="empty-note">No players have joined a session yet.</p>'
            }
          </div>
        </section>`,
      )}

      ${panel(
        'settings',
        `<section class="card admin-card">
          <div class="card-head"><h2>Platform settings</h2></div>
          <form id="settings-form" class="inline-form">
            <label class="field"><span class="label-row">Default starting gems (◆ max 10) ${tipBtn('Applies to new players when a session does not override (0–10). Existing players keep their balance.', 'About default starting gems')}</span>
              <input id="default-points" type="number" min="0" max="10" step="1" value="${d.settings.defaultStartingPoints}">
            </label>
            <button class="btn primary small" type="submit">Save</button>
          </form>
        </section>`,
      )}

      ${panel('brand', renderBrandKitTab())}

      ${panel(
        'games',
        `<section class="card admin-card">
          <div class="card-head"><h2>Games</h2><span class="muted small">${d.games.length} installed</span></div>
          <div class="games-list">
            ${d.games
              .map(
                (g) => `<div class="game-row"><div style="display:flex;align-items:center;gap:12px"><img src="/icons/games/${esc(g.id)}.svg" alt="" width="30" height="30" onerror="this.src='/icons/whisoo-mark.svg'" style="border-radius:6px;background:#0C0B0A;padding:3px;border:1px solid rgba(244,239,228,0.14);flex-shrink:0"><div><b>${esc(g.title)}</b><br><span>${esc(g.tagline || '')}</span></div></div><div><span>${esc(g.playersLabel || `${g.minPlayers}${g.maxPlayers != null ? '–' + g.maxPlayers : '+'} players`)} · ${esc(g.durationLabel || '')}${g.bots ? ' · bots ✓' : ''}</span></div></div>`,
              )
              .join('')}
          </div>
        </section>`,
      )}
    </div>
    ${detailSessionId ? renderSessionDetail(sessionById[detailSessionId]) : ''}
    ${renderLogModal()}`;

  bindOverview();
}

function renderLogModal() {
  if (!logState) return '';
  const s = (data?.sessions || []).find((x) => x.id === logState.sessionId);
  if (!s) return '';
  const d = logState.data;
  const games = d?.games || [];
  const wanted = logState.gameCode || d?.activeCode || games[0]?.code || null;
  const chosen = games.find((g) => g.code === wanted) || games[0] || null;
  const activeCode = chosen?.code || null;
  const entries = chosen ? (chosen.entries || []).slice().reverse() : [];
  const hostLogOn = !!s.hostLog && s.status === 'open';
  const tabs =
    games.length > 1
      ? `<div class="log-games" role="group" aria-label="Games in this session">${games
          .map((g) => {
            const count = (g.entries || []).length;
            const when = g.live ? 'live' : g.endedAt ? fmtWhen(g.endedAt) : '';
            const label = `${g.title}${when ? ' · ' + when : ''} (${count})`;
            return `<button type="button" class="btn small ${g.code === activeCode ? 'on' : 'ghost'}" data-log-game="${esc(g.code)}" aria-pressed="${g.code === activeCode ? 'true' : 'false'}">${esc(label)}</button>`;
          })
          .join('')}</div>`
      : '';
  let body;
  if (logState.loading && !d) body = '<p class="log-empty" role="status">Loading action log…</p>';
  else if (logState.error) body = `<p class="log-empty" role="alert">${esc(logState.error)}</p>`;
  else if (!games.length) body = '<p class="log-empty">No game has been played in this session yet. Start a game and player moves will show up here as they happen.</p>';
  else
    body = `${tabs}<div class="action-log" id="log-entries" tabindex="0" role="region" aria-label="Action log entries, newest first">${
      entries.length
        ? entries.map((e) => actionLogRow(e)).join('')
        : '<p class="log-empty">No actions recorded yet for this game. Player moves — kills, investigations, clues, plays — appear here as they happen.</p>'
    }</div>`;
  return `
    <div class="log-modal" role="dialog" aria-modal="true" aria-labelledby="log-modal-title">
      <div class="log-panel">
        <div class="log-panel-head">
          <div>
            <div class="eyebrow">ACTION LOG · SESSION ${esc(s.code)}</div>
            <h2 id="log-modal-title">${esc(s.name)}</h2>
            <span class="dr-sub">Host: ${esc(s.hostName)}${s.sandbox ? ' · Test room' : ''}${s.status !== 'open' ? ' · Closed' : ''}${chosen ? ` · ${esc(chosen.title)}${chosen.live ? ' (live)' : ''}` : ''}${entries.length ? ` · ${entries.length} move${entries.length === 1 ? '' : 's'} · newest first` : ''}</span>
          </div>
          <button type="button" class="btn small ghost" data-close-log aria-label="Close action log">✕ Close</button>
        </div>
        <div class="log-toolbar">
          ${
            s.status === 'open'
              ? `<button type="button" class="btn small ${hostLogOn ? 'hostlog-on' : 'ghost'}" data-toggle-hostlog="${esc(s.id)}" aria-pressed="${hostLogOn ? 'true' : 'false'}" title="Show this action log on the host dashboard">${hostLogOn ? '✓ Host can see this log' : 'Share this log with host'}</button>
                 <span class="pill ${hostLogOn ? 'live' : ''}">${hostLogOn ? 'Visible on host dashboard' : 'Admin only'}</span>`
              : '<span class="pill">Session closed · admin only</span>'
          }
          <span class="hint">Admin always sees the action log. Sharing lets the host watch the same log on their dashboard for this session.</span>
        </div>
        ${body}
      </div>
    </div>`;
}

function bindOverview() {
  document.getElementById('refresh-btn').addEventListener('click', refreshNow);
  document.getElementById('logout-btn').addEventListener('click', async () => {
    await apiPost(base, '/admin/logout', {});
    view = 'login';
    data = null;
    stopRefresh();
    render();
  });

  // ---- Tabs (roving tabindex, arrow keys) + session drill-down ----
  const tablist = app.querySelector('.admin-tabs');
  if (tablist) {
    tablist.querySelectorAll('[data-admin-tab]').forEach((btn) => {
      btn.addEventListener('click', () => setAdminTab(btn.dataset.adminTab));
      btn.addEventListener('keydown', (e) => {
        const ids = ADMIN_TABS.map((t) => t.id);
        let i = ids.indexOf(adminTab);
        if (e.key === 'ArrowRight') i = (i + 1) % ids.length;
        else if (e.key === 'ArrowLeft') i = (i - 1 + ids.length) % ids.length;
        else if (e.key === 'Home') i = 0;
        else if (e.key === 'End') i = ids.length - 1;
        else return;
        e.preventDefault();
        const next = ids[i];
        adminTab = next;
        if (location.hash.slice(1) !== next) history.replaceState(null, '', '#' + next);
        render();
        app.querySelector(`[data-admin-tab="${next}"]`)?.focus();
      });
    });
  }
  app.querySelectorAll('[data-goto-tab]').forEach((btn) => btn.addEventListener('click', () => {
    adminTab = btn.dataset.gotoTab;
    history.replaceState(null, '', '#' + adminTab);
    renderKeepScroll();
  }));
  app.querySelectorAll('[data-open-session]').forEach((btn) => {
    btn.addEventListener('click', () => openSessionDetail(btn.dataset.openSession));
  });
  app.querySelector('[data-close-detail]')?.addEventListener('click', closeSessionDetail);
  const detailBackdrop = app.querySelector('.session-detail-backdrop');
  if (detailBackdrop) {
    detailBackdrop.addEventListener('click', (e) => {
      if (e.target === detailBackdrop) closeSessionDetail();
    });
  }
  app.querySelectorAll('[data-copy]').forEach((btn) => btn.addEventListener('click', () => copy(btn.dataset.copy)));

  // ---- Game test bench ----
  const testGameSel = document.getElementById('test-game');
  const testBotsSel = document.getElementById('test-bots');
  if (testGameSel && testBotsSel) {
    testGameSel.addEventListener('change', () => {
      const opt = testGameSel.selectedOptions[0];
      const min = Number(opt?.dataset.min) || 1;
      const rawMax = opt?.dataset.max;
      const max = rawMax ? Number(rawMax) : null;
      benchForm.gameId = testGameSel.value;
      benchForm.bots = min;
      testBotsSel.innerHTML = botOptions(min, max, min);
    });
    testBotsSel.addEventListener('change', () => {
      benchForm.bots = Number(testBotsSel.value);
    });
    const speedSel = document.getElementById('test-speed');
    if (speedSel) speedSel.addEventListener('change', () => (benchForm.botSpeed = speedSel.value));
  }
  const testForm = document.getElementById('test-form');
  if (testForm) {
    testForm.addEventListener('submit', async (e) => {
      e.preventDefault();
      const gameId = document.getElementById('test-game').value;
      const bots = Number(document.getElementById('test-bots').value);
      const botSpeed = document.getElementById('test-speed').value;
      benchForm = { gameId, bots, botSpeed };
      const res = await act(
        { type: 'testSession', gameId, bots, botSpeed },
        { okMessage: 'Test room created — open the TV screen, then press “Start game”.' },
      );
      if (res.ok) toast('Rounds wait for you: press “Start round” after each result.', 'info');
      if (res.ok && res.json?.session) {
        // Highlight the freshly created room in the bench list.
        const row = app.querySelector(`[data-test-room="${CSS.escape(res.json.session.id)}"]`);
        if (row) row.scrollIntoView({ block: 'nearest' });
      }
    });
  }
  app.querySelectorAll('[data-test-start]').forEach((btn) => {
    btn.addEventListener('click', () => {
      act({ type: 'testStart', sessionId: btn.dataset.testStart }, { okMessage: 'Bots are drawing — Round 1 starts in a moment.' });
    });
  });
  app.querySelectorAll('[data-test-next]').forEach((btn) => {
    btn.addEventListener('click', () => {
      act({ type: 'testNextRound', sessionId: btn.dataset.testNext }, { okMessage: 'Round started!' });
    });
  });
  app.querySelectorAll('[data-open-log]').forEach((btn) => {
    btn.addEventListener('click', () => openLog(btn.dataset.openLog));
  });
  app.querySelectorAll('[data-toggle-hostlog]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const s = (data?.sessions || []).find((x) => x.id === btn.dataset.toggleHostlog);
      if (!s) return;
      await act(
        { type: 'setHostLog', sessionId: s.id, enabled: !s.hostLog },
        { okMessage: s.hostLog ? 'Action log hidden from the host.' : 'Action log shared with the host.' },
      );
    });
  });
  app.querySelector('[data-close-log]')?.addEventListener('click', closeLog);
  const logModal = app.querySelector('.log-modal');
  if (logModal) {
    logModal.addEventListener('click', (e) => {
      if (e.target === logModal) closeLog();
    });
  }
  app.querySelectorAll('[data-log-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (!logState) return;
      logState = { ...logState, gameCode: btn.dataset.logGame };
      renderKeepScroll();
    });
  });

  app.querySelectorAll('[data-lf-type]').forEach((btn) => {
    btn.addEventListener('click', () => {
      leadFilter.type = btn.dataset.lfType;
      renderKeepScroll();
    });
  });
  app.querySelectorAll('[data-lf-seg]').forEach((btn) => {
    btn.addEventListener('click', () => {
      leadFilter.segment = btn.dataset.lfSeg;
      renderKeepScroll();
    });
  });
  app.querySelectorAll('[data-lf-status]').forEach((btn) => {
    btn.addEventListener('click', () => {
      leadFilter.status = btn.dataset.lfStatus;
      renderKeepScroll();
    });
  });
  app.querySelectorAll('[data-extend-lead]').forEach((btn) => {
    btn.addEventListener('click', () =>
      act({ type: 'extendLeadKey', canonicalEmail: btn.dataset.extendLead, days: 7 }, { okMessage: 'Extended host key by +7 days.' }),
    );
  });
  app.querySelectorAll('[data-vip-lead]').forEach((btn) => {
    btn.addEventListener('click', () =>
      act(
        { type: 'sendVipKey', canonicalEmail: btn.dataset.vipLead },
        {
          confirmText: `Mint and email a 40-player VIP Host Pass (24h, valid 90d) to ${btn.dataset.vipLead}?`,
          okMessage: 'VIP 40-player Host Key minted & emailed.',
        },
      ),
    );
  });

  app.querySelectorAll('[data-revoke-key]').forEach((btn) => {
    btn.addEventListener('click', () => act({ type: 'revokeKey', keyId: btn.dataset.revokeKey }, { okMessage: 'Key revoked.' }));
  });

  const keysForm = document.getElementById('keys-form');
  const keyLabelEl = document.getElementById('key-label');
  const keyPresetEl = document.getElementById('key-preset');
  const keyCountEl = document.getElementById('key-count');
  keyLabelEl?.addEventListener('input', () => {
    keyForm.label = keyLabelEl.value;
  });
  keyPresetEl?.addEventListener('change', () => {
    keyForm.preset = keyPresetEl.value || 'unlimited';
  });
  keyCountEl?.addEventListener('input', () => {
    keyForm.count = keyCountEl.value;
  });
  keysForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = keyLabelEl.value.trim();
    const count = Math.max(1, Math.min(20, Number(keyCountEl.value) || 1));
    const preset = keyPresetEl?.value || 'unlimited';
    const extra =
      preset === 'night'
        ? { tier: 'night', maxPlayers: 12, sessionHours: 12, validDays: 180 }
        : preset === 'party'
          ? { tier: 'party', maxPlayers: 40, sessionHours: 24, validDays: 180 }
          : preset === 'team'
            ? { tier: 'team', maxPlayers: 40, sessionHours: 24, validDays: 365 }
            : preset === 'venue'
              ? { tier: 'venue', maxPlayers: 40, sessionHours: 24, validDays: 90, reusable: true }
              : { tier: 'standard' };
    const res = await act({ type: 'createKeys', label, count, ...extra }, { okMessage: `Generated ${count} key${count === 1 ? '' : 's'}.` });
    if (res?.ok) {
      keyForm.label = '';
      keyForm.count = '1';
      renderKeepScroll();
    }
  });

  const settingsForm = document.getElementById('settings-form');
  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = Number(document.getElementById('default-points').value);
    if (!Number.isFinite(v) || v < 0 || v > 10) {
      toast('Enter a number between 0 and 10.', 'error');
      return;
    }
    await act({ type: 'setSettings', defaultStartingPoints: Math.trunc(v) }, { okMessage: 'Settings saved.' });
  });

  app.querySelectorAll('[data-close-session]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = data.sessions.find((x) => x.id === btn.dataset.closeSession);
      if (!s) return;
      act(
        { type: 'closeSession', sessionId: s.id },
        { confirmText: `Close "${s.name}"? ${s.activeGame ? 'The active game will be cancelled without awarding points. ' : ''}Members will be disconnected.`, okMessage: 'Session closed.' },
      );
    });
  });

  app.querySelectorAll('[data-delete-session]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const s = data.sessions.find((x) => x.id === btn.dataset.deleteSession);
      if (!s) return;
      act(
        { type: 'deleteSession', sessionId: s.id },
        { confirmText: `Delete "${s.name}" permanently? ${s.activeGame ? 'The active game will be cancelled. ' : ''}This removes its record and history.`, okMessage: 'Session deleted.' },
      );
    });
  });

  app.querySelectorAll('[data-set-points]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      const id = btn.dataset.setPoints;
      const input = app.querySelector(`[data-points-for="${CSS.escape(id)}"]`);
      const v = Number(input.value);
      if (!Number.isFinite(v)) {
        toast('Enter a valid number.', 'error');
        return;
      }
      await act({ type: 'setUserPoints', userId: id, points: Math.trunc(v) }, { okMessage: 'Points updated.' });
    });
  });

  app.querySelectorAll('[data-delete-user]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const u = data.users.find((x) => x.id === btn.dataset.deleteUser);
      if (!u) return;
      act({ type: 'deleteUser', userId: u.id }, { confirmText: `Delete player "${u.name}" (${u.points} pts)? This cannot be undone.`, okMessage: 'Player deleted.' });
    });
  });

  bindCampaigns();
  bindBrandKit();
  bindAnalytics();
  refreshThemeUi();
}

function getTemplateMeta(d, id) {
  const list = Array.isArray(d?.campaignTemplates) ? d.campaignTemplates : [];
  return list.find((t) => t.id === id) || list[0] || { id: 'new-game', kind: 'marketing', label: 'New Game Drop', defaults: {} };
}

function activeCampaignVars(d) {
  const tpl = getTemplateMeta(d, campaignForm.templateId);
  if (!campaignForm.vars || campaignForm.vars._tpl !== tpl.id) {
    campaignForm.vars = { _tpl: tpl.id, ...(tpl.defaults || {}) };
  }
  return campaignForm.vars;
}

function renderCampaignsPanel(d) {
  const templates = Array.isArray(d.campaignTemplates) ? d.campaignTemplates : [];
  const tpl = getTemplateMeta(d, campaignForm.templateId);
  const vars = activeCampaignVars(d);
  const isMarketing = tpl.kind === 'marketing';
  const seg = d.segmentCounts || {};
  const rs = d.resendStatus || {};
  const sentList = Array.isArray(d.campaigns) ? d.campaigns : [];

  const fieldsHtml = !isMarketing
    ? `<p class="hint" style="margin:6px 0 10px">Transactional template preview — sent automatically by the server. Click <b>Preview email</b> to inspect the exact HTML &amp; copy.</p>`
    : tpl.id === 'new-game'
      ? `<div class="camp-fields">
          <label class="field">Subject
            <input id="camp-subject" value="${esc(vars.subject || '')}" placeholder="New game on Whisoo">
          </label>
          <div class="setup-row">
            <label class="field">Game title
              <input id="camp-gameTitle" value="${esc(vars.gameTitle || '')}">
            </label>
            <label class="field">Game tagline
              <input id="camp-gameTagline" value="${esc(vars.gameTagline || '')}">
            </label>
          </div>
          <label class="field">Intro paragraph
            <textarea id="camp-body" rows="3">${esc(vars.body || '')}</textarea>
          </label>
          <label class="field">Highlights (one per line)
            <textarea id="camp-highlights" rows="3">${esc(vars.highlights || '')}</textarea>
          </label>
          <div class="setup-row">
            <label class="field">CTA label
              <input id="camp-ctaLabel" value="${esc(vars.ctaLabel || '')}">
            </label>
            <label class="field">CTA URL
              <input id="camp-ctaHref" value="${esc(vars.ctaHref || '')}">
            </label>
          </div>
        </div>`
      : `<div class="camp-fields">
          <div class="setup-row">
            <label class="field">Subject
              <input id="camp-subject" value="${esc(vars.subject || '')}">
            </label>
            ${
              tpl.id === 'custom'
                ? `<label class="field">Kicker
                    <input id="camp-kicker" value="${esc(vars.kicker || 'WHISOO · STUDIO NOTE')}">
                  </label>`
                : ''
            }
          </div>
          <label class="field">Headline
            <input id="camp-headline" value="${esc(vars.headline || '')}">
          </label>
          <label class="field">Message body (blank line = new paragraph)
            <textarea id="camp-body" rows="4">${esc(vars.body || '')}</textarea>
          </label>
          <div class="setup-row">
            <label class="field">CTA label
              <input id="camp-ctaLabel" value="${esc(vars.ctaLabel || '')}">
            </label>
            <label class="field">CTA URL
              <input id="camp-ctaHref" value="${esc(vars.ctaHref || '')}">
            </label>
          </div>
        </div>`;

  return `
    <section class="card admin-card sessions-card campaigns-card">
      <div class="card-head">
        <div>
          <h2>Resend emails &amp; campaigns</h2>
          <span class="muted small">Transactional templates, marketing broadcasts &amp; Resend Audience sync</span>
        </div>
        <div class="label-row">
          <span class="pill ${rs.campaignsEnabled ? 'live' : 'gold'}">${rs.campaignsEnabled ? 'Campaigns active' : 'Campaigns paused'}</span>
          <span class="pill ${rs.configured ? 'live' : 'red'}">${rs.configured ? `Resend ready` : 'RESEND_API_KEY not set'}</span>
          ${
            rs.audienceConfigured
              ? `<button type="button" class="btn small ghost" id="camp-sync-aud-btn" ${campaignForm.syncing ? 'disabled' : ''}>${campaignForm.syncing ? 'Syncing…' : 'Sync Resend Audience'}</button>`
              : `<span class="pill" title="Set RESEND_AUDIENCE_ID in env to auto-sync contacts to Resend Broadcasts">Audience ID optional</span>`
          }
        </div>
      </div>

      ${
        !rs.campaignsEnabled
          ? `<div class="hint" style="margin:0 0 12px;padding:10px 12px;border-radius:8px;border:1px solid rgba(230,168,58,0.35);background:rgba(230,168,58,0.08);color:var(--chalk,#F4EFE4)"><b>Email campaigns &amp; automated lifecycle sweeps are paused</b> (<code>EMAIL_CAMPAIGNS_ENABLED=false</code>) so marketing blasts never send from <code>whisoo.com</code> while your dedicated sending mailboxes warm up. Transactional Free Host Pass and paid receipt emails still deliver normally.</div>`
          : ''
      }
      <form id="campaign-form" class="camp-form" autocomplete="off">
        <div class="setup-row">
          <label class="field">Template
            <select id="camp-template">
              ${templates
                .map((t) => `<option value="${esc(t.id)}" ${t.id === tpl.id ? 'selected' : ''}>${esc(t.label)}</option>`)
                .join('')}
            </select>
          </label>
          ${
            isMarketing
              ? `<label class="field">Audience segment
                  <select id="camp-segment">
                    <option value="test" ${campaignForm.segment === 'test' ? 'selected' : ''}>Test email only (safe preview)</option>
                    <option value="opted_in" ${campaignForm.segment === 'opted_in' ? 'selected' : ''}>All opted-in leads (${seg.opted_in || 0})</option>
                    <option value="unused_trial" ${campaignForm.segment === 'unused_trial' ? 'selected' : ''}>Opted-in unused trials (${seg.unused_trial || 0})</option>
                    <option value="played_trial" ${campaignForm.segment === 'played_trial' ? 'selected' : ''}>Opted-in played, not paid (${seg.played_trial || 0})</option>
                    <option value="team_leads" ${campaignForm.segment === 'team_leads' ? 'selected' : ''}>Team / Offsite leads (${seg.team_leads || 0})</option>
                    <option value="campus_venue" ${campaignForm.segment === 'campus_venue' ? 'selected' : ''}>Campus &amp; Venue leads (${seg.campus_venue || 0})</option>
                    <option value="later_hosts" ${campaignForm.segment === 'later_hosts' ? 'selected' : ''}>Later Host (Cheat Sheet) (${seg.later_hosts || 0})</option>
                    <option value="remote_waitlist" ${campaignForm.segment === 'remote_waitlist' ? 'selected' : ''}>Remote Beta Waitlist (${seg.remote_waitlist || 0})</option>
                    <option value="podium_guests" ${campaignForm.segment === 'podium_guests' ? 'selected' : ''}>Victory Podium Guests (${seg.podium_guests || 0})</option>
                    <option value="buyers" ${campaignForm.segment === 'buyers' ? 'selected' : ''}>Past pass buyers (${seg.buyers || 0})</option>
                  </select>
                </label>`
              : ''
          }
          ${
            isMarketing && campaignForm.segment === 'test'
              ? `<label class="field">Test email
                  <input id="camp-test-email" type="email" value="${esc(campaignForm.testEmail || '')}" placeholder="hello@whisoo.com">
                </label>`
              : ''
          }
        </div>

        ${fieldsHtml}

        <div class="camp-actions">
          <button type="button" class="btn ghost small" id="camp-preview-btn">Preview email</button>
          ${
            isMarketing
              ? `<button type="submit" class="btn primary small" id="camp-send-btn" ${campaignForm.sending || !rs.campaignsEnabled ? 'disabled' : ''}>${
                  !rs.campaignsEnabled
                    ? 'Campaigns Paused'
                    : campaignForm.sending
                      ? 'Sending via Resend…'
                      : campaignForm.segment === 'test'
                        ? 'Send Test Email'
                        : 'Send Campaign via Resend'
                }</button>`
              : ''
          }
        </div>
      </form>

      ${
        campaignForm.previewHtml
          ? `<div class="camp-preview-box">
              <div class="cpb-head">
                <span>Subject: <b>${esc(campaignForm.previewSubject)}</b></span>
                <button type="button" class="btn small ghost" id="camp-close-preview">Hide preview</button>
              </div>
              <iframe class="camp-preview-frame" title="Email preview" sandbox="" srcdoc="${esc(campaignForm.previewHtml)}"></iframe>
            </div>`
          : ''
      }
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <h2>Sent campaigns</h2>
        <span class="muted small">${sentList.length} logged</span>
      </div>
      ${
        sentList.length
          ? `<div class="leads-ledger">
              ${sentList
                .map(
                  (c) => `<div class="lead-row">
                    <div class="lr-main">
                      <div class="lr-email-line">
                        <span class="lr-email">${esc(c.subject)}</span>
                        <span class="pill ${c.failed > 0 ? 'red' : 'live'}">${c.sent}/${c.total} sent</span>
                        <span class="pill">${esc(c.segment)}</span>
                        ${c.isTest ? '<span class="pill gold">Test</span>' : ''}
                      </div>
                      <div class="lr-sub">
                        <span>Template: <b>${esc(c.templateLabel || c.templateId)}</b></span>
                        <span>Sent ${esc(fmtWhen(c.sentAt))}</span>
                      </div>
                    </div>
                  </div>`,
                )
                .join('')}
            </div>`
          : '<p class="empty-note">No campaigns sent yet. Pick a template above, click Preview email, and send a test to hello@whisoo.com first.</p>'
      }
    </section>`;
}

function readCampaignVarsFromDom() {
  const v = activeCampaignVars(data);
  const grab = (id, key) => {
    const el = document.getElementById(id);
    if (el) v[key] = el.value;
  };
  grab('camp-subject', 'subject');
  grab('camp-kicker', 'kicker');
  grab('camp-headline', 'headline');
  grab('camp-gameTitle', 'gameTitle');
  grab('camp-gameTagline', 'gameTagline');
  grab('camp-body', 'body');
  grab('camp-highlights', 'highlights');
  grab('camp-ctaLabel', 'ctaLabel');
  grab('camp-ctaHref', 'ctaHref');
  const te = document.getElementById('camp-test-email');
  if (te) campaignForm.testEmail = te.value.trim();
  return v;
}

function bindCampaigns() {
  const tplSel = document.getElementById('camp-template');
  tplSel?.addEventListener('change', () => {
    campaignForm.templateId = tplSel.value;
    campaignForm.vars = null;
    campaignForm.previewHtml = '';
    renderKeepScroll();
  });

  const segSel = document.getElementById('camp-segment');
  segSel?.addEventListener('change', () => {
    readCampaignVarsFromDom();
    campaignForm.segment = segSel.value;
    renderKeepScroll();
  });

  document.getElementById('camp-close-preview')?.addEventListener('click', () => {
    campaignForm.previewHtml = '';
    renderKeepScroll();
  });

  document.getElementById('camp-preview-btn')?.addEventListener('click', async () => {
    const vars = readCampaignVarsFromDom();
    const res = await apiPost(base, '/admin/campaigns/preview', {
      templateId: campaignForm.templateId,
      vars,
    });
    if (!res.ok) {
      toast(res.error || 'Could not generate preview.', 'error');
      return;
    }
    campaignForm.previewSubject = res.json.subject || '';
    campaignForm.previewHtml = res.json.html || '';
    renderKeepScroll();
  });

  document.getElementById('camp-sync-aud-btn')?.addEventListener('click', async () => {
    if (campaignForm.syncing) return;
    campaignForm.syncing = true;
    renderKeepScroll();
    const res = await apiPost(base, '/admin/campaigns/sync-audience', {});
    campaignForm.syncing = false;
    if (!res.ok) toast(res.error || 'Audience sync failed.', 'error');
    else toast(`Synced ${res.json.synced} contact(s) to Resend Audience.`, 'ok');
    renderKeepScroll();
  });

  document.getElementById('campaign-form')?.addEventListener('submit', async (e) => {
    e.preventDefault();
    if (campaignForm.sending) return;
    const vars = readCampaignVarsFromDom();
    campaignForm.sending = true;
    renderKeepScroll();
    const res = await apiPost(base, '/admin/campaigns/send', {
      templateId: campaignForm.templateId,
      vars,
      segment: campaignForm.segment,
      testEmail: campaignForm.testEmail,
    });
    campaignForm.sending = false;
    if (!res.ok) {
      toast(res.error || 'Campaign send failed.', 'error');
      renderKeepScroll();
      return;
    }
    toast(`Sent ${res.json.sent}/${res.json.total} email(s) via Resend!`, 'ok');
    await refreshNow();
  });
}

// ---------------------------------------------------------------------------
// Brand & Marketing Resources Hub (Dual-OO Stage × Studio Eclipse)
// ---------------------------------------------------------------------------

const BRAND_COLORS = [
  { name: 'Matte Obsidian', hex: '#0C0B0A', css: '--obsidian', role: 'Primary stage canvas (80% area)', lightText: true },
  { name: 'Studio Deck', hex: '#161412', css: '--deck', role: 'Elevated cards & control decks', lightText: true },
  { name: 'Studio Chalk', hex: '#F4EFE4', css: '--chalk', role: 'Primary ink, outlines, light stock', lightText: false },
  { name: 'Tungsten', hex: '#9B9286', css: '--tungsten', role: 'Secondary copy & metadata', lightText: false },
  { name: 'Studio Brass', hex: '#E6A83A', css: '--brass', role: 'Primary CTAs, secret/AI fills, #1 podium', lightText: false },
  { name: 'Tally Crimson', hex: '#E03C31', css: '--crimson', role: 'ON AIR tally, eliminations, live bullets', lightText: true },
  { name: 'Signal Emerald', hex: '#2FB37E', css: '--live-green', role: 'Live/safe/bid-open status only', lightText: false },
];

const BRAND_LOGOS = [
  { title: 'Containerless Mark', sub: 'Nav headers, TV bug, dark decks', src: '/icons/whisoo-mark.svg', dark: true, copySvg: true },
  { title: 'Primary Favicon / App Tile', sub: '64×64 SVG · Dark & light tabs', src: '/icons/whisoo.svg', dark: true, copySvg: true },
  { title: 'Horizontal Wordmark', sub: 'Decks, press kits, headers', src: '/icons/whisoo-wordmark.svg', dark: true, copySvg: true, wide: true },
  { title: '1-Color Monochrome (Black)', sub: 'Print stamps, light stock', src: '/icons/whisoo-mono.svg', dark: false, copySvg: true },
  { title: 'App Icon (512px PNG)', sub: 'Store / PWA listing', src: '/icons/icon-512.png', dark: true, copySvg: false },
  { title: 'Maskable Icon (512px PNG)', sub: 'Full-bleed iOS/Android safe zone', src: '/icons/maskable-512.png', dark: true, copySvg: false },
];

const BRAND_GAME_ICONS = [
  { id: 'virus', label: 'The Virus Game' },
  { id: 'remove-one', label: 'Remove One' },
  { id: 'hidden-word', label: 'Hidden Word' },
  { id: 'rules-race', label: 'Rules Race' },
  { id: 'gem-black-market', label: 'Gem Black Market' },
  { id: 'time-auction', label: 'Time Auction' },
  { id: 'russian-roulette', label: 'Russian Roulette' },
  { id: 'equation-high-low', label: 'Equation High-Low' },
  { id: 'winning-streak-rps', label: 'Winning Streak: RPS' },
  { id: 'tournament', label: 'Tournament Batches' },
];

const BRAND_SEAT_ICONS = [
  { id: 'human', label: 'Human Seat (○)' },
  { id: 'ai-agent', label: 'AI Agent (●)' },
  { id: 'voice-humanoid', label: 'Voice / Humanoid (◉)' },
  { id: 'turing-masked', label: 'Turing Masked (◐)' },
];

const BRAND_SOCIAL_TEMPLATES = [
  { title: 'OG / Link Preview Card', dim: '1200 × 630 · WhatsApp, Slack, X', src: '/icons/og-image.png', file: 'whisoo-og-1200x630.png' },
  { title: 'Square Social Post', dim: '1080 × 1080 · Instagram & LinkedIn', src: '/brand/social-square.png', file: 'whisoo-square-1080x1080.png' },
  { title: 'Profile Header Banner', dim: '1500 × 500 · X & LinkedIn Cover', src: '/brand/social-banner.png', file: 'whisoo-banner-1500x500.png' },
  { title: 'Vertical Story / Reel Cover', dim: '1080 × 1920 · IG Story & TikTok', src: '/brand/social-story.png', file: 'whisoo-story-1080x1920.png' },
];

const GOOGLE_FONTS_EMBED = `<link rel="preconnect" href="https://fonts.googleapis.com" />
<link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,700..800&family=IBM+Plex+Mono:wght@500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400..500;1,6..72,400..500&family=Onest:wght@400;500;600;700&display=swap" />`;

const CSS_TOKENS_SNIPPET = `:root {
  --obsidian: #0C0B0A;
  --deck: #161412;
  --chalk: #F4EFE4;
  --tungsten: #9B9286;
  --brass: #E6A83A;
  --crimson: #E03C31;
  --live-green: #2FB37E;
  --font-display: 'Bricolage Grotesque', sans-serif;
  --font-editorial: 'Newsreader', Georgia, serif;
  --font-ui: 'Onest', sans-serif;
  --font-mono: 'IBM Plex Mono', monospace;
}`;

const EMAIL_SIGNATURE_HTML = `<table role="presentation" cellpadding="0" cellspacing="0" style="font-family:'Onest',-apple-system,BlinkMacSystemFont,'Segoe UI',Helvetica,Arial,sans-serif;color:#161412;line-height:1.45">
  <tr>
    <td style="padding-right:14px;vertical-align:top">
      <img src="https://whisoo.com/icons/icon-192.png" alt="Whisoo" width="44" height="44" style="display:block;border-radius:10px;border:0" />
    </td>
    <td style="border-left:2px solid #E6A83A;padding-left:14px;vertical-align:top">
      <div style="font-family:'Bricolage Grotesque',-apple-system,sans-serif;font-weight:800;font-size:16px;letter-spacing:0.02em;color:#0C0B0A">Whisoo Studio</div>
      <div style="font-family:'Newsreader',Georgia,serif;font-style:italic;font-size:13px;color:#6E665C;margin:2px 0 6px">One table. Every mind in the room.</div>
      <div style="font-size:12.5px;color:#3D3730">
        <a href="mailto:hello@whisoo.com" style="color:#0C0B0A;text-decoration:none;font-weight:600">hello@whisoo.com</a>
        &nbsp;·&nbsp;
        <a href="https://whisoo.com" style="color:#C4871D;text-decoration:none;font-weight:700">whisoo.com</a>
      </div>
    </td>
  </tr>
</table>`;

function renderBrandKitTab() {
  return `
    <section class="card admin-card sessions-card">
      <div class="card-head">
        <div>
          <h2>Portable AI Agent &amp; Social Media Brand Export</h2>
          <span class="muted small">Drop into Claude, ChatGPT, Midjourney, Canva, or any social-media agent so every post matches Whisoo’s exact identity.</span>
        </div>
        <span class="pill gold">Dual-OO Stage · v1.0</span>
      </div>
      <div class="bk-export-row">
        <button type="button" class="btn primary small" data-bk-copy-url="/brand/WHISOO-AGENT-BRIEF.md">Copy Agent Brief Prompt</button>
        <a class="btn small ghost" href="/brand/WHISOO-AGENT-BRIEF.md" download="WHISOO-AGENT-BRIEF.md">Download Agent Brief (.md)</a>
        <a class="btn small ghost" href="/brand/whisoo-brand.json" download="whisoo-brand-tokens.json">Download Brand Tokens (.json)</a>
        <button type="button" class="btn small ghost" data-bk-copy-url="/brand/whisoo-brand.json">Copy JSON Tokens</button>
        <button type="button" class="btn small ghost" data-bk-copy-css>Copy CSS Variables</button>
      </div>
      <div class="bk-summary-strip">
        <div><span>Tagline</span><b style="font-family:var(--font-editorial);font-style:italic;font-weight:500">“One table. Every mind in the room.”</b></div>
        <div><span>North Star</span><b>Living-room mind-games today → Human × AI Social Arena tomorrow</b></div>
        <div><span>Banned AI Clichés</span><b>No robot heads, circuits, glowing brains, neon purple, or “it’s not X, it’s Y”</b></div>
      </div>
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>Logos &amp; App Icons</h2>
          <span class="muted small">Eclipse Dual-OO (○●) — Public TV Stage + Private Hand · Human Mind + Synthetic Mind</span>
        </div>
        <a class="btn small ghost" href="/favicon.ico" download="whisoo-favicon.ico">Download favicon.ico</a>
      </div>
      <div class="bk-logo-grid">
        ${BRAND_LOGOS.map(
          (l) => `<div class="bk-asset-card">
            <div class="bk-preview ${l.dark ? 'is-dark' : 'is-light'} ${l.wide ? 'is-wide' : ''}">
              <img src="${esc(l.src)}" alt="${esc(l.title)}" data-theme-static />
            </div>
            <div class="bk-asset-meta">
              <b>${esc(l.title)}</b>
              <span>${esc(l.sub)}</span>
            </div>
            <div class="bk-asset-actions">
              <a class="btn small ghost" href="${esc(l.src)}" download>Download</a>
              ${l.copySvg ? `<button type="button" class="btn small ghost" data-bk-copy-url="${esc(l.src)}">Copy SVG</button>` : ''}
            </div>
          </div>`,
        ).join('')}
      </div>
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>Color System (ON-AIR STUDIO)</h2>
          <span class="muted small">Click any swatch to copy its HEX code</span>
        </div>
      </div>
      <div class="bk-color-grid">
        ${BRAND_COLORS.map(
          (c) => `<button type="button" class="bk-swatch" data-bk-copy-text="${esc(c.hex)}" title="Copy ${esc(c.hex)}">
            <div class="bk-swatch-chip" style="background:${esc(c.hex)};color:${c.lightText ? '#F4EFE4' : '#0C0B0A'}">
              <span>${esc(c.hex)}</span>
            </div>
            <div class="bk-swatch-info">
              <b>${esc(c.name)}</b>
              <code>var(${esc(c.css)})</code>
              <small>${esc(c.role)}</small>
            </div>
          </button>`,
        ).join('')}
      </div>
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>Typography System (Studio Eclipse · 100% Free SIL OFL)</h2>
          <span class="muted small">Synced across landing page, Host/TV/Phone screens, and Resend emails</span>
        </div>
        <button type="button" class="btn small ghost" data-bk-copy-fonts>Copy Google Fonts &lt;link&gt;</button>
      </div>
      <div class="bk-type-list">
        <div class="bk-type-row">
          <div class="bk-type-meta">
            <span class="pill gold">01 · Display &amp; Headlines</span>
            <b>Bricolage Grotesque</b>
            <small>Weights 700–800 · wdth 96 (Hero) / wdth 80 (TV Slam)</small>
          </div>
          <div class="bk-type-sample" style="font-family:var(--font-display);font-weight:800;font-size:32px;line-height:1;letter-spacing:-0.025em">Turn any TV into a live game show.</div>
        </div>
        <div class="bk-type-row">
          <div class="bk-type-meta">
            <span class="pill">02 · Editorial &amp; Winning Phrases</span>
            <b>Newsreader Italic</b>
            <small>Weights 400–500 Italic · Quotes, taglines, podium reveals</small>
          </div>
          <div class="bk-type-sample" style="font-family:var(--font-editorial);font-style:italic;font-size:26px;line-height:1.25;color:var(--brass)">“One table. Every mind in the room.”</div>
        </div>
        <div class="bk-type-row">
          <div class="bk-type-meta">
            <span class="pill">03 · UI &amp; Body Copy</span>
            <b>Onest</b>
            <small>Weights 400–700 · Phone controllers, marketing body, emails</small>
          </div>
          <div class="bk-type-sample" style="font-family:var(--font-ui);font-size:15.5px;line-height:1.55;color:#DDD5C7">Friends scan a QR code on the TV and scheme privately from their phones — zero app installs, zero guest accounts, one live scoreboard.</div>
        </div>
        <div class="bk-type-row">
          <div class="bk-type-meta">
            <span class="pill">04 · Telemetry &amp; Clocks</span>
            <b>IBM Plex Mono</b>
            <small>Weights 500–700 · Tabular numerals, clocks, room codes, AGENT badges</small>
          </div>
          <div class="bk-type-sample" style="font-family:var(--font-mono);font-size:16px;font-weight:700;letter-spacing:0.06em;color:var(--brass)">04:32.80 · ROOM GVWZ · CH 01 · AGENT · TURING</div>
        </div>
      </div>
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>50/50 Split-State Game Icons &amp; Human × AI Seat Glyphs</h2>
          <span class="muted small">Chalk 2.5px outline (Public TV) + Solid Brass/Crimson fill (Private Hand / Synthetic Mind)</span>
        </div>
      </div>
      <div class="bk-icon-grid">
        ${BRAND_GAME_ICONS.map(
          (g) => `<div class="bk-ico-card">
            <img src="/icons/games/${esc(g.id)}.svg" alt="${esc(g.label)}" width="48" height="48" />
            <b>${esc(g.label)}</b>
            <div class="bk-ico-btns">
              <a href="/icons/games/${esc(g.id)}.svg" download="whisoo-${esc(g.id)}.svg">SVG</a>
              <button type="button" data-bk-copy-url="/icons/games/${esc(g.id)}.svg">Copy</button>
            </div>
          </div>`,
        ).join('')}
        ${BRAND_SEAT_ICONS.map(
          (s) => `<div class="bk-ico-card is-seat">
            <img src="/icons/seats/${esc(s.id)}.svg" alt="${esc(s.label)}" width="40" height="40" />
            <b>${esc(s.label)}</b>
            <div class="bk-ico-btns">
              <a href="/icons/seats/${esc(s.id)}.svg" download="whisoo-seat-${esc(s.id)}.svg">SVG</a>
              <button type="button" data-bk-copy-url="/icons/seats/${esc(s.id)}.svg">Copy</button>
            </div>
          </div>`,
        ).join('')}
      </div>
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>Stationery, Printable Collateral &amp; Email Signature</h2>
          <span class="muted small">Editable in browser → Print / Save as PDF in Light Stock or Dark Studio edition</span>
        </div>
      </div>
      <div class="bk-export-row" style="margin-bottom:14px">
        <a class="btn primary small" href="/brand/letterhead.html" target="_blank" rel="noopener">Open Studio Letterhead (PDF-Ready) ↗</a>
        <a class="btn small ghost" href="/brand/table-card.html" target="_blank" rel="noopener">Open Host QR Table Card (Printable) ↗</a>
        <button type="button" class="btn small ghost" data-bk-copy-sig>Copy HTML Email Signature</button>
      </div>
      <div class="bk-sig-preview">
        <div class="bk-sig-label">EMAIL SIGNATURE PREVIEW (HELLO@WHISOO.COM)</div>
        <div class="bk-sig-paper">${EMAIL_SIGNATURE_HTML}</div>
      </div>
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>Social Media &amp; Link Preview Templates</h2>
          <span class="muted small">Auto-generated locally via <code>npm run icons</code> ($0, zero design subscriptions)</span>
        </div>
      </div>
      <div class="bk-social-grid">
        ${BRAND_SOCIAL_TEMPLATES.map(
          (t) => `<div class="bk-social-card">
            <div class="bk-social-img"><img src="${esc(t.src)}" alt="${esc(t.title)}" /></div>
            <div class="bk-social-foot">
              <div><b>${esc(t.title)}</b><span>${esc(t.dim)}</span></div>
              <a class="btn small ghost" href="${esc(t.src)}" download="${esc(t.file)}">Download PNG</a>
            </div>
          </div>`,
        ).join('')}
      </div>
    </section>`;
}

function bindBrandKit() {
  document.querySelectorAll('[data-bk-copy-text]').forEach((btn) => {
    btn.addEventListener('click', () => copy(btn.dataset.bkCopyText || ''));
  });
  document.querySelectorAll('[data-bk-copy-url]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      try {
        const res = await fetch(btn.dataset.bkCopyUrl);
        if (!res.ok) throw new Error('fetch failed');
        const txt = await res.text();
        await copy(txt);
      } catch {
        toast('Could not load asset to copy.', 'error');
      }
    });
  });
  document.querySelector('[data-bk-copy-fonts]')?.addEventListener('click', () => copy(GOOGLE_FONTS_EMBED));
  document.querySelector('[data-bk-copy-css]')?.addEventListener('click', () => copy(CSS_TOKENS_SNIPPET));
  document.querySelector('[data-bk-copy-sig]')?.addEventListener('click', () => copy(EMAIL_SIGNATURE_HTML));
}

// ---------------------------------------------------------------------------
// First-Party Website Analytics & Visitor Journeys (/admin#analytics)
// ---------------------------------------------------------------------------

async function loadAnalytics(range = analyticsState.range) {
  analyticsState.range = range;
  analyticsState.loading = true;
  analyticsState.error = '';
  renderKeepScroll();
  const res = await apiGet(base, `/admin/analytics?range=${encodeURIComponent(range)}`);
  analyticsState.loading = false;
  if (!res.ok) {
    analyticsState.error = res.error || 'Could not load analytics.';
  } else {
    analyticsState.data = res.json;
  }
  renderKeepScroll();
}

function fmtDur(sec) {
  const s = Math.max(0, Number(sec) || 0);
  if (s < 60) return `${s}s`;
  const m = Math.floor(s / 60);
  const rem = s % 60;
  return `${m}m ${rem}s`;
}

function stepLabel(st) {
  const ev = st.event;
  if (ev === 'page_view') return st.path || '/';
  if (ev === 'scroll_50') return 'Scrolled 50%';
  if (ev === 'game_select') return `Game: ${st.target || '?'}`;
  if (ev === 'sim_interact') return `Simulator: ${st.target || 'played'}`;
  if (ev === 'demo_open') return 'Opened Demo';
  if (ev === 'trial_open') return 'Opened Free Trial';
  if (ev === 'trial_claimed') return 'Claimed Free Trial';
  if (ev === 'phone_captured') return 'Added Phone';
  if (ev === 'buy_click') return `Clicked Buy (${st.target || 'pass'})`;
  if (ev === 'cta_host') return 'Clicked Host';
  if (ev === 'cta_join') return 'Clicked Join';
  if (ev === 'session_created') return `Hosted Room ${st.target || ''}`.trim();
  if (ev === 'game_finished') return `Finished ${st.target || 'Game'}`;
  if (ev === 'paid_pass_bought') return `Paid (${st.target || 'pass'})`;
  if (ev === 'theme_toggle') return `Theme → ${st.target || ''}`;
  return st.target ? `${ev}: ${st.target}` : ev;
}

function outcomeBadge(outcome) {
  if (outcome === 'paid') return '<span class="pill live">Paid Pass</span>';
  if (outcome === 'played') return '<span class="pill gold">Played Game</span>';
  if (outcome === 'hosted') return '<span class="pill blue">Hosted Room</span>';
  if (outcome === 'trial') return '<span class="pill gold">Claimed Trial</span>';
  return '<span class="pill">Browsing</span>';
}

function renderAnalyticsTab() {
  const a = analyticsState.data;
  const r = analyticsState.range;
  const ranges = [
    ['24h', '24h'],
    ['7d', '7 days'],
    ['30d', '30 days'],
    ['all', 'All time'],
  ];

  const headerBar = `
    <section class="card admin-card sessions-card">
      <div class="card-head">
        <div>
          <h2>Website visits &amp; visitor journeys</h2>
          <span class="muted small">100% first-party SQLite tracking · Zero cookies · Zero ad-blocker loss · Bots filtered</span>
        </div>
        <div class="an-controls">
          <div class="an-range-group" role="group" aria-label="Time range">
            ${ranges
              .map(
                ([val, lbl]) =>
                  `<button type="button" class="btn small ${r === val ? 'primary' : 'ghost'}" data-an-range="${val}">${lbl}</button>`,
              )
              .join('')}
          </div>
          <button type="button" class="btn small ghost" id="an-refresh-btn">↻ Reload</button>
          <a class="btn small ghost" href="${esc(base)}/api/admin/analytics.csv?range=${encodeURIComponent(r)}" download="whisoo-analytics-${esc(r)}.csv">Export CSV</a>
        </div>
      </div>`;

  if (analyticsState.loading && !a) {
    return `${headerBar}<p class="empty-note">Loading website analytics…</p></section>`;
  }
  if (analyticsState.error && !a) {
    return `${headerBar}<p class="empty-note">${esc(analyticsState.error)}</p></section>`;
  }
  if (!a) {
    return `${headerBar}<p class="empty-note">Click Reload to load visitor analytics.</p></section>`;
  }

  const k = a.kpis || {};
  const daily = a.daily || [];
  const maxViews = Math.max(1, ...daily.map((d) => d.pageViews));
  const funnel = a.funnel || [];
  const funnelBase = Math.max(1, funnel[0]?.count || 0);
  const providers = a.providers || [];
  const coh = a.cohorts || null;
  const attrRows = Array.isArray(a.attributionTable) ? a.attributionTable : [];
  const revUsd = ((Number(a.totalRevenueCents || 0)) / 100).toFixed(2);

  return `
    ${headerBar}
      <div class="an-kpi-grid">
        <div class="an-kpi"><span>Page views</span><b>${k.pageViews || 0}</b><small>${esc(r)} window</small></div>
        <div class="an-kpi"><span>Unique visitors</span><b>${k.uniqueVisitors || 0}</b><small>${k.sessions || 0} sessions</small></div>
        <div class="an-kpi"><span>Engaged rate</span><b>${k.engagementRate || 0}%</b><small>${k.engagedSessions || 0} engaged</small></div>
        <div class="an-kpi"><span>Avg journey depth</span><b>${k.avgSteps || 0}</b><small>events / visit</small></div>
        <div class="an-kpi is-gold"><span>Trial claims</span><b>${k.trialClaims || 0}</b><small>${k.roomsCreated || 0} rooms hosted</small></div>
        <div class="an-kpi is-green"><span>Paid passes</span><b>${k.paidPasses || 0}</b><small>$${revUsd} attributed rev</small></div>
      </div>

      ${
        coh
          ? `<div class="an-cohort-card">
              <div class="an-subhead">
                <span>CLOSED-WINDOW COHORT FUNNEL (${esc(coh.windowDays || 14)}-DAY OBSERVATION WINDOW)</span>
                <span class="muted small">Active trials stay labeled pending so rates are never skewed</span>
              </div>
              <div class="an-cohort-grid">
                <div class="an-kpi"><span>Closed cohorts</span><b>${coh.closedTotal}</b><small>${coh.closedActivated} activated (≥4p)</small></div>
                <div class="an-kpi is-gold"><span>Closed activation</span><b>${coh.closedActivationRate == null ? '—' : `${coh.closedActivationRate}%`}</b><small>claimed → ≥4p room</small></div>
                <div class="an-kpi is-green"><span>Closed paid rate</span><b>${coh.closedPaidRate == null ? '—' : `${coh.closedPaidRate}%`}</b><small>${coh.closedPaid} paid of closed</small></div>
                <div class="an-kpi"><span>Pending (open window)</span><b>${coh.pendingTotal}</b><small>${coh.pendingActivated} active · ${coh.pendingPaid} paid so far</small></div>
              </div>
            </div>`
          : ''
      }

      <div class="an-chart-card">
        <div class="an-subhead">
          <span>DAILY PAGE VIEWS &amp; UNIQUE VISITORS</span>
          <span class="muted small">
            First-party SQLite: <b>Active</b>
            ${
              providers.length
                ? ` · External synced: <b>${esc(providers.join(', '))}</b>`
                : a.externalDisabledOnStaging
                  ? ' · External beacons paused on staging'
                  : ' · Optional external (CF/GA4/PostHog): not configured'
            }
          </span>
        </div>
        <div class="an-bars">
          ${daily
            .map((d) => {
              const pctH = Math.max(4, Math.round((d.pageViews / maxViews) * 100));
              const shortDay = d.date.slice(5);
              return `<div class="an-bar-col" title="${esc(d.date)}: ${d.pageViews} views · ${d.visitors} unique visitors">
                <span class="an-bar-val">${d.pageViews || ''}</span>
                <div class="an-bar-track"><div class="an-bar-fill" style="height:${d.pageViews ? pctH : 0}%"></div></div>
                <span class="an-bar-lbl">${esc(shortDay)}</span>
              </div>`;
            })
            .join('')}
        </div>
      </div>
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>End-to-end visitor journey funnel</h2>
          <span class="muted small">Distinct visitor sessions progressing from landing → engagement → trial/host → game → paid</span>
        </div>
      </div>
      <div class="an-funnel-list">
        ${funnel
          .map((st) => {
            const p = funnel[0]?.count ? Math.round((st.count / funnelBase) * 100) : 0;
            return `<div class="an-f-row">
              <span class="an-f-lbl">${esc(st.label)}</span>
              <div class="an-f-track"><div class="an-f-fill" style="width:${st.count ? Math.max(3, p) : 0}%"></div></div>
              <span class="an-f-num"><b>${st.count}</b> <small>${p}%</small></span>
            </div>`;
          })
          .join('')}
      </div>
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>Source &amp; creator revenue attribution</h2>
          <span class="muted small">Grouped by utm_source · utm_campaign · utm_content / ref_code (tied to Gumroad Ping webhooks)</span>
        </div>
        <span class="pill live">Total: $${revUsd}</span>
      </div>
      ${
        attrRows.length
          ? `<div class="an-attr-wrap">
              <table class="an-attr-table">
                <thead>
                  <tr>
                    <th>Source / Campaign</th>
                    <th>Content / Creator / Ref</th>
                    <th>Visitors</th>
                    <th>Claims</th>
                    <th>Rooms</th>
                    <th>Orders</th>
                    <th>Revenue</th>
                  </tr>
                </thead>
                <tbody>
                  ${attrRows
                    .map(
                      (row) => `<tr>
                        <td><b>${esc(row.source)}</b>${row.utmCampaign ? ` <span class="muted small">· ${esc(row.utmCampaign)}</span>` : ''}</td>
                        <td>${row.utmContent ? `<code>${esc(row.utmContent)}</code>` : ''}${row.refCode ? ` <span class="pill">ref:${esc(row.refCode)}</span>` : ''}${!row.utmContent && !row.refCode ? '<span class="muted">—</span>' : ''}</td>
                        <td>${row.visitors || 0}</td>
                        <td>${row.trialClaims || 0}</td>
                        <td>${row.roomsHosted || 0}</td>
                        <td>${row.paidOrders || 0}</td>
                        <td><b>$${((row.revenueCents || 0) / 100).toFixed(2)}</b></td>
                      </tr>`,
                    )
                    .join('')}
                </tbody>
              </table>
            </div>`
          : '<p class="empty-note">No attributed traffic or orders recorded yet.</p>'
      }
    </section>

    <div class="an-break-grid" style="margin-top:14px">
      <section class="card admin-card">
        <div class="card-head"><h2>Top pages</h2></div>
        ${
          (a.topPages || []).length
            ? `<div class="an-table">${a.topPages
                .map((p) => `<div class="an-trow"><code>${esc(p.path)}</code><span><b>${p.views}</b> views · ${p.visitors} uniq</span></div>`)
                .join('')}</div>`
            : '<p class="empty-note">No page views yet in this range.</p>'
        }
      </section>

      <section class="card admin-card">
        <div class="card-head"><h2>Traffic sources &amp; UTMs</h2></div>
        ${
          (a.topSources || []).length
            ? `<div class="an-table">${a.topSources
                .map(
                  (s) =>
                    `<div class="an-trow"><b>${esc(s.source)}</b><span><b>${s.visitors}</b> uniq · ${s.sessions} visits${s.conversions ? ` · <em style="color:var(--brass)">${s.conversions} conv</em>` : ''}</span></div>`,
                )
                .join('')}</div>`
            : '<p class="empty-note">No traffic sources yet.</p>'
        }
      </section>

      <section class="card admin-card">
        <div class="card-head"><h2>Most inspected games</h2></div>
        ${
          (a.topGames || []).length
            ? `<div class="an-table">${a.topGames
                .map((g) => `<div class="an-trow"><b>${esc(g.gameId)}</b><span><b>${g.clicks}</b> clicks</span></div>`)
                .join('')}</div>`
            : '<p class="empty-note">Visitors haven’t clicked game cards yet.</p>'
        }
      </section>

      <section class="card admin-card">
        <div class="card-head"><h2>Devices &amp; theme split</h2></div>
        <div class="an-table">
          ${(a.devices || [])
            .map((d) => `<div class="an-trow"><span>Device: <b>${esc(d.device)}</b></span><span><b>${d.visitors}</b> visitors</span></div>`)
            .join('')}
          ${(a.themes || [])
            .map((t) => `<div class="an-trow"><span>Theme: <b>${esc(t.theme)}</b></span><span><b>${t.visitors}</b> visitors</span></div>`)
            .join('')}
          ${!(a.devices || []).length && !(a.themes || []).length ? '<p class="empty-note">No device data yet.</p>' : ''}
        </div>
      </section>
    </div>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>Recent visitor journeys</h2>
          <span class="muted small">Last 30 anonymous sessions — step-by-step path from first landing to conversion</span>
        </div>
      </div>
      ${
        (a.journeys || []).length
          ? `<div class="an-journeys">
              ${a.journeys
                .map(
                  (j) => `<div class="an-j-card">
                    <div class="an-j-head">
                      ${outcomeBadge(j.outcome)}
                      <span class="pill">${esc(j.source)}${j.utmCampaign ? ` · ${esc(j.utmCampaign)}` : ''}</span>
                      <span class="an-j-meta">${esc(j.device)} · ${esc(j.theme)} · ${esc(fmtDur(j.durationSec))} · ${esc(fmtWhen(j.startedAt))}</span>
                    </div>
                    <div class="an-j-steps">
                      ${(j.steps || [])
                        .map(
                          (st, idx) =>
                            `${idx > 0 ? '<span class="an-j-arrow">→</span>' : ''}<span class="an-j-step is-${esc(st.event)}">${esc(stepLabel(st))}</span>`,
                        )
                        .join('')}
                    </div>
                  </div>`,
                )
                .join('')}
            </div>`
          : '<p class="empty-note">No visitor journeys recorded yet. Open whisoo.com in a tab to see live paths appear immediately.</p>'
      }
    </section>

    <section class="card admin-card sessions-card" style="margin-top:14px">
      <div class="card-head">
        <div>
          <h2>Optional external analytics (0 code changes)</h2>
          <span class="muted small">First-party analytics above is always active. Add any key below via <code>sudo whisoo env</code> + <code>sudo whisoo restart</code> if you also want external dashboards:</span>
        </div>
      </div>
      <div class="an-ext-grid">
        <div><b>Cloudflare Web Analytics (Free)</b><code>CF_BEACON_TOKEN=...</code></div>
        <div><b>PostHog (1M free events + replays)</b><code>POSTHOG_KEY=phc_...</code></div>
        <div><b>Google Analytics 4</b><code>GA4_MEASUREMENT_ID=G-...</code></div>
        <div><b>Plausible / Umami</b><code>PLAUSIBLE_DOMAIN=whisoo.com</code></div>
      </div>
    </section>`;
}

function bindAnalytics() {
  if (adminTab === 'analytics' && !analyticsState.data && !analyticsState.loading) {
    loadAnalytics(analyticsState.range);
  }
  document.querySelectorAll('[data-an-range]').forEach((btn) => {
    btn.addEventListener('click', () => loadAnalytics(btn.dataset.anRange));
  });
  document.getElementById('an-refresh-btn')?.addEventListener('click', () => loadAnalytics(analyticsState.range));
}
