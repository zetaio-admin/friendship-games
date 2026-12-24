// The Virus Game — TV screen UI. 100% public info: join lobby with rules slides,
// the dramatic card draw, live dashboard, round-transition reveals, and the final reveal.
import {
  ROLE_META, ROLE_CARDS, roleName, roleTableForClient, tvSlides, tvEventLine, eventSummary,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';

let root = null;
let ctx = null;
let sound = null;
let stage = null;
let revealEl = null;
let rulesEl = null;
let hintEl = null;
let cornerEl = null;

let payload = null;
let skew = 0;
let phase = null;
let sceneName = 'none';
let joinUrl = '';
let prevNames = new Set();
let lobbyRendered = false;

let slideIndex = 0;
let slideTimer = null;

let prevDrawn = new Set();
let newlyDrawn = new Set();
let dealStarted = false;

let eventsInit = false;
let lastEventId = 0;
let queue = [];
let queueRunning = false;
let showingResult = false;
let waitResolve = null;

let rulesOpen = false;
let rulesIndex = 0;

let lastTickSec = null;
let tickTimer = null;
let stopParticles = null;
let keyHandler = null;
let unlockHandler = null;

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c.sound;
  resetAll();
  root.innerHTML = `
    <canvas class="tv-bg" aria-hidden="true"></canvas>
    <div class="tv-stage" id="tv-stage"></div>
    <div class="tv-reveal" id="tv-reveal" aria-live="polite"></div>
    <div class="tv-rules-overlay" id="tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-tv-btn="sound" title="Mute / unmute (M)">🔊</button>
      <button type="button" data-tv-btn="rules" title="Rules (R)">?</button>
      <button type="button" data-tv-btn="fullscreen" title="Fullscreen (F)">⛶</button>
      <button type="button" data-tv-btn="close" title="Close room and pick another game" class="tv-close-btn">✕</button>
    </div>
    <div class="tv-sound-hint" id="tv-sound-hint">🔊 Click anywhere to enable sound</div>`;
  stage = root.querySelector('#tv-stage');
  revealEl = root.querySelector('#tv-reveal');
  rulesEl = root.querySelector('#tv-rules');
  hintEl = root.querySelector('#tv-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  stopParticles = initParticles(root.querySelector('.tv-bg'));
  tickTimer = setInterval(tick, 150);

  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-tv-btn]');
    if (!btn) return;
    const action = btn.dataset.tvBtn;
    if (sound.ctx) sound.playClick();
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
    else if (action === 'close') {
      if (phase === 'lobby' && window.confirm('Close this room and go back to the game picker?')) ctx.closeRoom();
    }
  });

  revealEl.addEventListener('click', () => {
    if (waitResolve) waitResolve();
  });

  unlockHandler = () => {
    sound.unlock();
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound.ctx) {
    sound.unlock();
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetAll() {
  payload = null;
  skew = 0;
  phase = null;
  sceneName = 'none';
  joinUrl = '';
  prevNames = new Set();
  lobbyRendered = false;
  slideIndex = 0;
  slideTimer = null;
  prevDrawn = new Set();
  newlyDrawn = new Set();
  dealStarted = false;
  eventsInit = false;
  lastEventId = 0;
  queue = [];
  queueRunning = false;
  showingResult = false;
  waitResolve = null;
  rulesOpen = false;
  rulesIndex = 0;
  lastTickSec = null;
}

function unmount() {
  cancelReveal();
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  stopSlides();
  if (stopParticles) stopParticles();
  stopParticles = null;
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  keyHandler = null;
  unlockHandler = null;
  if (sound) sound.scene('none');
  root = null;
  stage = null;
  revealEl = null;
  rulesEl = null;
  hintEl = null;
  cornerEl = null;
  ctx = null;
  sound = null;
  payload = null;
}

// ---------------------------------------------------------------------------
// State updates
// ---------------------------------------------------------------------------

function update(p) {
  if (!root) return;
  payload = p;
  skew = p.serverNow - Date.now();
  const room = p.room;
  const view = p.view;

  if (room.phase === 'lobby') {
    const names = new Set(room.players.map((x) => x.name));
    if (phase !== 'lobby') {
      cancelReveal();
      queue = [];
      queueRunning = false;
      hideReveal();
      showingResult = false;
      eventsInit = false;
      lastEventId = 0;
      prevDrawn = new Set();
      dealStarted = false;
      phase = 'lobby';
      closeRules();
      joinUrl = computeJoinUrl(room);
      slideIndex = 0;
      prevNames = names;
      lobbyRendered = false;
      swapScene('lobby');
      setCloseVisible(true);
      renderLobby();
      startSlides();
    } else {
      joinUrl = computeJoinUrl(room);
      if (lobbyRendered) {
        let joined = 0;
        for (const n of names) if (!prevNames.has(n)) joined++;
        for (let i = 0; i < joined; i++) sound.playJoin();
      }
      prevNames = names;
      renderLobby();
    }
    lobbyRendered = true;
    return;
  }

  if (room.phase === 'dealing') {
    const drawnNames = new Set(room.players.filter((x) => x.drawn).map((x) => x.name));
    if (phase !== 'dealing') {
      stopSlides();
      closeRules();
      hideReveal();
      cancelReveal();
      queue = [];
      queueRunning = false;
      showingResult = false;
      eventsInit = false;
      phase = 'dealing';
      joinUrl = '';
      prevDrawn = new Set(drawnNames);
      newlyDrawn = new Set();
      dealStarted = true;
      setCloseVisible(false);
      swapScene('deal');
      renderDealing(room, newlyDrawn);
      return;
    }
    newlyDrawn = new Set([...drawnNames].filter((n) => !prevDrawn.has(n)));
    for (const n of newlyDrawn) sound.playDraw();
    if (drawnNames.size === room.players.length && prevDrawn.size < room.players.length) sound.playAllDrawn();
    prevDrawn = drawnNames;
    renderDealing(room, newlyDrawn);
    return;
  }

  // playing / ended
  const events = view?.events || [];
  if (phase !== 'playing' && phase !== 'ended') {
    const fromDeal = phase === 'dealing';
    stopSlides();
    closeRules();
    cancelReveal();
    queue = [];
    queueRunning = false;
    showingResult = false;
    setCloseVisible(false);
    phase = room.phase;
    if (fromDeal) {
      eventsInit = true;
      lastEventId = 0;
      swapScene('game');
      renderDashboard();
    } else {
      // Direct entry (TV refreshed mid-game): skip historical reveal animations.
      eventsInit = true;
      lastEventId = events.reduce((m, e) => Math.max(m, e.id), 0);
      if (view?.phase === 'ended') {
        showResult(false);
      } else {
        swapScene('game');
        renderDashboard();
      }
    }
  } else {
    phase = room.phase;
  }

  if (!eventsInit) {
    eventsInit = true;
    lastEventId = 0;
  }
  const fresh = events.filter((e) => e.id > lastEventId);
  if (fresh.length) {
    lastEventId = Math.max(...fresh.map((e) => e.id));
    queue.push(...fresh);
  }
  if (!queueRunning && !showingResult) renderDashboard();
  if (queue.length && !queueRunning) {
    processQueue();
  } else if (room.phase === 'ended' && !queueRunning && !showingResult) {
    showResult(true);
  }
}

function swapScene(name) {
  if (sceneName === name) return;
  sceneName = name;
  if (sound) sound.scene(name);
}

function setCloseVisible(show) {
  if (!cornerEl) return;
  const btn = cornerEl.querySelector('.tv-close-btn');
  if (btn) btn.hidden = !show;
}

function computeJoinUrl(room) {
  const code = room.code;
  if (room.publicUrl) return `${room.publicUrl.replace(/\/$/, '')}/?room=${code}`;
  const h = location.hostname;
  if (h && h !== 'localhost' && h !== '127.0.0.1' && h !== '::1' && h !== '[::1]') {
    return `${location.origin}/?room=${code}`;
  }
  if (room.joinUrls && room.joinUrls.length) return room.joinUrls[0];
  return `${location.origin}/?room=${code}`;
}

// ---------------------------------------------------------------------------
// Lobby
// ---------------------------------------------------------------------------

function renderLobby() {
  if (!payload || !stage) return;
  const room = payload.room;
  const n = room.playerCount;
  const list = room.players;
  stage.innerHTML = `
    <div class="lobby-tv">
      <header class="ltv-head">
        <div class="ltv-brand">
          <span class="ltv-emblem">☠</span>
          <div>
            <div class="eyebrow">THE DEVIL'S PLAN · PARTY EDITION</div>
            <h1>${esc(room.gameTitle || 'The Virus Game')}</h1>
          </div>
        </div>
        <div class="ltv-count"><b>${n}</b><span>players joined</span><em>${room.minPlayers}–${room.maxPlayers} supported</em></div>
      </header>
      <div class="ltv-grid">
        <section class="ltv-join">
          <div class="ltv-kicker">JOIN THE ROOM</div>
          <div class="ltv-code" aria-label="Room code ${esc(room.code)}">${esc(room.code)}</div>
          <div class="ltv-qr"><img src="${esc(ctx.apiBase)}/api/qr?data=${encodeURIComponent(joinUrl)}&size=320" alt="QR code to join the room"></div>
          <div class="ltv-url">${esc(joinUrl.replace(/^https?:\/\//, ''))}</div>
          <ol class="ltv-steps">
            <li>Put your phone on the same Wi-Fi</li>
            <li>Scan the QR code — or open the URL</li>
            <li>Enter your name. The host starts the game.</li>
          </ol>
          <div class="ltv-players">
            ${
              list.length
                ? list
                    .map(
                      (p, i) =>
                        `<span class="ltv-player ${p.isHost ? 'host' : ''}"><i>${i + 1}</i>${esc(p.name)}${p.isHost ? ' <small>host</small>' : ''}</span>`,
                    )
                    .join('')
                : '<span class="ltv-waiting">Waiting for players to join…</span>'
            }
          </div>
          <div class="ltv-status">${
            n < room.minPlayers
              ? `Waiting for ${room.minPlayers - n} more player${room.minPlayers - n === 1 ? '' : 's'} — the host can start at ${room.minPlayers}`
              : n >= room.maxPlayers
                ? 'Room is full! The host can start the game.'
                : `${n} players ready — the host can start now, or wait for more (max ${room.maxPlayers})`
          }</div>
        </section>
        <section class="ltv-slides" id="ltv-slide-box"></section>
      </div>
    </div>`;
  updateSlideBox();
}

function startSlides() {
  stopSlides();
  if (phase !== 'lobby' || rulesOpen) return;
  slideTimer = setInterval(() => {
    if (phase !== 'lobby' || rulesOpen) return;
    slideIndex++;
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
  const box = stage?.querySelector('#ltv-slide-box');
  if (!box || !payload) return;
  const slides = tvSlides(roleTableForClient(payload.room.playerCount));
  const len = slides.length;
  slideIndex = ((slideIndex % len) + len) % len;
  const s = slides[slideIndex];
  box.innerHTML = `
    <div class="slide-card" style="--slide-accent:${slideAccent(slideIndex)}">
      <div class="slide-top">
        <div class="slide-kicker">${esc(s.kicker)}</div>
        <div class="slide-num">${slideIndex + 1} / ${len}</div>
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

// ---------------------------------------------------------------------------
// Dealing (the draw)
// ---------------------------------------------------------------------------

function renderDealing(room, newly) {
  if (!stage) return;
  const players = room.players;
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  stage.innerHTML = `
    <div class="deal-tv">
      <div class="deal-tv-head">
        <div class="eyebrow">THE VIRUS GAME</div>
        <h1>THE DRAW</h1>
        <p>Everyone — tap the card on your phone. Your number and secret character appear only on your own screen.</p>
      </div>
      <div class="deal-tv-grid" style="--cols:${Math.min(6, Math.max(4, Math.ceil(total / 2)))}">
        ${players
          .map(
            (p) => `
          <div class="dt-card ${p.drawn ? 'drawn' : ''} ${newly.has(p.name) ? 'just' : ''}">
            <div class="dt-back"><span class="dt-mark">${p.drawn ? '✦' : '☠'}</span></div>
            <div class="dt-name">${esc(p.name)}</div>
            <div class="dt-status">${p.drawn ? 'card drawn' : 'drawing…'}</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="deal-tv-foot ${all ? 'all' : ''}">
        <b>${drawn}</b> of ${total} drawn
        <span>${all ? '— all cards drawn! Waiting for the host to begin Round 1' : '— waiting for every player to tap their card'}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Dashboard
// ---------------------------------------------------------------------------

function cureDots(progress) {
  return `<span class="cure-dot ${progress >= 1 ? 'on' : ''}"></span><span class="cure-dot ${progress >= 2 ? 'on' : ''}"></span>`;
}

function dashboardHTML() {
  const v = payload?.view;
  if (!v || v.phase === 'dealing') return '';
  const t = v.timer || {};
  const cur = v.current || {};
  const roster = v.players
    .slice()
    .sort((a, b) => a.number - b.number)
    .map((p) => {
      if (p.alive) {
        return `<div class="dash-player alive">
          <span class="dp-num">${p.number}</span>
          <span class="dp-name">${esc(p.name)}</span>
          <span class="dp-alive">alive</span>
        </div>`;
      }
      const m = ROLE_META[p.role] || ROLE_META.citizen;
      return `<div class="dash-player dead" style="--rc:${m.color}">
        <span class="dp-num">${p.number}</span>
        <span class="dp-name">${esc(p.name)}</span>
        <span class="dp-role">${m.icon}<b>${esc(roleName(p.role))}</b></span>
      </div>`;
    })
    .join('');
  const feed = (v.events || [])
    .slice(-6)
    .reverse()
    .map((ev) => {
      const line = tvEventLine(ev);
      return `<div class="dash-feed-item ${line.tone}">
        <span class="dfi-round">${ev.round ? 'R' + ev.round : '•'}</span>
        <span class="dfi-text">${esc(line.text)}</span>
      </div>`;
    })
    .join('');

  return `
    <div class="dash ${t.paused ? 'paused' : ''}">
      <header class="dash-top">
        <div class="dash-brand">
          <span class="db-mark">☠</span>
          <div><div class="db-title">THE VIRUS GAME</div><div class="db-sub">Room ${esc(payload.room.code)} · ${payload.room.playerCount} players</div></div>
        </div>
        <div class="dash-round"><span class="dr-label">ROUND</span><span class="dr-num">${v.round}</span></div>
        <div class="dash-timer ${t.paused ? 'paused' : ''}">
          <div class="dt-time" ${timerAttrs(t, v.roundMs, skew)}>--:--</div>
          <div class="dt-label">${t.paused ? '⏸ PAUSED' : 'TIME REMAINING'}</div>
        </div>
      </header>
      <div class="dash-grid">
        <section class="dash-left">
          <div class="dash-stats">
            <div class="stat-tile">
              <span class="st-label">Alive</span>
              <b class="st-value">${cur.aliveCount ?? '—'}</b>
            </div>
            <div class="stat-tile red">
              <span class="st-label">Infected <em>last announced</em></span>
              <b class="st-value">${cur.infectedCount == null ? '—' : cur.infectedCount}</b>
            </div>
            <div class="stat-tile green">
              <span class="st-label">Cure research</span>
              <b class="st-value"><span class="cure-dots">${cureDots(cur.cureProgress || 0)}</span> ${cur.cureProgress || 0}/2</b>
            </div>
          </div>
          <div class="dash-feed">
            <div class="dash-sec-head"><h3>Announcements</h3><span>official truth from the TV</span></div>
            <div class="dash-feed-list">${feed || '<div class="dash-empty">The game is about to begin…</div>'}</div>
          </div>
        </section>
        <section class="dash-right">
          <div class="dash-sec-head"><h3>The players</h3><span>numbers are public · roles revealed on death</span></div>
          <div class="dash-roster">${roster}</div>
        </section>
      </div>
      <footer class="dash-foot">
        <span>No chat in the app — whisper in person.</span>
        <span>Infected in round R dies at the start of round R + 2.</span>
        <span>Antibody status is never announced.</span>
        <span class="dash-keys"><kbd>R</kbd> rules · <kbd>M</kbd> mute · <kbd>F</kbd> fullscreen</span>
      </footer>
    </div>`;
}

function renderDashboard() {
  if (!stage || !payload) return;
  const v = payload.view;
  if (!v || v.phase === 'dealing') return;
  stage.innerHTML = dashboardHTML();
  tickCountdowns(stage, skew);
}

// ---------------------------------------------------------------------------
// Reveal queue (round transitions & eliminations)
// ---------------------------------------------------------------------------

function showReveal(html) {
  if (!revealEl) return;
  revealEl.className = 'tv-reveal show';
  revealEl.innerHTML = `<div class="rv-wrap">${html}<div class="rv-skip">Click / press Space to continue</div></div>`;
}

function hideReveal() {
  if (!revealEl) return;
  revealEl.className = 'tv-reveal';
  revealEl.innerHTML = '';
}

function wait(ms) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      if (waitResolve === done) waitResolve = null;
      resolve();
    };
    const timer = setTimeout(done, ms);
    waitResolve = done;
  });
}

function cancelReveal() {
  if (waitResolve) waitResolve();
  waitResolve = null;
}

async function processQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (queue.length) {
      if (!root || !payload) break;
      const ev = queue.shift();
      await handleEvent(ev);
    }
  } catch (err) {
    console.error('[tv] reveal failed', err);
  } finally {
    queueRunning = false;
  }
  if (!root || !payload) return;
  if (payload.room?.phase === 'ended') {
    if (!showingResult) showResult(true);
  } else {
    hideReveal();
    renderDashboard();
    if (phase === 'playing') swapScene('game');
  }
}

async function handleEvent(ev) {
  lastTickSec = null;
  if (ev.type === 'round_started') {
    sound.playRoundStart();
    showReveal(roundBannerCard(ev.round));
    if (ev.round === 1) {
      await wait(1900);
      showReveal(roundOneCard());
      await wait(1900);
      return;
    }
    await wait(1700);
    showReveal(cureCard(ev));
    sound.playCure(ev.progressed, ev.completed);
    await wait(ev.completed ? 2700 : 2000);
    if (ev.completed) return;
    if (ev.virusDeaths && ev.virusDeaths.length) {
      for (const d of ev.virusDeaths) {
        showReveal(deathCard(d, 'virus'));
        sound.playDeath('virus');
        await wait(3200);
      }
    } else {
      showReveal(`<div class="rv-card rv-quiet"><div class="rv-kicker">THE VIRUS</div><div class="rv-line">No one died from the virus this round.</div></div>`);
      await wait(1100);
    }
    showReveal(infectedCard(ev.infectedCount));
    sound.playInfected(ev.infectedCount);
    await wait(1900);
    return;
  }
  if (ev.type === 'death') {
    for (const d of ev.deaths || []) {
      showReveal(deathCard(d, 'shot'));
      sound.playDeath('shot');
      await wait(3300);
    }
    return;
  }
  if (ev.type === 'game_over') {
    await wait(500);
  }
}

// --- reveal cards -----------------------------------------------------------

function roundBannerCard(round) {
  return `<div class="rv-card rv-round">
    <div class="rv-small">ROUND</div>
    <div class="rv-mega">${round}</div>
    <div class="rv-sub">${round === 1 ? 'The game begins' : 'A new round begins'}</div>
  </div>`;
}

function roundOneCard() {
  return `<div class="rv-card rv-round1">
    <div class="rv-kicker">ROUND 1 · THE GAME HAS BEGUN</div>
    <div class="rv-line">Read your secret role card on your phone.</div>
    <div class="rv-line dim">No chat in the app — whisper in person. First TV announcement comes when Round 2 begins.</div>
  </div>`;
}

function cureCard(ev) {
  const p = ev.cureProgress || 0;
  const dots = `<span class="rv-pip ${p >= 1 ? 'on' : ''}"></span><span class="rv-pip ${p >= 2 ? 'on' : ''}"></span>`;
  if (ev.completed) {
    return `<div class="rv-card rv-cure complete">
      <div class="rv-kicker">CURE RESEARCH</div>
      <div class="rv-big green">CURE DEVELOPED</div>
      <div class="rv-sub">The Citizens win!</div>
    </div>`;
  }
  if (ev.progressed) {
    return `<div class="rv-card rv-cure good">
      <div class="rv-kicker">CURE RESEARCH</div>
      <div class="rv-big">PROGRESS MADE</div>
      <div class="rv-pips">${dots}</div>
      <div class="rv-sub">${p} of 2 successful missions</div>
    </div>`;
  }
  return `<div class="rv-card rv-cure none">
    <div class="rv-kicker">CURE RESEARCH</div>
    <div class="rv-big muted">NO PROGRESS</div>
    <div class="rv-pips">${dots}</div>
    <div class="rv-sub">${p} of 2 successful missions</div>
  </div>`;
}

function deathCard(d, kind) {
  const m = ROLE_META[d.role] || ROLE_META.citizen;
  return `<div class="rv-card rv-death" style="--rc:${m.color}">
    <div class="rv-kicker">${kind === 'virus' ? 'DIED FROM THE VIRUS' : 'ELIMINATED'}</div>
    <div class="rv-death-name"><span class="rv-death-num">#${d.number}</span>${esc(d.name)}</div>
    <div class="rv-death-role"><span class="rv-role-ico">${m.icon}</span><span>${esc(roleName(d.role))}</span></div>
    <div class="rv-sub">${kind === 'virus' ? 'The virus claimed them at the start of the round' : 'Their character is revealed to everyone'}</div>
  </div>`;
}

function infectedCard(count) {
  return `<div class="rv-card rv-infected">
    <div class="rv-kicker">INFECTED PLAYERS</div>
    <div class="rv-mega red">${count}</div>
    <div class="rv-sub">Total infected right now — identities are not revealed</div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Result screen
// ---------------------------------------------------------------------------

function showResult(withSound) {
  if (!revealEl || !payload) return;
  const res = payload.view?.result;
  if (!res) return;
  showingResult = true;
  swapScene('result');
  cancelReveal();
  revealEl.className = 'tv-reveal show result';
  revealEl.innerHTML = resultHTML(res);
  if (withSound) sound.playWin(res.winner);
}

function resultHTML(res) {
  const rows = res.players
    .slice()
    .sort((a, b) => a.number - b.number)
    .map((p) => {
      const m = ROLE_META[p.role] || ROLE_META.citizen;
      const guessed = res.secretBonus?.correctGuessesAgainst?.[p.id] ?? 0;
      const keeper = res.secretBonus?.recipients?.includes(p.id);
      return `<div class="tvr-row ${p.alive ? '' : 'dead'} ${keeper ? 'keeper' : ''}" style="--rc:${m.color}">
        <span class="tvr-num">${p.number}</span>
        <span class="tvr-ico">${m.icon}</span>
        <span class="tvr-who">
          <b>${esc(p.name)}</b>
          <span>${esc(m.name)}${p.antibody ? ' · <em class="tvr-ab">antibody holder</em>' : ''}${p.alive ? '' : ` · died R${p.deathRound ?? '?'}`}</span>
        </span>
        <span class="tvr-guessed" title="Correct guesses against this player">${guessed === 0 ? 'never guessed right' : `guessed right ×${guessed}`}</span>
        <span class="tvr-pts"><b>${p.points}</b><small>pt${Math.abs(p.points) === 1 ? '' : 's'}</small>${keeper ? `<em class="tvr-keeper">+3</em>` : ''}</span>
      </div>`;
    })
    .join('');
  const reasonText =
    res.reason === 'cure'
      ? 'The cure was developed'
      : res.reason === 'terrorists_dead'
        ? 'Both Terrorists were eliminated'
        : 'Everyone except the antibody holder was eliminated';
  const guesses = res.guesses || [];
  const sb = res.secretBonus;
  const guessRows = guesses.length
    ? guesses
        .map((g) => {
          const m = ROLE_META[g.role] || ROLE_META.citizen;
          return `<div class="tvr-guess ${g.correct ? 'ok' : 'bad'}">
            <span class="tg-mark">${g.correct ? '✓' : '✗'}</span>
            <span class="tg-text">#${g.guesserNumber} ${esc(g.guesserName)} → #${g.targetNumber} ${esc(g.targetName)} was <b style="color:${m.color}">${esc(m.name)}</b></span>
            <span class="tg-pts">${g.correct ? `+${g.deltaGuesser} / −1` : '−1'}</span>
          </div>`;
        })
        .join('')
    : '<p class="tvr-muted">No one sealed a role guess this game.</p>';
  const keeperChips = (sb?.recipients || [])
    .map((id) => res.players.find((p) => p.id === id))
    .filter(Boolean)
    .map((p) => `<span class="tvr-secret"><i>${p.number}</i>${esc(p.name)} <b>+${sb.points}</b></span>`)
    .join('');
  return `<div class="tv-result-wrap">
    <div class="tv-result">
      <header class="tvr-head ${res.winner}">
        <div class="eyebrow">GAME OVER · ROUND ${res.round} · ${esc(reasonText)}</div>
        <h1>${res.winner === 'citizens' ? 'CITIZENS WIN' : 'TERRORISTS WIN'}</h1>
      </header>
      <div class="tvr-grid">${rows}</div>
      <div class="tvr-extras">
        <div class="tvr-extra">
          <h3>Sealed role guesses</h3>
          ${guessRows}
        </div>
        <div class="tvr-extra">
          <h3>Secret Keeper bonus <span class="tg-bonus">+${sb?.points ?? 0}</span></h3>
          <p class="tvr-muted">Every player whose character was correctly guessed the fewest times (minimum: ${sb?.minCorrectGuesses ?? 0}) earns +${sb?.points ?? 0}.</p>
          <div class="tvr-secrets">${keeperChips || '<span class="tvr-muted">—</span>'}</div>
        </div>
      </div>
      <footer class="tvr-foot">Host: press “Play again” on your phone to return everyone to the lobby.</footer>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Rules overlay & keyboard
// ---------------------------------------------------------------------------

function openRules() {
  if (!payload) return;
  rulesOpen = true;
  rulesIndex = 0;
  stopSlides();
  rulesEl.classList.add('show');
  renderRulesOverlay();
}

function closeRules() {
  if (!rulesOpen) return;
  rulesOpen = false;
  if (rulesEl) {
    rulesEl.classList.remove('show');
    rulesEl.innerHTML = '';
  }
  if (phase === 'lobby' && payload) startSlides();
}

function toggleRules() {
  if (rulesOpen) closeRules();
  else openRules();
}

function renderRulesOverlay() {
  if (!rulesEl || !payload) return;
  const slides = tvSlides(roleTableForClient(payload.room.playerCount));
  const len = slides.length;
  rulesIndex = ((rulesIndex % len) + len) % len;
  const s = slides[rulesIndex];
  rulesEl.innerHTML = `<div class="rvt">
    <div class="rvt-top">
      <div>
        <div class="slide-kicker">${esc(s.kicker)}</div>
        <h2 class="slide-title">${esc(s.title)}</h2>
      </div>
      <div class="rvt-nav"><span>${rulesIndex + 1} / ${len}</span><span class="rvt-keys">← → change slide · Esc close</span></div>
    </div>
    <div class="rvt-body slide-body"><div class="slide-inner">${s.html}</div></div>
    <div class="slide-dots">${slides.map((_, i) => `<span class="${i === rulesIndex ? 'on' : ''}"></span>`).join('')}</div>
  </div>`;
}

function onKey(e) {
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const k = e.key;
  if (k === 'm' || k === 'M') {
    toggleMute();
    return;
  }
  if (k === 'f' || k === 'F') {
    toggleFullscreen();
    return;
  }
  if (k === 'r' || k === 'R') {
    toggleRules();
    return;
  }
  if (rulesOpen) {
    if (k === 'ArrowRight' || k === ' ') {
      e.preventDefault();
      rulesIndex++;
      renderRulesOverlay();
    } else if (k === 'ArrowLeft') {
      e.preventDefault();
      rulesIndex--;
      renderRulesOverlay();
    } else if (k === 'Escape') {
      closeRules();
    }
    return;
  }
  if (phase === 'lobby') {
    if (k === 'ArrowRight') {
      slideIndex++;
      updateSlideBox();
    } else if (k === 'ArrowLeft') {
      slideIndex--;
      updateSlideBox();
    }
    return;
  }
  if (k === ' ' || k === 'Enter') {
    if (waitResolve) {
      e.preventDefault();
      waitResolve();
    }
  }
}

function toggleMute() {
  if (!sound) return;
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

// ---------------------------------------------------------------------------
// Ticker & background particles
// ---------------------------------------------------------------------------

function tick() {
  if (!root) return;
  if (stage) tickCountdowns(stage, skew);
  if (revealEl) tickCountdowns(revealEl, skew);

  const v = payload?.view;
  if (!v || v.phase !== 'playing' || showingResult || queueRunning || revealEl?.classList.contains('show')) {
    lastTickSec = null;
    return;
  }
  const t = v.timer;
  if (!t || t.paused || !t.endsAt) {
    lastTickSec = null;
    return;
  }
  const rem = t.endsAt - (Date.now() + skew);
  const sec = Math.ceil(rem / 1000);
  if (sec <= 10 && sec > 0) {
    if (sec !== lastTickSec) {
      lastTickSec = sec;
      sound.playTick();
    }
  } else {
    lastTickSec = null;
  }
}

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
  const parts = Array.from({ length: 46 }, () => ({
    x: Math.random(),
    y: Math.random(),
    r: 1 + Math.random() * 3.2,
    sp: 0.004 + Math.random() * 0.012,
    ph: Math.random() * Math.PI * 2,
    red: Math.random() < 0.55,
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
      p.y -= p.sp / 60 * 3;
      if (p.y < -0.05) {
        p.y = 1.05;
        p.x = Math.random();
      }
      const x = (p.x + Math.sin(t / 3800 + p.ph) * 0.02) * w;
      const y = p.y * h;
      const a = 0.05 + 0.1 * (0.5 + 0.5 * Math.sin(t / 1400 + p.ph));
      if (p.red) {
        g.strokeStyle = `rgba(229,72,77,${a + 0.04})`;
        g.lineWidth = 1.2;
        g.beginPath();
        g.arc(x, y, p.r * 1.9, 0, Math.PI * 2);
        g.stroke();
        g.fillStyle = `rgba(229,72,77,${a * 0.9})`;
        g.beginPath();
        g.arc(x, y, p.r * 0.55, 0, Math.PI * 2);
        g.fill();
      } else {
        g.fillStyle = `rgba(232,184,90,${a})`;
        g.beginPath();
        g.arc(x, y, p.r * 0.45, 0, Math.PI * 2);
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

// Used by the platform TV waiting room (before a game starts) for the rules carousel.
export function waitingSlides({ memberCount = 10 } = {}) {
  return tvSlides(roleTableForClient(Math.max(8, Math.min(12, Number(memberCount) || 10))));
}

export default { mount, update, unmount, waitingSlides };
