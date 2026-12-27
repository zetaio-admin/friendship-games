// Standalone server entry point (`npm start` → http://localhost:3000, or Hetzner VPS)
import os from 'node:os';
import { createAppServer } from './src/server.js';

const port = Number(process.env.PORT) || 3000;
const host = process.env.HOST || '0.0.0.0';
const { httpServer, store, close, rehydrateOpenRooms } = createAppServer({ port });

await rehydrateOpenRooms();

httpServer.listen(port, host, () => {
  const lan = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) lan.push(a.address);
    }
  }
  const adminKey = process.env.ADMIN_KEY ? '(from ADMIN_KEY)' : 'dev-admin';
  const db =
    store.constructor.name === 'SqliteStore'
      ? `SQLite (${store.path})`
      : store.constructor.name === 'UpstashStore'
        ? 'Upstash Redis'
        : 'in-memory (set SQLITE_PATH=./data/friendship-games.db to persist)';
  const lines = [
    '',
    '  FRIENDSHIP GAMES',
    `  Landing page:                     http://localhost:${port}/`,
    `  Host dashboard (create session):  http://localhost:${port}/host`,
    `  TV screen (laptop → TV):          http://localhost:${port}/tv`,
    `  Player phone (join):              http://localhost:${port}/play`,
    `  Admin console (keys/points):      http://localhost:${port}/admin   key: ${adminKey}`,
    ...lan.map((ip) => `  On your Wi-Fi:                    http://${ip}:${port}/  (players: /play)`),
    `  Database: ${db}`,
    '',
  ];
  console.log(lines.join('\n'));
});

let shuttingDown = false;
async function shutdown(signal) {
  if (shuttingDown) return;
  shuttingDown = true;
  console.log(`\n  [server] ${signal} received — flushing rooms and shutting down…`);
  const hardExit = setTimeout(() => process.exit(1), 10000);
  if (typeof hardExit.unref === 'function') hardExit.unref();
  try {
    await close();
  } catch (err) {
    console.error('  [server] shutdown error:', err);
  }
  process.exit(0);
}

process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGINT', () => shutdown('SIGINT'));
