// Equation High-Low — phone UI ("Midnight Studio").
// Private hidden card with 1-tap veil shutter, poker betting controls,
// tactile 7-slot Formula Builder (supports High 20, Low 1, and dual-formula
// Swing with live order-of-operations evaluation), showdown reveal & final rank.
import { ICONS, cardHTML, renderRulesHTML, tvSlides, opSymbol, formatNumber } from './content.js';
import { evaluateEquation, HIGH_TARGET, LOW_TARGET } from './engine.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { stageSteps } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let busy = false;
let veilHidden = false;
let raiseAmt = 1;
let lastStepKey = '';
let tickTimer = null;
let rulesOverlayEl = null;

// Formula builder local state (resets each hand)
let targetMode = 'high'; // 'high' | 'low' | 'swing'
let swingTab = 'high';   // 'high' | 'low' when targetMode === 'swing'
let sqrtSelectMode = false;
let drafts = {
  high: { cardIds: [null, null, null, null], ops: [null, null, null], sqrtIndex: null },
  low: { cardIds: [null, null, null, null], ops: [null, null, null], sqrtIndex: null },
};

const STAGES = ['Seat', 'Bet', 'Formula', 'Showdown'];

function emptyDraft() {
  return { cardIds: [null, null, null, null], ops: [null, null, null], sqrtIndex: null };
}

function resetDrafts() {
  targetMode = 'high';
  swingTab = 'high';
  sqrtSelectMode = false;
  drafts = { high: emptyDraft(), low: emptyDraft() };
}

function activeDraftKey() {
  if (targetMode === 'low') return 'low';
  if (targetMode === 'swing') return swingTab;
  return 'high';
}

function evalDraft(key) {
  const you = view?.you;
  if (!you || !Array.isArray(you.hand) || you.hand.length !== 4) return null;
  const d = drafts[key];
  if (!d || d.cardIds.some((x) => !x) || d.ops.some((x) => !x)) return { incomplete: true };
  return evaluateEquation(you.hand, you.ops, you.hasSqrt, d);
}

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('ehl-player');
  resetState();
  tickTimer = setInterval(tick, 200);
}

function resetState() {
  payload = null;
  view = null;
  busy = false;
  veilHidden = false;
  raiseAmt = 1;
  lastStepKey = '';
  resetDrafts();
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  closeRulesOverlay();
  root = null;
  ctx = null;
  payload = null;
  view = null;
}

function closeOverlays() {
  closeRulesOverlay();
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

function update(p, skewMs) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(skewMs) ? skewMs : (p.serverNow || Date.now()) - Date.now();
  view = p.view;
  if (!view) return;

  const key =
    view.phase === 'dealing'
      ? 'dealing'
      : view.phase === 'ended'
        ? 'ended'
        : `${view.round}:${view.step}:${view.currentPlayerId || ''}`;

  if (key !== lastStepKey) {
    const prevRound = Number(lastStepKey.split(':')[0] || 0);
    lastStepKey = key;
    busy = false;
    if (view.phase === 'playing') {
      if (view.round !== prevRound) {
        resetDrafts();
        raiseAmt = 1;
      }
      if ((view.step === 'bet1' || view.step === 'bet2') && view.you?.isYourTurn) {
        raiseAmt = Math.min(Math.max(1, raiseAmt), Math.max(1, view.you.maxRaise || 1));
        sfx('playAlert');
        vibe([25, 35, 25]);
      } else if (view.step === 'build' && view.you?.canSubmitEquation) {
        sfx('playRound');
        vibe(20);
      } else if (view.step === 'reveal') {
        sfx('playCheckpoint');
      }
    } else if (view.phase === 'ended') {
      sfx('playWin');
      vibe([40, 60, 40]);
    }
  }

  render();
}

// ---------------------------------------------------------------------------
// Shell & Header
// ---------------------------------------------------------------------------

function stageIndex() {
  if (view.phase === 'dealing') return 0;
  if (view.phase === 'ended' || view.step === 'reveal') return 3;
  if (view.step === 'build') return 2;
  return 1;
}

function renderHead(chip, stepChip, idleClock = false) {
  const t = view.timer || {};
  const muted = !!ctx?.sound?.muted;
  return `
    <header class="ehl-head">
      <h1 class="sr-only">Equation High-Low</h1>
      <div class="ehl-head-top">
        <div class="ehl-head-l">
          <span class="ehl-round">${esc(chip)}</span>
          ${stepChip ? `<span class="ehl-step">${esc(stepChip)}</span>` : ''}
        </div>
        <div class="ehl-head-r">
          <button type="button" class="ehl-icon-btn" data-ehl-rules="1" aria-label="How to play">?</button>
          <button type="button" class="ehl-icon-btn snd-btn" data-sound-toggle aria-pressed="${muted}" aria-label="Mute or unmute">${muted ? '🔇' : '🔊'}</button>
          <div class="ehl-clock ${t.paused ? 'paused' : ''} ${idleClock ? 'idle' : ''}">
            <div class="ehl-clock-time" ${idleClock ? 'data-idle="1"' : timerAttrs(t, view.roundMs, skew)}>--:--</div>
            <div class="ehl-clock-label">${idleClock ? '—' : t.paused ? 'PAUSED' : 'LEFT'}</div>
          </div>
        </div>
      </div>
      <div class="ehl-steps">${stageSteps(STAGES, stageIndex())}</div>
    </header>`;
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
  const scrollerBefore = root.querySelector('.ehl-body');
  const keepTop = scrollerBefore ? scrollerBefore.scrollTop : 0;
  root.innerHTML = renderPlaying();
  const scrollerAfter = root.querySelector('.ehl-body');
  if (scrollerAfter && keepTop > 0) scrollerAfter.scrollTop = keepTop;
  bindCommon();
  bindPlaying();
  tickCountdowns(root, skew);
}

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

function renderDealing() {
  const all = view.drawnCount >= view.totalPlayers;
  const body = !view.drawn
    ? `<button type="button" class="ehl-draw-card" id="ehl-draw-btn" ${busy ? 'disabled' : ''}>
        <span class="ehl-draw-q" aria-hidden="true">?</span>
        <span class="ehl-draw-call">Tap to draw your seat</span>
        <span class="ehl-draw-note">${view.totalHands} hands · ${view.startChips} starting chips</span>
      </button>`
    : `<div class="ehl-draw-reveal">
        <div class="ehl-draw-kicker">YOUR TABLE SEAT</div>
        <div class="ehl-draw-number">#${view.you?.seat ?? '?'}</div>
        <p>You start with <b>${view.startChips} chips</b>. Dealer rotates clockwise every hand.</p>
      </div>`;
  return `<div class="ehl-deal">
    ${renderHead('SEAT DRAW', 'DRAW', true)}
    <div class="ehl-deal-body">
      ${body}
      <div class="ehl-deal-progress">${view.drawnCount} of ${view.totalPlayers} seated</div>
      <div class="ehl-deal-foot">${all ? 'ALL SEATED — WAITING FOR THE HOST TO BEGIN' : 'WAITING FOR OTHER PLAYERS TO DRAW…'}</div>
    </div>
  </div>`;
}

function bindDealing() {
  bindCommon();
  const btn = root.querySelector('#ehl-draw-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      const res = await ctx.draw();
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Could not draw.', 'error');
        render();
      } else {
        sfx('playDraw');
        vibe(20);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Playing — HUD + Hand Tray + Hero
// ---------------------------------------------------------------------------

function hudHTML(you) {
  const potVal = view.step === 'reveal' && view.reveal ? view.reveal.pot : view.pot;
  return `<section class="ehl-hud">
    <div class="ehl-hud-stat">
      <span>YOUR CHIPS</span>
      <b>${ICONS.chip} ${you.chips}</b>
    </div>
    <div class="ehl-hud-stat is-pot">
      <span>POT</span>
      <b>${potVal}</b>
    </div>
    <div class="ehl-hud-stat">
      <span>TO CALL</span>
      <b>${view.currentBet || 0}</b>
    </div>
  </section>`;
}

function myHandStripHTML(you) {
  if (!you.inHand) {
    return `<section class="ehl-hand-strip is-out"><span>${you.eliminated ? 'Busted — watching the remaining hands.' : 'Sitting out this hand.'}</span></section>`;
  }
  const cards = (you.hand || [])
    .map((c) => {
      if (c.hidden && veilHidden) {
        return cardHTML({ id: c.id, hidden: true }, { size: 'sm' });
      }
      return cardHTML(c, { size: 'sm', showHiddenBadge: true });
    })
    .join('');
  const ops = (you.ops || []).map((o) => `<span class="ehl-op-chip">${opSymbol(o)}</span>`).join('');
  return `<section class="ehl-hand-strip">
    <div class="ehl-hand-top">
      <span class="ehl-hand-kicker">YOUR HAND · 1 SECRET + ${Math.max(0, (you.hand || []).length - 1)} OPEN</span>
      <button type="button" class="ehl-shutter" data-ehl-veil="1">${ICONS.lock} ${veilHidden ? 'PEEK' : 'HIDE'}</button>
    </div>
    <div class="ehl-hand-row">
      <div class="ehl-hand-cards">${cards}</div>
      <div class="ehl-hand-ops">
        ${ops}
        ${you.hasSqrt ? '<span class="ehl-op-chip is-sqrt">√</span>' : ''}
      </div>
    </div>
  </section>`;
}

function renderBetHero(you) {
  if (you.eliminated) {
    return `<section class="ehl-hero is-wait"><div class="ehl-kicker">BUSTED</div><h2>Out of chips</h2><p>Watch the remaining hands on the TV.</p></section>`;
  }
  if (you.folded) {
    return `<section class="ehl-hero is-wait"><div class="ehl-kicker">FOLDED</div><h2>You folded Hand ${view.round}</h2><p>Waiting for the remaining contenders to finish betting and showdown.</p></section>`;
  }
  if (you.allIn) {
    return `<section class="ehl-hero is-wait"><div class="ehl-kicker">ALL-IN</div><h2>You are ALL-IN!</h2><p>No more chips to bet — once betting closes, you will build your formula for showdown.</p></section>`;
  }
  if (!you.isYourTurn) {
    return `<section class="ehl-hero is-wait">
      <div class="ehl-kicker">${view.step === 'bet1' ? 'STREET 1 BETTING' : 'STREET 2 FINAL BETTING'}</div>
      <h2>Waiting for ${esc(view.currentPlayerName || 'next player')}…</h2>
      <p>Pot is <b>${view.pot} chips</b> · Current bet to match: <b>${view.currentBet}</b>. Watch the TV open cards and plan your formula!</p>
    </section>`;
  }

  const maxR = Math.max(1, you.maxRaise || 1);
  const clampedRaise = Math.max(1, Math.min(maxR, raiseAmt));
  const quickRaises = [...new Set([1, 2, 5, maxR].filter((n) => n >= 1 && n <= maxR))];

  return `<section class="ehl-hero is-turn">
    <div class="ehl-kicker">YOUR TURN · ${view.step === 'bet1' ? 'STREET 1' : 'FINAL STREET'}</div>
    <h2>${you.canCheck ? 'Check or Bet' : `Call ${you.callAmount} or Raise`}</h2>
    <div class="ehl-bet-primary">
      ${
        you.canCheck
          ? `<button type="button" class="btn primary big block" data-bet="check" ${busy ? 'disabled' : ''}>CHECK</button>`
          : `<button type="button" class="btn primary big block" data-bet="call" ${busy ? 'disabled' : ''}>${you.callAmount < you.toCall ? `CALL ALL-IN (${you.callAmount})` : `CALL ${you.callAmount}`}</button>`
      }
    </div>
    ${
      you.canRaise
        ? `<div class="ehl-raise-box">
            <div class="ehl-raise-top">
              <span>${you.toCall === 0 ? 'BET AMOUNT' : 'RAISE BY'}</span>
              <b>+${clampedRaise} chips ${you.toCall > 0 ? `(total ${you.toCall + clampedRaise})` : ''}</b>
            </div>
            <div class="ehl-raise-chips">
              ${quickRaises.map((n) => `<button type="button" class="ehl-rchip ${clampedRaise === n ? 'is-on' : ''}" data-raise-set="${n}">${n === maxR && maxR > 1 ? `MAX (${n})` : `+${n}`}</button>`).join('')}
            </div>
            <button type="button" class="btn accent block ehl-raise-go" data-bet="raise" ${busy ? 'disabled' : ''}>
              ${you.toCall === 0 ? `BET ${clampedRaise}` : `RAISE +${clampedRaise}`}
            </button>
          </div>`
        : ''
    }
    <button type="button" class="btn ghost block ehl-fold-btn" data-bet="fold" ${busy ? 'disabled' : ''}>FOLD</button>
  </section>`;
}

function renderBuildHero(you) {
  if (!you.inHand || you.folded) {
    return `<section class="ehl-hero is-wait">
      <div class="ehl-kicker">BUILD PHASE</div>
      <h2>Contenders are building formulas…</h2>
      <p>Eyes on the TV — showdown begins as soon as everyone locks in.</p>
    </section>`;
  }
  if (you.submitted) {
    const tLabel = you.target === 'swing' ? 'SWING (20 & 1)' : you.target === 'low' ? 'LOW (1)' : 'HIGH (20)';
    return `<section class="ehl-hero is-locked">
      <div class="ehl-kicker">FORMULA LOCKED IN</div>
      <h2>Target: ${esc(tLabel)}</h2>
      ${you.eqHigh ? `<div class="ehl-locked-eq"><span>HIGH (20)</span><code>${esc(you.eqHigh.text)}</code><b>= ${formatNumber(you.eqHigh.value)}</b></div>` : ''}
      ${you.eqLow ? `<div class="ehl-locked-eq"><span>LOW (1)</span><code>${esc(you.eqLow.text)}</code><b>= ${formatNumber(you.eqLow.value)}</b></div>` : ''}
      <p>Waiting for the remaining contenders to lock in…</p>
    </section>`;
  }

  const key = activeDraftKey();
  const d = drafts[key];
  const byId = new Map((you.hand || []).map((c) => [c.id, c]));
  const usedCards = new Set(d.cardIds.filter(Boolean));
  const usedOps = new Set(d.ops.filter(Boolean));

  const hiEval = evalDraft('high');
  const loEval = evalDraft('low');
  const curEval = key === 'high' ? hiEval : loEval;
  const curTarget = key === 'high' ? HIGH_TARGET : LOW_TARGET;

  const canLock =
    targetMode === 'high'
      ? !!(hiEval && hiEval.ok)
      : targetMode === 'low'
        ? !!(loEval && loEval.ok)
        : !!(hiEval && hiEval.ok && loEval && loEval.ok);

  let evalBadge = '<div class="ehl-eval-bar is-empty">Tap all 4 cards &amp; 3 operators to preview result</div>';
  if (curEval && curEval.ok) {
    const dist = Math.abs(curEval.value - curTarget);
    const exact = dist < 1e-6;
    evalBadge = `<div class="ehl-eval-bar ${exact ? 'is-exact' : 'is-valid'}">
      <span class="ehl-eval-val">= <b>${formatNumber(curEval.value)}</b></span>
      <span class="ehl-eval-dist">${exact ? `EXACT ${curTarget}! ★` : `${formatNumber(dist)} from ${curTarget}`}</span>
    </div>`;
  } else if (curEval && !curEval.incomplete) {
    evalBadge = `<div class="ehl-eval-bar is-error">${esc(curEval.error || 'Invalid equation')}</div>`;
  }

  // Build 7-slot expression bar: [N0] [op0] [N1] [op1] [N2] [op2] [N3]
  const slots = [];
  for (let i = 0; i < 4; i++) {
    const cid = d.cardIds[i];
    const card = cid ? byId.get(cid) : null;
    const isSqrt = d.sqrtIndex === i;
    slots.push(
      `<button type="button" class="ehl-slot is-num ${card ? `is-filled is-${card.color}` : ''} ${sqrtSelectMode && card ? 'is-sqrt-pick' : ''}" data-slot-num="${i}">
        ${isSqrt ? '<span class="ehl-slot-sqrt">√</span>' : ''}
        <span>${card ? card.value : `N${i + 1}`}</span>
      </button>`,
    );
    if (i < 3) {
      const op = d.ops[i];
      slots.push(
        `<button type="button" class="ehl-slot is-op ${op ? 'is-filled' : ''}" data-slot-op="${i}">
          <span>${op ? opSymbol(op) : '○'}</span>
        </button>`,
      );
    }
  }

  const cardTray = (you.hand || [])
    .map((c) => cardHTML(c, { size: 'md', interactive: true, used: usedCards.has(c.id), showHiddenBadge: true }))
    .join('');

  const opTray = (you.ops || [])
    .map(
      (op) => `<button type="button" class="ehl-op-btn ${usedOps.has(op) ? 'is-used' : ''}" data-op-pick="${esc(op)}" ${usedOps.has(op) ? 'disabled' : ''}>${opSymbol(op)}</button>`,
    )
    .join('');

  return `<section class="ehl-hero ehl-builder">
    <div class="ehl-kicker">BUILD YOUR SECRET FORMULA · POT ${view.pot} CHIPS</div>
    <div class="ehl-target-tabs" role="radiogroup" aria-label="Target">
      <button type="button" class="ehl-tbtn ${targetMode === 'high' ? 'is-on' : ''}" data-target="high">${ICONS.up} HIGH (20)</button>
      <button type="button" class="ehl-tbtn ${targetMode === 'low' ? 'is-on is-low' : ''}" data-target="low">${ICONS.down} LOW (1)</button>
      <button type="button" class="ehl-tbtn ${targetMode === 'swing' ? 'is-on is-swing' : ''}" data-target="swing">${ICONS.swing} SWING</button>
    </div>
    ${
      targetMode === 'swing'
        ? `<div class="ehl-swing-tabs">
            <button type="button" class="ehl-stab ${swingTab === 'high' ? 'is-on' : ''}" data-swing-tab="high">HIGH (20) ${hiEval?.ok ? `✓ ${formatNumber(hiEval.value)}` : '·'}</button>
            <button type="button" class="ehl-stab ${swingTab === 'low' ? 'is-on' : ''}" data-swing-tab="low">LOW (1) ${loEval?.ok ? `✓ ${formatNumber(loEval.value)}` : '·'}</button>
          </div>
          <p class="ehl-swing-note">Swing wins <b>100%</b> only if you win BOTH sides — miss either and you win 0.</p>`
        : ''
    }
    <div class="ehl-slots">${slots.join('')}</div>
    ${evalBadge}
    <div class="ehl-tray-label">TAP NUMBER CARDS (STANDARD ORDER: × ÷ BEFORE + −)</div>
    <div class="ehl-card-tray">${cardTray}</div>
    <div class="ehl-op-tray">
      ${opTray}
      ${
        you.hasSqrt
          ? `<button type="button" class="ehl-op-btn is-sqrt ${sqrtSelectMode ? 'is-active' : ''}" data-sqrt-toggle="1">√ ${sqrtSelectMode ? 'TAP NUM' : 'ROOT'}</button>`
          : ''
      }
      <button type="button" class="ehl-clear-btn" data-draft-clear="1">Clear</button>
    </div>
    <button type="button" class="btn primary big block ehl-lock-btn" id="ehl-lock-btn" ${canLock && !busy ? '' : 'disabled'}>
      ${canLock ? `LOCK IN ${targetMode.toUpperCase()} FORMULA` : targetMode === 'swing' ? 'COMPLETE BOTH HIGH & LOW FORMULAS' : 'PLACE 4 CARDS + 3 OPERATORS'}
    </button>
  </section>`;
}

function renderRevealHero(you) {
  const rev = view.reveal;
  if (!rev) return '';
  const mine = (rev.entries || []).find((e) => e.id === you.id);
  const won = mine?.won || 0;
  let headline = 'Showdown complete';
  if (rev.reason === 'fold') {
    const w = rev.highWinners?.[0];
    headline = w?.id === you.id ? `You won +${won} chips!` : `${w?.name || 'Winner'} won the pot`;
  } else if (rev.reason === 'swing') {
    headline = mine?.isSwingWinner ? `SWING SWEEP! +${won} CHIPS!` : 'Swing Sweep!';
  } else if (won > 0) {
    headline = `You won +${won} chips!`;
  } else if (mine?.swingFailed) {
    headline = 'Swing missed — 0 chips';
  }

  return `<section class="ehl-hero is-reveal ${won > 0 ? 'is-win' : ''}">
    <div class="ehl-kicker">HAND ${rev.hand} SHOWDOWN · POT ${rev.pot}</div>
    <h2>${esc(headline)}</h2>
    ${
      rev.reason !== 'fold'
        ? `<div class="ehl-rev-sides">
            <div><span>HIGH (20):</span> <b>${(rev.highWinners || []).map((w) => `${esc(w.name)} (${formatNumber(w.value)})`).join(', ') || '—'}</b></div>
            <div><span>LOW (1):</span> <b>${(rev.lowWinners || []).map((w) => `${esc(w.name)} (${formatNumber(w.value)})`).join(', ') || '—'}</b></div>
          </div>`
        : ''
    }
    <p class="ehl-wait-host">Waiting for the host to start <b>Hand ${view.nextRound}</b>.</p>
  </section>`;
}

function renderPlaying() {
  const you = view.you || {};
  const isReveal = view.step === 'reveal';
  const stepChip =
    view.step === 'bet1'
      ? 'BET 1'
      : view.step === 'bet2'
        ? 'BET 2'
        : view.step === 'build'
          ? 'FORMULA'
          : 'SHOWDOWN';
  let hero = '';
  if (view.step === 'bet1' || view.step === 'bet2') hero = renderBetHero(you);
  else if (view.step === 'build') hero = renderBuildHero(you);
  else hero = renderRevealHero(you);

  return `<div class="ehl-playing">
    ${renderHead(`HAND ${view.round}/${view.totalHands}`, stepChip, isReveal)}
    ${hudHTML(you)}
    <div class="ehl-body">
      ${view.step !== 'build' || you.submitted || you.folded ? myHandStripHTML(you) : ''}
      ${hero}
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Ended
// ---------------------------------------------------------------------------

function renderEnded() {
  const res = view.result;
  const youId = view.you?.id;
  if (!res) return `<div class="ehl-ending">${renderHead('VERDICT', 'GAME OVER', true)}</div>`;
  const players = (res.players || []).slice().sort((a, b) => a.rank - b.rank);
  const mine = players.find((p) => p.id === youId);
  const winner = players[0];
  return `<div class="ehl-ending">
    ${renderHead('VERDICT', 'GAME OVER', true)}
    <div class="ehl-end-body">
      <div class="ehl-res-banner ${mine?.rank === 1 ? 'win' : ''}">
        <div class="ehl-res-kicker">EQUATION HIGH-LOW · ${res.round} HANDS</div>
        <h1>${esc((winner?.name || 'WINNER').toUpperCase())} WINS</h1>
        <p>${esc(res.subline || '')}</p>
      </div>
      <div class="ehl-end-list">
        ${players
          .map(
            (p) => `<div class="ehl-end-row ${p.id === youId ? 'is-you' : ''} ${p.rank === 1 ? 'is-win' : ''}">
              <span class="ehl-er-rank">${p.rank}</span>
              <div class="ehl-er-who"><b>${esc(p.name)}${p.id === youId ? ' <em>you</em>' : ''}</b><span>${esc(p.detail || '')}</span></div>
              <span class="ehl-er-pts ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}"><b>${p.points > 0 ? '+' : ''}${p.points}</b><small>PTS</small></span>
            </div>`,
          )
          .join('')}
      </div>
      <p class="ehl-end-foot">Waiting for the host to return everyone to the lobby…</p>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Event Bindings
// ---------------------------------------------------------------------------

function bindCommon() {
  root.querySelectorAll('[data-ehl-rules]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx('playTap');
      showRules();
    });
  });
}

function bindPlaying() {
  root.querySelectorAll('[data-ehl-veil]').forEach((btn) => {
    btn.addEventListener('click', () => {
      veilHidden = !veilHidden;
      sfx('playTap');
      render();
    });
  });

  // Betting actions
  root.querySelectorAll('[data-raise-set]').forEach((btn) => {
    btn.addEventListener('click', () => {
      raiseAmt = Number(btn.dataset.raiseSet) || 1;
      sfx('playTap');
      render();
    });
  });

  root.querySelectorAll('[data-bet]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (busy) return;
      const type = btn.dataset.bet;
      const action = type === 'raise' ? { type: 'raise', amount: raiseAmt } : { type };
      busy = true;
      render();
      const res = await ctx.send(action);
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Bet action failed.', 'error');
        sfx('playLose');
      } else {
        sfx(type === 'fold' ? 'playSabotage' : type === 'raise' ? 'playGavel' : 'playLock');
        vibe(18);
      }
      render();
    });
  });

  // Formula Builder controls
  root.querySelectorAll('[data-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      targetMode = btn.dataset.target;
      sqrtSelectMode = false;
      sfx('playTap');
      render();
    });
  });

  root.querySelectorAll('[data-swing-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      swingTab = btn.dataset.swingTab === 'low' ? 'low' : 'high';
      sqrtSelectMode = false;
      sfx('playTap');
      render();
    });
  });

  root.querySelectorAll('[data-card-id]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const cid = btn.dataset.cardId;
      const d = drafts[activeDraftKey()];
      if (d.cardIds.includes(cid)) return;
      const idx = d.cardIds.indexOf(null);
      if (idx === -1) return;
      d.cardIds[idx] = cid;
      sfx('playSelect');
      vibe(8);
      render();
    });
  });

  root.querySelectorAll('[data-slot-num]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.slotNum);
      const d = drafts[activeDraftKey()];
      if (sqrtSelectMode && view?.you?.hasSqrt) {
        if (d.cardIds[idx]) {
          d.sqrtIndex = d.sqrtIndex === idx ? null : idx;
          sqrtSelectMode = false;
          sfx('playSelect');
          render();
        }
        return;
      }
      if (d.cardIds[idx]) {
        d.cardIds[idx] = null;
        if (d.sqrtIndex === idx) d.sqrtIndex = null;
        sfx('playTap');
        render();
      }
    });
  });

  root.querySelectorAll('[data-op-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const op = btn.dataset.opPick;
      const d = drafts[activeDraftKey()];
      if (d.ops.includes(op)) return;
      const idx = d.ops.indexOf(null);
      if (idx === -1) return;
      d.ops[idx] = op;
      sfx('playSelect');
      vibe(8);
      render();
    });
  });

  root.querySelectorAll('[data-slot-op]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.slotOp);
      const d = drafts[activeDraftKey()];
      if (d.ops[idx]) {
        d.ops[idx] = null;
        sfx('playTap');
        render();
      }
    });
  });

  root.querySelectorAll('[data-sqrt-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sqrtSelectMode = !sqrtSelectMode;
      sfx('playTap');
      render();
    });
  });

  root.querySelectorAll('[data-draft-clear]').forEach((btn) => {
    btn.addEventListener('click', () => {
      drafts[activeDraftKey()] = emptyDraft();
      sqrtSelectMode = false;
      sfx('playTap');
      render();
    });
  });

  const lockBtn = root.querySelector('#ehl-lock-btn');
  if (lockBtn) {
    lockBtn.addEventListener('click', async () => {
      if (busy) return;
      const action = { type: 'submit_equation', target: targetMode };
      if (targetMode === 'high' || targetMode === 'swing') action.eqHigh = drafts.high;
      if (targetMode === 'low' || targetMode === 'swing') action.eqLow = drafts.low;
      busy = true;
      render();
      const res = await ctx.send(action);
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Could not lock formula.', 'error');
        sfx('playLose');
      } else {
        sfx('playLock');
        vibe([25, 35]);
      }
      render();
    });
  }
}

// ---------------------------------------------------------------------------
// Rules Overlay
// ---------------------------------------------------------------------------

function showRules() {
  closeRulesOverlay();
  rulesOverlayEl = document.createElement('div');
  rulesOverlayEl.className = 'ehl-rules-overlay';
  rulesOverlayEl.innerHTML = `<div class="ehl-rules-panel" role="dialog" aria-modal="true" aria-label="Equation High-Low rules">
    <header class="ehl-rules-head">
      <div><div class="eyebrow">EQUATION HIGH-LOW</div><h2>Rules &amp; how to play</h2></div>
      <button type="button" class="ehl-icon-btn" data-close-ehl-rules="1" aria-label="Close rules">✕</button>
    </header>
    <div class="ehl-rules-scroll">${renderRulesHTML()}</div>
  </div>`;
  document.body.appendChild(rulesOverlayEl);
  rulesOverlayEl.addEventListener('click', (e) => {
    if (e.target === rulesOverlayEl || e.target.closest('[data-close-ehl-rules]')) closeRulesOverlay();
  });
}

function closeRulesOverlay() {
  if (rulesOverlayEl) {
    rulesOverlayEl.remove();
    rulesOverlayEl = null;
  }
  document.querySelectorAll('.ehl-rules-overlay').forEach((el) => el.remove());
}

export function briefingHTML() {
  return renderRulesHTML();
}
export function waitingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, closeOverlays, showRules };
