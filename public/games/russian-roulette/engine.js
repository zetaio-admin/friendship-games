// Russian Roulette — Cylinder Strategy Engine (no I/O, deterministic given inputs).
// Playable by 3–12 players around a circular seated revolver table on phones + TV.
//
// Core rules:
//   • Draw: players privately draw turn/seat order #1..#N.
//   • Cylinder & Bullets (each round):
//       - Chambers = M (number of surviving players), labeled A..alphabetical M.
//       - Bullet count: 6+ alive → 2 live bullets (2 die); <= 5 alive → 1 live bullet (1 dies).
//       - Start of each round: Chamber A points at alive seat 1, Chamber B at seat 2, ..., M at seat M.
//   • Snake-Order Modification Phase (#1 → #N, then #N → #1):
//       - Alive players take turns in draw order #1..#N, then immediately reverse #N..#1.
//       - Each round, every alive player gets 1 free OPEN move + 1 free SECRET move.
//       - Players may purchase extra moves on their turn from their cumulative game-night points:
//           * Extra OPEN move: 1 point (announced publicly to the table)
//           * Extra SECRET move: 2 points (NEVER announced; invisible to other players)
//         All spent points are deducted ONLY at end-of-game settlement so nobody can spot
//         who bought secret moves mid-game.
//       - Move types (each playable Open or Secret):
//           1) PEEK: inspect 2 chambers when 2 bullets are loaded, or 1 chamber when 1 bullet is loaded.
//              Open peek reveals contents publicly; Secret peek shows ONLY on actor's phone.
//           2) ROTATE: rotate the cylinder 1 step clockwise ('cw') or anticlockwise ('ccw').
//              Open rotate spins visibly on TV; Secret rotate shifts true alignment silently.
//           3) MOVE BULLET: attempt to shift a live bullet 1 chamber left ('left'/ccw) or right ('right'/cw)
//              from a chosen chamber. Open move announces result; Secret move updates silently & logs privately.
//   • Clockwise Host-Clicked Firing Phase (#1 → #N):
//       - After Pass 1 & Pass 2 complete, the Host clicks to fire clockwise from alive seat #1 to #N.
//       - Each shot reveals the true chamber letter aligned with that seat:
//           * BLANK → Click! Player survives (+1 survival point).
//           * LIVE → BANG! Player is eliminated.
//       - Survivors continue to the next round with a smaller cylinder until 1 survivor remains.
//   • Ranking & Settlement:
//       - Survivors first, then eliminated players in reverse elimination order → survival clicks → lower draw.
//       - Payout: 1st +4, 2nd +2, 3rd +1, second-last −1, last −2, MINUS all open/secret move points spent.

export const MIN_PLAYERS = 3;
export const MAX_PLAYERS = 12;

export const EXTRA_OPEN_COST = 1;
export const EXTRA_SECRET_COST = 2;

// Human-paced clockwise firing timings (room for gasps, shouts & cheers!)
export const FIRING_AIM_MS = 3200; // gun swings & rotates onto target seat
export const FIRING_BLANK_HOLD_MS = 3800; // relief & cheers after a dry CLICK
export const FIRING_LIVE_HOLD_MS = 5000; // shock & drama after a live BANG!

export const TURN_SECONDS_CHOICES = Object.freeze([45, 60, 90, 120, 180, 300]);

export const DEFAULTS = Object.freeze({
  turnSeconds: 60,
});

export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

export function chamberLabel(index) {
  const i = Math.max(0, Math.min(25, Math.trunc(Number(index) || 0)));
  return String.fromCharCode(65 + i); // A..Z
}

/** Exact bullet scaling: 6+ alive → 2 bullets; 2–5 alive → 1 bullet. */
export function bulletCountFor(aliveCount) {
  const n = Number(aliveCount);
  if (!Number.isFinite(n) || n <= 1) return 0;
  return n >= 6 ? 2 : 1;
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
  tagline: 'Peek, rotate, or move bullets openly or in secret — then fire clockwise around the table.',
  description:
    'A strategic cylinder game for 3–12 players seated around a central revolver. Each round loads one chamber per survivor (2 bullets for 6+, 1 bullet for 5 or fewer). Take turns #1→#N and back #N→#1 modifying or peeking the chambers openly or in secret before the Host fires clockwise.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: MAX_PLAYERS,
  playersLabel: '3–12 players',
  durationLabel: '15–30 min',
  accent: '#E03C31',
  tournament: {
    idealBatchSize: 6,
    maxBatchSize: 8,
    minBatchSize: 3,
  },
  optionDefs: [
    {
      key: 'turnSeconds',
      label: 'Turn timer (per move)',
      type: 'select',
      default: DEFAULTS.turnSeconds,
      choices: [
        { value: 45, label: '45 seconds (fast)' },
        { value: 60, label: '1 minute (default)' },
        { value: 90, label: '1 min 30 sec' },
        { value: 120, label: '2 minutes' },
        { value: 180, label: '3 minutes' },
        { value: 300, label: '5 minutes (deep strategy)' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Deterministic PRNG & Helpers (JSON-serializable state)
// ---------------------------------------------------------------------------

function normalizeOptions(options = {}) {
  const n = Number(options.turnSeconds);
  const turnSeconds = TURN_SECONDS_CHOICES.includes(n) ? n : DEFAULTS.turnSeconds;
  return { turnSeconds, turnMs: turnSeconds * 1000 };
}

function nextRandom(state, explicitRng) {
  if (typeof explicitRng === 'function') return explicitRng();
  let t = (state.rngSeed = ((state.rngSeed >>> 0) + 0x6d2b79f5) >>> 0);
  t = Math.imul(t ^ (t >>> 15), 1 | t);
  t ^= t + Math.imul(t ^ (t >>> 7), 61 | t);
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
  if (state.events.length > 360) state.events.splice(0, state.events.length - 360);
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

function modWrap(val, m) {
  return ((val % m) + m) % m;
}

/**
 * Given `aliveSeats` of length M and `rotationOffset`:
 * At offset 0, Chamber A (0) points at seat 0, B (1) at seat 1, ..., M-1 at seat M-1.
 * Rotating 1 step CW (`rotationOffset + 1`) shifts Chamber A to seat 1, B to seat 2, etc.
 * Therefore the chamber currently pointing at `seatIdx` is `(seatIdx - rotationOffset) mod M`.
 */
export function chamberForSeat(seatIdx, rotationOffset, chamberCount) {
  if (!chamberCount || chamberCount <= 0) return 0;
  return modWrap(seatIdx - rotationOffset, chamberCount);
}

/** Which alive seat index is currently pointed at by `chamberIdx`. */
export function seatForChamber(chamberIdx, rotationOffset, chamberCount) {
  if (!chamberCount || chamberCount <= 0) return 0;
  return modWrap(chamberIdx + rotationOffset, chamberCount);
}

function availableGamePoints(player) {
  return Math.max(0, (player.startingSessionPoints || 0) - (player.spentPoints || 0));
}

function appendSecretNote(player, entry) {
  if (!Array.isArray(player.secretLog)) player.secretLog = [];
  player.secretLog.push(entry);
  if (player.secretLog.length > 40) player.secretLog.splice(0, player.secretLog.length - 40);
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Player count must be at least ${MIN_PLAYERS}.`);
  }
  if (n > MAX_PLAYERS) {
    throw new Error(`Russian Roulette supports at most ${MAX_PLAYERS} players per table.`);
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
    step: 'idle', // idle | modify | firing | round_end | ended
    roundMs: opts.turnMs,
    rngSeed,
    options: {
      turnSeconds: opts.turnSeconds,
      turnMs: opts.turnMs,
    },
    durations: { turn: opts.turnMs },
    timer: { endsAt: null, remainingMs: null, paused: false },
    order: [],
    players: {},
    // Per-round cylinder state
    roundSeats: [], // ordered alive playerIds for this round (length M)
    chambers: [], // length M: 'live' | 'blank' (TRUE server-side chamber contents)
    publicKnownChambers: [], // length M: null | 'live' | 'blank' | 'uncertain' (ONLY from OPEN actions)
    rotationOffset: 0, // TRUE clockwise rotation steps (0..M-1)
    publicRotationOffset: 0, // Displayed clockwise rotation from OPEN spins only (syncs to true on firing)
    secretChangesCount: 0, // Count of secret modifications this round (never reveals type)
    bulletsLoaded: 0,
    bulletsFired: 0,
    // Snake turn schedule (#1→#N then #N→#1)
    turnSchedule: [], // [{ playerId, pass: 1 | 2 }]
    turnCursor: 0,
    currentPlayerId: null,
    currentTurnActed: false,
    turnSeq: 0,
    // Firing phase (#1 → #N auto-paced after Host presses Start Firing)
    firingIndex: 0,
    firingActive: false,
    firingSubstep: 'ready', // ready | aiming | result
    firingResults: [], // [{ seatIdx, playerId, playerName, playerNumber, chamberIdx, chamberLabel, outcome }]
    // Elimination & history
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
    const startPts = Number.isFinite(Number(pl.sessionPoints)) ? Math.max(0, Math.trunc(Number(pl.sessionPoints))) : 0;
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      number: seatNumbers[i], // 1..N clockwise seat order
      alive: true,
      excluded: false,
      deathRound: null,
      eliminatedOrder: null,
      survivals: 0, // blank shots survived
      startingSessionPoints: startPts, // cumulative points entering this game
      spentPoints: 0, // total spent across open + secret extra moves (deducted at game end)
      spentOpenPoints: 0,
      spentSecretPoints: 0,
      // Per-round move allowances (reset every round)
      openMovesLeft: 0,
      secretMovesLeft: 0,
      extraOpenBought: 0,
      extraSecretBought: 0,
      // Private actor-only notebook (never exposed publicly)
      secretLog: [],
    };
  });

  state.order = Object.values(state.players)
    .sort((a, b) => a.number - b.number)
    .map((p) => p.id);

  return state;
}

// ---------------------------------------------------------------------------
// Round Lifecycle
// ---------------------------------------------------------------------------

function startRound(state, roundNum, now, explicitRng) {
  const alive = alivePlayers(state);
  if (alive.length <= 1) {
    endGame(state, now);
    return;
  }

  const m = alive.length;
  const bullets = Math.min(m - 1, bulletCountFor(m));
  const raw = [...Array(bullets).fill('live'), ...Array(m - bullets).fill('blank')];
  const chambers = shuffle(raw, () => nextRandom(state, explicitRng));
  const roundSeats = alive.map((p) => p.id);

  // Snake turn order: Pass 1 (#1 → #N) then Pass 2 (#N → #1)
  const pass1 = roundSeats.map((playerId) => ({ playerId, pass: 1 }));
  const pass2 = roundSeats
    .slice()
    .reverse()
    .map((playerId) => ({ playerId, pass: 2 }));

  for (const p of alive) {
    p.openMovesLeft = 1;
    p.secretMovesLeft = 1;
    p.extraOpenBought = 0;
    p.extraSecretBought = 0;
    p.secretLog = [];
  }

  state.round = roundNum;
  state.step = 'modify';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.roundSeats = roundSeats;
  state.chambers = chambers;
  state.publicKnownChambers = Array(m).fill(null);
  state.rotationOffset = 0;
  state.publicRotationOffset = 0;
  state.secretChangesCount = 0;
  state.bulletsLoaded = bullets;
  state.bulletsFired = 0;
  state.turnSchedule = [...pass1, ...pass2];
  state.turnCursor = 0;
  state.currentPlayerId = state.turnSchedule[0]?.playerId || null;
  state.currentTurnActed = false;
  state.turnSeq = (state.turnSeq || 0) + 1;
  state.firingIndex = 0;
  state.firingActive = false;
  state.firingSubstep = 'ready';
  state.firingResults = [];
  state.roundDeaths = [];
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
      chambers: m,
      bullets,
      aliveCount: m,
      peekCount: bullets,
      starterId: roundSeats[0],
      starterName: state.players[roundSeats[0]].name,
      starterNumber: state.players[roundSeats[0]].number,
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

function advanceModifyTurn(state, now) {
  state.turnCursor += 1;
  // Skip any player who was excluded mid-round
  while (
    state.turnCursor < state.turnSchedule.length &&
    (!state.players[state.turnSchedule[state.turnCursor].playerId] ||
      !state.players[state.turnSchedule[state.turnCursor].playerId].alive ||
      state.players[state.turnSchedule[state.turnCursor].playerId].excluded)
  ) {
    state.turnCursor += 1;
  }

  if (state.turnCursor >= state.turnSchedule.length) {
    enterFiringPhase(state, now);
    return;
  }

  const nextSlot = state.turnSchedule[state.turnCursor];
  state.currentPlayerId = nextSlot.playerId;
  state.currentTurnActed = false;
  state.turnSeq = (state.turnSeq || 0) + 1;
  state.roundMs = state.options.turnMs;
  state.timer = {
    endsAt: now + state.options.turnMs,
    remainingMs: null,
    paused: false,
  };
}

function enterFiringPhase(state, now) {
  state.step = 'firing';
  state.currentPlayerId = null;
  state.currentTurnActed = false;
  state.firingIndex = 0;
  state.firingActive = false;
  state.firingSubstep = 'ready';
  state.firingResults = [];
  // Reveal the true cylinder alignment as the revolver locks in for firing!
  state.publicRotationOffset = state.rotationOffset;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;

  const firstSeatId = state.roundSeats[0];
  const firstPlayer = state.players[firstSeatId];
  pushEvent(
    state,
    {
      type: 'firing_started',
      round: state.round,
      chambers: state.chambers.length,
      bullets: state.bulletsLoaded,
      rotationOffset: state.rotationOffset,
      firstTargetId: firstSeatId || null,
      firstTargetName: firstPlayer?.name || '',
      firstTargetNumber: firstPlayer?.number || 1,
    },
    now,
  );
}

function nextActiveFiringSeatIndex(state, startIdx) {
  const m = state.roundSeats.length;
  let idx = startIdx;
  while (
    idx < m &&
    (!state.players[state.roundSeats[idx]] || state.players[state.roundSeats[idx]].excluded)
  ) {
    idx += 1;
  }
  return idx;
}

function beginAimAtCurrentSeat(state, now) {
  const m = state.roundSeats.length;
  state.firingIndex = nextActiveFiringSeatIndex(state, state.firingIndex);
  if (state.firingIndex >= m) {
    finishRound(state, now);
    return ok({ roundEnded: true });
  }
  const seatIdx = state.firingIndex;
  const targetId = state.roundSeats[seatIdx];
  const target = state.players[targetId];
  const chIdx = chamberForSeat(seatIdx, state.rotationOffset, m);
  const label = chamberLabel(chIdx);

  state.firingActive = true;
  state.firingSubstep = 'aiming';
  state.roundMs = FIRING_AIM_MS;
  state.timer = {
    endsAt: now + FIRING_AIM_MS,
    remainingMs: null,
    paused: false,
  };

  pushEvent(
    state,
    {
      type: 'firing_aim',
      round: state.round,
      seatIdx,
      chamberIdx: chIdx,
      chamberLabel: label,
      actorId: target.id,
      actorName: target.name,
      actorNumber: target.number,
      shotNum: seatIdx + 1,
      shotTotal: m,
    },
    now,
  );
  return ok({ aiming: true, seatIdx, targetId: target.id, targetName: target.name, targetNumber: target.number, chamberLabel: label });
}

function executeCurrentShot(state, now) {
  if (state.step !== 'firing') return fail('The revolver is not in the firing phase.');
  const m = state.roundSeats.length;
  state.firingIndex = nextActiveFiringSeatIndex(state, state.firingIndex);
  if (state.firingIndex >= m) {
    finishRound(state, now);
    return ok({ roundEnded: true });
  }

  const seatIdx = state.firingIndex;
  const targetId = state.roundSeats[seatIdx];
  const target = state.players[targetId];
  const chIdx = chamberForSeat(seatIdx, state.rotationOffset, m);
  const label = chamberLabel(chIdx);
  const outcome = state.chambers[chIdx];
  state.publicKnownChambers[chIdx] = outcome;

  const shotRec = {
    seatIdx,
    playerId: target.id,
    playerName: target.name,
    playerNumber: target.number,
    chamberIdx: chIdx,
    chamberLabel: label,
    outcome,
  };
  state.firingResults.push(shotRec);

  if (outcome === 'blank') {
    target.survivals += 1;
    pushEvent(
      state,
      {
        type: 'shot_blank',
        round: state.round,
        seatIdx,
        chamberIdx: chIdx,
        chamberLabel: label,
        actorId: target.id,
        actorName: target.name,
        actorNumber: target.number,
        survivals: target.survivals,
      },
      now,
    );
  } else {
    target.alive = false;
    target.deathRound = state.round;
    target.eliminatedOrder = ++state.eliminatedSeq;
    state.bulletsFired += 1;
    state.roundDeaths.push({ id: target.id, name: target.name, number: target.number, chamberLabel: label });
    const aliveAfter = alivePlayers(state);
    pushEvent(
      state,
      {
        type: 'shot_live',
        round: state.round,
        seatIdx,
        chamberIdx: chIdx,
        chamberLabel: label,
        actorId: target.id,
        actorName: target.name,
        actorNumber: target.number,
        aliveRemaining: aliveAfter.length,
      },
      now,
    );
  }

  // Hold on the shot result at human reaction pace before turning to next seat
  const holdMs = outcome === 'live' ? FIRING_LIVE_HOLD_MS : FIRING_BLANK_HOLD_MS;
  state.firingActive = true;
  state.firingSubstep = 'result';
  state.roundMs = holdMs;
  state.timer = {
    endsAt: now + holdMs,
    remainingMs: null,
    paused: false,
  };

  return ok({
    outcome,
    chamberIdx: chIdx,
    chamberLabel: label,
    targetId: target.id,
    targetName: target.name,
    targetNumber: target.number,
  });
}

function advanceAfterShotHold(state, now) {
  const m = state.roundSeats.length;
  state.firingIndex = nextActiveFiringSeatIndex(state, state.firingIndex + 1);
  if (state.firingIndex >= m) {
    finishRound(state, now);
    return ok({ roundEnded: true });
  }
  return beginAimAtCurrentSeat(state, now);
}

/**
 * Host button / manual step during firing:
 * - If not started yet ('ready'), begins the automated human-paced clockwise sequence!
 * - If already running ('aiming'), immediately pulls trigger for current seat.
 * - If holding after a shot ('result'), immediately swings gun to the next seat (or finishes round).
 */
function executeNextHostShot(state, now) {
  if (state.step !== 'firing') return fail('The revolver is not in the firing phase.');
  if (!state.firingActive || state.firingSubstep === 'ready') {
    return beginAimAtCurrentSeat(state, now);
  }
  if (state.firingSubstep === 'aiming') {
    return executeCurrentShot(state, now);
  }
  return advanceAfterShotHold(state, now);
}

function finishRound(state, now) {
  const alive = alivePlayers(state);
  const summary = {
    round: state.round,
    chambersTotal: state.chambers.length,
    bulletsLoaded: state.bulletsLoaded,
    bulletsFired: state.bulletsFired,
    eliminated: state.roundDeaths.map((d) => ({ ...d })),
    survivors: alive.length,
    nextRound: state.round + 1,
    nextBullets: bulletCountFor(alive.length),
  };
  state.lastRoundSummary = summary;
  state.rounds.push(summary);

  if (alive.length <= 1) {
    endGame(state, now);
    return;
  }

  state.step = 'round_end';
  state.firingActive = false;
  state.firingSubstep = 'ready';
  state.awaitingNextRound = true;
  state.awaitingRound = state.round + 1;
  state.currentPlayerId = null;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.roundMs = 0;

  pushEvent(state, { type: 'round_ended', ...summary }, now);
}

// ---------------------------------------------------------------------------
// Player Actions (Modification Phase)
// ---------------------------------------------------------------------------

function consumeMoveCredit(actor, visibility) {
  if (visibility === 'open') {
    if (actor.openMovesLeft <= 0) return fail('You have no open moves left. Buy an extra open move (1 pt) or use a secret move.');
    actor.openMovesLeft -= 1;
    return ok();
  }
  if (visibility === 'secret') {
    if (actor.secretMovesLeft <= 0) return fail('You have no secret moves left. Buy an extra secret move (2 pts) or use an open move.');
    actor.secretMovesLeft -= 1;
    return ok();
  }
  return fail('Visibility must be "open" or "secret".');
}

export function handleAction(state, playerId, action, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  if (state.step !== 'modify') return fail('You can only make modifications during the turn phase.');
  if (state.timer?.paused) return fail('The game is paused.');
  if (playerId !== state.currentPlayerId) return fail('Wait for your turn.');

  const actor = state.players[playerId];
  if (!actor || !actor.alive || actor.excluded) return fail('You are no longer active in this game.');
  if (!action || typeof action !== 'object') return fail('Invalid action.');

  const m = state.chambers.length;
  const type = String(action.type || '').trim();

  // ---- Buy Extra Open Move (1 pt — publicly announced) ---------------------
  if (type === 'buy_extra_open') {
    const avail = availableGamePoints(actor);
    if (avail < EXTRA_OPEN_COST) {
      return fail(`You need at least ${EXTRA_OPEN_COST} cumulative game point to buy an extra open move.`);
    }
    actor.spentPoints += EXTRA_OPEN_COST;
    actor.spentOpenPoints += EXTRA_OPEN_COST;
    actor.extraOpenBought += 1;
    actor.openMovesLeft += 1;
    pushEvent(
      state,
      {
        type: 'extra_open_bought',
        round: state.round,
        actorId: actor.id,
        actorName: actor.name,
        actorNumber: actor.number,
        cost: EXTRA_OPEN_COST,
      },
      now,
    );
    return ok({ openMovesLeft: actor.openMovesLeft, cost: EXTRA_OPEN_COST });
  }

  // ---- Buy Extra Secret Move (2 pts — NEVER announced publicly!) -----------
  if (type === 'buy_extra_secret') {
    const avail = availableGamePoints(actor);
    if (avail < EXTRA_SECRET_COST) {
      return fail(`You need at least ${EXTRA_SECRET_COST} cumulative game points to buy an extra secret move.`);
    }
    actor.spentPoints += EXTRA_SECRET_COST;
    actor.spentSecretPoints += EXTRA_SECRET_COST;
    actor.extraSecretBought += 1;
    actor.secretMovesLeft += 1;
    appendSecretNote(actor, {
      id: ++state.seq,
      round: state.round,
      kind: 'purchase',
      text: `Secretly bought +1 secret move (${EXTRA_SECRET_COST} pts deducted at game end).`,
    });
    // Intentionally emits NO public event so other players never know!
    return ok({ secretMovesLeft: actor.secretMovesLeft, cost: EXTRA_SECRET_COST, silent: true });
  }

  // ---- End Turn / Skip Turn ------------------------------------------------
  if (type === 'end_turn' || type === 'pass_turn') {
    const skipped = !state.currentTurnActed;
    if (skipped) {
      pushEvent(
        state,
        {
          type: 'turn_skipped',
          round: state.round,
          actorId: actor.id,
          actorName: actor.name,
          actorNumber: actor.number,
        },
        now,
      );
    }
    advanceModifyTurn(state, now);
    return ok({ endedTurn: true, skipped });
  }

  const visibility = action.visibility === 'secret' ? 'secret' : action.visibility === 'open' ? 'open' : '';
  if (!visibility) return fail('Choose Open or Secret for this move.');

  // ---- 1. PEEK CHAMBERS (1 chamber if 1 bullet; 2 chambers if 2 bullets) ---
  if (type === 'peek') {
    const required = state.bulletsLoaded; // 2 for 6+ alive, 1 for <= 5 alive
    const rawList = Array.isArray(action.chambers)
      ? action.chambers
      : action.chamber != null
        ? [action.chamber]
        : [];
    const parsed = rawList.map((v) => {
      if (typeof v === 'string' && /^[A-Za-z]$/.test(v.trim())) {
        return v.trim().toUpperCase().charCodeAt(0) - 65;
      }
      return Math.trunc(Number(v));
    });
    const unique = [...new Set(parsed)];
    if (unique.length !== required || unique.some((idx) => !Number.isInteger(idx) || idx < 0 || idx >= m)) {
      return fail(
        required === 2
          ? `Select exactly 2 different chambers (A–${chamberLabel(m - 1)}) to peek.`
          : `Select 1 chamber (A–${chamberLabel(m - 1)}) to peek.`,
      );
    }
    const credit = consumeMoveCredit(actor, visibility);
    if (!credit.ok) return credit;

    const results = unique.map((idx) => ({
      index: idx,
      label: chamberLabel(idx),
      state: state.chambers[idx], // 'live' | 'blank'
    }));

    state.currentTurnActed = true;

    const summaryTxt = results.map((r) => `${r.label}: ${r.state.toUpperCase()}`).join(' · ');

    if (visibility === 'open') {
      // Open peek announces WHICH chambers were checked, NEVER the results!
      // Only the acting player receives the live/blank answer privately on their phone.
      appendSecretNote(actor, {
        id: ++state.seq,
        round: state.round,
        kind: 'peek',
        visibility: 'open',
        results,
        text: `Openly checked ${summaryTxt}`,
      });
      pushEvent(
        state,
        {
          type: 'open_peek',
          round: state.round,
          actorId: actor.id,
          actorName: actor.name,
          actorNumber: actor.number,
          chambers: results.map((r) => r.label),
        },
        now,
      );
    } else {
      state.secretChangesCount += 1;
      appendSecretNote(actor, {
        id: ++state.seq,
        round: state.round,
        kind: 'peek',
        visibility: 'secret',
        results,
        text: `Secretly peeked ${summaryTxt}`,
      });
      pushEvent(
        state,
        {
          type: 'secret_move',
          round: state.round,
          actorId: actor.id,
          actorName: actor.name,
          actorNumber: actor.number,
        },
        now,
      );
    }
    return ok({ action: 'peek', visibility, results });
  }

  // ---- 2. ROTATE CYLINDER (1 spin CW or CCW) -------------------------------
  if (type === 'rotate') {
    const dir = action.direction === 'cw' || action.direction === 'right'
      ? 'cw'
      : action.direction === 'ccw' || action.direction === 'left'
        ? 'ccw'
        : '';
    if (!dir) return fail('Choose clockwise (cw) or anticlockwise (ccw) rotation.');
    const credit = consumeMoveCredit(actor, visibility);
    if (!credit.ok) return credit;

    const delta = dir === 'cw' ? 1 : -1;
    state.rotationOffset = modWrap(state.rotationOffset + delta, m);
    state.currentTurnActed = true;

    if (visibility === 'open') {
      state.publicRotationOffset = modWrap(state.publicRotationOffset + delta, m);
      pushEvent(
        state,
        {
          type: 'open_rotate',
          round: state.round,
          actorId: actor.id,
          actorName: actor.name,
          actorNumber: actor.number,
          direction: dir,
          publicRotationOffset: state.publicRotationOffset,
        },
        now,
      );
    } else {
      state.secretChangesCount += 1;
      appendSecretNote(actor, {
        id: ++state.seq,
        round: state.round,
        kind: 'rotate',
        direction: dir,
        text: `Secretly rotated cylinder 1 step ${dir === 'cw' ? 'clockwise ↻' : 'anticlockwise ↺'}`,
      });
      pushEvent(
        state,
        {
          type: 'secret_move',
          round: state.round,
          actorId: actor.id,
          actorName: actor.name,
          actorNumber: actor.number,
        },
        now,
      );
    }
    return ok({ action: 'rotate', visibility, direction: dir });
  }

  // ---- 3. MOVE 1 BULLET (1 chamber left/ccw or right/cw) -------------------
  if (type === 'move_bullet') {
    const rawCh = action.chamber;
    const fromIdx =
      typeof rawCh === 'string' && /^[A-Za-z]$/.test(rawCh.trim())
        ? rawCh.trim().toUpperCase().charCodeAt(0) - 65
        : Math.trunc(Number(rawCh));
    const dir = action.direction === 'right' || action.direction === 'cw'
      ? 'right'
      : action.direction === 'left' || action.direction === 'ccw'
        ? 'left'
        : '';
    if (!Number.isInteger(fromIdx) || fromIdx < 0 || fromIdx >= m) {
      return fail(`Choose a valid chamber (A–${chamberLabel(m - 1)}).`);
    }
    if (!dir) return fail('Choose left or right direction.');
    const credit = consumeMoveCredit(actor, visibility);
    if (!credit.ok) return credit;

    const toIdx = modWrap(fromIdx + (dir === 'right' ? 1 : -1), m);
    let moved = false;
    if (state.chambers[fromIdx] === 'live' && state.chambers[toIdx] === 'blank') {
      state.chambers[fromIdx] = 'blank';
      state.chambers[toIdx] = 'live';
      moved = true;
    }
    state.currentTurnActed = true;

    const fromLbl = chamberLabel(fromIdx);
    const toLbl = chamberLabel(toIdx);

    if (visibility === 'open') {
      // Open bullet shift announces WHICH chambers were targeted, NEVER whether a bullet actually moved!
      // Only the acting player sees the true outcome privately on their phone.
      appendSecretNote(actor, {
        id: ++state.seq,
        round: state.round,
        kind: 'move_bullet',
        visibility: 'open',
        fromLabel: fromLbl,
        toLabel: toLbl,
        direction: dir,
        moved,
        text: moved
          ? `Openly shifted ${fromLbl} → ${toLbl} ✓ (bullet moved)`
          : `Openly tried ${fromLbl} → ${toLbl} (no bullet moved)`,
      });
      pushEvent(
        state,
        {
          type: 'open_move_bullet',
          round: state.round,
          actorId: actor.id,
          actorName: actor.name,
          actorNumber: actor.number,
          fromIdx,
          toIdx,
          fromLabel: fromLbl,
          toLabel: toLbl,
          direction: dir,
        },
        now,
      );
    } else {
      state.secretChangesCount += 1;
      appendSecretNote(actor, {
        id: ++state.seq,
        round: state.round,
        kind: 'move_bullet',
        visibility: 'secret',
        fromLabel: fromLbl,
        toLabel: toLbl,
        direction: dir,
        moved,
        text: moved
          ? `Secretly moved a bullet: ${fromLbl} → ${toLbl} ✓`
          : `Secretly tried ${fromLbl} → ${toLbl} (no bullet moved)`,
      });
      pushEvent(
        state,
        {
          type: 'secret_move',
          round: state.round,
          actorId: actor.id,
          actorName: actor.name,
          actorNumber: actor.number,
        },
        now,
      );
    }
    return ok({ action: 'move_bullet', visibility, fromLabel: fromLbl, toLabel: toLbl, direction: dir, moved });
  }

  return fail('Unknown action.');
}

// ---------------------------------------------------------------------------
// Host Actions, Timers & Exclusion
// ---------------------------------------------------------------------------

export function onTimer(state, now = Date.now()) {
  if (state.ended) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;

  // Automated human-paced clockwise firing sequence!
  if (state.step === 'firing' && state.firingActive) {
    if (state.firingSubstep === 'aiming') {
      executeCurrentShot(state, now);
    } else if (state.firingSubstep === 'result') {
      advanceAfterShotHold(state, now);
    }
    return;
  }

  if (state.step !== 'modify') return;
  // Turn timer expired → end/skip current player's turn so the table never stalls
  if (!state.currentTurnActed && state.currentPlayerId && state.players[state.currentPlayerId]) {
    const p = state.players[state.currentPlayerId];
    pushEvent(
      state,
      {
        type: 'turn_skipped',
        round: state.round,
        actorId: p.id,
        actorName: p.name,
        actorNumber: p.number,
        timeout: true,
      },
      now,
    );
  }
  advanceModifyTurn(state, now);
}

export function handleHostAction(state, action, now = Date.now()) {
  const type = action?.type;
  if (state.ended) return fail('The game has ended.');

  if (type === 'fireNext') {
    if (state.step !== 'firing') return fail('The revolver is not ready to fire yet.');
    return executeNextHostShot(state, now);
  }

  if (type === 'startRound') {
    if (state.step === 'firing') return executeNextHostShot(state, now);
    if (state.step !== 'round_end' || !state.awaitingNextRound) {
      return fail('No round is waiting to start.');
    }
    startRound(state, state.awaitingRound || state.round + 1, now);
    return ok();
  }

  if (type === 'pause' || type === 'resume') {
    if (state.step !== 'modify' && !(state.step === 'firing' && state.firingActive)) {
      return fail('There is no running clock right now.');
    }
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
    if (state.step === 'modify') {
      advanceModifyTurn(state, now);
      return ok();
    }
    if (state.step === 'firing') {
      return executeNextHostShot(state, now);
    }
    if (state.step === 'round_end' && state.awaitingNextRound) {
      startRound(state, state.awaitingRound || state.round + 1, now);
      return ok();
    }
    return fail('Nothing to advance right now.');
  }

  return fail('Unknown host action.');
}

export function excludePlayer(state, playerId, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  const p = state.players?.[playerId];
  if (!p || p.excluded) return ok();
  p.excluded = true;
  if (p.alive) {
    p.alive = false;
    p.deathRound = state.round || 1;
    p.eliminatedOrder = ++state.eliminatedSeq;
  }
  pushEvent(
    state,
    {
      type: 'player_excluded',
      round: state.round,
      actorId: p.id,
      actorName: p.name,
      actorNumber: p.number,
    },
    now,
  );

  const alive = alivePlayers(state);
  if (alive.length <= 1) {
    endGame(state, now);
    return ok();
  }

  if (state.step === 'modify' && state.currentPlayerId === playerId) {
    advanceModifyTurn(state, now);
  }
  return ok();
}

// ---------------------------------------------------------------------------
// Scoring & End Game (All Open & Secret Move Costs Settled Here!)
// ---------------------------------------------------------------------------

function comparePlayersForRank(a, b) {
  if (a.alive !== b.alive) return a.alive ? -1 : 1;
  if (!a.alive && !b.alive) {
    const oa = a.eliminatedOrder ?? 0;
    const ob = b.eliminatedOrder ?? 0;
    if (ob !== oa) return ob - oa;
  }
  if (b.survivals !== a.survivals) return b.survivals - a.survivals;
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
    const payout = payoutFor(rank, n);
    const spent = p.spentPoints || 0;
    const delta = payout - spent;
    points[p.id] = delta;
    const statusTxt = p.alive ? 'Last standing' : `Eliminated Rd ${p.deathRound ?? '—'}`;
    const spendTxt = spent > 0 ? ` · −${spent} pts spent (${p.spentOpenPoints} open, ${p.spentSecretPoints} secret)` : '';
    players.push({
      id: p.id,
      name: p.name,
      number: p.number,
      alive: p.alive,
      excluded: false,
      deathRound: p.deathRound,
      eliminatedOrder: p.eliminatedOrder,
      survivals: p.survivals,
      spentPoints: spent,
      spentOpenPoints: p.spentOpenPoints || 0,
      spentSecretPoints: p.spentSecretPoints || 0,
      payout,
      rank,
      score: p.survivals,
      points: delta,
      detail: `${statusTxt}${spendTxt}`,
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
      survivals: p.survivals,
      spentPoints: p.spentPoints || 0,
      payout: 0,
      rank: n + idx + 1,
      score: 0,
      points: 0,
      detail: 'Removed from game',
      team: null,
    });
  });

  const top = players[0] || { id: null, name: 'Nobody', number: 0, alive: false };
  return {
    winner: 'champion',
    winnerId: top.id,
    winnerName: top.name,
    winnerLabel: `${top.name} wins Russian Roulette`,
    headline: `${top.name.toUpperCase()} SURVIVES`,
    subline: top.alive
      ? `Last player standing after ${state.round} round${state.round === 1 ? '' : 's'}`
      : `Top survivor after ${state.round} round${state.round === 1 ? '' : 's'}`,
    reason: top.alive ? 'last_standing' : 'highest_survival',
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
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Views (Strictly Redacted — Zero Secret Leaks!)
// ---------------------------------------------------------------------------

function buildPublicCylinder(state) {
  const m = state.chambers.length;
  if (!m) return null;
  const isFiringOrDone = state.step === 'firing' || state.step === 'round_end' || state.step === 'ended';
  const shownRot = isFiringOrDone ? state.rotationOffset : state.publicRotationOffset;
  const firedByChamber = new Map();
  for (const r of state.firingResults || []) {
    firedByChamber.set(r.chamberIdx, r);
  }
  const chambers = Array.from({ length: m }, (_, i) => {
    const fired = firedByChamber.get(i) || null;
    const alignedSeatIdx = seatForChamber(i, shownRot, m);
    const alignedPlayerId = state.roundSeats[alignedSeatIdx] || null;
    const alignedPlayer = alignedPlayerId ? state.players[alignedPlayerId] : null;
    return {
      index: i,
      label: chamberLabel(i),
      // Chamber status is NEVER revealed on screen until actually fired!
      publicState: fired ? fired.outcome : null,
      fired: !!fired,
      outcome: fired ? fired.outcome : null,
      alignedSeatIdx,
      alignedPlayerNumber: alignedPlayer?.number ?? null,
      alignedPlayerName: alignedPlayer?.name ?? null,
    };
  });

  const nextTargetId = state.step === 'firing' ? state.roundSeats[state.firingIndex] || null : null;
  const nextTarget = nextTargetId ? state.players[nextTargetId] : null;
  const resultsList = (state.firingResults || []).map((r) => ({ ...r }));
  const latestShot = resultsList.length ? resultsList[resultsList.length - 1] : null;

  return {
    total: m,
    bulletsLoaded: state.bulletsLoaded,
    bulletsFired: state.bulletsFired,
    peekCount: state.bulletsLoaded,
    publicRotationOffset: shownRot,
    hasSecretChanges: state.secretChangesCount > 0,
    secretChangesCount: state.secretChangesCount,
    firingActive: !!state.firingActive,
    firingSubstep: state.firingSubstep || 'ready',
    firingIndex: state.firingIndex,
    firingTotal: m,
    shotsCompleted: resultsList.length,
    latestShot,
    nextTarget: nextTarget
      ? { id: nextTarget.id, name: nextTarget.name, number: nextTarget.number, seatIdx: state.firingIndex }
      : null,
    chambers,
    firingResults: resultsList,
  };
}

function publicPlayersList(state) {
  return allPlayers(state).map((p) => {
    const roundSeatIdx = state.roundSeats.indexOf(p.id);
    const shownRot = state.step === 'firing' || state.step === 'round_end' || state.step === 'ended'
      ? state.rotationOffset
      : state.publicRotationOffset;
    const pointedChamberIdx =
      roundSeatIdx >= 0 && state.chambers.length
        ? chamberForSeat(roundSeatIdx, shownRot, state.chambers.length)
        : null;
    return {
      id: p.id,
      name: p.name,
      number: p.number,
      alive: p.alive,
      excluded: p.excluded,
      deathRound: p.deathRound,
      survivals: p.survivals,
      isCurrentTurn: state.step === 'modify' && state.currentPlayerId === p.id,
      isFiringTarget: state.step === 'firing' && state.roundSeats[state.firingIndex] === p.id,
      roundSeatIdx: roundSeatIdx >= 0 ? roundSeatIdx : null,
      pointedChamberLabel: pointedChamberIdx != null ? chamberLabel(pointedChamberIdx) : null,
      // Deliberately omit spentPoints / secretMovesLeft / extraSecretBought!
      extraOpenBought: p.extraOpenBought || 0,
    };
  });
}

function hostSummary(state) {
  const m = state.chambers.length;
  const alive = alivePlayers(state);
  const slot = state.step === 'modify' ? state.turnSchedule[state.turnCursor] : null;
  const curPlayer = state.currentPlayerId ? state.players[state.currentPlayerId] : null;
  const fireTargetId = state.step === 'firing' ? state.roundSeats[state.firingIndex] : null;
  const fireTarget = fireTargetId ? state.players[fireTargetId] : null;

  let stepLabel = 'GET READY';
  let hint = '';
  let primaryAction = null;

  if (state.ended) {
    stepLabel = 'GAME OVER';
    hint = 'Game over — return everyone to the lobby when ready.';
  } else if (state.step === 'modify') {
    const passTxt = slot?.pass === 2 ? 'PASS 2 (#N → #1)' : 'PASS 1 (#1 → #N)';
    stepLabel = `ROUND ${state.round} · ${passTxt}`;
    hint = curPlayer
      ? `#${curPlayer.number} ${curPlayer.name} is making a move (turn ${state.turnCursor + 1}/${state.turnSchedule.length}).`
      : 'Players are modifying the cylinder.';
  } else if (state.step === 'firing') {
    if (!state.firingActive || state.firingSubstep === 'ready') {
      stepLabel = `ROUND ${state.round} · READY TO FIRE`;
      hint = `All modifications locked! Press Start Firing to rotate the gun clockwise from #1 to #${m} automatically.`;
      primaryAction = {
        type: 'fireNext',
        label: `🔫 Start Firing Sequence (#1 → #${m})`,
        tone: 'danger',
      };
    } else {
      const shotCount = (state.firingResults || []).length;
      stepLabel = `ROUND ${state.round} · AUTO-FIRING (${Math.min(m, state.firingIndex + 1)}/${m})`;
      hint =
        state.firingSubstep === 'aiming' && fireTarget
          ? `Gun rotating onto #${fireTarget.number} ${fireTarget.name}… (fires automatically, or click to skip wait).`
          : `Holding for reactions (${shotCount}/${m} fired)… Next seat rotates automatically.`;
      primaryAction = {
        type: 'fireNext',
        label:
          state.firingSubstep === 'aiming' && fireTarget
            ? `⚡ Fire Now at #${fireTarget.number} ${fireTarget.name}`
            : `⏭ Next Seat Now`,
        tone: 'danger',
      };
    }
  } else if (state.step === 'round_end') {
    stepLabel = `ROUND ${state.round} COMPLETE`;
    hint = `${alive.length} survivors advance. Click Start Round ${state.awaitingRound} to reload (${bulletCountFor(alive.length)} bullet${bulletCountFor(alive.length) === 1 ? '' : 's'}).`;
  }

  const stats = [
    { label: 'Alive', value: `${alive.length} / ${activePlayers(state).length}` },
    { label: 'Chambers', value: `${m} (${state.bulletsLoaded} live)` },
    {
      label: state.step === 'firing' ? 'Shots fired' : 'Turn',
      value:
        state.step === 'firing'
          ? `${state.firingIndex} / ${m}`
          : state.step === 'modify'
            ? `${state.turnCursor + 1} / ${state.turnSchedule.length}`
            : 'Done',
    },
    {
      label: state.step === 'firing' ? 'Next target' : 'Active seat',
      value:
        state.step === 'firing' && fireTarget
          ? `#${fireTarget.number} ${fireTarget.name}`
          : curPlayer
            ? `#${curPlayer.number} ${curPlayer.name}`
            : '—',
    },
  ];

  const feed = [];
  for (const ev of (state.events || []).slice(-10).reverse()) {
    if (ev.type === 'open_peek') {
      const chList = (ev.chambers || []).join(' & ');
      feed.push({ tone: 'gold', text: `#${ev.actorNumber} ${ev.actorName} OPENLY checked Chamber ${chList} (result private)` });
    } else if (ev.type === 'open_rotate') {
      feed.push({ tone: 'round', text: `#${ev.actorNumber} ${ev.actorName} OPENLY rotated 1 step ${ev.direction === 'cw' ? 'clockwise ↻' : 'anticlockwise ↺'}` });
    } else if (ev.type === 'open_move_bullet') {
      feed.push({ tone: 'round', text: `#${ev.actorNumber} ${ev.actorName} OPENLY attempted shift ${ev.fromLabel} → ${ev.toLabel} (result private)` });
    } else if (ev.type === 'secret_move') {
      feed.push({ tone: '', text: `#${ev.actorNumber} ${ev.actorName} performed a SECRET move` });
    } else if (ev.type === 'extra_open_bought') {
      feed.push({ tone: 'gold', text: `#${ev.actorNumber} ${ev.actorName} bought an extra OPEN move (−${ev.cost} pt at end)` });
    } else if (ev.type === 'shot_live') {
      feed.push({ tone: 'death', text: `BANG! Chamber ${ev.chamberLabel} eliminated #${ev.actorNumber} ${ev.actorName}` });
    } else if (ev.type === 'shot_blank') {
      feed.push({ tone: 'round', text: `CLICK — Chamber ${ev.chamberLabel} spared #${ev.actorNumber} ${ev.actorName}` });
    } else if (ev.type === 'firing_started') {
      feed.push({ tone: 'death', text: `Modifications locked! Host fires clockwise from #1 → #${m}.` });
    }
  }

  return {
    stepLabel,
    hint,
    primaryAction,
    stats,
    feed,
    roster: activePlayers(state)
      .sort(comparePlayersForRank)
      .map((p, i) => ({
        rank: i + 1,
        name: `#${p.number} ${p.name}`,
        sub: p.alive ? `${p.survivals} blank${p.survivals === 1 ? '' : 's'} survived` : `Eliminated Rd ${p.deathRound ?? '—'}`,
        right: p.alive ? 'ALIVE' : 'OUT',
      })),
  };
}

export function publicView(state, ctx = {}) {
  if (ctx.phase === 'dealing' || state.round === 0) {
    return {
      phase: 'dealing',
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      drawnCount: ctx.drawnCount ?? 0,
      players: [],
      cylinder: null,
      host: {
        hint: `Everyone taps their phone to draw Seat #1–#${state.order.length}. Chamber A starts aimed at #1, B at #2, etc. Begin Round 1 once all draw.`,
      },
    };
  }

  const slot = state.step === 'modify' ? state.turnSchedule[state.turnCursor] : null;
  const cur = state.currentPlayerId ? state.players[state.currentPlayerId] : null;
  return {
    phase: state.ended ? 'ended' : 'playing',
    ended: state.ended,
    round: state.round,
    step: state.step,
    pass: slot?.pass ?? null,
    turnNumber: state.step === 'modify' ? state.turnCursor + 1 : 0,
    turnTotal: state.turnSchedule.length,
    currentTurnActed: !!state.currentTurnActed,
    currentPlayer: cur ? { id: cur.id, name: cur.name, number: cur.number } : null,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    roundMs: state.roundMs,
    timer: state.timer,
    cylinder: buildPublicCylinder(state),
    players: publicPlayersList(state),
    lastRoundSummary: state.lastRoundSummary,
    events: state.events,
    host: hostSummary(state),
    result: state.ended ? state.result : null,
  };
}

export function playerView(state, playerId, ctx = {}) {
  const actor = state.players[playerId];
  if (!actor) return null;

  if (ctx.phase === 'dealing' || state.round === 0) {
    return {
      phase: 'dealing',
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      drawn: !!ctx.drawn,
      drawnCount: ctx.drawnCount ?? 0,
      you: ctx.drawn
        ? {
            id: actor.id,
            name: actor.name,
            number: actor.number,
            startingChamber: chamberLabel(actor.number - 1),
          }
        : null,
    };
  }

  const pub = publicView(state, ctx);
  const isTurn = !state.ended && state.step === 'modify' && state.currentPlayerId === playerId && actor.alive && !actor.excluded;
  const availPts = availableGamePoints(actor);

  return {
    ...pub,
    you: {
      id: actor.id,
      name: actor.name,
      number: actor.number,
      alive: actor.alive,
      excluded: actor.excluded,
      deathRound: actor.deathRound,
      survivals: actor.survivals,
      isCurrentTurn: isTurn,
      hasActedThisTurn: isTurn ? !!state.currentTurnActed : false,
      openMovesLeft: actor.openMovesLeft,
      secretMovesLeft: actor.secretMovesLeft,
      extraOpenBought: actor.extraOpenBought,
      extraSecretBought: actor.extraSecretBought,
      availableGamePoints: availPts,
      spentPoints: actor.spentPoints,
      canBuyExtraOpen: isTurn && availPts >= EXTRA_OPEN_COST,
      canBuyExtraSecret: isTurn && availPts >= EXTRA_SECRET_COST,
      extraOpenCost: EXTRA_OPEN_COST,
      extraSecretCost: EXTRA_SECRET_COST,
      secretLog: (actor.secretLog || []).slice(-12),
    },
  };
}

export function describePlayerAction(state, playerId, action, result = {}) {
  const actor = state?.players?.[playerId];
  if (!actor || !action) return null;
  const vis = action.visibility === 'secret' ? 'SECRET' : 'OPEN';
  switch (action.type) {
    case 'buy_extra_open':
      return { kind: 'buy', text: `bought +1 extra OPEN move (${EXTRA_OPEN_COST} pt)` };
    case 'buy_extra_secret':
      return { kind: 'secret', text: `secretly bought +1 extra SECRET move (${EXTRA_SECRET_COST} pts)` };
    case 'peek': {
      const txt = (result.results || []).map((r) => `${r.label}=${r.state}`).join(', ');
      return { kind: action.visibility === 'secret' ? 'secret' : 'peek', text: `[${vis}] peeked ${txt || 'chambers'}` };
    }
    case 'rotate':
      return { kind: action.visibility === 'secret' ? 'secret' : 'rotate', text: `[${vis}] rotated cylinder 1 step ${action.direction}` };
    case 'move_bullet':
      return {
        kind: action.visibility === 'secret' ? 'secret' : 'move',
        text: `[${vis}] move bullet ${result.fromLabel || '?'} → ${result.toLabel || '?'} (${result.moved ? 'moved' : 'empty/blocked'})`,
      };
    case 'end_turn':
    case 'pass_turn':
      return { kind: 'turn', text: result.skipped ? 'passed their turn' : 'ended their turn' };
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
