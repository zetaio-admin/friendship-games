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
//      The longest positive bid wins the gemstone token. Ties on duration go to
//      the player with more remaining time; a still-tied pair goes to the lower
//      secret pre-game draw. If nobody bid more than 0, the lot is passed in.
//   3. The next lot starts automatically after the reveal; after the final lot
//      the ranking (total gem value → remaining time → draw) pays out
//      game-night points: 1st +4, 2nd +2, 3rd +1, second-last −1, last −2
//      (2 players: 1st +4, last −2). Each token is a gemstone with a type
//      multiplier and a karat value; value = type multiplier × karat.
//   4. Every player privately sees the full set of tokens on auction during the
//      draw, before any bidding starts — sorted like a catalogue, with no
//      auction order revealed. Live public views never show who is holding,
//      who has bid, or how long anyone has held.

export const MIN_PLAYERS = 2;
export const MAX_PLAYERS = Infinity;

export const LOT_CHOICES = Object.freeze([0, 10, 14, 19, 24]);
const LEGACY_LOT_CHOICES = Object.freeze([9, 13]);
export const START_SECONDS_CHOICES = Object.freeze([300, 600, 900]);
export const BID_WINDOW_SECONDS_CHOICES = Object.freeze([30, 45, 60, 90, 120]);
export const REVEAL_SECONDS_CHOICES = Object.freeze([3, 4, 5, 6, 8]);

export const DEFAULTS = Object.freeze({
  lots: 0, // 0 = Auto (10+ lots scaling with player count)
  startSeconds: 300, // 5:00 per player
  bidWindowSeconds: 45,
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

/** Gemstone token types. A token's value is `multiplier × karat`. */
export const GEM_TYPE_ORDER = Object.freeze(['gold', 'ruby', 'emerald', 'sapphire', 'diamond']);
export const GEM_TYPES = Object.freeze({
  gold: Object.freeze({ type: 'gold', label: 'Gold', multiplier: 2 }),
  ruby: Object.freeze({ type: 'ruby', label: 'Ruby', multiplier: 3 }),
  emerald: Object.freeze({ type: 'emerald', label: 'Emerald', multiplier: 4 }),
  sapphire: Object.freeze({ type: 'sapphire', label: 'Sapphire', multiplier: 5 }),
  diamond: Object.freeze({ type: 'diamond', label: 'Diamond', multiplier: 6 }),
});

/** One gemstone token: `value = type multiplier × karat` (e.g. Diamond 2K = 6 × 2 = 12). */
export function makeToken(type, karat) {
  const meta = GEM_TYPES[type];
  if (!meta) throw new Error(`Unknown gemstone type: ${type}`);
  const k = Math.trunc(Number(karat));
  if (!Number.isFinite(k) || k < 1) throw new Error('Token karat must be a positive whole number.');
  return {
    id: `${type}-${k}k`,
    type,
    karat: k,
    multiplier: meta.multiplier,
    value: meta.multiplier * k,
    label: `${meta.label} ${k}K`,
  };
}

/**
 * The 24-token master catalogue (Gold ×2, Ruby ×3, Emerald ×4, Sapphire ×5,
 * Diamond ×6). Auto lot scaling deals 10+ lots based on player count so larger
 * tables always have enough gemstones to contest; `createGame` shuffles the
 * order so no one can infer which token comes up next from the catalogue.
 */
export const TOKEN_CATALOG = Object.freeze([
  makeToken('gold', 2),
  makeToken('gold', 3),
  makeToken('gold', 4),
  makeToken('gold', 5),
  makeToken('gold', 6),
  makeToken('ruby', 1),
  makeToken('ruby', 2),
  makeToken('ruby', 3),
  makeToken('ruby', 4),
  makeToken('ruby', 5),
  makeToken('ruby', 6),
  makeToken('emerald', 1),
  makeToken('emerald', 2),
  makeToken('emerald', 3),
  makeToken('emerald', 4),
  makeToken('emerald', 5),
  makeToken('sapphire', 1),
  makeToken('sapphire', 2),
  makeToken('sapphire', 3),
  makeToken('sapphire', 4),
  makeToken('diamond', 1),
  makeToken('diamond', 2),
  makeToken('diamond', 3),
  makeToken('diamond', 4),
]);

/** Auto lot count: always 10+ lots, scaling up with player count up to 24. */
export function recommendedLotsFor(playerCount) {
  const n = Math.max(MIN_PLAYERS, Math.trunc(Number(playerCount) || MIN_PLAYERS));
  return Math.max(10, Math.min(TOKEN_CATALOG.length, 8 + n));
}

/** Evenly spread catalogue subset for an auction of `count` lots (1–19). */
export function catalogFor(count) {
  const n = Math.max(1, Math.min(TOKEN_CATALOG.length, Math.trunc(Number(count) || 0)));
  if (n >= TOKEN_CATALOG.length) return TOKEN_CATALOG.map((t) => ({ ...t }));
  if (n === 1) return [{ ...TOKEN_CATALOG[0] }];
  const picked = [];
  const used = new Set();
  for (let i = 0; i < n; i++) {
    let idx = Math.round((i * (TOKEN_CATALOG.length - 1)) / (n - 1));
    while (used.has(idx)) idx = (idx + 1) % TOKEN_CATALOG.length;
    used.add(idx);
    picked.push({ ...TOKEN_CATALOG[idx] });
  }
  return picked;
}

/** Catalogue-sorted preview of every token in this auction (no auction order). */
export function tokenPreviewList(state) {
  const typeOrder = new Map(GEM_TYPE_ORDER.map((t, i) => [t, i]));
  return (state?.lots || [])
    .map((lot) => ({
      id: lot.id,
      type: lot.type,
      karat: lot.karat,
      multiplier: lot.multiplier,
      value: lot.value,
      label: lot.label,
    }))
    .sort(
      (a, b) =>
        (typeOrder.get(a.type) ?? 99) - (typeOrder.get(b.type) ?? 99) ||
        a.karat - b.karat ||
        a.value - b.value,
    );
}

const ok = (extra = {}) => ({ ok: true, ...extra });
const fail = (error) => ({ ok: false, error });

export const meta = {
  id: 'time-auction',
  title: 'Time Auction',
  tagline: 'Hold to bid. Spend your clock. Win the gems.',
  description:
    'Everyone starts with a private clock. Each lot is a blind all-pay auction for a gemstone token with a type × karat value: hold the button to bid, the longest hold wins the gem, and every second you spend is gone whether you win or lose. Study the full set of tokens before the first bid, then finish with the highest total gem value.',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '2+ players',
  durationLabel: '15–35 min',
  accent: '#f0a35c',
  tournament: { minBatchSize: 2, idealBatchSize: 8, maxBatchSize: 10 },
  optionDefs: [
    {
      key: 'lots',
      label: 'Auctions',
      type: 'select',
      default: DEFAULTS.lots,
      choices: [
        { value: 0, label: 'Auto (10+ by players)' },
        { value: 10, label: '10 lots (quick)' },
        { value: 14, label: '14 lots' },
        { value: 19, label: '19 lots' },
        { value: 24, label: '24 lots (epic)' },
      ],
    },
    {
      key: 'startSeconds',
      label: 'Time budget',
      type: 'select',
      default: DEFAULTS.startSeconds,
      choices: [
        { value: 300, label: '5:00 per player (standard)' },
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
        { value: 30, label: '30 seconds' },
        { value: 45, label: '45 seconds (standard)' },
        { value: 60, label: '60 seconds (1 min)' },
        { value: 90, label: '90 seconds' },
        { value: 120, label: '2 minutes (deep bids)' },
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
        { value: 6, label: '6 seconds' },
        { value: 8, label: '8 seconds' },
      ],
    },
  ],
};

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------

function normalizeOptions(options = {}, playerCount = MIN_PLAYERS) {
  const pick = (value, choices, fallback) => {
    const n = Number(value);
    return choices.includes(n) ? n : fallback;
  };
  const validLots = [...LOT_CHOICES, ...LEGACY_LOT_CHOICES];
  const rawLots = pick(options.lots, validLots, DEFAULTS.lots);
  const lots = rawLots === 0 ? recommendedLotsFor(playerCount) : rawLots;
  const startSeconds = pick(options.startSeconds, START_SECONDS_CHOICES, DEFAULTS.startSeconds);
  const bidWindowSeconds = pick(
    options.bidWindowSeconds,
    BID_WINDOW_SECONDS_CHOICES,
    DEFAULTS.bidWindowSeconds,
  );
  const revealSeconds = pick(options.revealSeconds, REVEAL_SECONDS_CHOICES, DEFAULTS.revealSeconds);
  return {
    lots,
    lotsMode: rawLots,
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

function freshLots(count, rng = Math.random) {
  // Catalogue order is display-only; the auction order is shuffled and secret.
  return shuffle(catalogFor(count), rng);
}

function tokenValueOf(player) {
  return Number(player?.tokenValue) || 0;
}

function rankedPlayers(state) {
  return allPlayers(state).sort(
    (a, b) =>
      tokenValueOf(b) - tokenValueOf(a) ||
      b.remainingMs - a.remainingMs ||
      a.draw - b.draw,
  );
}

function standingsPlayers(state, showTimes) {
  const orderIndex = new Map(state.order.map((id, i) => [id, i]));
  return allPlayers(state).sort(
    (a, b) =>
      tokenValueOf(b) - tokenValueOf(a) ||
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
  const opts = normalizeOptions(options, n);
  const draws = shuffle(
    Array.from({ length: n }, (_, i) => i + 1),
    rng,
  );
  const lots = freshLots(opts.lots, rng);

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
      tokenValue: 0,
      holdingSince: null,
      bids: [],
      lotsWon: [],
      wonTokens: [],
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

  const lot = state.lots[lotIndex];
  pushEvent(
    state,
    {
      type: 'lot_started',
      round: state.round,
      lotIndex,
      totalLots: state.lots.length,
      label: lot.label,
      token: { id: lot.id, type: lot.type, karat: lot.karat, multiplier: lot.multiplier, value: lot.value, label: lot.label },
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

  // Live holds and locked bids are private progress — no public event is
  // emitted, so neither the TV nor other phones can track who is holding.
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

  const lot = state.lots[state.lotIndex];
  const token = {
    id: lot.id,
    type: lot.type,
    karat: lot.karat,
    multiplier: lot.multiplier,
    value: lot.value,
    label: lot.label,
  };
  const winner = best ? best.player : null;
  if (winner) {
    winner.tokens += 1;
    winner.tokenValue = tokenValueOf(winner) + lot.value;
    winner.lotsWon.push(state.round);
    winner.wonTokens.push({ lot: state.round, ...token });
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
    label: lot.label,
    token,
    bids: bidRows,
    winnerId: winner ? winner.id : null,
    winnerName: winner ? winner.name : null,
    winningDurationMs: best ? best.durationMs : 0,
    winningValue: winner ? lot.value : 0,
    noWinner: !winner,
    tieBreak,
    resolvedAt: closeAt,
  };

  state.lastReveal = record;
  state.reveals.push(record);
  state.lotBids = {};
  for (const p of allPlayers(state)) p.holdingSince = null;

  state.step = 'reveal';
  const hasNextLot = state.lotIndex + 1 < state.lots.length;
  if (hasNextLot) {
    // Pause on the Lot Reveal until the host clicks Start Round N+1.
    state.awaitingNextRound = true;
    state.awaitingRound = state.round + 1;
    state.roundMs = 0;
    state.timer = { endsAt: null, remainingMs: null, paused: false };
  } else {
    state.awaitingNextRound = false;
    state.awaitingRound = null;
    state.roundMs = state.options.revealMs;
    state.timer = {
      endsAt: now + state.options.revealMs,
      remainingMs: null,
      paused: false,
    };
  }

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
    const tokensLabel = `${p.tokens} gem${p.tokens === 1 ? '' : 's'}`;
    return {
      id: p.id,
      name: p.name,
      rank,
      draw: p.draw,
      tokens: p.tokens,
      tokenValue: tokenValueOf(p),
      remainingMs: p.remainingMs,
      spentMs: p.spentMs,
      lotsWon: [...p.lotsWon],
      wonTokens: (p.wonTokens || []).map((t) => ({ ...t })),
      points: delta,
      detail: `${tokenValueOf(p)} pts from ${tokensLabel} · ${formatClock(p.remainingMs)} left · ${formatBid(p.spentMs)} spent`,
      team: rank === 1 ? 'champion' : null,
    };
  });
  const top = players[0];
  const second = players[1] || null;

  let reason = 'highest_value';
  if (second && second.tokenValue === top.tokenValue) {
    if (top.remainingMs > second.remainingMs) reason = 'time_tiebreak';
    else reason = 'draw_tiebreak';
  }

  const tieNote =
    reason === 'time_tiebreak'
      ? ' — tied on gem value, wins on remaining time'
      : reason === 'draw_tiebreak'
        ? ' — tied on gem value and time, wins on the draw'
        : '';

  state.result = {
    winner: 'champion',
    winnerId: top.id,
    winnerName: top.name,
    winnerLabel: `${top.name} wins Time Auction`,
    headline: `${top.name} wins Time Auction`,
    subline: `${top.tokenValue} gem value from ${top.tokens} token${top.tokens === 1 ? '' : 's'} after ${state.lots.length} lots${tieNote}`,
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
      tokenValue: top.tokenValue,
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
    if (state.ended) return fail('The game has ended.');
    if (state.step === 'reveal' && (state.awaitingNextRound || state.lotIndex + 1 >= state.lots.length)) {
      advanceFromReveal(state, now);
      return ok();
    }
    return fail('The current lot is still open — wait for bidding to finish or use Force.');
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

/** True when every eligible player has locked in a bid or passed (zero waiting left). */
function allBidsIn(state) {
  const players = allPlayers(state);
  if (!players.length) return false;
  for (const p of players) {
    if (p.holdingSince != null) return false;
    if (p.remainingMs <= 0) continue;
    if (!state.lotBids[p.id]) return false;
  }
  return true;
}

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
    if ((deadline != null && now >= deadline) || allBidsIn(state)) resolveLot(state, now);
    return ok({ durationMs: rec ? rec.durationMs : 0, remainingMs: actor.remainingMs });
  }

  if (action.type === 'pass') {
    if (t.paused) return fail('The clock is paused.');
    if (!t.endsAt) return fail('Bidding is not open.');
    if (now > t.endsAt) return fail('Bidding has closed for this lot.');
    if (actor.holdingSince != null) return fail('Release your hold instead of passing.');
    if (state.lotBids[actor.id]) return fail('You already locked in for this lot.');
    const rec = { durationMs: 0, at: now, remainingAfterMs: actor.remainingMs, passed: true };
    state.lotBids[actor.id] = rec;
    actor.bids.push({
      lot: state.round,
      durationMs: 0,
      remainingAfterMs: actor.remainingMs,
      at: now,
      passed: true,
    });
    if (allBidsIn(state)) resolveLot(state, now);
    return ok({ durationMs: 0, passed: true, remainingMs: actor.remainingMs });
  }

  return fail('Hold the button to bid or tap Pass.');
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
      state.lastReveal.winningValue = 0;
      state.lastReveal.noWinner = true;
      state.lastReveal.tieBreak = null;
    }
  }
  if (state.order.length <= 1) endGame(state, now);
  else if (state.step === 'bidding' && allBidsIn(state)) resolveLot(state, now);
  return ok();
}

// ---------------------------------------------------------------------------
// Views (redacted, per audience)
// ---------------------------------------------------------------------------

function lotSummary(state) {
  const lot = state.lots[state.lotIndex] ?? state.lots[0] ?? null;
  if (!lot) return null;
  const number = state.round || 1;
  return {
    id: lot.id,
    number,
    index: number,
    total: state.lots.length,
    label: lot.label,
    type: lot.type,
    karat: lot.karat,
    multiplier: lot.multiplier,
    value: lot.value,
  };
}

function publicPlayers(state, showTimes) {
  return allPlayers(state).map((p) => ({
    id: p.id,
    name: p.name,
    tokens: p.tokens,
    tokenValue: tokenValueOf(p),
    ...(showTimes ? { remainingMs: p.remainingMs } : {}),
  }));
}

function publicStandings(state, showTimes) {
  return standingsPlayers(state, showTimes).map((p, i) => ({
    rank: i + 1,
    id: p.id,
    name: p.name,
    tokens: p.tokens,
    tokenValue: tokenValueOf(p),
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
  if (!state.ended && state.step === 'bidding') {
    const lot = state.lots[state.lotIndex];
    lines.push({
      tone: 'round',
      text: lot
        ? `Lot ${state.round}/${total} open — bidding window open for ${lot.label} (${lot.value} pts).`
        : `Lot ${state.round}/${total} open — bidding window open.`,
    });
  }
  for (const r of state.reveals.slice().reverse()) {
    if (r.winnerId) {
      const tie = r.tieBreak === 'remaining'
        ? ' · tie on time'
        : r.tieBreak === 'draw'
          ? ' · draw tie-break'
          : '';
      const val = r.token?.value != null ? ` (${r.token.value} pts)` : '';
      lines.push({
        tone: 'gold',
        text: `Lot ${r.round}/${total}: ${r.winnerName} wins ${r.label}${val} with ${formatBid(r.winningDurationMs)}${tie}`,
      });
    } else {
      lines.push({ tone: 'round', text: `Lot ${r.round}/${total}: passed in — no positive bids` });
    }
    if (lines.length >= 6) break;
  }
  if (!lines.length) {
    lines.push({
      tone: 'round',
      text: state.round < 1 ? 'Waiting for the host to begin Round 1.' : 'Time Auction in progress.',
    });
  }
  return lines.slice(0, 6);
}

function hostSummary(state) {
  const showTimes = isRevealOrEnded(state);
  const total = state.lots.length;
  const ranked = standingsPlayers(state, showTimes);
  const leader = ranked[0] || null;
  const reveal = state.step === 'reveal' ? state.lastReveal : null;
  const curLot = state.lots[state.lotIndex] || null;
  const vaultLots = state.lots.slice(state.reveals.length);
  const vaultLeftLots = vaultLots.length;
  const vaultLeftPts = vaultLots.reduce((sum, l) => sum + (Number(l?.value) || 0), 0);
  let label = stepLabel(state);
  if (!state.ended && state.step === 'bidding') label = `BIDDING · LOT ${state.round}/${total}`;
  else if (!state.ended && state.step === 'reveal') {
    label = `REVEAL · ${reveal?.winnerName ? reveal.winnerName.toUpperCase() : 'PASSED IN'}`;
  }
  let hint =
    'Players hold the button on their phone to bid — releasing locks the bid and spends their time.';
  if (state.ended) hint = 'Game over — points have been settled.';
  else if (state.step === 'reveal') {
    hint = state.awaitingNextRound
      ? `Reveal is on the TV. Click Start Round ${state.awaitingRound} when the table is ready for the next lot.`
      : 'Final reveal is on the TV. Final standings appear next (or click Force to finish now).';
  }
  else if (state.step === 'bidding') hint = 'Force close ends bidding now — active holds count as bids ended at that moment.';
  else if (state.round < 1) hint = 'Everyone draws a private tie-break number on their phone. Once every phone has drawn, begin Round 1.';

  return {
    stepLabel: label,
    hint,
    stats: [
      { label: 'Lot', value: `${Math.max(1, state.round)} / ${total}` },
      { label: 'Vault left', value: `${vaultLeftLots} lot${vaultLeftLots === 1 ? '' : 's'} · ${vaultLeftPts} pts` },
      { label: 'Token', value: curLot ? `${curLot.label} · ${curLot.value} pts` : '—' },
      { label: 'Value leader', value: leader ? `${leader.name} (${tokenValueOf(leader)} pts)` : '—' },
    ],
    feed: hostFeed(state),
    roster: ranked.map((p, i) => ({
      rank: i + 1,
      name: p.name,
      right: `${tokenValueOf(p)} pts`,
      sub: showTimes
        ? `${p.tokens} gem${p.tokens === 1 ? '' : 's'} · ${formatClock(p.remainingMs)} left`
        : `${p.tokens} gem${p.tokens === 1 ? '' : 's'} · time hidden`,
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
      biddingOpen: false,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      players: [],
      standings: [],
      events: [],
      lastReveal: null,
      totalTokensAwarded: 0,
      totalValueAwarded: 0,
      host: {
        hint: 'Everyone taps the paddle on their phone to draw a private tie-break number. Once every phone has drawn, begin Round 1.',
      },
    };
  }

  const ended = state.ended;
  const showTimes = isRevealOrEnded(state);
  const reveal = state.step === 'reveal' || ended ? state.lastReveal : null;

  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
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
    biddingOpen: !ended && state.step === 'bidding' && !state.timer?.paused,
    totalPlayers: state.order.length,
    totalTokensAwarded: allPlayers(state).reduce((sum, p) => sum + p.tokens, 0),
    totalValueAwarded: allPlayers(state).reduce((sum, p) => sum + tokenValueOf(p), 0),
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
      biddingOpen: false,
      drawn: !!ctx.drawn,
      drawnCount: ctx.drawnCount ?? 0,
      totalPlayers: ctx.totalPlayers ?? state.order.length,
      tokenPreview: tokenPreviewList(state),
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
        tokenValue: tokenValueOf(actor),
      };
    }
    return view;
  }

  const ended = state.ended;
  const showTimes = isRevealOrEnded(state);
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
    tokenValue: tokenValueOf(actor),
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
    wonTokens: (actor.wonTokens || []).map((t) => ({ ...t })),
  };

  const markYou = (rows) => rows.map((r) => ({ ...r, isYou: r.id === playerId }));

  return {
    phase: ended ? 'ended' : 'playing',
    ended,
    round: state.round,
    awaitingNextRound: !!state.awaitingNextRound,
    nextRound: state.awaitingRound ?? null,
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
    biddingOpen: !ended && state.step === 'bidding' && !state.timer?.paused,
    totalPlayers: state.order.length,
    totalTokensAwarded: allPlayers(state).reduce((sum, p) => sum + p.tokens, 0),
    totalValueAwarded: allPlayers(state).reduce((sum, p) => sum + tokenValueOf(p), 0),
    tokenPreview: tokenPreviewList(state),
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
  if (action.type === 'pass') {
    return { kind: 'bid', text: `passed on lot ${lot} (0s)` };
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
