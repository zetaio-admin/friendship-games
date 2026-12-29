import test from 'node:test';
import assert from 'node:assert/strict';
import engine, {
  MIN_PLAYERS,
  MAX_PLAYERS,
  MIN_TURNS_PER_PLAYER,
  MAX_TURNS_PER_PLAYER,
  DEFAULT_TURNS_PER_PLAYER,
  TURNS_PER_PLAYER_CHOICES,
  MAX_STAGES,
  MAX_CLUES_PER_STAGE,
  THRESHOLD,
  STAGE_BONUS,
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
  stageBonusFor,
  wordsMatch,
  normalizeWord,
  trimGuess,
  validClueShape,
} from '../public/games/hidden-word/engine.js';
import { WORDS, CALIBRATION_ANCHORS } from '../public/games/hidden-word/words.js';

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

async function finishTurnGuessed(state, ctx, correctIds = [], now = NOW + 3000) {
  if (state.step === 'pick') {
    const res = await pick(state, ctx, state.turn.envelope[0], now);
    assert.equal(res.ok, true, res.error);
  }
  const hidden = state.turn.hiddenWord;
  await openGuess(state, ctx, hitClue(), now + 1);
  const map = {};
  for (const id of correctIds) map[id] = hidden;
  await submitAll(state, ctx, map, now + 2);
}

function hostStart(state, ctx, now = NOW + 5000) {
  return handleHostAction(state, { type: 'startRound' }, now, ctx);
}

async function failStageByGuess(state, ctx, clue, now = NOW + 4000) {
  await openGuess(state, ctx, clue, now);
  await submitAll(state, ctx, {}, now + 1);
}

// ---------------------------------------------------------------------------
// Meta / word bank / helpers
// ---------------------------------------------------------------------------

test('meta, options (turnsPerPlayer 2–5), and word bank are valid', () => {
  assert.equal(engine.meta.id, 'hidden-word');
  assert.equal(engine.meta.minPlayers, MIN_PLAYERS);
  assert.equal(engine.meta.maxPlayers, null);
  assert.equal(MAX_PLAYERS, Infinity);

  const turnsOpt = engine.meta.optionDefs.find((o) => o.key === 'turnsPerPlayer');
  assert.ok(turnsOpt, 'turnsPerPlayer option exists');
  assert.equal(turnsOpt.default, DEFAULT_TURNS_PER_PLAYER);
  assert.deepEqual(
    turnsOpt.choices.map((c) => c.value),
    [2, 3, 4, 5],
  );
  assert.equal(MIN_TURNS_PER_PLAYER, 2);
  assert.equal(MAX_TURNS_PER_PLAYER, 5);
  assert.deepEqual([...TURNS_PER_PLAYER_CHOICES], [2, 3, 4, 5]);

  assert.ok(engine.meta.optionDefs.some((o) => o.key === 'clueSeconds' && o.default === 600));
  const pickOpt = engine.meta.optionDefs.find((o) => o.key === 'pickSeconds');
  assert.equal(pickOpt.default, 40);
  assert.deepEqual([...PICK_SECOND_CHOICES], [20, 30, 40, 60, 90, 120]);
  const guessOpt = engine.meta.optionDefs.find((o) => o.key === 'guessSeconds');
  assert.equal(guessOpt.default, 600);
  assert.deepEqual([...GUESS_SECOND_CHOICES], [600, 840, 1200]);

  assert.equal(new Set(WORDS).size, WORDS.length);
  assert.ok(WORDS.length >= 5000);
  assert.equal(CALIBRATION_ANCHORS.length, 500);
  assert.equal(trimGuess('  rain   boot!  '), 'rain boot');
  assert.equal(trimGuess('\u00A0ocean.\u200B '), 'ocean');
  assert.equal(wordsMatch('rain boot', 'rain boots'), true);
  assert.equal(wordsMatch('rain boot', 'rainboot'), true);
});

test('scoring helpers and escalating stage bonuses (+2, +4, +6 → 2, 6, 12)', () => {
  assert.equal(THRESHOLD, 95);
  assert.equal(MAX_CLUES_PER_STAGE, 20);
  assert.equal(PENALTY, 2);
  assert.deepEqual([...STAGE_BONUS], [0, 2, 4, 6]);
  assert.deepEqual([...STAGE_BANK], [0, 2, 6, 12]);
  assert.equal(stageBonusFor(1), 2);
  assert.equal(stageBonusFor(2), 4);
  assert.equal(stageBonusFor(3), 6);
  assert.equal(stageBankFor(0), 0);
  assert.equal(stageBankFor(1), 2);
  assert.equal(stageBankFor(2), 6);
  assert.equal(stageBankFor(3), 12);
  assert.equal(payoutFor(1, 8), POINTS_PAYOUT.first);
  assert.equal(payoutFor(2, 8), POINTS_PAYOUT.second);
  assert.equal(payoutFor(3, 8), POINTS_PAYOUT.third);
  assert.equal(payoutFor(7, 8), POINTS_PAYOUT.secondLast);
  assert.equal(payoutFor(8, 8), POINTS_PAYOUT.last);
  assert.equal(normalizeWord('  Ice-Cream! '), 'ice cream');
  assert.equal(validClueShape('sand castle'), true);
  assert.equal(validClueShape('one two three four'), false);
});

test('createGame enforces turnsPerPlayer 2..5 and deals unique private word hands to every player', () => {
  assert.throws(() => createGame({ players: makePlayers(1), now: NOW }), /at least 2/);

  for (const k of [2, 3, 4, 5]) {
    const s = createGame({ players: makePlayers(6), options: { turnsPerPlayer: k }, now: NOW, rng: mulberry32(k) });
    assert.equal(s.turnsPerPlayer, k);
    assert.equal(s.wordsPerSetter, k);
    assert.equal(s.totalRounds, 6 * k);
    const allDealt = [];
    for (const id of s.order) {
      assert.equal(s.players[id].words.length, k);
      assert.equal(s.players[id].remainingWords.length, k);
      allDealt.push(...s.players[id].words);
    }
    assert.equal(new Set(allDealt).size, 6 * k, 'every player gets distinct words with zero overlap');
  }

  // Invalid turnsPerPlayer (< 2 or > 5) falls back to default (3)
  const low = createGame({ players: makePlayers(4), options: { turnsPerPlayer: 1 }, now: NOW });
  assert.equal(low.turnsPerPlayer, DEFAULT_TURNS_PER_PLAYER);
  const high = createGame({ players: makePlayers(4), options: { turnsPerPlayer: 9 }, now: NOW });
  assert.equal(high.turnsPerPlayer, DEFAULT_TURNS_PER_PLAYER);
});

test('dealing view reveals draw position & private dealt words ONLY to that drawn player', async () => {
  const { state, ctx } = setupGame({ n: 4, options: { turnsPerPlayer: 3 } });
  const p1 = state.order[0];
  const pub = publicView(state, { phase: 'dealing', drawnCount: 2, totalPlayers: 4 });
  assert.equal(pub.phase, 'dealing');
  assert.equal(pub.totalRounds, 12);
  assert.equal(pub.turnsPerPlayer, 3);
  assert.equal(JSON.stringify(pub).includes(state.players[p1].words[0]), false);

  const undrawn = playerView(state, p1, { phase: 'dealing', drawn: false, drawnCount: 2, totalPlayers: 4 });
  assert.equal(undrawn.you, null);

  const drawn = playerView(state, p1, { phase: 'dealing', drawn: true, drawnCount: 2, totalPlayers: 4 });
  assert.equal(drawn.you.setterPosition, state.players[p1].draw);
  assert.deepEqual(drawn.you.dealtWords, state.players[p1].words);

  const res = await handleAction(state, p1, { type: 'pick_word', word: state.players[p1].words[0] }, NOW, ctx);
  assert.equal(res.ok, false);
});

// ---------------------------------------------------------------------------
// Simultaneous timed guessing, trimming, and rotation to next player
// ---------------------------------------------------------------------------

test('simultaneous guessing: every right guesser gets +1 (not first-to-guess), guesses are trimmed, clue-giver gets 0, turn rotates to player #2', async () => {
  const { state, ctx } = setupGame({ n: 4, options: { turnsPerPlayer: 2 } });
  const hidden = await beginAndPick(state, ctx);
  const setter1 = state.turn.setterId;
  const setter2 = state.setterOrder[1];
  assert.equal(setter1, state.setterOrder[0]);
  await openGuess(state, ctx, 'hitone', NOW + 20);
  const gs = guessers(state);
  assert.equal(gs.length, 3);

  // Player A submits first with messy whitespace & punctuation; Player B submits later with uppercase + spaces; Player C misses
  let res = await handleAction(state, gs[0], { type: 'guess', words: [`   ${hidden}!!  `] }, NOW + 21, ctx);
  assert.equal(res.ok, true, res.error);
  // Still in guess window — NOT first-to-guess!
  assert.equal(state.step, 'guess');
  assert.equal(playerView(state, gs[1]).submittedCount, 1);
  assert.equal(JSON.stringify(playerView(state, gs[1])).includes(`"${hidden}"`), false, 'sealed before resolve');

  res = await handleAction(state, gs[1], { type: 'guess', words: [`  ${hidden.toUpperCase()}  `] }, NOW + 25, ctx);
  assert.equal(res.ok, true, res.error);
  assert.equal(state.step, 'guess');

  res = await handleAction(state, gs[2], { type: 'guess', words: ['  wrong  '] }, NOW + 30, ctx);
  assert.equal(res.ok, true, res.error);

  // Resolved once everyone submitted
  assert.equal(state.step, 'result');
  assert.equal(state.players[gs[0]].score, 1);
  assert.equal(state.players[gs[1]].score, 1);
  assert.equal(state.players[gs[2]].score, 0);
  assert.equal(state.players[setter1].score, 0, 'clue-giver gets 0 when word is guessed');

  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'guessed');
  assert.deepEqual(tr.correctIds.sort(), [gs[0], gs[1]].sort());
  assert.equal(tr.setterPoints, 0);
  // Trimmed guesses stored cleanly
  assert.deepEqual(tr.guesses.find((g) => g.playerId === gs[0]).words, [hidden]);
  // Turn rotates immediately to Player #2 (NOT staying on Player #1!)
  assert.equal(tr.nextSetter, setter2);
  assert.equal(tr.nextWordIndex, 1);

  // Host starts Turn 2 → Player #2 picks from their hand, and Player #1 is now a guesser!
  const hres = await hostStart(state, ctx, NOW + 100);
  assert.equal(hres.ok, true, hres.error);
  assert.equal(state.round, 2);
  assert.equal(state.turn.setterId, setter2);
  assert.equal(playerView(state, setter2).you.isSetter, true);
  assert.equal(playerView(state, setter1).you.isSetter, false, 'previous clue-giver becomes a guesser');
});

// ---------------------------------------------------------------------------
// Extra guess spending: requires >= 1 point, deducts immediately
// ---------------------------------------------------------------------------

test('extra guess: blocked when score < 1, deducts 1 point immediately when score >= 1, allowed at any guessing stage', async () => {
  const { state, ctx } = setupGame({ n: 3, options: { turnsPerPlayer: 2 } });
  const hidden1 = await beginAndPick(state, ctx);
  await openGuess(state, ctx, 'hitone', NOW + 20);
  const gs1 = guessers(state);
  const gA = gs1[0];
  const gB = gs1[1];

  // At 0 points, gA CANNOT buy an extra guess
  assert.equal(playerView(state, gA).you.canBuyExtra, false);
  let res = await handleAction(state, gA, { type: 'buy_extra' }, NOW + 21, ctx);
  assert.equal(res.ok, false);
  assert.match(res.error, /at least 1 point/i);
  assert.equal(state.players[gA].score, 0);

  // gA guesses Turn 1 right → earns 1 point
  await submitAll(state, ctx, { [gA]: hidden1, [gB]: 'nope' }, NOW + 25);
  assert.equal(state.players[gA].score, 1);

  // Turn 2: Player #2 sets; if gA is a guesser (or give gB a point too)
  await hostStart(state, ctx, NOW + 100);
  const setter2 = state.turn.setterId;
  const hidden2 = state.turn.envelope[0];
  await pick(state, ctx, hidden2, NOW + 110);
  await openGuess(state, ctx, 'hittwo', NOW + 120);
  // Make sure we test a guesser with score >= 1 (if gA happened to be setter2, give the guesser 2 points via Turn 1 or pick another)
  const buyer = guessers(state).find((id) => state.players[id].score >= 1) || guessers(state)[0];
  if (state.players[buyer].score < 1) {
    state.players[buyer].score = 2;
  }
  const beforeScore = state.players[buyer].score;
  assert.equal(playerView(state, buyer).you.canBuyExtra, true);
  res = await handleAction(state, buyer, { type: 'buy_extra' }, NOW + 125, ctx);
  assert.equal(res.ok, true, res.error);
  assert.equal(res.slots, 2);
  assert.equal(state.players[buyer].score, beforeScore - 1, '1 point spent immediately from live score');
  assert.equal(state.players[buyer].extrasPaid, 1);

  // Cannot buy a 2nd extra in the same guessing stage
  res = await handleAction(state, buyer, { type: 'buy_extra' }, NOW + 126, ctx);
  assert.equal(res.ok, false);

  // Buyer uses both slots and nails hidden2 on slot 2!
  res = await handleAction(state, buyer, { type: 'guess', words: ['wrongword', `  ${hidden2}  `] }, NOW + 127, ctx);
  assert.equal(res.ok, true, res.error);
  for (const id of guessers(state)) {
    if (id === buyer) continue;
    await handleAction(state, id, { type: 'guess', words: ['wrong'] }, NOW + 128, ctx);
  }
  assert.equal(state.step, 'result');
  // Net change for buyer on Turn 2: -1 (spent) + 1 (correct) = beforeScore
  assert.equal(state.players[buyer].score, beforeScore);
  assert.ok(setter2);
});

// ---------------------------------------------------------------------------
// Escalating clue-giver bonuses: +2 → +4 extra (6) → +6 extra (12)
// ---------------------------------------------------------------------------

test('three unguessed stages: clue-giver banks +2 → +4 extra (6) → +6 extra (12), then turn rotates to player #2', async () => {
  const { state, ctx } = setupGame({ n: 4, options: { turnsPerPlayer: 2 } });
  const hidden = await beginAndPick(state, ctx);
  const setter1 = state.turn.setterId;
  const setter2 = state.setterOrder[1];

  // Stage 1: hit 95%, nobody guesses → +2 points (total 2), Stage 2 clue opens
  await failStageByGuess(state, ctx, 'hitone', NOW + 20);
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 2);
  assert.equal(state.turn.hiddenWord, hidden);
  assert.equal(state.players[setter1].score, 2);
  assert.equal(state.turn.setterPoints, 2);
  const adv1 = state.events.filter((e) => e.type === 'stage_advanced').pop();
  assert.equal(adv1.added, 2);
  assert.equal(adv1.setterPoints, 2);
  assert.equal(adv1.nextBonus, 4);
  assert.equal(adv1.stageWorth, 6);

  // Stage 2: hit 95%, nobody guesses → +4 points extra (total 6), Stage 3 clue opens
  await failStageByGuess(state, ctx, 'hittwo', NOW + 40);
  assert.equal(state.step, 'clue');
  assert.equal(state.stage, 3);
  assert.equal(state.players[setter1].score, 6);
  assert.equal(state.turn.setterPoints, 6);
  const adv2 = state.events.filter((e) => e.type === 'stage_advanced').pop();
  assert.equal(adv2.added, 4);
  assert.equal(adv2.setterPoints, 6);
  assert.equal(adv2.nextBonus, 6);
  assert.equal(adv2.stageWorth, 12);

  // Stage 3: hit 95%, nobody guesses → +6 points extra (total 12), turn ends & rotates to Player #2!
  await failStageByGuess(state, ctx, 'hitthree', NOW + 60);
  assert.equal(state.step, 'result');
  assert.equal(state.players[setter1].score, 12);
  const tr = state.turn.turnResult;
  assert.equal(tr.reason, 'exhausted');
  assert.equal(tr.setterPoints, 12);
  assert.deepEqual(
    tr.stageAwards.map((a) => ({ stage: a.stage, points: a.points, total: a.total })),
    [
      { stage: 1, points: 2, total: 2 },
      { stage: 2, points: 4, total: 6 },
      { stage: 3, points: 6, total: 12 },
    ],
  );
  assert.equal(tr.nextSetter, setter2);

  await hostStart(state, ctx, NOW + 100);
  assert.equal(state.turn.setterId, setter2);
  assert.equal(state.players[setter1].score, 12);
});

test('if guessed in Stage 2: correct guessers score +1, clue-giver gets 0 for Stage 2 (keeps Stage 1 +2), turn rotates', async () => {
  const { state, ctx } = setupGame({ n: 4, options: { turnsPerPlayer: 2 } });
  const hidden = await beginAndPick(state, ctx);
  const setter1 = state.turn.setterId;
  const setter2 = state.setterOrder[1];
  const gs = guessers(state);

  await failStageByGuess(state, ctx, 'hitone', NOW + 20);
  assert.equal(state.players[setter1].score, 2);
  assert.equal(state.stage, 2);

  await openGuess(state, ctx, 'hittwo', NOW + 40);
  await submitAll(state, ctx, { [gs[0]]: hidden, [gs[1]]: hidden }, NOW + 45);
  assert.equal(state.step, 'result');
  assert.equal(state.players[gs[0]].score, 1);
  assert.equal(state.players[gs[1]].score, 1);
  assert.equal(state.players[setter1].score, 2);
  assert.equal(state.turn.turnResult.nextSetter, setter2);
});

// ---------------------------------------------------------------------------
// Round-robin rotation #1 → #N across K cycles & full game settlement
// ---------------------------------------------------------------------------

test('full round-robin game: #1 → #2 → #3 across 2 cycles (6 turns) and clean settlement', async () => {
  const { state, ctx } = setupGame({ n: 3, options: { turnsPerPlayer: 2 } });
  beginRound1(state, NOW);
  const order = state.setterOrder;
  const expectedSequence = [
    { cycle: 1, setter: order[0], wordIndex: 1 },
    { cycle: 1, setter: order[1], wordIndex: 1 },
    { cycle: 1, setter: order[2], wordIndex: 1 },
    { cycle: 2, setter: order[0], wordIndex: 2 },
    { cycle: 2, setter: order[1], wordIndex: 2 },
    { cycle: 2, setter: order[2], wordIndex: 2 },
  ];

  let t = NOW + 100;
  for (let i = 0; i < expectedSequence.length; i++) {
    const exp = expectedSequence[i];
    assert.equal(state.round, i + 1);
    assert.equal(state.turn.cycle, exp.cycle);
    assert.equal(state.turn.setterId, exp.setter);
    assert.equal(state.turn.wordIndex, exp.wordIndex);
    assert.equal(state.turn.envelope.length, 3 - exp.wordIndex);

    await finishTurnGuessed(state, ctx, [guessers(state)[0]], t);
    t += 500;
    if (i < expectedSequence.length - 1) {
      assert.equal(state.step, 'result');
      assert.equal(state.awaitingNextRound, true);
      const hres = await hostStart(state, ctx, t);
      assert.equal(hres.ok, true, hres.error);
      t += 500;
    }
  }

  assert.equal(state.ended, true);
  assert.equal(state.round, 6);
  assert.equal(state.result.wordsPlayed, 6);
  assert.equal(state.result.players.length, 3);
  const payouts = [4, 2, 1];
  state.result.players.forEach((p, idx) => {
    assert.equal(p.points, payouts[idx], 'payout does not double-deduct extras');
  });
});

test('20 clues without 95% / clue timeout: clue-giver loses 2, turn rotates to #2 without forfeiting future cycles', async () => {
  const { state, ctx } = setupGame({ n: 3, options: { turnsPerPlayer: 2 } });
  const hidden = await beginAndPick(state, ctx);
  const setter1 = state.turn.setterId;
  const setter2 = state.setterOrder[1];

  for (let i = 0; i < MAX_CLUES_PER_STAGE; i++) {
    const r = await sendClue(state, ctx, lowClue(i), NOW + 30 + i);
    assert.equal(r.ok, true, r.error);
  }
  assert.equal(state.step, 'result');
  assert.equal(state.players[setter1].score, -PENALTY);
  assert.equal(state.turn.turnResult.reason, 'clue_fail');
  assert.equal(state.turn.turnResult.hiddenWord, hidden);
  assert.equal(state.turn.turnResult.nextSetter, setter2);
  // Setter 1 still has 1 remaining word for Cycle 2!
  assert.equal(state.players[setter1].remainingWords.length, 1);
  assert.equal(state.totalRounds, 6);

  await hostStart(state, ctx, NOW + 200);
  assert.equal(state.turn.setterId, setter2);
  assert.equal(state.round, 2);
});

test('redaction, host panel, describePlayerAction, excludePlayer, and 2-word phrases', async () => {
  const { state, ctx } = setupGame({ n: 4, options: { turnsPerPlayer: 2 }, scoreMap: { puddle: 96.4 } });
  beginRound1(state, NOW + 1);
  const setter = state.turn.setterId;
  const other = guessers(state)[0];

  // Put a 2-word common noun into setter's hand
  state.players[setter].words[0] = 'rain boot';
  state.players[setter].remainingWords[0] = 'rain boot';
  state.turn.envelope[0] = 'rain boot';

  assert.equal((await pick(state, ctx, 'rain boot', NOW + 5)).ok, true);
  assert.equal(JSON.stringify(publicView(state)).includes('"rain boot"'), false);
  assert.equal(JSON.stringify(playerView(state, other)).includes('"rain boot"'), false);
  assert.equal((await sendClue(state, ctx, 'rain', NOW + 10)).ok, false);
  assert.equal((await sendClue(state, ctx, 'puddle', NOW + 11)).ok, true);
  assert.equal(state.step, 'guess');

  assert.match(describePlayerAction(state, setter, { type: 'pick_word', word: 'rain boot' }).text, /picked the hidden word/);
  assert.match(describePlayerAction(state, other, { type: 'guess', words: ['  rainboot  '] }).text, /correct/);

  // Exclude a guesser mid-guess
  const excluded = guessers(state)[2];
  assert.equal((await excludePlayer(state, excluded, NOW + 15, ctx)).ok, true);
  assert.equal(state.order.includes(excluded), false);

  await submitAll(state, ctx, { [other]: '  rain boots!  ' }, NOW + 20);
  assert.equal(state.step, 'result');
  assert.deepEqual(state.turn.correctIds, [other]);
  assert.equal(isEnded(state), false);
});
