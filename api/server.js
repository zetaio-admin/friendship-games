// Vercel Function entry point — serves the HTTP API and Socket.IO WebSockets.
// Vercel serves static files from /public and routes /api/server/* here.
// The Socket.IO client must use path '/api/server/socket.io' and transports: ['websocket']
// (the client detects the base path automatically; see public/js/shared/api.js).
import { createAppServer } from '../src/server.js';

const { httpServer } = createAppServer({
  basePath: '/api/server',
  serveStatic: false,
  quiet: true,
});

export default httpServer;
