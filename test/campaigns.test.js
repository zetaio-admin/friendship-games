// Tests for unified Resend email templates (payment confirmation + lifecycle +
// marketing campaigns), Resend Audience contact sync, GDPR segment filtering,
// and Admin Campaigns preview/send/sync endpoints.
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import {
  paymentConfirmationEmail,
  trialPassEmail,
  newGameLaunchEmail,
  weekendGameNightEmail,
  customAnnouncementEmail,
} from '../src/email-templates.js';
import { selectCampaignRecipients } from '../src/campaigns.js';

const ADMIN_KEY = 'camp-test-admin';
process.env.ADMIN_KEY = ADMIN_KEY;

function makeMockResend() {
  const calls = [];
  const fetchImpl = async (url, init) => {
    calls.push({ url, method: init.method || 'GET', body: JSON.parse(init.body || '{}') });
    return { ok: true, status: 200, json: async () => ({ id: 're_mock_1' }), text: async () => '{"id":"re_mock_1"}' };
  };
  return { calls, fetchImpl };
}

async function req(url, p, { method = 'POST', body, cookie = '' } = {}) {
  const h = {};
  if (body !== undefined) h['Content-Type'] = 'application/json';
  if (cookie) h.Cookie = cookie;
  const res = await fetch(url + p, { method, headers: h, body: body !== undefined ? JSON.stringify(body) : undefined });
  const text = await res.text();
  let json = null;
  try {
    json = JSON.parse(text);
  } catch {}
  const setCookie = res.headers.getSetCookie ? res.headers.getSetCookie() : [];
  const nextCookie = setCookie.map((c) => c.split(';')[0]).join('; ');
  return { status: res.status, text, json, cookie: nextCookie || cookie };
}

test('Resend email templates render branded HTML + plain-text, dynamic game count, XSS escaping, and List-Unsubscribe headers', () => {
  const pay = paymentConfirmationEmail({
    plan: { name: '5-Night Bundle', maxPlayers: 12, sessionHours: 12, keyValidDays: 365 },
    keys: [{ id: 'k-1' }, { id: 'k-2' }],
    orderId: 'ORD-99',
    gameCount: 9,
  });
  assert.match(pay.subject, /Payment confirmed/i);
  assert.match(pay.html, /all 9 games/i);
  assert.match(pay.html, /ORD-99/);
  assert.match(pay.html, /hello@whisoo\.com/);
  assert.match(pay.text, /Host Key #1: k-1/);
  assert.match(pay.text, /Host Key #2: k-2/);

  const trial = trialPassEmail({
    keyId: 'trial-uuid-1',
    gameCount: 8,
    unsubUrl: 'https://play.whisoo.com/api/leads/unsubscribe?token=abc',
  });
  assert.match(trial.subject, /all 8 games/i);
  assert.equal(trial.headers['List-Unsubscribe-Post'], 'List-Unsubscribe=One-Click');
  assert.match(trial.headers['List-Unsubscribe'], /token=abc/);

  const launch = newGameLaunchEmail({
    gameTitle: '<script>alert(1)</script>Roulette',
    unsubUrl: 'https://play.whisoo.com/api/leads/unsubscribe?token=xyz',
  });
  assert.equal(launch.html.includes('<script>'), false, 'HTML must escape user input');
  assert.match(launch.html, /&lt;script&gt;/);
  assert.match(launch.text, /NEW GAME DROP/i);

  const wk = weekendGameNightEmail({ unsubUrl: 'https://play.whisoo.com/api/leads/unsubscribe?token=wk' });
  assert.match(wk.html, /\$5\.99/);
  const cust = customAnnouncementEmail({ subject: 'Hello', headline: 'Studio News', body: 'Line 1\n\nLine 2' });
  assert.match(cust.html, /Line 1/);
  assert.match(cust.html, /Line 2/);
});

test('selectCampaignRecipients strictly honors marketingOptIn and unsubscribedAt across all segments', () => {
  const leads = [
    { email: 'optin-unused@legit.org', marketingOptIn: true, unsubscribeToken: 't1' },
    { email: 'optin-played@legit.org', marketingOptIn: true, sessionCreatedAt: 1000, unsubscribeToken: 't2' },
    { email: 'no-optin@legit.org', marketingOptIn: false, unsubscribeToken: 't3' },
    { email: 'unsubbed@legit.org', marketingOptIn: true, unsubscribedAt: 2000, unsubscribeToken: 't4' },
    { email: 'buyer-optin@legit.org', marketingOptIn: true, unsubscribeToken: 't5' },
  ];
  const orders = [
    { buyerEmail: 'buyer-optin@legit.org' },
    { buyerEmail: 'buyer-no-consent@legit.org' }, // must be excluded: never opted in to marketing!
    { buyerEmail: 'unsubbed@legit.org' }, // must be excluded because they unsubscribed!
  ];

  assert.deepEqual(
    selectCampaignRecipients({ segment: 'opted_in', leads, orders }).map((r) => r.email),
    ['optin-unused@legit.org', 'optin-played@legit.org', 'buyer-optin@legit.org'],
  );
  assert.deepEqual(
    selectCampaignRecipients({ segment: 'unused_trial', leads, orders }).map((r) => r.email),
    ['optin-unused@legit.org', 'buyer-optin@legit.org'],
  );
  assert.deepEqual(
    selectCampaignRecipients({ segment: 'played_trial', leads, orders }).map((r) => r.email),
    ['optin-played@legit.org'],
  );
  assert.deepEqual(
    selectCampaignRecipients({ segment: 'buyers', leads, orders }).map((r) => r.email),
    ['buyer-optin@legit.org'],
  );
  assert.deepEqual(
    selectCampaignRecipients({ segment: 'test', testEmail: 'hello@whisoo.com', leads, orders }).map((r) => r.email),
    ['hello@whisoo.com'],
  );
});

test('Admin Campaigns preview, Resend Batch send, and automatic Resend Audience contact sync work end-to-end', async () => {
  const mock = makeMockResend();
  const store = new MemoryStore();
  const srv = createAppServer({
    store,
    quiet: true,
    disableLifecycleTimer: true,
    fetchImpl: mock.fetchImpl,
    resolveMx: async () => [{ exchange: 'mx.legit.org', priority: 10 }],
    env: {
      ...process.env,
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'Whisoo <hello@whisoo.com>',
      EMAIL_CAMPAIGNS_ENABLED: 'true',
      CAMPAIGN_EMAIL_FROM: 'Whisoo <hello@trywhisoo.com>',
      RESEND_AUDIENCE_ID: 'aud_whisoo_123',
      PUBLIC_URL: 'https://play.whisoo.com',
      MARKETING_URL: 'https://whisoo.com',
    },
    trialIpMax: 10,
    trialSubnetMax: 10,
    trialFpMax: 10,
  });
  await new Promise((r) => srv.httpServer.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.httpServer.address().port}`;

  try {
    // 1) Opted-in trial claim triggers instant pass email + Resend Audience contact sync
    const claim1 = await req(url, '/api/trial/claim', {
      body: { email: 'fan1@legit.org', marketingOptIn: true, deviceId: 'dev_camp_00001' },
    });
    assert.equal(claim1.status, 200);

    // Non-opted-in trial claim does NOT sync to marketing audience
    const claim2 = await req(url, '/api/trial/claim', {
      body: { email: 'quiet@legit.org', marketingOptIn: false, deviceId: 'dev_camp_00002' },
    });
    assert.equal(claim2.status, 200);

    await new Promise((r) => setTimeout(r, 25));
    const audCalls = mock.calls.filter((c) => c.url.includes('/audiences/aud_whisoo_123/contacts'));
    assert.equal(audCalls.length, 1);
    assert.equal(audCalls[0].body.email, 'fan1@legit.org');
    assert.equal(audCalls[0].body.unsubscribed, false);

    // 2) Admin login + preview transactional & marketing templates
    const unauth = await req(url, '/api/admin/campaigns/preview', { body: { templateId: 'preview-payment' } });
    assert.equal(unauth.status, 401);

    const login = await req(url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    assert.equal(login.status, 200);

    const prevPay = await req(url, '/api/admin/campaigns/preview', {
      cookie: login.cookie,
      body: { templateId: 'preview-payment' },
    });
    assert.equal(prevPay.status, 200);
    assert.match(prevPay.json.subject, /Payment confirmed/i);
    assert.match(prevPay.json.html, /5-Night Bundle/);

    // 3) Send marketing campaign to opted_in segment via Resend Batch API
    const sendRes = await req(url, '/api/admin/campaigns/send', {
      cookie: login.cookie,
      body: {
        templateId: 'new-game',
        segment: 'opted_in',
        vars: { subject: 'Russian Roulette is live!', gameTitle: 'Russian Roulette' },
      },
    });
    assert.equal(sendRes.status, 200);
    assert.equal(sendRes.json.sent, 1);
    assert.equal(sendRes.json.total, 1);

    const batchCall = mock.calls.find((c) => c.url.endsWith('/emails/batch'));
    assert.ok(batchCall, 'must dispatch via Resend /emails/batch');
    assert.equal(batchCall.body.length, 1);
    assert.equal(batchCall.body[0].from, 'Whisoo <hello@trywhisoo.com>');
    assert.deepEqual(batchCall.body[0].to, ['fan1@legit.org']);
    assert.equal(batchCall.body[0].reply_to, 'hello@whisoo.com');
    assert.ok(batchCall.body[0].headers['List-Unsubscribe']);

    // 4) RFC 8058 One-Click Unsubscribe (POST) marks unsubscribed: true in Resend Audience
    const lead1 = await srv.data.getLead('fan1@legit.org');
    const unsub = await req(url, `/api/leads/unsubscribe?token=${encodeURIComponent(lead1.unsubscribeToken)}`, {
      method: 'POST',
      body: { 'List-Unsubscribe': 'One-Click' },
    });
    assert.equal(unsub.status, 200);
    assert.equal(unsub.json.unsubscribed, true);
    await new Promise((r) => setTimeout(r, 25));
    const unsubSync = mock.calls.filter((c) => c.url.includes('/audiences/aud_whisoo_123/contacts')).pop();
    assert.equal(unsubSync.body.email, 'fan1@legit.org');
    assert.equal(unsubSync.body.unsubscribed, true);

    // 5) Overview includes logged campaign + Resend status + segment counts
    const ov = await req(url, '/api/admin/overview', { method: 'GET', cookie: login.cookie });
    assert.equal(ov.status, 200);
    assert.equal(ov.json.campaigns.length, 1);
    assert.equal(ov.json.resendStatus.configured, true);
    assert.equal(ov.json.resendStatus.audienceConfigured, true);
    assert.equal(ov.json.segmentCounts.opted_in, 0, 'unsubscribed lead removed from opted_in');

    // 6) Sync Audience endpoint works cleanly
    const syncRes = await req(url, '/api/admin/campaigns/sync-audience', { cookie: login.cookie, body: {} });
    assert.equal(syncRes.status, 200);
    assert.equal(syncRes.json.synced, 1);
  } finally {
    await srv.close();
  }
});

test('Email campaigns and automated lifecycle sweeps are PAUSED by default while transactional trial pass emails still send', async () => {
  const mock = makeMockResend();
  const store = new MemoryStore();
  const cleanEnv = { ...process.env };
  delete cleanEnv.EMAIL_CAMPAIGNS_ENABLED;
  const srv = createAppServer({
    store,
    quiet: true,
    disableLifecycleTimer: true,
    fetchImpl: mock.fetchImpl,
    resolveMx: async () => [{ exchange: 'mx.legit.org', priority: 10 }],
    env: {
      ...cleanEnv,
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'Whisoo <hello@whisoo.com>',
      PUBLIC_URL: 'https://play.whisoo.com',
      MARKETING_URL: 'https://whisoo.com',
    },
    trialIpMax: 10,
    trialSubnetMax: 10,
    trialFpMax: 10,
  });
  await new Promise((r) => srv.httpServer.listen(0, '127.0.0.1', r));
  const url = `http://127.0.0.1:${srv.httpServer.address().port}`;

  try {
    // 1) Transactional Free Host Pass STILL delivers cleanly
    const claim = await req(url, '/api/trial/claim', {
      body: { email: 'paused-test@gmail.com', marketingOptIn: true, deviceId: 'dev_pause_0001' },
    });
    assert.equal(claim.status, 200);
    const sentAfterClaim = mock.calls.filter((c) => c.url.endsWith('/emails')).length;
    assert.equal(sentAfterClaim, 1);

    // 2) Automated lifecycle sweep is paused by default (0 emails sent)
    const sweep = await srv.runLifecycleEmailSweep(Date.now() + 26 * 3600 * 1000);
    assert.equal(sweep.paused, true);
    assert.equal(sweep.day1Sent, 0);
    assert.equal(sweep.remindersSent, 0);
    assert.equal(mock.calls.filter((c) => c.url.endsWith('/emails')).length, sentAfterClaim);

    // 3) Admin bulk campaign send is blocked with 403 while paused
    const login = await req(url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    assert.equal(login.status, 200);
    const sendRes = await req(url, '/api/admin/campaigns/send', {
      cookie: login.cookie,
      body: { templateId: 'new-game', segment: 'opted_in', vars: { subject: 'Should not send' } },
    });
    assert.equal(sendRes.status, 403);
    assert.match(sendRes.json.error, /paused/i);
    assert.equal(mock.calls.filter((c) => c.url.endsWith('/emails/batch')).length, 0);

    // 4) Admin overview reflects paused state
    const ov = await req(url, '/api/admin/overview', { method: 'GET', cookie: login.cookie });
    assert.equal(ov.status, 200);
    assert.equal(ov.json.resendStatus.campaignsEnabled, false);
  } finally {
    await srv.close();
  }
});
