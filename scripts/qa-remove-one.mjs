// Browser QA for Remove One + the game-night session flow (system Chrome via playwright-core):
// landing shelf → admin key → host creates session → TV → 8 phones → host picks Remove One →
// the draw → round 1 played through the phone UI → host force-resolves rounds 2–6 →
// ended screens + score settlement → back to lobby → host "End session" → final ranking
// on host, TV and phones → close session. Screenshots go to ./qa/remove-one.
// Usage: node scripts/qa-remove-one.mjs
process.env.ADMIN_KEY = 'qa-admin-key';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA_DIR = path.join(__dirname, '..', 'qa', 'remove-one');
fs.mkdirSync(QA_DIR, { recursive: true });

const PORT = 3101;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['Ana', 'Ben', 'Cid', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];

const errors = [];
const log = (...a) => console.log('[qa-ro]', ...a);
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

async function waitingPoints(page) {
  return page.locator('.waiting-room').evaluate((el) => {
    const v = el.dataset && el.dataset.points != null ? el.dataset.points : el.querySelector('.pc-value')?.textContent;
    return String(v ?? '').trim();
  });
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
  const srv = createAppServer({ port: PORT, quiet: true, store });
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
    // ---------------- Landing shelf shows both games ----------------
    const landCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const landing = await landCtx.newPage();
    attach(landing, 'landing');
    await landing.goto(`${URL}/`);
    await waitFor(async () => (await landing.locator('.shelf-card h3').allTextContents()).some((t) => t.includes('Remove One')), 9000, 'Remove One shelf card');
    const shelf = await landing.locator('.shelf-card h3').allTextContents();
    log('shelf:', shelf.join(' | '));
    if (!shelf.some((t) => t.includes('The Virus Game')) || !shelf.some((t) => t.includes('Remove One'))) {
      throw new Error('Landing shelf missing a game: ' + shelf.join(', '));
    }
    await landing.locator('#game-shelf').scrollIntoViewIfNeeded();
    await sleep(400);
    await shot(landing, '00-landing-shelf');

    // ---------------- Admin: login + key ----------------
    const adminCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const admin = await adminCtx.newPage();
    attach(admin, 'admin');
    await admin.goto(`${URL}/admin`);
    await admin.fill('#admin-key', 'qa-admin-key');
    await admin.click('#admin-login button[type=submit]');
    await admin.waitForSelector('.stat-row');
    await admin.click('[data-admin-tab="keys"]');
    await admin.waitForSelector('#keys-form', { state: 'visible' });
    await admin.fill('#key-label', 'Remove One QA');
    await admin.click('#keys-form button[type=submit]');
    await admin.waitForSelector('.key-row .key-id');
    const keyId = (await admin.locator('.key-row .key-id').first().textContent()).trim();

    // ---------------- Host creates the game-night session ----------------
    const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 940 } });
    const host = await hostCtx.newPage();
    attach(host, 'host');
    await host.goto(`${URL}/host`);
    await host.waitForSelector('#f-key');
    await host.fill('#f-key', keyId);
    await host.fill('#f-host', 'Game Master');
    await host.fill('#f-session', 'Remove One Night');
    await host.fill('#f-points', '20');
    await host.click('#create-btn');
    await host.waitForSelector('.dash-wrap', { timeout: 10000 });
    await host.waitForSelector('.join-code');
    const code = (await host.locator('.join-code').textContent()).trim();
    log('session code', code);

    // ---------------- TV connects ----------------
    const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const tv = await tvCtx.newPage();
    attach(tv, 'tv');
    await tv.goto(`${URL}/tv`);
    await tv.fill('#tv-code-input', code);
    await tv.click('#tv-code-form button[type=submit]');
    await host.waitForSelector('[data-approve-tv]', { timeout: 9000 });
    await host.click('[data-approve-tv]');
    await tv.waitForSelector('.tw-root', { timeout: 10000 });

    // ---------------- 8 phones join ----------------
    const pages = [];
    const contexts = [];
    for (const name of NAMES) {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      contexts.push(ctx);
      const page = await ctx.newPage();
      attach(page, name);
      await page.goto(`${URL}/play?session=${code}`);
      await page.waitForSelector('#name-input');
      await page.fill('#name-input', name);
      await page.fill('#phrase-input', `${name} calls checkmate!`);
      await page.click('#join-btn');
      await page.waitForSelector('.waiting-room', { timeout: 9000 });
      pages.push(page);
    }
    await waitFor(async () => (await host.locator('.member-row').count()) === 8, 8000, 'host 8 members');
    await waitFor(async () => (await tv.locator('.ltv-player').count()) === 8, 8000, 'tv 8 members');
    // Everyone started the night at 20 points.
    const pcValue = await waitingPoints(pages[0]);
    if (pcValue !== '20') throw new Error('Expected starting phone points 20, got ' + pcValue);
    const tvWaitText = await tv.locator('.tw-root').innerText();
    if (!/tonight’s standings/i.test(tvWaitText)) throw new Error('TV waiting room missing tonight’s standings');
    await sleep(400);
    await shot(host, '01-host-lobby');
    await shot(pages[0], '02-phone-lobby');
    await shot(tv, '03-tv-lobby');

    // ---------------- Host picks Remove One (quick 6-round game) ----------------
    await host.waitForSelector('#game-select');
    await host.selectOption('#game-select', 'remove-one');
    await host.waitForSelector('[data-opt="cycles"]', { timeout: 6000 });
    await host.selectOption('[data-opt="cycles"]', '1');
    await sleep(300);
    await host.selectOption('[data-opt="playSeconds"]', '90');
    await sleep(300);
    await host.selectOption('[data-opt="keepSeconds"]', '40');
    await sleep(300);
    await shot(host, '04-host-setup-remove-one');
    await waitFor(async () => !(await host.locator('#start-game-btn').isDisabled()), 5000, 'start enabled');
    await host.click('#start-game-btn');

    // ---------------- Pre-game briefing gate: TV guide + phone rules ----------------
    await host.waitForSelector('#start-dealing-btn', { timeout: 9000 });
    await tv.waitForSelector('.tv-briefing', { timeout: 10000 });
    await tv.waitForFunction(() => (document.querySelector('#tv-briefing-slide')?.innerText || '').trim().length > 0, null, { timeout: 10000 });
    for (const p of pages) await p.waitForSelector('.briefing-screen', { timeout: 10000 });
    await pages[0].waitForSelector('#briefing-rules .ro-rule-sec, #briefing-rules .rule-sec', { timeout: 9000 });
    if (await pages[0].locator('#ro-draw-btn').count()) throw new Error('Remove One draw must stay locked during the briefing');
    await sleep(350);
    await shot(pages[0], '04a-phone-briefing');
    await shot(tv, '04b-tv-briefing');
    await shot(host, '04c-host-briefing');
    await host.click('#start-dealing-btn');

    // ---------------- The Draw ----------------
    await host.waitForSelector('#begin-btn', { timeout: 9000 });
    await tv.waitForSelector('.ro-tv-deal', { timeout: 10000 });
    for (const p of pages) await p.waitForSelector('.ro-deal', { timeout: 10000 });
    await sleep(300);
    await shot(host, '05-host-deal');
    await shot(tv, '06-tv-deal-empty');
    await shot(pages[0], '07-phone-deal-back');

    for (let i = 0; i < pages.length; i++) {
      await pages[i].click('#ro-draw-btn');
      await pages[i].waitForSelector('.ro-draw-reveal', { timeout: 6000 });
    }
    await waitFor(async () => (await tv.locator('.ro-dt-card.drawn').count()) === 8, 6000, 'tv 8 drawn');
    await waitFor(async () => !(await host.locator('#begin-btn').isDisabled()), 7000, 'begin enabled');
    await sleep(350);
    await shot(pages[0], '08-phone-deal-revealed');
    await shot(tv, '09-tv-deal-all');
    await shot(host, '10-host-deal-ready');
    // The TV must never expose anyone's secret draw number.
    const tvDealText = await tv.locator('.ro-tv-deal').innerText();
    if (tvDealText.includes('Secret tie-break number')) throw new Error('TV leaked draw copy');

    await host.click('#begin-btn');

    // ---------------- Round 1 via real phone UI ----------------
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 });
    await sleep(350);
    await shot(tv, '11-tv-reveal-round1');
    // Skip reveals until the dashboard shows the keep step.
    async function skipTvReveals() {
      for (let i = 0; i < 200; i++) {
        const state = await tv.evaluate(() => {
          const r = document.querySelector('.ro-tv-reveal');
          if (!r) return 'none';
          if (r.classList.contains('result')) return 'result';
          if (!r.classList.contains('show')) return 'none';
          return 'show';
        });
        if (state === 'result') return 'result';
        if (state === 'show') {
          await tv.mouse.click(960, 540);
          await sleep(110);
          continue;
        }
        const dash = await tv.evaluate(() => !!document.querySelector('.ro-tv-dash'));
        if (dash) return 'none';
        await sleep(120);
      }
      throw new Error('TV reveals did not settle');
    }
    await skipTvReveals();
    await tv.waitForSelector('.ro-tv-dash', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.ro-hand', { timeout: 9000 });
    await sleep(400);
    await shot(tv, '12-tv-dash-play');
    await shot(host, '13-host-playing');
    await shot(pages[0], '14-phone-play-two');
    await shot(pages[1], '15-phone-play-two-other');

    // Ana plays 1 & 2; everyone else plays 3 & 4.
    await pages[0].click('[data-card="1"]');
    await pages[0].click('[data-card="2"]');
    await pages[0].waitForSelector('#ro-play-confirm:not([disabled])');
    await sleep(150);
    await shot(pages[0], '16-phone-play-selected');
    await pages[0].click('#ro-play-confirm');
    await pages[0].waitForSelector('.ro-panel.locked', { timeout: 6000 });
    // Locked-in cards are hidden behind card backs so a peeking neighbour sees no numbers.
    const playLockedCards = (await pages[0].locator('.ro-locked-cards').innerText()).trim();
    if (playLockedCards !== '') throw new Error('Locked-in play cards should be hidden, saw: ' + playLockedCards);
    if (/You played\s+\d/.test(await pages[0].locator('.ro-panel.locked').innerText())) {
      throw new Error('Locked-in play panel still names the cards');
    }
    await sleep(150);
    await shot(pages[0], '16b-phone-play-locked-hidden-390');
    // Another phone still selecting cannot see Ana's pair.
    const leak = await pages[1].evaluate(() => document.body.innerText.includes('Play 1 and 2 face down'));
    if (leak) throw new Error('Pending play leaked to another phone');
    for (let i = 1; i < pages.length; i++) {
      await pages[i].click('[data-card="3"]');
      await pages[i].click('[data-card="4"]');
      await pages[i].waitForSelector('#ro-play-confirm:not([disabled])');
      await pages[i].click('#ro-play-confirm');
      // The last player to lock in flips everyone straight to the keep step.
      await pages[i].waitForSelector('.ro-panel.locked, [data-keep]', { timeout: 6000 });
    }
    // Keep step: TV gets the cards_revealed reveal first.
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 });
    await sleep(400);
    await shot(tv, '17-tv-reveal-pairs');
    await skipTvReveals();
    await tv.waitForFunction(() => document.body.innerText.includes('KEEP ONE CARD'), null, { timeout: 8000 });
    await tv.waitForSelector('.ro-tv-dash', { timeout: 8000 });
    for (const p of pages) await p.waitForSelector('[data-keep]', { timeout: 9000 });
    await sleep(400);
    await shot(tv, '18-tv-dash-keep');
    await shot(pages[0], '19-phone-keep-one');
    await shot(pages[1], '20-phone-keep-table');

    // Ana keeps 1; everyone else keeps 3 (void) → Ana wins 1.
    await pages[0].click('[data-keep="1"]');
    await pages[0].click('#ro-keep-confirm');
    await pages[0].waitForSelector('.ro-panel.locked', { timeout: 6000 });
    const keepLockedCards = (await pages[0].locator('.ro-locked-cards').innerText()).trim();
    if (keepLockedCards !== '') throw new Error('Locked-in kept card should be hidden, saw: ' + keepLockedCards);
    if (/You kept\s+\d/.test(await pages[0].locator('.ro-panel.locked').innerText())) {
      throw new Error('Locked-in keep panel still names the card');
    }
    await sleep(150);
    await shot(pages[0], '19b-phone-keep-locked-hidden-390');
    for (let i = 1; i < pages.length; i++) {
      await pages[i].click('[data-keep="3"]');
      await pages[i].click('#ro-keep-confirm');
    }
    // TV reveals the round result.
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 });
    await sleep(500);
    await shot(tv, '21-tv-reveal-round-result');
    // Phones show the round result step automatically.
    await pages[0].waitForSelector('.ro-result-step', { timeout: 8000 });
    await sleep(350);
    await shot(pages[0], '22-phone-round-result');
    const resultText = await pages[0].locator('.ro-result-step').innerText();
    if (!resultText.includes('Ana wins with 1')) throw new Error('Phone round result wrong: ' + resultText);
    await skipTvReveals();
    await tv.waitForSelector('.ro-tv-dash', { timeout: 8000 });

    // ---------------- Finish the remaining 5 rounds: the host starts each round ----------------
    await host.waitForSelector('#start-round-btn', { timeout: 6000 });
    await host.click('#start-round-btn'); // Start Round 2
    await host.waitForFunction(() => document.body.innerText.includes('PLAY TWO CARDS'), null, { timeout: 6000 });
    for (let r = 2; r <= 6; r++) {
      await sleep(250);
      await host.click('#end-round-btn'); // resolve play → keep
      await host.waitForFunction(() => document.body.innerText.includes('KEEP ONE CARD'), null, { timeout: 6000 });
      await host.click('#end-round-btn'); // resolve keep → result (or ended)
      if (r < 6) {
        await host.waitForSelector('#start-round-btn', { timeout: 6000 });
        await host.click('#start-round-btn'); // Start next round
        await host.waitForFunction(() => document.body.innerText.includes('PLAY TWO CARDS'), null, { timeout: 6000 });
      }
    }
    await host.waitForSelector('#finish-game-btn', { timeout: 9000 });
    await skipTvReveals().catch(() => {});
    await tv.waitForSelector('.ro-tv-result', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.ro-ended', { timeout: 9000 });
    await sleep(500);
    await shot(tv, '23-tv-final-result');
    await shot(host, '24-host-game-ended');
    await shot(pages[0], '25-phone-game-ended', { fullPage: true });

    // Cross-check the settled game-night scores against the authoritative state.
    const room = [...srv.liveRooms.values()].find((r) => r.sessionId);
    const res = room.gameState.result;
    const anaId = Object.values(room.gameState.players).find((p) => p.name === 'Ana').id;
    const anaSt = await pages[0].evaluate(() => document.body.innerText);
    if (!anaSt.includes('Ana wins')) throw new Error('Phone end screen missing the winner');
    const expectedAna = 20 + res.points[anaId];
    log('Ana delta', res.points[anaId], '→ expected tonight total', expectedAna);

    // ---------------- Back to the waiting room ----------------
    await host.click('#finish-game-btn');
    await host.waitForSelector('#start-game-btn', { timeout: 9000 });
    await tv.waitForSelector('.tw-root', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.waiting-room', { timeout: 9000 });
    await sleep(500);
    const anaPts = await waitingPoints(pages[0]);
    if (Number(anaPts) !== expectedAna) throw new Error(`Waiting room showed ${anaPts}, expected ${expectedAna}`);
    const hostText = await host.locator('.dash-wrap').innerText();
    if (!hostText.includes('Tonight’s standings')) throw new Error('Host dashboard missing tonight’s standings');
    if (!hostText.includes('Remove One — ')) throw new Error('Host history missing Remove One result label');
    await shot(host, '26-host-waiting-after-game');
    await shot(tv, '27-tv-waiting-after-game');
    await shot(pages[0], '28-phone-waiting-after-game');

    // ---------------- Host ends the game night → final ranking reveal ----------------
    await host.click('#end-session-btn');
    await host.waitForSelector('.final-wrap', { timeout: 9000 });
    await tv.waitForSelector('.tv-final', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.final-screen', { timeout: 9000 });
    await sleep(900);
    await shot(host, '29-host-final-ranking', { fullPage: true });
    await shot(tv, '30-tv-final-standings');
    await shot(pages[0], '31-phone-final-ranking');
    const tvFinalText = await tv.locator('.tv-final').innerText();
    if (!tvFinalText.includes('FINAL STANDINGS')) throw new Error('TV final screen missing title');
    const anaFinalText = await pages[0].locator('.final-screen').innerText();
    if (!anaFinalText.includes('GAME NIGHT OVER')) throw new Error('Phone final screen missing heading');
    if (!/final ranking/i.test(anaFinalText)) throw new Error('Phone final screen missing ranking');

    // ---------------- Close session → everyone released ----------------
    await host.click('#close-session-btn');
    await host.waitForSelector('#f-key', { timeout: 9000 });
    await tv.waitForSelector('#tv-code-input', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('#name-input', { timeout: 9000 });
    await sleep(400);
    const landAfter = await pages[0].locator('.landing').innerText();
    if (!landAfter.includes('Game night over')) throw new Error('Phone landing missing closing result message');
    await shot(pages[0], '32-phone-after-close');

    log('DONE. errors:', errors.length);
    if (errors.length) for (const e of errors) console.log('  ', e);
  } finally {
    await browser.close();
    await srv.close();
  }
  if (errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[qa-ro] FAILED:', err);
  for (const e of errors) console.error('  ', e);
  process.exit(1);
});
