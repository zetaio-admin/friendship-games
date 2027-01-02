// Russian Roulette (Cylinder Strategy) — Phone UI.
// - Dealing: private seat draw (#1..#N) showing starting chamber letter (A..M) + anti-peep shutter.
// - Modify phase (#1 → #N, then #N → #1):
//     * Toggle OPEN vs SECRET move visibility (1 free each per round).
//     * Buy extra OPEN (1 pt, announced) or extra SECRET (2 pts, 100% silent) from cumulative points.
//     * 3 tactical tabs: Peek (1 or 2 chambers), Rotate (CW/CCW 1 step), Move Bullet (chamber + L/R).
//     * Anti-peep Private Secret Notebook displaying your secret peeks, moves & purchases.
//     * End Turn / Skip Turn button.
// - Firing phase: live clockwise shot tracker as Host fires #1 → #N with gunshot/click SFX & haptics.
// - Settlement: final ranking with payout minus spent open/secret move points.
import { renderRulesHTML, renderTipsHTML, dealBlurb, chamberLabel } from './content.js';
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
let notebookShielded = false;
let lastSecretId = 0;
let lastShotCount = 0;
let lastAimKey = '';
let lastStateKey = '';

// Local turn UI selections (persisted across re-renders within the same turn)
let selectedVis = 'open'; // 'open' | 'secret'
let selectedTab = 'peek'; // 'peek' | 'rotate' | 'move_bullet'
let selectedPeekChambers = []; // chamber indices
let selectedMoveChamber = null; // chamber index

const STAGES = ['Seat', 'Modify', 'Fire', 'Result'];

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
  notebookShielded = false;
  lastSecretId = 0;
  lastShotCount = 0;
  lastAimKey = '';
  lastStateKey = '';
  selectedVis = 'open';
  selectedTab = 'peek';
  selectedPeekChambers = [];
  selectedMoveChamber = null;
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

function syncDefaultsForTurn(nextView) {
  const you = nextView.you;
  const total = nextView.cylinder?.total || 0;
  // Prune invalid chamber selections if round shrank
  selectedPeekChambers = selectedPeekChambers.filter((i) => i >= 0 && i < total);
  if (selectedMoveChamber !== null && (selectedMoveChamber < 0 || selectedMoveChamber >= total)) {
    selectedMoveChamber = null;
  }
  if (!you) return;
  // Auto-switch visibility if current mode is empty and the other has free credits
  if (selectedVis === 'open' && you.openMovesLeft <= 0 && you.secretMovesLeft > 0) {
    selectedVis = 'secret';
  } else if (selectedVis === 'secret' && you.secretMovesLeft <= 0 && you.openMovesLeft > 0) {
    selectedVis = 'open';
  }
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
        : `${view.round}:${view.step}:${view.turnNumber}:${view.you?.alive ? 1 : 0}:${view.you?.isCurrentTurn ? 1 : 0}`;

  if (stateKey !== lastStateKey) {
    const prevKey = lastStateKey;
    lastStateKey = stateKey;
    busy = false;
    // Reset selection buffers on new turn or new round
    if (!prevView || prevView.round !== view.round || prevView.turnNumber !== view.turnNumber) {
      selectedPeekChambers = [];
      selectedMoveChamber = null;
    }
    onStateTransition(prevView, view, prevKey);
  } else if (
    prevView?.you &&
    view.you &&
    (prevView.you.hasActedThisTurn !== view.you.hasActedThisTurn ||
      prevView.you.openMovesLeft !== view.you.openMovesLeft ||
      prevView.you.secretMovesLeft !== view.you.secretMovesLeft)
  ) {
    busy = false;
  }

  // Unshield private secret notebook automatically when a new secret entry arrives
  const logs = view.you?.secretLog || [];
  const latestSecretId = logs.length ? logs[logs.length - 1].id || logs.length : 0;
  if (latestSecretId !== lastSecretId) {
    lastSecretId = latestSecretId;
    if (logs.length > 0) notebookShielded = false;
  }

  // Audio/haptic cues for rotating onto YOU and live shots during firing phase
  const cyl = view.cylinder;
  const aimKey =
    view.step === 'firing' && cyl?.firingActive && cyl?.firingSubstep === 'aiming' && cyl?.nextTarget
      ? `${view.round}:${cyl.firingIndex}:${cyl.nextTarget.id}`
      : '';
  if (aimKey && aimKey !== lastAimKey) {
    lastAimKey = aimKey;
    if (cyl.nextTarget.id === view.you?.id) {
      sfx('playCylinderSpin');
      vibe([25, 45, 25]);
    }
  } else if (!aimKey) {
    lastAimKey = '';
  }

  const shots = cyl?.firingResults || [];
  if (view.round !== prevView?.round) {
    lastShotCount = shots.length;
  } else if (shots.length > lastShotCount) {
    const latestShot = shots[shots.length - 1];
    lastShotCount = shots.length;
    if (latestShot?.playerId === view.you?.id) {
      if (latestShot.outcome === 'live') {
        sfx('playEliminatedSelf');
        vibe([90, 45, 130]);
      } else {
        sfx('playDryClick');
        vibe([20, 25, 40]);
      }
    } else if (latestShot?.outcome === 'live') {
      sfx('playGunshot');
      vibe(24);
    } else if (latestShot?.outcome === 'blank') {
      sfx('playDryClick');
      vibe(10);
    }
  }

  syncDefaultsForTurn(view);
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
  if (next.step === 'firing' && prev?.step !== 'firing') {
    sfx('playCylinderSpin');
    vibe([25, 35, 25]);
    return;
  }
  if (next.step === 'modify' && next.you?.isCurrentTurn && !prev?.you?.isCurrentTurn) {
    sfx('playAlert');
    vibe([25, 30, 25]);
    return;
  }
  if (next.step === 'round_end' && prev?.step === 'firing') {
    sfx('playReveal');
    vibe(20);
  }
}

// ---------------------------------------------------------------------------
// Render Helpers
// ---------------------------------------------------------------------------

function stageIndex() {
  if (view.phase === 'dealing') return 0;
  if (view.phase === 'ended') return 3;
  if (view.step === 'firing' || view.step === 'round_end') return 2;
  return 1;
}

function renderHead() {
  const t = view.timer || {};
  const paused = !!t.paused;
  const you = view.you;
  const isTurn = view.step === 'modify' && you?.isCurrentTurn && you?.alive;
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
  } else if (view.step === 'firing') {
    badgeTxt = 'FIRING';
    badgeCls = 'step-turn';
  } else if (view.step === 'round_end') {
    badgeTxt = 'RELOAD';
    badgeCls = 'step-reload';
  } else if (isTurn) {
    badgeTxt = 'YOUR TURN';
    badgeCls = 'step-turn';
  } else if (view.pass === 2) {
    badgeTxt = 'PASS 2 (#N→#1)';
    badgeCls = 'step-wait';
  } else if (view.pass === 1) {
    badgeTxt = 'PASS 1 (#1→#N)';
    badgeCls = 'step-wait';
  }

  const clockLabel = paused ? 'PAUSED' : 'TURN';
  const showClock = view.phase === 'playing' && view.step === 'modify';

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
        <div class="eyebrow">RUSSIAN ROULETTE · CYLINDER STRATEGY</div>
        <h1 class="rr-deal-h1">DRAW YOUR <em>SEAT</em></h1>
        <p class="rr-deal-p">${esc(dealBlurb())}</p>
        <button type="button" class="rr-draw-card" id="rr-draw-btn" aria-label="Tap to draw your seat number">
          <span class="rr-draw-q" aria-hidden="true">#?</span>
          <span class="rr-draw-t">TAP TO DRAW</span>
          <span class="rr-draw-s">Seat #1–#${total || 'N'} · Chamber A starts aimed at #1</span>
        </button>
        <div class="rr-deal-actions">
          <button type="button" class="rr-ghost-btn" data-open-rules="1">How to Play</button>
          <button type="button" class="rr-ghost-btn" data-open-tips="1">Private Tips</button>
        </div>
        <div class="rr-deal-progress"><span class="pulse-dot" aria-hidden="true"></span>${drawn} of ${total} seated</div>
      </main>
    </div>`;
  }

  const startCh = you.startingChamber || chamberLabel((you.number || 1) - 1);
  return `<div class="rr-deal drawn">
    ${renderHead()}
    <main class="rr-deal-body">
      <div class="eyebrow">YOUR SEAT &amp; STARTING CHAMBER</div>
      <button type="button" class="rr-seat-reveal ${seatShielded ? 'is-shielded' : ''}" id="rr-seat-shield" aria-pressed="${seatShielded ? 'true' : 'false'}">
        <span class="rr-shutter-tag">${seatShielded ? 'SHIELDED · TAP TO SHOW' : 'TAP TO HIDE'}</span>
        <b>${seatShielded ? '•••' : `#${you.number}`}</b>
        ${
          seatShielded
            ? `<p>Seat hidden from nearby eyes.</p>`
            : `<div class="rr-seat-ch-pill">STARTS FACING CHAMBER ${esc(startCh)}</div>
               <p>Turns run #1 → #${total || 'N'}, then back #${total || 'N'} → #1.</p>`
        }
      </button>
      <div class="rr-deal-actions">
        <button type="button" class="rr-ghost-btn" data-open-rules="1">How to Play</button>
        <button type="button" class="rr-ghost-btn" data-open-tips="1">Private Tips</button>
      </div>
      <div class="rr-deal-progress">${all ? 'ALL SEATED — WATCH THE TV FOR ROUND 1' : `${drawn} OF ${total} SEATED · WAITING FOR THE TABLE…`}</div>
    </main>
  </div>`;
}

function renderMeStrip(you) {
  const mePublic = (view.players || []).find((p) => p.id === you.id);
  const chLabel = mePublic?.pointedChamberLabel || '—';
  const hasSecret = !!view.cylinder?.hasSecretChanges && view.step === 'modify';
  const spent = you.spentPoints || 0;
  return `<div class="rr-me-strip">
    <div class="rr-me-cell">
      <span>SEAT</span>
      <b>#${you.number}</b>
    </div>
    <div class="rr-me-cell">
      <span>AIM${hasSecret ? '?' : ''}</span>
      <b class="rr-ch-val">${esc(chLabel)}${hasSecret ? '*' : ''}</b>
    </div>
    <div class="rr-me-cell">
      <span>OPEN</span>
      <b class="${you.openMovesLeft > 0 ? 'is-gold' : 'is-dim'}">${you.openMovesLeft}</b>
    </div>
    <div class="rr-me-cell">
      <span>SECRET</span>
      <b class="${you.secretMovesLeft > 0 ? 'is-sky' : 'is-dim'}">${you.secretMovesLeft}</b>
    </div>
    <div class="rr-me-cell rr-me-pts">
      <span>PTS BANK</span>
      <b>${you.availableGamePoints}${spent > 0 ? `<small> (−${spent})</small>` : ''}</b>
    </div>
  </div>`;
}

function renderCylinderSummary() {
  const cyl = view.cylinder;
  if (!cyl) return '';
  const passTxt = view.step === 'modify'
    ? view.pass === 2
      ? `PASS 2 (#${cyl.total}→#1)`
      : `PASS 1 (#1→#${cyl.total})`
    : view.step === 'firing'
      ? `FIRING ${cyl.firingIndex}/${cyl.firingTotal}`
      : 'RELOAD';

  return `<div class="rr-odds-bar ${cyl.bulletsLoaded >= 2 ? 'hot' : ''}">
    <div class="rr-odds-main">
      <b>${cyl.bulletsLoaded} LIVE</b>
      <span>IN ${cyl.total} CHAMBERS (A–${chamberLabel(cyl.total - 1)})</span>
    </div>
    <span class="rr-odds-pct">${esc(passTxt)}</span>
  </div>`;
}

function renderSecretNotebook(you) {
  const logs = you?.secretLog || [];
  if (!logs.length) return '';
  const items = logs
    .slice()
    .reverse()
    .map((entry) => {
      let badge = 'SECRET';
      let cls = '';
      if (entry.kind === 'peek') {
        badge = entry.visibility === 'open' ? 'OPEN PEEK' : 'SECRET PEEK';
        cls = (entry.results || []).some((r) => r.state === 'live') ? 'is-live' : 'is-blank';
      } else if (entry.kind === 'rotate') {
        badge = 'SPIN';
      } else if (entry.kind === 'move_bullet') {
        badge = entry.visibility === 'open' ? 'OPEN SHIFT' : 'SECRET SHIFT';
        cls = entry.moved ? 'is-gold' : '';
      } else if (entry.kind === 'purchase') {
        badge = '+SECRET';
        cls = 'is-sky';
      }
      return `<li class="rr-note-row ${cls}">
        <span class="rr-note-badge">${badge}</span>
        <span class="rr-note-txt">${esc(entry.text || '')}</span>
      </li>`;
    })
    .join('');

  return `<section class="rr-notebook ${notebookShielded ? 'is-shielded' : ''}">
    <button type="button" class="rr-notebook-head" id="rr-notebook-shield" aria-pressed="${notebookShielded ? 'true' : 'false'}">
      <span class="eyebrow">YOUR PRIVATE INTEL · ONLY ON YOUR PHONE</span>
      <span class="rr-shutter-tag">${notebookShielded ? 'TAP TO SHOW' : 'TAP TO HIDE'}</span>
    </button>
    ${
      notebookShielded
        ? `<div class="rr-notebook-masked">Private intel shielded from nearby eyes. Tap to view.</div>`
        : `<ul class="rr-note-list">${items}</ul>`
    }
  </section>`;
}

function renderChamberGrid(cyl, { mode }) {
  const chambers = cyl.chambers || [];
  return `<div class="rr-ch-grid">
    ${chambers
      .map((ch) => {
        const isSel =
          mode === 'peek'
            ? selectedPeekChambers.includes(ch.index)
            : selectedMoveChamber === ch.index;
        const knownTag =
          ch.publicState === 'live'
            ? '<em class="tag-live">LIVE</em>'
            : ch.publicState === 'blank'
              ? '<em class="tag-blank">BLANK</em>'
              : `<em class="tag-seat">#${ch.alignedPlayerNumber ?? '?'}</em>`;
        return `<button type="button"
          class="rr-ch-btn ${isSel ? 'is-selected' : ''} ${ch.publicState === 'live' ? 'known-live' : ch.publicState === 'blank' ? 'known-blank' : ''}"
          data-pick-chamber="${ch.index}"
          data-pick-mode="${mode}"
          aria-pressed="${isSel ? 'true' : 'false'}">
          <b>${esc(ch.label)}</b>
          ${knownTag}
        </button>`;
      })
      .join('')}
  </div>`;
}

function renderYourTurn(you) {
  const cyl = view.cylinder;
  const paused = !!view.timer?.paused;
  const peekCount = cyl?.peekCount || 1;
  const isOpen = selectedVis === 'open';
  const creditsLeft = isOpen ? you.openMovesLeft : you.secretMovesLeft;
  const canExecuteMove = !paused && !busy && creditsLeft > 0;

  let actionBody = '';
  if (selectedTab === 'peek') {
    const pickedLabels = selectedPeekChambers.map((i) => chamberLabel(i)).join(' & ');
    const ready = canExecuteMove && selectedPeekChambers.length === peekCount;
    actionBody = `<div class="rr-act-panel">
      <p class="rr-act-prompt">
        Select <b>${peekCount} chamber${peekCount === 1 ? '' : 's'}</b> to inspect
        (${isOpen ? 'TV announces which chambers you checked; ONLY you see the answer' : 'completely hidden — ONLY you know what you checked and saw'}).
      </p>
      ${renderChamberGrid(cyl, { mode: 'peek' })}
      <button type="button" class="rr-exec-btn ${isOpen ? 'is-open' : 'is-secret'}" id="rr-submit-peek" ${ready ? '' : 'disabled'}>
        ${
          selectedPeekChambers.length === peekCount
            ? `${isOpen ? 'OPEN' : 'SECRET'} PEEK: ${esc(pickedLabels)}`
            : `SELECT ${peekCount - selectedPeekChambers.length} MORE CHAMBER${peekCount - selectedPeekChambers.length === 1 ? '' : 'S'}`
        }
      </button>
    </div>`;
  } else if (selectedTab === 'rotate') {
    actionBody = `<div class="rr-act-panel">
      <p class="rr-act-prompt">
        Spin the cylinder <b>1 notch</b> (${isOpen ? 'rotates visibly on TV' : 'silently shifts true alignment'}).
      </p>
      <div class="rr-dir-row">
        <button type="button" class="rr-dir-btn ${isOpen ? 'is-open' : 'is-secret'}" data-do-rotate="ccw" ${canExecuteMove ? '' : 'disabled'}>
          <span class="rr-dir-ico">↺</span>
          <b>1 STEP LEFT</b>
          <span>Anticlockwise</span>
        </button>
        <button type="button" class="rr-dir-btn ${isOpen ? 'is-open' : 'is-secret'}" data-do-rotate="cw" ${canExecuteMove ? '' : 'disabled'}>
          <span class="rr-dir-ico">↻</span>
          <b>1 STEP RIGHT</b>
          <span>Clockwise</span>
        </button>
      </div>
    </div>`;
  } else {
    const m = cyl.total || 1;
    const fromIdx = selectedMoveChamber;
    const hasFrom = fromIdx !== null && fromIdx >= 0 && fromIdx < m;
    const leftIdx = hasFrom ? (fromIdx - 1 + m) % m : null;
    const rightIdx = hasFrom ? (fromIdx + 1) % m : null;
    actionBody = `<div class="rr-act-panel">
      <p class="rr-act-prompt">
        Pick a chamber, then try to slide <b>1 live bullet</b> left or right
        (${isOpen ? 'TV announces the chambers; ONLY you see if a bullet moved' : 'updated silently &amp; logged privately'}).
      </p>
      ${renderChamberGrid(cyl, { mode: 'move_bullet' })}
      <div class="rr-dir-row">
        <button type="button" class="rr-dir-btn ${isOpen ? 'is-open' : 'is-secret'}" data-do-move="left" ${canExecuteMove && hasFrom ? '' : 'disabled'}>
          <span class="rr-dir-ico">←</span>
          <b>SHIFT LEFT</b>
          <span>${hasFrom ? `${chamberLabel(fromIdx)} → ${chamberLabel(leftIdx)}` : 'Pick chamber first'}</span>
        </button>
        <button type="button" class="rr-dir-btn ${isOpen ? 'is-open' : 'is-secret'}" data-do-move="right" ${canExecuteMove && hasFrom ? '' : 'disabled'}>
          <span class="rr-dir-ico">→</span>
          <b>SHIFT RIGHT</b>
          <span>${hasFrom ? `${chamberLabel(fromIdx)} → ${chamberLabel(rightIdx)}` : 'Pick chamber first'}</span>
        </button>
      </div>
    </div>`;
  }

  return `<section class="rr-turn-panel">
    ${renderCylinderSummary()}

    <div class="rr-turn-banner">
      <span class="rr-turn-dot"></span>
      <b>YOUR TURN · SEAT #${you.number}</b>
      <span>${view.turnNumber}/${view.turnTotal}</span>
    </div>

    <div class="rr-vis-switch" role="radiogroup" aria-label="Move visibility">
      <button type="button" class="rr-vis-btn is-open ${isOpen ? 'is-active' : ''}" data-set-vis="open" aria-checked="${isOpen}">
        <b>OPEN MOVE</b>
        <span>${you.openMovesLeft} left · Public</span>
      </button>
      <button type="button" class="rr-vis-btn is-secret ${!isOpen ? 'is-active' : ''}" data-set-vis="secret" aria-checked="${!isOpen}">
        <b>SECRET MOVE</b>
        <span>${you.secretMovesLeft} left · Hidden</span>
      </button>
    </div>

    <div class="rr-buy-row">
      <button type="button" class="rr-buy-btn is-open" id="rr-buy-open" ${!paused && !busy && you.canBuyExtraOpen ? '' : 'disabled'}>
        <b>+1 Open Move</b>
        <span>${you.extraOpenCost} pt · Announced</span>
      </button>
      <button type="button" class="rr-buy-btn is-secret" id="rr-buy-secret" ${!paused && !busy && you.canBuyExtraSecret ? '' : 'disabled'}>
        <b>+1 Secret Move</b>
        <span>${you.extraSecretCost} pts · Silent (deducted at end)</span>
      </button>
    </div>

    <div class="rr-tab-bar" role="tablist" aria-label="Cylinder move type">
      <button type="button" class="rr-tab-btn ${selectedTab === 'peek' ? 'is-active' : ''}" data-set-tab="peek" role="tab" aria-selected="${selectedTab === 'peek'}">
        👁 Peek (${peekCount})
      </button>
      <button type="button" class="rr-tab-btn ${selectedTab === 'rotate' ? 'is-active' : ''}" data-set-tab="rotate" role="tab" aria-selected="${selectedTab === 'rotate'}">
        ↻ Rotate
      </button>
      <button type="button" class="rr-tab-btn ${selectedTab === 'move_bullet' ? 'is-active' : ''}" data-set-tab="move_bullet" role="tab" aria-selected="${selectedTab === 'move_bullet'}">
        ⇄ Move Bullet
      </button>
    </div>

    ${
      creditsLeft <= 0
        ? `<div class="rr-empty-credit">No ${isOpen ? 'Open' : 'Secret'} moves left this round. Switch tabs, buy an extra move with game points, or end your turn.</div>`
        : ''
    }

    ${actionBody}

    <button type="button" class="rr-end-turn-btn ${you.hasActedThisTurn ? 'is-primary' : ''}" id="rr-end-turn" ${paused || busy ? 'disabled' : ''}>
      ${you.hasActedThisTurn ? 'DONE — END TURN →' : 'PASS / SKIP TURN →'}
    </button>

    ${renderSecretNotebook(you)}
  </section>`;
}

function renderWaitingTurn(you) {
  const cur = view.currentPlayer;
  return `<section class="rr-wait-panel">
    ${renderCylinderSummary()}
    <div class="rr-eyes-card">
      <div class="eyebrow">EYES UP ON THE TV · TURN ${view.turnNumber}/${view.turnTotal}</div>
      <h2>${cur ? `#${cur.number} ${esc(cur.name)}` : 'Next player'}</h2>
      <p>is modifying or peeking the cylinder right now.</p>
    </div>
    ${renderSecretNotebook(you)}
    <div class="rr-deal-actions">
      <button type="button" class="rr-ghost-btn" data-open-tips="1">Private Strategy Tips</button>
      <button type="button" class="rr-ghost-btn" data-open-rules="1">Rules</button>
    </div>
  </section>`;
}

function renderFiring(you) {
  const cyl = view.cylinder || {};
  const shots = cyl.firingResults || [];
  const myShot = shots.find((s) => s.playerId === you.id) || null;
  const substep = cyl.firingSubstep || 'ready';
  const target = cyl.nextTarget;
  const isAimingAtMe = cyl.firingActive && substep === 'aiming' && target?.id === you.id;
  const otherShots = shots.filter((s) => s.playerId !== you.id);
  const latestOther = otherShots.length ? otherShots[otherShots.length - 1] : null;

  let heroCls = '';
  let eyebrow = `SEAT #${you.number} · CLOCKWISE FIRING`;
  let title = 'EYES UP ON THE TV';
  let desc = `The revolver is firing clockwise (${cyl.shotsCompleted || 0}/${cyl.firingTotal || 0}). Your seat is coming up…`;

  if (myShot) {
    if (myShot.outcome === 'live') {
      heroCls = 'is-personal-bang';
      eyebrow = `YOUR RESULT · CHAMBER ${esc(myShot.chamberLabel)}`;
      title = "BANG — YOU'RE OUT!";
      desc = `Chamber ${esc(myShot.chamberLabel)} held a live bullet. Watch the remaining seats finish on TV.`;
    } else {
      heroCls = 'is-personal-safe';
      eyebrow = `YOUR RESULT · CHAMBER ${esc(myShot.chamberLabel)}`;
      title = 'CLICK — YOU SURVIVED!';
      desc = `Chamber ${esc(myShot.chamberLabel)} was blank! You advance to the next round.`;
    }
  } else if (!cyl.firingActive || substep === 'ready') {
    eyebrow = `REVOLVER LOCKED · SEAT #${you.number}`;
    title = 'READY TO FIRE';
    desc = `Waiting for the Host to start clockwise firing (#1 → #${cyl.firingTotal || 0}).`;
  } else if (isAimingAtMe) {
    heroCls = 'is-me';
    eyebrow = `SEAT #${you.number} · HOLD YOUR BREATH`;
    title = 'GUN AIMED AT YOU!';
    desc = 'The barrel is locking onto your seat right now — watch the TV!';
  }

  // Tiny non-intrusive notification pill for others' results (or who the gun is currently aiming at)
  let tinyNotifHtml = '';
  if (latestOther) {
    const isLive = latestOther.outcome === 'live';
    tinyNotifHtml = `<div class="rr-tiny-notif ${isLive ? 'is-live' : 'is-blank'}" role="status" aria-live="polite">
      <span class="rr-tiny-dot">${isLive ? '💥' : '✓'}</span>
      <span class="rr-tiny-msg"><b>#${latestOther.playerNumber} ${esc(latestOther.playerName)}</b> ${isLive ? 'eliminated (Bang)' : 'survived (Click)'}</span>
      <span class="rr-tiny-ch">CH ${esc(latestOther.chamberLabel)}</span>
    </div>`;
  } else if (cyl.firingActive && substep === 'aiming' && target && target.id !== you.id) {
    tinyNotifHtml = `<div class="rr-tiny-notif is-aim" role="status" aria-live="polite">
      <span class="rr-tiny-dot">🎯</span>
      <span class="rr-tiny-msg">Rotating onto <b>#${target.number} ${esc(target.name)}</b>…</span>
      <span class="rr-tiny-ch">${(cyl.firingIndex || 0) + 1}/${cyl.firingTotal || 0}</span>
    </div>`;
  }

  return `<section class="rr-fire-panel">
    <div class="rr-fire-hero ${heroCls}">
      <div class="eyebrow">${eyebrow}</div>
      <h2>${title}</h2>
      <p>${desc}</p>
    </div>
    ${tinyNotifHtml}
    ${renderSecretNotebook(you)}
  </section>`;
}

function renderRoundEnd(you) {
  const sum = view.lastRoundSummary;
  return `<section class="rr-wait-panel">
    <div class="rr-eyes-card reload">
      <div class="eyebrow">ROUND ${view.round} COMPLETE · YOU SURVIVED</div>
      <h2>${sum?.survivors ?? view.players.filter((p) => p.alive).length} Survivors Left</h2>
      <p>Eyes up on the TV. Waiting for the Host to start Round ${view.nextRound || view.round + 1}${sum ? ` (${sum.nextBullets} bullet${sum.nextBullets === 1 ? '' : 's'} in ${sum.survivors} chambers)` : ''}.</p>
    </div>
    ${renderSecretNotebook(you)}
  </section>`;
}

function renderEliminated(you) {
  const aliveCount = (view.players || []).filter((p) => p.alive && !p.excluded).length;
  return `<section class="rr-dead-panel">
    <div class="rr-dead-card">
      <div class="rr-dead-badge">ELIMINATED · ROUND ${you.deathRound ?? view.round}</div>
      <h2>Seat #${you.number} Out</h2>
      <p>You survived <b>${you.survivals || 0}</b> blank shot${(you.survivals || 0) === 1 ? '' : 's'}.</p>
      <p class="rr-dead-tv">Eyes up on the TV to watch the remaining ${aliveCount} survivor${aliveCount === 1 ? '' : 's'}.</p>
    </div>
  </section>`;
}

function renderPlaying() {
  const you = view.you;
  const shotThisRound = (view.cylinder?.firingResults || []).some((s) => s.playerId === you.id);
  let body = '';
  if (view.step === 'firing' && (you.alive || shotThisRound) && !you.excluded) {
    body = renderFiring(you);
  } else if (!you.alive || you.excluded) {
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
      ${you.alive ? renderMeStrip(you) : ''}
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
  const spent = youRow?.spentPoints || 0;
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
        You finished <b>#${youRow?.rank ?? '—'}</b>${spent > 0 ? ` (−${spent} pts spent on extra moves)` : ''} —
        <span class="${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}">${delta > 0 ? '+' : ''}${delta} net game point${Math.abs(delta) === 1 ? '' : 's'}</span>.
      </div>
      <section class="rr-end-card">
        <div class="rr-end-head"><h3>Final standings &amp; settlement</h3><span>${res.round} round${res.round === 1 ? '' : 's'}</span></div>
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

async function dispatchAction(action, { sound = 'playSelect', haptic = 14 } = {}) {
  if (busy) return null;
  busy = true;
  render();
  if (sound) sfx(sound);
  if (haptic) vibe(haptic);
  let res;
  try {
    res = await ctx.send(action);
  } catch {
    res = { ok: false, error: 'Connection error — try again.' };
  }
  busy = false;
  if (!res || !res.ok) {
    ctx?.toast?.(res?.error || 'Action failed.', 'error');
    sfx('playLose');
    render();
    return res;
  }
  if (action.type === 'peek') {
    selectedPeekChambers = [];
    sfx('playReveal');
    const txt = (res.results || []).map((r) => `${r.label}: ${r.state.toUpperCase()}`).join(' · ');
    const prefix = action.visibility === 'secret' ? 'Secret Peek' : 'Open Peek (only you see this)';
    ctx?.toast?.(`${prefix} — ${txt}`, 'info', 6500);
  } else if (action.type === 'move_bullet') {
    selectedMoveChamber = null;
    const prefix = action.visibility === 'secret' ? 'Secretly' : 'Openly';
    ctx?.toast?.(
      res.moved ? `${prefix} moved bullet ${res.fromLabel} → ${res.toLabel}` : `${prefix} tried ${res.fromLabel} → ${res.toLabel} (no bullet moved)`,
      'info',
      6500,
    );
  } else if (action.type === 'buy_extra_secret') {
    selectedVis = 'secret';
    ctx?.toast?.('Silently added +1 Secret move (2 pts deducted at game end).', 'info', 5500);
  } else if (action.type === 'buy_extra_open') {
    selectedVis = 'open';
    ctx?.toast?.('Added +1 Open move (1 pt deducted at game end).', 'info', 5500);
  }
  if (root && view) {
    syncDefaultsForTurn(view);
    render();
  }
  return res;
}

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
  root.querySelector('#rr-notebook-shield')?.addEventListener('click', () => {
    notebookShielded = !notebookShielded;
    sfx('playTap');
    vibe(8);
    render();
  });

  // Visibility toggle (Open vs Secret)
  root.querySelectorAll('[data-set-vis]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedVis = btn.dataset.setVis === 'secret' ? 'secret' : 'open';
      sfx('playTap');
      render();
    });
  });

  // Move tab toggle (Peek / Rotate / Move Bullet)
  root.querySelectorAll('[data-set-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedTab = btn.dataset.setTab || 'peek';
      sfx('playTap');
      render();
    });
  });

  // Buy Extra Open / Secret
  root.querySelector('#rr-buy-open')?.addEventListener('click', () => {
    dispatchAction({ type: 'buy_extra_open' }, { sound: 'playSelect', haptic: 14 });
  });
  root.querySelector('#rr-buy-secret')?.addEventListener('click', () => {
    dispatchAction({ type: 'buy_extra_secret' }, { sound: 'playWhisperPing', haptic: 12 });
  });

  // Chamber pickers (for Peek or Move Bullet)
  root.querySelectorAll('[data-pick-chamber]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const idx = Number(btn.dataset.pickChamber);
      const mode = btn.dataset.pickMode;
      sfx('playTap');
      vibe(8);
      if (mode === 'peek') {
        const needed = view.cylinder?.peekCount || 1;
        if (selectedPeekChambers.includes(idx)) {
          selectedPeekChambers = selectedPeekChambers.filter((x) => x !== idx);
        } else if (needed === 1) {
          selectedPeekChambers = [idx];
        } else if (selectedPeekChambers.length < needed) {
          selectedPeekChambers = [...selectedPeekChambers, idx];
        } else {
          selectedPeekChambers = [selectedPeekChambers[1], idx];
        }
      } else {
        selectedMoveChamber = selectedMoveChamber === idx ? null : idx;
      }
      render();
    });
  });

  // Submit Peek
  root.querySelector('#rr-submit-peek')?.addEventListener('click', () => {
    const needed = view.cylinder?.peekCount || 1;
    if (selectedPeekChambers.length !== needed) return;
    dispatchAction(
      { type: 'peek', visibility: selectedVis, chambers: [...selectedPeekChambers] },
      { sound: selectedVis === 'secret' ? 'playWhisperPing' : 'playSelect', haptic: 16 },
    );
  });

  // Submit Rotate
  root.querySelectorAll('[data-do-rotate]').forEach((btn) => {
    btn.addEventListener('click', () => {
      const direction = btn.dataset.doRotate;
      dispatchAction(
        { type: 'rotate', visibility: selectedVis, direction },
        { sound: 'playCylinderSpin', haptic: 20 },
      );
    });
  });

  // Submit Move Bullet
  root.querySelectorAll('[data-do-move]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (selectedMoveChamber === null) return;
      const direction = btn.dataset.doMove;
      dispatchAction(
        { type: 'move_bullet', visibility: selectedVis, chamber: selectedMoveChamber, direction },
        { sound: selectedVis === 'secret' ? 'playWhisperPing' : 'playGunPass', haptic: 18 },
      );
    });
  });

  // End / Pass Turn
  root.querySelector('#rr-end-turn')?.addEventListener('click', () => {
    dispatchAction({ type: 'end_turn' }, { sound: 'playTap', haptic: 12 });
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
