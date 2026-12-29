// Hidden Word — rules engine (async: clues are scored by the similarity service).
// Live semantic-similarity deduction game for 2+ players (no upper limit)
// on phones + a shared TV, with no eliminations: players rotate in draw order
// (#1 → #2 → … → #N) across host-selected turns (2–5 words per player).
//
// Flow (v3 — Round-Robin Turns, Simultaneous Timed Guessing, +2 / +4 / +6 Escalation):
//   • Draw: every player draws a private turn position (1..N) and is dealt a
//     private hand of K secret words (host-configurable: min 2, max 5, default 3)
//     from the word pool with zero overlap across players.
//   • Round-robin turns (#1 → #2 → … → #N, repeated for K cycles):
//     On their turn, the clue-giver chooses 1 word from their remaining hand
//     (pick timer default 40s; timeout picks at random). Everyone else becomes
//     a guesser. When the turn ends, the next player in draw order becomes the
//     clue-giver and the previous clue-giver becomes a guesser.
//   • Clue phase (per stage): the clue-giver gives one-word clues until a clue
//     scores ≥ 95% (fixed AI similarity threshold) or the stage fails (20 clues
//     without 95%, clue clock timeout, or host force → −2 points, turn ends and
//     rotates to the next player). The moment a clue hits ≥ 95%, guessing opens.
//   • Simultaneous Timed Guessing (guessSeconds, default 10 min):
//     Every non-setter submits a guess within the guessing window — order does
//     not matter (it is NOT first-to-guess). All guesses are trimmed before
//     validation and matching (exact words, simple plurals, collapsed compounds).
//     Any guesser who currently has at least 1 point may spend 1 point at any
//     guessing stage to unlock 1 extra guess slot (max 1 extra per stage,
//     deducted immediately from their live score).
//   • Scoring & Escalation:
//     - If ANY number of guessers guess correctly: each correct guesser earns
//       +1 point, the clue-giver earns 0 for that stage, and the turn ends
//       immediately (next player in draw order takes the stage).
//     - If NO guesser gets it:
//         Stage 1 unguessed → clue-giver scores +2 pts (total 2) → Stage 2 clue (≥ 95%)
//         Stage 2 unguessed → clue-giver scores +4 pts extra (total 6) → Stage 3 clue (≥ 95%)
//         Stage 3 unguessed → clue-giver scores +6 pts extra (total 12) → turn ends
//   • Ranking: Hidden Word score (ties: more correct guesses → fewer extras
//     bought → lower draw). Final rank pays game-night points: 1st +4, 2nd +2,
//     3rd +1, second-last −1, last −2.
//
// All secret material (hands, hidden word, pending guesses) lives only in
// server-side state; publicView/playerView redact it until reveal.

import { WORDS } from './words.js';

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = Infinity;
export const MIN_TURNS_PER_PLAYER = 2;
export const MAX_TURNS_PER_PLAYER = 5;
export const DEFAULT_TURNS_PER_PLAYER = 3;
export const TURNS_PER_PLAYER_CHOICES = Object.freeze([2, 3, 4, 5]);
export const ENVELOPE_SIZE = DEFAULT_TURNS_PER_PLAYER;
export const WORDS_PER_SETTER = DEFAULT_TURNS_PER_PLAYER;
export const MAX_STAGES = 3;
export const MAX_CLUES_PER_STAGE = 20;
export const THRESHOLD = 95; // fixed: a clue at/above this opens guessing
export const STAGE_BONUS = Object.freeze([0, 2, 4, 6]); // extra clue-giver points per unguessed stage
export const STAGE_BANK = Object.freeze([0, 2, 6, 12]); // cumulative clue-giver points after 0/1/2/3 unguessed stages
export const PENALTY = 2; // clue-giver loses 2 points on a 20-clue / timeout / forced clue failure
export const PICK_SECOND_CHOICES = Object.freeze([20, 30, 40, 60, 90, 120]);
export const PICK_MS = 40_000; // default pick timer (40s)
export const EXTRA_ANSWER_COST = 1;
export const MAX_EXTRA_PER_TURN = 1; // per guessing stage
export const CLUE_SECOND_CHOICES = Object.freeze([240, 360, 600, 840, 1200]);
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
  tagline: 'Hit 95% to open guessing. Every right guess scores — or the clue-giver stacks +2, +4, +6.',
  description:
    'Players rotate in draw order (#1 to #N) across 2–5 turns each. On your turn, pick a secret word from your dealt hand and give clues until one hits 95%+. Everyone else guesses during the timed window (+1 per right guess); if nobody gets it, the clue-giver banks +2, then +4 extra, then +6 extra.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '2+ players',
  durationLabel: '20–45 min',
  accent: '#6a94ff',
  tournament: { minBatchSize: 2, idealBatchSize: 5, maxBatchSize: 8 },
  optionDefs: [
    {
      key: 'turnsPerPlayer',
      label: 'Turns per player (words dealt)',
      type: 'select',
      default: DEFAULT_TURNS_PER_PLAYER,
      choices: [
        { value: 2, label: '2 turns each (2 words)' },
        { value: 3, label: '3 turns each (3 words · default)' },
        { value: 4, label: '4 turns each (4 words)' },
        { value: 5, label: '5 turns each (5 words)' },
      ],
    },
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
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function displayWord(raw) {
  return String(raw ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/\s+/g, ' ')
    .slice(0, 40);
}

/** Trim whitespace, zero-width chars, and accidental edge punctuation from guesses. */
export function trimGuess(raw) {
  return String(raw ?? '')
    .replace(/[\u200B-\u200D\uFEFF]/g, '')
    .trim()
    .replace(/^[\s.,!?;:"“”()]+|[\s.,!?;:"“”()]+$/g, '')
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

/** Cumulative clue-giver points after `failedStages` unguessed stages (0–3): 0 / 2 / 6 / 12. */
export function stageBankFor(failedStages) {
  const k = Math.max(0, Math.min(MAX_STAGES, Number(failedStages) || 0));
  return STAGE_BANK[k];
}

/** Extra clue-giver points added when `stage` (1–3) goes unguessed: +2 / +4 / +6. */
export function stageBonusFor(stage) {
  const k = Math.max(0, Math.min(MAX_STAGES, Number(stage) || 0));
  return STAGE_BONUS[k];
}

function pushEvent(state, ev, ts = Date.now()) {
  const e = { id: ++state.seq, ts, ...ev };
  state.events.push(e);
  return e;
}

function nextRandom(state) {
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

function drawWordsFromBank(state, count) {
  const used = new Set([...state.hiddenUsed, ...state.envelopeUsed]);
  const picked = [];
  let guard = 0;
  const maxGuard = Math.max(50, state.bank.length * 3);
  while (picked.length < count && guard < maxGuard) {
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

/** Compute the next (cycle, setterIndex) pair in round-robin order (#1 → #N, cycle 1..K). */
function nextTurnSlot(state, fromCycle, fromSetterIdx) {
  const n = state.setterOrder.length;
  const k = state.wordsPerSetter;
  if (n <= 0) return null;
  let nextIdx = fromSetterIdx + 1;
  let nextCycle = fromCycle;
  if (nextIdx >= n) {
    nextIdx = 0;
    nextCycle += 1;
  }
  if (nextCycle > k) return null;
  // Ensure the target player actually has remaining words
  while (nextCycle <= k) {
    const pid = state.setterOrder[nextIdx];
    const pl = state.players[pid];
    if (pl && pl.remainingWords.length > 0) {
      return { cycle: nextCycle, setterIndex: nextIdx, setterId: pid };
    }
    nextIdx += 1;
    if (nextIdx >= n) {
      nextIdx = 0;
      nextCycle += 1;
    }
  }
  return null;
}

function countRemainingTurns(state, afterCycle, afterSetterIdx) {
  let count = 0;
  let cur = nextTurnSlot(state, afterCycle, afterSetterIdx);
  const visited = new Set();
  while (cur) {
    const key = `${cur.cycle}:${cur.setterIndex}`;
    if (visited.has(key)) break;
    visited.add(key);
    count += 1;
    cur = nextTurnSlot(state, cur.cycle, cur.setterIndex);
  }
  return count;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Player count must be at least ${MIN_PLAYERS}.`);
  }
  const rawTurns = Number(options.turnsPerPlayer ?? options.wordsPerPlayer ?? options.turns);
  const turnsPerPlayer = TURNS_PER_PLAYER_CHOICES.includes(rawTurns) ? rawTurns : DEFAULT_TURNS_PER_PLAYER;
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
  const freshWords = priorUsed.size ? allWords.filter((w) => !priorUsed.has(w)) : allWords;
  const recycleWords = priorUsed.size ? allWords.filter((w) => priorUsed.has(w)) : [];
  const fullDeck = [...shuffle(freshWords, rng), ...shuffle(recycleWords, rng)];
  const bank = fullDeck.slice(0, Math.min(fullDeck.length, Math.max(200, n * turnsPerPlayer * 2)));
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;

  const state = {
    gameId: 'hidden-word',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0, // global turn counter (1..N*turnsPerPlayer)
    totalRounds: n * turnsPerPlayer,
    step: 'idle', // idle | pick | clue | guess | result | ended
    stage: 1,
    roundMs: 0,
    durations: {
      pick: pickSeconds * 1000,
      clue: clueSeconds * 1000,
      guess: guessSeconds * 1000,
    },
    timer: { endsAt: null, remainingMs: null, paused: false },
    options: { turnsPerPlayer, pickSeconds, clueSeconds, guessSeconds },
    threshold: THRESHOLD,
    wordsPerSetter: turnsPerPlayer,
    turnsPerPlayer,
    turnCycle: 1, // 1..turnsPerPlayer
    scorer: options.scorerInfo || null,
    order: [],
    players: {},
    setterOrder: [],
    setterIndex: -1,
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
    nextSlot: null,
    result: null,
  };

  players.forEach((pl, i) => {
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      draw: draws[i], // 1..N = position in the turn order (private until drawn)
      score: 0,
      correctGuesses: 0,
      extrasPaid: 0,
      words: [], // dealt after draw from word pool (length = turnsPerPlayer)
      remainingWords: [],
      usedWords: [],
    };
    state.order.push(pl.id);
  });

  // Turn order follows the draws: player #1 sets first, #2 second, ..., #N last, then cycle 2 starts at #1.
  state.setterOrder = state.order.slice().sort((a, b) => state.players[a].draw - state.players[b].draw);

  // Deal each player their private hand of `turnsPerPlayer` unique words from the word pool.
  for (const pid of state.setterOrder) {
    const hand = drawWordsFromBank(state, turnsPerPlayer);
    state.players[pid].words = [...hand];
    state.players[pid].remainingWords = [...hand];
    state.players[pid].usedWords = [];
  }

  return state;
}

// ---------------------------------------------------------------------------
// Round-robin turns (#1 → #N across K cycles)
// ---------------------------------------------------------------------------

function startTurnAt(state, cycle, setterIdx, now) {
  const n = state.setterOrder.length;
  const setterId = state.setterOrder[setterIdx];
  const setterPlayer = state.players[setterId];
  state.round += 1;
  state.stage = 1;
  state.turnCycle = cycle;
  state.setterIndex = setterIdx;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.nextSlot = null;

  const remaining = [...setterPlayer.remainingWords];
  const futureAfter = countRemainingTurns(state, cycle, setterIdx);
  state.totalRounds = state.round + futureAfter;
  const wordIndex = setterPlayer.usedWords.length + 1;

  state.turn = {
    round: state.round,
    cycle,
    setterId,
    setterName: setterPlayer.name,
    setterIndex: setterIdx,
    wordIndex,
    wordsPerSetter: state.wordsPerSetter,
    envelope: remaining, // remaining secret words in this clue-giver's hand
    hiddenWord: null,
    clues: [],
    stage: 1,
    stageClues: 0,
    guesses: {},
    extrasBought: {},
    correctIds: [],
    guessRows: [],
    turnPoints: [],
    setterPoints: 0, // banked points for the current word (0 / 2 / 6 / 12)
    stageAwards: [],
    multiplier: 1,
    roundNumber: cycle,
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
      cycle,
      turnsPerPlayer: state.wordsPerSetter,
      setterId,
      setterName: setterPlayer.name,
      setterIndex: setterIdx,
      setterPosition: setterIdx + 1,
      setterCount: n,
      wordIndex,
      wordsPerSetter: state.wordsPerSetter,
      multiplier: 1,
      roundNumber: cycle,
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
  startTurnAt(state, 1, 0, now);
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
  const setter = state.players[turn.setterId];
  turn.hiddenWord = word;
  state.hiddenUsed.push(normalizeWord(word));
  const norm = normalizeWord(word);
  const idx = setter.remainingWords.findIndex((w) => normalizeWord(w) === norm);
  if (idx >= 0) setter.remainingWords.splice(idx, 1);
  setter.usedWords.push(word);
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

/** Clue stage failed (20 clues / clue timeout / host force): clue-giver loses 2, turn ends, next player in draw order sets. */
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
    const words = Array.isArray(turn.guesses[id]) ? turn.guesses[id].map(trimGuess).filter(Boolean) : [];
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

  // If ANY number of guessers guessed correctly: each right guesser gets +1, clue-giver gets 0 for this stage, and turn ends.
  if (correctIds.length > 0) {
    turn.turnPoints.push({ type: 'correct_guesses', playerIds: correctIds, pointsEach: 1 });
    finishTurn(state, now, 'guessed');
    return;
  }

  // Nobody guessed correctly: clue-giver banks +2 (stage 1), +4 extra (stage 2 → 6), +6 extra (stage 3 → 12).
  const failedStage = turn.stage;
  const added = STAGE_BONUS[failedStage];
  const bank = STAGE_BANK[failedStage];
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
        setterPoints: bank, // cumulative banked so far for this word (2, then 6)
        added, // points just added (+2, then +4)
        nextBonus: STAGE_BONUS[turn.stage], // extra points if NEXT stage goes unguessed (+4, then +6)
        stageWorth: STAGE_BANK[turn.stage], // cumulative total if NEXT stage goes unguessed (6, then 12)
        multiplier: 1,
      },
      now,
    );
    return;
  }

  finishTurn(state, now, 'exhausted');
}

function finishTurn(state, now, reason) {
  const turn = state.turn;
  const n = state.setterOrder.length;
  turn.resolvedReason = reason;

  // Turn ALWAYS rotates to the next player in draw order (#1 → #2 → … → #N, across cycles 1..K).
  const slot = nextTurnSlot(state, state.turnCycle, state.setterIndex);
  const gameOver = !slot;
  const nextSetterId = slot ? slot.setterId : null;
  const nextSetterPlayer = nextSetterId ? state.players[nextSetterId] : null;
  const nextWordIndex = nextSetterPlayer ? nextSetterPlayer.usedWords.length + 1 : null;

  const result = {
    round: state.round,
    roundNumber: turn.cycle,
    cycle: turn.cycle,
    totalRounds: state.totalRounds,
    hiddenWord: turn.hiddenWord,
    setterId: turn.setterId,
    setterName: turn.setterName,
    setterIndex: turn.setterIndex,
    setterPosition: turn.setterIndex + 1,
    setterCount: n,
    wordIndex: turn.wordIndex,
    wordsPerSetter: state.wordsPerSetter,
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
    nextSetter: nextSetterId,
    nextWordIndex,
    nextCycle: slot ? slot.cycle : null,
  };
  turn.turnResult = result;
  state.turnsLog.push(result);
  pushEvent(state, { type: 'turn_resolved', ...result }, now);

  if (gameOver) {
    state.totalRounds = state.round;
    state.nextSlot = null;
    endGame(state, now);
    return;
  }

  state.nextSlot = slot;
  state.awaitingRound = state.round + 1;
  state.totalRounds = state.round + countRemainingTurns(state, state.turnCycle, state.setterIndex);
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
  state.nextSlot = null;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;

  const n = state.order.length;
  const ranked = sortedPlayers(state);
  const points = {};
  const players = ranked.map((p, i) => {
    const rank = i + 1;
    const payout = payoutFor(rank, n);
    // Extra guesses are already paid immediately from p.score during gameplay — no double deduction.
    const delta = payout;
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
      detail: `${p.score} pts · ${p.correctGuesses} correct guess${p.correctGuesses === 1 ? '' : 'es'}${p.extrasPaid ? ` · ${p.extrasPaid} extra spent` : ''}`,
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
    subline: `Top score after ${state.round} turn${state.round === 1 ? '' : 's'} — ${top.score} pts`,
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
 * pick → auto-pick; clue → failed clue stage (−2, turn ends, next player sets);
 * guess → reveal. The result screen is host-paced: startRound / endRound
 * begins the next player's turn.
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
  const slot = state.nextSlot || nextTurnSlot(state, state.turnCycle, state.setterIndex);
  if (!slot) {
    endGame(state, now);
    return ok();
  }
  startTurnAt(state, slot.cycle, slot.setterIndex, now);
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
    if (playerId !== turn.setterId) return fail('Only the clue-giver picks the hidden word.');
    if (action.type !== 'pick_word') return fail('Pick one of your remaining secret words.');
    const word = normalizeWord(action.word);
    const found = turn.envelope.find((w) => normalizeWord(w) === word);
    if (!found) return fail('Choose one of your remaining secret words.');
    chooseWord(state, turn, found, now);
    try {
      await ctx?.similarity?.prepare?.(found);
    } catch {
      /* warm-up is best effort */
    }
    return ok();
  }

  if (state.step === 'clue') {
    if (playerId !== turn.setterId) return fail('Only the clue-giver gives clues.');
    if (action.type === 'finish_clues') {
      return fail(`Keep giving clues until a clue reaches ${THRESHOLD}%.`);
    }
    if (action.type !== 'clue') return fail('Send a clue word.');
    return await actClue(state, actor, action, now, ctx);
  }

  if (state.step === 'guess') {
    if (playerId === turn.setterId) return fail('The clue-giver does not guess their own word.');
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
    return fail(`You can buy at most ${MAX_EXTRA_PER_TURN} extra guess per stage.`);
  }
  if (actor.score < EXTRA_ANSWER_COST) {
    return fail(`You need at least ${EXTRA_ANSWER_COST} point to spend on an extra guess.`);
  }
  turn.extrasBought[actor.id] = bought + 1;
  actor.score -= EXTRA_ANSWER_COST;
  actor.extrasPaid += EXTRA_ANSWER_COST;
  return ok({ slots: 1 + bought + 1, cost: EXTRA_ANSWER_COST, score: actor.score });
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
    const clean = trimGuess(w);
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
    setterPoints: turn.setterPoints, // cumulative banked so far (2, then 6)
    added: award?.points ?? 0, // +2, then +4
    nextBonus: STAGE_BONUS[turn.stage], // +4, then +6
    stageWorth: STAGE_BANK[turn.stage], // cumulative if NEXT stage goes unguessed (6, then 12)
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
        text: `Turn ${state.round}/${Math.max(state.totalRounds, state.round)} (Cycle ${cur.cycle}/${state.wordsPerSetter}): ${cur.setterName} (#${cur.setterIndex + 1}/${state.setterOrder.length}) is picking a hidden word…`,
      });
    } else if (state.step === 'clue') {
      const last = cur.clues[cur.clues.length - 1];
      lines.push({
        tone: 'round',
        text: `Turn ${state.round} · Stage ${cur.stage}/${MAX_STAGES}: ${cur.setterName} is giving clues${last ? ` — last "${last.word}" scored ${last.score}%` : ''} (${cur.stageClues}/${MAX_CLUES_PER_STAGE} this stage, needs ${THRESHOLD}%)`,
      });
    } else if (state.step === 'guess') {
      lines.push({
        tone: 'gold',
        text: `Turn ${state.round} · Stage ${cur.stage}: guessing window open — ${Object.keys(cur.guesses).length}/${guessersOf(state).length} locked in`,
      });
    } else if (state.step === 'result') {
      lines.push({ tone: 'round', text: `Turn ${state.round} resolved — hidden word was "${cur.hiddenWord}"` });
    }
  }
  const log = state.turnsLog.slice().reverse();
  for (const t of log) {
    const names = (t.guesses || []).filter((g) => g.correct).map((g) => g.name);
    if (t.reason === 'clue_fail') {
      lines.push({
        tone: 'flame',
        text: `Turn ${t.round}: "${t.hiddenWord}" — ${t.setterName} failed to reach ${THRESHOLD}% (${t.clueFailReason || 'limit'}) and lost ${t.penalty || PENALTY} pts; next player sets`,
      });
    } else if (t.reason === 'exhausted') {
      lines.push({
        tone: 'flame',
        text: `Turn ${t.round}: nobody guessed "${t.hiddenWord}" — ${t.setterName} banked ${t.setterPoints} pts (+2 / +4 / +6)`,
      });
    } else {
      lines.push({
        tone: 'round',
        text: `Turn ${t.round}: "${t.hiddenWord}" — ${names.join(', ') || 'no one'} guessed (+1 each)${t.setterPoints ? `; ${t.setterName} kept ${t.setterPoints} pts from earlier stages` : `; ${t.setterName} got 0`}`,
      });
    }
    if (lines.length >= 7) break;
  }
  if (!lines.length) {
    lines.push({
      tone: 'round',
      text: state.round < 1 ? 'Waiting for the host to begin Turn 1.' : 'Turn in progress — clues and results appear here.',
    });
  }
  return lines;
}

function commonPublic(state) {
  const turn = state.turn;
  const step = state.step;
  const n = state.setterOrder.length;
  return {
    phase: state.ended ? 'ended' : 'playing',
    ended: state.ended,
    round: state.round,
    totalRounds: Math.max(state.totalRounds, state.round),
    cycle: turn?.cycle ?? state.turnCycle ?? 1,
    turnsPerPlayer: state.wordsPerSetter,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    step,
    stage: turn?.stage ?? 1,
    maxStages: MAX_STAGES,
    threshold: THRESHOLD,
    maxClues: MAX_CLUES_PER_STAGE,
    multiplier: 1,
    wordsPerSetter: state.wordsPerSetter,
    penalty: PENALTY,
    stageBonus: [...STAGE_BONUS],
    stageBank: [...STAGE_BANK],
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
          wordsPerSetter: state.wordsPerSetter,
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
      wordsPerSetter: state.wordsPerSetter,
      turnsPerPlayer: state.wordsPerSetter,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      durations: state.durations,
      roundMs: state.durations.pick,
      timer: state.timer,
      drawnCount: ctx.drawnCount ?? 0,
      host: {
        hint: `Everyone taps the card on their phone to draw their turn order (1–N) and receive ${state.wordsPerSetter} secret words. Players rotate #1 → #N across ${state.wordsPerSetter} cycles. Once every phone has drawn, begin Turn 1.`,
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
  const n = state.setterOrder.length;
  const waitingNames = waitingIds.map((id) => state.players[id].name);
  const bestScore = turn?.clues?.length
    ? Math.round(turn.clues.reduce((m, c) => Math.max(m, Number(c.score) || 0), 0))
    : 0;

  let hostHint = '';
  if (state.ended) {
    hostHint = 'Game over — return the room to the waiting room when ready for the next game.';
  } else if (step === 'pick') {
    hostHint = `Turn ${state.round}: ${turn?.setterName || 'Clue-giver'} (#${(turn?.setterIndex ?? 0) + 1}/${n}) is picking 1 of their ${turn?.envelope?.length ?? state.wordsPerSetter} remaining words.`;
  } else if (step === 'clue') {
    hostHint = `Stage ${turn?.stage ?? 1}/${MAX_STAGES}: ${turn?.setterName || 'Clue-giver'} must hit ${THRESHOLD}% within ${MAX_CLUES_PER_STAGE} clues or the clock (−${PENALTY} pts on fail).`;
  } else if (step === 'guess') {
    hostHint = waitingNames.length
      ? `Stage ${turn?.stage ?? 1}/${MAX_STAGES}: ${submittedCount}/${guessers.length} guesses in · waiting on ${waitingNames.join(', ')}.`
      : `Stage ${turn?.stage ?? 1}/${MAX_STAGES}: all ${guessers.length} guesses locked in — resolving.`;
  } else if (step === 'result') {
    hostHint = state.awaitingNextRound
      ? `Turn ${state.round} resolved (“${turn?.hiddenWord || ''}”) — start Turn ${state.awaitingRound ?? state.round + 1} when the room is ready.`
      : `Turn ${state.round} resolved (“${turn?.hiddenWord || ''}”).`;
  }

  const hostStats = [
    { label: 'Turn', value: `${state.round} / ${Math.max(state.totalRounds, state.round)}` },
    { label: 'Stage', value: `${turn?.stage ?? 1} / ${MAX_STAGES}` },
    {
      label: step === 'guess' ? 'Guesses in' : step === 'pick' ? 'Words left' : 'Clues (stage)',
      value:
        step === 'guess'
          ? `${submittedCount} / ${guessers.length}`
          : step === 'pick'
            ? `${turn?.envelope?.length ?? 0} / ${state.wordsPerSetter}`
            : `${stageClues} / ${MAX_CLUES_PER_STAGE}`,
    },
    { label: 'Clue-giver', value: turn ? `${turn.setterName} (#${turn.setterIndex + 1}/${n})` : '—' },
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
        sub: `${p.correctGuesses} correct${p.extrasPaid ? ` · ${p.extrasPaid} extra spent` : ''}`,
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
      wordsPerSetter: state.wordsPerSetter,
      turnsPerPlayer: state.wordsPerSetter,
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
        wordsPerSetter: state.wordsPerSetter,
        turnsPerPlayer: state.wordsPerSetter,
        dealtWords: [...actor.words],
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
    wordsPerSetter: state.wordsPerSetter,
    setterPosition: turn ? turn.setterIndex + 1 : null,
    // Pick phase (clue-giver only): remaining dealt words to choose from.
    envelope: step === 'pick' && isSetter ? turn.envelope : null,
    envelopeAll: isSetter
      ? actor.words.map((w) => ({ word: w, used: actor.usedWords.includes(w) }))
      : null,
    wordsLeftInRun: actor.remainingWords.length,
    // Clue phase (clue-giver only)
    hiddenWord: isSetter && step !== 'pick' && step !== 'idle' && turn?.hiddenWord ? turn.hiddenWord : null,
    cluesRemaining: isSetter && step === 'clue' ? MAX_CLUES_PER_STAGE - turn.stageClues : null,
    // Points context for the current word
    wordPoints: turn?.setterPoints ?? 0, // banked so far (0 / 2 / 6 / 12)
    stageBonus: turn && step !== 'result' ? STAGE_BONUS[turn.stage] : null, // +2 / +4 / +6 for current stage
    potentialPoints: turn && step !== 'result' ? STAGE_BANK[turn.stage] : null, // cumulative if current stage unguessed (2 / 6 / 12)
    nextStageTotal: turn && turn.stage < MAX_STAGES ? STAGE_BANK[turn.stage + 1] : null,
    maxWordPoints: STAGE_BANK[MAX_STAGES],
    // Guess phase
    canGuess: !ended && step === 'guess' && !isSetter && !submitted,
    submitted: step === 'guess' && !isSetter ? submitted : false,
    guessWords: step === 'guess' && !isSetter ? turn.guesses?.[playerId] || null : null,
    slots: 1 + bought,
    extrasBought: bought,
    canBuyExtra:
      !ended &&
      step === 'guess' &&
      !isSetter &&
      !submitted &&
      bought < MAX_EXTRA_PER_TURN &&
      actor.score >= EXTRA_ANSWER_COST,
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
 * - If the current clue-giver is excluded, advance cleanly to the next player
 *   in round-robin order (or end the game if <= 1 player or no turns remain).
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
    // Because player at idxInSetters was removed, the next player in order is now at idxInSetters (or wraps to 0 in next cycle).
    const prevIdx = idxInSetters - 1;
    const slot = nextTurnSlot(state, state.turnCycle, prevIdx);
    if (!slot) {
      endGame(state, now);
      return ok();
    }
    if (state.step === 'result') {
      state.setterIndex = prevIdx;
      state.nextSlot = slot;
      state.totalRounds = state.round + countRemainingTurns(state, state.turnCycle, prevIdx);
      return ok();
    }
    startTurnAt(state, slot.cycle, slot.setterIndex, now);
    return ok();
  }

  if (idxInSetters >= 0 && idxInSetters < oldSetterIndex) {
    const newIdx = oldSetterIndex - 1;
    state.setterIndex = newIdx;
    if (state.turn) state.turn.setterIndex = newIdx;
  }
  if (state.step === 'result') {
    const slot = nextTurnSlot(state, state.turnCycle, state.setterIndex);
    state.nextSlot = slot;
    state.totalRounds = state.round + countRemainingTurns(state, state.turnCycle, state.setterIndex);
    if (!slot) {
      endGame(state, now);
      return ok();
    }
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
      return { kind: 'guess', text: `spent ${EXTRA_ANSWER_COST} pt for an extra guess` };
    case 'guess': {
      const raw = Array.isArray(action.words) ? action.words : typeof action.word === 'string' ? [action.word] : [];
      const words = raw.map((w) => trimGuess(w)).filter(Boolean);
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
