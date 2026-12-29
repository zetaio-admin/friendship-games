// Equation High-Low end-to-end over real WebSockets + Admin Bot Test Bench.
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'test-admin-key';
const ADMIN_KEY = process.env.ADMIN_KEY;

async function startServer(store = new MemoryStore(), extra = {}) {
  const srv = createAppServer({ port: 0, quiet: true, store, ...extra });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const url = `http://127.0.0.1:${srv.httpServer.address().port}`;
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
        try { p.socket.disconnect(); } catch {}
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

  wait(pred = () => true, ms = 12000) {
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

test('Equation High-Low over sockets: bots play full multi-hand match with host Start Round gates and settle points', async () => {
  const env = await startServer(new MemoryStore(), {
    testTiming: { dealStartMs: 0, drawMs: 4, beginRoundMs: 4, tickMs: 8, stepMs: 8 },
  });
  try {
    const login = await post(env.url, '/api/admin/login', { key: ADMIN_KEY });
    assert.equal(login.status, 200);
    const adminCookie = login.cookie;

    const created = await post(
      env.url,
      '/api/admin/action',
      { type: 'testSession', gameId: 'equation-high-low', bots: 6, botSpeed: 'fast' },
      adminCookie,
    );
    assert.equal(created.json.ok, true, JSON.stringify(created.json));
    const info = created.json.session;
    assert.equal(info.gameId, 'equation-high-low');

    const host = env.track(new Peer(env.url, { cookie: created.cookie, role: 'host', events: ['host:state'] }));
    await host.connected;
    const tv = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
    await tv.connected;
    const sess = await env.srv.data.getSessionByCode(info.code);
    await tv.ack('tv:attach', { code: info.code, token: sess?.tvToken });

    await host.wait((s) => s.session.code === info.code);
    assert.equal(
      (await post(env.url, '/api/admin/action', { type: 'testStart', sessionId: info.id }, adminCookie)).json.ok,
      true,
    );

    // Drive intermediate hands via host testNextRound until game settles.
    let handsDriven = 0;
    let endedState = null;
    for (let guard = 0; guard < 20; guard++) {
      const st = await host.wait(
        (s) => s.game && (s.game.ended === true || s.game.awaitingNextRound === true),
        12000,
      );
      if (st.game.ended) {
        endedState = st;
        break;
      }
      assert.equal(st.game.awaitingNextRound, true);
      const nx = await post(env.url, '/api/admin/action', { type: 'testNextRound', sessionId: info.id }, adminCookie);
      assert.equal(nx.json.ok, true, nx.json.error);
      handsDriven += 1;
    }

    assert.ok(endedState, 'Equation High-Low match ended cleanly');
    assert.ok(handsDriven >= 1, 'at least one host-gated hand reveal occurred');
    const settled = await host.wait((s) => s.game && s.game.ended === true && s.game.settled === true, 8000);
    const res = settled.game.result;
    assert.equal(res.winner, 'champion');
    assert.equal(res.players.length, 6);
    assert.deepEqual(res.players.map((p) => p.points), [4, 2, 1, 0, -1, -2]);

    const tvs = await tv.wait((s) => s.phase === 'ended' && s.game?.gameId === 'equation-high-low', 6000);
    assert.equal(tvs.game.view.result.winner, 'champion');
  } finally {
    await env.close();
  }
});
