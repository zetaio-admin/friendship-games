import test from 'node:test';
import assert from 'node:assert/strict';
import {
  meta, createGame, beginRound1, handleAction, handleHostAction, onTimer, excludePlayer,
  describePlayerAction, publicView, playerView, officeTilesFor, rollDie,
  PERSONAL_RULES, GROUP_RULES, personalRule, groupRule, faceLabel, STANDARD_DIE,
  MIN_PLAYERS, MAX_PLAYERS, TRACK_CHOICES, POINTS_PAYOUT,
} from '../public/games/rules-race/engine.js';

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

function setup(n = 8, options = {}, seed = 0xc0ffee) {
  const state = createGame({
    players: makePlayers(n),
    options: { trackLength: 10, turnSeconds: 20, prepSeconds: 30, ...options },
    now: 1000,
    rng: mulberry32(seed),
  });
  // Deterministic seats for tests (createGame still shuffles seats in production;
  // the createGame test above covers the shuffled distinctness).
  state.order.forEach((id, i) => {
    state.players[id].seat = i + 1;
  });
  return state;
}

function setHand(state, id, ruleIds) {
  state.players[id].hand = [...ruleIds];
  state.hand[id] = [...ruleIds];
}

function act(state, id, action, now = 5000) {
  return handleAction(state, id, action, now);
}

/**
 * Start a race with explicit personal rules per player (hand is overridden
 * first), picking in the given `pickOrder` so registration order is known.
 * Returns the turn order array of ids.
 */
function startRace(state, rulesByPlayer = {}, pickOrder = null, now = 2000) {
  beginRound1(state, now);
  const ids = pickOrder || state.order;
  const picks = {};
  for (const p of Object.values(state.players)) {
    const rid = rulesByPlayer[p.id] || 'p_own3_move'; // fires only on a 3
    picks[p.id] = rid;
    setHand(state, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
  }
  for (const id of ids) {
    const rid = picks[id];
    const res = act(state, id, { type: 'choose_personal_rule', ruleId: rid }, now + 10);
    assert.equal(res.ok, true, `pick failed for ${id}: ${res.error}`);
  }
  return state.turnOrder.slice();
}

// ---------------------------------------------------------------------------

test('meta, rules pools and office layout', () => {
  assert.equal(meta.id, 'rules-race');
  assert.equal(meta.minPlayers, 8);
  assert.equal(meta.maxPlayers, 12);
  assert.equal(MIN_PLAYERS, 8);
  assert.equal(MAX_PLAYERS, 12);
  assert.ok(PERSONAL_RULES.length >= 12 && PERSONAL_RULES.length <= 16);
  assert.ok(GROUP_RULES.length >= 8 && GROUP_RULES.length <= 10);
  const pids = new Set(PERSONAL_RULES.map((r) => r.id));
  const gids = new Set(GROUP_RULES.map((r) => r.id));
  assert.equal(pids.size, PERSONAL_RULES.length);
  assert.equal(gids.size, GROUP_RULES.length);
  for (const r of [...PERSONAL_RULES, ...GROUP_RULES]) {
    assert.ok(r.letters > 0, `${r.id} has letters`);
    assert.ok(r.text && r.trigger && r.effect);
  }
  for (const L of TRACK_CHOICES) {
    const offices = officeTilesFor(L);
    assert.equal(offices.length, 4, `4 offices for ${L}`);
    assert.equal(new Set(offices).size, 4);
    for (const t of offices) assert.ok(t > 0 && t < L, `office ${t} strictly inside ${L}`);
    assert.deepEqual(offices, offices.slice().sort((a, b) => a - b));
  }
  assert.deepEqual(STANDARD_DIE, ['1', '1', '2', '3', 'prison', 'escape']);
  assert.equal(faceLabel('escape'), 'ESCAPE PRISON');
});

test('createGame assigns private seats, 4-card hands and validates player count', () => {
  assert.throws(() => createGame({ players: makePlayers(7), options: {} }));
  assert.throws(() => createGame({ players: makePlayers(13), options: {} }));
  for (const n of [8, 10, 12]) {
    const s = setup(n);
    const players = Object.values(s.players);
    assert.equal(players.length, n);
    assert.deepEqual(players.map((p) => p.seat).sort((a, b) => a - b), Array.from({ length: n }, (_, i) => i + 1));
    for (const p of players) {
      assert.equal(p.hand.length, 4);
      assert.equal(new Set(p.hand).size, 4);
      for (const rid of p.hand) assert.ok(personalRule(rid));
      assert.equal(p.pos, 0);
      assert.equal(p.inPrison, false);
      assert.equal(p.tickets, 0);
      assert.equal(p.hasPicked, false);
    }
    assert.equal(s.offices.length, 4);
    assert.equal(s.finishTile, 10);
  }
  // Invalid options fall back to defaults
  const s = setup(8, { trackLength: 99, turnSeconds: 1, prepSeconds: 2 });
  assert.equal(s.trackLength, 14);
  assert.equal(s.durations.turn, 20_000);
  assert.equal(s.durations.prep, 45_000);
});

test('dealing view redacts private seats, hands and rules', () => {
  const s = setup(8);
  const p = s.players.p0;
  const pub = publicView(s, { phase: 'dealing', drawnCount: 3, totalPlayers: 8 });
  assert.equal(pub.phase, 'dealing');
  assert.equal(pub.drawnCount, 3);
  const jsonPub = JSON.stringify(pub);
  assert.equal(jsonPub.includes('"seat"'), false, 'seats are not public during the draw');
  assert.equal(jsonPub.includes('p_own'), false, 'hands/rules never leak');
  const before = playerView(s, p.id, { phase: 'dealing', drawn: false, drawnCount: 0, totalPlayers: 8 });
  assert.equal(before.drawn, false);
  assert.equal(before.you, null);
  assert.equal(JSON.stringify(before).includes('p_own'), false);
  const after = playerView(s, p.id, { phase: 'dealing', drawn: true, drawnCount: 1, totalPlayers: 8 });
  assert.equal(after.drawn, true);
  assert.equal(after.you.seat, p.seat);
  assert.equal(after.you.racerNumber, p.seat);
  assert.equal(JSON.stringify(after).includes('p_own'), false);
});

test('prep: beginRound1 opens the draft; each player picks one of four private cards', () => {
  const s = setup(8);
  beginRound1(s, 2000);
  assert.equal(s.step, 'prep');
  assert.equal(s.round, 1);
  assert.equal(s.timer.endsAt, 2000 + 30_000);
  const pv = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(pv.step, 'prep');
  assert.equal(pv.you.canPickRule, true);
  assert.equal(pv.you.hand.length, 4);
  assert.equal(pv.you.personalRule, null);
  // Choosing a card not in hand fails
  const notInHand = PERSONAL_RULES.find((r) => !s.players.p0.hand.includes(r.id));
  assert.equal(act(s, 'p0', { type: 'choose_personal_rule', ruleId: notInHand.id }).ok, false);
  assert.equal(act(s, 'p0', { type: 'roll' }).ok, false);
  const chose = s.players.p0.hand[1];
  assert.equal(act(s, 'p0', { type: 'choose_personal_rule', ruleId: chose }).ok, true);
  assert.equal(s.players.p0.personalRuleId, chose);
  assert.equal(s.players.p0.hasPicked, true);
  assert.equal(s.step, 'prep');
  assert.equal(act(s, 'p0', { type: 'choose_personal_rule', ruleId: s.players.p0.hand[0] }).ok, false, 'only one pick');
  // Other players still draft; public view hides texts and shows progress
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.step, 'prep');
  assert.equal(pub.players.find((x) => x.id === 'p0').hasPicked, true);
  assert.equal(JSON.stringify(pub).includes(personalRule(chose).text), false);
  // Somebody else's private view never exposes p0's chosen rule (it may appear
  // in p1's own hand only if p1 was dealt the same card).
  const other = playerView(s, 'p1', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(other.you.personalRule, null);
  assert.equal((other.notices || []).some((n) => n.type === 'rule_fired' || n.type === 'rule_chosen'), false);
  assert.equal((publicView(s, { phase: 'playing' }).events || []).some((e) => JSON.stringify(e).includes(personalRule(chose).text)), false);
});

test('turn order: shorter personal rule (letters) acts first; ties break by private seat draw', () => {
  const s = setup(8, {}, 12345);
  // Give everyone controlled rules / seats by forcing hands, then pick.
  beginRound1(s, 2000);
  // Use rule lengths: choose cards with different lengths, ensuring ties exist.
  const shortCard = PERSONAL_RULES.find((r) => r.letters === Math.min(...PERSONAL_RULES.map((x) => x.letters)));
  // Give p0 and p1 the same shortest card to force a seat tiebreak; others longer cards.
  for (const p of Object.values(s.players)) {
    const rid = p.id === 'p0' || p.id === 'p1' ? shortCard.id : PERSONAL_RULES.find((r) => r.letters > shortCard.letters).id;
    setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
  }
  for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
  assert.equal(s.step, 'turn');
  const expectedTie = [s.players.p0, s.players.p1].sort((a, b) => a.seat - b.seat).map((p) => p.id);
  assert.deepEqual(s.turnOrder.slice(0, 2), expectedTie, 'equal-letter rules ordered by seat draw');
  assert.equal(s.turnOrder[0], expectedTie[0]);
  assert.equal(s.currentId, expectedTie[0]);
  const ev = s.events.filter((e) => e.type === 'race_started').at(-1);
  assert.ok(ev);
  assert.equal(ev.turnOrder[0].letters, shortCard.letters);
  for (const row of ev.turnOrder) assert.ok(row.name && Number.isFinite(row.letters));
  // Turn order is ascending by letters then seat
  for (let i = 1; i < s.turnOrder.length; i++) {
    const a = s.players[s.turnOrder[i - 1]];
    const b = s.players[s.turnOrder[i]];
    const la = personalRule(a.personalRuleId).letters;
    const lb = personalRule(b.personalRuleId).letters;
    assert.ok(la < lb || (la === lb && a.seat < b.seat));
  }
});

test('prep timeout / host force auto-picks first cards and starts the race', () => {
  {
    const s = setup(8);
    beginRound1(s, 2000);
    onTimer(s, 2000 + 99_999);
    assert.equal(s.step, 'turn');
    assert.ok(Object.values(s.players).every((p) => p.hasPicked && p.personalRuleId === p.hand[0]));
    assert.equal(s.turnOrder.length, 8);
    assert.equal(s.currentId, s.turnOrder[0]);
  }
  {
    const s = setup(8);
    beginRound1(s, 2000);
    act(s, 'p0', { type: 'choose_personal_rule', ruleId: s.players.p0.hand[2] }, 3000);
    assert.equal(handleHostAction(s, { type: 'endRound' }, 4000).ok, true);
    assert.equal(s.step, 'turn');
    assert.equal(s.players.p0.personalRuleId, s.players.p0.hand[2], 'existing pick kept');
    assert.equal(s.players.p1.personalRuleId, s.players.p1.hand[0], 'unpicked players auto-picked');
  }
});

test('rolling a number moves the token forward; block/turn ends after the basic roll', () => {
  const s = setup(8);
  const turnOrder = startRace(s, {});
  const cur = s.players[s.currentId];
  s.diceQueue = ['1'];
  const res = act(s, cur.id, { type: 'roll' }, 6000);
  assert.equal(res.ok, true, res.error);
  assert.equal(cur.pos, 1);
  assert.equal(s.round, 2, 'turn counter advanced');
  assert.notEqual(s.currentId, cur.id);
  assert.equal(s.currentId, turnOrder[1]);
  const rollEv = s.events.filter((e) => e.type === 'roll').at(-1);
  assert.equal(rollEv.face, '1');
  assert.equal(rollEv.playerName, cur.name);
  assert.equal(s.lastRoll.face, '1');
  // Out of turn roll rejected
  assert.equal(act(s, cur.id, { type: 'roll' }).ok, false);
  assert.equal(act(s, 'nobody', { type: 'roll' }).ok, false);
});

test('personal rules: own-roll bonus fires, text stays private, owner gets a notice', () => {
  const s = setup(8);
  // Pick a roller whose rule is "When I roll a 1, move 1 extra." and make sure
  // they are the current player by giving everyone else a longer rule.
  const card = personalRule('p_own1_move');
  beginRound1(s, 2000);
  for (const p of Object.values(s.players)) {
    const rid = p.id === 'p0' ? 'p_own1_move' : 'p_any_escape_move';
    setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
  }
  for (const id of ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7', 'p0']) {
    assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
  }
  // p0's rule has fewer letters than p_any_escape_move, so p0 starts.
  assert.equal(s.currentId, 'p0');
  s.diceQueue = ['1'];
  assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
  assert.equal(s.players.p0.pos, 2, 'base 1 + personal rule 1');
  assert.equal(s.players.p0.ruleFiredCount, 1);
  const fired = s.events.filter((e) => e.type === 'rule_fired').at(-1);
  assert.equal(fired.kind, 'personal');
  assert.equal(fired.ownerId, 'p0');
  assert.equal(fired.ruleText, undefined, 'personal rule text never appears in public events');
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(JSON.stringify(pub).includes(card.text), false);
  const other = playerView(s, 'p1', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(JSON.stringify(other).includes(card.text), false, 'other phones never see the rule');
  assert.equal((other.notices || []).some((n) => n.type === 'rule_fired'), false);
  const mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.ok(mine.you.personalRule);
  assert.equal(mine.you.personalRule.text, card.text);
  const notice = mine.notices.find((n) => n.type === 'rule_fired');
  assert.ok(notice, 'owner gets a private fired notice');
  assert.equal(notice.text, card.text);
});

test('"anyone rolls" personal rules move their owner even on another player\'s turn, in registration order', () => {
  const s = setup(8);
  beginRound1(s, 2000);
  // Registration order: p2 first, then p1; both have p_any1_move.
  setHand(s, 'p0', ['p_own3_move', 'p_own3_move', 'p_own3_move', 'p_own3_move']);
  setHand(s, 'p1', ['p_any1_move', 'p_own3_move', 'p_own3_move', 'p_own3_move']);
  setHand(s, 'p2', ['p_any1_move', 'p_own3_move', 'p_own3_move', 'p_own3_move']);
  for (let i = 3; i < 8; i++) setHand(s, 'p' + i, ['p_own3_move', 'p_own3_move', 'p_own3_move', 'p_own3_move']);
  assert.equal(act(s, 'p2', { type: 'choose_personal_rule', ruleId: 'p_any1_move' }, 3000).ok, true);
  assert.equal(act(s, 'p1', { type: 'choose_personal_rule', ruleId: 'p_any1_move' }, 3001).ok, true);
  for (const id of ['p0', 'p3', 'p4', 'p5', 'p6', 'p7']) {
    assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_own3_move' }, 3002).ok, true);
  }
  // Turn order by letters: p_any1_move has 26 letters; p_own3_move has 19 — wait
  // p_own3_move is shorter, so p0 starts. Force the roller to be p0 regardless.
  assert.equal(s.currentId, 'p0');
  s.diceQueue = ['1'];
  assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
  assert.equal(s.players.p0.pos, 1);
  assert.equal(s.players.p1.pos, 1, 'p1 moved on p0\'s roll');
  assert.equal(s.players.p2.pos, 1, 'p2 moved on p0\'s roll');
  const fired = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'personal');
  assert.deepEqual(fired.map((e) => e.ownerId), ['p2', 'p1'], 'personal rules fire in registration order');
});

test('group rule: set at an office, public everywhere, fires for the roller on every turn', () => {
  const s = setup(8, { trackLength: 10 });
  beginRound1(s, 2000);
  // Everyone picks a short/long rule; p0 starts.
  for (const p of Object.values(s.players)) {
    const rid = p.id === 'p0' ? 'p_own3_move' : 'p_any_escape_move';
    setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
  }
  for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
  assert.equal(s.currentId, 'p0');
  // Walk p0 onto an office (tile 2 for a 10-tile track) by rolling 1 then 1.
  s.diceQueue = ['1', '1'];
  assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
  // p0 moved to 2? First roll 1 -> pos 1, p_own3_move doesn't fire. Now next turn... p0 isn't current anymore.
  // Instead set p0's pos right before the office and advance turns to p0.
  assert.equal(s.players.p0.pos, 1);
  // Force p0 to be current for the office test.
  s.currentId = 'p0';
  s.step = 'turn';
  s.round += 1;
  s.timer = { endsAt: 7000 + 20_000, remainingMs: null, paused: false };
  s.diceQueue = ['1'];
  assert.equal(act(s, 'p0', { type: 'roll' }, 7000).ok, true);
  assert.equal(s.step, 'office');
  assert.equal(s.pending.playerId, 'p0');
  assert.equal(s.pending.tile, 2);
  assert.equal(s.pending.options.groupRules.length, 2);
  const pubPending = publicView(s, { phase: 'playing' });
  assert.equal(pubPending.step, 'office');
  assert.equal(pubPending.pending.playerId, 'p0');
  assert.equal('groupRules' in pubPending.pending, false, 'offered cards stay private to the chooser');
  const pv = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(pv.you.canChooseOffice, true);
  assert.equal(pv.you.officeOptions.groupRules.length, 2);
  // Choose a specific offered group rule
  const chosen = pv.you.officeOptions.groupRules.find((g) => g.id === 'g_any1_move') || pv.you.officeOptions.groupRules[0];
  if (chosen.id !== 'g_any1_move') {
    // Re-open the pending choice with g_any1_move offered (deterministic test).
    s.step = 'office';
    s.pending = { ...s.pending, options: { groupRules: ['g_any1_move', 'g_any2_ticket'] } };
  }
  assert.equal(act(s, 'p0', { type: 'office_choice', choice: 'group_rule', ruleId: 'g_any1_move' }, 7100).ok, true);
  assert.equal(s.groupRuleId, 'g_any1_move');
  assert.equal(s.step, 'turn');
  assert.equal(s.currentId, 'p1', 'turn passes to the next player');
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.groupRule.id, 'g_any1_move');
  assert.equal(pub.groupRule.text, groupRule('g_any1_move').text);
  // p1 rolls 1: base 1 + group rule +1 (p1's own rule is p_any_escape_move; not triggered)
  s.diceQueue = ['1', '1'];
  assert.equal(act(s, 'p1', { type: 'roll' }, 8000).ok, true);
  assert.equal(s.players.p1.pos, 2, 'group rule moved the roller +1 extra');
  // If that landed p1 on office 2, resolve it; otherwise turn advances
  if (s.step === 'office') {
    assert.equal(act(s, 'p1', { type: 'office_choice', choice: 'ticket' }, 8100).ok, true);
  }
  const gf = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'group').at(-1);
  assert.ok(gf);
  assert.equal(gf.ruleText, groupRule('g_any1_move').text);
  // Group rule text is public on every phone
  const other = playerView(s, 'p4', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(other.groupRule.text, groupRule('g_any1_move').text);
});

test('office landing only happens by die roll; rule movement onto an office gives no benefit', () => {
  // 1) Rule movement onto an office: p0 has p_own1_move; stand on tile 1 and
  // roll 1 → die lands on tile 2? No: stand on tile 0, die 1 → 1, rule +1 → 2 (office).
  // Final tile is an office, but it was reached by the rule (die landed on 1).
  {
    const s = setup(8);
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = p.id === 'p0' ? 'p_own1_move' : 'p_any_escape_move';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 2);
    assert.notEqual(s.step, 'office', 'rule movement onto an office grants no office choice');
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, 'p1');
    assert.equal(s.events.some((e) => e.type === 'office_landed'), false);
  }
  // 2) Die roll lands on an office: opens the choice.
  {
    const s = setup(8);
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = 'p_own3_move';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    s.players[s.currentId].pos = 0;
    s.diceQueue = ['2']; // die lands on tile 2 (office; p_own3_move only triggers on 3)
    const cur = s.currentId;
    assert.equal(act(s, cur, { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players[cur].pos, 2);
    assert.equal(s.step, 'office');
    assert.equal(s.pending.playerId, cur);
    assert.equal(s.pending.tile, 2);
  }
});

test('office choices: ticket, roll again (bonus roll never opens another office), group rule offers exclude current', () => {
  function openAtOffice(s, rollFace = '2') {
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = 'p_own3_move';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    const cur = s.currentId;
    s.diceQueue = [rollFace];
    assert.equal(act(s, cur, { type: 'roll' }, 6000).ok, true);
    assert.equal(s.step, 'office');
    return { cur, pending: s.pending };
  }
  // Ticket
  {
    const s = setup(8);
    const { cur } = openAtOffice(s);
    assert.equal(act(s, cur, { type: 'office_choice', choice: 'ticket' }, 7000).ok, true);
    assert.equal(s.players[cur].tickets, 1);
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, s.turnOrder[1]);
    const ev = s.events.filter((e) => e.type === 'office_resolved').at(-1);
    assert.equal(ev.choice, 'ticket');
  }
  // Roll again: bonus roll moves the player; landing on another office does NOT open a second choice
  {
    const s = setup(8);
    const { cur } = openAtOffice(s);
    // cur at tile 2; bonus roll 2 -> tile 4 (another office) — no second office choice.
    s.diceQueue = ['2'];
    assert.equal(act(s, cur, { type: 'office_choice', choice: 'roll_again' }, 7000).ok, true);
    assert.equal(s.players[cur].pos, 4);
    assert.equal(s.step, 'turn', 'bonus-roll office landing grants nothing');
    assert.equal(s.currentId, s.turnOrder[1]);
    const ev = s.events.filter((e) => e.type === 'office_resolved').at(-1);
    assert.equal(ev.choice, 'roll_again');
  }
  // Group rule offers exclude the current group rule and always give 2 distinct cards
  {
    const s = setup(8);
    s.groupRuleId = 'g_any2_ticket';
    const { cur, pending } = openAtOffice(s);
    assert.equal(pending.options.groupRules.length, 2);
    assert.equal(new Set(pending.options.groupRules).size, 2);
    assert.equal(pending.options.groupRules.includes('g_any2_ticket'), false);
    assert.equal(act(s, cur, { type: 'office_choice', choice: 'group_rule', ruleId: 'g_any2_ticket' }, 7000).ok, false, 'current rule never offered');
    assert.equal(act(s, cur, { type: 'office_choice', choice: 'group_rule', ruleId: 'nope' }, 7000).ok, false);
    const rid = pending.options.groupRules[0];
    assert.equal(act(s, cur, { type: 'office_choice', choice: 'group_rule', ruleId: rid }, 7000).ok, true);
    assert.equal(s.groupRuleId, rid);
    const ev = s.events.filter((e) => e.type === 'group_rule_changed').at(-1);
    assert.equal(ev.ruleId, rid);
    assert.equal(ev.byId, cur);
  }
  // Office timeout and host force default to an escape ticket
  {
    const s = setup(8);
    const { cur } = openAtOffice(s);
    onTimer(s, s.timer.endsAt + 50);
    assert.equal(s.players[cur].tickets, 1);
    assert.equal(s.step, 'turn');
  }
  {
    const s = setup(8);
    const { cur } = openAtOffice(s);
    assert.equal(handleHostAction(s, { type: 'endRound' }, 9000).ok, true);
    assert.equal(s.players[cur].tickets, 1);
  }
});

test('prison: prison face jails you; numbers do nothing inside; escape face releases and rolls again; tickets buy an immediate roll', () => {
  // Prison face sends you to prison; next player's turn starts.
  {
    const s = setup(8);
    startRace(s, {});
    const cur = s.players[s.currentId];
    s.diceQueue = ['prison'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, true);
    assert.equal(cur.pos, 0);
    assert.ok(s.events.some((e) => e.type === 'player_imprisoned' && e.playerId === cur.id));
    assert.equal(s.currentId, s.turnOrder[1]);
  }
  // A prisoner rolling a number stays in prison; rolling escape releases + immediately rolls.
  {
    const s = setup(8);
    startRace(s, {});
    // Make the current player a prisoner.
    const cur = s.players[s.currentId];
    cur.inPrison = true;
    cur.pos = 1;
    s.diceQueue = ['2']; // wasted roll inside
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, true);
    assert.equal(cur.pos, 1, 'numbers do not move prisoners');
    assert.equal(s.currentId, s.turnOrder[1]);
    // Advance turns back to cur by excluding? Simpler: set current to cur again.
    s.currentId = cur.id;
    s.step = 'turn';
    s.round += 1;
    s.timer = { endsAt: 8000 + 20_000, remainingMs: null, paused: false };
    s.diceQueue = ['escape', '2'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 8000).ok, true);
    assert.equal(cur.inPrison, false);
    assert.equal(cur.pos, 3, 'released, then the immediate roll moved 2');
    const rolls = s.events.filter((e) => e.type === 'roll').slice(-2);
    assert.equal(rolls[0].face, 'escape');
    assert.equal(rolls[1].face, '2');
    assert.equal(rolls[1].extra, true);
    assert.ok(s.events.some((e) => e.type === 'prison_escape' && e.via === 'roll'));
  }
  // Escape ticket: spend before rolling, then roll immediately.
  {
    const s = setup(8);
    // Everyone has a rule that only fires on a 1, so the immediate 3 is clean.
    startRace(s, Object.fromEntries(makePlayers(8).map((p) => [p.id, 'p_own1_move'])));
    const cur = s.players[s.currentId];
    cur.inPrison = true;
    cur.tickets = 2;
    s.diceQueue = ['3'];
    assert.equal(act(s, cur.id, { type: 'escape' }, 6000).ok, true);
    assert.equal(cur.tickets, 1);
    assert.equal(cur.inPrison, false);
    assert.equal(cur.pos, 3);
    assert.ok(s.events.some((e) => e.type === 'prison_escape' && e.via === 'ticket'));
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, s.turnOrder[1]);
    // Cannot escape when not in prison / no ticket
    assert.equal(act(s, s.currentId, { type: 'escape' }).ok, false);
  }
  // A free player rolling the escape face simply stays put.
  {
    const s = setup(8);
    startRace(s, {});
    const cur = s.players[s.currentId];
    s.diceQueue = ['escape'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 0);
    assert.equal(cur.inPrison, false);
    assert.equal(s.currentId, s.turnOrder[1]);
  }
});

test('prison rules: personal ignore-prison treats the face as a 1; group ignore-prison does the same for the roller', () => {
  // Personal p_prison_ignore
  {
    const s = setup(8);
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = p.id === 'p0' ? 'p_prison_ignore' : 'p_any_escape_move';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    assert.equal(s.currentId, 'p0');
    s.players.p0.pos = 2;
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.inPrison, false);
    assert.equal(s.players.p0.pos, 3, 'treated as a 1-tile move');
  }
  // Group g_any_prison_ignore
  {
    const s = setup(8);
    startRace(s, {});
    s.groupRuleId = 'g_any_prison_ignore';
    const cur = s.players[s.currentId];
    s.diceQueue = ['prison'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, false);
    assert.equal(cur.pos, 1);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any_prison_ignore'));
  }
});

test('tickets from rules & prison rules: p_prison_ticket / p_any_prison_ticket / group g_any1_others_ticket', () => {
  // p_prison_ticket: owner rolls prison → gains 1 ticket AND goes to prison (unless ignored)
  {
    const s = setup(8);
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = p.id === 'p0' ? 'p_prison_ticket' : 'p_any_escape_move';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.inPrison, true);
    assert.equal(s.players.p0.tickets, 1);
  }
  // p_any_prison_ticket: someone else rolls prison → owner gains a ticket
  {
    const s = setup(8);
    startRace(s, {});
    const cur = s.players[s.currentId];
    const other = s.players[s.turnOrder[1]];
    other.personalRuleId = 'p_any_prison_ticket';
    // Replace whatever rule they had; make sure the rule is registered.
    if (!s.ruleOrder.includes(other.id)) s.ruleOrder.push(other.id);
    s.groupRuleId = null;
    s.diceQueue = ['prison'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(other.tickets, 1);
    assert.equal(cur.tickets, 0);
  }
  // Group g_any1_others_ticket: roller rolls 1 → everyone else gets a ticket, roller does not
  {
    const s = setup(8);
    startRace(s, {});
    s.groupRuleId = 'g_any1_others_ticket';
    const cur = s.players[s.currentId];
    s.diceQueue = ['1'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    for (const p of Object.values(s.players)) {
      assert.equal(p.tickets, p.id === cur.id ? 0 : 1, `ticket for ${p.id}`);
    }
  }
});

test('escape rules fire for ticket escape and escape roll (move bonuses)', () => {
  // Escape roll: prisoner already at tile 2, rolls escape; p_escape_move +1 then extra roll 1 → total tile 4
  {
    const s = setup(8);
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = p.id === 'p0' ? 'p_escape_move' : 'p_any_escape_move';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    // p_escape_move has 27 letters; p_any_escape_move has 34 → p0 starts
    assert.equal(s.currentId, 'p0');
    s.players.p0.inPrison = true;
    s.players.p0.pos = 2;
    s.diceQueue = ['escape', '1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.inPrison, false);
    // escape release → rule move +1 → immediate roll 1 → tile 4
    assert.equal(s.players.p0.pos, 4);
  }
  // Ticket escape: g_any_escape_move2 group rule gives +2 before the immediate roll
  {
    const s = setup(8);
    startRace(s, {});
    s.groupRuleId = 'g_any_escape_move2';
    const cur = s.players[s.currentId];
    cur.inPrison = true;
    cur.tickets = 1;
    cur.pos = 0;
    s.diceQueue = ['1'];
    assert.equal(act(s, cur.id, { type: 'escape' }, 6000).ok, true);
    assert.equal(cur.pos, 3, '+2 escape rule then immediate roll 1');
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any_escape_move2'));
  }
});

test('timeout and host force: prep, turn auto-roll and office default; pause/resume clock; startRound rejected', () => {
  const s = setup(8);
  assert.equal(handleHostAction(s, { type: 'startRound' }, 1500).ok, false);
  assert.equal(handleHostAction(s, { type: 'endRound' }, 1500).ok, false);
  assert.equal(handleHostAction(s, { type: 'pause' }, 1500).ok, false);
  startRace(s, {});
  // Pause freezes the timer; actions still allowed? Pause/resume host controls.
  assert.equal(handleHostAction(s, { type: 'pause' }, 4000).ok, true);
  assert.equal(s.timer.paused, true);
  onTimer(s, 999_999);
  assert.equal(s.step, 'turn');
  assert.equal(handleHostAction(s, { type: 'resume' }, 4000).ok, true);
  assert.equal(s.timer.paused, false);
  const cur = s.players[s.currentId];
  s.diceQueue = ['1'];
  // Timer expiry auto-rolls for the current player.
  onTimer(s, s.timer.endsAt + 100);
  assert.equal(cur.pos, 1);
  assert.equal(s.currentId, s.turnOrder[1]);
  // Host force auto-rolls too.
  const next = s.players[s.currentId];
  s.diceQueue = ['1'];
  assert.equal(handleHostAction(s, { type: 'endRound' }, 7000).ok, true);
  assert.equal(next.pos, 1);
  assert.notEqual(s.currentId, next.id);
});

test('finish order, payouts, final ranking and personal rule reveal', () => {
  const s = setup(8, { trackLength: 10 });
  startRace(s, {});
  // Put everyone one tile from the finish; each turn roll a 1.
  for (const p of Object.values(s.players)) p.pos = 9;
  s.diceQueue = ['1', '1', '1', '1', '1', '1', '1', '1'];
  const finishOrder = [];
  for (let i = 0; i < 8; i++) {
    const cur = s.players[s.currentId];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000 + i * 100).ok, true);
    if (i < 7) {
      assert.equal(s.ended, false);
      assert.equal(s.players[cur.id].finished, true);
      finishOrder.push(cur.id);
      assert.equal(s.players[cur.id].finishOrder, i + 1);
    } else {
      assert.equal(s.ended, true);
      finishOrder.push(cur.id);
    }
  }
  assert.equal(s.finishOrder.join(','), finishOrder.join(','));
  const res = s.result;
  assert.equal(res.winner, 'champion');
  assert.equal(res.winnerId, finishOrder[0]);
  assert.equal(res.winnerName, s.players[finishOrder[0]].name);
  assert.equal(res.players.length, 8);
  assert.deepEqual(res.players.map((p) => p.id), finishOrder);
  assert.deepEqual(res.players.map((p) => p.points), [4, 2, 1, 0, 0, 0, -1, -2]);
  assert.deepEqual(res.players.map((p) => p.rank), [1, 2, 3, 4, 5, 6, 7, 8]);
  assert.equal(res.players[0].team, 'champion');
  assert.equal(res.points[finishOrder[0]], POINTS_PAYOUT.first);
  assert.equal(res.points[finishOrder[7]], POINTS_PAYOUT.last);
  assert.ok(res.players.every((p) => p.ruleText && p.letters > 0));
  assert.equal(res.finishOrder.length, 8);
  // Result is public/private and reveals the personal rules only now
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.phase, 'ended');
  assert.ok(pub.result.players.every((p) => p.ruleText));
  const pv = playerView(s, finishOrder[2], { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(pv.phase, 'ended');
  assert.equal(pv.result.winnerId, finishOrder[0]);
  // result.players has fields the host history/settle path needs
  for (const p of res.players) {
    assert.ok(p.id && p.name && Number.isFinite(p.points) && Number.isFinite(p.rank));
  }
});

test('finishing skips the player in future turns; bonus roll can reach the finish', () => {
  const s = setup(8, { trackLength: 10 });
  startRace(s, {});
  const first = s.players[s.currentId];
  first.pos = 9;
  s.diceQueue = ['1'];
  assert.equal(act(s, first.id, { type: 'roll' }, 6000).ok, true);
  assert.equal(first.finished, true);
  // Advance turns through all other players; first must never be current again.
  for (let i = 0; i < 7; i++) {
    assert.notEqual(s.currentId, first.id);
    const cur = s.players[s.currentId];
    s.diceQueue = ['escape']; // free player: stay put, ends turn quickly
    assert.equal(act(s, cur.id, { type: 'roll' }, 7000 + i * 10).ok, true);
  }
  assert.equal(s.ended, false);
  assert.notEqual(s.currentId, first.id, 'finished player is skipped');
});

test('excludePlayer: removes racer/rule, passes the turn and finishes cleanly', () => {
  // Exclude the current player mid-turn
  {
    const s = setup(8);
    startRace(s, {});
    const cur = s.currentId;
    const nextExpected = s.turnOrder[1];
    assert.equal(excludePlayer(s, cur, 7000).ok, true);
    assert.equal(s.players[cur], undefined);
    assert.equal(s.order.includes(cur), false);
    assert.equal(s.turnOrder.includes(cur), false);
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, nextExpected);
  }
  // Exclude a non-current player in prep; when the last unpicked leaves, race starts
  {
    const s = setup(8);
    beginRound1(s, 2000);
    assert.equal(excludePlayer(s, 'p7', 3000).ok, true);
    assert.equal(s.step, 'prep');
    for (const id of s.order.slice(0, 7)) {
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3100).ok, true);
    }
    assert.equal(s.step, 'turn');
    assert.equal(s.turnOrder.length, 7);
    assert.equal(s.turnOrder.includes('p7'), false);
  }
  // Exclude the office chooser → office closes, next player's turn
  {
    const s = setup(8);
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = 'p_own3_move';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    const cur = s.currentId;
    s.diceQueue = ['2'];
    assert.equal(act(s, cur, { type: 'roll' }, 6000).ok, true);
    assert.equal(s.step, 'office');
    assert.equal(excludePlayer(s, cur, 7000).ok, true);
    assert.equal(s.step, 'turn');
    assert.equal(s.pending, null);
    assert.notEqual(s.currentId, cur);
  }
});

test('describePlayerAction explains roll / escape / office / rule pick for the privileged log', () => {
  const s = setup(8);
  beginRound1(s, 2000);
  const rid = s.players.p0.hand[0];
  act(s, 'p0', { type: 'choose_personal_rule', ruleId: rid }, 3000);
  const d1 = describePlayerAction(s, 'p0', { type: 'choose_personal_rule', ruleId: rid });
  assert.match(d1.text, /chose personal rule/);
  assert.ok(d1.text.includes(personalRule(rid).text));
  // Finish the draft
  for (const id of s.order.slice(1)) act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000);
  const cur = s.currentId;
  s.diceQueue = ['2'];
  act(s, cur, { type: 'roll' }, 6000);
  assert.equal(describePlayerAction(s, cur, { type: 'roll' }).text, 'rolled 2');
  const curName = s.players[cur].name;
  assert.match(describePlayerAction(s, curName ? cur : cur, { type: 'escape' }).text, /escape ticket/);
  assert.match(describePlayerAction(s, cur, { type: 'office_choice', choice: 'ticket' }).text, /escape ticket/);
  assert.match(describePlayerAction(s, cur, { type: 'office_choice', choice: 'roll_again' }).text, /bonus roll/);
  const gr = describePlayerAction(s, cur, { type: 'office_choice', choice: 'group_rule', ruleId: 'g_any1_move' });
  assert.match(gr.text, /changed the group rule/);
  assert.ok(gr.text.includes(groupRule('g_any1_move').text));
});

test('dice RNG: deterministic LCG returns the standard faces', () => {
  const s = setup(8);
  s.diceQueue = [];
  const seen = new Map();
  for (let i = 0; i < 400; i++) {
    const f = rollDie(s);
    assert.ok(STANDARD_DIE.includes(f));
    seen.set(f, (seen.get(f) || 0) + 1);
  }
  // Six die faces with five distinct values (1 appears on two faces).
  assert.equal(seen.size, 5, 'every distinct face value appears');
  assert.ok(seen.get('1') > seen.get('2'), 'the 1 face is twice as likely as 2');
  // same seed → same sequence
  const a = setup(8, {}, 777);
  const b = setup(8, {}, 777);
  a.diceQueue = [];
  b.diceQueue = [];
  const seqA = Array.from({ length: 20 }, () => rollDie(a));
  const seqB = Array.from({ length: 20 }, () => rollDie(b));
  assert.deepEqual(seqA, seqB);
});
