// Remove One — phone UI ("Game Night Broadcast").
// Stage-first: persistent stage bar (ROUND · step · 4-step stepper · clock),
// one dominant task per step (choose cards / keep one / round result),
// progressive disclosure (table pairs, score breakdown, rules) and sound+haptic
// cues on every stage change. No blocking alerts — the stage itself is the feedback.
import { STEP_LABELS, renderRulesHTML } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { stageSteps } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let busy = false;
let selected = []; // cards picked in the play step
let keepSelected = null; // card picked in the keep step
let showScores = false;
let lastStepKey = '';
let lastRenderSig = '';
let tickTimer = null;
let flash = null; // { text, tone }
let flashTimer = null;
let lastDrawnCount = 0;

const STAGES = ['Draw', 'Play 2', 'Keep 1', 'Result'];
// Card-back lock for locked-in choices: the phone never shows a locked card's
// number again, so a neighbour peeking at the screen learns nothing.
const LOCK_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="10.6" width="14" height="9.4" rx="2.4" fill="currentColor"/><path d="M8.2 10.6V8a3.8 3.8 0 0 1 7.6 0v2.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('ro-player');
  resetState();
  tickTimer = setInterval(tick, 200);
}

function resetState() {
  payload = null;
  view = null;
  busy = false;
  selected = [];
  keepSelected = null;
  showScores = false;
  lastStepKey = '';
  lastRenderSig = '';
  flash = null;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = null;
  lastDrawnCount = 0;
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = null;
  closeOverlays();
  root = null;
  ctx = null;
}

function closeOverlays() {
  document.querySelectorAll('.ro-rules-overlay').forEach((el) => el.remove());
}

function tick() {
  if (root && view && view.phase === 'playing') tickCountdowns(root, skew);
}

function sfx(name, ...args) {
  try {
    if (ctx?.sound && typeof ctx.sound[name] === 'function') ctx.sound[name](...args);
  } catch {}
}

function vibe(pattern) {
  try {
    if (ctx?.haptic) ctx.haptic(pattern);
  } catch {}
}

function soundBtnHTML() {
  const muted = !!ctx?.sound?.muted;
  return `<button type="button" class="snd-btn" data-sound-toggle aria-pressed="${muted ? 'true' : 'false'}" aria-label="${muted ? 'Unmute sound' : 'Mute sound'}">${muted ? '🔇' : '🔊'}</button>`;
}

function setFlash(text, tone = 'spot') {
  flash = { text, tone };
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flash = null;
    flashTimer = null;
    // Remove only the flash banner so we never tear down interactive card
    // buttons while the player is tapping them.
    if (root) root.querySelector('.ro-flash')?.remove();
  }, 2000);
}

// Fingerprint of everything rendered in the active playing DOM that affects
// this player's interactive UI. When another player or bot submits while this
// player is still picking cards, the fingerprint stays identical so we do NOT
// wipe root.innerHTML underneath their finger.
function renderSigFor(v) {
  if (!v) return '';
  if (v.phase !== 'playing') return '';
  const you = v.you || {};
  const locked = (v.step === 'play' && you.playSubmitted) || (v.step === 'keep' && you.keepSubmitted);
  return JSON.stringify([
    v.round,
    v.step,
    !!v.awaitingNextRound,
    !!v.timer?.paused,
    !!you.playSubmitted,
    !!you.keepSubmitted,
    you.score,
    you.marks,
    you.checkpoints,
    (you.cards || []).map((c) => `${c.number}:${c.status}`),
    you.keepOptions || null,
    v.step === 'result' ? v.lastRound?.round : null,
    locked ? v.submittedCount : null,
    locked ? v.waitingNames : null,
    showScores ? (v.standings || []).map((s) => `${s.id}:${s.score}:${s.cardsLeft}`) : null,
  ]);
}

function update(p, skewMs) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(skewMs) ? skewMs : p.serverNow - Date.now();
  view = p.view;
  if (!view) return;

  if (view.phase === 'dealing') {
    if (view.drawn && view.drawnCount >= view.totalPlayers && lastDrawnCount < view.totalPlayers) {
      sfx('playAllDrawn');
    }
    lastDrawnCount = view.drawnCount || 0;
  }

  const stepKey =
    view.phase === 'dealing' ? 'dealing' : view.phase === 'ended' ? 'ended' : `${view.round}:${view.step}`;
  const stepChanged = stepKey !== lastStepKey;
  if (stepChanged) {
    const prev = lastStepKey;
    lastStepKey = stepKey;
    lastRenderSig = '';
    busy = false;
    selected = [];
    keepSelected = null;
    showScores = false;
    if (view.phase === 'playing' && view.step === 'play' && view.you?.available?.length === 2) {
      selected = view.you.available.slice(0, 2);
    }
    onStepChange(prev, stepKey);
  }

  if (view.phase === 'playing' && view.you) {
    if (view.step === 'play') {
      const avail = new Set(view.you.cards.filter((c) => c.status === 'available').map((c) => c.number));
      selected = selected.filter((n) => avail.has(n));
    } else if (view.step === 'keep') {
      if (keepSelected != null && !(view.you.keepOptions || []).includes(keepSelected)) keepSelected = null;
    }

    const sig = renderSigFor(view);
    if (!stepChanged && sig === lastRenderSig && root.firstElementChild) {
      // Nothing visible to this player changed (e.g. a bot/peer locked in):
      // keep existing buttons intact so taps are never swallowed, and just
      // keep the clock ticking cleanly.
      tickCountdowns(root, skew);
      return;
    }
    lastRenderSig = sig;
  } else {
    lastRenderSig = '';
  }
  render();
}

// Sound + haptic + short stage flash whenever a new step begins.
function onStepChange(prev, next) {
  if (!prev) return;
  const id = next.split(':')[1] || next;
  if (id === 'play') {
    sfx('playRound');
    vibe([30, 40, 30]);
    setFlash(`ROUND ${view.round} · PLAY TWO`, 'spot');
  } else if (id === 'keep') {
    sfx('playReveal');
    vibe([30, 50, 30]);
    setFlash('ALL PAIRS IN · KEEP ONE', 'sky');
  } else if (id === 'result') {
    const r = view.lastRound;
    if (r?.checkpoint) sfx('playCheckpoint');
    else if (r?.winnerId) sfx('playStinger', true);
    else sfx('playStinger', false);
    vibe([30, 50, 30]);
  } else if (id === 'ended') {
    sfx('playWin');
    vibe([40, 60, 40, 60, 80]);
  } else if (id === 'dealing') {
    sfx('playAlert');
  }
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function render() {
  if (!root || !view) return;
  if (view.phase === 'dealing') {
    root.innerHTML = renderDealing();
    bindDealing();
    return;
  }
  if (view.phase === 'ended') {
    root.innerHTML = renderEnded();
    bindCommon();
    return;
  }
  lastRenderSig = renderSigFor(view);
  root.innerHTML = renderPlaying();
  bindPlaying();
  tickCountdowns(root, skew);
}

function renderHead() {
  const t = view.timer || {};
  const waiting = !!view.awaitingNextRound;
  const idx = view.step === 'play' ? 1 : view.step === 'keep' ? 2 : 3;
  return `
    <header class="ro-head">
      <h1 class="sr-only">Remove One — round ${view.round} of ${view.totalRounds}</h1>
      <div class="ro-head-top">
        <div class="ro-head-l">
          <span class="ro-round">ROUND ${view.round}<small> / ${view.totalRounds}</small></span>
          <span class="ro-step step-${esc(view.step)}">${esc(STEP_LABELS[view.step] || view.step)}</span>
        </div>
        <div class="ro-head-r">
          ${soundBtnHTML()}
          <button class="ro-icon-btn" id="ro-rules-btn" aria-label="How to play" title="How to play">?</button>
          <div class="ro-clock ${t.paused ? 'paused' : ''} ${waiting ? 'waiting' : ''}">
            <div class="ro-clock-time" ${timerAttrs(t, view.roundMs, skew)}>--:--</div>
            <div class="ro-clock-label">${waiting ? 'WAITING' : t.paused ? 'PAUSED' : 'LEFT'}</div>
          </div>
        </div>
      </div>
      <div class="ro-steps">${stageSteps(STAGES, idx)}</div>
    </header>`;
}

function renderStrip() {
  const you = view.you;
  return `
    <div class="ro-strip">
      <div class="ro-you-score">
        <span class="lbl">YOUR SCORE</span>
        <b>${you.score}</b>
        <small>${you.marks} mark${you.marks === 1 ? '' : 's'} · ${you.checkpoints} checkpoint${you.checkpoints === 1 ? '' : 's'}</small>
      </div>
      <button class="ro-standings-btn" id="ro-standings-btn">STANDINGS</button>
    </div>`;
}

function renderPlayStep() {
  const you = view.you;
  const n = view.totalPlayers;
  if (you.playSubmitted) {
    const pct = Math.round((view.submittedCount / n) * 100);
    const choosing = view.waitingNames || [];
    return `<section class="ro-panel locked">
      <div class="eyebrow">STEP 1 OF 2 · LOCKED IN</div>
      <div class="ro-locked-cards" role="img" aria-label="Your 2 locked-in cards are hidden">
        <div class="ro-mini is-back"><span class="ro-back-ico">${LOCK_ICON}</span></div>
        <div class="ro-mini is-back"><span class="ro-back-ico">${LOCK_ICON}</span></div>
      </div>
      <h2 class="ro-h2">Waiting for the table…</h2>
      <p class="ro-sub">Your 2 cards are locked in face down — hidden on your phone so nobody peeking can see them.</p>
      <div class="ro-progress"><div class="ro-progress-bar" style="width:${pct}%"></div></div>
      <p class="ro-progress-text">${view.submittedCount} of ${n} locked in${choosing.length ? ` · choosing: ${esc(choosing.join(', '))}` : ''}</p>
    </section>`;
  }
  const count = selected.length;
  const cards = you.cards
    .map((c) => {
      const isSel = selected.includes(c.number);
      const disabled = c.status !== 'available';
      const label = c.status === 'used' ? 'used' : c.status === 'held' ? 'on hold' : isSel ? 'selected' : 'in hand';
      return `<button class="ro-card ${esc(c.status)} ${isSel ? 'selected' : ''}" data-card="${c.number}" ${disabled || busy ? 'disabled' : ''} aria-pressed="${isSel}" aria-label="Card ${c.number} — ${label}">
        <b>${c.number}</b><span>${label}</span>
      </button>`;
    })
    .join('');
  return `<section class="ro-panel">
    <div class="eyebrow">STEP 1 OF 2 · PLAY TWO</div>
    <h2 class="ro-h2">Choose two cards to play face down</h2>
    <p class="ro-sub">Nobody sees them until everyone locks in.</p>
    <div class="ro-hand">${cards}</div>
    <button class="btn primary big" id="ro-play-confirm" ${count === 2 && !busy ? '' : 'disabled'}>
      ${count === 2 ? `LOCK IN ${Math.min(...selected)} &amp; ${Math.max(...selected)}` : `SELECT ${2 - count} MORE CARD${2 - count === 1 ? '' : 'S'}`}
    </button>
  </section>`;
}

function renderKeepStep() {
  const you = view.you;
  const n = view.totalPlayers;
  if (you.keepSubmitted) {
    const pct = Math.round((view.submittedCount / n) * 100);
    const choosing = view.waitingNames || [];
    return `<section class="ro-panel locked">
      <div class="eyebrow">STEP 2 OF 2 · KEPT</div>
      <div class="ro-locked-cards" role="img" aria-label="Your kept card is hidden">
        <div class="ro-mini is-back"><span class="ro-back-ico">${LOCK_ICON}</span></div>
      </div>
      <h2 class="ro-h2">Waiting for the table…</h2>
      <p class="ro-sub">Your kept card is locked in and hidden on your phone. Choices stay sealed until everyone picks.</p>
      <div class="ro-progress"><div class="ro-progress-bar" style="width:${pct}%"></div></div>
      <p class="ro-progress-text">${view.submittedCount} of ${n} have kept${choosing.length ? ` · choosing: ${esc(choosing.join(', '))}` : ''}</p>
    </section>`;
  }
  const opts = you.keepOptions || [];
  const cards = opts
    .map(
      (num) =>
        `<button class="ro-card big ${keepSelected === num ? 'selected' : ''}" data-keep="${num}" ${busy ? 'disabled' : ''} aria-pressed="${keepSelected === num}">
          <b>${num}</b><span>${keepSelected === num ? 'keeping' : 'keep?'}</span>
        </button>`,
    )
    .join('');
  return `<section class="ro-panel">
    <div class="eyebrow">STEP 2 OF 2 · KEEP ONE</div>
    <h2 class="ro-h2">Keep one. Return the other.</h2>
    <p class="ro-sub">Duplicate kept numbers are void. Lowest unique wins.</p>
    <div class="ro-keep-choice">${cards}</div>
    <button class="btn primary big" id="ro-keep-confirm" ${keepSelected != null && !busy ? '' : 'disabled'}>
      ${keepSelected != null ? `KEEP CARD ${keepSelected}` : 'CHOOSE ONE CARD TO KEEP'}
    </button>
  </section>`;
}

function renderTable() {
  const rs = view.roundState;
  if (!rs || rs.step !== 'keep' || !rs.played) return '';
  const rows = rs.played
    .map(
      (r) => `<div class="ro-table-row ${r.playerId === view.you.id ? 'you' : ''}">
        <span class="nm">${esc(r.name)}${r.playerId === view.you.id ? ' <em>you</em>' : ''}</span>
        <span class="pair"><i>${r.cards[0]}</i><i>${r.cards[1]}</i></span>
      </div>`,
    )
    .join('');
  return `<details class="card ro-table">
    <summary class="ro-table-sum"><h3>The table</h3><span class="muted small">round ${rs.round} · eyes on TV · tap to peek</span></summary>
    <div class="ro-table-list">${rows}</div>
  </details>`;
}

function renderResultStep() {
  const r = view.lastRound;
  if (!r) return '';
  const voidSet = new Set(r.voidNumbers || []);
  const chips = r.kept
    .map((k) => {
      const isVoid = voidSet.has(k.number);
      const isWin = !!r.winnerId && k.playerId === r.winnerId;
      return `<div class="ro-kept-chip ${isVoid ? 'void' : ''} ${isWin ? 'win' : ''} ${k.playerId === view.you.id ? 'you' : ''}">
        <b>${k.number}</b>
        <span>${esc(k.name)}</span>
        <em>${isVoid ? 'VOID' : isWin ? `+${r.winningNumber} PTS` : 'KEPT'}</em>
      </div>`;
    })
    .join('');
  const cp = r.checkpoint
    ? `<div class="ro-checkpoint-card">
        <div class="eyebrow">CHECKPOINT · ROUND ${r.checkpoint.round}</div>
        <h3>${esc(r.checkpoint.championName)} is Safe</h3>
        <p>Tally <b>${r.checkpoint.championTally}</b> → <b>+${r.checkpoint.bonus}</b> toward the final score. Round points reset; marks stay.</p>
      </div>`
    : '';
  const reset =
    r.deckReset && r.round < view.totalRounds
      ? `<div class="ro-reset-note">Deck reset — all 8 cards return for round ${r.round + 1}.</div>`
      : '';
  const head = r.winnerId
    ? `${esc(r.winnerName)} wins with ${r.winningNumber}`
    : 'No winner — every number was void';
  const sub = r.winnerId
    ? `+${r.winningNumber} card point${r.winningNumber === 1 ? '' : 's'} and +1 victory mark.`
    : 'Duplicates cancel out; nothing scores this round.';
  return `<section class="ro-panel ro-result-step">
    <div class="eyebrow">ROUND ${r.round} · RESULT</div>
    <h2 class="ro-h2 ro-winner-line">${head}</h2>
    <p class="ro-sub">${sub}</p>
    <div class="ro-kept-grid">${chips}</div>
    ${cp}${reset}
    <div class="ro-next-line ${view.awaitingNextRound ? 'waiting' : ''}">${view.awaitingNextRound ? `Waiting for the host to start Round ${view.nextRound ?? r.round + 1}…` : 'Next round starting…'}</div>
  </section>`;
}

function renderPlaying() {
  let body = '';
  let extra = '';
  if (view.step === 'play') body = renderPlayStep();
  else if (view.step === 'keep') {
    body = renderKeepStep();
    extra = renderTable();
  } else {
    body = renderResultStep();
  }
  return `
    <div class="ro-shell step-${esc(view.step)}">
      ${renderHead()}
      ${view.awaitingNextRound ? `<div class="ro-banner waiting"><b>ROUND ${view.nextRound ?? view.round + 1} IS READY</b><span>Waiting for the host to start it.</span></div>` : ''}
      ${view.timer?.paused ? '<div class="ro-banner paused"><b>PAUSED</b><span>The host stopped the clock.</span></div>' : ''}
      <main class="ro-main">
        ${renderStrip()}
        ${flash ? `<div class="ro-flash ${esc(flash.tone)}" aria-hidden="true">${esc(flash.text)}</div>` : ''}
        ${body}
        ${extra}
      </main>
      ${renderSheet()}
    </div>`;
}

function renderSheet() {
  if (!showScores) return '';
  const rows = (view.standings || [])
    .map(
      (s) => `<div class="ro-stand-row ${s.isYou ? 'you' : ''}">
        <span class="rk">${s.rank}</span>
        <span class="nm">${esc(s.name)}${s.isYou ? ' <em>you</em>' : ''}</span>
        <span class="det">${s.cardPoints} card · ${s.marks}m · ${s.checkpoints}cp · ${s.cardsLeft} in hand</span>
        <b class="sc">${s.score}</b>
      </div>`,
    )
    .join('');
  const sch = view.schedule || {};
  return `<div class="ro-sheet-backdrop" data-close-sheet="1">
    <div class="ro-sheet" role="dialog" aria-modal="true" aria-label="Standings">
      <div class="ro-sheet-head">
        <div><div class="eyebrow">ROUND ${view.round} / ${view.totalRounds}</div><h3>Standings</h3></div>
        <button class="ro-icon-btn" data-close-sheet="1" aria-label="Close standings">✕</button>
      </div>
      <p class="hint">Score = card points + marks + 2 per checkpoint title.</p>
      <div class="ro-stand-list">${rows}</div>
      <div class="ro-schedule">
        <span>Cycle ${view.cycle}/${view.totalCycles}</span>
        <span>Next checkpoint · R${sch.nextCheckpointRound}</span>
        <span>Deck reset · R${sch.nextDeckResetRound}</span>
      </div>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// THE DRAW — stage 1
// ---------------------------------------------------------------------------

function renderDealing() {
  const you = view.you;
  const bar = `
    <header class="ro-head deal-head">
      <h1 class="sr-only">Remove One — the draw</h1>
      <div class="ro-head-top">
        <div class="ro-head-l">
          <span class="ro-round">STAGE 1 OF 4</span>
          <span class="ro-step step-deal">The draw</span>
        </div>
        <div class="ro-head-r">
          ${soundBtnHTML()}
          <button class="ro-icon-btn" id="ro-rules-btn" aria-label="How to play" title="How to play">?</button>
        </div>
      </div>
      <div class="ro-steps">${stageSteps(STAGES, 0)}</div>
    </header>`;
  if (!view.drawn || !you) {
    return `<div class="ro-deal">
      ${bar}
      <main class="ro-deal-body">
        <div class="eyebrow">REMOVE ONE</div>
        <h1 class="ro-deal-h1">THE <em>DRAW</em></h1>
        <p class="ro-deal-p">A private tie-break number. It only matters if players finish level on points.</p>
        <button class="ro-draw-card" id="ro-draw-btn" aria-label="Tap to draw your tie-break number">
          <span class="ro-draw-q" aria-hidden="true">?</span>
          <span class="ro-draw-t">TAP TO DRAW</span>
          <span class="ro-draw-s">Only you will see it</span>
        </button>
        <div class="ro-deal-progress"><span class="pulse-dot"></span>${view.drawnCount} of ${view.totalPlayers} players have drawn</div>
      </main>
    </div>`;
  }
  const all = view.drawnCount >= view.totalPlayers;
  const waitingOn = (view.players || []).filter((p) => !p.drawn).map((p) => p.name);
  return `<div class="ro-deal drawn">
    ${bar}
    <main class="ro-deal-body">
      <div class="eyebrow">YOUR PRIVATE NUMBER</div>
      <div class="ro-draw-reveal">
        <b>${you.draw}</b>
        <p>Lower draw wins any tie on score. Keep it on this phone.</p>
      </div>
      <div class="ro-deal-progress">${all ? 'ALL DRAWN — WAITING FOR THE HOST' : `${view.drawnCount} OF ${view.totalPlayers} DRAWN · WAITING ON ${esc(waitingOn.join(', ')) || '…'}`}</div>
    </main>
  </div>`;
}

// ---------------------------------------------------------------------------
// GAME OVER — final standings
// ---------------------------------------------------------------------------

function renderEnded() {
  const res = view.result;
  const bar = `
    <header class="ro-head ended-head">
      <h1 class="sr-only">Remove One — final standings</h1>
      <div class="ro-head-top">
        <div class="ro-head-l">
          <span class="ro-round">FINAL</span>
          <span class="ro-step step-result">Result</span>
        </div>
        <div class="ro-head-r">
          ${soundBtnHTML()}
          <button class="ro-icon-btn" id="ro-rules-btn" aria-label="How to play" title="How to play">?</button>
        </div>
      </div>
      <div class="ro-steps">${stageSteps(STAGES, 4)}</div>
    </header>`;
  if (!res) return `<div class="ro-ended">${bar}<p class="muted" style="padding:18px">Game over.</p></div>`;
  const youRow = res.players.find((p) => p.id === view.you.id);
  const delta = res.points[view.you.id] || 0;
  const rows = res.players
    .map(
      (p) => `<div class="ro-end-row ${p.id === view.you.id ? 'you' : ''} ${p.rank === 1 ? 'champ' : ''}">
        <span class="rk">${p.rank}</span>
        <div class="who">
          <b>${esc(p.name)}${p.id === view.you.id ? ' <em>you</em>' : ''}</b>
          <small>${p.cardPoints} card pts · ${p.marks} mark${p.marks === 1 ? '' : 's'} · ${p.checkpoints} checkpoint${p.checkpoints === 1 ? '' : 's'}</small>
        </div>
        <span class="score">${p.score}</span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}</span>
      </div>`,
    )
    .join('');
  return `<div class="ro-ended">
    ${bar}
    <div class="ro-end-body">
      <div class="ro-end-banner">
        <div class="eyebrow">REMOVE ONE · GAME OVER</div>
        <h1>${esc(res.winnerName)} wins</h1>
        <p>${esc(res.subline || '')}</p>
      </div>
      <div class="ro-end-you">You finished <b>#${youRow?.rank ?? '—'}</b> with a score of <b>${youRow?.score ?? 0}</b> — <span class="${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}">${delta > 0 ? '+' : ''}${delta} game point${Math.abs(delta) === 1 ? '' : 's'}</span>.</div>
      <section class="card ro-end-card">
        <div class="card-head"><h3>Final standings</h3><span class="muted small">${res.totalRounds} rounds</span></div>
        <div class="ro-end-list">${rows}</div>
      </section>
      <p class="footnote">Waiting for the host to return everyone to the session lobby…</p>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

function bindDealing() {
  bindCommon();
  const btn = root.querySelector('#ro-draw-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      btn.disabled = true;
      btn.classList.add('drawing');
      sfx('playTap');
      vibe(20);
      const res = await ctx.draw();
      busy = false;
      if (!res.ok) {
        ctx?.toast?.(res.error || 'Could not draw your number. Try again.', 'error');
        render();
      } else {
        sfx('playDraw');
      }
    });
  }
}

function bindCommon() {
  const rbtn = root.querySelector('#ro-rules-btn');
  if (rbtn) rbtn.addEventListener('click', () => {
    sfx('playTap');
    showRules();
  });
}

function bindPlaying() {
  bindCommon();

  const sbtn = root.querySelector('#ro-standings-btn');
  if (sbtn) {
    sbtn.addEventListener('click', () => {
      sfx('playTap');
      showScores = true;
      render();
    });
  }
  root.querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target !== el && el.classList.contains('ro-sheet-backdrop')) return;
      showScores = false;
      render();
    });
  });

  root.querySelectorAll('[data-card]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || !view?.you?.canPlay) return;
      const n = Number(btn.dataset.card);
      if (selected.includes(n)) selected = selected.filter((x) => x !== n);
      else if (selected.length < 2) selected = [...selected, n].sort((a, b) => a - b);
      else selected = [selected[1], n].sort((a, b) => a - b);
      sfx('playSelect');
      vibe(8);
      render();
    });
  });

  const playBtn = root.querySelector('#ro-play-confirm');
  if (playBtn) {
    playBtn.addEventListener('click', async () => {
      if (busy || selected.length !== 2) return;
      busy = true;
      render();
      const res = await ctx.send({ type: 'play', cards: [...selected].sort((a, b) => a - b) });
      busy = false;
      if (!res.ok) {
        ctx?.toast?.(res.error || 'That play failed.', 'error');
        sfx('playLose');
      } else {
        sfx('playLock');
        vibe(30);
      }
      render();
    });
  }

  root.querySelectorAll('[data-keep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || !view?.you?.canKeep) return;
      keepSelected = Number(btn.dataset.keep);
      sfx('playSelect');
      vibe(8);
      render();
    });
  });

  const keepBtn = root.querySelector('#ro-keep-confirm');
  if (keepBtn) {
    keepBtn.addEventListener('click', async () => {
      if (busy || keepSelected == null) return;
      busy = true;
      render();
      const res = await ctx.send({ type: 'keep', card: keepSelected });
      busy = false;
      if (!res.ok) {
        ctx?.toast?.(res.error || 'That choice failed.', 'error');
        sfx('playLose');
      } else {
        sfx('playLock');
        vibe(30);
      }
      render();
    });
  }
}

// ---------------------------------------------------------------------------
// Rules overlay (also used from the waiting room "Rules" button)
// ---------------------------------------------------------------------------

function showRules() {
  closeOverlays();
  const overlay = document.createElement('div');
  overlay.className = 'ro-rules-overlay';
  overlay.innerHTML = `
    <div class="ro-rules-panel" role="dialog" aria-modal="true" aria-label="Remove One rules">
      <header class="ro-rules-head">
        <div><div class="eyebrow">REMOVE ONE</div><h2>Rules &amp; how to play</h2></div>
        <button class="icon-btn" data-close-ro-rules="1" aria-label="Close rules">✕</button>
      </header>
      <div class="ro-rules-scroll">${renderRulesHTML()}</div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-ro-rules]')) overlay.remove();
  });
}

// Full rules HTML for the phone pre-game briefing screen (shell calls this
// while the room is in the `briefing` phase). Also the source for showRules.
export function briefingHTML() {
  return renderRulesHTML();
}

export default {
  mount,
  update,
  unmount,
  closeOverlays,
  showRules,
};
