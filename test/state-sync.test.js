// Realtime state-management guarantees: every emitted host/tv/player payload
// carries a monotonic rev + server epoch, payloads arrive in order, concurrent
// actions are serialized without losing or double-applying transitions, and the
// REST host resync is versioned too.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore, SqliteStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'test-admin-key';
const ADMIN_KEY = process.env.ADMIN_KEY;

async function startServer(storeArg = null) {
  const store = storeArg || new MemoryStore();
  const srv = createAppServer({ port: 0, quiet: true, store });
  await srv.rehydrateOpenRooms();
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const port = srv.httpServer.address().port;
  const url = `http://127.0.0.1:${port}`;
  const peers = [];
  return {
    srv,
    url,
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

async function req(url, path, { body = null, cookie = '', method = body ? 'POST' : 'GET' } = {}) {
  const res = await fetch(url + path, {
    method,
    headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), ...(cookie ? { Cookie: cookie } : {}) },
    body: body ? JSON.stringify(body) : undefined,
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, cookie: cookieFromResponse(res, cookie) };
}

class Peer {
  constructor(url, { cookie = '', role = 'player', events = [] } = {}) {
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

function assertStrictlyIncreasingRevs(states, label) {
  let prev = -Infinity;
  let epoch = null;
  for (const p of states) {
    assert.equal(typeof p.rev, 'number', `${label} payload has numeric rev`);
    assert.equal(typeof p.epoch, 'string', `${label} payload has epoch`);
    assert.ok(p.rev > prev, `${label} rev must strictly increase (got ${p.rev} after ${prev})`);
    if (epoch == null) epoch = p.epoch;
    else assert.equal(p.epoch, epoch, `${label} epoch stays constant on one connection`);
    prev = p.rev;
  }
}

const NAMES = ['Ana', 'Ben', 'Cid', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];

test('state sync: versioned payloads, concurrent actions serialized, no stale host state, REST resync', async () => {
  const env = await startServer();
  try {
    const adm = await req(env.url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    assert.equal(adm.status, 200);
    const adminCookie = adm.cookie;
    const keyRes = await req(env.url, '/api/admin/action', { cookie: adminCookie, body: { type: 'createKeys', count: 1, label: 'sync' } });
    const keyId = keyRes.json.keys[0].id;
    const hc = await req(env.url, '/api/host/create', {
      body: { creationKey: keyId, hostName: 'Sync Host', sessionName: 'Sync Night', startingPoints: 50 },
    });
    assert.equal(hc.status, 200, JSON.stringify(hc.json));
    const hostCookie = hc.cookie;
    const code = hc.json.session.code;
    const sessionId = hc.json.session.id;

    const host = env.track(new Peer(env.url, { cookie: hostCookie, role: 'host', events: ['host:state'] }));
    await host.connected;
    await host.wait((s) => s.session?.code === code);
    const epoch = host.last.epoch;
    assert.equal(typeof epoch, 'string');
    assert.equal(typeof host.last.rev, 'number');

    const players = [];
    for (let i = 0; i < NAMES.length; i++) {
      const j = await req(env.url, '/api/join', { body: { code, name: NAMES[i], winningPhrase: `${NAMES[i]} wins tonight!` } });
      assert.equal(j.status, 200, JSON.stringify(j.json));
      const peer = env.track(new Peer(env.url, { cookie: j.cookie, role: 'player', events: ['player:state'] }));
      await peer.connected;
      await peer.wait((s) => s.mode === 'waiting');
      players.push({ id: peer.last.you.id, name: NAMES[i], cookie: j.cookie, peer });
    }
    await host.wait((s) => s.session.members.length === 8);
    const tv = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
    await tv.connected;
    const tvToken = host.last.session.tvToken;
    assert.equal((await tv.ack('tv:attach', { code, token: tvToken })).ok, true);
    await tv.wait((s) => s.phase === 'waiting');

    // Host picks Remove One (quick 6-round game).
    assert.equal(
      (await host.ack('host:action', { type: 'setGameSetup', gameId: 'remove-one', options: { cycles: 1, playSeconds: 90, keepSeconds: 40 } })).ok,
      true,
    );
    await host.wait((s) => s.session.defaultGameId === 'remove-one');
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'remove-one' })).ok, true);
    let hs = await host.wait((s) => s.game && s.game.phase === 'briefing');
    // Briefing gate: draw only opens after startDealing.
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.phase === 'dealing');
    await tv.wait((s) => s.phase === 'dealing');
    for (const p of players) await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'dealing');

    // All phones draw concurrently.
    const drawAcks = await Promise.all(players.map((p) => p.peer.ack('game:draw')));
    for (const a of drawAcks) assert.equal(a.ok, true, a.error);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    await host.wait((s) => s.game.phase === 'playing' && s.game.round === 1);
    for (const p of players) await p.peer.wait((s) => s.mode === 'game' && s.view?.step === 'play');

    // ---- Concurrent play submissions (8 phones at once) ----
    const playAcks = await Promise.all(
      players.map((p, i) => {
        const pair = i === 0 ? [1, 2] : [3, 4];
        return p.peer.ack('game:action', { type: 'play', cards: pair });
      }),
    );
    for (const a of playAcks) assert.equal(a.ok, true, a.error);
    await host.wait((s) => s.game.host?.stepLabel === 'KEEP ONE CARD');
    const tvKeep = await tv.wait((s) => s.phase === 'playing' && s.game.view.step === 'keep');
    assert.equal(tvKeep.game.view.roundState.played.length, 8);
    for (const p of players) await p.peer.wait((s) => s.view?.step === 'keep');
    // Host must never see a lower round/step after it has moved on, and revs strictly increase.
    assertStrictlyIncreasingRevs(host.states.filter((s) => s.session?.code === code), 'host');
    assertStrictlyIncreasingRevs(tv.states, 'tv');
    for (const p of players) assertStrictlyIncreasingRevs(p.peer.states, p.name);

    // ---- Concurrent keep submissions (8 phones at once) ----
    const keepAcks = await Promise.all(
      players.map((p, i) => p.peer.ack('game:action', { type: 'keep', card: i === 0 ? 1 : 3 })),
    );
    for (const a of keepAcks) assert.equal(a.ok, true, a.error);
    hs = await host.wait((s) => s.game.awaitingNextRound === true && s.game.round === 1);
    assert.equal(hs.game.phase, 'playing');
    const tvRes = await tv.wait((s) => s.game.view.step === 'result' && s.game.view.round === 1);
    assert.equal(tvRes.game.view.lastRound.winnerName, 'Ana');
    for (const p of players) await p.peer.wait((s) => s.view?.step === 'result' && s.view.round === 1);

    // ---- REST resync is versioned and matches the latest socket state ----
    const rest = await req(env.url, '/api/host/state', { cookie: hostCookie });
    assert.equal(rest.status, 200);
    assert.equal(typeof rest.json.rev, 'number');
    assert.equal(rest.json.epoch, epoch);
    assert.ok(rest.json.rev >= host.last.rev, 'REST resync revision is at least the latest socket rev');
    assert.equal(rest.json.game.round, 1);
    assert.equal(rest.json.game.awaitingNextRound, true);

    // ---- Two Start-round clicks fired at once: exactly one applies ----
    const roundBefore = host.last.rev;
    const twoStarts = await Promise.all([
      host.ack('host:action', { type: 'startRound' }),
      host.ack('host:action', { type: 'startRound' }),
    ]);
    assert.equal(twoStarts.filter((r) => r.ok).length, 1, 'exactly one concurrent startRound succeeds');
    assert.equal(twoStarts.filter((r) => !r.ok).length, 1, 'the second startRound is rejected cleanly');
    hs = await host.wait((s) => s.game.round === 2 && s.game.host?.stepLabel === 'PLAY TWO CARDS');
    assert.equal(hs.game.awaitingNextRound, false);
    await tv.wait((s) => s.game.view.round === 2 && s.game.view.step === 'play');
    assert.ok(host.last.rev > roundBefore);

    // Every phone receives the new round (same broadcast, independent sockets).
    for (const p of players) await p.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'play');

    // No payload delivered on a socket may ever carry a lower rev than one before it.
    assertStrictlyIncreasingRevs(host.states.filter((s) => s.session?.code === code), 'host (final)');
    assertStrictlyIncreasingRevs(tv.states, 'tv (final)');
    for (const p of players) {
      assertStrictlyIncreasingRevs(p.peer.states, p.name + ' (final)');
      assert.equal(p.peer.last.view.round, 2);
      assert.equal(p.peer.last.view.step, 'play');
    }
    assert.equal(host.last.game.round, 2);
    assert.equal(host.last.game.awaitingNextRound, false);
    assert.equal(sessionId, host.last.session.id);

    // ---- Explicit pull-sync events work for host, TV, and players ----
    const hostRevBefore = host.last.rev;
    assert.equal((await host.ack('host:sync')).ok, true);
    await host.wait((s) => s.rev > hostRevBefore && s.game.round === 2);

    const tvRevBefore = tv.last.rev;
    assert.equal((await tv.ack('tv:sync', { code, token: tvToken })).ok, true);
    await tv.wait((s) => s.rev > tvRevBefore && s.game.view.round === 2);

    const p0RevBefore = players[0].peer.last.rev;
    assert.equal((await players[0].peer.ack('player:sync')).ok, true);
    await players[0].peer.wait((s) => s.rev > p0RevBefore && s.view.round === 2);

    // ---- Unknown TV code explicitly flags notFound: true ----
    const badTv = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
    await badTv.connected;
    const badAttach = await badTv.ack('tv:attach', { code: 'ZZZZ' });
    assert.equal(badAttach.ok, false);
    assert.equal(badAttach.notFound, true);
  } finally {
    await env.close();
  }
});

test('SQLite persistence: full server restart mid-game preserves exact round without rollback', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-restart-'));
  const dbPath = path.join(dir, 'state.db');
  let store1 = new SqliteStore({ path: dbPath });
  let env1 = await startServer(store1);
  let hostCookie = '';
  let playerCookies = [];
  let code = '';
  let roomVersionBefore = 0;

  try {
    const adm = await req(env1.url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    const keyRes = await req(env1.url, '/api/admin/action', { cookie: adm.cookie, body: { type: 'createKeys', count: 1, label: 'restart' } });
    const hc = await req(env1.url, '/api/host/create', {
      body: { creationKey: keyRes.json.keys[0].id, hostName: 'Host', sessionName: 'Restart Night', startingPoints: 20 },
    });
    hostCookie = hc.cookie;
    code = hc.json.session.code;

    const host = env1.track(new Peer(env1.url, { cookie: hostCookie, role: 'host', events: ['host:state'] }));
    await host.connected;
    await host.wait((s) => s.session?.code === code);

    const peers = [];
    for (const nm of ['Ana', 'Ben', 'Cid']) {
      const j = await req(env1.url, '/api/join', { body: { code, name: nm, winningPhrase: `${nm} wins tonight!` } });
      playerCookies.push({ name: nm, cookie: j.cookie });
      const p = env1.track(new Peer(env1.url, { cookie: j.cookie, role: 'player', events: ['player:state'] }));
      await p.connected;
      await p.wait((s) => s.mode === 'waiting');
      peers.push(p);
    }

    assert.equal((await host.ack('host:action', { type: 'setGameSetup', gameId: 'remove-one', options: { cycles: 1, playSeconds: 90, keepSeconds: 40 } })).ok, true);
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'remove-one' })).ok, true);
    await host.wait((s) => s.game?.phase === 'briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game?.phase === 'dealing');
    await Promise.all(peers.map((p) => p.ack('game:draw')));
    await host.wait((s) => s.game?.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    await host.wait((s) => s.game?.round === 1);

    // Advance cleanly through Round 1 & Round 2 into Round 3.
    for (const [r, cards] of [
      [1, [[1, 2], [3, 4], [5, 6]]],
      [2, [[3, 4], [5, 6], [7, 8]]],
    ]) {
      await Promise.all(peers.map((p, i) => p.ack('game:action', { type: 'play', cards: cards[i] })));
      await host.wait((s) => s.game?.round === r && s.game?.host?.stepLabel === 'KEEP ONE CARD');
      await Promise.all(peers.map((p, i) => p.ack('game:action', { type: 'keep', card: cards[i][0] })));
      await host.wait((s) => s.game?.round === r && s.game?.awaitingNextRound === true);
      assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
      await host.wait((s) => s.game?.round === r + 1 && s.game?.awaitingNextRound === false);
    }

    roomVersionBefore = host.last.game.version;
    assert.ok(roomVersionBefore > 1);
  } finally {
    await env1.close();
    store1.close();
  }

  // Boot a completely fresh server process against the same SQLite DB.
  const store2 = new SqliteStore({ path: dbPath });
  const env2 = await startServer(store2);
  try {
    const host2 = env2.track(new Peer(env2.url, { cookie: hostCookie, role: 'host', events: ['host:state'] }));
    await host2.connected;
    const hs = await host2.wait((s) => s.game && s.game.round === 3);
    assert.equal(hs.game.round, 3, 'host resumes directly on Round 3 after server restart');
    assert.equal(hs.game.awaitingNextRound, false);
    assert.ok(hs.game.version >= roomVersionBefore);

    const tv2 = env2.track(new Peer(env2.url, { role: 'tv', events: ['tv:state'] }));
    await tv2.connected;
    assert.equal((await tv2.ack('tv:attach', { code, token: hs.session.tvToken })).ok, true);
    const ts = await tv2.wait((s) => s.game?.view?.round === 3);
    assert.equal(ts.game.view.step, 'play');

    for (const pc of playerCookies) {
      const p2 = env2.track(new Peer(env2.url, { cookie: pc.cookie, role: 'player', events: ['player:state'] }));
      await p2.connected;
      const ps = await p2.wait((s) => s.mode === 'game' && s.view?.round === 3);
      assert.equal(ps.view.step, 'play');
    }
  } finally {
    await env2.close();
    store2.close();
    fs.rmSync(dir, { recursive: true, force: true });
  }
});
