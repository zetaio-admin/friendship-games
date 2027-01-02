// Gem Black Market — phone UI ("Midnight Studio").
// One dominant task per stage: draw → secret opening bid → mandatory swaps
// (private card, swap-target chooser, peeks) → round reveal → Manitto verdict.
// Private data (your card, your bid, your peek results) stays on this phone.
// A locked bid is shown face down behind a padlock so a neighbour peeking at
// the screen learns nothing — not even the number.
import {
  cardMeta,
  cardLabel,
  cardShort,
  prettyDelta,
  eventTicker,
  renderRulesHTML,
  STEP_LABELS,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { stageSteps, confetti } from '/js/shared/reveal.js';
import { tipBtn, initTooltips } from '/js/shared/tooltip.js';
import { avatarHTML, avatarFromRoom } from '/js/shared/avatars.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let busy = false;
let pendingToken = '';
let busyTimer = null;
let bidDraft = 0;
let localBidLocked = false;
let swapSel = null; // { kind:'player', playerId, name } | { kind:'slot', index } | { kind:'trash' }
let swapTab = 'players';
let cardVeiled = false; // client-local privacy veil on YOUR CARD
let peeksVeiled = false; // client-local privacy veil on YOUR PEEKS

let lastStepKey = '';
let lastDrawnCount = 0;
let lastTurnCueKey = '';
let tickTimer = null;
let flash = null;
let flashTimer = null;

// Public-event ticker + own-event cues (persist across steps, seeded once).
let lastEventId = 0;
let eventsInit = false;
let statusLine = null;

// Private notices (peek results).
let lastNoticeId = 0;
let noticesInit = false;

// Rules overlay.
let rulesOverlayEl = null;
let rulesPrevFocus = null;
let rulesKeyHandler = null;

const STAGES = ['Draw', 'Bid', 'Swap', 'Reveal', 'Verdict'];
const BID_MAX = 10;

// ---------------------------------------------------------------------------
// Icons (inline SVG, currentColor)
// ---------------------------------------------------------------------------

const ICON_ATTRS =
  'viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.9" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"';

const GEM_ICONS = {
  diamond: `<svg ${ICON_ATTRS}><path d="M7 4.2h10l4 4.8-9 11L3 9z"/><path d="M3 9h18M9.6 4.2 8.2 9l3.8 11 3.8-11-1.4-4.8M8.2 9l3.8-4.8L15.8 9" opacity=".6"/></svg>`,
  gold: `<svg ${ICON_ATTRS}><path d="M12 2.9 19.6 7.3v8.4L12 20.1 4.4 15.7V7.3z"/><path d="M12 7.7l3.8 2.2v4.2L12 16.3l-3.8-2.2V9.9z" opacity=".6"/></svg>`,
  silver: `<svg ${ICON_ATTRS}><path d="M8.3 3.1h7.4l5.2 5.2v7.4l-5.2 5.2H8.3l-5.2-5.2V8.3z"/><path d="M12 6.4l4.4 5.6-4.4 5.6L7.6 12z" opacity=".6"/><path d="M7.6 12h8.8" opacity=".6"/></svg>`,
  copper: `<svg ${ICON_ATTRS}><rect x="4" y="4" width="16" height="16" rx="4.4"/><path d="M8.6 8.6h6.8v6.8H8.6z" opacity=".6"/></svg>`,
  bomb: `<svg ${ICON_ATTRS}><circle cx="10.6" cy="14.2" r="6.2"/><path d="M14.6 10.4l2.2-2.2M18.9 3.4v3.2M17.3 5h3.2"/><circle cx="8.4" cy="12.2" r="1.15" fill="currentColor" stroke="none" opacity=".75"/></svg>`,
  gem: `<svg ${ICON_ATTRS}><path d="M7 4.2h10l4 4.8-9 11L3 9z"/></svg>`,
};

const LOCK_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="10.6" width="14" height="9.4" rx="2.4" fill="currentColor"/><path d="M8.2 10.6V8a3.8 3.8 0 0 1 7.6 0v2.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>';

const CHECK_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="3.2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M5 12.6l4.4 4.4L19 7.2"/></svg>';

const EYE_ICON =
  '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" focusable="false"><path d="M2.5 12s3.4-6.3 9.5-6.3S21.5 12 21.5 12s-3.4 6.3-9.5 6.3S2.5 12 2.5 12z"/><circle cx="12" cy="12" r="2.7"/></svg>';

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('gbm-player');
  initTooltips();
  resetState();
  tickTimer = setInterval(tick, 200);
}

function resetState() {
  payload = null;
  view = null;
  busy = false;
  pendingToken = '';
  if (busyTimer) clearTimeout(busyTimer);
  busyTimer = null;
  bidDraft = 0;
  localBidLocked = false;
  swapSel = null;
  swapTab = 'players';
  cardVeiled = false;
  peeksVeiled = false;
  lastStepKey = '';
  lastDrawnCount = 0;
  lastTurnCueKey = '';
  lastEventId = 0;
  eventsInit = false;
  statusLine = null;
  lastNoticeId = 0;
  noticesInit = false;
  flash = null;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = null;
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (busyTimer) clearTimeout(busyTimer);
  busyTimer = null;
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = null;
  closeOverlays();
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

function soundBtnHTML() {
  const muted = !!ctx?.sound?.muted;
  return `<button type="button" class="snd-btn gbm-snd" data-sound-toggle aria-pressed="${muted ? 'true' : 'false'}" aria-label="${muted ? 'Unmute sound' : 'Mute sound'}" title="${muted ? 'Unmute sound' : 'Mute sound'}">${muted ? '🔇' : '🔊'}</button>`;
}

function setFlash(text, tone = 'spot') {
  flash = { text, tone };
  if (flashTimer) clearTimeout(flashTimer);
  flashTimer = setTimeout(() => {
    flashTimer = null;
    flash = null;
    if (root && view) render();
  }, 2200);
}

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function isBomb(card) {
  return !!card && !card.hidden && (card.kind === 'bomb' || card.type === 'bomb');
}

/** Signed score for totals: "12", "0", "−4". */
function fmtSigned(n) {
  const v = Number(n) || 0;
  return v < 0 ? `−${Math.abs(v)}` : String(v);
}

/** Card face value: gems show their value, bombs show "−6" / "−4". */
function cardValueText(card) {
  const v = Math.abs(Number(card?.value) || 0);
  return isBomb(card) ? `−${v}` : String(v);
}

function cardIcon(card) {
  if (isBomb(card)) return GEM_ICONS.bomb;
  return GEM_ICONS[card?.type] || GEM_ICONS.gem;
}

function clampBid(n) {
  const v = Math.round(Number(n) || 0);
  return Math.min(BID_MAX, Math.max(0, v));
}

/** Accepts an array of cards, a single card, or nothing → array. */
function asCards(x) {
  if (Array.isArray(x)) return x.filter(Boolean);
  if (x && typeof x === 'object') return [x];
  return [];
}

function initials(name) {
  const parts = String(name || '').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function ordinal(n) {
  const v = Math.abs(Math.trunc(Number(n) || 0));
  const s = ['th', 'st', 'nd', 'rd'];
  const mod = v % 100;
  return `${n}${s[(mod - 20) % 10] || s[mod] || s[0]}`;
}

function currentToken() {
  return `${view?.round ?? 0}:${view?.step ?? ''}:${view?.pass ?? ''}:${view?.turnIndex ?? 0}`;
}

function slotList() {
  const bs = view?.buyersSlot;
  if (Array.isArray(bs) && bs.length) return bs;
  return [null, null, null];
}

function roundScoreList(rs) {
  if (rs && typeof rs === 'object' && !Array.isArray(rs)) {
    return Object.entries(rs)
      .map(([k, v]) => {
        if (typeof v === 'number') return { round: Number(k) || k, score: v };
        if (v && typeof v === 'object') {
          const score = v.roundScore ?? v.score ?? v.points ?? v.delta;
          return score == null ? null : { round: v.round ?? (Number(k) || k), score: Number(score) || 0 };
        }
        return null;
      })
      .filter(Boolean);
  }
  if (!Array.isArray(rs)) return [];
  return rs
    .map((r, i) => {
      if (typeof r === 'number') return { round: i + 1, score: r };
      if (r && typeof r === 'object') {
        const score = r.roundScore ?? r.score ?? r.points ?? r.delta;
        if (score == null) return null;
        return { round: r.round ?? i + 1, score: Number(score) || 0 };
      }
      return null;
    })
    .filter(Boolean);
}

// ---------------------------------------------------------------------------
// Card markup
// ---------------------------------------------------------------------------

function cardBackHTML(size = 'sm', extraCls = '') {
  return `<span class="gbm-cardback gbm-cardback-${esc(size)} ${extraCls}" aria-hidden="true"><span class="gbm-cardback-q">?</span></span>`;
}

function cardHTML(card, size = 'sm', extraCls = '') {
  if (!card || card.hidden) return cardBackHTML(size, extraCls);
  const m = cardMeta(card);
  const bomb = isBomb(card);
  return `<span class="gbm-card gbm-card-${esc(size)} tone-${esc(m.tone)} ${bomb ? 'is-bomb' : 'is-gem'} ${extraCls}" style="--cc:${esc(m.color || '#E6A83A')}" role="img" aria-label="${esc(cardLabel(card))}">
    <span class="gbm-card-band" aria-hidden="true"></span>
    <span class="gbm-card-ico" aria-hidden="true">${cardIcon(card)}</span>
    <b class="gbm-card-val" aria-hidden="true">${esc(cardValueText(card))}</b>
    <span class="gbm-card-type" aria-hidden="true">${esc(m.label)}</span>
  </span>`;
}

// ---------------------------------------------------------------------------
// State updates
// ---------------------------------------------------------------------------

function update(p, skewMs) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(skewMs) ? skewMs : (p.serverNow || Date.now()) - Date.now();
  view = p.view;
  if (!view) return;

  // --- Dealing -------------------------------------------------------------
  if (view.phase === 'dealing') {
    if (lastStepKey !== 'dealing') {
      const prev = lastStepKey;
      lastStepKey = 'dealing';
      resetStepState();
      if (prev) {
        sfx('playAlert');
        vibe(20);
      }
    }
    if (view.drawn && view.drawnCount >= view.totalPlayers && lastDrawnCount < view.totalPlayers) {
      sfx('playAllDrawn');
    }
    lastDrawnCount = Number(view.drawnCount) || 0;
    render();
    return;
  }

  // --- Ended ---------------------------------------------------------------
  if (view.phase === 'ended') {
    if (lastStepKey !== 'ended') {
      const prev = lastStepKey;
      lastStepKey = 'ended';
      resetStepState();
      if (prev) {
        sfx('playWin');
        vibe([40, 60, 40, 60, 80]);
      }
    }
    render();
    return;
  }

  // --- Playing (bid / swap / reveal) --------------------------------------
  const step = view.step || 'bid';
  const passPart = step === 'swap' ? `:${view.pass === 'ccw' ? 'ccw' : 'cw'}` : '';
  const stepKey = `${view.round ?? 1}:${step}${passPart}`;
  const stepChanged = stepKey !== lastStepKey;
  if (stepChanged) {
    const prev = lastStepKey;
    lastStepKey = stepKey;
    resetStepState();
    onStepChange(prev, stepKey);
  }

  const you = view.you || {};

  // Server acknowledged my bid → drop the local lock flag.
  if (you.bid != null && localBidLocked) localBidLocked = false;

  // Release the "swapping…" hold once the turn (or step) actually moves on.
  if (busy && pendingToken && pendingToken !== currentToken()) {
    busy = false;
    pendingToken = '';
    if (busyTimer) {
      clearTimeout(busyTimer);
      busyTimer = null;
    }
  }

  // Keep the swap selection honest between updates.
  if (step === 'swap') {
    if (!you.canSwap) swapSel = null;
    else if (swapSel && !selectionStillValid(swapSel)) swapSel = null;
  } else {
    swapSel = null;
  }

  // "Your turn" cue (fires when the turn arrives mid-pass too).
  const myTurnKey = step === 'swap' && you.canSwap ? currentToken() : '';
  if (myTurnKey && myTurnKey !== lastTurnCueKey) {
    lastTurnCueKey = myTurnKey;
    sfx('playAlert');
    vibe([30, 40, 30]);
    setFlash('YOUR TURN · MUST SWAP', 'spot');
  } else if (!myTurnKey) {
    lastTurnCueKey = '';
  }

  trackEvents(view);
  trackNotices(view);

  // While this player is actively choosing their opening bid, another player
  // or bot locking in only changes the roster below: patch just the roster so
  // we never wipe the bid picker buttons underneath their finger.
  if (!stepChanged && step === 'bid' && you.bid == null && !localBidLocked && !view.timer?.paused) {
    const rosterEl = root.querySelector('.gbm-bid-roster');
    const bidPanel = root.querySelector('.gbm-bid:not(.gbm-bid-locked)');
    if (rosterEl && bidPanel && !root.querySelector('.gbm-banner.paused')) {
      const wasOpen = rosterEl.hasAttribute('open');
      const tmp = document.createElement('div');
      tmp.innerHTML = renderBidRoster();
      if (tmp.firstElementChild) {
        if (wasOpen) tmp.firstElementChild.setAttribute('open', '');
        rosterEl.replaceWith(tmp.firstElementChild);
      }
      tickCountdowns(root, skew);
      return;
    }
  }

  render();
}

function resetStepState() {
  busy = false;
  pendingToken = '';
  if (busyTimer) {
    clearTimeout(busyTimer);
    busyTimer = null;
  }
  swapSel = null;
  swapTab = 'players';
  bidDraft = 0;
  localBidLocked = false;
  flash = null;
  if (flashTimer) {
    clearTimeout(flashTimer);
    flashTimer = null;
  }
  lastTurnCueKey = '';
  statusLine = null;
}

// Sound + haptic + short stage flash whenever a new step (or pass) begins.
function onStepChange(prev, next) {
  const step = view.step;
  if (!prev) return; // first frame after mount — no fanfare
  if (step === 'bid') {
    sfx('playRound');
    vibe([30, 40, 30]);
    setFlash(`ROUND ${view.round ?? 1} · OPENING BID`, 'spot');
  } else if (step === 'swap') {
    const round = view.round ?? 1;
    const sameRoundReverse = prev.startsWith(`${round}:swap:`);
    const mine = !!view.you?.canSwap;
    if (sameRoundReverse) {
      // pass flipped from clockwise to reverse
      sfx('playAlert');
      vibe([30, 40, 30]);
      setFlash('REVERSE PASS · LAST PLAYER FIRST', 'sky');
      if (mine) lastTurnCueKey = currentToken(); // the pass flash + sound already announced it
    } else if (mine) {
      // the my-turn cue below plays the sound + "YOUR TURN · MUST SWAP" flash
    } else {
      sfx('playRound');
      vibe([30, 40, 30]);
      setFlash(`ROUND ${round} · SWAP`, 'spot');
    }
  } else if (step === 'reveal') {
    sfx('playReveal');
    vibe([30, 50, 30]);
  }
}

// ---------------------------------------------------------------------------
// Public events + private notices
// ---------------------------------------------------------------------------

function trackEvents(v) {
  const events = Array.isArray(v.events) ? v.events : [];
  if (!eventsInit) {
    eventsInit = true;
    lastEventId = events.reduce((m, e) => Math.max(m, Number(e.id) || 0), 0);
    const last = events[events.length - 1];
    const tk = last ? eventTicker(last) : null;
    if (tk) statusLine = { ...tk, id: last.id };
    return;
  }
  for (const ev of events) {
    const id = Number(ev?.id) || 0;
    if (id <= lastEventId) continue;
    lastEventId = id;
    const tk = eventTicker(ev);
    if (tk) statusLine = { ...tk, id };
    const you = v.you || {};
    if (ev.type === 'bomb_bonus' && (ev.playerId === you.id || (ev.playerId == null && ev.playerName === you.name))) {
      const amt = Math.abs(Number(ev.amount) || 3);
      setFlash(`BOMB PASSED · +${amt} POINTS!`, 'flame');
      ctx?.toast?.(`Bomb passed — +${amt} points!`, 'ok');
      sfx('playCheckpoint');
      vibe([25, 35, 25, 35, 50]);
    }
  }
}

function peekNoticeText(n, v) {
  let where = n?.where;
  let index = n?.index;
  let card = n?.card;
  if (!where || !card) {
    const peeks = (v.you?.peeks || []).filter(Boolean);
    const last = peeks[peeks.length - 1];
    if (last) {
      where = where ?? last.where;
      index = index ?? last.index;
      card = card ?? last.card;
    }
  }
  const place = where === 'trash' ? 'Trash' : where === 'slot' ? `Buyer slot ${(Number(index) || 0) + 1}` : '';
  if (card) return `Peek: ${place ? `${place} — ` : ''}${cardLabel(card)}`;
  return n?.text ? String(n.text) : 'Peek result is in — check your private peeks.';
}

function trackNotices(v) {
  const notices = Array.isArray(v.notices) ? v.notices : [];
  if (!noticesInit) {
    noticesInit = true;
    lastNoticeId = notices.reduce((m, n) => Math.max(m, Number(n?.id) || 0), 0);
    return;
  }
  for (const n of notices) {
    const id = Number(n?.id) || 0;
    if (id <= lastNoticeId) continue;
    lastNoticeId = id;
    if (n.type === 'peek_result') {
      ctx?.toast?.(peekNoticeText(n, v), 'info');
      vibe([15, 30, 15]);
      sfx('playSelect');
    }
  }
}

// ---------------------------------------------------------------------------
// Render — root + persistent header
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
  const scrollerBefore = root.querySelector('.gbm-scroll');
  const keepTop = scrollerBefore ? scrollerBefore.scrollTop : 0;
  root.innerHTML = renderPlaying();
  const scrollerAfter = root.querySelector('.gbm-scroll');
  if (scrollerAfter && keepTop > 0) scrollerAfter.scrollTop = keepTop;
  bindCommon();
  bindPlaying();
  tickCountdowns(root, skew);
}

function stepChipText() {
  if (view.phase === 'dealing') return 'THE DRAW';
  if (view.phase === 'ended') return 'VERDICT';
  if (view.step === 'bid') return 'OPENING BID';
  if (view.step === 'swap') return view.pass === 'ccw' ? 'REVERSE PASS' : 'SWAP';
  if (view.step === 'reveal') return 'ROUND REVEAL';
  return String(STEP_LABELS[view.step] || 'PLAY').toUpperCase();
}

function stageIndex() {
  if (view.phase === 'dealing') return 0;
  if (view.phase === 'ended') return 4;
  if (view.step === 'bid') return 1;
  if (view.step === 'swap') return 2;
  return 3;
}

function headToneClass() {
  if (view.phase === 'dealing') return 'phase-deal';
  if (view.phase === 'ended') return 'phase-ended';
  if (view.step === 'bid') return 'phase-bid';
  if (view.step === 'swap') return view.pass === 'ccw' ? 'phase-swap ccw' : 'phase-swap';
  return 'phase-reveal';
}

function stepChipClass() {
  if (view.phase === 'dealing') return 'deal';
  if (view.phase === 'ended') return 'ended';
  if (view.step === 'bid') return 'bid';
  if (view.step === 'swap') return view.pass === 'ccw' ? 'swap ccw' : 'swap';
  return 'reveal';
}

function roundPillHTML() {
  if (view.phase === 'dealing') return '<span class="gbm-round gbm-round-brand">GEM BLACK MARKET</span>';
  if (view.phase === 'ended') return '<span class="gbm-round">FINAL</span>';
  const total = view.roundsTotal ?? 3;
  return `<span class="gbm-round">ROUND ${esc(view.round ?? 1)}<small> / ${esc(total)}</small></span>`;
}

function clockHTML() {
  const t = view.timer || {};
  const paused = !!t.paused;
  const step = view.step;
  const waitingNext = !!(view.awaitingNextRound || view.awaitingRound);
  const idle = !paused && !t.endsAt;
  const total = Number(view.roundMs) || Number(view.durations?.[step]) || 0;
  const label = paused ? 'PAUSED' : step === 'reveal' || waitingNext ? (idle ? 'WAITING' : 'LEFT') : idle ? 'IDLE' : 'LEFT';
  return `<div class="gbm-clock ${paused ? 'is-paused' : ''} ${idle ? 'is-idle' : ''}">
    <div class="gbm-clock-time" ${timerAttrs(t, total, skew) || 'data-idle="1"'}>--:--</div>
    <div class="gbm-clock-label">${label}</div>
  </div>`;
}

function renderHead() {
  const chip = stepChipText();
  const idx = stageIndex();
  const showClock = view.phase === 'playing';
  const sr =
    view.phase === 'playing'
      ? `Gem Black Market — Round ${view.round ?? 1} of ${view.roundsTotal ?? 3}, ${chip.toLowerCase()}`
      : 'Gem Black Market';
  return `<header class="gbm-head ${headToneClass()}">
    <h1 class="sr-only">${esc(sr)}</h1>
    <div class="gbm-head-top">
      <div class="gbm-head-l">
        ${roundPillHTML()}
        <span class="gbm-step gbm-step-${stepChipClass()}">${esc(chip)}</span>
      </div>
      <div class="gbm-head-r">
        <button type="button" class="gbm-icon-btn" data-gbm-rules="1" aria-label="How to play" title="How to play">?</button>
        ${soundBtnHTML()}
        ${showClock ? clockHTML() : ''}
      </div>
    </div>
    <div class="gbm-steps">${stageSteps(STAGES, idx)}</div>
  </header>`;
}

function renderBanners() {
  const out = [];
  if (view.phase !== 'playing') return '';
  if (view.timer?.paused) {
    out.push('<div class="gbm-banner paused"><b>PAUSED</b><span>The host stopped the clock.</span></div>');
  }
  const waitingNext = !!(view.awaitingNextRound || view.awaitingRound);
  if (waitingNext && view.step === 'reveal') {
    const nr = view.nextRound ?? view.roundReveal?.round + 1 ?? (view.round ?? 1) + 1;
    out.push(`<div class="gbm-banner waiting"><b>ROUND ${esc(nr)} IS READY</b><span>Waiting for the host to start it.</span></div>`);
  }
  return out.join('');
}

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

function renderDealing() {
  const you = view.you;
  const roster = Array.isArray(view.players) ? view.players : [];
  const total = Number(view.totalPlayers) || roster.length || 0;
  const drawnCount = Number(view.drawnCount) || 0;
  const all = total > 0 && drawnCount >= total;
  const hasFlags = roster.some((p) => p && p.drawn !== undefined);
  const waitingOn = hasFlags ? roster.filter((p) => p && !p.drawn && p.name).map((p) => p.name) : [];
  const drawn = !!view.drawn && !!you;
  const body = !drawn
    ? `<button type="button" class="gbm-draw-card ${busy ? 'is-drawing' : ''}" id="gbm-draw-btn" ${busy ? 'disabled' : ''} aria-label="Tap to draw your private draw number">
        <span class="gbm-draw-q" aria-hidden="true">?</span>
        <span class="gbm-draw-t">TAP TO DRAW</span>
        <span class="gbm-draw-s">Only you will see it</span>
      </button>`
    : `<div class="gbm-draw-reveal" role="group" aria-label="Your private draw number">
        <div class="gbm-draw-kicker">YOUR PRIVATE DRAW NUMBER</div>
        <b>${esc(you.draw ?? you.racerNumber ?? '?')}</b>
        <p>This number sets the swap order — and the lower draw wins any tie. Keep it on this phone.</p>
      </div>`;
  const foot = all
    ? 'ALL DRAWN — WAITING FOR THE HOST TO BEGIN'
    : drawn
      ? waitingOn.length
        ? `WAITING ON ${esc(waitingOn.join(' · '))}`
        : 'WAITING FOR THE REST OF THE TABLE'
      : 'BIDS OPEN ONCE EVERYONE HAS DRAWN';
  return `<div class="gbm-deal ${drawn ? 'is-drawn' : ''}">
    ${renderHead()}
    <main class="gbm-deal-body">
      <div class="eyebrow">WELCOME TO THE MARKET</div>
      <h1 class="gbm-deal-h1">THE <em>DRAW</em></h1>
      ${drawn ? '' : '<p class="gbm-deal-p">Draw your private number. It sets the swap order — and the lowest number wins any tie on the opening bid.</p>'}
      ${body}
      <div class="gbm-deal-progress"><span class="pulse-dot" aria-hidden="true"></span>${drawnCount} of ${total} players have drawn</div>
      <div class="gbm-deal-foot">${foot}</div>
    </main>
  </div>`;
}

// ---------------------------------------------------------------------------
// Playing shell
// ---------------------------------------------------------------------------

function renderPlaying() {
  const step = view.step || 'bid';
  let body = '';
  if (step === 'bid') body = renderBidStep();
  else if (step === 'swap') body = renderSwapStep();
  else body = renderRevealStep();
  return `<div class="gbm-shell gbm-step-${esc(step)}">
    ${renderHead()}
    ${renderBanners()}
    <main class="gbm-scroll">
      <div class="gbm-body">
        ${flash ? `<div class="gbm-flash tone-${esc(flash.tone || 'spot')}" role="status" aria-live="polite">${esc(flash.text)}</div>` : ''}
        ${body}
      </div>
    </main>
  </div>`;
}

// ---------------------------------------------------------------------------
// Bid step
// ---------------------------------------------------------------------------

function bidProgress() {
  const you = view.you || {};
  const bidInfo = view.bid || {};
  const players = Array.isArray(view.players) ? view.players : [];
  const total = Number(bidInfo.totalPlayers) || players.length || Number(view.turnTotal) || 0;
  const mineDone = you.bid != null || localBidLocked;
  let done = 0;
  if (players.length) {
    done = players.filter((p) => p && (p.bidSubmitted || (p.id === you.id && mineDone))).length;
    if (Number.isFinite(Number(bidInfo.submittedCount))) done = Math.max(done, Number(bidInfo.submittedCount));
  } else {
    done = Number(bidInfo.submittedCount) || (mineDone ? 1 : 0);
  }
  done = Math.min(done, total || done);
  const waiting = players.filter((p) => p && !p.bidSubmitted && !(p.id === you.id && mineDone)).map((p) => p.name).filter(Boolean);
  return { done, total, waiting };
}

function renderBidRoster() {
  const you = view.you || {};
  const players = (Array.isArray(view.players) ? view.players : [])
    .filter(Boolean)
    .slice()
    .sort((a, b) => (Number.isFinite(Number(a.draw)) ? Number(a.draw) : 999) - (Number.isFinite(Number(b.draw)) ? Number(b.draw) : 999));
  if (!players.length) return '';
  const mineDone = you.bid != null || localBidLocked;
  const rows = players
    .map((p) => {
      const isYou = p.id === you.id;
      const done = !!p.bidSubmitted || (isYou && mineDone);
      return `<div class="gbm-roster-row ${isYou ? 'is-you' : ''}" data-player-id="${esc(p.id)}">
        <span class="gbm-roster-draw">#${esc(p.draw ?? '—')}</span>
        <span class="gbm-roster-name">${esc(p.name || 'Player')}${isYou ? ' <em>you</em>' : ''}</span>
        <span class="gbm-roster-st ${done ? 'is-in' : 'is-now'}">${done ? 'LOCKED' : 'CHOOSING'}</span>
      </div>`;
    })
    .join('');
  const doneCount = players.filter((p) => p.bidSubmitted || (p.id === you.id && mineDone)).length;
  const pct = players.length ? Math.round((doneCount / players.length) * 100) : 0;
  return `<details class="gbm-panel gbm-fold gbm-bid-roster">
    <summary class="gbm-fold-sum">
      <div><span class="eyebrow">THE TABLE</span><h3 class="gbm-h3">Secret bids</h3></div>
      <span class="gbm-muted-tag">${doneCount} / ${players.length} LOCKED</span>
    </summary>
    <div class="gbm-fold-body">
      <div class="gbm-progress"><div class="gbm-progress-bar" style="width:${pct}%"></div></div>
      <div class="gbm-roster">${rows}</div>
    </div>
  </details>`;
}

function renderBidLocked() {
  const bidInfo = view.bid || {};
  const { done, total, waiting } = bidProgress();
  const pct = total ? Math.round((done / total) * 100) : 0;
  const resolved = !!bidInfo.resolved;
  const winner = bidInfo.winnerName || '';
  const amt = Number(bidInfo.amount) || 0;
  const say = resolved
    ? winner
      ? `<b>${esc(winner)}</b> wins the opening bid${amt ? ` with ${esc(amt)} point${amt === 1 ? '' : 's'}` : ''} — leads Round 1.`
      : 'Round 1 is about to begin.'
    : 'Your bid stays sealed until every bid is in. Missing bids count as 0 when the timer runs out.';
  return `<section class="gbm-panel gbm-bid gbm-bid-locked">
    <div class="eyebrow">OPENING BID · LOCKED IN</div>
    <div class="gbm-locked-card" role="img" aria-label="Your bid is locked and hidden">
      <span class="gbm-locked-ico" aria-hidden="true">${LOCK_ICON}</span>
      <b>BID LOCKED</b>
      <span>Hidden on your phone — nobody peeking can see your bid.</span>
    </div>
    <h2 class="gbm-h2">${resolved ? 'Bids are in.' : 'Waiting for the table…'}</h2>
    <p class="gbm-sub">${say}</p>
    <div class="gbm-progress"><div class="gbm-progress-bar" style="width:${pct}%"></div></div>
    <p class="gbm-progress-text">${done} of ${total} bids locked${waiting.length && !resolved ? ` · choosing: ${esc(waiting.join(', '))}` : ''}</p>
  </section>`;
}

function renderBidStep() {
  const you = view.you || {};
  const locked = you.bid != null || localBidLocked;
  if (locked) return `${renderBidLocked()}${renderBidRoster()}`;

  const active = you.canBid !== false && !busy;
  const amount = clampBid(bidDraft);
  const draw = you.draw ?? you.racerNumber ?? '—';
  const chips = Array.from({ length: BID_MAX + 1 }, (_, i) => {
    const sel = i === amount;
    return `<button type="button" class="gbm-bid-chip ${sel ? 'is-selected' : ''}" data-gbm-bid-amount="${i}" aria-pressed="${sel}" aria-label="Bid ${i} point${i === 1 ? '' : 's'}" ${!active ? 'disabled' : ''}>${i}</button>`;
  }).join('');
  return `<section class="gbm-panel gbm-bid">
    <div class="eyebrow">OPENING BID · ROUND 1 LEAD ${tipBtn('Bids stay hidden once locked. No bid before time runs out counts as 0.', 'About opening bids')}</div>
    <div class="gbm-draw-row">
      <div class="gbm-draw-badge"><span>YOUR DRAW</span><b>${esc(draw)}</b></div>
      <p class="gbm-bid-rules">Highest bid leads · only the winner pays.</p>
    </div>
    <h2 class="gbm-h2">How much to lead?</h2>
    <div class="gbm-bid-picker" role="group" aria-label="Bid amount from 0 to 10">
      <button type="button" class="gbm-bid-step" data-gbm-bid-dec aria-label="Lower bid by 1" ${amount <= 0 || !active ? 'disabled' : ''}>−</button>
      <div class="gbm-bid-value" aria-live="polite"><b>${amount}</b><span>POINTS</span></div>
      <button type="button" class="gbm-bid-step" data-gbm-bid-inc aria-label="Raise bid by 1" ${amount >= BID_MAX || !active ? 'disabled' : ''}>+</button>
    </div>
    <div class="gbm-bid-chips" role="group" aria-label="Quick bid amounts">${chips}</div>
    <button type="button" class="gbm-btn gbm-btn-primary gbm-btn-big" id="gbm-bid-confirm" ${!active ? 'disabled' : ''}>${busy ? 'LOCKING IN…' : `LOCK IN BID · ${amount}`}</button>
  </section>${renderBidRoster()}`;
}

// ---------------------------------------------------------------------------
// Swap step
// ---------------------------------------------------------------------------

function sortedOtherPlayers() {
  const you = view.you || {};
  return (Array.isArray(view.players) ? view.players : [])
    .filter((p) => p && p.id !== you.id && p.active !== false && p.isActive !== false && !p.out)
    .slice()
    .sort((a, b) => (Number.isFinite(Number(a.draw)) ? Number(a.draw) : 999) - (Number.isFinite(Number(b.draw)) ? Number(b.draw) : 999));
}

function selectionStillValid(sel) {
  if (!sel) return false;
  const you = view.you || {};
  if (sel.kind === 'player') {
    return (view.players || []).some((p) => p && p.id === sel.playerId && p.id !== you.id);
  }
  if (isBomb(you.card)) return false;
  if (sel.kind === 'slot') return sel.index >= 0 && sel.index < slotList().length;
  if (sel.kind === 'trash') return true;
  return false;
}

function swapConfirmLabel() {
  if (!swapSel) return 'SELECT A SWAP TARGET';
  if (swapSel.kind === 'player') {
    const p = (view.players || []).find((x) => x && x.id === swapSel.playerId);
    return `SWAP WITH ${String(p?.name || swapSel.name || 'PLAYER').toUpperCase()}`;
  }
  if (swapSel.kind === 'slot') return `SWAP WITH SLOT ${(Number(swapSel.index) || 0) + 1}`;
  return 'SWAP WITH TRASH';
}

function swapActionFor(sel) {
  if (!sel) return null;
  if (sel.kind === 'player') return { type: 'swap', targetKind: 'player', targetPlayerId: sel.playerId };
  if (sel.kind === 'slot') return { type: 'swap', targetKind: 'slot', slotIndex: sel.index };
  if (sel.kind === 'trash') return { type: 'swap', targetKind: 'trash' };
  return null;
}

function ledgerHTML() {
  const you = view.you || {};
  const l = you.ledger || {};
  const chips = [];
  const add = (label, raw, tone) => {
    const v = Math.round(Number(raw) || 0);
    if (!v) return;
    chips.push(`<span class="gbm-chip gbm-chip-${tone}">${esc(label)} ${esc(prettyDelta(v))}</span>`);
  };
  add('Gems', Math.abs(Number(l.gemPoints) || 0), 'mint');
  add('Bomb', -Math.abs(Number(l.bombPoints) || 0), 'flame');
  add('Diamond', Math.abs(Number(l.diamondBonus) || 0), 'sky');
  add('Bomb bonus', Math.abs(Number(l.bombBonus) || 0), 'mint');
  add('Peek', -Math.abs(Number(l.peekCost) || 0), 'muted');
  add('Bid', -Math.abs(Number(l.bidCost) || 0), 'muted');
  return `<div class="gbm-ledger" aria-label="Your running ledger">
    <div class="gbm-ledger-total"><span>OWN TOTAL</span><b>${esc(fmtSigned(you.ownTotal))}</b></div>
    <div class="gbm-ledger-chips">${chips.length ? chips.join('') : '<span class="gbm-chip gbm-chip-muted">No costs yet</span>'}</div>
  </div>`;
}

function renderYourCard() {
  const you = view.you || {};
  const card = you.card;
  if (!card) {
    return `<section class="gbm-hero is-empty" aria-label="Your private card">
      <div class="gbm-hero-card-slot">${cardBackHTML('hero')}</div>
      <div class="gbm-hero-info">
        <div class="gbm-hero-top"><span class="gbm-hero-kicker">YOUR CARD</span></div>
        <h2 class="gbm-hero-title">Dealing your card…</h2>
        <p class="gbm-hero-note">Your card appears here — only on your phone.</p>
      </div>
    </section>`;
  }
  if (cardVeiled) {
    return `<section class="gbm-hero is-veiled" aria-label="Your private card — hidden">
      <div class="gbm-hero-card-slot">${cardBackHTML('hero')}</div>
      <div class="gbm-hero-info">
        <div class="gbm-hero-top">
          <span class="gbm-hero-kicker">YOUR CARD · SHIELDED</span>
          <button type="button" class="gbm-veil-btn is-peek" data-gbm-toggle-card-veil aria-pressed="true">Peek</button>
        </div>
        <h2 class="gbm-hero-title">CARD HIDDEN</h2>
        <p class="gbm-hero-note">Screen shielded from neighbours. Your swap controls below stay ready.</p>
      </div>
    </section>`;
  }
  const m = cardMeta(card);
  const bomb = isBomb(card);
  return `<section class="gbm-hero ${bomb ? 'is-bomb' : 'is-gem'}" style="--cc:${esc(m.color || '#E6A83A')}" aria-label="Your private card">
    <div class="gbm-hero-card-slot">${cardHTML(card, 'hero')}</div>
    <div class="gbm-hero-info">
      <div class="gbm-hero-top">
        <span class="gbm-hero-kicker">YOUR CARD</span>
        <button type="button" class="gbm-veil-btn" data-gbm-toggle-card-veil aria-pressed="false" aria-label="Hide your card">Hide</button>
      </div>
      <h2 class="gbm-hero-title">${esc(cardLabel(card))}</h2>
      <p class="gbm-hero-note">${
        bomb
          ? 'Careful — a bomb at reveal costs you points. Bombs can only be swapped with another player.'
          : 'Match a buyer to score.'
      }</p>
      ${bomb ? '<span class="gbm-bomb-flag">BOMB · BAD AT REVEAL</span>' : ''}
    </div>
  </section>`;
}

function renderTicker() {
  if (!statusLine) return '';
  const tone = statusLine.tone || 'spot';
  return `<div class="gbm-ticker tone-${esc(tone)}" role="status" aria-live="polite">
    <span class="gbm-ticker-tag">${esc(statusLine.tag || 'LIVE')}</span>
    <span class="gbm-ticker-text">${esc(statusLine.text || '')}</span>
  </div>`;
}

function renderSwapChooser() {
  const you = view.you || {};
  const bomb = isBomb(you.card);
  const effTab = bomb ? 'players' : swapTab === 'slot' || swapTab === 'trash' ? swapTab : 'players';
  const others = sortedOtherPlayers();
  const slots = slotList();
  let targetHTML = '';

  if (effTab === 'players') {
    targetHTML = others.length
      ? others
          .map((p) => {
            const sel = swapSel?.kind === 'player' && swapSel.playerId === p.id;
            return `<button type="button" class="gbm-target gbm-target-player ${sel ? 'is-selected' : ''}" data-gbm-target="player" data-player-id="${esc(p.id)}" aria-pressed="${sel}" aria-label="Swap with ${esc(p.name || 'player')}, draw ${esc(p.draw ?? '—')}" ${busy ? 'disabled' : ''}>
              <span class="gbm-target-avatar" style="padding:0;overflow:hidden;border:none;background:transparent" aria-hidden="true">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 34, animated: true, decorative: true })}</span>
              <span class="gbm-target-txt"><b>${esc(p.name || 'Player')}</b><small>Draw #${esc(p.draw ?? '—')}</small></span>
              <span class="gbm-target-check" aria-hidden="true">${CHECK_ICON}</span>
            </button>`;
          })
          .join('')
      : '<p class="gbm-sub">No other players available — pick another target.</p>';
  } else if (effTab === 'slot') {
    targetHTML = slots
      .map((_, i) => {
        const sel = swapSel?.kind === 'slot' && swapSel.index === i;
        return `<button type="button" class="gbm-target gbm-target-slot ${sel ? 'is-selected' : ''}" data-gbm-target="slot" data-slot-index="${i}" aria-pressed="${sel}" aria-label="Swap with buyer slot ${i + 1}, hidden card" ${busy ? 'disabled' : ''}>
          <span class="gbm-target-card">${cardBackHTML('slot')}<span class="gbm-target-check" aria-hidden="true">${CHECK_ICON}</span></span>
          <b>Slot ${i + 1}</b>
          <small>Hidden card</small>
        </button>`;
      })
      .join('');
  } else {
    const sel = swapSel?.kind === 'trash';
    targetHTML = `<button type="button" class="gbm-target gbm-target-trash ${sel ? 'is-selected' : ''}" data-gbm-target="trash" aria-pressed="${sel}" aria-label="Swap with the trash, hidden card" ${busy ? 'disabled' : ''}>
      ${cardBackHTML('trash')}
      <span class="gbm-target-txt"><b>Trash</b><small>1 hidden card · anything goes</small></span>
      <span class="gbm-target-check" aria-hidden="true">${CHECK_ICON}</span>
    </button>`;
  }

  const confirmLabel = busy && pendingToken ? 'SWAPPING…' : swapConfirmLabel();
  const targetLabel = effTab === 'players' ? 'Other players' : effTab === 'slot' ? 'Buyers’ slot cards' : 'Trash card';
  return `<section class="gbm-chooser" aria-label="Swap target">
    <div class="gbm-chooser-head">
      <h3>SWAP TARGET</h3>
      <span class="gbm-chooser-hint">Pick one — the swap is mandatory</span>
    </div>
    <div class="gbm-segs" role="group" aria-label="Target type">
      <button type="button" class="gbm-seg ${effTab === 'players' ? 'is-active' : ''}" data-gbm-tab="players" aria-pressed="${effTab === 'players'}" ${busy ? 'disabled' : ''}>Players <small>${others.length}</small></button>
      <button type="button" class="gbm-seg ${effTab === 'slot' ? 'is-active' : ''}" data-gbm-tab="slot" aria-pressed="${effTab === 'slot'}" ${bomb || busy ? 'disabled' : ''}>Buyers’ slot</button>
      <button type="button" class="gbm-seg ${effTab === 'trash' ? 'is-active' : ''}" data-gbm-tab="trash" aria-pressed="${effTab === 'trash'}" ${bomb || busy ? 'disabled' : ''}>Trash</button>
    </div>
    ${bomb ? `<p class="gbm-bomb-note"><span class="gbm-bomb-note-ico" aria-hidden="true">${GEM_ICONS.bomb}</span>Bombs can only be swapped with another player.</p>` : ''}
    <div class="gbm-targets is-${effTab}" role="group" aria-label="${targetLabel}">${targetHTML}</div>
    <div class="gbm-confirm-dock">
      <button type="button" class="gbm-btn gbm-btn-primary gbm-btn-big gbm-swap-confirm" id="gbm-swap-confirm" ${swapSel && !busy ? '' : 'disabled'}>${esc(confirmLabel)}</button>
    </div>
  </section>`;
}

function renderPeekPanel(collapsible = false) {
  const you = view.you || {};
  const cost = Number(you.peekCost ?? view.peekCost ?? 1);
  const canPeek = you.canPeek !== false;
  const disabled = busy || !canPeek;
  const pt = cost === 1 ? 'pt' : 'pts';
  const slots = slotList();
  const buttons = [];
  for (let i = 0; i < slots.length; i++) {
    buttons.push(`<button type="button" class="gbm-peek-btn" data-gbm-peek="slot" data-peek-index="${i}" aria-label="Peek buyer slot ${i + 1} — costs ${cost} point${cost === 1 ? '' : 's'}" ${disabled ? 'disabled' : ''}>
      <span class="gbm-peek-ico" aria-hidden="true">${EYE_ICON}</span>
      <span class="gbm-peek-lbl">Peek buyer slot <b>${i + 1}</b></span>
      <span class="gbm-peek-cost">−${esc(cost)} ${pt}</span>
    </button>`);
  }
  buttons.push(`<button type="button" class="gbm-peek-btn" data-gbm-peek="trash" aria-label="Peek trash — costs ${cost} point${cost === 1 ? '' : 's'}" ${disabled ? 'disabled' : ''}>
    <span class="gbm-peek-ico" aria-hidden="true">${EYE_ICON}</span>
    <span class="gbm-peek-lbl">Peek trash</span>
    <span class="gbm-peek-cost">−${esc(cost)} ${pt}</span>
  </button>`);
  if (collapsible) {
    return `<details class="gbm-panel gbm-fold gbm-peek" aria-label="Peek at hidden cards">
      <summary class="gbm-fold-sum">
        <div><span class="eyebrow">PEEK</span><h3 class="gbm-h3">Look at a hidden card</h3></div>
        <span class="gbm-cost-pill">−${esc(cost)} ${pt.toUpperCase()}</span>
      </summary>
      <div class="gbm-fold-body">
        <p class="gbm-sub">Only you see the result — the table just hears that you peeked.${canPeek ? '' : ' <b>Peeking is closed right now.</b>'}</p>
        <div class="gbm-peek-list">${buttons.join('')}</div>
      </div>
    </details>`;
  }
  return `<section class="gbm-panel gbm-peek" aria-label="Peek at hidden cards">
    <div class="gbm-sec-head">
      <div><div class="eyebrow">PEEK</div><h3 class="gbm-h3">Look at a hidden card</h3></div>
      <span class="gbm-cost-pill">−${esc(cost)} ${pt.toUpperCase()} EACH</span>
    </div>
    <p class="gbm-sub">Only you see the result — the table just hears that you peeked. You can peek as often as you pay.${canPeek ? '' : ' <b>Peeking is closed right now.</b>'}</p>
    <div class="gbm-peek-list">${buttons.join('')}</div>
  </section>`;
}

function currentRoundPeeks() {
  const you = view.you || {};
  const list = Array.isArray(you.peeks) ? you.peeks : [];
  const round = Number(view.round);
  return list.filter((p) => p && (p.round == null || Number(p.round) === round));
}

function renderPeekResults() {
  const peeks = currentRoundPeeks().slice().reverse();
  if (!peeks.length) return '';
  if (peeksVeiled) {
    return `<section class="gbm-panel gbm-peeks is-veiled" aria-label="Your private peek results — hidden">
      <div class="gbm-sec-head">
        <div><div class="eyebrow">YOUR PEEKS · ${peeks.length} SAVED</div><h3 class="gbm-h3">Private results hidden</h3></div>
        <button type="button" class="gbm-veil-btn is-peek" data-gbm-toggle-peeks-veil aria-pressed="true">Peek</button>
      </div>
      <p class="gbm-sub">Tap Peek to view your private card notes.</p>
    </section>`;
  }
  const rows = peeks
    .map((p, i) => {
      const place = p.where === 'trash' ? 'Trash' : `Buyer slot ${(Number(p.index) || 0) + 1}`;
      const m = cardMeta(p.card);
      return `<div class="gbm-peek-result ${isBomb(p.card) ? 'is-bomb' : ''}">
        <i class="gbm-dot" style="--cc:${esc(m.color || '#E6A83A')}" aria-hidden="true"></i>
        <span class="gbm-peek-result-txt"><b>${esc(place)}</b> — ${esc(cardLabel(p.card))}</span>
        ${i === 0 ? '<span class="gbm-peek-result-new">LATEST</span>' : ''}
      </div>`;
    })
    .join('');
  return `<section class="gbm-panel gbm-peeks" aria-label="Your private peek results">
    <div class="gbm-sec-head">
      <div><div class="eyebrow">YOUR PEEKS</div><h3 class="gbm-h3">Private results</h3></div>
      <button type="button" class="gbm-veil-btn" data-gbm-toggle-peeks-veil aria-pressed="false" aria-label="Hide peek results">Hide</button>
    </div>
    <div class="gbm-peek-results">${rows}</div>
  </section>`;
}

function renderSwapStep() {
  const you = view.you || {};
  const pass = view.pass === 'ccw' ? 'ccw' : 'cw';
  const passName = pass === 'ccw' ? 'REVERSE PASS' : 'CLOCKWISE PASS';
  const roster = Array.isArray(view.turnOrder) && view.turnOrder.length ? view.turnOrder : view.players || [];
  const total = Number(view.turnTotal) || roster.length || 0;
  const rawIdx = Number(view.turnIndex) || 0;
  const idx = Math.min(Math.max(0, rawIdx), Math.max(0, total - 1));
  const turnNo = total ? idx + 1 : 1;
  const canSwap = !!you.canSwap;
  const currentName = view.currentPlayerName || 'the next player';
  return `${ledgerHTML()}
    ${renderYourCard()}
    <section class="gbm-turn ${canSwap ? 'is-mine' : 'is-waiting'}" aria-live="polite">
      <div class="gbm-turn-top">
        <span class="gbm-pass-tag pass-${pass}">${passName}</span>
        <span class="gbm-turn-count">Turn ${turnNo} of ${Math.max(total, turnNo)}</span>
      </div>
      ${
        canSwap
          ? `<div class="gbm-turn-now"><span class="gbm-turn-dot" aria-hidden="true"></span><div><small>YOUR TURN</small><b>MUST <em>SWAP</em></b></div></div>
             <p class="gbm-turn-sub">Choose one target and lock it in — you cannot pass. If the timer runs out, your card auto-swaps with the next player.</p>`
          : `<div class="gbm-turn-wait"><span class="pulse-dot" aria-hidden="true"></span><span>Waiting for <b>${esc(currentName)}</b> to swap…</span></div>
             <p class="gbm-turn-sub">Peeking stays open while you wait — the swap comes back around to you.</p>`
      }
    </section>
    ${renderTicker()}
    ${canSwap ? renderSwapChooser() : ''}
    ${renderPeekPanel(canSwap)}
    ${renderPeekResults()}`;
}

// ---------------------------------------------------------------------------
// Round reveal step
// ---------------------------------------------------------------------------

function revealCardFor(row, rr) {
  if (row?.card) return row.card;
  const hand = (rr?.hands || []).find((h) => h && h.playerId === row?.playerId);
  return hand?.card || null;
}

function formulaRows(row, card) {
  const out = [];
  if (!row) return out;
  const bomb = isBomb(card);
  const gem = Math.abs(Number(row.gemPoints) || 0);
  const count = Number(row.matchedCount) || 0;
  if (bomb) {
    const bp = -Math.abs(Number(row.bombPoints) || 0);
    out.push({ label: `${cardLabel(card)} at reveal`, value: prettyDelta(bp), tone: bp < 0 ? 'neg' : 'zero' });
  } else if (card) {
    if (count > 0 || gem > 0) {
      out.push({
        label: `${cardLabel(card)} × ${count} buyer${count === 1 ? '' : 's'}`,
        value: `= ${prettyDelta(gem)}`,
        tone: gem > 0 ? 'pos' : 'zero',
      });
    } else {
      out.push({ label: `${cardLabel(card)} — no match in the Buyers’ slot`, value: '= 0', tone: 'zero' });
    }
  }
  const dia = Math.abs(Number(row.diamondBonus) || 0);
  if (dia) out.push({ label: 'Diamond bonus', value: prettyDelta(dia), tone: 'pos' });
  const bb = Math.abs(Number(row.bombBonus) || 0);
  if (bb) out.push({ label: 'Bomb passed', value: prettyDelta(bb), tone: 'pos' });
  const pk = -Math.abs(Number(row.peekCost) || 0);
  if (pk) out.push({ label: `Peek${Math.abs(pk) === 1 ? '' : 's'}`, value: prettyDelta(pk), tone: 'neg' });
  const bid = -Math.abs(Number(row.bidCost) || 0);
  if (bid) out.push({ label: 'Opening bid', value: prettyDelta(bid), tone: 'neg' });
  if (!out.length) out.push({ label: 'No score changes', value: '0', tone: 'zero' });
  return out;
}

function leadReasonText(reason) {
  switch (reason) {
    case 'minus6':
      return 'holds the −6 bomb';
    case 'minus4':
      return 'holds the −4 bomb';
    case 'stay':
    case 'stays':
    case 'previous':
    case 'first':
      return 'stays first';
    case 'bid':
      return 'won the opening bid';
    default:
      return reason ? String(reason) : 'takes the lead';
  }
}

function renderRevealHero(rr, roundNo) {
  const you = view.you || {};
  const scores = Array.isArray(rr.scores) ? rr.scores : [];
  const mine = scores.find((s) => s && s.playerId === you.id) || null;
  const myCard = mine ? revealCardFor(mine, rr) : (rr.hands || []).find((h) => h && h.playerId === you.id)?.card || null;
  if (!mine) {
    return `<section class="gbm-panel gbm-rr-hero">
      <div class="eyebrow">ROUND ${esc(roundNo)} · REVEAL</div>
      <h2 class="gbm-h2">All cards are face up.</h2>
      <p class="gbm-sub">Your score line wasn’t found — check the table below.</p>
    </section>`;
  }
  const rs = Number(mine.roundScore) || 0;
  const rows = formulaRows(mine, myCard)
    .map((r) => `<li><span class="gbm-fx-l">${esc(r.label)}</span><b class="gbm-fx-v ${r.tone}">${esc(r.value)}</b></li>`)
    .join('');
  return `<section class="gbm-panel gbm-rr-hero">
    <div class="eyebrow">ROUND ${esc(roundNo)} · YOUR RESULT</div>
    <div class="gbm-rr-hero-top">
      <div class="gbm-rr-hero-card">${cardHTML(myCard, 'md')}</div>
      <div class="gbm-rr-hero-main">
        <div class="gbm-rr-hero-label">${esc(myCard ? cardLabel(myCard) : 'Your card')}</div>
        <div class="gbm-rr-scores">
          <div class="gbm-rr-stat ${rs > 0 ? 'is-up' : rs < 0 ? 'is-down' : ''}"><span>ROUND SCORE</span><b>${esc(prettyDelta(rs))}</b></div>
          <div class="gbm-rr-stat is-total"><span>OWN TOTAL</span><b>${esc(fmtSigned(mine.ownTotal))}</b></div>
        </div>
      </div>
    </div>
    <ul class="gbm-formula">${rows}</ul>
  </section>`;
}

function renderBoardPanel(rr) {
  const slots = Array.isArray(rr.buyersSlot) ? rr.buyersSlot : [];
  const slotCount = Math.max(3, slots.length);
  const trash = asCards(rr.trash)[0] || null;
  const cells = [];
  for (let i = 0; i < slotCount; i++) {
    const c = slots[i] || null;
    cells.push(`<div class="gbm-board-cell">
      <span class="gbm-board-lbl">Slot ${i + 1}</span>
      ${c && !c.hidden ? cardHTML(c, 'md') : cardBackHTML('md')}
    </div>`);
  }
  cells.push(`<div class="gbm-board-cell is-trash">
    <span class="gbm-board-lbl">Trash</span>
    ${trash && !trash.hidden ? cardHTML(trash, 'md') : cardBackHTML('md')}
  </div>`);
  return `<section class="gbm-panel gbm-board">
    <div class="gbm-sec-head"><div><div class="eyebrow">THE TABLE REVEALED</div><h3 class="gbm-h3">Buyers’ slot &amp; trash</h3></div></div>
    <div class="gbm-board-row">${cells.join('')}</div>
  </section>`;
}

function renderRevealRows(rr) {
  const you = view.you || {};
  const scores = Array.isArray(rr.scores) ? rr.scores : [];
  if (!scores.length) return '';
  const rows = scores
    .map((s) => {
      if (!s) return '';
      const card = revealCardFor(s, rr);
      const isYou = s.playerId === you.id;
      const rs = Number(s.roundScore) || 0;
      return `<div class="gbm-rr-row ${isYou ? 'is-you' : ''} ${rs > 0 ? 'is-up' : rs < 0 ? 'is-down' : ''}" data-player-id="${esc(s.playerId)}">
        ${cardHTML(card, 'sm')}
        <span class="gbm-rr-row-name"><b>${esc(s.name || 'Player')}${isYou ? ' <em>you</em>' : ''}</b><small>${esc(card ? cardLabel(card) : 'Hidden')}</small></span>
        <b class="gbm-rr-row-round">${esc(prettyDelta(rs))}</b>
        <b class="gbm-rr-row-own">${esc(fmtSigned(s.ownTotal))}</b>
      </div>`;
    })
    .join('');
  return `<details class="gbm-panel gbm-fold gbm-rr-table">
    <summary class="gbm-fold-sum">
      <div><span class="eyebrow">ALL HANDS</span><h3 class="gbm-h3">Round ${esc(rr.round ?? view.round ?? 1)} scores</h3></div>
      <span class="gbm-muted-tag">${scores.length} PLAYERS</span>
    </summary>
    <div class="gbm-fold-body">
      <div class="gbm-rr-cols" aria-hidden="true"><span></span><span>Player</span><span>Round</span><span>Own</span></div>
      <div class="gbm-rr-rows">${rows}</div>
    </div>
  </details>`;
}

function renderNextLeader(rr) {
  const finalRound = !!rr.finalRound;
  const roundNo = rr.round ?? view.round ?? 1;
  const nextN = view.nextRound ?? roundNo + 1;
  const waiting = !!(view.awaitingNextRound || view.awaitingRound);
  if (finalRound) {
    return `<section class="gbm-panel gbm-next-leader">
      <div class="eyebrow">FINAL ROUND SCORED</div>
      <h3 class="gbm-next-name">Manitto reveal next</h3>
      <p class="gbm-next-why">All ${esc(view.roundsTotal ?? roundNo)} rounds are done — the final scores are being multiplied.</p>
      <div class="gbm-next-wait ${waiting ? 'is-waiting' : ''}">${waiting ? 'Waiting for the host to reveal the final verdict…' : 'Final verdict coming up…'}</div>
    </section>`;
  }
  const name = rr.nextFirstPlayerName || '—';
  const reason = leadReasonText(rr.nextFirstReason);
  return `<section class="gbm-panel gbm-next-leader">
    <div class="eyebrow">ROUND ${esc(nextN)} LEADER</div>
    <h3 class="gbm-next-name">${esc(name)}</h3>
    <p class="gbm-next-why"><b>${esc(name)}</b> leads Round ${esc(nextN)} — ${esc(reason)}.</p>
    <div class="gbm-next-wait ${waiting ? 'is-waiting' : ''}">${waiting ? `Waiting for the host to start Round ${esc(nextN)}…` : `Round ${esc(nextN)} starting…`}</div>
  </section>`;
}

function renderRevealStep() {
  const rr = view.roundReveal;
  if (!rr) {
    return `<section class="gbm-panel gbm-rr-hero">
      <div class="eyebrow">ROUND REVEAL</div>
      <h2 class="gbm-h2">Flipping the table…</h2>
      <p class="gbm-sub">Every card will be revealed in a moment.</p>
    </section>`;
  }
  const roundNo = rr.round ?? view.round ?? 1;
  return `${renderRevealHero(rr, roundNo)}${renderBoardPanel(rr)}${renderRevealRows(rr)}${renderNextLeader(rr)}`;
}

// ---------------------------------------------------------------------------
// Ended — final verdict with Manitto multiplication
// ---------------------------------------------------------------------------

function endRowInfo(p, res) {
  const players = Array.isArray(res.players) ? res.players : [];
  const partner = p?.partnerId ? players.find((x) => x && x.id === p.partnerId) : null;
  const manitto = (res.manitto || []).find((x) => x && x.fromId === p?.id);
  const partnerName = p?.partnerName || partner?.name || manitto?.toName || '—';
  const partnerScore = Number.isFinite(Number(p?.partnerScore))
    ? Number(p.partnerScore)
    : Number.isFinite(Number(partner?.ownScore))
      ? Number(partner.ownScore)
      : 0;
  const ownScore = Number(p?.ownScore) || 0;
  const total = Number.isFinite(Number(p?.total)) ? Number(p.total) : ownScore * partnerScore;
  const points = Number(p?.points ?? res.points?.[p?.id] ?? 0) || 0;
  return { ownScore, partnerName, partnerScore, total, points };
}

function payoutIndexFor(rank, count) {
  const r = Number(rank) || 0;
  if (r === 1) return 0;
  if (r === 2) return 1;
  if (r === 3) return 2;
  if (count >= 4 && r === count - 1) return 3;
  if (count >= 3 && r === count) return 4;
  return 5;
}

function renderEndedReveals(reveals) {
  const list = Array.isArray(reveals) ? reveals.filter(Boolean) : [];
  if (!list.length) return '';
  const blocks = list
    .slice()
    .sort((a, b) => (Number(a.round) || 0) - (Number(b.round) || 0))
    .map((rr) => {
      const slots = Array.isArray(rr.buyersSlot) ? rr.buyersSlot : [];
      const trash = asCards(rr.trash)[0] || null;
      const slotCards = slots.map((c) => (c && !c.hidden ? cardHTML(c, 'sm') : cardBackHTML('sm'))).join('');
      const trashCard = trash && !trash.hidden ? cardHTML(trash, 'sm') : cardBackHTML('sm');
      const board = `<div class="gbm-rev-group"><span class="gbm-rev-lbl">Buyers’ slot</span><span class="gbm-rev-cards">${slotCards}</span></div><div class="gbm-rev-group"><span class="gbm-rev-lbl">Trash</span><span class="gbm-rev-cards">${trashCard}</span></div>`;
      const rows = (rr.scores || [])
        .filter(Boolean)
        .map((s) => {
          const card = revealCardFor(s, rr);
          const m = cardMeta(card);
          return `<div class="gbm-rev-row">
            <span class="gbm-rev-name">${esc(s.name || 'Player')}</span>
            <span class="gbm-rev-card"><i class="gbm-dot" style="--cc:${esc(m.color || '#E6A83A')}" aria-hidden="true"></i>${esc(cardShort(card))}</span>
            <b class="gbm-rev-score ${Number(s.roundScore) > 0 ? 'pos' : Number(s.roundScore) < 0 ? 'neg' : ''}">${esc(prettyDelta(Number(s.roundScore) || 0))}</b>
          </div>`;
        })
        .join('');
      return `<div class="gbm-rev-round">
        <div class="gbm-rev-round-head">
          <b>Round ${esc(rr.round ?? '—')}</b>
          ${rr.nextFirstPlayerName ? `<span class="gbm-rev-lead">Next lead · ${esc(rr.nextFirstPlayerName)}</span>` : ''}
        </div>
        <div class="gbm-rev-board">${board}</div>
        <div class="gbm-rev-rows">${rows}</div>
      </div>`;
    })
    .join('');
  return `<details class="gbm-panel gbm-end-reveals">
    <summary class="gbm-end-reveals-sum">
      <span><span class="eyebrow">ROUND BY ROUND</span><span class="gbm-h3">Every reveal</span></span>
    </summary>
    <div class="gbm-end-reveals-body">${blocks}</div>
  </details>`;
}

function renderEnded() {
  const res = view.result;
  const you = view.you || {};
  const head = renderHead();
  if (!res) {
    return `<div class="gbm-ended">${head}<main class="gbm-end-body"><p class="gbm-sub">Game over.</p></main></div>`;
  }
  const youId = you.id;
  const players = (Array.isArray(res.players) ? res.players : [])
    .filter(Boolean)
    .slice()
    .sort((a, b) => (Number(a.rank) || 99) - (Number(b.rank) || 99));
  const count = players.length;
  const mine = players.find((p) => p.id === youId) || null;
  const winner = players.find((p) => p.rank === 1) || players[0] || null;
  const isWin = !!winner && winner.id === youId;
  const my = mine ? endRowInfo(mine, res) : null;
  const roundsTotal = res.roundsTotal ?? view.roundsTotal ?? 3;

  const bannerTitle = res.headline || `${res.winnerName || winner?.name || 'Winner'} wins`;
  const banner = `<div class="gbm-end-banner ${isWin ? 'is-me' : ''}">
    ${confetti(28)}
    <div class="gbm-end-kicker">GEM BLACK MARKET · FINAL VERDICT · ${esc(roundsTotal)} ROUND${Number(roundsTotal) === 1 ? '' : 'S'}</div>
    <h1>${esc(bannerTitle)}</h1>
    <p>${esc(res.subline || (winner ? `${winner.name} multiplied their own total into the top score.` : ''))}</p>
  </div>`;

  const myCard = mine
    ? `<section class="gbm-panel gbm-end-you ${isWin ? 'is-winner' : ''}">
        <div class="eyebrow">YOUR FINAL SCORE</div>
        <div class="gbm-eq" role="group" aria-label="Your final score: ${esc(fmtSigned(my.ownScore))} times Manitto ${esc(my.partnerName)}'s ${esc(fmtSigned(my.partnerScore))} equals ${esc(fmtSigned(my.total))}">
          <div class="gbm-eq-part"><span>YOUR TOTAL</span><b>${esc(fmtSigned(my.ownScore))}</b></div>
          <span class="gbm-eq-op" aria-hidden="true">×</span>
          <div class="gbm-eq-part is-partner"><span>MANITTO<em>${esc(my.partnerName)}</em></span><b>${esc(fmtSigned(my.partnerScore))}</b></div>
          <span class="gbm-eq-op" aria-hidden="true">=</span>
          <div class="gbm-eq-part is-final"><span>FINAL SCORE</span><b>${esc(fmtSigned(my.total))}</b></div>
        </div>
        <p class="gbm-eq-say">${esc(fmtSigned(my.ownScore))} × Manitto ${esc(my.partnerName)}'s ${esc(fmtSigned(my.partnerScore))} = <b>${esc(fmtSigned(my.total))}</b></p>
        <div class="gbm-end-you-foot">
          <span class="gbm-end-rank">${esc(ordinal(mine.rank))} <small>of ${esc(count)}</small></span>
          <span class="gbm-end-pts ${my.points > 0 ? 'pos' : my.points < 0 ? 'neg' : ''}">${esc(prettyDelta(my.points))} game point${Math.abs(my.points) === 1 ? '' : 's'}</span>
        </div>
        <p class="gbm-end-partner-note">Your secret Manitto was <b>${esc(my.partnerName)}</b> — revealed for the first time.</p>
      </section>`
    : '';

  const rows = players
    .map((p) => {
      const info = endRowInfo(p, res);
      const isYou = p.id === youId;
      const rounds = roundScoreList(p.roundScores);
      const roundChips = rounds.length
        ? `<div class="gbm-end-row-rounds" aria-label="Round scores">${rounds.map((r) => `<span>R${esc(r.round)} <b>${esc(prettyDelta(r.score))}</b></span>`).join('')}</div>`
        : '';
      return `<div class="gbm-end-row ${isYou ? 'is-you' : ''} ${p.rank === 1 ? 'is-champion' : ''}" data-player-id="${esc(p.id)}" data-rank="${esc(p.rank ?? '')}">
        <span class="gbm-end-rank-badge" aria-label="Rank ${esc(p.rank ?? '—')}">${esc(p.rank ?? '—')}</span>
        <div class="gbm-end-row-main">
          <div class="gbm-end-row-top">
            <b class="gbm-end-row-name">${esc(p.name || 'Player')}${p.rank === 1 ? '<span class="gbm-winner-tag">WINNER</span>' : ''}${isYou ? ' <em>you</em>' : ''}</b>
            <span class="gbm-end-row-pts ${info.points > 0 ? 'pos' : info.points < 0 ? 'neg' : ''}">${esc(prettyDelta(info.points))} <small>GAME PTS</small></span>
          </div>
          <div class="gbm-end-row-eq">${esc(fmtSigned(info.ownScore))} × Manitto ${esc(info.partnerName)}'s ${esc(fmtSigned(info.partnerScore))} = <b>${esc(fmtSigned(info.total))}</b></div>
          ${roundChips}
        </div>
      </div>`;
    })
    .join('');

  const rankCard = `<section class="gbm-panel gbm-end-rank-card">
    <div class="gbm-sec-head"><div><div class="eyebrow">FINAL RANKING</div><h3 class="gbm-h3">Own total × Manitto = Final</h3></div></div>
    <div class="gbm-end-rows">${rows || '<p class="gbm-sub">No final standings recorded.</p>'}</div>
  </section>`;

  const manittoRows = (res.manitto || [])
    .filter(Boolean)
    .map((m) => {
      const mineRow = m.fromId === youId || m.toId === youId;
      return `<div class="gbm-manitto-row ${mineRow ? 'is-you' : ''}" data-from-id="${esc(m.fromId)}" data-to-id="${esc(m.toId)}">
        <span class="gbm-m-name">${esc(m.fromName || '—')}</span>
        <span class="gbm-m-arrow" aria-hidden="true">→</span>
        <span class="gbm-m-name">${esc(m.toName || '—')}</span>
        ${m.fromId === youId ? '<em>your Manitto</em>' : m.toId === youId ? '<em>their Manitto</em>' : ''}
      </div>`;
    })
    .join('');
  const manittoCard = `<section class="gbm-panel gbm-manitto">
    <div class="gbm-sec-head"><div><div class="eyebrow">MANITTO REVEAL</div><h3 class="gbm-h3">Secret partners</h3></div></div>
    <div class="gbm-manitto-list">${manittoRows || '<p class="gbm-sub">No Manitto pairs recorded.</p>'}</div>
    <p class="gbm-fine">Each player’s final score = their own total × the own total of the player on the right.</p>
  </section>`;

  const payouts = [
    ['1st place', '+4'],
    ['2nd place', '+2'],
    ['3rd place', '+1'],
    ['Second-last', '−1'],
    ['Last place', '−2'],
    ['Everyone else', '0'],
  ];
  const myPayIdx = mine ? payoutIndexFor(mine.rank, count) : -1;
  const payoutCard = `<section class="gbm-panel gbm-payout">
    <div class="gbm-sec-head"><div><div class="eyebrow">PAYOUT</div><h3 class="gbm-h3">Game-night points</h3></div></div>
    <div class="gbm-pay-grid">${payouts
      .map((p, i) => `<div class="${i === myPayIdx ? 'is-mine' : ''}"><span>${p[0]}</span><b>${p[1]}</b></div>`)
      .join('')}</div>
  </section>`;

  return `<div class="gbm-ended">
    ${head}
    <main class="gbm-end-body">
      ${banner}
      ${myCard}
      ${rankCard}
      ${manittoCard}
      ${payoutCard}
      ${renderEndedReveals(res.roundReveals)}
      <p class="gbm-end-foot">Waiting for the host to return everyone to the session lobby…</p>
    </main>
  </div>`;
}

// ---------------------------------------------------------------------------
// Actions
// ---------------------------------------------------------------------------

function armBusyRelease(token) {
  if (busyTimer) clearTimeout(busyTimer);
  busyTimer = setTimeout(() => {
    busyTimer = null;
    if (root && busy && pendingToken === token) {
      busy = false;
      pendingToken = '';
      render();
    }
  }, 1600);
}

async function submitBid() {
  if (busy || !view || view.step !== 'bid') return;
  const you = view.you || {};
  if (you.bid != null || localBidLocked || you.canBid === false) return;
  const amount = clampBid(bidDraft);
  busy = true;
  render();
  let res;
  try {
    res = await ctx.send({ type: 'bid_order', amount });
  } catch {
    res = { ok: false, error: 'Connection hiccup — try again.' };
  }
  busy = false;
  if (res?.ok) {
    if (view?.phase === 'playing' && view.step === 'bid') localBidLocked = true;
    sfx('playLock');
    vibe(30);
  } else {
    ctx?.toast?.(res?.error || 'That bid was not accepted. Try again.', 'error');
    sfx('playLose');
  }
  render();
}

async function submitSwap() {
  if (busy || !view || view.step !== 'swap' || !view.you?.canSwap || !swapSel) return;
  const action = swapActionFor(swapSel);
  if (!action) return;
  const token = currentToken();
  busy = true;
  pendingToken = token;
  render();
  let res;
  try {
    res = await ctx.send(action);
  } catch {
    res = { ok: false, error: 'Connection hiccup — try again.' };
  }
  if (res?.ok) {
    sfx('playLock');
    vibe(30);
    swapSel = null;
    // Hold "swapping…" until the new turn lands; release shortly if the push lags.
    if (currentToken() === token) armBusyRelease(token);
    else {
      busy = false;
      pendingToken = '';
    }
  } else {
    busy = false;
    pendingToken = '';
    ctx?.toast?.(res?.error || 'That swap was not accepted. Try again.', 'error');
    sfx('playLose');
  }
  render();
}

async function submitPeek(where, index) {
  if (busy || !view || view.step !== 'swap' || view.you?.canPeek === false) return;
  const action = where === 'trash' ? { type: 'peek', where: 'trash' } : { type: 'peek', where: 'slot', index: Number(index) || 0 };
  busy = true;
  render();
  let res;
  try {
    res = await ctx.send(action);
  } catch {
    res = { ok: false, error: 'Connection hiccup — try again.' };
  }
  busy = false;
  if (res?.ok) {
    sfx('playSelect');
    vibe(12);
  } else {
    ctx?.toast?.(res?.error || 'That peek was not accepted.', 'error');
    sfx('playLose');
  }
  render();
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

function bindCommon() {
  root.querySelectorAll('[data-gbm-rules]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx('playTap');
      showRules();
    });
  });
}

function bindDealing() {
  bindCommon();
  const btn = root.querySelector('#gbm-draw-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      sfx('playTap');
      vibe(20);
      let res;
      try {
        res = await ctx.draw();
      } catch {
        res = { ok: false, error: 'Could not draw your number. Try again.' };
      }
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Could not draw your number. Try again.', 'error');
        render();
      } else {
        sfx('playDraw');
        vibe(20);
      }
    });
  }
}

function bindBid() {
  root.querySelectorAll('[data-gbm-bid-dec]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      const next = clampBid(bidDraft - 1);
      if (next === bidDraft) return;
      bidDraft = next;
      sfx('playSelect');
      vibe(6);
      render();
    });
  });
  root.querySelectorAll('[data-gbm-bid-inc]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      const next = clampBid(bidDraft + 1);
      if (next === bidDraft) return;
      bidDraft = next;
      sfx('playSelect');
      vibe(6);
      render();
    });
  });
  root.querySelectorAll('[data-gbm-bid-amount]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      const next = clampBid(Number(btn.dataset.gbmBidAmount));
      if (next === bidDraft) return;
      bidDraft = next;
      sfx('playSelect');
      vibe(6);
      render();
    });
  });
  const confirm = root.querySelector('#gbm-bid-confirm');
  if (confirm) confirm.addEventListener('click', () => submitBid());
}

function bindSwap() {
  root.querySelectorAll('[data-gbm-toggle-card-veil]').forEach((btn) => {
    btn.addEventListener('click', () => {
      cardVeiled = !cardVeiled;
      sfx('playTap');
      render();
    });
  });

  root.querySelectorAll('[data-gbm-toggle-peeks-veil]').forEach((btn) => {
    btn.addEventListener('click', () => {
      peeksVeiled = !peeksVeiled;
      sfx('playTap');
      render();
    });
  });

  root.querySelectorAll('[data-gbm-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || btn.disabled) return;
      const tab = btn.dataset.gbmTab;
      if (tab !== 'players' && tab !== 'slot' && tab !== 'trash') return;
      if (isBomb(view?.you?.card) && tab !== 'players') return;
      if (swapTab === tab) return;
      swapTab = tab;
      // A selection from another tab would leave the confirm label out of sync
      // with what is on screen — drop it when it doesn't belong to this tab.
      const kind = tab === 'players' ? 'player' : tab;
      if (swapSel && swapSel.kind !== kind) swapSel = null;
      sfx('playTap');
      vibe(6);
      render();
    });
  });

  root.querySelectorAll('[data-gbm-target]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || !view?.you?.canSwap) return;
      const kind = btn.dataset.gbmTarget;
      const you = view.you || {};
      let sel = null;
      if (kind === 'player') {
        const id = btn.dataset.playerId;
        const p = (view.players || []).find((x) => x && x.id === id);
        if (!p || p.id === you.id) return;
        sel = { kind: 'player', playerId: id, name: p.name };
      } else if (kind === 'slot') {
        if (isBomb(you.card)) return;
        const index = Number(btn.dataset.slotIndex) || 0;
        if (index < 0 || index >= slotList().length) return;
        sel = { kind: 'slot', index };
      } else if (kind === 'trash') {
        if (isBomb(you.card)) return;
        sel = { kind: 'trash' };
      }
      if (!sel) return;
      const same =
        swapSel &&
        swapSel.kind === sel.kind &&
        (sel.kind === 'player' ? swapSel.playerId === sel.playerId : sel.kind === 'slot' ? swapSel.index === sel.index : true);
      swapSel = same ? null : sel;
      sfx('playSelect');
      vibe(8);
      render();
    });
  });

  const confirm = root.querySelector('#gbm-swap-confirm');
  if (confirm) confirm.addEventListener('click', () => submitSwap());

  root.querySelectorAll('[data-gbm-peek]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (btn.disabled) return;
      const where = btn.dataset.gbmPeek === 'trash' ? 'trash' : 'slot';
      submitPeek(where, Number(btn.dataset.peekIndex) || 0);
    });
  });
}

function bindPlaying() {
  bindCommon();
  if (view.step === 'bid') bindBid();
  else if (view.step === 'swap') bindSwap();
}

// ---------------------------------------------------------------------------
// Rules overlay + briefing export
// ---------------------------------------------------------------------------

function showRules() {
  closeRulesOverlay();
  rulesPrevFocus = document.activeElement;
  const peekCost = view?.peekCost ?? view?.you?.peekCost ?? 1;
  rulesOverlayEl = document.createElement('div');
  rulesOverlayEl.className = 'gbm-rules-overlay';
  rulesOverlayEl.innerHTML = `
    <div class="gbm-rules-panel" role="dialog" aria-modal="true" aria-label="Gem Black Market rules">
      <header class="gbm-rules-head">
        <div><div class="eyebrow">GEM BLACK MARKET</div><h2>Rules &amp; how to play</h2></div>
        <button type="button" class="gbm-icon-btn" data-close-gbm-rules="1" aria-label="Close rules">✕</button>
      </header>
      <div class="gbm-rules-scroll">${renderRulesHTML({ peekCost })}</div>
    </div>`;
  document.body.appendChild(rulesOverlayEl);
  rulesOverlayEl.addEventListener('click', (e) => {
    if (e.target === rulesOverlayEl || e.target.closest('[data-close-gbm-rules]')) closeRulesOverlay();
  });
  // Esc closes; Tab stays inside the sheet (close button + section summaries).
  rulesKeyHandler = (e) => {
    if (!rulesOverlayEl) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeRulesOverlay();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...rulesOverlayEl.querySelectorAll('button, summary, [href], [tabindex]:not([tabindex="-1"])')].filter(
      (el) => !el.disabled && el.offsetParent !== null,
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !rulesOverlayEl.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !rulesOverlayEl.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };
  document.addEventListener('keydown', rulesKeyHandler, true);
  const closeBtn = rulesOverlayEl.querySelector('[data-close-gbm-rules]');
  if (closeBtn) {
    try {
      closeBtn.focus({ preventScroll: true });
    } catch {}
  }
}

function closeRulesOverlay() {
  if (rulesKeyHandler) {
    document.removeEventListener('keydown', rulesKeyHandler, true);
    rulesKeyHandler = null;
  }
  if (rulesOverlayEl) {
    rulesOverlayEl.remove();
    rulesOverlayEl = null;
  }
  document.querySelectorAll('.gbm-rules-overlay').forEach((el) => el.remove());
  const prev = rulesPrevFocus;
  rulesPrevFocus = null;
  if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
    try {
      prev.focus({ preventScroll: true });
    } catch {}
  }
}

// Full rules HTML for the phone pre-game briefing screen (shell passes { playersCount }).
export function briefingHTML(opts = {}) {
  return renderRulesHTML(opts || {});
}

export default {
  mount,
  update,
  unmount,
  closeOverlays,
  showRules,
};
