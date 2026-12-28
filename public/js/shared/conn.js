// Runtime connection helpers — work both on a standalone server (Hetzner/VPS/local,
// base '') and on Vercel Functions (base '/api/server'), plus iframe-safe auth &
// storage fallbacks for Google Meet, Zoom, and Microsoft Teams embeds.

let cachedBase = null;
const memoryStore = new Map();

export function isEmbedded() {
  try {
    const sp = new URLSearchParams(location.search);
    const q = (sp.get('embed') || '').toLowerCase();
    if (q === '1' || q === 'true' || q === 'meet' || q === 'zoom' || q === 'teams') return true;
  } catch {}
  try {
    return typeof window !== 'undefined' && window.self !== window.top;
  } catch {
    return true;
  }
}

export function safeStorageGet(key, { session = false } = {}) {
  try {
    const store = session ? window.sessionStorage : window.localStorage;
    const val = store.getItem(key);
    if (val !== null) return val;
  } catch {}
  return memoryStore.has(key) ? memoryStore.get(key) : null;
}

export function safeStorageSet(key, value, { session = false } = {}) {
  const str = String(value);
  memoryStore.set(key, str);
  try {
    const store = session ? window.sessionStorage : window.localStorage;
    store.setItem(key, str);
  } catch {}
}

export function safeStorageRemove(key, { session = false } = {}) {
  memoryStore.delete(key);
  try {
    const store = session ? window.sessionStorage : window.localStorage;
    store.removeItem(key);
  } catch {}
}

function authKeyFor(role) {
  return role === 'host' ? 'whisoo_host_token' : 'whisoo_player_token';
}

export function setAuthToken(role, token) {
  if (!token) return;
  safeStorageSet(authKeyFor(role), String(token).trim(), { session: true });
}

export function getAuthToken(role) {
  return (safeStorageGet(authKeyFor(role), { session: true }) || '').trim();
}

export function clearAuthToken(role) {
  safeStorageRemove(authKeyFor(role), { session: true });
}

async function probeHealth(base) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`${base}/api/health`, { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return false;
    const json = await res.json().catch(() => null);
    return !!(json && (json.app === 'whisoo' || json.app === 'dp-party'));
  } catch {
    return false;
  }
}

export async function detectBase() {
  if (cachedBase !== null) return cachedBase;
  // Probe root ('') first (standalone VPS / local server), falling back to
  // '/api/server' only if hosted as a Vercel Function.
  const order = ['', '/api/server'];
  cachedBase = '';
  for (const candidate of order) {
    if (await probeHealth(candidate)) {
      cachedBase = candidate;
      break;
    }
  }
  return cachedBase;
}

export function getBase() {
  return cachedBase || '';
}

export function forceReconnect(socket) {
  if (!socket) return;
  try {
    socket.disconnect();
  } catch {}
  setTimeout(() => {
    try {
      socket.connect();
    } catch {}
  }, 60);
}

export function makeSocket(base, role = 'player') {
  const opts = {
    path: `${base}/socket.io`,
    // Dynamic auth callback: ensures every reconnect carries the freshest
    // iframe-safe Bearer token when third-party cookies are blocked.
    auth: (cb) => {
      const token = role === 'host' || role === 'player' ? getAuthToken(role) : '';
      cb(token ? { role, token } : { role });
    },
    // Fast, aggressive reconnection for mobile Wi-Fi/cellular handoffs and
    // server restarts: retry every 300ms, backing off only to 2s.
    timeout: 20000,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 300,
    reconnectionDelayMax: 2000,
    randomizationFactor: 0.3,
    // Prefer direct WebSocket; allow polling fallback on standalone servers
    // (helps on strict hotel/corporate Wi-Fi), while Vercel requires websocket-only.
    transports: base ? ['websocket'] : ['websocket', 'polling'],
  };
  const socket = window.io(opts);

  // Track the last server heartbeat or packet. Server pings every 10s
  // (pingTimeout 15s); a foreground watchdog checks every 10s so half-open
  // "zombie" sockets are revived even while the user is actively looking at
  // the screen without switching tabs.
  let lastSeenAt = Date.now();
  let hiddenAt = 0;
  let wiredEngine = null;
  const markSeen = () => {
    lastSeenAt = Date.now();
  };
  const wireEngine = () => {
    const engine = socket.io && socket.io.engine;
    if (!engine || engine === wiredEngine) return;
    wiredEngine = engine;
    if (typeof engine.on === 'function') {
      engine.on('ping', markSeen);
      engine.on('pong', markSeen);
      engine.on('packet', markSeen);
    }
  };
  socket.on('connect', () => {
    markSeen();
    wireEngine();
  });
  socket.onAny?.(markSeen);
  if (socket.io && typeof socket.io.on === 'function') {
    socket.io.on('open', () => {
      markSeen();
      wireEngine();
    });
    socket.io.on('ping', markSeen);
    socket.io.on('packet', markSeen);
  }
  wireEngine();

  const revive = (forceStale = false, staleMs = 35000) => {
    if (!socket) return;
    if (!socket.connected) {
      try { socket.connect(); } catch {}
      return;
    }
    if (!forceStale) return;
    if (Date.now() - lastSeenAt <= staleMs) return;
    try {
      const engine = socket.io && socket.io.engine;
      if (engine && typeof engine.close === 'function') engine.close();
      else forceReconnect(socket);
    } catch {}
  };

  // Active watchdog: catches silent TCP drops while the tab stays open.
  const watchdog = setInterval(() => {
    if (typeof document !== 'undefined' && document.visibilityState === 'hidden') return;
    if (socket.connected) revive(true, 35000);
  }, 10000);
  if (typeof watchdog.unref === 'function') watchdog.unref();

  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => revive(false));
    window.addEventListener('pageshow', () => revive(true, 25000));
    window.addEventListener('focus', () => revive(true, 25000));
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      revive(away >= 10000, 25000);
    });
  }
  return socket;
}

function authHeadersFor(opts = {}) {
  const token = opts.token || (opts.role ? getAuthToken(opts.role) : '');
  return token ? { Authorization: `Bearer ${token}` } : {};
}

export async function apiPost(base, path, body, opts = {}) {
  const res = await fetch(`${base}/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...authHeadersFor(opts) },
    credentials: 'same-origin',
    body: JSON.stringify(body || {}),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok && json.ok !== false, status: res.status, json, error: json.error };
}

export async function apiGet(base, path, opts = {}) {
  const res = await fetch(`${base}/api${path}`, {
    headers: authHeadersFor(opts),
    credentials: 'same-origin',
    cache: 'no-store',
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok && json.ok !== false, status: res.status, json, error: json.error };
}

export function emitAck(socket, event, payload, timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) {
      resolve({ ok: false, error: 'Connection lost. Reconnecting…' });
      return;
    }
    let done = false;
    const t = setTimeout(() => {
      if (done) return;
      done = true;
      resolve({ ok: false, error: 'No response from the server. Check your connection and try again.' });
    }, timeoutMs);
    const finish = (res) => {
      if (done) return;
      done = true;
      clearTimeout(t);
      resolve(res || { ok: false, error: 'Empty response.' });
    };
    if (payload === undefined) socket.emit(event, finish);
    else socket.emit(event, payload, finish);
  });
}
