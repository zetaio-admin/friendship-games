// Time Auction — phone UI ("Game Night Broadcast").
// Stage-first: bid window = one big HOLD TO BID control; hold duration is
// measured by the server (pointerdown → hold_start, release → hold_end).
// Reveal shows every bid and clock; the final screen shows ranked points.
import {
  renderRulesHTML,
  formatBid,
  formatClock,
  formatRemaining,
  dealBlurb,
  gemIcon,
  tokenFormula,
  tokenValueText,
  GEM_COLORS,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { stageSteps } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let tickTimer = null;
let pendingLock = false;
let drawing = false;
let busy = false;
let showSheet = false;
let bidPeek = false;
let lastStepKey = '';

// Hold-to-bid local state machine:
//   idle → starting (pointer/key down, waiting for hold_start ack)
//        → held (server is timing us) → releasing (hold_end sent) → idle
let holdState = 'idle';
let pointerHolding = false;
let keyHolding = false;
let holdStartedLocal = 0;
let holdSeq = 0;
let deferredRender = false;
let listenersBound = false;

const STAGES = ['Draw', 'Bid', 'Reveal', 'Result'];

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('ta-player');
  resetState();
  bindGlobalHoldListeners();
  tickTimer = setInterval(tick, 100);
}

function resetState() {
  payload = null;
  view = null;
  skew = 0;
  drawing = false;
  busy = false;
  showSheet = false;
  bidPeek = false;
  pendingLock = false;
  lastStepKey = '';
  holdState = 'idle';
  pointerHolding = false;
  keyHolding = false;
  holdStartedLocal = 0;
  holdSeq += 1;
  deferredRender = false;
  pendingLock = false;
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  pendingLock = false;
  unbindGlobalHoldListeners();
  holdSeq += 1;
  holdState = 'idle';
  pointerHolding = false;
  keyHolding = false;
  closeOverlays();
  root = null;
  ctx = null;
}

function closeOverlays() {
  document.querySelectorAll('.ta-rules-overlay').forEach((el) => el.remove());
}

function bindGlobalHoldListeners() {
  if (listenersBound) return;
  listenersBound = true;
  window.addEventListener('pointerup', onPointerRelease, true);
  window.addEventListener('pointercancel', onPointerRelease, true);
  window.addEventListener('blur', onWindowBlur);
  window.addEventListener('pagehide', onWindowBlur);
  window.addEventListener('keyup', onGlobalKeyUp, true);
  document.addEventListener('visibilitychange', onVisibility);
}

function unbindGlobalHoldListeners() {
  if (!listenersBound) return;
  listenersBound = false;
  window.removeEventListener('pointerup', onPointerRelease, true);
  window.removeEventListener('pointercancel', onPointerRelease, true);
  window.removeEventListener('blur', onWindowBlur);
  window.removeEventListener('pagehide', onWindowBlur);
  window.removeEventListener('keyup', onGlobalKeyUp, true);
  document.removeEventListener('visibilitychange', onVisibility);
}

function onPointerRelease() {
  releaseHoldPointer();
}

function onWindowBlur() {
  releaseHoldPointer();
}

function onVisibility() {
  if (document.hidden) releaseHoldPointer();
}

function onGlobalKeyUp(e) {
  if (e.key === ' ' || e.key === 'Enter' || e.key === 'Spacebar') releaseHoldPointer();
}

function releaseHoldPointer() {
  keyHolding = false;
  if (!pointerHolding) return;
  pointerHolding = false;
  if (holdState === 'held') {
    finishHold();
  } else if (holdState === 'starting') {
    // Wait for the hold_start ack; it will send hold_end because pointerHolding is false.
    applyHoldUI();
  }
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

function isLocallyHolding() {
  return holdState === 'starting' || holdState === 'held';
}

function modeOf() {
  const v = view;
  const you = v?.you;
  if (!v || !you || v.phase !== 'playing' || v.step !== 'bidding') return 'waiting';
  if (v.timer?.paused) return 'paused';
  if (holdState === 'starting') return 'starting';
  if (holdState === 'held') return 'held';
  if (holdState === 'releasing') return 'releasing';
  if (you.isHolding) return 'held';
  if (pendingLock && !you.hasBidThisLot) return 'locking';
  if (you.hasBidThisLot) return 'locked';
  if ((you.remainingMs || 0) <= 0) return 'empty';
  if (you.canHold) return 'ready';
  return 'waiting';
}

function holdCopy(mode) {
  const you = view?.you || {};
  if (mode === 'ready') {
    return { main: 'HOLD TO BID', sub: 'Press and hold — release to lock it in', active: true };
  }
  if (mode === 'starting' || mode === 'held') {
    return { main: 'ON AIR · HOLDING', sub: 'Release to lock your bid — time stays hidden', active: true };
  }
  if (mode === 'releasing') {
    return { main: 'LOCKING…', sub: 'Saving your bid', active: true };
  }
  if (mode === 'locking') {
    return { main: 'BID SEALED', sub: 'Saving your bid…', active: false };
  }
  if (mode === 'locked') {
    return { main: 'BID SEALED', sub: 'Locked for this lot — waiting for the window to close', active: false };
  }
  if (mode === 'paused') {
    return { main: 'PAUSED', sub: 'The host stopped the clock', active: false };
  }
  if (mode === 'empty') {
    return { main: 'OUT OF TIME', sub: 'No budget left — you can still watch', active: false };
  }
  return { main: 'WAITING…', sub: 'Bidding is not open', active: false };
}

function holdButtonHTML(mode) {
  const c = holdCopy(mode);
  return `<button type="button" class="ta-hold mode-${esc(mode)}" id="ta-hold-btn" aria-label="${esc(c.main)}" aria-pressed="${mode === 'starting' || mode === 'held' || mode === 'releasing' ? 'true' : 'false'}" ${c.active ? '' : 'disabled'}>
    <span class="ta-hold-ring" aria-hidden="true"></span>
    <span class="ta-hold-main" id="ta-hold-main">${esc(c.main)}</span>
    <span class="ta-hold-sub" id="ta-hold-sub">${esc(c.sub)}</span>
  </button>`;
}

function applyHoldUI() {
  if (!root) return;
  const passBtn = root.querySelector('#ta-pass-btn');
  if (passBtn) {
    passBtn.addEventListener('click', async () => {
      if (busy || holdState !== 'idle') return;
      busy = true;
      passBtn.disabled = true;
      sfx('playTap');
      vibe(10);
      const res = await ctx.sendAction({ type: 'pass' });
      busy = false;
      if (!res || !res.ok) {
        passBtn.disabled = false;
        ctx?.toast?.(res?.error || 'Could not pass right now.', 'error');
      }
    });
  }

  const btn = root.querySelector('#ta-hold-btn');
  if (!btn) return;
  const mode = modeOf();
  const c = holdCopy(mode);
  btn.className = `ta-hold mode-${mode}`;
  btn.disabled = !c.active;
  btn.setAttribute('aria-label', c.main);
  btn.setAttribute(
    'aria-pressed',
    mode === 'starting' || mode === 'held' || mode === 'releasing' ? 'true' : 'false',
  );
  const main = btn.querySelector('#ta-hold-main');
  const sub = btn.querySelector('#ta-hold-sub');
  if (main) main.textContent = c.main;
  if (sub) sub.textContent = c.sub;
}

// ---------------------------------------------------------------------------
// Hold-to-bid flow
// ---------------------------------------------------------------------------

async function beginHold() {
  if (!root || !view || view.phase !== 'playing' || view.step !== 'bidding') return;
  if (holdState !== 'idle') return;
  if (view.timer?.paused) return;
  const you = view.you;
  if (!you || !you.canHold) {
    ctx?.toast?.('You cannot bid right now.', 'error');
    return;
  }
  const seq = holdSeq;
  holdState = 'starting';
  pointerHolding = true;
  holdStartedLocal = Date.now();
  applyHoldUI();
  sfx('playBidHold');
  vibe(12);

  let res;
  try {
    res = await ctx.send({ type: 'hold_start' });
  } catch {
    res = { ok: false, error: 'Could not start holding. Try again.' };
  }
  if (!root || seq !== holdSeq) return;
  if (!res || !res.ok) {
    if (holdState === 'starting' || holdState === 'held') {
      holdState = 'idle';
      pointerHolding = false;
      keyHolding = false;
    }
    ctx?.toast?.(res?.error || 'Could not start holding. Try again.', 'error');
    sfx('playLose');
    render();
    return;
  }
  if (holdState === 'idle' || holdState === 'releasing') return;
  if (view?.you) {
    if (!view.you.isHolding) {
      view.you.isHolding = true;
      view.you.holdingSince = Number.isFinite(res.holdingSince) ? res.holdingSince : holdStartedLocal + skew;
      view.you.canHold = false;
    }
  }
  if (holdState === 'starting') holdState = 'held';
  applyHoldUI();
  if (!pointerHolding) finishHold();
}

async function finishHold() {
  if (holdState === 'releasing' || holdState === 'idle') return;
  if (holdState === 'starting') holdState = 'held';
  const seq = holdSeq;
  holdState = 'releasing';
  keyHolding = false;
  applyHoldUI();
  sfx('playSelect');
  vibe(18);

  let res;
  try {
    res = await ctx.send({ type: 'hold_end' });
  } catch {
    res = { ok: false, error: 'Could not lock your bid.' };
  }
  if (!root || seq !== holdSeq) return;
  holdState = 'idle';
  pointerHolding = false;

  if (res && res.ok) {
    // The action ack only says { ok: true }; the authoritative bid duration and
    // remaining budget arrive in the player:state broadcast. If that broadcast
    // has not landed yet, show a brief "saving" locked state until it does.
    sfx('playLock');
    vibe(22);
    if (view && view.phase === 'playing' && view.step === 'bidding' && view.you) {
      if (view.you.hasBidThisLot) {
        pendingLock = false;
      } else {
        pendingLock = true;
        view.you.isHolding = false;
        view.you.canHold = false;
        view.you.canEndHold = false;
      }
    }
  } else {
    pendingLock = false;
    const msg = res?.error || 'Could not lock your bid.';
    if (view?.you) {
      view.you.isHolding = false;
      view.you.canEndHold = false;
      if (/already/i.test(msg)) view.you.hasBidThisLot = true;
    }
    if (view && view.step === 'bidding' && !/closed|revealed|ended|already/i.test(msg)) {
      ctx?.toast?.(msg, 'error');
      sfx('playLose');
    }
  }
  render();
}

function abortLocalHold() {
  holdSeq += 1;
  holdState = 'idle';
  pointerHolding = false;
  keyHolding = false;
}

// ---------------------------------------------------------------------------
// Update / step transitions
// ---------------------------------------------------------------------------

function tick() {
  if (!root || !view) return;
  tickCountdowns(root, skew);
  if (view.phase !== 'playing' || !view.you) return;
  const you = view.you;
  // The budget clock only moves when a hold is committed (release / deadline /
  // host pause) — a live countdown during the hold would let a player measure
  // how long to hold. No elapsed timer is shown while holding either.
  const clockEl = root.querySelector('#ta-budget-clock');
  if (clockEl) {
    const txt = formatClock(you.remainingMs);
    if (clockEl.textContent !== txt) clockEl.textContent = txt;
    const fill = root.querySelector('#ta-budget-fill');
    if (fill) {
      const startMs = (view.options?.startSeconds || 600) * 1000;
      const pct = Math.max(0, Math.min(100, (you.remainingMs / startMs) * 100));
      fill.style.width = `${pct.toFixed(1)}%`;
      fill.classList.toggle('low', pct <= 15);
    }
  }
}

function update(p, skewMs) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(skewMs) ? skewMs : p.serverNow - Date.now();
  const nextView = p.view;
  if (!nextView) return;
  view = nextView;
  if (view.you?.hasBidThisLot) pendingLock = false;

  const stepKey =
    view.phase === 'dealing' ? 'dealing' : view.phase === 'ended' ? 'ended' : `${view.round}:${view.step}`;

  if (stepKey !== lastStepKey) {
    const prev = lastStepKey;
    lastStepKey = stepKey;
    holdSeq += 1;
    holdState = 'idle';
    pointerHolding = false;
    keyHolding = false;
    deferredRender = false;
    showSheet = false;
    bidPeek = false;
    pendingLock = false;
    busy = false;
    drawing = false;
    onStepChange(prev, stepKey);
    render();
    return;
  }

  if (view.phase === 'dealing' || view.phase === 'ended') {
    render();
    return;
  }

  if (view.step === 'bidding' && view.you) {
    // Host paused or the server already locked/closed our hold while the lot
    // is still live — drop local pointer state and show the authoritative view.
    if (holdState !== 'idle' && holdState !== 'releasing') {
      if (view.timer?.paused) {
        abortLocalHold();
        render();
        return;
      }
      if (holdState === 'held' && !view.you.isHolding && view.you.hasBidThisLot) {
        abortLocalHold();
        render();
        return;
      }
    }
    // A server-side hold exists, but no finger/key is down (refresh/reconnect).
    if (holdState === 'idle' && !pointerHolding && view.you.isHolding) {
      holdState = 'held';
      finishHold();
      return;
    }
    if (holdState === 'held' && view.you.isHolding && !pointerHolding) {
      // Hold stayed active server-side with no local pointer (e.g. server broadcast
      // arrived after a very fast release) — close it now.
      finishHold();
      return;
    }
    if (holdState === 'starting' && view.you.isHolding) {
      holdState = 'held';
      applyHoldUI();
      if (!pointerHolding) finishHold();
      return;
    }
    if (pointerHolding || holdState === 'starting' || holdState === 'held' || holdState === 'releasing') {
      // Keep the button DOM node alive while a finger/key is down.
      deferredRender = true;
      return;
    }
  }

  render();
}

function onStepChange(prev, next) {
  if (!prev) {
    if (next === 'dealing') sfx('playAlert');
    return;
  }
  const kind = next.split(':')[1] || next;
  if (kind === 'bidding') {
    sfx('playRound');
    vibe(12);
  } else if (kind === 'reveal') {
    const r = view.lastReveal;
    const youWon = !!(r && r.winnerId && view.you && r.winnerId === view.you.id);
    if (youWon) {
      sfx('playWin');
      vibe([30, 40, 70]);
    } else if (r && r.noWinner) {
      sfx('playAlert');
    } else {
      sfx('playReveal');
      vibe(25);
    }
  } else if (kind === 'ended') {
    const won = view.result?.winnerId === view.you?.id;
    if (won) {
      sfx('playWin');
      vibe([40, 60, 90]);
    } else {
      sfx('playAlert');
    }
  } else if (next === 'dealing') {
    sfx('playAlert');
  }
}

// ---------------------------------------------------------------------------
// Render
// ---------------------------------------------------------------------------

function render() {
  if (!root || !view) return;
  deferredRender = false;
  if (view.phase === 'dealing') {
    root.innerHTML = renderDealing();
    bindCommon();
    bindDealing();
    return;
  }
  if (view.phase === 'ended') {
    root.innerHTML = renderEnded();
    bindCommon();
    bindSheet();
    return;
  }
  root.innerHTML = renderPlaying();
  bindCommon();
  bindPlaying();
  bindSheet();
  tick();
}

function stageIndex() {
  if (view.phase === 'dealing') return 0;
  if (view.phase === 'ended') return 3;
  return view.step === 'bidding' ? 1 : 2;
}

function renderHead() {
  const t = view.timer || {};
  const pausd = !!t.paused;
  const isLast = view.round >= view.totalRounds;
  const clockLabel = pausd
    ? 'PAUSED'
    : view.step === 'bidding'
      ? 'BID CLOSES'
      : view.awaitingNextRound
        ? 'HOST TO START'
        : isLast
          ? 'RESULT IN'
          : 'NEXT LOT';
  return `<header class="ta-head">
    <h1 class="sr-only">Time Auction — lot ${view.round} of ${view.totalRounds}</h1>
    <div class="ta-head-top">
      <div class="ta-head-l">
        <span class="ta-round">LOT ${view.round}<small> / ${view.totalRounds}</small></span>
        <span class="ta-step step-${esc(view.step)}">${esc(view.stepLabel || view.step)}</span>
      </div>
      <div class="ta-head-r">
        ${soundBtnHTML()}
        <button type="button" class="ta-icon-btn" id="ta-rules-btn" aria-label="How to play" title="How to play">?</button>
        <div class="ta-clock ${pausd ? 'paused' : ''}">
          <div class="ta-clock-time" ${timerAttrs(t, view.roundMs, skew)}>${view.awaitingNextRound ? `LOT ${view.nextRound || view.round + 1}` : '--:--'}</div>
          <div class="ta-clock-label">${clockLabel}</div>
        </div>
      </div>
    </div>
    <div class="ta-steps">${stageSteps(STAGES, stageIndex())}</div>
  </header>`;
}

function renderBudgetStrip() {
  const you = view.you;
  const startMs = (view.options?.startSeconds || 600) * 1000;
  const pct = Math.max(0, Math.min(100, (you.remainingMs / startMs) * 100));
  return `<div class="ta-strip">
      <div class="ta-budget">
        <span class="lbl">YOUR TIME LEFT</span>
        <b id="ta-budget-clock">${formatClock(you.remainingMs)}</b>
      </div>
      <div class="ta-strip-right">
        <div class="ta-tokens"><span class="lbl">VALUE</span><b>${you.tokenValue ?? 0}</b><small>${you.tokens ?? 0} gem${(you.tokens ?? 0) === 1 ? '' : 's'}</small></div>
        <button type="button" class="ta-chip-btn" id="ta-history-btn">VAULT</button>
      </div>
    </div>
    <div class="ta-budget-bar" aria-hidden="true"><i id="ta-budget-fill" style="width:${pct.toFixed(1)}%" class="${pct <= 15 ? 'low' : ''}"></i></div>`;
}

function gemVars(type) {
  const c = GEM_COLORS[type] || GEM_COLORS.diamond;
  return `--tone:${c.main};--tone-hi:${c.light};--tone-ink:${c.dark};`;
}

function renderLotCard() {
  const lot = view.lot || {
    number: view.round,
    label: 'Gemstone',
    type: 'diamond',
    karat: 1,
    multiplier: 6,
    value: 6,
  };
  const type = lot.type || 'diamond';
  return `<div class="ta-lot-card ta-lot-gem" style="${gemVars(type)}">
      <div class="ta-lot-meta"><span>LOT ${view.round} OF ${view.totalLots}</span><span>GEMSTONE ON BLOCK</span></div>
      <div class="ta-lot-gem-row">
        <div class="ta-token-gem-frame" aria-hidden="true">
          ${gemIcon(type, 'ta-gem-lot')}
        </div>
        <div class="ta-lot-gem-copy">
          <div class="ta-lot-kicker">ON THE BLOCK</div>
          <h2 class="ta-lot-gem-name">${esc(lot.label)}</h2>
          <div class="ta-lot-gem-value"><b>${esc(tokenValueText(lot.value))}</b><span>${esc(tokenFormula(lot))}</span></div>
        </div>
      </div>
    </div>`;
}

function renderWindowState() {
  const paused = !!view.timer?.paused;
  const open = view.biddingOpen !== false && !paused;
  return `<div class="ta-window-state ${open ? 'is-open' : paused ? 'is-paused' : ''}" id="ta-window-state" role="status" aria-live="polite">
      <span class="ta-window-lamp" aria-hidden="true"><i></i></span>
      <div class="ta-window-copy">
        <b>${open ? 'BIDDING WINDOW OPEN' : paused ? 'BIDDING PAUSED' : 'BIDDING CLOSED'}</b>
        ${open ? '' : `<span>${paused ? 'The host paused the clock' : 'Wait for the next lot'}</span>`}
      </div>
    </div>`;
}

function tokenChipHTML(t, { auctioned = false, onBlock = false } = {}) {
  const type = t.type || 'diamond';
  const c = GEM_COLORS[type] || GEM_COLORS.diamond;
  return `<div class="ta-token-chip${auctioned ? ' is-auctioned' : ''}${onBlock ? ' is-on-block' : ''}" style="--gem:${c.main};--gem-hi:${c.light};--gem-dark:${c.dark};">
      <span class="ta-token-chip-ico" aria-hidden="true">${gemIcon(type, 'ta-gem-chip')}</span>
      <span class="ta-token-chip-txt">
        <span class="ta-token-chip-top">
          <b>${esc(t.label)}${onBlock ? ' <em>LIVE</em>' : auctioned ? ' <em>SOLD</em>' : ''}</b>
          <span class="ta-token-chip-val">${esc(tokenValueText(t.value))}</span>
        </span>
        <small>${esc(tokenFormula(t))}</small>
      </span>
    </div>`;
}

function renderTokenPreview({ splitVault = false } = {}) {
  const tokens = Array.isArray(view?.tokenPreview) ? view.tokenPreview : [];
  if (!tokens.length) return '';
  if (splitVault) {
    const revealedIds = new Set(
      (view.events || [])
        .filter((e) => e.type === 'lot_revealed' && e.token?.id)
        .map((e) => e.token.id),
    );
    const currentId = view.step === 'bidding' ? view.lot?.id : null;
    // Strictly preserve catalogue order so upcoming auction order is NEVER leaked.
    const stillInVault = tokens.filter((t) => !revealedIds.has(t.id));
    const alreadyAuctioned = tokens.filter((t) => revealedIds.has(t.id));
    const remainingPts = stillInVault.reduce((s, t) => s + (Number(t.value) || 0), 0);
    return `<section class="ta-token-preview" aria-label="Vault gemstone catalogue">
        <div class="ta-token-preview-head">
          <div><div class="eyebrow">CATALOGUE ORDER · AUCTION ORDER HIDDEN</div><h3>Still in Vault (${stillInVault.length})</h3></div>
          <span class="ta-token-count">${remainingPts} PTS LEFT</span>
        </div>
        ${
          stillInVault.length
            ? `<div class="ta-token-grid">${stillInVault.map((t) => tokenChipHTML(t, { onBlock: currentId === t.id })).join('')}</div>`
            : `<p class="ta-sheet-empty">All vault gemstones have been auctioned.</p>`
        }
        ${
          alreadyAuctioned.length
            ? `<div class="ta-vault-split-head"><span>Already Auctioned</span><b>${alreadyAuctioned.length}</b></div>
               <div class="ta-token-grid">${alreadyAuctioned.map((t) => tokenChipHTML(t, { auctioned: true })).join('')}</div>`
            : ''
        }
      </section>`;
  }
  const rows = tokens.map((t) => tokenChipHTML(t)).join('');
  return `<section class="ta-token-preview" aria-label="All gemstone tokens on auction">
      <div class="ta-token-preview-head">
        <div><div class="eyebrow">PRIVATE · ONLY YOU SEE THIS</div><h3>Vault catalogue</h3></div>
        <span class="ta-token-count">${tokens.length} GEMS</span>
      </div>
      <p class="ta-token-preview-sub">Every gemstone coming up this game — <b>the auction order is hidden</b>. Value = type × karat.</p>
      <div class="ta-token-grid">${rows}</div>
    </section>`;
}

function renderBidding() {
  const you = view.you;
  const mode = modeOf();
  const locked = mode === 'locked';
  const myBid = Number.isFinite(you.myBidThisLotMs) ? you.myBidThisLotMs : null;
  const lockedCard = locked
    ? `<button type="button" class="ta-locked-card${bidPeek ? ' is-peeking' : ''}" data-toggle-bid-peek="1" aria-pressed="${bidPeek ? 'true' : 'false'}">
        <div class="ta-locked-top">
          <span class="eyebrow">${bidPeek ? 'YOUR LOCKED BID' : 'BID SEALED'}</span>
          <span class="ta-shutter-pill">${bidPeek ? 'TAP TO HIDE' : 'TAP TO PEEK'}</span>
        </div>
        ${
          bidPeek
            ? `<div class="ta-locked-line"><b>${formatBid(myBid ?? 0)}</b><span>held</span></div>
               <p>All-pay: those seconds are already spent, win or lose.</p>`
            : `<div class="ta-locked-mask">BID SEALED · Tap to peek</div>
               <p>Hidden to prevent shoulder-surfing while the bidding window is open.</p>`
        }
      </button>`
    : '';
  const helper =
    mode === 'ready'
      ? `<div class="ta-pass-row">
          <button type="button" class="ta-pass-btn" id="ta-pass-btn">Pass this lot (0s)</button>
        </div>
        <p class="ta-hold-hint">One all-pay hold per lot — resolves as soon as everyone bids or passes.</p>`
      : mode === 'empty'
        ? `<p class="ta-pass-hint">You can still win nothing more, but you keep every token you already won.</p>`
        : mode === 'paused'
          ? `<p class="ta-pass-hint">The host paused the clock. Active holds were locked in at the pause moment.</p>`
          : `<p class="ta-pass-hint">Waiting for remaining bidders — resolves immediately once all bids are in.</p>`;

  return `<section class="ta-bid-panel" aria-label="Bid on ${esc(view.lot?.label || 'gemstone')}">
      ${renderLotCard()}
      ${renderWindowState()}
      <div class="ta-hold-wrap">
        ${holdButtonHTML(mode)}
      </div>
      ${helper}
      ${lockedCard}
    </section>`;
}

function renderReveal() {
  const r = view.lastReveal;
  const you = view.you;
  if (!r) {
    return `<section class="ta-reveal-panel"><div class="ta-reveal-empty">Revealing the lot…</div></section>`;
  }
  const token = r.token || view.lot || { type: 'diamond', karat: 1, multiplier: 6, value: 6, label: 'Gemstone' };
  const type = token.type || 'diamond';
  const valTxt = tokenValueText(r.winningValue ?? token.value ?? 0);
  const won = !!r.winnerId;
  const youWon = won && r.winnerId === you.id;
  const youRow = (r.bids || []).find((b) => b.playerId === you.id);
  const tieNote =
    r.tieBreak === 'remaining'
      ? 'Tied on hold length — the player with more time left wins.'
      : r.tieBreak === 'draw'
        ? 'Level on hold length and time left — the lower secret draw wins.'
        : '';
  const rows = (r.bids || [])
    .map(
      (b) => `<div class="ta-bid-row ${b.playerId === you.id ? 'you' : ''} ${b.isWinner ? 'win' : ''}">
        <span class="rk" aria-hidden="true">${b.isWinner ? '★' : '·'}</span>
        <span class="nm">${esc(b.name)}${b.playerId === you.id ? ' <em>you</em>' : ''}</span>
        <span class="dur">${b.hasBid ? formatBid(b.durationMs) : '—'}</span>
        <span class="rem">${formatRemaining(b.remainingMs)}</span>
      </div>`,
    )
    .join('');
  let outcome;
  if (youWon) {
    outcome = `<div class="ta-outcome win"><b>You won ${esc(r.label)} — +${esc(valTxt)}!</b><span>Your ${formatBid(r.winningDurationMs)} hold topped the lot. ${esc(tokenFormula(token))} added to your gem value.</span></div>`;
  } else if (youRow && youRow.hasBid) {
    outcome = `<div class="ta-outcome lost"><b>Outbid.</b><span>Your ${formatBid(youRow.durationMs)} hold is spent — ${esc(r.winnerName || 'the table')} took ${esc(r.label)} (${esc(valTxt)}).</span></div>`;
  } else {
    outcome = `<div class="ta-outcome pass"><b>You passed this lot.</b><span>${formatClock(you.remainingMs)} still on your clock.</span></div>`;
  }
  const headline = won
    ? `<h2 class="ta-reveal-title"><span class="ta-reveal-crown" aria-hidden="true">★</span>${esc(r.winnerName)} wins ${esc(r.label)} <em class="ta-reveal-val">+${esc(valTxt)}</em></h2>
       <p class="ta-reveal-sub">${esc(tokenFormula(token))} · winning hold <b>${formatBid(r.winningDurationMs)}</b></p>`
    : `<h2 class="ta-reveal-title">Passed in</h2>
       <p class="ta-reveal-sub">No positive bids — ${esc(r.label)} (${esc(tokenValueText(token.value))}) stays on the table.</p>`;
  const nextLabel =
    view.round >= view.totalRounds ? 'Final result coming up…' : `Next lot (${view.round + 1} of ${view.totalRounds}) starts automatically…`;
  return `<section class="ta-reveal-panel ${youWon ? 'you-won' : ''}">
      <div class="ta-reveal-hero ta-reveal-gem" style="${gemVars(type)}">
        <div class="ta-token-gem-frame small" aria-hidden="true">${gemIcon(type, 'ta-gem-lot')}</div>
        <div class="ta-reveal-copy">
          <div class="eyebrow">LOT ${r.round} OF ${r.totalLots} · ${esc(r.label)} · ${esc(tokenValueText(token.value))} · ${won ? 'TOKEN AWARDED' : 'PASSED IN'}</div>
          ${headline}
          ${tieNote ? `<p class="ta-reveal-tie">${esc(tieNote)}</p>` : ''}
        </div>
      </div>
      ${outcome}
      <div class="ta-bid-table">
        <div class="ta-bid-head"><span></span><span>Player</span><span>Bid</span><span>Time left</span></div>
        ${rows}
      </div>
      <div class="ta-next-line"><span class="pulse-dot" aria-hidden="true"></span>${nextLabel}</div>
    </section>`;
}

function renderSheet() {
  if (!showSheet) return '';
  const you = view.you;
  const bids = [...(you.bids || [])].reverse();
  const bidRows = bids.length
    ? bids
        .map(
          (b) => `<div class="ta-sheet-bid ${b.won ? 'won' : ''}">
            <span class="lot">Lot ${b.lot}${b.won ? ' · ★ won' : ''}</span>
            <b>${formatBid(b.durationMs)}</b>
            <span class="left">${formatClock(b.remainingAfterMs)} left</span>
          </div>`,
        )
        .join('')
    : `<p class="ta-sheet-empty">No bids yet. During a lot, press and hold HOLD TO BID; release to lock.</p>`;
  const standingRows = (view.standings || [])
    .map(
      (s) => `<div class="ta-sheet-row ${s.isYou ? 'you' : ''}">
        <span class="rk">${s.rank}</span>
        <span class="nm">${esc(s.name)}${s.isYou ? ' <em>you</em>' : ''}</span>
        <span class="tk">${s.tokenValue ?? 0} <small>PTS</small></span>
        ${Number.isFinite(s.remainingMs) ? `<span class="tm">${formatClock(s.remainingMs)}</span>` : ''}
      </div>`,
    )
    .join('');
  return `<div class="ta-sheet-backdrop" data-close-sheet="1">
    <div class="ta-sheet" role="dialog" aria-modal="true" aria-label="Vault catalogue, my bids and leaders">
      <div class="ta-sheet-head">
        <div><div class="eyebrow">${esc(you.name)}</div><h3>Vault &amp; my bids</h3></div>
        <button type="button" class="ta-icon-btn" data-close-sheet="1" aria-label="Close">✕</button>
      </div>
      <div class="ta-sheet-scroll">
        <div class="ta-sheet-section ta-sheet-tokens">
          ${renderTokenPreview({ splitVault: true })}
        </div>
        <div class="ta-sheet-section">
          <h4>Your bids · ${bids.length}</h4>
          ${bidRows}
        </div>
        <div class="ta-sheet-section">
          <h4>Gem value leaders</h4>
          <div class="ta-sheet-stand">${standingRows}</div>
        </div>
        <p class="ta-sheet-note">Bids are all-pay. Ties go to remaining time, then your secret draw number${you.draw ? ` (#${you.draw})` : ''}. Highest total gem value wins.</p>
      </div>
    </div>
  </div>`;
}

function renderPlaying() {
  const body = view.step === 'bidding' ? renderBidding() : renderReveal();
  return `<div class="ta-shell ta-step-${esc(view.step)}">
    ${renderHead()}
    ${view.timer?.paused ? '<div class="ta-banner paused"><b>PAUSED</b><span>The host stopped the clock.</span></div>' : ''}
    <main class="ta-main">
      ${renderBudgetStrip()}
      ${body}
    </main>
    ${renderSheet()}
  </div>`;
}

// ---------------------------------------------------------------------------
// Dealing — private tie-break draw
// ---------------------------------------------------------------------------

function renderDealing() {
  const you = view.you;
  const roomPlayers = payload?.room?.players || [];
  const drawn = view.drawnCount ?? 0;
  const total = view.totalPlayers ?? roomPlayers.length ?? 0;
  const all = total > 0 && drawn >= total;
  const waitingOn = roomPlayers.filter((p) => !p.drawn && !p.isYou).map((p) => p.name);
  const bar = `<header class="ta-head deal-head">
      <h1 class="sr-only">Time Auction — the draw</h1>
      <div class="ta-head-top">
        <div class="ta-head-l">
          <span class="ta-round">LOT 0<small> / ${view.totalLots}</small></span>
          <span class="ta-step step-deal">The draw</span>
        </div>
        <div class="ta-head-r">
          ${soundBtnHTML()}
          <button type="button" class="ta-icon-btn" id="ta-rules-btn" aria-label="How to play" title="How to play">?</button>
        </div>
      </div>
      <div class="ta-steps">${stageSteps(STAGES, 0)}</div>
    </header>`;

  if (!view.drawn || !you) {
    return `<div class="ta-deal">
      ${bar}
      <main class="ta-deal-body">
        <div class="eyebrow">TIME AUCTION</div>
        <h1 class="ta-deal-h1">THE <em>DRAW</em></h1>
        <p class="ta-deal-p">${esc(dealBlurb())}</p>
        <button type="button" class="ta-draw-card" id="ta-draw-btn" aria-label="Tap to draw your tie-break number">
          <span class="ta-draw-q" aria-hidden="true">?</span>
          <span class="ta-draw-t">TAP TO DRAW</span>
          <span class="ta-draw-s">Only you will see it</span>
        </button>
        <div class="ta-deal-progress"><span class="pulse-dot" aria-hidden="true"></span>${drawn} of ${total} players have drawn</div>
        ${renderTokenPreview()}
      </main>
    </div>`;
  }
  return `<div class="ta-deal drawn">
    ${bar}
    <main class="ta-deal-body">
      <div class="eyebrow">YOUR PRIVATE TIE-BREAK NUMBER</div>
      <div class="ta-draw-reveal">
        <b>${you.draw}</b>
        <p>Lower draw wins if players finish level on gem value <em>and</em> remaining time. Keep it on this phone.</p>
      </div>
      <div class="ta-deal-progress">${all ? 'ALL DRAWN — WAITING FOR THE HOST TO BEGIN ROUND 1' : `${drawn} OF ${total} DRAWN · WAITING ON ${esc(waitingOn.join(', ')) || '…'}`}</div>
      ${renderTokenPreview()}
    </main>
  </div>`;
}

// ---------------------------------------------------------------------------
// Final result
// ---------------------------------------------------------------------------

function renderEnded() {
  const res = view.result;
  const youId = view.you?.id;
  const bar = `<header class="ta-head ended-head">
      <h1 class="sr-only">Time Auction — final standings</h1>
      <div class="ta-head-top">
        <div class="ta-head-l">
          <span class="ta-round">FINAL</span>
          <span class="ta-step step-ended">Result</span>
        </div>
        <div class="ta-head-r">
          ${soundBtnHTML()}
          <button type="button" class="ta-icon-btn" id="ta-rules-btn" aria-label="How to play" title="How to play">?</button>
        </div>
      </div>
      <div class="ta-steps">${stageSteps(STAGES, 3)}</div>
    </header>`;
  if (!res) {
    return `<div class="ta-ended">${bar}<p class="muted" style="padding:18px">Game over.</p></div>`;
  }
  const youRow = res.players.find((p) => p.id === youId);
  const delta = res.points[youId] || 0;
  const rows = res.players
    .map(
      (p) => `<div class="ta-end-row ${p.id === youId ? 'you' : ''} ${p.rank === 1 ? 'champ' : ''}">
        <span class="rk">${p.rank}</span>
        <div class="who">
          <b>${esc(p.name)}${p.id === youId ? ' <em>you</em>' : ''}</b>
          <small>${p.tokenValue ?? 0} gem value · ${p.tokens} gem${p.tokens === 1 ? '' : 's'} · ${formatClock(p.remainingMs)} left</small>
        </div>
        <span class="tk">${p.tokenValue ?? 0}<small>PTS</small></span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}</span>
      </div>`,
    )
    .join('');
  return `<div class="ta-ended">
    ${bar}
    <main class="ta-end-body">
      <div class="ta-end-banner">
        <div class="eyebrow">TIME AUCTION · GAME OVER</div>
        <h1>${esc(res.winnerName)} wins</h1>
        <p>${esc(res.subline || '')}</p>
      </div>
      <div class="ta-end-you">You finished <b>#${youRow?.rank ?? '—'}</b> with <b>${youRow?.tokenValue ?? 0} gem value</b> from ${youRow?.tokens ?? 0} gem${(youRow?.tokens ?? 0) === 1 ? '' : 's'} — <span class="${delta > 0 ? 'pos' : delta < 0 ? 'neg' : ''}">${delta > 0 ? '+' : ''}${delta} game point${Math.abs(delta) === 1 ? '' : 's'}</span>.</div>
      <section class="ta-end-card">
        <div class="ta-end-head"><h3>Final standings</h3><span>${res.totalLots} lots · value → time → draw</span></div>
        <div class="ta-end-list">${rows}</div>
      </section>
      <p class="ta-footnote">Waiting for the host to return everyone to the session lobby…</p>
    </main>
  </div>`;
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

function bindCommon() {
  const rbtn = root.querySelector('#ta-rules-btn');
  if (rbtn) {
    rbtn.addEventListener('click', () => {
      sfx('playTap');
      showRules();
    });
  }
}

function bindDealing() {
  const btn = root.querySelector('#ta-draw-btn');
  if (!btn) return;
  btn.addEventListener('click', async () => {
    if (drawing || busy) return;
    busy = true;
    drawing = true;
    btn.disabled = true;
    btn.classList.add('drawing');
    sfx('playTap');
    vibe(18);
    const res = await ctx.draw();
    busy = false;
    drawing = false;
    if (!res || !res.ok) {
      ctx?.toast?.(res?.error || 'Could not draw your number. Try again.', 'error');
      render();
    } else {
      sfx('playDraw');
    }
  });
}

function bindSheet() {
  if (!showSheet) return;
  root.querySelectorAll('[data-close-sheet]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (el.classList.contains('ta-sheet-backdrop') && e.target !== el) return;
      showSheet = false;
      sfx('playTap');
      render();
    });
  });
}

function bindPlaying() {
  const peekBtn = root.querySelector('[data-toggle-bid-peek]');
  if (peekBtn) {
    peekBtn.addEventListener('click', () => {
      bidPeek = !bidPeek;
      sfx('playTap');
      vibe(8);
      render();
    });
  }

  const hbtn = root.querySelector('#ta-history-btn');
  if (hbtn) {
    hbtn.addEventListener('click', () => {
      showSheet = true;
      sfx('playTap');
      render();
    });
  }

  const passBtn = root.querySelector('#ta-pass-btn');
  if (passBtn) {
    passBtn.addEventListener('click', async () => {
      if (busy || holdState !== 'idle') return;
      busy = true;
      passBtn.disabled = true;
      sfx('playTap');
      vibe(10);
      const res = await ctx.sendAction({ type: 'pass' });
      busy = false;
      if (!res || !res.ok) {
        passBtn.disabled = false;
        ctx?.toast?.(res?.error || 'Could not pass right now.', 'error');
      }
    });
  }

  const btn = root.querySelector('#ta-hold-btn');
  if (btn) {
    btn.addEventListener('pointerdown', (e) => {
      if (e.button != null && e.button !== 0) return;
      e.preventDefault();
      beginHold();
    });
    btn.addEventListener('contextmenu', (e) => e.preventDefault());
    btn.addEventListener('click', (e) => e.preventDefault());
    btn.addEventListener('keydown', (e) => {
      if (e.key !== ' ' && e.key !== 'Enter' && e.key !== 'Spacebar') return;
      e.preventDefault();
      if (e.repeat) return;
      if (keyHolding) return;
      keyHolding = true;
      beginHold();
    });
  }
}

// ---------------------------------------------------------------------------
// Rules overlay
// ---------------------------------------------------------------------------

function showRules() {
  closeOverlays();
  const overlay = document.createElement('div');
  overlay.className = 'ta-rules-overlay';
  const playersCount = view?.totalPlayers ?? payload?.room?.playerCount;
  overlay.innerHTML = `
    <div class="ta-rules-panel" role="dialog" aria-modal="true" aria-label="Time Auction rules">
      <header class="ta-rules-head">
        <div><div class="eyebrow">TIME AUCTION</div><h2>Rules &amp; how to play</h2></div>
        <button type="button" class="icon-btn" data-close-ta-rules="1" aria-label="Close rules">✕</button>
      </header>
      <div class="ta-rules-scroll">${renderRulesHTML({ playersCount })}</div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-ta-rules]')) overlay.remove();
  });
}

// Full rules HTML for the phone pre-game briefing screen.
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
