// Data layer: users (global, cross-game points), sessions, creation keys,
// admin sessions, settings and game-room snapshots — all stored as JSON docs
// in the key-value Store (see src/core/store.js).
import crypto from 'node:crypto';

export const K = {
  settings: 'dp:settings',
  user: (id) => `dp:user:${id}`,
  userToken: (token) => `dp:usertoken:${token}`,
  session: (id) => `dp:session:${id}`,
  sessionCode: (code) => `dp:sessioncode:${code}`,
  hostToken: (token) => `dp:hosttoken:${token}`,
  createKey: (id) => `dp:createkey:${id}`,
  billingOrder: (id) => `dp:order:${id}`,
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
  async createUser({ name, points = 0, bot = false }) {
    const now = Date.now();
    const user = {
      id: crypto.randomUUID(),
      name,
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
      startingPoints: Math.trunc(Number(startingPoints) || 0),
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
    orderId = null,
    buyerEmail = null,
  } = {}) {
    const parsedMax = Number.isFinite(Number(maxPlayers)) && Number(maxPlayers) > 0 ? Math.trunc(Number(maxPlayers)) : null;
    const parsedHours = Number.isFinite(Number(sessionHours)) && Number(sessionHours) > 0 ? Number(sessionHours) : null;
    const parsedExp = Number.isFinite(Number(expiresAt)) && Number(expiresAt) > 0 ? Math.trunc(Number(expiresAt)) : null;
    const key = {
      id: crypto.randomUUID(),
      label: String(label || '').slice(0, 60),
      tier: String(tier || 'standard').slice(0, 24),
      maxPlayers: parsedMax,
      sessionHours: parsedHours,
      expiresAt: parsedExp,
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
