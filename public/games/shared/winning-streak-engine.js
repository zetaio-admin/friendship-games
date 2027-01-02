// Winning Streak Series — Reusable Pure Engine Factory (no I/O, deterministic).
//
// Powers the entire Whisoo "Winning Streak Series" (Rock Paper Scissors and
// upcoming 1v1 gauntlet variants). Each variant plugs in its own 1v1 duel
// rules (`duel.create`, `duel.validate`, `duel.apply`, `duel.onTimeout`,
// `duel.publicView`, `duel.playerView`, `duel.describeAction`) while this
// engine manages:
//   - Pre-game secret draw (#1 .. #N) establishing the Gauntlet Order
//   - Main Gauntlet: #1 faces 2,3,4,5...; #2 faces 1,3,4,5...; etc.
//   - Winning streak tracking (win -> next rival; loss -> run ends; draw -> replay)
//   - 1st-place tiebreakers:
//       * Exactly 2 tied for 1st  -> Best of 3 head-to-head face-off
//       * 3+ tied for 1st         -> Tied players run their own Winning Streak
//   - Human-paced reveal beats, host skip/pause/exclude controls, and ◆ Gems payouts.

export const MIN_PLAYERS_DEFAULT = 5;
export const MAX_PLAYERS_DEFAULT = Infinity;

// Standard Whisoo game-night Gems (◆) payout table by final rank.
export const POINTS_PAYOUT = Object.freeze({
  first: 4,
  second: 2,
  third: 1,
  secondLast: -1,
  last: -2,
});

export const DEFAULT_TIMINGS = Object.freeze({
  introMs: 3600,
  revealMs: 3800,
  drawRevealMs: 3000,
  turnSeconds: 15,
});

const ok = () => ({ ok: true });
const fail = (error) => ({ ok: false, error });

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

function setTimer(state, ms, now) {
  const dur = Math.max(200, Math.round(ms));
  state.roundMs = dur;
  state.timer = {
    startedAt: now,
    endsAt: now + dur,
    paused: false,
    remainingMs: null,
  };
}

function clearTimer(state) {
  state.timer = null;
}

export function seatOrderOf(state) {
  return [...state.order].sort((a, b) => (state.players[a]?.draw ?? 999) - (state.players[b]?.draw ?? 999));
}

function opponentsFor(contenders, challengerId) {
  // Ascending seat order of all other contenders:
  // e.g. 5 players: #1 faces [2,3,4,5], #2 faces [1,3,4,5], #3 faces [1,2,4,5]...
  return contenders.filter((id) => id !== challengerId);
}

function compareRank(state, a, b) {
  // 1. Highest stage depth reached (BO3 win = 101 > BO3 runner-up = 100 > deepest tiebreak round > main gauntlet = 0)
  if (b.highestStageDepth !== a.highestStageDepth) return b.highestStageDepth - a.highestStageDepth;
  // 2. If both finished in BO3, more BO3 wins
  if (a.highestStageDepth >= 100 && b.bo3Wins !== a.bo3Wins) return b.bo3Wins - a.bo3Wins;
  // 3. Streak in the deepest tiebreaker gauntlet they shared (if any)
  if (a.highestStageDepth > 0 && a.highestStageDepth < 100) {
    const idx = a.highestStageDepth - 1;
    const sa = a.tiebreakStreaks[idx] ?? -1;
    const sb = b.tiebreakStreaks[idx] ?? -1;
    if (sb !== sa) return sb - sa;
  }
  // 4. Main gauntlet streak (primary score)
  if (b.mainStreak !== a.mainStreak) return b.mainStreak - a.mainStreak;
  // 5. Total duels won across the whole game
  if (b.duelWins !== a.duelWins) return b.duelWins - a.duelWins;
  // 6. Fewer duel losses
  if (a.duelLosses !== b.duelLosses) return a.duelLosses - b.duelLosses;
  // 7. Earlier draw seat
  return a.draw - b.draw;
}

function sortedPlayers(state) {
  return state.order.map((id) => state.players[id]).sort((a, b) => compareRank(state, a, b));
}

function computePayouts(ranked) {
  const n = ranked.length;
  const pts = {};
  for (const p of ranked) pts[p.id] = 0;
  if (n >= 1) pts[ranked[0].id] = POINTS_PAYOUT.first;
  if (n >= 2) pts[ranked[1].id] = POINTS_PAYOUT.second;
  if (n >= 3) pts[ranked[2].id] = POINTS_PAYOUT.third;
  if (n >= 5) pts[ranked[n - 2].id] = POINTS_PAYOUT.secondLast;
  if (n >= 4) pts[ranked[n - 1].id] = POINTS_PAYOUT.last;
  return pts;
}

function stageTitleFor(state) {
  if (state.stage === 'bo3') return 'BEST OF 3 TIEBREAKER';
  if (state.stage === 'tiebreak_gauntlet') {
    return state.tiebreakRound > 1 ? `TIEBREAKER STREAK #${state.tiebreakRound}` : 'TIEBREAKER STREAK';
  }
  if (state.stage === 'ended') return 'FINAL PODIUM';
  if (state.stage === 'dealing') return 'THE DRAW';
  return 'WINNING STREAK';
}

export function createWinningStreakGame(variant) {
  const duelSpec = variant.duel;
  const minPlayers = variant.meta.minPlayers ?? MIN_PLAYERS_DEFAULT;
  const maxPlayers = variant.meta.maxPlayers ?? null;

  function createGame({ players, options = {}, rng = Math.random } = {}) {
    if (!Array.isArray(players) || players.length < minPlayers) {
      throw new Error(`${variant.meta.title} needs at least ${minPlayers} players.`);
    }
    if (maxPlayers != null && players.length > maxPlayers) {
      throw new Error(`${variant.meta.title} supports at most ${maxPlayers} players.`);
    }

    const turnSeconds = Math.max(5, Math.min(60, Number(options.turnSeconds) || DEFAULT_TIMINGS.turnSeconds));
    const introMs = Number(options.introMs) > 0 ? Number(options.introMs) : DEFAULT_TIMINGS.introMs;
    const revealMs = Number(options.revealMs) > 0 ? Number(options.revealMs) : DEFAULT_TIMINGS.revealMs;
    const drawRevealMs = Number(options.drawRevealMs) > 0 ? Number(options.drawRevealMs) : DEFAULT_TIMINGS.drawRevealMs;

    const draws = shuffle(
      players.map((_, i) => i + 1),
      rng,
    );

    const playerMap = {};
    const order = [];
    players.forEach((p, idx) => {
      const id = String(p.id);
      order.push(id);
      playerMap[id] = {
        id,
        name: String(p.name || `Player ${idx + 1}`),
        draw: draws[idx],
        mainStreak: null,
        bestStreak: 0,
        tiebreakStreaks: [],
        duelWins: 0,
        duelLosses: 0,
        duelDraws: 0,
        sweeps: 0,
        highestStageDepth: 0,
        bo3Wins: 0,
        bo3Losses: 0,
      };
    });

    return {
      gameId: variant.meta.id,
      series: 'winning-streak',
      order,
      players: playerMap,
      options: { turnSeconds },
      durations: {
        turn: turnSeconds * 1000,
        intro: introMs,
        reveal: revealMs,
        drawReveal: drawRevealMs,
      },
      stage: 'dealing',
      step: 'dealing',
      round: 0,
      tiebreakRound: 0,
      contenders: [],
      gauntlet: null,
      bo3: null,
      currentDuel: null,
      introBanner: null,
      lastReveal: null,
      history: [],
      roundMs: turnSeconds * 1000,
      timer: null,
      seq: 0,
      events: [],
      ended: false,
      result: null,
    };
  }

  function startDuelNow(state, now, rng = Math.random) {
    let challengerId;
    let opponentId;
    if (state.stage === 'bo3') {
      challengerId = state.bo3.playerA;
      opponentId = state.bo3.playerB;
    } else {
      challengerId = state.contenders[state.gauntlet.challengerIdx];
      opponentId = state.gauntlet.opponents[state.gauntlet.opponentIdx];
    }

    state.round += 1;
    state.step = 'duel';
    state.introBanner = null;
    state.currentDuel = {
      round: state.round,
      challengerId,
      opponentId,
      attempt: 1,
      data: duelSpec.create(challengerId, opponentId, state.options, rng),
    };
    setTimer(state, state.durations.turn, now);
  }

  function openStageIntro(state, banner, now) {
    state.step = 'stage_intro';
    state.currentDuel = null;
    state.introBanner = banner;
    setTimer(state, state.durations.intro, now);
  }

  function startChallengerRun(state, challengerIdx, now, { intro = true } = {}) {
    const g = state.gauntlet;
    g.challengerIdx = challengerIdx;
    const challengerId = state.contenders[challengerIdx];
    const challenger = state.players[challengerId];
    g.opponents = opponentsFor(state.contenders, challengerId);
    g.opponentIdx = 0;
    g.currentStreak = 0;

    pushEvent(
      state,
      {
        type: 'challenger_up',
        stage: state.stage,
        tiebreakRound: state.tiebreakRound,
        challengerId,
        challengerName: challenger.name,
        challengerDraw: challenger.draw,
        opponentCount: g.opponents.length,
      },
      now,
    );

    if (intro) {
      const prefix =
        state.stage === 'tiebreak_gauntlet'
          ? `TIEBREAKER STREAK${state.tiebreakRound > 1 ? ` #${state.tiebreakRound}` : ''}`
          : 'NEXT CHALLENGER';
      openStageIntro(
        state,
        {
          kind: 'challenger',
          kicker: prefix,
          title: `#${challenger.draw} ${challenger.name} steps up`,
          sub: `Faces ${g.opponents.length} rivals in order: ${g.opponents
            .map((id) => `#${state.players[id].draw} ${state.players[id].name}`)
            .join(' → ')}`,
          challengerId,
          tone: 'spot',
        },
        now,
      );
    } else {
      startDuelNow(state, now);
    }
  }

  function beginRound1(state, now = Date.now()) {
    if (state.stage !== 'dealing') return fail('Game already started.');
    const ordered = seatOrderOf(state);
    state.order = ordered;
    state.contenders = [...ordered];
    state.stage = 'gauntlet';
    state.tiebreakRound = 0;
    state.gauntlet = {
      challengerIdx: 0,
      opponents: [],
      opponentIdx: 0,
      currentStreak: 0,
      streaks: Object.fromEntries(ordered.map((id) => [id, null])),
      runs: [],
    };
    state.bo3 = null;
    startChallengerRun(state, 0, now, { intro: true });
    return ok();
  }

  function finishGauntletStage(state, now) {
    const g = state.gauntlet;
    const contenders = state.contenders.filter((id) => state.players[id]);
    if (contenders.length <= 1) {
      endGame(state, now, 'Only one contender remained.');
      return;
    }

    const bestStreak = Math.max(...contenders.map((id) => g.streaks[id] ?? 0));
    const tied = contenders.filter((id) => (g.streaks[id] ?? 0) === bestStreak);

    if (tied.length === 1) {
      const champ = state.players[tied[0]];
      champ.highestStageDepth = Math.max(champ.highestStageDepth, state.tiebreakRound + 1);
      endGame(
        state,
        now,
        `${champ.name} wins with a ${bestStreak}-win streak!`,
      );
      return;
    }

    if (tied.length === 2) {
      // Exactly 2 tied for 1st -> Best of 3 head-to-head!
      state.stage = 'bo3';
      state.contenders = [...tied];
      for (const id of tied) {
        state.players[id].highestStageDepth = Math.max(state.players[id].highestStageDepth, 100);
        state.players[id].bo3Wins = 0;
        state.players[id].bo3Losses = 0;
      }
      state.bo3 = {
        playerA: tied[0],
        playerB: tied[1],
        winsA: 0,
        winsB: 0,
        targetWins: 2,
        matchNumber: 1,
        history: [],
      };
      const nameA = state.players[tied[0]].name;
      const nameB = state.players[tied[1]].name;
      pushEvent(
        state,
        {
          type: 'tiebreak_bo3',
          streak: bestStreak,
          playerA: { id: tied[0], name: nameA },
          playerB: { id: tied[1], name: nameB },
        },
        now,
      );
      openStageIntro(
        state,
        {
          kind: 'bo3',
          kicker: `2-WAY TIE FOR 1ST · STREAK OF ${bestStreak}`,
          title: `${nameA} vs ${nameB}`,
          sub: 'Best of 3 face-off — first to 2 wins takes the crown!',
          challengerId: tied[0],
          opponentId: tied[1],
          tone: 'flame',
        },
        now,
      );
      return;
    }

    // 3+ players tied for 1st -> Those tied players play their own Winning Streak!
    state.tiebreakRound += 1;
    state.stage = 'tiebreak_gauntlet';
    state.contenders = [...tied];
    for (const id of tied) {
      state.players[id].highestStageDepth = Math.max(state.players[id].highestStageDepth, state.tiebreakRound);
    }
    state.gauntlet = {
      challengerIdx: 0,
      opponents: [],
      opponentIdx: 0,
      currentStreak: 0,
      streaks: Object.fromEntries(tied.map((id) => [id, null])),
      runs: [],
    };
    const tiedNames = tied.map((id) => state.players[id].name);
    pushEvent(
      state,
      {
        type: 'tiebreak_gauntlet',
        tiebreakRound: state.tiebreakRound,
        streak: bestStreak,
        players: tied.map((id) => ({ id, name: state.players[id].name })),
      },
      now,
    );
    openStageIntro(
      state,
      {
        kind: 'tiebreak_gauntlet',
        kicker: `${tied.length}-WAY TIE FOR 1ST · STREAK OF ${bestStreak}`,
        title: `Tiebreaker Winning Streak`,
        sub: `${tiedNames.join(', ')} face only each other for the longest streak!`,
        tone: 'flame',
      },
      now,
    );
  }

  function recordCompletedRun(state, challengerId, streak, { swept = false, stoppedById = null } = {}, now) {
    const g = state.gauntlet;
    const p = state.players[challengerId];
    g.streaks[challengerId] = streak;
    if (state.stage === 'gauntlet') {
      p.mainStreak = streak;
    } else if (state.stage === 'tiebreak_gauntlet') {
      p.tiebreakStreaks[state.tiebreakRound - 1] = streak;
    }
    if (streak > p.bestStreak) p.bestStreak = streak;
    if (swept) p.sweeps += 1;
    g.runs.push({
      challengerId,
      challengerName: p.name,
      streak,
      swept,
      stoppedById,
      stoppedByName: stoppedById ? state.players[stoppedById]?.name || null : null,
    });
    pushEvent(
      state,
      {
        type: swept ? 'perfect_sweep' : 'streak_ended',
        stage: state.stage,
        challengerId,
        challengerName: p.name,
        streak,
        stoppedById,
        stoppedByName: stoppedById ? state.players[stoppedById]?.name || null : null,
      },
      now,
    );
  }

  function resolveDuelOutcome(state, outcome, summary, now) {
    const duel = state.currentDuel;
    const challenger = state.players[duel.challengerId];
    const opponent = state.players[duel.opponentId];

    let streakAfter = state.gauntlet ? state.gauntlet.currentStreak : null;
    let streakEnded = false;
    let swept = false;
    let bo3WinnerId = null;

    if (outcome === 'draw') {
      challenger.duelDraws += 1;
      opponent.duelDraws += 1;
    } else if (state.stage === 'bo3') {
      const b = state.bo3;
      if (outcome === 'challenger') {
        b.winsA += 1;
        challenger.duelWins += 1;
        challenger.bo3Wins += 1;
        opponent.duelLosses += 1;
        opponent.bo3Losses += 1;
      } else {
        b.winsB += 1;
        opponent.duelWins += 1;
        opponent.bo3Wins += 1;
        challenger.duelLosses += 1;
        challenger.bo3Losses += 1;
      }
      b.history.push({
        matchNumber: b.matchNumber,
        winnerId: outcome === 'challenger' ? b.playerA : b.playerB,
        summary,
      });
      if (b.winsA >= b.targetWins) bo3WinnerId = b.playerA;
      else if (b.winsB >= b.targetWins) bo3WinnerId = b.playerB;
    } else {
      const g = state.gauntlet;
      if (outcome === 'challenger') {
        challenger.duelWins += 1;
        opponent.duelLosses += 1;
        g.currentStreak += 1;
        streakAfter = g.currentStreak;
        if (g.opponentIdx + 1 >= g.opponents.length) {
          swept = true;
          recordCompletedRun(state, challenger.id, g.currentStreak, { swept: true }, now);
        }
      } else {
        opponent.duelWins += 1;
        challenger.duelLosses += 1;
        streakEnded = true;
        streakAfter = g.currentStreak;
        recordCompletedRun(state, challenger.id, g.currentStreak, { stoppedById: opponent.id }, now);
      }
    }

    const reveal = {
      round: duel.round,
      stage: state.stage,
      tiebreakRound: state.tiebreakRound,
      challengerId: challenger.id,
      challengerName: challenger.name,
      challengerDraw: challenger.draw,
      opponentId: opponent.id,
      opponentName: opponent.name,
      opponentDraw: opponent.draw,
      outcome, // 'challenger' | 'opponent' | 'draw'
      isDraw: outcome === 'draw',
      winnerId: outcome === 'challenger' ? challenger.id : outcome === 'opponent' ? opponent.id : null,
      winnerName: outcome === 'challenger' ? challenger.name : outcome === 'opponent' ? opponent.name : null,
      streakAfter,
      streakEnded,
      swept,
      bo3Score: state.bo3 ? { winsA: state.bo3.winsA, winsB: state.bo3.winsB, targetWins: state.bo3.targetWins } : null,
      bo3WinnerId,
      summary,
    };

    state.lastReveal = reveal;
    state.history.push(reveal);
    if (state.history.length > 60) state.history = state.history.slice(-60);

    pushEvent(
      state,
      {
        type: 'clash_result',
        ...reveal,
      },
      now,
    );

    state.step = 'reveal';
    setTimer(state, outcome === 'draw' ? state.durations.drawReveal : state.durations.reveal, now);
  }

  function advanceAfterReveal(state, now, rng = Math.random) {
    const rev = state.lastReveal;
    if (!rev) {
      startDuelNow(state, now, rng);
      return;
    }

    // Draw -> immediate rethrow between the exact same two players!
    if (rev.isDraw) {
      const prevAttempt = state.currentDuel?.attempt || 1;
      state.step = 'duel';
      state.currentDuel = {
        round: state.round,
        challengerId: rev.challengerId,
        opponentId: rev.opponentId,
        attempt: prevAttempt + 1,
        data: duelSpec.create(rev.challengerId, rev.opponentId, state.options, rng),
      };
      setTimer(state, state.durations.turn, now);
      return;
    }

    // Best of 3 tiebreaker flow
    if (state.stage === 'bo3') {
      const b = state.bo3;
      if (rev.bo3WinnerId) {
        const winner = state.players[rev.bo3WinnerId];
        winner.highestStageDepth = 101;
        endGame(
          state,
          now,
          `${winner.name} wins the Best of 3 tiebreaker (${b.winsA}–${b.winsB})!`,
        );
        return;
      }
      b.matchNumber += 1;
      startDuelNow(state, now, rng);
      return;
    }

    // Gauntlet / Tiebreaker Gauntlet flow
    const g = state.gauntlet;
    if (rev.outcome === 'challenger' && !rev.swept) {
      // Challenger keeps their streak alive -> advance to next rival immediately!
      g.opponentIdx += 1;
      startDuelNow(state, now, rng);
      return;
    }

    // Challenger's run finished (either stopped by a loss, or swept everyone)
    const nextIdx = g.challengerIdx + 1;
    if (nextIdx < state.contenders.length) {
      startChallengerRun(state, nextIdx, now, { intro: true });
      return;
    }

    // Every contender in this gauntlet stage has taken their run!
    finishGauntletStage(state, now);
  }

  function endGame(state, now, reason) {
    state.stage = 'ended';
    state.step = 'ended';
    state.ended = true;
    state.currentDuel = null;
    state.introBanner = null;
    clearTimer(state);

    const ranked = sortedPlayers(state);
    const points = computePayouts(ranked);
    const champion = ranked[0];

    state.result = {
      winner: 'champion',
      winnerId: champion?.id || null,
      winnerName: champion?.name || null,
      winnerLabel: champion ? `${champion.name} wins` : 'Game over',
      reason: reason || (champion ? `${champion.name} takes the longest winning streak!` : 'Game over'),
      players: ranked.map((p, i) => ({
        rank: i + 1,
        id: p.id,
        name: p.name,
        draw: p.draw,
        score: p.mainStreak ?? 0,
        mainStreak: p.mainStreak ?? 0,
        bestStreak: p.bestStreak,
        tiebreakStreaks: [...p.tiebreakStreaks],
        duelWins: p.duelWins,
        duelLosses: p.duelLosses,
        sweeps: p.sweeps,
        bo3Wins: p.bo3Wins,
        points: points[p.id] ?? 0,
      })),
      points,
    };

    pushEvent(
      state,
      {
        type: 'game_ended',
        winnerId: champion?.id || null,
        winnerName: champion?.name || null,
        reason: state.result.reason,
      },
      now,
    );
  }

  function handleAction(state, playerId, action, now = Date.now()) {
    if (!action || typeof action !== 'object') return fail('Invalid action.');
    if (state.ended) return fail('The game has ended.');
    if (state.step !== 'duel' || !state.currentDuel) return fail('Wait for the next matchup.');
    const actor = state.players[playerId];
    if (!actor) return fail('Unknown player.');

    const duel = state.currentDuel;
    if (playerId !== duel.challengerId && playerId !== duel.opponentId) {
      return fail('You are watching this clash — wait for your turn!');
    }

    const check = duelSpec.validate(duel.data, playerId, action, {
      challengerId: duel.challengerId,
      opponentId: duel.opponentId,
    });
    if (!check.ok) return check;

    const applied = duelSpec.apply(duel.data, playerId, action, now);
    if (applied && applied.resolved) {
      resolveDuelOutcome(state, applied.outcome, applied.summary, now);
    }
    return ok();
  }

  function onTimer(state, now = Date.now(), rng = Math.random) {
    if (state.ended || !state.timer || state.timer.paused) return false;
    if (now < state.timer.endsAt) return false;

    if (state.step === 'stage_intro') {
      if (state.stage === 'tiebreak_gauntlet' && state.gauntlet.opponents.length === 0) {
        // After announcing a 3+-way tiebreaker streak, step up challenger #0 cleanly
        startChallengerRun(state, 0, now, { intro: false });
      } else {
        startDuelNow(state, now, rng);
      }
      return true;
    }

    if (state.step === 'duel' && state.currentDuel) {
      const resolved = duelSpec.onTimeout(state.currentDuel.data, now, rng);
      resolveDuelOutcome(state, resolved.outcome, resolved.summary, now);
      return true;
    }

    if (state.step === 'reveal') {
      advanceAfterReveal(state, now, rng);
      return true;
    }

    return false;
  }

  function handleHostAction(state, action, now = Date.now(), rng = Math.random) {
    if (!action || typeof action !== 'object') return fail('Invalid host action.');
    if (state.ended) return fail('The game has ended.');

    if (action.type === 'pause') {
      if (!state.timer || state.timer.paused) return ok();
      state.timer.paused = true;
      state.timer.remainingMs = Math.max(0, state.timer.endsAt - now);
      return ok();
    }
    if (action.type === 'resume') {
      if (!state.timer || !state.timer.paused) return ok();
      state.timer.paused = false;
      state.timer.endsAt = now + (state.timer.remainingMs ?? state.roundMs);
      state.timer.remainingMs = null;
      return ok();
    }
    if (action.type === 'endRound' || action.type === 'startRound') {
      if (state.step === 'stage_intro') {
        if (state.stage === 'tiebreak_gauntlet' && state.gauntlet.opponents.length === 0) {
          startChallengerRun(state, 0, now, { intro: false });
        } else {
          startDuelNow(state, now, rng);
        }
        return ok();
      }
      if (state.step === 'duel' && state.currentDuel) {
        const resolved = duelSpec.onTimeout(state.currentDuel.data, now, rng);
        resolveDuelOutcome(state, resolved.outcome, resolved.summary, now);
        return ok();
      }
      if (state.step === 'reveal') {
        advanceAfterReveal(state, now, rng);
        return ok();
      }
      return fail('Nothing to advance yet.');
    }
    return fail('Unknown host action.');
  }

  function excludePlayer(state, playerId, now = Date.now()) {
    if (state.ended) return fail('The game has ended.');
    if (!state.players?.[playerId]) return ok();
    if (state.order.length <= 2) return fail('Cannot exclude — at least 2 players are needed.');

    const wasChallenger = state.currentDuel?.challengerId === playerId;
    const wasOpponent = state.currentDuel?.opponentId === playerId;

    state.order = state.order.filter((id) => id !== playerId);
    delete state.players[playerId];

    if (state.stage === 'dealing') return ok();

    if (state.stage === 'bo3' && state.bo3) {
      if (state.bo3.playerA === playerId || state.bo3.playerB === playerId) {
        const survivorId = state.bo3.playerA === playerId ? state.bo3.playerB : state.bo3.playerA;
        if (state.players[survivorId]) {
          state.players[survivorId].highestStageDepth = 101;
          endGame(state, now, `${state.players[survivorId].name} wins by forfeit.`);
        } else {
          endGame(state, now, 'Tiebreaker ended.');
        }
      }
      return ok();
    }

    // Gauntlet or Tiebreaker Gauntlet
    const g = state.gauntlet;
    const curChallengerId = state.contenders[g.challengerIdx];
    const removedIdx = state.contenders.indexOf(playerId);
    state.contenders = state.contenders.filter((id) => id !== playerId);
    delete g.streaks[playerId];

    if (state.contenders.length <= 1) {
      finishGauntletStage(state, now);
      return ok();
    }

    if (removedIdx !== -1 && removedIdx < g.challengerIdx) {
      g.challengerIdx = Math.max(0, g.challengerIdx - 1);
    }

    if (curChallengerId === playerId || wasChallenger) {
      // Excluded player was the active challenger — advance cleanly to next contender
      if (g.challengerIdx < state.contenders.length) {
        startChallengerRun(state, g.challengerIdx, now, { intro: true });
      } else {
        finishGauntletStage(state, now);
      }
      return ok();
    }

    // Remove excluded player from remaining opponent queue
    const curOppId = g.opponents[g.opponentIdx];
    const oppRemovedIdx = g.opponents.indexOf(playerId);
    g.opponents = g.opponents.filter((id) => id !== playerId);

    if (oppRemovedIdx !== -1 && oppRemovedIdx < g.opponentIdx) {
      g.opponentIdx = Math.max(0, g.opponentIdx - 1);
    }

    if (curOppId === playerId || wasOpponent) {
      if (g.opponentIdx < g.opponents.length) {
        startDuelNow(state, now);
      } else {
        // Challenger ran out of opponents -> completes their run cleanly
        recordCompletedRun(state, curChallengerId, g.currentStreak, { swept: g.currentStreak > 0 }, now);
        const nextIdx = g.challengerIdx + 1;
        if (nextIdx < state.contenders.length) {
          startChallengerRun(state, nextIdx, now, { intro: true });
        } else {
          finishGauntletStage(state, now);
        }
      }
    }
    return ok();
  }

  function standingsFor(state) {
    const activeChallengerId =
      state.stage === 'gauntlet' || state.stage === 'tiebreak_gauntlet'
        ? state.contenders[state.gauntlet?.challengerIdx]
        : null;
    return sortedPlayers(state).map((p, i) => {
      const liveStreak =
        activeChallengerId === p.id && state.gauntlet ? state.gauntlet.currentStreak : null;
      const stageStreak =
        state.stage === 'tiebreak_gauntlet'
          ? state.gauntlet?.streaks?.[p.id] ?? null
          : p.mainStreak;
      return {
        rank: i + 1,
        id: p.id,
        name: p.name,
        draw: p.draw,
        score: p.mainStreak ?? 0,
        mainStreak: p.mainStreak,
        stageStreak,
        liveStreak,
        bestStreak: p.bestStreak,
        tiebreakStreaks: [...p.tiebreakStreaks],
        duelWins: p.duelWins,
        duelLosses: p.duelLosses,
        sweeps: p.sweeps,
        bo3Wins: p.bo3Wins,
        isContender: state.contenders.includes(p.id),
        isChallenger: activeChallengerId === p.id,
        doneInStage:
          state.gauntlet && state.contenders.includes(p.id) ? state.gauntlet.streaks[p.id] != null : false,
      };
    });
  }

  function hostFeed(state) {
    const lines = [];
    for (const r of state.history.slice(-6)) {
      if (r.isDraw) {
        lines.push({
          tone: 'round',
          text: `${r.challengerName} vs ${r.opponentName}: Draw (${r.summary?.label || 'tie'}) — rethrow`,
        });
      } else if (r.stage === 'bo3') {
        lines.push({
          tone: 'gold',
          text: `Best of 3: ${r.winnerName} wins (${r.summary?.label || ''}) · Score ${r.bo3Score?.winsA}–${r.bo3Score?.winsB}`,
        });
      } else if (r.outcome === 'challenger') {
        lines.push({
          tone: r.swept ? 'gold' : 'round',
          text: `${r.challengerName} beat ${r.opponentName} (${r.summary?.label || ''}) · Streak: ${r.streakAfter}${r.swept ? ' · PERFECT SWEEP!' : ''}`,
        });
      } else {
        lines.push({
          tone: 'danger',
          text: `${r.opponentName} stopped ${r.challengerName} (${r.summary?.label || ''}) · Ended at ${r.streakAfter}`,
        });
      }
    }
    if (!lines.length) {
      lines.push({
        tone: 'round',
        text: state.stage === 'dealing' ? 'Waiting for players to draw their gauntlet seat numbers.' : 'First matchup ready on stage.',
      });
    }
    return lines;
  }

  function hostHint(state) {
    if (state.ended) return 'Final podium is on the TV. Return everyone to the lobby when ready.';
    if (state.step === 'stage_intro') return `${state.introBanner?.title || 'Next stage'} — auto-advances in a moment, or press Skip.`;
    if (state.step === 'reveal') return 'Showing clash result on TV — advances automatically, or press Skip.';
    if (state.step === 'duel' && state.currentDuel) {
      const a = state.players[state.currentDuel.challengerId]?.name;
      const b = state.players[state.currentDuel.opponentId]?.name;
      return `Live clash: ${a} vs ${b}. Both are locking in secretly on their phones.`;
    }
    return 'Winning Streak live.';
  }

  function publicView(state, ctx = {}) {
    if (ctx.phase === 'dealing' || state.stage === 'dealing') {
      return {
        phase: 'dealing',
        series: state.series,
        stage: 'dealing',
        step: 'dealing',
        durations: state.durations,
        roundMs: state.durations.turn,
        timer: state.timer,
        drawnCount: ctx.drawnCount ?? 0,
        totalPlayers: ctx.totalPlayers ?? state.order.length,
        host: {
          hint: 'Everyone taps their phone to draw a secret Gauntlet seat (#1–#N). Once all phones have drawn, begin Round 1.',
        },
      };
    }

    const reveal = state.step === 'reveal' || state.step === 'ended';
    const cur = state.currentDuel;
    const activeChallengerId =
      state.stage === 'bo3'
        ? state.bo3?.playerA
        : state.contenders[state.gauntlet?.challengerIdx] || null;
    const activeOpponentId =
      state.stage === 'bo3'
        ? state.bo3?.playerB
        : state.gauntlet?.opponents?.[state.gauntlet?.opponentIdx] || null;

    const duelPublic = cur
      ? {
          round: cur.round,
          attempt: cur.attempt,
          challengerId: cur.challengerId,
          challengerName: state.players[cur.challengerId]?.name || '',
          challengerDraw: state.players[cur.challengerId]?.draw || 0,
          opponentId: cur.opponentId,
          opponentName: state.players[cur.opponentId]?.name || '',
          opponentDraw: state.players[cur.opponentId]?.draw || 0,
          ...duelSpec.publicView(cur.data, { reveal }),
        }
      : null;

    const gauntletPublic = state.gauntlet
      ? {
          challengerIdx: state.gauntlet.challengerIdx,
          challengerId: state.contenders[state.gauntlet.challengerIdx] || null,
          totalContenders: state.contenders.length,
          currentStreak: state.gauntlet.currentStreak,
          opponentIdx: state.gauntlet.opponentIdx,
          opponents: state.gauntlet.opponents.map((id, idx) => ({
            id,
            name: state.players[id]?.name || '',
            draw: state.players[id]?.draw || 0,
            status:
              idx < state.gauntlet.opponentIdx
                ? 'beaten'
                : idx === state.gauntlet.opponentIdx
                  ? 'active'
                  : 'upcoming',
          })),
          streaks: { ...state.gauntlet.streaks },
          runs: state.gauntlet.runs,
        }
      : null;

    const bo3Public = state.bo3
      ? {
          playerA: { id: state.bo3.playerA, name: state.players[state.bo3.playerA]?.name || '', draw: state.players[state.bo3.playerA]?.draw || 0 },
          playerB: { id: state.bo3.playerB, name: state.players[state.bo3.playerB]?.name || '', draw: state.players[state.bo3.playerB]?.draw || 0 },
          winsA: state.bo3.winsA,
          winsB: state.bo3.winsB,
          targetWins: state.bo3.targetWins,
          matchNumber: state.bo3.matchNumber,
        }
      : null;

    const standings = standingsFor(state);
    const topStreak = Math.max(0, ...standings.map((s) => s.bestStreak));

    return {
      phase: state.ended ? 'ended' : 'playing',
      ended: state.ended,
      series: state.series,
      stage: state.stage,
      stageTitle: stageTitleFor(state),
      tiebreakRound: state.tiebreakRound,
      step: state.step,
      round: state.round,
      roundMs: state.roundMs,
      timer: state.timer,
      durations: state.durations,
      totalPlayers: state.order.length,
      contenders: state.contenders.map((id) => ({
        id,
        name: state.players[id]?.name || '',
        draw: state.players[id]?.draw || 0,
      })),
      activeChallengerId,
      activeOpponentId,
      gauntlet: gauntletPublic,
      bo3: bo3Public,
      duel: duelPublic,
      introBanner: state.introBanner,
      lastReveal: state.lastReveal,
      standings,
      topStreak,
      events: state.events,
      host: {
        stepLabel: stageTitleFor(state),
        hint: hostHint(state),
        stats: [
          {
            label: 'Stage',
            value: state.stage === 'bo3' ? 'Best of 3' : state.stage === 'tiebreak_gauntlet' ? `Tiebreak #${state.tiebreakRound}` : 'Gauntlet',
          },
          {
            label: state.stage === 'bo3' ? 'Series' : 'Challenger',
            value:
              state.stage === 'bo3' && state.bo3
                ? `${state.bo3.winsA} – ${state.bo3.winsB}`
                : `${(state.gauntlet?.challengerIdx ?? 0) + 1} / ${state.contenders.length}`,
          },
          {
            label: 'Live Streak',
            value: state.stage === 'bo3' ? 'BO3' : String(state.gauntlet?.currentStreak ?? 0),
          },
          {
            label: 'Best Streak',
            value: String(topStreak),
          },
        ],
        feed: hostFeed(state),
        roster: standings.map((s) => ({
          rank: s.rank,
          name: `#${s.draw} ${s.name}`,
          right: s.liveStreak != null ? `${s.liveStreak} 🔥` : s.mainStreak != null ? `${s.mainStreak}` : '—',
          sub: `${s.duelWins}W · ${s.duelLosses}L${s.sweeps ? ` · ${s.sweeps} sweep` : ''}`,
        })),
      },
      result: state.ended ? state.result : null,
    };
  }

  function playerView(state, playerId, ctx = {}) {
    const actor = state.players[playerId];
    if (!actor) return null;

    if (ctx.phase === 'dealing' || state.stage === 'dealing') {
      const v = {
        phase: 'dealing',
        series: state.series,
        stage: 'dealing',
        step: 'dealing',
        durations: state.durations,
        roundMs: state.durations.turn,
        timer: state.timer,
        drawn: !!ctx.drawn,
        drawnCount: ctx.drawnCount ?? 0,
        totalPlayers: ctx.totalPlayers ?? state.order.length,
        you: null,
      };
      if (ctx.drawn) v.you = { id: actor.id, name: actor.name, draw: actor.draw };
      return v;
    }

    const pub = publicView(state, ctx);
    const cur = state.currentDuel;
    const isChallenger = cur?.challengerId === playerId;
    const isOpponent = cur?.opponentId === playerId;
    const inDuel = isChallenger || isOpponent;
    const reveal = state.step === 'reveal' || state.step === 'ended';
    const duelPrivate = cur ? duelSpec.playerView(cur.data, playerId, { reveal }) : null;

    return {
      ...pub,
      duel: cur ? { ...pub.duel, ...duelPrivate } : null,
      you: {
        id: actor.id,
        name: actor.name,
        draw: actor.draw,
        mainStreak: actor.mainStreak,
        bestStreak: actor.bestStreak,
        duelWins: actor.duelWins,
        duelLosses: actor.duelLosses,
        isChallenger,
        isOpponent,
        inDuel,
        roleLabel: isChallenger
          ? state.stage === 'bo3'
            ? 'FINALIST'
            : 'CHALLENGER'
          : isOpponent
            ? state.stage === 'bo3'
              ? 'FINALIST'
              : 'DEFENDER'
            : 'SPECTATING',
        canAct: state.step === 'duel' && inDuel && !!duelPrivate?.canAct,
        locked: state.step === 'duel' && inDuel && !!duelPrivate?.locked,
        myChoice: duelPrivate?.myChoice ?? null,
      },
      standings: pub.standings.map((s) => ({ ...s, isYou: s.id === playerId })),
    };
  }

  function describePlayerAction(state, playerId, action) {
    const actor = state?.players?.[playerId];
    if (!actor || !action) return null;
    if (typeof duelSpec.describeAction === 'function') {
      return duelSpec.describeAction(action, state.currentDuel?.data, state);
    }
    return { kind: 'action', text: String(action.type || 'move') };
  }

  function isEnded(state) {
    return !!state?.ended;
  }

  return {
    meta: variant.meta,
    POINTS_PAYOUT,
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
}

export default { createWinningStreakGame, POINTS_PAYOUT, DEFAULT_TIMINGS };
