// Free Host Pass (trial) validation, email/phone normalization, disposable-email
// & MX verification, device/subnet helpers, marketing funnel helpers, CSV export,
// and Resend lifecycle emails.
import crypto from 'node:crypto';
import dns from 'node:dns/promises';
import net from 'node:net';
import { isDisposableDomain, isDisposableMxHost } from './disposable-domains.js';
import {
  trialPassEmail,
  trialDay1LineupEmail,
  trialMidRescueEmail,
  trialExpiryReminderEmail,
  trialPostNightFollowupEmail,
  trialDay14WinbackEmail,
  teamRunOfShowEmail,
  laterHostCheatSheetEmail,
  remoteWaitlistEmail,
  referralBonusKeyEmail,
  founderHighIntentLeadEmail,
  hostOtpEmail,
} from './email-templates.js';
import { sendResendEmail } from './campaigns.js';

export const TRIAL_PLAN = {
  id: 'trial',
  name: '14-Day Free Trial',
  tier: 'trial',
  trialVersion: 2,
  reusable: true,
  maxConcurrentSessions: 1,
  maxPlayers: 12,
  postTrialMaxPlayers: 4,
  sessionHours: 12,
  keyValidDays: 14,
  keyCount: 1,
};

export const VALID_LEAD_TYPES = new Set(['trial', 'team_kit', 'later_host', 'remote_waitlist', 'podium_guest']);
export const VALID_LEAD_SEGMENTS = new Set(['', 'friends', 'campus', 'team', 'venue']);

export const FREEMAIL_DOMAINS = new Set([
  'gmail.com',
  'googlemail.com',
  'yahoo.com',
  'ymail.com',
  'yahoo.co.uk',
  'yahoo.ca',
  'yahoo.fr',
  'yahoo.de',
  'hotmail.com',
  'hotmail.co.uk',
  'outlook.com',
  'live.com',
  'msn.com',
  'icloud.com',
  'me.com',
  'mac.com',
  'aol.com',
  'proton.me',
  'protonmail.com',
  'pm.me',
  'gmx.com',
  'gmx.de',
  'gmx.net',
  'web.de',
  'zoho.com',
  'fastmail.com',
  'hey.com',
  'mail.com',
  'yandex.com',
  'yandex.ru',
  'qq.com',
  '163.com',
  'naver.com',
  'daum.net',
  'hanmail.net',
  't-online.de',
  'orange.fr',
  'free.fr',
  'ziggo.nl',
  'kpnmail.nl',
  'btinternet.com',
  'comcast.net',
  'verizon.net',
  'att.net',
  'sbcglobal.net',
]);

export function cleanLeadText(raw, maxLen = 80) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, maxLen);
}

export function cleanLeadSegment(raw) {
  const s = String(raw ?? '').trim().toLowerCase();
  return VALID_LEAD_SEGMENTS.has(s) ? s : '';
}

export function cleanLeadType(raw, fallback = 'trial') {
  const s = String(raw ?? '').trim().toLowerCase();
  return VALID_LEAD_TYPES.has(s) ? s : fallback;
}

/**
 * Determine if a lead is high-intent (corporate / campus / venue / .edu / work domain)
 * and warrants an instant founder alert. Returns `{ highIntent, reason }`.
 */
export function evaluateHighIntentLead(lead = {}) {
  if (!lead || !lead.email) return { highIntent: false, reason: '' };
  if (lead.leadType === 'team_kit') return { highIntent: true, reason: `team_kit (${lead.leadSegment || 'team'})` };
  if (['team', 'campus', 'venue'].includes(String(lead.leadSegment || '').toLowerCase())) {
    return { highIntent: true, reason: `segment:${lead.leadSegment}` };
  }
  const at = String(lead.email).lastIndexOf('@');
  const domain = at >= 0 ? String(lead.email).slice(at + 1).toLowerCase().trim() : '';
  if (!domain) return { highIntent: false, reason: '' };
  if (domain.endsWith('.edu') || domain.endsWith('.ac.uk') || domain.endsWith('.edu.au')) {
    return { highIntent: true, reason: `edu_domain:${domain}` };
  }
  if (!FREEMAIL_DOMAINS.has(domain)) {
    return { highIntent: true, reason: `work_domain:${domain}` };
  }
  return { highIntent: false, reason: '' };
}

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
    'lead_type',
    'lead_segment',
    'organization',
    'group_size',
    'event_date',
    'heard_from',
    'marketing_opt_in',
    'phone_opt_in',
    'unsubscribed',
    'source',
    'utm_medium',
    'utm_campaign',
    'utm_content',
    'ref_code',
    'referred_by_lead_id',
    'status',
    'claimed_at',
    'redeemed_at',
    'game_finished_at',
    'paid_order_id',
    'revenue_cents',
    'day1_lineup_sent_at',
    'mid_trial_rescue_sent_at',
    'winback_sent_at',
  ];
  const rows = [header.join(',')];
  const iso = (ts) => (ts ? new Date(ts).toISOString() : '');
  for (const l of leads) {
    rows.push(
      [
        l.email || '',
        l.phone || '',
        l.leadType || 'trial',
        l.leadSegment || '',
        l.organization || '',
        l.groupSize || '',
        l.eventDate || '',
        l.heardFrom || '',
        l.marketingOptIn ? 'yes' : 'no',
        l.phoneOptIn ? 'yes' : 'no',
        l.unsubscribedAt ? 'yes' : 'no',
        l.source || 'direct',
        l.utmMedium || '',
        l.utmCampaign || '',
        l.utmContent || '',
        l.refCode || '',
        l.referredByLeadId || '',
        l.status || leadStatus(l),
        iso(l.createdAt),
        iso(l.sessionCreatedAt),
        iso(l.gameFinishedAt),
        l.paidOrderId || '',
        l.revenueCents || '',
        iso(l.day1LineupSentAt),
        iso(l.midTrialRescueSentAt),
        iso(l.winbackSentAt),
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
  maxPlayers = TRIAL_PLAN.maxPlayers,
  keyValidDays = TRIAL_PLAN.keyValidDays,
  trialVersion = TRIAL_PLAN.trialVersion,
  postTrialMaxPlayers = TRIAL_PLAN.postTrialMaxPlayers,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialPassEmail({
    keyId,
    expiresAt,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
    unsubUrl,
    gameCount,
    maxPlayers,
    keyValidDays,
    trialVersion,
    postTrialMaxPlayers,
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

export async function sendHostOtpEmail({ to, code, expiresMinutes = 10, env = process.env, fetchImpl = fetch }) {
  const rendered = hostOtpEmail({ code, expiresMinutes });
  return sendResendEmail({
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    env,
    fetchImpl,
  });
}

export async function sendTrialDay1LineupEmail({
  to,
  keyId,
  leadSegment = '',
  hostBaseUrl,
  marketingUrl,
  unsubUrl,
  maxPlayers = TRIAL_PLAN.maxPlayers,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialDay1LineupEmail({
    keyId,
    leadSegment,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
    marketingUrl: marketingUrl || env.MARKETING_URL || 'https://whisoo.com',
    unsubUrl,
    maxPlayers,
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

export async function sendTrialMidRescueEmail({
  to,
  keyId,
  expiresAt,
  hostBaseUrl,
  unsubUrl,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialMidRescueEmail({
    keyId,
    expiresAt,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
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

export async function sendTrialExpiryReminderEmail({
  to,
  keyId,
  hostBaseUrl,
  unsubUrl,
  gameCount = null,
  maxPlayers = TRIAL_PLAN.maxPlayers,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialExpiryReminderEmail({
    keyId,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
    unsubUrl,
    gameCount,
    maxPlayers,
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
  leadSegment = '',
  marketingUrl,
  unsubUrl,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialPostNightFollowupEmail({
    marketingUrl: marketingUrl || env.MARKETING_URL || 'https://whisoo.com',
    leadSegment,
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

export async function sendTrialDay14WinbackEmail({
  to,
  marketingUrl,
  unsubUrl,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = trialDay14WinbackEmail({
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

export async function sendTeamRunOfShowEmail({
  to,
  name = '',
  organization = '',
  leadSegment = 'team',
  previewKeyId = '',
  teamCheckoutUrl = '',
  venueCheckoutUrl = '',
  hostBaseUrl,
  marketingUrl,
  unsubUrl,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = teamRunOfShowEmail({
    name,
    organization,
    leadSegment,
    previewKeyId,
    teamCheckoutUrl,
    venueCheckoutUrl,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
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

export async function sendLaterHostCheatSheetEmail({
  to,
  marketingUrl,
  unsubUrl,
  gameCount = 7,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = laterHostCheatSheetEmail({
    marketingUrl: marketingUrl || env.MARKETING_URL || 'https://whisoo.com',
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

export async function sendRemoteWaitlistEmail({
  to,
  groupSize = '',
  marketingUrl,
  unsubUrl,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = remoteWaitlistEmail({
    groupSize,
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

export async function sendReferralBonusKeyEmail({
  to,
  keyId,
  expiresAt,
  hostBaseUrl,
  unsubUrl,
  env = process.env,
  fetchImpl = fetch,
}) {
  const rendered = referralBonusKeyEmail({
    keyId,
    expiresAt,
    hostBaseUrl: hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com',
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

/**
 * Instant founder alert for corporate / campus / venue / .edu / work-domain leads.
 * Sends to FOUNDER_ALERT_EMAIL || REPLY_TO || 'hello@whisoo.com' via Resend and
 * optionally pings FOUNDER_ALERT_WEBHOOK_URL (Slack/Discord).
 */
export async function notifyFounderHighIntentLead({
  lead,
  reason = '',
  env = process.env,
  fetchImpl = fetch,
}) {
  const appEnv = String(env.APP_ENV || 'production').trim().toLowerCase();
  if (appEnv === 'staging' || appEnv === 'sandbox') {
    return { sent: false, reason: 'staging_disabled' };
  }
  const to = String(env.FOUNDER_ALERT_EMAIL || env.REPLY_TO || 'hello@whisoo.com').trim();
  const rendered = founderHighIntentLeadEmail({ lead, reason });
  const mailRes = await sendResendEmail({
    to,
    subject: rendered.subject,
    html: rendered.html,
    text: rendered.text,
    replyTo: lead?.email || undefined,
    env,
    fetchImpl,
  });

  const webhookUrl = String(env.FOUNDER_ALERT_WEBHOOK_URL || '').trim();
  if (webhookUrl && /^https?:\/\//i.test(webhookUrl)) {
    const summary = `[Whisoo Lead] ${lead.email} (${reason || lead.leadSegment || lead.leadType || 'high-intent'})${
      lead.organization ? ` · ${lead.organization}` : ''
    }${lead.groupSize ? ` · ${lead.groupSize}p` : ''} · src=${lead.source || 'direct'}`;
    try {
      await fetchImpl(webhookUrl, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ text: summary, content: summary }),
      });
    } catch {
      /* non-fatal webhook error */
    }
  }
  return mailRes;
}
