// Hidden Word end-to-end over real sockets: server async hooks + injected
// similarity scorer, host-paced turns, reveal/result settlement, session scores.
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'test-admin-key';
const ADMIN_KEY = process.env.ADMIN_KEY;

// ---- deterministic fake similarity service ---------------------------------
const SCORES = { alpha: 88.4, beta: 96.2, gamma: 62.0, delta: 94.9 };
const simCalls = { prepare: [], score: [], closest: [] };
const fakeSim = {
  async prepare(target) {
    simCalls.prepare.push(target);
  },
  async score(target, clue) {
    simCalls.score.push([target, clue]);
    const s = SCORES[String(clue).toLowerCase()] ?? 40;
    return { score: s, mode: 'embeddings', model: 'fake-embed' };
  },
  async closest(target, exclude) {
    simCalls.closest.push([target, exclude]);
    return { word: 'pebble', score: 84.2, mode: 'embeddings' };
  },
  describe() {
    return { mode: 'embeddings', provider: 'Fake', model: 'fake-embed', label: 'Fake word scorer' };
  },
};

// ---- harness ----------------------------------------------------------------
async function startServer(extra = {}) {
  const store = new MemoryStore();
  const srv = createAppServer({ port: 0, quiet: true, store, ...extra });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const port = srv.httpServer.address().port;
  const url = `http://127.0.0.1:${port}`;
  const peers = [];
  return {
    srv,
    url,
    store,
    track(peer) {
      peers.push(peer);
      return peer;
    },
    async close() {
      for (const p of peers) {
        try {
          p.socket.disconnect();
        } catch {}
      }
      await srv.close();
    },
  };
}

function cookieFromResponse(res, fallback = '') {
  const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const parts = raw.filter(Boolean).map((c) => c.split(';')[0]);
  return parts.length ? parts.join('; ') : fallback;
}

async function post(url, path, body, cookie = '') {
  const res = await fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body ?? {}),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, cookie: cookieFromResponse(res, cookie) };
}

class Peer {
  constructor(url, { cookie = '', role = 'player', events = [] } = {}) {
    this.listeners = new Map();
    this.last = null;
    this.states = [];
    this.waiters = [];
    this.socket = ioClient(url, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      auth: { role },
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    for (const ev of events) {
      this.socket.on(ev, (payload) => {
        this.last = payload;
        this.states.push(payload);
        for (const w of [...this.waiters]) {
          if (w.pred(payload)) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            w.resolve(payload);
          }
        }
      });
    }
    this.connected = new Promise((resolve, reject) => {
      this.socket.on('connect', resolve);
      this.socket.on('connect_error', reject);
      const t = setTimeout(() => reject(new Error('socket connect timeout')), 4000);
      if (t.unref) t.unref();
    });
  }

  wait(pred = () => true, ms = 5000) {
    if (this.last && pred(this.last)) return Promise.resolve(this.last);
    return new Promise((resolve, reject) => {
      const entry = { pred, resolve };
      this.waiters.push(entry);
      const timer = setTimeout(() => {
        const i = this.waiters.indexOf(entry);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error('timeout waiting for state'));
      }, ms);
      const orig = entry.resolve;
      entry.resolve = (v) => {
        clearTimeout(timer);
        orig(v);
      };
    });
  }

  ack(event, payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ack timeout: ' + event)), 6000);
      const cb = (res) => {
        clearTimeout(timer);
        resolve(res);
      };
      if (payload === undefined) this.socket.emit(event, cb);
      else this.socket.emit(event, payload, cb);
    });
  }
}

async function adminLogin(env) {
  const r = await post(env.url, '/api/admin/login', { key: ADMIN_KEY });
  assert.equal(r.status, 200);
  return r.cookie;
}

async function createSession(env, adminCookie, { hostName, sessionName, startingPoints }) {
  const k = await post(env.url, '/api/admin/action', { type: 'createKeys', count: 1, label: '' }, adminCookie);
  const key = k.json.keys[0];
  const r = await post(env.url, '/api/host/create', { creationKey: key.id, hostName, sessionName, startingPoints });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { hostCookie: r.cookie, session: r.json.session };
}

async function joinPlayer(env, code, name) {
  const r = await post(env.url, '/api/join', { code, name });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r;
}

function connectPlayer(env, cookie) {
  const p = env.track(new Peer(env.url, { cookie, role: 'player', events: ['player:state'] }));
  return p.connected.then(() => p);
}

function connectHost(env, cookie) {
  const p = env.track(new Peer(env.url, { cookie, role: 'host', events: ['host:state'] }));
  return p.connected.then(() => p);
}

async function connectTv(env, code) {
  const p = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
  await p.connected;
  const ack = await p.ack('tv:attach', { code });
  return { peer: p, ack };
}

const NAMES = ['Ana', 'Ben', 'Cid', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];

test('Hidden Word over sockets: injected scorer, host-paced turns, settlement', async () => {
  const env = await startServer({ similarity: fakeSim });
  try {
    // Static assets are served for the new game.
    for (const file of ['content.js', 'player.js', 'player.css', 'tv.js', 'tv.css', 'words.js']) {
      const r = await fetch(`${env.url}/games/hidden-word/${file}`);
      assert.equal(r.status, 200, `GET /games/hidden-word/${file}`);
    }
    const gamesRes = await fetch(`${env.url}/api/games`).then((r) => r.json());
    const hwMeta = gamesRes.games.find((g) => g.id === 'hidden-word');
    assert.ok(hwMeta, 'hidden-word listed in /api/games');
    assert.equal(hwMeta.bots, false);

    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie, {
      hostName: 'Night Host',
      sessionName: 'Hidden Word Night',
      startingPoints: 100,
    });
    const code = session.code;
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === code);

    const players = [];
    for (const name of NAMES) {
      const j = await joinPlayer(env, code, name);
      const peer = await connectPlayer(env, j.cookie);
      const st = await peer.wait((s) => s.mode === 'waiting');
      players.push({ id: st.you.id, name, cookie: j.cookie, peer });
    }
    await host.wait((s) => s.session.members.length === 8);
    const { peer: tv, ack: tvAck } = await connectTv(env, code);
    assert.equal(tvAck.ok, true);
    await tv.wait((s) => s.phase === 'waiting');

    // Host picks Hidden Word with 3 turns so the game finishes quickly.
    assert.equal(
      (await host.ack('host:action', { type: 'setGameSetup', gameId: 'hidden-word', options: { turns: 3, threshold: 95, clueSeconds: 45, guessSeconds: 30 } })).ok,
      true,
    );
    await host.wait((s) => s.session.defaultGameId === 'hidden-word');
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'hidden-word' })).ok, true);
    let hs = await host.wait((s) => s.game && s.game.gameId === 'hidden-word' && s.game.phase === 'dealing');
    assert.equal(hs.game.title, 'Hidden Word');
    assert.ok(hs.game.host?.hint, 'host dealing hint comes from the game');
    let tvs = await tv.wait((s) => s.phase === 'dealing');
    assert.equal(tvs.game.view.phase, 'dealing');
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'dealing');
      assert.equal(st.view.phase, 'dealing');
      assert.equal(st.view.you, null);
    }

    // The draw: everyone gets a private setter position 1..8.
    for (const p of players) {
      assert.equal((await p.peer.ack('game:draw')).ok, true);
      const st = await p.peer.wait((s) => s.view?.drawn === true);
      assert.equal(typeof st.view.you.setterPosition, 'number');
    }
    const positions = players.map((p) => p.peer.last.view.you.setterPosition).sort((a, b) => a - b);
    assert.deepEqual(positions, [1, 2, 3, 4, 5, 6, 7, 8]);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);

    // ---- TURN 1 · PICK ------------------------------------------------------
    hs = await host.wait((s) => s.game.phase === 'playing' && s.game.round === 1);
    assert.equal(hs.game.host.stepLabel, 'PICK HIDDEN WORD');
    assert.ok(Array.isArray(hs.game.host.stats) && hs.game.host.stats.length === 4);
    assert.equal(hs.game.host.roster.length, 8);
    const pickViews = await Promise.all(players.map((p) => p.peer.wait((s) => s.view?.step === 'pick' && s.view.round === 1)));
    const setterIdx = pickViews.findIndex((st) => st.view.you.isSetter);
    assert.ok(setterIdx >= 0, 'exactly one setter is flagged');
    const setter = players[setterIdx];
    assert.equal(pickViews.filter((st) => st.view.you.isSetter).length, 1);
    assert.equal(setter.peer.last.view.you.envelope.length, 5);
    for (let i = 0; i < players.length; i++) {
      if (i !== setterIdx) assert.equal(pickViews[i].view.you.envelope, null, 'envelope stays private');
    }
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.step === 'pick');
    assert.equal(JSON.stringify(tvs.game.view).includes('envelope'), false);
    assert.equal(tvs.game.view.scorer.label, 'Fake word scorer');
    assert.equal(tvs.game.view.threshold, 95);

    const envelope = setter.peer.last.view.you.envelope;
    const nonSetter = players[(setterIdx + 1) % players.length];
    assert.equal((await nonSetter.peer.ack('game:action', { type: 'pick_word', word: envelope[0] })).ok, false);
    assert.equal((await setter.peer.ack('game:action', { type: 'pick_word', word: 'notinthewordbank' })).ok, false);
    const hidden = envelope[3];
    assert.equal((await setter.peer.ack('game:action', { type: 'pick_word', word: hidden })).ok, true);

    // ---- TURN 1 · CLUE ------------------------------------------------------
    hs = await host.wait((s) => s.game.host.stepLabel === 'GIVE CLUES');
    await setter.peer.wait((s) => s.view?.step === 'clue' && s.view.you?.hiddenWord === hidden);
    assert.ok(simCalls.prepare.includes(hidden), 'scorer warm-up called when the word is picked');
    const otherSt = await nonSetter.peer.wait((s) => s.view?.step === 'clue');
    assert.equal(otherSt.view.you.hiddenWord, null);
    assert.equal(JSON.stringify(otherSt.view).includes(`"${hidden}"`), false, 'hidden word not leaked to guessers');
    tvs = await tv.wait((s) => s.game.view.step === 'clue');
    assert.equal(JSON.stringify(tvs.game.view).includes(`"${hidden}"`), false, 'hidden word not leaked to TV');

    assert.equal((await nonSetter.peer.ack('game:action', { type: 'clue', word: 'alpha' })).ok, false, 'only setter gives clues');
    assert.equal((await setter.peer.ack('game:action', { type: 'clue', word: 'alpha' })).ok, true);
    hs = await host.wait((s) => s.game.host.stats[2].value === '1 / 10');
    assert.equal(hs.game.host.stepLabel, 'GIVE CLUES');
    const afterClue = await nonSetter.peer.wait((s) => (s.view?.clues || []).length === 1);
    assert.deepEqual(afterClue.view.clues[0], { word: 'alpha', score: 88.4, stage: 1, auto: false });
    assert.equal(JSON.stringify(afterClue.view).includes(`"${hidden}"`), false);
    tvs = await tv.wait((s) => s.game.view.clues.length === 1);
    assert.equal(tvs.game.view.clues[0].score, 88.4);

    // A clue at/above the threshold immediately opens guessing.
    assert.equal((await setter.peer.ack('game:action', { type: 'clue', word: 'beta' })).ok, true);
    hs = await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal(hs.game.host.stats[0].value, '1 / 3');
    for (const p of players) await p.peer.wait((s) => s.view?.step === 'guess' && s.view.round === 1);
    tvs = await tv.wait((s) => s.game.view.step === 'guess');
    assert.equal(tvs.game.view.clues.length, 2);
    assert.equal(JSON.stringify(tvs.game.view).includes(`"${hidden}"`), false);
    const guessStarted = tvs.game.view.events.filter((e) => e.type === 'guess_started').pop();
    assert.equal(guessStarted.thresholdMet, true);
    assert.equal(simCalls.score.filter(([t, c]) => t === hidden && c === 'beta').length, 1);

    // ---- TURN 1 · GUESS -----------------------------------------------------
    const guessers = players.filter((p) => p.id !== setter.id);
    const winner = guessers[0];
    const buyer = guessers[1];
    assert.equal(setter.peer.last.view.you.hiddenWord, hidden, 'setter knows the word while guessing');
    assert.equal(JSON.stringify(winner.peer.last.view).includes(`"${hidden}"`), false);

    assert.equal((await setter.peer.ack('game:action', { type: 'guess', words: [hidden] })).ok, false, 'setter cannot guess');
    assert.equal((await buyer.peer.ack('game:action', { type: 'buy_extra' })).ok, true);
    assert.equal((await buyer.peer.ack('game:action', { type: 'buy_extra' })).ok, false, 'max one extra per turn');
    let bst = await buyer.peer.wait((s) => s.view?.you?.slots === 2);
    assert.equal(bst.view.you.extrasPaid, 1);
    assert.equal(bst.view.you.canBuyExtra, false);
    assert.equal((await buyer.peer.ack('game:action', { type: 'guess', words: ['wrongword', hidden] })).ok, true);
    assert.equal((await winner.peer.ack('game:action', { type: 'guess', words: [hidden.toUpperCase()] })).ok, true);
    // Another guesser cannot see locked guesses yet.
    const watcher = guessers[2];
    const mid = await watcher.peer.wait((s) => s.view?.submittedCount === 2);
    assert.equal(JSON.stringify(mid.view).includes('"wrongword"'), false, 'locked guesses stay sealed');
    assert.equal(mid.view.turnResult, null);

    for (const p of guessers.slice(2)) {
      assert.equal((await p.peer.ack('game:action', { type: 'guess', words: ['nope'] })).ok, true);
    }
    hs = await host.wait((s) => s.game.host.stepLabel === 'WORD REVEAL');
    assert.equal(hs.game.awaitingNextRound, true);
    assert.equal(hs.game.nextRound, 2);
    assert.equal(hs.game.timer?.endsAt, null, 'host-paced result has no clock');
    const resTurn1 = await winner.peer.wait((s) => s.view?.step === 'result' && s.view.round === 1);
    assert.equal(resTurn1.view.turnResult.hiddenWord, hidden);
    assert.equal(resTurn1.view.you.correct, true);
    assert.equal(resTurn1.view.you.score, 1);
    assert.equal(resTurn1.view.nextRound, 2);
    const buyerTurn1 = buyer.peer.last.view;
    assert.equal(buyerTurn1.you.correct, true);
    assert.equal(buyerTurn1.you.score, 1);
    assert.equal(buyerTurn1.you.extrasPaid, 1);
    assert.equal(setter.peer.last.view.you.correct, false);
    assert.equal(setter.peer.last.view.you.score, 0);
    tvs = await tv.wait((s) => s.game.view.step === 'result');
    assert.equal(tvs.game.view.turnResult.hiddenWord, hidden);
    assert.equal(tvs.game.view.turnResult.guesses.length, 7);
    assert.equal(tvs.game.view.awaitingNextRound, true);

    // Players cannot act during the reveal; the game stays paused until the host starts the next turn.
    assert.equal((await winner.peer.ack('game:action', { type: 'guess', words: ['x'] })).ok, false);
    assert.equal(host.last.game.awaitingNextRound, true);

    // ---- TURN 2 · forced through all 3 failed stages (host endRound) --------
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    hs = await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'PICK HIDDEN WORD');
    assert.equal(hs.game.awaitingNextRound, false);
    const pick2 = await Promise.all(players.map((p) => p.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'pick')));
    const setter2Idx = pick2.findIndex((st) => st.view.you.isSetter);
    assert.ok(setter2Idx >= 0 && setter2Idx !== setterIdx, 'a new setter takes over');
    const setter2 = players[setter2Idx];
    const before2 = setter2.peer.last.view.you.score;

    // pick → clue
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GIVE CLUES');
    // stage 1: clue → guess → stage 2 clue (+1)
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    hs = await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GIVE CLUES' && s.game.round === 2);
    await setter2.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'clue' && s.view.stage === 2);
    assert.equal(setter2.peer.last.view.you.score, before2 + 1);
    // stage 2: → guess → stage 3 (+2)
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    await host.wait((s) => s.game.host.stats[1].value === '3 / 3');
    await setter2.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'clue' && s.view.stage === 3);
    assert.equal(setter2.peer.last.view.you.score, before2 + 3);
    // stage 3: → guess → result (+3 more → +6 total)
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    hs = await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'WORD REVEAL');
    assert.equal(hs.game.awaitingNextRound, true);
    assert.equal(hs.game.nextRound, 3);
    const resTurn2 = await setter2.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'result');
    assert.equal(resTurn2.view.turnResult.reason, 'exhausted');
    assert.equal(resTurn2.view.turnResult.setterPoints, 6);
    assert.deepEqual(resTurn2.view.turnResult.stageAwards, [
      { stage: 1, points: 1 },
      { stage: 2, points: 2 },
      { stage: 3, points: 3 },
    ]);
    assert.equal(resTurn2.view.you.score, before2 + 6);
    tvs = await tv.wait((s) => s.game.view.step === 'result' && s.game.view.round === 2);
    assert.equal(tvs.game.view.turnResult.setterPoints, 6);

    // ---- TURN 3 (final) · guessed correctly → game ends & settles -----------
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    await host.wait((s) => s.game.round === 3 && s.game.host.stepLabel === 'PICK HIDDEN WORD');
    const pick3 = await Promise.all(players.map((p) => p.peer.wait((s) => s.view?.round === 3 && s.view?.step === 'pick')));
    const setter3Idx = pick3.findIndex((st) => st.view.you.isSetter);
    assert.ok(setter3Idx >= 0 && setter3Idx !== setterIdx && setter3Idx !== setter2Idx);
    const setter3 = players[setter3Idx];
    const hidden3 = pick3[setter3Idx].view.you.envelope[1];
    assert.equal((await setter3.peer.ack('game:action', { type: 'pick_word', word: hidden3 })).ok, true);
    await host.wait((s) => s.game.round === 3 && s.game.host.stepLabel === 'GIVE CLUES');
    // Use a real clue (delta < 95) then host forces guessing.
    assert.equal((await setter3.peer.ack('game:action', { type: 'clue', word: 'gamma' })).ok, true);
    await host.wait((s) => s.game.round === 3 && s.game.host.stats[2].value === '1 / 10');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    // clue timeout/force auto-reveals the closest unused word, then guessing opens.
    hs = await host.wait((s) => s.game.round === 3 && s.game.host.stepLabel === 'GUESS THE WORD');
    const guess3 = await tv.wait((s) => s.game.view.step === 'guess' && s.game.view.round === 3);
    const autoClue = guess3.game.view.clues[guess3.game.view.clues.length - 1];
    assert.equal(autoClue.word, 'pebble');
    assert.equal(autoClue.auto, true);
    assert.equal(autoClue.score, 84.2);

    const star = players.find((p) => p.id !== setter3.id && p.id !== players[setter2Idx].id && p.id !== players[setterIdx].id) || players.find((p) => p.id !== setter3.id);
    const guess3ers = players.filter((p) => p.id !== setter3.id);
    for (const p of guess3ers) {
      const words = p.id === star.id ? [hidden3] : ['nope'];
      assert.equal((await p.peer.ack('game:action', { type: 'guess', words })).ok, true);
    }
    hs = await host.wait((s) => s.game.ended === true && s.game.settled === true);
    const result = hs.game.result;
    assert.equal(hs.game.phase, 'ended');
    assert.equal(result.winner, 'champion');
    assert.equal(result.players.length, 8);
    assert.equal(result.reason, 'highest_score');
    // Ranked by score desc, payouts 4/2/1/0/0/0/-1/-2 minus extras.
    const scores = result.players.map((p) => p.score);
    for (let i = 1; i < scores.length; i++) assert.ok(scores[i - 1] >= scores[i], 'sorted by score');
    assert.equal(result.winnerId, result.players[0].id);
    const payouts = [4, 2, 1, 0, 0, 0, -1, -2];
    result.players.forEach((row, i) => {
      assert.equal(row.points, payouts[i] - row.extrasPaid);
      assert.equal(result.points[row.id], row.points);
    });
    // The turn-2 setter banked 6 and must win unless the turn-1 guessers outscored them (they could not: max 2).
    assert.equal(result.winnerId, players[setter2Idx].id);

    // Session scores update on host, phone and TV; history records the game.
    const hs2 = host.last;
    const hostMembers = Object.fromEntries(hs2.session.members.map((m) => [m.id, m]));
    for (const p of players) {
      assert.equal(hostMembers[p.id].points, 100 + result.points[p.id], `${p.name} session points`);
      assert.equal(hostMembers[p.id].globalPoints, 100 + result.points[p.id]);
    }
    assert.equal(hs2.session.history[0].gameId, 'hidden-word');
    assert.match(hs2.session.history[0].winnerLabel, /wins$/);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.view?.phase === 'ended');
      assert.equal(st.you.points, 100 + result.points[p.id]);
      assert.equal(st.view.result.winnerId, result.winnerId);
    }
    const tvEnd = await tv.wait((s) => s.phase === 'ended' && s.game.view.result);
    assert.equal(tvEnd.game.view.result.winnerId, result.winnerId);
    assert.equal(tvEnd.game.view.result.players.length, 8);
    assert.equal(tvEnd.game.view.result.points[players[setter2Idx].id], result.points[players[setter2Idx].id]);

    // Back to the waiting room.
    assert.equal((await host.ack('host:action', { type: 'finishGame' })).ok, true);
    await host.wait((s) => s.game === null);
    for (const p of players) await p.peer.wait((s) => s.mode === 'waiting');
  } finally {
    await env.close();
  }
});

test('Hidden Word: server handles scorer errors gracefully over sockets', async () => {
  let fail = true;
  const flakySim = {
    async prepare() {},
    async score(target, clue) {
      if (fail) throw new Error('scorer exploded');
      return { score: 91.5, mode: 'embeddings' };
    },
    async closest() {
      return null;
    },
    describe() {
      return { mode: 'embeddings', model: 'flaky', label: 'Flaky scorer' };
    },
  };
  const env = await startServer({ similarity: flakySim });
  try {
    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie, {
      hostName: 'Host',
      sessionName: 'Flaky Night',
      startingPoints: 10,
    });
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === session.code);
    const players = [];
    for (const name of NAMES) {
      const j = await joinPlayer(env, session.code, name);
      const peer = await connectPlayer(env, j.cookie);
      await peer.wait((s) => s.mode === 'waiting');
      players.push({ id: peer.last.you.id, name, peer });
    }
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'hidden-word' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, true);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    await host.wait((s) => s.game.phase === 'playing' && s.game.round === 1);
    const views = await Promise.all(players.map((p) => p.peer.wait((s) => s.view?.step === 'pick')));
    const setterIdx = views.findIndex((st) => st.view.you.isSetter);
    const setter = players[setterIdx];
    const word = views[setterIdx].view.you.envelope[0];
    assert.equal((await setter.peer.ack('game:action', { type: 'pick_word', word })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GIVE CLUES');
    // Scorer throws: the action fails cleanly and the game stays alive.
    const bad = await setter.peer.ack('game:action', { type: 'clue', word: 'sand' });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /could not score/i);
    assert.equal(host.last.game.host.stepLabel, 'GIVE CLUES');
    fail = false;
    assert.equal((await setter.peer.ack('game:action', { type: 'clue', word: 'sand' })).ok, true);
    await host.wait((s) => s.game.host.stats[2].value === '1 / 10');
  } finally {
    await env.close();
  }
});
