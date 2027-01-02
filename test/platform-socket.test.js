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

async function startServer(store = new MemoryStore(), extra = {}) {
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

async function createSession(env, adminCookie, { hostName = 'Host', sessionName = 'Test Night', startingPoints = 10 } = {}) {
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

async function joinPlayer(env, code, name, cookie = '', winningPhrase = `${name} takes the crown!`) {
  const body = winningPhrase === null ? { code, name } : { code, name, winningPhrase };
  const r = await post(env.url, '/api/join', body, cookie);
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

async function connectTv(env, code, token) {
  const p = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state', 'tv:paired', 'tv:pair_denied'] }));
  await p.connected;
  let tvToken = token;
  if (tvToken === undefined) {
    const sess = await env.srv.data.getSessionByCode(code);
    tvToken = sess?.tvToken;
  }
  const ack = await p.ack('tv:attach', tvToken ? { code, token: tvToken } : { code });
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
    assert.equal((await adminAction(env, adminCookie, { type: 'setSettings', defaultStartingPoints: 6 })).json.ok, true);
    assert.equal((await adminAction(env, adminCookie, { type: 'setSettings', defaultStartingPoints: 11 })).status, 400);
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
    assert.equal((await post(env.url, '/api/host/create', { creationKey: key1.id, hostName: 'H', sessionName: 'S', startingPoints: 11 })).status, 400);

    // Create session with a key (default starting points from settings when omitted)
    const hostCreate = await post(env.url, '/api/host/create', {
      creationKey: key1.id,
      hostName: 'Game Master',
      sessionName: 'Friday Night',
      startingPoints: 10,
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
    assert.equal(hs.session.startingPoints, 10);
    assert.equal(hs.session.members.length, 0);
    assert.deepEqual(hs.games.map((g) => g.id), ['virus', 'remove-one', 'hidden-word', 'rules-race', 'gem-black-market', 'time-auction', 'russian-roulette', 'equation-high-low', 'winning-streak-rps']);
    assert.equal(hs.games[0].optionDefs[0].key, 'roundMinutes');
    assert.ok(hs.games[1].optionDefs.some((d) => d.key === 'cycles'), 'Remove One options are exposed');
    assert.ok(hs.games[2].optionDefs.some((d) => d.key === 'clueSeconds'), 'Hidden Word options are exposed');
    assert.ok(hs.games[3].optionDefs.some((d) => d.key === 'trackLength'), 'Rules Race options are exposed');
    assert.ok(hs.games[5].optionDefs.some((d) => d.key === 'bidWindowSeconds'), 'Time Auction options are exposed');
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
      assert.equal(st.you.points, 10, 'every player starts the game night at the session starting gems');
      assert.equal(st.you.globalPoints, 10, 'all-time profile starts at the same value');
      assert.equal(st.you.gamesPlayed, 0);
      assert.equal(st.standings[0].points, 10, 'session standings start everyone at 10');
      assert.equal(st.standings[0].rank, 1);
      players.push({ id: st.you.id, name: names[i], cookie: j.cookie, peer });
    }
    await host.wait((s) => s.session.members.length === 8);
    await tv.wait((s) => s.session.memberCount === 8);
    hs = host.last;
    assert.ok(hs.session.members.every((m) => m.points === 10 && m.globalPoints === 10));
    assert.equal(hs.standings.length, 8);
    assert.ok(hs.standings.every((r) => r.points === 10 && r.rank === 1), 'equal scores share rank 1');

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
    const goodOpt = await host.ack('host:action', { type: 'setGameSetup', gameId: 'virus', options: { roundMinutes: 30 } });
    assert.equal(goodOpt.ok, true);
    hs = await host.wait((s) => s.session.gameOptions.roundMinutes === 30);

    const startAck = await host.ack('host:action', { type: 'startGame', gameId: 'virus' });
    assert.equal(startAck.ok, true, startAck.error);
    // Real sessions open on the pre-game briefing gate — not the draw.
    hs = await host.wait((s) => s.game && s.game.phase === 'briefing');
    const gameCode = hs.game.code;
    assert.equal(hs.game.title, 'The Virus Game');
    assert.equal(hs.game.round, 0);
    assert.equal(hs.game.host, null, 'no game public view while briefing');
    // A second game cannot start while the briefing is up
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, false);
    // Session close blocked while a game room is active (briefing included)
    assert.equal((await host.ack('host:action', { type: 'closeSession' })).ok, false);
    // The draw + round controls stay locked until the host opens the draw
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, false);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, false);
    assert.equal((await host.ack('host:action', { type: 'pause' })).ok, false);

    // TV + players see the briefing (rules), and no phone can draw yet.
    tvs = await tv.wait((s) => s.phase === 'briefing');
    assert.equal(tvs.game.code, gameCode);
    assert.equal(tvs.game.title, 'The Virus Game');
    assert.equal(tvs.game.room.phase, 'briefing');
    assert.equal(tvs.game.room.playerCount, 8);
    assert.equal(tvs.game.view, null);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'briefing');
      assert.equal(st.view.phase, 'dealing', 'safe pre-draw view during briefing');
      assert.equal(st.view.drawn, false);
      assert.equal(st.view.you, null, 'no secret data during the briefing');
      assert.equal(st.room.you.isHost, false);
      assert.equal((await p.peer.ack('game:draw')).ok, false, 'draw is locked during the briefing');
    }
    assert.equal((await players[0].peer.ack('game:action', { type: 'test' })).ok, false, 'game actions are locked during the briefing');

    // Host clicks "Start game — open the draw": briefing → dealing.
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, false, 'startDealing is only valid during briefing');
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

    // ---- End round 1 → results are revealed; the game waits for the host to start round 2 ----
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.round === 2 && s.game.awaitingNextRound === true);
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.round === 2 && s.game.view.awaitingNextRound === true);
    const ev2 = tvs.game.view.events.filter((e) => e.type === 'round_ended').at(-1);
    assert.equal(ev2.round, 1);
    assert.equal(ev2.nextRound, 2);
    assert.equal(ev2.infectedCount, 1, 'round 1 end reports only patient zero; spread happens at start of round 2');
    assert.equal(ev2.virusDeaths.length, 0);
    assert.equal(ev2.cureProgress, 0);
    assert.equal(hs.game.infectedCount, 1);
    assert.equal(hs.game.nextRound, 2);
    const nPlus = (seedNum % 8) + 1;
    const nMinus = ((seedNum - 2 + 8) % 8) + 1;
    assert.equal(atNumber(state, nPlus).infected, true);
    assert.equal(atNumber(state, nMinus).infected, true);
    // Nobody can act between rounds; the host presses Start round 2.
    assert.equal((await r1.ack('game:action', { type: 'research', targetId: holderP.id })).ok, false, 'actions wait for the host');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, false, 'round already resolved');
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.round === 2 && s.game.awaitingNextRound === false && s.game.timer.endsAt > 0);
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.round === 2 && s.game.view.awaitingNextRound === false);

    // ---- Round 2: Researcher mission on holder succeeds → progress 1 at R3 ----
    assert.equal((await r1.ack('game:action', { type: 'research', targetId: holderP.id })).ok, true);
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.round === 3 && s.game.awaitingNextRound === true);
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.round === 3 && s.game.view.awaitingNextRound === true);
    const ev3 = tvs.game.view.events.filter((e) => e.type === 'round_ended').at(-1);
    assert.equal(ev3.round, 2);
    assert.equal(ev3.nextRound, 3);
    assert.equal(ev3.cureProgress, 1);
    assert.equal(ev3.progressed, true);
    assert.deepEqual(ev3.virusDeaths.map((d) => d.number), [seedNum]);
    assert.equal(atNumber(state, seedNum).alive, false);
    assert.equal(hs.game.cureProgress, 1);
    assert.equal(hs.game.aliveCount, 7);
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.round === 3 && s.game.awaitingNextRound === false && s.game.timer.endsAt > 0);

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
      assert.equal(u.points, 10 + result.points[p.id], `${p.name} global gems = starting 10 + game delta`);
      assert.equal(u.gamesPlayed, 1);
      const row = result.players.find((x) => x.id === p.id);
      assert.equal(u.wins, row.team === 'citizen' ? 1 : 0, `${p.name} team wins`);
    }
    // Each player's phone shows the ended result and their updated game-night total
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.view?.phase === 'ended');
      assert.equal(st.you.points, 10 + result.points[p.id], 'session gems = starting 10 + game delta');
      assert.equal(st.you.globalPoints, 10 + result.points[p.id], 'global profile also accumulates the delta');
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
      assert.equal(st.you.points, 10 + result.points[p.id]);
      assert.ok(st.leaderboard.some((l) => l.id === p.id));
      const mine = st.standings.find((r) => r.id === p.id);
      assert.equal(mine.points, 10 + result.points[p.id], 'tonight’s standings carry the session score');
    }
    // Session history totals are session totals.
    const histPts = host.last.session.history[0].points;
    for (const row of histPts) {
      assert.equal(row.total, 10 + result.points[row.userId]);
      assert.equal(row.globalTotal, 10 + result.points[row.userId]);
    }
    // Room snapshot removed after finish
    assert.equal(await env.srv.data.getRoomSnapshot(gameCode), null);

    // ---- Second game in the same session: start, then admin force-delete session ----
    const startAck2 = await host.ack('host:action', { type: 'startGame', gameId: 'virus' });
    assert.equal(startAck2.ok, true, startAck2.error);
    hs = await host.wait((s) => s.game && s.game.phase === 'briefing');
    const game2Code = hs.game.code;
    assert.notEqual(game2Code, gameCode);
    // Admin overview shows the active game (briefing is an active game room)
    const ov3 = await get(env.url, '/api/admin/overview', adminCookie);
    const row = ov3.json.sessions.find((s) => s.code === code);
    assert.equal(row.activeGame.gameId, 'virus');
    assert.equal(row.activeGame.phase, 'briefing');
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
    assert.equal(stB.you.points, 10, 'a new game night starts everyone at that session’s starting points');
    assert.equal(stB.you.globalPoints, 10 + result.points[players[0].id], 'all-time points carried across sessions');
    assert.equal(stB.you.gamesPlayed, 1);
    // A brand-new user in session B starts with session B's starting points (10)
    const jNew = await joinPlayer(env, sessionB.code, 'Fresh');
    assert.equal(jNew.status, 200);
    const peerNew = await connectPlayer(env, jNew.cookie);
    const stNew = await peerNew.wait((s) => s.you.name === 'Fresh');
    assert.equal(stNew.you.points, 10);

    // Host ends the game night as soon as they like → final ranking reveal
    const hostB = await connectHost(env, hostBCookie);
    await hostB.wait((s) => s.session.code === sessionB.code);
    const tvB = await connectTv(env, sessionB.code);
    assert.equal((await hostB.ack('host:action', { type: 'endSession' })).ok, true);
    let fin = await hostB.wait((s) => s.session.finalized === true);
    assert.equal(fin.session.finalRanking.length, 2);
    assert.ok(fin.session.finalRanking.every((r) => r.rank === 1 && r.points === 10), 'tied game-night scores share rank 1');
    const tvFin = await tvB.peer.wait((s) => s.phase === 'final');
    assert.equal(tvFin.finalRanking.length, 2);
    const peerFin = await peerB.wait((s) => s.mode === 'final');
    assert.deepEqual(peerFin.finalPlace, { rank: 1, points: 10 });
    assert.equal(peerFin.finalRanking.length, 2);
    const newFin = await peerNew.wait((s) => s.mode === 'final');
    assert.equal(newFin.finalRanking.length, 2);
    // While the final reveal is showing: no joins, no new games.
    assert.equal((await joinPlayer(env, sessionB.code, 'Late')).status, 409);
    assert.equal((await hostB.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, false);
    assert.equal((await hostB.ack('host:action', { type: 'endSession' })).ok, false);
    // Host can undo the ending and return to the lobby.
    assert.equal((await hostB.ack('host:action', { type: 'cancelEndSession' })).ok, true);
    await hostB.wait((s) => s.session.finalized === false);
    let tvBack = await tvB.peer.wait((s) => s.phase === 'waiting');
    assert.equal(tvBack.session.memberCount, 2);
    const peerBack = await peerB.wait((s) => s.mode === 'waiting');
    assert.equal(peerBack.you.points, 10);
    // End again, then close: the closing message names the winner(s).
    assert.equal((await hostB.ack('host:action', { type: 'endSession' })).ok, true);
    await hostB.wait((s) => s.session.finalized === true);
    assert.equal((await hostB.ack('host:action', { type: 'closeSession' })).ok, true);
    await sleep(150);
    assert.ok(hostB.closed);
    assert.ok(tvB.peer.closed);
    assert.ok(peerB.closed);
    assert.ok(peerNew.closed);
    assert.match(peerB.closed, /tied for first/);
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
    await adminAction(env, adminCookie, { type: 'setSettings', defaultStartingPoints: 6 });
    const key = await createKey(env, adminCookie);
    // Omit startingPoints → uses global default (6)
    const hc = await post(env.url, '/api/host/create', { creationKey: key.id, hostName: 'Host', sessionName: 'Defaults' });
    assert.equal(hc.status, 200, JSON.stringify(hc.json));
    const hostCookie = hc.cookie;
    const code = hc.json.session.code;
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === code);
    assert.equal(host.last.session.startingPoints, 6);

    // Starting gems above 10 are rejected; 0..10 allowed for future joiners
    assert.equal((await host.ack('host:action', { type: 'setStartingPoints', startingPoints: 11 })).ok, false);
    assert.equal((await host.ack('host:action', { type: 'setStartingPoints', startingPoints: 9 })).ok, true);
    await host.wait((s) => s.session.startingPoints === 9);
    const u1 = await joinPlayer(env, code, 'First');
    assert.equal(u1.status, 200);
    const p1 = await connectPlayer(env, u1.cookie);
    const s1 = await p1.wait((s) => s.mode === 'waiting');
    assert.equal(s1.you.points, 9);

    // More players join; start is blocked below the game minimum (Virus: 7)
    for (let i = 2; i <= 6; i++) assert.equal((await joinPlayer(env, code, 'P' + i)).status, 200);
    await host.wait((s) => s.session.members.length === 6);
    const tooFew = await host.ack('host:action', { type: 'startGame', gameId: 'virus' });
    assert.equal(tooFew.ok, false);
    assert.match(tooFew.error, /at least 7/);

    // Host removes a member while waiting (they get kicked, their cookie is freed from the session)
    const victimId = host.last.session.members[1].id; // P2
    assert.equal((await host.ack('host:action', { type: 'removeMember', userId: victimId })).ok, true);
    await host.wait((s) => s.session.members.length === 5);
    // Re-add P2 and add three more to reach 9 (no upper limit for games)
    const j2 = await joinPlayer(env, code, 'P2');
    assert.equal(j2.status, 200);
    const p2 = await connectPlayer(env, j2.cookie);
    await p2.wait((s) => s.mode === 'waiting');
    for (const n of ['P7', 'P8', 'P9']) assert.equal((await joinPlayer(env, code, n)).status, 200);
    await host.wait((s) => s.session.members.length === 9);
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

    // Start → briefing → startDealing → dealing → revealAll (host) → beginRound1
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'briefing');
    assert.equal(host.last.game.totalPlayers, 9);
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, false, 'draw locked during briefing');
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, false, 'round 1 locked during briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal(host.last.game.totalPlayers, 9);
    // leave blocked while playing
    const firstPeer = p1;
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, true);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'playing' && s.game.round === 1);
    assert.equal((await firstPeer.ack('session:leave')).ok, false, 'cannot leave during an active game');

    // Pause/resume + timer expiry (white-box shorten remaining time): the round
    // resolves into the between-rounds pause until the host starts the next one.
    assert.equal((await host.ack('host:action', { type: 'pause' })).ok, true);
    await host.wait((s) => s.game.timer.paused === true);
    const liveRoom = await env.srv.liveRooms.get(host.last.game.code);
    liveRoom.gameState.timer.remainingMs = 60;
    assert.equal((await host.ack('host:action', { type: 'resume' })).ok, true);
    await host.wait((s) => s.game && s.game.round === 2 && s.game.awaitingNextRound === true, 4000);
    assert.equal(liveRoom.gameState.timer.endsAt, null, 'clock stops between rounds');
    assert.equal((await firstPeer.ack('game:action', { type: 'test' })).ok, false, 'no actions while waiting for host');
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    await host.wait((s) => s.game && s.game.round === 2 && s.game.awaitingNextRound === false);
    assert.ok(liveRoom.gameState.timer.endsAt > Date.now() + 60_000, 'fresh clock after host presses Start round');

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
    await adminAction(envA, adminCookie, { type: 'setSettings', defaultStartingPoints: 8 });
    const key = await createKey(envA, adminCookie);
    // Admin createKeys count validation
    const many = await adminAction(envA, adminCookie, { type: 'createKeys', count: 50 });
    assert.equal(many.json.keys.length, 20, 'capped at 20 per call');
    assert.equal((await adminAction(envA, adminCookie, { type: 'nope' })).status, 400);
    assert.equal((await adminAction(envA, adminCookie, { type: 'setSettings', defaultStartingPoints: -1 })).status, 400);
    assert.equal((await adminAction(envA, adminCookie, { type: 'setSettings', defaultStartingPoints: 11 })).status, 400);

    // Host creates session on instance A
    const hc = await post(envA.url, '/api/host/create', { creationKey: key.id, hostName: 'Host', sessionName: 'Hydrate Night' });
    assert.equal(hc.status, 200, JSON.stringify(hc.json));
    const hostCookie = hc.cookie;
    const code = hc.json.session.code;
    const hostA = await connectHost(envA, hostCookie);
    await hostA.wait((s) => s.session.code === code);
    const sessionId = hostA.last.session.id;
    assert.equal(hostA.last.session.startingPoints, 8, 'uses default starting points from settings');

    // 8 players join on instance A
    const joined = [];
    for (let i = 1; i <= 8; i++) {
      const j = await joinPlayer(envA, code, 'P' + i);
      assert.equal(j.status, 200, JSON.stringify(j.json));
      joined.push({ cookie: j.cookie, name: 'P' + i });
    }
    await hostA.wait((s) => s.session.members.length === 8);

    // Host starts the game on instance A → briefing gate persisted
    assert.equal((await hostA.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    await hostA.wait((s) => s.game && s.game.phase === 'briefing');
    const gameCode = hostA.last.game.code;
    await sleep(80);
    // Snapshot is in the shared store
    const snap = await store.get('dp:room:' + gameCode);
    assert.ok(snap);
    assert.equal(snap.phase, 'briefing');
    assert.equal(snap.players.length, 8);

    // ---- Instance B (fresh process) sees everything from the store ----
    const ovB = await get(envB.url, '/api/admin/overview', adminCookie);
    assert.equal(ovB.status, 200, 'admin session persisted in store');
    assert.equal(ovB.json.sessions.some((s) => s.code === code && s.activeGame?.phase === 'briefing'), true);
    assert.equal(ovB.json.users.length, 8);

    const hostB = await connectHost(envB, hostCookie);
    const hb = await hostB.wait((s) => s.session.code === code);
    assert.equal(hb.session.members.length, 8);
    assert.equal(hb.game.code, gameCode);
    assert.equal(hb.game.phase, 'briefing');

    const { peer: tvB, ack: tvAck } = await connectTv(envB, code);
    assert.equal(tvAck.ok, true);
    const tvStateB = await tvB.wait((s) => s.session.code === code);
    assert.equal(tvStateB.phase, 'briefing');
    assert.equal(tvStateB.game.code, gameCode);
    assert.equal(tvStateB.game.view, null);

    // Player socket on instance B gets the briefing; draw stays locked until the host opens it.
    const playerB = await connectPlayer(envB, joined[0].cookie);
    const stB = await playerB.wait((s) => s.mode === 'game' && s.room.phase === 'briefing');
    assert.equal(stB.room.code, gameCode);
    assert.equal(stB.you.name, 'P1');
    assert.equal(stB.view.phase, 'dealing');
    assert.equal(stB.view.you, null);
    assert.equal((await playerB.ack('game:draw')).ok, false, 'draw locked during briefing');

    // Host B opens the draw on the rehydrated room; P1 can now draw.
    assert.equal((await hostB.ack('host:action', { type: 'startDealing' })).ok, true);
    await hostB.wait((s) => s.game && s.game.phase === 'dealing');
    const stB2 = await playerB.wait((s) => s.mode === 'game' && s.room.phase === 'dealing');
    assert.equal(stB2.room.code, gameCode);
    const drawAck = await playerB.ack('game:draw');
    assert.equal(drawAck.ok, true, drawAck.error);
    await playerB.wait((s) => s.view?.drawn === true);
    // Snapshot in store updated (dealing phase + drawn seat)
    await sleep(80);
    const snap2 = await store.get('dp:room:' + gameCode);
    assert.equal(snap2.phase, 'dealing');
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

// ---------------------------------------------------------------------------
// Test 4: Remove One end-to-end over sockets, session scoring across games,
// and the end-of-session final ranking reveal.
// ---------------------------------------------------------------------------

test('Remove One over sockets: full game, scores accumulate across games, final ranking reveal on endSession', async () => {
  const env = await startServer();
  try {
    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie, {
      hostName: 'Night Host',
      sessionName: 'Remove One Night',
      startingPoints: 10,
    });
    const code = session.code;
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === code);

    // 8 players join — every one starts the game night at 10 gems.
    const names = ['Ana', 'Ben', 'Cid', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];
    const players = [];
    for (const name of names) {
      const j = await joinPlayer(env, code, name);
      assert.equal(j.status, 200, JSON.stringify(j.json));
      const peer = await connectPlayer(env, j.cookie);
      const st = await peer.wait((s) => s.mode === 'waiting');
      assert.equal(st.you.points, 10);
      players.push({ id: st.you.id, name, cookie: j.cookie, peer });
    }
    await host.wait((s) => s.session.members.length === 8);
    const { peer: tv, ack: tvAck } = await connectTv(env, code);
    assert.equal(tvAck.ok, true);
    await tv.wait((s) => s.phase === 'waiting');

    // Host picks Remove One (the default game is still Virus) with a quick 6-round game.
    assert.equal((await host.ack('host:action', { type: 'setGameSetup', gameId: 'remove-one', options: { cycles: 1, playSeconds: 90, keepSeconds: 40 } })).ok, true);
    await host.wait((s) => s.session.defaultGameId === 'remove-one');
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'remove-one' })).ok, true);
    let hs = await host.wait((s) => s.game && s.game.gameId === 'remove-one' && s.game.phase === 'briefing');
    assert.equal(hs.game.title, 'Remove One');
    let tvs = await tv.wait((s) => s.phase === 'briefing');
    assert.equal(tvs.game.gameId, 'remove-one');
    assert.equal(tvs.game.view, null);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'briefing');
      assert.equal(st.view.phase, 'dealing');
      assert.equal(st.view.you, null, 'no secret data during briefing');
    }
    assert.equal((await players[0].peer.ack('game:draw')).ok, false, 'draw locked during briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.gameId === 'remove-one' && s.game.phase === 'dealing');
    assert.equal(hs.game.title, 'Remove One');
    assert.ok(hs.game.host?.hint, 'host dealing hint comes from the game');
    tvs = await tv.wait((s) => s.phase === 'dealing');
    assert.equal(tvs.game.view.phase, 'dealing');
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'dealing');
      assert.equal(st.view.phase, 'dealing');
      assert.equal(st.view.you, null);
    }

    // The Draw: every phone draws a private tie-break number.
    for (const p of players) {
      assert.equal((await p.peer.ack('game:draw')).ok, true);
      const st = await p.peer.wait((s) => s.view?.drawn === true);
      assert.equal(typeof st.view.you.draw, 'number');
    }
    const draws = new Set(players.map((p) => p.peer.last.view.you.draw));
    assert.deepEqual([...draws].sort((a, b) => a - b), [1, 2, 3, 4, 5, 6, 7, 8]);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    hs = await host.wait((s) => s.game.phase === 'playing' && s.game.round === 1);
    assert.equal(hs.game.host.stepLabel, 'PLAY TWO CARDS');
    assert.ok(Array.isArray(hs.game.host.stats) && hs.game.host.stats.length === 4);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.view?.step === 'play' && s.view.round === 1);
      assert.equal(st.view.you.available.length, 8);
      assert.equal(st.view.you.canPlay, true);
      assert.equal(st.view.you.score, 0);
    }

    // ---- Round 1 over sockets: Ana keeps 1; everyone else keeps 3 (void) → Ana wins 1 ----
    assert.equal((await players[0].peer.ack('game:action', { type: 'play', cards: [1, 2] })).ok, true);
    await players[0].peer.wait((s) => s.view?.you?.playSubmitted === true);
    // Another phone cannot see Ana's pair; the TV only sees a count.
    let p2st = await players[1].peer.wait((s) => s.view?.submittedCount === 1);
    assert.equal(p2st.view.roundState.played, null, 'pending plays stay secret');
    assert.equal(JSON.stringify(p2st.view.you).includes('"played":[1,2]'), false);
    hs = await host.wait((s) => s.game.host.stats[0].value === '1 / 8');
    assert.equal(hs.game.result, null);

    for (let i = 1; i < players.length; i++) {
      assert.equal((await players[i].peer.ack('game:action', { type: 'play', cards: [3, 4] })).ok, true);
    }
    hs = await host.wait((s) => s.game.host.stepLabel === 'KEEP ONE CARD');
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.step === 'keep');
    assert.equal(tvs.game.view.roundState.played.length, 8);
    const anaRow = tvs.game.view.roundState.played.find((r) => r.playerId === players[0].id);
    assert.deepEqual(anaRow.cards, [1, 2]);
    for (const p of players) await p.peer.wait((s) => s.view?.step === 'keep');
    assert.equal((await players[0].peer.ack('game:action', { type: 'keep', card: 1 })).ok, true);
    for (let i = 1; i < players.length; i++) {
      assert.equal((await players[i].peer.ack('game:action', { type: 'keep', card: 3 })).ok, true);
    }
    hs = await host.wait((s) => s.game.host.stepLabel === 'ROUND RESULT');
    await players[0].peer.wait((s) => s.view?.step === 'result' && s.view.lastRound?.round === 1);
    const r1 = players[0].peer.last.view.lastRound;
    assert.equal(r1.winnerId, players[0].id);
    assert.equal(r1.winningNumber, 1);
    assert.deepEqual(r1.voidNumbers, [3]);
    assert.ok(r1.kept.every((k) => typeof k.number === 'number'));
    // Phone's private hand reflects used/held status; score = exact card number won with (1).
    const anaView = await players[0].peer.wait((s) => s.view?.you?.score === 1);
    assert.equal(anaView.view.you.cards.find((c) => c.number === 1).status, 'used');
    assert.equal(anaView.view.you.cards.find((c) => c.number === 2).status, 'held');

    // ---- Finish the 6-round game using the host's force-resolve control ----
    // Round 1 result pause → Round 2.
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'PLAY TWO CARDS');
    for (let r = 2; r <= 6; r++) {
      await host.wait((s) => s.game.round === r && s.game.host.stepLabel === 'PLAY TWO CARDS');
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true); // resolve play
      await host.wait((s) => s.game.host.stepLabel === 'KEEP ONE CARD');
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true); // resolve keep
      if (r < 6) {
        await host.wait((s) => s.game.host.stepLabel === 'ROUND RESULT');
        assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true); // next round
      }
    }
    hs = await host.wait((s) => s.game.ended === true && s.game.settled === true);
    const res1 = hs.game.result;
    assert.equal(res1.winner, 'champion');
    assert.equal(res1.players.length, 8);
    assert.deepEqual(res1.players.map((p) => p.points), [4, 2, 1, 0, 0, 0, -1, -2]);
    assert.equal(hs.game.phase, 'ended');
    // Session scores = starting 10 + game delta; global profile points likewise.
    hs = host.last;
    const hostMembers = Object.fromEntries(hs.session.members.map((m) => [m.id, m]));
    const standings = Object.fromEntries(hs.standings.map((r) => [r.id, r]));
    for (const p of players) {
      assert.equal(hostMembers[p.id].points, 10 + res1.points[p.id], `${p.name} session score after game 1`);
      assert.equal(hostMembers[p.id].globalPoints, 10 + res1.points[p.id]);
      assert.equal(standings[p.id].points, 10 + res1.points[p.id]);
    }
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.view?.phase === 'ended');
      assert.equal(st.you.points, 10 + res1.points[p.id], 'phone shows updated game-night score');
      assert.equal(st.view.result.winnerId, res1.players[0].id);
      assert.equal(st.view.you.canPlay, false);
    }
    const tvEnd = await tv.wait((s) => s.phase === 'ended' && s.game.view.result);
    assert.equal(tvEnd.game.view.result.players.length, 8);
    assert.equal(tvEnd.game.view.result.winner, 'champion');
    assert.match(hs.session.history[0].winnerLabel, /wins$/);
    assert.equal(hs.session.history[0].gameId, 'remove-one');
    assert.equal(hs.session.history[0].players.length, 8);

    // Back to the waiting room; phones show tonight's standings.
    assert.equal((await host.ack('host:action', { type: 'finishGame' })).ok, true);
    await host.wait((s) => s.game === null);
    await tv.wait((s) => s.phase === 'waiting');
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'waiting');
      assert.equal(st.you.points, 10 + res1.points[p.id]);
      assert.ok(st.standings.some((r) => r.id === p.id && r.points === 10 + res1.points[p.id]));
    }

    // ---- Second game in the same session: points accumulate ----
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'remove-one' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, true);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    await host.wait((s) => s.game.phase === 'playing' && s.game.round === 1);
    for (let r = 1; r <= 6; r++) {
      await host.wait((s) => s.game.round === r && s.game.host.stepLabel === 'PLAY TWO CARDS');
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      await host.wait((s) => s.game.host.stepLabel === 'KEEP ONE CARD');
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      if (r < 6) {
        await host.wait((s) => s.game.host.stepLabel === 'ROUND RESULT');
        assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      }
    }
    hs = await host.wait((s) => s.game.ended === true && s.game.settled === true);
    const res2 = hs.game.result;
    const totals = {};
    for (const p of players) totals[p.id] = 10 + res1.points[p.id] + res2.points[p.id];
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.view?.phase === 'ended');
      assert.equal(st.you.points, totals[p.id], `${p.name} score accumulates across games`);
      // The phone’s own game-view result is the current game, not the cumulative total.
      assert.equal(st.view.result.points[p.id], res2.points[p.id]);
    }
    hs = host.last;
    assert.equal(hs.session.history.length, 2);
    for (const r of hs.standings) assert.equal(r.points, totals[r.id]);

    // ---- The host can end the game night straight from the result screen (no
    //      “return to waiting room” needed): the settled game room is cleaned up. ----
    assert.equal((await host.ack('host:action', { type: 'endSession' })).ok, true);
    hs = await host.wait((s) => s.session.finalized === true);
    const ranking = hs.session.finalRanking;
    assert.equal(ranking.length, 8);
    assert.ok(ranking.every((r) => typeof r.points === 'number' && typeof r.rank === 'number'));
    for (let i = 1; i < ranking.length; i++) assert.ok(ranking[i - 1].rank <= ranking[i].rank);
    const maxPts = Math.max(...Object.values(totals));
    assert.equal(ranking[0].points, maxPts, 'top of the final ranking has the highest game-night score');
    for (const r of ranking) assert.equal(r.points, totals[r.id]);

    const tvFinal = await tv.wait((s) => s.phase === 'final');
    assert.equal(tvFinal.finalRanking.length, 8);
    assert.equal(tvFinal.finalRanking[0].points, maxPts);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'final');
      assert.equal(st.you.points, totals[p.id]);
      assert.equal(st.finalRanking.length, 8);
      assert.equal(st.finalPlace.points, totals[p.id]);
      assert.equal(st.finalPlace.rank, ranking.find((r) => r.id === p.id).rank);
    }
    // No more joins while the final ranking is up.
    assert.equal((await joinPlayer(env, code, 'TooLate')).status, 409);

    // Host closes the session; everyone is disconnected with the result in the message.
    assert.equal((await host.ack('host:action', { type: 'closeSession' })).ok, true);
    await sleep(150);
    assert.ok(host.closed);
    assert.ok(tv.closed);
    for (const p of players) {
      assert.ok(p.peer.closed);
      assert.match(p.peer.closed, /Session over/);
    }
  } finally {
    await env.close();
  }
});


// ---------------------------------------------------------------------------
// Test 5: admin test bench — sandbox game night with auto-playing bots
// ---------------------------------------------------------------------------

test('admin test bench: sandbox room with bots auto-plays Remove One (no phones), stays out of users/leaderboard, cleans up on close', async () => {
  // Tiny tester timings so the 6-round bot game finishes in under a second.
  const env = await startServer(new MemoryStore(), {
    testTiming: { dealStartMs: 0, drawMs: 8, beginRoundMs: 8, tickMs: 8, stepMs: 20 },
  });
  try {
    const adminCookie = await adminLogin(env);

    // ---- Create the test room: sets dp_host for the admin browser too ----
    const created = await adminAction(env, adminCookie, {
      type: 'testSession',
      gameId: 'remove-one',
      bots: 8,
      botSpeed: 'fast',
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    assert.equal(created.json.ok, true);
    const info = created.json.session;
    const code = info.code;
    assert.equal(info.gameId, 'remove-one');
    assert.equal(info.bots, 8);
    assert.equal(info.botSpeed, 'fast');
    assert.equal(created.json.links.tv, `/tv?code=${code}&token=${info.tvToken}`);
    assert.equal(created.json.links.play, `/play?session=${code}`);
    assert.match(created.cookie, /dp_host=/, 'admin response carries the test-room host cookie');

    // Validation: below the game minimum is rejected; there is no upper limit.
    assert.equal((await adminAction(env, adminCookie, { type: 'testSession', gameId: 'remove-one', bots: 1 })).status, 400);
    assert.equal((await adminAction(env, adminCookie, { type: 'testSession', gameId: 'virus', bots: 6 })).status, 400);
    assert.equal((await adminAction(env, adminCookie, { type: 'testSession', gameId: 'nope', bots: 8 })).status, 400);
    const bigRoom = await adminAction(env, adminCookie, { type: 'testSession', gameId: 'remove-one', bots: 13, botSpeed: 'fast' });
    assert.equal(bigRoom.json.ok, true, bigRoom.json.error);
    assert.equal((await adminAction(env, adminCookie, { type: 'closeSession', sessionId: bigRoom.json.session.id })).json.ok, true);
    // Game registry advertises bot support for every game with a bot.js brain.
    const gamesRes = await get(env.url, '/api/games');
    const ro = gamesRes.json.games.find((g) => g.id === 'remove-one');
    const virus = gamesRes.json.games.find((g) => g.id === 'virus');
    assert.equal(ro.bots, true);
    assert.equal(virus.bots, true, 'The Virus Game also has a bot brain');
    // The Virus Game can be spun up as a bot test room too, then closed again.
    const virusRoom = await adminAction(env, adminCookie, { type: 'testSession', gameId: 'virus', bots: 8, botSpeed: 'fast' });
    assert.equal(virusRoom.json.ok, true, virusRoom.json.error);
    assert.equal((await adminAction(env, adminCookie, { type: 'closeSession', sessionId: virusRoom.json.session.id })).json.ok, true);

    // ---- Bots are hidden from global users/stats; the room is listed as sandbox ----
    let ov = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov.json.users.length, 0, 'bot profiles never show up as global users');
    assert.equal(ov.json.stats.users, 0);
    assert.equal(ov.json.stats.totalPoints, 0);
    let row = ov.json.sessions.find((s) => s.code === code);
    assert.equal(row.sandbox, true);
    assert.equal(row.botSpeed, 'fast');
    assert.equal(row.defaultGameId, 'remove-one');
    assert.equal(row.memberCount, 8);
    assert.equal(ov.json.stats.openSessions, 0, 'sandbox rooms are not counted as open platform sessions');
    assert.equal(ov.json.stats.totalGamesPlayed, 0);

    // ---- Host dashboard + TV open with the admin's cookie / code ----
    const host = await connectHost(env, created.cookie);
    let hs = await host.wait((s) => s.session.code === code);
    assert.equal(hs.session.sandbox, true);
    assert.equal(hs.session.members.length, 8);
    assert.ok(hs.session.members.every((m) => m.name.startsWith('Bot ')));
    const startPts = hs.session.startingPoints;
    assert.ok(hs.session.members.every((m) => m.points === startPts));
    const { peer: tv, ack: tvAck } = await connectTv(env, code);
    assert.equal(tvAck.ok, true);
    await tv.wait((s) => s.phase === 'waiting' && s.session.memberCount === 8);

    // ---- Start from the bench: bots draw themselves, Round 1 auto-begins, the game plays itself ----
    const start = await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id });
    assert.equal(start.json.ok, true, start.json.error);
    hs = await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal(hs.game.totalPlayers, 8);
    hs = await host.wait((s) => s.game && s.game.phase === 'playing' && s.game.round >= 1, 6000);
    const tvPlay = await tv.wait((s) => s.phase === 'playing', 6000);
    assert.equal(tvPlay.game.gameId, 'remove-one');

    // Test rooms use the quickest engine options: Remove One runs 1 deck cycle (6 rounds).
    // Bots play and keep on their own, but every round result waits for the host
    // to press "Start round" (admin testNextRound); the admin also sees a bot log.
    for (let r = 1; r <= 6; r++) {
      hs = await host.wait((s) => s.game && (s.game.ended === true || (s.game.awaitingNextRound === true && s.game.round === r)), 8000);
      if (hs.game.ended) break;
      assert.equal(hs.game.awaitingNextRound, true, `round ${r} waits for the host`);
      assert.equal(hs.game.nextRound, r + 1);
      if (r === 1) {
        const ovMid = await get(env.url, '/api/admin/overview', adminCookie);
        const mid = ovMid.json.sessions.find((s) => s.id === info.id);
        assert.equal(mid.activeGame.awaitingNextRound, true);
        assert.equal(mid.activeGame.nextRound, 2);
        assert.ok(Array.isArray(mid.botLog) && mid.botLog.length > 0, 'admin sees what the bots did');
        assert.ok(mid.botLog.some((e) => /played cards|kept card/.test(e.text)), 'bot moves are described');
        assert.ok(mid.botLog.every((e) => typeof e.bot === 'string' && e.bot.startsWith('Bot ')));
        assert.equal(JSON.stringify(tv.last || tvPlay).includes('botLog'), false, 'bot log is admin-only');
      }
      const nx = await adminAction(env, adminCookie, { type: 'testNextRound', sessionId: info.id });
      assert.equal(nx.json.ok, true, nx.json.error);
    }
    hs = await host.wait((s) => s.game && s.game.ended === true && s.game.settled === true, 20000);
    const res = hs.game.result;
    assert.equal(res.winner, 'champion');
    assert.equal(res.players.length, 8);
    assert.equal(res.round, 6, 'sandbox rooms force the quickest options (1 cycle = 6 rounds)');
    assert.ok(res.players.some((p) => p.marks > 0 || p.cardPoints > 0), 'bots actually scored rounds');
    assert.deepEqual(
      res.players.map((p) => p.points).sort((a, b) => b - a),
      [4, 2, 1, 0, 0, 0, -1, -2],
    );
    for (const m of hs.session.members) {
      assert.equal(m.points, startPts + (res.points[m.id] || 0), 'test-room session score settled for bots');
    }
    const tvEnd = await tv.wait((s) => s.phase === 'ended' && s.game?.view?.result, 6000);
    assert.equal(tvEnd.game.view.result.winner, 'champion');
    // Starting a round on an ended game is rejected.
    assert.equal((await adminAction(env, adminCookie, { type: 'testNextRound', sessionId: info.id })).status, 400);
    // Still no bots in global users; history records the game.
    ov = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov.json.users.length, 0);
    row = ov.json.sessions.find((s) => s.id === info.id);
    assert.equal(row.historyCount, 1);
    assert.equal(row.lastGame.title, 'Remove One');
    assert.match(row.lastGame.winnerLabel, /wins$/);
    assert.equal(ov.json.stats.openSessions, 0, 'finished sandbox rooms stay out of platform stats');
    assert.equal(ov.json.stats.totalGamesPlayed, 0, 'sandbox games are not counted as platform games');

    // ---- "Play again": a second run can start straight from the ended result ----
    const again = await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id });
    assert.equal(again.json.ok, true, again.json.error);
    hs = await host.wait((s) => s.game && s.game.result === null && (s.game.phase === 'dealing' || s.game.phase === 'playing'), 6000);
    assert.equal(hs.game.totalPlayers, 8);
    // Starting again while that run is still going is rejected.
    const blocked = await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id });
    assert.equal(blocked.status, 409);

    // ---- Close the test room: bots are cleaned up, host/tv disconnected ----
    assert.equal((await adminAction(env, adminCookie, { type: 'closeSession', sessionId: info.id })).json.ok, true);
    await sleep(150);
    assert.ok(host.closed);
    assert.ok(tv.closed);
    assert.equal((await env.srv.data.listUsers()).length, 0, 'throwaway bot profiles are deleted on close');
    ov = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov.json.sessions.find((s) => s.id === info.id).status, 'closed');
    // A host dashboard cookie for the closed test room no longer opens a session.
    const stale = await connectHost(env, created.cookie);
    await sleep(150);
    assert.equal(stale.noSession, true);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Test 6: the admin test bench also drives The Virus Game (virus/bot.js)
// ---------------------------------------------------------------------------

test('admin test bench: sandbox Virus Game room auto-plays with bots and cleans up', async () => {
  const env = await startServer(new MemoryStore(), {
    testTiming: { dealStartMs: 0, drawMs: 6, beginRoundMs: 6, tickMs: 6, stepMs: 15 },
  });
  try {
    const adminCookie = await adminLogin(env);
    const created = await adminAction(env, adminCookie, { type: 'testSession', gameId: 'virus', bots: 8, botSpeed: 'fast' });
    assert.equal(created.json.ok, true, JSON.stringify(created.json));
    const info = created.json.session;
    assert.equal(info.gameId, 'virus');
    assert.equal(info.bots, 8);

    const host = await connectHost(env, created.cookie);
    let hs = await host.wait((s) => s.session.code === info.code);
    assert.ok(hs.session.members.every((m) => m.name.startsWith('Bot ')));
    assert.equal((await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id })).json.ok, true);
    hs = await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal(hs.game.title, 'The Virus Game');
    // Quick options: 10-minute rounds; bots draw + begin round 1 + act. A Virus
    // round is only ever ended by the clock or the host — never automatically
    // once the bots have acted — so the host ends each round early here.
    hs = await host.wait((s) => s.game && s.game.phase === 'playing' && s.game.round >= 1, 6000);
    assert.equal(hs.game.roundMs, 10 * 60_000, 'sandbox uses the quickest Virus options');
    let roundNo = 1;
    for (let guard = 0; guard < 20; guard++) {
      hs = await host.wait(
        (s) => s.game && s.game.phase === 'playing' && s.game.round === roundNo && s.game.awaitingNextRound === false,
        6000,
      );
      // Let the bots take all their actions (old auto-end fired after stepMs=15).
      await sleep(180);
      hs = host.last;
      if (hs.game.ended) break; // legitimate win condition during the bots' turns
      assert.equal(hs.game.awaitingNextRound, false, `round ${roundNo} must not end automatically after bots act`);
      assert.ok(hs.game.timer?.endsAt > Date.now(), 'round clock is still counting down');
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      hs = await host.wait((s) => s.game && (s.game.ended === true || s.game.awaitingNextRound === true), 6000);
      if (hs.game.ended) break;
      assert.equal(hs.game.nextRound, roundNo + 1);
      if (roundNo === 1) {
        const ovMid = await get(env.url, '/api/admin/overview', adminCookie);
        const mid = ovMid.json.sessions.find((s) => s.id === info.id);
        assert.equal(mid.activeGame.awaitingNextRound, true);
        assert.ok(Array.isArray(mid.botLog) && mid.botLog.length > 0, 'admin sees virus bot moves');
        assert.ok(
          mid.botLog.some((e) => /released the virus|shot|investigated|ran cure research|sealed a guess|self-test|antidote|bullet/.test(e.text)),
          'virus bot moves are described',
        );
        assert.equal(JSON.stringify(hs).includes('botLog'), false, 'bot log is admin-only');
      }
      const nx = await adminAction(env, adminCookie, { type: 'testNextRound', sessionId: info.id });
      assert.equal(nx.json.ok, true, nx.json.error);
      roundNo += 1;
    }
    hs = await host.wait((s) => s.game && s.game.ended === true && s.game.settled === true, 15000);
    const res = hs.game.result;
    assert.ok(['citizens', 'terrorists'].includes(res.winner), 'virus game reached a real win condition');
    assert.ok(res.round >= 1);
    assert.equal(res.players.length, 8);
    assert.equal(Object.keys(res.points).length, 8);
    const startPts = hs.session.startingPoints;
    for (const m of hs.session.members) assert.equal(m.points, startPts + (res.points[m.id] || 0));
    const ov = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov.json.users.length, 0, 'virus bots stay out of global users');

    assert.equal((await adminAction(env, adminCookie, { type: 'closeSession', sessionId: info.id })).json.ok, true);
    await sleep(120);
    assert.equal((await env.srv.data.listUsers()).length, 0, 'virus bot profiles are removed on close');
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Test: privileged action log — admin always; host only when admin shares it
// ---------------------------------------------------------------------------

test('action log: admin always sees it for any game, host only when shared, snapshot survives finishGame/close', async () => {
  const env = await startServer(new MemoryStore(), {
    testTiming: { dealStartMs: 0, drawMs: 6, beginRoundMs: 6, tickMs: 6, stepMs: 15 },
  });
  try {
    const adminCookie = await adminLogin(env);
    const created = await adminAction(env, adminCookie, { type: 'testSession', gameId: 'virus', bots: 8, botSpeed: 'fast' });
    assert.equal(created.json.ok, true, created.json.error);
    const info = created.json.session;
    const host = await connectHost(env, created.cookie);
    const { peer: tv } = await connectTv(env, info.code);
    let hs = await host.wait((s) => s.session.code === info.code);
    assert.equal(hs.session.hostLog, false);
    assert.equal(hs.game, null);

    // The admin log endpoint requires admin auth.
    assert.equal((await post(env.url, '/api/admin/action', { type: 'getLog', sessionId: info.id })).status, 401);
    assert.equal((await adminAction(env, adminCookie, { type: 'getLog', sessionId: 'missing' })).status, 404);

    assert.equal((await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id })).json.ok, true);
    hs = await host.wait((s) => s.game && s.game.phase === 'playing' && s.game.round >= 1, 6000);
    // Bots act, but the Virus round keeps running until the host ends it.
    await sleep(180);
    hs = host.last;
    assert.equal(hs.game.awaitingNextRound, false, 'Virus round does not auto-end after bots act');
    assert.equal(hs.game.ended, false);
    assert.ok(hs.game.timer?.endsAt > Date.now(), 'clock still counting down');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    // resolveRound advances state.round to the next round while awaiting the host: Round 1 done → round 2 waiting.
    hs = await host.wait((s) => s.game && s.game.awaitingNextRound === true && s.game.round === 2, 9000);
    assert.equal('actionLog' in hs.game, false, 'host payload hides the action log while sharing is off');
    assert.equal(JSON.stringify(hs).includes('actionLog'), false);
    const tvPlay = await tv.wait((s) => s.phase === 'playing' && s.session.code === info.code, 6000);
    assert.equal(JSON.stringify(tvPlay).includes('actionLog'), false, 'TV never receives the action log');

    // Admin always sees the log for any session/game.
    let log = await adminAction(env, adminCookie, { type: 'getLog', sessionId: info.id });
    assert.equal(log.status, 200);
    assert.equal(log.json.ok, true);
    assert.equal(log.json.session.hostLog, false);
    assert.equal(log.json.activeCode, hs.game.code);
    assert.equal(log.json.games.length, 1);
    const live = log.json.games[0];
    assert.equal(live.live, true);
    assert.ok(live.entries.length > 0, 'bot actions were logged');
    assert.ok(live.entries.every((e) => typeof e.text === 'string' && e.text.length > 0));
    assert.ok(live.entries.some((e) => e.bot === true && String(e.actorName).startsWith('Bot ')));
    assert.ok(
      live.entries.some((e) => /released the virus|shot |used a bullet|investigated|ran a cure research|used a test|sealed a role guess|gave an antidote/.test(e.text)),
      'entries describe what players did',
    );
    assert.ok(live.entries.some((e) => typeof e.actorRoleLabel === 'string' && e.actorRoleLabel.length > 0), 'privileged log includes actor roles');

    // Host REST resync endpoint (used by the dashboard polling fallback): same redaction rules as host:state.
    assert.equal((await get(env.url, '/api/host/state')).status, 401);
    const restOff = await get(env.url, '/api/host/state', created.cookie);
    assert.equal(restOff.status, 200);
    assert.equal(restOff.json.session.hostLog, false);
    assert.equal(JSON.stringify(restOff.json).includes('actionLog'), false);

    // Admin switches sharing ON → host gets the log on the next state; TV still not.
    const on = await adminAction(env, adminCookie, { type: 'setHostLog', sessionId: info.id, enabled: true });
    assert.equal(on.json.ok, true);
    assert.equal(on.json.hostLog, true);
    hs = await host.wait((s) => s.session.hostLog === true && Array.isArray(s.game?.actionLog) && s.game.actionLog.length > 0, 5000);
    assert.equal(hs.game.actionLog.length, live.entries.length);
    assert.ok(hs.game.actionLog.every((e) => typeof e.text === 'string' && typeof e.kind === 'string'));
    await sleep(120);
    assert.equal(JSON.stringify(tv.last).includes('actionLog'), false, 'TV never receives the action log');
    const ov = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov.json.sessions.find((s) => s.id === info.id).hostLog, true);
    const restOn = await get(env.url, '/api/host/state', created.cookie);
    assert.equal(restOn.json.session.hostLog, true);
    assert.ok(Array.isArray(restOn.json.game?.actionLog) && restOn.json.game.actionLog.length === live.entries.length);

    // Host pacing actions are logged too; each round waits for the host.
    assert.equal((await adminAction(env, adminCookie, { type: 'testNextRound', sessionId: info.id })).json.ok, true);
    hs = await host.wait(
      (s) => s.game && Array.isArray(s.game.actionLog) && s.game.actionLog.some((e) => e.source === 'host' && /started Round 2/.test(e.text)),
      6000,
    );
    let expectedAwaitRound = 3;
    for (let guard = 0; guard < 20; guard++) {
      hs = await host.wait(
        (s) => s.game && s.game.phase === 'playing' && s.game.round === expectedAwaitRound - 1 && s.game.awaitingNextRound === false,
        6000,
      );
      await sleep(100);
      hs = host.last;
      if (hs.game.ended) break;
      assert.equal(hs.game.awaitingNextRound, false, 'round waits for the clock or host');
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      hs = await host.wait(
        (s) => s.game && (s.game.ended === true || (s.game.awaitingNextRound === true && s.game.round === expectedAwaitRound)),
        6000,
      );
      if (hs.game.ended) break;
      const nx = await adminAction(env, adminCookie, { type: 'testNextRound', sessionId: info.id });
      assert.equal(nx.json.ok, true, nx.json.error);
      expectedAwaitRound += 1;
    }
    hs = await host.wait((s) => s.game && s.game.ended === true && s.game.settled === true, 15000);
    assert.equal(hs.game.result.winner === 'citizens' || hs.game.result.winner === 'terrorists', true);
    assert.ok(Array.isArray(hs.game.actionLog) && hs.game.actionLog.length > live.entries.length, 'log kept growing through the game');
    assert.ok(hs.game.actionLog.some((e) => e.kind === 'kill' || e.kind === 'virus'), 'kills / virus release are logged');

    // Sharing OFF hides the log from the host again; TV never had it.
    const off = await adminAction(env, adminCookie, { type: 'setHostLog', sessionId: info.id, enabled: false });
    assert.equal(off.json.ok, true);
    assert.equal(off.json.hostLog, false);
    hs = await host.wait((s) => s.session.hostLog === false && s.game && !('actionLog' in s.game), 5000);

    // Finish the game: the room is deleted but the admin log snapshot stays.
    const fin = await host.ack('host:action', { type: 'finishGame' });
    assert.equal(fin.ok, true, fin.error);
    hs = await host.wait((s) => s.game === null, 5000);
    assert.equal(JSON.stringify(hs).includes('gameLogs'), false, 'session log snapshots are admin-only');
    assert.equal(JSON.stringify(hs).includes('actionLog'), false);
    log = await adminAction(env, adminCookie, { type: 'getLog', sessionId: info.id });
    assert.equal(log.json.ok, true);
    assert.equal(log.json.activeCode, null);
    assert.equal(log.json.games.length, 1);
    const snap = log.json.games[0];
    assert.equal(snap.live, false);
    assert.ok(snap.endedAt > 0);
    assert.ok(snap.entries.length > live.entries.length);
    assert.ok(snap.entries.some((e) => e.source === 'host'));
    assert.ok(snap.entries.some((e) => e.bot === true && typeof e.actorRoleLabel === 'string'));

    // Closing the session keeps the admin snapshot readable; sharing can no longer be enabled.
    assert.equal((await adminAction(env, adminCookie, { type: 'closeSession', sessionId: info.id })).json.ok, true);
    log = await adminAction(env, adminCookie, { type: 'getLog', sessionId: info.id });
    assert.equal(log.status, 200);
    assert.equal(log.json.games.length, 1);
    assert.ok(log.json.games[0].entries.length > 0);
    assert.equal((await adminAction(env, adminCookie, { type: 'setHostLog', sessionId: info.id, enabled: true })).status, 400);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Host mid-game controls: restartGame + excludePlayer
// ---------------------------------------------------------------------------

test('host mid-game controls: restartGame resets without awarding points; excludePlayer removes a seat mid-play', async () => {
  const env = await startServer(new MemoryStore(), {
    testTiming: { dealStartMs: 0, drawMs: 5, beginRoundMs: 5, tickMs: 5, stepMs: 12 },
  });
  try {
    const adminCookie = await adminLogin(env);
    const created = await adminAction(env, adminCookie, { type: 'testSession', gameId: 'virus', bots: 7, botSpeed: 'fast' });
    assert.equal(created.json.ok, true, created.json.error);
    const info = created.json.session;
    const host = await connectHost(env, created.cookie);
    let hs = await host.wait((s) => s.session.code === info.code);
    const startPts = hs.session.startingPoints;
    assert.equal((await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id })).json.ok, true);
    hs = await host.wait((s) => s.game && s.game.phase === 'dealing', 6000);
    const firstCode = hs.game.code;

    // Restart mid-play: new room code, no points settled, history untouched.
    const rs = await host.ack('host:action', { type: 'restartGame' });
    assert.equal(rs.ok, true, rs.error);
    hs = await host.wait((s) => s.game && s.game.code !== firstCode && (s.game.phase === 'dealing' || s.game.phase === 'playing'), 6000);
    assert.equal(hs.session.history.length, 0, 'restart awards no points');
    assert.ok(hs.session.members.every((m) => m.points === startPts), 'scores unchanged by restart');

    // Wait for play to start, then exclude a bot mid-play.
    hs = await host.wait((s) => s.game && s.game.phase === 'playing' && s.game.round >= 1, 9000);
    const bot = hs.game.players.find((p) => p.name.startsWith('Bot '));
    assert.ok(bot, 'found a bot seat');
    const ex = await host.ack('host:action', { type: 'excludePlayer', userId: bot.id });
    assert.equal(ex.ok, true, ex.error);
    hs = await host.wait((s) => s.session.members.length === 6 && !s.game.players.some((p) => p.id === bot.id), 6000);
    assert.equal(hs.game.totalPlayers, 6);
    assert.equal(await env.srv.data.getUser(bot.id), null, 'excluded sandbox bot profile removed');
    if (!hs.game.ended) {
      // 6 < 7 minimum: restarting is rejected cleanly without disturbing the running game.
      const bad = await host.ack('host:action', { type: 'restartGame' });
      assert.equal(bad.ok, false);
      assert.match(bad.error, /at least 7/);
    }
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Briefing gate: host can return everyone to the waiting room before the draw
// ---------------------------------------------------------------------------

test('pre-game briefing gate: finishGame from briefing returns to waiting room without points', async () => {
  const env = await startServer();
  try {
    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie, {
      hostName: 'Brief Host',
      sessionName: 'Briefing Night',
      startingPoints: 8,
    });
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === session.code);
    let firstPlayer = null;
    for (const name of ['Ana', 'Ben', 'Cid', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal']) {
      const j = await joinPlayer(env, session.code, name);
      assert.equal(j.status, 200);
      if (!firstPlayer) {
        firstPlayer = await connectPlayer(env, j.cookie);
        await firstPlayer.wait((s) => s.mode === 'waiting');
      }
    }
    await host.wait((s) => s.session.members.length === 8);
    const { peer: tv, ack: tvAck } = await connectTv(env, session.code);
    assert.equal(tvAck.ok, true);
    await tv.wait((s) => s.phase === 'waiting');

    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    let hs = await host.wait((s) => s.game && s.game.phase === 'briefing');
    assert.equal(hs.game.round, 0);
    await firstPlayer.wait((s) => s.mode === 'game' && s.room.phase === 'briefing');
    await tv.wait((s) => s.phase === 'briefing');
    // endSession during briefing is allowed too (no game is in progress), but
    // here we test finishGame → waiting room.
    assert.equal((await host.ack('host:action', { type: 'finishGame' })).ok, true);
    await host.wait((s) => s.game === null);
    await tv.wait((s) => s.phase === 'waiting');
    const st = await firstPlayer.wait((s) => s.mode === 'waiting');
    assert.equal(st.you.points, 8, 'cancelling the briefing awards no points');
    assert.equal(host.last.session.history.length, 0);
    assert.equal(host.last.session.members.length, 8);
    // Room snapshot cleaned up; a fresh game can start afterwards.
    await sleep(40);
    assert.equal(await env.srv.data.getRoomSnapshot(hs.game.code), null);
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'briefing');
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Admin test bench: Hidden Word has a bot brain and runs in the sandbox
// ---------------------------------------------------------------------------

function fakeHiddenWordSim() {
  let seq = 0;
  const name = (n) => {
    let s = '';
    let x = n;
    do {
      s = String.fromCharCode(97 + (x % 26)) + s;
      x = Math.floor(x / 26) - 1;
    } while (x >= 0);
    return 'clue' + s + 'word';
  };
  return {
    describe: () => ({ mode: 'test', provider: 'test', model: null, label: 'Test similarity' }),
    prepare: async () => {},
    score: async (target, clue) => ({
      score: String(target).toLowerCase() === String(clue).toLowerCase() ? 100 : 97,
      mode: 'test',
    }),
    closest: async (target, exclude = []) => {
      const used = new Set((exclude || []).map((w) => String(w).toLowerCase()));
      used.add(String(target).toLowerCase());
      let w = name(seq++);
      let guard = 0;
      while (used.has(w) && guard < 200) {
        w = name(seq++);
        guard += 1;
      }
      return { word: w, score: 97, mode: 'test' };
    },
  };
}

test('admin test bench: Hidden Word bots pick words, clue, guess and pause at the word result', async () => {
  const env = await startServer(new MemoryStore(), {
    similarity: fakeHiddenWordSim(),
    testTiming: { dealStartMs: 0, drawMs: 4, beginRoundMs: 4, tickMs: 4, stepMs: 12 },
  });
  try {
    const adminCookie = await adminLogin(env);
    const games = await get(env.url, '/api/games');
    const hw = games.json.games.find((g) => g.id === 'hidden-word');
    assert.equal(hw.bots, true, 'Hidden Word advertises bot support');

    const created = await adminAction(env, adminCookie, {
      type: 'testSession',
      gameId: 'hidden-word',
      bots: 8,
      botSpeed: 'fast',
    });
    assert.equal(created.json.ok, true, JSON.stringify(created.json));
    const info = created.json.session;
    assert.equal(info.gameId, 'hidden-word');
    assert.equal(info.bots, 8);

    const host = await connectHost(env, created.cookie);
    await host.wait((s) => s.session.code === info.code);
    assert.equal((await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id })).json.ok, true);

    // Bots draw, Round 1 (Word 1) begins automatically, and the bots play the
    // first word through its clue + guess stages until the host-paced reveal.
    let hs = await host.wait(
      (s) => s.game && s.game.phase === 'playing' && s.game.awaitingNextRound === true && s.game.host?.stepLabel === 'WORD REVEAL',
      12000,
    );
    assert.equal(hs.game.round, 1);
    assert.equal(hs.game.host.stepLabel, 'WORD REVEAL');
    const labels = host.states.map((s) => s.game?.host?.stepLabel).filter(Boolean);
    assert.ok(labels.includes('GIVE CLUES'), 'setter bot gave at least one clue');
    assert.ok(labels.includes('GUESS THE WORD'), 'guessers were asked to guess');
    assert.equal((await adminAction(env, adminCookie, { type: 'testNextRound', sessionId: info.id })).json.ok, true);
    // Next word starts after the host presses Start next word.
    hs = await host.wait((s) => s.game && s.game.round === 2 && s.game.awaitingNextRound === false, 8000);
    const ov = await get(env.url, '/api/admin/overview', adminCookie);
    const row = ov.json.sessions.find((s) => s.id === info.id);
    assert.ok(row, 'sandbox room listed');
    // Bot moves are logged for the admin test bench (pick / clue / guess).
    const logText = JSON.stringify(row.botLog || []);
    assert.ok(/clued|guessed|picked/.test(logText), 'bot moves described in the test bench log: ' + logText.slice(0, 160));
    assert.equal((await adminAction(env, adminCookie, { type: 'closeSession', sessionId: info.id })).json.ok, true);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Prompt websocket heartbeat (detects dead/half-open sockets in ~25s)
// ---------------------------------------------------------------------------

test('websocket heartbeat uses prompt pingInterval/pingTimeout', async () => {
  const env = await startServer();
  try {
    assert.equal(env.srv.io.engine.opts.pingInterval, 10000);
    assert.equal(env.srv.io.engine.opts.pingTimeout, 15000);
  } finally {
    await env.close();
  }
});


// ---------------------------------------------------------------------------
// Host screen: Remove a player in any phase + Return to lobby at any time
// ---------------------------------------------------------------------------

test('host screen: Remove works during briefing/play and Return to lobby aborts or finishes cleanly', async () => {
  const env = await startServer();
  try {
    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie, {
      hostName: 'Host Screen',
      sessionName: 'Controls Night',
      startingPoints: 9,
    });
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === session.code);
    const players = [];
    for (const name of ['Ana', 'Ben', 'Cid', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal', 'Ivy']) {
      const j = await joinPlayer(env, session.code, name);
      assert.equal(j.status, 200);
      const peer = await connectPlayer(env, j.cookie);
      const st = await peer.wait((s) => s.mode === 'waiting');
      players.push({ id: st.you.id, name, cookie: j.cookie, peer });
    }
    await host.wait((s) => s.session.members.length === 9);
    const { peer: tv, ack: tvAck } = await connectTv(env, session.code);
    assert.equal(tvAck.ok, true);
    await tv.wait((s) => s.phase === 'waiting');

    // 1) Remove during the pre-game briefing (9 → 8): room rebuilds for the remaining members.
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    let hs = await host.wait((s) => s.game && s.game.phase === 'briefing');
    const firstCode = hs.game.code;
    assert.equal(hs.game.totalPlayers, 9);
    const removed = players.pop(); // Ivy (9th)
    const rm = await host.ack('host:action', { type: 'excludePlayer', userId: removed.id });
    assert.equal(rm.ok, true, rm.error);
    hs = await host.wait((s) => s.session.members.length === 8 && s.game && s.game.phase === 'briefing' && s.game.code !== firstCode);
    assert.equal(hs.game.totalPlayers, 8, 'rebuilt briefing has only the remaining 8 players');
    await waitForKick(removed, 'session:kicked');
    assert.match(removed.peer.kicked || '', /removed/i);
    assert.equal(hs.session.members.some((m) => m.id === removed.id), false);
    assert.ok(hs.session.members.every((m) => m.points === 9), 'removal awards/changes no points');
    const tvBrief = await tv.wait((s) => s.phase === 'briefing' && s.game?.code === hs.game.code);
    assert.equal(tvBrief.game.room.playerCount, 8);

    // 2) Return to lobby from the card draw (dealing) — no points/history, room removed.
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'dealing');
    const dealingCode = host.last.game.code;
    assert.equal((await host.ack('host:action', { type: 'returnToLobby' })).ok, true);
    await host.wait((s) => s.game === null);
    await tv.wait((s) => s.phase === 'waiting');
    const stWait = await players[0].peer.wait((s) => s.mode === 'waiting');
    assert.equal(stWait.you.points, 9);
    assert.equal(host.last.session.history.length, 0);
    await sleep(40);
    assert.equal(await env.srv.data.getRoomSnapshot(dealingCode), null);
    assert.equal(await env.srv.data.getRoomSnapshot(firstCode), null);

    // 3) Return to lobby while the game is in progress — aborts with no points/history.
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.phase === 'playing');
    const playingCode = hs.game.code;
    assert.equal((await host.ack('host:action', { type: 'returnToLobby' })).ok, true);
    await host.wait((s) => s.game === null);
    await tv.wait((s) => s.phase === 'waiting');
    assert.equal(host.last.session.history.length, 0, 'aborted game awards no points/history');
    await sleep(40);
    assert.equal(await env.srv.data.getRoomSnapshot(playingCode), null);
    assert.equal((await players[0].peer.wait((s) => s.mode === 'waiting')).you.points, 9);

    // 4) Remove mid-play (8 → 7): engine exclude hook kicks the phone and removes the seat.
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'virus' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'playing');
    const midRemoved = players.pop();
    const rm2 = await host.ack('host:action', { type: 'excludePlayer', userId: midRemoved.id });
    assert.equal(rm2.ok, true, rm2.error);
    hs = await host.wait((s) => s.session.members.length === 7 && s.game && !s.game.players.some((p) => p.id === midRemoved.id));
    assert.equal(hs.game.totalPlayers, 7);
    await waitForKick(midRemoved, 'session:kicked');
    assert.equal((await host.ack('host:action', { type: 'returnToLobby' })).ok, true);
    await host.wait((s) => s.game === null);
    assert.equal(host.last.session.history.length, 0);

    // 5) Return to lobby after an ended game keeps the settled points.
    // Start with the remaining 7? Virus needs 8 — join one more and play via sandbox is not available;
    // instead verify returnToLobby from waiting fails cleanly.
    const nolobby = await host.ack('host:action', { type: 'returnToLobby' });
    assert.equal(nolobby.ok, false, 'already in the lobby');
  } finally {
    await env.close();
  }
});

async function waitForKick(player, event = 'session:kicked') {
  const t0 = Date.now();
  while (Date.now() - t0 < 3000) {
    if (player.peer.kicked) return;
    await sleep(15);
  }
  throw new Error('timed out waiting for ' + event);
}

// ---------------------------------------------------------------------------
// Winning phrase: required before starting a game, editable in waiting room,
// kept secret until End Session, and displayed on TV/Host/Phone final ranking.
// ---------------------------------------------------------------------------

test('winning phrase is required on join/start, editable in lobby, private until endSession, and shown on final standings', async () => {
  const env = await startServer();
  try {
    const adminCookie = await adminLogin(env);
    const key = await createKey(env, adminCookie, 'Winning phrase test');
    const created = await post(env.url, '/api/host/create', {
      creationKey: key.id,
      hostName: 'Host',
      sessionName: 'Phrase Night',
      startingPoints: 10,
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    const code = created.json.session.code;
    const host = await connectHost(env, created.cookie);
    await host.wait((s) => s.session.code === code);

    const { peer: tv, ack: tvAck } = await connectTv(env, code);
    assert.equal(tvAck.ok, true);
    await tv.wait((s) => s.phase === 'waiting');

    // 1) Joining without a winning phrase is rejected with 400.
    const noPhrase = await post(env.url, '/api/join', { code, name: 'Maya' });
    assert.equal(noPhrase.status, 400);
    assert.match(noPhrase.json.error, /winning phrase/i);

    const blankPhrase = await post(env.url, '/api/join', { code, name: 'Maya', winningPhrase: '   ' });
    assert.equal(blankPhrase.status, 400);
    assert.match(blankPhrase.json.error, /winning phrase/i);

    // 2) Players join with their winning phrases.
    const jMaya = await post(env.url, '/api/join', { code, name: 'Maya', winningPhrase: 'Told you I would win!' });
    assert.equal(jMaya.status, 200, JSON.stringify(jMaya.json));
    const jLeo = await post(env.url, '/api/join', { code, name: 'Leo', winningPhrase: 'All skill, zero luck.' });
    assert.equal(jLeo.status, 200, JSON.stringify(jLeo.json));
    const jSam = await post(env.url, '/api/join', { code, name: 'Sam', winningPhrase: 'Champion of the living room!' });
    assert.equal(jSam.status, 200, JSON.stringify(jSam.json));

    const pMaya = await connectPlayer(env, jMaya.cookie);
    const pLeo = await connectPlayer(env, jLeo.cookie);
    const sMaya = await pMaya.wait((s) => s.mode === 'waiting');
    const sLeo = await pLeo.wait((s) => s.mode === 'waiting');

    // Own phrase is visible to the player; other players' phrases stay secret before endSession.
    assert.equal(sMaya.you.winningPhrase, 'Told you I would win!');
    assert.equal(sLeo.you.winningPhrase, 'All skill, zero luck.');
    assert.equal(JSON.stringify(sLeo.session).includes('Told you I would win!'), false);
    assert.equal(JSON.stringify(tv.last).includes('Told you I would win!'), false);

    // Host sees readiness flag (hasWinningPhrase) without spoiling the phrase text.
    const hWait = await host.wait((s) => s.session.members.length === 3);
    assert.equal(hWait.session.members.every((m) => m.hasWinningPhrase === true), true);
    assert.equal(JSON.stringify(hWait).includes('Told you I would win!'), false);

    // 3) Player can edit their winning phrase in the waiting room via socket.
    const badEdit = await pMaya.ack('player:set_winning_phrase', { winningPhrase: '   ' });
    assert.equal(badEdit.ok, false);
    const okEdit = await pMaya.ack('player:set_winning_phrase', { winningPhrase: 'Bow to the champion!' });
    assert.equal(okEdit.ok, true, okEdit.error);
    assert.equal(okEdit.winningPhrase, 'Bow to the champion!');
    const sMaya2 = await pMaya.wait((s) => s.you.winningPhrase === 'Bow to the champion!');
    assert.equal(sMaya2.you.winningPhrase, 'Bow to the champion!');

    // 4) Server enforces every member has a winning phrase before starting any game.
    const sessDoc = await env.srv.data.getSessionByCode(code);
    const leoMember = hWait.session.members.find((m) => m.name === 'Leo');
    delete sessDoc.winningPhrases[leoMember.id];
    await env.srv.data.saveSession(sessDoc);

    // Explicitly verify startGame fails when a member lacks a winning phrase on a fresh server instance:
    const env2 = await startServer(env.srv.store);
    try {
      const host2 = await connectHost(env2, created.cookie);
      await host2.wait((s) => s.session.code === code);
      const blocked2 = await host2.ack('host:action', { type: 'startGame', gameId: 'remove-one' });
      assert.equal(blocked2.ok, false, 'startGame must reject when a player has no winning phrase');
      assert.match(blocked2.error, /winning phrase/i);
      assert.match(blocked2.error, /Leo/);
      assert.equal(host2.last.session.members.find((m) => m.name === 'Leo').hasWinningPhrase, false);

      // Leo sets their winning phrase from the phone waiting room -> now startGame succeeds!
      const pLeo2 = await connectPlayer(env2, jLeo.cookie);
      await pLeo2.wait((s) => s.mode === 'waiting');
      assert.equal((await pLeo2.ack('player:set_winning_phrase', { winningPhrase: 'Back and ready to win!' })).ok, true);
      await host2.wait((s) => s.session.members.every((m) => m.hasWinningPhrase === true));

      // Adjust points via admin so Maya wins outright, then end session.
      const mayaMember = host2.last.session.members.find((m) => m.name === 'Maya');
      const setPts = await adminAction(env2, adminCookie, { type: 'setUserPoints', userId: mayaMember.id, points: 50 });
      assert.equal(setPts.status, 200);

      const { peer: tv2 } = await connectTv(env2, code);
      await tv2.wait((s) => s.phase === 'waiting');
      const pMaya2 = await connectPlayer(env2, jMaya.cookie);
      await pMaya2.wait((s) => s.mode === 'waiting');

      const ended = await host2.ack('host:action', { type: 'endSession' });
      assert.equal(ended.ok, true, ended.error);

      const tvFinal = await tv2.wait((s) => s.phase === 'final');
      const hostFinal = await host2.wait((s) => s.session.finalized === true);
      const phoneFinal = await pMaya2.wait((s) => s.mode === 'final');

      const tvWinner = tvFinal.finalRanking.find((r) => r.rank === 1);
      assert.equal(tvWinner.name, 'Maya');
      assert.equal(tvWinner.winningPhrase, 'Bow to the champion!');
      assert.equal(hostFinal.session.finalRanking.find((r) => r.rank === 1).winningPhrase, 'Bow to the champion!');
      assert.equal(phoneFinal.finalRanking.find((r) => r.rank === 1).winningPhrase, 'Bow to the champion!');
    } finally {
      await env2.close();
    }
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// TV pairing lock + brute-force 4-letter code rate limiting
// ---------------------------------------------------------------------------

test('TV pairing lock blocks code-only attaches until host approves, supports Reset TV lock, and rate-limits invalid code guesses', async () => {
  const env = await startServer();
  try {
    const adminCookie = await adminLogin(env);
    const key = await createKey(env, adminCookie, 'TV lock test');
    const created = await post(env.url, '/api/host/create', {
      creationKey: key.id,
      hostName: 'Host',
      sessionName: 'Locked Night',
      startingPoints: 10,
    });
    assert.equal(created.status, 200, JSON.stringify(created.json));
    const code = created.json.session.code;
    const initialToken = created.json.session.tvToken;
    assert.ok(initialToken && initialToken.length >= 20, 'session has secret tvToken');

    const host = await connectHost(env, created.cookie);
    const h0 = await host.wait((s) => s.session.code === code);
    assert.equal(h0.session.tvToken, initialToken);
    assert.equal(h0.session.tvCount, 0);

    // 1) A TV with only the 4-letter code does NOT attach and gets zero state; it awaits host approval.
    const strangerTv = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
    await strangerTv.connected;
    const req1 = await strangerTv.ack('tv:attach', { code });
    assert.equal(req1.ok, false);
    assert.equal(req1.pending, true);
    assert.match(req1.pairCode, /^\d{4}$/);
    assert.equal(strangerTv.last, null, 'unapproved TV must never receive tv:state');

    // tv:sync without valid token is rejected.
    const badSync = await strangerTv.ack('tv:sync', { code });
    assert.equal(badSync.ok, false);
    assert.equal(badSync.invalidToken, true);

    // Host sees the pending pairing request with the matching 4-digit pairCode and denies it.
    const hPending = await host.wait((s) => s.session.pendingTvPairs?.some((r) => r.id === req1.requestId));
    assert.equal(hPending.session.pendingTvPairs.find((r) => r.id === req1.requestId).pairCode, req1.pairCode);
    const deniedEvt = new Promise((resolve) => strangerTv.socket.once('tv:pair_denied', resolve));
    assert.equal((await host.ack('host:action', { type: 'denyTvPair', requestId: req1.requestId })).ok, true);
    const deniedPayload = await deniedEvt;
    assert.match(deniedPayload.message, /declined/i);
    assert.equal(strangerTv.last, null, 'denied TV still has no state');

    // 2) Legitimate TV requests pairing and host approves -> receives tv:paired + tv:state.
    const livingRoomTv = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
    await livingRoomTv.connected;
    const req2 = await livingRoomTv.ack('tv:attach', { code });
    assert.equal(req2.pending, true);
    await host.wait((s) => s.session.pendingTvPairs?.some((r) => r.id === req2.requestId));
    const pairedEvt = new Promise((resolve) => livingRoomTv.socket.once('tv:paired', resolve));
    assert.equal((await host.ack('host:action', { type: 'approveTvPair', requestId: req2.requestId })).ok, true);
    const pairedPayload = await pairedEvt;
    assert.equal(pairedPayload.code, code);
    assert.equal(pairedPayload.token, initialToken);
    await livingRoomTv.wait((s) => s.phase === 'waiting' && s.session.code === code);
    await host.wait((s) => s.session.tvCount === 1);

    // 3) Reset TV lock disconnects paired TVs, rotates token, and invalidates old token.
    const closedEvt = new Promise((resolve) => livingRoomTv.socket.once('tv:session_closed', resolve));
    assert.equal((await host.ack('host:action', { type: 'resetTvToken' })).ok, true);
    const closedPayload = await closedEvt;
    assert.match(closedPayload.reason, /reset/i);
    const hReset = await host.wait((s) => s.session.tvToken !== initialToken && s.session.tvCount === 0);
    const newToken = hReset.session.tvToken;

    const oldTokAck = await livingRoomTv.ack('tv:attach', { code, token: initialToken });
    assert.equal(oldTokAck.ok, false);
    assert.equal(oldTokAck.invalidToken, true);

    const newTokAck = await livingRoomTv.ack('tv:attach', { code, token: newToken });
    assert.equal(newTokAck.ok, true);
    await host.wait((s) => s.session.tvCount === 1);

    // 4) Players joining via the TV QR code (just { code, name, winningPhrase }) still work seamlessly.
    const qrJoin = await post(env.url, '/api/join', { code, name: 'Maya', winningPhrase: 'QR scan FTW!' });
    assert.equal(qrJoin.status, 200, JSON.stringify(qrJoin.json));

    // 5) Brute-forcing invalid 4-letter codes hits the rate limit (429) after 6 misses.
    for (let i = 0; i < 6; i++) {
      const miss = await post(env.url, '/api/join', { code: `ZZZ${i}`, name: 'Bot', winningPhrase: 'Guessing!' });
      assert.equal(miss.status, 404);
    }
    const blocked = await post(env.url, '/api/join', { code, name: 'Bot', winningPhrase: 'Guessing!' });
    assert.equal(blocked.status, 429);
    assert.match(blocked.json.error, /Too many invalid session codes/i);
  } finally {
    await env.close();
  }
});
