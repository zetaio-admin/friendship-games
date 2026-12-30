import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

test('phone/tv/host/flashcards frontend modules have no undeclared variable bugs and display session.code on briefing', () => {
  const phoneSrc = fs.readFileSync(path.join(ROOT, 'public/js/phone.js'), 'utf8');
  assert.equal(/\bbriefingKey\b/.test(phoneSrc), false, 'phone.js must not reference undeclared briefingKey');
  assert.match(phoneSrc, /p\.session\?\.code \|\| code/, 'renderBriefing must display session.code, not ephemeral room.code');
  assert.match(phoneSrc, /switch-room-btn/, 'phone.js must offer a 1-tap room switch when scanning a different session QR');
  assert.match(phoneSrc, /params\.get\('code'\)/, 'phone.js must read ?code= from Slack/direct join links');
  assert.match(phoneSrc, /gr-spotlight-card/, 'lobby must render single tactile Game Spotlight card');
  assert.match(phoneSrc, /gr-open-library/, 'lobby must render scalable Game Library trigger for 40+ games');
  assert.match(phoneSrc, /gr-seats-toggle/, 'lobby must render live Green Room avatar presence cluster');
  assert.match(phoneSrc, /data-explore-game/, 'Spotlight and Library must open game flashcards via data-explore-game');
  assert.match(phoneSrc, /explore-toggle-rules/, 'Explore Games preview sheet must include Read all the rules button');
  assert.match(phoneSrc, /final-join-another-btn/, 'renderFinal must offer a Join another room button');
  assert.match(phoneSrc, /clearAuthToken\('player'\)/, 'leaveToLanding must clear stale sessionStorage player token');
});

test('phone session code stays stable across reloads and players can switch from lobby of Session A to Session B with same cookie', async () => {
  const store = new MemoryStore();
  const srv = createAppServer({ port: 0, quiet: true, store, disableLifecycleTimer: true });
  await new Promise((r) => srv.httpServer.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.httpServer.address().port}`;
  const sockets = [];

  try {
    const keyA = await srv.data.createKey({ label: 'Session A' });
    const keyB = await srv.data.createKey({ label: 'Session B' });

    const createA = await (
      await fetch(`${url}/api/host/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creationKey: keyA.id, hostName: 'HostA', sessionName: 'Room A' }),
      })
    ).json();
    const createB = await (
      await fetch(`${url}/api/host/create`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ creationKey: keyB.id, hostName: 'HostB', sessionName: 'Room B' }),
      })
    ).json();
    const codeA = createA.session.code;
    const codeB = createB.session.code;
    assert.notEqual(codeA, codeB);

    // Join Session A and capture dp_user cookie
    const joinA = await fetch(`${url}/api/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: codeA, name: 'Maya', winningPhrase: 'I always win' }),
    });
    assert.equal(joinA.status, 200);
    const cookie = (joinA.headers.getSetCookie?.() || [])
      .map((c) => c.split(';')[0])
      .filter(Boolean)
      .join('; ');
    assert.match(cookie, /dp_user=/);

    const connectAndReadState = () =>
      new Promise((resolve, reject) => {
        const s = ioClient(url, {
          transports: ['websocket'],
          reconnection: false,
          forceNew: true,
          auth: { role: 'player' },
          extraHeaders: { Cookie: cookie },
        });
        sockets.push(s);
        const timer = setTimeout(() => reject(new Error('timeout waiting for player:state')), 4000);
        s.on('player:state', (st) => {
          clearTimeout(timer);
          resolve(st);
        });
        s.on('connect_error', (err) => {
          clearTimeout(timer);
          reject(err);
        });
      });

    // Reloading 3 times in Session A always returns the exact same session.code
    for (let i = 0; i < 3; i++) {
      const st = await connectAndReadState();
      assert.equal(st.mode, 'waiting');
      assert.equal(st.session.code, codeA);
      assert.equal(st.you.name, 'Maya');
      assert.ok(Array.isArray(st.games) && st.games.length >= 8, 'waiting lobby must include full games lineup for Explore Games');
      assert.ok(st.games.every((g) => g.id && g.title && Number.isFinite(g.minPlayers)), 'each lobby game includes id, title, minPlayers');
    }

    // Switching from Session A lobby directly to Session B using the same dp_user cookie succeeds cleanly
    const joinB = await fetch(`${url}/api/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ code: codeB, name: 'Maya', winningPhrase: 'I always win' }),
    });
    assert.equal(joinB.status, 200);
    const joinBJson = await joinB.json();
    assert.equal(joinBJson.session.code, codeB);

    const stB = await connectAndReadState();
    assert.equal(stB.mode, 'waiting');
    assert.equal(stB.session.code, codeB);
    assert.equal(stB.you.name, 'Maya');

    // Finalize Session B and verify session:leave detaches player cleanly without erasing historical podium standings
    const sessB = await srv.data.getSessionByCode(codeB);
    sessB.finalizedAt = Date.now();
    await srv.data.saveSession(sessB);
    const sFinal = ioClient(url, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      auth: { role: 'player' },
      extraHeaders: { Cookie: cookie },
    });
    sockets.push(sFinal);
    const finalSt = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout waiting for final state')), 4000);
      sFinal.on('player:state', (st) => {
        clearTimeout(t);
        resolve(st);
      });
    });
    assert.equal(finalSt.mode, 'final');
    const leaveRes = await new Promise((resolve) => sFinal.emit('session:leave', resolve));
    assert.equal(leaveRes.ok, true);
    const sessBAfter = await srv.data.getSessionByCode(codeB);
    assert.equal(sessBAfter.members.length, 1, 'finalized podium keeps historical player entry');
    const userAfter = await srv.data.getUser(finalSt.you.id);
    assert.equal(userAfter.sessionId, null, 'player is cleanly detached to join a new room');
  } finally {
    for (const s of sockets) {
      try {
        s.disconnect();
      } catch {}
    }
    await srv.close();
  }
});
