import test from 'node:test';
import assert from 'node:assert/strict';

import engine, {
  MIN_PLAYERS,
  MOVES,
  compareRps,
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
} from '../public/games/winning-streak-rps/engine.js';
import bot from '../public/games/winning-streak-rps/bot.js';
import { tvSlides, renderRulesHTML } from '../public/games/winning-streak-rps/content.js';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({
    id: `p${i + 1}`,
    name: `Player ${i + 1}`,
  }));
}

// Deterministic RNG that assigns draws in reverse-free exact seat order (#1..#N)
function identityOrderRng(n) {
  // Fisher-Yates from i = n-1 down to 1: picking j = i leaves array untouched
  let step = 0;
  return () => {
    step += 1;
    return 0.999999; // Math.floor(0.999999 * (i + 1)) === i -> identity permutation
  };
}

function skipIntro(state, now = 1000) {
  assert.equal(state.step, 'stage_intro');
  assert.equal(handleHostAction(state, { type: 'endRound' }, now).ok, true);
}

function playClash(state, cMove, oMove, now = 2000) {
  if (state.step === 'stage_intro') skipIntro(state, now);
  assert.equal(state.step, 'duel');
  const { challengerId, opponentId } = state.currentDuel;
  assert.equal(handleAction(state, challengerId, { type: 'throw', move: cMove }, now).ok, true);
  // Before opponent submits, moves stay strictly redacted
  const pubMid = publicView(state);
  assert.equal(pubMid.duel.challengerLocked, true);
  assert.equal(pubMid.duel.opponentLocked, false);
  assert.equal(pubMid.duel.challengerMove, null);
  const oppMid = playerView(state, opponentId);
  assert.equal(oppMid.duel.challengerMove, null);
  assert.equal(oppMid.you.canAct, true);

  assert.equal(handleAction(state, opponentId, { type: 'throw', move: oMove }, now + 10).ok, true);
  assert.equal(state.step, 'reveal');
  const rev = state.lastReveal;
  assert.equal(handleHostAction(state, { type: 'endRound' }, now + 20).ok, true);
  return rev;
}

// Helper: Challenger wins `wins` times then loses (or sweeps if wins === opponents.length)
function runChallengerWins(state, wins, nowRef) {
  if (state.step === 'stage_intro') skipIntro(state, (nowRef.t += 100));
  const oppTotal = state.gauntlet.opponents.length;
  for (let i = 0; i < wins; i++) {
    const rev = playClash(state, 'rock', 'scissors', (nowRef.t += 100));
    assert.equal(rev.outcome, 'challenger');
  }
  if (wins < oppTotal) {
    const rev = playClash(state, 'rock', 'paper', (nowRef.t += 100));
    assert.equal(rev.outcome, 'opponent');
    assert.equal(rev.streakEnded, true);
    assert.equal(rev.streakAfter, wins);
  }
}

test('Winning Streak: RPS metadata, 5+ player requirement, and RPS comparator', () => {
  assert.equal(MIN_PLAYERS, 5);
  assert.equal(meta.id, 'winning-streak-rps');
  assert.equal(meta.series, 'winning-streak');
  assert.equal(meta.minPlayers, 5);
  assert.equal(meta.maxPlayers, null);
  assert.deepEqual(MOVES, ['rock', 'paper', 'scissors']);
  assert.equal(compareRps('rock', 'scissors'), 'challenger');
  assert.equal(compareRps('paper', 'rock'), 'challenger');
  assert.equal(compareRps('scissors', 'paper'), 'challenger');
  assert.equal(compareRps('rock', 'paper'), 'opponent');
  assert.equal(compareRps('rock', 'rock'), 'draw');

  assert.throws(() => createGame({ players: makePlayers(4) }), /at least 5/);
  assert.ok(tvSlides({ totalPlayers: 6 }).length === 4);
  assert.match(renderRulesHTML(), /Best of 3/);
});

test('gauntlet order: #1 faces 2,3,4,5 and #2 faces 1,3,4,5; draws replay immediately; solo winner takes +4 ◆ Gems', () => {
  const state = createGame({
    players: makePlayers(5),
    rng: identityOrderRng(5),
  });
  assert.equal(beginRound1(state, 1000).ok, true);
  // Seat order is p1 (#1), p2 (#2), p3 (#3), p4 (#4), p5 (#5)
  assert.deepEqual(state.order, ['p1', 'p2', 'p3', 'p4', 'p5']);
  assert.deepEqual(state.gauntlet.opponents, ['p2', 'p3', 'p4', 'p5']);

  const nowRef = { t: 1000 };
  skipIntro(state, (nowRef.t += 100));

  // Verify spectator cannot submit a throw
  const badSpec = handleAction(state, 'p3', { type: 'throw', move: 'rock' }, nowRef.t);
  assert.equal(badSpec.ok, false);

  // Draw replays immediately against the exact same opponent (p2), streak stays 0
  const drawRev = playClash(state, 'rock', 'rock', (nowRef.t += 100));
  assert.equal(drawRev.isDraw, true);
  assert.equal(state.step, 'duel');
  assert.equal(state.currentDuel.challengerId, 'p1');
  assert.equal(state.currentDuel.opponentId, 'p2');
  assert.equal(state.currentDuel.attempt, 2);

  // p1 beats p2, p3, p4 (streak 3) then loses to p5
  assert.equal(playClash(state, 'rock', 'scissors', (nowRef.t += 100)).streakAfter, 1);
  assert.equal(state.currentDuel.opponentId, 'p3');
  assert.equal(playClash(state, 'paper', 'rock', (nowRef.t += 100)).streakAfter, 2);
  assert.equal(state.currentDuel.opponentId, 'p4');
  assert.equal(playClash(state, 'scissors', 'paper', (nowRef.t += 100)).streakAfter, 3);
  assert.equal(state.currentDuel.opponentId, 'p5');
  const endP1 = playClash(state, 'rock', 'paper', (nowRef.t += 100));
  assert.equal(endP1.streakEnded, true);
  assert.equal(endP1.streakAfter, 3);

  // Now p2 steps up and MUST face [p1, p3, p4, p5] in exact order!
  assert.equal(state.step, 'stage_intro');
  assert.equal(state.contenders[state.gauntlet.challengerIdx], 'p2');
  assert.deepEqual(state.gauntlet.opponents, ['p1', 'p3', 'p4', 'p5']);

  // p2 gets streak 2, p3 gets streak 1, p4 gets streak 0, p5 gets streak 0
  runChallengerWins(state, 2, nowRef);
  runChallengerWins(state, 1, nowRef);
  runChallengerWins(state, 0, nowRef);
  runChallengerWins(state, 0, nowRef);

  assert.equal(isEnded(state), true);
  assert.equal(state.result.winnerId, 'p1');
  assert.equal(state.result.points.p1, 4);
  assert.equal(state.result.points.p2, 2);
  assert.equal(state.result.points.p3, 1);
  // Both p4 and p5 had mainStreak 0, but p5 stopped p1 (1 duel win vs 0), so p5 ranks 4th (-1) and p4 5th (-2)
  assert.equal(state.result.points.p5, -1);
  assert.equal(state.result.points.p4, -2);
});

test('2-way tie for 1st triggers Best of 3 face-off (first to 2 wins takes 1st)', () => {
  const state = createGame({ players: makePlayers(5), rng: identityOrderRng(5) });
  beginRound1(state, 1000);
  const nowRef = { t: 1000 };

  // p1 and p3 both get streak 2; everyone else gets 0 or 1
  runChallengerWins(state, 2, nowRef); // p1 -> 2
  runChallengerWins(state, 1, nowRef); // p2 -> 1
  runChallengerWins(state, 2, nowRef); // p3 -> 2
  runChallengerWins(state, 0, nowRef); // p4 -> 0
  runChallengerWins(state, 0, nowRef); // p5 -> 0

  assert.equal(state.ended, false);
  assert.equal(state.stage, 'bo3');
  assert.equal(state.step, 'stage_intro');
  assert.equal(state.bo3.playerA, 'p1');
  assert.equal(state.bo3.playerB, 'p3');

  // Match 1: p1 wins (1-0)
  playClash(state, 'rock', 'scissors', (nowRef.t += 100));
  assert.equal(state.bo3.winsA, 1);
  assert.equal(state.bo3.winsB, 0);
  assert.equal(state.ended, false);

  // Match 2: Draw -> replays, then p3 wins (1-1)
  playClash(state, 'paper', 'paper', (nowRef.t += 100));
  assert.equal(state.bo3.winsA, 1);
  assert.equal(state.bo3.winsB, 0);
  playClash(state, 'rock', 'paper', (nowRef.t += 100));
  assert.equal(state.bo3.winsA, 1);
  assert.equal(state.bo3.winsB, 1);
  assert.equal(state.ended, false);

  // Match 3: p3 wins (1-2) -> p3 is Champion, p1 is 2nd!
  playClash(state, 'scissors', 'rock', (nowRef.t += 100));
  assert.equal(isEnded(state), true);
  assert.equal(state.result.winnerId, 'p3');
  assert.equal(state.result.players[0].id, 'p3');
  assert.equal(state.result.players[1].id, 'p1');
  assert.equal(state.result.points.p3, 4);
  assert.equal(state.result.points.p1, 2);
});

test('3+ players tied for 1st play their own Tiebreaker Winning Streak (and funnel into BO3 if 2 remain tied)', () => {
  const state = createGame({ players: makePlayers(5), rng: identityOrderRng(5) });
  beginRound1(state, 1000);
  const nowRef = { t: 1000 };

  // p1, p2, p4 all tie for 1st with streak 2!
  runChallengerWins(state, 2, nowRef); // p1 -> 2
  runChallengerWins(state, 2, nowRef); // p2 -> 2
  runChallengerWins(state, 0, nowRef); // p3 -> 0
  runChallengerWins(state, 2, nowRef); // p4 -> 2
  runChallengerWins(state, 1, nowRef); // p5 -> 1

  assert.equal(state.ended, false);
  assert.equal(state.stage, 'tiebreak_gauntlet');
  assert.equal(state.tiebreakRound, 1);
  assert.deepEqual(state.contenders, ['p1', 'p2', 'p4']);

  // Advance past tiebreaker announcement banner -> p1 faces ONLY [p2, p4]
  assert.equal(handleHostAction(state, { type: 'endRound' }, (nowRef.t += 100)).ok, true);
  assert.deepEqual(state.gauntlet.opponents, ['p2', 'p4']);

  // In the 3-way tiebreaker: p1 gets streak 1, p2 gets streak 1, p4 gets streak 0 -> 2-way tie funnels to BO3!
  runChallengerWins(state, 1, nowRef); // p1 -> 1
  runChallengerWins(state, 1, nowRef); // p2 -> 1
  runChallengerWins(state, 0, nowRef); // p4 -> 0

  assert.equal(state.stage, 'bo3');
  assert.equal(state.bo3.playerA, 'p1');
  assert.equal(state.bo3.playerB, 'p2');

  // p1 wins 2-0 in BO3
  playClash(state, 'rock', 'scissors', (nowRef.t += 100));
  playClash(state, 'paper', 'rock', (nowRef.t += 100));

  assert.equal(isEnded(state), true);
  assert.equal(state.result.winnerId, 'p1');
  assert.equal(state.result.players[0].id, 'p1');
  assert.equal(state.result.players[1].id, 'p2');
  assert.equal(state.result.players[2].id, 'p4'); // 3rd place (made tiebreak)
});

test('timeout forfeits single AFK player cleanly and excludePlayer mid-gauntlet never stalls', () => {
  const state = createGame({ players: makePlayers(5), rng: identityOrderRng(5) });
  beginRound1(state, 1000);
  skipIntro(state, 1100);

  // Only challenger locks in; opponent times out -> challenger wins by forfeit
  const cId = state.currentDuel.challengerId;
  assert.equal(handleAction(state, cId, { type: 'throw', move: 'paper' }, 1200).ok, true);
  const desc = describePlayerAction(state, cId, { type: 'throw', move: 'paper' });
  assert.match(desc.text, /Paper/);
  assert.equal(onTimer(state, state.timer.endsAt + 10), true);
  assert.equal(state.step, 'reveal');
  assert.equal(state.lastReveal.outcome, 'challenger');
  assert.equal(state.lastReveal.summary.timedOut, 'opponent');

  // Exclude active challenger mid-play -> cleanly advances to next challenger
  assert.equal(handleHostAction(state, { type: 'endRound' }, 20000).ok, true);
  assert.equal(excludePlayer(state, cId, 21000).ok, true);
  assert.equal(state.players[cId], undefined);
  assert.ok(state.contenders.length === 4);
});

test('bot brain plays full Winning Streak: RPS match to completion cleanly', () => {
  const state = createGame({ players: makePlayers(5), options: { introMs: 10, revealMs: 10, drawRevealMs: 10 } });
  beginRound1(state, 1000);
  let now = 1000;
  let guard = 0;

  while (!isEnded(state) && guard < 600) {
    guard += 1;
    if (state.step === 'stage_intro' || state.step === 'reveal') {
      now = (state.timer?.endsAt ?? now) + 5;
      onTimer(state, now);
      continue;
    }
    if (state.step === 'duel') {
      for (const id of state.order) {
        const pv = playerView(state, id);
        const acts = bot.actions(pv);
        for (const a of acts) {
          const r = handleAction(state, id, a, now);
          assert.equal(r.ok, true, r.error);
        }
      }
      now += 10;
    }
  }
  assert.equal(isEnded(state), true, 'bot game should always converge cleanly');
  assert.equal(state.result.players.length, 5);
  assert.equal(state.result.points[state.result.winnerId], 4);
});

test('server exposes winning-streak-rps with bot support and clean SEO page route', async () => {
  const store = new MemoryStore();
  const srv = createAppServer({ store, quiet: true, env: { ...process.env } });
  await new Promise((r) => srv.httpServer.listen(0, '127.0.0.1', r));
  const { port } = srv.httpServer.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const gamesRes = await fetch(`${base}/api/games`);
    assert.equal(gamesRes.status, 200);
    const { games } = await gamesRes.json();
    const ws = games.find((g) => g.id === 'winning-streak-rps');
    assert.ok(ws, 'winning-streak-rps registered in /api/games');
    assert.equal(ws.minPlayers, 5);
    assert.equal(ws.series, 'winning-streak');
    assert.equal(ws.bots, true);

    const seoPage = await fetch(`${base}/games/winning-streak-rps`);
    assert.equal(seoPage.status, 200);
    assert.match(await seoPage.text(), /Winning Streak: Rock Paper Scissors/);

    const svgRes = await fetch(`${base}/icons/games/winning-streak-rps.svg`);
    assert.equal(svgRes.status, 200);
  } finally {
    await srv.close();
  }
});
