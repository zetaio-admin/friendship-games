// Rules Race — TV screen UI ("Midnight Studio").
// Public info only: the draw, a serpentine tile board with tokens, the
// persistent public GROUP RULE card, dice panel, finish rail, a public ticker
// and the final ranking (where personal rules are revealed).
import {
  tvSlides, dieFaceHTML, faceLabel, categoryMeta, eventTicker, RACER_ICON, ICONS,
} from './content.js';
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
let skeletonKey = '';
let tokenLayer = null;
let tokenEls = new Map();
let tileEls = new Map();
let firstLayout = true;
let layoutRaf = null;

let eventsInit = false;
let lastEventId = 0;
let revealOpen = false;
let revealWaitResolve = null;
let revealWaitTimer = null;
// Sequential action presenter: server views are the target state, while
// `shownView` is replayed event-by-event so every roll shows first and each
// consequence lands one at a time before the next player acts.
let liveView = null;
let shownView = null;
let pendingEndView = null;
let presentQueue = [];
let presenting = false;
let callout = null;

let rulesOpen = false;
let rulesIndex = 0;
let tickTimer = null;
let keyHandler = null;
let unlockHandler = null;
let resizeHandler = null;

let prevPositions = new Map();
let rollPulse = null;
let rollPulseTimer = null;
let finishingPlayerId = null;
let finishingTimer = null;
let lastBeatKey = '';
let lastSoundRoll = '';
let resultShownFor = '';

const TOKEN_COLORS = ['spot', 'sky', 'mint', 'lime', 'flame'];

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c.sound;
  resetAll();
  root.innerHTML = `
    <div class="rr-tv-stage" id="rr-tv-stage"></div>
    <div class="tv-reveal rr-tv-reveal" id="rr-tv-reveal" aria-live="polite"></div>
    <div class="tv-rules-overlay rr-tv-rules" id="rr-tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-rr-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-rr-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-rr-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
      <button type="button" data-fg-reconnect title="Reconnect and load the latest state" aria-label="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span></button>
    </div>
    <div class="tv-sound-hint" id="rr-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#rr-tv-stage');
  revealEl = root.querySelector('#rr-tv-reveal');
  rulesEl = root.querySelector('#rr-tv-rules');
  hintEl = root.querySelector('#rr-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);
  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);
  resizeHandler = () => {
    if (payload) positionTokens();
  };
  window.addEventListener('resize', resizeHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rr-btn]');
    if (!btn) return;
    const action = btn.dataset.rrBtn;
    if (sound?.ctx) sound.playClick?.();
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
  });

  revealEl.addEventListener('click', () => {
    if (revealWaitResolve) revealWaitResolve();
  });

  unlockHandler = () => {
    sound?.unlock?.();
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound?.ctx) {
    sound.unlock?.();
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetAll() {
  payload = null;
  skew = 0;
  phase = null;
  skeletonKey = '';
  tokenLayer = null;
  tokenEls = new Map();
  tileEls = new Map();
  firstLayout = true;
  eventsInit = false;
  lastEventId = 0;
  liveView = null;
  shownView = null;
  pendingEndView = null;
  presentQueue = [];
  presenting = false;
  callout = null;
  revealOpen = false;
  if (revealWaitResolve) revealWaitResolve();
  revealWaitResolve = null;
  if (revealWaitTimer) clearTimeout(revealWaitTimer);
  revealWaitTimer = null;
  rulesOpen = false;
  rulesIndex = 0;
  prevPositions = new Map();
  rollPulse = null;
  if (rollPulseTimer) clearTimeout(rollPulseTimer);
  rollPulseTimer = null;
  finishingPlayerId = null;
  if (finishingTimer) clearTimeout(finishingTimer);
  finishingTimer = null;
  lastBeatKey = '';
  lastSoundRoll = '';
  resultShownFor = '';
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  keyHandler = null;
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  unlockHandler = null;
  if (resizeHandler) window.removeEventListener('resize', resizeHandler);
  resizeHandler = null;
  if (layoutRaf) cancelAnimationFrame(layoutRaf);
  layoutRaf = null;
  if (rollPulseTimer) clearTimeout(rollPulseTimer);
  rollPulseTimer = null;
  if (finishingTimer) clearTimeout(finishingTimer);
  finishingTimer = null;
  if (revealWaitTimer) clearTimeout(revealWaitTimer);
  revealWaitTimer = null;
  cancelReveal();
  if (sound) sound.scene('none');
  root = null;
  stageEl = null;
  revealEl = null;
  rulesEl = null;
  hintEl = null;
  cornerEl = null;
  tokenLayer = null;
  tokenEls = new Map();
  tileEls = new Map();
  ctx = null;
  sound = null;
  payload = null;
}

// ---------------------------------------------------------------------------
// State updates
// ---------------------------------------------------------------------------

function cloneView(v) {
  if (!v) return null;
  try {
    return JSON.parse(JSON.stringify(v));
  } catch {
    return v;
  }
}

function takeFreshEvents(view) {
  const events = view?.events || [];
  const fresh = events.filter((e) => e.id > lastEventId);
  if (fresh.length) lastEventId = Math.max(...fresh.map((e) => e.id));
  return fresh;
}

function enterEnded(view, room) {
  const res = view?.result;
  const key = `${room?.code || ''}:${res?.endedAt || res?.round || 'ended'}`;
  if (phase !== 'ended' || resultShownFor !== key) {
    clearPresentation();
    closeRules();
    phase = 'ended';
    liveView = view;
    shownView = null;
    if (res) {
      renderResult(res, view);
      if (resultShownFor !== key) {
        resultShownFor = key;
        sound?.playCelebrate?.();
      }
    }
  }
}

function update(p) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(p?.serverNow) ? p.serverNow - Date.now() : 0;
  const room = p?.room;
  const view = p?.view;
  if (!room || !view) return;

  if (room.phase === 'dealing' || view.phase === 'dealing') {
    if (phase !== 'dealing') {
      clearPresentation();
      rulesOpen = false;
    }
    phase = 'dealing';
    liveView = null;
    shownView = null;
    skeletonKey = '';
    tokenEls = new Map();
    tileEls = new Map();
    tokenLayer = null;
    renderDeal(room, view);
    return;
  }

  if (phase !== 'playing') {
    if (view.phase === 'ended' || room.phase === 'ended') {
      enterEnded(view, room);
      return;
    }
    const fromDeal = phase === 'dealing';
    closeRules();
    clearPresentation();
    phase = 'playing';
    eventsInit = true;
    lastEventId = (view.events || []).reduce((m, e) => Math.max(m, e.id), 0);
    lastSoundRoll = '';
    resultShownFor = '';
    liveView = view;
    shownView = cloneView(view);
    if (fromDeal) sound?.playRoundStart?.();
    renderGame(shownView);
    scheduleLayout();
    return;
  }

  // Race ended.
  if (view.phase === 'ended' || room.phase === 'ended') {
    takeFreshEvents(view);
    enterEnded(view, room);
    return;
  }

  const fresh = takeFreshEvents(view);
  liveView = view;
  shownView = view;
  callout = null;

  // Trigger audio + finish/group-rule dramatic beats without stalling server-timed resolution.
  const res = view.step === 'resolving' ? view.resolving : null;
  const beatKey = res ? `${res.id}:${res.beatSeq}` : '';
  if (res && beatKey !== lastBeatKey) {
    lastBeatKey = beatKey;
    if (res.kind === 'roll') {
      rollPulse = { at: Date.now(), key: beatKey };
      if (typeof sound?.playDiceRoll === 'function') sound.playDiceRoll(res.roll?.face);
      else sound?.playDraw?.();
      if (res.roll?.outcome === 'imprisoned') {
        setTimeout(() => {
          if (typeof sound?.playSabotage === 'function') sound.playSabotage();
          else sound?.playStinger?.(false);
        }, 280);
      } else if (res.roll?.outcome === 'escaped' || res.roll?.outcome === 'finished' || res.roll?.outcome === 'ticket_escaped') {
        setTimeout(() => sound?.playCheckpoint?.(), 260);
      }
    } else if (res.kind === 'group' || res.kind === 'meta_group') {
      if (res.deltaTone === 'crimson') {
        if (typeof sound?.playSabotage === 'function') sound.playSabotage();
        else sound?.playStinger?.(false);
      } else if (typeof sound?.playGavel === 'function') {
        sound.playGavel();
      } else {
        sound?.playAlert?.();
      }
    } else if (res.kind === 'personal') {
      if (res.overriddenByGroup) {
        if (typeof sound?.playGavel === 'function') sound.playGavel();
        else sound?.playStinger?.(false);
      } else if (res.deltaTone === 'crimson') {
        if (typeof sound?.playSabotage === 'function') sound.playSabotage();
        else sound?.playAlert?.();
      } else {
        sound?.playAlert?.();
      }
    }
  } else if (!res) {
    lastBeatKey = '';
  }

  for (const ev of fresh) {
    if (ev.type === 'race_started') sound?.playRoundStart?.();
    else if (ev.type === 'rule_change_opened') sound?.playAlert?.();
    else if (ev.type === 'rule_change_closed') sound?.playStinger?.(true);
    else if (ev.type === 'office_landed') {
      if (typeof sound?.playGavel === 'function') sound.playGavel();
      else sound?.playAlert?.();
    } else if (ev.type === 'player_finished') {
      sound?.playCheckpoint?.();
      finishingPlayerId = ev.playerId || null;
      if (finishingTimer) clearTimeout(finishingTimer);
      finishingTimer = setTimeout(() => {
        finishingPlayerId = null;
        if (shownView) {
          renderGame(shownView);
          scheduleLayout();
        }
      }, 900);
    } else if (ev.type === 'group_rule_changed') {
      sound?.playStageSlam?.();
      if (typeof sound?.playGavel === 'function') sound.playGavel();
      else sound?.playAlert?.();
      showReveal(groupRuleRevealHTML(view, ev), 'spot', true);
      waitReveal(2400).then(() => {
        hideReveal();
      });
    }
  }

  renderGame(shownView);
  scheduleLayout();
}

// ---------------------------------------------------------------------------
// Sequential action presenter (roll first → consequences one by one → next action)
// ---------------------------------------------------------------------------

function findViewPlayer(v, id) {
  return (v?.players || []).find((p) => p.id === id) || null;
}

/**
 * Rules Race has two clocks: the host-started full ROUND and each racer's TURN
 * inside it. Views carry explicit roundNumber/nextRound/turnNumber/turnTotal
 * fields; this fills them in for replayed event views as well.
 */
function viewRoundMeta(v) {
  if (!v) return { roundNumber: 1, nextRound: 1, turnNumber: 0, turnTotal: 0 };
  const step = v.step;
  let roundNumber = Number.isFinite(v.roundNumber) ? v.roundNumber : null;
  let nextRound = Number.isFinite(v.nextRound) ? v.nextRound : null;
  if (roundNumber == null) {
    if (step === 'change') roundNumber = Math.max(1, v.changeAfterRound ?? v.raceRound ?? 1);
    else if (step === 'wait') roundNumber = Math.max(1, (v.awaitingRound ?? 2) - 1);
    else if (step === 'prep') roundNumber = 1;
    else roundNumber = Math.max(1, v.raceRound || 1);
  }
  if (nextRound == null) {
    if (step === 'wait' && v.awaitingRound != null) nextRound = v.awaitingRound;
    else if (step === 'change') nextRound = roundNumber + 1;
    else nextRound = roundNumber;
  }
  const turnNumber = Number.isFinite(v.turnNumber) ? v.turnNumber : 0;
  const turnTotal = Number.isFinite(v.turnTotal) ? v.turnTotal : 0;
  return { roundNumber, nextRound, turnNumber, turnTotal };
}

function applyEventToView(v, ev) {
  if (!v) return;
  if (!Array.isArray(v.events)) v.events = [];
  v.events.push(ev);
  switch (ev.type) {
    case 'prep_started':
      v.step = 'prep';
      v.round = 1;
      v.raceRound = 1;
      v.roundNumber = 1;
      v.nextRound = 1;
      v.turnNumber = 0;
      v.turnTotal = 0;
      break;
    case 'rule_picked': {
      const p = findViewPlayer(v, ev.playerId);
      if (p) p.hasPicked = true;
      break;
    }
    case 'race_started':
      v.step = 'turn';
      v.round = 1;
      v.raceRound = 1;
      v.roundNumber = 1;
      v.nextRound = 1;
      v.turnNumber = 1;
      v.turnTotal = (ev.turnOrder || []).length || 0;
      v.awaitingNextRound = false;
      v.awaitingRound = null;
      break;
    case 'turn_started': {
      v.step = 'turn';
      v.round = ev.round ?? v.round;
      if (ev.raceRound != null) v.raceRound = ev.raceRound;
      v.roundNumber = Math.max(1, ev.raceRound ?? v.raceRound ?? 1);
      v.nextRound = v.roundNumber;
      if (ev.turnNumber != null) v.turnNumber = ev.turnNumber;
      if (ev.turnTotal != null) v.turnTotal = ev.turnTotal;
      v.currentPlayerId = ev.playerId;
      v.currentPlayerName = ev.playerName;
      v.pending = null;
      v.awaitingNextRound = false;
      v.awaitingRound = null;
      for (const p of v.players || []) p.isCurrent = p.id === ev.playerId;
      break;
    }
    case 'turn_skipped': {
      const p = findViewPlayer(v, ev.playerId);
      if (p) p.skipTurns = Math.max(0, Number.isFinite(ev.turnsLeft) ? ev.turnsLeft : (Number(p.skipTurns) || 1) - 1);
      v.round = ev.round ?? v.round;
      if (ev.raceRound != null) v.raceRound = ev.raceRound;
      v.roundNumber = Math.max(1, ev.raceRound ?? v.raceRound ?? 1);
      v.nextRound = v.roundNumber;
      if (ev.turnNumber != null) v.turnNumber = ev.turnNumber;
      if (ev.turnTotal != null) v.turnTotal = ev.turnTotal;
      break;
    }
    case 'roll': {
      v.lastRoll = {
        playerId: ev.playerId,
        playerName: ev.playerName,
        face: ev.face,
        extra: !!ev.extra,
        round: ev.round ?? v.round,
      };
      break;
    }
    case 'rule_fired': {
      if (ev.kind === 'personal') {
        const p = findViewPlayer(v, ev.ownerId);
        if (p) p.ruleFiredCount = (Number(p.ruleFiredCount) || 0) + 1;
      }
      break;
    }
    case 'die_move':
    case 'rule_move':
    case 'rule_retreat': {
      const p = findViewPlayer(v, ev.playerId);
      if (p && Number.isFinite(ev.to)) p.pos = ev.to;
      break;
    }
    case 'player_imprisoned': {
      const p = findViewPlayer(v, ev.playerId);
      if (p) p.inPrison = true;
      break;
    }
    case 'prison_escape':
    case 'prison_blocked': {
      const p = findViewPlayer(v, ev.playerId);
      if (p) p.inPrison = false;
      break;
    }
    case 'ticket_gained': {
      const amt = Number(ev.amount) || 0;
      if (ev.playerId) {
        const p = findViewPlayer(v, ev.playerId);
        if (p) p.tickets = (Number(p.tickets) || 0) + amt;
      } else if (ev.reason === 'others') {
        for (const p of v.players || []) {
          if (!p.finished && p.id !== ev.targetId) p.tickets = (Number(p.tickets) || 0) + amt;
        }
      }
      break;
    }
    case 'tickets_lost': {
      const p = findViewPlayer(v, ev.playerId);
      if (p) p.tickets = Math.max(0, (Number(p.tickets) || 0) - (Number(ev.amount) || 0));
      break;
    }
    case 'ticket_stolen': {
      const from = findViewPlayer(v, ev.fromId);
      const to = findViewPlayer(v, ev.toId);
      const amt = Number(ev.amount) || 0;
      if (from) from.tickets = Math.max(0, (Number(from.tickets) || 0) - amt);
      if (to) to.tickets = (Number(to.tickets) || 0) + amt;
      break;
    }
    case 'turn_skip_set': {
      const p = findViewPlayer(v, ev.playerId);
      if (p) p.skipTurns = Number.isFinite(ev.turns) ? ev.turns : (Number(p.skipTurns) || 0) + (Number(ev.amount) || 1);
      break;
    }
    case 'office_landed': {
      v.step = 'office';
      v.currentPlayerId = ev.playerId;
      v.currentPlayerName = ev.playerName;
      v.pending = { type: 'office', playerId: ev.playerId, playerName: ev.playerName, tile: ev.tile };
      for (const p of v.players || []) p.isCurrent = p.id === ev.playerId;
      break;
    }
    case 'office_resolved':
      v.pending = null;
      break;
    case 'group_rule_changed': {
      v.groupRule = {
        id: ev.ruleId,
        text: ev.ruleText,
        category: ev.category,
        ...(ev.built ? { built: true } : {}),
      };
      break;
    }
    case 'player_finished': {
      const p = findViewPlayer(v, ev.playerId);
      if (p) {
        p.finished = true;
        p.inPrison = false;
        p.pos = Number.isFinite(ev.to) ? ev.to : v.trackLength;
        p.finishOrder = ev.place ?? p.finishOrder;
      }
      if (!Array.isArray(v.finishOrder)) v.finishOrder = [];
      if (ev.playerId && !v.finishOrder.includes(ev.playerId)) v.finishOrder.push(ev.playerId);
      break;
    }
    case 'round_completed':
      v.step = 'wait';
      v.awaitingNextRound = true;
      v.awaitingRound = ev.nextRound;
      v.roundNumber = Math.max(1, ev.round ?? (ev.nextRound || 2) - 1);
      v.nextRound = ev.nextRound ?? v.roundNumber + 1;
      v.turnNumber = 0;
      v.turnTotal = 0;
      v.pending = null;
      break;
    case 'rule_change_opened':
      v.step = 'change';
      v.changeAfterRound = ev.afterRound;
      if (ev.raceRound != null) v.raceRound = ev.raceRound;
      v.roundNumber = Math.max(1, ev.afterRound ?? v.raceRound ?? 1);
      v.nextRound = v.roundNumber + 1;
      v.turnNumber = 0;
      v.turnTotal = 0;
      v.awaitingNextRound = false;
      v.awaitingRound = null;
      v.pending = null;
      break;
    case 'rule_change_closed':
      v.changeAfterRound = null;
      if (ev.raceRound != null) v.raceRound = ev.raceRound;
      if (ev.afterRound != null) {
        v.roundNumber = Math.max(1, ev.afterRound);
        v.nextRound = Math.max(1, ev.afterRound + 1);
      }
      v.turnNumber = 0;
      v.turnTotal = 0;
      break;
    default:
      break;
  }
}

function finishRevealHTML(v, ev) {
  const rolls = (v.events || []).filter((e) => e.type === 'roll' && e.playerId === ev.playerId);
  const rollEv = rolls[rolls.length - 1] || null;
  const face = rollEv?.face ?? (v.lastRoll?.playerId === ev.playerId ? v.lastRoll.face : null);
  let fromTile = Number.isFinite(ev.from) ? ev.from : null;
  let toTile = Number.isFinite(ev.to) ? ev.to : v.trackLength;
  if (fromTile == null) {
    for (let i = (v.events || []).length - 1; i >= 0; i--) {
      const e = v.events[i];
      if (e === ev) continue;
      if ((e.type === 'die_move' || e.type === 'rule_move') && e.playerId === ev.playerId) {
        fromTile = e.from;
        toTile = e.to;
        break;
      }
    }
  }
  const faceLine = face != null ? `Rolled <b>${esc(faceLabel(face))}</b>${rollEv?.extra ? ' <em>· bonus roll</em>' : ''}` : '';
  const tileLine = fromTile != null ? `from tile ${esc(fromTile)} → FINISH (tile ${esc(toTile)})` : `reached FINISH (tile ${esc(toTile)})`;
  const extra =
    face != null || fromTile != null
      ? `<div class="rr-finish-roll">
          ${face != null ? `<div class="rr-finish-die">${dieFaceHTML(face)}</div>` : ''}
          <div class="rr-finish-what">
            ${faceLine ? `<span class="rr-finish-face">${faceLine}</span>` : ''}
            <span class="rr-finish-tile">${tileLine}</span>
          </div>
        </div>`
      : '';
  const remaining = (v.players || []).filter((p) => !p.finished).length;
  return bigReveal({
    tone: 'mint',
    kicker: 'FINISH LINE',
    title: `${String(ev.playerName || '').toUpperCase()} FINISHES`,
    tag: `PLACE ${ev.place}`,
    extra,
    sub: remaining > 0 ? `${remaining} racer${remaining === 1 ? '' : 's'} still on the track.` : 'That is everyone — the race is over!',
  });
}

function groupRuleRevealHTML(v, ev) {
  return bigReveal({
    tone: 'spot',
    kicker: 'NEW GROUP RULE · APPLIES TO EVERYONE',
    title: 'THE GROUP RULE HAS CHANGED',
    extra: `<div class="rr-shout-rule">“${esc(ev.ruleText)}”</div>`,
    sub: `Set by ${ev.byName} · in force for every player from the next roll`,
    fx: 'shake',
  });
}

function ensurePresenter() {
  if (presenting) return;
  presenting = true;
  runPresenter()
    .catch((err) => console.error('[rr-tv] presenter', err))
    .finally(() => {
      presenting = false;
    });
}

async function runPresenter() {
  while (root && phase === 'playing') {
    if (!presentQueue.length) {
      if (pendingEndView) {
        const endView = pendingEndView;
        pendingEndView = null;
        enterEnded(endView, payload?.room || {});
        return;
      }
      if (liveView) {
        shownView = liveView;
        callout = null;
        renderGame(shownView);
        scheduleLayout();
      }
      return;
    }
    const ev = presentQueue.shift();
    if (!shownView) shownView = cloneView(liveView);
    await presentEvent(shownView, ev);
  }
}

async function presentEvent(v, ev) {
  // Scale the pacing by how many future base rolls are already waiting in the
  // queue. Normal play (humans) has none, so every step plays at full speed;
  // when actions pile up (fast test-bench / QA runs) the sequence compresses
  // while still showing roll → consequences → next action in order.
  const queuedActions = presentQueue.filter((e) => e.type === 'roll' && !e.extra).length;
  const scale = queuedActions >= 4 ? 0.08 : queuedActions >= 2 ? 0.25 : queuedActions === 1 ? 0.55 : 1;
  const hold = (ms) => waitReveal(Math.max(45, Math.round(ms * scale)));
  const line = eventTicker(ev);
  if (line) callout = line;
  applyEventToView(v, ev);

  if (ev.type === 'roll') {
    rollPulse = { at: Date.now(), key: `${ev.id}:${ev.playerId}:${ev.face}:${ev.extra ? 1 : 0}` };
    if (typeof sound?.playDiceRoll === 'function') sound.playDiceRoll(ev.face);
    else sound?.playDraw?.();
  } else if (ev.type === 'player_imprisoned') {
    if (typeof sound?.playSabotage === 'function') sound.playSabotage();
    else sound?.playStinger?.(false);
  } else if (ev.type === 'prison_escape' || ev.type === 'player_finished') {
    sound?.playCheckpoint?.();
  } else if (ev.type === 'office_landed') {
    if (typeof sound?.playGavel === 'function') sound.playGavel();
    else sound?.playAlert?.();
  } else if (ev.type === 'race_started') {
    sound?.playRoundStart?.();
  } else if (ev.type === 'rule_change_opened') {
    sound?.playAlert?.();
  } else if (ev.type === 'rule_change_closed' || ev.type === 'round_completed') {
    sound?.playStinger?.(true);
  }

  renderGame(v);
  scheduleLayout();

  if (ev.type === 'roll') {
    await hold(800);
    rollPulse = null;
    return;
  }
  if (ev.type === 'group_rule_changed') {
    sound?.playStageSlam?.();
    if (typeof sound?.playGavel === 'function') sound.playGavel();
    else sound?.playAlert?.();
    const ms = Math.max(650, Math.round(2600 * Math.max(scale, 0.3)));
    showReveal(groupRuleRevealHTML(v, ev), 'spot', true);
    await waitReveal(ms);
    hideReveal();
    renderGame(v);
    scheduleLayout();
    return;
  }
  if (ev.type === 'player_finished') {
    // Action First, Drama Second: keep the arriving token visible on the Finish
    // tile with a ~420ms Signal Green pulse before firing the Finish Line card.
    finishingPlayerId = ev.playerId || null;
    renderGame(v);
    scheduleLayout();
    await hold(420);
    finishingPlayerId = null;
    renderGame(v);
    scheduleLayout();
    const ms = Math.max(520, Math.round(1300 * Math.max(scale, 0.3)));
    showReveal(finishRevealHTML(v, ev), 'mint', false);
    await waitReveal(ms);
    hideReveal();
    renderGame(v);
    scheduleLayout();
    return;
  }
  switch (ev.type) {
    case 'turn_started':
      await hold(140);
      return;
    case 'die_move':
      await hold(550);
      return;
    case 'rule_move':
    case 'rule_retreat':
      await hold(600);
      return;
    case 'player_imprisoned':
    case 'prison_blocked':
    case 'turn_skipped':
      await hold(480);
      return;
    case 'prison_escape':
    case 'office_landed':
      await hold(500);
      return;
    case 'office_resolved':
    case 'tickets_lost':
    case 'ticket_stolen':
    case 'turn_skip_set':
    case 'rule_fired':
      await hold(380);
      return;
    case 'ticket_gained':
      await hold(340);
      return;
    case 'race_started':
      await hold(280);
      return;
    case 'rule_change_opened':
    case 'rule_change_closed':
    case 'round_completed':
      await hold(280);
      return;
    default:
      await hold(90);
  }
}

function showReveal(html, tone, loud = false) {
  if (!revealEl) return;
  revealOpen = true;
  revealEl.dataset.tone = tone || '';
  revealEl.className = `tv-reveal rr-tv-reveal show${tone ? ` tone-${tone}` : ''}${loud ? ' is-loud' : ''}`;
  revealEl.innerHTML = `<div class="rv-wrap">${html}<div class="rv-skip">Tap or press Space to continue</div></div>`;
}

function hideReveal() {
  revealOpen = false;
  if (!revealEl) return;
  revealEl.className = 'tv-reveal rr-tv-reveal';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = '';
}

function waitReveal(ms) {
  return new Promise((resolve) => {
    const done = () => {
      if (revealWaitTimer) clearTimeout(revealWaitTimer);
      revealWaitTimer = null;
      if (revealWaitResolve === done) revealWaitResolve = null;
      resolve();
    };
    revealWaitResolve = done;
    revealWaitTimer = setTimeout(done, ms);
  });
}

function cancelReveal() {
  if (revealWaitResolve) revealWaitResolve();
  revealWaitResolve = null;
  if (revealWaitTimer) clearTimeout(revealWaitTimer);
  revealWaitTimer = null;
}

function clearPresentation() {
  presentQueue = [];
  pendingEndView = null;
  callout = null;
  finishingPlayerId = null;
  cancelReveal();
  hideReveal();
}

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

function renderDeal(room, view) {
  if (!stageEl) return;
  stageEl.className = 'rr-tv-stage is-deal';
  const players = room.players || [];
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  const waitingOn = players.filter((p) => !p.drawn).map((p) => p.name);
  // Balanced card rows: 8 → 4×2, 10 → 5×2, 12 → 6×2 (never an orphan card).
  const dealCols = total <= 8 ? 4 : total <= 10 ? 5 : 6;
  stageEl.innerHTML = `
    <div class="rr-deal-tv">
      <header class="rr-deal-head">
        <div class="rr-deal-bug"><span class="rr-stage-chip">STAGE 1 OF 4</span><span class="rr-step-chip">THE DRAW</span></div>
        <h1 class="rr-deal-title">DRAW YOUR <em>RACER</em></h1>
        <p class="rr-deal-sub">Tap the card on your phone. Your racer number is your tiebreak — the personal-rule draft starts once everyone has drawn.</p>
      </header>
      <div class="rr-deal-grid" style="--rr-deal-cols:${dealCols}">
        ${players
          .map(
            (p) => `<div class="rr-dt-card ${p.drawn ? 'drawn' : ''}">
              <div class="rr-dt-back">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 42, animated: true, decorative: true })}</div>
              <div class="rr-dt-name">${esc(p.name)}</div>
              <div class="rr-dt-status">${p.drawn ? 'DRAWN' : 'DRAWING…'}</div>
            </div>`,
          )
          .join('')}
      </div>
      <div class="rr-deal-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL DRAWN — WAITING FOR THE HOST TO BEGIN' : `STILL TO DRAW: ${esc(waitingOn.join(' · '))}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Playing screen — board, tokens, dice, rail
// ---------------------------------------------------------------------------

function ensureSkeleton(view) {
  const key = `${view.trackLength}:${view.offices.join(',')}:${(view.players || []).map((p) => `${p.id}:${p.name}`).join(',')}`;
  if (skeletonKey === key && stageEl.querySelector('.rr-tv-grid')) return false;
  skeletonKey = key;
  tokenEls = new Map();
  tileEls = new Map();
  firstLayout = true;
  stageEl.className = 'rr-tv-stage is-game';
  stageEl.innerHTML = `
    <header class="rr-tv-top">
      <div class="rr-tv-brand">
        <span class="rr-brand-mark" aria-hidden="true">${RACER_ICON}</span>
        <div><div class="rr-brand-kicker">WHISOO · RULES RACE</div><div class="rr-brand-title">RULES RACE</div></div>
      </div>
      <div class="rr-tv-chips">
        <span class="rr-chip rr-chip-round" id="rr-round-chip">ROUND 1</span>
        <span class="rr-chip rr-chip-turn" id="rr-turn-chip">TURN 1/8</span>
        <span class="rr-chip rr-chip-clock" id="rr-clock" ${timerAttrs(view.timer, view.roundMs, skew)}>--:--</span>
        <span class="rr-chip rr-chip-fin" id="rr-fin-chip">0 FINISHED</span>
      </div>
    </header>
    <div class="rr-now-ribbon" id="rr-now-ribbon"><span class="rr-now-kicker">NOW ON STAGE</span><span class="rr-now-text" id="rr-now-text"></span></div>
    <div class="rr-tv-grid">
      <section class="rr-tv-main">
        <div class="rr-board-wrap" id="rr-board-wrap">
          <div class="rr-track-wrap">
            <div class="rr-track" id="rr-track"></div>
          </div>
          <div class="rr-token-layer" id="rr-token-layer" aria-hidden="true"></div>
        </div>
      </section>
      <aside class="rr-tv-rail">
        <section class="rr-group-card is-empty" id="rr-group-card" aria-live="polite"></section>
        <section class="rr-finish-card" id="rr-finish-card"></section>
        <section class="rr-ticker-card">
          <div class="rr-rail-kicker">PUBLIC INFO LOG</div>
          <div class="rr-ticker" id="rr-ticker"></div>
        </section>
      </aside>
    </div>`;
  buildTrack(view);
  buildTokens(view);
  return true;
}

/**
 * A rectangular track frame: tiles run clockwise around the perimeter of a
 * rows × cols rectangle (Start top-left → top → right → bottom → left), with
 * the prison cell in the hollow centre. Track lengths give an odd tile count
 * (L + 1), while a rectangular perimeter always has an even cell count, so one
 * perimeter cell is a subtle "LOOP" connector between Finish and Start.
 */
function frameDimsFor(count) {
  const perimeter = count % 2 === 0 ? count : count + 1;
  const sum = (perimeter + 4) / 2; // rows + cols
  let best = null;
  for (let rows = 3; rows <= Math.floor(sum / 2); rows++) {
    const cols = sum - rows;
    if (cols < 3) continue;
    const score = Math.abs(cols / rows - 1.55); // prefer a wide TV-shaped rectangle
    if (!best || score < best.score) best = { rows, cols, score };
  }
  return best || { rows: 3, cols: 5 };
}

function frameCells(rows, cols) {
  const cells = [];
  for (let c = 1; c <= cols; c++) cells.push({ row: 1, col: c }); // top: left → right
  for (let r = 2; r <= rows; r++) cells.push({ row: r, col: cols }); // right: down
  for (let c = cols - 1; c >= 1; c--) cells.push({ row: rows, col: c }); // bottom: right → left
  for (let r = rows - 1; r >= 2; r--) cells.push({ row: r, col: 1 }); // left: up
  return cells;
}

function buildTrack(view) {
  const track = stageEl.querySelector('#rr-track');
  if (!track) return;
  const L = view.trackLength;
  const count = L + 1;
  const { rows, cols } = frameDimsFor(count);
  const cells = frameCells(rows, cols);
  const offices = new Set(view.offices || []);
  track.style.setProperty('--rr-cols', String(cols));
  track.style.setProperty('--rr-rows', String(rows));
  track.dataset.rows = String(rows);
  track.dataset.cols = String(cols);
  let html = '';
  for (let i = 0; i < count; i++) {
    const { row, col } = cells[i];
    const isStart = i === 0;
    const isFinish = i === L;
    const isOffice = offices.has(i);
    const kind = isStart ? 'start' : isFinish ? 'finish' : isOffice ? 'office' : 'plain';
    const label = isStart ? 'START' : isFinish ? 'FINISH' : isOffice ? 'OFFICE' : '';
    // Icon + label carry the tile kind (never colour alone): offices show a
    // large faint briefcase watermark, the finish a large faint flag watermark
    // (behind the crisp number/label + moving tokens so play stays readable).
    const watermark = isFinish
      ? `<span class="rr-tile-ico rr-tile-ico-finish rr-tile-watermark" aria-hidden="true">${ICONS.flag}</span>`
      : isOffice
        ? `<span class="rr-tile-ico rr-tile-ico-office rr-tile-watermark" aria-hidden="true">${ICONS.briefcase}</span>`
        : '';
    const num = isFinish ? '' : `<span class="rr-tile-num">${isStart ? 'GO' : i}</span>`;
    html += `<div class="rr-tile is-${kind}" data-tile="${i}" data-kind="${kind}" style="grid-column:${col};grid-row:${row}">
      ${watermark}${num}
      <span class="rr-tile-label">${label}</span>
    </div>`;
  }
  // The one spare perimeter cell (Finish → Start) holds the PRISON CELL, so the
  // hollow centre of the rectangle stays clear for the big rolled dice + roller.
  for (let i = count; i < cells.length; i++) {
    const { row, col } = cells[i];
    html += `<div class="rr-prison rr-prison-frame" id="rr-prison" style="grid-column:${col};grid-row:${row}">
      <div class="rr-prison-head"><span class="rr-prison-ico" aria-hidden="true">${ICONS.bars}</span><span>PRISON CELL</span></div>
      <div class="rr-prison-yard" id="rr-prison-yard"></div>
      <div class="rr-prison-sub" id="rr-prison-sub">Empty</div>
    </div>`;
  }
  // Free centre stage inside the rectangular frame: the big rolled dice face + roller.
  html += `<div class="rr-center-stage" id="rr-center-stage" style="grid-column:2 / span ${cols - 2};grid-row:2 / span ${rows - 2}"></div>`;
  track.innerHTML = html;
  tileEls = new Map();
  track.querySelectorAll('.rr-tile').forEach((el) => tileEls.set(Number(el.dataset.tile), el));
  tokenLayer = stageEl.querySelector('#rr-token-layer');
}

function shortName(name) {
  const s = String(name || '').trim();
  return s.length > 8 ? s.slice(0, 7) + '…' : s;
}

function buildTokens(view) {
  if (!tokenLayer) return;
  tokenLayer.innerHTML = '';
  tokenEls = new Map();
  for (const p of view.players || []) {
    const el = document.createElement('div');
    el.className = `rr-token rr-tok-${TOKEN_COLORS[(p.seat - 1) % TOKEN_COLORS.length]}`;
    el.dataset.playerId = p.id;
    el.innerHTML = `
      <span class="rr-token-orbit">
        <span class="rr-token-cameo" style="padding:0;overflow:hidden">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 34, animated: true, decorative: true })}</span>
        <span class="rr-token-seat">#${p.seat}</span>
        <span class="rr-token-skip" title="Misses next turn">SKIP</span>
      </span>
      <span class="rr-token-name">${esc(shortName(p.name))}</span>`;
    tokenLayer.appendChild(el);
    tokenEls.set(p.id, el);
  }
}

function tokenTargetKey(p) {
  return p.inPrison ? 'prison' : `tile:${p.pos}`;
}

function positionTokens() {
  if (!tokenLayer || !stageEl || !(shownView || payload?.view) || phase !== 'playing') return;
  const view = shownView || payload.view;
  const layerRect = tokenLayer.getBoundingClientRect();
  if (!layerRect.width || !layerRect.height) return;
  const groups = new Map();
  for (const p of view.players || []) {
    const isArriving = finishingPlayerId && p.id === finishingPlayerId;
    if (p.finished && !isArriving) continue;
    const key = isArriving ? `tile:${view.trackLength}` : tokenTargetKey(p);
    if (!groups.has(key)) groups.set(key, []);
    groups.get(key).push(p);
  }
  const prisonEl = stageEl.querySelector('#rr-prison-yard') || stageEl.querySelector('#rr-prison');
  // Spacing in rem so the 1920 TV (larger rem) never packs tokens on top of
  // each other or their name plates; dense groups hide names and use a tight grid.
  const rem = parseFloat(getComputedStyle(document.documentElement).fontSize) || 16;
  const currentShown = view.step === 'turn' || view.step === 'resolving' || view.step === 'office';
  for (const [key, list] of groups.entries()) {
    let rect = null;
    if (key === 'prison') {
      if (!prisonEl) continue;
      rect = prisonEl.getBoundingClientRect();
    } else {
      const tile = tileEls.get(Number(key.split(':')[1]));
      if (!tile) continue;
      rect = tile.getBoundingClientRect();
    }
    const centerX = rect.left - layerRect.left + rect.width / 2;
    const centerY = rect.top - layerRect.top + rect.height / 2;
    const dense = list.length >= 5 || (key === 'prison' && list.length >= 3);
    const cols = dense ? Math.ceil(Math.sqrt(list.length * 1.35)) : Math.ceil(Math.sqrt(list.length));
    const rows = Math.ceil(list.length / cols);
    const stepX = (dense ? (key === 'prison' ? 1.42 : 1.72) : 3.6) * rem;
    const stepY = (dense ? (key === 'prison' ? 1.42 : 1.72) : 3.25) * rem;
    const lift = (dense ? 0.05 : 0.42) * rem;
    list.forEach((p, i) => {
      const el = tokenEls.get(p.id);
      if (!el) return;
      el.classList.toggle('is-dense', dense);
      el.classList.toggle('is-current', !!p.isCurrent && currentShown);
      el.classList.toggle('in-prison', key === 'prison');
      el.classList.toggle('is-skip', (Number(p.skipTurns) || 0) > 0);
      el.classList.toggle('is-arriving', !!(finishingPlayerId && p.id === finishingPlayerId));
      const c = i % cols;
      const r = Math.floor(i / cols);
      const x = centerX + (c - (cols - 1) / 2) * stepX;
      const y = centerY + (r - (rows - 1) / 2) * stepY - lift;
      el.style.setProperty('--tx', `${x.toFixed(1)}px`);
      el.style.setProperty('--ty', `${y.toFixed(1)}px`);
    });
  }
  // Hide finished tokens (except the arriving token during its Finish pulse).
  for (const [id, el] of tokenEls.entries()) {
    const p = (view.players || []).find((x) => x.id === id);
    const isArriving = finishingPlayerId && id === finishingPlayerId;
    const gone = !p || (p.finished && !isArriving);
    el.classList.toggle('is-finished', !!gone);
    if (!isArriving) el.classList.remove('is-arriving');
  }
  firstLayout = false;
}

function scheduleLayout() {
  if (layoutRaf) cancelAnimationFrame(layoutRaf);
  layoutRaf = requestAnimationFrame(() => {
    layoutRaf = null;
    if (firstLayout) {
      if (tokenLayer) tokenLayer.classList.add('no-anim');
      positionTokens();
      requestAnimationFrame(() => {
        if (tokenLayer) tokenLayer.classList.remove('no-anim');
      });
    } else {
      positionTokens();
    }
  });
}

function rollPinHTML(roll, players, stepBadge = '') {
  if (!roll) return '';
  const roller = (players || []).find((p) => p.id === roll.playerId) || null;
  const seatNum = roll.seat ?? roller?.seat ?? null;
  const color = seatNum != null ? TOKEN_COLORS[(seatNum - 1) % TOKEN_COLORS.length] : 'spot';
  const movedTxt =
    Number.isFinite(roll.from) && Number.isFinite(roll.to) && roll.to !== roll.from
      ? ` <span class="rr-pin-move">(Tile ${roll.from} → ${roll.to})</span>`
      : roll.outcome === 'imprisoned'
        ? ' <span class="rr-pin-move">(Prison)</span>'
        : roll.outcome === 'safe_start'
          ? ' <span class="rr-pin-move">(Safe on START)</span>'
          : roll.outcome === 'escaped' || roll.outcome === 'ticket_escaped'
            ? ' <span class="rr-pin-move">(Escaped!)</span>'
            : '';
  const actionTxt = roll.outcome === 'ticket_escaped' ? 'TICKET ESCAPE' : `ROLLED ${faceLabel(roll.face)}`;
  return `<div class="rr-roll-pin">
    <span class="rr-pin-kicker">${roll.extra ? 'BONUS ROLL' : 'RECENT ROLL'}</span>
    <span class="rr-pin-die">${dieFaceHTML(roll.face)}</span>
    <span class="rr-pin-who">
      ${seatNum != null ? `<span class="rr-pin-seat rr-tok-${color}">#${seatNum}</span>` : ''}
      <b>${esc(roll.playerName || '')}</b>
      <span class="rr-pin-sep">·</span>
      <span class="rr-pin-face">${esc(actionTxt)}</span>${movedTxt}
    </span>
    ${stepBadge ? `<span class="rr-pin-step">${esc(stepBadge)}</span>` : ''}
  </div>`;
}

function centerStageHTML(view, { isPrep, isChange, isResolving, isOffice, decidedCount, activeCount, rollAt }) {
  const players = view.players || [];
  const lr = view.lastRoll;
  const meta = viewRoundMeta(view);
  const idleDie = `<div class="rr-center-die">${dieFaceHTML(null, 'is-idle')}</div>`;
  if (isPrep) {
    const picked = players.filter((p) => p.hasPicked).length;
    return `<div class="rr-center-idle">
      ${idleDie}
      <div class="rr-center-who">
        <span class="rr-center-kicker">ROUND ${meta.roundNumber} · PERSONAL-RULE DRAFT</span>
        <b class="rr-center-title">PICK YOUR RULE</b>
        <span class="rr-center-result">${picked} / ${players.length} players picked</span>
      </div>
    </div>`;
  }
  if (isChange) {
    const completed = meta.roundNumber;
    return `<div class="rr-center-idle">
      ${idleDie}
      <div class="rr-center-who">
        <span class="rr-center-kicker">RULE CHANGE WINDOW · AFTER ROUND ${completed}</span>
        <b class="rr-center-title">SWAP OR KEEP?</b>
        <span class="rr-center-result">${decidedCount} / ${activeCount} players decided</span>
      </div>
    </div>`;
  }
  if (isResolving && view.resolving) {
    const res = view.resolving;
    const beatMs = Math.max(150, Number(res.durationMs) || 2200);
    const beatBar = `<div class="rr-beat-bar" data-beat-seq="${esc(res.beatSeq)}" style="--beat-ms:${beatMs}ms"><i></i></div>`;
    // Beat 0: Bold roll reveal (100% of center stage)
    if (res.kind === 'roll') {
      const roll = res.roll || {};
      const roller = players.find((p) => p.id === roll.playerId) || null;
      const seatNum = roll.seat ?? roller?.seat ?? 1;
      const color = TOKEN_COLORS[(seatNum - 1) % TOKEN_COLORS.length];
      const tone =
        roll.outcome === 'imprisoned' || roll.outcome === 'stayed_prison'
          ? 'flame'
          : roll.outcome === 'escaped' || roll.outcome === 'ticket_escaped' || roll.outcome === 'safe_start'
            ? 'sky'
            : roll.outcome === 'finished'
              ? 'mint'
              : 'spot';
      const bigFace = dieFaceHTML(roll.face, rollAt ? 'is-rolling' : 'is-result');
      return `<div class="rr-center-roll rr-roll-beat tone-${tone}" data-beat-seq="${esc(res.beatSeq)}">
        <div class="rr-center-die">${bigFace}</div>
        <div class="rr-center-who">
          <span class="rr-center-kicker">${roll.extra ? 'BONUS ROLL' : `ROUND ${meta.roundNumber} · TURN ${meta.turnNumber}/${meta.turnTotal}`}</span>
          <div class="rr-center-player">
            <span class="rr-center-cameo rr-tok-${color}">${RACER_ICON}</span>
            <b>${esc(roll.playerName || '')}</b>
            <span class="rr-center-seat rr-tok-${color}">#${seatNum}</span>
          </div>
          <b class="rr-beat-headline">${esc(res.headline || `ROLLED ${faceLabel(roll.face)}`)}</b>
          ${res.deltaLabel ? `<span class="rr-delta-pill tone-${esc(res.deltaTone || 'spot')}">${esc(res.deltaLabel)}</span>` : ''}
          ${res.stepTotal > 0 ? `<span class="rr-beat-next-hint">${res.stepTotal} rule${res.stepTotal === 1 ? '' : 's'} resolving next…</span>` : ''}
        </div>
        ${beatBar}
      </div>`;
    }
    // Beats 1..N: Persistent top RECENT ROLL dock + sequential Group / Personal card
    const isGroup = res.kind === 'group' || res.kind === 'meta_group';
    const stepBadge = res.stepTotal > 0 ? `STEP ${res.stepIndex} / ${res.stepTotal}` : '';
    const ownerColor = res.ownerSeat != null ? TOKEN_COLORS[(res.ownerSeat - 1) % TOKEN_COLORS.length] : 'spot';
    const targetColor = res.targetSeat != null ? TOKEN_COLORS[(res.targetSeat - 1) % TOKEN_COLORS.length] : 'spot';
    const sweepHTML = res.sweep?.seats?.length
      ? `<div class="rr-seat-rail" aria-label="Resolution seat order">${res.sweep.seats
          .map(
            (s) =>
              `<span class="rr-rail-seat is-${esc(s.status)}">#${s.seat}${s.status === 'done' ? ' ✓' : s.status === 'active' ? ' ●' : ''}</span>`,
          )
          .join('')}</div>`
      : '';
    const badgeHTML = isGroup
      ? `<span class="rr-res-badge is-group">${res.triggeredByPersonalRule ? 'GROUP RULE COUNTER' : 'GROUP RULE'} · ${esc(stepBadge)}</span>`
      : `<span class="rr-res-badge is-personal rr-tok-${ownerColor}">PERSONAL RULE · ${esc(stepBadge)}</span>
         ${res.overriddenByGroup ? '<span class="rr-res-tag is-override">GROUP RULE OVERRIDES PERSONAL</span>' : '<span class="rr-res-tag is-secret">SECRET RULE</span>'}`;
    const bodyHTML = isGroup
      ? `<p class="rr-resolve-quote">“${esc(res.ruleText || '')}”</p>
         ${sweepHTML}
         ${res.targetName ? `<div class="rr-resolve-target"><span class="rr-pin-seat rr-tok-${targetColor}">#${res.targetSeat ?? '?'}</span><b>${esc(res.targetName)}</b></div>` : ''}`
      : `<div class="rr-resolve-owner">
           <span class="rr-center-cameo rr-tok-${ownerColor}">${RACER_ICON}</span>
           <b class="rr-resolve-headline">${esc(res.headline || '')}</b>
         </div>
         ${res.targetId && res.targetId !== res.ownerId && res.targetName ? `<div class="rr-resolve-target">Target: <span class="rr-pin-seat rr-tok-${targetColor}">#${res.targetSeat ?? '?'}</span><b>${esc(res.targetName)}</b></div>` : ''}`;
    return `<div class="rr-resolve-stack" data-beat-seq="${esc(res.beatSeq)}">
      ${rollPinHTML(res.roll, players, stepBadge)}
      <div class="rr-resolve-card ${isGroup ? 'is-group' : 'is-personal'}${res.overriddenByGroup ? ' is-override' : ''}">
        <div class="rr-resolve-top">${badgeHTML}</div>
        <div class="rr-resolve-body">${bodyHTML}</div>
        ${res.deltaLabel ? `<div class="rr-delta-pill tone-${esc(res.deltaTone || 'spot')}">${esc(res.deltaLabel)}</div>` : ''}
        ${beatBar}
      </div>
    </div>`;
  }
  // Active turn / office choice: show next roller clearly AND keep the recent roll pinned on top if one occurred!
  const cur = players.find((p) => p.id === view.currentPlayerId) || null;
  if (cur && !isOffice) {
    const color = TOKEN_COLORS[(cur.seat - 1) % TOKEN_COLORS.length];
    const recentPin = lr ? rollPinHTML(lr, players, '') : '';
    return `<div class="rr-turn-stack">
      ${recentPin}
      <div class="rr-center-idle">
        ${idleDie}
        <div class="rr-center-who">
          <span class="rr-center-kicker">ROUND ${meta.roundNumber} · TURN ${meta.turnNumber}/${meta.turnTotal}</span>
          <b class="rr-center-title">NOW TO ROLL${cur.inPrison ? ' · IN PRISON' : ''}</b>
          <div class="rr-center-player rr-center-player-next">
            <span class="rr-center-cameo rr-tok-${color}">${RACER_ICON}</span>
            <b>${esc(cur.name)}</b>
            <span class="rr-center-seat rr-tok-${color}">#${cur.seat}</span>
          </div>
          <span class="rr-center-result">tile ${cur.pos} / ${view.trackLength} · ${cur.tickets} ticket${cur.tickets === 1 ? '' : 's'}</span>
        </div>
      </div>
    </div>`;
  }
  if (isOffice && cur) {
    const color = TOKEN_COLORS[(cur.seat - 1) % TOKEN_COLORS.length];
    const recentPin = lr ? rollPinHTML(lr, players, '') : '';
    return `<div class="rr-turn-stack">
      ${recentPin}
      <div class="rr-center-idle">
        ${idleDie}
        <div class="rr-center-who">
          <span class="rr-center-kicker">OFFICE TILE ${view.pending?.tile ?? cur.pos}</span>
          <b class="rr-center-title">CHOOSING BENEFIT</b>
          <div class="rr-center-player rr-center-player-next">
            <span class="rr-center-cameo rr-tok-${color}">${RACER_ICON}</span>
            <b>${esc(cur.name)}</b>
            <span class="rr-center-seat rr-tok-${color}">#${cur.seat}</span>
          </div>
          <span class="rr-center-result">Ticket · Bonus roll · Change group rule</span>
        </div>
      </div>
    </div>`;
  }
  return `<div class="rr-center-idle">
    ${idleDie}
    <div class="rr-center-who">
      <span class="rr-center-kicker">RULES RACE</span>
      <b class="rr-center-title">ROLL TO MOVE</b>
      <span class="rr-center-result">The latest roll appears here</span>
    </div>
  </div>`;
}

function renderGame(view) {
  if (!stageEl) return;
  const freshSkeleton = ensureSkeleton(view);
  const isPrep = view.step === 'prep';
  const isResolving = view.step === 'resolving';
  const isOffice = view.step === 'office';
  const isChange = view.step === 'change';
  const activePlayers = (view.players || []).filter((p) => !p.finished);
  const activeCount = activePlayers.length;
  const decidedCount = activePlayers.filter((p) => p.changeDone).length;
  const cur = !isPrep && !isChange
    ? (view.players || []).find((p) => p.id === view.currentPlayerId) || null
    : null;
  const pending = view.pending || null;
  const roundMeta = viewRoundMeta(view);
  const completedRound = roundMeta.roundNumber;

  // Header chips: ROUND is the full round; TURN shows which player's turn it is inside that round.
  const roundChip = stageEl.querySelector('#rr-round-chip');
  if (roundChip) {
    roundChip.textContent = `ROUND ${completedRound}`;
  }
  const turnChip = stageEl.querySelector('#rr-turn-chip');
  if (turnChip) {
    turnChip.textContent = isPrep
      ? 'DRAFT'
      : isChange
        ? 'RULE CHANGE'
        : isResolving && view.resolving?.stepTotal > 0 && view.resolving?.kind !== 'roll'
          ? `RULES ${view.resolving.stepIndex}/${view.resolving.stepTotal}`
          : roundMeta.turnNumber && roundMeta.turnTotal
            ? `TURN ${roundMeta.turnNumber}/${roundMeta.turnTotal}${cur ? ` · ${cur.name}` : ''}`
            : roundMeta.turnNumber
              ? `TURN ${roundMeta.turnNumber}`
              : 'TURN';
  }
  const finChip = stageEl.querySelector('#rr-fin-chip');
  if (finChip) finChip.textContent = `${(view.finishOrder || []).length} FINISHED`;
  const clock = stageEl.querySelector('#rr-clock');
  if (clock) {
    clock.outerHTML = isResolving
      ? '<span class="rr-chip rr-chip-clock is-resolving" id="rr-clock">RESOLVING</span>'
      : `<span class="rr-chip rr-chip-clock" id="rr-clock" ${timerAttrs(view.timer, view.roundMs, skew)}>--:--</span>`;
  }

  // NOW ON STAGE ribbon
  const ribbon = stageEl.querySelector('#rr-now-ribbon');
  const nowText = stageEl.querySelector('#rr-now-text');
  if (ribbon && nowText) {
    let text = '';
    let kicker = 'NOW ON STAGE';
    const turnText = roundMeta.turnNumber && roundMeta.turnTotal ? `Turn ${roundMeta.turnNumber} of ${roundMeta.turnTotal} · ` : '';
    if (view.timer?.paused) text = 'CLOCK PAUSED — waiting for the host';
    else if (isPrep) {
      const picked = (view.players || []).filter((p) => p.hasPicked).length;
      text = `Round ${completedRound} · ${picked}/${(view.players || []).length} players picked a secret personal rule — shorter rule acts first`;
    } else if (isChange) {
      text = `Round ${completedRound} complete — rule-change window · ${decidedCount}/${activeCount} players decided · swap or keep your secret rule`;
    } else if (isResolving && view.resolving) {
      const r = view.resolving;
      kicker = r.kind === 'roll' ? 'ROLL RESULT' : r.kind === 'personal' ? 'PERSONAL RULE' : 'GROUP RULE';
      text = r.kind === 'roll'
        ? `${r.roll?.playerName || ''} · ${r.headline}${r.deltaLabel ? ` — ${r.deltaLabel}` : ''}`
        : `${r.headline}${r.deltaLabel ? ` — ${r.deltaLabel}` : ''}`;
    } else if (isOffice && pending) {
      text = `Round ${completedRound} · ${turnText}${pending.playerName} landed on office tile ${pending.tile} — choosing a benefit`;
    } else if (cur) {
      text = cur.inPrison
        ? `Round ${completedRound} · ${turnText}${cur.name} is in the prison cell — roll for escape or spend a ticket`
        : `Round ${completedRound} · ${turnText}${cur.name} to roll — tile ${cur.pos} / ${view.trackLength}`;
    }
    const kickerEl = stageEl.querySelector('.rr-now-kicker');
    if (kickerEl) kickerEl.textContent = kicker;
    nowText.textContent = text;
    ribbon.classList.toggle('is-paused', !!view.timer?.paused);
    ribbon.classList.toggle('is-change', isChange);
    ribbon.classList.toggle('is-resolving', isResolving);
    ribbon.classList.remove('is-wait');
  }

  // Centre stage: bold roll reveal or sequential Group → Personal rule resolution
  const rollAt = !!(rollPulse && Date.now() - rollPulse.at < 850);
  const centerEl = stageEl.querySelector('#rr-center-stage');
  if (centerEl) {
    centerEl.classList.toggle('is-roll-beat', !!(isResolving && view.resolving?.kind === 'roll'));
    centerEl.classList.toggle('is-resolving', !!(isResolving && view.resolving?.kind !== 'roll'));
    centerEl.innerHTML = centerStageHTML(view, { isPrep, isChange, isResolving, isOffice, decidedCount, activeCount, rollAt });
  }

  // Group rule card — always visible, prominent at top of right rail
  const groupCard = stageEl.querySelector('#rr-group-card');
  if (groupCard) {
    const g = view.groupRule;
    groupCard.className = `rr-group-card ${g ? 'has-rule' : 'is-empty'}`;
    if (g) {
      const cm = categoryMeta(g.category);
      groupCard.innerHTML = `
        <div class="rr-group-head"><span class="rr-rail-kicker">GROUP RULE</span><span class="rr-public-pill">PUBLIC · EVERYONE</span></div>
        <p class="rr-group-text">“${esc(g.text)}”</p>
        <div class="rr-group-meta"><span class="rr-cat tone-${cm.tone}">${esc(cm.label)}</span><span>Applies to every roll until an office changes it</span></div>`;
    } else {
      groupCard.innerHTML = `
        <div class="rr-group-head"><span class="rr-rail-kicker">GROUP RULE</span><span class="rr-public-pill is-empty">NONE YET</span></div>
        <p class="rr-group-empty">No group rule yet — land on an office by die roll to set one.</p>`;
    }
  }

  // Finish order rail
  const finishCard = stageEl.querySelector('#rr-finish-card');
  if (finishCard) {
    const fo = view.finishOrder || [];
    finishCard.innerHTML = `
      <div class="rr-rail-kicker">FINISH ORDER</div>
      ${
        fo.length
          ? `<ol class="rr-finish-list">${fo
              .map((f) => {
                const pl = (view.players || []).find((p) => p.id === f.id);
                const tone = pl ? TOKEN_COLORS[(pl.seat - 1) % TOKEN_COLORS.length] : 'spot';
                return `<li class="rr-finish-row"><span class="rr-finish-place">${f.place}</span>${avatarHTML(avatarFromRoom(payload?.room, f), { size: 24, animated: true, decorative: true })}<b>${esc(f.name)}</b></li>`;
              })
              .join('')}</ol>`
          : '<p class="rr-rail-empty">No one has reached the finish yet.</p>'
      }`;
  }

  // Public Info Log grouped by raceRound (latest round first, latest event first within each round)
  const ticker = stageEl.querySelector('#rr-ticker');
  if (ticker) {
    const events = view.events || [];
    const byRound = new Map();
    let curRd = 1;
    for (const ev of events) {
      if (Number.isFinite(ev.raceRound) && ev.raceRound > 0) curRd = ev.raceRound;
      else if (ev.type === 'round_completed' && Number.isFinite(ev.round)) curRd = ev.round;
      else if (ev.type === 'rule_change_opened' && Number.isFinite(ev.afterRound)) curRd = ev.afterRound;
      const line = eventTicker(ev);
      if (!line) continue;
      if (!byRound.has(curRd)) byRound.set(curRd, []);
      byRound.get(curRd).push(line);
    }
    const roundsDesc = [...byRound.keys()].sort((a, b) => b - a);
    if (roundsDesc.length) {
      let remaining = 18;
      const blocks = [];
      for (const rd of roundsDesc) {
        if (remaining <= 0) break;
        const items = byRound.get(rd).slice().reverse().slice(0, remaining);
        remaining -= items.length;
        blocks.push(`<div class="rr-feed-group">
          <div class="rr-feed-round">ROUND ${rd}</div>
          ${items
            .map(
              (l) => `<div class="rr-feed-line tone-${esc(l.tone)}${l.personal ? ' is-personal' : ''}">
                <span class="rr-feed-tag">${esc(l.tag)}</span><span class="rr-feed-text">${esc(l.text)}</span>
              </div>`,
            )
            .join('')}
        </div>`);
      }
      ticker.innerHTML = blocks.join('');
    } else {
      ticker.innerHTML = '<div class="rr-rail-empty">The race feed appears here.</div>';
    }
  }

  // Prison sub-label
  const prisonSub = stageEl.querySelector('#rr-prison-sub');
  if (prisonSub) {
    const jailed = (view.players || []).filter((p) => !p.finished && p.inPrison);
    prisonSub.textContent = jailed.length ? `${jailed.length} inside` : 'Empty';
    const prisonEl = stageEl.querySelector('#rr-prison');
    if (prisonEl) prisonEl.classList.toggle('has-prisoners', jailed.length > 0);
  }

  // Tile hints: mark tiles holding the current player / occupied / arriving finish pulse
  const occupied = new Set((view.players || []).filter((p) => !p.finished && !p.inPrison).map((p) => p.pos));
  for (const [idx, el] of tileEls.entries()) {
    el.classList.toggle('is-occupied', occupied.has(idx));
    el.classList.toggle('is-current-tile', !!(cur && !cur.finished && !cur.inPrison && cur.pos === idx));
    el.classList.toggle('is-finish-arriving', !!(finishingPlayerId && idx === view.trackLength));
  }

  if (freshSkeleton) firstLayout = true;
  scheduleLayout();
}

// ---------------------------------------------------------------------------
// Final result screen
// ---------------------------------------------------------------------------

function renderResult(res, view) {
  if (!stageEl) return;
  stageEl.className = 'rr-tv-stage is-result';
  const players = (res.players || []).slice().sort((a, b) => a.rank - b.rank);
  const winner = players[0];
  const rows = players
    .map((p) => {
      const tone = TOKEN_COLORS[((p.seat || p.rank) - 1) % TOKEN_COLORS.length];
      const status = p.finished ? `Finished ${ordinal(p.finishOrder)}` : `Tile ${p.pos}/${res.trackLength}`;
      const rule = p.ruleText
        ? `<span class="rr-res-rule"><b>Rule (${p.letters} letters):</b> “${esc(p.ruleText)}”</span>`
        : '';
      return `<div class="rr-res-row ${p.rank === 1 ? 'is-winner' : ''}" style="--tc:var(--${tone})">
        <span class="rr-res-rank">${p.rank}</span>
        ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 34, animated: true, decorative: true })}
        <span class="rr-res-who">
          <b>${esc(p.name)}</b>
          <span class="rr-res-sub">#${esc(p.seat)} · ${esc(status)} · ${esc(p.ruleFiredCount || 0)} rule fire${(p.ruleFiredCount || 0) === 1 ? '' : 's'}</span>
          ${rule}
        </span>
        <span class="rr-res-pts ${p.points < 0 ? 'neg' : p.points > 0 ? 'pos' : ''}"><b>${p.points > 0 ? '+' : ''}${p.points}</b><small>GAME PTS</small></span>
      </div>`;
    })
    .join('');
  const g = res.groupRule;
  const gMeta = g ? categoryMeta(g.category) : null;
  stageEl.innerHTML = `
    <div class="rr-tv-result-wrap">
      ${winner ? confetti(40) : ''}
      <div class="rr-tv-result">
        <header class="rr-tv-res-head">
          <div class="rr-tv-res-kicker">RULES RACE · GAME OVER · ${esc(res.roundsPlayed ?? '—')} ROUND${(res.roundsPlayed ?? 1) === 1 ? '' : 'S'} · ${esc(res.turns ?? res.round)} TURNS · ${esc(res.trackLength)} TILES</div>
          <h1>${esc((winner?.name || 'WINNER').toUpperCase())} WINS</h1>
          <p class="rr-tv-res-sub">${esc(res.subline || '')}</p>
        </header>
        <div class="rr-tv-res-grid">
          <section class="rr-tv-res-list">${rows}</section>
          <aside class="rr-tv-res-side">
            <section class="rr-group-card ${g ? 'has-rule' : 'is-empty'}">
              <div class="rr-group-head"><span class="rr-rail-kicker">FINAL GROUP RULE</span><span class="rr-public-pill">${g ? 'PUBLIC' : 'NONE SET'}</span></div>
              ${g ? `<p class="rr-group-text">“${esc(g.text)}”</p><div class="rr-group-meta"><span class="rr-cat tone-${gMeta.tone}">${esc(gMeta.label)}</span></div>` : '<p class="rr-group-empty">No one set a group rule this race.</p>'}
            </section>
            <section class="rr-tv-res-note">
              <div class="rr-rail-kicker">PERSONAL RULES REVEALED</div>
              <p>Every personal rule is now public on the TV and on every phone. Game-night points are added to each player’s total.</p>
              <p class="rr-tv-res-host">Host: press “Return everyone to the waiting room” to finish.</p>
            </section>
          </aside>
        </div>
      </div>
    </div>`;
}

function ordinal(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  const s = ['th', 'st', 'nd', 'rd'];
  const mod = v % 100;
  return v + (s[(mod - 20) % 10] || s[mod] || s[0]);
}

// ---------------------------------------------------------------------------
// Tick / keyboard / rules overlay / corner helpers
// ---------------------------------------------------------------------------

function tick() {
  if (!root) return;
  if (stageEl) tickCountdowns(stageEl, skew);
  if (revealEl) tickCountdowns(revealEl, skew);
}

function rulesSlides() {
  return tvSlides();
}

function renderRulesOverlay() {
  if (!rulesEl) return;
  const slides = rulesSlides();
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

function openRules() {
  if (!rulesEl) return;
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
    if (revealWaitResolve) {
      e.preventDefault();
      revealWaitResolve();
    }
  }
}

function toggleMute() {
  if (!sound) return;
  const muted = sound.toggleMute?.();
  const btn = cornerEl?.querySelector('[data-rr-btn="sound"]');
  if (btn) btn.textContent = muted ? '🔇' : '🔊';
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}

// Used by the platform TV waiting room + pre-game briefing carousel.
export function waitingSlides() {
  return tvSlides();
}

export function briefingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides, briefingSlides };
