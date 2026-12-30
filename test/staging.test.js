import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

test('APP_ENV=staging sets X-Robots-Tag noindex, disables pricing/trials so only Admin can mint keys, and blocks bulk email blasts', async () => {
  const prevEnv = process.env.APP_ENV;
  const prevAdmin = process.env.ADMIN_KEY;
  const prevPricing = process.env.PRICING_ENABLED;
  process.env.APP_ENV = 'staging';
  process.env.ADMIN_KEY = 'staging-test-key';
  // Even if PRICING_ENABLED=true is accidentally set in env, staging MUST force pricing off!
  process.env.PRICING_ENABLED = 'true';

  const app = createAppServer({ store: new MemoryStore() });
  const port = await new Promise((resolve) => {
    app.httpServer.listen(0, '127.0.0.1', () => resolve(app.httpServer.address().port));
  });
  const base = `http://127.0.0.1:${port}`;

  try {
    const hRes = await fetch(`${base}/api/health`);
    assert.equal(hRes.status, 200);
    assert.equal(hRes.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(hRes.headers.get('x-whisoo-env'), 'staging');
    const hJson = await hRes.json();
    assert.equal(hJson.env, 'staging');

    // Staging robots.txt must disallow all crawlers
    const robotsRes = await fetch(`${base}/robots.txt`);
    assert.equal(robotsRes.status, 200);
    assert.match(await robotsRes.text(), /Disallow:\s*\//);

    // Public pricing MUST be disabled on staging
    const plansRes = await fetch(`${base}/api/billing/plans`);
    assert.equal(plansRes.status, 200);
    const plansJson = await plansRes.json();
    assert.equal(plansJson.pricingEnabled, false);
    assert.equal(plansJson.staging, true);
    assert.deepEqual(plansJson.plans, []);

    // Public webhook & self-serve trials MUST be blocked on staging
    const whRes = await fetch(`${base}/api/billing/webhook`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({}),
    });
    assert.equal(whRes.status, 403);

    const trRes = await fetch(`${base}/api/trial/claim`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ email: 'tester@example.com' }),
    });
    assert.equal(trRes.status, 403);

    // Log in as admin
    const login = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'staging-test-key' }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie')?.split(';')[0] || '';

    // Admin CAN still mint host keys on staging
    const mintRes = await fetch(`${base}/api/admin/action`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ type: 'createKeys', count: 1, label: 'Staging test pass' }),
    });
    assert.equal(mintRes.status, 200);
    const mintJson = await mintRes.json();
    assert.equal(mintJson.ok, true);
    assert.ok(mintJson.keys?.[0]?.id);

    // Bulk campaign send MUST be blocked on staging
    const bulk = await fetch(`${base}/api/admin/campaigns/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ templateId: 'new-game', segment: 'all_optin', vars: {} }),
    });
    assert.equal(bulk.status, 403);
    const bulkJson = await bulk.json();
    assert.match(bulkJson.error, /disabled on staging/i);
  } finally {
    app.httpServer.close();
    if (prevEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = prevEnv;
    if (prevAdmin === undefined) delete process.env.ADMIN_KEY;
    else process.env.ADMIN_KEY = prevAdmin;
    if (prevPricing === undefined) delete process.env.PRICING_ENABLED;
    else process.env.PRICING_ENABLED = prevPricing;
  }
});

test('public marketing, privacy, and support pages meet trademark hygiene and marketplace disclosure standards', () => {
  const mkt = fs.readFileSync(path.join(ROOT, 'public/marketing.html'), 'utf8');
  assert.match(mkt, /Play via Google Meet &amp; Zoom/i);
  assert.match(mkt, /Coming soon/i);
  assert.match(mkt, /More live mind-games in production/i);
  assert.equal(/Devil[’']s Plan/i.test(mkt), false, 'marketing.html must not infringe third-party TV show trademarks');
  assert.equal(/The Traitors/i.test(mkt), false, 'marketing.html must not cite third-party TV show trademarks');
  // Must NOT claim remote Zoom/Meet is live today in the FAQ
  assert.equal(/Can we run a session remotely over Zoom/i.test(mkt), false);

  const priv = fs.readFileSync(path.join(ROOT, 'public/privacy.html'), 'utf8');
  assert.match(priv, /Google Meet Add-on/i);
  assert.match(priv, /Zoom App/i);
  assert.match(priv, /x-zoom-app-context/i);

  const sup = fs.readFileSync(path.join(ROOT, 'public/support.html'), 'utf8');
  assert.match(sup, /Zoom App Marketplace/i);
  assert.match(sup, /\/privacy/);
});
