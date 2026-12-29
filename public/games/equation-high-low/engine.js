// Equation High-Low — pure rules engine (no I/O, deterministic given inputs).
// Adapted from The Devil's Plan S1 Day 6 Main Match for 2+ phone players + a shared TV.
//
// Core loop:
//   1. DEALING: every player taps to draw a private seat number 1..N (clockwise
//      table order, starting dealer rotation, and final tiebreak).
//   2. HAND START (ante = 1 chip): each active player (chips >= 1) receives
//      1 HIDDEN number card (private on their phone) + 1 OPEN number card
//      (public on TV & phones), plus the 3 standard operators (+, −, ÷).
//   3. STREET 1 BETTING (bet1): clockwise poker betting (Check / Call / Raise / Fold).
//   4. STREET 2 DEAL: every non-folded player receives 2 more OPEN number cards
//      (total: 1 Hidden + 3 Open = 4 number cards). If an open draw pulls a
//      special operator (× Multiply or √ Square Root), the player keeps that
//      special modifier publicly and immediately draws a replacement number card.
//   5. STREET 2 BETTING (bet2): final poker betting round with all open cards visible.
//   6. BUILD & DECLARE (build — simultaneous timed phase): every non-folded player
//      secretly arranges their 4 number cards + 3 distinct operators (standard
//      order of operations: × and ÷ before + and −, left-to-right; optional √ on
//      one card if held) and declares their target:
//        • HIGH  — closest to 20 (competes for the High half of the pot)
//        • LOW   — closest to 1  (competes for the Low half of the pot)
//        • SWING — submits BOTH a High equation AND a Low equation using the same
//                  4 cards. Must win BOTH sides to sweep 100% of the pot; missing
//                  either side wins 0!
//   7. REVEAL (reveal): reveals hidden cards, equations, evaluated results, High/Low
//      winners (or Swing sweep), and chip transfers. Waits for the host to start
//      the next hand (except after the final hand or if <= 1 player has chips).
//   8. FINAL PAYOUT: ranked by final chips (then hands survived, then seat draw):
//      1st +4, 2nd +2, 3rd +1, second-last −1, last −2, everyone else 0.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = Infinity;

export const HIGH_TARGET = 20;
export const LOW_TARGET = 1;
export const ANTE = 1;
export const MAX_RAISES_PER_STREET = 3;
export const EPS = 1e-9;

export const COLORS = Object.freeze(['gold', 'silver', 'bronze', 'dirt']);
export const COLOR_RANK = Object.freeze({ gold: 4, silver: 3, bronze: 2, dirt: 1 });
export const BASE_OPS = Object.freeze(['+', '-', '/']);
export const ALL_BINARY_OPS = Object.freeze(['+', '-', '*', '/']);

export const HANDS_CHOICES = Object.freeze([4, 6, 8, 10]);
export const START_CHIPS_CHOICES = Object.freeze([20, 30, 50]);
export const BET_SECONDS_CHOICES = Object.freeze([25, 35, 45, 60]);
export const BUILD_SECONDS_CHOICES = Object.freeze([45, 60, 90]);

export const DEFAULTS = Object.freeze({
  hands: 6,
  startChips: 30,
  betSeconds: 35,
  buildSeconds: 60,
});

export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

export function payoutFor(rank, totalPlayers) {
  if (rank === 1) return POINTS_PAYOUT.first;
  if (totalPlayers <= 1) return 0;
  if (totalPlayers === 2) return POINTS_PAYOUT.last;
  if (rank === 2) return POINTS_PAYOUT.second;
  if (rank === 3 && totalPlayers >= 4) return POINTS_PAYOUT.third;
  if (rank === totalPlayers) return POINTS_PAYOUT.last;
  if (totalPlayers >= 4 && rank === totalPlayers - 1) return POINTS_PAYOUT.secondLast;
  return 0;
}

const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = (error) => ({ ok: false, error });

export const meta = {
  id: 'equation-high-low',
  title: 'Equation High-Low',
  tagline: 'Build the sharpest formula. Bet High (20), Low (1), or Swing for both.',
  description:
    'Math-poker showdown from The Devil’s Plan. Every player receives 1 hidden number card, 3 open number cards (0–10 in Gold, Silver, Bronze, or Dirt), and math operators (+, −, ÷, plus rare × and √ draws). Bet poker-style across two streets, arrange your formula closest to 20 (High) or 1 (Low), or gamble on a Swing to sweep the entire pot.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '2+ players',
  durationLabel: '15–30 min',
  accent: '#E6A83A',
  tournament: {
    minBatchSize: 2,
    idealBatchSize: 6,
    maxBatchSize: 8,
  },
  optionDefs: [
    {
      key: 'hands',
      label: 'Hands to play',
      type: 'select',
      default: DEFAULTS.hands,
      choices: [
        { value: 4, label: '4 hands (quick)' },
        { value: 6, label: '6 hands (standard)' },
        { value: 8, label: '8 hands (deep stack)' },
        { value: 10, label: '10 hands (marathon)' },
      ],
    },
    {
      key: 'startChips',
      label: 'Starting chips',
      type: 'select',
      default: DEFAULTS.startChips,
      choices: [
        { value: 20, label: '20 chips (high pressure)' },
        { value: 30, label: '30 chips (standard)' },
        { value: 50, label: '50 chips (deep)' },
      ],
    },
    {
      key: 'betSeconds',
      label: 'Betting turn timer',
      type: 'select',
      default: DEFAULTS.betSeconds,
      choices: [
        { value: 25, label: '25 seconds' },
        { value: 35, label: '35 seconds' },
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
      ],
    },
    {
      key: 'buildSeconds',
      label: 'Equation build timer',
      type: 'select',
      default: DEFAULTS.buildSeconds,
      choices: [
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Deterministic PRNG & Helpers
// ---------------------------------------------------------------------------

function nextRandom(state) {
  state.rngState = (Math.imul(state.rngState, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

function shuffleWith(arr, randFn) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(randFn() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function emit(state, ev, now = Date.now()) {
  const e = { id: ++state.seq, ts: now, round: state.round ?? 0, ...ev };
  state.events.push(e);
  if (state.events.length > 500) state.events = state.events.slice(-500);
  return e;
}

function normalizeOptions(options = {}) {
  const pick = (v, choices, fallback) => {
    const n = Number(v);
    return choices.includes(n) ? n : fallback;
  };
  return {
    hands: pick(options.hands, HANDS_CHOICES, DEFAULTS.hands),
    startChips: pick(options.startChips, START_CHIPS_CHOICES, DEFAULTS.startChips),
    betSeconds: pick(options.betSeconds, BET_SECONDS_CHOICES, DEFAULTS.betSeconds),
    buildSeconds: pick(options.buildSeconds, BUILD_SECONDS_CHOICES, DEFAULTS.buildSeconds),
  };
}

export function opSymbol(op) {
  if (op === '*') return '×';
  if (op === '/') return '÷';
  if (op === '-') return '−';
  return '+';
}

export function formatNumber(n) {
  if (!Number.isFinite(n)) return '—';
  const rounded = Math.round(n * 1000) / 1000;
  if (Math.abs(rounded - Math.round(rounded)) < 1e-6) return String(Math.round(rounded));
  return String(Number(rounded.toFixed(2)));
}

// ---------------------------------------------------------------------------
// Deck builder (scales smoothly for any player count)
// ---------------------------------------------------------------------------

export function buildDeck(playerCount, randFn) {
  const copies = Math.max(1, Math.ceil((playerCount * 5) / 36));
  const cards = [];
  let idx = 0;
  for (let c = 0; c < copies; c++) {
    for (const color of COLORS) {
      for (let val = 0; val <= 10; val++) {
        cards.push({ id: `n_${++idx}`, kind: 'number', value: val, color });
      }
    }
    for (let m = 0; m < 4; m++) {
      cards.push({ id: `m_${++idx}`, kind: 'special', special: 'mul' });
    }
    for (let s = 0; s < 4; s++) {
      cards.push({ id: `s_${++idx}`, kind: 'special', special: 'sqrt' });
    }
  }
  return shuffleWith(cards, randFn);
}

// ---------------------------------------------------------------------------
// Pure Equation Validation, Evaluation & Auto-Solver
// ---------------------------------------------------------------------------

/**
 * Evaluate a structured equation of 4 number cards and 3 binary operators
 * using standard order of operations (× and ÷ before + and −, left-to-right),
 * with optional √ applied to one card (if player holds a √ modifier).
 *
 * Returns `{ ok: true, value, text, cardIds, ops, sqrtIndex }` or `{ ok: false, error }`.
 */
export function evaluateEquation(hand, availableOps, hasSqrt, eq) {
  if (!eq || typeof eq !== 'object') return fail('Invalid equation.');
  if (!Array.isArray(hand) || hand.length !== 4) return fail('You need 4 number cards to build an equation.');
  const cardIds = eq.cardIds;
  const ops = eq.ops;
  const sqrtIndex = eq.sqrtIndex === null || eq.sqrtIndex === undefined ? null : Number(eq.sqrtIndex);

  if (!Array.isArray(cardIds) || cardIds.length !== 4) {
    return fail('Use all 4 number cards in your equation.');
  }
  const byId = new Map(hand.map((c) => [c.id, c]));
  const usedCards = new Set();
  const cards = [];
  for (const id of cardIds) {
    const cid = String(id || '');
    const card = byId.get(cid);
    if (!card) return fail('Equation references a card not in your hand.');
    if (usedCards.has(cid)) return fail('Each number card can only be used once.');
    usedCards.add(cid);
    cards.push(card);
  }

  if (!Array.isArray(ops) || ops.length !== 3) {
    return fail('Place 3 operators between your 4 number cards.');
  }
  const opPool = Array.isArray(availableOps) ? availableOps : BASE_OPS;
  const usedOps = new Set();
  const cleanOps = [];
  for (const raw of ops) {
    const op = String(raw || '');
    if (!ALL_BINARY_OPS.includes(op) || !opPool.includes(op)) {
      return fail(`Operator "${op}" is not available in your hand.`);
    }
    if (usedOps.has(op)) return fail('Each operator can only be used once.');
    usedOps.add(op);
    cleanOps.push(op);
  }

  if (sqrtIndex !== null) {
    if (!hasSqrt) return fail('You do not hold a √ card this hand.');
    if (!Number.isInteger(sqrtIndex) || sqrtIndex < 0 || sqrtIndex > 3) {
      return fail('Invalid √ placement.');
    }
  }

  const nums = cards.map((c, i) => (sqrtIndex === i ? Math.sqrt(c.value) : c.value));

  // Pass 1: evaluate × and ÷ left-to-right (standard operator precedence).
  const addNums = [nums[0]];
  const addOps = [];
  for (let i = 0; i < 3; i++) {
    const op = cleanOps[i];
    const rhs = nums[i + 1];
    if (op === '*') {
      addNums[addNums.length - 1] = addNums[addNums.length - 1] * rhs;
    } else if (op === '/') {
      if (Math.abs(rhs) < EPS) return fail('Cannot divide by zero.');
      addNums[addNums.length - 1] = addNums[addNums.length - 1] / rhs;
    } else {
      addOps.push(op);
      addNums.push(rhs);
    }
  }

  // Pass 2: evaluate + and − left-to-right.
  let value = addNums[0];
  for (let i = 0; i < addOps.length; i++) {
    value = addOps[i] === '+' ? value + addNums[i + 1] : value - addNums[i + 1];
  }
  if (!Number.isFinite(value)) return fail('Equation produced an invalid number.');
  // Snap tiny floating-point noise (e.g. 1/3*3 = 0.9999999999999999 → 1).
  const nearInt = Math.round(value);
  if (Math.abs(value - nearInt) < EPS) value = nearInt;

  const text = cards
    .map((c, i) => `${sqrtIndex === i ? '√' : ''}${c.value}${i < 3 ? ` ${opSymbol(cleanOps[i])} ` : ''}`)
    .join('');

  return ok({
    value,
    text,
    cardIds: cards.map((c) => c.id),
    ops: cleanOps,
    sqrtIndex,
  });
}

function permutations(arr) {
  if (arr.length <= 1) return [arr.slice()];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of permutations(rest)) out.push([arr[i], ...p]);
  }
  return out;
}

function kPermutations(arr, k) {
  if (k === 0) return [[]];
  const out = [];
  for (let i = 0; i < arr.length; i++) {
    const rest = [...arr.slice(0, i), ...arr.slice(i + 1)];
    for (const p of kPermutations(rest, k - 1)) out.push([arr[i], ...p]);
  }
  return out;
}

/**
 * Find the mathematically optimal equation from `hand` for `target` (20 or 1).
 * Used by bots and as an analytical helper (always deterministic).
 */
export function bestEquationFor(hand, availableOps, hasSqrt, target) {
  const cardPerms = permutations(hand.map((c) => c.id));
  const opPerms = kPermutations(availableOps, 3);
  const sqrtChoices = hasSqrt ? [null, 0, 1, 2, 3] : [null];
  let best = null;
  let bestDist = Infinity;
  for (const cardIds of cardPerms) {
    for (const ops of opPerms) {
      for (const sqrtIndex of sqrtChoices) {
        const res = evaluateEquation(hand, availableOps, hasSqrt, { cardIds, ops, sqrtIndex });
        if (!res.ok) continue;
        const dist = Math.abs(res.value - target);
        if (dist + EPS < bestDist) {
          bestDist = dist;
          best = res;
          if (bestDist < EPS) return best;
        }
      }
    }
  }
  return best;
}

/** Simple fallback valid equation (never optimizes for AFK humans — just avoids /0). */
function defaultValidEquation(hand, availableOps, hasSqrt) {
  const ids = hand.map((c) => c.id);
  const ops = availableOps.slice(0, 3);
  // Try natural order first; if last card is 0 and last op is '/', swap a non-zero card into slot 3.
  const direct = evaluateEquation(hand, availableOps, hasSqrt, { cardIds: ids, ops, sqrtIndex: null });
  if (direct.ok) return direct;
  for (const cardIds of permutations(ids)) {
    for (const opPerm of kPermutations(availableOps, 3)) {
      const res = evaluateEquation(hand, availableOps, hasSqrt, { cardIds, ops: opPerm, sqrtIndex: null });
      if (res.ok) return res;
    }
  }
  return null;
}

/** Compare hand tie-break strength (color hierarchy Gold > Silver > Bronze > Dirt, then value). */
function compareHandTiebreak(pA, pB, side) {
  const sortCards = (hand) =>
    hand.slice().sort((x, y) => {
      const cr = COLOR_RANK[y.color] - COLOR_RANK[x.color];
      if (cr !== 0) return cr;
      return side === 'high' ? y.value - x.value : x.value - y.value;
    });
  const a = sortCards(pA.hand || []);
  const b = sortCards(pB.hand || []);
  for (let i = 0; i < Math.min(a.length, b.length); i++) {
    const cr = COLOR_RANK[a[i].color] - COLOR_RANK[b[i].color];
    if (cr !== 0) return cr;
    const vr = side === 'high' ? a[i].value - b[i].value : b[i].value - a[i].value;
    if (vr !== 0) return vr;
  }
  return 0;
}

// ---------------------------------------------------------------------------
// Setup & Hand Lifecycle
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Equation High-Low requires at least ${MIN_PLAYERS} players.`);
  }
  const opts = normalizeOptions(options);
  const seats = shuffleWith(Array.from({ length: n }, (_, i) => i + 1), rng);
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;

  const state = {
    gameId: 'equation-high-low',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0, // current hand number (1..totalHands)
    totalHands: opts.hands,
    step: 'idle', // idle | bet1 | bet2 | build | reveal | ended
    options: opts,
    durations: {
      bet: opts.betSeconds * 1000,
      build: opts.buildSeconds * 1000,
    },
    roundMs: 0,
    timer: { endsAt: null, remainingMs: null, paused: false },
    order: [], // player ids sorted by seat ascending (#1 → #n)
    players: {},
    dealerIdx: -1, // increments to 0 on Hand 1
    currentId: null,
    deck: [],
    pot: 0,
    carryPot: 0, // odd chip carried to next hand if a split pot is odd
    currentBet: 0,
    raisesThisStreet: 0,
    awaitingNextRound: false,
    awaitingRound: null,
    lastReveal: null,
    events: [],
    seq: 0,
    rngState: seed,
    result: null,
  };

  players.forEach((pl, i) => {
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      seat: seats[i],
      chips: opts.startChips,
      eliminated: false,
      eliminatedHand: null,
      handsWon: 0,
      swingsWon: 0,
      // Per-hand fields:
      inHand: false,
      folded: false,
      allIn: false,
      actedThisStreet: false,
      streetBet: 0,
      handContribution: 0,
      hand: [], // number cards [{ id, value, color, hidden }]
      ops: [...BASE_OPS],
      hasMul: false,
      hasSqrt: false,
      submitted: false,
      target: null, // 'high' | 'low' | 'swing'
      eqHigh: null, // { value, text, cardIds, ops, sqrtIndex }
      eqLow: null,  // { value, text, cardIds, ops, sqrtIndex }
    };
  });
  state.order = Object.values(state.players)
    .sort((a, b) => a.seat - b.seat)
    .map((p) => p.id);

  return state;
}

function seatedAlive(state) {
  return state.order.map((id) => state.players[id]).filter((p) => p && !p.eliminated && p.chips > 0);
}

function contenders(state) {
  return state.order.map((id) => state.players[id]).filter((p) => p && p.inHand && !p.folded);
}

function canBetPlayers(state) {
  return contenders(state).filter((p) => !p.allIn && p.chips > 0);
}

function drawNumberCard(state, hidden) {
  while (state.deck.length) {
    const card = state.deck.shift();
    if (card.kind === 'number') {
      return { id: card.id, value: card.value, color: card.color, hidden: !!hidden };
    }
    // Hidden draw skips special cards (put at bottom of deck).
    state.deck.push(card);
  }
  // Fallback if deck ever ran dry on huge tables
  const val = Math.floor(nextRandom(state) * 11);
  const color = COLORS[Math.floor(nextRandom(state) * COLORS.length)];
  return { id: `fb_${++state.seq}`, value: val, color, hidden: !!hidden };
}

/**
 * Deal one open card to `player`. If a special operator (× or √) is drawn,
 * grant it publicly and draw again until the player gets a number card.
 */
function dealOpenSlot(state, player, now) {
  let guard = 0;
  while (state.deck.length && guard++ < 12) {
    const card = state.deck.shift();
    if (card.kind === 'number') {
      const openCard = { id: card.id, value: card.value, color: card.color, hidden: false };
      player.hand.push(openCard);
      return openCard;
    }
    if (card.special === 'mul' && !player.hasMul) {
      player.hasMul = true;
      if (!player.ops.includes('*')) player.ops.push('*');
      emit(state, { type: 'special_drawn', playerId: player.id, playerName: player.name, special: 'mul' }, now);
    } else if (card.special === 'sqrt' && !player.hasSqrt) {
      player.hasSqrt = true;
      emit(state, { type: 'special_drawn', playerId: player.id, playerName: player.name, special: 'sqrt' }, now);
    }
  }
  const fallback = drawNumberCard(state, false);
  player.hand.push(fallback);
  return fallback;
}

function nextActorAfter(state, fromId) {
  const ord = state.order;
  if (!ord.length) return null;
  const start = ord.indexOf(fromId);
  for (let i = 1; i <= ord.length; i++) {
    const candId = ord[(((start + i) % ord.length) + ord.length) % ord.length];
    const p = state.players[candId];
    if (p && p.inHand && !p.folded && !p.allIn && p.chips > 0) {
      if (!p.actedThisStreet || p.streetBet < state.currentBet) return candId;
    }
  }
  return null;
}

function firstActorForStreet(state) {
  const dealerId = state.order[state.dealerIdx % state.order.length];
  return nextActorAfter(state, dealerId);
}

function maxRaiseCap(state) {
  // Cap a single bet/raise by the largest effective stack among active contenders (at least 1, max 15).
  const active = contenders(state);
  const stacks = active.map((p) => p.chips).filter((c) => c > 0);
  if (!stacks.length) return 1;
  return Math.max(1, Math.min(15, Math.max(...stacks)));
}

function setTimer(state, ms, now) {
  state.roundMs = ms;
  state.timer = { endsAt: now + ms, remainingMs: null, paused: false };
}

function startHand(state, now = Date.now()) {
  if (state.ended) return;
  const alive = seatedAlive(state);
  if (alive.length < 2) {
    endGame(state, now, alive.length === 1 ? 'last_standing' : 'no_chips');
    return;
  }

  state.round += 1;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.lastReveal = null;
  state.dealerIdx = (state.dealerIdx + 1) % state.order.length;
  // Advance dealer button onto an active player.
  for (let i = 0; i < state.order.length; i++) {
    const cand = state.players[state.order[state.dealerIdx]];
    if (cand && !cand.eliminated && cand.chips > 0) break;
    state.dealerIdx = (state.dealerIdx + 1) % state.order.length;
  }

  state.deck = buildDeck(alive.length, () => nextRandom(state));
  state.pot = state.carryPot || 0;
  state.carryPot = 0;
  state.currentBet = 0;
  state.raisesThisStreet = 0;

  for (const id of state.order) {
    const p = state.players[id];
    p.hand = [];
    p.ops = [...BASE_OPS];
    p.hasMul = false;
    p.hasSqrt = false;
    p.folded = false;
    p.allIn = false;
    p.actedThisStreet = false;
    p.streetBet = 0;
    p.handContribution = 0;
    p.submitted = false;
    p.target = null;
    p.eqHigh = null;
    p.eqLow = null;

    if (p.eliminated || p.chips <= 0) {
      p.inHand = false;
      p.eliminated = true;
      continue;
    }
    p.inHand = true;
    const ante = Math.min(ANTE, p.chips);
    p.chips -= ante;
    p.handContribution += ante;
    state.pot += ante;
    if (p.chips === 0) p.allIn = true;

    // Street 1 deal: 1 Hidden Number Card + 1 Open Number Card.
    p.hand.push(drawNumberCard(state, true));
    dealOpenSlot(state, p, now);
  }

  emit(
    state,
    {
      type: 'hand_started',
      hand: state.round,
      totalHands: state.totalHands,
      pot: state.pot,
      dealerId: state.order[state.dealerIdx],
      dealerName: state.players[state.order[state.dealerIdx]]?.name || '',
      activeCount: contenders(state).length,
    },
    now,
  );

  // If fewer than 2 players have chips left to bet after ante, jump straight to Street 2 deal!
  if (canBetPlayers(state).length < 2) {
    dealStreet2(state, now);
    return;
  }

  state.step = 'bet1';
  state.currentId = firstActorForStreet(state);
  setTimer(state, state.durations.bet, now);
}

function dealStreet2(state, now) {
  for (const p of contenders(state)) {
    p.actedThisStreet = false;
    p.streetBet = 0;
    // Deal 2 more open cards (total 4 number cards: 1 hidden + 3 open).
    while (p.hand.length < 4) {
      dealOpenSlot(state, p, now);
    }
  }
  state.currentBet = 0;
  state.raisesThisStreet = 0;
  emit(state, { type: 'street2_dealt', hand: state.round, pot: state.pot }, now);

  if (canBetPlayers(state).length < 2) {
    openBuildPhase(state, now);
    return;
  }

  state.step = 'bet2';
  state.currentId = firstActorForStreet(state);
  setTimer(state, state.durations.bet, now);
}

function openBuildPhase(state, now) {
  state.step = 'build';
  state.currentId = null;
  state.currentBet = 0;
  for (const p of contenders(state)) {
    p.submitted = false;
    p.target = null;
    p.eqHigh = null;
    p.eqLow = null;
  }
  setTimer(state, state.durations.build, now);
  emit(
    state,
    {
      type: 'build_opened',
      hand: state.round,
      pot: state.pot,
      contenders: contenders(state).length,
      seconds: state.options.buildSeconds,
    },
    now,
  );
}

export function beginRound1(state, now = Date.now()) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.step !== 'idle') throw new Error('Hand 1 has already begun.');
  state.startedAt = now;
  startHand(state, now);
}

// ---------------------------------------------------------------------------
// Showdown & Pot Settlement
// ---------------------------------------------------------------------------

function resolveByFold(state, winner, now) {
  const won = state.pot;
  winner.chips += won;
  winner.handsWon += 1;
  state.pot = 0;

  const reveal = {
    hand: state.round,
    reason: 'fold',
    pot: won,
    carryOut: 0,
    swingWinnerId: null,
    highWinners: [{ id: winner.id, name: winner.name, payout: won }],
    lowWinners: [],
    entries: state.order
      .map((id) => state.players[id])
      .filter((p) => p && p.inHand)
      .map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        folded: p.folded,
        won: p.id === winner.id ? won : 0,
        chips: p.chips,
        target: null,
        eqHigh: null,
        eqLow: null,
        // Winner's hidden card stays private when everyone else folds!
        hand: p.hand.map((c) => (c.hidden ? { id: c.id, hidden: true } : c)),
        ops: [...p.ops],
        hasMul: p.hasMul,
        hasSqrt: p.hasSqrt,
      })),
  };

  emit(
    state,
    {
      type: 'hand_resolved',
      hand: state.round,
      reason: 'fold',
      winnerId: winner.id,
      winnerName: winner.name,
      pot: won,
    },
    now,
  );

  finishHandAfterReveal(state, reveal, now);
}

function findSideWinners(candidates, side) {
  if (!candidates.length) return [];
  const target = side === 'high' ? HIGH_TARGET : LOW_TARGET;
  const getEq = (p) => (side === 'high' ? p.eqHigh : p.eqLow);
  let best = [];
  for (const p of candidates) {
    const eq = getEq(p);
    if (!eq) continue;
    if (!best.length) {
      best = [p];
      continue;
    }
    const dCur = Math.abs(eq.value - target);
    const dBest = Math.abs(getEq(best[0]).value - target);
    if (dCur + EPS < dBest) {
      best = [p];
    } else if (Math.abs(dCur - dBest) <= EPS) {
      const tb = compareHandTiebreak(p, best[0], side);
      if (tb > 0) best = [p];
      else if (tb === 0) best.push(p);
    }
  }
  return best;
}

function resolveShowdown(state, now) {
  const active = contenders(state);
  // Ensure every contender has a valid submitted equation (timer expiry / host force fallback).
  for (const p of active) {
    if (!p.submitted) {
      const def = defaultValidEquation(p.hand, p.ops, p.hasSqrt);
      p.target = 'high';
      p.eqHigh = def;
      p.eqLow = null;
      p.submitted = true;
    }
  }

  const totalPot = state.pot;
  state.pot = 0;

  const highPool = active.filter((p) => p.target === 'high' || p.target === 'swing');
  const lowPool = active.filter((p) => p.target === 'low' || p.target === 'swing');

  const rawHighWinners = findSideWinners(highPool, 'high');
  const rawLowWinners = findSideWinners(lowPool, 'low');

  // Check SWING players: a Swing player succeeds ONLY if they win BOTH High and Low.
  const succeededSwings = active.filter(
    (p) =>
      p.target === 'swing' &&
      rawHighWinners.some((w) => w.id === p.id) &&
      rawLowWinners.some((w) => w.id === p.id),
  );
  const failedSwingIds = new Set(
    active
      .filter((p) => p.target === 'swing' && !succeededSwings.some((sw) => sw.id === p.id))
      .map((p) => p.id),
  );

  const payouts = Object.fromEntries(active.map((p) => [p.id, 0]));
  let carryOut = 0;
  let finalHighWinners = [];
  let finalLowWinners = [];
  let swingWinnerIds = [];

  if (succeededSwings.length > 0) {
    // Swing sweep! Split 100% of pot among successful swing winner(s).
    swingWinnerIds = succeededSwings.map((p) => p.id);
    const share = Math.floor(totalPot / succeededSwings.length);
    carryOut = totalPot - share * succeededSwings.length;
    for (const sw of succeededSwings) {
      payouts[sw.id] += share;
      sw.swingsWon += 1;
    }
    finalHighWinners = succeededSwings;
    finalLowWinners = succeededSwings;
  } else {
    // Failed swings drop out of both pools; recalculate High & Low among eligible players.
    const eligHigh = active.filter((p) => p.target === 'high');
    const eligLow = active.filter((p) => p.target === 'low');
    finalHighWinners = findSideWinners(eligHigh, 'high');
    finalLowWinners = findSideWinners(eligLow, 'low');

    if (finalHighWinners.length && finalLowWinners.length) {
      // Standard 50/50 split pot.
      const half = Math.floor(totalPot / 2);
      const odd = totalPot - half * 2;
      const hShare = Math.floor(half / finalHighWinners.length);
      const lShare = Math.floor(half / finalLowWinners.length);
      carryOut = odd + (half - hShare * finalHighWinners.length) + (half - lShare * finalLowWinners.length);
      for (const w of finalHighWinners) payouts[w.id] += hShare;
      for (const w of finalLowWinners) payouts[w.id] += lShare;
    } else if (finalHighWinners.length) {
      const share = Math.floor(totalPot / finalHighWinners.length);
      carryOut = totalPot - share * finalHighWinners.length;
      for (const w of finalHighWinners) payouts[w.id] += share;
    } else if (finalLowWinners.length) {
      const share = Math.floor(totalPot / finalLowWinners.length);
      carryOut = totalPot - share * finalLowWinners.length;
      for (const w of finalLowWinners) payouts[w.id] += share;
    } else {
      // Edge case: every contender declared Swing and EVERY Swing failed → carry pot to next hand (or refund on final hand).
      carryOut = totalPot;
    }
  }

  // On the final hand, never burn/carry chips into the void — award any remainder to top winner (or refund if all swings failed).
  const isLastHand = state.round >= state.totalHands;
  if (carryOut > 0 && isLastHand) {
    if (finalHighWinners.length) {
      payouts[finalHighWinners[0].id] += carryOut;
      carryOut = 0;
    } else if (finalLowWinners.length) {
      payouts[finalLowWinners[0].id] += carryOut;
      carryOut = 0;
    } else if (active.length) {
      const refund = Math.floor(carryOut / active.length);
      let rem = carryOut - refund * active.length;
      for (const p of active) {
        payouts[p.id] += refund + (rem > 0 ? 1 : 0);
        if (rem > 0) rem--;
      }
      carryOut = 0;
    }
  }
  state.carryPot = carryOut;

  for (const p of active) {
    const won = payouts[p.id] || 0;
    if (won > 0) {
      p.chips += won;
      p.handsWon += 1;
    }
  }

  const reveal = {
    hand: state.round,
    reason: swingWinnerIds.length ? 'swing' : 'showdown',
    pot: totalPot,
    carryOut,
    swingWinnerIds,
    failedSwingIds: [...failedSwingIds],
    highWinners: finalHighWinners.map((w) => ({
      id: w.id,
      name: w.name,
      value: w.eqHigh?.value ?? null,
      text: w.eqHigh?.text ?? '',
      distance: w.eqHigh ? Math.abs(w.eqHigh.value - HIGH_TARGET) : null,
      payout: payouts[w.id] || 0,
    })),
    lowWinners: finalLowWinners.map((w) => ({
      id: w.id,
      name: w.name,
      value: w.eqLow?.value ?? null,
      text: w.eqLow?.text ?? '',
      distance: w.eqLow ? Math.abs(w.eqLow.value - LOW_TARGET) : null,
      payout: payouts[w.id] || 0,
    })),
    entries: state.order
      .map((id) => state.players[id])
      .filter((p) => p && p.inHand)
      .map((p) => ({
        id: p.id,
        name: p.name,
        seat: p.seat,
        folded: p.folded,
        target: p.folded ? null : p.target,
        swingFailed: failedSwingIds.has(p.id),
        isHighWinner: finalHighWinners.some((w) => w.id === p.id),
        isLowWinner: finalLowWinners.some((w) => w.id === p.id),
        isSwingWinner: swingWinnerIds.includes(p.id),
        eqHigh: p.folded ? null : p.eqHigh,
        eqLow: p.folded ? null : p.eqLow,
        hand: p.folded ? p.hand.map((c) => (c.hidden ? { id: c.id, hidden: true } : c)) : p.hand,
        ops: [...p.ops],
        hasMul: p.hasMul,
        hasSqrt: p.hasSqrt,
        won: payouts[p.id] || 0,
        contributed: p.handContribution,
        chips: p.chips,
      })),
  };

  emit(
    state,
    {
      type: 'hand_resolved',
      hand: state.round,
      reason: reveal.reason,
      pot: totalPot,
      highWinners: reveal.highWinners.map((w) => w.name),
      lowWinners: reveal.lowWinners.map((w) => w.name),
      swingWinners: swingWinnerIds.map((id) => state.players[id]?.name || ''),
    },
    now,
  );

  finishHandAfterReveal(state, reveal, now);
}

function finishHandAfterReveal(state, reveal, now) {
  // Mark anyone who hit 0 chips as eliminated.
  for (const id of state.order) {
    const p = state.players[id];
    if (!p.eliminated && p.chips <= 0) {
      p.eliminated = true;
      p.eliminatedHand = state.round;
      emit(state, { type: 'player_busted', playerId: p.id, playerName: p.name, hand: state.round }, now);
    }
  }

  state.lastReveal = reveal;
  state.currentId = null;

  const alive = seatedAlive(state);
  const done = state.round >= state.totalHands || alive.length <= 1;
  if (done) {
    const reason = alive.length <= 1 ? 'last_standing' : 'hands_complete';
    endGame(state, now, reason);
    return;
  }

  // Intermediate reveal pauses for the host to start the next hand.
  state.step = 'reveal';
  state.awaitingNextRound = true;
  state.awaitingRound = state.round + 1;
  state.roundMs = 0;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
}

// ---------------------------------------------------------------------------
// Player Actions
// ---------------------------------------------------------------------------

function advanceBettingTurn(state, lastActorId, now) {
  const remaining = contenders(state);
  if (remaining.length === 1) {
    resolveByFold(state, remaining[0], now);
    return;
  }
  const nextId = nextActorAfter(state, lastActorId);
  if (nextId) {
    state.currentId = nextId;
    setTimer(state, state.durations.bet, now);
    return;
  }
  // Street complete!
  if (state.step === 'bet1') {
    dealStreet2(state, now);
  } else {
    openBuildPhase(state, now);
  }
}

function actBet(state, actor, action, now) {
  if (state.step !== 'bet1' && state.step !== 'bet2') {
    return fail('Betting is not open right now.');
  }
  if (state.currentId !== actor.id) {
    const cur = state.players[state.currentId];
    return fail(`It is ${cur?.name || 'another player'}’s turn to act.`);
  }
  if (!actor.inHand || actor.folded || actor.allIn) {
    return fail('You cannot bet right now.');
  }

  const toCall = Math.max(0, state.currentBet - actor.streetBet);
  const type = action.type;

  if (type === 'fold') {
    actor.folded = true;
    actor.actedThisStreet = true;
    emit(state, { type: 'bet_action', action: 'fold', playerId: actor.id, playerName: actor.name, pot: state.pot }, now);
    advanceBettingTurn(state, actor.id, now);
    return ok();
  }

  if (type === 'check') {
    if (toCall > 0) return fail(`You must call ${toCall}, raise, or fold.`);
    actor.actedThisStreet = true;
    emit(state, { type: 'bet_action', action: 'check', playerId: actor.id, playerName: actor.name, pot: state.pot }, now);
    advanceBettingTurn(state, actor.id, now);
    return ok();
  }

  if (type === 'call') {
    if (toCall <= 0) {
      actor.actedThisStreet = true;
      emit(state, { type: 'bet_action', action: 'check', playerId: actor.id, playerName: actor.name, pot: state.pot }, now);
      advanceBettingTurn(state, actor.id, now);
      return ok();
    }
    const paid = Math.min(toCall, actor.chips);
    actor.chips -= paid;
    actor.streetBet += paid;
    actor.handContribution += paid;
    state.pot += paid;
    actor.actedThisStreet = true;
    if (actor.chips === 0) actor.allIn = true;
    emit(
      state,
      {
        type: 'bet_action',
        action: actor.allIn && paid < toCall ? 'all_in' : 'call',
        playerId: actor.id,
        playerName: actor.name,
        amount: paid,
        pot: state.pot,
      },
      now,
    );
    advanceBettingTurn(state, actor.id, now);
    return ok();
  }

  if (type === 'raise') {
    if (state.raisesThisStreet >= MAX_RAISES_PER_STREET) {
      return fail('Maximum raises reached on this street — check, call, or fold.');
    }
    const raiseBy = Math.floor(Number(action.amount));
    if (!Number.isFinite(raiseBy) || raiseBy < 1) {
      return fail('Raise amount must be at least 1 chip.');
    }
    const cap = maxRaiseCap(state);
    if (raiseBy > cap) {
      return fail(`Maximum raise on this table is ${cap} chip${cap === 1 ? '' : 's'}.`);
    }
    const needed = toCall + raiseBy;
    if (actor.chips <= toCall) {
      return fail('You do not have enough chips to raise — call all-in or fold.');
    }
    const paid = Math.min(needed, actor.chips);
    const actualRaise = paid - toCall;
    actor.chips -= paid;
    actor.streetBet += paid;
    actor.handContribution += paid;
    state.pot += paid;
    state.currentBet = actor.streetBet;
    state.raisesThisStreet += 1;
    // Everyone else still able to act must respond to the raise.
    for (const p of contenders(state)) {
      if (p.id !== actor.id) p.actedThisStreet = false;
    }
    actor.actedThisStreet = true;
    if (actor.chips === 0) actor.allIn = true;
    emit(
      state,
      {
        type: 'bet_action',
        action: toCall === 0 ? 'bet' : 'raise',
        playerId: actor.id,
        playerName: actor.name,
        amount: paid,
        raiseBy: actualRaise,
        currentBet: state.currentBet,
        allIn: actor.allIn,
        pot: state.pot,
      },
      now,
    );
    advanceBettingTurn(state, actor.id, now);
    return ok();
  }

  return fail('Choose check, call, raise, or fold.');
}

function actSubmitEquation(state, actor, action, now) {
  if (state.step !== 'build') return fail('Equation building is not open right now.');
  if (!actor.inHand || actor.folded) return fail('You folded this hand.');
  if (actor.submitted) return fail('Your equation is already locked in for this hand.');

  const target = String(action.target || '');
  if (!['high', 'low', 'swing'].includes(target)) {
    return fail('Choose High (20), Low (1), or Swing (both).');
  }

  let eqHigh = null;
  let eqLow = null;

  if (target === 'high' || target === 'swing') {
    const raw = action.eqHigh || (target === 'high' ? action.equation : null);
    const res = evaluateEquation(actor.hand, actor.ops, actor.hasSqrt, raw);
    if (!res.ok) return fail(`High equation: ${res.error}`);
    eqHigh = { value: res.value, text: res.text, cardIds: res.cardIds, ops: res.ops, sqrtIndex: res.sqrtIndex };
  }
  if (target === 'low' || target === 'swing') {
    const raw = action.eqLow || (target === 'low' ? action.equation : null);
    const res = evaluateEquation(actor.hand, actor.ops, actor.hasSqrt, raw);
    if (!res.ok) return fail(`Low equation: ${res.error}`);
    eqLow = { value: res.value, text: res.text, cardIds: res.cardIds, ops: res.ops, sqrtIndex: res.sqrtIndex };
  }

  actor.target = target;
  actor.eqHigh = eqHigh;
  actor.eqLow = eqLow;
  actor.submitted = true;

  const active = contenders(state);
  const doneCount = active.filter((p) => p.submitted).length;
  emit(
    state,
    {
      type: 'equation_locked',
      playerId: actor.id,
      playerName: actor.name,
      lockedCount: doneCount,
      totalContenders: active.length,
    },
    now,
  );

  if (doneCount >= active.length) {
    resolveShowdown(state, now);
  }
  return ok();
}

export function handleAction(state, playerId, action, now = Date.now()) {
  if (!action || typeof action !== 'object') return fail('Invalid action.');
  if (state.ended) return fail('The game has ended.');
  if (state.step === 'idle') return fail('The game has not started yet.');
  const actor = state.players[playerId];
  if (!actor) return fail('Unknown player.');

  if (state.step === 'bet1' || state.step === 'bet2') {
    return actBet(state, actor, action, now);
  }
  if (state.step === 'build') {
    if (action.type === 'submit_equation') return actSubmitEquation(state, actor, action, now);
    return fail('Build and lock in your equation.');
  }
  return fail('No player actions are accepted right now.');
}

// ---------------------------------------------------------------------------
// Timers, Host Actions & Exclusion
// ---------------------------------------------------------------------------

function autoActBet(state, now) {
  const actor = state.players[state.currentId];
  if (!actor) return;
  const toCall = Math.max(0, state.currentBet - actor.streetBet);
  actBet(state, actor, { type: toCall > 0 ? 'fold' : 'check' }, now);
}

export function onTimer(state, now = Date.now()) {
  if (state.ended) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;
  if (state.step === 'bet1' || state.step === 'bet2') {
    autoActBet(state, now);
    return;
  }
  if (state.step === 'build') {
    resolveShowdown(state, now);
  }
}

export function handleHostAction(state, action, now = Date.now()) {
  const type = action?.type;
  if (state.ended) return fail('The game has ended.');

  if (type === 'startRound') {
    if (!state.awaitingNextRound || state.step !== 'reveal') {
      return fail('There is no hand waiting to start.');
    }
    startHand(state, now);
    return ok();
  }

  if (type === 'pause' || type === 'resume') {
    if (state.step === 'idle' || state.step === 'reveal') {
      return fail('There is no running clock right now.');
    }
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
    if (state.step === 'idle') return fail('The game has not started yet.');
    if (state.step === 'bet1' || state.step === 'bet2') {
      autoActBet(state, now);
      return ok();
    }
    if (state.step === 'build') {
      resolveShowdown(state, now);
      return ok();
    }
    if (state.step === 'reveal' && state.awaitingNextRound) {
      startHand(state, now);
      return ok();
    }
    return fail('There is nothing to force right now.');
  }

  return fail('Unknown host action.');
}

export function excludePlayer(state, playerId, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  if (!state.players?.[playerId] || !state.order.includes(playerId)) return ok();
  if (state.order.length <= 1) return fail('Cannot exclude the last remaining player.');

  const wasCurrent = state.currentId === playerId;
  state.order = state.order.filter((id) => id !== playerId);
  delete state.players[playerId];

  if (state.step === 'idle') return ok();
  if (seatedAlive(state).length < 2 && state.step !== 'reveal') {
    const rem = contenders(state);
    if (rem.length === 1 && state.pot > 0) {
      rem[0].chips += state.pot;
      state.pot = 0;
    }
    endGame(state, now, 'last_standing');
    return ok();
  }

  if (state.step === 'bet1' || state.step === 'bet2') {
    const rem = contenders(state);
    if (rem.length === 1) {
      resolveByFold(state, rem[0], now);
      return ok();
    }
    if (wasCurrent) advanceBettingTurn(state, state.order[0], now);
    return ok();
  }

  if (state.step === 'build') {
    const rem = contenders(state);
    if (rem.length === 1) {
      resolveByFold(state, rem[0], now);
      return ok();
    }
    if (rem.every((p) => p.submitted)) resolveShowdown(state, now);
    return ok();
  }

  if (state.step === 'reveal' && seatedAlive(state).length <= 1) {
    endGame(state, now, 'last_standing');
  }
  return ok();
}

// ---------------------------------------------------------------------------
// Final Ranking & Scoring
// ---------------------------------------------------------------------------

function rankPlayers(state) {
  return state.order
    .map((id) => state.players[id])
    .filter(Boolean)
    .sort((a, b) => {
      if (b.chips !== a.chips) return b.chips - a.chips;
      const ea = a.eliminatedHand ?? 999;
      const eb = b.eliminatedHand ?? 999;
      if (eb !== ea) return eb - ea;
      if (b.handsWon !== a.handsWon) return b.handsWon - a.handsWon;
      return a.seat - b.seat;
    });
}

function computeResult(state, reason) {
  const ranked = rankPlayers(state);
  const n = ranked.length;
  const points = {};
  const players = ranked.map((p, i) => {
    const rank = i + 1;
    const delta = payoutFor(rank, n);
    points[p.id] = delta;
    return {
      id: p.id,
      name: p.name,
      rank,
      seat: p.seat,
      chips: p.chips,
      handsWon: p.handsWon,
      swingsWon: p.swingsWon,
      eliminated: p.eliminated,
      eliminatedHand: p.eliminatedHand,
      points: delta,
      team: rank === 1 ? 'champion' : null,
      detail: `${p.chips} chip${p.chips === 1 ? '' : 's'} · ${p.handsWon} hand${p.handsWon === 1 ? '' : 's'} won${p.swingsWon ? ` · ${p.swingsWon} Swing${p.swingsWon === 1 ? '' : 's'}` : ''}`,
    };
  });
  const top = players[0];
  return {
    winner: 'champion',
    winnerId: top?.id ?? null,
    winnerName: top?.name ?? '',
    winnerLabel: top ? `${top.name} wins Equation High-Low` : 'Equation High-Low complete',
    headline: top ? `${top.name.toUpperCase()} WINS EQUATION HIGH-LOW` : 'EQUATION HIGH-LOW COMPLETE',
    subline: `${top?.name || 'Winner'} finished with ${top?.chips ?? 0} chips across ${state.round} hand${state.round === 1 ? '' : 's'}`,
    reason,
    round: state.round,
    totalHands: state.totalHands,
    lastReveal: state.lastReveal,
    points,
    players,
  };
}

function endGame(state, now, reason) {
  if (state.ended) return;
  state.ended = true;
  state.endedAt = now;
  state.step = 'ended';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.currentId = null;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;
  state.result = computeResult(state, reason);
  emit(
    state,
    {
      type: 'game_over',
      hand: state.round,
      winnerId: state.result.winnerId,
      winnerName: state.result.winnerName,
      headline: state.result.headline,
      reason,
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Views (strictly redacted per audience)
// ---------------------------------------------------------------------------

function publicCard(card, revealHidden = false) {
  if (card.hidden && !revealHidden) return { id: card.id, hidden: true };
  return { id: card.id, value: card.value, color: card.color, hidden: !!card.hidden };
}

function publicPlayer(state, id) {
  const p = state.players[id];
  if (!p) return null;
  const revealAll = (state.step === 'reveal' || state.ended) && state.lastReveal?.reason !== 'fold' && p.inHand && !p.folded;
  return {
    id: p.id,
    name: p.name,
    seat: p.seat,
    chips: p.chips,
    eliminated: p.eliminated,
    inHand: p.inHand,
    folded: p.folded,
    allIn: p.allIn,
    streetBet: p.streetBet,
    handContribution: p.handContribution,
    submitted: p.submitted,
    isCurrent: state.currentId === p.id && !state.ended && (state.step === 'bet1' || state.step === 'bet2'),
    isDealer: state.order[state.dealerIdx] === p.id,
    cards: p.hand.map((c) => publicCard(c, revealAll)),
    ops: [...p.ops],
    hasMul: p.hasMul,
    hasSqrt: p.hasSqrt,
    handsWon: p.handsWon,
    swingsWon: p.swingsWon,
    // Target and equations are strictly hidden until showdown reveal!
    target: revealAll ? p.target : null,
    eqHigh: revealAll ? p.eqHigh : null,
    eqLow: revealAll ? p.eqLow : null,
  };
}

function hostSummary(state) {
  const cur = state.currentId ? state.players[state.currentId] : null;
  const active = contenders(state);
  const locked = active.filter((p) => p.submitted).length;
  const stepLabel =
    state.step === 'bet1'
      ? `HAND ${state.round}/${state.totalHands} · STREET 1 BETTING · ${cur?.name || ''}`
      : state.step === 'bet2'
        ? `HAND ${state.round}/${state.totalHands} · FINAL BETTING · ${cur?.name || ''}`
        : state.step === 'build'
          ? `HAND ${state.round}/${state.totalHands} · BUILD FORMULAS · ${locked}/${active.length} LOCKED`
          : state.step === 'reveal'
            ? `HAND ${state.round} SHOWDOWN · START HAND ${state.round + 1}`
            : state.step === 'ended'
              ? 'GAME OVER'
              : 'GET READY';

  const feed = [];
  for (let i = state.events.length - 1; i >= 0 && feed.length < 12; i--) {
    const ev = state.events[i];
    if (ev.type === 'hand_started') {
      feed.push({ tone: 'round', tag: `HAND ${ev.hand}`, text: `Hand ${ev.hand}/${ev.totalHands} dealt — Pot ${ev.pot} chips (Dealer: ${ev.dealerName})` });
    } else if (ev.type === 'bet_action') {
      const txt =
        ev.action === 'fold'
          ? `${ev.playerName} folded`
          : ev.action === 'check'
            ? `${ev.playerName} checked`
            : ev.action === 'call'
              ? `${ev.playerName} called ${ev.amount} (Pot ${ev.pot})`
              : ev.action === 'all_in'
                ? `${ev.playerName} went ALL-IN for ${ev.amount} (Pot ${ev.pot})`
                : `${ev.playerName} ${ev.action === 'bet' ? 'bet' : 'raised'} ${ev.amount} (to ${ev.currentBet} · Pot ${ev.pot})`;
      feed.push({ tone: ev.action === 'fold' ? 'flame' : 'spot', tag: ev.action.toUpperCase(), text: txt });
    } else if (ev.type === 'special_drawn') {
      feed.push({ tone: 'sky', tag: 'MODIFIER', text: `${ev.playerName} drew ${ev.special === 'mul' ? '× Multiply' : '√ Square Root'}!` });
    } else if (ev.type === 'equation_locked') {
      feed.push({ tone: 'mint', tag: 'LOCKED', text: `${ev.playerName} locked their equation (${ev.lockedCount}/${ev.totalContenders})` });
    } else if (ev.type === 'hand_resolved') {
      const summary =
        ev.reason === 'fold'
          ? `${ev.winnerName} won ${ev.pot} chips (everyone else folded)`
          : ev.reason === 'swing'
            ? `SWING SWEEP! ${(ev.swingWinners || []).join(', ')} took all ${ev.pot} chips`
            : `Showdown (${ev.pot} chips) · High: ${(ev.highWinners || []).join(', ') || '—'} · Low: ${(ev.lowWinners || []).join(', ') || '—'}`;
      feed.push({ tone: 'finish', tag: 'SHOWDOWN', text: summary });
    } else if (ev.type === 'player_busted') {
      feed.push({ tone: 'flame', tag: 'BUSTED', text: `${ev.playerName} ran out of chips` });
    }
  }

  const roster = rankPlayers(state).map((p, i) => ({
    rank: i + 1,
    name: p.name,
    right: p.eliminated ? 'BUSTED' : `${p.chips} CHIPS`,
    sub: `#${p.seat}${p.folded ? ' · folded' : p.allIn ? ' · all-in' : ''}${p.hasMul ? ' · ×' : ''}${p.hasSqrt ? ' · √' : ''}`,
  }));

  return {
    stepLabel,
    hint:
      state.step === 'bet1' || state.step === 'bet2'
        ? `${cur?.name || 'Current player'} to act — timer expiry or Force auto-checks (or folds if facing a bet).`
        : state.step === 'build'
          ? `${locked}/${active.length} players locked equations — timer expiry or Force resolves showdown.`
          : state.step === 'reveal'
            ? `Hand ${state.round} complete — click Start Round ${state.round + 1} when ready.`
            : 'Equation High-Low — closest to 20 (High) and 1 (Low) split the pot.',
    stats: [
      { label: 'Hand', value: `${state.round}/${state.totalHands}` },
      { label: 'Pot', value: `${state.pot} chips` },
      { label: 'To call', value: `${state.currentBet}` },
      { label: 'In hand', value: `${active.length}/${state.order.length}` },
    ],
    feed,
    roster,
  };
}

function dealView(state, ctx) {
  return {
    phase: 'dealing',
    totalHands: state.totalHands,
    startChips: state.options.startChips,
    totalPlayers: ctx.totalPlayers ?? state.order.length,
    drawnCount: ctx.drawnCount ?? 0,
    roundMs: 0,
    timer: state.timer,
  };
}

export function publicView(state, ctx = {}) {
  if (ctx.phase === 'dealing' || state.round < 1 || state.step === 'idle') {
    return {
      ...dealView(state, ctx),
      host: {
        hint: 'Everyone taps their card to draw a table seat. Once all players have drawn, begin Hand 1.',
      },
      players: state.order.map((id) => ({ id, name: state.players[id].name })),
    };
  }
  return {
    phase: state.ended ? 'ended' : 'playing',
    ended: state.ended,
    round: state.round,
    totalHands: state.totalHands,
    step: state.step,
    pot: state.pot,
    carryPot: state.carryPot,
    currentBet: state.currentBet,
    raisesThisStreet: state.raisesThisStreet,
    maxRaises: MAX_RAISES_PER_STREET,
    maxRaise: maxRaiseCap(state),
    awaitingNextRound: !!state.awaitingNextRound,
    awaitingRound: state.awaitingRound ?? null,
    nextRound: state.awaitingRound ?? state.round,
    roundMs: state.roundMs,
    timer: state.timer,
    currentPlayerId: state.currentId,
    currentPlayerName: state.currentId ? state.players[state.currentId]?.name || null : null,
    dealerId: state.order[state.dealerIdx] || null,
    players: state.order.map((id) => publicPlayer(state, id)).filter(Boolean),
    reveal: state.step === 'reveal' || state.ended ? state.lastReveal : null,
    events: state.events,
    host: hostSummary(state),
    result: state.ended ? state.result : null,
  };
}

export function playerView(state, playerId, ctx = {}) {
  const actor = state.players[playerId];
  if (!actor) return null;

  if (ctx.phase === 'dealing' || state.round < 1 || state.step === 'idle') {
    return {
      ...dealView(state, ctx),
      drawn: !!ctx.drawn,
      you: ctx.drawn ? { id: actor.id, name: actor.name, seat: actor.seat } : null,
      players: state.order.map((id) => ({
        id,
        name: state.players[id].name,
        ...(id === playerId && ctx.drawn ? { seat: state.players[id].seat } : {}),
        drawn: id === playerId ? !!ctx.drawn : undefined,
        isYou: id === playerId,
      })),
    };
  }

  const pub = publicView(state, ctx);
  const isMyTurn = !state.ended && (state.step === 'bet1' || state.step === 'bet2') && state.currentId === playerId && !actor.folded && !actor.allIn;
  const toCall = isMyTurn ? Math.max(0, state.currentBet - actor.streetBet) : 0;
  const cap = maxRaiseCap(state);
  const canRaise = isMyTurn && state.raisesThisStreet < MAX_RAISES_PER_STREET && actor.chips > toCall && cap >= 1;
  const maxMyRaise = canRaise ? Math.min(cap, actor.chips - toCall) : 0;
  const canSubmitEquation = !state.ended && state.step === 'build' && actor.inHand && !actor.folded && !actor.submitted;

  return {
    ...pub,
    players: pub.players.map((row) => ({ ...row, isYou: row.id === playerId })),
    you: {
      id: actor.id,
      name: actor.name,
      seat: actor.seat,
      chips: actor.chips,
      eliminated: actor.eliminated,
      inHand: actor.inHand,
      folded: actor.folded,
      allIn: actor.allIn,
      streetBet: actor.streetBet,
      handContribution: actor.handContribution,
      // Always show your own hidden card privately!
      hand: actor.hand.map((c) => ({ id: c.id, value: c.value, color: c.color, hidden: !!c.hidden })),
      ops: [...actor.ops],
      hasMul: actor.hasMul,
      hasSqrt: actor.hasSqrt,
      isYourTurn: isMyTurn,
      toCall,
      canCheck: isMyTurn && toCall === 0,
      canCall: isMyTurn && toCall > 0,
      callAmount: isMyTurn ? Math.min(toCall, actor.chips) : 0,
      canRaise,
      maxRaise: maxMyRaise,
      canFold: isMyTurn,
      canSubmitEquation,
      submitted: actor.submitted,
      target: actor.target,
      eqHigh: actor.eqHigh,
      eqLow: actor.eqLow,
    },
  };
}

export function describePlayerAction(state, playerId, action) {
  const actor = state?.players?.[playerId];
  if (!actor || !action) return null;
  if (action.type === 'check') return { kind: 'bet', text: 'checked' };
  if (action.type === 'call') return { kind: 'bet', text: 'called' };
  if (action.type === 'fold') return { kind: 'bet', text: 'folded' };
  if (action.type === 'raise') return { kind: 'bet', text: `raised by ${action.amount}` };
  if (action.type === 'submit_equation') {
    const t = action.target === 'swing' ? 'SWING (High + Low)' : action.target === 'low' ? 'LOW (1)' : 'HIGH (20)';
    return { kind: 'equation', text: `locked a ${t} formula` };
  }
  return { kind: 'action', text: String(action.type || 'action') };
}

export function isEnded(state) {
  return !!state?.ended;
}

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
