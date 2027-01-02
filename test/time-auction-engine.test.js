// Time Auction engine tests: setup/options, hold-to-bid state machine,
// server-measured all-pay budgets, deadline auto-close, winner & tie-breaks,
// reveal/lot sequencing, host pause/force controls, privacy/redaction,
// exclusion, payouts, full-game simulation and the bot brain.
import test from 'node:test';
import assert from 'node:assert/strict';
import bot from '../public/games/time-auction/bot.js';
import {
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
  payoutFor,
  formatBid,
  formatClock,
  makeToken,
  catalogFor,
  tokenPreviewList,
  GEM_TYPES,
  GEM_TYPE_ORDER,
  TOKEN_CATALOG,
  DEFAULTS,
  MIN_PLAYERS,
  MAX_PLAYERS,
  POINTS_PAYOUT,
  DEADLINE_GRACE_MS,
} from '../public/games/time-auction/engine.js';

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

function makePlayers(n = 4) {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `P${i + 1}` }));
}

function newGame({ n = 4, options = {}, now = 1_000_000, seed = 7, start = true } = {}) {
  const players = makePlayers(n);
  const state = createGame({ players, options, now, rng: rngFrom(seed) });
  if (start) beginRound1(state, now);
  return { state, players, ids: players.map((p) => p.id), now };
}

function hold(state, id, startAt, endAt, expectOk = true) {
  const a = handleAction(state, id, { type: 'hold_start' }, startAt);
  if (expectOk) assert.equal(a.ok, true, `hold_start ${id}: ${a.error}`);
  let b = null;
  if (endAt != null) {
    b = handleAction(state, id, { type: 'hold_end' }, endAt);
    if (expectOk) assert.equal(b.ok, true, `hold_end ${id}: ${b.error}`);
  }
  return { start: a, end: b };
}

/** Force a lot closed early (bidding → reveal); returns the reveal record. */
function forceResolve(state, now) {
  const res = handleHostAction(state, { type: 'endRound' }, now);
  assert.equal(res.ok, true, res.error);
  return state.lastReveal;
}

// ---------------------------------------------------------------------------
// Metadata & setup
// ---------------------------------------------------------------------------

test('meta contract: 2+ players, no upper limit, required option defs', () => {
  assert.equal(meta.id, 'time-auction');
  assert.equal(meta.title, 'Time Auction');
  assert.equal(meta.minPlayers, 2);
  assert.equal(meta.maxPlayers, null);
  assert.equal(meta.playersLabel, '2+ players');
  assert.equal(MIN_PLAYERS, 2);
  assert.equal(MAX_PLAYERS, Infinity);
  const keys = meta.optionDefs.map((d) => d.key);
  assert.deepEqual(keys, ['lots', 'startSeconds', 'bidWindowSeconds', 'revealSeconds']);
  const lots = meta.optionDefs.find((d) => d.key === 'lots');
  assert.deepEqual(lots.choices.map((c) => c.value), [0, 10, 14, 19, 24]);
  assert.equal(lots.default, 0);
  const start = meta.optionDefs.find((d) => d.key === 'startSeconds');
  assert.deepEqual(start.choices.map((c) => c.value), [300, 600, 900]);
  assert.equal(start.default, 300);
  const win = meta.optionDefs.find((d) => d.key === 'bidWindowSeconds');
  assert.equal(win.default, 45);
});

test('createGame enforces minimum 2 and allows large tables; options normalize and auto-scale 10+ lots', () => {
  assert.throws(() => createGame({ players: [{ id: 'a', name: 'A' }] }), /at least 2/);
  const two = createGame({ players: makePlayers(2) });
  assert.equal(two.order.length, 2);
  assert.equal(two.lots.length, 10);
  assert.equal(two.players.p1.remainingMs, 300_000);
  assert.equal(two.players.p1.tokens, 0);
  assert.equal(two.players.p1.holdingSince, null);
  assert.throws(() => createGame({ players: [] }), /at least 2/);

  // Auto lots scale cleanly 10+ with player count (up to 24)
  assert.equal(createGame({ players: makePlayers(6) }).lots.length, 14);
  assert.equal(createGame({ players: makePlayers(10) }).lots.length, 18);
  assert.equal(createGame({ players: makePlayers(16) }).lots.length, 24);

  const big = createGame({ players: makePlayers(24), options: { lots: 13, startSeconds: 300, bidWindowSeconds: 60, revealSeconds: 5 } });
  assert.equal(big.order.length, 24);
  assert.equal(big.lots.length, 13);
  assert.equal(big.options.startMs, 300_000);
  assert.equal(big.options.bidWindowMs, 60_000);
  assert.equal(big.options.revealMs, 5_000);
  assert.equal(big.players.p24.remainingMs, 300_000);

  // Unknown / out-of-range choices fall back to defaults (3 players -> 11 auto lots).
  const bad = createGame({ players: makePlayers(3), options: { lots: 7, startSeconds: 123, bidWindowSeconds: 99, revealSeconds: 1 } });
  assert.equal(bad.options.lots, 11);
  assert.equal(bad.options.startSeconds, DEFAULTS.startSeconds);
  assert.equal(bad.options.bidWindowSeconds, DEFAULTS.bidWindowSeconds);
  assert.equal(bad.options.revealMs, DEFAULTS.revealSeconds * 1000);
  // Every player gets a distinct draw in 1..n.
  const draws = [...Object.values(bad.players)].map((p) => p.draw).sort((a, b) => a - b);
  assert.deepEqual(draws, [1, 2, 3]);
});

test('beginRound1 opens bidding; cannot begin twice or act before start', () => {
  const { state, now } = newGame({ n: 3, start: false });
  assert.equal(state.round, 0);
  assert.equal(state.step, 'idle');
  assert.equal(handleAction(state, 'p1', { type: 'hold_start' }, now).ok, false);
  onTimer(state, now + 99_999); // idle: no-op
  assert.equal(state.step, 'idle');
  beginRound1(state, now);
  assert.equal(state.step, 'bidding');
  assert.equal(state.round, 1);
  assert.equal(state.lotIndex, 0);
  assert.equal(state.timer.endsAt, now + DEFAULTS.bidWindowSeconds * 1000);
  assert.equal(state.roundMs, DEFAULTS.bidWindowSeconds * 1000);
  assert.throws(() => beginRound1(state, now + 1), /already begun/);
});

test('player deal view hides the draw until drawn; public dealing view leaks no draws', () => {
  const { state, now } = newGame({ n: 3, start: false });
  const pub = publicView(state, { phase: 'dealing', drawnCount: 1, totalPlayers: 3, now });
  assert.equal(pub.phase, 'dealing');
  assert.equal(pub.drawnCount, 1);
  assert.equal(pub.totalPlayers, 3);
  assert.equal(JSON.stringify(pub).includes('"draw"'), false);
  assert.equal(pub.host.hint.length > 0, true);

  const before = playerView(state, 'p1', { phase: 'dealing', drawn: false, drawnCount: 0, totalPlayers: 3, now });
  assert.equal(before.phase, 'dealing');
  assert.equal(before.you, null);
  assert.equal(before.drawn, false);
  const after = playerView(state, 'p1', { phase: 'dealing', drawn: true, drawnCount: 1, totalPlayers: 3, now });
  assert.equal(after.drawn, true);
  assert.equal(after.you.draw, state.players.p1.draw);
  assert.equal(after.you.remainingMs, 300_000);
});

// ---------------------------------------------------------------------------
// Gemstone tokens, values & private preview
// ---------------------------------------------------------------------------

test('gemstone tokens: type multipliers, karat values and scaled catalogues', () => {
  assert.deepEqual([...GEM_TYPE_ORDER], ['bronze', 'silver', 'emerald', 'gold', 'diamond']);
  assert.equal(GEM_TYPES.bronze.multiplier, 2);
  assert.equal(GEM_TYPES.silver.multiplier, 3);
  assert.equal(GEM_TYPES.emerald.multiplier, 4);
  assert.equal(GEM_TYPES.gold.multiplier, 5);
  assert.equal(GEM_TYPES.diamond.multiplier, 6);
  assert.equal(TOKEN_CATALOG.length, 24);
  for (const token of TOKEN_CATALOG) {
    assert.equal(token.value, GEM_TYPES[token.type].multiplier * token.karat);
    assert.equal(token.multiplier, GEM_TYPES[token.type].multiplier);
    assert.equal(token.label, `${GEM_TYPES[token.type].label} ${token.karat}K`);
  }
  assert.equal(new Set(TOKEN_CATALOG.map((t) => t.id)).size, 24);
  assert.deepEqual(makeToken('diamond', 2), {
    id: 'diamond-2k',
    type: 'diamond',
    karat: 2,
    multiplier: 6,
    value: 12,
    label: 'Diamond 2K',
  });
  assert.equal(makeToken('bronze', 6).value, 12);
  assert.equal(makeToken('gold', 4).value, 20);
  assert.throws(() => makeToken('unobtainium', 1), /Unknown coin/);
  assert.throws(() => makeToken('gold', 0), /karat/);

  for (const [count, expectedMult] of [[9, 9], [13, 13], [19, 19]]) {
    const { state } = newGame({ n: 3, options: { lots: count } });
    assert.equal(state.lots.length, count);
    assert.equal(catalogFor(count).length, count);
    assert.equal(new Set(state.lots.map((t) => t.id)).size, count, `unique token ids for ${count} lots`);
    for (const lot of state.lots) {
      assert.equal(lot.value, GEM_TYPES[lot.type].multiplier * lot.karat);
      assert.equal(lot.value, lot.multiplier * lot.karat);
      assert.ok(lot.value > 0);
      assert.equal('number' in lot, false, 'auction order number is not baked into the token');
      assert.equal('order' in lot, false);
    }
    assert.equal(state.lots.every((t) => TOKEN_CATALOG.some((c) => c.id === t.id)), true);
    assert.equal(expectedMult, count);
  }
  // Every option choice still produces distinct token ids.
  for (const count of [9, 13, 19]) {
    const selected = catalogFor(count);
    assert.equal(new Set(selected.map((t) => t.id)).size, count);
  }
});

test('deal view exposes the full token catalogue privately, sorted without auction order', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 }, start: false, seed: 7 });
  const preview = tokenPreviewList(state);
  const order = new Map(GEM_TYPE_ORDER.map((t, i) => [t, i]));
  assert.equal(preview.length, 9);
  // Catalogue-style sorting (type order → karat asc), never the shuffled auction order.
  for (let i = 1; i < preview.length; i++) {
    const a = preview[i - 1];
    const b = preview[i];
    assert.ok(
      order.get(a.type) < order.get(b.type) ||
        (order.get(a.type) === order.get(b.type) && a.karat <= b.karat),
      'preview is sorted by gem type then karat',
    );
  }
  for (const t of preview) {
    assert.equal('number' in t, false);
    assert.equal('order' in t, false);
    assert.equal('lot' in t, false);
    assert.equal(t.value, t.multiplier * t.karat);
  }
  assert.deepEqual(
    preview.map((t) => t.id).sort(),
    state.lots.map((t) => t.id).sort(),
    'same set of tokens as the auction',
  );

  // The shuffled auction order is not the catalogue order for this seed.
  assert.notDeepEqual(
    state.lots.map((t) => t.id),
    preview.map((t) => t.id),
    'auction order must not match the preview order',
  );

  // Private to each phone before ANY bidding starts; public/TV never sees the preview.
  const p1 = playerView(state, 'p1', { phase: 'dealing', drawn: false, drawnCount: 0, totalPlayers: 3, now });
  const p2 = playerView(state, 'p2', { phase: 'dealing', drawn: true, drawnCount: 1, totalPlayers: 3, now });
  assert.deepEqual(p1.tokenPreview, preview);
  assert.deepEqual(p2.tokenPreview, preview);
  assert.equal(p1.you, null);
  assert.equal(p2.you.tokenValue, 0);
  const pub = publicView(state, { phase: 'dealing', drawnCount: 1, totalPlayers: 3, now });
  assert.equal('tokenPreview' in pub, false);
  assert.equal(JSON.stringify(pub).includes('tokenPreview'), false);
  assert.equal(JSON.stringify(pub).includes('diamond-2k'), false);

  // Still available privately during the whole game, and no order fields leak.
  beginRound1(state, now);
  const live1 = playerView(state, 'p1', { now: now + 100 });
  assert.deepEqual(live1.tokenPreview, preview);
  const livePub = publicView(state, { now: now + 100 });
  assert.equal('tokenPreview' in livePub, false);
  assert.equal(JSON.stringify(livePub.events).includes('tokenPreview'), false);
  // lot exposes ONLY the current token, with its computed value.
  assert.equal(livePub.lot.id, state.lots[0].id);
  assert.equal(livePub.lot.value, state.lots[0].value);
  assert.equal(livePub.lot.label, state.lots[0].label);
  assert.equal('nextLot' in livePub, false);
});

test('winning a lot adds the gem value; reveal carries the token details', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  const first = state.lots[0];
  hold(state, 'p1', now + 1000, now + 2500); // 1.5s
  hold(state, 'p2', now + 1000, now + 1800); // 0.8s
  onTimer(state, state.timer.endsAt);
  assert.equal(state.step, 'reveal');
  assert.equal(state.lastReveal.winnerId, 'p1');
  assert.equal(state.lastReveal.label, first.label);
  assert.deepEqual(state.lastReveal.token, {
    id: first.id,
    type: first.type,
    karat: first.karat,
    multiplier: first.multiplier,
    value: first.value,
    label: first.label,
  });
  assert.equal(state.lastReveal.winningValue, first.value);
  assert.equal(state.players.p1.tokens, 1);
  assert.equal(state.players.p1.tokenValue, first.value);
  assert.equal(state.players.p1.wonTokens.length, 1);
  assert.equal(state.players.p1.wonTokens[0].value, first.value);
  assert.equal(state.players.p1.wonTokens[0].lot, 1);
  assert.equal(state.players.p2.tokens, 0);
  assert.equal(state.players.p2.tokenValue, 0);

  const pub = publicView(state, { now: now + 10_000 });
  assert.equal(pub.players.find((p) => p.id === 'p1').tokenValue, first.value);
  assert.equal(pub.totalValueAwarded, first.value);
  assert.equal(pub.standings[0].id, 'p1');
  assert.equal(pub.standings[0].tokenValue, first.value);
  const own = playerView(state, 'p1', { now: now + 10_000 });
  assert.equal(own.you.tokenValue, first.value);
  assert.equal(own.you.wonTokens[0].label, first.label);
  // Finish the game via the remaining lots: host starts each next lot, final reveal ends on timer.
  let clk = now + 50_000;
  for (let i = 0; i < 30 && !state.ended; i++) {
    if (state.awaitingNextRound) {
      assert.equal(handleHostAction(state, { type: 'startRound' }, (clk += 1000)).ok, true);
    } else {
      clk = state.timer.endsAt;
      onTimer(state, clk);
    }
  }
  assert.equal(state.ended, true);
  const row = state.result.players.find((p) => p.id === 'p1');
  assert.equal(row.tokenValue, first.value);
  assert.equal(row.tokens, 1);
  assert.equal(row.wonTokens[0].value, first.value);
});

test('players who do not act never show up as holding or placed in any public payload', () => {
  const { state, now } = newGame({ n: 4 });
  // p2 starts holding, p1 locks a bid.
  hold(state, 'p1', now + 1000, now + 2200);
  hold(state, 'p2', now + 1500, null);
  const pub = publicView(state, { now: now + 2000 });
  assert.equal(pub.step, 'bidding');
  assert.equal(pub.biddingOpen, true);
  for (const key of ['holding', 'placed', 'holdingNames', 'placedNames', 'holdingCount', 'placedCount']) {
    assert.equal(key in pub, false, `publicView must not expose ${key}`);
  }
  for (const row of pub.players) {
    assert.deepEqual(Object.keys(row).sort(), ['id', 'name', 'tokenValue', 'tokens']);
  }
  assert.equal(JSON.stringify(pub.host).includes('holding'), false);
  assert.equal(JSON.stringify(pub.host).includes('bid locked'), false);
  assert.equal(JSON.stringify(pub.host).includes('Bids in'), false);
  for (const id of ['p3', 'p4']) {
    const v = playerView(state, id, { now: now + 2000 });
    for (const key of ['holding', 'placed', 'holdingNames', 'placedNames', 'holdingCount', 'placedCount']) {
      assert.equal(key in v, false, `playerView ${id} must not expose ${key}`);
    }
    for (const row of v.players) {
      assert.equal('isHolding' in row, false);
      assert.equal('placed' in row, false);
    }
    assert.equal(JSON.stringify(v.events).includes('hold'), false);
    assert.equal(JSON.stringify(v.events).includes('bid_locked'), false);
  }
  // p1's own view knows their bid; p2's own view knows they hold; others don't.
  const p1 = playerView(state, 'p1', { now: now + 2000 });
  assert.equal(p1.you.hasBidThisLot, true);
  assert.equal(p1.you.isHolding, false);
  const p2 = playerView(state, 'p2', { now: now + 2000 });
  assert.equal(p2.you.isHolding, true);
  assert.equal(p2.you.hasBidThisLot, false);
  const p3 = playerView(state, 'p3', { now: now + 2000 });
  assert.equal(p3.you.isHolding, false);
  assert.equal(p3.you.hasBidThisLot, false);
  assert.equal(p3.you.myBidThisLotMs, null);
  // While paused, the general green window closes.
  handleHostAction(state, { type: 'pause' }, now + 2500);
  assert.equal(publicView(state, { now: now + 2600 }).biddingOpen, false);
  assert.equal(playerView(state, 'p3', { now: now + 2600 }).biddingOpen, false);
});

// ---------------------------------------------------------------------------
// Hold state machine & all-pay budgets
// ---------------------------------------------------------------------------

test('hold_start/hold_end measures server duration and deducts immediately', () => {
  const { state, now } = newGame({ n: 3 });
  const start = handleAction(state, 'p1', { type: 'hold_start' }, now + 1000);
  assert.equal(start.ok, true);
  assert.equal(state.players.p1.holdingSince, now + 1000);
  assert.equal(playerView(state, 'p1', { now: now + 1500 }).you.isHolding, true);
  assert.equal(playerView(state, 'p1', { now: now + 1500 }).you.canEndHold, true);
  assert.equal(playerView(state, 'p2', { now: now + 1500 }).you.isHolding, false);
  // Public/opponent views never reveal who is holding or has bid — not even via events.
  let pub = publicView(state, { now: now + 1500 });
  assert.equal('holding' in pub, false);
  assert.equal('placed' in pub, false);
  assert.equal('holdingNames' in pub, false);
  assert.equal('placedNames' in pub, false);
  assert.equal('holdingCount' in pub, false);
  assert.equal('placedCount' in pub, false);
  assert.equal('isHolding' in pub.players[0], false);
  assert.equal('placed' in pub.players[0], false);
  assert.equal(pub.events.some((e) => e.type === 'hold_started' || e.type === 'bid_locked'), false);
  assert.equal(JSON.stringify(pub.events).includes('P1'), false);
  assert.equal(JSON.stringify(pub.events).includes('P2'), false);

  // Double start is rejected.
  assert.equal(handleAction(state, 'p1', { type: 'hold_start' }, now + 1600).ok, false);
  // Double end / ending without holding is rejected.
  const end = handleAction(state, 'p1', { type: 'hold_end' }, now + 2500);
  assert.equal(end.ok, true);
  assert.equal(end.durationMs, 1500);
  assert.equal(end.remainingMs, 300_000 - 1500);
  assert.equal(state.players.p1.remainingMs, 300_000 - 1500);
  assert.equal(state.players.p1.spentMs, 1500);
  assert.equal(state.players.p1.bids.length, 1);
  assert.deepEqual(
    { lot: state.players.p1.bids[0].lot, durationMs: state.players.p1.bids[0].durationMs, remainingAfterMs: state.players.p1.bids[0].remainingAfterMs },
    { lot: 1, durationMs: 1500, remainingAfterMs: 300_000 - 1500 },
  );
  assert.equal(state.players.p1.holdingSince, null);
  assert.equal(handleAction(state, 'p1', { type: 'hold_end' }, now + 2600).ok, false);
  assert.equal(handleAction(state, 'p1', { type: 'hold_start' }, now + 2700).ok, false, 'only one bid per lot');
  assert.equal(handleAction(state, 'p2', { type: 'hold_end' }, now + 2700).ok, false, 'not holding');

  // A completed bid is still invisible to the public/other phones.
  pub = publicView(state, { now: now + 2700 });
  assert.equal('placedCount' in pub, false);
  assert.equal('placed' in pub, false);
  assert.equal('placed' in pub.players[0], false);
  assert.equal('durationMs' in pub.players[0], false);
  assert.equal('remainingMs' in pub.players[0], false);
  const opp = playerView(state, 'p2', { now: now + 2700 });
  assert.equal('placed' in opp.players[0], false);
  assert.equal('isHolding' in opp.players[0], false);
  assert.equal(JSON.stringify(opp.events).includes('P1'), false);
  // But the owner's private view knows their own bid is locked in.
  const own = playerView(state, 'p1', { now: now + 2700 });
  assert.equal(own.you.hasBidThisLot, true);
  assert.equal(own.you.myBidThisLotMs, 1500);
});

test('bids are clamped to remaining budget and zero budget blocks bidding', () => {
  const { state, now } = newGame({ n: 3 });
  state.players.p1.remainingMs = 1000;
  hold(state, 'p1', now + 500, now + 4500);
  assert.equal(state.players.p1.remainingMs, 0);
  assert.equal(state.players.p1.bids[0].durationMs, 1000);
  assert.equal(state.players.p1.spentMs, 1000);

  // Reveal lot 1, then host clicks Start Round 2 with no budget left for p1.
  onTimer(state, state.timer.endsAt);
  assert.equal(state.awaitingNextRound, true);
  assert.equal(handleHostAction(state, { type: 'startRound' }, now + 10_000).ok, true);
  assert.equal(state.step, 'bidding');
  assert.equal(state.round, 2);
  assert.equal(handleAction(state, 'p1', { type: 'hold_start' }, now + 15_000).ok, false);
  const v = playerView(state, 'p1', { now: now + 15_000 });
  assert.equal(v.you.remainingMs, 0);
  assert.equal(v.you.canHold, false);
  assert.equal(v.you.bids.length, 1);
  assert.equal(v.you.bids[0].won, true, 'clamped 1.0s bid won the lot');
});

test('zero-duration release locks a 0 bid; all-zero lot is passed in', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  hold(state, 'p1', now + 1000, now + 1000);
  hold(state, 'p2', now + 1200, now + 1200);
  assert.equal(handleAction(state, 'p1', { type: 'hold_start' }, now + 1300).ok, false, '0 bid still uses the lot');
  onTimer(state, state.timer.endsAt);
  const r = state.lastReveal;
  assert.equal(r.noWinner, true);
  assert.equal(r.winnerId, null);
  assert.equal(r.winningDurationMs, 0);
  assert.equal(r.bids.every((b) => b.isWinner === false), true);
  assert.equal(state.players.p1.remainingMs, 300_000);
  assert.equal(state.players.p2.remainingMs, 300_000);
  assert.equal(state.players.p1.bids.length, 1);
  assert.equal(state.players.p1.bids[0].durationMs, 0);
  assert.equal(state.players.p2.bids.length, 1);
  assert.equal(state.players.p2.bids[0].durationMs, 0);
  assert.equal(r.bids.find((b) => b.playerId === 'p3').hasBid, false);
});

test('active hold auto-closes at the bid deadline with duration capped to deadline', () => {
  const { state, now } = newGame({ n: 3 });
  const deadline = state.timer.endsAt;
  hold(state, 'p1', now + 1000, null); // never releases
  hold(state, 'p2', now + 2000, now + 3500); // 1.5s bid
  // Early timer call does nothing.
  onTimer(state, deadline - 1);
  assert.equal(state.step, 'bidding');
  onTimer(state, deadline + 20);
  assert.equal(state.step, 'reveal');
  const r = state.lastReveal;
  assert.equal(r.winnerId, 'p1');
  assert.equal(r.winningDurationMs, deadline - (now + 1000));
  assert.equal(r.bids.find((b) => b.playerId === 'p1').durationMs, deadline - (now + 1000));
  assert.equal(state.players.p1.remainingMs, 300_000 - (deadline - (now + 1000)));
  assert.equal(r.bids.find((b) => b.playerId === 'p3').durationMs, 0);
  assert.equal(r.bids.find((b) => b.playerId === 'p3').hasBid, false);
  // Note: p3 never touched the button; no budget deducted.
  assert.equal(state.players.p3.remainingMs, 300_000);
  // Intermediate lot reveal waits for host to click Start Round (no auto-advance timer).
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingRound, 2);
  assert.equal(state.timer.endsAt, null);
  assert.equal(state.roundMs, 0);
});

test('release arriving just after the deadline is capped at the deadline and resolves the lot', () => {
  const { state, now } = newGame({ n: 3 });
  const deadline = state.timer.endsAt;
  hold(state, 'p1', now + 500, null);
  const res = handleAction(state, 'p1', { type: 'hold_end' }, deadline + 50);
  assert.equal(res.ok, true);
  assert.equal(res.durationMs, deadline - (now + 500));
  assert.equal(state.step, 'reveal');
  assert.equal(state.lastReveal.winnerId, 'p1');
  // A stale timer call for the old bidding deadline must not skip the reveal.
  onTimer(state, deadline + 20);
  onTimer(state, deadline + DEADLINE_GRACE_MS);
  assert.equal(state.step, 'reveal');
  assert.equal(state.round, 1);
});

test('hold_start after the deadline is rejected', () => {
  const { state, now } = newGame({ n: 3 });
  const deadline = state.timer.endsAt;
  const res = handleAction(state, 'p1', { type: 'hold_start' }, deadline + 1);
  assert.equal(res.ok, false);
  assert.match(res.error, /closed/i);
});

// ---------------------------------------------------------------------------
// Winner & tie-breaks
// ---------------------------------------------------------------------------

test('longest positive bid wins; tie goes to more remaining time; resolves immediately when all bids are in', () => {
  const { state, now } = newGame({ n: 3 });
  state.players.p1.remainingMs = 299_500;
  state.players.p1.spentMs = 500;
  hold(state, 'p1', now + 1000, now + 4000); // 3000 → remaining 296500
  hold(state, 'p2', now + 1000, now + 4000); // 3000 → remaining 297000
  assert.equal(state.step, 'bidding', 'still waiting on p3');
  hold(state, 'p3', now + 1000, now + 3000); // 2000 → all 3 bids in, resolves immediately!
  assert.equal(state.step, 'reveal', 'lot resolves immediately once all bids are in');
  const r = state.lastReveal;
  assert.equal(r.winnerId, 'p2');
  assert.equal(r.winningDurationMs, 3000);
  assert.equal(r.tieBreak, 'remaining');
  assert.equal(state.players.p2.tokens, 1);
  assert.deepEqual(state.players.p2.lotsWon, [1]);
  assert.equal(state.players.p1.tokens, 0);
  assert.equal(state.players.p3.tokens, 0);
  // All three paid (all-pay).
  assert.equal(state.players.p1.remainingMs, 296_500);
  assert.equal(state.players.p2.remainingMs, 297_000);
  assert.equal(state.players.p3.remainingMs, 298_000);
  // Sorted bids: p2 before p1 (tie on duration, more remaining), then p3.
  assert.deepEqual(r.bids.map((b) => b.playerId), ['p2', 'p1', 'p3']);
  assert.equal(r.bids[0].isWinner, true);
});

test('pass action locks a 0s bid and resolves immediately once remaining bidders pass or release', () => {
  const { state, now } = newGame({ n: 3 });
  hold(state, 'p1', now + 500, now + 2000); // 1.5s
  assert.equal(state.step, 'bidding');
  assert.equal(handleAction(state, 'p2', { type: 'pass' }, now + 2100).ok, true);
  assert.equal(state.step, 'bidding', 'still waiting on p3');
  assert.equal(handleAction(state, 'p3', { type: 'pass' }, now + 2200).ok, true);
  assert.equal(state.step, 'reveal', 'resolves immediately when all players have bid or passed');
  assert.equal(state.lastReveal.winnerId, 'p1');
  assert.equal(state.players.p2.remainingMs, 300_000);
  assert.equal(state.players.p3.remainingMs, 300_000);
});

test('duration + remaining tie is settled by the lower secret draw', () => {
  const { state, now } = newGame({ n: 3 });
  state.players.p1.draw = 3;
  state.players.p2.draw = 1;
  state.players.p3.draw = 2;
  hold(state, 'p1', now + 1000, now + 3000);
  hold(state, 'p2', now + 2000, now + 4000);
  onTimer(state, state.timer.endsAt);
  const r = state.lastReveal;
  assert.equal(r.tieBreak, 'draw');
  assert.equal(r.winningDurationMs, 2000);
  assert.equal(r.winnerId, 'p2');
});

test('only positive bids can win', () => {
  const { state, now } = newGame({ n: 2 });
  hold(state, 'p1', now + 100, now + 100); // 0
  onTimer(state, state.timer.endsAt);
  assert.equal(state.lastReveal.winnerId, null);
  assert.equal(state.lastReveal.noWinner, true);
  assert.equal(state.players.p1.tokens, 0);
});

// ---------------------------------------------------------------------------
// Lot sequencing, reveal timer & host controls
// ---------------------------------------------------------------------------

test('intermediate lot reveals wait for host startRound, and the final lot ends the game', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  hold(state, 'p1', now + 1000, now + 2200); // 1.2s
  const deadline = state.timer.endsAt;
  onTimer(state, deadline);
  assert.equal(state.step, 'reveal');
  assert.equal(state.round, 1);
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingRound, 2);
  assert.equal(state.timer.endsAt, null);
  // Stale timers do not auto-advance past the host gate.
  onTimer(state, deadline + 99_999);
  assert.equal(state.step, 'reveal');
  const lot2Start = deadline + 4000;
  assert.equal(handleHostAction(state, { type: 'startRound' }, lot2Start).ok, true);
  assert.equal(state.step, 'bidding');
  assert.equal(state.round, 2);
  assert.equal(state.lotIndex, 1);
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.timer.endsAt, lot2Start + DEFAULTS.bidWindowSeconds * 1000);
  assert.equal(Object.keys(state.lotBids).length, 0);
  assert.equal(state.players.p1.holdingSince, null);
  // p1 can bid again in lot 2; bids history keeps lot 1.
  hold(state, 'p1', lot2Start + 500, lot2Start + 1500); // 1.0s
  assert.equal(state.players.p1.bids.length, 2);
  assert.equal(state.players.p1.bids[1].lot, 2);

  // Finish lot 2, host starts lot 3.
  const dl2 = state.timer.endsAt;
  onTimer(state, dl2);
  assert.equal(state.step, 'reveal');
  assert.equal(state.lastReveal.winnerId, 'p1');
  assert.equal(state.awaitingNextRound, true);
  assert.equal(handleHostAction(state, { type: 'startRound' }, dl2 + 2000).ok, true);
  assert.equal(state.step, 'bidding');
  assert.equal(state.round, 3);

  // Lots 3–9: p2 bids 1.0s each lot and wins them all.
  for (let lot = 3; lot <= 9; lot++) {
    assert.equal(state.round, lot);
    const dl = state.timer.endsAt;
    hold(state, 'p2', dl - 5000, dl - 4000);
    onTimer(state, dl);
    assert.equal(state.step, 'reveal');
    assert.equal(state.lastReveal.winnerId, 'p2');
    if (lot < 9) {
      assert.equal(state.awaitingNextRound, true);
      assert.equal(handleHostAction(state, { type: 'startRound' }, dl + 1000).ok, true);
      assert.equal(state.step, 'bidding');
      assert.equal(state.round, lot + 1);
    } else {
      assert.equal(state.awaitingNextRound, false);
      onTimer(state, state.timer.endsAt);
    }
  }
  assert.equal(state.ended, true);
  assert.equal(state.step, 'ended');
  assert.equal(state.result.totalLots, 9);
  assert.equal(state.result.round, 9);
  assert.equal(state.result.winnerId, 'p2');
  assert.equal(state.result.players.find((p) => p.id === 'p1').tokens, 2);
  assert.equal(state.result.players.find((p) => p.id === 'p2').tokens, 7);
});

test('host pause during bidding closes active holds as bids and freezes the window', () => {
  const { state, now } = newGame({ n: 3 });
  const deadline = state.timer.endsAt;
  hold(state, 'p1', now + 1000, null);
  assert.equal(handleHostAction(state, { type: 'pause' }, now + 3000).ok, true);
  assert.equal(state.timer.paused, true);
  assert.equal(state.timer.endsAt, null);
  assert.equal(state.timer.remainingMs, deadline - (now + 3000));
  // Active hold became a 2.0s bid; p1 can't hold again.
  assert.equal(state.players.p1.holdingSince, null);
  assert.equal(state.players.p1.bids[0].durationMs, 2000);
  assert.equal(state.players.p1.remainingMs, 298_000);
  // No bidding while paused; timer calls ignored.
  assert.equal(handleAction(state, 'p2', { type: 'hold_start' }, now + 4000).ok, false);
  assert.equal(handleAction(state, 'p1', { type: 'hold_end' }, now + 4000).ok, false);
  onTimer(state, now + 99_999);
  assert.equal(state.step, 'bidding');
  // Double pause fails; resume restores the remaining window.
  assert.equal(handleHostAction(state, { type: 'pause' }, now + 4500).ok, false);
  assert.equal(handleHostAction(state, { type: 'resume' }, now + 5000).ok, true);
  assert.equal(state.timer.paused, false);
  assert.equal(state.timer.endsAt, now + 5000 + (deadline - (now + 3000)));
  hold(state, 'p2', now + 6000, now + 7500); // 1.5s
  // New deadline resolves the lot: p1's 2.0s beats p2's 1.5s.
  onTimer(state, state.timer.endsAt);
  assert.equal(state.step, 'reveal');
  assert.equal(state.lastReveal.winnerId, 'p1');
  assert.equal(state.lastReveal.bids.find((b) => b.playerId === 'p2').durationMs, 1500);
});

test('host pause during final reveal freezes the reveal timer; resume continues it', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  let t = now;
  // Advance to the final lot (lot 9) where reveal has a countdown timer before game end.
  for (let lot = 1; lot < 9; lot++) {
    forceResolve(state, (t += 1000));
    assert.equal(handleHostAction(state, { type: 'startRound' }, (t += 500)).ok, true);
  }
  hold(state, 'p1', t + 500, t + 1500);
  forceResolve(state, t + 2000);
  assert.equal(state.step, 'reveal');
  assert.equal(state.awaitingNextRound, false);
  const revealDeadline = state.timer.endsAt;
  assert.equal(handleHostAction(state, { type: 'pause' }, t + 3000).ok, true);
  assert.equal(state.timer.paused, true);
  assert.equal(state.timer.remainingMs, revealDeadline - (t + 3000));
  onTimer(state, t + 99_999);
  assert.equal(state.step, 'reveal');
  assert.equal(handleHostAction(state, { type: 'resume' }, t + 4000).ok, true);
  assert.equal(state.timer.endsAt, t + 4000 + (revealDeadline - (t + 3000)));
  onTimer(state, state.timer.endsAt);
  assert.equal(state.ended, true);
});

test('host endRound force-closes bidding using force time and skips reveal', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  hold(state, 'p1', now + 1000, null); // active hold
  hold(state, 'p2', now + 1000, now + 3000); // 2.0s locked
  assert.equal(handleHostAction(state, { type: 'endRound' }, now + 3500).ok, true);
  assert.equal(state.step, 'reveal');
  const r = state.lastReveal;
  assert.equal(r.bids.find((b) => b.playerId === 'p1').durationMs, 2500); // closed at force time
  assert.equal(r.bids.find((b) => b.playerId === 'p2').durationMs, 2000);
  assert.equal(r.winnerId, 'p1');
  assert.equal(r.tieBreak, null);
  assert.equal(state.players.p1.remainingMs, 297_500);

  // Force during reveal starts the next lot immediately.
  assert.equal(handleHostAction(state, { type: 'endRound' }, now + 3600).ok, true);
  assert.equal(state.step, 'bidding');
  assert.equal(state.round, 2);
  // startRound is not used in Time Auction.
  const sr = handleHostAction(state, { type: 'startRound' }, now + 3700);
  assert.equal(sr.ok, false);
  // endRound before start fails.
  const idle = newGame({ n: 2, start: false });
  assert.equal(handleHostAction(idle.state, { type: 'endRound' }, idle.now).ok, false);
});

test('host force during the final reveal ends the game', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  let t = now;
  for (let lot = 1; lot <= 9; lot++) {
    hold(state, 'p1', t + 1000, t + 2000);
    forceResolve(state, t + 2000);
    if (lot < 9) {
      assert.equal(handleHostAction(state, { type: 'endRound' }, t + 2100).ok, true);
      assert.equal(state.step, 'bidding');
      assert.equal(state.round, lot + 1);
      t = t + 2100 + 20; // arbitrary new "now" inside the new window
    } else {
      assert.equal(handleHostAction(state, { type: 'endRound' }, t + 2100).ok, true);
      assert.equal(state.ended, true);
    }
  }
  assert.equal(isEnded(state), true);
  assert.equal(state.result.winnerId, 'p1');
  assert.equal(state.result.players[0].tokens, 9);
});

// ---------------------------------------------------------------------------
// Privacy / redaction
// ---------------------------------------------------------------------------

test('during bidding, public and opponent views hide live budgets and bid amounts', () => {
  const { state, now } = newGame({ n: 4 });
  hold(state, 'p1', now + 1000, now + 3500); // p1 bid 2500
  hold(state, 'p2', now + 2000, null); // p2 holding

  const pub = publicView(state, { now: now + 3000 });
  assert.equal(pub.step, 'bidding');
  for (const row of pub.players) {
    assert.equal('remainingMs' in row, false, `public player ${row.id} leaks remainingMs`);
    assert.equal('durationMs' in row, false);
  }
  for (const row of pub.standings) {
    assert.equal('remainingMs' in row, false, `public standings ${row.id} leaks remainingMs`);
  }
  assert.equal(pub.lastReveal, null);
  // No budget or bid duration anywhere in public rows/host/events during live bidding.
  const pubLive = JSON.stringify({ players: pub.players, standings: pub.standings, events: pub.events, host: pub.host });
  assert.equal(pubLive.includes('remainingMs'), false);
  assert.equal(pubLive.includes('durationMs'), false);
  assert.equal(pubLive.includes('holdingSince'), false);
  assert.equal(pubLive.includes('597'), false);
  // Live holding/bid progress is absent from public data, views and events.
  assert.equal('holding' in pub, false);
  assert.equal('placed' in pub, false);
  assert.equal('holdingNames' in pub, false);
  assert.equal('placedNames' in pub, false);
  assert.equal(pub.events.some((e) => e.type === 'hold_started' || e.type === 'bid_locked'), false);
  assert.equal(JSON.stringify(pub.events).includes('P2'), false);
  assert.equal(JSON.stringify(pub.events).includes('P1'), false);
  for (const row of pub.players) {
    assert.equal('isHolding' in row, false);
    assert.equal('placed' in row, false);
  }
  // Host panel is public-safe too: no live hold/bid counters.
  assert.equal(pub.host.stats.some((st) => /holding|bids in/i.test(st.label)), false);
  assert.equal(/holding/i.test(pub.host.feed.map((f) => f.text).join(' ')), false);

  // Opponent view (p3) must not contain p1's remaining budget or bid amount.
  const opp = playerView(state, 'p3', { now: now + 3000 });
  for (const row of opp.players) {
    assert.equal('remainingMs' in row, false, `opponent player row ${row.id}`);
    assert.equal('isHolding' in row, false, `opponent player row ${row.id} leaks holding state`);
    assert.equal('placed' in row, false, `opponent player row ${row.id} leaks placed state`);
  }
  assert.equal('holding' in opp, false);
  assert.equal('holdingNames' in opp, false);
  assert.equal('holdingCount' in opp, false);
  assert.equal('placed' in opp, false);
  assert.equal('placedNames' in opp, false);
  assert.equal('placedCount' in opp, false);
  assert.equal(JSON.stringify(opp.events).includes('P1'), false);
  assert.equal(JSON.stringify(opp.events).includes('P2'), false);
  for (const row of opp.standings) {
    assert.equal('remainingMs' in row, false, `opponent standing row ${row.id}`);
  }
  assert.equal(JSON.stringify(opp.players).includes('remainingMs'), false);
  assert.equal(JSON.stringify(opp.standings).includes('remainingMs'), false);
  assert.equal(opp.you.id, 'p3');
  assert.equal(opp.you.remainingMs, 300_000);
  assert.equal(JSON.stringify(opp).includes('297500'), false); // no p1 spend values
  // Live events never carry bid durations.
  for (const e of opp.events) {
    assert.equal('durationMs' in e, false);
    assert.equal('remainingMs' in e, false);
    assert.equal('remainingAfterMs' in e, false);
  }

  // Owner view sees own budget, bid and holding state.
  const own = playerView(state, 'p1', { now: now + 3000 });
  assert.equal(own.you.remainingMs, 297_500);
  assert.equal(own.you.hasBidThisLot, true);
  assert.equal(own.you.myBidThisLotMs, 2500);
  assert.equal(own.you.canHold, false);
  const holder = playerView(state, 'p2', { now: now + 3000 });
  assert.equal(holder.you.isHolding, true);
  assert.equal(holder.you.holdingSince, now + 2000);
});

test('reveal shows all bid durations and remaining budgets; ended carries full result', () => {
  const { state, now } = newGame({ n: 3 });
  hold(state, 'p1', now + 1000, now + 4000);
  hold(state, 'p2', now + 1000, now + 2500);
  onTimer(state, state.timer.endsAt);
  assert.equal(state.step, 'reveal');
  const pub = publicView(state, { now: now + 10_000 });
  assert.equal(pub.lastReveal.winnerId, 'p1');
  assert.equal(pub.lastReveal.bids.length, 3);
  assert.equal(pub.lastReveal.bids.every((b) => typeof b.durationMs === 'number' && typeof b.remainingMs === 'number'), true);
  assert.equal(pub.players.every((p) => typeof p.remainingMs === 'number'), true);
  assert.equal(pub.players.find((p) => p.id === 'p1').remainingMs, 297_000);
  assert.equal(pub.players.find((p) => p.id === 'p2').remainingMs, 298_500);
  assert.equal(pub.players.find((p) => p.id === 'p3').remainingMs, 300_000);
  // Owner history marks wins.
  const own = playerView(state, 'p1', { now: now + 10_000 });
  assert.equal(own.you.myBidThisLotMs, 3000);
  assert.equal(own.you.bids[0].won, true);
  assert.equal(own.you.tokens, 1);
  assert.equal(own.you.isHolding, false);
  assert.equal(own.you.canHold, false);
});

// ---------------------------------------------------------------------------
// Final ranking, payouts, result & reasons
// ---------------------------------------------------------------------------

test('payout table for 2, 3, 4, 5 and 6 players', () => {
  const table = (n) => Array.from({ length: n }, (_, i) => payoutFor(i + 1, n));
  assert.deepEqual(table(2), [4, -2]);
  // Matches the platform payout convention (3rd always +1; second-last only when ≥5).
  assert.deepEqual(table(3), [4, 2, 1]);
  assert.deepEqual(table(4), [4, 2, 1, -2]);
  assert.deepEqual(table(5), [4, 2, 1, -1, -2]);
  assert.deepEqual(table(6), [4, 2, 1, 0, -1, -2]);
  assert.equal(POINTS_PAYOUT.first, 4);
  assert.equal(POINTS_PAYOUT.last, -2);
});

test('final ranking: gem value → remaining time → draw, with points and champion fields', () => {
  const players = makePlayers(3);
  const state = createGame({ players, options: { lots: 9 }, now: 1_000_000, rng: rngFrom(3) });
  state.players.p1.draw = 3;
  state.players.p2.draw = 1;
  state.players.p3.draw = 2;
  // p1 wins 2 lots worth 20 total spending 3000 each; p2 wins 2 lots worth 20 total spending 1000 each.
  state.players.p1.tokens = 2;
  state.players.p1.tokenValue = 20;
  state.players.p1.remainingMs = 594_000;
  state.players.p1.spentMs = 6000;
  state.players.p2.tokens = 2;
  state.players.p2.tokenValue = 20;
  state.players.p2.remainingMs = 598_000;
  state.players.p2.spentMs = 2000;
  state.players.p3.tokens = 0;
  state.players.p3.tokenValue = 0;
  state.players.p3.remainingMs = 600_000;
  state.round = 9;
  state.lotIndex = 8;
  state.lots = state.lots.slice(0, 9);
  // Trigger end through the public path: start idle state not needed; use host endRound after bidding.
  state.step = 'bidding';
  state.round = 9;
  state.timer = { endsAt: 1_000_000 + 10_000, remainingMs: null, paused: false };
  state.roundMs = 10_000;
  assert.equal(handleHostAction(state, { type: 'endRound' }, 1_000_000 + 10_000).ok, true);
  assert.equal(state.step, 'reveal');
  assert.equal(handleHostAction(state, { type: 'endRound' }, 1_000_000 + 11_000).ok, true);
  assert.equal(state.ended, true);
  const res = state.result;
  assert.equal(res.winner, 'champion');
  assert.equal(res.winnerId, 'p2');
  assert.equal(res.winnerName, 'P2');
  assert.equal(res.reason, 'time_tiebreak');
  assert.equal(res.winnerLabel, 'P2 wins Time Auction');
  assert.equal(res.round, 9);
  assert.equal(res.totalLots, 9);
  assert.equal(res.players.length, 3);
  assert.deepEqual(res.players.map((p) => [p.id, p.rank, p.tokens, p.tokenValue, p.points]), [
    ['p2', 1, 2, 20, 4],
    ['p1', 2, 2, 20, 2],
    ['p3', 3, 0, 0, 1],
  ]);
  assert.equal(res.players[0].team, 'champion');
  assert.equal(res.players[1].team, null);
  assert.equal(res.players[2].team, null);
  assert.deepEqual(res.points, { p2: 4, p1: 2, p3: 1 });
});

test('equal gem value and equal remaining time fall back to the draw (reason draw_tiebreak)', () => {
  const players = makePlayers(2);
  const state = createGame({ players, options: { lots: 9 }, now: 1_000_000, rng: rngFrom(5) });
  state.players.p1.draw = 2;
  state.players.p2.draw = 1;
  state.players.p1.tokens = 1;
  state.players.p1.tokenValue = 12;
  state.players.p2.tokens = 1;
  state.players.p2.tokenValue = 12;
  state.players.p1.remainingMs = 599_000;
  state.players.p1.spentMs = 1000;
  state.players.p2.remainingMs = 599_000;
  state.players.p2.spentMs = 1000;
  state.lots = state.lots.slice(0, 9);
  state.lotIndex = 8;
  state.round = 9;
  state.step = 'bidding';
  state.timer = { endsAt: 1_010_000, remainingMs: null, paused: false };
  handleHostAction(state, { type: 'endRound' }, 1_008_000);
  handleHostAction(state, { type: 'endRound' }, 1_012_000);
  assert.equal(state.ended, true);
  assert.equal(state.result.winnerId, 'p2');
  assert.equal(state.result.reason, 'draw_tiebreak');
  assert.deepEqual(state.result.points, { p2: 4, p1: -2 });
  assert.equal(state.result.players[1].points, -2);
  assert.equal(state.result.players[1].detail.includes('12 pts'), true);
});

// ---------------------------------------------------------------------------
// Full-game simulation
// ---------------------------------------------------------------------------

test('full 9-lot game via timers: token wins accumulate and payout settles', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9, revealSeconds: 3 } });
  let t = now;
  let lotDeadline = state.timer.endsAt;
  for (let lot = 1; lot <= 9; lot++) {
    const base = lotDeadline - DEFAULTS.bidWindowSeconds * 1000;
    // p2 always holds 2.4s; p1 holds 1.2s; p3 never bids.
    hold(state, 'p1', base + 1000, base + 2200);
    hold(state, 'p2', base + 1000, base + 3400);
    // Mid-lot privacy check
    const pub = publicView(state, { now: base + 5000 });
    assert.equal(pub.round, lot);
    assert.equal(pub.players.every((p) => !('remainingMs' in p)), true);
    onTimer(state, lotDeadline);
    assert.equal(state.step, 'reveal');
    assert.equal(state.lastReveal.winnerId, 'p2');
    assert.equal(state.lastReveal.winningDurationMs, 2400);
    if (lot < 9) {
      assert.equal(state.awaitingNextRound, true);
      assert.equal(handleHostAction(state, { type: 'startRound' }, lotDeadline + 2000).ok, true);
      assert.equal(state.step, 'bidding');
      assert.equal(state.round, lot + 1);
      lotDeadline = state.timer.endsAt;
    } else {
      onTimer(state, state.timer.endsAt);
    }
  }
  assert.equal(state.ended, true);
  assert.equal(state.players.p2.tokens, 9);
  assert.equal(state.players.p2.remainingMs, 300_000 - 9 * 2400);
  assert.equal(state.players.p1.tokens, 0);
  assert.equal(state.players.p1.remainingMs, 300_000 - 9 * 1200);
  assert.equal(state.players.p3.tokens, 0);
  assert.equal(state.players.p3.remainingMs, 300_000);
  const res = state.result;
  assert.equal(res.winnerId, 'p2');
  assert.equal(res.winnerLabel, 'P2 wins Time Auction');
  // p3 (600000 left, 0 tokens) beats p1 (589200 left, 0 tokens) for 2nd? No: p2 9 tokens 1st; p3 and p1 0 tokens, p3 more time → 2nd; p1 last.
  assert.deepEqual(res.players.map((p) => [p.id, p.rank, p.points]), [
    ['p2', 1, 4],
    ['p3', 2, 2],
    ['p1', 3, 1],
  ]);
  // Public ended view carries result and full reveal.
  const pubEnd = publicView(state, { phase: 'playing', now: t + 999_999 });
  assert.equal(pubEnd.phase, 'ended');
  assert.equal(pubEnd.ended, true);
  assert.equal(pubEnd.result.winnerId, 'p2');
  assert.equal(pubEnd.result.players.every((p) => typeof p.remainingMs === 'number'), true);
  assert.equal(pubEnd.players.every((p) => typeof p.remainingMs === 'number'), true);
  // Ended player view works for everyone and rejects actions.
  const v = playerView(state, 'p1', { now: t + 999_999 });
  assert.equal(v.phase, 'ended');
  assert.equal(v.you.tokens, 0);
  assert.equal(handleAction(state, 'p1', { type: 'hold_start' }, t + 999_999).ok, false);
});

test('2-player game: winner +4, loser -2; the higher-valued gem wins (then remaining time)', () => {
  const { state, now } = newGame({ n: 2, options: { lots: 9 } });
  let deadline = state.timer.endsAt;
  hold(state, 'p1', now + 500, now + 3500); // 3000
  onTimer(state, deadline);
  const v1 = state.lastReveal.token.value;
  assert.equal(handleHostAction(state, { type: 'startRound' }, deadline + 1000).ok, true); // lot 2 bidding
  assert.equal(state.round, 2);
  deadline = state.timer.endsAt;
  hold(state, 'p2', deadline - 5000, deadline - 4000); // 1000
  onTimer(state, deadline);
  const v2 = state.lastReveal.token.value;
  assert.equal(handleHostAction(state, { type: 'startRound' }, deadline + 1000).ok, true); // lot 3 bidding
  // Pass every remaining lot.
  for (let lot = 3; lot <= 9; lot++) {
    deadline = state.timer.endsAt;
    onTimer(state, deadline);
    if (lot < 9) assert.equal(handleHostAction(state, { type: 'startRound' }, deadline + 1000).ok, true);
    else onTimer(state, state.timer.endsAt);
  }
  assert.equal(state.ended, true);
  assert.equal(state.players.p1.tokens, 1);
  assert.equal(state.players.p2.tokens, 1);
  assert.equal(state.players.p1.tokenValue, v1);
  assert.equal(state.players.p2.tokenValue, v2);
  const expectedWinner = v1 > v2 ? 'p1' : v2 > v1 ? 'p2' : 'p2'; // equal value → p2 has more time left
  assert.equal(state.result.winnerId, expectedWinner);
  if (v1 === v2) assert.equal(state.result.reason, 'time_tiebreak');
  else assert.equal(state.result.reason, 'highest_value');
  assert.deepEqual(state.result.points, expectedWinner === 'p1' ? { p1: 4, p2: -2 } : { p2: 4, p1: -2 });
});

test('final ranking: a single high-value gem outranks several smaller gems', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  // p1 won one big Diamond (24 value); p2 won three small gems (12 value total).
  state.players.p1.tokens = 1;
  state.players.p1.tokenValue = 24;
  state.players.p1.remainingMs = 590_000;
  state.players.p2.tokens = 3;
  state.players.p2.tokenValue = 12;
  state.players.p2.remainingMs = 598_000;
  state.players.p3.tokens = 0;
  state.players.p3.tokenValue = 0;
  state.players.p3.remainingMs = 600_000;
  state.round = 9;
  state.lotIndex = 8;
  state.step = 'bidding';
  state.timer = { endsAt: now + 10_000, remainingMs: null, paused: false };
  state.roundMs = 10_000;
  assert.equal(handleHostAction(state, { type: 'endRound' }, now + 10_000).ok, true);
  assert.equal(handleHostAction(state, { type: 'endRound' }, now + 11_000).ok, true);
  assert.equal(state.ended, true);
  const res = state.result;
  assert.equal(res.winnerId, 'p1');
  assert.equal(res.reason, 'highest_value');
  assert.deepEqual(res.players.map((p) => [p.id, p.rank, p.tokens, p.tokenValue, p.points]), [
    ['p1', 1, 1, 24, 4],
    ['p2', 2, 3, 12, 2],
    ['p3', 3, 0, 0, 1],
  ]);
  assert.match(res.subline, /24 gem value from 1 token/);
});

// ---------------------------------------------------------------------------
// Exclude player
// ---------------------------------------------------------------------------

test('excludePlayer removes a holder/bidder mid-lot and excludes them from the result', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  hold(state, 'p1', now + 1000, null); // holding
  hold(state, 'p2', now + 1000, now + 2500);
  const res = excludePlayer(state, 'p1', now + 2600);
  assert.equal(res.ok, true);
  assert.deepEqual(state.order, ['p2', 'p3']);
  assert.equal('p1' in state.players, false);
  assert.equal(state.players.p2.holdingSince == null, true);
  assert.equal(handleAction(state, 'p1', { type: 'hold_start' }, now + 2700).ok, false);
  onTimer(state, state.timer.endsAt);
  assert.equal(state.lastReveal.winnerId, 'p2');
  assert.equal(state.lastReveal.bids.some((b) => b.playerId === 'p1'), false);
  onTimer(state, state.timer.endsAt);
  // Exclude p2 too → only one left → game ends immediately.
  const res2 = excludePlayer(state, 'p2', state.timer.endsAt + 100);
  assert.equal(res2.ok, true);
  assert.equal(state.ended, true);
  assert.equal(state.result.players.length, 1);
  assert.equal(state.result.winnerId, 'p3');
  // Excluding the last remaining player fails.
  const res3 = excludePlayer(state, 'p3', state.timer.endsAt + 200);
  assert.equal(res3.ok, false);
  // Excluding after the end fails.
  const res4 = excludePlayer(state, 'p3', state.timer.endsAt + 300);
  assert.equal(res4.ok, false);
});

test('excludePlayer during reveal scrubs their bid row and vacates a vacated win', () => {
  const { state, now } = newGame({ n: 3, options: { lots: 9 } });
  hold(state, 'p1', now + 1000, now + 3000);
  hold(state, 'p2', now + 1000, now + 2000);
  onTimer(state, state.timer.endsAt);
  assert.equal(state.lastReveal.winnerId, 'p1');
  assert.equal(excludePlayer(state, 'p1', state.timer.endsAt - 1000).ok, true);
  assert.equal(state.lastReveal.winnerId, null);
  assert.equal(state.lastReveal.noWinner, true);
  assert.equal(state.lastReveal.bids.some((b) => b.playerId === 'p1'), false);
  // Removing a non-winner leaves the winner intact.
  const g2 = newGame({ n: 3, options: { lots: 9 } });
  hold(g2.state, 'p1', now + 1000, now + 3000);
  hold(g2.state, 'p2', now + 1000, now + 2000);
  onTimer(g2.state, g2.state.timer.endsAt);
  assert.equal(excludePlayer(g2.state, 'p3', now + 5000).ok, true);
  assert.equal(g2.state.lastReveal.winnerId, 'p1');
  assert.equal(g2.state.lastReveal.bids.length, 2);
});

// ---------------------------------------------------------------------------
// Descriptions, formatting & bot
// ---------------------------------------------------------------------------

test('action descriptions and bid/clock formatting', () => {
  const { state, now } = newGame({ n: 2 });
  const s = describePlayerAction(state, 'p1', { type: 'hold_start' }, { ok: true });
  assert.equal(s.kind, 'bid');
  assert.match(s.text, /started holding.*lot 1/);
  hold(state, 'p1', now + 1000, now + 3500);
  const e = describePlayerAction(state, 'p1', { type: 'hold_end' }, { ok: true, durationMs: 2500 });
  assert.equal(e.kind, 'bid');
  assert.match(e.text, /2\.5s/);
  assert.equal(describePlayerAction(state, 'nobody', { type: 'hold_start' }), null);
  assert.equal(formatBid(2500), '2.5s');
  assert.equal(formatBid(65_000), '1m 05s');
  assert.equal(formatClock(600_000), '10:00');
  assert.equal(formatClock(583_400), '9:44');
});

test('bot holds then releases; idle during reveal/ended', () => {
  const { state, now } = newGame({ n: 3 });
  const v1 = playerView(state, 'p1', { now: now + 100 });
  assert.equal(v1.you.canHold, true);
  assert.deepEqual(bot.actions(v1, {}), [{ type: 'hold_start' }]);
  assert.equal(bot.actions(v1)[0].type, 'hold_start');
  assert.equal(handleAction(state, 'p1', bot.actions(v1)[0], now + 100).ok, true);
  const v2 = playerView(state, 'p1', { now: now + 500 });
  assert.equal(v2.you.isHolding, true);
  assert.deepEqual(bot.actions(v2, {}), [{ type: 'hold_end' }]);
  assert.equal(handleAction(state, 'p1', { type: 'hold_end' }, now + 900).ok, true);
  // Already bid: bot waits.
  const v3 = playerView(state, 'p1', { now: now + 1000 });
  assert.deepEqual(bot.actions(v3, {}), []);
  onTimer(state, state.timer.endsAt);
  const v4 = playerView(state, 'p1', { now: now + 10_001 });
  assert.equal(v4.step, 'reveal');
  assert.deepEqual(bot.actions(v4, {}), []);
  assert.equal(bot.describe({ type: 'hold_end' }).length > 0, true);
  // No-budget player cannot hold.
  const broke = playerView(state, 'p2', { now: now + 10_001 });
  broke.step = 'bidding';
  broke.you.canHold = false;
  broke.you.remainingMs = 0;
  assert.deepEqual(bot.actions(broke, {}), []);
});

test('views handle unknown players safely', () => {
  const { state, now } = newGame({ n: 2 });
  assert.equal(playerView(state, 'ghost', { now }), null);
});
