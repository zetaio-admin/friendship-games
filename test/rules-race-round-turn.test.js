import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, beginRound1, handleAction, handleHostAction, publicView, playerView,
} from '../public/games/rules-race/engine.js';

// Rules Race has two different clocks:
//   • a ROUND is a full cycle — every active racer takes one turn in it, and
//     the host starts the next round after the round completes;
//   • a TURN is one player's roll inside that round, taken one player at a time.
// These tests lock in the explicit roundNumber / nextRound / turnNumber /
// turnTotal fields and host-panel copy that keep the two separate.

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

function setup(n = 8) {
  const s = createGame({
    players: makePlayers(n),
    options: { trackLength: 14, turnSeconds: 20, prepSeconds: 30 },
    now: 1000,
    rng: mulberry32(0xc0ffee),
  });
  s.order.forEach((id, i) => {
    s.players[id].seat = i + 1;
  });
  return s;
}

function startRace(s, now = 2000) {
  beginRound1(s, now);
  let t = now;
  for (const id of s.order) {
    const rid = 'p_own3_move'; // fires only on a 3, so ESCAPE holds cleanly
    s.players[id].hand = [rid];
    s.hand[id] = [rid];
    const res = handleAction(s, id, { type: 'choose_personal_rule', ruleId: rid }, (t += 10));
    assert.equal(res.ok, true, res.error);
  }
  assert.equal(s.step, 'turn');
}

/** Roll ESCAPE as the current player: stays on tile 0, no rule fires. */
function rollHoldTurn(s, now) {
  const cur = s.players[s.currentId];
  assert.ok(cur, 'there is a current player');
  assert.equal(s.step, 'turn');
  s.diceQueue = ['escape'];
  const res = handleAction(s, cur.id, { type: 'roll' }, now);
  assert.equal(res.ok, true, res.error);
}

const pubCtx = { phase: 'playing' };
const pvCtx = { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 };

test('round vs turn: turns advance one player at a time while the round stays fixed', () => {
  const s = setup(8);
  startRace(s);

  const pub = publicView(s, pubCtx);
  assert.equal(pub.step, 'turn');
  assert.equal(pub.roundNumber, 1, 'Round 1 is the fixed full-round counter');
  assert.equal(pub.nextRound, 1);
  assert.equal(pub.turnNumber, 1, 'first racer is on turn 1');
  assert.equal(pub.turnTotal, 8, 'one turn per active racer this round');
  assert.equal(pub.host.stats.find((x) => x.label === 'Turn')?.value, '1/8');
  assert.match(pub.host.stepLabel, /TURN 1\/8/);
  assert.match(pub.host.hint, /turn/i);
  assert.match(pub.host.hint, /round/i);

  const firstId = pub.currentPlayerId;
  const pv = playerView(s, firstId, pvCtx);
  assert.equal(pv.roundNumber, 1);
  assert.equal(pv.nextRound, 1);
  assert.equal(pv.turnNumber, 1);
  assert.equal(pv.turnTotal, 8);

  const started = s.events.filter((e) => e.type === 'turn_started').at(-1);
  assert.equal(started.raceRound, 1);
  assert.equal(started.turnNumber, 1);
  assert.equal(started.turnTotal, 8);

  // Next racer's turn — still Round 1, now Turn 2 of 8.
  let now = 5000;
  rollHoldTurn(s, (now += 10));
  const pub2 = publicView(s, pubCtx);
  assert.equal(pub2.step, 'turn');
  assert.equal(pub2.currentPlayerId !== firstId, true);
  assert.equal(pub2.roundNumber, 1, 'a new turn does NOT start a new round');
  assert.equal(pub2.turnNumber, 2);
  assert.equal(pub2.turnTotal, 8);
  assert.equal(pub2.host.stats.find((x) => x.label === 'Turn')?.value, '2/8');
  const turn2 = s.events.filter((e) => e.type === 'turn_started').at(-1);
  assert.equal(turn2.raceRound, 1);
  assert.equal(turn2.turnNumber, 2);
  assert.equal(turn2.turnTotal, 8);
  // The legacy turn counter still advances; the round fields stay unambiguous.
  assert.equal(pub2.round, 2);
  assert.equal(pub2.raceRound, 1);
});

test('host moves rounds: round completes after every racer takes a turn, then Start Round advances the round', () => {
  const s = setup(8);
  startRace(s);
  let now = 5000;
  for (let i = 0; i < 8; i++) rollHoldTurn(s, (now += 10));

  const wait = publicView(s, pubCtx);
  assert.equal(wait.step, 'wait');
  assert.equal(wait.awaitingNextRound, true);
  assert.equal(wait.awaitingRound, 2);
  assert.equal(wait.roundNumber, 1, 'host gate still reports the completed Round 1');
  assert.equal(wait.nextRound, 2);
  assert.equal(wait.turnNumber, 0);
  assert.equal(wait.turnTotal, 0);
  assert.match(wait.host.stepLabel, /ROUND 1 COMPLETE/);
  assert.match(wait.host.stepLabel, /ROUND 2/);
  assert.match(wait.host.hint, /every racer has taken their turn/i);
  const wpv = playerView(s, 'p0', pvCtx);
  assert.equal(wpv.roundNumber, 1);
  assert.equal(wpv.nextRound, 2);
  assert.equal(wpv.awaitingRound, 2);
  assert.equal(wpv.turnNumber, 0);

  const started = handleHostAction(s, { type: 'startRound' }, now + 10);
  assert.equal(started.ok, true, started.error);
  const r2 = publicView(s, pubCtx);
  assert.equal(r2.step, 'turn');
  assert.equal(r2.roundNumber, 2, 'the host moved the race to Round 2');
  assert.equal(r2.nextRound, 2);
  assert.equal(r2.turnNumber, 1, 'turns restart at 1 inside the new round');
  assert.equal(r2.turnTotal, 8);
  const ev = s.events.filter((e) => e.type === 'turn_started').at(-1);
  assert.equal(ev.raceRound, 2);
  assert.equal(ev.turnNumber, 1);
  assert.equal(ev.turnTotal, 8);

  // Turn 2 in Round 2 again does not change the round.
  rollHoldTurn(s, now + 20);
  const r2t2 = publicView(s, pubCtx);
  assert.equal(r2t2.roundNumber, 2);
  assert.equal(r2t2.turnNumber, 2);
  assert.equal(r2t2.turnTotal, 8);
});

test('a skipped turn is still a turn in the round: skip consumes turn 1, next racer gets turn 2 of 8', () => {
  const s = setup(8);
  startRace(s);
  let now = 5000;
  for (let i = 0; i < 8; i++) rollHoldTurn(s, (now += 10));
  assert.equal(s.step, 'wait');

  // p0 will miss the first turn of Round 2.
  const firstOfRound2 = s.turnOrder[0];
  s.players[firstOfRound2].skipTurns = 1;
  const started = handleHostAction(s, { type: 'startRound' }, now + 10);
  assert.equal(started.ok, true, started.error);

  const skipped = s.events.filter((e) => e.type === 'turn_skipped').at(-1);
  assert.ok(skipped, 'skip event emitted');
  assert.equal(skipped.raceRound, 2);
  assert.equal(skipped.turnNumber, 1);
  assert.equal(skipped.turnTotal, 8);
  const pub = publicView(s, pubCtx);
  assert.equal(pub.step, 'turn');
  assert.equal(pub.roundNumber, 2);
  assert.equal(pub.turnNumber, 2, 'the racer after the skipped player is on turn 2');
  assert.equal(pub.turnTotal, 8);
  assert.notEqual(pub.currentPlayerId, firstOfRound2);
});

test('rule-change window after round 3 reports the completed round and the next host round separately', () => {
  const s = setup(8);
  startRace(s);
  let now = 5000;
  for (let round = 1; round <= 3; round++) {
    if (round > 1) {
      const res = handleHostAction(s, { type: 'startRound' }, now + 5);
      assert.equal(res.ok, true, res.error);
    }
    for (let i = 0; i < 8; i++) rollHoldTurn(s, (now += 10));
  }
  const change = publicView(s, pubCtx);
  assert.equal(change.step, 'change');
  assert.equal(change.roundNumber, 3, 'window is after Round 3');
  assert.equal(change.nextRound, 4);
  assert.equal(change.changeAfterRound, 3);
  assert.equal(change.turnNumber, 0);
  assert.match(change.host.stepLabel, /RULE CHANGE/);

  // Everyone keeps their rule → host gate for Round 4.
  for (const id of s.order) {
    const res = handleAction(s, id, { type: 'keep_personal_rule' }, (now += 10));
    assert.equal(res.ok, true, res.error);
  }
  const gate = publicView(s, pubCtx);
  assert.equal(gate.step, 'wait');
  assert.equal(gate.roundNumber, 3);
  assert.equal(gate.nextRound, 4);
  assert.equal(gate.awaitingRound, 4);

  const next = handleHostAction(s, { type: 'startRound' }, now + 10);
  assert.equal(next.ok, true, next.error);
  const r4 = publicView(s, pubCtx);
  assert.equal(r4.roundNumber, 4);
  assert.equal(r4.turnNumber, 1);
  assert.equal(r4.turnTotal, 8);
});
