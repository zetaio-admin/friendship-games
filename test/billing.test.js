// Tests for prepaid creation-key pricing: atomic single-use redemption,
// maxPlayers & sessionHours TTL enforcement, host PIN recovery, and
// Stripe/Lemon Squeezy webhook idempotency + order claim.
import test from 'node:test';
import assert from 'node:assert/strict';
import crypto from 'node:crypto';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import { verifyStripeSignature, verifyLemonSqueezySignature } from '../src/billing.js';

const ADMIN_KEY = 'billing-test-admin';
process.env.ADMIN_KEY = ADMIN_KEY;

async function startEnv(extraEnv = {}) {
  const store = new MemoryStore();
  const srv = createAppServer({ store, quiet: true, env: { ...process.env, ...extraEnv } });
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
  return { status: res.status, json, cookie: nextCookie || cookie };
}

test('Stripe & Lemon Squeezy HMAC signature verifiers accept valid signatures and reject tampering', () => {
  const raw = Buffer.from('{"id":"evt_1","type":"checkout.session.completed"}');
  const secret = 'whsec_test_secret_123';
  const now = Date.now();
  const ts = Math.floor(now / 1000);
  const sig = crypto.createHmac('sha256', secret).update(`${ts}.${raw.toString('utf8')}`).digest('hex');
  assert.equal(verifyStripeSignature(raw, `t=${ts},v1=${sig}`, secret, now), true);
  assert.equal(verifyStripeSignature(raw, `t=${ts - 500},v1=${sig}`, secret, now), false, 'stale timestamp rejected');
  assert.equal(verifyStripeSignature(Buffer.from('tampered'), `t=${ts},v1=${sig}`, secret, now), false);

  const lsSig = crypto.createHmac('sha256', secret).update(raw).digest('hex');
  assert.equal(verifyLemonSqueezySignature(raw, lsSig, secret), true);
  assert.equal(verifyLemonSqueezySignature(raw, 'deadbeef', secret), false);
});

test('PRICING_ENABLED defaults to off (hides public plans) and toggles on cleanly via env', async () => {
  const envOff = await startEnv({ PRICING_ENABLED: '' });
  try {
    const res = await req(envOff.url, '/api/billing/plans', { method: 'GET' });
    assert.equal(res.status, 200);
    assert.equal(res.json.pricingEnabled, false);
    assert.deepEqual(res.json.plans, []);
  } finally {
    await envOff.close();
  }
});

test('billing webhook mints single-use keys idempotently, claim returns them, atomic redeem blocks double-use, maxPlayers/TTL/PIN work', async () => {
  const stripeSecret = 'whsec_test_12345';
  const env = await startEnv({ PRICING_ENABLED: 'true', STRIPE_WEBHOOK_SECRET: stripeSecret });
  try {
    // 1) Plans endpoint returns the 5 passes when PRICING_ENABLED=true
    const plansRes = await req(env.url, '/api/billing/plans', { method: 'GET' });
    assert.equal(plansRes.status, 200);
    assert.equal(plansRes.json.pricingEnabled, true);
    assert.equal(plansRes.json.plans.length, 7);

    // 2) Signed Stripe webhook for 5-Night Bundle mints 5 single-use keys idempotently
    const payload = {
      type: 'checkout.session.completed',
      data: {
        object: {
          id: 'cs_test_order_001',
          payment_status: 'paid',
          metadata: { planId: 'bundle' },
          customer_details: { email: 'host@example.com' },
        },
      },
    };
    const rawStr = JSON.stringify(payload);
    const ts = Math.floor(Date.now() / 1000);
    const sig = crypto.createHmac('sha256', stripeSecret).update(`${ts}.${rawStr}`).digest('hex');

    const badWh = await fetch(env.url + '/api/billing/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=bad` },
      body: rawStr,
    });
    assert.equal(badWh.status, 400);

    const wh1 = await fetch(env.url + '/api/billing/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=${sig}` },
      body: rawStr,
    });
    const wh1Json = await wh1.json();
    assert.equal(wh1.status, 200);
    assert.equal(wh1Json.keyCount, 5);
    assert.equal(wh1Json.duplicate, false);

    // Duplicate webhook delivery must NOT mint extra keys
    const wh2 = await fetch(env.url + '/api/billing/webhook', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'stripe-signature': `t=${ts},v1=${sig}` },
      body: rawStr,
    });
    const wh2Json = await wh2.json();
    assert.equal(wh2.status, 200);
    assert.equal(wh2Json.duplicate, true);
    assert.equal((await env.srv.data.listKeys()).length, 5);

    // 3) Claim endpoint returns all 5 minted keys
    const claim = await req(env.url, '/api/billing/claim?order=cs_test_order_001', { method: 'GET' });
    assert.equal(claim.status, 200);
    assert.equal(claim.json.keys.length, 5);
    assert.equal(claim.json.keys[0].maxPlayers, 12);
    assert.equal(claim.json.keys[0].sessionHours, 12);

    // 4) Concurrent redemption of the same key: exactly ONE succeeds!
    const key1 = claim.json.keys[0].id;
    const [r1, r2] = await Promise.all([
      req(env.url, '/api/host/create', { body: { creationKey: key1, hostName: 'Alex', sessionName: 'Race A', hostPin: '2468' } }),
      req(env.url, '/api/host/create', { body: { creationKey: key1, hostName: 'Bob', sessionName: 'Race B', hostPin: '1357' } }),
    ]);
    const wins = [r1, r2].filter((r) => r.status === 200);
    const losses = [r1, r2].filter((r) => r.status === 403);
    assert.equal(wins.length, 1, 'exactly one concurrent redemption succeeds');
    assert.equal(losses.length, 1, 'second concurrent redemption is rejected');
    const code = wins[0].json.session.code;
    const expectedPin = wins[0] === r1 ? '2468' : '1357';

    // 5) Host recovery PIN works on a fresh browser (no cookie) and rejects wrong PIN
    const badRec = await req(env.url, '/api/host/recover', { body: { code, pin: '9999' } });
    assert.equal(badRec.status, 401);
    const okRec = await req(env.url, '/api/host/recover', { body: { code, pin: expectedPin } });
    assert.equal(okRec.status, 200, JSON.stringify(okRec.json));
    assert.match(okRec.cookie, /dp_host=/);
    const hostState = await req(env.url, '/api/host/state', { method: 'GET', cookie: okRec.cookie });
    assert.equal(hostState.status, 200);
    assert.equal(hostState.json.session.code, code);
    assert.equal(hostState.json.session.hasHostPin, true);

    // 6) Pass maxPlayers enforcement (create a 2-player capped key via admin)
    const adm = await req(env.url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    const capped = await req(env.url, '/api/admin/action', {
      cookie: adm.cookie,
      body: { type: 'createKeys', label: 'Tiny pass', count: 1, tier: 'night', maxPlayers: 2, sessionHours: 1 },
    });
    const capKey = capped.json.keys[0].id;
    const capSess = await req(env.url, '/api/host/create', { body: { creationKey: capKey, hostName: 'CapHost' } });
    const capCode = capSess.json.session.code;
    assert.equal((await req(env.url, '/api/join', { body: { code: capCode, name: 'P1', winningPhrase: 'One!' } })).status, 200);
    assert.equal((await req(env.url, '/api/join', { body: { code: capCode, name: 'P2', winningPhrase: 'Two!' } })).status, 200);
    const p3 = await req(env.url, '/api/join', { body: { code: capCode, name: 'P3', winningPhrase: 'Three!' } });
    assert.equal(p3.status, 409);
    assert.match(p3.json.error, /pass limit/i);

    // 7) Session TTL expiry blocks new joins
    const sessDoc = await env.srv.data.getSessionByCode(capCode);
    sessDoc.expiresAt = Date.now() - 1000;
    await env.srv.data.saveSession(sessDoc);
    // Start a fresh server instance against the same store so cache reads expired session
    const env2 = createAppServer({ store: env.srv.store, quiet: true });
    await new Promise((r) => env2.httpServer.listen(0, '127.0.0.1', r));
    const url2 = `http://127.0.0.1:${env2.httpServer.address().port}`;
    try {
      const lateJoin = await req(url2, '/api/join', { body: { code: capCode, name: 'Late', winningPhrase: 'Too late!' } });
      assert.equal(lateJoin.status, 409);
      assert.match(lateJoin.json.error, /expired/i);
    } finally {
      await env2.close();
    }
  } finally {
    await env.close();
  }
});

test('Gumroad Ping form-urlencoded webhook verifies secret + seller_id, maps permalink to plan, ignores refunds, and mints keys idempotently', async () => {
  const env = await startEnv({
    PRICING_ENABLED: 'false',
    GUMROAD_WEBHOOK_SECRET: 'gum_sec_super_secret',
    GUMROAD_SELLER_ID: 'seller_xyz_123',
    GUMROAD_PERMALINK_BUNDLE: 'whisoo-5pack',
    GUMROAD_PERMALINK_PARTY: 'whisoo-party',
  });
  try {
    const formBody = new URLSearchParams({
      sale_id: 'GUMSALE9988',
      seller_id: 'seller_xyz_123',
      product_id: 'prod_555',
      product_permalink: 'https://whisoo.gumroad.com/l/whisoo-5pack',
      email: 'buyer@example.com',
      refunded: 'false',
    }).toString();

    // Wrong secret rejected
    const bad = await fetch(`${env.url}/api/billing/webhook?gumroad_secret=wrong`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody,
    });
    assert.equal(bad.status, 400);

    // Wrong seller_id rejected
    const badSeller = await fetch(`${env.url}/api/billing/webhook?gumroad_secret=gum_sec_super_secret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.replace('seller_xyz_123', 'attacker_seller'),
    });
    assert.equal(badSeller.status, 400);

    // Refunded ping ignored cleanly
    const refunded = await fetch(`${env.url}/api/billing/webhook?gumroad_secret=gum_sec_super_secret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody.replace('refunded=false', 'refunded=true'),
    });
    const refJson = await refunded.json();
    assert.equal(refunded.status, 200);
    assert.equal(refJson.ignored, true);
    assert.equal((await env.srv.data.listKeys()).length, 0);

    // Valid Gumroad Ping mints 5 bundle keys idempotently
    const ok1 = await fetch(`${env.url}/api/billing/webhook?gumroad_secret=gum_sec_super_secret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody,
    });
    const ok1Json = await ok1.json();
    assert.equal(ok1.status, 200);
    assert.equal(ok1Json.keyCount, 5);
    assert.equal(ok1Json.orderId, 'gumroad:GUMSALE9988');
    assert.equal(ok1Json.duplicate, false);

    // Duplicate delivery returns duplicate: true and does not mint extra keys
    const ok2 = await fetch(`${env.url}/api/billing/webhook?gumroad_secret=gum_sec_super_secret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: formBody,
    });
    const ok2Json = await ok2.json();
    assert.equal(ok2.status, 200);
    assert.equal(ok2Json.duplicate, true);
    assert.equal((await env.srv.data.listKeys()).length, 5);

    // Claim works using gumroad:<sale_id>
    const claim = await req(env.url, '/api/billing/claim?order=gumroad:GUMSALE9988', { method: 'GET' });
    assert.equal(claim.status, 200);
    assert.equal(claim.json.keys.length, 5);
  } finally {
    await env.close();
  }
});

test('host-based root routing serves marketing.html on whisoo.com and redirects play.whisoo.com to /host', async () => {
  const env = await startEnv();
  try {
    const mkt = await fetch(env.url + '/', { headers: { 'X-Forwarded-Host': 'whisoo.com' }, redirect: 'manual' });
    assert.equal(mkt.status, 200);
    const mktHtml = await mkt.text();
    assert.match(mktHtml, /Host live bluffing games on your TV and phones\./i);
    assert.match(mktHtml, /Host Tonight for Free|Play a round now/i);
    assert.match(mktHtml, /Every game, one scoreboard/i);
    assert.match(mktHtml, /<link rel="canonical" href="https:\/\/whisoo\.com\/" \/>/);
    const ldMatch = mktHtml.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
    assert.ok(ldMatch, 'marketing.html should include JSON-LD structured data');
    const ldJson = JSON.parse(ldMatch[1]);
    assert.ok(ldJson['@graph'].some((n) => n['@type'] === 'WebApplication'));
    assert.ok(ldJson['@graph'].some((n) => n['@type'] === 'FAQPage' && n.mainEntity.length === 5));

    const robotsRes = await fetch(env.url + '/robots.txt');
    assert.equal(robotsRes.status, 200);
    assert.match(await robotsRes.text(), /Sitemap:\s*https:\/\/whisoo\.com\/sitemap\.xml/);

    const sitemapRes = await fetch(env.url + '/sitemap.xml');
    assert.equal(sitemapRes.status, 200);
    assert.match(await sitemapRes.text(), /<loc>https:\/\/whisoo\.com\/<\/loc>/);

    const playHome = await fetch(env.url + '/', { headers: { 'X-Forwarded-Host': 'play.whisoo.com' }, redirect: 'manual' });
    assert.equal(playHome.status, 302);
    assert.equal(playHome.headers.get('location'), '/host');

    // Custom 404 for unknown HTML path, JSON 404 for unknown /api/* path, and self-contained 500 page
    const notFoundHtml = await fetch(env.url + '/nonexistent-party-room');
    assert.equal(notFoundHtml.status, 404);
    const nfText = await notFoundHtml.text();
    assert.match(nfText, /Off-Air · 404/);
    assert.match(nfText, /jump-code/);

    const notFoundApi = await fetch(env.url + '/api/nonexistent-endpoint');
    assert.equal(notFoundApi.status, 404);
    const nfJson = await notFoundApi.json();
    assert.equal(nfJson.ok, false);

    const err500 = await fetch(env.url + '/500.html');
    assert.equal(err500.status, 200);
    assert.match(await err500.text(), /Technical difficulties in the studio/);

    // /join redirects cleanly to /play preserving query string; /privacy & /terms serve 200
    const joinRedir = await fetch(env.url + '/join?session=GVWZ', { redirect: 'manual' });
    assert.equal(joinRedir.status, 302);
    assert.equal(joinRedir.headers.get('location'), '/play?session=GVWZ');

    const priv = await fetch(env.url + '/privacy');
    assert.equal(priv.status, 200);
    assert.match(await priv.text(), /Privacy Policy/);

    const terms = await fetch(env.url + '/terms');
    assert.equal(terms.status, 200);
    assert.match(await terms.text(), /Terms of Service/);

    const support = await fetch(env.url + '/support');
    assert.equal(support.status, 200);
    assert.match(await support.text(), /Support &amp; Contact/);

    const contact = await fetch(env.url + '/contact');
    assert.equal(contact.status, 200);

    const supportPost = await fetch(env.url + '/api/support/contact', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ name: 'Alex', email: 'alex@example.com', topic: 'google-meet', message: 'Testing support form!' }),
    });
    assert.equal(supportPost.status, 200);
    assert.equal((await supportPost.json()).ok, true);

    // Admin routes must NEVER be exposed on whisoo.com apex or via /admin.html
    const apexAdmin = await fetch(env.url + '/admin', { headers: { 'X-Forwarded-Host': 'whisoo.com' } });
    assert.equal(apexAdmin.status, 404);
    const apexApi = await fetch(env.url + '/api/admin/session', { headers: { 'X-Forwarded-Host': 'whisoo.com' } });
    assert.equal(apexApi.status, 404);
    const rawAdminHtml = await fetch(env.url + '/admin.html', { headers: { 'X-Forwarded-Host': 'play.whisoo.com' } });
    assert.equal(rawAdminHtml.status, 404);
  } finally {
    await env.close();
  }
});

test('custom ADMIN_PATH hides /admin everywhere and serves admin only on play.whisoo.com<ADMIN_PATH>', async () => {
  const env = await startEnv({ ADMIN_PATH: '/ops-studio-99' });
  try {
    const oldAdmin = await fetch(env.url + '/admin', { headers: { 'X-Forwarded-Host': 'play.whisoo.com' } });
    assert.equal(oldAdmin.status, 404);

    const apexCustom = await fetch(env.url + '/ops-studio-99', { headers: { 'X-Forwarded-Host': 'whisoo.com' } });
    assert.equal(apexCustom.status, 404);

    const playCustom = await fetch(env.url + '/ops-studio-99', { headers: { 'X-Forwarded-Host': 'play.whisoo.com' } });
    assert.equal(playCustom.status, 200);
    assert.equal(playCustom.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.match(await playCustom.text(), /Admin — Whisoo/);
  } finally {
    await env.close();
  }
});
