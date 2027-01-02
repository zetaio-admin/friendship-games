// Tests for Free Host Pass (trial) email-only delivery, progressive phone capture,
// 1-time/disposable/MX email protection, persistent multi-layer rate limiting
// (per email, device, fingerprint, IP, subnet, daily cap), funnel tracking,
// lifecycle emails, unsubscribe, and Admin Leads CSV export.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import {
  normalizeEmail,
  verifyEmailDomain,
  normalizePhone,
  deriveSource,
  leadsToCsv,
  subnetFromIp,
} from '../src/leads.js';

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

const okMxResolver = async () => [{ exchange: 'mx.validmail.test', priority: 10 }];

async function startEnv({ store = new MemoryStore(), extraEnv = {}, fetchImpl, serverOpts = {} } = {}) {
  const srv = createAppServer({
    store,
    quiet: true,
    disableLifecycleTimer: true,
    fetchImpl,
    resolveMx: serverOpts.resolveMx || okMxResolver,
    env: {
      ...process.env,
      EMAIL_CAMPAIGNS_ENABLED: 'true',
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
  return { srv, store, url: `http://127.0.0.1:${port}`, close: () => srv.close() };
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

test('disposable, subdomain, relay, heuristic, custom env blocklist, Yahoo/Gmail canonicalization, and MX verification', async () => {
  // Gmail dots + +alias + googlemail folding
  const g1 = normalizeEmail('A.B+party@googlemail.com');
  const g2 = normalizeEmail('ab@gmail.com');
  assert.equal(g1.ok, true);
  assert.equal(g2.ok, true);
  assert.equal(g1.canonical, g2.canonical);

  // Yahoo -alias folding
  const y1 = normalizeEmail('alex-promo@yahoo.com');
  const y2 = normalizeEmail('alex@yahoo.com');
  assert.equal(y1.ok, true);
  assert.equal(y1.canonical, y2.canonical);

  // Known 1-time / disposable domains, subdomains, anonymous relays, and burner keyword clones
  for (const bad of [
    'a@mailinator.com',
    'a@sub.mailinator.com',
    'a@1secmail.com',
    'a@mail.tm',
    'a@dropmail.me',
    'a@simplelogin.co',
    'a@mozmail.com',
    'a@duck.com',
    'a@anonaddy.me',
    'a@privaterelay.appleid.com',
    'a@tempmail99.xyz',
    'a@new-trashmail.io',
    'not-an-email',
  ]) {
    assert.equal(normalizeEmail(bad).ok, false, `expected ${bad} to be rejected`);
  }

  // Env hot-block override
  assert.equal(normalizeEmail('x@freshburner.xyz', { env: { TRIAL_BLOCKED_DOMAINS: 'freshburner.xyz,other.tld' } }).ok, false);
  assert.equal(normalizeEmail('x@sub.freshburner.xyz', { env: { TRIAL_BLOCKED_DOMAINS: 'freshburner.xyz' } }).ok, false);

  // DNS MX checks: valid MX passes, ENOTFOUND/Null MX fails, disposable MX target fails, DNS timeout fails open
  const goodMx = await verifyEmailDomain('legitcompany.com', {
    resolveMx: async () => [{ exchange: 'aspmx.l.google.com', priority: 1 }],
    skipCache: true,
  });
  assert.equal(goodMx.ok, true);

  const rotatingBurner = await verifyEmailDomain('random-fresh-2026.xyz', {
    resolveMx: async () => [{ exchange: 'mx1.1secmail.com', priority: 10 }],
    skipCache: true,
  });
  assert.equal(rotatingBurner.ok, false);
  assert.equal(rotatingBurner.code, 'disposable_mx');

  const nullMx = await verifyEmailDomain('example.com', {
    resolveMx: async () => [{ exchange: '.', priority: 0 }],
    skipCache: true,
  });
  assert.equal(nullMx.ok, false);
  assert.equal(nullMx.code, 'no_mx');

  const deadDomain = await verifyEmailDomain('doesnotexist-xyz-999.invalid', {
    resolveMx: async () => {
      const e = new Error('not found');
      e.code = 'ENOTFOUND';
      throw e;
    },
    skipCache: true,
  });
  assert.equal(deadDomain.ok, false);
  assert.equal(deadDomain.code, 'no_mx');

  const transientErr = await verifyEmailDomain('slowdns.com', {
    resolveMx: async () => {
      const e = new Error('timeout');
      e.code = 'ETIMEOUT';
      throw e;
    },
    skipCache: true,
  });
  assert.equal(transientErr.ok, true);
  assert.equal(transientErr.skippedDns, true);

  // Phone, subnet, source, and CSV formula injection neutralization
  assert.deepEqual(normalizePhone('+31 6 1234-5678'), { ok: true, phone: '+31612345678' });
  assert.equal(normalizePhone('123').ok, false);
  assert.equal(subnetFromIp('::ffff:203.0.113.45'), '203.0.113.0/24');
  assert.equal(deriveSource({ utmSource: 'reddit_boardgames' }), 'reddit_boardgames');
  assert.equal(deriveSource({ referrer: 'https://www.reddit.com/r/boardgames/' }), 'reddit.com');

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
  assert.match(csv, /'=CMD\(\)@evil\.com/);
  assert.match(csv, /'\+31612345678/);
  assert.match(csv, /'@formula/);
});

test('Free Host Pass enforces email-only delivery, disposable/MX rejection, honeypot, Resend failure rollback, and device/Incognito/IP/subnet/daily limits', async () => {
  const mock = makeMockResend();
  const sharedStore = new MemoryStore();
  const resolveMx = async (domain) => {
    if (domain === 'rotating-burner.xyz') return [{ exchange: 'in.mailinator.com', priority: 10 }];
    if (domain === 'typo-domain.invalid') {
      const e = new Error('not found');
      e.code = 'ENOTFOUND';
      throw e;
    }
    return [{ exchange: 'mx.legit.org', priority: 10 }];
  };

  const env = await startEnv({
    store: sharedStore,
    fetchImpl: mock.fetchImpl,
    serverOpts: {
      resolveMx,
      trialResendCooldownMs: 60000,
      trialBurstMax: 25, // generous for multi-scenario assertions in this test
      trialIpMax: 2,
      trialSubnetMax: 3,
      trialDailyCap: 4,
    },
  });
  try {
    // 1) Honeypot silently succeeds without minting a key or emailing
    const hp = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.1' },
      body: { email: 'bot@legit.org', website: 'https://spam.example' },
    });
    assert.equal(hp.status, 200);
    assert.equal(mock.sent.length, 0);
    assert.equal((await env.srv.data.listKeys()).length, 0);

    // 2) Disposable domain, rotating-MX burner domain, and non-existent MX domain all blocked with 400
    const disp = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.2' },
      body: { email: 'temp@yopmail.com' },
    });
    assert.equal(disp.status, 400);
    assert.equal(disp.json.code, 'disposable_email');

    const rotMx = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.2' },
      body: { email: 'temp@rotating-burner.xyz' },
    });
    assert.equal(rotMx.status, 400);
    assert.equal(rotMx.json.code, 'disposable_mx');

    const badMx = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.2' },
      body: { email: 'typo@typo-domain.invalid' },
    });
    assert.equal(badMx.status, 400);
    assert.equal(badMx.json.code, 'no_mx');

    // 3) Valid claim on IP A + Device 1 -> succeeds, sets dp_trial + dp_did, NEVER leaks keyId
    const device1Hints = { tz: 'Europe/Amsterdam', lang: 'en-US', plat: 'MacIntel', scr: '1440x900x24', cores: '8' };
    const claim1 = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '203.0.113.10', 'user-agent': 'Chrome/120-Mac' },
      body: {
        email: 'Alice.Host+night@gmail.com',
        marketingOptIn: true,
        deviceId: 'device_alpha_0001',
        deviceHints: device1Hints,
        utmSource: 'reddit',
      },
    });
    assert.equal(claim1.status, 200);
    assert.equal(claim1.json.ok, true);
    assert.equal(mock.sent.length, 1);

    const keys = await env.srv.data.listKeys();
    assert.equal(keys.length, 1);
    assert.equal(claim1.text.includes(keys[0].id), false, 'HTTP response must never expose raw trial keyId');
    assert.equal(mock.sent[0].html.includes(keys[0].id), true, 'Resend email must contain trial key');

    // 4) Duplicate Gmail alias within cooldown returns alreadySent (no second email)
    const dup = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '203.0.113.10', 'user-agent': 'Chrome/120-Mac' },
      body: { email: 'alicehost@gmail.com', deviceId: 'device_alpha_0001', deviceHints: device1Hints },
    });
    assert.equal(dup.status, 200);
    assert.equal(dup.json.alreadySent, true);
    assert.equal(mock.sent.length, 1);

    // 5) Device ID check: clearing cookies while keeping localStorage deviceId on a DIFFERENT IP still blocks!
    const devAbuse = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.77', 'user-agent': 'Safari/17' },
      body: { email: 'alice2@legit.org', deviceId: 'device_alpha_0001' },
    });
    assert.equal(devAbuse.status, 429);
    assert.ok(devAbuse.headers.get('retry-after'));

    // 6) Incognito check: clearing BOTH cookies AND deviceId on the SAME device + subnet still blocks via fingerprint!
    const incognitoAbuse = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '203.0.113.10', 'user-agent': 'Chrome/120-Mac' },
      body: { email: 'alice-incognito@legit.org', deviceId: 'fresh_incognito_999', deviceHints: device1Hints },
    });
    assert.equal(incognitoAbuse.status, 429);

    // 7) Friend #2 on the SAME home Wi-Fi (same IP, DIFFERENT device) is ALLOWED (up to IP max = 2)
    const device2Hints = { tz: 'Europe/Amsterdam', lang: 'nl-NL', plat: 'iPhone', scr: '390x844x24', cores: '6' };
    const friend2 = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '203.0.113.10', 'user-agent': 'Safari/iPhone15' },
      body: { email: 'bob@legit.org', deviceId: 'device_beta_0002', deviceHints: device2Hints },
    });
    assert.equal(friend2.status, 200);

    // 8) 3rd distinct device on the SAME exact IP is blocked by per-IP weekly cap (max 2)
    const friend3 = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '203.0.113.10', 'user-agent': 'Firefox/Android' },
      body: { email: 'carol@legit.org', deviceId: 'device_gamma_0003', deviceHints: { plat: 'Android', scr: '412x915x24' } },
    });
    assert.equal(friend3.status, 429);

    // 9) Same /24 subnet (203.0.113.20): 3rd claim succeeds, 4th on 203.0.113.30 hits subnet cap (max 3)
    const sub3 = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '203.0.113.20', 'user-agent': 'Firefox/Linux' },
      body: { email: 'dave@legit.org', deviceId: 'device_delta_0004', deviceHints: { plat: 'Linux', scr: '1920x1080x24' } },
    });
    assert.equal(sub3.status, 200);

    const sub4Blocked = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '203.0.113.30', 'user-agent': 'Edge/Win' },
      body: { email: 'eve@legit.org', deviceId: 'device_eps_0005', deviceHints: { plat: 'Win32', scr: '2560x1440x24' } },
    });
    assert.equal(sub4Blocked.status, 429);

    // 10) Unrelated user on a DIFFERENT network with the EXACT SAME iPhone/Mac device hints is ALLOWED (no false collision!)
    const remoteSameModel = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '192.0.2.50', 'user-agent': 'Chrome/120-Mac' },
      body: { email: 'frank@legit.org', deviceId: 'device_zeta_0006', deviceHints: device1Hints },
    });
    assert.equal(remoteSameModel.status, 200);

    // 11) Global daily budget cap (max 4 reached: alice, bob, dave, frank) blocks 5th claim across brand-new IP/device
    const dailyCapHit = await req(env.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '192.0.2.99', 'user-agent': 'Chrome/121' },
      body: { email: 'grace@legit.org', deviceId: 'device_eta_0007', deviceHints: { plat: 'Win32' } },
    });
    assert.equal(dailyCapHit.status, 429);
  } finally {
    await env.close();
  }

  // 12) Server restart persistence: spinning up a NEW server against the SAME store preserves all rate limits!
  const envRestarted = await startEnv({
    store: sharedStore,
    fetchImpl: mock.fetchImpl,
    serverOpts: { resolveMx, trialDailyCap: 100, trialIpMax: 2 },
  });
  try {
    const stillBlocked = await req(envRestarted.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '203.0.113.10', 'user-agent': 'Edge/Win' },
      body: { email: 'afterrestart@legit.org', deviceId: 'device_restart_999' },
    });
    assert.equal(stillBlocked.status, 429, 'rate limits must persist across server restarts');
  } finally {
    await envRestarted.close();
  }

  // 13) Per-IP burst limit & per-email attempt limit
  const envBurst = await startEnv({
    fetchImpl: mock.fetchImpl,
    serverOpts: { resolveMx, trialBurstMax: 3, trialEmailMax: 2 },
  });
  try {
    // Per-email attempt limit (2/hr)
    const e1 = await req(envBurst.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.11' },
      body: { email: 'victim@legit.org', deviceId: 'dev_v1_0000001' },
    });
    assert.equal(e1.status, 200);
    const e2 = await req(envBurst.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.12' },
      body: { email: 'victim@legit.org', deviceId: 'dev_v2_0000002' },
    });
    assert.equal(e2.status, 200);
    const e3 = await req(envBurst.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.13' },
      body: { email: 'victim@legit.org', deviceId: 'dev_v3_0000003' },
    });
    assert.equal(e3.status, 429, '3rd attempt on same email within 1h must be rate limited');

    // Per-IP burst limit (3/10min) even on invalid emails
    for (let i = 0; i < 3; i++) {
      const r = await req(envBurst.url, '/api/trial/claim', {
        headers: { 'x-forwarded-for': '198.51.100.88' },
        body: { email: 'bad-email' },
      });
      assert.equal(r.status, 400);
    }
    const burst4 = await req(envBurst.url, '/api/trial/claim', {
      headers: { 'x-forwarded-for': '198.51.100.88' },
      body: { email: 'good@legit.org' },
    });
    assert.equal(burst4.status, 429, '4th rapid attempt from same IP must hit burst limiter');
  } finally {
    await envBurst.close();
  }

  // 14) When Resend rejects delivery, minted key is immediately revoked
  const failingMock = makeMockResend({ fail: true });
  const envFail = await startEnv({ fetchImpl: failingMock.fetchImpl, serverOpts: { resolveMx } });
  try {
    const res = await req(envFail.url, '/api/trial/claim', {
      body: { email: 'bounced@legit.org', deviceId: 'dev_fail_000001' },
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

test('Full funnel tracking, 10-player / 14-day trial cap, lifecycle email sweep, unsubscribe, and Admin Leads CSV', async () => {
  const mock = makeMockResend();
  const stripeSecret = 'whsec_leads_funnel_123';
  const env = await startEnv({
    fetchImpl: mock.fetchImpl,
    extraEnv: { STRIPE_WEBHOOK_SECRET: stripeSecret },
    serverOpts: { trialIpMax: 10, trialSubnetMax: 10, trialFpMax: 10, trialBurstMax: 20 },
  });
  try {
    // 1) Record landing visit
    const v = await req(env.url, '/api/funnel/visit', {
      body: { utmSource: 'tiktok', referrer: 'https://tiktok.com/@whisoo' },
    });
    assert.equal(v.status, 200);
    assert.equal(v.json.source, 'tiktok');

    // 2) Claim two trials on distinct devices (freemail so no founder alert fires)
    const claimA = await req(env.url, '/api/trial/claim', {
      body: { email: 'hostA@gmail.com', marketingOptIn: true, utmSource: 'tiktok', deviceId: 'device_fun_0001' },
    });
    assert.equal(claimA.status, 200);
    assert.equal(claimA.json.maxPlayers, 12);
    assert.equal(claimA.json.keyValidDays, 14);
    await req(env.url, '/api/trial/phone', {
      body: { leadToken: claimA.json.leadToken, phone: '+447700900123' },
    });

    const claimB = await req(env.url, '/api/trial/claim', {
      body: { email: 'hostB@gmail.com', utmSource: 'reddit', deviceId: 'device_fun_0002' },
    });
    assert.equal(claimB.status, 200);

    const leadA = await env.srv.data.getLead('hosta@gmail.com');
    const leadB = await env.srv.data.getLead('hostb@gmail.com');
    assert.ok(leadA?.keyId);
    assert.ok(leadB?.keyId);

    // 3) Host A redeems trial key via /api/host/create -> enforces 12-player cap
    const createRes = await req(env.url, '/api/host/create', {
      body: { creationKey: leadA.keyId, hostName: 'Alice', sessionName: 'Trial Night' },
    });
    assert.equal(createRes.status, 200);
    assert.equal(createRes.json.session.maxPlayers, 12);
    const code = createRes.json.session.code;

    for (let i = 1; i <= 12; i++) {
      const jr = await req(env.url, '/api/join', {
        body: { code, name: `Player${i}`, winningPhrase: `Phrase ${i}` },
      });
      assert.equal(jr.status, 200, `player ${i} should join`);
    }
    const thirteenth = await req(env.url, '/api/join', {
      body: { code, name: 'Player13', winningPhrase: 'Too many' },
    });
    assert.equal(thirteenth.status, 409);

    // Re-claiming Lead A's email after key redemption returns 409 alreadyClaimed
    const reclaim = await req(env.url, '/api/trial/claim', {
      body: { email: 'hostA@gmail.com', deviceId: 'device_fun_0003' },
    });
    assert.equal(reclaim.status, 409);
    assert.equal(reclaim.json.alreadyClaimed, true);

    // 4) Lifecycle sweep: Next-Day follow-up + T-24h expiry reminder (Day 13 of 14d window)
    const beforeSweepCount = mock.sent.length;
    const sweep1 = await env.srv.runLifecycleEmailSweep(Date.now() + 21 * 3600 * 1000);
    assert.equal(sweep1.followupsSent, 1);
    assert.equal(sweep1.remindersSent, 0);

    const sweep2 = await env.srv.runLifecycleEmailSweep(Date.now() + 13 * 24 * 3600 * 1000 + 2 * 3600 * 1000);
    assert.equal(sweep2.remindersSent, 1);
    assert.equal(sweep2.followupsSent, 0);
    assert.equal(mock.sent.length, beforeSweepCount + 2);

    // 5) Unsubscribe Lead B via 1-click link
    const unsub = await req(env.url, `/api/leads/unsubscribe?token=${encodeURIComponent(leadB.unsubscribeToken)}`, {
      method: 'GET',
    });
    assert.equal(unsub.status, 200);
    assert.match(unsub.text, /You’re unsubscribed/i);

    // 6) Host A buys a paid pass via Stripe webhook -> lead marked paid & funnel incremented
    const whPayload = JSON.stringify({
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_trial_to_paid_01',
          payment_status: 'paid',
          metadata: { planId: 'night' },
          customer_details: { email: 'hostA@gmail.com' },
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

    // 7) Admin overview + CSV export
    const unauthCsv = await req(env.url, '/api/admin/leads.csv', { method: 'GET' });
    assert.equal(unauthCsv.status, 401);

    const login = await req(env.url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    assert.equal(login.status, 200);

    const overview = await req(env.url, '/api/admin/overview', { method: 'GET', cookie: login.cookie });
    assert.equal(overview.status, 200);
    assert.equal(overview.json.leads.length, 2);
    assert.equal(overview.json.leads[0].leadToken, undefined);
    assert.equal(overview.json.leads[0].unsubscribeToken, undefined);
    assert.equal(overview.json.trialBudget.dailyUsed, 2);

    const rowA = overview.json.leads.find((l) => l.email === 'hosta@gmail.com');
    assert.equal(rowA.status, 'paid');
    assert.equal(rowA.phone, '+447700900123');

    const csvRes = await req(env.url, '/api/admin/leads.csv', { method: 'GET', cookie: login.cookie });
    assert.equal(csvRes.status, 200);
    assert.match(csvRes.text, /hosta@gmail\.com/);
    assert.match(csvRes.text, /'\+447700900123/);
  } finally {
    await env.close();
  }
});
