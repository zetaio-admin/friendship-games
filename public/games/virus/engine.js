// The Virus Game — pure rules engine (no I/O, no sockets, deterministic given inputs).
// The Virus Game rules engine, adapted for 7+ phone players (no upper limit).
//
// Terminology: rewards are called "points" (the show calls them Pieces).

export const ROLE = Object.freeze({
  TERRORIST: 'terrorist',
  CITIZEN: 'citizen',
  RESEARCHER: 'researcher',
  JOURNALIST: 'journalist',
  OFFICER: 'officer',
  FANATIC: 'fanatic',
});

export const TEAM = Object.freeze({
  TERRORIST: 'terrorist',
  CITIZEN: 'citizen',
  NEUTRAL: 'neutral',
});

export const ROLE_NAMES = Object.freeze({
  terrorist: 'Terrorist',
  citizen: 'Ordinary Citizen',
  researcher: 'Researcher',
  journalist: 'Journalist',
  officer: 'Officer',
  fanatic: 'Fanatic',
});

export const MIN_PLAYERS = 7;
export const MAX_PLAYERS = Infinity;
// Eight-player games end at the end of this round: any living Terrorist wins,
// otherwise the Citizens win.
export const EIGHT_PLAYER_ROUND_CAP = 7;

// Sealed role guess scoring (one guess per player per game, resolved at the end):
//   correct → guesser +2, guessed player −1;  wrong → guesser −1.
export const GUESS_CORRECT_BONUS = 2;
export const GUESS_TARGET_PENALTY = -1;
export const GUESS_WRONG_PENALTY = -1;
// Secret Keeper bonus: every player who was correctly guessed the FEWEST times
// (0 if nobody guessed their role right) receives this many points at game end.
export const SECRET_KEEPER_BONUS = 3;

/**
 * Role composition by player count — scales with the table (no upper limit).
 * Base at 8 players is the classic 2 Terrorists, 2 Researchers, 1 Journalist,
 * 1 Officer and 2 Ordinary Citizens (one secret antibody holder). Above that:
 *  - Terrorists:  1 extra per 6 players (max 2, +1 at 18, 24, 30…)
 *  - Researchers: 1 extra per 5 players (2 at 8–14, 3 at 15–19, 4 at 20–24…); 1 at 7
 *  - Journalists: 1 extra per 8 players (1 at 7–15, 2 at 16–23, 3 at 24…)
 *  - Officers:    1 extra per 8 players (1 at 7–15, 2 at 16–23, 3 at 24…)
 *  - Fanatics:    0 at 7–8; then 1 + 1 per extra 8 players from 9 (1 at 9–16, 2 at 17–24…)
 *  - Ordinary Citizens fill the rest (always at least 2 so the antibody holder stays hidden).
 * One Ordinary Citizen is always the secret antibody holder.
 */
export function roleTableFor(n) {
  n = Number(n);
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Player count must be at least ${MIN_PLAYERS}.`);
  }
  const terrorist = Math.max(2, Math.floor(n / 6));
  const researcher = n === 7 ? 1 : Math.max(2, Math.floor(n / 5));
  const journalist = Math.max(1, Math.floor(n / 8));
  const officer = Math.max(1, Math.floor(n / 8));
  const fanatic = n >= 9 ? Math.max(1, Math.floor((n - 1) / 8)) : 0;
  const citizen = n - (terrorist + researcher + journalist + officer + fanatic);
  return { terrorist, citizen, researcher, journalist, officer, fanatic };
}

export const meta = {
  id: 'virus',
  title: 'The Virus Game',
  tagline: 'A battle of wits, whispers, and infection.',
  description:
    "Hidden Terrorists release a virus that spreads along a circle of numbers while Citizens race to develop a cure — and neutral roles chase points of their own.",
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '7+ players',
  durationLabel: '45–120 min',
  accent: '#e5484d',
  tournament: { minBatchSize: 7, idealBatchSize: 10, maxBatchSize: 12 },
  optionDefs: [
    {
      key: 'roundMinutes',
      label: 'Round length',
      type: 'select',
      default: 60,
      choices: [
        { value: 10, label: '10 minutes' },
        { value: 20, label: '20 minutes' },
        { value: 30, label: '30 minutes' },
        { value: 40, label: '40 minutes' },
        { value: 60, label: '60 minutes (1 hour)' },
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

const ok = (extra) => ({ ok: true, ...(extra || {}) });
const fail = (error) => ({ ok: false, error });

function ordered(state) {
  return state.order.map((id) => state.players[id]);
}

function pushEvent(state, ev, ts = Date.now()) {
  const e = { id: ++state.seq, ts, ...ev };
  state.events.push(e);
  return e;
}

// Public TV hint emitted after a successful player action. Secret actions are
// announced only generically (no actor, no target, no ability). A sealed role
// guess is NOT announced as a secret action: the TV states which player's role
// was guessed (never the guesser, never the guessed role).
function emitActionHint(state, playerId, action, now) {
  if (!action) return;
  if (action.type === 'guess') {
    const target = state.players[action.targetId];
    if (!target) return;
    pushEvent(
      state,
      {
        type: 'role_guess',
        round: state.round,
        targetId: target.id,
        targetNumber: target.number,
        targetName: target.name,
      },
      now,
    );
    return;
  }
  pushEvent(state, { type: 'secret_action', round: state.round }, now);
}

function addNotice(state, to, notice, ts = Date.now()) {
  const n = { id: ++state.seq, to, ts, ...notice };
  state.notices.push(n);
  return n;
}

function deathInfo(p) {
  // Public death info: name, number, character. Antibody status is NEVER included.
  return { playerId: p.id, name: p.name, number: p.number, role: p.role };
}

function countInfected(state) {
  return ordered(state).filter((p) => p.alive && p.infected).length;
}

function teamOf(role) {
  if (role === 'terrorist') return TEAM.TERRORIST;
  if (role === 'citizen' || role === 'researcher' || role === 'journalist') return TEAM.CITIZEN;
  return TEAM.NEUTRAL;
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  const table = roleTableFor(n);

  const deck = [];
  for (const [role, count] of Object.entries(table)) {
    for (let i = 0; i < count; i++) deck.push(role);
  }
  if (deck.length !== n) throw new Error('Role table does not match player count.');

  const roles = shuffle(deck, rng);
  const numbers = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );

  const roundMinutes = Number(options.roundMinutes) || 60;
  const state = {
    gameId: 'virus',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0,
    roundMs: Math.round(roundMinutes * 60_000),
    timer: { endsAt: null, remainingMs: null, paused: false },
    roleTable: table,
    players: {},
    byNumber: {},
    order: [],
    virus: {
      used: false,
      seeded: false,
      seedNumber: null,
      seedRound: null,
      frontCW: null,
      frontCCW: null,
      stoppedCW: false,
      stoppedCCW: false,
    },
    research: { progress: 0, attempts: {}, resolved: [], cureRound: null },
    // Sealed role guesses: one per player per game, resolved at game end.
    guesses: [],
    events: [],
    notices: [],
    seq: 0,
    lastInfectedCount: null,
    // Between rounds the clock stops and the game waits for the host to start
    // the next round (host action { type: 'startRound' }).
    awaitingNextRound: false,
    awaitingRound: null,
    result: null,
  };

  players.forEach((pl, i) => {
    const role = roles[i];
    const number = numbers[i];
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      number,
      role,
      team: teamOf(role),
      antibody: false,
      alive: true,
      deathRound: null,
      deathCause: null,
      killedByOfficer: false,
      bulletUsed: false,
      antidoteUsed: false,
      officerLastShotRound: 0,
      journalistLastInvestigatedRound: 0,
      testUsed: false,
      testResults: [],
      infected: false,
      infectedRound: null,
    };
  });

  // One ordinary citizen secretly carries antibodies. Even they do not know.
  const citizens = Object.values(state.players).filter((p) => p.role === 'citizen');
  const holder = citizens[Math.floor(rng() * citizens.length)];
  holder.antibody = true;

  state.order = Object.values(state.players)
    .sort((a, b) => a.number - b.number)
    .map((p) => p.id);
  for (const p of Object.values(state.players)) state.byNumber[p.number] = p.id;

  return state;
}

// ---------------------------------------------------------------------------
// Round lifecycle
// ---------------------------------------------------------------------------

export function beginRound1(state, now = Date.now()) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.round !== 0) throw new Error('Round 1 has already begun.');
  state.startedAt = now;
  state.round = 1;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.timer = { endsAt: now + state.roundMs, remainingMs: null, paused: false };
  pushEvent(
    state,
    {
      type: 'round_started',
      round: 1,
      cureProgress: 0,
      progressed: false,
      completed: false,
      virusDeaths: [],
      infectedCount: null,
    },
    now,
  );
}

function killPlayer(state, target, cause, round, ts) {
  if (!target.alive) return false;
  target.alive = false;
  target.deathRound = round;
  target.deathCause = cause;
  target.infected = false;
  target.infectedRound = null;
  if (target.role === 'terrorist') target.killedByOfficer = cause === 'officer';
  addNotice(state, target.id, { type: 'you_died', round, role: target.role }, ts);
  return true;
}

function endGame(state, { winner, reason, round }, now) {
  if (state.ended) return;
  state.ended = true;
  state.endedAt = now;
  state.round = round;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.result = computeResult(state, { winner, reason, round });
  pushEvent(state, { type: 'game_over', round, winner, reason }, now);
}

function checkWin(state, round, now) {
  if (state.ended) return true;
  const all = ordered(state);
  // 1. All Terrorists dead → Citizens win immediately.
  const aliveTerrorists = all.filter((p) => p.role === 'terrorist' && p.alive);
  if (aliveTerrorists.length === 0) {
    endGame(state, { winner: 'citizens', reason: 'terrorists_dead', round }, now);
    return true;
  }
  // 2. All citizens dead — every Ordinary Citizen (including the antibody
  // holder) and every special citizen (Researcher, Journalist) → Terrorists
  // win immediately. Neutral roles (Officer, Fanatic) do not keep the game alive.
  const aliveCitizens = all.filter((p) => p.team === 'citizen' && p.alive);
  if (aliveCitizens.length === 0) {
    endGame(state, { winner: 'terrorists', reason: 'citizens_dead', round }, now);
    return true;
  }
  return false;
}

/**
 * Ends the current round and resolves its results, in the show's order:
 *  1. Antibody holder recovers from any infection.
 *  2. Cure-development mission from the round that just ended resolves.
 *     (Cure completed → Citizens win immediately.)
 *  3. Virus spreads one step outward in each unstopped direction (skipping dead players).
 *  4. Infected players who were infected two rounds ago die.
 *  5. The clock stops and the public round-results announcement is emitted. The
 *     next round does NOT start by itself: the host presses "Start next round"
 *     (host action { type: 'startRound' } → startNextRound).
 *  6. Win conditions are checked again.
 */
export function resolveRound(state, now = Date.now()) {
  if (state.ended || state.round < 1 || state.awaitingNextRound) return;

  const prevRound = state.round;
  const newRound = prevRound + 1;
  const N = state.order.length;

  // Public infected status for the round that just concluded: the carriers during
  // that round, captured BEFORE the next round's spread and virus deaths are
  // applied. (Seeded in round 1 → 1 infected at end of round 1; the two new
  // neighbours are infected at the START of round 2 → 3 at end of round 2.)
  const infectedCountAtRoundEnd = countInfected(state);

  // 1. Antibody holder recovers after each round.
  for (const p of ordered(state)) {
    if (p.antibody && p.infected) {
      p.infected = false;
      p.infectedRound = null;
    }
  }

  // 2. Resolve pending cure-development mission.
  const attempt = state.research.attempts[prevRound];
  let progressed = false;
  if (attempt) {
    const target = state.players[attempt.targetId];
    const success = !!(target && target.alive && target.antibody);
    if (success) {
      state.research.progress += 1;
      progressed = true;
    }
    state.research.resolved.push({
      round: prevRound,
      targetId: attempt.targetId,
      byId: attempt.byId,
      success,
    });
  }

  state.round = newRound;

  if (state.research.progress >= 2) {
    state.research.cureRound = newRound;
    state.lastInfectedCount = infectedCountAtRoundEnd;
    pushEvent(
      state,
      {
        type: 'round_ended',
        round: prevRound,
        nextRound: newRound,
        cureProgress: 2,
        progressed: true,
        completed: true,
        virusDeaths: [],
        infectedCount: infectedCountAtRoundEnd,
      },
      now,
    );
    endGame(state, { winner: 'citizens', reason: 'cure', round: newRound }, now);
    return;
  }

  // 3. Spread the virus one step in each direction.
  if (state.virus.seeded && state.virus.seedRound < newRound) {
    for (const dir of ['CW', 'CCW']) {
      if (state.virus['stopped' + dir]) continue;
      const front = state.virus['front' + dir];
      let num = front;
      let found = null;
      for (let step = 0; step < N; step++) {
        num = dir === 'CW' ? (num % N) + 1 : (((num - 2) % N) + N) % N + 1;
        const candidate = state.players[state.byNumber[num]];
        if (!candidate.alive) continue; // dead players are skipped
        if (candidate.infected) {
          found = null; // reached an already-infected player: this direction ends
          break;
        }
        found = candidate;
        break;
      }
      if (found) {
        found.infected = true;
        found.infectedRound = newRound;
        state.virus['front' + dir] = found.number;
      } else {
        state.virus['stopped' + dir] = true;
      }
    }
  }

  // 4. Virus deaths: infected in round R → dies at the start of round R + 2.
  const virusDeaths = [];
  for (const p of ordered(state)) {
    if (p.alive && p.infected && !p.antibody && p.infectedRound <= newRound - 2) {
      killPlayer(state, p, 'virus', newRound, now);
      virusDeaths.push(deathInfo(p));
    }
  }

  // 5. Stop the clock, announce this round's results, and wait for the host.
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.lastInfectedCount = infectedCountAtRoundEnd;
  state.awaitingNextRound = true;
  state.awaitingRound = newRound;
  pushEvent(
    state,
    {
      type: 'round_ended',
      round: prevRound,
      nextRound: newRound,
      cureProgress: state.research.progress,
      progressed,
      completed: false,
      virusDeaths,
      infectedCount: infectedCountAtRoundEnd,
    },
    now,
  );

  // 6. Win check (virus deaths can end the game).
  if (checkWin(state, newRound, now)) return;

  // 7. Eight-player games end at the end of round 7: any living Terrorist wins,
  // otherwise the Citizens win.
  if (N === 8 && prevRound >= EIGHT_PLAYER_ROUND_CAP) {
    const terroristAlive = ordered(state).some((p) => p.role === 'terrorist' && p.alive);
    endGame(
      state,
      terroristAlive
        ? { winner: 'terrorists', reason: 'round_limit', round: prevRound }
        : { winner: 'citizens', reason: 'round_limit', round: prevRound },
      now,
    );
  }
}

/**
 * Convenience for simulations/tests: resolve the current round and immediately
 * start the next one. The live host flow uses resolveRound + startNextRound
 * (host actions endRound then startRound) so the host controls each round.
 */
export function advanceRound(state, now = Date.now()) {
  if (state.ended || state.round < 1 || state.awaitingNextRound) return;
  resolveRound(state, now);
  if (!state.ended && state.awaitingNextRound) startNextRound(state, now);
}

/** Starts the round that is waiting after a finished round (host action `startRound`). */
export function startNextRound(state, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  if (!state.awaitingNextRound) return fail('There is no round waiting to start.');
  const round = state.awaitingRound ?? state.round;
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.round = round;
  state.timer = { endsAt: now + state.roundMs, remainingMs: null, paused: false };
  pushEvent(
    state,
    {
      type: 'round_started',
      round,
      cureProgress: state.research.progress,
      progressed: false,
      completed: false,
      virusDeaths: [],
      infectedCount: countInfected(state),
    },
    now,
  );
  return ok();
}

export function onTimer(state, now = Date.now()) {
  if (state.ended || state.round < 1 || state.awaitingNextRound) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;
  resolveRound(state, now);
}

export function handleHostAction(state, action, now = Date.now()) {
  const type = action?.type;
  if (type === 'startRound') return startNextRound(state, now);
  if (type === 'pause' || type === 'resume') {
    if (state.ended) return fail('The game has ended.');
    if (state.round < 1) return fail('The game has not started yet.');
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
    if (state.round < 1) return fail('The game has not started yet.');
    if (state.awaitingNextRound) return fail('The round is over — start the next round.');
    resolveRound(state, now);
    return ok();
  }
  return fail('Unknown host action.');
}

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------

export function handleAction(state, playerId, action, now = Date.now()) {
  if (!action || typeof action !== 'object') return fail('Invalid action.');
  if (state.ended) return fail('The game has ended.');
  if (state.round < 1) return fail('The game has not started yet.');
  if (state.awaitingNextRound) return fail('Waiting for the host to start the next round.');
  const actor = state.players[playerId];
  if (!actor) return fail('Unknown player.');
  if (!actor.alive) return fail('You have been eliminated. You can no longer take actions.');

  let res;
  switch (action.type) {
    case 'use_virus':
      res = actUseVirus(state, actor, action, now);
      break;
    case 'use_bullet':
      res = actUseBullet(state, actor, action, now);
      break;
    case 'use_antidote':
      res = actUseAntidote(state, actor, action, now);
      break;
    case 'shoot':
      res = actShoot(state, actor, action, now);
      break;
    case 'investigate':
      res = actInvestigate(state, actor, action, now);
      break;
    case 'research':
      res = actResearch(state, actor, action, now);
      break;
    case 'test':
      res = actTest(state, actor, action, now);
      break;
    case 'guess':
      res = actGuess(state, actor, action, now);
      break;
    default:
      return fail('Unknown action.');
  }
  if (res && res.ok) emitActionHint(state, playerId, action, now);
  return res;
}

function notifyTerrorists(state, actor, notice, extra = {}, now) {
  for (const t of ordered(state)) {
    if (t.role === 'terrorist' && t.alive) {
      addNotice(
        state,
        t.id,
        { ...notice, ...extra, byYou: t.id === actor.id, byName: actor.name },
        now,
      );
    }
  }
}

function actUseVirus(state, actor, action, now) {
  if (actor.role !== 'terrorist') return fail('Only Terrorists can release the virus.');
  if (state.virus.used) return fail('The virus has already been released.');
  const target = state.players[action.targetId];
  if (!target || !target.alive) return fail('Choose a player who is still alive.');

  state.virus.used = true;
  if (!target.infected) {
    state.virus.seeded = true;
    state.virus.seedNumber = target.number;
    state.virus.seedRound = state.round;
    state.virus.frontCW = target.number;
    state.virus.frontCCW = target.number;
    state.virus.stoppedCW = false;
    state.virus.stoppedCCW = false;
    target.infected = true;
    target.infectedRound = state.round;
  }
  notifyTerrorists(
    state,
    actor,
    {
      type: 'virus_released',
      round: state.round,
      targetId: target.id,
      targetName: target.name,
      targetNumber: target.number,
    },
    {},
    now,
  );
  return ok();
}

function actUseBullet(state, actor, action, now) {
  if (actor.role !== 'terrorist') return fail('Only Terrorists carry a bullet.');
  if (actor.bulletUsed) return fail('You have already used your bullet.');
  const target = state.players[action.targetId];
  if (!target || !target.alive) return fail('Choose a player who is still alive.');
  if (target.id === actor.id) return fail('You cannot shoot yourself.');

  actor.bulletUsed = true;
  killPlayer(state, target, 'terrorist', state.round, now);
  pushEvent(state, { type: 'death', round: state.round, deaths: [deathInfo(target)] }, now);
  notifyTerrorists(
    state,
    actor,
    {
      type: 'bullet_fired',
      round: state.round,
      targetId: target.id,
      targetName: target.name,
      targetNumber: target.number,
    },
    {},
    now,
  );
  checkWin(state, state.round, now);
  return ok();
}

function actUseAntidote(state, actor, action, now) {
  if (actor.role !== 'terrorist') return fail('Only Terrorists carry an antidote.');
  if (actor.antidoteUsed) return fail('You have already used your antidote.');
  const target = state.players[action.targetId];
  if (!target || !target.alive) return fail('Choose a player who is still alive.');

  actor.antidoteUsed = true;
  const wasInfected = !!target.infected;
  const infectionRound = wasInfected ? target.infectedRound : null;
  const stopped = [];
  if (wasInfected) {
    target.infected = false;
    target.infectedRound = null;
    const v = state.virus;
    // Only an antidote given during the round the player was infected halts the spread.
    if (infectionRound === state.round && v.seeded) {
      if (target.number === v.frontCW && !v.stoppedCW) {
        v.stoppedCW = true;
        stopped.push('CW');
      }
      if (target.number === v.frontCCW && !v.stoppedCCW) {
        v.stoppedCCW = true;
        stopped.push('CCW');
      }
    }
  }
  notifyTerrorists(
    state,
    actor,
    {
      type: 'antidote_used',
      round: state.round,
      targetId: target.id,
      targetName: target.name,
      targetNumber: target.number,
    },
    {},
    now,
  );
  // `antidote` is privileged outcome metadata for the action log (never sent to phones/TV).
  return ok({ antidote: { wasInfected, stopped, infectionRound } });
}

function actShoot(state, actor, action, now) {
  if (actor.role !== 'officer') return fail('Only the Officer can shoot.');
  if (actor.officerLastShotRound === state.round) return fail('You may only shoot once per round.');
  const target = state.players[action.targetId];
  if (!target || !target.alive) return fail('Choose a player who is still alive.');
  if (target.id === actor.id) return fail('You cannot shoot yourself.');

  actor.officerLastShotRound = state.round;
  killPlayer(state, target, 'officer', state.round, now);
  pushEvent(state, { type: 'death', round: state.round, deaths: [deathInfo(target)] }, now);
  addNotice(
    state,
    actor.id,
    {
      type: 'shot_fired',
      round: state.round,
      targetId: target.id,
      targetName: target.name,
      targetNumber: target.number,
    },
    now,
  );
  checkWin(state, state.round, now);
  return ok();
}

function actInvestigate(state, actor, action, now) {
  if (actor.role !== 'journalist') return fail('Only the Journalist can investigate.');
  if (actor.journalistLastInvestigatedRound === state.round) {
    return fail('You may only investigate once per round.');
  }
  const target = state.players[action.targetId];
  if (!target || !target.alive) return fail('Choose a player who is still alive.');
  if (target.id === actor.id) return fail('Choose another player to investigate.');

  actor.journalistLastInvestigatedRound = state.round;
  addNotice(
    state,
    actor.id,
    {
      type: 'investigation_result',
      round: state.round,
      targetId: target.id,
      targetName: target.name,
      targetNumber: target.number,
      role: target.role, // Antibody status is never revealed — even the holder shows as Ordinary Citizen.
    },
    now,
  );
  return ok();
}

function actResearch(state, actor, action, now) {
  if (actor.role !== 'researcher') return fail('Only Researchers can work on the cure.');
  if (state.research.attempts[state.round]) {
    return fail('Your team has already carried out a cure-development mission this round.');
  }
  const target = state.players[action.targetId];
  if (!target || !target.alive) return fail('Choose a player who is still alive.');

  state.research.attempts[state.round] = { targetId: target.id, byId: actor.id };
  for (const r of ordered(state)) {
    if (r.role === 'researcher' && r.alive) {
      addNotice(
        state,
        r.id,
        {
          type: 'research_submitted',
          round: state.round,
          targetId: target.id,
          targetName: target.name,
          targetNumber: target.number,
          byYou: r.id === actor.id,
          byName: actor.name,
        },
        now,
      );
    }
  }
  return ok();
}

function actTest(state, actor, action, now) {
  if (actor.testUsed) return fail('You have already used your test.');
  actor.testUsed = true;
  const positive = actor.infected;
  actor.testResults.push({ round: state.round, positive });
  addNotice(state, actor.id, { type: 'test_result', round: state.round, positive }, now);
  return ok();
}

// Sealed role guess — the incentive against telling people your identity.
// One guess per player per game. It is locked in during the round, never revealed
// publicly until the end of the game, and scored with the final points:
//   correct → guesser +2, guessed player −1
//   wrong   → guesser −1
function actGuess(state, actor, action, now) {
  if (!Array.isArray(state.guesses)) state.guesses = [];
  if (state.guesses.some((g) => g.guesserId === actor.id)) {
    return fail('You have already used your one sealed guess.');
  }
  const target = state.players[action.targetId];
  if (!target || !target.alive) return fail('Choose a player who is still alive.');
  if (target.id === actor.id) return fail('You cannot guess your own role.');
  if ((actor.role === 'terrorist' || actor.role === 'researcher') && target.role === actor.role) {
    return fail("You cannot guess your partner's role.");
  }
  const role = action.role;
  if (!Object.prototype.hasOwnProperty.call(ROLE_NAMES, role) || !(state.roleTable[role] > 0)) {
    return fail('Choose a valid character for this game.');
  }
  state.guesses.push({
    guesserId: actor.id,
    targetId: target.id,
    role,
    round: state.round,
    ts: now,
  });
  addNotice(
    state,
    actor.id,
    {
      type: 'guess_submitted',
      round: state.round,
      targetId: target.id,
      targetName: target.name,
      targetNumber: target.number,
      role,
    },
    now,
  );
  return ok();
}

// ---------------------------------------------------------------------------
// Scoring
// ---------------------------------------------------------------------------

/**
 * Points:
 *  - Terrorists: 4 points each if the Terrorists win (even if dead).
 *  - Citizens (Ordinary Citizens, Researchers, Journalist): 1 point each if Citizens win.
 *      +1 for surviving Ordinary Citizens; +1 for a surviving Journalist;
 *      +1 for Researchers if the cure was developed.
 *  - Officer (neutral): ONLY if the Officer personally shot every Terrorist (1 in a
 *      6-player game, both in 7–12 player games). 4 points if the last Terrorist kill
 *      is by round 2, then −1 per round: 3 (R3), 2 (R4), 1 (R5), 0 (R6+).
 *      If any Terrorist dies another way, the Officer scores 0.
 *  - Fanatic (neutral): points for dying, from ANY cause, in round 1 / 2–3 / 4 / 5+ → 3 / 2 / 1 / 0.
 */
/**
 * Structured explanation of how the game was won. Shown on the final screens
 * (TV + phones) and safe to reveal once the game has ended: every character,
 * death cause, round and cure mission is public at this point.
 */
function buildWinInfo(state, { winner, reason, round }) {
  const all = ordered(state);
  const compact = (p) => ({ id: p.id, name: p.name, number: p.number, role: p.role });
  const terrorists = all.filter((p) => p.role === 'terrorist');
  const citizens = all.filter((p) => p.team === 'citizen');
  const neutrals = all.filter((p) => p.team === 'neutral');

  const deadTerrorists = terrorists
    .filter((p) => !p.alive)
    .map((p) => ({
      ...compact(p),
      round: p.deathRound ?? null,
      cause: p.deathCause || 'unknown',
      byOfficer: !!p.killedByOfficer,
    }));
  const aliveTerrorists = terrorists.filter((p) => p.alive).map(compact);

  const deadCitizens = citizens
    .filter((p) => !p.alive)
    .map((p) => ({
      ...compact(p),
      round: p.deathRound ?? null,
      cause: p.deathCause || 'unknown',
    }));
  const aliveCitizens = citizens.filter((p) => p.alive).map(compact);
  const citizensByCause = { virus: 0, officer: 0, terrorist: 0, excluded: 0, unknown: 0 };
  for (const p of deadCitizens) {
    const key = Object.prototype.hasOwnProperty.call(citizensByCause, p.cause) ? p.cause : 'unknown';
    citizensByCause[key] += 1;
  }

  const research = state.research || {};
  const resolved = Array.isArray(research.resolved) ? research.resolved : [];
  const missionRow = (m) => {
    const target = state.players?.[m.targetId];
    const by = state.players?.[m.byId];
    return {
      round: m.round,
      targetId: m.targetId,
      targetName: target?.name ?? null,
      targetNumber: target?.number ?? null,
      byId: m.byId,
      byName: by?.name ?? null,
      byNumber: by?.number ?? null,
    };
  };
  const successes = resolved.filter((m) => m.success).map(missionRow);
  const failures = resolved.filter((m) => !m.success).length;
  const holder = all.find((p) => p.antibody) || null;
  const progress = Number(research.progress) || 0;

  return {
    winner,
    reason,
    round,
    terrorists: {
      total: terrorists.length,
      alive: aliveTerrorists,
      dead: deadTerrorists,
    },
    citizens: {
      total: citizens.length,
      aliveCount: aliveCitizens.length,
      deadCount: deadCitizens.length,
      alive: aliveCitizens,
      dead: deadCitizens,
      deathsByCause: citizensByCause,
    },
    neutrals: {
      total: neutrals.length,
      alive: neutrals.filter((p) => p.alive).map(compact),
    },
    cure: {
      developed: reason === 'cure' || progress >= 2,
      progress,
      completedRound: research.cureRound ?? null,
      researchers: all.filter((p) => p.role === 'researcher').map(compact),
      successes,
      failures,
      antibodyHolder: holder
        ? { ...compact(holder), alive: holder.alive, deathRound: holder.deathRound ?? null, deathCause: holder.deathCause || null }
        : null,
    },
    roundCap: all.length === 8 ? EIGHT_PLAYER_ROUND_CAP : null,
  };
}

export function computeResult(state, { winner, reason, round }) {
  const all = ordered(state);
  const points = {};
  const breakdown = {};
  for (const p of all) {
    points[p.id] = 0;
    breakdown[p.id] = [];
  }
  const add = (p, value, label) => {
    if (!value || !p || p.excluded) return;
    points[p.id] += value;
    breakdown[p.id].push({ label, value });
  };

  const terrorists = all.filter((p) => p.role === 'terrorist');
  const cureDeveloped = state.research.progress >= 2;

  if (winner === 'citizens') {
    for (const p of all.filter((x) => x.team === 'citizen')) {
      add(p, 1, 'Citizens win');
      if (p.role === 'citizen' && p.alive) add(p, 1, 'Survival bonus');
      if (p.role === 'journalist' && p.alive) add(p, 1, 'Survived as Journalist');
      if (p.role === 'researcher' && cureDeveloped) add(p, 1, 'Cure developed');
    }
  }

  if (winner === 'terrorists') {
    for (const p of terrorists) add(p, 4, 'Terrorists win');
  }

  // Sealed role guesses: correct → guesser +2, target −1; wrong → guesser −1.
  const guesses = (state.guesses || []).map((g) => {
    const guesser = state.players[g.guesserId];
    const target = state.players[g.targetId];
    if (!guesser || !target || guesser.excluded || target.excluded) return null;
    const correct = g.role === target.role;
    if (correct) {
      add(guesser, GUESS_CORRECT_BONUS, `Correct role guess on #${target.number} ${target.name}`);
      add(target, GUESS_TARGET_PENALTY, `Role guessed correctly by #${guesser.number} ${guesser.name}`);
    } else {
      add(guesser, GUESS_WRONG_PENALTY, `Wrong role guess on #${target.number} ${target.name}`);
    }
    return {
      round: g.round,
      guesserId: guesser.id,
      guesserName: guesser.name,
      guesserNumber: guesser.number,
      targetId: target.id,
      targetName: target.name,
      targetNumber: target.number,
      role: g.role,
      correct,
      deltaGuesser: correct ? GUESS_CORRECT_BONUS : GUESS_WRONG_PENALTY,
      deltaTarget: correct ? GUESS_TARGET_PENALTY : 0,
    };
  }).filter(Boolean);

  // Secret Keeper bonus: reward the players whose character stayed the hardest to guess.
  // Count correct guesses made against each player; everyone tied for the fewest
  // (zero if nobody guessed their role right) receives SECRET_KEEPER_BONUS points.
  const correctAgainst = {};
  const scoredPlayers = all.filter((p) => !p.excluded);
  for (const p of all) correctAgainst[p.id] = 0;
  for (const g of guesses) {
    if (g.correct) correctAgainst[g.targetId] = (correctAgainst[g.targetId] || 0) + 1;
  }
  const minCorrect = scoredPlayers.length ? Math.min(...scoredPlayers.map((p) => correctAgainst[p.id])) : 0;
  const secretRecipients = scoredPlayers.filter((p) => correctAgainst[p.id] === minCorrect).map((p) => p.id);
  for (const id of secretRecipients) {
    add(state.players[id], SECRET_KEEPER_BONUS, 'Secret Keeper bonus (least-guessed role)');
  }

  const officer = all.find((p) => p.role === 'officer');
  if (
    officer &&
    terrorists.length > 0 &&
    terrorists.every((t) => t.killedByOfficer && !t.alive)
  ) {
    const secondKillRound = Math.max(...terrorists.map((t) => t.deathRound));
    const value = Math.min(4, Math.max(0, 6 - secondKillRound));
    if (value > 0) {
      add(
        officer,
        value,
        terrorists.length === 1
          ? `Personally killed the Terrorist by round ${secondKillRound}`
          : terrorists.length === 2
            ? `Personally killed both Terrorists by round ${secondKillRound}`
            : `Personally killed all ${terrorists.length} Terrorists by round ${secondKillRound}`,
      );
    }
  }

  const fanatic = all.find((p) => p.role === 'fanatic');
  if (fanatic && !fanatic.alive) {
    const r = fanatic.deathRound;
    const value = r === 1 ? 3 : r <= 3 ? 2 : r === 4 ? 1 : 0;
    if (value > 0) add(fanatic, value, `Died in round ${r}`);
  }

  return {
    winner,
    reason,
    round,
    endedAt: state.endedAt,
    win: buildWinInfo(state, { winner, reason, round }),
    cureDeveloped,
    points,
    breakdown,
    guesses,
    secretBonus: {
      points: SECRET_KEEPER_BONUS,
      minCorrectGuesses: minCorrect,
      recipients: secretRecipients,
      correctGuessesAgainst: correctAgainst,
    },
    players: all.map((p) => ({
      id: p.id,
      name: p.name,
      number: p.number,
      role: p.role,
      team: p.team,
      antibody: p.antibody,
      alive: p.alive,
      deathRound: p.deathRound,
      deathCause: p.deathCause,
      excluded: !!p.excluded,
      killedByOfficer: p.killedByOfficer,
      points: points[p.id],
      breakdown: breakdown[p.id],
    })),
  };
}

// ---------------------------------------------------------------------------
// Views (redacted, per audience)
// ---------------------------------------------------------------------------

function currentStats(state) {
  return {
    cureProgress: state.research.progress,
    infectedCount: state.lastInfectedCount,
    aliveCount: ordered(state).filter((p) => p.alive).length,
  };
}

function researchAttemptInfo(state) {
  const a = state.research.attempts[state.round];
  if (!a) return null;
  const t = state.players[a.targetId];
  if (!t) return null;
  return { targetId: t.id, targetName: t.name, targetNumber: t.number, byId: a.byId };
}

function teammatesFor(state, actor) {
  if (actor.role !== 'terrorist' && actor.role !== 'researcher') return [];
  return ordered(state)
    .filter((p) => p.role === actor.role && p.id !== actor.id)
    .map((p) => ({
      id: p.id,
      name: p.name,
      number: p.number,
      alive: p.alive,
      ...(actor.role === 'terrorist'
        ? { bulletAvailable: !p.bulletUsed, antidoteAvailable: !p.antidoteUsed }
        : {}),
    }));
}

/** Public view — safe to display on the TV or send to every client. Contains no secrets. */
export function publicView(state, ctx = {}) {
  if (ctx.phase === 'dealing') {
    return {
      phase: 'dealing',
      round: 0,
      roundMs: state.roundMs,
      timer: state.timer,
      roleTable: state.roleTable,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
    };
  }
  return {
    phase: state.ended ? 'ended' : 'playing',
    started: state.round >= 1,
    ended: state.ended,
    round: state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    roundMs: state.roundMs,
    timer: state.timer,
    roleTable: state.roleTable,
    current: currentStats(state),
    players: ordered(state).map((p) => ({
      id: p.id,
      name: p.name,
      number: p.number,
      alive: p.alive,
      deathRound: p.deathRound,
      role: p.alive ? null : p.role, // character is revealed on death only
    })),
    events: state.events,
    result: state.ended ? state.result : null,
  };
}

/** Private view for one player. Never contains another player's secret or even their own antibody status. */
export function playerView(state, playerId, ctx = {}) {
  const actor = state.players[playerId];
  if (!actor) return null;

  if (ctx.phase === 'dealing') {
    const view = {
      phase: 'dealing',
      round: 0,
      roundMs: state.roundMs,
      timer: state.timer,
      roleTable: state.roleTable,
      drawn: !!ctx.drawn,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      you: null,
      teammates: [],
    };
    if (ctx.drawn) {
      view.you = {
        id: actor.id,
        name: actor.name,
        number: actor.number,
        role: actor.role,
        team: actor.team,
        alive: true,
      };
      view.teammates = teammatesFor(state, actor).map((t) => ({
        id: t.id,
        name: t.name,
        number: t.number,
        alive: t.alive,
      }));
    }
    return view;
  }

  const ended = state.ended;
  const you = {
    id: actor.id,
    name: actor.name,
    number: actor.number,
    role: actor.role,
    team: actor.team,
    alive: actor.alive,
    deathRound: actor.deathRound,
    deathCause: actor.deathCause,
    testAvailable: !actor.testUsed,
    canAct: !ended && actor.alive && !state.awaitingNextRound,
  };
  if (actor.role === 'terrorist') {
    you.bulletAvailable = !actor.bulletUsed;
    you.antidoteAvailable = !actor.antidoteUsed;
    you.virusUsed = state.virus.used;
  }
  if (actor.role === 'researcher') {
    const attempt = researchAttemptInfo(state);
    you.researchAvailable = !ended && actor.alive && !attempt && !state.awaitingNextRound;
    you.researchAttempt = attempt;
  }
  if (actor.role === 'journalist') {
    you.investigateAvailable = actor.journalistLastInvestigatedRound !== state.round;
  }
  if (actor.role === 'officer') {
    you.shootAvailable = actor.officerLastShotRound !== state.round;
  }
  // Sealed role guess (available to every role; resolved at game end).
  const myGuess = (state.guesses || []).find((g) => g.guesserId === actor.id) || null;
  you.guessUsed = !!myGuess;
  you.guessAvailable = !ended && actor.alive && !myGuess && !state.awaitingNextRound;
  you.guess = null;
  if (myGuess) {
    const gt = state.players[myGuess.targetId];
    if (gt) {
      you.guess = {
        targetId: gt.id,
        targetName: gt.name,
        targetNumber: gt.number,
        role: myGuess.role,
        round: myGuess.round,
      };
    }
  }

  return {
    phase: ended ? 'ended' : 'playing',
    round: state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    roundMs: state.roundMs,
    timer: state.timer,
    roleTable: state.roleTable,
    you,
    teammates: teammatesFor(state, actor),
    players: ordered(state).map((p) => ({
      id: p.id,
      name: p.name,
      number: p.number,
      alive: p.alive,
      deathRound: p.deathRound,
      role: p.alive ? null : p.role,
      isYou: p.id === playerId,
    })),
    events: state.events,
    notices: state.notices.filter((n) => n.to === playerId).map(({ to, ...rest }) => rest),
    current: currentStats(state),
    result: ended ? state.result : null,
  };
}

/**
 * Host action: exclude a player from the game mid-play. They are eliminated
 * (role revealed like any elimination sensibly — the TV/phones see a death
 * event), their infection is cleared, and win conditions are checked
 * immediately. The server also removes them from the session and disconnects
 * their phone. Excluded players score 0 at game end.
 */
export function excludePlayer(state, playerId, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  const target = state.players[playerId];
  if (!target) return ok();
  target.excluded = true;
  if (target.alive) {
    killPlayer(state, target, 'excluded', state.round, now);
    pushEvent(state, { type: 'death', round: state.round, deaths: [deathInfo(target)], excluded: true }, now);
    checkWin(state, state.round, now);
  }
  return ok();
}

// Human-readable description of a successful player action for the privileged
// action log (admin always; host when the admin shares the log). Called after
// handleAction, so the state already reflects the outcome.
export function describePlayerAction(state, playerId, action, result = null) {
  const actor = state?.players?.[playerId];
  if (!actor || !action) return null;
  const roleLabel = ROLE_NAMES[actor.role] || actor.role;
  const who = (p) => (p ? `#${p.number} ${p.name}` : 'an unknown player');
  const target = action.targetId ? state.players[action.targetId] : null;
  const targetRole = target ? ROLE_NAMES[target.role] || target.role : '';
  switch (action.type) {
    case 'use_virus':
      return { kind: 'virus', actorRoleLabel: roleLabel, text: `released the virus on ${who(target)}` };
    case 'use_bullet':
      return {
        kind: 'kill',
        actorRoleLabel: roleLabel,
        text: `used a bullet on ${who(target)}${target && target.alive === false ? ` — eliminated (${targetRole})` : ''}`,
      };
    case 'use_antidote': {
      const info = result?.antidote;
      let tail = '';
      if (info) {
        if (!info.wasInfected) tail = ' — no effect (not infected)';
        else if (info.stopped?.length >= 2) tail = ' — cured; virus stopped in both directions';
        else if (info.stopped?.length === 1) tail = ' — cured; virus stopped in that direction';
        else tail = ' — cured (infected earlier; wave already passed)';
      }
      return { kind: 'antidote', actorRoleLabel: roleLabel, text: `gave an antidote to ${who(target)}${tail}` };
    }
    case 'shoot':
      return {
        kind: 'kill',
        actorRoleLabel: roleLabel,
        text: `shot ${who(target)}${target && target.alive === false ? ` — eliminated (${targetRole})` : ''}`,
      };
    case 'investigate':
      return { kind: 'investigate', actorRoleLabel: roleLabel, text: `investigated ${who(target)} — found ${targetRole || '?'}` };
    case 'research':
      return { kind: 'cure', actorRoleLabel: roleLabel, text: `ran a cure research test on ${who(target)}` };
    case 'test': {
      const last = actor.testResults?.[actor.testResults.length - 1];
      return {
        kind: 'test',
        actorRoleLabel: roleLabel,
        text: `used a test on themselves — ${last?.positive ? 'positive' : 'negative'}`,
      };
    }
    case 'guess':
      return {
        kind: 'guess',
        actorRoleLabel: roleLabel,
        text: `sealed a role guess: ${who(target)} is ${ROLE_NAMES[action.role] || action.role}`,
      };
    default:
      return { kind: 'action', actorRoleLabel: roleLabel, text: String(action.type || 'action') };
  }
}

export function isEnded(state) {
  return !!state?.ended;
}

export default {
  meta,
  createGame,
  beginRound1,
  advanceRound,
  resolveRound,
  startNextRound,
  handleAction,
  handleHostAction,
  onTimer,
  excludePlayer,
  describePlayerAction,
  isEnded,
  publicView,
  playerView,
};
