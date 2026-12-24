// Platform end-to-end tests: admin keys, host sessions, global users/points,
// TV attach, full Virus game over real sockets, settling, rehydrate from store.
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'test-admin-key';
const ADMIN_KEY = process.env.ADMIN_KEY;

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

async function startServer(store = new MemoryStore()) {
  const srv = createAppServer({ port: 0, quiet: true, store });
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

async function get(url, path, cookie = '') {
  const res = await fetch(url + path, { headers: cookie ? { Cookie: cookie } : {} });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, cookie: cookieFromResponse(res, cookie) };
}

class Peer {
  constructor(url, { cookie = '', role = 'player', events = [] } = {}) {
    this.listeners = new Map();
    this.last = null;
    this.states = [];
    this.waiters = [];
    this.noSession = false;
    this.kicked = null;
    this.closed = null;
    this.disconnected = false;
    this.socket = ioClient(url, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      auth: { role },
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    const allEvents = new Set([...events, 'no_session', 'player:no_session', 'host:no_session', 'kicked', 'session:kicked', 'session:closed', 'host:closed', 'tv:session_closed']);
    for (const ev of allEvents) {
      this.socket.on(ev, (payload) => {
        if (ev === 'player:no_session' || ev === 'host:no_session') {
          this.noSession = true;
        } else if (ev === 'session:kicked') {
          this.kicked = payload?.message || 'kicked';
        } else if (ev === 'session:closed' || ev === 'host:closed' || ev === 'tv:session_closed') {
          this.closed = payload?.reason || ev;
        } else if (events.includes(ev)) {
          this.last = payload;
          this.states.push(payload);
          for (const w of [...this.waiters]) {
            if (w.pred(payload)) {
              this.waiters.splice(this.waiters.indexOf(w), 1);
              w.resolve(payload);
            }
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

  reset() {
    this.last = null;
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

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const all = (state) => Object.values(state.players);
const byRole = (state, role) => all(state).filter((p) => p.role === role);
const holder = (state) => all(state).find((p) => p.antibody);
const atNumber = (state, n) => state.players[state.byNumber[n]];

async function adminLogin(env) {
  const r = await post(env.url, '/api/admin/login', { key: ADMIN_KEY });
  assert.equal(r.status, 200);
  return r.cookie;
}

async function adminAction(env, cookie, action) {
  return post(env.url, '/api/admin/action', action, cookie);
}

async function createKey(env, adminCookie, label = '') {
  const r = await adminAction(env, adminCookie, { type: 'createKeys', count: 1, label });
  assert.equal(r.json.ok, true);
  return r.json.keys[0];
}

async function createSession(env, adminCookie, { hostName = 'Host', sessionName = 'Test Night', startingPoints = 100 } = {}) {
  const key = await createKey(env, adminCookie);
  const r = await post(env.url, '/api/host/create', {
    creationKey: key.id,
    hostName,
    sessionName,
    startingPoints,
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { hostCookie: r.cookie, session: r.json.session, key };
}

async function joinPlayer(env, code, name, cookie = '') {
  const r = await post(env.url, '/api/join', { code, name }, cookie);
  return r;
}

async function connectPlayer(env, cookie) {
  const p = env.track(new Peer(env.url, { cookie, role: 'player', events: ['player:state'] }));
  await p.connected;
  return p;
}

async function connectHost(env, cookie) {
  const p = env.track(new Peer(env.url, { cookie, role: 'host', events: ['host:state'] }));
  await p.connected;
  return p;
}

async function connectTv(env, code) {
  const p = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
  await p.connected;
  const ack = await p.ack('tv:attach', { code });
  return { peer: p, ack };
}

// ---------------------------------------------------------------------------
// Test 1: admin keys, host dashboard, global users, full game, settlement
// ---------------------------------------------------------------------------

test('admin keys → host session → join members → TV → full game → global points settle → finish & close', async () => {
  const env = await startServer();
  try {
    // ---- Admin auth ----
    assert.equal((await post(env.url, '/api/admin/login', { key: 'wrong' })).status, 401);
    const adminCookie = await adminLogin(env);
    let ov = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov.status, 200);
    assert.equal(ov.json.settings.defaultStartingPoints, 0);
    assert.equal(ov.json.games[0].id, 'virus');
    assert.equal((await get(env.url, '/api/admin/overview')).status, 401);

    // Settings + keys
    assert.equal((await adminAction(env, adminCookie, { type: 'setSettings', defaultStartingPoints: 25 })).json.ok, true);
    const key1 = await createKey(env, adminCookie, 'Friday night');
    const key2 = await createKey(env, adminCookie, 'Backup');
    assert.match(key1.id, /^[0-9a-f-]{36}$/);
    const keyBad = await createKey(env, adminCookie, 'Revoked');
    assert.equal((await adminAction(env, adminCookie, { type: 'revokeKey', keyId: keyBad.id })).json.ok, true);

    // Host creation guardrails
    assert.equal((await post(env.url, '/api/host/create', { creationKey: 'nope', hostName: 'H', sessionName: 'S' })).status, 403);
    assert.equal((await post(env.url, '/api/host/create', { creationKey: keyBad.id, hostName: 'H', sessionName: 'S' })).status, 403);
    assert.equal((await post(env.url, '/api/host/create', { creationKey: key1.id, hostName: '', sessionName: 'S' })).status, 400);
    assert.equal((await post(env.url, '/api/host/create', { creationKey: key1.id, hostName: 'H', sessionName: 'S', startingPoints: -5 })).status, 400);

    // Create session with a key (default starting points from settings when omitted)
    const hostCreate = await post(env.url, '/api/host/create', {
      creationKey: key1.id,
      hostName: 'Game Master',
      sessionName: 'Friday Night',
      startingPoints: 100,
    });
    assert.equal(hostCreate.status, 200, JSON.stringify(hostCreate.json));
    const hostCookie = hostCreate.cookie;
    const code = hostCreate.json.session.code;
    assert.match(code, /^[A-Z0-9]{4,5}$/);
    // Key is single-use & a host can only hold one open session
    assert.equal((await post(env.url, '/api/host/create', { creationKey: key1.id, hostName: 'Other', sessionName: 'X' })).status, 403);
    assert.equal((await post(env.url, '/api/host/create', { creationKey: key2.id, hostName: 'Other', sessionName: 'X' }, hostCookie)).status, 409);

    // ---- Host dashboard socket ----
    const host = await connectHost(env, hostCookie);
    let hs = await host.wait((s) => s.session.code === code);
    assert.equal(hs.session.name, 'Friday Night');
    assert.equal(hs.session.hostName, 'Game Master');
    assert.equal(hs.session.startingPoints, 100);
    assert.equal(hs.session.members.length, 0);
    assert.deepEqual(hs.games.map((g) => g.id), ['virus']);
    assert.equal(hs.games[0].optionDefs[0].key, 'roundMinutes');
    assert.equal(hs.game, null);
    // A socket without the host cookie cannot open a dashboard
    const badHost = env.track(new Peer(env.url, { role: 'host', events: ['host:state'] }));
    await badHost.connected;
    await sleep(120);
    assert.equal(badHost.noSession, true);

    // ---- TV attaches by session code ----
    const { peer: tv, ack: tvAck } = await connectTv(env, code);
    assert.equal(tvAck.ok, true);
    let tvs = await tv.wait((s) => s.session.code === code);
    assert.equal(tvs.phase, 'waiting');
    assert.equal(tvs.session.memberCount, 0);
    assert.equal(tvs.gameSetup.gameId, 'virus');
    assert.ok(Array.isArray(tvs.joinUrls));
    const { ack: badTvAck } = await connectTv(env, 'ZZZZ');
    assert.equal(badTvAck.ok, false);

    // ---- 8 players join (global users created with session starting points) ----
    const names = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Rex', 'Nia', 'Omar'];
    const players = [];
    for (let i = 0; i < names.length; i++) {
      const j = await joinPlayer(env, code, names[i]);
      assert.equal(j.status, 200, JSON.stringify(j.json));
      const peer = await connectPlayer(env, j.cookie);
      const st = await peer.wait((s) => s.mode === 'waiting');
      assert.equal(st.you.name, names[i]);
      assert.equal(st.you.points, 100, 'new global user starts with the session starting points');
      assert.equal(st.you.gamesPlayed, 0);
      players.push({ id: st.you.id, name: names[i], cookie: j.cookie, peer });
    }
    await host.wait((s) => s.session.members.length === 8);
    await tv.wait((s) => s.session.memberCount === 8);
    hs = host.last;
    assert.ok(hs.session.members.every((m) => m.points === 100));

    // Duplicate name rejected; unknown session rejected; bad names rejected
    assert.equal((await joinPlayer(env, code, 'maya')).status, 409);
    assert.equal((await joinPlayer(env, 'ZZZZ', 'Nobody')).status, 404);
    assert.equal((await joinPlayer(env, code, '   ')).status, 400);
    // Same user + cookie rejoining same session is idempotent
    const rejoin = await joinPlayer(env, code, 'Maya', players[0].cookie);
    assert.equal(rejoin.status, 200);
    assert.equal(rejoin.json.resumed, true);
    await sleep(100);
    assert.equal((await host.wait((s) => s.session.members.length === 8)).session.members.length, 8);

    // ---- Host configures the game & starts ----
    // Player sockets cannot use host actions (they aren't host sockets; ack never comes) — verify via a separate host socket attempt with wrong cookie already done above.
    const badOpt = await host.ack('host:action', { type: 'setGameSetup', gameId: 'virus', options: { roundMinutes: 999 } });
    assert.equal(badOpt.ok, false);
    const goodOpt = await host.ack('host:action', { type: 'setGameSetup', gameId: 'virus', options: { roundMinutes: 15 } });
    assert.equal(goodOpt.ok, true);
    hs = await host.wait((s) => s.session.gameOptions.roundMinutes === 15);

    const startAck = await host.ack('host:action', { type: 'startGame', gameId: 'virus' });
    assert.equal(startAck.ok, true, startAck.error);
    hs = await host.wait((s) => s.game && s.game.phase === 'dealing');
    const gameCode = hs.game.code;
    assert.equal(hs.game.title, 'The Virus Game');
    // A second game cannot start while one is active
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, false);
    // Session close blocked while game active
    assert.equal((await host.ack('host:action', { type: 'closeSession' })).ok, false);

    // TV + players see dealing
    tvs = await tv.wait((s) => s.phase === 'dealing');
    assert.equal(tvs.game.room.phase, 'dealing');
    assert.equal(tvs.game.view.phase, 'dealing');
    assert.equal(tvs.game.view.drawnCount, 0);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'dealing');
      assert.equal(st.view.phase, 'dealing');
      assert.equal(st.view.drawn, false);
      assert.equal(st.view.you, null, 'no secret data before drawing');
      assert.equal(st.room.you.isHost, false);
      p.peer.reset();
    }

    // ---- The Draw ----
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, false, 'cannot begin before everyone draws');
    for (const p of players) {
      const res = await p.peer.ack('game:draw');
      assert.equal(res.ok, true);
      const st = await p.peer.wait((s) => s.view?.drawn === true);
      assert.ok(st.view.you.role);
      assert.equal(JSON.stringify(st.view.you).includes('antibody'), false);
    }
    hs = await host.wait((s) => s.game && s.game.drawnCount === 8 && s.game.allDrawn);
    tvs = await tv.wait((s) => s.phase === 'dealing' && s.game.view.drawnCount === 8);
    // host can reveal remaining on a fresh game later; for now begin round 1
    const beginAck = await host.ack('host:action', { type: 'beginRound1' });
    assert.equal(beginAck.ok, true, beginAck.error);
    hs = await host.wait((s) => s.game && s.game.phase === 'playing' && s.game.round === 1);
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.round === 1);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'playing' && s.view.round === 1);
      assert.equal(st.view.you.canAct, true);
      assert.ok(st.view.timer.endsAt > Date.now());
      assert.equal(typeof st.you.points, 'number');
    }
    assert.ok(hs.game.timer.endsAt > Date.now());

    // White-box access to authoritative state for the scripted scenario
    const room = await env.srv.liveRooms.get(gameCode);
    assert.ok(room);
    const state = room.gameState;
    const peers = Object.fromEntries(players.map((p) => [p.id, p.peer]));

    // Collect each player's private role from their own view
    const info = {};
    for (const p of players) {
      const st = p.peer.last;
      info[p.id] = { role: st.view.you.role, number: st.view.you.number, teammates: st.view.teammates, peer: p.peer, name: p.name };
    }
    const roleCounts = {};
    for (const id of Object.keys(info)) roleCounts[info[id].role] = (roleCounts[info[id].role] || 0) + 1;
    assert.deepEqual(roleCounts, { terrorist: 2, citizen: 2, researcher: 2, journalist: 1, officer: 1 });
    const numbers = Object.values(info).map((x) => x.number).sort((a, b) => a - b);
    assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7, 8]);
    // Redaction in private views
    for (const id of Object.keys(info)) {
      const x = info[id];
      for (const id2 of Object.keys(info)) {
        if (id2 === id) continue;
        if (x.role === 'terrorist' && info[id2].role === 'terrorist') continue;
        if (x.role === 'researcher' && info[id2].role === 'researcher') continue;
        const json = JSON.stringify(x.peer.last);
        assert.equal(
          json.includes(`"id":"${id2}","name":"${info[id2].name}","number":${info[id2].number},"role":"${info[id2].role}"`),
          false,
          'other players roles never leak',
        );
      }
    }

    const T = byRole(state, 'terrorist');
    const t1 = info[T[0].id].peer;
    const t2 = info[T[1].id].peer;
    const R = byRole(state, 'researcher');
    const r1 = info[R[0].id].peer;
    const r2 = info[R[1].id].peer;
    const J = byRole(state, 'journalist')[0];
    const jPeer = info[J.id].peer;
    const O = byRole(state, 'officer')[0];
    const oPeer = info[O.id].peer;
    const C = byRole(state, 'citizen').find((c) => !c.antibody);
    const cPeer = info[C.id].peer;
    const holderP = holder(state);
    const dist = (a, b) => Math.min((a - b + 8) % 8, (b - a + 8) % 8);
    // Avoid making a Researcher the seed: the seed dies at the start of round 3, and both Researchers act in rounds 2–3.
    const seedNum = [1, 2, 3, 4, 5, 6, 7, 8].find(
      (n) => atNumber(state, n).alive && atNumber(state, n).role !== 'researcher' && dist(n, holderP.number) >= 2,
    );
    const seedP = atNumber(state, seedNum);

    // ---- Round 1 actions ----
    // Non-players / wrong roles rejected
    assert.equal((await cPeer.ack('game:action', { type: 'shoot', targetId: seedP.id })).ok, false);
    assert.equal((await t1.ack('game:action', { type: 'use_bullet', targetId: T[0].id })).ok, false, 'cannot shoot self');
    // Officer shoots first (we'll use the Officer later for a wrong guess check)
    // Sealed guess by a citizen on T1 (correct at game end)
    assert.equal((await cPeer.ack('game:action', { type: 'guess', targetId: T[0].id, role: 'terrorist' })).ok, true);
    assert.equal((await cPeer.ack('game:action', { type: 'guess', targetId: T[1].id, role: 'terrorist' })).ok, false, 'one guess per game');
    await cPeer.wait((s) => s.view.notices.some((n) => n.type === 'guess_submitted'));
    // Not leaked to target / TV / host dashboard
    assert.equal(JSON.stringify(peers[T[0].id].last).includes('guess_submitted'), false);
    assert.equal(JSON.stringify(tv.last).includes('"guesses"'), false);
    assert.equal(JSON.stringify(host.last).includes('"guesses"'), false);
    // Invalid guesses
    assert.equal((await oPeer.ack('game:action', { type: 'guess', targetId: O.id, role: 'officer' })).ok, false, 'cannot guess self');
    assert.equal((await oPeer.ack('game:action', { type: 'guess', targetId: T[0].id, role: 'nonsense' })).ok, false);
    assert.equal((await t1.ack('game:action', { type: 'guess', targetId: T[1].id, role: 'terrorist' })).ok, false, 'partner');
    // Officer seals a WRONG guess (Thinks R1 is a Terrorist)
    assert.equal((await oPeer.ack('game:action', { type: 'guess', targetId: R[0].id, role: 'terrorist' })).ok, true);

    // Terrorist seeds the virus (shared once)
    assert.equal((await t1.ack('game:action', { type: 'use_virus', targetId: seedP.id })).ok, true);
    assert.equal((await t2.ack('game:action', { type: 'use_virus', targetId: holderP.id })).ok, false);
    await t2.wait((s) => s.view.notices.some((n) => n.type === 'virus_released'));
    // TV/host show no secret infection info
    assert.equal(JSON.stringify(tv.last).includes('"antibody"'), false);
    assert.equal(JSON.stringify(tv.last).includes('"infected"'), false);
    assert.equal(host.last.game.infectedCount, null);
    assert.ok(tv.last.game.view.players.filter((p) => p.alive).every((p) => p.role === null));

    // Researcher mission in R1 on a non-holder (will fail) — shared once per round
    const nonHolder = all(state).find((p) => p.alive && !p.antibody && p.id !== R[0].id && p.id !== R[1].id);
    assert.equal((await r1.ack('game:action', { type: 'research', targetId: nonHolder.id })).ok, true);
    assert.equal((await r2.ack('game:action', { type: 'research', targetId: holderP.id })).ok, false);
    await r2.wait((s) => s.view.notices.some((n) => n.type === 'research_submitted'));

    // Journalist investigates the holder → 'citizen', never antibody
    assert.equal((await jPeer.ack('game:action', { type: 'investigate', targetId: holderP.id })).ok, true);
    await jPeer.wait((s) => s.view.notices.some((n) => n.type === 'investigation_result'));
    assert.equal(jPeer.last.view.notices.find((n) => n.type === 'investigation_result').role, 'citizen');
    assert.equal(JSON.stringify(jPeer.last.view.notices).includes('antibody'), false);

    // Host pause/resume
    assert.equal((await host.ack('host:action', { type: 'pause' })).ok, true);
    await host.wait((s) => s.game.timer.paused === true);
    await tv.wait((s) => s.game.view.timer.paused === true);
    assert.equal((await host.ack('host:action', { type: 'resume' })).ok, true);
    await host.wait((s) => s.game.timer.paused === false && s.game.timer.endsAt > 0);

    // ---- End round 1 → round 2: virus spreads to both neighbours ----
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.round === 2);
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.round === 2);
    const ev2 = tvs.game.view.events.filter((e) => e.type === 'round_started').at(-1);
    assert.equal(ev2.infectedCount, 3);
    assert.equal(ev2.virusDeaths.length, 0);
    assert.equal(ev2.cureProgress, 0);
    assert.equal(hs.game.infectedCount, 3);
    const nPlus = (seedNum % 8) + 1;
    const nMinus = ((seedNum - 2 + 8) % 8) + 1;
    assert.equal(atNumber(state, nPlus).infected, true);
    assert.equal(atNumber(state, nMinus).infected, true);

    // ---- Round 2: Researcher mission on holder succeeds → progress 1 at R3 ----
    assert.equal((await r1.ack('game:action', { type: 'research', targetId: holderP.id })).ok, true);
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.round === 3);
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.round === 3);
    const ev3 = tvs.game.view.events.filter((e) => e.type === 'round_started').at(-1);
    assert.equal(ev3.cureProgress, 1);
    assert.equal(ev3.progressed, true);
    assert.deepEqual(ev3.virusDeaths.map((d) => d.number), [seedNum]);
    assert.equal(atNumber(state, seedNum).alive, false);
    assert.equal(hs.game.cureProgress, 1);
    assert.equal(hs.game.aliveCount, 7);

    // ---- Round 3: second successful mission → cure completes at R4 start → game ends ----
    assert.equal((await r2.ack('game:action', { type: 'research', targetId: holderP.id })).ok, true);
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.ended === true && s.game.settled === true);
    tvs = await tv.wait((s) => s.phase === 'ended');
    const result = tvs.game.view.result;
    assert.equal(result.winner, 'citizens');
    assert.equal(result.reason, 'cure');
    assert.equal(result.round, 4);
    assert.equal(hs.game.result.winner, 'citizens');

    // ---- Independent verification of points: result deltas + Secret Keeper + guesses ----
    const expectedDelta = {};
    for (const p of result.players) {
      let delta = 0;
      if (p.team === 'citizen') {
        delta += 1;
        if (p.role === 'citizen' && p.alive) delta += 1;
        if (p.role === 'journalist' && p.alive) delta += 1;
        if (p.role === 'researcher') delta += 1; // cure developed
      }
      expectedDelta[p.id] = delta;
    }
    // Guesses: cPeer guessed T[0] (terrorist) correctly: guesser +2, target -1
    assert.equal(result.guesses.length, 2);
    expectedDelta[C.id] += 2;
    expectedDelta[T[0].id] -= 1;
    // oPeer guessed R[0] (researcher) as terrorist: wrong → guesser -1
    expectedDelta[O.id] -= 1;
    // Secret Keeper: least correct guesses = 0 for everyone except T[0] (1) → +3 each for the rest
    for (const p of result.players) {
      if (p.id !== T[0].id) expectedDelta[p.id] += 3;
    }
    for (const p of result.players) {
      assert.equal(result.points[p.id], expectedDelta[p.id], `delta for ${p.name} (${p.role})`);
    }
    assert.equal(result.points[T[0].id], expectedDelta[T[0].id]);
    assert.equal(result.secretBonus.minCorrectGuesses, 0);
    assert.ok(!result.secretBonus.recipients.includes(T[0].id));
    assert.ok(result.secretBonus.recipients.includes(C.id));

    // ---- Global points settled into user profiles + session history ----
    const ov2 = await get(env.url, '/api/admin/overview', adminCookie);
    const userById = Object.fromEntries(ov2.json.users.map((u) => [u.id, u]));
    for (const p of players) {
      const u = userById[p.id];
      assert.equal(u.points, 100 + result.points[p.id], `${p.name} global points = starting 100 + game delta`);
      assert.equal(u.gamesPlayed, 1);
      const row = result.players.find((x) => x.id === p.id);
      assert.equal(u.wins, row.team === 'citizen' ? 1 : 0, `${p.name} team wins`);
    }
    // Each player's phone shows the ended result and their updated global total
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.view?.phase === 'ended');
      assert.equal(st.you.points, 100 + result.points[p.id]);
      assert.equal(st.view.result.winner, 'citizens');
    }
    // Session history recorded once
    hs = host.last;
    assert.equal(hs.session.history.length, 1);
    assert.equal(hs.session.history[0].winner, 'citizens');
    assert.equal(hs.session.history[0].points.length, 8);

    // ---- Finish game → everyone returns to the waiting room ----
    assert.equal((await host.ack('host:action', { type: 'finishGame' })).ok, true);
    hs = await host.wait((s) => s.game === null);
    tvs = await tv.wait((s) => s.phase === 'waiting');
    assert.equal(tvs.session.memberCount, 8);
    assert.equal(tvs.session.history.length, 1);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'waiting');
      assert.equal(st.you.points, 100 + result.points[p.id]);
      assert.ok(st.leaderboard.some((l) => l.id === p.id));
    }
    // Room snapshot removed after finish
    assert.equal(await env.srv.data.getRoomSnapshot(gameCode), null);

    // ---- Second game in the same session: start, then admin force-delete session ----
    const startAck2 = await host.ack('host:action', { type: 'startGame', gameId: 'virus' });
    assert.equal(startAck2.ok, true, startAck2.error);
    hs = await host.wait((s) => s.game && s.game.phase === 'dealing');
    const game2Code = hs.game.code;
    assert.notEqual(game2Code, gameCode);
    // Admin overview shows the active game
    const ov3 = await get(env.url, '/api/admin/overview', adminCookie);
    const row = ov3.json.sessions.find((s) => s.code === code);
    assert.equal(row.activeGame.gameId, 'virus');
    assert.equal(row.activeGame.phase, 'dealing');
    assert.equal(row.memberCount, 8);
    // Admin cannot delete a user who is playing in an active game
    assert.equal((await adminAction(env, adminCookie, { type: 'deleteUser', userId: players[0].id })).status, 409);

    // Admin adjusts a user's global points
    const adj = await adminAction(env, adminCookie, { type: 'setUserPoints', userId: players[1].id, points: 500 });
    assert.equal(adj.json.ok, true);
    assert.equal(adj.json.user.points, 500);
    await players[1].peer.wait((s) => s.you && s.you.points === 500);

    // Admin force-deletes the session (active game is cleaned up)
    assert.equal((await adminAction(env, adminCookie, { type: 'deleteSession', sessionId: hs.session.id })).json.ok, true);
    await host.waitForClose?.();
    await sleep(150);
    assert.ok(host.closed, 'host receives host:closed');
    assert.ok(tv.closed, 'tv receives tv:session_closed');
    for (const p of players) assert.ok(p.peer.closed, 'players receive session:closed');
    const ov4 = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov4.json.sessions.some((s) => s.code === code), false);
    assert.equal(await env.srv.data.getRoomSnapshot(game2Code), null);
    // The former host cookie no longer opens a session
    const host2 = await connectHost(env, hostCookie);
    await sleep(120);
    assert.equal(host2.noSession, true);

    // ---- Global users persist across sessions ----
    const { hostCookie: hostBCookie, session: sessionB } = await createSession(env, adminCookie, {
      hostName: 'Second Host',
      sessionName: 'Other Night',
      startingPoints: 10,
    });
    const rejoinCookie = players[0].cookie;
    const jB = await joinPlayer(env, sessionB.code, 'Maya', rejoinCookie);
    assert.equal(jB.status, 200, JSON.stringify(jB.json));
    const peerB = await connectPlayer(env, rejoinCookie);
    const stB = await peerB.wait((s) => s.session.code === sessionB.code && s.mode === 'waiting');
    assert.equal(stB.you.id, players[0].id, 'same global user');
    assert.equal(stB.you.points, 100 + result.points[players[0].id], 'global points carried across sessions');
    assert.equal(stB.you.gamesPlayed, 1);
    // A brand-new user in session B starts with session B's starting points (10)
    const jNew = await joinPlayer(env, sessionB.code, 'Fresh');
    assert.equal(jNew.status, 200);
    const peerNew = await connectPlayer(env, jNew.cookie);
    const stNew = await peerNew.wait((s) => s.you.name === 'Fresh');
    assert.equal(stNew.you.points, 10);

    // Host closes session B via dashboard action
    const hostB = await connectHost(env, hostBCookie);
    await hostB.wait((s) => s.session.code === sessionB.code);
    assert.equal((await hostB.ack('host:action', { type: 'closeSession' })).ok, true);
    await sleep(150);
    assert.ok(hostB.closed);
    assert.ok(peerB.closed);
    assert.ok(peerNew.closed);
    // Closed session code can no longer be joined
    assert.equal((await joinPlayer(env, sessionB.code, 'Late')).status, 404);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Test 2: session setup edge cases, member removal, starting points, setup options
// ---------------------------------------------------------------------------

test('session setup: starting points default/override, removal, host setup, member limits, leave', async () => {
  const env = await startServer();
  try {
    const adminCookie = await adminLogin(env);
    await adminAction(env, adminCookie, { type: 'setSettings', defaultStartingPoints: 25 });
    const key = await createKey(env, adminCookie);
    // Omit startingPoints → uses global default (25)
    const hc = await post(env.url, '/api/host/create', { creationKey: key.id, hostName: 'Host', sessionName: 'Defaults' });
    assert.equal(hc.status, 200, JSON.stringify(hc.json));
    const hostCookie = hc.cookie;
    const code = hc.json.session.code;
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === code);
    assert.equal(host.last.session.startingPoints, 25);

    // Starting points can be changed for future joiners
    assert.equal((await host.ack('host:action', { type: 'setStartingPoints', startingPoints: 40 })).ok, true);
    await host.wait((s) => s.session.startingPoints === 40);
    const u1 = await joinPlayer(env, code, 'First');
    assert.equal(u1.status, 200);
    const p1 = await connectPlayer(env, u1.cookie);
    const s1 = await p1.wait((s) => s.mode === 'waiting');
    assert.equal(s1.you.points, 40);

    // More players join; start is blocked below the game minimum (8)
    for (let i = 2; i <= 7; i++) assert.equal((await joinPlayer(env, code, 'P' + i)).status, 200);
    await host.wait((s) => s.session.members.length === 7);
    const tooFew = await host.ack('host:action', { type: 'startGame', gameId: 'virus' });
    assert.equal(tooFew.ok, false);
    assert.match(tooFew.error, /at least 8/);

    // Host removes a member while waiting (they get kicked, their cookie is freed from the session)
    const victimId = host.last.session.members[1].id; // P2
    assert.equal((await host.ack('host:action', { type: 'removeMember', userId: victimId })).ok, true);
    await host.wait((s) => s.session.members.length === 6);
    // Re-add to reach 8
    const j2 = await joinPlayer(env, code, 'P2');
    assert.equal(j2.status, 200);
    const p2 = await connectPlayer(env, j2.cookie);
    await p2.wait((s) => s.mode === 'waiting');
    for (const n of ['P8', 'P9']) assert.equal((await joinPlayer(env, code, n)).status, 200);
    await host.wait((s) => s.session.members.length === 9);

    // Wait: 6 + 1 + 2 = 9 members → more than 8 allowed? Virus supports 8–12, so 9 is fine.
    // Leave session works before a game starts (phone action)
    const p9 = await (async () => {
      const j = await joinPlayer(env, code, 'Leaver');
      return j.cookie;
    })();
    const leaver = await connectPlayer(env, p9);
    await leaver.wait((s) => s.you.name === 'Leaver');
    assert.equal((await leaver.ack('session:leave')).ok, true);
    await sleep(120);
    assert.equal(leaver.noSession, true);
    await host.wait((s) => s.session.members.length === 9);

    // setGameSetup validation & persistence
    assert.equal((await host.ack('host:action', { type: 'setGameSetup', gameId: 'nope' })).ok, false);
    assert.equal((await host.ack('host:action', { type: 'setGameSetup', gameId: 'virus', options: { roundMinutes: 10 } })).ok, true);
    await host.wait((s) => s.session.gameOptions.roundMinutes === 10);

    // Start → dealing → revealAll (host) → beginRound1
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal(host.last.game.totalPlayers, 9);
    // leave blocked while playing
    const firstPeer = p1;
    // find a player socket who is in this game and try leaving during dealing
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, true);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'playing' && s.game.round === 1);
    assert.equal((await firstPeer.ack('session:leave')).ok, false, 'cannot leave during an active game');

    // Pause/resume + timer auto-advance (white-box shorten remaining time)
    assert.equal((await host.ack('host:action', { type: 'pause' })).ok, true);
    await host.wait((s) => s.game.timer.paused === true);
    const liveRoom = await env.srv.liveRooms.get(host.last.game.code);
    liveRoom.gameState.timer.remainingMs = 60;
    assert.equal((await host.ack('host:action', { type: 'resume' })).ok, true);
    await host.wait((s) => s.game && s.game.round === 2, 4000);
    assert.ok(liveRoom.gameState.timer.endsAt > Date.now() + 60_000, 'fresh clock on the new round');

    // Session cannot be closed mid-game
    assert.equal((await host.ack('host:action', { type: 'closeSession' })).ok, false);
    // finishGame cannot be called while the game is running
    assert.equal((await host.ack('host:action', { type: 'finishGame' })).ok, false);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Test 3: admin API edge cases + persistence & rehydrate from the shared store
// ---------------------------------------------------------------------------

test('admin actions and hydration from the shared store (simulated second instance)', async () => {
  const store = new MemoryStore();
  const envA = await startServer(store);
  const envB = await startServer(store);
  try {
    // Admin login/logout
    const adminCookie = await adminLogin(envA);
    await adminAction(envA, adminCookie, { type: 'setSettings', defaultStartingPoints: 15 });
    const key = await createKey(envA, adminCookie);
    // Admin createKeys count validation
    const many = await adminAction(envA, adminCookie, { type: 'createKeys', count: 50 });
    assert.equal(many.json.keys.length, 20, 'capped at 20 per call');
    assert.equal((await adminAction(envA, adminCookie, { type: 'nope' })).status, 400);
    assert.equal((await adminAction(envA, adminCookie, { type: 'setSettings', defaultStartingPoints: -1 })).status, 400);

    // Host creates session on instance A
    const hc = await post(envA.url, '/api/host/create', { creationKey: key.id, hostName: 'Host', sessionName: 'Hydrate Night' });
    assert.equal(hc.status, 200, JSON.stringify(hc.json));
    const hostCookie = hc.cookie;
    const code = hc.json.session.code;
    const hostA = await connectHost(envA, hostCookie);
    await hostA.wait((s) => s.session.code === code);
    const sessionId = hostA.last.session.id;
    assert.equal(hostA.last.session.startingPoints, 15, 'uses default starting points from settings');

    // 8 players join on instance A
    const joined = [];
    for (let i = 1; i <= 8; i++) {
      const j = await joinPlayer(envA, code, 'P' + i);
      assert.equal(j.status, 200, JSON.stringify(j.json));
      joined.push({ cookie: j.cookie, name: 'P' + i });
    }
    await hostA.wait((s) => s.session.members.length === 8);

    // Host starts the game on instance A
    assert.equal((await hostA.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    await hostA.wait((s) => s.game && s.game.phase === 'dealing');
    const gameCode = hostA.last.game.code;
    await sleep(80);
    // Snapshot is in the shared store
    const snap = await store.get('dp:room:' + gameCode);
    assert.ok(snap);
    assert.equal(snap.phase, 'dealing');
    assert.equal(snap.players.length, 8);

    // ---- Instance B (fresh process) sees everything from the store ----
    const ovB = await get(envB.url, '/api/admin/overview', adminCookie);
    assert.equal(ovB.status, 200, 'admin session persisted in store');
    assert.equal(ovB.json.sessions.some((s) => s.code === code && s.activeGame?.phase === 'dealing'), true);
    assert.equal(ovB.json.users.length, 8);

    const hostB = await connectHost(envB, hostCookie);
    const hb = await hostB.wait((s) => s.session.code === code);
    assert.equal(hb.session.members.length, 8);
    assert.equal(hb.game.code, gameCode);
    assert.equal(hb.game.phase, 'dealing');

    const { peer: tvB, ack: tvAck } = await connectTv(envB, code);
    assert.equal(tvAck.ok, true);
    const tvStateB = await tvB.wait((s) => s.session.code === code);
    assert.equal(tvStateB.phase, 'dealing');
    assert.equal(tvStateB.game.code, gameCode);

    // Player socket on instance B gets the game; can draw there (room rehydrated from snapshot)
    const playerB = await connectPlayer(envB, joined[0].cookie);
    const stB = await playerB.wait((s) => s.mode === 'game' && s.room.phase === 'dealing');
    assert.equal(stB.room.code, gameCode);
    assert.equal(stB.you.name, 'P1');
    const drawAck = await playerB.ack('game:draw');
    assert.equal(drawAck.ok, true, drawAck.error);
    await playerB.wait((s) => s.view?.drawn === true);
    // Snapshot in store updated
    await sleep(80);
    const snap2 = await store.get('dp:room:' + gameCode);
    assert.equal(snap2.players.filter((p) => p.drawn).length, 1);

    // Remove a non-playing / waiting user via admin
    const del = await adminAction(envB, adminCookie, { type: 'deleteUser', userId: 'missing-id' });
    assert.equal(del.status, 404);
    // Wait: all 8 users are players in the active game → deleting should be blocked (409)
    const anyUserId = hb.session.members[0].id;
    assert.equal((await adminAction(envB, adminCookie, { type: 'deleteUser', userId: anyUserId })).status, 409);

    // Close session via admin on instance B
    assert.equal((await adminAction(envB, adminCookie, { type: 'closeSession', sessionId })).json.ok, true);
    assert.equal(await store.get('dp:room:' + gameCode), null, 'active room snapshot removed on close');
    assert.equal((await joinPlayer(envB, code, 'Late')).status, 404);

    // Admin logout
    assert.equal((await post(envB.url, '/api/admin/logout', {}, adminCookie)).json.ok, true);
    assert.equal((await get(envB.url, '/api/admin/overview', adminCookie)).status, 401);
  } finally {
    await envA.close();
    await envB.close();
  }
});
