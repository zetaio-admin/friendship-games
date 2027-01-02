// Prepaid Game Night Pass catalog + zero-dependency payment webhook verification
// (supports Stripe Checkout and Lemon Squeezy) + optional Resend email delivery.
// All passes mint single-use session creation keys — zero user accounts, zero subscriptions.
import crypto from 'node:crypto';
import { paymentConfirmationEmail } from './email-templates.js';
import { sendResendEmail } from './campaigns.js';

export const DEFAULT_PLANS = [
  {
    id: 'night',
    name: 'Game Night Pass',
    badge: 'Single night',
    legacy: true,
    hiddenOnPage: true,
    priceCents: 599,
    priceLabel: '$5.99',
    cadence: 'one-time · 12 hours',
    description: 'Everything you need for one unforgettable game night with friends or family.',
    keyCount: 1,
    maxPlayers: 12,
    sessionHours: 12,
    keyValidDays: 180,
    reusable: false,
    tier: 'night',
    features: [
      '1 single-use host session key',
      'Every Whisoo game in one room & scoreboard',
      'Up to 12 players (friends join free)',
      '12-hour session pass + TV pairing lock',
    ],
  },
  {
    id: 'bundle',
    name: '5-Night Bundle',
    badge: 'Most popular · best value',
    legacy: true,
    hiddenOnPage: true,
    priceCents: 1599,
    priceLabel: '$15.99',
    cadence: 'one-time · ~$3.20 / night',
    description: 'Five shareable host keys delivered instantly — use them whenever your group meets or gift spare keys to friends.',
    keyCount: 5,
    maxPlayers: 12,
    sessionHours: 12,
    keyValidDays: 365,
    reusable: false,
    tier: 'bundle',
    features: [
      '5 shareable host session keys',
      'Valid for 12 months — never auto-renews',
      'Up to 12 players per session',
      'Gift spare keys to friends who host next',
    ],
  },
  {
    id: 'year',
    name: 'Host Year Pass',
    badge: 'Best for hosts',
    tab: 'home',
    featured: true,
    priceCents: 2900,
    priceLabel: '$29',
    cadence: 'one-time · 365 days',
    description: 'One reusable host key for a full year of living-room game nights. Never auto-renews.',
    keyCount: 1,
    maxPlayers: 12,
    sessionHours: 12,
    keyValidDays: 365,
    reusable: true,
    maxConcurrentSessions: 1,
    tier: 'year',
    features: [
      'Unlimited nights for 365 days (no auto-renew)',
      'Up to 12 players per room (friends join free)',
      'Every live game + new releases included',
      '12-hour rooms (1 active at a time) + email-code login',
    ],
  },
  {
    id: 'party',
    name: 'Big Party Pass',
    badge: 'Personal · Campus · Club',
    priceCents: 1999,
    priceLabel: '$19.99',
    cadence: 'one-time · 24 hours',
    description: 'High-capacity pass for house parties, birthdays, dorm nights, and student club socials.',
    keyCount: 1,
    maxPlayers: 40,
    sessionHours: 24,
    keyValidDays: 180,
    reusable: false,
    tier: 'party',
    features: [
      '1 high-capacity host session key',
      'Up to 40 players with Tournament Batches',
      '24-hour pass for all-night events',
      'TV pairing lock + 4-digit host recovery PIN',
    ],
  },
  {
    id: 'team',
    name: 'Team & Offsite Pass',
    badge: 'Commercial · Offsites',
    priceCents: 6900,
    priceLabel: '$69',
    cadence: 'one-time · 24 hours',
    description: 'Plug-and-play in-person team social for conference rooms and offsites with zero external facilitator fees.',
    keyCount: 1,
    maxPlayers: 40,
    sessionHours: 24,
    keyValidDays: 365,
    reusable: false,
    tier: 'team',
    features: [
      'Up to 40 coworkers + automatic Tournament Batches',
      'Commercial use + instant Gumroad PDF tax receipt',
      '60-minute Host Run-of-Show guide emailed instantly',
      'Printable QR table cards + 24-hour room window',
    ],
  },
  {
    id: 'venue',
    name: 'Venue & Campus Season Pass',
    badge: 'Quarterly · Unlimited nights',
    tab: 'teams',
    priceCents: 9900,
    priceLabel: '$99',
    cadence: '90 days · unlimited nights',
    description: 'One reusable venue key for Residence Life, coliving lounges, board-game cafés, and weekly Meetup hosts.',
    keyCount: 1,
    maxPlayers: 40,
    sessionHours: 24,
    keyValidDays: 90,
    reusable: true,
    maxConcurrentSessions: 1,
    tier: 'venue',
    features: [
      '1 reusable host key valid for 90 days',
      'Unlimited 40-player nights (24h per session)',
      'Commercial venue & campus license + PDF receipt',
      'Tournament Batches + printable QR table cards',
    ],
  },
  {
    id: 'org_year',
    name: 'Annual Team & Venue Pass',
    badge: 'Best value · All year',
    tab: 'teams',
    featured: true,
    priceCents: 29900,
    priceLabel: '$299',
    cadence: 'one-time · 365 days',
    description: 'Full-year commercial pass for recurring company socials, offsites, campuses, and venues.',
    keyCount: 1,
    maxPlayers: 40,
    sessionHours: 24,
    keyValidDays: 365,
    reusable: true,
    maxConcurrentSessions: 1,
    tier: 'org_year',
    features: [
      '1 reusable commercial key valid for 365 days',
      'Unlimited 40-player events (24h per room, 1 active)',
      'Commercial license + Gumroad PDF tax receipt',
      '60-min Run-of-Show guide + printable QR kit',
    ],
  },
];

export function isPricingEnabled(env = process.env) {
  const appEnv = String(env.APP_ENV || '').trim().toLowerCase();
  if (appEnv === 'staging' || appEnv === 'sandbox') return false;
  const v = String(env.PRICING_ENABLED || '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

export function getPlans(env = process.env) {
  const urlMap = {
    night: String(env.CHECKOUT_URL_NIGHT || '').trim(),
    bundle: String(env.CHECKOUT_URL_BUNDLE || '').trim(),
    year: String(env.CHECKOUT_URL_YEAR || '').trim(),
    party: String(env.CHECKOUT_URL_PARTY || '').trim(),
    team: String(env.CHECKOUT_URL_TEAM || '').trim(),
    venue: String(env.CHECKOUT_URL_VENUE || '').trim(),
    org_year: String(env.CHECKOUT_URL_ORG_YEAR || '').trim(),
  };
  return DEFAULT_PLANS.map((p) => ({
    ...p,
    checkoutUrl: urlMap[p.id] || null,
  }));
}

export function findPlan(planId, env = process.env) {
  const clean = String(planId || '').trim().toLowerCase();
  return getPlans(env).find((p) => p.id === clean) || null;
}

function timingSafeHexEqual(a, b) {
  const ab = Buffer.from(String(a || '').toLowerCase());
  const bb = Buffer.from(String(b || '').toLowerCase());
  if (!ab.length || ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

/**
 * Verify Stripe-Signature header (`t=<ts>,v1=<sig>`) against the raw body buffer.
 * Rejects timestamps older than 5 minutes to prevent replay attacks.
 */
export function verifyStripeSignature(rawBody, header, secret, nowMs = Date.now()) {
  if (!rawBody || !header || !secret) return false;
  const parts = String(header)
    .split(',')
    .map((s) => s.trim())
    .filter(Boolean);
  let timestamp = '';
  const v1Sigs = [];
  for (const part of parts) {
    const idx = part.indexOf('=');
    if (idx < 0) continue;
    const k = part.slice(0, idx).trim();
    const v = part.slice(idx + 1).trim();
    if (k === 't') timestamp = v;
    else if (k === 'v1') v1Sigs.push(v);
  }
  const tsSec = Number(timestamp);
  if (!Number.isFinite(tsSec) || !v1Sigs.length) return false;
  if (Math.abs(nowMs / 1000 - tsSec) > 300) return false;
  const payload = `${timestamp}.${Buffer.isBuffer(rawBody) ? rawBody.toString('utf8') : String(rawBody)}`;
  const expected = crypto.createHmac('sha256', secret).update(payload).digest('hex');
  return v1Sigs.some((sig) => timingSafeHexEqual(sig, expected));
}

/**
 * Verify Lemon Squeezy X-Signature header (HMAC-SHA256 hex of raw body).
 */
export function verifyLemonSqueezySignature(rawBody, header, secret) {
  if (!rawBody || !header || !secret) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  return timingSafeHexEqual(String(header).trim(), expected);
}

/**
 * Verify Gumroad Ping webhook secret (passed as ?gumroad_secret=SECRET on the
 * Gumroad Ping URL) and optional seller_id match.
 */
export function verifyGumroadRequest({ querySecret, bodySellerId, expectedSecret, expectedSellerId = '' }) {
  if (!expectedSecret) return false;
  if (!timingSafeHexEqual(querySecret, expectedSecret)) {
    // Also support non-hex secrets cleanly via constant-time UTF-8 compare
    const a = Buffer.from(String(querySecret || ''));
    const b = Buffer.from(String(expectedSecret || ''));
    if (!a.length || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  }
  if (expectedSellerId) {
    const a = Buffer.from(String(bodySellerId || '').trim());
    const b = Buffer.from(String(expectedSellerId).trim());
    if (!a.length || a.length !== b.length || !crypto.timingSafeEqual(a, b)) return false;
  }
  return true;
}

function readGumroadUrlParam(body, key) {
  if (!body || typeof body !== 'object') return '';
  const flat = body[`url_params[${key}]`];
  if (flat !== undefined && flat !== null && String(flat).trim()) return String(flat).trim();
  const nested = body.url_params && typeof body.url_params === 'object' ? body.url_params[key] : '';
  return String(nested || '').trim();
}

function cleanAttrVal(v, max = 64) {
  return String(v || '')
    .trim()
    .replace(/[^\w\-./: ]+/g, '')
    .slice(0, max);
}

/**
 * Parse a verified Stripe, Lemon Squeezy, or Gumroad webhook payload into a
 * normalized fulfillment order `{ provider, orderId, planId, buyerEmail, revenueCents, attribution }`,
 * or null if the event is not a paid order completion.
 */
export function parseBillingWebhook(provider, body, env = process.env) {
  if (!body || typeof body !== 'object') return null;
  if (provider === 'gumroad') {
    // Ignore refunds, disputes, or failed/non-sale pings.
    const refunded = String(body.refunded || '').toLowerCase() === 'true' || body.refunded === true;
    const disputed = String(body.disputed || '').toLowerCase() === 'true' || body.disputed === true;
    if (refunded || disputed) return null;
    const saleId = String(body.sale_id || body.order_number || '').trim();
    if (!saleId) return null;
    const permalink = String(body.product_permalink || body.short_product_id || '').trim().toLowerCase();
    const productId = String(body.product_id || '').trim();
    const matchers = [
      ['night', [env.GUMROAD_PRODUCT_NIGHT, env.GUMROAD_PERMALINK_NIGHT]],
      ['bundle', [env.GUMROAD_PRODUCT_BUNDLE, env.GUMROAD_PERMALINK_BUNDLE]],
      ['year', [env.GUMROAD_PRODUCT_YEAR, env.GUMROAD_PERMALINK_YEAR]],
      ['party', [env.GUMROAD_PRODUCT_PARTY, env.GUMROAD_PERMALINK_PARTY]],
      ['team', [env.GUMROAD_PRODUCT_TEAM, env.GUMROAD_PERMALINK_TEAM]],
      ['venue', [env.GUMROAD_PRODUCT_VENUE, env.GUMROAD_PERMALINK_VENUE]],
      ['org_year', [env.GUMROAD_PRODUCT_ORG_YEAR, env.GUMROAD_PERMALINK_ORG_YEAR]],
    ];
    let planId = readGumroadUrlParam(body, 'plan').toLowerCase();
    if (!planId) {
      for (const [id, vals] of matchers) {
        for (const v of vals) {
          const clean = String(v || '').trim();
          if (!clean) continue;
          if (clean === productId || clean.toLowerCase() === permalink || permalink.endsWith('/' + clean.toLowerCase())) {
            planId = id;
            break;
          }
        }
        if (planId) break;
      }
    }
    if (!planId) planId = 'night';
    const buyerEmail = String(body.email || '').trim().slice(0, 120);
    const rawPrice = Number(body.price);
    const revenueCents = Number.isFinite(rawPrice) && rawPrice > 0 ? Math.round(rawPrice) : null;
    const attribution = {
      utmSource: cleanAttrVal(readGumroadUrlParam(body, 'whisoo_src') || readGumroadUrlParam(body, 'utm_source'), 48).toLowerCase(),
      utmMedium: cleanAttrVal(readGumroadUrlParam(body, 'whisoo_med') || readGumroadUrlParam(body, 'utm_medium'), 48).toLowerCase(),
      utmCampaign: cleanAttrVal(readGumroadUrlParam(body, 'whisoo_camp') || readGumroadUrlParam(body, 'utm_campaign'), 64),
      utmContent: cleanAttrVal(readGumroadUrlParam(body, 'whisoo_content') || readGumroadUrlParam(body, 'utm_content'), 64),
      refCode: cleanAttrVal(readGumroadUrlParam(body, 'whisoo_ref') || readGumroadUrlParam(body, 'ref') || readGumroadUrlParam(body, 'ref_code'), 64),
    };
    return { provider: 'gumroad', orderId: `gumroad:${saleId}`, planId, buyerEmail, revenueCents, attribution };
  }
  if (provider === 'stripe') {
    if (body.type !== 'checkout.session.completed') return null;
    const obj = body.data?.object;
    if (!obj || (obj.payment_status && obj.payment_status !== 'paid')) return null;
    const orderId = String(obj.id || '').trim();
    const planId = String(obj.metadata?.planId || obj.metadata?.plan || 'night').trim().toLowerCase();
    const buyerEmail = String(obj.customer_details?.email || obj.customer_email || '').trim().slice(0, 120);
    if (!orderId) return null;
    const rawAmt = Number(obj.amount_total);
    const revenueCents = Number.isFinite(rawAmt) && rawAmt > 0 ? Math.round(rawAmt) : null;
    const attribution = {
      utmSource: cleanAttrVal(obj.metadata?.utmSource || obj.metadata?.whisoo_src, 48).toLowerCase(),
      utmMedium: cleanAttrVal(obj.metadata?.utmMedium || obj.metadata?.whisoo_med, 48).toLowerCase(),
      utmCampaign: cleanAttrVal(obj.metadata?.utmCampaign || obj.metadata?.whisoo_camp, 64),
      utmContent: cleanAttrVal(obj.metadata?.utmContent || obj.metadata?.whisoo_content, 64),
      refCode: cleanAttrVal(obj.metadata?.refCode || obj.metadata?.whisoo_ref, 64),
    };
    return { provider: 'stripe', orderId, planId, buyerEmail, revenueCents, attribution };
  }
  if (provider === 'lemonsqueezy') {
    const evt = String(body.meta?.event_name || '');
    if (evt !== 'order_created') return null;
    const attrs = body.data?.attributes || {};
    if (attrs.status && attrs.status !== 'paid') return null;
    const orderId = String(body.data?.id || attrs.identifier || '').trim();
    const custom = body.meta?.custom_data || {};
    const planId = String(custom.planId || custom.plan || 'night').trim().toLowerCase();
    const buyerEmail = String(attrs.user_email || '').trim().slice(0, 120);
    if (!orderId) return null;
    const rawTotal = Number(attrs.total);
    const revenueCents = Number.isFinite(rawTotal) && rawTotal > 0 ? Math.round(rawTotal) : null;
    const attribution = {
      utmSource: cleanAttrVal(custom.utmSource || custom.whisoo_src, 48).toLowerCase(),
      utmMedium: cleanAttrVal(custom.utmMedium || custom.whisoo_med, 48).toLowerCase(),
      utmCampaign: cleanAttrVal(custom.utmCampaign || custom.whisoo_camp, 64),
      utmContent: cleanAttrVal(custom.utmContent || custom.whisoo_content, 64),
      refCode: cleanAttrVal(custom.refCode || custom.whisoo_ref, 64),
    };
    return { provider: 'lemonsqueezy', orderId, planId, buyerEmail, revenueCents, attribution };
  }
  return null;
}

/**
 * Branded transactional Payment Confirmation + Host Key delivery via Resend.
 * Fails gracefully (never blocks key minting if email delivery hiccups).
 */
export async function sendPassEmail({
  to,
  plan,
  keys,
  orderId = '',
  hostBaseUrl,
  marketingUrl,
  gameCount = null,
  env = process.env,
  fetchImpl = fetch,
}) {
  if (!to || !keys?.length) return { sent: false, reason: 'missing_recipient_or_keys' };
  const rendered = paymentConfirmationEmail({
    plan,
    keys,
    orderId,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
    marketingUrl: marketingUrl || env.MARKETING_URL || 'https://whisoo.com',
    gameCount,
  });
  return sendResendEmail({
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    env,
    fetchImpl,
  });
}
