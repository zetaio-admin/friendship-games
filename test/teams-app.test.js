import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import { teamsMeetingKey, buildTeamsStageUrl } from '../src/teams.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

async function startServer(envOverrides = {}) {
  const store = new MemoryStore();
  const app = createAppServer({
    store,
    quiet: true,
    disableLifecycleTimer: true,
    env: {
      APP_ENV: 'staging',
      TEAMS_APP_ID: '8c4d9f10-7b2e-4c6a-9a14-3e5f8d2b1001',
      ...envOverrides,
    },
  });
  await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve));
  const { port } = app.httpServer.address();
  return {
    srv: app,
    base: `http://127.0.0.1:${port}`,
    close: () => app.close(),
  };
}

test('teamsMeetingKey hashes deterministically and rejects invalid inputs; buildTeamsStageUrl formats stage URL', () => {
  assert.equal(teamsMeetingKey(''), '');
  assert.equal(teamsMeetingKey('abc'), '');
  const k1 = teamsMeetingKey('19:meeting_ABCDEF123456@thread.v2');
  const k2 = teamsMeetingKey('19:meeting_ABCDEF123456@thread.v2');
  assert.equal(k1, k2);
  assert.match(k1, /^teams:meeting:[a-f0-9]{32}$/);
  assert.notEqual(k1, teamsMeetingKey('19:meeting_DIFFERENT999@thread.v2'));

  const u = buildTeamsStageUrl('https://staging.whisoo.com/', {
    code: 'abcd',
    tvToken: 'tok_123',
    meetingId: '19:meeting_XYZ@thread.v2',
  });
  assert.equal(u, 'https://staging.whisoo.com/embed/teams/stage?code=ABCD&token=tok_123&meetingId=19%3Ameeting_XYZ%40thread.v2');
  assert.equal(buildTeamsStageUrl('javascript:alert(1)', { code: 'ABCD' }), '');
});

test('Teams manifests (staging & prod) are valid v1.17 schemas with MeetingStage.Write.Chat permission', () => {
  for (const [name, host] of [
    ['manifest.staging.json', 'staging.whisoo.com'],
    ['manifest.prod.json', 'play.whisoo.com'],
  ]) {
    const raw = fs.readFileSync(path.join(ROOT, 'deploy/teams', name), 'utf8');
    const json = JSON.parse(raw);
    assert.equal(json.manifestVersion, '1.17');
    assert.ok(json.id && json.id.length >= 32);
    assert.equal(json.configurableTabs[0].configurationUrl, `https://${host}/embed/teams/config`);
    assert.ok(json.configurableTabs[0].context.includes('meetingSidePanel'));
    assert.ok(json.configurableTabs[0].context.includes('meetingStage'));
    assert.ok(json.validDomains.includes(host));
    assert.ok(
      json.authorization.permissions.resourceSpecific.some((p) => p.name === 'MeetingStage.Write.Chat'),
      `${name} must declare MeetingStage.Write.Chat`,
    );
  }
});

test('Teams entry pages (/embed/teams/config, sidepanel, stage) serve OWASP + Teams CSP headers', async () => {
  const srv = await startServer();
  try {
    const cfg = await fetch(`${srv.base}/api/embed/config`).then((r) => r.json());
    assert.equal(cfg.teams.configured, true);
    assert.equal(cfg.teams.appId, '8c4d9f10-7b2e-4c6a-9a14-3e5f8d2b1001');

    for (const [route, expectedText] of [
      ['/embed/teams/config', 'Add Whisoo to this meeting'],
      ['/embed/teams/sidepanel', 'Share TV to Meeting Stage'],
      ['/embed/teams/stage', 'WHISOO · MICROSOFT TEAMS STAGE'],
    ]) {
      const res = await fetch(`${srv.base}${route}`);
      assert.equal(res.status, 200, `${route} should return 200`);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      const csp = res.headers.get('content-security-policy') || '';
      assert.match(csp, /https:\/\/teams\.microsoft\.com/, `${route} CSP must allow teams.microsoft.com framing`);
      assert.match(csp, /https:\/\/\*\.cloud\.microsoft/, `${route} CSP must allow *.cloud.microsoft framing`);
      assert.match(csp, /https:\/\/res\.cdn\.office\.net/, `${route} CSP must allow Teams JS SDK`);
      const html = await res.text();
      assert.ok(html.includes(expectedText), `${route} HTML missing "${expectedText}"`);
    }
  } finally {
    await srv.close();
  }
});

test('Teams meeting-to-room binding requires host auth, auto-discovers room for guests, and unbinds cleanly', async () => {
  const srv = await startServer();
  try {
    const key = await srv.srv.data.createKey({ label: 'Teams QA', maxPlayers: 12 });
    const createRes = await fetch(`${srv.base}/api/host/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        creationKey: key.id,
        hostName: 'TeamsHost',
        sessionName: 'Teams Offsite',
      }),
    });
    const createJson = await createRes.json();
    assert.equal(createRes.status, 200);
    const hostToken = createJson.hostToken;
    const roomCode = createJson.session?.code;
    const tvToken = createJson.session?.tvToken;
    assert.ok(hostToken && roomCode && tvToken);

    const meetingId = '19:meeting_MDk4NzY1NDMyMQ==@thread.v2';

    // Unauthenticated POST rejected
    const unauth = await fetch(`${srv.base}/api/embed/teams/meeting-room`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ meetingId, code: roomCode }),
    });
    assert.equal(unauth.status, 401);

    // Authenticated host binds meeting -> room
    const bindRes = await fetch(`${srv.base}/api/embed/teams/meeting-room`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        Authorization: `Bearer ${hostToken}`,
      },
      body: JSON.stringify({ meetingId, code: roomCode, tvToken }),
    });
    assert.equal(bindRes.status, 200);

    // Guest in same Teams meeting auto-discovers active room
    const lookupRes = await fetch(`${srv.base}/api/embed/teams/meeting-room?meetingId=${encodeURIComponent(meetingId)}`);
    assert.equal(lookupRes.status, 200);
    const lookupJson = await lookupRes.json();
    assert.equal(lookupJson.room?.code, roomCode);
    assert.equal(lookupJson.room?.tvToken, tvToken);
    assert.equal(lookupJson.room?.sessionName, 'Teams Offsite');

    // Host unbinds cleanly
    const delRes = await fetch(`${srv.base}/api/embed/teams/meeting-room?meetingId=${encodeURIComponent(meetingId)}`, {
      method: 'DELETE',
      headers: { Authorization: `Bearer ${hostToken}` },
    });
    assert.equal(delRes.status, 200);

    const afterDel = await fetch(`${srv.base}/api/embed/teams/meeting-room?meetingId=${encodeURIComponent(meetingId)}`).then((r) => r.json());
    assert.equal(afterDel.room, null);
  } finally {
    await srv.close();
  }
});
