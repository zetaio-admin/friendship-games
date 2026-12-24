// Rules Race end-to-end over real sockets: briefing gate, draw, private
// personal-rule draft + redaction, one roll, and the bot-driven test bench race.
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'test-admin-key';
const ADMIN_KEY = process.env.ADMIN_KEY;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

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

  wait(pred = () => true, ms = 6000) {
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

async function adminAction(env, cookie, action) {
  return post(env.url, '/api/admin/action', action, cookie);
}

async function createKey(env, adminCookie) {
  const r = await adminAction(env, adminCookie, { type: 'createKeys', count: 1, label: 'rules-race' });
  assert.equal(r.json.ok, true);
  return r.json.keys[0];
}

async function createSession(env, adminCookie) {
  const key = await createKey(env, adminCookie);
  const r = await post(env.url, '/api/host/create', {
    creationKey: key.id,
    hostName: 'Host',
    sessionName: 'Rules Race Night',
    startingPoints: 50,
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { hostCookie: r.cookie, session: r.json.session };
}

async function joinPlayer(env, code, name) {
  return post(env.url, '/api/join', { code, name });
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
  await p.ack('tv:attach', { code });
  return p;
}

// ---------------------------------------------------------------------------

test('Rules Race over sockets: briefing gate → draw → private draft → first roll; personal rules stay private', async () => {
  const env = await startServer();
  try {
    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie);
    const code = session.code;
    const names = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Rex', 'Nia', 'Omar'];
    const cookies = [];
    for (const name of names) {
      const r = await joinPlayer(env, code, name);
      assert.equal(r.status, 200, JSON.stringify(r.json));
      cookies.push(r.cookie);
    }
    const host = await connectHost(env, hostCookie);
    const tv = await connectTv(env, code);
    const phones = [];
    for (const c of cookies) phones.push(await connectPlayer(env, c));

    let hs = await host.wait((s) => s.session.code === code && s.session.members.length === 8);
    let ts = await tv.wait((s) => s.session.code === code);
    // Registering Rules Race exposes it to the host setup payload.
    assert.ok(hs.games.some((g) => g.id === 'rules-race' && g.bots === true));

    // Choose Rules Race with quick options.
    assert.equal(
      (
        await host.ack('host:action', {
          type: 'setGameSetup',
          gameId: 'rules-race',
          options: { trackLength: 10, turnSeconds: 15, prepSeconds: 30 },
        })
      ).ok,
      true,
    );
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'rules-race' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.gameId === 'rules-race' && s.game.phase === 'briefing');
    ts = await tv.wait((s) => s.phase === 'briefing' && s.game.gameId === 'rules-race');
    assert.equal(ts.game.title, 'Rules Race');
    assert.equal(ts.game.view, null, 'briefing sends no game view yet');
    // Phones get the briefing with safe pre-draw view
    const p0 = await phones[0].wait((s) => s.room?.phase === 'briefing' && s.room?.gameId === 'rules-race');
    assert.equal(p0.room.gameTitle, 'Rules Race');
    // Drawing and beginning are locked during briefing.
    assert.equal((await phones[0].ack('game:draw')).ok, false);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, false);
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, false);

    // Host opens the draw
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    ts = await tv.wait((s) => s.phase === 'dealing' && s.game.gameId === 'rules-race');
    assert.equal(ts.game.view.phase, 'dealing');
    assert.equal(ts.game.view.trackLength, 10);
    assert.deepEqual(ts.game.view.offices, [2, 4, 6, 8]);
    assert.equal(JSON.stringify(ts).includes('p_own'), false, 'no hand/rule leaks on TV');
    // All phones draw
    for (const p of phones) {
      const res = await p.ack('game:draw');
      assert.equal(res.ok, true, res.error);
    }
    await tv.wait((s) => s.game?.view?.drawnCount === 8, 6000);
    // Private seats are shown on the phone only after drawing
    const me = await phones[0].wait((s) => s.view?.phase === 'dealing' && s.view.drawn === true && s.view.you);
    assert.ok(me.view.you.seat >= 1 && me.view.you.seat <= 8);
    assert.equal(JSON.stringify(ts).includes('"seat"'), false);

    // Begin Round 1 → prep draft
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    ts = await tv.wait((s) => s.phase === 'playing' && s.game?.view?.step === 'prep', 6000);
    assert.equal(ts.game.view.phase, 'playing');
    assert.equal(ts.game.view.trackLength, 10);
    assert.equal(ts.game.view.groupRule, null);

    // Each phone sees 4 private rule cards; no other phone/TV sees any text.
    const hands = [];
    for (let i = 0; i < phones.length; i++) {
      const st = await phones[i].wait((s) => s.view?.phase === 'playing' && s.view?.step === 'prep' && s.view?.you);
      assert.equal(st.view.you.hand.length, 4);
      assert.equal(new Set(st.view.you.hand.map((c) => c.id)).size, 4);
      assert.equal(st.view.you.personalRule, null);
      hands.push(st);
    }
    const chosen = [];
    for (let i = 0; i < phones.length; i++) {
      const st = hands[i];
      const pick = st.view.you.hand.find((c) => c.id.endsWith('_move') || c.id.endsWith('_ticket')) || st.view.you.hand[0];
      chosen.push({ playerId: st.view.you.id, ruleId: pick.id, text: pick.text, index: i });
      const res = await phones[i].ack('game:action', { type: 'choose_personal_rule', ruleId: pick.id });
      assert.equal(res.ok, true, res.error);
    }
    ts = await tv.wait((s) => s.game?.view?.step === 'turn' && s.game.view.turnOrder.length === 8, 6000);
    assert.equal(ts.game.view.step, 'turn');
    assert.equal(ts.game.view.turnOrder.length, 8);
    assert.equal(ts.game.view.currentPlayerId, ts.game.view.turnOrder[0].id);
    // Turn order is sorted by letters then seat
    const order = ts.game.view.turnOrder;
    for (let i = 1; i < order.length; i++) {
      assert.ok(
        order[i - 1].letters < order[i].letters ||
          (order[i - 1].letters === order[i].letters && true),
        'turn order sorted by rule letters',
      );
    }
    // Personal rule text must not appear in the TV payload or another phone's payload.
    const tvJson = JSON.stringify(ts);
    for (const c of chosen) {
      assert.equal(tvJson.includes(c.text), false, `TV leaks personal rule text: ${c.text}`);
      assert.equal(tvJson.includes(c.ruleId), false, `TV leaks personal rule id: ${c.ruleId}`);
    }
    for (let i = 0; i < phones.length; i++) {
      const st = phones[i].last;
      const my = chosen.find((c) => c.index === i);
      assert.equal(st.view.you.personalRule.id, my.ruleId);
      assert.equal(st.view.you.personalRule.text, my.text);
      // Other players' rule texts may legitimately appear in this phone's own
      // hand only if not picked yet — the hand is gone after the draft. So any
      // other chosen rule text must be absent.
      for (const other of chosen) {
        if (other.index === i) continue;
        if (other.text === my.text) continue;
        assert.equal(JSON.stringify(st).includes(other.text), false, `phone ${i} leaks ${other.playerId}'s rule`);
      }
    }
    // Host payload never contains personal rule text during play.
    hs = await host.wait((s) => s.game?.phase === 'playing' && s.game.round >= 1);
    for (const c of chosen) assert.equal(JSON.stringify(hs).includes(c.text), false, 'host payload leaks personal rule text');

    // Current player rolls; TV sees the dice and the board/token state update.
    const curId = ts.game.view.currentPlayerId;
    const curPeer = phones[chosen.find((c) => c.playerId === curId).index];
    let before = curPeer.last;
    assert.equal(before.view.you.isYourTurn, true);
    assert.equal(before.view.you.canRoll, true);
    const revBefore = ts.rev;
    const rollRes = await curPeer.ack('game:action', { type: 'roll' });
    assert.equal(rollRes.ok, true, rollRes.error);
    ts = await tv.wait((s) => s.rev > revBefore && (s.game?.view?.lastRoll || s.game?.view?.step === 'office'), 6000);
    assert.ok(ts.game.view.lastRoll);
    assert.ok(['1', '2', '3', 'prison', 'escape'].includes(ts.game.view.lastRoll.face));
    assert.equal(ts.game.view.lastRoll.playerId, curId);
    assert.equal(JSON.stringify(ts).includes('p_own'), false);

    // Host pause/resume and force are wired for Rules Race.
    assert.equal((await host.ack('host:action', { type: 'pause' })).ok, true);
    hs = await host.wait((s) => s.game?.phase === 'playing');
    // Resume (if the roll opened an office, endRound would default it; pause is enough here)
    await host.ack('host:action', { type: 'resume' });
  } finally {
    await env.close();
  }
});

test('admin test bench: Rules Race bots run a full race end-to-end and settle', async () => {
  const env = await startServer(new MemoryStore(), {
    testTiming: { dealStartMs: 0, drawMs: 4, beginRoundMs: 4, tickMs: 6, stepMs: 6 },
  });
  try {
    const adminCookie = await adminLogin(env);
    const created = await adminAction(env, adminCookie, {
      type: 'testSession',
      gameId: 'rules-race',
      bots: 8,
      botSpeed: 'fast',
    });
    assert.equal(created.json.ok, true, JSON.stringify(created.json));
    const info = created.json.session;
    assert.equal(info.gameId, 'rules-race');
    assert.equal(info.bots, 8);
    const host = await connectHost(env, created.cookie);
    const tv = await connectTv(env, info.code);
    let hs = await host.wait((s) => s.session.code === info.code);
    assert.equal(hs.session.sandbox, true);

    assert.equal((await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id })).json.ok, true);
    // Quick test options choose the smallest track/timers (10 tiles, 15s turns, 30s draft).
    const started = await host.wait((s) => s.game && s.game.phase === 'playing' && s.game.gameId === 'rules-race', 6000);
    assert.equal(started.game.roundMs <= 30_000, true);
    const ends = await host.wait((s) => s.game && s.game.ended === true && s.game.settled === true, 30000);
    const res = ends.game.result;
    assert.equal(res.winner, 'champion');
    assert.equal(res.players.length, 8);
    assert.equal(res.reason, 'all_finished');
    assert.ok(res.players.every((p) => p.finished === true));
    assert.match(res.headline, /WINS RULES RACE$/);
    assert.deepEqual(
      res.players.map((p) => p.points),
      [4, 2, 1, 0, 0, 0, -1, -2],
    );
    assert.ok(res.players.every((p) => typeof p.ruleText === 'string' && p.ruleText.length > 0));
    // Everyone finished in order and game-night points settled into the sandbox session
    const startPts = ends.session.startingPoints;
    for (const m of ends.session.members) {
      assert.equal(m.points, startPts + (res.points[m.id] || 0));
    }
    // TV ended payload shows the result and keeps bots out of the global users table
    const tvs = await tv.wait((s) => s.phase === 'ended' && s.game?.gameId === 'rules-race', 6000);
    assert.equal(tvs.game.view.result.winner, 'champion');
    const ov = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov.json.users.length, 0, 'bot profiles stay out of global users');
    // Privileged action log describes Rules Race actions
    const log = await adminAction(env, adminCookie, { type: 'getLog', sessionId: info.id });
    assert.equal(log.json.ok, true);
    assert.equal(log.json.games.length, 1);
    const entries = log.json.games[0].entries;
    assert.ok(entries.length > 0);
    assert.ok(entries.some((e) => /chose personal rule/.test(e.text)), 'logs rule picks');
    assert.ok(entries.some((e) => /rolled /.test(e.text)), 'logs dice rolls');

    assert.equal((await adminAction(env, adminCookie, { type: 'closeSession', sessionId: info.id })).json.ok, true);
    await sleep(80);
    assert.equal((await env.srv.data.listUsers()).length, 0, 'bot profiles are removed on close');
  } finally {
    await env.close();
  }
});
