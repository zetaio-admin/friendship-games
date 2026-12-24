// Browser end-to-end QA with system Chrome via playwright-core.
// Drives a real 10-phone + TV game, exercises UI actions, and saves screenshots to ./qa.
// Usage: node scripts/qa-smoke.mjs
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA_DIR = path.join(__dirname, '..', 'qa');
fs.mkdirSync(QA_DIR, { recursive: true });

const PORT = 3100;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Rex', 'Nia', 'Omar', 'Tess', 'Bea'];

const errors = [];
const log = (...a) => console.log('[qa]', ...a);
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
}

async function main() {
  const srv = createAppServer({ port: PORT, quiet: true });
  await new Promise((resolve) => srv.httpServer.listen(PORT, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });

  const shot = async (page, name, opts = {}) => {
    await page.screenshot({ path: path.join(QA_DIR, name + '.png'), ...opts });
  };

  let pagesRef = null;
  let hostPageRef = null;
  const openHostControls = async () => {
    const page = hostPageRef || pagesRef[0];
    if (await page.locator('.elim-overlay').count()) {
      await page.click('[data-close-elim]');
      await sleep(150);
    }
    await page.click('.host-btn');
    await page.waitForSelector('.host-sheet');
  };

  try {
    // ---------------- TV landing ----------------
    const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const tv = await tvCtx.newPage();
    attach(tv, 'tv');
    await tv.goto(`${URL}/tv`);
    await tv.waitForSelector('.tv-game-card[data-game="virus"]');
    await shot(tv, '01-tv-landing');
    await tv.click('.tv-game-card[data-game="virus"]');
    await tv.waitForSelector('.lobby-tv');
    const code = (await tv.locator('.ltv-code').textContent()).trim();
    log('room code', code);
    await shot(tv, '02-tv-lobby');

    // ---------------- Phones join ----------------
    const pages = [];
    for (let i = 0; i < NAMES.length; i++) {
      const ctx = await browser.newContext({
        viewport: { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const page = await ctx.newPage();
      attach(page, NAMES[i]);
      await page.goto(`${URL}/?room=${code}`);
      await page.waitForSelector('#name-input');
      if (i === 0) await shot(page, '03-phone-landing');
      await page.fill('#name-input', NAMES[i]);
      await page.click('#join-btn');
      await page.waitForSelector('.lobby-screen', { timeout: 9000 });
      pages.push(page);
    }
    pagesRef = pages;
    hostPageRef = pages[0];
    await waitFor(async () => (await tv.locator('.ltv-player').count()) === 10, 6000, 'tv lobby players');
    await shot(pages[0], '04-phone-lobby-host');
    await shot(tv, '05-tv-lobby-full');

    // Rules overlay on a phone
    await pages[1].click('#rules-btn');
    await pages[1].waitForSelector('.rules-overlay .rule-sec');
    await sleep(250);
    await shot(pages[1], '06-phone-rules');
    await pages[1].click('[data-close-rules]');
    await pages[1].waitForSelector('.rules-overlay', { state: 'detached' });

    // ---------------- Start → The Draw ----------------
    await pages[0].click('#start-btn');
    for (const p of pages) await p.waitForSelector('.deal-screen', { timeout: 8000 });
    await tv.waitForSelector('.deal-tv');
    await sleep(350);
    await shot(pages[0], '07-phone-deal-back');
    await shot(tv, '08-tv-deal-empty');

    for (let i = 0; i < 5; i++) {
      await pages[i].click('#draw-btn');
      await pages[i].waitForSelector('.reveal-card');
    }
    await waitFor(async () => (await tv.locator('.dt-card.drawn').count()) === 5, 5000, '5 drawn');
    await sleep(400);
    await shot(tv, '09-tv-deal-half');
    for (let i = 5; i < 10; i++) {
      await pages[i].click('#draw-btn');
      await pages[i].waitForSelector('.reveal-card');
    }
    await waitFor(async () => (await tv.locator('.dt-card.drawn').count()) === 10, 5000, '10 drawn');
    await pages[0].waitForSelector('#begin-btn');
    await sleep(500);
    await shot(pages[0], '10-phone-deal-revealed');
    await shot(tv, '11-tv-deal-all');

    // ---------------- Begin Round 1 ----------------
    await pages[0].click('#begin-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 8000 });
    await sleep(450);
    await shot(tv, '12-tv-reveal-round1');
    const skipReveals = async () => {
      for (let i = 0; i < 120; i++) {
        const st = await tv.evaluate(() => {
          const r = document.querySelector('.tv-reveal');
          if (!r) return 'none';
          if (r.classList.contains('result')) return 'result';
          return r.classList.contains('show') ? 'show' : 'none';
        });
        if (st === 'result' || st === 'none') return st;
        await tv.mouse.click(960, 560);
        await sleep(120);
      }
      throw new Error('reveals did not finish');
    };
    const skipState = await skipReveals();
    if (skipState !== 'none') throw new Error('expected reveal to clear, got ' + skipState);
    await tv.waitForSelector('.dash');
    await tv.waitForFunction(() => document.querySelector('.dr-num')?.textContent === '1');

    for (const p of pages) await p.waitForSelector('.hero-role h2', { timeout: 8000 });
    const roles = [];
    for (const p of pages) roles.push((await p.locator('.hero-role h2').textContent()).trim());
    log('roles:', roles.map((r, i) => `${NAMES[i]}=${r}`).join(', '));

    await sleep(350);
    await shot(tv, '13-tv-dashboard-round1');
    const idx = (role) => roles.indexOf(role);
    const [t1, t2] = [idx('Terrorist'), roles.lastIndexOf('Terrorist')];
    const r1 = idx('Researcher');
    const r2 = roles.lastIndexOf('Researcher');
    const journalist = idx('Journalist');
    const officer = idx('Officer');
    const citizen = idx('Ordinary Citizen');
    const fanatic = idx('Fanatic');
    await shot(pages[t1], '14-phone-play-terrorist');
    await shot(pages[r1], '15-phone-play-researcher');
    await shot(pages[officer], '16-phone-play-officer');
    await shot(pages[citizen], '17-phone-play-citizen');
    // Card tab
    await pages[t1].click('[data-tab="card"]');
    await pages[t1].waitForSelector('.role-card-lg');
    await sleep(250);
    await shot(pages[t1], '18-phone-card-terrorist');
    await pages[t1].click('[data-tab="play"]');
    await pages[t1].waitForSelector('.hero-card');

    // ---------------- Officer shoots the Fanatic ----------------
    await pages[officer].click('[data-open-action="shoot"]');
    await pages[officer].waitForSelector('.sheet');
    await pages[officer].locator('.target-row', { hasText: NAMES[fanatic] }).click();
    await pages[officer].waitForSelector('#confirm-btn');
    await pages[officer].click('#confirm-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 6000 });
    await sleep(600);
    await shot(tv, '19-tv-death-reveal');
    await waitFor(async () => (await pages[fanatic].locator('.elim-overlay').count()) === 1, 6000, 'fanatic elimination overlay');
    await shot(pages[fanatic], '20-phone-eliminated');
    await pages[fanatic].click('[data-close-elim]');
    await sleep(150);
    await shot(pages[fanatic], '21-phone-eliminated-board');
    await skipReveals();
    await tv.waitForSelector('.dash');

    // ---------------- Terrorist releases the virus on the Journalist ----------------
    await pages[t1].click('[data-open-action="use_virus"]');
    await pages[t1].waitForSelector('.sheet');
    await sleep(200);
    await shot(pages[t1], '22-phone-target-sheet');
    await pages[t1].locator('.target-row', { hasText: NAMES[journalist] }).click();
    await pages[t1].waitForSelector('#confirm-btn');
    await sleep(180);
    await shot(pages[t1], '23-phone-confirm-sheet');
    await pages[t1].click('#confirm-btn');
    await pages[t1].waitForFunction(() => document.body.innerText.includes('Virus already released'));

    // ---------------- Researcher R1: mission on a known non-holder (the other Terrorist) ----------------
    await pages[r1].click('[data-open-action="research"]');
    await pages[r1].waitForSelector('.sheet');
    await pages[r1].locator('.target-row', { hasText: NAMES[t2] }).click();
    await pages[r1].waitForSelector('#confirm-btn');
    await pages[r1].click('#confirm-btn');
    await pages[r1].waitForFunction(() => document.body.innerText.includes('Submitted this round'));

    // ---------------- Journalist investigates a citizen ----------------
    await pages[journalist].click('[data-open-action="investigate"]');
    await pages[journalist].waitForSelector('.sheet');
    await pages[journalist].locator('.target-row', { hasText: NAMES[citizen] }).click();
    await pages[journalist].waitForSelector('#confirm-btn');
    await pages[journalist].click('#confirm-btn');
    await pages[journalist].waitForSelector('.result-modal.reveal-role', { timeout: 6000 });
    await sleep(250);
    await shot(pages[journalist], '24-phone-investigation-result');
    await pages[journalist].click('.result-modal [data-close-modal]');
    await pages[journalist].waitForSelector('.result-modal.reveal-role', { state: 'detached' });

    // ---------------- Citizen: self-test, then sealed guess on a Terrorist ----------------
    await pages[citizen].click('[data-open-action="test"]');
    await pages[citizen].waitForSelector('#confirm-btn');
    await pages[citizen].click('#confirm-btn');
    await pages[citizen].waitForSelector('.result-modal.neg', { timeout: 6000 });
    await sleep(250);
    await shot(pages[citizen], '25-phone-test-result');
    await pages[citizen].click('.result-modal [data-close-modal]');
    await pages[citizen].waitForSelector('.result-modal.neg', { state: 'detached' });

    await pages[citizen].click('[data-open-action="guess"]');
    await pages[citizen].waitForSelector('.sheet');
    await pages[citizen].locator('.target-row', { hasText: NAMES[t1] }).click();
    await pages[citizen].waitForSelector('[data-pick-role="terrorist"]');
    await sleep(180);
    await shot(pages[citizen], '26-phone-role-pick');
    await pages[citizen].click('[data-pick-role="terrorist"]');
    await pages[citizen].waitForSelector('#confirm-btn');
    await sleep(150);
    await shot(pages[citizen], '27-phone-guess-confirm');
    await pages[citizen].click('#confirm-btn');
    await pages[citizen].waitForFunction(() => document.body.innerText.includes('Sealed:'));
    await pages[citizen].click('[data-tab="log"]');
    await pages[citizen].waitForSelector('.log-item');
    await sleep(200);
    await shot(pages[citizen], '28-phone-log');
    await pages[citizen].click('[data-tab="play"]');
    await pages[citizen].waitForSelector('.hero-card');

    // ---------------- TV rules overlay & mute ----------------
    await tv.keyboard.press('r');
    await tv.waitForSelector('.tv-rules-overlay.show .rvt');
    await sleep(300);
    await shot(tv, '29-tv-rules');
    await tv.keyboard.press('Escape');
    await tv.waitForSelector('.tv-rules-overlay.show', { state: 'detached' }).catch(() => {});

    // ---------------- Host: pause, resume, end round 1 → round 2 ----------------
    await openHostControls();
    await sleep(200);
    await shot(pages[0], '30-phone-host-sheet');
    await pages[0].click('[data-host-action="pause"]');
    await tv.waitForSelector('.dash.paused');
    await sleep(200);
    await shot(tv, '31-tv-paused');
    await openHostControls();
    await pages[0].click('[data-host-action="resume"]');
    await tv.waitForSelector('.dash.paused', { state: 'detached' });

    await openHostControls();
    await pages[0].click('[data-host-action="endRoundAsk"]');
    await pages[0].waitForSelector('#host-confirm-btn');
    await pages[0].click('#host-confirm-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 6000 });
    await sleep(2300);
    await shot(tv, '32-tv-reveal-round2-cure');
    await sleep(1700);
    await shot(tv, '33-tv-reveal-round2-infected');
    await skipReveals();
    await tv.waitForSelector('.dash');
    await tv.waitForFunction(() => document.querySelector('.dr-num')?.textContent === '2', null, { timeout: 6000 });
    await sleep(300);
    await shot(tv, '34-tv-dashboard-round2');
    await pages[0].waitForFunction(() => document.querySelector('.round-pill')?.textContent.includes('2'));

    // White-box: find the antibody holder for the cure missions
    const room = srv.liveRooms.get(code);
    const state = room.gameState;
    const holder = Object.values(state.players).find((p) => p.antibody);
    const holderName = holder.name;
    log('holder is', holderName);

    // ---------------- Round 2: Researcher targets the holder ----------------
    await pages[r2].click('[data-open-action="research"]');
    await pages[r2].waitForSelector('.sheet');
    await pages[r2].locator('.target-row', { hasText: holderName }).click();
    await pages[r2].waitForSelector('#confirm-btn');
    await pages[r2].click('#confirm-btn');
    await pages[r2].waitForFunction(() => document.body.innerText.includes('Submitted this round'));

    await openHostControls();
    await pages[0].click('[data-host-action="endRoundAsk"]');
    await pages[0].waitForSelector('#host-confirm-btn');
    await pages[0].click('#host-confirm-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 6000 });
    await sleep(2600);
    await shot(tv, '35-tv-reveal-cure-progress');
    await skipReveals();
    await tv.waitForSelector('.dash');
    await tv.waitForFunction(() => document.querySelector('.dr-num')?.textContent === '3', null, { timeout: 6000 });
    await sleep(300);
    await shot(tv, '36-tv-dashboard-round3');

    // ---------------- Round 3: second successful mission → cure completes → result ----------------
    await pages[r1].click('[data-open-action="research"]');
    await pages[r1].waitForSelector('.sheet');
    await pages[r1].locator('.target-row', { hasText: holderName }).click();
    await pages[r1].waitForSelector('#confirm-btn');
    await pages[r1].click('#confirm-btn');
    await pages[r1].waitForFunction(() => document.body.innerText.includes('Submitted this round'));

    await openHostControls();
    await pages[0].click('[data-host-action="endRoundAsk"]');
    await pages[0].waitForSelector('#host-confirm-btn');
    await pages[0].click('#host-confirm-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 6000 });
    await sleep(2700);
    await shot(tv, '37-tv-reveal-cure-complete');
    const finalState = await skipReveals();
    if (finalState !== 'result') throw new Error('Expected result screen, got ' + finalState);
    await sleep(600);
    await shot(tv, '38-tv-result');
    await shot(tv, '38b-tv-result-full', { fullPage: false });

    for (const p of pages) await p.waitForSelector('.result-screen', { timeout: 8000 });
    await sleep(400);
    await shot(pages[0], '39-phone-result-host', { fullPage: true });
    await shot(pages[citizen], '40-phone-result-citizen', { fullPage: true });
    const resultText = await pages[citizen].locator('.result-screen').innerText();
    if (!resultText.includes('Secret Keeper bonus')) throw new Error('Secret Keeper bonus missing on phone result');
    if (!resultText.includes('Sealed role guesses')) throw new Error('Sealed role guesses missing on phone result');
    if (!resultText.includes('Correct — guesser +2')) throw new Error('Correct guess line missing on phone result');
    const tvResultText = await tv.locator('.tv-result').innerText();
    if (!tvResultText.includes('CITIZENS WIN')) throw new Error('TV result missing winner');
    if (!tvResultText.includes('Secret Keeper bonus')) throw new Error('TV result missing Secret Keeper');
    if (!tvResultText.includes('Sealed role guesses')) throw new Error('TV result missing guesses');
    log('result:', JSON.stringify({ winner: state.result.winner, reason: state.result.reason, guesses: state.result.guesses.length, secretRecipients: state.result.secretBonus.recipients.length }));

    // ---------------- Rematch → lobby ----------------
    await pages[0].click('#rematch-btn');
    await pages[0].waitForSelector('.lobby-screen', { timeout: 8000 });
    await tv.waitForSelector('.lobby-tv', { timeout: 8000 });
    await sleep(400);
    await shot(tv, '41-tv-lobby-rematch');

    log('DONE. errors:', errors.length);
    if (errors.length) {
      for (const e of errors) console.log('  ', e);
    }
  } finally {
    await browser.close();
    await srv.close();
  }
  if (errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[qa] FAILED:', err);
  for (const e of errors) console.error('  ', e);
  process.exit(1);
});
