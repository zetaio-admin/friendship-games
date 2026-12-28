// Russian Roulette — pure rules engine (no I/O, deterministic given inputs).
// Designed for 6+ players on phones + a shared TV screen (no upper limit).
//
// Core loop:
//   1. DEALING: each player privately draws a seat number 1..N (sets clockwise
//      seating order around the table and final tiebreak).
//   2. ROUND START: a fresh revolver cylinder is loaded with `alive.length`
//      chambers and `bulletCountFor(alive.length)` live rounds (~33%), shuffled
//      secretly server-side. Starting seat rotates clockwise each round so
//      Seat #1 does not always shoot first.
//   3. TURN (current alive actor):
//      - pull: fire the current chamber. Blank → survive (+1 Nerve Point),
//        pass clockwise. Live → BANG! Immediate elimination.
//      - peek (1×/game, Tactical mode): privately inspect the current chamber
//        ('live' | 'blank'). Emits only a faint anonymous public event.
//      - spin (1×/game, Tactical mode): shuffle all remaining unfired chambers
//        in place. Clears any active peek; does not end the turn.
//      - pass (1×/game, Tactical mode): hand the loaded revolver immediately
//        to the next alive player clockwise without firing.
//   4. ROUND END / GAME END:
//      - If <= 1 alive player remains after any shot → game ends immediately.
//      - Else if all live bullets in this round's cylinder have been fired
//        (or all chambers fired) → round ends (`step: 'round_end'`,
//        `awaitingNextRound: true`) and waits for the Host to start the next
//        round.
//   5. RANKING & PAYOUT:
//      - Alive survivor(s) 1st, then eliminated players in reverse elimination
//        order → Nerve Points descending → lower seat number ascending.
//      - Game-night payout: 1st +4, 2nd +2, 3rd +1, second-last −1, last −2.

export const MIN_PLAYERS = 6;
export const MAX_PLAYERS = Infinity;

export const TURN_SECONDS_CHOICES = Object.freeze([15, 25, 35, 45]);
export const TACTICS_CHOICES = Object.freeze([0, 1]);

export const DEFAULTS = Object.freeze({
  turnSeconds: 25,
  tactics: 1,
});

export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

/** Live bullet scaling (~33% of active players, always >= 1). */
export function bulletCountFor(playerCount) {
  const n = Number(playerCount);
  if (!Number.isFinite(n) || n <= 0) return 1;
  return Math.max(1, Math.round(n / 3));
}

export function payoutFor(rank, totalPlayers) {
  if (rank === 1) return POINTS_PAYOUT.first;
  if (totalPlayers <= 1) return 0;
  if (rank === totalPlayers) return POINTS_PAYOUT.last;
  if (rank === 2) return POINTS_PAYOUT.second;
  if (totalPlayers >= 5 && rank === totalPlayers - 1) return POINTS_PAYOUT.secondLast;
  if (rank === 3) return POINTS_PAYOUT.third;
  return 0;
}

const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = (error) => ({ ok: false, error });

export const meta = {
  id: 'russian-roulette',
  title: 'Russian Roulette',
  tagline: 'One cylinder. Live rounds inside. Pull, peek, spin, or pass.',
  description:
    'A high-tension elimination table for 6+ players. Each round loads a revolver cylinder with one chamber per survivor and ~33% live rounds. Survive blank pulls for Nerve Points, spend your once-per-game Peek, Spin, and Pass tokens wisely, and be the last player standing.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '6+ players',
  durationLabel: '10–25 min',
  accent: '#E03C31',
  tournament: {
    idealBatchSize: 8,
    maxBatchSize: 10,
    minBatchSize: 6,
  },
  optionDefs: [
    {
      key: 'turnSeconds',
      label: 'Turn timer',
      type: 'select',
      default: DEFAULTS.turnSeconds,
      choices: [
        { value: 15, label: '15 seconds (blitz)' },
        { value: 25, label: '25 seconds (standard)' },
        { value: 35, label: '35 seconds' },
        { value: 45, label: '45 seconds (tactical)' },
      ],
    },
    {
      key: 'tactics',
      label: 'Mode',
      type: 'select',
      default: DEFAULTS.tactics,
      choices: [
        { value: 1, label: 'Tactical (1× Peek, 1× Pass, 1× Spin)' },
        { value: 0, label: 'Classic (Pull only)' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Deterministic PRNG & Helpers (JSON-serializable state)
// ---------------------------------------------------------------------------

function normalizeOptions(options = {}) {
  const pick = (value, choices, fallback) => {
    const n = Number(value);
    return choices.includes(n) ? n : fallback;
  };
  const turnSeconds = pick(options.turnSeconds, TURN_SECONDS_CHOICES, DEFAULTS.turnSeconds);
  const tactics = pick(options.tactics, TACTICS_CHOICES, DEFAULTS.tactics);
  return {
    turnSeconds,
    turnMs: turnSeconds * 1000,
    tactics,
  };
}

function nextRandom(state, explicitRng) {
  if (typeof explicitRng === 'function') return explicitRng();
  // Mulberry32 step persisted as a plain 32-bit unsigned integer on state.
  let t = (state.rngSeed = ((state.rngSeed >>> 0) + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

function shuffle(arr, rng = Math.random) {
  const a = [...arr];
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

function pushEvent(state, ev, ts = Date.now()) {
  const e = { id: ++state.seq, ts, ...ev };
  state.events.push(e);
  if (state.events.length > 320) state.events.splice(0, state.events.length - 320);
  return e;
}

function allPlayers(state) {
  return state.order.map((id) => state.players[id]).filter(Boolean);
}

function activePlayers(state) {
  return allPlayers(state).filter((p) => !p.excluded);
}

function alivePlayers(state) {
  return allPlayers(state).filter((p) => p.alive && !p.excluded);
}

function nextAliveAfter(state, fromId) {
  const alive = alivePlayers(state);
  if (!alive.length) return null;
  const from = state.players?.[fromId];
  if (!from) return alive[0];
  const higher = alive.find((p) => p.number > from.number);
  return higher || alive[0];
}

function countRemainingBullets(state) {
  if (!Array.isArray(state.cylinder)) return 0;
  let count = 0;
  for (let i = state.chamberIndex; i < state.cylinder.length; i++) {
    if (state.cylinder[i] === 'live') count += 1;
  }
  return count;
}

function remainingChambersCount(state) {
  if (!Array.isArray(state.cylinder)) return 0;
  return Math.max(0, state.cylinder.length - state.chamberIndex);
}

function oddsPercentOf(remainingBullets, remainingChambers) {
  if (!remainingChambers || remainingChambers <= 0) return 0;
  return Math.round((remainingBullets / remainingChambers) * 100);
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Player count must be at least ${MIN_PLAYERS}.`);
  }
  const opts = normalizeOptions(options);
  const seatNumbers = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );
  const rngSeed = Math.floor((typeof rng === 'function' ? rng() : Math.random()) * 0xffffffff) >>> 0;

  const state = {
    gameId: 'russian-roulette',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0,
    step: 'idle', // idle | turn | round_end | ended
    roundMs: opts.turnMs,
    rngSeed,
    options: {
      turnSeconds: opts.turnSeconds,
      turnMs: opts.turnMs,
      tactics: opts.tactics,
    },
    durations: { turn: opts.turnMs },
    timer: { endsAt: null, remainingMs: null, paused: false },
    order: [],
    players: {},
    cylinder: [],
    cylinderFired: [],
    cylinderShots: [],
    chamberIndex: 0,
    bulletsLoaded: 0,
    bulletsFired: 0,
    lastRoundStarterNumber: null,
    currentPlayerId: null,
    turnSeq: 0,
    turnPeek: null,
    turnPeeked: false,
    eliminatedSeq: 0,
    roundDeaths: [],
    lastRoundSummary: null,
    rounds: [],
    events: [],
    seq: 0,
    awaitingNextRound: false,
    awaitingRound: null,
    result: null,
  };

  players.forEach((pl, i) => {
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      number: seatNumbers[i],
      alive: true,
      excluded: false,
      deathRound: null,
      eliminatedOrder: null,
      nerve: 0,
      blanksSurvived: 0,
      shotsTaken: 0,
      usedPeek: false,
      usedSpin: false,
      usedPass: false,
    };
  });

  // Sort seating order clockwise by drawn seat number (1..N).
  state.order = Object.values(state.players)
    .sort((a, b) => a.number - b.number)
    .map((p) => p.id);

  return state;
}

// ---------------------------------------------------------------------------
// Round & Turn Lifecycle
// ---------------------------------------------------------------------------

function startRound(state, roundNum, now, explicitRng) {
  const alive = alivePlayers(state);
  if (alive.length <= 1) {
    endGame(state, now);
    return;
  }

  const chambers = alive.length;
  const bullets = Math.min(chambers - 1, bulletCountFor(chambers));
  const raw = [
    ...Array(bullets).fill('live'),
    ...Array(chambers - bullets).fill('blank'),
  ];
  const cylinder = shuffle(raw, () => nextRandom(state, explicitRng));

  // Rotate starting seat clockwise each new round so Seat #1 doesn't always go first.
  let starter;
  if (roundNum === 1 || state.lastRoundStarterNumber == null) {
    starter = alive[0];
  } else {
    starter = alive.find((p) => p.number > state.lastRoundStarterNumber) || alive[0];
  }
  state.lastRoundStarterNumber = starter.number;

  state.round = roundNum;
  state.step = 'turn';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.cylinder = cylinder;
  state.cylinderFired = Array(chambers).fill(null);
  state.cylinderShots = Array(chambers).fill(null);
  state.chamberIndex = 0;
  state.bulletsLoaded = bullets;
  state.bulletsFired = 0;
  state.roundDeaths = [];
  state.currentPlayerId = starter.id;
  state.turnSeq = (state.turnSeq || 0) + 1;
  state.turnPeek = null;
  state.turnPeeked = false;
  state.roundMs = state.options.turnMs;
  state.timer = {
    endsAt: now + state.options.turnMs,
    remainingMs: null,
    paused: false,
  };

  pushEvent(
    state,
    {
      type: 'round_started',
      round: roundNum,
      chambers,
      bullets,
      aliveCount: alive.length,
      starterId: starter.id,
      starterName: starter.name,
      starterNumber: starter.number,
      oddsPercent: oddsPercentOf(bullets, chambers),
    },
    now,
  );
}

export function beginRound1(state, now = Date.now(), explicitRng) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.round !== 0) throw new Error('Round 1 has already begun.');
  state.startedAt = now;
  startRound(state, 1, now, explicitRng);
}

function advanceTurn(state, fromId, now) {
  const next = nextAliveAfter(state, fromId);
  if (!next) {
    endGame(state, now);
    return;
  }
  state.currentPlayerId = next.id;
  state.turnSeq = (state.turnSeq || 0) + 1;
  state.turnPeek = null;
  state.turnPeeked = false;
  state.roundMs = state.options.turnMs;
  state.timer = {
    endsAt: now + state.options.turnMs,
    remainingMs: null,
    paused: false,
  };
}

function finishRound(state, now) {
  const alive = alivePlayers(state);
  if (alive.length <= 1) {
    endGame(state, now);
    return;
  }

  state.step = 'round_end';
  state.awaitingNextRound = true;
  state.awaitingRound = state.round + 1;
  state.currentPlayerId = null;
  state.turnPeek = null;
  state.turnPeeked = false;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;

  const summary = {
    round: state.round,
    chambersTotal: state.cylinder.length,
    chambersFired: state.chamberIndex,
    bulletsLoaded: state.bulletsLoaded,
    bulletsFired: state.bulletsFired,
    eliminated: state.roundDeaths.map((d) => ({ ...d })),
    survivors: alive.length,
    nextRound: state.round + 1,
    nextBullets: bulletCountFor(alive.length),
  };
  state.lastRoundSummary = summary;
  state.rounds.push(summary);

  pushEvent(state, { type: 'round_ended', ...summary }, now);
}

function executePull(state, actor, now, { auto = false } = {}) {
  const idx = state.chamberIndex;
  const outcome = state.cylinder[idx];
  state.cylinderFired[idx] = outcome;
  state.cylinderShots[idx] = {
    index: idx,
    outcome,
    playerId: actor.id,
    playerName: actor.name,
    number: actor.number,
    auto: !!auto,
  };
  state.chamberIndex = idx + 1;
  state.turnPeek = null;
  state.turnPeeked = false;
  actor.shotsTaken += 1;

  if (outcome === 'blank') {
    actor.nerve += 1;
    actor.blanksSurvived += 1;
    const remChambers = remainingChambersCount(state);
    const remBullets = countRemainingBullets(state);

    pushEvent(
      state,
      {
        type: 'shot_blank',
        round: state.round,
        chamberIndex: idx,
        totalChambers: state.cylinder.length,
        remainingChambers: remChambers,
        remainingBullets: remBullets,
        oddsPercent: oddsPercentOf(remBullets, remChambers),
        actorId: actor.id,
        actorName: actor.name,
        actorNumber: actor.number,
        nerve: actor.nerve,
        auto: !!auto,
      },
      now,
    );

    if (remBullets <= 0 || state.chamberIndex >= state.cylinder.length) {
      finishRound(state, now);
    } else {
      advanceTurn(state, actor.id, now);
    }

    return ok({ outcome: 'blank', chamberIndex: idx, alive: true, nerve: actor.nerve, auto: !!auto });
  }

  // LIVE ROUND — BANG!
  actor.alive = false;
  actor.deathRound = state.round;
  actor.eliminatedOrder = ++state.eliminatedSeq;
  state.bulletsFired += 1;
  state.roundDeaths.push({ id: actor.id, name: actor.name, number: actor.number });

  const aliveAfter = alivePlayers(state);
  const remChambers = remainingChambersCount(state);
  const remBullets = countRemainingBullets(state);

  pushEvent(
    state,
    {
      type: 'shot_live',
      round: state.round,
      chamberIndex: idx,
      totalChambers: state.cylinder.length,
      remainingChambers: remChambers,
      remainingBullets: remBullets,
      oddsPercent: oddsPercentOf(remBullets, remChambers),
      actorId: actor.id,
      actorName: actor.name,
      actorNumber: actor.number,
      aliveRemaining: aliveAfter.length,
      auto: !!auto,
    },
    now,
  );

  if (aliveAfter.length <= 1) {
    endGame(state, now);
  } else if (remBullets <= 0 || state.chamberIndex >= state.cylinder.length) {
    finishRound(state, now);
  } else {
    advanceTurn(state, actor.id, now);
  }

  return ok({ outcome: 'live', chamberIndex: idx, alive: false, nerve: actor.nerve, auto: !!auto });
}

// ---------------------------------------------------------------------------
// Scoring & Final Result
// ---------------------------------------------------------------------------

function comparePlayersForRank(a, b) {
  // 1. Alive survivors beat eliminated players.
  if (a.alive !== b.alive) return a.alive ? -1 : 1;
  // 2. Eliminated players ranked in reverse elimination order (later death = higher rank).
  if (!a.alive && !b.alive) {
    const oa = a.eliminatedOrder ?? 0;
    const ob = b.eliminatedOrder ?? 0;
    if (ob !== oa) return ob - oa;
  }
  // 3. Tiebreak: Nerve points descending.
  if (b.nerve !== a.nerve) return b.nerve - a.nerve;
  // 4. Final tiebreak: lower seat draw ascending.
  return a.number - b.number;
}

export function computeResult(state) {
  const nonExcluded = activePlayers(state).sort(comparePlayersForRank);
  const excluded = allPlayers(state)
    .filter((p) => p.excluded)
    .sort((a, b) => a.number - b.number);

  const n = nonExcluded.length;
  const points = {};
  const players = [];

  nonExcluded.forEach((p, idx) => {
    const rank = idx + 1;
    const pts = payoutFor(rank, n);
    points[p.id] = pts;
    const nerveTxt = `${p.nerve} nerve`;
    const statusTxt = p.alive
      ? `Last standing · ${nerveTxt}`
      : `Eliminated Rd ${p.deathRound ?? '—'} · ${nerveTxt}`;
    players.push({
      id: p.id,
      name: p.name,
      number: p.number,
      alive: p.alive,
      excluded: false,
      deathRound: p.deathRound,
      eliminatedOrder: p.eliminatedOrder,
      nerve: p.nerve,
      rank,
      score: p.nerve,
      points: pts,
      detail: statusTxt,
      team: rank === 1 ? 'champion' : null,
    });
  });

  excluded.forEach((p, idx) => {
    points[p.id] = 0;
    players.push({
      id: p.id,
      name: p.name,
      number: p.number,
      alive: false,
      excluded: true,
      deathRound: p.deathRound,
      eliminatedOrder: p.eliminatedOrder,
      nerve: p.nerve,
      rank: n + idx + 1,
      score: p.nerve,
      points: 0,
      detail: 'Removed from game',
      team: null,
    });
  });

  const top = players[0] || { id: null, name: 'Nobody', number: 0, nerve: 0, alive: false };
  const reason = top.alive ? 'last_standing' : 'highest_nerve';

  return {
    winner: 'champion',
    winnerId: top.id,
    winnerName: top.name,
    winnerLabel: `${top.name} wins Russian Roulette`,
    headline: `${top.name.toUpperCase()} SURVIVES`,
    subline: top.alive
      ? `Last player standing after ${state.round} round${state.round === 1 ? '' : 's'} · ${top.nerve} Nerve Point${top.nerve === 1 ? '' : 's'}`
      : `Top survivor after ${state.round} round${state.round === 1 ? '' : 's'}`,
    reason,
    round: state.round,
    totalRounds: state.round,
    players,
    points,
  };
}

function endGame(state, now) {
  if (state.ended) return;
  state.ended = true;
  state.endedAt = now;
  state.step = 'ended';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.currentPlayerId = null;
  state.turnPeek = null;
  state.turnPeeked = false;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;

  state.result = computeResult(state);

  pushEvent(
    state,
    {
      type: 'game_over',
      round: state.round,
      winnerId: state.result.winnerId,
      winnerName: state.result.winnerName,
      nerve: state.result.players[0]?.nerve ?? 0,
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Timers & Host Actions
// ---------------------------------------------------------------------------

export function onTimer(state, now = Date.now()) {
  if (state.ended) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;
  if (state.step === 'turn') {
    const actor = state.players?.[state.currentPlayerId];
    if (actor && actor.alive && !actor.excluded) {
      executePull(state, actor, now, { auto: true });
    }
  }
}

export function handleHostAction(state, action, now = Date.now(), ctx = {}) {
  const type = action?.type;
  if (type === 'startRound') {
    if (state.ended) return fail('The game has ended.');
    if (state.step !== 'round_end' || !state.awaitingNextRound) {
      return fail('There is no round waiting to start.');
    }
    startRound(state, state.round + 1, now, ctx?.rng);
    return ok();
  }
  if (type === 'pause' || type === 'resume') {
    if (state.ended) return fail('The game has ended.');
    if (state.round < 1 || state.step === 'idle') return fail('The game has not started yet.');
    if (state.awaitingNextRound) return fail('Waiting for the host to start the next round.');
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
    if (state.step === 'turn') {
      const actor = state.players?.[state.currentPlayerId];
      if (!actor || !actor.alive || actor.excluded) return fail('No active shooter.');
      return executePull(state, actor, now, { auto: true });
    }
    if (state.step === 'round_end' || state.awaitingNextRound) {
      startRound(state, state.round + 1, now, ctx?.rng);
      return ok();
    }
    return fail('The game has not started yet.');
  }
  return fail('Unknown host action.');
}

// ---------------------------------------------------------------------------
// Player Actions
// ---------------------------------------------------------------------------

export function handleAction(state, playerId, action, now = Date.now(), ctx = {}) {
  if (!action || typeof action !== 'object') return fail('Invalid action.');
  if (state.ended) return fail('The game has ended.');
  const actor = state.players?.[playerId];
  if (!actor || actor.excluded) return fail('Unknown player.');
  if (state.step === 'idle') return fail('Wait for Round 1 to start.');
  if (state.step === 'round_end') return fail('Round complete — wait for the host to load the next round.');
  if (state.step !== 'turn') return fail('It is not a turn right now.');
  if (state.timer?.paused) return fail('The clock is paused.');
  if (!actor.alive) return fail('You have been eliminated.');
  if (state.currentPlayerId !== playerId) return fail('It is not your turn.');

  const type = action.type;

  if (type === 'pull') {
    return executePull(state, actor, now, { auto: false });
  }

  if (type === 'peek') {
    if (state.options.tactics !== 1) return fail('Tactical actions are disabled in Classic mode.');
    if (actor.usedPeek) return fail('You already used your Peek token this game.');
    if (state.turnPeeked) return fail('You already peeked this turn.');
    actor.usedPeek = true;
    state.turnPeeked = true;
    const chamber = state.cylinder[state.chamberIndex];
    state.turnPeek = {
      playerId: actor.id,
      chamber,
      chamberIndex: state.chamberIndex,
    };
    pushEvent(
      state,
      {
        type: 'secret_action',
        round: state.round,
        text: 'Someone secretly checked the chamber…',
      },
      now,
    );
    return ok({ peeked: true, chamber });
  }

  if (type === 'spin') {
    if (state.options.tactics !== 1) return fail('Tactical actions are disabled in Classic mode.');
    if (actor.usedSpin) return fail('You already used your Spin token this game.');
    actor.usedSpin = true;
    const remainingSlice = state.cylinder.slice(state.chamberIndex);
    const shuffled = shuffle(remainingSlice, () => nextRandom(state, ctx?.rng));
    for (let i = 0; i < shuffled.length; i++) {
      state.cylinder[state.chamberIndex + i] = shuffled[i];
    }
    state.turnPeek = null;
    state.turnPeeked = false;
    const remChambers = remainingChambersCount(state);
    const remBullets = countRemainingBullets(state);
    pushEvent(
      state,
      {
        type: 'cylinder_spun',
        round: state.round,
        actorId: actor.id,
        actorName: actor.name,
        actorNumber: actor.number,
        remainingChambers: remChambers,
        remainingBullets: remBullets,
        oddsPercent: oddsPercentOf(remBullets, remChambers),
      },
      now,
    );
    return ok({ spun: true });
  }

  if (type === 'pass') {
    if (state.options.tactics !== 1) return fail('Tactical actions are disabled in Classic mode.');
    if (actor.usedPass) return fail('You already used your Pass token this game.');
    const alive = alivePlayers(state);
    if (alive.length < 2) return fail('No one left to pass the revolver to.');
    const next = nextAliveAfter(state, actor.id);
    if (!next || next.id === actor.id) return fail('No one left to pass the revolver to.');
    actor.usedPass = true;
    state.turnPeek = null;
    state.turnPeeked = false;
    state.currentPlayerId = next.id;
    state.turnSeq = (state.turnSeq || 0) + 1;
    state.roundMs = state.options.turnMs;
    state.timer = {
      endsAt: now + state.options.turnMs,
      remainingMs: null,
      paused: false,
    };
    pushEvent(
      state,
      {
        type: 'gun_passed',
        round: state.round,
        fromId: actor.id,
        fromName: actor.name,
        fromNumber: actor.number,
        toId: next.id,
        toName: next.name,
        toNumber: next.number,
      },
      now,
    );
    return ok({ passedToId: next.id, passedToName: next.name, passedToNumber: next.number });
  }

  return fail('Unknown action.');
}

// ---------------------------------------------------------------------------
// Mid-game Exclusion
// ---------------------------------------------------------------------------

export function excludePlayer(state, playerId, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  const target = state.players?.[playerId];
  if (!target || target.excluded) return ok();
  const nonExcluded = activePlayers(state);
  if (nonExcluded.length <= 1) return fail('Cannot exclude the last remaining player.');

  const wasAlive = target.alive;
  const wasCurrent = state.currentPlayerId === playerId;

  target.excluded = true;
  if (wasAlive) {
    target.alive = false;
    target.deathRound = state.round || null;
    if (target.eliminatedOrder == null) target.eliminatedOrder = ++state.eliminatedSeq;
  }

  if (state.turnPeek && state.turnPeek.playerId === playerId) {
    state.turnPeek = null;
    state.turnPeeked = false;
  }

  pushEvent(
    state,
    {
      type: 'player_excluded',
      round: state.round,
      actorId: target.id,
      actorName: target.name,
      actorNumber: target.number,
    },
    now,
  );

  const alive = alivePlayers(state);
  if (state.round >= 1 && alive.length <= 1) {
    endGame(state, now);
    return ok();
  }

  if (state.step === 'turn') {
    // Recalibrate remaining live bullets so unfired bullets never exceed (alive - 1).
    const maxAllowed = Math.max(0, alive.length - 1);
    const unfiredLive = [];
    for (let i = state.chamberIndex; i < state.cylinder.length; i++) {
      if (state.cylinder[i] === 'live') unfiredLive.push(i);
    }
    while (unfiredLive.length > maxAllowed) {
      const idx = unfiredLive.pop();
      state.cylinder[idx] = 'blank';
      state.bulletsLoaded = Math.max(state.bulletsFired, state.bulletsLoaded - 1);
      if (state.turnPeek && state.turnPeek.chamberIndex === idx) {
        state.turnPeek.chamber = 'blank';
      }
    }

    const remBullets = countRemainingBullets(state);
    if (remBullets <= 0) {
      finishRound(state, now);
      return ok();
    }

    if (wasCurrent) {
      advanceTurn(state, target.id, now);
    }
  }

  return ok();
}

// ---------------------------------------------------------------------------
// Views (strictly redacted per audience — never leaks unfired chambers)
// ---------------------------------------------------------------------------

function publicCylinder(state) {
  const total = state.cylinder.length;
  const fired = state.chamberIndex;
  const remaining = remainingChambersCount(state);
  const remainingBullets = countRemainingBullets(state);
  return {
    total,
    fired,
    remaining,
    bulletsLoaded: state.bulletsLoaded,
    bulletsFired: state.bulletsFired,
    remainingBullets,
    oddsPercent: oddsPercentOf(remainingBullets, remaining),
    currentIndex: state.step === 'turn' ? state.chamberIndex : null,
    chambers: state.cylinderFired.map((outcome, index) => {
      const shot = state.cylinderShots?.[index] || null;
      return {
        index,
        state: outcome === 'live' ? 'fired-live' : outcome === 'blank' ? 'fired-blank' : 'remaining',
        isCurrent: state.step === 'turn' && index === state.chamberIndex,
        playerId: shot ? shot.playerId : null,
        playerName: shot ? shot.playerName : null,
        playerNumber: shot ? shot.number : null,
      };
    }),
  };
}

function publicPlayersList(state) {
  return allPlayers(state).map((p) => ({
    id: p.id,
    name: p.name,
    number: p.number,
    alive: p.alive,
    excluded: !!p.excluded,
    deathRound: p.deathRound,
    eliminatedOrder: p.eliminatedOrder,
    nerve: p.nerve,
    shotsTaken: p.shotsTaken,
    isCurrent: !state.ended && state.step === 'turn' && state.currentPlayerId === p.id,
    usedSpin: !!p.usedSpin,
    usedPass: !!p.usedPass,
    // NOTE: usedPeek is intentionally omitted from public views so secret peeks stay secret.
  }));
}

function publicStandings(state) {
  return activePlayers(state)
    .sort(comparePlayersForRank)
    .map((p, i) => ({
      rank: i + 1,
      id: p.id,
      name: p.name,
      number: p.number,
      alive: p.alive,
      deathRound: p.deathRound,
      nerve: p.nerve,
    }));
}

function currentPlayerSummary(state) {
  if (state.ended || state.step !== 'turn' || !state.currentPlayerId) return null;
  const p = state.players?.[state.currentPlayerId];
  if (!p) return null;
  return { id: p.id, name: p.name, number: p.number, nerve: p.nerve };
}

function stepLabel(state) {
  if (state.ended) return 'GAME OVER';
  if (state.step === 'round_end') return 'ROUND COMPLETE';
  if (state.step === 'turn') return 'ON THE TRIGGER';
  return 'GET READY';
}

function hostFeed(state) {
  const lines = [];
  for (const ev of state.events.slice().reverse()) {
    if (ev.type === 'shot_live') {
      lines.push({
        tone: 'flame',
        text: `Rd ${ev.round}: #${ev.actorNumber} ${ev.actorName} pulled a LIVE round — eliminated (${ev.aliveRemaining} alive)`,
      });
    } else if (ev.type === 'shot_blank') {
      lines.push({
        tone: 'mint',
        text: `Rd ${ev.round}: #${ev.actorNumber} ${ev.actorName} survived a click (+1 nerve → ${ev.nerve})`,
      });
    } else if (ev.type === 'gun_passed') {
      lines.push({
        tone: 'gold',
        text: `Rd ${ev.round}: #${ev.fromNumber} ${ev.fromName} passed the revolver to #${ev.toNumber} ${ev.toName}`,
      });
    } else if (ev.type === 'cylinder_spun') {
      lines.push({
        tone: 'round',
        text: `Rd ${ev.round}: #${ev.actorNumber} ${ev.actorName} spun the cylinder`,
      });
    } else if (ev.type === 'secret_action') {
      lines.push({
        tone: 'round',
        text: `Rd ${ev.round}: Someone secretly checked the chamber…`,
      });
    } else if (ev.type === 'round_ended') {
      lines.push({
        tone: 'gold',
        text: `Round ${ev.round} complete — ${ev.survivors} survivor${ev.survivors === 1 ? '' : 's'} advance`,
      });
    } else if (ev.type === 'round_started') {
      lines.push({
        tone: 'round',
        text: `Round ${ev.round} loaded — ${ev.bullets} live in ${ev.chambers} chambers`,
      });
    } else if (ev.type === 'player_excluded') {
      lines.push({
        tone: 'flame',
        text: `#${ev.actorNumber} ${ev.actorName} was removed from the table`,
      });
    }
    if (lines.length >= 6) break;
  }
  if (!lines.length) {
    lines.push({
      tone: 'round',
      text: state.round < 1 ? 'Waiting for the host to begin Round 1.' : 'Russian Roulette in progress.',
    });
  }
  return lines;
}

function hostSummary(state) {
  const alive = alivePlayers(state);
  const active = activePlayers(state);
  const cur = currentPlayerSummary(state);
  const remChambers = remainingChambersCount(state);
  const remBullets = countRemainingBullets(state);
  const odds = oddsPercentOf(remBullets, remChambers);

  let label = stepLabel(state);
  if (!state.ended && state.step === 'turn' && cur) {
    label = `RD ${state.round} · #${cur.number} ${cur.name.toUpperCase()}`;
  } else if (!state.ended && state.step === 'round_end') {
    label = `ROUND ${state.round} COMPLETE`;
  }

  let hint = 'Players pull the trigger on their phone when it is their turn.';
  if (state.ended) {
    hint = 'Game over — final standings and payouts are on the TV.';
  } else if (state.awaitingNextRound) {
    hint = `Round ${state.awaitingRound ?? state.round + 1} is ready — press Start next round when the room is ready.`;
  } else if (state.step === 'turn' && cur) {
    hint = `#${cur.number} ${cur.name} holds the revolver (${remBullets} live in ${remChambers} chambers · ${odds}%). Force pulls the trigger now.`;
  } else if (state.round < 1) {
    hint = 'Everyone taps the card on their phone to draw their seat number. Once all players have drawn, begin Round 1.';
  }

  const ranked = active.sort(comparePlayersForRank);

  return {
    stepLabel: label,
    hint,
    stats: [
      { label: 'Round', value: `${Math.max(1, state.round)}` },
      { label: 'Alive', value: `${alive.length} / ${active.length}` },
      {
        label: 'Cylinder',
        value: state.step === 'turn' ? `${remBullets} live / ${remChambers} left (${odds}%)` : 'Reloading',
      },
      {
        label: 'Shooter',
        value: cur ? `#${cur.number} ${cur.name}` : state.awaitingNextRound ? 'Waiting for host' : '—',
      },
    ],
    feed: hostFeed(state),
    roster: ranked.map((p, i) => ({
      rank: i + 1,
      name: `#${p.number} ${p.name}`,
      right: p.alive ? `${p.nerve} nerve` : `OUT R${p.deathRound ?? '—'}`,
      sub: p.alive
        ? state.currentPlayerId === p.id
          ? 'Holding the revolver'
          : 'Alive'
        : `Eliminated · ${p.nerve} nerve`,
      dead: !p.alive,
    })),
  };
}

/** Public view — safe for TV and all clients. Never contains unfired cylinder slots or peek results. */
export function publicView(state, ctx = {}) {
  const active = activePlayers(state);
  const alive = alivePlayers(state);

  if (ctx.phase === 'dealing' || state.round === 0) {
    return {
      phase: 'dealing',
      ended: false,
      round: 0,
      awaitingNextRound: false,
      nextRound: null,
      step: 'idle',
      stepLabel: 'GET READY',
      roundMs: state.options.turnMs,
      timer: state.timer,
      durations: state.durations,
      options: {
        turnSeconds: state.options.turnSeconds,
        tactics: state.options.tactics,
      },
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? active.length,
      aliveCount: alive.length,
      initialBullets: bulletCountFor(alive.length),
      cylinder: null,
      currentPlayer: null,
      players: [],
      standings: [],
      lastRoundSummary: null,
      events: [],
      host: {
        stepLabel: 'SEAT DRAW',
        hint: 'Everyone taps the card on their phone to draw their seat number. Once every phone has drawn, begin Round 1.',
        stats: [
          { label: 'Players', value: `${active.length}` },
          { label: 'Round 1 bullets', value: `${bulletCountFor(alive.length)} live / ${alive.length}` },
        ],
        feed: [{ tone: 'round', text: 'Waiting for all players to draw their seat number.' }],
        roster: [],
      },
      result: null,
    };
  }

  const ended = state.ended;
  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    step: state.step,
    stepLabel: stepLabel(state),
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    options: {
      turnSeconds: state.options.turnSeconds,
      tactics: state.options.tactics,
    },
    totalPlayers: active.length,
    aliveCount: alive.length,
    turnSeq: state.turnSeq,
    cylinder: publicCylinder(state),
    currentPlayer: currentPlayerSummary(state),
    players: publicPlayersList(state),
    standings: publicStandings(state),
    lastRoundSummary: state.lastRoundSummary,
    events: state.events,
    host: hostSummary(state),
    result: ended ? state.result : null,
  };
}

/** Private view for one player. Never exposes unfired chambers except this player's own active peek. */
export function playerView(state, playerId, ctx = {}) {
  const actor = state.players?.[playerId];
  if (!actor) return null;
  const active = activePlayers(state);
  const alive = alivePlayers(state);

  if (ctx.phase === 'dealing' || state.round === 0) {
    const view = {
      phase: 'dealing',
      ended: false,
      round: 0,
      awaitingNextRound: false,
      nextRound: null,
      step: 'idle',
      stepLabel: 'GET READY',
      roundMs: state.options.turnMs,
      timer: state.timer,
      durations: state.durations,
      options: {
        turnSeconds: state.options.turnSeconds,
        tactics: state.options.tactics,
      },
      drawn: !!ctx.drawn,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? active.length,
      aliveCount: alive.length,
      initialBullets: bulletCountFor(alive.length),
      you: null,
    };
    if (ctx.drawn) {
      view.you = {
        id: actor.id,
        name: actor.name,
        number: actor.number,
        alive: actor.alive,
        excluded: !!actor.excluded,
        nerve: actor.nerve,
        usedPeek: actor.usedPeek,
        usedSpin: actor.usedSpin,
        usedPass: actor.usedPass,
      };
    }
    return view;
  }

  const ended = state.ended;
  const isCurrentTurn =
    !ended &&
    state.step === 'turn' &&
    state.currentPlayerId === playerId &&
    actor.alive &&
    !actor.excluded;
  const paused = !!state.timer?.paused;
  const tacticsOn = state.options.tactics === 1;
  const nextTarget = isCurrentTurn && alive.length >= 2 ? nextAliveAfter(state, actor.id) : null;

  const peekResult =
    isCurrentTurn &&
    state.turnPeek &&
    state.turnPeek.playerId === playerId &&
    state.turnPeek.chamberIndex === state.chamberIndex
      ? state.turnPeek.chamber
      : null;

  const you = {
    id: actor.id,
    name: actor.name,
    number: actor.number,
    alive: actor.alive,
    excluded: !!actor.excluded,
    deathRound: actor.deathRound,
    nerve: actor.nerve,
    blanksSurvived: actor.blanksSurvived,
    shotsTaken: actor.shotsTaken,
    isCurrentTurn,
    usedPeek: !!actor.usedPeek,
    usedSpin: !!actor.usedSpin,
    usedPass: !!actor.usedPass,
    canPull: isCurrentTurn && !paused,
    canPeek: isCurrentTurn && !paused && tacticsOn && !actor.usedPeek && !state.turnPeeked,
    canSpin: isCurrentTurn && !paused && tacticsOn && !actor.usedSpin,
    canPass: isCurrentTurn && !paused && tacticsOn && !actor.usedPass && alive.length >= 2,
    passTarget: nextTarget ? { id: nextTarget.id, name: nextTarget.name, number: nextTarget.number } : null,
    peekResult,
  };

  const markYou = (rows) => rows.map((r) => ({ ...r, isYou: r.id === playerId }));

  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    step: state.step,
    stepLabel: stepLabel(state),
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    options: {
      turnSeconds: state.options.turnSeconds,
      tactics: state.options.tactics,
    },
    totalPlayers: active.length,
    aliveCount: alive.length,
    turnSeq: state.turnSeq,
    cylinder: publicCylinder(state),
    currentPlayer: currentPlayerSummary(state),
    players: markYou(publicPlayersList(state)),
    standings: markYou(publicStandings(state)),
    lastRoundSummary: state.lastRoundSummary,
    you,
    events: state.events,
    result: ended ? state.result : null,
  };
}

// Human-readable description of a successful player action for the privileged
// action log (admin always; host when the admin shares the log).
export function describePlayerAction(state, playerId, action, result = null) {
  const actor = state?.players?.[playerId];
  if (!actor || !action) return null;
  const rd = state.round || 0;
  if (action.type === 'pull') {
    if (result?.outcome === 'live') {
      return { kind: 'kill', text: `pulled the trigger in Round ${rd} — LIVE ROUND (eliminated)` };
    }
    return { kind: 'action', text: `pulled the trigger in Round ${rd} — click (blank, +1 nerve)` };
  }
  if (action.type === 'peek') {
    return { kind: 'secret', text: `secretly peeked the current chamber in Round ${rd}` };
  }
  if (action.type === 'spin') {
    return { kind: 'action', text: `spun the remaining chambers in Round ${rd}` };
  }
  if (action.type === 'pass') {
    const to = result?.passedToName ? `#${result.passedToNumber} ${result.passedToName}` : 'the next player';
    return { kind: 'action', text: `passed the revolver to ${to} in Round ${rd}` };
  }
  return { kind: 'action', text: String(action.type || 'action') };
}

export function isEnded(state) {
  return !!state?.ended;
}

export default {
  meta,
  bulletCountFor,
  payoutFor,
  computeResult,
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
