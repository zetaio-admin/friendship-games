import test from 'node:test';
import assert from 'node:assert/strict';

import engine, {
  MIN_PLAYERS,
  MAX_PLAYERS,
  bulletCountFor,
  payoutFor,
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
} from '../public/games/russian-roulette/engine.js';
import bot from '../public/games/russian-roulette/bot.js';
import { tvSlides, renderRulesHTML, renderTipsHTML, publicEventMeta } from '../public/games/russian-roulette/content.js';

function makeRng(seed = 123456789) {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6d2b79f5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
  }));
}

// ---------------------------------------------------------------------------
// 1. Metadata & Bullet Scaling
// ---------------------------------------------------------------------------

test('meta contract and tournament batching config', () => {
  assert.equal(MIN_PLAYERS, 6);
  assert.equal(MAX_PLAYERS, Infinity);
  assert.equal(meta.id, 'russian-roulette');
  assert.equal(meta.minPlayers, 6);
  assert.equal(meta.maxPlayers, null);
  assert.equal(meta.playersLabel, '6+ players');
  assert.deepEqual(meta.tournament, {
    idealBatchSize: 8,
    maxBatchSize: 10,
    minBatchSize: 6,
  });

  const optKeys = meta.optionDefs.map((o) => o.key);
  assert.deepEqual(optKeys, ['turnSeconds', 'tactics']);
  const turnOpt = meta.optionDefs.find((o) => o.key === 'turnSeconds');
  assert.equal(turnOpt.default, 25);
  assert.deepEqual(
    turnOpt.choices.map((c) => c.value),
    [15, 25, 35, 45],
  );
  const tacOpt = meta.optionDefs.find((o) => o.key === 'tactics');
  assert.equal(tacOpt.default, 1);
  assert.deepEqual(
    tacOpt.choices.map((c) => c.value),
    [1, 0],
  );
  assert.equal(engine.meta.id, 'russian-roulette');
});

test('bulletCountFor scales ~33% across 2..20 players', () => {
  const expected = {
    2: 1,
    3: 1,
    4: 1,
    5: 2,
    6: 2,
    7: 2,
    8: 3,
    9: 3,
    10: 3,
    11: 4,
    12: 4,
    13: 4,
    14: 5,
    15: 5,
    16: 5,
    17: 6,
    18: 6,
    19: 6,
    20: 7,
  };
  for (const [nStr, bullets] of Object.entries(expected)) {
    const n = Number(nStr);
    assert.equal(bulletCountFor(n), bullets, `bulletCountFor(${n}) should be ${bullets}`);
    assert.ok(bullets >= 1 && bullets < n, `bulletCountFor(${n}) leaves at least one survivor`);
  }
});

test('createGame enforces MIN_PLAYERS = 6', () => {
  assert.throws(() => createGame({ players: makePlayers(5) }), /at least 6/i);
  const st = createGame({ players: makePlayers(6), rng: makeRng(1) });
  assert.equal(st.order.length, 6);
  const nums = st.order.map((id) => st.players[id].number);
  assert.deepEqual(nums, [1, 2, 3, 4, 5, 6]);
});

// ---------------------------------------------------------------------------
// 2. Dealing & Strict Redaction (no leaked chambers or peek info)
// ---------------------------------------------------------------------------

test('dealing phase & active views never leak unfired chambers or secret peeks', () => {
  const st = createGame({ players: makePlayers(6), now: 1000, rng: makeRng(42) });

  // Dealing phase: publicView does not leak seat numbers; playerView only shows when drawn
  const pubDeal = publicView(st, { phase: 'dealing', drawnCount: 2, totalPlayers: 6 });
  assert.equal(pubDeal.phase, 'dealing');
  assert.equal(pubDeal.players.length, 0);
  assert.equal(pubDeal.cylinder, null);
  assert.ok(pubDeal.host && pubDeal.host.hint);

  const pvNotDrawn = playerView(st, 'p1', { phase: 'dealing', drawn: false });
  assert.equal(pvNotDrawn.you, null);
  const pvDrawn = playerView(st, 'p1', { phase: 'dealing', drawn: true });
  assert.equal(pvDrawn.you.number, st.players.p1.number);

  // Start Round 1
  beginRound1(st, 2000);
  assert.equal(st.round, 1);
  assert.equal(st.step, 'turn');
  assert.equal(st.cylinder.length, 6);
  assert.equal(st.bulletsLoaded, 2);

  const pub = publicView(st);
  assert.equal(pub.cylinder.total, 6);
  assert.equal(pub.cylinder.remaining, 6);
  assert.equal(pub.cylinder.remainingBullets, 2);
  assert.equal(pub.cylinder.oddsPercent, 33);
  for (const ch of pub.cylinder.chambers) {
    assert.equal(ch.state, 'remaining');
  }
  assert.equal(pub.cylinder.chambers.filter((c) => c.isCurrent).length, 1);

  // Ensure raw cylinder or 'live'/'blank' strings never appear in serialized publicView
  const pubJson = JSON.stringify(pub);
  assert.ok(!pubJson.includes('"live"'), 'publicView must not contain raw live values');
  assert.ok(!pubJson.includes('"blank"'), 'publicView must not contain raw blank values');
  assert.ok(!pubJson.includes('usedPeek'), 'publicView must not leak usedPeek');

  // Peek privacy: actor sees peekResult, no other player or publicView sees it
  const actorId = st.currentPlayerId;
  const otherId = st.order.find((id) => id !== actorId);
  const res = handleAction(st, actorId, { type: 'peek' }, 2500);
  assert.equal(res.ok, true);
  assert.ok(res.chamber === 'live' || res.chamber === 'blank');

  const actorView = playerView(st, actorId);
  const otherView = playerView(st, otherId);
  const pubAfterPeek = publicView(st);

  assert.equal(actorView.you.peekResult, st.cylinder[0]);
  assert.equal(actorView.you.usedPeek, true);
  assert.equal(actorView.you.canPeek, false);
  assert.equal(otherView.you.peekResult, null);

  // Faint public event must NOT reveal actorId, actorName, or chamber result
  const secretEv = pubAfterPeek.events.find((e) => e.type === 'secret_action');
  assert.ok(secretEv, 'secret_action event emitted');
  assert.equal(secretEv.actorId, undefined);
  assert.equal(secretEv.actorName, undefined);
  assert.equal(secretEv.chamber, undefined);
  assert.ok(!JSON.stringify(pubAfterPeek).includes('usedPeek'));

  // Cannot peek twice
  const peek2 = handleAction(st, actorId, { type: 'peek' }, 2600);
  assert.equal(peek2.ok, false);
});

// ---------------------------------------------------------------------------
// 3. Pull Blank, Pull Live, Round End, Host StartRound & Seat Rotation
// ---------------------------------------------------------------------------

test('pull blank awards +1 nerve; pull live eliminates and ends round when bullets spent', () => {
  const st = createGame({ players: makePlayers(6), now: 1000, rng: makeRng(7) });
  beginRound1(st, 2000);

  // Deterministically control cylinder for exact assertion: [blank, live, blank, live, blank, blank]
  st.cylinder = ['blank', 'live', 'blank', 'live', 'blank', 'blank'];
  st.bulletsLoaded = 2;
  st.bulletsFired = 0;

  const seat1 = st.order[0];
  const seat2 = st.order[1];
  const seat3 = st.order[2];
  const seat4 = st.order[3];
  assert.equal(st.currentPlayerId, seat1);

  // Shot 1: blank -> seat1 +1 nerve, advances to seat2
  const r1 = handleAction(st, seat1, { type: 'pull' }, 3000);
  assert.equal(r1.ok, true);
  assert.equal(r1.outcome, 'blank');
  assert.equal(st.players[seat1].nerve, 1);
  assert.equal(st.players[seat1].alive, true);
  assert.equal(st.currentPlayerId, seat2);

  // Wrong player cannot pull
  const wrong = handleAction(st, seat1, { type: 'pull' }, 3100);
  assert.equal(wrong.ok, false);

  // Shot 2: live -> seat2 eliminated, round continues (1 bullet left), advances to seat3
  const r2 = handleAction(st, seat2, { type: 'pull' }, 4000);
  assert.equal(r2.ok, true);
  assert.equal(r2.outcome, 'live');
  assert.equal(st.players[seat2].alive, false);
  assert.equal(st.players[seat2].deathRound, 1);
  assert.equal(st.players[seat2].eliminatedOrder, 1);
  assert.equal(st.step, 'turn');
  assert.equal(st.currentPlayerId, seat3);

  // Shot 3: blank -> seat3 +1 nerve, advances to seat4
  const r3 = handleAction(st, seat3, { type: 'pull' }, 5000);
  assert.equal(r3.ok, true);
  assert.equal(r3.outcome, 'blank');
  assert.equal(st.players[seat3].nerve, 1);
  assert.equal(st.currentPlayerId, seat4);

  // Shot 4: live -> seat4 eliminated, all 2 bullets fired -> round ends awaiting host!
  const r4 = handleAction(st, seat4, { type: 'pull' }, 6000);
  assert.equal(r4.ok, true);
  assert.equal(r4.outcome, 'live');
  assert.equal(st.players[seat4].alive, false);
  assert.equal(st.players[seat4].eliminatedOrder, 2);
  assert.equal(st.step, 'round_end');
  assert.equal(st.awaitingNextRound, true);
  assert.equal(st.awaitingRound, 2);
  assert.equal(st.timer.endsAt, null);

  // Player actions rejected during round_end
  assert.equal(handleAction(st, seat1, { type: 'pull' }, 6500).ok, false);

  // Host triggers startRound -> Round 2 loads 4 chambers with 1 live bullet, starter rotates clockwise past Seat #1!
  const hr = handleHostAction(st, { type: 'startRound' }, 7000);
  assert.equal(hr.ok, true);
  assert.equal(st.round, 2);
  assert.equal(st.step, 'turn');
  assert.equal(st.awaitingNextRound, false);
  assert.equal(st.cylinder.length, 4);
  assert.equal(st.bulletsLoaded, 1);
  // Seat #2 died in round 1, so next alive clockwise after Seat #1 is Seat #3!
  assert.equal(st.currentPlayerId, seat3);
});

// ---------------------------------------------------------------------------
// 4. Peek + Pass Combo, Spin Shuffle, and Classic Mode
// ---------------------------------------------------------------------------

test('peek + pass hands loaded chamber clockwise and clears peek; spin preserves bullet count', () => {
  const st = createGame({ players: makePlayers(6), now: 1000, rng: makeRng(99) });
  beginRound1(st, 2000);
  st.cylinder = ['live', 'blank', 'blank', 'live', 'blank', 'blank'];
  st.bulletsLoaded = 2;

  const pA = st.order[0];
  const pB = st.order[1];

  // pA peeks and sees LIVE
  const pk = handleAction(st, pA, { type: 'peek' }, 2500);
  assert.equal(pk.ok, true);
  assert.equal(pk.chamber, 'live');
  assert.equal(playerView(st, pA).you.peekResult, 'live');

  // pA passes to pB
  const ps = handleAction(st, pA, { type: 'pass' }, 3000);
  assert.equal(ps.ok, true);
  assert.equal(ps.passedToId, pB);
  assert.equal(st.currentPlayerId, pB);
  assert.equal(st.chamberIndex, 0, 'pass does not advance chamber');
  assert.equal(st.players[pA].usedPass, true);
  assert.equal(playerView(st, pB).you.peekResult, null, 'receiver does not see previous peek');
  assert.equal(st.timer.endsAt, 3000 + st.options.turnMs);

  // pB spins the remaining chambers
  const sp = handleAction(st, pB, { type: 'spin' }, 3500);
  assert.equal(sp.ok, true);
  assert.equal(st.currentPlayerId, pB, 'spin does not end turn');
  assert.equal(st.players[pB].usedSpin, true);
  assert.equal(st.cylinder.filter((c) => c === 'live').length, 2, 'bullet count preserved after spin');
  assert.equal(st.cylinder.length, 6);

  // pB cannot spin again
  assert.equal(handleAction(st, pB, { type: 'spin' }, 3600).ok, false);

  // describePlayerAction formatting
  assert.match(describePlayerAction(st, pA, { type: 'peek' }, pk).text, /peeked/i);
  assert.match(describePlayerAction(st, pA, { type: 'pass' }, ps).text, /passed/i);
  assert.match(describePlayerAction(st, pB, { type: 'spin' }, sp).text, /spun/i);
});

test('classic mode (tactics: 0) disables peek, spin, and pass', () => {
  const st = createGame({ players: makePlayers(6), options: { tactics: 0 }, now: 1000, rng: makeRng(5) });
  beginRound1(st, 2000);
  const actor = st.currentPlayerId;
  const pv = playerView(st, actor);
  assert.equal(pv.you.canPull, true);
  assert.equal(pv.you.canPeek, false);
  assert.equal(pv.you.canSpin, false);
  assert.equal(pv.you.canPass, false);

  assert.equal(handleAction(st, actor, { type: 'peek' }, 2100).ok, false);
  assert.equal(handleAction(st, actor, { type: 'spin' }, 2100).ok, false);
  assert.equal(handleAction(st, actor, { type: 'pass' }, 2100).ok, false);
  assert.equal(handleAction(st, actor, { type: 'pull' }, 2200).ok, true);
});

// ---------------------------------------------------------------------------
// 5. Timeout Auto-Pull, Pause/Resume, and Host Force (endRound)
// ---------------------------------------------------------------------------

test('onTimer auto-pulls on deadline; pause freezes clock; host endRound forces pull or advances round', () => {
  const st = createGame({ players: makePlayers(6), options: { turnSeconds: 15 }, now: 1000, rng: makeRng(11) });
  beginRound1(st, 2000);
  st.cylinder = ['blank', 'blank', 'live', 'live', 'blank', 'blank'];
  const firstActor = st.currentPlayerId;

  // Pause at t=10000 (7s remaining)
  assert.equal(handleHostAction(st, { type: 'pause' }, 10000).ok, true);
  assert.equal(st.timer.paused, true);
  assert.equal(st.timer.remainingMs, 7000);
  // Actions blocked while paused
  assert.equal(handleAction(st, firstActor, { type: 'pull' }, 11000).ok, false);
  // onTimer does nothing while paused
  onTimer(st, 99999);
  assert.equal(st.chamberIndex, 0);

  // Resume at t=20000 -> deadline becomes 27000
  assert.equal(handleHostAction(st, { type: 'resume' }, 20000).ok, true);
  assert.equal(st.timer.endsAt, 27000);

  // Timeout fires at t=27000 -> auto-pulls blank for firstActor
  onTimer(st, 27000);
  assert.equal(st.chamberIndex, 1);
  assert.equal(st.players[firstActor].nerve, 1);
  const autoEv = st.events.find((e) => e.type === 'shot_blank');
  assert.equal(autoEv.auto, true);

  // Host force (endRound) during turn auto-pulls next chamber
  assert.equal(handleHostAction(st, { type: 'endRound' }, 28000).ok, true);
  assert.equal(st.chamberIndex, 2);

  // Pull both live rounds to reach round_end, then host endRound advances to Round 2
  handleHostAction(st, { type: 'endRound' }, 29000);
  handleHostAction(st, { type: 'endRound' }, 30000);
  assert.equal(st.step, 'round_end');
  assert.equal(st.awaitingNextRound, true);
  assert.equal(handleHostAction(st, { type: 'endRound' }, 31000).ok, true);
  assert.equal(st.round, 2);
  assert.equal(st.step, 'turn');
});

// ---------------------------------------------------------------------------
// 6. Mid-game excludePlayer (turn handoff, bullet recalibration, win trigger)
// ---------------------------------------------------------------------------

test('excludePlayer advances turn, recalibrates excess bullets, and ends game when <= 1 alive', () => {
  const st = createGame({ players: makePlayers(6), now: 1000, rng: makeRng(21) });
  beginRound1(st, 2000);
  st.cylinder = ['live', 'live', 'blank', 'blank', 'blank', 'blank'];
  st.bulletsLoaded = 2;

  // Exclude current actor -> turn advances to next alive
  const cur = st.currentPlayerId;
  const next = st.order[1];
  assert.equal(excludePlayer(st, cur, 2500).ok, true);
  assert.equal(st.players[cur].excluded, true);
  assert.equal(st.players[cur].alive, false);
  assert.equal(st.currentPlayerId, next);

  // Exclude 3 more players so only 2 alive remain -> unfired bullets (2) must recalibrate to <= 1 (alive - 1)!
  assert.equal(excludePlayer(st, st.order[2], 2600).ok, true);
  assert.equal(excludePlayer(st, st.order[3], 2700).ok, true);
  assert.equal(excludePlayer(st, st.order[4], 2800).ok, true);

  const aliveNow = st.order.filter((id) => st.players[id].alive && !st.players[id].excluded);
  assert.equal(aliveNow.length, 2);
  const unfiredLive = st.cylinder.slice(st.chamberIndex).filter((c) => c === 'live').length;
  assert.ok(unfiredLive <= aliveNow.length - 1, `unfired live (${unfiredLive}) must be <= ${aliveNow.length - 1}`);
  assert.equal(st.ended, false);

  // Exclude 1 more alive player -> only 1 survivor left -> game ends immediately!
  assert.equal(excludePlayer(st, aliveNow[0], 2900).ok, true);
  assert.equal(isEnded(st), true);
  assert.equal(st.result.winnerId, aliveNow[1]);
  assert.equal(st.result.points[cur], 0, 'excluded players get 0 points');
});

// ---------------------------------------------------------------------------
// 7. Full Bot-Driven Games (6, 8, 9, 12 players) + Payouts + JSON Round-Trip
// ---------------------------------------------------------------------------

function runFullBotGame(playerCount, { tactics = 1, seed = 101, jsonRoundTripEveryTurn = false } = {}) {
  const rng = makeRng(seed);
  let state = createGame({
    players: makePlayers(playerCount),
    options: { turnSeconds: 25, tactics },
    now: 1000,
    rng,
  });
  let now = 2000;
  beginRound1(state, now);

  let steps = 0;
  while (!isEnded(state) && steps < 500) {
    steps += 1;
    now += 1000;

    if (jsonRoundTripEveryTurn) {
      state = JSON.parse(JSON.stringify(state));
    }

    const pub = publicView(state);
    assert.ok(pub.host && typeof pub.host.stepLabel === 'string');
    assert.ok(Array.isArray(pub.host.stats) && pub.host.stats.length >= 3);
    assert.ok(Array.isArray(pub.host.feed) && pub.host.feed.length >= 1);
    assert.ok(Array.isArray(pub.host.roster) && pub.host.roster.length === playerCount);

    if (state.awaitingNextRound) {
      const hr = handleHostAction(state, { type: 'startRound' }, now);
      assert.equal(hr.ok, true);
      continue;
    }

    const curId = state.currentPlayerId;
    assert.ok(curId, 'currentPlayerId must be set during turn');
    const pv = playerView(state, curId);
    const proposed = bot.actions(pv, { rng });
    assert.ok(Array.isArray(proposed) && proposed.length >= 1, 'bot must propose an action on its turn');
    const act = proposed[0];
    assert.ok(typeof bot.describe(act, pv) === 'string' && bot.describe(act, pv).length > 0);
    const res = handleAction(state, curId, act, now);
    assert.equal(res.ok, true, `bot action ${act.type} failed: ${res.error}`);
  }

  assert.equal(isEnded(state), true, `game with ${playerCount} players must complete`);
  const res = state.result;
  assert.ok(res);
  assert.equal(res.winner, 'champion');
  assert.ok(res.winnerLabel.includes(res.winnerName));
  assert.ok(res.headline.length > 0);
  assert.ok(res.subline.length > 0);
  assert.equal(res.players.length, playerCount);

  // Exactly 1 survivor ranked 1st
  assert.equal(res.players[0].rank, 1);
  assert.equal(res.players[0].alive, true);
  assert.equal(res.players.filter((p) => p.alive).length, 1);

  // Verify exact game-night payouts: 1st +4, 2nd +2, 3rd +1, second-last -1, last -2, others 0
  for (const p of res.players) {
    const expectedPts = payoutFor(p.rank, playerCount);
    assert.equal(p.points, expectedPts, `rank ${p.rank}/${playerCount} payout mismatch`);
    assert.equal(res.points[p.id], expectedPts);
    assert.equal(typeof p.score, 'number');
    assert.equal(typeof p.detail, 'string');
  }
  assert.equal(res.players[0].points, 4);
  assert.equal(res.players[1].points, 2);
  assert.equal(res.players[2].points, 1);
  assert.equal(res.players[playerCount - 2].points, -1);
  assert.equal(res.players[playerCount - 1].points, -2);

  return state;
}

for (const count of [6, 8, 9, 12]) {
  test(`full bot-driven tactical game completes cleanly for ${count} players`, () => {
    runFullBotGame(count, { tactics: 1, seed: 1000 + count * 37, jsonRoundTripEveryTurn: count === 8 });
  });
}

test('full bot-driven classic mode game completes cleanly for 6 players', () => {
  runFullBotGame(6, { tactics: 0, seed: 777 });
});

test('JSON round-trip serialization preserves deterministic progression', () => {
  const s1 = createGame({ players: makePlayers(8), now: 1000, rng: makeRng(2026) });
  const s2 = createGame({ players: makePlayers(8), now: 1000, rng: makeRng(2026) });
  beginRound1(s1, 2000);
  beginRound1(s2, 2000);

  let a = s1;
  let b = JSON.parse(JSON.stringify(s2));
  let now = 3000;

  for (let i = 0; i < 40 && !isEnded(a); i++) {
    now += 500;
    if (a.awaitingNextRound) {
      handleHostAction(a, { type: 'startRound' }, now);
      handleHostAction(b, { type: 'startRound' }, now);
    } else {
      const act = i === 1 ? { type: 'spin' } : { type: 'pull' };
      handleAction(a, a.currentPlayerId, act, now);
      handleAction(b, b.currentPlayerId, act, now);
    }
    b = JSON.parse(JSON.stringify(b));
    assert.deepEqual(b.cylinder, a.cylinder);
    assert.equal(b.currentPlayerId, a.currentPlayerId);
    assert.equal(b.round, a.round);
    assert.equal(b.step, a.step);
  }
});

test('content helpers produce valid slides, rules, tips, and event metadata', () => {
  const slides = tvSlides();
  assert.ok(slides.length >= 4);
  assert.ok(renderRulesHTML({ playersCount: 8 }).includes('3 live rounds'));
  assert.ok(renderTipsHTML().includes('Peek'));
  assert.equal(publicEventMeta({ type: 'secret_action', text: 'Someone secretly checked the chamber…' }).badge, 'PEEK');
  assert.equal(publicEventMeta({ type: 'shot_live', actorNumber: 2, actorName: 'Bob', aliveRemaining: 5 }).badge, 'BANG');
});
