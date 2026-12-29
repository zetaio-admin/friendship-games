// Hidden Word end-to-end over real sockets: server async hooks + injected
// similarity scorer, v3 rules (host-configured 2–5 turns per player, round-robin
// #1 → #N turn rotation, simultaneous timed guessing with trimming, +2 / +4 / +6
// escalating clue-giver bonuses, spending 1 point for extra guess when score >= 1).
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'test-admin-key';
const ADMIN_KEY = process.env.ADMIN_KEY;

const SCORES = { alpha: 88.4, beta: 96.2, gamma: 62.0, delta: 94.9, epsilon: 95.5, zeta: 97.0, eta: 96.6 };
const simCalls = { prepare: [], score: [], closest: [] };
const fakeSim = {
  async prepare(target) {
    simCalls.prepare.push(target);
  },
  async score(target, clue) {
    simCalls.score.push([target, clue]);
    const key = String(clue).toLowerCase();
    const s = SCORES[key] ?? 40;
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
    this.last = null;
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

async function joinPlayer(env, code, name, winningPhrase = `${name} wins tonight!`) {
  const r = await post(env.url, '/api/join', { code, name, winningPhrase });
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
  const sess = await env.srv.data.getSessionByCode(code);
  const ack = await p.ack('tv:attach', { code, token: sess?.tvToken });
  return { peer: p, ack };
}

const NAMES = ['Ana', 'Ben', 'Cid', 'Dee'];

test('Hidden Word v3 over sockets: host turnsPerPlayer (2), #1→#N rotation, simultaneous trimmed guesses, +2/+4/+6 escalation, extra guess spending, and settlement', async () => {
  const env = await startServer({ similarity: fakeSim });
  try {
    const gamesRes = await fetch(`${env.url}/api/games`).then((r) => r.json());
    const hwMeta = gamesRes.games.find((g) => g.id === 'hidden-word');
    assert.ok(hwMeta);

    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie, {
      hostName: 'Night Host',
      sessionName: 'Hidden Word v3',
      startingPoints: 100,
    });
    const code = session.code;
    const host = await connectHost(env, hostCookie);
    const hInit = await host.wait((s) => s.session.code === code);
    const hwHostMeta = (hInit.games || []).find((g) => g.id === 'hidden-word');
    const turnsOpt = hwHostMeta?.optionDefs?.find((o) => o.key === 'turnsPerPlayer');
    assert.ok(turnsOpt, 'turnsPerPlayer host option exposed');
    assert.deepEqual(
      turnsOpt.choices.map((c) => c.value),
      [2, 3, 4, 5],
    );

    const players = [];
    for (const name of NAMES) {
      const j = await joinPlayer(env, code, name);
      const peer = await connectPlayer(env, j.cookie);
      const st = await peer.wait((s) => s.mode === 'waiting');
      players.push({ id: st.you.id, name, cookie: j.cookie, peer });
    }
    await host.wait((s) => s.session.members.length === 4);
    const { peer: tv, ack: tvAck } = await connectTv(env, code);
    assert.equal(tvAck.ok, true);

    // Host configures 2 turns per player (4 × 2 = 8 total turns)
    assert.equal(
      (await host.ack('host:action', { type: 'setGameSetup', gameId: 'hidden-word', options: { turnsPerPlayer: 2, clueSeconds: 240, guessSeconds: 600 } })).ok,
      true,
    );
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'hidden-word' })).ok, true);
    await host.wait((s) => s.game?.phase === 'briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game?.phase === 'dealing');

    // Draw: everyone gets position 1..4 + 2 private secret words
    for (const p of players) {
      assert.equal((await p.peer.ack('game:draw')).ok, true);
      const st = await p.peer.wait((s) => s.view?.drawn === true);
      assert.equal(st.view.you.dealtWords.length, 2);
    }
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);

    // Sort players by their drawn position (#1..#4)
    const ordered = players.slice().sort((a, b) => a.peer.last.view.you.setterPosition - b.peer.last.view.you.setterPosition);

    // ---- TURN 1 (Player #1): Multiple guessers guess correctly with whitespace → +1 each, setter 0, rotates to Player #2 ----
    let hs = await host.wait((s) => s.game.phase === 'playing' && s.game.round === 1);
    assert.equal(hs.game.host.stats[0].value, '1 / 8');
    const p1 = ordered[0];
    const p2 = ordered[1];
    const p3 = ordered[2];
    const p4 = ordered[3];

    const pick1 = await p1.peer.wait((s) => s.view?.round === 1 && s.view?.step === 'pick');
    assert.equal(pick1.view.you.isSetter, true);
    assert.equal(pick1.view.you.envelope.length, 2);
    const word1 = pick1.view.you.envelope[0];
    assert.equal((await p1.peer.ack('game:action', { type: 'pick_word', word: word1 })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GIVE CLUES');

    // Hit 95%+
    assert.equal((await p1.peer.ack('game:action', { type: 'clue', word: 'beta' })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');

    // At 0 pts, p2 cannot buy an extra guess
    assert.equal((await p2.peer.ack('game:action', { type: 'buy_extra' })).ok, false);

    // Both p2 and p3 submit trimmed matching guesses; p4 misses
    assert.equal((await p2.peer.ack('game:action', { type: 'guess', words: [`  ${word1}  `] })).ok, true);
    assert.equal((await p3.peer.ack('game:action', { type: 'guess', words: [` ${word1.toUpperCase()}! `] })).ok, true);
    assert.equal((await p4.peer.ack('game:action', { type: 'guess', words: ['nope'] })).ok, true);

    hs = await host.wait((s) => s.game.host.stepLabel === 'WORD REVEAL');
    const [res1, res1p3, res1p1] = await Promise.all([
      p2.peer.wait((s) => s.view?.round === 1 && s.view?.step === 'result'),
      p3.peer.wait((s) => s.view?.round === 1 && s.view?.step === 'result'),
      p1.peer.wait((s) => s.view?.round === 1 && s.view?.step === 'result'),
    ]);
    assert.equal(res1.view.you.score, 1);
    assert.equal(res1p3.view.you.score, 1);
    assert.equal(res1p1.view.you.score, 0, 'clue-giver scores 0 on correct guess');
    assert.equal(res1.view.turnResult.nextSetter, p2.id, 'rotates to Player #2');

    // ---- TURN 2 (Player #2): 3 unguessed stages → +2, +4 extra (6), +6 extra (12), rotates to Player #3 ----
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    const pick2 = await p2.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'pick');
    assert.equal(pick2.view.you.isSetter, true);
    const word2 = pick2.view.you.envelope[0];
    assert.equal((await p2.peer.ack('game:action', { type: 'pick_word', word: word2 })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GIVE CLUES');

    // Stage 1 unguessed → +2 (total for p2: 1 + 2 = 3)
    assert.equal((await p2.peer.ack('game:action', { type: 'clue', word: 'beta' })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');
    // p3 has 1 point → CAN spend 1 point for a 2nd guess!
    assert.equal((await p3.peer.ack('game:action', { type: 'buy_extra' })).ok, true);
    const p3AfterBuy = await p3.peer.wait((s) => s.view?.you?.slots === 2);
    assert.equal(p3AfterBuy.view.you.score, 0, '1 point spent immediately');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);

    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GIVE CLUES' && s.game.host.stats[1].value === '2 / 3');
    const p2S2 = await p2.peer.wait((s) => s.view?.round === 2 && s.view?.stage === 2);
    assert.equal(p2S2.view.you.wordPoints, 2);

    // Stage 2 unguessed → +4 extra (word bank 6)
    assert.equal((await p2.peer.ack('game:action', { type: 'clue', word: 'epsilon' })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GIVE CLUES' && s.game.host.stats[1].value === '3 / 3');
    const p2S3 = await p2.peer.wait((s) => s.view?.round === 2 && s.view?.stage === 3);
    assert.equal(p2S3.view.you.wordPoints, 6);

    // Stage 3 unguessed → +6 extra (word bank 12, p2 total score = 1 + 12 = 13)
    assert.equal((await p2.peer.ack('game:action', { type: 'clue', word: 'zeta' })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    const res2 = await p2.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'result');
    assert.equal(res2.view.turnResult.setterPoints, 12);
    assert.equal(res2.view.you.score, 13);
    assert.equal(res2.view.turnResult.nextSetter, p3.id, 'rotates to Player #3');

    // ---- TURNS 3..8: Fast-forward remaining turns (p3, p4, then Cycle 2: p1, p2, p3, p4) ----
    const expectedRemaining = [p3, p4, p1, p2, p3, p4];
    for (let i = 0; i < expectedRemaining.length; i++) {
      const turnNo = i + 3;
      const expSetter = expectedRemaining[i];
      assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
      const pv = await expSetter.peer.wait((s) => s.view?.round === turnNo && s.view?.step === 'pick');
      assert.equal(pv.view.you.isSetter, true, `Turn ${turnNo} belongs to ${expSetter.name}`);
      // Force pick -> clue -> clue_fail to advance cleanly
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      await host.wait((s) => s.game.round === turnNo && s.game.host.stepLabel === 'GIVE CLUES');
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      if (turnNo < 8) {
        await host.wait((s) => s.game.round === turnNo && s.game.host.stepLabel === 'WORD REVEAL');
      }
    }

    hs = await host.wait((s) => s.game.ended === true && s.game.settled === true);
    assert.equal(hs.game.result.wordsPlayed, 8);
    assert.equal(hs.game.result.winnerId, p2.id);
    const tvEnd = await tv.wait((s) => s.phase === 'ended' && s.game.view.result);
    assert.equal(tvEnd.game.view.result.winnerId, p2.id);
  } finally {
    await env.close();
  }
});

test('Hidden Word: server handles scorer errors gracefully over sockets', async () => {
  let fail = true;
  const flakySim = {
    async prepare() {},
    async score() {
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
    await host.wait((s) => s.game?.phase === 'briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game?.phase === 'dealing');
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
    const bad = await setter.peer.ack('game:action', { type: 'clue', word: 'sand' });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /could not score/i);
    fail = false;
    assert.equal((await setter.peer.ack('game:action', { type: 'clue', word: 'sand' })).ok, true);
    await host.wait((s) => s.game.host.stats[2].value === '1 / 20');
  } finally {
    await env.close();
  }
});
