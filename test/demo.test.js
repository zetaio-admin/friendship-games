import test from 'node:test';
import assert from 'node:assert/strict';
import { createRemoveOneDemo, DEMO_ROUNDS } from '../public/js/demo/remove-one-demo.js';
import { createTimeAuctionDemo, START_BANK_MS } from '../public/js/demo/time-auction-demo.js';

function makeRng(seed = 42) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 0x100000000;
  };
}

test('Remove One browser demo plays a full 3-round game vs 2 bots using the real engine', () => {
  const demo = createRemoveOneDemo({ rng: makeRng(7) });
  let snap = demo.snapshot();
  assert.equal(snap.round, 1);
  assert.equal(snap.totalRounds, DEMO_ROUNDS);
  assert.equal(snap.step, 'play');
  assert.equal(snap.available.length, 8);
  assert.equal(snap.standings.length, 3);

  for (let r = 1; r <= DEMO_ROUNDS; r++) {
    snap = demo.snapshot();
    assert.equal(snap.round, r);
    assert.equal(snap.step, 'play');
    assert.ok(snap.available.length >= 2);

    // Toggle 2 cards and submit play
    const [c1, c2] = [snap.available[0], snap.available[1]];
    assert.equal(demo.toggleCard(c1).ok, true);
    assert.equal(demo.toggleCard(c2).ok, true);
    const playRes = demo.submitPlay();
    assert.equal(playRes.ok, true);

    snap = playRes.snapshot;
    assert.equal(snap.step, 'keep');
    assert.equal(snap.played.length, 3);
    assert.equal(snap.keepOptions.length, 2);
    assert.ok(snap.tableTalk && snap.tableTalk.speaker && snap.tableTalk.quote);

    // Keep one card and resolve against the 2 bots
    const keptCard = snap.keepOptions[0];
    const returnedCard = snap.keepOptions[1];
    const keepRes = demo.submitKeep(keptCard);
    assert.equal(keepRes.ok, true);
    snap = keepRes.snapshot;
    assert.equal(snap.completedRounds, r);
    assert.ok(snap.lastRound && snap.lastRound.kept.length === 3);

    if (r < DEMO_ROUNDS) {
      assert.equal(snap.step, 'result');
      assert.equal(snap.ended, false);
      const nextRes = demo.nextRound();
      assert.equal(nextRes.ok, true);
      const nextSnap = nextRes.snapshot;
      // Regression check: kept card is marked 'used', returned card is marked 'held' at their exact card numbers (no off-by-1!)
      assert.equal(nextSnap.cards[keptCard]?.status, 'used', `kept card ${keptCard} must be marked used`);
      assert.equal(nextSnap.cards[returnedCard]?.status, 'held', `returned card ${returnedCard} must be marked held`);
      for (let n = 1; n <= 8; n++) {
        assert.equal(
          nextSnap.cards[n]?.status === 'available',
          nextSnap.available.includes(n),
          `card ${n} visual status must match available[]`,
        );
      }
    } else {
      assert.equal(snap.step, 'ended');
      assert.equal(snap.ended, true);
      assert.ok(snap.winner && snap.winner.name);
      assert.ok(snap.lastRound.checkpoint, 'Round 3 triggers the real engine checkpoint');
    }
  }
});

test('Time Auction 1-round browser demo resolves blind hold-to-bid cleanly vs 2 bots', () => {
  const ta = createTimeAuctionDemo({ rng: makeRng(19) });
  const initial = ta.snapshot();
  assert.equal(initial.step, 'bidding');
  assert.equal(initial.startBankMs, START_BANK_MS);
  assert.ok(initial.lot && initial.lot.value >= 16);

  const res = ta.resolve(7500);
  assert.equal(res.ok, true);
  assert.equal(res.snapshot.step, 'revealed');
  assert.equal(res.snapshot.result.youWon, true);
  assert.equal(res.snapshot.result.rows.length, 3);
  assert.ok(res.snapshot.result.reaction.quote);
});
