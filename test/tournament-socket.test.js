// End-to-end Tournament / Heat Batch tests over real Socket.IO connections:
// verifies that 12 players split into Semifinals (2×6) -> Grand Final, non-playing
// phones explicitly receive waiting/up_next/qualified/eliminated status, TV receives
// tournament bracket metadata, and Host advances cleanly through every heat to Champion.
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'tourn-socket-admin';
const ADMIN_KEY = process.env.ADMIN_KEY;

async function startServer() {
  const store = new MemoryStore();
  const srv = createAppServer({ port: 0, quiet: true, disableLifecycleTimer: true, store });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = srv.httpServer.address();
  const url = `http://127.0.0.1:${port}`;
  const sockets = [];
  return {
    srv,
    url,
    track(s) {
      sockets.push(s);
      return s;
    },
    async close() {
      for (const s of sockets) {
        try {
          s.disconnect();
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

async function post(url, p, body, cookie = '') {
  const res = await fetch(url + p, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body ?? {}),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, cookie: cookieFromResponse(res, cookie) };
}

function connectSocket(env, { role, cookie = '', event }) {
  return new Promise((resolve, reject) => {
    const socket = ioClient(env.url, {
      path: '/socket.io',
      transports: ['websocket'],
      auth: { role },
      extraHeaders: cookie ? { Cookie: cookie } : undefined,
    });
    env.track(socket);
    const holder = { socket, state: null, waiters: [] };
    socket.on(event, (p) => {
      holder.state = p;
      const ws = holder.waiters.splice(0);
      for (const w of ws) w(p);
    });
    holder.waitFor = (pred, timeoutMs = 6000) =>
      new Promise((res, rej) => {
        if (holder.state && pred(holder.state)) return res(holder.state);
        const timer = setTimeout(() => rej(new Error('Timed out waiting for socket state')), timeoutMs);
        const check = (p) => {
          if (pred(p)) {
            clearTimeout(timer);
            res(p);
          } else {
            holder.waiters.push(check);
          }
        };
        holder.waiters.push(check);
      });
    holder.emitAck = (ev, payload) =>
      new Promise((res) => {
        if (payload === undefined) socket.emit(ev, (ack) => res(ack));
        else socket.emit(ev, payload, (ack) => res(ack));
      });
    socket.once('connect', () => resolve(holder));
    socket.once('connect_error', reject);
  });
}

test('12-player Remove One tournament runs Semifinals (2×6) → Grand Final with waiting/qualified/eliminated phone statuses', async () => {
  const env = await startServer();
  try {
    // 1) Admin mints a key & host creates a 12-player session
    const adm = await post(env.url, '/api/admin/login', { key: ADMIN_KEY });
    assert.equal(adm.status, 200);
    const mk = await post(env.url, '/api/admin/action', { type: 'createKeys', count: 1, label: 'Tourn' }, adm.cookie);
    const keyId = mk.json.keys[0].id;

    const created = await post(env.url, '/api/host/create', { creationKey: keyId, hostName: 'Host', sessionName: 'Big Night' });
    assert.equal(created.status, 200);
    const { code, tvToken } = created.json.session;

    const host = await connectSocket(env, { role: 'host', cookie: created.cookie, event: 'host:state' });
    await host.waitFor((s) => s.session?.code === code);

    const tv = await connectSocket(env, { role: 'tv', event: 'tv:state' });
    const tvAttach = await tv.emitAck('tv:attach', { code, token: tvToken });
    assert.equal(tvAttach.ok, true);
    await tv.waitFor((s) => s.phase === 'waiting');

    // 2) 12 players join via HTTP & connect sockets
    const players = [];
    for (let i = 1; i <= 12; i++) {
      const jr = await post(env.url, '/api/join', {
        code,
        name: `P${String(i).padStart(2, '0')}`,
        winningPhrase: `Phrase ${i}`,
      });
      assert.equal(jr.status, 200);
      const p = await connectSocket(env, { role: 'player', cookie: jr.cookie, event: 'player:state' });
      const st = await p.waitFor((s) => s.mode === 'waiting');
      players.push({ id: st.you.id, name: st.you.name, sock: p });
    }
    const byId = new Map(players.map((p) => [p.id, p]));

    // Configure quick 1-cycle Remove One
    await host.emitAck('host:action', { type: 'setGameSetup', gameId: 'remove-one', options: { cycles: 1 } });

    // 3) Host starts Tournament Mode!
    const startRes = await host.emitAck('host:action', { type: 'startGame', gameId: 'remove-one', tournamentMode: true });
    assert.equal(startRes.ok, true);

    const hState1 = await host.waitFor((s) => s.session.tournament?.status === 'active' && s.game?.phase === 'briefing');
    assert.equal(hState1.session.tournament.stageLabel, 'Semifinals');
    assert.equal(hState1.session.tournament.heatTotal, 2);
    assert.equal(hState1.session.tournament.heatNumber, 1);

    // TV receives tournament chyron metadata
    const tv1 = await tv.waitFor((s) => s.tournament?.heatNumber === 1 && s.phase === 'briefing');
    assert.equal(tv1.tournament.stageLabel, 'Semifinals');

    // Verify Heat 1 players are in briefing while Heat 2 players are spectators with `up_next` status!
    const heat1Ids = new Set(hState1.session.tournament.activeHeat.playerIds);
    assert.equal(heat1Ids.size, 6);
    for (const pl of players) {
      if (heat1Ids.has(pl.id)) {
        const ps = await pl.sock.waitFor((s) => s.mode === 'game' && s.room?.phase === 'briefing');
        assert.equal(ps.tournamentYou.status, 'playing');
      } else {
        const ps = await pl.sock.waitFor((s) => s.mode === 'spectator' && s.tournamentYou?.status === 'up_next');
        assert.equal(ps.tournamentYou.heatLabel, 'Heat 2');
        assert.equal(ps.game.players.length, 6);
      }
    }

    // Helper to fast-play a Remove One heat to completion via host force actions
    async function finishCurrentHeat() {
      await host.emitAck('host:action', { type: 'startDealing' });
      await host.emitAck('host:action', { type: 'revealAll' });
      await host.emitAck('host:action', { type: 'beginRound1' });
      for (let safety = 0; safety < 40; safety++) {
        const cur = host.state;
        if (cur.game?.ended) return cur;
        if (cur.game?.awaitingNextRound) {
          await host.emitAck('host:action', { type: 'startRound' });
        } else {
          await host.emitAck('host:action', { type: 'endRound' });
        }
        await host.waitFor((s) => s.game?.ended || s.game?.version !== cur.game?.version);
      }
      throw new Error('Heat did not finish in time');
    }

    // 4) Finish Heat 1 -> Heat 1 qualifiers marked `qualified`, losers marked `eliminated`
    const afterHeat1 = await finishCurrentHeat();
    assert.equal(afterHeat1.session.tournament.canAdvance, true);
    const heat1AdvIds = afterHeat1.session.tournament.stages[0].heats[0].advancingIds;
    const heat1ElimIds = afterHeat1.session.tournament.stages[0].heats[0].eliminatedIds;
    assert.equal(heat1AdvIds.length, 3);
    assert.equal(heat1ElimIds.length, 3);

    // 5) Host starts Heat 2 -> Heat 1 qualifiers see `qualified`, Heat 1 losers see `eliminated`, Heat 2 plays!
    const next2 = await host.emitAck('host:action', { type: 'startNextHeat' });
    assert.equal(next2.ok, true);
    await host.waitFor((s) => s.session.tournament.heatNumber === 2 && s.game?.phase === 'briefing');

    const qualP = byId.get(heat1AdvIds[0]);
    const qualState = await qualP.sock.waitFor((s) => s.mode === 'spectator' && s.tournamentYou?.status === 'qualified');
    assert.equal(qualState.tournamentYou.nextStageLabel, 'Grand Final');

    const elimP = byId.get(heat1ElimIds[0]);
    const elimState = await elimP.sock.waitFor((s) => s.mode === 'spectator' && s.tournamentYou?.status === 'eliminated');
    assert.equal(elimState.tournamentYou.stageLabel, 'Semifinals');

    // 6) Finish Heat 2 -> Host launches Grand Final (6 finalists)!
    await finishCurrentHeat();
    const startFinal = await host.emitAck('host:action', { type: 'startNextHeat' });
    assert.equal(startFinal.ok, true);
    const finalHost = await host.waitFor((s) => s.session.tournament.stageLabel === 'Grand Final' && s.game?.phase === 'briefing');
    assert.equal(finalHost.session.tournament.activeHeat.playerIds.length, 6);

    // 7) Finish Grand Final -> Champion crowned!
    const completed = await finishCurrentHeat();
    assert.equal(completed.session.tournament.status, 'completed');
    assert.ok(completed.session.tournament.championIds.length >= 1);

    const champId = completed.session.tournament.championIds[0];
    const champState = await byId.get(champId).sock.waitFor((s) => s.tournamentYou?.status === 'champion');
    assert.equal(champState.tournamentYou.rank, 1);
  } finally {
    await env.close();
  }
});

test('12-player Russian Roulette tournament runs Semifinals (2×6, 2 live bullets each = 33%) → Grand Final over sockets', async () => {
  const env = await startServer();
  try {
    const adm = await post(env.url, '/api/admin/login', { key: ADMIN_KEY });
    const mk = await post(env.url, '/api/admin/action', { type: 'createKeys', count: 1, label: 'RR Tourn' }, adm.cookie);
    const created = await post(env.url, '/api/host/create', {
      creationKey: mk.json.keys[0].id,
      hostName: 'Host',
      sessionName: 'Roulette Cup',
    });
    const { code, tvToken } = created.json.session;

    const host = await connectSocket(env, { role: 'host', cookie: created.cookie, event: 'host:state' });
    await host.waitFor((s) => s.session?.code === code);
    const tv = await connectSocket(env, { role: 'tv', event: 'tv:state' });
    await tv.emitAck('tv:attach', { code, token: tvToken });

    const players = [];
    for (let i = 1; i <= 12; i++) {
      const jr = await post(env.url, '/api/join', { code, name: `R${i}`, winningPhrase: `Win ${i}` });
      const p = await connectSocket(env, { role: 'player', cookie: jr.cookie, event: 'player:state' });
      const st = await p.waitFor((s) => s.mode === 'waiting');
      players.push({ id: st.you.id, sock: p });
    }

    const startRes = await host.emitAck('host:action', {
      type: 'startGame',
      gameId: 'russian-roulette',
      tournamentMode: true,
    });
    assert.equal(startRes.ok, true);

    const h1 = await host.waitFor((s) => s.game?.gameId === 'russian-roulette' && s.session.tournament?.heatNumber === 1);
    assert.equal(h1.session.tournament.stageLabel, 'Semifinals');
    assert.equal(h1.session.tournament.activeHeat.playerIds.length, 6);

    async function runRouletteHeatToEnd() {
      await host.emitAck('host:action', { type: 'startDealing' });
      await host.emitAck('host:action', { type: 'revealAll' });
      await host.emitAck('host:action', { type: 'beginRound1' });
      const tvLive = await tv.waitFor((s) => s.game?.view?.cylinder?.total === 6);
      assert.equal(tvLive.game.view.cylinder.bulletsLoaded, 2, '6-player heat loads 2 live bullets (~33%)');

      for (let safety = 0; safety < 100; safety++) {
        const cur = host.state;
        if (cur.game?.ended) return cur;
        if (cur.game?.awaitingNextRound) {
          await host.emitAck('host:action', { type: 'startRound' });
        } else {
          await host.emitAck('host:action', { type: 'endRound' });
        }
        await host.waitFor((s) => s.game?.ended || s.game?.version !== cur.game?.version);
      }
      throw new Error('Russian Roulette heat did not finish');
    }

    // Play Heat 1 -> Heat 2 -> Grand Final
    await runRouletteHeatToEnd();
    assert.equal((await host.emitAck('host:action', { type: 'startNextHeat' })).ok, true);
    await host.waitFor((s) => s.session.tournament.heatNumber === 2 && s.game?.phase === 'briefing');
    await runRouletteHeatToEnd();

    assert.equal((await host.emitAck('host:action', { type: 'startNextHeat' })).ok, true);
    const fin = await host.waitFor((s) => s.session.tournament.stageLabel === 'Grand Final' && s.game?.phase === 'briefing');
    assert.equal(fin.session.tournament.activeHeat.playerIds.length, 6);
    const done = await runRouletteHeatToEnd();
    assert.equal(done.session.tournament.status, 'completed');
    assert.equal(done.session.tournament.championIds.length, 1);
  } finally {
    await env.close();
  }
});
