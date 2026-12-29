import test from 'node:test';
import assert from 'node:assert/strict';
import {
  meta, createGame, beginRound1, handleAction, handleHostAction, onTimer, excludePlayer,
  describePlayerAction, publicView, playerView, officeTilesFor, rollDie,
  PERSONAL_RULES, GROUP_RULES, personalRule, groupRule, faceLabel, STANDARD_DIE,
  MIN_PLAYERS, MAX_PLAYERS, TRACK_CHOICES, POINTS_PAYOUT, payoutFor,
  buildPersonalRule, buildGroupRule, resolvePersonalRule, resolveGroupRule, letterCount,
  cardCategoryLabel,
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
    options: { trackLength: 10, turnSeconds: 30, prepSeconds: 60, paced: false, ...options },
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

/** Explicit rules for all 8 players (unspecified players get `fallback`). */
function rulesMap(overrides = {}, fallback = 'p_any_escape_move') {
  return Object.fromEntries(makePlayers(8).map((p) => [p.id, overrides[p.id] || fallback]));
}

/** Install a built personal rule directly on a player (for runtime effect tests). */
function installCustomPersonalRule(state, playerId, trigger, effect) {
  const built = buildPersonalRule(trigger, effect);
  assert.equal(built.ok, true, built.error);
  const rule = built.rule;
  state.customRules = state.customRules || {};
  state.customRules[rule.id] = rule;
  const p = state.players[playerId];
  assert.ok(p, `unknown player ${playerId}`);
  p.personalRuleId = rule.id;
  if (!state.ruleOrder.includes(playerId)) state.ruleOrder.push(playerId);
  return rule;
}

/** Install a built group rule as the active group rule. */
function installCustomGroupRule(state, trigger, effect) {
  const built = buildGroupRule(trigger, effect);
  assert.equal(built.ok, true, built.error);
  const rule = built.rule;
  state.customRules = state.customRules || {};
  state.customRules[rule.id] = rule;
  state.groupRuleId = rule.id;
  return rule;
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
  assert.equal(meta.minPlayers, 2);
  assert.equal(meta.maxPlayers, null);
  assert.equal(MIN_PLAYERS, 2);
  assert.equal(MAX_PLAYERS, Infinity);
  assert.ok(PERSONAL_RULES.length >= 32);
  assert.ok(GROUP_RULES.length >= 22);
  const pids = new Set(PERSONAL_RULES.map((r) => r.id));
  const gids = new Set(GROUP_RULES.map((r) => r.id));
  assert.equal(pids.size, PERSONAL_RULES.length);
  assert.equal(gids.size, GROUP_RULES.length);
  for (const r of [...PERSONAL_RULES, ...GROUP_RULES]) {
    assert.ok(r.letters > 0, `${r.id} has letters`);
    assert.ok(r.text && r.trigger && r.effect);
    assert.equal(r.letters, letterCount(r.text), `${r.id} letters match text`);
    assert.ok(['move', 'ticket', 'prison', 'sabotage'].includes(r.category), `${r.id} category`);
  }
  for (const L of TRACK_CHOICES) {
    const offices = officeTilesFor(L);
    assert.equal(offices.length, 3, `3 offices for ${L}`);
    assert.equal(new Set(offices).size, 3);
    for (const t of offices) assert.ok(t > 0 && t < L, `office ${t} strictly inside ${L}`);
    assert.deepEqual(offices, offices.slice().sort((a, b) => a - b));
  }
  assert.deepEqual(STANDARD_DIE, ['1', '1', '2', '3', 'prison', 'escape']);
  assert.equal(faceLabel('escape'), 'ESCAPE PRISON');
});

test('createGame assigns private seats, 4-card hands and validates player count', () => {
  assert.throws(() => createGame({ players: makePlayers(1), options: {} }));
  for (const n of [2, 4, 6, 8, 12, 20]) {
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
    assert.equal(s.offices.length, 3);
    assert.equal(s.finishTile, 10);
  }
  // Invalid options fall back to defaults
  const s = setup(8, { trackLength: 99, turnSeconds: 1, prepSeconds: 2, officeSeconds: 1, changeSeconds: 1 });
  assert.equal(s.trackLength, 20);
  assert.equal(s.durations.turn, 40_000);
  assert.equal(s.durations.office, 90_000);
  assert.equal(s.durations.prep, 90_000);
  assert.equal(s.durations.change, 60_000);
  // Every Rules Race timer has its own host option (all pre-game configurable).
  const optKeys = meta.optionDefs.map((d) => d.key);
  for (const key of ['trackLength', 'turnSeconds', 'officeSeconds', 'prepSeconds', 'changeSeconds']) {
    assert.ok(optKeys.includes(key), `optionDefs exposes ${key}`);
  }
  const custom = setup(8, { turnSeconds: 60, officeSeconds: 120, prepSeconds: 120, changeSeconds: 90 });
  assert.equal(custom.durations.turn, 60_000);
  assert.equal(custom.durations.office, 120_000);
  assert.equal(custom.durations.prep, 120_000);
  assert.equal(custom.durations.change, 90_000);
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
  assert.equal(s.timer.endsAt, 2000 + 60_000);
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

test('"anyone rolls" personal rules move their owner even on another player\'s turn, in seat order (#1 → #n)', () => {
  const s = setup(8);
  beginRound1(s, 2000);
  // Pick order p2 then p1, while seats are p1=#2, p2=#3 → fires #1→#n (p1 then p2).
  setHand(s, 'p0', ['p_own3_move', 'p_own3_move', 'p_own3_move', 'p_own3_move']);
  setHand(s, 'p1', ['p_any1_move', 'p_own3_move', 'p_own3_move', 'p_own3_move']);
  setHand(s, 'p2', ['p_any1_move', 'p_own3_move', 'p_own3_move', 'p_own3_move']);
  for (let i = 3; i < 8; i++) setHand(s, 'p' + i, ['p_own3_move', 'p_own3_move', 'p_own3_move', 'p_own3_move']);
  assert.equal(act(s, 'p2', { type: 'choose_personal_rule', ruleId: 'p_any1_move' }, 3000).ok, true);
  assert.equal(act(s, 'p1', { type: 'choose_personal_rule', ruleId: 'p_any1_move' }, 3001).ok, true);
  for (const id of ['p0', 'p3', 'p4', 'p5', 'p6', 'p7']) {
    assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_own3_move' }, 3002).ok, true);
  }
  assert.equal(s.currentId, 'p0');
  s.diceQueue = ['1'];
  assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
  assert.equal(s.players.p0.pos, 1);
  assert.equal(s.players.p1.pos, 1, 'p1 moved on p0\'s roll');
  assert.equal(s.players.p2.pos, 1, 'p2 moved on p0\'s roll');
  const fired = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'personal');
  assert.deepEqual(fired.map((e) => e.ownerId), ['p1', 'p2'], 'personal rules fire in #1 → #n seat order');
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
    // cur at tile 2; bonus roll 3 -> tile 5 (another office) — no second office choice.
    // Swap the test player's rule off the "on a 3" bonus so the move is exactly 3.
    s.players[cur].personalRuleId = 'p_escape_move';
    s.diceQueue = ['3'];
    assert.equal(act(s, cur, { type: 'office_choice', choice: 'roll_again' }, 7000).ok, true);
    assert.equal(s.players[cur].pos, 5);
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
    cur.pos = 1; // past START: prison applies off tile 0
    s.diceQueue = ['prison'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, true);
    assert.equal(cur.pos, 1);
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
    s.players.p0.pos = 1; // off START so prison applies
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
  assert.equal(payoutFor(1, 2), POINTS_PAYOUT.first);
  assert.equal(payoutFor(2, 2), POINTS_PAYOUT.last);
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

// ---------------------------------------------------------------------------
// Host-gated rounds + rule-change windows every 3 complete rounds
// ---------------------------------------------------------------------------

/** Roll ESCAPE as the free current player (stays put, no rule triggers). */
function rollHoldTurn(s, now) {
  const cur = s.players[s.currentId];
  assert.ok(cur, 'there is a current player');
  assert.equal(s.step, 'turn');
  s.diceQueue = ['escape'];
  const res = act(s, cur.id, { type: 'roll' }, now);
  assert.equal(res.ok, true, res.error);
}

/** Play one complete round of `activeCount` holding turns; returns next now. */
function playFullRound(s, activeCount, now, { expectTurn = true } = {}) {
  let t = now;
  for (let i = 0; i < activeCount; i++) {
    rollHoldTurn(s, (t += 10));
  }
  if (expectTurn) {
    assert.equal(s.step, 'turn');
    assert.equal(s.awaitingNextRound, false);
  }
  return t;
}

test('continuous rounds: completing a full round advances straight into the next round without a host wait gate', () => {
  const s = setup(8);
  startRace(s, {});
  assert.equal(s.step, 'turn');
  assert.equal(s.raceRound, 1);
  assert.equal(s.currentId, 'p0');
  let now = 6000;
  for (let i = 0; i < 7; i++) rollHoldTurn(s, (now += 10));
  assert.equal(s.step, 'turn');
  assert.equal(s.awaitingNextRound, false);
  assert.equal(s.currentId, 'p7');
  rollHoldTurn(s, (now += 10));
  // Round 1 complete → immediately starts Round 2 at p0 (no host gate!)
  assert.equal(s.step, 'turn');
  assert.equal(s.awaitingNextRound, false);
  assert.equal(s.awaitingRound, null);
  assert.equal(s.raceRound, 2);
  assert.equal(s.currentId, 'p0', 'next round continues after the last actor (wraps to the first active)');
  assert.equal(s.round, 9, 'turn counter advances directly into Round 2');
  assert.ok(s.timer.endsAt > now);
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.awaitingNextRound, false);
  assert.equal(pub.step, 'turn');
  assert.equal(pub.raceRound, 2);
  const pv = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(pv.awaitingNextRound, false);
  assert.equal(pv.you.canRoll, true);
  assert.equal(handleHostAction(s, { type: 'startRound' }, now).ok, false, 'Rules Race advances rounds automatically');
});

test('rule change window opens after round 3 (every 3 complete rounds); fresh secret hands; public views stay redacted', () => {
  const s = setup(8);
  startRace(s, {});
  let now = 6000;
  // Rounds 1 and 2 flow directly into the next round.
  for (let r = 1; r <= 2; r++) {
    now = playFullRound(s, 8, now);
    assert.equal(s.raceRound, r + 1);
  }
  // Round 3: after the last turn the rule-change window opens.
  now = playFullRound(s, 8, now, { expectTurn: false });
  assert.equal(s.step, 'change');
  assert.equal(s.raceRound, 3);
  assert.equal(s.changeAfterRound, 3);
  assert.equal(s.awaitingNextRound, false);
  assert.equal(s.awaitingRound, null);
  assert.equal(s.timer.endsAt, now + s.durations.change);
  const oldRules = {};
  for (const id of s.order) {
    const p = s.players[id];
    assert.equal(p.changeDone, false);
    assert.equal(p.hand.length, 4);
    assert.equal(new Set(p.hand).size, 4);
    assert.equal(p.hand.includes(p.personalRuleId), false, 'fresh hand never contains the current rule');
    oldRules[id] = p.personalRuleId;
  }
  // Public TV view: change window is visible but hands/rules/letters are not.
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.step, 'change');
  assert.equal(pub.raceRound, 3);
  assert.equal(pub.changeAfterRound, 3);
  assert.equal(pub.awaitingNextRound, false);
  assert.equal(pub.players.every((p) => p.changeDone === false), true);
  assert.equal(pub.players.every((p) => p.ruleLetters === null), true);
  const pubJson = JSON.stringify(pub);
  for (const id of s.order) {
    for (const rid of s.players[id].hand) {
      const card = personalRule(rid);
      assert.equal(pubJson.includes(card.text), false, 'TV never sees a fresh hand card');
    }
  }
  // Phone view: own hand only; another phone does not see it.
  const mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(mine.you.canChangeRule, true);
  assert.equal(mine.you.hand.length, 4);
  assert.equal(mine.you.personalRuleId, undefined);
  assert.equal(mine.you.personalRule.id, oldRules.p0);
  const other = playerView(s, 'p1', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  const otherJson = JSON.stringify(other);
  for (const c of mine.you.hand) {
    if (s.players.p1.hand.includes(c.id)) continue;
    assert.equal(otherJson.includes(c.text), false, 'another phone never sees p0\'s hand');
  }
  // Prep-only action names do not work during the change window.
  assert.equal(act(s, 'p0', { type: 'choose_personal_rule', ruleId: mine.you.hand[0].id }, now).ok, false);
  assert.equal(act(s, 'p0', { type: 'roll' }, now).ok, false);
});

test('change window: swap or keep secretly, waits for every active player, then starts Round 4 automatically; turn order stays fixed', () => {
  const s = setup(8);
  startRace(s, {});
  let now = 6000;
  for (let r = 1; r <= 2; r++) {
    now = playFullRound(s, 8, now);
  }
  now = playFullRound(s, 8, now, { expectTurn: false });
  assert.equal(s.step, 'change');
  const turnOrderBefore = s.turnOrder.slice();
  const orderLettersBefore = turnOrderPublicLetters(s);
  const p0 = s.players.p0;
  const p1 = s.players.p1;
  const oldP1 = p1.personalRuleId;
  const newP0 = p0.hand[2];
  // p0 swaps; p1 keeps; nobody else has decided yet → window stays open.
  const resChange = act(s, 'p0', { type: 'change_personal_rule', ruleId: newP0 }, (now += 10));
  assert.equal(resChange.ok, true, resChange.error);
  assert.equal(p0.personalRuleId, newP0);
  assert.equal(p0.changeDone, true);
  assert.equal(p0.hand.length, 0);
  assert.equal(s.step, 'change', 'window waits for everyone else');
  assert.equal(act(s, 'p0', { type: 'keep_personal_rule' }, now).ok, false, 'only one decision per window');
  assert.equal(act(s, 'p0', { type: 'change_personal_rule', ruleId: newP0 }, now).ok, false);
  const mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(mine.you.canChangeRule, false);
  assert.equal(mine.you.changeDone, true);
  assert.equal(mine.you.personalRule.id, newP0);
  assert.ok((mine.notices || []).some((n) => n.type === 'rule_changed' && n.text === personalRule(newP0).text));
  const other = playerView(s, 'p2', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(JSON.stringify(other).includes(personalRule(newP0).text), false);
  assert.equal(act(s, 'p1', { type: 'keep_personal_rule' }, (now += 10)).ok, true);
  assert.equal(p1.personalRuleId, oldP1);
  assert.equal(p1.changeDone, true);
  assert.equal(s.step, 'change');
  // Everyone else swaps or keeps; last decision resumes Round 4 directly.
  for (const id of s.order.slice(2)) {
    const p = s.players[id];
    if (id === 'p7') {
      assert.equal(act(s, id, { type: 'change_personal_rule', ruleId: p.hand[1] }, (now += 10)).ok, true);
    } else {
      assert.equal(act(s, id, { type: 'keep_personal_rule' }, (now += 10)).ok, true);
    }
  }
  assert.equal(s.step, 'turn');
  assert.equal(s.awaitingNextRound, false);
  assert.equal(s.currentId, 'p0');
  assert.equal(s.raceRound, 4);
  assert.equal(s.round, 25);
  assert.equal(s.changeAfterRound, null);
  assert.deepEqual(s.turnOrder, turnOrderBefore);
  assert.deepEqual(turnOrderPublicLetters(s), orderLettersBefore);
  assert.deepEqual(s.ruleOrder, ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']);
  // Next window only after Round 6 (not after 4 or 5).
  for (let r = 4; r <= 5; r++) {
    now = playFullRound(s, 8, now);
    assert.equal(s.raceRound, r + 1);
  }
  now = playFullRound(s, 8, now, { expectTurn: false });
  assert.equal(s.step, 'change');
  assert.equal(s.changeAfterRound, 6);
  assert.equal(s.raceRound, 6);
});

function turnOrderPublicLetters(s) {
  return publicView(s, { phase: 'playing' }).turnOrder.map((t) => t.letters);
}

test('change window: timer expiry and host force keep current rules for undecided players and resume Round 4 directly', () => {
  // Timer expiry
  {
    const s = setup(8);
    startRace(s, {});
    let now = 6000;
    for (let r = 1; r <= 2; r++) now = playFullRound(s, 8, now);
    now = playFullRound(s, 8, now, { expectTurn: false });
    assert.equal(s.step, 'change');
    const p0 = s.players.p0;
    const oldP1 = s.players.p1.personalRuleId;
    const newP0 = p0.hand[0];
    assert.equal(act(s, 'p0', { type: 'change_personal_rule', ruleId: newP0 }, (now += 10)).ok, true);
    onTimer(s, s.timer.endsAt + 100);
    assert.equal(s.step, 'turn');
    assert.equal(s.awaitingNextRound, false);
    assert.equal(s.raceRound, 4);
    assert.equal(s.currentId, 'p0');
    assert.equal(p0.personalRuleId, newP0, 'already-decided swap is kept');
    assert.equal(s.players.p1.personalRuleId, oldP1, 'undecided player keeps current rule');
    assert.ok(s.order.every((id) => s.players[id].hand.length === 0));
    assert.equal(act(s, 'p1', { type: 'keep_personal_rule' }, now).ok, false, 'window is closed');
  }
  // Host force
  {
    const s = setup(8);
    startRace(s, {});
    let now = 6000;
    for (let r = 1; r <= 2; r++) now = playFullRound(s, 8, now);
    now = playFullRound(s, 8, now, { expectTurn: false });
    assert.equal(s.step, 'change');
    const oldP2 = s.players.p2.personalRuleId;
    assert.equal(handleHostAction(s, { type: 'endRound' }, (now += 10)).ok, true);
    assert.equal(s.step, 'turn');
    assert.equal(s.awaitingNextRound, false);
    assert.equal(s.raceRound, 4);
    assert.equal(s.players.p2.personalRuleId, oldP2);
  }
});

test('rule change windows skip finished players and handle exclusion mid-window', () => {
  const s = setup(8);
  startRace(s, {});
  let now = 6000;
  // Finish p0 on the first turn (p0 starts, rolls 1 from tile 9).
  assert.equal(s.currentId, 'p0');
  s.players.p0.pos = 9;
  s.diceQueue = ['1'];
  assert.equal(act(s, 'p0', { type: 'roll' }, (now += 10)).ok, true);
  assert.equal(s.players.p0.finished, true);
  assert.equal(s.step, 'turn');
  assert.equal(s.currentId, 'p1');
  // Round 1 ends once the remaining 7 active players roll → directly into Round 2.
  for (let i = 0; i < 7; i++) rollHoldTurn(s, (now += 10));
  assert.equal(s.step, 'turn');
  assert.equal(s.raceRound, 2);
  // Rounds 2 and 3: 7 active rolls each; round 3 completion opens the window.
  now = playFullRound(s, 7, now);
  assert.equal(s.raceRound, 3);
  now = playFullRound(s, 7, now, { expectTurn: false });
  assert.equal(s.step, 'change');
  assert.equal(s.changeAfterRound, 3);
  // Finished p0 sits out (no hand, cannot act); active players get hands.
  const finished = s.players.p0;
  assert.equal(finished.changeDone, true);
  assert.equal(finished.hand.length, 0);
  assert.equal(act(s, 'p0', { type: 'keep_personal_rule' }, now).ok, false);
  const p0v = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(p0v.you.canChangeRule, false);
  assert.equal(p0v.you.changeDone, true);
  const activeIds = ['p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7'];
  // Exclude p7 (undecided); decide p1..p6; last decision closes the window straight into Round 4.
  for (const id of activeIds.slice(0, 6)) {
    assert.equal(act(s, id, { type: 'keep_personal_rule' }, now).ok, true);
  }
  assert.equal(s.step, 'change');
  assert.equal(excludePlayer(s, 'p7', now).ok, true);
  assert.equal(s.step, 'turn', 'excluding the last undecided player closes the window directly into Round 4');
  assert.equal(s.raceRound, 4);
  assert.equal(s.turnOrder.includes('p7'), false);
});

test('excludePlayer at the start of a new round preserves active turn flow', () => {
  const s = setup(8);
  startRace(s, {});
  let now = 6000;
  for (let i = 0; i < 8; i++) rollHoldTurn(s, (now += 10));
  assert.equal(s.step, 'turn');
  assert.equal(s.raceRound, 2);
  assert.equal(excludePlayer(s, 'p3', now).ok, true);
  assert.equal(s.step, 'turn');
  assert.equal(s.raceRound, 2);
  assert.equal(s.turnOrder.includes('p3'), false);
  assert.equal(s.currentId, 'p0');
});

// ---------------------------------------------------------------------------
// Rule builder: compose custom personal & group rules from trigger/effect blocks
// ---------------------------------------------------------------------------

test('buildPersonalRule: validates triggers/effects and produces canonical text, letters, category and deterministic ids', () => {
  // Roll trigger: face subsets normalize sorted ascending with exact phrasing.
  const one = buildPersonalRule({ on: 'roll', who: 'self', faces: [1] }, { type: 'move', n: 1 });
  assert.equal(one.ok, true, one.error);
  assert.equal(one.rule.id, 'built_p_roll_self_1_move_1');
  assert.equal(one.rule.kind, 'personal');
  assert.equal(one.rule.built, true);
  assert.equal(one.rule.category, 'move');
  assert.equal(one.rule.text, 'When I roll a 1, move 1 extra.');
  assert.equal(one.rule.letters, 19);
  assert.equal(one.rule.letters, letterCount(one.rule.text));
  assert.deepEqual(one.rule.trigger, { on: 'roll', who: 'self', faces: [1] });
  assert.deepEqual(one.rule.effect, { type: 'move', n: 1 });
  // Matches the curated card's wording and letter count.
  assert.equal(one.rule.text, personalRule('p_own1_move').text);
  assert.equal(one.rule.letters, personalRule('p_own1_move').letters);

  // Sorted + deduped faces; deterministic id regardless of input order.
  const a = buildPersonalRule({ on: 'roll', who: 'any', faces: [2, 1] }, { type: 'ticket', n: 2 });
  const a2 = buildPersonalRule({ on: 'roll', who: 'any', faces: [1, 2, 2] }, { type: 'ticket', n: 2 });
  assert.equal(a.ok, true, a.error);
  assert.deepEqual(a.rule, a2.rule);
  assert.equal(a.rule.id, 'built_p_roll_any_12_ticket_2');
  assert.deepEqual(a.rule.trigger.faces, [1, 2]);
  assert.equal(a.rule.text, 'When anyone rolls a 1 or 2, I gain 2 escape tickets.');
  assert.equal(a.rule.category, 'ticket');
  assert.equal(a.rule.letters, 36);

  const pair13 = buildPersonalRule({ on: 'roll', who: 'self', faces: [3, 1] }, { type: 'move', n: 2 });
  assert.equal(pair13.ok, true);
  assert.equal(pair13.rule.text, 'When I roll a 1 or 3, move 2 extra.');
  assert.equal(pair13.rule.id, 'built_p_roll_self_13_move_2');
  assert.equal(pair13.rule.letters, letterCount(pair13.rule.text));

  const pair23 = buildPersonalRule({ on: 'roll', who: 'any', faces: [3, 2] }, { type: 'ticket', n: 1 });
  assert.equal(pair23.ok, true);
  assert.equal(pair23.rule.text, 'When anyone rolls a 2 or 3, I gain 1 escape ticket.');

  const all3 = buildPersonalRule({ on: 'roll', who: 'self', faces: [3, 1, 2] }, { type: 'move', n: 1 });
  assert.equal(all3.ok, true);
  assert.equal(all3.rule.text, 'When I roll a 1, 2 or 3, move 1 extra.');
  assert.equal(all3.rule.id, 'built_p_roll_self_123_move_1');
  assert.equal(all3.rule.letters, 21);

  // Non-roll triggers strip faces and use the exact prefixes/effects.
  const prisonTicket = buildPersonalRule({ on: 'prison', who: 'self', faces: [1, 2] }, { type: 'ticket', n: 1 });
  assert.equal(prisonTicket.ok, true);
  assert.deepEqual(prisonTicket.rule.trigger, { on: 'prison', who: 'self' });
  assert.equal(prisonTicket.rule.text, 'When I roll prison, gain 1 escape ticket.');
  assert.equal(prisonTicket.rule.id, 'built_p_prison_self_x_ticket_1');
  assert.equal(prisonTicket.rule.category, 'ticket');

  const prisonAnyTicket = buildPersonalRule({ on: 'prison', who: 'any' }, { type: 'ticket', n: 2 });
  assert.equal(prisonAnyTicket.ok, true);
  assert.equal(prisonAnyTicket.rule.text, 'When anyone rolls prison, I gain 2 escape tickets.');
  assert.equal(prisonAnyTicket.rule.id, 'built_p_prison_any_x_ticket_2');

  const prisonIgnore = buildPersonalRule({ on: 'prison', who: 'self' }, { type: 'ignore_prison', n: 2 });
  assert.equal(prisonIgnore.ok, true);
  assert.equal(prisonIgnore.rule.text, 'When I roll prison, treat it as a 2 instead.');
  assert.equal(prisonIgnore.rule.category, 'prison');
  assert.equal(prisonIgnore.rule.id, 'built_p_prison_self_x_ignore_prison_2');

  const escapeSelf = buildPersonalRule({ on: 'escape', who: 'self' }, { type: 'move', n: 1 });
  assert.equal(escapeSelf.ok, true);
  assert.equal(escapeSelf.rule.text, 'When I escape prison, move 1 extra.');
  assert.equal(escapeSelf.rule.category, 'move');
  const escapeAny = buildPersonalRule({ on: 'escape', who: 'any' }, { type: 'ticket', n: 1 });
  assert.equal(escapeAny.ok, true);
  assert.equal(escapeAny.rule.text, 'When anyone escapes prison, I gain 1 escape ticket.');

  const officeSelf = buildPersonalRule({ on: 'office', who: 'self' }, { type: 'ticket', n: 1 });
  assert.equal(officeSelf.ok, true);
  assert.equal(officeSelf.rule.text, 'When I land on an office, gain 1 escape ticket.');
  assert.equal(officeSelf.rule.category, 'ticket');
  const officeAny = buildPersonalRule({ on: 'office', who: 'any' }, { type: 'move', n: 2 });
  assert.equal(officeAny.ok, true);
  assert.equal(officeAny.rule.text, 'When anyone lands on an office, I move 2 extra.');
  assert.equal(officeAny.rule.category, 'move');

  // Invalid inputs never throw and never produce a rule.
  const invalids = [
    [undefined, { type: 'move', n: 1 }],
    [null, { type: 'move', n: 1 }],
    ['roll', { type: 'move', n: 1 }],
    [[], { type: 'move', n: 1 }],
    [{ on: 'teleport', who: 'self' }, { type: 'move', n: 1 }],
    [{ who: 'self', faces: [1] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'them', faces: [1] }, { type: 'move', n: 1 }],
    [{ on: 'roll', faces: [1] }, { type: 'move', n: 1 }],
    [{ on: 'prison', who: 'other' }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self' }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: '1' }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: ['1'] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [0] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [4] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [1, 4] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: ['x'] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [1.5] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [true] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [1] }, null],
    [{ on: 'roll', who: 'self', faces: [1] }, undefined],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'teleport', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'move' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'move', n: 0 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'move', n: 3 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'move', n: 1.5 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'move', n: 'two' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'move', n: '1' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'ticket', n: 0 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'ticket', n: 3 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'ticket_others', n: 1 }],
    [{ on: 'prison', who: 'any' }, { type: 'ticket_others', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'ignore_prison', n: 1 }],
    [{ on: 'prison', who: 'any' }, { type: 'ignore_prison', n: 1 }],
    [{ on: 'escape', who: 'self' }, { type: 'ignore_prison', n: 1 }],
    [{ on: 'office', who: 'self' }, { type: 'ignore_prison', n: 1 }],
    [{ on: 'prison', who: 'self' }, { type: 'ignore_prison', n: 3 }],
  ];
  for (const [t, e] of invalids) {
    const res = buildPersonalRule(t, e);
    assert.equal(res.ok, false, `expected rejection for ${JSON.stringify([t, e])}`);
    assert.equal(typeof res.error, 'string');
    assert.ok(res.error.length > 0);
    assert.equal('rule' in res, false);
  }
  // Throwing getters are caught — the builder never throws.
  const nasty = buildPersonalRule(
    { get on() { throw new Error('boom'); } },
    { type: 'move', n: 1 },
  );
  assert.equal(nasty.ok, false);
});

test('buildGroupRule: always triggers for anyone, validates effects and phrasing, deterministic ids', () => {
  const rollMove = buildGroupRule({ on: 'roll', faces: [3, 2] }, { type: 'move', n: 1 });
  assert.equal(rollMove.ok, true, rollMove.error);
  assert.deepEqual(rollMove.rule.trigger, { on: 'roll', who: 'any', faces: [2, 3] });
  assert.equal(rollMove.rule.id, 'built_g_roll_any_23_move_1');
  assert.equal(rollMove.rule.kind, 'group');
  assert.equal(rollMove.rule.built, true);
  assert.equal(rollMove.rule.category, 'move');
  assert.equal(rollMove.rule.text, 'When anyone rolls a 2 or 3, they move 1 extra.');
  assert.equal(rollMove.rule.letters, letterCount(rollMove.rule.text));
  assert.equal(rollMove.rule.text, groupRule('g_any23_move').text);
  assert.equal(rollMove.rule.letters, groupRule('g_any23_move').letters);

  // Explicit who:'any' canonicalizes identically.
  assert.deepEqual(
    buildGroupRule({ on: 'roll', who: 'any', faces: [2, 3] }, { type: 'move', n: 1 }).rule,
    rollMove.rule,
  );

  const rollTicket = buildGroupRule({ on: 'roll', who: 'any', faces: [1] }, { type: 'ticket', n: 2 });
  assert.equal(rollTicket.ok, true);
  assert.equal(rollTicket.rule.text, 'When anyone rolls a 1, they gain 2 escape tickets.');
  assert.equal(rollTicket.rule.id, 'built_g_roll_any_1_ticket_2');
  assert.equal(rollTicket.rule.category, 'ticket');

  const others = buildGroupRule({ on: 'roll', who: 'any', faces: [1] }, { type: 'ticket_others', n: 1 });
  assert.equal(others.ok, true);
  assert.equal(others.rule.text, 'When anyone rolls a 1, everyone else gains 1 ticket.');
  assert.equal(others.rule.id, 'built_g_roll_any_1_ticket_others_1');
  assert.equal(others.rule.category, 'ticket');
  assert.equal(others.rule.letters, 39);

  const prisonTicket = buildGroupRule({ on: 'prison', who: 'any', faces: [1] }, { type: 'ticket', n: 1 });
  assert.equal(prisonTicket.ok, true);
  assert.deepEqual(prisonTicket.rule.trigger, { on: 'prison', who: 'any' });
  assert.equal(prisonTicket.rule.text, 'When anyone rolls prison, they gain 1 escape ticket.');
  assert.equal(prisonTicket.rule.id, 'built_g_prison_any_x_ticket_1');

  const prisonIgnore = buildGroupRule({ on: 'prison' }, { type: 'ignore_prison', n: 2 });
  assert.equal(prisonIgnore.ok, true);
  assert.equal(prisonIgnore.rule.text, 'When anyone rolls prison, treat it as a 2 instead.');
  assert.equal(prisonIgnore.rule.id, 'built_g_prison_any_x_ignore_prison_2');
  assert.equal(prisonIgnore.rule.category, 'prison');

  const escapeMove = buildGroupRule({ on: 'escape' }, { type: 'move', n: 2 });
  assert.equal(escapeMove.ok, true);
  assert.equal(escapeMove.rule.text, 'When anyone escapes prison, they move 2 extra.');
  const officeTicket = buildGroupRule({ on: 'office' }, { type: 'ticket', n: 1 });
  assert.equal(officeTicket.ok, true);
  assert.equal(officeTicket.rule.text, 'When anyone lands on an office, they gain 1 escape ticket.');
  const allFaces = buildGroupRule({ on: 'roll', faces: [3, 1, 2] }, { type: 'move', n: 2 });
  assert.equal(allFaces.ok, true);
  assert.equal(allFaces.rule.text, 'When anyone rolls a 1, 2 or 3, they move 2 extra.');

  const invalids = [
    [undefined, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'them', faces: [1] }, { type: 'move', n: 1 }],
    [{ on: 'dance', who: 'any' }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'any', faces: [] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'any', faces: [1, 5] }, { type: 'move', n: 1 }],
    [{ on: 'roll', who: 'any', faces: [1] }, null],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'teleport', n: 1 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'move', n: 0 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'move', n: 3 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'ticket', n: 3 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'ticket_others', n: 2 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'ticket_others' }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'ignore_prison', n: 1 }],
    [{ on: 'escape', who: 'any' }, { type: 'ignore_prison', n: 1 }],
    [{ on: 'office', who: 'any' }, { type: 'ignore_prison', n: 1 }],
  ];
  for (const [t, e] of invalids) {
    const res = buildGroupRule(t, e);
    assert.equal(res.ok, false, `expected rejection for ${JSON.stringify([t, e])}`);
    assert.equal(typeof res.error, 'string');
    assert.ok(res.error.length > 0);
  }
});

test('prep build: custom personal rule accepted, sets turn order by its letters, stays secret in public/other views', () => {
  const s = setup(8);
  beginRound1(s, 2000);
  const trigger = { on: 'roll', who: 'self', faces: [1, 2, 3] };
  const effect = { type: 'move', n: 2 };
  const built = buildPersonalRule(trigger, effect);
  assert.equal(built.ok, true, built.error);
  const rule = built.rule;
  assert.equal(rule.text, 'When I roll a 1, 2 or 3, move 2 extra.');
  assert.equal(rule.letters, 21);

  // Invalid builds do not consume the pick or mutate state.
  const beforeEvents = s.events.length;
  const beforeNotices = s.notices.length;
  for (const bad of [
    { trigger: { on: 'roll', who: 'self', faces: [1, 4] }, effect },
    { trigger: { on: 'roll', who: 'self', faces: [1] }, effect: { type: 'ignore_prison', n: 1 } },
    { trigger: { on: 'prison', who: 'self' }, effect: { type: 'ticket_others', n: 1 } },
    { trigger: null, effect },
    { trigger, effect: { type: 'move', n: 9 } },
  ]) {
    const res = act(s, 'p0', { type: 'build_personal_rule', ...bad }, 2100);
    assert.equal(res.ok, false);
    assert.equal(typeof res.error, 'string');
    assert.ok(res.error.length > 0);
    assert.equal(s.players.p0.hasPicked, false);
    assert.equal(s.players.p0.personalRuleId, null);
    assert.equal(s.players.p0.pickSeq, null);
    assert.equal(s.ruleOrder.length, 0);
    assert.equal(s.pickSeq, 0);
    assert.deepEqual(s.customRules, {});
    assert.equal(s.events.length, beforeEvents, 'failed build emits nothing');
    assert.equal(s.notices.length, beforeNotices, 'failed build sends no notice');
    assert.equal(s.step, 'prep');
  }

  // Own view advertises the builder before the pick.
  const pvBefore = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(pvBefore.you.canPickRule, true);
  assert.equal(pvBefore.you.canBuildRule, true);
  assert.equal(pvBefore.you.canChangeRule, false);

  // Valid build.
  const res = act(s, 'p0', { type: 'build_personal_rule', trigger, effect }, 3000);
  assert.equal(res.ok, true, res.error);
  assert.equal(s.players.p0.personalRuleId, rule.id);
  assert.equal(s.players.p0.hasPicked, true);
  assert.equal(s.players.p0.pickSeq, 1);
  assert.equal(s.pickSeq, 1);
  assert.deepEqual(s.ruleOrder, ['p0']);
  assert.deepEqual(s.customRules[rule.id], rule);
  assert.equal(resolvePersonalRule(s, rule.id).id, rule.id);
  assert.equal(resolvePersonalRule(s, 'nope'), null);
  assert.equal(resolveGroupRule(s, rule.id), null, 'kind mismatch falls back to builtin lookup (none)');
  // Plain-object map survives JSON (KV) round trips.
  const clone = JSON.parse(JSON.stringify(s));
  assert.deepEqual(resolvePersonalRule(clone, rule.id), rule);

  // Private notice + public event (no rule text).
  const notice = s.notices.at(-1);
  assert.equal(notice.to, 'p0');
  assert.equal(notice.type, 'rule_chosen');
  assert.equal(notice.text, rule.text);
  assert.equal(notice.letters, rule.letters);
  assert.equal(notice.built, true);
  const pickedEv = s.events.filter((e) => e.type === 'rule_picked').at(-1);
  assert.equal(pickedEv.playerId, 'p0');
  assert.equal(pickedEv.built, true);
  const pickedJson = JSON.stringify(pickedEv);
  assert.equal(pickedJson.includes(rule.text), false);
  assert.equal(pickedJson.includes(rule.id), false);

  // Cannot build or choose again after picking.
  const again = act(s, 'p0', {
    type: 'build_personal_rule',
    trigger: { on: 'prison', who: 'self' },
    effect: { type: 'ticket', n: 2 },
  }, 3100);
  assert.equal(again.ok, false);
  assert.equal(again.error, 'You already picked your personal rule.');
  assert.equal(s.players.p0.personalRuleId, rule.id);
  assert.equal(s.ruleOrder.length, 1);
  assert.equal(Object.keys(s.customRules).length, 1);
  assert.equal(act(s, 'p0', { type: 'choose_personal_rule', ruleId: s.players.p0.hand[0] }, 3100).ok, false);

  // Own view reveals the built rule; public/TV + other phones stay redacted.
  const mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.deepEqual(mine.you.personalRule, {
    id: rule.id,
    text: rule.text,
    letters: rule.letters,
    category: 'move',
    justFired: false,
    built: true,
  });
  assert.equal(mine.you.canBuildRule, false);
  assert.equal(mine.you.hand, null);
  for (const view of [
    publicView(s, { phase: 'playing' }),
    playerView(s, 'p1', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 }),
  ]) {
    const json = JSON.stringify(view);
    assert.equal(json.includes(rule.text), false, 'built rule text stays secret');
    assert.equal(json.includes(rule.id), false, 'built rule id stays secret');
  }
  const other = playerView(s, 'p1', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(other.you.personalRule, null);
  assert.equal((other.notices || []).some((n) => n.type === 'rule_chosen'), false);

  // Others pick longer builtin rules; when the draft completes the race starts
  // ordered by the built rule's letter count.
  for (const id of s.order.slice(1)) {
    setHand(s, id, ['p_any_escape_move', ...s.players[id].hand.filter((x) => x !== 'p_any_escape_move')].slice(0, 4));
    assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_any_escape_move' }, 3200).ok, true);
  }
  assert.equal(s.step, 'turn');
  assert.equal(s.turnOrder[0], 'p0');
  assert.equal(s.players.p0.turnLetters, rule.letters);
  assert.ok(rule.letters < personalRule('p_any_escape_move').letters);
  const raceEv = s.events.filter((e) => e.type === 'race_started').at(-1);
  assert.equal(raceEv.turnOrder[0].id, 'p0');
  assert.equal(raceEv.turnOrder[0].letters, rule.letters);
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.turnOrder[0].id, 'p0');
  assert.equal(pub.turnOrder[0].letters, rule.letters);
  assert.equal(pub.players.find((p) => p.id === 'p0').ruleLetters, rule.letters);
  assert.equal(JSON.stringify(pub).includes(rule.text), false);
  assert.equal(JSON.stringify(pub).includes(rule.id), false);
  const otherAfter = playerView(s, 'p1', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(JSON.stringify(otherAfter).includes(rule.text), false);
  assert.equal(otherAfter.turnOrder[0].letters, rule.letters);
});

test('prep force/auto-pick keeps a built pick and auto-picks builtin cards for the rest', () => {
  const s = setup(8);
  beginRound1(s, 2000);
  const trigger = { on: 'prison', who: 'self' };
  const effect = { type: 'ticket', n: 1 };
  const built = buildPersonalRule(trigger, effect);
  assert.equal(built.ok, true);
  assert.equal(act(s, 'p0', { type: 'build_personal_rule', trigger, effect }, 3000).ok, true);
  assert.equal(handleHostAction(s, { type: 'endRound' }, 4000).ok, true);
  assert.equal(s.step, 'turn');
  assert.equal(s.players.p0.personalRuleId, built.rule.id);
  assert.equal(s.players.p0.turnLetters, built.rule.letters);
  for (const id of s.order.slice(1)) {
    assert.equal(s.players[id].personalRuleId, s.players[id].hand[0]);
    assert.ok(personalRule(s.players[id].personalRuleId));
  }
  const pub = publicView(s, { phase: 'playing' });
  for (let i = 1; i < pub.turnOrder.length; i++) {
    assert.ok(pub.turnOrder[i - 1].letters <= pub.turnOrder[i].letters, 'turn order sorted by letters');
  }
  assert.equal(pub.turnOrder.find((t) => t.id === 'p0').letters, built.rule.letters);
});

test('built personal rules fire deterministically: any-1 ticket, own-3 move, and prison ignore-prison', () => {
  // any-1 ticket: fires on another player's roll; text stays private.
  {
    const s = setup(8);
    beginRound1(s, 2000);
    const built = buildPersonalRule({ on: 'roll', who: 'any', faces: [1] }, { type: 'ticket', n: 1 });
    assert.equal(built.ok, true, built.error);
    const rule = built.rule;
    assert.equal(rule.text, 'When anyone rolls a 1, I gain 1 escape ticket.');
    assert.equal(
      act(s, 'p0', { type: 'build_personal_rule', trigger: rule.trigger, effect: rule.effect }, 3000).ok,
      true,
    );
    for (const id of s.order.slice(1)) {
      setHand(s, id, ['p_own3_move', ...s.players[id].hand.filter((x) => x !== 'p_own3_move')].slice(0, 4));
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_own3_move' }, 3000).ok, true);
    }
    assert.equal(s.step, 'turn');
    assert.notEqual(s.currentId, 'p0', 'longer built rule does not start');
    const cur = s.players[s.currentId];
    s.diceQueue = ['1'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 1);
    assert.equal(s.players.p0.pos, 0);
    assert.equal(s.players.p0.tickets, 1, "owner gains a ticket on anyone's 1");
    assert.equal(cur.tickets, 0);
    const fired = s.events.filter((e) => e.type === 'rule_fired').at(-1);
    assert.equal(fired.kind, 'personal');
    assert.equal(fired.ownerId, 'p0');
    assert.equal(fired.ruleText, undefined);
    assert.equal(JSON.stringify(fired).includes(rule.text), false);
    const pub = publicView(s, { phase: 'playing' });
    assert.equal(JSON.stringify(pub).includes(rule.text), false);
    const other = playerView(s, cur.id, { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
    assert.equal(JSON.stringify(other).includes(rule.text), false);
    const mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
    assert.equal(mine.you.personalRule.text, rule.text);
    assert.equal(mine.you.personalRule.built, true);
    const notice = mine.notices.find((n) => n.type === 'rule_fired');
    assert.ok(notice);
    assert.equal(notice.text, rule.text);
  }
  // own-3 move 2: die 3 → +2 extra movement on the owner's own roll.
  {
    const s = setup(8);
    beginRound1(s, 2000);
    const built = buildPersonalRule({ on: 'roll', who: 'self', faces: [3] }, { type: 'move', n: 2 });
    assert.equal(built.ok, true);
    assert.equal(
      act(s, 'p0', { type: 'build_personal_rule', trigger: built.rule.trigger, effect: built.rule.effect }, 3000).ok,
      true,
    );
    for (const id of s.order.slice(1)) {
      setHand(s, id, ['p_any_escape_move', ...s.players[id].hand.filter((x) => x !== 'p_any_escape_move')].slice(0, 4));
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_any_escape_move' }, 3000).ok, true);
    }
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['3'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 5, 'base 3 + built rule 2');
    assert.equal(s.players.p0.ruleFiredCount, 1);
    assert.equal(s.step, 'turn', 'rule movement onto an office grants nothing');
    const fired = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'personal').at(-1);
    assert.equal(fired.ownerId, 'p0');
    assert.equal(fired.ruleText, undefined);
  }
  // prison ignore_prison 1: a prison face counts as moving 1 tile instead.
  {
    const s = setup(8);
    beginRound1(s, 2000);
    const built = buildPersonalRule({ on: 'prison', who: 'self' }, { type: 'ignore_prison', n: 1 });
    assert.equal(built.ok, true);
    assert.equal(
      act(s, 'p0', { type: 'build_personal_rule', trigger: built.rule.trigger, effect: built.rule.effect }, 3000).ok,
      true,
    );
    for (const id of s.order.slice(1)) {
      setHand(s, id, ['p_any_escape_move', ...s.players[id].hand.filter((x) => x !== 'p_any_escape_move')].slice(0, 4));
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_any_escape_move' }, 3000).ok, true);
    }
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.inPrison, false);
    assert.equal(s.players.p0.pos, 1, 'prison face counts as a 1-tile move');
    const fired = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'personal').at(-1);
    assert.equal(fired.ownerId, 'p0');
  }
  // prison ignore_prison 2: "treat it as a 2" moves 2 tiles.
  {
    const s = setup(8);
    beginRound1(s, 2000);
    const built = buildPersonalRule({ on: 'prison', who: 'self' }, { type: 'ignore_prison', n: 2 });
    assert.equal(built.ok, true);
    assert.equal(
      act(s, 'p0', { type: 'build_personal_rule', trigger: built.rule.trigger, effect: built.rule.effect }, 3000).ok,
      true,
    );
    for (const id of s.order.slice(1)) {
      setHand(s, id, ['p_any_escape_move', ...s.players[id].hand.filter((x) => x !== 'p_any_escape_move')].slice(0, 4));
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_any_escape_move' }, 3000).ok, true);
    }
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.inPrison, false);
    assert.equal(s.players.p0.pos, 2, 'prison face counts as a 2-tile move');
  }
});

test('change-window build: swaps the secret rule, clears the hand, marks changeDone, waits for everyone and rejects invalid builds', () => {
  const s = setup(8);
  startRace(s, {});
  let now = 6000;
  for (let r = 1; r <= 2; r++) {
    now = playFullRound(s, 8, now);
  }
  now = playFullRound(s, 8, now, { expectTurn: false });
  assert.equal(s.step, 'change');
  const p0 = s.players.p0;
  const oldRuleId = p0.personalRuleId;
  const oldTurnOrder = s.turnOrder.slice();
  const oldLetters = turnOrderPublicLetters(s);
  const oldHand = p0.hand.slice();
  const trigger = { on: 'roll', who: 'self', faces: [3, 1] };
  const effect = { type: 'ticket', n: 2 };
  const built = buildPersonalRule(trigger, effect);
  assert.equal(built.ok, true);
  const rule = built.rule;
  assert.equal(rule.text, 'When I roll a 1 or 3, gain 2 escape tickets.');

  // Invalid builds are rejected with no state change at all.
  const beforeEvents = s.events.length;
  const beforeNotices = s.notices.length;
  for (const bad of [
    { trigger: { on: 'roll', who: 'self', faces: [1] }, effect: { type: 'ignore_prison', n: 1 } },
    { trigger: { on: 'escape', who: 'self' }, effect: { type: 'ticket_others', n: 1 } },
    { trigger, effect: { type: 'ticket', n: 3 } },
    { trigger: { on: 'roll', who: 'self', faces: [] }, effect },
  ]) {
    const res = act(s, 'p0', { type: 'build_personal_rule', ...bad }, (now += 10));
    assert.equal(res.ok, false);
    assert.ok(typeof res.error === 'string' && res.error.length > 0);
    assert.equal(p0.personalRuleId, oldRuleId);
    assert.equal(p0.changeDone, false);
    assert.deepEqual(p0.hand, oldHand);
    assert.deepEqual(s.hand.p0, oldHand);
    assert.deepEqual(Object.keys(s.customRules), []);
    assert.equal(s.events.length, beforeEvents);
    assert.equal(s.notices.length, beforeNotices);
    assert.equal(s.step, 'change');
  }

  // Valid build in the change window.
  const res = act(s, 'p0', { type: 'build_personal_rule', trigger, effect }, (now += 10));
  assert.equal(res.ok, true, res.error);
  assert.equal(p0.personalRuleId, rule.id);
  assert.equal(p0.changeDone, true);
  assert.equal(p0.hand.length, 0);
  assert.deepEqual(s.hand.p0, []);
  assert.deepEqual(s.customRules[rule.id], rule);
  assert.equal(resolvePersonalRule(s, rule.id).text, rule.text);
  // Window waits for everyone else; only one decision per player.
  assert.equal(s.step, 'change');
  const again = act(s, 'p0', { type: 'build_personal_rule', trigger, effect }, (now += 10));
  assert.equal(again.ok, false);
  assert.equal(again.error, 'You already made your rule choice for this window.');
  assert.equal(act(s, 'p0', { type: 'keep_personal_rule' }, (now += 10)).ok, false);
  assert.equal(act(s, 'p0', { type: 'change_personal_rule', ruleId: oldHand[0] }, (now += 10)).ok, false);
  // Privileged action log resolves the swapped custom rule.
  const dChange = describePlayerAction(s, 'p0', { type: 'build_personal_rule', trigger, effect });
  assert.equal(dChange.kind, 'rule');
  assert.equal(dChange.text, `built personal rule “${rule.text}” (${rule.letters} letters)`);
  // Private notice with built flag; other phones/TV never see the text.
  const mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  const changed = (mine.notices || []).find((n) => n.type === 'rule_changed');
  assert.ok(changed);
  assert.equal(changed.text, rule.text);
  assert.equal(changed.letters, rule.letters);
  assert.equal(changed.built, true);
  assert.equal(mine.you.personalRule.id, rule.id);
  assert.equal(mine.you.personalRule.text, rule.text);
  assert.equal(mine.you.personalRule.built, true);
  assert.equal(mine.you.canChangeRule, false);
  assert.equal(mine.you.canBuildRule, false);
  assert.equal(mine.you.changeDone, true);
  const other = playerView(s, 'p2', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(JSON.stringify(other).includes(rule.text), false);
  assert.equal(JSON.stringify(other).includes(rule.id), false);
  assert.equal((other.notices || []).some((n) => n.type === 'rule_changed'), false);
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(JSON.stringify(pub).includes(rule.text), false);
  assert.equal(JSON.stringify(pub).includes(rule.id), false);
  assert.equal(pub.players.every((p) => p.ruleLetters === null), true);

  // p1 also builds a custom rule; p2..p7 keep. Window closes only after all decide.
  const p1Trigger = { on: 'escape', who: 'any' };
  const p1Effect = { type: 'ticket', n: 1 };
  const p1Built = buildPersonalRule(p1Trigger, p1Effect);
  assert.equal(p1Built.ok, true);
  assert.equal(act(s, 'p1', { type: 'build_personal_rule', trigger: p1Trigger, effect: p1Effect }, (now += 10)).ok, true);
  assert.equal(s.players.p1.personalRuleId, p1Built.rule.id);
  assert.equal(s.step, 'change');
  for (const id of s.order.slice(2)) {
    assert.equal(act(s, id, { type: 'keep_personal_rule' }, (now += 10)).ok, true);
  }
  assert.equal(s.step, 'turn');
  assert.equal(s.awaitingNextRound, false);
  assert.equal(s.raceRound, 4);
  // Turn order and its public letters stay fixed (change windows never reorder).
  assert.deepEqual(s.turnOrder, oldTurnOrder);
  assert.deepEqual(turnOrderPublicLetters(s), oldLetters);
  assert.equal(s.ruleOrder.length, 8);
  // Built rules survive serialization and resolve after the window.
  const clone = JSON.parse(JSON.stringify(s));
  assert.equal(resolvePersonalRule(clone, rule.id).text, rule.text);

  // Round 4 starts automatically; the swapped built rule is live and fires on p0's roll.
  assert.equal(s.currentId, 'p0');
  s.diceQueue = ['1'];
  assert.equal(act(s, 'p0', { type: 'roll' }, (now += 10)).ok, true);
  assert.equal(s.players.p0.tickets, 2, 'built change-window rule fires (+2 tickets on a 1)');
  assert.equal(s.players.p0.pos, 1);
  // Building during a turn (draft closed, no change window) is rejected clearly.
  const cur = s.players[s.currentId];
  const wrongStep = act(s, cur.id, { type: 'build_personal_rule', trigger, effect }, (now += 10));
  assert.equal(wrongStep.ok, false);
  assert.equal(wrongStep.error, 'The personal-rule draft has already closed.');
});

test('office group-rule build: custom group rule set with ruleText/built, applies on rolls; invalid rejected without consuming the choice', () => {
  function openOfficeAtTwo(s) {
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      setHand(s, p.id, ['p_own3_move', ...p.hand.filter((x) => x !== 'p_own3_move')].slice(0, 4));
    }
    for (const id of s.order) {
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_own3_move' }, 3000).ok, true);
    }
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.step, 'office');
    assert.equal(s.pending.tile, 2);
    assert.equal(s.pending.playerId, 'p0');
  }

  // ticket_others built at the office.
  {
    const s = setup(8, { trackLength: 10 });
    openOfficeAtTwo(s);
    assert.equal(s.pending.options.groupRules.length, 2);
    // Neither offered rule nor parts -> existing error.
    const none = act(s, 'p0', { type: 'office_choice', choice: 'group_rule' }, 6100);
    assert.equal(none.ok, false);
    assert.equal(none.error, 'Choose one of the offered group rules.');
    assert.equal(
      act(s, 'p0', { type: 'office_choice', choice: 'group_rule', ruleId: 'nope' }, 6100).error,
      'Choose one of the offered group rules.',
    );

    // Invalid custom builds fail without changing state or the turn.
    const trigger = { on: 'roll', who: 'any', faces: [1] };
    const effect = { type: 'ticket_others', n: 1 };
    const badEffect = { type: 'ticket_others', n: 2 };
    const beforeEvents = s.events.length;
    for (const bad of [
      { trigger, effect: badEffect },
      { trigger: { on: 'roll', who: 'self', faces: [1] }, effect: { type: 'ticket', n: 1 } },
      { trigger, effect: { type: 'move', n: 0 } },
      { trigger: { on: 'escape', who: 'any' }, effect: { type: 'ignore_prison', n: 1 } },
      { trigger: null, effect },
    ]) {
      const res = act(s, 'p0', { type: 'office_choice', choice: 'group_rule', ...bad }, 6150);
      assert.equal(res.ok, false);
      assert.ok(typeof res.error === 'string' && res.error.length > 0);
      assert.equal(s.groupRuleId, null);
      assert.equal(s.step, 'office');
      assert.equal(s.pending.playerId, 'p0');
      assert.deepEqual(Object.keys(s.customRules), []);
      assert.equal(s.events.length, beforeEvents);
      assert.equal(s.currentId, 'p0');
    }

    // Valid custom group rule (ticket_others 1).
    const built = buildGroupRule(trigger, effect);
    assert.equal(built.ok, true);
    const rule = built.rule;
    assert.equal(rule.text, 'When anyone rolls a 1, everyone else gains 1 ticket.');
    const res = act(s, 'p0', { type: 'office_choice', choice: 'group_rule', trigger, effect }, 6200);
    assert.equal(res.ok, true, res.error);
    assert.equal(s.groupRuleId, rule.id);
    assert.equal(s.customRules[rule.id].text, rule.text);
    assert.equal(resolveGroupRule(s, rule.id).id, rule.id);
    assert.equal(resolvePersonalRule(s, rule.id), null);
    assert.equal(s.pending, null);
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, 'p1');
    const changed = s.events.filter((e) => e.type === 'group_rule_changed').at(-1);
    assert.equal(changed.ruleId, rule.id);
    assert.equal(changed.ruleText, rule.text);
    assert.equal(changed.category, 'ticket');
    assert.equal(changed.built, true);
    assert.equal(changed.byId, 'p0');
    assert.equal(changed.byName, s.players.p0.name);
    assert.equal(changed.tile, 2);
    const resolved = s.events.filter((e) => e.type === 'office_resolved').at(-1);
    assert.equal(resolved.choice, 'group_rule');
    assert.equal(resolved.tile, 2);
    assert.equal(resolved.ruleId, rule.id);
    assert.equal(resolved.built, true);
    // Public group rule object carries the built flag + text on every view.
    const pub = publicView(s, { phase: 'playing' });
    assert.deepEqual(pub.groupRule, { id: rule.id, text: rule.text, category: 'ticket', built: true });
    const other = playerView(s, 'p4', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
    assert.equal(other.groupRule.text, rule.text);
    assert.equal(other.groupRule.built, true);
    assert.ok(s.events.some((e) => e.type === 'group_rule_changed' && JSON.stringify(e).includes(rule.text)));
    // p1 rolls a 1: base 1, and everyone except p1 gains 1 ticket.
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p1', { type: 'roll' }, 7000).ok, true);
    assert.equal(s.players.p1.pos, 1);
    assert.equal(s.players.p1.tickets, 0);
    for (const p of Object.values(s.players)) {
      assert.equal(p.tickets, p.id === 'p1' ? 0 : 1, `ticket for ${p.id}`);
    }
    const gf = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'group').at(-1);
    assert.ok(gf);
    assert.equal(gf.ruleId, rule.id);
    assert.equal(gf.ruleText, rule.text);
  }
  // ignore_prison 2 built at the office is honored for the roller.
  {
    const s = setup(8, { trackLength: 10 });
    openOfficeAtTwo(s);
    const trigger = { on: 'prison', who: 'any' };
    const effect = { type: 'ignore_prison', n: 2 };
    const built = buildGroupRule(trigger, effect);
    assert.equal(built.ok, true);
    assert.equal(built.rule.text, 'When anyone rolls prison, treat it as a 2 instead.');
    const res = act(s, 'p0', { type: 'office_choice', choice: 'group_rule', trigger, effect }, 6200);
    assert.equal(res.ok, true, res.error);
    assert.equal(s.currentId, 'p1');
    // Place p1 on tile 1 so the 2-tile "prison counts as 2" move lands on tile 3 (not an office).
    s.players.p1.pos = 1;
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p1', { type: 'roll' }, 7000).ok, true);
    assert.equal(s.players.p1.inPrison, false);
    assert.equal(s.players.p1.pos, 3, 'prison face treated as a 2-tile move');
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, 'p2');
    const gf = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'group').at(-1);
    assert.equal(gf.ruleId, built.rule.id);
    assert.equal(gf.ruleText, built.rule.text);
  }
  // Offered builtin rule still wins when a valid offered ruleId is present.
  {
    const s = setup(8, { trackLength: 10 });
    openOfficeAtTwo(s);
    const offeredId = s.pending.options.groupRules[0];
    const res = act(s, 'p0', {
      type: 'office_choice',
      choice: 'group_rule',
      ruleId: offeredId,
      trigger: { on: 'roll', who: 'any', faces: [1] },
      effect: { type: 'move', n: 1 },
    }, 6200);
    assert.equal(res.ok, true, res.error);
    assert.equal(s.groupRuleId, offeredId);
    const changed = s.events.filter((e) => e.type === 'group_rule_changed').at(-1);
    assert.equal(changed.ruleId, offeredId);
    assert.equal('built' in changed, false);
    assert.equal(changed.ruleText, groupRule(offeredId).text);
  }
});

test('final result reveals built personal + group rules; describePlayerAction logs built rule text', () => {
  const s = setup(8, { trackLength: 10 });
  beginRound1(s, 2000);
  const pTrigger = { on: 'roll', who: 'self', faces: [3] };
  const pEffect = { type: 'ticket', n: 2 };
  const pBuilt = buildPersonalRule(pTrigger, pEffect);
  assert.equal(pBuilt.ok, true);
  const pRule = pBuilt.rule;
  assert.equal(pRule.text, 'When I roll a 3, gain 2 escape tickets.');
  assert.equal(act(s, 'p0', { type: 'build_personal_rule', trigger: pTrigger, effect: pEffect }, 3000).ok, true);

  // Privileged log description resolves the stored custom rule.
  const dBuild = describePlayerAction(s, 'p0', { type: 'build_personal_rule', trigger: pTrigger, effect: pEffect });
  assert.equal(dBuild.kind, 'rule');
  assert.equal(dBuild.text, `built personal rule “${pRule.text}” (${pRule.letters} letters)`);
  // Fallback to action.trigger/effect when the state does not hold the rule yet.
  {
    const fresh = setup(8);
    beginRound1(fresh, 2000);
    const dFallback = describePlayerAction(fresh, 'p0', {
      type: 'build_personal_rule',
      trigger: pTrigger,
      effect: pEffect,
    });
    assert.equal(dFallback.text, `built personal rule “${pRule.text}” (${pRule.letters} letters)`);
  }

  for (const id of s.order.slice(1)) {
    setHand(s, id, ['p_own3_move', ...s.players[id].hand.filter((x) => x !== 'p_own3_move')].slice(0, 4));
    assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_own3_move' }, 3100).ok, true);
  }
  assert.equal(s.step, 'turn');
  // p0's built rule has 26 letters vs p_own3_move's 19, so p1 starts.
  assert.equal(s.currentId, 'p1');
  // Walk p1 onto the office by rolling 2.
  s.diceQueue = ['2'];
  assert.equal(act(s, 'p1', { type: 'roll' }, 6000).ok, true);
  assert.equal(s.step, 'office');
  assert.equal(s.pending.tile, 2);
  const gTrigger = { on: 'roll', who: 'any', faces: [2] };
  const gEffect = { type: 'ticket', n: 1 };
  const gBuilt = buildGroupRule(gTrigger, gEffect);
  assert.equal(gBuilt.ok, true);
  const gRule = gBuilt.rule;
  assert.equal(gRule.text, 'When anyone rolls a 2, they gain 1 escape ticket.');
  const gRes = act(s, 'p1', { type: 'office_choice', choice: 'group_rule', trigger: gTrigger, effect: gEffect }, 6100);
  assert.equal(gRes.ok, true, gRes.error);
  assert.equal(s.groupRuleId, gRule.id);
  const dGroup = describePlayerAction(s, 'p1', {
    type: 'office_choice',
    choice: 'group_rule',
    trigger: gTrigger,
    effect: gEffect,
  });
  assert.equal(dGroup.kind, 'office');
  assert.match(dGroup.text, /changed the group rule/);
  assert.ok(dGroup.text.includes(gRule.text));
  // Builtin group-rule describe still resolves.
  const dBuiltinGroup = describePlayerAction(s, 'p1', {
    type: 'office_choice',
    choice: 'group_rule',
    ruleId: 'g_any1_move',
  });
  assert.ok(dBuiltinGroup.text.includes(groupRule('g_any1_move').text));
  // The custom group rule is public during play; the built personal rule stays hidden.
  const livePub = publicView(s, { phase: 'playing' });
  assert.equal(livePub.groupRule.text, gRule.text);
  assert.equal(livePub.groupRule.built, true);
  assert.equal(JSON.stringify(livePub).includes(pRule.text), false);
  assert.equal(JSON.stringify(livePub).includes(pRule.id), false);

  // Put everyone one tile from the finish and roll 1s until the game ends.
  for (const p of Object.values(s.players)) p.pos = 9;
  let guard = 0;
  while (!s.ended && guard++ < 40) {
    if (s.step === 'wait') {
      assert.equal(handleHostAction(s, { type: 'startRound' }, 7000 + guard * 10).ok, true);
      continue;
    }
    assert.equal(s.step, 'turn');
    const cur = s.players[s.currentId];
    s.diceQueue = ['1'];
    const rr = act(s, cur.id, { type: 'roll' }, 7000 + guard * 10);
    assert.equal(rr.ok, true, rr.error);
    if (s.step === 'office') {
      assert.equal(act(s, cur.id, { type: 'office_choice', choice: 'ticket' }, 7000 + guard * 10).ok, true);
    }
  }
  assert.equal(s.ended, true);
  assert.equal(s.result.reason, 'all_finished');
  // Final result reveals both built rules.
  assert.equal(s.result.groupRule.id, gRule.id);
  assert.equal(s.result.groupRule.text, gRule.text);
  assert.equal(s.result.groupRule.category, 'ticket');
  assert.equal(s.result.groupRule.built, true);
  assert.ok(s.result.subline.includes(gRule.text));
  const p0Row = s.result.players.find((p) => p.id === 'p0');
  assert.equal(p0Row.ruleId, pRule.id);
  assert.equal(p0Row.ruleText, pRule.text);
  assert.equal(p0Row.letters, pRule.letters);
  assert.equal(p0Row.built, true);
  assert.ok(p0Row.detail.includes(pRule.text));
  for (const row of s.result.players) assert.ok(row.ruleText && row.letters > 0);
  // Public/private ended views carry the revealed result.
  const pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.phase, 'ended');
  assert.equal(pub.result.players.find((p) => p.id === 'p0').ruleText, pRule.text);
  assert.equal(pub.result.groupRule.text, gRule.text);
  const pv = playerView(s, 'p3', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(pv.result.groupRule.text, gRule.text);
  assert.equal(pv.result.players.find((p) => p.id === 'p0').ruleText, pRule.text);
});

// ---------------------------------------------------------------------------
// START-tile prison safety (tile 0 cannot be sent to prison)
// ---------------------------------------------------------------------------

test('START tile safety: rolling prison at tile 0 keeps the racer free at 0 and emits prison_blocked', () => {
  // Free racer on tile 0 rolls prison → stays free at 0, emits prison_blocked.
  {
    const s = setup(8);
    startRace(s, {});
    const cur = s.players[s.currentId];
    assert.equal(cur.pos, 0);
    s.diceQueue = ['prison'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, false);
    assert.equal(cur.pos, 0);
    const blocked = s.events.filter((e) => e.type === 'prison_blocked').at(-1);
    assert.ok(blocked);
    assert.equal(blocked.playerId, cur.id);
    assert.equal(blocked.playerName, cur.name);
    assert.equal(blocked.reason, 'start');
    assert.equal(s.events.some((e) => e.type === 'player_imprisoned'), false);
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, s.turnOrder[1]);
    const feed = publicView(s, { phase: 'playing' }).host.feed;
    assert.ok(feed.some((l) => l.tag === 'PRISON' && /safe on START/.test(l.text)), 'feed explains the START block');
  }

  // Personal prison-trigger rules still fire on the rolled prison face while blocked at START.
  {
    const s = setup(8);
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = p.id === 'p0' ? 'p_own_prison_lose_all' : 'p_any_escape_lose1';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    assert.equal(s.currentId, 'p0'); // 37 letters < 43
    s.players.p0.tickets = 2;
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.inPrison, false, 'still on START');
    assert.equal(s.players.p0.pos, 0);
    assert.equal(s.players.p0.tickets, 0, 'prison-trigger lose_tickets still fired');
    assert.equal(s.players.p0.ruleFiredCount, 1);
    const lost = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(lost.playerId, 'p0');
    assert.equal(lost.amount, 2);
    assert.equal(lost.all, true);
    assert.equal(lost.kind, 'personal');
    assert.ok(s.events.some((e) => e.type === 'prison_blocked' && e.playerId === 'p0'));
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'personal' && e.ownerId === 'p0'));
  }

  // Group prison-trigger rules still fire while START blocks prison.
  {
    const s = setup(8);
    startRace(s, {});
    s.groupRuleId = 'g_any_prison_ticket';
    const cur = s.players[s.currentId];
    s.diceQueue = ['prison'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, false);
    assert.equal(cur.pos, 0);
    assert.equal(cur.tickets, 1);
    assert.ok(s.events.some((e) => e.type === 'prison_blocked' && e.playerId === cur.id));
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any_prison_ticket'));
  }

  // ignore_prison still works at tile 0: the prison face counts as a numeric move.
  {
    const s = setup(8);
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      const rid = p.id === 'p0' ? 'p_prison_ignore' : 'p_any_escape_move';
      setHand(s, p.id, [rid, ...p.hand.filter((x) => x !== rid)].slice(0, 4));
    }
    for (const id of s.order) assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: s.players[id].hand[0] }, 3000).ok, true);
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.inPrison, false);
    assert.equal(s.players.p0.pos, 1);
    assert.equal(s.events.some((e) => e.type === 'prison_blocked'), false);
  }

  // Past START (pos > 0) prison still applies normally.
  {
    const s = setup(8);
    startRace(s, {});
    const cur = s.players[s.currentId];
    cur.pos = 3;
    s.diceQueue = ['prison'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, true);
    assert.equal(cur.pos, 3);
    assert.equal(s.events.some((e) => e.type === 'prison_blocked'), false);
    assert.ok(s.events.some((e) => e.type === 'player_imprisoned' && e.playerId === cur.id));
  }

  // The rule is tied purely to pos === 0: moving away then retreating back to 0 is safe.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    installCustomGroupRule(s, { on: 'roll', who: 'any', faces: [1] }, { type: 'retreat', n: 2 });
    const cur = s.players.p0;
    cur.pos = 1;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 0, 'die 1→2 then retreat 2 clamps back to tile 0');
    assert.equal(cur.inPrison, false);
    // Bring the turn back to cur and roll prison: safe because pos === 0.
    s.currentId = 'p0';
    s.step = 'turn';
    s.round += 1;
    s.timer = { endsAt: 7000 + s.durations.turn, remainingMs: null, paused: false };
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 7000).ok, true);
    assert.equal(cur.inPrison, false);
    assert.equal(cur.pos, 0);
    const blocked = s.events.filter((e) => e.type === 'prison_blocked').at(-1);
    assert.equal(blocked.playerId, 'p0');
  }
});

// ---------------------------------------------------------------------------
// Rich sabotage rule library
// ---------------------------------------------------------------------------

test('rule library includes rich sabotage cards (>=32 personal, >=22 group, unique ids, sabotage category)', () => {
  assert.ok(PERSONAL_RULES.length >= 32, `personal pool has ${PERSONAL_RULES.length}`);
  assert.ok(GROUP_RULES.length >= 22, `group pool has ${GROUP_RULES.length}`);
  const all = [...PERSONAL_RULES, ...GROUP_RULES];
  const ids = all.map((r) => r.id);
  assert.equal(new Set(ids).size, ids.length, 'every rule id is unique across pools');
  const pById = new Map(PERSONAL_RULES.map((r) => [r.id, r]));
  const gById = new Map(GROUP_RULES.map((r) => [r.id, r]));
  // Existing pool cards are all kept.
  for (const id of [
    'p_own1_move', 'p_own2_move', 'p_own3_ticket', 'p_own3_move', 'p_own12_move', 'p_any1_move',
    'p_any2_move', 'p_any3_ticket', 'p_prison_ticket', 'p_any_prison_ticket', 'p_prison_ignore',
    'p_escape_move', 'p_office_ticket', 'p_any_escape_move', 'p_own1_ticket', 'p_any1_ticket',
  ]) {
    assert.ok(pById.has(id), `existing personal card kept: ${id}`);
  }
  for (const id of [
    'g_any1_move', 'g_any2_ticket', 'g_any3_move', 'g_any23_move', 'g_any_prison_ticket',
    'g_any_escape_move2', 'g_any_office_ticket', 'g_any1_others_ticket', 'g_any_prison_ignore',
  ]) {
    assert.ok(gById.has(id), `existing group card kept: ${id}`);
  }
  const personalSabotage = {
    p_any1_retreat1: 'When anyone rolls a 1, they retreat 1 tile.',
    p_any2_retreat1: 'When anyone rolls a 2, they retreat 1 tile.',
    p_any3_retreat2: 'When anyone rolls a 3, they retreat 2 tiles.',
    p_any3_lose_all: 'When anyone rolls a 3, they lose all their escape tickets.',
    p_any2_lose1: 'When anyone rolls a 2, they lose 1 escape ticket.',
    p_any_prison_lose_all: 'When anyone rolls prison, they lose all their escape tickets.',
    p_any_office_lose1: 'When anyone lands on an office, they lose 1 escape ticket.',
    p_any1_skip: 'When anyone rolls a 1, they miss their next turn.',
    p_any_prison_skip: 'When anyone rolls prison, they miss their next turn.',
    p_any3_steal: 'When anyone rolls a 3, I steal 1 escape ticket from them.',
    p_any2_steal: 'When anyone rolls a 2, I steal 1 escape ticket from them.',
    p_own1_retreat: 'When I roll a 1, retreat 1 tile.',
    p_own1_lose_all: 'When I roll a 1, lose all my escape tickets.',
    p_own2_skip: 'When I roll a 2, miss my next turn.',
    p_own_prison_lose_all: 'When I roll prison, lose all my escape tickets.',
    p_any_escape_lose1: 'When anyone escapes prison, they lose 1 escape ticket.',
  };
  for (const [id, text] of Object.entries(personalSabotage)) {
    const card = pById.get(id);
    assert.ok(card, `missing personal card ${id}`);
    assert.equal(card.text, text);
    assert.equal(card.category, 'sabotage');
    assert.equal(card.letters, letterCount(text));
  }
  const groupSabotage = {
    g_any1_retreat1: 'When anyone rolls a 1, they retreat 1 tile.',
    g_any2_retreat1: 'When anyone rolls a 2, they retreat 1 tile.',
    g_any3_retreat2: 'When anyone rolls a 3, they retreat 2 tiles.',
    g_any2_lose_all: 'When anyone rolls a 2, they lose all their escape tickets.',
    g_any3_lose1: 'When anyone rolls a 3, they lose 1 escape ticket.',
    g_any_prison_lose_all: 'When anyone rolls prison, they lose all their escape tickets.',
    g_any_office_lose1: 'When anyone lands on an office, they lose 1 escape ticket.',
    g_any1_skip: 'When anyone rolls a 1, they miss their next turn.',
    g_any_prison_skip: 'When anyone rolls prison, they miss their next turn.',
    g_any_office_skip: 'When anyone lands on an office, they miss their next turn.',
    g_any2_others_lose1: 'When anyone rolls a 2, everyone else loses 1 escape ticket.',
    g_any_escape_lose1: 'When anyone escapes prison, they lose 1 escape ticket.',
  };
  for (const [id, text] of Object.entries(groupSabotage)) {
    const card = gById.get(id);
    assert.ok(card, `missing group card ${id}`);
    assert.equal(card.text, text);
    assert.equal(card.category, 'sabotage');
    assert.equal(card.letters, letterCount(text));
  }
  // Richer ignore-prison group card is kept in the prison category with n=2.
  const ignore2 = gById.get('g_any_prison_ignore2');
  assert.ok(ignore2);
  assert.equal(ignore2.text, 'When anyone rolls prison, treat it as a 2 instead.');
  assert.equal(ignore2.category, 'prison');
  assert.deepEqual(ignore2.effect, { type: 'ignore_prison', n: 2 });
  // Every sabotage card round-trips through the builder with the same canonical text/category.
  for (const r of [...PERSONAL_RULES, ...GROUP_RULES]) {
    if (r.category !== 'sabotage') continue;
    const built = PERSONAL_RULES.includes(r)
      ? buildPersonalRule(r.trigger, r.effect)
      : buildGroupRule(r.trigger, r.effect);
    assert.equal(built.ok, true, `${r.id}: ${built.error}`);
    assert.equal(built.rule.text, r.text);
    assert.equal(built.rule.category, 'sabotage');
    assert.equal(built.rule.letters, r.letters);
  }
  assert.ok(PERSONAL_RULES.filter((r) => r.category === 'sabotage').length >= 16);
  assert.ok(GROUP_RULES.filter((r) => r.category === 'sabotage').length >= 12);
  assert.equal(cardCategoryLabel('sabotage'), 'Sabotage');
  assert.equal(cardCategoryLabel('move'), 'Movement');
  assert.equal(cardCategoryLabel('ticket'), 'Tickets');
  assert.equal(cardCategoryLabel('prison'), 'Prison');
  assert.equal(cardCategoryLabel('unknown'), 'Rule');
});

// ---------------------------------------------------------------------------
// Sabotage: retreat
// ---------------------------------------------------------------------------

test('retreat: personal any hits the roller, personal self hits the owner, group hits the roller', () => {
  // Personal who:'any' → the roller retreats; the owner stays put.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any1_retreat1' }));
    const p0 = s.players.p0;
    const p1 = s.players.p1;
    assert.equal(s.currentId, 'p0');
    p0.pos = 4;
    p1.pos = 2;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 4, 'die 1 (4→5) then retreat 1 → back to 4');
    assert.equal(p1.pos, 2, 'any-retreat owner is not moved');
    const ev = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(ev.playerId, 'p0');
    assert.equal(ev.playerName, p0.name);
    assert.equal(ev.from, 5);
    assert.equal(ev.to, 4);
    assert.equal(ev.amount, 1);
    assert.equal(ev.kind, 'personal');
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'personal' && e.ownerId === 'p1'));
    // Personal rule identity/text never leaks (events, public view, other phone, feed).
    const card = personalRule('p_any1_retreat1');
    assert.equal(JSON.stringify(s.events).includes(card.text), false);
    assert.equal(JSON.stringify(s.events).includes(card.id), false);
    assert.equal(JSON.stringify(publicView(s, { phase: 'playing' })).includes(card.text), false);
    const other = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
    assert.equal(JSON.stringify(other).includes(card.text), false);
    const feed = publicView(s, { phase: 'playing' }).host.feed;
    assert.ok(feed.some((l) => l.tag === 'SABOTAGE' && /retreat/.test(l.text) && l.text.includes(p0.name)));
  }

  // Personal who:'self' → owner retreats on their own roll.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own1_retreat' }));
    assert.equal(s.currentId, 'p0');
    s.players.p0.pos = 4;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 4);
    const ev = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(ev.playerId, 'p0');
    assert.equal(ev.from, 5);
    assert.equal(ev.to, 4);
    assert.equal(ev.amount, 1);
    assert.equal(ev.kind, 'personal');
  }

  // Group → the roller retreats (retreat 2).
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    s.groupRuleId = 'g_any3_retreat2';
    const cur = s.players.p0;
    cur.pos = 5;
    s.diceQueue = ['3'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 6, 'die 3 (5→8) then retreat 2 → 6');
    const ev = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(ev.playerId, 'p0');
    assert.equal(ev.from, 8);
    assert.equal(ev.to, 6);
    assert.equal(ev.amount, 2);
    assert.equal(ev.kind, 'group');
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any3_retreat2'));
  }

  // Floor 0: retreat 2 from tile 1 clamps at 0 and reports the actual amount (1).
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    installCustomGroupRule(s, { on: 'roll', who: 'any', faces: [1] }, { type: 'retreat', n: 2 });
    const cur = s.players.p0;
    cur.pos = 0;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 0);
    const ev = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(ev.from, 1);
    assert.equal(ev.to, 0);
    assert.equal(ev.amount, 1, 'never moves below 0; amount is the actual retreat');
    assert.equal(ev.kind, 'group');
  }
});

test('retreat: ignores finished / inPrison targets, no event when position is unchanged, works on escape rules', () => {
  // No event when the retreat would not change position (already at 0); rule_fired still fires.
  {
    const s = setup(8);
    startRace(s, rulesMap({}));
    installCustomGroupRule(s, { on: 'prison', who: 'any' }, { type: 'retreat', n: 2 });
    const cur = s.players.p0; // pos 0 → prison is blocked at START anyway
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 0);
    assert.equal(s.events.some((e) => e.type === 'rule_retreat'), false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group'));
    assert.ok(s.events.some((e) => e.type === 'prison_blocked'));
  }

  // Target that becomes imprisoned by the die resolution is ignored by retreats.
  {
    const s = setup(8);
    startRace(s, rulesMap({}));
    installCustomGroupRule(s, { on: 'prison', who: 'any' }, { type: 'retreat', n: 2 });
    const cur = s.players.p0;
    cur.pos = 3;
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, true);
    assert.equal(cur.pos, 3);
    assert.equal(s.events.some((e) => e.type === 'rule_retreat'), false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group'));
  }

  // A prisoner rolling a number is ignored by retreats.
  {
    const s = setup(8);
    startRace(s, rulesMap({}));
    installCustomGroupRule(s, { on: 'roll', who: 'any', faces: [1] }, { type: 'retreat', n: 1 });
    const cur = s.players.p0;
    cur.pos = 3;
    cur.inPrison = true;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, true);
    assert.equal(cur.pos, 3);
    assert.equal(s.events.some((e) => e.type === 'rule_retreat'), false);
  }

  // A target that finished during die movement is ignored by retreats.
  {
    const s = setup(8);
    startRace(s, rulesMap({ p0: 'p_own1_retreat' }));
    const p0 = s.players.p0;
    assert.equal(s.currentId, 'p0');
    p0.pos = 9;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.finished, true);
    assert.equal(p0.pos, 10);
    assert.equal(s.events.some((e) => e.type === 'rule_retreat'), false);
    const fin = s.events.filter((e) => e.type === 'player_finished').at(-1);
    assert.equal(fin.from, 9);
    assert.equal(fin.to, 10);
  }

  // Escape roll: prisoner is released BEFORE the escape-trigger retreat applies.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    const rule = installCustomPersonalRule(s, 'p0', { on: 'escape', who: 'self' }, { type: 'retreat', n: 2 });
    assert.equal(rule.text, 'When I escape prison, retreat 2 tiles.');
    assert.equal(rule.category, 'sabotage');
    const p0 = s.players.p0;
    p0.inPrison = true;
    p0.pos = 3;
    s.diceQueue = ['escape', '1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.inPrison, false);
    assert.equal(p0.pos, 2, 'released at 3 → retreat 2 → tile 1 → bonus roll 1 → tile 2');
    const retreat = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(retreat.playerId, 'p0');
    assert.equal(retreat.from, 3);
    assert.equal(retreat.to, 1);
    assert.equal(retreat.amount, 2);
    assert.equal(retreat.kind, 'personal');
    const escapeEv = s.events.find((e) => e.type === 'prison_escape' && e.via === 'roll');
    assert.ok(escapeEv);
    assert.ok(escapeEv.id < retreat.id, 'retreat applied after the prisoner is freed');
    const extraRoll = s.events.filter((e) => e.type === 'die_move').at(-1);
    assert.equal(extraRoll.from, 1);
    assert.equal(extraRoll.to, 2);
    assert.ok(retreat.id < extraRoll.id, 'retreat applies before the immediate escape roll');
  }

  // Ticket escape: ticket is spent first, then the escape-trigger retreat applies before the roll.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}, 'p_own3_move'));
    const rule = installCustomGroupRule(s, { on: 'escape', who: 'any' }, { type: 'retreat', n: 1 });
    assert.equal(rule.text, 'When anyone escapes prison, they retreat 1 tile.');
    const p0 = s.players.p0;
    p0.inPrison = true;
    p0.pos = 3;
    p0.tickets = 2;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'escape' }, 6000).ok, true);
    assert.equal(p0.inPrison, false);
    assert.equal(p0.tickets, 1);
    assert.equal(p0.pos, 3, 'released at 3 → retreat 1 → tile 2 → roll 1 → tile 3');
    const retreat = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(retreat.from, 3);
    assert.equal(retreat.to, 2);
    assert.equal(retreat.amount, 1);
    assert.equal(retreat.kind, 'group');
    const escapeEv = s.events.find((e) => e.type === 'prison_escape' && e.via === 'ticket');
    assert.ok(escapeEv.id < retreat.id, 'retreat applied after the ticket escape frees the prisoner');
    const extraMove = s.events.filter((e) => e.type === 'die_move').at(-1);
    assert.ok(retreat.id < extraMove.id);
  }
});

test('retreat cancels die-rolled office landings; a retreat onto an office grants no benefit', () => {
  // Die lands on office tile 2, then a personal any-retreat moves the roller off → no office.
  {
    const s = setup(8);
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any2_retreat1' }));
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 1, 'die 0→2 (office) then retreat 1 → 1');
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, 'p1');
    assert.equal(s.events.some((e) => e.type === 'office_landed'), false);
    assert.ok(s.events.some((e) => e.type === 'rule_retreat' && e.playerId === 'p0' && e.from === 2 && e.to === 1));
  }

  // Die lands on office tile 2, then a positive rule move moves the roller off → no office.
  {
    const s = setup(8);
    startRace(s, rulesMap({ p0: 'p_own1_move' }));
    assert.equal(s.currentId, 'p0');
    s.players.p0.pos = 1;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 3, 'die 1→2 (office) + rule +1 → 3');
    assert.equal(s.step, 'turn');
    assert.equal(s.events.some((e) => e.type === 'office_landed'), false);
  }

  // Retreat moves the roller ONTO an office from a non-office die move → still no office benefit.
  {
    const s = setup(8);
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any_office_lose1', p2: 'p_any2_retreat1' }));
    assert.equal(s.currentId, 'p0');
    const p0 = s.players.p0;
    p0.pos = 4;
    p0.tickets = 1;
    s.diceQueue = ['2']; // die 4→6, retreat 1 → 5 (office)
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 5);
    assert.equal(p0.tickets, 1, 'office-trigger rule did not fire for a retreat landing');
    assert.equal(s.step, 'turn');
    assert.equal(s.events.some((e) => e.type === 'office_landed'), false);
    assert.equal(s.events.some((e) => e.type === 'rule_fired' && e.ownerId === 'p1'), false);
    const retreat = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(retreat.from, 6);
    assert.equal(retreat.to, 5);
  }

  // Office-trigger retreat moves the roller off the office → office choice is cancelled.
  {
    const s = setup(8);
    startRace(s, rulesMap({ p0: 'p_own3_move' }));
    const rule = installCustomPersonalRule(s, 'p1', { on: 'office', who: 'any' }, { type: 'retreat', n: 1 });
    assert.equal(rule.text, 'When anyone lands on an office, they retreat 1 tile.');
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['2']; // die 0→2 (office)
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 1, 'office trigger retreated the roller off tile 2');
    assert.equal(s.step, 'turn');
    assert.equal(s.pending, null);
    assert.equal(s.events.some((e) => e.type === 'office_landed'), false);
    const retreat = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(retreat.playerId, 'p0');
    assert.equal(retreat.from, 2);
    assert.equal(retreat.to, 1);
    assert.equal(retreat.kind, 'personal');
  }
});

// ---------------------------------------------------------------------------
// Sabotage: lose_tickets / lose_tickets_others
// ---------------------------------------------------------------------------

test('lose_tickets: personal any hits the roller, self hits the owner, all/1/2 caps, zero guard, office trigger', () => {
  // Personal any: another player's rule makes the roller lose 1 ticket; owner unaffected.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any2_lose1' }));
    const p0 = s.players.p0;
    const p1 = s.players.p1;
    assert.equal(s.currentId, 'p0');
    p0.pos = 2;
    p0.tickets = 3;
    p1.tickets = 2;
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 4);
    assert.equal(p0.tickets, 2);
    assert.equal(p1.tickets, 2, 'owner unaffected by an any-trigger lose_tickets rule');
    const ev = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(ev.playerId, 'p0');
    assert.equal(ev.playerName, p0.name);
    assert.equal(ev.amount, 1);
    assert.equal(ev.all, false);
    assert.equal(ev.kind, 'personal');
    assert.equal('sourceId' in ev, false, 'personal rule id stays secret');
    assert.equal('sourceName' in ev, false, 'personal rule text stays secret');
    assert.equal(JSON.stringify(s.events).includes(personalRule('p_any2_lose1').text), false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'personal' && e.ownerId === 'p1'));
    const feed = publicView(s, { phase: 'playing' }).host.feed;
    assert.ok(feed.some((l) => l.tag === 'SABOTAGE' && l.text.includes(p0.name) && /lost 1 escape ticket/.test(l.text)));
  }

  // Personal self: lose all tickets, then a zero-ticket firing emits no tickets_lost but still fires.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own1_lose_all' }));
    const p0 = s.players.p0;
    assert.equal(s.currentId, 'p0');
    p0.tickets = 3;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 1);
    assert.equal(p0.tickets, 0);
    const ev = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(ev.playerId, 'p0');
    assert.equal(ev.amount, 3);
    assert.equal(ev.all, true);
    assert.equal(ev.kind, 'personal');
    assert.equal('sourceId' in ev, false);
    // Fire again with zero tickets: rule_fired still fires, no new tickets_lost event.
    const lostBefore = s.events.filter((e) => e.type === 'tickets_lost').length;
    const firedBefore = p0.ruleFiredCount;
    s.currentId = 'p0';
    s.step = 'turn';
    s.round += 1;
    s.timer = { endsAt: 7000 + s.durations.turn, remainingMs: null, paused: false };
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 7000).ok, true);
    assert.equal(p0.pos, 2);
    assert.equal(p0.tickets, 0, 'never below 0');
    assert.equal(s.events.filter((e) => e.type === 'tickets_lost').length, lostBefore);
    assert.equal(p0.ruleFiredCount, firedBefore + 1);
  }

  // Lose exactly 2 (built personal, any-roll), capped at available tickets.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move' }));
    const rule = installCustomPersonalRule(s, 'p1', { on: 'roll', who: 'any', faces: [2] }, { type: 'lose_tickets', n: 2 });
    assert.equal(rule.text, 'When anyone rolls a 2, they lose 2 escape tickets.');
    assert.equal(rule.category, 'sabotage');
    const p0 = s.players.p0;
    assert.equal(s.currentId, 'p0');
    p0.pos = 4;
    p0.tickets = 5;
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 6);
    assert.equal(p0.tickets, 3);
    let ev = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(ev.amount, 2);
    assert.equal(ev.all, false);
    assert.equal(ev.kind, 'personal');
    // Cap: only 1 ticket left → loses 1.
    p0.pos = 8;
    p0.tickets = 1;
    s.currentId = 'p0';
    s.step = 'turn';
    s.round += 1;
    s.timer = { endsAt: 7000 + s.durations.turn, remainingMs: null, paused: false };
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 7000).ok, true);
    assert.equal(p0.pos, 10);
    assert.equal(p0.tickets, 0);
    ev = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(ev.amount, 1);
    assert.equal(ev.all, false);
    assert.equal(JSON.stringify(s.events).includes(rule.text), false);
  }

  // Group lose_tickets (1 and all) target the roller and expose public source fields.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    s.groupRuleId = 'g_any3_lose1';
    const cur = s.players.p0;
    cur.pos = 1;
    cur.tickets = 2;
    s.diceQueue = ['3'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 4);
    assert.equal(cur.tickets, 1);
    const ev = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(ev.playerId, 'p0');
    assert.equal(ev.amount, 1);
    assert.equal(ev.all, false);
    assert.equal(ev.kind, 'group');
    assert.equal(ev.sourceId, 'g_any3_lose1');
    assert.equal(ev.sourceName, groupRule('g_any3_lose1').text);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any3_lose1'));
  }
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    s.groupRuleId = 'g_any2_lose_all';
    const cur = s.players.p0;
    cur.pos = 2;
    cur.tickets = 2;
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 4);
    assert.equal(cur.tickets, 0);
    const ev = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(ev.amount, 2);
    assert.equal(ev.all, true);
    assert.equal(ev.kind, 'group');
    assert.equal(ev.sourceId, 'g_any2_lose_all');
  }

  // Office-trigger lose_tickets fires only on a die-rolled office landing (and targets the roller).
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any_office_lose1' }));
    const p0 = s.players.p0;
    assert.equal(s.currentId, 'p0');
    p0.pos = 1;
    p0.tickets = 2;
    s.diceQueue = ['2']; // die lands on office tile 3
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 3);
    assert.equal(p0.tickets, 1);
    const lost = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(lost.playerId, 'p0');
    assert.equal(lost.amount, 1);
    assert.equal(lost.kind, 'personal');
    assert.equal(s.step, 'office');
    assert.equal(s.pending.tile, 3);
  }
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    s.groupRuleId = 'g_any_office_lose1';
    const cur = s.players.p0;
    cur.pos = 1;
    cur.tickets = 1;
    s.diceQueue = ['2']; // die lands on office tile 3
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 3);
    assert.equal(cur.tickets, 0);
    const lost = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(lost.amount, 1);
    assert.equal(lost.kind, 'group');
    assert.equal(lost.sourceId, 'g_any_office_lose1');
    assert.equal(s.step, 'office');
  }
});

test('lose_tickets_others: everyone except the roller loses 1 ticket; individual events for affected players only', () => {
  const s = setup(8, { trackLength: 14 });
  startRace(s, rulesMap({}));
  s.groupRuleId = 'g_any2_others_lose1';
  const p0 = s.players.p0;
  p0.pos = 2;
  p0.tickets = 2;
  s.players.p1.tickets = 0;
  s.players.p2.tickets = 1;
  s.players.p3.tickets = 2;
  s.players.p4.tickets = 5;
  s.players.p5.tickets = 0;
  s.players.p6.tickets = 3;
  s.players.p7.tickets = 4;
  s.players.p7.finished = true; // finished racers are not affected
  assert.equal(s.currentId, 'p0');
  s.diceQueue = ['2'];
  assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
  assert.equal(p0.pos, 4);
  assert.equal(p0.tickets, 2, 'the roller keeps their tickets');
  assert.equal(s.players.p1.tickets, 0);
  assert.equal(s.players.p2.tickets, 0);
  assert.equal(s.players.p3.tickets, 1);
  assert.equal(s.players.p4.tickets, 4);
  assert.equal(s.players.p5.tickets, 0);
  assert.equal(s.players.p6.tickets, 2);
  assert.equal(s.players.p7.tickets, 4, 'finished player is ignored');
  const lost = s.events.filter((e) => e.type === 'tickets_lost');
  assert.deepEqual(lost.map((e) => e.playerId), ['p2', 'p3', 'p4', 'p6']);
  for (const ev of lost) {
    assert.equal(ev.amount, 1);
    assert.equal(ev.all, false);
    assert.equal(ev.kind, 'group');
    assert.equal(ev.via, 'others');
    assert.equal(ev.sourceId, 'g_any2_others_lose1');
    assert.equal(ev.sourceName, groupRule('g_any2_others_lose1').text);
  }
  assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any2_others_lose1'));
  const feed = publicView(s, { phase: 'playing' }).host.feed;
  assert.ok(feed.some((l) => l.tag === 'SABOTAGE' && l.text.includes(s.players.p2.name)));
});

test('sabotage ignores finished targets: no tickets_lost / turn_skip_set for a finished roller (rule_fired still fires)', () => {
  // lose_tickets with a finished roller
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    s.groupRuleId = 'g_any3_lose1';
    const p0 = s.players.p0;
    p0.pos = 14;
    p0.finished = true;
    p0.finishedAt = 5000;
    p0.finishOrder = 1;
    s.finishOrder = ['p0'];
    p0.tickets = 2;
    s.diceQueue = ['3'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.tickets, 2);
    assert.equal(s.events.some((e) => e.type === 'tickets_lost'), false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group'));
  }
  // skip_turn with a finished roller
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    installCustomGroupRule(s, { on: 'roll', who: 'any', faces: [3] }, { type: 'skip_turn', n: 1 });
    const p0 = s.players.p0;
    p0.pos = 14;
    p0.finished = true;
    p0.finishedAt = 5000;
    p0.finishOrder = 1;
    s.finishOrder = ['p0'];
    s.diceQueue = ['3'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.skipTurns, 0);
    assert.equal(s.events.some((e) => e.type === 'turn_skip_set'), false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group'));
  }
});

// ---------------------------------------------------------------------------
// Sabotage: steal_ticket
// ---------------------------------------------------------------------------

test('steal_ticket: owner steals 1 ticket from the roller; caps at 1; self/zero no-op; no gained/lost events', () => {
  // Built personal who:'any' steal: p1 steals from roller p0.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move' }));
    const rule = installCustomPersonalRule(s, 'p1', { on: 'roll', who: 'any', faces: [1] }, { type: 'steal_ticket', n: 1 });
    assert.equal(rule.text, 'When anyone rolls a 1, I steal 1 escape ticket from them.');
    assert.equal(rule.category, 'sabotage');
    const p0 = s.players.p0;
    const p1 = s.players.p1;
    assert.equal(s.currentId, 'p0');
    p0.tickets = 2;
    p1.tickets = 0;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 1);
    assert.equal(p0.tickets, 1);
    assert.equal(p1.tickets, 1);
    const ev = s.events.filter((e) => e.type === 'ticket_stolen').at(-1);
    assert.equal(ev.fromId, 'p0');
    assert.equal(ev.fromName, p0.name);
    assert.equal(ev.toId, 'p1');
    assert.equal(ev.toName, p1.name);
    assert.equal(ev.amount, 1);
    assert.equal(ev.kind, 'personal');
    // A steal never also emits ticket_gained / tickets_lost.
    assert.equal(s.events.some((e) => e.type === 'ticket_gained'), false);
    assert.equal(s.events.some((e) => e.type === 'tickets_lost'), false);
    // Secret source: personal rule text/id never appears in events, public view, or the victim's phone.
    assert.equal(JSON.stringify(s.events).includes(rule.text), false);
    assert.equal(JSON.stringify(s.events).includes(rule.id), false);
    const victimView = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
    assert.equal(JSON.stringify(victimView).includes(rule.text), false);
    assert.equal((victimView.notices || []).some((n) => n.type === 'rule_fired'), false, 'victim gets no thief notice');
    const feed = publicView(s, { phase: 'playing' }).host.feed;
    assert.ok(feed.some((l) => l.tag === 'SABOTAGE' && l.text.includes(p1.name) && l.text.includes(p0.name)));
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'personal' && e.ownerId === 'p1'));
  }

  // Victim has 0 tickets: no transfer and no event, but rule_fired still fires.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move' }));
    installCustomPersonalRule(s, 'p1', { on: 'roll', who: 'any', faces: [1] }, { type: 'steal_ticket', n: 1 });
    const p0 = s.players.p0;
    const p1 = s.players.p1;
    p0.tickets = 0;
    p1.tickets = 0;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 1);
    assert.equal(p0.tickets, 0);
    assert.equal(p1.tickets, 0);
    assert.equal(s.events.some((e) => e.type === 'ticket_stolen'), false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'personal' && e.ownerId === 'p1'));
  }

  // Roller === owner: personal who:'any' rules never apply to the owner who set them.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move' }));
    installCustomPersonalRule(s, 'p0', { on: 'roll', who: 'any', faces: [1] }, { type: 'steal_ticket', n: 1 });
    const p0 = s.players.p0;
    p0.tickets = 2;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.tickets, 2);
    assert.equal(s.events.some((e) => e.type === 'ticket_stolen'), false);
    assert.equal(p0.ruleFiredCount, 0);
  }

  // Two thieves in registration order: the first steals the only ticket, the second finds 0.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(
      s,
      rulesMap({ p0: 'p_own3_move', p1: 'p_any2_steal', p2: 'p_any2_steal' }),
      ['p1', 'p2', 'p0', 'p3', 'p4', 'p5', 'p6', 'p7'],
    );
    assert.equal(s.currentId, 'p0');
    const p0 = s.players.p0;
    p0.pos = 2;
    p0.tickets = 1;
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.tickets, 0);
    assert.equal(s.players.p1.tickets, 1);
    assert.equal(s.players.p2.tickets, 0);
    const stolen = s.events.filter((e) => e.type === 'ticket_stolen');
    assert.equal(stolen.length, 1);
    assert.equal(stolen[0].toId, 'p1');
    assert.equal(stolen[0].amount, 1);
    const fired = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'personal').map((e) => e.ownerId);
    assert.deepEqual(fired.slice(0, 2), ['p1', 'p2']);
  }

  // Curated p_any3_steal works and caps at 1 even when the victim holds several tickets.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any3_steal' }));
    assert.equal(s.currentId, 'p0');
    const p0 = s.players.p0;
    const p1 = s.players.p1;
    p0.pos = 1;
    p0.tickets = 3;
    s.diceQueue = ['3'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 5, 'base 3 + p_own3_move 1 extra');
    assert.equal(p0.tickets, 2);
    assert.equal(p1.tickets, 1);
    const ev = s.events.filter((e) => e.type === 'ticket_stolen').at(-1);
    assert.equal(ev.fromId, 'p0');
    assert.equal(ev.toId, 'p1');
    assert.equal(ev.amount, 1);
  }
});

// ---------------------------------------------------------------------------
// Escape-trigger lose_tickets
// ---------------------------------------------------------------------------

test('escape-trigger lose_tickets works for roll escape and ticket escape; ticket is spent first', () => {
  // Roll escape: escape rules fire on the rolled escape face; prisoner is released and loses 1 ticket.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}, 'p_own3_move'));
    s.groupRuleId = 'g_any_escape_lose1';
    const p0 = s.players.p0;
    p0.pos = 3;
    p0.inPrison = true;
    p0.tickets = 1;
    s.diceQueue = ['escape', '1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.inPrison, false);
    assert.equal(p0.tickets, 0);
    assert.equal(p0.pos, 4, 'released at tile 3, no retreat, extra roll 1 → tile 4');
    const lost = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(lost.playerId, 'p0');
    assert.equal(lost.amount, 1);
    assert.equal(lost.all, false);
    assert.equal(lost.kind, 'group');
    assert.equal(lost.sourceId, 'g_any_escape_lose1');
    assert.ok(s.events.some((e) => e.type === 'prison_escape' && e.via === 'roll'));
  }

  // Ticket escape: the spent ticket is deducted BEFORE escape rules fire (2 → 1 → 0).
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}, 'p_own3_move'));
    s.groupRuleId = 'g_any_escape_lose1';
    const p0 = s.players.p0;
    p0.pos = 4;
    p0.inPrison = true;
    p0.tickets = 2;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'escape' }, 6000).ok, true);
    assert.equal(p0.inPrison, false);
    assert.equal(p0.tickets, 0, '1 spent on the ticket + 1 lost to the escape rule');
    assert.equal(p0.pos, 5, 'extra roll 1 from tile 4');
    const lost = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(lost.playerId, 'p0');
    assert.equal(lost.amount, 1);
    assert.equal(lost.kind, 'group');
    assert.equal(lost.sourceId, 'g_any_escape_lose1');
    assert.ok(s.events.some((e) => e.type === 'prison_escape' && e.via === 'ticket'));
  }

  // Ticket escape with only 1 ticket: after spending it, the escape rule finds 0 → no tickets_lost, rule_fired fires.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}, 'p_own3_move'));
    s.groupRuleId = 'g_any_escape_lose1';
    const p0 = s.players.p0;
    p0.pos = 4;
    p0.inPrison = true;
    p0.tickets = 1;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'escape' }, 6000).ok, true);
    assert.equal(p0.tickets, 0);
    assert.equal(p0.pos, 5);
    assert.equal(s.events.some((e) => e.type === 'tickets_lost'), false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any_escape_lose1'));
  }

  // Personal p_any_escape_lose1: owner p1's card makes the escaping roller lose 1 ticket.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any_escape_lose1' }, 'p_own3_move'));
    assert.equal(s.currentId, 'p0');
    const p0 = s.players.p0;
    const p1 = s.players.p1;
    p0.pos = 4;
    p0.inPrison = true;
    p0.tickets = 2;
    p1.tickets = 1;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'escape' }, 6000).ok, true);
    assert.equal(p0.tickets, 0, 'spent 1, lost 1');
    assert.equal(p1.tickets, 1, 'the owner does not lose a ticket');
    assert.equal(p0.pos, 5);
    const lost = s.events.filter((e) => e.type === 'tickets_lost').at(-1);
    assert.equal(lost.playerId, 'p0');
    assert.equal(lost.amount, 1);
    assert.equal(lost.all, false);
    assert.equal(lost.kind, 'personal');
    assert.equal('sourceId' in lost, false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'personal' && e.ownerId === 'p1'));
    assert.equal(JSON.stringify(s.events).includes(personalRule('p_any_escape_lose1').text), false);
  }
});

// ---------------------------------------------------------------------------
// Sabotage: skip_turn
// ---------------------------------------------------------------------------

test('skip_turn: a skipped turn is consumed at turn start, counts as acted, keeps the host gate, and updates views', () => {
  const s = setup(8, { trackLength: 14 });
  startRace(s, rulesMap({ p0: 'p_own2_skip' }));
  let now = 6000;
  const p0 = s.players.p0;
  assert.equal(s.currentId, 'p0');
  p0.pos = 2;
  s.diceQueue = ['2'];
  assert.equal(act(s, 'p0', { type: 'roll' }, (now += 10)).ok, true);
  assert.equal(p0.pos, 4);
  assert.equal(p0.skipTurns, 1);
  assert.equal(s.currentId, 'p1');
  const setEv = s.events.filter((e) => e.type === 'turn_skip_set').at(-1);
  assert.equal(setEv.playerId, 'p0');
  assert.equal(setEv.playerName, p0.name);
  assert.equal(setEv.amount, 1);
  assert.equal(setEv.turns, 1);
  assert.equal(setEv.kind, 'personal');
  assert.equal('sourceId' in setEv, false, 'personal rule id stays secret');
  assert.equal('sourceName' in setEv, false, 'personal rule text stays secret');
  assert.equal(JSON.stringify(setEv).includes(personalRule('p_own2_skip').text), false);
  // Public + private views expose skipTurns.
  let pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.players.find((p) => p.id === 'p0').skipTurns, 1);
  assert.equal(pub.turnOrder.find((t) => t.id === 'p0').skipTurns, 1);
  assert.equal(pub.host.roster.find((r) => r.name === p0.name).skipTurns, 1);
  assert.ok(pub.host.feed.some((l) => l.tag === 'SABOTAGE' && l.text.includes(p0.name)));
  let mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(mine.you.skipTurns, 1);
  // Rest of round 1: p1..p7 hold their turns → Round 2 starts automatically and p0 is skipped!
  now = playFullRound(s, 7, now);
  assert.equal(s.raceRound, 2);
  assert.equal(s.step, 'turn');
  assert.equal(s.currentId, 'p1');
  assert.equal(p0.skipTurns, 0);
  assert.deepEqual(s.roundActed, ['p0']);
  const skipped = s.events.filter((e) => e.type === 'turn_skipped').at(-1);
  assert.ok(skipped);
  assert.equal(skipped.playerId, 'p0');
  assert.equal(skipped.playerName, p0.name);
  assert.equal(skipped.turnsLeft, 0);
  assert.equal(skipped.raceRound, 2);
  assert.equal(skipped.round, s.round - 1, 'the skipped turn consumed one round increment before p1 started');
  // The skip event is immediately followed by p1's turn_started; no timer runs for the skipped player.
  const afterSet = s.events.filter((e) => e.id > setEv.id);
  const skipIdx = afterSet.findIndex((e) => e.type === 'turn_skipped');
  assert.ok(skipIdx >= 0);
  assert.equal(afterSet[skipIdx + 1].type, 'turn_started');
  assert.equal(afterSet[skipIdx + 1].playerId, 'p1');
  assert.equal(afterSet.some((e) => e.type === 'turn_started' && e.playerId === 'p0' && e.raceRound === 2), false);
  assert.ok(s.timer.endsAt > now, 'p1 has a running turn timer');
  // Feed reports the skipped turn while it is fresh.
  pub = publicView(s, { phase: 'playing' });
  assert.ok(pub.host.feed.some((l) => l.tag === 'SKIP' && l.text.includes(p0.name)));
  // p1..p7 act; p0 is already counted as acted → Round 2 completes at p7 straight into Round 3 at p0.
  now = playFullRound(s, 7, now);
  assert.equal(s.step, 'turn');
  assert.equal(s.raceRound, 3);
  assert.equal(s.roundActed.length, 0);
  assert.equal(s.currentId, 'p0');
  assert.ok(s.timer.endsAt > now);
  pub = publicView(s, { phase: 'playing' });
  assert.equal(pub.players.find((p) => p.id === 'p0').skipTurns, 0);
  assert.equal(pub.turnOrder.find((t) => t.id === 'p0').skipTurns, 0);
  mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
  assert.equal(mine.you.skipTurns, 0);
});

test('skip_turn: a built skip-2 rule skips two turns and a skip-completed round 3 opens the rule-change window', () => {
  const s = setup(8, { trackLength: 14 });
  startRace(s, rulesMap({}));
  let now = 6000;
  const rule = installCustomPersonalRule(s, 'p0', { on: 'roll', who: 'self', faces: [1] }, { type: 'skip_turn', n: 2 });
  assert.equal(rule.id, 'built_p_roll_self_1_skip_turn_2');
  assert.equal(rule.text, 'When I roll a 1, miss my next 2 turns.');
  assert.equal(rule.category, 'sabotage');
  const p0 = s.players.p0;
  assert.equal(s.currentId, 'p0');
  s.diceQueue = ['1'];
  assert.equal(act(s, 'p0', { type: 'roll' }, (now += 10)).ok, true);
  assert.equal(p0.pos, 1);
  assert.equal(p0.skipTurns, 2);
  const setEv = s.events.filter((e) => e.type === 'turn_skip_set').at(-1);
  assert.equal(setEv.playerId, 'p0');
  assert.equal(setEv.amount, 2);
  assert.equal(setEv.turns, 2);
  assert.equal(setEv.kind, 'personal');
  assert.equal(JSON.stringify(s.events).includes(rule.text), false);
  assert.equal(JSON.stringify(s.events).includes(rule.id), false);
  // Rest of round 1 → automatically enters Round 2 and skips p0 (first skip).
  now = playFullRound(s, 7, now);
  assert.equal(s.raceRound, 2);
  assert.equal(s.currentId, 'p1');
  assert.equal(p0.skipTurns, 1);
  assert.deepEqual(s.roundActed, ['p0']);
  // Rest of round 2 → automatically enters Round 3 and skips p0 (second skip).
  now = playFullRound(s, 7, now);
  assert.equal(s.raceRound, 3);
  assert.equal(s.currentId, 'p1');
  assert.equal(p0.skipTurns, 0);
  // Rest of round 3 → opens the rule-change window!
  now = playFullRound(s, 7, now, { expectTurn: false });
  assert.equal(s.step, 'change', 'a skip that completes round 3 opens the rule-change window');
  assert.equal(s.changeAfterRound, 3);
  assert.equal(s.raceRound, 3);
  assert.equal(s.awaitingNextRound, false);
  assert.equal(s.timer.endsAt, now + s.durations.change);
  assert.equal(p0.changeDone, false);
  assert.equal(p0.hand.length, 4);
  // Everyone keeps; the window closes straight into Round 4 at p0!
  for (const id of s.order) {
    assert.equal(act(s, id, { type: 'keep_personal_rule' }, (now += 10)).ok, true);
  }
  assert.equal(s.step, 'turn');
  assert.equal(s.raceRound, 4);
  assert.equal(s.changeAfterRound, null);
  assert.equal(s.currentId, 'p0');
  assert.ok(s.timer.endsAt > now);
  const skipped = s.events.filter((e) => e.type === 'turn_skipped' && e.playerId === 'p0');
  assert.equal(skipped.length, 2);
  assert.deepEqual(skipped.map((e) => e.turnsLeft), [1, 0]);
  assert.deepEqual(skipped.map((e) => e.raceRound), [2, 3]);
  assert.equal(s.events.filter((e) => e.type === 'roll' && e.playerId === 'p0').length, 1, 'p0 did not roll in rounds 2 or 3');
});

test('skip_turn: skipping the last unacted racer (or every racer) completes the round straight into the next round', () => {
  // The last unacted racer is skipped as the previous turn completes.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    let now = 6000;
    s.players.p7.skipTurns = 1;
    // p0..p6 hold; p7's turn is skipped immediately after p6 completes, closing round 1 into Round 2.
    now = playFullRound(s, 7, now);
    assert.equal(s.raceRound, 2);
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, 'p0');
    assert.equal(s.players.p7.skipTurns, 0);
    const skipped = s.events.filter((e) => e.type === 'turn_skipped').at(-1);
    assert.equal(skipped.playerId, 'p7');
    assert.equal(skipped.raceRound, 1);
    assert.equal(skipped.turnsLeft, 0);
    const doneEv = s.events.filter((e) => e.type === 'round_completed').at(-1);
    assert.equal(doneEv.round, 1);
    assert.equal(doneEv.nextRound, 2);
    // Round 2: p7's skip is spent → takes a normal turn after p6.
    for (let i = 0; i < 7; i++) rollHoldTurn(s, (now += 10)); // p0..p6
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, 'p7', 'p7 rolls normally now that the skip is spent');
    assert.ok(s.timer.endsAt > now);
    rollHoldTurn(s, (now += 10));
    assert.equal(s.step, 'turn');
    assert.equal(s.raceRound, 3);
  }

  // Consecutive skips at the end of a round are consumed in one turn advance.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    let now = 6000;
    s.players.p6.skipTurns = 1;
    s.players.p7.skipTurns = 1;
    for (let i = 0; i < 6; i++) rollHoldTurn(s, (now += 10)); // p0..p5
    assert.equal(s.step, 'turn');
    assert.equal(s.raceRound, 2);
    const skipped = s.events.filter((e) => e.type === 'turn_skipped');
    assert.deepEqual(skipped.map((e) => e.playerId), ['p6', 'p7']);
    assert.equal(s.players.p6.skipTurns, 0);
    assert.equal(s.players.p7.skipTurns, 0);
    assert.equal(s.events.some((e) => e.type === 'turn_started' && e.raceRound === 1 && (e.playerId === 'p6' || e.playerId === 'p7')), false);
  }

  // Every active racer has a pending skip: Round 2 skips everyone and flows straight into Round 3.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    let now = 6000;
    for (let i = 0; i < 7; i++) rollHoldTurn(s, (now += 10)); // p0..p6
    for (const id of s.order) s.players[id].skipTurns = 1;
    rollHoldTurn(s, (now += 10)); // p7 finishes Round 1 → Round 2 skips all 8 → Round 3 starts at p0
    assert.equal(s.step, 'turn', 'a fully skipped round flows straight into Round 3');
    assert.equal(s.raceRound, 3);
    assert.equal(s.currentId, 'p0');
    assert.equal(s.roundActed.length, 0);
    const skipped = s.events.filter((e) => e.type === 'turn_skipped');
    assert.deepEqual(skipped.map((e) => e.playerId), ['p0', 'p1', 'p2', 'p3', 'p4', 'p5', 'p6', 'p7']);
    assert.equal(skipped.every((e) => e.raceRound === 2 && e.turnsLeft === 0), true);
    assert.ok(s.order.every((id) => s.players[id].skipTurns === 0));
    assert.equal(s.events.some((e) => e.type === 'turn_started' && e.raceRound === 2), false);
    const doneEv = s.events.filter((e) => e.type === 'round_completed').at(-1);
    assert.equal(doneEv.round, 2);
    assert.equal(doneEv.nextRound, 3);
  }
});

test('skip_turn: stacks additively (cap 6), group skip exposes source fields, finished/excluded racers do not break it', () => {
  // Two skip-1 rules owned by OTHER players (p1, p2) in registration order stack on roller p0.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(
      s,
      rulesMap({ p0: 'p_own3_move', p1: 'p_any1_skip', p2: 'p_any1_skip' }, 'p_any_escape_lose1'),
      ['p1', 'p2', 'p0', 'p3', 'p4', 'p5', 'p6', 'p7'],
    );
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.skipTurns, 2);
    assert.equal(s.players.p1.skipTurns, 0, 'any-trigger skip targets the roller, not the owner');
    const sets = s.events.filter((e) => e.type === 'turn_skip_set');
    assert.deepEqual(sets.map((e) => e.turns), [1, 2]);
    assert.deepEqual(sets.map((e) => e.amount), [1, 1]);
    assert.equal(sets.every((e) => e.playerId === 'p0' && e.kind === 'personal' && !('sourceId' in e)), true);
    const firedOwners = s.events.filter((e) => e.type === 'rule_fired' && e.kind === 'personal').map((e) => e.ownerId);
    assert.deepEqual(firedOwners, ['p1', 'p2']);
    assert.equal(JSON.stringify(s.events).includes(personalRule('p_any1_skip').text), false);
  }
  // Cap at 6 total skip turns.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(
      s,
      rulesMap({ p0: 'p_own3_move', p1: 'p_any1_skip', p2: 'p_any1_skip' }, 'p_any_escape_lose1'),
      ['p1', 'p2', 'p0', 'p3', 'p4', 'p5', 'p6', 'p7'],
    );
    s.players.p0.skipTurns = 5;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.skipTurns, 6, 'skipTurns caps at 6');
    assert.deepEqual(s.events.filter((e) => e.type === 'turn_skip_set').map((e) => e.turns), [6, 6]);
  }
  // Group skip_turn exposes public sourceId/sourceName.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    s.groupRuleId = 'g_any1_skip';
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.skipTurns, 1);
    const ev = s.events.filter((e) => e.type === 'turn_skip_set').at(-1);
    assert.equal(ev.playerId, 'p0');
    assert.equal(ev.amount, 1);
    assert.equal(ev.turns, 1);
    assert.equal(ev.kind, 'group');
    assert.equal(ev.sourceId, 'g_any1_skip');
    assert.equal(ev.sourceName, groupRule('g_any1_skip').text);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any1_skip'));
  }
  // Finished and excluded racers are skipped silently and do not break round completion.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    let now = 6000;
    s.players.p0.skipTurns = 1;
    s.players.p3.pos = 13;
    rollHoldTurn(s, (now += 10)); // p0 round 1
    rollHoldTurn(s, (now += 10)); // p1
    rollHoldTurn(s, (now += 10)); // p2
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p3', { type: 'roll' }, (now += 10)).ok, true); // p3 finishes 13 → 14
    assert.equal(s.players.p3.finished, true);
    assert.equal(s.currentId, 'p4');
    const fin = s.events.filter((e) => e.type === 'player_finished').at(-1);
    assert.equal(fin.playerId, 'p3');
    assert.equal(fin.from, 13);
    assert.equal(fin.to, 14);
    assert.equal(excludePlayer(s, 'p7', (now += 10)).ok, true);
    assert.equal(s.currentId, 'p4');
    rollHoldTurn(s, (now += 10)); // p4
    rollHoldTurn(s, (now += 10)); // p5
    rollHoldTurn(s, (now += 10)); // p6
    // Round 2 starts automatically: p0 is skipped, p1 starts; finished p3 and excluded p7 are simply absent.
    assert.equal(s.step, 'turn');
    assert.equal(s.raceRound, 2);
    assert.equal(s.currentId, 'p1');
    assert.equal(s.players.p0.skipTurns, 0);
    assert.deepEqual(s.roundActed, ['p0']);
    const skipped = s.events.filter((e) => e.type === 'turn_skipped');
    assert.equal(skipped.length, 1);
    assert.equal(skipped[0].playerId, 'p0');
    rollHoldTurn(s, (now += 10)); // p1 (started after p0's skip)
    rollHoldTurn(s, (now += 10)); // p2
    rollHoldTurn(s, (now += 10)); // p4 (p3 finished)
    rollHoldTurn(s, (now += 10)); // p5
    rollHoldTurn(s, (now += 10)); // p6
    assert.equal(s.step, 'turn');
    assert.equal(s.raceRound, 3);
    assert.equal(s.events.some((e) => e.type === 'turn_skipped' && e.playerId === 'p3'), false);
    assert.equal(s.events.some((e) => e.type === 'turn_skipped' && e.playerId === 'p7'), false);
    assert.equal(s.events.some((e) => e.type === 'turn_started' && e.raceRound === 2 && (e.playerId === 'p3' || e.playerId === 'p7')), false);
  }
});

// ---------------------------------------------------------------------------
// Builder grammar: sabotage effects
// ---------------------------------------------------------------------------

test('buildPersonalRule: sabotage grammar — canonical texts, ids, categories, letters and strict validation', () => {
  const cases = [
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'retreat', n: 1 }, 'When I roll a 1, retreat 1 tile.', 'built_p_roll_self_1_retreat_1'],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'retreat', n: 2 }, 'When I roll a 1, retreat 2 tiles.', 'built_p_roll_self_1_retreat_2'],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'retreat', n: 1 }, 'When anyone rolls a 1, they retreat 1 tile.', 'built_p_roll_any_1_retreat_1'],
    [{ on: 'roll', who: 'any', faces: [2] }, { type: 'retreat', n: 2 }, 'When anyone rolls a 2, they retreat 2 tiles.', 'built_p_roll_any_2_retreat_2'],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: 'all' }, 'When I roll a 1, lose all my escape tickets.', 'built_p_roll_self_1_lose_tickets_all'],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: 1 }, 'When I roll a 1, lose 1 escape ticket.', 'built_p_roll_self_1_lose_tickets_1'],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: 2 }, 'When I roll a 1, lose 2 escape tickets.', 'built_p_roll_self_1_lose_tickets_2'],
    [{ on: 'roll', who: 'any', faces: [3] }, { type: 'lose_tickets', n: 'all' }, 'When anyone rolls a 3, they lose all their escape tickets.', 'built_p_roll_any_3_lose_tickets_all'],
    [{ on: 'roll', who: 'any', faces: [2] }, { type: 'lose_tickets', n: 1 }, 'When anyone rolls a 2, they lose 1 escape ticket.', 'built_p_roll_any_2_lose_tickets_1'],
    [{ on: 'prison', who: 'any' }, { type: 'lose_tickets', n: 'all' }, 'When anyone rolls prison, they lose all their escape tickets.', 'built_p_prison_any_x_lose_tickets_all'],
    [{ on: 'office', who: 'any' }, { type: 'lose_tickets', n: 1 }, 'When anyone lands on an office, they lose 1 escape ticket.', 'built_p_office_any_x_lose_tickets_1'],
    [{ on: 'escape', who: 'any' }, { type: 'lose_tickets', n: 2 }, 'When anyone escapes prison, they lose 2 escape tickets.', 'built_p_escape_any_x_lose_tickets_2'],
    [{ on: 'roll', who: 'self', faces: [2] }, { type: 'skip_turn', n: 1 }, 'When I roll a 2, miss my next turn.', 'built_p_roll_self_2_skip_turn_1'],
    [{ on: 'roll', who: 'self', faces: [2] }, { type: 'skip_turn', n: 2 }, 'When I roll a 2, miss my next 2 turns.', 'built_p_roll_self_2_skip_turn_2'],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'skip_turn', n: 1 }, 'When anyone rolls a 1, they miss their next turn.', 'built_p_roll_any_1_skip_turn_1'],
    [{ on: 'prison', who: 'any' }, { type: 'skip_turn', n: 2 }, 'When anyone rolls prison, they miss their next 2 turns.', 'built_p_prison_any_x_skip_turn_2'],
    [{ on: 'roll', who: 'any', faces: [3] }, { type: 'steal_ticket', n: 1 }, 'When anyone rolls a 3, I steal 1 escape ticket from them.', 'built_p_roll_any_3_steal_ticket_1'],
    [{ on: 'roll', who: 'any', faces: [2] }, { type: 'steal_ticket', n: 1 }, 'When anyone rolls a 2, I steal 1 escape ticket from them.', 'built_p_roll_any_2_steal_ticket_1'],
    [{ on: 'prison', who: 'any' }, { type: 'steal_ticket', n: 1 }, 'When anyone rolls prison, I steal 1 escape ticket from them.', 'built_p_prison_any_x_steal_ticket_1'],
  ];
  for (const [trigger, effect, text, id] of cases) {
    const res = buildPersonalRule(trigger, effect);
    assert.equal(res.ok, true, `${JSON.stringify(effect)}: ${res.error}`);
    assert.equal(res.rule.text, text);
    assert.equal(res.rule.id, id);
    assert.equal(res.rule.kind, 'personal');
    assert.equal(res.rule.built, true);
    assert.equal(res.rule.category, 'sabotage', `${id} category`);
    assert.equal(res.rule.letters, letterCount(text));
    assert.equal(res.rule.letters, (text.match(/[A-Za-z]/g) || []).length);
    // Digits in the card text never count as letters.
    if (/\d/.test(text)) {
      assert.ok(res.rule.letters < text.replace(/[^A-Za-z0-9]/g, '').length, `${id} digits excluded from letters`);
    }
  }
  // Fails (only) on invalid input; never for any valid new effect.
  const invalid = [
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'retreat', n: 0 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'retreat', n: 3 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'retreat', n: 1.5 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'retreat', n: '1' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'retreat', n: 'all' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'retreat' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: 0 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: 3 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: -1 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: 'ALL' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: 'one' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: '1' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets', n: 1.5 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'skip_turn', n: 0 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'skip_turn', n: 3 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'skip_turn', n: 1.5 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'skip_turn', n: '1' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'skip_turn', n: 'all' }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'skip_turn' }],
    // steal_ticket is who:'any' only, and exactly 1 ticket.
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'steal_ticket', n: 1 }],
    [{ on: 'prison', who: 'self' }, { type: 'steal_ticket', n: 1 }],
    [{ on: 'escape', who: 'self' }, { type: 'steal_ticket', n: 1 }],
    [{ on: 'office', who: 'self' }, { type: 'steal_ticket', n: 1 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'steal_ticket', n: 2 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'steal_ticket', n: 0 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'steal_ticket', n: '1' }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'steal_ticket' }],
    // Personal rules cannot take tickets from others.
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'lose_tickets_others', n: 1 }],
    [{ on: 'roll', who: 'self', faces: [1] }, { type: 'lose_tickets_others', n: 1 }],
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'ticket_others', n: 1 }],
    // Existing constraints still apply.
    [{ on: 'roll', who: 'any', faces: [1] }, { type: 'ignore_prison', n: 1 }],
    [{ on: 'prison', who: 'any' }, { type: 'ignore_prison', n: 2 }],
  ];
  for (const [t, e] of invalid) {
    const res = buildPersonalRule(t, e);
    assert.equal(res.ok, false, `expected rejection for ${JSON.stringify([t, e])}`);
    assert.ok(typeof res.error === 'string' && res.error.length > 0);
    assert.equal('rule' in res, false);
  }
});

test('buildGroupRule: sabotage grammar — canonical texts, ids, categories, letters and strict validation', () => {
  const cases = [
    [{ on: 'roll', faces: [1] }, { type: 'retreat', n: 1 }, 'When anyone rolls a 1, they retreat 1 tile.', 'built_g_roll_any_1_retreat_1'],
    [{ on: 'roll', faces: [2] }, { type: 'retreat', n: 1 }, 'When anyone rolls a 2, they retreat 1 tile.', 'built_g_roll_any_2_retreat_1'],
    [{ on: 'roll', faces: [3] }, { type: 'retreat', n: 2 }, 'When anyone rolls a 3, they retreat 2 tiles.', 'built_g_roll_any_3_retreat_2'],
    [{ on: 'roll', faces: [2] }, { type: 'lose_tickets', n: 'all' }, 'When anyone rolls a 2, they lose all their escape tickets.', 'built_g_roll_any_2_lose_tickets_all'],
    [{ on: 'roll', faces: [3] }, { type: 'lose_tickets', n: 1 }, 'When anyone rolls a 3, they lose 1 escape ticket.', 'built_g_roll_any_3_lose_tickets_1'],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets', n: 2 }, 'When anyone rolls a 1, they lose 2 escape tickets.', 'built_g_roll_any_1_lose_tickets_2'],
    [{ on: 'prison' }, { type: 'lose_tickets', n: 'all' }, 'When anyone rolls prison, they lose all their escape tickets.', 'built_g_prison_any_x_lose_tickets_all'],
    [{ on: 'office' }, { type: 'lose_tickets', n: 1 }, 'When anyone lands on an office, they lose 1 escape ticket.', 'built_g_office_any_x_lose_tickets_1'],
    [{ on: 'escape' }, { type: 'lose_tickets', n: 1 }, 'When anyone escapes prison, they lose 1 escape ticket.', 'built_g_escape_any_x_lose_tickets_1'],
    [{ on: 'roll', faces: [1] }, { type: 'skip_turn', n: 1 }, 'When anyone rolls a 1, they miss their next turn.', 'built_g_roll_any_1_skip_turn_1'],
    [{ on: 'prison' }, { type: 'skip_turn', n: 2 }, 'When anyone rolls prison, they miss their next 2 turns.', 'built_g_prison_any_x_skip_turn_2'],
    [{ on: 'office' }, { type: 'skip_turn', n: 1 }, 'When anyone lands on an office, they miss their next turn.', 'built_g_office_any_x_skip_turn_1'],
    [{ on: 'roll', faces: [2] }, { type: 'lose_tickets_others', n: 1 }, 'When anyone rolls a 2, everyone else loses 1 escape ticket.', 'built_g_roll_any_2_lose_tickets_others_1'],
    [{ on: 'prison' }, { type: 'lose_tickets_others', n: 1 }, 'When anyone rolls prison, everyone else loses 1 escape ticket.', 'built_g_prison_any_x_lose_tickets_others_1'],
  ];
  for (const [trigger, effect, text, id] of cases) {
    const res = buildGroupRule(trigger, effect);
    assert.equal(res.ok, true, `${JSON.stringify(effect)}: ${res.error}`);
    assert.equal(res.rule.text, text);
    assert.equal(res.rule.id, id);
    assert.equal(res.rule.kind, 'group');
    assert.equal(res.rule.built, true);
    assert.equal(res.rule.category, 'sabotage', `${id} category`);
    assert.equal(res.rule.letters, letterCount(text));
    assert.equal(res.rule.letters, (text.match(/[A-Za-z]/g) || []).length);
    if (/\d/.test(text)) {
      assert.ok(res.rule.letters < text.replace(/[^A-Za-z0-9]/g, '').length, `${id} digits excluded from letters`);
    }
    assert.equal(res.rule.trigger.who, 'any');
  }
  // Curated sabotage cards match builder canonical output.
  const curated = [
    ['g_any1_retreat1', { on: 'roll', faces: [1] }, { type: 'retreat', n: 1 }],
    ['g_any2_lose_all', { on: 'roll', faces: [2] }, { type: 'lose_tickets', n: 'all' }],
    ['g_any1_skip', { on: 'roll', faces: [1] }, { type: 'skip_turn', n: 1 }],
    ['g_any2_others_lose1', { on: 'roll', faces: [2] }, { type: 'lose_tickets_others', n: 1 }],
    ['g_any_prison_ignore2', { on: 'prison' }, { type: 'ignore_prison', n: 2 }],
  ];
  for (const [ruleId, trigger, effect] of curated) {
    const res = buildGroupRule(trigger, effect);
    assert.equal(res.ok, true, res.error);
    assert.equal(res.rule.text, groupRule(ruleId).text);
    assert.equal(res.rule.letters, groupRule(ruleId).letters);
    assert.equal(res.rule.category, groupRule(ruleId).category);
  }
  const invalid = [
    // steal_ticket is personal-only.
    [{ on: 'roll', faces: [1] }, { type: 'steal_ticket', n: 1 }],
    [{ on: 'prison' }, { type: 'steal_ticket', n: 1 }],
    [{ on: 'escape' }, { type: 'steal_ticket', n: 1 }],
    [{ on: 'office' }, { type: 'steal_ticket', n: 1 }],
    // Parameter bounds stay strict.
    [{ on: 'roll', faces: [1] }, { type: 'retreat', n: 0 }],
    [{ on: 'roll', faces: [1] }, { type: 'retreat', n: 3 }],
    [{ on: 'roll', faces: [1] }, { type: 'retreat', n: '1' }],
    [{ on: 'roll', faces: [1] }, { type: 'retreat', n: 'all' }],
    [{ on: 'roll', faces: [1] }, { type: 'retreat' }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets', n: 0 }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets', n: 3 }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets', n: 'ALL' }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets', n: '1' }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets', n: 1.5 }],
    [{ on: 'roll', faces: [1] }, { type: 'skip_turn', n: 0 }],
    [{ on: 'roll', faces: [1] }, { type: 'skip_turn', n: 3 }],
    [{ on: 'roll', faces: [1] }, { type: 'skip_turn', n: '1' }],
    [{ on: 'roll', faces: [1] }, { type: 'skip_turn', n: 'all' }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets_others', n: 0 }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets_others', n: 2 }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets_others', n: '1' }],
    [{ on: 'roll', faces: [1] }, { type: 'lose_tickets_others' }],
    [{ on: 'roll', faces: [1] }, { type: 'ignore_prison', n: 1 }],
    [{ on: 'escape' }, { type: 'ignore_prison', n: 2 }],
  ];
  for (const [t, e] of invalid) {
    const res = buildGroupRule(t, e);
    assert.equal(res.ok, false, `expected rejection for ${JSON.stringify([t, e])}`);
    assert.ok(typeof res.error === 'string' && res.error.length > 0);
    assert.equal('rule' in res, false);
  }
});

// ---------------------------------------------------------------------------
// Built sabotage rules in play + richer card runtime + player_finished from/to
// ---------------------------------------------------------------------------

test('built sabotage rules in play: prep-built steal/skip and office-built lose_tickets_others/retreat/skip', () => {
  // Prep-built steal_ticket (who:'any'): the owner steals from another roller.
  {
    const s = setup(8, { trackLength: 14 });
    beginRound1(s, 2000);
    const trigger = { on: 'roll', who: 'any', faces: [3] };
    const effect = { type: 'steal_ticket', n: 1 };
    const built = buildPersonalRule(trigger, effect);
    assert.equal(built.ok, true, built.error);
    assert.equal(built.rule.id, 'built_p_roll_any_3_steal_ticket_1');
    assert.equal(built.rule.text, 'When anyone rolls a 3, I steal 1 escape ticket from them.');
    assert.equal(built.rule.category, 'sabotage');
    assert.equal(act(s, 'p0', { type: 'build_personal_rule', trigger, effect }, 3000).ok, true);
    assert.equal(s.players.p0.personalRuleId, built.rule.id);
    for (const id of s.order.slice(1)) {
      setHand(s, id, ['p_any_escape_move', ...s.players[id].hand.filter((x) => x !== 'p_any_escape_move')].slice(0, 4));
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_any_escape_move' }, 3000).ok, true);
    }
    assert.equal(s.step, 'turn');
    assert.notEqual(s.currentId, 'p0'); // 42 letters > 33
    const cur = s.players[s.currentId];
    cur.pos = 1;
    cur.tickets = 1;
    s.diceQueue = ['3'];
    assert.equal(act(s, cur.id, { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.pos, 4);
    assert.equal(cur.tickets, 0);
    assert.equal(s.players.p0.tickets, 1);
    const ev = s.events.filter((e) => e.type === 'ticket_stolen').at(-1);
    assert.equal(ev.fromId, cur.id);
    assert.equal(ev.toId, 'p0');
    assert.equal(ev.amount, 1);
    assert.equal(ev.kind, 'personal');
    assert.equal(s.events.some((e) => e.type === 'ticket_gained' || e.type === 'tickets_lost'), false);
    assert.equal(JSON.stringify(s.events).includes(built.rule.text), false);
    assert.equal(JSON.stringify(publicView(s, { phase: 'playing' })).includes(built.rule.text), false);
    const mine = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
    assert.equal(mine.you.personalRule.built, true);
    assert.equal(mine.you.personalRule.category, 'sabotage');
  }

  // Prep-built skip_turn 2 (self): short rule starts the owner and skips their next two turns.
  {
    const s = setup(8, { trackLength: 14 });
    beginRound1(s, 2000);
    const trigger = { on: 'roll', who: 'self', faces: [1] };
    const effect = { type: 'skip_turn', n: 2 };
    const built = buildPersonalRule(trigger, effect);
    assert.equal(built.ok, true, built.error);
    assert.equal(built.rule.id, 'built_p_roll_self_1_skip_turn_2');
    assert.equal(built.rule.text, 'When I roll a 1, miss my next 2 turns.');
    assert.equal(built.rule.letters, letterCount(built.rule.text));
    assert.equal(act(s, 'p0', { type: 'build_personal_rule', trigger, effect }, 3000).ok, true);
    for (const id of s.order.slice(1)) {
      setHand(s, id, ['p_any_escape_move', ...s.players[id].hand.filter((x) => x !== 'p_any_escape_move')].slice(0, 4));
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_any_escape_move' }, 3000).ok, true);
    }
    assert.equal(s.step, 'turn');
    assert.equal(s.currentId, 'p0'); // short built rule (25 letters) < 33
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 1);
    assert.equal(s.players.p0.skipTurns, 2);
    const ev = s.events.filter((e) => e.type === 'turn_skip_set').at(-1);
    assert.equal(ev.playerId, 'p0');
    assert.equal(ev.amount, 2);
    assert.equal(ev.turns, 2);
    assert.equal(ev.kind, 'personal');
    assert.equal(JSON.stringify(s.events).includes(built.rule.text), false);
  }

  function openOfficeAtTwo(s) {
    beginRound1(s, 2000);
    for (const p of Object.values(s.players)) {
      setHand(s, p.id, ['p_own3_move', ...p.hand.filter((x) => x !== 'p_own3_move')].slice(0, 4));
    }
    for (const id of s.order) {
      assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: 'p_own3_move' }, 3000).ok, true);
    }
    assert.equal(s.currentId, 'p0');
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.step, 'office');
    assert.equal(s.pending.tile, 2);
    assert.equal(s.pending.playerId, 'p0');
  }

  // Office-built lose_tickets_others: everyone except the roller loses 1 ticket.
  {
    const s = setup(8, { trackLength: 10 });
    openOfficeAtTwo(s);
    const trigger = { on: 'roll', who: 'any', faces: [2] };
    const effect = { type: 'lose_tickets_others', n: 1 };
    const res = act(s, 'p0', { type: 'office_choice', choice: 'group_rule', trigger, effect }, 6200);
    assert.equal(res.ok, true, res.error);
    const gid = s.groupRuleId;
    assert.equal(gid, 'built_g_roll_any_2_lose_tickets_others_1');
    assert.equal(s.customRules[gid].text, 'When anyone rolls a 2, everyone else loses 1 escape ticket.');
    assert.equal(s.customRules[gid].category, 'sabotage');
    const changed = s.events.filter((e) => e.type === 'group_rule_changed').at(-1);
    assert.equal(changed.category, 'sabotage');
    assert.equal(changed.built, true);
    assert.equal(changed.ruleText, s.customRules[gid].text);
    const p1 = s.players.p1;
    p1.pos = 1;
    p1.tickets = 1;
    s.players.p0.tickets = 3;
    s.players.p2.tickets = 2;
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p1', { type: 'roll' }, 7000).ok, true);
    assert.equal(p1.pos, 3);
    assert.equal(p1.tickets, 1, 'roller keeps their ticket');
    assert.equal(s.players.p0.tickets, 2);
    assert.equal(s.players.p2.tickets, 1);
    const lost = s.events.filter((e) => e.type === 'tickets_lost');
    assert.deepEqual(lost.map((e) => e.playerId), ['p0', 'p2']);
    assert.equal(lost.every((e) => e.kind === 'group' && e.via === 'others' && e.sourceId === gid), true);
  }

  // Office-built retreat: the roller retreats after the die move.
  {
    const s = setup(8, { trackLength: 10 });
    openOfficeAtTwo(s);
    const trigger = { on: 'roll', who: 'any', faces: [2] };
    const effect = { type: 'retreat', n: 1 };
    const res = act(s, 'p0', { type: 'office_choice', choice: 'group_rule', trigger, effect }, 6200);
    assert.equal(res.ok, true, res.error);
    assert.equal(s.groupRuleId, 'built_g_roll_any_2_retreat_1');
    assert.equal(s.customRules[s.groupRuleId].category, 'sabotage');
    const p1 = s.players.p1;
    p1.pos = 5;
    s.diceQueue = ['2']; // die 5→7, retreat 1 → 6
    assert.equal(act(s, 'p1', { type: 'roll' }, 7000).ok, true);
    assert.equal(p1.pos, 6);
    const ev = s.events.filter((e) => e.type === 'rule_retreat').at(-1);
    assert.equal(ev.playerId, 'p1');
    assert.equal(ev.from, 7);
    assert.equal(ev.to, 6);
    assert.equal(ev.amount, 1);
    assert.equal(ev.kind, 'group');
  }

  // Office-built skip_turn 2: the roller misses their next 2 turns.
  {
    const s = setup(8, { trackLength: 10 });
    openOfficeAtTwo(s);
    const trigger = { on: 'roll', who: 'any', faces: [1] };
    const effect = { type: 'skip_turn', n: 2 };
    const res = act(s, 'p0', { type: 'office_choice', choice: 'group_rule', trigger, effect }, 6200);
    assert.equal(res.ok, true, res.error);
    assert.equal(s.groupRuleId, 'built_g_roll_any_1_skip_turn_2');
    assert.equal(s.customRules[s.groupRuleId].text, 'When anyone rolls a 1, they miss their next 2 turns.');
    const p1 = s.players.p1;
    p1.pos = 3;
    s.diceQueue = ['1']; // die 3→4 (not an office on the 10-tile track)
    assert.equal(act(s, 'p1', { type: 'roll' }, 7000).ok, true);
    assert.equal(p1.pos, 4);
    assert.equal(p1.skipTurns, 2);
    const ev = s.events.filter((e) => e.type === 'turn_skip_set').at(-1);
    assert.equal(ev.playerId, 'p1');
    assert.equal(ev.amount, 2);
    assert.equal(ev.turns, 2);
    assert.equal(ev.kind, 'group');
    assert.equal(ev.sourceId, s.groupRuleId);
    assert.equal(ev.sourceName, s.customRules[s.groupRuleId].text);
  }
});

test('player_finished carries from/to for die and rule finishes; richer group ignore_prison 2 fires', () => {
  // Die move finishes: from 9 → 10.
  {
    const s = setup(8, { trackLength: 10 });
    startRace(s, rulesMap({}));
    const p0 = s.players.p0;
    p0.pos = 9;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.finished, true);
    const fin = s.events.filter((e) => e.type === 'player_finished').at(-1);
    assert.equal(fin.playerId, 'p0');
    assert.equal(fin.playerName, p0.name);
    assert.equal(fin.place, 1);
    assert.equal(fin.from, 9);
    assert.equal(fin.to, 10);
    const dm = s.events.filter((e) => e.type === 'die_move').at(-1);
    assert.equal(dm.from, 9);
    assert.equal(dm.to, 10);
    assert.ok(dm.id < fin.id);
  }

  // Rule move finishes after a die move: the finish event reports the rule-move tiles (9 → 10).
  {
    const s = setup(8, { trackLength: 10 });
    startRace(s, rulesMap({ p0: 'p_own1_move' }));
    assert.equal(s.currentId, 'p0');
    const p0 = s.players.p0;
    p0.pos = 8;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.finished, true);
    const dm = s.events.filter((e) => e.type === 'die_move').at(-1);
    assert.equal(dm.from, 8);
    assert.equal(dm.to, 9);
    const rm = s.events.filter((e) => e.type === 'rule_move').at(-1);
    assert.equal(rm.from, 9);
    assert.equal(rm.to, 10);
    const fin = s.events.filter((e) => e.type === 'player_finished').at(-1);
    assert.equal(fin.playerId, 'p0');
    assert.equal(fin.from, 9);
    assert.equal(fin.to, 10);
    assert.ok(rm.id < fin.id);
  }

  // Bonus roll reaches the finish: from/to still point at the actual finishing move.
  {
    const s = setup(8, { trackLength: 10 });
    startRace(s, rulesMap({ p0: 'p_own3_move' }));
    const p0 = s.players.p0;
    p0.pos = 1;
    s.diceQueue = ['2', '3']; // die lands on office 3? track 10 offices [2,5,8]: pos 1 + 2 = 3 is not an office
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(p0.pos, 3);
    assert.equal(s.step, 'turn');
    // Force an office choice via a bonus-roll path: place on 7 (office 8 next) with a 1 → 8.
    s.currentId = 'p0';
    s.step = 'turn';
    s.round += 1;
    s.timer = { endsAt: 7000 + s.durations.turn, remainingMs: null, paused: false };
    p0.pos = 7;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 7000).ok, true);
    assert.equal(s.step, 'office');
    assert.equal(s.pending.tile, 8);
    p0.pos = 8;
    s.players.p0.personalRuleId = 'p_escape_move'; // avoid p_own3_move on the bonus 3
    s.diceQueue = ['3']; // bonus roll 8 → 10 (finish)
    assert.equal(act(s, 'p0', { type: 'office_choice', choice: 'roll_again' }, 7100).ok, true);
    assert.equal(p0.finished, true);
    const fin = s.events.filter((e) => e.type === 'player_finished').at(-1);
    assert.equal(fin.from, 8);
    assert.equal(fin.to, 10);
  }

  // Curated g_any_prison_ignore2: prison face counts as a 2-tile move.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({}));
    s.groupRuleId = 'g_any_prison_ignore2';
    const cur = s.players.p0;
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(cur.inPrison, false);
    assert.equal(cur.pos, 2);
    assert.equal(s.events.some((e) => e.type === 'prison_blocked'), false);
    assert.ok(s.events.some((e) => e.type === 'rule_fired' && e.kind === 'group' && e.ruleId === 'g_any_prison_ignore2'));
  }
});

test('group rule precedence: fires before personal rules and overrides conflicting personal effects on the same target', () => {
  // 1. Group rule fires FIRST in rule_fired event order; non-conflicting same-direction rules still stack.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own1_move' }));
    s.groupRuleId = 'g_any1_move';
    s.players.p0.pos = 1;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    const fired = s.events.filter((e) => e.type === 'rule_fired');
    assert.deepEqual(fired.map((e) => e.kind), ['group', 'personal']);
    assert.equal(s.players.p0.pos, 4, 'base 1 + group +1 + personal +1 = 4');
  }

  // 2. Group retreat supersedes conflicting personal move on the same target.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own1_move' }));
    s.groupRuleId = 'g_any1_retreat1';
    s.players.p0.pos = 4;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 4, 'die +1 (4->5), group retreat -1 (5->4); conflicting personal +1 suppressed');
    assert.equal(s.players.p0.ruleFiredCount, 0);
    const pv = playerView(s, 'p0', { phase: 'playing', drawn: true, drawnCount: 8, totalPlayers: 8 });
    assert.ok((pv.notices || []).some((n) => n.type === 'rule_superseded'));
  }

  // 3. Group move supersedes conflicting personal retreat on the same target.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any1_retreat1' }));
    s.groupRuleId = 'g_any1_move';
    s.players.p0.pos = 4;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 6, 'die +1 + group +1 (4->6); conflicting personal retreat suppressed');
    assert.equal(s.players.p1.ruleFiredCount, 0);
  }

  // 4. Group lose_tickets supersedes conflicting personal ticket gain on the same target.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_ticket' }));
    s.groupRuleId = 'g_any3_lose1';
    s.players.p0.tickets = 1;
    s.diceQueue = ['3'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.tickets, 0, 'group lose_tickets wins over personal ticket gain');
    assert.equal(s.players.p0.ruleFiredCount, 0);
  }

  // 5. Group ignore_prison (n=1) takes precedence over personal ignore_prison (n=2).
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move' }));
    installCustomPersonalRule(s, 'p0', { on: 'prison', who: 'self' }, { type: 'ignore_prison', n: 2 });
    s.groupRuleId = 'g_any_prison_ignore'; // n=1
    s.players.p0.pos = 1;
    s.diceQueue = ['prison'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.inPrison, false);
    assert.equal(s.players.p0.pos, 2, 'group ignore_prison (1) takes precedence over personal ignore_prison (2)');
  }
});

test('personal who:"any" rules exclude the owner who set them and only fire for other players', () => {
  // Helpful who:'any' personal rule does NOT fire when its owner rolls, DOES fire when someone else rolls.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_any1_move', p1: 'p_own3_move' }));
    assert.equal(s.currentId, 'p1');
    // p1 rolls 1 -> p0's p_any1_move fires for p0 (another player rolled).
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p1', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.pos, 1, 'p0 moved +1 when p1 rolled a 1');
    assert.equal(s.players.p0.ruleFiredCount, 1);

    // Advance to p0's turn and have p0 roll 1 -> p0's own who:'any' rule must NOT fire on p0.
    while (s.currentId !== 'p0') {
      s.diceQueue = ['2'];
      assert.equal(act(s, s.currentId, { type: 'roll' }, 6100).ok, true);
      if (s.step === 'office') assert.equal(act(s, s.pending.playerId, { type: 'office_choice', choice: 'ticket' }, 6150).ok, true);
    }
    const beforePos = s.players.p0.pos;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6200).ok, true);
    assert.equal(s.players.p0.pos, beforePos + 1, 'base die +1 only; owner excluded from own who:any rule');
    assert.equal(s.players.p0.ruleFiredCount, 1, 'ruleFiredCount unchanged on owner own roll');
  }

  // Sabotage who:'any' personal rule does NOT sabotage its own owner, DOES sabotage others.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_any1_retreat1', p1: 'p_own3_move' }));
    s.players.p0.pos = 4;
    s.players.p1.pos = 4;
    assert.equal(s.currentId, 'p1');
    // p1 rolls 1 -> p0's p_any1_retreat1 retreats p1 (4 -> 5 -> 4).
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p1', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p1.pos, 4, 'p1 retreated by p0 personal any-sabotage rule');

    while (s.currentId !== 'p0') {
      s.diceQueue = ['2'];
      assert.equal(act(s, s.currentId, { type: 'roll' }, 6100).ok, true);
      if (s.step === 'office') assert.equal(act(s, s.pending.playerId, { type: 'office_choice', choice: 'ticket' }, 6150).ok, true);
    }
    s.players.p0.pos = 4;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6200).ok, true);
    assert.equal(s.players.p0.pos, 5, 'p0 is NOT retreated by their own who:any sabotage rule');
  }
});

test('meta group rules (on:"personal_rule"): curated and built counter-rules react to personal-rule actions', () => {
  // 1. g_pr_move_retreat2: whenever anyone moves forward due to a personal rule, they retreat 2 tiles.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own1_move' }));
    s.groupRuleId = 'g_pr_move_retreat2';
    s.players.p0.pos = 4;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    // die +1 (4->5), personal move +1 (5->6), meta group rule retreats 2 (6->4).
    assert.equal(s.players.p0.pos, 4);
    const metaEv = s.events.find((e) => e.type === 'rule_fired' && e.kind === 'group' && e.triggeredByPersonalRule);
    assert.ok(metaEv, 'expected meta group rule_fired event');
    assert.equal(metaEv.targetId, 'p0');
    assert.equal(metaEv.personalAction, 'move');
  }

  // 2. g_pr_retreat_move2: anti-sabotage rescue when a player retreats due to someone else's personal rule.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any1_retreat1' }));
    s.groupRuleId = 'g_pr_retreat_move2';
    s.players.p0.pos = 4;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    // die +1 (4->5), p1 personal retreat -1 (5->4), meta group rescue +2 (4->6).
    assert.equal(s.players.p0.pos, 6);
  }

  // 3. g_pr_ticket_lose_all: gaining a ticket due to a personal rule strips all their tickets.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own1_ticket' }));
    s.groupRuleId = 'g_pr_ticket_lose_all';
    s.players.p0.tickets = 2;
    s.diceQueue = ['1'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p0.tickets, 0, 'gaining a ticket via personal rule triggered lose_all group rule');
  }

  // 4. g_pr_steal_skip: stealing a ticket via a personal rule makes the thief miss their next turn.
  {
    const s = setup(8, { trackLength: 14 });
    startRace(s, rulesMap({ p0: 'p_own3_move', p1: 'p_any2_steal' }));
    s.groupRuleId = 'g_pr_steal_skip';
    s.players.p0.tickets = 1;
    s.players.p0.pos = 1;
    s.diceQueue = ['2'];
    assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
    assert.equal(s.players.p1.tickets, 1, 'p1 stole 1 ticket');
    assert.equal(s.players.p1.skipTurns, 1, 'meta group rule punished thief p1 with skip_turn');
  }

  // 5. buildGroupRule supports on:'personal_rule' and buildPersonalRule rejects it cleanly.
  {
    const built = buildGroupRule({ on: 'personal_rule', who: 'any', action: 'move' }, { type: 'skip_turn', n: 1 });
    assert.equal(built.ok, true);
    assert.equal(built.rule.text, 'Whenever anyone moves forward due to a personal rule, they miss their next turn.');
    assert.equal(built.rule.category, 'sabotage');
    assert.deepEqual(built.rule.trigger, { on: 'personal_rule', who: 'any', action: 'move' });

    const builtAny = buildGroupRule({ on: 'personal_rule', who: 'any', action: 'any' }, { type: 'ticket_others', n: 1 });
    assert.equal(builtAny.ok, true);
    assert.equal(builtAny.rule.text, 'Whenever anyone triggers a personal rule, everyone else gains 1 ticket.');

    const badPersonal = buildPersonalRule({ on: 'personal_rule', who: 'any', action: 'move' }, { type: 'move', n: 1 });
    assert.equal(badPersonal.ok, false);
    const badAction = buildGroupRule({ on: 'personal_rule', who: 'any', action: 'fly' }, { type: 'move', n: 1 });
    assert.equal(badAction.ok, false);
  }
});

// ---------------------------------------------------------------------------
// Paced sequential resolution (Beat 0 bold roll → Group #1→#n → Personal #1→#n → Meta Group)
// ---------------------------------------------------------------------------

test('paced sequential resolution: bold roll beat → Group sweep #1→#n → Personal #1→#n (with conflict override) → unlocks next roller', () => {
  const s = setup(4, { trackLength: 14, paced: true });
  beginRound1(s, 2000);
  // Assign seats #1..#4 (p0=#1, p1=#2, p2=#3, p3=#4).
  // Group rule: when anyone rolls 2, everyone else loses 1 ticket (multi-player sweep #2 → #3 → #4).
  // Personal rules on rolling 2:
  //   - p2 (#3): "When anyone rolls 2, gain 1 ticket." → CONFLICTS with Group ticket loss on p2 → OVERRIDDEN!
  //   - p3 (#4): "When anyone rolls 2, move +1." → does NOT conflict with ticket loss → APPLIES!
  //   - p1 (#2): "When anyone rolls 2, move +1." → fires BEFORE p2 and p3 because #2 < #3 < #4!
  const rules = {
    p0: 'p_own3_move',
    p1: 'p_any2_move',
    p2: 'p_own3_move',
    p3: 'p_any2_move',
  };
  for (const id of s.order) {
    setHand(s, id, [rules[id], ...s.players[id].hand.filter((x) => x !== rules[id])].slice(0, 4));
  }
  // Pick out of seat order (p3, p2, p1, p0) to prove #1 → #n seat order rules over pick order!
  for (const id of ['p3', 'p2', 'p1', 'p0']) {
    assert.equal(act(s, id, { type: 'choose_personal_rule', ruleId: rules[id] }, 3000).ok, true);
  }
  // Give p2 (#3) a personal rule watching anyone rolling 2 → gain 1 ticket (conflicts with group ticket loss!).
  installCustomPersonalRule(s, 'p2', { on: 'roll', who: 'any', faces: [2] }, { type: 'ticket', n: 1 });
  assert.equal(s.step, 'turn');
  assert.equal(s.currentId, 'p0');
  s.groupRuleId = 'g_any2_others_lose1';
  s.players.p1.tickets = 1;
  s.players.p2.tickets = 2;
  s.players.p3.tickets = 1;

  // p0 rolls 2 at t=6000 → enters Beat 0 (bold roll reveal).
  const nextId = s.turnOrder[1];
  s.diceQueue = ['2'];
  assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
  assert.equal(s.step, 'resolving');
  assert.equal(s.players.p0.pos, 2, 'die movement applied on Beat 0');
  // Next roller CANNOT roll yet while rules are resolving!
  assert.equal(act(s, nextId, { type: 'roll' }, 6100).ok, false);
  const nextView0 = playerView(s, nextId, { phase: 'playing', drawn: true, drawnCount: 4, totalPlayers: 4 });
  assert.equal(nextView0.you.canRoll, false, 'next roller Roll button is hard-hidden during resolving');
  assert.equal(nextView0.you.isNextRoller, true, 'next roller sees quiet "You roll next" badge');
  const tv0 = publicView(s, { phase: 'playing' });
  assert.equal(tv0.step, 'resolving');
  assert.equal(tv0.resolving.kind, 'roll');
  assert.equal(tv0.resolving.roll.face, '2');
  assert.equal(tv0.resolving.roll.from, 0);
  assert.equal(tv0.resolving.roll.to, 2);
  assert.equal(tv0.resolving.stepIndex, 0);
  assert.equal(tv0.resolving.stepTotal, 6, '3 group sweep beats (#2,#3,#4) + 3 personal beats (#2,#3,#4)');

  // Step through Beats 1..3: Group Rule sweeps #2 (p1) → #3 (p2) → #4 (p3)
  const expectedSweepOrder = ['p1', 'p2', 'p3'];
  for (let i = 0; i < expectedSweepOrder.length; i++) {
    onTimer(s, s.timer.endsAt);
    assert.equal(s.step, 'resolving');
    const tv = publicView(s, { phase: 'playing' });
    assert.equal(tv.resolving.kind, 'group');
    assert.equal(tv.resolving.stepIndex, i + 1);
    assert.equal(tv.resolving.targetId, expectedSweepOrder[i]);
    assert.equal(tv.resolving.roll.face, '2', 'recent roll stays pinned on every beat');
    assert.ok(tv.resolving.sweep && tv.resolving.sweep.index === i);
    // Still locked for next roller!
    assert.equal(act(s, nextId, { type: 'roll' }, s.timer.endsAt - 10).ok, false);
  }
  assert.equal(s.players.p1.tickets, 0);
  assert.equal(s.players.p2.tickets, 1);
  assert.equal(s.players.p3.tickets, 0);

  // Beat 4: Personal Rule #2 (p1 moves +1) — secret text NEVER in TV publicView!
  onTimer(s, s.timer.endsAt);
  let tv = publicView(s, { phase: 'playing' });
  assert.equal(tv.resolving.kind, 'personal');
  assert.equal(tv.resolving.ownerId, 'p1');
  assert.equal(tv.resolving.overriddenByGroup, false);
  assert.equal(tv.resolving.ruleText, null, 'TV never leaks personal rule wording');
  assert.equal(JSON.stringify(tv).includes(personalRule('p_any2_move').text), false);
  assert.equal(s.players.p1.pos, 1);
  // Owner p1's private phone view knows it's their rule!
  const p1Own = playerView(s, 'p1', { phase: 'playing', drawn: true, drawnCount: 4, totalPlayers: 4 });
  assert.equal(p1Own.resolving.isYourRule, true);

  // Beat 5: Personal Rule #3 (p2 gain ticket) — OVERRIDDEN BY GROUP RULE!
  onTimer(s, s.timer.endsAt);
  tv = publicView(s, { phase: 'playing' });
  assert.equal(tv.resolving.kind, 'personal');
  assert.equal(tv.resolving.ownerId, 'p2');
  assert.equal(tv.resolving.overriddenByGroup, true, 'conflicting personal rule is overridden by Group rule');
  assert.equal(tv.resolving.ruleText, null, 'overridden personal rule text stays secret on TV');
  assert.equal(s.players.p2.tickets, 1, 'p2 did NOT regain the lost ticket');

  // Beat 6: Personal Rule #4 (p3 moves +1)
  onTimer(s, s.timer.endsAt);
  tv = publicView(s, { phase: 'playing' });
  assert.equal(tv.resolving.kind, 'personal');
  assert.equal(tv.resolving.ownerId, 'p3');
  assert.equal(tv.resolving.overriddenByGroup, false);
  assert.equal(s.players.p3.pos, 1);

  // Final beat expires → unlocks next roller into step === 'turn'!
  onTimer(s, s.timer.endsAt);
  assert.equal(s.step, 'turn');
  assert.equal(s.currentId, nextId);
  assert.equal(s.resolving, null);
  const nextReady = playerView(s, nextId, { phase: 'playing', drawn: true, drawnCount: 4, totalPlayers: 4 });
  assert.equal(nextReady.you.canRoll, true, 'next roller Roll button unlocks ONLY after all rules finish');
});

test('paced sequential resolution: Host Force flushes remaining beats immediately & meta group counter-fire runs after personal rules', () => {
  const s = setup(4, { trackLength: 14, paced: true });
  startRace(s, { p0: 'p_own3_move', p1: 'p_any2_move', p2: 'p_any2_move', p3: 'p_own3_move' });
  const nextId = s.turnOrder[1];
  // Meta group rule: whenever anyone moves forward due to a personal rule, they retreat 2.
  s.groupRuleId = 'g_pr_move_retreat2';
  s.players.p1.pos = 3;
  s.players.p2.pos = 4;
  s.diceQueue = ['2'];
  assert.equal(act(s, 'p0', { type: 'roll' }, 6000).ok, true);
  assert.equal(s.step, 'resolving');
  assert.equal(s.resolving.current.kind, 'roll');

  // Advance Beat 1 (p1 personal move 3→4) and Beat 2 (p2 personal move 4→5)
  onTimer(s, s.timer.endsAt);
  assert.equal(s.resolving.current.kind, 'personal');
  assert.equal(s.resolving.current.ownerId, 'p1');
  assert.equal(s.players.p1.pos, 4);

  onTimer(s, s.timer.endsAt);
  assert.equal(s.resolving.current.kind, 'personal');
  assert.equal(s.resolving.current.ownerId, 'p2');
  assert.equal(s.players.p2.pos, 5);

  // Beat 3: Meta Group counter-fire triggers on #2 (p1) first!
  onTimer(s, s.timer.endsAt);
  assert.equal(s.resolving.current.kind, 'meta_group');
  assert.equal(s.resolving.current.targetId, 'p1');
  assert.equal(s.players.p1.pos, 2, 'meta group rule retreated p1 4 → 2');

  // Host Force flushes Beat 4 (meta group on p2) and unlocks next roller cleanly!
  assert.equal(handleHostAction(s, { type: 'endRound' }, s.timer.endsAt - 500).ok, true);
  assert.equal(s.players.p2.pos, 3, 'meta group rule flushed on p2 too (5 → 3)');
  assert.equal(s.step, 'turn');
  assert.equal(s.currentId, nextId);
});
