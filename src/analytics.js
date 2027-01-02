// Privacy-first, zero-cookie, first-party website analytics & visitor journey engine.
// Uses an indexed SQLite table (`analytics_events`) on SqliteStore (0 npm deps, <1ms)
// with an automatic in-memory fallback on MemoryStore (local dev / tests).
//
// - Zero PII stored: visitor_id is a daily-salted SHA-256 hash of IP + User-Agent.
// - Filters automated bots/crawlers automatically so counts reflect real visitors.
// - Tracks full step-by-step visitor journeys across landing -> trial/buy -> host -> game.
// - Auto-prunes events older than 90 days to keep SQLite & R2 backups tiny.

import crypto from 'node:crypto';

const BOT_UA_RE =
  /bot|crawler|spider|slurp|bingpreview|facebookexternalhit|whatsapp|telegrambot|discordbot|slackbot|linkedinbot|embedly|quora|pinterest|curl\/|wget\/|python-requests|go-http-client|headlesschrome|lighthouse|pingdom|uptimerobot|statuscake|datadog|ahrefs|semrush|mj12bot|dotbot|bytespider|petalbot|yandex|baidu/i;

const ALLOWED_EVENTS = new Set([
  'page_view',
  'scroll_50',
  'game_select',
  'sim_interact',
  'demo_open',
  'demo_start',
  'demo_complete',
  'demo_cta',
  'demo_time_auction',
  'pricing_view',
  'host_otp_requested',
  'host_otp_verified',
  'trial_open',
  'trial_claimed',
  'phone_captured',
  'segment_selected',
  'heard_from_saved',
  'team_lead_submitted',
  'later_host_saved',
  'waitlist_joined',
  'podium_cta_shown',
  'podium_cta_claimed',
  'referral_key_awarded',
  'buy_click',
  'cta_host',
  'cta_join',
  'session_created',
  'player_joined',
  'game_started',
  'game_finished',
  'paid_pass_bought',
  'theme_toggle',
  'click',
]);

const RETENTION_MS = 90 * 24 * 60 * 60 * 1000;
const MAX_MEMORY_EVENTS = 25000;

function cleanStr(v, max = 120) {
  return String(v ?? '')
    .replace(/[\r\n\t]+/g, ' ')
    .trim()
    .slice(0, max);
}

export function cleanPath(raw) {
  let s = cleanStr(raw, 160);
  if (!s) return '/';
  try {
    if (/^https?:\/\//i.test(s)) s = new URL(s).pathname;
  } catch {}
  s = s.split('?')[0].split('#')[0] || '/';
  if (!s.startsWith('/')) s = '/' + s;
  if (s.length > 1 && s.endsWith('/')) s = s.slice(0, -1);
  if (s === '/marketing.html' || s === '/index.html') return '/';
  if (s.endsWith('.html')) s = s.slice(0, -5) || '/';
  return s.slice(0, 120);
}

export function cleanReferrerHost(raw, selfHosts = []) {
  const s = cleanStr(raw, 300);
  if (!s) return 'direct';
  try {
    const u = new URL(/^https?:\/\//i.test(s) ? s : `https://${s}`);
    const host = u.hostname.toLowerCase().replace(/^www\./, '');
    if (!host) return 'direct';
    const selfSet = new Set(['whisoo.com', 'play.whisoo.com', 'staging.whisoo.com', 'localhost', '127.0.0.1', ...selfHosts]);
    if (selfSet.has(host)) return 'internal';
    return host.slice(0, 80);
  } catch {
    return 'direct';
  }
}

export function detectDevice(ua = '', hint = '') {
  const h = cleanStr(hint, 20).toLowerCase();
  if (h === 'mobile' || h === 'tablet' || h === 'desktop' || h === 'tv') return h;
  const s = String(ua || '');
  if (/smart-tv|smarttv|appletv|googletv|hbbtv|tizen|web0s|crkey|roku|aft[a-z]/i.test(s)) return 'tv';
  if (/ipad|tablet|playbook|silk|(android(?!.*mobi))/i.test(s)) return 'tablet';
  if (/mobi|iphone|ipod|android|blackberry|iemobile|opera mini/i.test(s)) return 'mobile';
  return 'desktop';
}

export function isBotUserAgent(ua = '') {
  const s = String(ua || '').trim();
  if (!s) return false;
  return BOT_UA_RE.test(s);
}

export function dailyVisitorHash(ip = '', ua = '', now = Date.now(), secret = 'whisoo-analytics') {
  const day = new Date(now).toISOString().slice(0, 10);
  return crypto
    .createHash('sha256')
    .update(`${secret}|${day}|${String(ip || '')}|${String(ua || '').slice(0, 180)}`)
    .digest('hex')
    .slice(0, 16);
}

export function rangeToSinceMs(range = '7d', now = Date.now()) {
  const r = String(range || '7d').toLowerCase();
  if (r === '24h' || r === '1d') return now - 24 * 60 * 60 * 1000;
  if (r === '7d') return now - 7 * 24 * 60 * 60 * 1000;
  if (r === '30d') return now - 30 * 24 * 60 * 60 * 1000;
  if (r === '90d') return now - 90 * 24 * 60 * 60 * 1000;
  return 0; // 'all'
}

export function createAnalyticsEngine(store, { secret = '' } = {}) {
  const db = store && store.db ? store.db : null;
  const mem = [];
  let lastPrune = 0;
  const salt = secret || process.env.ADMIN_KEY || 'whisoo-analytics-v1';

  let stmtInsert = null;
  let stmtSince = null;
  let stmtPrune = null;

  if (db) {
    db.exec(`
      CREATE TABLE IF NOT EXISTS analytics_events (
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
        utm_content TEXT NOT NULL DEFAULT '',
        ref_code TEXT NOT NULL DEFAULT '',
        device TEXT NOT NULL DEFAULT 'desktop',
        theme TEXT NOT NULL DEFAULT 'dark',
        meta TEXT NOT NULL DEFAULT ''
      );
      CREATE INDEX IF NOT EXISTS idx_ae_ts ON analytics_events(ts);
      CREATE INDEX IF NOT EXISTS idx_ae_sid ON analytics_events(session_id, ts);
      CREATE INDEX IF NOT EXISTS idx_ae_event ON analytics_events(event, ts);
    `);
    // Safe idempotent schema migration for pre-existing SQLite databases.
    const cols = new Set(db.prepare('PRAGMA table_info(analytics_events)').all().map((c) => c.name));
    if (!cols.has('utm_content')) {
      db.exec(`ALTER TABLE analytics_events ADD COLUMN utm_content TEXT NOT NULL DEFAULT ''`);
    }
    if (!cols.has('ref_code')) {
      db.exec(`ALTER TABLE analytics_events ADD COLUMN ref_code TEXT NOT NULL DEFAULT ''`);
    }
    stmtInsert = db.prepare(`
      INSERT INTO analytics_events
        (ts, visitor_id, session_id, event, path, target, referrer, utm_source, utm_medium, utm_campaign, utm_content, ref_code, device, theme, meta)
      VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
    `);
    stmtSince = db.prepare(`
      SELECT ts, visitor_id, session_id, event, path, target, referrer, utm_source, utm_medium, utm_campaign, utm_content, ref_code, device, theme, meta
      FROM analytics_events
      WHERE ts >= ?
      ORDER BY ts ASC
    `);
    stmtPrune = db.prepare(`DELETE FROM analytics_events WHERE ts < ?`);
  }

  function maybePrune(now) {
    if (now - lastPrune < 6 * 60 * 60 * 1000) return;
    lastPrune = now;
    const cutoff = now - RETENTION_MS;
    if (stmtPrune) {
      try {
        stmtPrune.run(cutoff);
      } catch {}
    } else if (mem.length > MAX_MEMORY_EVENTS) {
      mem.splice(0, mem.length - MAX_MEMORY_EVENTS);
    }
  }

  function record({
    event = 'page_view',
    path = '/',
    target = '',
    referrer = '',
    utmSource = '',
    utmMedium = '',
    utmCampaign = '',
    utmContent = '',
    refCode = '',
    sessionId = '',
    visitorId = '',
    ip = '',
    ua = '',
    device = '',
    theme = 'dark',
    meta = '',
    now = Date.now(),
    ignoreBot = true,
  } = {}) {
    if (ignoreBot && isBotUserAgent(ua)) return { recorded: false, reason: 'bot' };
    const ev = cleanStr(event, 40).toLowerCase();
    if (!ALLOWED_EVENTS.has(ev)) return { recorded: false, reason: 'unknown_event' };

    const p = cleanPath(path);
    // Never pollute public traffic stats with admin pages
    if (p.startsWith('/admin')) return { recorded: false, reason: 'admin_ignored' };

    const vid = cleanStr(visitorId, 32) || dailyVisitorHash(ip, ua, now, salt);
    const sid = cleanStr(sessionId, 40) || `s_${vid}`;
    const ref = cleanReferrerHost(referrer);
    const uSrc = cleanStr(utmSource, 60).toLowerCase();
    const uMed = cleanStr(utmMedium, 60).toLowerCase();
    const uCamp = cleanStr(utmCampaign, 80);
    const uCont = cleanStr(utmContent, 80);
    const rCode = cleanStr(refCode, 64);
    const dev = detectDevice(ua, device);
    const thm = cleanStr(theme, 12).toLowerCase() === 'light' ? 'light' : 'dark';
    const tgt = cleanStr(target, 100);
    const metaStr = typeof meta === 'string' ? cleanStr(meta, 240) : meta ? cleanStr(JSON.stringify(meta), 240) : '';

    if (stmtInsert) {
      stmtInsert.run(now, vid, sid, ev, p, tgt, ref, uSrc, uMed, uCamp, uCont, rCode, dev, thm, metaStr);
    } else {
      mem.push({
        ts: now,
        visitor_id: vid,
        session_id: sid,
        event: ev,
        path: p,
        target: tgt,
        referrer: ref,
        utm_source: uSrc,
        utm_medium: uMed,
        utm_campaign: uCamp,
        utm_content: uCont,
        ref_code: rCode,
        device: dev,
        theme: thm,
        meta: metaStr,
      });
    }
    maybePrune(now);
    return { recorded: true, visitorId: vid, sessionId: sid };
  }

  function queryRows(sinceMs = 0) {
    if (stmtSince) return stmtSince.all(sinceMs);
    return mem.filter((r) => r.ts >= sinceMs);
  }

  function summarize({ range = '7d', now = Date.now() } = {}) {
    const sinceMs = rangeToSinceMs(range, now);
    const rows = queryRows(sinceMs);

    const uniqueVisitors = new Set();
    const sessions = new Map(); // sid -> session aggregate
    const dailyMap = new Map(); // YYYY-MM-DD -> { views, visitors: Set, sessions: Set }
    const pageMap = new Map(); // path -> { views, visitors: Set }
    const sourceMap = new Map(); // source -> { visitors: Set, sessions: Set, conversions: Set }
    const campaignMap = new Map(); // campaign -> { visitors: Set, sessions: Set }
    const contentMap = new Map(); // source|campaign|content|refCode -> aggregate
    const gameMap = new Map(); // gameId -> count
    const ctaMap = new Map(); // target -> count
    const deviceMap = new Map(); // device -> Set(visitor)
    const themeMap = new Map(); // theme -> Set(visitor)

    // Funnel stage visitor sets (distinct sessions reaching each stage)
    const stageSessions = {
      visited: new Set(),
      engaged: new Set(),
      high_intent: new Set(),
      trial_claimed: new Set(),
      room_created: new Set(),
      game_played: new Set(),
      paid: new Set(),
    };

    let totalPageViews = 0;

    for (const r of rows) {
      uniqueVisitors.add(r.visitor_id);
      const dayKey = new Date(r.ts).toISOString().slice(0, 10);
      if (!dailyMap.has(dayKey)) dailyMap.set(dayKey, { date: dayKey, pageViews: 0, visitors: new Set(), sessions: new Set() });
      const d = dailyMap.get(dayKey);
      d.visitors.add(r.visitor_id);
      d.sessions.add(r.session_id);

      if (!sessions.has(r.session_id)) {
        const srcLabel = r.utm_source || (r.referrer && r.referrer !== 'internal' ? r.referrer : 'direct');
        sessions.set(r.session_id, {
          sessionId: r.session_id,
          visitorId: r.visitor_id,
          startedAt: r.ts,
          endedAt: r.ts,
          source: srcLabel,
          utmMedium: r.utm_medium || '',
          utmCampaign: r.utm_campaign || '',
          utmContent: r.utm_content || '',
          refCode: r.ref_code || '',
          device: r.device || 'desktop',
          theme: r.theme || 'dark',
          entryPath: r.path,
          pageViews: 0,
          events: [],
          outcome: 'browsing',
        });
      }
      const sess = sessions.get(r.session_id);
      sess.endedAt = Math.max(sess.endedAt, r.ts);
      if (r.theme) sess.theme = r.theme;
      if (sess.source === 'direct' && (r.utm_source || (r.referrer && r.referrer !== 'direct' && r.referrer !== 'internal'))) {
        sess.source = r.utm_source || r.referrer;
      }
      if (!sess.utmCampaign && r.utm_campaign) sess.utmCampaign = r.utm_campaign;
      if (!sess.utmContent && r.utm_content) sess.utmContent = r.utm_content;
      if (!sess.refCode && r.ref_code) sess.refCode = r.ref_code;
      if (sess.events.length < 40) {
        sess.events.push({ ts: r.ts, event: r.event, path: r.path, target: r.target });
      }

      // Device & theme sets
      if (!deviceMap.has(r.device)) deviceMap.set(r.device, new Set());
      deviceMap.get(r.device).add(r.visitor_id);
      if (!themeMap.has(r.theme)) themeMap.set(r.theme, new Set());
      themeMap.get(r.theme).add(r.visitor_id);

      // Page views
      if (r.event === 'page_view') {
        totalPageViews++;
        d.pageViews++;
        sess.pageViews++;
        if (!pageMap.has(r.path)) pageMap.set(r.path, { path: r.path, views: 0, visitors: new Set() });
        const pg = pageMap.get(r.path);
        pg.views++;
        pg.visitors.add(r.visitor_id);
      }

      // Game clicks & CTA clicks
      if (r.event === 'game_select' && r.target) {
        gameMap.set(r.target, (gameMap.get(r.target) || 0) + 1);
      }
      if (['trial_open', 'buy_click', 'demo_open', 'cta_host', 'cta_join', 'click'].includes(r.event)) {
        const key = r.target ? `${r.event}:${r.target}` : r.event;
        ctaMap.set(key, (ctaMap.get(key) || 0) + 1);
      }

      // Funnel stages
      stageSessions.visited.add(r.session_id);
      if (['scroll_50', 'game_select', 'sim_interact', 'demo_open', 'trial_open', 'buy_click', 'cta_host', 'cta_join'].includes(r.event) || sess.pageViews >= 2) {
        stageSessions.engaged.add(r.session_id);
      }
      if (['trial_open', 'buy_click', 'cta_host', 'cta_join', 'trial_claimed', 'team_lead_submitted', 'later_host_saved', 'waitlist_joined', 'podium_cta_claimed', 'session_created', 'paid_pass_bought'].includes(r.event) || r.path === '/host' || r.path === '/play') {
        stageSessions.high_intent.add(r.session_id);
      }
      if (r.event === 'trial_claimed' || r.event === 'podium_cta_claimed') {
        stageSessions.trial_claimed.add(r.session_id);
        if (sess.outcome === 'browsing') sess.outcome = 'trial';
      }
      if (r.event === 'session_created') {
        stageSessions.room_created.add(r.session_id);
        if (sess.outcome !== 'paid') sess.outcome = 'hosted';
      }
      if (r.event === 'game_started' || r.event === 'game_finished') {
        stageSessions.game_played.add(r.session_id);
        if (sess.outcome !== 'paid') sess.outcome = 'played';
      }
      if (r.event === 'paid_pass_bought') {
        stageSessions.paid.add(r.session_id);
        sess.outcome = 'paid';
      }
    }

    // Populate source & campaign maps from resolved sessions
    for (const sess of sessions.values()) {
      const src = sess.source || 'direct';
      if (!sourceMap.has(src)) sourceMap.set(src, { source: src, visitors: new Set(), sessions: 0, conversions: 0 });
      const sm = sourceMap.get(src);
      sm.visitors.add(sess.visitorId);
      sm.sessions++;
      if (sess.outcome !== 'browsing') sm.conversions++;

      if (sess.utmCampaign) {
        if (!campaignMap.has(sess.utmCampaign)) campaignMap.set(sess.utmCampaign, { campaign: sess.utmCampaign, visitors: new Set(), sessions: 0, conversions: 0 });
        const cm = campaignMap.get(sess.utmCampaign);
        cm.visitors.add(sess.visitorId);
        cm.sessions++;
        if (sess.outcome !== 'browsing') cm.conversions++;
      }

      const contentKey = `${src}|${sess.utmCampaign || ''}|${sess.utmContent || ''}|${sess.refCode || ''}`;
      if (!contentMap.has(contentKey)) {
        contentMap.set(contentKey, {
          source: src,
          utmCampaign: sess.utmCampaign || '',
          utmContent: sess.utmContent || '',
          refCode: sess.refCode || '',
          visitors: new Set(),
          sessions: 0,
          trialClaims: 0,
          roomsHosted: 0,
          paidOrders: 0,
        });
      }
      const cEntry = contentMap.get(contentKey);
      cEntry.visitors.add(sess.visitorId);
      cEntry.sessions++;
      if (stageSessions.trial_claimed.has(sess.sessionId)) cEntry.trialClaims++;
      if (stageSessions.room_created.has(sess.sessionId)) cEntry.roomsHosted++;
      if (stageSessions.paid.has(sess.sessionId)) cEntry.paidOrders++;
    }

    const totalSessions = sessions.size;
    const engagedCount = stageSessions.engaged.size;
    const avgSteps = totalSessions ? Number((rows.length / totalSessions).toFixed(1)) : 0;

    // Fill zero-days for 7d/30d charts so the timeline is continuous
    const daySpan = range === '24h' ? 2 : range === '30d' ? 30 : range === '7d' ? 7 : 0;
    if (daySpan > 0) {
      for (let i = daySpan - 1; i >= 0; i--) {
        const key = new Date(now - i * 86400000).toISOString().slice(0, 10);
        if (!dailyMap.has(key)) dailyMap.set(key, { date: key, pageViews: 0, visitors: new Set(), sessions: new Set() });
      }
    }

    const daily = Array.from(dailyMap.values())
      .sort((a, b) => a.date.localeCompare(b.date))
      .map((d) => ({
        date: d.date,
        pageViews: d.pageViews,
        visitors: d.visitors.size,
        sessions: d.sessions.size,
      }));

    const journeys = Array.from(sessions.values())
      .sort((a, b) => b.endedAt - a.endedAt)
      .slice(0, 30)
      .map((s) => ({
        sessionId: s.sessionId,
        startedAt: s.startedAt,
        endedAt: s.endedAt,
        durationSec: Math.max(0, Math.round((s.endedAt - s.startedAt) / 1000)),
        source: s.source,
        utmCampaign: s.utmCampaign,
        utmContent: s.utmContent,
        refCode: s.refCode,
        device: s.device,
        theme: s.theme,
        entryPath: s.entryPath,
        pageViews: s.pageViews,
        outcome: s.outcome,
        steps: s.events,
      }));

    return {
      range,
      generatedAt: now,
      kpis: {
        pageViews: totalPageViews,
        uniqueVisitors: uniqueVisitors.size,
        sessions: totalSessions,
        engagedSessions: engagedCount,
        engagementRate: totalSessions ? Math.round((engagedCount / totalSessions) * 100) : 0,
        avgSteps,
        trialClaims: stageSessions.trial_claimed.size,
        roomsCreated: stageSessions.room_created.size,
        gamesPlayed: stageSessions.game_played.size,
        paidPasses: stageSessions.paid.size,
      },
      funnel: [
        { id: 'visited', label: 'Visited site', count: stageSessions.visited.size },
        { id: 'engaged', label: 'Engaged', count: stageSessions.engaged.size },
        { id: 'high_intent', label: 'High intent', count: stageSessions.high_intent.size },
        { id: 'trial_claimed', label: 'Claimed free trial', count: stageSessions.trial_claimed.size },
        { id: 'room_created', label: 'Created room', count: stageSessions.room_created.size },
        { id: 'game_played', label: 'Played game', count: stageSessions.game_played.size },
        { id: 'paid', label: 'Bought pass', count: stageSessions.paid.size },
      ],
      daily,
      topPages: Array.from(pageMap.values())
        .map((p) => ({ path: p.path, views: p.views, visitors: p.visitors.size }))
        .sort((a, b) => b.views - a.views)
        .slice(0, 12),
      topSources: Array.from(sourceMap.values())
        .map((s) => ({ source: s.source, visitors: s.visitors.size, sessions: s.sessions, conversions: s.conversions }))
        .sort((a, b) => b.visitors - a.visitors)
        .slice(0, 12),
      topCampaigns: Array.from(campaignMap.values())
        .map((c) => ({ campaign: c.campaign, visitors: c.visitors.size, sessions: c.sessions, conversions: c.conversions }))
        .sort((a, b) => b.visitors - a.visitors)
        .slice(0, 10),
      topContent: Array.from(contentMap.values())
        .map((c) => ({
          source: c.source,
          utmCampaign: c.utmCampaign,
          utmContent: c.utmContent,
          refCode: c.refCode,
          visitors: c.visitors.size,
          sessions: c.sessions,
          trialClaims: c.trialClaims,
          roomsHosted: c.roomsHosted,
          paidOrders: c.paidOrders,
        }))
        .sort((a, b) => b.visitors - a.visitors)
        .slice(0, 25),
      topGames: Array.from(gameMap.entries())
        .map(([gameId, clicks]) => ({ gameId, clicks }))
        .sort((a, b) => b.clicks - a.clicks)
        .slice(0, 10),
      topCtas: Array.from(ctaMap.entries())
        .map(([target, clicks]) => ({ target, clicks }))
        .sort((a, b) => b.clicks - a.clicks)
        .slice(0, 10),
      devices: Array.from(deviceMap.entries())
        .map(([device, set]) => ({ device, visitors: set.size }))
        .sort((a, b) => b.visitors - a.visitors),
      themes: Array.from(themeMap.entries())
        .map(([theme, set]) => ({ theme, visitors: set.size }))
        .sort((a, b) => b.visitors - a.visitors),
      journeys,
    };
  }

  function exportCsv({ range = '30d', now = Date.now() } = {}) {
    const sinceMs = rangeToSinceMs(range, now);
    const rows = queryRows(sinceMs);
    const q = (v) => `"${String(v ?? '').replace(/"/g, '""')}"`;
    const header = [
      'timestamp',
      'visitor_id',
      'session_id',
      'event',
      'path',
      'target',
      'referrer',
      'utm_source',
      'utm_medium',
      'utm_campaign',
      'utm_content',
      'ref_code',
      'device',
      'theme',
    ];
    const lines = [header.join(',')];
    for (const r of rows) {
      lines.push(
        [
          new Date(r.ts).toISOString(),
          r.visitor_id,
          r.session_id,
          r.event,
          r.path,
          r.target,
          r.referrer,
          r.utm_source,
          r.utm_medium,
          r.utm_campaign,
          r.utm_content || '',
          r.ref_code || '',
          r.device,
          r.theme,
        ]
          .map(q)
          .join(','),
      );
    }
    return lines.join('\n') + '\n';
  }

  return { record, summarize, exportCsv };
}

/**
 * Read optional external analytics provider settings from env (zero code changes needed).
 * Disabled automatically when APP_ENV=staging so test traffic never pollutes prod tools.
 */
export function getPublicAnalyticsConfig(env = process.env) {
  const appEnv = String(env.APP_ENV || 'production').trim().toLowerCase();
  if (appEnv === 'staging' || appEnv === 'sandbox') {
    return { enabled: true, firstParty: true, externalDisabledOnStaging: true, providers: {} };
  }
  const providers = {};
  const ga4 = cleanStr(env.GA4_MEASUREMENT_ID, 40);
  if (/^G-[A-Z0-9]+$/i.test(ga4)) providers.ga4 = ga4;
  const cf = cleanStr(env.CF_BEACON_TOKEN, 80);
  if (cf) providers.cloudflare = cf;
  const plausible = cleanStr(env.PLAUSIBLE_DOMAIN, 100);
  if (plausible) providers.plausible = plausible;
  const umamiId = cleanStr(env.UMAMI_WEBSITE_ID, 80);
  const umamiUrl = cleanStr(env.UMAMI_SCRIPT_URL, 200);
  if (umamiId && /^https:\/\//i.test(umamiUrl)) providers.umami = { websiteId: umamiId, scriptUrl: umamiUrl };
  const phKey = cleanStr(env.POSTHOG_KEY, 100);
  if (phKey) {
    providers.posthog = {
      key: phKey,
      host: cleanStr(env.POSTHOG_HOST, 160) || 'https://us.i.posthog.com',
    };
  }
  return { enabled: true, firstParty: true, providers };
}
