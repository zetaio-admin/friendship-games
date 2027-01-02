// Data layer: users (global, cross-game points), sessions, creation keys,
// admin sessions, settings and game-room snapshots — all stored as JSON docs
// in the key-value Store (see src/core/store.js).
import crypto from 'node:crypto';
import { normalizeAvatarId, defaultAvatarFor } from '../../public/js/shared/avatars.js';

export const K = {
  settings: 'dp:settings',
  user: (id) => `dp:user:${id}`,
  userToken: (token) => `dp:usertoken:${token}`,
  session: (id) => `dp:session:${id}`,
  sessionCode: (code) => `dp:sessioncode:${code}`,
  hostToken: (token) => `dp:hosttoken:${token}`,
  createKey: (id) => `dp:createkey:${id}`,
  billingOrder: (id) => `dp:order:${id}`,
  lead: (canon) => `dp:lead:${canon}`,
  leadToken: (tok) => `dp:leadtok:${tok}`,
  leadUnsub: (tok) => `dp:leadunsub:${tok}`,
  campaign: (id) => `dp:campaign:${id}`,
  emailBudget: (day) => `dp:emailbudget:${day}`,
  rateLimit: (bucket) => `dp:rl:${bucket}`,
  hostOtp: (canon) => `dp:hostotp:${canon}`,
  funnel: 'dp:funnel',
  adminSess: (token) => `dp:adminsession:${token}`,
  room: (code) => `dp:room:${code}`,
};

export function randomToken(bytes = 24) {
  return crypto.randomBytes(bytes).toString('hex');
}

export function publicUser(u) {
  if (!u) return null;
  return {
    id: u.id,
    name: u.name,
    avatar: normalizeAvatarId(u.avatar) || defaultAvatarFor(u.id || u.name),
    points: u.points || 0,
    gamesPlayed: u.gamesPlayed || 0,
    wins: u.wins || 0,
    bot: !!u.bot,
    createdAt: u.createdAt || null,
  };
}

export const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L, O

export function randomCode(len = 4) {
  let code = '';
  for (let i = 0; i < len; i++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
  return code;
}

export class Data {
  constructor(store) {
    this.store = store;
  }

  // --- settings -------------------------------------------------------------
  async getSettings() {
    const s = await this.store.get(K.settings);
    return { defaultStartingPoints: 0, ...(s || {}) };
  }

  async saveSettings(patch) {
    const cur = await this.getSettings();
    const next = { ...cur, ...patch, updatedAt: Date.now() };
    await this.store.set(K.settings, next);
    return next;
  }

  // --- users (global identities + points) ------------------------------------
  async createUser({ name, points = 0, bot = false, avatar = null }) {
    const now = Date.now();
    const id = crypto.randomUUID();
    const user = {
      id,
      name,
      avatar: normalizeAvatarId(avatar) || defaultAvatarFor(id || name),
      token: randomToken(24),
      points: Math.trunc(Number(points) || 0),
      gamesPlayed: 0,
      wins: 0,
      bot: !!bot,
      sessionId: null,
      createdAt: now,
      updatedAt: now,
    };
    await this.store.set(K.user(user.id), user);
    await this.store.set(K.userToken(user.token), user.id);
    return user;
  }

  async getUser(id) {
    if (!id) return null;
    return this.store.get(K.user(id));
  }

  async getUserByToken(token) {
    if (!token) return null;
    const id = await this.store.get(K.userToken(token));
    if (!id) return null;
    return this.getUser(id);
  }

  async getUsers(ids) {
    const unique = [...new Set(ids || [])];
    const vals = await this.store.getMany(unique.map((id) => K.user(id)));
    const map = new Map();
    unique.forEach((id, i) => {
      if (vals[i]) map.set(id, vals[i]);
    });
    return map;
  }

  async saveUser(user) {
    user.updatedAt = Date.now();
    await this.store.set(K.user(user.id), user);
    return user;
  }

  async deleteUser(user) {
    await this.store.del(K.user(user.id));
    await this.store.del(K.userToken(user.token));
  }

  async listUsers() {
    const entries = await this.store.list('dp:user:');
    return entries.map((e) => e.value).filter((u) => u && u.id);
  }

  // --- sessions ---------------------------------------------------------------
  async newSessionCode() {
    for (let i = 0; i < 60; i++) {
      const code = randomCode(4);
      const existing = await this.store.get(K.sessionCode(code));
      if (!existing) return code;
    }
    // Extremely unlikely fallback: 5 chars
    for (let i = 0; i < 60; i++) {
      const code = randomCode(5);
      const existing = await this.store.get(K.sessionCode(code));
      if (!existing) return code;
    }
    throw new Error('Could not allocate a session code.');
  }

  async createSession({
    hostName,
    name,
    startingPoints,
    creationKeyId,
    sandbox = false,
    botSpeed = null,
    tier = 'standard',
    maxPlayers = null,
    sessionHours = null,
    hostPinHash = null,
    hostPinSalt = null,
  }) {
    const now = Date.now();
    const hostToken = randomToken(24);
    const tvToken = randomToken(18);
    const code = await this.newSessionCode();
    const parsedMax = Number.isFinite(Number(maxPlayers)) && Number(maxPlayers) > 0 ? Math.trunc(Number(maxPlayers)) : null;
    const parsedHours = Number.isFinite(Number(sessionHours)) && Number(sessionHours) > 0 ? Number(sessionHours) : null;
    const session = {
      id: crypto.randomUUID(),
      code,
      name,
      hostName,
      sandbox: !!sandbox,
      botSpeed: sandbox ? (botSpeed === 'fast' ? 'fast' : 'normal') : null,
      tier: String(tier || 'standard').slice(0, 24),
      maxPlayers: parsedMax,
      sessionHours: parsedHours,
      expiresAt: parsedHours ? now + Math.round(parsedHours * 3600 * 1000) : null,
      hostPinHash: hostPinHash || null,
      hostPinSalt: hostPinSalt || null,
      // Privileged action log sharing (admin toggles it per session) and
      // per-game log snapshots kept after rooms are deleted.
      hostLog: false,
      gameLogs: {},
      hostToken,
      tvToken,
      startingPoints: Math.max(0, Math.min(10, Math.trunc(Number(startingPoints) || 0))),
      status: 'open',
      members: [],
      // Game-night scores: every member starts at `startingPoints` when they join
      // this session; each finished game adds its point delta. Global user
      // profiles still track all-time points separately.
      scores: {},
      // Per-session winning phrases entered by players before games begin and
      // revealed on the TV/host/phone final standings if they win the session.
      winningPhrases: {},
      defaultGameId: 'virus',
      gameOptions: {},
      gameCode: null,
      history: [],
      finalRanking: null,
      finalizedAt: null,
      creationKeyId: creationKeyId || null,
      createdAt: now,
      updatedAt: now,
      closedAt: null,
    };
    await this.store.set(K.session(session.id), session);
    await this.store.set(K.sessionCode(code), session.id);
    await this.store.set(K.hostToken(hostToken), session.id);
    return session;
  }

  async getSession(id) {
    if (!id) return null;
    return this.store.get(K.session(id));
  }

  async getSessionByCode(code) {
    const clean = String(code || '').trim().toUpperCase();
    if (!clean) return null;
    const id = await this.store.get(K.sessionCode(clean));
    if (!id) return null;
    const s = await this.getSession(id);
    if (!s || s.status !== 'open') return null;
    return s;
  }

  async getSessionByHostToken(token) {
    if (!token) return null;
    const id = await this.store.get(K.hostToken(token));
    if (!id) return null;
    const s = await this.getSession(id);
    if (!s || s.status !== 'open') return null;
    return s;
  }

  async saveSession(session) {
    session.updatedAt = Date.now();
    await this.store.set(K.session(session.id), session);
    return session;
  }

  async listSessions() {
    const entries = await this.store.list('dp:session:');
    return entries.map((e) => e.value).filter((s) => s && s.id);
  }

  async removeSessionLookups(session) {
    if (!session) return;
    await this.store.del(K.sessionCode(session.code));
    if (session.hostToken) await this.store.del(K.hostToken(session.hostToken));
  }

  async deleteSessionRecord(id) {
    if (id) await this.store.del(K.session(id));
  }

  // --- creation keys (special UUIDs that authorise creating a session) --------
  async createKey({
    label = '',
    createdBy = 'admin',
    tier = 'standard',
    maxPlayers = null,
    sessionHours = null,
    expiresAt = null,
    reusable = false,
    maxUses = null,
    maxConcurrentSessions = null,
    trialVersion = null,
    trialEndsAt = null,
    postTrialMaxPlayers = null,
    orderId = null,
    buyerEmail = null,
  } = {}) {
    const parsedMax = Number.isFinite(Number(maxPlayers)) && Number(maxPlayers) > 0 ? Math.trunc(Number(maxPlayers)) : null;
    const parsedHours = Number.isFinite(Number(sessionHours)) && Number(sessionHours) > 0 ? Number(sessionHours) : null;
    const parsedExp = Number.isFinite(Number(expiresAt)) && Number(expiresAt) > 0 ? Math.trunc(Number(expiresAt)) : null;
    const parsedMaxUses = Number.isFinite(Number(maxUses)) && Number(maxUses) > 0 ? Math.trunc(Number(maxUses)) : null;
    const parsedMaxConc =
      Number.isFinite(Number(maxConcurrentSessions)) && Number(maxConcurrentSessions) > 0
        ? Math.trunc(Number(maxConcurrentSessions))
        : null;
    const parsedTrialVer = Number.isFinite(Number(trialVersion)) && Number(trialVersion) > 0 ? Math.trunc(Number(trialVersion)) : null;
    const parsedTrialEnds = Number.isFinite(Number(trialEndsAt)) && Number(trialEndsAt) > 0 ? Math.trunc(Number(trialEndsAt)) : null;
    const parsedPostMax =
      Number.isFinite(Number(postTrialMaxPlayers)) && Number(postTrialMaxPlayers) > 0
        ? Math.trunc(Number(postTrialMaxPlayers))
        : null;
    const key = {
      id: crypto.randomUUID(),
      label: String(label || '').slice(0, 60),
      tier: String(tier || 'standard').slice(0, 24),
      maxPlayers: parsedMax,
      sessionHours: parsedHours,
      expiresAt: parsedExp,
      reusable: !!reusable,
      maxUses: parsedMaxUses,
      maxConcurrentSessions: parsedMaxConc,
      trialVersion: parsedTrialVer,
      trialEndsAt: parsedTrialEnds,
      postTrialMaxPlayers: parsedPostMax,
      useCount: 0,
      lastUsedAt: null,
      sessionIds: [],
      orderId: orderId ? String(orderId).slice(0, 120) : null,
      buyerEmail: buyerEmail ? String(buyerEmail).slice(0, 120) : null,
      createdAt: Date.now(),
      createdBy,
      usedAt: null,
      usedBySessionId: null,
      revokedAt: null,
    };
    await this.store.set(K.createKey(key.id), key);
    return key;
  }

  // --- paid billing orders (idempotency + instant claim after checkout) -------
  async getBillingOrder(orderId) {
    const clean = String(orderId || '').trim();
    if (!clean) return null;
    return this.store.get(K.billingOrder(clean));
  }

  async saveBillingOrder(order) {
    if (!order?.orderId) return null;
    await this.store.set(K.billingOrder(order.orderId), order);
    return order;
  }

  async listBillingOrders() {
    const entries = await this.store.list('dp:order:');
    return entries.map((e) => e.value).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  async saveCampaign(record) {
    if (!record?.id) return null;
    await this.store.set(K.campaign(record.id), record);
    return record;
  }

  async listCampaigns() {
    const entries = await this.store.list('dp:campaign:');
    return entries.map((e) => e.value).sort((a, b) => (b.sentAt || 0) - (a.sentAt || 0));
  }

  // --- UTC-day Resend send-budget tracking (protects transactional headroom) ---
  utcDayKey(now = Date.now()) {
    return new Date(now).toISOString().slice(0, 10);
  }

  async getDailyEmailBudget(now = Date.now()) {
    const day = this.utcDayKey(now);
    const saved = await this.store.get(K.emailBudget(day));
    return {
      day,
      total: Number(saved?.total || 0),
      transactional: Number(saved?.transactional || 0),
      lifecycle: Number(saved?.lifecycle || 0),
      alert: Number(saved?.alert || 0),
      campaign: Number(saved?.campaign || 0),
      updatedAt: saved?.updatedAt || null,
    };
  }

  async recordDailyEmailSend(category = 'transactional', count = 1, now = Date.now()) {
    const n = Math.max(1, Math.trunc(Number(count) || 1));
    const cur = await this.getDailyEmailBudget(now);
    const cat = ['transactional', 'lifecycle', 'alert', 'campaign'].includes(category) ? category : 'transactional';
    cur.total += n;
    cur[cat] = (cur[cat] || 0) + n;
    cur.updatedAt = now;
    await this.store.set(K.emailBudget(cur.day), cur);
    return cur;
  }

  async getKey(id) {
    if (!id) return null;
    return this.store.get(K.createKey(String(id).trim().toLowerCase()));
  }

  async saveKey(key) {
    await this.store.set(K.createKey(key.id), key);
    return key;
  }

  async listKeys() {
    const entries = await this.store.list('dp:createkey:');
    return entries.map((e) => e.value).sort((a, b) => b.createdAt - a.createdAt);
  }

  async listActiveSessionsForKey(keyId, now = Date.now()) {
    const clean = String(keyId || '').trim().toLowerCase();
    if (!clean) return [];
    const sessions = await this.listSessions();
    return sessions.filter((s) => {
      if (!s || String(s.creationKeyId || '').toLowerCase() !== clean) return false;
      if (s.endedAt || s.closedAt) return false;
      if (s.expiresAt && now >= s.expiresAt) return false;
      return true;
    });
  }

  async findKeysByCanonicalEmail(canonicalEmail, normalizeEmailFn) {
    const target = String(canonicalEmail || '').trim().toLowerCase();
    if (!target) return [];
    const all = await this.listKeys();
    return all.filter((k) => {
      if (!k || !k.buyerEmail) return false;
      const norm = typeof normalizeEmailFn === 'function' ? normalizeEmailFn(k.buyerEmail) : null;
      const canon = norm?.canonical || String(k.buyerEmail).trim().toLowerCase();
      return canon === target;
    });
  }

  async getHostOtp(canonicalEmail) {
    const clean = String(canonicalEmail || '').trim().toLowerCase();
    if (!clean) return null;
    return this.store.get(K.hostOtp(clean));
  }

  async saveHostOtp(canonicalEmail, rec) {
    const clean = String(canonicalEmail || '').trim().toLowerCase();
    if (!clean || !rec) return null;
    await this.store.set(K.hostOtp(clean), rec);
    return rec;
  }

  async deleteHostOtp(canonicalEmail) {
    const clean = String(canonicalEmail || '').trim().toLowerCase();
    if (!clean) return;
    await this.store.del(K.hostOtp(clean));
  }

  // --- free-trial leads & validation funnel ------------------------------------
  async getLead(canonicalEmail) {
    const clean = String(canonicalEmail || '').trim().toLowerCase();
    if (!clean) return null;
    return this.store.get(K.lead(clean));
  }

  async saveLead(lead) {
    if (!lead?.canonicalEmail) return null;
    lead.updatedAt = Date.now();
    await this.store.set(K.lead(lead.canonicalEmail), lead);
    if (lead.leadToken) await this.store.set(K.leadToken(lead.leadToken), lead.canonicalEmail);
    if (lead.unsubscribeToken) await this.store.set(K.leadUnsub(lead.unsubscribeToken), lead.canonicalEmail);
    return lead;
  }

  async getLeadByToken(token) {
    const clean = String(token || '').trim();
    if (!clean) return null;
    const canon = await this.store.get(K.leadToken(clean));
    return canon ? this.getLead(canon) : null;
  }

  async getLeadByUnsubToken(token) {
    const clean = String(token || '').trim();
    if (!clean) return null;
    const canon = await this.store.get(K.leadUnsub(clean));
    return canon ? this.getLead(canon) : null;
  }

  async findLeadByKeyId(keyId) {
    const clean = String(keyId || '').trim().toLowerCase();
    if (!clean) return null;
    const all = await this.listLeads();
    return all.find((l) => String(l.keyId || '').toLowerCase() === clean) || null;
  }

  async findLeadBySessionId(sessionId) {
    const clean = String(sessionId || '').trim();
    if (!clean) return null;
    const all = await this.listLeads();
    return all.find((l) => l.sessionId === clean || (Array.isArray(l.sessionIds) && l.sessionIds.includes(clean))) || null;
  }

  async listLeads() {
    const entries = await this.store.list('dp:lead:');
    return entries.map((e) => e.value).sort((a, b) => (b.createdAt || 0) - (a.createdAt || 0));
  }

  async getFunnel() {
    const saved = await this.store.get(K.funnel);
    return (
      saved || {
        totals: {
          landing_visit: 0,
          trial_claimed: 0,
          phone_captured: 0,
          key_redeemed: 0,
          session_created: 0,
          game_finished: 0,
          paid_pass_bought: 0,
        },
        bySource: {},
      }
    );
  }

  async recordFunnelEvent(stage, source = 'direct') {
    const valid = new Set([
      'landing_visit',
      'trial_claimed',
      'phone_captured',
      'key_redeemed',
      'session_created',
      'game_finished',
      'paid_pass_bought',
    ]);
    if (!valid.has(stage)) return null;
    const src = String(source || 'direct').trim().toLowerCase().slice(0, 48) || 'direct';
    const f = await this.getFunnel();
    if (!f.totals) f.totals = {};
    if (!f.bySource) f.bySource = {};
    f.totals[stage] = (f.totals[stage] || 0) + 1;
    if (!f.bySource[src]) f.bySource[src] = {};
    f.bySource[src][stage] = (f.bySource[src][stage] || 0) + 1;
    await this.store.set(K.funnel, f);
    return f;
  }

  // --- persistent rate-limit buckets (survive restarts/deploys in SQLite) -----
  async checkRateLimit(bucket, { max, windowMs, now = Date.now() }) {
    const key = K.rateLimit(bucket);
    const saved = await this.store.get(key);
    const hits = Array.isArray(saved?.hits) ? saved.hits.filter((ts) => now - ts < windowMs) : [];
    const allowed = hits.length < max;
    const retryAfterMs = !allowed && hits.length ? Math.max(1000, windowMs - (now - hits[0])) : 0;
    return { allowed, count: hits.length, remaining: Math.max(0, max - hits.length), retryAfterMs };
  }

  async hitRateLimit(bucket, { max, windowMs, now = Date.now() }) {
    const key = K.rateLimit(bucket);
    const saved = await this.store.get(key);
    const hits = Array.isArray(saved?.hits) ? saved.hits.filter((ts) => now - ts < windowMs) : [];
    if (hits.length >= max) {
      const retryAfterMs = hits.length ? Math.max(1000, windowMs - (now - hits[0])) : windowMs;
      return { allowed: false, count: hits.length, remaining: 0, retryAfterMs };
    }
    hits.push(now);
    await this.store.set(key, { hits, updatedAt: now });
    return { allowed: true, count: hits.length, remaining: Math.max(0, max - hits.length), retryAfterMs: 0 };
  }

  async recordRateLimitHit(bucket, { windowMs, now = Date.now() }) {
    const key = K.rateLimit(bucket);
    const saved = await this.store.get(key);
    const hits = Array.isArray(saved?.hits) ? saved.hits.filter((ts) => now - ts < windowMs) : [];
    hits.push(now);
    await this.store.set(key, { hits, updatedAt: now });
    return hits.length;
  }

  async getRateLimitCount(bucket, { windowMs, now = Date.now() }) {
    const saved = await this.store.get(K.rateLimit(bucket));
    return Array.isArray(saved?.hits) ? saved.hits.filter((ts) => now - ts < windowMs).length : 0;
  }

  // --- admin sessions -----------------------------------------------------------
  async createAdminSession() {
    const token = randomToken(24);
    await this.store.set(K.adminSess(token), { createdAt: Date.now() });
    return token;
  }

  async hasAdminSession(token) {
    if (!token) return false;
    const s = await this.store.get(K.adminSess(token));
    return !!s;
  }

  async deleteAdminSession(token) {
    if (token) await this.store.del(K.adminSess(token));
  }

  // --- game room snapshots (in-memory live rooms are written through here) -----
  async getRoomSnapshot(code) {
    if (!code) return null;
    return this.store.get(K.room(code));
  }

  async saveRoomSnapshot(code, snapshot) {
    await this.store.set(K.room(code), snapshot);
  }

  async deleteRoomSnapshot(code) {
    if (code) await this.store.del(K.room(code));
  }
}
