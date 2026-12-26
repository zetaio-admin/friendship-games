// Gem Black Market engine tests: setup, scaled deck, secret manitto cycle,
// opening bid, fresh round deals, cw/ccw swap passes, bomb +3 rules, auto-swaps,
// peeking, round-reveal scoring, next-leader rules, exclusion, host controls,
// redaction, final manitto multiplication / payout and the bot brain.
import test from 'node:test';
import assert from 'node:assert/strict';
import bot from '../public/games/gem-black-market/bot.js';
import engine, {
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
  buildDeck,
  buildManitto,
  computeResult,
  payoutFor,
  MAX_BID,
  MIN_PLAYERS,
  MAX_PLAYERS,
  POINTS_PAYOUT,
  BOMB_BONUS,
  BOMB_VALUES,
  ROUND_CHOICES,
  SWAP_SECOND_CHOICES,
  BID_SECOND_CHOICES,
  PEEK_COST_CHOICES,
} from '../public/games/gem-black-market/engine.js';

const T = 1_000_000;

// Deterministic RNG (mulberry32) so draws/shuffles are reproducible.
function rngFrom(seed = 1) {
  let a = seed >>> 0;
  return () => {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePlayers(n = 8) {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` }));
}

function newGame({ n = 8, options = {}, now = T, seed = 7, start = true } = {}) {
  const players = makePlayers(n);
  const state = createGame({ players, options, now, rng: rngFrom(seed) });
  if (start) beginRound1(state, now);
  return { state, players, ids: players.map((p) => p.id) };
}

/** Submit bids for every active player (default 0) — resolves and deals when the last lands. */
function bidsTo(state, bids = {}, now = T + 10) {
  for (const id of [...state.order]) {
    const res = handleAction(state, id, { type: 'bid_order', amount: bids[id] ?? 0 }, now);
    assert.equal(res.ok, true, `bid ${id}: ${res.error}`);
  }
}

/** Game sitting at round 1's first swap turn. */
function newSwapGame({ n = 8, options = {}, now = T, seed = 7, bids = {} } = {}) {
  const g = newGame({ n, options, now, seed });
  bidsTo(g.state, bids, now + 10);
  assert.equal(g.state.step, 'swap');
  assert.equal(g.state.round, 1);
  return g;
}

function hostForce(state, now = T) {
  const res = handleHostAction(state, { type: 'endRound' }, now);
  assert.equal(res.ok, true, res.error);
  return res;
}

/** Host-force auto-swaps until the round reveal (or ended). */
function forceSwapToReveal(state, now = T) {
  let guard = 0;
  while (state.step === 'swap') {
    guard += 1;
    assert.ok(guard <= 2 * state.order.length + 4, 'swap force loop guard');
    hostForce(state, now);
  }
  return state;
}

function cardOf(n, id) {
  const card = buildDeck(n).find((c) => c.id === id);
  assert.ok(card, `unknown card ${id}`);
  return { ...card };
}

function setHand(state, id, card) {
  state.hands[id] = card;
  state.players[id].hand = card;
}

/**
 * Drive a round to its reveal with an exact final board. `spec` must allocate
 * the whole deck exactly once: { hands: { p1: cardId, ... }, buyers: [id,id,id], trash: id }.
 * The final turn of the reverse pass (the first player) makes one swap that
 * restores the desired hands/buyers/trash without triggering any bomb bonus.
 */
function forceFinalDeal(state, spec, now = T) {
  const n = state.order.length;
  assert.equal(state.step, 'swap');
  const deck = buildDeck(n);
  const byId = Object.fromEntries(deck.map((c) => [c.id, c]));
  const ids = state.order;
  const D = {};
  for (const id of ids) {
    const c = byId[spec.hands[id]];
    assert.ok(c, `hands spec missing/unknown card for ${id}: ${spec.hands[id]}`);
    D[id] = c;
  }
  const B = spec.buyers.map((cid) => {
    const c = byId[cid];
    assert.ok(c, `unknown buyer card ${cid}`);
    return c;
  });
  const Tr = byId[spec.trash];
  assert.ok(Tr, `unknown trash card ${spec.trash}`);
  const used = [...Object.values(D), ...B, Tr].map((c) => c.id);
  assert.equal(new Set(used).size, used.length, 'forceFinalDeal spec must not reuse a card');
  assert.equal(used.length, deck.length, 'forceFinalDeal spec must use the whole deck');
  assert.equal(state.turnOrder.length, n);

  const L = state.turnOrder[0];
  state.buyersSlot = B.map((c) => c);
  state.trash = Tr;
  state.hands = { ...D };
  for (const id of ids) state.players[id].hand = D[id];
  state.pass = 'ccw';
  state.turnIndex = n - 1; // reverse pass: the last index is turnOrder[0] = the first player
  state.step = 'swap';
  state.roundMs = state.durations.swap;
  state.timer = { endsAt: now + state.durations.swap, remainingMs: null, paused: false };

  let action;
  if (D[L].kind === 'bomb') {
    // L's final card is a bomb: pre-swap L holds a buyer-slot gem and that slot holds the bomb.
    const s = B.findIndex((c) => c.kind === 'gem');
    assert.ok(s >= 0, 'bomb ending needs a gem in a buyer slot');
    state.hands[L] = B[s];
    state.players[L].hand = B[s];
    state.buyersSlot[s] = D[L];
    action = { type: 'swap', targetKind: 'slot', slotIndex: s };
  } else {
    // L's final card is a gem: pre-swap L and another gem holder have swapped cards.
    const M = ids.find((id) => id !== L && D[id].kind === 'gem');
    assert.ok(M, 'gem ending needs another gem holder');
    state.hands[L] = D[M];
    state.hands[M] = D[L];
    state.players[L].hand = D[M];
    state.players[M].hand = D[L];
    action = { type: 'swap', targetKind: 'player', targetPlayerId: M };
  }
  const res = handleAction(state, L, action, now);
  assert.equal(res.ok, true, `final setup swap failed: ${res.error}`);
  assert.ok(state.step === 'reveal' || state.step === 'ended', `round settled to ${state.step}`);
  for (const id of ids) assert.equal(state.hands[id].id, D[id].id, `hand restored for ${id}`);
  assert.deepEqual(state.buyersSlot.map((c) => c.id), B.map((c) => c.id));
  assert.equal(state.trash.id, Tr.id);
  return state.roundReveal;
}

function liveJsonHasSecret(view, forbidden = ['manitto', 'partnerId', 'partnerName', 'partnerScore']) {
  const json = JSON.stringify(view);
  return forbidden.some((word) => json.includes(word));
}

// ---------------------------------------------------------------------------
// Meta, options & setup
// ---------------------------------------------------------------------------

test('meta & option definitions match the contract', () => {
  assert.equal(meta.id, 'gem-black-market');
  assert.equal(meta.title, 'Gem Black Market');
  assert.equal(meta.tagline, 'Pass the gems. Dump the bombs. Trust no one.');
  assert.equal(typeof meta.description, 'string');
  assert.ok(meta.description.length > 20);
  assert.equal(meta.minPlayers, MIN_PLAYERS);
  assert.equal(MIN_PLAYERS, 8);
  assert.equal(meta.maxPlayers, null);
  assert.equal(MAX_PLAYERS, Infinity);
  assert.equal(meta.playersLabel, '8+ players');
  assert.equal(meta.durationLabel, '30–45 min');
  assert.equal(meta.accent, '#2dd4bf');
  assert.equal(MAX_BID, 10);

  const byKey = Object.fromEntries(meta.optionDefs.map((d) => [d.key, d]));
  assert.deepEqual(Object.keys(byKey), ['rounds', 'swapSeconds', 'bidSeconds', 'peekCost']);
  for (const def of meta.optionDefs) assert.equal(def.type, 'select');

  assert.equal(byKey.rounds.label, 'Rounds');
  assert.equal(byKey.rounds.default, 3);
  assert.deepEqual(byKey.rounds.choices, [
    { value: 2, label: '2 rounds' },
    { value: 3, label: '3 rounds' },
    { value: 4, label: '4 rounds' },
  ]);
  assert.deepEqual(ROUND_CHOICES, [2, 3, 4]);

  assert.equal(byKey.swapSeconds.label, 'Swap timer (per turn)');
  assert.equal(byKey.swapSeconds.default, 60);
  assert.deepEqual(byKey.swapSeconds.choices, [
    { value: 45, label: '45 seconds' },
    { value: 60, label: '60 seconds' },
    { value: 90, label: '90 seconds' },
    { value: 120, label: '2 minutes' },
  ]);
  assert.deepEqual(SWAP_SECOND_CHOICES, [45, 60, 90, 120]);

  assert.equal(byKey.bidSeconds.label, 'Opening bid timer');
  assert.equal(byKey.bidSeconds.default, 30);
  assert.deepEqual(byKey.bidSeconds.choices, [
    { value: 20, label: '20 seconds' },
    { value: 30, label: '30 seconds' },
    { value: 45, label: '45 seconds' },
    { value: 60, label: '60 seconds' },
  ]);
  assert.deepEqual(BID_SECOND_CHOICES, [20, 30, 45, 60]);

  assert.equal(byKey.peekCost.label, 'Peek cost');
  assert.equal(byKey.peekCost.default, 1);
  assert.deepEqual(byKey.peekCost.choices, [
    { value: 1, label: '1 point' },
    { value: 2, label: '2 points' },
  ]);
  assert.deepEqual(PEEK_COST_CHOICES, [1, 2]);

  // Default export mirrors the platform contract.
  for (const name of [
    'meta',
    'createGame',
    'beginRound1',
    'handleAction',
    'handleHostAction',
    'onTimer',
    'excludePlayer',
    'describePlayerAction',
    'isEnded',
    'publicView',
    'playerView',
  ]) {
    assert.ok(engine[name], `default export has ${name}`);
  }
});

test('createGame validates 8+ players, options/defaults and builds the initial state', () => {
  assert.throws(() => createGame({ players: makePlayers(7), rng: rngFrom(1) }), /at least 8/);
  assert.throws(() => createGame({ players: [], rng: rngFrom(1) }), /at least 8/);
  for (const n of [8, 9, 10, 12, 16]) {
    const s = createGame({ players: makePlayers(n), rng: rngFrom(2) });
    assert.equal(s.order.length, n, `${n} players accepted`);
    assert.equal(s.players[s.order[0]].id, 'p1');
  }

  const { state, ids } = newGame({ start: false, now: 1234 });
  assert.equal(state.step, 'idle');
  assert.equal(state.round, 0);
  assert.equal(state.roundsTotal, 3);
  assert.deepEqual(state.options, { rounds: 3, swapSeconds: 60, bidSeconds: 30, peekCost: 1 });
  assert.deepEqual(state.durations, { bid: 30_000, swap: 60_000 });
  assert.deepEqual(state.order, ids);
  for (const id of ids) {
    assert.equal(state.players[id].hand, null);
    assert.ok(Number.isInteger(state.players[id].draw));
  }
  const draws = ids.map((id) => state.players[id].draw).sort((a, b) => a - b);
  assert.deepEqual(draws, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(state.turnOrder, []);
  assert.deepEqual(state.bids, {});
  assert.equal(state.firstPlayerId, null);
  assert.equal(state.pass, null);
  assert.equal(state.turnIndex, null);
  assert.deepEqual(state.hands, {});
  assert.deepEqual(state.buyersSlot, []);
  assert.equal(state.trash, null);
  assert.equal(state.roundReveal, null);
  assert.deepEqual(state.roundReveals, []);
  assert.deepEqual(state.ledgers, {});
  assert.deepEqual(state.roundScores, {});
  assert.deepEqual(state.peeks, {});
  assert.deepEqual(state.events, []);
  assert.deepEqual(state.notices, []);
  assert.deepEqual(state.timer, { endsAt: null, remainingMs: null, paused: false });
  assert.equal(state.roundMs, 0);
  assert.equal(state.result, null);
  assert.equal(state.ended, false);
  assert.equal(isEnded(state), false);
  assert.equal(state.seq, 0);

  // Valid options.
  const custom = newGame({
    start: false,
    options: { rounds: 2, swapSeconds: 90, bidSeconds: 45, peekCost: 2 },
  }).state;
  assert.equal(custom.roundsTotal, 2);
  assert.deepEqual(custom.options, { rounds: 2, swapSeconds: 90, bidSeconds: 45, peekCost: 2 });
  assert.deepEqual(custom.durations, { bid: 45_000, swap: 90_000 });

  // Invalid options fall back to defaults.
  const fallback = newGame({
    start: false,
    options: { rounds: 9, swapSeconds: 5, bidSeconds: 7, peekCost: 9 },
  }).state;
  assert.deepEqual(fallback.options, { rounds: 3, swapSeconds: 60, bidSeconds: 30, peekCost: 1 });
  assert.deepEqual(fallback.durations, { bid: 30_000, swap: 60_000 });
});

// ---------------------------------------------------------------------------
// Deck
// ---------------------------------------------------------------------------

test('buildDeck: scaled composition for 8, 9, 10 and 12 players with unique ids', () => {
  const gemsOf = (deck) => deck.filter((c) => c.kind === 'gem');
  const bombsOf = (deck) => deck.filter((c) => c.kind === 'bomb');
  const pairs = (deck) =>
    gemsOf(deck)
      .map((c) => `${c.type}:${c.value}`)
      .sort();

  // 9 players — the show's base 11 gems + 2 bombs = 13.
  const d9 = buildDeck(9);
  assert.equal(d9.length, 13);
  assert.equal(gemsOf(d9).length, 11);
  assert.equal(bombsOf(d9).length, 2);
  assert.deepEqual(
    pairs(d9),
    [
      'copper:1',
      'copper:1',
      'copper:2',
      'copper:2',
      'silver:2',
      'silver:3',
      'silver:4',
      'gold:4',
      'gold:5',
      'diamond:5',
      'diamond:6',
    ].sort(),
  );
  assert.deepEqual(
    bombsOf(d9).map((c) => c.value),
    [-6, -4],
  );
  assert.deepEqual(BOMB_VALUES, [-6, -4]);

  // 8 players — drop one Copper 1 → 10 gems + 2 bombs = 12.
  const d8 = buildDeck(8);
  assert.equal(d8.length, 12);
  assert.equal(gemsOf(d8).length, 10);
  assert.deepEqual(pairs(d8), pairs(d9).filter((p, i) => !(p === 'copper:1' && i === 0)));
  assert.equal(gemsOf(d8).filter((c) => c.type === 'copper' && c.value === 1).length, 1);
  assert.equal(gemsOf(d8).filter((c) => c.type === 'copper' && c.value === 2).length, 2);

  // 10 players — append Diamond 7 → 12 gems + 2 bombs = 14.
  const d10 = buildDeck(10);
  assert.equal(d10.length, 14);
  assert.equal(gemsOf(d10).length, 12);
  assert.deepEqual(pairs(d10), [...pairs(d9), 'diamond:7'].sort());
  assert.ok(gemsOf(d10).some((c) => c.id === 'diamond_7_a' && c.label === 'Diamond 7'));

  // 12 players — append Diamond 7, Gold 6, Silver 5 → 14 gems + 2 bombs = 16.
  const d12 = buildDeck(12);
  assert.equal(d12.length, 16);
  assert.equal(gemsOf(d12).length, 14);
  assert.deepEqual(pairs(d12), [...pairs(d9), 'diamond:7', 'gold:6', 'silver:5'].sort());

  // 16 players — the append cycle continues: after the first lap (diamond 7, gold 6, silver 5,
  // copper 3) the second lap raises each type (diamond 8, gold 7, silver 6).
  const d16 = buildDeck(16);
  assert.equal(d16.length, 20);
  assert.deepEqual(
    pairs(d16),
    [...pairs(d9), 'diamond:7', 'gold:6', 'silver:5', 'copper:3', 'diamond:8', 'gold:7', 'silver:6'].sort(),
  );

  // Shape, labels and unique deterministic ids for every size.
  for (const n of [8, 9, 10, 12, 14, 16]) {
    const deck = buildDeck(n);
    assert.equal(deck.length, n + 4);
    assert.equal(gemsOf(deck).length, n + 2);
    assert.equal(bombsOf(deck).length, 2);
    const ids = deck.map((c) => c.id);
    assert.equal(new Set(ids).size, deck.length, `unique ids for ${n}`);
    assert.deepEqual(ids, buildDeck(n).map((c) => c.id), 'deterministic order/ids');
    for (const c of deck) {
      assert.deepEqual(Object.keys(c).sort(), ['id', 'kind', 'label', 'type', 'value']);
      if (c.kind === 'gem') {
        assert.ok(['copper', 'silver', 'gold', 'diamond'].includes(c.type));
        assert.ok(c.value > 0);
        assert.equal(c.label, `${c.type[0].toUpperCase()}${c.type.slice(1)} ${c.value}`);
      } else {
        assert.equal(c.kind, 'bomb');
        assert.equal(c.type, 'bomb');
        assert.ok([-6, -4].includes(c.value));
        assert.equal(c.label, `Bomb −${Math.abs(c.value)}`);
      }
    }
  }
  assert.equal(buildDeck(9).find((c) => c.id === 'copper_1_a').label, 'Copper 1');
  assert.equal(buildDeck(9).find((c) => c.id === 'copper_1_b').label, 'Copper 1');
  assert.equal(buildDeck(9).find((c) => c.id === 'bomb_-6').label, 'Bomb −6');
  assert.equal(buildDeck(9).find((c) => c.id === 'bomb_-4').label, 'Bomb −4');

  // Shrunken tables (only reachable after host exclusions) trim the cheapest gems:
  // 7 players → 9 gems (no Copper 1) + 2 bombs = 11; 6 → 8 gems + 2 bombs = 10; 2 → 4 gems + 2 bombs.
  for (const [n, gems, minValue] of [
    [7, 9, 2],
    [6, 8, 2],
    [2, 4, 4],
  ]) {
    const d = buildDeck(n);
    assert.equal(d.length, n + 4);
    assert.equal(gemsOf(d).length, gems);
    assert.equal(bombsOf(d).length, 2);
    assert.equal(new Set(d.map((c) => c.id)).size, d.length, `unique ids for ${n}`);
    assert.ok(gemsOf(d).every((c) => c.value >= minValue), `trimmed cheapest gems for ${n}`);
    assert.ok(d.every((c) => c.kind === 'gem' || c.kind === 'bomb'));
  }
  assert.equal(gemsOf(buildDeck(7)).filter((c) => c.type === 'copper' && c.value === 1).length, 0);
  assert.throws(() => buildDeck(0), /at least one/);
  assert.throws(() => buildDeck(2.5), /at least one/);
});

// ---------------------------------------------------------------------------
// Manitto
// ---------------------------------------------------------------------------

test('manitto: random single-cycle derangement with no self-links, kept secret until the result', () => {
  const walkCycle = (map, ids) => {
    assert.deepEqual(Object.keys(map).sort(), [...ids].sort());
    for (const id of ids) {
      assert.notEqual(map[id], id, 'no self manitto');
      assert.ok(ids.includes(map[id]), 'maps to a real player');
    }
    const seen = [];
    let cur = ids[0];
    for (let i = 0; i < ids.length; i++) {
      seen.push(cur);
      cur = map[cur];
    }
    assert.equal(cur, ids[0], 'returns to start after N steps');
    assert.equal(new Set(seen).size, ids.length, 'visits every player → a single cycle');
  };

  for (const n of [8, 9, 12]) {
    const { state, ids } = newGame({ n, start: false, seed: n * 11 });
    walkCycle(state.manitto, ids);
  }
  // Two different seeds give different cycles (sanity that it is randomised).
  const a = newGame({ n: 8, start: false, seed: 3 }).state.manitto;
  const b = newGame({ n: 8, start: false, seed: 5 }).state.manitto;
  assert.notDeepEqual(a, b);
  // Direct helper check.
  const direct = buildManitto(['a', 'b', 'c', 'd'], rngFrom(4));
  assert.deepEqual(Object.keys(direct).sort(), ['a', 'b', 'c', 'd']);
  walkCycle(direct, ['a', 'b', 'c', 'd']);

  // Secret during the whole live game: never present in public/player views.
  const { state } = newGame({ n: 8, seed: 9 });
  const pubBid = publicView(state, { phase: 'playing' });
  assert.ok(!liveJsonHasSecret(pubBid));
  for (const id of state.order) {
    assert.ok(!liveJsonHasSecret(playerView(state, id, { phase: 'playing' })));
  }
  bidsTo(state, {}, T + 10);
  const pubSwap = publicView(state, { phase: 'playing' });
  assert.ok(!liveJsonHasSecret(pubSwap));
  assert.equal(state.result, null);
  for (const id of state.order) {
    const v = playerView(state, id, { phase: 'playing' });
    assert.ok(!liveJsonHasSecret(v));
    assert.equal(v.result, null);
  }
  assert.ok(state.manitto && typeof state.manitto === 'object');
});

// ---------------------------------------------------------------------------
// Dealing views
// ---------------------------------------------------------------------------

test('dealing views: public shows no draws; each phone sees only its own draw after drawing', () => {
  const { state, ids } = newGame({ start: false, now: 1000 });

  // Before beginRound1 the public view is always the dealing view with no draws.
  const pub0 = publicView(state, {});
  assert.equal(pub0.phase, 'dealing');
  assert.equal(pub0.roundMs, 0);
  assert.deepEqual(pub0.timer, { endsAt: null, remainingMs: null, paused: false });
  assert.ok(!('players' in pub0));
  assert.ok(!('you' in pub0));
  assert.ok(!('result' in pub0));
  assert.ok(!JSON.stringify(pub0).includes('"draw"'));

  const pub = publicView(state, { phase: 'dealing', drawnCount: 2, totalPlayers: 8 });
  assert.equal(pub.phase, 'dealing');
  assert.equal(pub.drawnCount, 2);
  assert.equal(pub.totalPlayers, 8);
  assert.equal(pub.roundMs, 0);
  assert.ok(!('players' in pub));
  assert.ok(!('you' in pub));
  assert.equal(typeof pub.host.hint, 'string');
  assert.ok(!JSON.stringify(pub).includes('"draw"'));

  // Phone has not drawn yet: no `you`, no draws.
  const before = playerView(state, ids[0], { phase: 'dealing', drawn: false, drawnCount: 0, totalPlayers: 8 });
  assert.equal(before.phase, 'dealing');
  assert.equal(before.drawn, false);
  assert.equal(before.you, null);
  assert.equal(before.totalPlayers, 8);
  assert.equal(before.drawnCount, 0);
  assert.equal(before.roundMs, 0);
  assert.equal(before.players.length, 8);
  for (const p of before.players) {
    assert.ok(!('draw' in p), 'other players never show draws in dealing');
    assert.equal(p.isYou, p.id === ids[0]);
  }
  assert.ok(!JSON.stringify(before).includes('"draw"'));

  // After its own draw: only its own draw appears (with racerNumber alias).
  const after = playerView(state, ids[0], { phase: 'dealing', drawn: true, drawnCount: 1, totalPlayers: 8 });
  assert.equal(after.drawn, true);
  assert.deepEqual(after.you, {
    id: ids[0],
    name: state.players[ids[0]].name,
    draw: state.players[ids[0]].draw,
    racerNumber: state.players[ids[0]].draw,
  });
  for (const p of after.players) assert.ok(!('draw' in p), 'no other draws leak');
  assert.ok(!JSON.stringify(after.players).includes('"draw"'));

  // Another drawn player sees their own draw, not ids[0]'s.
  const other = playerView(state, ids[1], { phase: 'dealing', drawn: true, drawnCount: 2, totalPlayers: 8 });
  assert.equal(other.you.id, ids[1]);
  assert.equal(other.you.draw, state.players[ids[1]].draw);
  assert.equal(other.you.racerNumber, state.players[ids[1]].draw);
  assert.ok(!JSON.stringify(other.players).includes('"draw"'), 'no other draws leak in any dealing view');
  assert.equal(playerView(state, 'ghost', { phase: 'dealing' }), null);

  // Once round 1 begins, the dealing phase is over and draws are public in playing views.
  beginRound1(state, 1000);
  const pubPlay = publicView(state, { phase: 'playing' });
  assert.equal(pubPlay.phase, 'playing');
  assert.deepEqual(
    pubPlay.players.map((p) => p.draw),
    ids.map((id) => state.players[id].draw),
  );
});

test('beginRound1 opens the bid phase with its timer and only once', () => {
  const { state, ids } = newGame({ seed: 7, now: 5000, start: false });
  assert.equal(handleAction(state, ids[0], { type: 'bid_order', amount: 1 }, 5001).ok, false, 'cannot act before start');

  beginRound1(state, 5000);
  assert.equal(state.round, 1);
  assert.equal(state.step, 'bid');
  assert.equal(state.startedAt, 5000);
  assert.equal(state.roundMs, 30_000);
  assert.deepEqual(state.timer, { endsAt: 35_000, remainingMs: null, paused: false });
  assert.equal(state.roundReveal, null);
  const ev = state.events[state.events.length - 1];
  assert.equal(ev.type, 'bid_started');
  assert.equal(ev.round, 1);
  assert.equal(ev.seconds, 30);
  assert.equal(ev.totalPlayers, 8);
  assert.equal(typeof ev.id, 'number');
  assert.equal(ev.ts, 5000);
  assert.throws(() => beginRound1(state, 6000), /already begun/);

  // Custom bid timer feeds the bid phase.
  const custom = newGame({ options: { bidSeconds: 60 }, seed: 7, now: 5000, start: false }).state;
  beginRound1(custom, 5000);
  assert.equal(custom.timer.endsAt, 65_000);
  assert.equal(custom.roundMs, 60_000);
  assert.equal(custom.events.at(-1).seconds, 60);
});

// ---------------------------------------------------------------------------
// Opening bid
// ---------------------------------------------------------------------------

test('bid: validation, secret amounts, public submitted counts only', () => {
  const { state, ids } = newGame({ now: 1000 });
  const [p1, p2, p3] = ids;

  // Validation.
  assert.equal(handleAction(state, p1, { type: 'bid_order', amount: -1 }, 1100).ok, false);
  assert.equal(handleAction(state, p1, { type: 'bid_order', amount: 11 }, 1100).ok, false);
  assert.equal(handleAction(state, p1, { type: 'bid_order', amount: 1.5 }, 1100).ok, false);
  assert.equal(handleAction(state, p1, { type: 'bid_order', amount: 'abc' }, 1100).ok, false);
  assert.equal(handleAction(state, p1, { type: 'bid_order' }, 1100).ok, false);
  assert.equal(handleAction(state, p1, { type: 'swap', targetKind: 'trash' }, 1100).ok, false);
  assert.equal(handleAction(state, 'ghost', { type: 'bid_order', amount: 1 }, 1100).ok, false);
  assert.equal(handleAction(state, p1, { type: 'peek', where: 'trash' }, 1100).ok, false, 'no peeking during bid');
  assert.equal(state.step, 'bid');

  // Valid bids — the amount stays private.
  assert.equal(handleAction(state, p1, { type: 'bid_order', amount: 7 }, 1200).ok, true);
  assert.equal(handleAction(state, p1, { type: 'bid_order', amount: 2 }, 1200).ok, false, 'cannot bid twice');
  const ev = state.events.at(-1);
  assert.equal(ev.type, 'bid_submitted');
  assert.equal(ev.playerId, p1);
  assert.equal(ev.playerName, 'P1');
  assert.equal(ev.submittedCount, 1);
  assert.equal(ev.totalPlayers, 8);
  assert.ok(!('amount' in ev), 'public bid_submitted never carries the amount');

  const pub = publicView(state, { phase: 'playing' });
  assert.deepEqual(pub.bid, { submittedCount: 1, totalPlayers: 8, resolved: false });
  assert.ok(!('amount' in pub.bid) && !('winnerId' in pub.bid));
  assert.equal(pub.players.find((p) => p.id === p1).bidSubmitted, true);
  assert.equal(pub.players.find((p) => p.id === p2).bidSubmitted, false);
  assert.equal(pub.step, 'bid');
  assert.equal(pub.currentPlayerId, null);
  assert.deepEqual(pub.buyersSlot, [{ hidden: true }, { hidden: true }, { hidden: true }]);
  assert.deepEqual(pub.trash, { hidden: true });
  assert.equal(pub.roundReveal, null);
  assert.ok(!JSON.stringify(pub).includes('"bids"'));
  assert.ok(!JSON.stringify(state.events).includes('"amount"'));
  assert.ok(!JSON.stringify(pub.host).includes('"amount"'));

  // Own bid is visible on the bidder's phone only.
  const v1 = playerView(state, p1, { phase: 'playing' });
  assert.equal(v1.you.bid, 7);
  assert.equal(v1.you.canBid, false);
  assert.equal(v1.you.card, null);
  const v2 = playerView(state, p2, { phase: 'playing' });
  assert.equal(v2.you.bid, null);
  assert.equal(v2.you.canBid, true);
  assert.ok(!JSON.stringify(v2).includes('"bids"'));
  assert.ok(!JSON.stringify(v2).includes('7 points'));
  assert.equal(v2.you.canSwap, false);
  assert.equal(v2.you.canPeek, false);
  for (const id of ids) {
    const v = playerView(state, id, { phase: 'playing' });
    assert.ok(!('manitto' in v) && !liveJsonHasSecret(v));
  }

  // Remaining players bid; the amounts of losers stay private after resolution.
  assert.equal(handleAction(state, p2, { type: 'bid_order', amount: 10 }, 1300).ok, true);
  assert.equal(handleAction(state, p3, { type: 'bid_order', amount: 9 }, 1300).ok, true);
  for (const id of ids.slice(3)) {
    assert.equal(handleAction(state, id, { type: 'bid_order', amount: 0 }, 1300).ok, true);
  }
  assert.equal(state.step, 'swap');
  assert.equal(state.firstPlayerId, p2);
  assert.equal(state.bidResult.winnerId, p2);
  assert.equal(state.bidResult.amount, 10);
  const resolved = state.events.find((e) => e.type === 'bid_resolved');
  assert.equal(resolved.winnerId, p2);
  assert.equal(resolved.winnerName, 'P2');
  assert.equal(resolved.amount, 10);
  assert.ok(!JSON.stringify(state.events).includes('"amount":9'), 'loser bid never appears in public events');
  assert.ok(!JSON.stringify(state.events).includes('"amount":0'));

  const pubAfter = publicView(state, { phase: 'playing' });
  assert.deepEqual(pubAfter.bid, {
    submittedCount: 8,
    totalPlayers: 8,
    resolved: true,
    winnerId: p2,
    winnerName: 'P2',
    amount: 10,
  });
  assert.ok(!JSON.stringify(pubAfter).includes('"bids"'));
  // Winner pays only; losers pay nothing.
  for (const id of ids) {
    assert.equal(state.ledgers[1][id].bidCost, id === p2 ? 10 : 0, `bidCost ${id}`);
  }
  assert.equal(playerView(state, p2, { phase: 'playing' }).you.ledger.bidCost, 10);
  assert.equal(playerView(state, p3, { phase: 'playing' }).you.ledger.bidCost, 0);
  assert.equal(playerView(state, p2, { phase: 'playing' }).you.bid, 10);
  assert.equal(playerView(state, p3, { phase: 'playing' }).you.bid, 9);
});

test('bid: highest bid wins; ties go to the lower draw number', () => {
  // Highest outright.
  {
    const { state } = newSwapGame({
      seed: 7,
      bids: { p1: 2, p2: 5, p3: 3, p4: 0, p5: 1, p6: 0, p7: 4, p8: 0 },
    });
    assert.equal(state.firstPlayerId, 'p2');
    assert.equal(state.bidResult.amount, 5);
    assert.equal(state.firstPlayerReason, 'bid');
    for (const id of state.order) {
      assert.equal(state.ledgers[1][id].bidCost, id === 'p2' ? 5 : 0);
      assert.equal(state.ledgers[1][id].bombBonus, 0);
      assert.equal(state.ledgers[1][id].peekCost, 0);
    }
  }
  // Tie between the highest bidders → lower draw wins and pays that amount.
  {
    const g = newGame({ seed: 11, now: T });
    const sorted = g.ids.slice().sort((a, b) => g.state.players[a].draw - g.state.players[b].draw);
    const lowDraw = sorted[0];
    const highDraw = sorted[1];
    const bids = Object.fromEntries(g.ids.map((id) => [id, 0]));
    bids[lowDraw] = 4;
    bids[highDraw] = 4;
    bids[sorted[2]] = 3;
    bidsTo(g.state, bids, T + 10);
    assert.equal(g.state.firstPlayerId, lowDraw);
    assert.equal(g.state.bidResult.amount, 4);
    assert.equal(g.state.ledgers[1][lowDraw].bidCost, 4);
    assert.equal(g.state.ledgers[1][highDraw].bidCost, 0);
  }
  // All bids equal (all zero) → lowest draw leads for free.
  {
    const g = newGame({ seed: 23, now: T });
    bidsTo(g.state, {}, T + 10);
    const lowDraw = g.ids.slice().sort((a, b) => g.state.players[a].draw - g.state.players[b].draw)[0];
    assert.equal(g.state.firstPlayerId, lowDraw);
    assert.equal(g.state.bidResult.amount, 0);
    for (const id of g.ids) assert.equal(g.state.ledgers[1][id].bidCost, 0);
    assert.equal(g.state.turnOrder[0], lowDraw);
  }
});

test('bid timeout (and host endRound) fills missing bids with 0 and resolves; late bids fail', () => {
  const { state, ids } = newGame({ now: 1000 });
  assert.equal(handleAction(state, 'p1', { type: 'bid_order', amount: 5 }, 1100).ok, true);
  assert.equal(handleAction(state, 'p3', { type: 'bid_order', amount: 2 }, 1100).ok, true);

  // Timer not yet due.
  onTimer(state, state.timer.endsAt - 1);
  assert.equal(state.step, 'bid');
  assert.equal(state.bidResult, null);

  // Due → missing bids count as 0, P1 wins with 5.
  onTimer(state, state.timer.endsAt);
  assert.equal(state.step, 'swap');
  assert.equal(state.firstPlayerId, 'p1');
  assert.equal(state.bidResult.amount, 5);
  for (const id of ids) {
    if (id === 'p1' || id === 'p3') continue;
    assert.equal(state.bids[id], 0, `${id} missing bid recorded as 0`);
    assert.equal(state.ledgers[1][id].bidCost, 0);
  }
  assert.equal(state.ledgers[1].p1.bidCost, 5);
  assert.equal(state.ledgers[1].p3.bidCost, 0);
  assert.equal(state.turnOrder[0], 'p1');
  // Late bid / second bid fails once the deal is live.
  assert.equal(handleAction(state, 'p1', { type: 'bid_order', amount: 9 }, 1200).ok, false);
  assert.equal(handleAction(state, 'p2', { type: 'bid_order', amount: 9 }, 1200).ok, false);

  // Host endRound resolves the bid early the same way.
  {
    const g = newGame({ now: 2000 });
    assert.equal(handleAction(g.state, 'p1', { type: 'bid_order', amount: 3 }, 2100).ok, true);
    assert.equal(handleAction(g.state, 'p2', { type: 'bid_order', amount: 7 }, 2100).ok, true);
    hostForce(g.state, 2200);
    assert.equal(g.state.step, 'swap');
    assert.equal(g.state.firstPlayerId, 'p2');
    assert.equal(g.state.bidResult.amount, 7);
    assert.equal(g.state.ledgers[1].p2.bidCost, 7);
    assert.equal(g.state.ledgers[1].p1.bidCost, 0);
    for (const id of g.ids.slice(2)) assert.equal(g.state.bids[id], 0);
  }

  // A paused bid timer does not resolve on time; resuming does.
  {
    const g = newGame({ now: 3000 });
    assert.equal(handleHostAction(g.state, { type: 'pause' }, 4000).ok, true);
    onTimer(g.state, 999_999);
    assert.equal(g.state.step, 'bid');
    assert.equal(handleHostAction(g.state, { type: 'resume' }, 5000).ok, true);
    assert.equal(g.state.timer.endsAt, 5000 + 29_000);
    onTimer(g.state, 5000 + 28_999);
    assert.equal(g.state.step, 'bid');
    onTimer(g.state, 5000 + 29_000);
    assert.equal(g.state.step, 'swap');
  }
});

// ---------------------------------------------------------------------------
// Round deal
// ---------------------------------------------------------------------------

test('round deal: fresh full deck, turn order rotated from the first player, 3 buyers + 1 trash', () => {
  const { state } = newSwapGame({ seed: 7, bids: { p4: 6 } });
  assert.equal(state.firstPlayerId, 'p4');
  const n = 8;

  // Turn order: ascending draw rotated to start at the first player, then wrapping.
  assert.equal(state.turnOrder.length, n);
  assert.equal(state.turnOrder[0], 'p4');
  assert.deepEqual([...state.turnOrder].sort(), [...state.order].sort());
  const draws = state.turnOrder.map((id) => state.players[id].draw);
  assert.equal(draws[0], state.players.p4.draw);
  const sortedDraws = [...draws].sort((a, b) => a - b);
  const rotAt = sortedDraws.indexOf(draws[0]);
  assert.deepEqual(
    draws,
    [...sortedDraws.slice(rotAt), ...sortedDraws.slice(0, rotAt)],
    'ascending draw order rotated to start at the first player, then wrapping',
  );
  if (draws[0] > 1) {
    assert.equal(draws.at(-1), draws[0] - 1, 'wraps around at the top of the draw range');
  }

  // Cards: every player one card, 3 buyers, 1 trash — the whole deck exactly once.
  const deckIds = buildDeck(n).map((c) => c.id).sort();
  const handCards = state.turnOrder.map((id) => state.hands[id]);
  for (const id of state.order) {
    assert.equal(state.players[id].hand.id, state.hands[id].id, 'player.hand mirrors state.hands');
    const c = state.hands[id];
    assert.ok(['gem', 'bomb'].includes(c.kind));
    assert.equal(typeof c.id, 'string');
    assert.equal(typeof c.label, 'string');
    assert.equal(typeof c.value, 'number');
  }
  assert.equal(state.buyersSlot.length, 3);
  assert.ok(state.trash && typeof state.trash.id === 'string');
  const dealtIds = [...handCards, ...state.buyersSlot, state.trash].map((c) => c.id).sort();
  assert.deepEqual(dealtIds, deckIds, 'exactly the full N+4 deck is dealt');
  const bombs = [...handCards, ...state.buyersSlot, state.trash].filter((c) => c.kind === 'bomb');
  assert.equal(bombs.length, 2);
  assert.deepEqual(bombs.map((c) => c.value).sort((a, b) => a - b), [-6, -4]);

  // Live state.
  assert.equal(state.step, 'swap');
  assert.equal(state.pass, 'cw');
  assert.equal(state.turnIndex, 0);
  assert.equal(state.round, 1);
  assert.equal(state.firstPlayerReason, 'bid');
  assert.equal(state.roundMs, 60_000);
  assert.deepEqual(state.timer, { endsAt: T + 10 + 60_000, remainingMs: null, paused: false });
  assert.equal(state.roundReveal, null);
  for (const id of state.order) {
    assert.deepEqual(state.ledgers[1][id], {
      bidCost: id === 'p4' ? 6 : 0,
      bombBonus: 0,
      peekCost: 0,
    });
  }

  // Events: round_started then turn_started.
  const last2 = state.events.slice(-2);
  assert.equal(last2[0].type, 'round_started');
  assert.equal(last2[0].round, 1);
  assert.equal(last2[0].firstPlayerId, 'p4');
  assert.equal(last2[0].firstPlayerName, 'P4');
  assert.equal(last2[0].firstPlayerReason, 'bid');
  assert.deepEqual(
    last2[0].turnOrder,
    state.turnOrder.map((id) => ({ id, name: state.players[id].name, draw: state.players[id].draw })),
  );
  assert.equal(last2[1].type, 'turn_started');
  assert.equal(last2[1].round, 1);
  assert.equal(last2[1].pass, 'cw');
  assert.equal(last2[1].turnIndex, 0);
  assert.equal(last2[1].playerId, 'p4');
  assert.equal(last2[1].playerName, 'P4');
  assert.equal(last2[1].swapSeconds, 60);

  // The reshuffle happens on the serialisable LCG: round 2 is a fresh full deck
  // (all cards return), dealt differently, with the next leader rotating the order.
  const round1Deal = JSON.stringify([...handCards, ...state.buyersSlot, state.trash].map((c) => c.id));
  forceSwapToReveal(state, T + 20);
  assert.equal(state.step, 'reveal');
  const nextFirst = state.roundReveal.nextFirstPlayerId;
  const nextReason = state.roundReveal.nextFirstReason;
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 30).ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'swap');
  assert.equal(state.pass, 'cw');
  assert.equal(state.turnIndex, 0);
  assert.equal(state.roundReveal, null);
  assert.equal(state.firstPlayerId, nextFirst);
  assert.equal(state.firstPlayerReason, nextReason);
  assert.equal(state.turnOrder[0], nextFirst);
  const round2Ids = [
    ...state.turnOrder.map((id) => state.hands[id]),
    ...state.buyersSlot,
    state.trash,
  ].map((c) => c.id);
  assert.deepEqual([...round2Ids].sort(), deckIds, 'round 2 deals the full fresh deck again');
  assert.notEqual(JSON.stringify(round2Ids), round1Deal, 'round 2 is reshuffled');
  for (const id of state.order) {
    assert.deepEqual(state.ledgers[2][id], { bidCost: 0, bombBonus: 0, peekCost: 0 }, 'no bid cost after round 1');
  }
  const rs = state.events.filter((e) => e.type === 'round_started').at(-1);
  assert.equal(rs.round, 2);
  assert.equal(rs.firstPlayerId, nextFirst);
  assert.equal(rs.firstPlayerReason, nextReason);
  assert.equal(state.events.at(-1).type, 'turn_started');
  assert.equal(state.events.at(-1).pass, 'cw');
});

test('state is JSON-serialisable and survives a round-trip mid-round (deterministic LCG)', () => {
  const g = newSwapGame({ seed: 31, bids: { p2: 3 } });
  const clone = JSON.parse(JSON.stringify(g.state));
  // Drive both copies identically through host force-resolves to the end of the game.
  const drive = (st, now) => {
    for (let r = 1; r <= 3; r++) {
      forceSwapToReveal(st, now);
      if (!st.ended) assert.equal(handleHostAction(st, { type: 'startRound' }, now + 1).ok, true);
    }
    return st;
  };
  drive(g.state, T + 100);
  drive(clone, T + 100);
  assert.equal(clone.ended, true);
  assert.equal(clone.round, 3);
  assert.equal(clone.roundReveals.length, 3);
  assert.deepEqual(clone.roundReveals, g.state.roundReveals);
  assert.deepEqual(clone.result, g.state.result);
});

// ---------------------------------------------------------------------------
// Swaps: validation, passes, targets, bomb +3, auto-swap
// ---------------------------------------------------------------------------

test('swap passes: every player swaps once clockwise then once in reverse; only the current actor may swap', () => {
  const { state, ids } = newSwapGame({ seed: 7, bids: { p1: 2 } });
  const order = state.turnOrder.slice();
  assert.equal(order[0], 'p1', 'the bid winner leads');
  const expectedActors = [...order, ...[...order].reverse()];
  assert.equal(expectedActors[0], order[0], 'first player swaps first in pass 1');
  assert.equal(expectedActors.at(-1), order[0], 'first player swaps last in pass 2');

  const seenActors = [];
  let passChanges = 0;
  for (let turn = 0; turn < 2 * ids.length; turn++) {
    const pass = turn < ids.length ? 'cw' : 'ccw';
    const idx = turn % ids.length;
    const actor = expectedActors[turn];
    const pub = publicView(state, { phase: 'playing' });
    assert.equal(state.step, 'swap');
    assert.equal(state.pass, pass, `pass at turn ${turn}`);
    assert.equal(state.turnIndex, idx, `turnIndex at turn ${turn}`);
    assert.equal(pub.pass, pass);
    assert.equal(pub.turnIndex, idx);
    assert.equal(pub.turnTotal, ids.length);
    assert.equal(pub.currentPlayerId, actor);
    assert.equal(pub.currentPlayerName, state.players[actor].name);
    assert.equal(pub.players.find((p) => p.id === actor).isCurrent, true);
    seenActors.push(state.events.filter((e) => e.type === 'turn_started').at(-1).playerId);

    // A non-actor cannot swap and the state is untouched.
    const other = ids.find((id) => id !== actor);
    const before = JSON.stringify(state.hands);
    const otherView = playerView(state, other, { phase: 'playing' });
    assert.equal(otherView.you.canSwap, false);
    const bad = handleAction(state, other, { type: 'swap', targetKind: 'trash' }, T + 100 + turn);
    assert.equal(bad.ok, false);
    assert.match(bad.error, /turn to swap/);
    assert.equal(JSON.stringify(state.hands), before);
    assert.equal(state.turnIndex, idx);

    // The actor may act.
    const view = playerView(state, actor, { phase: 'playing' });
    assert.equal(view.you.canSwap, true);
    assert.equal(view.you.isYourTurn, true);
    const card = view.you.card;
    assert.ok(card && card.id, 'actor always sees their own card');
    const action =
      card.kind === 'bomb'
        ? { type: 'swap', targetKind: 'player', targetPlayerId: ids.find((id) => id !== actor) }
        : turn % 3 === 0
          ? { type: 'swap', targetKind: 'trash' }
          : turn % 3 === 1
            ? { type: 'swap', targetKind: 'slot', slotIndex: turn % 3 }
            : { type: 'swap', targetKind: 'player', targetPlayerId: ids.find((id) => id !== actor) };
    const res = handleAction(state, actor, action, T + 100 + turn);
    assert.equal(res.ok, true, `turn ${turn} (${actor}): ${res.error}`);
    assert.equal(state.events.filter((e) => e.type === 'pass_changed').length, turn >= ids.length - 1 ? 1 : 0);
    if (turn === ids.length - 1) passChanges += 1;
  }
  assert.deepEqual(seenActors, expectedActors, 'turn_started order = cw turnOrder then reversed turnOrder');
  assert.equal(passChanges, 1);
  assert.equal(state.step, 'reveal');
  assert.equal(state.pass, null);
  assert.equal(state.turnIndex, null);
  assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, null);
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingRound, 2);
  assert.equal(state.roundReveal.round, 1);
  assert.equal(state.roundReveal.hands.length, ids.length);
  assert.equal(state.roundReveals.length, 1);

  // pass_changed was emitted once, right before the reverse pass's first turn_started.
  const evs = state.events;
  const pcIdx = evs.findIndex((e) => e.type === 'pass_changed');
  assert.ok(pcIdx > 0);
  assert.equal(evs[pcIdx].pass, 'ccw');
  assert.equal(evs[pcIdx].round, 1);
  assert.equal(evs[pcIdx + 1].type, 'turn_started');
  assert.equal(evs[pcIdx + 1].pass, 'ccw');
  assert.equal(evs[pcIdx + 1].turnIndex, 0);
  assert.equal(evs[pcIdx + 1].playerId, order.at(-1));
});

test('swap validation: self / bad slot / bad trash / bomb to slot or trash are rejected', () => {
  const { state, ids } = newSwapGame({ seed: 7 });
  const actor = state.turnOrder[0];
  const other = state.turnOrder[1];
  // Make sure the actor holds a gem for the slot/trash validation paths.
  setHand(state, actor, cardOf(8, 'silver_4_a'));
  setHand(state, other, cardOf(8, 'gold_5_a'));

  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'player', targetPlayerId: actor }, T + 1).ok, false, 'self swap');
  assert.match(handleAction(state, actor, { type: 'swap', targetKind: 'player', targetPlayerId: actor }, T + 1).error, /yourself/);
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'player', targetPlayerId: 'ghost' }, T + 1).ok, false);
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'player' }, T + 1).ok, false);
  assert.equal(handleAction(state, actor, { type: 'swap', targetId: actor }, T + 1).ok, false, 'legacy self targetId');
  assert.equal(handleAction(state, actor, { type: 'swap' }, T + 1).ok, false, 'no target');
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'bogus', targetPlayerId: other }, T + 1).ok, false);
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 3 }, T + 1).ok, false);
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: -1 }, T + 1).ok, false);
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 1.5 }, T + 1).ok, false);
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 'x' }, T + 1).ok, false);
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'slot' }, T + 1).ok, false, 'slot index required');
  assert.equal(state.turnIndex, 0, 'rejected swaps never advance the turn');
  assert.equal(state.events.filter((e) => e.type === 'swap_made').length, 0);

  // Bomb holder: only player targets are legal.
  setHand(state, actor, cardOf(8, 'bomb_-6'));
  const slot = handleAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 0 }, T + 2);
  assert.equal(slot.ok, false);
  assert.equal(slot.error, 'A bomb can only be swapped with another player.');
  const trash = handleAction(state, actor, { type: 'swap', targetKind: 'trash' }, T + 2);
  assert.equal(trash.ok, false);
  assert.equal(trash.error, 'A bomb can only be swapped with another player.');
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 99 }, T + 2).error, 'A bomb can only be swapped with another player.');

  // Bomb holder can still swap with a player.
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'player', targetPlayerId: other }, T + 3).ok, true);
  assert.equal(state.turnIndex, 1);
  assert.equal(state.hands[other].id, 'bomb_-6');
  assert.equal(state.hands[actor].id, 'gold_5_a');

  // Trash / slot legal for a gem holder afterwards.
  const trash2 = handleAction(state, other, { type: 'swap', targetKind: 'trash' }, T + 4);
  assert.equal(trash2.ok, false, 'other now holds the bomb and cannot swap with trash');
  assert.equal(trash2.error, 'A bomb can only be swapped with another player.');
});

test('swap targets: player, buyer slot (0..2) and trash move the right cards and emit card-free events', () => {
  // Player swap (legacy `targetId` accepted as a player target).
  {
    const { state } = newSwapGame({ seed: 7 });
    const actor = state.turnOrder[0];
    const target = state.turnOrder[2];
    const a = cardOf(8, 'silver_4_a');
    const b = cardOf(8, 'copper_2_a');
    setHand(state, actor, a);
    setHand(state, target, b);
    const untouched = state.turnOrder[1];
    const untouchedCard = state.hands[untouched];
    const buyersBefore = JSON.stringify(state.buyersSlot);
    const res = handleAction(state, actor, { type: 'swap', targetId: target }, T + 1);
    assert.equal(res.ok, true, res.error);
    assert.equal(state.hands[actor].id, b.id);
    assert.equal(state.hands[target].id, a.id);
    assert.equal(state.players[actor].hand.id, b.id);
    assert.equal(state.players[target].hand.id, a.id);
    assert.equal(state.hands[untouched].id, untouchedCard.id);
    assert.equal(JSON.stringify(state.buyersSlot), buyersBefore, 'player swap leaves buyers/trash alone');
    const ev = state.events.find((e) => e.type === 'swap_made');
    assert.equal(ev.round, 1);
    assert.equal(ev.pass, 'cw');
    assert.equal(ev.turnIndex, 0);
    assert.equal(ev.playerId, actor);
    assert.equal(ev.playerName, state.players[actor].name);
    assert.equal(ev.targetKind, 'player');
    assert.equal(ev.targetPlayerId, target);
    assert.equal(ev.targetPlayerName, state.players[target].name);
    assert.equal(ev.auto, false);
    assert.ok(!('slotIndex' in ev));
    const json = JSON.stringify(ev);
    for (const c of [a, b]) {
      assert.ok(!json.includes(c.id) && !json.includes(c.label), 'swap_made never reveals cards');
    }
    // Next turn started for the next actor.
    const ts = state.events.at(-1);
    assert.equal(ts.type, 'turn_started');
    assert.equal(ts.pass, 'cw');
    assert.equal(ts.turnIndex, 1);
    assert.equal(ts.playerId, state.turnOrder[1]);
    assert.equal(state.timer.endsAt, T + 1 + 60_000);
    assert.equal(state.roundMs, 60_000);
  }

  // Buyer slot swap.
  {
    const { state } = newSwapGame({ seed: 7 });
    const actor = state.turnOrder[0];
    const a = cardOf(8, 'silver_4_a');
    setHand(state, actor, a);
    state.buyersSlot[1] = cardOf(8, 'gold_4_a');
    const slot0 = state.buyersSlot[0];
    const trashBefore = state.trash;
    const res = handleAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 1 }, T + 1);
    assert.equal(res.ok, true, res.error);
    assert.equal(state.hands[actor].id, 'gold_4_a');
    assert.equal(state.buyersSlot[1].id, 'silver_4_a');
    assert.equal(state.buyersSlot[0].id, slot0.id, 'other slots untouched');
    assert.equal(state.trash.id, trashBefore.id, 'trash untouched');
    const ev = state.events.find((e) => e.type === 'swap_made');
    assert.equal(ev.targetKind, 'slot');
    assert.equal(ev.slotIndex, 1);
    assert.ok(!('targetPlayerId' in ev) && !('targetPlayerName' in ev));
    const json = JSON.stringify(ev);
    assert.ok(!json.includes('silver_4_a') && !json.includes('gold_4_a') && !json.includes('Silver 4'));
    assert.equal(state.ledgers[1][actor].bombBonus, 0);
  }

  // Taking a bomb out of a buyer slot gives nobody a bonus.
  {
    const { state } = newSwapGame({ seed: 7 });
    const actor = state.turnOrder[0];
    setHand(state, actor, cardOf(8, 'copper_1_a'));
    state.buyersSlot[2] = cardOf(8, 'bomb_-6');
    const res = handleAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 2 }, T + 1);
    assert.equal(res.ok, true, res.error);
    assert.equal(state.hands[actor].id, 'bomb_-6');
    assert.equal(state.buyersSlot[2].id, 'copper_1_a');
    for (const id of state.order) assert.equal(state.ledgers[1][id].bombBonus, 0);
    assert.equal(state.events.filter((e) => e.type === 'bomb_bonus').length, 0);
  }

  // Trash swap.
  {
    const { state } = newSwapGame({ seed: 7 });
    const actor = state.turnOrder[0];
    const a = cardOf(8, 'copper_2_a');
    setHand(state, actor, a);
    state.trash = cardOf(8, 'diamond_6_a');
    const buyersBefore = JSON.stringify(state.buyersSlot);
    const res = handleAction(state, actor, { type: 'swap', targetKind: 'trash' }, T + 1);
    assert.equal(res.ok, true, res.error);
    assert.equal(state.hands[actor].id, 'diamond_6_a');
    assert.equal(state.trash.id, 'copper_2_a');
    assert.equal(JSON.stringify(state.buyersSlot), buyersBefore);
    const ev = state.events.find((e) => e.type === 'swap_made');
    assert.equal(ev.targetKind, 'trash');
    assert.ok(!('slotIndex' in ev) && !('targetPlayerName' in ev));
    const json = JSON.stringify(ev);
    assert.ok(!json.includes('copper_2_a') && !json.includes('diamond_6_a'));
    assert.equal(state.ledgers[1][actor].bombBonus, 0);
  }
});

test('bomb +3: the player who gives away a bomb (actor or target) scores +3; both bombs → both gain', () => {
  // 1) Actor holds the bomb and swaps it away → actor +3; then the new holder passes it on → +3 too.
  {
    const { state } = newSwapGame({ seed: 7 });
    const [a, b, c] = state.turnOrder;
    setHand(state, a, cardOf(8, 'bomb_-6'));
    setHand(state, b, cardOf(8, 'silver_4_a'));
    setHand(state, c, cardOf(8, 'gold_4_a'));
    assert.equal(handleAction(state, a, { type: 'swap', targetKind: 'player', targetPlayerId: b }, T + 1).ok, true);
    assert.equal(state.hands[a].id, 'silver_4_a');
    assert.equal(state.hands[b].id, 'bomb_-6');
    assert.equal(state.ledgers[1][a].bombBonus, 3);
    assert.equal(state.ledgers[1][b].bombBonus, 0);
    assert.equal(state.ledgers[1][c].bombBonus, 0);
    const bonus = state.events.find((e) => e.type === 'bomb_bonus');
    assert.equal(bonus.playerId, a);
    assert.equal(bonus.playerName, state.players[a].name);
    assert.equal(bonus.amount, 3);
    assert.equal(bonus.round, 1);
    const swapEv = state.events.find((e) => e.type === 'swap_made');
    assert.ok(!JSON.stringify(swapEv).includes('bomb_-6') && !JSON.stringify(swapEv).includes('Bomb'));

    // b now holds the bomb and is the current actor → passing it to c gives b +3 as well.
    assert.equal(state.turnIndex, 1);
    assert.equal(state.events.at(-1).playerId, b);
    assert.equal(handleAction(state, b, { type: 'swap', targetKind: 'player', targetPlayerId: c }, T + 2).ok, true);
    assert.equal(state.hands[b].id, 'gold_4_a');
    assert.equal(state.hands[c].id, 'bomb_-6');
    assert.equal(state.ledgers[1][b].bombBonus, 3);
    assert.equal(state.ledgers[1][a].bombBonus, 3);
    const bonuses = state.events.filter((e) => e.type === 'bomb_bonus');
    assert.equal(bonuses.length, 2);
    assert.deepEqual(
      bonuses.map((e) => e.playerId),
      [a, b],
    );
    // The engine's public view shows the ledger sums only on each player's own phone.
    assert.equal(playerView(state, b, { phase: 'playing' }).you.ledger.bombBonus, 3);
    assert.equal(playerView(state, c, { phase: 'playing' }).you.ledger.bombBonus, 0);
  }

  // 2) Actor takes the target's bomb → the target (who gave it away) gains +3.
  {
    const { state } = newSwapGame({ seed: 7 });
    const [a, b] = state.turnOrder;
    setHand(state, a, cardOf(8, 'silver_4_a'));
    setHand(state, b, cardOf(8, 'bomb_-4'));
    assert.equal(handleAction(state, a, { type: 'swap', targetKind: 'player', targetPlayerId: b }, T + 1).ok, true);
    assert.equal(state.hands[a].id, 'bomb_-4');
    assert.equal(state.hands[b].id, 'silver_4_a');
    assert.equal(state.ledgers[1][b].bombBonus, 3);
    assert.equal(state.ledgers[1][a].bombBonus, 0);
    const bonus = state.events.find((e) => e.type === 'bomb_bonus');
    assert.equal(bonus.playerId, b);
    assert.equal(bonus.amount, 3);
  }

  // 3) Both hold bombs → both gain +3 (two events).
  {
    const { state } = newSwapGame({ seed: 7 });
    const [a, b] = state.turnOrder;
    setHand(state, a, cardOf(8, 'bomb_-6'));
    setHand(state, b, cardOf(8, 'bomb_-4'));
    assert.equal(handleAction(state, a, { type: 'swap', targetKind: 'player', targetPlayerId: b }, T + 1).ok, true);
    assert.equal(state.hands[a].id, 'bomb_-4');
    assert.equal(state.hands[b].id, 'bomb_-6');
    assert.equal(state.ledgers[1][a].bombBonus, 3);
    assert.equal(state.ledgers[1][b].bombBonus, 3);
    const bonuses = state.events.filter((e) => e.type === 'bomb_bonus');
    assert.equal(bonuses.length, 2);
    assert.deepEqual(bonuses.map((e) => e.playerId).sort(), [a, b].sort());
    assert.equal(state.events.filter((e) => e.type === 'swap_made').length, 1);
  }
});

test('auto-swap on timer expiry: swaps with the next other player in the pass order and advances', () => {
  // Clockwise turn 0: actor = turnOrder[0], next = turnOrder[1].
  {
    const { state } = newSwapGame({ seed: 7 });
    const order = state.turnOrder.slice();
    const [a, next] = order;
    setHand(state, a, cardOf(8, 'bomb_-6'));
    setHand(state, next, cardOf(8, 'silver_4_a'));
    const due = state.timer.endsAt;

    onTimer(state, due - 1);
    assert.equal(state.turnIndex, 0, 'not due yet');

    onTimer(state, due);
    assert.equal(state.turnIndex, 1);
    assert.equal(state.hands[a].id, 'silver_4_a');
    assert.equal(state.hands[next].id, 'bomb_-6');
    assert.equal(state.ledgers[1][a].bombBonus, 3, 'auto bomb pass still pays +3');
    const ev = state.events.find((e) => e.type === 'swap_made');
    assert.equal(ev.auto, true);
    assert.equal(ev.targetKind, 'player');
    assert.equal(ev.targetPlayerId, next);
    assert.equal(ev.playerId, a);
    assert.equal(ev.turnIndex, 0);
    const ts = state.events.at(-1);
    assert.equal(ts.type, 'turn_started');
    assert.equal(ts.playerId, next);
    assert.equal(ts.turnIndex, 1);
    assert.equal(state.timer.endsAt, due + 60_000, 'next turn gets a fresh swap clock');
    assert.equal(state.timer.paused, false);
    assert.equal(state.roundMs, 60_000);
  }

  // Last turn of the clockwise pass: wraps to the first player, then flips to reverse.
  {
    const { state } = newSwapGame({ seed: 7 });
    const order = state.turnOrder.slice();
    for (let i = 0; i < order.length - 1; i++) hostForce(state, T + 100 + i);
    // Host-forced swaps already advanced to the last cw turn.
    assert.equal(state.pass, 'cw');
    assert.equal(state.turnIndex, order.length - 1);
    const last = order.at(-1);
    setHand(state, last, cardOf(8, 'gold_4_a'));
    setHand(state, order[0], cardOf(8, 'silver_4_a'));
    onTimer(state, state.timer.endsAt);
    const ev = state.events.filter((e) => e.type === 'swap_made').at(-1);
    assert.equal(ev.auto, true);
    assert.equal(ev.playerId, last);
    assert.equal(ev.targetPlayerId, order[0], 'pass order wraps to the first actor');
    assert.equal(state.pass, 'ccw');
    assert.equal(state.turnIndex, 0);
    assert.equal(state.hands[last].id, 'silver_4_a');
    assert.equal(state.hands[order[0]].id, 'gold_4_a');
    assert.equal(state.events.at(-1).type, 'turn_started');
    assert.equal(state.events.at(-1).pass, 'ccw');
    assert.equal(state.events.at(-1).playerId, order.at(-1));
    assert.equal(state.events.filter((e) => e.type === 'pass_changed').length, 1);
  }

  // Reverse pass: the next actor is the previous player in turnOrder.
  {
    const { state } = newSwapGame({ seed: 7 });
    const order = state.turnOrder.slice();
    for (let i = 0; i < order.length; i++) hostForce(state, T + 200 + i);
    assert.equal(state.pass, 'ccw');
    assert.equal(state.turnIndex, 0);
    const actor = order.at(-1); // reverse pass starts from the last of turnOrder
    const next = order.at(-2);
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, actor);
    setHand(state, actor, cardOf(8, 'copper_1_a'));
    setHand(state, next, cardOf(8, 'diamond_5_a'));
    onTimer(state, state.timer.endsAt);
    const ev = state.events.filter((e) => e.type === 'swap_made').at(-1);
    assert.equal(ev.pass, 'ccw');
    assert.equal(ev.targetPlayerId, next, 'reverse pass next = previous in turnOrder');
    assert.equal(state.hands[actor].id, 'diamond_5_a');
    assert.equal(state.hands[next].id, 'copper_1_a');
    assert.equal(state.turnIndex, 1);
  }

  // Last turn of the reverse pass: auto-swap resolves the round reveal.
  {
    const { state } = newSwapGame({ seed: 7 });
    const order = state.turnOrder.slice();
    for (let i = 0; i < 2 * order.length - 1; i++) hostForce(state, T + 300 + i);
    assert.equal(state.step, 'swap');
    assert.equal(state.pass, 'ccw');
    assert.equal(state.turnIndex, order.length - 1);
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, order[0]);
    onTimer(state, state.timer.endsAt);
    assert.equal(state.step, 'reveal');
    assert.equal(state.roundReveal.round, 1);
    assert.equal(state.roundReveal.hands.length, order.length);
    assert.deepEqual(state.timer, { endsAt: null, remainingMs: null, paused: false });
    assert.equal(state.roundMs, 0);
    assert.equal(state.awaitingNextRound, true);
    assert.equal(state.awaitingRound, 2);
  }
});

// ---------------------------------------------------------------------------
// Peeking
// ---------------------------------------------------------------------------

test('peek: costs the peeker points, is private to them, does not use the turn, and repeats cost again', () => {
  const { state, ids } = newSwapGame({ seed: 7 });
  const actor = state.turnOrder[0];
  const peeker = state.turnOrder[3];
  const slot1 = state.buyersSlot[1];
  const trash = state.trash;

  // Slot peek with explicit index.
  const res = handleAction(state, peeker, { type: 'peek', where: 'slot', index: 1 }, T + 1);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.turnIndex, 0, 'peeking does not consume the turn');
  assert.equal(state.pass, 'cw');
  assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, actor);
  assert.equal(state.ledgers[1][peeker].peekCost, 1);
  assert.equal(state.ledgers[1][actor].peekCost, 0);
  assert.equal(state.peeks[1][peeker].length, 1);
  assert.deepEqual(state.peeks[1][peeker][0], {
    where: 'slot',
    index: 1,
    card: slot1,
    round: 1,
  });
  assert.equal(state.peeks[1][actor], undefined);

  // Private notice for the peeker only (bid-lock notices exist too, so filter to peek_result).
  const peekNotices = () => state.notices.filter((n) => n.type === 'peek_result');
  assert.equal(peekNotices().length, 1);
  assert.equal(state.notices.filter((n) => n.to === peeker && n.type === 'peek_result').length, 1);
  const pn = peekNotices()[0];
  assert.equal(pn.to, peeker);
  assert.equal(pn.type, 'peek_result');
  assert.equal(pn.round, 1);
  assert.equal(pn.where, 'slot');
  assert.equal(pn.index, 1);
  assert.deepEqual(pn.card, slot1);

  // Public event: only who + cost, no target/card.
  const ev = state.events.at(-1);
  assert.equal(ev.type, 'peeked');
  assert.equal(ev.playerId, peeker);
  assert.equal(ev.playerName, state.players[peeker].name);
  assert.equal(ev.round, 1);
  assert.equal(ev.cost, 1);
  assert.ok(!('where' in ev) && !('index' in ev) && !('card' in ev));
  const evJson = JSON.stringify(ev);
  assert.ok(!evJson.includes(slot1.id) && !evJson.includes(slot1.label));

  // Views: peeker sees the card + notice; everyone else does not.
  const mineNotices = () => playerView(state, peeker, { phase: 'playing' }).notices;
  const mine = playerView(state, peeker, { phase: 'playing' });
  assert.equal(mine.you.peeks.length, 1);
  assert.equal(mine.you.peeks[0].card.id, slot1.id);
  assert.equal(mine.you.ledger.peekCost, 1);
  assert.equal(mine.notices.filter((n) => n.type === 'peek_result').length, 1);
  const minePeekNotice = mineNotices().filter((n) => n.type === 'peek_result')[0];
  assert.equal(minePeekNotice.card.id, slot1.id);
  assert.ok(!('to' in minePeekNotice));
  assert.ok(mine.notices.every((n) => !('to' in n)), 'notices never expose the recipient field');
  const theirs = playerView(state, actor, { phase: 'playing' });
  assert.deepEqual(theirs.you.peeks, []);
  assert.equal(theirs.notices.filter((n) => n.type === 'peek_result').length, 0, 'peek_result notices are private');
  assert.ok(!JSON.stringify(theirs).includes(slot1.id), 'peeked card never leaks to other players');
  assert.ok(!JSON.stringify(theirs).includes('peek_result'), 'no peek_result notice on another phone');
  const pub = publicView(state, { phase: 'playing' });
  assert.ok(!JSON.stringify(pub).includes(slot1.id));
  assert.ok(!('peeks' in pub));
  // Peeking someone else's turn still lets the actor swap.
  assert.equal(playerView(state, actor, { phase: 'playing' }).you.canSwap, true);

  // Repeat peeks cost again: a slot with default index (0) and the trash.
  const slot0 = state.buyersSlot[0];
  assert.equal(handleAction(state, peeker, { type: 'peek', where: 'slot' }, T + 2).ok, true);
  assert.equal(handleAction(state, peeker, { type: 'peek', where: 'trash' }, T + 3).ok, true);
  assert.equal(state.ledgers[1][peeker].peekCost, 3);
  assert.equal(state.peeks[1][peeker].length, 3);
  assert.deepEqual(state.peeks[1][peeker][1], { where: 'slot', index: 0, card: slot0, round: 1 });
  assert.deepEqual(state.peeks[1][peeker][2], { where: 'trash', index: 0, card: trash, round: 1 });
  assert.equal(state.events.filter((e) => e.type === 'peeked').length, 3);
  assert.equal(peekNotices().length, 3);
  assert.equal(playerView(state, peeker, { phase: 'playing' }).you.peeks.length, 3);

  // Invalid peeks.
  assert.equal(handleAction(state, actor, { type: 'peek', where: 'slot', index: 3 }, T + 4).ok, false);
  assert.equal(handleAction(state, actor, { type: 'peek', where: 'slot', index: -1 }, T + 4).ok, false);
  assert.equal(handleAction(state, actor, { type: 'peek', where: 'slot', index: 1.5 }, T + 4).ok, false);
  assert.equal(handleAction(state, actor, { type: 'peek', where: 'slot', index: 'x' }, T + 4).ok, false);
  assert.equal(handleAction(state, actor, { type: 'peek', where: 'trash', index: 1 }, T + 4).ok, false);
  assert.equal(handleAction(state, actor, { type: 'peek', where: 'hand', index: 0 }, T + 4).ok, false);
  assert.equal(handleAction(state, actor, { type: 'peek' }, T + 4).ok, false);
  assert.equal(state.ledgers[1][actor].peekCost, 0, 'failed peeks are free');
  assert.equal(state.events.filter((e) => e.type === 'peeked').length, 3);

  // Outside the swap phase peeking is rejected.
  forceSwapToReveal(state, T + 10);
  assert.equal(state.step, 'reveal');
  const late = handleAction(state, actor, { type: 'peek', where: 'trash' }, T + 20);
  assert.equal(late.ok, false);
  assert.match(late.error, /swap passes/);
  assert.equal(state.ledgers[1][actor].peekCost, 0);
  assert.equal(handleAction(state, actor, { type: 'peek', where: 'trash' }, T + 21).ok, false);
});

test('peek cost option (2 points): each peek charges the configured cost and can go negative', () => {
  const { state } = newSwapGame({ seed: 11, options: { peekCost: 2 } });
  const p = state.turnOrder[2];
  assert.equal(state.options.peekCost, 2);
  assert.equal(publicView(state, { phase: 'playing' }).peekCost, 2);
  assert.equal(playerView(state, p, { phase: 'playing' }).you.peekCost, 2);

  assert.equal(handleAction(state, p, { type: 'peek', where: 'slot', index: 2 }, T + 1).ok, true);
  assert.equal(state.ledgers[1][p].peekCost, 2);
  const ev1 = state.events.at(-1);
  assert.equal(ev1.type, 'peeked');
  assert.equal(ev1.cost, 2);
  assert.equal(handleAction(state, p, { type: 'peek', where: 'trash' }, T + 2).ok, true);
  assert.equal(state.ledgers[1][p].peekCost, 4);
  assert.equal(playerView(state, p, { phase: 'playing' }).you.ledger.peekCost, 4);
  assert.equal(state.peeks[1][p].length, 2);
});

// ---------------------------------------------------------------------------
// Round reveal scoring
// ---------------------------------------------------------------------------

test('round reveal scoring: gem match × buyers, diamond +1, bombs, bomb bonus, peek & bid costs, ownTotal', () => {
  // 8 players; P2 wins the bid with 4 (P6 bid 2). Controlled final board:
  // buyers: Silver 2, Silver 3, Gold 4 → silver ×2, gold ×1.
  const g = newSwapGame({ seed: 7, bids: { p2: 4, p6: 2 } });
  const { state, ids } = g;
  assert.equal(state.firstPlayerId, 'p2');
  assert.equal(state.bidResult.amount, 4);

  // Two real peeks by P1 (2 points) and one by P3 (1 point) — costs flow into the ledger.
  assert.equal(handleAction(state, 'p1', { type: 'peek', where: 'slot', index: 0 }, T + 20).ok, true);
  assert.equal(handleAction(state, 'p1', { type: 'peek', where: 'slot', index: 1 }, T + 21).ok, true);
  assert.equal(handleAction(state, 'p3', { type: 'peek', where: 'trash' }, T + 22).ok, true);
  assert.equal(state.ledgers[1].p1.peekCost, 2);
  assert.equal(state.ledgers[1].p3.peekCost, 1);
  // Simulate an earlier bomb pass by P2 (+3): the bomb-bonus ledger feeds the score.
  state.ledgers[1].p2.bombBonus = 3;

  const reveal = forceFinalDeal(
    state,
    {
      hands: {
        p1: 'silver_4_a', // silver ×2 → 8
        p2: 'gold_5_a', // gold ×1 → 5 (+3 bombBonus − 4 bid)
        p3: 'diamond_6_a', // no diamond buyer → 0 (−1 peek)
        p4: 'copper_2_a', // no copper buyer → 0
        p5: 'bomb_-6', // −6
        p6: 'copper_1_a', // 0
        p7: 'diamond_5_a', // no diamond buyer → 0 (no diamond bonus)
        p8: 'bomb_-4', // −4
      },
      buyers: ['silver_2_a', 'silver_3_a', 'gold_4_a'],
      trash: 'copper_2_b',
    },
    T + 30,
  );

  assert.equal(reveal.round, 1);
  assert.equal(reveal.finalRound, false);
  assert.equal(reveal.scores.length, 8);
  assert.equal(reveal.hands.length, 8);
  const row = (id) => reveal.scores.find((s) => s.playerId === id);
  const check = (id, exp) => {
    const r = row(id);
    assert.ok(r, `score row for ${id}`);
    for (const [k, v] of Object.entries(exp)) {
      if (v && typeof v === 'object') assert.deepEqual(r[k], v, `${id}.${k}`);
      else assert.equal(r[k], v, `${id}.${k}`);
    }
  };

  check('p1', {
    name: 'P1',
    matchedType: 'silver',
    matchedCount: 2,
    gemPoints: 8,
    bombPoints: 0,
    bombBonus: 0,
    diamondBonus: 0,
    peekCost: 2,
    bidCost: 0,
    roundScore: 6,
    ownTotal: 6,
  });
  check('p2', {
    matchedType: 'gold',
    matchedCount: 1,
    gemPoints: 5,
    bombPoints: 0,
    bombBonus: 3,
    diamondBonus: 0,
    peekCost: 0,
    bidCost: 4,
    roundScore: 4,
    ownTotal: 4,
  });
  check('p3', {
    matchedType: 'diamond',
    matchedCount: 0,
    gemPoints: 0,
    bombPoints: 0,
    bombBonus: 0,
    diamondBonus: 0,
    peekCost: 1,
    bidCost: 0,
    roundScore: -1,
    ownTotal: -1,
  });
  check('p4', { matchedType: 'copper', matchedCount: 0, gemPoints: 0, diamondBonus: 0, roundScore: 0, ownTotal: 0 });
  check('p5', {
    card: { id: 'bomb_-6', kind: 'bomb', type: 'bomb', value: -6, label: 'Bomb −6' },
    matchedType: null,
    matchedCount: 0,
    gemPoints: 0,
    bombPoints: -6,
    bombBonus: 0,
    diamondBonus: 0,
    roundScore: -6,
    ownTotal: -6,
  });
  check('p6', { matchedType: 'copper', matchedCount: 0, gemPoints: 0, roundScore: 0, ownTotal: 0 });
  check('p7', { matchedType: 'diamond', matchedCount: 0, gemPoints: 0, diamondBonus: 0, roundScore: 0, ownTotal: 0 });
  check('p8', {
    card: { id: 'bomb_-4', kind: 'bomb', type: 'bomb', value: -4, label: 'Bomb −4' },
    matchedType: null,
    matchedCount: 0,
    gemPoints: 0,
    bombPoints: -4,
    diamondBonus: 0,
    roundScore: -4,
    ownTotal: -4,
  });
  for (const r of reveal.scores) {
    assert.equal(
      r.roundScore,
      r.gemPoints + r.bombPoints + r.bombBonus + r.diamondBonus - r.peekCost - r.bidCost,
      `roundScore formula for ${r.playerId}`,
    );
  }
  // state.roundScores stores the full row per player.
  for (const id of ids) {
    const stored = state.roundScores[1][id];
    assert.equal(stored.roundScore, row(id).roundScore);
    assert.equal(stored.ownTotal, row(id).ownTotal);
    assert.equal(stored.bombBonus, row(id).bombBonus);
    assert.equal(stored.peekCost, row(id).peekCost);
    assert.equal(stored.bidCost, row(id).bidCost);
    assert.equal(stored.card.id, row(id).card.id);
  }

  // Next leader: P5 holds Bomb −6 → leads round 2.
  assert.equal(reveal.nextFirstPlayerId, 'p5');
  assert.equal(reveal.nextFirstPlayerName, 'P5');
  assert.equal(reveal.nextFirstReason, 'minus6');
  assert.equal(state.pendingFirstPlayerId, 'p5');

  // Players' own views: round scores appear at reveal; ownTotal/roundScores/ledger per player.
  const v1 = playerView(state, 'p1', { phase: 'playing' });
  assert.equal(v1.step, 'reveal');
  assert.equal(v1.awaitingNextRound, true);
  assert.equal(v1.awaitingRound, 2);
  assert.equal(v1.nextRound, 2);
  assert.equal(v1.you.ownTotal, 6);
  assert.deepEqual(v1.you.roundScores, [{ round: 1, score: 6 }]);
  assert.deepEqual(v1.you.ledger, { bidCost: 0, bombBonus: 0, peekCost: 2 });
  assert.equal(v1.you.canPeek, false);
  assert.equal(v1.you.canSwap, false);
  assert.equal(v1.you.card.id, 'silver_4_a');
  const v2 = playerView(state, 'p2', { phase: 'playing' });
  assert.equal(v2.you.ownTotal, 4);
  assert.deepEqual(v2.you.ledger, { bidCost: 4, bombBonus: 3, peekCost: 0 });
  assert.equal(playerView(state, 'p5', { phase: 'playing' }).you.card.id, 'bomb_-6');

  // ---- Round 2 (fresh deal; P5 leads; reverse + cumulative ownTotal) ----
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 40).ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'swap');
  assert.equal(state.turnOrder[0], 'p5');
  assert.equal(state.firstPlayerReason, 'minus6');
  assert.equal(state.roundReveal, null);
  // Round 2 costs start clean; the round-1 bid does not repeat.
  for (const id of ids) assert.deepEqual(state.ledgers[2][id], { bidCost: 0, bombBonus: 0, peekCost: 0 });
  assert.equal(playerView(state, 'p1', { phase: 'playing' }).you.ownTotal, 6, 'own total = completed rounds');
  assert.equal(publicView(state, { phase: 'playing' }).roundReveal, null);

  // Peeks in round 2.
  assert.equal(handleAction(state, 'p1', { type: 'peek', where: 'slot', index: 0 }, T + 41).ok, true);
  assert.equal(handleAction(state, 'p3', { type: 'peek', where: 'trash' }, T + 42).ok, true);

  const reveal2 = forceFinalDeal(
    state,
    {
      hands: {
        p1: 'gold_4_a', // gold ×1 → 4 (−1 peek) = 3
        p2: 'silver_4_a', // silver ×1 → 4
        p3: 'diamond_6_a', // 0 (−1 peek) = −1
        p4: 'copper_2_b', // copper ×1 → 2
        p5: 'copper_1_a', // copper ×1 → 1
        p6: 'diamond_5_a', // 0
        p7: 'bomb_-4', // −4
        p8: 'bomb_-6', // −6
      },
      buyers: ['gold_5_a', 'copper_2_a', 'silver_2_a'],
      trash: 'silver_3_a',
    },
    T + 50,
  );
  assert.equal(reveal2.round, 2);
  const row2 = (id) => reveal2.scores.find((s) => s.playerId === id);
  const expect2 = {
    p1: { roundScore: 3, ownTotal: 9 },
    p2: { roundScore: 4, ownTotal: 8 },
    p3: { roundScore: -1, ownTotal: -2 },
    p4: { roundScore: 2, ownTotal: 2 },
    p5: { roundScore: 1, ownTotal: -5 },
    p6: { roundScore: 0, ownTotal: 0 },
    p7: { roundScore: -4, ownTotal: -4 },
    p8: { roundScore: -6, ownTotal: -10 },
  };
  for (const [id, exp] of Object.entries(expect2)) {
    assert.equal(row2(id).roundScore, exp.roundScore, `${id} R2 score`);
    assert.equal(row2(id).ownTotal, exp.ownTotal, `${id} R2 ownTotal`);
  }
  // Round-2 peeks were charged, round-1 bidCost is not carried into round 2.
  assert.equal(row2('p1').peekCost, 1);
  assert.equal(row2('p1').bidCost, 0);
  assert.equal(row2('p3').peekCost, 1);
  assert.equal(reveal2.nextFirstPlayerId, 'p8');
  assert.equal(reveal2.nextFirstReason, 'minus6');
  assert.equal(reveal2.finalRound, false);

  const v1b = playerView(state, 'p1', { phase: 'playing' });
  assert.equal(v1b.you.ownTotal, 9);
  assert.deepEqual(v1b.you.roundScores, [
    { round: 1, score: 6 },
    { round: 2, score: 3 },
  ]);
  // Only round 2's own peeks are listed (round 1's two peeks are not re-exposed).
  assert.equal(v1b.you.peeks.length, 1);
  assert.equal(v1b.you.peeks[0].round, 2);
  assert.equal(v1b.you.peeks[0].card.id, state.peeks[2].p1[0].card.id);
  assert.equal(v1b.you.card.id, 'gold_4_a');
});

test('diamond bonus: +1 only for a scoring diamond; buyers of another type do not trigger it (10 players)', () => {
  // P2 wins the bid for 1 point so P1's diamond round has no bid cost.
  const g = newSwapGame({ n: 10, seed: 5, bids: { p2: 1 } });
  const { state, ids } = g;
  assert.equal(ids.length, 10);
  // Buyers: Diamond 5, Diamond 6, Silver 2 → diamond ×2, silver ×1.
  const reveal = forceFinalDeal(state, {
    hands: {
      p1: 'diamond_7_a', // 7 × 2 + 1 = 15
      p2: 'silver_4_a', // 4 × 1 = 4 (no diamond bonus)
      p3: 'gold_5_a', // gold not in buyers → 0 (no bonus even with diamonds present)
      p4: 'copper_2_b', // 0
      p5: 'bomb_-6', // −6
      p6: 'bomb_-4', // −4
      p7: 'copper_1_a', // 0
      p8: 'copper_2_a', // 0
      p9: 'gold_4_a', // 0
      p10: 'silver_3_a', // silver ×1 = 3
    },
    buyers: ['diamond_5_a', 'diamond_6_a', 'silver_2_a'],
    trash: 'copper_1_b',
  });
  const row = (id) => reveal.scores.find((s) => s.playerId === id);
  assert.equal(reveal.scores.length, 10);
  assert.deepEqual(
    {
      matchedType: row('p1').matchedType,
      matchedCount: row('p1').matchedCount,
      gemPoints: row('p1').gemPoints,
      diamondBonus: row('p1').diamondBonus,
      roundScore: row('p1').roundScore,
    },
    { matchedType: 'diamond', matchedCount: 2, gemPoints: 14, diamondBonus: 1, roundScore: 15 },
  );
  assert.equal(row('p2').gemPoints, 4);
  assert.equal(row('p2').diamondBonus, 0);
  assert.equal(row('p2').bidCost, 1, 'P2 won the opening bid for 1 point');
  assert.equal(row('p2').roundScore, 3, '4 gem points − 1 bid cost');
  assert.equal(row('p3').matchedCount, 0);
  assert.equal(row('p3').gemPoints, 0);
  assert.equal(row('p3').diamondBonus, 0);
  assert.equal(row('p3').roundScore, 0);
  assert.equal(row('p10').roundScore, 3);
  assert.equal(row('p5').roundScore, -6);
  assert.equal(row('p6').roundScore, -4);
  // A diamond with zero diamond buyers scores 0 and gets no bonus (see the 8-player round-1 test too).
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 10).ok, true);
  // Round 2 buyers: Silver 4, Gold 5, Copper 1 → no diamond buyers at all.
  const reveal2 = forceFinalDeal(state, {
    hands: {
      p1: 'diamond_5_a', // diamond count 0 → 0, no +1
      p2: 'silver_2_a', // silver ×1 = 2, no diamond bonus
      p3: 'silver_3_a', // 3
      p4: 'gold_4_a', // gold ×1 = 4
      p5: 'copper_1_a', // copper ×1 = 1
      p6: 'copper_2_a', // copper ×1 = 2
      p7: 'bomb_-6',
      p8: 'bomb_-4',
      p9: 'diamond_7_a', // diamond with no diamond buyers
      p10: 'diamond_6_a', // also a diamond with no diamond buyers
    },
    buyers: ['silver_4_a', 'gold_5_a', 'copper_1_b'],
    trash: 'copper_2_b',
  });
  const r2 = (id) => reveal2.scores.find((s) => s.playerId === id);
  assert.equal(r2('p1').matchedType, 'diamond');
  assert.equal(r2('p1').matchedCount, 0);
  assert.equal(r2('p1').gemPoints, 0);
  assert.equal(r2('p1').diamondBonus, 0);
  assert.equal(r2('p1').roundScore, 0);
  assert.equal(r2('p10').matchedCount, 0);
  assert.equal(r2('p10').gemPoints, 0);
  assert.equal(r2('p10').diamondBonus, 0);
  assert.equal(r2('p9').gemPoints, 0);
  assert.equal(r2('p9').diamondBonus, 0);
  // Other gems still score against their matching buyers.
  assert.equal(r2('p2').gemPoints, 2);
  assert.equal(r2('p2').diamondBonus, 0);
  assert.equal(r2('p4').gemPoints, 4);
  assert.equal(r2('p5').gemPoints, 1);
  assert.equal(r2('p6').gemPoints, 2);
  assert.equal(r2('p7').roundScore, -6);
  assert.equal(r2('p8').roundScore, -4);
});

test('next first player: −6 holder, else −4 holder when −6 is in a slot/trash, else the previous first player', () => {
  // (a) −6 held (even with −4 also held) → −6 holder leads.
  {
    const { state } = newSwapGame({ seed: 7 });
    const first = state.firstPlayerId;
    const reveal = forceFinalDeal(state, {
      hands: {
        p1: 'silver_4_a',
        p2: 'gold_4_a',
        p3: 'diamond_5_a',
        p4: 'copper_1_a',
        p5: 'bomb_-6',
        p6: 'copper_2_a',
        p7: 'silver_3_a',
        p8: 'bomb_-4',
      },
      buyers: ['silver_2_a', 'gold_5_a', 'diamond_6_a'],
      trash: 'copper_2_b',
    });
    assert.ok(state.order.includes(first));
    assert.equal(reveal.nextFirstPlayerId, 'p5');
    assert.equal(reveal.nextFirstReason, 'minus6');
  }

  // (b) −6 in the Buyers' slot, −4 held by P8 → P8 leads with reason 'minus4'.
  {
    const { state } = newSwapGame({ seed: 7 });
    const reveal = forceFinalDeal(state, {
      hands: {
        p1: 'silver_4_a',
        p2: 'gold_5_a',
        p3: 'diamond_5_a',
        p4: 'diamond_6_a',
        p5: 'copper_1_a',
        p6: 'copper_2_a',
        p7: 'silver_3_a',
        p8: 'bomb_-4',
      },
      buyers: ['bomb_-6', 'silver_2_a', 'gold_4_a'],
      trash: 'copper_2_b',
    });
    assert.equal(reveal.nextFirstPlayerId, 'p8');
    assert.equal(reveal.nextFirstPlayerName, 'P8');
    assert.equal(reveal.nextFirstReason, 'minus4');
    assert.equal(state.pendingFirstPlayerId, 'p8');
    // The −6 in the slot still counts for nothing at scoring (bombs never bonus buyers).
    const r1 = reveal.scores.find((s) => s.playerId === 'p1');
    assert.equal(r1.gemPoints, 4, 'silver ×1');
  }

  // (c) −6 in the trash, −4 in the Buyers' slot → no held bombs → previous first player stays first.
  {
    const { state } = newSwapGame({ seed: 7 });
    const first = state.firstPlayerId;
    const reveal = forceFinalDeal(state, {
      hands: {
        p1: 'silver_4_a',
        p2: 'gold_4_a',
        p3: 'gold_5_a',
        p4: 'diamond_5_a',
        p5: 'diamond_6_a',
        p6: 'copper_1_a',
        p7: 'copper_2_a',
        p8: 'copper_2_b',
      },
      buyers: ['bomb_-4', 'silver_2_a', 'silver_3_a'],
      trash: 'bomb_-6',
    });
    assert.equal(reveal.nextFirstPlayerId, first);
    assert.equal(reveal.nextFirstPlayerName, state.players[first].name);
    assert.equal(reveal.nextFirstReason, 'previous');
    assert.equal(state.pendingFirstPlayerId, first);
    assert.equal(state.pendingFirstReason, 'previous');
    // Scoring is unaffected by bombs sitting in the buyers slot / trash.
    const r1 = reveal.scores.find((s) => s.playerId === 'p1');
    assert.equal(r1.gemPoints, 8, 'silver ×2');
    assert.equal(r1.bombPoints, 0);
    // Round 2 starts with the same leader.
    assert.equal(handleHostAction(state, { type: 'startRound' }, T + 50).ok, true);
    assert.equal(state.round, 2);
    assert.equal(state.firstPlayerId, first);
    assert.equal(state.firstPlayerReason, 'previous');
    assert.equal(state.turnOrder[0], first);
    const rs = state.events.filter((e) => e.type === 'round_started').at(-1);
    assert.equal(rs.firstPlayerReason, 'previous');
    assert.equal(rs.firstPlayerId, first);
  }
});

test('reveal redaction: cards stay hidden through bid and swap and only appear at reveal', () => {
  const { state } = newSwapGame({ seed: 7, bids: { p2: 5 } });
  const allCards = [...Object.values(state.hands), ...state.buyersSlot, state.trash];
  const cardIds = allCards.map((c) => c.id);

  const assertPublicHidden = (view, label) => {
    const json = JSON.stringify(view);
    for (const id of cardIds) assert.ok(!json.includes(`"${id}"`), `${label} leaks card id ${id}`);
    assert.equal(view.roundReveal, null, `${label} has no roundReveal`);
    assert.deepEqual(view.buyersSlot, [{ hidden: true }, { hidden: true }, { hidden: true }]);
    assert.deepEqual(view.trash, { hidden: true });
    assert.ok(view.players.every((p) => p.cardHidden === true));
    assert.ok(!json.includes('"hands"') && !json.includes('"ledger"') && !json.includes('"peeks"'));
  };
  const assertPlayerHidden = (v, label) => {
    const json = JSON.stringify(v);
    const ownId = v.you.card.id;
    assert.equal(ownId, state.hands[v.you.id].id);
    for (const id of cardIds) {
      if (id === ownId) continue;
      assert.ok(!json.includes(`"${id}"`), `${label} leaks card id ${id}`);
    }
    assert.ok(json.includes(`"${ownId}"`), `${label} sees their own card`);
    assert.equal(v.roundReveal, null, `${label} has no roundReveal`);
    assert.deepEqual(v.buyersSlot, [{ hidden: true }, { hidden: true }, { hidden: true }]);
    assert.deepEqual(v.trash, { hidden: true });
    assert.ok(v.players.every((p) => p.cardHidden === true));
    assert.ok(!('hands' in v) && !('ledger' in v) && !('peeks' in v) && !('manitto' in v));
    assert.equal(v.result, null);
  };

  // During the swap phase.
  assertPublicHidden(publicView(state, { phase: 'playing' }), 'public swap view');
  for (const id of state.order) {
    assertPlayerHidden(playerView(state, id, { phase: 'playing' }), `playerView ${id}`);
  }
  // Mid-swap after a few turns, still hidden.
  for (let i = 0; i < 3; i++) hostForce(state, T + 50 + i);
  assertPublicHidden(publicView(state, { phase: 'playing', now: T + 60 }), 'public mid-swap');
  assert.equal(publicView(state, { phase: 'playing' }).step, 'swap');

  // Reveal.
  forceSwapToReveal(state, T + 100);
  const reveal = state.roundReveal;
  const pub = publicView(state, { phase: 'playing' });
  assert.equal(pub.step, 'reveal');
  assert.ok(pub.roundReveal);
  assert.equal(pub.roundReveal.round, 1);
  assert.equal(pub.roundReveal.scores.length, 8);
  assert.equal(pub.buyersSlot.length, 3);
  assert.ok(pub.buyersSlot.every((c) => c.id && c.label && c.kind));
  assert.equal(pub.trash.id, reveal.trash.id);
  assert.ok(pub.players.every((p) => p.cardHidden === false));
  assert.deepEqual(
    pub.roundReveal.buyersSlot.map((c) => c.id),
    state.buyersSlot.map((c) => c.id),
  );
  assert.equal(pub.roundReveal.trash.id, state.trash.id);
  assert.deepEqual(
    pub.roundReveal.hands.map((h) => h.playerId),
    state.order,
  );
  for (const h of pub.roundReveal.hands) {
    assert.equal(h.card.id, state.hands[h.playerId].id);
    assert.equal(h.name, state.players[h.playerId].name);
  }
  // Phones now also see the public reveal.
  const pv = playerView(state, 'p3', { phase: 'playing' });
  assert.equal(pv.roundReveal.round, 1);
  assert.equal(pv.buyersSlot.length, 3);
  assert.equal(pv.you.card.id, state.hands.p3.id);
  // Still no manitto at reveal.
  assert.ok(!liveJsonHasSecret(pub));
  assert.ok(!liveJsonHasSecret(pv));
});

// ---------------------------------------------------------------------------
// Round pacing: awaiting / host startRound, 2 & 4 round games
// ---------------------------------------------------------------------------

test('after a non-final reveal the game waits for the host; startRound / endRound deal the next round', () => {
  const { state } = newSwapGame({ seed: 7, bids: { p3: 1 } });
  forceSwapToReveal(state, T + 50);
  assert.equal(state.step, 'reveal');
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingRound, 2);
  assert.equal(state.round, 1);
  assert.deepEqual(state.timer, { endsAt: null, remainingMs: null, paused: false });
  assert.equal(state.roundMs, 0);
  assert.ok(state.roundReveal);
  assert.equal(state.pendingFirstPlayerId, state.roundReveal.nextFirstPlayerId);
  const pub = publicView(state, { phase: 'playing' });
  assert.equal(pub.awaitingNextRound, true);
  assert.equal(pub.awaitingRound, 2);
  assert.equal(pub.nextRound, 2);
  assert.equal(pub.turnTotal, 8);
  assert.equal(pub.pass, null);
  assert.equal(pub.turnIndex, null);
  assert.equal(pub.currentPlayerId, null);
  // Time passing never advances the reveal; pause/resume are rejected.
  onTimer(state, 9_999_999_999);
  assert.equal(state.round, 1);
  assert.equal(handleHostAction(state, { type: 'pause' }, T + 60).ok, false);
  assert.equal(handleHostAction(state, { type: 'resume' }, T + 60).ok, false);
  // Player actions are refused at the reveal.
  assert.equal(handleAction(state, 'p1', { type: 'swap', targetKind: 'trash' }, T + 60).ok, false);
  assert.equal(handleAction(state, 'p1', { type: 'bid_order', amount: 1 }, T + 60).ok, false);
  assert.equal(handleAction(state, 'p1', { type: 'peek', where: 'trash' }, T + 60).ok, false);

  // startRound deals round 2 from the pending first player.
  const pending = state.pendingFirstPlayerId;
  const reason = state.pendingFirstReason;
  const res = handleHostAction(state, { type: 'startRound' }, T + 100);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'swap');
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.awaitingRound, null);
  assert.equal(state.roundReveal, null);
  assert.equal(state.pendingFirstPlayerId, null);
  assert.equal(state.pass, 'cw');
  assert.equal(state.turnIndex, 0);
  assert.equal(state.firstPlayerId, pending);
  assert.equal(state.firstPlayerReason, reason);
  assert.equal(state.turnOrder[0], pending);
  assert.deepEqual(state.timer, { endsAt: T + 100 + 60_000, remainingMs: null, paused: false });
  assert.equal(playerView(state, pending, { phase: 'playing' }).you.canSwap, true);
  // Wrong times for host round controls.
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 110).ok, false, 'already swapping');
  // Round 2 reveal → host endRound also starts round 3.
  forceSwapToReveal(state, T + 120);
  assert.equal(state.step, 'reveal');
  assert.equal(state.round, 2);
  assert.equal(state.awaitingRound, 3);
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 130).ok, true);
  assert.equal(state.round, 3);
  assert.equal(state.step, 'swap');
  // Round 3 is final: reveal ends the game immediately.
  forceSwapToReveal(state, T + 140);
  assert.equal(state.ended, true);
  assert.equal(state.step, 'ended');
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.awaitingRound, null);
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 150).ok, false);
  assert.equal(handleHostAction(state, { type: 'endRound' }, T + 150).ok, false);
  // endRound on a non-final reveal starts the next round.
  {
    const g = newSwapGame({ seed: 9 });
    forceSwapToReveal(g.state, T + 50);
    assert.equal(g.state.awaitingNextRound, true);
    assert.equal(handleHostAction(g.state, { type: 'endRound' }, T + 60).ok, true);
    assert.equal(g.state.round, 2);
    assert.equal(g.state.step, 'swap');
  }
});

test('rounds option: 2-round game ends at round 2; 4-round game runs four reveals', () => {
  // 2 rounds.
  {
    const g = newSwapGame({ seed: 7, options: { rounds: 2 } });
    assert.equal(g.state.roundsTotal, 2);
    forceSwapToReveal(g.state, T + 50);
    assert.equal(g.state.ended, false, 'not ended after round 1 of 2');
    assert.equal(g.state.awaitingNextRound, true);
    assert.equal(g.state.roundReveal.finalRound, false);
    assert.equal(publicView(g.state, { phase: 'playing' }).roundsTotal, 2);
    assert.equal(handleHostAction(g.state, { type: 'startRound' }, T + 60).ok, true);
    assert.equal(g.state.round, 2);
    forceSwapToReveal(g.state, T + 70);
    assert.equal(g.state.ended, true);
    assert.equal(g.state.step, 'ended');
    assert.equal(g.state.roundReveal.finalRound, true);
    assert.equal(g.state.roundReveals.length, 2);
    assert.equal(g.state.result.roundsTotal, 2);
    assert.equal(g.state.result.round, 2);
    assert.equal(g.state.result.roundReveals.length, 2);
    assert.equal(g.state.result.players.length, 8);
    for (const p of g.state.result.players) assert.equal(p.roundScores.length, 2);
  }
  // 4 rounds.
  {
    const g = newSwapGame({ seed: 13, options: { rounds: 4 } });
    assert.equal(g.state.roundsTotal, 4);
    for (let r = 1; r <= 4; r++) {
      assert.equal(g.state.round, r);
      assert.equal(g.state.step, 'swap');
      forceSwapToReveal(g.state, T + r * 100);
      assert.equal(g.state.roundReveals.length, r);
      const rr = g.state.roundReveals.at(-1);
      assert.equal(rr.round, r);
      assert.equal(rr.finalRound, r === 4);
      if (r < 4) {
        assert.equal(g.state.ended, false);
        assert.equal(g.state.awaitingRound, r + 1);
        assert.equal(publicView(g.state, { phase: 'playing' }).nextRound, r + 1);
        assert.equal(handleHostAction(g.state, { type: 'startRound' }, T + r * 100 + 50).ok, true);
      }
    }
    assert.equal(g.state.ended, true);
    assert.equal(g.state.round, 4);
    assert.equal(g.state.roundReveals.length, 4);
    assert.equal(g.state.result.roundsTotal, 4);
    assert.equal(g.state.result.round, 4);
    for (const p of g.state.result.players) {
      assert.equal(p.roundScores.length, 4);
      assert.equal(
        p.ownScore,
        p.roundScores.reduce((sum, rs) => sum + rs.score, 0),
      );
    }
    const pts = g.state.result.players.map((p) => p.points);
    assert.deepEqual(pts, [4, 2, 1, 0, 0, 0, -1, -2]);
  }
});

// ---------------------------------------------------------------------------
// Final manitto multiplication, ranking, payout & ended state
// ---------------------------------------------------------------------------

test('final scoring: own total × manitto own total, ranked with tie-breaks, payout +4/+2/+1/−1/−2', () => {
  // Full controlled 3-round game. See the scoring test for the round 1 & 2 boards.
  const g = newSwapGame({ seed: 7, bids: { p2: 4, p6: 2 } });
  const { state, ids } = g;

  // Round 1: p1 peeks ×2, p3 peeks ×1, p2 carries a +3 bombBonus.
  assert.equal(handleAction(state, 'p1', { type: 'peek', where: 'slot', index: 0 }, T + 20).ok, true);
  assert.equal(handleAction(state, 'p1', { type: 'peek', where: 'slot', index: 1 }, T + 21).ok, true);
  assert.equal(handleAction(state, 'p3', { type: 'peek', where: 'trash' }, T + 22).ok, true);
  state.ledgers[1].p2.bombBonus = 3;
  forceFinalDeal(
    state,
    {
      hands: {
        p1: 'silver_4_a',
        p2: 'gold_5_a',
        p3: 'diamond_6_a',
        p4: 'copper_2_a',
        p5: 'bomb_-6',
        p6: 'copper_1_a',
        p7: 'diamond_5_a',
        p8: 'bomb_-4',
      },
      buyers: ['silver_2_a', 'silver_3_a', 'gold_4_a'],
      trash: 'copper_2_b',
    },
    T + 30,
  );
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 40).ok, true);
  // Round 2: p1 peeks ×1, p3 peeks ×1.
  assert.equal(handleAction(state, 'p1', { type: 'peek', where: 'slot', index: 0 }, T + 41).ok, true);
  assert.equal(handleAction(state, 'p3', { type: 'peek', where: 'trash' }, T + 42).ok, true);
  forceFinalDeal(
    state,
    {
      hands: {
        p1: 'gold_4_a',
        p2: 'silver_4_a',
        p3: 'diamond_6_a',
        p4: 'copper_2_b',
        p5: 'copper_1_a',
        p6: 'diamond_5_a',
        p7: 'bomb_-4',
        p8: 'bomb_-6',
      },
      buyers: ['gold_5_a', 'copper_2_a', 'silver_2_a'],
      trash: 'silver_3_a',
    },
    T + 50,
  );
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 60).ok, true);
  assert.equal(state.round, 3);
  assert.equal(state.firstPlayerId, 'p8');
  assert.equal(state.firstPlayerReason, 'minus6');

  // Before the final reveal the manitto is still secret in every live view.
  assert.ok(!liveJsonHasSecret(publicView(state, { phase: 'playing' })));
  for (const id of ids) assert.ok(!liveJsonHasSecret(playerView(state, id, { phase: 'playing' })));

  // Fix the manitto cycle for an exact, deterministic final calculation.
  state.manitto = {
    p1: 'p2',
    p2: 'p3',
    p3: 'p4',
    p4: 'p5',
    p5: 'p6',
    p6: 'p7',
    p7: 'p8',
    p8: 'p1',
  };

  const reveal3 = forceFinalDeal(
    state,
    {
      hands: {
        p1: 'silver_2_a', // 2
        p2: 'silver_3_a', // 3
        p3: 'gold_4_a', // 4
        p4: 'diamond_5_a', // 5 × 1 + 1 = 6
        p5: 'copper_1_a', // 0
        p6: 'copper_2_a', // 0
        p7: 'copper_2_b', // 0
        p8: 'bomb_-6', // −6
      },
      buyers: ['silver_4_a', 'gold_5_a', 'diamond_6_a'],
      trash: 'bomb_-4',
    },
    T + 70,
  );
  assert.equal(reveal3.finalRound, true);
  assert.equal(reveal3.nextFirstPlayerId, 'p8');
  assert.equal(reveal3.nextFirstReason, 'minus6');
  assert.equal(state.ended, true);
  assert.equal(isEnded(state), true);
  assert.equal(state.step, 'ended');
  assert.equal(state.round, 3);
  assert.equal(state.roundReveal, reveal3, 'final roundReveal is kept');
  assert.equal(state.awaitingNextRound, false);
  assert.deepEqual(state.timer, { endsAt: null, remainingMs: null, paused: false });
  assert.equal(state.roundMs, 0);
  assert.equal(state.pass, null);
  assert.equal(state.turnIndex, null);

  // Own totals after 3 rounds.
  const ownTotals = {
    p1: 6 + 3 + 2, // 11
    p2: 4 + 4 + 3, // 11
    p3: -1 - 1 + 4, // 2
    p4: 0 + 2 + 6, // 8
    p5: -6 + 1 + 0, // −5
    p6: 0 + 0 + 0, // 0
    p7: 0 - 4 + 0, // −4
    p8: -4 - 6 - 6, // −16
  };
  for (const [id, val] of Object.entries(ownTotals)) {
    assert.equal(state.roundScores[3][id].ownTotal, val, `ownTotal ${id}`);
  }
  // Final = own × partner's own.
  const expectedTotal = {
    p1: 11 * 11, // 121
    p2: 11 * 2, // 22
    p3: 2 * 8, // 16
    p4: 8 * -5, // −40
    p5: 0, // −5 × 0 → 0 (normalised from -0)
    p6: 0, // 0 × −4 → 0 (normalised from -0)
    p7: -4 * -16, // 64
    p8: -16 * 11, // −176
  };
  // Rank: total desc → ownScore desc → lower draw.
  // 121 p1, 64 p7, 22 p2, 16 p3, then p6 (0, own 0) over p5 (0, own −5), then p4 −40, p8 −176.
  const expectedOrder = ['p1', 'p7', 'p2', 'p3', 'p6', 'p5', 'p4', 'p8'];
  const expectedPoints = { p1: 4, p7: 2, p2: 1, p3: 0, p6: 0, p5: 0, p4: -1, p8: -2 };

  const res = state.result;
  assert.ok(res);
  assert.equal(res.winner, 'champion');
  assert.equal(res.winnerId, 'p1');
  assert.equal(res.winnerName, 'P1');
  assert.equal(res.headline, 'P1 WINS GEM BLACK MARKET');
  assert.equal(res.subline, "P1: 11 × P2's 11 = 121");
  assert.equal(res.reason, 'completed');
  assert.equal(res.round, 3);
  assert.equal(res.roundsTotal, 3);
  assert.equal(res.roundReveals.length, 3);
  assert.equal(res.roundReveals[2], reveal3);
  assert.deepEqual(res.players.map((p) => p.id), expectedOrder);
  assert.deepEqual(res.players.map((p) => p.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(res.points, expectedPoints);
  assert.deepEqual(res.players.map((p) => p.points), expectedOrder.map((id) => expectedPoints[id]));
  assert.equal(Object.values(res.points).reduce((a, b) => a + b, 0), 4, 'top three minus bottom two');

  // Result.manitto reveals the single-cycle map with names, in seat order.
  assert.deepEqual(res.manitto, [
    { fromId: 'p1', fromName: 'P1', toId: 'p2', toName: 'P2' },
    { fromId: 'p2', fromName: 'P2', toId: 'p3', toName: 'P3' },
    { fromId: 'p3', fromName: 'P3', toId: 'p4', toName: 'P4' },
    { fromId: 'p4', fromName: 'P4', toId: 'p5', toName: 'P5' },
    { fromId: 'p5', fromName: 'P5', toId: 'p6', toName: 'P6' },
    { fromId: 'p6', fromName: 'P6', toId: 'p7', toName: 'P7' },
    { fromId: 'p7', fromName: 'P7', toId: 'p8', toName: 'P8' },
    { fromId: 'p8', fromName: 'P8', toId: 'p1', toName: 'P1' },
  ]);

  for (const row of res.players) {
    const partnerId = state.manitto[row.id];
    const ownScore = ownTotals[row.id];
    const partnerScore = ownTotals[partnerId];
    assert.equal(row.ownScore, ownScore, `${row.id} ownScore`);
    assert.equal(row.partnerId, partnerId, `${row.id} partnerId`);
    assert.equal(row.partnerName, state.players[partnerId].name, `${row.id} partnerName`);
    assert.equal(row.partnerScore, partnerScore, `${row.id} partnerScore`);
    assert.equal(row.total, ownScore * partnerScore || 0, `${row.id} total = own × partner`);
    assert.equal(row.total, expectedTotal[row.id]);
    assert.equal(row.points, expectedPoints[row.id]);
    assert.equal(row.team, row.rank === 1 ? 'champion' : null);
    assert.equal(row.draw, state.players[row.id].draw);
    assert.equal(row.roundScores.length, 3);
    assert.equal(
      row.ownScore,
      row.roundScores.reduce((sum, rs) => sum + rs.score, 0),
    );
    assert.ok(row.detail.includes(`Own ${ownScore} × ${row.partnerName}'s ${partnerScore} = ${row.total}`), row.detail);
  }
  const top = res.players[0];
  assert.equal(top.id, 'p1');
  assert.equal(top.ownScore, 11);
  assert.equal(top.partnerName, 'P2');
  assert.equal(top.partnerScore, 11);
  assert.equal(top.total, 121);
  assert.equal(top.team, 'champion');
  const second = res.players[1];
  assert.equal(second.id, 'p7', 'negative own × negative partner wins 2nd');
  assert.equal(second.ownScore, -4);
  assert.equal(second.partnerName, 'P8');
  assert.equal(second.partnerScore, -16);
  assert.equal(second.total, 64);
  assert.equal(second.points, 2);
  const last = res.players.at(-1);
  assert.equal(last.id, 'p8');
  assert.equal(last.points, -2);

  // Ended views expose the result + manitto and the final reveal.
  const pub = publicView(state, { phase: 'ended' });
  assert.equal(pub.phase, 'ended');
  assert.equal(pub.ended, true);
  assert.equal(pub.result, res);
  assert.ok(JSON.stringify(pub).includes('"manitto"'));
  assert.equal(pub.step, 'ended');
  assert.equal(pub.roundReveal, reveal3);
  assert.equal(pub.buyersSlot.length, 3);
  assert.equal(pub.trash.id, 'bomb_-4');
  assert.equal(pub.players.every((p) => p.cardHidden === false), true);
  assert.equal(pub.events.at(-1).type, 'game_over');
  assert.equal(pub.events.at(-1).winnerId, 'p1');
  assert.equal(pub.events.at(-1).winnerName, 'P1');
  assert.equal(pub.events.at(-1).headline, 'P1 WINS GEM BLACK MARKET');
  // round_revealed (final) was emitted right before game_over.
  const evTypes = state.events.slice(-2).map((e) => e.type);
  assert.deepEqual(evTypes, ['round_revealed', 'game_over']);

  for (const id of ids) {
    const v = playerView(state, id, { phase: 'ended' });
    assert.equal(v.phase, 'ended');
    assert.equal(v.ended, true);
    assert.equal(v.result, res);
    assert.equal(v.you.card.id, state.hands[id].id);
    assert.equal(v.you.canSwap, false);
    assert.equal(v.you.canPeek, false);
    assert.equal(v.you.canBid, false);
    assert.equal(v.you.ownTotal, ownTotals[id]);
    assert.equal(v.you.roundScores.length, 3);
    assert.equal(v.you.bid, id === 'p2' ? 4 : id === 'p6' ? 2 : 0);
    assert.ok(!('to' in (v.notices[0] || {})));
  }

  // Nothing moves after the end.
  assert.equal(handleAction(state, 'p1', { type: 'swap', targetKind: 'trash' }, T + 80).ok, false);
  assert.equal(handleAction(state, 'p1', { type: 'peek', where: 'trash' }, T + 80).ok, false);
  assert.equal(handleAction(state, 'p1', { type: 'bid_order', amount: 1 }, T + 80).ok, false);
  assert.equal(handleHostAction(state, { type: 'pause' }, T + 80).ok, false);
  assert.equal(handleHostAction(state, { type: 'resume' }, T + 80).ok, false);
  assert.equal(handleHostAction(state, { type: 'endRound' }, T + 80).ok, false);
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 80).ok, false);
  assert.equal(excludePlayer(state, 'p1', T + 80).ok, false);
  onTimer(state, 9_999_999_999);
  assert.equal(state.round, 3);
  beginRound1CantRerun: {
    assert.throws(() => beginRound1(state, T + 90), /already ended/);
  }
});

test('computeResult tie-breaks: total desc → own total desc → lower draw; payout by position', () => {
  const mk = (scores, manitto, draws) => {
    const ids = Object.keys(scores);
    const players = {};
    ids.forEach((id, i) => {
      players[id] = { id, name: id.toUpperCase(), draw: draws ? draws[id] : i + 1 };
    });
    return {
      order: ids,
      players,
      roundScores: { 1: Object.fromEntries(ids.map((id) => [id, { roundScore: scores[id] }])) },
      manitto,
      roundsTotal: 1,
      roundReveals: [],
    };
  };

  // Manitto 2-cycles: p1↔p2, p3↔p4, p5↔p6, p7↔p8.
  const pairs = { p1: 'p2', p2: 'p1', p3: 'p4', p4: 'p3', p5: 'p6', p6: 'p5', p7: 'p8', p8: 'p7' };

  // (a) ties on total are broken by higher own total.
  // Totals: p1 4×2=8, p2 2×4=8, p3 0×−5=0, p4 −5×0=0, p5 1×3=3, p6 3×1=3, p7 −1×−2=2, p8 −2×−1=2.
  const a = computeResult(
    mk({ p1: 4, p2: 2, p3: 0, p4: -5, p5: 1, p6: 3, p7: -1, p8: -2 }, pairs),
  );
  assert.deepEqual(
    a.players.map((p) => p.id),
    ['p1', 'p2', 'p6', 'p5', 'p7', 'p8', 'p3', 'p4'],
  );
  assert.deepEqual(
    a.players.map((p) => [p.total, p.ownScore]),
    [
      [8, 4],
      [8, 2],
      [3, 3],
      [3, 1],
      [2, -1],
      [2, -2],
      [0, 0],
      [0, -5],
    ],
  );
  for (let i = 1; i < a.players.length; i++) {
    const x = a.players[i - 1];
    const y = a.players[i];
    assert.ok(
      x.total > y.total ||
        (x.total === y.total && x.ownScore > y.ownScore) ||
        (x.total === y.total && x.ownScore === y.ownScore && x.draw < y.draw),
      `order ${x.id} before ${y.id}`,
    );
  }
  assert.deepEqual(
    a.players.map((p) => p.points),
    [4, 2, 1, 0, 0, 0, -1, -2],
  );
  assert.equal(a.winnerId, 'p1');
  assert.equal(a.subline, "P1: 4 × P2's 2 = 8");

  // (b) total and own both tied → lower draw first.
  const allZero = computeResult(
    mk(
      { p1: 0, p2: 0, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0, p8: 0 },
      pairs,
      { p1: 8, p2: 7, p3: 6, p4: 5, p5: 4, p6: 3, p7: 2, p8: 1 },
    ),
  );
  assert.deepEqual(
    allZero.players.map((p) => p.id),
    ['p8', 'p7', 'p6', 'p5', 'p4', 'p3', 'p2', 'p1'],
  );
  assert.deepEqual(
    allZero.players.map((p) => p.points),
    [4, 2, 1, 0, 0, 0, -1, -2],
  );
  assert.equal(allZero.winnerId, 'p8');
  assert.equal(allZero.headline, 'P8 WINS GEM BLACK MARKET');
  assert.equal(allZero.subline, "P8: 0 × P7's 0 = 0");

  // (c) payoutFor for 8 and 12 players.
  assert.deepEqual(
    Array.from({ length: 8 }, (_, i) => payoutFor(i + 1, 8)),
    [4, 2, 1, 0, 0, 0, -1, -2],
  );
  assert.deepEqual(
    Array.from({ length: 12 }, (_, i) => payoutFor(i + 1, 12)),
    [4, 2, 1, 0, 0, 0, 0, 0, 0, 0, -1, -2],
  );
  assert.deepEqual(POINTS_PAYOUT, { first: 4, second: 2, third: 1, secondLast: -1, last: -2 });
  assert.equal(BOMB_BONUS, 3);

  // (d) an empty table never crashes result building.
  const empty = computeResult({ order: [], players: {}, roundScores: {}, manitto: {}, roundsTotal: 3, roundReveals: [] });
  assert.deepEqual(empty.players, []);
  assert.deepEqual(empty.points, {});
  assert.equal(empty.winnerId, null);
  assert.equal(empty.winner, 'champion');
});

// ---------------------------------------------------------------------------
// Host controls: pause / resume / endRound
// ---------------------------------------------------------------------------

test('host pause/resume follow the active clock and are rejected while waiting or idle', () => {
  const { state } = newGame({ now: 1000 });
  assert.equal(handleHostAction(state, { type: 'nope' }, 1000).ok, false, 'unknown host action');
  // Pause during bid.
  assert.equal(handleHostAction(state, { type: 'pause' }, 2000).ok, true);
  assert.deepEqual(state.timer, { endsAt: null, remainingMs: 29_000, paused: true });
  assert.equal(handleHostAction(state, { type: 'pause' }, 2100).ok, false, 'already paused');
  onTimer(state, 9_999_999);
  assert.equal(state.step, 'bid', 'paused timer never fires');
  assert.equal(handleAction(state, 'p1', { type: 'bid_order', amount: 1 }, 5000).ok, true, 'players can still bid while paused');
  assert.equal(handleHostAction(state, { type: 'resume' }, 5000).ok, true);
  assert.deepEqual(state.timer, { endsAt: 5000 + 29_000, remainingMs: null, paused: false });
  assert.equal(handleHostAction(state, { type: 'resume' }, 5100).ok, false, 'not paused');

  // Pause during swap.
  const g = newSwapGame({ seed: 7 });
  hostForce(g.state, 3000); // swap turn 1; timer endsAt = 3000 + 60_000
  assert.equal(handleHostAction(g.state, { type: 'pause' }, 4000).ok, true);
  assert.equal(g.state.timer.paused, true);
  assert.equal(g.state.timer.remainingMs, 59_000);
  onTimer(g.state, 9_999_999);
  assert.equal(g.state.turnIndex, 1, 'no auto-swap while paused');
  assert.equal(handleHostAction(g.state, { type: 'resume' }, 10_000).ok, true);
  assert.equal(g.state.timer.endsAt, 10_000 + 59_000);
  onTimer(g.state, 69_000);
  assert.equal(g.state.turnIndex, 2, 'auto-swap fires after resume');

  // endRound while paused still forces the step and starts a fresh clock.
  hostForce(g.state, 70_000);
  assert.equal(g.state.timer.paused, false);

  // Idle / reveal rejection.
  const idle = newGame({ start: false, now: 1000 }).state;
  assert.equal(handleHostAction(idle, { type: 'pause' }, 1000).ok, false);
  assert.equal(handleHostAction(idle, { type: 'endRound' }, 1000).ok, false);
  assert.equal(handleHostAction(idle, { type: 'startRound' }, 1000).ok, false);
  forceSwapToReveal(g.state, 80_000);
  assert.equal(g.state.step, 'reveal');
  assert.equal(handleHostAction(g.state, { type: 'pause' }, 81_000).ok, false);
  assert.equal(handleHostAction(g.state, { type: 'resume' }, 81_000).ok, false);
});

test('host endRound: bid resolves, swap auto-swaps exactly one actor, unknown step fails', () => {
  // Swap: one force = exactly one auto swap, then the next actor is up.
  const g = newSwapGame({ seed: 7 });
  const order = g.state.turnOrder.slice();
  const a = order[0];
  const b = order[1];
  setHand(g.state, a, cardOf(8, 'bomb_-4'));
  setHand(g.state, b, cardOf(8, 'gold_4_a'));
  let swapsBefore = g.state.events.filter((e) => e.type === 'swap_made').length;
  hostForce(g.state, T + 100);
  assert.equal(g.state.events.filter((e) => e.type === 'swap_made').length, swapsBefore + 1);
  assert.equal(g.state.turnIndex, 1);
  assert.equal(g.state.hands[a].id, 'gold_4_a');
  assert.equal(g.state.hands[b].id, 'bomb_-4');
  assert.equal(g.state.ledgers[1][a].bombBonus, 3);
  const ev = g.state.events.filter((e) => e.type === 'swap_made').at(-1);
  assert.equal(ev.auto, true);
  assert.equal(ev.targetPlayerId, b);
  assert.equal(g.state.timer.endsAt, T + 100 + 60_000);

  // Forcing through both passes reveals; then endRound on reveal starts the next round.
  while (g.state.step === 'swap') hostForce(g.state, T + 200);
  assert.equal(g.state.step, 'reveal');
  const swaps = g.state.events.filter((e) => e.type === 'swap_made');
  assert.equal(swaps.length, 2 * order.length, '2N swaps per round');
  assert.ok(swaps.every((e) => e.auto === true));
  assert.equal(handleHostAction(g.state, { type: 'endRound' }, T + 300).ok, true);
  assert.equal(g.state.round, 2);
  assert.equal(g.state.step, 'swap');
});

// ---------------------------------------------------------------------------
// Bot brain
// ---------------------------------------------------------------------------

test('bot module: bids, swaps by card type, targets stay legal, describe() text, and a full bot-driven game', () => {
  assert.equal(typeof bot.actions, 'function');
  assert.equal(typeof bot.describe, 'function');

  // Null / ended / not-your-turn → no action.
  assert.deepEqual(bot.actions(null), []);
  const g = newSwapGame({ seed: 7 });

  // Bid: bids 0, occasionally 1; already-bid / non-bid steps → nothing.
  {
    const bg = newGame({ seed: 7 });
    const view = playerView(bg.state, 'p1', { phase: 'playing' });
    const zero = bot.actions(view, { rng: () => 0.9 });
    assert.deepEqual(zero, [{ type: 'bid_order', amount: 0 }]);
    const one = bot.actions(view, { rng: () => 0.01 });
    assert.deepEqual(one, [{ type: 'bid_order', amount: 1 }]);
    assert.equal(handleAction(bg.state, 'p1', zero[0], T + 1).ok, true);
    assert.deepEqual(bot.actions(playerView(bg.state, 'p1', { phase: 'playing' }), { rng: () => 0.5 }), []);
    // After the bid phase, no bid actions are proposed.
    for (const id of bg.ids.slice(1)) handleAction(bg.state, id, { type: 'bid_order', amount: 0 }, T + 2);
    assert.equal(bg.state.step, 'swap');
    const cur = bg.state.turnOrder[0];
    const acts = bot.actions(playerView(bg.state, cur, { phase: 'playing' }), { rng: () => 0.1 });
    assert.ok(acts.every((a) => a.type === 'swap'));
  }

  // Swap step (8 players): gem holders choose legal targets across many RNG draws.
  {
    const state = g.state;
    const actor = state.turnOrder[0];
    const st = structuredClone(state);
    setHand(st, actor, cardOf(8, 'silver_4_a'));
    const kinds = { player: 0, slot: 0, trash: 0 };
    const samples = 240;
    for (let i = 1; i <= samples; i++) {
      const probe = structuredClone(st);
      const view = playerView(probe, actor, { phase: 'playing' });
      assert.equal(view.you.canSwap, true);
      const out = bot.actions(view, { round: 1, rng: rngFrom(i * 97 + 3) });
      assert.equal(Array.isArray(out), true);
      assert.equal(out.length, 1);
      const action = out[0];
      assert.equal(action.type, 'swap');
      assert.ok(['player', 'slot', 'trash'].includes(action.targetKind));
      kinds[action.targetKind] += 1;
      if (action.targetKind === 'player') {
        assert.notEqual(action.targetPlayerId, actor);
        assert.ok(probe.order.includes(action.targetPlayerId));
      } else if (action.targetKind === 'slot') {
        assert.ok(Number.isInteger(action.slotIndex) && action.slotIndex >= 0 && action.slotIndex <= 2);
      }
      const res = handleAction(probe, actor, action, T + 5);
      assert.equal(res.ok, true, `bot swap rejected: ${res.error} (${JSON.stringify(action)})`);
    }
    // Roughly 70% players / 20% slots / 10% trash.
    assert.ok(kinds.player > samples * 0.55 && kinds.player < samples * 0.85, `player share ${kinds.player}/${samples}`);
    assert.ok(kinds.slot > samples * 0.1 && kinds.slot < samples * 0.32, `slot share ${kinds.slot}/${samples}`);
    assert.ok(kinds.trash > samples * 0.02 && kinds.trash < samples * 0.2, `trash share ${kinds.trash}/${samples}`);

    // Non-current actor gets no swap action.
    const other = state.turnOrder[1];
    assert.deepEqual(bot.actions(playerView(state, other, { phase: 'playing' }), { rng: rngFrom(1) }), []);
  }

  // Bomb holder: always targets another player (even when rng would pick slot/trash).
  {
    const st = structuredClone(g.state);
    const actor = st.turnOrder[0];
    setHand(st, actor, cardOf(8, 'bomb_-6'));
    for (let i = 1; i <= 40; i++) {
      const probe = structuredClone(st);
      const view = playerView(probe, actor, { phase: 'playing' });
      assert.equal(view.you.card.kind, 'bomb');
      const out = bot.actions(view, { rng: rngFrom(i * 13) });
      assert.equal(out.length, 1);
      assert.equal(out[0].targetKind, 'player');
      assert.notEqual(out[0].targetPlayerId, actor);
      assert.equal(handleAction(probe, actor, out[0], T + 6).ok, true);
    }
    // Degenerate deck where rng would have chosen slot/trash still yields a player target.
    const probe = structuredClone(st);
    const out = bot.actions(playerView(probe, actor, { phase: 'playing' }), { rng: () => 0.95 });
    assert.equal(out[0].targetKind, 'player');
    const outSlot = bot.actions(playerView(probe, actor, { phase: 'playing' }), { rng: () => 0.5 });
    assert.equal(outSlot[0].targetKind, 'player');
  }

  // Describe.
  const dview = { players: [{ id: 'p1', name: 'P1' }, { id: 'p3', name: 'P3' }] };
  assert.equal(bot.describe({ type: 'bid_order', amount: 0 }), 'bid 0 for first player');
  assert.equal(bot.describe({ type: 'swap', targetKind: 'player', targetPlayerId: 'p3' }, dview), 'swapped with P3');
  assert.equal(bot.describe({ type: 'swap', targetId: 'p3' }, dview), 'swapped with P3');
  assert.equal(bot.describe({ type: 'swap', targetKind: 'slot', slotIndex: 0 }, dview), 'swapped with buyer slot 1');
  assert.equal(bot.describe({ type: 'swap', targetKind: 'slot', slotIndex: 2 }, dview), 'swapped with buyer slot 3');
  assert.equal(bot.describe({ type: 'swap', targetKind: 'trash' }, dview), 'swapped with the trash');

  // Reveal step: no player action.
  forceSwapToReveal(g.state, T + 9000);
  assert.equal(g.state.step, 'reveal');
  for (const id of g.ids) {
    assert.deepEqual(bot.actions(playerView(g.state, id, { phase: 'playing' }), { rng: rngFrom(2) }), []);
  }
});

test('full 3-round simulated game driven only by bot playerViews runs to ended with a consistent result', () => {
  const { state, ids } = newGame({ n: 8, seed: 42, now: T });
  const rng = rngFrom(2026);
  let hostStarts = 0;
  let revealedRounds = 0;
  let guard = 0;
  const actionLog = [];

  while (!state.ended && guard < 2000) {
    guard += 1;
    const now = T + guard * 25;
    if (state.step === 'bid') {
      // Every bot bids through the same private view + handleAction path as a phone.
      for (const id of ids) {
        const view = playerView(state, id, { phase: 'playing', now });
        assert.ok(!liveJsonHasSecret(view));
        const actions = bot.actions(view, { round: state.round, rng });
        for (const action of actions) {
          const res = handleAction(state, id, action, now);
          if (res.ok) {
            actionLog.push({ id, action, text: bot.describe(action, view) });
            break;
          }
        }
      }
      assert.equal(state.step, 'swap', 'all bots bid → the bid resolves and round 1 is dealt');
      continue;
    }
    if (state.step === 'reveal') {
      const pub = publicView(state, { phase: 'playing', now });
      assert.equal(pub.phase, 'playing');
      assert.equal(pub.awaitingNextRound, true);
      assert.equal(pub.awaitingRound, state.round + 1);
      assert.equal(pub.nextRound, state.round + 1);
      assert.equal(pub.roundReveal.round, state.round);
      assert.equal(pub.roundReveal.scores.length, ids.length);
      assert.equal(pub.roundReveal.hands.length, ids.length);
      assert.ok(pub.roundReveal.scores.every((s) => Number.isInteger(s.roundScore)));
      // Every row's ownTotal = previous ownTotal + this roundScore.
      for (const s of pub.roundReveal.scores) {
        const prev = state.roundScores[state.round - 1]?.[s.playerId]?.ownTotal || 0;
        assert.equal(s.ownTotal, prev + s.roundScore, `ownTotal chain ${s.playerId}`);
      }
      assert.ok(!liveJsonHasSecret(pub), 'no manitto at reveal');
      revealedRounds += 1;
      const res = handleHostAction(state, { type: 'startRound' }, now);
      assert.equal(res.ok, true, res.error);
      hostStarts += 1;
      continue;
    }
    assert.equal(state.step, 'swap');
    const actor = publicView(state, { phase: 'playing', now }).currentPlayerId;
    assert.ok(actor, 'a current actor exists during swap');
    let acted = false;
    for (const id of ids) {
      const view = playerView(state, id, { phase: 'playing', now });
      assert.ok(!liveJsonHasSecret(view));
      const actions = bot.actions(view, { round: state.round, rng });
      for (const action of actions) {
        if (id !== actor) {
          // Only the current actor's candidate should be accepted; others must fail.
          const probe = structuredClone(state);
          assert.equal(handleAction(probe, id, action, now).ok, false);
          continue;
        }
        const res = handleAction(state, id, action, now);
        if (res.ok) {
          actionLog.push({ id, action, text: bot.describe(action, view) });
          acted = true;
          break;
        }
      }
      if (acted) break;
    }
    assert.equal(acted, true, `some bot action must land at step ${state.step} round ${state.round}`);
    // Every bot describe() call yields a non-empty line.
    assert.ok(actionLog.every((a) => typeof a.text === 'string' && a.text.length > 0));
  }

  assert.ok(guard < 2000, 'game finished within guard');
  assert.equal(state.ended, true);
  assert.equal(state.round, 3);
  assert.equal(revealedRounds, 2, 'non-final reveals wait for the host; the final reveal ends the game directly');
  assert.equal(hostStarts, 2, 'host starts rounds 2 and 3 (round 3 ends automatically)');
  assert.equal(state.roundReveals.length, 3);
  assert.equal(actionLog.filter((a) => a.action.type === 'bid_order').length, 8, 'everyone bid once');
  assert.equal(actionLog.filter((a) => a.action.type === 'swap').length, 3 * 2 * 8, '3 rounds × 2 passes × 8 players');
  assert.ok(actionLog.every((a) => a.action.type === 'bid_order' || a.action.type === 'swap'), 'bots never peek');

  const res = state.result;
  assert.ok(res);
  assert.equal(res.winner, 'champion');
  assert.equal(res.reason, 'completed');
  assert.equal(res.round, 3);
  assert.equal(res.roundsTotal, 3);
  assert.equal(res.players.length, 8);
  assert.equal(res.roundReveals.length, 3);
  assert.equal(res.manitto.length, 8);
  assert.equal(res.headline, `${res.players[0].name.toUpperCase()} WINS GEM BLACK MARKET`);
  assert.equal(res.subline, `${res.players[0].name}: ${res.players[0].ownScore} × ${res.players[0].partnerName}'s ${res.players[0].partnerScore} = ${res.players[0].total}`);
  assert.equal(res.winnerId, res.players[0].id);
  assert.equal(res.winnerName, res.players[0].name);
  assert.deepEqual(res.players.map((p) => p.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.deepEqual(res.players.map((p) => p.points), [4, 2, 1, 0, 0, 0, -1, -2]);
  assert.deepEqual(Object.keys(res.points).sort(), [...ids].sort());
  for (const row of res.players) {
    const partner = res.players.find((p) => p.id === row.partnerId);
    assert.equal(row.partnerName, partner.name);
    assert.equal(row.partnerScore, partner.ownScore, 'partner score = partner own total');
    assert.equal(row.total, row.ownScore * row.partnerScore, 'total = own × partner');
    assert.equal(
      row.ownScore,
      row.roundScores.reduce((s, rs) => s + rs.score, 0),
      'own = sum of round scores',
    );
    assert.equal(res.points[row.id], row.points);
    assert.equal(row.team, row.rank === 1 ? 'champion' : null);
    for (let r = 1; r <= 3; r++) {
      const stored = state.roundScores[r][row.id];
      assert.equal(stored.ownTotal, row.roundScores[r - 1].score + (r > 1 ? state.roundScores[r - 1][row.id].ownTotal : 0));
    }
  }
  // Sorting comparator: total desc → ownScore desc → lower draw.
  for (let i = 1; i < res.players.length; i++) {
    const a = res.players[i - 1];
    const b = res.players[i];
    assert.ok(
      a.total > b.total ||
        (a.total === b.total && a.ownScore > b.ownScore) ||
        (a.total === b.total && a.ownScore === b.ownScore && a.draw < b.draw),
      `rank order ${a.name} before ${b.name}`,
    );
  }
  // Result manitto matches the state map and is a single cycle with no self-links.
  for (const m of res.manitto) {
    assert.equal(state.manitto[m.fromId], m.toId);
    assert.equal(m.fromName, state.players[m.fromId].name);
    assert.equal(m.toName, state.players[m.toId].name);
    assert.notEqual(m.fromId, m.toId);
  }
  const seen = new Set();
  let cur = ids[0];
  for (let i = 0; i < ids.length; i++) {
    seen.add(cur);
    cur = state.manitto[cur];
  }
  assert.equal(cur, ids[0]);
  assert.equal(seen.size, ids.length);

  // Ended views.
  const pub = publicView(state, { phase: 'ended' });
  assert.equal(pub.phase, 'ended');
  assert.equal(pub.ended, true);
  assert.equal(pub.result, res);
  assert.equal(pub.roundReveal.round, 3);
  assert.equal(pub.events.at(-1).type, 'game_over');
  for (const id of ids) {
    const v = playerView(state, id, { phase: 'ended' });
    assert.equal(v.phase, 'ended');
    assert.equal(v.result, res);
    assert.equal(v.you.canSwap, false);
    assert.equal(v.you.canPeek, false);
    assert.ok(Array.isArray(v.notices));
  }
  // Once ended, the public view's result carries the manitto reveal.
  assert.ok(JSON.stringify(publicView(state, { phase: 'ended' })).includes('"manitto"'));
});

test('larger tables (9, 10 and 12 players): deck scales to N+4 and full games settle with N payouts', () => {
  for (const n of [9, 10, 12]) {
    const g = newSwapGame({ n, seed: 100 + n });
    const { state, ids } = g;
    assert.equal(ids.length, n);
    // Round 1 deal: n hands + 3 buyers + 1 trash = N+4 unique cards from buildDeck(n).
    const dealt = [...state.turnOrder.map((id) => state.hands[id]), ...state.buyersSlot, state.trash];
    assert.equal(dealt.length, n + 4);
    assert.equal(new Set(dealt.map((c) => c.id)).size, n + 4);
    assert.deepEqual(
      dealt.map((c) => c.id).sort(),
      buildDeck(n).map((c) => c.id).sort(),
    );
    assert.equal(dealt.filter((c) => c.kind === 'gem').length, n + 2);
    assert.equal(dealt.filter((c) => c.kind === 'bomb').length, 2);
    assert.equal(state.turnOrder.length, n);
    // Drive the whole game through host force-resolves.
    for (let r = 1; r <= 3; r++) {
      assert.equal(state.round, r);
      forceSwapToReveal(state, T + r * 1000);
      const rr = state.roundReveals.at(-1);
      assert.equal(rr.round, r);
      assert.equal(rr.scores.length, n);
      assert.equal(rr.hands.length, n);
      assert.equal(rr.finalRound, r === 3);
      // 2 passes × n swaps per round.
      assert.equal(state.events.filter((e) => e.type === 'swap_made').length, r * 2 * n);
      if (r < 3) assert.equal(handleHostAction(state, { type: 'startRound' }, T + r * 1000 + 500).ok, true);
    }
    const res = state.result;
    assert.equal(state.ended, true);
    assert.equal(res.players.length, n);
    assert.equal(res.manitto.length, n);
    assert.equal(res.roundReveals.length, 3);
    assert.deepEqual(
      res.players.map((p) => p.points),
      [4, 2, 1, ...Array(n - 5).fill(0), -1, -2],
    );
    assert.equal(res.players[0].team, 'champion');
    assert.ok(res.players.slice(1).every((p) => p.team === null));
    assert.equal(res.points[res.winnerId], 4);
    assert.equal(res.points[res.players.at(-1).id], -2);
    assert.equal(res.headline, `${res.winnerName.toUpperCase()} WINS GEM BLACK MARKET`);
    for (const row of res.players) {
      assert.equal(row.total, row.ownScore * row.partnerScore || 0);
      assert.equal(row.roundScores.length, 3);
    }
  }
});

// ---------------------------------------------------------------------------
// excludePlayer
// ---------------------------------------------------------------------------

test('excludePlayer during the bid: bids removed, resolves when everyone remaining has submitted', () => {
  // (a) The only non-bidder is removed → the rest have bid → resolves immediately.
  {
    const { state } = newGame({ seed: 7, now: 1000 });
    bidsToExcept(state, { p1: 5, p2: 2, p3: 1, p4: 0, p5: 0, p6: 0, p7: 0 }, 1100);
    assert.equal(state.step, 'bid');
    assert.equal(publicView(state, { phase: 'playing' }).bid.totalPlayers, 8);
    const res = excludePlayer(state, 'p8', 1200);
    assert.equal(res.ok, true);
    assert.equal(state.players.p8, undefined);
    assert.equal(state.order.includes('p8'), false);
    assert.equal(state.order.length, 7);
    assert.equal(state.bids.p8, undefined);
    assert.equal(state.excluded.p8.round, 1);
    // Everyone left had submitted → resolved with P1 as winner.
    assert.equal(state.step, 'swap');
    assert.equal(state.firstPlayerId, 'p1');
    assert.equal(state.bidResult.amount, 5);
    assert.equal(state.turnOrder.length, 7);
    assert.equal(state.turnOrder.includes('p8'), false);
    assert.equal(state.ledgers[1].p8, undefined);
    assert.equal(state.ledgers[1].p1.bidCost, 5);
    assert.equal(publicView(state, { phase: 'playing' }).turnTotal, 7);
    // Round can still be completed and revealed without the excluded player.
    forceSwapToReveal(state, 1300);
    const reveal = state.roundReveal;
    assert.equal(reveal.hands.length, 7);
    assert.equal(reveal.scores.length, 7);
    assert.ok(reveal.hands.every((h) => h.playerId !== 'p8'));
    assert.equal(playerView(state, 'p8', { phase: 'playing' }), null);
  }

  // (b) Removing a non-bidder while other non-bidders remain keeps the bid open with the smaller table.
  {
    const { state } = newGame({ seed: 7, now: 1000 });
    assert.equal(handleAction(state, 'p1', { type: 'bid_order', amount: 3 }, 1100).ok, true);
    assert.equal(handleAction(state, 'p2', { type: 'bid_order', amount: 1 }, 1100).ok, true);
    assert.equal(excludePlayer(state, 'p3', 1200).ok, true);
    assert.equal(state.step, 'bid');
    assert.equal(state.order.length, 7);
    const pub = publicView(state, { phase: 'playing' });
    assert.equal(pub.bid.submittedCount, 2);
    assert.equal(pub.bid.totalPlayers, 7);
    assert.equal(pub.players.length, 7);
    assert.equal(pub.host.roster.length, 7);
    // Timer expiry resolves with missing bids = 0 among the 7 remaining.
    onTimer(state, state.timer.endsAt);
    assert.equal(state.step, 'swap');
    assert.equal(state.firstPlayerId, 'p1');
    assert.equal(state.bidResult.amount, 3);
    assert.equal(state.turnOrder.length, 7);
    assert.equal(state.bids.p3, undefined);
  }

  // (c) Removing the top bidder after they bid lets the next-highest remaining bid win.
  {
    const { state } = newGame({ seed: 7, now: 1000 });
    bidsToExcept(state, { p1: 9, p2: 2, p3: 0, p4: 0, p5: 0, p6: 0, p7: 0 }, 1100);
    // p8 hasn't bid yet; p1 (9) is the leader.
    assert.equal(excludePlayer(state, 'p1', 1200).ok, true);
    assert.equal(state.step, 'bid', 'p8 still owes a bid');
    assert.equal(state.bids.p1, undefined);
    assert.equal(handleAction(state, 'p8', { type: 'bid_order', amount: 1 }, 1300).ok, true);
    assert.equal(state.step, 'swap');
    assert.equal(state.firstPlayerId, 'p2');
    assert.equal(state.bidResult.amount, 2);
    assert.equal(state.ledgers[1].p2.bidCost, 2);
    assert.equal(state.ledgers[1].p1, undefined);
  }

  // (d) Unknown / already-excluded players are a no-op; excluding in idle marks the player.
  {
    const { state } = newGame({ seed: 7, now: 1000, start: false });
    assert.equal(excludePlayer(state, 'ghost', 1000).ok, true);
    assert.equal(excludePlayer(state, 'p2', 1000).ok, true);
    assert.equal(state.players.p2, undefined);
    assert.equal(state.order.length, 7);
    assert.equal(state.step, 'idle');
    assert.equal(excludePlayer(state, 'p2', 1001).ok, true);
    assert.equal(state.order.length, 7);
  }
});

// helper used by the bid-exclusion tests: everyone except `skip` submits a bid.
function bidsToExcept(state, bids, now) {
  for (const id of [...state.order]) {
    if (bids[id] === undefined) continue;
    assert.equal(handleAction(state, id, { type: 'bid_order', amount: bids[id] }, now).ok, true, `bid ${id}`);
  }
}

test('excludePlayer mid-swap: current actor stays put, the turn passes, passes flip, manitto stays a cycle', () => {
  const walkCycle = (map, ids) => {
    assert.deepEqual(Object.keys(map).sort(), [...ids].sort());
    for (const id of ids) {
      assert.notEqual(map[id], id);
      assert.ok(ids.includes(map[id]));
    }
    let cur = ids[0];
    for (let i = 0; i < ids.length; i++) cur = map[cur];
    assert.equal(cur, ids[0]);
  };

  // (a) Excluding a non-current player after the current actor keeps the actor current.
  {
    const g = newSwapGame({ seed: 7 });
    const { state } = g;
    const order = state.turnOrder.slice();
    assert.equal(excludePlayer(state, order[4], T + 1).ok, true);
    assert.equal(state.step, 'swap');
    assert.equal(state.turnIndex, 0);
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, order[0]);
    assert.equal(state.turnOrder.length, 7);
    assert.equal(state.order.length, 7);
    assert.equal(state.hands[order[4]], undefined);
    assert.equal(state.players[order[4]], undefined);
    assert.equal(state.turnOrder.includes(order[4]), false);
    assert.equal(publicView(state, { phase: 'playing' }).turnTotal, 7);
    walkCycle(state.manitto, state.order);
    // The current actor can still swap.
    const swapsBefore = state.events.filter((e) => e.type === 'swap_made').length;
    assert.equal(swapsBefore, 0);
    const v = playerView(state, order[0], { phase: 'playing' });
    const act = v.you.card.kind === 'bomb' ? { type: 'swap', targetKind: 'player', targetPlayerId: order[1] } : { type: 'swap', targetKind: 'trash' };
    assert.equal(handleAction(state, order[0], act, T + 2).ok, true);
    forceSwapToReveal(state, T + 3);
    assert.equal(state.step, 'reveal');
    assert.equal(state.roundReveal.hands.length, 7);
    assert.equal(state.roundReveal.scores.length, 7);
    // 7 players → 2 × 7 = 14 swaps in the round.
    assert.equal(state.events.filter((e) => e.type === 'swap_made').length - swapsBefore, 14);
  }

  // (b) Excluding a player BEFORE the current actor re-indexes the turn so the same actor stays current.
  {
    const { state } = newSwapGame({ seed: 7 });
    const order = state.turnOrder.slice();
    hostForce(state, T + 10); // now turnIndex 1 → actor order[1]
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, order[1]);
    assert.equal(excludePlayer(state, order[0], T + 20).ok, true);
    assert.equal(state.step, 'swap');
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, order[1]);
    assert.equal(state.turnIndex, 0, 'turn index re-based to the shortened order');
    assert.equal(state.turnOrder.length, 7);
    const v = playerView(state, order[1], { phase: 'playing' });
    assert.equal(v.you.canSwap, true);
    assert.equal(publicView(state, { phase: 'playing' }).turnIndex, 0);
    assert.equal(state.turnOrder[0], order[1]);
    walkCycle(state.manitto, state.order);
  }

  // (c) Excluding the CURRENT actor passes the turn to the next actor in the pass order.
  {
    const { state } = newSwapGame({ seed: 7 });
    const order = state.turnOrder.slice();
    assert.equal(excludePlayer(state, order[0], T + 10).ok, true);
    assert.equal(state.step, 'swap');
    assert.equal(state.turnOrder.length, 7);
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, order[1]);
    assert.equal(state.turnIndex, 0);
    const lastTurn = state.events.at(-1);
    assert.equal(lastTurn.type, 'turn_started');
    assert.equal(lastTurn.playerId, order[1]);
    assert.equal(lastTurn.turnIndex, 0);
    assert.equal(lastTurn.pass, 'cw');
    assert.equal(state.timer.endsAt, T + 10 + 60_000, 'next actor gets a fresh clock');
    // turn_started events so far: the deal's first actor, then the replacement actor (same turnIndex 0).
    const started = state.events.filter((e) => e.type === 'turn_started').map((e) => e.playerId);
    assert.deepEqual(started, [order[0], order[1]]);
    // And the next actor can actually swap; the excluded actor cannot.
    assert.equal(handleAction(state, order[0], { type: 'swap', targetKind: 'trash' }, T + 11).ok, false);
    const v = playerView(state, order[1], { phase: 'playing' });
    const act = v.you.card.kind === 'bomb' ? { type: 'swap', targetKind: 'player', targetPlayerId: order[2] } : { type: 'swap', targetKind: 'trash' };
    assert.equal(handleAction(state, order[1], act, T + 12).ok, true);
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, order[2]);
    walkCycle(state.manitto, state.order);
  }

  // (d) Excluding the current actor on the LAST turn of the cw pass flips to the reverse pass.
  {
    const { state } = newSwapGame({ seed: 7 });
    const order = state.turnOrder.slice();
    for (let i = 0; i < order.length - 1; i++) hostForce(state, T + 20 + i);
    assert.equal(state.pass, 'cw');
    assert.equal(state.turnIndex, order.length - 1);
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, order.at(-1));
    assert.equal(excludePlayer(state, order.at(-1), T + 40).ok, true);
    assert.equal(state.step, 'swap');
    assert.equal(state.pass, 'ccw', 'cw pass ended with the removed actor → reverse pass begins');
    assert.equal(state.turnIndex, 0);
    const newOrder = state.turnOrder; // order without the last element
    assert.equal(newOrder.length, 7);
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, newOrder.at(-1), 'reverse pass starts from the new last actor');
    assert.equal(state.events.filter((e) => e.type === 'pass_changed').length, 1);
    assert.equal(state.events.at(-1).type, 'turn_started');
    assert.equal(state.events.at(-1).pass, 'ccw');
    // Finish the round: 7 reverse turns → reveal with 7 players.
    forceSwapToReveal(state, T + 50);
    assert.equal(state.step, 'reveal');
    assert.equal(state.roundReveal.hands.length, 7);
    assert.equal(state.roundReveal.scores.length, 7);
    assert.ok(!state.roundReveal.hands.some((h) => h.playerId === order.at(-1)));
    walkCycle(state.manitto, state.order);
  }

  // (e) Excluding the current actor on the LAST turn of the reverse pass resolves the reveal.
  {
    const { state } = newSwapGame({ seed: 7 });
    const order = state.turnOrder.slice();
    for (let i = 0; i < 2 * order.length - 1; i++) hostForce(state, T + 60 + i);
    assert.equal(state.pass, 'ccw');
    assert.equal(state.turnIndex, order.length - 1);
    assert.equal(publicView(state, { phase: 'playing' }).currentPlayerId, order[0], 'first player is last in the reverse pass');
    assert.equal(excludePlayer(state, order[0], T + 500).ok, true);
    assert.equal(state.step, 'reveal');
    assert.equal(state.round, 1);
    assert.equal(state.awaitingNextRound, true);
    assert.equal(state.awaitingRound, 2);
    assert.equal(state.roundReveal.hands.length, 7);
    assert.equal(state.roundReveal.scores.length, 7);
    assert.ok(!state.roundReveal.hands.some((h) => h.playerId === order[0]));
    assert.ok(!state.roundReveal.scores.some((s) => s.playerId === order[0]));
    // Next-first no longer points at the excluded player and is one of the remaining players.
    assert.notEqual(state.roundReveal.nextFirstPlayerId, order[0]);
    assert.ok(state.order.includes(state.roundReveal.nextFirstPlayerId));
    assert.equal(state.pendingFirstPlayerId, state.roundReveal.nextFirstPlayerId);
    assert.equal(state.roundReveals.at(-1).nextFirstPlayerId, state.roundReveal.nextFirstPlayerId);
    walkCycle(state.manitto, state.order);
    // Starting round 2 works and leads with the re-derived player.
    assert.equal(handleHostAction(state, { type: 'startRound' }, T + 500 + 10).ok, true);
    assert.equal(state.round, 2);
    assert.equal(state.turnOrder.length, 7);
    assert.equal(state.firstPlayerId, state.roundReveals.at(-1).nextFirstPlayerId);
    assert.equal(state.turnOrder[0], state.firstPlayerId);
  }
});

test('excludePlayer during a reveal removes the row and re-derives the next leader if needed; empty table ends safely', () => {
  // Reveal with nextFirstPlayerId = p1 (via the bid leader holding −6); exclude p1 → next leader re-derived from surviving hands.
  // A 2-round game so the shrunken round 2 is the final round.
  {
    const g = newSwapGame({ seed: 7, options: { rounds: 2 }, bids: { p1: 4 } });
    const { state } = g;
    assert.equal(state.firstPlayerId, 'p1');
    const reveal = forceFinalDeal(state, {
      hands: {
        p1: 'bomb_-6',
        p2: 'silver_4_a',
        p3: 'gold_5_a',
        p4: 'copper_2_a',
        p5: 'bomb_-4',
        p6: 'copper_1_a',
        p7: 'diamond_5_a',
        p8: 'diamond_6_a',
      },
      buyers: ['silver_2_a', 'silver_3_a', 'gold_4_a'],
      trash: 'copper_2_b',
    });
    assert.equal(reveal.nextFirstPlayerId, 'p1');
    assert.equal(reveal.nextFirstReason, 'minus6');
    // p2 is not the next leader → simple row removal.
    const res2 = excludePlayer(state, 'p2', T + 400);
    assert.equal(res2.ok, true);
    assert.equal(state.roundReveal.scores.length, 7);
    assert.equal(state.roundReveal.hands.length, 7);
    assert.deepEqual(state.roundReveal.scores.map((s) => s.playerId).sort(), ['p1', 'p3', 'p4', 'p5', 'p6', 'p7', 'p8']);
    assert.equal(state.roundReveal.nextFirstPlayerId, 'p1', 'next leader unchanged when someone else leaves');
    assert.equal(state.pendingFirstPlayerId, 'p1');
    assert.equal(state.roundReveals.at(-1).scores.length, 7);
    // Now exclude the next leader p1 → the −4 holder (p5) becomes next leader.
    const res1 = excludePlayer(state, 'p1', T + 410);
    assert.equal(res1.ok, true);
    assert.equal(state.roundReveal.scores.length, 6);
    assert.equal(state.roundReveal.nextFirstPlayerId, 'p5');
    assert.equal(state.roundReveal.nextFirstPlayerName, 'P5');
    assert.equal(state.roundReveal.nextFirstReason, 'minus4');
    assert.equal(state.pendingFirstPlayerId, 'p5');
    assert.equal(state.pendingFirstReason, 'minus4');
    assert.equal(state.roundReveals.at(-1).nextFirstPlayerId, 'p5');
    // round scores rows are pruned too.
    assert.equal(state.roundScores[1].p1, undefined);
    assert.equal(state.roundScores[1].p2, undefined);
    // Round 2 starts with p5 leading and 6 players.
    assert.equal(handleHostAction(state, { type: 'startRound' }, T + 420).ok, true);
    assert.equal(state.round, 2);
    assert.equal(state.order.length, 6);
    assert.equal(state.turnOrder.length, 6);
    assert.equal(state.firstPlayerId, 'p5');
    assert.equal(state.firstPlayerReason, 'minus4');
    assert.equal(state.turnOrder[0], 'p5');
    for (const id of state.order) assert.ok(state.hands[id] && state.hands[id].id);
    // Keep the manitto a cycle over the six remaining players.
    const keys = Object.keys(state.manitto).sort();
    assert.deepEqual(keys, [...state.order].sort());
    for (const id of state.order) assert.ok(state.order.includes(state.manitto[id]) && state.manitto[id] !== id);
    // The shrunken table still finishes to a valid result.
    forceSwapToReveal(state, T + 430);
    assert.equal(state.ended, true);
    assert.equal(state.result.players.length, 6);
    assert.equal(state.result.roundReveals.length, 2);
    assert.deepEqual(state.result.players.map((p) => p.points), [4, 2, 1, 0, -1, -2]);
  }

  // Next leader re-derivation to 'previous' when no bombs remain held.
  {
    const { state } = newSwapGame({ seed: 7, bids: { p1: 4 } });
    const reveal = forceFinalDeal(state, {
      hands: {
        p1: 'bomb_-6',
        p2: 'silver_4_a',
        p3: 'gold_5_a',
        p4: 'copper_2_a',
        p5: 'copper_1_a',
        p6: 'silver_3_a',
        p7: 'diamond_5_a',
        p8: 'diamond_6_a',
      },
      buyers: ['bomb_-4', 'silver_2_a', 'gold_4_a'],
      trash: 'copper_2_b',
    });
    assert.equal(reveal.nextFirstPlayerId, 'p1');
    assert.equal(reveal.nextFirstReason, 'minus6');
    assert.equal(excludePlayer(state, 'p1', T + 450).ok, true);
    // No bombs remain held → 'previous' fallback; the excluded first player is replaced by the next leader in turn order.
    assert.equal(state.roundReveal.nextFirstReason, 'previous');
    assert.equal(state.roundReveal.nextFirstPlayerId, state.firstPlayerId);
    assert.equal(state.firstPlayerId, state.turnOrder[0]);
    assert.equal(state.pendingFirstPlayerId, state.roundReveal.nextFirstPlayerId);
    assert.equal(state.roundReveals.at(-1).nextFirstPlayerId, state.roundReveal.nextFirstPlayerId);
    assert.equal(handleHostAction(state, { type: 'startRound' }, T + 460).ok, true);
    assert.equal(state.turnOrder[0], state.roundReveals.at(-1).nextFirstPlayerId);
    assert.equal(state.firstPlayerId, state.turnOrder[0]);
  }

  // Excluding everyone ends the game gracefully (no crash, empty result).
  {
    const { state, ids } = newGame({ seed: 7, now: 1000, start: false });
    for (const id of ids.slice(0, -1)) {
      assert.equal(excludePlayer(state, id, 1100).ok, true);
      assert.equal(state.ended, false);
    }
    assert.equal(state.order.length, 1);
    assert.equal(excludePlayer(state, ids.at(-1), 1200).ok, true);
    assert.equal(state.ended, true);
    assert.equal(state.order.length, 0);
    assert.equal(state.step, 'ended');
    assert.deepEqual(state.result.players, []);
    assert.deepEqual(state.result.points, {});
    assert.equal(state.result.winnerId, null);
    assert.equal(state.result.roundsTotal, 3);
    assert.equal(state.events.at(-1).type, 'game_over');
    assert.equal(publicView(state, { phase: 'ended' }).phase, 'ended');
    assert.equal(handleHostAction(state, { type: 'endRound' }, 1300).ok, false);
    assert.equal(excludePlayer(state, ids.at(-1), 1300).ok, false, 'ended game rejects exclusion');
  }

  // Mid-swap exclusion down to an empty table ends cleanly too.
  {
    const { state } = newSwapGame({ seed: 7 });
    const ids = state.order.slice();
    for (const id of ids) {
      assert.equal(excludePlayer(state, id, T + 700).ok, true);
    }
    assert.equal(state.ended, true);
    assert.equal(state.result.players.length, 0);
    assert.equal(state.events.at(-1).type, 'game_over');
  }
});

// ---------------------------------------------------------------------------
// describePlayerAction
// ---------------------------------------------------------------------------

test('describePlayerAction: bid, swap (player/slot/trash) and peek lines never leak cards', () => {
  const { state, ids } = newSwapGame({ seed: 7 });
  const actor = state.turnOrder[0];
  const target = state.turnOrder[2];

  assert.equal(describePlayerAction(state, 'ghost', { type: 'bid_order', amount: 1 }), null);
  assert.equal(describePlayerAction(state, actor, null), null);

  const b = describePlayerAction(state, actor, { type: 'bid_order', amount: 4 });
  assert.deepEqual(b, { kind: 'bid', text: 'bid 4 points to lead first' });
  assert.deepEqual(describePlayerAction(state, actor, { type: 'bid_order', amount: 0 }), {
    kind: 'bid',
    text: 'bid 0 points to lead first',
  });

  // Swap lines (not yet performed — descriptions come from the action payload + names).
  assert.deepEqual(describePlayerAction(state, actor, { type: 'swap', targetKind: 'player', targetPlayerId: target }), {
    kind: 'swap',
    text: `swapped with ${state.players[target].name}`,
  });
  assert.deepEqual(describePlayerAction(state, actor, { type: 'swap', targetId: target }), {
    kind: 'swap',
    text: `swapped with ${state.players[target].name}`,
  });
  assert.deepEqual(describePlayerAction(state, actor, { type: 'swap', targetKind: 'player', targetId: target }), {
    kind: 'swap',
    text: `swapped with ${state.players[target].name}`,
  });
  assert.deepEqual(describePlayerAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 0 }), {
    kind: 'swap',
    text: 'swapped with buyer slot 1',
  });
  assert.deepEqual(describePlayerAction(state, actor, { type: 'swap', targetKind: 'slot', slotIndex: 2 }), {
    kind: 'swap',
    text: 'swapped with buyer slot 3',
  });
  assert.deepEqual(describePlayerAction(state, actor, { type: 'swap', targetKind: 'trash' }), {
    kind: 'swap',
    text: 'swapped with the trash',
  });

  // Peek lines never reveal what was seen (nor even the index).
  const peekSlot = describePlayerAction(state, actor, { type: 'peek', where: 'slot', index: 2 });
  assert.deepEqual(peekSlot, { kind: 'peek', text: 'peeked at a buyer slot' });
  const slotCard = state.buyersSlot[2];
  assert.ok(!peekSlot.text.includes(slotCard.id) && !peekSlot.text.includes(slotCard.label) && !peekSlot.text.includes('3'));
  const peekTrash = describePlayerAction(state, actor, { type: 'peek', where: 'trash' });
  assert.deepEqual(peekTrash, { kind: 'peek', text: 'peeked at the trash' });
  assert.ok(!peekTrash.text.includes(state.trash.id) && !peekTrash.text.includes(state.trash.label));

  // Unknown action type fallback.
  assert.deepEqual(describePlayerAction(state, actor, { type: 'dance' }), { kind: 'action', text: 'dance' });

  // Real performed actions produce the same lines (performed by the current actor).
  const before = state.hands[target].id;
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'player', targetPlayerId: target }, T + 5).ok, true);
  const performed = describePlayerAction(state, actor, { type: 'swap', targetKind: 'player', targetPlayerId: target });
  assert.equal(performed.text, `swapped with ${state.players[target].name}`);
  // (The target now holds the actor's old card; the description never mentions cards.)
  assert.ok(!performed.text.includes(before) && !performed.text.includes(state.hands[actor].id));
  assert.equal(describePlayerAction(state, state.turnOrder[1], { type: 'peek', where: 'slot', index: 0 }).text, 'peeked at a buyer slot');
});

// ---------------------------------------------------------------------------
// hostSummary (generic host panel block)
// ---------------------------------------------------------------------------

test('hostSummary: step labels, stats, roster and translated feed across bid → swap → reveal → ended', () => {
  const { state } = newSwapGame({ seed: 7, bids: { p2: 4, p6: 2 } });
  const order = state.turnOrder.slice();
  const actor = order[0];

  // --- Swap (clockwise) ---
  let pub = publicView(state, { phase: 'playing' });
  let host = pub.host;
  assert.equal(host.stepLabel, `SWAP · CLOCKWISE · 1/8 · ${state.players[actor].name}`);
  assert.equal(typeof host.hint, 'string');
  assert.ok(host.hint.includes('clockwise'));
  assert.ok(host.hint.length > 20);
  let statMap = Object.fromEntries(host.stats.map((s) => [s.label, s.value]));
  assert.equal(statMap.Round, '1 / 3');
  assert.equal(statMap.Turn, '1 / 8');
  assert.equal(statMap.Buyers, '3 hidden');
  assert.equal(statMap.Trash, 'Hidden');
  assert.ok(host.stats.every((s) => typeof s.label === 'string' && typeof s.value === 'string'));
  assert.equal(host.roster.length, 8);
  const rosterRow = (name) => host.roster.find((r) => r.name === name);
  assert.equal(rosterRow(state.players[actor].name).right, 'SWAPPING');
  assert.ok(rosterRow(state.players[actor].name).sub.includes('on the clock'));
  assert.equal(rosterRow('P3').right, `DRAW ${state.players.p3.draw}`);
  assert.ok(rosterRow('P3').sub.includes(`Draw ${state.players.p3.draw}`));
  assert.ok(host.roster.every((r) => Number.isInteger(r.rank) && typeof r.name === 'string' && typeof r.sub === 'string' && typeof r.right === 'string'));
  assert.ok(host.feed.some((l) => l.text.includes('P2 wins the opening bid with 4 points')));
  assert.ok(host.feed.some((l) => l.text.includes('Round 1 dealt — P2 leads first (won the opening bid)')));
  assert.ok(host.feed.every((l) => typeof l.tone === 'string' && typeof l.text === 'string'));

  // No hidden card identities in the host block during the swap phase.
  const hostJson = JSON.stringify(host);
  for (const c of [...Object.values(state.hands), ...state.buyersSlot, state.trash]) {
    assert.ok(!hostJson.includes(c.id), `host leaks card id ${c.id}`);
    assert.ok(!hostJson.includes(c.label), `host leaks card label ${c.label}`);
  }
  assert.ok(!hostJson.includes('manitto') && !hostJson.includes('partnerId') && !hostJson.includes('partnerName'));

  // Swap + peek + bomb bonus feed lines (and no peek card leaks).
  setHand(state, actor, cardOf(8, 'bomb_-6'));
  setHand(state, order[1], cardOf(8, 'gold_4_a'));
  assert.equal(handleAction(state, actor, { type: 'swap', targetKind: 'player', targetPlayerId: order[1] }, T + 20).ok, true);
  const peekCard = state.buyersSlot[0];
  assert.equal(handleAction(state, order[2], { type: 'peek', where: 'slot', index: 0 }, T + 21).ok, true);
  pub = publicView(state, { phase: 'playing' });
  host = pub.host;
  assert.ok(host.feed.some((l) => l.text === `${state.players[actor].name} swapped with ${state.players[order[1]].name}`));
  assert.ok(host.feed.some((l) => l.text.includes('got rid of a bomb — +3 points')));
  assert.ok(host.feed.some((l) => l.text === `${state.players[order[2]].name} peeked (1 point)`));
  assert.ok(!JSON.stringify(host).includes(peekCard.id), 'host feed never shows the peeked card');
  assert.equal(host.stepLabel, `SWAP · CLOCKWISE · 2/8 · ${state.players[order[1]].name}`);

  // --- Reverse pass label ---
  // One manual swap + 7 forced swaps finish the clockwise pass.
  for (let i = 0; i < order.length - 1; i++) hostForce(state, T + 30 + i);
  pub = publicView(state, { phase: 'playing' });
  assert.equal(pub.pass, 'ccw');
  assert.equal(pub.turnIndex, 0);
  assert.equal(pub.host.stepLabel, `SWAP · REVERSE PASS · 1/8 · ${state.players[order.at(-1)].name}`);
  assert.ok(pub.host.hint.includes('reverse'));

  // --- Reveal ---
  forceSwapToReveal(state, T + 200);
  pub = publicView(state, { phase: 'playing' });
  host = pub.host;
  assert.equal(host.stepLabel, 'ROUND 1 REVEAL');
  statMap = Object.fromEntries(host.stats.map((s) => [s.label, s.value]));
  assert.equal(statMap.Round, '1 / 3');
  assert.equal(statMap.Step, 'Reveal');
  assert.equal(statMap.Buyers, '3 revealed');
  assert.equal(statMap.Trash, state.trash.label);
  assert.equal(host.roster.length, 8);
  for (const r of host.roster) {
    assert.ok(r.sub.includes('Own total'), 'reveal roster shows own total');
    assert.match(r.right, /^[+-]?\d+$/, 'reveal roster shows the round score');
  }
  // Roster sorted by ownTotal desc.
  const ownTotals = host.roster.map((r) => Number(r.sub.match(/Own total (-?\d+)/)[1]));
  assert.deepEqual(ownTotals, [...ownTotals].sort((a, b) => b - a));
  assert.ok(host.feed.some((l) => l.text.includes('Round 1 revealed') && l.text.includes('buyers:')));
  assert.ok(host.feed.some((l) => l.text.includes('leads next')));
  // The feed may now show round results (revealed), but the host block carries no manitto.
  assert.ok(!JSON.stringify(host).includes('manitto') && !JSON.stringify(host).includes('partnerId'));

  // --- Ended ---
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 210).ok, true);
  forceSwapToReveal(state, T + 220);
  assert.equal(handleHostAction(state, { type: 'startRound' }, T + 230).ok, true);
  forceSwapToReveal(state, T + 240);
  assert.equal(state.ended, true);
  pub = publicView(state, { phase: 'ended' });
  host = pub.host;
  assert.equal(host.stepLabel, 'GAME OVER');
  statMap = Object.fromEntries(host.stats.map((s) => [s.label, s.value]));
  assert.equal(statMap.Round, '3 / 3');
  assert.equal(statMap.Step, 'Game over');
  assert.equal(statMap.Buyers, '3 revealed');
  assert.equal(statMap.Trash, state.trash.label);
  assert.equal(host.roster.length, 8);
  assert.ok(host.feed.some((l) => l.text.startsWith('Game over — ') && l.text.includes('WINS GEM BLACK MARKET')));
  assert.ok(host.feed.some((l) => l.text.includes('final round!')));
  // The host block never carries the manitto reveal or partner fields.
  const endedHostJson = JSON.stringify(host);
  assert.ok(!endedHostJson.includes('"manitto"') && !endedHostJson.includes('partnerId') && !endedHostJson.includes('partnerName'));
  assert.deepEqual(Object.keys(host).sort(), ['feed', 'hint', 'roster', 'stats', 'stepLabel']);
  assert.equal(host.feed.length <= 14, true);
});

test('hostSummary during bid: OPENING BID label, bid-submitted roster, hidden stats and no bid amounts', () => {
  const { state } = newGame({ seed: 7, now: 1000 });
  assert.equal(handleAction(state, 'p1', { type: 'bid_order', amount: 7 }, 1100).ok, true);
  assert.equal(handleAction(state, 'p3', { type: 'bid_order', amount: 2 }, 1100).ok, true);
  const pub = publicView(state, { phase: 'playing' });
  const host = pub.host;
  assert.equal(host.stepLabel, 'OPENING BID · 2/8');
  const statMap = Object.fromEntries(host.stats.map((s) => [s.label, s.value]));
  assert.equal(statMap.Round, '1 / 3');
  assert.equal(statMap['Bids in'], '2 / 8');
  assert.equal(statMap.Buyers, '3 hidden');
  assert.equal(statMap.Trash, 'Hidden');
  assert.equal(host.roster.length, 8);
  const r1 = host.roster.find((r) => r.name === 'P1');
  const r2 = host.roster.find((r) => r.name === 'P2');
  assert.equal(r1.right, 'BID IN');
  assert.ok(r1.sub.includes('bid submitted'));
  assert.equal(r2.right, 'WAITING');
  assert.ok(r2.sub.includes('bid pending'));
  assert.ok(r1.sub.includes(`Draw ${state.players.p1.draw}`));
  assert.ok(host.feed.some((l) => l.text.includes('Opening bid open')));
  assert.ok(host.feed.some((l) => l.text === 'P1 locked in a bid (1/8)'));
  assert.ok(host.feed.some((l) => l.text === 'P3 locked in a bid (2/8)'));
  const json = JSON.stringify(host);
  assert.ok(!json.includes('"amount"') && !json.includes('"bids"'));
  assert.ok(!json.includes('7 points') && !json.includes('2 points'));
  assert.equal(host.roster.every((r) => Number.isInteger(r.rank)), true);
  // Dealing hint is present before Round 1 starts.
  const dg = newGame({ seed: 7, start: false });
  const dh = publicView(dg.state, { phase: 'dealing' }).host;
  assert.equal(typeof dh.hint, 'string');
  assert.ok(dh.hint.length > 20);
});

// ---------------------------------------------------------------------------
// Live-view secrets sweep (publicView + every playerView, across phases)
// ---------------------------------------------------------------------------

test('no secrets leak during live play: other hands, bids, peeks, ledgers, round scores or manitto', () => {
  const { state, ids } = newSwapGame({ seed: 17, bids: { p2: 10, p4: 9 } });
  const slot0 = state.buyersSlot[0];
  const slot2 = state.buyersSlot[2];
  const trash = state.trash;
  // Two peeks by different players.
  assert.equal(handleAction(state, 'p5', { type: 'peek', where: 'slot', index: 0 }, T + 1).ok, true);
  assert.equal(handleAction(state, 'p6', { type: 'peek', where: 'slot', index: 2 }, T + 2).ok, true);
  assert.equal(handleAction(state, 'p8', { type: 'peek', where: 'trash' }, T + 3).ok, true);

  const pub = publicView(state, { phase: 'playing' });
  const pubJson = JSON.stringify(pub);
  assert.ok(!pubJson.includes('"peeks"') && !pubJson.includes('"ledger"') && !pubJson.includes('"roundScores"'));
  assert.ok(!pubJson.includes('"hands"'));
  assert.ok(!liveJsonHasSecret(pub));
  assert.ok(!pubJson.includes(slot0.id) && !pubJson.includes(slot2.id) && !pubJson.includes(trash.id));
  assert.deepEqual(pub.buyersSlot, [{ hidden: true }, { hidden: true }, { hidden: true }]);
  assert.deepEqual(pub.trash, { hidden: true });
  assert.equal(pub.roundReveal, null);
  for (const c of Object.values(state.hands)) assert.ok(!pubJson.includes(`"${c.id}"`));
  assert.ok(!pubJson.includes('"bids"'));
  assert.ok(!('winnerId' in pub.bid) || pub.bid.resolved); // resolved bid winner is public, loser amounts never
  assert.deepEqual(Object.keys(pub.bid).sort(), ['amount', 'resolved', 'submittedCount', 'totalPlayers', 'winnerId', 'winnerName']);

  for (const id of ids) {
    const v = playerView(state, id, { phase: 'playing' });
    const json = JSON.stringify(v);
    assert.ok(!liveJsonHasSecret(v), `${id} view leaks manitto/partner`);
    assert.ok(!json.includes('"bids"'), `${id} view leaks the bids map`);
    assert.ok(!json.includes('"hands"'), `${id} view leaks the hands map`);
    assert.ok(!json.includes('"ledgers"'), `${id} view leaks ledgers`);
    assert.ok(!json.includes('"roundScores":{'), `${id} view leaks roundScores map`);
    // Own card (and own peeked cards) only.
    assert.equal(v.you.card.id, state.hands[id].id);
    const ownId = state.hands[id].id;
    const ownPeeks = state.peeks[1][id] || [];
    const allowed = new Set([ownId, ...ownPeeks.map((p) => p.card.id)]);
    for (const c of [...Object.values(state.hands), state.buyersSlot, state.trash]) {
      if (allowed.has(c.id)) continue;
      assert.ok(!json.includes(`"${c.id}"`), `${id} view leaks hidden card ${c.id}`);
    }
    // Peeks: only the peeker sees their own card + private notice.
    assert.equal(v.you.peeks.length, ownPeeks.length, `${id} sees only own peeks`);
    assert.equal(v.notices.filter((n) => n.type === 'peek_result').length, ownPeeks.length);
    for (const other of ids) {
      if (other === id) continue;
      const otherPeeks = state.peeks[1][other] || [];
      for (const pk of otherPeeks) {
        assert.ok(!json.includes(`"${pk.card.id}"`), `${id} view leaks ${other}'s peeked card ${pk.card.id}`);
      }
    }
    // Bids: own bid visible; P4's losing bid (9) never appears in anyone else's view.
    // (The winning bid 10 is public through pub.bid.amount/winnerName.)
    assert.equal(v.you.bid, id === 'p2' ? 10 : id === 'p4' ? 9 : 0);
    assert.equal(v.bid.amount, 10);
    assert.equal(v.bid.winnerId, 'p2');
    if (id !== 'p4') assert.ok(!json.includes('"bid":9'), `${id} view exposes P4's losing bid`);
    // Ledger/ownTotal visible only for self and only current-round zeros/provisional values.
    assert.deepEqual(Object.keys(v.you.ledger).sort(), ['bidCost', 'bombBonus', 'peekCost']);
    assert.equal(v.you.ledger.peekCost, ownPeeks.length);
    assert.equal(v.you.ownTotal, 0, 'no completed rounds yet');
    assert.deepEqual(v.you.roundScores, []);
    assert.equal(v.result, null);
    assert.equal(v.roundReveal, null);
  }
  // P3's view must not expose P2's winner bid as their own; P2's ledger has its bidCost.
  assert.equal(playerView(state, 'p3', { phase: 'playing' }).you.ledger.bidCost, 0);
  assert.equal(playerView(state, 'p2', { phase: 'playing' }).you.ledger.bidCost, 10);
  // Peeker notices never contain another player's peek result.
  const peekNoticesOf = (id) =>
    playerView(state, id, { phase: 'playing' }).notices.filter((n) => n.type === 'peek_result');
  const v5 = peekNoticesOf('p5');
  assert.equal(v5.length, 1);
  assert.equal(v5[0].card.id, slot0.id);
  assert.equal(v5[0].where, 'slot');
  assert.equal(v5[0].index, 0);
  const v6 = peekNoticesOf('p6');
  assert.equal(v6.length, 1);
  assert.equal(v6[0].card.id, slot2.id);
  assert.equal(v6[0].index, 2);
  assert.equal(peekNoticesOf('p1').length, 0);
  const v8 = playerView(state, 'p8', { phase: 'playing' });
  assert.equal(v8.you.peeks[0].card.id, trash.id);
  assert.equal(v8.you.peeks[0].where, 'trash');
  assert.equal(peekNoticesOf('p8')[0].where, 'trash');
  // Total peeks recorded in state: 3, each costing 1 to its own player.
  assert.equal(state.ledgers[1].p5.peekCost, 1);
  assert.equal(state.ledgers[1].p6.peekCost, 1);
  assert.equal(state.ledgers[1].p8.peekCost, 1);
  assert.equal(state.ledgers[1].p1.peekCost, 0);

  // After the reveal, scores become public via roundReveal; manitto stays hidden until ended.
  forceSwapToReveal(state, T + 50);
  const pubReveal = publicView(state, { phase: 'playing' });
  assert.equal(pubReveal.roundReveal.scores.length, 8);
  assert.ok(!liveJsonHasSecret(pubReveal));
  for (const id of ids) assert.ok(!liveJsonHasSecret(playerView(state, id, { phase: 'playing' })));
});
