// End-to-end Socket.IO / HTTP integration tests using bot clients (no browser needed).
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';

// ---------------------------------------------------------------------------
// Harness
// ---------------------------------------------------------------------------

async function startServer() {
  const srv = createAppServer({ port: 0, quiet: true });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const port = srv.httpServer.address().port;
  const url = `http://127.0.0.1:${port}`;
  const peers = [];
  return {
    srv,
    port,
    url,
    track(peer) {
      peers.push(peer);
      return peer;
    },
    async close() {
      for (const p of peers) p.socket.disconnect();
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
  constructor(url, cookie, eventName, connect = true) {
    this.eventName = eventName;
    this.last = null;
    this.states = [];
    this.waiters = [];
    this.noSession = false;
    this.kicked = null;
    this.socket = ioClient(url, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    this.socket.on('no_session', () => {
      this.noSession = true;
    });
    this.socket.on('kicked', (msg) => {
      this.kicked = msg;
    });
    this.socket.on(eventName, (p) => {
      this.last = p;
      this.states.push(p);
      for (const w of [...this.waiters]) {
        if (w.pred(p)) {
          this.waiters.splice(this.waiters.indexOf(w), 1);
          w.resolve(p);
        }
      }
    });
    this.disconnected = false;
    this.socket.on('disconnect', () => {
      this.disconnected = true;
    });
    this.connected = new Promise((resolve, reject) => {
      if (!connect) return resolve();
      this.socket.on('connect', resolve);
      this.socket.on('connect_error', reject);
      const t = setTimeout(() => reject(new Error('socket connect timeout')), 4000);
      if (t.unref) t.unref();
    });
  }

  wait(pred = () => true, ms = 4000) {
    if (this.last && pred(this.last)) return Promise.resolve(this.last);
    return new Promise((resolve, reject) => {
      const entry = { pred, resolve };
      this.waiters.push(entry);
      const timer = setTimeout(() => {
        const i = this.waiters.indexOf(entry);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error('timeout waiting for ' + this.eventName));
      }, ms);
      const orig = entry.resolve;
      entry.resolve = (v) => {
        clearTimeout(timer);
        orig(v);
      };
    });
  }

  async waitFresh(pred = () => true, ms = 4000) {
    this.last = null;
    return this.wait(pred, ms);
  }

  ack(event, payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ack timeout: ' + event)), 4000);
      const cb = (res) => {
        clearTimeout(timer);
        resolve(res);
      };
      if (payload === undefined) this.socket.emit(event, cb);
      else this.socket.emit(event, payload, cb);
    });
  }
}

async function setupRoom(env, gameId, playerCount, names = null) {
  const tvRes = await post(env.url, '/api/tv/room', { gameId });
  assert.equal(tvRes.status, 200, JSON.stringify(tvRes.json));
  const tv = env.track(new Peer(env.url, tvRes.cookie, 'tv:state'));
  await tv.connected;
  const tv0 = await tv.wait();
  const code = tv0.room.code;
  const roster = [];
  for (let i = 0; i < playerCount; i++) {
    const name = names ? names[i] : 'Player ' + (i + 1);
    const j = await post(env.url, '/api/join', { code, name });
    assert.equal(j.status, 200, `${name}: ${JSON.stringify(j.json)}`);
    const peer = env.track(new Peer(env.url, j.cookie, 'state'));
    await peer.connected;
    const st = await peer.wait();
    roster.push({ id: st.room.you.id, name, cookie: j.cookie, peer });
  }
  return { tv, tvCookie: tvRes.cookie, code, roster };
}

const all = (state) => Object.values(state.players);
const byRole = (state, role) => all(state).filter((p) => p.role === role);
const holder = (state) => all(state).find((p) => p.antibody);
const atNumber = (state, n) => state.players[state.byNumber[n]];

// ---------------------------------------------------------------------------
// Test 1: full 10-player game over real sockets
// ---------------------------------------------------------------------------

test('full 10-player game: join, draw, play, cure win, rematch — with strict redaction', async () => {
  const env = await startServer();
  try {
    const { tv, code, roster } = await setupRoom(env, 'virus', 10);
    const host = roster[0];
    const hostPeer = host.peer;

    // Lobby state
    let hs = await hostPeer.wait((s) => s.room.phase === 'lobby');
    assert.equal(hs.room.you.isHost, true);
    assert.equal(hs.room.canStart, true);
    assert.equal(roster[1].peer.last.room.you.isHost, false);
    assert.equal(tv.last.room.playerCount, 10);
    assert.ok(Array.isArray(tv.last.room.joinUrls) && tv.last.room.joinUrls[0].includes(code));

    // Non-host cannot start
    const bad = await roster[1].peer.ack('host', { type: 'start' });
    assert.equal(bad.ok, false);

    // Host sets options
    assert.equal((await hostPeer.ack('host', { type: 'setOption', key: 'roundMinutes', value: 15 })).ok, true);
    assert.equal((await hostPeer.ack('host', { type: 'setOption', key: 'roundMinutes', value: 999 })).ok, false);

    // Start → dealing
    assert.equal((await hostPeer.ack('host', { type: 'start' })).ok, true);
    for (const r of roster) {
      const st = await r.peer.wait((s) => s.room.phase === 'dealing');
      assert.equal(st.view.phase, 'dealing');
      assert.equal(st.view.drawn, false);
      assert.equal(st.view.you, null, 'no role data is sent before the card is drawn');
      assert.equal(JSON.stringify(st.view).includes('"teammates":[{'), false);
    }
    let tvs = await tv.wait((s) => s.phase === 'dealing' || s.room.phase === 'dealing');
    assert.equal(tvs.view.phase, 'dealing');
    assert.equal(tvs.view.drawnCount, 0);
    assert.equal(JSON.stringify(tvs.view).includes('"antibody"'), false);

    // Player cannot act before drawing / before round 1
    assert.equal((await hostPeer.ack('action', { type: 'test' })).ok, false);

    // Everyone draws their card
    for (const r of roster) {
      const res = await r.peer.ack('draw');
      assert.equal(res.ok, true);
      const st = await r.peer.wait((s) => s.view?.drawn === true);
      assert.ok(st.view.you.role);
      assert.ok(st.view.you.number >= 1 && st.view.you.number <= 10);
      assert.equal('antibody' in st.view.you, false);
      assert.equal(JSON.stringify(st.view.you).includes('antibody'), false);
    }
    tvs = await tv.wait((s) => s.view?.drawnCount === 10);
    assert.equal(JSON.stringify(tvs.view).includes('"you"'), false);

    // Collect roles from each player's own private view (what the player actually knows)
    const info = {};
    for (const r of roster) {
      const st = r.peer.last;
      info[r.id] = { role: st.view.you.role, number: st.view.you.number, teammates: st.view.teammates, peer: r.peer, name: r.name };
    }
    const roleCounts = {};
    for (const id of Object.keys(info)) roleCounts[info[id].role] = (roleCounts[info[id].role] || 0) + 1;
    assert.deepEqual(roleCounts, { terrorist: 2, citizen: 3, researcher: 2, journalist: 1, officer: 1, fanatic: 1 });
    const numbers = Object.values(info).map((x) => x.number).sort((a, b) => a - b);
    assert.deepEqual(numbers, [1, 2, 3, 4, 5, 6, 7, 8, 9, 10]);
    // Terrorists and researchers see exactly one partner; others see none
    for (const id of Object.keys(info)) {
      const x = info[id];
      if (x.role === 'terrorist' || x.role === 'researcher') {
        assert.equal(x.teammates.length, 1);
        assert.equal(info[x.teammates[0].id].role, x.role);
        assert.equal(x.teammates[0].number, info[x.teammates[0].id].number);
      } else {
        assert.equal(x.teammates.length, 0);
      }
      // other players' roles never leak in private views
      for (const id2 of Object.keys(info)) {
        if (id2 === id) continue;
        if (x.role === 'terrorist' && info[id2].role === 'terrorist') continue;
        if (x.role === 'researcher' && info[id2].role === 'researcher') continue;
        const json = JSON.stringify(x.peer.last);
        assert.equal(
          json.includes(`"id":"${id2}","name":"${info[id2].name}","number":${info[id2].number},"role":"${info[id2].role}"`),
          false,
          `player ${id} must not see role of ${id2}`,
        );
      }
    }

    // Host begins round 1
    assert.equal((await hostPeer.ack('host', { type: 'begin' })).ok, true);
    const tvR1 = await tv.wait((s) => s.view?.phase === 'playing' && s.view.round === 1);
    assert.equal(tvR1.room.phase, 'playing');
    assert.equal(tv.last.room.options.roundMinutes, 15);
    assert.ok(tv.last.view.timer.endsAt > Date.now());
    for (const r of roster) {
      const st = await r.peer.wait((s) => s.view?.phase === 'playing' && s.view.round === 1);
      assert.equal(st.view.you.canAct, true);
      assert.equal(st.view.you.alive, true);
      assert.ok(st.view.timer.endsAt > Date.now());
    }
    // No new player can join once the game has started
    const late = await post(env.url, '/api/join', { code, name: 'Latecomer' });
    assert.equal(late.status, 409);

    // White-box access to the authoritative state for orchestrating the scenario
    const room = env.srv.liveRooms.get(code);
    const state = room.gameState;

    const terrorists = byRole(state, 'terrorist').map((p) => info[p.id] ? p.id : null);
    const T = byRole(state, 'terrorist');
    const t1 = info[T[0].id].peer;
    const t2 = info[T[1].id].peer;
    const R = byRole(state, 'researcher');
    const r1 = info[R[0].id].peer;
    const r2 = info[R[1].id].peer;
    const J = byRole(state, 'journalist')[0];
    const jPeer = info[J.id].peer;
    const holderP = holder(state);

    // Choose a seed number at least 2 steps away from the antibody holder (circular).
    const dist = (a, b) => Math.min((a - b + 10) % 10, (b - a + 10) % 10);
    const seedNum = [1, 2, 3, 4, 5, 6, 7, 8, 9, 10].find((n) => atNumber(state, n).alive && dist(n, holderP.number) >= 2);
    const seedP = atNumber(state, seedNum);

    // --- Round 1 actions ---
    // Terrorist releases the virus on the seed
    assert.equal((await t1.ack('action', { type: 'use_virus', targetId: seedP.id })).ok, true);
    // Partner is notified privately; nobody else is
    await t2.wait((s) => s.view.notices.some((n) => n.type === 'virus_released'));
    const citizenPeer = info[byRole(state, 'citizen').find((c) => c.id !== holderP.id).id].peer;
    assert.equal(JSON.stringify(citizenPeer.last.view).includes('virus_released'), false);
    assert.equal(JSON.stringify(citizenPeer.last.view).includes('"antibody"'), false);
    // TV sees nothing about who is infected or the pending seed
    const tvAfterVirus = tv.last;
    assert.equal(tvAfterVirus.view.current.infectedCount, null, 'infected count is not announced in round 1');
    assert.equal(JSON.stringify(tvAfterVirus).includes('"antibody"'), false);
    assert.equal(JSON.stringify(tvAfterVirus).includes('"infected"'), false);
    assert.ok(tvAfterVirus.view.players.filter((p) => p.alive).every((p) => p.role === null));
    assert.equal(JSON.stringify(citizenPeer.last).includes('virus_released'), false);

    // Second virus use fails
    assert.equal((await t2.ack('action', { type: 'use_virus', targetId: holderP.id })).ok, false);

    // Researcher mission on a non-holder (will fail)
    const nonHolder = all(state).find((p) => p.alive && !p.antibody && p.id !== R[0].id);
    assert.equal((await r1.ack('action', { type: 'research', targetId: nonHolder.id })).ok, true);
    await r2.wait((s) => s.view.notices.some((n) => n.type === 'research_submitted'));
    // Partner cannot run a second mission in the same round
    assert.equal((await r2.ack('action', { type: 'research', targetId: holderP.id })).ok, false);
    // Pending mission is not visible to the TV or to non-researchers
    assert.equal(JSON.stringify(tv.last).includes('research_submitted'), false);
    assert.equal(JSON.stringify(citizenPeer.last.view).includes('research_submitted'), false);

    // Journalist investigates the antibody holder — learns "citizen", never "antibody"
    assert.equal((await jPeer.ack('action', { type: 'investigate', targetId: holderP.id })).ok, true);
    await jPeer.wait((s) => s.view.notices.some((n) => n.type === 'investigation_result'));
    const inv = jPeer.last.view.notices.find((n) => n.type === 'investigation_result');
    assert.equal(inv.role, 'citizen');
    assert.equal(JSON.stringify(inv).includes('antibody'), false);
    assert.equal((await jPeer.ack('action', { type: 'investigate', targetId: seedP.id })).ok, false, 'once per round');
    // Others don't see the journalist's finding
    assert.equal(JSON.stringify(citizenPeer.last.view).includes('investigation_result'), false);

    // A player uses their once-per-game test
    const tester = info[byRole(state, 'fanatic')[0].id].peer;
    assert.equal((await tester.ack('action', { type: 'test' })).ok, true);
    await tester.wait((s) => s.view.notices.some((n) => n.type === 'test_result'));
    assert.equal(tester.last.view.notices.find((n) => n.type === 'test_result').positive, false);
    assert.equal((await tester.ack('action', { type: 'test' })).ok, false, 'test only once per game');

    // Dead or wrong-role actions are rejected
    assert.equal((await citizenPeer.ack('action', { type: 'shoot', targetId: seedP.id })).ok, false);
    assert.equal((await citizenPeer.ack('action', { type: 'use_bullet', targetId: seedP.id })).ok, false);
    assert.equal((await t1.ack('action', { type: 'use_bullet', targetId: T[0].id })).ok, false, 'cannot shoot self');

    // Host pause / resume
    assert.equal((await hostPeer.ack('host', { type: 'pause' })).ok, true);
    const paused = await tv.wait((s) => s.view?.timer?.paused === true);
    assert.equal(paused.view.timer.endsAt, null);
    assert.equal((await hostPeer.ack('host', { type: 'resume' })).ok, true);
    const resumed = await tv.wait((s) => s.view?.timer?.paused === false && s.view.timer.endsAt > 0);
    assert.ok(resumed.view.timer.endsAt > Date.now());

    // --- End round 1 → round 2: virus spreads to both neighbors ---
    assert.equal((await hostPeer.ack('host', { type: 'endRound' })).ok, true);
    const tvR2 = await tv.wait((s) => s.view?.phase === 'playing' && s.view.round === 2);
    const ev2 = tvR2.view.events.filter((e) => e.type === 'round_started').at(-1);
    assert.equal(ev2.round, 2);
    assert.equal(ev2.cureProgress, 0);
    assert.equal(ev2.progressed, false);
    assert.equal(ev2.virusDeaths.length, 0);
    assert.equal(ev2.infectedCount, 3);
    assert.equal(tvR2.view.current.infectedCount, 3);
    const nPlus = (seedNum % 10) + 1;
    const nMinus = ((seedNum - 2 + 10) % 10) + 1;
    assert.equal(atNumber(state, seedNum).alive, true);
    assert.equal(atNumber(state, nPlus).infected, true);
    assert.equal(atNumber(state, nMinus).infected, true);
    assert.ok(tvR2.view.players.filter((p) => p.alive).every((p) => p.role === null));

    // --- Round 2: Researcher tests the antibody holder → first success ---
    assert.equal((await r1.ack('action', { type: 'research', targetId: holderP.id })).ok, true);
    // No immediate feedback to researchers beyond "submitted" (no success notice)
    assert.equal(r1.last.view.notices.some((n) => n.type === 'research_success'), false);
    assert.equal((await hostPeer.ack('host', { type: 'endRound' })).ok, true);
    const tvR3 = await tv.wait((s) => s.view?.phase === 'playing' && s.view.round === 3);
    const ev3 = tvR3.view.events.filter((e) => e.type === 'round_started').at(-1);
    assert.equal(ev3.round, 3);
    assert.equal(ev3.cureProgress, 1);
    assert.equal(ev3.progressed, true);
    assert.equal(ev3.completed, false);
    assert.deepEqual(ev3.virusDeaths.map((d) => d.number), [seedNum]);
    assert.equal(ev3.virusDeaths[0].role, seedP.role);
    assert.equal('antibody' in ev3.virusDeaths[0], false);
    assert.equal(ev3.infectedCount, 4);
    // seed died; wave moved one more step
    assert.equal(atNumber(state, seedNum).alive, false);
    assert.equal(atNumber(state, (seedNum + 2 - 1) % 10 + 1).infected, true);
    assert.equal(atNumber(state, ((seedNum - 3 + 10) % 10) + 1).infected, true);

    // --- Round 3: second successful mission → cure completes at start of round 4 ---
    assert.equal((await r2.ack('action', { type: 'research', targetId: holderP.id })).ok, true);
    assert.equal((await hostPeer.ack('host', { type: 'endRound' })).ok, true);

    // Game over — everyone (TV and phones) receives the result
    const tvEnd = await tv.wait((s) => s.view?.phase === 'ended');
    const result = tvEnd.view.result;
    assert.equal(result.winner, 'citizens');
    assert.equal(result.reason, 'cure');
    assert.equal(result.round, 4);
    assert.equal(tvEnd.room.phase, 'ended');
    assert.equal(tvEnd.view.events.at(-1).type, 'game_over');
    assert.equal(tvEnd.view.events.filter((e) => e.type === 'round_started').at(-1).completed, true);
    // Full reveal at the end, including antibodies
    assert.equal(result.players.filter((p) => p.antibody).length, 1);

    // Expected points, computed independently from the rules
    for (const p of result.players) {
      let expected = 0;
      if (p.team === 'citizen') {
        expected += 1;
        if (p.role === 'citizen' && p.alive) expected += 1;
        if (p.role === 'journalist' && p.alive) expected += 1;
        if (p.role === 'researcher') expected += 1; // cure developed
      }
      if (p.role === 'fanatic' && !p.alive) {
        expected += p.deathRound === 1 ? 3 : p.deathRound <= 3 ? 2 : p.deathRound === 4 ? 1 : 0;
      }
      // Officer gains nothing here (did not kill both terrorists)
      // Nobody made a sealed guess, so every role was "least guessed" → +3 Secret Keeper for all.
      expected += result.secretBonus ? 3 : 0;
      assert.equal(p.points, expected, `${p.name} (${p.role}) points`);
    }
    assert.equal(result.secretBonus.recipients.length, 10);
    assert.equal(result.points[holderP.id], 5, 'surviving antibody holder gets citizen base + survival + Secret Keeper');

    // Each phone gets the ended view with result
    for (const r of roster) {
      const st = await r.peer.wait((s) => s.view?.phase === 'ended');
      assert.equal(st.view.result.winner, 'citizens');
      assert.equal(st.view.yourPoints ?? st.view.result.points[st.room.you.id], result.points[st.room.you.id]);
      assert.equal(JSON.stringify(st.view).includes('"attempts"'), false);
    }

    // No late joins after game end unless a rematch resets to the lobby
    assert.equal((await post(env.url, '/api/join', { code, name: 'Latecomer' })).status, 409);

    // Rematch → lobby, same players, host retained
    assert.equal((await hostPeer.ack('host', { type: 'rematch' })).ok, true);
    const tvLobby = await tv.wait((s) => s.room.phase === 'lobby');
    assert.equal(tvLobby.view, null);
    assert.equal(tvLobby.room.playerCount, 10);
    const hLobby = await hostPeer.wait((s) => s.room.phase === 'lobby');
    assert.equal(hLobby.room.you.isHost, true);
    // A new player can now join (10 → 11, max 12)
    const newcomer = await post(env.url, '/api/join', { code, name: 'Newcomer' });
    assert.equal(newcomer.status, 200);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Test 2: limits, cookies, lobby operations, auto-advance timer
// ---------------------------------------------------------------------------

test('player limits 8–12, cookie auth, host removal, leaving, and timer auto-advance', async () => {
  const env = await startServer();
  try {
    // --- Room A: minimum 8 ---
    const tvRes = await post(env.url, '/api/tv/room', { gameId: 'virus' });
    const tv = env.track(new Peer(env.url, tvRes.cookie, 'tv:state'));
    await tv.connected;
    const code = (await tv.wait()).room.code;

    const joined = [];
    for (let i = 0; i < 7; i++) {
      const j = await post(env.url, '/api/join', { code, name: 'P' + i });
      assert.equal(j.status, 200);
      const peer = env.track(new Peer(env.url, j.cookie, 'state'));
      await peer.connected;
      const st = await peer.wait();
      joined.push({ cookie: j.cookie, peer, id: st.room.you.id, name: 'P' + i });
    }
    // Duplicate name rejected (case-insensitive)
    assert.equal((await post(env.url, '/api/join', { code, name: 'p0' })).status, 409);
    // Empty name rejected
    assert.equal((await post(env.url, '/api/join', { code, name: '   ' })).status, 400);
    // Bad room code
    assert.equal((await post(env.url, '/api/join', { code: 'ZZZZ', name: 'Nobody' })).status, 404);

    // Host cannot start with 7
    const tooFew = await joined[0].peer.ack('host', { type: 'start' });
    assert.equal(tooFew.ok, false);
    assert.match(tooFew.error, /at least 8/);

    // 8th player joins → can start
    const j8 = await post(env.url, '/api/join', { code, name: 'P7' });
    assert.equal(j8.status, 200);
    const p8 = env.track(new Peer(env.url, j8.cookie, 'state'));
    await p8.connected;
    await p8.wait();
    joined.push({ cookie: j8.cookie, peer: p8, name: 'P7' });

    // Non-host cannot remove or set options; host can remove a lobby player
    assert.equal((await joined[1].peer.ack('host', { type: 'removePlayer', playerId: joined[2].id })).ok, false);
    const removed = joined[2];
    assert.equal((await joined[0].peer.ack('host', { type: 'removePlayer', playerId: removed.id })).ok, true);
    await new Promise((r) => setTimeout(r, 80));
    assert.ok(removed.peer.disconnected, 'removed player is disconnected');
    assert.match(removed.peer.kicked || '', /removed/i);
    // Removed player's cookie no longer works; rejoining gives them back a new seat
    const rj = await post(env.url, '/api/join', { code, name: 'P2-again' }, removed.cookie);
    assert.equal(rj.status, 200);
    joined[2] = { cookie: rj.cookie, peer: env.track(new Peer(env.url, rj.cookie, 'state')), name: 'P2-again' };
    await joined[2].peer.connected;
    await joined[2].peer.wait();

    // Start → dealing
    assert.equal((await joined[0].peer.ack('host', { type: 'start' })).ok, true);
    for (const j of joined) await j.peer.wait((s) => s.room.phase === 'dealing');
    // All draw
    for (const j of joined) {
      assert.equal((await j.peer.ack('draw')).ok, true);
      await j.peer.wait((s) => s.view?.drawn === true);
    }
    // Host can begin (8 players: no Fanatic)
    assert.equal((await joined[0].peer.ack('host', { type: 'begin' })).ok, true);
    const tvPlay = await tv.wait((s) => s.room.phase === 'playing');
    assert.equal(tvPlay.view.round, 1);

    // Host leaves mid-game → rejected by /api/leave
    const leaveMid = await post(env.url, '/api/leave', {}, joined[0].cookie);
    assert.equal(leaveMid.status, 409);
    // A player leaving via /api/leave is rejected mid-game too
    assert.equal((await post(env.url, '/api/leave', {}, joined[1].cookie)).status, 409);

    // --- Timer auto-advance (white-box shorten the remaining time) ---
    assert.equal((await joined[0].peer.ack('host', { type: 'pause' })).ok, true);
    const room = env.srv.liveRooms.get(code);
    assert.equal(room.gameState.timer.paused, true);
    room.gameState.timer.remainingMs = 60; // 60ms left
    assert.equal((await joined[0].peer.ack('host', { type: 'resume' })).ok, true);
    const tvR2 = await tv.wait((s) => s.view?.round === 2, 2500);
    assert.equal(tvR2.view.phase, 'playing');
    assert.equal(room.gameState.round, 2);
    // New round timer is the full round length again
    assert.ok(room.gameState.timer.endsAt > Date.now() + 60_000);

    // Unauthenticated socket gets no_session
    const anon = env.track(new Peer(env.url, '', 'state'));
    await anon.connected;
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(anon.noSession, true);
    // Forged cookie token gets no_session
    const forged = env.track(new Peer(env.url, 'dp_player=deadbeef', 'state'));
    await forged.connected;
    await new Promise((r) => setTimeout(r, 150));
    assert.equal(forged.noSession, true);

    // --- Room B: maximum 12 ---
    const tv2Res = await post(env.url, '/api/tv/room', { gameId: 'virus' });
    const tv2 = env.track(new Peer(env.url, tv2Res.cookie, 'tv:state'));
    await tv2.connected;
    const code2 = (await tv2.wait()).room.code;
    const p2 = [];
    for (let i = 0; i < 12; i++) {
      const j = await post(env.url, '/api/join', { code: code2, name: 'Q' + i });
      assert.equal(j.status, 200, `join ${i}: ${JSON.stringify(j.json)}`);
      p2.push(j);
    }
    const full = await post(env.url, '/api/join', { code: code2, name: 'Q12' });
    assert.equal(full.status, 409);
    assert.match(full.json.error, /full/i);
    // Leave from lobby works
    assert.equal((await post(env.url, '/api/leave', {}, p2[11].cookie)).status, 200);
    const afterLeave = await post(env.url, '/api/join', { code: code2, name: 'Q12' });
    assert.equal(afterLeave.status, 200, 'seat freed after leaving the lobby');
    // Invalid game id
    assert.equal((await post(env.url, '/api/tv/room', { gameId: 'nope' })).status, 400);
    // Unknown game state etc. are harmless
    assert.equal((await post(env.url, '/api/leave', {}, 'garbage=1')).status, 200);
  } finally {
    await env.close();
  }
});

// ---------------------------------------------------------------------------
// Test 3: 12-player game deals 5 citizens and finishes with a Terrorist win
// ---------------------------------------------------------------------------

test('12-player game: 5 ordinary citizens, officer must personally kill both Terrorists, Fanatic scores', async () => {
  const env = await startServer();
  try {
    const { tv, code, roster } = await setupRoom(env, 'virus', 12);
    const host = roster[0];
    assert.equal((await host.peer.ack('host', { type: 'start' })).ok, true);
    for (const r of roster) await r.peer.wait((s) => s.room.phase === 'dealing');
    for (const r of roster) {
      assert.equal((await r.peer.ack('draw')).ok, true);
      await r.peer.wait((s) => s.view?.drawn === true);
    }
    const state = env.srv.liveRooms.get(code).gameState;
    assert.deepEqual(state.roleTable, { terrorist: 2, citizen: 5, researcher: 2, journalist: 1, officer: 1, fanatic: 1 });
    assert.equal(byRole(state, 'citizen').length, 5);
    assert.equal(hold(env, code).antibody, true);

    assert.equal((await host.peer.ack('host', { type: 'begin' })).ok, true);
    const peers = {};
    for (const r of roster) {
      const st = await r.peer.wait((s) => s.view?.phase === 'playing');
      peers[st.room.you.id] = { peer: r.peer, name: r.name };
    }

    const T = byRole(state, 'terrorist');
    const officer = byRole(state, 'officer')[0];
    const fanatic = byRole(state, 'fanatic')[0];
    const officerPeer = peers[officer.id].peer;
    const tPeers = T.map((t) => peers[t.id].peer);
    const R = byRole(state, 'researcher');
    const guesserPeer = peers[R[0].id].peer;

    // Round 1: a Researcher seals a role guess on the first Terrorist (correct at game end).
    assert.equal((await guesserPeer.ack('action', { type: 'guess', targetId: T[0].id, role: 'terrorist' })).ok, true);
    assert.equal((await guesserPeer.ack('action', { type: 'guess', targetId: T[1].id, role: 'terrorist' })).ok, false, 'one guess per game');
    await guesserPeer.wait((s) => s.view.notices.some((n) => n.type === 'guess_submitted'));
    const gNotice = guesserPeer.last.view.notices.find((n) => n.type === 'guess_submitted');
    assert.equal(gNotice.targetId, T[0].id);
    assert.equal(gNotice.role, 'terrorist');
    assert.equal(guesserPeer.last.view.you.guessUsed, true);
    assert.equal(guesserPeer.last.view.you.guessAvailable, false);
    await new Promise((r) => setTimeout(r, 60));
    // The guessed player is not told; nothing appears in public/TV payloads while the game runs.
    assert.equal(JSON.stringify(tPeers[0].last.view).includes('guess_submitted'), false);
    assert.equal(tPeers[0].last.view.you.guessUsed, false);
    assert.equal(JSON.stringify(tv.last).includes('"guesses"'), false);
    assert.equal(JSON.stringify(tv.last).includes('guess_submitted'), false);
    // Validation: cannot guess yourself, a partner, an invalid character, or (later) a dead player.
    const citizenPlayer = byRole(state, 'citizen')[0];
    const citizenPeer = peers[citizenPlayer.id].peer;
    assert.equal((await citizenPeer.ack('action', { type: 'guess', targetId: citizenPlayer.id, role: 'citizen' })).ok, false, 'cannot guess self');
    assert.equal((await citizenPeer.ack('action', { type: 'guess', targetId: T[0].id, role: 'nonsense' })).ok, false, 'invalid character');
    assert.equal((await tPeers[0].ack('action', { type: 'guess', targetId: T[1].id, role: 'terrorist' })).ok, false, 'cannot guess partner');

    // Round 1: Officer shoots the Fanatic (any death counts for the Fanatic → 3 points)
    assert.equal((await officerPeer.ack('action', { type: 'shoot', targetId: fanatic.id })).ok, true);
    const tvDeath = await tv.wait((s) => s.view?.events?.some((e) => e.type === 'death'));
    const deadEv = tvDeath.view.events.find((e) => e.type === 'death');
    assert.equal(deadEv.deaths[0].role, 'fanatic');
    assert.equal(deadEv.deaths[0].number, fanatic.number);
    assert.equal(JSON.stringify(deadEv).includes('antibody'), false);
    // Fanatic's phone receives a death notice
    const fanPeer = peers[fanatic.id].peer;
    await fanPeer.wait((s) => s.view.notices.some((n) => n.type === 'you_died'));
    assert.equal(fanPeer.last.view.you.alive, false);
    assert.equal(fanPeer.last.view.you.canAct, false);
    // Dead players cannot act, and a dead player cannot be guessed
    assert.equal((await fanPeer.ack('action', { type: 'test' })).ok, false);
    assert.equal((await citizenPeer.ack('action', { type: 'guess', targetId: fanatic.id, role: 'fanatic' })).ok, false, 'dead target rejected');
    // Officer can only shoot once per round
    const someone = byRole(state, 'citizen').find((c) => c.alive && c.id !== hold(env, code).id);
    assert.equal((await officerPeer.ack('action', { type: 'shoot', targetId: someone.id })).ok, false);

    // Round 2: Officer kills first Terrorist
    assert.equal((await host.peer.ack('host', { type: 'endRound' })).ok, true);
    await tv.wait((s) => s.view?.round === 2);
    assert.equal((await officerPeer.ack('action', { type: 'shoot', targetId: T[0].id })).ok, true);
    const tvDeath2 = await tv.wait((s) => s.view.events.filter((e) => e.type === 'death').length >= 2);
    assert.equal(tvDeath2.view.phase, 'playing', 'game continues with one Terrorist alive');

    // Round 3: Officer kills second Terrorist → Citizens win with full Officer points (second kill by round 3 → 3)
    assert.equal((await host.peer.ack('host', { type: 'endRound' })).ok, true);
    await tv.wait((s) => s.view?.round === 3);
    assert.equal((await officerPeer.ack('action', { type: 'shoot', targetId: T[1].id })).ok, true);
    const tvEnd = await tv.wait((s) => s.view?.phase === 'ended');
    const result = tvEnd.view.result;
    assert.equal(result.winner, 'citizens');
    assert.equal(result.reason, 'terrorists_dead');
    // Officer: 3 for killing both Terrorists (second kill R3) + 3 Secret Keeper (never guessed) = 6
    assert.equal(result.points[officer.id], 6);
    // Fanatic: 3 for dying in round 1 + 3 Secret Keeper (never guessed) = 6
    assert.equal(result.points[fanatic.id], 6, 'Fanatic died in round 1 by any cause');
    // Sealed guess: R[0] correctly guessed T[0] as Terrorist
    assert.equal(result.guesses.length, 1);
    assert.equal(result.guesses[0].guesserId, R[0].id);
    assert.equal(result.guesses[0].targetId, T[0].id);
    assert.equal(result.guesses[0].correct, true);
    assert.equal(result.guesses[0].deltaGuesser, 2);
    assert.equal(result.guesses[0].deltaTarget, -1);
    // T[0] was guessed correctly: lost with team (0) − 1, and got no Secret Keeper bonus → −1
    assert.equal(result.points[T[0].id], -1);
    // T[1] was never guessed right → 0 + Secret Keeper 3 = 3
    assert.equal(result.points[T[1].id], 3);
    // Guesser: Citizens win 1 + correct guess 2 + Secret Keeper 3 = 6
    assert.equal(result.points[R[0].id], 6);
    assert.equal(result.points[R[1].id], 4, 'other Researcher: 1 + Secret Keeper 3');
    // Holder: citizens win 1 + survival 1 + Secret Keeper 3 = 5
    const h = hold(env, code);
    assert.equal(result.points[h.id], 5);
    assert.equal(result.secretBonus.minCorrectGuesses, 0);
    assert.equal(result.secretBonus.recipients.length, 11);
    assert.ok(!result.secretBonus.recipients.includes(T[0].id));
    assert.ok(result.secretBonus.recipients.includes(fanatic.id));
    // TV result payload includes the sealed guess and Secret Keeper summary for the reveal
    assert.equal(tvEnd.view.result.guesses[0].correct, true);
  } finally {
    await env.close();
  }
});

function hold(env, code) {
  return Object.values(env.srv.liveRooms.get(code).gameState.players).find((p) => p.antibody);
}
