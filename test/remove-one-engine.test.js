// Remove One engine tests: setup, play/keep flow, voiding & scoring, card
// economy (held one round, deck reset every 6), checkpoints & tie-breaks,
// timeouts, host controls, redaction and the final payout table.
import test from 'node:test';
import assert from 'node:assert/strict';
import removeOneBot from '../public/games/remove-one/bot.js';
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
  scoreOf,
  availableCards,
  DECK,
  CHECKPOINT_BONUS,
  POINTS_PAYOUT,
  RESULT_MS,
  MIN_PLAYERS,
  MAX_PLAYERS,
} from '../public/games/remove-one/engine.js';

// Deterministic RNG (mulberry32) so shuffle/draws are reproducible.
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

function newGame({ n = 8, options = {}, now = 1_000_000, seed = 7, start = true } = {}) {
  const players = makePlayers(n);
  const state = createGame({ players, options, now, rng: rngFrom(seed) });
  if (start) beginRound1(state, now);
  return { state, players, ids: players.map((p) => p.id) };
}

/** Submit a pair for every player (in order) and return the last ack. */
function playAll(state, pairs, now) {
  let res = { ok: true };
  for (const id of state.order) {
    res = handleAction(state, id, { type: 'play', cards: pairs[id] }, now);
    assert.equal(res.ok, true, `play ${id}: ${res.error}`);
  }
  return res;
}

/** Submit a keep for every player. */
function keepAll(state, keeps, now) {
  let res = { ok: true };
  for (const id of state.order) {
    res = handleAction(state, id, { type: 'keep', card: keeps[id] }, now);
    assert.equal(res.ok, true, `keep ${id}: ${res.error}`);
  }
  return res;
}

/** Finish the current round via host force-resolve (auto for all pending choices). */
function forceResolveRound(state, now) {
  if (state.step === 'play' || state.step === 'keep') {
    assert.equal(handleHostAction(state, { type: 'endRound' }, now).ok, true);
  }
  if (state.step === 'keep') {
    assert.equal(handleHostAction(state, { type: 'endRound' }, now).ok, true);
  }
  return state;
}

/** Force-resolve a round AND leave the result pause to start the next round. */
function forceFullRound(state, now) {
  forceResolveRound(state, now);
  if (!state.ended && state.step === 'result') {
    assert.equal(handleHostAction(state, { type: 'endRound' }, now).ok, true);
  }
}

// ---------------------------------------------------------------------------
// Meta & setup
// ---------------------------------------------------------------------------

test('meta & option definitions', () => {
  assert.equal(meta.id, 'remove-one');
  assert.equal(meta.minPlayers, MIN_PLAYERS);
  assert.equal(meta.maxPlayers, null);
  assert.equal(MIN_PLAYERS, 2);
  assert.equal(MAX_PLAYERS, Infinity);
  assert.equal(meta.playersLabel, '2+ players');
  const byKey = Object.fromEntries(meta.optionDefs.map((d) => [d.key, d]));
  assert.equal(byKey.cycles.default, 3);
  assert.deepEqual(
    byKey.cycles.choices.map((c) => c.value),
    [1, 2, 3],
  );
  assert.equal(byKey.playSeconds.default, 180);
  assert.equal(byKey.keepSeconds.default, 90);
});

test('createGame validates player count and builds hands, draws and timers', () => {
  assert.throws(() => createGame({ players: makePlayers(1) }), /at least 2/);
  assert.equal(createGame({ players: makePlayers(2), rng: rngFrom(1) }).order.length, 2, '2 players accepted');
  assert.equal(createGame({ players: makePlayers(20), rng: rngFrom(1) }).order.length, 20, 'no upper limit');

  const { state, ids } = newGame({ n: 10, options: { cycles: 2, playSeconds: 120, keepSeconds: 60 } });
  assert.equal(state.totalRounds, 12);
  assert.equal(state.totalCycles, 2);
  assert.deepEqual(state.durations, { play: 120_000, keep: 60_000, result: RESULT_MS });
  assert.equal(state.order.length, 10);
  const draws = ids.map((id) => state.players[id].draw).sort((a, b) => a - b);
  assert.deepEqual(draws, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
  for (const id of ids) {
    assert.deepEqual(availableCards(state.players[id]), DECK);
    assert.equal(state.players[id].marks, 0);
    assert.equal(state.players[id].checkpoints, 0);
    assert.equal(scoreOf(state.players[id]), 0);
  }
});

test('beginRound1 starts round 1 with the play timer and only once', () => {
  const { state } = newGame({ now: 5000, start: false });
  beginRound1(state, 5000);
  assert.equal(state.round, 1);
  assert.equal(state.step, 'play');
  assert.equal(state.timer.endsAt, 5000 + 180_000);
  assert.equal(state.roundMs, 180_000);
  assert.throws(() => beginRound1(state, 6000), /already begun/);
});

// ---------------------------------------------------------------------------
// Play / keep flow & validation
// ---------------------------------------------------------------------------

test('play step: validation, secret submissions and reveal when everyone locks in', () => {
  const { state, ids } = newGame({ now: 1000 });
  const [p1, p2] = ids;

  assert.equal(handleAction(state, p1, { type: 'keep', card: 1 }, 1100).ok, false, 'cannot keep during play');
  assert.equal(handleAction(state, p1, { type: 'play', cards: [1] }, 1100).ok, false, 'exactly two cards');
  assert.equal(handleAction(state, p1, { type: 'play', cards: [2, 2] }, 1100).ok, false, 'two different cards');
  assert.equal(handleAction(state, p1, { type: 'play', cards: [0, 2] }, 1100).ok, false, 'range 1–8');
  assert.equal(handleAction(state, p1, { type: 'play', cards: [1, 9] }, 1100).ok, false, 'range 1–8');
  assert.equal(handleAction(state, 'nope', { type: 'play', cards: [1, 2] }, 1100).ok, false, 'unknown player');

  assert.equal(handleAction(state, p1, { type: 'play', cards: [7, 3] }, 1100).ok, true);
  assert.equal(handleAction(state, p1, { type: 'play', cards: [4, 5] }, 1100).ok, false, 'cannot play twice');
  assert.equal(state.step, 'play');

  // Submission is secret until everyone has played.
  const pub = publicView(state, { phase: 'playing' });
  assert.equal(pub.submittedCount, 1);
  assert.equal(pub.roundState.played, null);
  assert.ok(!JSON.stringify(pub).includes('"played":{'), 'no pending plays leak on the public view');
  const v1 = playerView(state, p1, { phase: 'playing' });
  assert.deepEqual(v1.you.played, [3, 7], 'own pair is sorted and visible to self');
  assert.equal(v1.you.playSubmitted, true);
  assert.equal(v1.you.canPlay, false);
  const v2 = playerView(state, p2, { phase: 'playing' });
  assert.equal(v2.you.playSubmitted, false);
  assert.equal(v2.you.canPlay, true);
  assert.ok(!JSON.stringify(v2).includes('[3,7]'), 'other players cannot see p1’s pair');

  for (const id of ids.slice(1)) {
    assert.equal(handleAction(state, id, { type: 'play', cards: [1, 2] }, 1200).ok, true);
  }
  assert.equal(state.step, 'keep');
  assert.equal(state.roundMs, 90_000);
  assert.equal(state.timer.endsAt, 1200 + 90_000);
  const pubKeep = publicView(state, { phase: 'playing' });
  assert.equal(pubKeep.roundState.played.length, 8);
  const p1Row = pubKeep.roundState.played.find((r) => r.playerId === p1);
  assert.deepEqual(p1Row.cards, [3, 7]);
  assert.equal(pubKeep.roundState.kept, null);

  // Cannot play again during keep; can only keep one of the two played cards.
  assert.equal(handleAction(state, p1, { type: 'play', cards: [1, 2] }, 1300).ok, false);
  assert.equal(handleAction(state, p1, { type: 'keep', card: 4 }, 1300).ok, false, 'must keep a played card');
  assert.equal(handleAction(state, p1, { type: 'keep', card: 'x' }, 1300).ok, false);
  const v1k = playerView(state, p1, { phase: 'playing' });
  assert.deepEqual(v1k.you.keepOptions, [3, 7]);
});

test('keep step: choices stay sealed until everyone picks; duplicates void, lowest unique wins', () => {
  const { state, ids } = newGame({ now: 1000 });
  const [p1, p2, p3, p4, p5, p6, p7, p8] = ids;

  const plays = {
    [p1]: [1, 8],
    [p2]: [1, 7],
    [p3]: [3, 8],
    [p4]: [4, 7],
    [p5]: [4, 6],
    [p6]: [5, 8],
    [p7]: [6, 2],
    [p8]: [7, 2],
  };
  const keeps = { [p1]: 1, [p2]: 1, [p3]: 3, [p4]: 4, [p5]: 4, [p6]: 5, [p7]: 6, [p8]: 7 };
  playAll(state, plays, 2000);

  assert.equal(handleAction(state, p1, { type: 'keep', card: 1 }, 2100).ok, true);
  assert.equal(handleAction(state, p1, { type: 'keep', card: 8 }, 2100).ok, false, 'cannot keep twice');
  // Another player's pending keep is not visible in any view.
  const v2 = playerView(state, p2, { phase: 'playing' });
  assert.ok(!JSON.stringify(v2).includes('"keepChoice":1'), 'p1’s sealed keep does not leak');
  const pubBefore = publicView(state, { phase: 'playing' });
  assert.equal(pubBefore.roundState.kept, null);
  assert.equal(pubBefore.submittedCount, 1);
  assert.equal(pubBefore.roundState.submittedCount, 1);

  for (const id of ids.slice(1)) {
    assert.equal(handleAction(state, id, { type: 'keep', card: keeps[id] }, 2200).ok, true);
  }

  // Round resolves immediately once everyone has kept a card.
  assert.equal(state.step, 'result');
  assert.equal(state.roundMs, RESULT_MS);
  const r = state.lastRound;
  assert.equal(r.round, 1);
  assert.deepEqual(r.kept.map((k) => k.number), [1, 1, 3, 4, 4, 5, 6, 7]);
  assert.deepEqual(r.voidNumbers, [1, 4]);
  assert.deepEqual(r.validNumbers, [3, 5, 6, 7]);
  assert.equal(r.winningNumber, 3);
  assert.equal(r.winnerId, p3);
  assert.equal(r.winnerName, 'P3');

  // Winner scores the exact card number they won with (+3 pts, +1 round win for tiebreaks).
  assert.equal(state.players[p3].cardPoints, 3);
  assert.equal(state.players[p3].segmentPoints, 3);
  assert.equal(state.players[p3].marks, 1);
  assert.equal(state.players[p3].lastWinRound, 1);
  assert.equal(scoreOf(state.players[p3]), 3);
  // Losers score nothing.
  for (const id of ids.filter((x) => x !== p3)) {
    assert.equal(state.players[id].cardPoints, 0);
    assert.equal(state.players[id].marks, 0);
  }

  // Card economy: kept card is used; returned card is held.
  assert.equal(state.players[p1].cards[1].status, 'used');
  assert.equal(state.players[p1].cards[8].status, 'held');
  assert.equal(state.players[p1].cards[8].heldRound, 1);
  assert.equal(state.players[p3].cards[3].status, 'used');
  assert.equal(state.players[p3].cards[8].status, 'held');
  assert.equal(state.players[p2].cards[7].status, 'held', 'p2 returned 7 and kept 1');

  // Events: cards_revealed then round_resolved.
  const types = state.events.map((e) => e.type);
  assert.deepEqual(types, ['round_started', 'cards_revealed', 'round_resolved']);
  assert.equal(state.events[2].winnerId, p3);
});

test('all kept numbers void → nobody scores', () => {
  const { state, ids } = newGame({ now: 1000 });
  const plays = Object.fromEntries(ids.map((id) => [id, [1, 2]]));
  const keeps = Object.fromEntries(ids.map((id) => [id, 1]));
  playAll(state, plays, 2000);
  keepAll(state, keeps, 2100);
  const r = state.lastRound;
  assert.equal(r.winnerId, null);
  assert.equal(r.winningNumber, null);
  assert.deepEqual(r.voidNumbers, [1]);
  assert.deepEqual(r.validNumbers, []);
  for (const id of ids) assert.equal(state.players[id].marks, 0);
  assert.equal(state.step, 'result');
});

// ---------------------------------------------------------------------------
// Card economy: held for one round, deck reset every 6
// ---------------------------------------------------------------------------

test('returned card sits out the next round, then returns; kept card stays used', () => {
  const { state, ids } = newGame({ now: 1000 });
  const [p1] = ids;
  // Round 1: everyone keeps 1..8, p1 played [1,8] → keeps 1, returns 8.
  const plays = Object.fromEntries(ids.map((id, i) => [id, [i + 1, ((i + 1) % 8) + 1]]));
  // p1: [1,2], p2: [2,3], ... p7: [7,8], p8: [8,1]
  const keeps = Object.fromEntries(ids.map((id, i) => [id, i + 1]));
  playAll(state, plays, 2000);
  keepAll(state, keeps, 2100);
  assert.equal(state.players[p1].cards[1].status, 'used');
  assert.equal(state.players[p1].cards[2].status, 'held');

  // Next round starts after the result pause.
  assert.equal(handleHostAction(state, { type: 'endRound' }, 2200).ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'play');
  const availR2 = availableCards(state.players[p1]);
  assert.ok(!availR2.includes(1), 'kept card stays used');
  assert.ok(!availR2.includes(2), 'returned card sits out round 2');
  assert.deepEqual(availR2, [3, 4, 5, 6, 7, 8]);
  assert.equal(handleAction(state, p1, { type: 'play', cards: [2, 3] }, 2300).ok, false, 'held card cannot be played');

  // Force-resolve round 2 and start round 3: the returned card is back.
  forceFullRound(state, 3000);
  assert.equal(state.round, 3);
  const availR3 = availableCards(state.players[p1]);
  assert.ok(availR3.includes(2), 'card returned in round 1 is back in round 3');
  assert.ok(!availR3.includes(1), 'used card (1) is still gone');
  assert.equal(state.players[p1].cards[2].status, 'available');
});

test('deck: only two cards remain in round 6, then all 8 reset for round 7', () => {
  const { state, ids } = newGame({ now: 1000, options: { cycles: 2 } });
  // Fast-forward to the start of round 6 using forced auto-resolution.
  for (let r = 1; r <= 5; r++) {
    assert.equal(state.round, r);
    forceFullRound(state, 1000 + r * 10_000);
  }
  assert.equal(state.round, 6);
  for (const id of ids) {
    assert.equal(availableCards(state.players[id]).length, 2, `${id} has 2 cards in round 6`);
  }
  // Only the two remaining cards are legal (a third card is rejected).
  const [p1] = ids;
  const two = availableCards(state.players[p1]);
  const third = DECK.find((c) => !two.includes(c));
  assert.equal(handleAction(state, p1, { type: 'play', cards: [two[0], third] }, 70_000).ok, false, 'used/held card rejected');
  assert.equal(handleAction(state, p1, { type: 'play', cards: [two[0], two[1]] }, 70_000).ok, true, 'forced pair accepted');
});

test('deck reset restores every card after round 6 and clears held state', () => {
  const { state, ids } = newGame({ now: 1000, options: { cycles: 2 } });
  for (let r = 1; r <= 5; r++) forceFullRound(state, 1000 + r * 10_000);
  assert.equal(state.round, 6);
  for (const id of ids) assert.equal(availableCards(state.players[id]).length, 2);

  forceResolveRound(state, 200_000); // resolve round 6; step becomes 'result'
  assert.equal(state.round, 6);
  assert.equal(state.step, 'result');
  const r = state.lastRound;
  assert.equal(r.round, 6);
  assert.equal(r.deckReset, true);
  for (const id of ids) {
    assert.deepEqual(availableCards(state.players[id]), DECK, `${id} hand fully reset after round 6`);
  }
  // Round 7 starts with fresh hands.
  assert.equal(handleHostAction(state, { type: 'endRound' }, 210_000).ok, true);
  assert.equal(state.round, 7);
  for (const id of ids) assert.equal(availableCards(state.players[id]).length, 8);
});

// ---------------------------------------------------------------------------
// Checkpoints
// ---------------------------------------------------------------------------

test('checkpoint after round 3: tally = segment points + marks; champion earns +2; segment resets', () => {
  const { state, ids } = newGame({ now: 1000 });
  const [p1, p2, p3, p4, p5, p6, p7, p8] = ids;

  // Round 1: all keep distinct numbers 1..8 → P1 wins with 1 (+1 pt, +1 mark).
  const r1Plays = Object.fromEntries(ids.map((id, i) => [id, [i + 1, ((i + 1) % 8) + 1]]));
  // p1 [1,2] k1; p2 [2,3] k2; ... p7 [7,8] k7; p8 [8,1] k8
  const r1Keeps = Object.fromEntries(ids.map((id, i) => [id, i + 1]));
  playAll(state, r1Plays, 2000);
  keepAll(state, r1Keeps, 2100);
  assert.equal(state.lastRound.winnerId, p1);
  assert.equal(state.lastRound.winningNumber, 1);
  handleHostAction(state, { type: 'endRound' }, 2200); // → round 2

  // Round 2 availability: everyone lost their kept card + the card they returned.
  // All eight keep a distinct number again; P2 keeps 1 (available to P2) and wins.
  const r2Keeps = { [p1]: 3, [p2]: 1, [p3]: 5, [p4]: 6, [p5]: 7, [p6]: 8, [p7]: 4, [p8]: 2 };
  const r2Plays = {};
  for (const id of ids) {
    const keep = r2Keeps[id];
    const other = availableCards(state.players[id]).find((c) => c !== keep);
    assert.ok(availableCards(state.players[id]).includes(keep), `${id} can hold ${keep} in round 2`);
    r2Plays[id] = [keep, other];
  }
  playAll(state, r2Plays, 3000);
  keepAll(state, r2Keeps, 3100);
  const r2 = state.lastRound;
  assert.equal(r2.round, 2);
  assert.equal(r2.winnerId, p2);
  assert.equal(r2.winningNumber, 1, 'lowest unique kept number is 1 (P2)');
  assert.deepEqual(r2.voidNumbers, []);
  assert.equal(state.players[p1].segmentPoints, 1);
  assert.equal(state.players[p1].marks, 1);
  assert.equal(state.players[p2].segmentPoints, 1);
  assert.equal(state.players[p2].marks, 1);
  handleHostAction(state, { type: 'endRound' }, 3200); // → round 3

  // Round 3: P3 keeps its lowest available card (2) and everyone else keeps a
  // higher card, so P3 wins the round outright.
  const availLists = Object.fromEntries(ids.map((id) => [id, availableCards(state.players[id])]));
  const chosen = { [p3]: availLists[p3][0] };
  const usedNums = new Set([chosen[p3]]);
  for (const id of ids) {
    if (id === p3) continue;
    const high = availLists[id].filter((n) => n > 2);
    assert.ok(high.length, `${id} has a card above 2 in round 3`);
    const pick = high.slice().reverse().find((n) => !usedNums.has(n)) ?? high[high.length - 1];
    chosen[id] = pick;
    usedNums.add(pick);
  }
  assert.ok(chosen[p3] === 2, 'P3 can keep 2 in round 3');
  for (const id of ids) {
    if (id !== p3) assert.ok(chosen[id] > 2, 'everyone else keeps above 2');
  }
  const r3Plays = {};
  for (const id of ids) {
    const keep = chosen[id];
    const other = availLists[id].find((c) => c !== keep);
    r3Plays[id] = [keep, other];
  }
  playAll(state, r3Plays, 4000);
  const preSeg = Object.fromEntries(ids.map((id) => [id, state.players[id].segmentPoints]));
  const preMarks = Object.fromEntries(ids.map((id) => [id, state.players[id].marks]));
  keepAll(state, chosen, 4100);

  const r3 = state.lastRound;
  assert.equal(r3.round, 3);
  assert.equal(r3.winnerId, p3);
  assert.ok(r3.checkpoint, 'round 3 is a checkpoint');
  // Compute expected tally for everyone: segment points (exact card points since last checkpoint)
  const expectedTallies = ids.map((id) => ({
    id,
    seg: preSeg[id] + (id === p3 ? r3.winningNumber : 0),
    marks: preMarks[id] + (id === p3 ? 1 : 0),
    draw: state.players[id].draw,
    lastWin: state.players[id].lastWinRound ?? -1,
  }));
  expectedTallies.forEach((t) => (t.tally = t.seg));
  const expectedChamp = expectedTallies.slice().sort(
    (a, b) => b.tally - a.tally || b.marks - a.marks || b.lastWin - a.lastWin || a.draw - b.draw,
  )[0];
  assert.equal(r3.checkpoint.championId, expectedChamp.id);
  assert.equal(r3.checkpoint.bonus, CHECKPOINT_BONUS);
  assert.equal(state.players[expectedChamp.id].checkpoints, 1);
  // Checkpoint standings are sorted by tally desc and flag the champion.
  const cpRows = r3.checkpoint.standings;
  assert.equal(cpRows.length, 8);
  assert.equal(cpRows[0].playerId, expectedChamp.id);
  assert.equal(cpRows[0].isChampion, true);
  for (let i = 1; i < cpRows.length; i++) assert.ok(cpRows[i - 1].tally >= cpRows[i].tally);
  for (const row of cpRows) {
    assert.equal(row.tally, row.segmentPoints);
    assert.equal(row.isChampion, row.playerId === expectedChamp.id);
  }
  // Segment points reset, round-win counts stay.
  for (const id of ids) {
    assert.equal(state.players[id].segmentPoints, 0);
    assert.equal(state.players[id].marks, preMarks[id] + (id === p3 ? 1 : 0));
  }
  // Score equals exact card points won (zero checkpoint/mark inflation).
  const champ = state.players[expectedChamp.id];
  assert.equal(scoreOf(champ), champ.cardPoints);
});

test('checkpoint tie-breaks: more marks → most recent round win → lower pre-game draw', () => {
  // Helper: get a game to the start of round 3 (two forced auto rounds), then
  // resolve round 3 with everyone playing the same two cards → all keep the
  // lower number → all void → no winner interference.
  function atRound3() {
    const g = newGame({ now: 1000 });
    forceFullRound(g.state, 2000);
    forceFullRound(g.state, 3000);
    assert.equal(g.state.round, 3);
    assert.equal(g.state.step, 'play');
    return g;
  }
  function resolveVoidRound3(state, now) {
    // Everyone's two lowest available cards are the same across all players
    // after two auto rounds (auto play/keep is symmetric), so auto-resolution
    // produces all-void keeps and no marks.
    forceResolveRound(state, now);
    assert.equal(state.lastRound.round, 3);
    assert.equal(state.lastRound.winnerId, null);
    return state.lastRound.checkpoint;
  }

  // --- Tie-break 1: more round wins (marks) wins at the same tally ---
  {
    const { state, ids } = atRound3();
    const [a, b, c] = ids; // a=p1, b=p2, c=p3
    state.players[a].marks = 2;
    state.players[a].segmentPoints = 2;
    state.players[b].marks = 1;
    state.players[b].segmentPoints = 2;
    state.players[b].lastWinRound = 2;
    state.players[c].marks = 0;
    state.players[c].segmentPoints = 2;
    const cp = resolveVoidRound3(state, 4000);
    assert.equal(cp.championId, a, '2 round wins beats 1 and 0 at the same tally');
  }

  // --- Tie-break 2: most recent round win wins when tally and marks are equal ---
  {
    const { state, ids } = atRound3();
    const [a, b] = ids;
    state.players[a].marks = 1;
    state.players[a].segmentPoints = 1;
    state.players[a].lastWinRound = 1;
    state.players[b].marks = 1;
    state.players[b].segmentPoints = 1;
    state.players[b].lastWinRound = 2;
    const cp = resolveVoidRound3(state, 4000);
    assert.equal(cp.championId, b, 'more recent round win breaks the tie');
  }

  // --- Tie-break 3: lower pre-game draw wins when everything else is tied ---
  {
    const { state, ids } = atRound3();
    for (const id of ids) {
      state.players[id].marks = 1;
      state.players[id].segmentPoints = 1;
      state.players[id].lastWinRound = null;
    }
    const expected = ids.find((id) => state.players[id].draw === 1);
    const cp = resolveVoidRound3(state, 4000);
    assert.equal(cp.championId, expected, 'lower pre-game draw breaks a complete tie');
  }
});

// ---------------------------------------------------------------------------
// Timeouts & host force-resolve
// ---------------------------------------------------------------------------

test('play timeout auto-plays the two lowest available cards; keep timeout keeps the lower card', () => {
  const state = createGame({ players: makePlayers(8), now: 1000, rng: rngFrom(3) });
  // Missing `beginRound1` test guard: host actions fail before start.
  assert.equal(handleHostAction(state, { type: 'endRound' }, 1000).ok, false);
  assert.equal(handleHostAction(state, { type: 'pause' }, 1000).ok, false);
  beginRound1(state, 1000);

  // No one acts: play timer expires.
  onTimer(state, state.durations.play + 999);
  assert.equal(state.step, 'play', 'not yet');
  onTimer(state, state.timer.endsAt);
  assert.equal(state.step, 'keep');
  for (const id of state.order) assert.deepEqual(state.roundState.played[id], [1, 2], 'two lowest available auto-played');

  // Keep timer expires: everyone auto-keeps the lower card (1) → all void.
  onTimer(state, state.timer.endsAt);
  assert.equal(state.step, 'result');
  const r = state.lastRound;
  assert.equal(r.winnerId, null);
  assert.deepEqual(r.voidNumbers, [1]);
  for (const id of state.order) {
    assert.equal(state.players[id].cards[1].status, 'used');
    assert.equal(state.players[id].cards[2].status, 'held');
  }

  // Result screen waits for the host: time passing does not start the next round.
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingRound, 2);
  assert.equal(state.timer.endsAt, null);
  onTimer(state, 999_999_999);
  assert.equal(state.round, 1, 'no auto-advance from the result screen');
  assert.equal(handleHostAction(state, { type: 'pause' }, 100_000).ok, false);
  assert.equal(handleHostAction(state, { type: 'resume' }, 100_000).ok, false);
  const pv = playerView(state, 'p1', { phase: 'playing', now: 100_000 });
  assert.equal(pv.awaitingNextRound, true);
  assert.equal(pv.nextRound, 2);
  assert.equal(pv.you.canPlay, false);
  // Host presses Start round → round 2; held card 2 is out, 3..8 available.
  assert.equal(handleHostAction(state, { type: 'startRound' }, 100_000).ok, true);
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'play');
  assert.equal(state.timer.endsAt, 100_000 + state.durations.play);
  assert.deepEqual(availableCards(state.players['p1']), [3, 4, 5, 6, 7, 8]);
});

test('a submitted play survives the opponent timeout; a submitted keep is respected', () => {
  const { state, ids } = newGame({ now: 1000 });
  const [p1] = ids;
  assert.equal(handleAction(state, p1, { type: 'play', cards: [7, 8] }, 1100).ok, true);
  // Everyone else times out: auto [1,2]. p1's [7,8] stands.
  onTimer(state, state.timer.endsAt);
  assert.equal(state.step, 'keep');
  assert.deepEqual(state.roundState.played[p1], [7, 8]);
  assert.deepEqual(state.roundState.played[ids[1]], [1, 2]);
  // p1 keeps 8; everyone else auto-keeps 1 (void). 8 is the only valid number.
  assert.equal(handleAction(state, p1, { type: 'keep', card: 8 }, state.timer.endsAt + 100).ok, true);
  onTimer(state, state.timer.endsAt);
  assert.equal(state.step, 'result');
  assert.equal(state.lastRound.winnerId, p1);
  assert.equal(state.lastRound.winningNumber, 8);
  assert.equal(state.players[p1].cardPoints, 8);
  assert.equal(state.players[p1].marks, 1);
});

test('host pause/resume stops the clock and endRound force-resolves the current step', () => {
  const { state, ids } = newGame({ now: 1000 });
  // Pause during play.
  assert.equal(handleHostAction(state, { type: 'pause' }, 2000).ok, true);
  assert.equal(state.timer.paused, true);
  assert.equal(state.timer.remainingMs, 180_000 - 1000);
  assert.equal(handleHostAction(state, { type: 'pause' }, 2100).ok, false, 'already paused');
  // Timer ignored while paused.
  onTimer(state, 999_999_999);
  assert.equal(state.step, 'play');
  // Resume at t=5000 → ends at 5000 + remaining.
  assert.equal(handleHostAction(state, { type: 'resume' }, 5000).ok, true);
  assert.equal(state.timer.paused, false);
  assert.equal(state.timer.endsAt, 5000 + 179_000);
  assert.equal(handleHostAction(state, { type: 'resume' }, 5100).ok, false, 'not paused');

  // One player submits; host force-resolves the play step.
  assert.equal(handleAction(state, ids[0], { type: 'play', cards: [5, 6] }, 5200).ok, true);
  assert.equal(handleHostAction(state, { type: 'endRound' }, 5300).ok, true);
  assert.equal(state.step, 'keep');
  assert.deepEqual(state.roundState.played[ids[0]], [5, 6]);
  assert.deepEqual(state.roundState.played[ids[1]], [1, 2]);

  // Host force-resolves keep: p1 auto-keeps 5, others auto-keep 1 (void) → p1 wins with 5.
  assert.equal(handleHostAction(state, { type: 'endRound' }, 5400).ok, true);
  assert.equal(state.step, 'result');
  assert.equal(state.lastRound.winnerId, ids[0]);
  assert.equal(state.lastRound.winningNumber, 5);

  // Host presses Start round on the result screen → next round begins.
  assert.equal(handleHostAction(state, { type: 'startRound' }, 5500).ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'play');
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.timer.endsAt, 5500 + 180_000);
  assert.equal(handleHostAction(state, { type: 'nope' }, 5600).ok, false);
});

// ---------------------------------------------------------------------------
// Final ranking, payout & views
// ---------------------------------------------------------------------------

test('game ends after the last round; final ranks pay +4/+2/+1, −1/−2 and respect tie-breaks', () => {
  const g = newGame({ now: 1000, options: { cycles: 1 } });
  const { state, ids } = g;
  assert.equal(state.totalRounds, 6);

  for (let r = 1; r <= 5; r++) forceFullRound(state, 1000 + r * 1000);
  assert.equal(state.round, 6);
  assert.equal(state.ended, false);
  forceResolveRound(state, 100_000);
  assert.equal(state.ended, true);
  assert.equal(isEnded(state), true);
  assert.equal(state.step, 'ended');
  assert.equal(state.timer.endsAt, null);
  assert.equal(state.roundMs, 0);

  const res = state.result;
  assert.ok(res);
  assert.equal(res.winner, 'champion');
  assert.equal(res.totalRounds, 6);
  assert.equal(res.players.length, 8);
  assert.deepEqual(res.players.map((p) => p.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(res.winnerId, res.players[0].id);
  assert.equal(res.players[0].team, 'champion');
  for (const p of res.players.slice(1)) assert.equal(p.team, null);

  // Payout table.
  assert.deepEqual(
    res.players.map((p) => p.points),
    [POINTS_PAYOUT.first, POINTS_PAYOUT.second, POINTS_PAYOUT.third, 0, 0, 0, POINTS_PAYOUT.secondLast, POINTS_PAYOUT.last],
  );
  assert.deepEqual(res.players.map((p) => p.points), [4, 2, 1, 0, 0, 0, -1, -2]);
  for (const p of res.players) assert.equal(res.points[p.id], p.points);
  assert.equal(
    Object.values(res.points).reduce((a, b) => a + b, 0),
    4,
    'top three minus bottom two = +4 total',
  );

  // Ranking order matches the documented tie-break chain.
  for (let i = 1; i < res.players.length; i++) {
    const a = state.players[res.players[i - 1].id];
    const b = state.players[res.players[i].id];
    const cmp =
      scoreOf(a) - scoreOf(b) ||
      a.marks - b.marks ||
      (a.lastWinRound ?? -1) - (b.lastWinRound ?? -1) ||
      b.draw - a.draw;
    assert.ok(cmp >= 0, 'standings sorted by score → marks → recent win → draw');
  }
  for (const p of res.players) {
    const pl = state.players[p.id];
    assert.equal(p.score, scoreOf(pl));
    assert.equal(p.cardPoints, pl.cardPoints);
    assert.equal(p.marks, pl.marks);
    assert.equal(p.checkpoints, pl.checkpoints);
  }

  // No further actions or timers do anything.
  assert.equal(handleAction(state, ids[0], { type: 'play', cards: [1, 2] }, 200_000).ok, false);
  assert.equal(handleHostAction(state, { type: 'endRound' }, 200_000).ok, false);
  assert.equal(handleHostAction(state, { type: 'pause' }, 200_000).ok, false);
  onTimer(state, 999_999_999);

  // Ended views carry the result.
  const pub = publicView(state, { phase: 'played' });
  assert.equal(pub.phase, 'ended');
  assert.equal(pub.ended, true);
  assert.ok(pub.result);
  assert.equal(pub.result.winnerId, res.winnerId);
  for (const id of ids) {
    const pv = playerView(state, id, { phase: 'played' });
    assert.equal(pv.phase, 'ended');
    assert.ok(pv.result);
    assert.equal(pv.you.canPlay, false);
  }
});

test('payoutFor matches the published table', () => {
  assert.equal(payoutFor(1, 8), 4);
  assert.equal(payoutFor(2, 8), 2);
  assert.equal(payoutFor(3, 8), 1);
  assert.equal(payoutFor(4, 8), 0);
  assert.equal(payoutFor(5, 8), 0);
  assert.equal(payoutFor(6, 8), 0);
  assert.equal(payoutFor(7, 8), -1);
  assert.equal(payoutFor(8, 8), -2);
  assert.equal(payoutFor(1, 12), 4);
  assert.equal(payoutFor(11, 12), -1);
  assert.equal(payoutFor(12, 12), -2);
  assert.equal(payoutFor(1, 2), 4);
  assert.equal(payoutFor(2, 2), -2);
  assert.equal(payoutFor(1, 20), 4);
  assert.equal(payoutFor(19, 20), -1);
  assert.equal(payoutFor(20, 20), -2);
});

test('12-player game: one cycle completes and every player gets a payout', () => {
  const { state, ids } = newGame({ n: 12, now: 1000, options: { cycles: 1 } });
  assert.equal(state.order.length, 12);
  for (let r = 1; r <= 5; r++) forceFullRound(state, 1000 + r * 1000);
  forceResolveRound(state, 100_000);
  assert.equal(state.ended, true);
  assert.equal(state.result.players.length, 12);
  assert.equal(state.result.players[0].points, 4);
  assert.equal(state.result.players[10].points, -1);
  assert.equal(state.result.players[11].points, -2);
  assert.equal(state.result.players.filter((p) => p.points === 0).length, 7);
  ids.forEach((id) => assert.ok(id in state.result.points));
});

// ---------------------------------------------------------------------------
// Views & redaction: dealing, playing
// ---------------------------------------------------------------------------

test('dealing views: the pre-game draw is private to each drawn player', () => {
  const { state, ids } = newGame({ start: false, now: 1000 });
  const pub = publicView(state, { phase: 'dealing', drawnCount: 2, totalPlayers: 8 });
  assert.equal(pub.phase, 'dealing');
  assert.equal(pub.drawnCount, 2);
  assert.equal(pub.totalPlayers, 8);
  assert.equal(pub.result, undefined);
  assert.equal(pub.players, undefined);
  assert.equal(pub.you, undefined);
  assert.equal(pub.standings, undefined);

  const before = playerView(state, ids[0], { phase: 'dealing', drawn: false, drawnCount: 0, totalPlayers: 8 });
  assert.equal(before.drawn, false);
  assert.equal(before.you, null);
  const after = playerView(state, ids[0], { phase: 'dealing', drawn: true, drawnCount: 1, totalPlayers: 8 });
  assert.equal(after.drawn, true);
  assert.equal(after.you.id, ids[0]);
  assert.equal(after.you.draw, state.players[ids[0]].draw);
  // Each player's dealing view only ever contains their own draw.
  const other = playerView(state, ids[1], { phase: 'dealing', drawn: true, drawnCount: 2, totalPlayers: 8 });
  assert.equal(other.you.id, ids[1]);
  assert.equal(other.you.draw, state.players[ids[1]].draw);
  assert.equal(other.players, undefined);
  assert.equal(other.standings, undefined);
});

test('playing views: no draw leakage, hand statuses, schedule and standings are public', () => {
  const { state, ids } = newGame({ now: 1000 });
  const [p1] = ids;
  const pub = publicView(state, { phase: 'playing' });
  assert.equal(pub.phase, 'playing');
  assert.equal(pub.step, 'play');
  assert.equal(pub.totalPlayers, 8);
  assert.equal(pub.cycle, 1);
  assert.equal(pub.totalCycles, 3);
  assert.deepEqual(pub.schedule, { nextCheckpointRound: 3, nextDeckResetRound: 6 });
  assert.equal(pub.standings.length, 8);
  assert.ok(pub.standings.every((s) => s.score === 0 && s.cardsLeft === 8));
  assert.ok(pub.standings.every((s) => !('draw' in s)), 'public standings hide the draw');
  assert.ok(!JSON.stringify(pub.players ?? {}).includes('draw'));

  const pv = playerView(state, p1, { phase: 'playing' });
  assert.equal(pv.you.draw, state.players[p1].draw);
  assert.equal(pv.you.cards.length, 8);
  assert.deepEqual(pv.you.available, [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(pv.you.cards[0].number, 1);
  assert.equal(pv.you.cards[0].status, 'available');
  assert.equal(pv.you.canPlay, true);
  assert.equal(pv.you.score, 0);
  assert.equal(pv.schedule.nextCheckpointRound, 3);
  assert.equal(playerView(state, 'ghost', { phase: 'playing' }), null);

  // After a played card is used, the phone's hand reflects it.
  assert.deepEqual(pub.lockedNames, []);
  assert.equal(pub.waitingNames.length, 8);
  handleAction(state, p1, { type: 'play', cards: [1, 2] }, 1100);
  // TV/phone helpers: who has locked in and who is still to act this step.
  const pubMid = publicView(state, { phase: 'playing' });
  assert.deepEqual(pubMid.lockedNames, [state.players[p1].name]);
  assert.equal(pubMid.waitingNames.length, 7);
  assert.ok(!pubMid.waitingNames.includes(state.players[p1].name));
  const pvMid = playerView(state, p1, { phase: 'playing' });
  assert.deepEqual(pvMid.lockedNames, pubMid.lockedNames);
  assert.deepEqual(pvMid.waitingNames, pubMid.waitingNames);
  for (const id of ids.slice(1)) handleAction(state, id, { type: 'play', cards: [3, 4] }, 1100);
  handleAction(state, p1, { type: 'keep', card: 1 }, 1200);
  for (const id of ids.slice(1)) handleAction(state, id, { type: 'keep', card: 3 }, 1200);
  assert.equal(state.step, 'result');
  const pvResult = playerView(state, p1, { phase: 'playing' });
  assert.equal(pvResult.step, 'result');
  assert.equal(pvResult.you.cards[0].status, 'used');
  assert.equal(pvResult.you.cards[1].status, 'held');
  assert.equal(pvResult.you.canPlay, false);
  assert.equal(pvResult.you.canKeep, false);
  assert.equal(pvResult.roundState.winnerId, p1, '1 is unique (others kept 3)');
  assert.equal(pvResult.roundState.winningNumber, 1);
  assert.equal(pvResult.you.score, 1, 'exact winning card number (1 pt)');
  assert.equal(pvResult.lastRound.round, 1);
  // The result screen waits for the host; nobody is "still to act".
  assert.equal(pvResult.awaitingNextRound, true);
  assert.equal(pvResult.nextRound, 2);
  assert.deepEqual(pvResult.lockedNames, []);
  assert.deepEqual(pvResult.waitingNames, []);
  const pubResult = publicView(state, { phase: 'playing' });
  assert.equal(pubResult.awaitingNextRound, true);
  assert.equal(pubResult.nextRound, 2);
  assert.equal(pubResult.timer.endsAt, null);
  // Schedule during the result pause points at the NEXT checkpoint/reset.
  assert.deepEqual(pvResult.schedule, { nextCheckpointRound: 3, nextDeckResetRound: 6 });

  // Host-facing summary is public-safe and has the expected blocks.
  const host = pub.host;
  assert.equal(host.stepLabel, 'PLAY TWO CARDS');
  assert.equal(host.stats.length, 4);
  assert.ok(Array.isArray(host.feed));
  assert.equal(host.roster.length, 8);
  assert.ok(host.roster.every((r) => typeof r.right === 'string'));
});

test('host feed reports round winners, void numbers, checkpoints and deck resets', () => {
  const { state, ids } = newGame({ now: 1000, options: { cycles: 2 } });
  // Round 1: P1 keeps 1, P2+P3 keep 2 (void 2), rest keep distinct higher numbers.
  const plays = {
    [ids[0]]: [1, 8],
    [ids[1]]: [2, 8],
    [ids[2]]: [2, 7],
    [ids[3]]: [4, 7],
    [ids[4]]: [5, 6],
    [ids[5]]: [6, 7],
    [ids[6]]: [7, 8],
    [ids[7]]: [8, 6],
  };
  const keeps = { [ids[0]]: 1, [ids[1]]: 2, [ids[2]]: 2, [ids[3]]: 4, [ids[4]]: 5, [ids[5]]: 6, [ids[6]]: 7, [ids[7]]: 8 };
  playAll(state, plays, 2000);
  keepAll(state, keeps, 2100);
  const pub = publicView(state, { phase: 'playing' });
  assert.ok(pub.host.feed.some((l) => l.text.includes('P1 wins with 1') && l.text.includes('void: 2')));
  handleHostAction(state, { type: 'endRound' }, 2200); // → round 2
  forceFullRound(state, 30_000); // round 2 resolved, round 3 begins
  assert.equal(state.round, 3);
  forceResolveRound(state, 40_000); // round 3 (checkpoint) resolved, step 'result'
  assert.equal(state.step, 'result');
  const r3 = state.lastRound;
  assert.equal(r3.round, 3);
  assert.ok(r3.checkpoint, 'round 3 produced a checkpoint');
  const pubAfter3 = publicView(state, { phase: 'playing' });
  assert.ok(pubAfter3.host.feed.some((l) => l.text.includes('Checkpoint:')));

  handleHostAction(state, { type: 'endRound' }, 41_000); // → round 4
  assert.equal(state.round, 4);
  forceFullRound(state, 50_000); // round 4 resolved → round 5
  forceFullRound(state, 60_000); // round 5 resolved → round 6
  assert.equal(state.round, 6);
  forceResolveRound(state, 70_000); // round 6 resolved (deck reset), step 'result' (2 cycles)
  assert.equal(state.step, 'result');
  const r6 = state.lastRound;
  assert.equal(r6.round, 6);
  assert.equal(r6.deckReset, true);
  const pubAfter6 = publicView(state, { phase: 'playing' });
  assert.ok(pubAfter6.host.feed.some((l) => l.text.includes('Deck reset')));
});


// ---------------------------------------------------------------------------
// Bot brain (admin test bench) — public/games/remove-one/bot.js
// ---------------------------------------------------------------------------

test('bot module: actions(view) proposes legal play/keep actions and a bot-only game runs to completion', () => {
  assert.equal(typeof removeOneBot.actions, 'function');
  const { state, ids } = newGame({ now: 1000, options: { cycles: 1 } });
  const rng = rngFrom(123);
  const candidatesFor = (id) => {
    const view = playerView(state, id, { phase: 'playing' });
    return removeOneBot.actions(view, { round: state.round ?? 0, rng });
  };

  // Play step: every bot gets a legal pair; a bot that already played gets none.
  const first = candidatesFor(ids[0]);
  assert.equal(first.length, 1);
  assert.equal(first[0].type, 'play');
  assert.equal(first[0].cards.length, 2);
  assert.equal(handleAction(state, ids[0], first[0], 1100).ok, true);
  assert.equal(candidatesFor(ids[0]).length, 0, 'a bot that already played has nothing to do');
  for (const id of ids.slice(1)) {
    const c = candidatesFor(id);
    assert.equal(c.length, 1);
    assert.equal(handleAction(state, id, c[0], 1100).ok, true, `bot play for ${id}`);
  }
  assert.equal(state.step, 'keep');

  // Keep step: bots choose one of their own played cards.
  for (const id of ids) {
    const c = candidatesFor(id);
    assert.equal(c.length, 1);
    assert.equal(c[0].type, 'keep');
    assert.ok(state.roundState.played[id].includes(c[0].card));
    assert.equal(handleAction(state, id, c[0], 1200).ok, true, `bot keep for ${id}`);
  }
  assert.equal(state.step, 'result');
  assert.equal(candidatesFor(ids[0]).length, 0, 'no bot action during the result pause');
  assert.equal(handleHostAction(state, { type: 'endRound' }, 1300).ok, true, 'host skips the result pause');

  // Drive the remaining rounds with nothing but bot candidates (+ host skip on pauses).
  let guard = 0;
  while (!state.ended && guard < 400) {
    guard += 1;
    const now = 5000 + guard * 10;
    if (state.step === 'result') {
      assert.equal(handleHostAction(state, { type: 'endRound' }, now).ok, true);
      continue;
    }
    let acted = 0;
    for (const id of ids) {
      for (const a of candidatesFor(id)) {
        const res = handleAction(state, id, a, now);
        if (res.ok) {
          acted += 1;
          break;
        }
      }
    }
    assert.ok(acted > 0, 'at least one bot acted in every step');
  }
  assert.equal(state.ended, true);
  assert.equal(state.round, 6);
  assert.equal(state.result.players.length, 8);
  assert.equal(Object.keys(state.result.points).length, 8);
  assert.deepEqual(removeOneBot.actions(null), []);
  assert.deepEqual(removeOneBot.actions(playerView(state, ids[0], { phase: 'ended' })), []);
});

test('describePlayerAction produces privileged action-log lines for play and keep', () => {
  const T = 1_000_000;
  const { state, ids } = newGame({ seed: 7, now: T });
  const a = ids[0];
  const cardsA = availableCards(state.players[a]).slice(0, 2);
  assert.equal(handleAction(state, a, { type: 'play', cards: cardsA }, T).ok, true);
  let d = describePlayerAction(state, a, { type: 'play', cards: cardsA });
  assert.equal(d.kind, 'play');
  assert.equal(d.text, `played cards ${[...cardsA].sort((x, y) => x - y).join(' + ')}`);
  for (const id of ids.slice(1)) {
    const cards = availableCards(state.players[id]).slice(0, 2);
    assert.equal(handleAction(state, id, { type: 'play', cards }, T).ok, true);
  }
  assert.equal(state.step, 'keep');
  const playedA = state.roundState.played[a];
  const keep = Math.min(...playedA);
  assert.equal(handleAction(state, a, { type: 'keep', card: keep }, T).ok, true);
  d = describePlayerAction(state, a, { type: 'keep', card: keep });
  assert.equal(d.kind, 'keep');
  assert.ok(d.text.startsWith(`kept card ${keep}`), d.text);
  assert.equal(describePlayerAction(state, 'nope', { type: 'play', cards: [1, 2] }), null);
});

test('host excludePlayer: removes a player mid-round and resolves when everyone left has submitted', () => {
  const T = 1_000_000;
  const { state, ids } = newGame({ seed: 7, now: T });
  const [a, b] = ids;
  const cardsA = availableCards(state.players[a]).slice(0, 2);
  assert.equal(handleAction(state, a, { type: 'play', cards: cardsA }, T).ok, true);
  assert.equal(excludePlayer(state, b, T + 1).ok, true);
  assert.equal(state.players[b], undefined);
  assert.equal(state.order.includes(b), false);
  assert.equal(state.step, 'play', 'still waiting for the rest');
  for (const id of state.order) {
    if (id === a) continue;
    const cards = availableCards(state.players[id]).slice(0, 2);
    assert.equal(handleAction(state, id, { type: 'play', cards }, T + 2).ok, true);
  }
  assert.equal(state.step, 'keep', 'all remaining players played → keep step');
  const firstKeep = state.order[0];
  assert.equal(
    handleAction(state, firstKeep, { type: 'keep', card: Math.min(...state.roundState.played[firstKeep]) }, T + 3).ok,
    true,
  );
  const excludedDuringKeep = state.order[1];
  assert.equal(excludePlayer(state, excludedDuringKeep, T + 4).ok, true);
  assert.equal(state.order.includes(excludedDuringKeep), false);
  for (const id of state.order) {
    if (state.pendingKeep[id] != null) continue;
    assert.equal(
      handleAction(state, id, { type: 'keep', card: Math.min(...state.roundState.played[id]) }, T + 5).ok,
      true,
    );
  }
  assert.equal(state.step, 'result');
  assert.equal(state.lastRound.kept.length, state.order.length);
  assert.equal(state.players[excludedDuringKeep], undefined);
});
