import test from 'node:test';
import assert from 'node:assert/strict';

import engine, {
  MIN_PLAYERS,
  MAX_PLAYERS,
  EXTRA_OPEN_COST,
  EXTRA_SECRET_COST,
  FIRING_AIM_MS,
  FIRING_BLANK_HOLD_MS,
  FIRING_LIVE_HOLD_MS,
  bulletCountFor,
  chamberLabel,
  chamberForSeat,
  seatForChamber,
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

function makePlayers(n, sessionPoints = 0) {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
    sessionPoints,
  }));
}

// ---------------------------------------------------------------------------
// 1. Metadata, Player Bounds (3–12) & Bullet Scaling (≤5 → 1, 6+ → 2)
// ---------------------------------------------------------------------------

test('meta contract supports 3–12 players and tournament batching', () => {
  assert.equal(MIN_PLAYERS, 3);
  assert.equal(MAX_PLAYERS, 12);
  assert.equal(EXTRA_OPEN_COST, 1);
  assert.equal(EXTRA_SECRET_COST, 2);
  assert.equal(meta.id, 'russian-roulette');
  assert.equal(meta.minPlayers, 3);
  assert.equal(meta.maxPlayers, 12);
  assert.equal(meta.playersLabel, '3–12 players');
  assert.deepEqual(meta.tournament, {
    idealBatchSize: 6,
    maxBatchSize: 8,
    minBatchSize: 3,
  });
  assert.equal(engine.meta.id, 'russian-roulette');
});

test('bulletCountFor: 3–5 alive loads 1 bullet; 6–12 alive loads 2 bullets', () => {
  assert.equal(bulletCountFor(1), 0);
  assert.equal(bulletCountFor(2), 1);
  assert.equal(bulletCountFor(3), 1);
  assert.equal(bulletCountFor(4), 1);
  assert.equal(bulletCountFor(5), 1);
  for (let n = 6; n <= 12; n++) {
    assert.equal(bulletCountFor(n), 2, `bulletCountFor(${n}) must be 2`);
  }
});

test('createGame enforces MIN_PLAYERS = 3 and MAX_PLAYERS = 12', () => {
  assert.throws(() => createGame({ players: makePlayers(2) }), /at least 3/i);
  assert.throws(() => createGame({ players: makePlayers(13) }), /at most 12/i);

  for (const n of [3, 5, 6, 12]) {
    const st = createGame({ players: makePlayers(n), rng: makeRng(n) });
    assert.equal(st.order.length, n);
    assert.deepEqual(
      st.order.map((id) => st.players[id].number),
      Array.from({ length: n }, (_, i) => i + 1),
    );
  }
});

// ---------------------------------------------------------------------------
// 2. Chamber Labels, Alignment & Snake Turn Order (#1 → #N → #1)
// ---------------------------------------------------------------------------

test('initial alignment maps A→#1..M→#M and snake order runs #1→#N then #N→#1', () => {
  const st = createGame({ players: makePlayers(4), now: 1000, rng: makeRng(42) });
  beginRound1(st, 2000);

  assert.equal(st.step, 'modify');
  assert.equal(st.chambers.length, 4);
  assert.equal(st.bulletsLoaded, 1);

  // Check initial alignment: A->seat0, B->seat1, C->seat2, D->seat3
  for (let i = 0; i < 4; i++) {
    assert.equal(chamberLabel(chamberForSeat(i, 0, 4)), chamberLabel(i));
    assert.equal(seatForChamber(i, 0, 4), i);
  }
  // Rotating 1 step CW shifts Chamber A (0) to seat 1, and Chamber D (3) to seat 0
  assert.equal(seatForChamber(0, 1, 4), 1);
  assert.equal(chamberForSeat(0, 1, 4), 3);

  // Verify exact snake turn schedule: [#1, #2, #3, #4, #4, #3, #2, #1]
  const expectedOrder = [...st.order, ...st.order.slice().reverse()];
  assert.deepEqual(
    st.turnSchedule.map((s) => s.playerId),
    expectedOrder,
  );
  assert.deepEqual(
    st.turnSchedule.map((s) => s.pass),
    [1, 1, 1, 1, 2, 2, 2, 2],
  );

  // Pass through all 8 turns -> automatically enters firing phase!
  for (let i = 0; i < expectedOrder.length; i++) {
    assert.equal(st.currentPlayerId, expectedOrder[i]);
    const res = handleAction(st, expectedOrder[i], { type: 'end_turn' }, 3000 + i * 100);
    assert.equal(res.ok, true);
  }
  assert.equal(st.step, 'firing');
  assert.equal(st.firingIndex, 0);
});

// ---------------------------------------------------------------------------
// 3. Peek Count Enforcement (2 for 6+ alive, 1 for ≤5) & Zero-Leak Redaction
// ---------------------------------------------------------------------------

test('peek requires 2 distinct chambers for 6+ players and 1 chamber for <=5; secret peek never leaks', () => {
  // 6 players -> 2 bullets -> MUST pick 2 distinct chambers
  const st6 = createGame({ players: makePlayers(6), now: 1000, rng: makeRng(77) });
  beginRound1(st6, 2000);
  st6.chambers = ['live', 'blank', 'blank', 'live', 'blank', 'blank'];
  const p1 = st6.currentPlayerId;
  const p2 = st6.order[1];

  // Reject 1 chamber or duplicate chamber when 2 bullets loaded
  assert.equal(handleAction(st6, p1, { type: 'peek', visibility: 'secret', chambers: [0] }, 2100).ok, false);
  assert.equal(handleAction(st6, p1, { type: 'peek', visibility: 'secret', chambers: [0, 0] }, 2100).ok, false);

  // Secret peek of A (0) and B (1) succeeds
  const sp = handleAction(st6, p1, { type: 'peek', visibility: 'secret', chambers: ['A', 'B'] }, 2200);
  assert.equal(sp.ok, true);
  assert.deepEqual(sp.results, [
    { index: 0, label: 'A', state: 'live' },
    { index: 1, label: 'B', state: 'blank' },
  ]);

  // Verify strict zero-leak redaction in publicView and other playerView
  const pub = publicView(st6);
  const pvActor = playerView(st6, p1);
  const pvOther = playerView(st6, p2);

  assert.equal(pub.cylinder.chambers[0].publicState, null);
  assert.equal(pub.cylinder.chambers[1].publicState, null);
  assert.ok(!JSON.stringify(pub).includes('"live"'), 'publicView must not leak secret live chamber');
  assert.ok(!JSON.stringify(pub).includes('"blank"'), 'publicView must not leak secret blank chamber');
  assert.equal(pvActor.you.secretLog.length, 1);
  assert.match(pvActor.you.secretLog[0].text, /A: LIVE/);
  assert.equal(pvOther.you.secretLog.length, 0);

  // Open peek announces WHICH chambers were checked publicly, NEVER the live/blank results!
  // Only the acting player gets the answer privately on their phone.
  const op = handleAction(st6, p1, { type: 'peek', visibility: 'open', chambers: [3, 4] }, 2300);
  assert.equal(op.ok, true);
  assert.deepEqual(op.results, [
    { index: 3, label: 'D', state: 'live' },
    { index: 4, label: 'E', state: 'blank' },
  ]);
  const pub2 = publicView(st6);
  const pvActor2 = playerView(st6, p1);
  const pvOther2 = playerView(st6, p2);
  assert.equal(pub2.cylinder.chambers[3].publicState, null, 'open peek must NOT expose chamber state on TV');
  assert.equal(pub2.cylinder.chambers[4].publicState, null, 'open peek must NOT expose chamber state on TV');
  assert.ok(!JSON.stringify(pub2).includes('"live"'), 'publicView must not leak open peek live chamber');
  assert.ok(!JSON.stringify(pub2).includes('"blank"'), 'publicView must not leak open peek blank chamber');
  const openPeekEv = pub2.events.find((e) => e.type === 'open_peek');
  assert.ok(openPeekEv, 'open_peek event must be announced');
  assert.deepEqual(openPeekEv.chambers, ['D', 'E']);
  assert.equal(openPeekEv.results, undefined, 'open_peek public event must not carry results');
  assert.equal(pvActor2.you.secretLog.length, 2, 'actor receives open peek answer privately on phone');
  assert.equal(pvActor2.you.secretLog[1].visibility, 'open');
  assert.match(pvActor2.you.secretLog[1].text, /D: LIVE/);
  assert.equal(pvOther2.you.secretLog.length, 0, 'other players must not receive actor open peek results');

  // 4 players -> 1 bullet -> MUST pick exactly 1 chamber
  const st4 = createGame({ players: makePlayers(4), now: 1000, rng: makeRng(88) });
  beginRound1(st4, 2000);
  const a1 = st4.currentPlayerId;
  assert.equal(handleAction(st4, a1, { type: 'peek', visibility: 'open', chambers: [0, 1] }, 2100).ok, false);
  assert.equal(handleAction(st4, a1, { type: 'peek', visibility: 'open', chambers: [2] }, 2200).ok, true);
});

// ---------------------------------------------------------------------------
// 4. Open & Secret Rotate + Move Bullet + Silent Extra Secret Purchase & Settlement
// ---------------------------------------------------------------------------

test('open vs secret rotate/move_bullet, silent 2-pt extra secret buy, and deferred end-of-game deduction', () => {
  const st = createGame({ players: makePlayers(3, 5), now: 1000, rng: makeRng(19) });
  beginRound1(st, 2000);
  // Deterministic 3-chamber cylinder: [live (A), blank (B), blank (C)]
  st.chambers = ['live', 'blank', 'blank'];
  const p1 = st.order[0];
  const p2 = st.order[1];
  const p3 = st.order[2];

  // p1 uses free OPEN move to shift bullet A → B (right) — announces action publicly, keeps chamber state hidden!
  const mvOpen = handleAction(st, p1, { type: 'move_bullet', visibility: 'open', chamber: 'A', direction: 'right' }, 2100);
  assert.equal(mvOpen.ok, true);
  assert.equal(mvOpen.moved, true);
  assert.deepEqual(st.chambers, ['blank', 'live', 'blank']);
  assert.equal(publicView(st).cylinder.chambers[0].publicState, null, 'open move_bullet must not reveal chamber state on TV');
  assert.equal(publicView(st).cylinder.chambers[1].publicState, null, 'open move_bullet must not reveal chamber state on TV');
  const openMoveEv = publicView(st).events.find((e) => e.type === 'open_move_bullet');
  assert.equal(openMoveEv.moved, undefined, 'open_move_bullet public event must not reveal whether bullet moved');
  assert.equal(playerView(st, p1).you.secretLog.length, 1, 'actor gets open shift result privately');

  // p1 uses free SECRET move to rotate 1 step CW (so true rotationOffset=1, publicRotationOffset stays 0!)
  const rotSec = handleAction(st, p1, { type: 'rotate', visibility: 'secret', direction: 'cw' }, 2200);
  assert.equal(rotSec.ok, true);
  assert.equal(st.rotationOffset, 1);
  assert.equal(st.publicRotationOffset, 0, 'secret rotate must not change publicRotationOffset during modify');
  assert.equal(st.players[p1].secretMovesLeft, 0);

  // p1 buys an EXTRA OPEN move (1 pt) -> announced publicly!
  const buyOpen = handleAction(st, p1, { type: 'buy_extra_open' }, 2300);
  assert.equal(buyOpen.ok, true);
  assert.equal(st.players[p1].openMovesLeft, 1);
  assert.ok(st.events.some((e) => e.type === 'extra_open_bought' && e.actorId === p1));

  // Snapshot publicView BEFORE p1 silently buys an EXTRA SECRET move (2 pts)
  const eventsBeforeSecretBuy = st.events.length;
  const pubBeforeSecretBuy = JSON.stringify(publicView(st));
  const otherBeforeSecretBuy = JSON.stringify(playerView(st, p2));

  const buySecret = handleAction(st, p1, { type: 'buy_extra_secret' }, 2400);
  assert.equal(buySecret.ok, true);
  assert.equal(buySecret.silent, true);
  assert.equal(st.players[p1].secretMovesLeft, 1);
  assert.equal(st.players[p1].spentPoints, 3); // 1 open + 2 secret

  // CRITICAL: ZERO events added and ZERO diff in publicView or p2's view!
  assert.equal(st.events.length, eventsBeforeSecretBuy, 'buy_extra_secret must emit NO public event');
  assert.equal(JSON.stringify(publicView(st)), pubBeforeSecretBuy, 'buy_extra_secret must NOT alter publicView');
  assert.equal(JSON.stringify(playerView(st, p2)), otherBeforeSecretBuy, 'buy_extra_secret must NOT alter rival view');

  // p1 uses bought SECRET move to move bullet B → C (right)
  const mvSec = handleAction(st, p1, { type: 'move_bullet', visibility: 'secret', chamber: 'B', direction: 'right' }, 2500);
  assert.equal(mvSec.ok, true);
  assert.equal(mvSec.moved, true);
  assert.deepEqual(st.chambers, ['blank', 'blank', 'live']);

  // End all 6 snake turns so firing starts (with true rotationOffset = 1, Chamber C=2 points at seat (2+1)%3 = 0 -> p1!)
  for (let i = 0; i < 6; i++) {
    assert.equal(handleAction(st, st.currentPlayerId, { type: 'end_turn' }, 2600 + i * 50).ok, true);
  }
  assert.equal(st.step, 'firing');
  assert.equal(st.publicRotationOffset, 1, 'firing reveals true rotation alignment');

  // Host presses Start Firing ONCE -> gun auto-rotates & fires clockwise #1 (p1), #2 (p2), #3 (p3) via onTimer!
  assert.equal(st.firingActive, false);
  assert.equal(st.firingSubstep, 'ready');
  const startFire = handleHostAction(st, { type: 'fireNext' }, 3000);
  assert.equal(startFire.ok, true);
  assert.equal(st.firingActive, true);
  assert.equal(st.firingSubstep, 'aiming');
  assert.equal(st.timer.endsAt, 3000 + FIRING_AIM_MS);

  // Beat 1: Aim completes -> fires at Seat 0 (p1), Chamber C = LIVE -> p1 eliminated + 5s reaction hold!
  let tNow = 3000 + FIRING_AIM_MS;
  onTimer(st, tNow);
  assert.equal(st.firingSubstep, 'result');
  assert.equal(st.firingResults[0].chamberLabel, 'C');
  assert.equal(st.firingResults[0].outcome, 'live');
  assert.equal(st.players[p1].alive, false);
  assert.equal(st.timer.endsAt, tNow + FIRING_LIVE_HOLD_MS);

  // Hold completes -> gun automatically swings to Seat 1 (p2)!
  tNow += FIRING_LIVE_HOLD_MS;
  onTimer(st, tNow);
  assert.equal(st.firingSubstep, 'aiming');
  assert.equal(st.firingIndex, 1);

  // Beat 2: Aim completes -> fires at Seat 1 (p2), Chamber A = BLANK + 3.8s relief hold!
  tNow += FIRING_AIM_MS;
  onTimer(st, tNow);
  assert.equal(st.firingResults[1].chamberLabel, 'A');
  assert.equal(st.firingResults[1].outcome, 'blank');
  assert.equal(st.timer.endsAt, tNow + FIRING_BLANK_HOLD_MS);

  // Hold completes -> gun swings to Seat 2 (p3)!
  tNow += FIRING_BLANK_HOLD_MS;
  onTimer(st, tNow);
  assert.equal(st.firingSubstep, 'aiming');
  assert.equal(st.firingIndex, 2);

  // Beat 3: Aim completes -> fires at Seat 2 (p3), Chamber B = BLANK; hold finishes Round 1!
  tNow += FIRING_AIM_MS;
  onTimer(st, tNow);
  assert.equal(st.firingResults[2].chamberLabel, 'B');
  assert.equal(st.firingResults[2].outcome, 'blank');
  tNow += FIRING_BLANK_HOLD_MS;
  onTimer(st, tNow);
  assert.equal(st.step, 'round_end');
  assert.equal(st.awaitingNextRound, true);

  // Round 2: 2 survivors -> 2 chambers, 1 live bullet -> play to game end via Start Firing + onTimer
  assert.equal(handleHostAction(st, { type: 'startRound' }, tNow + 1000).ok, true);
  assert.equal(st.chambers.length, 2);
  assert.equal(st.bulletsLoaded, 1);
  // Skip 4 snake turns (2 survivors × 2 passes)
  for (let i = 0; i < 4; i++) {
    handleAction(st, st.currentPlayerId, { type: 'end_turn' }, tNow + 1100 + i * 50);
  }
  assert.equal(st.step, 'firing');
  let ft = tNow + 2000;
  handleHostAction(st, { type: 'fireNext' }, ft);
  for (let k = 0; k < 10 && !isEnded(st); k++) {
    ft = st.timer.endsAt;
    onTimer(st, ft);
  }

  assert.equal(isEnded(st), true);
  // Verify deferred settlement: p1 finished 3rd/3 (last = -2 payout) MINUS 3 spent points = -5!
  const p1Res = st.result.players.find((r) => r.id === p1);
  assert.equal(p1Res.rank, 3);
  assert.equal(p1Res.payout, payoutFor(3, 3)); // -2
  assert.equal(p1Res.spentPoints, 3);
  assert.equal(p1Res.spentOpenPoints, 1);
  assert.equal(p1Res.spentSecretPoints, 2);
  assert.equal(p1Res.points, -5);
  assert.equal(st.result.points[p1], -5);
});

test('cannot buy extra moves without enough cumulative game points', () => {
  const st = createGame({ players: makePlayers(4, 1), now: 1000, rng: makeRng(5) });
  beginRound1(st, 2000);
  const actor = st.currentPlayerId;
  // 1 point available: cannot buy 2-pt extra secret move
  assert.equal(handleAction(st, actor, { type: 'buy_extra_secret' }, 2100).ok, false);
  // Can buy 1-pt extra open move
  assert.equal(handleAction(st, actor, { type: 'buy_extra_open' }, 2200).ok, true);
  // 0 points remaining: cannot buy another open move
  assert.equal(handleAction(st, actor, { type: 'buy_extra_open' }, 2300).ok, false);
});

// ---------------------------------------------------------------------------
// 5. Timers, Pause/Resume & Mid-Game Exclusion
// ---------------------------------------------------------------------------

test('onTimer skips expired turn; pause freezes timer; excludePlayer skips & ends when 1 survivor left', () => {
  const st = createGame({ players: makePlayers(3), options: { turnSeconds: 45 }, now: 1000, rng: makeRng(11) });
  beginRound1(st, 2000);
  const first = st.currentPlayerId;
  const second = st.order[1];

  // Pause at t=10000 (37s remaining out of 45s)
  assert.equal(handleHostAction(st, { type: 'pause' }, 10000).ok, true);
  assert.equal(st.timer.paused, true);
  assert.equal(handleAction(st, first, { type: 'end_turn' }, 11000).ok, false);
  onTimer(st, 99999);
  assert.equal(st.currentPlayerId, first);

  // Resume at t=20000 -> expires at 57000 -> auto-skips to second
  assert.equal(handleHostAction(st, { type: 'resume' }, 20000).ok, true);
  onTimer(st, 57000);
  assert.equal(st.currentPlayerId, second);

  // Also verify 5-minute deep strategy option (300s) is accepted
  const stDeep = createGame({ players: makePlayers(3), options: { turnSeconds: 300 }, now: 1000, rng: makeRng(12) });
  assert.equal(stDeep.options.turnSeconds, 300);
  assert.equal(stDeep.roundMs, 300000);

  // Exclude second -> advances turn; exclude first -> only 1 survivor left -> game ends
  assert.equal(excludePlayer(st, second, 33000).ok, true);
  assert.equal(st.ended, false);
  assert.equal(excludePlayer(st, first, 34000).ok, true);
  assert.equal(isEnded(st), true);
  assert.equal(st.result.winnerId, st.order[2]);
  assert.equal(st.result.points[second], 0);
});

// ---------------------------------------------------------------------------
// 6. Full Bot-Driven Games Across 3, 5, 6, 8, and 12 Players + JSON Round-Trip
// ---------------------------------------------------------------------------

function runFullBotGame(playerCount, { seed = 101, jsonRoundTrip = false } = {}) {
  const rng = makeRng(seed);
  let state = createGame({
    players: makePlayers(playerCount, 3),
    options: { turnSeconds: 60 },
    now: 1000,
    rng,
  });
  let now = 2000;
  beginRound1(state, now);

  let steps = 0;
  while (!isEnded(state) && steps < 800) {
    steps += 1;
    now += 500;
    if (jsonRoundTrip) state = JSON.parse(JSON.stringify(state));

    const pub = publicView(state);
    assert.ok(pub.host && typeof pub.host.stepLabel === 'string');
    assert.ok(Array.isArray(pub.host.stats) && pub.host.stats.length >= 3);

    if (state.step === 'firing') {
      assert.ok(pub.host.primaryAction?.type === 'fireNext');
      const r = handleHostAction(state, { type: 'fireNext' }, now);
      assert.equal(r.ok, true);
      continue;
    }
    if (state.awaitingNextRound) {
      const r = handleHostAction(state, { type: 'startRound' }, now);
      assert.equal(r.ok, true);
      continue;
    }

    const curId = state.currentPlayerId;
    assert.ok(curId, 'currentPlayerId must be set during modify');
    const pv = playerView(state, curId);
    const proposed = bot.actions(pv, { rng });
    assert.ok(Array.isArray(proposed) && proposed.length >= 1, 'bot must propose an action');
    for (const act of proposed) {
      assert.ok(typeof bot.describe(act, pv) === 'string');
      const res = handleAction(state, curId, act, now);
      assert.equal(res.ok, true, `bot action ${act.type} failed: ${res.error}`);
      if (state.currentPlayerId !== curId || state.step !== 'modify') break;
    }
  }

  assert.equal(isEnded(state), true, `${playerCount}-player bot game must finish cleanly`);
  assert.equal(state.result.players.filter((p) => p.alive).length, 1);
  assert.equal(state.result.players[0].rank, 1);
  assert.equal(state.result.players[0].alive, true);
  return state;
}

for (const count of [3, 5, 6, 8, 12]) {
  test(`full bot-driven Cylinder Strategy game completes cleanly for ${count} players`, () => {
    runFullBotGame(count, { seed: 2000 + count * 31, jsonRoundTrip: count === 6 });
  });
}

// ---------------------------------------------------------------------------
// 7. Content & Action Descriptor Helpers
// ---------------------------------------------------------------------------

test('content helpers & describePlayerAction produce clean output', () => {
  const slides = tvSlides();
  assert.ok(slides.length >= 3);
  assert.ok(renderRulesHTML({ playersCount: 6 }).includes('2 live bullets'));
  assert.ok(renderRulesHTML({ playersCount: 4 }).includes('1 live bullet'));
  assert.ok(renderTipsHTML().includes('Secret Move'));

  const openMeta = publicEventMeta({ type: 'open_peek', actorNumber: 1, actorName: 'A', chambers: ['A', 'D'] });
  assert.equal(openMeta.badge, 'OPEN PEEK');
  assert.match(openMeta.title, /Chamber A & D/);
  assert.ok(!/LIVE|BLANK/i.test(openMeta.title + ' ' + openMeta.sub));
  assert.equal(publicEventMeta({ type: 'secret_move', actorNumber: 2, actorName: 'B' }).badge, 'SECRET');
  assert.equal(publicEventMeta({ type: 'shot_live', actorNumber: 3, actorName: 'C', chamberLabel: 'D', aliveRemaining: 4 }).badge, 'BANG!');
  assert.equal(publicEventMeta({ type: 'shot_blank', actorNumber: 4, actorName: 'D', chamberLabel: 'E' }).badge, 'CLICK');

  const st = createGame({ players: makePlayers(4), rng: makeRng(3) });
  beginRound1(st, 1000);
  const actor = st.currentPlayerId;
  assert.match(describePlayerAction(st, actor, { type: 'rotate', visibility: 'secret', direction: 'cw' }).text, /SECRET.*rotated/i);
  assert.match(describePlayerAction(st, actor, { type: 'buy_extra_secret' }).text, /secretly bought/i);
});
