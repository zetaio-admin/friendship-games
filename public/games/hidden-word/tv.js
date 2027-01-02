// Hidden Word — TV screen UI ("Game Night Broadcast").
// Public info only: the draw, a one-focal dashboard (giant similarity gauge +
// clue ladder + lock-in progress), cinematic reveal cards for every scored
// clue and turn result, then the final winner board.
import { tvSlides, scoreBand, fmtScore, STAGE_BANK, STAGE_BONUS } from './content.js';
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
      <button type="button" data-fg-reconnect title="Reconnect and load the latest state" aria-label="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span></button>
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
            <div class="hw-dt-back">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 42, animated: true, decorative: true })}</div>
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

function cluePipsHTML(used, limit) {
  const total = Math.max(1, Number(limit) || 20);
  const count = Math.max(0, Math.min(total, Number(used) || 0));
  const danger = count >= 16;
  let pips = '';
  for (let i = 0; i < total; i++) {
    pips += `<i class="${i < count ? 'on' : ''}"></i>`;
  }
  return `<div class="hw-pip-meter${danger ? ' danger' : ''}" aria-label="Clues used ${count} of ${total}">
    <div class="hw-pip-head">
      <span>CLUES USED</span>
      <b>${count}<small>/${total}</small></b>
    </div>
    <div class="hw-pips" aria-hidden="true">${pips}</div>
  </div>`;
}

function thermometerHTML(clues, threshold) {
  const th = Math.max(1, Math.min(100, Number(threshold) || 95));
  const list = clues || [];
  const last = list[list.length - 1] || null;
  const best = list.reduce((acc, c) => (!acc || Number(c.score) > Number(acc.score) ? c : acc), null);
  const score = best ? Math.max(0, Math.min(100, Number(best.score) || 0)) : 0;
  const has = !!best;
  const zone = !has
    ? 'empty'
    : score >= th
      ? 'breach'
      : score >= 90
        ? 'siren'
        : score >= 70
          ? 'brass'
          : 'cool';
  const band = has ? scoreBand(best.score) : null;
  const lastBand = last ? scoreBand(last.score) : null;
  const showLastSep = last && best && (last.word !== best.word || last.score !== best.score);

  return `<div class="hw-thermo zone-${zone}" style="--pct:${score};--th:${th}">
    <div class="hw-thermo-top">
      <div class="hw-thermo-readout">
        <span class="hw-thermo-kicker">${has ? 'PEAK PROXIMITY' : 'SEMANTIC PROXIMITY'}</span>
        <div class="hw-thermo-val-row">
          <b class="hw-thermo-val">${has ? fmtScore(best.score) : '—'}</b>
          <span class="hw-thermo-band">${band ? esc(band.label) : 'AWAITING FIRST CLUE'}</span>
        </div>
      </div>
      <div class="hw-thermo-latest">
        ${
          last
            ? `<span class="hw-thermo-kicker">${showLastSep ? `LATEST CLUE (#${list.length})` : `BEST & LATEST (#${list.length})`}</span>
               <div class="hw-thermo-latest-word tone-${lastBand.key}">
                 <b>“${esc(last.word)}”</b>
                 <span class="hw-thermo-latest-pct">${fmtScore(last.score)}</span>
               </div>`
            : `<span class="hw-thermo-kicker">BREACH TARGET</span>
               <div class="hw-thermo-latest-word empty"><b>Hit ${th}% to open guessing</b></div>`
        }
      </div>
    </div>
    <div class="hw-thermo-track-wrap">
      <div class="hw-thermo-track">
        <div class="hw-thermo-zone z-brass" style="left:70%;width:20%"></div>
        <div class="hw-thermo-zone z-siren" style="left:90%;width:${Math.max(1, th - 90)}%"></div>
        <div class="hw-thermo-zone z-breach" style="left:${th}%;width:${Math.max(1, 100 - th)}%"></div>
        <div class="hw-thermo-fill" style="width:${score}%"></div>
        <div class="hw-thermo-gate" style="left:${th}%">
          <span class="hw-gate-flag">${th}% BREACH</span>
        </div>
      </div>
      <div class="hw-thermo-scale" aria-hidden="true">
        <span style="left:0%">0%</span>
        <span class="m-brass" style="left:70%">70% WARM</span>
        <span class="m-siren" style="left:90%">90% SIREN</span>
        <span class="m-gate" style="left:${th}%">${th}%</span>
      </div>
    </div>
  </div>`;
}

function clueLadderHTML(clues, { empty = 'Clues appear here as the setter scores them.', twoCol = false } = {}) {
  if (!clues || !clues.length) {
    return `<div class="hw-ladder-empty">${esc(empty)}</div>`;
  }
  const sorted = [...clues].sort((a, b) => b.score - a.score || b.stage - a.stage);
  return `<div class="hw-ladder${twoCol ? ' two-col' : ''}">${sorted
    .map((c, idx) => {
      const band = scoreBand(c.score);
      return `<div class="hw-ladder-row tone-${band.key}${idx === 0 ? ' top' : ''}">
        <b class="hw-ladder-score">${fmtScore(c.score)}</b>
        <span class="hw-ladder-word">${esc(c.word)}${c.auto ? ' <em>AUTO</em>' : ''}</span>
        <span class="hw-ladder-meta">${esc(band.label)} · S${c.stage}</span>
      </div>`;
    })
    .join('')}</div>`;
}

function wordLogHTML(events) {
  const resolved = (events || []).filter((e) => e.type === 'turn_resolved').slice().reverse();
  if (!resolved.length) {
    return `<div class="hw-wordlog-empty">Resolved words appear here.</div>`;
  }
  return `<div class="hw-wordlog-list">${resolved
    .map((ev) => {
      const clueFail = ev.reason === 'clue_fail';
      const winners = (ev.guesses || []).filter((g) => g.correct).map((g) => g.name);
      const cracked = !clueFail && winners.length > 0;
      const tone = clueFail ? 'fail' : cracked ? 'cracked' : 'banked';
      const badge = clueFail
        ? `−${ev.penalty ?? 2}`
        : cracked
          ? `+1 ×${winners.length}`
          : `+${ev.setterPoints ?? 0}`;
      const detail = clueFail
        ? `${ev.setterName} failed`
        : cracked
          ? winners.join(', ')
          : `${ev.setterName} banked`;
      return `<div class="hw-wordlog-row tone-${tone}">
        <span class="hw-wl-rd">W${ev.round}</span>
        <div class="hw-wl-main">
          <b>${esc(ev.hiddenWord)}</b>
          <small>${esc(detail)}</small>
        </div>
        <span class="hw-wl-badge">${esc(badge)}</span>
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
  const mark = v.setter?.position ?? 1;
  const setterCount = v.setter?.count ?? v.totalPlayers;
  const wordIndex = v.setter?.wordIndex ?? 1;
  const wordsPerSetter = v.setter?.wordsPerSetter ?? v.wordsPerSetter ?? 3;

  if (step === 'pick') {
    return `<div class="hw-tv-panel step-pick">
      <div class="hw-panel-kicker">TURN ${v.round} OF ${v.totalRounds} · CYCLE ${v.cycle ?? 1} OF ${wordsPerSetter}</div>
      <h2 class="hw-panel-title">${esc(setterName)} IS PICKING</h2>
      <div class="hw-backs" aria-hidden="true">${'<div class="hw-back"><span>?</span></div>'.repeat(wordsPerSetter)}</div>
      <p class="hw-panel-sub">Player #${mark} of ${setterCount} picks 1 secret word from their hand (word ${wordIndex}/${wordsPerSetter}). Clues must reach ${v.threshold}%.</p>
    </div>`;
  }

  if (step === 'clue') {
    return `<div class="hw-tv-panel step-clue">
      <div class="hw-clue-stage-head">
        <div class="hw-panel-kicker">STAGE ${v.stage} OF ${v.maxStages} · ${esc(setterName)} SETS · MUST REACH ${v.threshold}%</div>
        ${cluePipsHTML(v.stageClues, v.clueLimit)}
      </div>
      ${thermometerHTML(clues, v.threshold)}
      <div class="hw-tv-ladder-full">
        <div class="hw-ladder-head">
          <h3>RANKED CLUE LADDER</h3>
          <span>${clues.length} clue${clues.length === 1 ? '' : 's'} scored · ${v.threshold}% opens · ${v.clueLimit} clues or clock out = −${v.penalty ?? 2}</span>
        </div>
        ${clueLadderHTML(clues, { empty: 'Clues appear here ranked by similarity as the setter scores them.', twoCol: true })}
      </div>
    </div>`;
  }

  if (step === 'guess') {
    const guessers = v.guessers || Math.max(1, v.totalPlayers - 1);
    const pct = Math.round(((v.submittedCount || 0) / guessers) * 100);
    const stg = Math.max(1, Math.min(STAGE_BANK.length - 1, v.stage || 1));
    const bonusIfMiss = STAGE_BONUS[stg] ?? 2;
    const bankIfMiss = STAGE_BANK[stg] ?? 2;
    return `<div class="hw-tv-panel step-guess">
      <div class="hw-tv-clue-grid">
        <div class="hw-tv-guess-wrap">
          <div class="hw-panel-kicker">STAGE ${v.stage} OF ${v.maxStages} · TIMED GUESSING WINDOW</div>
          <h2 class="hw-panel-title">GUESS THE WORD</h2>
          <div class="hw-big-count"><b>${v.submittedCount || 0}</b><span>/ ${guessers} LOCKED IN</span></div>
          <div class="hw-progress hw-tv-progress"><div style="width:${pct}%"></div></div>
          ${namesChips(v.lockedNames, v.waitingNames)}
          <p class="hw-panel-sub">Every right guess scores <b>+1</b> (order doesn’t matter). If nobody gets it: <b>${esc(setterName)}</b> scores <b>+${bonusIfMiss}</b> (${bankIfMiss} total)${v.stage < v.maxStages ? ' — same word continues' : ' — turn over'}.</p>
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
    return `<div class="hw-tv-panel step-result"><div class="hw-panel-kicker">WORD ${v.round}</div><h2 class="hw-panel-title">RESOLVING…</h2></div>`;
  }
  const someoneRight = (tr.correctIds || []).length > 0;
  const clueFail = tr.reason === 'clue_fail';
  const names = (tr.guesses || []).filter((g) => g.correct).map((g) => g.name);
  let rightCol = '';
  if (clueFail) {
    const cause =
      tr.clueFailReason === 'timeout'
        ? 'Clue clock ran out'
        : tr.clueFailReason === 'host'
          ? 'Host ended the clue stage'
          : '20 clues without 95%';
    const best = (tr.clues || []).reduce((m, c) => Math.max(m, Number(c.score) || 0), 0);
    rightCol = `<div class="hw-result-guesses">
      <div class="hw-result-guesses-head"><span>CLUE STAGE</span><span>DETAIL</span><span>PTS</span></div>
      <div class="hw-result-row right"><span class="nm">${esc(tr.setterName)}</span><span class="wd">${esc(cause)} · ${tr.clues?.length || 0} clues · best ${fmtScore(best)}</span><span class="pt">−${tr.penalty}</span></div>
    </div>`;
  } else {
    const rows = (tr.guesses || [])
      .map(
        (g) => `<div class="hw-result-row ${g.correct ? 'right' : ''}">
          <span class="nm"><span class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, g), { size: 22, animated: true, decorative: true })}<span>${esc(g.name)}</span></span></span>
          <span class="wd">${esc((g.words || []).join(' / ') || '—')}</span>
          <span class="pt">${g.correct ? `+${g.points}` : '—'}</span>
        </div>`,
      )
      .join('');
    rightCol = `<div class="hw-result-guesses">
      <div class="hw-result-guesses-head"><span>PLAYER</span><span>ANSWER</span><span>PTS</span></div>
      ${rows}
    </div>`;
  }
  const awards = (tr.stageAwards || []).map((a) => `stage ${a.stage}: +${a.points} → ${a.total}`).join(' · ');
  return `<div class="hw-tv-panel step-result">
    <div class="hw-panel-kicker">WORD ${tr.round} OF ${v.totalRounds} · WORD REVEAL · STAGE ${tr.stage} OF ${v.maxStages}</div>
    <div class="hw-result-grid">
      <div class="hw-result-word ${clueFail ? 'failed' : someoneRight ? 'cracked' : 'banked'}">
        <span class="lbl">THE HIDDEN WORD WAS</span>
        <b>${esc(tr.hiddenWord)}</b>
        <p>${
          clueFail
            ? `<b>${esc(tr.setterName)}</b> failed to reach ${v.threshold}% — loses <b>${tr.penalty}</b> pts · next player takes over`
            : someoneRight
              ? `<b>${esc(names.join(', '))}</b> guessed it (+1 each)${tr.setterPoints ? ` · ${esc(tr.setterName)} kept ${tr.setterPoints} from earlier` : ` · ${esc(tr.setterName)} gets 0`}`
              : `Nobody guessed it — <b>${esc(tr.setterName)}</b> banked <b>+${tr.setterPoints}</b> (+2 / +4 / +6)`
        }</p>
        ${awards ? `<span class="awards">${esc(awards)}</span>` : ''}
      </div>
      ${rightCol}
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
  const wi = v.setter?.wordIndex ?? 1;
  const wp = v.setter?.wordsPerSetter ?? v.wordsPerSetter ?? 3;
  if (waiting) {
    nowLine = `TURN ${v.round} RESOLVED — WAITING FOR THE HOST TO START TURN ${v.nextRound ?? v.round + 1}`;
  } else if (step === 'pick') {
    nowLine = `TURN ${v.round} OF ${v.totalRounds} · ${String(setterName).toUpperCase()} (#${v.setter?.position ?? 1}) IS PICKING — WORD ${wi} OF ${wp}`;
  } else if (step === 'clue') {
    nowLine = `STAGE ${v.stage} OF ${v.maxStages} · ${String(setterName).toUpperCase()} MUST REACH ${v.threshold}% — ${v.stageClues} / ${v.clueLimit} CLUES${last ? ` · LAST “${String(last.word).toUpperCase()}” ${fmtScore(last.score)}` : ''}`;
  } else if (step === 'guess') {
    nowLine = `STAGE ${v.stage} OF ${v.maxStages} · GUESSING OPEN — ${v.submittedCount || 0} / ${v.guessers || Math.max(1, v.totalPlayers - 1)} LOCKED IN`;
  } else if (step === 'result') {
    const tr = v.turnResult;
    nowLine = tr
      ? `WORD ${tr.round} RESULT — “${String(tr.hiddenWord).toUpperCase()}”${tr.reason === 'clue_fail' ? ` · CLUE STAGE FAILED (−${tr.penalty})` : ''}`
      : `WORD ${v.round} RESULT`;
  } else {
    nowLine = `WORD ${v.round}`;
  }

  const board = (v.standings || [])
    .map(
      (s) => `<div class="hw-board-row ${s.rank === 1 ? 'lead' : ''}">
        <span class="rk">${s.rank}</span>
        <b class="nm"><span class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, s), { size: 24, animated: true, decorative: true })}<span>${esc(s.name)}</span></span></b>
        <span class="sub">${s.correctGuesses}✓${s.extrasPaid ? ` · ${s.extrasPaid} extra` : ''}</span>
        <span class="sc">${s.score}</span>
      </div>`,
    )
    .join('');

  const scorerLabel = v.scorer?.label || 'AI word similarity';
  const toneClass = t.paused ? 'paused' : waiting ? 'waiting' : '';
  const clueMins = Math.max(1, Math.round((v.durations?.clue || 600000) / 60000));

  return `
    <div class="hw-tv-dash ${toneClass}">
      <h1 class="sr-only">Hidden Word — word ${v.round} of ${v.totalRounds} — ${esc(stepLabel(step))}</h1>
      <header class="hw-tv-top">
        <div class="hw-tv-brand">
          <span class="hw-tv-mark" aria-hidden="true">H</span>
          <div>
            <div class="hw-tv-title">HIDDEN WORD</div>
            <div class="hw-tv-sub">ROOM ${esc(payload.room.code)} · ${payload.room.playerCount} PLAYERS</div>
          </div>
        </div>
        <div class="hw-tv-round">
          <span class="lbl">WORD</span>
          <span class="num">${v.round}<small>/${v.totalRounds}</small></span>
          <span class="hw-tv-stepchip step-${esc(step)}">${esc(stepLabel(step))}</span>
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
          <div class="hw-rail-sec hw-rail-standings">
            <div class="dash-sec-head"><h3>STANDINGS</h3><span>guesses + banked</span></div>
            <div class="hw-board">${board}</div>
          </div>
          <div class="hw-rail-sec hw-rail-wordlog">
            <div class="dash-sec-head"><h3>WORD LOG</h3><span>latest first</span></div>
            ${wordLogHTML(v.events)}
          </div>
          <div class="hw-rail-threshold"><span>OPENS AT ${v.threshold}%</span><b>${esc(scorerLabel)}</b></div>
        </aside>
      </div>
      <footer class="hw-tv-foot">
        <span>Setter must keep clueing until ${v.threshold}% · ${v.clueLimit} clues or the ${clueMins}-min clock runs out costs −${v.penalty ?? 2} &amp; the next setter starts.</span>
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
        kicker: `HIDDEN WORD · TURN ${ev.round} OF ${ev.totalRounds} · CYCLE ${ev.cycle ?? 1}`,
        title: `TURN ${ev.round}`,
        name: ev.setterName,
        sub: `Player #${ev.setterPosition ?? 1} of ${ev.setterCount ?? 8} picks word ${ev.wordIndex ?? 1} of ${ev.wordsPerSetter ?? 3}.`,
        foot: 'Rotate #1 → #N · hit 95% to open guessing',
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
        kicker: `STAGE ${ev.stage} · GUESSING WINDOW OPEN`,
        title: 'GUESS THE WORD',
        sub: `A clue hit ${ev.threshold}% — every other player submits before time runs out.`,
        foot: 'Not first-to-guess · every right guess gets +1',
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
        kicker: `STAGE ${ev.prevStage} UNGUESSED · +${ev.added} PTS`,
        title: `STAGE ${ev.stage}`,
        name: ev.setterName,
        sub: `scored +${ev.added} (${ev.setterPoints} total)! Stump them again for +${ev.nextBonus ?? 4} extra (${ev.stageWorth} total).`,
        foot: 'Same hidden word · reach 95% again to reopen guessing',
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
  if (typeof sound?.playProximityHit === 'function') {
    sound.playProximityHit(ev.score, ev.threshold || 95);
  } else if (hit) {
    sound?.playStinger?.(true);
  } else {
    sound?.playCardFlip?.();
  }
  const extra = `<div class="hw-rv-score tone-${band.key}">
      <b>${fmtScore(ev.score)}</b>
      <span>${esc(band.label)}${ev.auto ? ' · AUTO-REVEALED' : ''}</span>
    </div>`;
  showReveal(
    bigReveal({
      tone: hit ? 'mint' : band.key === 'paper' ? 'plain' : band.key,
      kicker: `STAGE ${ev.stage} · CLUE ${ev.stageClueIndex ?? ev.clueIndex}`,
      tag: hit ? 'THRESHOLD HIT' : `MUST REACH ${ev.threshold || 95}%`,
      title: String(ev.word).toUpperCase(),
      extra,
      sub: hit
        ? `The clue hit the ${ev.threshold || 95}% line — guessing opens now.`
        : `${esc(band.label)} — the setter keeps giving clues.`,
    }),
    { tone: hit ? 'mint' : band.key === 'paper' ? 'plain' : band.key },
  );
  await wait(hit ? 1600 : 1100);
}

async function revealTurnResolved(ev) {
  if (ev.reason === 'clue_fail') {
    sound?.playStinger?.(false);
    sound?.playStageSlam?.();
    const cause =
      ev.clueFailReason === 'timeout'
        ? 'Clue clock ran out'
        : ev.clueFailReason === 'host'
          ? 'Host ended the clue stage'
          : '20 clues without reaching 95%';
    const best = (ev.clues || []).reduce((m, c) => Math.max(m, Number(c.score) || 0), 0);
    const clueInfo = ev.clues?.length ? `${ev.clues.length} clue${ev.clues.length === 1 ? '' : 's'} · best ${fmtScore(best)}` : 'no clues scored';
    showReveal(
      bigReveal({
        tone: 'flame',
        kicker: `WORD ${ev.round} OF ${ev.totalRounds} · CLUE STAGE FAILED`,
        tag: `−${ev.penalty} PTS`,
        title: String(ev.hiddenWord).toUpperCase(),
        extra: `<div class="hw-rv-guesses"><div class="hw-rv-guess"><span class="nm">${esc(ev.setterName)}</span><span class="wd">${esc(cause)} · ${esc(clueInfo)}</span><span class="pt">−${ev.penalty}</span></div></div>`,
        sub: `${ev.setterName} loses ${ev.penalty} points — the next player in draw order takes over.`,
        foot: `Turn ${ev.round} of ${ev.totalRounds}`,
      }),
      { tone: 'flame', fx: 'shake' },
    );
    await wait(2800);
    return;
  }
  const names = (ev.guesses || []).filter((g) => g.correct).map((g) => g.name);
  const someoneRight = names.length > 0;
  const chips = (ev.guesses || [])
    .map(
      (g) => `<div class="hw-rv-guess ${g.correct ? 'right' : ''}">
        <span class="nm"><span class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, g), { size: 22, animated: true, decorative: true })}<span>${esc(g.name)}</span></span></span>
        <span class="wd">${esc((g.words || []).join(' / ') || '—')}</span>
        <span class="pt">${g.correct ? `+${g.points}` : '—'}</span>
      </div>`,
    )
    .join('');
  sound?.playStinger?.(someoneRight);
  showReveal(
    bigReveal({
      tone: someoneRight ? 'mint' : 'spot',
      kicker: `WORD ${ev.round} OF ${ev.totalRounds} · WORD REVEAL`,
      tag: `STAGE ${ev.stage}`,
      title: String(ev.hiddenWord).toUpperCase(),
      extra: `<div class="hw-rv-guesses">${chips}</div>`,
      sub: someoneRight
        ? `${names.join(', ')} guessed it (+1 each)${ev.setterPoints ? ` · ${ev.setterName} kept ${ev.setterPoints}` : ` · ${ev.setterName} gets 0`}.`
        : `Nobody guessed it — ${ev.setterName} banked ${ev.setterPoints} points (+2 / +4 / +6)!`,
      foot: `Turn ends · next player in draw order gives clues`,
    }),
    { tone: someoneRight ? 'mint' : 'spot' },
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
        ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 32, animated: true, decorative: true })}
        <span class="who"><b>${esc(p.name)}</b><small>${p.score} pts · ${p.correctGuesses} correct · ${p.extrasPaid} extra paid</small></span>
        <span class="score">${p.score}</span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}<small>◆ GEMS</small></span>
      </div>`,
    )
    .join('');
  return `<div class="hw-tv-result-wrap">
    ${confetti(40)}
    <div class="hw-tv-result">
      <header class="hw-tvr-head">
        <div class="eyebrow">HIDDEN WORD · GAME OVER · ${res.wordsPlayed ?? res.totalRounds} WORD${(res.wordsPlayed ?? res.totalRounds) === 1 ? '' : 'S'}</div>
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
      sound?.playTick?.(sec);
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
