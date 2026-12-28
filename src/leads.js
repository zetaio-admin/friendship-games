// Free Host Pass (trial) validation, email/phone normalization, disposable-email
// & MX verification, device/subnet helpers, marketing funnel helpers, CSV export,
// and Resend lifecycle emails.
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { isDisposableDomain, isDisposableMxHost } from './disposable-domains.js';
import { trialPassEmail, trialExpiryReminderEmail, trialPostNightFollowupEmail } from './email-templates.js';
import { sendResendEmail } from './campaigns.js';

export const TRIAL_PLAN = {
  id: 'trial',
  name: 'Free Host Pass',
  tier: 'trial',
  maxPlayers: 8,
  sessionHours: 12,
  keyValidDays: 7,
  keyCount: 1,
};

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const MX_CACHE_TTL_MS = 6 * 60 * 60 * 1000;
const mxCache = new Map(); // domain -> { ok, reason, expiresAt }

/**
 * Validate and normalize an email address.
 * Returns `{ ok: true, email, canonical, domain }` or `{ ok: false, error, code }`.
 * - Rejects disposable, temporary, burner, and anonymous-relay email domains
 *   (including subdomains and env-configured `TRIAL_BLOCKED_DOMAINS`).
 * - Canonicalizes `+alias` tags across all domains, Gmail dots/`googlemail.com`,
 *   and Yahoo `-alias` tags so one person cannot farm trials with aliases.
 */
export function normalizeEmail(raw, { env = process.env } = {}) {
  const email = String(raw || '').trim().toLowerCase();
  if (!email || email.length > 160 || !EMAIL_RE.test(email)) {
    return { ok: false, code: 'invalid_email', error: 'Please enter a valid email address.' };
  }
  const atIdx = email.indexOf('@');
  const local = email.slice(0, atIdx);
  const domain = email.slice(atIdx + 1);
  if (!local || !domain || local.length > 64 || domain.startsWith('.') || domain.endsWith('.') || domain.includes('..')) {
    return { ok: false, code: 'invalid_email', error: 'Please enter a valid email address.' };
  }
  if (isDisposableDomain(domain, env)) {
    return {
      ok: false,
      code: 'disposable_email',
      error: 'Please use a regular personal or work email (temporary, disposable, and anonymous relay emails are not supported).',
    };
  }
  let canonDomain = domain === 'googlemail.com' ? 'gmail.com' : domain;
  let canonLocal = local;
  const plusIdx = canonLocal.indexOf('+');
  if (plusIdx > 0) canonLocal = canonLocal.slice(0, plusIdx);
  if (canonDomain === 'gmail.com') canonLocal = canonLocal.replace(/\./g, '');
  if (canonDomain === 'yahoo.com' || canonDomain === 'ymail.com') {
    const dashIdx = canonLocal.indexOf('-');
    if (dashIdx > 0) canonLocal = canonLocal.slice(0, dashIdx);
  }
  return { ok: true, email, domain, canonical: `${canonLocal}@${canonDomain}` };
}

/**
 * Verify via DNS MX lookup that an email domain can actually receive mail AND
 * does not route mail through a known disposable/burner MX server.
 * - Rejects `ENOTFOUND` / `ENODATA` / empty MX (typo or dead domain).
 * - Rejects rotating burner domains whose MX points to a disposable provider.
 * - Fails open on transient DNS timeouts/SERVFAIL so healthy users aren't blocked.
 */
export async function verifyEmailDomain(domain, { resolveMx = dns.resolveMx, env = process.env, timeoutMs = 1500, skipCache = false } = {}) {
  const clean = String(domain || '').trim().toLowerCase().replace(/\.$/, '');
  if (!clean) return { ok: false, code: 'invalid_domain', error: 'Please enter a valid email address.' };
  if (isDisposableDomain(clean, env)) {
    return {
      ok: false,
      code: 'disposable_email',
      error: 'Please use a regular personal or work email (temporary, disposable, and anonymous relay emails are not supported).',
    };
  }

  const now = Date.now();
  if (!skipCache) {
    const cached = mxCache.get(clean);
    if (cached && cached.expiresAt > now) return cached.result;
  }

  let result = { ok: true };
  let timer = null;
  try {
    const records = await Promise.race([
      resolveMx(clean),
      new Promise((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error('DNS timeout');
          err.code = 'ETIMEOUT';
          reject(err);
        }, timeoutMs);
        timer.unref?.();
      }),
    ]);
    if (!Array.isArray(records) || records.length === 0) {
      result = {
        ok: false,
        code: 'no_mx',
        error: 'That email domain does not appear to accept email. Please check for typos.',
      };
    } else {
      const validExchanges = records.map((r) => String(r?.exchange || '').trim().toLowerCase()).filter(Boolean);
      if (validExchanges.length === 0 || validExchanges.every((ex) => ex === '.')) {
        result = {
          ok: false,
          code: 'no_mx',
          error: 'That email domain does not appear to accept email. Please check for typos.',
        };
      } else if (validExchanges.some((ex) => isDisposableMxHost(ex, env))) {
        result = {
          ok: false,
          code: 'disposable_mx',
          error: 'Please use a regular personal or work email (temporary or disposable inboxes are not supported).',
        };
      }
    }
  } catch (err) {
    const code = String(err?.code || '');
    if (code === 'ENOTFOUND' || code === 'ENODATA' || code === 'ENOENT') {
      result = {
        ok: false,
        code: 'no_mx',
        error: 'That email domain does not appear to accept email. Please check for typos.',
      };
    } else {
      // Transient DNS error / offline environment: fail open rather than blocking legitimate users.
      return { ok: true, skippedDns: true };
    }
  } finally {
    if (timer) clearTimeout(timer);
  }

  if (!skipCache) {
    if (mxCache.size > 2000) mxCache.clear();
    mxCache.set(clean, { result, expiresAt: now + MX_CACHE_TTL_MS });
  }
  return result;
}

/**
 * Normalize an IP address (stripping IPv4-mapped IPv6 prefix) and compute its
 * subnet bucket (`/24` for IPv4, `/64` for IPv6) for subnet-level rate limits.
 */
export function normalizeIp(raw) {
  let ip = String(raw || '').trim();
  if (ip.startsWith('::ffff:')) ip = ip.slice(7);
  return ip || 'unknown';
}

export function subnetFromIp(raw) {
  const ip = normalizeIp(raw);
  const ver = net.isIP(ip);
  if (ver === 4) {
    const parts = ip.split('.');
    return `${parts[0]}.${parts[1]}.${parts[2]}.0/24`;
  }
  if (ver === 6) {
    const parts = ip.split(':').slice(0, 4);
    return `${parts.join(':')}::/64`;
  }
  return ip;
}

/**
 * Non-reversible HMAC-SHA256 device fingerprint hash combining HTTP headers and
 * lightweight client hints, scoped per subnet so Incognito farming on one device
 * is blocked without colliding unrelated users on different networks.
 */
export function hashDeviceFingerprint({ userAgent = '', acceptLanguage = '', deviceHints = {}, secret = 'whisoo-fp' } = {}) {
  const h = deviceHints && typeof deviceHints === 'object' ? deviceHints : {};
  const parts = [
    String(userAgent || '').trim().slice(0, 200),
    String(acceptLanguage || '').trim().slice(0, 64),
    String(h.tz || '').trim().slice(0, 64),
    String(h.lang || '').trim().slice(0, 32),
    String(h.plat || '').trim().slice(0, 48),
    String(h.scr || '').trim().slice(0, 32),
    String(h.cores || '').trim().slice(0, 8),
  ].join('|');
  return crypto.createHmac('sha256', String(secret || 'whisoo-fp')).update(parts).digest('hex').slice(0, 24);
}

/**
 * Validate and normalize an optional phone / WhatsApp number.
 * Keeps leading `+` and digits; accepts 7–16 digits.
 */
export function normalizePhone(raw) {
  const trimmed = String(raw || '').trim();
  if (!trimmed) return { ok: true, phone: '' };
  const hasPlus = trimmed.startsWith('+');
  const digits = trimmed.replace(/\D/g, '');
  if (digits.length < 7 || digits.length > 16) {
    return { ok: false, error: 'Please enter a valid phone or WhatsApp number (include country code, e.g. +1 or +31).' };
  }
  return { ok: true, phone: `${hasPlus ? '+' : ''}${digits}` };
}

export function cleanUtm(raw, maxLen = 64) {
  return String(raw || '')
    .trim()
    .replace(/[^\w\-./: ]+/g, '')
    .slice(0, maxLen);
}

export function deriveSource(meta = {}) {
  const utm = cleanUtm(meta.utmSource, 48).toLowerCase();
  if (utm) return utm;
  const ref = String(meta.referrer || '').trim();
  if (ref) {
    try {
      const host = new URL(ref).hostname.replace(/^www\./i, '').toLowerCase();
      if (host && !/whisoo\.com$/i.test(host) && host !== 'localhost' && host !== '127.0.0.1') {
        return host.slice(0, 48);
      }
    } catch {}
  }
  return 'direct';
}

export function makeToken(bytes = 20) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function leadStatus(lead, key = null) {
  if (!lead) return 'sent';
  if (lead.paidOrderId) return 'paid';
  if (lead.gameFinishedAt) return 'played';
  if (lead.sessionCreatedAt || key?.usedAt) return 'redeemed';
  if (lead.keyExpiresAt && Date.now() >= lead.keyExpiresAt) return 'expired';
  return 'sent';
}

function csvCell(val) {
  let s = String(val ?? '');
  // Neutralize spreadsheet formula injection (=, +, -, @, tab, CR)
  if (/^[=+\-@\t\r]/.test(s)) s = `'${s}`;
  if (/[",\n\r]/.test(s)) return `"${s.replace(/"/g, '""')}"`;
  return s;
}

export function leadsToCsv(leads = []) {
  const header = [
    'email',
    'phone',
    'marketing_opt_in',
    'phone_opt_in',
    'unsubscribed',
    'source',
    'utm_medium',
    'utm_campaign',
    'status',
    'claimed_at',
    'redeemed_at',
    'game_finished_at',
    'paid_order_id',
  ];
  const rows = [header.join(',')];
  const iso = (ts) => (ts ? new Date(ts).toISOString() : '');
  for (const l of leads) {
    rows.push(
      [
        l.email || '',
        l.phone || '',
        l.marketingOptIn ? 'yes' : 'no',
        l.phoneOptIn ? 'yes' : 'no',
        l.unsubscribedAt ? 'yes' : 'no',
        l.source || 'direct',
        l.utmMedium || '',
        l.utmCampaign || '',
        l.status || leadStatus(l),
        iso(l.createdAt),
        iso(l.sessionCreatedAt),
        iso(l.gameFinishedAt),
        l.paidOrderId || '',
      ]
        .map(csvCell)
        .join(','),
    );
  }
  return rows.join('\n') + '\n';
}

// ---------------------------------------------------------------------------
// Resend Email Senders (delegated to unified ON-AIR STUDIO templates)
// ---------------------------------------------------------------------------

export async function sendTrialPassEmail({
  to,
  keyId,
  expiresAt,
  hostBaseUrl,
  unsubUrl,
  gameCount = null,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialPassEmail({
    keyId,
    expiresAt,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
    unsubUrl,
    gameCount,
  });
  return sendResendEmail({
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    headers: rendered.headers,
    env,
    fetchImpl,
  });
}

export async function sendTrialExpiryReminderEmail({
  to,
  keyId,
  hostBaseUrl,
  unsubUrl,
  gameCount = null,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialExpiryReminderEmail({
    keyId,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
    unsubUrl,
    gameCount,
  });
  return sendResendEmail({
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    headers: rendered.headers,
    env,
    fetchImpl,
  });
}

export async function sendTrialFollowupEmail({
  to,
  marketingUrl,
  unsubUrl,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialPostNightFollowupEmail({
    marketingUrl: marketingUrl || env.MARKETING_URL || 'https://whisoo.com',
    unsubUrl,
  });
  return sendResendEmail({
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    headers: rendered.headers,
    env,
    fetchImpl,
  });
}
