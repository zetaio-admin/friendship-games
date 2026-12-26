// Gem Black Market — pure rules engine (no I/O, deterministic given inputs).
// Adapted from The Devil's Plan S3 Day 3 for 8+ players (no upper limit) on
// phones + a shared TV screen. Every player plays every round; the final
// ranking pays out game-night points.
//
// Flow:
//   • Dealing (platform draw): each player privately draws a number 1..N. Draws
//     set the base turn order (ascending) and break ties. A secret single-cycle
//     "Manitto" partner map is fixed at setup and only revealed in the result.
//   • Opening bid (Round 1 only): every player secretly bids 0..MAX_BID points
//     to lead first. Highest bid wins (ties: lower draw); only the winner pays
//     their bid, as a Round 1 cost. Missing bids count as 0.
//   • Round deal: a fresh deck of N+2 gems + 2 bombs (−6, −4) is shuffled and
//     dealt — one card per player (in turn order starting at the first player),
//     3 cards to the Buyers' slot, 1 to the trash. Round 1's leader is the bid
//     winner; later rounds are led by whoever holds Bomb −6, else Bomb −4,
//     else the previous leader.
//   • Swap passes: every player must swap once per pass. Pass 1 ("cw") runs
//     turnOrder first→last; Pass 2 ("ccw") runs reverse turnOrder (the first
//     player goes first in pass 1 and last in pass 2). A turn swaps the
//     actor's card with another player, a Buyers' slot (0..2), or the trash.
//     Bombs can only be swapped with another player. Whenever a player gives
//     away a bomb (their outgoing card is a bomb), they immediately gain +3
//     points for the round. Swap timer expiry / host force auto-swaps the
//     current actor with the next other player in the pass order.
//   • Peek: during the swap passes any player may pay peekCost (from their
//     round score) to privately look at a Buyers' slot card or the trash. It
//     does not consume their turn.
//   • Round reveal: a gem scores value × (number of Buyers' slot cards of its
//     type) when at least one buyer matches, else 0; a scoring Diamond adds +1.
//     A held bomb subtracts its value (−6 / −4). Round score = gem + bomb +
//     bombBonus + diamondBonus − peekCost − bidCost. Reveals are public; the
//     next round waits for the host.
//   • Game end: final score = own total × manitto's own total. Rank by final
//     score desc, own total desc, lower draw. Payout by rank: 1st +4, 2nd +2,
//     3rd +1, second-last −1, last −2, everyone else 0. The manitto map is
//     revealed in the result.

export const MIN_PLAYERS = 8;
export const MAX_PLAYERS = Infinity;
export const MAX_BID = 10;
export const BOMB_VALUES = Object.freeze([-6, -4]);
export const BOMB_BONUS = 3;
export const BUYER_SLOT_COUNT = 3;
export const ROUND_CHOICES = Object.freeze([2, 3, 4]);
export const SWAP_SECOND_CHOICES = Object.freeze([45, 60, 90, 120]);
export const BID_SECOND_CHOICES = Object.freeze([20, 30, 45, 60]);
export const PEEK_COST_CHOICES = Object.freeze([1, 2]);
export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

export const meta = {
  id: 'gem-black-market',
  title: 'Gem Black Market',
  tagline: 'Pass the gems. Dump the bombs. Trust no one.',
  description:
    'A tense trading floor: every round is dealt fresh, then two forced swap passes send gems and bombs around the table. Dump a bomb on someone else for +3 points, pay to peek at the buyers’ slots, and score against hidden buyer demands. After the final reveal your total is multiplied by your secret manitto’s total — so you never know who you’re helping.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '8+ players',
  durationLabel: '30–45 min',
  accent: '#2dd4bf',
  optionDefs: [
    {
      key: 'rounds',
      label: 'Rounds',
      type: 'select',
      default: 3,
      choices: [
        { value: 2, label: '2 rounds' },
        { value: 3, label: '3 rounds' },
        { value: 4, label: '4 rounds' },
      ],
    },
    {
      key: 'swapSeconds',
      label: 'Swap timer (per turn)',
      type: 'select',
      default: 60,
      choices: [
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes' },
      ],
    },
    {
      key: 'bidSeconds',
      label: 'Opening bid timer',
      type: 'select',
      default: 30,
      choices: [
        { value: 20, label: '20 seconds' },
        { value: 30, label: '30 seconds' },
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
      ],
    },
    {
      key: 'peekCost',
      label: 'Peek cost',
      type: 'select',
      default: 1,
      choices: [
        { value: 1, label: '1 point' },
        { value: 2, label: '2 points' },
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

/** Stateful LCG (same constants as Rules Race) so deals survive JSON round-trips. */
function nextRandom(state) {
  state.rngState = (Math.imul(state.rngState, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

function shuffleWithState(arr, state) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(nextRandom(state) * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function emit(state, ev, now = Date.now()) {
  state.seq = (state.seq || 0) + 1;
  const e = { id: state.seq, ts: now, round: state.round ?? 0, ...ev };
  state.events.push(e);
  if (state.events.length > 600) state.events = state.events.slice(-600);
  return e;
}

function addNotice(state, to, notice, now = Date.now()) {
  state.noticeSeq = (state.noticeSeq || 0) + 1;
  const n = { id: state.noticeSeq, to, ts: now, ...notice };
  state.notices.push(n);
  if (state.notices.length > 300) state.notices = state.notices.slice(-300);
  return n;
}

/** Strict integer parse for action payloads (accepts numeric strings). */
function toInteger(v) {
  if (typeof v === 'number') return Number.isInteger(v) ? v : null;
  if (typeof v === 'string' && v.trim() !== '') {
    const n = Number(v);
    return Number.isInteger(n) ? n : null;
  }
  return null;
}

function pickOption(value, choices, fallback) {
  const n = Number(value);
  return choices.includes(n) ? n : fallback;
}

function cardCopy(card) {
  return card ? { ...card } : null;
}

function ensureLedger(state, round, id) {
  if (!state.ledgers[round]) state.ledgers[round] = {};
  if (!state.ledgers[round][id]) {
    state.ledgers[round][id] = { bidCost: 0, bombBonus: 0, peekCost: 0 };
  }
  return state.ledgers[round][id];
}

// ---------------------------------------------------------------------------
// Deck, manitto & payout helpers (exported for tests / UI copy)
// ---------------------------------------------------------------------------

/** The 9-player base gem list (11 gems): copper 1,1,2,2 · silver 2,3,4 · gold 4,5 · diamond 5,6. */
const BASE_GEMS_9 = Object.freeze([
  ['copper', 1],
  ['copper', 1],
  ['copper', 2],
  ['copper', 2],
  ['silver', 2],
  ['silver', 3],
  ['silver', 4],
  ['gold', 4],
  ['gold', 5],
  ['diamond', 5],
  ['diamond', 6],
]);

const EXTRA_CYCLE = ['diamond', 'gold', 'silver', 'copper'];
const EXTRA_START = { diamond: 7, gold: 6, silver: 5, copper: 3 };

function typeLabel(type) {
  return type.charAt(0).toUpperCase() + type.slice(1);
}

function minusText(n) {
  const v = Number(n) || 0;
  return v < 0 ? `−${Math.abs(v)}` : String(v);
}

/**
 * Build the deterministic (unshuffled) deck for N players: N+2 gems + 2 bombs
 * (−6, −4) = N+4 cards. N=9 uses the show's base 11 gems; N=8 drops one
 * Copper 1; N>9 appends gems cycling diamond/gold/silver/copper with rising
 * values (diamond 7,8,… · gold 6,7,… · silver 5,6,… · copper 3,4,…).
 * Smaller tables (only reachable after host exclusions) drop the cheapest
 * gems first from the base list. Cards: { id, kind, type, value, label }.
 */
export function buildDeck(playerCount) {
  const n = Number(playerCount);
  if (!Number.isInteger(n) || n < 1) {
    throw new Error('Deck size needs at least one player.');
  }
  const gemTarget = n + 2;
  let gems;
  if (n <= 9) {
    // BASE_GEMS_9 is sorted cheapest-first: N=8 drops one Copper 1, N=7 both, etc.
    const trim = Math.max(0, BASE_GEMS_9.length - gemTarget);
    gems = BASE_GEMS_9.slice(trim).map(([type, value]) => [type, value]);
  } else {
    gems = BASE_GEMS_9.map(([type, value]) => [type, value]);
    const nextValue = { ...EXTRA_START };
    let ci = 0;
    while (gems.length < gemTarget) {
      const type = EXTRA_CYCLE[ci % EXTRA_CYCLE.length];
      gems.push([type, nextValue[type]]);
      nextValue[type] += 1;
      ci += 1;
    }
  }

  const seen = {};
  const cards = gems.map(([type, value]) => {
    const base = `${type}_${value}`;
    const idx = seen[base] || 0;
    seen[base] = idx + 1;
    const suffix = String.fromCharCode(97 + idx); // a, b, c…
    return {
      id: `${base}_${suffix}`,
      kind: 'gem',
      type,
      value,
      label: `${typeLabel(type)} ${minusText(value)}`,
    };
  });
  for (const value of BOMB_VALUES) {
    cards.push({
      id: `bomb_${value}`,
      kind: 'bomb',
      type: 'bomb',
      value,
      label: `Bomb ${minusText(value)}`,
    });
  }
  return cards;
}

/**
 * Random single-cycle derangement over `ids`: shuffle a ring and point each
 * player at the next one (the last points back at the first). No self-loops
 * for 2+ players; kept secret until the final result.
 */
export function buildManitto(ids, rng = Math.random) {
  const ring = shuffle(ids, rng);
  const map = {};
  for (let i = 0; i < ring.length; i++) {
    map[ring[i]] = ring[(i + 1) % ring.length];
  }
  return map;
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

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = Array.isArray(players) ? players.length : 0;
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Player count must be at least ${MIN_PLAYERS}.`);
  }
  const rounds = pickOption(options.rounds, ROUND_CHOICES, 3);
  const swapSeconds = pickOption(options.swapSeconds, SWAP_SECOND_CHOICES, 60);
  const bidSeconds = pickOption(options.bidSeconds, BID_SECOND_CHOICES, 30);
  const peekCost = pickOption(options.peekCost, PEEK_COST_CHOICES, 1);
  const draws = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;

  const order = players.map((pl) => pl.id);
  const state = {
    gameId: 'gem-black-market',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0,
    roundsTotal: rounds,
    step: 'idle', // idle | bid | swap | reveal | ended
    options: { rounds, swapSeconds, bidSeconds, peekCost },
    durations: { bid: bidSeconds * 1000, swap: swapSeconds * 1000 },
    roundMs: 0,
    timer: { endsAt: null, remainingMs: null, paused: false },
    order,
    players: {},
    manitto: buildManitto(order, rng),
    turnOrder: [],
    bids: {},
    bidResult: null,
    firstPlayerId: null,
    firstPlayerReason: null,
    pass: null, // 'cw' | 'ccw'
    turnIndex: null,
    hands: {},
    buyersSlot: [],
    trash: null,
    roundReveal: null,
    roundReveals: [],
    ledgers: {},
    roundScores: {},
    peeks: {},
    pendingFirstPlayerId: null,
    pendingFirstReason: null,
    awaitingNextRound: false,
    awaitingRound: null,
    excluded: {},
    events: [],
    notices: [],
    seq: 0,
    noticeSeq: 0,
    rngState: seed,
    result: null,
  };

  players.forEach((pl, i) => {
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      draw: draws[i],
      hand: null,
    };
  });

  return state;
}

export function beginRound1(state, now = Date.now()) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.step !== 'idle') throw new Error('Round 1 has already begun.');
  state.startedAt = now;
  state.round = 1;
  state.step = 'bid';
  state.roundReveal = null;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.bids = {};
  state.bidResult = null;
  state.roundMs = state.durations.bid;
  state.timer = { endsAt: now + state.roundMs, remainingMs: null, paused: false };
  emit(
    state,
    {
      type: 'bid_started',
      round: 1,
      seconds: state.options.bidSeconds,
      totalPlayers: state.order.length,
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Round deal & swap turn helpers
// ---------------------------------------------------------------------------

function activeIds(state) {
  return state.order.filter((id) => state.players[id]);
}

/** Current pass order: clockwise = turnOrder, reverse = reversed turnOrder. */
function passOrder(state) {
  const order = state.turnOrder.filter((id) => state.players[id]);
  return state.pass === 'ccw' ? order.slice().reverse() : order;
}

function currentActorId(state) {
  if (state.step !== 'swap' || state.turnIndex == null) return null;
  const order = passOrder(state);
  const id = order[state.turnIndex];
  return id && state.players[id] ? id : null;
}

function startSwapTurn(state, now) {
  const actorId = currentActorId(state);
  const actor = actorId ? state.players[actorId] : null;
  state.roundMs = state.durations.swap;
  state.timer = { endsAt: now + state.roundMs, remainingMs: null, paused: false };
  emit(
    state,
    {
      type: 'turn_started',
      round: state.round,
      pass: state.pass,
      turnIndex: state.turnIndex,
      playerId: actorId,
      playerName: actor ? actor.name : '',
      swapSeconds: state.options.swapSeconds,
    },
    now,
  );
}

function startRoundDeal(state, round, firstPlayerId, reason, now) {
  const n = state.order.length;
  if (!n) {
    endGame(state, now);
    return;
  }
  state.round = round;
  // Base order = ascending private draw; rotate so firstPlayerId leads, then wrap.
  const base = activeIds(state).sort((a, b) => state.players[a].draw - state.players[b].draw);
  let startIdx = base.indexOf(firstPlayerId);
  if (startIdx < 0) startIdx = 0;
  const turnOrder = [...base.slice(startIdx), ...base.slice(0, startIdx)];

  const deck = shuffleWithState(buildDeck(n), state);
  const hands = {};
  for (const id of state.order) {
    if (state.players[id]) state.players[id].hand = null;
  }
  turnOrder.forEach((id, i) => {
    hands[id] = deck[i];
    state.players[id].hand = deck[i];
  });
  state.turnOrder = turnOrder;
  state.hands = hands;
  state.buyersSlot = [deck[n], deck[n + 1], deck[n + 2]];
  state.trash = deck[n + 3];
  state.firstPlayerId = turnOrder[0];
  state.firstPlayerReason = reason;
  state.pass = 'cw';
  state.turnIndex = 0;
  state.step = 'swap';
  state.roundReveal = null;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.pendingFirstPlayerId = null;
  state.pendingFirstReason = null;
  state.roundScores[round] = {};
  state.peeks[round] = {};

  // Round ledger: zeros for everyone; Round 1's bid winner keeps their bidCost.
  const prevLedger = state.ledgers[round] || {};
  const ledgers = {};
  for (const id of state.order) {
    ledgers[id] = {
      bidCost: round === 1 ? prevLedger[id]?.bidCost || 0 : 0,
      bombBonus: 0,
      peekCost: 0,
    };
  }
  state.ledgers[round] = ledgers;

  emit(
    state,
    {
      type: 'round_started',
      round,
      firstPlayerId: turnOrder[0],
      firstPlayerName: state.players[turnOrder[0]].name,
      firstPlayerReason: reason,
      turnOrder: turnOrder.map((id) => ({
        id,
        name: state.players[id].name,
        draw: state.players[id].draw,
      })),
    },
    now,
  );
  startSwapTurn(state, now);
}

// ---------------------------------------------------------------------------
// Opening bid
// ---------------------------------------------------------------------------

function resolveBids(state, now) {
  const ids = activeIds(state);
  if (!ids.length) {
    endGame(state, now);
    return;
  }
  for (const id of ids) {
    if (state.bids[id] == null) state.bids[id] = 0;
  }
  let winnerId = ids[0];
  for (const id of ids.slice(1)) {
    const amount = state.bids[id];
    const best = state.bids[winnerId];
    if (amount > best || (amount === best && state.players[id].draw < state.players[winnerId].draw)) {
      winnerId = id;
    }
  }
  const amount = state.bids[winnerId];
  state.firstPlayerId = winnerId;
  state.firstPlayerReason = 'bid';
  state.bidResult = { winnerId, winnerName: state.players[winnerId].name, amount };
  if (!state.ledgers[state.round]) state.ledgers[state.round] = {};
  for (const id of ids) {
    state.ledgers[state.round][id] = { bidCost: 0, bombBonus: 0, peekCost: 0 };
  }
  state.ledgers[state.round][winnerId].bidCost = amount;
  emit(
    state,
    {
      type: 'bid_resolved',
      winnerId,
      winnerName: state.players[winnerId].name,
      amount,
    },
    now,
  );
  startRoundDeal(state, state.round, winnerId, 'bid', now);
}

function actBid(state, actor, action, now) {
  if (state.step !== 'bid') return fail('The opening bid is not open.');
  if (state.bids[actor.id] != null) return fail('You already submitted a bid.');
  const amount = toInteger(action.amount);
  if (amount == null || amount < 0 || amount > MAX_BID) {
    return fail(`Bid a whole number from 0 to ${MAX_BID}.`);
  }
  state.bids[actor.id] = amount;
  addNotice(state, actor.id, { type: 'bid_locked', round: state.round, amount }, now);
  const submittedCount = state.order.filter((id) => state.bids[id] != null).length;
  const totalPlayers = state.order.length;
  emit(
    state,
    {
      type: 'bid_submitted',
      playerId: actor.id,
      playerName: actor.name,
      submittedCount,
      totalPlayers,
    },
    now,
  );
  if (submittedCount >= totalPlayers) resolveBids(state, now);
  return ok();
}

// ---------------------------------------------------------------------------
// Swaps
// ---------------------------------------------------------------------------

/** Resolve the flexible swap action payload into { kind, playerId?, slotIndex? }. */
function parseSwapTarget(action) {
  let kind = action?.targetKind;
  let playerId = action?.targetPlayerId ?? null;
  if (kind == null || kind === '') {
    if (action?.targetId != null) {
      kind = 'player';
      playerId = action.targetId;
    } else if (action?.slotIndex != null || action?.index != null) {
      kind = 'slot';
    } else if (action?.where === 'trash' || action?.targetTrash === true) {
      kind = 'trash';
    }
  }
  kind = typeof kind === 'string' ? kind.toLowerCase() : '';
  if (kind === 'player') {
    const id = playerId ?? action?.targetId ?? null;
    return { kind, playerId: id };
  }
  if (kind === 'slot') {
    const raw = action?.slotIndex ?? action?.index ?? null;
    return { kind, rawSlot: raw };
  }
  if (kind === 'trash') return { kind };
  return { kind: null };
}

function grantBombBonus(state, playerId, amount, now) {
  const ledger = ensureLedger(state, state.round, playerId);
  ledger.bombBonus += amount;
  const p = state.players[playerId];
  emit(
    state,
    {
      type: 'bomb_bonus',
      playerId,
      playerName: p ? p.name : '',
      amount,
      round: state.round,
    },
    now,
  );
}

/**
 * Perform one swap for `actorId`. `target` is { kind:'player', playerId } |
 * { kind:'slot', slotIndex } | { kind:'trash' }. Emits bomb_bonus events for
 * outgoing bombs (player swaps only) and one public swap_made event (never
 * containing card identities).
 */
function applySwap(state, actorId, target, { auto = false, now = Date.now() } = {}) {
  const actor = state.players[actorId];
  if (!actor) return false;
  const round = state.round;
  const pass = state.pass;
  const turnIndex = state.turnIndex;
  const actorCard = state.hands[actorId] || null;
  let base;

  if (target.kind === 'player') {
    const targetId = target.playerId;
    const targetPlayer = state.players[targetId];
    if (!targetPlayer) return false;
    const targetCard = state.hands[targetId] || null;
    state.hands[actorId] = targetCard;
    state.hands[targetId] = actorCard;
    actor.hand = state.hands[actorId];
    targetPlayer.hand = state.hands[targetId];
    // Bomb +3: whoever gives away a bomb (their outgoing card) gains 3 points.
    if (actorCard && actorCard.kind === 'bomb') grantBombBonus(state, actorId, BOMB_BONUS, now);
    if (targetCard && targetCard.kind === 'bomb') grantBombBonus(state, targetId, BOMB_BONUS, now);
    base = { targetKind: 'player', targetPlayerId: targetId, targetPlayerName: targetPlayer.name };
  } else if (target.kind === 'slot') {
    const idx = target.slotIndex;
    const slotCard = state.buyersSlot[idx];
    state.buyersSlot[idx] = actorCard;
    state.hands[actorId] = slotCard;
    actor.hand = state.hands[actorId];
    base = { targetKind: 'slot', slotIndex: idx };
  } else if (target.kind === 'trash') {
    const trashCard = state.trash;
    state.trash = actorCard;
    state.hands[actorId] = trashCard;
    actor.hand = state.hands[actorId];
    base = { targetKind: 'trash' };
  } else {
    return false;
  }

  emit(
    state,
    {
      type: 'swap_made',
      round,
      pass,
      turnIndex,
      playerId: actorId,
      playerName: actor.name,
      ...base,
      auto: !!auto,
    },
    now,
  );
  return true;
}

/** Advance to the next turn in the pass, flip to the reverse pass, or reveal. */
function advanceAfterSwap(state, now) {
  const n = state.turnOrder.filter((id) => state.players[id]).length;
  const nextIdx = (state.turnIndex ?? 0) + 1;
  if (n > 0 && nextIdx < n) {
    state.turnIndex = nextIdx;
    startSwapTurn(state, now);
    return;
  }
  if (n > 0 && state.pass === 'cw') {
    state.pass = 'ccw';
    state.turnIndex = 0;
    emit(state, { type: 'pass_changed', round: state.round, pass: 'ccw' }, now);
    startSwapTurn(state, now);
    return;
  }
  computeRoundReveal(state, now);
}

function actSwap(state, actor, action, now) {
  if (state.step !== 'swap') return fail('It is not time to swap.');
  const currentId = currentActorId(state);
  if (currentId !== actor.id) {
    const cur = currentId ? state.players[currentId] : null;
    return fail(`It is ${cur ? cur.name : 'another player'}'s turn to swap.`);
  }
  const target = parseSwapTarget(action);

  if (target.kind === 'player') {
    const targetId = target.playerId;
    if (targetId === actor.id) return fail('You cannot swap with yourself.');
    if (targetId == null || !state.players[targetId] || !state.order.includes(targetId)) {
      return fail('Choose another active player to swap with.');
    }
    applySwap(state, actor.id, { kind: 'player', playerId: targetId }, { auto: false, now });
    advanceAfterSwap(state, now);
    return ok();
  }

  if (target.kind === 'slot') {
    const actorCard = state.hands[actor.id];
    if (actorCard && actorCard.kind === 'bomb') {
      return fail('A bomb can only be swapped with another player.');
    }
    const slotIndex = toInteger(target.rawSlot);
    if (slotIndex == null || slotIndex < 0 || slotIndex >= BUYER_SLOT_COUNT) {
      return fail('Choose buyer slot 1, 2 or 3.');
    }
    applySwap(state, actor.id, { kind: 'slot', slotIndex }, { auto: false, now });
    advanceAfterSwap(state, now);
    return ok();
  }

  if (target.kind === 'trash') {
    const actorCard = state.hands[actor.id];
    if (actorCard && actorCard.kind === 'bomb') {
      return fail('A bomb can only be swapped with another player.');
    }
    applySwap(state, actor.id, { kind: 'trash' }, { auto: false, now });
    advanceAfterSwap(state, now);
    return ok();
  }

  return fail('Choose a player, a buyer slot, or the trash to swap with.');
}

/**
 * Timeout / host-forced swap: the current actor swaps with the next other
 * active player in the current pass order (fallback: first other active
 * player in state.order). Performs one swap, then advances.
 */
function autoSwapCurrent(state, now) {
  if (state.step !== 'swap') return false;
  const actorId = currentActorId(state);
  if (!actorId) {
    // Defensive recovery for a malformed turn state.
    if (!state.turnOrder.filter((id) => state.players[id]).length) computeRoundReveal(state, now);
    return false;
  }
  const full = passOrder(state);
  let targetId = null;
  const idx = full.indexOf(actorId);
  for (let k = 1; k <= full.length; k++) {
    const cand = full[(idx + k) % full.length];
    if (cand !== actorId && state.players[cand]) {
      targetId = cand;
      break;
    }
  }
  if (!targetId) {
    targetId = state.order.find((id) => id !== actorId && state.players[id]) || null;
  }
  if (targetId) {
    applySwap(state, actorId, { kind: 'player', playerId: targetId }, { auto: true, now });
  } else {
    // Degenerate table (one player left): swap with the trash when legal, else just pass.
    const card = state.hands[actorId];
    if (card && card.kind !== 'bomb') {
      applySwap(state, actorId, { kind: 'trash' }, { auto: true, now });
    }
  }
  advanceAfterSwap(state, now);
  return true;
}

// ---------------------------------------------------------------------------
// Peeking
// ---------------------------------------------------------------------------

function actPeek(state, actor, action, now) {
  if (state.step !== 'swap') return fail('You can only peek while the swap passes are running.');
  const where = typeof action.where === 'string' ? action.where.toLowerCase() : '';
  let index = 0;
  let card = null;
  if (where === 'slot') {
    const raw = action.index == null ? 0 : action.index;
    index = toInteger(raw);
    if (index == null || index < 0 || index >= BUYER_SLOT_COUNT) {
      return fail('Choose buyer slot 1, 2 or 3.');
    }
    card = state.buyersSlot[index] || null;
  } else if (where === 'trash') {
    const raw = action.index == null ? 0 : action.index;
    index = toInteger(raw);
    if (index == null || index !== 0) return fail('Choose the trash to peek at.');
    card = state.trash || null;
  } else {
    return fail('Choose a buyer slot or the trash to peek at.');
  }
  if (!card) return fail('There is no hidden card there right now.');

  const cost = state.options.peekCost;
  const ledger = ensureLedger(state, state.round, actor.id);
  ledger.peekCost += cost;

  if (!state.peeks[state.round]) state.peeks[state.round] = {};
  if (!state.peeks[state.round][actor.id]) state.peeks[state.round][actor.id] = [];
  const entry = { where, index, card: { ...card }, round: state.round };
  state.peeks[state.round][actor.id].push(entry);
  addNotice(
    state,
    actor.id,
    {
      type: 'peek_result',
      round: state.round,
      where,
      index,
      card: { ...card },
    },
    now,
  );
  emit(
    state,
    {
      type: 'peeked',
      playerId: actor.id,
      playerName: actor.name,
      round: state.round,
      cost,
    },
    now,
  );
  return ok();
}

// ---------------------------------------------------------------------------
// Round reveal, next leader & game end
// ---------------------------------------------------------------------------

function computeRoundReveal(state, now) {
  const round = state.round;
  state.step = 'reveal';
  state.pass = null;
  state.turnIndex = null;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;

  const slotTypeCounts = new Map();
  for (const c of state.buyersSlot) {
    if (c && c.kind === 'gem') slotTypeCounts.set(c.type, (slotTypeCounts.get(c.type) || 0) + 1);
  }

  state.roundScores[round] = state.roundScores[round] || {};
  const hands = [];
  const scores = [];
  for (const id of state.order) {
    const p = state.players[id];
    if (!p) continue;
    const card = state.hands[id] || null;
    const ledger = state.ledgers[round]?.[id] || { bidCost: 0, bombBonus: 0, peekCost: 0 };
    const bombBonus = ledger.bombBonus || 0;
    const peekCost = ledger.peekCost || 0;
    const bidCost = ledger.bidCost || 0;

    let matchedType = null;
    let matchedCount = 0;
    let gemPoints = 0;
    let bombPoints = 0;
    let diamondBonus = 0;
    if (card && card.kind === 'gem') {
      matchedType = card.type;
      matchedCount = slotTypeCounts.get(card.type) || 0;
      gemPoints = matchedCount > 0 ? card.value * matchedCount : 0;
      diamondBonus = matchedCount > 0 && card.type === 'diamond' ? 1 : 0;
    } else if (card && card.kind === 'bomb') {
      bombPoints = card.value; // −6 or −4
    }
    const roundScore = gemPoints + bombPoints + bombBonus + diamondBonus - peekCost - bidCost;
    let prior = 0;
    for (let r = 1; r < round; r++) prior += state.roundScores[r]?.[id]?.roundScore || 0;
    const ownTotal = prior + roundScore;

    const row = {
      playerId: id,
      name: p.name,
      card: cardCopy(card),
      matchedType,
      matchedCount,
      gemPoints,
      bombPoints,
      bombBonus,
      diamondBonus,
      peekCost,
      bidCost,
      roundScore,
      ownTotal,
    };
    state.roundScores[round][id] = { ...row };
    hands.push({ playerId: id, name: p.name, card: cardCopy(card) });
    scores.push(row);
  }

  // Next round's first player: holder of Bomb −6, else holder of Bomb −4,
  // else the previous first player. Bombs in the Buyers' slot / trash don't count.
  let nextFirstPlayerId = null;
  let nextFirstReason = 'previous';
  const holderOf = (value) =>
    state.order.find((id) => {
      const c = state.hands[id];
      return c && c.kind === 'bomb' && c.value === value;
    }) || null;
  const holder6 = holderOf(-6);
  const holder4 = holderOf(-4);
  if (holder6) {
    nextFirstPlayerId = holder6;
    nextFirstReason = 'minus6';
  } else if (holder4) {
    nextFirstPlayerId = holder4;
    nextFirstReason = 'minus4';
  } else {
    nextFirstReason = 'previous';
    nextFirstPlayerId = state.players[state.firstPlayerId] ? state.firstPlayerId : state.order[0] || null;
  }

  const finalRound = round >= state.roundsTotal;
  const nextFirstPlayerName = nextFirstPlayerId ? state.players[nextFirstPlayerId]?.name || null : null;
  const roundReveal = {
    round,
    hands,
    buyersSlot: state.buyersSlot.map((c) => cardCopy(c)),
    trash: cardCopy(state.trash),
    scores,
    nextFirstPlayerId,
    nextFirstPlayerName,
    nextFirstReason,
    finalRound,
  };
  state.roundReveal = roundReveal;
  state.roundReveals.push(roundReveal);
  state.pendingFirstPlayerId = nextFirstPlayerId;
  state.pendingFirstReason = nextFirstReason;

  emit(
    state,
    {
      type: 'round_revealed',
      round,
      nextFirstPlayerId,
      nextFirstPlayerName,
      nextFirstReason,
      finalRound,
    },
    now,
  );

  if (finalRound) {
    endGame(state, now);
    return;
  }
  state.awaitingNextRound = true;
  state.awaitingRound = round + 1;
}

function ownTotalOf(state, id) {
  let total = 0;
  for (let r = 1; r <= state.roundsTotal; r++) total += state.roundScores[r]?.[id]?.roundScore || 0;
  return total;
}

/**
 * Build the final result from the current state (pure): every player's final
 * score is own total × their manitto's own total; ranked by total desc, own
 * total desc, lower draw; payouts 1st +4, 2nd +2, 3rd +1, second-last −1,
 * last −2, everyone else 0. Exposes the manitto map and all round reveals.
 */
export function computeResult(state) {
  const ids = (state.order || []).filter((id) => state.players?.[id]);
  const n = ids.length;
  const totalRounds = state.roundsTotal || state.round || 0;
  const manittoMap = state.manitto || {};
  const partnerOf = (id) => {
    const to = manittoMap[id];
    return to && ids.includes(to) ? to : id;
  };

  const ownTotals = {};
  for (const id of ids) ownTotals[id] = ownTotalOf(state, id);

  const rows = ids.map((id) => {
    const p = state.players[id];
    const partnerId = partnerOf(id);
    const partner = state.players[partnerId];
    const ownScore = ownTotals[id];
    const partnerScore = ownTotals[partnerId] ?? 0;
    const roundScores = [];
    for (let r = 1; r <= totalRounds; r++) {
      const row = state.roundScores?.[r]?.[id];
      if (row) roundScores.push({ round: r, score: row.roundScore });
    }
    return {
      id,
      name: p.name,
      draw: p.draw,
      ownScore,
      partnerId,
      partnerName: partner?.name || '',
      partnerScore,
      total: ownScore * partnerScore || 0, // normalize -0 / NaN
      roundScores,
    };
  });
  rows.sort((a, b) => b.total - a.total || b.ownScore - a.ownScore || a.draw - b.draw);

  const points = {};
  const players = rows.map((row, i) => {
    const rank = i + 1;
    const delta = payoutFor(rank, n);
    points[row.id] = delta;
    const breakdown = row.roundScores
      .map((rs) => `${rs.score >= 0 ? '+' : ''}${rs.score}`)
      .join(' ');
    return {
      id: row.id,
      name: row.name,
      rank,
      draw: row.draw,
      ownScore: row.ownScore,
      partnerId: row.partnerId,
      partnerName: row.partnerName,
      partnerScore: row.partnerScore,
      total: row.total,
      points: delta,
      roundScores: row.roundScores,
      team: rank === 1 ? 'champion' : null,
      detail: `Own ${row.ownScore} × ${row.partnerName}'s ${row.partnerScore} = ${row.total}${breakdown ? ` · rounds ${breakdown}` : ''}`,
    };
  });

  const manitto = ids.map((id) => {
    const toId = partnerOf(id);
    return {
      fromId: id,
      fromName: state.players[id]?.name || '',
      toId,
      toName: state.players[toId]?.name || '',
    };
  });

  const top = players[0] || null;
  const winnerName = top?.name || '';
  return {
    winner: 'champion',
    winnerId: top?.id ?? null,
    winnerName,
    winnerLabel: top ? `${winnerName} wins Gem Black Market` : 'Gem Black Market complete',
    headline: top ? `${winnerName.toUpperCase()} WINS GEM BLACK MARKET` : 'GEM BLACK MARKET COMPLETE',
    subline: top ? `${winnerName}: ${top.ownScore} × ${top.partnerName}'s ${top.partnerScore} = ${top.total}` : 'No players remained.',
    reason: 'completed',
    round: totalRounds,
    roundsTotal: totalRounds,
    manitto,
    points,
    players,
    roundReveals: state.roundReveals || [],
  };
}

function endGame(state, now = Date.now()) {
  if (state.ended) return;
  state.ended = true;
  state.endedAt = now;
  state.step = 'ended';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.pendingFirstPlayerId = null;
  state.pendingFirstReason = null;
  state.pass = null;
  state.turnIndex = null;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;
  state.result = computeResult(state);
  emit(
    state,
    {
      type: 'game_over',
      round: state.round,
      winnerId: state.result.winnerId,
      winnerName: state.result.winnerName,
      headline: state.result.headline,
      reason: state.result.reason,
    },
    now,
  );
}

function startNextRound(state, now) {
  const nextRound = state.awaitingRound ?? state.round + 1;
  const firstId = state.pendingFirstPlayerId;
  const reason = state.pendingFirstReason || state.roundReveal?.nextFirstReason || 'previous';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.roundReveal = null;
  state.pendingFirstPlayerId = null;
  state.pendingFirstReason = null;
  startRoundDeal(state, nextRound, firstId, reason, now);
}

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------

export function handleAction(state, playerId, action, now = Date.now()) {
  if (!action || typeof action !== 'object') return fail('Invalid action.');
  if (state.ended) return fail('The game has ended.');
  if (state.step === 'idle') return fail('The game has not started yet.');
  const actor = state.players[playerId];
  if (!actor || !state.order.includes(playerId)) return fail('Unknown player.');
  const type = action.type;

  if (type === 'bid_order') return actBid(state, actor, action, now);
  if (type === 'swap') return actSwap(state, actor, action, now);
  if (type === 'peek') return actPeek(state, actor, action, now);
  return fail('Unknown action.');
}

// ---------------------------------------------------------------------------
// Timer & host actions
// ---------------------------------------------------------------------------

export function onTimer(state, now = Date.now()) {
  if (state.ended) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;
  if (state.step === 'bid') resolveBids(state, now);
  else if (state.step === 'swap') autoSwapCurrent(state, now);
}

export function handleHostAction(state, action, now = Date.now()) {
  const type = action?.type;
  if (type === 'startRound') {
    if (state.ended) return fail('The game has ended.');
    if (state.step !== 'reveal' || !state.awaitingNextRound || state.round >= state.roundsTotal) {
      return fail('There is no round waiting to start.');
    }
    startNextRound(state, now);
    return ok();
  }
  if (type === 'pause' || type === 'resume') {
    if (state.ended) return fail('The game has ended.');
    if (state.step === 'idle') return fail('The game has not started yet.');
    if (state.step !== 'bid' && state.step !== 'swap') {
      return fail(state.awaitingNextRound ? 'Waiting for the host to start the next round.' : 'There is no running clock.');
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
    if (state.ended) return fail('The game has ended.');
    if (state.step === 'idle') return fail('The game has not started yet.');
    if (state.step === 'bid') {
      resolveBids(state, now);
      return ok();
    }
    if (state.step === 'swap') {
      autoSwapCurrent(state, now);
      return ok();
    }
    if (state.step === 'reveal') {
      if (!state.awaitingNextRound || state.round >= state.roundsTotal) return fail('There is no round waiting to start.');
      startNextRound(state, now);
      return ok();
    }
    return fail('There is nothing to resolve right now.');
  }
  return fail('Unknown host action.');
}

// ---------------------------------------------------------------------------
// Mid-game exclusion (host)
// ---------------------------------------------------------------------------

function removeFromManitto(state, id) {
  const m = state.manitto || {};
  if (!(id in m)) return;
  const remaining = state.order.filter((x) => x !== id);
  if (remaining.length <= 1) {
    for (const x of remaining) m[x] = x;
    delete m[id];
    return;
  }
  const successor = m[id];
  let pred = null;
  for (const x of remaining) {
    if (m[x] === id) {
      pred = x;
      break;
    }
  }
  if (pred && pred !== successor) m[pred] = successor;
  else if (pred) delete m[pred];
  delete m[id];
}

function recomputeNextFirstFromReveal(state, reveal) {
  let nextFirstPlayerId = null;
  let reason = 'previous';
  const held = (value) =>
    reveal.hands.find((h) => h.card && h.card.kind === 'bomb' && h.card.value === value) || null;
  const holder6 = held(-6);
  const holder4 = held(-4);
  if (holder6) {
    nextFirstPlayerId = holder6.playerId;
    reason = 'minus6';
  } else if (holder4) {
    nextFirstPlayerId = holder4.playerId;
    reason = 'minus4';
  } else {
    reason = 'previous';
    nextFirstPlayerId = state.players[state.firstPlayerId] ? state.firstPlayerId : state.order[0] || null;
  }
  reveal.nextFirstPlayerId = nextFirstPlayerId;
  reveal.nextFirstPlayerName = nextFirstPlayerId ? state.players[nextFirstPlayerId]?.name || null : null;
  reveal.nextFirstReason = reason;
  state.pendingFirstPlayerId = nextFirstPlayerId;
  state.pendingFirstReason = reason;
}

function cleanRevealAfterExclusion(state, playerId) {
  const rr = state.roundReveal;
  if (!rr) return;
  rr.hands = rr.hands.filter((h) => h.playerId !== playerId);
  rr.scores = rr.scores.filter((s) => s.playerId !== playerId);
  if (state.roundScores[rr.round]) delete state.roundScores[rr.round][playerId];
  if (rr.nextFirstPlayerId === playerId || !state.players[rr.nextFirstPlayerId]) {
    recomputeNextFirstFromReveal(state, rr);
  }
  // Keep the archived reveal in sync (it may be a separate copy after a JSON round-trip).
  const idx = state.roundReveals.findIndex((x) => x.round === rr.round);
  if (idx >= 0) state.roundReveals[idx] = rr;
}

/**
 * Host action: remove a player mid-game. Cleans their cards/bids/peeks and
 * reconnects the manitto cycle. During the opening bid, resolves if everyone
 * remaining has submitted; during a swap, the turn passes on if they were the
 * current actor; during a reveal, their row (and next-first pick if needed)
 * is dropped. Ends gracefully if nobody is left.
 */
export function excludePlayer(state, playerId, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  if (!state.players?.[playerId] || !state.order?.includes(playerId)) return ok();

  const step = state.step;
  const oldPassOrder = step === 'swap' ? passOrder(state) : [];
  const oldActorId = step === 'swap' ? oldPassOrder[state.turnIndex] ?? null : null;
  const oldIndex = state.turnIndex;

  state.excluded = state.excluded || {};
  state.excluded[playerId] = { round: state.round, ts: now };
  removeFromManitto(state, playerId);

  state.order = state.order.filter((id) => id !== playerId);
  state.turnOrder = state.turnOrder.filter((id) => id !== playerId);
  delete state.bids[playerId];
  delete state.hands[playerId];
  delete state.players[playerId];
  if (state.peeks?.[state.round]) delete state.peeks[state.round][playerId];
  state.notices = (state.notices || []).filter((n) => n.to !== playerId);
  if (state.firstPlayerId === playerId) {
    state.firstPlayerId = state.turnOrder[0] && state.players[state.turnOrder[0]]
      ? state.turnOrder[0]
      : state.order[0] ?? null;
  }

  if (!state.order.length) {
    endGame(state, now);
    return ok();
  }
  if (step === 'idle') return ok();

  if (step === 'bid') {
    if (state.order.every((id) => state.bids[id] != null)) resolveBids(state, now);
    return ok();
  }

  if (step === 'swap') {
    if (!state.turnOrder.length) {
      computeRoundReveal(state, now);
      return ok();
    }
    if (oldActorId !== playerId) {
      // The current actor is still here; keep them current even if their index shifted.
      const newPassOrder = passOrder(state);
      if (oldActorId && newPassOrder.includes(oldActorId)) {
        state.turnIndex = newPassOrder.indexOf(oldActorId);
      } else {
        state.turnIndex = Math.min(oldIndex ?? 0, newPassOrder.length - 1);
      }
      return ok();
    }
    // The current actor was removed: pass the turn on. Whoever now sits at the
    // same index in the pass order was next after them; past the end = pass over.
    const newPassOrder = passOrder(state);
    if (oldIndex < newPassOrder.length) {
      state.turnIndex = oldIndex;
      startSwapTurn(state, now);
      return ok();
    }
    if (state.pass === 'cw') {
      state.pass = 'ccw';
      state.turnIndex = 0;
      emit(state, { type: 'pass_changed', round: state.round, pass: 'ccw' }, now);
      startSwapTurn(state, now);
      return ok();
    }
    computeRoundReveal(state, now);
    return ok();
  }

  if (step === 'reveal') {
    cleanRevealAfterExclusion(state, playerId);
    return ok();
  }
  return ok();
}

// ---------------------------------------------------------------------------
// Action descriptions (privileged action log)
// ---------------------------------------------------------------------------

export function describePlayerAction(state, playerId, action, result = null) {
  const actor = state?.players?.[playerId];
  if (!actor || !action) return null;
  switch (action.type) {
    case 'bid_order': {
      const amount = toInteger(action.amount);
      return { kind: 'bid', text: `bid ${amount == null ? '?' : amount} points to lead first` };
    }
    case 'swap': {
      const target = parseSwapTarget(action);
      if (target.kind === 'player') {
        const name = state.players?.[target.playerId]?.name || 'another player';
        return { kind: 'swap', text: `swapped with ${name}` };
      }
      if (target.kind === 'slot') {
        const idx = toInteger(target.rawSlot);
        return { kind: 'swap', text: `swapped with buyer slot ${idx == null ? '?' : idx + 1}` };
      }
      if (target.kind === 'trash') return { kind: 'swap', text: 'swapped with the trash' };
      return { kind: 'swap', text: 'swapped with another player' };
    }
    case 'peek': {
      const where = typeof action.where === 'string' ? action.where.toLowerCase() : '';
      if (where === 'slot') return { kind: 'peek', text: 'peeked at a buyer slot' };
      if (where === 'trash') return { kind: 'peek', text: 'peeked at the trash' };
      return { kind: 'peek', text: 'peeked at a hidden card' };
    }
    default:
      return { kind: 'action', text: String(action.type || 'action') };
  }
}

// ---------------------------------------------------------------------------
// Views (redacted, per audience)
// ---------------------------------------------------------------------------

function dealingPublicView(state, ctx) {
  return {
    phase: 'dealing',
    totalPlayers: ctx.totalPlayers ?? state.order.length,
    drawnCount: ctx.drawnCount ?? 0,
    roundMs: 0,
    timer: state.timer,
    host: {
      hint: 'Everyone taps the card on their phone to draw a secret number — it sets the swap order and breaks ties. Once every phone has drawn, begin Round 1 to open the opening bid.',
    },
  };
}

function dealingPlayerView(state, actor, ctx) {
  const view = {
    phase: 'dealing',
    gameId: 'gem-black-market',
    totalPlayers: ctx.totalPlayers ?? state.order.length,
    drawnCount: ctx.drawnCount ?? 0,
    roundMs: 0,
    timer: state.timer,
    drawn: !!ctx.drawn,
    you: null,
    players: state.order.map((id) => {
      const p = state.players[id];
      return { id, name: p.name, isYou: id === actor.id };
    }),
  };
  if (ctx.drawn) {
    view.you = { id: actor.id, name: actor.name, draw: actor.draw, racerNumber: actor.draw };
  }
  return view;
}

function buildPlayingView(state) {
  const ended = !!state.ended;
  const step = state.step;
  const n = state.order.length;
  const revealVisible = step === 'reveal' || ended;
  const currentId = currentActorId(state);
  const cur = currentId ? state.players[currentId] : null;
  const first = state.firstPlayerId ? state.players[state.firstPlayerId] : null;

  let submitted = 0;
  for (const id of state.order) if (state.bids[id] != null) submitted += 1;
  const bidWinner = state.bidResult || null;
  const bidResolved = !!bidWinner;
  const bid = {
    submittedCount: bidResolved ? n : submitted,
    totalPlayers: n,
    resolved: bidResolved,
    ...(bidWinner
      ? { winnerId: bidWinner.winnerId, winnerName: bidWinner.winnerName, amount: bidWinner.amount }
      : {}),
  };

  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    gameId: 'gem-black-market',
    round: state.round,
    roundsTotal: state.roundsTotal,
    nextRound: state.awaitingRound ?? state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    awaitingRound: state.awaitingRound ?? null,
    step,
    pass: state.pass,
    turnIndex: state.turnIndex,
    turnTotal: n,
    currentPlayerId: currentId,
    currentPlayerName: cur ? cur.name : null,
    firstPlayerId: state.firstPlayerId,
    firstPlayerName: first ? first.name : null,
    firstPlayerReason: state.firstPlayerReason,
    turnOrder: state.turnOrder
      .map((id) => state.players[id])
      .filter(Boolean)
      .map((p) => ({ id: p.id, name: p.name, draw: p.draw })),
    players: state.order.map((id) => {
      const p = state.players[id];
      return {
        id,
        name: p.name,
        draw: p.draw,
        bidSubmitted: state.bids[id] != null,
        isCurrent: currentId === id,
        cardHidden: step !== 'reveal' && !ended,
      };
    }),
    bid,
    buyersSlot: revealVisible
      ? state.buyersSlot.map((c) => cardCopy(c))
      : [{ hidden: true }, { hidden: true }, { hidden: true }],
    trash: revealVisible ? cardCopy(state.trash) : { hidden: true },
    peekCost: state.options.peekCost,
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    roundReveal: revealVisible ? state.roundReveal : null,
    events: state.events,
    host: hostSummary(state),
    result: ended ? state.result : null,
  };
}

/** Public view — safe for the TV and every client. Contains no secrets. */
export function publicView(state, ctx = {}) {
  if (!state.ended && (ctx.phase === 'dealing' || state.round < 1 || state.step === 'idle')) {
    return dealingPublicView(state, ctx);
  }
  return buildPlayingView(state);
}

/**
 * Private view for one player: same public fields plus their own card, bid,
 * peeks, ledger and running totals. Never contains other hands/peeks/bids or
 * the manitto map before the game ends.
 */
export function playerView(state, playerId, ctx = {}) {
  const actor = state.players[playerId];
  if (!actor) return null;

  if (!state.ended && (ctx.phase === 'dealing' || state.round < 1 || state.step === 'idle')) {
    return dealingPlayerView(state, actor, ctx);
  }

  const base = buildPlayingView(state);
  const ledger = state.ledgers[state.round]?.[playerId] || { bidCost: 0, bombBonus: 0, peekCost: 0 };
  const roundScores = [];
  for (let r = 1; r <= state.roundsTotal; r++) {
    const row = state.roundScores[r]?.[playerId];
    if (row) roundScores.push({ round: r, score: row.roundScore });
  }
  const peeks = (state.peeks[state.round]?.[playerId] || []).map((p) => ({
    ...p,
    card: cardCopy(p.card),
  }));
  const isCurrent = base.step === 'swap' && base.currentPlayerId === playerId;
  const ownTotal = ownTotalOf(state, playerId);

  const you = {
    id: actor.id,
    name: actor.name,
    draw: actor.draw,
    card: cardCopy(state.hands[playerId]),
    bid: state.bids[playerId] ?? null,
    canBid: base.step === 'bid' && state.bids[playerId] == null && !base.ended,
    canSwap: isCurrent && !base.ended,
    canPeek: base.step === 'swap' && !base.ended,
    peekCost: state.options.peekCost,
    maxBid: MAX_BID,
    peeks,
    ledger: {
      bidCost: ledger.bidCost || 0,
      bombBonus: ledger.bombBonus || 0,
      peekCost: ledger.peekCost || 0,
    },
    ownTotal,
    roundScores,
    isCurrent,
    isYourTurn: isCurrent && !base.ended,
  };

  return {
    ...base,
    players: base.players.map((p) => ({ ...p, isYou: p.id === playerId })),
    notices: state.notices.filter((n) => n.to === playerId).map(({ to, ...rest }) => rest),
    you,
  };
}

// ---------------------------------------------------------------------------
// Host summary (generic host panel block — public-safe)
// ---------------------------------------------------------------------------

function hostFeed(state) {
  const lines = [];
  const events = state.events || [];
  for (let i = events.length - 1; i >= 0 && lines.length < 14; i--) {
    const ev = events[i];
    if (ev.type === 'bid_started') {
      lines.push({
        tone: 'round',
        text: `Opening bid open — everyone secretly bids 0–${MAX_BID} points to lead first (${ev.seconds}s)`,
      });
    } else if (ev.type === 'bid_submitted') {
      lines.push({
        tone: 'bid',
        text: `${ev.playerName} locked in a bid (${ev.submittedCount}/${ev.totalPlayers})`,
      });
    } else if (ev.type === 'bid_resolved') {
      lines.push({
        tone: 'gold',
        text: `${ev.winnerName} wins the opening bid with ${ev.amount} point${ev.amount === 1 ? '' : 's'} and leads first`,
      });
    } else if (ev.type === 'round_started') {
      const why =
        ev.firstPlayerReason === 'bid'
          ? 'won the opening bid'
          : ev.firstPlayerReason === 'minus6'
            ? 'holds Bomb −6'
            : ev.firstPlayerReason === 'minus4'
              ? 'holds Bomb −4'
              : 'led last round';
      lines.push({
        tone: 'round',
        text: `Round ${ev.round} dealt — ${ev.firstPlayerName} leads first (${why})`,
      });
    } else if (ev.type === 'swap_made') {
      let target = 'another player';
      if (ev.targetKind === 'player') target = ev.targetPlayerName || 'another player';
      else if (ev.targetKind === 'slot') target = `buyer slot ${Number(ev.slotIndex) + 1}`;
      else if (ev.targetKind === 'trash') target = 'the trash';
      lines.push({
        tone: 'swap',
        text: `${ev.playerName} swapped with ${target}${ev.auto ? ' (auto)' : ''}`,
      });
    } else if (ev.type === 'bomb_bonus') {
      lines.push({
        tone: 'flame',
        text: `${ev.playerName} got rid of a bomb — +${ev.amount} points`,
      });
    } else if (ev.type === 'pass_changed') {
      lines.push({
        tone: 'round',
        text: 'Reverse pass — the order flips and the last player leads off',
      });
    } else if (ev.type === 'peeked') {
      lines.push({
        tone: 'peek',
        text: `${ev.playerName} peeked (${ev.cost} point${ev.cost === 1 ? '' : 's'})`,
      });
    } else if (ev.type === 'round_revealed') {
      const rr = (state.roundReveals || []).find((x) => x.round === ev.round);
      const whyNext =
        ev.nextFirstReason === 'minus6'
          ? 'holds Bomb −6'
          : ev.nextFirstReason === 'minus4'
            ? 'holds Bomb −4'
            : 'led last round';
      let text = `Round ${ev.round} revealed`;
      if (rr) text += ` — buyers: ${rr.buyersSlot.map((c) => (c ? c.label : '—')).join(' · ')}`;
      text += ev.finalRound ? ' · final round!' : ` — ${ev.nextFirstPlayerName} leads next (${whyNext})`;
      lines.push({ tone: 'gold', text });
    } else if (ev.type === 'game_over') {
      lines.push({
        tone: 'finish',
        text: ev.winnerName ? `Game over — ${ev.headline || `${ev.winnerName} wins`}` : 'Game over',
      });
    }
  }
  if (!lines.length) {
    lines.push({
      tone: 'round',
      text: state.round < 1 ? 'Waiting for the host to begin Round 1.' : 'No announcements yet.',
    });
  }
  return lines;
}

function hostSummary(state) {
  const n = state.order.length;
  const step = state.step;
  const ended = !!state.ended;
  const revealVisible = step === 'reveal' || ended;
  const curId = currentActorId(state);
  const cur = curId ? state.players[curId] : null;
  const submitted = state.order.filter((id) => state.bids[id] != null).length;
  const turnOrderLen = state.turnOrder.length;
  const turnNo = state.turnIndex != null ? state.turnIndex + 1 : 0;

  let stepLabel;
  let hint;
  if (ended) {
    stepLabel = 'GAME OVER';
    hint = 'Final totals are in — each player’s own total was multiplied by their secret manitto’s own total.';
  } else if (step === 'idle') {
    stepLabel = 'GET READY';
    hint = 'Waiting for the host to begin Round 1.';
  } else if (step === 'bid') {
    stepLabel = `OPENING BID · ${submitted}/${n}`;
    hint = `Every player secretly bids 0–${MAX_BID} points to lead first. Highest bid wins (ties: lower draw) and pays their bid in Round 1; losing bids cost nothing. Missing bids count as 0 when the timer ends or you force the step.`;
  } else if (step === 'swap') {
    const passText = state.pass === 'cw' ? 'CLOCKWISE' : 'REVERSE PASS';
    stepLabel = `SWAP · ${passText} · ${turnNo}/${turnOrderLen} · ${cur ? cur.name : ''}`;
    hint =
      state.pass === 'cw'
        ? `Pass 1 of 2 (clockwise): ${cur ? cur.name : 'the current player'} must swap once. Bombs can only go to another player — whoever gives one away gains +3. Timer expiry or Force auto-swaps with the next player in order.`
        : `Pass 2 of 2 (reverse order — the first player goes last): ${cur ? cur.name : 'the current player'} must swap once. Bombs can only go to another player. Timer expiry or Force auto-swaps with the next player in the pass order.`;
  } else if (step === 'reveal') {
    stepLabel = `ROUND ${state.round} REVEAL`;
    hint = `Round ${state.round} is revealed. ${state.roundReveal?.nextFirstPlayerName || 'The next leader'} leads Round ${state.awaitingRound ?? state.round + 1}. Start the next round when everyone is ready.`;
  } else {
    stepLabel = 'GET READY';
    hint = '';
  }

  const stats = [{ label: 'Round', value: `${state.round} / ${state.roundsTotal}` }];
  if (step === 'swap') stats.push({ label: 'Turn', value: `${turnNo} / ${turnOrderLen}` });
  else if (step === 'bid') stats.push({ label: 'Bids in', value: `${submitted} / ${n}` });
  else stats.push({ label: 'Step', value: ended ? 'Game over' : step === 'reveal' ? 'Reveal' : 'Waiting' });
  stats.push({ label: 'Buyers', value: revealVisible ? '3 revealed' : '3 hidden' });
  stats.push({ label: 'Trash', value: revealVisible ? state.trash?.label || '—' : 'Hidden' });
  stats.push({
    label: 'Peek',
    value: `${state.options.peekCost} pt${state.options.peekCost === 1 ? '' : 's'}`,
  });

  let roster;
  if (revealVisible && state.roundReveal) {
    const rows = [...state.roundReveal.scores].sort(
      (a, b) => b.ownTotal - a.ownTotal || b.roundScore - a.roundScore,
    );
    roster = rows.map((row, i) => {
      const p = state.players[row.playerId];
      const how =
        row.bombPoints < 0
          ? 'bomb'
          : row.matchedCount > 0
            ? `${row.matchedType} ×${row.matchedCount}`
            : 'no match';
      return {
        rank: i + 1,
        name: row.name,
        right: `${row.roundScore > 0 ? '+' : ''}${row.roundScore}`,
        sub: `Own total ${row.ownTotal} · Draw ${p ? p.draw : '—'} · ${how}`,
      };
    });
  } else {
    const ordered = state.order
      .map((id) => state.players[id])
      .filter(Boolean)
      .sort((a, b) => a.draw - b.draw);
    roster = ordered.map((p, i) => {
      const isCur = curId === p.id;
      let right;
      let sub;
      if (step === 'bid') {
        const inBid = state.bids[p.id] != null;
        right = inBid ? 'BID IN' : 'WAITING';
        sub = `Draw ${p.draw} · ${inBid ? 'bid submitted' : 'bid pending'}`;
      } else if (step === 'swap') {
        right = isCur ? 'SWAPPING' : `DRAW ${p.draw}`;
        sub = `Draw ${p.draw}${isCur ? ' · on the clock' : ''}`;
      } else {
        right = `DRAW ${p.draw}`;
        sub = `Draw ${p.draw}`;
      }
      return { rank: i + 1, name: p.name, right, sub };
    });
  }

  return {
    stepLabel,
    hint,
    stats,
    feed: hostFeed(state),
    roster,
  };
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
