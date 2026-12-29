import test from 'node:test';
import assert from 'node:assert/strict';
import {
  meta,
  createGame,
  beginRound1,
  handleAction,
  handleHostAction,
  onTimer,
  excludePlayer,
  publicView,
  playerView,
  evaluateEquation,
  bestEquationFor,
  describePlayerAction,
  payoutFor,
  HIGH_TARGET,
  LOW_TARGET,
} from '../public/games/equation-high-low/engine.js';
import bot from '../public/games/equation-high-low/bot.js';

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'Player ' + i }));
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function setup(n = 4, options = {}, seed = 0x123456) {
  const s = createGame({
    players: makePlayers(n),
    options: { hands: 4, startChips: 30, betSeconds: 35, buildSeconds: 60, ...options },
    now: 1000,
    rng: mulberry32(seed),
  });
  // Deterministic seats 1..n in tests
  s.order = makePlayers(n).map((p) => p.id);
  s.order.forEach((id, i) => {
    s.players[id].seat = i + 1;
  });
  return s;
}

function checkThroughStreet(s, now = 3000) {
  let guard = 0;
  while ((s.step === 'bet1' || s.step === 'bet2') && guard++ < 40) {
    const cur = s.currentId;
    const p = s.players[cur];
    const toCall = Math.max(0, s.currentBet - p.streetBet);
    const res = handleAction(s, cur, { type: toCall > 0 ? 'call' : 'check' }, (now += 10));
    assert.equal(res.ok, true, res.error);
  }
  return now;
}

test('meta contract & payout table', () => {
  assert.equal(meta.id, 'equation-high-low');
  assert.equal(meta.minPlayers, 2);
  assert.equal(meta.maxPlayers, null);
  assert.ok(meta.optionDefs.length >= 4);
  assert.equal(payoutFor(1, 2), 4);
  assert.equal(payoutFor(2, 2), -2);
  assert.deepEqual([1, 2, 3, 4, 5, 6].map((r) => payoutFor(r, 6)), [4, 2, 1, 0, -1, -2]);
});

test('evaluateEquation: order of operations, √ support, and strict validation', () => {
  const hand = [
    { id: 'c0', value: 10, color: 'gold', hidden: true },
    { id: 'c1', value: 9, color: 'silver', hidden: false },
    { id: 'c2', value: 2, color: 'bronze', hidden: false },
    { id: 'c3', value: 0, color: 'dirt', hidden: false },
  ];
  // 10 + 9 * 2 - 0 = 28 (multiplication before addition!)
  const mulRes = evaluateEquation(hand, ['+', '-', '*', '/'], false, {
    cardIds: ['c0', 'c1', 'c2', 'c3'],
    ops: ['+', '*', '-'],
    sqrtIndex: null,
  });
  assert.equal(mulRes.ok, true);
  assert.equal(mulRes.value, 28);
  assert.equal(mulRes.text, '10 + 9 × 2 − 0');

  // With √ on card index 1 (√9 = 3): 10 + √9 * 2 - 0 = 16
  const sqrtRes = evaluateEquation(hand, ['+', '-', '*', '/'], true, {
    cardIds: ['c0', 'c1', 'c2', 'c3'],
    ops: ['+', '*', '-'],
    sqrtIndex: 1,
  });
  assert.equal(sqrtRes.ok, true);
  assert.equal(sqrtRes.value, 16);
  assert.equal(sqrtRes.text, '10 + √9 × 2 − 0');

  // Division by zero rejected!
  const divZero = evaluateEquation(hand, ['+', '-', '/'], false, {
    cardIds: ['c0', 'c1', 'c2', 'c3'],
    ops: ['+', '-', '/'],
    sqrtIndex: null,
  });
  assert.equal(divZero.ok, false);
  assert.match(divZero.error, /divide by zero/i);

  // Unauthorized × or √ rejected!
  assert.equal(
    evaluateEquation(hand, ['+', '-', '/'], false, {
      cardIds: ['c0', 'c1', 'c2', 'c3'],
      ops: ['+', '*', '-'],
      sqrtIndex: null,
    }).ok,
    false,
  );
  assert.equal(
    evaluateEquation(hand, ['+', '-', '/'], false, {
      cardIds: ['c0', 'c2', 'c3', 'c1'],
      ops: ['+', '-', '/'],
      sqrtIndex: 1,
    }).ok,
    false,
  );

  // Duplicate card or duplicate operator rejected!
  assert.equal(
    evaluateEquation(hand, ['+', '-', '/'], false, {
      cardIds: ['c0', 'c0', 'c2', 'c1'],
      ops: ['+', '-', '/'],
      sqrtIndex: null,
    }).ok,
    false,
  );
  assert.equal(
    evaluateEquation(hand, ['+', '-', '/'], false, {
      cardIds: ['c0', 'c2', 'c3', 'c1'],
      ops: ['+', '+', '/'],
      sqrtIndex: null,
    }).ok,
    false,
  );
});

test('bestEquationFor finds exact 20 and exact 1 when constructible', () => {
  const hand = [
    { id: 'c0', value: 8, color: 'gold', hidden: true },
    { id: 'c1', value: 4, color: 'silver', hidden: false },
    { id: 'c2', value: 2, color: 'bronze', hidden: false },
    { id: 'c3', value: 1, color: 'dirt', hidden: false },
  ];
  const hi = bestEquationFor(hand, ['+', '-', '*', '/'], false, HIGH_TARGET);
  assert.ok(hi && hi.ok);
  assert.equal(hi.value, 20);
  const lo = bestEquationFor(hand, ['+', '-', '*', '/'], false, LOW_TARGET);
  assert.ok(lo && lo.ok);
  assert.equal(lo.value, 1);
});

test('strict redaction: hidden card and submitted equations stay private until showdown reveal', () => {
  const s = setup(4);
  beginRound1(s, 2000);
  assert.equal(s.step, 'bet1');

  const pub = publicView(s, { phase: 'playing' });
  for (const p of pub.players) {
    const hidden = p.cards.find((c) => c.hidden);
    assert.ok(hidden, 'each player has 1 hidden card on TV');
    assert.equal(hidden.value, undefined, 'TV never sees hidden card value');
    assert.equal(p.cards.filter((c) => !c.hidden).length, 1, '1 open card on Street 1');
  }

  const p0v = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 4, totalPlayers: 4 });
  assert.equal(p0v.you.hand.length, 2);
  assert.equal(typeof p0v.you.hand[0].value, 'number', 'player sees own hidden card');
  const otherRow = p0v.players.find((x) => x.id === 'p1');
  assert.equal(otherRow.cards.find((c) => c.hidden).value, undefined, 'player never sees rival hidden card');
});

test('uncontested fold: everyone else folds → winner takes pot immediately without revealing hidden card', () => {
  const s = setup(3);
  beginRound1(s, 2000);
  // Dealer is p0 → first actor is p1
  assert.equal(s.currentId, 'p1');
  assert.equal(handleAction(s, 'p1', { type: 'raise', amount: 3 }, 2100).ok, true);
  assert.equal(handleAction(s, 'p2', { type: 'fold' }, 2200).ok, true);
  assert.equal(handleAction(s, 'p0', { type: 'fold' }, 2300).ok, true);

  assert.equal(s.step, 'reveal');
  assert.equal(s.awaitingNextRound, true);
  assert.equal(s.lastReveal.reason, 'fold');
  assert.equal(s.players.p1.chips, 32, 'p1 started with 30, won +2 antes from p0 & p2');
  const pub = publicView(s, { phase: 'playing' });
  const p1Pub = pub.players.find((p) => p.id === 'p1');
  assert.equal(p1Pub.cards.find((c) => c.hidden).value, undefined, 'fold win keeps winner hidden card secret');
});

test('showdown: 50/50 High & Low split pot, color tiebreak, and host startRound advances to Hand 2', () => {
  const s = setup(3, { hands: 4, startChips: 30 });
  beginRound1(s, 2000);
  // Raise 3 by p1, called by p2 and p0 → pot = 3 antes + 9 = 12 chips
  assert.equal(handleAction(s, 'p1', { type: 'raise', amount: 3 }, 2100).ok, true);
  assert.equal(handleAction(s, 'p2', { type: 'call' }, 2200).ok, true);
  assert.equal(handleAction(s, 'p0', { type: 'call' }, 2300).ok, true);
  assert.equal(s.step, 'bet2');
  checkThroughStreet(s, 2400);
  assert.equal(s.step, 'build');
  assert.equal(s.pot, 12);

  // Install deterministic hands to test exact 20, exact 1, and gold > dirt color tie-break!
  // p0 (gold 10) vs p1 (dirt 10) both build 20; p2 builds 1.
  s.players.p0.hand = [
    { id: 'a0', value: 10, color: 'gold', hidden: true },
    { id: 'a1', value: 2, color: 'gold', hidden: false },
    { id: 'a2', value: 1, color: 'silver', hidden: false },
    { id: 'a3', value: 1, color: 'silver', hidden: false },
  ];
  s.players.p0.ops = ['+', '-', '*', '/'];
  s.players.p1.hand = [
    { id: 'b0', value: 10, color: 'dirt', hidden: true },
    { id: 'b1', value: 2, color: 'dirt', hidden: false },
    { id: 'b2', value: 1, color: 'dirt', hidden: false },
    { id: 'b3', value: 1, color: 'dirt', hidden: false },
  ];
  s.players.p1.ops = ['+', '-', '*', '/'];
  s.players.p2.hand = [
    { id: 'c0', value: 6, color: 'bronze', hidden: true },
    { id: 'c1', value: 3, color: 'bronze', hidden: false },
    { id: 'c2', value: 2, color: 'bronze', hidden: false },
    { id: 'c3', value: 1, color: 'bronze', hidden: false },
  ];
  s.players.p2.ops = ['+', '-', '/'];

  // p0 submits 10 * 2 + 1 - 1 = 20 (HIGH)
  assert.equal(
    handleAction(s, 'p0', { type: 'submit_equation', target: 'high', eqHigh: { cardIds: ['a0', 'a1', 'a2', 'a3'], ops: ['*', '+', '-'], sqrtIndex: null } }, 3000).ok,
    true,
  );
  // p1 also submits 10 * 2 + 1 - 1 = 20 (HIGH), lower color tier (dirt < gold)
  assert.equal(
    handleAction(s, 'p1', { type: 'submit_equation', target: 'high', eqHigh: { cardIds: ['b0', 'b1', 'b2', 'b3'], ops: ['*', '+', '-'], sqrtIndex: null } }, 3010).ok,
    true,
  );
  // p2 submits 6 / 3 - 2 + 1 = 1 (LOW)
  assert.equal(
    handleAction(s, 'p2', { type: 'submit_equation', target: 'low', eqLow: { cardIds: ['c0', 'c1', 'c2', 'c3'], ops: ['/', '-', '+'], sqrtIndex: null } }, 3020).ok,
    true,
  );

  assert.equal(s.step, 'reveal');
  assert.equal(s.awaitingNextRound, true);
  assert.equal(s.awaitingRound, 2);
  // Gold tie-break gives High half (6 chips) to p0; Low half (6 chips) to p2!
  assert.deepEqual(s.lastReveal.highWinners.map((w) => w.id), ['p0']);
  assert.deepEqual(s.lastReveal.lowWinners.map((w) => w.id), ['p2']);
  assert.equal(s.players.p0.chips, 32, '30 - 4 + 6 = 32');
  assert.equal(s.players.p1.chips, 26, '30 - 4 + 0 = 26');
  assert.equal(s.players.p2.chips, 32, '30 - 4 + 6 = 32');
  assert.equal(s.players.p0.chips + s.players.p1.chips + s.players.p2.chips, 90, 'total chips strictly conserved');

  // Host starts Hand 2
  assert.equal(handleHostAction(s, { type: 'startRound' }, 4000).ok, true);
  assert.equal(s.round, 2);
  assert.equal(s.step, 'bet1');
  assert.equal(s.awaitingNextRound, false);
});

test('SWING sweep wins 100% of pot; failed SWING wins 0 and yields pot to eligible High/Low contenders', () => {
  // 1. Successful SWING sweep
  {
    const s = setup(2, { hands: 4, startChips: 30 });
    beginRound1(s, 2000);
    checkThroughStreet(s, 2100);
    checkThroughStreet(s, 2200);
    assert.equal(s.step, 'build');
    const pot = s.pot; // 2 chips

    s.players.p0.hand = [
      { id: 'a0', value: 10, color: 'gold', hidden: true },
      { id: 'a1', value: 2, color: 'gold', hidden: false },
      { id: 'a2', value: 1, color: 'gold', hidden: false },
      { id: 'a3', value: 1, color: 'gold', hidden: false },
    ];
    s.players.p0.ops = ['+', '-', '*', '/'];
    s.players.p1.hand = [
      { id: 'b0', value: 5, color: 'dirt', hidden: true },
      { id: 'b1', value: 3, color: 'dirt', hidden: false },
      { id: 'b2', value: 2, color: 'dirt', hidden: false },
      { id: 'b3', value: 2, color: 'dirt', hidden: false },
    ];
    s.players.p1.ops = ['+', '-', '/'];

    // p0 swings: High = 10*2+1-1 = 20; Low = 10/10? Wait: 2 - 1 + 1 - ... 1 - 1 + 2/10? Even cleaner: 2/2 + 1 - 1? We have 10,2,1,1 → 10/10 no, 2/1 + 1 - 10 = -7; 1 + 1 - 2/10 = 1.8 (distance 0.8 from 1!)
    const p0Hi = bestEquationFor(s.players.p0.hand, s.players.p0.ops, false, HIGH_TARGET);
    const p0Lo = bestEquationFor(s.players.p0.hand, s.players.p0.ops, false, LOW_TARGET);
    assert.equal(
      handleAction(s, 'p0', { type: 'submit_equation', target: 'swing', eqHigh: p0Hi, eqLow: p0Lo }, 3000).ok,
      true,
    );
    // p1 aims HIGH with 5 + 3 - 2 / 2 = 7 (loses High to 20, doesn't contest Low)
    assert.equal(
      handleAction(s, 'p1', { type: 'submit_equation', target: 'high', eqHigh: { cardIds: ['b0', 'b1', 'b2', 'b3'], ops: ['+', '-', '/'], sqrtIndex: null } }, 3010).ok,
      true,
    );
    assert.equal(s.lastReveal.reason, 'swing');
    assert.deepEqual(s.lastReveal.swingWinnerIds, ['p0']);
    assert.equal(s.players.p0.chips, 29 + pot);
    assert.equal(s.players.p0.swingsWon, 1);
  }

  // 2. Failed SWING: wins Low but loses High → wins 0!
  {
    const s = setup(2, { hands: 4, startChips: 30 });
    beginRound1(s, 2000);
    checkThroughStreet(s, 2100);
    checkThroughStreet(s, 2200);
    const pot = s.pot;

    s.players.p0.hand = [
      { id: 'a0', value: 5, color: 'dirt', hidden: true },
      { id: 'a1', value: 3, color: 'dirt', hidden: false },
      { id: 'a2', value: 2, color: 'dirt', hidden: false },
      { id: 'a3', value: 1, color: 'dirt', hidden: false },
    ];
    s.players.p0.ops = ['+', '-', '/'];
    s.players.p1.hand = [
      { id: 'b0', value: 10, color: 'gold', hidden: true },
      { id: 'b1', value: 2, color: 'gold', hidden: false },
      { id: 'b2', value: 1, color: 'gold', hidden: false },
      { id: 'b3', value: 1, color: 'gold', hidden: false },
    ];
    s.players.p1.ops = ['+', '-', '*', '/'];

    const p0Hi = bestEquationFor(s.players.p0.hand, s.players.p0.ops, false, HIGH_TARGET); // max ~7.5
    const p0Lo = bestEquationFor(s.players.p0.hand, s.players.p0.ops, false, LOW_TARGET);  // exact 1
    assert.equal(
      handleAction(s, 'p0', { type: 'submit_equation', target: 'swing', eqHigh: p0Hi, eqLow: p0Lo }, 3000).ok,
      true,
    );
    const p1Hi = bestEquationFor(s.players.p1.hand, s.players.p1.ops, false, HIGH_TARGET); // exact 20!
    assert.equal(
      handleAction(s, 'p1', { type: 'submit_equation', target: 'high', eqHigh: p1Hi }, 3010).ok,
      true,
    );
    assert.equal(s.lastReveal.reason, 'showdown');
    assert.deepEqual(s.lastReveal.failedSwingIds, ['p0']);
    assert.equal(s.players.p0.chips, 29, 'failed swing wins 0');
    assert.equal(s.players.p1.chips, 29 + pot, 'p1 takes 100% of pot');
  }
});

test('timers, pause/resume, host force, excludePlayer, and full bot game to final payout', () => {
  const s = setup(4, { hands: 4, startChips: 20 });
  beginRound1(s, 2000);
  // Pause & resume clock
  assert.equal(handleHostAction(s, { type: 'pause' }, 2500).ok, true);
  assert.equal(s.timer.paused, true);
  assert.equal(handleHostAction(s, { type: 'resume' }, 3500).ok, true);
  assert.equal(s.timer.paused, false);
  // Timer expiry auto-checks
  const curBefore = s.currentId;
  onTimer(s, s.timer.endsAt + 10);
  assert.notEqual(s.currentId, curBefore);

  // Exclude a player cleanly mid-game
  assert.equal(excludePlayer(s, 'p3', 4000).ok, true);
  assert.equal(s.order.length, 3);

  // Drive remaining 4 hands using the bot brain
  let now = 5000;
  let guard = 0;
  while (!s.ended && guard++ < 400) {
    if (s.step === 'reveal' && s.awaitingNextRound) {
      assert.equal(handleHostAction(s, { type: 'startRound' }, (now += 10)).ok, true);
      continue;
    }
    let acted = false;
    for (const id of s.order) {
      const pv = playerView(s, id, { phase: 'playing', drawn: true, drawnCount: 3, totalPlayers: 3 });
      const proposed = bot.actions(pv, { rng: mulberry32(guard + 99) });
      const list = Array.isArray(proposed) ? proposed : proposed ? [proposed] : [];
      for (const a of list) {
        const res = handleAction(s, id, a, (now += 10));
        if (res.ok) {
          assert.ok(describePlayerAction(s, id, a));
          acted = true;
          break;
        }
      }
      if (acted) break;
    }
    assert.ok(acted, `bot should act in step ${s.step}`);
  }

  assert.equal(s.ended, true);
  assert.equal(s.result.winner, 'champion');
  assert.equal(s.result.players.length, 3);
  assert.deepEqual(s.result.players.map((p) => p.points), [4, 2, -2]);
});
