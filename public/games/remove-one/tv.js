// Remove One — TV screen UI ("Game Night Broadcast").
// Public info only: the draw, a one-focal-panel dashboard (center stage = the
// current step, rail = standings), cinematic reveal cards and the final podium.
import { tvSlides } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { bigReveal, confetti } from '/js/shared/reveal.js';
import { avatarHTML, avatarFromRoom } from '/js/shared/avatars.js';

let root = null;
let ctx = null;
let sound = null;
let stageEl = null;
let revealEl = null;
let rulesEl = null;
let hintEl = null;
let cornerEl = null;

let payload = null;
let skew = 0;
let phase = null; // 'dealing' | 'playing' | 'ended'
let sceneName = 'none';

let prevDrawn = new Set();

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
let keyHandler = null;
let unlockHandler = null;

const STAGES = ['DRAW', 'PLAY 2', 'KEEP 1', 'RESULT'];

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c.sound;
  resetAll();
  root.innerHTML = `
    <div class="ro-tv-stage" id="ro-tv-stage"></div>
    <div class="ro-tv-reveal" id="ro-tv-reveal" aria-live="polite"></div>
    <div class="ro-tv-rules" id="ro-tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-ro-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-ro-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-ro-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
      <button type="button" data-fg-reconnect title="Reconnect and load the latest state" aria-label="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span></button>
    </div>
    <div class="tv-sound-hint" id="ro-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#ro-tv-stage');
  revealEl = root.querySelector('#ro-tv-reveal');
  rulesEl = root.querySelector('#ro-tv-rules');
  hintEl = root.querySelector('#ro-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);

  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ro-btn]');
    if (!btn) return;
    const action = btn.dataset.roBtn;
    if (sound?.ctx) sound.playClick();
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
  });

  revealEl.addEventListener('click', () => {
    if (waitResolve) waitResolve();
  });

  unlockHandler = () => {
    sound?.unlock?.();
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound?.ctx) {
    sound.unlock();
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetAll() {
  payload = null;
  skew = 0;
  phase = null;
  sceneName = 'none';
  prevDrawn = new Set();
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
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  keyHandler = null;
  unlockHandler = null;
  if (sound) sound.scene('none');
  root = null;
  stageEl = null;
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
  if (!room || !view) return;

  if (room.phase === 'dealing') {
    handleDealing(room);
    return;
  }

  const events = view.events || [];
  if (phase !== 'playing' && phase !== 'ended') {
    const fromDeal = phase === 'dealing';
    hideReveal();
    cancelReveal();
    queue = [];
    queueRunning = false;
    showingResult = false;
    closeRules();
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
      if (view.phase === 'ended') {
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

function handleDealing(room) {
  const drawnNames = new Set(room.players.filter((x) => x.drawn).map((x) => x.name));
  if (phase !== 'dealing') {
    hideReveal();
    cancelReveal();
    queue = [];
    queueRunning = false;
    showingResult = false;
    closeRules();
    eventsInit = false;
    lastEventId = 0;
    phase = 'dealing';
    prevDrawn = new Set();
    swapScene('deal');
    sound?.playAlert?.();
    renderDealing(room, new Set());
    prevDrawn = drawnNames;
    return;
  }
  const newly = new Set([...drawnNames].filter((n) => !prevDrawn.has(n)));
  for (const _ of newly) sound?.playDraw?.();
  if (drawnNames.size === room.players.length && prevDrawn.size < room.players.length) sound?.playAllDrawn?.();
  prevDrawn = drawnNames;
  renderDealing(room, newly);
}

function swapScene(name) {
  if (sceneName === name) return;
  sceneName = name;
  if (sound) sound.scene(name);
}

// ---------------------------------------------------------------------------
// THE DRAW — stage 1 (never exposes anyone's secret number)
// ---------------------------------------------------------------------------

function renderDealing(room, newly) {
  if (!stageEl) return;
  const players = room.players;
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  const waitingOn = players.filter((p) => !p.drawn).map((p) => p.name);
  stageEl.innerHTML = `
    <div class="ro-tv-deal">
      <header class="ro-tv-deal-head">
        <div class="deal-bug"><span class="deal-stage-chip">STAGE 1 OF 4</span><span class="deal-step-chip">THE DRAW</span></div>
        <h1 class="deal-title">DRAW YOUR <em>NUMBER</em></h1>
        <p class="deal-sub">Tap the card on your phone. Your draw stays private — it only settles ties.</p>
      </header>
      <div class="ro-tv-deal-grid" style="--cols:${Math.min(6, Math.max(4, Math.ceil(total / 2)))}">
        ${players
          .map(
            (p) => `
          <div class="ro-dt-card ${p.drawn ? 'drawn' : ''} ${newly.has(p.name) ? 'just' : ''}">
            <div class="ro-dt-back">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 42, animated: true, decorative: true })}</div>
            <div class="ro-dt-name">${esc(p.name)}</div>
            <div class="ro-dt-status">${p.drawn ? 'DRAWN' : 'DRAWING…'}</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="ro-tv-deal-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL DRAWS IN — WAITING FOR THE HOST TO START ROUND 1' : `STILL TO DRAW: ${esc(waitingOn.join(' · '))}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Dashboard — focal: center stage panel · rail: standings
// ---------------------------------------------------------------------------

function namesChips(locked, waiting) {
  const lockedHTML = (locked || []).map((n) => `<span class="ro-chip in">${esc(n)} ✓</span>`).join('');
  const waitingHTML = (waiting || []).map((n) => `<span class="ro-chip out">${esc(n)}</span>`).join('');
  if (!lockedHTML && !waitingHTML) return '';
  return `<div class="ro-who">${lockedHTML}${waitingHTML}</div>`;
}

function progressBar(done, total) {
  const pct = Math.round((done / Math.max(1, total)) * 100);
  return `<div class="ro-progress"><div style="width:${pct}%"></div></div>`;
}

/**
 * Grid layout for every player's two-card selection once the pairs are face
 * up. 6 players → 3×2 and 7–8 → 4×2 huge tiles; 9 → 3×3 and 10–12 → 3 rows
 * so the tiles scale down proportionally.
 */
function pairsLayout(count) {
  const n = Math.max(1, Number(count) || 1);
  if (n <= 4) return { cols: n, rows: 1 };
  if (n <= 6) return { cols: 3, rows: 2 };
  if (n <= 8) return { cols: 4, rows: 2 };
  if (n === 9) return { cols: 3, rows: 3 };
  if (n <= 12) return { cols: 4, rows: 3 };
  // Larger tables (no upper limit): widen the grid gradually as players grow.
  const cols = Math.max(4, Math.ceil(Math.sqrt(n * 1.5)));
  return { cols, rows: Math.ceil(n / cols) };
}

function pairsGridHTML(played, extraClass = '') {
  const layout = pairsLayout((played || []).length);
  const sizeClass = `rows-${Math.min(6, Math.max(1, layout.rows))}`;
  const pairs = (played || [])
    .map((r) => `<div class="ro-pair"><span class="nm"><span class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, r), { size: 26, animated: true, decorative: true })}<span>${esc(r.name)}</span></span></span><span class="cards"><i>${r.cards[0]}</i><i>${r.cards[1]}</i></span></div>`)
    .join('');
  return `<div class="ro-pairs-grid ${extraClass} ${sizeClass}" data-cols="${layout.cols}" data-rows="${layout.rows}" style="--ro-pair-cols:${layout.cols};--ro-pair-rows:${layout.rows}">${pairs}</div>`;
}

function keptGridHTML(kept, voidNumbers, winnerId, winningNumber) {
  const list = kept || [];
  const layout = pairsLayout(list.length);
  const voidSet = new Set(voidNumbers || []);
  const sizeClass = `rows-${Math.min(6, Math.max(1, layout.rows))}`;
  const chips = list
    .map((k) => {
      const isVoid = voidSet.has(k.number);
      const isWin = !!winnerId && k.playerId === winnerId;
      return `<div class="ro-kept-chip ${isVoid ? 'void' : ''} ${isWin ? 'win' : ''}">
        <b>${k.number}</b>
        <span class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, k), { size: 24, animated: true, decorative: true })}<span>${esc(k.name)}</span></span>
        <em>${isVoid ? 'VOID' : isWin ? `+${winningNumber} PTS` : 'KEPT'}</em>
      </div>`;
    })
    .join('');
  return `<div class="ro-kept-grid ${sizeClass}" data-cols="${layout.cols}" data-rows="${layout.rows}" style="--ro-pair-cols:${layout.cols};--ro-pair-rows:${layout.rows}">${chips}</div>`;
}

function centerPanel(v) {
  const step = v.step;
  const n = v.totalPlayers;
  const locked = v.lockedNames || [];
  const waiting = v.waitingNames || [];

  if (step === 'play') {
    return `<div class="ro-stage-panel step-play">
      <div class="ro-panel-kicker">STEP 1 OF 2</div>
      <h2 class="ro-panel-title">PLAY TWO CARDS</h2>
      <div class="ro-big-count"><b>${v.submittedCount || 0}</b><span>/ ${n} LOCKED IN</span></div>
      ${progressBar(v.submittedCount || 0, n)}
      ${namesChips(locked, waiting)}
    </div>`;
  }
  if (step === 'keep') {
    const rs = v.roundState || {};
    const played = rs.played || [];
    return `<div class="ro-stage-panel step-keep">
      <div class="ro-panel-kicker">STEP 2 OF 2 · KEEP ONE CARD</div>
      ${pairsGridHTML(played, 'keep-pairs')}
      ${progressBar(v.submittedCount || 0, n)}
      <div class="ro-keep-count">${v.submittedCount || 0} / ${n} HAVE KEPT A CARD</div>
    </div>`;
  }
  const r = v.lastRound;
  if (!r) return `<div class="ro-stage-panel"><div class="ro-panel-kicker">ROUND ${v.round}</div><h2 class="ro-panel-title">RESOLVING…</h2></div>`;
  const awaitingHost = !!v.awaitingNextRound;
  return `<div class="ro-stage-panel step-result">
    <div class="ro-panel-kicker">ROUND ${r.round} RESULT</div>
    <h2 class="ro-panel-title">${r.winnerId ? `${esc(r.winnerName)} WINS WITH ${r.winningNumber}` : 'ALL VOID — NOBODY SCORES'}</h2>
    <p class="ro-panel-sub">${r.winnerId ? `+${r.winningNumber} point${r.winningNumber === 1 ? '' : 's'} · +1 victory mark` : 'Every kept number was duplicated.'}</p>
    ${keptGridHTML(r.kept, r.voidNumbers, r.winnerId, r.winningNumber)}
    ${r.checkpoint ? `<div class="ro-cp-strip">CHECKPOINT · <b>${esc(r.checkpoint.championName)}</b> IS SAFE · +${r.checkpoint.bonus} toward the final score</div>` : ''}
    ${r.deckReset && r.round < v.totalRounds ? '<div class="ro-reset-strip">DECK RESET — all 8 cards return next round</div>' : ''}
    ${awaitingHost ? `<div class="ro-wait-strip">WAITING FOR THE HOST TO START ROUND ${v.nextRound ?? r.round + 1}</div>` : ''}
  </div>`;
}

function dashboardHTML() {
  const v = payload.view;
  const t = v.timer || {};
  const waiting = !!v.awaitingNextRound;
  const step = v.step;
  const stepLabel =
    step === 'play' ? 'PLAY TWO CARDS' : step === 'keep' ? 'KEEP ONE CARD' : step === 'result' ? 'ROUND RESULT' : 'GET READY';

  const nowLine = waiting
    ? `ROUND ${v.nextRound ?? v.round + 1} IS READY — WAITING FOR THE HOST`
    : step === 'play'
      ? `STEP 1 OF 2 · PLAY TWO CARDS — ${v.submittedCount || 0} / ${v.totalPlayers} LOCKED IN`
      : step === 'keep'
        ? `STEP 2 OF 2 · KEEP ONE CARD — ${v.submittedCount || 0} / ${v.totalPlayers} HAVE KEPT`
        : v.lastRound
          ? v.lastRound.winnerId
            ? `ROUND ${v.lastRound.round} RESULT — ${String(v.lastRound.winnerName).toUpperCase()} WINS WITH ${v.lastRound.winningNumber}`
            : `ROUND ${v.lastRound.round} RESULT — ALL VOID`
          : `ROUND ${v.round}`;

  const board = (v.standings || [])
    .map(
      (s) => `<div class="ro-board-row ${s.rank === 1 ? 'lead' : ''}">
        <span class="rk">${s.rank}</span>
        <b class="nm"><span class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, s), { size: 24, animated: true, decorative: true })}<span>${esc(s.name)}</span></span></b>
        <span class="left">${s.cardsLeft} left</span>
        <span class="sc">${s.score}</span>
      </div>`,
    )
    .join('');

  return `
    <div class="ro-tv-dash ${t.paused ? 'paused' : ''} ${waiting ? 'waiting' : ''}">
      <h1 class="sr-only">Remove One — round ${v.round} of ${v.totalRounds} — ${esc(stepLabel)}</h1>
      <header class="ro-tv-top">
        <div class="ro-tv-brand">
          <span class="ro-tv-mark" aria-hidden="true">1</span>
          <div>
            <div class="ro-tv-title">REMOVE ONE</div>
            <div class="ro-tv-sub">ROOM ${esc(payload.room.code)} · ${payload.room.playerCount} PLAYERS</div>
          </div>
        </div>
        <div class="ro-tv-now ${waiting ? 'waiting' : t.paused ? 'paused' : ''}">
          <span class="dn-kicker">ON AIR</span>
          <b>${esc(nowLine)}</b>
        </div>
        <div class="ro-tv-round">
          <span class="lbl">ROUND</span>
          <span class="num">${v.round}<small>/${v.totalRounds}</small></span>
          <span class="ro-tv-stepchip step-${esc(step)}">${esc(stepLabel)}</span>
        </div>
        <div class="ro-tv-timer ${t.paused ? 'paused' : ''} ${waiting ? 'waiting' : ''}">
          <div class="time" ${timerAttrs(t, v.roundMs, skew)}>--:--</div>
          <div class="lbl">${waiting ? 'WAITING' : t.paused ? 'PAUSED' : 'TIME LEFT'}</div>
        </div>
      </header>
      <div class="ro-tv-grid">
        <section class="ro-tv-center">${centerPanel(v)}</section>
        <aside class="ro-tv-rail">
          <div class="dash-sec-head"><h3>STANDINGS</h3><span>score = card pts + marks + 2×checkpoints</span></div>
          <div class="ro-board">${board}</div>
        </aside>
      </div>
      <footer class="ro-tv-foot">
        <span>Play two face down · keep one · lowest unique number wins.</span>
        <span class="ro-tv-keys"><kbd>R</kbd> how to play · <kbd>M</kbd> mute · <kbd>F</kbd> fullscreen</span>
      </footer>
    </div>`;
}

function renderDashboard() {
  if (!stageEl || !payload) return;
  const v = payload.view;
  if (!v || v.phase === 'dealing') return;
  stageEl.innerHTML = dashboardHTML();
  tickCountdowns(stageEl, skew);
}

// ---------------------------------------------------------------------------
// Reveal queue — one big card at a time
// ---------------------------------------------------------------------------

function showReveal(html, { tone = '', fx = '' } = {}) {
  if (!revealEl) return;
  revealEl.className = 'ro-tv-reveal';
  if (tone) revealEl.dataset.tone = tone;
  else delete revealEl.dataset.tone;
  void revealEl.offsetWidth;
  revealEl.className = `ro-tv-reveal show${fx === 'shake' ? ' is-shake' : ''}`;
  revealEl.innerHTML = `<div class="ro-rv-wrap">${html}<div class="ro-rv-skip">Tap or press Space to continue</div></div>`;
}

function hideReveal() {
  if (!revealEl) return;
  revealEl.className = 'ro-tv-reveal';
  delete revealEl.dataset.tone;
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
    console.error('[remove-one tv] reveal failed', err);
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
    sound?.playStageSlam?.();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: `REMOVE ONE · CYCLE ${ev.cycle}`,
        title: `ROUND ${ev.round}`,
        sub: `of ${ev.totalRounds} — play two cards face down.`,
      }),
      { tone: 'spot' },
    );
    await wait(1500);
    return;
  }
  if (ev.type === 'cards_revealed') {
    sound?.playCardFlip?.();
    setTimeout(() => sound?.playCardFlip?.(), 85);
    setTimeout(() => sound?.playCardFlip?.(), 170);
    sound?.playAlert?.();
    showReveal(
      bigReveal({
        tone: 'sky',
        kicker: `ROUND ${ev.round} · ALL PAIRS IN`,
        title: 'CARDS REVEALED',
        sub: 'Eyes up on the TV — keep one card, return the other. Duplicates are void.',
      }),
      { tone: 'sky' },
    );
    await wait(1250);
    return;
  }
  if (ev.type === 'round_resolved') {
    await revealRoundResolved(ev);
    return;
  }
  // game_over — the result screen takes over.
}

async function revealRoundResolved(ev) {
  const hasWinner = !!ev.winnerId;
  if (hasWinner) sound?.playStinger?.(true);
  else sound?.playStinger?.(false);
  showReveal(
    bigReveal({
      tone: hasWinner ? 'spot' : 'plain',
      kicker: `ROUND ${ev.round} · KEPT CARDS REVEALED`,
      title: hasWinner ? `${ev.winnerName} WINS WITH ${ev.winningNumber}` : 'ALL VOID',
      extra: keptGridHTML(ev.kept, ev.voidNumbers, ev.winnerId, ev.winningNumber),
      sub: hasWinner
        ? `+${ev.winningNumber} point${ev.winningNumber === 1 ? '' : 's'} · +1 victory mark${ev.voidNumbers?.length ? ` · void: ${ev.voidNumbers.join(', ')}` : ''}`
        : `Every kept number was duplicated (${(ev.voidNumbers || []).join(', ')}) — nobody scores.`,
      foot: ev.deckReset ? 'DECK RESET — all 8 cards return' : '',
    }),
    { tone: hasWinner ? 'spot' : 'plain' },
  );
  await wait(2800);

  if (ev.checkpoint) {
    sound?.playCheckpoint?.();
    showReveal(
      bigReveal({
        tone: 'mint',
        kicker: `CHECKPOINT · ROUND ${ev.checkpoint.round}`,
        title: 'SAFE!',
        name: ev.checkpoint.championName,
        sub: `Tally ${ev.checkpoint.championTally} · +${ev.checkpoint.bonus} toward the final score.`,
        foot: 'Round points reset · victory marks stay',
      }),
      { tone: 'mint' },
    );
    await wait(2500);
  }

  const total = payload?.view?.totalRounds ?? 0;
  if (ev.round < total) {
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: 'STAND BY',
        title: 'WAITING FOR HOST',
        sub: `Round ${ev.round + 1} starts when the host says so.`,
      }),
      { tone: 'spot' },
    );
    await wait(1500);
  }
}

// ---------------------------------------------------------------------------
// Final result — winner banner + payout board
// ---------------------------------------------------------------------------

function showResult(withSound) {
  if (!revealEl || !payload) return;
  const res = payload.view?.result;
  if (!res) return;
  showingResult = true;
  swapScene('result');
  cancelReveal();
  revealEl.className = 'ro-tv-reveal show result';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = resultHTML(res);
  if (withSound) {
    sound?.playWin?.('citizens');
  }
}

function resultHTML(res) {
  const rows = res.players
    .map(
      (p) => `<div class="ro-tvr-row ${p.rank === 1 ? 'champ' : ''}">
        <span class="rk">${p.rank}</span>
        ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 32, animated: true, decorative: true })}
        <span class="who"><b>${esc(p.name)}</b><small>${p.cardPoints} card pts · ${p.marks} mark${p.marks === 1 ? '' : 's'} · ${p.checkpoints} checkpoint${p.checkpoints === 1 ? '' : 's'}</small></span>
        <span class="score">${p.score}</span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}<small>PTS</small></span>
      </div>`,
    )
    .join('');
  return `<div class="ro-tv-result-wrap">
    ${confetti(40)}
    <div class="ro-tv-result">
      <header class="ro-tvr-head">
        <div class="eyebrow">REMOVE ONE · GAME OVER · ${res.totalRounds} ROUNDS</div>
        <h1>${esc(res.winnerName)} wins!</h1>
        <p>${esc(res.subline || '')}</p>
      </header>
      <div class="ro-tvr-grid">${rows}</div>
      <footer class="ro-tvr-foot">Host: return everyone to the waiting room — there are more games on the shelf.</footer>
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
}

function toggleRules() {
  if (rulesOpen) closeRules();
  else openRules();
}

function renderRulesOverlay() {
  if (!rulesEl || !payload) return;
  const slides = tvSlides();
  const len = slides.length;
  rulesIndex = ((rulesIndex % len) + len) % len;
  const s = slides[rulesIndex];
  rulesEl.innerHTML = `<div class="ro-rvt">
    <div class="ro-rvt-top">
      <div>
        <div class="slide-kicker">${esc(s.kicker)}</div>
        <h2 class="slide-title">${esc(s.title)}</h2>
      </div>
      <div class="ro-rvt-nav"><span>${rulesIndex + 1} / ${len}</span><span class="ro-rvt-keys">← → change slide · Esc close</span></div>
    </div>
    <div class="ro-rvt-body slide-body"><div class="slide-inner">${s.html}</div></div>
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
  const btn = cornerEl?.querySelector('[data-ro-btn="sound"]');
  if (btn) btn.textContent = muted ? '🔇' : '🔊';
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}

// ---------------------------------------------------------------------------
// Ticker
// ---------------------------------------------------------------------------

function tick() {
  if (!root) return;
  if (stageEl) tickCountdowns(stageEl, skew);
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
      sound?.playTick?.(sec);
    }
  } else {
    lastTickSec = null;
  }
}

// Used by the platform TV waiting room (before a game starts) for the rules carousel.
export function waitingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides };
