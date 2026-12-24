// Vercel Function entry — serves the HTTP API and Socket.IO WebSockets for every game.
// Vercel serves static files from /public and routes /api/server/* here.
// The browser clients auto-detect this base path (public/js/shared/conn.js):
// API at /api/server/api/*, Socket.IO at /api/server/socket.io with transports: ['websocket'].
import { createAppServer } from '../src/server.js';

const { httpServer } = createAppServer({
  basePath: '/api/server',
  serveStatic: false,
  quiet: true,
});

export default httpServer;
