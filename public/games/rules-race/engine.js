// Rules Race — pure rules engine (no I/O, deterministic given inputs).
// Adapted from The Devil's Plan S1 Day 2 for 8–12 phone players + a shared TV.
//
// Flow:
//   • Dealing (platform draw): every player taps to draw a private seat / racer
//     number (used only as the turn-order tiebreak).
//   • Prep (timed draft): each phone is dealt 4 personal rule cards and secretly
//     picks 1. A card's letter count sets the turn order (shortest first, ties
//     by the private seat draw). Personal rules stay secret on the owner's phone;
//     the table only hears that a personal rule fired.
//   • Race: players take turns clockwise. On your turn you roll the standard die
//     (1, 1, 2, 3, prison, escape prison):
//       - Rules fire in registration order: every matching personal rule, then
//         the current group rule (public, set at an office).
//       - Numbers move you; prison sends you to the prison cell; escape prison
//         releases a prisoner (who then rolls immediately). A prisoner may
//         instead spend an escape ticket to leave and roll immediately.
//       - Landing on an office tile BY DIE ROLL offers: gain an escape ticket,
//         roll again (the bonus roll never opens another office), or replace the
//         current group rule with one of two offered cards.
//       - Rule movement that lands on an office never grants the office benefit.
//   • Finish: reaching the last tile finishes you (finish order = placing). The
//     race ends when everyone has finished; unfinished players rank by furthest
//     tile, then tickets, then seat draw.
//   • Payout: 1st +4, 2nd +2, 3rd +1, second-last −1, last −2, everyone else 0.

import {
  PERSONAL_RULES,
  GROUP_RULES,
  personalRule,
  groupRule,
  letterCount,
} from './rules.js';

export const MIN_PLAYERS = 8;
export const MAX_PLAYERS = 12;
export const HAND_SIZE = 4;
export const OFFICE_COUNT = 4;
export const STANDARD_DIE = Object.freeze(['1', '1', '2', '3', 'prison', 'escape']);
export const TRACK_CHOICES = Object.freeze([10, 14, 18, 24]);
export const TURN_SECOND_CHOICES = Object.freeze([15, 20, 30, 45]);
export const PREP_SECOND_CHOICES = Object.freeze([30, 45, 60]);
export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

const ok = (extra) => ({ ok: true, ...(extra || {}) });
const fail = (error) => ({ ok: false, error });

export const meta = {
  id: 'rules-race',
  title: 'Rules Race',
  tagline: 'Roll the dice. Bend the rules. Race to the finish.',
  description:
    'Every player secretly picks a personal rule, then the table races along a tile track. Land on an office to grab an escape ticket, roll again, or rewrite the group rule everyone shares. Prison waits for unlucky rollers — tickets and the escape-prison face are your way out. First to finish wins big.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  playersLabel: '8–12 players',
  durationLabel: '20–35 min',
  accent: '#9a8cff',
  optionDefs: [
    {
      key: 'trackLength',
      label: 'Race length',
      type: 'select',
      default: 14,
      choices: [
        { value: 10, label: '10 tiles — sprint' },
        { value: 14, label: '14 tiles — standard' },
        { value: 18, label: '18 tiles — long' },
        { value: 24, label: '24 tiles — marathon' },
      ],
    },
    {
      key: 'turnSeconds',
      label: 'Turn timer',
      type: 'select',
      default: 20,
      choices: [
        { value: 15, label: '15 seconds' },
        { value: 20, label: '20 seconds' },
        { value: 30, label: '30 seconds' },
        { value: 45, label: '45 seconds' },
      ],
    },
    {
      key: 'prepSeconds',
      label: 'Rule draft timer',
      type: 'select',
      default: 45,
      choices: [
        { value: 30, label: '30 seconds' },
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function nextRandom(state) {
  state.rngState = (Math.imul(state.rngState, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

function nextSeq(state) {
  state.seq = (state.seq || 0) + 1;
  return state.seq;
}

function emit(state, ev, now = Date.now()) {
  const e = { id: nextSeq(state), ts: now, round: state.round ?? 0, ...ev };
  state.events.push(e);
  if (state.events.length > 600) state.events = state.events.slice(-600);
  return e;
}

function addNotice(state, to, notice, ts = Date.now()) {
  const n = { id: ++state.noticeSeq, to, ts, ...notice };
  state.notices.push(n);
  if (state.notices.length > 300) state.notices = state.notices.slice(-300);
  return n;
}

function faceNumber(face) {
  if (face === '1') return 1;
  if (face === '2') return 2;
  if (face === '3') return 3;
  return null;
}

export function faceLabel(face) {
  if (face === 'prison') return 'PRISON';
  if (face === 'escape') return 'ESCAPE PRISON';
  return String(face ?? '');
}

/** Four evenly spaced office tiles strictly inside the track. */
export function officeTilesFor(trackLength) {
  const L = Number(trackLength);
  const raw = [0.2, 0.42, 0.64, 0.84].map((f) => Math.round(L * f));
  const out = [];
  for (const n of raw) {
    let t = Math.max(2, Math.min(L - 2, n));
    while (out.includes(t)) t = t < L - 2 ? t + 1 : t - 1;
    out.push(t);
  }
  return [...new Set(out)].sort((a, b) => a - b);
}

export function payoutFor(rank, totalPlayers) {
  if (rank === 1) return POINTS_PAYOUT.first;
  if (rank === 2) return POINTS_PAYOUT.second;
  if (rank === 3) return POINTS_PAYOUT.third;
  if (rank === totalPlayers) return POINTS_PAYOUT.last;
  if (rank === totalPlayers - 1) return POINTS_PAYOUT.secondLast;
  return 0;
}

function activePlayers(state) {
  return state.order.map((id) => state.players[id]).filter((p) => p && !p.finished);
}

function anyActive(state) {
  return activePlayers(state).length > 0;
}

function handFor(rng) {
  const ids = shuffle(PERSONAL_RULES.map((r) => r.id), rng);
  return ids.slice(0, HAND_SIZE);
}

function cardText(card) {
  return card ? card.text : '';
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) {
    throw new Error(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }
  const trackLength = TRACK_CHOICES.includes(Number(options.trackLength)) ? Number(options.trackLength) : 14;
  const turnSeconds = TURN_SECOND_CHOICES.includes(Number(options.turnSeconds)) ? Number(options.turnSeconds) : 20;
  const prepSeconds = PREP_SECOND_CHOICES.includes(Number(options.prepSeconds)) ? Number(options.prepSeconds) : 45;
  const offices = officeTilesFor(trackLength);
  const seats = shuffle(Array.from({ length: n }, (_, i) => i + 1), rng);
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;

  const state = {
    gameId: 'rules-race',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0, // 0 = draw/dealing, then 1 = first turn (prep happens under round 1), +1 per turn
    step: 'idle', // idle | prep | turn | office | ended
    trackLength,
    finishTile: trackLength,
    offices,
    options: { trackLength, turnSeconds, prepSeconds },
    durations: { prep: prepSeconds * 1000, turn: turnSeconds * 1000 },
    roundMs: 0,
    timer: { endsAt: null, remainingMs: null, paused: false },
    order: [],
    players: {},
    turnOrder: [],
    currentId: null,
    pending: null, // { type:'office', playerId, tile, options:{ groupRules:[id,id] } }
    groupRuleId: null,
    ruleOrder: [], // player ids in personal-rule registration (pick) order
    pickSeq: 0,
    hand: {}, // private: playerId -> [ruleId x4]
    finishOrder: [], // player ids in the order they reached the finish
    lastRoll: null,
    events: [],
    notices: [],
    seq: 0,
    noticeSeq: 0,
    rngState: seed,
    diceQueue: [], // deterministic test seam: faces consumed before the LCG
    result: null,
  };

  players.forEach((pl, i) => {
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      seat: seats[i],
      pos: 0,
      inPrison: false,
      tickets: 0,
      hand: handFor(rng),
      personalRuleId: null,
      hasPicked: false,
      pickSeq: null,
      ruleFiredCount: 0,
      finished: false,
      finishOrder: null,
      finishedAt: null,
    };
    state.order.push(pl.id);
  });
  state.hand = Object.fromEntries(Object.values(state.players).map((p) => [p.id, [...p.hand]]));
  return state;
}

export function beginRound1(state, now = Date.now()) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.step !== 'idle') throw new Error('Round 1 has already begun.');
  state.startedAt = now;
  state.round = 1;
  state.step = 'prep';
  state.pickSeq = 0;
  state.ruleOrder = [];
  state.roundMs = state.durations.prep;
  state.timer = { endsAt: now + state.roundMs, remainingMs: null, paused: false };
  emit(
    state,
    {
      type: 'prep_started',
      round: 1,
      handSize: HAND_SIZE,
      prepSeconds: state.options.prepSeconds,
      totalPlayers: state.order.length,
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Rule matching & firing
// ---------------------------------------------------------------------------

function matchesTrigger(trigger, ctx, ownerId, isGroup) {
  if (!trigger) return false;
  const isOwnerRoller = ctx.rollerId === ownerId;
  if (trigger.who === 'self' && !isGroup && !isOwnerRoller) return false;
  // Group rules always act on the roller; a missing `who` means any.
  if (trigger.on !== ctx.on) return false;
  if (ctx.on === 'roll') return Array.isArray(trigger.faces) && trigger.faces.includes(ctx.face);
  return true;
}

function collectFirings(state, ctx) {
  const out = [];
  for (const ownerId of state.ruleOrder) {
    const owner = state.players[ownerId];
    if (!owner || !owner.personalRuleId || owner.finished) continue;
    const card = personalRule(owner.personalRuleId);
    if (!card) continue;
    if (!matchesTrigger(card.trigger, ctx, owner.id, false)) continue;
    out.push({ kind: 'personal', card, owner, targetId: owner.id });
  }
  if (state.groupRuleId) {
    const gcard = groupRule(state.groupRuleId);
    if (gcard && matchesTrigger(gcard.trigger, ctx, null, true)) {
      out.push({ kind: 'group', card: gcard, owner: null, targetId: ctx.rollerId });
    }
  }
  return out;
}

/**
 * Fire every matching rule for an event (personal rules in registration order,
 * then the group rule). Emits public rule_fired events (personal rule text is
 * never public) and private notices for the owner. Returns the ordered list of
 * movement effects for the caller to apply at the right moment.
 */
function fireRules(state, ctx, now) {
  const firings = collectFirings(state, ctx);
  const moves = [];
  let ignorePrison = false;
  for (const f of firings) {
    const eff = f.card.effect || {};
    if (f.kind === 'personal') {
      f.owner.ruleFiredCount = (f.owner.ruleFiredCount || 0) + 1;
      emit(state, { type: 'rule_fired', kind: 'personal', ownerId: f.owner.id, ownerName: f.owner.name }, now);
      addNotice(
        state,
        f.owner.id,
        {
          type: 'rule_fired',
          round: state.round,
          kind: 'personal',
          text: f.card.text,
          effectType: eff.type,
        },
        now,
      );
    } else {
      emit(
        state,
        {
          type: 'rule_fired',
          kind: 'group',
          ruleId: f.card.id,
          ruleText: f.card.text,
          ownerId: null,
          targetId: ctx.rollerId,
          targetName: state.players[ctx.rollerId]?.name || null,
        },
        now,
      );
    }
    if (eff.type === 'move') {
      moves.push({ targetId: f.targetId, n: Number(eff.n) || 0, kind: f.kind });
    } else if (eff.type === 'ticket') {
      const t = state.players[f.targetId];
      if (t && !t.finished) {
        const n = Number(eff.n) || 0;
        t.tickets += n;
        emit(
          state,
          { type: 'ticket_gained', playerId: t.id, playerName: t.name, amount: n, reason: f.kind },
          now,
        );
      }
    } else if (eff.type === 'ticket_others') {
      const n = Number(eff.n) || 0;
      for (const p of activePlayers(state)) {
        if (p.id === f.targetId) continue;
        p.tickets += n;
      }
      emit(
        state,
        { type: 'ticket_gained', playerId: null, targetId: f.targetId, amount: n, reason: 'others', kind: f.kind },
        now,
      );
    } else if (eff.type === 'ignore_prison') {
      if (f.targetId === ctx.rollerId) ignorePrison = true;
    }
  }
  return { moves, ignorePrison, firings };
}

function moveByDie(state, player, steps, now) {
  const from = player.pos;
  const to = Math.min(state.trackLength, Math.max(0, from + steps));
  player.pos = to;
  if (to !== from) {
    emit(state, { type: 'die_move', playerId: player.id, playerName: player.name, from, to }, now);
  }
  if (player.pos >= state.trackLength) markFinished(state, player, now);
  return { from, to };
}

function applyMoveEffects(state, moves, now) {
  const moved = new Set();
  for (const m of moves) {
    if (state.ended) break;
    const p = state.players[m.targetId];
    if (!p || p.finished || p.inPrison) continue;
    const n = Number(m.n) || 0;
    if (!n) continue;
    const from = p.pos;
    const to = Math.min(state.trackLength, Math.max(0, from + n));
    if (to === from) continue;
    p.pos = to;
    moved.add(p.id);
    emit(state, { type: 'rule_move', playerId: p.id, playerName: p.name, from, to, amount: to - from, kind: m.kind }, now);
    if (p.pos >= state.trackLength) markFinished(state, p, now);
  }
  return moved;
}

function markFinished(state, player, now) {
  if (!player || player.finished) return;
  player.finished = true;
  player.pos = state.trackLength;
  player.inPrison = false;
  player.finishOrder = state.finishOrder.length + 1;
  player.finishedAt = now;
  state.finishOrder.push(player.id);
  emit(
    state,
    {
      type: 'player_finished',
      playerId: player.id,
      playerName: player.name,
      place: player.finishOrder,
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Dice, turns, office choices
// ---------------------------------------------------------------------------

export function rollDie(state) {
  if (Array.isArray(state.diceQueue) && state.diceQueue.length) {
    const f = state.diceQueue.shift();
    if (STANDARD_DIE.includes(String(f))) return String(f);
  }
  const r = nextRandom(state);
  return STANDARD_DIE[Math.floor(r * STANDARD_DIE.length) % STANDARD_DIE.length];
}

function setTurnTimer(state, now) {
  state.roundMs = state.durations.turn;
  state.timer = { endsAt: now + state.roundMs, remainingMs: null, paused: false };
}

function openOfficeChoice(state, actor, now) {
  const pool = GROUP_RULES.map((g) => g.id).filter((id) => id !== state.groupRuleId);
  const shuffled = [];
  while (shuffled.length < 2 && pool.length) {
    const idx = Math.floor(nextRandom(state) * pool.length);
    shuffled.push(pool.splice(idx, 1)[0]);
  }
  state.pending = {
    type: 'office',
    playerId: actor.id,
    tile: actor.pos,
    options: { groupRules: shuffled },
  };
  state.step = 'office';
  setTurnTimer(state, now);
}

/**
 * Resolve one die roll for `actor`, firing rules, moving tokens and opening an
 * office choice when the die roll itself lands on an office. Does NOT advance
 * the turn — callers call completeTurn() unless state.pending was opened.
 */
function rollAndResolve(state, actor, opts = {}, now = Date.now()) {
  if (state.ended) return;
  const allowOffice = opts.allowOffice !== false;
  const extra = !!opts.extra;
  const face = rollDie(state);
  const wasInPrison = actor.inPrison;
  const numeric = faceNumber(face);
  state.lastRoll = {
    round: state.round,
    playerId: actor.id,
    playerName: actor.name,
    face,
    extra,
    wasInPrison,
    ts: now,
  };
  emit(
    state,
    { type: 'roll', playerId: actor.id, playerName: actor.name, face, extra, wasInPrison },
    now,
  );

  // Evaluate matching rules first (personal registration order, then group).
  let evCtx = null;
  if (numeric != null) evCtx = { on: 'roll', face: numeric, rollerId: actor.id };
  else if (face === 'prison') evCtx = { on: 'prison', rollerId: actor.id };
  else if (face === 'escape' && wasInPrison) evCtx = { on: 'escape', rollerId: actor.id };
  const ruleRes = evCtx ? fireRules(state, evCtx, now) : { moves: [], ignorePrison: false };

  let actualEscape = false;
  let dieMovedTo = null; // set only when the die face itself moved the actor
  if (face === 'escape') {
    if (wasInPrison) {
      actor.inPrison = false;
      actualEscape = true;
      emit(state, { type: 'prison_escape', playerId: actor.id, playerName: actor.name, via: 'roll' }, now);
    }
    // A free player rolling the escape-prison face simply stays put.
  } else if (face === 'prison') {
    if (ruleRes.ignorePrison) {
      // Treated as a 1-tile move instead of going to prison.
      if (!actor.inPrison && !actor.finished) {
        const mv = moveByDie(state, actor, 1, now);
        dieMovedTo = mv.to;
      }
    } else if (!actor.inPrison) {
      actor.inPrison = true;
      emit(state, { type: 'player_imprisoned', playerId: actor.id, playerName: actor.name }, now);
    }
  } else if (numeric != null) {
    if (!actor.inPrison && !actor.finished) {
      const mv = moveByDie(state, actor, numeric, now);
      dieMovedTo = mv.to;
    }
  }

  // Track whether the die movement itself landed on an office tile.
  let dieLandedOffice =
    dieMovedTo != null &&
    !actor.inPrison &&
    !actor.finished &&
    state.offices.includes(dieMovedTo) &&
    state.offices.includes(actor.pos);

  // Apply rule movement after the die movement. Any rule movement cancels the
  // "landed on an office by die roll" benefit for that player.
  const moved = applyMoveEffects(state, ruleRes.moves, now);
  if (moved.has(actor.id)) dieLandedOffice = false;
  if (actor.inPrison || actor.finished) dieLandedOffice = false;
  if (actor.pos < 0 || !state.offices.includes(actor.pos)) dieLandedOffice = false;

  if (dieLandedOffice && allowOffice && !state.ended) {
    // Office-trigger rules (e.g. "When anyone lands on an office, gain 1 ticket").
    const offRes = fireRules(state, { on: 'office', rollerId: actor.id, tile: actor.pos }, now);
    if (offRes.moves.length) {
      const offMoved = applyMoveEffects(state, offRes.moves, now);
      if (offMoved.has(actor.id)) dieLandedOffice = false;
    }
    if (!actor.finished && !actor.inPrison && state.offices.includes(actor.pos)) {
      emit(state, { type: 'office_landed', playerId: actor.id, playerName: actor.name, tile: actor.pos }, now);
      openOfficeChoice(state, actor, now);
    }
  }

  // Escaping by rolling the escape face grants an immediate extra roll.
  if (actualEscape && !actor.finished && !state.pending && !state.ended) {
    rollAndResolve(state, actor, { allowOffice, extra: true }, now);
  }
}

function completeTurn(state, now = Date.now()) {
  if (state.ended) return;
  state.pending = null;
  if (!anyActive(state)) {
    endGame(state, now, 'all_finished');
    return;
  }
  const order = state.turnOrder.filter((id) => state.players[id]);
  const curIdx = order.indexOf(state.currentId); // -1 if the current player left
  let nextId = null;
  for (let step = 1; step <= order.length; step++) {
    const idx = (((curIdx + step) % order.length) + order.length) % order.length;
    const cand = order[idx];
    const p = state.players[cand];
    if (p && !p.finished) {
      nextId = cand;
      break;
    }
  }
  if (!nextId) {
    endGame(state, now, 'all_finished');
    return;
  }
  state.round += 1;
  state.currentId = nextId;
  state.step = 'turn';
  setTurnTimer(state, now);
  emit(
    state,
    { type: 'turn_started', round: state.round, playerId: nextId, playerName: state.players[nextId].name },
    now,
  );
}

function startRace(state, now = Date.now()) {
  if (state.ended) return;
  const active = activePlayers(state);
  if (!active.length) {
    endGame(state, now, 'all_finished');
    return;
  }
  const ordered = active.slice().sort((a, b) => {
    const la = personalRule(a.personalRuleId)?.letters ?? 999;
    const lb = personalRule(b.personalRuleId)?.letters ?? 999;
    return la - lb || a.seat - b.seat;
  });
  state.turnOrder = ordered.map((p) => p.id);
  state.round = 1;
  state.currentId = state.turnOrder[0];
  state.step = 'turn';
  state.pending = null;
  setTurnTimer(state, now);
  emit(
    state,
    {
      type: 'race_started',
      round: 1,
      trackLength: state.trackLength,
      offices: state.offices,
      turnOrder: ordered.map((p) => ({
        id: p.id,
        name: p.name,
        letters: personalRule(p.personalRuleId)?.letters ?? null,
      })),
    },
    now,
  );
  emit(
    state,
    { type: 'turn_started', round: 1, playerId: state.currentId, playerName: state.players[state.currentId].name },
    now,
  );
}

function autoPickRemaining(state, now = Date.now()) {
  for (const id of state.order) {
    const p = state.players[id];
    if (!p || p.hasPicked) continue;
    const rid = p.hand?.[0];
    if (rid && personalRule(rid)) {
      p.personalRuleId = rid;
      p.hasPicked = true;
      p.pickSeq = ++state.pickSeq;
      state.ruleOrder.push(p.id);
      emit(
        state,
        {
          type: 'rule_picked',
          playerId: p.id,
          playerName: p.name,
          pickedCount: state.order.filter((pid) => state.players[pid]?.hasPicked).length,
          totalPlayers: state.order.length,
        },
        now,
      );
    }
  }
}

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------

function actChooseRule(state, actor, action, now) {
  if (state.step !== 'prep') return fail('The personal-rule draft has already closed.');
  if (actor.hasPicked) return fail('You already picked your personal rule.');
  const rid = String(action.ruleId || '');
  if (!Array.isArray(actor.hand) || !actor.hand.includes(rid)) return fail('Choose one of your four rule cards.');
  const card = personalRule(rid);
  if (!card) return fail('Unknown rule card.');
  actor.personalRuleId = rid;
  actor.hasPicked = true;
  actor.pickSeq = ++state.pickSeq;
  state.ruleOrder.push(actor.id);
  addNotice(
    state,
    actor.id,
    { type: 'rule_chosen', round: state.round, text: card.text, letters: card.letters },
    now,
  );
  const pickedCount = state.order.filter((id) => state.players[id]?.hasPicked).length;
  emit(
    state,
    { type: 'rule_picked', playerId: actor.id, playerName: actor.name, pickedCount, totalPlayers: state.order.length },
    now,
  );
  if (pickedCount >= state.order.length) startRace(state, now);
  return ok();
}

function actRoll(state, actor, now) {
  if (state.step !== 'turn' || state.currentId !== actor.id) return fail('It is not your turn to roll.');
  state.pending = null;
  rollAndResolve(state, actor, { allowOffice: true, extra: false }, now);
  if (state.ended) return ok();
  if (state.pending && state.step === 'office') return ok();
  completeTurn(state, now);
  return ok();
}

function actEscapeTicket(state, actor, now) {
  if (state.step !== 'turn' || state.currentId !== actor.id) return fail('It is not your turn.');
  if (!actor.inPrison) return fail('You are not in prison.');
  if (actor.tickets <= 0) return fail('You have no escape tickets.');
  actor.tickets -= 1;
  actor.inPrison = false;
  emit(state, { type: 'prison_escape', playerId: actor.id, playerName: actor.name, via: 'ticket' }, now);
  // Escaping triggers any escape rules (owners move; roller may move).
  const escRes = fireRules(state, { on: 'escape', rollerId: actor.id }, now);
  applyMoveEffects(state, escRes.moves, now);
  if (state.ended) return ok();
  if (actor.finished) {
    completeTurn(state, now);
    return ok();
  }
  // Then roll immediately.
  rollAndResolve(state, actor, { allowOffice: true, extra: true }, now);
  if (state.ended) return ok();
  if (state.pending && state.step === 'office') return ok();
  completeTurn(state, now);
  return ok();
}

function actOfficeChoice(state, actor, action, now) {
  if (state.step !== 'office' || !state.pending) return fail('There is no office choice right now.');
  if (state.pending.playerId !== actor.id) return fail('Only the player on the office chooses the benefit.');
  const choice = String(action.choice || '');
  const tile = state.pending.tile;
  if (choice === 'ticket') {
    actor.tickets += 1;
    emit(state, { type: 'office_resolved', playerId: actor.id, playerName: actor.name, choice, tile }, now);
    state.pending = null;
    completeTurn(state, now);
    return ok();
  }
  if (choice === 'roll_again') {
    emit(state, { type: 'office_resolved', playerId: actor.id, playerName: actor.name, choice, tile }, now);
    state.pending = null;
    state.step = 'turn';
    rollAndResolve(state, actor, { allowOffice: false, extra: true }, now);
    if (state.ended) return ok();
    if (state.pending) return ok();
    completeTurn(state, now);
    return ok();
  }
  if (choice === 'group_rule') {
    const rid = String(action.ruleId || '');
    const offered = state.pending.options?.groupRules || [];
    if (!offered.includes(rid)) return fail('Choose one of the offered group rules.');
    const card = groupRule(rid);
    if (!card) return fail('Unknown group rule.');
    state.groupRuleId = rid;
    emit(
      state,
      {
        type: 'group_rule_changed',
        ruleId: card.id,
        ruleText: card.text,
        category: card.category,
        byId: actor.id,
        byName: actor.name,
        tile,
      },
      now,
    );
    emit(
      state,
      { type: 'office_resolved', playerId: actor.id, playerName: actor.name, choice, tile, ruleId: card.id },
      now,
    );
    state.pending = null;
    completeTurn(state, now);
    return ok();
  }
  return fail('Choose an office benefit.');
}

export function handleAction(state, playerId, action, now = Date.now()) {
  if (!action || typeof action !== 'object') return fail('Invalid action.');
  if (state.ended) return fail('The game has ended.');
  if (state.step === 'idle') return fail('The game has not started yet.');
  const actor = state.players[playerId];
  if (!actor) return fail('Unknown player.');
  const type = action.type;

  if (state.step === 'prep') {
    if (type !== 'choose_personal_rule') return fail('Pick your personal rule first.');
    return actChooseRule(state, actor, action, now);
  }
  if (state.step === 'turn') {
    if (state.currentId !== actor.id) {
      const cur = state.players[state.currentId];
      return fail(`It is ${cur?.name || 'another player'}'s turn.`);
    }
    if (type === 'roll') return actRoll(state, actor, now);
    if (type === 'escape') return actEscapeTicket(state, actor, now);
    return fail('Roll the die (or spend a ticket if you are in prison).');
  }
  if (state.step === 'office') {
    if (state.pending?.playerId !== actor.id) {
      return fail('Wait for the office choice to be made.');
    }
    if (type !== 'office_choice') return fail('Choose an office benefit.');
    return actOfficeChoice(state, actor, action, now);
  }
  return fail('The game is not accepting actions right now.');
}

// ---------------------------------------------------------------------------
// Timer & host actions
// ---------------------------------------------------------------------------

function autoResolveTurn(state, now) {
  const actor = state.players[state.currentId];
  if (!actor) return;
  rollAndResolve(state, actor, { allowOffice: true, extra: false }, now);
  if (state.ended) return;
  if (state.pending && state.step === 'office') return;
  completeTurn(state, now);
}

export function onTimer(state, now = Date.now()) {
  if (state.ended) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;
  if (state.step === 'prep') {
    autoPickRemaining(state, now);
    startRace(state, now);
    return;
  }
  if (state.step === 'turn') {
    autoResolveTurn(state, now);
    return;
  }
  if (state.step === 'office') {
    const actor = state.players[state.pending?.playerId];
    if (!actor) {
      state.pending = null;
      completeTurn(state, now);
      return;
    }
    actOfficeChoice(state, actor, { type: 'office_choice', choice: 'ticket' }, now);
  }
}

export function handleHostAction(state, action, now = Date.now()) {
  const type = action?.type;
  if (type === 'startRound') return fail('Rules Race runs continuously — there is no round waiting to start.');
  if (state.ended) return fail('The game has ended.');
  if (type === 'pause' || type === 'resume') {
    if (state.step === 'idle') return fail('The game has not started yet.');
    const t = state.timer;
    if (type === 'pause') {
      if (t.paused) return fail('The clock is already paused.');
      if (!t.endsAt) return fail('There is no running clock.');
      t.remainingMs = Math.max(0, t.endsAt - now);
      t.endsAt = null;
      t.paused = true;
    } else {
      if (!t.paused) return fail('The clock is not paused.');
      t.endsAt = now + (t.remainingMs || 0);
      t.remainingMs = null;
      t.paused = false;
    }
    return ok();
  }
  if (type === 'endRound') {
    // Force the current step to resolve with its default outcome.
    if (state.step === 'idle') return fail('The game has not started yet.');
    if (state.step === 'prep') {
      autoPickRemaining(state, now);
      startRace(state, now);
      return ok();
    }
    if (state.step === 'turn') {
      autoResolveTurn(state, now);
      return ok();
    }
    if (state.step === 'office') {
      const actor = state.players[state.pending?.playerId];
      if (actor) actOfficeChoice(state, actor, { type: 'office_choice', choice: 'ticket' }, now);
      else {
        state.pending = null;
        completeTurn(state, now);
      }
      return ok();
    }
    return fail('There is nothing to resolve right now.');
  }
  return fail('Unknown host action.');
}

/**
 * Host action: exclude a player mid-game. Their token and personal rule leave
 * the race; if it was their turn (or their office choice), the turn passes on.
 */
export function excludePlayer(state, playerId, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  if (!state.players?.[playerId] || !state.order?.includes(playerId)) return ok();
  if (state.order.length <= 1) return fail('Cannot exclude the last remaining player.');
  const wasCurrent = state.currentId === playerId;
  state.order = state.order.filter((id) => id !== playerId);
  state.turnOrder = state.turnOrder.filter((id) => id !== playerId);
  state.ruleOrder = state.ruleOrder.filter((id) => id !== playerId);
  delete state.players[playerId];
  delete state.hand[playerId];
  state.notices = state.notices.filter((n) => n.to !== playerId);
  state.finishOrder = state.finishOrder.filter((id) => id !== playerId);
  if (!state.order.length) {
    endGame(state, now, 'last_player');
    return ok();
  }
  if (state.step === 'idle') return ok();
  if (state.step === 'prep') {
    if (state.order.every((id) => state.players[id]?.hasPicked)) {
      startRace(state, now);
    }
    return ok();
  }
  if (state.pending?.playerId === playerId) state.pending = null;
  if (wasCurrent) {
    completeTurn(state, now);
  }
  return ok();
}

// ---------------------------------------------------------------------------
// Scoring & result
// ---------------------------------------------------------------------------

function rankPlayers(state) {
  const list = state.order.map((id) => state.players[id]).filter(Boolean);
  return list.sort((a, b) => {
    if (a.finished && b.finished) return a.finishOrder - b.finishOrder;
    if (a.finished) return -1;
    if (b.finished) return 1;
    return b.pos - a.pos || b.tickets - a.tickets || a.seat - b.seat;
  });
}

function ordinal(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  const s = ['th', 'st', 'nd', 'rd'];
  const mod = v % 100;
  return v + (s[(mod - 20) % 10] || s[mod] || s[0]);
}

function computeResult(state, reason) {
  const ranked = rankPlayers(state);
  const n = ranked.length;
  const gcard = state.groupRuleId ? groupRule(state.groupRuleId) : null;
  const points = {};
  const players = ranked.map((p, i) => {
    const rank = i + 1;
    const delta = payoutFor(rank, n);
    points[p.id] = delta;
    const card = p.personalRuleId ? personalRule(p.personalRuleId) : null;
    const status = p.finished ? `Finished ${ordinal(p.finishOrder)}` : `Tile ${p.pos}/${state.trackLength}`;
    return {
      id: p.id,
      name: p.name,
      rank,
      seat: p.seat,
      pos: p.pos,
      finished: p.finished,
      finishOrder: p.finishOrder,
      inPrison: p.inPrison,
      tickets: p.tickets,
      letters: card?.letters ?? null,
      ruleId: p.personalRuleId,
      ruleText: card?.text || null,
      ruleFiredCount: p.ruleFiredCount || 0,
      points: delta,
      team: rank === 1 ? 'champion' : null,
      detail: `${status} · ${p.ruleFiredCount || 0} rule fire${(p.ruleFiredCount || 0) === 1 ? '' : 's'}${card ? ` · “${card.text}”` : ''}`,
    };
  });
  const top = players[0];
  const finishedCount = state.finishOrder.length;
  return {
    winner: 'champion',
    winnerId: top?.id ?? null,
    winnerName: top?.name ?? '',
    winnerLabel: top ? `${top.name} wins Rules Race` : 'Rules Race complete',
    headline: top ? `${top.name.toUpperCase()} WINS RULES RACE` : 'RULES RACE COMPLETE',
    subline: `${finishedCount} of ${n} finished a ${state.trackLength}-tile track${gcard ? ` · Group rule: “${gcard.text}”` : ' · No group rule set'}`,
    reason,
    round: state.round,
    trackLength: state.trackLength,
    offices: state.offices,
    groupRule: gcard ? { id: gcard.id, text: gcard.text, category: gcard.category } : null,
    finishOrder: state.finishOrder
      .map((id) => players.find((p) => p.id === id))
      .filter(Boolean)
      .map((p) => ({ id: p.id, name: p.name, place: p.finishOrder })),
    points,
    players,
  };
}

function endGame(state, now, reason) {
  if (state.ended) return;
  state.ended = true;
  state.endedAt = now;
  state.step = 'ended';
  state.pending = null;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;
  state.result = computeResult(state, reason);
  emit(
    state,
    {
      type: 'game_over',
      round: state.round,
      winnerId: state.result.winnerId,
      winnerName: state.result.winnerName,
      headline: state.result.headline,
      reason,
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Views (redacted, per audience)
// ---------------------------------------------------------------------------

function groupRulePublic(state) {
  if (!state.groupRuleId) return null;
  const card = groupRule(state.groupRuleId);
  return card ? { id: card.id, text: card.text, category: card.category } : null;
}

function publicPlayer(state, id) {
  const p = state.players[id];
  if (!p) return null;
  const card = p.personalRuleId ? personalRule(p.personalRuleId) : null;
  return {
    id: p.id,
    name: p.name,
    seat: p.seat,
    pos: p.pos,
    inPrison: p.inPrison,
    tickets: p.tickets,
    finished: p.finished,
    finishOrder: p.finishOrder,
    hasPicked: p.hasPicked,
    ruleLetters: state.step === 'prep' ? null : card?.letters ?? null,
    ruleFiredCount: p.ruleFiredCount || 0,
    isCurrent: state.currentId === p.id && !state.ended,
    isPending: state.pending?.playerId === p.id,
  };
}

function turnOrderPublic(state) {
  return state.turnOrder
    .map((id) => state.players[id])
    .filter(Boolean)
    .map((p) => ({
      id: p.id,
      name: p.name,
      letters: p.personalRuleId ? personalRule(p.personalRuleId)?.letters ?? null : null,
      finished: p.finished,
      finishOrder: p.finishOrder,
    }));
}

function publicFeed(state) {
  const lines = [];
  const events = state.events || [];
  for (let i = events.length - 1; i >= 0 && lines.length < 16; i--) {
    const ev = events[i];
    if (ev.type === 'roll') {
      lines.push({
        tone: 'roll',
        tag: 'DICE',
        text: `${ev.playerName} rolled ${faceLabel(ev.face)}${ev.extra ? ' (bonus roll)' : ''}`,
      });
    } else if (ev.type === 'rule_fired') {
      if (ev.kind === 'personal') {
        lines.push({ tone: 'personal', tag: 'PERSONAL RULE', text: `${ev.ownerName}'s personal rule fired` });
      } else {
        lines.push({ tone: 'group', tag: 'GROUP RULE', text: `Group rule fired — ${ev.ruleText}` });
      }
    } else if (ev.type === 'office_landed') {
      lines.push({ tone: 'office', tag: 'OFFICE', text: `${ev.playerName} landed on office tile ${ev.tile}` });
    } else if (ev.type === 'group_rule_changed') {
      lines.push({ tone: 'group', tag: 'NEW GROUP RULE', text: `${ev.byName} set the group rule: “${ev.ruleText}”` });
    } else if (ev.type === 'player_finished') {
      lines.push({ tone: 'finish', tag: 'FINISH', text: `${ev.playerName} finished in place ${ordinal(ev.place)}` });
    } else if (ev.type === 'player_imprisoned') {
      lines.push({ tone: 'prison', tag: 'PRISON', text: `${ev.playerName} was sent to the prison cell` });
    } else if (ev.type === 'prison_escape') {
      lines.push({
        tone: 'escape',
        tag: 'ESCAPE',
        text: `${ev.playerName} escaped prison${ev.via === 'ticket' ? ' with a ticket' : ''}`,
      });
    } else if (ev.type === 'race_started') {
      lines.push({
        tone: 'round',
        tag: 'RACE',
        text: `Race started — ${ev.turnOrder.map((t) => t.name).join(' → ')}`,
      });
    } else if (ev.type === 'prep_started') {
      lines.push({ tone: 'round', tag: 'PREP', text: `Pick 1 of ${ev.handSize} personal rule cards` });
    } else if (ev.type === 'game_over') {
      lines.push({ tone: 'finish', tag: 'GAME OVER', text: `${ev.winnerName} wins Rules Race` });
    }
  }
  if (!lines.length) {
    lines.push({
      tone: 'round',
      tag: 'READY',
      text: state.round < 1 ? 'Waiting for the host to begin the race.' : 'Pick your personal rule to begin.',
    });
  }
  return lines.slice(0, 12);
}

function hostSummary(state) {
  const finished = state.finishOrder.length;
  const n = state.order.length;
  const cur = state.currentId ? state.players[state.currentId] : null;
  const gcard = state.groupRuleId ? groupRule(state.groupRuleId) : null;
  const stepLabel =
    state.step === 'prep'
      ? 'CHOOSE PERSONAL RULES'
      : state.step === 'office'
        ? `OFFICE CHOICE · ${state.players[state.pending?.playerId]?.name || ''}`
        : state.step === 'turn'
          ? `ROLL · ${cur?.name || ''}`
          : state.step === 'ended'
            ? 'GAME OVER'
            : 'GET READY';
  const ranked = rankPlayers(state).map((p, i) => {
    const status = p.finished ? `Finished ${ordinal(p.finishOrder)}` : `Tile ${p.pos}/${state.trackLength}`;
    return {
      rank: i + 1,
      name: p.name,
      right: p.finished ? 'FINISHED' : `TILE ${p.pos}`,
      sub: `${status}${p.inPrison ? ' · in prison' : ''} · ${p.tickets} ticket${p.tickets === 1 ? '' : 's'} · ${p.ruleFiredCount || 0} rule fire${p.ruleFiredCount === 1 ? '' : 's'}`,
    };
  });
  return {
    stepLabel,
    hint:
      state.step === 'prep'
        ? 'Players are choosing their secret personal rule on their phones. When the timer ends (or you force the step) the race starts in rule-letter order.'
        : state.step === 'office'
          ? 'The player on the office chooses a benefit — escape ticket, bonus roll, or a new group rule. The timer or Force defaults to an escape ticket.'
          : 'When the turn timer hits zero (or you force the step) the current player auto-rolls. Pause or resume the clock any time; the race ends when everyone reaches the finish tile.',
    stats: [
      { label: 'Track', value: `${state.trackLength} tiles` },
      { label: 'Current', value: cur ? `${cur.name}` : '—' },
      { label: 'Finished', value: `${finished}/${n}` },
      { label: 'Group rule', value: gcard ? 'Active' : 'None' },
    ],
    feed: publicFeed(state),
    roster: ranked,
  };
}

function dealView(state, ctx) {
  return {
    phase: 'dealing',
    trackLength: state.trackLength,
    finishTile: state.finishTile,
    offices: state.offices,
    totalPlayers: ctx.totalPlayers ?? state.order.length,
    drawnCount: ctx.drawnCount ?? 0,
    roundMs: 0,
    timer: state.timer,
  };
}

/** Public view — safe for the TV and every client. Never contains personal rule text. */
export function publicView(state, ctx = {}) {
  if (ctx.phase === 'dealing' || state.round < 1 || state.step === 'idle') {
    const listed = state.order.map((id) => state.players[id]).filter(Boolean);
    return {
      ...dealView(state, ctx),
      host: {
        hint: 'Everyone taps the card on their phone to draw their private racer seat. Once every phone has drawn, begin Round 1 — the personal-rule draft opens.',
      },
      players: listed.map((p) => ({ id: p.id, name: p.name })),
    };
  }
  const pending = state.pending
    ? {
        type: 'office',
        playerId: state.pending.playerId,
        playerName: state.players[state.pending.playerId]?.name || null,
        tile: state.pending.tile,
        optionCount: state.pending.options?.groupRules?.length || 0,
      }
    : null;
  return {
    phase: state.ended ? 'ended' : 'playing',
    ended: state.ended,
    round: state.round,
    step: state.step,
    trackLength: state.trackLength,
    finishTile: state.finishTile,
    offices: state.offices,
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    currentPlayerId: state.currentId,
    currentPlayerName: state.currentId ? state.players[state.currentId]?.name || null : null,
    pending,
    groupRule: groupRulePublic(state),
    turnOrder: turnOrderPublic(state),
    finishOrder: state.finishOrder
      .map((id) => state.players[id])
      .filter(Boolean)
      .map((p) => ({ id: p.id, name: p.name, place: p.finishOrder })),
    players: state.order.map((id) => publicPlayer(state, id)).filter(Boolean),
    lastRoll: state.lastRoll
      ? {
          playerId: state.lastRoll.playerId,
          playerName: state.lastRoll.playerName,
          face: state.lastRoll.face,
          extra: !!state.lastRoll.extra,
          round: state.lastRoll.round,
        }
      : null,
    events: state.events,
    host: hostSummary(state),
    result: state.ended ? state.result : null,
  };
}

/** Private view for one player. Own personal rule/hand only; other rules stay hidden. */
export function playerView(state, playerId, ctx = {}) {
  const actor = state.players[playerId];
  if (!actor) return null;

  if (ctx.phase === 'dealing' || state.round < 1 || state.step === 'idle') {
    const base = {
      ...dealView(state, ctx),
      drawn: !!ctx.drawn,
      you: null,
      players: state.order.map((id) => ({
        id,
        name: state.players[id].name,
        ...(id === playerId && ctx.drawn ? { seat: state.players[id].seat } : {}),
        drawn: id === playerId ? !!ctx.drawn : undefined,
        isYou: id === playerId,
      })),
    };
    if (ctx.drawn) {
      base.you = {
        id: actor.id,
        name: actor.name,
        seat: actor.seat,
        racerNumber: actor.seat,
      };
    }
    return base;
  }

  const ended = state.ended;
  const isCurrent = state.currentId === playerId && state.step === 'turn';
  const isOffice = state.step === 'office' && state.pending?.playerId === playerId;
  const ownCard = actor.personalRuleId ? personalRule(actor.personalRuleId) : null;
  const offCards = isOffice
    ? (state.pending?.options?.groupRules || [])
        .map((id) => groupRule(id))
        .filter(Boolean)
        .map((c) => ({ id: c.id, text: c.text, category: c.category, letters: c.letters }))
    : null;

  const you = {
    id: actor.id,
    name: actor.name,
    seat: actor.seat,
    racerNumber: actor.seat,
    pos: actor.pos,
    inPrison: actor.inPrison,
    tickets: actor.tickets,
    finished: actor.finished,
    finishOrder: actor.finishOrder,
    ruleFiredCount: actor.ruleFiredCount || 0,
    hasPicked: actor.hasPicked,
    personalRule: ownCard
      ? {
          id: ownCard.id,
          text: ownCard.text,
          letters: ownCard.letters,
          category: ownCard.category,
          justFired: false,
        }
      : null,
    hand:
      state.step === 'prep' && !actor.hasPicked
        ? (actor.hand || [])
            .map((id) => personalRule(id))
            .filter(Boolean)
            .map((c) => ({ id: c.id, text: c.text, letters: c.letters, category: c.category }))
        : null,
    canPickRule: !ended && state.step === 'prep' && !actor.hasPicked,
    isYourTurn: isCurrent,
    canRoll: !ended && isCurrent && !actor.finished,
    canEscape: !ended && isCurrent && actor.inPrison && actor.tickets > 0,
    canChooseOffice: !ended && isOffice,
    officeOptions: isOffice
      ? {
          tile: state.pending.tile,
          groupRules: offCards,
        }
      : null,
    pendingOffice: state.pending && state.pending.playerId !== playerId
      ? {
          playerId: state.pending.playerId,
          playerName: state.players[state.pending.playerId]?.name || 'Another player',
          tile: state.pending.tile,
        }
      : null,
  };

  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    step: state.step,
    trackLength: state.trackLength,
    finishTile: state.finishTile,
    offices: state.offices,
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    groupRule: groupRulePublic(state),
    currentPlayerId: state.currentId,
    currentPlayerName: state.currentId ? state.players[state.currentId]?.name || null : null,
    turnOrder: turnOrderPublic(state),
    finishOrder: state.finishOrder
      .map((id) => state.players[id])
      .filter(Boolean)
      .map((p) => ({ id: p.id, name: p.name, place: p.finishOrder })),
    players: state.order.map((id) => {
      const row = publicPlayer(state, id);
      return { ...row, isYou: id === playerId, isCurrent: state.currentId === id && state.step === 'turn' };
    }),
    lastRoll: state.lastRoll
      ? {
          playerId: state.lastRoll.playerId,
          playerName: state.lastRoll.playerName,
          face: state.lastRoll.face,
          extra: !!state.lastRoll.extra,
          round: state.lastRoll.round,
        }
      : null,
    events: state.events,
    notices: state.notices.filter((n) => n.to === playerId).map(({ to, ...rest }) => rest),
    you,
    result: ended ? state.result : null,
  };
}

// Human-readable description of a successful player action for the privileged
// action log (admin always; host when the admin shares the log).
export function describePlayerAction(state, playerId, action, result = null) {
  const actor = state?.players?.[playerId];
  if (!actor || !action) return null;
  switch (action.type) {
    case 'choose_personal_rule': {
      const card = personalRule(action.ruleId);
      return {
        kind: 'rule',
        text: card ? `chose personal rule “${card.text}” (${card.letters} letters)` : 'chose a personal rule',
      };
    }
    case 'roll': {
      const lr = state.lastRoll;
      return {
        kind: 'roll',
        text: lr ? `rolled ${faceLabel(lr.face)}` : 'rolled the die',
      };
    }
    case 'escape': {
      const lr = state.lastRoll;
      return {
        kind: 'roll',
        text: lr ? `spent an escape ticket and rolled ${faceLabel(lr.face)}` : 'spent an escape ticket',
      };
    }
    case 'office_choice': {
      if (action.choice === 'ticket') return { kind: 'office', text: 'took an escape ticket from the office' };
      if (action.choice === 'roll_again') return { kind: 'office', text: 'took a bonus roll from the office' };
      if (action.choice === 'group_rule') {
        const card = groupRule(action.ruleId);
        return {
          kind: 'office',
          text: card ? `changed the group rule to “${card.text}”` : 'changed the group rule',
        };
      }
      return { kind: 'office', text: 'made an office choice' };
    }
    default:
      return { kind: 'action', text: String(action.type || 'action') };
  }
}

export function isEnded(state) {
  return !!state?.ended;
}

export { PERSONAL_RULES, GROUP_RULES, personalRule, groupRule, letterCount };

export default {
  meta,
  createGame,
  beginRound1,
  handleAction,
  handleHostAction,
  onTimer,
  excludePlayer,
  describePlayerAction,
  isEnded,
  publicView,
  playerView,
};
