// Prepaid Game Night Pass catalog + zero-dependency payment webhook verification
// (supports Stripe Checkout and Lemon Squeezy) + optional Resend email delivery.
// All passes mint single-use session creation keys — zero user accounts, zero subscriptions.
import crypto from 'node:crypto';

export const DEFAULT_PLANS = [
  {
    id: 'night',
    name: 'Game Night Pass',
    badge: 'Single night',
    priceCents: 599,
    priceLabel: '$5.99',
    cadence: 'one-time · 12 hours',
    description: 'Everything you need for one unforgettable game night with friends or family.',
    keyCount: 1,
    maxPlayers: 12,
    sessionHours: 12,
    keyValidDays: 180,
    tier: 'night',
    features: [
      '1 single-use host session key',
      'All 6 games in one room & scoreboard',
      'Up to 12 players (friends join free)',
      '12-hour session pass + TV pairing lock',
    ],
  },
  {
    id: 'bundle',
    name: '5-Night Bundle',
    badge: 'Most popular · best value',
    featured: true,
    priceCents: 1599,
    priceLabel: '$15.99',
    cadence: 'one-time · ~$3.20 / night',
    description: 'Five single-use host keys delivered instantly — use them whenever your group meets.',
    keyCount: 5,
    maxPlayers: 12,
    sessionHours: 12,
    keyValidDays: 365,
    tier: 'bundle',
    features: [
      '5 single-use host session keys',
      'Valid for 12 months — never auto-renews',
      'Up to 12 players per session',
      'Share spare keys with friends who host',
    ],
  },
  {
    id: 'party',
    name: 'Party & Team Pass',
    badge: 'Large groups & offsites',
    priceCents: 1299,
    priceLabel: '$12.99',
    cadence: 'one-time · 24 hours',
    description: 'Built for house parties, birthdays, and remote or in-person company team socials.',
    keyCount: 1,
    maxPlayers: 40,
    sessionHours: 24,
    keyValidDays: 180,
    tier: 'party',
    features: [
      '1 high-capacity host session key',
      'Up to 40 players in the same session',
      '24-hour pass for all-day offsites',
      'TV pairing lock + host recovery PIN',
    ],
  },
];

export function isPricingEnabled(env = process.env) {
  const v = String(env.PRICING_ENABLED || '').trim().toLowerCase();
  return v === '1' || v === 'true' || v === 'yes' || v === 'on';
}

export function getPlans(env = process.env) {
  const urlMap = {
    night: String(env.CHECKOUT_URL_NIGHT || '').trim(),
    bundle: String(env.CHECKOUT_URL_BUNDLE || '').trim(),
    party: String(env.CHECKOUT_URL_PARTY || '').trim(),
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

/**
 * Parse a verified Stripe, Lemon Squeezy, or Gumroad webhook payload into a
 * normalized fulfillment order `{ provider, orderId, planId, buyerEmail }`, or
 * null if the event is not a paid order completion.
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
      ['party', [env.GUMROAD_PRODUCT_PARTY, env.GUMROAD_PERMALINK_PARTY]],
    ];
    let planId = String(body['url_params[plan]'] || body.url_params?.plan || '').trim().toLowerCase();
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
    return { provider: 'gumroad', orderId: `gumroad:${saleId}`, planId, buyerEmail };
  }
  if (provider === 'stripe') {
    if (body.type !== 'checkout.session.completed') return null;
    const obj = body.data?.object;
    if (!obj || (obj.payment_status && obj.payment_status !== 'paid')) return null;
    const orderId = String(obj.id || '').trim();
    const planId = String(obj.metadata?.planId || obj.metadata?.plan || 'night').trim().toLowerCase();
    const buyerEmail = String(obj.customer_details?.email || obj.customer_email || '').trim().slice(0, 120);
    if (!orderId) return null;
    return { provider: 'stripe', orderId, planId, buyerEmail };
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
    return { provider: 'lemonsqueezy', orderId, planId, buyerEmail };
  }
  return null;
}

/**
 * Optional transactional email via Resend API when RESEND_API_KEY + EMAIL_FROM are set.
 * Fails gracefully (never blocks key minting if email delivery hiccups).
 */
export async function sendPassEmail({ to, plan, keys, hostBaseUrl, env = process.env, fetchImpl = fetch }) {
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  const from = String(env.EMAIL_FROM || '').trim();
  if (!apiKey || !from || !to || !keys?.length) return { sent: false, reason: 'not_configured' };
  const base = String(hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com').replace(/\/$/, '');
  const linksHtml = keys
    .map(
      (k, i) =>
        `<li style="margin:8px 0"><a href="${base}/host?key=${encodeURIComponent(k.id)}" style="color:#E6A83A;font-weight:700">Host Key #${i + 1}: ${k.id}</a></li>`,
    )
    .join('');
  const html = `
    <div style="font-family:system-ui,-apple-system,sans-serif;max-width:560px;margin:0 auto;padding:24px;background:#0C0B0A;color:#F4EFE4;border:1px solid rgba(244,239,228,0.16);border-radius:10px">
      <p style="font-size:12px;letter-spacing:0.16em;text-transform:uppercase;color:#E6A83A;margin:0 0 8px">WHISOO · ON-AIR STUDIO</p>
      <h1 style="margin:0 0 12px;font-size:24px">Your ${plan.name} is ready</h1>
      <p style="color:#B7AEA0;line-height:1.5">Click any single-use host link below to open your game night session. Each key works once${plan.maxPlayers ? ` for up to ${plan.maxPlayers} players` : ''}${plan.sessionHours ? ` (${plan.sessionHours} hours)` : ''}.</p>
      <ul style="padding-left:20px;margin:16px 0">${linksHtml}</ul>
      <p style="font-size:13px;color:#9B9286;margin-top:20px">Tip: Set a 4-digit recovery PIN when creating your session so you can resume hosting from any device.</p>
    </div>`;
  try {
    const res = await fetchImpl('https://api.resend.com/emails', {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        from,
        to: [to],
        reply_to: env.REPLY_TO || 'hello@whisoo.com',
        subject: `Your Whisoo ${plan.name} (${keys.length} host key${keys.length === 1 ? '' : 's'})`,
        html,
      }),
    });
    return { sent: res.ok, status: res.status };
  } catch (err) {
    return { sent: false, error: err?.message || 'email_failed' };
  }
}
