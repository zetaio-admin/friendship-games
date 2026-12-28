import test from 'node:test';
import assert from 'node:assert/strict';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

async function startEnv(extraEnv = {}) {
  const saved = {};
  for (const [k, v] of Object.entries(extraEnv)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k];
    else process.env[k] = v;
  }
  const srv = createAppServer({ store: new MemoryStore(), quiet: true, disableLifecycleTimer: true });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const port = srv.httpServer.address().port;
  const url = `http://127.0.0.1:${port}`;
  return {
    srv,
    url,
    async close() {
      await srv.close();
      for (const [k, v] of Object.entries(saved)) {
        if (v === undefined) delete process.env[k];
        else process.env[k] = v;
      }
    },
  };
}

test('Phase 1 Google Meet Add-on routes serve Meet SDK shells with OWASP & Meet framing CSP headers', async () => {
  const env = await startEnv({ GOOGLE_CLOUD_PROJECT_NUMBER: '123456789012' });
  try {
    const cfgRes = await fetch(`${env.url}/api/embed/config`);
    assert.equal(cfgRes.status, 200);
    const cfg = await cfgRes.json();
    assert.equal(cfg.ok, true);
    assert.equal(cfg.meet.cloudProjectNumber, '123456789012');
    assert.equal(cfg.meet.configured, true);

    for (const route of ['/embed/meet/sidepanel', '/embed/meet/mainstage']) {
      const res = await fetch(`${env.url}${route}`);
      assert.equal(res.status, 200, `expected 200 on ${route}`);
      assert.equal(res.headers.get('x-content-type-options'), 'nosniff');
      const csp = res.headers.get('content-security-policy') || '';
      assert.match(csp, /frame-ancestors 'self' https:\/\/meet\.google\.com/);
      assert.match(csp, /https:\/\/www\.gstatic\.com/);
      const html = await res.text();
      assert.match(html, /gstatic\.com\/meetjs\/addons\/1\.1\.0\/meet\.addons\.js/);
    }
  } finally {
    await env.close();
  }
});

test('Phase 1 /api/embed/config marks meet.configured false when GOOGLE_CLOUD_PROJECT_NUMBER is unset', async () => {
  const env = await startEnv({ GOOGLE_CLOUD_PROJECT_NUMBER: undefined });
  try {
    const res = await fetch(`${env.url}/api/embed/config`);
    assert.equal(res.status, 200);
    const json = await res.json();
    assert.equal(json.ok, true);
    assert.equal(json.meet.configured, false);
    assert.equal(json.meet.cloudProjectNumber, '');
  } finally {
    await env.close();
  }
});
