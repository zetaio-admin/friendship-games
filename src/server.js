// Platform server: sessions + global users/points + host dashboard + admin API +
// realtime game rooms (in-memory live rooms written through to the KV database).
// Works stand-alone (`npm start`) and as a Vercel WebSocket Function (api/server.js).

import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import crypto from 'node:crypto';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createStoreFromEnv } from './core/store.js';
import { Data, randomCode, randomToken, publicUser } from './core/data.js';
import { AVATARS, normalizeAvatarId, defaultAvatarFor } from '../public/js/shared/avatars.js';
import {
  tournamentConfigFor,
  canRunTournament,
  createTournament,
  currentStage,
  currentHeat,
  recordHeatResult,
  advanceToNextHeat,
  removePlayerFromTournament,
  tournamentPublicView,
  tournamentPlayerStatus,
} from './core/tournament.js';
import { getGame, listGameMetas } from './games.js';
import { getBot } from './bots.js';
import { createSimilarity } from './similarity.js';
import {
  isPricingEnabled,
  getPlans,
  findPlan,
  verifyStripeSignature,
  verifyLemonSqueezySignature,
  verifyGumroadRequest,
  parseBillingWebhook,
  sendPassEmail,
} from './billing.js';
import {
  TRIAL_PLAN,
  normalizeEmail,
  verifyEmailDomain,
  normalizePhone,
  normalizeIp,
  subnetFromIp,
  hashDeviceFingerprint,
  cleanUtm,
  cleanLeadText,
  cleanLeadSegment,
  cleanLeadType,
  evaluateHighIntentLead,
  deriveSource,
  makeToken,
  leadStatus,
  leadsToCsv,
  sendTrialPassEmail,
  sendTrialDay1LineupEmail,
  sendTrialMidRescueEmail,
  sendTrialExpiryReminderEmail,
  sendTrialFollowupEmail,
  sendTrialDay14WinbackEmail,
  sendTeamRunOfShowEmail,
  sendLaterHostCheatSheetEmail,
  sendRemoteWaitlistEmail,
  sendReferralBonusKeyEmail,
  notifyFounderHighIntentLead,
  sendHostOtpEmail,
} from './leads.js';
import {
  CAMPAIGN_TEMPLATES,
  isEmailCampaignsEnabled,
  resendConfig,
  sendResendEmail,
  syncResendContact,
  renderTemplate,
  selectCampaignRecipients,
  sendCampaign,
} from './campaigns.js';
import { createAnalyticsEngine, getPublicAnalyticsConfig } from './analytics.js';
import {
  decryptZoomAppContext,
  zoomWebhookChallengeToken,
  verifyZoomWebhookSignature,
  zoomMeetingKey,
  exchangeZoomOAuthCode,
  sendZoomDataCompliance,
} from './zoom.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const NAME_MAX = 24;
const WINNING_PHRASE_MAX = 80;
const USER_COOKIE_MS = 365 * 24 * 60 * 60 * 1000;
const HOST_COOKIE_MS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_COOKIE_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_STARTING_POINTS = 1_000_000;
const ACTION_LOG_MAX = 300;

// ---------------------------------------------------------------------------
// Small helpers
// ---------------------------------------------------------------------------

function parseCookies(header) {
  const out = {};
  const raw = header || '';
  for (const part of raw.split(';')) {
    const i = part.indexOf('=');
    if (i < 0) continue;
    const k = part.slice(0, i).trim();
    const v = part.slice(i + 1).trim();
    if (!k) continue;
    try {
      out[k] = decodeURIComponent(v);
    } catch {
      out[k] = v;
    }
  }
  return out;
}

function bearerTokenFromReq(req) {
  const raw = String(req?.headers?.authorization || '').trim();
  if (!raw.toLowerCase().startsWith('bearer ')) return '';
  return raw.slice(7).trim();
}

function hostTokenFromReq(req) {
  const cookies = parseCookies(req?.headers?.cookie);
  return cookies.dp_host || bearerTokenFromReq(req) || '';
}

function playerTokenFromReq(req) {
  const cookies = parseCookies(req?.headers?.cookie);
  return cookies.dp_user || bearerTokenFromReq(req) || '';
}

function normalizeName(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
}

function normalizeWinningPhrase(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, WINNING_PHRASE_MAX);
}

function winningPhraseFor(session, userId) {
  if (!session || !userId || !session.winningPhrases || typeof session.winningPhrases !== 'object') return '';
  return normalizeWinningPhrase(session.winningPhrases[userId] || '');
}

function normalizeCode(raw) {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
}

function normalizeUuid(raw) {
  return String(raw ?? '')
    .trim()
    .toLowerCase()
    .slice(0, 80);
}

function safeEqual(a, b) {
  const ab = Buffer.from(String(a ?? ''));
  const bb = Buffer.from(String(b ?? ''));
  if (ab.length !== bb.length) return false;
  return crypto.timingSafeEqual(ab, bb);
}

function normalizeHostPin(raw) {
  const clean = String(raw ?? '').trim();
  if (!clean) return '';
  return /^\d{4,8}$/.test(clean) ? clean : null;
}

function hashHostPin(pin, salt = randomToken(16)) {
  const derived = crypto.scryptSync(String(pin), String(salt), 32).toString('hex');
  return { salt, hash: derived };
}

function verifyHostPin(pin, salt, expectedHash) {
  if (!pin || !salt || !expectedHash) return false;
  const derived = crypto.scryptSync(String(pin), String(salt), 32).toString('hex');
  return safeEqual(derived, expectedHash);
}

function isSessionExpired(session, now = Date.now()) {
  return !!(session && Number.isFinite(Number(session.expiresAt)) && session.expiresAt > 0 && now >= Number(session.expiresAt));
}

function lanAddresses() {
  const out = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) out.push(a.address);
    }
  }
  const score = (ip) =>
    ip.startsWith('192.168.') ? 0 : ip.startsWith('10.') ? 1 : /^172\.(1[6-9]|2\d|3[01])\./.test(ip) ? 2 : 3;
  return [...new Set(out)].sort((a, b) => score(a) - score(b));
}

function isSecureReq(req) {
  const xf = String(req.headers['x-forwarded-proto'] || '').split(',')[0].trim();
  return xf === 'https' || req.secure === true;
}

function setAuthCookie(req, res, name, value, maxAgeMs) {
  res.cookie(name, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureReq(req),
    path: '/',
    maxAge: maxAgeMs,
  });
}

function clearAuthCookie(req, res, name) {
  res.clearCookie(name, { httpOnly: true, sameSite: 'lax', secure: isSecureReq(req), path: '/' });
}

const ok = (extra) => ({ ok: true, ...(extra || {}) });
const fail = (error) => ({ ok: false, error });

// ---- Admin game tester helpers -------------------------------------------------

const TEST_BOT_NAMES = ['Ava', 'Ben', 'Cleo', 'Dax', 'Eli', 'Fay', 'Gus', 'Hana', 'Iris', 'Jax', 'Kira', 'Luca'];
const TEST_BOT_PHRASES = [
  'Calculated to the very last point.',
  'Never doubted the master plan.',
  'Victory was statistically inevitable.',
  'Two steps ahead all night.',
  'All according to the blueprint.',
  'Clean sweep — better luck next time!',
  'Read every bluff like an open book.',
  'The house always wins.',
  'Precision beats luck every round.',
  'Bow to the reigning champion.',
  'Outsmarted, outplayed, outscored.',
  'Not even close — GG everyone!',
];

/** Quickest option for every select option (e.g. 5-minute rounds, 1 deck cycle) so test games are short. */
function quickTestOptions(mod) {
  const options = {};
  for (const def of mod?.meta?.optionDefs || []) {
    if (def.type === 'select' && Array.isArray(def.choices) && def.choices.length) {
      const numeric = def.choices.filter((c) => Number.isFinite(Number(c.value)));
      options[def.key] = numeric.length
        ? numeric.reduce((a, b) => (Number(b.value) < Number(a.value) ? b : a)).value
        : def.default;
    } else {
      options[def.key] = def.default;
    }
  }
  return options;
}

// ---------------------------------------------------------------------------
// Server factory
// ---------------------------------------------------------------------------

export function createAppServer(options = {}) {
  const basePath = String(options.basePath || '').replace(/\/+$/, '');
  const ownsStore = !options.store;
  const store = options.store || createStoreFromEnv();
  const env = options.env || process.env;
  const data = new Data(store);
  const analytics = createAnalyticsEngine(store, { secret: env.ADMIN_KEY || 'whisoo-analytics-v1' });
  const serveStatic = options.serveStatic !== false;
  const quiet = !!options.quiet;
  const advertisedPort = options.port || process.env.PORT || 3000;
  const adminKey = process.env.ADMIN_KEY || 'dev-admin';
  // Shared similarity service (Hidden Word clue scoring) — injectable in tests/QA.
  const similarity = options.similarity || createSimilarity({ store, env: process.env });
  // Extra context handed to engine hooks (existing sync engines simply ignore it).
  const actionCtx = { similarity };

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  const fetchImpl = options.fetchImpl || fetch;
  const rawAdminPath = String(env.ADMIN_PATH || '/admin').trim();
  const cleanedAdmin = rawAdminPath.replace(/^\/+|\/+$/g, '');
  const adminPath = cleanedAdmin ? `/${cleanedAdmin}` : '/admin';
  const isMarketingApex = (req) => /^(www\.)?whisoo\.com$/i.test(String(req.hostname || '').trim());

  const TRIAL_IP_WINDOW_MS = options.trialIpWindowMs ?? 7 * 24 * 60 * 60 * 1000;
  const TRIAL_IP_MAX = options.trialIpMax ?? 2;
  const TRIAL_SUBNET_WINDOW_MS = options.trialSubnetWindowMs ?? 7 * 24 * 60 * 60 * 1000;
  const TRIAL_SUBNET_MAX = options.trialSubnetMax ?? 6;
  const TRIAL_DEVICE_WINDOW_MS = options.trialDeviceWindowMs ?? 30 * 24 * 60 * 60 * 1000;
  const TRIAL_DEVICE_MAX = options.trialDeviceMax ?? 1;
  const TRIAL_FP_WINDOW_MS = options.trialFpWindowMs ?? 14 * 24 * 60 * 60 * 1000;
  const TRIAL_FP_MAX = options.trialFpMax ?? 1;
  const TRIAL_BURST_WINDOW_MS = options.trialBurstWindowMs ?? 10 * 60 * 1000;
  const TRIAL_BURST_MAX = options.trialBurstMax ?? 5;
  const TRIAL_EMAIL_WINDOW_MS = options.trialEmailWindowMs ?? 60 * 60 * 1000;
  const TRIAL_EMAIL_MAX = options.trialEmailMax ?? 3;
  const TRIAL_RESEND_COOLDOWN_MS = options.trialResendCooldownMs ?? 15 * 60 * 1000;
  const TRIAL_MAX_RESENDS = options.trialMaxResends ?? 2;
  const TRIAL_DAILY_WINDOW_MS = 24 * 60 * 60 * 1000;
  const TRIAL_DAILY_CAP = options.trialDailyCap ?? (Number(env.TRIAL_DAILY_CAP) || 80);
  const RESEND_DAILY_LIMIT = options.resendDailyLimit ?? (Number(env.RESEND_DAILY_LIMIT) || 100);
  const RESEND_TRANSACTIONAL_RESERVE = options.resendTransactionalReserve ?? (Number(env.RESEND_TRANSACTIONAL_RESERVE) || 25);
  const TRIAL_COOKIE_MS = 30 * 24 * 60 * 60 * 1000;
  const DEVICE_COOKIE_MS = 365 * 24 * 60 * 60 * 1000;
  const resolveMxImpl = options.resolveMx;
  const skipMxCheck = !!options.skipMxCheck;
  const fpSecret = String(env.TRIAL_FP_SECRET || env.ADMIN_KEY || 'whisoo-fp-key');

  async function hasLifecycleEmailHeadroom(now = Date.now()) {
    const budget = await data.getDailyEmailBudget(now);
    const maxForLifecycle = Math.max(0, RESEND_DAILY_LIMIT - RESEND_TRANSACTIONAL_RESERVE);
    return budget.total < maxForLifecycle;
  }

  async function maybeAlertFounder(lead, { forceIfSegmentChanged = false } = {}) {
    if (!lead || isStagingEnv) return { alerted: false };
    const { highIntent, reason } = evaluateHighIntentLead(lead);
    if (!highIntent) return { alerted: false };
    const alreadyAlertedSegment = lead.founderAlertedSegment || '';
    if (lead.founderAlertSentAt && !(forceIfSegmentChanged && lead.leadSegment && lead.leadSegment !== alreadyAlertedSegment)) {
      return { alerted: false, reason: 'already_alerted' };
    }
    const res = await notifyFounderHighIntentLead({ lead, reason, env, fetchImpl });
    if (res?.sent) {
      lead.founderAlertSentAt = Date.now();
      lead.founderAlertedSegment = lead.leadSegment || lead.leadType || '';
      await data.saveLead(lead);
      await data.recordDailyEmailSend('alert', 1);
      return { alerted: true, reason };
    }
    return { alerted: false, reason: res?.reason || 'not_sent' };
  }

  async function handleSessionActivationAndReferral(session, now = Date.now()) {
    if (!session || session.sandbox) return;
    const memberCount = (session.members || []).length;
    const lead = await data.findLeadBySessionId(session.id);
    if (!lead) return;
    let dirty = false;
    if (memberCount > (lead.maxSessionPlayers || 0)) {
      lead.maxSessionPlayers = memberCount;
      dirty = true;
    }
    if (memberCount >= 4 && !lead.activatedAt) {
      lead.activatedAt = now;
      dirty = true;
    }
    if (dirty) await data.saveLead(lead);

    // Double-sided referral reward: when a referred guest actually hosts a room with >=4 players,
    // automatically award +1 bonus 12-player Game Night Key to the original host.
    if (memberCount >= 4 && (lead.referredByEmail || lead.referredByLeadId) && !lead.referralBonusAwardedAt) {
      await withKeyLock(`refbonus:${lead.canonicalEmail}`, async () => {
        const fresh = await data.getLead(lead.canonicalEmail);
        if (!fresh || fresh.referralBonusAwardedAt) return;
        let referrerEmail = fresh.referredByEmail || '';
        let referrerLead = fresh.referredByLeadId ? await data.getLead(fresh.referredByLeadId) : null;
        if (!referrerEmail && referrerLead?.email) referrerEmail = referrerLead.email;
        if (!referrerEmail) return;
        const refNorm = normalizeEmail(referrerEmail, { env });
        if (refNorm.ok && refNorm.canonical === fresh.canonicalEmail) return; // no self-referral loop
        if (!referrerLead && refNorm.ok) referrerLead = await data.getLead(refNorm.canonical);

        const bonusExpiresAt = now + 180 * 24 * 60 * 60 * 1000;
        const bonusKey = await data.createKey({
          label: 'Referral Bonus Pass (12p)',
          createdBy: 'referral',
          tier: 'night',
          maxPlayers: 12,
          sessionHours: 12,
          expiresAt: bonusExpiresAt,
          buyerEmail: referrerEmail,
        });
        fresh.referralBonusAwardedAt = now;
        fresh.referralBonusKeyId = bonusKey.id;
        await data.saveLead(fresh);

        if (referrerLead) {
          referrerLead.referralCount = (referrerLead.referralCount || 0) + 1;
          referrerLead.referralKeysEarned = [...(referrerLead.referralKeysEarned || []), bonusKey.id].slice(-20);
          await data.saveLead(referrerLead);
        }

        const hostBase = String(env.PUBLIC_URL || 'https://play.whisoo.com').replace(/\/$/, '');
        const unsubUrl = referrerLead?.unsubscribeToken
          ? `${hostBase}/api/leads/unsubscribe?token=${encodeURIComponent(referrerLead.unsubscribeToken)}`
          : '';
        const mail = await sendReferralBonusKeyEmail({
          to: referrerEmail,
          keyId: bonusKey.id,
          expiresAt: bonusExpiresAt,
          hostBaseUrl: hostBase,
          unsubUrl,
          env,
          fetchImpl,
        });
        if (mail.sent) {
          await data.recordDailyEmailSend('transactional', 1, now);
        }
        analytics.record({
          event: 'referral_key_awarded',
          path: '/api/join',
          target: session.code,
          utmSource: 'in_room',
          utmMedium: 'podium',
          utmCampaign: 'guest_to_host',
          refCode: fresh.refCode || '',
          sessionId: `ref_${session.code}`,
          meta: { bonusKeyId: bonusKey.id },
          now,
          ignoreBot: false,
        });
        log(`[referral] Awarded +1 bonus 12p Game Night Key to ${referrerEmail} (triggered by ${fresh.email} room ${session.code})`);
      });
    }
  }

  function cleanDeviceId(raw) {
    const s = String(raw || '').trim();
    return /^[a-zA-Z0-9_-]{12,64}$/.test(s) ? s : '';
  }

  function sendRateLimited(res, message, retryAfterMs = 60000) {
    const secs = Math.max(1, Math.ceil((retryAfterMs || 60000) / 1000));
    res.setHeader('Retry-After', String(secs));
    res.status(429).json({ ok: false, rateLimited: true, retryAfterSec: secs, error: message });
  }

  function hostBaseUrlFor(req) {
    if (env.PUBLIC_URL) return String(env.PUBLIC_URL).replace(/\/$/, '');
    if (req) return `${req.protocol}://${req.get('host')}`;
    return 'https://play.whisoo.com';
  }

  function marketingBaseUrlFor(req) {
    if (env.MARKETING_URL) return String(env.MARKETING_URL).replace(/\/$/, '');
    if (req && /^(localhost|127\.0\.0\.1)(:\d+)?$/i.test(String(req.get('host') || ''))) {
      return `${req.protocol}://${req.get('host')}`;
    }
    return 'https://whisoo.com';
  }

  function unsubUrlFor(req, unsubToken) {
    return `${hostBaseUrlFor(req)}/api/leads/unsubscribe?token=${encodeURIComponent(unsubToken)}`;
  }

  async function runLifecycleEmailSweep(now = Date.now()) {
    // Never auto-send lifecycle reminders from staging/sandbox OR while campaigns are paused.
    const curAppEnv = String(env.APP_ENV || 'production').trim().toLowerCase();
    if (curAppEnv === 'staging' || curAppEnv === 'sandbox' || !isEmailCampaignsEnabled(env)) {
      return {
        day1Sent: 0,
        midRescueSent: 0,
        remindersSent: 0,
        followupsSent: 0,
        winbackSent: 0,
        budgetSkipped: 0,
        paused: !isEmailCampaignsEnabled(env),
      };
    }
    let day1Sent = 0;
    let midRescueSent = 0;
    let remindersSent = 0;
    let followupsSent = 0;
    let winbackSent = 0;
    let budgetSkipped = 0;
    const leads = await data.listLeads();
    const hostBase = String(env.PUBLIC_URL || 'https://play.whisoo.com').replace(/\/$/, '');
    const marketingBase = String(env.MARKETING_URL || 'https://whisoo.com').replace(/\/$/, '');
    const DAY_MS = 24 * 60 * 60 * 1000;

    for (const lead of leads) {
      if (!lead || lead.unsubscribedAt || lead.paidOrderId || !lead.email) continue;
      const leadType = lead.leadType || 'trial';
      // Automated trial lifecycle only applies to trial / podium_guest leads with a pass key
      if (!['trial', 'podium_guest'].includes(leadType)) continue;
      const unsubUrl = `${hostBase}/api/leads/unsubscribe?token=${encodeURIComponent(lead.unsubscribeToken || '')}`;
      const ageMs = lead.createdAt ? now - lead.createdAt : 0;

      // Helper to check daily Resend budget headroom before each automated send
      const checkBudget = async () => {
        const okHeadroom = await hasLifecycleEmailHeadroom(now);
        if (!okHeadroom) budgetSkipped += 1;
        return okHeadroom;
      };

      // Email 3 (Highest urgency): T-24h unused key expiry reminder
      if (!lead.sessionCreatedAt && !lead.expiryReminderSentAt && lead.keyId && lead.keyExpiresAt) {
        const remaining = lead.keyExpiresAt - now;
        if (remaining > 0 && remaining <= DAY_MS) {
          const key = await data.getKey(lead.keyId);
          if (key && !key.usedAt && !key.revokedAt) {
            if (!(await checkBudget())) break;
            const res = await sendTrialExpiryReminderEmail({
              to: lead.email,
              keyId: key.id,
              hostBaseUrl: hostBase,
              unsubUrl,
              gameCount: listGameMetas().length,
              maxPlayers: key.maxPlayers || TRIAL_PLAN.maxPlayers,
              env,
              fetchImpl,
            });
            if (res.sent) {
              lead.expiryReminderSentAt = now;
              await data.saveLead(lead);
              await data.recordDailyEmailSend('lifecycle', 1, now);
              remindersSent += 1;
              continue; // max 1 lifecycle email per lead per sweep
            }
          }
        }
      }

      // Email 4: Next-day (~20h) post-session feedback + segment-aware upgrade follow-up (requires marketing opt-in)
      const sessionAnchor = lead.gameFinishedAt || lead.sessionCreatedAt;
      if (lead.marketingOptIn && sessionAnchor && !lead.followupSentAt && now - sessionAnchor >= 20 * 60 * 60 * 1000) {
        if (!(await checkBudget())) break;
        const res = await sendTrialFollowupEmail({
          to: lead.email,
          leadSegment: lead.leadSegment || '',
          marketingUrl: marketingBase,
          unsubUrl,
          env,
          fetchImpl,
        });
        if (res.sent) {
          lead.followupSentAt = now;
          await data.saveLead(lead);
          await data.recordDailyEmailSend('lifecycle', 1, now);
          followupsSent += 1;
          continue;
        }
      }

      // Email 1: Day-1 (+24h) unused trial lineup guidance (contains paid pricing -> requires marketing opt-in)
      if (
        lead.marketingOptIn &&
        !lead.sessionCreatedAt &&
        !lead.day1LineupSentAt &&
        lead.keyId &&
        ageMs >= DAY_MS &&
        (!lead.keyExpiresAt || lead.keyExpiresAt - now > DAY_MS)
      ) {
        const key = await data.getKey(lead.keyId);
        if (key && !key.usedAt && !key.revokedAt) {
          if (!(await checkBudget())) break;
          const res = await sendTrialDay1LineupEmail({
            to: lead.email,
            keyId: key.id,
            leadSegment: lead.leadSegment || '',
            hostBaseUrl: hostBase,
            marketingUrl: marketingBase,
            unsubUrl,
            maxPlayers: key.maxPlayers || TRIAL_PLAN.maxPlayers,
            env,
            fetchImpl,
          });
          if (res.sent) {
            lead.day1LineupSentAt = now;
            await data.saveLead(lead);
            await data.recordDailyEmailSend('lifecycle', 1, now);
            day1Sent += 1;
            continue;
          }
        }
      }

      // Email 2: Day-4 Date-Extension Rescue (requires marketing opt-in)
      const totalWindowMs = lead.keyExpiresAt && lead.createdAt ? lead.keyExpiresAt - lead.createdAt : 0;
      if (
        lead.marketingOptIn &&
        !lead.sessionCreatedAt &&
        !lead.midTrialRescueSentAt &&
        lead.keyId &&
        ageMs >= 4 * DAY_MS &&
        totalWindowMs >= 6.5 * DAY_MS &&
        lead.keyExpiresAt - now > DAY_MS
      ) {
        const key = await data.getKey(lead.keyId);
        if (key && !key.usedAt && !key.revokedAt) {
          if (!(await checkBudget())) break;
          const res = await sendTrialMidRescueEmail({
            to: lead.email,
            keyId: key.id,
            expiresAt: key.expiresAt,
            hostBaseUrl: hostBase,
            unsubUrl,
            env,
            fetchImpl,
          });
          if (res.sent) {
            lead.midTrialRescueSentAt = now;
            await data.saveLead(lead);
            await data.recordDailyEmailSend('lifecycle', 1, now);
            midRescueSent += 1;
            continue;
          }
        }
      }

      // Email 5: Day-14 Win-Back (strictly opted-in non-buyers only)
      if (lead.marketingOptIn && !lead.winbackSentAt && ageMs >= 14 * DAY_MS) {
        if (!(await checkBudget())) break;
        const res = await sendTrialDay14WinbackEmail({
          to: lead.email,
          marketingUrl: marketingBase,
          unsubUrl,
          env,
          fetchImpl,
        });
        if (res.sent) {
          lead.winbackSentAt = now;
          await data.saveLead(lead);
          await data.recordDailyEmailSend('lifecycle', 1, now);
          winbackSent += 1;
        }
      }
    }
    return { day1Sent, midRescueSent, remindersSent, followupsSent, winbackSent, budgetSkipped };
  }

  const lifecycleSweepTimer = options.disableLifecycleTimer
    ? null
    : setInterval(() => {
        runLifecycleEmailSweep().catch((err) => logErr('[leads] lifecycle sweep:', err?.message || err));
      }, 60 * 60 * 1000);
  lifecycleSweepTimer?.unref?.();
  app.use(
    express.json({
      limit: '64kb',
      verify: (req, res, buf) => {
        req.rawBody = buf;
      },
    }),
  );
  // Gumroad Ping webhooks & Slack slash commands submit application/x-www-form-urlencoded bodies.
  app.use(
    express.urlencoded({
      extended: false,
      limit: '64kb',
      verify: (req, res, buf) => {
        req.rawBody = buf;
      },
    }),
  );

  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    path: `${basePath}/socket.io`,
    serveClient: false,
    cors: options.cors,
    maxHttpBufferSize: 64 * 1024,
    // Detect dead / half-open mobile and Wi-Fi sockets promptly (~25s) instead
    // of letting them sit as zombies for minutes. Clients auto-reconnect with
    // fast backoff and pull the latest state immediately on connect.
    pingInterval: 10000,
    pingTimeout: 15000,
  });

  const liveRooms = new Map(); // code -> live room (runtime + game state)
  // Anti-brute-force rate limiter for invalid 4-letter session code guesses
  // (shared across POST /api/join and tv:attach so bots/strangers cannot scan
  // for active rooms, while valid party joins on shared Wi-Fi are unaffected).
  const CODE_MISS_WINDOW_MS = options.codeMissWindowMs ?? 10 * 60 * 1000;
  const CODE_MISS_MAX = options.codeMissMax ?? 6;
  const codeMissByIp = new Map(); // ip -> number[] timestamps of wrong-code attempts

  function clientIpFromReq(req) {
    // Behind Cloudflare -> Caddy -> Node, trust CF-Connecting-IP when CF-Ray is present.
    const cfIp = req.headers?.['cf-ray'] ? String(req.headers['cf-connecting-ip'] || '').trim() : '';
    return normalizeIp(cfIp || req.ip || req.socket?.remoteAddress || 'unknown');
  }
  function clientIpFromSocket(socket) {
    const xf = String(socket.handshake.headers['x-forwarded-for'] || '').split(',')[0].trim();
    return xf || String(socket.handshake.address || 'unknown');
  }
  function pruneMisses(ip, now = Date.now()) {
    const list = codeMissByIp.get(ip);
    if (!list) return [];
    const fresh = list.filter((ts) => now - ts < CODE_MISS_WINDOW_MS);
    if (fresh.length) codeMissByIp.set(ip, fresh);
    else codeMissByIp.delete(ip);
    return fresh;
  }
  function isCodeGuessBlocked(ip) {
    return pruneMisses(ip).length >= CODE_MISS_MAX;
  }
  function recordCodeMiss(ip) {
    const now = Date.now();
    const list = pruneMisses(ip, now);
    list.push(now);
    codeMissByIp.set(ip, list);
  }
  function clearCodeMisses(ip) {
    codeMissByIp.delete(ip);
  }
  // TV pairing lock: pending approval requests when a TV enters only the
  // 4-letter join code without the session's secret tvToken.
  const TV_PAIR_TTL_MS = 2 * 60 * 1000;
  const MAX_PENDING_TV_PAIRS = 6;
  const pendingTvPairs = new Map(); // requestId -> { id, sessionId, socketId, pairCode, createdAt, timer }

  function ensureTvToken(session) {
    if (!session) return '';
    if (!session.tvToken) session.tvToken = randomToken(18);
    return session.tvToken;
  }

  function pairedTvCount(sessionId) {
    return io.sockets.adapter.rooms.get(`tv:${sessionId}`)?.size || 0;
  }

  function listPendingTvPairs(sessionId) {
    const out = [];
    for (const req of pendingTvPairs.values()) {
      if (req.sessionId === sessionId) {
        out.push({ id: req.id, pairCode: req.pairCode, requestedAt: req.createdAt });
      }
    }
    return out.sort((a, b) => a.requestedAt - b.requestedAt);
  }

  function removePendingTvPair(requestId) {
    const req = pendingTvPairs.get(requestId);
    if (!req) return null;
    if (req.timer) clearTimeout(req.timer);
    pendingTvPairs.delete(requestId);
    return req;
  }

  function clearPendingTvPairsForSession(sessionId, { notifyReason = '' } = {}) {
    let removed = 0;
    for (const [id, req] of pendingTvPairs.entries()) {
      if (req.sessionId !== sessionId) continue;
      removePendingTvPair(id);
      removed += 1;
      if (notifyReason) {
        io.to(req.socketId).emit('tv:pair_denied', { message: notifyReason });
      }
    }
    return removed;
  }

  function clearPendingTvPairForSocket(socketId) {
    const affectedSessionIds = new Set();
    for (const [id, req] of pendingTvPairs.entries()) {
      if (req.socketId !== socketId) continue;
      removePendingTvPair(id);
      affectedSessionIds.add(req.sessionId);
    }
    return affectedSessionIds;
  }

  async function notifyHostState(session) {
    if (!session || session.status !== 'open') return;
    const room = io.sockets.adapter.rooms.get(`host:${session.id}`);
    if (!room || room.size === 0) return;
    const ctx = await loadCtx(session);
    io.to(`host:${session.id}`).emit('host:state', stampState(hostPayloadFrom(ctx), syncMeta()));
  }
  // Pacing for simulated players in admin test sessions (overridable in tests).
  const TEST_TIMING = {
    dealStartMs: 1500,
    drawMs: 320,
    beginRoundMs: 900,
    tickMs: 320,
    stepMs: 1500,
    ...(options.testTiming || {}),
  };
  const log = (...args) => {
    if (!quiet) console.log(...args);
  };
  const logErr = (...args) => console.error(...args);

  // -------------------------------------------------------------------------
  // Realtime state management
  //  - every state payload carries a strictly increasing `rev` + server `epoch`;
  //  - broadcasts are built + emitted synchronously from in-memory caches on the
  //    hot path (no KV reads per action), serialized and coalesced per session;
  //  - game/host mutations are serialized per session so concurrent actions
  //    cannot interleave or double-apply transitions;
  //  - room persistence is coalesced (always saves the latest snapshot).
  // -------------------------------------------------------------------------
  const SYNC_EPOCH = crypto.randomUUID();
  let syncRev = 0;
  const nextSyncRev = () => ++syncRev;
  const syncMeta = () => ({ rev: nextSyncRev(), epoch: SYNC_EPOCH });
  const stampState = (payload, meta) => ({ ...(payload || {}), rev: meta.rev, epoch: meta.epoch });

  // In-memory caches (short TTL) so hot-path actions avoid repeated KV reads.
  const CACHE_TTL_MS = 5000;
  const sessionCache = new Map(); // session id -> { session, at }
  const userCache = new Map(); // user id -> { user, at }
  const ctxExtras = new Map(); // session id -> { members, leaderboard, at }
  const CTX_EXTRAS_TTL_MS = 20000;
  const ctxRefreshing = new Set();

  function rememberSession(session) {
    if (session && session.id) sessionCache.set(session.id, { session, at: Date.now() });
    return session;
  }
  function rememberUser(user) {
    if (user && user.id) userCache.set(user.id, { user, at: Date.now() });
    return user;
  }
  async function getSessionCached(id) {
    if (!id) return null;
    const hit = sessionCache.get(id);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.session;
    const s = await data.getSession(id);
    if (s) rememberSession(s);
    return s;
  }
  async function saveSessionCached(session) {
    rememberSession(session);
    const res = await data.saveSession(session);
    rememberSession(session);
    return res;
  }
  async function getUserCached(id) {
    if (!id) return null;
    const hit = userCache.get(id);
    if (hit && Date.now() - hit.at < CACHE_TTL_MS) return hit.user;
    const u = await data.getUser(id);
    if (u) rememberUser(u);
    return u;
  }
  async function saveUserCached(user) {
    rememberUser(user);
    const res = await data.saveUser(user);
    rememberUser(user);
    leaderboardDirty = true;
    return res;
  }
  async function getUsersCached(ids) {
    const out = new Map();
    const missing = [];
    for (const id of new Set(ids || [])) {
      if (!id) continue;
      const hit = userCache.get(id);
      if (hit && Date.now() - hit.at < CACHE_TTL_MS) out.set(id, hit.user);
      else missing.push(id);
    }
    if (missing.length) {
      const fetched = await data.getUsers(missing);
      for (const [id, u] of fetched) {
        rememberUser(u);
        out.set(id, u);
      }
    }
    return out;
  }
  let leaderboardCache = { list: [], at: 0, inflight: null };
  let leaderboardDirty = true;
  function invalidateCtx(sessionId) {
    if (sessionId) ctxExtras.delete(sessionId);
    leaderboardDirty = true;
    leaderboardCache.at = 0;
  }
  function invalidateLeaderboard() {
    leaderboardDirty = true;
    leaderboardCache.at = 0;
  }
  function rememberCtxExtras(session, ctx) {
    if (!session?.id) return;
    ctxExtras.set(session.id, { members: ctx.members, leaderboard: ctx.leaderboard, at: Date.now() });
  }
  function dropSessionCache(sessionId) {
    if (!sessionId) return;
    sessionCache.delete(sessionId);
    ctxExtras.delete(sessionId);
  }
  function dropUserCache(userId) {
    if (userId) userCache.delete(userId);
    leaderboardDirty = true;
  }

  // Periodically evict stale cache entries so memory stays bounded over long uptime.
  const cachePruneTimer = setInterval(() => {
    const now = Date.now();
    for (const [k, v] of sessionCache) if (now - v.at > CACHE_TTL_MS * 6) sessionCache.delete(k);
    for (const [k, v] of userCache) if (now - v.at > CACHE_TTL_MS * 6) userCache.delete(k);
    for (const [k, v] of ctxExtras) if (now - v.at > CTX_EXTRAS_TTL_MS * 6) ctxExtras.delete(k);
    for (const ip of [...codeMissByIp.keys()]) pruneMisses(ip, now);
  }, 60000);
  if (typeof cachePruneTimer.unref === 'function') cachePruneTimer.unref();

  // Per-session mutation queue: serializes host/player/timer/bot operations.
  const sessionOps = new Map(); // session id -> tail promise
  function withSessionLock(sessionId, fn) {
    const key = sessionId || '__global__';
    const prev = sessionOps.get(key) || Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    let tail;
    tail = run.catch(() => {}).finally(() => {
      if (sessionOps.get(key) === tail) sessionOps.delete(key);
    });
    sessionOps.set(key, tail);
    return run;
  }

  // Per-key / per-order serialization lock so single-use creation keys and
  // billing webhooks can never be double-redeemed under concurrent requests.
  const keyOps = new Map();
  function withKeyLock(lockId, fn) {
    const k = String(lockId || '__key__');
    const prev = keyOps.get(k) || Promise.resolve();
    const run = prev.catch(() => {}).then(fn);
    let tail;
    tail = run.catch(() => {}).finally(() => {
      if (keyOps.get(k) === tail) keyOps.delete(k);
    });
    keyOps.set(k, tail);
    return run;
  }

  // Per-session broadcast loop: one emission at a time, coalescing bursts to
  // the latest session state. Emits the new state before callers ack actions.
  const broadcastQueues = new Map(); // session id -> { running, pending, session, room, waiters }
  async function refreshCtxExtras(sessionId) {
    if (ctxRefreshing.has(sessionId)) return;
    ctxRefreshing.add(sessionId);
    try {
      const session = await data.getSession(sessionId);
      if (!session) return;
      const members = await sessionMembers(session);
      const leaderboard = await getLeaderboard(50);
      if (ctxExtras.has(sessionId)) ctxExtras.set(sessionId, { members, leaderboard, at: Date.now() });
    } catch {
      /* best effort */
    } finally {
      ctxRefreshing.delete(sessionId);
    }
  }
  function syncCtx(session, roomHint = null) {
    if (!session) return null;
    const extras = ctxExtras.get(session.id);
    if (!extras) return null;
    let room = null;
    if (session.gameCode) {
      room = liveRooms.get(session.gameCode) || roomHint || null;
      if (!room) return null; // room not in memory — fall back to async loadCtx
    }
    if (Date.now() - extras.at > CTX_EXTRAS_TTL_MS) {
      extras.at = Date.now();
      refreshCtxExtras(session.id).catch(() => {});
    }
    return { session, members: extras.members, leaderboard: extras.leaderboard, room };
  }
  function emitCtx(ctx) {
    const meta = syncMeta();
    try {
      io.to(`host:${ctx.session.id}`).emit('host:state', stampState(hostPayloadFrom(ctx), meta));
      io.to(`tv:${ctx.session.id}`).emit('tv:state', stampState(tvPayloadFrom(ctx), meta));
      for (const user of ctx.members) {
        io.to(`user:${user.id}`).emit('player:state', stampState(playerPayloadFrom(ctx, user), meta));
      }
    } catch (err) {
      logErr('[broadcast]', err);
    }
  }
  function broadcastSession(session, opts = {}) {
    if (!session) return Promise.resolve();
    const id = session.id;
    let q = broadcastQueues.get(id);
    if (!q) {
      q = { running: false, pending: false, session: null, room: null, waiters: [] };
      broadcastQueues.set(id, q);
    }
    q.session = session;
    if (opts.room) q.room = opts.room;
    q.pending = true;
    return new Promise((resolve) => {
      q.waiters.push(resolve);
      if (!q.running) runBroadcastLoop(id, q);
    });
  }
  async function runBroadcastLoop(id, q) {
    q.running = true;
    try {
      while (q.pending) {
        q.pending = false;
        const session = q.session;
        const roomHint = q.room;
        const waiters = q.waiters.splice(0);
        try {
          let ctx = syncCtx(session, roomHint);
          if (!ctx) ctx = await loadCtx(session);
          emitCtx(ctx);
        } catch (err) {
          logErr('[broadcast]', err);
        }
        for (const w of waiters) {
          try {
            w();
          } catch {}
        }
      }
    } finally {
      q.running = false;
      if (q.pending) runBroadcastLoop(id, q);
      else if (broadcastQueues.get(id) === q) broadcastQueues.delete(id);
    }
  }

  if (!quiet && !process.env.ADMIN_KEY) {
    console.warn('  [admin] ADMIN_KEY is not set — using the local development key "dev-admin". Set ADMIN_KEY in production.');
  }

  // -------------------------------------------------------------------------
  // Live rooms (per-game state, written through to the store)
  // -------------------------------------------------------------------------

  function serializeRoom(room) {
    return {
      code: room.code,
      gameId: room.gameId,
      sessionId: room.sessionId,
      sandbox: !!room.sandbox,
      version: Number.isFinite(room.version) ? room.version : 1,
      phase: room.phase,
      options: { ...room.options },
      tournamentMeta: room.tournamentMeta ? { ...room.tournamentMeta } : null,
      gameState: room.gameState,
      settled: !!room.settled,
      players: [...room.players.values()].map((p) => ({
        id: p.id,
        name: p.name,
        avatar: normalizeAvatarId(p.avatar) || defaultAvatarFor(p.id || p.name),
        drawn: !!p.drawn,
        bot: !!p.bot,
      })),
      botLog: (room.botLog || []).slice(-40),
      startedAt: room.startedAt || null,
      actionSeq: room.actionSeq || 0,
      actionLog: (room.actionLog || []).slice(-ACTION_LOG_MAX),
    };
  }

  function hydrateRoom(snap) {
    return {
      code: snap.code,
      gameId: snap.gameId,
      sessionId: snap.sessionId,
      sandbox: !!snap.sandbox,
      version: Number.isFinite(snap.version) ? snap.version : 1,
      phase: snap.phase,
      options: { ...(snap.options || {}) },
      tournamentMeta: snap.tournamentMeta ? { ...snap.tournamentMeta } : null,
      gameState: snap.gameState || null,
      settled: !!snap.settled,
      players: new Map(
        (snap.players || []).map((p) => [
          p.id,
          { id: p.id, name: p.name, avatar: normalizeAvatarId(p.avatar) || defaultAvatarFor(p.id || p.name), drawn: !!p.drawn, bot: !!p.bot },
        ]),
      ),
      botLog: Array.isArray(snap.botLog) ? snap.botLog : [],
      startedAt: snap.startedAt || null,
      actionSeq: Number.isFinite(snap.actionSeq) ? snap.actionSeq : 0,
      actionLog: Array.isArray(snap.actionLog) ? snap.actionLog : [],
      timerHandle: null,
      botTimers: new Map(),
      persistChain: Promise.resolve(),
      persistDirty: false,
      persistRunning: false,
    };
  }

  function persistRoom(room) {
    if (!room) return Promise.resolve();
    room.version = (Number.isFinite(room.version) ? room.version : 0) + 1;
    room.persistDirty = true;
    if (room.persistRunning) return room.persistChain;
    room.persistRunning = true;
    room.persistChain = (async () => {
      try {
        while (room.persistDirty) {
          room.persistDirty = false;
          if (liveRooms.get(room.code) !== room) break;
          try {
            const snap = serializeRoom(room);
            await data.saveRoomSnapshot(room.code, snap);
          } catch (err) {
            logErr('[store] room save failed:', err.message);
          }
        }
      } finally {
        room.persistRunning = false;
      }
    })();
    return room.persistChain;
  }

  // -------------------------------------------------------------------------
  // Privileged action log (admin always sees it; host only when the admin
  // switches sharing on for that session). Lives on the live room, persisted
  // with the room snapshot, and is snapshotted into session.gameLogs on settle.
  // -------------------------------------------------------------------------

  function pushActionLog(room, entry) {
    if (!room) return;
    if (!Array.isArray(room.actionLog)) room.actionLog = [];
    room.actionSeq = (Number.isFinite(room.actionSeq) ? room.actionSeq : room.actionLog.length) + 1;
    room.actionLog.push({ ...entry, id: room.actionSeq, ts: entry.ts || Date.now() });
    if (room.actionLog.length > ACTION_LOG_MAX) room.actionLog = room.actionLog.slice(-ACTION_LOG_MAX);
  }

  function recordPlayerAction(room, actorId, action, ts, mod, result = null) {
    if (!room || !action) return;
    const gameMod = mod || getGame(room.gameId);
    const st = room.gameState;
    const p = room.players.get(actorId);
    const sp = st?.players?.[actorId];
    let desc = null;
    try {
      desc =
        typeof gameMod?.describePlayerAction === 'function'
          ? gameMod.describePlayerAction(st, actorId, action, result)
          : null;
    } catch {
      desc = null;
    }
    if (typeof desc === 'string') desc = { text: desc };
    if (!desc || !desc.text) desc = { text: String(action.type || 'action') };
    pushActionLog(room, {
      ts,
      round: st?.round ?? 0,
      source: p?.bot ? 'bot' : 'player',
      bot: !!p?.bot,
      kind: desc.kind || 'action',
      actionType: action.type || '',
      actorId,
      actorName: p?.name || sp?.name || 'Player',
      actorNumber: sp?.number ?? null,
      actorRole: sp?.role ?? null,
      actorRoleLabel: desc.actorRoleLabel || null,
      text: String(desc.text),
    });
  }

  function recordHostAction(room, text, kind = 'host') {
    if (!room) return;
    pushActionLog(room, {
      ts: Date.now(),
      round: room.gameState?.round ?? 0,
      source: 'host',
      kind,
      actorId: null,
      actorName: 'Host',
      actorNumber: null,
      actorRole: null,
      actorRoleLabel: null,
      text,
    });
  }

  async function getLiveRoom(code) {
    if (!code) return null;
    let room = liveRooms.get(code);
    if (room) return room;
    const snap = await data.getRoomSnapshot(code);
    if (!snap) return null;
    // Re-check in case another concurrent call hydrated it while awaiting.
    room = liveRooms.get(code);
    if (room) return room;
    room = hydrateRoom(snap);
    liveRooms.set(code, room);
    syncTimer(room);
    const session = await getSessionCached(room.sessionId);
    if (session) await scheduleBots(room, session);
    return room;
  }

  /**
   * Read-only room view for admin overview / logs. Never populates `liveRooms`
   * and never starts round timers or bot schedulers as a side effect.
   */
  async function getRoomReadOnly(code) {
    if (!code) return null;
    const live = liveRooms.get(code);
    if (live) return live;
    const snap = await data.getRoomSnapshot(code);
    return snap ? hydrateRoom(snap) : null;
  }

  /**
   * Rehydrate all open sessions' active game rooms on server boot so timers and
   * sandbox bots resume cleanly after a VPS restart or deploy.
   */
  async function rehydrateOpenRooms() {
    let restored = 0;
    try {
      const sessions = await data.listSessions();
      for (const s of sessions) {
        if (s && s.status === 'open' && s.gameCode) {
          rememberSession(s);
          const room = await getLiveRoom(s.gameCode);
          if (room) restored += 1;
        }
      }
      if (restored > 0) log(`[boot] rehydrated ${restored} active game room(s) from ${store.constructor.name}`);
    } catch (err) {
      logErr('[boot] room rehydration failed:', err);
    }
    return restored;
  }

  async function newRoomCode() {
    for (let i = 0; i < 80; i++) {
      const code = randomCode(4);
      if (!liveRooms.has(code) && !(await data.getRoomSnapshot(code))) return code;
    }
    throw new Error('Could not allocate a game code.');
  }

  function clearRoomTimer(room) {
    if (room.timerHandle) {
      clearTimeout(room.timerHandle);
      room.timerHandle = null;
    }
  }

  function clearBotTimers(room) {
    if (!room?.botTimers) return;
    for (const handle of room.botTimers.values()) clearTimeout(handle);
    room.botTimers.clear();
  }

  function syncTimer(room) {
    clearRoomTimer(room);
    const st = room.gameState;
    if (!st || room.phase !== 'playing' || st.ended) return;
    // Test-bench rooms with a human seat never auto-resolve player turns on the clock:
    // bots wait their turns, and the human (or host force) drives every step.
    // Exception: sequential resolution beats (`step === 'resolving'`) and automated
    // firing sequences (`step === 'firing'` with active timer) always auto-tick.
    if (room.sandbox && st.step !== 'resolving' && st.step !== 'firing' && [...room.players.values()].some((p) => !p.bot)) return;
    const t = st.timer;
    if (!t || t.paused || !t.endsAt) return;
    const delay = Math.max(0, t.endsAt - Date.now());
    room.timerHandle = setTimeout(() => {
      room.timerHandle = null;
      withSessionLock(room.sessionId, async () => {
        try {
          const live = await getLiveRoom(room.code);
          if (!live || live.phase !== 'playing') return;
          const st2 = live.gameState;
          if (!st2 || st2.ended) return;
          const tt = st2.timer;
          if (!tt || tt.paused || !tt.endsAt || Date.now() < tt.endsAt - 30) {
            syncTimer(live);
            return;
          }
          await getGame(live.gameId).onTimer(st2, Date.now(), actionCtx);
          await afterRoomMutation(live);
        } catch (err) {
          logErr('[timer]', err);
        }
      }).catch(() => {});
    }, delay + 20);
    if (typeof room.timerHandle.unref === 'function') room.timerHandle.unref();
  }

  async function deleteRoom(room) {
    if (!room) return;
    clearRoomTimer(room);
    clearBotTimers(room);
    liveRooms.delete(room.code);
    room.persistDirty = false;
    try {
      await room.persistChain;
    } catch {}
    await data.deleteRoomSnapshot(room.code).catch(() => {});
  }

  async function settleGame(session, room) {
    if (!session || room.settled) return;
    const mod = getGame(room.gameId);
    const res = room.gameState?.result;
    if (!res) return;
    if (!session.scores || typeof session.scores !== 'object') session.scores = {};
    const users = await getUsersCached([...room.players.keys()]);
    const now = Date.now();
    const pointsRows = [];
    for (const userId of room.players.keys()) {
      const user = users.get(userId);
      if (!user) continue;
      const delta = res.points[userId] || 0;
      // Game-night score: starts at the session's starting points on join and
      // accumulates this session's game deltas. Global points remain all-time.
      const prevSession = Number.isFinite(session.scores[userId]) ? session.scores[userId] : session.startingPoints;
      const sessionTotal = prevSession + delta;
      session.scores[userId] = sessionTotal;
      user.points = (user.points || 0) + delta;
      user.gamesPlayed = (user.gamesPlayed || 0) + 1;
      const row = res.players.find((p) => p.id === userId);
      const teamWon =
        row &&
        ((row.team === 'citizen' && res.winner === 'citizens') ||
          (row.team === 'terrorist' && res.winner === 'terrorists') ||
          (row.team === 'champion' && res.winner === 'champion'));
      if (teamWon) user.wins = (user.wins || 0) + 1;
      await saveUserCached(user);
      pointsRows.push({ userId, name: user.name, delta, total: sessionTotal, globalTotal: user.points });
    }
    const winnerLabel =
      res.winnerLabel ||
      (res.winner === 'citizens' ? 'Citizens win' : res.winner === 'terrorists' ? 'Terrorists win' : 'Game complete');
    session.history = session.history || [];
    session.history.push({
      id: crypto.randomUUID(),
      gameId: room.gameId,
      title: mod.meta.title,
      finishedAt: now,
      round: res.round,
      winner: res.winner,
      winnerLabel,
      headline: res.headline || null,
      subline: res.subline || null,
      reason: res.reason,
      players: res.players.map((p) => ({
        userId: p.id,
        name: p.name,
        number: p.number ?? null,
        role: p.role ?? null,
        antibody: !!p.antibody,
        alive: p.alive ?? true,
        rank: p.rank ?? null,
        score: p.score ?? null,
        points: p.points,
      })),
      points: pointsRows,
    });
    if (session.history.length > 50) session.history = session.history.slice(-50);
    // Keep a snapshot of the privileged action log with the session so the
    // admin can review it for any finished game, even after the room is gone.
    if (!session.gameLogs || typeof session.gameLogs !== 'object') session.gameLogs = {};
    session.gameLogs[room.code] = {
      code: room.code,
      gameId: room.gameId,
      title: mod.meta.title,
      startedAt: room.startedAt || null,
      endedAt: now,
      entries: (room.actionLog || []).slice(-ACTION_LOG_MAX),
    };
    // Remember played hidden words per session so repeat games don't deal duplicates.
    if (Array.isArray(room.gameState?.hiddenUsed) && room.gameState.hiddenUsed.length) {
      if (!session.usedWords || typeof session.usedWords !== 'object') session.usedWords = {};
      const prev = Array.isArray(session.usedWords[room.gameId]) ? session.usedWords[room.gameId] : [];
      const merged = [...new Set([...prev, ...room.gameState.hiddenUsed])];
      session.usedWords[room.gameId] = merged.length > 1500 ? merged.slice(-1500) : merged;
    }
    room.settled = true;
    if (
      session.tournament &&
      session.tournament.status === 'active' &&
      room.tournamentMeta?.tournamentId === session.tournament.id
    ) {
      try {
        recordHeatResult(session.tournament, res, { now });
      } catch (err) {
        logErr('[tournament] recordHeatResult failed:', err?.message || err);
      }
    }
    await saveSessionCached(session);
    if (!session.sandbox) {
      if (session.tier === 'trial' || session.tier === 'trial_free') {
        const lead = await data.findLeadBySessionId(session.id);
        if (lead && !lead.gameFinishedAt) {
          lead.gameFinishedAt = now;
          await data.saveLead(lead);
          await data.recordFunnelEvent('game_finished', lead.source || 'direct');
        }
      } else if ((session.history || []).length === 1) {
        await data.recordFunnelEvent('game_finished', 'paid');
      }
      analytics.record({
        event: 'game_finished',
        path: '/tv',
        target: session.game?.gameId || '',
        sessionId: `room_${session.code}`,
        ignoreBot: false,
      });
    }
  }

  function sessionScoreFor(session, userId) {
    const v = session?.scores?.[userId];
    return Number.isFinite(v) ? v : session?.startingPoints || 0;
  }

  function ensureSessionScore(session, userId) {
    if (!session.scores || typeof session.scores !== 'object') session.scores = {};
    if (!Number.isFinite(session.scores[userId])) session.scores[userId] = session.startingPoints || 0;
    return session.scores[userId];
  }

  /** Session standings (this game night only): highest score first; equal scores share a rank. */
  function avatarForUser(u) {
    if (!u) return defaultAvatarFor('whisoo');
    return normalizeAvatarId(u.avatar) || defaultAvatarFor(u.id || u.name);
  }

  function standingsFor(session, members) {
    const rows = members
      .map((u) => ({
        id: u.id,
        name: u.name,
        avatar: avatarForUser(u),
        points: sessionScoreFor(session, u.id),
        gamesPlayed: u.gamesPlayed || 0,
        wins: u.wins || 0,
      }))
      .sort((a, b) => b.points - a.points || String(a.name).localeCompare(String(b.name)));
    let prevPoints = null;
    let prevRank = 0;
    rows.forEach((row, i) => {
      if (prevPoints !== null && row.points === prevPoints) row.rank = prevRank;
      else {
        row.rank = i + 1;
        prevRank = row.rank;
        prevPoints = row.points;
      }
    });
    return rows;
  }

  function finalRankingFor(session, members) {
    const memberById = new Map((members || []).map((u) => [u.id, u]));
    if (Array.isArray(session.finalRanking) && session.finalRanking.length) {
      return session.finalRanking
        .slice()
        .map((row) => ({
          ...row,
          avatar: normalizeAvatarId(row.avatar) || avatarForUser(memberById.get(row.id) || row),
          winningPhrase: normalizeWinningPhrase(row.winningPhrase || winningPhraseFor(session, row.id)),
        }))
        .sort((a, b) => a.rank - b.rank || b.points - a.points || String(a.name).localeCompare(String(b.name)));
    }
    return standingsFor(session, members).map((row) => ({
      ...row,
      winningPhrase: winningPhraseFor(session, row.id),
    }));
  }

  async function afterRoomMutation(room, sessionArg = null) {
    const session = sessionArg || (await getSessionCached(room.sessionId));
    const st = room.gameState;
    if (st?.ended && room.phase !== 'ended') room.phase = 'ended';
    if (st?.ended && !room.settled && session) {
      await settleGame(session, room);
      invalidateCtx(session.id); // member points + leaderboard changed
      rememberSession(session);
    }
    if (st?.ended) {
      clearRoomTimer(room);
      clearBotTimers(room);
    } else {
      syncTimer(room);
    }
    // Commit snapshot before broadcasting/acking so a crash or restart can
    // never roll the game back to an earlier round.
    await persistRoom(room);
    if (session) await broadcastSession(session, { room });
    if (!st?.ended && session) await scheduleBots(room, session);
  }

  // -------------------------------------------------------------------------
  // Bot players (admin test bench): drive bot members of sandbox rooms
  // -------------------------------------------------------------------------

  /** Per-speed pacing for simulated players. Fast mode defaults to TEST_TIMING. */
  function botTiming(session) {
    if (session?.botSpeed === 'fast') {
      return {
        dealStart: TEST_TIMING.dealStartMs,
        draw: TEST_TIMING.drawMs,
        begin: TEST_TIMING.beginRoundMs,
        tick: TEST_TIMING.tickMs,
        step: TEST_TIMING.stepMs,
        spacing: Math.max(4, Math.min(TEST_TIMING.tickMs, 40)),
      };
    }
    // Watchable default: bots think for a beat and move one at a time so a
    // human can follow every move (draws ~0.9s apart; actions ~1.8s apart after
    // a ~3s think; rounds also wait for the host to start them).
    return { dealStart: 1000, draw: 900, drawSpacing: 900, begin: 1300, tick: 2800, spacing: 1800, step: 3000 };
  }

  /**
   * Ask the game's bot.js brain what it would do, using only the phone's private
   * view — then keep only the proposals the engine would accept right now
   * (trial-run on a cloned state so pending/skip logic never gets stuck on a
   * stale or rolled-away candidate).
   */
  async function botCandidateActions(room, mod, bot) {
    const brain = getBot(room.gameId);
    if (!brain || typeof brain.actions !== 'function') return [];
    if (typeof mod.handleAction !== 'function') return [];
    const list = [...room.players.values()];
    const ctx = {
      phase: room.phase,
      drawn: !!bot.drawn,
      drawnCount: list.filter((p) => p.drawn).length,
      totalPlayers: list.length,
      now: Date.now(),
    };
    let out;
    try {
      const view = mod.playerView(room.gameState, bot.id, ctx);
      if (!view) return [];
      // Bots may be async (e.g. Hidden Word asks the similarity scorer for a
      // related clue). `similarity` is the same scorer real players' clues use.
      out = await brain.actions(view, {
        round: room.gameState?.round ?? 0,
        rng: Math.random,
        similarity: actionCtx.similarity,
      });
    } catch {
      return [];
    }
    const listOut = Array.isArray(out) ? out : out ? [out] : [];
    const valid = [];
    for (const action of listOut) {
      if (!action || typeof action !== 'object') continue;
      try {
        const probe = structuredClone(room.gameState);
        const probeRes = await mod.handleAction(probe, bot.id, action, Date.now(), actionCtx);
        if (probeRes && probeRes.ok) valid.push(action);
      } catch {
        /* ignore malformed candidates */
      }
    }
    return valid;
  }

  /**
   * Schedule the next bot moves for a sandbox room. Bots see only what a real
   * phone would see (playerView) and act through the same handleAction path as
   * real players; timers are keyed per action so broadcasts cannot stack.
   */
  async function scheduleBots(room, session) {
    if (!room || !room.botTimers || !room.gameState || room.gameState.ended) return;
    if (room.gameState.timer?.paused) return;
    // Between rounds the game waits for the host to press "Start next round".
    if (room.gameState.awaitingNextRound) return;
    if (!session?.sandbox) return;
    if (typeof getBot(room.gameId)?.actions !== 'function') return;
    const players = [...room.players.values()];
    const bots = players.filter((p) => p.bot);
    if (!bots.length) return;
    const st = room.gameState;
    const mod = getGame(room.gameId);
    if (!mod) return;
    const t = botTiming(session);

    const queue = (key, ms, fn) => {
      if (room.botTimers.has(key)) return;
      const handle = setTimeout(() => {
        room.botTimers.delete(key);
        withSessionLock(room.sessionId, async () => {
          try {
            const live = await getLiveRoom(room.code);
            if (!live || live.gameState?.ended) return;
            await fn(live);
          } catch (err) {
            logErr('[bots]', err);
          }
        }).catch(() => {});
      }, Math.max(0, ms));
      if (typeof handle.unref === 'function') handle.unref();
      room.botTimers.set(key, handle);
    };

    if (room.phase === 'dealing') {
      // Bots draw on a stagger; once every player has drawn, the sandbox begins Round 1 by itself.
      let slot = 0;
      for (const bot of bots) {
        if (bot.drawn) continue;
        queue(`draw:${bot.id}`, t.dealStart + slot * (t.drawSpacing ?? t.spacing), async (live) => {
          if (live.phase !== 'dealing') return;
          const p = live.players.get(bot.id);
          if (!p || p.drawn) return;
          p.drawn = true;
          await afterRoomMutation(live);
        });
        slot += 1;
      }
      if (players.every((p) => p.drawn) && st.round === 0 && typeof mod.beginRound1 === 'function') {
        queue('host:begin', t.begin, async (live) => {
          if (live.phase !== 'dealing') return;
          const m = getGame(live.gameId);
          if (!m || typeof m.beginRound1 !== 'function' || live.gameState.round !== 0) return;
          await m.beginRound1(live.gameState, Date.now());
          live.phase = 'playing';
          await afterRoomMutation(live);
        });
      }
      return;
    }
    if (room.phase !== 'playing') return;

    let slot = 0;
    for (const bot of bots) {
      if (!(await botCandidateActions(room, mod, bot)).length) continue;
      queue(`act:${bot.id}`, t.tick + slot * t.spacing, async (live) => {
        if (live.phase !== 'playing') return;
        const m = getGame(live.gameId);
        const p = live.players.get(bot.id);
        if (!m || !p) return;
        // The view may have changed while the timer waited; re-ask the brain and
        // apply the first candidate the engine accepts (checked synchronously).
        const candidates = await botCandidateActions(live, m, p);
        const brain = getBot(live.gameId);
        for (const action of candidates) {
          let text = '';
          try {
            const view = m.playerView(live.gameState, bot.id, {
              phase: live.phase,
              drawn: !!p.drawn,
              drawnCount: [...live.players.values()].filter((x) => x.drawn).length,
              totalPlayers: live.players.size,
              now: Date.now(),
            });
            text = brain && typeof brain.describe === 'function' ? brain.describe(action, view) : action.type;
          } catch {
            text = action.type || '';
          }
          const round = live.gameState.round ?? 0;
          const actionNow = Date.now();
          const result = await m.handleAction(live.gameState, bot.id, action, actionNow, actionCtx);
          if (result && result.ok) {
            // Activity log for the admin test bench (never sent to TVs/phones).
            if (!Array.isArray(live.botLog)) live.botLog = [];
            live.botLog.push({ ts: Date.now(), round, bot: p.name, text: text || action.type });
            if (live.botLog.length > 60) live.botLog = live.botLog.slice(-60);
            // Unified privileged action log (admin always; host if shared).
            recordPlayerAction(live, bot.id, action, actionNow, m, result);
            await afterRoomMutation(live);
            return;
          }
        }
        // Nothing to do (e.g. a teammate acted first): re-run the scheduler so
        // other bots or the forced-step timer take over.
        if (live.phase === 'playing' && !live.gameState?.ended) await scheduleBots(live, session);
      });
      slot += 1;
    }

  }

  // -------------------------------------------------------------------------
  // Context + payload builders (TV-safe / redacted per audience)
  // -------------------------------------------------------------------------

  async function sessionMembers(session) {
    const ids = session.members || [];
    if (ids.length === 0) return [];
    const users = await getUsersCached(ids);
    return ids.map((id) => users.get(id)).filter((u) => u && u.sessionId === session.id);
  }

  async function getLeaderboard(limit = 50) {
    const now = Date.now();
    // Only rescan users when user data has actually changed (or never loaded),
    // throttled to at most once every 3s so 1,000+ concurrent players never
    // hammer the store with full user scans.
    if (leaderboardCache.at > 0 && (!leaderboardDirty || now - leaderboardCache.at < 3000)) {
      return leaderboardCache.list.slice(0, limit);
    }
    if (!leaderboardCache.inflight) {
      leaderboardDirty = false;
      leaderboardCache.inflight = data
        .listUsers()
        .then((users) => {
          const list = users
            .filter((u) => !u.bot)
            .sort((a, b) => (b.points || 0) - (a.points || 0) || String(a.name).localeCompare(String(b.name)))
            .slice(0, 50)
            .map(publicUser);
          leaderboardCache = { list, at: Date.now(), inflight: null };
          return list;
        })
        .catch((err) => {
          leaderboardCache.inflight = null;
          leaderboardDirty = true;
          logErr('[leaderboard]', err.message);
          return leaderboardCache.list || [];
        });
    }
    const list = await leaderboardCache.inflight;
    return list.slice(0, limit);
  }

  async function loadCtx(session) {
    const members = await sessionMembers(session);
    const leaderboard = await getLeaderboard(50);
    let room = null;
    if (session.gameCode) room = await getLiveRoom(session.gameCode);
    const ctx = { session, members, leaderboard, room };
    rememberCtxExtras(session, ctx);
    return ctx;
  }

  function roomWrapper(room, mod) {
    const plist = [...room.players.values()];
    const avatars = {};
    const avatarsByName = {};
    for (const p of plist) {
      const av = normalizeAvatarId(p.avatar) || defaultAvatarFor(p.id || p.name);
      avatars[p.id] = av;
      avatarsByName[p.name] = av;
    }
    return {
      code: room.code,
      gameId: room.gameId,
      gameTitle: mod.meta.title,
      phase: room.phase,
      players: plist.map((p) => ({
        id: p.id,
        name: p.name,
        avatar: avatars[p.id],
        drawn: !!p.drawn,
        isHost: false,
      })),
      avatars,
      avatarsByName,
      playerCount: room.players.size,
      minPlayers: mod.meta.minPlayers,
      maxPlayers: mod.meta.maxPlayers,
      options: room.options,
      joinUrls: [],
      publicUrl: null,
    };
  }

  function publicSession(session, members) {
    return {
      id: session.id,
      name: session.name,
      code: session.code,
      hostName: session.hostName,
      memberCount: members.length,
      finalized: !!session.finalizedAt,
      members: members.map((u) => ({
        id: u.id,
        name: u.name,
        avatar: avatarForUser(u),
        points: sessionScoreFor(session, u.id),
        globalPoints: u.points || 0,
      })),
    };
  }

  function hostPayloadFrom({ session, members, leaderboard, room }) {
    let game = null;
    if (room) {
      const mod = getGame(room.gameId);
      const st = room.gameState;
      const list = [...room.players.values()];
      const drawnCount = list.filter((p) => p.drawn).length;
      const ctx = { phase: room.phase, drawnCount, totalPlayers: list.length, now: Date.now() };
      const pub = st && room.phase !== 'briefing' ? mod.publicView(st, ctx) : null;
      game = {
        code: room.code,
        version: room.version || 1,
        gameId: room.gameId,
        title: mod.meta.title,
        phase: room.phase,
        // Rules Race distinguishes full rounds (host-started) from single
        // turns; its publicView exposes roundNumber/turnNumber/turnTotal.
        round: pub?.roundNumber ?? st?.round ?? 0,
        turnNumber: pub?.turnNumber ?? 0,
        turnTotal: pub?.turnTotal ?? 0,
        currentPlayerName: pub?.currentPlayerName ?? null,
        awaitingNextRound: !!st?.awaitingNextRound,
        nextRound: pub?.nextRound ?? st?.awaitingRound ?? null,
        timer: st?.timer ?? null,
        roundMs: st?.roundMs ?? null,
        totalPlayers: list.length,
        drawnCount,
        allDrawn: list.length > 0 && drawnCount === list.length,
        players: list.map((p) => ({
          id: p.id,
          name: p.name,
          avatar: normalizeAvatarId(p.avatar) || defaultAvatarFor(p.id || p.name),
          drawn: !!p.drawn,
          alive: st?.players?.[p.id]?.alive !== false,
          deathRound: st?.players?.[p.id]?.deathRound ?? null,
        })),
        aliveCount: pub?.current?.aliveCount ?? list.length,
        infectedCount: pub?.current?.infectedCount ?? null,
        cureProgress: pub?.current?.cureProgress ?? 0,
        events: pub?.events ?? [],
        host: pub?.host ?? null,
        ended: !!st?.ended,
        settled: !!room.settled,
        result: st?.ended ? st.result : null,
      };
      // The action log is shared with the host only while the admin has
      // switched sharing on for this session.
      if (session.hostLog) game.actionLog = (room.actionLog || []).slice(-120);
    }
    const games = listGameMetas().map((m) => ({
      ...m,
      optionDefs: getGame(m.id).meta.optionDefs,
      tournament: tournamentConfigFor(getGame(m.id).meta),
    }));
    const standings = standingsFor(session, members);
    const tournament = session.tournament ? tournamentPublicView(session.tournament) : null;
    return {
      session: {
        id: session.id,
        name: session.name,
        code: session.code,
        tier: session.tier || 'standard',
        maxPlayers: session.maxPlayers || null,
        sessionHours: session.sessionHours || null,
        expiresAt: session.expiresAt || null,
        expired: isSessionExpired(session),
        hasHostPin: !!session.hostPinHash,
        tvToken: ensureTvToken(session),
        tvCount: pairedTvCount(session.id),
        pendingTvPairs: listPendingTvPairs(session.id),
        hostName: session.hostName,
        status: session.status,
        sandbox: !!session.sandbox,
        botSpeed: session.botSpeed || null,
        hostLog: !!session.hostLog,
        finalized: !!session.finalizedAt,
        finalizedAt: session.finalizedAt || null,
        finalRanking: session.finalizedAt ? finalRankingFor(session, members) : null,
        startingPoints: session.startingPoints,
        defaultGameId: session.defaultGameId || 'virus',
        gameOptions: session.gameOptions || {},
        gameCode: session.gameCode || null,
        tournament,
        createdAt: session.createdAt,
        members: members.map((u) => ({
          id: u.id,
          name: u.name,
          avatar: avatarForUser(u),
          points: sessionScoreFor(session, u.id),
          globalPoints: u.points || 0,
          gamesPlayed: u.gamesPlayed || 0,
          wins: u.wins || 0,
          hasWinningPhrase: !!winningPhraseFor(session, u.id),
        })),
        standings,
        history: (session.history || []).slice().reverse(),
      },
      game,
      games,
      standings,
      leaderboard: leaderboard.slice(0, 30),
      joinUrls: joinUrlsFor(session.code),
      publicUrl: process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/$/, '') : null,
      serverNow: Date.now(),
    };
  }

  function tvPayloadFrom({ session, members, leaderboard, room }) {
    const standings = standingsFor(session, members);
    const tournament = session.tournament ? tournamentPublicView(session.tournament) : null;
    const base = {
      session: {
        name: session.name,
        code: session.code,
        hostName: session.hostName,
        startingPoints: session.startingPoints,
        memberCount: members.length,
        finalized: !!session.finalizedAt,
        members: members.map((u) => ({ id: u.id, name: u.name, avatar: avatarForUser(u), points: sessionScoreFor(session, u.id) })),
        history: (session.history || [])
          .slice(-5)
          .reverse()
          .map((h) => ({
            title: h.title,
            winner: h.winner,
            winnerLabel: h.winnerLabel || null,
            reason: h.reason,
            finishedAt: h.finishedAt,
          })),
      },
      tournament,
      standings,
      leaderboard: leaderboard.slice(0, 10),
      joinUrls: joinUrlsFor(session.code),
      publicUrl: process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/$/, '') : null,
      serverNow: Date.now(),
    };
    if (session.finalizedAt) {
      return {
        ...base,
        phase: 'final',
        finalizedAt: session.finalizedAt,
        finalRanking: finalRankingFor(session, members),
      };
    }
    if (!session.gameCode || !room) {
      const gameId = session.defaultGameId || 'virus';
      const mod = getGame(gameId);
      return {
        ...base,
        phase: 'waiting',
        gameSetup: mod
          ? {
              gameId,
              title: mod.meta.title,
              tagline: mod.meta.tagline,
              minPlayers: mod.meta.minPlayers,
              maxPlayers: mod.meta.maxPlayers,
              options: session.gameOptions || {},
            }
          : null,
        games: listGameMetas(),
      };
    }
    const mod = getGame(room.gameId);
    if (room.phase === 'briefing') {
      return {
        ...base,
        phase: 'briefing',
        game: {
          code: room.code,
          version: room.version || 1,
          gameId: room.gameId,
          title: mod.meta.title,
          tagline: mod.meta.tagline || null,
          room: roomWrapper(room, mod),
          view: null,
        },
      };
    }
    const list = [...room.players.values()];
    const drawnCount = list.filter((p) => p.drawn).length;
    const ctx = { phase: room.phase, drawnCount, totalPlayers: list.length, now: Date.now() };
    const view = mod.publicView(room.gameState, ctx);
    return {
      ...base,
      phase: room.phase,
      game: {
        code: room.code,
        version: room.version || 1,
        gameId: room.gameId,
        title: mod.meta.title,
        room: roomWrapper(room, mod),
        view,
      },
    };
  }

  function playerPayloadFrom({ session, members, leaderboard, room }, user) {
    const baseUser = publicUser(user);
    const you = {
      ...baseUser,
      // `points` is this game night's score; `globalPoints` is the all-time profile total.
      points: sessionScoreFor(session, user.id),
      globalPoints: baseUser.points || 0,
      winningPhrase: winningPhraseFor(session, user.id),
    };
    const tournament = session.tournament ? tournamentPublicView(session.tournament) : null;
    const tournamentYou = session.tournament ? tournamentPlayerStatus(session.tournament, user.id) : null;
    const base = {
      session: {
        name: session.name,
        code: session.code,
        startingPoints: session.startingPoints,
        memberCount: members.length,
        finalized: !!session.finalizedAt,
        members: members.map((u) => ({
          id: u.id,
          name: u.name,
          avatar: avatarForUser(u),
          points: sessionScoreFor(session, u.id),
          isYou: u.id === user.id,
        })),
      },
      you,
      tournament,
      tournamentYou,
      standings: standingsFor(session, members),
      leaderboard: leaderboard.slice(0, 10),
      serverNow: Date.now(),
    };
    if (session.finalizedAt) {
      const ranking = finalRankingFor(session, members);
      const mine = ranking.find((r) => r.id === user.id) || null;
      return {
        ...base,
        mode: 'final',
        sessionId: session.id,
        gamesPlayed: (session.history || []).map((h) => h.title).filter(Boolean),
        podiumCtaEnabled: !isStagingEnv && !session.sandbox,
        finalRanking: ranking,
        finalPlace: mine ? { rank: mine.rank, points: mine.points } : null,
        gameSetup: null,
      };
    }
    if (!room || !session.gameCode) {
      const gameId = session.defaultGameId || 'virus';
      const mod = getGame(gameId);
      return {
        ...base,
        mode: 'waiting',
        games: listGameMetas(),
        gameSetup: mod
          ? {
              gameId,
              title: mod.meta.title,
              tagline: mod.meta.tagline,
              minPlayers: mod.meta.minPlayers,
              maxPlayers: mod.meta.maxPlayers,
              options: session.gameOptions || {},
            }
          : null,
      };
    }
    const mod = getGame(room.gameId);
    const list = [...room.players.values()];
    if (!room.players.has(user.id)) {
      return {
        ...base,
        mode: 'spectator',
        game: {
          title: mod.meta.title,
          gameId: room.gameId,
          phase: room.phase,
          round: room.gameState?.round ?? 0,
          players: list.map((p) => p.name),
          tournamentMeta: room.tournamentMeta || null,
        },
      };
    }
    const drawnCount = list.filter((p) => p.drawn).length;
    const briefing = room.phase === 'briefing';
    const ctx = {
      // Pre-game briefing: hand engines the pre-draw view so no role/card is
      // ever sent to phones before the host opens the draw.
      phase: briefing ? 'dealing' : room.phase,
      drawn: briefing ? false : room.players.get(user.id)?.drawn || false,
      drawnCount: briefing ? 0 : drawnCount,
      totalPlayers: list.length,
      now: Date.now(),
    };
    const view = mod.playerView(room.gameState, user.id, ctx);
    const avatars = {};
    const avatarsByName = {};
    for (const p of list) {
      const av = normalizeAvatarId(p.avatar) || defaultAvatarFor(p.id || p.name);
      avatars[p.id] = av;
      avatarsByName[p.name] = av;
    }
    return {
      ...base,
      mode: 'game',
      room: {
        code: room.code,
        version: room.version || 1,
        gameId: room.gameId,
        gameTitle: mod.meta.title,
        phase: room.phase,
        you: { id: user.id, name: user.name, avatar: avatarForUser(user), isHost: false },
        players: list.map((p) => ({
          id: p.id,
          name: p.name,
          avatar: avatars[p.id],
          isHost: false,
          drawn: !!p.drawn,
          isYou: p.id === user.id,
        })),
        avatars,
        avatarsByName,
        playerCount: list.length,
        minPlayers: mod.meta.minPlayers,
        maxPlayers: mod.meta.maxPlayers,
        options: room.options,
        optionDefs: mod.meta.optionDefs,
        canStart: false,
        allDrawn: list.length > 0 && drawnCount === list.length,
        undrawnCount: list.length - drawnCount,
        sessionName: session.name,
        sessionCode: session.code,
      },
      view,
    };
  }

  async function sendHostState(socket, session) {
    const ctx = await loadCtx(session);
    socket.emit('host:state', stampState(hostPayloadFrom(ctx), syncMeta()));
  }

  async function sendPlayerState(socket, session, user) {
    const ctx = await loadCtx(session);
    socket.emit('player:state', stampState(playerPayloadFrom(ctx, user), syncMeta()));
  }

  // -------------------------------------------------------------------------
  // Session closing
  // -------------------------------------------------------------------------

  async function closeSessionInternal(session, { deleteRecord = false, reason = 'This session was closed.' } = {}) {
    if (session.gameCode) {
      const room = await getLiveRoom(session.gameCode);
      if (room) await deleteRoom(room);
      session.gameCode = null;
    }
    const members = await sessionMembers(session);
    for (const u of members) {
      if (u.sessionId === session.id) {
        u.sessionId = null;
        await saveUserCached(u);
      }
    }
    await data.removeSessionLookups(session);
    clearPendingTvPairsForSession(session.id, { notifyReason: reason });
    io.to(`host:${session.id}`).emit('host:closed', { reason });
    io.to(`tv:${session.id}`).emit('tv:session_closed', { reason });
    for (const u of members) io.to(`user:${u.id}`).emit('session:closed', { reason });
    io.in(`host:${session.id}`).socketsLeave(`host:${session.id}`);
    io.in(`tv:${session.id}`).socketsLeave(`tv:${session.id}`);
    for (const u of members) io.in(`user:${u.id}`).socketsLeave(`user:${u.id}`);

    dropSessionCache(session.id);
    session.status = 'closed';
    session.closedAt = Date.now();
    if (deleteRecord) await data.deleteSessionRecord(session.id);
    else await saveSessionCached(session);
    // Sandbox (admin test bench) bots are throwaway profiles: remove them.
    if (session.sandbox) {
      for (const u of members) {
        if (u.bot) await data.deleteUser(u).catch(() => {});
      }
    }
  }

  async function startGameOnSession(session, gameId, { playerIds = null, tournamentMeta = null } = {}) {
    if (session.finalizedAt) return fail('The session has ended. Return to the lobby to play more games.');
    if (isSessionExpired(session)) {
      return fail('This host pass has expired. End the session to reveal final standings, or start a new pass.');
    }
    if (session.gameCode) return fail('A game is already running. Finish it first.');
    const mod = getGame(gameId);
    if (!mod) return fail('Unknown game.');
    const allMembers = await sessionMembers(session);
    const byId = new Map(allMembers.map((u) => [u.id, u]));
    const members = Array.isArray(playerIds) ? playerIds.map((id) => byId.get(id)).filter(Boolean) : allMembers;
    if (members.length < mod.meta.minPlayers) {
      return fail(`Need at least ${mod.meta.minPlayers} members to start ${mod.meta.title} (currently ${members.length}).`);
    }
    if (mod.meta.maxPlayers != null && members.length > mod.meta.maxPlayers) {
      return fail(`Too many members for ${mod.meta.title} (max ${mod.meta.maxPlayers}). Remove ${members.length - mod.meta.maxPlayers} member(s) first.`);
    }
    const missingPhrase = members.filter((u) => !winningPhraseFor(session, u.id));
    if (missingPhrase.length) {
      const names = missingPhrase.map((u) => u.name).join(', ');
      return fail(`Waiting for a winning phrase from ${names}. Every player must enter one before starting.`);
    }
    const options = { ...(session.gameOptions || {}) };
    for (const def of mod.meta.optionDefs) if (options[def.key] === undefined) options[def.key] = def.default;
    // Test rooms always use the quickest options (e.g. 1 deck cycle, 5-minute rounds).
    if (session.sandbox) Object.assign(options, quickTestOptions(mod));
    const now = Date.now();
    // Give engines that ask for it a public description of the similarity scorer
    // (Hidden Word shows it on the TV/phone); never persisted into session options.
    const createOptions = { ...options };
    if (session.sandbox && session.botSpeed === 'fast') {
      // Fast sandbox rooms speed up sequential resolution beats (automated socket
      // tests with tiny testTiming still exercise the real resolving state machine).
      createOptions.beatScale = TEST_TIMING.stepMs <= 20 ? 0.005 : 0.25;
    }
    if (similarity && typeof similarity.describe === 'function') createOptions.scorerInfo = similarity.describe();
    if (Array.isArray(session.usedWords?.[gameId]) && session.usedWords[gameId].length) {
      createOptions.usedWords = session.usedWords[gameId];
    }
    const state = await mod.createGame({
      players: members.map((u) => ({
        id: u.id,
        name: u.name,
        avatar: avatarForUser(u),
        sessionPoints: sessionScoreFor(session, u.id),
      })),
      options: createOptions,
      now,
    });
    const code = await newRoomCode();
    const room = {
      code,
      gameId,
      sessionId: session.id,
      sandbox: !!session.sandbox,
      version: 1,
      // Real sessions open on the pre-game briefing on the TV + phones; the
      // host starts the card draw with { type: 'startDealing' }. Sandbox
      // (admin test bench) rooms keep the immediate card draw.
      phase: session.sandbox ? 'dealing' : 'briefing',
      options,
      tournamentMeta: tournamentMeta ? { ...tournamentMeta } : null,
      gameState: state,
      settled: false,
      players: new Map(members.map((u) => [u.id, { id: u.id, name: u.name, avatar: avatarForUser(u), drawn: false, bot: !!u.bot }])),
      botLog: [],
      startedAt: now,
      actionSeq: 0,
      actionLog: [],
      timerHandle: null,
      botTimers: new Map(),
      persistChain: Promise.resolve(),
    };
    liveRooms.set(code, room);
    session.gameCode = code;
    session.defaultGameId = gameId;
    session.gameOptions = options;
    await saveSessionCached(session);
    await persistRoom(room);
    log(`[game] ${mod.meta.title} started in session ${session.code} (${members.length} players${tournamentMeta ? ` · ${tournamentMeta.stageLabel} ${tournamentMeta.heatLabel}` : ''}, room ${code})`);
    return ok({ room });
  }

  function tournamentMetaForActiveHeat(tournament) {
    if (!tournament) return null;
    const st = currentStage(tournament);
    const ht = currentHeat(tournament);
    if (!st || !ht) return null;
    return {
      tournamentId: tournament.id,
      stageLabel: st.label,
      heatLabel: ht.label,
      heatNumber: ht.index + 1,
      heatTotal: st.heats.length,
      advanceCount: ht.advanceCount,
    };
  }

  // -------------------------------------------------------------------------
  // Host actions (dashboard)
  // -------------------------------------------------------------------------

  async function handleHostAction(socket, session, action) {
    const type = action?.type;

    if (type === 'setGameSetup') {
      if (session.finalizedAt) return fail('The session has ended. Return to the lobby to play more games.');
      if (session.gameCode) return fail('Finish the current game before changing the setup.');
      const gameId = String(action.gameId || session.defaultGameId || 'virus');
      const mod = getGame(gameId);
      if (!mod) return fail('Unknown game.');
      const options = { ...(session.gameOptions || {}) };
      if (action.options && typeof action.options === 'object') {
        for (const def of mod.meta.optionDefs) {
          if (action.options[def.key] === undefined) continue;
          let v = action.options[def.key];
          if (def.type === 'select') {
            v = Number(v);
            if (!def.choices.some((c) => c.value === v)) return fail(`Invalid value for ${def.label}.`);
          }
          options[def.key] = v;
        }
      }
      session.defaultGameId = gameId;
      session.gameOptions = options;
      await saveSessionCached(session);
      return ok();
    }

    if (type === 'setStartingPoints') {
      if (session.finalizedAt) return fail('The session has ended. Return to the lobby to change starting points.');
      if (session.gameCode) return fail('Finish the current game before changing starting points.');
      const n = Number(action.startingPoints);
      if (!Number.isFinite(n) || n < 0 || n > MAX_STARTING_POINTS) {
        return fail(`Starting points must be between 0 and ${MAX_STARTING_POINTS}.`);
      }
      session.startingPoints = Math.trunc(n);
      await saveSessionCached(session);
      return ok();
    }

    if (type === 'removeMember') {
      if (session.finalizedAt) return fail('The session has ended. Return to the lobby to change the roster.');
      if (session.gameCode) return fail('Members can only be removed between games.');
      const userId = String(action.userId || '');
      if (!session.members.includes(userId)) return fail('That player is not in the session.');
      session.members = session.members.filter((id) => id !== userId);
      if (session.scores) delete session.scores[userId];
      if (session.winningPhrases) delete session.winningPhrases[userId];
      if (session.tournament?.status === 'active') removePlayerFromTournament(session.tournament, userId);
      const user = await getUserCached(userId);
      if (user && user.sessionId === session.id) {
        user.sessionId = null;
        await saveUserCached(user);
      }
      await saveSessionCached(session);
      invalidateCtx(session.id);
      io.to(`user:${userId}`).emit('session:kicked', { message: `The host removed you from "${session.name}".` });
      io.in(`user:${userId}`).socketsLeave(`user:${userId}`);
      return ok();
    }

    if (type === 'excludePlayer') {
      // Remove a player from the session at any time. During play the game's
      // excludePlayer hook removes them from the live game state; before play
      // (briefing/dealing) the room is rebuilt for the remaining members; once
      // the game has ended only the session roster/points are updated.
      if (session.finalizedAt) return fail('The session has ended.');
      const userId = String(action.userId || '');
      if (!session.members.includes(userId)) return fail('That player is not in the session.');
      const user = await getUserCached(userId);
      const displayName = user?.name || 'Player';
      let room = null;
      let rebuildGameId = null;
      if (session.gameCode) {
        room = await getLiveRoom(session.gameCode);
        if (!room) return fail('No game is running.');
        if (room.gameState?.ended) {
          // Finished game: just remove them from the session roster below.
        } else if (room.phase === 'briefing' || room.phase === 'dealing') {
          // Not playing yet: rebuild the room with the remaining members so
          // roles/cards/draw order never include the removed player.
          rebuildGameId = room.gameId;
        } else if (room.players.has(userId)) {
          const mod = getGame(room.gameId);
          if (!mod || typeof mod.excludePlayer !== 'function') {
            return fail(`${mod?.meta?.title || 'This game'} does not support removing a player mid-game — return to the lobby or wait until it ends.`);
          }
          const res = await mod.excludePlayer(room.gameState, userId, Date.now(), actionCtx);
          if (!res || !res.ok) return res && res.ok === false ? res : fail('Could not remove that player.');
          room.players.delete(userId);
          recordHostAction(room, `removed ${displayName} from the game`, 'host');
        }
      }
      session.members = (session.members || []).filter((id) => id !== userId);
      if (session.scores) delete session.scores[userId];
      if (session.winningPhrases) delete session.winningPhrases[userId];
      if (session.tournament?.status === 'active') removePlayerFromTournament(session.tournament, userId);
      if (user && user.sessionId === session.id) {
        user.sessionId = null;
        await saveUserCached(user);
      }
      await saveSessionCached(session);
      invalidateCtx(session.id);
      io.to(`user:${userId}`).emit('session:kicked', { message: `The host removed you from "${session.name}".` });
      io.in(`user:${userId}`).socketsLeave(`user:${userId}`);
      if (user?.bot && session.sandbox) {
        await data.deleteUser(user).catch(() => {});
        dropUserCache(user.id);
      } else if (user) {
        dropUserCache(user.id);
      }
      if (rebuildGameId && room) {
        await deleteRoom(room);
        session.gameCode = null;
        await saveSessionCached(session);
        const mod = getGame(rebuildGameId);
        const remaining = await sessionMembers(session);
        if (mod && remaining.length >= mod.meta.minPlayers && (mod.meta.maxPlayers == null || remaining.length <= mod.meta.maxPlayers)) {
          const started = await startGameOnSession(session, rebuildGameId);
          if (started.ok) {
            await afterRoomMutation(started.room, session);
            return ok();
          }
        }
        await broadcastSession(session);
        return ok();
      }
      if (room) await afterRoomMutation(room, session);
      else await broadcastSession(session);
      return ok();
    }

    if (type === 'restartGame') {
      // Discard the running game (no points awarded) and start the same game
      // fresh with the current session members and options (everyone redraws).
      if (session.finalizedAt) return fail('The session has ended — return to the lobby first.');
      if (!session.gameCode) return fail('No game is running.');
      const room = await getLiveRoom(session.gameCode);
      if (!room) return fail('No game is running.');
      if (room.gameState?.ended) return fail('The game has ended — return everyone to the waiting room instead.');
      const gameId = room.gameId;
      const mod = getGame(gameId);
      const members = await sessionMembers(session);
      if (!mod) return fail('Unknown game.');
      if (members.length < mod.meta.minPlayers) {
        return fail(`Need at least ${mod.meta.minPlayers} members to restart ${mod.meta.title} (currently ${members.length}).`);
      }
      if (mod.meta.maxPlayers != null && members.length > mod.meta.maxPlayers) {
        return fail(`Too many members to restart ${mod.meta.title} (max ${mod.meta.maxPlayers}).`);
      }
      await deleteRoom(room);
      session.gameCode = null;
      await saveSessionCached(session);
      const wasBriefing = room.phase === 'briefing';
      const heatPlayerIds =
        room.tournamentMeta && session.tournament?.status === 'active' ? currentHeat(session.tournament)?.playerIds || null : null;
      const started = await startGameOnSession(session, gameId, {
        playerIds: heatPlayerIds,
        tournamentMeta: room.tournamentMeta || null,
      });
      if (!started.ok) return started;
      recordHostAction(started.room, wasBriefing ? 'restarted the briefing' : 'restarted the game mid-play', 'host');
      return ok({ code: started.room.code });
    }

    if (type === 'startGame') {
      const gameId = String(action.gameId || session.defaultGameId || 'virus');
      const useTournament = !!action.tournamentMode;
      if (useTournament) {
        if (session.finalizedAt) return fail('The session has ended. Return to the lobby to play more games.');
        if (isSessionExpired(session)) return fail('This host pass has expired.');
        if (session.gameCode) return fail('A game is already running. Finish it first.');
        const mod = getGame(gameId);
        if (!mod) return fail('Unknown game.');
        const members = await sessionMembers(session);
        if (!canRunTournament(members.length, mod.meta)) {
          const cfg = tournamentConfigFor(mod.meta);
          return fail(`Need at least ${cfg.minBatchSize * 2} players to run ${mod.meta.title} in tournament batches.`);
        }
        const missingPhrase = members.filter((u) => !winningPhraseFor(session, u.id));
        if (missingPhrase.length) {
          return fail(`Waiting for a winning phrase from ${missingPhrase.map((u) => u.name).join(', ')}.`);
        }
        const tournament = createTournament({
          gameId,
          gameTitle: mod.meta.title,
          players: members.map((u) => ({ id: u.id, name: u.name })),
          gameMeta: mod.meta,
        });
        session.tournament = tournament;
        const heat = currentHeat(tournament);
        const tMeta = tournamentMetaForActiveHeat(tournament);
        const started = await startGameOnSession(session, gameId, {
          playerIds: heat.playerIds,
          tournamentMeta: tMeta,
        });
        if (!started.ok) {
          session.tournament = null;
          await saveSessionCached(session);
          return started;
        }
        return ok();
      }
      if (session.tournament && session.tournament.status !== 'active') {
        session.tournament = null;
      }
      const started = await startGameOnSession(session, gameId);
      return started.ok ? ok() : started;
    }

    if (type === 'startNextHeat') {
      if (session.finalizedAt) return fail('The session has ended.');
      const t = session.tournament;
      if (!t || t.status !== 'active') return fail('No active tournament is running.');
      if (session.gameCode) {
        const room = await getLiveRoom(session.gameCode);
        if (room && !room.gameState?.ended) return fail('Finish the current heat before starting the next one.');
        if (room) await deleteRoom(room);
        session.gameCode = null;
      }
      const adv = advanceToNextHeat(t);
      if (!adv.ok) return fail(adv.error || 'Could not start the next heat.');
      await saveSessionCached(session);
      const tMeta = tournamentMetaForActiveHeat(t);
      const started = await startGameOnSession(session, t.gameId, {
        playerIds: adv.heat.playerIds,
        tournamentMeta: tMeta,
      });
      return started.ok ? ok() : started;
    }

    if (type === 'endTournament') {
      if (session.gameCode) {
        const room = await getLiveRoom(session.gameCode);
        if (room && room.phase !== 'briefing' && !room.gameState?.ended) {
          return fail('Finish or cancel the current heat before ending the tournament.');
        }
        if (room) await deleteRoom(room);
        session.gameCode = null;
      }
      session.tournament = null;
      await saveSessionCached(session);
      invalidateCtx(session.id);
      return ok();
    }

    if (type === 'startDealing') {
      // Host clicked "Start game" on the TV briefing: close the briefing and
      // open the card draw. Until this fires no phone can draw and no timer
      // or bot runs.
      const room = session.gameCode ? await getLiveRoom(session.gameCode) : null;
      if (!room) return fail('No game is running.');
      if (room.phase !== 'briefing') return fail('The game has already started.');
      room.phase = 'dealing';
      recordHostAction(room, 'started the game — opened the card draw', 'round');
      return ok();
    }

    if (type === 'revealAll') {
      const room = session.gameCode ? await getLiveRoom(session.gameCode) : null;
      if (!room) return fail('No game is running.');
      if (room.phase === 'briefing') return fail('Start the game from the briefing first.');
      if (room.phase !== 'dealing') return fail('Cards are not being drawn right now.');
      for (const p of room.players.values()) p.drawn = true;
      recordHostAction(room, 'revealed all remaining cards', 'deal');
      persistRoom(room);
      return ok();
    }

    if (type === 'beginRound1') {
      const room = session.gameCode ? await getLiveRoom(session.gameCode) : null;
      if (!room) return fail('No game is running.');
      if (room.phase === 'briefing') return fail('Start the game from the briefing first.');
      if (room.phase !== 'dealing') return fail('Round 1 has already begun.');
      const undrawn = [...room.players.values()].filter((p) => !p.drawn).length;
      if (undrawn > 0) return fail(`Waiting for ${undrawn} player(s) to draw their card.`);
      await getGame(room.gameId).beginRound1(room.gameState, Date.now());
      room.phase = 'playing';
      recordHostAction(room, 'began Round 1', 'round');
      return ok();
    }

    if (type === 'pause' || type === 'resume' || type === 'endRound' || type === 'startRound' || type === 'fireNext') {
      const room = session.gameCode ? await getLiveRoom(session.gameCode) : null;
      if (!room) return fail('No game is running.');
      if (room.phase !== 'playing') return fail('The game is not running.');
      const beforeRound = room.gameState?.round ?? 0;
      const res = await getGame(room.gameId).handleHostAction(room.gameState, { type }, Date.now(), actionCtx);
      if (!res.ok) return res;
      const afterRound = room.gameState?.round ?? 0;
      if (type === 'pause') recordHostAction(room, 'paused the clock');
      else if (type === 'resume') recordHostAction(room, 'resumed the clock');
      else if (type === 'fireNext') recordHostAction(room, 'pulled the trigger on the next seat', 'round');
      else if (type === 'startRound') recordHostAction(room, `started Round ${afterRound || beforeRound + 1}`, 'round');
      else if (type === 'endRound') {
        if (afterRound > beforeRound) recordHostAction(room, `started Round ${afterRound}`, 'round');
        else if (room.gameState?.awaitingNextRound) recordHostAction(room, `ended Round ${beforeRound} early`, 'round');
        else recordHostAction(room, 'forced the current step to resolve', 'round');
      }
      return ok();
    }

    if (type === 'finishGame') {
      if (!session.gameCode) return fail('There is no game to finish.');
      const room = await getLiveRoom(session.gameCode);
      if (room && room.phase !== 'briefing' && !room.gameState?.ended) return fail('The game is still in progress.');
      if (room) await deleteRoom(room);
      session.gameCode = null;
      await saveSessionCached(session);
      return ok();
    }

    if (type === 'returnToLobby') {
      // Host control on every in-game panel: stop the current game (briefing,
      // play or result), discard an unfinished game with no points/history, and
      // send everyone back to the waiting room/lobby. A finished game keeps
      // the points already settled.
      if (session.finalizedAt) return fail('The session has ended — return to the lobby first.');
      if (!session.gameCode) return fail('Everyone is already in the lobby.');
      const room = await getLiveRoom(session.gameCode);
      if (room) await deleteRoom(room);
      session.gameCode = null;
      await saveSessionCached(session);
      invalidateCtx(session.id);
      return ok();
    }

    if (type === 'endSession') {
      // Ends the game night: freezes this session's standings and reveals the
      // final ranking on the host dashboard, TV and every phone.
      if (session.finalizedAt) return fail('The session has already ended.');
      if (session.gameCode) {
        // A finished (settled) game may still be sitting on its result screen;
        // clean its room up so the host can end the night straight from there.
        const room = await getLiveRoom(session.gameCode);
        if (room && room.phase !== 'briefing' && !room.gameState?.ended) return fail('Finish the current game before ending the session.');
        if (room) await deleteRoom(room);
        session.gameCode = null;
      }
      const members = await sessionMembers(session);
      session.finalRanking = standingsFor(session, members).map((row) => ({
        id: row.id,
        name: row.name,
        points: row.points,
        rank: row.rank,
        gamesPlayed: row.gamesPlayed,
        wins: row.wins,
        winningPhrase: winningPhraseFor(session, row.id),
      }));
      session.finalizedAt = Date.now();
      await saveSessionCached(session);
      return ok();
    }

    if (type === 'cancelEndSession') {
      // Undo "End session": back to the lobby with everyone's scores intact.
      if (!session.finalizedAt) return fail('The session has not ended yet.');
      session.finalizedAt = null;
      session.finalRanking = null;
      await saveSessionCached(session);
      return ok();
    }

    if (type === 'approveTvPair') {
      const requestId = String(action.requestId || '');
      const req = pendingTvPairs.get(requestId);
      if (!req || req.sessionId !== session.id) return fail('That TV pairing request has expired.');
      removePendingTvPair(requestId);
      const tvSocket = io.sockets.sockets.get(req.socketId);
      if (!tvSocket || !tvSocket.connected) return fail('That TV disconnected before it could be approved.');
      const token = ensureTvToken(session);
      if (tvSocket.data.tvSessionId && tvSocket.data.tvSessionId !== session.id) {
        tvSocket.leave(`tv:${tvSocket.data.tvSessionId}`);
      }
      tvSocket.data.tvSessionId = session.id;
      tvSocket.data.tvToken = token;
      tvSocket.join(`tv:${session.id}`);
      tvSocket.emit('tv:paired', { code: session.code, token, session: { code: session.code, name: session.name } });
      const ctx = await loadCtx(session);
      tvSocket.emit('tv:state', stampState(tvPayloadFrom(ctx), syncMeta()));
      log(`[tv] host approved TV pairing for session ${session.code} (code ${req.pairCode})`);
      return ok();
    }

    if (type === 'denyTvPair') {
      const requestId = String(action.requestId || '');
      const req = pendingTvPairs.get(requestId);
      if (!req || req.sessionId !== session.id) return fail('That TV pairing request has already cleared.');
      removePendingTvPair(requestId);
      io.to(req.socketId).emit('tv:pair_denied', { message: 'The host declined the TV pairing request.' });
      return ok();
    }

    if (type === 'resetTvToken') {
      session.tvToken = randomToken(18);
      await saveSessionCached(session);
      clearPendingTvPairsForSession(session.id, { notifyReason: 'The host reset the TV pairing lock.' });
      const tvRoom = io.sockets.adapter.rooms.get(`tv:${session.id}`);
      if (tvRoom) {
        for (const sid of [...tvRoom]) {
          const tvSock = io.sockets.sockets.get(sid);
          if (tvSock) {
            tvSock.emit('tv:session_closed', { reason: 'The host reset the TV pairing lock. Pair this TV again to reconnect.' });
            tvSock.leave(`tv:${session.id}`);
            tvSock.data.tvSessionId = null;
            tvSock.data.tvToken = null;
          }
        }
      }
      log(`[tv] host reset TV pairing lock for session ${session.code}`);
      return ok();
    }

    if (type === 'closeSession') {
      if (session.gameCode) {
        const room = await getLiveRoom(session.gameCode);
        if (room && !room.gameState?.ended) return fail('Finish the current game before closing the session.');
      }
      let reason = `${session.hostName} closed the session.`;
      if (Array.isArray(session.finalRanking) && session.finalRanking.length) {
        const winners = session.finalRanking.filter((r) => r.rank === 1);
        const pts = winners[0].points;
        reason =
          winners.length === 1
            ? `Session over — ${winners[0].name} won with ${pts} point${pts === 1 ? '' : 's'}!`
            : `Session over — ${winners.map((w) => w.name).join(' & ')} tied for first with ${pts} point${pts === 1 ? '' : 's'}!`;
      }
      await closeSessionInternal(session, { reason });
      return ok({ closed: true });
    }

    return fail('Unknown host action.');
  }

  // -------------------------------------------------------------------------
  // HTTP helpers
  // -------------------------------------------------------------------------

  function wrap(fn) {
    return async (req, res) => {
      try {
        await fn(req, res);
      } catch (err) {
        logErr('[api]', err);
        if (!res.headersSent) {
          res.status(err.status || 500).json({ ok: false, error: err.expose ? err.message : 'Something went wrong.' });
        }
      }
    };
  }

  function joinUrlsFor(code) {
    const urls = [];
    if (process.env.PUBLIC_URL) {
      urls.push(`${process.env.PUBLIC_URL.replace(/\/$/, '')}/play?session=${code}`);
    } else {
      for (const ip of lanAddresses()) urls.push(`http://${ip}:${advertisedPort}/play?session=${code}`);
    }
    return urls;
  }

  async function authAdmin(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies.dp_admin;
    if (!token) return null;
    const valid = await data.hasAdminSession(token);
    return valid ? { token } : null;
  }

  async function buildSessionLogs(session) {
    const games = [];
    const logs = session.gameLogs && typeof session.gameLogs === 'object' ? session.gameLogs : {};
    for (const g of Object.values(logs)) {
      if (!g || !Array.isArray(g.entries)) continue;
      games.push({
        code: g.code || null,
        gameId: g.gameId || null,
        title: g.title || getGame(g.gameId)?.meta.title || 'Game',
        startedAt: g.startedAt || null,
        endedAt: g.endedAt || null,
        live: false,
        entries: g.entries.slice(-ACTION_LOG_MAX),
      });
    }
    let activeCode = null;
    if (session.status === 'open' && session.gameCode) {
      const room = await getRoomReadOnly(session.gameCode);
      if (room) {
        activeCode = room.code;
        const mod = getGame(room.gameId);
        const i = games.findIndex((g) => g.code === room.code);
        const liveFlag = !room.gameState?.ended;
        if (i >= 0) {
          games[i] = {
            ...games[i],
            live: liveFlag,
            phase: room.phase,
            round: room.gameState?.round ?? 0,
            entries: (room.actionLog || []).slice(-ACTION_LOG_MAX),
          };
        } else {
          games.unshift({
            code: room.code,
            gameId: room.gameId,
            title: mod?.meta?.title || room.gameId,
            startedAt: room.startedAt || null,
            endedAt: room.gameState?.ended ? room.gameState?.endedAt || null : null,
            live: liveFlag,
            phase: room.phase,
            round: room.gameState?.round ?? 0,
            entries: (room.actionLog || []).slice(-ACTION_LOG_MAX),
          });
        }
      }
    }
    games.sort((a, b) => (b.endedAt || b.startedAt || 0) - (a.endedAt || a.startedAt || 0));
    if (activeCode) {
      const i = games.findIndex((g) => g.code === activeCode);
      if (i > 0) games.unshift(games.splice(i, 1)[0]);
    }
    return {
      session: {
        id: session.id,
        code: session.code,
        name: session.name,
        hostName: session.hostName,
        status: session.status,
        sandbox: !!session.sandbox,
        hostLog: !!session.hostLog,
      },
      activeCode,
      games,
      serverNow: Date.now(),
    };
  }

  async function buildAdminOverview() {
    const [settings, keys, sessions, users, rawLeads, funnel, trialDailyUsed, orders, campaigns, dailyEmailBudget] = await Promise.all([
      data.getSettings(),
      data.listKeys(),
      data.listSessions(),
      data.listUsers(),
      data.listLeads(),
      data.getFunnel(),
      data.getRateLimitCount('trial:global:day', { windowMs: TRIAL_DAILY_WINDOW_MS }),
      data.listBillingOrders(),
      data.listCampaigns(),
      data.getDailyEmailBudget(),
    ]);
    const rCfg = resendConfig(env);
    const segmentCounts = {
      opted_in: selectCampaignRecipients({ segment: 'opted_in', leads: rawLeads, orders }).length,
      unused_trial: selectCampaignRecipients({ segment: 'unused_trial', leads: rawLeads, orders }).length,
      played_trial: selectCampaignRecipients({ segment: 'played_trial', leads: rawLeads, orders }).length,
      buyers: selectCampaignRecipients({ segment: 'buyers', leads: rawLeads, orders }).length,
      team_leads: selectCampaignRecipients({ segment: 'team_leads', leads: rawLeads, orders }).length,
      campus_venue: selectCampaignRecipients({ segment: 'campus_venue', leads: rawLeads, orders }).length,
      later_hosts: selectCampaignRecipients({ segment: 'later_hosts', leads: rawLeads, orders }).length,
      remote_waitlist: selectCampaignRecipients({ segment: 'remote_waitlist', leads: rawLeads, orders }).length,
      podium_guests: selectCampaignRecipients({ segment: 'podium_guests', leads: rawLeads, orders }).length,
    };
    const keyById = new Map(keys.map((k) => [k.id, k]));
    const leads = rawLeads.map((l) => ({
      canonicalEmail: l.canonicalEmail,
      email: l.email,
      name: l.name || '',
      phone: l.phone || '',
      leadType: l.leadType || 'trial',
      leadSegment: l.leadSegment || '',
      organization: l.organization || '',
      groupSize: l.groupSize || '',
      eventDate: l.eventDate || '',
      heardFrom: l.heardFrom || '',
      marketingOptIn: !!l.marketingOptIn,
      phoneOptIn: !!l.phoneOptIn,
      unsubscribedAt: l.unsubscribedAt || null,
      source: l.source || 'direct',
      utmMedium: l.utmMedium || '',
      utmCampaign: l.utmCampaign || '',
      utmContent: l.utmContent || '',
      refCode: l.refCode || '',
      referredByLeadId: l.referredByLeadId || null,
      status: leadStatus(l, keyById.get(l.keyId)),
      keyId: l.keyId || null,
      createdAt: l.createdAt || null,
      sessionCreatedAt: l.sessionCreatedAt || null,
      activatedAt: l.activatedAt || null,
      maxSessionPlayers: l.maxSessionPlayers || 0,
      gameFinishedAt: l.gameFinishedAt || null,
      paidOrderId: l.paidOrderId || null,
      revenueCents: l.revenueCents || 0,
      keyExpiresAt: l.keyExpiresAt || null,
      day1LineupSentAt: l.day1LineupSentAt || null,
      midTrialRescueSentAt: l.midTrialRescueSentAt || null,
      winbackSentAt: l.winbackSentAt || null,
      referralBonusAwardedAt: l.referralBonusAwardedAt || null,
      referralCount: l.referralCount || 0,
    }));
    const humans = users.filter((u) => !u.bot);
    const rooms = new Map();
    for (const s of sessions) {
      if (s.gameCode) {
        const room = await getRoomReadOnly(s.gameCode);
        if (room) rooms.set(s.gameCode, room);
      }
    }
    const sessionRows = sessions
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => {
        const room = s.gameCode ? rooms.get(s.gameCode) : null;
        const last = (s.history || []).slice(-1)[0] || null;
        let activePub = null;
        if (room?.gameState && room.phase !== 'briefing') {
          const mod = getGame(room.gameId);
          if (mod?.publicView) {
            const list = [...room.players.values()];
            const drawnCount = list.filter((p) => p.drawn).length;
            activePub = mod.publicView(room.gameState, { phase: room.phase, drawnCount, totalPlayers: list.length, now: Date.now() });
          }
        }
        return {
          id: s.id,
          code: s.code,
          tvToken: s.tvToken || '',
          name: s.name,
          hostName: s.hostName,
          status: s.status,
          sandbox: !!s.sandbox,
          botSpeed: s.botSpeed || null,
          defaultGameId: s.defaultGameId || 'virus',
          finalized: !!s.finalizedAt,
          finalizedAt: s.finalizedAt || null,
          hostLog: !!s.hostLog,
          logCount: (s.gameLogs && typeof s.gameLogs === 'object' ? Object.keys(s.gameLogs).length : 0) + (s.gameCode ? 1 : 0),
          startingPoints: s.startingPoints,
          memberCount: (s.members || []).length,
          createdAt: s.createdAt,
          closedAt: s.closedAt || null,
          gameCode: s.gameCode || null,
          activeGame: room
            ? {
                gameId: room.gameId,
                title: getGame(room.gameId)?.meta.title || room.gameId,
                phase: room.phase,
                round: activePub?.roundNumber ?? room.gameState?.round ?? 0,
                turnNumber: activePub?.turnNumber ?? 0,
                turnTotal: activePub?.turnTotal ?? 0,
                awaitingNextRound: !!room.gameState?.awaitingNextRound,
                nextRound: activePub?.nextRound ?? room.gameState?.awaitingRound ?? null,
              }
            : null,
          // Admin-only activity log for sandbox rooms (what each bot just did).
          botLog: s.sandbox && room ? (room.botLog || []).slice(-10) : [],
          historyCount: (s.history || []).length,
          lastGame: last ? { title: last.title, winner: last.winner, winnerLabel: last.winnerLabel || null, finishedAt: last.finishedAt } : null,
        };
      });
    return {
      settings,
      keys: keys.slice().sort((a, b) => b.createdAt - a.createdAt),
      sessions: sessionRows,
      users: humans.map(publicUser).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)),
      games: listGameMetas(),
      leads,
      funnel,
      trialBudget: { dailyUsed: trialDailyUsed, dailyCap: TRIAL_DAILY_CAP },
      emailBudget: {
        ...dailyEmailBudget,
        dailyLimit: RESEND_DAILY_LIMIT,
        transactionalReserve: RESEND_TRANSACTIONAL_RESERVE,
        lifecycleCap: Math.max(0, RESEND_DAILY_LIMIT - RESEND_TRANSACTIONAL_RESERVE),
      },
      campaigns: campaigns.slice(0, 30),
      campaignTemplates: CAMPAIGN_TEMPLATES,
      segmentCounts,
      resendStatus: {
        configured: rCfg.configured,
        audienceConfigured: rCfg.audienceConfigured,
        campaignsEnabled: rCfg.campaignsEnabled,
        from: rCfg.from || '',
        campaignFrom: rCfg.campaignFrom || '',
      },
      stats: {
        users: humans.length,
        leads: leads.length,
        // Sandbox rooms from the Game test bench are not part of platform stats.
        openSessions: sessions.filter((s) => s.status === 'open' && !s.sandbox).length,
        totalGamesPlayed: sessions.filter((s) => !s.sandbox).reduce((a, s) => a + (s.history || []).length, 0),
        totalPoints: humans.reduce((a, u) => a + (u.points || 0), 0),
      },
      serverNow: Date.now(),
    };
  }

  const appEnv = String(env.APP_ENV || 'production').trim().toLowerCase() || 'production';
  const isStagingEnv = appEnv === 'staging' || appEnv === 'sandbox';

  // OWASP secure headers + iframe framing policy (required for Zoom Apps,
  // Google Meet Add-ons, and Microsoft Teams embeds). Admin routes remain
  // strictly unframeable (frame-ancestors 'none').
  const EMBED_FRAME_ANCESTORS =
    "'self' https://meet.google.com https://*.meet.google.com https://zoom.us https://*.zoom.us https://teams.microsoft.com https://*.teams.microsoft.com https://*.cloud.microsoft";
  const BASE_CSP_DIRECTIVES = [
    "default-src 'self'",
    "script-src 'self' 'unsafe-inline' https://static.cloudflareinsights.com https://plausible.io https://www.googletagmanager.com https://us-assets.i.posthog.com https://eu-assets.i.posthog.com https://appssdk.zoom.us https://www.gstatic.com",
    "style-src 'self' 'unsafe-inline' https://fonts.googleapis.com",
    "font-src 'self' https://fonts.gstatic.com data:",
    "img-src 'self' data: blob: https:",
    "connect-src 'self' ws: wss: https://appssdk.zoom.us https://www.google-analytics.com https://cloudflareinsights.com https://plausible.io https://us.i.posthog.com https://eu.i.posthog.com",
    "media-src 'self' data: blob:",
    "object-src 'none'",
    "base-uri 'self'",
  ];
  const APP_CSP = [...BASE_CSP_DIRECTIVES, `frame-ancestors ${EMBED_FRAME_ANCESTORS}`].join('; ');
  const ADMIN_CSP = [...BASE_CSP_DIRECTIVES, "frame-ancestors 'none'"].join('; ');

  app.use((req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
    const isAdminRoute = req.path === adminPath || req.path.startsWith(`${adminPath}/`) || req.path === '/admin.html';
    res.setHeader('Content-Security-Policy', isAdminRoute ? ADMIN_CSP : APP_CSP);
    if (isStagingEnv) {
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.setHeader('X-Whisoo-Env', appEnv);
    }
    next();
  });

  // -------------------------------------------------------------------------
  // HTTP API
  // -------------------------------------------------------------------------

  const api = express.Router();

  api.get('/health', (req, res) => {
    res.json({ ok: true, app: 'whisoo', env: appEnv, mode: basePath ? 'vercel' : 'local', store: store.constructor.name, now: Date.now() });
  });

  api.get('/games', (req, res) => {
    res.json({ games: listGameMetas() });
  });

  // Public support / contact form endpoint (delivers directly to REPLY_TO / hello@whisoo.com)
  const supportRateMap = new Map();
  api.post(
    '/support/contact',
    wrap(async (req, res) => {
      if (String(req.body?.website || '').trim()) {
        res.json({ ok: true });
        return;
      }
      const name = String(req.body?.name || '').replace(/[\r\n]+/g, ' ').trim().slice(0, 80);
      const email = String(req.body?.email || '').trim().toLowerCase().slice(0, 160);
      const topic = String(req.body?.topic || 'other').replace(/[^a-z0-9_-]/gi, '').slice(0, 40) || 'other';
      const message = String(req.body?.message || '').trim().slice(0, 2000);
      if (!name || !/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email) || message.length < 4) {
        res.status(400).json({ ok: false, error: 'Please enter a valid name, email, and message.' });
        return;
      }
      const ip = clientIpFromReq(req);
      const now = Date.now();
      const recent = (supportRateMap.get(ip) || []).filter((t) => now - t < 60 * 60 * 1000);
      if (recent.length >= 5) {
        res.status(429).json({ ok: false, error: 'Too many requests — please email hello@whisoo.com directly.' });
        return;
      }
      recent.push(now);
      supportRateMap.set(ip, recent);

      const supportTo = String(env.FOUNDER_ALERT_EMAIL || env.REPLY_TO || 'hello@whisoo.com').trim();
      const escHtml = (s) => String(s).replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
      const subject = `[Whisoo Support · ${topic}] ${name}`;
      const text = `From: ${name} <${email}>\nTopic: ${topic}\n\n${message}\n`;
      const html = `<p><strong>From:</strong> ${escHtml(name)} &lt;${escHtml(email)}&gt;<br><strong>Topic:</strong> ${escHtml(topic)}</p><pre style="white-space:pre-wrap;font-family:sans-serif;background:#f5f0e6;padding:12px;border-radius:6px">${escHtml(message)}</pre>`;
      const mail = await sendResendEmail({
        to: supportTo,
        replyTo: email,
        subject,
        html,
        text,
        env,
        fetchImpl,
      });
      log(`[support] ${topic} from ${email} (sent=${!!mail.sent})`);
      res.json({ ok: true, delivered: !!mail.sent });
    }),
  );

  // Public embed / meeting plugin configuration (exposes ONLY non-secret public IDs).
  api.get('/embed/config', (req, res) => {
    const cloudProjectNumber = String(env.GOOGLE_CLOUD_PROJECT_NUMBER || '').trim();
    const zoomClientId = String(env.ZOOM_CLIENT_ID || '').trim();
    const zoomWebhookConfigured = !!String(env.ZOOM_WEBHOOK_SECRET_TOKEN || '').trim();
    const proto = isSecureReq(req) ? 'https' : 'http';
    const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
    res.json({
      ok: true,
      env: appEnv,
      origin: host ? `${proto}://${host}` : '',
      meet: {
        cloudProjectNumber,
        configured: /^\d{6,20}$/.test(cloudProjectNumber),
      },
      zoom: {
        configured: !!zoomClientId,
        clientId: zoomClientId || '',
        webhookConfigured: zoomWebhookConfigured,
      },
    });
  });

  // Phase 2 — Zoom App meeting-to-room binding (auto-joins participants in the same Zoom call)
  const ZOOM_BIND_TTL_MS = 6 * 60 * 60 * 1000;

  api.get(
    '/embed/zoom/meeting-room',
    wrap(async (req, res) => {
      const meetingUUID = String(req.query.meetingUUID || '').trim();
      const kvKey = zoomMeetingKey(meetingUUID);
      if (!kvKey) {
        res.status(400).json({ ok: false, error: 'Invalid meetingUUID' });
        return;
      }
      const bound = await store.get(kvKey);
      if (!bound || (bound.expiresAt && Date.now() > bound.expiresAt)) {
        if (bound) await store.del(kvKey);
        res.json({ ok: true, room: null });
        return;
      }
      const session = await data.getSessionByCode(bound.code);
      if (!session || session.status === 'closed') {
        await store.del(kvKey);
        res.json({ ok: true, room: null });
        return;
      }
      res.json({
        ok: true,
        room: {
          code: session.code,
          sessionName: session.name || bound.sessionName || '',
          tvToken: bound.tvToken || '',
          boundAt: bound.boundAt || 0,
        },
      });
    }),
  );

  api.post(
    '/embed/zoom/meeting-room',
    wrap(async (req, res) => {
      const token = hostTokenFromReq(req);
      const session = token ? await data.getSessionByHostToken(token) : null;
      if (!session) {
        res.status(401).json({ ok: false, error: 'Host authentication required' });
        return;
      }
      const meetingUUID = String(req.body?.meetingUUID || '').trim();
      const kvKey = zoomMeetingKey(meetingUUID);
      if (!kvKey) {
        res.status(400).json({ ok: false, error: 'Valid meetingUUID required' });
        return;
      }
      const tvToken = String(req.body?.tvToken || session.tvToken || '').trim().slice(0, 128);
      const record = {
        code: session.code,
        sessionId: session.id,
        sessionName: session.name || '',
        tvToken,
        boundAt: Date.now(),
        expiresAt: Date.now() + ZOOM_BIND_TTL_MS,
      };
      await store.set(kvKey, record);
      log(`[zoom] bound meeting -> room ${session.code}`);
      res.json({ ok: true, room: { code: record.code, sessionName: record.sessionName } });
    }),
  );

  api.delete(
    '/embed/zoom/meeting-room',
    wrap(async (req, res) => {
      const token = hostTokenFromReq(req);
      const session = token ? await data.getSessionByHostToken(token) : null;
      if (!session) {
        res.status(401).json({ ok: false, error: 'Host authentication required' });
        return;
      }
      const meetingUUID = String(req.query.meetingUUID || req.body?.meetingUUID || '').trim();
      const kvKey = zoomMeetingKey(meetingUUID);
      if (!kvKey) {
        res.status(400).json({ ok: false, error: 'Valid meetingUUID required' });
        return;
      }
      const existing = await store.get(kvKey);
      if (existing && existing.sessionId === session.id) {
        await store.del(kvKey);
      }
      res.json({ ok: true });
    }),
  );

  // Zoom Marketplace OAuth Redirect URL (install flow; stores zero Zoom user data)
  api.get(
    '/embed/zoom/oauth',
    wrap(async (req, res) => {
      const code = String(req.query.code || '').trim();
      const clientId = String(env.ZOOM_CLIENT_ID || '').trim();
      const clientSecret = String(env.ZOOM_CLIENT_SECRET || '').trim();
      const proto = isSecureReq(req) ? 'https' : 'http';
      const host = String(req.headers['x-forwarded-host'] || req.headers.host || '').split(',')[0].trim();
      const redirectUri = String(env.ZOOM_REDIRECT_URI || (host ? `${proto}://${host}/api/embed/zoom/oauth` : '')).trim();
      let exchanged = false;
      if (code && clientId && clientSecret) {
        const result = await exchangeZoomOAuthCode({ code, redirectUri, clientId, clientSecret, fetchImpl });
        exchanged = !!result.ok;
        log(`[zoom-oauth] install exchange ok=${exchanged}${result.error ? ` err=${result.error}` : ''}`);
      }
      res.redirect(302, `/embed/zoom?installed=${exchanged ? '1' : '0'}`);
    }),
  );

  // Zoom Marketplace Webhook (URL validation challenge + app_deauthorized Data Compliance API)
  api.post(
    '/embed/zoom/webhook',
    wrap(async (req, res) => {
      const secret = String(env.ZOOM_WEBHOOK_SECRET_TOKEN || '').trim();
      if (!secret) {
        // Fail closed: never accept unsigned Zoom webhook calls when secret is unset.
        res.status(503).json({ ok: false, error: 'Zoom webhook secret is not configured' });
        return;
      }
      const event = String(req.body?.event || '').trim();
      if (event === 'endpoint.url_validation') {
        const plainToken = String(req.body?.payload?.plainToken || '').trim();
        if (!plainToken) {
          res.status(400).json({ ok: false, error: 'Missing plainToken' });
          return;
        }
        res.json({
          plainToken,
          encryptedToken: zoomWebhookChallengeToken(plainToken, secret),
        });
        return;
      }
      const ts = req.headers['x-zm-request-timestamp'];
      const sig = req.headers['x-zm-signature'];
      if (!verifyZoomWebhookSignature(req.rawBody, ts, sig, secret)) {
        res.status(401).json({ ok: false, error: 'Invalid or expired Zoom webhook signature' });
        return;
      }
      if (event === 'app_deauthorized') {
        // Whisoo stores zero Zoom user PII or OAuth tokens — report immediate compliance to Zoom.
        const payload = req.body?.payload && typeof req.body.payload === 'object' ? req.body.payload : {};
        const clientId = String(env.ZOOM_CLIENT_ID || '').trim();
        const clientSecret = String(env.ZOOM_CLIENT_SECRET || '').trim();
        let complianceSent = false;
        if (payload.user_data_retention !== true && clientId && clientSecret) {
          const cmp = await sendZoomDataCompliance({ payload, clientId, clientSecret, fetchImpl });
          complianceSent = !!cmp.ok;
          log(`[zoom-webhook] app_deauthorized compliance_api ok=${complianceSent}${cmp.error ? ` err=${cmp.error}` : ''}`);
        } else {
          log(`[zoom-webhook] app_deauthorized acknowledged (zero Zoom user data stored)`);
        }
        res.json({ ok: true, complianceSent });
        return;
      }
      log(`[zoom-webhook] event=${event || 'unknown'}`);
      res.json({ ok: true });
    }),
  );

  api.get(
    '/qr',
    wrap(async (req, res) => {
      const payload = String(req.query.data || '');
      const size = Math.min(600, Math.max(120, Number(req.query.size) || 280));
      if (!payload || payload.length > 500) {
        res.status(400).end();
        return;
      }
      const svg = await QRCode.toString(payload, {
        type: 'svg',
        margin: 1,
        width: size,
        errorCorrectionLevel: 'M',
        color: { dark: '#0b0b10', light: '#ffffff' },
      });
      res.setHeader('Content-Type', 'image/svg+xml');
      res.setHeader('Cache-Control', 'public, max-age=3600');
      res.send(svg);
    }),
  );

  // ---- Player joins a session (creates/updates the global user + cookie) -----
  api.post(
    '/join',
    wrap(async (req, res) => {
      const ip = clientIpFromReq(req);
      if (isCodeGuessBlocked(ip)) {
        res.status(429).json({
          ok: false,
          error: 'Too many invalid session codes. Please wait a few minutes or scan the QR code on the TV.',
        });
        return;
      }
      const code = normalizeCode(req.body?.code);
      const name = normalizeName(req.body?.name);
      const winningPhrase = normalizeWinningPhrase(req.body?.winningPhrase);
      const requestedAvatar = normalizeAvatarId(req.body?.avatar);
      if (!name) {
        res.status(400).json({ ok: false, error: 'Please enter your name.' });
        return;
      }
      const session = await data.getSessionByCode(code);
      if (!session) {
        recordCodeMiss(ip);
        res.status(404).json({ ok: false, error: 'Session not found. Check the code shown on the TV or host screen.' });
        return;
      }
      clearCodeMisses(ip);
      if (session.finalizedAt) {
        res.status(409).json({ ok: false, error: 'This session has ended. Ask the host for a new session.' });
        return;
      }
      if (isSessionExpired(session)) {
        res.status(409).json({ ok: false, error: 'This host pass has expired. Ask the host to open a new session.' });
        return;
      }
      const existingPlayerToken = playerTokenFromReq(req);
      let user = await data.getUserByToken(existingPlayerToken);
      if (user) rememberUser(user);
      rememberSession(session);

      if (user && user.sessionId === session.id && session.members.includes(user.id)) {
        const effectivePhrase = winningPhrase || winningPhraseFor(session, user.id);
        if (!effectivePhrase) {
          res.status(400).json({ ok: false, error: 'Enter your winning phrase — shown on the TV if you win!' });
          return;
        }
        if (name.toLowerCase() !== user.name.toLowerCase()) {
          const clash = (await sessionMembers(session)).some(
            (m) => m.id !== user.id && m.name.toLowerCase() === name.toLowerCase(),
          );
          if (!clash) {
            user.name = name;
            await saveUserCached(user);
          }
        }
        if (requestedAvatar && requestedAvatar !== user.avatar) {
          user.avatar = requestedAvatar;
          await saveUserCached(user);
        }
        if (winningPhrase && winningPhrase !== winningPhraseFor(session, user.id)) {
          if (!session.winningPhrases || typeof session.winningPhrases !== 'object') session.winningPhrases = {};
          session.winningPhrases[user.id] = winningPhrase;
          await saveSessionCached(session);
        }
        setAuthCookie(req, res, 'dp_user', user.token, USER_COOKIE_MS);
        await broadcastSession(session);
        res.json({ ok: true, session: { code: session.code, name: session.name }, playerToken: user.token, resumed: true });
        return;
      }

      if (!winningPhrase) {
        res.status(400).json({ ok: false, error: 'Enter your winning phrase — shown on the TV if you win!' });
        return;
      }

      if (user && user.sessionId && user.sessionId !== session.id) {
        const old = await getSessionCached(user.sessionId);
        if (old && old.status === 'open') {
          if (old.gameCode) {
            const oldRoom = await getLiveRoom(old.gameCode);
            if (oldRoom && oldRoom.players.has(user.id) && oldRoom.phase !== 'ended') {
              res.status(409).json({
                ok: false,
                error: 'You are playing in an active game in another session. Finish it first.',
              });
              return;
            }
          }
          old.members = (old.members || []).filter((id) => id !== user.id);
          if (old.scores) delete old.scores[user.id];
          if (old.winningPhrases) delete old.winningPhrases[user.id];
          await saveSessionCached(old);
          invalidateCtx(old.id);
          await broadcastSession(old);
        }
        user.sessionId = null;
      }

      const clash = (await sessionMembers(session)).some((m) => m.id !== user?.id && m.name.toLowerCase() === name.toLowerCase());
      if (clash) {
        res.status(409).json({ ok: false, error: 'That name is already taken in this session. Try another.' });
        return;
      }
      if (session.maxPlayers && !session.members.includes(user?.id) && session.members.length >= session.maxPlayers) {
        res.status(409).json({
          ok: false,
          error: `This session has reached its pass limit (${session.maxPlayers} players).`,
        });
        return;
      }

      if (!user) {
        const settings = await data.getSettings();
        const startPts = Number.isFinite(session.startingPoints) ? session.startingPoints : settings.defaultStartingPoints;
        user = await data.createUser({ name, points: startPts, avatar: requestedAvatar });
        log(`[user] new global user ${user.name} (starting points ${user.points})`);
      } else {
        user.name = name;
        if (requestedAvatar) user.avatar = requestedAvatar;
        else if (!normalizeAvatarId(user.avatar)) user.avatar = defaultAvatarFor(user.id || name);
      }
      if (!session.members.includes(user.id)) {
        session.members.push(user.id);
        // Every player starts this game night at the session's starting points.
        ensureSessionScore(session, user.id);
      }
      if (!session.winningPhrases || typeof session.winningPhrases !== 'object') session.winningPhrases = {};
      session.winningPhrases[user.id] = winningPhrase;
      user.sessionId = session.id;
      await saveUserCached(user);
      await saveSessionCached(session);
      invalidateCtx(session.id);
      setAuthCookie(req, res, 'dp_user', user.token, USER_COOKIE_MS);
      log(`[join] ${user.name} → session ${session.code} (${session.members.length} members, ${sessionScoreFor(session, user.id)} pts tonight)`);
      handleSessionActivationAndReferral(session).catch((err) => logErr('[referral] activation check:', err?.message || err));
      await broadcastSession(session);
      res.json({ ok: true, session: { code: session.code, name: session.name }, playerToken: user.token });
    }),
  );

  // ---- Host state resync (REST fallback for the host dashboard) ------------------
  // The host dashboard normally gets state over its WebSocket; polling this
  // endpoint lets it catch up on changes made via admin HTTP calls (such as
  // sharing/unsharing the activity log) even if a push was missed.
  api.get(
    '/host/state',
    wrap(async (req, res) => {
      let session = await data.getSessionByHostToken(hostTokenFromReq(req));
      if (!session) {
        res.status(401).json({ ok: false, error: 'No open host session.' });
        return;
      }
      // Prefer the in-memory session (authoritative while a game is live).
      session = (await getSessionCached(session.id)) || rememberSession(session);
      const ctx = (await loadCtx(session)) || null;
      if (!ctx) {
        res.status(401).json({ ok: false, error: 'No open host session.' });
        return;
      }
      res.json({ ok: true, ...stampState(hostPayloadFrom(ctx), syncMeta()) });
    }),
  );

  // ---- Host creates a session using a special creation UUID --------------------
  api.post(
    '/host/create',
    wrap(async (req, res) => {
      const existing = await data.getSessionByHostToken(hostTokenFromReq(req));
      if (existing) {
        res.status(409).json({ ok: false, error: 'You already have an open session. Close it before creating a new one.' });
        return;
      }
      const keyId = normalizeUuid(req.body?.creationKey);
      if (!keyId) {
        res.status(403).json({ ok: false, error: 'Invalid session creation key. Ask the admin for a fresh key.' });
        return;
      }
      const hostName = normalizeName(req.body?.hostName);
      if (!hostName) {
        res.status(400).json({ ok: false, error: 'Enter your name.' });
        return;
      }
      const rawPin = req.body?.hostPin;
      const hostPin = normalizeHostPin(rawPin);
      if (rawPin !== undefined && rawPin !== null && String(rawPin).trim() !== '' && hostPin === null) {
        res.status(400).json({ ok: false, error: 'Recovery PIN must be 4 to 8 digits.' });
        return;
      }
      let sessionName = normalizeName(req.body?.sessionName) || `${hostName}'s game`;
      const settings = await data.getSettings();
      let startingPoints = req.body?.startingPoints;
      if (startingPoints === undefined || startingPoints === null || startingPoints === '') {
        startingPoints = settings.defaultStartingPoints;
      }
      startingPoints = Number(startingPoints);
      if (!Number.isFinite(startingPoints) || startingPoints < 0 || startingPoints > MAX_STARTING_POINTS) {
        res.status(400).json({ ok: false, error: `Starting points must be between 0 and ${MAX_STARTING_POINTS}.` });
        return;
      }

      // Serialize redemption per creation key so concurrent requests can never
      // mint two sessions from one single-use pass, while reusable venue/season
      // passes stay valid across multiple nights until expiry or revocation.
      const outcome = await withKeyLock(`key:${keyId}`, async () => {
        const key = await data.getKey(keyId);
        if (!key || key.revokedAt) {
          return { status: 403, error: 'Invalid session creation key. Ask the admin for a fresh key.' };
        }
        const nowTs = Date.now();
        if (key.expiresAt && nowTs >= key.expiresAt) {
          return { status: 403, error: 'This session creation key has expired.' };
        }
        if (!key.reusable && key.usedAt) {
          return { status: 403, error: 'Invalid session creation key. Ask the admin for a fresh key.' };
        }
        if (key.reusable && key.maxUses && (key.useCount || 0) >= key.maxUses) {
          return { status: 403, error: 'This reusable pass has reached its maximum number of sessions.' };
        }
        // Concurrency guard for reusable keys (admin/marketplace reviewer keys exempt)
        if (key.reusable && key.createdBy !== 'admin') {
          const maxConcurrent = Number.isFinite(Number(key.maxConcurrentSessions)) && key.maxConcurrentSessions > 0
            ? Math.trunc(Number(key.maxConcurrentSessions))
            : 1;
          const active = await data.listActiveSessionsForKey(key.id, nowTs);
          if (active.length >= maxConcurrent) {
            return {
              status: 409,
              error: `You already have an active live room (${active[0].code}) on this pass. Close it or recover it with your PIN before starting another.`,
            };
          }
        }
        const isPostTrialFree = !!(key.trialVersion >= 2 && key.trialEndsAt && nowTs >= key.trialEndsAt);
        const effectiveMaxPlayers = isPostTrialFree
          ? key.postTrialMaxPlayers || TRIAL_PLAN.postTrialMaxPlayers || 4
          : key.maxPlayers || null;
        const effectiveTier = isPostTrialFree ? 'trial_free' : key.tier || 'standard';
        const pinObj = hostPin ? hashHostPin(hostPin) : { salt: null, hash: null };
        const session = await data.createSession({
          hostName,
          name: sessionName,
          startingPoints: Math.trunc(startingPoints),
          creationKeyId: key.id,
          tier: effectiveTier,
          maxPlayers: effectiveMaxPlayers,
          sessionHours: key.sessionHours || null,
          hostPinHash: pinObj.hash,
          hostPinSalt: pinObj.salt,
        });
        key.useCount = (key.useCount || 0) + 1;
        key.lastUsedAt = nowTs;
        key.usedBySessionId = session.id;
        if (key.reusable) {
          key.sessionIds = [...(Array.isArray(key.sessionIds) ? key.sessionIds : []), session.id].slice(-50);
        } else {
          key.usedAt = nowTs;
        }
        await data.saveKey(key);
        return { status: 200, session };
      });
      if (outcome.status !== 200) {
        res.status(outcome.status).json({ ok: false, error: outcome.error });
        return;
      }
      const session = outcome.session;
      setAuthCookie(req, res, 'dp_host', session.hostToken, HOST_COOKIE_MS);
      const lead = await data.findLeadByKeyId(keyId);
      if (lead) {
        if (!lead.sessionId) lead.sessionId = session.id;
        lead.sessionIds = [...new Set([...(Array.isArray(lead.sessionIds) ? lead.sessionIds : []), session.id])].slice(-50);
        lead.sessionCode = session.code;
        lead.sessionCreatedAt = lead.sessionCreatedAt || Date.now();
        lead.lastSessionCreatedAt = Date.now();
        await data.saveLead(lead);
        const src = lead.source || 'direct';
        await data.recordFunnelEvent('key_redeemed', src);
        await data.recordFunnelEvent('session_created', src);
      } else {
        await data.recordFunnelEvent('key_redeemed', 'paid');
        await data.recordFunnelEvent('session_created', 'paid');
      }
      analytics.record({
        event: 'session_created',
        path: '/host',
        target: session.code,
        sessionId: req.headers['x-whisoo-sid'] || `room_${session.code}`,
        ip: clientIpFromReq(req),
        ua: req.headers['user-agent'] || '',
        ignoreBot: false,
      });
      log(`[session] "${session.name}" created by ${session.hostName} · code ${session.code} · starting points ${session.startingPoints}`);
      res.json({
        ok: true,
        hostToken: session.hostToken,
        session: {
          id: session.id,
          code: session.code,
          name: session.name,
          tvToken: session.tvToken,
          maxPlayers: session.maxPlayers || null,
          expiresAt: session.expiresAt || null,
        },
      });
    }),
  );

  // ---- Email-code Host Pass Wallet (zero accounts / passwords) -----------------
  const HOST_OTP_TTL_MS = 10 * 60 * 1000;
  const HOST_OTP_MAX_ATTEMPTS = 5;

  function hashHostOtp(canonicalEmail, code, salt) {
    return crypto
      .createHash('sha256')
      .update(`${canonicalEmail}:${salt}:${String(code || '').trim()}`)
      .digest('hex');
  }

  function safeHexEqual(a, b) {
    const ba = Buffer.from(String(a || ''), 'utf8');
    const bb = Buffer.from(String(b || ''), 'utf8');
    if (!ba.length || ba.length !== bb.length) return false;
    return crypto.timingSafeEqual(ba, bb);
  }

  api.post(
    '/host/auth/request-code',
    wrap(async (req, res) => {
      const now = Date.now();
      const ip = clientIpFromReq(req);
      const ipLim = await data.checkRateLimit(`otp:ip:${ip}`, { max: 10, windowMs: 15 * 60 * 1000, now });
      if (!ipLim.allowed) {
        res.status(429).json({ ok: false, error: 'Too many code requests. Wait a few minutes and try again.' });
        return;
      }
      const norm = normalizeEmail(req.body?.email);
      if (!norm.ok) {
        res.status(400).json({ ok: false, error: 'Enter a valid email address.' });
        return;
      }
      const emailLim = await data.checkRateLimit(`otp:email:${norm.canonical}`, { max: 3, windowMs: 15 * 60 * 1000, now });
      if (!emailLim.allowed) {
        res.status(429).json({ ok: false, error: 'We already sent a code recently. Check your inbox or wait a few minutes.' });
        return;
      }

      const genericMsg = 'If there are active passes for that email, we sent a 6-digit sign-in code.';
      const keys = await data.findKeysByCanonicalEmail(norm.canonical, normalizeEmail);
      const activeKeys = keys.filter((k) => {
        if (!k || k.revokedAt) return false;
        if (k.expiresAt && now >= k.expiresAt) return false;
        if (!k.reusable && k.usedAt) return false;
        if (k.reusable && k.maxUses && (k.useCount || 0) >= k.maxUses) return false;
        return true;
      });

      if (!activeKeys.length) {
        res.json({ ok: true, message: genericMsg });
        return;
      }

      const code = String(crypto.randomInt(100000, 1000000));
      const salt = crypto.randomBytes(12).toString('hex');
      await data.saveHostOtp(norm.canonical, {
        canonicalEmail: norm.canonical,
        salt,
        hash: hashHostOtp(norm.canonical, code, salt),
        attempts: 0,
        createdAt: now,
        expiresAt: now + HOST_OTP_TTL_MS,
      });

      const resendConfigured = !!(String(env.RESEND_API_KEY || '').trim() && String(env.EMAIL_FROM || '').trim());
      if (resendConfigured) {
        const mail = await sendHostOtpEmail({ to: norm.email, code, expiresMinutes: 10, env, fetchImpl });
        if (mail.sent) await data.recordDailyEmailSend('transactional', 1, now);
      }

      analytics.record({
        event: 'host_otp_requested',
        path: '/host',
        target: 'wallet',
        sessionId: req.headers['x-whisoo-sid'] || '',
        ip,
        ua: req.headers['user-agent'] || '',
        ignoreBot: false,
      });

      const body = { ok: true, message: genericMsg };
      if (!resendConfigured && String(env.NODE_ENV || '').toLowerCase() === 'test') {
        body.devCode = code;
      }
      res.json(body);
    }),
  );

  api.post(
    '/host/auth/verify-code',
    wrap(async (req, res) => {
      const now = Date.now();
      const ip = clientIpFromReq(req);
      const norm = normalizeEmail(req.body?.email);
      const rawCode = String(req.body?.code || '').replace(/\s+/g, '');
      if (!norm.ok || !/^\d{6}$/.test(rawCode)) {
        res.status(400).json({ ok: false, error: 'Enter your email and the 6-digit code.' });
        return;
      }
      const otp = await data.getHostOtp(norm.canonical);
      if (!otp || now >= otp.expiresAt) {
        if (otp) await data.deleteHostOtp(norm.canonical);
        res.status(401).json({ ok: false, error: 'That code is invalid or expired. Request a new one.' });
        return;
      }
      if ((otp.attempts || 0) >= HOST_OTP_MAX_ATTEMPTS) {
        await data.deleteHostOtp(norm.canonical);
        res.status(429).json({ ok: false, error: 'Too many failed attempts. Request a fresh code.' });
        return;
      }
      const expected = hashHostOtp(norm.canonical, rawCode, otp.salt);
      if (!safeHexEqual(expected, otp.hash)) {
        otp.attempts = (otp.attempts || 0) + 1;
        if (otp.attempts >= HOST_OTP_MAX_ATTEMPTS) {
          await data.deleteHostOtp(norm.canonical);
          res.status(429).json({ ok: false, error: 'Too many failed attempts. Request a fresh code.' });
          return;
        }
        await data.saveHostOtp(norm.canonical, otp);
        res.status(401).json({ ok: false, error: 'Incorrect code. Check your email and try again.' });
        return;
      }

      await data.deleteHostOtp(norm.canonical);
      const keys = await data.findKeysByCanonicalEmail(norm.canonical, normalizeEmail);
      const passes = keys
        .filter((k) => {
          if (!k || k.revokedAt) return false;
          if (k.expiresAt && now >= k.expiresAt) return false;
          if (!k.reusable && k.usedAt) return false;
          if (k.reusable && k.maxUses && (k.useCount || 0) >= k.maxUses) return false;
          return true;
        })
        .map((k) => {
          const isPostTrialFree = !!(k.trialVersion >= 2 && k.trialEndsAt && now >= k.trialEndsAt);
          return {
            id: k.id,
            label: isPostTrialFree ? 'Free Host Pass (up to 4 players)' : k.label || 'Whisoo Host Pass',
            tier: isPostTrialFree ? 'trial_free' : k.tier || 'standard',
            reusable: !!k.reusable,
            maxPlayers: isPostTrialFree ? k.postTrialMaxPlayers || 4 : k.maxPlayers || null,
            sessionHours: k.sessionHours || null,
            expiresAt: k.expiresAt || null,
            trialEndsAt: k.trialEndsAt || null,
            inTrialWindow: !!(k.trialVersion >= 2 && k.trialEndsAt && now < k.trialEndsAt),
          };
        });

      analytics.record({
        event: 'host_otp_verified',
        path: '/host',
        target: String(passes.length),
        sessionId: req.headers['x-whisoo-sid'] || '',
        ip,
        ua: req.headers['user-agent'] || '',
        ignoreBot: false,
      });

      res.json({ ok: true, email: norm.email, passes });
    }),
  );

  // ---- Host recovery via session code + recovery PIN (zero accounts) -----------
  api.post(
    '/host/recover',
    wrap(async (req, res) => {
      const ip = clientIpFromReq(req);
      if (isCodeGuessBlocked(ip)) {
        res.status(429).json({ ok: false, error: 'Too many failed recovery attempts. Please wait a few minutes.' });
        return;
      }
      const code = normalizeCode(req.body?.code);
      const pin = normalizeHostPin(req.body?.pin);
      if (!code || !pin) {
        res.status(400).json({ ok: false, error: 'Enter the session code and your 4–8 digit recovery PIN.' });
        return;
      }
      const session = await data.getSessionByCode(code);
      if (!session || !session.hostPinHash || !verifyHostPin(pin, session.hostPinSalt, session.hostPinHash)) {
        recordCodeMiss(ip);
        res.status(401).json({ ok: false, error: 'Invalid session code or recovery PIN.' });
        return;
      }
      clearCodeMisses(ip);
      rememberSession(session);
      setAuthCookie(req, res, 'dp_host', session.hostToken, HOST_COOKIE_MS);
      res.json({ ok: true, hostToken: session.hostToken, session: { id: session.id, code: session.code, name: session.name } });
    }),
  );

  // ---- Prepaid Game Night Pass catalog, billing webhook & order claim ----------
  api.get('/billing/plans', (req, res) => {
    const pricingEnabled = !isStagingEnv && isPricingEnabled(env);
    const plans = pricingEnabled ? getPlans(env) : [];
    const billingEnabled = pricingEnabled && plans.some((p) => !!p.checkoutUrl);
    res.json({ ok: true, pricingEnabled, plans, billingEnabled, staging: isStagingEnv });
  });

  api.post(
    '/billing/webhook',
    wrap(async (req, res) => {
      if (isStagingEnv) {
        res.status(403).json({ ok: false, error: 'Public checkout is disabled on staging. Mint passes via Admin.' });
        return;
      }
      const stripeSig = req.headers['stripe-signature'];
      const lemonSig = req.headers['x-signature'];
      const gumroadSecretHeader = req.query.gumroad_secret || req.headers['x-gumroad-secret'];
      const stripeSecret = String(env.STRIPE_WEBHOOK_SECRET || '').trim();
      const lemonSecret = String(env.LEMONSQUEEZY_WEBHOOK_SECRET || '').trim();
      const gumroadSecret = String(env.GUMROAD_WEBHOOK_SECRET || '').trim();
      const gumroadSellerId = String(env.GUMROAD_SELLER_ID || '').trim();

      let provider = null;
      if (gumroadSecretHeader !== undefined && gumroadSecret) {
        if (
          !verifyGumroadRequest({
            querySecret: gumroadSecretHeader,
            bodySellerId: req.body?.seller_id,
            expectedSecret: gumroadSecret,
            expectedSellerId: gumroadSellerId,
          })
        ) {
          res.status(400).json({ ok: false, error: 'Invalid Gumroad webhook credentials.' });
          return;
        }
        provider = 'gumroad';
      } else if (stripeSig && stripeSecret) {
        if (!verifyStripeSignature(req.rawBody, stripeSig, stripeSecret)) {
          res.status(400).json({ ok: false, error: 'Invalid Stripe webhook signature.' });
          return;
        }
        provider = 'stripe';
      } else if (lemonSig && lemonSecret) {
        if (!verifyLemonSqueezySignature(req.rawBody, lemonSig, lemonSecret)) {
          res.status(400).json({ ok: false, error: 'Invalid Lemon Squeezy webhook signature.' });
          return;
        }
        provider = 'lemonsqueezy';
      } else {
        res.status(503).json({ ok: false, error: 'Billing webhook secret is not configured.' });
        return;
      }

      const parsed = parseBillingWebhook(provider, req.body, env);
      if (!parsed) {
        res.json({ ok: true, ignored: true });
        return;
      }
      const plan = findPlan(parsed.planId, env) || findPlan('night', env);
      const result = await withKeyLock(`order:${parsed.orderId}`, async () => {
        const existing = await data.getBillingOrder(parsed.orderId);
        if (existing) return { order: existing, duplicate: true };
        const expiresAt = plan.keyValidDays ? Date.now() + plan.keyValidDays * 24 * 3600 * 1000 : null;
        const keys = [];
        for (let i = 0; i < plan.keyCount; i++) {
          const k = await data.createKey({
            label: `${plan.name}${plan.keyCount > 1 ? ` (${i + 1}/${plan.keyCount})` : ''}`,
            createdBy: `billing:${provider}`,
            tier: plan.tier,
            maxPlayers: plan.maxPlayers,
            sessionHours: plan.sessionHours,
            expiresAt,
            reusable: !!plan.reusable,
            maxConcurrentSessions: plan.maxConcurrentSessions || null,
            orderId: parsed.orderId,
            buyerEmail: parsed.buyerEmail || null,
          });
          keys.push(k);
        }
        const revenueCents = Number.isFinite(Number(parsed.revenueCents)) && Number(parsed.revenueCents) > 0
          ? Math.round(Number(parsed.revenueCents))
          : Number(plan.priceCents || 0);
        const whAttr = parsed.attribution || {};
        let funnelSource = whAttr.utmSource || 'direct';
        let attrMedium = whAttr.utmMedium || '';
        let attrCampaign = whAttr.utmCampaign || '';
        let attrContent = whAttr.utmContent || '';
        let attrRef = whAttr.refCode || '';

        if (parsed.buyerEmail) {
          const norm = normalizeEmail(parsed.buyerEmail);
          if (norm.ok) {
            const lead = await data.getLead(norm.canonical);
            if (lead) {
              lead.paidOrderId = parsed.orderId;
              lead.paidAt = Date.now();
              lead.revenueCents = (lead.revenueCents || 0) + revenueCents;
              if ((!lead.utmSource || lead.source === 'direct') && whAttr.utmSource) {
                lead.utmSource = whAttr.utmSource;
                lead.source = whAttr.utmSource;
              }
              if (!lead.utmMedium && whAttr.utmMedium) lead.utmMedium = whAttr.utmMedium;
              if (!lead.utmCampaign && whAttr.utmCampaign) lead.utmCampaign = whAttr.utmCampaign;
              if (!lead.utmContent && whAttr.utmContent) lead.utmContent = whAttr.utmContent;
              if (!lead.refCode && whAttr.refCode) lead.refCode = whAttr.refCode;
              await data.saveLead(lead);
              if (funnelSource === 'direct' && lead.source) funnelSource = lead.source;
              if (!attrMedium && lead.utmMedium) attrMedium = lead.utmMedium;
              if (!attrCampaign && lead.utmCampaign) attrCampaign = lead.utmCampaign;
              if (!attrContent && lead.utmContent) attrContent = lead.utmContent;
              if (!attrRef && lead.refCode) attrRef = lead.refCode;
            }
          }
        }
        const order = {
          orderId: parsed.orderId,
          provider,
          planId: plan.id,
          planName: plan.name,
          buyerEmail: parsed.buyerEmail || null,
          revenueCents,
          utmSource: funnelSource,
          utmMedium: attrMedium,
          utmCampaign: attrCampaign,
          utmContent: attrContent,
          refCode: attrRef,
          keyIds: keys.map((k) => k.id),
          createdAt: Date.now(),
        };
        await data.saveBillingOrder(order);
        if (parsed.buyerEmail) {
          sendPassEmail({
            to: parsed.buyerEmail,
            plan,
            keys,
            orderId: parsed.orderId,
            gameCount: listGameMetas().length,
            env,
            fetchImpl,
          })
            .then((r) => {
              if (r?.sent) data.recordDailyEmailSend('transactional', 1).catch(() => {});
            })
            .catch(() => {});
          // Only sync buyer into Resend marketing Audience if they previously opted in to marketing.
          const normBuyer = normalizeEmail(parsed.buyerEmail, { env });
          if (normBuyer.ok) {
            data
              .getLead(normBuyer.canonical)
              .then((existingLead) => {
                if (existingLead?.marketingOptIn && !existingLead.unsubscribedAt) {
                  return syncResendContact({ email: parsed.buyerEmail, unsubscribed: false, env, fetchImpl });
                }
              })
              .catch(() => {});
          }
        }
        await data.recordFunnelEvent('paid_pass_bought', funnelSource);
        analytics.record({
          event: 'paid_pass_bought',
          path: '/api/billing/webhook',
          target: plan.id,
          utmSource: funnelSource,
          utmMedium: attrMedium,
          utmCampaign: attrCampaign,
          utmContent: attrContent,
          refCode: attrRef,
          sessionId: `order_${parsed.orderId}`,
          meta: { revenueCents, planId: plan.id },
          ignoreBot: false,
        });
        log(`[billing] ${provider} order ${parsed.orderId} → minted ${keys.length} ${plan.id} key(s) ($${(revenueCents / 100).toFixed(2)})`);
        return { order, duplicate: false };
      });
      res.json({ ok: true, orderId: result.order.orderId, keyCount: result.order.keyIds.length, duplicate: result.duplicate });
    }),
  );

  // ---- First-Party Website Analytics & Journey Tracking -----------------------
  api.get('/analytics/config', (_req, res) => {
    res.setHeader('Cache-Control', 'public, max-age=300');
    res.json(getPublicAnalyticsConfig(env));
  });

  api.post(
    '/analytics/event',
    express.text({ type: ['text/plain', 'application/octet-stream'], limit: '8kb' }),
    wrap(async (req, res) => {
      const ip = clientIpFromReq(req);
      const lim = await data.hitRateLimit(`ae:${ip}`, { max: 180, windowMs: 60 * 1000 });
      if (!lim.allowed) {
        res.status(204).end();
        return;
      }
      let body = req.body;
      if (typeof body === 'string') {
        try {
          body = JSON.parse(body);
        } catch {
          body = {};
        }
      }
      if (!body || typeof body !== 'object') body = {};
      analytics.record({
        event: body.event || 'page_view',
        path: body.path || '/',
        target: body.target || '',
        referrer: body.referrer || req.headers.referer || '',
        utmSource: body.utmSource || '',
        utmMedium: body.utmMedium || '',
        utmCampaign: body.utmCampaign || '',
        utmContent: body.utmContent || '',
        refCode: body.refCode || '',
        sessionId: body.sessionId || '',
        theme: body.theme || 'dark',
        device: body.device || '',
        meta: body.meta || '',
        ip,
        ua: req.headers['user-agent'] || '',
      });
      res.status(204).end();
    }),
  );

  api.get(
    '/admin/analytics',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res.status(401).json({ ok: false, error: 'Admin login required.' });
        return;
      }
      const range = String(req.query?.range || '7d').toLowerCase();
      const now = Date.now();
      const summary = analytics.summarize({ range, now });
      const cfg = getPublicAnalyticsConfig(env);
      const [allLeads, allOrders, dailyEmailBudget] = await Promise.all([
        data.listLeads(),
        data.listBillingOrders(),
        data.getDailyEmailBudget(now),
      ]);

      // 1) Closed-Window Cohort Funnel (never divides open/pending trials into closed rates)
      const trialLeads = allLeads.filter((l) => ['trial', 'podium_guest', ''].includes(l.leadType || 'trial'));
      let closedTotal = 0;
      let closedActivated = 0;
      let closedPaid = 0;
      let pendingTotal = 0;
      let pendingActivated = 0;
      let pendingPaid = 0;
      const defaultWindowMs = TRIAL_PLAN.keyValidDays * 24 * 60 * 60 * 1000;
      for (const l of trialLeads) {
        const closeAt = l.keyExpiresAt || (l.createdAt ? l.createdAt + defaultWindowMs : 0);
        const activated = !!(l.activatedAt || l.gameFinishedAt || (l.sessionCreatedAt && (l.maxSessionPlayers || 0) >= 4));
        const paid = !!l.paidOrderId;
        if (closeAt && now < closeAt) {
          pendingTotal++;
          if (activated) pendingActivated++;
          if (paid) pendingPaid++;
        } else {
          closedTotal++;
          if (activated) closedActivated++;
          if (paid) closedPaid++;
        }
      }
      const cohorts = {
        windowDays: TRIAL_PLAN.keyValidDays,
        closedTotal,
        closedActivated,
        closedPaid,
        closedActivationRate: closedTotal ? Math.round((closedActivated / closedTotal) * 100) : null,
        closedPaidRate: closedTotal ? Math.round((closedPaid / closedTotal) * 100) : null,
        pendingTotal,
        pendingActivated,
        pendingPaid,
      };

      // 2) Source & Creator Attribution Revenue Table (combining analytics + leads + orders)
      const attrMap = new Map();
      const getAttrRow = (source, utmCampaign, utmContent, refCode) => {
        const s = String(source || 'direct').toLowerCase() || 'direct';
        const c = String(utmCampaign || '');
        const ct = String(utmContent || '');
        const rf = String(refCode || '');
        const k = `${s}|${c}|${ct}|${rf}`;
        if (!attrMap.has(k)) {
          attrMap.set(k, {
            source: s,
            utmCampaign: c,
            utmContent: ct,
            refCode: rf,
            visitors: 0,
            trialClaims: 0,
            roomsHosted: 0,
            paidOrders: 0,
            revenueCents: 0,
          });
        }
        return attrMap.get(k);
      };
      for (const tc of summary.topContent || []) {
        const row = getAttrRow(tc.source, tc.utmCampaign, tc.utmContent, tc.refCode);
        row.visitors += tc.visitors || 0;
      }
      for (const l of allLeads) {
        const row = getAttrRow(l.source || l.utmSource || 'direct', l.utmCampaign, l.utmContent, l.refCode);
        if (['trial', 'podium_guest', 'team_kit', ''].includes(l.leadType || 'trial')) row.trialClaims += 1;
        if (l.sessionCreatedAt) row.roomsHosted += 1;
      }
      let totalRevenueCents = 0;
      for (const o of allOrders) {
        const cents = Number(o.revenueCents || 0);
        totalRevenueCents += cents;
        const row = getAttrRow(o.utmSource || 'direct', o.utmCampaign, o.utmContent, o.refCode);
        row.paidOrders += 1;
        row.revenueCents += cents;
      }
      const attributionTable = Array.from(attrMap.values())
        .sort((a, b) => b.revenueCents - a.revenueCents || b.paidOrders - a.paidOrders || b.trialClaims - a.trialClaims || b.visitors - a.visitors)
        .slice(0, 30);

      res.json({
        ok: true,
        ...summary,
        cohorts,
        attributionTable,
        totalRevenueCents,
        emailBudget: {
          ...dailyEmailBudget,
          dailyLimit: RESEND_DAILY_LIMIT,
          transactionalReserve: RESEND_TRANSACTIONAL_RESERVE,
        },
        providers: Object.keys(cfg.providers || {}),
        externalDisabledOnStaging: !!cfg.externalDisabledOnStaging,
      });
    }),
  );

  api.get(
    '/admin/analytics.csv',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res.status(401).send('Admin login required.');
        return;
      }
      const range = String(req.query?.range || '30d').toLowerCase();
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', `attachment; filename="whisoo-analytics-${range}.csv"`);
      res.send(analytics.exportCsv({ range }));
    }),
  );

  // ---- Free Host Pass (Trial) + Marketing Funnel + Unsubscribe -----------------
  api.post(
    '/funnel/visit',
    wrap(async (req, res) => {
      const ip = clientIpFromReq(req);
      const lim = await data.hitRateLimit(`visit:${ip}`, { max: 30, windowMs: 10 * 60 * 1000 });
      if (!lim.allowed) {
        res.json({ ok: true, limited: true });
        return;
      }
      const source = deriveSource({
        utmSource: req.body?.utmSource,
        referrer: req.body?.referrer,
      });
      await data.recordFunnelEvent('landing_visit', source);
      res.json({ ok: true, source });
    }),
  );

  const handleTrialClaim = wrap(async (req, res) => {
      if (isStagingEnv) {
        res.status(403).json({
          ok: false,
          error: 'Self-serve passes are disabled on staging. Only an admin can mint host keys in /admin.',
        });
        return;
      }
      const ip = clientIpFromReq(req);
      const subnet = subnetFromIp(ip);

      // 1) Per-IP burst limiter (blocks rapid hammering & email enumeration)
      const burst = await data.hitRateLimit(`trial:burst:${ip}`, {
        max: TRIAL_BURST_MAX,
        windowMs: TRIAL_BURST_WINDOW_MS,
      });
      if (!burst.allowed) {
        sendRateLimited(res, 'Too many attempts from this connection. Please wait a few minutes and try again.', burst.retryAfterMs);
        return;
      }

      // 2) Silent honeypot for spam bots: pretend success without minting or emailing.
      if (String(req.body?.website || req.body?.company || '').trim()) {
        res.json({
          ok: true,
          email: String(req.body?.email || '').trim().toLowerCase(),
          message: 'Check your inbox! We sent your 1-click Free Host Pass link.',
        });
        return;
      }

      // 3) Email syntax + disposable / temporary / relay domain check
      const norm = normalizeEmail(req.body?.email, { env });
      if (!norm.ok) {
        res.status(400).json({ ok: false, code: norm.code, error: norm.error });
        return;
      }

      // 4) Per-email attempt limiter (prevents targeting a victim inbox repeatedly)
      const emailLim = await data.hitRateLimit(`trial:email:${norm.canonical}`, {
        max: TRIAL_EMAIL_MAX,
        windowMs: TRIAL_EMAIL_WINDOW_MS,
      });
      if (!emailLim.allowed) {
        sendRateLimited(res, 'Too many requests for this email address. Please check your inbox or wait an hour.', emailLim.retryAfterMs);
        return;
      }

      // 5) DNS MX verification + disposable MX exchange detection (blocks rotating burner domains)
      if (!skipMxCheck) {
        const mx = await verifyEmailDomain(norm.domain, {
          resolveMx: resolveMxImpl,
          env,
          skipCache: !!resolveMxImpl,
        });
        if (!mx.ok) {
          res.status(400).json({ ok: false, code: mx.code, error: mx.error });
          return;
        }
      }

      const cookies = parseCookies(req.headers.cookie);
      const cookieDeviceId = cleanDeviceId(cookies.dp_did);
      const bodyDeviceId = cleanDeviceId(req.body?.deviceId);
      const activeDeviceId = cookieDeviceId || bodyDeviceId || makeToken(16);
      const deviceIds = [...new Set([cookieDeviceId, bodyDeviceId].filter(Boolean))];
      const fpHash = hashDeviceFingerprint({
        userAgent: req.headers['user-agent'] || '',
        acceptLanguage: req.headers['accept-language'] || '',
        deviceHints: req.body?.deviceHints,
        secret: fpSecret,
      });
      const scopedFpBucket = `trial:fp:${subnet}:${fpHash}`;

      const marketingOptIn = !!req.body?.marketingOptIn;
      const requestedType = cleanLeadType(req.body?.leadType || req.body?.lead_type, 'trial');
      const leadType = requestedType === 'podium_guest' ? 'podium_guest' : 'trial';
      const leadSegment = cleanLeadSegment(req.body?.leadSegment || req.body?.lead_segment);
      const utmSource = cleanUtm(req.body?.utmSource || req.body?.utm_source, 48);
      const utmMedium = cleanUtm(req.body?.utmMedium || req.body?.utm_medium, 48);
      const utmCampaign = cleanUtm(req.body?.utmCampaign || req.body?.utm_campaign, 64);
      const utmContent = cleanUtm(req.body?.utmContent || req.body?.utm_content, 64);
      const refCode = cleanUtm(req.body?.refCode || req.body?.ref_code || req.body?.ref, 64);
      const referrer = cleanUtm(req.body?.referrer, 120);
      const source = deriveSource({ utmSource, referrer });
      const hostBaseUrl = hostBaseUrlFor(req);

      // Resolve Victory Podium or host referral attribution
      const referredBySessionId = cleanLeadText(req.body?.referredBySessionId || req.body?.referred_by_session_id, 80);
      let referredByLeadId = cleanLeadText(req.body?.referredByLeadId || req.body?.referred_by_lead_id, 160).toLowerCase();
      let referredByEmail = '';
      if (referredBySessionId) {
        const hostLead = await data.findLeadBySessionId(referredBySessionId);
        if (hostLead) {
          referredByLeadId = hostLead.canonicalEmail;
          referredByEmail = hostLead.email;
        } else {
          const origSess = await data.getSession(referredBySessionId);
          if (origSess?.creationKeyId) {
            const origKey = await data.getKey(origSess.creationKeyId);
            if (origKey?.buyerEmail) {
              referredByEmail = origKey.buyerEmail;
              const origNorm = normalizeEmail(origKey.buyerEmail, { env });
              if (origNorm.ok) referredByLeadId = origNorm.canonical;
            }
          }
        }
      } else if (referredByLeadId) {
        const refLead = await data.getLead(referredByLeadId);
        if (refLead) referredByEmail = refLead.email;
      }

      const outcome = await withKeyLock(`trial:${norm.canonical}`, async () => {
        const now = Date.now();
        const existing = await data.getLead(norm.canonical);
        // Only treat as already-claimed/resend when this lead has already been issued a pass key!
        // Leads from `later_host` or `remote_waitlist` (no keyId yet) can upgrade cleanly into a Free Host Pass.
        if (existing && existing.keyId) {
          const existingKey = await data.getKey(existing.keyId);
          const alreadyRedeemed = existingKey && existingKey.trialVersion >= 2
            ? (existingKey.useCount || 0) > 0 || (existingKey.trialEndsAt && now >= existingKey.trialEndsAt)
            : !existingKey || !!existingKey.usedAt || !!existingKey.revokedAt || (existingKey.expiresAt && existingKey.expiresAt <= now);
          const keyStillUsable = existingKey && !existingKey.revokedAt && !alreadyRedeemed;
          if (!keyStillUsable) {
            return {
              status: 409,
              body: {
                ok: false,
                alreadyClaimed: true,
                error:
                  existingKey?.trialVersion >= 2
                    ? 'This email already has a Free Trial pass. Use "Sign in with email code" on play.whisoo.com/host to access it, or upgrade to a $29 Host Year Pass.'
                    : 'This email has already used its Free Host Pass. Grab a Host Year Pass ($29) anytime — friends still play free.',
              },
            };
          }
          const sinceLast = now - (existing.lastEmailSentAt || existing.createdAt || 0);
          if (sinceLast < TRIAL_RESEND_COOLDOWN_MS || (existing.resendCount || 0) >= TRIAL_MAX_RESENDS) {
            return {
              status: 200,
              body: {
                ok: true,
                resent: false,
                alreadySent: true,
                email: existing.email,
                leadToken: existing.leadToken,
                hasPhone: !!existing.phone,
                maxPlayers: TRIAL_PLAN.maxPlayers,
                keyValidDays: TRIAL_PLAN.keyValidDays,
                message: 'We already emailed your Free Host Pass — check your inbox (and spam folder).',
              },
            };
          }
          const mail = await sendTrialPassEmail({
            to: existing.email,
            keyId: existingKey.id,
            expiresAt: existingKey.trialEndsAt || existingKey.expiresAt,
            hostBaseUrl,
            unsubUrl: unsubUrlFor(req, existing.unsubscribeToken),
            gameCount: listGameMetas().length,
            maxPlayers: existingKey.maxPlayers || TRIAL_PLAN.maxPlayers,
            keyValidDays: TRIAL_PLAN.keyValidDays,
            trialVersion: existingKey.trialVersion || 1,
            postTrialMaxPlayers: existingKey.postTrialMaxPlayers || null,
            env,
            fetchImpl,
          });
          const resendConfigured = !!(String(env.RESEND_API_KEY || '').trim() && String(env.EMAIL_FROM || '').trim());
          if (resendConfigured && !mail.sent) {
            return {
              status: 502,
              body: { ok: false, error: 'Could not resend your pass right now. Please try again in a minute.' },
            };
          }
          if (mail.sent) await data.recordDailyEmailSend('transactional', 1, now);
          existing.lastEmailSentAt = now;
          existing.resendCount = (existing.resendCount || 0) + 1;
          if (marketingOptIn) existing.marketingOptIn = true;
          await data.saveLead(existing);
          return {
            status: 200,
            body: {
              ok: true,
              resent: true,
              email: existing.email,
              leadToken: existing.leadToken,
              hasPhone: !!existing.phone,
              maxPlayers: TRIAL_PLAN.maxPlayers,
              keyValidDays: TRIAL_PLAN.keyValidDays,
              emailDelivered: !!mail.sent,
              message: 'We re-sent your Free Host Pass to your inbox.',
            },
          };
        }

        // 6) Multi-layer persistent anti-abuse on brand-new trial claims:
        //    (a) Browser trial cookie
        if (cookies.dp_trial && cookies.dp_trial !== norm.canonical) {
          return {
            status: 429,
            retryAfterMs: TRIAL_COOKIE_MS,
            body: {
              ok: false,
              rateLimited: true,
              error: 'A Free Host Pass was already claimed on this browser. Check your inbox or grab a Game Night Pass ($5.99).',
            },
          };
        }
        //    (b) Persistent device ID (survives clearing either cookies OR localStorage)
        for (const did of deviceIds) {
          const devLim = await data.checkRateLimit(`trial:dev:${did}`, {
            max: TRIAL_DEVICE_MAX,
            windowMs: TRIAL_DEVICE_WINDOW_MS,
            now,
          });
          if (!devLim.allowed) {
            return {
              status: 429,
              retryAfterMs: devLim.retryAfterMs,
              body: {
                ok: false,
                rateLimited: true,
                error: 'A Free Host Pass was already claimed on this device. Check your inbox or grab a Game Night Pass ($5.99).',
              },
            };
          }
        }
        //    (c) Subnet-scoped device fingerprint (catches Incognito / second profile on same device)
        const fpLim = await data.checkRateLimit(scopedFpBucket, {
          max: TRIAL_FP_MAX,
          windowMs: TRIAL_FP_WINDOW_MS,
          now,
        });
        if (!fpLim.allowed) {
          return {
            status: 429,
            retryAfterMs: fpLim.retryAfterMs,
            body: {
              ok: false,
              rateLimited: true,
              error: 'A Free Host Pass was already claimed from this device. Check your inbox or grab a Game Night Pass ($5.99).',
            },
          };
        }
        //    (d) Exact IP weekly cap (allows up to 2 friends on the same home Wi-Fi)
        const ipLim = await data.checkRateLimit(`trial:ip:${ip}`, {
          max: TRIAL_IP_MAX,
          windowMs: TRIAL_IP_WINDOW_MS,
          now,
        });
        if (!ipLim.allowed) {
          return {
            status: 429,
            retryAfterMs: ipLim.retryAfterMs,
            body: {
              ok: false,
              rateLimited: true,
              error: 'This network has already claimed its free trial passes for this week.',
            },
          };
        }
        //    (e) Subnet (/24 IPv4 or /64 IPv6) weekly cap
        const netLim = await data.checkRateLimit(`trial:net:${subnet}`, {
          max: TRIAL_SUBNET_MAX,
          windowMs: TRIAL_SUBNET_WINDOW_MS,
          now,
        });
        if (!netLim.allowed) {
          return {
            status: 429,
            retryAfterMs: netLim.retryAfterMs,
            body: {
              ok: false,
              rateLimited: true,
              error: 'Too many free passes were claimed from this network recently. Please try again later or grab a Game Night Pass ($5.99).',
            },
          };
        }
        //    (f) Global daily Resend budget protection (protects paid receipt deliverability)
        const dailyLim = await data.checkRateLimit('trial:global:day', {
          max: TRIAL_DAILY_CAP,
          windowMs: TRIAL_DAILY_WINDOW_MS,
          now,
        });
        if (!dailyLim.allowed) {
          return {
            status: 429,
            retryAfterMs: dailyLim.retryAfterMs,
            body: {
              ok: false,
              rateLimited: true,
              error: 'Daily free trial passes are temporarily full — check back tomorrow or grab an instant Game Night Pass ($5.99).',
            },
          };
        }

        const trialEndsAt = now + TRIAL_PLAN.keyValidDays * 24 * 60 * 60 * 1000;
        const key = await data.createKey({
          label: TRIAL_PLAN.name,
          createdBy: leadType === 'podium_guest' ? 'podium' : 'trial',
          tier: TRIAL_PLAN.tier,
          maxPlayers: TRIAL_PLAN.maxPlayers,
          postTrialMaxPlayers: TRIAL_PLAN.postTrialMaxPlayers,
          trialVersion: TRIAL_PLAN.trialVersion,
          trialEndsAt,
          reusable: true,
          maxConcurrentSessions: TRIAL_PLAN.maxConcurrentSessions || 1,
          sessionHours: TRIAL_PLAN.sessionHours,
          expiresAt: null,
          buyerEmail: norm.email,
        });
        const leadToken = existing?.leadToken || makeToken(20);
        const unsubscribeToken = existing?.unsubscribeToken || makeToken(20);

        const mail = await sendTrialPassEmail({
          to: norm.email,
          keyId: key.id,
          expiresAt: trialEndsAt,
          hostBaseUrl,
          unsubUrl: unsubUrlFor(req, unsubscribeToken),
          gameCount: listGameMetas().length,
          maxPlayers: TRIAL_PLAN.maxPlayers,
          keyValidDays: TRIAL_PLAN.keyValidDays,
          trialVersion: TRIAL_PLAN.trialVersion,
          postTrialMaxPlayers: TRIAL_PLAN.postTrialMaxPlayers,
          env,
          fetchImpl,
        });
        const resendConfigured = !!(String(env.RESEND_API_KEY || '').trim() && String(env.EMAIL_FROM || '').trim());
        if (resendConfigured && !mail.sent) {
          key.revokedAt = Date.now();
          await data.saveKey(key);
          return {
            status: 502,
            body: {
              ok: false,
              error: 'We could not deliver to that email address right now. Check for typos and try again.',
            },
          };
        }
        if (mail.sent) await data.recordDailyEmailSend('transactional', 1, now);

        const lead = {
          ...(existing || {}),
          canonicalEmail: norm.canonical,
          email: norm.email,
          name: existing?.name || '',
          phone: existing?.phone || '',
          leadType,
          leadSegment: leadSegment || existing?.leadSegment || '',
          organization: existing?.organization || '',
          groupSize: existing?.groupSize || '',
          eventDate: existing?.eventDate || '',
          heardFrom: existing?.heardFrom || '',
          marketingOptIn: !!(marketingOptIn || existing?.marketingOptIn),
          phoneOptIn: !!existing?.phoneOptIn,
          source: existing?.source && existing.source !== 'direct' ? existing.source : source,
          utmSource: existing?.utmSource || utmSource,
          utmMedium: existing?.utmMedium || utmMedium,
          utmCampaign: existing?.utmCampaign || utmCampaign,
          utmContent: existing?.utmContent || utmContent,
          refCode: existing?.refCode || refCode,
          referredBySessionId: referredBySessionId || existing?.referredBySessionId || null,
          referredByLeadId: referredByLeadId || existing?.referredByLeadId || null,
          referredByEmail: referredByEmail || existing?.referredByEmail || null,
          referrer: existing?.referrer || referrer,
          keyId: key.id,
          keyExpiresAt: trialEndsAt,
          trialVersion: TRIAL_PLAN.trialVersion,
          leadToken,
          unsubscribeToken,
          deviceId: activeDeviceId,
          createdAt: existing?.createdAt || now,
          lastEmailSentAt: now,
          resendCount: 0,
          sessionId: existing?.sessionId || null,
          sessionCode: existing?.sessionCode || null,
          sessionCreatedAt: existing?.sessionCreatedAt || null,
          activatedAt: existing?.activatedAt || null,
          maxSessionPlayers: existing?.maxSessionPlayers || 0,
          gameFinishedAt: existing?.gameFinishedAt || null,
          paidOrderId: existing?.paidOrderId || null,
          paidAt: existing?.paidAt || null,
          revenueCents: existing?.revenueCents || 0,
          day1LineupSentAt: existing?.day1LineupSentAt || null,
          midTrialRescueSentAt: existing?.midTrialRescueSentAt || null,
          expiryReminderSentAt: existing?.expiryReminderSentAt || null,
          followupSentAt: existing?.followupSentAt || null,
          winbackSentAt: existing?.winbackSentAt || null,
          referralBonusAwardedAt: existing?.referralBonusAwardedAt || null,
          founderAlertSentAt: existing?.founderAlertSentAt || null,
          unsubscribedAt: existing?.unsubscribedAt || null,
        };
        await data.saveLead(lead);
        if (lead.marketingOptIn) {
          syncResendContact({ email: lead.email, unsubscribed: false, env, fetchImpl }).catch(() => {});
        }
        // Instant founder alert if .edu or non-freemail corporate domain or org segment
        await maybeAlertFounder(lead).catch(() => {});

        // Persist all rate-limit hits to SQLite so deploys/restarts never reset them.
        const allDevIds = [...new Set([...deviceIds, activeDeviceId])];
        await Promise.all([
          ...allDevIds.map((did) => data.recordRateLimitHit(`trial:dev:${did}`, { windowMs: TRIAL_DEVICE_WINDOW_MS, now })),
          data.recordRateLimitHit(scopedFpBucket, { windowMs: TRIAL_FP_WINDOW_MS, now }),
          data.recordRateLimitHit(`trial:ip:${ip}`, { windowMs: TRIAL_IP_WINDOW_MS, now }),
          data.recordRateLimitHit(`trial:net:${subnet}`, { windowMs: TRIAL_SUBNET_WINDOW_MS, now }),
          data.recordRateLimitHit('trial:global:day', { windowMs: TRIAL_DAILY_WINDOW_MS, now }),
        ]);

        await data.recordFunnelEvent('trial_claimed', lead.source || source);
        analytics.record({
          event: leadType === 'podium_guest' ? 'podium_cta_claimed' : 'trial_claimed',
          path: leadType === 'podium_guest' ? '/play' : '/',
          target: leadType === 'podium_guest' ? 'podium-guest-pass' : 'free-host-pass',
          utmSource: utmSource || source,
          utmMedium,
          utmCampaign,
          utmContent,
          refCode,
          sessionId: req.body?.sessionId || req.headers['x-whisoo-sid'] || '',
          ip,
          ua: req.headers['user-agent'] || '',
          ignoreBot: false,
        });
        log(`[trial] Free Host Pass (${leadType}) emailed to ${lead.email} (source: ${lead.source}, delivered: ${!!mail.sent})`);
        return {
          status: 200,
          setCookieCanonical: norm.canonical,
          setCookieDeviceId: activeDeviceId,
          body: {
            ok: true,
            email: lead.email,
            leadToken: lead.leadToken,
            hasPhone: !!lead.phone,
            maxPlayers: TRIAL_PLAN.maxPlayers,
            keyValidDays: TRIAL_PLAN.keyValidDays,
            emailDelivered: !!mail.sent,
            message: 'Check your inbox! We sent your 1-click Free Host Pass link.',
          },
        };
      });

      if (outcome.setCookieCanonical) {
        setAuthCookie(req, res, 'dp_trial', outcome.setCookieCanonical, TRIAL_COOKIE_MS);
      }
      if (outcome.setCookieDeviceId) {
        setAuthCookie(req, res, 'dp_did', outcome.setCookieDeviceId, DEVICE_COOKIE_MS);
      }
      if (outcome.status === 429 && outcome.retryAfterMs) {
        res.setHeader('Retry-After', String(Math.max(1, Math.ceil(outcome.retryAfterMs / 1000))));
      }
      res.status(outcome.status).json(outcome.body);
  });

  api.post('/trial/claim', handleTrialClaim);
  api.post('/leads/trial', handleTrialClaim);

  // ---- Step-2 Trial Lead Enrichment (lead_segment + heard_from) ---------------
  api.patch(
    '/leads/enrich',
    wrap(async (req, res) => {
      if (isStagingEnv) {
        res.status(403).json({ ok: false, error: 'Self-serve lead capture is disabled on staging.' });
        return;
      }
      const ip = clientIpFromReq(req);
      const ipLim = await data.hitRateLimit(`lead:enrich:ip:${ip}`, { max: 20, windowMs: 10 * 60 * 1000 });
      if (!ipLim.allowed) {
        sendRateLimited(res, 'Too many update attempts. Please wait a few minutes.', ipLim.retryAfterMs);
        return;
      }
      const leadToken = String(req.body?.leadToken || '').trim();
      if (!leadToken) {
        res.status(400).json({ ok: false, error: 'Missing lead token.' });
        return;
      }
      const lead = await data.getLeadByToken(leadToken);
      if (!lead) {
        res.status(404).json({ ok: false, error: 'Lead record not found.' });
        return;
      }
      const prevSeg = lead.leadSegment || '';
      const rawSeg = req.body?.leadSegment ?? req.body?.lead_segment;
      const seg = rawSeg !== undefined ? cleanLeadSegment(rawSeg) : lead.leadSegment || '';
      const rawHeard = req.body?.heardFrom ?? req.body?.heard_from;
      const heardDetail = cleanLeadText(req.body?.heardFromDetail ?? req.body?.heard_from_detail, 60);
      let heardFrom = lead.heardFrom || '';
      if (rawHeard !== undefined) {
        const baseHeard = cleanLeadText(rawHeard, 40);
        heardFrom = baseHeard && heardDetail ? `${baseHeard}: ${heardDetail}` : baseHeard || heardDetail;
      } else if (heardDetail) {
        heardFrom = heardDetail;
      }
      const organization = req.body?.organization !== undefined ? cleanLeadText(req.body.organization, 80) : lead.organization || '';
      const groupSize = req.body?.groupSize !== undefined ? cleanLeadText(req.body.groupSize, 24) : lead.groupSize || '';
      const eventDate = req.body?.eventDate !== undefined ? cleanLeadText(req.body.eventDate, 32) : lead.eventDate || '';

      lead.leadSegment = seg;
      lead.heardFrom = heardFrom;
      lead.organization = organization;
      lead.groupSize = groupSize;
      lead.eventDate = eventDate;
      await data.saveLead(lead);

      const sid = req.body?.sessionId || req.headers['x-whisoo-sid'] || '';
      if (rawSeg !== undefined && seg) {
        analytics.record({
          event: 'segment_selected',
          path: '/',
          target: seg,
          utmSource: lead.utmSource || lead.source || 'direct',
          utmMedium: lead.utmMedium || '',
          utmCampaign: lead.utmCampaign || '',
          utmContent: lead.utmContent || '',
          refCode: lead.refCode || '',
          sessionId: sid,
          ip,
          ua: req.headers['user-agent'] || '',
          ignoreBot: false,
        });
      }
      if ((rawHeard !== undefined || heardDetail) && heardFrom) {
        analytics.record({
          event: 'heard_from_saved',
          path: '/',
          target: heardFrom.slice(0, 60),
          utmSource: lead.utmSource || lead.source || 'direct',
          utmMedium: lead.utmMedium || '',
          utmCampaign: lead.utmCampaign || '',
          utmContent: lead.utmContent || '',
          refCode: lead.refCode || '',
          sessionId: sid,
          ip,
          ua: req.headers['user-agent'] || '',
          ignoreBot: false,
        });
      }

      if (seg && seg !== prevSeg && ['team', 'campus', 'venue'].includes(seg)) {
        await maybeAlertFounder(lead, { forceIfSegmentChanged: true }).catch(() => {});
      }

      res.json({
        ok: true,
        leadSegment: lead.leadSegment,
        heardFrom: lead.heardFrom,
      });
    }),
  );

  // ---- P1 Capture Surface: Team, Campus & Venue Run-of-Show Kit ---------------
  api.post(
    '/leads/team',
    wrap(async (req, res) => {
      if (isStagingEnv) {
        res.status(403).json({ ok: false, error: 'Self-serve lead capture is disabled on staging.' });
        return;
      }
      const ip = clientIpFromReq(req);
      const burst = await data.hitRateLimit(`lead:team:ip:${ip}`, { max: 6, windowMs: 10 * 60 * 1000 });
      if (!burst.allowed) {
        sendRateLimited(res, 'Too many requests. Please wait a few minutes and try again.', burst.retryAfterMs);
        return;
      }
      if (String(req.body?.website || '').trim()) {
        res.json({ ok: true, message: 'Check your inbox! We sent your 60-Minute Host Run-of-Show and preview pass.' });
        return;
      }
      const norm = normalizeEmail(req.body?.email, { env });
      if (!norm.ok) {
        res.status(400).json({ ok: false, code: norm.code, error: norm.error });
        return;
      }
      if (!skipMxCheck) {
        const mx = await verifyEmailDomain(norm.domain, { resolveMx: resolveMxImpl, env, skipCache: !!resolveMxImpl });
        if (!mx.ok) {
          res.status(400).json({ ok: false, code: mx.code, error: mx.error });
          return;
        }
      }
      const name = cleanLeadText(req.body?.name, 60);
      const organization = cleanLeadText(req.body?.organization, 80);
      const groupSize = cleanLeadText(req.body?.groupSize || req.body?.group_size, 24);
      const eventDate = cleanLeadText(req.body?.eventDate || req.body?.event_date, 32);
      const rawSeg = cleanLeadSegment(req.body?.leadSegment || req.body?.lead_segment || req.body?.segment);
      const leadSegment = ['team', 'campus', 'venue'].includes(rawSeg) ? rawSeg : 'team';
      const utmSource = cleanUtm(req.body?.utmSource || req.body?.utm_source, 48);
      const utmMedium = cleanUtm(req.body?.utmMedium || req.body?.utm_medium, 48);
      const utmCampaign = cleanUtm(req.body?.utmCampaign || req.body?.utm_campaign, 64);
      const utmContent = cleanUtm(req.body?.utmContent || req.body?.utm_content, 64);
      const refCode = cleanUtm(req.body?.refCode || req.body?.ref_code || req.body?.ref, 64);
      const referrer = cleanUtm(req.body?.referrer, 120);
      const source = deriveSource({ utmSource, referrer });
      const hostBaseUrl = hostBaseUrlFor(req);
      const marketingUrl = marketingBaseUrlFor(req);

      const outcome = await withKeyLock(`lead:team:${norm.canonical}`, async () => {
        const now = Date.now();
        const existing = await data.getLead(norm.canonical);
        let previewKeyId = '';
        let keyExpiresAt = existing?.keyExpiresAt || null;

        if (existing?.keyId) {
          const existingKey = await data.getKey(existing.keyId);
          if (existingKey && !existingKey.usedAt && !existingKey.revokedAt && (!existingKey.expiresAt || existingKey.expiresAt > now)) {
            previewKeyId = existingKey.id;
          }
        }
        if (!previewKeyId) {
          const dailyLim = await data.checkRateLimit('trial:global:day', { max: TRIAL_DAILY_CAP, windowMs: TRIAL_DAILY_WINDOW_MS, now });
          if (dailyLim.allowed) {
            keyExpiresAt = now + TRIAL_PLAN.keyValidDays * 24 * 60 * 60 * 1000;
            const previewKey = await data.createKey({
              label: `${leadSegment.toUpperCase()} Preview Pass`,
              createdBy: 'team_kit',
              tier: 'trial',
              maxPlayers: TRIAL_PLAN.maxPlayers,
              sessionHours: TRIAL_PLAN.sessionHours,
              expiresAt: keyExpiresAt,
              buyerEmail: norm.email,
            });
            previewKeyId = previewKey.id;
            await data.recordRateLimitHit('trial:global:day', { windowMs: TRIAL_DAILY_WINDOW_MS, now });
          }
        }

        const leadToken = existing?.leadToken || makeToken(20);
        const unsubscribeToken = existing?.unsubscribeToken || makeToken(20);
        const lead = {
          ...(existing || {}),
          canonicalEmail: norm.canonical,
          email: norm.email,
          name: name || existing?.name || '',
          organization: organization || existing?.organization || '',
          groupSize: groupSize || existing?.groupSize || '',
          eventDate: eventDate || existing?.eventDate || '',
          leadType: 'team_kit',
          leadSegment,
          marketingOptIn: Boolean(req.body?.marketingOptIn || existing?.marketingOptIn),
          source: existing?.source && existing.source !== 'direct' ? existing.source : source,
          utmSource: existing?.utmSource || utmSource,
          utmMedium: existing?.utmMedium || utmMedium,
          utmCampaign: existing?.utmCampaign || utmCampaign,
          utmContent: existing?.utmContent || utmContent,
          refCode: existing?.refCode || refCode,
          referrer: existing?.referrer || referrer,
          keyId: previewKeyId || existing?.keyId || null,
          keyExpiresAt: keyExpiresAt || existing?.keyExpiresAt || null,
          leadToken,
          unsubscribeToken,
          createdAt: existing?.createdAt || now,
          lastEmailSentAt: now,
        };
        await data.saveLead(lead);

        const plans = getPlans(env);
        const teamUrl = plans.find((p) => p.id === 'team')?.checkoutUrl || `${marketingUrl}/pricing?tab=teams`;
        const venueUrl = plans.find((p) => p.id === 'venue')?.checkoutUrl || `${marketingUrl}/pricing?tab=teams`;
        const mail = await sendTeamRunOfShowEmail({
          to: norm.email,
          name: lead.name,
          organization: lead.organization,
          leadSegment,
          previewKeyId,
          teamCheckoutUrl: teamUrl,
          venueCheckoutUrl: venueUrl,
          hostBaseUrl,
          marketingUrl,
          unsubUrl: unsubUrlFor(req, unsubscribeToken),
          env,
          fetchImpl,
        });
        if (mail.sent) await data.recordDailyEmailSend('transactional', 1, now);
        if (lead.marketingOptIn) {
          syncResendContact({ email: lead.email, firstName: lead.name, unsubscribed: false, env, fetchImpl }).catch(() => {});
        }
        await maybeAlertFounder(lead, { forceIfSegmentChanged: true }).catch(() => {});

        analytics.record({
          event: 'team_lead_submitted',
          path: '/',
          target: leadSegment,
          utmSource: utmSource || source,
          utmMedium,
          utmCampaign,
          utmContent,
          refCode,
          sessionId: req.body?.sessionId || req.headers['x-whisoo-sid'] || '',
          ip,
          ua: req.headers['user-agent'] || '',
          meta: { groupSize, org: organization.slice(0, 40) },
          ignoreBot: false,
        });
        log(`[leads] Team/Venue kit sent to ${lead.email} (${leadSegment}${organization ? ` · ${organization}` : ''})`);
        return {
          status: 200,
          body: {
            ok: true,
            email: lead.email,
            leadToken,
            previewIncluded: !!previewKeyId,
            message: 'Sent! Check your inbox for the 60-Minute Host Run-of-Show, pass links, and TV preview key.',
          },
        };
      });
      res.status(outcome.status).json(outcome.body);
    }),
  );

  // ---- P1 Capture Surface: "Not Hosting This Week?" (later_host) --------------
  api.post(
    '/leads/later-host',
    wrap(async (req, res) => {
      if (isStagingEnv) {
        res.status(403).json({ ok: false, error: 'Self-serve lead capture is disabled on staging.' });
        return;
      }
      const ip = clientIpFromReq(req);
      const burst = await data.hitRateLimit(`lead:later:ip:${ip}`, { max: 8, windowMs: 10 * 60 * 1000 });
      if (!burst.allowed) {
        sendRateLimited(res, 'Too many requests. Please wait a few minutes and try again.', burst.retryAfterMs);
        return;
      }
      if (String(req.body?.website || '').trim()) {
        res.json({ ok: true, message: 'Saved! Check your inbox for the 7-Game Cheat Sheet.' });
        return;
      }
      const norm = normalizeEmail(req.body?.email, { env });
      if (!norm.ok) {
        res.status(400).json({ ok: false, code: norm.code, error: norm.error });
        return;
      }
      if (!skipMxCheck) {
        const mx = await verifyEmailDomain(norm.domain, { resolveMx: resolveMxImpl, env, skipCache: !!resolveMxImpl });
        if (!mx.ok) {
          res.status(400).json({ ok: false, code: mx.code, error: mx.error });
          return;
        }
      }
      const utmSource = cleanUtm(req.body?.utmSource || req.body?.utm_source, 48);
      const utmMedium = cleanUtm(req.body?.utmMedium || req.body?.utm_medium, 48);
      const utmCampaign = cleanUtm(req.body?.utmCampaign || req.body?.utm_campaign, 64);
      const utmContent = cleanUtm(req.body?.utmContent || req.body?.utm_content, 64);
      const refCode = cleanUtm(req.body?.refCode || req.body?.ref_code || req.body?.ref, 64);
      const referrer = cleanUtm(req.body?.referrer, 120);
      const source = deriveSource({ utmSource, referrer });
      const marketingUrl = marketingBaseUrlFor(req);
      const now = Date.now();

      const existing = await data.getLead(norm.canonical);
      const leadToken = existing?.leadToken || makeToken(20);
      const unsubscribeToken = existing?.unsubscribeToken || makeToken(20);
      const lead = {
        ...(existing || {}),
        canonicalEmail: norm.canonical,
        email: norm.email,
        leadType: existing?.keyId ? existing.leadType || 'trial' : 'later_host',
        marketingOptIn: Boolean(req.body?.marketingOptIn || existing?.marketingOptIn),
        source: existing?.source && existing.source !== 'direct' ? existing.source : source,
        utmSource: existing?.utmSource || utmSource,
        utmMedium: existing?.utmMedium || utmMedium,
        utmCampaign: existing?.utmCampaign || utmCampaign,
        utmContent: existing?.utmContent || utmContent,
        refCode: existing?.refCode || refCode,
        referrer: existing?.referrer || referrer,
        leadToken,
        unsubscribeToken,
        createdAt: existing?.createdAt || now,
        lastEmailSentAt: now,
      };
      await data.saveLead(lead);

      const mail = await sendLaterHostCheatSheetEmail({
        to: norm.email,
        marketingUrl,
        unsubUrl: unsubUrlFor(req, unsubscribeToken),
        gameCount: listGameMetas().length,
        env,
        fetchImpl,
      });
      if (mail.sent) await data.recordDailyEmailSend('transactional', 1, now);
      if (lead.marketingOptIn) {
        syncResendContact({ email: lead.email, unsubscribed: false, env, fetchImpl }).catch(() => {});
      }
      await maybeAlertFounder(lead).catch(() => {});

      analytics.record({
        event: 'later_host_saved',
        path: '/',
        target: 'cheat-sheet',
        utmSource: utmSource || source,
        utmMedium,
        utmCampaign,
        utmContent,
        refCode,
        sessionId: req.body?.sessionId || req.headers['x-whisoo-sid'] || '',
        ip,
        ua: req.headers['user-agent'] || '',
        ignoreBot: false,
      });
      res.json({
        ok: true,
        email: lead.email,
        message: 'Sent! Check your inbox for the 7-Game Cheat Sheet — your free pass timer stays paused until you activate.',
      });
    }),
  );

  // ---- P1 Capture Surface: Remote Video-Call Play Waitlist --------------------
  api.post(
    '/leads/waitlist',
    wrap(async (req, res) => {
      if (isStagingEnv) {
        res.status(403).json({ ok: false, error: 'Self-serve waitlist is disabled on staging.' });
        return;
      }
      const ip = clientIpFromReq(req);
      const burst = await data.hitRateLimit(`lead:waitlist:ip:${ip}`, { max: 8, windowMs: 10 * 60 * 1000 });
      if (!burst.allowed) {
        sendRateLimited(res, 'Too many requests. Please wait a few minutes and try again.', burst.retryAfterMs);
        return;
      }
      if (String(req.body?.website || '').trim()) {
        res.json({ ok: true, message: 'You’re on the Remote Beta waitlist!' });
        return;
      }
      const norm = normalizeEmail(req.body?.email, { env });
      if (!norm.ok) {
        res.status(400).json({ ok: false, code: norm.code, error: norm.error });
        return;
      }
      if (!skipMxCheck) {
        const mx = await verifyEmailDomain(norm.domain, { resolveMx: resolveMxImpl, env, skipCache: !!resolveMxImpl });
        if (!mx.ok) {
          res.status(400).json({ ok: false, code: mx.code, error: mx.error });
          return;
        }
      }
      const groupSize = cleanLeadText(req.body?.groupSize || req.body?.teamSize || req.body?.team_size, 24);
      const utmSource = cleanUtm(req.body?.utmSource || req.body?.utm_source, 48);
      const utmMedium = cleanUtm(req.body?.utmMedium || req.body?.utm_medium, 48);
      const utmCampaign = cleanUtm(req.body?.utmCampaign || req.body?.utm_campaign, 64);
      const utmContent = cleanUtm(req.body?.utmContent || req.body?.utm_content, 64);
      const refCode = cleanUtm(req.body?.refCode || req.body?.ref_code || req.body?.ref, 64);
      const referrer = cleanUtm(req.body?.referrer, 120);
      const source = deriveSource({ utmSource, referrer });
      const marketingUrl = marketingBaseUrlFor(req);
      const now = Date.now();

      const existing = await data.getLead(norm.canonical);
      const leadToken = existing?.leadToken || makeToken(20);
      const unsubscribeToken = existing?.unsubscribeToken || makeToken(20);
      const lead = {
        ...(existing || {}),
        canonicalEmail: norm.canonical,
        email: norm.email,
        leadType: existing?.keyId ? existing.leadType || 'trial' : 'remote_waitlist',
        groupSize: groupSize || existing?.groupSize || '',
        waitlistOptIn: true,
        marketingOptIn: Boolean(req.body?.marketingOptIn || existing?.marketingOptIn),
        source: existing?.source && existing.source !== 'direct' ? existing.source : source,
        utmSource: existing?.utmSource || utmSource,
        utmMedium: existing?.utmMedium || utmMedium,
        utmCampaign: existing?.utmCampaign || utmCampaign,
        utmContent: existing?.utmContent || utmContent,
        refCode: existing?.refCode || refCode,
        referrer: existing?.referrer || referrer,
        leadToken,
        unsubscribeToken,
        createdAt: existing?.createdAt || now,
        lastEmailSentAt: now,
      };
      await data.saveLead(lead);

      const mail = await sendRemoteWaitlistEmail({
        to: norm.email,
        groupSize: lead.groupSize,
        marketingUrl,
        unsubUrl: unsubUrlFor(req, unsubscribeToken),
        env,
        fetchImpl,
      });
      if (mail.sent) await data.recordDailyEmailSend('transactional', 1, now);
      if (lead.marketingOptIn) {
        syncResendContact({ email: lead.email, unsubscribed: false, env, fetchImpl }).catch(() => {});
      }
      await maybeAlertFounder(lead).catch(() => {});

      analytics.record({
        event: 'waitlist_joined',
        path: '/',
        target: groupSize || 'remote-beta',
        utmSource: utmSource || source,
        utmMedium,
        utmCampaign,
        utmContent,
        refCode,
        sessionId: req.body?.sessionId || req.headers['x-whisoo-sid'] || '',
        ip,
        ua: req.headers['user-agent'] || '',
        ignoreBot: false,
      });
      res.json({
        ok: true,
        email: lead.email,
        message: 'You’re on the Remote Beta list — we’ll email you first when Zoom, Google Meet & Teams play opens.',
      });
    }),
  );

  api.post(
    '/trial/phone',
    wrap(async (req, res) => {
      if (isStagingEnv) {
        res.status(403).json({ ok: false, error: 'Self-serve trials are disabled on staging.' });
        return;
      }
      const ip = clientIpFromReq(req);
      const ipLim = await data.hitRateLimit(`trial:phone:ip:${ip}`, { max: 5, windowMs: 10 * 60 * 1000 });
      if (!ipLim.allowed) {
        sendRateLimited(res, 'Too many phone save attempts. Please wait a few minutes.', ipLim.retryAfterMs);
        return;
      }
      const leadToken = String(req.body?.leadToken || '').trim();
      if (!leadToken) {
        res.status(400).json({ ok: false, error: 'Missing trial session token.' });
        return;
      }
      const tokLim = await data.hitRateLimit(`trial:phone:tok:${leadToken}`, { max: 5, windowMs: 10 * 60 * 1000 });
      if (!tokLim.allowed) {
        sendRateLimited(res, 'Too many phone update attempts. Please wait a few minutes.', tokLim.retryAfterMs);
        return;
      }
      const lead = await data.getLeadByToken(leadToken);
      if (!lead) {
        res.status(404).json({ ok: false, error: 'Trial record not found.' });
        return;
      }
      const norm = normalizePhone(req.body?.phone);
      if (!norm.ok || !norm.phone) {
        res.status(400).json({
          ok: false,
          error: norm.error || 'Please enter a valid phone or WhatsApp number.',
        });
        return;
      }
      const isNew = !lead.phone;
      lead.phone = norm.phone;
      lead.phoneOptIn = req.body?.phoneOptIn !== false;
      lead.phoneCapturedAt = Date.now();
      await data.saveLead(lead);
      if (isNew) {
        await data.recordFunnelEvent('phone_captured', lead.source || 'direct');
        analytics.record({
          event: 'phone_captured',
          path: '/',
          target: 'trial-step-2',
          utmSource: lead.source || 'direct',
          sessionId: req.body?.sessionId || req.headers['x-whisoo-sid'] || '',
          ip: clientIpFromReq(req),
          ua: req.headers['user-agent'] || '',
          ignoreBot: false,
        });
      }
      res.json({ ok: true, phone: lead.phone });
    }),
  );

  async function applyLeadUnsubscribe(token) {
    const clean = String(token || '').trim();
    const lead = clean ? await data.getLeadByUnsubToken(clean) : null;
    if (lead) {
      lead.unsubscribedAt = lead.unsubscribedAt || Date.now();
      lead.marketingOptIn = false;
      lead.phoneOptIn = false;
      lead.waitlistOptIn = false;
      await data.saveLead(lead);
      syncResendContact({ email: lead.email, unsubscribed: true, env, fetchImpl }).catch(() => {});
    }
    return lead;
  }

  // RFC 8058 One-Click Unsubscribe (POST required by Gmail / Yahoo / Apple Mail)
  api.post(
    '/leads/unsubscribe',
    wrap(async (req, res) => {
      const token = String(req.query.token || req.body?.token || '').trim();
      const lead = await applyLeadUnsubscribe(token);
      res.status(200).json({ ok: true, unsubscribed: !!lead });
    }),
  );

  api.get(
    '/leads/unsubscribe',
    wrap(async (req, res) => {
      const token = String(req.query.token || '').trim();
      const lead = await applyLeadUnsubscribe(token);
      const siteUrl = marketingBaseUrlFor(req);
      res
        .status(200)
        .type('html')
        .send(`<!doctype html>
<html lang="en">
<head>
  <meta charset="utf-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1" />
  <title>Unsubscribed — Whisoo</title>
  <link rel="icon" href="/icons/whisoo.svg" type="image/svg+xml" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,700..800&family=IBM+Plex+Mono:wght@500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400..500;1,6..72,400..500&family=Onest:wght@400;500;600;700&display=swap" rel="stylesheet" />
</head>
<body style="margin:0;min-height:100vh;display:grid;place-items:center;padding:24px;background:#0C0B0A;color:#F4EFE4;font-family:'Onest',-apple-system,BlinkMacSystemFont,'Segoe UI',sans-serif">
  <main style="max-width:440px;width:100%;padding:28px;background:#161412;border:1px solid rgba(244,239,228,0.16);border-radius:10px">
    <div style="display:flex;align-items:center;gap:10px;margin:0 0 14px">
      <img src="/icons/whisoo-mark.svg" alt="" width="30" height="19" style="display:block" />
      <span style="font-family:'IBM Plex Mono',monospace;font-size:11px;letter-spacing:0.16em;text-transform:uppercase;color:#E6A83A;font-weight:700">WHISOO</span>
    </div>
    <h1 style="margin:0 0 10px;font-family:'Bricolage Grotesque',sans-serif;font-weight:800;font-size:26px;line-height:1.12;letter-spacing:-0.02em">${lead ? 'You’re unsubscribed' : 'Unsubscribe link not found'}</h1>
    <p style="margin:0 0 18px;font-size:15px;line-height:1.55;color:#9B9286">${
      lead
        ? 'You won’t receive any follow-up or marketing emails from Whisoo. Any pass you already have still works normally.'
        : 'This unsubscribe link has already been processed or is invalid.'
    }</p>
    <a href="${siteUrl}" style="display:inline-block;padding:11px 18px;background:#E6A83A;color:#0C0B0A;font-weight:700;text-decoration:none;border-radius:6px;font-size:14px">Back to Whisoo</a>
    <p style="margin:18px 0 0;font-family:'Newsreader',Georgia,serif;font-style:italic;font-size:13.5px;color:#756D63">One table. Every mind in the room.</p>
  </main>
</body>
</html>`);
    }),
  );

  api.get(
    '/billing/claim',
    wrap(async (req, res) => {
      const ip = clientIpFromReq(req);
      if (isCodeGuessBlocked(ip)) {
        res.status(429).json({ ok: false, error: 'Too many requests. Please wait a few minutes.' });
        return;
      }
      const orderId = String(req.query.order || '').trim().slice(0, 120);
      if (!orderId) {
        res.status(400).json({ ok: false, error: 'Missing order ID.' });
        return;
      }
      const order = await data.getBillingOrder(orderId);
      if (!order) {
        recordCodeMiss(ip);
        res.status(404).json({ ok: false, error: 'Order not ready yet. Refresh in a few seconds or check your email.' });
        return;
      }
      clearCodeMisses(ip);
      const keys = [];
      for (const id of order.keyIds || []) {
        const k = await data.getKey(id);
        if (k) {
          keys.push({
            id: k.id,
            label: k.label,
            used: !!k.usedAt,
            reusable: !!k.reusable,
            useCount: k.useCount || 0,
            revoked: !!k.revokedAt,
            maxPlayers: k.maxPlayers || null,
            sessionHours: k.sessionHours || null,
            expiresAt: k.expiresAt || null,
          });
        }
      }
      res.json({ ok: true, orderId: order.orderId, planName: order.planName, keys });
    }),
  );

  // ---- Admin API ---------------------------------------------------------------
  // Hide all admin API routes on the public marketing apex domain (whisoo.com).
  api.use('/admin', (req, res, next) => {
    if (isMarketingApex(req)) {
      res.status(404).json({ ok: false, error: 'Not found.' });
      return;
    }
    next();
  });

  api.post(
    '/admin/login',
    wrap(async (req, res) => {
      const key = String(req.body?.key ?? '');
      if (!key || !safeEqual(key, adminKey)) {
        res.status(401).json({ ok: false, error: 'Wrong admin key.' });
        return;
      }
      const token = await data.createAdminSession();
      setAuthCookie(req, res, 'dp_admin', token, ADMIN_COOKIE_MS);
      res.json({ ok: true });
    }),
  );

  api.post(
    '/admin/logout',
    wrap(async (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      if (cookies.dp_admin) await data.deleteAdminSession(cookies.dp_admin);
      clearAuthCookie(req, res, 'dp_admin');
      res.json({ ok: true });
    }),
  );

  api.get(
    '/admin/session',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      res.json({ ok: true, authenticated: !!admin });
    }),
  );

  // Opens a test-bench room's host dashboard in a new tab. This is a real GET
  // (used by an <a target="_blank"> button) so browsers never treat it as a
  // pop-up: it sets the host cookie and redirects straight to /host.
  api.get(
    '/admin/test-host',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res
          .status(401)
          .type('html')
          .send('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#0a0c11;color:#f3f5f9;font:600 16px system-ui;display:grid;place-items:center;min-height:100vh"><div style="text-align:center"><p>Admin login required.</p><p><a style="color:#9a8cff" href="/admin#test-bench">Back to the admin test bench</a></p></div></body>');
        return;
      }
      const session = await getSessionCached(String(req.query.sessionId || ''));
      if (!session || !session.sandbox || session.status !== 'open') {
        res
          .status(404)
          .type('html')
          .send('<!doctype html><meta charset="utf-8"><body style="margin:0;background:#0a0c11;color:#f3f5f9;font:600 16px system-ui;display:grid;place-items:center;min-height:100vh"><div style="text-align:center"><p>Test room not found or already closed.</p><p><a style="color:#9a8cff" href="/admin#test-bench">Back to the admin test bench</a></p></div></body>');
        return;
      }
      setAuthCookie(req, res, 'dp_host', session.hostToken, HOST_COOKIE_MS);
      res.redirect(302, '/host');
    }),
  );

  api.get(
    '/admin/overview',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res.status(401).json({ ok: false, error: 'Admin login required.' });
        return;
      }
      res.json({ ok: true, ...(await buildAdminOverview()) });
    }),
  );

  api.get(
    '/admin/leads.csv',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res.status(401).json({ ok: false, error: 'Admin login required.' });
        return;
      }
      const [keys, rawLeads] = await Promise.all([data.listKeys(), data.listLeads()]);
      const keyById = new Map(keys.map((k) => [k.id, k]));
      const rows = rawLeads.map((l) => ({ ...l, status: leadStatus(l, keyById.get(l.keyId)) }));
      const csv = leadsToCsv(rows);
      res.setHeader('Content-Type', 'text/csv; charset=utf-8');
      res.setHeader('Content-Disposition', 'attachment; filename="whisoo-leads.csv"');
      res.setHeader('Cache-Control', 'no-store');
      res.send(csv);
    }),
  );

  api.post(
    '/admin/campaigns/preview',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res.status(401).json({ ok: false, error: 'Admin login required.' });
        return;
      }
      const templateId = String(req.body?.templateId || 'new-game');
      const vars = req.body?.vars && typeof req.body.vars === 'object' ? req.body.vars : {};
      const hostBaseUrl = hostBaseUrlFor(req);
      const marketingUrl = marketingBaseUrlFor(req);
      const rendered = renderTemplate({
        templateId,
        vars,
        unsubUrl: `${hostBaseUrl}/api/leads/unsubscribe?token=preview`,
        hostBaseUrl,
        marketingUrl,
        gameCount: listGameMetas().length,
      });
      res.json({ ok: true, subject: rendered.subject, html: rendered.html, text: rendered.text });
    }),
  );

  api.post(
    '/admin/campaigns/send',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res.status(401).json({ ok: false, error: 'Admin login required.' });
        return;
      }
      const templateId = String(req.body?.templateId || 'new-game');
      const vars = req.body?.vars && typeof req.body.vars === 'object' ? req.body.vars : {};
      const segment = String(req.body?.segment || 'test');
      if (isStagingEnv && segment !== 'test') {
        res.status(403).json({
          ok: false,
          error: 'Bulk email campaigns are disabled on staging. Switch recipient segment to "Test email" only.',
        });
        return;
      }
      if (!isEmailCampaignsEnabled(env)) {
        res.status(403).json({
          ok: false,
          error:
            'Email campaigns are currently paused (EMAIL_CAMPAIGNS_ENABLED is off). Set EMAIL_CAMPAIGNS_ENABLED=true and a warmed CAMPAIGN_EMAIL_FROM once your sending mailboxes are ready.',
        });
        return;
      }
      const testEmail = String(req.body?.testEmail || '').trim();
      const [leads, orders] = await Promise.all([data.listLeads(), data.listBillingOrders()]);
      const result = await sendCampaign({
        templateId,
        vars,
        segment,
        testEmail,
        leads,
        orders,
        hostBaseUrl: hostBaseUrlFor(req),
        marketingUrl: marketingBaseUrlFor(req),
        gameCount: listGameMetas().length,
        env,
        fetchImpl,
      });
      if (!result.record) {
        res.status(400).json({ ok: false, error: result.error || 'Could not send campaign.' });
        return;
      }
      await data.saveCampaign(result.record);
      if (result.sent > 0) await data.recordDailyEmailSend('campaign', result.sent);
      log(`[campaigns] ${result.record.templateId} → ${result.record.segment}: ${result.sent}/${result.total} sent`);
      res.status(result.ok ? 200 : 502).json({
        ok: result.ok,
        sent: result.sent,
        failed: result.failed,
        total: result.total,
        errors: result.errors,
        record: result.record,
        error: result.ok ? undefined : result.errors?.[0] || 'Partial or failed delivery.',
      });
    }),
  );

  api.post(
    '/admin/campaigns/sync-audience',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res.status(401).json({ ok: false, error: 'Admin login required.' });
        return;
      }
      const rCfg = resendConfig(env);
      if (!rCfg.audienceConfigured) {
        res.status(400).json({
          ok: false,
          error: 'Set RESEND_API_KEY and RESEND_AUDIENCE_ID in your server env to sync Resend Contacts.',
        });
        return;
      }
      const [leads, orders] = await Promise.all([data.listLeads(), data.listBillingOrders()]);
      const contacts = new Map();
      for (const o of orders) {
        const em = String(o?.buyerEmail || '').trim().toLowerCase();
        if (em) contacts.set(em, { email: em, unsubscribed: false });
      }
      for (const l of leads) {
        if (!l?.email) continue;
        const em = String(l.email).trim().toLowerCase();
        if (l.unsubscribedAt) contacts.set(em, { email: em, unsubscribed: true });
        else if (l.marketingOptIn) contacts.set(em, { email: em, unsubscribed: false });
      }
      let synced = 0;
      let failed = 0;
      for (const c of contacts.values()) {
        const r = await syncResendContact({ email: c.email, unsubscribed: c.unsubscribed, env, fetchImpl });
        if (r.synced) synced += 1;
        else failed += 1;
      }
      res.json({ ok: failed === 0, synced, failed, total: contacts.size });
    }),
  );

  api.post(
    '/admin/action',
    wrap(async (req, res) => {
      const admin = await authAdmin(req);
      if (!admin) {
        res.status(401).json({ ok: false, error: 'Admin login required.' });
        return;
      }
      const action = req.body || {};
      const type = action.type;

      if (type === 'createKeys') {
        const count = Math.min(20, Math.max(1, Math.trunc(Number(action.count) || 1)));
        const label = String(action.label || '').slice(0, 60);
        const tier = String(action.tier || 'standard').slice(0, 24);
        const maxPlayers = action.maxPlayers ? Math.trunc(Number(action.maxPlayers)) : null;
        const sessionHours = action.sessionHours ? Number(action.sessionHours) : null;
        const validDays = action.validDays ? Number(action.validDays) : null;
        const reusable = !!action.reusable;
        const expiresAt = validDays && validDays > 0 ? Date.now() + Math.round(validDays * 24 * 3600 * 1000) : null;
        const created = [];
        for (let i = 0; i < count; i++) {
          created.push(
            await data.createKey({
              label,
              createdBy: 'admin:' + admin.token.slice(0, 6),
              tier,
              maxPlayers: Number.isFinite(maxPlayers) && maxPlayers > 0 ? maxPlayers : null,
              sessionHours: Number.isFinite(sessionHours) && sessionHours > 0 ? sessionHours : null,
              expiresAt,
              reusable,
            }),
          );
        }
        res.json({ ok: true, keys: created });
        return;
      }

      if (type === 'extendLeadKey') {
        const canonical = String(action.canonicalEmail || '').trim().toLowerCase();
        const days = Math.min(90, Math.max(1, Math.trunc(Number(action.days) || 7)));
        const lead = canonical ? await data.getLead(canonical) : null;
        if (!lead || !lead.keyId) {
          res.status(404).json({ ok: false, error: 'Lead or associated host key not found.' });
          return;
        }
        const key = await data.getKey(lead.keyId);
        if (!key || key.revokedAt || (!key.reusable && key.usedAt)) {
          res.status(409).json({ ok: false, error: 'This lead’s key has already been used or revoked.' });
          return;
        }
        const baseTs = Math.max(Date.now(), Number((key.trialVersion >= 2 ? key.trialEndsAt : key.expiresAt) || 0));
        const nextExp = baseTs + days * 24 * 60 * 60 * 1000;
        if (key.trialVersion >= 2) {
          key.trialEndsAt = nextExp;
        } else {
          key.expiresAt = nextExp;
        }
        await data.saveKey(key);
        lead.keyExpiresAt = nextExp;
        lead.expiryReminderSentAt = null;
        await data.saveLead(lead);
        log(`[admin] Extended key ${key.id} for ${lead.email} by +${days}d`);
        res.json({ ok: true, keyId: key.id, expiresAt: nextExp });
        return;
      }

      if (type === 'sendVipKey') {
        const canonical = String(action.canonicalEmail || '').trim().toLowerCase();
        const lead = canonical ? await data.getLead(canonical) : null;
        if (!lead || !lead.email) {
          res.status(404).json({ ok: false, error: 'Lead not found.' });
          return;
        }
        const expiresAt = Date.now() + 90 * 24 * 60 * 60 * 1000;
        const vipKey = await data.createKey({
          label: `VIP Host Pass (${lead.organization || lead.email})`,
          createdBy: 'admin:' + admin.token.slice(0, 6),
          tier: 'party',
          maxPlayers: 40,
          sessionHours: 24,
          expiresAt,
          buyerEmail: lead.email,
        });
        const mail = await sendPassEmail({
          to: lead.email,
          plan: { name: 'VIP Host Pass (40 Players)', maxPlayers: 40, sessionHours: 24, keyValidDays: 90 },
          keys: [vipKey],
          orderId: `VIP-${vipKey.id.slice(0, 8).toUpperCase()}`,
          hostBaseUrl: hostBaseUrlFor(req),
          marketingUrl: marketingBaseUrlFor(req),
          gameCount: listGameMetas().length,
          env,
          fetchImpl,
        });
        if (mail.sent) await data.recordDailyEmailSend('transactional', 1);
        log(`[admin] Minted VIP 40p key ${vipKey.id} for ${lead.email} (emailed: ${!!mail.sent})`);
        res.json({ ok: true, key: vipKey, emailed: !!mail.sent });
        return;
      }

      if (type === 'revokeKey') {
        const key = await data.getKey(normalizeUuid(action.keyId));
        if (!key) {
          res.status(404).json({ ok: false, error: 'Key not found.' });
          return;
        }
        key.revokedAt = key.revokedAt || Date.now();
        await data.saveKey(key);
        res.json({ ok: true });
        return;
      }

      if (type === 'setSettings') {
        const n = Number(action.defaultStartingPoints);
        if (!Number.isFinite(n) || n < 0 || n > MAX_STARTING_POINTS) {
          res.status(400).json({ ok: false, error: `Default starting points must be between 0 and ${MAX_STARTING_POINTS}.` });
          return;
        }
        const settings = await data.saveSettings({ defaultStartingPoints: Math.trunc(n) });
        res.json({ ok: true, settings });
        return;
      }

      if (type === 'setUserPoints') {
        const user = await getUserCached(String(action.userId || ''));
        if (!user) {
          res.status(404).json({ ok: false, error: 'User not found.' });
          return;
        }
        const pts = Number(action.points);
        if (!Number.isFinite(pts) || Math.abs(pts) > 1e9) {
          res.status(400).json({ ok: false, error: 'Points must be a finite number.' });
          return;
        }
        user.points = Math.trunc(pts);
        await saveUserCached(user);
        // If they're in an open session, the admin edit applies to tonight's
        // game-night score as well as their all-time profile total.
        if (user.sessionId) {
          const sess = await getSessionCached(user.sessionId);
          if (sess && sess.status === 'open') {
            if (!sess.scores || typeof sess.scores !== 'object') sess.scores = {};
            sess.scores[user.id] = Math.trunc(pts);
            await saveSessionCached(sess);
            invalidateCtx(sess.id);
          }
        }
        invalidateLeaderboard();
        await broadcastUserSession(user);
        res.json({ ok: true, user: publicUser(user) });
        return;
      }

      if (type === 'deleteUser') {
        const user = await getUserCached(String(action.userId || ''));
        if (!user) {
          res.status(404).json({ ok: false, error: 'User not found.' });
          return;
        }
        if (user.sessionId) {
          const session = await getSessionCached(user.sessionId);
          if (session) {
            if (session.gameCode) {
              const room = await getLiveRoom(session.gameCode);
              if (room && room.players.has(user.id) && room.phase !== 'ended') {
                res.status(409).json({ ok: false, error: 'Cannot delete a player during an active game.' });
                return;
              }
            }
            session.members = (session.members || []).filter((id) => id !== user.id);
            if (session.scores) delete session.scores[user.id];
            if (session.winningPhrases) delete session.winningPhrases[user.id];
            await saveSessionCached(session);
            invalidateCtx(session.id);
            io.to(`user:${user.id}`).emit('session:kicked', { message: 'Your player profile was removed by the admin.' });
            io.in(`user:${user.id}`).socketsLeave(`user:${user.id}`);
            await broadcastSession(session);
          }
        }
        await data.deleteUser(user);
        dropUserCache(user.id);
        res.json({ ok: true });
        return;
      }

      // ---- Admin test bench: sandbox game-night rooms with auto-playing bots ----
      if (type === 'testSession') {
        const gameId = String(action.gameId || 'remove-one');
        const mod = getGame(gameId);
        if (!mod) {
          res.status(400).json({ ok: false, error: 'Unknown game.' });
          return;
        }
        if (!getBot(gameId)) {
          res.status(400).json({ ok: false, error: `${mod.meta.title} does not have a bot brain yet (public/games/${gameId}/bot.js).` });
          return;
        }
        const bots = Math.trunc(Number(action.bots));
        if (!Number.isInteger(bots) || bots < mod.meta.minPlayers || (mod.meta.maxPlayers != null && bots > mod.meta.maxPlayers)) {
          const range = mod.meta.maxPlayers == null ? `at least ${mod.meta.minPlayers}` : `between ${mod.meta.minPlayers} and ${mod.meta.maxPlayers}`;
          res.status(400).json({ ok: false, error: `Bot count must be ${range} for ${mod.meta.title}.` });
          return;
        }
        const botSpeed = action.botSpeed === 'fast' ? 'fast' : 'normal';
        const settings = await data.getSettings();
        const session = await data.createSession({
          hostName: 'Admin test bench',
          name: `${mod.meta.title} · test room`,
          startingPoints: settings.defaultStartingPoints,
          creationKeyId: null,
          sandbox: true,
          botSpeed,
        });
        session.defaultGameId = gameId;
        if (!session.winningPhrases || typeof session.winningPhrases !== 'object') session.winningPhrases = {};
        for (let bi = 0; bi < bots; bi++) {
          const nm = TEST_BOT_NAMES[bi] || String(bi + 1);
          const bot = await data.createUser({
            name: `Bot ${nm}`,
            points: session.startingPoints,
            bot: true,
            avatar: AVATARS[bi % AVATARS.length].id,
          });
          bot.sessionId = session.id;
          await saveUserCached(bot);
          session.members.push(bot.id);
          ensureSessionScore(session, bot.id);
          session.winningPhrases[bot.id] = TEST_BOT_PHRASES[bi % TEST_BOT_PHRASES.length];
        }
        await saveSessionCached(session);
        // Let this browser open /host as the test room's host right away.
        setAuthCookie(req, res, 'dp_host', session.hostToken, HOST_COOKIE_MS);
        log(`[test bench] ${mod.meta.title} test room ${session.code} created with ${bots} bots (${botSpeed})`);
        res.json({
          ok: true,
          session: { id: session.id, code: session.code, tvToken: session.tvToken, name: session.name, gameId, gameTitle: mod.meta.title, bots, botSpeed },
          links: { host: '/host', tv: `/tv?code=${session.code}&token=${session.tvToken}`, play: `/play?session=${session.code}` },
        });
        return;
      }

      if (type === 'testStart') {
        const session = await getSessionCached(String(action.sessionId || ''));
        if (!session) {
          res.status(404).json({ ok: false, error: 'Session not found.' });
          return;
        }
        if (!session.sandbox) {
          res.status(400).json({ ok: false, error: 'Not a test room.' });
          return;
        }
        if (session.gameCode) {
          const old = await getLiveRoom(session.gameCode);
          if (old && !old.gameState?.ended) {
            res.status(409).json({ ok: false, error: 'The test game is still running. Wait for it to end or force it from the host dashboard.' });
            return;
          }
          if (old) await deleteRoom(old);
          session.gameCode = null;
          await saveSessionCached(session);
        }
        const started = await startGameOnSession(session, String(action.gameId || session.defaultGameId || 'remove-one'));
        if (!started.ok) {
          res.status(400).json({ ok: false, error: started.error });
          return;
        }
        await afterRoomMutation(started.room);
        res.json({ ok: true, code: started.room.code });
        return;
      }

      if (type === 'testNextRound') {
        const session = await getSessionCached(String(action.sessionId || ''));
        if (!session) {
          res.status(404).json({ ok: false, error: 'Session not found.' });
          return;
        }
        if (!session.sandbox) {
          res.status(400).json({ ok: false, error: 'Not a test room.' });
          return;
        }
        const room = session.gameCode ? await getLiveRoom(session.gameCode) : null;
        if (!room) {
          res.status(400).json({ ok: false, error: 'No game is running in this test room.' });
          return;
        }
        if (room.gameState?.ended) {
          res.status(400).json({ ok: false, error: 'The game has ended — start a new one.' });
          return;
        }
        const mod = getGame(room.gameId);
        const beforeRound = room.gameState?.round ?? 0;
        const outcome = await withSessionLock(session.id, async () => {
          const sess = (await getSessionCached(session.id)) || session;
          const live = sess.gameCode ? await getLiveRoom(sess.gameCode) : null;
          if (!live) return { ok: false, error: 'No game is running in this test room.' };
          const result = await mod.handleHostAction(live.gameState, { type: 'startRound' }, Date.now(), actionCtx);
          if (!result.ok) return result;
          recordHostAction(live, `started Round ${live.gameState?.round || beforeRound + 1}`, 'round');
          await afterRoomMutation(live, sess);
          return { ok: true, round: live.gameState.round };
        });
        if (!outcome.ok) {
          res.status(400).json(outcome);
          return;
        }
        res.json(outcome);
        return;
      }

      if (type === 'testHostCookie') {
        const session = await getSessionCached(String(action.sessionId || ''));
        if (!session || !session.sandbox || session.status !== 'open') {
          res.status(404).json({ ok: false, error: 'Test room not found.' });
          return;
        }
        setAuthCookie(req, res, 'dp_host', session.hostToken, HOST_COOKIE_MS);
        res.json({ ok: true });
        return;
      }

      if (type === 'getLog') {
        const session = await getSessionCached(String(action.sessionId || ''));
        if (!session) {
          res.status(404).json({ ok: false, error: 'Session not found.' });
          return;
        }
        res.json({ ok: true, ...(await buildSessionLogs(session)) });
        return;
      }

      if (type === 'setHostLog') {
        const session = await getSessionCached(String(action.sessionId || ''));
        if (!session) {
          res.status(404).json({ ok: false, error: 'Session not found.' });
          return;
        }
        if (session.status !== 'open') {
          res.status(400).json({ ok: false, error: 'Only open sessions can share the action log with the host.' });
          return;
        }
        session.hostLog = !!action.enabled;
        await saveSessionCached(session);
        await broadcastSession(session);
        res.json({ ok: true, hostLog: session.hostLog });
        return;
      }

      if (type === 'closeSession' || type === 'deleteSession') {
        const session = await getSessionCached(String(action.sessionId || ''));
        if (!session) {
          res.status(404).json({ ok: false, error: 'Session not found.' });
          return;
        }
        await closeSessionInternal(session, {
          deleteRecord: type === 'deleteSession',
          reason: type === 'deleteSession' ? 'This session was deleted by the admin.' : 'This session was closed by the admin.',
        });
        res.json({ ok: true });
        return;
      }

      res.status(400).json({ ok: false, error: 'Unknown admin action.' });
    }),
  );

  async function broadcastUserSession(user) {
    if (!user?.sessionId) return;
    const session = await getSessionCached(user.sessionId);
    if (session && session.status === 'open') await broadcastSession(session);
  }

  app.use(`${basePath}/api`, api);
  app.use(`${basePath}/api`, (err, req, res, next) => {
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      res.status(400).json({ ok: false, error: 'Invalid JSON body.' });
      return;
    }
    next(err);
  });

  // -------------------------------------------------------------------------
  // Static hosting (local mode). On Vercel the CDN serves public/.
  // -------------------------------------------------------------------------

  if (serveStatic) {
    const sendNoCacheHtml = (res, file) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.setHeader('CDN-Cache-Control', 'no-store');
      res.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
      res.sendFile(path.join(PUBLIC_DIR, file));
    };
    for (const page of ['play', 'tv', 'host', 'privacy', 'terms', 'support']) {
      app.get(`/${page}`, (req, res) => sendNoCacheHtml(res, `${page}.html`));
    }
    app.get('/contact', (req, res) => sendNoCacheHtml(res, 'support.html'));
    // Zoom Marketplace Documentation URL (Adding, Using, and Removing Whisoo for Zoom)
    for (const zdoc of ['/docs/zoom', '/zoom-docs', '/zoom-guide']) {
      app.get(zdoc, (req, res) => sendNoCacheHtml(res, 'zoom-docs.html'));
    }
    // Phase 1 — Google Meet Add-on entry surfaces (Main Stage + Side Panel)
    app.get('/embed/meet/sidepanel', (req, res) => sendNoCacheHtml(res, 'embed/meet/sidepanel.html'));
    app.get('/embed/meet/mainstage', (req, res) => sendNoCacheHtml(res, 'embed/meet/mainstage.html'));
    // Phase 2 — Zoom App Home URL (decrypts optional x-zoom-app-context header safely)
    app.get('/embed/zoom', (req, res) => {
      res.setHeader('Cache-Control', 'no-cache, must-revalidate');
      res.setHeader('CDN-Cache-Control', 'no-store');
      res.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
      const filePath = path.join(PUBLIC_DIR, 'embed/zoom/app.html');
      const rawCtx = String(req.headers['x-zoom-app-context'] || '').trim();
      const zoomSecret = String(env.ZOOM_CLIENT_SECRET || '').trim();
      if (rawCtx && zoomSecret) {
        const decrypted = decryptZoomAppContext(rawCtx, zoomSecret);
        if (decrypted) {
          try {
            const safeMeta = Buffer.from(
              JSON.stringify({
                mid: String(decrypted.mid || '').slice(0, 256),
                typ: String(decrypted.typ || '').slice(0, 40),
                ts: Number(decrypted.ts) || 0,
              }),
              'utf8',
            ).toString('base64');
            const html = fs
              .readFileSync(filePath, 'utf8')
              .replace('</head>', `  <meta name="whisoo-zoom-ctx" content="${safeMeta}" />\n  </head>`);
            res.type('html').send(html);
            return;
          } catch {}
        }
      }
      res.sendFile(filePath);
    });
    // Optional Zoom Marketplace domain verification file (set ZOOM_VERIFY_TOKEN in env)
    app.get('/zoomverify/verifyzoom.html', (req, res) => {
      const tok = String(env.ZOOM_VERIFY_TOKEN || '').trim();
      if (!tok) {
        res.status(404).end();
        return;
      }
      res.type('text/plain').setHeader('Cache-Control', 'no-store').send(tok);
    });
    // Never expose /admin.html via express.static; only serve admin console at
    // ADMIN_PATH (default /admin locally) and never on the marketing apex domain.
    app.get('/admin.html', (_req, res) => {
      res.status(404).setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(PUBLIC_DIR, '404.html'));
    });
    app.get(adminPath, (req, res) => {
      if (isMarketingApex(req)) {
        res.status(404).setHeader('Cache-Control', 'no-store');
        res.sendFile(path.join(PUBLIC_DIR, '404.html'));
        return;
      }
      res.setHeader('Cache-Control', 'no-store');
      res.setHeader('X-Robots-Tag', 'noindex, nofollow');
      res.sendFile(path.join(PUBLIC_DIR, 'admin.html'));
    });
    app.get('/join', (req, res) => {
      const qs = req.url.includes('?') ? req.url.slice(req.url.indexOf('?')) : '';
      res.redirect(302, `/play${qs}`);
    });
    app.get('/robots.txt', (req, res) => {
      const host = String(req.hostname || '').toLowerCase();
      res.type('text/plain; charset=utf-8');
      res.set('Cache-Control', 'public, max-age=3600');
      if (isStagingEnv || /^(staging|play-staging)\./i.test(host)) {
        res.send('User-agent: *\nDisallow: /\n');
        return;
      }
      res.send(
        [
          'User-agent: *',
          'Allow: /',
          'Disallow: /api/',
          'Disallow: /admin',
          'Disallow: /embed/',
          'Sitemap: https://whisoo.com/sitemap.xml',
          '',
        ].join('\n'),
      );
    });
    app.get('/marketing', (req, res) => sendNoCacheHtml(res, 'marketing.html'));
    app.get('/pricing', (req, res) => sendNoCacheHtml(res, 'pricing.html'));
    app.get('/games', (req, res) => sendNoCacheHtml(res, 'games/index.html'));
    app.get('/', (req, res) => {
      // play.whisoo.com goes straight to /host (with Buy Passes & Join links);
      // whisoo.com (and localhost) serve the conversion marketing landing page.
      const host = String(req.hostname || '').toLowerCase();
      if (/^play\./i.test(host)) {
        res.redirect(302, '/host');
        return;
      }
      sendNoCacheHtml(res, 'marketing.html');
    });
    // Static SEO guide pages use clean URLs (matching Vercel's cleanUrls).
    // /games/<slug> can share a name with a game asset directory (public/games/<id>/),
    // so resolve the .html guide file first and fall through to static assets otherwise.
    for (const seoRoute of [/^\/(?:vs|for|lineups)\/[a-z0-9-]+$/, /^\/games\/[a-z0-9-]+$/]) {
      app.get(seoRoute, (req, res, next) => {
        const rel = `${req.path.slice(1)}.html`;
        if (fs.existsSync(path.join(PUBLIC_DIR, rel))) {
          sendNoCacheHtml(res, rel);
          return;
        }
        next();
      });
    }
    app.use(
      express.static(PUBLIC_DIR, {
        etag: true,
        index: false,
        setHeaders(res, filePath) {
          // Always revalidate HTML, JS, CSS, SVG, manifest, llms.txt & sitemap.xml with ETag so Cloudflare
          // and browsers pick up new deploys immediately instead of serving stale 4h edge cache.
          if (/\.(html|js|css|svg|webmanifest|png|txt|xml)$/i.test(filePath)) {
            res.setHeader('Cache-Control', 'no-cache, must-revalidate');
            res.setHeader('CDN-Cache-Control', 'no-store');
            res.setHeader('Cloudflare-CDN-Cache-Control', 'no-store');
          }
        },
      }),
    );

    // Custom 404 handler (JSON for /api/*, custom studio 404 page for browsers).
    app.use((req, res) => {
      if (req.path.startsWith(`${basePath}/api/`) || req.path === `${basePath}/api`) {
        res.status(404).json({ ok: false, error: 'Not found.' });
        return;
      }
      res.status(404).setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(PUBLIC_DIR, '404.html'));
    });

    // Custom 500 error handler (JSON for /api/*, custom studio 500 page for browsers).
    app.use((err, req, res, _next) => {
      logErr('[http]', err);
      if (res.headersSent) return;
      if (req.path.startsWith(`${basePath}/api/`) || req.path === `${basePath}/api`) {
        res.status(err?.status || 500).json({ ok: false, error: err?.expose ? err.message : 'Something went wrong.' });
        return;
      }
      res.status(500).setHeader('Cache-Control', 'no-store');
      res.sendFile(path.join(PUBLIC_DIR, '500.html'));
    });
  }

  // -------------------------------------------------------------------------
  // Socket.IO: players, hosts, TVs
  // -------------------------------------------------------------------------

  async function resolvePlayerSocket(socket) {
    const ud = socket.data.user;
    if (!ud) return null;
    let user = ud.userId ? await getUserCached(ud.userId) : null;
    if (!user) {
      user = await data.getUserByToken(ud.token);
      if (user) {
        rememberUser(user);
        ud.userId = user.id;
      }
    }
    if (!user || !user.sessionId) return null;
    const session = await getSessionCached(user.sessionId);
    if (!session || session.status !== 'open') return null;
    return { user, session };
  }

  io.on('connection', async (socket) => {
    try {
      const role = socket.handshake.auth?.role || 'player';
      const cookies = parseCookies(socket.handshake.headers.cookie);

      // ---------- HOST DASHBOARD ----------
      if (role === 'host') {
        const token = cookies.dp_host || String(socket.handshake.auth?.token || '').trim();
        const session = await data.getSessionByHostToken(token);
        if (!session) {
          socket.emit('host:no_session');
          return;
        }
        rememberSession(session);
        socket.data.host = { token, sessionId: session.id };
        socket.join(`host:${session.id}`);
        await sendHostState(socket, session);

        socket.on('host:sync', async (cb) => {
          const ack = typeof cb === 'function' ? cb : () => {};
          try {
            const sid = socket.data.host?.sessionId || null;
            const fresh = (sid ? await getSessionCached(sid) : null) || (await data.getSessionByHostToken(token));
            if (!fresh || fresh.status !== 'open' || fresh.hostToken !== token) {
              socket.emit('host:no_session');
              ack(fail('This session is no longer open.'));
              return;
            }
            rememberSession(fresh);
            await sendHostState(socket, fresh);
            ack(ok());
          } catch (err) {
            logErr('[host:sync]', err);
            ack(fail('Could not refresh host state.'));
          }
        });

        socket.on('host:action', async (action, cb) => {
          const ack = typeof cb === 'function' ? cb : () => {};
          try {
            const sid = socket.data.host?.sessionId || null;
            let fresh = sid ? await getSessionCached(sid) : null;
            if (!fresh || fresh.hostToken !== token) {
              fresh = await data.getSessionByHostToken(token);
              if (fresh) {
                rememberSession(fresh);
                if (socket.data.host) socket.data.host.sessionId = fresh.id;
              }
            }
            if (!fresh) {
              ack(fail('This session is no longer open.'));
              return;
            }
            const result = await withSessionLock(fresh.id, async () => {
              const liveSession = (await getSessionCached(fresh.id)) || fresh;
              if (liveSession.hostToken !== token) return fail('This session is no longer open.');
              const res = await handleHostAction(socket, liveSession, action);
              if (!res.ok) return res;
              if (res.closed) return ok();
              const room = liveSession.gameCode ? await getLiveRoom(liveSession.gameCode) : null;
              if (room) await afterRoomMutation(room, liveSession);
              else await broadcastSession(liveSession);
              return ok();
            });
            ack(result);
          } catch (err) {
            logErr('[host:action]', err);
            ack(fail('Something went wrong with that host action.'));
          }
        });
        return;
      }

      // ---------- TV (public display, paired via secret tvToken or host approval) ----------
      if (role === 'tv') {
        socket.on('tv:attach', async (payload, cb) => {
          const ack = typeof cb === 'function' ? cb : () => {};
          try {
            const ip = clientIpFromSocket(socket);
            if (isCodeGuessBlocked(ip)) {
              ack({
                ok: false,
                rateLimited: true,
                error: 'Too many invalid session codes. Please wait a few minutes and try again.',
              });
              return;
            }
            const code = normalizeCode(payload?.code);
            const session = await data.getSessionByCode(code);
            if (!session) {
              recordCodeMiss(ip);
              ack({ ok: false, notFound: true, error: 'Session not found. Check the code on the host dashboard.' });
              return;
            }
            clearCodeMisses(ip);
            rememberSession(session);
            const expectedToken = ensureTvToken(session);
            if (!session.tvToken) {
              session.tvToken = expectedToken;
              await saveSessionCached(session);
            }
            const providedToken = String(payload?.token || '').trim();

            if (providedToken) {
              if (!safeEqual(providedToken, expectedToken)) {
                ack({
                  ok: false,
                  invalidToken: true,
                  error: 'TV pairing link expired or invalid. Open the latest TV link from the host dashboard or enter the code to request approval.',
                });
                return;
              }
              clearPendingTvPairForSocket(socket.id);
              if (socket.data.tvSessionId && socket.data.tvSessionId !== session.id) {
                socket.leave(`tv:${socket.data.tvSessionId}`);
              }
              socket.data.tvSessionId = session.id;
              socket.data.tvToken = expectedToken;
              socket.join(`tv:${session.id}`);
              const ctx = await loadCtx(session);
              socket.emit('tv:state', stampState(tvPayloadFrom(ctx), syncMeta()));
              ack({ ok: true, paired: true, session: { code: session.code, name: session.name } });
              await notifyHostState(session);
              return;
            }

            // No token provided: create a host-approval pairing request instead
            // of exposing the session to anyone holding only the 4-letter code.
            for (const existing of pendingTvPairs.values()) {
              if (existing.socketId === socket.id && existing.sessionId === session.id) {
                ack({ ok: false, pending: true, requestId: existing.id, pairCode: existing.pairCode, code: session.code });
                return;
              }
            }
            clearPendingTvPairForSocket(socket.id);
            const existingForSession = listPendingTvPairs(session.id);
            if (existingForSession.length >= MAX_PENDING_TV_PAIRS) {
              ack({ ok: false, error: 'Too many TVs are waiting for approval on this session. Ask the host to check the dashboard.' });
              return;
            }
            const requestId = crypto.randomUUID();
            const pairCode = String(crypto.randomInt(1000, 10000));
            const timer = setTimeout(async () => {
              const expired = removePendingTvPair(requestId);
              if (!expired) return;
              io.to(expired.socketId).emit('tv:pair_denied', {
                message: 'TV pairing request timed out. Try again or use the TV link from the host dashboard.',
              });
              const s = await getSessionCached(expired.sessionId);
              if (s) await notifyHostState(s);
            }, TV_PAIR_TTL_MS);
            if (typeof timer.unref === 'function') timer.unref();
            pendingTvPairs.set(requestId, {
              id: requestId,
              sessionId: session.id,
              socketId: socket.id,
              pairCode,
              createdAt: Date.now(),
              timer,
            });
            log(`[tv] pairing requested for session ${session.code} (pairCode ${pairCode})`);
            await notifyHostState(session);
            ack({ ok: false, pending: true, requestId, pairCode, code: session.code });
          } catch (err) {
            logErr('[tv:attach]', err);
            ack({ ok: false, error: 'Could not attach to that session.' });
          }
        });

        socket.on('tv:cancel_pair', async (cb) => {
          const ack = typeof cb === 'function' ? cb : () => {};
          try {
            const affected = clearPendingTvPairForSocket(socket.id);
            for (const sid of affected) {
              const s = await getSessionCached(sid);
              if (s) await notifyHostState(s);
            }
            ack(ok());
          } catch {
            ack(ok());
          }
        });

        socket.on('tv:sync', async (payload, cb) => {
          const ack = typeof cb === 'function' ? cb : () => {};
          try {
            const sid = socket.data.tvSessionId || null;
            let session = sid ? await getSessionCached(sid) : null;
            if ((!session || session.status !== 'open') && payload?.code) {
              session = await data.getSessionByCode(normalizeCode(payload.code));
            }
            if (!session || session.status !== 'open') {
              ack({ ok: false, notFound: true, error: 'Session is no longer open.' });
              return;
            }
            rememberSession(session);
            const expectedToken = ensureTvToken(session);
            const providedToken = String(payload?.token || socket.data.tvToken || '').trim();
            if (!providedToken || !safeEqual(providedToken, expectedToken)) {
              ack({ ok: false, invalidToken: true, error: 'TV is not paired to this session.' });
              return;
            }
            if (socket.data.tvSessionId !== session.id) {
              if (socket.data.tvSessionId) socket.leave(`tv:${socket.data.tvSessionId}`);
              socket.data.tvSessionId = session.id;
              socket.join(`tv:${session.id}`);
            }
            socket.data.tvToken = expectedToken;
            const ctx = await loadCtx(session);
            socket.emit('tv:state', stampState(tvPayloadFrom(ctx), syncMeta()));
            ack(ok());
          } catch (err) {
            logErr('[tv:sync]', err);
            ack(fail('Could not refresh TV state.'));
          }
        });

        socket.on('disconnect', async () => {
          const affected = clearPendingTvPairForSocket(socket.id);
          if (socket.data.tvSessionId) affected.add(socket.data.tvSessionId);
          for (const sid of affected) {
            const s = await getSessionCached(sid).catch(() => null);
            if (s && s.status === 'open') await notifyHostState(s).catch(() => {});
          }
        });
        return;
      }

      // ---------- PLAYER PHONE ----------
      const playerToken = cookies.dp_user || String(socket.handshake.auth?.token || '').trim();
      let user = await data.getUserByToken(playerToken);
      // Always verify against authoritative store on connect so a stale cache
      // can never wrongly clear user.sessionId and kick a newly joined player.
      let session = user?.sessionId ? await data.getSession(user.sessionId) : null;
      if (user && (!session || session.status !== 'open' || !(session.members || []).includes(user.id))) {
        user.sessionId = null;
        await saveUserCached(user).catch(() => {});
        session = null;
      }
      if (!user || !session) {
        socket.emit('player:no_session');
        return;
      }
      rememberUser(user);
      rememberSession(session);
      socket.data.user = { token: playerToken, userId: user.id };
      socket.join(`user:${user.id}`);
      await sendPlayerState(socket, session, user);

      socket.on('player:sync', async (cb) => {
        const ack = typeof cb === 'function' ? cb : () => {};
        try {
          const r = await resolvePlayerSocket(socket);
          if (!r) {
            socket.emit('player:no_session');
            ack(fail('Your session is no longer active.'));
            return;
          }
          await sendPlayerState(socket, r.session, r.user);
          ack(ok());
        } catch (err) {
          logErr('[player:sync]', err);
          ack(fail('Could not refresh player state.'));
        }
      });

      socket.on('game:draw', async (cb) => {
        const ack = typeof cb === 'function' ? cb : () => {};
        try {
          const r = await resolvePlayerSocket(socket);
          if (!r) {
            ack(fail('Your session is no longer active. Please rejoin.'));
            return;
          }
          const res = await withSessionLock(r.session.id, async () => {
            const sess = (await getSessionCached(r.session.id)) || r.session;
            if (!sess.gameCode) return fail('No game is running right now.');
            const room = await getLiveRoom(sess.gameCode);
            if (!room) return fail('No game is running right now.');
            if (room.phase !== 'dealing') return fail('Cards are not being drawn right now.');
            const player = room.players.get(r.user.id);
            if (!player) return fail('You are not playing in this game.');
            if (!player.drawn) {
              player.drawn = true;
              await afterRoomMutation(room, sess);
            }
            return ok();
          });
          ack(res);
        } catch (err) {
          logErr('[game:draw]', err);
          ack(fail('Could not draw the card. Try again.'));
        }
      });

      socket.on('game:action', async (action, cb) => {
        const ack = typeof cb === 'function' ? cb : () => {};
        try {
          const r = await resolvePlayerSocket(socket);
          if (!r) {
            ack(fail('Your session is no longer active. Please rejoin.'));
            return;
          }
          if (!r.session.gameCode) {
            ack(fail('No game is running right now.'));
            return;
          }
          const res = await withSessionLock(r.session.id, async () => {
            const sess = (await getSessionCached(r.session.id)) || r.session;
            if (!sess.gameCode) return fail('No game is running right now.');
            const room = await getLiveRoom(sess.gameCode);
            if (!room || room.phase !== 'playing' || !room.gameState || room.gameState.ended) {
              return fail('The game is not running.');
            }
            if (!room.players.has(r.user.id)) return fail('You are not playing in this game.');
            const mod = getGame(room.gameId);
            const actionNow = Date.now();
            const result = await mod.handleAction(room.gameState, r.user.id, action, actionNow, actionCtx);
            if (!result.ok) return result;
            recordPlayerAction(room, r.user.id, action, actionNow, mod, result);
            await afterRoomMutation(room, sess);
            return ok();
          });
          ack(res);
        } catch (err) {
          logErr('[game:action]', err);
          ack(fail('Something went wrong with that action.'));
        }
      });

      socket.on('player:set_winning_phrase', async (dataPayload, cb) => {
        const ack = typeof cb === 'function' ? cb : () => {};
        try {
          const r = await resolvePlayerSocket(socket);
          if (!r) {
            socket.emit('player:no_session');
            ack(fail('Your session is no longer active. Please rejoin.'));
            return;
          }
          const phrase = normalizeWinningPhrase(dataPayload?.winningPhrase ?? dataPayload);
          if (!phrase) {
            ack(fail('Enter your winning phrase — shown on the TV if you win!'));
            return;
          }
          const res = await withSessionLock(r.session.id, async () => {
            const sess = (await getSessionCached(r.session.id)) || r.session;
            if (sess.finalizedAt) return fail('The session has already ended.');
            if (sess.gameCode) {
              const room = await getLiveRoom(sess.gameCode);
              if (room && room.players.has(r.user.id) && room.phase !== 'ended') {
                return fail('You can update your winning phrase between games.');
              }
            }
            if (!sess.winningPhrases || typeof sess.winningPhrases !== 'object') sess.winningPhrases = {};
            sess.winningPhrases[r.user.id] = phrase;
            await saveSessionCached(sess);
            await broadcastSession(sess);
            return ok({ winningPhrase: phrase });
          });
          ack(res);
        } catch (err) {
          logErr('[player:set_winning_phrase]', err);
          ack(fail('Could not save your winning phrase. Try again.'));
        }
      });

      socket.on('player:set_avatar', async (dataPayload, cb) => {
        const ack = typeof cb === 'function' ? cb : () => {};
        try {
          const r = await resolvePlayerSocket(socket);
          if (!r) {
            socket.emit('player:no_session');
            ack(fail('Your session is no longer active. Please rejoin.'));
            return;
          }
          const avatar = normalizeAvatarId(dataPayload?.avatar ?? dataPayload);
          if (!avatar) {
            ack(fail('Please pick a valid avatar.'));
            return;
          }
          const res = await withSessionLock(r.session.id, async () => {
            const sess = (await getSessionCached(r.session.id)) || r.session;
            if (sess.finalizedAt) return fail('The session has already ended.');
            if (sess.gameCode) {
              const room = await getLiveRoom(sess.gameCode);
              if (room && room.players.has(r.user.id) && room.phase !== 'ended') {
                return fail('You can change your avatar between games.');
              }
            }
            const freshUser = (await getUserCached(r.user.id)) || r.user;
            freshUser.avatar = avatar;
            await saveUserCached(freshUser);
            invalidateCtx(sess.id);
            await broadcastSession(sess);
            return ok({ avatar });
          });
          ack(res);
        } catch (err) {
          logErr('[player:set_avatar]', err);
          ack(fail('Could not update your avatar. Try again.'));
        }
      });

      socket.on('session:leave', async (cb) => {
        const ack = typeof cb === 'function' ? cb : () => {};
        try {
          const r = await resolvePlayerSocket(socket);
          if (!r) {
            ack(ok());
            return;
          }
          const { user: freshUser, session: freshSession } = r;
          if (freshSession.gameCode) {
            const room = await getLiveRoom(freshSession.gameCode);
            if (room && room.players.has(freshUser.id) && room.phase !== 'ended') {
              ack(fail('You cannot leave while a game is in progress.'));
              return;
            }
          }
          if (freshSession.finalizedAt) {
            // Session is already finalized: preserve historical podium standings on TV,
            // and simply detach this player's cookie/profile so they can join a new room cleanly.
            freshUser.sessionId = null;
            await saveUserCached(freshUser);
            socket.emit('player:no_session');
            io.in(`user:${freshUser.id}`).socketsLeave(`user:${freshUser.id}`);
            ack(ok());
            return;
          }
          freshSession.members = (freshSession.members || []).filter((id) => id !== freshUser.id);
          if (freshSession.scores) delete freshSession.scores[freshUser.id];
          if (freshSession.winningPhrases) delete freshSession.winningPhrases[freshUser.id];
          if (freshSession.tournament?.status === 'active') removePlayerFromTournament(freshSession.tournament, freshUser.id);
          freshUser.sessionId = null;
          await saveUserCached(freshUser);
          await saveSessionCached(freshSession);
          invalidateCtx(freshSession.id);
          socket.emit('player:no_session');
          io.in(`user:${freshUser.id}`).socketsLeave(`user:${freshUser.id}`);
          await broadcastSession(freshSession);
          ack(ok());
        } catch (err) {
          logErr('[session:leave]', err);
          ack(fail('Could not leave the session.'));
        }
      });
    } catch (err) {
      logErr('[socket]', err);
      try {
        socket.emit('player:no_session');
      } catch {}
    }
  });

  async function close() {
    clearInterval(cachePruneTimer);
    if (lifecycleSweepTimer) clearInterval(lifecycleSweepTimer);
    for (const id of [...pendingTvPairs.keys()]) removePendingTvPair(id);
    for (const room of liveRooms.values()) {
      clearRoomTimer(room);
      clearBotTimers(room);
    }
    // Flush every active room snapshot to the store before closing so restarts
    // never lose in-flight round state.
    await Promise.all(
      [...liveRooms.values()].map((room) =>
        data.saveRoomSnapshot(room.code, serializeRoom(room)).catch((err) => {
          logErr('[close] room flush failed:', err.message);
        }),
      ),
    );
    await new Promise((resolve) => io.close(() => resolve()));
    if (httpServer.listening) await new Promise((resolve) => httpServer.close(() => resolve()));
    if (ownsStore && typeof store.close === 'function') store.close();
  }

  return { app, httpServer, io, store, data, close, liveRooms, rehydrateOpenRooms, runLifecycleEmailSweep };
}

export { parseCookies };
