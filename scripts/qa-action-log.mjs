// Browser QA for the privileged action log + the Virus TV circle roster:
//   admin creates a Virus test room with 8 bots → admin opens the Activity log
//   modal (admin always sees it) → admin shares the log with the host → host
//   dashboard shows the live action log → sharing off hides it again → TV shows
//   the 8 players arranged on a true circle around the round hub (1920×1080 and
//   1366×768).
// Screenshots go to ./qa/action-log (qa/ is git-ignored).
// Usage: node scripts/qa-action-log.mjs
process.env.ADMIN_KEY = 'qa-admin-key';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA_DIR = path.join(__dirname, '..', 'qa', 'action-log');
fs.mkdirSync(QA_DIR, { recursive: true });

const PORT = 3105;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const errors = [];
const log = (...a) => console.log('[qa-log]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout = 9000, label = 'condition') {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try {
      ok = await fn();
    } catch {
      ok = false;
    }
    if (ok) return;
    if (Date.now() - t0 > timeout) throw new Error('Timed out waiting for: ' + label);
    await sleep(100);
  }
}

function attach(page, label) {
  page.on('pageerror', (err) => errors.push(`[pageerror ${label}] ${err.message}`));
  page.on('console', (msg) => {
    if (msg.type() === 'error') errors.push(`[console ${label}] ${msg.text()}`);
  });
  page.on('dialog', (d) => d.accept());
}

const ACTION_RE = /released the virus|shot |used a bullet|investigated|ran a cure research|used a test on themselves|sealed a role guess|gave an antidote/;
const ROLE_RE = /terrorist|ordinary citizen|researcher|journalist|officer|fanatic/i;

async function main() {
  const store = new MemoryStore();
  const srv = createAppServer({
    port: PORT,
    quiet: true,
    store,
    testTiming: { dealStartMs: 350, drawMs: 90, beginRoundMs: 220, tickMs: 140, stepMs: 360 },
  });
  await new Promise((resolve) => srv.httpServer.listen(PORT, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const shot = async (page, name, opts = {}) => {
    await page.screenshot({ path: path.join(QA_DIR, name + '.png'), ...opts });
  };

  try {
    // ---------------- Admin: login + create Virus test room with 8 bots ----------------
    const adminCtx = await browser.newContext({ viewport: { width: 1320, height: 960 } });
    const admin = await adminCtx.newPage();
    attach(admin, 'admin');
    await admin.goto(`${URL}/admin`);
    await admin.waitForSelector('#admin-key');
    await admin.fill('#admin-key', 'qa-admin-key');
    await admin.click('#admin-login button[type=submit]');
    await admin.waitForSelector('#test-form', { timeout: 9000 });
    await admin.selectOption('#test-game', 'virus');
    await admin.selectOption('#test-bots', '8');
    await admin.selectOption('#test-speed', 'fast');
    await admin.click('#test-form button[type=submit]');
    await admin.waitForSelector('.test-room-row', { timeout: 9000 });
    const roomRow = admin.locator('.test-room-row').first();
    const sessionId = await roomRow.getAttribute('data-test-room');
    const code = (await roomRow.locator('.pill.blue').textContent()).trim();
    log('room', code, sessionId);

    // Host dashboard opens in the same admin browser context (testSession set dp_host).
    const host = await adminCtx.newPage();
    attach(host, 'host');
    await host.goto(`${URL}/host`);
    await host.waitForSelector('.dash-wrap', { timeout: 10000 });

    // TV stays on its own 1920×1080 context.
    const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const tv = await tvCtx.newPage();
    attach(tv, 'tv');
    await tv.goto(`${URL}/tv?code=${code}`);
    await tv.waitForSelector('.tw-root', { timeout: 10000 });

    // ---------------- Start the game: bots draw + play, round 1 waits for the host ----------------
    await admin.click('.test-room-row [data-test-start]');
    await host.waitForSelector('#start-round-btn', { timeout: 20000 });
    log('round 1 resolved; waiting for host on host dashboard');
    // Sharing is off by default: host has no action-log card yet.
    assert.equal(await host.locator('[data-host-action-log]').count(), 0, 'host must not see the log before admin shares it');

    // ---------------- Admin always sees the action log ----------------
    await admin.click(`[data-open-log="${sessionId}"]`);
    await admin.waitForSelector('.log-modal', { timeout: 8000 });
    await waitFor(async () => (await admin.locator('.log-modal .al-row').count()) > 0, 8000, 'admin log entries');
    const adminLogText = await admin.locator('.log-modal .action-log').innerText();
    assert.ok(ACTION_RE.test(adminLogText), 'admin log describes player actions: ' + adminLogText.slice(0, 240));
    assert.ok(ROLE_RE.test(adminLogText), 'privileged log shows actor roles');
    assert.ok(/Bot [A-Z]/.test(adminLogText), 'bot actors appear by name');
    assert.ok(ROLE_RE.test(await admin.locator('.log-modal .al-role').first().innerText()), 'role label rendered');
    assert.match(await admin.locator('.log-modal .log-toolbar').innerText(), /Admin only|Share this log with host/i);
    await sleep(250);
    await shot(admin, '01-admin-action-log-modal');
    log('admin log entries:', await admin.locator('.log-modal .al-row').count());

    // ---------------- Admin shares the log with the host ----------------
    await admin.click('.log-modal [data-toggle-hostlog]');
    await waitFor(async () => /Host can see this log/i.test(await admin.locator('.log-modal').innerText()), 8000, 'modal shared state');
    await host.waitForSelector('[data-host-action-log] .al-row', { timeout: 8000 });
    const hostLogText = await host.locator('[data-host-action-log]').innerText();
    assert.ok(ACTION_RE.test(hostLogText), 'host log describes player actions: ' + hostLogText.slice(0, 240));
    assert.ok(ROLE_RE.test(hostLogText), 'host log includes role labels');
    assert.ok(/Shared by admin/i.test(hostLogText), 'host card is labelled as admin-shared');
    await host.locator('[data-host-action-log]').scrollIntoViewIfNeeded();
    await sleep(250);
    await shot(host, '02-host-action-log-card');
    log('host log entries:', await host.locator('[data-host-action-log] .al-row').count());
    // TV never shows the log.
    assert.equal((await tv.locator('[data-host-action-log]').count()), 0);

    // ---------------- TV circle: true radial layout, centered on the round hub ----------------
    for (let i = 0; i < 120; i++) {
      const st = await tv.evaluate(() => {
        const r = document.querySelector('.tv-reveal');
        if (!r) return 'none';
        if (r.classList.contains('result')) return 'result';
        return r.classList.contains('show') ? 'show' : 'none';
      });
      if (st === 'result' || st === 'none') break;
      await tv.mouse.click(960, 560);
      await sleep(110);
    }
    await tv.waitForSelector('.dash .circle-stage', { timeout: 10000 });
    await sleep(500);
    const geo = await tv.evaluate(() => {
      const stage = document.querySelector('.circle-stage');
      const sr = stage.getBoundingClientRect();
      const cx = sr.left + sr.width / 2;
      const cy = sr.top + sr.height / 2;
      const nodes = [...document.querySelectorAll('.circle-node')].map((n) => {
        const m = n.querySelector('.cn-medal').getBoundingClientRect();
        const mx = m.left + m.width / 2;
        const my = m.top + m.height / 2;
        return Math.hypot(mx - cx, my - cy);
      });
      const core = document.querySelector('.circle-core').getBoundingClientRect();
      return {
        count: nodes.length,
        stageW: sr.width,
        stageH: sr.height,
        coreDx: core.left + core.width / 2 - cx,
        coreDy: core.top + core.height / 2 - cy,
        radii: nodes.map((r) => Math.round(r)),
        spread: Math.max(...nodes) - Math.min(...nodes),
        scrollW: document.documentElement.scrollWidth,
        innerW: window.innerWidth,
      };
    });
    log('tv circle', JSON.stringify(geo));
    await shot(tv, '03-tv-circle-1920');
    assert.equal(geo.count, 8, '8 players on the TV circle');
    assert.ok(Math.abs(geo.stageW - geo.stageH) < 2, 'circle stage is square');
    assert.ok(Math.abs(geo.coreDx) < 2 && Math.abs(geo.coreDy) < 2, 'round hub centred in the stage');
    assert.ok(geo.spread < 3, 'every medallion sits on the same ring radius: ' + geo.radii.join(','));
    assert.ok(geo.scrollW <= geo.innerW, 'no horizontal overflow on TV');
    await shot(tv, '03-tv-circle-1920');
    await tv.setViewportSize({ width: 1366, height: 768 });
    await sleep(450);
    const geoSmall = await tv.evaluate(() => {
      const stage = document.querySelector('.circle-stage');
      const sr = stage.getBoundingClientRect();
      const cx = sr.left + sr.width / 2;
      const cy = sr.top + sr.height / 2;
      const nodes = [...document.querySelectorAll('.circle-node')].map((n) => {
        const m = n.querySelector('.cn-medal').getBoundingClientRect();
        return Math.hypot(m.left + m.width / 2 - cx, m.top + m.height / 2 - cy);
      });
      return { count: nodes.length, stageW: sr.width, stageH: sr.height, spread: Math.max(...nodes) - Math.min(...nodes), scrollW: document.documentElement.scrollWidth, innerW: window.innerWidth };
    });
    log('tv circle 1366', JSON.stringify(geoSmall));
    assert.equal(geoSmall.count, 8);
    assert.ok(geoSmall.spread < 3);
    assert.ok(geoSmall.scrollW <= geoSmall.innerW);
    await shot(tv, '04-tv-circle-1366');
    await tv.setViewportSize({ width: 1920, height: 1080 });

    // ---------------- Admin hides the log again: host card disappears ----------------
    await admin.click('.log-modal [data-toggle-hostlog]');
    await waitFor(async () => /Admin only/i.test(await admin.locator('.log-modal .log-toolbar').innerText()), 8000, 'modal admin-only state');
    await waitFor(async () => (await host.locator('[data-host-action-log]').count()) === 0, 8000, 'host card hidden');
    assert.equal(await admin.locator('.log-modal .al-row').count() > 0, true, 'admin still sees the log after hiding it from host');
    await admin.click('.log-modal [data-close-log]');
    await waitFor(async () => (await admin.locator('.log-modal').count()) === 0, 5000, 'modal closed');

    // ---------------- Admin test-bench hint mentions joining alongside bots ----------------
    const benchText = await admin.locator('.test-bench').innerText();
    assert.ok(/Phone join/i.test(benchText), 'test bench keeps Phone join affordance');
    await shot(admin, '05-admin-bench-with-log-off');
  } finally {
    await browser.close();
    await srv.close();
  }
  log('DONE. errors:', errors.length);
  if (errors.length) {
    console.error(errors.join('\n'));
    process.exitCode = 1;
  }
}

main().catch((err) => {
  console.error('[qa-log] FAILED:', err);
  if (errors.length) console.error(errors.join('\n'));
  process.exit(1);
});
