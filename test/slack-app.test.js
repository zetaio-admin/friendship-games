import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import { verifySlackSignature, parseSlashCommand } from '../src/slack.js';

const SIGNING_SECRET = 'slack-test-signing-secret-xyz';
const CLIENT_ID = '123456.789012';
const CLIENT_SECRET = 'slack-client-secret-abc';

function signSlack(rawBody, ts, secret = SIGNING_SECRET) {
  return `v0=${crypto.createHmac('sha256', secret).update(`v0:${ts}:${rawBody}`).digest('hex')}`;
}

async function startTestServer(extraEnv = {}, fetchImpl) {
  const srv = createAppServer({
    store: new MemoryStore(),
    quiet: true,
    disableLifecycleTimer: true,
    fetchImpl,
    env: {
      APP_ENV: 'staging',
      ADMIN_KEY: 'test-admin',
      PUBLIC_URL: 'https://staging.whisoo.com',
      MARKETING_URL: 'https://whisoo.com',
      SLACK_SIGNING_SECRET: SIGNING_SECRET,
      SLACK_CLIENT_ID: CLIENT_ID,
      SLACK_CLIENT_SECRET: CLIENT_SECRET,
      ...extraEnv,
    },
  });
  await new Promise((r) => srv.httpServer.listen(0, '127.0.0.1', r));
  const { port } = srv.httpServer.address();
  return {
    srv,
    url: `http://127.0.0.1:${port}`,
    close: () => srv.close(),
  };
}

test('verifySlackSignature enforces valid HMAC and ±5-minute replay window', () => {
  const now = 1700000000;
  const body = 'command=%2Fwhisoo&text=games';
  const goodSig = signSlack(body, now);

  assert.equal(verifySlackSignature(body, String(now), goodSig, SIGNING_SECRET, { nowSec: now }), true);
  assert.equal(verifySlackSignature(body + 'x', String(now), goodSig, SIGNING_SECRET, { nowSec: now }), false);
  assert.equal(verifySlackSignature(body, String(now), goodSig, 'wrong-secret', { nowSec: now }), false);
  // Stale timestamp (> 300s skew) rejected
  const staleTs = now - 360;
  const staleSig = signSlack(body, staleTs);
  assert.equal(verifySlackSignature(body, String(staleTs), staleSig, SIGNING_SECRET, { nowSec: now }), false);
});

test('parseSlashCommand resolves launcher, games, and room codes (including Slack bold/backticks/URLs)', () => {
  assert.deepEqual(parseSlashCommand(''), { intent: 'launcher' });
  assert.deepEqual(parseSlashCommand('help'), { intent: 'launcher' });
  assert.deepEqual(parseSlashCommand('games'), { intent: 'games' });
  assert.deepEqual(parseSlashCommand('abcd'), { intent: 'room', code: 'ABCD' });
  assert.deepEqual(parseSlashCommand('*GPMU*'), { intent: 'room', code: 'GPMU' });
  assert.deepEqual(parseSlashCommand('`gpmu`'), { intent: 'room', code: 'GPMU' });
  assert.deepEqual(parseSlashCommand('join *xy78*'), { intent: 'room', code: 'XY78' });
  assert.deepEqual(parseSlashCommand('room: #GPMU'), { intent: 'room', code: 'GPMU' });
  assert.deepEqual(parseSlashCommand('<https://staging.whisoo.com/play?code=GPMU>'), { intent: 'room', code: 'GPMU' });
  assert.equal(parseSlashCommand('something random').intent, 'launcher');
});

test('Slack /whisoo slash command fails closed without secret and enforces signatures', async () => {
  const unconfigured = await startTestServer({ SLACK_SIGNING_SECRET: '' });
  try {
    const r = await fetch(`${unconfigured.url}/api/embed/slack/command`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: 'command=%2Fwhisoo&text=',
    });
    assert.equal(r.status, 503);
  } finally {
    await unconfigured.close();
  }

  const env = await startTestServer();
  try {
    const cfg = await fetch(`${env.url}/api/embed/config`).then((r) => r.json());
    assert.equal(cfg.slack.configured, true);
    assert.equal(cfg.slack.oauthConfigured, true);

    // Invalid signature rejected with 401
    const nowSec = Math.floor(Date.now() / 1000);
    const bad = await fetch(`${env.url}/api/embed/slack/command`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/x-www-form-urlencoded',
        'x-slack-request-timestamp': String(nowSec),
        'x-slack-signature': 'v0=0000000000000000000000000000000000000000000000000000000000000000',
      },
      body: 'command=%2Fwhisoo&text=',
    });
    assert.equal(bad.status, 401);
  } finally {
    await env.close();
  }
});

test('Slack /whisoo returns staging launcher, 8-game catalog, live in-channel room card, and refreshes safely', async () => {
  const hookPosts = [];
  const mockFetch = async (url, init) => {
    hookPosts.push({ url, body: init?.body });
    return { ok: true, status: 200, json: async () => ({ ok: true }) };
  };

  const env = await startTestServer({}, mockFetch);
  try {
    async function postSlack(endpoint, rawBody) {
      const ts = String(Math.floor(Date.now() / 1000));
      const res = await fetch(`${env.url}${endpoint}`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/x-www-form-urlencoded',
          'x-slack-request-timestamp': ts,
          'x-slack-signature': signSlack(rawBody, ts),
        },
        body: rawBody,
      });
      return { status: res.status, json: await res.json() };
    }

    // 1. `/whisoo` -> ephemeral launcher (staging omits Free Host Pass button)
    const launch = await postSlack('/api/embed/slack/command', 'command=%2Fwhisoo&text=');
    assert.equal(launch.status, 200);
    assert.equal(launch.json.response_type, 'ephemeral');
    const launchJson = JSON.stringify(launch.json);
    assert.match(launchJson, /Staging/);
    assert.match(launchJson, /staging\.whisoo\.com\/host/);
    assert.doesNotMatch(launchJson, /Get Free Host Pass/);

    // 2. `/whisoo games` -> ephemeral catalog listing all 8 games
    const games = await postSlack('/api/embed/slack/command', 'command=%2Fwhisoo&text=games');
    assert.equal(games.status, 200);
    assert.equal(games.json.response_type, 'ephemeral');
    const gamesJson = JSON.stringify(games.json);
    assert.match(gamesJson, /Russian Roulette/);
    assert.match(gamesJson, /Equation High-Low/);
    assert.match(gamesJson, /8 Games/);

    // 3. `/whisoo ZZZZ` -> ephemeral not-found card
    const missing = await postSlack('/api/embed/slack/command', 'command=%2Fwhisoo&text=ZZZZ');
    assert.equal(missing.status, 200);
    assert.equal(missing.json.response_type, 'ephemeral');
    assert.match(JSON.stringify(missing.json), /ZZZZ/);

    // 4. Create a real live session on staging and share `/whisoo <CODE>` in channel!
    const key = await env.srv.data.createKey({ label: 'Slack Test', maxPlayers: 12 });
    const created = await fetch(`${env.url}/api/host/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ creationKey: key.id, sessionName: 'Friday Team Social', hostName: 'Alex' }),
    }).then((r) => r.json());
    const code = created.session.code;

    // Join 1 player so member count shows 1
    await fetch(`${env.url}/api/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name: 'Maya', winningPhrase: 'Let us go!' }),
    });

    const invite = await postSlack('/api/embed/slack/command', `command=%2Fwhisoo&text=${encodeURIComponent(code)}`);
    assert.equal(invite.status, 200);
    assert.equal(invite.json.response_type, 'in_channel');
    const inviteStr = JSON.stringify(invite.json);
    assert.match(inviteStr, new RegExp(code));
    assert.match(inviteStr, /Friday Team Social/);
    assert.match(inviteStr, /1 \/ 12/);
    assert.match(inviteStr, /staging\.whisoo\.com\/play\?code=/);

    // 5. Interactive Refresh button posts back to hooks.slack.com (and blocks non-Slack SSRF URLs!)
    const goodPayload = JSON.stringify({
      type: 'block_actions',
      response_url: 'https://hooks.slack.com/actions/T123/456/abc',
      actions: [{ action_id: 'whisoo_refresh_room', value: code }],
    });
    const refreshed = await postSlack('/api/embed/slack/interactions', `payload=${encodeURIComponent(goodPayload)}`);
    assert.equal(refreshed.status, 200);
    assert.equal(refreshed.json.updatedViaHook, true);
    assert.equal(hookPosts.length, 1);
    assert.equal(hookPosts[0].url, 'https://hooks.slack.com/actions/T123/456/abc');
    assert.equal(JSON.parse(hookPosts[0].body).replace_original, true);

    const ssrfPayload = JSON.stringify({
      type: 'block_actions',
      response_url: 'https://evil.example.com/steal',
      actions: [{ action_id: 'whisoo_refresh_room', value: code }],
    });
    const blocked = await postSlack('/api/embed/slack/interactions', `payload=${encodeURIComponent(ssrfPayload)}`);
    assert.equal(blocked.status, 200);
    assert.equal(blocked.json.updatedViaHook, false);
    assert.equal(hookPosts.length, 1, 'must never POST to non-hooks.slack.com URL');
  } finally {
    await env.close();
  }
});

test('Slack OAuth callback exchanges code, discards tokens, and /embed/slack serves landing page', async () => {
  const mockFetch = async (url) => {
    assert.equal(url, 'https://slack.com/api/oauth.v2.access');
    return {
      ok: true,
      status: 200,
      json: async () => ({ ok: true, team: { name: 'Acme Studio' }, access_token: 'xoxb-discard-me' }),
    };
  };
  const env = await startTestServer({}, mockFetch);
  try {
    const oauthRes = await fetch(`${env.url}/api/embed/slack/oauth?code=test-oauth-code`, { redirect: 'manual' });
    assert.equal(oauthRes.status, 302);
    const loc = oauthRes.headers.get('location');
    assert.equal(loc, '/embed/slack?installed=1&team=Acme+Studio');

    const page = await fetch(`${env.url}/embed/slack`);
    assert.equal(page.status, 200);
    assert.equal(page.headers.get('x-content-type-options'), 'nosniff');
    const html = await page.text();
    assert.match(html, /Whisoo · Slack Launcher/);
    assert.match(html, /\/whisoo/);
  } finally {
    await env.close();
  }
});
