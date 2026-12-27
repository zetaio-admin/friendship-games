// Browser QA for the admin Game test bench:
//   Phase A — no phones at all: admin creates a sandbox test room with 8 bots,
//   opens the TV, starts the game; bots draw / play / keep / keep scoring on their
//   own until the TV shows the final result; bots stay out of global users; the
//   room is closed and its throwaway bot profiles disappear.
//   Phase B — one phone: create another test room, join from one mobile page as
//   "Tester" alongside the bots, start, draw, and land in the play UI.
// Screenshots go to ./qa/test-bench (qa/ is git-ignored).
// Usage: node scripts/qa-test-bench.mjs
process.env.ADMIN_KEY = 'qa-admin-key';

import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA_DIR = path.join(__dirname, '..', 'qa', 'test-bench');
fs.mkdirSync(QA_DIR, { recursive: true });

const PORT = 3102;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const errors = [];
const log = (...a) => console.log('[qa-bench]', ...a);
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

async function main() {
  const store = new MemoryStore();
  const srv = createAppServer({
    port: PORT,
    quiet: true,
    store,
    // Faster-than-default tester pacing so the browser flow stays brisk.
    testTiming: { dealStartMs: 350, drawMs: 90, beginRoundMs: 220, tickMs: 130, stepMs: 380 },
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
    // ---------------- Admin login ----------------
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
    // Every game with a bot brain is offered in the bench picker (Hidden Word included).
    const benchGameIds = await admin.locator('#test-game option').evaluateAll((els) => els.map((e) => e.value));
    for (const id of ['virus', 'remove-one', 'hidden-word', 'rules-race', 'gem-black-market', 'time-auction']) {
      if (!benchGameIds.includes(id)) throw new Error(`Test bench game picker missing ${id}: ${benchGameIds.join(', ')}`);
    }
    await sleep(300);
    await shot(admin, '01-admin-test-bench-empty');

    // ---------------- Phase A: all-bots room, no phones ----------------
    await admin.selectOption('#test-game', 'remove-one');
    await admin.selectOption('#test-bots', '8');
    await admin.selectOption('#test-speed', 'fast');
    await admin.click('#test-form button[type=submit]');
    await admin.waitForSelector('.test-room-row', { timeout: 9000 });
    const roomRow = admin.locator('.test-room-row').first();
    const code = (await roomRow.locator('.pill.blue').textContent()).trim();
    log('phase A room', code);

    // "Host dashboard ↗" opens in a NEW tab (admin stays on the test bench) and
    // has no opener left behind; it gets the test room's host cookie.
    const [hostPopup] = await Promise.all([
      adminCtx.waitForEvent('page', { timeout: 9000 }),
      roomRow.locator('[data-test-host]').click(),
    ]);
    await hostPopup.waitForURL(/\/host(\?|$)/, { timeout: 12000 });
    await hostPopup.waitForSelector('.dash-wrap', { timeout: 12000 });
    assert.equal(new globalThis.URL(hostPopup.url()).pathname, '/host', 'host dashboard opens in a new tab');
    assert.equal(await hostPopup.evaluate(() => window.opener === null), true, 'new host tab clears window.opener');
    assert.match(admin.url(), /\/admin#test-bench$/, 'admin stays on the test bench tab');
    assert.ok((await admin.locator('#test-form').count()) === 1, 'test bench form still intact on admin tab');
    await hostPopup.close();
    await sleep(250);
    log('phase A: Host dashboard opened in a new tab; admin stayed on /admin#test-bench');
    // Overview re-renders (refresh button / 6s auto-refresh) must keep the bench form selections.
    assert.equal(await admin.locator('#test-game').inputValue(), 'remove-one', 'bench game selection survives refresh');
    assert.equal(await admin.locator('#test-bots').inputValue(), '8', 'bench bot count survives refresh');
    assert.equal(await admin.locator('#test-speed').inputValue(), 'fast', 'bench speed survives refresh');
    // Sandbox rooms/games never inflate platform stats.
    const statBoxes = await admin.locator('.stat-row').innerText();
    if (!/OPEN SESSIONS\s*\n?\s*0/i.test(statBoxes.replace(/\s+/g, ' ')) || !/GAMES PLAYED\s*\n?\s*0/i.test(statBoxes.replace(/\s+/g, ' '))) {
      throw new Error('Sandbox room leaked into platform stats: ' + statBoxes);
    }
    await sleep(300);
    await shot(admin, '02-admin-test-room-created');
    // Bots never show up in the global users list / stats.
    const adminText = await admin.locator('#dash-app').innerText();
    if (!adminText.includes('Game test bench')) throw new Error('Test bench card missing');
    await admin.click('[data-admin-tab="users"]');
    const usersCardText = await admin.locator('section.card', { hasText: 'Global users & points' }).innerText();
    if (/Bot [A-Z]/.test(usersCardText)) throw new Error('Bot names leaked into the admin users list');
    await admin.click('[data-admin-tab="test-bench"]');
    await admin.waitForSelector('#test-form', { state: 'visible' });

    // TV attaches by code, then the admin presses Start game from the bench.
    const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const tv = await tvCtx.newPage();
    attach(tv, 'tv');
    const tvHref = await admin.locator('.test-room-row a:has-text("TV screen")').first().getAttribute('href');
    await tv.goto(tvHref.startsWith('http') ? tvHref : `${URL}${tvHref}`);
    await tv.waitForSelector('.tw-root', { timeout: 10000 });
    await sleep(300);
    await shot(tv, '03-tv-waiting-with-bots');

    await admin.click('.test-room-row [data-test-start]');
    await tv.waitForSelector('.ro-tv-deal', { timeout: 10000 });
    await sleep(350);
    await shot(tv, '04-tv-deal-bots');
    // Wait for the result screen, clicking through the reveal cards as they appear.
    // Every round waits for the host: press "Start round N" on the bench row.
    const t0 = Date.now();
    let gotResult = false;
    let sawWaiting = false;
    let sawBotLog = false;
    while (Date.now() - t0 < 45000) {
      const isResult = await tv.evaluate(() => !!document.querySelector('.ro-tv-result'));
      if (isResult) {
        gotResult = true;
        break;
      }
      const nextBtn = admin.locator('.test-room-row [data-test-next]');
      if (await nextBtn.count()) {
        if (!sawWaiting) {
          sawWaiting = true;
          const rowTxt = await admin.locator('.test-room-row').first().innerText().catch(() => '');
          if (!/Start round 2/.test(rowTxt)) throw new Error('Bench row missing Start round button: ' + rowTxt.slice(0, 180));
          const logTxt = await admin.locator('.test-room-row .test-bot-log').first().innerText().catch(() => '');
          if (/Bot .*(played cards|kept card)/.test(logTxt)) sawBotLog = true;
          await shot(admin, '04b-admin-waiting-start-round');
        }
        await nextBtn.first().click().catch(() => {});
        await sleep(480);
        continue;
      }
      const showing = await tv.evaluate(() => {
        const r = document.querySelector('.ro-tv-reveal');
        return !!r && r.classList.contains('show');
      });
      if (showing) await tv.mouse.click(960, 540);
      await sleep(120);
    }
    if (!gotResult) throw new Error('TV never reached the bot game result');
    if (!sawWaiting) throw new Error('Bench never showed the between-rounds Start round button');
    if (!sawBotLog) throw new Error('Bench never showed the bot moves log');
    log('phase A: every round waited for the host; bot moves log was visible');
    await sleep(500);
    await shot(tv, '05-tv-bot-game-result');
    const tvResultText = await tv.locator('.ro-tv-result').innerText();
    if (!tvResultText.includes('wins!')) throw new Error('TV result missing winner heading');
    if (!tvResultText.includes('+4')) throw new Error('TV result missing payout column');
    log('phase A: TV showed the full bot-played result');

    // Admin overview (after refresh) shows the sandbox room + last game label, no bot users.
    await admin.click('#refresh-btn');
    await sleep(600);
    const benchText = await admin.locator('#dash-app').innerText();
    if (!/Remove One \(.*wins\)/.test(benchText)) throw new Error('Admin bench last-game label missing/wrong: ' + benchText.slice(0, 400));
    await admin.click('[data-admin-tab="users"]');
    const usersCard = await admin.locator('section.card', { hasText: 'Global users & points' }).innerText();
    if (/Bot [A-Z]/.test(usersCard)) throw new Error('Bots visible in admin users card');
    if (!usersCard.includes('No players have joined')) throw new Error('Expected the users card to stay empty');
    await admin.click('[data-admin-tab="test-bench"]');
    await admin.waitForSelector('#test-form', { state: 'visible' });
    await shot(admin, '06-admin-after-bot-game', { fullPage: true });

    // Close the test room → bots' throwaway profiles are removed.
    await admin.click('.test-room-row [data-close-session]');
    await waitFor(async () => (await admin.locator('.test-room-row').count()) === 0, 9000, 'test room removed from bench');
    await sleep(400);
    const usersNow = await srv.data.listUsers();
    if (usersNow.length !== 0) throw new Error(`Expected 0 users after closing the test room, got ${usersNow.length}`);
    if (!(await admin.locator('#dash-app').innerText()).includes('No open test rooms')) {
      throw new Error('Bench should show no open test rooms after close');
    }
    log('phase A: room closed, bot profiles cleaned up');

    // ---------------- Phase B: one phone joins a fresh bot room ----------------
    await admin.selectOption('#test-game', 'remove-one');
    await admin.selectOption('#test-bots', '8');
    await admin.selectOption('#test-speed', 'fast');
    await admin.click('#test-form button[type=submit]');
    await admin.waitForSelector('.test-room-row', { timeout: 9000 });
    const codeB = (await admin.locator('.test-room-row').first().locator('.pill.blue').textContent()).trim();
    log('phase B room', codeB);

    const phoneCtx = await browser.newContext({
      viewport: { width: 390, height: 844 },
      deviceScaleFactor: 2,
      isMobile: true,
      hasTouch: true,
    });
    const phone = await phoneCtx.newPage();
    attach(phone, 'phone');
    await phone.goto(`${URL}/play?session=${codeB}`);
    await phone.fill('#name-input', 'Tester');
    await phone.fill('#phrase-input', 'Human beats the bots!');
    await phone.click('#join-btn');
    await phone.waitForSelector('.waiting-room', { timeout: 9000 });
    await sleep(400);
    await shot(phone, '07-phone-waiting-with-bots');
    const phoneWait = await phone.locator('.waiting-room').evaluate((el) => ({
      text: el.innerText,
      you: el.dataset.you || '',
      players: el.dataset.players || '',
      game: el.dataset.game || '',
    }));
    if (!phoneWait.you.includes('Tester') && !phoneWait.text.includes('Tester')) throw new Error('Phone waiting room missing the human seat');
    if (phoneWait.players) {
      if (Number(phoneWait.players) !== 9) throw new Error('Phone waiting room expected 9 players (8 bots + Tester), got ' + phoneWait.players);
    } else if (!phoneWait.text.includes('Bot Ava')) {
      throw new Error('Phone waiting room missing bot players');
    }

    // Start from the bench; bots draw on their own, Tester taps to draw, Round 1 auto-begins.
    await admin.click('.test-room-row [data-test-start]');
    await phone.waitForSelector('#ro-draw-btn', { timeout: 10000 });
    await sleep(300);
    await shot(phone, '08-phone-draw-with-bots');
    await phone.click('#ro-draw-btn');
    await phone.waitForSelector('.ro-draw-reveal', { timeout: 8000 });
    await phone.waitForSelector('.ro-hand', { timeout: 10000 });
    await sleep(500);
    await shot(phone, '09-phone-play-vs-bots');
    const playText = await phone.locator('.ro-shell').innerText();
    if (!playText.includes('Choose two cards to play face down')) throw new Error('Phone did not reach the play step');
    log('phase B: phone joined the bot room and reached Round 1');

    // Close the room: phone returns to the landing screen.
    await admin.click('#refresh-btn');
    await sleep(500);
    await admin.click('.test-room-row [data-close-session]');
    await phone.waitForSelector('#name-input', { timeout: 9000 });
    // Bot profiles are gone; the human phone's regular profile remains.
    await waitFor(async () => (await srv.data.listUsers()).every((u) => !u.bot), 5000, 'bot profiles removed after phase B');
    const remaining = await srv.data.listUsers();
    if (remaining.length !== 1 || remaining[0].name !== 'Tester') {
      throw new Error('Expected only the human Tester profile to remain, got: ' + remaining.map((u) => u.name).join(', '));
    }
    log('phase B: phone released, bot profiles cleaned up (human profile kept)');

    log('DONE. errors:', errors.length);
    if (errors.length) for (const e of errors) console.log('  ', e);
  } finally {
    await browser.close();
    await srv.close();
  }
  if (errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[qa-bench] FAILED:', err);
  for (const e of errors) console.error('  ', e);
  process.exit(1);
});
