// Hidden Word — rules engine (async: clues are scored by the similarity service).
// Adapted from The Devil's Plan: Dead Again (Season 3, Day 5) for 8–12 players
// on phones + a shared TV, with no eliminations: every player takes turns as
// setter and the final ranking pays out game-night points.
//
// Turn flow:
//   1. SETTER PICK (20s) — the setter gets an envelope of 5 random common
//      nouns and secretly picks the hidden word. Timeout auto-picks one.
//   2. CLUES (clueSeconds per stage, max 3 stages, max 10 clues per stage) —
//      the setter gives one-word clues; each clue is scored 0–100% by the AI
//      similarity service (ctx.similarity). Reaching the threshold (default
//      95%) ends the clue phase immediately and opens guessing. If a stage
//      runs out of clues or time without reaching the threshold, the closest
//      unused reference word is auto-revealed as the last clue.
//   3. GUESS (guessSeconds) — every non-setter submits a guess (simultaneous).
//      Each guesser may buy ONE extra answer slot for 1 point during this
//      phase. All guesses reveal at once.
//   4. SCORING — if anyone guessed correctly, each correct guesser scores
//      1 point (×2 in round 2+, i.e. after the setter order has wrapped).
//      If nobody guessed, the setter banks that stage's points: stage 1 = 1,
//      stage 2 = 2, stage 3 = 3 (×2 in round 2+). Setter keeps earlier-stage
//      points if guessed in a later stage; an unguessed word can be worth
//      1+2+3 = 6 (12 in round 2+). After stage 3 with no correct guess, the
//      next turn begins.
//   5. RESULT (REVEAL_MS) — hidden word + guesses reveal, then the next setter
//      takes over. After the final turn the game ends.
//
// Final ranking by hidden-word score (ties: more correct guesses, fewer
// extras bought, lower draw). Payout: 1st +4, 2nd +2, 3rd +1, second-last −1,
// last −2, minus 1 point per extra answer bought.
//
// All secret material (envelope, hidden word, pending guesses) lives only in
// server-side state; publicView/playerView redact it until reveal.

import { WORDS } from './words.js';

export const MIN_PLAYERS = 8;
export const MAX_PLAYERS = 12;
export const ENVELOPE_SIZE = 5;
export const MAX_STAGES = 3;
export const MAX_CLUES_PER_STAGE = 10;
export const PICK_MS = 20_000;
export const REVEAL_MS = 9_000;
export const EXTRA_ANSWER_COST = 1;
export const MAX_EXTRA_PER_TURN = 1;
export const TURN_CHOICES = Object.freeze([3, 4, 5, 6, 8, 12]);
export const THRESHOLD_CHOICES = Object.freeze([85, 90, 95, 98]);
export const CLUE_SECOND_CHOICES = Object.freeze([45, 60, 90, 120, 180]);
export const GUESS_SECOND_CHOICES = Object.freeze([30, 45, 60, 90]);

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
  tagline: 'One secret word. Clues that get hotter. How close to 95% can you get?',
  description:
    'A setter hides one secret noun and gives one-word clues. An AI rates every clue 0–100% for how close it is to the hidden word — reach the threshold and everyone races to guess. Correct guessers score; an unguessed word pays the setter stage by stage.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  playersLabel: '8–12 players',
  durationLabel: '15–25 min',
  accent: '#6a94ff',
  optionDefs: [
    {
      key: 'turns',
      label: 'Setter turns',
      type: 'select',
      default: 4,
      choices: [
        { value: 3, label: '3 turns (quick)' },
        { value: 4, label: '4 turns' },
        { value: 5, label: '5 turns' },
        { value: 6, label: '6 turns' },
        { value: 8, label: '8 turns' },
        { value: 12, label: '12 turns (full rotation)' },
      ],
    },
    {
      key: 'threshold',
      label: 'Guess threshold',
      type: 'select',
      default: 95,
      choices: [
        { value: 85, label: '85% · gentle' },
        { value: 90, label: '90% · relaxed' },
        { value: 95, label: '95% · show standard' },
        { value: 98, label: '98% · brutal' },
      ],
    },
    {
      key: 'clueSeconds',
      label: 'Clue stage timer',
      type: 'select',
      default: 90,
      choices: [
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes' },
        { value: 180, label: '3 minutes' },
      ],
    },
    {
      key: 'guessSeconds',
      label: 'Guessing timer',
      type: 'select',
      default: 45,
      choices: [
        { value: 30, label: '30 seconds' },
        { value: 45, label: '45 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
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

/** Lenient equality for guesses: exact or simple plural (s / es). */
export function wordsMatch(a, b) {
  const na = normalizeWord(a);
  const nb = normalizeWord(b);
  if (!na || !nb) return false;
  if (na === nb) return true;
  if (na + 's' === nb || nb + 's' === na) return true;
  if (na + 'es' === nb || nb + 'es' === na) return true;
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
  if (rank === 2) return POINTS_PAYOUT.second;
  if (rank === 3) return POINTS_PAYOUT.third;
  if (rank === totalPlayers) return POINTS_PAYOUT.last;
  if (rank === totalPlayers - 1) return POINTS_PAYOUT.secondLast;
  return 0;
}

/** Points multiplier for a turn: round 2+ (after the setter order wraps) doubles. */
export function multiplierForTurn(turnIndex, totalPlayers) {
  return Math.floor((turnIndex - 1) / totalPlayers) >= 1 ? 2 : 1;
}

/** Stage points a setter banks for a failed stage: 1 / 2 / 3 × multiplier. */
export function stagePoints(stage, multiplier = 1) {
  return stage * multiplier;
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
    if (p.type === 'setter_stage' && p.playerId === playerId) pts += p.points;
  }
  return pts;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS || n > MAX_PLAYERS) {
    throw new Error(`Player count must be between ${MIN_PLAYERS} and ${MAX_PLAYERS}.`);
  }
  const turns = TURN_CHOICES.includes(Number(options.turns)) ? Number(options.turns) : 4;
  const threshold = THRESHOLD_CHOICES.includes(Number(options.threshold)) ? Number(options.threshold) : 95;
  const clueSeconds = CLUE_SECOND_CHOICES.includes(Number(options.clueSeconds)) ? Number(options.clueSeconds) : 90;
  const guessSeconds = GUESS_SECOND_CHOICES.includes(Number(options.guessSeconds)) ? Number(options.guessSeconds) : 45;
  const draws = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );
  const bank = shuffle([...new Set(WORDS.map(normalizeWord).filter(Boolean))], rng);
  const seed = Math.floor(rng() * 0xffffffff) >>> 0;

  const state = {
    gameId: 'hidden-word',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0,
    totalRounds: turns,
    step: 'idle', // idle | pick | clue | guess | result | ended
    stage: 1,
    roundMs: 0,
    durations: {
      pick: PICK_MS,
      clue: clueSeconds * 1000,
      guess: guessSeconds * 1000,
      result: REVEAL_MS,
    },
    timer: { endsAt: null, remainingMs: null, paused: false },
    options: { turns, threshold, clueSeconds, guessSeconds },
    scorer: options.scorerInfo || null,
    order: [],
    players: {},
    setterOrder: [],
    bank,
    bankCursor: 0,
    hiddenUsed: [],
    turn: null,
    turnsLog: [],
    events: [],
    seq: 0,
    rngState: seed,
    awaitingNextRound: false,
    awaitingRound: null,
    result: null,
  };

  players.forEach((pl, i) => {
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      draw: draws[i], // 1..N = setter position in round 1 (secret until drawn)
      score: 0,
      correctGuesses: 0,
      extrasPaid: 0,
    };
    state.order.push(pl.id);
  });
  // Setter order follows the draws: draw 1 sets turn 1, draw 2 turn 2, etc.
  state.setterOrder = state.order.slice().sort((a, b) => state.players[a].draw - state.players[b].draw);

  return state;
}

// ---------------------------------------------------------------------------
// Turn lifecycle
// ---------------------------------------------------------------------------

function drawEnvelope(state) {
  const used = new Set(state.hiddenUsed);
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
  return picked;
}

function startTurn(state, turnNo, now) {
  const n = state.order.length;
  const setterId = state.setterOrder[(turnNo - 1) % n];
  const roundNumber = Math.floor((turnNo - 1) / n) + 1;
  const multiplier = multiplierForTurn(turnNo, n);
  const envelope = drawEnvelope(state);
  state.round = turnNo;
  state.stage = 1;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.turn = {
    index: turnNo,
    setterId,
    setterName: state.players[setterId].name,
    envelope,
    hiddenWord: null,
    clues: [],
    stage: 1,
    stageClues: 0,
    guesses: {},
    extrasBought: {},
    correctIds: [],
    guessRows: [],
    turnPoints: [],
    setterPoints: 0,
    stageAwards: [],
    multiplier,
    roundNumber,
    turnResult: null,
    resolvedReason: null,
  };
  setStep(state, 'pick', state.durations.pick, now);
  pushEvent(
    state,
    {
      type: 'turn_started',
      round: turnNo,
      totalRounds: state.totalRounds,
      setterId,
      setterName: state.players[setterId].name,
      multiplier,
      roundNumber,
    },
    now,
  );
}

export function beginRound1(state, now = Date.now()) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.round !== 0) throw new Error('Turn 1 has already begun.');
  state.startedAt = now;
  startTurn(state, 1, now);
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
      multiplier: turn.multiplier,
    },
    now,
  );
}

function chooseWord(state, turn, word, now) {
  turn.hiddenWord = word;
  state.hiddenUsed.push(normalizeWord(word));
  turn.stage = 1;
  state.stage = 1;
  enterClueStep(state, now);
}

function autoChooseWord(state, turn) {
  const idx = Math.min(turn.envelope.length - 1, Math.floor(nextRandom(state) * turn.envelope.length));
  return turn.envelope[Math.max(0, idx)] || turn.envelope[0];
}

async function finalizeClues(state, now, ctx, reason) {
  const turn = state.turn;
  const stageClues = turn.clues.filter((c) => c.stage === turn.stage);
  const last = stageClues[stageClues.length - 1] || null;
  const thresholdMet = !!last && !last.auto && last.score >= state.options.threshold;

  if (!thresholdMet) {
    // Auto-reveal the closest unused reference word as an extra clue.
    const sim = ctx?.similarity;
    let close = null;
    if (sim && typeof sim.closest === 'function') {
      try {
        const exclude = [...turn.clues.map((c) => normalizeWord(c.word)), normalizeWord(turn.hiddenWord)];
        close = await sim.closest(turn.hiddenWord, exclude);
      } catch {
        close = null;
      }
    }
    if (close && close.word) {
      const cw = displayWord(close.word);
      const cnorm = normalizeWord(cw);
      const alreadyUsed = turn.clues.some((c) => normalizeWord(c.word) === cnorm);
      if (cw && cnorm && !alreadyUsed && !wordsMatch(cnorm, turn.hiddenWord) && validClueShape(cw)) {
        const clue = {
          id: ++state.seq,
          word: cw,
          score: clampScore(close.score),
          stage: turn.stage,
          auto: true,
          at: now,
        };
        turn.clues.push(clue);
        pushEvent(
          state,
          {
            type: 'clue_scored',
            round: state.round,
            stage: turn.stage,
            word: clue.word,
            score: clue.score,
            auto: true,
            clueIndex: turn.clues.length,
            threshold: state.options.threshold,
            autoReason: reason === 'timeout' ? 'timeout' : reason === 'finish' ? 'finish' : 'limit',
          },
          now,
        );
      }
    }
  }

  turn.guesses = {};
  turn.guessRows = [];
  setStep(state, 'guess', state.durations.guess, now);
  pushEvent(
    state,
    {
      type: 'guess_started',
      round: state.round,
      stage: turn.stage,
      thresholdMet,
      clues: turn.clues.length,
      threshold: state.options.threshold,
    },
    now,
  );
}

async function resolveGuesses(state, now) {
  const turn = state.turn;
  const mult = turn.multiplier;
  const guessers = guessersOf(state);
  const rows = [];
  const correctIds = [];
  for (const id of guessers) {
    const words = Array.isArray(turn.guesses[id]) ? turn.guesses[id] : [];
    const correct = words.some((w) => wordsMatch(w, turn.hiddenWord));
    const pts = correct ? 1 * mult : 0;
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
    turn.turnPoints.push({ type: 'correct_guesses', playerIds: correctIds, pointsEach: 1 * mult });
    finishTurn(state, now, 'guessed');
    return;
  }

  // Nobody guessed: the setter banks this stage's points.
  const stagePts = stagePoints(turn.stage, mult);
  state.players[turn.setterId].score += stagePts;
  turn.setterPoints += stagePts;
  turn.turnPoints.push({ type: 'setter_stage', stage: turn.stage, playerId: turn.setterId, points: stagePts });
  turn.stageAwards.push({ stage: turn.stage, points: stagePts });

  if (turn.stage < MAX_STAGES) {
    const prevStage = turn.stage;
    turn.stage += 1;
    state.stage = turn.stage;
    turn.stageClues = 0;
    turn.guesses = {};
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
        setterPoints: stagePts,
        multiplier: mult,
        stageWorth: stagePoints(turn.stage, mult),
      },
      now,
    );
    return;
  }

  finishTurn(state, now, 'exhausted');
}

function finishTurn(state, now, reason) {
  const turn = state.turn;
  turn.resolvedReason = reason;
  const result = {
    round: state.round,
    roundNumber: turn.roundNumber,
    totalRounds: state.totalRounds,
    hiddenWord: turn.hiddenWord,
    setterId: turn.setterId,
    setterName: turn.setterName,
    stage: turn.stage,
    multiplier: turn.multiplier,
    reason,
    correctIds: turn.correctIds.slice(),
    guesses: turn.guessRows.map((g) => ({ ...g })),
    setterPoints: turn.setterPoints,
    stageAwards: turn.stageAwards.map((a) => ({ ...a })),
    points: turn.turnPoints.map((p) => ({ ...p })),
    clues: turn.clues.map((c) => ({ word: c.word, score: c.score, stage: c.stage, auto: !!c.auto })),
  };
  turn.turnResult = result;
  state.turnsLog.push(result);
  pushEvent(state, { type: 'turn_resolved', ...result }, now);

  if (state.round >= state.totalRounds) {
    // Final turn: the game ends as soon as the guesses resolve.
    endGame(state, now);
    return;
  }

  // Show the turn reveal and wait for the host to start the next turn.
  state.step = 'result';
  state.roundMs = 0;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.awaitingNextRound = true;
  state.awaitingRound = state.round + 1;
}

function endGame(state, now) {
  if (state.ended) return;
  state.ended = true;
  state.endedAt = now;
  state.step = 'ended';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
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
    subline: `Top score after ${state.totalRounds} turn${state.totalRounds === 1 ? '' : 's'} — ${top.score} pts`,
    reason: 'highest_score',
    round: state.round,
    totalRounds: state.totalRounds,
    points,
    players,
  };

  pushEvent(state, { type: 'game_over', round: state.round, winnerId: top.id, winnerName: top.name }, now);
}

/**
 * Force the current step to resolve early (timer expiry or host "next step").
 * pick → auto-pick; clue → open guessing; guess → reveal.
 * The result screen is host-paced: startRound / endRound begins the next turn.
 */
async function forceStep(state, now, ctx) {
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
    await finalizeClues(state, now, ctx, 'timeout');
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
  await forceStep(state, now, ctx);
}

export async function handleHostAction(state, action, now = Date.now(), ctx = {}) {
  const type = action?.type;
  if (type === 'startRound') {
    if (state.ended) return fail('The game has ended.');
    if (state.step !== 'result' || !state.awaitingNextRound) return fail('There is no turn waiting to start.');
    startTurn(state, state.awaitingRound, now);
    return ok();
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
      startTurn(state, state.awaitingRound, now);
      return ok();
    }
    await forceStep(state, now, ctx);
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
    if (action.type !== 'pick_word') return fail('Pick one of your five envelope words.');
    const word = normalizeWord(action.word);
    const found = turn.envelope.find((w) => normalizeWord(w) === word);
    if (!found) return fail('Choose one of the words in your envelope.');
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
      await finalizeClues(state, now, ctx, 'finish');
      return ok();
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
  if (norm.split(' ').some((tok) => wordsMatch(tok, turn.hiddenWord))) {
    return fail("Your clue can't contain the hidden word.");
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
      threshold: state.options.threshold,
    },
    now,
  );

  if (score >= state.options.threshold) {
    await finalizeClues(state, now, ctx, 'threshold');
  } else if (turn.stageClues >= MAX_CLUES_PER_STAGE) {
    await finalizeClues(state, now, ctx, 'limit');
  }
  return ok({ score });
}

function actBuyExtra(state, actor) {
  const turn = state.turn;
  if (turn.guesses[actor.id]) return fail('You already locked in your guess.');
  const bought = turn.extrasBought[actor.id] || 0;
  if (bought >= MAX_EXTRA_PER_TURN) {
    return fail(`You can buy at most ${MAX_EXTRA_PER_TURN} extra answer${MAX_EXTRA_PER_TURN === 1 ? '' : 's'} per turn.`);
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
  return {
    stage: turn.stage,
    prevStage,
    setterId: turn.setterId,
    setterName: turn.setterName,
    setterPoints: stagePoints(prevStage, turn.multiplier),
    stageWorth: stagePoints(turn.stage, turn.multiplier),
    multiplier: turn.multiplier,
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
      lines.push({ tone: 'round', text: `Turn ${state.round}/${state.totalRounds}: ${cur.setterName} is picking a hidden word…` });
    } else if (state.step === 'clue') {
      const last = cur.clues[cur.clues.length - 1];
      lines.push({
        tone: 'round',
        text: `Turn ${state.round} · Stage ${cur.stage}/${MAX_STAGES}: ${cur.setterName} is giving clues${last ? ` — last "${last.word}" scored ${last.score}%` : ''}`,
      });
    } else if (state.step === 'guess') {
      lines.push({
        tone: 'gold',
        text: `Turn ${state.round} · Stage ${cur.stage}: guessing open — ${Object.keys(cur.guesses).length}/${guessersOf(state).length} locked in`,
      });
    } else if (state.step === 'result') {
      lines.push({ tone: 'round', text: `Turn ${state.round} resolved — hidden word was "${cur.hiddenWord}"` });
    }
  }
  const log = state.turnsLog.slice().reverse();
  for (const t of log) {
    const names = (t.guesses || []).filter((g) => g.correct).map((g) => g.name);
    if (t.reason === 'exhausted') {
      lines.push({
        tone: 'flame',
        text: `Turn ${t.round}: nobody guessed "${t.hiddenWord}" — ${t.setterName} banked +${t.setterPoints}`,
      });
    } else {
      lines.push({
        tone: 'round',
        text: `Turn ${t.round}: "${t.hiddenWord}" — ${names.join(', ') || 'no one'} guessed (+${t.multiplier} each)${t.setterPoints ? `; ${t.setterName} also banked +${t.setterPoints}` : ''}`,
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
  return {
    phase: state.ended ? 'ended' : 'playing',
    ended: state.ended,
    round: state.round,
    totalRounds: state.totalRounds,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    step,
    stage: turn?.stage ?? 1,
    maxStages: MAX_STAGES,
    threshold: state.options.threshold,
    maxClues: MAX_CLUES_PER_STAGE,
    multiplier: turn?.multiplier ?? 1,
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    setter: turn ? { id: turn.setterId, name: turn.setterName } : null,
    clues: publicClues(turn),
    stageClues: turn ? turn.stageClues : 0,
    clueLimit: MAX_CLUES_PER_STAGE,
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
      durations: state.durations,
      roundMs: state.durations.pick,
      timer: state.timer,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      host: {
        hint: 'Everyone taps the card on their phone to draw their setter position (1–N). Once every phone has drawn, begin Turn 1.',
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

  return {
    ...commonPublic(state),
    guessers: guessers.length,
    submittedCount,
    lockedNames: step === 'guess' ? lockedIds.map((id) => state.players[id].name) : [],
    waitingNames: step === 'guess' ? waitingIds.map((id) => state.players[id].name) : [],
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
      stats: [
        { label: 'Turn', value: `${state.round} / ${state.totalRounds}` },
        { label: 'Stage', value: `${turn?.stage ?? 1} / ${MAX_STAGES}` },
        {
          label: step === 'guess' ? 'Guesses in' : step === 'pick' ? 'Envelope' : 'Clues (stage)',
          value: step === 'guess' ? `${submittedCount} / ${guessers.length}` : step === 'pick' ? '5 words' : `${stageClues} / ${MAX_CLUES_PER_STAGE}`,
        },
        { label: 'Setter', value: turn?.setterName ?? '—' },
      ],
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
      durations: state.durations,
      roundMs: state.durations.pick,
      timer: state.timer,
      drawn: !!ctx.drawn,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      you: null,
    };
    if (ctx.drawn) {
      view.you = {
        id: actor.id,
        name: actor.name,
        draw: actor.draw,
        setterPosition: actor.draw,
        willSet: actor.draw <= state.totalRounds,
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
    // Pick phase (setter only)
    envelope: step === 'pick' && isSetter ? turn.envelope : null,
    // Clue phase (setter only)
    hiddenWord: isSetter && step !== 'pick' && step !== 'idle' && turn?.hiddenWord ? turn.hiddenWord : null,
    cluesRemaining: isSetter && step === 'clue' ? MAX_CLUES_PER_STAGE - turn.stageClues : null,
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
      return { kind: 'clue', text: `finished giving clues (stage ${turn?.stage ?? '?'})` };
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
  describePlayerAction,
  isEnded,
  publicView,
  playerView,
};
