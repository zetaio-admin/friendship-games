import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

async function startEnv() {
  const prevAdmin = process.env.ADMIN_KEY;
  process.env.ADMIN_KEY = 'embed-test-admin';
  const srv = createAppServer({ store: new MemoryStore(), quiet: true, disableLifecycleTimer: true });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const port = srv.httpServer.address().port;
  const url = `http://127.0.0.1:${port}`;
  return {
    srv,
    url,
    async close() {
      await srv.close();
      if (prevAdmin === undefined) delete process.env.ADMIN_KEY;
      else process.env.ADMIN_KEY = prevAdmin;
    },
  };
}

function waitForEvent(socket, event, timeoutMs = 4000) {
  return new Promise((resolve, reject) => {
    const t = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeoutMs);
    socket.once(event, (payload) => {
      clearTimeout(t);
      resolve(payload);
    });
  });
}

test('Phase 0 OWASP & CSP headers: meeting origins allowed on app routes, strictly none on admin', async () => {
  const env = await startEnv();
  try {
    for (const route of ['/', '/tv', '/play', '/host']) {
      const res = await fetch(`${env.url}${route}`);
      assert.equal(res.status, 200, `expected 200 on ${route}`);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
      assert.match(res.headers.get('strict-transport-security') || '', /max-age=31536000/);
      const csp = res.headers.get('content-security-policy') || '';
      assert.match(csp, /frame-ancestors 'self' https:\/\/meet\.google\.com/);
      assert.match(csp, /https:\/\/\*\.zoom\.us/);
      assert.match(csp, /https:\/\/teams\.microsoft\.com/);
    }

    const adminRes = await fetch(`${env.url}/admin`);
    assert.equal(adminRes.status, 200);
    const adminCsp = adminRes.headers.get('content-security-policy') || '';
    assert.match(adminCsp, /frame-ancestors 'none'/);
  } finally {
    await env.close();
  }
});

test('Phase 0 iframe-safe cookie-less Bearer + Socket auth works end-to-end for Host and Player', async () => {
  const env = await startEnv();
  const sockets = [];
  try {
    // 1. Mint a host creation key directly in store
    const key = await env.srv.data.createKey({ label: 'Meet Embed Test' });

    // 2. Host creates a session WITHOUT sending or storing any cookies
    const createRes = await fetch(`${env.url}/api/host/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creationKey: key.id,
        hostName: 'Alex',
        sessionName: 'Meet Pilot',
        hostPin: '2468',
      }),
    });
    assert.equal(createRes.status, 200);
    const createJson = await createRes.json();
    assert.equal(createJson.ok, true);
    assert.ok(createJson.hostToken, 'host/create must return hostToken for iframe auth');
    const { hostToken, session } = createJson;

    // 3. Host fetches /api/host/state using ONLY Authorization: Bearer (zero Cookie header)
    const stateRes = await fetch(`${env.url}/api/host/state`, {
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    assert.equal(stateRes.status, 200);
    const stateJson = await stateRes.json();
    assert.equal(stateJson.ok, true);
    assert.equal(stateJson.session.code, session.code);

    // 4. Host connects over Socket.IO with ONLY auth.token (zero cookies)
    const hostSock = ioClient(env.url, {
      transports: ['websocket'],
      auth: { role: 'host', token: hostToken },
    });
    sockets.push(hostSock);
    const hostState = await waitForEvent(hostSock, 'host:state');
    assert.equal(hostState.session.code, session.code);

    // 5. Host recovery also returns hostToken for iframe clients
    const recRes = await fetch(`${env.url}/api/host/recover`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code: session.code, pin: '2468' }),
    });
    assert.equal(recRes.status, 200);
    const recJson = await recRes.json();
    assert.equal(recJson.hostToken, hostToken);

    // 6. Player joins WITHOUT cookies -> receives playerToken
    const joinRes = await fetch(`${env.url}/api/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        code: session.code,
        name: 'Maya',
        winningPhrase: 'Meet room champ!',
      }),
    });
    assert.equal(joinRes.status, 200);
    const joinJson = await joinRes.json();
    assert.equal(joinJson.ok, true);
    assert.ok(joinJson.playerToken, 'join must return playerToken for iframe auth');
    const { playerToken } = joinJson;

    // 7. Player connects over Socket.IO with ONLY auth.token (zero cookies)
    const playerSock = ioClient(env.url, {
      transports: ['websocket'],
      auth: { role: 'player', token: playerToken },
    });
    sockets.push(playerSock);
    const pState = await waitForEvent(playerSock, 'player:state');
    assert.equal(pState.mode, 'waiting');
    assert.equal(pState.you.name, 'Maya');
    assert.equal(pState.session.code, session.code);

    // 8. Resuming via POST /api/join with Authorization: Bearer preserves the same player
    const resumeRes = await fetch(`${env.url}/api/join`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${playerToken}`,
      },
      body: JSON.stringify({
        code: session.code,
        name: 'Maya',
        winningPhrase: 'Updated phrase!',
      }),
    });
    assert.equal(resumeRes.status, 200);
    const resumeJson = await resumeRes.json();
    assert.equal(resumeJson.resumed, true);
    assert.equal(resumeJson.playerToken, playerToken);
  } finally {
    for (const s of sockets) s.close();
    await env.close();
  }
});
