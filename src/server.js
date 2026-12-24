// Platform server: sessions + global users/points + host dashboard + admin API +
// realtime game rooms (in-memory live rooms written through to the KV database).
// Works stand-alone (`npm start`) and as a Vercel WebSocket Function (api/server.js).

import express from 'express';
import { createServer } from 'node:http';
import { Server } from 'socket.io';
import crypto from 'node:crypto';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import QRCode from 'qrcode';
import { createStoreFromEnv } from './core/store.js';
import { Data, randomCode, randomToken, publicUser } from './core/data.js';
import { getGame, listGameMetas } from './games.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PUBLIC_DIR = path.join(__dirname, '..', 'public');
const NAME_MAX = 24;
const USER_COOKIE_MS = 365 * 24 * 60 * 60 * 1000;
const HOST_COOKIE_MS = 7 * 24 * 60 * 60 * 1000;
const ADMIN_COOKIE_MS = 2 * 24 * 60 * 60 * 1000;
const MAX_STARTING_POINTS = 1_000_000;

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

// ---------------------------------------------------------------------------
// Server factory
// ---------------------------------------------------------------------------

export function createAppServer(options = {}) {
  const basePath = String(options.basePath || '').replace(/\/+$/, '');
  const store = options.store || createStoreFromEnv();
  const data = new Data(store);
  const serveStatic = options.serveStatic !== false;
  const quiet = !!options.quiet;
  const advertisedPort = options.port || process.env.PORT || 3000;
  const adminKey = process.env.ADMIN_KEY || 'dev-admin';

  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', true);
  app.use(express.json({ limit: '32kb' }));

  const httpServer = createServer(app);
  const io = new Server(httpServer, {
    path: `${basePath}/socket.io`,
    serveClient: false,
    cors: options.cors,
  });

  const liveRooms = new Map(); // code -> live room (runtime + game state)
  const log = (...args) => {
    if (!quiet) console.log(...args);
  };
  const logErr = (...args) => console.error(...args);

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
      phase: room.phase,
      options: { ...room.options },
      gameState: room.gameState,
      settled: !!room.settled,
      players: [...room.players.values()].map((p) => ({ id: p.id, name: p.name, drawn: !!p.drawn })),
    };
  }

  function hydrateRoom(snap) {
    return {
      code: snap.code,
      gameId: snap.gameId,
      sessionId: snap.sessionId,
      phase: snap.phase,
      options: { ...(snap.options || {}) },
      gameState: snap.gameState || null,
      settled: !!snap.settled,
      players: new Map((snap.players || []).map((p) => [p.id, { id: p.id, name: p.name, drawn: !!p.drawn }])),
      timerHandle: null,
      persistChain: Promise.resolve(),
    };
  }

  function persistRoom(room) {
    room.persistChain = room.persistChain
      .then(() => data.saveRoomSnapshot(room.code, serializeRoom(room)).catch((err) => logErr('[store] room save failed:', err.message)))
      .catch(() => {});
    return room.persistChain;
  }

  async function getLiveRoom(code) {
    if (!code) return null;
    let room = liveRooms.get(code);
    if (room) return room;
    const snap = await data.getRoomSnapshot(code);
    if (!snap) return null;
    room = hydrateRoom(snap);
    liveRooms.set(code, room);
    syncTimer(room);
    return room;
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
        const live = await getLiveRoom(room.code);
        if (!live || live.phase !== 'playing') return;
        const st2 = live.gameState;
        if (!st2 || st2.ended) return;
        const tt = st2.timer;
        if (!tt || tt.paused || !tt.endsAt || Date.now() < tt.endsAt - 30) {
          syncTimer(live);
          return;
        }
        getGame(live.gameId).onTimer(st2, Date.now());
        await afterRoomMutation(live);
      } catch (err) {
        logErr('[timer]', err);
      }
    }, delay + 20);
    if (typeof room.timerHandle.unref === 'function') room.timerHandle.unref();
  }

  async function deleteRoom(room) {
    if (!room) return;
    clearRoomTimer(room);
    liveRooms.delete(room.code);
    await data.deleteRoomSnapshot(room.code).catch(() => {});
  }

  async function settleGame(session, room) {
    if (!session || room.settled) return;
    const mod = getGame(room.gameId);
    const res = room.gameState?.result;
    if (!res) return;
    const users = await data.getUsers([...room.players.keys()]);
    const now = Date.now();
    const pointsRows = [];
    for (const userId of room.players.keys()) {
      const user = users.get(userId);
      if (!user) continue;
      const delta = res.points[userId] || 0;
      user.points = (user.points || 0) + delta;
      user.gamesPlayed = (user.gamesPlayed || 0) + 1;
      const row = res.players.find((p) => p.id === userId);
      const teamWon =
        row && ((row.team === 'citizen' && res.winner === 'citizens') || (row.team === 'terrorist' && res.winner === 'terrorists'));
      if (teamWon) user.wins = (user.wins || 0) + 1;
      await data.saveUser(user);
      pointsRows.push({ userId, name: user.name, delta, total: user.points });
    }
    session.history = session.history || [];
    session.history.push({
      id: crypto.randomUUID(),
      gameId: room.gameId,
      title: mod.meta.title,
      finishedAt: now,
      round: res.round,
      winner: res.winner,
      reason: res.reason,
      players: res.players.map((p) => ({
        userId: p.id,
        name: p.name,
        number: p.number,
        role: p.role,
        antibody: !!p.antibody,
        alive: p.alive,
        points: p.points,
      })),
      points: pointsRows,
    });
    if (session.history.length > 50) session.history = session.history.slice(-50);
    room.settled = true;
    await data.saveSession(session);
  }

  async function afterRoomMutation(room) {
    const session = await data.getSession(room.sessionId);
    const st = room.gameState;
    if (st?.ended && room.phase !== 'ended') room.phase = 'ended';
    if (st?.ended && !room.settled && session) await settleGame(session, room);
    if (st?.ended) clearRoomTimer(room);
    else syncTimer(room);
    persistRoom(room);
    if (session) await broadcastSession(session);
  }

  // -------------------------------------------------------------------------
  // Context + payload builders (TV-safe / redacted per audience)
  // -------------------------------------------------------------------------

  async function sessionMembers(session) {
    const ids = session.members || [];
    if (ids.length === 0) return [];
    const users = await data.getUsers(ids);
    return ids.map((id) => users.get(id)).filter((u) => u && u.sessionId === session.id);
  }

  async function getLeaderboard(limit = 50) {
    const users = await data.listUsers();
    return users
      .sort((a, b) => (b.points || 0) - (a.points || 0) || String(a.name).localeCompare(String(b.name)))
      .slice(0, limit)
      .map(publicUser);
  }

  async function loadCtx(session) {
    const members = await sessionMembers(session);
    const leaderboard = await getLeaderboard(50);
    let room = null;
    if (session.gameCode) room = await getLiveRoom(session.gameCode);
    return { session, members, leaderboard, room };
  }

  function roomWrapper(room, mod) {
    return {
      code: room.code,
      gameId: room.gameId,
      gameTitle: mod.meta.title,
      phase: room.phase,
      players: [...room.players.values()].map((p) => ({ name: p.name, drawn: !!p.drawn, isHost: false })),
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
      members: members.map((u) => ({ id: u.id, name: u.name, points: u.points || 0 })),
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
      const pub = st ? mod.publicView(st, ctx) : null;
      game = {
        code: room.code,
        gameId: room.gameId,
        title: mod.meta.title,
        phase: room.phase,
        round: st?.round ?? 0,
        timer: st?.timer ?? null,
        roundMs: st?.roundMs ?? null,
        totalPlayers: list.length,
        drawnCount,
        allDrawn: list.length > 0 && drawnCount === list.length,
        players: list.map((p) => ({
          id: p.id,
          name: p.name,
          drawn: !!p.drawn,
          alive: st?.players?.[p.id]?.alive !== false,
          deathRound: st?.players?.[p.id]?.deathRound ?? null,
        })),
        aliveCount: pub?.current?.aliveCount ?? list.length,
        infectedCount: pub?.current?.infectedCount ?? null,
        cureProgress: pub?.current?.cureProgress ?? 0,
        events: pub?.events ?? [],
        ended: !!st?.ended,
        settled: !!room.settled,
        result: st?.ended ? st.result : null,
      };
    }
    const games = listGameMetas().map((m) => ({ ...m, optionDefs: getGame(m.id).meta.optionDefs }));
    return {
      session: {
        id: session.id,
        name: session.name,
        code: session.code,
        hostName: session.hostName,
        status: session.status,
        startingPoints: session.startingPoints,
        defaultGameId: session.defaultGameId || 'virus',
        gameOptions: session.gameOptions || {},
        gameCode: session.gameCode || null,
        createdAt: session.createdAt,
        members: members.map((u) => ({
          id: u.id,
          name: u.name,
          points: u.points || 0,
          gamesPlayed: u.gamesPlayed || 0,
          wins: u.wins || 0,
        })),
        history: (session.history || []).slice().reverse(),
      },
      game,
      games,
      leaderboard: leaderboard.slice(0, 30),
      joinUrls: joinUrlsFor(session.code),
      publicUrl: process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/$/, '') : null,
      serverNow: Date.now(),
    };
  }

  function tvPayloadFrom({ session, members, leaderboard, room }) {
    const base = {
      session: {
        name: session.name,
        code: session.code,
        hostName: session.hostName,
        startingPoints: session.startingPoints,
        memberCount: members.length,
        members: members.map((u) => ({ name: u.name, points: u.points || 0 })),
        history: (session.history || [])
          .slice(-5)
          .reverse()
          .map((h) => ({ title: h.title, winner: h.winner, reason: h.reason, finishedAt: h.finishedAt })),
      },
      leaderboard: leaderboard.slice(0, 10),
      joinUrls: joinUrlsFor(session.code),
      publicUrl: process.env.PUBLIC_URL ? process.env.PUBLIC_URL.replace(/\/$/, '') : null,
      serverNow: Date.now(),
    };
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
    const list = [...room.players.values()];
    const drawnCount = list.filter((p) => p.drawn).length;
    const ctx = { phase: room.phase, drawnCount, totalPlayers: list.length, now: Date.now() };
    const view = mod.publicView(room.gameState, ctx);
    return {
      ...base,
      phase: room.phase,
      game: {
        code: room.code,
        gameId: room.gameId,
        title: mod.meta.title,
        room: roomWrapper(room, mod),
        view,
      },
    };
  }

  function playerPayloadFrom({ session, members, leaderboard, room }, user) {
    const you = publicUser(user);
    const base = {
      session: {
        name: session.name,
        code: session.code,
        startingPoints: session.startingPoints,
        memberCount: members.length,
        members: members.map((u) => ({ id: u.id, name: u.name, points: u.points || 0, isYou: u.id === user.id })),
      },
      you,
      leaderboard: leaderboard.slice(0, 10),
      serverNow: Date.now(),
    };
    if (!room || !session.gameCode) {
      const gameId = session.defaultGameId || 'virus';
      const mod = getGame(gameId);
      return {
        ...base,
        mode: 'waiting',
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
        game: { title: mod.meta.title, phase: room.phase, round: room.gameState?.round ?? 0 },
      };
    }
    const drawnCount = list.filter((p) => p.drawn).length;
    const ctx = {
      phase: room.phase,
      drawn: room.players.get(user.id)?.drawn || false,
      drawnCount,
      totalPlayers: list.length,
      now: Date.now(),
    };
    const view = mod.playerView(room.gameState, user.id, ctx);
    return {
      ...base,
      mode: 'game',
      room: {
        code: room.code,
        gameId: room.gameId,
        gameTitle: mod.meta.title,
        phase: room.phase,
        you: { id: user.id, name: user.name, isHost: false },
        players: list.map((p) => ({
          id: p.id,
          name: p.name,
          isHost: false,
          drawn: !!p.drawn,
          isYou: p.id === user.id,
        })),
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

  async function broadcastSession(session) {
    if (!session) return;
    try {
      const ctx = await loadCtx(session);
      io.to(`host:${session.id}`).emit('host:state', hostPayloadFrom(ctx));
      io.to(`tv:${session.id}`).emit('tv:state', tvPayloadFrom(ctx));
      for (const user of ctx.members) {
        io.to(`user:${user.id}`).emit('player:state', playerPayloadFrom(ctx, user));
      }
    } catch (err) {
      logErr('[broadcast]', err);
    }
  }

  async function sendHostState(socket, session) {
    const ctx = await loadCtx(session);
    socket.emit('host:state', hostPayloadFrom(ctx));
  }

  async function sendPlayerState(socket, session, user) {
    const ctx = await loadCtx(session);
    socket.emit('player:state', playerPayloadFrom(ctx, user));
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
        await data.saveUser(u);
      }
    }
    await data.removeSessionLookups(session);
    io.to(`host:${session.id}`).emit('host:closed', { reason });
    io.to(`tv:${session.id}`).emit('tv:session_closed', { reason });
    for (const u of members) io.to(`user:${u.id}`).emit('session:closed', { reason });
    io.in(`host:${session.id}`).socketsLeave(`host:${session.id}`);
    io.in(`tv:${session.id}`).socketsLeave(`tv:${session.id}`);
    for (const u of members) io.in(`user:${u.id}`).socketsLeave(`user:${u.id}`);

    session.status = 'closed';
    session.closedAt = Date.now();
    if (deleteRecord) await data.deleteSessionRecord(session.id);
    else await data.saveSession(session);
  }

  // -------------------------------------------------------------------------
  // Host actions (dashboard)
  // -------------------------------------------------------------------------

  async function handleHostAction(socket, session, action) {
    const type = action?.type;

    if (type === 'setGameSetup') {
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
      await data.saveSession(session);
      return ok();
    }

    if (type === 'setStartingPoints') {
      if (session.gameCode) return fail('Finish the current game before changing starting points.');
      const n = Number(action.startingPoints);
      if (!Number.isFinite(n) || n < 0 || n > MAX_STARTING_POINTS) {
        return fail(`Starting points must be between 0 and ${MAX_STARTING_POINTS}.`);
      }
      session.startingPoints = Math.trunc(n);
      await data.saveSession(session);
      return ok();
    }

    if (type === 'removeMember') {
      if (session.gameCode) return fail('Members can only be removed between games.');
      const userId = String(action.userId || '');
      if (!session.members.includes(userId)) return fail('That player is not in the session.');
      session.members = session.members.filter((id) => id !== userId);
      const user = await data.getUser(userId);
      if (user && user.sessionId === session.id) {
        user.sessionId = null;
        await data.saveUser(user);
      }
      await data.saveSession(session);
      io.to(`user:${userId}`).emit('session:kicked', { message: `The host removed you from "${session.name}".` });
      io.in(`user:${userId}`).socketsLeave(`user:${userId}`);
      return ok();
    }

    if (type === 'startGame') {
      if (session.gameCode) return fail('A game is already running. Finish it first.');
      const gameId = String(action.gameId || session.defaultGameId || 'virus');
      const mod = getGame(gameId);
      if (!mod) return fail('Unknown game.');
      const members = await sessionMembers(session);
      if (members.length < mod.meta.minPlayers) {
        return fail(`Need at least ${mod.meta.minPlayers} members to start ${mod.meta.title} (currently ${members.length}).`);
      }
      if (members.length > mod.meta.maxPlayers) {
        return fail(`Too many members for ${mod.meta.title} (max ${mod.meta.maxPlayers}). Remove ${members.length - mod.meta.maxPlayers} member(s) first.`);
      }
      const options = { ...(session.gameOptions || {}) };
      for (const def of mod.meta.optionDefs) if (options[def.key] === undefined) options[def.key] = def.default;
      const now = Date.now();
      const state = mod.createGame({ players: members.map((u) => ({ id: u.id, name: u.name })), options, now });
      const code = await newRoomCode();
      const room = {
        code,
        gameId,
        sessionId: session.id,
        phase: 'dealing',
        options,
        gameState: state,
        settled: false,
        players: new Map(members.map((u) => [u.id, { id: u.id, name: u.name, drawn: false }])),
        timerHandle: null,
        persistChain: Promise.resolve(),
      };
      liveRooms.set(code, room);
      session.gameCode = code;
      session.defaultGameId = gameId;
      session.gameOptions = options;
      await data.saveSession(session);
      persistRoom(room);
      log(`[game] ${mod.meta.title} started in session ${session.code} (${members.length} players, room ${code})`);
      return ok();
    }

    if (type === 'revealAll') {
      const room = session.gameCode ? await getLiveRoom(session.gameCode) : null;
      if (!room) return fail('No game is running.');
      if (room.phase !== 'dealing') return fail('Cards are not being drawn right now.');
      for (const p of room.players.values()) p.drawn = true;
      persistRoom(room);
      return ok();
    }

    if (type === 'beginRound1') {
      const room = session.gameCode ? await getLiveRoom(session.gameCode) : null;
      if (!room) return fail('No game is running.');
      if (room.phase !== 'dealing') return fail('Round 1 has already begun.');
      const undrawn = [...room.players.values()].filter((p) => !p.drawn).length;
      if (undrawn > 0) return fail(`Waiting for ${undrawn} player(s) to draw their card.`);
      getGame(room.gameId).beginRound1(room.gameState, Date.now());
      room.phase = 'playing';
      return ok();
    }

    if (type === 'pause' || type === 'resume' || type === 'endRound') {
      const room = session.gameCode ? await getLiveRoom(session.gameCode) : null;
      if (!room) return fail('No game is running.');
      if (room.phase !== 'playing') return fail('The game is not running.');
      const res = getGame(room.gameId).handleHostAction(room.gameState, { type }, Date.now());
      return res.ok ? ok() : res;
    }

    if (type === 'finishGame') {
      if (!session.gameCode) return fail('There is no game to finish.');
      const room = await getLiveRoom(session.gameCode);
      if (room && !room.gameState?.ended) return fail('The game is still in progress.');
      if (room) await deleteRoom(room);
      session.gameCode = null;
      await data.saveSession(session);
      return ok();
    }

    if (type === 'closeSession') {
      if (session.gameCode) {
        const room = await getLiveRoom(session.gameCode);
        if (room && !room.gameState?.ended) return fail('Finish the current game before closing the session.');
      }
      await closeSessionInternal(session, { reason: `${session.hostName} closed the session.` });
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

  async function buildAdminOverview() {
    const [settings, keys, sessions, users] = await Promise.all([
      data.getSettings(),
      data.listKeys(),
      data.listSessions(),
      data.listUsers(),
    ]);
    const rooms = new Map();
    for (const s of sessions) {
      if (s.gameCode) {
        const room = await getLiveRoom(s.gameCode);
        if (room) rooms.set(s.gameCode, room);
      }
    }
    const sessionRows = sessions
      .sort((a, b) => b.createdAt - a.createdAt)
      .map((s) => {
        const room = s.gameCode ? rooms.get(s.gameCode) : null;
        const last = (s.history || []).slice(-1)[0] || null;
        return {
          id: s.id,
          code: s.code,
          name: s.name,
          hostName: s.hostName,
          status: s.status,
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
                round: room.gameState?.round ?? 0,
              }
            : null,
          historyCount: (s.history || []).length,
          lastGame: last ? { title: last.title, winner: last.winner, finishedAt: last.finishedAt } : null,
        };
      });
    return {
      settings,
      keys: keys.slice().sort((a, b) => b.createdAt - a.createdAt),
      sessions: sessionRows,
      users: users.map(publicUser).sort((a, b) => b.points - a.points || a.name.localeCompare(b.name)),
      games: listGameMetas(),
      stats: {
        users: users.length,
        openSessions: sessions.filter((s) => s.status === 'open').length,
        totalGamesPlayed: sessions.reduce((a, s) => a + (s.history || []).length, 0),
        totalPoints: users.reduce((a, u) => a + (u.points || 0), 0),
      },
      serverNow: Date.now(),
    };
  }

  // -------------------------------------------------------------------------
  // HTTP API
  // -------------------------------------------------------------------------

  const api = express.Router();

  api.get('/health', (req, res) => {
    res.json({ ok: true, app: 'dp-party', mode: basePath ? 'vercel' : 'local', store: store.constructor.name, now: Date.now() });
  });

  api.get('/games', (req, res) => {
    res.json({ games: listGameMetas() });
  });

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
      const code = normalizeCode(req.body?.code);
      const name = normalizeName(req.body?.name);
      if (!name) {
        res.status(400).json({ ok: false, error: 'Please enter your name.' });
        return;
      }
      const session = await data.getSessionByCode(code);
      if (!session) {
        res.status(404).json({ ok: false, error: 'Session not found. Check the code shown on the TV or host screen.' });
        return;
      }
      const cookies = parseCookies(req.headers.cookie);
      let user = await data.getUserByToken(cookies.dp_user);

      if (user && user.sessionId === session.id && session.members.includes(user.id)) {
        if (name.toLowerCase() !== user.name.toLowerCase()) {
          const clash = (await sessionMembers(session)).some(
            (m) => m.id !== user.id && m.name.toLowerCase() === name.toLowerCase(),
          );
          if (!clash) {
            user.name = name;
            await data.saveUser(user);
          }
        }
        setAuthCookie(req, res, 'dp_user', user.token, USER_COOKIE_MS);
        await broadcastSession(session);
        res.json({ ok: true, session: { code: session.code, name: session.name }, resumed: true });
        return;
      }

      if (user && user.sessionId && user.sessionId !== session.id) {
        const old = await data.getSession(user.sessionId);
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
          await data.saveSession(old);
          await broadcastSession(old);
        }
        user.sessionId = null;
      }

      const clash = (await sessionMembers(session)).some((m) => m.id !== user?.id && m.name.toLowerCase() === name.toLowerCase());
      if (clash) {
        res.status(409).json({ ok: false, error: 'That name is already taken in this session. Try another.' });
        return;
      }

      if (!user) {
        const settings = await data.getSettings();
        const startPts = Number.isFinite(session.startingPoints) ? session.startingPoints : settings.defaultStartingPoints;
        user = await data.createUser({ name, points: startPts });
        log(`[user] new global user ${user.name} (starting points ${user.points})`);
      } else {
        user.name = name;
      }
      if (!session.members.includes(user.id)) session.members.push(user.id);
      user.sessionId = session.id;
      await data.saveUser(user);
      await data.saveSession(session);
      setAuthCookie(req, res, 'dp_user', user.token, USER_COOKIE_MS);
      log(`[join] ${user.name} → session ${session.code} (${session.members.length} members)`);
      await broadcastSession(session);
      res.json({ ok: true, session: { code: session.code, name: session.name } });
    }),
  );

  // ---- Host creates a session using a special creation UUID --------------------
  api.post(
    '/host/create',
    wrap(async (req, res) => {
      const cookies = parseCookies(req.headers.cookie);
      const existing = await data.getSessionByHostToken(cookies.dp_host);
      if (existing) {
        res.status(409).json({ ok: false, error: 'You already have an open session. Close it before creating a new one.' });
        return;
      }
      const keyId = normalizeUuid(req.body?.creationKey);
      const key = await data.getKey(keyId);
      if (!key || key.revokedAt || key.usedAt) {
        res.status(403).json({ ok: false, error: 'Invalid session creation key. Ask the admin for a fresh key.' });
        return;
      }
      const hostName = normalizeName(req.body?.hostName);
      if (!hostName) {
        res.status(400).json({ ok: false, error: 'Enter your name.' });
        return;
      }
      let sessionName = normalizeName(req.body?.sessionName) || `${hostName}'s game night`;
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
      const session = await data.createSession({
        hostName,
        name: sessionName,
        startingPoints: Math.trunc(startingPoints),
        creationKeyId: key.id,
      });
      key.usedAt = Date.now();
      key.usedBySessionId = session.id;
      await data.saveKey(key);
      setAuthCookie(req, res, 'dp_host', session.hostToken, HOST_COOKIE_MS);
      log(`[session] "${session.name}" created by ${session.hostName} · code ${session.code} · starting points ${session.startingPoints}`);
      res.json({ ok: true, session: { id: session.id, code: session.code, name: session.name } });
    }),
  );

  // ---- Admin API ---------------------------------------------------------------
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
        const created = [];
        for (let i = 0; i < count; i++) created.push(await data.createKey({ label, createdBy: 'admin:' + admin.token.slice(0, 6) }));
        res.json({ ok: true, keys: created });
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
        const user = await data.getUser(String(action.userId || ''));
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
        await data.saveUser(user);
        await broadcastUserSession(user);
        res.json({ ok: true, user: publicUser(user) });
        return;
      }

      if (type === 'deleteUser') {
        const user = await data.getUser(String(action.userId || ''));
        if (!user) {
          res.status(404).json({ ok: false, error: 'User not found.' });
          return;
        }
        if (user.sessionId) {
          const session = await data.getSession(user.sessionId);
          if (session) {
            if (session.gameCode) {
              const room = await getLiveRoom(session.gameCode);
              if (room && room.players.has(user.id) && room.phase !== 'ended') {
                res.status(409).json({ ok: false, error: 'Cannot delete a player during an active game.' });
                return;
              }
            }
            session.members = (session.members || []).filter((id) => id !== user.id);
            await data.saveSession(session);
            io.to(`user:${user.id}`).emit('session:kicked', { message: 'Your player profile was removed by the admin.' });
            io.in(`user:${user.id}`).socketsLeave(`user:${user.id}`);
            await broadcastSession(session);
          }
        }
        await data.deleteUser(user);
        res.json({ ok: true });
        return;
      }

      if (type === 'closeSession' || type === 'deleteSession') {
        const session = await data.getSession(String(action.sessionId || ''));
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
    const session = await data.getSession(user.sessionId);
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
    for (const page of ['play', 'tv', 'host', 'admin']) {
      app.get(`/${page}`, (req, res) => res.sendFile(path.join(PUBLIC_DIR, `${page}.html`)));
    }
    app.use(
      express.static(PUBLIC_DIR, {
        etag: true,
        setHeaders(res, filePath) {
          if (filePath.endsWith('sw.js') || filePath.endsWith('.html')) res.setHeader('Cache-Control', 'no-cache');
        },
      }),
    );
    app.get('/', (req, res) => res.sendFile(path.join(PUBLIC_DIR, 'index.html')));
  }

  // -------------------------------------------------------------------------
  // Socket.IO: players, hosts, TVs
  // -------------------------------------------------------------------------

  async function resolvePlayerSocket(socket) {
    const ud = socket.data.user;
    if (!ud) return null;
    const user = await data.getUserByToken(ud.token);
    if (!user || !user.sessionId) return null;
    const session = await data.getSession(user.sessionId);
    if (!session || session.status !== 'open') return null;
    return { user, session };
  }

  io.on('connection', async (socket) => {
    try {
      const role = socket.handshake.auth?.role || 'player';
      const cookies = parseCookies(socket.handshake.headers.cookie);

      // ---------- HOST DASHBOARD ----------
      if (role === 'host') {
        const token = cookies.dp_host;
        const session = await data.getSessionByHostToken(token);
        if (!session) {
          socket.emit('host:no_session');
          return;
        }
        socket.data.host = { token, sessionId: session.id };
        socket.join(`host:${session.id}`);
        await sendHostState(socket, session);

        socket.on('host:action', async (action, cb) => {
          const ack = typeof cb === 'function' ? cb : () => {};
          try {
            const fresh = await data.getSessionByHostToken(token);
            if (!fresh) {
              ack(fail('This session is no longer open.'));
              return;
            }
            const result = await handleHostAction(socket, fresh, action);
            if (!result.ok) {
              ack(result);
              return;
            }
            if (result.closed) {
              ack(ok());
              return;
            }
            const room = fresh.gameCode ? await getLiveRoom(fresh.gameCode) : null;
            if (room) await afterRoomMutation(room);
            else await broadcastSession(fresh);
            ack(ok());
          } catch (err) {
            logErr('[host:action]', err);
            ack(fail('Something went wrong with that host action.'));
          }
        });
        return;
      }

      // ---------- TV (public display, attaches by session code) ----------
      if (role === 'tv') {
        socket.on('tv:attach', async (payload, cb) => {
          const ack = typeof cb === 'function' ? cb : () => {};
          try {
            const code = normalizeCode(payload?.code);
            const session = await data.getSessionByCode(code);
            if (!session) {
              ack({ ok: false, error: 'Session not found. Check the code on the host dashboard.' });
              return;
            }
            if (socket.data.tvSessionId) socket.leave(`tv:${socket.data.tvSessionId}`);
            socket.data.tvSessionId = session.id;
            socket.join(`tv:${session.id}`);
            const ctx = await loadCtx(session);
            socket.emit('tv:state', tvPayloadFrom(ctx));
            ack({ ok: true, session: { code: session.code, name: session.name } });
          } catch (err) {
            logErr('[tv:attach]', err);
            ack({ ok: false, error: 'Could not attach to that session.' });
          }
        });
        return;
      }

      // ---------- PLAYER PHONE ----------
      let user = await data.getUserByToken(cookies.dp_user);
      let session = user?.sessionId ? await data.getSession(user.sessionId) : null;
      if (user && (!session || session.status !== 'open' || !(session.members || []).includes(user.id))) {
        user.sessionId = null;
        await data.saveUser(user).catch(() => {});
        session = null;
      }
      if (!user || !session) {
        socket.emit('player:no_session');
        return;
      }
      socket.data.user = { token: cookies.dp_user, userId: user.id };
      socket.join(`user:${user.id}`);
      await sendPlayerState(socket, session, user);

      socket.on('game:draw', async (cb) => {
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
          const room = await getLiveRoom(r.session.gameCode);
          if (!room) {
            ack(fail('No game is running right now.'));
            return;
          }
          if (room.phase !== 'dealing') {
            ack(fail('Cards are not being drawn right now.'));
            return;
          }
          const player = room.players.get(r.user.id);
          if (!player) {
            ack(fail('You are not playing in this game.'));
            return;
          }
          if (!player.drawn) {
            player.drawn = true;
            await afterRoomMutation(room);
          }
          ack(ok());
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
          const room = await getLiveRoom(r.session.gameCode);
          if (!room || room.phase !== 'playing' || !room.gameState || room.gameState.ended) {
            ack(fail('The game is not running.'));
            return;
          }
          if (!room.players.has(r.user.id)) {
            ack(fail('You are not playing in this game.'));
            return;
          }
          const mod = getGame(room.gameId);
          const result = mod.handleAction(room.gameState, r.user.id, action, Date.now());
          if (!result.ok) {
            ack(result);
            return;
          }
          await afterRoomMutation(room);
          ack(ok());
        } catch (err) {
          logErr('[game:action]', err);
          ack(fail('Something went wrong with that action.'));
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
          freshSession.members = (freshSession.members || []).filter((id) => id !== freshUser.id);
          freshUser.sessionId = null;
          await data.saveUser(freshUser);
          await data.saveSession(freshSession);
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
    for (const room of liveRooms.values()) clearRoomTimer(room);
    await new Promise((resolve) => io.close(() => resolve()));
    if (httpServer.listening) await new Promise((resolve) => httpServer.close(() => resolve()));
  }

  return { app, httpServer, io, store, data, close, liveRooms };
}

export { parseCookies };
