// Comprehensive unit + HTTP integration tests for Whisoo GTM Pricing & Funnel:
// - 5-tier pricing catalog ($5.99 / $15.99 / $19.99 / $69 / $99 90-day reusable)
// - Multi-use reusable Venue & Campus Season Pass key (vs single-use atomic keys)
// - SQLite schema migration for utm_content + ref_code on analytics_events
// - Gumroad Ping url_params attribution + /admin#analytics Closed-Window Cohorts & Creator Revenue Table
// - Step-2 enrichment (PATCH /api/leads/enrich) + instant founder alert for team/campus/venue/.edu/corporate
// - Upgraded runLifecycleEmailSweep (Day-1, Day-4, T-24h, Post-Night, Day-14) + Daily Resend budget guard
// - New campaign segments + Admin Extend Key +7d & Send VIP Key
// - P1 capture surfaces: /api/leads/team, /api/leads/later-host, /api/leads/waitlist + staging locks
// - Victory Podium Guest-to-Host Referral Bonus (+1 bonus 12p key on >=4 player activation)
import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.js';
import { MemoryStore, SqliteStore } from '../src/core/store.js';
import { createAnalyticsEngine } from '../src/analytics.js';
import { getPlans } from '../src/billing.js';
import { selectCampaignRecipients } from '../src/campaigns.js';
import { evaluateHighIntentLead, leadsToCsv } from '../src/leads.js';

const ADMIN_KEY = 'gtm-test-admin-key';
process.env.ADMIN_KEY = ADMIN_KEY;

function makeMockResend() {
  const sent = [];
  const fetchImpl = async (url, init) => {
    const body = JSON.parse(init?.body || '{}');
    sent.push({ url, body });
    return {
      ok: true,
      status: 200,
      json: async () => ({ id: `re_mock_${sent.length}` }),
      text: async () => `{"id":"re_mock_${sent.length}"}`,
    };
  };
  return { sent, fetchImpl };
}

const okMx = async () => [{ exchange: 'mx.validmail.test', priority: 10 }];

async function startEnv({ store = new MemoryStore(), extraEnv = {}, fetchImpl, serverOpts = {} } = {}) {
  const srv = createAppServer({
    store,
    quiet: true,
    disableLifecycleTimer: true,
    fetchImpl,
    resolveMx: okMx,
    env: {
      ...process.env,
      ADMIN_KEY,
      PRICING_ENABLED: 'true',
      RESEND_API_KEY: 're_test_gtm',
      EMAIL_FROM: 'Whisoo <hello@mail.whisoo.com>',
      EMAIL_CAMPAIGNS_ENABLED: 'true',
      REPLY_TO: 'hello@whisoo.com',
      PUBLIC_URL: 'https://play.whisoo.com',
      MARKETING_URL: 'https://whisoo.com',
      GUMROAD_WEBHOOK_SECRET: 'gum_gtm_secret',
      GUMROAD_PERMALINK_PARTY: 'whisoo-big-party',
      GUMROAD_PERMALINK_TEAM: 'whisoo-team-offsite',
      GUMROAD_PERMALINK_VENUE: 'whisoo-venue-season',
      CHECKOUT_URL_TEAM: 'https://whisoo.gumroad.com/l/whisoo-team-offsite',
      CHECKOUT_URL_VENUE: 'https://whisoo.gumroad.com/l/whisoo-venue-season',
      ...extraEnv,
    },
    trialIpMax: 20,
    trialSubnetMax: 20,
    trialFpMax: 20,
    trialBurstMax: 50,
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

test('5-tier pricing catalog exposes exact prices/specs and reusable 90-day Venue Season Pass works across multiple nights until expiry/revocation', async () => {
  const plans = getPlans({
    CHECKOUT_URL_NIGHT: 'https://whisoo.gumroad.com/l/night',
    CHECKOUT_URL_BUNDLE: 'https://whisoo.gumroad.com/l/bundle',
    CHECKOUT_URL_PARTY: 'https://whisoo.gumroad.com/l/party',
    CHECKOUT_URL_TEAM: 'https://whisoo.gumroad.com/l/team',
    CHECKOUT_URL_VENUE: 'https://whisoo.gumroad.com/l/venue',
  });
  assert.equal(plans.length, 7);
  assert.deepEqual(
    plans.map((p) => [p.id, p.priceCents, p.maxPlayers, p.keyValidDays, !!p.reusable]),
    [
      ['night', 599, 12, 180, false],
      ['bundle', 1599, 12, 365, false],
      ['year', 2900, 12, 365, true],
      ['party', 1999, 40, 180, false],
      ['team', 6900, 40, 365, false],
      ['venue', 9900, 40, 90, true],
      ['org_year', 29900, 40, 365, true],
    ],
  );

  const mock = makeMockResend();
  const env = await startEnv({ fetchImpl: mock.fetchImpl });
  try {
    // Gumroad Ping for Venue Season Pass mints 1 reusable 90-day key + captures url_params attribution
    const form = new URLSearchParams({
      sale_id: 'VENUE_SALE_01',
      product_permalink: 'https://whisoo.gumroad.com/l/whisoo-venue-season',
      email: 'events@coliving.io',
      price: '9900',
      refunded: 'false',
      'url_params[whisoo_src]': 'youtube',
      'url_params[whisoo_med]': 'creator',
      'url_params[whisoo_camp]': 'seed_q1_2027',
      'url_params[whisoo_content]': 'actualol',
      'url_params[whisoo_ref]': 'creator_actualol',
    }).toString();

    const wh = await fetch(`${env.url}/api/billing/webhook?gumroad_secret=gum_gtm_secret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: form,
    });
    assert.equal(wh.status, 200);
    const claim = await req(env.url, '/api/billing/claim?order=gumroad:VENUE_SALE_01', { method: 'GET' });
    assert.equal(claim.status, 200);
    assert.equal(claim.json.keys.length, 1);
    assert.equal(claim.json.keys[0].reusable, true);
    assert.equal(claim.json.keys[0].maxPlayers, 40);
    const venueKeyId = claim.json.keys[0].id;

    // Night 1: Host opens room #1 with reusable key
    const n1 = await req(env.url, '/api/host/create', {
      body: { creationKey: venueKeyId, hostName: 'Venue Host', sessionName: 'Tuesday Mixer' },
    });
    assert.equal(n1.status, 200);
    assert.equal(n1.json.session.maxPlayers, 40);

    // Concurrent room while Night 1 is still active is blocked (1 active room per reusable pass)
    const conc = await req(env.url, '/api/host/create', {
      body: { creationKey: venueKeyId, hostName: 'Venue Host 2', sessionName: 'Overlap' },
    });
    assert.equal(conc.status, 409);

    // Close Night 1 -> Night 2 (new browser/cookie) opens room #2 cleanly!
    const s1 = await env.srv.data.getSession(n1.json.session.id);
    s1.closedAt = Date.now();
    await env.srv.data.saveSession(s1);

    const n2 = await req(env.url, '/api/host/create', {
      body: { creationKey: venueKeyId, hostName: 'Venue Host 2', sessionName: 'Friday Mixer' },
    });
    assert.equal(n2.status, 200);
    assert.notEqual(n2.json.session.code, n1.json.session.code);

    const keyDoc = await env.srv.data.getKey(venueKeyId);
    assert.equal(keyDoc.useCount, 2);
    assert.equal(keyDoc.usedAt, null, 'reusable key must not lock via usedAt');
    assert.equal(keyDoc.sessionIds.length, 2);

    // Expired reusable key is rejected
    keyDoc.expiresAt = Date.now() - 1000;
    await env.srv.data.saveKey(keyDoc);
    const expiredAttempt = await req(env.url, '/api/host/create', {
      body: { creationKey: venueKeyId, hostName: 'Late Host', sessionName: 'Expired Night' },
    });
    assert.equal(expiredAttempt.status, 403);
    assert.match(expiredAttempt.json.error, /expired/i);

    // Revoked reusable key is rejected even if not expired
    keyDoc.expiresAt = Date.now() + 86400000;
    keyDoc.revokedAt = Date.now();
    await env.srv.data.saveKey(keyDoc);
    const revokedAttempt = await req(env.url, '/api/host/create', {
      body: { creationKey: venueKeyId, hostName: 'Revoked Host', sessionName: 'Blocked Night' },
    });
    assert.equal(revokedAttempt.status, 403);
  } finally {
    await env.close();
  }
});

test('SQLite analytics_events migrates legacy schema safely to add utm_content and ref_code', () => {
  const store = new SqliteStore({ path: ':memory:' });
  try {
    // Simulate pre-existing production table WITHOUT utm_content or ref_code
    store.db.exec(`
      CREATE TABLE analytics_events (
        id INTEGER PRIMARY KEY AUTOINCREMENT,
        ts INTEGER NOT NULL,
        visitor_id TEXT NOT NULL,
        session_id TEXT NOT NULL,
        event TEXT NOT NULL,
        path TEXT NOT NULL,
        target TEXT NOT NULL DEFAULT '',
        referrer TEXT NOT NULL DEFAULT '',
        utm_source TEXT NOT NULL DEFAULT '',
        utm_medium TEXT NOT NULL DEFAULT '',
        utm_campaign TEXT NOT NULL DEFAULT '',
        device TEXT NOT NULL DEFAULT 'desktop',
        theme TEXT NOT NULL DEFAULT 'dark',
        meta TEXT NOT NULL DEFAULT ''
      );
    `);

    const an = createAnalyticsEngine(store, { secret: 'mig-test' });
    const rec = an.record({
      event: 'podium_cta_claimed',
      path: '/play',
      target: 'podium-guest-pass',
      utmSource: 'in_room',
      utmMedium: 'podium',
      utmCampaign: 'guest_to_host',
      utmContent: 'winner_card',
      refCode: 'host_room_42',
      sessionId: 's_mig_1',
      ip: '10.0.0.5',
      ua: 'Mozilla/5.0 Chrome/131',
    });
    assert.equal(rec.recorded, true);

    const sum = an.summarize({ range: '7d' });
    assert.equal(sum.topContent[0].utmContent, 'winner_card');
    assert.equal(sum.topContent[0].refCode, 'host_room_42');
    const csv = an.exportCsv({ range: '7d' });
    assert.match(csv, /utm_content,ref_code/);
    assert.match(csv, /winner_card/);
    assert.match(csv, /host_room_42/);
  } finally {
    store.close();
  }
});

test('Step-2 enrichment (PATCH /api/leads/enrich), founder alert routing, Closed-Window Cohorts, and Source/Creator Revenue table', async () => {
  const mock = makeMockResend();
  const env = await startEnv({ fetchImpl: mock.fetchImpl });
  try {
    // High-intent classifier unit checks
    assert.equal(evaluateHighIntentLead({ email: 'sarah@gmail.com', leadSegment: 'friends' }).highIntent, false);
    assert.equal(evaluateHighIntentLead({ email: 'sarah@gmail.com', leadSegment: 'team' }).highIntent, true);
    assert.equal(evaluateHighIntentLead({ email: 'ra@stanford.edu', leadSegment: '' }).highIntent, true);
    assert.equal(evaluateHighIntentLead({ email: 'ops@acme.io', leadSegment: '' }).highIntent, true);

    // 1) Freemail user claims trial -> NO founder alert yet
    const c1 = await req(env.url, '/api/trial/claim', {
      body: {
        email: 'friendhost@gmail.com',
        marketingOptIn: true,
        utmSource: 'tiktok',
        utmMedium: 'creator',
        utmCampaign: 'seed_q1',
        utmContent: 'games4two',
        refCode: 'g42',
        deviceId: 'dev_enrich_0001',
      },
    });
    assert.equal(c1.status, 200);
    assert.equal(mock.sent.length, 1, 'only trial pass email sent for freemail lead');

    // 2) Enriching with leadSegment=team + heardFrom triggers instant founder alert to hello@whisoo.com!
    const enrich = await req(env.url, '/api/leads/enrich', {
      method: 'PATCH',
      body: {
        leadToken: c1.json.leadToken,
        leadSegment: 'team',
        heardFrom: 'tiktok_reels',
        heardFromDetail: '@games4two',
      },
    });
    assert.equal(enrich.status, 200);
    assert.equal(enrich.json.leadSegment, 'team');
    assert.equal(enrich.json.heardFrom, 'tiktok_reels: @games4two');
    assert.equal(mock.sent.length, 2, 'founder alert sent when segment upgraded to team');
    assert.deepEqual(mock.sent[1].body.to, ['hello@whisoo.com']);
    assert.match(mock.sent[1].body.subject, /\[Whisoo Lead\]/i);

    // 3) .edu user claims trial -> instant founder alert fires immediately on claim
    const c2 = await req(env.url, '/api/trial/claim', {
      body: {
        email: 'dormra@umich.edu',
        marketingOptIn: true,
        utmSource: 'reddit',
        utmCampaign: 'sub_ra',
        deviceId: 'dev_enrich_0002',
      },
    });
    assert.equal(c2.status, 200);
    const founderAlerts = mock.sent.filter((m) => m.body.to?.[0] === 'hello@whisoo.com');
    assert.equal(founderAlerts.length, 2, '.edu lead triggers immediate founder alert');

    // Simulate lead 2 having a closed 14d observation window that activated and paid
    const lead2 = await env.srv.data.getLead('dormra@umich.edu');
    lead2.createdAt = Date.now() - 20 * 86400000;
    lead2.keyExpiresAt = Date.now() - 6 * 86400000;
    lead2.sessionCreatedAt = Date.now() - 18 * 86400000;
    lead2.activatedAt = Date.now() - 18 * 86400000;
    lead2.maxSessionPlayers = 18;
    await env.srv.data.saveLead(lead2);

    // Gumroad Ping for Team Pass ($69) attributed to creator games4two + buyer friendhost@gmail.com
    const gumBody = new URLSearchParams({
      sale_id: 'TEAM_SALE_69',
      product_permalink: 'https://whisoo.gumroad.com/l/whisoo-team-offsite',
      email: 'friendhost@gmail.com',
      price: '6900',
      refunded: 'false',
      'url_params[whisoo_src]': 'tiktok',
      'url_params[whisoo_camp]': 'seed_q1',
      'url_params[whisoo_content]': 'games4two',
      'url_params[whisoo_ref]': 'g42',
    }).toString();
    const whRes = await fetch(`${env.url}/api/billing/webhook?gumroad_secret=gum_gtm_secret`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
      body: gumBody,
    });
    assert.equal(whRes.status, 200);

    // Admin analytics returns Closed-Window Cohorts + Source/Creator Revenue table
    const adm = await req(env.url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    const anRes = await req(env.url, '/api/admin/analytics?range=30d', { method: 'GET', cookie: adm.cookie });
    assert.equal(anRes.status, 200);
    assert.equal(anRes.json.cohorts.closedTotal, 1);
    assert.equal(anRes.json.cohorts.closedActivated, 1);
    assert.equal(anRes.json.cohorts.closedActivationRate, 100);
    assert.equal(anRes.json.cohorts.pendingTotal, 1);
    assert.equal(anRes.json.cohorts.pendingPaid, 1);
    assert.equal(anRes.json.totalRevenueCents, 6900);

    const creatorRow = anRes.json.attributionTable.find((r) => r.utmContent === 'games4two');
    assert.ok(creatorRow, 'creator attribution row must appear');
    assert.equal(creatorRow.paidOrders, 1);
    assert.equal(creatorRow.revenueCents, 6900);
    assert.equal(creatorRow.refCode, 'g42');

    // CSV export includes all new attribution & enrichment columns
    const csv = leadsToCsv([await env.srv.data.getLead('friendhost@gmail.com')]);
    assert.match(csv, /utm_content,ref_code/);
    assert.match(csv, /games4two/);
    assert.match(csv, /6900/);
  } finally {
    await env.close();
  }
});

test('Lifecycle sweep runs Day-1, Day-4, T-24h, Day-14 AND enforces daily Resend budget guard to protect transactional headroom', async () => {
  const mock = makeMockResend();
  // Daily limit 5, reserve 3 for transactional => max 2 total sends before lifecycle pauses!
  const env = await startEnv({
    fetchImpl: mock.fetchImpl,
    serverOpts: { resendDailyLimit: 5, resendTransactionalReserve: 3 },
  });
  try {
    const baseNow = Date.now();
    // Claim 1 trial (consumes 1 transactional slot on Day 0)
    const c1 = await req(env.url, '/api/trial/claim', {
      body: { email: 'alice.life@gmail.com', marketingOptIn: true, deviceId: 'dev_life_0001' },
    });
    assert.equal(c1.status, 200);
    await req(env.url, '/api/leads/enrich', {
      method: 'PATCH',
      body: { leadToken: c1.json.leadToken, leadSegment: 'friends' },
    });

    // Non-opted-in trial lead must NEVER receive commercial Day-1, Day-4, Post-Night, or Day-14 emails (only T-24h expiry)
    const noOptClaim = await req(env.url, '/api/trial/claim', {
      body: { email: 'noopt.life@gmail.com', marketingOptIn: false, deviceId: 'dev_life_noopt' },
    });
    assert.equal(noOptClaim.status, 200);

    // Day +1 (new UTC day): Day-1 Lineup email fires ONLY for opted-in alice!
    const day1Ts = baseNow + 26 * 3600 * 1000;
    const s1 = await env.srv.runLifecycleEmailSweep(day1Ts);
    assert.equal(s1.day1Sent, 1);
    assert.match(mock.sent[mock.sent.length - 1].body.subject, /opener/i);

    // Day +4 (new UTC day): Day-4 Date-Extension Rescue fires ONLY for opted-in alice!
    const day4Ts = baseNow + 4 * 86400000 + 2 * 3600 * 1000;
    const s4 = await env.srv.runLifecycleEmailSweep(day4Ts);
    assert.equal(s4.midRescueSent, 1);
    assert.match(mock.sent[mock.sent.length - 1].body.subject, /extend your pass/i);

    // Day +13.5 (within 24h of 14d expiry): Strictly transactional T-24h expiry reminder fires for BOTH leads!
    const day13Ts = baseNow + 13 * 86400000 + 12 * 3600 * 1000;
    const s13 = await env.srv.runLifecycleEmailSweep(day13Ts);
    assert.equal(s13.remindersSent, 2);

    // Day +15 (opted-in non-buyer): Day-14 Win-Back fires ONLY for opted-in alice!
    const day15Ts = baseNow + 15 * 86400000;
    const s15 = await env.srv.runLifecycleEmailSweep(day15Ts);
    assert.equal(s15.winbackSent, 1);
    assert.match(mock.sent[mock.sent.length - 1].body.subject, /birthday, dorm night, or team social/i);

    // Now verify daily Resend budget guard: pre-fill 2 sends on Day +20 so lifecycle cap (5 - 3 = 2) is reached!
    const day20Ts = baseNow + 20 * 86400000;
    await env.srv.data.recordDailyEmailSend('transactional', 2, day20Ts);
    // Add a fresh opted-in lead eligible for Day-14 win-back on day20Ts
    await env.srv.data.saveLead({
      canonicalEmail: 'bob.budget@gmail.com',
      email: 'bob.budget@gmail.com',
      leadType: 'trial',
      marketingOptIn: true,
      createdAt: baseNow,
      unsubscribeToken: 'unsub_bob',
      leadToken: 'tok_bob',
    });
    const blockedSweep = await env.srv.runLifecycleEmailSweep(day20Ts);
    assert.equal(blockedSweep.winbackSent, 0, 'lifecycle must pause when transactional headroom reserve is reached');
    assert.equal(blockedSweep.budgetSkipped, 1);

    // Meanwhile, instant Free Host Pass transactional claim STILL succeeds!
    const instantClaim = await req(env.url, '/api/trial/claim', {
      body: { email: 'carol.instant@gmail.com', deviceId: 'dev_life_0002' },
    });
    assert.equal(instantClaim.status, 200);
  } finally {
    await env.close();
  }
});

test('P1 capture surfaces (team kit, later_host without burning key, remote_waitlist), new segments, admin extendLeadKey, and staging guards', async () => {
  const mock = makeMockResend();
  const env = await startEnv({ fetchImpl: mock.fetchImpl });
  try {
    // 1) Team Kit (/api/leads/team): sends Run-of-Show + preview key + instant founder alert
    const teamRes = await req(env.url, '/api/leads/team', {
      body: {
        email: 'people@startup.io',
        name: 'Dana',
        organization: 'Startup Labs',
        leadSegment: 'team',
        groupSize: '20-40',
        eventDate: '2027-02-15',
        utmSource: 'outbound',
        utmCampaign: 'corp_q1',
      },
    });
    assert.equal(teamRes.status, 200);
    assert.equal(teamRes.json.previewIncluded, true);
    const teamLead = await env.srv.data.getLead('people@startup.io');
    assert.equal(teamLead.leadType, 'team_kit');
    assert.equal(teamLead.organization, 'Startup Labs');
    assert.equal(teamLead.marketingOptIn, false, 'team kit must default marketingOptIn to false unless explicitly checked');
    assert.ok(mock.sent.some((m) => m.body.to?.[0] === 'people@startup.io' && /Run-of-Show/i.test(m.body.subject)));
    assert.ok(mock.sent.some((m) => m.body.to?.[0] === 'hello@whisoo.com' && /Startup Labs/i.test(m.body.subject)));

    // 2) Later Host (/api/leads/later-host): sends Cheat Sheet WITHOUT burning a key and defaults marketingOptIn to false
    const laterRes = await req(env.url, '/api/leads/later-host', {
      body: { email: 'planner@gmail.com', utmSource: 'reddit' },
    });
    assert.equal(laterRes.status, 200);
    const laterLead = await env.srv.data.getLead('planner@gmail.com');
    assert.equal(laterLead.leadType, 'later_host');
    assert.equal(laterLead.marketingOptIn, false, 'later_host must default marketingOptIn to false');
    assert.equal(laterLead.keyId, undefined, 'later_host must NOT burn a trial key yet');

    // Later, that same planner CAN activate their Free Host Pass cleanly!
    const activateRes = await req(env.url, '/api/trial/claim', {
      body: { email: 'planner@gmail.com', deviceId: 'dev_later_0001' },
    });
    assert.equal(activateRes.status, 200);
    const activatedLead = await env.srv.data.getLead('planner@gmail.com');
    assert.ok(activatedLead.keyId, 'later_host upgraded smoothly to an active pass key');

    // 3) Remote Waitlist (/api/leads/waitlist): sets waitlistOptIn=true, keeps marketingOptIn=false by default
    const waitRes = await req(env.url, '/api/leads/waitlist', {
      body: { email: 'remote.team@gmail.com', groupSize: '10-25' },
    });
    assert.equal(waitRes.status, 200);
    const waitLead = await env.srv.data.getLead('remoteteam@gmail.com');
    assert.equal(waitLead.leadType, 'remote_waitlist');
    assert.equal(waitLead.groupSize, '10-25');
    assert.equal(waitLead.waitlistOptIn, true);
    assert.equal(waitLead.marketingOptIn, false);

    // 4) Campaign segment filters cover all new segments (marketingOptIn enforced; waitlist allows single-purpose waitlistOptIn)
    const allLeads = [
      teamLead,
      { email: 'team-optin@startup.io', marketingOptIn: true, leadSegment: 'team', leadType: 'team_kit' },
      { email: 'campus@gmail.com', marketingOptIn: true, leadSegment: 'campus', leadType: 'trial' },
      { email: 'later2@gmail.com', marketingOptIn: true, leadType: 'later_host' },
      waitLead,
      { email: 'guest@gmail.com', marketingOptIn: true, leadType: 'podium_guest' },
    ];
    assert.deepEqual(selectCampaignRecipients({ segment: 'team_leads', leads: allLeads }).map((r) => r.email), ['team-optin@startup.io']);
    assert.deepEqual(selectCampaignRecipients({ segment: 'campus_venue', leads: allLeads }).map((r) => r.email), ['campus@gmail.com']);
    assert.deepEqual(selectCampaignRecipients({ segment: 'later_hosts', leads: allLeads }).map((r) => r.email), ['later2@gmail.com']);
    assert.deepEqual(selectCampaignRecipients({ segment: 'remote_waitlist', leads: allLeads }).map((r) => r.email), ['remote.team@gmail.com']);
    assert.deepEqual(selectCampaignRecipients({ segment: 'podium_guests', leads: allLeads }).map((r) => r.email), ['guest@gmail.com']);

    // 5) Admin 1-click Extend Key +7d & Send VIP Key
    const adm = await req(env.url, '/api/admin/login', { body: { key: ADMIN_KEY } });
    const oldExp = activatedLead.keyExpiresAt;
    const ext = await req(env.url, '/api/admin/action', {
      cookie: adm.cookie,
      body: { type: 'extendLeadKey', canonicalEmail: 'planner@gmail.com', days: 7 },
    });
    assert.equal(ext.status, 200);
    assert.ok(ext.json.expiresAt >= oldExp + 6.9 * 86400000);
    const updatedKey = await env.srv.data.getKey(activatedLead.keyId);
    assert.equal(updatedKey.trialEndsAt || updatedKey.expiresAt, ext.json.expiresAt);

    const vip = await req(env.url, '/api/admin/action', {
      cookie: adm.cookie,
      body: { type: 'sendVipKey', canonicalEmail: 'people@startup.io' },
    });
    assert.equal(vip.status, 200);
    assert.equal(vip.json.key.maxPlayers, 40);
    assert.equal(vip.json.emailed, true);
  } finally {
    await env.close();
  }

  // 6) Staging environment locks ALL new P1 lead capture & enrichment endpoints with 403
  const stgEnv = await startEnv({ fetchImpl: mock.fetchImpl, extraEnv: { APP_ENV: 'staging' } });
  try {
    assert.equal((await req(stgEnv.url, '/api/leads/enrich', { method: 'PATCH', body: { leadToken: 'x' } })).status, 403);
    assert.equal((await req(stgEnv.url, '/api/leads/team', { body: { email: 'a@b.com' } })).status, 403);
    assert.equal((await req(stgEnv.url, '/api/leads/later-host', { body: { email: 'a@b.com' } })).status, 403);
    assert.equal((await req(stgEnv.url, '/api/leads/waitlist', { body: { email: 'a@b.com' } })).status, 403);
  } finally {
    await stgEnv.close();
  }
});

test('Victory Podium Guest-to-Host Referral Bonus awards +1 bonus 12p Game Night Key exactly once when referred guest hosts >=4 players', async () => {
  const mock = makeMockResend();
  const env = await startEnv({ fetchImpl: mock.fetchImpl });
  try {
    // 1) Original Host A claims a Free Host Pass and opens a room
    const hostClaim = await req(env.url, '/api/trial/claim', {
      body: { email: 'orig.host@gmail.com', marketingOptIn: true, deviceId: 'dev_ref_host_001' },
    });
    assert.equal(hostClaim.status, 200);
    const hostLead = await env.srv.data.getLead('orighost@gmail.com');
    const hostRoom = await req(env.url, '/api/host/create', {
      body: { creationKey: hostLead.keyId, hostName: 'HostA', sessionName: 'Saturday Night' },
    });
    assert.equal(hostRoom.status, 200);
    const origSessionId = hostRoom.json.session.id;

    // 2) Guest B taps Victory Podium CTA -> claims podium_guest pass linked to origSessionId
    const guestClaim = await req(env.url, '/api/leads/trial', {
      body: {
        email: 'guest.beta@gmail.com',
        leadType: 'podium_guest',
        marketingOptIn: true,
        utmSource: 'in_room',
        utmMedium: 'podium',
        utmCampaign: 'guest_to_host',
        referredBySessionId: origSessionId,
        deviceId: 'dev_ref_guest_002',
      },
    });
    assert.equal(guestClaim.status, 200);
    const guestLead = await env.srv.data.getLead('guestbeta@gmail.com');
    assert.equal(guestLead.leadType, 'podium_guest');
    assert.equal(guestLead.referredByLeadId, 'orighost@gmail.com');

    // 3) Guest B opens their own room
    const guestRoom = await req(env.url, '/api/host/create', {
      body: { creationKey: guestLead.keyId, hostName: 'GuestB', sessionName: 'Next Friday' },
    });
    assert.equal(guestRoom.status, 200);
    const guestCode = guestRoom.json.session.code;

    // 4) Players 1–3 join -> NO bonus key awarded yet
    for (let i = 1; i <= 3; i++) {
      const jr = await req(env.url, '/api/join', {
        body: { code: guestCode, name: `Friend${i}`, winningPhrase: `Win ${i}` },
      });
      assert.equal(jr.status, 200);
    }
    await new Promise((r) => setTimeout(r, 30));
    let refreshedGuest = await env.srv.data.getLead('guestbeta@gmail.com');
    assert.equal(refreshedGuest.referralBonusAwardedAt, null, 'must require >=4 players before awarding bonus');

    // 5) Player 4 joins -> triggers automatic +1 bonus 12p Game Night Key for Host A!
    const p4 = await req(env.url, '/api/join', {
      body: { code: guestCode, name: 'Friend4', winningPhrase: 'Win 4' },
    });
    assert.equal(p4.status, 200);
    await new Promise((r) => setTimeout(r, 40));

    refreshedGuest = await env.srv.data.getLead('guestbeta@gmail.com');
    assert.ok(refreshedGuest.referralBonusAwardedAt, 'referral bonus must be awarded at 4 players');
    assert.ok(refreshedGuest.referralBonusKeyId);

    const bonusKey = await env.srv.data.getKey(refreshedGuest.referralBonusKeyId);
    assert.ok(bonusKey);
    assert.equal(bonusKey.maxPlayers, 12);
    assert.equal(bonusKey.sessionHours, 12);
    assert.equal(bonusKey.buyerEmail, 'orig.host@gmail.com');

    const bonusEmail = mock.sent.find(
      (m) => m.body.to?.[0] === 'orig.host@gmail.com' && /bonus 12-player/i.test(m.body.subject || ''),
    );
    assert.ok(bonusEmail, 'original host must receive bonus 12p key email');
    assert.ok(bonusEmail.body.html.includes(bonusKey.id));

    // 6) Player 5 joins -> idempotent: must NOT award a second bonus key!
    const p5 = await req(env.url, '/api/join', {
      body: { code: guestCode, name: 'Friend5', winningPhrase: 'Win 5' },
    });
    assert.equal(p5.status, 200);
    await new Promise((r) => setTimeout(r, 30));
    const refreshedHost = await env.srv.data.getLead('orighost@gmail.com');
    assert.equal(refreshedHost.referralCount, 1);
  } finally {
    await env.close();
  }
});
