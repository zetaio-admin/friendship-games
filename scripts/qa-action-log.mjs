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
    await admin.waitForSelector('.stat-row', { timeout: 9000 });
    await admin.click('[data-admin-tab="test-bench"]');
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
    const tvHref = await admin.locator('.test-room-row a:has-text("TV screen")').first().getAttribute('href');
    await tv.goto(tvHref.startsWith('http') ? tvHref : `${URL}${tvHref}`);
    await tv.waitForSelector('.tw-root', { timeout: 10000 });

    // ---------------- Start the game: bots draw + play, round 1 waits for the host ----------------
    await admin.click('.test-room-row [data-test-start]');
    // TV faint side hint for secret actions (and role-guess hints when bots seal guesses).
    await tv.waitForSelector('#tv-hints .tv-hint', { timeout: 15000 });
    const hintTexts = await tv.locator('#tv-hints .tv-hint').allInnerTexts();
    assert.ok(
      hintTexts.some((t) => /secret action performed|someone guessed #\d+ .+'s role/i.test(t)),
      'TV shows a faint side hint: ' + hintTexts.join(' | '),
    );
    assert.equal(await tv.locator('#tv-hints .tv-hint.secret, #tv-hints .tv-hint.guess').count() > 0, true);
    await sleep(800); // let the bots finish their turns; the round clock keeps counting down
    // Virus rounds only end when the clock hits zero or the host ends them — never after bots act.
    assert.equal(await host.locator('#start-round-btn').count(), 0, 'Virus round must not auto-end after bot actions');
    await shot(tv, '01-tv-side-hint');
    await host.waitForSelector('#end-round-btn', { timeout: 9000 });
    await host.click('#end-round-btn');
    await host.waitForSelector('#start-round-btn', { timeout: 20000 });
    log('round 1 ended by the host; waiting for host on host dashboard');
    // Sharing is off by default: host has no action-log button yet.
    assert.equal(await host.locator('[data-open-host-log]').count(), 0, 'host must not see the log before admin shares it');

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
    // Host homepage stays decluttered: only a clickable Action log button appears.
    await host.waitForSelector('[data-open-host-log]', { timeout: 8000 });
    assert.equal(await host.locator('.action-log-card').count(), 0, 'host does not inline the log on the homepage');
    await sleep(250);
    await shot(host, '02a-host-action-log-button');
    const hostBtnText = await host.locator('[data-open-host-log]').innerText();
    assert.match(hostBtnText, /activity log/i, 'host topbar has the Activity log button');
    await host.click('[data-open-host-log]');
    await host.waitForSelector('.host-log-modal .al-row', { timeout: 8000 });
    const hostLogText = await host.locator('.host-log-modal').innerText();
    assert.ok(ACTION_RE.test(hostLogText), 'host log describes player actions: ' + hostLogText.slice(0, 240));
    assert.ok(ROLE_RE.test(hostLogText), 'host log includes role labels');
    assert.ok(/Shared by admin/i.test(hostLogText), 'host log is labelled as admin-shared');
    await sleep(250);
    await shot(host, '02-host-action-log-card');
    log('host log entries:', await host.locator('.host-log-modal .al-row').count());
    // Closing the modal returns to the decluttered dashboard.
    await host.click('[data-close-host-log]');
    await waitFor(async () => (await host.locator('.host-log-modal').count()) === 0, 5000, 'host log modal closed');
    // TV never shows the log.
    assert.equal((await tv.locator('.host-log-modal').count()), 0);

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

    // ---------------- TV PUBLIC LOG rail: research + deaths by round, newest first ----------------
    await tv.waitForSelector('.dash .dash-publog .pl-entry', { timeout: 6000 });
    const railText = await tv.locator('.dash .dash-publog').innerText();
    assert.match(railText, /PUBLIC LOG/i);
    assert.match(railText, /Round 1/i);
    assert.match(railText, /Cure research/i, 'public log shows research result');
    assert.match(railText, /RESEARCH/i);
    const railGroups = await tv.locator('.dash .dash-publog .pl-group').count();
    const railEntries = await tv.locator('.dash .dash-publog .pl-entry').count();
    assert.ok(railGroups >= 1 && railEntries >= 1);
    // The clickable Full log tab opens the full public log overlay with the same groups.
    await tv.click('[data-tv-publog-open]');
    await tv.waitForSelector('.tv-publog-overlay.show .pl-group', { timeout: 5000 });
    const overlayText = await tv.locator('.tv-publog-overlay').innerText();
    assert.match(overlayText, /Public log/i);
    assert.match(overlayText, /Cure research/i);
    const overlayEntries = await tv.locator('.tv-publog-overlay .pl-entry').count();
    assert.equal(overlayEntries, railEntries, 'full-log overlay shows the same public log as the rail');
    await sleep(250);
    await shot(tv, '03b-tv-public-log-full');
    await tv.keyboard.press('Escape');
    await waitFor(async () => !(await tv.locator('.tv-publog-overlay').evaluate((el) => el.classList.contains('show'))), 5000, 'public log overlay closed');
    // Eliminated medallions are disabled + very faint so the living stand out.
    const deadCount = await tv.locator('.circle-node.dead').count();
    if (deadCount > 0) {
      const deadMedalOp = await tv.locator('.circle-node.dead .cn-medal').first().evaluate((el) => Number(getComputedStyle(el).opacity));
      const aliveMedalOp = await tv.locator('.circle-node.alive .cn-medal').first().evaluate((el) => Number(getComputedStyle(el).opacity));
      log('dead/alive medallion opacity', deadMedalOp, aliveMedalOp);
      assert.ok(deadMedalOp <= 0.6, 'dead medallion is very faint (opacity ' + deadMedalOp + ')');
      assert.ok(aliveMedalOp > deadMedalOp, 'alive medallion is brighter than dead');
    }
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

    // ---------------- Admin hides the log again: host button disappears ----------------
    await admin.click('.log-modal [data-toggle-hostlog]');
    await waitFor(async () => /Admin only/i.test(await admin.locator('.log-modal .log-toolbar').innerText()), 8000, 'modal admin-only state');
    await waitFor(async () => (await host.locator('[data-open-host-log]').count()) === 0, 8000, 'host log button hidden');
    assert.equal(await admin.locator('.log-modal .al-row').count() > 0, true, 'admin still sees the log after hiding it from host');
    await admin.click('.log-modal [data-close-log]');
    await waitFor(async () => (await admin.locator('.log-modal').count()) === 0, 5000, 'modal closed');

    // ---------------- Host mid-game controls: Restart game + Exclude a player ----------------
    await host.waitForSelector('#restart-game-btn', { timeout: 6000 });
    assert.equal(await host.locator('#restart-game-btn').isVisible(), true, 'host has Restart game mid-play');
    const beforeMembers = await host.locator('.member-row').count();
    assert.equal(beforeMembers, 8);
    const firstExclude = host.locator('.member-row [data-remove-member]').first();
    assert.match((await firstExclude.innerText()).trim(), /remove/i, 'mid-game member button is Remove');
    const deadBefore = await tv.locator('.circle-node.dead').count();
    await firstExclude.click();
    await waitFor(async () => (await host.locator('.member-row').count()) === beforeMembers - 1, 8000, 'player removed from game');
    // The removed bot is shown eliminated on the TV circle — or the removal ended the
    // game immediately (win condition), in which case the TV goes straight to the result.
    await waitFor(
      async () => (await tv.locator('.circle-node.dead').count()) > deadBefore || (await tv.locator('.tv-result').count()) > 0,
      8000,
      'removed player shown eliminated or game ended on TV',
    );
    log('host removed a player; members now', beforeMembers - 1);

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
