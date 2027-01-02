import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import { getPlans, findPlan, parseBillingWebhook } from '../src/billing.js';

async function startSrv(extraEnv = {}) {
  const store = new MemoryStore();
  const srv = createAppServer({
    store,
    quiet: true,
    env: { NODE_ENV: 'test', ADMIN_KEY: 'adm-test', SKIP_EMAIL_MX_CHECK: '1', ...extraEnv },
  });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const port = srv.httpServer.address().port;
  return { srv, store, base: `http://127.0.0.1:${port}` };
}

async function postJson(url, body, headers = {}) {
  const res = await fetch(url, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...headers },
    body: JSON.stringify(body),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json };
}

test('Trial v2: 14-day 12p reusable trial, 1-active-room concurrency guard, and seamless 4p post-trial step-down', async () => {
  const { srv, base } = await startSrv();
  try {
    // 1. Claim Trial v2
    const claim = await postJson(`${base}/api/trial/claim`, { email: 'hostv2@gmail.com' });
    assert.equal(claim.status, 200);
    assert.equal(claim.json.maxPlayers, 12);

    const lead = await srv.data.getLead('hostv2@gmail.com');
    assert.ok(lead?.keyId);
    const key = await srv.data.getKey(lead.keyId);
    assert.equal(key.reusable, true);
    assert.equal(key.trialVersion, 2);
    assert.equal(key.maxPlayers, 12);
    assert.equal(key.postTrialMaxPlayers, 4);
    assert.equal(key.expiresAt, null);
    assert.ok(key.trialEndsAt > Date.now());

    // 2. Create first room -> maxPlayers 12
    const r1 = await postJson(`${base}/api/host/create`, { creationKey: key.id, hostName: 'Alex' });
    assert.equal(r1.status, 200);
    assert.equal(r1.json.session.maxPlayers, 12);

    // 3. Concurrent second room from another browser/host is blocked (409)
    const r2 = await postJson(`${base}/api/host/create`, { creationKey: key.id, hostName: 'Alex2' });
    assert.equal(r2.status, 409);

    // 4. Close first room, then create a second room within 14 days -> succeeds with 12p
    const s1 = await srv.data.getSession(r1.json.session.id);
    s1.closedAt = Date.now();
    await srv.data.saveSession(s1);

    const r3 = await postJson(`${base}/api/host/create`, { creationKey: key.id, hostName: 'Alex' });
    assert.equal(r3.status, 200);
    assert.equal(r3.json.session.maxPlayers, 12);

    // 5. Simulate Day 15 (past trialEndsAt) and close r3 -> seamlessly steps down to 4 players
    const s3 = await srv.data.getSession(r3.json.session.id);
    s3.closedAt = Date.now();
    await srv.data.saveSession(s3);
    const updatedKey = await srv.data.getKey(key.id);
    updatedKey.trialEndsAt = Date.now() - 1000;
    await srv.data.saveKey(updatedKey);

    const r4 = await postJson(`${base}/api/host/create`, { creationKey: key.id, hostName: 'Alex' });
    assert.equal(r4.status, 200);
    assert.equal(r4.json.session.maxPlayers, 4);
    const s4 = await srv.data.getSession(r4.json.session.id);
    assert.equal(s4.tier, 'trial_free');
  } finally {
    await srv.close();
  }
});

test('Backward compatibility: legacy v1 single-use keys and admin/marketplace reusable reviewer keys work untouched', async () => {
  const { srv, base } = await startSrv();
  try {
    // Legacy v1 single-use key (10p)
    const v1Key = await srv.data.createKey({
      label: 'Free Host Pass',
      createdBy: 'trial',
      tier: 'trial',
      maxPlayers: 10,
      sessionHours: 12,
      expiresAt: Date.now() + 86400_000,
      reusable: false,
    });
    const first = await postJson(`${base}/api/host/create`, { creationKey: v1Key.id, hostName: 'LegacyHost' });
    assert.equal(first.status, 200);
    assert.equal(first.json.session.maxPlayers, 10);

    const second = await postJson(`${base}/api/host/create`, { creationKey: v1Key.id, hostName: 'LegacyHost2' });
    assert.equal(second.status, 403);

    // Marketplace reviewer reusable key created by admin -> exempt from 1-active-room limit
    const reviewerKey = await srv.data.createKey({
      label: 'Google Meet Reviewer Test Key',
      createdBy: 'admin',
      tier: 'venue',
      maxPlayers: 40,
      sessionHours: 24,
      expiresAt: Date.now() + 90 * 86400_000,
      reusable: true,
    });
    const rev1 = await postJson(`${base}/api/host/create`, { creationKey: reviewerKey.id, hostName: 'Reviewer1' });
    assert.equal(rev1.status, 200);
    const rev2 = await postJson(`${base}/api/host/create`, { creationKey: reviewerKey.id, hostName: 'Reviewer2' });
    assert.equal(rev2.status, 200);
  } finally {
    await srv.close();
  }
});

test('Email-code OTP Host Wallet: no email enumeration, 5-attempt lockout, and active pass retrieval', async () => {
  const { srv, base } = await startSrv();
  try {
    // Unknown email returns generic 200 with no devCode
    const unk = await postJson(`${base}/api/host/auth/request-code`, { email: 'nobody@gmail.com' });
    assert.equal(unk.status, 200);
    assert.equal(unk.json.ok, true);
    assert.equal(unk.json.devCode, undefined);

    // Mint a Host Year Pass for a real buyer email
    const yearKey = await srv.data.createKey({
      label: 'Host Year Pass',
      createdBy: 'billing:gumroad',
      tier: 'year',
      maxPlayers: 12,
      sessionHours: 12,
      expiresAt: Date.now() + 365 * 86400_000,
      reusable: true,
      maxConcurrentSessions: 1,
      buyerEmail: 'Taylor.Swift@gmail.com',
    });

    // Request code with normalized Gmail variation (dots/case ignored!)
    const reqCode = await postJson(`${base}/api/host/auth/request-code`, { email: 'taylorswift@gmail.com' });
    assert.equal(reqCode.status, 200);
    assert.match(String(reqCode.json.devCode || ''), /^\d{6}$/);

    // Verify valid code returns the pass
    const ver = await postJson(`${base}/api/host/auth/verify-code`, {
      email: 'taylorswift@gmail.com',
      code: reqCode.json.devCode,
    });
    assert.equal(ver.status, 200);
    assert.equal(ver.json.passes.length, 1);
    assert.equal(ver.json.passes[0].id, yearKey.id);
    assert.equal(ver.json.passes[0].maxPlayers, 12);

    // 5-attempt lockout test
    const req2 = await postJson(`${base}/api/host/auth/request-code`, { email: 'taylorswift@gmail.com' });
    assert.equal(req2.status, 200);
    for (let i = 0; i < 4; i++) {
      const bad = await postJson(`${base}/api/host/auth/verify-code`, { email: 'taylorswift@gmail.com', code: '000000' });
      assert.equal(bad.status, 401);
    }
    const locked = await postJson(`${base}/api/host/auth/verify-code`, { email: 'taylorswift@gmail.com', code: '000000' });
    assert.equal(locked.status, 429);
  } finally {
    await srv.close();
  }
});

test('Billing plans: Host Year ($29) and Annual Team & Venue ($299) added while legacy night/bundle remain webhook-compatible', () => {
  const plans = getPlans({
    CHECKOUT_URL_YEAR: 'https://gumroad.com/l/whisoo-year',
    CHECKOUT_URL_ORG_YEAR: 'https://gumroad.com/l/whisoo-org-year',
  });
  const visible = plans.filter((p) => !p.hiddenOnPage);
  assert.deepEqual(
    visible.map((p) => p.id),
    ['year', 'party', 'team', 'venue', 'org_year'],
  );
  assert.equal(findPlan('year').priceCents, 2900);
  assert.equal(findPlan('year').reusable, true);
  assert.equal(findPlan('org_year').priceCents, 29900);
  assert.equal(findPlan('org_year').maxPlayers, 40);
  assert.equal(findPlan('night').legacy, true);
  assert.equal(findPlan('bundle').legacy, true);

  const parsedYear = parseBillingWebhook(
    'gumroad',
    { sale_id: 'sale-yr-1', product_permalink: 'whisoo-year', email: 'buyer@example.com', price: '2900' },
    { GUMROAD_PERMALINK_YEAR: 'whisoo-year' },
  );
  assert.equal(parsedYear.planId, 'year');
});
