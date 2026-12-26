import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createGame, beginRound1, advanceRound, onTimer, handleAction, handleHostAction, excludePlayer,
  describePlayerAction, publicView, playerView, computeResult, roleTableFor, ROLE_NAMES,
} from '../public/games/virus/engine.js';
import virusBot from '../public/games/virus/bot.js';

function makePlayers(n) {
  return Array.from({ length: n }, (_, i) => ({ id: 'p' + i, name: 'Player ' + i }));
}

function mulberry32(a) {
  return function () {
    a |= 0;
    a = (a + 0x6d2b79f5) | 0;
    let t = Math.imul(a ^ (a >>> 15), 1 | a);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}
const SEED = 0xc0ffee;

function setup(n = 10, options = {}) {
  const state = createGame({ players: makePlayers(n), options: { roundMinutes: 30, ...options }, now: 1000, rng: mulberry32(SEED) });
  beginRound1(state, 1000);
  return state;
}

const all = (s) => Object.values(s.players);
const byRole = (s, role) => all(s).filter((p) => p.role === role);
const holder = (s) => all(s).find((p) => p.antibody);
const atNumber = (s, n) => s.players[s.byNumber[n]];
const actorOfRole = (s, role) => byRole(s, role).find((p) => p.alive);

function act(state, actor, type, extra = {}, now = 1000) {
  return handleAction(state, actor.id, { type, ...extra }, now);
}

function seedByNumber(state, number, now = 1000) {
  const terrorist = actorOfRole(state, 'terrorist');
  const res = act(state, terrorist, 'use_virus', { targetId: atNumber(state, number).id }, now);
  assert.equal(res.ok, true, res.error);
}

// ---------------------------------------------------------------------------

test('role tables scale with player count (minimum 7, no maximum)', () => {
  const expected = {
    7: { terrorist: 2, citizen: 2, researcher: 1, journalist: 1, officer: 1, fanatic: 0 },
    8: { terrorist: 2, citizen: 2, researcher: 2, journalist: 1, officer: 1, fanatic: 0 },
    9: { terrorist: 2, citizen: 2, researcher: 2, journalist: 1, officer: 1, fanatic: 1 },
    10: { terrorist: 2, citizen: 3, researcher: 2, journalist: 1, officer: 1, fanatic: 1 },
    11: { terrorist: 2, citizen: 4, researcher: 2, journalist: 1, officer: 1, fanatic: 1 },
    12: { terrorist: 2, citizen: 5, researcher: 2, journalist: 1, officer: 1, fanatic: 1 },
    15: { terrorist: 2, citizen: 7, researcher: 3, journalist: 1, officer: 1, fanatic: 1 },
    16: { terrorist: 2, citizen: 6, researcher: 3, journalist: 2, officer: 2, fanatic: 1 },
    17: { terrorist: 2, citizen: 6, researcher: 3, journalist: 2, officer: 2, fanatic: 2 },
    18: { terrorist: 3, citizen: 6, researcher: 3, journalist: 2, officer: 2, fanatic: 2 },
    24: { terrorist: 4, citizen: 8, researcher: 4, journalist: 3, officer: 3, fanatic: 2 },
    25: { terrorist: 4, citizen: 7, researcher: 5, journalist: 3, officer: 3, fanatic: 3 },
    40: { terrorist: 6, citizen: 12, researcher: 8, journalist: 5, officer: 5, fanatic: 4 },
  };
  for (const [n, table] of Object.entries(expected)) {
    const t = roleTableFor(Number(n));
    assert.deepEqual(t, table, `role table for ${n}`);
    assert.equal(Object.values(t).reduce((a, b) => a + b, 0), Number(n));
  }
  // No upper limit: every count from 7 to 60 scales with >=2 ordinary citizens.
  for (let n = 7; n <= 60; n++) {
    const t = roleTableFor(n);
    assert.equal(Object.values(t).reduce((a, b) => a + b, 0), n, `sum for ${n}`);
    assert.ok(t.citizen >= 2, `at least 2 ordinary citizens for ${n}`);
    assert.ok(t.terrorist >= 2 && t.researcher >= 1 && t.journalist >= 1 && t.officer >= 1);
  }
  assert.throws(() => roleTableFor(6));
  assert.throws(() => roleTableFor(0));
});

test('createGame assigns unique numbers, correct roles, and one secret antibody holder (7+ players, no maximum)', () => {
  for (const n of [7, 8, 9, 10, 11, 12, 16, 20]) {
    const state = createGame({ players: makePlayers(n), options: {}, now: 1 });
    const players = all(state);
    assert.equal(players.length, n);
    const numbers = players.map((p) => p.number).sort((a, b) => a - b);
    assert.deepEqual(numbers, Array.from({ length: n }, (_, i) => i + 1));
    const table = roleTableFor(n);
    for (const role of Object.keys(table)) {
      assert.equal(byRole(state, role).length, table[role], `role ${role} for n=${n}`);
    }
    const holders = players.filter((p) => p.antibody);
    assert.equal(holders.length, 1);
    assert.equal(holders[0].role, 'citizen');
    // order is sorted by number
    assert.deepEqual(
      state.order.map((id) => state.players[id].number),
      Array.from({ length: n }, (_, i) => i + 1),
    );
  }
  assert.throws(() => createGame({ players: makePlayers(6), options: {}, now: 1 }), /at least 7/);
});

test('virus spreads outward two numbers per round with wrap-around and deaths two rounds later', () => {
  const s = setup(10);
  const N = 10;
  seedByNumber(s, N); // seed #10 → neighbors #9 and #1
  assert.equal(atNumber(s, N).infected, true);
  assert.equal(atNumber(s, N).infectedRound, 1);
  assert.equal(atNumber(s, 9).infected, false);

  advanceRound(s, 2000); // round 2
  assert.equal(s.round, 2);
  assert.equal(atNumber(s, 9).infected, true);
  assert.equal(atNumber(s, 1).infected, true);
  assert.equal(atNumber(s, 9).infectedRound, 2);
  assert.equal(atNumber(s, 1).infectedRound, 2);
  assert.equal(atNumber(s, 8).infected, false);
  assert.equal(atNumber(s, 2).infected, false);
  assert.equal(atNumber(s, N).alive, true);
  let ev = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 1);
  assert.equal(ev.nextRound, 2);
  assert.equal(ev.infectedCount, 1, 'round 1 results report only patient zero (infected at end of round 1)');
  assert.equal(ev.virusDeaths.length, 0);

  advanceRound(s, 3000); // round 3: seed #10 dies; #8 & #2 infected
  assert.equal(atNumber(s, N).alive, false, 'seed infected in R1 dies at start of R3');
  assert.equal(atNumber(s, 8).infected, true);
  assert.equal(atNumber(s, 2).infected, true);
  assert.equal(atNumber(s, 9).alive, true);
  ev = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 2);
  assert.equal(ev.nextRound, 3);
  assert.deepEqual(ev.virusDeaths.map((d) => d.number), [N]);
  assert.equal(ev.virusDeaths[0].role, atNumber(s, N).role);
  // Round 2 ended with patient zero + the two neighbours infected (3); the next
  // spread/death wave belongs to round 3.
  assert.equal(ev.infectedCount, 3);

  advanceRound(s, 4000); // round 4: #9 & #1 die; #7 & #3 infected
  assert.equal(atNumber(s, 9).alive, false);
  assert.equal(atNumber(s, 1).alive, false);
  assert.equal(atNumber(s, 7).infected, true);
  assert.equal(atNumber(s, 3).infected, true);
  ev = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 3);
  assert.deepEqual(ev.virusDeaths.map((d) => d.number).sort((a, b) => a - b), [1, 9]);
});

test('dead numbers are skipped when spreading', () => {
  const s = setup(10);
  // Seed #10 so CW goes 9,8,7... Pick a player to kill among #9 who is not the officer, or use an eligible killer.
  const n9 = atNumber(s, 9);
  const n8 = atNumber(s, 8);
  if (n9.role === 'officer') {
    // If #9 is the officer, the terrorist shoots #9 (unless that terrorist is #9, impossible since officer ≠ terrorist).
    const t = actorOfRole(s, 'terrorist');
    assert.equal(act(s, t, 'use_bullet', { targetId: n9.id }).ok, true);
  } else {
    const officer = actorOfRole(s, 'officer');
    assert.equal(act(s, officer, 'shoot', { targetId: n9.id }).ok, true);
  }
  assert.equal(n9.alive, false);
  seedByNumber(s, 10);
  advanceRound(s, 2000); // round 2
  // CCW: #1 infected. CW: #9 dead → skipped → #8 infected instead.
  assert.equal(atNumber(s, 1).infected, true);
  assert.equal(n8.infected, true, 'dead #9 skipped, #8 infected');
  assert.equal(n9.infected, false);
});

test('waves converge cleanly on an odd player count', () => {
  const s = setup(9);
  // Deterministic roles so the game cannot end before the waves meet.
  for (const p of all(s)) { p.role = 'citizen'; p.team = 'citizen'; p.antibody = false; }
  Object.assign(atNumber(s, 5), { role: 'terrorist', team: 'terrorist' });
  Object.assign(atNumber(s, 6), { role: 'terrorist', team: 'terrorist' });
  atNumber(s, 7).antibody = true;
  seedByNumber(s, 1);
  advanceRound(s, 2000); // 2, 9
  advanceRound(s, 3000); // 3, 8
  advanceRound(s, 4000); // 4, 7
  advanceRound(s, 5000); // 5, 6 — everyone is now infected
  assert.equal(s.round, 5);
  assert.equal(atNumber(s, 5).infected, true);
  assert.equal(atNumber(s, 6).infected, true);
  const before = s.events.length;
  advanceRound(s, 6000); // round 6: both directions have nowhere new to go
  assert.equal(s.round, 6);
  assert.equal(s.virus.stoppedCW, true);
  assert.equal(s.virus.stoppedCCW, true);
  assert.ok(s.events.length >= before + 1);
});

test('antidote given in the infection round stops spread in that direction only', () => {
  const s = setup(10);
  const N = 10;
  seedByNumber(s, N);
  advanceRound(s, 2000); // round 2: #9 and #1 infected

  const target = atNumber(s, 9);
  const healer = target.role === 'terrorist' ? target : actorOfRole(s, 'terrorist');
  assert.equal(act(s, healer, 'use_antidote', { targetId: target.id }).ok, true);
  assert.equal(target.infected, false, 'cured immediately');
  // Seed #10 spreads "up" (10→1→2…) and "down" (10→9→8…). #9 is on the down path.
  assert.equal(s.virus.stoppedCCW, true);
  assert.equal(s.virus.stoppedCW, false);

  advanceRound(s, 3000); // round 3
  assert.equal(target.alive, true, 'cured player does not die');
  assert.equal(target.infected, false);
  assert.equal(atNumber(s, 8).infected, false, 'down direction halted at #9');
  assert.equal(atNumber(s, 2).infected, true, 'up direction continues');
  assert.equal(atNumber(s, N).alive, false, 'seed dies at start of round 3');

  advanceRound(s, 4000); // round 4
  assert.equal(atNumber(s, 8).infected, false, 'down direction stays halted');
  assert.equal(atNumber(s, 3).infected, true);
});

test('antidote given later cures but does not stop the already-passed wave', () => {
  // With the fixed test seed, #9 is a Fanatic (not the antibody holder — holder is #8).
  const s = setup(10);
  seedByNumber(s, 10);
  const target = atNumber(s, 9);
  assert.equal(target.antibody, false);
  advanceRound(s, 2000); // round 2: 9 and 1 infected
  advanceRound(s, 3000); // round 3: 8 and 2 infected, 10 dies. #9 is infected since R2 (would die R4)
  assert.equal(target.infected, true);
  const healer = target.role === 'terrorist' ? target : actorOfRole(s, 'terrorist');
  assert.equal(act(s, healer, 'use_antidote', { targetId: target.id }).ok, true);
  advanceRound(s, 4000); // round 4
  assert.equal(target.alive, true, 'cured before death');
  assert.equal(target.infected, false);
  assert.equal(atNumber(s, 7).infected, true, 'wave already passed #9 and continues');
});

test('antibody holder recovers, never dies from the virus, and passes it on', () => {
  // seed the clockwise neighbor of the antibody holder so the wave reaches them in round 2
  let s = setup(10);
  let h = holder(s);
  const seedNum = (h.number % 10) + 1;
  seedByNumber(s, seedNum);
  advanceRound(s, 2000); // round 2: holder gets infected
  assert.equal(h.infected, true, 'antibody holder can be infected');
  // they can test positive during that round and their view never says "antibody"
  const testRes = act(s, h, 'test', {}, 2500);
  assert.equal(testRes.ok, true);
  const view = playerView(s, h.id, { phase: 'playing', now: 2500 });
  const lastTest = view.notices.filter((n) => n.type === 'test_result').at(-1);
  assert.equal(lastTest.positive, true);
  assert.equal('antibody' in view.you, false);
  assert.equal(JSON.stringify(view).includes('"antibody"'), false);

  advanceRound(s, 3000); // round 3: holder recovers; the wave continues past them
  assert.equal(h.alive, true);
  assert.equal(h.infected, false, 'recovered after the round');
  const nextNum = (h.number % 10) + 1 === seedNum ? seedNum : (h.number % 10) + 1;
  // The player on the far side of the holder from the seed is newly infected in round 3.
  // Walk from seedNum in the CCW direction (decreasing): seedNum-1 is holder, so holder-1 (wrapping) is next.
  const beyond = ((h.number - 2 + 10) % 10) + 1;
  assert.notEqual(beyond, seedNum);
  assert.equal(atNumber(s, beyond).infected, true, 'holder passed the virus onward');

  // Holder never dies from the virus even after the death window passes.
  for (let i = 0; i < 3; i++) advanceRound(s, 4000 + i * 1000);
  assert.equal(h.alive, true);
});

test('cure: two successful missions win for Citizens; progress announced at round end', () => {
  const s = setup(10);
  const h = holder(s);
  const researchers = byRole(s, 'researcher');
  const [r1, r2] = researchers;

  // round 1: mission on a non-holder fails
  const nonHolder = all(s).find((p) => !p.antibody && p.alive && p.id !== r1.id);
  assert.equal(act(s, r1, 'research', { targetId: nonHolder.id }).ok, true);
  // second researcher cannot also attempt this round
  const second = act(s, r2, 'research', { targetId: h.id });
  assert.equal(second.ok, false);
  advanceRound(s, 2000); // round 2
  let ev = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 1);
  assert.equal(ev.nextRound, 2);
  assert.equal(ev.cureProgress, 0);
  assert.equal(ev.progressed, false);
  assert.equal(ev.completed, false);
  assert.equal(s.ended, false);

  // round 2: mission on the holder succeeds
  assert.equal(act(s, r1, 'research', { targetId: h.id }).ok, true);
  advanceRound(s, 3000); // round 3
  ev = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 2);
  assert.equal(ev.nextRound, 3);
  assert.equal(ev.cureProgress, 1);
  assert.equal(ev.progressed, true);
  assert.equal(s.ended, false);
  // researchers get no immediate success notice — only the public announcement
  const rv = playerView(s, r2.id, { phase: 'playing', now: 3000 });
  assert.equal(rv.notices.some((n) => /success/i.test(n.type)), false);

  // round 3: mission on the holder succeeds again → cure completes at the start of round 4
  assert.equal(act(s, r2, 'research', { targetId: h.id }).ok, true);
  advanceRound(s, 4000); // round 4
  assert.equal(s.ended, true);
  assert.equal(s.result.winner, 'citizens');
  assert.equal(s.result.reason, 'cure');
  assert.equal(s.result.round, 4);
  assert.equal(s.research.cureRound, 4);
  const roundEv = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(roundEv.completed, true);
  assert.equal(roundEv.cureProgress, 2);
  assert.equal(roundEv.round, 3);
  assert.equal(roundEv.nextRound, 4);
  assert.equal(s.events.at(-1).type, 'game_over');

  // Scoring: terrorists 0; citizens 1 each; alive ordinary citizens +1; alive journalist +1; researchers +1 cure.
  // No guesses were made, so every role was "least guessed" → everyone also gets the Secret Keeper bonus (+3).
  const pts = s.result.points;
  for (const t of byRole(s, 'terrorist')) assert.equal(pts[t.id], 3, 'terrorists: 0 + Secret Keeper 3');
  for (const p of byRole(s, 'citizen')) assert.equal(pts[p.id], 5, 'citizen alive: base 1 + survival 1 + Secret Keeper 3');
  assert.equal(pts[holder(s).id], 5);
  const journalist = byRole(s, 'journalist')[0];
  assert.equal(pts[journalist.id], 5);
  for (const r of researchers) assert.equal(pts[r.id], 5);
  assert.equal(s.result.secretBonus.points, 3);
  assert.equal(s.result.secretBonus.recipients.length, 10, 'nobody was guessed → everyone shares the bonus');
});

test('if the antibody holder dies before the cure, the cure is impossible and only killing both Terrorists wins', () => {
  const s = setup(10);
  const h = holder(s);
  const officer = actorOfRole(s, 'officer');
  const terrorists = byRole(s, 'terrorist');

  // Round 1: Officer shoots the antibody holder.
  assert.equal(act(s, officer, 'shoot', { targetId: h.id }, 1000).ok, true);
  assert.equal(h.alive, false);
  assert.equal(s.ended, false);
  // Public death reveals role only, not antibodies.
  const deathEv = s.events.filter((e) => e.type === 'death').at(-1);
  assert.equal(deathEv.deaths[0].role, 'citizen');
  assert.equal('antibody' in deathEv.deaths[0], false);

  // Researchers cannot target the dead holder; every mission fails.
  const researcher = actorOfRole(s, 'researcher');
  assert.equal(act(s, researcher, 'research', { targetId: h.id }, 1100).ok, false, 'dead target rejected');
  const anyAlive = all(s).find((p) => p.alive && p.id !== researcher.id);
  assert.equal(act(s, researcher, 'research', { targetId: anyAlive.id }, 1100).ok, true);
  advanceRound(s, 2000); // round 2
  assert.equal(s.research.progress, 0);

  // Round 2: Officer kills the first Terrorist; cannot shoot twice in a round.
  assert.equal(act(s, officer, 'shoot', { targetId: terrorists[0].id }, 2500).ok, true);
  assert.equal(s.ended, false, 'one terrorist still alive');
  assert.equal(act(s, officer, 'shoot', { targetId: terrorists[1].id }, 2500).ok, false, 'one shot per round');
  advanceRound(s, 3000); // round 3

  // Round 3: Officer kills the second Terrorist → Citizens win.
  assert.equal(act(s, officer, 'shoot', { targetId: terrorists[1].id }, 3500).ok, true);
  assert.equal(s.ended, true);
  assert.equal(s.result.winner, 'citizens');
  assert.equal(s.result.reason, 'terrorists_dead');
  assert.equal(s.result.round, 3);
  // Officer personally killed both: second kill in round 3 → 3 points, +3 Secret Keeper (nobody guessed) = 6.
  assert.equal(s.result.points[officer.id], 6);
  // Dead terrorists lost with their team (0) but were never guessed → +3 Secret Keeper.
  assert.equal(s.result.points[terrorists[0].id], 3);
});

test('Terrorists win immediately when all citizens are dead (ordinary + special), even if neutrals live', () => {
  const s = setup(10);
  const terrorists = byRole(s, 'terrorist');
  const officer = actorOfRole(s, 'officer');
  const fanatic = actorOfRole(s, 'fanatic');
  const targets = all(s).filter((p) => p.team === 'citizen').map((p) => p.id);
  // Two Terrorist bullets in round 1 kill two citizens.
  assert.equal(act(s, terrorists[0], 'use_bullet', { targetId: targets.shift() }, 2000).ok, true);
  assert.equal(act(s, terrorists[1], 'use_bullet', { targetId: targets.shift() }, 2010).ok, true);
  assert.equal(s.ended, false, 'citizens are still alive');
  // The Officer (neutral) shoots one remaining citizen per round until none are left.
  let tick = 2100;
  while (!s.ended && targets.length) {
    assert.equal(act(s, officer, 'shoot', { targetId: targets.shift() }, (tick += 10)).ok, true);
    if (s.ended) break;
    advanceRound(s, (tick += 1000));
  }
  assert.equal(s.ended, true);
  assert.equal(s.result.winner, 'terrorists');
  assert.equal(s.result.reason, 'citizens_dead');
  assert.equal(officer.alive, true, 'a living neutral does not keep the game alive');
  assert.equal(fanatic.alive, true, 'a living neutral does not keep the game alive');
  assert.ok(byRole(s, 'terrorist').some((t) => t.alive));
  // Terrorists: 4 win + 3 Secret Keeper each (nobody guessed) = 7.
  for (const t of terrorists) assert.equal(s.result.points[t.id], 7);
});

test('Terrorists do not win while the antibody holder (a citizen) is still alive', () => {
  const s = setup(10);
  const h = holder(s);
  // Everyone except the antibody holder and the Terrorists is dead (old rule would have ended it).
  for (const p of all(s)) {
    if (p.id !== h.id && p.role !== 'terrorist') p.alive = false;
  }
  advanceRound(s, 2000);
  assert.equal(s.ended, false, 'the antibody holder is an ordinary citizen and keeps the game alive');
  // Killing the holder means ALL citizens are dead → Terrorists win immediately.
  const t = actorOfRole(s, 'terrorist');
  assert.equal(handleAction(s, t.id, { type: 'use_bullet', targetId: h.id }, 2500).ok, true);
  assert.equal(s.ended, true);
  assert.equal(s.result.winner, 'terrorists');
  assert.equal(s.result.reason, 'citizens_dead');
  assert.equal(s.result.round, s.round);
});

test('8-player game ends at the end of round 7: any living Terrorist wins; 9+ player games do not have this cap', () => {
  const s = setup(8);
  for (let r = 1; r <= 6; r++) {
    advanceRound(s, 1000 + r * 100);
    assert.equal(s.ended, false, 'round ' + r + ' does not end the game');
  }
  assert.equal(s.round, 7);
  advanceRound(s, 2000); // end of round 7
  assert.equal(s.ended, true);
  assert.equal(s.result.winner, 'terrorists');
  assert.equal(s.result.reason, 'round_limit');
  assert.equal(s.result.round, 7);

  const s10 = setup(10);
  for (let r = 1; r <= 7; r++) advanceRound(s10, 1000 + r * 100);
  assert.equal(s10.ended, false, '9+ player games are not capped at round 7');
  assert.equal(s10.round, 8);
});

test('secret actions emit a generic public hint; role guesses name only the guessed player', () => {
  const s = setup(10);
  const [t1] = byRole(s, 'terrorist');
  const c = all(s).find((p) => p.role === 'citizen');
  const target = all(s).find((p) => p.id !== c.id && p.team === 'citizen');
  assert.equal(act(s, t1, 'use_virus', { targetId: c.id }).ok, true);
  let ev = s.events.at(-1);
  assert.equal(ev.type, 'secret_action');
  assert.equal(ev.round, s.round);
  assert.equal('actorId' in ev || 'targetId' in ev || 'byId' in ev, false);
  assert.equal(JSON.stringify(ev).includes(t1.id), false);
  assert.equal(JSON.stringify(ev).includes(c.id), false);

  assert.equal(act(s, c, 'guess', { targetId: target.id, role: 'researcher' }).ok, true);
  ev = s.events.at(-1);
  assert.equal(ev.type, 'role_guess', 'a role guess is not labelled as a secret action');
  assert.equal(ev.targetId, target.id);
  assert.equal(ev.targetName, target.name);
  assert.equal(ev.targetNumber, target.number);
  assert.equal('guesserId' in ev || 'guesserName' in ev || 'role' in ev, false);
  assert.equal(JSON.stringify(ev).includes(c.id), false);
  assert.equal(JSON.stringify(ev).includes('researcher'), false);

  // Failed actions emit no hint.
  const before = s.events.length;
  assert.equal(act(s, t1, 'use_virus', { targetId: c.id }).ok, false);
  assert.equal(s.events.length, before);

  // Other secret actions also emit the generic hint.
  const j = actorOfRole(s, 'journalist');
  const aliveT = byRole(s, 'terrorist').find((p) => p.alive);
  assert.equal(act(s, j, 'investigate', { targetId: aliveT.id }).ok, true);
  assert.equal(s.events.at(-1).type, 'secret_action');
});

test('citizens win immediately when the last Terrorist dies; dead Terrorist still earns 4 if team wins', () => {
  const s = setup(10);
  const terrorists = byRole(s, 'terrorist');
  const officer = actorOfRole(s, 'officer');
  assert.equal(act(s, officer, 'shoot', { targetId: terrorists[0].id }).ok, true);
  assert.equal(s.ended, false);
  advanceRound(s, 2000);
  assert.equal(act(s, officer, 'shoot', { targetId: terrorists[1].id }, 2500).ok, true);
  assert.equal(s.ended, true);
  assert.equal(s.result.reason, 'terrorists_dead');
  assert.equal(s.result.winner, 'citizens');
  assert.equal(s.result.points[terrorists[0].id], 3, '0 + Secret Keeper 3');
  // officer second kill in round 2 → 4 points, +3 Secret Keeper (nobody guessed) = 7
  assert.equal(s.result.points[officer.id], 7);
});

test('scoring: officer and fanatic tables (direct computeResult)', () => {
  const base = () => createGame({ players: makePlayers(10), options: {}, now: 1, rng: mulberry32(SEED) });
  const score = (s) => computeResult(s, { winner: 'citizens', reason: 'terrorists_dead', round: 3 }).points;
  const SK = 3; // Secret Keeper bonus when nobody was guessed (all states below have no guesses)

  // Officer: both terrorists killed by officer, by round 2/3/4/5/6
  const cases = [
    [1, 2, 4],
    [1, 3, 3],
    [2, 4, 2],
    [3, 5, 1],
    [5, 6, 0],
  ];
  for (const [rA, rB, expected] of cases) {
    const s = base();
    const officer = byRole(s, 'officer')[0];
    const [t1, t2] = byRole(s, 'terrorist');
    Object.assign(t1, { alive: false, deathRound: rA, deathCause: 'officer', killedByOfficer: true });
    Object.assign(t2, { alive: false, deathRound: rB, deathCause: 'officer', killedByOfficer: true });
    assert.equal(score(s)[officer.id], expected + SK, `officer kills in rounds ${rA},${rB}`);
  }
  // Officer: one terrorist dies another way → 0
  {
    const s = base();
    const officer = byRole(s, 'officer')[0];
    const [t1, t2] = byRole(s, 'terrorist');
    Object.assign(t1, { alive: false, deathRound: 1, deathCause: 'officer', killedByOfficer: true });
    Object.assign(t2, { alive: false, deathRound: 1, deathCause: 'virus', killedByOfficer: false });
    assert.equal(score(s)[officer.id], 0 + SK);
  }
  // Fanatic: any death cause counts; round 1→3, 2→2, 3→2, 4→1, 5→0
  for (const [round, expected] of [[1, 3], [2, 2], [3, 2], [4, 1], [5, 0]]) {
    const s = base();
    const fanatic = byRole(s, 'fanatic')[0];
    Object.assign(fanatic, { alive: false, deathRound: round, deathCause: round % 2 ? 'officer' : 'virus' });
    assert.equal(score(s)[fanatic.id], expected + SK, `fanatic died round ${round}`);
  }
  // Fanatic alive → 0
  { const s = base(); assert.equal(score(s)[byRole(s, 'fanatic')[0].id], 0 + SK); }
  // Dead citizen still gets base 1; dead journalist does not get survival bonus
  {
    const s = base();
    const journalist = byRole(s, 'journalist')[0];
    Object.assign(journalist, { alive: false, deathRound: 2 });
    assert.equal(score(s)[journalist.id], 1 + SK);
    const citizen = byRole(s, 'citizen')[0];
    Object.assign(citizen, { alive: false, deathRound: 2 });
    assert.equal(score(s)[citizen.id], 1 + SK);
    const researcher = byRole(s, 'researcher')[0];
    Object.assign(researcher, { alive: false, deathRound: 2 });
    s.research.progress = 2;
    assert.equal(score(s)[researcher.id], 2 + SK, 'researcher gets cure bonus even if dead');
  }
});

test('7–8 player games have no Fanatic; 9–12 have one; larger tables scale up', () => {
  for (const n of [7, 8]) {
    const s = createGame({ players: makePlayers(n), options: {}, now: 1 });
    assert.equal(byRole(s, 'fanatic').length, 0);
  }
  for (const n of [9, 10, 11, 12]) {
    const s = createGame({ players: makePlayers(n), options: {}, now: 1 });
    assert.equal(byRole(s, 'fanatic').length, 1);
  }
  const s17 = createGame({ players: makePlayers(17), options: {}, now: 1 });
  assert.equal(byRole(s17, 'fanatic').length, 2);
  const s18 = createGame({ players: makePlayers(18), options: {}, now: 1 });
  assert.equal(byRole(s18, 'terrorist').length, 3);
  assert.equal(byRole(s18, 'officer').length, 2);
  assert.equal(byRole(s18, 'journalist').length, 2);
});

test('7-player game: 2 Terrorists, 1 Researcher, 2 citizens; the solo Researcher can run a mission', () => {
  const s = setup(7);
  assert.equal(byRole(s, 'terrorist').length, 2);
  assert.equal(byRole(s, 'researcher').length, 1);
  assert.equal(byRole(s, 'citizen').length, 2);
  const researcher = byRole(s, 'researcher')[0];
  const h = holder(s);
  assert.equal(act(s, researcher, 'research', { targetId: h.id }, 900).ok, true);
  advanceRound(s, 2000);
  assert.equal(s.research.progress, 1, 'solo researcher made progress on the antibody holder');
});

test('action validation: roles, dead actors, per-round limits, self-targeting, once-per-game limits', () => {
  const s = setup(10);
  const [t1, t2] = byRole(s, 'terrorist');
  const researcher = byRole(s, 'researcher')[0];
  const journalist = byRole(s, 'journalist')[0];
  const officer = byRole(s, 'officer')[0];
  const citizen = byRole(s, 'citizen')[0];

  // Safe targets: ordinary citizens + fanatic (killing them never ends the game early).
  const pool = all(s).filter((p) => p.role === 'citizen' || p.role === 'fanatic').map((p) => p.id);
  const take = () => s.players[pool.shift()];
  const victim = take();

  assert.equal(act(s, citizen, 'use_virus', { targetId: victim.id }).ok, false);
  assert.equal(act(s, citizen, 'shoot', { targetId: victim.id }).ok, false);
  assert.equal(act(s, citizen, 'investigate', { targetId: victim.id }).ok, false);
  assert.equal(act(s, citizen, 'research', { targetId: victim.id }).ok, false);
  assert.equal(act(s, citizen, 'use_bullet', { targetId: victim.id }).ok, false);

  // Journalist: once per round, not self, never learns antibody status.
  const h = holder(s);
  assert.equal(act(s, journalist, 'investigate', { targetId: journalist.id }, 800).ok, false);
  assert.equal(act(s, journalist, 'investigate', { targetId: h.id }, 800).ok, true);
  assert.equal(act(s, journalist, 'investigate', { targetId: victim.id }, 800).ok, false);
  const jv = playerView(s, journalist.id, { phase: 'playing', now: 800 });
  const inv = jv.notices.filter((n) => n.type === 'investigation_result').at(-1);
  assert.equal(inv.role, 'citizen');
  assert.equal('antibody' in inv, false);
  assert.equal(JSON.stringify(inv).includes('antibody'), false);

  // Officer: shoot self not allowed; one shot per round, resets next round.
  assert.equal(act(s, officer, 'shoot', { targetId: officer.id }).ok, false);
  assert.equal(act(s, officer, 'shoot', { targetId: victim.id }).ok, true);
  assert.equal(victim.alive, false);
  const someoneElse = all(s).find((p) => p.alive && p.role !== 'officer');
  assert.equal(act(s, officer, 'shoot', { targetId: someoneElse.id }).ok, false, 'one shot per round');
  advanceRound(s, 2000);
  const target2 = take();
  assert.equal(act(s, officer, 'shoot', { targetId: target2.id }, 2500).ok, true, 'resets next round');

  // Dead players cannot act.
  assert.equal(act(s, victim, 'test').ok, false);

  // Test: once per game.
  const p = all(s).find((x) => x.alive && x.role === 'researcher');
  assert.equal(act(s, p, 'test', {}, 2700).ok, true);
  assert.equal(act(s, p, 'test', {}, 2700).ok, false);

  // Virus only once (shared).
  const someTarget = all(s).find((x) => x.alive && x.id !== t1.id);
  assert.equal(act(s, t1, 'use_virus', { targetId: someTarget.id }, 2800).ok, true);
  assert.equal(act(s, t2, 'use_virus', { targetId: h.id }, 2800).ok, false);

  // Individual bullets: each Terrorist has one; they still need living targets.
  const bt = take();
  assert.equal(act(s, t1, 'use_bullet', { targetId: bt.id }, 2900).ok, true);
  assert.equal(act(s, t1, 'use_bullet', { targetId: bt.id }, 2900).ok, false);
  // The remaining pool player (the antibody holder) is alive; use them as the second bullet target.
  const remaining = all(s).find((x) => x.alive && x.role === 'citizen') || all(s).find((x) => x.alive && x.role !== 'terrorist');
  if (remaining) {
    const bt2 = remaining;
    assert.equal(act(s, t2, 'use_bullet', { targetId: bt2.id }, 2900).ok, true);
    assert.equal(act(s, t2, 'use_bullet', { targetId: bt2.id }, 2900).ok, false);
  }
});

test('terrorists and researchers see their partner; nobody else sees teammates', () => {
  const s = setup(10);
  const [t1, t2] = byRole(s, 'terrorist');
  const [r1, r2] = byRole(s, 'researcher');
  const jv1 = playerView(s, t1.id, { phase: 'playing', now: 1000 });
  assert.deepEqual(jv1.teammates.map((x) => x.id), [t2.id]);
  assert.equal(jv1.teammates[0].bulletAvailable, true);
  const rv1 = playerView(s, r1.id, { phase: 'playing', now: 1000 });
  assert.deepEqual(rv1.teammates.map((x) => x.id), [r2.id]);
  for (const role of ['citizen', 'journalist', 'officer', 'fanatic']) {
    const p = byRole(s, role)[0];
    if (!p) continue;
    const v = playerView(s, p.id, { phase: 'playing', now: 1000 });
    assert.deepEqual(v.teammates, []);
  }
});

test('views redact secrets (TV view and other players)', () => {
  const s = setup(10);
  const h = holder(s);
  seedByNumber(s, 1);
  const pub = publicView(s, { phase: 'playing' });
  const pubJson = JSON.stringify(pub);
  assert.equal(pubJson.includes('"antibody"'), false);
  assert.equal(pubJson.includes('"infected"'), false);
  assert.equal(pubJson.includes('"attempts"'), false);
  assert.equal(pub.players.every((p) => p.alive), true);
  assert.ok(pub.players.every((p) => p.role === null), 'no roles revealed while everyone is alive');
  // Before round 2, infected count is not announced
  assert.equal(pub.current.infectedCount, null);

  // Non-teammate views must not reveal other living players' roles
  const journalist = byRole(s, 'journalist')[0];
  const jv = playerView(s, journalist.id, { phase: 'playing', now: 1000 });
  assert.ok(jv.players.filter((p) => p.alive).every((p) => p.role === null));
  assert.equal(JSON.stringify(jv).includes('"antibody"'), false);
  assert.equal(JSON.stringify(jv).includes('"role":"terrorist"'), false);
  // not holding someone else's notices
  assert.ok(jv.notices.every((n) => !('to' in n)));
  const youKeys = Object.keys(jv.you);
  assert.equal(youKeys.includes('antibody'), false);
  assert.equal(youKeys.includes('role'), true);
  assert.equal(jv.you.role, 'journalist');

  // A terrorist's own view never says "antibody" either
  const t = byRole(s, 'terrorist')[0];
  const tv = playerView(s, t.id, { phase: 'playing', now: 1000 });
  assert.equal(JSON.stringify(tv).includes('"antibody"'), false);

  // Dead players' roles appear in views, without antibody info
  const officer = actorOfRole(s, 'officer');
  act(s, officer, 'shoot', { targetId: h.id }, 1200);
  const pub2 = publicView(s, { phase: 'playing' });
  const deadRow = pub2.players.find((p) => p.id === h.id);
  assert.equal(deadRow.alive, false);
  assert.equal(deadRow.role, 'citizen');
  assert.equal('antibody' in deadRow, false);

  // Result (after game over) DOES reveal antibodies and full roles
  advanceRound(s, 2000);
  assert.equal(s.ended, false);
  // End the game: shoot both terrorists
  const terrorist2 = byRole(s, 'terrorist').find((p) => p.alive);
  const terrorist1 = byRole(s, 'terrorist').find((p) => p.alive);
  for (const tt of byRole(s, 'terrorist')) {
    const v = playerView(s, tt.id, { phase: 'playing', now: 2000 });
    assert.equal(JSON.stringify(v).includes('"antibody"'), false);
  }
  const res = computeResult(s, { winner: 'citizens', reason: 'cure', round: 3 });
  assert.ok(res.players.some((p) => p.antibody === true));
  assert.equal(res.players.find((p) => p.antibody).role, 'citizen');
});

test('dealing-phase view hides everything until the player draws', () => {
  const s = createGame({ players: makePlayers(10), options: {}, now: 1 });
  const p = all(s)[0];
  const before = playerView(s, p.id, { phase: 'dealing', drawn: false, drawnCount: 0, totalPlayers: 10 });
  assert.equal(before.drawn, false);
  assert.equal(before.you, null);
  assert.equal(before.teammates.length, 0);
  // role counts are public info (like the show's rule sheet); only the player's own secret stays hidden
  assert.ok(before.roleTable.terrorist >= 2);
  assert.equal(JSON.stringify(before).includes('"antibody"'), false);
  const after = playerView(s, p.id, { phase: 'dealing', drawn: true, drawnCount: 1, totalPlayers: 10 });
  assert.equal(after.drawn, true);
  assert.equal(after.you.number, p.number);
  assert.equal(after.you.role, p.role);
});

test('timer: pause, resume, expiry → waits for host startRound; host endRound', () => {
  const s = createGame({ players: makePlayers(10), options: { roundMinutes: 1 }, now: 0 });
  beginRound1(s, 10000);
  assert.equal(s.timer.endsAt, 10000 + 60_000);
  onTimer(s, 69_999);
  assert.equal(s.round, 1);
  // pause
  assert.equal(handleHostAction(s, { type: 'pause' }, 40_000).ok, true);
  assert.equal(s.timer.paused, true);
  assert.equal(s.timer.remainingMs, 30_000);
  assert.equal(s.timer.endsAt, null);
  onTimer(s, 999_999);
  assert.equal(s.round, 1, 'paused timer does not advance');
  assert.equal(handleHostAction(s, { type: 'resume' }, 100_000).ok, true);
  assert.equal(s.timer.endsAt, 130_000);
  onTimer(s, 129_999);
  assert.equal(s.round, 1);
  onTimer(s, 130_000);
  // The round resolves, but the next round waits for the host.
  assert.equal(s.round, 2);
  assert.equal(s.awaitingNextRound, true);
  assert.equal(s.awaitingRound, 2);
  assert.equal(s.timer.endsAt, null);
  assert.equal(s.events.at(-1).type, 'round_ended');
  assert.equal(s.ended, false);
  const pub = publicView(s, { phase: 'playing', now: 130_000 });
  assert.equal(pub.awaitingNextRound, true);
  assert.equal(pub.nextRound, 2);
  const anyAlive = all(s).find((p) => p.alive);
  const pvWait = playerView(s, anyAlive.id, { phase: 'playing', now: 130_000 });
  assert.equal(pvWait.awaitingNextRound, true);
  assert.equal(pvWait.nextRound, 2);
  assert.equal(pvWait.you.canAct, false, 'phone actions are locked between rounds');
  assert.equal(handleAction(s, anyAlive.id, { type: 'test' }, 131_000).ok, false, 'no actions while waiting for host');
  assert.equal(handleHostAction(s, { type: 'endRound' }, 131_000).ok, false);
  assert.equal(handleHostAction(s, { type: 'pause' }, 131_000).ok, false);
  // Host presses Start round
  assert.equal(handleHostAction(s, { type: 'startRound' }, 140_000).ok, true);
  assert.equal(s.awaitingNextRound, false);
  assert.equal(s.round, 2);
  assert.equal(s.timer.endsAt, 140_000 + 60_000);
  assert.equal(s.events.at(-1).type, 'round_started');
  assert.equal(s.events.at(-1).round, 2);
  // Host ends round early → resolves into the break again
  assert.equal(handleHostAction(s, { type: 'endRound' }, 145_000).ok, true);
  assert.equal(s.round, 3);
  assert.equal(s.awaitingNextRound, true);
  assert.equal(s.timer.endsAt, null);
  assert.equal(handleHostAction(s, { type: 'startRound' }, 150_000).ok, true);
  assert.equal(s.awaitingNextRound, false);
  assert.equal(s.round, 3);
  assert.equal(s.timer.endsAt, 150_000 + 60_000);
  assert.equal(s.events.at(-1).type, 'round_started');
  assert.equal(s.events.at(-1).round, 3);
});

test('round_ended announcement carries cure status, virus deaths and infected count', () => {
  const s = setup(10);
  seedByNumber(s, 5);
  advanceRound(s, 2000);
  const ev = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 1);
  assert.equal(ev.nextRound, 2);
  assert.equal(ev.infectedCount, 1);
  assert.equal(typeof ev.cureProgress, 'number');
  assert.ok(Array.isArray(ev.virusDeaths));
  advanceRound(s, 3000);
  const ev3 = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev3.round, 2);
  assert.equal(ev3.virusDeaths.length, 1);
  assert.deepEqual(Object.keys(ev3.virusDeaths[0]).sort(), ['name', 'number', 'playerId', 'role']);
});

test('wave terminates cleanly once all numbers are infected (no double infection)', () => {
  const s = setup(8);
  for (const p of all(s)) { p.role = 'citizen'; p.team = 'citizen'; p.antibody = false; }
  Object.assign(atNumber(s, 1), { role: 'terrorist', team: 'terrorist' });
  Object.assign(atNumber(s, 2), { role: 'terrorist', team: 'terrorist' });
  atNumber(s, 8).antibody = true;
  seedByNumber(s, 4);
  for (let i = 0; i < 5; i++) advanceRound(s, 2000 + i * 1000);
  assert.equal(s.round, 6);
  assert.equal(s.virus.stoppedCW, true);
  assert.equal(s.virus.stoppedCCW, true);
  // Everyone except the antibody holder was infected exactly once and died on schedule.
  assert.equal(atNumber(s, 8).alive, true);
  assert.equal(atNumber(s, 8).infected, false);
});

test('every role name is mapped', () => {
  for (const role of ['terrorist', 'citizen', 'researcher', 'journalist', 'officer', 'fanatic']) {
    assert.ok(ROLE_NAMES[role]);
  }
});

test('sealed role guesses: one per game, validation, privacy, and end-of-game scoring', () => {
  const s = setup(10);
  const [t1, t2] = byRole(s, 'terrorist');
  const [r1, r2] = byRole(s, 'researcher');
  const officer = actorOfRole(s, 'officer');
  const h = holder(s);
  const citizens = byRole(s, 'citizen');
  const citizen = citizens.find((c) => c.id !== h.id);
  const c2 = citizens.find((c) => c.id !== h.id && c.id !== citizen.id);

  // Round 1 validation
  assert.equal(act(s, t1, 'guess', { targetId: t1.id, role: 'citizen' }).ok, false, 'cannot guess self');
  assert.equal(act(s, t1, 'guess', { targetId: t2.id, role: 'terrorist' }).ok, false, 'cannot guess partner');
  assert.equal(act(s, r1, 'guess', { targetId: r2.id, role: 'researcher' }).ok, false, 'cannot guess research partner');
  assert.equal(act(s, r1, 'guess', { targetId: t1.id, role: 'nonsense' }).ok, false, 'invalid character');
  assert.equal(act(s, r1, 'guess', { targetId: t1.id }).ok, false, 'role required');

  // Wrong guess by the officer: he thinks r1 (a Researcher) is a Terrorist.
  assert.equal(act(s, officer, 'guess', { targetId: r1.id, role: 'terrorist' }).ok, true);
  assert.equal(act(s, officer, 'guess', { targetId: t1.id, role: 'terrorist' }).ok, false, 'one guess per game');

  // Correct guess by a citizen: t1 is a Terrorist.
  assert.equal(act(s, citizen, 'guess', { targetId: t1.id, role: 'terrorist' }).ok, true);
  assert.equal(act(s, citizen, 'guess', { targetId: r1.id, role: 'officer' }).ok, false, 'only one ever');

  // Correct guess by r1 on the antibody holder: the character is Ordinary Citizen (antibodies don't matter).
  assert.equal(act(s, r1, 'guess', { targetId: h.id, role: 'citizen' }).ok, true);

  // Notice + view only for the guesser; the target is never told, and nothing leaks publicly.
  const cv = playerView(s, citizen.id, { phase: 'playing', now: 1000 });
  const gn = cv.notices.filter((n) => n.type === 'guess_submitted');
  assert.equal(gn.length, 1);
  assert.equal(gn[0].targetId, t1.id);
  assert.equal(gn[0].role, 'terrorist');
  assert.equal(cv.you.guessUsed, true);
  assert.equal(cv.you.guessAvailable, false);
  assert.deepEqual(
    { targetId: cv.you.guess.targetId, role: cv.you.guess.role, round: cv.you.guess.round },
    { targetId: t1.id, role: 'terrorist', round: 1 },
  );
  const tv1 = playerView(s, t1.id, { phase: 'playing', now: 1000 });
  assert.equal(tv1.notices.some((n) => n.type === 'guess_submitted'), false);
  assert.equal(tv1.you.guessUsed, false);
  assert.equal(tv1.you.guess, null);
  assert.equal(tv1.you.guessAvailable, true);
  assert.equal(JSON.stringify(tv1).includes('guess_submitted'), false);
  assert.equal(JSON.stringify(tv1).includes('"guesses"'), false);
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(JSON.stringify(pub).includes('guess_submitted'), false);
  assert.equal(JSON.stringify(pub).includes('"guesses"'), false);
  assert.equal(JSON.stringify(pub).includes('guesser'), false);
  // Public TV hints name only the guessed player (never the guesser or the role).
  const pubHints = pub.events.filter((e) => e.type === 'role_guess');
  assert.equal(pubHints.length, 3, 'one role_guess hint per sealed guess');
  assert.ok(pubHints.some((e) => e.targetId === t1.id && e.targetName === t1.name && e.targetNumber === t1.number));
  assert.ok(pubHints.every((e) => !('role' in e) && !('guesserId' in e) && !('guesserName' in e)));

  // A dead target cannot be guessed; a dead player cannot guess.
  assert.equal(act(s, officer, 'shoot', { targetId: c2.id }, 1500).ok, true);
  const fanatic = byRole(s, 'fanatic')[0];
  assert.equal(act(s, fanatic, 'guess', { targetId: c2.id, role: 'citizen' }, 1500).ok, false, 'dead target rejected');
  // Kill the officer (who already sealed a wrong guess) — his guess still resolves at game end.
  const tshooter = t1.bulletUsed === false ? t1 : t2;
  assert.equal(act(s, tshooter, 'use_bullet', { targetId: officer.id }, 1600).ok, true);
  assert.equal(officer.alive, false);
  assert.equal(act(s, officer, 'guess', { targetId: h.id, role: 'citizen' }, 1700).ok, false, 'dead players cannot act');

  // Resolve scoring as if Citizens win in round 2 (no cure).
  const res = computeResult(s, { winner: 'citizens', reason: 'terrorists_dead', round: 2 });
  const pts = res.points;
  // Guesser adjustments + Secret Keeper bonus (everyone except t1 and h was correctly guessed 0 times → +3)
  assert.equal(pts[citizen.id], 1 + 1 + 2 + 3, 'alive citizen: base + survival + correct guess + Secret Keeper');
  assert.equal(pts[t1.id], 0 - 1, 'Terrorist targeted by a correct guess: team lost 0 − 1, and no Secret Keeper bonus');
  assert.equal(pts[r1.id], 1 + 2 + 3, 'Researcher: base + correct guess + Secret Keeper (no cure)');
  assert.equal(pts[h.id], 1 + 1 - 1, 'alive ordinary citizen: base + survival − 1 for being guessed; no Secret Keeper bonus');
  assert.equal(pts[officer.id], -1 + 3, 'dead neutral: wrong guess costs 1, but unguessed → Secret Keeper +3');
  // Result guesses summary
  assert.equal(res.guesses.length, 3);
  const byGuesser = Object.fromEntries(res.guesses.map((g) => [g.guesserId, g]));
  assert.equal(byGuesser[citizen.id].correct, true);
  assert.equal(byGuesser[citizen.id].deltaGuesser, 2);
  assert.equal(byGuesser[citizen.id].deltaTarget, -1);
  assert.equal(byGuesser[citizen.id].role, 'terrorist');
  assert.equal(byGuesser[officer.id].correct, false);
  assert.equal(byGuesser[officer.id].deltaGuesser, -1);
  assert.equal(byGuesser[officer.id].deltaTarget, 0);
  assert.equal(byGuesser[r1.id].correct, true);
  assert.equal(byGuesser[r1.id].targetId, h.id);
  // Breakdown records the negative adjustments
  assert.ok(res.breakdown[h.id].some((b) => b.value === -1 && /guessed/i.test(b.label)));
  assert.ok(res.breakdown[officer.id].some((b) => b.value === -1 && /wrong/i.test(b.label)));
  assert.ok(res.breakdown[citizen.id].some((b) => b.value === 2));
  // Dead guesser's sealed guess is still included in the result
  assert.ok(res.guesses.some((g) => g.guesserId === officer.id));
  // Secret Keeper summary
  assert.equal(res.secretBonus.points, 3);
  assert.equal(res.secretBonus.minCorrectGuesses, 0);
  assert.equal(res.secretBonus.recipients.length, 8, 'everyone except the two correctly guessed players');
  assert.ok(!res.secretBonus.recipients.includes(t1.id));
  assert.ok(!res.secretBonus.recipients.includes(h.id));
  assert.equal(res.secretBonus.correctGuessesAgainst[t1.id], 1);
  assert.equal(res.secretBonus.correctGuessesAgainst[h.id], 1);
  assert.equal(res.secretBonus.correctGuessesAgainst[citizen.id], 0);
  assert.ok(res.breakdown[citizen.id].some((b) => /Secret Keeper/.test(b.label) && b.value === 3));
});

test('Secret Keeper bonus: least-guessed players win +3; ties share it', () => {
  // 1) Nobody guessed → everyone is tied at 0 → everyone +3
  {
    const s = setup(10);
    const res = computeResult(s, { winner: 'citizens', reason: 'cure', round: 2 });
    assert.equal(res.secretBonus.minCorrectGuesses, 0);
    assert.equal(res.secretBonus.recipients.length, 10);
    for (const p of Object.values(s.players)) assert.equal(res.points[p.id] >= 3, true);
  }
  // 2) Everyone guessed correctly exactly once → minimum is 1 → everyone still gets +3
  {
    const s = setup(10);
    const allP = all(s);
    s.guesses = allP.map((p, i) => ({
      guesserId: p.id,
      targetId: allP[(i + 1) % allP.length].id,
      role: allP[(i + 1) % allP.length].role,
      round: 1,
      ts: 1000,
    }));
    const res = computeResult(s, { winner: 'terrorists', reason: 'terrorists_win', round: 3 });
    assert.equal(res.secretBonus.minCorrectGuesses, 1);
    assert.equal(res.secretBonus.recipients.length, 10);
    assert.ok(res.guesses.every((g) => g.correct === true));
  }
  // 3) One player is correctly guessed; the other nine share the minimum (0) → nine bonuses, one without
  {
    const s = setup(10);
    const allP = all(s);
    const target = allP[0];
    const guesser = allP.find((p) => p.id !== target.id && p.role !== target.role);
    s.guesses = [{ guesserId: guesser.id, targetId: target.id, role: target.role, round: 1, ts: 1000 }];
    const res = computeResult(s, { winner: 'citizens', reason: 'cure', round: 2 });
    assert.equal(res.secretBonus.minCorrectGuesses, 0);
    assert.equal(res.secretBonus.recipients.length, 9);
    assert.ok(!res.secretBonus.recipients.includes(target.id));
    assert.ok(res.secretBonus.recipients.includes(guesser.id));
    assert.ok(res.breakdown[target.id].every((b) => !/Secret Keeper/.test(b.label)));
  }
});

test('8-player game: Fanatic cannot be guessed; guesses cannot target teammates', () => {
  const s = setup(8);
  assert.equal(byRole(s, 'fanatic').length, 0);
  const citizen = byRole(s, 'citizen')[0];
  const someone = all(s).find((p) => p.id !== citizen.id && p.role !== 'citizen');
  assert.equal(act(s, citizen, 'guess', { targetId: someone.id, role: 'fanatic' }).ok, false, 'no Fanatic in an 8-player game');
  const [t1, t2] = byRole(s, 'terrorist');
  assert.equal(act(s, t1, 'guess', { targetId: t2.id, role: 'terrorist' }).ok, false);
  // Valid role on a valid target works
  assert.equal(act(s, citizen, 'guess', { targetId: t1.id, role: 'terrorist' }).ok, true);
});

test('describePlayerAction produces privileged action-log lines (kills, investigate, research, test, guess)', () => {
  const s = setup(10);
  const [t1, t2] = byRole(s, 'terrorist');
  const j = actorOfRole(s, 'journalist');
  const o = actorOfRole(s, 'officer');
  const r = actorOfRole(s, 'researcher');
  const c = all(s).find((p) => p.role === 'citizen');

  // Virus release
  assert.equal(act(s, t1, 'use_virus', { targetId: c.id }).ok, true);
  let d = describePlayerAction(s, t1.id, { type: 'use_virus', targetId: c.id });
  assert.equal(d.kind, 'virus');
  assert.equal(d.actorRoleLabel, 'Terrorist');
  assert.equal(d.text, `released the virus on #${c.number} ${c.name}`);

  // Journalist investigation reveals the target's true role in the log
  assert.equal(act(s, j, 'investigate', { targetId: t1.id }).ok, true);
  d = describePlayerAction(s, j.id, { type: 'investigate', targetId: t1.id });
  assert.equal(d.kind, 'investigate');
  assert.equal(d.actorRoleLabel, 'Journalist');
  assert.equal(d.text, `investigated #${t1.number} ${t1.name} — found Terrorist`);

  // Officer kill
  assert.equal(act(s, o, 'shoot', { targetId: t2.id }).ok, true);
  d = describePlayerAction(s, o.id, { type: 'shoot', targetId: t2.id });
  assert.equal(d.kind, 'kill');
  assert.equal(d.actorRoleLabel, 'Officer');
  assert.equal(d.text, `shot #${t2.number} ${t2.name} — eliminated (Terrorist)`);

  // Researcher cure attempt
  assert.equal(act(s, r, 'research', { targetId: c.id }).ok, true);
  d = describePlayerAction(s, r.id, { type: 'research', targetId: c.id });
  assert.equal(d.kind, 'cure');
  assert.equal(d.text, `ran a cure research test on #${c.number} ${c.name}`);

  // Self-test outcome (c was seeded with the virus → positive)
  assert.equal(act(s, c, 'test').ok, true);
  d = describePlayerAction(s, c.id, { type: 'test' });
  assert.equal(d.kind, 'test');
  assert.equal(d.text, 'used a test on themselves — positive');

  // Sealed role guess
  const other = all(s).find((p) => p.alive && p.id !== c.id);
  assert.equal(act(s, c, 'guess', { targetId: other.id, role: 'citizen' }).ok, true);
  d = describePlayerAction(s, c.id, { type: 'guess', targetId: other.id, role: 'citizen' });
  assert.equal(d.kind, 'guess');
  assert.equal(d.text, `sealed a role guess: #${other.number} ${other.name} is Ordinary Citizen`);
  assert.equal(describePlayerAction(s, 'nope', { type: 'test' }), null);
});

test('antidote outcome: self-antidote in the infection round cures and stops the wave in that direction', () => {
  const s = setup(10);
  const N = 10;
  const t = byRole(s, 'terrorist')[0];
  const prevNum = t.number === 1 ? N : t.number - 1; // CW spread from prevNum infects t.number
  const seedTarget = atNumber(s, prevNum);
  assert.notEqual(seedTarget.id, t.id);
  const seeder = byRole(s, 'terrorist').find((p) => p.id !== seedTarget.id) || t;
  const vr = handleAction(s, seeder.id, { type: 'use_virus', targetId: seedTarget.id }, 1100);
  assert.equal(vr.ok, true, vr.error);
  advanceRound(s, 2000); // round 2: wave reaches the terrorist
  assert.equal(t.infected, true, 'terrorist got infected by the wave');
  assert.equal(t.infectedRound, s.round);
  const ad = handleAction(s, t.id, { type: 'use_antidote', targetId: t.id }, 2100);
  assert.equal(ad.ok, true, ad.error);
  assert.equal(ad.antidote.wasInfected, true);
  assert.equal(ad.antidote.stopped.length, 1, 'stopped the wave in exactly the infected direction');
  assert.equal(t.infected, false);
  const d = describePlayerAction(s, t.id, { type: 'use_antidote', targetId: t.id }, ad);
  assert.equal(d.kind, 'antidote');
  assert.equal(d.actorRoleLabel, 'Terrorist');
  assert.match(d.text, /cured; virus stopped in that direction/);
  const stoppedDir = ad.antidote.stopped[0];
  const nextBeyond = stoppedDir === 'CW' ? (t.number % N) + 1 : (((t.number - 2 + N) % N) + 1);
  const beyond = atNumber(s, nextBeyond);
  advanceRound(s, 3000);
  assert.equal(beyond.infected, false, 'virus must not spread in the antidote-stopped direction');
  advanceRound(s, 4000);
  assert.equal(t.alive, true, 'cured terrorist does not die from the virus');
});

test('antidote on a healthy player is wasted and the privileged log says so', () => {
  const s = setup(10);
  const [t1] = byRole(s, 'terrorist');
  const target = all(s).find((p) => p.alive && p.id !== t1.id && !p.infected);
  const res = handleAction(s, t1.id, { type: 'use_antidote', targetId: target.id }, 1500);
  assert.equal(res.ok, true, res.error);
  assert.equal(res.antidote.wasInfected, false);
  assert.deepEqual(res.antidote.stopped, []);
  const d = describePlayerAction(s, t1.id, { type: 'use_antidote', targetId: target.id }, res);
  assert.match(d.text, /gave an antidote to .* — no effect \(not infected\)/);
  assert.equal(handleAction(s, t1.id, { type: 'use_antidote', targetId: target.id }, 1600).ok, false, 'antidote is spent');
});

test('antidote given after the infection round cures but does not stop the wave (privileged log)', () => {
  const s = setup(10);
  seedByNumber(s, 10);
  advanceRound(s, 2000); // round 2: #9 and #1 infected
  advanceRound(s, 3000); // round 3: wave moves on
  const t = actorOfRole(s, 'terrorist');
  const target = atNumber(s, 9);
  if (target.id !== t.id) {
    const res = handleAction(s, t.id, { type: 'use_antidote', targetId: target.id }, 3100);
    assert.equal(res.ok, true, res.error);
    assert.equal(res.antidote.wasInfected, true);
    assert.deepEqual(res.antidote.stopped, []);
    const d = describePlayerAction(s, t.id, { type: 'use_antidote', targetId: target.id }, res);
    assert.match(d.text, /cured \(infected earlier; wave already passed\)/);
    advanceRound(s, 4000);
    assert.equal(target.alive, true, 'cured target survives');
    assert.equal(atNumber(s, 7).infected, true, 'wave continues past the cured target');
  }
});

test('self-test is once per game and stays spent across rounds', () => {
  const s = setup(10);
  const p = all(s)[0];
  assert.equal(handleAction(s, p.id, { type: 'test' }, 1200).ok, true);
  assert.equal(handleAction(s, p.id, { type: 'test' }, 1200).ok, false);
  advanceRound(s, 2000);
  assert.equal(handleAction(s, p.id, { type: 'test' }, 2100).ok, false);
  assert.equal(playerView(s, p.id, { phase: 'playing', now: 2100 }).you.testAvailable, false);
});

test('bot: terrorist antidote is only proposed after a positive self-test (never wasted while healthy)', () => {
  const s = setup(10);
  const t = byRole(s, 'terrorist')[0];
  let view = playerView(s, t.id, { phase: 'playing', now: 1100 });
  let cand = virusBot.actions(view, { round: s.round, rng: () => 0.99 });
  assert.equal(cand.some((a) => a.type === 'use_antidote'), false, 'healthy terrorist does not waste the antidote');

  // Seed a neighbour so the wave infects the terrorist in round 2, then test positive.
  const N = 10;
  const prevNum = t.number === 1 ? N : t.number - 1;
  const seedTarget = atNumber(s, prevNum);
  const seeder = byRole(s, 'terrorist').find((p) => p.id !== seedTarget.id) || t;
  assert.equal(handleAction(s, seeder.id, { type: 'use_virus', targetId: seedTarget.id }, 1200).ok, true);
  advanceRound(s, 2000);
  assert.equal(t.infected, true);
  assert.equal(handleAction(s, t.id, { type: 'test' }, 2100).ok, true);
  view = playerView(s, t.id, { phase: 'playing', now: 2200 });
  assert.equal(view.notices.some((n) => n.type === 'test_result' && n.positive), true);
  cand = virusBot.actions(view, { round: s.round, rng: () => 0.99 });
  const a0 = Array.isArray(cand) ? cand[0] : cand;
  assert.equal(a0.type, 'use_antidote');
  assert.equal(a0.targetId, t.id);
});

test('round results report the infected count of the just-concluded round (round 1 = 1, round 2 = 3)', () => {
  const s = setup(10);
  seedByNumber(s, 5); // virus released in round 1 → only patient zero during round 1
  advanceRound(s, 2000);
  let ev = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 1);
  assert.equal(ev.infectedCount, 1, 'only patient zero at the end of round 1');
  assert.equal(s.lastInfectedCount, 1);
  advanceRound(s, 3000);
  ev = s.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 2);
  assert.equal(ev.infectedCount, 3, 'patient zero + two neighbours at the end of round 2');
  assert.equal(s.lastInfectedCount, 3);

  // Seeding later (round 2): round 1 = 0, round 2 = 1, round 3 = 3.
  const s2 = setup(10);
  advanceRound(s2, 2000);
  ev = s2.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 1);
  assert.equal(ev.infectedCount, 0);
  seedByNumber(s2, 5);
  advanceRound(s2, 3000);
  ev = s2.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 2);
  assert.equal(ev.infectedCount, 1);
  advanceRound(s2, 4000);
  ev = s2.events.filter((e) => e.type === 'round_ended').at(-1);
  assert.equal(ev.round, 3);
  assert.equal(ev.infectedCount, 3);
});

test('host excludePlayer: immediately eliminates, reveals role, applies win checks and scores 0', () => {
  const s = setup(10);
  const citizen = all(s).find((p) => p.role === 'citizen' && !p.antibody);
  assert.equal(excludePlayer(s, citizen.id, 1500).ok, true);
  assert.equal(citizen.alive, false);
  assert.equal(citizen.deathCause, 'excluded');
  assert.equal(citizen.excluded, true);
  const ev = s.events.at(-1);
  assert.equal(ev.type, 'death');
  assert.equal(ev.excluded, true);
  assert.equal(ev.deaths[0].playerId, citizen.id);
  assert.equal(ev.deaths[0].role, 'citizen');
  assert.equal(s.ended, false);
  // Excluding every remaining citizen (incl. holder/researchers/journalist) ends it for Terrorists.
  for (const p of all(s).filter((x) => x.team === 'citizen' && x.alive)) excludePlayer(s, p.id, 1600);
  assert.equal(s.ended, true);
  assert.equal(s.result.winner, 'terrorists');
  assert.equal(s.result.reason, 'citizens_dead');
  assert.equal(s.result.points[citizen.id], 0, 'excluded players score 0');
  assert.equal(s.result.players.find((p) => p.id === citizen.id).points, 0);

  const s2 = setup(10);
  const [t1, t2] = byRole(s2, 'terrorist');
  excludePlayer(s2, t1.id, 1700);
  assert.equal(s2.ended, false);
  excludePlayer(s2, t2.id, 1710);
  assert.equal(s2.ended, true);
  assert.equal(s2.result.winner, 'citizens');
  assert.equal(s2.result.reason, 'terrorists_dead');
  assert.equal(s2.result.points[t1.id], 0);
});

// ---------------------------------------------------------------------------
// result.win — structured "how the win happened" explanation for the verdict screens
// ---------------------------------------------------------------------------

test('result.win (cure): lists the two successful researcher missions, antibody holder and living terrorists', () => {
  const s = setup(10);
  const h = holder(s);
  const [r1, r2] = byRole(s, 'researcher');
  const nonHolder = all(s).find((p) => !p.antibody && p.alive && p.id !== r1.id);
  assert.equal(act(s, r1, 'research', { targetId: nonHolder.id }, 1500).ok, true);
  advanceRound(s, 2000); // R2: first mission fails
  assert.equal(act(s, r1, 'research', { targetId: h.id }, 2500).ok, true);
  advanceRound(s, 3000); // R3: progress 1
  assert.equal(act(s, r2, 'research', { targetId: h.id }, 3500).ok, true);
  advanceRound(s, 4000); // R4: cure completes
  assert.equal(s.ended, true);
  const win = s.result.win;
  assert.equal(win.winner, 'citizens');
  assert.equal(win.reason, 'cure');
  assert.equal(win.round, 4);
  assert.equal(win.cure.developed, true);
  assert.equal(win.cure.progress, 2);
  assert.equal(win.cure.completedRound, 4);
  assert.equal(win.cure.failures, 1);
  assert.equal(win.cure.successes.length, 2);
  assert.deepEqual(win.cure.successes.map((m) => m.round), [2, 3]);
  for (const m of win.cure.successes) {
    assert.equal(m.targetId, h.id);
    assert.equal(m.targetNumber, h.number);
    assert.equal(m.targetName, h.name);
    assert.ok([r1.id, r2.id].includes(m.byId));
    assert.ok(m.byName);
  }
  assert.deepEqual(win.cure.researchers.map((p) => p.id).sort(), [r1.id, r2.id].sort());
  assert.equal(win.cure.antibodyHolder.id, h.id);
  assert.equal(win.cure.antibodyHolder.alive, true);
  assert.equal(win.terrorists.alive.length, 2);
  assert.equal(win.terrorists.dead.length, 0);
  assert.ok(win.citizens.aliveCount > 0);
  // Publicly exposed at game end via the normal result payloads
  assert.equal(publicView(s, { phase: 'playing' }).result.win.reason, 'cure');
  assert.equal(playerView(s, r1.id, { phase: 'playing' }).result.win.cure.successes.length, 2);
});

test('result.win (terrorists_dead): each dead Terrorist carries round, cause and officer flag', () => {
  const s = setup(10);
  const officer = actorOfRole(s, 'officer');
  const [t1, t2] = byRole(s, 'terrorist');
  assert.equal(act(s, officer, 'shoot', { targetId: t1.id }, 1500).ok, true);
  advanceRound(s, 2000);
  assert.equal(act(s, officer, 'shoot', { targetId: t2.id }, 2500).ok, true);
  assert.equal(s.ended, true);
  const win = s.result.win;
  assert.equal(win.reason, 'terrorists_dead');
  assert.equal(win.terrorists.alive.length, 0);
  assert.equal(win.terrorists.dead.length, 2);
  const rows = win.terrorists.dead.slice().sort((a, b) => a.round - b.round);
  assert.deepEqual(rows.map((t) => t.id).sort(), [t1.id, t2.id].sort());
  assert.deepEqual(rows.map((t) => t.round), [1, 2]);
  for (const t of rows) {
    assert.equal(t.cause, 'officer');
    assert.equal(t.byOfficer, true);
    assert.ok(t.name && t.number >= 1);
  }
  assert.equal(win.cure.developed, false);
});

test('result.win (citizens_dead): causes of citizen deaths, last round and living Terrorists', () => {
  const s = setup(10);
  const terrorists = byRole(s, 'terrorist');
  const officer = actorOfRole(s, 'officer');
  const targets = all(s).filter((p) => p.team === 'citizen').map((p) => p.id);
  // Two Terrorists use their bullets in round 1.
  assert.equal(act(s, terrorists[0], 'use_bullet', { targetId: targets.shift() }, 2000).ok, true);
  assert.equal(act(s, terrorists[1], 'use_bullet', { targetId: targets.shift() }, 2010).ok, true);
  let tick = 2100;
  while (!s.ended && targets.length) {
    assert.equal(act(s, officer, 'shoot', { targetId: targets.shift() }, (tick += 10)).ok, true);
    if (s.ended) break;
    advanceRound(s, (tick += 1000));
  }
  assert.equal(s.ended, true);
  const win = s.result.win;
  assert.equal(win.reason, 'citizens_dead');
  assert.equal(win.citizens.aliveCount, 0);
  assert.equal(win.citizens.deadCount, win.citizens.total);
  assert.equal(win.citizens.dead.length, win.citizens.total);
  const by = win.citizens.deathsByCause;
  assert.equal(by.terrorist, 2, 'two citizens died from the Terrorists’ bullets');
  assert.equal(by.virus + by.officer + by.terrorist + by.excluded + by.unknown, win.citizens.total);
  assert.equal(win.terrorists.alive.length, 2);
  assert.ok(win.terrorists.alive.every((t) => t.role === 'terrorist'));
  // The last recorded citizen death round is the game end round
  const lastRound = Math.max(...win.citizens.dead.map((p) => p.round || 0));
  assert.equal(lastRound, s.result.round);
});

test('result.win (round_limit): records the 8-player cap and the surviving Terrorists', () => {
  const s = setup(8);
  for (let r = 1; r <= 7; r++) advanceRound(s, 1000 + r * 100);
  assert.equal(s.ended, true);
  assert.equal(s.result.reason, 'round_limit');
  const win = s.result.win;
  assert.equal(win.roundCap, 7);
  assert.equal(win.winner, 'terrorists');
  assert.equal(win.terrorists.alive.length, 2);
  assert.ok(win.terrorists.alive.every((t) => t.role === 'terrorist'));
  // 9–12 player games have no round cap
  const s10 = setup(10);
  assert.equal(computeResult(s10, { winner: 'citizens', reason: 'terrorists_dead', round: 3 }).win.roundCap, null);
});
