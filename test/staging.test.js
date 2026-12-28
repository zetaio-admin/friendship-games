import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');

test('APP_ENV=staging sets X-Robots-Tag noindex, reports env=staging in health, and blocks bulk email blasts', async () => {
  const prevEnv = process.env.APP_ENV;
  const prevAdmin = process.env.ADMIN_KEY;
  process.env.APP_ENV = 'staging';
  process.env.ADMIN_KEY = 'staging-test-key';

  const app = createAppServer({ store: new MemoryStore() });
  const port = await new Promise((resolve) => {
    app.httpServer.listen(0, '127.0.0.1', () => resolve(app.httpServer.address().port));
  });
  const base = `http://127.0.0.1:${port}`;

  try {
    const hRes = await fetch(`${base}/api/health`);
    assert.equal(hRes.status, 200);
    assert.equal(hRes.headers.get('x-robots-tag'), 'noindex, nofollow');
    assert.equal(hRes.headers.get('x-whisoo-env'), 'staging');
    const hJson = await hRes.json();
    assert.equal(hJson.env, 'staging');

    // Log in as admin
    const login = await fetch(`${base}/api/admin/login`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ key: 'staging-test-key' }),
    });
    assert.equal(login.status, 200);
    const cookie = login.headers.get('set-cookie')?.split(';')[0] || '';

    // Bulk campaign send MUST be blocked on staging
    const bulk = await fetch(`${base}/api/admin/campaigns/send`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', Cookie: cookie },
      body: JSON.stringify({ templateId: 'new-game', segment: 'all_optin', vars: {} }),
    });
    assert.equal(bulk.status, 403);
    const bulkJson = await bulk.json();
    assert.match(bulkJson.error, /disabled on staging/i);
  } finally {
    app.httpServer.close();
    if (prevEnv === undefined) delete process.env.APP_ENV;
    else process.env.APP_ENV = prevEnv;
    if (prevAdmin === undefined) delete process.env.ADMIN_KEY;
    else process.env.ADMIN_KEY = prevAdmin;
  }
});

test('public marketing and landing pages contain no unshipped Zoom/Meet/Teams claims', () => {
  for (const rel of ['public/marketing.html', 'public/index.html', 'public/brand/WHISOO-AGENT-BRIEF.md']) {
    const txt = fs.readFileSync(path.join(ROOT, rel), 'utf8');
    assert.equal(/\b(zoom|google meet|microsoft teams|meet,\s*or teams)\b/i.test(txt), false, `${rel} should not mention Zoom/Meet/Teams`);
  }
});
