import test from 'node:test';
import assert from 'node:assert/strict';
import engine, {
  MIN_PLAYERS,
  MAX_PLAYERS,
  ENVELOPE_SIZE,
  WORDS_PER_SETTER,
  MAX_STAGES,
  MAX_CLUES_PER_STAGE,
  THRESHOLD,
  STAGE_BANK,
  PENALTY,
  POINTS_PAYOUT,
  PICK_MS,
  PICK_SECOND_CHOICES,
  GUESS_SECOND_CHOICES,
  createGame,
  beginRound1,
  handleAction,
  handleHostAction,
  onTimer,
  publicView,
  playerView,
  excludePlayer,
  describePlayerAction,
  isEnded,
  payoutFor,
  stageBankFor,
  wordsMatch,
  normalizeWord,
  validClueShape,
} from '../public/games/hidden-word/engine.js';
import { WORDS, CALIBRATION_ANCHORS } from '../public/games/hidden-word/words.js';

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

function makeSim(scoreMap = {}) {
  const calls = { prepare: [], score: [], closest: [] };
  const sim = {
    calls,
    async score(target, clue) {
      calls.score.push([target, clue]);
      const key = String(clue).toLowerCase();
      if (key in scoreMap) return { score: scoreMap[key], mode: 'embeddings', model: 'fake' };
      if (key.startsWith('low')) return { score: 10, mode: 'embeddings', model: 'fake' };
      if (key === 'almost') return { score: 94.9, mode: 'embeddings', model: 'fake' };
      if (key === 'atline') return { score: 95, mode: 'embeddings', model: 'fake' };
      return { score: 97, mode: 'embeddings', model: 'fake' };
    },
    async prepare(target) {
      calls.prepare.push(target);
    },
    async closest(target, exclude = []) {
      calls.closest.push([target, exclude]);
      return { word: 'shore', score: 84.2, mode: 'embeddings' };
    },
    describe() {
      return { mode: 'embeddings', model: 'fake', label: 'Fake scorer' };
    },
  };
  return sim;
}

const NOW = 1_000_000;
let clueSeq = 0;
function letters(n) {
  let s = '';
  let x = Math.max(0, Math.floor(n));
  do {
    s = String.fromCharCode(97 + (x % 26)) + s;
    x = Math.floor(x / 26) - 1;
  } while (x >= 0);
  return s;
}
const lowClue = (i) => `low${letters(i)}`;
const hitClue = () => `hit${letters(clueSeq++)}`;

function setupGame({ n = 8, options = {}, scoreMap = {}, seed = 42 } = {}) {
  const rng = mulberry32(seed);
  const players = makePlayers(n);
  const sim = makeSim(scoreMap);
  const ctx = { similarity: sim };
  const state = createGame({
    players,
    options: { ...options, scorerInfo: sim.describe() },
    now: NOW,
    rng,
  });
  return { state, sim, ctx, players, rng };
}

function guessers(state) {
  return state.order.filter((id) => id !== state.turn.setterId);
}

async function pick(state, ctx, word, now = NOW + 100) {
  return handleAction(state, state.turn.setterId, { type: 'pick_word', word }, now, ctx);
}

async function beginAndPick(state, ctx, word, now = NOW + 1) {
  beginRound1(state, now);
  const chosen = word ?? state.turn.envelope[0];
  const res = await pick(state, ctx, chosen, now + 10);
  assert.equal(res.ok, true, res.error);
  return chosen;
}

async function sendClue(state, ctx, word, now = NOW + 1000) {
  return handleAction(state, state.turn.setterId, { type: 'clue', word }, now, ctx);
}

async function openGuess(state, ctx, word = 'hitone', now = NOW + 1000) {
  const res = await sendClue(state, ctx, word, now);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.step, 'guess');
  return res;
}

async function submitAll(state, ctx, wordsByPlayer = {}, now = NOW + 2000) {
  const gs = guessers(state);
  for (const id of gs) {
    const w = wordsByPlayer[id] ?? 'wrongword';
    const res = await handleAction(state, id, { type: 'guess', words: Array.isArray(w) ? w : [w] }, now, ctx);
    assert.equal(res.ok, true, res.error);
  }
}

// Complete the current word with a correct guess (opens guessing with a high clue).
async function finishWordGuessed(state, ctx, correctIds = [], now = NOW + 3000) {
  if (state.step === 'pick') {
    const res = await pick(state, ctx, state.turn.envelope[0], now);
    assert.equal(res.ok, true, res.error);
  }
  const hidden = state.turn.hiddenWord;
  const clue = hitClue();
  await openGuess(state, ctx, clue, now + 1);
  const map = {};
  for (const id of correctIds) map[id] = hidden;
  await submitAll(state, ctx, map, now + 2);
}

function hostStart(state, ctx, now = NOW + 5000) {
  return handleHostAction(state, { type: 'startRound' }, now, ctx);
}

async function failStageByGuess(state, ctx, clue, now = NOW + 4000) {
  // Assumes state.step === 'clue'; opens guessing with `clue`, then nobody guesses.
  await openGuess(state, ctx, clue, now);
  await submitAll(state, ctx, {}, now + 1);
}

// ---------------------------------------------------------------------------
// Meta / word bank / helpers
// ---------------------------------------------------------------------------

test('meta and word bank are valid', () => {
  assert.equal(engine.meta.id, 'hidden-word');
  assert.equal(engine.meta.minPlayers, MIN_PLAYERS);
  assert.equal(engine.meta.maxPlayers, null);
  assert.equal(MAX_PLAYERS, Infinity);
  assert.ok(engine.meta.optionDefs.some((o) => o.key === 'clueSeconds' && o.default === 600));
  const pickOpt = engine.meta.optionDefs.find((o) => o.key === 'pickSeconds');
  assert.ok(pickOpt, 'pickSeconds option exists');
  assert.equal(pickOpt.default, 40, 'pick timer defaults to 40s');
  assert.deepEqual([...PICK_SECOND_CHOICES], [20, 30, 40, 60, 90, 120]);
  const guessOpt = engine.meta.optionDefs.find((o) => o.key === 'guessSeconds');
  assert.ok(guessOpt, 'guessSeconds option exists');
  assert.equal(guessOpt.default, 600, 'guess timer defaults to 10 minutes');
  assert.ok(guessOpt.choices.every((c) => c.value >= 600), 'every guess-timer choice is at least 10 minutes');
  assert.equal(Math.min(...guessOpt.choices.map((c) => c.value)), 600, 'minimum guess timer is 10 minutes');
  assert.deepEqual([...GUESS_SECOND_CHOICES], [600, 840, 1200]);
  assert.equal(engine.meta.optionDefs.some((o) => o.key === 'turns' || o.key === 'threshold'), false);
  assert.equal(new Set(WORDS).size, WORDS.length);
  assert.ok(WORDS.length >= 5000, `expanded word bank should have 5000+ words, got ${WORDS.length}`);
  assert.ok(WORDS.includes('rain boot'), 'word bank includes 2-word common nouns');
  assert.ok(WORDS.includes('alarm clock'), 'word bank includes everyday 2-word nouns');
  assert.ok(WORDS.some((w) => !w.includes(' ')) && WORDS.some((w) => w.includes(' ')), 'mix of 1-word and 2-word nouns');
  const seenFlat = new Set();
  for (const w of WORDS) {
    assert.match(w, /^[a-z]+( [a-z]+)?$/, `bad word ${w}`);
    assert.ok(w.length <= 24, `word too long: ${w}`);
    const flat = w.replace(/ /g, '');
    assert.equal(seenFlat.has(flat), false, `duplicate collapsed form for ${w}`);
    seenFlat.add(flat);
  }
  assert.equal(CALIBRATION_ANCHORS.length, 500, 'balanced 500-word calibration anchor set');
  assert.equal(new Set(CALIBRATION_ANCHORS).size, CALIBRATION_ANCHORS.length);
  for (const a of CALIBRATION_ANCHORS) assert.match(a, /^[a-z]+$/, `bad anchor ${a}`);
  assert.equal(wordsMatch('rain boot', 'rain boots'), true);
  assert.equal(wordsMatch('rain boot', 'rainboot'), true);
  assert.equal(wordsMatch('rain boot', 'rainboots'), true);
  assert.equal(wordsMatch('rain boot', 'rain-boot'), true);
  assert.equal(wordsMatch('rain boot', 'puddle'), false);
  // Rare / trick / archaic words were pruned from the everyday pool.
  for (const rare of ['newt', 'gecko', 'salamander', 'pomegranate', 'papaya', 'zucchini', 'pistachio', 'hazelnut', 'brooch', 'atlas', 'sleet', 'prairie', 'marsh', 'glacier', 'centipede']) {
    assert.equal(WORDS.includes(rare), false, `rare or trick word should not be in the pool: ${rare}`);
  }
});

test('scoring helpers and constants', () => {
  assert.equal(THRESHOLD, 95);
  assert.equal(MAX_CLUES_PER_STAGE, 20);
  assert.equal(WORDS_PER_SETTER, 5);
  assert.equal(ENVELOPE_SIZE, 5);
  assert.equal(PENALTY, 2);
  assert.deepEqual([...STAGE_BANK], [0, 1, 2, 6]);
  assert.equal(stageBankFor(0), 0);
  assert.equal(stageBankFor(1), 1);
  assert.equal(stageBankFor(2), 2);
  assert.equal(stageBankFor(3), 6);
  assert.equal(stageBankFor(99), 6);
  assert.equal(payoutFor(1, 8), POINTS_PAYOUT.first);
  assert.equal(payoutFor(2, 8), POINTS_PAYOUT.second);
  assert.equal(payoutFor(3, 8), POINTS_PAYOUT.third);
  assert.equal(payoutFor(4, 8), 0);
  assert.equal(payoutFor(7, 8), POINTS_PAYOUT.secondLast);
  assert.equal(payoutFor(8, 8), POINTS_PAYOUT.last);
  assert.equal(payoutFor(1, 12), 4);
  assert.equal(payoutFor(11, 12), -1);
  assert.equal(payoutFor(12, 12), -2);
  assert.equal(payoutFor(1, 2), 4);
  assert.equal(payoutFor(2, 2), -2);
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
  assert.throws(() => createGame({ players: makePlayers(1), now: NOW }), /at least 2/);
  const two = createGame({ players: makePlayers(2), now: NOW, rng: mulberry32(7) });
  assert.equal(two.order.length, 2, '2 players accepted');
  assert.equal(createGame({ players: makePlayers(20), now: NOW, rng: mulberry32(7) }).order.length, 20, 'no upper limit');
  const players = makePlayers(8);
  const state = createGame({
    players,
    options: { pickSeconds: 90, clueSeconds: 360, guessSeconds: 840, scorerInfo: { label: 'Fake' } },
    now: NOW,
    rng: mulberry32(7),
  });
  assert.equal(state.totalRounds, 8 * 5);
  assert.equal(state.wordsPerSetter, 5);
  assert.equal(state.threshold, 95);
  assert.equal(state.options.clueSeconds, 360);
  assert.equal(state.durations.clue, 360000);
  assert.equal(state.durations.guess, 840000);
  assert.equal(state.options.pickSeconds, 90);
  assert.equal(state.durations.pick, 90000);
  assert.equal(state.scorer.label, 'Fake');
  assert.equal(state.setterOrder.length, 8);
  const draws = state.order.map((id) => state.players[id].draw).sort((a, b) => a - b);
  assert.deepEqual(draws, [1, 2, 3, 4, 5, 6, 7, 8]);
  // Invalid/legacy options fall back to defaults (10-minute clue clock; 10-minute minimum guessing).
  const fallback = createGame({ players, options: { pickSeconds: 5, clueSeconds: 1, guessSeconds: 2, turns: 99 }, now: NOW });
  assert.equal(fallback.durations.pick, PICK_MS);
  assert.equal(fallback.durations.clue, 600000);
  assert.equal(fallback.durations.guess, 600000);
  // Legacy sub-10-minute guess settings are no longer accepted.
  const legacy = createGame({ players, options: { guessSeconds: 45 }, now: NOW, rng: mulberry32(7) });
  assert.equal(legacy.durations.guess, 600000);
  const legacy90 = createGame({ players, options: { guessSeconds: 90 }, now: NOW, rng: mulberry32(7) });
  assert.equal(legacy90.durations.guess, 600000);
  assert.equal(fallback.totalRounds, 40);
  // 12 players → 60 given words in total.
  const big = createGame({ players: makePlayers(12), now: NOW, rng: mulberry32(9) });
  assert.equal(big.totalRounds, 60);
});

// ---------------------------------------------------------------------------
// Dealing & pick phase
// ---------------------------------------------------------------------------

test('dealing view exposes setter position only to the drawn player', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  const p1 = state.order[0];
  const pub = publicView(state, { phase: 'dealing', drawnCount: 3, totalPlayers: 8 });
  assert.equal(pub.phase, 'dealing');
  assert.equal(pub.drawnCount, 3);
  assert.equal(pub.totalRounds, 40);
  assert.equal(pub.wordsPerSetter, 5);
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
  assert.equal(drawn.you.wordsPerSetter, 5);

  const res = await handleAction(state, p1, { type: 'pick_word', word: 'beach' }, NOW, ctx);
  assert.equal(res.ok, false);
});

test('setter run starts with 5 given words; pick stays private and warms the scorer', async () => {
  const { state, ctx, sim } = setupGame({ n: 8 });
  beginRound1(state, NOW + 1);
  assert.equal(state.step, 'pick');
  assert.equal(state.round, 1);
  assert.equal(state.totalRounds, 40);
  assert.equal(state.turn.envelope.length, ENVELOPE_SIZE);
  assert.equal(state.timer.endsAt, NOW + 1 + PICK_MS);
  const setter = state.turn.setterId;
  assert.equal(setter, state.setterOrder[0]);
  const other = guessers(state)[0];

  // Public and non-setter views never contain the envelope or hidden word.
  const pub = publicView(state);
  assert.equal(pub.step, 'pick');
  assert.equal(pub.setter.position, 1);
  assert.equal(pub.setter.count, 8);
  assert.equal(pub.setter.wordIndex, 1);
  assert.equal(pub.wordsPerSetter, 5);
  assert.equal(pub.host.stats[0].label, 'Word');
  assert.equal(pub.host.stats[0].value, '1 / 40');
  assert.equal(JSON.stringify(pub).includes(state.turn.envelope[0]), false);
  const otherView = playerView(state, other);
  assert.equal(otherView.you.isSetter, false);
  assert.equal(otherView.you.envelope, null);
  assert.equal(otherView.you.envelopeAll, null);
  assert.equal(JSON.stringify(otherView).includes(state.turn.envelope[0]), false);

  const setterView = playerView(state, setter);
  assert.equal(setterView.you.isSetter, true);
  assert.deepEqual(setterView.you.envelope, state.turn.envelope);
  assert.equal(setterView.you.envelopeAll.length, 5);
  assert.ok(setterView.you.envelopeAll.every((w) => w.used === false));
  assert.equal(setterView.you.wordsLeftInRun, 5);
  assert.equal(setterView.you.wordIndex, 1);
  assert.equal(setterView.you.hiddenWord, null);

  // Non-setter cannot pick; setter cannot pick outside the remaining given words.
  let res = await handleAction(state, other, { type: 'pick_word', word: state.turn.envelope[0] }, NOW + 2, ctx);
  assert.equal(res.ok, false);
  res = await pick(state, ctx, 'notinthewordbank', NOW + 2);
  assert.equal(res.ok, false);
  assert.equal(state.step, 'pick');

  const chosen = state.turn.envelope[2];
  res = await pick(state, ctx, chosen.toUpperCase(), NOW + 3);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.step, 'clue');
  assert.equal(state.turn.hiddenWord, chosen);
  assert.deepEqual(sim.calls.prepare, [chosen]);
  assert.equal(state.timer.endsAt, NOW + 3 + state.durations.clue);
  assert.equal(state.durations.clue, 600000, '10 minute default clue clock');

  // After pick: setter sees hidden word + their remaining given words; others don't.
  const sv2 = playerView(state, setter);
  assert.equal(sv2.you.hiddenWord, chosen);
  assert.deepEqual(sv2.you.envelopeAll.filter((w) => w.used).map((w) => w.word), [chosen]);
  assert.equal(sv2.you.wordsLeftInRun, 4);
  const pub2 = publicView(state);
  assert.equal(JSON.stringify(pub2).includes(`"${chosen}"`), false);
  const otherView2 = playerView(state, other);
  assert.equal(JSON.stringify(otherView2).includes(`"${chosen}"`), false);
  assert.equal(otherView2.you.hiddenWord, null);
  assert.equal(sv2.you.envelope, null, 'pick list is cleared once the word is chosen');
});

test('pick timeout auto-picks from the remaining given words', async () => {
  const { state, ctx, sim } = setupGame({ n: 8 });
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

test('clue validation, scoring below threshold, and refusal to stop early', async () => {
  const { state, ctx, sim } = setupGame({ n: 8 });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  const other = guessers(state)[0];

  let res = await handleAction(state, other, { type: 'clue', word: 'lowone' }, NOW + 20, ctx);
  assert.equal(res.ok, false, 'non-setter cannot clue');
  res = await sendClue(state, ctx, hidden, NOW + 20);
  assert.equal(res.ok, false);
  res = await sendClue(state, ctx, `${hidden} ball`, NOW + 20);
  assert.equal(res.ok, false);
  res = await sendClue(state, ctx, 'x', NOW + 20);
  assert.equal(res.ok, false);
  res = await sendClue(state, ctx, 'hi!', NOW + 20);
  assert.equal(res.ok, false);

  // Setter MUST keep giving clues until 95% — no manual finish.
  res = await handleAction(state, setter, { type: 'finish_clues' }, NOW + 20, ctx);
  assert.equal(res.ok, false);
  assert.match(res.error, /95%/);
  assert.equal(state.step, 'clue');

  sim.calls.score.length = 0;
  res = await sendClue(state, ctx, 'lowone', NOW + 21);
  assert.equal(res.ok, true, res.error);
  assert.equal(res.score, 10);
  assert.equal(state.step, 'clue');
  assert.equal(state.turn.clues.length, 1);
  assert.equal(state.turn.clues[0].score, 10);
  assert.equal(state.turn.stageClues, 1);
  assert.deepEqual(sim.calls.score, [[hidden, 'lowone']]);

  // Public view shows clue + score, never the hidden word; no auto-reveal ever runs.
  const pub = publicView(state);
  assert.deepEqual(pub.clues, [{ word: 'lowone', score: 10, stage: 1, auto: false }]);
  assert.equal(JSON.stringify(pub).includes(`"${hidden}"`), false);
  assert.equal(sim.calls.closest.length, 0);

  // Duplicate clue rejected.
  res = await sendClue(state, ctx, 'LowOne', NOW + 22);
  assert.equal(res.ok, false);
  assert.equal(state.turn.clues.length, 1);
  // Setter's phone sees clue budget + word points context.
  const sv = playerView(state, setter);
  assert.equal(sv.you.cluesRemaining, MAX_CLUES_PER_STAGE - 1);
  assert.equal(sv.you.potentialPoints, 1);
  assert.equal(sv.you.nextStageTotal, 2);
  assert.equal(sv.you.maxWordPoints, 6);
});

test('only a clue at 95% or above opens guessing', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const setter = state.turn.setterId;

  let res = await sendClue(state, ctx, 'almost', NOW + 20);
  assert.equal(res.ok, true);
  assert.equal(res.score, 94.9);
  assert.equal(state.step, 'clue');

  res = await sendClue(state, ctx, 'atline', NOW + 21);
  assert.equal(res.ok, true);
  assert.equal(res.score, 95);
  assert.equal(state.step, 'guess');
  assert.equal(state.timer.endsAt, NOW + 21 + state.durations.guess);
  const guessStart = state.events.find((e) => e.type === 'guess_started');
  assert.equal(guessStart.thresholdMet, true);
  assert.equal(guessStart.threshold, 95);

  res = await sendClue(state, ctx, 'hitagain', NOW + 22);
  assert.equal(res.ok, false, 'setter cannot clue once guessing is open');
  assert.ok(setter);
});

test('20 clues without reaching 95%: setter loses 2 and the next player starts', async () => {
  const { state, ctx, sim } = setupGame({ n: 8 });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  const setter2 = state.setterOrder[1];

  for (let i = 0; i < MAX_CLUES_PER_STAGE - 1; i++) {
    const res = await sendClue(state, ctx, lowClue(i), NOW + 30 + i);
    assert.equal(res.ok, true, res.error);
    assert.equal(state.step, 'clue');
  }
  assert.equal(state.turn.stageClues, 19);
  assert.equal(state.players[setter].score, 0);

  const res = await sendClue(state, ctx, lowClue(19), NOW + 60);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.turn.stageClues, 20);
  assert.equal(state.step, 'result');
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingNextSetter, true);
  assert.equal(state.timer.endsAt, null);
  assert.equal(sim.calls.closest.length, 0, 'no auto-reveal word');
  assert.equal(state.players[setter].score, -PENALTY);
  assert.equal(state.players[setter].score, -2);

  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'clue_fail');
  assert.equal(tr.clueFailReason, 'limit');
  assert.equal(tr.hiddenWord, hidden);
  assert.equal(tr.penalty, 2);
  assert.equal(tr.setterPoints, 0);
  assert.equal(tr.nextSetter, setter2);
  assert.equal(tr.nextWordIndex, 1);
  assert.equal(state.totalRounds, 1 + 7 * 5, 'failed setter forfeits the other 4 given words');
  assert.equal(tr.clues.length, 20);

  // Public + player result view reveals word and penalty; awaiting banner.
  const pub = publicView(state);
  assert.equal(pub.turnResult.reason, 'clue_fail');
  assert.equal(pub.turnResult.hiddenWord, hidden);
  assert.equal(pub.turnResult.penalty, 2);
  assert.equal(pub.setterPoints, 0);
  const sv = playerView(state, setter);
  assert.equal(sv.you.score, -2);
  assert.equal(sv.turnResult.penalty, 2);
  const ov = playerView(state, guessers(state)[0]);
  assert.equal(ov.turnResult.reason, 'clue_fail');

  // Host starts the next turn → the next player becomes setter with a fresh 5-word envelope.
  const hres = await hostStart(state, ctx, NOW + 100);
  assert.equal(hres.ok, true, hres.error);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'pick');
  assert.equal(state.turn.setterId, setter2);
  assert.equal(state.turn.setterIndex, 1);
  assert.equal(state.turn.wordIndex, 1);
  assert.equal(state.turn.envelope.length, 5);
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.awaitingNextSetter, false);
  assert.equal(state.totalRounds, 2 + 4 + 6 * 5);
  assert.equal(playerView(state, setter2).you.isSetter, true);
  assert.equal(JSON.stringify(state.run.envelopeUsed ?? []).includes('x'), false);
});

test('clue timer expiry fails the stage (same −2 penalty)', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  const endsAt = state.timer.endsAt;
  assert.equal(endsAt - NOW, state.durations.clue + 11, 'clue clock starts when the clue phase opens');
  await sendClue(state, ctx, 'lowone', NOW + 100);
  await onTimer(state, endsAt - 1, ctx);
  assert.equal(state.step, 'clue');
  await onTimer(state, endsAt, ctx);
  assert.equal(state.step, 'result');
  assert.equal(state.turn.turnResult.reason, 'clue_fail');
  assert.equal(state.turn.turnResult.clueFailReason, 'timeout');
  assert.equal(state.players[setter].score, -2);
  assert.equal(state.awaitingNextSetter, true);
});

test('host steering: pause/resume, force pick, force clue failure, force guess', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  let res = await handleHostAction(state, { type: 'endRound' }, NOW, ctx);
  assert.equal(res.ok, false);
  res = await hostStart(state, ctx, NOW);
  assert.equal(res.ok, false);

  beginRound1(state, NOW);
  // pause/resume
  const endsAt = state.timer.endsAt;
  res = await handleHostAction(state, { type: 'pause' }, NOW + 1000, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.timer.paused, true);
  assert.equal(state.timer.endsAt, null);
  assert.equal(state.timer.remainingMs, endsAt - (NOW + 1000));
  res = await handleHostAction(state, { type: 'pause' }, NOW + 2000, ctx);
  assert.equal(res.ok, false);
  await onTimer(state, NOW + 999999, ctx);
  assert.equal(state.step, 'pick');
  res = await handleHostAction(state, { type: 'resume' }, NOW + 3000, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.timer.paused, false);
  res = await handleHostAction(state, { type: 'resume' }, NOW + 4000, ctx);
  assert.equal(res.ok, false);

  // pick → auto-pick → clue
  const setter = state.turn.setterId;
  res = await handleHostAction(state, { type: 'endRound' }, NOW + 5000, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.step, 'clue');
  assert.ok(state.run.used.includes(state.turn.hiddenWord));

  // host force during clue = failed clue stage (−2, run ends, next setter waiting)
  res = await handleHostAction(state, { type: 'endRound' }, NOW + 6000, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.step, 'result');
  assert.equal(state.turn.turnResult.reason, 'clue_fail');
  assert.equal(state.turn.turnResult.clueFailReason, 'host');
  assert.equal(state.players[setter].score, -2);
  assert.equal(state.awaitingNextSetter, true);
  // pause/resume while waiting fails; players cannot act
  res = await handleHostAction(state, { type: 'pause' }, NOW + 6001, ctx);
  assert.equal(res.ok, false);
  res = await handleAction(state, guessers(state)[0], { type: 'guess', words: ['x'] }, NOW + 6001, ctx);
  assert.equal(res.ok, false);
  // result → endRound starts the next setter (alias of startRound)
  res = await handleHostAction(state, { type: 'endRound' }, NOW + 7000, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'pick');
  assert.equal(state.turn.setterId, state.setterOrder[1]);
  res = await handleHostAction(state, { type: 'bogus' }, NOW + 7001, ctx);
  assert.equal(res.ok, false);
});

// ---------------------------------------------------------------------------
// Guess phase & extra answers
// ---------------------------------------------------------------------------

test('guessing: setter excluded, sealed until reveal, correct guess +1, next word same setter', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  await openGuess(state, ctx, 'hitone', NOW + 20);
  const gs = guessers(state);
  const winner = gs[0];
  const loser = gs[1];

  let res = await handleAction(state, setter, { type: 'guess', words: [hidden] }, NOW + 21, ctx);
  assert.equal(res.ok, false, 'setter cannot guess');
  res = await handleAction(state, winner, { type: 'guess', words: ['one', 'two'] }, NOW + 21, ctx);
  assert.equal(res.ok, false, 'too many words without extra slot');
  assert.equal(playerView(state, setter).you.hiddenWord, hidden);
  assert.equal(JSON.stringify(playerView(state, winner)).includes(`"${hidden}"`), false);

  res = await handleAction(state, winner, { type: 'guess', words: [hidden.toUpperCase()] }, NOW + 22, ctx);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.step, 'guess');
  assert.equal(playerView(state, winner).you.submitted, true);
  const otherView = playerView(state, loser);
  assert.equal(otherView.submittedCount, 1);
  assert.deepEqual(otherView.lockedNames, [state.players[winner].name]);
  assert.equal(JSON.stringify(otherView).includes(`"${hidden.toUpperCase()}"`), false, 'locked guesses stay sealed');
  res = await handleAction(state, winner, { type: 'guess', words: ['again'] }, NOW + 23, ctx);
  assert.equal(res.ok, false);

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
  assert.equal(tr.penalty, 0);
  assert.equal(tr.wordIndex, 1);
  assert.equal(tr.nextSetter, setter);
  assert.equal(tr.nextWordIndex, 2);
  assert.equal(tr.guesses.length, 7);
  assert.equal(tr.guesses.find((g) => g.playerId === winner).points, 1);
  assert.equal(tr.guesses.find((g) => g.playerId === loser).correct, false);

  // Result step: hidden word public; awaiting host.
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingNextSetter, false);
  assert.equal(state.timer.endsAt, null);
  const pub = publicView(state);
  assert.equal(pub.turnResult.hiddenWord, hidden);
  assert.equal(playerView(state, winner).you.correct, true);
  assert.equal(playerView(state, loser).you.correct, false);

  // Host starts next word → same setter, word 2 of 5, 4 given words left.
  const hres = await hostStart(state, ctx, NOW + 100);
  assert.equal(hres.ok, true, hres.error);
  assert.equal(state.round, 2);
  assert.equal(state.step, 'pick');
  assert.equal(state.turn.setterId, setter);
  assert.equal(state.turn.wordIndex, 2);
  assert.equal(state.turn.envelope.length, 4);
  assert.ok(!state.turn.envelope.includes(hidden), 'used word is no longer offered');
  assert.equal(playerView(state, setter).you.wordIndex, 2);
  assert.equal(playerView(state, setter).you.envelopeAll.filter((w) => w.used).length, 1);
  const hidden2 = state.turn.envelope[0];
  assert.equal((await pick(state, ctx, hidden, NOW + 101)).ok, false, 'cannot replay a used given word');
  assert.equal((await pick(state, ctx, hidden2, NOW + 102)).ok, true);
  assert.equal(playerView(state, setter).you.pointsThisWord, 0);
});

test('plural-friendly guess matching', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const hidden = state.turn.hiddenWord;
  await openGuess(state, ctx, 'hitone', NOW + 20);
  const gs = guessers(state);
  await handleAction(state, gs[0], { type: 'guess', words: [`${hidden}s`] }, NOW + 21, ctx);
  for (const id of gs.slice(1)) await handleAction(state, id, { type: 'guess', words: ['nope'] }, NOW + 22, ctx);
  assert.equal(state.turn.turnResult.correctIds[0], gs[0]);
});

test('guess timeout resolves with missing guesses treated as no answer', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const hidden = state.turn.hiddenWord;
  await openGuess(state, ctx, 'hitone', NOW + 20);
  const gs = guessers(state);
  await handleAction(state, gs[0], { type: 'guess', words: [hidden] }, NOW + 21, ctx);
  const endsAt = state.timer.endsAt;
  await onTimer(state, endsAt - 1, ctx);
  assert.equal(state.step, 'guess');
  await onTimer(state, endsAt, ctx);
  assert.equal(state.step, 'result');
  assert.equal(state.turn.turnResult.correctIds[0], gs[0]);
  assert.equal(state.players[gs[0]].score, 1);
  const rows = state.turn.turnResult.guesses;
  assert.equal(rows.length, 7);
  assert.equal(rows.find((r) => r.playerId === gs[1]).words.length, 0);
});

test('buying an extra answer: 1 point cost, max one per guess phase, resets next stage', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  await openGuess(state, ctx, 'hitone', NOW + 20);
  const gs = guessers(state);
  const buyer = gs[0];

  let res = await handleAction(state, setter, { type: 'buy_extra' }, NOW + 21, ctx);
  assert.equal(res.ok, false);
  res = await handleAction(state, buyer, { type: 'buy_extra' }, NOW + 21, ctx);
  assert.equal(res.ok, true);
  assert.equal(res.slots, 2);
  assert.equal(state.players[buyer].extrasPaid, 1);
  res = await handleAction(state, buyer, { type: 'buy_extra' }, NOW + 22, ctx);
  assert.equal(res.ok, false, 'only one extra per guess phase');
  assert.equal(state.players[buyer].extrasPaid, 1);
  assert.equal(playerView(state, buyer).you.slots, 2);
  assert.equal(playerView(state, buyer).you.canBuyExtra, false);

  // Nobody guesses correctly in stage 1: setter banks +1, stage 2 clue opens.
  res = await handleAction(state, buyer, { type: 'guess', words: ['wronga', 'wrongb'] }, NOW + 23, ctx);
  assert.equal(res.ok, true, res.error);
  await handleAction(state, gs[1], { type: 'buy_extra' }, NOW + 23, ctx);
  await handleAction(state, gs[1], { type: 'guess', words: ['wrong'] }, NOW + 24, ctx);
  let again = await handleAction(state, gs[1], { type: 'buy_extra' }, NOW + 24, ctx);
  assert.equal(again.ok, false);
  for (const id of gs.slice(2)) {
    const r = await handleAction(state, id, { type: 'guess', words: ['wrong'] }, NOW + 25, ctx);
    assert.equal(r.ok, true);
  }
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 2);
  assert.equal(state.players[buyer].extrasPaid, 1);
  assert.equal(state.players[gs[1]].extrasPaid, 1);

  // Stage 2 guessing: extras reset — the buyer may buy again (costs another point).
  await openGuess(state, ctx, 'hittwo', NOW + 30);
  assert.equal(playerView(state, buyer).you.slots, 1);
  assert.equal(playerView(state, buyer).you.canBuyExtra, true);
  assert.equal(playerView(state, buyer).you.extrasBought, 0);
  res = await handleAction(state, buyer, { type: 'buy_extra' }, NOW + 31, ctx);
  assert.equal(res.ok, true);
  assert.equal(state.players[buyer].extrasPaid, 2);
  res = await handleAction(state, buyer, { type: 'guess', words: [hidden] }, NOW + 32, ctx);
  assert.equal(res.ok, true);
  for (const id of gs) {
    if (id === buyer) continue;
    const r = await handleAction(state, id, { type: 'guess', words: ['wrong'] }, NOW + 33, ctx);
    assert.equal(r.ok, true, r.error);
  }
  assert.equal(state.step, 'result');
  assert.equal(state.turn.turnResult.reason, 'guessed');
  assert.equal(state.players[buyer].score, 1);
  assert.equal(state.players[buyer].extrasPaid, 2);
});

// ---------------------------------------------------------------------------
// Stages: cumulative setter bank 1 → 2 → 6
// ---------------------------------------------------------------------------

test('three failed guesses: setter bank grows 1 → 2 → 6 on the same word, then moves to the next word', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  const gs = guessers(state);

  // Stage 1: clue below threshold then a 95% clue; nobody guesses right.
  assert.equal((await sendClue(state, ctx, 'lowone', NOW + 10)).ok, true);
  await openGuess(state, ctx, 'hitone', NOW + 20);
  await submitAll(state, ctx, {}, NOW + 21);
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 2);
  assert.equal(state.turn.hiddenWord, hidden, 'same hidden word continues');
  assert.equal(state.turn.stageClues, 0);
  assert.equal(state.players[setter].score, 1);
  assert.equal(state.turn.setterPoints, 1);
  assert.equal(state.turn.clues.length, 2, 'clue history is kept across stages');
  assert.equal(state.timer.endsAt, NOW + 21 + state.durations.clue);
  const adv1 = state.events.filter((e) => e.type === 'stage_advanced').pop();
  assert.equal(adv1.stage, 2);
  assert.equal(adv1.setterPoints, 1);
  assert.equal(adv1.added, 1);
  assert.equal(adv1.stageWorth, 2);
  const notice1 = publicView(state).stageNotice;
  assert.equal(notice1.stage, 2);
  assert.equal(notice1.setterPoints, 1);
  assert.equal(notice1.added, 1);
  assert.equal(notice1.stageWorth, 2);
  // stage 1 clue can't be repeated; must reach 95% again in stage 2.
  assert.equal((await sendClue(state, ctx, 'hitone', NOW + 22)).ok, false, 'clue duplicate across stages');

  // Stage 2: fail again → setter total for the word becomes 2 (previous ×2).
  await openGuess(state, ctx, 'hittwo', NOW + 30);
  await submitAll(state, ctx, {}, NOW + 31);
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 3);
  assert.equal(state.players[setter].score, 2);
  assert.equal(state.turn.setterPoints, 2);
  const adv2 = state.events.filter((e) => e.type === 'stage_advanced').pop();
  assert.equal(adv2.stage, 3);
  assert.equal(adv2.setterPoints, 2);
  assert.equal(adv2.added, 1);
  assert.equal(adv2.stageWorth, 6);
  assert.equal(publicView(state).stageNotice.setterPoints, 2);
  assert.equal(publicView(state).stageNotice.stageWorth, 6);

  // Stage 3: fail again → setter total becomes 6 (previous ×3); word ends.
  await openGuess(state, ctx, 'hitthree', NOW + 40);
  await submitAll(state, ctx, {}, NOW + 41);
  assert.equal(state.step, 'result');
  assert.equal(state.players[setter].score, 6);
  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'exhausted');
  assert.equal(tr.setterPoints, 6);
  assert.equal(tr.penalty, 0);
  assert.deepEqual(
    tr.stageAwards.map((a) => ({ stage: a.stage, points: a.points, total: a.total })),
    [
      { stage: 1, points: 1, total: 1 },
      { stage: 2, points: 1, total: 2 },
      { stage: 3, points: 4, total: 6 },
    ],
  );
  assert.equal(tr.correctIds.length, 0);
  assert.equal(tr.hiddenWord, hidden);
  assert.equal(tr.nextSetter, setter);
  assert.equal(tr.nextWordIndex, 2);
  assert.ok(gs.length === 7);

  // Next word still belongs to the same setter.
  const hres = await hostStart(state, ctx, NOW + 100);
  assert.equal(hres.ok, true, hres.error);
  assert.equal(state.turn.setterId, setter);
  assert.equal(state.turn.wordIndex, 2);
  assert.equal(state.players[setter].score, 6, 'bank from the previous word stays');
});

test('setter keeps earlier stage bank when the word is guessed in a later stage', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  const gs = guessers(state);

  // Stage 1 fail → +1.
  await failStageByGuess(state, ctx, 'hitone', NOW + 20);
  assert.equal(state.players[setter].score, 1);
  assert.equal(state.stage, 2);
  // Stage 2: threshold reached; gs[1] guesses right → +1, setter keeps 1.
  await openGuess(state, ctx, 'hittwo', NOW + 30);
  await submitAll(state, ctx, { [gs[1]]: hidden }, NOW + 31);
  assert.equal(state.step, 'result');
  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'guessed');
  assert.equal(tr.setterPoints, 1);
  assert.deepEqual(tr.correctIds, [gs[1]]);
  assert.equal(state.players[gs[1]].score, 1);
  assert.equal(state.players[setter].score, 1);
  assert.equal(tr.nextSetter, setter);
  assert.equal(tr.nextWordIndex, 2);
});

test('a 20-clue failure in stage 2 keeps earlier bank then applies the −2 penalty and ends the run', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  await failStageByGuess(state, ctx, 'hitone', NOW + 20);
  assert.equal(state.players[setter].score, 1);
  assert.equal(state.stage, 2);

  for (let i = 0; i < MAX_CLUES_PER_STAGE; i++) {
    const res = await sendClue(state, ctx, lowClue(i), NOW + 30 + i);
    assert.equal(res.ok, true, res.error);
  }
  assert.equal(state.step, 'result');
  assert.equal(state.players[setter].score, 1 - 2);
  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'clue_fail');
  assert.equal(tr.stage, 2);
  assert.equal(tr.setterPoints, 1);
  assert.equal(tr.penalty, 2);
  assert.equal(tr.nextSetter, state.setterOrder[1]);
  assert.equal(state.awaitingNextSetter, true);
});

test('stage 2 timeout also fails the stage with the penalty', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  await failStageByGuess(state, ctx, 'hitone', NOW + 20);
  assert.equal(state.stage, 2);
  await sendClue(state, ctx, 'lowone', NOW + 100);
  const endsAt = state.timer.endsAt;
  await onTimer(state, endsAt, ctx);
  assert.equal(state.step, 'result');
  assert.equal(state.turn.turnResult.reason, 'clue_fail');
  assert.equal(state.turn.turnResult.clueFailReason, 'timeout');
  assert.equal(state.players[setter].score, 1 - 2);
});

// ---------------------------------------------------------------------------
// Setter runs: 5 given words each, then next player
// ---------------------------------------------------------------------------

test('each setter plays all 5 given words, then the next player in draw order sets', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  beginRound1(state, NOW);
  const setter1 = state.turn.setterId;
  const setter2 = state.setterOrder[1];
  assert.equal(setter1, state.setterOrder[0]);

  for (let w = 0; w < WORDS_PER_SETTER; w++) {
    assert.equal(state.turn.setterId, setter1);
    assert.equal(state.turn.wordIndex, w + 1);
    assert.equal(state.turn.envelope.length, 5 - w);
    const pv = playerView(state, setter1);
    assert.equal(pv.you.envelopeAll.filter((x) => x.used).length, w);
    await finishWordGuessed(state, ctx, [guessers(state)[0]], NOW + 1000 * (w + 1));
    assert.equal(state.step, 'result');
    assert.equal(state.turn.turnResult.reason, 'guessed');
    if (w < WORDS_PER_SETTER - 1) {
      assert.equal(state.turn.turnResult.nextSetter, setter1);
      assert.equal(state.turn.turnResult.nextWordIndex, w + 2);
      assert.equal(state.awaitingNextSetter, false);
      const hres = await hostStart(state, ctx, NOW + 1000 * (w + 1) + 500);
      assert.equal(hres.ok, true, hres.error);
    } else {
      assert.equal(state.turn.turnResult.nextSetter, setter2);
      assert.equal(state.turn.turnResult.nextWordIndex, 1);
      assert.equal(state.awaitingNextSetter, true);
    }
  }
  // After the 5th word the next player takes over with a fresh envelope of 5.
  const roundBefore = state.round;
  const hres = await hostStart(state, ctx, NOW + 9000);
  assert.equal(hres.ok, true, hres.error);
  assert.equal(state.round, roundBefore + 1);
  assert.equal(state.turn.setterId, setter2);
  assert.equal(state.turn.setterIndex, 1);
  assert.equal(state.turn.wordIndex, 1);
  assert.equal(state.turn.envelope.length, 5);
  assert.equal(playerView(state, setter2).you.wordIndex, 1);
  assert.equal(playerView(state, setter2).you.envelopeAll.length, 5);
});

test('a clue-stage failure forfeits the setter’s remaining words and passes to the next player', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  const setter1 = state.setterOrder[0];
  beginRound1(state, NOW);
  // Word 1 guessed fine (an early guesser gets it right).
  await finishWordGuessed(state, ctx, [guessers(state)[0]], NOW + 100);
  assert.equal(state.awaitingNextRound, true);
  assert.equal(state.awaitingNextSetter, false);
  await hostStart(state, ctx, NOW + 200);
  assert.equal(state.turn.setterId, setter1);
  assert.equal(state.turn.wordIndex, 2);
  assert.equal(state.turn.envelope.length, 4);
  // Word 2: host forces the clue stage → −2, remaining 3 given words forfeited, next setter.
  assert.equal((await handleHostAction(state, { type: 'endRound' }, NOW + 300, ctx)).ok, true); // auto pick
  assert.equal((await handleHostAction(state, { type: 'endRound' }, NOW + 400, ctx)).ok, true); // clue fail
  assert.equal(state.step, 'result');
  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'clue_fail');
  assert.equal(tr.nextSetter, state.setterOrder[1]);
  assert.equal(tr.wordIndex, 2);
  assert.equal(state.awaitingNextSetter, true);
  assert.equal(state.players[setter1].score, -2);
  // Planned total shrinks by the 3 forfeited words: 2 played + 7 setters × 5 words.
  assert.equal(state.totalRounds, 2 + 35);
  await hostStart(state, ctx, NOW + 500);
  assert.equal(state.turn.setterId, state.setterOrder[1]);
  assert.equal(state.turn.wordIndex, 1);
  assert.equal(state.turn.envelope.length, 5);
  assert.equal(state.round, 3);
});

test('full game: every player’s 5 words → ends, ranks and pays out minus extra answers', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  beginRound1(state, NOW);
  const stars = [state.setterOrder[0], state.setterOrder[1]]; // both happen to set later too
  let t = NOW + 1000;
  // Play all 40 words: the first two words are guessed by `star` (with buyer extras on word 1).
  for (let w = 1; w <= 40; w++) {
    assert.equal(state.ended, false, `word ${w}`);
    const setter = state.turn.setterId;
    assert.equal(state.step, 'pick');
    const hidden = state.turn.envelope[0];
    assert.equal((await pick(state, ctx, hidden, t)).ok, true);
    await openGuess(state, ctx, hitClue(), t + 1);
    const star = stars[w % 2];
    const guessersNow = guessers(state);
    const correctId = guessersNow.includes(star) ? star : guessersNow[0];
    let earlyBuyer = null;
    if (w === 1) {
      earlyBuyer = guessersNow.find((id) => id !== correctId);
      assert.equal((await handleAction(state, earlyBuyer, { type: 'buy_extra' }, t + 2, ctx)).ok, true);
      // buyer guesses wrong + right → correct
      assert.equal((await handleAction(state, earlyBuyer, { type: 'guess', words: ['nope', hidden] }, t + 3, ctx)).ok, true);
    }
    for (const id of guessersNow) {
      if (id === earlyBuyer) continue;
      const words = id === correctId ? [hidden] : ['wrongword'];
      const r = await handleAction(state, id, { type: 'guess', words }, t + 4, ctx);
      assert.equal(r.ok, true, r.error);
    }
    if (w < 40) {
      assert.equal(state.step, 'result');
      assert.equal(state.awaitingNextRound, true);
      const hres = await hostStart(state, ctx, t + 100);
      assert.equal(hres.ok, true, hres.error);
    }
    t += 1000;
  }
  assert.equal(state.ended, true, 'game ends after the 40th word');
  assert.equal(state.round, 40);
  assert.equal(state.totalRounds, 40);
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.awaitingNextSetter, false);
  const res = state.result;
  assert.equal(res.winner, 'champion');
  assert.equal(res.reason, 'highest_score');
  assert.equal(res.wordsPlayed, 40);
  assert.equal(res.players.length, 8);
  // Everyone who guessed right once (or twice) outranks the rest; payouts follow rank minus extras.
  const payouts = [4, 2, 1, 0, 0, 0, -1, -2];
  res.players.forEach((row, i) => {
    assert.equal(row.points, payouts[i] - row.extrasPaid);
    assert.equal(res.points[row.id], row.points);
  });
  assert.equal(Object.values(res.points).filter((p) => p === -2).length >= 1, true);
  // The extra-buyer paid 1 point at payout.
  const buyerRow = res.players.find((p) => p.extrasPaid === 1);
  assert.ok(buyerRow);
  assert.equal(buyerRow.points, payouts[buyerRow.rank - 1] - 1);
  assert.equal(publicView(state).phase, 'ended');
  assert.equal(playerView(state, state.order[0]).phase, 'ended');
  assert.equal(playerView(state, state.order[0]).result.winnerId, res.winnerId);
});

test('last setter failing a clue stage ends the game immediately', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  beginRound1(state, NOW);
  let t = NOW + 10;
  // Force through the first 7 setters: each fails their first clue stage (−2) and passes on.
  for (let s = 0; s < 7; s++) {
    assert.equal(state.turn.setterIndex, s);
    assert.equal(state.step, 'pick');
    assert.equal((await handleHostAction(state, { type: 'endRound' }, t++, ctx)).ok, true); // pick → clue
    assert.equal((await handleHostAction(state, { type: 'endRound' }, t++, ctx)).ok, true); // clue fail
    assert.equal(state.step, 'result');
    assert.equal(state.awaitingNextSetter, true);
    const hres = await hostStart(state, ctx, t++);
    assert.equal(hres.ok, true, hres.error);
  }
  // Last setter (index 7): clue fail ends the game on the spot.
  assert.equal(state.turn.setterIndex, 7);
  assert.equal(state.round, 8);
  assert.equal((await handleHostAction(state, { type: 'endRound' }, t++, ctx)).ok, true);
  assert.equal((await handleHostAction(state, { type: 'endRound' }, t++, ctx)).ok, true);
  assert.equal(state.ended, true);
  assert.equal(state.step, 'ended');
  assert.equal(state.awaitingNextRound, false);
  assert.equal(state.result.wordsPlayed, 8);
  for (const id of state.order) assert.equal(state.players[id].score, -2);
  // Everyone tied at −2 with 0 correct, 0 extras → lower draw ranks higher.
  const res = state.result;
  assert.deepEqual(
    res.players.map((p) => p.draw),
    [1, 2, 3, 4, 5, 6, 7, 8],
  );
  assert.equal(res.winnerId, state.setterOrder[0]);
  assert.deepEqual(res.players.map((p) => p.points), [4, 2, 1, 0, 0, 0, -1, -2]);
});

// ---------------------------------------------------------------------------
// Redaction, host panel, action log
// ---------------------------------------------------------------------------

test('hidden word and future given words never leak before reveal; guesses stay sealed', async () => {
  const { state, ctx } = setupGame({ n: 10 });
  beginRound1(state, NOW);
  const setter = state.turn.setterId;
  const other = guessers(state)[0];
  const hidden = state.turn.envelope[4];
  assert.equal((await pick(state, ctx, hidden, NOW + 1)).ok, true);
  const remainingWords = state.run.remaining.slice();

  const assertNoLeak = (label) => {
    const pub = JSON.stringify(publicView(state));
    assert.equal(pub.includes(`"${hidden}"`), false, `publicView leaks hidden word during ${label}`);
    const ov = JSON.stringify(playerView(state, other));
    assert.equal(ov.includes(`"${hidden}"`), false, `other playerView leaks hidden word during ${label}`);
    for (const w of remainingWords) {
      assert.equal(pub.includes(`"${w}"`), false, `publicView leaks future word ${w} during ${label}`);
      assert.equal(ov.includes(`"${w}"`), false, `other playerView leaks future word ${w} during ${label}`);
    }
    const setterV = playerView(state, setter);
    assert.equal(setterV.you.hiddenWord, hidden, `setter should know the word during ${label}`);
  };

  assertNoLeak('clue');
  await sendClue(state, ctx, 'lowone', NOW + 2);
  assertNoLeak('clue-after-1');
  await openGuess(state, ctx, 'hitone', NOW + 3);
  assertNoLeak('guess');
  const g2 = guessers(state)[1];
  await handleAction(state, g2, { type: 'guess', words: [hidden] }, NOW + 4, ctx);
  const leaked = JSON.stringify(playerView(state, other));
  assert.equal(leaked.includes(`"${hidden}"`), false, 'locked guess leaked before reveal');
  // Setter's pick list is gone outside pick; envelopeAll shows only the setter's own words.
  const sv = playerView(state, setter);
  assert.equal(sv.you.envelope, null);
  assert.equal(sv.you.envelopeAll.length, 5);
});

test('host publicView provides generic host panel data and feed', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  beginRound1(state, NOW);
  let pub = publicView(state);
  assert.equal(pub.host.stepLabel, 'PICK HIDDEN WORD');
  assert.equal(pub.host.stats.length, 4);
  assert.equal(pub.host.roster.length, 8);
  assert.ok(pub.host.feed.length >= 1);
  assert.equal(pub.host.stats[0].label, 'Word');
  assert.equal(pub.host.stats[1].value, '1 / 3');
  assert.match(pub.host.stats[3].value, /1\/8/);
  // Dealing host block has hint (used by generic host panel).
  const dealing = publicView(state, { phase: 'dealing', drawnCount: 0, totalPlayers: 8 });
  assert.ok(dealing.host.hint);
  // After a clue fail, host feed logs the penalty and the next setter.
  const hidden = state.turn.envelope[0];
  assert.equal((await pick(state, ctx, hidden, NOW + 10)).ok, true);
  for (let i = 0; i < 20; i++) await sendClue(state, ctx, lowClue(i), NOW + 100 + i);
  assert.equal(state.step, 'result');
  assert.equal(pub.host.feed.some((l) => /lost 2 pts/.test(l.text)), false); // old snapshot
  pub = publicView(state);
  assert.ok(pub.host.feed.some((l) => /lost 2 pts/.test(l.text)));
  assert.equal(pub.host.stepLabel, 'WORD REVEAL');
});

test('describePlayerAction describes pick/clue/guess/extra actions', async () => {
  const { state, ctx } = setupGame({ n: 8 });
  const hidden = await beginAndPick(state, ctx);
  const setter = state.turn.setterId;
  assert.match(describePlayerAction(state, setter, { type: 'pick_word', word: hidden }).text, /picked the hidden word/);
  await sendClue(state, ctx, 'lowone', NOW + 20);
  const cd = describePlayerAction(state, setter, { type: 'clue', word: 'lowone' });
  assert.equal(cd.kind, 'clue');
  assert.match(cd.text, /scored 10%/);
  assert.match(cd.text, /stage 1/);
  assert.match(describePlayerAction(state, setter, { type: 'finish_clues' }).text, /tried to stop giving clues/);
  await openGuess(state, ctx, 'hitone', NOW + 21);
  const gs = guessers(state);
  assert.match(describePlayerAction(state, gs[0], { type: 'buy_extra' }).text, /extra answer slot/);
  const gd = describePlayerAction(state, gs[0], { type: 'guess', words: [hidden] });
  assert.equal(gd.kind, 'guess');
  assert.match(gd.text, /correct/);
  const bad = describePlayerAction(state, gs[1], { type: 'guess', words: ['nope'] });
  assert.match(bad.text, /wrong/);
  assert.equal(describePlayerAction(state, null, { type: 'guess' }), null);
});

test('default export exposes the full engine contract', () => {
  for (const fn of ['createGame', 'beginRound1', 'handleAction', 'handleHostAction', 'onTimer', 'isEnded', 'publicView', 'playerView', 'describePlayerAction']) {
    assert.equal(typeof engine[fn], 'function', fn);
  }
  assert.equal(engine.meta.id, 'hidden-word');
});

test('host excludePlayer: removes a guesser and skips an excluded current setter', async () => {
  const { state, ctx } = await setupGame({ n: 8 });
  const word = await beginAndPick(state, ctx);
  assert.ok(word);
  const setter = state.turn.setterId;
  const gs = guessers(state);
  const excludedGuesser = gs[0];
  const r1 = await excludePlayer(state, excludedGuesser, NOW + 20, ctx);
  assert.equal(r1.ok, true);
  assert.equal(state.order.includes(excludedGuesser), false);
  assert.equal(state.players[excludedGuesser], undefined);
  assert.equal(state.setterOrder.includes(excludedGuesser), false);
  assert.equal(state.order.length, 7);
  assert.equal(state.setterOrder.length, 7);
  const nextSetterBefore = state.setterOrder[state.setterOrder.indexOf(setter) + 1];
  assert.ok(nextSetterBefore, 'another setter remains');
  const r2 = await excludePlayer(state, setter, NOW + 30, ctx);
  assert.equal(r2.ok, true);
  assert.equal(state.order.length, 6);
  assert.equal(state.ended, false);
  assert.equal(state.turn.setterId, nextSetterBefore, 'next setter starts a fresh word');
  assert.equal(state.step, 'pick');
});

test('2-word hidden phrases: blocks component words as clues, accepts spaced/collapsed guesses, honors usedWords', async () => {
  const { state, ctx } = setupGame({ n: 3, scoreMap: { puddle: 96.4 } });
  beginRound1(state, NOW + 1);
  // Put a 2-word common noun into the setter's envelope to verify full flow.
  state.run.words[0] = 'rain boot';
  state.run.remaining[0] = 'rain boot';
  state.turn.envelope[0] = 'rain boot';

  assert.equal((await pick(state, ctx, 'rain boot')).ok, true);
  assert.equal(state.turn.hiddenWord, 'rain boot');

  // Cannot use either component word (or its plural) as a clue.
  assert.equal((await sendClue(state, ctx, 'rain')).ok, false);
  assert.equal((await sendClue(state, ctx, 'boots')).ok, false);
  assert.equal((await sendClue(state, ctx, 'heavy rain')).ok, false);

  // Genuine clue works and opens guessing.
  const hit = await sendClue(state, ctx, 'puddle');
  assert.equal(hit.ok, true, hit.error);
  assert.equal(state.step, 'guess');

  // Guessers win with either collapsed "rainboot" or plural "rain boots".
  const gs = guessers(state);
  await submitAll(state, ctx, { [gs[0]]: 'rainboot', [gs[1]]: 'rain boots' });
  assert.equal(state.step, 'result');
  assert.deepEqual(state.turn.correctIds.sort(), gs.slice().sort());

  // No-repeat: passing prior usedWords moves them to the tail of the shuffled bank.
  const used = WORDS.slice(0, 50);
  const { state: s2 } = setupGame({ n: 3, options: { usedWords: used }, seed: 99 });
  beginRound1(s2, NOW + 1);
  for (const w of s2.turn.envelope) {
    assert.equal(used.includes(w), false, `fresh envelope must avoid prior usedWord "${w}"`);
  }
});
