// Russian Roulette — phone UI ("ON-AIR STUDIO").
// Minimal, ADHD-clean, anti-peeping.
// - Dealing: private seat draw with tap-to-hide shutter + Rules / Tips buttons.
// - Your turn: live odds badge + giant PULL TRIGGER CTA + compact tactical bar
//   (Peek 1×, Spin 1×, Pass 1×) + private Peek result card with tap-to-hide shield.
// - Waiting: calm Eyes-Up-On-TV screen showing who holds the revolver + your tokens.
// - Eliminated: unmistakably faint card directing eyes up to the TV.
import { renderRulesHTML, renderTipsHTML, dealBlurb } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { stageSteps } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let tickTimer = null;
let busy = false;
let drawing = false;
let seatShielded = false;
let peekShielded = false;
let lastPeekTurnKey = '';
let lastStateKey = '';

const STAGES = ['Seat', 'Play', 'Result'];

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('rr-player');
  resetState();
  tickTimer = setInterval(tick, 150);
}

function resetState() {
  payload = null;
  view = null;
  skew = 0;
  busy = false;
  drawing = false;
  seatShielded = false;
  peekShielded = false;
  lastPeekTurnKey = '';
  lastStateKey = '';
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  closeOverlays();
  root = null;
  ctx = null;
}

function closeOverlays() {
  document.querySelectorAll('.rr-modal-overlay').forEach((el) => el.remove());
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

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

function tick() {
  if (!root || !view) return;
  tickCountdowns(root, skew);
}

function update(p, skewMs) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(skewMs) ? skewMs : p.serverNow - Date.now();
  const nextView = p.view;
  if (!nextView) return;

  const prevView = view;
  view = nextView;

  const stateKey =
    view.phase === 'dealing'
      ? 'dealing'
      : view.phase === 'ended'
        ? 'ended'
        : `${view.round}:${view.step}:${view.turnSeq}:${view.you?.alive ? 1 : 0}:${view.you?.isCurrentTurn ? 1 : 0}`;

  if (stateKey !== lastStateKey) {
    const prevKey = lastStateKey;
    lastStateKey = stateKey;
    busy = false;
    onStateTransition(prevView, view, prevKey);
  }

  // Reveal a fresh peek result unshielded once when it arrives, then let player toggle shield.
  const peekKey = view.you?.peekResult ? `${view.round}:${view.turnSeq}:${view.you.peekResult}` : '';
  if (peekKey !== lastPeekTurnKey) {
    lastPeekTurnKey = peekKey;
    peekShielded = false;
  }

  render();
}

function onStateTransition(prev, next, prevKey) {
  if (!prevKey) {
    if (next.phase === 'dealing') sfx('playAlert');
    return;
  }
  if (next.phase === 'ended') {
    const won = next.result?.winnerId === next.you?.id;
    sfx(won ? 'playWin' : 'playAlert');
    vibe(won ? [40, 60, 90] : 20);
    return;
  }
  if (prev?.you?.alive && next.you && !next.you.alive) {
    sfx('playEliminatedSelf');
    vibe([80, 40, 120]);
    return;
  }
  if (next.step === 'turn' && next.you?.isCurrentTurn && !prev?.you?.isCurrentTurn) {
    sfx('playAlert');
    vibe([25, 30, 25]);
    return;
  }
  if (next.step === 'round_end' && prev?.step === 'turn') {
    sfx('playReveal');
    vibe(20);
  }
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function stageIndex() {
  if (view.phase === 'dealing') return 0;
  if (view.phase === 'ended') return 2;
  return 1;
}

function renderHead() {
  const t = view.timer || {};
  const paused = !!t.paused;
  const you = view.you;
  const isTurn = view.step === 'turn' && you?.isCurrentTurn && you?.alive;
  const dead = you && !you.alive;

  let badgeTxt = 'WAITING';
  let badgeCls = 'step-wait';
  if (view.phase === 'dealing') {
    badgeTxt = 'SEAT DRAW';
    badgeCls = 'step-deal';
  } else if (view.phase === 'ended') {
    badgeTxt = 'RESULT';
    badgeCls = 'step-ended';
  } else if (dead) {
    badgeTxt = 'ELIMINATED';
    badgeCls = 'step-dead';
  } else if (view.step === 'round_end') {
    badgeTxt = 'RELOAD';
    badgeCls = 'step-reload';
  } else if (isTurn) {
    badgeTxt = 'YOUR TURN';
    badgeCls = 'step-turn';
  }

  const clockLabel = paused ? 'PAUSED' : view.step === 'round_end' ? 'HOST NEXT' : 'TURN';
  const showClock = view.phase === 'playing' && view.step === 'turn';

  return `<header class="rr-head">
    <div class="rr-head-top">
      <div class="rr-head-l">
        <span class="rr-round">${view.phase === 'ended' ? 'FINAL' : view.round ? `RD ${view.round}` : 'SEATS'}</span>
        <span class="rr-step ${badgeCls}">${badgeTxt}</span>
      </div>
      <div class="rr-head-r">
        ${soundBtnHTML()}
        <button type="button" class="rr-icon-btn" id="rr-tips-btn" aria-label="Strategy tips" title="Strategy tips">★</button>
        <button type="button" class="rr-icon-btn" id="rr-rules-btn" aria-label="How to play" title="How to play">?</button>
        ${
          showClock
            ? `<div class="rr-clock ${paused ? 'paused' : ''}">
                <div class="rr-clock-time" ${timerAttrs(t, view.roundMs, skew)}>--:--</div>
                <div class="rr-clock-label">${clockLabel}</div>
              </div>`
            : ''
        }
      </div>
    </div>
    <div class="rr-steps">${stageSteps(STAGES, stageIndex())}</div>
  </header>`;
}

function renderDealing() {
  const you = view.you;
  const drawn = view.drawnCount ?? 0;
  const total = view.totalPlayers ?? 0;
  const all = total > 0 && drawn >= total;

  if (!view.drawn || !you) {
    return `<div class="rr-deal">
      ${renderHead()}
      <main class="rr-deal-body">
        <div class="eyebrow">RUSSIAN ROULETTE</div>
        <h1 class="rr-deal-h1">DRAW YOUR <em>SEAT</em></h1>
        <p class="rr-deal-p">${esc(dealBlurb())}</p>
        <button type="button" class="rr-draw-card" id="rr-draw-btn" aria-label="Tap to draw your seat number">
          <span class="rr-draw-q" aria-hidden="true">#?</span>
          <span class="rr-draw-t">TAP TO DRAW</span>
          <span class="rr-draw-s">Private seat number · eyes up on TV after</span>
        </button>
        <div class="rr-deal-actions">
          <button type="button" class="rr-ghost-btn" data-open-rules="1">How to Play</button>
          <button type="button" class="rr-ghost-btn" data-open-tips="1">Private Tips</button>
        </div>
        <div class="rr-deal-progress"><span class="pulse-dot" aria-hidden="true"></span>${drawn} of ${total} seated</div>
      </main>
    </div>`;
  }

  return `<div class="rr-deal drawn">
    ${renderHead()}
    <main class="rr-deal-body">
      <div class="eyebrow">YOUR SEAT NUMBER</div>
      <button type="button" class="rr-seat-reveal ${seatShielded ? 'is-shielded' : ''}" id="rr-seat-shield" aria-pressed="${seatShielded ? 'true' : 'false'}">
        <span class="rr-shutter-tag">${seatShielded ? 'SHIELDED · TAP TO SHOW' : 'TAP TO HIDE'}</span>
        <b>${seatShielded ? '•••' : `#${you.number}`}</b>
        <p>${seatShielded ? 'Seat number hidden from nearby eyes.' : 'Clockwise firing order follows seat numbers 1 to N.'}</p>
      </button>
      <div class="rr-deal-actions">
        <button type="button" class="rr-ghost-btn" data-open-rules="1">How to Play</button>
        <button type="button" class="rr-ghost-btn" data-open-tips="1">Private Tips</button>
      </div>
      <div class="rr-deal-progress">${all ? 'ALL SEATED — WATCH THE TV FOR ROUND 1' : `${drawn} OF ${total} SEATED · WAITING FOR THE TABLE…`}</div>
    </main>
  </div>`;
}

function renderTokenStatusStrip(you) {
  if (view.options?.tactics !== 1) {
    return `<div class="rr-me-strip">
      <div class="rr-me-cell"><span>SEAT</span><b>#${you.number}</b></div>
      <div class="rr-me-cell"><span>NERVE</span><b>⚡ ${you.nerve || 0}</b></div>
      <div class="rr-me-cell"><span>MODE</span><b>CLASSIC</b></div>
    </div>`;
  }
  const pill = (label, used) => `<span class="rr-tok ${used ? 'used' : 'avail'}">${label}${used ? ' ✕' : ''}</span>`;
  return `<div class="rr-me-strip">
    <div class="rr-me-cell"><span>SEAT</span><b>#${you.number}</b></div>
    <div class="rr-me-cell"><span>NERVE</span><b>⚡ ${you.nerve || 0}</b></div>
    <div class="rr-me-tokens">
      ${pill('PEEK', you.usedPeek)}
      ${pill('SPIN', you.usedSpin)}
      ${pill('PASS', you.usedPass)}
    </div>
  </div>`;
}

function renderOddsBanner() {
  const cyl = view.cylinder;
  if (!cyl) return '';
  const hot = cyl.oddsPercent >= 50;
  return `<div class="rr-odds-bar ${hot ? 'hot' : ''}">
    <div class="rr-odds-main">
      <b>${cyl.remainingBullets} LIVE</b>
      <span>IN ${cyl.remaining} CHAMBER${cyl.remaining === 1 ? '' : 'S'}</span>
    </div>
    <span class="rr-odds-pct">${cyl.oddsPercent}%</span>
  </div>`;
}

function renderPeekCard(you) {
  if (!you.peekResult) return '';
  const isLive = you.peekResult === 'live';
  return `<button type="button" class="rr-peek-card ${peekShielded ? 'is-shielded' : isLive ? 'is-live' : 'is-blank'}" id="rr-peek-shield" aria-pressed="${peekShielded ? 'true' : 'false'}">
    <div class="rr-peek-top">
      <span class="eyebrow">SECRET CHAMBER CHECK</span>
      <span class="rr-shutter-tag">${peekShielded ? 'TAP TO SHOW' : 'TAP TO HIDE'}</span>
    </div>
    ${
      peekShielded
        ? `<div class="rr-peek-masked">CHAMBER RESULT SHIELDED</div>
           <p>Hidden from shoulder-surfing. Tap to peek again.</p>`
        : `<div class="rr-peek-val">${isLive ? 'LIVE ROUND' : 'BLANK CHAMBER'}</div>
           <p>${isLive ? 'Warning: pulling now eliminates you. Consider Pass or Spin!' : 'Safe to pull — earn +1 Nerve Point.'}</p>`
    }
  </button>`;
}

function renderYourTurn(you) {
  const paused = !!view.timer?.paused;
  const tacticsOn = view.options?.tactics === 1;
  const passTo = you.passTarget ? `→ #${you.passTarget.number} ${you.passTarget.name}` : 'Next seat';

  return `<section class="rr-turn-panel">
    ${renderOddsBanner()}
    ${renderPeekCard(you)}

    <div class="rr-trigger-wrap">
      <button type="button" class="rr-pull-btn ${paused ? 'is-paused' : ''}" id="rr-pull-btn" data-act="pull" ${!you.canPull || busy ? 'disabled' : ''}>
        <span class="rr-pull-ring" aria-hidden="true"></span>
        <span class="rr-pull-kicker">${paused ? 'CLOCK PAUSED' : 'YOUR TURN · SEAT #' + you.number}</span>
        <span class="rr-pull-main">PULL TRIGGER</span>
        <span class="rr-pull-sub">${paused ? 'Wait for the Host to resume' : 'Blank = +1 Nerve · Live = Eliminated'}</span>
      </button>
    </div>

    ${
      tacticsOn
        ? `<div class="rr-tactics" aria-label="Once-per-game tactical tokens">
            <button type="button" class="rr-tac-btn ${you.usedPeek ? 'used' : ''}" data-act="peek" ${!you.canPeek || busy ? 'disabled' : ''}>
              <b>PEEK</b>
              <span>${you.usedPeek ? 'USED' : '1× Secret'}</span>
            </button>
            <button type="button" class="rr-tac-btn ${you.usedSpin ? 'used' : ''}" data-act="spin" ${!you.canSpin || busy ? 'disabled' : ''}>
              <b>SPIN</b>
              <span>${you.usedSpin ? 'USED' : '1× Shuffle'}</span>
            </button>
            <button type="button" class="rr-tac-btn danger ${you.usedPass ? 'used' : ''}" data-act="pass" ${!you.canPass || busy ? 'disabled' : ''}>
              <b>PASS</b>
              <span>${you.usedPass ? 'USED' : esc(passTo)}</span>
            </button>
          </div>`
        : ''
    }
  </section>`;
}

function renderWaitingTurn(you) {
  const cur = view.currentPlayer;
  return `<section class="rr-wait-panel">
    ${renderOddsBanner()}
    <div class="rr-eyes-card">
      <div class="eyebrow">EYES UP ON THE TV</div>
      <h2>${cur ? `#${cur.number} ${esc(cur.name)}` : 'Next shooter'}</h2>
      <p>holds the revolver right now.</p>
    </div>
    ${renderTokenStatusStrip(you)}
    <div class="rr-deal-actions">
      <button type="button" class="rr-ghost-btn" data-open-tips="1">Private Strategy Tips</button>
      <button type="button" class="rr-ghost-btn" data-open-rules="1">Rules</button>
    </div>
  </section>`;
}

function renderRoundEnd(you) {
  const sum = view.lastRoundSummary;
  return `<section class="rr-wait-panel">
    <div class="rr-eyes-card reload">
      <div class="eyebrow">ROUND ${view.round} COMPLETE · YOU SURVIVED</div>
      <h2>${view.aliveCount} Survivors Left</h2>
      <p>Eyes up on the TV. Waiting for the Host to load Round ${view.nextRound || view.round + 1}${sum ? ` (${sum.nextBullets} live in ${sum.survivors} chambers)` : ''}.</p>
    </div>
    ${renderTokenStatusStrip(you)}
  </section>`;
}

function renderEliminated(you) {
  return `<section class="rr-dead-panel">
    <div class="rr-dead-card">
      <div class="rr-dead-badge">ELIMINATED · ROUND ${you.deathRound ?? view.round}</div>
      <h2>Seat #${you.number} Out</h2>
      <p>You survived <b>${you.nerve || 0}</b> blank shot${(you.nerve || 0) === 1 ? '' : 's'} (⚡${you.nerve || 0} Nerve).</p>
      <p class="rr-dead-tv">Eyes up on the TV to watch the remaining ${view.aliveCount} survivor${view.aliveCount === 1 ? '' : 's'}.</p>
    </div>
  </section>`;
}

function renderPlaying() {
  const you = view.you;
  let body = '';
  if (!you.alive || you.excluded) {
    body = renderEliminated(you);
  } else if (view.step === 'round_end' || view.awaitingNextRound) {
    body = renderRoundEnd(you);
  } else if (you.isCurrentTurn) {
    body = renderYourTurn(you);
  } else {
    body = renderWaitingTurn(you);
  }

  return `<div class="rr-shell">
    ${renderHead()}
    ${view.timer?.paused ? '<div class="rr-banner paused"><b>PAUSED</b><span>The Host paused the clock.</span></div>' : ''}
    <main class="rr-main">
      ${you.alive && you.isCurrentTurn && view.step === 'turn' ? renderTokenStatusStrip(you) : ''}
      ${body}
    </main>
  </div>`;
}

function renderEnded() {
  const res = view.result;
  const youId = view.you?.id;
  if (!res) {
    return `<div class="rr-ended">${renderHead()}<main class="rr-end-body"><p class="muted">Game over.</p></main></div>`;
  }
  const youRow = res.players.find((p) => p.id === youId);
  const delta = res.points?.[youId] ?? 0;
  const rows = res.players
    .map(
      (p) => `<div class="rr-end-row ${p.id === youId ? 'you' : ''} ${p.rank === 1 ? 'champ' : ''} ${!p.alive ? 'dead' : ''}">
        <span class="rk">${p.rank}</span>
        <div class="who">
          <b>#${p.number} ${esc(p.name)}${p.id === youId ? ' <em>you</em>' : ''}</b>
          <small>${esc(p.detail || '')}</small>
        </div>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}</span>
      </div>`,
    )
    .join('');

  return `<div class="rr-ended">
    ${renderHead()}
    <main class="rr-end-body">
      <div class="rr-end-banner">
        <div class="eyebrow">RUSSIAN ROULETTE · GAME OVER</div>
        <h1>${esc(res.winnerName)} survives</h1>
        <p>${esc(res.subline || '')}</p>
      </div>
      <div class="rr-end-you">
        You finished <b>#${youRow?.rank ?? '—'}</b> (⚡${youRow?.nerve ?? 0} Nerve) —
        <span class="${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}">${delta > 0 ? '+' : ''}${delta} game point${Math.abs(delta) === 1 ? '' : 's'}</span>.
      </div>
      <section class="rr-end-card">
        <div class="rr-end-head"><h3>Final standings</h3><span>${res.round} round${res.round === 1 ? '' : 's'}</span></div>
        <div class="rr-end-list">${rows}</div>
      </section>
      <p class="rr-footnote">Waiting for the Host to return everyone to the lobby…</p>
    </main>
  </div>`;
}

function render() {
  if (!root || !view) return;
  if (view.phase === 'dealing') {
    root.innerHTML = renderDealing();
    bindCommon();
    bindDealing();
    return;
  }
  if (view.phase === 'ended') {
    root.innerHTML = renderEnded();
    bindCommon();
    return;
  }
  root.innerHTML = renderPlaying();
  bindCommon();
  bindPlaying();
  tick();
}

// ---------------------------------------------------------------------------
// Bindings & Actions
// ---------------------------------------------------------------------------

function bindCommon() {
  root.querySelector('#rr-rules-btn')?.addEventListener('click', () => {
    sfx('playTap');
    showRules();
  });
  root.querySelector('#rr-tips-btn')?.addEventListener('click', () => {
    sfx('playTap');
    showTips();
  });
  root.querySelectorAll('[data-open-rules]').forEach((b) =>
    b.addEventListener('click', () => {
      sfx('playTap');
      showRules();
    }),
  );
  root.querySelectorAll('[data-open-tips]').forEach((b) =>
    b.addEventListener('click', () => {
      sfx('playTap');
      showTips();
    }),
  );
}

function bindDealing() {
  const drawBtn = root.querySelector('#rr-draw-btn');
  if (drawBtn) {
    drawBtn.addEventListener('click', async () => {
      if (drawing || busy) return;
      busy = true;
      drawing = true;
      drawBtn.disabled = true;
      sfx('playTap');
      vibe(18);
      const res = await ctx.draw();
      busy = false;
      drawing = false;
      if (!res || !res.ok) {
        ctx?.toast?.(res?.error || 'Could not draw seat number.', 'error');
        render();
      } else {
        sfx('playDraw');
      }
    });
  }

  const shield = root.querySelector('#rr-seat-shield');
  if (shield) {
    shield.addEventListener('click', () => {
      seatShielded = !seatShielded;
      sfx('playTap');
      render();
    });
  }
}

function bindPlaying() {
  const peekShield = root.querySelector('#rr-peek-shield');
  if (peekShield) {
    peekShield.addEventListener('click', () => {
      peekShielded = !peekShielded;
      sfx('playTap');
      vibe(8);
      render();
    });
  }

  root.querySelectorAll('[data-act]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (busy) return;
      const type = btn.dataset.act;
      busy = true;
      render();
      sfx(type === 'pull' ? 'playDryClick' : type === 'spin' ? 'playCylinderSpin' : type === 'peek' ? 'playWhisperPing' : 'playSelect');
      vibe(type === 'pull' ? 28 : 14);
      let res;
      try {
        res = await ctx.send({ type });
      } catch {
        res = { ok: false, error: 'Connection error — try again.' };
      }
      busy = false;
      if (!res || !res.ok) {
        ctx?.toast?.(res?.error || 'Action failed.', 'error');
        sfx('playLose');
        render();
      } else if (type === 'peek') {
        sfx('playReveal');
      }
    });
  });
}

// ---------------------------------------------------------------------------
// Rules & Private Tips Modals
// ---------------------------------------------------------------------------

function showModal(title, eyebrow, bodyHtml) {
  closeOverlays();
  const overlay = document.createElement('div');
  overlay.className = 'rr-modal-overlay';
  overlay.innerHTML = `
    <div class="rr-modal-panel" role="dialog" aria-modal="true" aria-label="${esc(title)}">
      <header class="rr-modal-head">
        <div><div class="eyebrow">${esc(eyebrow)}</div><h2>${esc(title)}</h2></div>
        <button type="button" class="icon-btn" data-close-rr-modal="1" aria-label="Close">✕</button>
      </header>
      <div class="rr-modal-scroll">${bodyHtml}</div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-rr-modal]')) overlay.remove();
  });
}

function showRules() {
  const playersCount = view?.totalPlayers ?? payload?.room?.playerCount;
  showModal('Rules & how to play', 'RUSSIAN ROULETTE', renderRulesHTML({ playersCount }));
}

function showTips() {
  showModal('Private strategy tips', 'ONLY ON YOUR PHONE', renderTipsHTML());
}

export function briefingHTML({ playersCount } = {}) {
  return renderRulesHTML({ playersCount });
}

export default {
  mount,
  update,
  unmount,
  closeOverlays,
  showRules,
};
