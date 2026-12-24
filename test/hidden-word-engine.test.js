import test from 'node:test';
import assert from 'node:assert/strict';
import engine, {
  MIN_PLAYERS,
  MAX_PLAYERS,
  ENVELOPE_SIZE,
  MAX_STAGES,
  MAX_CLUES_PER_STAGE,
  POINTS_PAYOUT,
  PICK_MS,
  REVEAL_MS,
  createGame,
  beginRound1,
  handleAction,
  handleHostAction,
  onTimer,
  describePlayerAction,
  publicView,
  playerView,
  isEnded,
  payoutFor,
  multiplierForTurn,
  stagePoints,
  wordsMatch,
  normalizeWord,
  validClueShape,
  EXTRA_ANSWER_COST,
} from '../public/games/hidden-word/engine.js';
import { WORDS } from '../public/games/hidden-word/words.js';

// Deterministic RNG so draws/envelopes are reproducible.
function mulberry32(seed) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePlayers(n = 8) {
  return Array.from({ length: n }, (_, i) => ({ id: `p${i + 1}`, name: `Player ${i + 1}` }));
}

function makeSim(scoreMap = {}, opts = {}) {
  const calls = { prepare: [], score: [], closest: [] };
  const sim = {
    calls,
    async score(target, clue) {
      calls.score.push([target, clue]);
      const key = `${target}|${clue}`;
      if (key in scoreMap) return { score: scoreMap[key], mode: 'embeddings', model: 'fake' };
      if (clue in scoreMap) return { score: scoreMap[clue], mode: 'embeddings', model: 'fake' };
      return { score: 10, mode: 'embeddings', model: 'fake' };
    },
    async prepare(target) {
      calls.prepare.push(target);
    },
    async closest(target, exclude = []) {
      calls.closest.push([target, exclude]);
      if (typeof opts.closest === 'function') return opts.closest(target, exclude);
      if (opts.closest === null) return null;
      return { word: opts.closestWord || 'shore', score: opts.closestScore ?? 86.5, mode: 'embeddings' };
    },
    describe() {
      return { mode: 'embeddings', model: 'fake', label: 'Fake scorer' };
    },
  };
  return sim;
}

const NOW = 1_000_000;

async function setupGame({ n = 8, options = {}, scoreMap = {}, simOpts = {}, seed = 42 } = {}) {
  const rng = mulberry32(seed);
  const players = makePlayers(n);
  const sim = makeSim(scoreMap, simOpts);
  const ctx = { similarity: sim };
  const state = createGame({
    players,
    options: { turns: 3, ...options, scorerInfo: sim.describe() },
    now: NOW,
    rng,
  });
  return { state, sim, ctx, players, rng };
}

async function beginAndPick(state, ctx, now = NOW + 1) {
  beginRound1(state, now);
  const turn = state.turn;
  const word = turn.envelope[0];
  const res = await handleAction(state, turn.setterId, { type: 'pick_word', word }, now + 10, ctx);
  assert.equal(res.ok, true, res.error);
  return word;
}

function guessers(state) {
  return state.order.filter((id) => id !== state.turn.setterId);
}

async function submitAll(state, ctx, wordsByPlayer, now) {
  const gs = guessers(state);
  for (const id of gs) {
    const w = wordsByPlayer[id] ?? 'wrongword';
    const res = await handleAction(state, id, { type: 'guess', words: Array.isArray(w) ? w : [w] }, now, ctx);
    assert.equal(res.ok, true, res.error);
  }
}

// ---------------------------------------------------------------------------
// Meta / word bank / helpers
// ---------------------------------------------------------------------------

test('meta and word bank are valid', () => {
  assert.equal(engine.meta.id, 'hidden-word');
  assert.equal(engine.meta.minPlayers, MIN_PLAYERS);
  assert.equal(engine.meta.maxPlayers, MAX_PLAYERS);
  assert.ok(engine.meta.optionDefs.some((o) => o.key === 'threshold' && o.default === 95));
  assert.ok(engine.meta.optionDefs.some((o) => o.key === 'turns'));
  assert.equal(new Set(WORDS).size, WORDS.length);
  assert.ok(WORDS.length >= 300, `word bank should have 300+ words, got ${WORDS.length}`);
  for (const w of WORDS) assert.match(w, /^[a-z]+$/, `bad word ${w}`);
});

test('scoring helpers', () => {
  assert.equal(payoutFor(1, 8), POINTS_PAYOUT.first);
  assert.equal(payoutFor(2, 8), POINTS_PAYOUT.second);
  assert.equal(payoutFor(3, 8), POINTS_PAYOUT.third);
  assert.equal(payoutFor(4, 8), 0);
  assert.equal(payoutFor(7, 8), POINTS_PAYOUT.secondLast);
  assert.equal(payoutFor(8, 8), POINTS_PAYOUT.last);
  assert.equal(payoutFor(1, 10), 4);
  assert.equal(payoutFor(9, 10), -1);
  assert.equal(payoutFor(10, 10), -2);
  assert.equal(multiplierForTurn(1, 8), 1);
  assert.equal(multiplierForTurn(8, 8), 1);
  assert.equal(multiplierForTurn(9, 8), 2);
  assert.equal(multiplierForTurn(16, 8), 2);
  assert.equal(stagePoints(1, 1), 1);
  assert.equal(stagePoints(2, 1), 2);
  assert.equal(stagePoints(3, 1), 3);
  assert.equal(stagePoints(1, 2), 2);
  assert.equal(stagePoints(3, 2), 6);
  assert.equal(normalizeWord('  Ice-Cream! '), 'ice cream');
  assert.equal(wordsMatch('beach', 'beaches'), true);
  assert.equal(wordsMatch('cat', 'cats'), true);
  assert.equal(wordsMatch('cat', 'dog'), false);
  assert.equal(validClueShape('sand'), true);
  assert.equal(validClueShape('sand castle'), true);
  assert.equal(validClueShape('a'), false);
  assert.equal(validClueShape('one two three four'), false);
  assert.equal(validClueShape('hi!'), false);
});

test('createGame enforces player bounds and options', () => {
  assert.throws(() => createGame({ players: makePlayers(7), now: NOW }), /between 8 and 12/);
  assert.throws(() => createGame({ players: makePlayers(13), now: NOW }), /between 8 and 12/);
  const players = makePlayers(8);
  const state = createGame({
    players,
    options: { turns: 12, threshold: 90, clueSeconds: 60, guessSeconds: 30, scorerInfo: { label: 'Fake' } },
    now: NOW,
    rng: mulberry32(7),
  });
  assert.equal(state.totalRounds, 12);
  assert.equal(state.options.threshold, 90);
  assert.equal(state.durations.clue, 60000);
  assert.equal(state.durations.guess, 30000);
  assert.equal(state.durations.pick, PICK_MS);
  assert.equal(state.scorer.label, 'Fake');
  assert.equal(state.setterOrder.length, 8);
  const draws = state.order.map((id) => state.players[id].draw).sort((a, b) => a - b);
  assert.deepEqual(draws, [1, 2, 3, 4, 5, 6, 7, 8]);
  // Invalid options fall back to defaults.
  const fallback = createGame({ players, options: { turns: 99, threshold: 100, clueSeconds: 1, guessSeconds: 2 }, now: NOW });
  assert.equal(fallback.totalRounds, 4);
  assert.equal(fallback.options.threshold, 95);
  assert.equal(fallback.durations.clue, 90000);
  assert.equal(fallback.durations.guess, 45000);
});

// ---------------------------------------------------------------------------
// Dealing & pick phase
// ---------------------------------------------------------------------------

test('dealing view exposes setter position only to the drawn player', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  const p1 = state.order[0];
  const pub = publicView(state, { phase: 'dealing', drawnCount: 3, totalPlayers: 8 });
  assert.equal(pub.phase, 'dealing');
  assert.equal(pub.drawnCount, 3);
  assert.ok(pub.host.hint);
  assert.equal(JSON.stringify(pub).includes('"draw"'), false);

  const undrawn = playerView(state, p1, { phase: 'dealing', drawn: false, drawnCount: 3, totalPlayers: 8 });
  assert.equal(undrawn.drawn, false);
  assert.equal(undrawn.you, null);

  const drawn = playerView(state, p1, { phase: 'dealing', drawn: true, drawnCount: 3, totalPlayers: 8 });
  assert.equal(drawn.drawn, true);
  assert.equal(drawn.you.setterPosition, state.players[p1].draw);
  assert.equal(drawn.you.setterPosition, 1 + state.setterOrder.indexOf(p1));
  assert.equal(drawn.you.willSet, true);

  // Before beginRound1, actions fail.
  const res = await handleAction(state, p1, { type: 'pick_word', word: 'beach' }, NOW, ctx);
  assert.equal(res.ok, false);
});

test('setter pick: envelope privacy, validation, prepare warm-up', async () => {
  const { state, ctx, sim } = await setupGame({ n: 8 });
  beginRound1(state, NOW + 1);
  assert.equal(state.step, 'pick');
  assert.equal(state.round, 1);
  assert.equal(state.turn.envelope.length, ENVELOPE_SIZE);
  assert.equal(state.timer.endsAt, NOW + 1 + PICK_MS);
  const setter = state.turn.setterId;
  const other = guessers(state)[0];

  // Public and non-setter views never contain envelope or hidden word.
  const pub = publicView(state);
  assert.equal(pub.step, 'pick');
  assert.equal(JSON.stringify(pub).includes('envelope'), false);
  const otherView = playerView(state, other);
  assert.equal(otherView.you.isSetter, false);
  assert.equal(otherView.you.envelope, null);
  assert.equal(JSON.stringify(otherView).includes(state.turn.envelope[0]), false);

  // Setter sees the envelope, not a hidden word yet.
  const setterView = playerView(state, setter);
  assert.equal(setterView.you.isSetter, true);
  assert.deepEqual(setterView.you.envelope, state.turn.envelope);
  assert.equal(setterView.you.hiddenWord, null);

  // Non-setter cannot pick; setter cannot pick outside the envelope.
  let res = await handleAction(state, other, { type: 'pick_word', word: state.turn.envelope[0] }, NOW + 2, ctx);
  assert.equal(res.ok, false);
  res = await handleAction(state, setter, { type: 'pick_word', word: 'notinthebank' }, NOW + 2, ctx);
  assert.equal(res.ok, false);
  assert.equal(state.step, 'pick');

  const chosen = state.turn.envelope[2];
  res = await handleAction(state, setter, { type: 'pick_word', word: chosen.toUpperCase() }, NOW + 3, ctx);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.step, 'clue');
  assert.equal(state.turn.hiddenWord, chosen);
  assert.deepEqual(sim.calls.prepare, [chosen]);

  // After pick: setter view has hidden word; public/others still don't.
  assert.equal(playerView(state, setter).you.hiddenWord, chosen);
  const pub2 = publicView(state);
  assert.equal(JSON.stringify(pub2).includes(`"${chosen}"`), false);
  const otherView2 = playerView(state, other);
  assert.equal(JSON.stringify(otherView2).includes(`"${chosen}"`), false);
  assert.equal(otherView2.you.hiddenWord, null);
});

test('pick timeout auto-picks from the envelope and enters clue phase', async () => {
  const { state, ctx, sim } = await setupGame({ n: 8 });
  beginRound1(state, NOW);
  const envelope = [...state.turn.envelope];
  await onTimer(state, NOW + PICK_MS - 1, ctx);
  assert.equal(state.step, 'pick');
  await onTimer(state, NOW + PICK_MS, ctx);
  assert.equal(state.step, 'clue');
  assert.ok(envelope.includes(state.turn.hiddenWord));
  assert.deepEqual(sim.calls.prepare, [state.turn.hiddenWord]);
  assert.equal(state.timer.endsAt, NOW + PICK_MS + state.durations.clue);
});

// ---------------------------------------------------------------------------
// Clue phase
// ---------------------------------------------------------------------------

test('clue validation and scoring below threshold', async () => {
  const { state, ctx, sim } = await setupGame({ n: 8, options: { threshold: 95 } });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  const other = guessers(state)[0];

  let res = await handleAction(state, other, { type: 'clue', word: 'sand' }, NOW + 20, ctx);
  assert.equal(res.ok, false);
  res = await handleAction(state, setter, { type: 'clue', word: hidden }, NOW + 20, ctx);
  assert.equal(res.ok, false);
  res = await handleAction(state, setter, { type: 'clue', word: `${hidden} ball` }, NOW + 20, ctx);
  assert.equal(res.ok, false);
  res = await handleAction(state, setter, { type: 'clue', word: 'x' }, NOW + 20, ctx);
  assert.equal(res.ok, false);
  res = await handleAction(state, setter, { type: 'clue', word: 'hi!' }, NOW + 20, ctx);
  assert.equal(res.ok, false);

  sim.calls.score.length = 0;
  res = await handleAction(state, setter, { type: 'clue', word: 'sand' }, NOW + 21, ctx);
  assert.equal(res.ok, true, res.error);
  assert.equal(res.score, 10);
  assert.equal(state.step, 'clue');
  assert.equal(state.turn.clues.length, 1);
  assert.equal(state.turn.clues[0].score, 10);
  assert.equal(state.turn.clues[0].auto, false);
  assert.equal(state.turn.clues[0].stage, 1);
  assert.deepEqual(sim.calls.score, [[hidden, 'sand']]);

  // Public view shows clue + score, but never the hidden word.
  const pub = publicView(state);
  assert.deepEqual(pub.clues, [{ word: 'sand', score: 10, stage: 1, auto: false }]);
  assert.equal(JSON.stringify(pub).includes(`"${hidden}"`), false);

  // Duplicate clue is rejected.
  res = await handleAction(state, setter, { type: 'clue', word: 'Sand' }, NOW + 22, ctx);
  assert.equal(res.ok, false);
  assert.equal(state.turn.clues.length, 1);
});

test('clue reaching the threshold immediately opens guessing', async () => {
  const { state, ctx } = await setupGame({ n: 8, scoreMap: { sand: 90, sea: 95 } });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  let res = await handleAction(state, setter, { type: 'clue', word: 'sand' }, NOW + 20, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.step, 'clue');
  res = await handleAction(state, setter, { type: 'clue', word: 'sea' }, NOW + 21, ctx);
  assert.equal(res.ok, true);
  assert.equal(res.score, 95);
  assert.equal(state.step, 'guess');
  assert.equal(state.timer.endsAt, NOW + 21 + state.durations.guess);
  const guessStart = state.events.find((e) => e.type === 'guess_started');
  assert.equal(guessStart.thresholdMet, true);

  // Setter can no longer give clues once guessing is open.
  res = await handleAction(state, setter, { type: 'clue', word: 'wave' }, NOW + 22, ctx);
  assert.equal(res.ok, false);
  assert.ok(hidden);
});

test('ten clues without threshold auto-reveals closest unused word', async () => {
  let closestArgs = null;
  const { state, ctx, sim } = await setupGame({
    n: 8,
    simOpts: {
      closest(target, exclude) {
        closestArgs = { target, exclude };
        return { word: 'shoreline', score: 88.2, mode: 'embeddings' };
      },
    },
  });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  const pool = ['sand', 'wave', 'sun', 'shell', 'tide', 'coast', 'dune', 'surf', 'gull', 'salt', 'coral', 'foam']
    .filter((w) => !wordsMatch(w, hidden))
    .slice(0, 10);
  for (let i = 0; i < 9; i++) {
    const res = await handleAction(state, setter, { type: 'clue', word: pool[i] }, NOW + 30 + i, ctx);
    assert.equal(res.ok, true, res.error);
    assert.equal(state.step, 'clue');
  }
  const res = await handleAction(state, setter, { type: 'clue', word: pool[9] }, NOW + 50, ctx);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.step, 'guess');
  assert.equal(state.turn.clues.length, MAX_CLUES_PER_STAGE + 1);
  const last = state.turn.clues[state.turn.clues.length - 1];
  assert.equal(last.word, 'shoreline');
  assert.equal(last.score, 88.2);
  assert.equal(last.auto, true);
  assert.equal(closestArgs.target, hidden);
  assert.ok(closestArgs.exclude.includes(normalizeWord(hidden)));
  assert.ok(closestArgs.exclude.includes(pool[9]));
  const post = state.events.filter((e) => e.type === 'clue_scored').pop();
  assert.equal(post.auto, true);
  assert.equal(post.autoReason, 'limit');
  const started = state.events.filter((e) => e.type === 'guess_started').pop();
  assert.equal(started.thresholdMet, false);

  // Setter pressing "finish clues" early also auto-reveals the closest word.
  const st2 = await setupGame({
    n: 8,
    seed: 7,
    simOpts: { closest: () => ({ word: 'pebble', score: 70.5 }) },
  });
  await beginAndPick(st2.state, st2.ctx);
  const setter2 = st2.state.turn.setterId;
  await handleAction(st2.state, setter2, { type: 'clue', word: 'sand' }, NOW + 10, st2.ctx);
  const fin = await handleAction(st2.state, setter2, { type: 'finish_clues' }, NOW + 11, st2.ctx);
  assert.equal(fin.ok, true);
  assert.equal(st2.state.step, 'guess');
  assert.equal(st2.state.turn.clues.at(-1).word, 'pebble');
  assert.equal(st2.state.turn.clues.at(-1).auto, true);
});

test('clue phase timeout opens guessing and auto-reveals closest', async () => {
  const { state, ctx, sim } = await setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  await handleAction(state, setter, { type: 'clue', word: 'sand' }, NOW + 100, ctx);
  const endsAt = state.timer.endsAt;
  await onTimer(state, endsAt - 1, ctx);
  assert.equal(state.step, 'clue');
  await onTimer(state, endsAt, ctx);
  assert.equal(state.step, 'guess');
  assert.equal(sim.calls.closest.length, 1);
  assert.equal(state.turn.clues.at(-1).word, 'shore');
  assert.equal(state.turn.clues.at(-1).auto, true);
  assert.equal(state.events.filter((e) => e.type === 'clue_scored').pop().autoReason, 'timeout');
});

test('auto-revealed word skips excluded/hidden/duplicate suggestions', async () => {
  const { state, ctx } = await setupGame({
    n: 8,
    simOpts: {
      closest(target, exclude) {
        // First suggestion is a previous clue (excluded), then returns a duplicate hidden word;
        // simulate a misbehaving service by returning the hidden word itself.
        return { word: target, score: 100 };
      },
    },
  });
  await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 20, ctx);
  assert.equal(state.step, 'guess');
  assert.equal(state.turn.clues.length, 0);
});

// ---------------------------------------------------------------------------
// Guess phase
// ---------------------------------------------------------------------------

test('guessing: setter excluded, validation, simultaneous reveal, correct guess scores', async () => {
  const { state, ctx } = await setupGame({ n: 8, scoreMap: { sand: 90, sea: 95 } });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  await handleAction(state, setter, { type: 'clue', word: 'sea' }, NOW + 20, ctx);
  assert.equal(state.step, 'guess');
  const gs = guessers(state);
  const winner = gs[0];
  const loser = gs[1];

  // Setter cannot guess.
  let res = await handleAction(state, setter, { type: 'guess', words: [hidden] }, NOW + 21, ctx);
  assert.equal(res.ok, false);
  // Too many words without an extra slot.
  res = await handleAction(state, winner, { type: 'guess', words: ['one', 'two'] }, NOW + 21, ctx);
  assert.equal(res.ok, false);

  // Setter sees the hidden word; guessers do not.
  assert.equal(playerView(state, setter).you.hiddenWord, hidden);
  assert.equal(JSON.stringify(playerView(state, winner)).includes(`"${hidden}"`), false);

  res = await handleAction(state, winner, { type: 'guess', words: [hidden.toUpperCase()] }, NOW + 22, ctx);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.step, 'guess');
  assert.equal(playerView(state, winner).you.submitted, true);
  assert.equal(playerView(state, winner).you.canGuess, false);
  // Others cannot see the locked guess word yet.
  const otherView = playerView(state, loser);
  assert.equal(otherView.submittedCount, 1);
  assert.deepEqual(otherView.lockedNames, [state.players[winner].name]);
  assert.equal(JSON.stringify(otherView).includes(`"${hidden.toUpperCase()}"`), false);

  // Submitting twice fails.
  res = await handleAction(state, winner, { type: 'guess', words: ['again'] }, NOW + 23, ctx);
  assert.equal(res.ok, false);

  // Remaining guessers submit; last submission resolves the guess phase.
  for (const id of gs.slice(1)) {
    const r = await handleAction(state, id, { type: 'guess', words: ['wrong'] }, NOW + 25, ctx);
    assert.equal(r.ok, true, r.error);
  }
  assert.equal(state.step, 'result');
  assert.equal(state.players[winner].score, 1);
  assert.equal(state.players[winner].correctGuesses, 1);
  assert.equal(state.players[setter].score, 0);

  const tr = state.turn.turnResult;
  assert.equal(tr.hiddenWord, hidden);
  assert.equal(tr.reason, 'guessed');
  assert.equal(tr.multiplier, 1);
  assert.deepEqual(tr.correctIds, [winner]);
  assert.equal(tr.setterPoints, 0);
  assert.equal(tr.guesses.length, 7);
  assert.equal(tr.guesses.find((g) => g.playerId === winner).correct, true);
  assert.equal(tr.guesses.find((g) => g.playerId === winner).points, 1);
  assert.equal(tr.guesses.find((g) => g.playerId === loser).correct, false);

  // Result step: hidden word is now public.
  const pub = publicView(state);
  assert.equal(pub.step, 'result');
  assert.equal(pub.turnResult.hiddenWord, hidden);
  const wView = playerView(state, winner);
  assert.equal(wView.you.correct, true);
  assert.equal(wView.turnResult.hiddenWord, hidden);
  const lView = playerView(state, loser);
  assert.equal(lView.you.correct, false);

  // Result screen is host-paced: no timer runs until the host starts the next turn.
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingRound, 2);
  assert.equal(state.timer.endsAt, null);
  assert.equal(pub.awaitingNextRound, true);
  assert.equal(playerView(state, winner).nextRound, 2);
  await onTimer(state, NOW + 999999, ctx);
  assert.equal(state.round, 1);
  assert.equal(state.step, 'result');

  const prevSetter = setter;
  let hres = await handleHostAction(state, { type: 'startRound' }, NOW + 100, ctx);
  assert.equal(hres.ok, true, hres.error);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'pick');
  assert.notEqual(state.turn.setterId, prevSetter);
  assert.equal(state.turn.setterId, state.setterOrder[1]);
  assert.equal(state.turn.multiplier, 1);
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.timer.endsAt, NOW + 100 + PICK_MS);
  // Starting a round when nothing is waiting fails.
  hres = await handleHostAction(state, { type: 'startRound' }, NOW + 101, ctx);
  assert.equal(hres.ok, false);
});

test('plural-friendly guess matching', async () => {
  const { state, ctx } = await setupGame({ n: 8, simOpts: {} });
  // Override the picked word's plural behavior with a simple known flow.
  await beginAndPick(state, ctx);
  const hidden = state.turn.hiddenWord;
  const setter = state.turn.setterId;
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 20, ctx);
  const gs = guessers(state);
  await handleAction(state, gs[0], { type: 'guess', words: [`${hidden}s`] }, NOW + 21, ctx);
  for (const id of gs.slice(1)) await handleAction(state, id, { type: 'guess', words: ['nope'] }, NOW + 22, ctx);
  assert.equal(state.turn.turnResult.correctIds[0], gs[0]);
});

test('buying an extra answer costs 1 point, max one per turn, allows 2 guesses', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const hidden = state.turn.hiddenWord;
  const setter = state.turn.setterId;
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 20, ctx);
  const gs = guessers(state);
  const buyer = gs[0];

  // Setter can't act in guess phase at all.
  let res = await handleAction(state, setter, { type: 'buy_extra' }, NOW + 21, ctx);
  assert.equal(res.ok, false);

  res = await handleAction(state, buyer, { type: 'buy_extra' }, NOW + 21, ctx);
  assert.equal(res.ok, true);
  assert.equal(res.slots, 2);
  assert.equal(state.players[buyer].extrasPaid, 1);
  res = await handleAction(state, buyer, { type: 'buy_extra' }, NOW + 22, ctx);
  assert.equal(res.ok, false);
  assert.equal(state.players[buyer].extrasPaid, 1);
  assert.equal(playerView(state, buyer).you.slots, 2);
  assert.equal(playerView(state, buyer).you.canBuyExtra, false);

  // Can submit two words; second one is correct.
  res = await handleAction(state, buyer, { type: 'guess', words: ['definitelywrong', hidden] }, NOW + 23, ctx);
  assert.equal(res.ok, true, res.error);
  // Can't buy after locking in.
  res = await handleAction(state, gs[1], { type: 'guess', words: ['wrong'] }, NOW + 24, ctx);
  assert.equal(res.ok, true);
  res = await handleAction(state, gs[1], { type: 'buy_extra' }, NOW + 24, ctx);
  assert.equal(res.ok, false);

  for (const id of gs.slice(2)) {
    const r = await handleAction(state, id, { type: 'guess', words: ['wrong'] }, NOW + 25, ctx);
    assert.equal(r.ok, true);
  }
  assert.equal(state.step, 'result');
  assert.equal(state.turn.turnResult.correctIds[0], buyer);
  assert.equal(state.players[buyer].score, 1);
  assert.equal(state.players[buyer].extrasPaid, 1);
});

test('guess timeout resolves with missing guesses treated as no answer', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const hidden = state.turn.hiddenWord;
  const setter = state.turn.setterId;
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 20, ctx);
  const gs = guessers(state);
  await handleAction(state, gs[0], { type: 'guess', words: [hidden] }, NOW + 21, ctx);
  const endsAt = state.timer.endsAt;
  await onTimer(state, endsAt, ctx);
  assert.equal(state.step, 'result');
  assert.equal(state.turn.turnResult.correctIds[0], gs[0]);
  assert.equal(state.players[gs[0]].score, 1);
  const rows = state.turn.turnResult.guesses;
  assert.equal(rows.length, 7);
  assert.equal(rows.find((r) => r.playerId === gs[1]).words.length, 0);
});

// ---------------------------------------------------------------------------
// Stage scoring (setter)
// ---------------------------------------------------------------------------

test('three failed stages pay the setter 1 + 2 + 3 and then move on', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  const gs = guessers(state);
  const wrongWords = { [gs[0]]: 'wrong' };

  // Stage 1: no correct guess → setter +1, stage 2 opens.
  await handleAction(state, setter, { type: 'clue', word: 'sand' }, NOW + 20, ctx);
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 21, ctx);
  await submitAll(state, ctx, wrongWords, NOW + 22);
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 2);
  assert.equal(state.turn.stage, 2);
  assert.equal(state.turn.stageClues, 0);
  assert.equal(state.players[setter].score, 1);
  assert.equal(state.turn.setterPoints, 1);
  const adv = state.events.filter((e) => e.type === 'stage_advanced').pop();
  assert.equal(adv.stage, 2);
  assert.equal(adv.setterPoints, 1);
  const notice = publicView(state).stageNotice;
  assert.equal(notice.stage, 2);
  assert.equal(notice.setterPoints, 1);
  assert.equal(notice.stageWorth, 2);

  // Stage 2: again no correct → setter +2 (total 3), stage 3 opens.
  await handleAction(state, setter, { type: 'clue', word: 'wave' }, NOW + 30, ctx);
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 31, ctx);
  await submitAll(state, ctx, wrongWords, NOW + 32);
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 3);
  assert.equal(state.players[setter].score, 3);
  assert.equal(publicView(state).stageNotice.setterPoints, 2);
  assert.equal(publicView(state).stageNotice.stageWorth, 3);

  // Stage 3: again no correct → setter +3 (total 6), turn resolves exhausted.
  await handleAction(state, setter, { type: 'clue', word: 'sun' }, NOW + 40, ctx);
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 41, ctx);
  await submitAll(state, ctx, wrongWords, NOW + 42);
  assert.equal(state.step, 'result');
  assert.equal(state.players[setter].score, 6);
  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'exhausted');
  assert.equal(tr.setterPoints, 6);
  assert.deepEqual(tr.stageAwards, [
    { stage: 1, points: 1 },
    { stage: 2, points: 2 },
    { stage: 3, points: 3 },
  ]);
  assert.equal(tr.correctIds.length, 0);
  assert.equal(tr.hiddenWord, state.turn.hiddenWord);
});

test('setter keeps earlier stage points if the word is guessed in a later stage', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const hidden = state.turn.hiddenWord;
  const setter = state.turn.setterId;
  const gs = guessers(state);

  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 20, ctx);
  await submitAll(state, ctx, { [gs[0]]: 'wrong' }, NOW + 21);
  assert.equal(state.players[setter].score, 1);
  assert.equal(state.stage, 2);

  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 30, ctx);
  await submitAll(state, ctx, { [gs[1]]: hidden }, NOW + 31);
  assert.equal(state.step, 'result');
  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'guessed');
  assert.equal(tr.setterPoints, 1);
  assert.deepEqual(tr.correctIds, [gs[1]]);
  assert.equal(state.players[gs[1]].score, 1);
  assert.equal(state.players[setter].score, 1);
});

test('round 2 doubles guess points and setter stage points', async () => {
  const { state, ctx } = await setupGame({ n: 8, options: { turns: 12 } });
  const star = state.setterOrder[5]; // never a setter in turns 1..9
  // Turn 1 quick: guessed correctly at stage 1.
  await beginAndPick(state, ctx);
  let hidden = state.turn.hiddenWord;
  let setter = state.turn.setterId;
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 10, ctx);
  await submitAll(state, ctx, { [star]: hidden }, NOW + 11);
  assert.equal(state.players[star].score, 1);
  let hres = await handleHostAction(state, { type: 'startRound' }, NOW + 20, ctx);
  assert.equal(hres.ok, true, hres.error);

  // Turns 2..8: skip quickly (nobody guesses) → each setter banks 6.
  for (let t = 2; t <= 8; t++) {
    assert.equal(state.round, t);
    assert.equal(state.turn.multiplier, 1);
    hidden = state.turn.hiddenWord || state.turn.envelope[0];
    setter = state.turn.setterId;
    const gs2 = guessers(state);
    const before = state.players[setter].score;
    await handleAction(state, setter, { type: 'pick_word', word: hidden }, NOW + 100 * t, ctx);
    for (let s = 1; s <= 3; s++) {
      await handleAction(state, setter, { type: 'finish_clues' }, NOW + 100 * t + s * 10, ctx);
      await submitAll(state, ctx, { [gs2[0]]: 'wrong' }, NOW + 100 * t + s * 10 + 1);
    }
    assert.equal(state.step, 'result');
    assert.equal(state.players[setter].score - before, 6);
    hres = await handleHostAction(state, { type: 'startRound' }, NOW + 100 * t + 50, ctx);
    assert.equal(hres.ok, true, hres.error);
  }

  // Turn 9 wraps the setter order → round 2: doubled points.
  assert.equal(state.round, 9);
  assert.equal(state.turn.multiplier, 2);
  hidden = state.turn.envelope[0];
  setter = state.turn.setterId;
  assert.equal(setter, state.setterOrder[0]);
  const target = state.setterOrder[3]; // banked 6 as setter of turn 4, never a correct guesser yet
  assert.equal(state.players[target].score, 6);
  await handleAction(state, setter, { type: 'pick_word', word: hidden }, NOW + 2000, ctx);
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 2001, ctx);
  await submitAll(state, ctx, { [target]: hidden }, NOW + 2002);
  assert.equal(state.players[target].score, 8); // 6 from turn 4 + doubled 2 from turn 9
  assert.equal(state.players[star].score, 7); // 1 from turn 1 + 6 from setting turn 6
  assert.equal(state.turn.turnResult.multiplier, 2);
  assert.equal(state.turn.turnResult.guesses.find((g) => g.playerId === target).points, 2);
});

test('round 2 setter bank doubles to 2 / 4 / 6', async () => {
  const { state, ctx } = await setupGame({ n: 8, options: { turns: 12 } });
  beginRound1(state, NOW);
  // Fast-forward turns 1..8: every setter banks 6 (nobody guesses), host starts each next turn.
  for (let t = 1; t <= 8; t++) {
    assert.equal(state.round, t);
    assert.equal(state.step, 'pick');
    const setter = state.turn.setterId;
    await handleAction(state, setter, { type: 'pick_word', word: state.turn.envelope[0] }, NOW + 10 * t, ctx);
    for (let s = 1; s <= 3; s++) {
      await handleAction(state, setter, { type: 'finish_clues' }, NOW + 10 * t + s, ctx);
      await submitAll(state, ctx, {}, NOW + 10 * t + s);
    }
    assert.equal(state.players[setter].score, 6);
    const hres = await handleHostAction(state, { type: 'startRound' }, NOW + 10 * t + 9, ctx);
    assert.equal(hres.ok, true, hres.error);
  }
  assert.equal(state.round, 9);
  assert.equal(state.turn.multiplier, 2);
  const setter = state.turn.setterId;
  const prevScore = state.players[setter].score;
  await handleAction(state, setter, { type: 'pick_word', word: state.turn.envelope[0] }, NOW + 500, ctx);
  for (let s = 1; s <= 3; s++) {
    await handleAction(state, setter, { type: 'finish_clues' }, NOW + 500 + s, ctx);
    await submitAll(state, ctx, {}, NOW + 500 + s);
  }
  assert.equal(state.step, 'result');
  assert.equal(state.players[setter].score - prevScore, 12);
  assert.deepEqual(state.turn.turnResult.stageAwards.map((a) => a.points), [2, 4, 6]);
});

// ---------------------------------------------------------------------------
// Host controls
// ---------------------------------------------------------------------------

test('host endRound forces each step, startRound begins next turn, players cannot use them', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  let res = await handleHostAction(state, { type: 'endRound' }, NOW, ctx);
  assert.equal(res.ok, false);
  res = await handleHostAction(state, { type: 'startRound' }, NOW, ctx);
  assert.equal(res.ok, false);

  beginRound1(state, NOW);
  const setter1 = state.turn.setterId;
  // pick → auto-pick
  res = await handleHostAction(state, { type: 'endRound' }, NOW + 1, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.step, 'clue');
  assert.ok(state.turn.envelope.includes(state.turn.hiddenWord));
  // stage 1: clue → guess (auto reveal)
  res = await handleHostAction(state, { type: 'endRound' }, NOW + 2, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.step, 'guess');
  // guess → stage 2 clue, setter banks +1
  res = await handleHostAction(state, { type: 'endRound' }, NOW + 3, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 2);
  assert.equal(state.players[setter1].score, 1);
  // stage 2: clue → guess → stage 3 clue, setter banks +2 (total 3)
  await handleHostAction(state, { type: 'endRound' }, NOW + 4, ctx);
  assert.equal(state.step, 'guess');
  await handleHostAction(state, { type: 'endRound' }, NOW + 5, ctx);
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 3);
  assert.equal(state.players[setter1].score, 3);
  // stage 3: clue → guess → result, setter banks +3 (total 6)
  await handleHostAction(state, { type: 'endRound' }, NOW + 6, ctx);
  assert.equal(state.step, 'guess');
  await handleHostAction(state, { type: 'endRound' }, NOW + 7, ctx);
  assert.equal(state.step, 'result');
  assert.equal(state.players[setter1].score, 6);
  assert.equal(state.awaitingNextRound, true);
  // pause/resume while waiting for the host fails
  res = await handleHostAction(state, { type: 'pause' }, NOW + 8, ctx);
  assert.equal(res.ok, false);
  // player actions fail during result
  res = await handleAction(state, state.order[1], { type: 'guess', words: ['x'] }, NOW + 8, ctx);
  assert.equal(res.ok, false);
  // result → endRound starts the next turn; startRound also works
  res = await handleHostAction(state, { type: 'endRound' }, NOW + 9, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'pick');
  assert.equal(state.awaitingNextRound, false);
  // unknown action
  res = await handleHostAction(state, { type: 'bogus' }, NOW + 10, ctx);
  assert.equal(res.ok, false);
});

test('pause and resume freeze the timer', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  beginRound1(state, NOW);
  const endsAt = state.timer.endsAt;
  let res = await handleHostAction(state, { type: 'pause' }, NOW + 1000, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.timer.paused, true);
  assert.equal(state.timer.endsAt, null);
  assert.equal(state.timer.remainingMs, endsAt - (NOW + 1000));
  res = await handleHostAction(state, { type: 'pause' }, NOW + 2000, ctx);
  assert.equal(res.ok, false);
  // Timer expiry while paused does nothing.
  await onTimer(state, NOW + 999999, ctx);
  assert.equal(state.step, 'pick');
  res = await handleHostAction(state, { type: 'resume' }, NOW + 3000, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.timer.paused, false);
  assert.equal(state.timer.endsAt, NOW + 3000 + (endsAt - (NOW + 1000)));
  res = await handleHostAction(state, { type: 'resume' }, NOW + 4000, ctx);
  assert.equal(res.ok, false);
});

// ---------------------------------------------------------------------------
// End of game, ranking, payout, ties
// ---------------------------------------------------------------------------

test('game ends after the final turn result, ranks by score and pays out minus extras', async () => {
  const { state, ctx } = await setupGame({ n: 8, options: { turns: 3 } });
  const order = state.setterOrder;
  // Turn 1: p_a sets; two players guess correctly.
  beginRound1(state, NOW);
  let turn = state.turn;
  let gs = guessers(state);
  const guard = state;
  const setter1 = guard.setterOrder[0];
  assert.equal(turn.setterId, setter1);
  await handleAction(state, setter1, { type: 'pick_word', word: turn.envelope[0] }, NOW + 10, ctx);
  const hidden1 = turn.hiddenWord;
  await handleAction(state, setter1, { type: 'finish_clues' }, NOW + 11, ctx);
  // Pick correct guessers who are not setters in turns 2 or 3.
  const g1 = guard.setterOrder[3];
  const g2 = guard.setterOrder[4];
  // g2 buys an extra answer (costs 1 at payout).
  await handleAction(state, g2, { type: 'buy_extra' }, NOW + 12, ctx);
  await submitAll(state, ctx, { [g1]: hidden1, [g2]: ['nope', hidden1] }, NOW + 13);
  assert.equal(state.step, 'result');
  assert.equal(state.awaitingNextRound, true);
  let hres = await handleHostAction(state, { type: 'startRound' }, NOW + 14, ctx);
  assert.equal(hres.ok, true, hres.error);

  // Turn 2: setter banks 6 (nobody guesses).
  turn = state.turn;
  const setter2 = turn.setterId;
  assert.equal(setter2, guard.setterOrder[1]);
  gs = guessers(state);
  await handleAction(state, setter2, { type: 'pick_word', word: turn.envelope[0] }, NOW + 100, ctx);
  for (let s = 1; s <= 3; s++) {
    await handleAction(state, setter2, { type: 'finish_clues' }, NOW + 100 + s, ctx);
    await submitAll(state, ctx, {}, NOW + 100 + s);
  }
  assert.equal(state.players[setter2].score, 6);
  assert.equal(state.step, 'result');
  hres = await handleHostAction(state, { type: 'startRound' }, NOW + 110, ctx);
  assert.equal(hres.ok, true, hres.error);

  // Turn 3: last turn; nobody guesses → setter3 banks 6; game ends on resolution.
  turn = state.turn;
  const setter3 = turn.setterId;
  assert.equal(setter3, guard.setterOrder[2]);
  assert.equal(state.round, 3);
  await handleAction(state, setter3, { type: 'pick_word', word: turn.envelope[0] }, NOW + 200, ctx);
  for (let s = 1; s <= 2; s++) {
    await handleAction(state, setter3, { type: 'finish_clues' }, NOW + 200 + s, ctx);
    await submitAll(state, ctx, {}, NOW + 200 + s);
    assert.equal(isEnded(state), false);
  }
  await handleAction(state, setter3, { type: 'finish_clues' }, NOW + 203, ctx);
  await submitAll(state, ctx, {}, NOW + 203);
  assert.equal(isEnded(state), true);
  assert.equal(state.step, 'ended');
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.awaitingRound, null);

  const res = state.result;
  assert.equal(res.winner, 'champion');
  assert.equal(res.reason, 'highest_score');
  assert.equal(res.players.length, 8);
  // Setters 2 and 3 tie at 6; both have 0 correct guesses, 0 extras; tiebreak = lower draw.
  const topScore = Math.max(...state.order.map((id) => state.players[id].score));
  assert.equal(topScore, 6);
  const tied = res.players.filter((p) => p.score === 6);
  assert.equal(tied.length, 2);
  const draws = tied.map((p) => p.draw);
  assert.ok(draws[0] < draws[1]);
  assert.equal(res.winnerId, tied[0].id);
  assert.equal(tied[0].rank, 1);
  assert.equal(tied[1].rank, 2);

  // Payout and extras deduction.
  for (const row of res.players) {
    const expected = payoutFor(row.rank, 8) - row.extrasPaid;
    assert.equal(row.points, expected);
    assert.equal(res.points[row.id], expected);
  }
  const g2Row = res.players.find((p) => p.id === g2);
  assert.equal(g2Row.extrasPaid, 1);
  assert.equal(g2Row.score, 1);
  const g1Row = res.players.find((p) => p.id === g1);
  assert.equal(g1Row.extrasPaid, 0);
  assert.equal(g1Row.score, 1);
  // g1 ranks above g2: same score, more correct guesses? equal (1); fewer extras → g1 above.
  assert.ok(g1Row.rank < g2Row.rank);
  // Last place delta is -2 (unless extras bought, which only lowers it).
  const lastRow = res.players.find((p) => p.rank === 8);
  assert.equal(lastRow.delta ?? lastRow.points, -2 - lastRow.extrasPaid);
  // Everyone has a game-night points delta.
  assert.equal(Object.keys(res.points).length, 8);
  // Host ended view still works.
  const pub = publicView(state);
  assert.equal(pub.phase, 'ended');
  assert.equal(pub.result.winnerId, res.winnerId);
  // Actions after end fail.
  let r = await handleAction(state, order[0], { type: 'pick_word', word: 'x' }, NOW + 999, ctx);
  assert.equal(r.ok, false);
});

test('isEnded and ended player view expose final result', async () => {
  const { state, ctx } = await setupGame({ n: 8, options: { turns: 3 } });
  beginRound1(state, NOW);
  const star = state.setterOrder[5]; // never the setter in a 3-turn game
  for (let t = 1; t <= 3; t++) {
    assert.equal(state.round, t);
    const turn = state.turn;
    const hidden = turn.envelope[0];
    await handleAction(state, turn.setterId, { type: 'pick_word', word: hidden }, NOW + 10 * t, ctx);
    await handleAction(state, turn.setterId, { type: 'finish_clues' }, NOW + 10 * t + 1, ctx);
    const gs = guessers(state);
    await submitAll(state, ctx, { [star]: hidden }, NOW + 10 * t + 2);
    if (t < 3) {
      assert.equal(state.awaitingNextRound, true);
      const hres = await handleHostAction(state, { type: 'startRound' }, NOW + 10 * t + 3, ctx);
      assert.equal(hres.ok, true, hres.error);
    }
  }
  assert.equal(state.ended, true);
  const view = playerView(state, star);
  assert.equal(view.phase, 'ended');
  assert.equal(view.result.winnerId, star);
  assert.equal(view.result.points[star], 4);
  assert.equal(publicView(state).phase, 'ended');
});

// ---------------------------------------------------------------------------
// Redaction / leaks
// ---------------------------------------------------------------------------

test('hidden word never leaks into public or other-player views before reveal', async () => {
  const { state, ctx } = await setupGame({ n: 10, options: { threshold: 95 } });
  beginRound1(state, NOW);
  const setter = state.turn.setterId;
  const other = guessers(state)[0];
  const hidden = state.turn.envelope[4];
  await handleAction(state, setter, { type: 'pick_word', word: hidden }, NOW + 1, ctx);

  const assertNoLeak = (label) => {
    const pub = JSON.stringify(publicView(state));
    assert.equal(pub.includes(`"${hidden}"`), false, `publicView leaks hidden word during ${label}`);
    const ov = JSON.stringify(playerView(state, other));
    assert.equal(ov.includes(`"${hidden}"`), false, `other playerView leaks hidden word during ${label}`);
    const setterV = playerView(state, setter);
    assert.equal(setterV.you.hiddenWord, hidden, `setter should know the word during ${label}`);
  };

  assertNoLeak('clue');
  await handleAction(state, setter, { type: 'clue', word: 'sand' }, NOW + 2, ctx);
  assertNoLeak('clue-after-1');
  await handleAction(state, setter, { type: 'finish_clues' }, NOW + 3, ctx);
  assertNoLeak('guess');
  // Other players' locked guesses are private until reveal.
  const g2 = guessers(state)[1];
  await handleAction(state, g2, { type: 'guess', words: [hidden] }, NOW + 4, ctx);
  const leaked = JSON.stringify(playerView(state, other));
  assert.equal(leaked.includes(`"${hidden}"`), false, 'locked guess leaked before reveal');
  // Hidden word appears in the setter's envelope only during pick.
  assert.equal(JSON.stringify(playerView(state, setter)).includes('envelope":"'), false);
});

test('host publicView provides generic host panel data', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  beginRound1(state, NOW);
  let pub = publicView(state);
  assert.equal(pub.host.stepLabel, 'PICK HIDDEN WORD');
  assert.equal(pub.host.stats.length, 4);
  assert.equal(pub.host.roster.length, 8);
  assert.ok(pub.host.feed.length >= 1);
  assert.ok(pub.host.hint === undefined);
  // Dealing host block has hint (used by generic host panel).
  const dealing = publicView(state, { phase: 'dealing', drawnCount: 0, totalPlayers: 8 });
  assert.ok(dealing.host.hint);
});

test('default export exposes the full engine contract', () => {
  for (const fn of ['createGame', 'beginRound1', 'handleAction', 'handleHostAction', 'onTimer', 'isEnded', 'publicView', 'playerView']) {
    assert.equal(typeof engine[fn], 'function', fn);
  }
  assert.equal(engine.meta.id, 'hidden-word');
});

test('describePlayerAction produces privileged action-log lines for pick, clue, finish, buy_extra and guess', async () => {
  const { state, ctx } = await setupGame({ n: 8, scoreMap: { sandy: 55 } });
  const word = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  let d = describePlayerAction(state, setter, { type: 'pick_word', word });
  assert.equal(d.kind, 'pick');
  assert.equal(d.text, `picked the hidden word “${word}”`);

  assert.equal((await handleAction(state, setter, { type: 'clue', word: 'sandy' }, NOW + 20, ctx)).ok, true);
  d = describePlayerAction(state, setter, { type: 'clue', word: 'sandy' });
  assert.equal(d.kind, 'clue');
  assert.equal(d.text, 'clued “sandy” — scored 55% (stage 1)');

  assert.equal((await handleAction(state, setter, { type: 'finish_clues' }, NOW + 30, ctx)).ok, true);
  d = describePlayerAction(state, setter, { type: 'finish_clues' });
  assert.equal(d.kind, 'clue');
  assert.equal(d.text, 'finished giving clues (stage 1)');
  assert.equal(state.step, 'guess');

  const [g1, g2] = guessers(state);
  assert.equal((await handleAction(state, g1, { type: 'buy_extra' }, NOW + 40, ctx)).ok, true);
  d = describePlayerAction(state, g1, { type: 'buy_extra' });
  assert.equal(d.text, `bought an extra answer slot (+${EXTRA_ANSWER_COST} pts)`);

  assert.equal((await handleAction(state, g1, { type: 'guess', words: [word] }, NOW + 50, ctx)).ok, true);
  d = describePlayerAction(state, g1, { type: 'guess', words: [word] });
  assert.equal(d.kind, 'guess');
  assert.equal(d.text, `guessed “${word}” — correct`);

  assert.equal((await handleAction(state, g2, { type: 'guess', words: ['notit'] }, NOW + 60, ctx)).ok, true);
  d = describePlayerAction(state, g2, { type: 'guess', words: ['notit'] });
  assert.equal(d.kind, 'guess');
  assert.ok(d.text.startsWith('guessed “notit” — '), d.text);
  assert.equal(describePlayerAction(state, 'nope', { type: 'guess', words: ['x'] }), null);
});
