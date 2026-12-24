// Hidden Word — TV screen UI ("Game Night Broadcast").
// Public info only: the draw, a one-focal dashboard (giant similarity gauge +
// clue ladder + lock-in progress), cinematic reveal cards for every scored
// clue and turn result, then the final winner board.
import { tvSlides, scoreBand, fmtScore } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { bigReveal, confetti } from '/js/shared/reveal.js';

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
let timeUpKey = '';
let tickTimer = null;
let keyHandler = null;
let unlockHandler = null;

const ACTIVE_STEPS = new Set(['pick', 'clue', 'guess', 'result']);

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c.sound;
  resetAll();
  root.innerHTML = `
    <div class="hw-tv-stage" id="hw-tv-stage"></div>
    <div class="tv-reveal hw-tv-reveal" id="hw-tv-reveal" aria-live="polite"></div>
    <div class="tv-rules-overlay hw-tv-rules" id="hw-tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-hw-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-hw-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-hw-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
    </div>
    <div class="tv-sound-hint" id="hw-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#hw-tv-stage');
  revealEl = root.querySelector('#hw-tv-reveal');
  rulesEl = root.querySelector('#hw-tv-rules');
  hintEl = root.querySelector('#hw-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);

  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-hw-btn]');
    if (!btn) return;
    const action = btn.dataset.hwBtn;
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
  timeUpKey = '';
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
// THE DRAW — stage 1 (never exposes anyone's position)
// ---------------------------------------------------------------------------

function renderDealing(room, newly) {
  if (!stageEl) return;
  const players = room.players;
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  const waitingOn = players.filter((p) => !p.drawn).map((p) => p.name);
  stageEl.innerHTML = `
    <div class="hw-tv-deal">
      <header class="hw-tv-deal-head">
        <div class="deal-bug"><span class="deal-stage-chip">STAGE 1 OF 5</span><span class="deal-step-chip">THE DRAW</span></div>
        <h1 class="deal-title">DRAW YOUR <em>POSITION</em></h1>
        <p class="deal-sub">Tap the card on your phone. Your setter position stays private until your turn begins.</p>
      </header>
      <div class="hw-tv-deal-grid" style="--cols:${Math.min(6, Math.max(4, Math.ceil(total / 2)))}">
        ${players
          .map(
            (p) => `
          <div class="hw-dt-card ${p.drawn ? 'drawn' : ''} ${newly.has(p.name) ? 'just' : ''}">
            <div class="hw-dt-back"><span>${p.drawn ? '★' : '?'}</span></div>
            <div class="hw-dt-name">${esc(p.name)}</div>
            <div class="hw-dt-status">${p.drawn ? 'DRAWN' : 'DRAWING…'}</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="hw-tv-deal-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL DRAWS IN — WAITING FOR THE HOST TO START TURN 1' : `STILL TO DRAW: ${esc(waitingOn.join(' · '))}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Dashboard — focal: center stage panel · rail: standings
// ---------------------------------------------------------------------------

function gaugeHTML(score, threshold, tone) {
  const has = score != null && Number.isFinite(Number(score));
  const clamped = has ? Math.max(0, Math.min(100, Number(score))) : 0;
  const band = has ? scoreBand(score) : null;
  const toneKey = band ? band.key : 'paper';
  return `<div class="hw-gauge tone-${tone || toneKey}${has ? '' : ' empty'}" style="--pct:${clamped};--th:${Math.max(0, Math.min(100, Number(threshold) || 95))}">
    <svg class="hw-gauge-svg" viewBox="0 0 200 200" aria-hidden="true">
      <circle class="hw-gauge-track" cx="100" cy="100" r="82" />
      <circle class="hw-gauge-fill" cx="100" cy="100" r="82" pathLength="100" stroke-dasharray="${clamped} 100" />
      <g class="hw-gauge-tick" transform="rotate(${Math.max(0, Math.min(100, Number(threshold) || 95)) * 3.6} 100 100)">
        <line x1="100" y1="8" x2="100" y2="30" />
        <circle cx="100" cy="8" r="5" />
      </g>
    </svg>
    <div class="hw-gauge-center">
      <b class="hw-gauge-val">${has ? fmtScore(score) : '—'}</b>
      <span class="hw-gauge-band">${band ? band.label : 'NO CLUES YET'}</span>
    </div>
    <span class="hw-gauge-threshold">OPENS AT ${threshold}%</span>
  </div>`;
}

function clueLadderHTML(clues, { empty = 'Clues appear here as the setter scores them.' } = {}) {
  if (!clues || !clues.length) {
    return `<div class="hw-ladder-empty">${esc(empty)}</div>`;
  }
  const sorted = [...clues].sort((a, b) => b.score - a.score || b.stage - a.stage);
  return `<div class="hw-ladder">${sorted
    .map((c) => {
      const band = scoreBand(c.score);
      return `<div class="hw-ladder-row tone-${band.key}">
        <b class="hw-ladder-score">${fmtScore(c.score)}</b>
        <span class="hw-ladder-word">${esc(c.word)}${c.auto ? ' <em>AUTO</em>' : ''}</span>
        <span class="hw-ladder-meta">${esc(band.label)} · S${c.stage}</span>
      </div>`;
    })
    .join('')}</div>`;
}

function namesChips(locked, waiting) {
  const lockedHTML = (locked || []).map((n) => `<span class="hw-chip in">${esc(n)} ✓</span>`).join('');
  const waitingHTML = (waiting || []).map((n) => `<span class="hw-chip out">${esc(n)}</span>`).join('');
  if (!lockedHTML && !waitingHTML) return '';
  return `<div class="hw-who">${lockedHTML}${waitingHTML}</div>`;
}

function centerPanel(v) {
  const step = v.step;
  const clues = v.clues || [];
  const last = clues[clues.length - 1] || null;
  const setterName = v.setter?.name || 'Setter';
  const multNote = v.multiplier > 1 ? 'ROUND 2 · ALL POINTS ×2' : '';

  if (step === 'pick') {
    return `<div class="hw-tv-panel step-pick">
      <div class="hw-panel-kicker">TURN ${v.round} OF ${v.totalRounds} · SETTER'S ENVELOPE</div>
      <h2 class="hw-panel-title">${esc(setterName)} IS PICKING</h2>
      <div class="hw-backs" aria-hidden="true">${'<div class="hw-back"><span>?</span></div>'.repeat(5)}</div>
      <p class="hw-panel-sub">Five common nouns. One becomes the hidden word. ${multNote}</p>
    </div>`;
  }

  if (step === 'clue') {
    return `<div class="hw-tv-panel step-clue">
      <div class="hw-tv-clue-grid">
        <div class="hw-tv-gauge-wrap">
          <div class="hw-panel-kicker">STAGE ${v.stage} OF ${v.maxStages} · ${esc(setterName)} SETS${v.multiplier > 1 ? ' · ×2' : ''}</div>
          ${gaugeHTML(last ? last.score : null, v.threshold)}
          ${last ? `<div class="hw-last-clue tone-${scoreBand(last.score).key}">
              <span class="word">“${esc(last.word)}”</span>
              <span class="meta">clue ${clues.length} · stage ${last.stage}${last.auto ? ' · auto-revealed' : ''}</span>
            </div>` : `<div class="hw-last-clue empty"><span class="word">Waiting for the first clue…</span></div>`}
        </div>
        <div class="hw-tv-ladder-wrap">
          <div class="hw-ladder-head"><h3>CLUE LADDER</h3><span>${v.stageClues} / ${v.clueLimit} this stage · one clue at ${v.threshold}% opens guessing</span></div>
          ${clueLadderHTML(clues)}
        </div>
      </div>
    </div>`;
  }

  if (step === 'guess') {
    const guessers = v.guessers || Math.max(1, v.totalPlayers - 1);
    const pct = Math.round(((v.submittedCount || 0) / guessers) * 100);
    return `<div class="hw-tv-panel step-guess">
      <div class="hw-tv-clue-grid">
        <div class="hw-tv-guess-wrap">
          <div class="hw-panel-kicker">STAGE ${v.stage} OF ${v.maxStages} · GUESSING OPEN${v.multiplier > 1 ? ' · ×2' : ''}</div>
          <h2 class="hw-panel-title">GUESS THE WORD</h2>
          <div class="hw-big-count"><b>${v.submittedCount || 0}</b><span>/ ${guessers} LOCKED IN</span></div>
          <div class="hw-progress hw-tv-progress"><div style="width:${pct}%"></div></div>
          ${namesChips(v.lockedNames, v.waitingNames)}
        </div>
        <div class="hw-tv-ladder-wrap">
          <div class="hw-ladder-head"><h3>CLUES ON THE BOARD</h3><span>${clues.length} clue${clues.length === 1 ? '' : 's'} · a clue at ${v.threshold}% opened guessing</span></div>
          ${clueLadderHTML(clues, { empty: 'No clues on the board.' })}
        </div>
      </div>
    </div>`;
  }

  const tr = v.turnResult;
  if (!tr) {
    return `<div class="hw-tv-panel step-result"><div class="hw-panel-kicker">TURN ${v.round}</div><h2 class="hw-panel-title">RESOLVING…</h2></div>`;
  }
  const someoneRight = (tr.correctIds || []).length > 0;
  const rows = (tr.guesses || [])
    .map(
      (g) => `<div class="hw-result-row ${g.correct ? 'right' : ''}">
        <span class="nm">${esc(g.name)}</span>
        <span class="wd">${esc((g.words || []).join(' / ') || '—')}</span>
        <span class="pt">${g.correct ? `+${g.points}` : '—'}</span>
      </div>`,
    )
    .join('');
  const names = (tr.guesses || []).filter((g) => g.correct).map((g) => g.name);
  return `<div class="hw-tv-panel step-result">
    <div class="hw-panel-kicker">TURN ${tr.round} OF ${v.totalRounds} · WORD REVEAL${tr.multiplier > 1 ? ' · ROUND 2 ×2' : ''}</div>
    <div class="hw-result-grid">
      <div class="hw-result-word ${someoneRight ? 'cracked' : 'banked'}">
        <span class="lbl">THE HIDDEN WORD WAS</span>
        <b>${esc(tr.hiddenWord)}</b>
        <p>${someoneRight ? `<b>${esc(names.join(', '))}</b> guessed it${names.length === 1 ? '' : ` — +${tr.multiplier} each`}${tr.setterPoints ? ` · ${esc(tr.setterName)} banked +${tr.setterPoints}` : ''}` : `Nobody guessed it — <b>${esc(tr.setterName)}</b> banked +${tr.setterPoints}`}</p>
        ${(tr.stageAwards || []).length ? `<span class="awards">${tr.stageAwards.map((a) => `stage ${a.stage} +${a.points}`).join(' · ')}</span>` : ''}
      </div>
      <div class="hw-result-guesses">
        <div class="hw-result-guesses-head"><span>PLAYER</span><span>ANSWER</span><span>PTS</span></div>
        ${rows}
      </div>
    </div>
    <div class="hw-wait-strip">${v.awaitingNextRound ? `WAITING FOR THE HOST TO START TURN ${v.nextRound ?? tr.round + 1}` : 'GAME OVER'}</div>
  </div>`;
}

function stepLabel(step) {
  if (step === 'pick') return 'PICKING WORD';
  if (step === 'clue') return 'GIVING CLUES';
  if (step === 'guess') return 'GUESSING';
  if (step === 'result') return 'WORD REVEAL';
  return 'GET READY';
}

function dashboardHTML() {
  const v = payload.view;
  const t = v.timer || {};
  const waiting = !!v.awaitingNextRound;
  const step = v.step;
  const clues = v.clues || [];
  const last = clues[clues.length - 1];
  const setterName = v.setter?.name || '';

  let nowLine = '';
  if (waiting) {
    nowLine = `TURN ${v.round} RESOLVED — WAITING FOR THE HOST TO START TURN ${v.nextRound ?? v.round + 1}`;
  } else if (step === 'pick') {
    nowLine = `TURN ${v.round} OF ${v.totalRounds} · ${String(setterName).toUpperCase()} IS PICKING A HIDDEN WORD`;
  } else if (step === 'clue') {
    nowLine = `STAGE ${v.stage} OF ${v.maxStages} · ${String(setterName).toUpperCase()} IS GIVING CLUES${last ? ` — “${String(last.word).toUpperCase()}” SCORED ${fmtScore(last.score)}` : ` — ${v.stageClues} / ${v.clueLimit} CLUES`}`;
  } else if (step === 'guess') {
    nowLine = `STAGE ${v.stage} · GUESSING OPEN — ${v.submittedCount || 0} / ${v.guessers || Math.max(1, v.totalPlayers - 1)} LOCKED IN`;
  } else if (step === 'result') {
    nowLine = v.turnResult ? `TURN ${v.turnResult.round} RESULT — “${String(v.turnResult.hiddenWord).toUpperCase()}”` : `TURN ${v.round} RESULT`;
  } else {
    nowLine = `TURN ${v.round}`;
  }

  const board = (v.standings || [])
    .map(
      (s) => `<div class="hw-board-row ${s.rank === 1 ? 'lead' : ''}">
        <span class="rk">${s.rank}</span>
        <b class="nm">${esc(s.name)}</b>
        <span class="sub">${s.correctGuesses}✓${s.extrasPaid ? ` · ${s.extrasPaid} extra` : ''}</span>
        <span class="sc">${s.score}</span>
      </div>`,
    )
    .join('');

  const scorerLabel = v.scorer?.label || 'AI word similarity';
  const toneClass = t.paused ? 'paused' : waiting ? 'waiting' : '';

  return `
    <div class="hw-tv-dash ${toneClass}">
      <h1 class="sr-only">Hidden Word — turn ${v.round} of ${v.totalRounds} — ${esc(stepLabel(step))}</h1>
      <header class="hw-tv-top">
        <div class="hw-tv-brand">
          <span class="hw-tv-mark" aria-hidden="true">H</span>
          <div>
            <div class="hw-tv-title">HIDDEN WORD</div>
            <div class="hw-tv-sub">ROOM ${esc(payload.room.code)} · ${payload.room.playerCount} PLAYERS</div>
          </div>
        </div>
        <div class="hw-tv-round">
          <span class="lbl">TURN</span>
          <span class="num">${v.round}<small>/${v.totalRounds}</small></span>
          <span class="hw-tv-stepchip step-${esc(step)}">${esc(stepLabel(step))}${v.multiplier > 1 ? ' · ×2' : ''}</span>
        </div>
        <div class="hw-tv-timer ${t.paused ? 'paused' : ''} ${waiting ? 'waiting' : ''}">
          <div class="time" ${timerAttrs(t, v.roundMs, skew)}>--:--</div>
          <div class="lbl">${waiting ? 'WAITING' : t.paused ? 'PAUSED' : 'TIME LEFT'}</div>
        </div>
      </header>
      <div class="hw-tv-now ${waiting ? 'waiting' : t.paused ? 'paused' : ''}">
        <span class="dn-kicker">NOW ON STAGE</span>
        <b>${esc(nowLine)}</b>
      </div>
      ${t.paused ? '<div class="tv-banner paused"><b>PAUSED</b> The host stopped the clock.</div>' : ''}
      <div class="hw-tv-grid">
        <section class="hw-tv-center">${centerPanel(v)}</section>
        <aside class="hw-tv-rail">
          <div class="dash-sec-head"><h3>STANDINGS</h3><span>guesses + setter banked</span></div>
          <div class="hw-board">${board}</div>
          <div class="hw-rail-threshold"><span>OPENS AT ${v.threshold}%</span><b>${esc(scorerLabel)}</b></div>
        </aside>
      </div>
      <footer class="hw-tv-foot">
        <span>Setter gives clues · AI scores 0–100% · reach ${v.threshold}% and everyone guesses.</span>
        <span class="hw-tv-keys"><kbd>R</kbd> how to play · <kbd>M</kbd> mute · <kbd>F</kbd> fullscreen</span>
      </footer>
    </div>`;
}

function renderDashboard() {
  if (!stageEl || !payload) return;
  const v = payload.view;
  if (!v || v.phase === 'dealing' || v.phase === 'ended') return;
  stageEl.innerHTML = dashboardHTML();
  tickCountdowns(stageEl, skew);
}

// ---------------------------------------------------------------------------
// Reveal queue — one big card at a time
// ---------------------------------------------------------------------------

function showReveal(html, { tone = '', fx = '' } = {}) {
  if (!revealEl) return;
  revealEl.className = 'tv-reveal hw-tv-reveal';
  if (tone) revealEl.dataset.tone = tone;
  else delete revealEl.dataset.tone;
  void revealEl.offsetWidth;
  revealEl.className = `tv-reveal hw-tv-reveal show${fx === 'shake' ? ' is-shake' : ''}`;
  revealEl.innerHTML = `<div class="rv-wrap">${html}<div class="rv-skip">Tap or press Space to continue</div></div>`;
}

function hideReveal() {
  if (!revealEl) return;
  revealEl.className = 'tv-reveal hw-tv-reveal';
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
    console.error('[hidden-word tv] reveal failed', err);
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
  if (ev.type === 'turn_started') {
    sound?.playRoundStart?.();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: `HIDDEN WORD · TURN ${ev.round} OF ${ev.totalRounds}`,
        tag: ev.multiplier > 1 ? '×2 ROUND' : '',
        title: `TURN ${ev.round}`,
        name: ev.setterName,
        sub: `takes the envelope${ev.multiplier > 1 ? ' — round 2: all points doubled' : ''}.`,
        foot: 'Five common nouns · one hidden word',
      }),
      { tone: 'spot' },
    );
    await wait(1500);
    return;
  }
  if (ev.type === 'clue_scored') {
    await revealClue(ev);
    return;
  }
  if (ev.type === 'guess_started') {
    sound?.playAlert?.();
    showReveal(
      bigReveal({
        tone: 'mint',
        kicker: `STAGE ${ev.stage} · GUESSING OPEN`,
        title: 'GUESS THE WORD',
        sub: ev.thresholdMet
          ? `A clue hit the ${ev.threshold}% threshold — everyone locks in a guess.`
          : `The stage ended below ${ev.threshold}% — the closest word was revealed.`,
        foot: 'Guesses reveal together · the setter does not guess',
      }),
      { tone: 'mint' },
    );
    await wait(1500);
    return;
  }
  if (ev.type === 'stage_advanced') {
    sound?.playCheckpoint?.();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: `STAGE ${ev.prevStage} FAILED · NO CORRECT GUESS`,
        tag: ev.multiplier > 1 ? '×2' : '',
        title: `STAGE ${ev.stage}`,
        name: ev.setterName,
        sub: `banks +${ev.setterPoints} point${ev.setterPoints === 1 ? '' : 's'}. This stage is worth +${ev.stageWorth}.`,
        foot: 'Clue count resets — the setter keeps going',
      }),
      { tone: 'spot' },
    );
    await wait(2000);
    return;
  }
  if (ev.type === 'turn_resolved') {
    await revealTurnResolved(ev);
    return;
  }
  // game_over — the result screen takes over.
}

async function revealClue(ev) {
  const band = scoreBand(ev.score);
  const hit = !ev.auto && ev.score >= (ev.threshold || 95);
  if (hit) sound?.playStinger?.(true);
  else sound?.playCardFlip?.();
  const extra = `<div class="hw-rv-score tone-${band.key}">
      <b>${fmtScore(ev.score)}</b>
      <span>${esc(band.label)}${ev.auto ? ' · AUTO-REVEALED' : ''}</span>
    </div>`;
  showReveal(
    bigReveal({
      tone: hit ? 'mint' : band.key === 'paper' ? 'plain' : band.key,
      kicker: ev.auto
        ? `STAGE ${ev.stage} · CLOSEST UNUSED WORD`
        : `STAGE ${ev.stage} · CLUE ${ev.clueIndex}`,
      tag: `${ev.score >= (ev.threshold || 95) ? 'THRESHOLD' : `OPENS AT ${ev.threshold || 95}%`}`,
      title: String(ev.word).toUpperCase(),
      extra,
      sub: ev.auto
        ? `Scored ${fmtScore(ev.score)} — below ${ev.threshold || 95}%, so the closest unused word was revealed. Guessing opens now.`
        : hit
          ? `The clue hit the ${ev.threshold || 95}% line — guessing opens now.`
          : `${esc(band.label)} — the setter keeps giving clues.`,
    }),
    { tone: hit ? 'mint' : band.key === 'paper' ? 'plain' : band.key },
  );
  await wait(ev.auto ? 1800 : hit ? 1600 : 1150);
}

async function revealTurnResolved(ev) {
  const names = (ev.guesses || []).filter((g) => g.correct).map((g) => g.name);
  const someoneRight = names.length > 0;
  const chips = (ev.guesses || [])
    .map(
      (g) => `<div class="hw-rv-guess ${g.correct ? 'right' : ''}">
        <span class="nm">${esc(g.name)}</span>
        <span class="wd">${esc((g.words || []).join(' / ') || '—')}</span>
        <span class="pt">${g.correct ? `+${g.points}` : '—'}</span>
      </div>`,
    )
    .join('');
  sound?.playStinger?.(someoneRight);
  if (!someoneRight) sound?.playStageSlam?.();
  showReveal(
    bigReveal({
      tone: someoneRight ? 'mint' : 'flame',
      kicker: `TURN ${ev.round} OF ${ev.totalRounds} · WORD REVEAL`,
      tag: ev.multiplier > 1 ? '×2 ROUND' : `STAGE ${ev.stage}`,
      title: String(ev.hiddenWord).toUpperCase(),
      extra: `<div class="hw-rv-guesses">${chips}</div>`,
      sub: someoneRight
        ? `${names.join(', ')} guessed it${names.length === 1 ? '' : ` — +${ev.multiplier} each`}${ev.setterPoints ? ` · ${ev.setterName} banked +${ev.setterPoints}` : ''}.`
        : `Nobody guessed it — ${ev.setterName} banked +${ev.setterPoints}.`,
      foot: ev.reason === 'exhausted' ? `All ${ev.stage} stages failed · setter keeps the banked points` : '',
    }),
    { tone: someoneRight ? 'mint' : 'flame' },
  );
  await wait(3000);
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
  revealEl.className = 'tv-reveal hw-tv-reveal show result';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = resultHTML(res);
  if (withSound) {
    sound?.playWin?.();
  }
}

function resultHTML(res) {
  const rows = res.players
    .map(
      (p) => `<div class="hw-tvr-row ${p.rank === 1 ? 'champ' : ''}">
        <span class="rk">${p.rank}</span>
        <span class="who"><b>${esc(p.name)}</b><small>${p.score} pts · ${p.correctGuesses} correct · ${p.extrasPaid} extra paid</small></span>
        <span class="score">${p.score}</span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}<small>PTS</small></span>
      </div>`,
    )
    .join('');
  return `<div class="hw-tv-result-wrap">
    ${confetti(40)}
    <div class="hw-tv-result">
      <header class="hw-tvr-head">
        <div class="eyebrow">HIDDEN WORD · GAME OVER · ${res.totalRounds} TURN${res.totalRounds === 1 ? '' : 'S'}</div>
        <h1>${esc(res.winnerName)} wins!</h1>
        <p>${esc(res.subline || '')}</p>
      </header>
      <div class="hw-tvr-grid">${rows}</div>
      <footer class="hw-tvr-foot">Host: return everyone to the waiting room — there are more games on the shelf.</footer>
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
  const btn = cornerEl?.querySelector('[data-hw-btn="sound"]');
  if (btn) btn.textContent = muted ? '🔇' : '🔊';
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {
    /* ignore */
  }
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
      sound?.playTick?.();
    }
  } else {
    lastTickSec = null;
  }
  const key = `${v.round}:${v.step}:${v.stage ?? 1}`;
  if (rem <= 0 && timeUpKey !== key) {
    timeUpKey = key;
    sound?.playTimeUp?.();
  }
}

// Used by the platform TV waiting room (before a game starts) for the rules carousel.
export function waitingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides };
