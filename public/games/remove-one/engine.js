// Remove One — pure rules engine (no I/O, deterministic given inputs).
// Adapted from The Devil's Plan: Death Room (Season 2, Day 1 prison match) for
// 2+ players on phones + a shared TV screen (no upper limit), with no eliminations: every
// player plays every round and the final ranking pays out game-night points.
//
// Terminology: rewards are called "points" (the show calls them Pieces).
//
// Round flow (faithful to the show):
//   1. Every player secretly plays TWO available cards face down (from 1–8).
//   2. All pairs are revealed; every player then secretly KEEPS one card and
//      returns the other.
//   3. Kept cards are revealed. Any number kept by 2+ players is void. The
//      lowest remaining unique number wins: its owner scores that number in
//      points + 1 victory mark.
//   4. A kept card is used up until the next deck reset (every 6 rounds). The
//      returned card is on hold for the following round, then becomes available.
//   5. Every 3 rounds is a CHECKPOINT: tally = points scored since the last
//      checkpoint + 1 per victory mark held. The highest tally is Safe and
//      earns a +CHECKPOINT_BONUS toward the final score. Round points reset
//      (marks are kept).
//   6. After the last round, final score = card points + marks +
//      CHECKPOINT_BONUS × checkpoint titles. Ties: more marks → most recent
//      round win → lower pre-game draw (secret, drawn in the dealing phase).

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = Infinity;
export const DECK = Object.freeze([1, 2, 3, 4, 5, 6, 7, 8]);
export const ROUNDS_PER_CYCLE = 6;
export const CHECKPOINT_EVERY = 3;
export const CHECKPOINT_BONUS = 2;
export const RESULT_MS = 6000;

// Game-night points paid at the end of the game by final rank.
export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

export const meta = {
  id: 'remove-one',
  title: 'Remove One',
  tagline: 'Two cards down. One card kept. Don’t get matched.',
  description:
    'Everyone plays two cards face down, then secretly keeps one. Duplicate numbers are void — the lowest number nobody else kept wins points. Bluff your way through three deck cycles for the highest score.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '2+ players',
  durationLabel: '15–30 min',
  accent: '#e8b85a',
  tournament: { minBatchSize: 2, idealBatchSize: 6, maxBatchSize: 8 },
  optionDefs: [
    {
      key: 'cycles',
      label: 'Deck cycles',
      type: 'select',
      default: 3,
      choices: [
        { value: 1, label: '1 cycle · 6 rounds (quick)' },
        { value: 2, label: '2 cycles · 12 rounds' },
        { value: 3, label: '3 cycles · 18 rounds (full)' },
      ],
    },
    {
      key: 'playSeconds',
      label: 'Play-two timer',
      type: 'select',
      default: 180,
      choices: [
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes' },
        { value: 180, label: '3 minutes' },
        { value: 240, label: '4 minutes' },
      ],
    },
    {
      key: 'keepSeconds',
      label: 'Keep-one timer',
      type: 'select',
      default: 90,
      choices: [
        { value: 40, label: '40 seconds' },
        { value: 60, label: '60 seconds' },
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes' },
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

function pushEvent(state, ev, ts = Date.now()) {
  const e = { id: ++state.seq, ts, ...ev };
  state.events.push(e);
  return e;
}

function allPlayers(state) {
  return state.order.map((id) => state.players[id]);
}

export function availableCards(p) {
  return DECK.filter((n) => p.cards[n].status === 'available');
}

export function scoreOf(p) {
  return p.cardPoints + p.marks + CHECKPOINT_BONUS * p.checkpoints;
}

function comparePlayers(a, b) {
  return (
    scoreOf(b) - scoreOf(a) ||
    b.marks - a.marks ||
    (b.lastWinRound ?? -1) - (a.lastWinRound ?? -1) ||
    a.draw - b.draw
  );
}

function sortedPlayers(state) {
  return allPlayers(state).sort(comparePlayers);
}

function compareCheckpointRows(a, b) {
  return (
    b.tally - a.tally ||
    b.player.marks - a.player.marks ||
    (b.player.lastWinRound ?? -1) - (a.player.lastWinRound ?? -1) ||
    a.player.draw - b.player.draw
  );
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

function freshCards() {
  const cards = {};
  for (const c of DECK) cards[c] = { status: 'available', heldRound: null };
  return cards;
}

function totalRoundsFor(options = {}) {
  const cycles = [1, 2, 3].includes(Number(options.cycles)) ? Number(options.cycles) : 3;
  return { cycles, totalRounds: cycles * ROUNDS_PER_CYCLE };
}

// ---------------------------------------------------------------------------
// Setup
// ---------------------------------------------------------------------------

export function createGame({ players, options = {}, now = Date.now(), rng = Math.random }) {
  const n = players.length;
  if (!Number.isInteger(n) || n < MIN_PLAYERS) {
    throw new Error(`Player count must be at least ${MIN_PLAYERS}.`);
  }
  const { cycles, totalRounds } = totalRoundsFor(options);
  const playSeconds = [90, 120, 180, 240].includes(Number(options.playSeconds)) ? Number(options.playSeconds) : 180;
  const keepSeconds = [40, 60, 90, 120].includes(Number(options.keepSeconds)) ? Number(options.keepSeconds) : 90;
  const draws = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );

  const state = {
    gameId: 'remove-one',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0,
    totalRounds,
    totalCycles: cycles,
    step: 'idle', // idle | play | keep | result | ended
    roundMs: 0,
    durations: { play: playSeconds * 1000, keep: keepSeconds * 1000, result: RESULT_MS },
    timer: { endsAt: null, remainingMs: null, paused: false },
    order: [],
    players: {},
    pendingPlay: {},
    pendingKeep: {},
    roundState: null,
    lastRound: null,
    rounds: [],
    events: [],
    seq: 0,
    // After a round resolves, the game waits for the host to start the next one.
    awaitingNextRound: false,
    awaitingRound: null,
    result: null,
  };

  players.forEach((pl, i) => {
    state.players[pl.id] = {
      id: pl.id,
      name: pl.name,
      draw: draws[i], // secret pre-game draw; only breaks ties
      cards: freshCards(),
      marks: 0,
      segmentPoints: 0,
      cardPoints: 0,
      checkpoints: 0,
      lastWinRound: null,
    };
    state.order.push(pl.id);
  });

  return state;
}

// ---------------------------------------------------------------------------
// Round lifecycle
// ---------------------------------------------------------------------------

function startRound(state, round, now) {
  state.round = round;
  state.step = 'play';
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.pendingPlay = {};
  state.pendingKeep = {};
  state.roundState = { round, played: null, kept: null };
  state.timer = { endsAt: now + state.durations.play, remainingMs: null, paused: false };
  state.roundMs = state.durations.play;

  for (const p of allPlayers(state)) {
    // A card returned in round R sits out round R+1, then comes back in R+2.
    for (const c of DECK) {
      const card = p.cards[c];
      if (card.status === 'held' && card.heldRound <= round - 2) {
        card.status = 'available';
        card.heldRound = null;
      }
    }
    if (availableCards(p).length < 2) {
      throw new Error(`Player ${p.name} has fewer than two available cards.`);
    }
  }

  pushEvent(
    state,
    {
      type: 'round_started',
      round,
      totalRounds: state.totalRounds,
      cycle: Math.ceil(round / ROUNDS_PER_CYCLE),
    },
    now,
  );
}

export function beginRound1(state, now = Date.now()) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.round !== 0) throw new Error('Round 1 has already begun.');
  state.startedAt = now;
  startRound(state, 1, now);
}

function autoPlayPair(state, p) {
  // Timeout / host-forced default: the two lowest available cards.
  const avail = availableCards(p);
  return [avail[0], avail[1]];
}

function resolvePlay(state, now) {
  const played = {};
  for (const id of state.order) {
    let pair = state.pendingPlay[id];
    if (!pair) pair = autoPlayPair(state, state.players[id]);
    played[id] = pair;
  }
  state.roundState = { round: state.round, played, kept: null };
  state.pendingPlay = {};
  state.pendingKeep = {};
  state.step = 'keep';
  state.roundMs = state.durations.keep;
  state.timer = { endsAt: now + state.durations.keep, remainingMs: null, paused: false };
  pushEvent(
    state,
    {
      type: 'cards_revealed',
      round: state.round,
      played: state.order.map((id) => ({ playerId: id, name: state.players[id].name, cards: played[id] })),
    },
    now,
  );
}

function resolveKeep(state, now) {
  const round = state.round;
  const played = state.roundState.played;
  const kept = {};
  for (const id of state.order) {
    const pair = played[id];
    let choice = state.pendingKeep[id];
    if (choice == null) choice = Math.min(pair[0], pair[1]); // timeout default: keep the lower card
    kept[id] = choice;
  }

  const keptRows = [];
  for (const id of state.order) {
    const p = state.players[id];
    const pair = played[id];
    const choice = kept[id];
    const other = pair[0] === choice ? pair[1] : pair[0];
    p.cards[choice] = { status: 'used', heldRound: null };
    p.cards[other] = { status: 'held', heldRound: round };
    keptRows.push({ playerId: id, name: p.name, number: choice });
  }

  const counts = new Map();
  for (const id of state.order) counts.set(kept[id], (counts.get(kept[id]) || 0) + 1);
  const voidNumbers = [...counts.entries()]
    .filter(([, c]) => c > 1)
    .map(([num]) => num)
    .sort((a, b) => a - b);
  const validNumbers = [...counts.entries()]
    .filter(([, c]) => c === 1)
    .map(([num]) => num)
    .sort((a, b) => a - b);
  const winningNumber = validNumbers.length ? validNumbers[0] : null;
  const winnerId = winningNumber != null ? state.order.find((id) => kept[id] === winningNumber) : null;
  const winner = winnerId ? state.players[winnerId] : null;
  if (winner) {
    winner.segmentPoints += winningNumber;
    winner.cardPoints += winningNumber;
    winner.marks += 1;
    winner.lastWinRound = round;
  }

  let checkpoint = null;
  if (round % CHECKPOINT_EVERY === 0) {
    const rows = allPlayers(state)
      .map((p) => ({ player: p, tally: p.segmentPoints + p.marks }))
      .sort(compareCheckpointRows);
    const champ = rows[0];
    champ.player.checkpoints += 1;
    checkpoint = {
      round,
      championId: champ.player.id,
      championName: champ.player.name,
      championTally: champ.tally,
      bonus: CHECKPOINT_BONUS,
      standings: rows.map((r) => ({
        playerId: r.player.id,
        name: r.player.name,
        segmentPoints: r.player.segmentPoints,
        marks: r.player.marks,
        tally: r.tally,
        isChampion: r.player.id === champ.player.id,
      })),
    };
    for (const p of allPlayers(state)) p.segmentPoints = 0;
  }

  const deckReset = round % ROUNDS_PER_CYCLE === 0;
  if (deckReset) {
    for (const p of allPlayers(state)) p.cards = freshCards();
  }

  const record = {
    round,
    played: state.order.map((id) => ({ playerId: id, name: state.players[id].name, cards: played[id] })),
    kept: keptRows,
    voidNumbers,
    validNumbers,
    winnerId,
    winnerName: winner ? winner.name : null,
    winningNumber,
    checkpoint,
    deckReset,
  };
  state.rounds.push(record);
  state.lastRound = record;
  state.roundState = null;
  state.pendingPlay = {};
  state.pendingKeep = {};

  pushEvent(state, { type: 'round_resolved', ...record }, now);

  if (round >= state.totalRounds) {
    endGame(state, now);
    return;
  }

  // Show the round result and wait for the host to start the next round.
  state.step = 'result';
  state.roundMs = state.durations.result;
  state.timer = { endsAt: null, remainingMs: null, paused: false };
  state.awaitingNextRound = true;
  state.awaitingRound = round + 1;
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
    const delta = payoutFor(rank, n);
    points[p.id] = delta;
    const cps = `${p.checkpoints} checkpoint${p.checkpoints === 1 ? '' : 's'}`;
    return {
      id: p.id,
      name: p.name,
      rank,
      draw: p.draw,
      score: scoreOf(p),
      cardPoints: p.cardPoints,
      marks: p.marks,
      checkpoints: p.checkpoints,
      points: delta,
      detail: `${scoreOf(p)} score · ${p.cardPoints} card pts + ${p.marks} mark${p.marks === 1 ? '' : 's'} + ${cps} ×${CHECKPOINT_BONUS}`,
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
    subline: `Top score after ${state.totalRounds} rounds — ${top.score} points`,
    reason: 'highest_score',
    round: state.round,
    totalRounds: state.totalRounds,
    points,
    players,
  };

  pushEvent(state, { type: 'game_over', round: state.round, winnerId: top.id, winnerName: top.name }, now);
}

export function onTimer(state, now = Date.now()) {
  if (state.ended) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;
  if (state.step === 'play') resolvePlay(state, now);
  else if (state.step === 'keep') resolveKeep(state, now);
  // The result step has no clock: the host starts the next round with startRound.
}

export function handleHostAction(state, action, now = Date.now()) {
  const type = action?.type;
  if (type === 'startRound') {
    if (state.ended) return fail('The game has ended.');
    if (state.step !== 'result' || !state.awaitingNextRound) return fail('There is no round waiting to start.');
    startRound(state, state.round + 1, now);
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
    // Force-resolve the current step (or, on the round-result screen, start the next round).
    if (state.ended) return fail('The game has ended.');
    if (state.step === 'play') {
      resolvePlay(state, now);
      return ok();
    }
    if (state.step === 'keep') {
      resolveKeep(state, now);
      return ok();
    }
    if (state.step === 'result') {
      startRound(state, state.round + 1, now);
      return ok();
    }
    return fail('The game has not started yet.');
  }
  return fail('Unknown host action.');
}

// ---------------------------------------------------------------------------
// Player actions
// ---------------------------------------------------------------------------

export function handleAction(state, playerId, action, now = Date.now()) {
  if (!action || typeof action !== 'object') return fail('Invalid action.');
  if (state.ended) return fail('The game has ended.');
  if (state.step !== 'play' && state.step !== 'keep') return fail('Wait for the next round to start.');
  const actor = state.players[playerId];
  if (!actor) return fail('Unknown player.');

  if (state.step === 'play') {
    if (action.type !== 'play') return fail('Play two cards first.');
    return actPlay(state, actor, action, now);
  }
  if (action.type !== 'keep') return fail('Choose one of the two cards you played to keep.');
  return actKeep(state, actor, action, now);
}

function actPlay(state, actor, action, now) {
  if (state.pendingPlay[actor.id]) return fail('You already locked in two cards this round.');
  const cards = action.cards;
  if (!Array.isArray(cards) || cards.length !== 2) return fail('Choose exactly two cards.');
  const a = Number(cards[0]);
  const b = Number(cards[1]);
  if (!Number.isInteger(a) || !Number.isInteger(b) || !DECK.includes(a) || !DECK.includes(b)) {
    return fail('Cards must be numbers from 1 to 8.');
  }
  if (a === b) return fail('Choose two different cards.');
  const pair = [Math.min(a, b), Math.max(a, b)];
  for (const c of pair) {
    if (actor.cards[c].status !== 'available') {
      return fail(`Card ${c} is not available — pick two cards you still hold.`);
    }
  }
  state.pendingPlay[actor.id] = pair;
  if (Object.keys(state.pendingPlay).length === state.order.length) resolvePlay(state, now);
  return ok();
}

function actKeep(state, actor, action, now) {
  if (state.pendingKeep[actor.id] != null) return fail('You already chose a card to keep.');
  const card = Number(action.card);
  const played = state.roundState?.played?.[actor.id];
  if (!played) return fail('There are no cards on the table yet.');
  if (!Number.isInteger(card) || !played.includes(card)) {
    return fail('Choose one of the two cards you played.');
  }
  state.pendingKeep[actor.id] = card;
  if (Object.keys(state.pendingKeep).length === state.order.length) resolveKeep(state, now);
  return ok();
}

// ---------------------------------------------------------------------------
// Views (redacted, per audience)
// ---------------------------------------------------------------------------

function roundSchedule(state) {
  const base = state.step === 'result' ? state.round + 1 : state.round;
  const nextCheckpointRound = Math.min(Math.ceil(base / CHECKPOINT_EVERY) * CHECKPOINT_EVERY, state.totalRounds);
  const nextDeckResetRound = Math.min(Math.ceil(base / ROUNDS_PER_CYCLE) * ROUNDS_PER_CYCLE, state.totalRounds);
  return { nextCheckpointRound, nextDeckResetRound };
}

function publicRoundState(state) {
  const step = state.step;
  if (step === 'keep') {
    const played = state.roundState?.played || {};
    return {
      round: state.round,
      step,
      played: state.order.map((id) => ({ playerId: id, name: state.players[id].name, cards: played[id] })),
      kept: null,
      submittedCount: Object.keys(state.pendingKeep || {}).length,
    };
  }
  if (step === 'result' || step === 'ended') {
    const r = state.lastRound;
    if (!r || r.round !== state.round) return { round: state.round, step, played: null, kept: null };
    return {
      round: r.round,
      step,
      played: r.played,
      kept: r.kept,
      voidNumbers: r.voidNumbers,
      validNumbers: r.validNumbers,
      winnerId: r.winnerId,
      winnerName: r.winnerName,
      winningNumber: r.winningNumber,
      checkpoint: r.checkpoint,
      deckReset: r.deckReset,
    };
  }
  return {
    round: state.round,
    step,
    played: null,
    kept: null,
    submittedCount: Object.keys(state.pendingPlay || {}).length,
  };
}

function standingsFor(state) {
  return sortedPlayers(state).map((p, i) => ({
    rank: i + 1,
    id: p.id,
    name: p.name,
    score: scoreOf(p),
    cardPoints: p.cardPoints,
    marks: p.marks,
    checkpoints: p.checkpoints,
    cardsLeft: availableCards(p).length,
  }));
}

function hostFeed(state) {
  const lines = [];
  for (const r of state.rounds.slice(-5)) {
    if (r.winnerId) {
      const voidText = r.voidNumbers.length ? ` · void: ${r.voidNumbers.join(', ')}` : '';
      lines.push({
        tone: 'round',
        text: `Round ${r.round}: ${r.winnerName} wins with ${r.winningNumber} (+${r.winningNumber} pts, +1 mark)${voidText}`,
      });
    } else {
      lines.push({ tone: 'round', text: `Round ${r.round}: no winner — every kept number was void` });
    }
    if (r.checkpoint) {
      lines.push({
        tone: 'gold',
        text: `Checkpoint: ${r.checkpoint.championName} is Safe (+${CHECKPOINT_BONUS} toward the final score)`,
      });
    }
    if (r.deckReset && r.round < state.totalRounds) {
      lines.push({ tone: 'round', text: `Deck reset — all 8 cards return for round ${r.round + 1}` });
    }
  }
  if (!lines.length) {
    lines.push({
      tone: 'round',
      text: state.round < 1 ? 'Waiting for the host to begin Round 1.' : `Round ${state.round} in progress — results appear here as each round resolves.`,
    });
  }
  return lines;
}

function hostHint(state, step, waitingNames) {
  if (state.ended) return 'Final scores are on the TV. Return everyone to the lobby when ready.';
  if (state.awaitingNextRound) {
    return `Round ${state.awaitingRound ?? state.round + 1} is ready — press Start next round when everyone is set.`;
  }
  const stragglers = waitingNames.length
    ? `Waiting on ${waitingNames.slice(0, 4).join(', ')}${waitingNames.length > 4 ? ` +${waitingNames.length - 4}` : ''}.`
    : 'Everyone is locked in.';
  if (step === 'play') return `Step 1 (Play Two) — ${stragglers}`;
  if (step === 'keep') return `Step 2 (Keep One) — ${stragglers}`;
  return `Round ${state.round} resolved — start the next round when the room is ready.`;
}

function stepLabel(step) {
  if (step === 'play') return 'PLAY TWO CARDS';
  if (step === 'keep') return 'KEEP ONE CARD';
  if (step === 'result') return 'ROUND RESULT';
  if (step === 'ended') return 'GAME OVER';
  return 'GET READY';
}

/** Public view — safe to display on the TV or send to every client. Contains no secrets. */
export function publicView(state, ctx = {}) {
  if (ctx.phase === 'dealing' || state.round === 0) {
    return {
      phase: 'dealing',
      totalRounds: state.totalRounds,
      durations: state.durations,
      roundMs: state.durations.play,
      timer: state.timer,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      host: {
        hint: 'Everyone taps the card on their phone to draw a secret tie-break number. Once every phone has drawn, begin Round 1.',
      },
    };
  }

  const n = state.order.length;
  const step = state.step;
  const submittedCount =
    step === 'play'
      ? Object.keys(state.pendingPlay || {}).length
      : step === 'keep'
        ? Object.keys(state.pendingKeep || {}).length
        : 0;
  const schedule = roundSchedule(state);
  const cycle = Math.min(state.totalCycles, Math.floor((state.round - 1) / ROUNDS_PER_CYCLE) + 1);
  const pendingMap = step === 'play' ? state.pendingPlay || {} : step === 'keep' ? state.pendingKeep || {} : null;
  const lockedNames = pendingMap ? state.order.filter((id) => pendingMap[id] != null).map((id) => state.players[id].name) : [];
  const waitingNames = pendingMap ? state.order.filter((id) => pendingMap[id] == null).map((id) => state.players[id].name) : [];

  return {
    phase: state.ended ? 'ended' : 'playing',
    ended: state.ended,
    round: state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    totalRounds: state.totalRounds,
    step,
    cycle,
    totalCycles: state.totalCycles,
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    submittedCount,
    lockedNames,
    waitingNames,
    totalPlayers: n,
    schedule,
    roundState: publicRoundState(state),
    lastRound: state.lastRound,
    standings: standingsFor(state),
    events: state.events,
    host: {
      stepLabel: stepLabel(step),
      hint: hostHint(state, step, waitingNames),
      stats: [
        { label: step === 'keep' ? 'Kept' : 'Locked in', value: `${submittedCount} / ${n}` },
        { label: 'Cycle', value: `${Math.min(state.totalCycles, Math.ceil(state.round / ROUNDS_PER_CYCLE))} / ${state.totalCycles}` },
        { label: 'Next checkpoint', value: `Round ${schedule.nextCheckpointRound}` },
        { label: 'Next deck reset', value: `Round ${schedule.nextDeckResetRound}` },
      ],
      feed: hostFeed(state),
      roster: sortedPlayers(state).map((p, i) => ({
        rank: i + 1,
        name: p.name,
        right: String(scoreOf(p)),
        sub: `${p.cardPoints} card pts · ${p.marks} mark${p.marks === 1 ? '' : 's'} · ${p.checkpoints} checkpoint${p.checkpoints === 1 ? '' : 's'}`,
      })),
    },
    result: state.ended ? state.result : null,
  };
}

/** Private view for one player. Never contains another player's secret play/keep choice or draw. */
export function playerView(state, playerId, ctx = {}) {
  const actor = state.players[playerId];
  if (!actor) return null;

  if (ctx.phase === 'dealing' || state.round === 0) {
    const view = {
      phase: 'dealing',
      totalRounds: state.totalRounds,
      durations: state.durations,
      roundMs: state.durations.play,
      timer: state.timer,
      drawn: !!ctx.drawn,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      you: null,
    };
    if (ctx.drawn) view.you = { id: actor.id, name: actor.name, draw: actor.draw };
    return view;
  }

  const ended = state.ended;
  const step = state.step;
  const playedNow = state.pendingPlay?.[playerId] || null;
  const keepChoice = state.pendingKeep?.[playerId] ?? null;
  const keepOptions = step === 'keep' ? state.roundState?.played?.[playerId] || null : null;

  const you = {
    id: actor.id,
    name: actor.name,
    draw: actor.draw,
    cards: DECK.map((n) => ({ number: n, status: actor.cards[n].status })),
    available: availableCards(actor),
    marks: actor.marks,
    cardPoints: actor.cardPoints,
    checkpoints: actor.checkpoints,
    score: scoreOf(actor),
    lastWinRound: actor.lastWinRound,
    playSubmitted: !!playedNow,
    played: playedNow,
    keepSubmitted: keepChoice != null,
    keepChoice,
    keepOptions,
    canPlay: !ended && step === 'play' && !playedNow,
    canKeep: !ended && step === 'keep' && keepChoice == null,
  };

  const submittedCount =
    step === 'play'
      ? Object.keys(state.pendingPlay || {}).length
      : step === 'keep'
        ? Object.keys(state.pendingKeep || {}).length
        : 0;
  const schedule = roundSchedule(state);
  const pendingMap = step === 'play' ? state.pendingPlay || {} : step === 'keep' ? state.pendingKeep || {} : null;
  const lockedNames = pendingMap ? state.order.filter((id) => pendingMap[id] != null).map((id) => state.players[id].name) : [];
  const waitingNames = pendingMap ? state.order.filter((id) => pendingMap[id] == null).map((id) => state.players[id].name) : [];

  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
    totalRounds: state.totalRounds,
    cycle: Math.min(state.totalCycles, Math.floor((state.round - 1) / ROUNDS_PER_CYCLE) + 1),
    totalCycles: state.totalCycles,
    step,
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    you,
    standings: standingsFor(state).map((s) => ({ ...s, isYou: s.id === playerId })),
    players: state.order.map((id) => {
      const p = state.players[id];
      return {
        id,
        name: p.name,
        score: scoreOf(p),
        cardPoints: p.cardPoints,
        marks: p.marks,
        checkpoints: p.checkpoints,
        cardsLeft: availableCards(p).length,
        isYou: id === playerId,
      };
    }),
    submittedCount,
    lockedNames,
    waitingNames,
    totalPlayers: state.order.length,
    schedule,
    roundState: publicRoundState(state),
    lastRound: state.lastRound,
    result: ended ? state.result : null,
  };
}

/**
 * Host action: exclude a player from a round mid-play. Removes them from the
 * order/round, drops any pending play/keep, and resolves the current step
 * immediately if everyone remaining has already submitted.
 */
export function excludePlayer(state, playerId, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  if (!state.players?.[playerId] || !state.order?.includes(playerId)) return ok();
  if (state.order.length <= 1) return fail('Cannot exclude the last remaining player.');
  const roundState = state.roundState || null;
  const played = roundState?.played || null;
  state.order = state.order.filter((id) => id !== playerId);
  delete state.players[playerId];
  if (state.pendingPlay) delete state.pendingPlay[playerId];
  if (state.pendingKeep) delete state.pendingKeep[playerId];
  if (played) delete played[playerId];
  if (state.order.length <= 1) {
    endGame(state, now);
    return ok();
  }
  if (state.step === 'play') {
    if (state.order.every((id) => state.pendingPlay?.[id])) resolvePlay(state, now);
  } else if (state.step === 'keep') {
    if (state.order.every((id) => state.pendingKeep?.[id] != null)) resolveKeep(state, now);
  }
  return ok();
}

// Human-readable description of a successful player action for the privileged
// action log (admin always; host when the admin shares the log).
export function describePlayerAction(state, playerId, action) {
  const actor = state?.players?.[playerId];
  if (!actor || !action) return null;
  if (action.type === 'play') {
    const cards = (Array.isArray(action.cards) ? action.cards : [])
      .map(Number)
      .filter(Number.isFinite)
      .sort((a, b) => a - b);
    return { kind: 'play', text: `played cards ${cards.length ? cards.join(' + ') : '—'}` };
  }
  if (action.type === 'keep') {
    const card = Number(action.card);
    let text = `kept card ${Number.isFinite(card) ? card : '?'}`;
    const last = state.lastRound;
    if (state.step === 'result' && last && last.round === state.round && last.winnerId === actor.id) {
      text += ` — won round ${last.round} (+${last.winningNumber} pts)`;
    }
    return { kind: 'keep', text };
  }
  return { kind: 'action', text: String(action.type || 'action') };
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
