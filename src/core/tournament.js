// Pure, deterministic, JSON-serializable Tournament / Heat Batch Engine.
// Enables larger groups (e.g. 12–40 players) to play any supported Whisoo game
// in balanced elimination heats (Qualifiers → Quarterfinals → Semifinals → Grand Final)
// while persisting cleanly inside `session.tournament` across server restarts.

function toPositiveInt(value, fallback) {
  const n = Number(value);
  if (!Number.isFinite(n) || n <= 0) return fallback;
  return Math.trunc(n);
}

function shuffleWithRng(items, rng = Math.random) {
  const arr = [...items];
  for (let i = arr.length - 1; i > 0; i--) {
    const r = Number(rng());
    const clamped = Number.isFinite(r) ? Math.min(Math.max(r, 0), 0.999999999999) : 0;
    const j = Math.floor(clamped * (i + 1));
    const tmp = arr[i];
    arr[i] = arr[j];
    arr[j] = tmp;
  }
  return arr;
}

/**
 * Derive tournament batch configuration from a game's metadata.
 * Honors optional `gameMeta.tournament` overrides while enforcing
 * `2 <= minBatchSize <= idealBatchSize <= maxBatchSize`.
 */
export function tournamentConfigFor(gameMeta) {
  const meta = gameMeta || {};
  const t = meta.tournament || {};
  const rawMin = t.minBatchSize ?? meta.minPlayers ?? 2;
  const minBatchSize = Math.max(2, toPositiveInt(rawMin, 2));
  const defaultIdeal = minBatchSize >= 7 ? 8 : 6;
  const defaultMax = minBatchSize >= 7 ? 12 : 8;
  const idealBatchSize = Math.max(minBatchSize, toPositiveInt(t.idealBatchSize ?? defaultIdeal, defaultIdeal));
  const maxBatchSize = Math.max(idealBatchSize, toPositiveInt(t.maxBatchSize ?? defaultMax, defaultMax));
  return { minBatchSize, idealBatchSize, maxBatchSize };
}

/**
 * Returns true whenever at least 2 valid heats can be formed without violating minBatchSize.
 */
export function canRunTournament(playerCount, gameMeta) {
  const n = Number(playerCount);
  if (!Number.isFinite(n) || n < 0) return false;
  const { minBatchSize } = tournamentConfigFor(gameMeta);
  return Math.trunc(n) >= minBatchSize * 2;
}

/**
 * Returns true when a tournament is possible AND playerCount exceeds maxBatchSize.
 */
export function shouldSuggestTournament(playerCount, gameMeta) {
  if (!canRunTournament(playerCount, gameMeta)) return false;
  const { maxBatchSize } = tournamentConfigFor(gameMeta);
  return Math.trunc(Number(playerCount)) > maxBatchSize;
}

/**
 * Human-readable tournament stage label based on the number of heats in the stage.
 */
export function stageLabelFor(heatCount) {
  if (heatCount <= 1) return 'Grand Final';
  if (heatCount === 2) return 'Semifinals';
  if (heatCount <= 4) return 'Quarterfinals';
  if (heatCount <= 8) return 'Round of 16';
  return 'Qualifiers';
}

function isAwkwardNextCount(nextN, { minBatchSize, maxBatchSize }) {
  if (nextN <= maxBatchSize) return false; // Clean single-heat Grand Final.
  if (nextN < minBatchSize * 2) return true; // Forced oversized Grand Final (> maxBatchSize).
  return Math.ceil(nextN / maxBatchSize) > Math.floor(nextN / minBatchSize);
}

function chooseHeatCount(n, { minBatchSize, idealBatchSize, maxBatchSize }) {
  const maxK = Math.floor(n / minBatchSize);
  const minK = Math.max(2, Math.ceil(n / maxBatchSize));
  if (minK > maxK) return maxK;

  let bestK = minK;
  let bestScore = Infinity;
  for (let k = minK; k <= maxK; k++) {
    const avg = n / k;
    const dist = Math.abs(avg - idealBatchSize);
    // Slight preference for smaller k on exact ties (fewer heats, faster convergence).
    const score = dist + k * 1e-6;
    if (score < bestScore) {
      bestScore = score;
      bestK = k;
    }
  }
  return bestK;
}

function chooseAdvanceCount(n, heatCount, minHeatSize, config) {
  const { minBatchSize } = config;
  const minAdvance = Math.max(1, Math.ceil(minBatchSize / heatCount));
  const maxAdvance = Math.max(minAdvance, minHeatSize - 1);

  // Target advancing roughly 45–52% of the stage while ensuring strict reduction
  // and preferring next-stage totals that avoid oversized dead-zone finals.
  const TARGET_RATIO = 0.485;
  const candidates = [];
  for (let a = minAdvance; a <= maxAdvance; a++) {
    const nextN = heatCount * a;
    if (nextN >= n) continue;
    const ratio = nextN / n;
    const awkward = isAwkwardNextCount(nextN, config);
    const dist = Math.abs(ratio - TARGET_RATIO);
    candidates.push({ a, nextN, ratio, awkward, dist });
  }

  if (candidates.length === 0) {
    return minAdvance;
  }

  // Prefer clean (non-awkward) candidates within a reasonable advancement band (<= 65%).
  const cleanReasonable = candidates.filter((c) => !c.awkward && c.ratio <= 0.65);
  const pool =
    cleanReasonable.length > 0
      ? cleanReasonable
      : candidates.filter((c) => !c.awkward).length > 0
        ? candidates.filter((c) => !c.awkward)
        : candidates;

  pool.sort((x, y) => {
    // Strongly prefer advancing <= 60% so tournaments always converge in <= 4 stages.
    const xOver = x.ratio > 0.60 ? 1 : 0;
    const yOver = y.ratio > 0.60 ? 1 : 0;
    if (xOver !== yOver) return xOver - yOver;
    if (Math.abs(x.dist - y.dist) > 1e-9) return x.dist - y.dist;
    return x.a - y.a;
  });

  return pool[0].a;
}

/**
 * Split remaining players into balanced heats for a single stage and compute
 * how many players advance from each heat.
 *
 * Players are dealt round-robin across heats so pre-grouped qualifiers from
 * previous heats are naturally spread into different heats in the next stage.
 */
export function planStageHeats(playerIds, configInput = {}) {
  const ids = Array.isArray(playerIds) ? [...playerIds] : [];
  const config = tournamentConfigFor({ tournament: configInput });
  const n = ids.length;

  if (n === 0) {
    return { label: stageLabelFor(1), heats: [] };
  }

  if (n <= config.maxBatchSize || n < config.minBatchSize * 2) {
    return {
      label: stageLabelFor(1),
      heats: [
        {
          index: 0,
          label: 'Grand Final',
          playerIds: ids,
          advanceCount: 1,
          status: 'pending',
          advancingIds: [],
          eliminatedIds: [],
          ranking: [],
        },
      ],
    };
  }

  const k = chooseHeatCount(n, config);
  const buckets = Array.from({ length: k }, () => []);
  for (let i = 0; i < n; i++) {
    buckets[i % k].push(ids[i]);
  }

  const minHeatSize = Math.floor(n / k);
  const advanceCount = chooseAdvanceCount(n, k, minHeatSize, config);

  const heats = buckets.map((bucket, index) => ({
    index,
    label: `Heat ${index + 1}`,
    playerIds: bucket,
    advanceCount,
    status: 'pending',
    advancingIds: [],
    eliminatedIds: [],
    ranking: [],
  }));

  return {
    label: stageLabelFor(heats.length),
    heats,
  };
}

/**
 * Create a new JSON-serializable tournament state from a roster of players.
 */
export function createTournament({
  gameId,
  gameTitle,
  players,
  gameMeta,
  rng = Math.random,
  now = Date.now(),
}) {
  const config = tournamentConfigFor(gameMeta);
  const seen = new Set();
  const cleanPlayers = [];
  for (const p of Array.isArray(players) ? players : []) {
    if (!p || !p.id || seen.has(p.id)) continue;
    seen.add(p.id);
    cleanPlayers.push({ id: String(p.id), name: String(p.name ?? p.id) });
  }

  if (cleanPlayers.length < config.minBatchSize) {
    throw new Error(
      `Need at least ${config.minBatchSize} players to start a tournament (got ${cleanPlayers.length}).`,
    );
  }

  const roster = {};
  for (const p of cleanPlayers) {
    roster[p.id] = { id: p.id, name: p.name };
  }

  const shuffledIds = shuffleWithRng(
    cleanPlayers.map((p) => p.id),
    rng,
  );
  const stagePlan = planStageHeats(shuffledIds, config);
  if (stagePlan.heats.length > 0) {
    stagePlan.heats[0].status = 'active';
  }

  const r = Number(rng());
  const suffix = Math.floor((Number.isFinite(r) ? Math.min(Math.max(r, 0), 0.999999999) : 0) * 1e9)
    .toString(36)
    .padStart(6, '0');
  const id = `trn_${Number(now).toString(36)}_${suffix}`;

  return {
    id,
    gameId: String(gameId ?? gameMeta?.id ?? ''),
    gameTitle: String(gameTitle ?? gameMeta?.title ?? gameId ?? 'Tournament'),
    config,
    status: 'active',
    createdAt: now,
    completedAt: null,
    stageIndex: 0,
    heatIndex: 0,
    roster,
    stages: [
      {
        index: 0,
        label: stagePlan.label,
        heats: stagePlan.heats,
      },
    ],
    eliminated: {},
    championIds: [],
    finalRanking: [],
  };
}

export function currentStage(tournament) {
  if (!tournament || !Array.isArray(tournament.stages)) return null;
  return tournament.stages[tournament.stageIndex] ?? null;
}

export function currentHeat(tournament) {
  const stage = currentStage(tournament);
  if (!stage || !Array.isArray(stage.heats)) return null;
  return stage.heats[tournament.heatIndex] ?? null;
}

function isGrandFinalHeat(stage, heat) {
  return Boolean(stage && heat && stage.heats.length === 1 && heat.advanceCount === 1);
}

function finiteNumberOrNull(v) {
  if (typeof v !== 'number' || !Number.isFinite(v)) return null;
  return v;
}

function extractHeatRanking(tournament, heat, gameResult) {
  const resultPlayers = Array.isArray(gameResult?.players) ? gameResult.players : [];
  const pointsMap = gameResult?.points && typeof gameResult.points === 'object' ? gameResult.points : {};
  const byId = new Map();
  for (const rp of resultPlayers) {
    if (rp && rp.id != null) byId.set(String(rp.id), rp);
  }

  const entries = heat.playerIds.map((id) => {
    const rp = byId.get(id) || null;
    const rosterEntry = tournament.roster?.[id];
    const name = String(rp?.name ?? rosterEntry?.name ?? id);
    const rankVal = finiteNumberOrNull(rp?.rank);
    const pointsVal =
      finiteNumberOrNull(rp?.points) ??
      finiteNumberOrNull(pointsMap[id]) ??
      0;
    const scoreVal =
      finiteNumberOrNull(rp?.score) ??
      finiteNumberOrNull(rp?.total) ??
      finiteNumberOrNull(rp?.tokenValue) ??
      null;
    const aliveVal = typeof rp?.alive === 'boolean' ? (rp.alive ? 1 : 0) : null;
    return {
      id,
      name,
      present: Boolean(rp),
      rankVal,
      pointsVal,
      scoreVal,
      aliveVal,
    };
  });

  entries.sort((a, b) => {
    if (a.present !== b.present) return a.present ? -1 : 1;
    if (a.rankVal !== null || b.rankVal !== null) {
      if (a.rankVal === null) return 1;
      if (b.rankVal === null) return -1;
      if (a.rankVal !== b.rankVal) return a.rankVal - b.rankVal;
    }
    if (a.pointsVal !== b.pointsVal) return b.pointsVal - a.pointsVal;
    if (a.scoreVal !== null || b.scoreVal !== null) {
      const sa = a.scoreVal ?? -Infinity;
      const sb = b.scoreVal ?? -Infinity;
      if (sa !== sb) return sb - sa;
    }
    if (a.aliveVal !== null || b.aliveVal !== null) {
      const aa = a.aliveVal ?? -1;
      const ab = b.aliveVal ?? -1;
      if (aa !== ab) return ab - aa;
    }
    const nameCmp = a.name.localeCompare(b.name);
    if (nameCmp !== 0) return nameCmp;
    return a.id.localeCompare(b.id);
  });

  return entries;
}

function buildFinalRanking(tournament, finalStage, finalHeat) {
  const championSet = new Set(tournament.championIds);
  const placed = new Set();
  const rows = [];

  for (const r of finalHeat.ranking) {
    placed.add(r.id);
    rows.push({
      id: r.id,
      name: r.name,
      stageIndex: finalStage.index,
      stageLabel: finalStage.label,
      heatLabel: finalHeat.label,
      heatRank: r.rank,
      points: r.points,
      score: r.score,
      champion: championSet.has(r.id),
    });
  }

  const elimRows = [];
  for (const [id, info] of Object.entries(tournament.eliminated || {})) {
    if (placed.has(id)) continue;
    placed.add(id);
    elimRows.push({
      id,
      name: tournament.roster?.[id]?.name ?? id,
      stageIndex: info.stageIndex ?? -1,
      stageLabel: info.stageLabel,
      heatLabel: info.heatLabel,
      heatRank: info.rank ?? 999,
      points: info.points ?? 0,
      score: info.score ?? null,
      champion: false,
    });
  }

  elimRows.sort((a, b) => {
    if (a.stageIndex !== b.stageIndex) return b.stageIndex - a.stageIndex;
    if (a.heatRank !== b.heatRank) return a.heatRank - b.heatRank;
    if (a.points !== b.points) return b.points - a.points;
    return a.name.localeCompare(b.name);
  });

  rows.push(...elimRows);

  // Any players in roster who left before playing a heat are placed at the end.
  const leftover = Object.values(tournament.roster || {})
    .filter((p) => !placed.has(p.id))
    .sort((a, b) => a.name.localeCompare(b.name));
  for (const p of leftover) {
    rows.push({
      id: p.id,
      name: p.name,
      stageIndex: -1,
      stageLabel: null,
      heatLabel: null,
      heatRank: null,
      points: 0,
      score: null,
      champion: false,
    });
  }

  return rows.map((row, idx) => ({
    rank: idx + 1,
    ...row,
  }));
}

function previewNextStageInfo(tournament, stage) {
  const totalAdvancing = stage.heats.reduce((sum, h) => sum + h.advancingIds.length, 0);
  if (totalAdvancing <= 1) {
    return { nextStageLabel: null, nextHeatLabel: null };
  }
  const placeholder = Array.from({ length: totalAdvancing }, (_, i) => `p${i}`);
  const plan = planStageHeats(placeholder, tournament.config);
  return {
    nextStageLabel: plan.label,
    nextHeatLabel: plan.heats[0]?.label ?? null,
  };
}

/**
 * Record the finished game result for the active heat, classify advancing and
 * eliminated players, and complete the tournament if this was the Grand Final.
 */
export function recordHeatResult(tournament, gameResult, { now = Date.now() } = {}) {
  if (!tournament || tournament.status !== 'active') {
    throw new Error('Cannot record heat result: tournament is not active.');
  }
  const stage = currentStage(tournament);
  const heat = currentHeat(tournament);
  if (!stage || !heat) {
    throw new Error('Cannot record heat result: no active heat found.');
  }
  if (heat.status !== 'active') {
    throw new Error(`Cannot record heat result: heat "${heat.label}" is "${heat.status}".`);
  }

  const ranked = extractHeatRanking(tournament, heat, gameResult);
  const grandFinal = isGrandFinalHeat(stage, heat);

  let cutCount = Math.min(heat.advanceCount, ranked.length);
  // In the Grand Final, honor an explicit co-champion tie reported by the game (rank === 1).
  if (grandFinal && ranked.length > 0 && ranked[0].rankVal === 1) {
    let tiedTop = 0;
    while (tiedTop < ranked.length && ranked[tiedTop].rankVal === 1) tiedTop++;
    cutCount = Math.max(1, tiedTop);
  }

  const advancingIds = ranked.slice(0, cutCount).map((e) => e.id);
  const advancingSet = new Set(advancingIds);
  const eliminatedIds = ranked.slice(cutCount).map((e) => e.id);

  heat.ranking = ranked.map((e, idx) => ({
    id: e.id,
    name: e.name,
    rank: e.rankVal ?? idx + 1,
    points: e.pointsVal,
    score: e.scoreVal,
    advanced: advancingSet.has(e.id),
  }));
  heat.advancingIds = advancingIds;
  heat.eliminatedIds = eliminatedIds;
  heat.status = 'done';

  for (const row of heat.ranking) {
    if (!row.advanced) {
      tournament.eliminated[row.id] = {
        stageIndex: stage.index,
        stageLabel: stage.label,
        heatIndex: heat.index,
        heatLabel: heat.label,
        rank: row.rank,
        points: row.points,
        score: row.score,
      };
    }
  }

  const nextPending = stage.heats.find((h) => h.status === 'pending') || null;
  const stageComplete = !nextPending;
  let tournamentComplete = false;

  if (grandFinal) {
    tournamentComplete = true;
    tournament.status = 'completed';
    tournament.completedAt = now;
    tournament.championIds = [...advancingIds];
    tournament.finalRanking = buildFinalRanking(tournament, stage, heat);
  }

  let nextStageLabel = null;
  let nextHeatLabel = null;
  if (!tournamentComplete) {
    if (nextPending) {
      nextStageLabel = stage.label;
      nextHeatLabel = nextPending.label;
    } else {
      const preview = previewNextStageInfo(tournament, stage);
      nextStageLabel = preview.nextStageLabel;
      nextHeatLabel = preview.nextHeatLabel;
    }
  }

  return {
    stageComplete,
    tournamentComplete,
    advancingIds,
    eliminatedIds,
    nextStageLabel,
    nextHeatLabel,
  };
}

/**
 * Advance to the next pending heat in the current stage, or generate and start
 * the next elimination stage once every heat in the current stage is done.
 */
export function advanceToNextHeat(tournament, { rng = Math.random, now = Date.now() } = {}) {
  if (!tournament) {
    return { ok: false, error: 'Tournament not found.' };
  }
  if (tournament.status !== 'active') {
    return { ok: false, error: `Tournament is already ${tournament.status}.` };
  }
  const stage = currentStage(tournament);
  const heat = currentHeat(tournament);
  if (!stage || !heat) {
    return { ok: false, error: 'No active heat found.' };
  }
  if (heat.status !== 'done') {
    return { ok: false, error: 'Current heat has not finished yet.' };
  }

  const nextHeatIdx = stage.heats.findIndex(
    (h, idx) => idx > tournament.heatIndex && h.status === 'pending' && h.playerIds.length > 0,
  );
  if (nextHeatIdx !== -1) {
    tournament.heatIndex = nextHeatIdx;
    stage.heats[nextHeatIdx].status = 'active';
    return {
      ok: true,
      stage,
      heat: stage.heats[nextHeatIdx],
      newStage: false,
    };
  }

  // All heats in the current stage are done — mix qualifiers across heats for the next stage.
  const heatGroups = shuffleWithRng(
    stage.heats
      .map((h) => shuffleWithRng(h.advancingIds, rng))
      .filter((group) => group.length > 0),
    rng,
  );
  const mixedQualifiers = heatGroups.flat();

  if (mixedQualifiers.length === 0) {
    return { ok: false, error: 'No advancing players remaining for the next stage.' };
  }

  if (mixedQualifiers.length === 1) {
    // Edge case: all other qualifiers left the room before the next stage started.
    tournament.status = 'completed';
    tournament.completedAt = now;
    tournament.championIds = [...mixedQualifiers];
    tournament.finalRanking = buildFinalRanking(tournament, stage, heat);
    return {
      ok: true,
      stage,
      heat,
      newStage: false,
      tournamentComplete: true,
    };
  }

  const nextPlan = planStageHeats(mixedQualifiers, tournament.config);
  const nextStage = {
    index: tournament.stages.length,
    label: nextPlan.label,
    heats: nextPlan.heats,
  };
  nextStage.heats[0].status = 'active';
  tournament.stages.push(nextStage);
  tournament.stageIndex = nextStage.index;
  tournament.heatIndex = 0;

  return {
    ok: true,
    stage: nextStage,
    heat: nextStage.heats[0],
    newStage: true,
  };
}

/**
 * Remove a departed/kicked player from pending future heats and from
 * not-yet-scheduled advancing lists so future heats never include them.
 */
export function removePlayerFromTournament(tournament, userId) {
  if (!tournament || !userId || tournament.status !== 'active') {
    return { removed: false };
  }
  const id = String(userId);
  const stage = currentStage(tournament);
  if (!stage) return { removed: false };

  let removed = false;

  // Remove from advancingIds of already-completed heats in the current stage
  // so they won't be seeded into the next stage.
  for (const h of stage.heats) {
    if (h.status === 'done') {
      const idx = h.advancingIds.indexOf(id);
      if (idx !== -1) {
        h.advancingIds.splice(idx, 1);
        removed = true;
      }
    }
  }

  // Remove from pending heats in the current stage.
  const pendingHeats = stage.heats.filter((h) => h.status === 'pending');
  for (const h of pendingHeats) {
    const idx = h.playerIds.indexOf(id);
    if (idx !== -1) {
      h.playerIds.splice(idx, 1);
      removed = true;
    }
  }

  if (!removed) return { removed: false };

  // Rebalance pending heats if removing this player caused a size imbalance >= 2,
  // and clamp advanceCount so a shrunken pending heat still eliminates players cleanly.
  const nonEmptyPending = pendingHeats.filter((h) => h.playerIds.length > 0);
  if (nonEmptyPending.length >= 2) {
    let rebalanced = true;
    while (rebalanced) {
      rebalanced = false;
      nonEmptyPending.sort((a, b) => b.playerIds.length - a.playerIds.length);
      const largest = nonEmptyPending[0];
      const smallest = nonEmptyPending[nonEmptyPending.length - 1];
      if (largest.playerIds.length - smallest.playerIds.length >= 2) {
        smallest.playerIds.push(largest.playerIds.pop());
        rebalanced = true;
      }
    }
    nonEmptyPending.sort((a, b) => a.index - b.index);
  }

  for (const h of pendingHeats) {
    if (h.playerIds.length === 0) {
      h.status = 'done';
      h.advanceCount = 0;
    } else if (h.playerIds.length === 1) {
      h.advanceCount = 1;
    } else if (h.advanceCount >= h.playerIds.length) {
      h.advanceCount = Math.max(1, h.playerIds.length - 1);
    }
  }

  return { removed: true };
}

function hydratePlayers(tournament, ids) {
  return ids.map((id) => tournament.roster?.[id] || { id, name: id });
}

/**
 * Compact TV / Host bracket summary suitable for socket broadcast.
 */
export function tournamentPublicView(tournament) {
  if (!tournament) return null;
  const stage = currentStage(tournament);
  const heat = currentHeat(tournament);
  const nextPending =
    stage && tournament.status === 'active'
      ? stage.heats.find((h, idx) => idx > tournament.heatIndex && h.status === 'pending' && h.playerIds.length > 0) ||
        null
      : null;

  const grandFinal = isGrandFinalHeat(stage, heat);
  const hasNextHeat = tournament.status === 'active' && !grandFinal;

  let nextStageLabel = null;
  let nextActionLabel = 'Tournament Complete';
  if (tournament.status === 'cancelled') {
    nextActionLabel = 'Tournament Cancelled';
  } else if (tournament.status === 'active') {
    if (nextPending) {
      nextStageLabel = stage.label;
      nextActionLabel = `Start ${stage.label} · ${nextPending.label}`;
    } else if (grandFinal) {
      nextActionLabel = 'Grand Final';
    } else {
      // Estimate next stage label from planned/actual advancing counts across this stage.
      const projectedAdvancing = stage.heats.reduce(
        (sum, h) => sum + (h.status === 'done' ? h.advancingIds.length : h.advanceCount),
        0,
      );
      const placeholder = Array.from({ length: Math.max(1, projectedAdvancing) }, (_, i) => `p${i}`);
      nextStageLabel = planStageHeats(placeholder, tournament.config).label;
      nextActionLabel = `Start ${nextStageLabel}`;
    }
  }

  const formatHeat = (h) => ({
    index: h.index,
    number: h.index + 1,
    label: h.label,
    status: h.status,
    advanceCount: h.advanceCount,
    playerIds: [...h.playerIds],
    players: hydratePlayers(tournament, h.playerIds),
    advancingIds: [...h.advancingIds],
    eliminatedIds: [...h.eliminatedIds],
    ranking: h.ranking.map((r) => ({ ...r })),
  });

  return {
    id: tournament.id,
    gameId: tournament.gameId,
    gameTitle: tournament.gameTitle,
    status: tournament.status,
    config: { ...tournament.config },
    stageIndex: tournament.stageIndex,
    heatIndex: tournament.heatIndex,
    stageLabel: stage?.label || '',
    heatNumber: stage ? tournament.heatIndex + 1 : 0,
    heatTotal: stage ? stage.heats.length : 0,
    advanceCount: heat?.advanceCount ?? 0,
    totalPlayers: Object.keys(tournament.roster || {}).length,
    activeHeat: heat ? formatHeat(heat) : null,
    nextHeat: nextPending
      ? {
          ...formatHeat(nextPending),
          stageLabel: stage.label,
        }
      : null,
    hasNextHeat,
    canAdvance: tournament.status === 'active' && heat?.status === 'done',
    nextStageLabel,
    nextActionLabel,
    championIds: [...tournament.championIds],
    champions: hydratePlayers(tournament, tournament.championIds),
    finalRanking: tournament.finalRanking.map((r) => ({ ...r })),
    stages: tournament.stages.map((s) => ({
      index: s.index,
      label: s.label,
      isCurrent: s.index === tournament.stageIndex,
      heats: s.heats.map(formatHeat),
    })),
  };
}

/**
 * Exact tournament status for an individual player's phone UI.
 * Status values: 'playing' | 'up_next' | 'waiting_heat' | 'qualified' | 'eliminated' | 'champion'
 * (plus 'cancelled' / 'spectating' fallbacks).
 */
export function tournamentPlayerStatus(tournament, userId) {
  if (!tournament || !userId) return null;
  const id = String(userId);
  const stage = currentStage(tournament);
  const activeHeat = currentHeat(tournament);

  if (tournament.status === 'completed' && tournament.championIds.includes(id)) {
    return {
      status: 'champion',
      stageLabel: stage?.label || 'Grand Final',
      rank: 1,
      championIds: [...tournament.championIds],
    };
  }

  if (tournament.eliminated && tournament.eliminated[id]) {
    const elim = tournament.eliminated[id];
    return {
      status: 'eliminated',
      stageLabel: elim.stageLabel,
      heatLabel: elim.heatLabel,
      rank: elim.rank,
    };
  }

  if (tournament.status === 'cancelled') {
    return { status: 'cancelled' };
  }

  if (tournament.status === 'active' && stage && activeHeat) {
    if (activeHeat.status === 'active' && activeHeat.playerIds.includes(id)) {
      return {
        status: 'playing',
        stageLabel: stage.label,
        heatLabel: activeHeat.label,
        heatNumber: activeHeat.index + 1,
        heatTotal: stage.heats.length,
        advanceCount: activeHeat.advanceCount,
        teammates: hydratePlayers(
          tournament,
          activeHeat.playerIds.filter((pid) => pid !== id),
        ),
      };
    }

    const pendingHeats = stage.heats.filter(
      (h, idx) => idx > tournament.heatIndex && h.status === 'pending' && h.playerIds.length > 0,
    );
    const pendingPos = pendingHeats.findIndex((h) => h.playerIds.includes(id));
    if (pendingPos !== -1) {
      const targetHeat = pendingHeats[pendingPos];
      const teammates = hydratePlayers(
        tournament,
        targetHeat.playerIds.filter((pid) => pid !== id),
      );
      const heatsAhead = pendingPos + (activeHeat.status === 'active' ? 1 : 0);
      if (pendingPos === 0) {
        return {
          status: 'up_next',
          stageLabel: stage.label,
          heatLabel: targetHeat.label,
          yourHeatNumber: targetHeat.index + 1,
          heatTotal: stage.heats.length,
          heatsAhead,
          advanceCount: targetHeat.advanceCount,
          teammates,
        };
      }
      return {
        status: 'waiting_heat',
        stageLabel: stage.label,
        heatLabel: targetHeat.label,
        yourHeatNumber: targetHeat.index + 1,
        heatTotal: stage.heats.length,
        heatsAhead,
        advanceCount: targetHeat.advanceCount,
        teammates,
      };
    }

    const qualifiedHeat = stage.heats.find(
      (h) => h.status === 'done' && h.advancingIds.includes(id),
    );
    if (qualifiedHeat) {
      const projectedAdvancing = stage.heats.reduce(
        (sum, h) => sum + (h.status === 'done' ? h.advancingIds.length : h.advanceCount),
        0,
      );
      const placeholder = Array.from({ length: Math.max(1, projectedAdvancing) }, (_, i) => `p${i}`);
      const nextStageLabel = planStageHeats(placeholder, tournament.config).label;
      return {
        status: 'qualified',
        stageLabel: stage.label,
        fromHeatLabel: qualifiedHeat.label,
        nextStageLabel,
        heatsRemainingInStage: pendingHeats.length + (activeHeat.status === 'active' ? 1 : 0),
      };
    }
  }

  return { status: 'spectating' };
}
