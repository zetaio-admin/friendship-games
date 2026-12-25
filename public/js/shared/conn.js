// Runtime connection helpers — work both on a local server (base '') and on Vercel
// (the API + Socket.IO live under /api/server/* inside a single WebSocket Function).

let cachedBase = null;

async function probeHealth(base) {
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 2500);
    const res = await fetch(`${base}/api/health`, { cache: 'no-store', signal: ctrl.signal });
    clearTimeout(t);
    if (!res.ok) return false;
    const json = await res.json().catch(() => null);
    return !!(json && json.app === 'dp-party');
  } catch {
    return false;
  }
}

export async function detectBase() {
  if (cachedBase !== null) return cachedBase;
  // HTTPS deployments (Vercel) use the /api/server function prefix; local HTTP uses the root.
  const order = location.protocol === 'https:' ? ['/api/server', ''] : ['', '/api/server'];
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

export function makeSocket(base, role = 'player') {
  const opts = {
    path: `${base}/socket.io`,
    auth: { role },
    // Fast, aggressive reconnection: Vercel closes every WebSocket when the
    // Function hits its max duration (5 min on Hobby, 13–30 min on Pro), and
    // phones drop transports on Wi-Fi/cellular handoffs. Retry every 300ms,
    // backing off only to 2s, so a cutover is practically invisible.
    timeout: 45000,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 300,
    reconnectionDelayMax: 2000,
    randomizationFactor: 0.3,
  };
  if (base) opts.transports = ['websocket']; // required on Vercel WebSocket Functions
  const socket = window.io(opts);

  // Track the last heartbeat/packet from the server. The server pings every
  // 25s; if nothing has arrived for a while (phone slept, tab was frozen, or
  // the Vercel Function rolled over), revive the transport instead of waiting
  // for Socket.IO's long ping timeout. Also retry immediately whenever the
  // browser says the network or the tab is back.
  let lastSeenAt = Date.now();
  let hiddenAt = 0;
  const markSeen = () => {
    lastSeenAt = Date.now();
  };
  socket.on('connect', markSeen);
  if (socket.io && typeof socket.io.on === 'function') {
    socket.io.on('open', markSeen);
    socket.io.on('ping', markSeen);
    socket.io.on('packet', markSeen);
  }
  const revive = (forceStale = false) => {
    if (!socket) return;
    if (!socket.connected) {
      try { socket.connect(); } catch {}
      return;
    }
    if (!forceStale) return;
    const stale = Date.now() - lastSeenAt > 75000;
    if (!stale) return;
    try {
      const engine = socket.io && socket.io.engine;
      if (engine && typeof engine.close === 'function') engine.close();
      else {
        socket.disconnect();
        socket.connect();
      }
    } catch {}
  };
  if (typeof window !== 'undefined') {
    window.addEventListener('online', () => revive(false));
    window.addEventListener('pageshow', () => revive(true));
    window.addEventListener('focus', () => revive(true));
  }
  if (typeof document !== 'undefined') {
    document.addEventListener('visibilitychange', () => {
      if (document.visibilityState === 'hidden') {
        hiddenAt = Date.now();
        return;
      }
      const away = hiddenAt ? Date.now() - hiddenAt : 0;
      hiddenAt = 0;
      revive(away >= 15000);
    });
  }
  return socket;
}

export async function apiPost(base, path, body) {
  const res = await fetch(`${base}/api${path}`, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    credentials: 'same-origin',
    body: JSON.stringify(body || {}),
  });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok && json.ok !== false, status: res.status, json, error: json.error };
}

export async function apiGet(base, path) {
  const res = await fetch(`${base}/api${path}`, { credentials: 'same-origin', cache: 'no-store' });
  const json = await res.json().catch(() => ({}));
  return { ok: res.ok && json.ok !== false, status: res.status, json, error: json.error };
}

export function emitAck(socket, event, data, timeoutMs = 6000) {
  return new Promise((resolve) => {
    if (!socket || !socket.connected) {
      resolve({ ok: false, error: 'You are offline. Wait for the connection to come back.' });
      return;
    }
    const cb = (err, res) => {
      if (err) resolve({ ok: false, error: 'The server did not respond. Try again.' });
      else resolve(res || { ok: false, error: 'No response from the server.' });
    };
    if (data === undefined) socket.timeout(timeoutMs).emit(event, cb);
    else socket.timeout(timeoutMs).emit(event, data, cb);
  });
}
