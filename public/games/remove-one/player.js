// Remove One — phone UI. Handles dealing (the draw), playing (play two → keep
// one → round result), standings sheet, rules overlay and the ended screen.
import { STEP_LABELS, renderRulesHTML } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';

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
let tickTimer = null;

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
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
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

function update(p, skewMs) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(skewMs) ? skewMs : p.serverNow - Date.now();
  view = p.view;
  if (!view) return;

  const stepKey =
    view.phase === 'dealing' ? 'dealing' : view.phase === 'ended' ? 'ended' : `${view.round}:${view.step}`;
  if (stepKey !== lastStepKey) {
    lastStepKey = stepKey;
    busy = false;
    selected = [];
    keepSelected = null;
    showScores = false;
    if (view.phase === 'playing' && view.step === 'play' && view.you?.available?.length === 2) {
      selected = view.you.available.slice(0, 2);
    }
  }

  if (view.phase === 'playing' && view.you) {
    if (view.step === 'play') {
      const avail = new Set(view.you.cards.filter((c) => c.status === 'available').map((c) => c.number));
      selected = selected.filter((n) => avail.has(n));
    } else if (view.step === 'keep') {
      if (keepSelected != null && !(view.you.keepOptions || []).includes(keepSelected)) keepSelected = null;
    }
  }
  render();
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
  root.innerHTML = renderPlaying();
  bindPlaying();
  tickCountdowns(root, skew);
}

function renderHead() {
  const t = view.timer || {};
  return `
    <header class="ro-head">
      <div class="ro-head-l">
        <span class="ro-round">ROUND ${view.round}<small> / ${view.totalRounds}</small></span>
        <span class="ro-step step-${esc(view.step)}">${esc(STEP_LABELS[view.step] || view.step)}</span>
      </div>
      <div class="ro-head-r">
        <button class="ro-icon-btn" id="ro-rules-btn" aria-label="Rules" title="Rules">?</button>
        <div class="ro-clock ${t.paused ? 'paused' : ''}">
          <div class="ro-clock-time" ${timerAttrs(t, view.roundMs, skew)}>--:--</div>
          <div class="ro-clock-label">${t.paused ? 'PAUSED' : 'TIME LEFT'}</div>
        </div>
      </div>
    </header>`;
}

function renderStrip() {
  const you = view.you;
  return `
    <div class="ro-strip">
      <div class="ro-you-score">
        <span class="lbl">YOUR SCORE</span>
        <b>${you.score}</b>
        <small>${you.cardPoints} card pts · ${you.marks} mark${you.marks === 1 ? '' : 's'} · ${you.checkpoints} checkpoint${you.checkpoints === 1 ? '' : 's'}</small>
      </div>
      <button class="ro-standings-btn" id="ro-standings-btn">Standings</button>
    </div>
    ${view.timer?.paused ? '<div class="ro-paused">⏸ Host paused the clock — take a breath</div>' : ''}`;
}

function renderSchedule() {
  const s = view.schedule || {};
  return `<div class="ro-schedule">
    <span>Cycle ${view.cycle}/${view.totalCycles}</span>
    <span>Checkpoint R${s.nextCheckpointRound}</span>
    <span>Deck reset R${s.nextDeckResetRound}</span>
  </div>`;
}

function renderPlayStep() {
  const you = view.you;
  const n = view.totalPlayers;
  if (you.playSubmitted) {
    const pair = you.played || [];
    const pct = Math.round((view.submittedCount / n) * 100);
    return `<section class="ro-panel locked">
      <div class="eyebrow">STEP 1 · CARDS LOCKED</div>
      <h2>Waiting for the table…</h2>
      <div class="ro-locked-cards">
        <div class="ro-mini"><span>${pair[0]}</span></div>
        <div class="ro-mini"><span>${pair[1]}</span></div>
      </div>
      <p class="muted">You played <b>${pair[0]}</b> and <b>${pair[1]}</b> face down.</p>
      <div class="ro-progress"><div class="ro-progress-bar" style="width:${pct}%"></div></div>
      <p class="ro-progress-text">${view.submittedCount} of ${n} players locked in</p>
      <p class="hint">When everyone is in, all pairs flip face up — then you keep one and return the other.</p>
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
    <div class="eyebrow">STEP 1 · PLAY TWO</div>
    <h2>Choose two cards to play face down</h2>
    <p class="muted">Nobody sees them until every player has locked in.</p>
    <div class="ro-hand">${cards}</div>
    <button class="btn primary big" id="ro-play-confirm" ${count === 2 && !busy ? '' : 'disabled'}>
      ${count === 2 ? `Play ${Math.min(...selected)} and ${Math.max(...selected)} face down` : `Select ${2 - count} more card${2 - count === 1 ? '' : 's'}`}
    </button>
    <p class="hint">Kept cards burn until the deck resets. Returned cards sit out one round.</p>
  </section>`;
}

function renderKeepStep() {
  const you = view.you;
  const n = view.totalPlayers;
  if (you.keepSubmitted) {
    const pct = Math.round((view.submittedCount / n) * 100);
    return `<section class="ro-panel locked">
      <div class="eyebrow">STEP 2 · CARD KEPT</div>
      <h2>Waiting for the table…</h2>
      <div class="ro-locked-cards"><div class="ro-mini kept"><span>${you.keepChoice}</span></div></div>
      <p class="muted">You kept <b>${you.keepChoice}</b>. Choices stay sealed until everyone has picked.</p>
      <div class="ro-progress"><div class="ro-progress-bar" style="width:${pct}%"></div></div>
      <p class="ro-progress-text">${view.submittedCount} of ${n} players have kept a card</p>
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
    <div class="eyebrow">STEP 2 · KEEP ONE</div>
    <h2>Keep one. Return the other.</h2>
    <p class="muted">All pairs are on the table. Keep one to play; the other sits out next round. Duplicate kept numbers are void.</p>
    <div class="ro-keep-choice">${cards}</div>
    <button class="btn primary big" id="ro-keep-confirm" ${keepSelected != null && !busy ? '' : 'disabled'}>
      ${keepSelected != null ? `Keep card ${keepSelected}` : 'Choose one card to keep'}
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
  return `<section class="card ro-table">
    <div class="card-head"><h3>Cards on the table</h3><span class="muted small">round ${rs.round}</span></div>
    <div class="ro-table-list">${rows}</div>
  </section>`;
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
        <em>${isVoid ? 'void' : isWin ? `+${r.winningNumber} pts · +1 mark` : 'kept'}</em>
      </div>`;
    })
    .join('');
  const cp = r.checkpoint
    ? `<div class="ro-checkpoint-card">
        <div class="eyebrow">CHECKPOINT · ROUND ${r.checkpoint.round}</div>
        <h3>${esc(r.checkpoint.championName)} is Safe</h3>
        <p>Checkpoint tally <b>${r.checkpoint.championTally}</b> → <b>+${r.checkpoint.bonus}</b> toward the final score. Round points reset; marks stay.</p>
      </div>`
    : '';
  const reset =
    r.deckReset && r.round < view.totalRounds
      ? `<div class="ro-reset-note">♻ Deck reset — all 8 cards return for round ${r.round + 1}.</div>`
      : '';
  const head = r.winnerId
    ? `${esc(r.winnerName)} wins with ${r.winningNumber}`
    : 'No winner — every number was void';
  const sub = r.winnerId
    ? `+${r.winningNumber} card point${r.winningNumber === 1 ? '' : 's'} and +1 victory mark.`
    : 'Duplicates cancel out; nothing scores this round.';
  return `<section class="ro-panel ro-result-step">
    <div class="eyebrow">ROUND ${r.round} · RESULT</div>
    <h2>${head}</h2>
    <p class="muted">${sub}</p>
    <div class="ro-kept-grid">${chips}</div>
    ${cp}${reset}
    <div class="ro-next-line">Next round in <b ${timerAttrs(view.timer, view.roundMs, skew)}>--:--</b></div>
  </section>`;
}

function renderPlaying() {
  const you = view.you;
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
      <main class="ro-main">
        ${renderStrip()}
        ${renderSchedule()}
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
  return `<div class="ro-sheet-backdrop" data-close-sheet="1">
    <div class="ro-sheet" role="dialog" aria-modal="true" aria-label="Standings">
      <div class="ro-sheet-head">
        <div><div class="eyebrow">TONIGHT’S GAME</div><h3>Standings</h3></div>
        <button class="ro-icon-btn" data-close-sheet="1" aria-label="Close standings">✕</button>
      </div>
      <p class="hint" style="margin-top:0">Score = card points + marks + 2 per checkpoint title.</p>
      <div class="ro-stand-list">${rows}</div>
    </div>
  </div>`;
}

function renderDealing() {
  const you = view.you;
  if (!view.drawn || !you) {
    return `<div class="ro-deal">
      <div class="ro-deal-head">
        <div class="eyebrow">REMOVE ONE · THE DRAW</div>
        <h1>The Draw</h1>
        <p class="muted">Everyone draws a secret tie-break number. It only matters if players finish level on points.</p>
      </div>
      <button class="ro-draw-card" id="ro-draw-btn" aria-label="Tap to draw your tie-break number">
        <span class="ro-draw-q">?</span>
        <span class="ro-draw-t">Tap to draw your number</span>
        <span class="ro-draw-s">Only you will see it</span>
      </button>
      <div class="ro-deal-progress"><span class="pulse-dot"></span>${view.drawnCount} of ${view.totalPlayers} players have drawn</div>
      <p class="hint">Wait for everyone to draw — the host will then begin Round 1.</p>
    </div>`;
  }
  const all = view.drawnCount >= view.totalPlayers;
  return `<div class="ro-deal drawn">
    <div class="ro-deal-head">
      <div class="eyebrow">REMOVE ONE · THE DRAW</div>
      <h1>Your draw</h1>
    </div>
    <div class="ro-draw-reveal">
      <span>Secret tie-break number</span>
      <b>${you.draw}</b>
      <p>Lower draw wins any tie on score. Keep it on your phone.</p>
    </div>
    <div class="ro-deal-progress">${all ? 'All drawn — take a breath' : `${view.drawnCount} of ${view.totalPlayers} drawn`}</div>
    <p class="hint">${all ? 'All set! The host will begin Round 1 from the host dashboard…' : `Waiting for ${view.totalPlayers - view.drawnCount} more player${view.totalPlayers - view.drawnCount === 1 ? '' : 's'} to draw…`}</p>
  </div>`;
}

function renderEnded() {
  const res = view.result;
  if (!res) return `<div class="ro-ended"><p class="muted">Game over.</p></div>`;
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
    <div class="ro-end-banner">
      <div class="eyebrow">REMOVE ONE · GAME OVER</div>
      <h1>${esc(res.winnerName)} wins</h1>
      <p>${esc(res.subline || '')}</p>
    </div>
    <div class="ro-end-you">You finished <b>#${youRow?.rank ?? '—'}</b> with a score of <b>${youRow?.score ?? 0}</b> — <span class="${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}">${delta > 0 ? '+' : ''}${delta} game point${Math.abs(delta) === 1 ? '' : 's'}</span>.</div>
    <section class="card ro-end-card">
      <div class="card-head"><h3>Final standings</h3><span class="muted small">${res.totalRounds} rounds</span></div>
      <div class="ro-end-head"><span>#</span><span>Player</span><span>Score</span><span>Pts</span></div>
      <div class="ro-end-list">${rows}</div>
    </section>
    <p class="footnote">Waiting for the host to return everyone to the session lobby…</p>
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
      if (ctx?.haptic) ctx.haptic(20);
      const res = await ctx.draw();
      busy = false;
      if (!res.ok) {
        ctx?.toast?.(res.error || 'Could not draw your number. Try again.', 'error');
        render();
      }
    });
  }
}

function bindCommon() {
  const rbtn = root.querySelector('#ro-rules-btn');
  if (rbtn) rbtn.addEventListener('click', () => showRules());
}

function bindPlaying() {
  bindCommon();

  const sbtn = root.querySelector('#ro-standings-btn');
  if (sbtn) {
    sbtn.addEventListener('click', () => {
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
      if (ctx?.haptic) ctx.haptic(8);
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
      if (!res.ok) ctx?.toast?.(res.error || 'That play failed.', 'error');
      else if (ctx?.haptic) ctx.haptic(30);
      render();
    });
  }

  root.querySelectorAll('[data-keep]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || !view?.you?.canKeep) return;
      keepSelected = Number(btn.dataset.keep);
      if (ctx?.haptic) ctx.haptic(8);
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
      if (!res.ok) ctx?.toast?.(res.error || 'That choice failed.', 'error');
      else if (ctx?.haptic) ctx.haptic(30);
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
        <button class="ro-icon-btn" data-close-ro-rules="1" aria-label="Close rules">✕</button>
      </header>
      <div class="ro-rules-scroll">${renderRulesHTML()}</div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-ro-rules]')) overlay.remove();
  });
}

export default {
  mount,
  update,
  unmount,
  closeOverlays,
  showRules,
};
