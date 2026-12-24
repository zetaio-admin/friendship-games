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
  const lines = [
    '',
    "  DEVIL'S PLAN PARTY — The Virus Game",
    `  TV screen (open on the laptop connected to your TV):  http://localhost:${port}/tv`,
    `  Phone (this computer):                                 http://localhost:${port}/`,
    ...lan.map((ip) => `  Phone (same Wi-Fi):                                    http://${ip}:${port}/`),
    '',
    '  Tip: cast or mirror this laptop to the TV, open /tv in fullscreen (F), and let players scan the QR.',
    '',
  ];
  console.log(lines.join('\n'));
});
