// Platform admin console: session creation keys (UUIDs), platform settings,
// sessions across games, global users & points, and the game registry.
import { detectBase, apiGet, apiPost } from '/js/shared/conn.js';
import { esc } from '/js/shared/util.js';

const app = document.getElementById('dash-app');
const toastRoot = document.getElementById('toast-root');

let base = '';
let view = 'loading'; // loading | login | overview
let data = null;
let loginError = '';
let loginKey = '';
let busy = false;
let refreshTimer = null;
// Remember the test-bench form so the 6s overview refresh never wipes a selection.
let benchForm = { gameId: '', bots: null, botSpeed: 'normal' };

boot();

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

function botOptions(min, max, pick) {
  const lo = Math.max(1, Number(min) || 1);
  const hi = Math.max(lo, Number(max) || lo);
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

function startRefresh() {
  stopRefresh();
  refreshTimer = setInterval(async () => {
    if (view !== 'overview' || busy) return;
    // Don't re-render underneath an admin who is using the test-bench form.
    const active = document.activeElement;
    if (active && active.closest && active.closest('.test-bench')) return;
    const res = await apiGet(base, '/admin/overview');
    if (res.ok) {
      data = res.json;
      if (view === 'overview') render();
    } else if (res.status === 401) {
      view = 'login';
      data = null;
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

async function act(action, { confirmText = '', okMessage = '' } = {}) {
  if (busy) return { ok: false };
  if (confirmText && !window.confirm(confirmText)) return { ok: false };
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
    render();
  } else if (res.status === 401) {
    view = 'login';
    data = null;
    stopRefresh();
    render();
  }
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function render() {
  if (view === 'loading') {
    app.innerHTML = `<div class="auth-wrap"><div class="auth-head"><div class="eyebrow">FRIENDSHIP GAMES</div><h1>Loading…</h1></div></div>`;
    return;
  }
  if (view === 'login') renderLogin();
  else renderOverview();
}

function renderLogin() {
  app.innerHTML = `
    <div class="auth-wrap">
      <header class="auth-head">
        <div class="eyebrow">FRIENDSHIP GAMES · ADMIN</div>
        <h1>Admin <em>console</em></h1>
        <p>Generate session creation keys, manage sessions, and adjust global player points.</p>
      </header>
      <form id="admin-login" class="card auth-card" autocomplete="off">
        <label class="field">Admin key
          <input id="admin-key" type="password" placeholder="ADMIN_KEY" value="${esc(loginKey)}" required>
        </label>
        <p id="login-error" class="form-error" ${loginError ? '' : 'hidden'}>${esc(loginError)}</p>
        <button class="btn primary big block" type="submit">Log in</button>
        <p class="hint">Set <code>ADMIN_KEY</code> in the environment. Locally, the default development key is <code>dev-admin</code>.</p>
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

function renderOverview() {
  const d = data;
  const sessions = d.sessions || [];
  const sessionById = Object.fromEntries(sessions.map((s) => [s.id, s]));
  const benchGames = (d.games || []).filter((g) => g.bots);
  const firstBench = benchGames[0] || null;
  const benchSelGame = benchGames.find((g) => g.id === benchForm.gameId) || firstBench;
  const testRooms = sessions.filter((s) => s.status === 'open' && s.sandbox);
  const gameTitle = (id) => (d.games || []).find((g) => g.id === id)?.title || id;
  app.innerHTML = `
    <div class="dash-wrap">
      <header class="d-top">
        <div class="d-brand">
          <span class="d-mark">⚙</span>
          <div><div class="eyebrow">PLATFORM ADMIN</div><h1>Admin console</h1></div>
        </div>
        <div class="d-top-actions">
          <span class="pill">${esc(d.stats.openSessions)} open session${d.stats.openSessions === 1 ? '' : 's'}</span>
          <button class="btn ghost small" id="refresh-btn">↻ Refresh</button>
          <button class="btn ghost small" id="logout-btn">Log out</button>
        </div>
      </header>

      <div class="stat-row">
        <div class="stat-box"><span>Global users</span><b>${d.stats.users}</b></div>
        <div class="stat-box"><span>Open sessions</span><b>${d.stats.openSessions}</b></div>
        <div class="stat-box"><span>Games played</span><b>${d.stats.totalGamesPlayed}</b></div>
        <div class="stat-box"><span>Total points in circulation</span><b>${d.stats.totalPoints}</b></div>
      </div>

      <div class="admin-grid">
        <div class="col">
          <section class="card test-bench">
            <div class="card-head"><h2>Game test bench</h2><span class="pill gold">No extra phones</span></div>
            <p class="hint" style="margin-top:0;margin-bottom:10px">Spin up a sandbox game night filled with bots. Open the TV screen and press <b>Start game</b>: bots draw and then take their turns one at a time so you can follow along, and every round waits for you to press <b>Start round</b>. Open <b>Phone join</b> on one device to play alongside the bots (a phone seat is a real profile; bots are throwaway).</p>
            ${
              firstBench
                ? `<form id="test-form" class="inline-form" autocomplete="off">
                    <label class="field" style="min-width:150px">Game
                      <select id="test-game">
                        ${benchGames.map((g) => `<option value="${esc(g.id)}" data-min="${g.minPlayers}" data-max="${g.maxPlayers}" ${benchSelGame && g.id === benchSelGame.id ? 'selected' : ''}>${esc(g.title)}</option>`).join('')}
                      </select>
                    </label>
                    <label class="field" style="max-width:120px">Bots
                      <select id="test-bots">${botOptions(benchSelGame.minPlayers, benchSelGame.maxPlayers, benchForm.bots ?? benchSelGame.minPlayers)}</select>
                    </label>
                    <label class="field" style="max-width:190px">Bot speed
                      <select id="test-speed">
                        <option value="normal" ${benchForm.botSpeed !== 'fast' ? 'selected' : ''}>Watchable · slow turns</option>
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
                              <button class="btn small ghost" data-test-host="${esc(s.id)}">Host dashboard ↗</button>
                              <a class="btn small ghost" href="/tv?code=${esc(s.code)}" target="_blank" rel="noopener">TV screen ↗</a>
                              <a class="btn small ghost" href="/play?session=${esc(s.code)}" target="_blank" rel="noopener">Phone join ↗</a>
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
            <p class="hint">Test rooms are sandbox sessions: bots never appear on the leaderboard, in the users list or in platform stats, and their throwaway profiles are removed when the room is closed. A phone that joins a seat is a normal player profile (kept after the room closes).</p>
          </section>

          <section class="card">
            <div class="card-head"><h2>Session creation keys</h2><span class="muted small">UUIDs that authorise creating a session</span></div>
            <form id="keys-form" class="inline-form" style="margin-bottom:10px">
              <label class="field">Label (optional)<input id="key-label" maxlength="60" placeholder="e.g. Friday night"></label>
              <label class="field" style="max-width:90px">How many<input id="key-count" type="number" min="1" max="20" value="1"></label>
              <button class="btn primary small" type="submit">Generate</button>
            </form>
            <p class="hint" style="margin:0 0 10px">Send a key to a host — they create a session at <code>/host?key=UUID</code>. Each key works once and can be revoked before use.</p>
            <div class="key-list">
              ${
                d.keys.length
                  ? d.keys
                      .map((k) => {
                        const usedSession = k.usedBySessionId ? sessionById[k.usedBySessionId] : null;
                        const status = k.revokedAt
                          ? '<span class="pill red">Revoked</span>'
                          : k.usedAt
                            ? `<span class="pill live">Used${usedSession ? ` · ${esc(usedSession.name)}` : ''}</span>`
                            : '<span class="pill gold">Unused</span>';
                        return `<div class="key-row ${k.revokedAt ? 'revoked' : k.usedAt ? 'used' : ''}">
                          <span class="key-id">${esc(k.id)}</span>
                          ${status}
                          ${!k.usedAt && !k.revokedAt ? `<button class="btn small ghost" data-copy="${esc(k.id)}">Copy</button><button class="btn small ghost" data-revoke-key="${esc(k.id)}">Revoke</button>` : ''}
                          <span class="key-meta">${esc(k.label || 'No label')} · created ${esc(fmtWhen(k.createdAt))}${k.usedAt ? ` · used ${esc(fmtWhen(k.usedAt))}` : ''}${k.revokedAt ? ` · revoked ${esc(fmtWhen(k.revokedAt))}` : ''}</span>
                        </div>`;
                      })
                      .join('')
                  : '<p class="empty-note">No keys yet. Generate one and give it to your first host.</p>'
              }
            </div>
          </section>

          <section class="card">
            <div class="card-head"><h2>Platform settings</h2></div>
            <form id="settings-form" class="inline-form">
              <label class="field">Default starting points (new players when a session doesn't override)
                <input id="default-points" type="number" min="0" step="1" value="${d.settings.defaultStartingPoints}">
              </label>
              <button class="btn primary small" type="submit">Save</button>
            </form>
            <p class="hint">Hosts can override starting points per session when creating it. Existing players keep their balance.</p>
          </section>

          <section class="card">
            <div class="card-head"><h2>Games</h2><span class="muted small">available on this server</span></div>
            <div class="games-list">
              ${d.games
                .map((g) => `<div class="game-row"><div><b>${esc(g.title)}</b><br><span>${esc(g.tagline || '')}</span></div><div><span>${esc(g.playersLabel || `${g.minPlayers}–${g.maxPlayers} players`)} · ${esc(g.durationLabel || '')}${g.bots ? ' · bots ✓' : ''}</span></div></div>`)
                .join('')}
            </div>
            <p class="hint">Every game shares this server, the session system, and the global player points.</p>
          </section>
        </div>

        <div class="col">
          <section class="card">
            <div class="card-head"><h2>Sessions</h2><span class="muted small">${sessions.length} total</span></div>
            <div class="row-list">
              ${
                sessions.length
                  ? sessions
                      .map((s) => {
                        const pill = s.status !== 'open' ? '<span class="pill">Closed</span>' : s.activeGame ? (s.activeGame.phase === 'ended' ? `<span class="pill">Game over · ${esc(s.activeGame.title)}${s.activeGame.round ? ' R' + s.activeGame.round : ''}</span>` : `<span class="pill live">Playing · ${esc(s.activeGame.title)} · ${esc(s.activeGame.phase)}${s.activeGame.round ? ' R' + s.activeGame.round : ''}</span>`) : '<span class="pill gold">Open · waiting</span>';
                        return `<div class="data-row">
                          <div class="dr-top">
                            <span class="dr-title">${esc(s.name)}</span>
                            <span class="pill blue">${esc(s.code)}</span>
                            ${s.sandbox ? '<span class="pill">Test room</span>' : ''}
                            ${pill}
                            <span class="dr-actions">
                              ${s.status === 'open' ? `<button class="btn small ghost" data-close-session="${esc(s.id)}">Close</button>` : ''}
                              <button class="btn small ghost" data-delete-session="${esc(s.id)}">Delete</button>
                            </span>
                          </div>
                          <span class="dr-sub">Host: ${esc(s.hostName)} · ${s.memberCount} member${s.memberCount === 1 ? '' : 's'} · starting ${s.startingPoints} pts · created ${esc(fmtWhen(s.createdAt))}${s.lastGame ? ` · ${esc(lastGameLabel(s.lastGame))}` : ''}</span>
                        </div>`;
                      })
                      .join('')
                  : '<p class="empty-note">No sessions yet.</p>'
              }
            </div>
          </section>

          <section class="card">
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
          </section>
        </div>
      </div>
    </div>`;

  bindOverview();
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

  app.querySelectorAll('[data-copy]').forEach((btn) => btn.addEventListener('click', () => copy(btn.dataset.copy)));

  // ---- Game test bench ----
  const testGameSel = document.getElementById('test-game');
  const testBotsSel = document.getElementById('test-bots');
  if (testGameSel && testBotsSel) {
    testGameSel.addEventListener('change', () => {
      const opt = testGameSel.selectedOptions[0];
      const min = Number(opt?.dataset.min) || 1;
      const max = Number(opt?.dataset.max) || min;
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
  app.querySelectorAll('[data-test-host]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      const res = await apiPost(base, '/admin/action', { type: 'testHostCookie', sessionId: btn.dataset.testHost });
      busy = false;
      if (!res.ok) {
        toast(res.error || 'Could not open the host dashboard.', 'error');
        return;
      }
      window.location.href = '/host';
    });
  });

  app.querySelectorAll('[data-revoke-key]').forEach((btn) => {
    btn.addEventListener('click', () => act({ type: 'revokeKey', keyId: btn.dataset.revokeKey }, { okMessage: 'Key revoked.' }));
  });

  const keysForm = document.getElementById('keys-form');
  keysForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const label = document.getElementById('key-label').value.trim();
    const count = Math.max(1, Math.min(20, Number(document.getElementById('key-count').value) || 1));
    await act({ type: 'createKeys', label, count }, { okMessage: `Generated ${count} key${count === 1 ? '' : 's'}.` });
  });

  const settingsForm = document.getElementById('settings-form');
  settingsForm.addEventListener('submit', async (e) => {
    e.preventDefault();
    const v = Number(document.getElementById('default-points').value);
    if (!Number.isFinite(v) || v < 0) {
      toast('Enter a non-negative number.', 'error');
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
}
