// Resend email transport, Resend Audience contact sync, audience segmentation,
// template preview, and Resend Batch API marketing campaign dispatcher.
import crypto from 'node:crypto';
import {
  CAMPAIGN_TEMPLATES,
  paymentConfirmationEmail,
  trialPassEmail,
  trialDay1LineupEmail,
  trialMidRescueEmail,
  trialExpiryReminderEmail,
  trialPostNightFollowupEmail,
  trialDay14WinbackEmail,
  teamRunOfShowEmail,
  newGameLaunchEmail,
  weekendGameNightEmail,
  customAnnouncementEmail,
} from './email-templates.js';

const RESEND_BASE = 'https://api.resend.com';
const BATCH_SIZE = 50;

export function isEmailCampaignsEnabled(env = process.env) {
  const raw = String(env?.EMAIL_CAMPAIGNS_ENABLED || '').trim().toLowerCase();
  return raw === 'true' || raw === '1' || raw === 'yes' || raw === 'on';
}

export function resendConfig(env = process.env) {
  const apiKey = String(env.RESEND_API_KEY || '').trim();
  const from = String(env.EMAIL_FROM || '').trim();
  const campaignFrom = String(env.CAMPAIGN_EMAIL_FROM || '').trim() || from;
  const replyTo = String(env.REPLY_TO || 'hello@whisoo.com').trim();
  const audienceId = String(env.RESEND_AUDIENCE_ID || '').trim();
  const campaignsEnabled = isEmailCampaignsEnabled(env);
  return {
    apiKey,
    from,
    campaignFrom,
    replyTo,
    audienceId,
    campaignsEnabled,
    configured: !!(apiKey && from),
    audienceConfigured: !!(apiKey && audienceId),
  };
}

export async function sendResendEmail({
  to,
  subject,
  html,
  text = '',
  headers,
  replyTo,
  env = process.env,
  fetchImpl = fetch,
}) {
  const cfg = resendConfig(env);
  if (!cfg.configured || !to) return { sent: false, reason: 'not_configured' };
  const payload = {
    from: cfg.from,
    to: [to],
    reply_to: replyTo || cfg.replyTo,
    subject,
    html,
  };
  if (text) payload.text = text;
  if (headers && Object.keys(headers).length) payload.headers = headers;

  try {
    const res = await fetchImpl(`${RESEND_BASE}/emails`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(payload),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { sent: false, status: res.status, reason: `http_${res.status}`, detail: detail.slice(0, 200) };
    }
    const json = typeof res.json === 'function' ? await res.json().catch(() => ({})) : {};
    return { sent: true, id: json?.id || null };
  } catch (err) {
    return { sent: false, reason: String(err?.message || err) };
  }
}

/**
 * Sync an opted-in contact (or unsubscribe update) to a Resend Audience when
 * RESEND_AUDIENCE_ID is set so Resend Broadcasts stay 100% in sync.
 */
export async function syncResendContact({
  email,
  unsubscribed = false,
  firstName = '',
  env = process.env,
  fetchImpl = fetch,
}) {
  const cfg = resendConfig(env);
  if (!cfg.audienceConfigured || !email) return { synced: false, reason: 'not_configured' };
  try {
    const body = { email: String(email).trim().toLowerCase(), unsubscribed: !!unsubscribed };
    if (firstName) body.first_name = String(firstName).trim().slice(0, 60);
    const res = await fetchImpl(`${RESEND_BASE}/audiences/${encodeURIComponent(cfg.audienceId)}/contacts`, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${cfg.apiKey}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify(body),
    });
    if (!res.ok) {
      const detail = await res.text().catch(() => '');
      return { synced: false, status: res.status, detail: detail.slice(0, 200) };
    }
    return { synced: true };
  } catch (err) {
    return { synced: false, reason: String(err?.message || err) };
  }
}

export function renderTemplate({
  templateId = 'new-game',
  vars = {},
  unsubUrl = '',
  hostBaseUrl = 'https://play.whisoo.com',
  marketingUrl = 'https://whisoo.com',
  gameCount = null,
} = {}) {
  if (templateId === 'preview-payment') {
    return paymentConfirmationEmail({
      plan: { name: '5-Night Bundle', maxPlayers: 12, sessionHours: 12, keyValidDays: 365 },
      keys: [
        { id: '11111111-2222-4333-8444-555555555551' },
        { id: '11111111-2222-4333-8444-555555555552' },
      ],
      orderId: 'WHS-PREVIEW-001',
      hostBaseUrl,
      marketingUrl,
      gameCount,
    });
  }
  if (templateId === 'preview-trial') {
    return trialPassEmail({
      keyId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      expiresAt: Date.now() + 14 * 24 * 3600 * 1000,
      hostBaseUrl,
      unsubUrl: unsubUrl || `${hostBaseUrl}/api/leads/unsubscribe?token=preview`,
      gameCount,
    });
  }
  if (templateId === 'preview-day1') {
    return trialDay1LineupEmail({
      keyId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      hostBaseUrl,
      marketingUrl,
      unsubUrl: unsubUrl || `${hostBaseUrl}/api/leads/unsubscribe?token=preview`,
    });
  }
  if (templateId === 'preview-day4') {
    return trialMidRescueEmail({
      keyId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      expiresAt: Date.now() + 10 * 24 * 3600 * 1000,
      hostBaseUrl,
      unsubUrl: unsubUrl || `${hostBaseUrl}/api/leads/unsubscribe?token=preview`,
    });
  }
  if (templateId === 'preview-expiry') {
    return trialExpiryReminderEmail({
      keyId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      hostBaseUrl,
      unsubUrl: unsubUrl || `${hostBaseUrl}/api/leads/unsubscribe?token=preview`,
      gameCount,
    });
  }
  if (templateId === 'preview-followup') {
    return trialPostNightFollowupEmail({
      marketingUrl,
      unsubUrl: unsubUrl || `${hostBaseUrl}/api/leads/unsubscribe?token=preview`,
    });
  }
  if (templateId === 'preview-winback') {
    return trialDay14WinbackEmail({
      marketingUrl,
      unsubUrl: unsubUrl || `${hostBaseUrl}/api/leads/unsubscribe?token=preview`,
    });
  }
  if (templateId === 'preview-team-kit') {
    return teamRunOfShowEmail({
      name: 'Jordan',
      organization: 'Acme Corp',
      leadSegment: 'team',
      previewKeyId: 'aaaaaaaa-bbbb-4ccc-8ddd-eeeeeeeeeeee',
      hostBaseUrl,
      marketingUrl,
      unsubUrl: unsubUrl || `${hostBaseUrl}/api/leads/unsubscribe?token=preview`,
    });
  }
  if (templateId === 'weekend-nudge') {
    return weekendGameNightEmail({ ...vars, unsubUrl });
  }
  if (templateId === 'custom') {
    return customAnnouncementEmail({ ...vars, unsubUrl });
  }
  return newGameLaunchEmail({ ...vars, unsubUrl });
}

/**
 * Filter consented recipients for a marketing campaign segment.
 * Strictly honors `unsubscribedAt` and `marketingOptIn` on leads.
 */
export function selectCampaignRecipients({ segment = 'test', testEmail = '', leads = [], orders = [] } = {}) {
  if (segment === 'test') {
    const clean = String(testEmail || '').trim().toLowerCase();
    if (!clean || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(clean)) return [];
    return [{ email: clean, unsubscribeToken: 'test-preview' }];
  }

  const unsubEmails = new Set(
    (leads || []).filter((l) => l?.unsubscribedAt && l?.email).map((l) => String(l.email).toLowerCase()),
  );
  const seen = new Set();
  const out = [];
  const pushUnique = (email, unsubscribeToken = '') => {
    const clean = String(email || '').trim().toLowerCase();
    if (!clean || seen.has(clean) || unsubEmails.has(clean)) return;
    seen.add(clean);
    out.push({ email: clean, unsubscribeToken });
  };

  if (segment === 'buyers') {
    const leadByEmail = new Map((leads || []).map((l) => [String(l.email || '').toLowerCase(), l]));
    for (const o of orders || []) {
      const em = String(o?.buyerEmail || '').trim().toLowerCase();
      if (!em) continue;
      const lead = leadByEmail.get(em);
      // GDPR/ePrivacy: only send promotional marketing campaigns to buyers who opted in
      if (!lead || !lead.marketingOptIn || lead.unsubscribedAt) continue;
      pushUnique(em, lead.unsubscribeToken || '');
    }
    return out;
  }

  for (const l of leads || []) {
    if (!l || l.unsubscribedAt) continue;
    const lType = l.leadType || 'trial';
    const lSeg = String(l.leadSegment || '').toLowerCase();
    // Single-purpose Remote Beta waitlist alerts require waitlistOptIn or marketingOptIn;
    // all other marketing segments strictly require explicit marketingOptIn.
    if (segment === 'remote_waitlist') {
      if (lType !== 'remote_waitlist') continue;
      if (!l.waitlistOptIn && !l.marketingOptIn) continue;
      pushUnique(l.email, l.unsubscribeToken || '');
      continue;
    }
    if (!l.marketingOptIn) continue;
    if (segment === 'unused_trial' && (l.sessionCreatedAt || l.paidOrderId || !['trial', 'podium_guest'].includes(lType))) continue;
    if (segment === 'played_trial' && (!(l.sessionCreatedAt || l.gameFinishedAt) || l.paidOrderId)) continue;
    if (segment === 'team_leads' && !(lSeg === 'team' || lType === 'team_kit')) continue;
    if (segment === 'campus_venue' && !(lSeg === 'campus' || lSeg === 'venue')) continue;
    if (segment === 'later_hosts' && lType !== 'later_host') continue;
    if (segment === 'podium_guests' && lType !== 'podium_guest') continue;
    pushUnique(l.email, l.unsubscribeToken || '');
  }
  return out;
}

/**
 * Send a marketing campaign via Resend Batch API (`POST /emails/batch`) in
 * chunks of 50 with per-recipient 1-click unsubscribe links.
 */
export async function sendCampaign({
  templateId = 'new-game',
  vars = {},
  segment = 'test',
  testEmail = '',
  leads = [],
  orders = [],
  hostBaseUrl = 'https://play.whisoo.com',
  marketingUrl = 'https://whisoo.com',
  gameCount = null,
  env = process.env,
  fetchImpl = fetch,
} = {}) {
  const cfg = resendConfig(env);
  if (!cfg.configured) {
    return { ok: false, error: 'Resend is not configured (set RESEND_API_KEY and EMAIL_FROM in your server env).' };
  }
  const tplMeta = CAMPAIGN_TEMPLATES.find((t) => t.id === templateId);
  if (!tplMeta || tplMeta.kind !== 'marketing') {
    return { ok: false, error: 'Select a marketing campaign template to send.' };
  }

  const recipients = selectCampaignRecipients({ segment, testEmail, leads, orders });
  if (!recipients.length) {
    return {
      ok: false,
      error:
        segment === 'test'
          ? 'Enter a valid test email address.'
          : 'No eligible opted-in recipients in that audience segment yet.',
    };
  }

  const base = String(hostBaseUrl || env.PUBLIC_URL || 'https://play.whisoo.com').replace(/\/$/, '');
  let sent = 0;
  let failed = 0;
  const errors = [];
  let sampleSubject = '';

  for (let i = 0; i < recipients.length; i += BATCH_SIZE) {
    const chunk = recipients.slice(i, i + BATCH_SIZE);
    const messages = chunk.map((r) => {
      const unsubUrl = r.unsubscribeToken
        ? `${base}/api/leads/unsubscribe?token=${encodeURIComponent(r.unsubscribeToken)}`
        : `${base}/api/leads/unsubscribe`;
      const rendered = renderTemplate({ templateId, vars, unsubUrl, hostBaseUrl: base, marketingUrl, gameCount });
      if (!sampleSubject) sampleSubject = rendered.subject;
      const msg = {
        from: cfg.campaignFrom,
        to: [r.email],
        reply_to: cfg.replyTo,
        subject: rendered.subject,
        html: rendered.html,
        text: rendered.text,
      };
      if (rendered.headers) msg.headers = rendered.headers;
      return msg;
    });

    try {
      const res = await fetchImpl(`${RESEND_BASE}/emails/batch`, {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${cfg.apiKey}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(messages),
      });
      if (!res.ok) {
        const detail = await res.text().catch(() => '');
        failed += chunk.length;
        errors.push(`HTTP ${res.status}: ${detail.slice(0, 140)}`);
      } else {
        sent += chunk.length;
      }
    } catch (err) {
      failed += chunk.length;
      errors.push(String(err?.message || err));
    }
  }

  const record = {
    id: crypto.randomUUID(),
    templateId,
    templateLabel: tplMeta.label,
    subject: sampleSubject || vars.subject || tplMeta.label,
    segment,
    total: recipients.length,
    sent,
    failed,
    isTest: segment === 'test',
    sentAt: Date.now(),
  };
  return { ok: sent > 0 && failed === 0, sent, failed, total: recipients.length, errors, record };
}

export { CAMPAIGN_TEMPLATES };
