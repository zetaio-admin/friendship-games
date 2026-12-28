import test from 'node:test';
import assert from 'node:assert/strict';
import { createAnalyticsEngine, getPublicAnalyticsConfig } from '../src/analytics.js';
import { createAppServer } from '../src/server.js';
import { MemoryStore, SqliteStore } from '../src/core/store.js';

test('analytics engine tracks full visitor journeys, filters bots, ignores /admin, and exports CSV on SQLite', () => {
  const store = new SqliteStore({ path: ':memory:' });
  try {
    const an = createAnalyticsEngine(store, { secret: 'unit-test-salt' });
    const t0 = Date.now() - 120_000;

    // Bot traffic MUST be filtered out
    const botRes = an.record({
      event: 'page_view',
      path: '/',
      ua: 'Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)',
      ip: '66.249.66.1',
      now: t0,
    });
    assert.equal(botRes.recorded, false);

    // Admin visits MUST be ignored
    const admRes = an.record({
      event: 'page_view',
      path: '/admin',
      ua: 'Mozilla/5.0 Macintosh Chrome/130.0',
      ip: '1.2.3.4',
      now: t0,
    });
    assert.equal(admRes.recorded, false);

    // Visitor A: full conversion journey from Instagram -> game -> trial -> host
    const uaA = 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 Mobile/15E148';
    an.record({ event: 'page_view', path: '/', referrer: 'https://l.instagram.com/', utmSource: 'instagram', utmCampaign: 'launch', sessionId: 's_alpha', ip: '10.0.0.1', ua: uaA, theme: 'light', now: t0 });
    an.record({ event: 'scroll_50', path: '/', sessionId: 's_alpha', ip: '10.0.0.1', ua: uaA, theme: 'light', now: t0 + 10_000 });
    an.record({ event: 'game_select', path: '/', target: 'russian-roulette', sessionId: 's_alpha', ip: '10.0.0.1', ua: uaA, theme: 'light', now: t0 + 20_000 });
    an.record({ event: 'trial_open', path: '/', target: 'hero', sessionId: 's_alpha', ip: '10.0.0.1', ua: uaA, theme: 'light', now: t0 + 30_000 });
    an.record({ event: 'trial_claimed', path: '/', target: 'free-host-pass', sessionId: 's_alpha', ip: '10.0.0.1', ua: uaA, theme: 'light', now: t0 + 45_000 });
    an.record({ event: 'session_created', path: '/host', target: 'ABCD', sessionId: 's_alpha', ip: '10.0.0.1', ua: uaA, theme: 'light', now: t0 + 90_000 });

    // Visitor B: quick desktop bounce from direct
    const uaB = 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Chrome/131.0';
    an.record({ event: 'page_view', path: '/', sessionId: 's_beta', ip: '10.0.0.2', ua: uaB, theme: 'dark', now: t0 + 50_000 });

    const sum = an.summarize({ range: '7d' });
    assert.equal(sum.kpis.pageViews, 2);
    assert.equal(sum.kpis.uniqueVisitors, 2);
    assert.equal(sum.kpis.sessions, 2);
    assert.equal(sum.kpis.engagedSessions, 1);
    assert.equal(sum.kpis.engagementRate, 50);
    assert.equal(sum.kpis.trialClaims, 1);
    assert.equal(sum.kpis.roomsCreated, 1);
    assert.equal(sum.topGames[0].gameId, 'russian-roulette');
    assert.equal(sum.topSources[0].source, 'instagram');
    assert.equal(sum.journeys.length, 2);
    assert.equal(sum.journeys[0].sessionId, 's_alpha');
    assert.equal(sum.journeys[0].outcome, 'hosted');
    assert.equal(sum.journeys[0].durationSec, 90);
    assert.equal(sum.journeys[0].steps.length, 6);

    const csv = an.exportCsv({ range: '7d' });
    assert.match(csv, /^timestamp,visitor_id,session_id,event,path,target/);
    assert.match(csv, /russian-roulette/);
    assert.match(csv, /s_alpha/);
  } finally {
    store.close();
  }
});

test('external analytics config respects env vars and disables external beacons on staging', () => {
  const prod = getPublicAnalyticsConfig({
    APP_ENV: 'production',
    GA4_MEASUREMENT_ID: 'G-ABC123XYZ',
    CF_BEACON_TOKEN: 'cf-tok-1',
    POSTHOG_KEY: 'phc_test123',
  });
  assert.equal(prod.providers.ga4, 'G-ABC123XYZ');
  assert.equal(prod.providers.cloudflare, 'cf-tok-1');
  assert.equal(prod.providers.posthog.key, 'phc_test123');

  const stg = getPublicAnalyticsConfig({
    APP_ENV: 'staging',
    GA4_MEASUREMENT_ID: 'G-ABC123XYZ',
    CF_BEACON_TOKEN: 'cf-tok-1',
  });
  assert.equal(stg.externalDisabledOnStaging, true);
  assert.deepEqual(stg.providers, {});
});

test('HTTP analytics endpoints ingest beacons, guard /api/admin/analytics, and return journey summaries', async () => {
  const prevAdmin = process.env.ADMIN_KEY;
  process.env.ADMIN_KEY = 'analytics-admin-key';
  const app = createAppServer({ store: new MemoryStore() });
  const port = await new Promise((resolve) => {
    app.httpServer.listen(0, '127.0.0.1', () => resolve(app.httpServer.address().port));
  });
  const base = `http://127.0.0.1:${port}`;

  try {
    // Unauthenticated admin analytics must fail
    const unauth = await fetch(`${base}/api/admin/analytics`);
    assert.equal(unauth.status, 401);

    // Public beacon ingestion (JSON + text/plain sendBeacon)
    const b1 = await fetch(`${base}/api/analytics/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'User-Agent': 'Mozilla/5.0 (Macintosh) Chrome/131' },
      body: JSON.stringify({ event: 'page_view', path: '/', utmSource: 'x', sessionId: 's_http_1', theme: 'dark' }),
    });
    assert.equal(b1.status, 204);

    const b2 = await fetch(`${base}/api/analytics/event`, {
      method: 'POST',
      headers: { 'Content-Type': 'text/plain', 'User-Agent': 'Mozilla/5.0 (Macintosh) Chrome/131' },
      body: JSON.stringify({ event: 'game_select', path: '/', target: 'time-auction', sessionId: 's_http_1', theme: 'light' }),
    });
    assert.equal(b2.status, 204);

    // Admin login & inspect analytics
    const login = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'analytics-admin-key' }),
    });
    const cookie = login.headers.get('set-cookie')?.split(';')[0] || '';
    const sumRes = await fetch(`${base}/api/admin/analytics?range=7d`, { headers: { Cookie: cookie } });
    assert.equal(sumRes.status, 200);
    const sum = await sumRes.json();
    assert.equal(sum.ok, true);
    assert.equal(sum.kpis.pageViews, 1);
    assert.equal(sum.kpis.uniqueVisitors, 1);
    assert.equal(sum.topGames[0].gameId, 'time-auction');
    assert.equal(sum.journeys[0].steps.length, 2);

    const csvRes = await fetch(`${base}/api/admin/analytics.csv?range=7d`, { headers: { Cookie: cookie } });
    assert.equal(csvRes.status, 200);
    assert.match(await csvRes.text(), /time-auction/);
  } finally {
    app.httpServer.close();
    if (prevAdmin === undefined) delete process.env.ADMIN_KEY;
    else process.env.ADMIN_KEY = prevAdmin;
  }
});
