import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import {
  encryptZoomAppContext,
  decryptZoomAppContext,
  zoomWebhookChallengeToken,
  verifyZoomWebhookSignature,
} from '../src/zoom.js';

async function startServer(envOverrides = {}, extraOpts = {}) {
  const store = new MemoryStore();
  const app = createAppServer({
    store,
    quiet: true,
    disableLifecycleTimer: true,
    env: {
      APP_ENV: 'staging',
      ZOOM_CLIENT_ID: 'zoom_test_client_id',
      ZOOM_CLIENT_SECRET: 'zoom_super_secret_key_123',
      ZOOM_WEBHOOK_SECRET_TOKEN: 'zoom_webhook_secret_456',
      ZOOM_VERIFY_TOKEN: 'ZOOM_VERIFY_ABC987',
      ...envOverrides,
    },
    ...extraOpts,
  });
  await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = app.httpServer.address();
  return {
    srv: app,
    base: `http://127.0.0.1:${port}`,
    close: () => app.close(),
  };
}

test('Zoom x-zoom-app-context AES-256-GCM encrypt/decrypt round-trip and tamper rejection', () => {
  const secret = 'test-zoom-client-secret';
  const payload = { uid: 'user-1', mid: 'meeting-uuid-xyz-999', typ: 'panel', ts: 1700000000000 };
  const enc = encryptZoomAppContext(payload, secret, 'zoom-aad');
  const dec = decryptZoomAppContext(enc, secret);
  assert.deepEqual(dec, payload);
  assert.equal(decryptZoomAppContext(enc, 'wrong-secret'), null);
  assert.equal(decryptZoomAppContext(enc.slice(0, -4) + 'AAAA', secret), null);
});

test('Zoom App Home URL (/embed/zoom) serves OWASP headers, CSP, and decrypted meeting context meta', async () => {
  const srv = await startServer();
  try {
    const ctxHeader = encryptZoomAppContext(
      { uid: 'u1', mid: 'MEET_UUID_123456', typ: 'inMeeting', ts: Date.now() },
      'zoom_super_secret_key_123',
    );
    const res = await fetch(`${srv.base}/embed/zoom`, {
      headers: { 'x-zoom-app-context': ctxHeader },
    });
    assert.equal(res.status, 200);
    assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
    assert.equal(res.headers.get('referrer-policy'), 'strict-origin-when-cross-origin');
    assert.match(res.headers.get('strict-transport-security') || '', /max-age=31536000/);
    const csp = res.headers.get('content-security-policy') || '';
    assert.match(csp, /https:\/\/appssdk\.zoom\.us/);
    assert.match(csp, /frame-ancestors[^;]*https:\/\/\*\.zoom\.us/);

    const html = await res.text();
    assert.match(html, /https:\/\/appssdk\.zoom\.us\/sdk\.min\.js/);
    const m = html.match(/<meta name="whisoo-zoom-ctx" content="([^"]+)"/);
    assert.ok(m, 'expected whisoo-zoom-ctx meta tag when x-zoom-app-context is valid');
    const decoded = JSON.parse(Buffer.from(m[1], 'base64').toString('utf8'));
    assert.equal(decoded.mid, 'MEET_UUID_123456');
    assert.equal(decoded.typ, 'inMeeting');

    const verify = await fetch(`${srv.base}/zoomverify/verifyzoom.html`);
    assert.equal(verify.status, 200);
    assert.equal(await verify.text(), 'ZOOM_VERIFY_ABC987');

    const docsRes = await fetch(`${srv.base}/docs/zoom`);
    assert.equal(docsRes.status, 200);
    const docsHtml = await docsRes.text();
    assert.match(docsHtml, /Adding Whisoo to Zoom/);
    assert.match(docsHtml, /Using Whisoo Inside a Zoom Meeting/);
    assert.match(docsHtml, /Removing Whisoo from Zoom/);

    const cfg = await (await fetch(`${srv.base}/api/embed/config`)).json();
    assert.equal(cfg.zoom.configured, true);
    assert.equal(cfg.zoom.clientId, 'zoom_test_client_id');
    assert.equal(cfg.zoom.webhookConfigured, true);
  } finally {
    await srv.close();
  }
});

test('Zoom webhook handles endpoint.url_validation, enforces HMAC + replay window, fails closed without secret, and calls Zoom Data Compliance API', async () => {
  const complianceCalls = [];
  const srv = await startServer(
    {},
    {
      fetchImpl: async (url, init) => {
        complianceCalls.push({ url, method: init?.method, headers: init?.headers, body: JSON.parse(init?.body || '{}') });
        return { ok: true, status: 200, text: async () => '' };
      },
    },
  );
  try {
    // 1. URL Validation challenge
    const valRes = await fetch(`${srv.base}/api/embed/zoom/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        event: 'endpoint.url_validation',
        payload: { plainToken: 'qgg8vlvZRS6UYooatFL8Aw' },
      }),
    });
    assert.equal(valRes.status, 200);
    const valJson = await valRes.json();
    assert.equal(valJson.plainToken, 'qgg8vlvZRS6UYooatFL8Aw');
    assert.equal(
      valJson.encryptedToken,
      zoomWebhookChallengeToken('qgg8vlvZRS6UYooatFL8Aw', 'zoom_webhook_secret_456'),
    );

    // 2. Unsigned app_deauthorized rejected
    const badRes = await fetch(`${srv.base}/api/embed/zoom/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'app_deauthorized', payload: { user_id: 'u1' } }),
    });
    assert.equal(badRes.status, 401);

    // 3. Stale timestamp (>5 min old) rejected for replay protection even with valid HMAC
    const payloadObj = {
      event: 'app_deauthorized',
      payload: {
        account_id: 'acct_1',
        user_id: 'u1',
        client_id: 'zoom_test_client_id',
        user_data_retention: false,
      },
    };
    const raw = JSON.stringify(payloadObj);
    const staleTs = String(Math.floor(Date.now() / 1000) - 600);
    const staleSig =
      'v0=' +
      crypto.createHmac('sha256', 'zoom_webhook_secret_456').update(`v0:${staleTs}:${raw}`).digest('hex');
    assert.equal(verifyZoomWebhookSignature(raw, staleTs, staleSig, 'zoom_webhook_secret_456'), false);
    const staleRes = await fetch(`${srv.base}/api/embed/zoom/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-zm-request-timestamp': staleTs,
        'x-zm-signature': staleSig,
      },
      body: raw,
    });
    assert.equal(staleRes.status, 401);

    // 4. Freshly signed app_deauthorized accepted AND triggers Zoom Data Compliance API callback
    const ts = String(Math.floor(Date.now() / 1000));
    const sig =
      'v0=' +
      crypto.createHmac('sha256', 'zoom_webhook_secret_456').update(`v0:${ts}:${raw}`).digest('hex');
    assert.equal(verifyZoomWebhookSignature(raw, ts, sig, 'zoom_webhook_secret_456'), true);
    const okRes = await fetch(`${srv.base}/api/embed/zoom/webhook`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-zm-request-timestamp': ts,
        'x-zm-signature': sig,
      },
      body: raw,
    });
    assert.equal(okRes.status, 200);
    const okJson = await okRes.json();
    assert.equal(okJson.ok, true);
    assert.equal(okJson.complianceSent, true);
    assert.equal(complianceCalls.length, 1);
    assert.equal(complianceCalls[0].url, 'https://api.zoom.us/oauth/data/compliance');
    assert.equal(complianceCalls[0].body.compliance_completed, true);
    assert.equal(complianceCalls[0].body.user_id, 'u1');
    assert.equal(complianceCalls[0].body.account_id, 'acct_1');
  } finally {
    await srv.close();
  }

  // 5. Fails closed (503) if ZOOM_WEBHOOK_SECRET_TOKEN is unset
  const noSecretSrv = await startServer({ ZOOM_WEBHOOK_SECRET_TOKEN: '' });
  try {
    const r = await fetch(`${noSecretSrv.base}/api/embed/zoom/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ event: 'app_deauthorized', payload: { user_id: 'u1' } }),
    });
    assert.equal(r.status, 503);
  } finally {
    await noSecretSrv.close();
  }
});

test('Zoom meeting-to-room binding requires host auth, returns active room for guests, and unbinds cleanly', async () => {
  const srv = await startServer();
  try {
    // Mint a host creation key directly and create a session via /api/host/create
    const key = await srv.srv.data.createKey({ label: 'Zoom QA', maxPlayers: 10 });
    const createRes = await fetch(`${srv.base}/api/host/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creationKey: key.id,
        hostName: 'ZoomHost',
        sessionName: 'Zoom Offsite',
      }),
    });
    const createJson = await createRes.json();
    assert.equal(createRes.status, 200);
    const hostToken = createJson.hostToken;
    const roomCode = createJson.session?.code;
    const tvToken = createJson.session?.tvToken;
    assert.ok(hostToken && roomCode && tvToken);

    const meetingUUID = 'zoom-meeting-uuid-00112233==';

    // Unauthenticated POST rejected
    const unauth = await fetch(`${srv.base}/api/embed/zoom/meeting-room`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meetingUUID, code: roomCode }),
    });
    assert.equal(unauth.status, 401);

    // Authenticated host binds meeting -> room
    const bindRes = await fetch(`${srv.base}/api/embed/zoom/meeting-room`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostToken}`,
      },
      body: JSON.stringify({ meetingUUID, code: roomCode, tvToken }),
    });
    assert.equal(bindRes.status, 200);
    assert.equal((await bindRes.json()).room.code, roomCode);

    // Guest looks up room by meetingUUID
    const lookupRes = await fetch(
      `${srv.base}/api/embed/zoom/meeting-room?meetingUUID=${encodeURIComponent(meetingUUID)}`,
    );
    const lookupJson = await lookupRes.json();
    assert.equal(lookupRes.status, 200);
    assert.equal(lookupJson.room.code, roomCode);
    assert.equal(lookupJson.room.tvToken, tvToken);
    assert.equal(lookupJson.room.sessionName, 'Zoom Offsite');

    // Host unbinds room
    const delRes = await fetch(
      `${srv.base}/api/embed/zoom/meeting-room?meetingUUID=${encodeURIComponent(meetingUUID)}`,
      {
        method: 'DELETE',
        headers: { Authorization: `Bearer ${hostToken}` },
      },
    );
    assert.equal(delRes.status, 200);

    const afterDel = await (
      await fetch(`${srv.base}/api/embed/zoom/meeting-room?meetingUUID=${encodeURIComponent(meetingUUID)}`)
    ).json();
    assert.equal(afterDel.room, null);
  } finally {
    await srv.close();
  }
});

test('Zoom OAuth redirect exchanges code and redirects to /embed/zoom?installed=1', async () => {
  const srv = await startServer(
    {},
    {
      fetchImpl: async (url) => {
        assert.equal(url, 'https://zoom.us/oauth/token');
        return {
          ok: true,
          status: 200,
          json: async () => ({ access_token: 'discarded', scope: 'zoomapp:inmeeting', expires_in: 3600 }),
        };
      },
    },
  );
  try {
    const res = await fetch(`${srv.base}/api/embed/zoom/oauth?code=sample_code_123`, {
      redirect: 'manual',
    });
    assert.equal(res.status, 302);
    assert.equal(res.headers.get('location'), '/embed/zoom?installed=1');
  } finally {
    await srv.close();
  }
});
