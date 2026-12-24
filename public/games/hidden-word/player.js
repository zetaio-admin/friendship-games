// Hidden Word — phone UI ("Game Night Broadcast").
// Stage-first: persistent stage bar (TURN · step · 5-step stepper · clock),
// one dominant task per step (pick word / give clue / guess / reveal),
// progressive disclosure (clue history, standings, rules) and sound+haptic
// cues on every stage change. Big-reveal alert cards are driven by the public
// game events (same source as the TV) and are skippable / auto-dismissed.
import { renderRulesHTML, scoreBand, fmtScore } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { stageSteps, bigReveal } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let busy = false;
let pickedWord = null;
let clueDraft = '';
let guess1 = '';
let guess2 = '';
let showScores = false;
let lastStepKey = '';
let lastClueCount = 0;
let tickTimer = null;
let flash = null; // { text, tone }
let flashTimer = null;
let lastDrawnCount = 0;
let keyHandler = null;

// Big-reveal alerts driven by public game events
let seenEvents = new Set();
let eventsInit = false;
let alertQueue = [];
let alertActive = false;
let currentAlert = null;
let alertTimer = null;

const STAGES = ['Draw', 'Pick', 'Clue', 'Guess', 'Result'];
// Short chip labels so the stage bar fits a 320px phone without truncation.
const STEP_CHIPS = { pick: 'Pick', clue: 'Clues', guess: 'Guess', result: 'Reveal' };

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('hw-player');
  resetState();
  tickTimer = setInterval(tick, 200);
  keyHandler = onKey;
  window.addEventListener('keydown', keyHandler);
}

// Escape closes the standings sheet / rules overlay.
function onKey(e) {
  if (e.key !== 'Escape') return;
  if (showScores) {
    showScores = false;
    if (root) render();
    return;
  }
  document.querySelectorAll('.hw-rules').forEach((el) => el.remove());
}

function resetState() {
  payload = null;
  view = null;
  busy = false;
  pickedWord = null;
  clueDraft = '';
  guess1 = '';
  guess2 = '';
  showScores = false;
  lastStepKey = '';
  lastClueCount = 0;
  flash = null;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = null;
  lastDrawnCount = 0;
  seenEvents = new Set();
  eventsInit = false;
  alertQueue = [];
  alertActive = false;
  currentAlert = null;
  if (alertTimer) clearTimeout(alertTimer);
  alertTimer = null;
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  keyHandler = null;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = null;
  if (alertTimer) clearTimeout(alertTimer);
  alertTimer = null;
  seenEvents = new Set();
  eventsInit = false;
  alertQueue = [];
  alertActive = false;
  currentAlert = null;
  closeOverlays();
  root = null;
  ctx = null;
}

function closeOverlays() {
  document.querySelectorAll('.hw-rules, .hw-rules-overlay').forEach((el) => el.remove());
}

function tick() {
  if (root && view && view.phase === 'playing') tickCountdowns(root, skew);
}

function sfx(name, ...args) {
  try {
    if (ctx?.sound && typeof ctx.sound[name] === 'function') ctx.sound[name](...args);
  } catch {
    /* ignore audio errors */
  }
}

function vibe(pattern) {
  try {
    if (ctx?.haptic) ctx.haptic(pattern);
  } catch {
    /* ignore haptic errors */
  }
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
    if (root && view && view.phase === 'playing') render();
  }, 2000);
}

// ---------------------------------------------------------------------------
// Update loop
// ---------------------------------------------------------------------------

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
    render();
    return;
  }

  if (!eventsInit) {
    // First view of this game: everything already in the log is history, not news.
    seenEvents = new Set((view.events || []).map((e) => e.id));
    eventsInit = true;
  }
  processEvents();

  if (view.phase === 'ended') {
    alertQueue = [];
    alertActive = false;
    currentAlert = null;
    if (alertTimer) {
      clearTimeout(alertTimer);
      alertTimer = null;
    }
    showScores = false;
  }

  const stepKey =
    view.phase === 'ended' ? 'ended' : `${view.round}:${view.step}:${view.stage ?? 1}`;
  if (stepKey !== lastStepKey) {
    const prev = lastStepKey;
    lastStepKey = stepKey;
    busy = false;
    pickedWord = null;
    clueDraft = '';
    guess1 = '';
    guess2 = '';
    showScores = false;
    lastClueCount = (view.clues || []).length;
    onStepChange(prev, stepKey);
  }

  // Keep the picker valid if the envelope changes.
  if (pickedWord && view.you?.envelope && !view.you.envelope.includes(pickedWord)) pickedWord = null;

  // Subtle cue when a new clue lands (non-setters).
  const clueCount = (view.clues || []).length;
  if (view.phase === 'playing' && view.step === 'clue' && clueCount > lastClueCount && !view.you?.isSetter) {
    sfx('playSelect');
    vibe(10);
  }
  lastClueCount = clueCount;

  pumpAlerts();
  render();
}

// Sound + haptic + short stage flash whenever a new step begins.
function onStepChange(prev, next) {
  if (!prev) return;
  const step = next.split(':')[1] || next;
  const you = view.you;
  if (step === 'pick') {
    sfx('playRound');
    vibe([30, 40, 30]);
    setFlash(`WORD ${view.round} · ${String(view.setter?.name || '').toUpperCase()} SETS`, 'spot');
  } else if (step === 'clue') {
    if (you?.isSetter) {
      sfx('playSelect');
      setFlash(view.stage > 1 ? `STAGE ${view.stage} · GIVE A CLUE` : 'YOUR HIDDEN WORD IS SET', 'sky');
    } else {
      sfx('playAlert');
      setFlash(view.stage > 1 ? `STAGE ${view.stage} · CLUES OPEN` : 'CLUES ARE COMING', 'sky');
    }
    vibe([20, 30]);
  } else if (step === 'guess') {
    sfx('playAlert');
    vibe([30, 50, 30]);
    setFlash(you?.isSetter ? 'GUESSING IS OPEN' : 'GUESS THE WORD', 'spot');
  } else if (step === 'result') {
    flash = null;
    if (flashTimer) {
      clearTimeout(flashTimer);
      flashTimer = null;
    }
    const tr = view.turnResult;
    if (you?.isSetter) {
      if (tr?.reason === 'clue_fail') sfx('playLose');
      else if (tr?.reason === 'exhausted') sfx('playCheckpoint');
      else sfx('playLose');
    } else if (you?.correct) {
      sfx('playReveal');
    } else {
      sfx('playLose');
    }
    vibe([30, 50, 30]);
  } else if (step === 'ended') {
    const won = view.result?.winnerId === you?.id;
    if (won) sfx('playWin');
    else sfx('playReveal');
    vibe(won ? [40, 60, 40, 60, 80] : [30, 50, 30]);
  } else if (step === 'dealing') {
    sfx('playAlert');
  }
}

// ---------------------------------------------------------------------------
// Event → big-reveal alerts (TV and phones react to the same public events)
// ---------------------------------------------------------------------------

function processEvents() {
  if (!eventsInit || !view || view.phase !== 'playing') return;
  const events = view.events || [];
  const fresh = events.filter((e) => !seenEvents.has(e.id));
  if (!fresh.length) return;
  for (const e of fresh) seenEvents.add(e.id);
  for (const ev of fresh) enqueueEventAlert(ev);
}

function enqueueEventAlert(ev) {
  if (ev.type === 'turn_started') {
    alertQueue.push({ kind: 'turn', ev });
  } else if (ev.type === 'stage_advanced') {
    alertQueue.push({ kind: 'stage', ev });
  } else if (ev.type === 'turn_resolved') {
    alertQueue.push({ kind: 'reveal', ev });
  }
}

function alertDuration(a) {
  if (!a) return 0;
  if (a.kind === 'reveal') return 3400;
  if (a.kind === 'stage') return 2600;
  if (a.kind === 'turn') return 2000;
  return 1600;
}

function fireAlert(a) {
  if (!a) return;
  if (a.kind === 'turn') {
    sfx('playRound');
    vibe([30, 40, 30]);
  } else if (a.kind === 'stage') {
    sfx('playCheckpoint');
    vibe([30, 40, 30]);
  } else if (a.kind === 'reveal') {
    const mine = view?.you;
    if (a.ev.setterId === mine?.id) sfx(a.ev.correctIds?.length ? 'playLose' : 'playCheckpoint');
    else sfx(a.ev.correctIds?.includes(mine?.id) ? 'playReveal' : 'playLose');
    vibe([40, 50, 40]);
  } else {
    sfx('playAlert');
  }
}

function pumpAlerts() {
  if (alertTimer) {
    clearTimeout(alertTimer);
    alertTimer = null;
  }
  if (alertActive || showScores) return;
  if (!root) return;
  if (!alertQueue.length) return;
  if (!view || view.phase !== 'playing') return;
  currentAlert = alertQueue.shift();
  alertActive = true;
  fireAlert(currentAlert);
  alertTimer = setTimeout(() => dismissAlert(), alertDuration(currentAlert));
}

function dismissAlert() {
  if (!alertActive) return;
  if (alertTimer) {
    clearTimeout(alertTimer);
    alertTimer = null;
  }
  alertActive = false;
  currentAlert = null;
  if (!root || !view) return;
  if (view.phase === 'playing') {
    pumpAlerts();
    render();
  }
}

function alertHTML(a) {
  if (!a) return '';
  if (a.kind === 'turn') {
    const ev = a.ev;
    return bigReveal({
      tone: 'spot',
      kicker: ev.round === 1 ? 'HIDDEN WORD · LIVE' : `WORD ${ev.round} OF ${ev.totalRounds}`,
      title: `WORD ${ev.round}`,
      name: ev.setterName,
      sub: `sets given word ${ev.wordIndex} of ${ev.wordsPerSetter || 5}${ev.round === 1 ? '' : ` · setter ${ev.setterPosition} of ${ev.setterCount}`}.`,
      foot: ev.round === 1 ? 'Five given words each · keep clueing until 95%' : '',
    });
  }
  if (a.kind === 'stage') {
    const ev = a.ev;
    return bigReveal({
      tone: 'spot',
      kicker: `STAGE ${ev.prevStage} FAILED · NO CORRECT GUESS`,
      title: `STAGE ${ev.stage}`,
      name: ev.setterName,
      sub: `now has ${ev.setterPoints} point${ev.setterPoints === 1 ? '' : 's'} for this word (+${ev.added}). Next failed stage → ${ev.stageWorth} points.`,
      foot: 'Same hidden word · fresh 20 clues and clock',
    });
  }
  if (a.kind === 'reveal') {
    const ev = a.ev;
    const mine = view?.you;
    const correctNames = (ev.guesses || []).filter((g) => g.correct).map((g) => g.name);
    const someoneRight = correctNames.length > 0;
    const myCorrect = (ev.correctIds || []).includes(mine?.id);
    const iAmSetter = ev.setterId === mine?.id;
    if (ev.reason === 'clue_fail') {
      const cause =
        ev.clueFailReason === 'timeout'
          ? 'The clue clock ran out'
          : ev.clueFailReason === 'host'
            ? 'The host ended the clue stage'
            : '20 clues without reaching 95%';
      return bigReveal({
        tone: 'flame',
        kicker: `WORD ${ev.round} · CLUE STAGE FAILED`,
        tag: `−${ev.penalty} PTS`,
        title: String(ev.hiddenWord || '').toUpperCase(),
        name: ev.setterName,
        sub: `${cause} — the setter loses ${ev.penalty} points and their run ends.`,
        foot: iAmSetter ? 'Next player becomes setter.' : 'Next player becomes setter.',
      });
    }
    let foot = '';
    if (iAmSetter) foot = someoneRight ? `Your word was cracked${ev.setterPoints ? ` — you keep ${ev.setterPoints} point${ev.setterPoints === 1 ? '' : 's'}` : ''}.` : `You banked ${ev.setterPoints} points for this word.`;
    else foot = myCorrect ? 'You guessed right · +1 point' : 'Not this time.';
    return bigReveal({
      tone: someoneRight ? 'mint' : 'spot',
      kicker: `WORD ${ev.round} · WORD REVEAL`,
      tag: `STAGE ${ev.stage}`,
      title: String(ev.hiddenWord || '').toUpperCase(),
      sub: someoneRight
        ? `${correctNames.join(', ')} guessed it (+1 each)${ev.setterPoints ? ` · ${ev.setterName} keeps ${ev.setterPoints}` : ''}.`
        : `Nobody guessed it — ${ev.setterName} banked ${ev.setterPoints} points across 3 stages.`,
      foot,
    });
  }
  return '';
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function captureFocus() {
  try {
    const ae = document.activeElement;
    if (!ae || !root || !root.contains(ae) || !ae.id) return null;
    return { id: ae.id, start: ae.selectionStart, end: ae.selectionEnd };
  } catch {
    return null;
  }
}

function restoreFocus(f) {
  if (!f || !root) return;
  try {
    const el = root.querySelector(`#${f.id}`);
    if (!el) return;
    el.focus({ preventScroll: true });
    if (typeof f.start === 'number' && typeof el.setSelectionRange === 'function') {
      el.setSelectionRange(f.start, f.end);
    }
  } catch {
    /* ignore */
  }
}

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
  const focus = captureFocus();
  root.innerHTML = renderPlaying();
  bindPlaying();
  tickCountdowns(root, skew);
  restoreFocus(focus);
}

function renderHead() {
  const t = view.timer || {};
  const waiting = !!view.awaitingNextRound;
  const idx = view.step === 'pick' ? 1 : view.step === 'clue' ? 2 : view.step === 'guess' ? 3 : 4;
  return `
    <header class="hw-head">
      <h1 class="sr-only">Hidden Word — word ${view.round} of ${view.totalRounds}</h1>
      <div class="hw-head-top">
        <div class="hw-head-l">
          <span class="hw-round">WORD ${view.round}<small> / ${view.totalRounds}</small></span>
          <span class="hw-step step-${esc(view.step)}">${esc(STEP_CHIPS[view.step] || view.step)}</span>
        </div>
        <div class="hw-head-r">
          ${soundBtnHTML()}
          <button class="hw-icon-btn" id="hw-rules-btn" aria-label="How to play" title="How to play">?</button>
          <div class="hw-clock ${t.paused ? 'paused' : ''} ${waiting ? 'waiting' : ''}">
            <div class="hw-clock-time" ${timerAttrs(t, view.roundMs, skew)}>--:--</div>
            <div class="hw-clock-label">${waiting ? 'WAITING' : t.paused ? 'PAUSED' : 'LEFT'}</div>
          </div>
        </div>
      </div>
      <div class="hw-steps">${stageSteps(STAGES, idx)}</div>
    </header>`;
}

function renderStrip() {
  const you = view.you;
  return `
    <div class="hw-strip">
      <div class="hw-you-score">
        <span class="lbl">YOUR SCORE</span>
        <b>${you.score}</b>
        <small>${you.correctGuesses} correct guess${you.correctGuesses === 1 ? '' : 'es'} · ${you.extrasPaid} extra paid</small>
      </div>
      <button class="hw-standings-btn" id="hw-standings-btn">STANDINGS</button>
    </div>`;
}

function bandOf(score) {
  return scoreBand(score);
}

function renderClueList(clues) {
  if (!clues || !clues.length) return '';
  return `<div class="hw-clues">${clues
    .map((c) => {
      const band = bandOf(c.score);
      return `<div class="hw-clue tone-${band.key}${c.auto ? ' auto' : ''}">
        <b class="hw-clue-score">${fmtScore(c.score)}</b>
        <span class="hw-clue-word">${esc(c.word)}${c.auto ? ' <em>auto</em>' : ''}</span>
        <i class="hw-clue-stage">${esc(band.label)} · S${c.stage}</i>
      </div>`;
    })
    .join('')}</div>`;
}

// --- PICK ---------------------------------------------------------------

function renderPickStep() {
  const you = view.you;
  const n = view.totalPlayers;
  if (you.isSetter) {
    const env = you.envelope || [];
    const all = you.envelopeAll || [];
    const cards = env
      .map(
        (w) => `<button type="button" class="hw-word-card${pickedWord === w ? ' selected' : ''}" data-word="${esc(w)}" aria-pressed="${pickedWord === w}" ${busy ? 'disabled' : ''}>
          <span>${esc(w)}</span>
        </button>`,
      )
      .join('');
    const given = all.length
      ? `<div class="hw-given" aria-label="Your 5 given words">${all
          .map((g) => {
            if (g.used) return `<span class="hw-given-chip used">${esc(g.word)} ✓</span>`;
            if (g.word === pickedWord) return `<span class="hw-given-chip now">${esc(g.word)}</span>`;
            return `<span class="hw-given-chip">${esc(g.word)}</span>`;
          })
          .join('')}</div>`
      : '';
    return `<section class="hw-panel hw-pick">
      <div class="eyebrow">WORD ${view.round} OF ${view.totalRounds} · YOU SET</div>
      <h2 class="hw-h2">Pick your hidden word</h2>
      <p class="hw-sub">Setter ${view.setter?.position ?? 1} of ${view.setter?.count ?? n} · given word ${you.wordIndex} of ${you.wordsPerSetter}. Choose which remaining word to hide.</p>
      ${given}
      <div class="hw-envelope">${cards}</div>
      <button type="button" class="btn primary big" id="hw-pick-confirm" ${pickedWord && !busy ? '' : 'disabled'}>
        ${pickedWord ? `HIDE “${esc(pickedWord.toUpperCase())}”` : 'CHOOSE ONE WORD'}
      </button>
    </section>`;
  }
  return `<section class="hw-panel hw-wait-panel">
    <div class="eyebrow">WORD ${view.round} OF ${view.totalRounds}</div>
    <h2 class="hw-h2">${esc(view.setter?.name || 'The setter')} is choosing a secret word</h2>
    <p class="hw-sub">Setter ${view.setter?.position ?? '—'} of ${view.setter?.count ?? n} is on given word ${view.setter?.wordIndex ?? 1} of ${view.setter?.wordsPerSetter ?? 5}. Then the clues begin — and must reach ${view.threshold}%.</p>
    <div class="hw-envelope-back" aria-hidden="true"><i>?</i><i>?</i><i>?</i><i>?</i><i>?</i></div>
    <p class="hw-progress-text">${n} PLAYERS · GUESSING OPENS AT ${view.threshold}%</p>
  </section>`;
}

// --- CLUE ---------------------------------------------------------------

function renderClueStep() {
  const you = view.you;
  const clues = view.clues || [];
  if (you.isSetter) {
    const stageClues = clues.filter((c) => c.stage === view.stage);
    const last = clues[clues.length - 1] || null;
    const stageLast = last && last.stage === view.stage ? last : null;
    const band = stageLast ? bandOf(stageLast.score) : null;
    const remaining = view.clueLimit - view.stageClues;
    const potential = you.potentialPoints ?? view.setterPoints ?? 0;
    return `<section class="hw-panel hw-setter-clue">
      <div class="eyebrow">STAGE ${view.stage} OF ${view.maxStages} · YOU SET</div>
      <div class="hw-secret">
        <span class="lbl">HIDDEN WORD — KEEP IT SECRET</span>
        <b class="hw-secret-word">${esc(you.hiddenWord || '')}</b>
        <span class="meta">${view.stageClues} / ${view.clueLimit} clues this stage · must reach ${view.threshold}%</span>
      </div>
      <div class="hw-points-note">
        <span>If nobody guesses: <b>${potential} pt${potential === 1 ? '' : 's'}</b></span>
        <span>20 clues or clock out: <b>−${view.penalty} pts</b></span>
      </div>
      ${
        stageLast
          ? `<div class="hw-score-fb tone-${band.key}">
              <b>${fmtScore(stageLast.score)}</b>
              <span>“${esc(stageLast.word)}” · ${band.label}${stageLast.auto ? ' · auto clue' : ''}</span>
            </div>`
          : ''
      }
      <form id="hw-clue-form" class="hw-clue-form" autocomplete="off">
        <label class="field"><span>Your clue (1–3 words)</span>
          <input id="hw-clue-input" name="clue" type="text" inputmode="text" maxlength="30" placeholder="e.g. sand" value="${esc(clueDraft)}" ${busy ? 'disabled' : ''} autocomplete="off" autocapitalize="off" spellcheck="false" />
        </label>
        <button type="submit" class="btn primary big" id="hw-clue-send" ${busy ? 'disabled' : ''}>${busy ? 'SCORING…' : 'SCORE THIS CLUE'}</button>
      </form>
      <div class="hw-quick-row">
        <span class="hw-clue-remain">${remaining} clue${remaining === 1 ? '' : 's'} left this stage</span>
        <span class="hw-clue-remain">given word ${you.wordIndex} / ${you.wordsPerSetter}</span>
      </div>
      ${stageClues.length ? renderClueList(stageClues) : `<p class="hw-hintline">Keep giving clues until one scores ${view.threshold}% or more.</p>`}
      ${
        clues.length > stageClues.length
          ? `<details class="hw-fold"><summary>Earlier clues (${clues.length - stageClues.length})</summary>${renderClueList(clues.filter((c) => c.stage !== view.stage))}</details>`
          : ''
      }
    </section>`;
  }
  const cluesHTML = clues.length
    ? renderClueList(clues)
    : `<div class="hw-clue-empty"><span class="pulse-dot"></span>Waiting for the first clue…</div>`;
  return `<section class="hw-panel">
    <div class="eyebrow">STAGE ${view.stage} OF ${view.maxStages} · ${esc(view.setter?.name || 'SETTER')} SETS</div>
    <h2 class="hw-h2">${clues.length ? 'Clues are coming in' : `${esc(view.setter?.name || 'The setter')} is thinking of a clue`}</h2>
    <p class="hw-sub">The setter must keep giving clues until one reaches ${view.threshold}%. ${view.clueLimit} tries and a ${Math.round((view.durations?.clue || 300000) / 60000)}-minute clock per stage.</p>
    ${cluesHTML}
    <p class="hw-progress-text">${view.stageClues} of ${view.clueLimit} clues this stage · given word ${view.setter?.wordIndex ?? 1} of ${view.setter?.wordsPerSetter ?? 5}</p>
  </section>`;
}

// --- GUESS --------------------------------------------------------------

function renderGuessStep() {
  const you = view.you;
  const clues = view.clues || [];
  const guessers = view.guessers || Math.max(1, view.totalPlayers - 1);
  const pct = Math.round((view.submittedCount / guessers) * 100);
  const locked = view.lockedNames || [];
  const waiting = view.waitingNames || [];
  const cluesBlock = clues.length
    ? `<details class="hw-fold" open><summary>Clues (${clues.length})</summary>${renderClueList(clues)}</details>`
    : '';

  if (you.isSetter) {
    return `<section class="hw-panel hw-wait-panel">
      <div class="eyebrow">STAGE ${view.stage} OF ${view.maxStages} · GUESSING OPEN</div>
      <h2 class="hw-h2">Everyone is guessing your word</h2>
      <div class="hw-secret small">
        <span class="lbl">HIDDEN WORD</span>
        <b class="hw-secret-word">${esc(you.hiddenWord || '')}</b>
      </div>
      <p class="hw-points-note"><span>If nobody guesses: <b>${you.potentialPoints ?? view.setterPoints} pt${(you.potentialPoints ?? view.setterPoints) === 1 ? '' : 's'}</b></span>${view.stage < view.maxStages ? `<span>then stage ${view.stage + 1} keeps the same word</span>` : '<span>word ends after stage 3</span>'}</p>
      <div class="hw-progress"><div class="hw-progress-bar" style="width:${pct}%"></div></div>
      <p class="hw-progress-text">${view.submittedCount} of ${guessers} locked in${waiting.length ? ` · choosing: ${esc(waiting.join(', '))}` : ''}</p>
      ${cluesBlock}
    </section>`;
  }

  if (you.submitted) {
    const words = you.guessWords || [];
    return `<section class="hw-panel locked">
      <div class="eyebrow">STAGE ${view.stage} · LOCKED IN</div>
      <div class="hw-locked-guesses">
        ${words.length ? words.map((w) => `<span class="hw-guess-chip">${esc(w)}</span>`).join('') : '<span class="hw-guess-chip empty">blank guess</span>'}
      </div>
      <h2 class="hw-h2">Waiting for the table…</h2>
      <p class="hw-sub">Your answer stays sealed until everyone locks in.</p>
      <div class="hw-progress"><div class="hw-progress-bar" style="width:${pct}%"></div></div>
      <p class="hw-progress-text">${view.submittedCount} of ${guessers} locked in${waiting.length ? ` · choosing: ${esc(waiting.join(', '))}` : ''}</p>
    </section>`;
  }

  const twoSlots = you.slots >= 2;
  return `<section class="hw-panel">
    <div class="eyebrow">STAGE ${view.stage} OF ${view.maxStages} · GUESS THE WORD</div>
    <h2 class="hw-h2">What is the hidden word?</h2>
    <p class="hw-sub">Guesses reveal together. Exact words or simple plurals count.</p>
    ${cluesBlock}
    <form id="hw-guess-form" class="hw-guess-form" autocomplete="off">
      <label class="field"><span>${twoSlots ? 'First guess' : 'Your guess'}</span>
        <input id="hw-guess-1" name="guess1" type="text" inputmode="text" maxlength="30" placeholder="type the word" value="${esc(guess1)}" ${busy ? 'disabled' : ''} autocomplete="off" autocapitalize="off" spellcheck="false" />
      </label>
      ${
        twoSlots
          ? `<label class="field"><span>Second guess <em>extra slot · −1 pt</em></span>
              <input id="hw-guess-2" name="guess2" type="text" inputmode="text" maxlength="30" placeholder="your other guess" value="${esc(guess2)}" ${busy ? 'disabled' : ''} autocomplete="off" autocapitalize="off" spellcheck="false" />
            </label>`
          : ''
      }
      <button type="submit" class="btn primary big" id="hw-guess-send" ${busy ? 'disabled' : ''}>${busy ? 'LOCKING IN…' : twoSlots ? 'LOCK IN BOTH GUESSES' : 'LOCK IN GUESS'}</button>
    </form>
    ${
      you.canBuyExtra
        ? `<button type="button" class="btn gold hw-extra-btn" id="hw-buy-extra" ${busy ? 'disabled' : ''}>BUY A 2ND ANSWER · −1 POINT</button>`
        : you.extrasBought
          ? `<p class="hw-cost-note">Extra slot bought — −1 point at payout.</p>`
          : ''
    }
    <p class="hw-progress-text">${view.submittedCount} of ${guessers} locked in${locked.length ? ` · in: ${esc(locked.join(', '))}` : ''} · a right guess is +1</p>
  </section>`;
}

// --- RESULT -------------------------------------------------------------

function renderResultStep() {
  const tr = view.turnResult;
  if (!tr) return '';
  const you = view.you;
  const someoneRight = (tr.correctIds || []).length > 0;
  const clueFail = tr.reason === 'clue_fail';
  const rows = (tr.guesses || [])
    .map((g) => {
      const mine = g.playerId === you.id;
      const words = (g.words || []).length ? g.words.join(' / ') : '—';
      return `<div class="hw-guess-row ${g.correct ? 'right' : ''} ${mine ? 'you' : ''}">
        <span class="nm">${esc(g.name)}${mine ? ' <em>you</em>' : ''}</span>
        <span class="wd">${esc(words)}</span>
        <span class="pt">${g.correct ? `+${g.points}` : '—'}</span>
      </div>`;
    })
    .join('');

  let outcome = '';
  let outcomeTone = 'paper';
  if (clueFail) {
    outcomeTone = 'flame';
    if (you.isSetter) outcome = `Failed to reach ${view.threshold}% — you lose ${tr.penalty} points. Next setter starts.`;
    else outcome = `${tr.setterName} failed to reach ${view.threshold}% (−${tr.penalty} pts). Next setter starts.`;
  } else if (you.isSetter) {
    outcomeTone = someoneRight ? 'sky' : 'spot';
    outcome = someoneRight
      ? `Your word was cracked${tr.setterPoints ? ` — you keep ${tr.setterPoints} point${tr.setterPoints === 1 ? '' : 's'}` : ''}.`
      : `Nobody guessed it — you bank ${tr.setterPoints} points.`;
  } else if (you.correct) {
    outcomeTone = 'mint';
    outcome = 'Correct! +1 point.';
  } else {
    outcomeTone = 'paper';
    outcome = someoneRight ? 'Not this time.' : `Nobody guessed it — ${tr.setterName} banks ${tr.setterPoints} points.`;
  }

  const awardsList = (tr.stageAwards || []).map(
    (a) => `stage ${a.stage}: +${a.points} → ${a.total}`,
  );
  if (clueFail) awardsList.push(`penalty −${tr.penalty}`);
  const awards = awardsList.length ? `<p class="hw-awards">Setter: ${awardsList.join(' · ')}</p>` : '';
  const nextName = (view.players || []).find((p) => p.id === tr.nextSetter)?.name || 'the next setter';
  const nextLabel = !view.awaitingNextRound ? '' : tr.nextSetter === you.id ? `Waiting for the host to start Word ${view.nextRound ?? tr.round + 1} — you set next…` : `Waiting for the host to start Word ${view.nextRound ?? tr.round + 1} — ${nextName} sets next…`;

  return `<section class="hw-panel hw-result-step tone-${outcomeTone}">
    <div class="eyebrow">WORD ${tr.round} · WORD REVEAL · STAGE ${tr.stage} OF ${view.maxStages}</div>
    <div class="hw-reveal-word">
      <span class="lbl">THE HIDDEN WORD WAS</span>
      <b>${esc(tr.hiddenWord)}</b>
    </div>
    <div class="hw-outcome">${esc(outcome)}</div>
    ${awards}
    ${rows ? `<div class="hw-guess-rows">${rows}</div>` : ''}
    ${nextLabel ? `<p class="hw-next-line waiting">${esc(nextLabel)}</p>` : ''}
  </section>`;
}

function renderPlaying() {
  let body = '';
  if (view.step === 'pick') body = renderPickStep();
  else if (view.step === 'clue') body = renderClueStep();
  else if (view.step === 'guess') body = renderGuessStep();
  else body = renderResultStep();

  const stageNotice = view.stageNotice;
  return `
    <div class="hw-shell step-${esc(view.step)}">
      ${renderHead()}
      ${view.awaitingNextRound ? `<div class="hw-banner waiting"><b>WORD ${view.nextRound ?? view.round + 1} IS READY</b><span>Waiting for the host to start it.</span></div>` : ''}
      ${view.timer?.paused ? '<div class="hw-banner paused"><b>PAUSED</b><span>The host stopped the clock.</span></div>' : ''}
      ${stageNotice && view.you?.isSetter ? `<div class="hw-banner stage"><b>STAGE ${stageNotice.stage}</b><span>${esc(stageNotice.setterName)} now has ${stageNotice.setterPoints} pt${stageNotice.setterPoints === 1 ? '' : 's'} · next failed stage → ${stageNotice.stageWorth}.</span></div>` : ''}
      <main class="hw-main">
        ${renderStrip()}
        ${flash ? `<div class="hw-flash ${esc(flash.tone)}" aria-hidden="true">${esc(flash.text)}</div>` : ''}
        ${body}
      </main>
      ${renderSheet()}
      ${alertActive && currentAlert && !showScores ? renderAlert() : ''}
    </div>`;
}

function renderSheet() {
  if (!showScores) return '';
  const rows = (view.standings || [])
    .map(
      (s) => `<div class="hw-stand-row ${s.isYou ? 'you' : ''}">
        <span class="rk">${s.rank}</span>
        <span class="nm">${esc(s.name)}${s.isYou ? ' <em>you</em>' : ''}</span>
        <span class="det">${s.correctGuesses} correct · ${s.extrasPaid} extra paid</span>
        <b class="sc">${s.score}</b>
      </div>`,
    )
    .join('');
  return `<div class="hw-sheet-backdrop" data-close-sheet="1">
    <div class="hw-sheet" role="dialog" aria-modal="true" aria-label="Standings">
      <div class="hw-sheet-head">
        <div><div class="eyebrow">WORD ${view.round} / ${view.totalRounds}</div><h3>Standings</h3></div>
        <button class="icon-btn" data-close-sheet="1" aria-label="Close standings">✕</button>
      </div>
      <p class="hint">Score = correct guesses + stage points banked as setter. Extras cost 1 point at payout.</p>
      <div class="hw-stand-list">${rows}</div>
      <div class="hw-schedule">
        <span>${view.threshold}% opens guessing</span>
        <span>${view.maxStages} stages · ${view.clueLimit} clues each</span>
        <span>${view.wordsPerSetter ?? 5} given words per setter</span>
      </div>
    </div>
  </div>`;
}

function renderAlert() {
  return `<div class="hw-alert-layer" role="alertdialog" aria-live="assertive" aria-label="Game update">
    <button type="button" class="hw-alert-tap" data-dismiss-alert="1" aria-label="Dismiss update" tabindex="-1"></button>
    <div class="hw-alert-card">${alertHTML(currentAlert)}</div>
    <button type="button" class="hw-alert-hint" data-dismiss-alert="1">TAP TO CONTINUE</button>
  </div>`;
}

// ---------------------------------------------------------------------------
// THE DRAW — stage 1
// ---------------------------------------------------------------------------

function renderDealing() {
  const you = view.you;
  const bar = `
    <header class="hw-head deal-head">
      <div class="hw-head-top">
        <div class="hw-head-l">
          <span class="hw-round">STAGE 1 OF 5</span>
          <span class="hw-step step-deal">The draw</span>
        </div>
        <div class="hw-head-r">
          ${soundBtnHTML()}
          <button class="hw-icon-btn" id="hw-rules-btn" aria-label="How to play" title="How to play">?</button>
        </div>
      </div>
      <div class="hw-steps">${stageSteps(STAGES, 0)}</div>
    </header>`;
  if (!view.drawn || !you) {
    return `<div class="hw-deal">
      ${bar}
      <main class="hw-deal-body">
        <div class="eyebrow">HIDDEN WORD</div>
        <h1 class="hw-deal-h1">THE <em>DRAW</em></h1>
        <p class="hw-deal-p">A private setter position. Draw 1 sets first — on your run you work through 5 given words, giving clues until one hits 95%.</p>
        <button type="button" class="hw-draw-card" id="hw-draw-btn" aria-label="Tap to draw your setter position">
          <span class="hw-draw-q">?</span>
          <span class="hw-draw-t">TAP TO DRAW</span>
          <span class="hw-draw-s">Only you will see it</span>
        </button>
        <div class="hw-deal-progress"><span class="pulse-dot"></span>${view.drawnCount} of ${view.totalPlayers} players have drawn</div>
      </main>
    </div>`;
  }
  const all = view.drawnCount >= view.totalPlayers;
  const pos = you.setterPosition;
  const note = `You set ${pos}${pos === 1 ? 'st' : pos === 2 ? 'nd' : pos === 3 ? 'rd' : 'th'}. When your run starts you get 5 given words — keep it to yourself.`;
  return `<div class="hw-deal drawn">
    <h1 class="sr-only">Hidden Word — the draw</h1>
    ${bar}
    <main class="hw-deal-body">
      <div class="eyebrow">YOU SET</div>
      <div class="hw-draw-reveal">
        <b>${pos}</b>
        <p>${esc(note)}</p>
      </div>
      <div class="hw-deal-progress">${all ? 'ALL DRAWN — WAITING FOR THE HOST' : `${view.drawnCount} OF ${view.totalPlayers} DRAWN`}</div>
    </main>
  </div>`;
}

// ---------------------------------------------------------------------------
// GAME OVER — final standings
// ---------------------------------------------------------------------------

function renderEnded() {
  const res = view.result;
  const bar = `
    <header class="hw-head ended-head">
      <div class="hw-head-top">
        <div class="hw-head-l">
          <span class="hw-round">FINAL</span>
          <span class="hw-step step-result">Result</span>
        </div>
        <div class="hw-head-r">
          ${soundBtnHTML()}
          <button class="hw-icon-btn" id="hw-rules-btn" aria-label="How to play" title="How to play">?</button>
        </div>
      </div>
      <div class="hw-steps">${stageSteps(STAGES, 5)}</div>
    </header>`;
  if (!res) return `<div class="hw-ended">${bar}<p class="muted" style="padding:18px">Game over.</p></div>`;
  const youRow = res.players.find((p) => p.id === view.you.id);
  const delta = res.points[view.you.id] || 0;
  const rows = res.players
    .map(
      (p) => `<div class="hw-end-row ${p.id === view.you.id ? 'you' : ''} ${p.rank === 1 ? 'champ' : ''}">
        <span class="rk">${p.rank}</span>
        <div class="who">
          <b>${esc(p.name)}${p.id === view.you.id ? ' <em>you</em>' : ''}</b>
          <small>${p.score} pts · ${p.correctGuesses} correct · ${p.extrasPaid} extra paid</small>
        </div>
        <span class="score">${p.score}</span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}</span>
      </div>`,
    )
    .join('');
  return `<div class="hw-ended">
    ${bar}
    <div class="hw-end-body">
      <div class="hw-end-banner">
        <div class="eyebrow">HIDDEN WORD · GAME OVER</div>
        <h1>${esc(res.winnerName)} wins</h1>
        <p>${esc(res.subline || '')}</p>
      </div>
      <div class="hw-end-you">You finished <b>#${youRow?.rank ?? '—'}</b> with a score of <b>${youRow?.score ?? 0}</b> — <span class="${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}">${delta > 0 ? '+' : ''}${delta} game point${Math.abs(delta) === 1 ? '' : 's'}</span>${youRow?.extrasPaid ? ` (after −${youRow.extrasPaid} for extra answer${youRow.extrasPaid === 1 ? '' : 's'})` : ''}.</div>
      <section class="card hw-end-card">
        <div class="card-head"><h3>Final standings</h3><span class="muted small">${res.wordsPlayed ?? res.totalRounds} word${(res.wordsPlayed ?? res.totalRounds) === 1 ? '' : 's'}</span></div>
        <div class="hw-end-list">${rows}</div>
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
  const btn = root.querySelector('#hw-draw-btn');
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
        ctx?.toast?.(res.error || 'Could not draw your position. Try again.', 'error');
        render();
      } else {
        sfx('playDraw');
      }
    });
  }
}

function bindCommon() {
  const rbtn = root.querySelector('#hw-rules-btn');
  if (rbtn) {
    rbtn.addEventListener('click', () => {
      sfx('playTap');
      showRules();
    });
  }
}

function bindPlaying() {
  bindCommon();

  const sbtn = root.querySelector('#hw-standings-btn');
  if (sbtn) {
    sbtn.addEventListener('click', () => {
      sfx('playTap');
      showScores = true;
      render();
    });
  }
  root.querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target !== el && el.classList.contains('hw-sheet-backdrop')) return;
      showScores = false;
      render();
    });
  });

  // PICK
  root.querySelectorAll('[data-word]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || !view?.you?.isSetter) return;
      pickedWord = btn.dataset.word;
      sfx('playSelect');
      vibe(8);
      render();
    });
  });
  const pickBtn = root.querySelector('#hw-pick-confirm');
  if (pickBtn) {
    pickBtn.addEventListener('click', async () => {
      if (busy || !pickedWord) return;
      busy = true;
      render();
      const res = await ctx.send({ type: 'pick_word', word: pickedWord });
      busy = false;
      if (!res.ok) {
        ctx?.toast?.(res.error || 'That pick failed.', 'error');
        sfx('playLose');
      } else {
        sfx('playLock');
        vibe(30);
      }
      if (root) render();
    });
  }

  // CLUE
  const clueInput = root.querySelector('#hw-clue-input');
  if (clueInput) {
    clueInput.addEventListener('input', () => {
      clueDraft = clueInput.value;
    });
  }
  const clueForm = root.querySelector('#hw-clue-form');
  if (clueForm) {
    clueForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (busy) return;
      const word = (clueDraft || '').trim();
      if (!word) {
        ctx?.toast?.('Type a clue first.', 'error');
        return;
      }
      busy = true;
      render();
      const res = await ctx.send({ type: 'clue', word });
      busy = false;
      if (!res.ok) {
        ctx?.toast?.(res.error || 'That clue did not score.', 'error');
        sfx('playLose');
      } else {
        clueDraft = '';
        sfx('playLock');
        vibe(30);
      }
      if (root) render();
    });
  }
  // GUESS
  const g1 = root.querySelector('#hw-guess-1');
  if (g1) g1.addEventListener('input', () => (guess1 = g1.value));
  const g2 = root.querySelector('#hw-guess-2');
  if (g2) g2.addEventListener('input', () => (guess2 = g2.value));
  const guessForm = root.querySelector('#hw-guess-form');
  if (guessForm) {
    guessForm.addEventListener('submit', async (ev) => {
      ev.preventDefault();
      if (busy) return;
      const slots = view?.you?.slots || 1;
      const words = [guess1.trim()];
      if (slots >= 2) words.push(guess2.trim());
      const cleaned = words.filter(Boolean);
      if (!cleaned.length) {
        ctx?.toast?.('Type a guess first.', 'error');
        return;
      }
      busy = true;
      render();
      const res = await ctx.send({ type: 'guess', words: cleaned });
      busy = false;
      if (!res.ok) {
        ctx?.toast?.(res.error || 'That guess did not go through.', 'error');
        sfx('playLose');
      } else {
        guess1 = '';
        guess2 = '';
        sfx('playLock');
        vibe(30);
      }
      if (root) render();
    });
  }
  const extraBtn = root.querySelector('#hw-buy-extra');
  if (extraBtn) {
    extraBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      const res = await ctx.send({ type: 'buy_extra' });
      busy = false;
      if (!res.ok) {
        ctx?.toast?.(res.error || 'Could not buy an extra answer.', 'error');
        sfx('playLose');
      } else {
        sfx('playSelect');
        vibe(10);
      }
      if (root) render();
    });
  }

  // Alerts — tap anywhere to skip
  root.querySelectorAll('[data-dismiss-alert]').forEach((el) => {
    el.addEventListener('click', () => dismissAlert());
  });
}

// ---------------------------------------------------------------------------
// Rules overlay (also used from the waiting room "Rules" button)
// ---------------------------------------------------------------------------

function showRules() {
  closeOverlays();
  const overlay = document.createElement('div');
  overlay.className = 'rules-overlay hw-rules';
  overlay.innerHTML = `
    <div class="rules-panel" role="dialog" aria-modal="true" aria-label="Hidden Word rules">
      <header class="rules-head">
        <div><div class="eyebrow">HIDDEN WORD</div><h2>Rules &amp; how to play</h2></div>
        <button class="icon-btn" data-close-hw-rules="1" aria-label="Close rules">✕</button>
      </header>
      <div class="rules-scroll hw-rules-scroll">${renderRulesHTML()}</div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-hw-rules]')) overlay.remove();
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
