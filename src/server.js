// Core realtime server: HTTP API + Socket.IO + in-memory rooms.
// Works stand-alone (local game night) and as a Vercel Function WebSocket endpoint
// (see api/server.js, which passes basePath '/api/server').

import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { MemoryStore } from './core/store.js';
import { getGame, listGameMetas } from './games/index.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const CODE_ALPHABET = 'ABCDEFGHJKMNPQRSTUVWXYZ'; // no I, L, O for readability
const NAME_MAX = 24;
const ROOM_TTL_MS = 6 * 60 * 60 * 1000;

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

function randomToken() {
  return crypto.randomBytes(24).toString('hex');
}

function normalizeName(raw) {
  return String(raw ?? '')
    .replace(/[\u0000-\u001f\u007f]/g, '')
    .replace(/\s+/g, ' ')
    .trim()
    .slice(0, NAME_MAX);
}

function normalizeCode(raw) {
  return String(raw ?? '')
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9]/g, '')
    .slice(0, 6);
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

function setAuthCookie(req, res, name, value, maxAgeMs = 2 * 24 * 60 * 60 * 1000) {
  res.cookie(name, value, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureReq(req),
    path: '/',
    maxAge: maxAgeMs,
  });
}

function clearAuthCookie(req, res, name) {
  res.clearCookie(name, {
    httpOnly: true,
    sameSite: 'lax',
    secure: isSecureReq(req),
    path: '/',
  });
}

// ---------------------------------------------------------------------------
// Server factory
// ---------------------------------------------------------------------------

export function createAppServer(options = {}) {
  const basePath = String(options.basePath || '').replace(/\/+$/, '');
  const store = options.store || new MemoryStore();
  const serveStatic = options.serveStatic !== false;
  const quiet = !!options.quiet;
  const advertisedPort = options.port || process.env.PORT || 3000;

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '16kb' }));

  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    path: `${basePath}/socket.io`,
    serveClient: false,
    // Allow same-origin only (tests may override).
    cors: options.cors,
  });

  // Live rooms hydrated in this process. Persisted snapshots live in `store`.
  const liveRooms = new Map();
  const tvRoomName = (code) => `tv:${code}`;

  const log = (...args) => {
    if (!quiet) console.log(...args);
  };
  const logErr = (...args) => console.error(...args);

  // -------------------------------------------------------------------------
  // Room <-> snapshot persistence
  // -------------------------------------------------------------------------

  function serializeRoom(room) {
    return {
      code: room.code,
      gameId: room.gameId,
      createdAt: room.createdAt,
      tvToken: room.tvToken,
      phase: room.phase,
      options: { ...room.options },
      gameState: room.gameState,
      players: [...room.players.values()]
        .sort((a, b) => a.joinedAt - b.joinedAt)
        .map((p) => ({
          id: p.id,
          name: p.name,
          token: p.token,
          isHost: !!p.isHost,
          drawn: !!p.drawn,
          joinedAt: p.joinedAt,
        })),
    };
  }

  function hydrateRoom(snapshot) {
    const room = {
      code: snapshot.code,
      gameId: snapshot.gameId,
      createdAt: snapshot.createdAt,
      tvToken: snapshot.tvToken,
      phase: snapshot.phase,
      options: { ...snapshot.options },
      gameState: snapshot.gameState || null,
      players: new Map(),
      tvSockets: new Set(),
      timerHandle: null,
      persistChain: Promise.resolve(),
    };
    for (const p of snapshot.players || []) {
      room.players.set(p.id, {
        id: p.id,
        name: p.name,
        token: p.token,
        isHost: !!p.isHost,
        drawn: !!p.drawn,
        joinedAt: p.joinedAt,
        sockets: new Set(),
      });
    }
    return room;
  }

  function persist(room) {
    room.persistChain = room.persistChain
      .then(() =>
        store.putRoom(serializeRoom(room)).catch((err) => logErr('[store] putRoom failed:', err.message)),
      )
      .catch(() => {});
    return room.persistChain;
  }

  async function getRoom(code) {
    const c = normalizeCode(code);
    if (!c) return null;
    let room = liveRooms.get(c);
    if (room) return room;
    const snap = await store.getRoom(c);
    if (!snap) return null;
    room = hydrateRoom(snap);
    liveRooms.set(c, room);
    syncTimer(room);
    return room;
  }

  async function deleteRoom(room, reason = 'This room has been closed.') {
    clearRoomTimer(room);
    liveRooms.delete(room.code);
    await Promise.resolve(store.deleteRoom(room.code)).catch(() => {});
    io.to(tvRoomName(room.code)).emit('no_session');
    for (const p of room.players.values()) {
      await Promise.resolve(store.deletePlayerSession(p.token)).catch(() => {});
      for (const sid of p.sockets) {
        const s = io.sockets.sockets.get(sid);
        if (s) {
          s.emit('kicked', reason);
          s.disconnect(true);
        }
      }
    }
  }

  async function newRoomCode() {
    for (let i = 0; i < 50; i++) {
      let code = '';
      for (let j = 0; j < 4; j++) code += CODE_ALPHABET[crypto.randomInt(CODE_ALPHABET.length)];
      if (!liveRooms.has(code) && !(await store.getRoom(code))) return code;
    }
    throw new Error('Could not allocate a room code.');
  }

  async function createRoom(gameId) {
    const mod = getGame(gameId);
    if (!mod) throw Object.assign(new Error('Unknown game.'), { status: 400, expose: true });
    const code = await newRoomCode();
    const room = {
      code,
      gameId,
      createdAt: Date.now(),
      tvToken: null,
      phase: 'lobby',
      options: Object.fromEntries(mod.meta.optionDefs.map((o) => [o.key, o.default])),
      gameState: null,
      players: new Map(),
      tvSockets: new Set(),
      timerHandle: null,
      persistChain: Promise.resolve(),
    };
    liveRooms.set(code, room);
    return room;
  }

  // -------------------------------------------------------------------------
  // Timers
  // -------------------------------------------------------------------------

  function clearRoomTimer(room) {
    if (room.timerHandle) {
      clearTimeout(room.timerHandle);
      room.timerHandle = null;
    }
  }

  function syncTimer(room) {
    clearRoomTimer(room);
    const st = room.gameState;
    if (!st || room.phase !== 'playing' || st.ended) return;
    const t = st.timer;
    if (!t || t.paused || !t.endsAt) return;
    const delay = Math.max(0, t.endsAt - Date.now());
    room.timerHandle = setTimeout(async () => {
      room.timerHandle = null;
      try {
        const live = liveRooms.get(room.code);
        if (!live || live.phase !== 'playing') return;
        const st2 = live.gameState;
        if (!st2 || st2.ended) return;
        const tt = st2.timer;
        if (!tt || tt.paused || !tt.endsAt || Date.now() < tt.endsAt - 30) {
          syncTimer(live);
          return;
        }
        const mod = getGame(live.gameId);
        mod.onTimer(st2, Date.now());
        await finalizeAndBroadcast(live);
      } catch (err) {
        logErr('[timer]', err);
      }
    }, delay + 20);
    if (typeof room.timerHandle.unref === 'function') room.timerHandle.unref();
  }

  async function finalizeAndBroadcast(room) {
    const st = room.gameState;
    if (st && st.ended && room.phase !== 'ended') room.phase = 'ended';
    syncTimer(room);
    persist(room);
    await broadcastAll(room);
  }

  // -------------------------------------------------------------------------
  // Views / payloads
  // -------------------------------------------------------------------------

  function joinUrlsFor(code) {
    const urls = [];
    if (process.env.PUBLIC_URL) {
      urls.push(`${process.env.PUBLIC_URL.replace(/\/$/, '')}/?room=${code}`);
    } else {
      for (const ip of lanAddresses()) urls.push(`http://${ip}:${advertisedPort}/?room=${code}`);
    }
    return urls;
  }

  function buildPlayerPayload(room, playerId) {
    const mod = getGame(room.gameId);
    const p = room.players.get(playerId);
    const list = [...room.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const now = Date.now();
    const allDrawn = list.length > 0 && list.every((x) => x.drawn);
    const base = {
      code: room.code,
      gameId: room.gameId,
      gameTitle: mod.meta.title,
      phase: room.phase,
      you: { id: p.id, name: p.name, isHost: !!p.isHost },
      players: list.map((x) => ({
        id: x.id,
        name: x.name,
        isHost: !!x.isHost,
        drawn: !!x.drawn,
        isYou: x.id === playerId,
      })),
      playerCount: list.length,
      minPlayers: mod.meta.minPlayers,
      maxPlayers: mod.meta.maxPlayers,
      options: room.options,
      optionDefs: mod.meta.optionDefs,
      canStart: list.length >= mod.meta.minPlayers && list.length <= mod.meta.maxPlayers,
      allDrawn,
      undrawnCount: list.filter((x) => !x.drawn).length,
    };
    let view = null;
    if (room.gameState) {
      const ctx = {
        phase: room.phase,
        drawn: !!p.drawn,
        drawnCount: list.filter((x) => x.drawn).length,
        totalPlayers: list.length,
        now,
      };
      view = mod.playerView(room.gameState, playerId, ctx);
    }
    return { room: base, view, serverNow: now };
  }

  function buildTvPayload(room) {
    const mod = getGame(room.gameId);
    const list = [...room.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
    const now = Date.now();
    const base = {
      code: room.code,
      gameId: room.gameId,
      gameTitle: mod.meta.title,
      phase: room.phase,
      players: list.map((x) => ({ name: x.name, isHost: !!x.isHost, drawn: !!x.drawn })),
      playerCount: list.length,
      minPlayers: mod.meta.minPlayers,
      maxPlayers: mod.meta.maxPlayers,
      options: room.options,
      joinUrls: joinUrlsFor(room.code),
      publicUrl: process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/$/, '') : null,
    };
    let view = null;
    if (room.gameState) {
      const ctx = {
        phase: room.phase,
        drawnCount: list.filter((x) => x.drawn).length,
        totalPlayers: list.length,
        now,
      };
      view = mod.publicView(room.gameState, ctx);
    }
    return { room: base, view, serverNow: now };
  }

  async function broadcastAll(room) {
    io.to(tvRoomName(room.code)).emit('tv:state', buildTvPayload(room));
    for (const p of room.players.values()) {
      if (p.sockets.size === 0) continue;
      const payload = buildPlayerPayload(room, p.id);
      for (const sid of p.sockets) io.to(sid).emit('state', payload);
    }
  }

  // -------------------------------------------------------------------------
  // Membership helpers
  // -------------------------------------------------------------------------

  async function removePlayer(room, player, { notify = true, message = '' } = {}) {
    room.players.delete(player.id);
    await Promise.resolve(store.deletePlayerSession(player.token)).catch(() => {});
    for (const sid of player.sockets) {
      const s = io.sockets.sockets.get(sid);
      if (s) {
        if (notify) s.emit('kicked', message || 'You were removed from the room.');
        s.disconnect(true);
      }
    }
    if (player.isHost) {
      const next = [...room.players.values()].sort((a, b) => a.joinedAt - b.joinedAt)[0];
      if (next) next.isHost = true;
    }
    persist(room);
  }

  function findPlayerByToken(room, token) {
    for (const p of room.players.values()) if (p.token === token) return p;
    return null;
  }

  async function authPlayer(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies.dp_player;
    if (!token) return null;
    const sess = await store.getPlayerSession(token);
    if (!sess) return null;
    const room = await getRoom(sess.roomCode);
    if (!room) return null;
    const player = room.players.get(sess.playerId);
    if (!player || player.token !== token) return null;
    return { token, room, player };
  }

  async function authTv(req) {
    const cookies = parseCookies(req.headers.cookie);
    const token = cookies.dp_tv;
    if (!token) return null;
    const roomCode = await store.getTvSession(token);
    if (!roomCode) return null;
    const room = await getRoom(roomCode);
    if (!room || room.tvToken !== token) return null;
    return { token, room };
  }

  // -------------------------------------------------------------------------
  // HTTP API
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

  const api = express.Router();

  api.get('/health', (req, res) => {
    res.json({ ok: true, app: 'dp-party', mode: basePath ? 'vercel' : 'local', now: Date.now() });
  });

  api.get('/games', (req, res) => {
    res.json({ games: listGameMetas() });
  });

  api.get(
    '/qr',
    wrap(async (req, res) => {
      const data = String(req.query.data || '');
      const size = Math.min(600, Math.max(120, Number(req.query.size) || 280));
      if (!data || data.length > 500) {
        res.status(400).end();
        return;
      }
      const svg = await QRCode.toString(data, {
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

  // TV (laptop connected to the TV) creates a room and receives an HttpOnly TV cookie.
  api.post(
    '/tv/room',
    wrap(async (req, res) => {
      const gameId = String(req.body?.gameId || '');
      const mod = getGame(gameId);
      if (!mod) {
        res.status(400).json({ ok: false, error: 'Unknown game.' });
        return;
      }
      // Clean up a previous empty room owned by this TV cookie.
      const prev = await authTv(req);
      if (prev && prev.room.players.size === 0 && prev.room.phase === 'lobby') {
        await deleteRoom(prev.room);
      }
      const room = await createRoom(gameId);
      const tvToken = randomToken();
      room.tvToken = tvToken;
      await store.putTvSession(tvToken, room.code);
      persist(room);
      setAuthCookie(req, res, 'dp_tv', tvToken);
      res.json({ ok: true, roomCode: room.code, gameId });
    }),
  );

  api.post(
    '/tv/close',
    wrap(async (req, res) => {
      const tv = await authTv(req);
      if (!tv) {
        res.json({ ok: true });
        return;
      }
      if (tv.room.phase !== 'lobby') {
        res.status(409).json({ ok: false, error: 'A game is in progress. Finish or finish the night before closing the room.' });
        return;
      }
      await deleteRoom(tv.room);
      await Promise.resolve(store.deleteTvSession(tv.token)).catch(() => {});
      clearAuthCookie(req, res, 'dp_tv');
      res.json({ ok: true });
    }),
  );

  // Player joins with room code + name. Identity is an HttpOnly cookie — there are
  // no player URLs, so nobody can open someone else's page by guessing a link.
  api.post(
    '/join',
    wrap(async (req, res) => {
      const code = normalizeCode(req.body?.code);
      const name = normalizeName(req.body?.name);
      if (!name) {
        res.status(400).json({ ok: false, error: 'Please enter your name.' });
        return;
      }
      const room = await getRoom(code);
      if (!room) {
        res.status(404).json({ ok: false, error: 'Room not found. Check the code shown on the TV.' });
        return;
      }
      const mod = getGame(room.gameId);

      // Already in this room with a valid cookie? Return the existing seat.
      const existing = await authPlayer(req);
      if (existing && existing.room.code === room.code) {
        res.json({ ok: true, roomCode: room.code, gameId: room.gameId, phase: room.phase, resumed: true });
        return;
      }
      if (existing) {
        if (existing.room.phase === 'lobby' || existing.room.phase === 'ended') {
          await removePlayer(existing.room, existing.player, { notify: false });
        } else {
          res.status(409).json({ ok: false, error: 'You are already playing in another room.' });
          return;
        }
      }

      if (room.phase !== 'lobby') {
        res.status(409).json({
          ok: false,
          error: "That game has already started. You can join when the host starts a new game from the TV.",
        });
        return;
      }
      if (room.players.size >= mod.meta.maxPlayers) {
        res.status(409).json({ ok: false, error: `This room is full (max ${mod.meta.maxPlayers} players).` });
        return;
      }
      if ([...room.players.values()].some((p) => p.name.toLowerCase() === name.toLowerCase())) {
        res.status(409).json({ ok: false, error: 'That name is already taken in this room. Try another.' });
        return;
      }

      const id = crypto.randomUUID();
      const token = randomToken();
      const player = {
        id,
        name,
        token,
        isHost: room.players.size === 0,
        drawn: false,
        joinedAt: Date.now(),
        sockets: new Set(),
      };
      room.players.set(id, player);
      await store.putPlayerSession(token, { roomCode: room.code, playerId: id });
      setAuthCookie(req, res, 'dp_player', token);
      log(`[join] ${name} joined ${room.code} (${room.players.size}/${mod.meta.maxPlayers})`);
      await broadcastAll(room);
      res.json({ ok: true, roomCode: room.code, gameId: room.gameId, phase: room.phase });
    }),
  );

  api.post(
    '/leave',
    wrap(async (req, res) => {
      const auth = await authPlayer(req);
      if (auth) {
        const { room, player } = auth;
        if (room.phase === 'dealing' || room.phase === 'playing') {
          res.status(409).json({ ok: false, error: 'You cannot leave in the middle of a game.' });
          return;
        }
        await removePlayer(room, player, { notify: false });
        await broadcastAll(room);
      }
      clearAuthCookie(req, res, 'dp_player');
      res.json({ ok: true });
    }),
  );

  app.use(`${basePath}/api`, api);
  app.use(`${basePath}/api`, (err, req, res, next) => {
    if (err?.type === 'entity.parse.failed' || err instanceof SyntaxError) {
      res.status(400).json({ ok: false, error: 'Invalid JSON body.' });
      return;
    }
    next(err);
  });

  // -------------------------------------------------------------------------
  // Static hosting (local mode). On Vercel, static files are served by the CDN.
  // -------------------------------------------------------------------------

  if (serveStatic) {
    app.get('/tv', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'tv.html')));
    app.use(
      express.static(PUBLIC_DIR, {
        etag: true,
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js') || filePath.endsWith('.html')) {
            res.setHeader('Cache-Control', 'no-cache');
          }
        },
      }),
    );
    app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
  }

  // -------------------------------------------------------------------------
  // Host actions
  // -------------------------------------------------------------------------

  async function handleHost(room, playerId, action) {
    const mod = getGame(room.gameId);
    const host = room.players.get(playerId);
    if (!host || !host.isHost) return { ok: false, error: 'Only the host can do that.' };
    const type = action?.type;

    if (type === 'setOption') {
      if (room.phase !== 'lobby') return { ok: false, error: 'Options can only be changed in the lobby.' };
      const def = mod.meta.optionDefs.find((o) => o.key === action.key);
      if (!def) return { ok: false, error: 'Unknown option.' };
      let value = action.value;
      if (def.type === 'select') {
        value = Number(value);
        if (!def.choices.some((c) => c.value === value)) return { ok: false, error: 'Invalid option value.' };
      }
      room.options[def.key] = value;
      return { ok: true };
    }

    if (type === 'removePlayer') {
      if (room.phase !== 'lobby') return { ok: false, error: 'Players can only be removed in the lobby.' };
      const target = room.players.get(action.playerId);
      if (!target) return { ok: false, error: 'Player not found.' };
      if (target.id === playerId) return { ok: false, error: 'You cannot remove yourself. Use "Leave room".' };
      await removePlayer(room, target, { notify: true, message: 'The host removed you from the room.' });
      return { ok: true };
    }

    if (type === 'start') {
      if (room.phase !== 'lobby') return { ok: false, error: 'The game has already started.' };
      const list = [...room.players.values()].sort((a, b) => a.joinedAt - b.joinedAt);
      if (list.length < mod.meta.minPlayers) {
        return { ok: false, error: `Need at least ${mod.meta.minPlayers} players to start (currently ${list.length}).` };
      }
      if (list.length > mod.meta.maxPlayers) {
        return { ok: false, error: `Too many players (max ${mod.meta.maxPlayers}).` };
      }
      const now = Date.now();
      room.gameState = mod.createGame({
        players: list.map((p) => ({ id: p.id, name: p.name })),
        options: { ...room.options },
        now,
      });
      room.phase = 'dealing';
      for (const p of room.players.values()) p.drawn = false;
      return { ok: true };
    }

    if (type === 'revealAll') {
      if (room.phase !== 'dealing') return { ok: false, error: 'Not in the card-draw phase.' };
      for (const p of room.players.values()) p.drawn = true;
      return { ok: true };
    }

    if (type === 'begin') {
      if (room.phase !== 'dealing') return { ok: false, error: 'Not in the card-draw phase.' };
      const undrawn = [...room.players.values()].filter((p) => !p.drawn).length;
      if (undrawn > 0) {
        return { ok: false, error: `Waiting for ${undrawn} player${undrawn > 1 ? 's' : ''} to draw their card.` };
      }
      mod.beginRound1(room.gameState, Date.now());
      room.phase = 'playing';
      return { ok: true };
    }

    if (type === 'pause' || type === 'resume' || type === 'endRound') {
      if (room.phase !== 'playing') return { ok: false, error: 'The game is not running.' };
      return mod.handleHostAction(room.gameState, { type }, Date.now());
    }

    if (type === 'rematch') {
      if (room.phase !== 'ended') return { ok: false, error: 'The current game is still in progress.' };
      room.phase = 'lobby';
      room.gameState = null;
      for (const p of room.players.values()) p.drawn = false;
      return { ok: true };
    }

    return { ok: false, error: 'Unknown host action.' };
  }

  // -------------------------------------------------------------------------
  // Socket.IO
  // -------------------------------------------------------------------------

  function attachSocketHandlers() {
    io.on('connection', async (socket) => {
      try {
        const cookies = parseCookies(socket.handshake.headers.cookie);

        // TV connection?
        const tvToken = cookies.dp_tv;
        if (tvToken) {
          const roomCode = await store.getTvSession(tvToken);
          if (roomCode) {
            const room = await getRoom(roomCode);
            if (room && room.tvToken === tvToken) {
              socket.join(tvRoomName(room.code));
              room.tvSockets.add(socket.id);
              socket.emit('tv:state', buildTvPayload(room));
              socket.on('disconnect', () => {
                room.tvSockets.delete(socket.id);
              });
              return;
            }
          }
        }

        // Player connection?
        const playerToken = cookies.dp_player;
        if (playerToken) {
          const auth = await authPlayerFromToken(playerToken);
          if (auth) {
            const { room, player } = auth;
            player.sockets.add(socket.id);
            socket.emit('state', buildPlayerPayload(room, player.id));

            const withAuth = async () => {
              const fresh = await authPlayerFromToken(playerToken);
              return fresh && fresh.room.code === room.code ? fresh : null;
            };

            socket.on('draw', async (cb) => {
              const ack = typeof cb === 'function' ? cb : () => {};
              try {
                const fresh = await withAuth();
                if (!fresh) {
                  ack({ ok: false, error: 'Your seat is no longer available. Please rejoin.' });
                  return;
                }
                const { room: r, player: p } = fresh;
                if (r.phase !== 'dealing') {
                  ack({ ok: false, error: 'Cards are not being drawn right now.' });
                  return;
                }
                if (!p.drawn) {
                  p.drawn = true;
                  persist(r);
                  await broadcastAll(r);
                }
                ack({ ok: true });
              } catch (err) {
                logErr('[draw]', err);
                ack({ ok: false, error: 'Could not draw the card. Try again.' });
              }
            });

            socket.on('action', async (action, cb) => {
              const ack = typeof cb === 'function' ? cb : () => {};
              try {
                const fresh = await withAuth();
                if (!fresh) {
                  ack({ ok: false, error: 'Your seat is no longer available. Please rejoin.' });
                  return;
                }
                const { room: r, player: p } = fresh;
                if (r.phase !== 'playing' || !r.gameState || r.gameState.ended) {
                  ack({ ok: false, error: 'The game is not running.' });
                  return;
                }
                const mod = getGame(r.gameId);
                const result = mod.handleAction(r.gameState, p.id, action, Date.now());
                if (!result.ok) {
                  ack(result);
                  return;
                }
                await finalizeAndBroadcast(r);
                ack({ ok: true });
              } catch (err) {
                logErr('[action]', err);
                ack({ ok: false, error: 'Something went wrong with that action.' });
              }
            });

            socket.on('host', async (action, cb) => {
              const ack = typeof cb === 'function' ? cb : () => {};
              try {
                const fresh = await withAuth();
                if (!fresh) {
                  ack({ ok: false, error: 'Your seat is no longer available. Please rejoin.' });
                  return;
                }
                const { room: r, player: p } = fresh;
                const result = await handleHost(r, p.id, action);
                if (!result.ok) {
                  ack(result);
                  return;
                }
                await finalizeAndBroadcast(r);
                ack({ ok: true });
              } catch (err) {
                logErr('[host]', err);
                ack({ ok: false, error: 'Something went wrong with that host action.' });
              }
            });

            socket.on('disconnect', () => {
              player.sockets.delete(socket.id);
            });
            return;
          }
        }

        socket.emit('no_session');
      } catch (err) {
        logErr('[socket]', err);
        socket.emit('no_session');
      }
    });
  }

  async function authPlayerFromToken(token) {
    const sess = await store.getPlayerSession(token);
    if (!sess) return null;
    const room = await getRoom(sess.roomCode);
    if (!room) return null;
    const player = room.players.get(sess.playerId);
    if (!player || player.token !== token) return null;
    return { room, player };
  }

  attachSocketHandlers();

  // Periodic cleanup of abandoned rooms.
  const cleanupTimer = setInterval(async () => {
    const now = Date.now();
    for (const room of [...liveRooms.values()]) {
      const anyOnline = room.tvSockets.size > 0 || [...room.players.values()].some((p) => p.sockets.size > 0);
      if (!anyOnline && now - room.createdAt > ROOM_TTL_MS) {
        await deleteRoom(room, 'Room expired.');
      }
    }
  }, 15 * 60 * 1000);
  if (typeof cleanupTimer.unref === 'function') cleanupTimer.unref();

  async function close() {
    clearInterval(cleanupTimer);
    for (const room of liveRooms.values()) clearRoomTimer(room);
    await new Promise((resolve) => io.close(() => resolve()));
    if (httpServer.listening) await new Promise((resolve) => httpServer.close(() => resolve()));
  }

  return { app, httpServer, io, store, close, liveRooms };
}

export { parseCookies };
