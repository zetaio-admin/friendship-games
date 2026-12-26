// Time Auction — pure rules engine (no I/O, deterministic given inputs).
// Adapted from The Devil's Plan: Death Room (Season 2, Day 2 prison match) for
// 2+ players on phones + a shared TV screen (no upper limit). No eliminations:
// every player starts with a private clock, bids by holding the button, and
// the final token ranking pays out game-night points.
//
// Round (lot) flow:
//   1. BIDDING: each player may hold the button ONCE per lot. The server
//      measures the hold; releasing locks the bid and deducts the held time
//      from that player's private remaining budget immediately (all-pay).
//      If a hold is still active when the window closes (or the host forces
//      the close), it is closed at the deadline/force time.
//   2. REVEAL: every bid duration and every player's remaining budget is shown.
//      The longest positive bid wins the token. Ties on duration go to the
//      player with more remaining time; a still-tied pair goes to the lower
//      secret pre-game draw. If nobody bid more than 0, the lot is passed in.
//   3. The next lot starts automatically after the reveal; after the final lot
//      the ranking (tokens → remaining time → draw) pays out game-night points:
//      1st +4, 2nd +2, 3rd +1, second-last −1, last −2 (2 players: 1st +4, last −2).

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = Infinity;

export const LOT_CHOICES = Object.freeze([9, 13, 19]);
export const START_SECONDS_CHOICES = Object.freeze([300, 600, 900]);
export const BID_WINDOW_SECONDS_CHOICES = Object.freeze([8, 10, 12, 15]);
export const REVEAL_SECONDS_CHOICES = Object.freeze([3, 4, 5]);

export const DEFAULTS = Object.freeze({
  lots: 19,
  startSeconds: 600,
  bidWindowSeconds: 10,
  revealSeconds: 4,
});

// Small grace window for network jitter: hold_end arriving just after the
// deadline is still capped at the deadline rather than rejected (the server
// timer's own +20ms delay normally resolves first).
export const DEADLINE_GRACE_MS = 150;

export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = (error) => ({ ok: false, error });

export const meta = {
  id: 'time-auction',
  title: 'Time Auction',
  tagline: 'Hold to bid. Spend your clock. Win the token.',
  description:
    'Everyone starts with a private clock. Each lot is a blind all-pay auction: hold the button to bid, the longest hold wins the token, and every second you spend is gone whether you win or lose. Outlast the table across a run of lots for the highest token count.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '2+ players',
  durationLabel: '15–35 min',
  accent: '#f0a35c',
  optionDefs: [
    {
      key: 'lots',
      label: 'Auctions',
      type: 'select',
      default: DEFAULTS.lots,
      choices: [
        { value: 9, label: '9 lots (quick)' },
        { value: 13, label: '13 lots' },
        { value: 19, label: '19 lots (full)' },
      ],
    },
    {
      key: 'startSeconds',
      label: 'Time budget',
      type: 'select',
      default: DEFAULTS.startSeconds,
      choices: [
        { value: 300, label: '5:00 per player' },
        { value: 600, label: '10:00 per player' },
        { value: 900, label: '15:00 per player' },
      ],
    },
    {
      key: 'bidWindowSeconds',
      label: 'Bid window',
      type: 'select',
      default: DEFAULTS.bidWindowSeconds,
      choices: [
        { value: 8, label: '8 seconds' },
        { value: 10, label: '10 seconds' },
        { value: 12, label: '12 seconds' },
        { value: 15, label: '15 seconds' },
      ],
    },
    {
      key: 'revealSeconds',
      label: 'Reveal timer',
      type: 'select',
      default: DEFAULTS.revealSeconds,
      choices: [
        { value: 3, label: '3 seconds' },
        { value: 4, label: '4 seconds' },
        { value: 5, label: '5 seconds' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeOptions(options = {}) {
  const pick = (value, choices, fallback) => {
    const n = Number(value);
    return choices.includes(n) ? n : fallback;
  };
  const lots = pick(options.lots, LOT_CHOICES, DEFAULTS.lots);
  const startSeconds = pick(options.startSeconds, START_SECONDS_CHOICES, DEFAULTS.startSeconds);
  const bidWindowSeconds = pick(
    options.bidWindowSeconds,
    BID_WINDOW_SECONDS_CHOICES,
    DEFAULTS.bidWindowSeconds,
  );
  const revealSeconds = pick(options.revealSeconds, REVEAL_SECONDS_CHOICES, DEFAULTS.revealSeconds);
  return {
    lots,
    startSeconds,
    startMs: startSeconds * 1000,
    bidWindowSeconds,
    bidWindowMs: bidWindowSeconds * 1000,
    revealSeconds,
    revealMs: revealSeconds * 1000,
  };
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
  // Keep payloads light over many lots while preserving monotonic ids.
  if (state.events.length > 260) state.events.splice(0, state.events.length - 260);
  return e;
}

function allPlayers(state) {
  return state.order.map((id) => state.players[id]);
}

function isRevealOrEnded(state) {
  return state.ended || state.step === 'reveal';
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

/** Compact bid duration label used in feeds/results, e.g. "2.4s" or "1m 05s". */
export function formatBid(ms) {
  const n = Math.max(0, Math.round(Number(ms) || 0));
  if (n >= 60000) {
    const m = Math.floor(n / 60000);
    const s = Math.floor((n % 60000) / 1000);
    return `${m}m ${String(s).padStart(2, '0')}s`;
  }
  return `${(n / 1000).toFixed(1)}s`;
}

/** Budget clock label, e.g. 600000 → "10:00", 583400 → "9:44" (ceil seconds). */
export function formatClock(ms) {
  const total = Math.max(0, Math.ceil((Number(ms) || 0) / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${m}:${String(s).padStart(2, '0')}`;
}

function freshLots(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `token-${i + 1}`,
    number: i + 1,
    label: `Token ${i + 1}`,
    variant: i % 5,
  }));
}

function rankedPlayers(state) {
  return allPlayers(state).sort(
    (a, b) => b.tokens - a.tokens || b.remainingMs - a.remainingMs || a.draw - b.draw,
  );
}

function standingsPlayers(state, showTimes) {
  const orderIndex = new Map(state.order.map((id, i) => [id, i]));
  return allPlayers(state).sort(
    (a, b) =>
      b.tokens - a.tokens ||
      (showTimes ? b.remainingMs - a.remainingMs : 0) ||
      (showTimes ? a.draw - b.draw : 0) ||
      orderIndex.get(a.id) - orderIndex.get(b.id),
  );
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
  const draws = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );
  const lots = freshLots(opts.lots);

  const state = {
    gameId: 'time-auction',
    createdAt: now,
    startedAt: null,
    endedAt: null,
    ended: false,
    round: 0,
    totalRounds: lots.length,
    lotIndex: -1,
    step: 'idle', // idle | bidding | reveal | ended
    roundMs: 0,
    options: {
      lots: opts.lots,
      lotsCount: opts.lots,
      startSeconds: opts.startSeconds,
      startMs: opts.startMs,
      bidWindowSeconds: opts.bidWindowSeconds,
      bidWindowMs: opts.bidWindowMs,
      revealSeconds: opts.revealSeconds,
      revealMs: opts.revealMs,
    },
    durations: { bid: opts.bidWindowMs, reveal: opts.revealMs },
    timer: { endsAt: null, remainingMs: null, paused: false },
    order: [],
    players: {},
    lots,
    lotBids: {},
    lastReveal: null,
    reveals: [],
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
      draw: draws[i], // secret pre-game draw; only breaks final ties
      remainingMs: opts.startMs,
      spentMs: 0,
      tokens: 0,
      holdingSince: null,
      bids: [],
      lotsWon: [],
    };
    state.order.push(pl.id);
  });

  return state;
}

// ---------------------------------------------------------------------------
// Lot lifecycle
// ---------------------------------------------------------------------------

function startBidding(state, lotIndex, now) {
  state.lotIndex = lotIndex;
  state.round = lotIndex + 1;
  state.step = 'bidding';
  state.lotBids = {};
  state.awaitingNextRound = false;
  state.awaitingRound = null;
  state.roundMs = state.options.bidWindowMs;
  state.timer = { endsAt: now + state.options.bidWindowMs, remainingMs: null, paused: false };
  for (const p of allPlayers(state)) p.holdingSince = null;

  pushEvent(
    state,
    {
      type: 'lot_started',
      round: state.round,
      lotIndex,
      totalLots: state.lots.length,
      label: state.lots[lotIndex].label,
      endsAt: state.timer.endsAt,
    },
    now,
  );
}

export function beginRound1(state, now = Date.now()) {
  if (state.ended) throw new Error('Game already ended.');
  if (state.round !== 0) throw new Error('Round 1 has already begun.');
  state.startedAt = now;
  startBidding(state, 0, now);
}

/** Close one player's active hold at `endAt`, deducting the clamped duration. */
function closeHold(state, player, endAt, now, { silent = false } = {}) {
  const startAt = player.holdingSince;
  if (startAt == null) return null;
  const deadline = state.step === 'bidding' && state.timer && !state.timer.paused ? state.timer.endsAt : null;
  let effectiveEnd = endAt;
  if (deadline != null) effectiveEnd = Math.min(effectiveEnd, deadline);
  if (effectiveEnd < startAt) effectiveEnd = startAt;

  const raw = Math.max(0, effectiveEnd - startAt);
  const durationMs = Math.min(raw, Math.max(0, player.remainingMs));
  player.holdingSince = null;
  player.remainingMs = Math.max(0, player.remainingMs - durationMs);
  player.spentMs += durationMs;

  const rec = { durationMs, at: effectiveEnd, remainingAfterMs: player.remainingMs };
  state.lotBids[player.id] = rec;
  player.bids.push({
    lot: state.round,
    durationMs,
    remainingAfterMs: player.remainingMs,
    at: effectiveEnd,
  });

  if (!silent) {
    pushEvent(
      state,
      {
        type: 'bid_locked',
        round: state.round,
        playerId: player.id,
        playerName: player.name,
      },
      now,
    );
  }
  return rec;
}

function resolveLot(state, now) {
  if (state.step !== 'bidding') return;
  const deadline = state.timer && !state.timer.paused ? state.timer.endsAt : null;
  // If the timer fired late, active holds end exactly at the deadline; a host
  // force-close before the deadline uses the force time.
  const closeAt = deadline != null && now >= deadline ? deadline : now;

  for (const p of allPlayers(state)) {
    if (p.holdingSince != null) closeHold(state, p, closeAt, now, { silent: true });
  }

  const total = state.lots.length;
  const rows = allPlayers(state).map((p) => {
    const rec = state.lotBids[p.id] || null;
    return {
      player: p,
      playerId: p.id,
      name: p.name,
      hasBid: !!rec,
      durationMs: rec ? rec.durationMs : 0,
      remainingMs: p.remainingMs,
    };
  });

  const eligible = rows
    .filter((r) => r.durationMs > 0)
    .sort(
      (a, b) =>
        b.durationMs - a.durationMs ||
        b.remainingMs - a.remainingMs ||
        a.player.draw - b.player.draw,
    );
  const best = eligible[0] || null;
  let tieBreak = null;
  if (best && eligible[1]) {
    const tiesDuration = eligible.filter((r) => r.durationMs === best.durationMs);
    if (tiesDuration.length > 1) {
      const tiedRemaining = tiesDuration.filter((r) => r.remainingMs === best.remainingMs);
      tieBreak = tiedRemaining.length > 1 ? 'draw' : 'remaining';
    }
  }

  const winner = best ? best.player : null;
  if (winner) {
    winner.tokens += 1;
    winner.lotsWon.push(state.round);
    const lastBid = winner.bids[winner.bids.length - 1];
    if (lastBid && lastBid.lot === state.round) lastBid.won = true;
  }

  const bidRows = rows
    .slice()
    .sort(
      (a, b) =>
        b.durationMs - a.durationMs ||
        b.remainingMs - a.remainingMs ||
        a.player.draw - b.player.draw,
    )
    .map((r) => ({
      playerId: r.playerId,
      name: r.name,
      hasBid: r.hasBid,
      durationMs: r.durationMs,
      remainingMs: r.remainingMs,
      isWinner: !!winner && r.playerId === winner.id,
    }));

  const record = {
    round: state.round,
    lotIndex: state.lotIndex,
    totalLots: total,
    number: state.round,
    label: state.lots[state.lotIndex].label,
    bids: bidRows,
    winnerId: winner ? winner.id : null,
    winnerName: winner ? winner.name : null,
    winningDurationMs: best ? best.durationMs : 0,
    noWinner: !winner,
    tieBreak,
    resolvedAt: closeAt,
  };

  state.lastReveal = record;
  state.reveals.push(record);
  state.lotBids = {};
  for (const p of allPlayers(state)) p.holdingSince = null;

  state.step = 'reveal';
  state.roundMs = state.options.revealMs;
  state.timer = {
    endsAt: now + state.options.revealMs,
    remainingMs: null,
    paused: false,
  };

  pushEvent(state, { type: 'lot_revealed', ...record }, now);
}

function advanceFromReveal(state, now) {
  if (state.lotIndex + 1 >= state.lots.length) {
    endGame(state, now);
  } else {
    startBidding(state, state.lotIndex + 1, now);
  }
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
  const ranked = rankedPlayers(state);
  const points = {};
  const players = ranked.map((p, i) => {
    const rank = i + 1;
    const delta = payoutFor(rank, n);
    points[p.id] = delta;
    const tokensLabel = `${p.tokens} token${p.tokens === 1 ? '' : 's'}`;
    return {
      id: p.id,
      name: p.name,
      rank,
      draw: p.draw,
      tokens: p.tokens,
      remainingMs: p.remainingMs,
      spentMs: p.spentMs,
      lotsWon: [...p.lotsWon],
      points: delta,
      detail: `${tokensLabel} · ${formatClock(p.remainingMs)} left · ${formatBid(p.spentMs)} spent`,
      team: rank === 1 ? 'champion' : null,
    };
  });
  const top = players[0];
  const second = players[1] || null;

  let reason = 'most_tokens';
  if (second && second.tokens === top.tokens) {
    if (top.remainingMs > second.remainingMs) reason = 'time_tiebreak';
    else reason = 'draw_tiebreak';
  }

  const tieNote =
    reason === 'time_tiebreak'
      ? ' — tied on tokens, wins on remaining time'
      : reason === 'draw_tiebreak'
        ? ' — tied on tokens and time, wins on the draw'
        : '';

  state.result = {
    winner: 'champion',
    winnerId: top.id,
    winnerName: top.name,
    winnerLabel: `${top.name} wins Time Auction`,
    headline: `${top.name} wins Time Auction`,
    subline: `${top.tokens} token${top.tokens === 1 ? '' : 's'} after ${state.lots.length} lots${tieNote}`,
    reason,
    round: state.round,
    totalRounds: state.lots.length,
    totalLots: state.lots.length,
    points,
    players,
  };

  pushEvent(
    state,
    {
      type: 'game_over',
      round: state.round,
      winnerId: top.id,
      winnerName: top.name,
      tokens: top.tokens,
    },
    now,
  );
}

// ---------------------------------------------------------------------------
// Timers & host actions
// ---------------------------------------------------------------------------

export function onTimer(state, now = Date.now()) {
  if (state.ended) return;
  const t = state.timer;
  if (!t || t.paused || !t.endsAt || now < t.endsAt) return;
  if (state.step === 'bidding') resolveLot(state, now);
  else if (state.step === 'reveal') advanceFromReveal(state, now);
}

export function handleHostAction(state, action, now = Date.now()) {
  const type = action?.type;
  if (type === 'startRound') {
    return fail('Time Auction advances automatically — use Force to close the current lot.');
  }
  if (type === 'pause' || type === 'resume') {
    if (state.ended) return fail('The game has ended.');
    if (state.round < 1 || state.step === 'idle') return fail('The game has not started yet.');
    const t = state.timer;
    if (type === 'pause') {
      if (t.paused) return fail('The clock is already paused.');
      if (!t.endsAt) return fail('There is no running clock.');
      if (state.step === 'bidding') {
        // Active holds end at the pause moment and become locked bids.
        for (const p of allPlayers(state)) {
          if (p.holdingSince != null) closeHold(state, p, now, now, { silent: false });
        }
      }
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
    if (state.step === 'bidding') {
      resolveLot(state, now);
      return ok();
    }
    if (state.step === 'reveal') {
      advanceFromReveal(state, now);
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
  const actor = state.players?.[playerId];
  if (!actor) return fail('Unknown player.');
  if (state.step === 'idle') return fail('Wait for Round 1 to start.');
  if (state.step === 'reveal') return fail('The lot is being revealed — wait for the next one.');
  if (state.step !== 'bidding') return fail('Bidding is not open right now.');
  const t = state.timer;

  if (action.type === 'hold_start') {
    if (t.paused) return fail('The clock is paused.');
    if (!t.endsAt) return fail('Bidding is not open.');
    if (now > t.endsAt) return fail('Bidding has closed for this lot.');
    if (actor.holdingSince != null) return fail('You are already holding.');
    if (state.lotBids[actor.id]) return fail('You already placed your bid for this lot.');
    if (actor.remainingMs <= 0) return fail('You are out of time — no budget left to bid.');
    actor.holdingSince = now;
    pushEvent(
      state,
      {
        type: 'hold_started',
        round: state.round,
        playerId: actor.id,
        playerName: actor.name,
      },
      now,
    );
    return ok({ holdingSince: now });
  }

  if (action.type === 'hold_end') {
    if (t.paused) return fail('The clock is paused.');
    if (actor.holdingSince == null) {
      if (state.lotBids[actor.id]) return fail('Your bid for this lot is already locked in.');
      return fail('You are not holding the button.');
    }
    const deadline = t.endsAt;
    // A release arriving just after the deadline (small network jitter before
    // the server timer fires) is still capped at the deadline.
    const endAt = deadline != null ? Math.min(now, deadline) : now;
    const rec = closeHold(state, actor, endAt, now, { silent: false });
    if (deadline != null && now >= deadline) resolveLot(state, now);
    return ok({ durationMs: rec ? rec.durationMs : 0, remainingMs: actor.remainingMs });
  }

  return fail('Hold the button to bid.');
}

export function excludePlayer(state, playerId, now = Date.now()) {
  if (state.ended) return fail('The game has ended.');
  if (!state.players?.[playerId] || !state.order?.includes(playerId)) return ok();
  if (state.order.length <= 1) return fail('Cannot exclude the last remaining player.');

  state.order = state.order.filter((id) => id !== playerId);
  delete state.players[playerId];
  if (state.lotBids) delete state.lotBids[playerId];
  if (state.lastReveal) {
    state.lastReveal.bids = (state.lastReveal.bids || []).filter((r) => r.playerId !== playerId);
    if (state.lastReveal.winnerId === playerId) {
      state.lastReveal.winnerId = null;
      state.lastReveal.winnerName = null;
      state.lastReveal.winningDurationMs = 0;
      state.lastReveal.noWinner = true;
      state.lastReveal.tieBreak = null;
    }
  }
  if (state.order.length <= 1) endGame(state, now);
  return ok();
}

// ---------------------------------------------------------------------------
// Views (redacted, per audience)
// ---------------------------------------------------------------------------

function lotSummary(state) {
  const lot = state.lots[state.lotIndex] ?? state.lots[0] ?? null;
  if (!lot) return null;
  return {
    id: lot.id,
    number: lot.number,
    index: lot.number,
    total: state.lots.length,
    label: lot.label,
    variant: lot.variant,
  };
}

function currentHolding(state) {
  return allPlayers(state)
    .filter((p) => p.holdingSince != null)
    .map((p) => ({ id: p.id, name: p.name }));
}

function currentPlaced(state) {
  return allPlayers(state)
    .filter((p) => !!state.lotBids[p.id])
    .map((p) => ({ id: p.id, name: p.name }));
}

function publicPlayers(state, showTimes) {
  return allPlayers(state).map((p) => ({
    id: p.id,
    name: p.name,
    tokens: p.tokens,
    isHolding: p.holdingSince != null,
    placed: !!state.lotBids[p.id],
    ...(showTimes ? { remainingMs: p.remainingMs } : {}),
  }));
}

function publicStandings(state, showTimes) {
  return standingsPlayers(state, showTimes).map((p, i) => ({
    rank: i + 1,
    id: p.id,
    name: p.name,
    tokens: p.tokens,
    ...(showTimes ? { remainingMs: p.remainingMs } : {}),
  }));
}

function stepLabel(state) {
  if (state.ended) return 'GAME OVER';
  if (state.step === 'reveal') return 'REVEAL';
  if (state.step === 'bidding') return 'BIDDING';
  return 'GET READY';
}

function hostFeed(state) {
  const lines = [];
  const total = state.lots.length;
  for (const r of state.reveals.slice(-4)) {
    if (r.winnerId) {
      const tie = r.tieBreak === 'remaining'
        ? ' · tie on time'
        : r.tieBreak === 'draw'
          ? ' · draw tie-break'
          : '';
      lines.push({
        tone: 'gold',
        text: `Lot ${r.round}/${total}: ${r.winnerName} wins ${r.label} with ${formatBid(r.winningDurationMs)}${tie}`,
      });
    } else {
      lines.push({ tone: 'round', text: `Lot ${r.round}/${total}: passed in — no positive bids` });
    }
  }
  if (!state.ended && state.step === 'bidding') {
    const holding = currentHolding(state).length;
    const placed = currentPlaced(state).length;
    lines.push({
      tone: 'round',
      text: `Lot ${state.round}/${total} open — ${holding} holding, ${placed} bid${placed === 1 ? '' : 's'} locked in.`,
    });
  }
  if (!lines.length) {
    lines.push({
      tone: 'round',
      text: state.round < 1 ? 'Waiting for the host to begin Round 1.' : 'Time Auction in progress.',
    });
  }
  return lines.slice(-6);
}

function hostSummary(state) {
  const showTimes = isRevealOrEnded(state);
  const total = state.lots.length;
  const holding = currentHolding(state);
  const placed = currentPlaced(state);
  const ranked = standingsPlayers(state, showTimes);
  const leader = ranked[0] || null;
  const reveal = state.step === 'reveal' ? state.lastReveal : null;
  let label = stepLabel(state);
  if (!state.ended && state.step === 'bidding') label = `BIDDING · LOT ${state.round}/${total}`;
  else if (!state.ended && state.step === 'reveal') {
    label = `REVEAL · ${reveal?.winnerName ? reveal.winnerName.toUpperCase() : 'PASSED IN'}`;
  }
  let hint =
    'Players hold the button on their phone to bid — releasing locks the bid and spends their time.';
  if (state.ended) hint = 'Game over — points have been settled.';
  else if (state.step === 'reveal') hint = 'Reveal is on the TV. The next lot (or the result) starts automatically; Force skips ahead.';
  else if (state.step === 'bidding') hint = 'Force close ends bidding now — active holds count as bids ended at that moment.';
  else if (state.round < 1) hint = 'Everyone draws a private tie-break number on their phone. Once every phone has drawn, begin Round 1.';

  return {
    stepLabel: label,
    hint,
    stats: [
      { label: 'Lot', value: `${Math.max(1, state.round)} / ${total}` },
      { label: 'Phase', value: state.step === 'bidding' ? 'Bidding' : state.step === 'reveal' ? 'Reveal' : '—' },
      { label: 'Holding', value: String(holding.length) },
      { label: 'Bids in', value: `${placed.length} / ${state.order.length}` },
      { label: 'Token leader', value: leader ? `${leader.name} (${leader.tokens})` : '—' },
    ],
    feed: hostFeed(state),
    roster: ranked.map((p, i) => ({
      rank: i + 1,
      name: p.name,
      right: String(p.tokens),
      sub: showTimes
        ? `${p.tokens} token${p.tokens === 1 ? '' : 's'} · ${formatClock(p.remainingMs)} left`
        : `${p.tokens} token${p.tokens === 1 ? '' : 's'} · time hidden`,
    })),
  };
}

/** Public view — safe to display on the TV or send to every client. */
export function publicView(state, ctx = {}) {
  const total = state.lots.length;
  if (ctx.phase === 'dealing' || state.round === 0) {
    return {
      phase: 'dealing',
      ended: false,
      round: 0,
      awaitingNextRound: false,
      nextRound: null,
      totalRounds: total,
      totalLots: total,
      lot: null,
      step: 'idle',
      stepLabel: 'GET READY',
      roundMs: state.options.bidWindowMs,
      timer: state.timer,
      durations: state.durations,
      options: {
        lots: state.options.lots,
        startSeconds: state.options.startSeconds,
        bidWindowSeconds: state.options.bidWindowSeconds,
        revealSeconds: state.options.revealSeconds,
      },
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      players: [],
      standings: [],
      events: [],
      lastReveal: null,
      host: {
        hint: 'Everyone taps the paddle on their phone to draw a private tie-break number. Once every phone has drawn, begin Round 1.',
      },
    };
  }

  const ended = state.ended;
  const showTimes = isRevealOrEnded(state);
  const holding = currentHolding(state);
  const placed = currentPlaced(state);
  const reveal = state.step === 'reveal' || ended ? state.lastReveal : null;

  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    awaitingNextRound: false,
    nextRound: null,
    totalRounds: total,
    totalLots: total,
    lotIndex: state.lotIndex,
    lot: lotSummary(state),
    step: state.step,
    stepLabel: stepLabel(state),
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    options: {
      lots: state.options.lots,
      startSeconds: state.options.startSeconds,
      bidWindowSeconds: state.options.bidWindowSeconds,
      revealSeconds: state.options.revealSeconds,
    },
    holding,
    placed,
    holdingNames: holding.map((h) => h.name),
    placedNames: placed.map((p) => p.name),
    holdingCount: holding.length,
    placedCount: placed.length,
    totalPlayers: state.order.length,
    totalTokensAwarded: allPlayers(state).reduce((sum, p) => sum + p.tokens, 0),
    players: publicPlayers(state, showTimes),
    standings: publicStandings(state, showTimes),
    lastReveal: reveal,
    events: state.events,
    host: hostSummary(state),
    result: ended ? state.result : null,
  };
}

/** Private view for one player. Never contains another player's hidden budget. */
export function playerView(state, playerId, ctx = {}) {
  const actor = state.players?.[playerId];
  if (!actor) return null;
  const total = state.lots.length;

  if (ctx.phase === 'dealing' || state.round === 0) {
    const view = {
      phase: 'dealing',
      ended: false,
      round: 0,
      awaitingNextRound: false,
      nextRound: null,
      totalRounds: total,
      totalLots: total,
      step: 'idle',
      stepLabel: 'GET READY',
      roundMs: state.options.bidWindowMs,
      timer: state.timer,
      durations: state.durations,
      options: {
        lots: state.options.lots,
        startSeconds: state.options.startSeconds,
        bidWindowSeconds: state.options.bidWindowSeconds,
        revealSeconds: state.options.revealSeconds,
      },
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
        tiebreakNumber: actor.draw,
        remainingMs: actor.remainingMs,
        tokens: actor.tokens,
      };
    }
    return view;
  }

  const ended = state.ended;
  const showTimes = isRevealOrEnded(state);
  const holding = currentHolding(state);
  const placed = currentPlaced(state);
  const reveal = state.step === 'reveal' || ended ? state.lastReveal : null;
  const now = Number.isFinite(ctx.now) ? ctx.now : Date.now();
  const t = state.timer;

  const curBid = state.lotBids?.[playerId] || null;
  const bidForThisLot =
    state.step === 'bidding'
      ? curBid
      : [...actor.bids].reverse().find((b) => b.lot === state.round) || null;
  const canHold =
    !ended &&
    state.step === 'bidding' &&
    !t.paused &&
    actor.holdingSince == null &&
    !curBid &&
    actor.remainingMs > 0 &&
    t.endsAt != null &&
    now < t.endsAt;

  const you = {
    id: actor.id,
    name: actor.name,
    draw: actor.draw,
    tiebreakNumber: actor.draw,
    remainingMs: actor.remainingMs,
    spentMs: actor.spentMs,
    tokens: actor.tokens,
    isHolding: actor.holdingSince != null,
    holdingSince: actor.holdingSince,
    hasBidThisLot: !!bidForThisLot,
    myBidThisLotMs: bidForThisLot ? bidForThisLot.durationMs : null,
    canHold,
    canEndHold: !ended && state.step === 'bidding' && actor.holdingSince != null && !t.paused,
    bids: actor.bids.map((b) => ({
      lot: b.lot,
      durationMs: b.durationMs,
      remainingAfterMs: b.remainingAfterMs,
      won: actor.lotsWon.includes(b.lot),
    })),
    lotsWon: [...actor.lotsWon],
  };

  const markYou = (rows) => rows.map((r) => ({ ...r, isYou: r.id === playerId }));

  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    awaitingNextRound: false,
    nextRound: null,
    totalRounds: total,
    totalLots: total,
    lotIndex: state.lotIndex,
    lot: lotSummary(state),
    step: state.step,
    stepLabel: stepLabel(state),
    roundMs: state.roundMs,
    timer: state.timer,
    durations: state.durations,
    options: {
      lots: state.options.lots,
      startSeconds: state.options.startSeconds,
      bidWindowSeconds: state.options.bidWindowSeconds,
      revealSeconds: state.options.revealSeconds,
    },
    holding,
    placed,
    holdingNames: holding.map((h) => h.name),
    placedNames: placed.map((p) => p.name),
    holdingCount: holding.length,
    placedCount: placed.length,
    totalPlayers: state.order.length,
    totalTokensAwarded: allPlayers(state).reduce((sum, p) => sum + p.tokens, 0),
    players: markYou(publicPlayers(state, showTimes)),
    standings: markYou(publicStandings(state, showTimes)),
    lastReveal: reveal,
    you,
    events: state.events,
    result: ended ? state.result : null,
  };
}

// Human-readable description of a successful player action for the privileged
// action log (admin always; host when the admin shares the log).
export function describePlayerAction(state, playerId, action, result) {
  const actor = state?.players?.[playerId];
  if (!actor || !action) return null;
  const lot = state.round || 0;
  if (action.type === 'hold_start') {
    return { kind: 'bid', text: `started holding to bid on lot ${lot}` };
  }
  if (action.type === 'hold_end') {
    const ms = result && Number.isFinite(result.durationMs) ? result.durationMs : null;
    return {
      kind: 'bid',
      text:
        ms != null
          ? `released — bid ${formatBid(ms)} on lot ${lot}`
          : `released their bid on lot ${lot}`,
    };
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
