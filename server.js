// Local entry point: `npm start` → http://localhost:3000
import os from 'node:os';
import { createAppServer } from './src/server.js';

const port = Number(process.env.PORT) || 3000;
const { httpServer } = createAppServer({ port });

httpServer.listen(port, '0.0.0.0', () => {
  const lan = [];
  for (const list of Object.values(os.networkInterfaces())) {
    for (const a of list || []) {
      if (a.family === 'IPv4' && !a.internal) lan.push(a.address);
    }
  }
  const adminKey = process.env.ADMIN_KEY ? '(from ADMIN_KEY)' : 'dev-admin';
  const db = process.env.UPSTASH_REDIS_REST_URL || process.env.KV_REST_API_URL ? 'Upstash Redis' : 'in-memory (set UPSTASH_REDIS_REST_URL/TOKEN to persist)';
  const lines = [
    '',
    "  FRIENDSHIP GAMES",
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
