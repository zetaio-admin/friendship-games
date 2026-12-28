// Tests for Free Host Pass (trial) email-only delivery, progressive phone capture,
// anti-abuse rate limits, 6-stage funnel tracking, lifecycle emails, unsubscribe,
// and Admin Leads CSV export.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import { normalizeEmail, normalizePhone, deriveSource, leadsToCsv } from '../src/leads.js';

const ADMIN_KEY = 'leads-test-admin';
process.env.ADMIN_KEY = ADMIN_KEY;

function makeMockResend({ fail = false } = {}) {
  const sent = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init.body || '{}');
    sent.push({ url, ...body });
    if (fail) {
      return { ok: false, status: 422, text: async () => 'Invalid recipient' };
    }
    return { ok: true, status: 200, text: async () => '{"id":"re_test_1"}' };
  };
  return { sent, fetchImpl };
}

async function startEnv({ extraEnv = {}, fetchImpl, serverOpts = {} } = {}) {
  const store = new MemoryStore();
  const srv = createAppServer({
    store,
    quiet: true,
    disableLifecycleTimer: true,
    fetchImpl,
    env: {
      ...process.env,
      RESEND_API_KEY: 're_test_key',
      EMAIL_FROM: 'Whisoo <passes@whisoo.com>',
      PUBLIC_URL: 'https://play.whisoo.com',
      MARKETING_URL: 'https://whisoo.com',
      ...extraEnv,
    },
    ...serverOpts,
  });
  await new Promise((r) => srv.httpServer.listen(0, '127.0.0.1', r));
  const { port } = srv.httpServer.address();
  return { srv, url: `http://127.0.0.1:${port}`, close: () => srv.close() };
}

async function req(url, p, { method = 'POST', body, cookie = '', headers = {} } = {}) {
  const h = { ...headers };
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
  return { status: res.status, text, json, headers: res.headers, cookie: nextCookie || cookie };
}

test('email/phone normalization, disposable blocking, source derivation, and CSV injection safety', () => {
  const g1 = normalizeEmail('A.B+party@googlemail.com');
  const g2 = normalizeEmail('ab@gmail.com');
  assert.equal(g1.ok, true);
  assert.equal(g2.ok, true);
  assert.equal(g1.canonical, g2.canonical);

  assert.equal(normalizeEmail('bad@mailinator.com').ok, false);
  assert.equal(normalizeEmail('not-an-email').ok, false);

  assert.deepEqual(normalizePhone('+31 6 1234-5678'), { ok: true, phone: '+31612345678' });
  assert.equal(normalizePhone('123').ok, false);
  assert.deepEqual(normalizePhone(''), { ok: true, phone: '' });

  assert.equal(deriveSource({ utmSource: 'reddit_boardgames' }), 'reddit_boardgames');
  assert.equal(deriveSource({ referrer: 'https://www.reddit.com/r/boardgames/' }), 'reddit.com');
  assert.equal(deriveSource({ referrer: 'https://whisoo.com/' }), 'direct');

  const csv = leadsToCsv([
    {
      email: '=CMD()@evil.com',
      phone: '+31612345678',
      marketingOptIn: true,
      phoneOptIn: true,
      source: '@formula',
      status: 'sent',
      createdAt: 1700000000000,
    },
  ]);
  assert.match(csv, /^email,phone,marketing_opt_in/m);
  assert.match(csv, /'=CMD\(\)@evil\.com/);
  assert.match(csv, /'\+31612345678/);
  assert.match(csv, /'@formula/);
});

test('Free Host Pass enforces email-only delivery (zero keyId in HTTP JSON), honeypot, Resend failure rollback, and anti-abuse', async () => {
  const mock = makeMockResend();
  const env = await startEnv({ fetchImpl: mock.fetchImpl, serverOpts: { trialResendCooldownMs: 60000 } });
  try {
    // 1) Honeypot silently succeeds without minting a key or emailing
    const hp = await req(env.url, '/api/trial/claim', {
      body: { email: 'bot@example.com', website: 'https://spam.example' },
    });
    assert.equal(hp.status, 200);
    assert.equal(hp.json.ok, true);
    assert.equal(mock.sent.length, 0);
    assert.equal((await env.srv.data.listKeys()).length, 0);

    // 2) Disposable email rejected
    const disp = await req(env.url, '/api/trial/claim', {
      body: { email: 'temp@yopmail.com' },
    });
    assert.equal(disp.status, 400);

    // 3) Valid claim mints a single-use 8-player trial key and emails it — NEVER returns keyId in JSON
    const claim = await req(env.url, '/api/trial/claim', {
      body: {
        email: 'Alice.Host+night@gmail.com',
        marketingOptIn: true,
        utmSource: 'reddit',
        utmCampaign: 'launch',
      },
    });
    assert.equal(claim.status, 200);
    assert.equal(claim.json.ok, true);
    assert.equal(claim.json.email, 'alice.host+night@gmail.com');
    assert.equal(claim.json.maxPlayers, 8);
    assert.equal(claim.json.keyValidDays, 7);
    assert.equal(claim.json.emailDelivered, true);
    assert.ok(claim.json.leadToken);
    assert.equal(mock.sent.length, 1);

    const keys = await env.srv.data.listKeys();
    assert.equal(keys.length, 1);
    const trialKey = keys[0];
    assert.equal(trialKey.tier, 'trial');
    assert.equal(trialKey.maxPlayers, 8);
    assert.equal(trialKey.sessionHours, 12);

    // Critical email-only invariant: raw key UUID MUST NOT appear anywhere in HTTP response text
    assert.equal(claim.text.includes(trialKey.id), false, 'HTTP response must never expose raw trial keyId');
    assert.equal(mock.sent[0].html.includes(trialKey.id), true, 'Resend email must include the trial key link');

    // 4) Duplicate Gmail alias within cooldown returns alreadySent without double-sending email
    const dup = await req(env.url, '/api/trial/claim', {
      body: { email: 'alicehost@gmail.com' },
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.json.alreadySent, true);
    assert.equal(mock.sent.length, 1);
    assert.equal(dup.text.includes(trialKey.id), false);

    // 5) Same browser (dp_trial cookie) cannot farm a second free pass with a different email
    const cookieAbuse = await req(env.url, '/api/trial/claim', {
      cookie: claim.cookie,
      body: { email: 'otherperson@example.com' },
    });
    assert.equal(cookieAbuse.status, 429);

    // 6) Progressive Step 2 optional phone capture
    const badPhone = await req(env.url, '/api/trial/phone', {
      body: { leadToken: claim.json.leadToken, phone: '12' },
    });
    assert.equal(badPhone.status, 400);

    const okPhone = await req(env.url, '/api/trial/phone', {
      body: { leadToken: claim.json.leadToken, phone: '+1 (555) 234-5678' },
    });
    assert.equal(okPhone.status, 200);
    assert.equal(okPhone.json.phone, '+15552345678');

    // 7) Per-IP cap allows 2 distinct claims (without cookie) and blocks the 3rd
    const second = await req(env.url, '/api/trial/claim', {
      body: { email: 'bob@example.com' },
    });
    assert.equal(second.status, 200);
    const third = await req(env.url, '/api/trial/claim', {
      body: { email: 'charlie@example.com' },
    });
    assert.equal(third.status, 429);
  } finally {
    await env.close();
  }

  // 8) When Resend rejects delivery, minted key is immediately revoked so no orphan key lingers
  const failingMock = makeMockResend({ fail: true });
  const envFail = await startEnv({ fetchImpl: failingMock.fetchImpl });
  try {
    const res = await req(envFail.url, '/api/trial/claim', {
      body: { email: 'bounced@example.com' },
    });
    assert.equal(res.status, 502);
    const keys = await envFail.srv.data.listKeys();
    assert.equal(keys.length, 1);
    assert.ok(keys[0].revokedAt, 'failed email delivery must revoke the minted key');
    assert.equal((await envFail.srv.data.listLeads()).length, 0);
  } finally {
    await envFail.close();
  }
});

test('Full funnel tracking, 8-player trial cap, lifecycle email sweep, unsubscribe, and Admin Leads CSV', async () => {
  const mock = makeMockResend();
  const stripeSecret = 'whsec_leads_funnel_123';
  const env = await startEnv({
    fetchImpl: mock.fetchImpl,
    extraEnv: { STRIPE_WEBHOOK_SECRET: stripeSecret },
    serverOpts: { trialIpMax: 10 },
  });
  try {
    // 1) Record landing visit
    const v = await req(env.url, '/api/funnel/visit', {
      body: { utmSource: 'tiktok', referrer: 'https://tiktok.com/@whisoo' },
    });
    assert.equal(v.status, 200);
    assert.equal(v.json.source, 'tiktok');

    // 2) Claim two trials: Lead A (will redeem + buy paid pass) and Lead B (unused -> Day-6 reminder -> unsubscribes)
    const claimA = await req(env.url, '/api/trial/claim', {
      body: { email: 'hostA@example.com', marketingOptIn: true, utmSource: 'tiktok' },
    });
    assert.equal(claimA.status, 200);
    await req(env.url, '/api/trial/phone', {
      body: { leadToken: claimA.json.leadToken, phone: '+447700900123' },
    });

    const claimB = await req(env.url, '/api/trial/claim', {
      body: { email: 'hostB@example.com', utmSource: 'reddit' },
    });
    assert.equal(claimB.status, 200);

    const leadA = await env.srv.data.getLead('hosta@example.com');
    const leadB = await env.srv.data.getLead('hostb@example.com');
    assert.ok(leadA?.keyId);
    assert.ok(leadB?.keyId);

    // 3) Host A redeems trial key via /api/host/create -> enforces 8-player cap
    const createRes = await req(env.url, '/api/host/create', {
      body: { creationKey: leadA.keyId, hostName: 'Alice', sessionName: 'Trial Night' },
    });
    assert.equal(createRes.status, 200);
    assert.equal(createRes.json.session.maxPlayers, 8);
    const code = createRes.json.session.code;

    // 8 players join cleanly; 9th is rejected with 409 cap
    for (let i = 1; i <= 8; i++) {
      const jr = await req(env.url, '/api/join', {
        body: { code, name: `Player${i}`, winningPhrase: `Phrase ${i}` },
      });
      assert.equal(jr.status, 200, `player ${i} should join`);
    }
    const ninth = await req(env.url, '/api/join', {
      body: { code, name: 'Player9', winningPhrase: 'Too many' },
    });
    assert.equal(ninth.status, 409);

    // Re-claiming Lead A's email after key redemption returns 409 alreadyClaimed
    const reclaim = await req(env.url, '/api/trial/claim', {
      body: { email: 'hostA@example.com' },
    });
    assert.equal(reclaim.status, 409);
    assert.equal(reclaim.json.alreadyClaimed, true);

    // 4) Lifecycle sweep:
    //    - 21 hours after session creation -> Lead A receives Next-Day follow-up
    //    - 6 days + 2 hours after claim -> Lead B (unused) receives Day-6 expiry reminder
    const beforeSweepCount = mock.sent.length;
    const sweep1 = await env.srv.runLifecycleEmailSweep(Date.now() + 21 * 3600 * 1000);
    assert.equal(sweep1.followupsSent, 1);
    assert.equal(sweep1.remindersSent, 0);

    const sweep2 = await env.srv.runLifecycleEmailSweep(Date.now() + 6 * 24 * 3600 * 1000 + 2 * 3600 * 1000);
    assert.equal(sweep2.remindersSent, 1);
    assert.equal(sweep2.followupsSent, 0, 'follow-up must only send once');
    assert.equal(mock.sent.length, beforeSweepCount + 2);

    // 5) Unsubscribe Lead B via 1-click link
    const unsub = await req(env.url, `/api/leads/unsubscribe?token=${encodeURIComponent(leadB.unsubscribeToken)}`, {
      method: 'GET',
    });
    assert.equal(unsub.status, 200);
    assert.match(unsub.text, /You’re unsubscribed/i);
    const updatedB = await env.srv.data.getLead('hostb@example.com');
    assert.ok(updatedB.unsubscribedAt);
    assert.equal(updatedB.marketingOptIn, false);

    // 6) Host A buys a paid pass via Stripe webhook -> lead marked paid & funnel incremented
    const whPayload = JSON.stringify({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_trial_to_paid_01',
          payment_status: 'paid',
          metadata: { planId: 'night' },
          customer_details: { email: 'hostA@example.com' },
        },
      },
    });
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', stripeSecret).update(`${ts}.${whPayload}`).digest('hex');
    const wh = await fetch(env.url + '/api/billing/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=${sig}` },
      body: whPayload,
    });
    assert.equal(wh.status, 200);

    // 7) Admin overview + CSV export (unauthenticated CSV blocked with 401)
    const unauthCsv = await req(env.url, '/api/admin/leads.csv', { method: 'GET' });
    assert.equal(unauthCsv.status, 401);

    const login = await req(env.url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    assert.equal(login.status, 200);

    const overview = await req(env.url, '/api/admin/overview', { method: 'GET', cookie: login.cookie });
    assert.equal(overview.status, 200);
    assert.equal(overview.json.leads.length, 2);
    // Ensure sensitive tokens are NOT exposed in admin overview JSON
    assert.equal(overview.json.leads[0].leadToken, undefined);
    assert.equal(overview.json.leads[0].unsubscribeToken, undefined);

    const rowA = overview.json.leads.find((l) => l.email === 'hosta@example.com');
    assert.equal(rowA.status, 'paid');
    assert.equal(rowA.phone, '+447700900123');

    const totals = overview.json.funnel.totals;
    assert.equal(totals.landing_visit, 1);
    assert.equal(totals.trial_claimed, 2);
    assert.equal(totals.phone_captured, 1);
    assert.equal(totals.key_redeemed, 1);
    assert.equal(totals.session_created, 1);
    assert.equal(totals.paid_pass_bought, 1);

    const csvRes = await req(env.url, '/api/admin/leads.csv', { method: 'GET', cookie: login.cookie });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.headers.get('content-type') || '', /text\/csv/i);
    assert.match(csvRes.text, /hosta@example\.com/);
    assert.match(csvRes.text, /hostb@example\.com/);
    assert.match(csvRes.text, /'\+447700900123/);
  } finally {
    await env.close();
  }
});
