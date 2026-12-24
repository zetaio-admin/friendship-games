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
    // Longer connection grace than Socket.IO's defaults (timeout 20s, backoff
    // max 5s): the initial handshake gets 30s and automatic retries back off
    // to 8s. The server heartbeat is pingInterval 30s / pingTimeout 60s.
    timeout: 30000,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 8000,
    randomizationFactor: 0.5,
  };
  if (base) opts.transports = ['websocket']; // required on Vercel WebSocket Functions
  return window.io(opts);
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
