// Hidden Word — rules engine (async: clues are scored by the similarity service).
// Adapted from The Devil's Plan: Dead Again (Season 3, Day 5) for 2+ players (no upper limit)
// on phones + a shared TV, with no eliminations: every player takes one setter
// run and the final ranking pays out game-night points.
//
// Flow (v2 — "5 given words, keep going until 95%"):
//   • Draw: every player draws a private setter order position (1..N).
//   • Setter run: each setter receives an envelope of 5 "given words" (common
//     nouns). They work through ALL 5 words, one word-round at a time, choosing
//     the order from their remaining given words (pick timer is host-configurable,
//     default 40s; timeout picks one
//     at random). A setter's run ends after they play all 5 words — or early if
//     they fail a clue stage (see below); the next player in the draw order
//     then becomes setter with a fresh envelope of 5 words. The game ends
//     after every player's setter run.
//   • Clue phase (per stage): the setter MUST keep giving one-word clues until a
//     clue scores ≥ 95% (fixed threshold, AI similarity service ctx.similarity)
//     or the stage fails: 20 clues without reaching 95%, the 10-minute default
//     overall clue clock (configurable) running out, or the host forcing the
//     step. A failed clue phase costs the setter −2 hidden-word points, ends
//     their setter run (remaining given words are forfeited), and the next
//     player starts. No auto-reveal, no manual "open guessing" button.
//     The moment a clue hits ≥ 95%, guessing opens immediately.
//   • Guess phase (guessSeconds, default 10 minutes; minimum 10 minutes): every non-setter submits a guess
//     simultaneously; exact words / simple plurals count; each guesser may buy
//     ONE extra answer slot for 1 point per guess phase. If anyone is right,
//     each correct guesser scores +1 and the word ends (the setter keeps any
//     points banked earlier in the word). If nobody is right, the setter bank
//     grows cumulatively by stage:
//         stage 1 failed → 1 point total   (+1)
//         stage 2 failed → 2 points total  (+1, previous ×2)
//         stage 3 failed → 6 points total  (+4, previous ×3)
//     If the stage was 1 or 2 the SAME word continues into the next stage:
//     a fresh clue phase (fresh 20-clue budget + fresh clock) on the same
//     hidden word; the setter must reach 95% again to reopen guessing. After
//     stage 3 fails the setter has 6 for that word; they move on to their next
//     given word (or the next setter if that was their 5th).
//   • Result screen: shows the hidden word, answers, the setter's bank/penalty
//     and waits for the host to press Start next word (host-paced).
//   • Ranking: hidden-word score (ties: more correct guesses → fewer extras
//     bought → lower draw). Payout: 1st +4, 2nd +2, 3rd +1, second-last −1,
//     last −2, minus 1 point per extra answer bought.
//
// All secret material (future envelope words, hidden word, pending guesses)
// lives only in server-side state; publicView/playerView redact it until reveal.

import { WORDS } from './words.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = Infinity;
export const ENVELOPE_SIZE = 5; // "5 given words" per setter run
export const WORDS_PER_SETTER = ENVELOPE_SIZE;
export const MAX_STAGES = 3;
export const MAX_CLUES_PER_STAGE = 20;
export const THRESHOLD = 95; // fixed: a clue at/above this opens guessing
export const STAGE_BANK = Object.freeze([0, 1, 2, 6]); // cumulative setter points after 0/1/2/3 failed stages
export const PENALTY = 2; // setter loses 2 points on a 20-clue / timeout / forced clue failure
export const PICK_SECOND_CHOICES = Object.freeze([20, 30, 40, 60, 90, 120]);
export const PICK_MS = 40_000; // default pick timer (40s)
export const EXTRA_ANSWER_COST = 1;
export const MAX_EXTRA_PER_TURN = 1; // per guess phase
export const CLUE_SECOND_CHOICES = Object.freeze([240, 360, 600, 840, 1200]);
// Guessing must stay open for at least 10 minutes (host can choose 10, 14 or 20).
export const MIN_GUESS_SECONDS = 600;
export const GUESS_SECOND_CHOICES = Object.freeze([600, 840, 1200]);

export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

const ok = (extra) => ({ ok: true, ...(extra || {}) });
const fail = (error) => ({ ok: false, error });

export const meta = {
  id: 'hidden-word',
  title: 'Hidden Word',
  tagline: 'Five given words. Clues must reach 95% — or the setter pays.',
  description:
    'Each setter works through five given nouns. For every word they keep giving one-word clues until a clue scores 95% or more — then the table guesses. Fail three guesses and the setter banks 1 → 2 → 6; run out of 20 clues (or time) without hitting 95% and they lose 2 points as the next player steps up.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '2+ players',
  durationLabel: '30–60 min',
  accent: '#6a94ff',
  tournament: { minBatchSize: 2, idealBatchSize: 5, maxBatchSize: 8 },
  optionDefs: [
    {
      key: 'pickSeconds',
      label: 'Pick timer (hidden word)',
      type: 'select',
      default: 40,
      choices: [
        { value: 20, label: '20 seconds' },
        { value: 30, label: '30 seconds' },
        { value: 40, label: '40 seconds (default)' },
        { value: 60, label: '1 minute' },
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes' },
      ],
    },
    {
      key: 'clueSeconds',
      label: 'Clue timer (per stage)',
      type: 'select',
      default: 600,
      choices: [
        { value: 240, label: '4 minutes' },
        { value: 360, label: '6 minutes' },
        { value: 600, label: '10 minutes (default)' },
        { value: 840, label: '14 minutes' },
        { value: 1200, label: '20 minutes' },
      ],
    },
    {
      key: 'guessSeconds',
      label: 'Guessing timer',
      type: 'select',
      default: 600,
      choices: [
        { value: 600, label: '10 minutes (minimum)' },
        { value: 840, label: '14 minutes' },
        { value: 1200, label: '20 minutes' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

export function normalizeWord(raw) {
  return String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function displayWord(raw) {
  return String(raw ?? '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 40);
}

/** Lenient equality for guesses: exact, simple plural (s / es), or collapsed compound ("rainboot" == "rain boot"). */
export function wordsMatch(a, b) {
  const na = normalizeWord(a);
  const nb = normalizeWord(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na + 's' === nb || nb + 's' === na) return true;
  if (na + 'es' === nb || nb + 'es' === na) return true;
  const fa = na.replace(/ /g, '');
  const fb = nb.replace(/ /g, '');
  if (fa === fb || fa + 's' === fb || fb + 's' === fa || fa + 'es' === fb || fb + 'es' === fa) return true;
  return false;
}

/** A clue is 1–3 plain words (letters, spaces, hyphens, apostrophes), 2–30 chars. */
export function validClueShape(raw) {
  const w = String(raw ?? '').trim();
  if (w.length < 2 || w.length > 30) return false;
  if (!/^[A-Za-z][A-Za-z' -]*[A-Za-z]$/.test(w)) return false;
  return w.split(/\s+/).length <= 3;
}

function clampScore(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return 0;
  return Math.round(Math.max(0, Math.min(100, v)) * 10) / 10;
}

export function payoutFor(rank, totalPlayers) {
  if (rank === 1) return POINTS_PAYOUT.first;
  if (totalPlayers === 2) return POINTS_PAYOUT.last;
  if (rank === 2) return POINTS_PAYOUT.second;
  if (rank === 3) return POINTS_PAYOUT.third;
  if (rank === totalPlayers) return POINTS_PAYOUT.last;
  if (rank === totalPlayers - 1) return POINTS_PAYOUT.secondLast;
  return 0;
}

/** Cumulative setter points after `failedStages` failed guess stages (0–3): 0 / 1 / 2 / 6. */
export function stageBankFor(failedStages) {
  const k = Math.max(0, Math.min(MAX_STAGES, Number(failedStages) || 0));
  return STAGE_BANK[k];
}

function pushEvent(state, ev, ts = Date.now()) {
  const e = { id: ++state.seq, ts, ...ev };
  state.events.push(e);
  return e;
}

function nextRandom(state) {
  // Deterministic LCG seeded in createGame — used for timeout auto-picks.
  state.rngState = (Math.imul(state.rngState, 1664525) + 1013904223) >>> 0;
  return state.rngState / 4294967296;
}

function setStep(state, step, ms, now) {
  state.step = step;
  state.roundMs = ms || 0;
  state.timer = ms ? { endsAt: now + ms, remainingMs: null, paused: false } : { endsAt: null, remainingMs: null, paused: false };
}

function allPlayers(state) {
  return state.order.map((id) => state.players[id]);
}

function guessersOf(state) {
  return state.order.filter((id) => id !== state.turn?.setterId);
}

function comparePlayers(a, b) {
  return (
    b.score - a.score ||
    b.correctGuesses - a.correctGuesses ||
    a.extrasPaid - b.extrasPaid ||
    a.draw - b.draw
  );
}

function sortedPlayers(state) {
  return allPlayers(state).sort(comparePlayers);
}

function pointsForTurn(turn, playerId) {
  if (!turn) return 0;
  let pts = 0;
  for (const p of turn.turnPoints || []) {
    if (p.type === 'correct_guesses' && p.playerIds.includes(playerId)) pts += p.pointsEach;
    if ((p.type === 'setter_stage' || p.type === 'setter_penalty') && p.playerId === playerId) pts += p.points;
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Player count must be at least ${MIN_PLAYERS}.`);
  }
  const pickSeconds = PICK_SECOND_CHOICES.includes(Number(options.pickSeconds)) ? Number(options.pickSeconds) : PICK_MS / 1000;
  const clueSeconds = CLUE_SECOND_CHOICES.includes(Number(options.clueSeconds)) ? Number(options.clueSeconds) : 600;
  const guessSeconds = GUESS_SECOND_CHOICES.includes(Number(options.guessSeconds)) ? Number(options.guessSeconds) : MIN_GUESS_SECONDS;
  const draws = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );
  const allWords = [...new Set(WORDS.map(normalizeWord).filter(Boolean))];
  const priorUsed = new Set(
    (Array.isArray(options.usedWords) ? options.usedWords : []).map(normalizeWord).filter(Boolean),
  );
  // Deal fresh words first; keep previously played session words at the tail so
  // repeat game nights don't repeat hidden words until the full bank cycles.
  const freshWords = priorUsed.size ? allWords.filter((w) => !priorUsed.has(w)) : allWords;
  const recycleWords = priorUsed.size ? allWords.filter((w) => priorUsed.has(w)) : [];
  const fullDeck = [...shuffle(freshWords, rng), ...shuffle(recycleWords, rng)];
  // Keep only the slice this game could ever draw (up to 2× max envelopes) so
  // persisted room snapshots stay compact even with a 10,000-word bank.
  const bank = fullDeck.slice(0, Math.min(fullDeck.length, Math.max(200, n * WORDS_PER_SETTER * 2)));
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;

  const state = {
    gameId: 'hidden-word',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0, // global word-round counter (1..N*5 max)
    totalRounds: n * WORDS_PER_SETTER, // planned words (shrinks if a setter fails a clue stage)
    step: 'idle', // idle | pick | clue | guess | result | ended
    stage: 1,
    roundMs: 0,
    durations: {
      pick: pickSeconds * 1000,
      clue: clueSeconds * 1000,
      guess: guessSeconds * 1000,
    },
    timer: { endsAt: null, remainingMs: null, paused: false },
    options: { pickSeconds, clueSeconds, guessSeconds },
    threshold: THRESHOLD,
    wordsPerSetter: WORDS_PER_SETTER,
    scorer: options.scorerInfo || null,
    order: [],
    players: {},
    setterOrder: [],
    setterIndex: -1,
    run: null, // current setter run: { setterIndex, setterId, words[5], remaining, used }
    bank,
    bankCursor: 0,
    hiddenUsed: [],
    envelopeUsed: [],
    turn: null,
    turnsLog: [],
    events: [],
    seq: 0,
    rngState: seed,
    awaitingNextRound: false,
    awaitingRound: null,
    awaitingNextSetter: false,
    result: null,
  };

  players.forEach((pl, i) => {
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      draw: draws[i], // 1..N = position in the setter order (private until drawn)
      score: 0,
      correctGuesses: 0,
      extrasPaid: 0,
    };
    state.order.push(pl.id);
  });
  // Setter order follows the draws: draw 1 sets first, draw 2 second, etc.
  state.setterOrder = state.order.slice().sort((a, b) => state.players[a].draw - state.players[b].draw);

  return state;
}

// ---------------------------------------------------------------------------
// Setter runs & word lifecycle
// ---------------------------------------------------------------------------

function drawEnvelope(state) {
  const used = new Set([...state.hiddenUsed, ...state.envelopeUsed]);
  const picked = [];
  let guard = 0;
  const maxGuard = Math.max(50, state.bank.length * 3);
  while (picked.length < ENVELOPE_SIZE && guard < maxGuard) {
    guard += 1;
    if (state.bankCursor >= state.bank.length) state.bankCursor = 0;
    const w = state.bank[state.bankCursor];
    state.bankCursor += 1;
    if (!w || used.has(w) || picked.includes(w)) continue;
    picked.push(w);
  }
  for (const w of picked) state.envelopeUsed.push(w);
  return picked;
}

function beginSetterRun(state, setterIdx, now) {
  const setterId = state.setterOrder[setterIdx];
  const words = drawEnvelope(state);
  state.setterIndex = setterIdx;
  state.run = {
    setterIndex: setterIdx,
    setterId,
    words, // the setter's 5 given words
    remaining: [...words], // not yet chosen as hidden word (includes the current pick)
    used: [], // words already played from this envelope
  };
  startNextWord(state, now);
}

function startNextWord(state, now) {
  const run = state.run;
  const n = state.order.length;
  state.round += 1;
  state.stage = 1;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.awaitingNextSetter = false;
  const remaining = [...run.remaining];
  const setterId = run.setterId;
  const wordsAfter = Math.max(0, remaining.length - 1);
  const remainingSetters = Math.max(0, n - 1 - run.setterIndex);
  state.totalRounds = state.round + wordsAfter + remainingSetters * WORDS_PER_SETTER;
  state.turn = {
    round: state.round,
    setterId,
    setterName: state.players[setterId].name,
    setterIndex: run.setterIndex,
    wordIndex: run.used.length + 1,
    wordsPerSetter: WORDS_PER_SETTER,
    envelope: remaining, // the setter's remaining given words to pick from
    hiddenWord: null,
    clues: [],
    stage: 1,
    stageClues: 0,
    guesses: {},
    extrasBought: {},
    correctIds: [],
    guessRows: [],
    turnPoints: [],
    setterPoints: 0, // banked points for the current word (0 / 1 / 2 / 6)
    stageAwards: [],
    multiplier: 1,
    roundNumber: 1,
    penalty: 0,
    clueFailReason: null,
    turnResult: null,
    resolvedReason: null,
  };
  setStep(state, 'pick', state.durations.pick, now);
  pushEvent(
    state,
    {
      type: 'turn_started',
      round: state.round,
      totalRounds: state.totalRounds,
      setterId,
      setterName: state.players[setterId].name,
      setterIndex: run.setterIndex,
      setterPosition: run.setterIndex + 1,
      setterCount: n,
      wordIndex: state.turn.wordIndex,
      wordsPerSetter: WORDS_PER_SETTER,
      multiplier: 1,
      roundNumber: 1,
      stage: 1,
      threshold: THRESHOLD,
      clueLimit: MAX_CLUES_PER_STAGE,
    },
    now,
  );
}

export function beginRound1(state, now = Date.now()) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.round !== 0) throw new Error('Turn 1 has already begun.');
  state.startedAt = now;
  beginSetterRun(state, 0, now);
}

function enterClueStep(state, now) {
  const turn = state.turn;
  turn.stageClues = 0;
  state.stage = turn.stage;
  setStep(state, 'clue', state.durations.clue, now);
  pushEvent(
    state,
    {
      type: 'clue_phase',
      round: state.round,
      stage: turn.stage,
      setterId: turn.setterId,
      setterName: turn.setterName,
      multiplier: 1,
      threshold: THRESHOLD,
      clueLimit: MAX_CLUES_PER_STAGE,
    },
    now,
  );
}

function chooseWord(state, turn, word, now) {
  turn.hiddenWord = word;
  state.hiddenUsed.push(normalizeWord(word));
  const norm = normalizeWord(word);
  const idx = state.run.remaining.findIndex((w) => normalizeWord(w) === norm);
  if (idx >= 0) state.run.remaining.splice(idx, 1);
  state.run.used.push(word);
  turn.stage = 1;
  state.stage = 1;
  enterClueStep(state, now);
}

function autoChooseWord(state, turn) {
  const idx = Math.min(turn.envelope.length - 1, Math.floor(nextRandom(state) * turn.envelope.length));
  return turn.envelope[Math.max(0, idx)] || turn.envelope[0];
}

function openGuessing(state, now) {
  const turn = state.turn;
  turn.guesses = {};
  turn.extrasBought = {};
  turn.guessRows = [];
  turn.correctIds = [];
  setStep(state, 'guess', state.durations.guess, now);
  pushEvent(
    state,
    {
      type: 'guess_started',
      round: state.round,
      stage: turn.stage,
      thresholdMet: true,
      clues: turn.clues.length,
      threshold: THRESHOLD,
    },
    now,
  );
}

/** Clue stage failed (20 clues / clue timeout / host force): setter loses 2, run ends, next player starts. */
function failClues(state, now, cause = 'limit') {
  const turn = state.turn;
  if (!turn || state.step !== 'clue') return;
  turn.clueFailReason = cause;
  state.players[turn.setterId].score -= PENALTY;
  turn.penalty += PENALTY;
  turn.turnPoints.push({ type: 'setter_penalty', playerId: turn.setterId, points: -PENALTY });
  finishTurn(state, now, 'clue_fail');
}

async function resolveGuesses(state, now) {
  const turn = state.turn;
  const guessers = guessersOf(state);
  const rows = [];
  const correctIds = [];
  for (const id of guessers) {
    const words = Array.isArray(turn.guesses[id]) ? turn.guesses[id] : [];
    const correct = words.some((w) => wordsMatch(w, turn.hiddenWord));
    const pts = correct ? 1 : 0;
    rows.push({ playerId: id, name: state.players[id].name, words, correct, points: pts });
    if (correct) {
      correctIds.push(id);
      state.players[id].score += pts;
      state.players[id].correctGuesses += 1;
    }
  }
  turn.correctIds = correctIds;
  turn.guessRows = rows;

  if (correctIds.length > 0) {
    turn.turnPoints.push({ type: 'correct_guesses', playerIds: correctIds, pointsEach: 1 });
    finishTurn(state, now, 'guessed');
    return;
  }

  // Nobody guessed: cumulative setter bank — stage 1 → 1, stage 2 → 2 (×2), stage 3 → 6 (×3).
  const failedStage = turn.stage;
  const bank = STAGE_BANK[failedStage];
  const added = bank - turn.setterPoints;
  state.players[turn.setterId].score += added;
  turn.setterPoints = bank;
  turn.turnPoints.push({ type: 'setter_stage', stage: failedStage, playerId: turn.setterId, points: added, total: bank });
  turn.stageAwards.push({ stage: failedStage, points: added, total: bank });

  if (turn.stage < MAX_STAGES) {
    const prevStage = turn.stage;
    turn.stage += 1;
    state.stage = turn.stage;
    turn.stageClues = 0;
    turn.guesses = {};
    turn.extrasBought = {};
    turn.guessRows = [];
    turn.correctIds = [];
    setStep(state, 'clue', state.durations.clue, now);
    pushEvent(
      state,
      {
        type: 'stage_advanced',
        round: state.round,
        stage: turn.stage,
        prevStage,
        setterId: turn.setterId,
        setterName: turn.setterName,
        setterPoints: bank, // banked so far for this word
        added, // points just added
        multiplier: 1,
        stageWorth: STAGE_BANK[turn.stage], // setter total if the NEXT stage also goes unguessed (2, then 6)
      },
      now,
    );
    return;
  }

  finishTurn(state, now, 'exhausted');
}

function finishTurn(state, now, reason) {
  const turn = state.turn;
  const n = state.order.length;
  turn.resolvedReason = reason;
  const runEnds = reason === 'clue_fail';
  const remainingAfter = runEnds ? 0 : state.run.remaining.length;
  const nextSetterExists = state.setterIndex + 1 < n;
  const continuingSameSetter = !runEnds && remainingAfter > 0;
  const gameOver = !continuingSameSetter && !nextSetterExists;
  if (runEnds) {
    // A clue-stage failure forfeits the setter's remaining given words.
    state.run.remaining = [];
  }
  const result = {
    round: state.round,
    roundNumber: 1,
    totalRounds: state.totalRounds,
    hiddenWord: turn.hiddenWord,
    setterId: turn.setterId,
    setterName: turn.setterName,
    setterIndex: turn.setterIndex,
    setterPosition: turn.setterIndex + 1,
    setterCount: n,
    wordIndex: turn.wordIndex,
    wordsPerSetter: WORDS_PER_SETTER,
    stage: turn.stage,
    multiplier: 1,
    reason,
    clueFailReason: turn.clueFailReason,
    correctIds: turn.correctIds.slice(),
    guesses: turn.guessRows.map((g) => ({ ...g })),
    setterPoints: turn.setterPoints,
    penalty: turn.penalty,
    stageAwards: turn.stageAwards.map((a) => ({ ...a })),
    points: turn.turnPoints.map((p) => ({ ...p })),
    clues: turn.clues.map((c) => ({ word: c.word, score: c.score, stage: c.stage, auto: false })),
    nextSetter: continuingSameSetter ? turn.setterId : nextSetterExists ? state.setterOrder[state.setterIndex + 1] : null,
    nextWordIndex: continuingSameSetter ? turn.wordIndex + 1 : nextSetterExists ? 1 : null,
  };
  turn.turnResult = result;
  state.turnsLog.push(result);
  pushEvent(state, { type: 'turn_resolved', ...result }, now);

  if (gameOver) {
    state.totalRounds = state.round;
    state.awaitingNextSetter = false;
    endGame(state, now);
    return;
  }

  state.awaitingNextSetter = !continuingSameSetter;
  state.awaitingRound = state.round + 1;
  state.totalRounds = continuingSameSetter
    ? state.round + remainingAfter + (n - 1 - state.setterIndex) * WORDS_PER_SETTER
    : state.round + (n - state.setterIndex - 1) * WORDS_PER_SETTER;
  state.step = 'result';
  state.roundMs = 0;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.awaitingNextRound = true;
}

function endGame(state, now) {
  if (state.ended) return;
  state.ended = true;
  state.endedAt = now;
  state.step = 'ended';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.awaitingNextSetter = false;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;

  const n = state.order.length;
  const ranked = sortedPlayers(state);
  const points = {};
  const players = ranked.map((p, i) => {
    const rank = i + 1;
    const payout = payoutFor(rank, n);
    const delta = payout - p.extrasPaid;
    points[p.id] = delta;
    return {
      id: p.id,
      name: p.name,
      rank,
      draw: p.draw,
      score: p.score,
      correctGuesses: p.correctGuesses,
      extrasPaid: p.extrasPaid,
      payout,
      points: delta,
      detail: `${p.score} pts · ${p.correctGuesses} correct guess${p.correctGuesses === 1 ? '' : 'es'} · ${p.extrasPaid} extra answer${p.extrasPaid === 1 ? '' : 's'} bought`,
      team: rank === 1 ? 'champion' : null,
    };
  });
  const top = players[0];

  state.result = {
    winner: 'champion',
    winnerId: top.id,
    winnerName: top.name,
    winnerLabel: `${top.name} wins`,
    headline: `${top.name.toUpperCase()} WINS`,
    subline: `Top score after ${state.round} word${state.round === 1 ? '' : 's'} — ${top.score} pts`,
    reason: 'highest_score',
    round: state.round,
    totalRounds: state.round,
    wordsPlayed: state.round,
    points,
    players,
  };

  pushEvent(state, { type: 'game_over', round: state.round, winnerId: top.id, winnerName: top.name }, now);
}

/**
 * Force the current step to resolve early (timer expiry or host "next step").
 * pick → auto-pick; clue → failed clue stage (−2, run ends, next setter);
 * guess → reveal. The result screen is host-paced: startRound / endRound
 * begins the next word or the next setter's run.
 */
async function forceStep(state, now, ctx, cause = 'host') {
  if (state.ended) return;
  const turn = state.turn;
  if (!turn) return;
  if (state.step === 'pick') {
    const word = autoChooseWord(state, turn);
    chooseWord(state, turn, word, now);
    try {
      await ctx?.similarity?.prepare?.(word);
    } catch {
      /* warm-up is best effort */
    }
    return;
  }
  if (state.step === 'clue') {
    failClues(state, now, cause);
    return;
  }
  if (state.step === 'guess') {
    await resolveGuesses(state, now);
  }
}

export async function onTimer(state, now = Date.now(), ctx = {}) {
  if (state.ended) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;
  await forceStep(state, now, ctx, 'timeout');
}

function advanceAfterResult(state, now) {
  if (state.awaitingNextSetter) {
    const nextIdx = state.setterIndex + 1;
    if (nextIdx >= state.order.length) return fail('There is no next setter.');
    beginSetterRun(state, nextIdx, now);
    return ok();
  }
  startNextWord(state, now);
  return ok();
}

export async function handleHostAction(state, action, now = Date.now(), ctx = {}) {
  const type = action?.type;
  if (type === 'startRound') {
    if (state.ended) return fail('The game has ended.');
    if (state.step !== 'result' || !state.awaitingNextRound) return fail('There is no turn waiting to start.');
    return advanceAfterResult(state, now);
  }
  if (type === 'pause' || type === 'resume') {
    if (state.ended) return fail('The game has ended.');
    if (state.round < 1 || state.step === 'idle') return fail('The game has not started yet.');
    if (state.awaitingNextRound) return fail('Waiting for the host to start the next turn.');
    const t = state.timer;
    if (type === 'pause') {
      if (t.paused) return fail('The clock is already paused.');
      if (!t.endsAt) return fail('There is no running clock.');
      t.remainingMs = Math.max(0, t.endsAt - now);
      t.endsAt = null;
      t.paused = true;
    } else {
      if (!t.paused) return fail('The clock is not paused.');
      t.endsAt = now + (t.remainingMs || 0);
      t.remainingMs = null;
      t.paused = false;
    }
    return ok();
  }
  if (type === 'endRound') {
    if (state.ended) return fail('The game has ended.');
    if (state.step === 'idle' || state.round < 1) return fail('The game has not started yet.');
    if (state.step === 'result') {
      if (!state.awaitingNextRound) return fail('There is no turn waiting to start.');
      return advanceAfterResult(state, now);
    }
    await forceStep(state, now, ctx, 'host');
    return ok();
  }
  return fail('Unknown host action.');
}

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------

export async function handleAction(state, playerId, action, now = Date.now(), ctx = {}) {
  if (!action || typeof action !== 'object') return fail('Invalid action.');
  if (state.ended) return fail('The game has ended.');
  if (!state.turn || state.step === 'idle') return fail('The game has not started yet.');
  const actor = state.players[playerId];
  if (!actor) return fail('Unknown player.');
  const turn = state.turn;

  if (state.step === 'pick') {
    if (playerId !== turn.setterId) return fail('Only the setter picks the hidden word.');
    if (action.type !== 'pick_word') return fail('Pick one of your remaining given words.');
    const word = normalizeWord(action.word);
    const found = turn.envelope.find((w) => normalizeWord(w) === word);
    if (!found) return fail('Choose one of your remaining given words.');
    chooseWord(state, turn, found, now);
    try {
      await ctx?.similarity?.prepare?.(found);
    } catch {
      /* warm-up is best effort */
    }
    return ok();
  }

  if (state.step === 'clue') {
    if (playerId !== turn.setterId) return fail('Only the setter gives clues.');
    if (action.type === 'finish_clues') {
      return fail(`Keep giving clues until a clue reaches ${THRESHOLD}%.`);
    }
    if (action.type !== 'clue') return fail('Send a clue word.');
    return await actClue(state, actor, action, now, ctx);
  }

  if (state.step === 'guess') {
    if (playerId === turn.setterId) return fail('The setter does not guess their own word.');
    if (action.type === 'buy_extra') return actBuyExtra(state, actor);
    if (action.type !== 'guess') return fail('Submit your guess.');
    return await actGuess(state, actor, action, now);
  }

  if (state.step === 'result') return fail('The turn is resolving — wait for the next turn.');
  return fail('Not now.');
}

async function actClue(state, actor, action, now, ctx) {
  const turn = state.turn;
  if (turn.stageClues >= MAX_CLUES_PER_STAGE) return fail('No clues left in this stage.');
  const raw = displayWord(action.word);
  if (!validClueShape(raw)) return fail('Clues must be 1–3 words (letters, spaces, hyphens or apostrophes).');
  const norm = normalizeWord(raw);
  if (!norm) return fail('Type a clue word.');
  if (wordsMatch(norm, turn.hiddenWord)) return fail("You can't say the hidden word.");
  const clueTokens = norm.split(' ');
  if (clueTokens.some((tok) => wordsMatch(tok, turn.hiddenWord))) {
    return fail("Your clue can't contain the hidden word.");
  }
  const hiddenTokens = normalizeWord(turn.hiddenWord)
    .split(' ')
    .filter((t) => t.length >= 3);
  if (hiddenTokens.length > 1 && clueTokens.some((ct) => hiddenTokens.some((ht) => wordsMatch(ct, ht)))) {
    return fail("Your clue can't use a word from the hidden phrase.");
  }
  if (turn.clues.some((c) => normalizeWord(c.word) === norm)) return fail('You already gave that clue.');

  const sim = ctx?.similarity;
  if (!sim || typeof sim.score !== 'function') return fail('Word scoring is not available right now.');
  let result;
  try {
    result = await sim.score(turn.hiddenWord, raw);
  } catch {
    return fail('The word scorer could not score that clue. Try again.');
  }
  const score = clampScore(result?.score);
  const mode = result?.mode || 'unknown';
  const clue = {
    id: ++state.seq,
    word: raw,
    score,
    stage: turn.stage,
    auto: false,
    at: now,
    mode,
  };
  turn.clues.push(clue);
  turn.stageClues += 1;
  pushEvent(
    state,
    {
      type: 'clue_scored',
      round: state.round,
      stage: turn.stage,
      word: raw,
      score,
      auto: false,
      clueIndex: turn.clues.length,
      stageClueIndex: turn.stageClues,
      threshold: THRESHOLD,
    },
    now,
  );

  if (score >= THRESHOLD) {
    openGuessing(state, now);
  } else if (turn.stageClues >= MAX_CLUES_PER_STAGE) {
    failClues(state, now, 'limit');
  }
  return ok({ score });
}

function actBuyExtra(state, actor) {
  const turn = state.turn;
  if (turn.guesses[actor.id]) return fail('You already locked in your guess.');
  const bought = turn.extrasBought[actor.id] || 0;
  if (bought >= MAX_EXTRA_PER_TURN) {
    return fail(`You can buy at most ${MAX_EXTRA_PER_TURN} extra answer${MAX_EXTRA_PER_TURN === 1 ? '' : 's'} per guess.`);
  }
  turn.extrasBought[actor.id] = bought + 1;
  state.players[actor.id].extrasPaid += EXTRA_ANSWER_COST;
  return ok({ slots: 1 + bought + 1, cost: EXTRA_ANSWER_COST });
}

async function actGuess(state, actor, action, now) {
  const turn = state.turn;
  if (turn.guesses[actor.id]) return fail('You already locked in your guess.');
  const slots = 1 + (turn.extrasBought[actor.id] || 0);
  const rawWords = Array.isArray(action.words)
    ? action.words
    : typeof action.word === 'string'
      ? [action.word]
      : [];
  if (rawWords.length > slots) {
    return fail(`You have ${slots} answer slot${slots === 1 ? '' : 's'}.`);
  }
  const words = [];
  for (const w of rawWords) {
    const clean = displayWord(w);
    if (!clean) continue;
    if (!/^[A-Za-z][A-Za-z' -]*[A-Za-z]$/.test(clean)) {
      return fail('Guesses can only contain letters, spaces, hyphens and apostrophes.');
    }
    words.push(clean);
  }
  turn.guesses[actor.id] = words;
  pushEvent(
    state,
    {
      type: 'guess_locked',
      round: state.round,
      stage: turn.stage,
      playerId: actor.id,
      name: actor.name,
      submitted: Object.keys(turn.guesses).length,
      total: guessersOf(state).length,
    },
    now,
  );

  const guessers = guessersOf(state);
  if (guessers.every((id) => turn.guesses[id])) {
    await resolveGuesses(state, now);
  }
  return ok();
}

// ---------------------------------------------------------------------------
// Views (redacted, per audience)
// ---------------------------------------------------------------------------

function standingsFor(state) {
  return sortedPlayers(state).map((p, i) => ({
    rank: i + 1,
    id: p.id,
    name: p.name,
    score: p.score,
    correctGuesses: p.correctGuesses,
    extrasPaid: p.extrasPaid,
  }));
}

function publicClues(turn) {
  if (!turn) return [];
  return turn.clues.map((c) => ({
    word: c.word,
    score: c.score,
    stage: c.stage,
    auto: !!c.auto,
  }));
}

function stageNoticeFor(state) {
  const turn = state.turn;
  if (!turn || state.step !== 'clue' || turn.stage <= 1 || turn.stageClues !== 0) return null;
  if (turn.clues.some((c) => c.stage === turn.stage)) return null;
  const prevStage = turn.stage - 1;
  const award = turn.stageAwards[turn.stageAwards.length - 1];
  return {
    stage: turn.stage,
    prevStage,
    setterId: turn.setterId,
    setterName: turn.setterName,
    setterPoints: turn.setterPoints, // banked so far for this word
    added: award?.points ?? 0,
    stageWorth: STAGE_BANK[turn.stage], // total if this next stage also goes unguessed (2, then 6)
    multiplier: 1,
  };
}

function stepLabel(step) {
  if (step === 'pick') return 'PICK HIDDEN WORD';
  if (step === 'clue') return 'GIVE CLUES';
  if (step === 'guess') return 'GUESS THE WORD';
  if (step === 'result') return 'WORD REVEAL';
  if (step === 'ended') return 'GAME OVER';
  return 'GET READY';
}

function hostFeed(state) {
  const lines = [];
  const cur = state.turn;
  if (cur && !state.ended) {
    if (state.step === 'pick') {
      lines.push({
        tone: 'round',
        text: `Word ${state.round}/${Math.max(state.totalRounds, state.round)}: ${cur.setterName} (setter ${cur.setterIndex + 1}/${state.order.length}, word ${cur.wordIndex}/${WORDS_PER_SETTER}) is picking a hidden word…`,
      });
    } else if (state.step === 'clue') {
      const last = cur.clues[cur.clues.length - 1];
      lines.push({
        tone: 'round',
        text: `Word ${state.round} · Stage ${cur.stage}/${MAX_STAGES}: ${cur.setterName} is giving clues${last ? ` — last "${last.word}" scored ${last.score}%` : ''} (${cur.stageClues}/${MAX_CLUES_PER_STAGE} this stage, needs ${THRESHOLD}%)`,
      });
    } else if (state.step === 'guess') {
      lines.push({
        tone: 'gold',
        text: `Word ${state.round} · Stage ${cur.stage}: guessing open — ${Object.keys(cur.guesses).length}/${guessersOf(state).length} locked in`,
      });
    } else if (state.step === 'result') {
      lines.push({ tone: 'round', text: `Word ${state.round} resolved — hidden word was "${cur.hiddenWord}"` });
    }
  }
  const log = state.turnsLog.slice().reverse();
  for (const t of log) {
    const names = (t.guesses || []).filter((g) => g.correct).map((g) => g.name);
    if (t.reason === 'clue_fail') {
      lines.push({
        tone: 'flame',
        text: `Word ${t.round}: "${t.hiddenWord}" — ${t.setterName} failed to reach ${THRESHOLD}% (${t.clueFailReason || 'limit'}) and lost ${t.penalty || PENALTY} pts; next setter starts`,
      });
    } else if (t.reason === 'exhausted') {
      lines.push({
        tone: 'flame',
        text: `Word ${t.round}: nobody guessed "${t.hiddenWord}" — ${t.setterName} banked ${t.setterPoints} pts across 3 stages`,
      });
    } else {
      lines.push({
        tone: 'round',
        text: `Word ${t.round}: "${t.hiddenWord}" — ${names.join(', ') || 'no one'} guessed (+1 each)${t.setterPoints ? `; ${t.setterName} kept ${t.setterPoints} pt${t.setterPoints === 1 ? '' : 's'}` : ''}`,
      });
    }
    if (lines.length >= 7) break;
  }
  if (!lines.length) {
    lines.push({
      tone: 'round',
      text: state.round < 1 ? 'Waiting for the host to begin Word 1.' : 'Word in progress — clues and results appear here.',
    });
  }
  return lines;
}

function commonPublic(state) {
  const turn = state.turn;
  const step = state.step;
  const n = state.order.length;
  return {
    phase: state.ended ? 'ended' : 'playing',
    ended: state.ended,
    round: state.round,
    totalRounds: Math.max(state.totalRounds, state.round),
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    step,
    stage: turn?.stage ?? 1,
    maxStages: MAX_STAGES,
    threshold: THRESHOLD,
    maxClues: MAX_CLUES_PER_STAGE,
    multiplier: 1,
    wordsPerSetter: WORDS_PER_SETTER,
    penalty: PENALTY,
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    setter: turn
      ? {
          id: turn.setterId,
          name: turn.setterName,
          position: turn.setterIndex + 1,
          count: n,
          wordIndex: turn.wordIndex,
          wordsPerSetter: WORDS_PER_SETTER,
        }
      : null,
    clues: publicClues(turn),
    stageClues: turn ? turn.stageClues : 0,
    clueLimit: MAX_CLUES_PER_STAGE,
    setterPoints: turn?.setterPoints ?? 0,
    stageNotice: stageNoticeFor(state),
    scorer: state.scorer,
  };
}

/** Public view — safe for the TV and every client. Contains no secrets before reveal. */
export function publicView(state, ctx = {}) {
  if (ctx.phase === 'dealing' || state.round === 0) {
    return {
      phase: 'dealing',
      totalRounds: state.totalRounds,
      wordsPerSetter: WORDS_PER_SETTER,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      durations: state.durations,
      roundMs: state.durations.pick,
      timer: state.timer,
      drawnCount: ctx.drawnCount ?? 0,
      host: {
        hint: 'Everyone taps the card on their phone to draw their setter order (1–N). Each setter works through five given words. Once every phone has drawn, begin Word 1.',
      },
    };
  }

  const turn = state.turn;
  const step = state.step;
  const guessers = guessersOf(state);
  const lockedIds = turn ? guessers.filter((id) => turn.guesses?.[id]) : [];
  const waitingIds = guessers.filter((id) => !turn?.guesses?.[id]);
  const submittedCount = lockedIds.length;
  const stageClues = turn ? turn.clues.filter((c) => c.stage === turn.stage).length : 0;
  const setterPlayer = turn ? state.players[turn.setterId] : null;
  const n = state.order.length;
  const waitingNames = waitingIds.map((id) => state.players[id].name);
  const bestScore = turn?.clues?.length
    ? Math.round(turn.clues.reduce((m, c) => Math.max(m, Number(c.score) || 0), 0))
    : 0;

  let hostHint = '';
  if (state.ended) {
    hostHint = 'Game over — return the room to the waiting room when ready for the next game.';
  } else if (step === 'pick') {
    hostHint = `Word ${state.round}: ${turn?.setterName || 'Setter'} is picking one of their ${turn?.envelope?.length ?? WORDS_PER_SETTER} remaining given words.`;
  } else if (step === 'clue') {
    hostHint = `Stage ${turn?.stage ?? 1}/${MAX_STAGES}: ${turn?.setterName || 'Setter'} must hit ${THRESHOLD}% within ${MAX_CLUES_PER_STAGE} clues or the clock (−${PENALTY} pts on fail).`;
  } else if (step === 'guess') {
    hostHint = waitingNames.length
      ? `Stage ${turn?.stage ?? 1}/${MAX_STAGES}: ${submittedCount}/${guessers.length} guesses in · waiting on ${waitingNames.join(', ')}.`
      : `Stage ${turn?.stage ?? 1}/${MAX_STAGES}: all ${guessers.length} guesses locked in — resolving.`;
  } else if (step === 'result') {
    hostHint = state.awaitingNextRound
      ? `Word ${state.round} resolved (“${turn?.hiddenWord || ''}”) — start Word ${state.awaitingRound ?? state.round + 1} when the room is ready.`
      : `Word ${state.round} resolved (“${turn?.hiddenWord || ''}”).`;
  }

  const hostStats = [
    { label: 'Word', value: `${state.round} / ${Math.max(state.totalRounds, state.round)}` },
    { label: 'Stage', value: `${turn?.stage ?? 1} / ${MAX_STAGES}` },
    {
      label: step === 'guess' ? 'Guesses in' : step === 'pick' ? 'Given words left' : 'Clues (stage)',
      value:
        step === 'guess'
          ? `${submittedCount} / ${guessers.length}`
          : step === 'pick'
            ? `${turn?.envelope?.length ?? 0} / ${WORDS_PER_SETTER}`
            : `${stageClues} / ${MAX_CLUES_PER_STAGE}`,
    },
    { label: 'Setter', value: turn ? `${turn.setterName} (${turn.setterIndex + 1}/${n})` : '—' },
  ];
  if (step === 'clue') {
    hostStats.push({ label: 'Best clue', value: `${bestScore}% / ${THRESHOLD}%` });
  }

  return {
    ...commonPublic(state),
    guessers: guessers.length,
    submittedCount,
    lockedNames: step === 'guess' ? lockedIds.map((id) => state.players[id].name) : [],
    waitingNames: step === 'guess' ? waitingNames : [],
    setterScore: setterPlayer ? setterPlayer.score : 0,
    turnResult: step === 'result' && turn?.turnResult ? turn.turnResult : null,
    standings: standingsFor(state),
    players: state.order.map((id) => {
      const p = state.players[id];
      return { id, name: p.name, score: p.score, correctGuesses: p.correctGuesses, extrasPaid: p.extrasPaid };
    }),
    events: state.events,
    host: {
      stepLabel: stepLabel(step),
      hint: hostHint,
      stats: hostStats,
      feed: hostFeed(state),
      roster: sortedPlayers(state).map((p, i) => ({
        rank: i + 1,
        name: p.name,
        right: String(p.score),
        sub: `${p.correctGuesses} correct · ${p.extrasPaid} extra paid`,
      })),
    },
    result: state.ended ? state.result : null,
  };
}

/** Private view for one player. Never reveals another player's secret material. */
export function playerView(state, playerId, ctx = {}) {
  const actor = state.players[playerId];
  if (!actor) return null;

  if (ctx.phase === 'dealing' || state.round === 0) {
    const view = {
      phase: 'dealing',
      totalRounds: state.totalRounds,
      wordsPerSetter: WORDS_PER_SETTER,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      durations: state.durations,
      roundMs: state.durations.pick,
      timer: state.timer,
      drawn: !!ctx.drawn,
      drawnCount: ctx.drawnCount ?? 0,
      you: null,
    };
    if (ctx.drawn) {
      view.you = {
        id: actor.id,
        name: actor.name,
        draw: actor.draw,
        setterPosition: actor.draw,
        setterCount: state.order.length,
        wordsPerSetter: WORDS_PER_SETTER,
        willSet: true,
      };
    }
    return view;
  }

  const turn = state.turn;
  const step = state.step;
  const ended = state.ended;
  const isSetter = !!turn && turn.setterId === playerId;
  const guessers = guessersOf(state);
  const lockedIds = turn ? guessers.filter((id) => turn.guesses?.[id]) : [];
  const waitingIds = guessers.filter((id) => !turn?.guesses?.[id]);
  const submitted = !!turn?.guesses?.[playerId];
  const bought = turn?.extrasBought?.[playerId] || 0;
  const run = state.run;

  const you = {
    id: actor.id,
    name: actor.name,
    draw: actor.draw,
    score: actor.score,
    correctGuesses: actor.correctGuesses,
    extrasPaid: actor.extrasPaid,
    isSetter,
    pointsThisTurn: pointsForTurn(turn, playerId),
    pointsThisWord: pointsForTurn(turn, playerId),
    wordIndex: turn?.wordIndex ?? null,
    wordsPerSetter: WORDS_PER_SETTER,
    setterPosition: turn ? turn.setterIndex + 1 : null,
    // Pick phase (setter only): remaining given words to choose from.
    envelope: step === 'pick' && isSetter ? turn.envelope : null,
    envelopeAll: isSetter && run ? run.words.map((w) => ({ word: w, used: run.used.includes(w) })) : null,
    wordsLeftInRun: isSetter && run ? run.remaining.length : 0,
    // Clue phase (setter only)
    hiddenWord: isSetter && step !== 'pick' && step !== 'idle' && turn?.hiddenWord ? turn.hiddenWord : null,
    cluesRemaining: isSetter && step === 'clue' ? MAX_CLUES_PER_STAGE - turn.stageClues : null,
    // Points context for the current word
    wordPoints: turn?.setterPoints ?? 0, // banked so far for this word
    potentialPoints: turn && step !== 'result' ? STAGE_BANK[turn.stage] : null, // bank if this stage goes unguessed
    nextStageTotal: turn && turn.stage < MAX_STAGES ? STAGE_BANK[turn.stage + 1] : null,
    maxWordPoints: STAGE_BANK[MAX_STAGES],
    // Guess phase
    canGuess: !ended && step === 'guess' && !isSetter && !submitted,
    submitted: step === 'guess' && !isSetter ? submitted : false,
    guessWords: step === 'guess' && !isSetter ? turn.guesses?.[playerId] || null : null,
    slots: 1 + bought,
    extrasBought: bought,
    canBuyExtra: !ended && step === 'guess' && !isSetter && !submitted && bought < MAX_EXTRA_PER_TURN,
    extraCost: EXTRA_ANSWER_COST,
    // Result phase
    correct: step === 'result' && turn ? turn.correctIds.includes(playerId) : false,
  };

  const view = {
    ...commonPublic(state),
    guessers: guessers.length,
    submittedCount: lockedIds.length,
    lockedNames: step === 'guess' ? lockedIds.map((id) => state.players[id].name) : [],
    waitingNames: step === 'guess' ? waitingIds.map((id) => state.players[id].name) : [],
    totalPlayers: state.order.length,
    you,
    standings: standingsFor(state).map((s) => ({ ...s, isYou: s.id === playerId })),
    players: state.order.map((id) => {
      const p = state.players[id];
      return {
        id,
        name: p.name,
        score: p.score,
        correctGuesses: p.correctGuesses,
        extrasPaid: p.extrasPaid,
        isYou: id === playerId,
        isSetter: id === turn?.setterId,
      };
    }),
    events: state.events,
    turnResult: step === 'result' && turn?.turnResult ? turn.turnResult : null,
    result: ended ? state.result : null,
  };
  return view;
}

/**
 * Host action: exclude a player from the game mid-turn.
 * - If a guesser is excluded, their locked guess is dropped and guessing
 *   resolves immediately if everyone remaining has already locked in.
 * - If the current setter is excluded, their remaining words are abandoned
 *   and the next setter starts (or, if they were on the result screen, the
 *   host's next Start advances to the next setter); if no setter remains the
 *   game ends. Setter order/indices are kept consistent for later turns.
 */
export async function excludePlayer(state, playerId, now = Date.now(), ctx = {}) {
  if (state.ended) return fail('The game has ended.');
  if (!state.players?.[playerId] || !state.order?.includes(playerId)) return ok();
  if (state.order.length <= 1) return fail('Cannot exclude the last remaining player.');
  const idxInSetters = state.setterOrder.indexOf(playerId);
  const oldSetterIndex = state.setterIndex;
  const wasCurrentSetter = !!state.turn && state.turn.setterId === playerId;
  const turnRef = state.turn;

  state.order = state.order.filter((id) => id !== playerId);
  state.setterOrder = state.setterOrder.filter((id) => id !== playerId);
  delete state.players[playerId];

  if (state.order.length <= 1) {
    endGame(state, now);
    return ok();
  }

  if (wasCurrentSetter) {
    if (state.step === 'result') {
      // Keep the host-paced result screen; the next Start goes to the next setter.
      const nextIdx = idxInSetters;
      if (nextIdx >= state.setterOrder.length) {
        endGame(state, now);
        return ok();
      }
      state.awaitingNextSetter = true;
      state.setterIndex = nextIdx - 1;
      state.totalRounds = state.round + (state.setterOrder.length - nextIdx) * WORDS_PER_SETTER;
      return ok();
    }
    if (state.run) state.run.remaining = [];
    const nextIdx = idxInSetters;
    if (nextIdx >= state.setterOrder.length) {
      endGame(state, now);
      return ok();
    }
    beginSetterRun(state, nextIdx, now);
    return ok();
  }

  if (idxInSetters >= 0 && idxInSetters < oldSetterIndex) {
    const newIdx = oldSetterIndex - 1;
    state.setterIndex = newIdx;
    if (state.run) state.run.setterIndex = newIdx;
    if (state.turn) state.turn.setterIndex = newIdx;
  }
  if (turnRef) {
    if (turnRef.guesses) delete turnRef.guesses[playerId];
    if (turnRef.extrasBought) delete turnRef.extrasBought[playerId];
    if (Array.isArray(turnRef.guessRows)) turnRef.guessRows = turnRef.guessRows.filter((r) => r.playerId !== playerId);
    if (Array.isArray(turnRef.correctIds)) turnRef.correctIds = turnRef.correctIds.filter((id) => id !== playerId);
    if (state.step === 'guess' && state.turn) {
      const guessers = guessersOf(state);
      if (guessers.length && guessers.every((id) => state.turn.guesses?.[id])) {
        await resolveGuesses(state, now);
      }
    }
  }
  return ok();
}

// Human-readable description of a successful player action for the privileged
// action log (admin always; host when the admin shares the log).
export function describePlayerAction(state, playerId, action) {
  const actor = state?.players?.[playerId];
  const turn = state?.turn;
  if (!actor || !action) return null;
  switch (action.type) {
    case 'pick_word':
      return { kind: 'pick', text: `picked the hidden word “${turn?.hiddenWord || displayWord(action.word) || '?'}”` };
    case 'clue': {
      const shown = displayWord(action.word);
      const norm = normalizeWord(shown);
      const mine = [...(turn?.clues || [])].reverse().find((c) => !c.auto && normalizeWord(c.word) === norm);
      const word = mine?.word || shown || '?';
      const score = mine && Number.isFinite(mine.score) ? ` — scored ${Math.round(mine.score)}%` : '';
      return { kind: 'clue', text: `clued “${word}”${score}${mine?.stage ? ` (stage ${mine.stage})` : ''}` };
    }
    case 'finish_clues':
      return { kind: 'clue', text: `tried to stop giving clues (stage ${turn?.stage ?? '?'})` };
    case 'buy_extra':
      return { kind: 'guess', text: `bought an extra answer slot (+${EXTRA_ANSWER_COST} pts)` };
    case 'guess': {
      const raw = Array.isArray(action.words) ? action.words : typeof action.word === 'string' ? [action.word] : [];
      const words = raw.map((w) => displayWord(w)).filter(Boolean);
      let verdict = '';
      if (turn?.hiddenWord && words.length) {
        verdict = words.some((w) => wordsMatch(w, turn.hiddenWord)) ? ' — correct' : ' — wrong';
      }
      return { kind: 'guess', text: `guessed ${words.map((w) => `“${w}”`).join(', ') || '(blank)'}${verdict}` };
    }
    default:
      return { kind: 'action', text: String(action.type || 'action') };
  }
}

export function isEnded(state) {
  return !!state?.ended;
}

export default {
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
};
