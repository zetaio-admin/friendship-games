import test from 'node:test';
import assert from 'node:assert/strict';
import {
  tournamentConfigFor,
  canRunTournament,
  shouldSuggestTournament,
  stageLabelFor,
  planStageHeats,
  createTournament,
  currentStage,
  currentHeat,
  recordHeatResult,
  advanceToNextHeat,
  removePlayerFromTournament,
  tournamentPublicView,
  tournamentPlayerStatus,
} from '../src/core/tournament.js';

// Deterministic Mulberry32 PRNG for reproducible tests.
function makeRng(seed = 1337) {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function makePlayers(count) {
  return Array.from({ length: count }, (_, i) => ({
    id: `u${String(i + 1).padStart(2, '0')}`,
    name: `Player ${String(i + 1).padStart(2, '0')}`,
  }));
}

function makeRankedResult(tournament, heat, rng) {
  const shuffled = [...heat.playerIds].sort(() => rng() - 0.5);
  return {
    winner: 'champion',
    winnerId: shuffled[0],
    players: shuffled.map((id, idx) => ({
      id,
      name: tournament.roster[id].name,
      rank: idx + 1,
      points: Math.max(-2, 4 - idx),
      score: 100 - idx * 10,
    })),
  };
}

function makeVirusStyleResult(tournament, heat, rng) {
  const shuffled = [...heat.playerIds].sort(() => rng() - 0.5);
  return {
    winner: 'citizens',
    reason: 'cure_developed',
    round: 4,
    players: shuffled.map((id, idx) => ({
      id,
      name: tournament.roster[id].name,
      rank: null,
      alive: idx < Math.ceil(shuffled.length / 2),
      points: Math.max(0, 5 - Math.floor(idx / 2)),
    })),
  };
}

const GAME_PROFILES = [
  { id: 'remove-one', title: 'Remove One', minPlayers: 2, resultStyle: 'ranked' },
  { id: 'russian-roulette', title: 'Russian Roulette', minPlayers: 6, resultStyle: 'ranked' },
  { id: 'virus', title: 'The Virus Game', minPlayers: 7, resultStyle: 'virus' },
  { id: 'gem-black-market', title: 'Gem Black Market', minPlayers: 8, resultStyle: 'ranked' },
];

test('tournamentConfigFor derives sensible defaults and honors overrides', () => {
  assert.deepEqual(tournamentConfigFor(null), { minBatchSize: 2, idealBatchSize: 6, maxBatchSize: 8 });
  assert.deepEqual(tournamentConfigFor({ minPlayers: 2 }), { minBatchSize: 2, idealBatchSize: 6, maxBatchSize: 8 });
  assert.deepEqual(tournamentConfigFor({ minPlayers: 6 }), { minBatchSize: 6, idealBatchSize: 6, maxBatchSize: 8 });
  assert.deepEqual(tournamentConfigFor({ minPlayers: 7 }), { minBatchSize: 7, idealBatchSize: 8, maxBatchSize: 12 });
  assert.deepEqual(tournamentConfigFor({ minPlayers: 8 }), { minBatchSize: 8, idealBatchSize: 8, maxBatchSize: 12 });

  // Custom overrides are respected and clamped so 2 <= min <= ideal <= max.
  assert.deepEqual(
    tournamentConfigFor({
      minPlayers: 4,
      tournament: { minBatchSize: 5, idealBatchSize: 7, maxBatchSize: 10 },
    }),
    { minBatchSize: 5, idealBatchSize: 7, maxBatchSize: 10 },
  );
  assert.deepEqual(
    tournamentConfigFor({
      minPlayers: 1,
      tournament: { minBatchSize: 1, idealBatchSize: 1, maxBatchSize: 1 },
    }),
    { minBatchSize: 2, idealBatchSize: 2, maxBatchSize: 2 },
  );
});

test('canRunTournament and shouldSuggestTournament boundary checks', () => {
  const min2 = { minPlayers: 2 };
  assert.equal(canRunTournament(3, min2), false);
  assert.equal(canRunTournament(4, min2), true);
  assert.equal(shouldSuggestTournament(8, min2), false);
  assert.equal(shouldSuggestTournament(9, min2), true);

  const min6 = { minPlayers: 6 };
  assert.equal(canRunTournament(11, min6), false);
  assert.equal(canRunTournament(12, min6), true);
  assert.equal(shouldSuggestTournament(11, min6), false);
  assert.equal(shouldSuggestTournament(12, min6), true);

  const min7 = { minPlayers: 7 };
  assert.equal(canRunTournament(13, min7), false);
  assert.equal(canRunTournament(14, min7), true);
  assert.equal(shouldSuggestTournament(13, min7), false);
  assert.equal(shouldSuggestTournament(14, min7), true);

  const min8 = { minPlayers: 8 };
  assert.equal(canRunTournament(15, min8), false);
  assert.equal(canRunTournament(16, min8), true);
  assert.equal(shouldSuggestTournament(15, min8), false);
  assert.equal(shouldSuggestTournament(16, min8), true);
});

test('stageLabelFor maps heat counts to clear stage names', () => {
  assert.equal(stageLabelFor(1), 'Grand Final');
  assert.equal(stageLabelFor(2), 'Semifinals');
  assert.equal(stageLabelFor(3), 'Quarterfinals');
  assert.equal(stageLabelFor(4), 'Quarterfinals');
  assert.equal(stageLabelFor(5), 'Round of 16');
  assert.equal(stageLabelFor(8), 'Round of 16');
  assert.equal(stageLabelFor(9), 'Qualifiers');
  assert.equal(stageLabelFor(16), 'Qualifiers');
});

test('planStageHeats produces balanced splits for flagship player counts', () => {
  // 19p with min=2 -> 3 balanced heats [7, 6, 6]
  const plan19 = planStageHeats(
    makePlayers(19).map((p) => p.id),
    tournamentConfigFor({ minPlayers: 2 }),
  );
  assert.equal(plan19.label, 'Quarterfinals');
  assert.deepEqual(
    plan19.heats.map((h) => h.playerIds.length),
    [7, 6, 6],
  );

  // 24p with min=2 -> 4 Quarterfinals of 6 (top 3 advance = 12) -> 2 Semifinals of 6 (top 3 = 6) -> Grand Final of 6
  const cfg2 = tournamentConfigFor({ minPlayers: 2 });
  const qf24 = planStageHeats(makePlayers(24).map((p) => p.id), cfg2);
  assert.equal(qf24.label, 'Quarterfinals');
  assert.deepEqual(qf24.heats.map((h) => h.playerIds.length), [6, 6, 6, 6]);
  assert.equal(qf24.heats[0].advanceCount, 3);
  const sf12 = planStageHeats(makePlayers(12).map((p) => p.id), cfg2);
  assert.equal(sf12.label, 'Semifinals');
  assert.deepEqual(sf12.heats.map((h) => h.playerIds.length), [6, 6]);
  assert.equal(sf12.heats[0].advanceCount, 3);
  const gf6 = planStageHeats(makePlayers(6).map((p) => p.id), cfg2);
  assert.equal(gf6.label, 'Grand Final');
  assert.equal(gf6.heats.length, 1);
  assert.equal(gf6.heats[0].advanceCount, 1);

  // 18p Russian Roulette (min=6) -> 3 heats of 6 -> top 2-3 advance -> Grand Final
  const cfg6 = tournamentConfigFor({ minPlayers: 6 });
  const r18 = planStageHeats(makePlayers(18).map((p) => p.id), cfg6);
  assert.deepEqual(r18.heats.map((h) => h.playerIds.length), [6, 6, 6]);
  assert.ok(r18.heats[0].advanceCount >= 2 && r18.heats[0].advanceCount <= 3);

  // 32p Gem Black Market (min=8) -> 4 Quarterfinals of 8 (top 4 = 16) -> 2 Semifinals of 8 (top 4 = 8) -> Grand Final of 8
  const cfg8 = tournamentConfigFor({ minPlayers: 8 });
  const qf32 = planStageHeats(makePlayers(32).map((p) => p.id), cfg8);
  assert.equal(qf32.label, 'Quarterfinals');
  assert.deepEqual(qf32.heats.map((h) => h.playerIds.length), [8, 8, 8, 8]);
  assert.equal(qf32.heats[0].advanceCount, 4);
  const sf16 = planStageHeats(makePlayers(16).map((p) => p.id), cfg8);
  assert.equal(sf16.label, 'Semifinals');
  assert.deepEqual(sf16.heats.map((h) => h.playerIds.length), [8, 8]);
  assert.equal(sf16.heats[0].advanceCount, 4);
  const gf8 = planStageHeats(makePlayers(8).map((p) => p.id), cfg8);
  assert.equal(gf8.label, 'Grand Final');
  assert.equal(gf8.heats.length, 1);
});

test('planStageHeats strictly converges in <= 4 stages for EVERY count [minBatchSize*2 .. 40] across minBatchSize = 2, 6, 7, 8', () => {
  for (const minPlayers of [2, 6, 7, 8]) {
    const cfg = tournamentConfigFor({ minPlayers });
    for (let n = cfg.minBatchSize * 2; n <= 40; n++) {
      let remaining = n;
      let stages = 0;

      while (true) {
        const ids = Array.from({ length: remaining }, (_, i) => `p${i}`);
        const plan = planStageHeats(ids, cfg);
        stages++;

        assert.ok(stages <= 4, `Expected <= 4 stages for min=${minPlayers}, N=${n} (hit stage ${stages})`);
        assert.ok(plan.heats.length >= 1);

        const sizes = plan.heats.map((h) => h.playerIds.length);
        const minSize = Math.min(...sizes);
        const maxSize = Math.max(...sizes);
        assert.ok(maxSize - minSize <= 1, `Unbalanced heats [${sizes}] for min=${minPlayers}, N=${n}`);
        assert.ok(minSize >= cfg.minBatchSize, `Heat below minBatchSize (${minSize} < ${cfg.minBatchSize}) for min=${minPlayers}, N=${n}`);
        assert.equal(
          sizes.reduce((a, b) => a + b, 0),
          remaining,
          'All remaining players must be assigned to exactly one heat',
        );

        const canFitMax =
          remaining <= cfg.maxBatchSize ||
          (remaining >= cfg.minBatchSize * 2 &&
            Math.ceil(remaining / cfg.maxBatchSize) <= Math.floor(remaining / cfg.minBatchSize));
        if (canFitMax) {
          assert.ok(
            maxSize <= cfg.maxBatchSize,
            `Heat exceeded maxBatchSize (${maxSize} > ${cfg.maxBatchSize}) when avoidable for min=${minPlayers}, N=${n}, remaining=${remaining}`,
          );
        }

        if (plan.heats.length === 1) {
          assert.equal(plan.label, 'Grand Final');
          assert.equal(plan.heats[0].advanceCount, 1);
          break;
        }

        const nextRemaining = plan.heats.reduce((sum, h) => sum + h.advanceCount, 0);
        assert.ok(nextRemaining < remaining, `Must strictly reduce player count (${nextRemaining} < ${remaining})`);
        assert.ok(
          nextRemaining >= cfg.minBatchSize,
          `Next stage must remain playable (${nextRemaining} >= ${cfg.minBatchSize})`,
        );
        remaining = nextRemaining;
      }
    }
  }
});

test('full simulated tournaments from start to Grand Final for 12, 16, 18, 24, 32, 40 players across all game configs', () => {
  const playerCounts = [12, 16, 18, 24, 32, 40];

  for (const profile of GAME_PROFILES) {
    const gameMeta = { id: profile.id, title: profile.title, minPlayers: profile.minPlayers };
    const cfg = tournamentConfigFor(gameMeta);

    for (const count of playerCounts) {
      if (count < cfg.minBatchSize) continue;
      const rng = makeRng(profile.minPlayers * 1000 + count);
      const players = makePlayers(count);

      let tournament = createTournament({
        gameId: profile.id,
        gameTitle: profile.title,
        players,
        gameMeta,
        rng,
        now: 1700000000000,
      });

      let stepSafety = 0;
      const seenStatuses = new Set();

      while (tournament.status === 'active') {
        stepSafety++;
        assert.ok(stepSafety < 100, 'Tournament loop must terminate');

        // Persist round-trip check (mirrors SQLite JSON serialization across restarts).
        tournament = JSON.parse(JSON.stringify(tournament));

        const stage = currentStage(tournament);
        const heat = currentHeat(tournament);
        assert.ok(stage && heat);
        assert.equal(heat.status, 'active');
        assert.ok(heat.playerIds.length >= cfg.minBatchSize);

        // Verify public view before heat completes.
        const viewBefore = tournamentPublicView(tournament);
        assert.equal(viewBefore.stageLabel, stage.label);
        assert.equal(viewBefore.heatNumber, tournament.heatIndex + 1);
        assert.equal(viewBefore.heatTotal, stage.heats.length);
        assert.equal(viewBefore.advanceCount, heat.advanceCount);
        assert.equal(viewBefore.status, 'active');
        assert.equal(viewBefore.canAdvance, false);
        assert.ok(typeof viewBefore.nextActionLabel === 'string' && viewBefore.nextActionLabel.length > 0);
        if (stage.heats.length === 1 && heat.advanceCount === 1) {
          assert.equal(viewBefore.hasNextHeat, false);
        } else {
          assert.equal(viewBefore.hasNextHeat, true);
        }

        // Verify every player's phone status during the active heat.
        const activeSet = new Set(heat.playerIds);
        const nextPendingHeat = stage.heats[tournament.heatIndex + 1] || null;
        const upNextSet = new Set(nextPendingHeat ? nextPendingHeat.playerIds : []);
        const laterPendingHeats = stage.heats.slice(tournament.heatIndex + 2);
        const qualifiedSet = new Set(
          stage.heats.filter((h) => h.status === 'done').flatMap((h) => h.advancingIds),
        );

        for (const p of players) {
          const st = tournamentPlayerStatus(tournament, p.id);
          seenStatuses.add(st.status);
          if (activeSet.has(p.id)) {
            assert.equal(st.status, 'playing');
            assert.equal(st.teammates.length, heat.playerIds.length - 1);
          } else if (upNextSet.has(p.id)) {
            assert.equal(st.status, 'up_next');
            assert.equal(st.yourHeatNumber, tournament.heatIndex + 2);
            assert.equal(st.heatsAhead, 1);
          } else if (laterPendingHeats.some((lh) => lh.playerIds.includes(p.id))) {
            assert.equal(st.status, 'waiting_heat');
            assert.ok(st.heatsAhead >= 2);
            assert.ok(st.yourHeatNumber >= tournament.heatIndex + 3);
            assert.ok(Array.isArray(st.teammates));
          } else if (qualifiedSet.has(p.id)) {
            assert.equal(st.status, 'qualified');
            assert.equal(st.stageLabel, stage.label);
          } else {
            assert.equal(st.status, 'eliminated');
            assert.ok(st.stageLabel && st.heatLabel && typeof st.rank === 'number');
          }
        }

        // Cannot advance before recording result.
        const premature = advanceToNextHeat(tournament, { rng });
        assert.equal(premature.ok, false);

        // Simulate heat completion using the game's result style.
        const gameResult =
          profile.resultStyle === 'virus'
            ? makeVirusStyleResult(tournament, heat, rng)
            : makeRankedResult(tournament, heat, rng);
        const outcome = recordHeatResult(tournament, gameResult, {
          now: 1700000000000 + stepSafety * 60000,
        });

        assert.equal(heat.status, 'done');
        assert.equal(outcome.advancingIds.length + outcome.eliminatedIds.length, heat.playerIds.length);
        assert.equal(outcome.advancingIds.length, heat.advanceCount);

        for (const eid of outcome.eliminatedIds) {
          const elimStatus = tournamentPlayerStatus(tournament, eid);
          assert.equal(elimStatus.status, 'eliminated');
          assert.equal(elimStatus.stageLabel, stage.label);
          assert.equal(elimStatus.heatLabel, heat.label);
        }

        if (outcome.tournamentComplete) {
          assert.equal(tournament.status, 'completed');
          assert.equal(stage.label, 'Grand Final');
          assert.equal(stage.heats.length, 1);
          assert.equal(outcome.nextStageLabel, null);
          assert.equal(outcome.nextHeatLabel, null);
          break;
        }

        // Players who just advanced should immediately read as 'qualified' before next heat starts.
        for (const aid of outcome.advancingIds) {
          assert.equal(tournamentPlayerStatus(tournament, aid).status, 'qualified');
        }

        const viewDone = tournamentPublicView(tournament);
        assert.equal(viewDone.canAdvance, true);

        const prevStageIndex = tournament.stageIndex;
        const adv = advanceToNextHeat(tournament, { rng });
        assert.equal(adv.ok, true);
        if (outcome.stageComplete) {
          assert.equal(adv.newStage, true);
          assert.equal(tournament.stageIndex, prevStageIndex + 1);
          assert.equal(tournament.heatIndex, 0);
          assert.equal(adv.stage.label, outcome.nextStageLabel);
        } else {
          assert.equal(adv.newStage, false);
          assert.equal(tournament.stageIndex, prevStageIndex);
          assert.equal(adv.heat.label, outcome.nextHeatLabel);
        }
      }

      // Final completed state checks.
      assert.equal(tournament.status, 'completed');
      assert.ok(tournament.stages.length <= 4);
      assert.equal(tournament.stages[tournament.stages.length - 1].label, 'Grand Final');
      assert.equal(tournament.championIds.length, 1);

      const champId = tournament.championIds[0];
      const champStatus = tournamentPlayerStatus(tournament, champId);
      assert.equal(champStatus.status, 'champion');
      assert.equal(champStatus.rank, 1);
      seenStatuses.add('champion');

      for (const p of players) {
        if (p.id !== champId) {
          assert.equal(tournamentPlayerStatus(tournament, p.id).status, 'eliminated');
        }
      }

      // Final ranking includes every single player exactly once with champion #1.
      assert.equal(tournament.finalRanking.length, count);
      assert.equal(new Set(tournament.finalRanking.map((r) => r.id)).size, count);
      assert.equal(tournament.finalRanking[0].id, champId);
      assert.equal(tournament.finalRanking[0].champion, true);
      assert.equal(tournament.finalRanking[0].rank, 1);

      // Completed tournament cannot advance further.
      assert.equal(advanceToNextHeat(tournament, { rng }).ok, false);
      const finalView = tournamentPublicView(tournament);
      assert.equal(finalView.status, 'completed');
      assert.equal(finalView.hasNextHeat, false);
      assert.equal(finalView.nextActionLabel, 'Tournament Complete');
      assert.deepEqual(finalView.championIds, [champId]);

      // For large brackets with >= 3 heats in Stage 0, every player status was exercised!
      if (tournament.stages[0].heats.length >= 3) {
        for (const expected of ['playing', 'up_next', 'waiting_heat', 'qualified', 'eliminated', 'champion']) {
          assert.ok(
            seenStatuses.has(expected),
            `Expected status "${expected}" to be observed for ${profile.id} with ${count} players`,
          );
        }
      }
    }
  }
});

test('recordHeatResult handles rank-based results AND Virus rank:null fallback sorting', () => {
  // 1) Rank-based results (Remove One / Russian Roulette)
  const rng = makeRng(42);
  const t1 = createTournament({
    gameId: 'remove-one',
    gameTitle: 'Remove One',
    players: makePlayers(12),
    gameMeta: { minPlayers: 2 },
    rng,
    now: 1000,
  });
  const h1 = currentHeat(t1);
  // Deliberately supply players out of order with explicit ranks.
  const revIds = [...h1.playerIds].reverse();
  const res1 = recordHeatResult(t1, {
    players: revIds.map((id, i) => ({
      id,
      name: t1.roster[id].name,
      rank: revIds.length - i, // so h1.playerIds[0] has rank 1, [1] has rank 2, ...
      points: i, // intentionally opposite to verify rank takes precedence!
      score: i * 10,
    })),
  });
  assert.deepEqual(res1.advancingIds, h1.playerIds.slice(0, h1.advanceCount));
  assert.deepEqual(res1.eliminatedIds, h1.playerIds.slice(h1.advanceCount));

  // 2) Virus-style results (rank: null -> points desc -> score desc -> alive desc -> name asc)
  const t2 = createTournament({
    gameId: 'virus',
    gameTitle: 'The Virus Game',
    players: [
      { id: 'a', name: 'Zara' },
      { id: 'b', name: 'Alex' },
      { id: 'c', name: 'Mina' },
      { id: 'd', name: 'Noah' },
      { id: 'e', name: 'Bree' },
      { id: 'f', name: 'Omar' },
      { id: 'g', name: 'Liam' },
    ],
    gameMeta: { minPlayers: 7 },
    rng: makeRng(9),
    now: 2000,
  });
  // Single Grand Final heat of 7 players; verify full fallback tiebreaker chain:
  // 'c' (4 pts) > 'b' (2 pts, score 50) > 'a' (2 pts, score 10, alive) > 'e' (2 pts, score 10, dead, "Bree")
  // > 'd' (2 pts, score 10, dead, "Noah") > 'f' (1 pt, alive) > 'g' (missing from gameResult!)
  const res2 = recordHeatResult(t2, {
    winner: 'citizens',
    players: [
      { id: 'f', name: 'Omar', rank: null, points: 1, score: 5, alive: true },
      { id: 'd', name: 'Noah', rank: null, points: 2, score: 10, alive: false },
      { id: 'e', name: 'Bree', rank: null, points: 2, score: 10, alive: false },
      { id: 'a', name: 'Zara', rank: null, points: 2, score: 10, alive: true },
      { id: 'b', name: 'Alex', rank: null, points: 2, score: 50, alive: false },
      { id: 'c', name: 'Mina', rank: null, points: 4, score: 0, alive: false },
      // 'g' omitted intentionally to verify missing-player graceful fallback.
    ],
  });
  assert.equal(res2.tournamentComplete, true);
  assert.deepEqual(
    currentHeat(t2).ranking.map((r) => r.id),
    ['c', 'b', 'a', 'e', 'd', 'f', 'g'],
  );
  assert.deepEqual(t2.championIds, ['c']);
});

test('recordHeatResult honors explicit Grand Final co-champion tie (rank === 1)', () => {
  const t = createTournament({
    gameId: 'remove-one',
    gameTitle: 'Remove One',
    players: makePlayers(4),
    gameMeta: { minPlayers: 2 },
    rng: makeRng(7),
    now: 3000,
  });
  const heat = currentHeat(t);
  const [p1, p2, p3, p4] = heat.playerIds;
  const out = recordHeatResult(t, {
    players: [
      { id: p1, name: t.roster[p1].name, rank: 1, points: 4, score: 20 },
      { id: p2, name: t.roster[p2].name, rank: 1, points: 4, score: 20 },
      { id: p3, name: t.roster[p3].name, rank: 3, points: 1, score: 12 },
      { id: p4, name: t.roster[p4].name, rank: 4, points: -2, score: 5 },
    ],
  });
  assert.equal(out.tournamentComplete, true);
  assert.deepEqual(t.championIds.sort(), [p1, p2].sort());
  assert.equal(tournamentPlayerStatus(t, p1).status, 'champion');
  assert.equal(tournamentPlayerStatus(t, p2).status, 'champion');
  assert.equal(tournamentPlayerStatus(t, p3).status, 'eliminated');
});

test('advanceToNextHeat mixes qualifiers across heats when creating the next stage', () => {
  const rng = makeRng(101);
  const t = createTournament({
    gameId: 'gem-black-market',
    gameTitle: 'Gem Black Market',
    players: makePlayers(32),
    gameMeta: { minPlayers: 8 },
    rng,
    now: 4000,
  });
  // Stage 0: 4 Quarterfinal heats of 8, top 4 advance = 16 -> Stage 1: 2 Semifinal heats of 8.
  const qfHeats = t.stages[0].heats;
  assert.equal(qfHeats.length, 4);

  const originHeatByPlayer = new Map();
  for (let i = 0; i < qfHeats.length; i++) {
    const h = currentHeat(t);
    for (const id of h.playerIds) originHeatByPlayer.set(id, i);
    recordHeatResult(t, makeRankedResult(t, h, rng), { now: 4000 + i * 1000 });
    const adv = advanceToNextHeat(t, { rng });
    assert.equal(adv.ok, true);
  }

  const sfStage = currentStage(t);
  assert.equal(sfStage.label, 'Semifinals');
  assert.equal(sfStage.heats.length, 2);

  // Every Semifinal heat should contain exactly 2 qualifiers from each of the 4 Quarterfinal heats!
  for (const sfHeat of sfStage.heats) {
    const countsByOrigin = new Map();
    for (const id of sfHeat.playerIds) {
      const origin = originHeatByPlayer.get(id);
      countsByOrigin.set(origin, (countsByOrigin.get(origin) || 0) + 1);
    }
    assert.equal(countsByOrigin.size, 4, 'Every Semifinal heat should mix players from all 4 Quarterfinals');
    for (const c of countsByOrigin.values()) {
      assert.equal(c, 2);
    }
  }
});

test('removePlayerFromTournament removes departed players from pending heats and future stages cleanly', () => {
  const rng = makeRng(55);
  const t = createTournament({
    gameId: 'remove-one',
    gameTitle: 'Remove One',
    players: makePlayers(18),
    gameMeta: { minPlayers: 2 },
    rng,
    now: 5000,
  });

  // 18p -> 3 heats of 6 ([Heat 1 active, Heat 2 pending, Heat 3 pending]).
  const heat2PlayerA = t.stages[0].heats[1].playerIds[0];
  const heat2PlayerB = t.stages[0].heats[1].playerIds[1];

  // Removing 2 players from Heat 2 should remove them AND rebalance Heat 2 & Heat 3 to [5, 5].
  assert.deepEqual(removePlayerFromTournament(t, heat2PlayerA), { removed: true });
  assert.deepEqual(removePlayerFromTournament(t, heat2PlayerB), { removed: true });
  assert.ok(!t.stages[0].heats[1].playerIds.includes(heat2PlayerA));
  assert.ok(!t.stages[0].heats[1].playerIds.includes(heat2PlayerB));
  assert.deepEqual(
    [t.stages[0].heats[1].playerIds.length, t.stages[0].heats[2].playerIds.length],
    [5, 5],
  );

  // Finish Heat 1, then remove one of Heat 1's qualifiers before Stage 2 is generated.
  const h1 = currentHeat(t);
  const h1Out = recordHeatResult(t, makeRankedResult(t, h1, rng));
  const departedQualifier = h1Out.advancingIds[0];
  assert.deepEqual(removePlayerFromTournament(t, departedQualifier), { removed: true });
  assert.ok(!h1.advancingIds.includes(departedQualifier));

  // Play remaining heats in Stage 0 and advance to Stage 1.
  assert.equal(advanceToNextHeat(t, { rng }).ok, true);
  recordHeatResult(t, makeRankedResult(t, currentHeat(t), rng));
  assert.equal(advanceToNextHeat(t, { rng }).ok, true);
  recordHeatResult(t, makeRankedResult(t, currentHeat(t), rng));
  const stage2 = advanceToNextHeat(t, { rng });
  assert.equal(stage2.ok, true);
  assert.equal(stage2.newStage, true);

  // None of the removed players appear anywhere in Stage 1!
  const stage2Ids = new Set(stage2.stage.heats.flatMap((h) => h.playerIds));
  assert.equal(stage2Ids.has(heat2PlayerA), false);
  assert.equal(stage2Ids.has(heat2PlayerB), false);
  assert.equal(stage2Ids.has(departedQualifier), false);
});

test('createTournament is deterministic with seeded rng and rejects too few players', () => {
  const players = makePlayers(16);
  const a = createTournament({
    gameId: 'remove-one',
    gameTitle: 'Remove One',
    players,
    gameMeta: { minPlayers: 2 },
    rng: makeRng(999),
    now: 1700000000000,
  });
  const b = createTournament({
    gameId: 'remove-one',
    gameTitle: 'Remove One',
    players,
    gameMeta: { minPlayers: 2 },
    rng: makeRng(999),
    now: 1700000000000,
  });
  assert.deepEqual(a, b);

  assert.throws(
    () =>
      createTournament({
        gameId: 'virus',
        gameTitle: 'The Virus Game',
        players: makePlayers(5),
        gameMeta: { minPlayers: 7 },
      }),
    /at least 7 players/,
  );

  // Double-recording the same heat throws an error.
  recordHeatResult(a, makeRankedResult(a, currentHeat(a), makeRng(1)));
  assert.throws(
    () => recordHeatResult(a, makeRankedResult(a, currentHeat(a), makeRng(2))),
    /is "done"/,
  );
});
