// Rules Race — pure rules engine (no I/O, deterministic given inputs).
// Adapted from The Devil's Plan S1 Day 2 for 2+ phone players + a shared TV (no upper limit).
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
//       - Rules fire with group precedence: the current group rule (public,
//         set at an office) fires first and overrides conflicting personal-rule
//         effects on the same player, followed by matching personal rules in
//         registration order. Personal rules watching "anyone" only apply to
//         other players (never the rule's owner). Group rules may also counter
//         personal-rule outcomes ("Whenever anyone [does X] due to a personal
//         rule, ...").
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
  buildPersonalRule,
  buildGroupRule,
  cardCategoryLabel,
  letterCount,
} from './rules.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = Infinity;
export const HAND_SIZE = 4;
export const RULE_CHANGE_EVERY = 3; // full race rounds between personal-rule change windows
export const OFFICE_COUNT = 3;
export const STANDARD_DIE = Object.freeze(['1', '1', '2', '3', 'prison', 'escape']);
export const TRACK_CHOICES = Object.freeze([20, 24, 28, 32]);
// Old rooms/tests may still use these shorter track lengths; host setup only offers TRACK_CHOICES.
const LEGACY_TRACK_CHOICES = Object.freeze([10, 14, 18]);
export const TURN_SECOND_CHOICES = Object.freeze([30, 40, 60, 90]);
export const OFFICE_SECOND_CHOICES = Object.freeze([45, 60, 90, 120]);
export const PREP_SECOND_CHOICES = Object.freeze([60, 90, 120]);
export const CHANGE_SECOND_CHOICES = Object.freeze([30, 60, 90, 120]);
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
  maxPlayers: null,
  playersLabel: '2+ players',
  durationLabel: '20–35 min',
  accent: '#E6A83A',
  tournament: { minBatchSize: 2, idealBatchSize: 6, maxBatchSize: 8 },
  optionDefs: [
    {
      key: 'trackLength',
      label: 'Race length',
      type: 'select',
      default: 20,
      choices: [
        { value: 20, label: '20 tiles — standard' },
        { value: 24, label: '24 tiles — long' },
        { value: 28, label: '28 tiles — marathon' },
        { value: 32, label: '32 tiles — epic' },
      ],
    },
    {
      key: 'turnSeconds',
      label: 'Turn timer (roll)',
      type: 'select',
      default: 40,
      choices: [
        { value: 30, label: '30 seconds' },
        { value: 40, label: '40 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
      ],
    },
    {
      key: 'officeSeconds',
      label: 'Office / Group rule timer',
      type: 'select',
      default: 90,
      choices: [
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes' },
      ],
    },
    {
      key: 'prepSeconds',
      label: 'Rule draft timer',
      type: 'select',
      default: 90,
      choices: [
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes' },
      ],
    },
    {
      key: 'changeSeconds',
      label: 'Rule change timer',
      type: 'select',
      default: 60,
      choices: [
        { value: 30, label: '30 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes' },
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

/** Three evenly spaced office tiles strictly inside the track. */
export function officeTilesFor(trackLength) {
  const L = Number(trackLength);
  const raw = [0.22, 0.5, 0.78].map((f) => Math.round(L * f));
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
  if (totalPlayers === 2) return POINTS_PAYOUT.last;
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

/**
 * State-aware rule lookups: a built rule lives in state.customRules (a plain
 * object so it survives JSON KV serialization); anything else resolves from the
 * curated pool.
 */
export function resolvePersonalRule(state, id) {
  if (!id) return null;
  const custom = state?.customRules?.[id];
  if (custom && custom.kind === 'personal') return custom;
  return personalRule(id);
}

export function resolveGroupRule(state, id) {
  if (!id) return null;
  const custom = state?.customRules?.[id];
  if (custom && custom.kind === 'group') return custom;
  return groupRule(id);
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Player count must be at least ${MIN_PLAYERS}.`);
  }
  const requestedTrack = Number(options.trackLength);
  const trackLength = TRACK_CHOICES.includes(requestedTrack) || LEGACY_TRACK_CHOICES.includes(requestedTrack) ? requestedTrack : 20;
  const turnSeconds = TURN_SECOND_CHOICES.includes(Number(options.turnSeconds)) ? Number(options.turnSeconds) : 40;
  const officeSeconds = OFFICE_SECOND_CHOICES.includes(Number(options.officeSeconds)) ? Number(options.officeSeconds) : 90;
  const prepSeconds = PREP_SECOND_CHOICES.includes(Number(options.prepSeconds)) ? Number(options.prepSeconds) : 90;
  const changeSeconds = CHANGE_SECOND_CHOICES.includes(Number(options.changeSeconds)) ? Number(options.changeSeconds) : 60;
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
    raceRound: 1, // full race rounds: a round completes when every active player has rolled
    roundActed: [], // player ids who have completed a turn in the current raceRound
    step: 'idle', // idle | prep | turn | office | change | ended
    trackLength,
    finishTile: trackLength,
    offices,
    options: { trackLength, turnSeconds, officeSeconds, prepSeconds, changeSeconds },
    durations: {
      prep: prepSeconds * 1000,
      turn: turnSeconds * 1000,
      office: officeSeconds * 1000,
      change: changeSeconds * 1000,
    },
    roundMs: 0,
    timer: { endsAt: null, remainingMs: null, paused: false },
    order: [],
    players: {},
    turnOrder: [],
    currentId: null,
    pending: null, // { type:'office', playerId, tile, options:{ groupRules:[id,id] } }
    changeAfterRound: null, // set while step === 'change' (after every 3 complete rounds)
    awaitingNextRound: false, // true between full rounds — the host presses Start Round
    awaitingRound: null,
    groupRuleId: null,
    customRules: {}, // built rules by id (plain object so it survives JSON KV serialization)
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
      changeDone: false,
      turnLetters: null,
      ruleFiredCount: 0,
      skipTurns: 0,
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
  state.raceRound = 1;
  state.roundActed = [];
  state.changeAfterRound = null;
  for (const p of Object.values(state.players)) p.changeDone = false;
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
  if (!isGroup) {
    if (trigger.who === 'self' && !isOwnerRoller) return false;
    // Personal rules watching "anyone" only apply to OTHER players, never the owner.
    if (trigger.who === 'any' && isOwnerRoller) return false;
  }
  if (trigger.on !== ctx.on) return false;
  if (ctx.on === 'roll') return Array.isArray(trigger.faces) && trigger.faces.includes(ctx.face);
  if (ctx.on === 'personal_rule') {
    return trigger.action === 'any' || trigger.action === ctx.personalAction;
  }
  return true;
}

function collectFirings(state, ctx) {
  const out = [];
  // Group rule fires FIRST (higher precedence than personal rules).
  // Meta group rules (`on: 'personal_rule'`) are evaluated right after personal rules resolve.
  if (state.groupRuleId) {
    const gcard = resolveGroupRule(state, state.groupRuleId);
    if (gcard && gcard.trigger?.on !== 'personal_rule' && matchesTrigger(gcard.trigger, ctx, null, true)) {
      out.push({ kind: 'group', card: gcard, owner: null, targetId: ctx.rollerId });
    }
  }
  for (const ownerId of state.ruleOrder) {
    const owner = state.players[ownerId];
    if (!owner || !owner.personalRuleId || owner.finished) continue;
    const card = resolvePersonalRule(state, owner.personalRuleId);
    if (!card) continue;
    if (!matchesTrigger(card.trigger, ctx, owner.id, false)) continue;
    out.push({ kind: 'personal', card, owner, targetId: owner.id });
  }
  return out;
}

/**
 * Who a sabotage-style effect hits: group rules always hit the roller; a
 * personal rule with who:'any' hits the roller, a personal who:'self' rule
 * hits its owner.
 */
function ruleTargetId(firing, ctx) {
  if (firing.kind === 'group') return ctx.rollerId;
  return firing.card.trigger?.who === 'any' ? ctx.rollerId : firing.owner.id;
}

/**
 * Fire every matching rule for an event: the group rule fires FIRST and takes
 * precedence over conflicting personal-rule effects on the same player,
 * followed by personal rules in registration order. Also records personal-rule
 * actions so meta group rules (`on: 'personal_rule'`) can react cleanly.
 */
function fireRules(state, ctx, now) {
  const firings = collectFirings(state, ctx);
  const moves = [];
  const retreats = [];
  const personalEvents = [];
  let ignorePrison = false;
  let ignorePrisonN = 0;
  let groupIgnorePrison = false;

  // Track which targets the group rule acted on so conflicting personal-rule
  // effects on the same target are superseded by group-rule precedence.
  const groupMoves = new Set();
  const groupRetreats = new Set();
  const groupTicketGains = new Set();
  const groupTicketLosses = new Set();

  // Public group-rule source fields only — personal rule ids/texts stay secret.
  const groupSource = (f) => (f.kind === 'group' ? { sourceId: f.card.id, sourceName: f.card.text } : {});

  function isSupersededByGroup(f) {
    if (f.kind !== 'personal') return false;
    const eff = f.card.effect || {};
    if (eff.type === 'ignore_prison' && f.targetId === ctx.rollerId && groupIgnorePrison) return true;
    if (eff.type === 'move' && groupRetreats.has(f.targetId)) return true;
    if (eff.type === 'retreat' && groupMoves.has(ruleTargetId(f, ctx))) return true;
    if (eff.type === 'ticket' && groupTicketLosses.has(f.targetId)) return true;
    if (eff.type === 'lose_tickets' && groupTicketGains.has(ruleTargetId(f, ctx))) return true;
    if (eff.type === 'steal_ticket') {
      const victimId = ctx.rollerId;
      const thiefId = f.owner?.id;
      if (groupTicketGains.has(victimId) || groupTicketLosses.has(thiefId)) return true;
    }
    return false;
  }

  for (const f of firings) {
    const eff = f.card.effect || {};
    if (isSupersededByGroup(f)) {
      addNotice(
        state,
        f.owner.id,
        {
          type: 'rule_superseded',
          round: state.round,
          kind: 'personal',
          text: f.card.text,
          reason: 'Group rule took precedence.',
        },
        now,
      );
      continue;
    }
    if (f.kind === 'personal') {
      f.owner.ruleFiredCount = (f.owner.ruleFiredCount || 0) + 1;
      emit(state, { type: 'rule_fired', kind: 'personal', ownerId: f.owner.id, ownerName: f.owner.name }, now);
      personalEvents.push({ action: 'any', subjectId: f.owner.id, ownerId: f.owner.id });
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
      if (f.kind === 'group') groupMoves.add(f.targetId);
      moves.push({ targetId: f.targetId, n: Number(eff.n) || 0, kind: f.kind });
    } else if (eff.type === 'ticket') {
      const t = state.players[f.targetId];
      if (t && !t.finished) {
        const n = Number(eff.n) || 0;
        t.tickets += n;
        if (f.kind === 'group') groupTicketGains.add(t.id);
        else if (n > 0) personalEvents.push({ action: 'ticket', subjectId: t.id, ownerId: f.owner?.id });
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
        if (f.kind === 'group') groupTicketGains.add(p.id);
      }
      emit(
        state,
        { type: 'ticket_gained', playerId: null, targetId: f.targetId, amount: n, reason: 'others', kind: f.kind },
        now,
      );
    } else if (eff.type === 'ignore_prison') {
      if (f.targetId === ctx.rollerId) {
        const n = Number(eff.n) || 1;
        if (f.kind === 'group') {
          ignorePrison = true;
          groupIgnorePrison = true;
          ignorePrisonN = n;
        } else if (!groupIgnorePrison) {
          ignorePrison = true;
          ignorePrisonN = Math.max(ignorePrisonN, n);
          personalEvents.push({ action: 'ignore_prison', subjectId: ctx.rollerId, ownerId: f.owner?.id });
        }
      }
    } else if (eff.type === 'retreat') {
      const tid = ruleTargetId(f, ctx);
      if (f.kind === 'group') groupRetreats.add(tid);
      retreats.push({ targetId: tid, n: Number(eff.n) || 0, kind: f.kind });
    } else if (eff.type === 'lose_tickets') {
      const tid = ruleTargetId(f, ctx);
      if (f.kind === 'group') groupTicketLosses.add(tid);
      const target = state.players[tid];
      if (target && !target.finished && target.tickets > 0) {
        const amount =
          eff.n === 'all' ? target.tickets : Math.min(target.tickets, Math.max(0, Number(eff.n) || 0));
        if (amount > 0) {
          target.tickets -= amount;
          if (f.kind === 'personal') {
            personalEvents.push({ action: 'lose_tickets', subjectId: target.id, ownerId: f.owner?.id });
          }
          emit(
            state,
            {
              type: 'tickets_lost',
              playerId: target.id,
              playerName: target.name,
              amount,
              all: eff.n === 'all',
              kind: f.kind,
              ...groupSource(f),
            },
            now,
          );
        }
      }
    } else if (eff.type === 'lose_tickets_others') {
      const n = Math.max(1, Number(eff.n) || 1);
      for (const p of activePlayers(state)) {
        if (p.id === ctx.rollerId) continue;
        if (f.kind === 'group') groupTicketLosses.add(p.id);
        if (p.tickets <= 0) continue;
        const amount = Math.min(p.tickets, n);
        p.tickets -= amount;
        emit(
          state,
          {
            type: 'tickets_lost',
            playerId: p.id,
            playerName: p.name,
            amount,
            all: false,
            kind: f.kind,
            via: 'others',
            ...groupSource(f),
          },
          now,
        );
      }
    } else if (eff.type === 'skip_turn') {
      const target = state.players[ruleTargetId(f, ctx)];
      if (target && !target.finished) {
        const amount = Math.max(1, Number(eff.n) || 1);
        target.skipTurns = Math.min(6, (target.skipTurns || 0) + amount);
        if (f.kind === 'personal') {
          personalEvents.push({ action: 'skip_turn', subjectId: target.id, ownerId: f.owner?.id });
        }
        emit(
          state,
          {
            type: 'turn_skip_set',
            playerId: target.id,
            playerName: target.name,
            amount,
            turns: target.skipTurns,
            kind: f.kind,
            ...groupSource(f),
          },
          now,
        );
      }
    } else if (eff.type === 'steal_ticket') {
      // Personal, who:'any' only: the owner steals from the roller.
      const thief = f.owner;
      const victim = state.players[ctx.rollerId];
      if (
        thief &&
        !thief.finished &&
        victim &&
        !victim.finished &&
        victim.id !== thief.id &&
        victim.tickets > 0
      ) {
        const amount = Math.min(1, victim.tickets);
        victim.tickets -= amount;
        thief.tickets += amount;
        personalEvents.push({ action: 'steal_ticket', subjectId: thief.id, ownerId: thief.id });
        personalEvents.push({ action: 'lose_tickets', subjectId: victim.id, ownerId: thief.id });
        emit(
          state,
          {
            type: 'ticket_stolen',
            fromId: victim.id,
            fromName: victim.name,
            toId: thief.id,
            toName: thief.name,
            amount,
            kind: 'personal',
          },
          now,
        );
      }
    }
  }
  return { moves, retreats, ignorePrison, ignorePrisonN, firings, personalEvents };
}

/**
 * Evaluate a meta group rule (`trigger.on === 'personal_rule'`) whenever any
 * player performed a matching action due to a personal rule. Returns the set
 * of player ids whose board position changed so office checks remain accurate.
 */
function applyPersonalRuleMetaGroup(state, personalEvents, now) {
  const posChanged = new Set();
  if (state.ended || !state.groupRuleId || !personalEvents?.length) return posChanged;
  const gcard = resolveGroupRule(state, state.groupRuleId);
  if (!gcard || gcard.trigger?.on !== 'personal_rule') return posChanged;

  const wantedAction = gcard.trigger.action || 'any';
  const matchedSubjects = [];
  const seen = new Set();
  for (const pev of personalEvents) {
    if (!pev || !pev.subjectId) continue;
    if (wantedAction !== 'any' && pev.action !== wantedAction) continue;
    if (seen.has(pev.subjectId)) continue;
    const subj = state.players[pev.subjectId];
    if (!subj || subj.finished) continue;
    seen.add(pev.subjectId);
    matchedSubjects.push(pev.subjectId);
  }
  if (!matchedSubjects.length) return posChanged;

  const eff = gcard.effect || {};
  const gSource = { sourceId: gcard.id, sourceName: gcard.text };

  for (const subjectId of matchedSubjects) {
    if (state.ended) break;
    const target = state.players[subjectId];
    if (!target || target.finished) continue;
    emit(
      state,
      {
        type: 'rule_fired',
        kind: 'group',
        ruleId: gcard.id,
        ruleText: gcard.text,
        ownerId: null,
        targetId: target.id,
        targetName: target.name,
        triggeredByPersonalRule: true,
        personalAction: wantedAction,
      },
      now,
    );

    if (eff.type === 'move') {
      const m = applyMoveEffects(state, [{ targetId: target.id, n: Number(eff.n) || 0, kind: 'group' }], now);
      for (const id of m) posChanged.add(id);
    } else if (eff.type === 'retreat') {
      const r = applyRetreatEffects(state, [{ targetId: target.id, n: Number(eff.n) || 0, kind: 'group' }], now);
      for (const id of r) posChanged.add(id);
    } else if (eff.type === 'ticket') {
      const n = Number(eff.n) || 0;
      if (n > 0) {
        target.tickets += n;
        emit(state, { type: 'ticket_gained', playerId: target.id, playerName: target.name, amount: n, reason: 'group' }, now);
      }
    } else if (eff.type === 'ticket_others') {
      const n = Number(eff.n) || 0;
      if (n > 0) {
        for (const p of activePlayers(state)) {
          if (p.id === target.id) continue;
          p.tickets += n;
        }
        emit(
          state,
          { type: 'ticket_gained', playerId: null, targetId: target.id, amount: n, reason: 'others', kind: 'group' },
          now,
        );
      }
    } else if (eff.type === 'lose_tickets') {
      if (target.tickets > 0) {
        const amount = eff.n === 'all' ? target.tickets : Math.min(target.tickets, Math.max(0, Number(eff.n) || 0));
        if (amount > 0) {
          target.tickets -= amount;
          emit(
            state,
            {
              type: 'tickets_lost',
              playerId: target.id,
              playerName: target.name,
              amount,
              all: eff.n === 'all',
              kind: 'group',
              ...gSource,
            },
            now,
          );
        }
      }
    } else if (eff.type === 'lose_tickets_others') {
      const n = Math.max(1, Number(eff.n) || 1);
      for (const p of activePlayers(state)) {
        if (p.id === target.id || p.tickets <= 0) continue;
        const amount = Math.min(p.tickets, n);
        p.tickets -= amount;
        emit(
          state,
          {
            type: 'tickets_lost',
            playerId: p.id,
            playerName: p.name,
            amount,
            all: false,
            kind: 'group',
            via: 'others',
            ...gSource,
          },
          now,
        );
      }
    } else if (eff.type === 'skip_turn') {
      const amount = Math.max(1, Number(eff.n) || 1);
      target.skipTurns = Math.min(6, (target.skipTurns || 0) + amount);
      emit(
        state,
        {
          type: 'turn_skip_set',
          playerId: target.id,
          playerName: target.name,
          amount,
          turns: target.skipTurns,
          kind: 'group',
          ...gSource,
        },
        now,
      );
    }
  }

  return posChanged;
}

function moveByDie(state, player, steps, now) {
  const from = player.pos;
  const to = Math.min(state.trackLength, Math.max(0, from + steps));
  player.pos = to;
  if (to !== from) {
    emit(state, { type: 'die_move', playerId: player.id, playerName: player.name, from, to }, now);
  }
  if (player.pos >= state.trackLength) markFinished(state, player, now, from, to);
  return { from, to };
}

function applyMoveEffects(state, moves, now, personalEvents = null) {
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
    if (personalEvents && m.kind === 'personal') {
      personalEvents.push({ action: 'move', subjectId: p.id });
    }
    emit(state, { type: 'rule_move', playerId: p.id, playerName: p.name, from, to, amount: to - from, kind: m.kind }, now);
    if (p.pos >= state.trackLength) markFinished(state, p, now, from, to);
  }
  return moved;
}

/**
 * Apply rule retreats after die resolution and positive rule moves. Tokens
 * move back up to `n` tiles (floor 0); finished / imprisoned targets are
 * ignored, retreats never finish anyone and never open an office.
 */
function applyRetreatEffects(state, retreats, now, personalEvents = null) {
  const moved = new Set();
  for (const r of retreats || []) {
    if (state.ended) break;
    const p = state.players[r.targetId];
    if (!p || p.finished || p.inPrison) continue;
    const n = Number(r.n) || 0;
    if (n <= 0) continue;
    const from = p.pos;
    const to = Math.max(0, from - n);
    if (to === from) continue;
    p.pos = to;
    moved.add(p.id);
    if (personalEvents && r.kind === 'personal') {
      personalEvents.push({ action: 'retreat', subjectId: p.id });
    }
    emit(
      state,
      { type: 'rule_retreat', playerId: p.id, playerName: p.name, from, to, amount: from - to, kind: r.kind },
      now,
    );
  }
  return moved;
}

function markFinished(state, player, now, from, to) {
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
      ...(Number.isFinite(from) ? { from } : {}),
      ...(Number.isFinite(to) ? { to } : {}),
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

function setOfficeTimer(state, now) {
  state.roundMs = state.durations.office;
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
  setOfficeTimer(state, now);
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

  // Evaluate matching rules (group rule first with precedence, then personal rules).
  let evCtx = null;
  if (numeric != null) evCtx = { on: 'roll', face: numeric, rollerId: actor.id };
  else if (face === 'prison') evCtx = { on: 'prison', rollerId: actor.id };
  else if (face === 'escape' && wasInPrison) evCtx = { on: 'escape', rollerId: actor.id };
  const ruleRes = evCtx ? fireRules(state, evCtx, now) : { moves: [], retreats: [], ignorePrison: false, personalEvents: [] };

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
      // Treated as a numeric move (default 1) instead of going to prison.
      if (!actor.inPrison && !actor.finished) {
        const mv = moveByDie(state, actor, ruleRes.ignorePrisonN || 1, now);
        dieMovedTo = mv.to;
      }
    } else if (!actor.inPrison) {
      if (actor.pos > 0) {
        actor.inPrison = true;
        emit(state, { type: 'player_imprisoned', playerId: actor.id, playerName: actor.name }, now);
      } else {
        // START-tile safety: a racer still on tile 0 cannot be sent to prison.
        emit(state, { type: 'prison_blocked', playerId: actor.id, playerName: actor.name, reason: 'start' }, now);
      }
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

  // Apply rule movement after the die movement, then rule retreats, then any
  // meta group rule reacting to personal-rule outcomes. Any rule movement or
  // retreat by the actor cancels the "landed on an office by die roll" benefit.
  const rollPersonalEvents = [...(ruleRes.personalEvents || [])];
  const moved = applyMoveEffects(state, ruleRes.moves, now, rollPersonalEvents);
  if (moved.has(actor.id)) dieLandedOffice = false;
  const retreated = applyRetreatEffects(state, ruleRes.retreats, now, rollPersonalEvents);
  if (retreated.has(actor.id)) dieLandedOffice = false;
  const metaMoved = applyPersonalRuleMetaGroup(state, rollPersonalEvents, now);
  if (metaMoved.has(actor.id)) dieLandedOffice = false;
  if (actor.inPrison || actor.finished) dieLandedOffice = false;
  if (actor.pos < 0 || !state.offices.includes(actor.pos)) dieLandedOffice = false;

  if (dieLandedOffice && allowOffice && !state.ended) {
    // Office-trigger rules (e.g. "When anyone lands on an office, gain 1 ticket").
    const offRes = fireRules(state, { on: 'office', rollerId: actor.id, tile: actor.pos }, now);
    const offPersonalEvents = [...(offRes.personalEvents || [])];
    if (offRes.moves.length) {
      const offMoved = applyMoveEffects(state, offRes.moves, now, offPersonalEvents);
      if (offMoved.has(actor.id)) dieLandedOffice = false;
    }
    if (offRes.retreats?.length) {
      const offRetreated = applyRetreatEffects(state, offRes.retreats, now, offPersonalEvents);
      if (offRetreated.has(actor.id)) dieLandedOffice = false;
    }
    const offMetaMoved = applyPersonalRuleMetaGroup(state, offPersonalEvents, now);
    if (offMetaMoved.has(actor.id)) dieLandedOffice = false;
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

function nextActiveAfter(state, fromId) {
  const order = state.turnOrder.filter((id) => state.players[id]);
  if (!order.length) return null;
  const curIdx = order.indexOf(fromId); // -1 if that player left
  for (let step = 1; step <= order.length; step++) {
    const idx = (((curIdx + step) % order.length) + order.length) % order.length;
    const cand = order[idx];
    const p = state.players[cand];
    if (p && !p.finished) return cand;
  }
  return null;
}

/**
 * A full race round is done once every still-active player has finished or
 * acted (taken a normal or a skipped turn) in it.
 */
function roundIsDone(state) {
  return state.order.every((id) => {
    const p = state.players[id];
    return !p || p.finished || state.roundActed.includes(id);
  });
}

/** How many turns belong to the current full round (finished racers who already acted still count). */
function turnTotalFor(state) {
  if (state.step !== 'turn' && state.step !== 'office') return 0;
  return state.order.filter((id) => {
    const p = state.players[id];
    return p && (!p.finished || state.roundActed.includes(id));
  }).length;
}

/**
 * Explicit round vs turn counters:
 *  - roundNumber: the host-started full round (every active racer takes one turn)
 *  - nextRound: the round that starts next (same as roundNumber during a round)
 *  - turnNumber / turnTotal: position of the current player's turn inside the round (0 when between turns)
 */
function roundTurnInfo(state) {
  const activeStep = state.step === 'turn' || state.step === 'office';
  const completed =
    state.awaitingRound != null
      ? state.awaitingRound - 1
      : state.changeAfterRound != null
        ? state.changeAfterRound
        : state.raceRound || 1;
  const roundNumber = state.step === 'wait' || state.step === 'change' ? Math.max(1, completed) : Math.max(1, state.raceRound || 1);
  let nextRound;
  if (state.awaitingRound != null) nextRound = state.awaitingRound;
  else if (state.changeAfterRound != null) nextRound = state.changeAfterRound + 1;
  else if (state.step === 'wait' || state.step === 'change') nextRound = roundNumber + 1;
  else nextRound = roundNumber;
  const turnTotal = activeStep ? turnTotalFor(state) : 0;
  const turnNumber = activeStep ? Math.max(1, Math.min(turnTotal || 1, state.roundActed.length + 1)) : 0;
  return { roundNumber, nextRound, turnNumber, turnTotal };
}

/**
 * Shared round-completion logic: every 3rd complete round opens the rule-change
 * window, otherwise the race stops at the host wait gate.
 */
function handleRoundDone(state, now = Date.now()) {
  const completed = state.raceRound || 1;
  if (completed % RULE_CHANGE_EVERY === 0) {
    openChangeWindow(state, completed, now);
    return 'change';
  }
  state.raceRound = completed + 1;
  state.roundActed = [];
  // Between full rounds the race waits for the host to start the next round.
  enterRoundWait(state, completed, now);
  return 'wait';
}

function advanceToNextTurn(state, now = Date.now()) {
  if (state.ended) return;
  if (!anyActive(state)) {
    endGame(state, now, 'all_finished');
    return;
  }
  let fromId = state.currentId;
  // Each skipped turn consumes one skipTurns charge, so this loop always terminates.
  for (;;) {
    const nextId = nextActiveAfter(state, fromId);
    if (!nextId) {
      endGame(state, now, 'all_finished');
      return;
    }
    const nextPlayer = state.players[nextId];
    if ((nextPlayer.skipTurns || 0) > 0) {
      // Skipped turn: counts as acted for the round, burns one charge, and
      // passes straight on without starting the player's roll timer.
      nextPlayer.skipTurns -= 1;
      state.round += 1;
      state.currentId = nextId;
      state.step = 'turn';
      state.pending = null;
      state.timer = { endsAt: null, remainingMs: null, paused: false };
      state.roundMs = 0;
      if (!state.roundActed.includes(nextId)) state.roundActed.push(nextId);
      emit(
        state,
        {
          type: 'turn_skipped',
          round: state.round,
          raceRound: state.raceRound,
          turnNumber: state.roundActed.length,
          turnTotal: turnTotalFor(state),
          playerId: nextId,
          playerName: nextPlayer.name,
          turnsLeft: nextPlayer.skipTurns,
        },
        now,
      );
      if (!anyActive(state)) {
        endGame(state, now, 'all_finished');
        return;
      }
      if (roundIsDone(state)) {
        handleRoundDone(state, now);
        return;
      }
      fromId = nextId;
      continue;
    }
    state.round += 1;
    state.currentId = nextId;
    state.step = 'turn';
    state.pending = null;
    setTurnTimer(state, now);
    emit(
      state,
      {
        type: 'turn_started',
        round: state.round,
        raceRound: state.raceRound,
        turnNumber: state.roundActed.length + 1,
        turnTotal: turnTotalFor(state),
        playerId: nextId,
        playerName: nextPlayer.name,
      },
      now,
    );
    return;
  }
}

/** Draw 4 fresh cards for a rule-change window, excluding the player's current rule. */
function dealChangeHand(state, excludeRuleId) {
  const pool = PERSONAL_RULES.map((r) => r.id).filter((id) => id !== excludeRuleId);
  for (let i = pool.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    [pool[i], pool[j]] = [pool[j], pool[i]];
  }
  return pool.slice(0, HAND_SIZE);
}

/**
 * After every 3 complete rounds (a round ends once every active player has
 * rolled in it), racing players may swap their secret personal rule for one
 * of 4 fresh cards — or keep the rule they have. Finished players sit out.
 */
function openChangeWindow(state, afterRound, now) {
  if (state.ended) return;
  for (const id of state.order) {
    const p = state.players[id];
    if (!p) continue;
    if (p.finished) {
      p.hand = [];
      p.changeDone = true;
      state.hand[id] = [];
      continue;
    }
    p.hand = dealChangeHand(state, p.personalRuleId);
    state.hand[id] = [...p.hand];
    p.changeDone = false;
  }
  state.step = 'change';
  state.pending = null;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.changeAfterRound = afterRound;
  state.roundMs = state.durations.change;
  state.timer = { endsAt: now + state.roundMs, remainingMs: null, paused: false };
  emit(
    state,
    {
      type: 'rule_change_opened',
      afterRound,
      raceRound: state.raceRound,
      activePlayers: activePlayers(state).length,
      seconds: Math.round(state.durations.change / 1000),
      handSize: HAND_SIZE,
    },
    now,
  );
}

function allChangeDecided(state) {
  const active = activePlayers(state);
  return active.length > 0 && active.every((p) => p.changeDone);
}

/** Close the rule-change window (undecided players keep their current rule) and resume the race. */
function finishChangeWindow(state, now = Date.now()) {
  if (state.ended || state.step !== 'change') return;
  const afterRound = state.changeAfterRound;
  for (const id of state.order) {
    const p = state.players[id];
    if (!p) continue;
    p.changeDone = true;
    p.hand = [];
    state.hand[id] = [];
  }
  state.changeAfterRound = null;
  const completed = afterRound || state.raceRound || 1;
  state.raceRound = completed + 1;
  state.roundActed = [];
  emit(
    state,
    { type: 'rule_change_closed', afterRound: completed, raceRound: state.raceRound },
    now,
  );
  // The change window closes into the normal between-rounds host gate.
  enterRoundWait(state, completed, now);
}

function enterRoundWait(state, completedRound, now = Date.now()) {
  if (state.ended) return;
  state.step = 'wait';
  state.pending = null;
  state.awaitingNextRound = true;
  state.awaitingRound = completedRound + 1;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;
  emit(state, { type: 'round_completed', round: completedRound, nextRound: completedRound + 1 }, now);
}

function completeTurn(state, now = Date.now()) {
  if (state.ended) return;
  state.pending = null;
  const lastId = state.currentId;
  if (lastId && state.players[lastId] && !state.roundActed.includes(lastId)) {
    state.roundActed.push(lastId);
  }
  if (!anyActive(state)) {
    endGame(state, now, 'all_finished');
    return;
  }
  // A full round completes once every still-active player has rolled (or finished).
  if (roundIsDone(state)) {
    handleRoundDone(state, now);
    return;
  }
  advanceToNextTurn(state, now);
}

function startRace(state, now = Date.now()) {
  if (state.ended) return;
  const active = activePlayers(state);
  if (!active.length) {
    endGame(state, now, 'all_finished');
    return;
  }
  const ordered = active.slice().sort((a, b) => {
    const la = resolvePersonalRule(state, a.personalRuleId)?.letters ?? 999;
    const lb = resolvePersonalRule(state, b.personalRuleId)?.letters ?? 999;
    return la - lb || a.seat - b.seat;
  });
  state.turnOrder = ordered.map((p) => p.id);
  for (const p of ordered) p.turnLetters = resolvePersonalRule(state, p.personalRuleId)?.letters ?? null;
  state.round = 1;
  state.raceRound = 1;
  state.roundActed = [];
  state.changeAfterRound = null;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  for (const p of Object.values(state.players)) p.changeDone = false;
  state.currentId = state.turnOrder[0];
  state.step = 'turn';
  state.pending = null;
  setTurnTimer(state, now);
  emit(
    state,
    {
      type: 'race_started',
      round: 1,
      raceRound: 1,
      trackLength: state.trackLength,
      offices: state.offices,
      turnOrder: ordered.map((p) => ({
        id: p.id,
        name: p.name,
        letters: p.turnLetters,
      })),
    },
    now,
  );
  emit(
    state,
    {
      type: 'turn_started',
      round: 1,
      raceRound: 1,
      turnNumber: 1,
      turnTotal: turnTotalFor(state),
      playerId: state.currentId,
      playerName: state.players[state.currentId].name,
    },
    now,
  );
}

function autoPickRemaining(state, now = Date.now()) {
  for (const id of state.order) {
    const p = state.players[id];
    if (!p || p.hasPicked) continue;
    const rid = p.hand?.[0];
    if (rid && resolvePersonalRule(state, rid)) {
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

function commitPrepPick(state, actor, card, built, now) {
  actor.personalRuleId = card.id;
  actor.hasPicked = true;
  actor.pickSeq = ++state.pickSeq;
  state.ruleOrder.push(actor.id);
  addNotice(
    state,
    actor.id,
    {
      type: 'rule_chosen',
      round: state.round,
      text: card.text,
      letters: card.letters,
      ...(built ? { built: true } : {}),
    },
    now,
  );
  const pickedCount = state.order.filter((id) => state.players[id]?.hasPicked).length;
  emit(
    state,
    {
      type: 'rule_picked',
      playerId: actor.id,
      playerName: actor.name,
      pickedCount,
      totalPlayers: state.order.length,
      ...(built ? { built: true } : {}),
    },
    now,
  );
  if (pickedCount >= state.order.length) startRace(state, now);
  return ok();
}

function actChooseRule(state, actor, action, now) {
  if (state.step !== 'prep') return fail('The personal-rule draft has already closed.');
  if (actor.hasPicked) return fail('You already picked your personal rule.');
  const rid = String(action.ruleId || '');
  if (!Array.isArray(actor.hand) || !actor.hand.includes(rid)) return fail('Choose one of your four rule cards.');
  const card = resolvePersonalRule(state, rid);
  if (!card) return fail('Unknown rule card.');
  return commitPrepPick(state, actor, card, false, now);
}

function actBuildPersonalRulePrep(state, actor, action, now) {
  if (state.step !== 'prep') return fail('The personal-rule draft has already closed.');
  if (actor.hasPicked) return fail('You already picked your personal rule.');
  const built = buildPersonalRule(action.trigger, action.effect);
  if (!built.ok) return fail(built.error);
  const rule = built.rule;
  state.customRules = state.customRules || {};
  state.customRules[rule.id] = rule;
  return commitPrepPick(state, actor, rule, true, now);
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
  // Escaping triggers any escape rules (owners move; the roller may be
  // moved or sabotaged). The prisoner is already free before moves/retreats.
  const escRes = fireRules(state, { on: 'escape', rollerId: actor.id }, now);
  const escPersonalEvents = [...(escRes.personalEvents || [])];
  applyMoveEffects(state, escRes.moves, now, escPersonalEvents);
  applyRetreatEffects(state, escRes.retreats, now, escPersonalEvents);
  applyPersonalRuleMetaGroup(state, escPersonalEvents, now);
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
    if (rid && offered.includes(rid)) {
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
    // Custom group rule built from trigger/effect blocks.
    if (action.trigger && action.effect) {
      const built = buildGroupRule(action.trigger, action.effect);
      if (!built.ok) return fail(built.error);
      const rule = built.rule;
      state.customRules = state.customRules || {};
      state.customRules[rule.id] = rule;
      state.groupRuleId = rule.id;
      emit(
        state,
        {
          type: 'group_rule_changed',
          ruleId: rule.id,
          ruleText: rule.text,
          category: rule.category,
          built: true,
          byId: actor.id,
          byName: actor.name,
          tile,
        },
        now,
      );
      emit(
        state,
        {
          type: 'office_resolved',
          playerId: actor.id,
          playerName: actor.name,
          choice,
          tile,
          ruleId: rule.id,
          built: true,
        },
        now,
      );
      state.pending = null;
      completeTurn(state, now);
      return ok();
    }
    return fail('Choose one of the offered group rules.');
  }
  return fail('Choose an office benefit.');
}

function actChangeRule(state, actor, action, now) {
  if (state.ended) return fail('The game has ended.');
  if (state.step !== 'change') return fail('There is no rule-change window open right now.');
  if (actor.finished) return fail('You already finished — there is no rule to change.');
  if (actor.changeDone) return fail('You already made your rule choice for this window.');
  const type = action.type;
  if (type === 'keep_personal_rule') {
    actor.changeDone = true;
    actor.hand = [];
    state.hand[actor.id] = [];
    if (allChangeDecided(state)) finishChangeWindow(state, now);
    return ok();
  }
  if (type === 'change_personal_rule') {
    const rid = String(action.ruleId || '');
    if (!Array.isArray(actor.hand) || !actor.hand.includes(rid)) {
      return fail('Choose one of your four new rule cards.');
    }
    const card = resolvePersonalRule(state, rid);
    if (!card) return fail('Unknown rule card.');
    return commitChangePick(state, actor, card, false, now);
  }
  if (type === 'build_personal_rule') {
    const built = buildPersonalRule(action.trigger, action.effect);
    if (!built.ok) return fail(built.error);
    const rule = built.rule;
    state.customRules = state.customRules || {};
    state.customRules[rule.id] = rule;
    return commitChangePick(state, actor, rule, true, now);
  }
  return fail('Choose a new personal rule or keep your current one.');
}

function commitChangePick(state, actor, card, built, now) {
  actor.personalRuleId = card.id;
  actor.changeDone = true;
  actor.hand = [];
  state.hand[actor.id] = [];
  addNotice(
    state,
    actor.id,
    {
      type: 'rule_changed',
      round: state.round,
      text: card.text,
      letters: card.letters,
      ...(built ? { built: true } : {}),
    },
    now,
  );
  if (allChangeDecided(state)) finishChangeWindow(state, now);
  return ok();
}

export function handleAction(state, playerId, action, now = Date.now()) {
  if (!action || typeof action !== 'object') return fail('Invalid action.');
  if (state.ended) return fail('The game has ended.');
  if (state.step === 'idle') return fail('The game has not started yet.');
  const actor = state.players[playerId];
  if (!actor) return fail('Unknown player.');
  const type = action.type;

  if (state.step === 'change') {
    return actChangeRule(state, actor, action, now);
  }
  if (state.step === 'prep') {
    if (type === 'choose_personal_rule') return actChooseRule(state, actor, action, now);
    if (type === 'build_personal_rule') return actBuildPersonalRulePrep(state, actor, action, now);
    return fail('Pick your personal rule first.');
  }
  if (type === 'build_personal_rule') {
    return fail('The personal-rule draft has already closed.');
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
    return;
  }
  if (state.step === 'change') {
    // Timer expiry: anyone who has not decided keeps their current rule.
    finishChangeWindow(state, now);
  }
}

export function handleHostAction(state, action, now = Date.now()) {
  const type = action?.type;
  if (type === 'startRound') {
    if (state.ended) return fail('The game has ended.');
    if (!state.awaitingNextRound || state.step !== 'wait') {
      return fail('There is no round waiting to start.');
    }
    state.awaitingNextRound = false;
    state.awaitingRound = null;
    advanceToNextTurn(state, now);
    return ok();
  }
  if (state.ended) return fail('The game has ended.');
  if (type === 'pause' || type === 'resume') {
    if (state.step === 'idle') return fail('The game has not started yet.');
    if (state.awaitingNextRound) return fail('Waiting for the host to start the next round.');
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
    if (state.step === 'change') {
      finishChangeWindow(state, now);
      return ok();
    }
    if (state.step === 'wait') return fail('The round is over — start the next round.');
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
  if (state.step === 'change') {
    if (!activePlayers(state).length) {
      endGame(state, now, 'all_finished');
      return ok();
    }
    if (allChangeDecided(state)) finishChangeWindow(state, now);
    return ok();
  }
  if (state.step === 'wait') {
    if (!activePlayers(state).length) endGame(state, now, 'all_finished');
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
  const gcard = state.groupRuleId ? resolveGroupRule(state, state.groupRuleId) : null;
  const points = {};
  const players = ranked.map((p, i) => {
    const rank = i + 1;
    const delta = payoutFor(rank, n);
    points[p.id] = delta;
    const card = p.personalRuleId ? resolvePersonalRule(state, p.personalRuleId) : null;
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
      skipTurns: p.skipTurns || 0,
      letters: card?.letters ?? null,
      ruleId: p.personalRuleId,
      ruleText: card?.text || null,
      ...(card?.built ? { built: true } : {}),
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
    roundsPlayed: Math.max(1, state.raceRound || 1),
    turns: state.round,
    trackLength: state.trackLength,
    offices: state.offices,
    groupRule: gcard
      ? { id: gcard.id, text: gcard.text, category: gcard.category, ...(gcard.built ? { built: true } : {}) }
      : null,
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
  const card = resolveGroupRule(state, state.groupRuleId);
  return card
    ? { id: card.id, text: card.text, category: card.category, ...(card.built ? { built: true } : {}) }
    : null;
}

function publicPlayer(state, id) {
  const p = state.players[id];
  if (!p) return null;
  const card = p.personalRuleId ? resolvePersonalRule(state, p.personalRuleId) : null;
  return {
    id: p.id,
    name: p.name,
    seat: p.seat,
    pos: p.pos,
    inPrison: p.inPrison,
    tickets: p.tickets,
    skipTurns: p.skipTurns || 0,
    finished: p.finished,
    finishOrder: p.finishOrder,
    hasPicked: p.hasPicked,
    changeDone: !!p.changeDone,
    ruleLetters: state.step === 'prep' || state.step === 'change' ? null : card?.letters ?? null,
    ruleFiredCount: p.ruleFiredCount || 0,
    isCurrent: state.currentId === p.id && !state.ended && (state.step === 'turn' || state.step === 'office'),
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
      letters:
        p.turnLetters ??
        (p.personalRuleId ? resolvePersonalRule(state, p.personalRuleId)?.letters ?? null : null),
      finished: p.finished,
      finishOrder: p.finishOrder,
      skipTurns: p.skipTurns || 0,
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
    } else if (ev.type === 'prison_blocked') {
      lines.push({ tone: 'sky', tag: 'PRISON', text: `${ev.playerName} is safe on START — prison ignored` });
    } else if (ev.type === 'rule_retreat') {
      lines.push({
        tone: 'flame',
        tag: 'SABOTAGE',
        text: `${ev.playerName} retreated ${ev.amount} tile${ev.amount === 1 ? '' : 's'} (${ev.from} → ${ev.to})`,
      });
    } else if (ev.type === 'tickets_lost') {
      lines.push({
        tone: 'flame',
        tag: 'SABOTAGE',
        text: ev.all
          ? `${ev.playerName} lost all their escape tickets`
          : `${ev.playerName} lost ${ev.amount} escape ticket${ev.amount === 1 ? '' : 's'}`,
      });
    } else if (ev.type === 'ticket_stolen') {
      lines.push({
        tone: 'flame',
        tag: 'SABOTAGE',
        text: `${ev.toName} stole ${ev.amount} escape ticket${ev.amount === 1 ? '' : 's'} from ${ev.fromName}`,
      });
    } else if (ev.type === 'turn_skip_set') {
      lines.push({
        tone: 'flame',
        tag: 'SABOTAGE',
        text: `${ev.playerName} will miss ${ev.turns > 1 ? `their next ${ev.turns} turns` : 'their next turn'}`,
      });
    } else if (ev.type === 'turn_skipped') {
      lines.push({
        tone: 'flame',
        tag: 'SKIP',
        text: `${ev.playerName} misses their turn${ev.turnsLeft > 0 ? ` (${ev.turnsLeft} more to skip)` : ''}`,
      });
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
    } else if (ev.type === 'rule_change_opened') {
      lines.push({
        tone: 'group',
        tag: 'RULE CHANGE',
        text: `Round ${ev.afterRound} complete — rule-change window open (${ev.seconds}s): swap or keep your secret rule`,
      });
    } else if (ev.type === 'rule_change_closed') {
      lines.push({
        tone: 'round',
        tag: 'RULE CHANGE',
        text: `Rule changes locked after Round ${ev.afterRound} — waiting for host`,
      });
    } else if (ev.type === 'round_completed') {
      lines.push({
        tone: 'round',
        tag: 'ROUND COMPLETE',
        text: `Round ${ev.round} complete (every racer took their turn) — waiting for host to start Round ${ev.nextRound}`,
      });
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
  const gcard = state.groupRuleId ? resolveGroupRule(state, state.groupRuleId) : null;
  const activeCount = activePlayers(state).length;
  const changeDecided = state.order.map((id) => state.players[id]).filter((p) => p && !p.finished && p.changeDone).length;
  const rti = roundTurnInfo(state);
  const turnTag = rti.turnTotal > 0 ? `TURN ${rti.turnNumber}/${rti.turnTotal}` : null;
  const stepLabel =
    state.step === 'prep'
      ? 'CHOOSE PERSONAL RULES'
      : state.step === 'change'
        ? `RULE CHANGE WINDOW · ${changeDecided}/${activeCount} DECIDED`
        : state.step === 'wait'
          ? `ROUND ${rti.roundNumber} COMPLETE · START ROUND ${rti.nextRound}`
          : state.step === 'office'
          ? `${turnTag ? `${turnTag} · ` : ''}OFFICE CHOICE · ${state.players[state.pending?.playerId]?.name || ''}`
          : state.step === 'turn'
            ? `${turnTag ? `${turnTag} · ` : ''}ROLL · ${cur?.name || ''}`
            : state.step === 'ended'
              ? 'GAME OVER'
              : 'GET READY';
  const ranked = rankPlayers(state).map((p, i) => {
    const status = p.finished ? `Finished ${ordinal(p.finishOrder)}` : `Tile ${p.pos}/${state.trackLength}`;
    const skip = p.skipTurns || 0;
    const flags = [];
    if (!p.finished && p.inPrison) flags.push('[PRISON]');
    if (!p.finished && skip > 0) flags.push(skip > 1 ? `[SKIP×${skip}]` : '[SKIP]');
    const rightBase = p.finished ? 'FINISHED' : `TILE ${p.pos}`;
    return {
      rank: i + 1,
      name: p.name,
      right: flags.length ? `${rightBase} ${flags.join(' ')}` : rightBase,
      skipTurns: skip,
      sub: `${status}${p.inPrison ? ' · in prison' : ''} · ${p.tickets} ticket${p.tickets === 1 ? '' : 's'} · ${p.ruleFiredCount || 0} rule fire${p.ruleFiredCount === 1 ? '' : 's'}${skip ? ` · skipping ${skip} turn${skip === 1 ? '' : 's'}` : ''}`,
    };
  });
  return {
    stepLabel,
    hint:
      state.step === 'prep'
        ? 'Players are drafting secret personal rules — timer expiry or Force auto-picks and starts the race.'
        : state.step === 'change'
          ? `Rule-change window (${changeDecided}/${activeCount} decided) — timer expiry or Force keeps current rules before Round ${rti.nextRound}.`
          : state.step === 'office'
            ? `Round ${rti.roundNumber}, Turn ${rti.turnNumber}/${rti.turnTotal}: office benefit choice — timer expiry or Force grants an escape ticket.`
            : state.step === 'wait'
              ? `Round ${rti.roundNumber} complete — every racer has taken their turn; start Round ${rti.nextRound} when ready.`
              : state.step === 'turn'
                ? `Round ${rti.roundNumber}, Turn ${rti.turnNumber}/${rti.turnTotal}: ${cur?.name || 'current racer'} rolls — timer expiry or Force auto-rolls.`
                : 'Timer expiry or Force auto-rolls; the race ends when everyone reaches Finish.',
    stats: [
      { label: 'Track', value: `${state.trackLength} tiles` },
      ...(rti.turnTotal > 0 ? [{ label: 'Turn', value: `${rti.turnNumber}/${rti.turnTotal}` }] : []),
      { label: state.step === 'change' ? 'Decided' : 'Current', value: state.step === 'change' ? `${changeDecided}/${activeCount}` : cur ? `${cur.name}` : '—' },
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
  const rti = roundTurnInfo(state);
  return {
    phase: state.ended ? 'ended' : 'playing',
    ended: state.ended,
    round: state.round,
    raceRound: state.raceRound || 1,
    roundNumber: rti.roundNumber,
    nextRound: rti.nextRound,
    turnNumber: rti.turnNumber,
    turnTotal: rti.turnTotal,
    ruleChangeEvery: RULE_CHANGE_EVERY,
    changeAfterRound: state.changeAfterRound ?? null,
    awaitingNextRound: !!state.awaitingNextRound,
    awaitingRound: state.awaitingRound ?? null,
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
  const isChange = state.step === 'change';
  const canChangeRule = !ended && isChange && !actor.finished && !actor.changeDone;
  const canPickRule = !ended && state.step === 'prep' && !actor.hasPicked;
  const canBuildRule = canPickRule || canChangeRule;
  const ownCard = actor.personalRuleId ? resolvePersonalRule(state, actor.personalRuleId) : null;
  const offCards = isOffice
    ? (state.pending?.options?.groupRules || [])
        .map((id) => resolveGroupRule(state, id))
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
    skipTurns: actor.skipTurns || 0,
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
          built: !!ownCard.built,
        }
      : null,
    hand:
      (state.step === 'prep' && !actor.hasPicked) || canChangeRule
        ? (actor.hand || [])
            .map((id) => personalRule(id))
            .filter(Boolean)
            .map((c) => ({ id: c.id, text: c.text, letters: c.letters, category: c.category }))
        : null,
    canPickRule,
    canBuildRule,
    canChangeRule,
    changeDone: !!actor.changeDone,
    changeAfterRound: state.changeAfterRound ?? null,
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

  const rti = roundTurnInfo(state);
  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    raceRound: state.raceRound || 1,
    roundNumber: rti.roundNumber,
    nextRound: rti.nextRound,
    turnNumber: rti.turnNumber,
    turnTotal: rti.turnTotal,
    ruleChangeEvery: RULE_CHANGE_EVERY,
    changeAfterRound: state.changeAfterRound ?? null,
    awaitingNextRound: !!state.awaitingNextRound,
    awaitingRound: state.awaitingRound ?? null,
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
      return { ...row, isYou: id === playerId, isCurrent: state.currentId === id && !ended && (state.step === 'turn' || state.step === 'office') };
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
      const card = resolvePersonalRule(state, action.ruleId);
      return {
        kind: 'rule',
        text: card ? `chose personal rule “${card.text}” (${card.letters} letters)` : 'chose a personal rule',
      };
    }
    case 'change_personal_rule': {
      const card = resolvePersonalRule(state, action.ruleId);
      return {
        kind: 'rule',
        text: card ? `changed personal rule to “${card.text}” (${card.letters} letters)` : 'changed their personal rule',
      };
    }
    case 'build_personal_rule': {
      const stored = state?.customRules?.[actor.personalRuleId];
      let card = stored && stored.kind === 'personal' ? stored : null;
      if (!card) {
        const built = buildPersonalRule(action.trigger, action.effect);
        if (built.ok) card = built.rule;
      }
      return {
        kind: 'rule',
        text: card
          ? `built personal rule “${card.text}” (${card.letters} letters)`
          : 'built a personal rule',
      };
    }
    case 'keep_personal_rule':
      return { kind: 'rule', text: 'kept their personal rule in the change window' };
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
        let card = action.ruleId ? resolveGroupRule(state, action.ruleId) : null;
        if (!card) {
          const stored = resolveGroupRule(state, state?.groupRuleId);
          if (stored && stored.built) card = stored;
        }
        if (!card) {
          const built = buildGroupRule(action.trigger, action.effect);
          if (built.ok) card = built.rule;
        }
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

export {
  PERSONAL_RULES,
  GROUP_RULES,
  personalRule,
  groupRule,
  buildPersonalRule,
  buildGroupRule,
  cardCategoryLabel,
  letterCount,
};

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
