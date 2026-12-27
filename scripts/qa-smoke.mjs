// Full-platform browser QA (system Chrome via playwright-core):
// admin login + key generation → host creates session → TV waiting room →
// 8 phones join → host starts Virus → full game via real UI → global points
// settle → finish to waiting room → admin points/session management → cleanup.
// Usage: node scripts/qa-smoke.mjs   (screenshots go to ./qa)
process.env.ADMIN_KEY = 'qa-admin-key';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA_DIR = path.join(__dirname, '..', 'qa');
fs.mkdirSync(QA_DIR, { recursive: true });

const PORT = 3100;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Rex', 'Nia', 'Omar'];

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

// Waiting-room points: new decluttered phone exposes data-points on .waiting-room;
// fall back to the legacy .pc-value card on older builds.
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
    // ---------------- Admin: login, settings, generate key ----------------
    const adminCtx = await browser.newContext({ viewport: { width: 1320, height: 940 } });
    const admin = await adminCtx.newPage();
    attach(admin, 'admin');
    await admin.goto(`${URL}/admin`);
    await admin.waitForSelector('#admin-key');
    await shot(admin, '01-admin-login');
    await admin.fill('#admin-key', 'qa-admin-key');
    await admin.click('#admin-login button[type=submit]');
    await admin.waitForSelector('.stat-row');
    await sleep(250);
    await shot(admin, '02-admin-overview-empty');

    // Admin is numbers-first with tabs: settings and keys live in their own panels.
    await admin.click('[data-admin-tab="settings"]');
    await admin.waitForSelector('#default-points', { state: 'visible' });
    await admin.fill('#default-points', '25');
    await admin.click('#settings-form button[type=submit]');
    await sleep(500);
    await admin.click('[data-admin-tab="keys"]');
    await admin.waitForSelector('#keys-form', { state: 'visible' });
    await admin.fill('#key-label', 'QA game night');
    await admin.click('#keys-form button[type=submit]');
    await admin.waitForSelector('.key-row .key-id');
    const keyId = (await admin.locator('.key-row .key-id').first().textContent()).trim();
    log('creation key', keyId);
    await sleep(250);
    await shot(admin, '03-admin-overview-key');

    // ---------------- Host: create session with key ----------------
    const hostCtx = await browser.newContext({ viewport: { width: 1320, height: 940 } });
    const host = await hostCtx.newPage();
    attach(host, 'host');
    await host.goto(`${URL}/host`);
    await host.waitForSelector('#f-key');
    await shot(host, '04-host-create');
    await host.fill('#f-key', keyId);
    await host.fill('#f-host', 'Game Master');
    await host.fill('#f-session', 'QA Night');
    await host.fill('#f-points', '100');
    await host.click('#create-btn');
    await host.waitForSelector('.dash-wrap', { timeout: 10000 });
    await host.waitForSelector('.join-code');
    const code = (await host.locator('.join-code').textContent()).trim();
    log('session code', code);
    await sleep(350);
    await shot(host, '05-host-dashboard-empty');

    // ---------------- TV: connect by code ----------------
    const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const tv = await tvCtx.newPage();
    attach(tv, 'tv');
    await tv.goto(`${URL}/tv`);
    await tv.waitForSelector('#tv-code-input');
    await shot(tv, '06-tv-landing');
    await tv.fill('#tv-code-input', code);
    await tv.click('#tv-code-form button[type=submit]');
    await host.waitForSelector('[data-approve-tv]', { timeout: 9000 });
    await host.click('[data-approve-tv]');
    await tv.waitForSelector('.tw-root', { timeout: 10000 });
    await sleep(700);
    await shot(tv, '07-tv-waiting-empty');

    // ---------------- 8 phones join ----------------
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
      await page.goto(`${URL}/play?session=${code}`);
      await page.waitForSelector('#name-input');
      if (i === 0) await shot(page, '08-phone-landing');
      await page.fill('#name-input', NAMES[i]);
      await page.fill('#phrase-input', `${NAMES[i]} runs the night!`);
      await page.click('#join-btn');
      await page.waitForSelector('.waiting-room', { timeout: 9000 });
      pages.push(page);
    }
    await waitFor(async () => (await tv.locator('.ltv-player').count()) === 8, 8000, 'tv 8 members');
    await waitFor(async () => (await host.locator('.member-row').count()) === 8, 8000, 'host 8 members');
    await sleep(500);
    await shot(pages[0], '09-phone-waiting-room');
    await shot(tv, '10-tv-waiting-full');
    await shot(host, '11-host-dashboard-members');

    // Reconnect buttons on phone, TV and host: clicking forces a fresh socket
    // handshake and keeps the latest snapshot on screen.
    await pages[0].waitForSelector('#phone-reconnect', { state: 'visible', timeout: 6000 });
    await pages[0].click('#phone-reconnect');
    await pages[0].waitForSelector('.waiting-room', { timeout: 7000 });
    await tv.waitForSelector('#tv > .tv-corner [data-fg-reconnect]', { state: 'visible', timeout: 6000 });
    await tv.click('#tv > .tv-corner [data-fg-reconnect]');
    await waitFor(async () => (await tv.locator('.tw-root').count()) === 1, 7000, 'TV stays attached after reconnect');
    await host.waitForSelector('.d-top-actions [data-fg-reconnect]', { state: 'visible', timeout: 6000 });
    await host.click('.d-top-actions [data-fg-reconnect]');
    await waitFor(async () => (await host.locator('.member-row').count()) === 8, 7000, 'host refreshes state after reconnect');
    await sleep(250);
    await shot(host, '11a-host-after-reconnect');

    // ---------------- Host configures & starts game ----------------
    await host.waitForSelector('[data-opt="roundMinutes"]');
    await host.selectOption('[data-opt="roundMinutes"]', '30');
    await sleep(350);
    await host.click('#start-game-btn');

    // ---- Pre-game briefing gate: TV guide + phone instructions; draw locked ----
    await host.waitForSelector('#start-dealing-btn', { timeout: 9000 });
    await tv.waitForSelector('.tv-briefing', { timeout: 10000 });
    await tv.waitForFunction(() => (document.querySelector('#tv-briefing-slide')?.innerText || '').trim().length > 0, null, { timeout: 10000 });
    for (const p of pages) await p.waitForSelector('.briefing-screen', { timeout: 10000 });
    await pages[0].waitForSelector('#briefing-rules .rules-doc .rule-sec', { timeout: 9000 });
    const tvBriefText = await tv.locator('.tv-briefing').innerText();
    if (!/how to play/i.test(tvBriefText)) throw new Error('TV briefing missing how-to-play guide: ' + tvBriefText.slice(0, 120));
    const phoneBriefText = await pages[0].locator('.briefing-screen').innerText();
    if (!/pre-game briefing/i.test(phoneBriefText) || !/rules/i.test(phoneBriefText)) throw new Error('Phone briefing missing instructions');
    if (await pages[0].locator('#draw-btn').count()) throw new Error('Draw button must not exist during the pre-game briefing');
    if (!(await pages[0].locator('#briefing-characters-btn').isVisible())) throw new Error('Phone briefing missing Roles & characters button');
    await sleep(400);
    await shot(pages[0], '11a-phone-briefing');
    await shot(tv, '11b-tv-briefing');
    await shot(host, '11c-host-briefing');

    // Host clicks "Start game — open the draw".
    await host.click('#start-dealing-btn');
    await host.waitForSelector('#begin-btn', { timeout: 9000 });
    await tv.waitForSelector('.deal-tv', { timeout: 10000 });
    for (const p of pages) await p.waitForSelector('.deal-screen', { timeout: 10000 });
    await sleep(350);
    await shot(pages[0], '12-phone-deal-back');
    await shot(tv, '13-tv-deal-empty');
    await shot(host, '14-host-dealing');

    // Reconnect stays reachable during the game (phone pill + TV game corner).
    await pages[0].waitForSelector('#phone-reconnect', { state: 'visible', timeout: 6000 });
    await tv.waitForSelector('.tv-game-mount .tv-corner [data-fg-reconnect]', { state: 'visible', timeout: 6000 });
    // Instructions are reachable on the phone during the deal too ("?" rules button).
    await pages[0].waitForSelector('#v-rules-btn', { timeout: 6000 });
    await pages[0].click('#v-rules-btn');
    await pages[0].waitForSelector('.rules-overlay .rules-panel', { timeout: 5000 });
    const dealRulesText = await pages[0].locator('.rules-overlay').innerText();
    if (!/RULES & HOW TO PLAY/i.test(dealRulesText)) throw new Error('Deal-screen rules overlay missing rules');
    await shot(pages[0], '13b-phone-rules-dealing');
    await pages[0].click('.rules-overlay [data-close-rules]');
    await pages[0].waitForSelector('.rules-overlay', { state: 'detached' });

    for (let i = 0; i < 4; i++) {
      await pages[i].click('#draw-btn');
      await pages[i].waitForSelector('.reveal-card');
    }
    await waitFor(async () => (await tv.locator('.dt-card.drawn').count()) === 4, 5000, '4 drawn');
    await sleep(400);
    await shot(tv, '15-tv-deal-half');
    for (let i = 4; i < 8; i++) {
      await pages[i].click('#draw-btn');
      await pages[i].waitForSelector('.reveal-card');
    }
    await waitFor(async () => (await tv.locator('.dt-card.drawn').count()) === 8, 5000, '8 drawn');
    await waitFor(async () => !(await host.locator('#begin-btn').isDisabled()), 7000, 'begin enabled');
    await sleep(400);
    await shot(pages[0], '16-phone-deal-revealed');
    await shot(tv, '17-tv-deal-all');
    await shot(host, '18-host-dealing-ready');

    await host.click('#begin-btn');

    // skip TV reveal cards
    const skipReveals = async () => {
      for (let i = 0; i < 140; i++) {
        const st = await tv.evaluate(() => {
          const r = document.querySelector('.tv-reveal');
          if (!r) return 'none';
          if (r.classList.contains('result')) return 'result';
          return r.classList.contains('show') ? 'show' : 'none';
        });
        if (st === 'result' || st === 'none') return st;
        await tv.mouse.click(960, 560);
        await sleep(110);
      }
      throw new Error('reveals did not finish');
    };
    // Phones show a full-screen Big Reveal alert layer (data-dismiss-alert) for
    // public events; click through queued alerts so game controls stay clickable.
    const dismissAlerts = async (page) => {
      let quiet = 0;
      for (let i = 0; i < 160 && quiet < 5; i++) {
        const had = await page.evaluate(() => {
          const el = document.querySelector('[data-dismiss-alert]');
          if (!el) return false;
          el.click();
          return true;
        });
        if (had) {
          quiet = 0;
          await sleep(110);
        } else {
          quiet += 1;
          await sleep(90);
        }
      }
    };
    const dismissAllAlerts = async () => {
      for (const p of pages) await dismissAlerts(p);
    };
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await sleep(400);
    await shot(tv, '19-tv-reveal-round1');
    await skipReveals();
    await tv.waitForSelector('.dash', { timeout: 9000 });
    await tv.waitForFunction(() => document.querySelector('.dr-num')?.textContent === '1');
    for (const p of pages) await p.waitForSelector('.hero-role h2', { timeout: 9000 });
    await dismissAllAlerts();
    // Phone rules are available during play as well.
    for (const p of pages) await p.waitForSelector('#v-rules-btn', { timeout: 6000 });
    await sleep(400);
    await shot(tv, '20-tv-dashboard-r1');
    await shot(host, '21-host-playing-r1');

    const roles = [];
    for (const p of pages) roles.push((await p.locator('.hero-role h2').textContent()).trim());
    log('roles:', roles.map((r, i) => `${NAMES[i]}=${r}`).join(', '));
    const idx = (role) => roles.indexOf(role);
    const lastIdx = (role) => roles.lastIndexOf(role);
    const t1 = idx('Terrorist');
    const t2 = lastIdx('Terrorist');
    const r1 = idx('Researcher');
    const r2 = lastIdx('Researcher');
    const journalist = idx('Journalist');
    const officer = idx('Officer');
    const citizen = idx('Ordinary Citizen');
    await shot(pages[t1], '22-phone-play-terrorist');
    await shot(pages[citizen], '23-phone-play-citizen');

    // White-box: antibody holder + a non-holder citizen to seed the virus on
    const room = [...srv.liveRooms.values()].find((r) => r.sessionId);
    const st = room.gameState;
    const holderP = Object.values(st.players).find((p) => p.antibody);
    const holderIdx = NAMES.indexOf(holderP.name);
    const seedP = Object.values(st.players).find((p) => p.role === 'citizen' && !p.antibody);
    const seedIdx = NAMES.indexOf(seedP.name);
    log('holder', holderP.name, '| seed target', seedP.name);

    // ---------------- Journalist investigates the holder ----------------
    await pages[journalist].click('[data-open-action="investigate"]');
    await pages[journalist].waitForSelector('.sheet');
    await pages[journalist].locator('.target-row', { hasText: holderP.name }).click();
    await pages[journalist].waitForSelector('#confirm-btn');
    await pages[journalist].click('#confirm-btn');
    await pages[journalist].waitForSelector('.result-modal.reveal-role', { timeout: 7000 });
    await sleep(300);
    await shot(pages[journalist], '24-phone-investigation-result');
    const invText = await pages[journalist].locator('.result-modal.reveal-role').innerText();
    if (!/ordinary citizen/i.test(invText)) throw new Error('Investigation result wrong: ' + invText);
    await pages[journalist].click('.result-modal [data-close-modal]');
    await pages[journalist].waitForSelector('.result-modal.reveal-role', { state: 'detached' });

    // ---------------- Citizen: self-test + sealed guess on T1 ----------------
    await pages[citizen].click('[data-open-action="test"]');
    await pages[citizen].waitForSelector('#confirm-btn');
    await pages[citizen].click('#confirm-btn');
    await pages[citizen].waitForSelector('.result-modal.neg', { timeout: 7000 });
    await sleep(250);
    await shot(pages[citizen], '25-phone-test-result');
    await pages[citizen].click('.result-modal [data-close-modal]');
    await pages[citizen].waitForSelector('.result-modal.neg', { state: 'detached' });

    await pages[citizen].click('[data-open-action="guess"]');
    await pages[citizen].waitForSelector('.sheet');
    await pages[citizen].locator('.target-row', { hasText: NAMES[t1] }).click();
    await pages[citizen].waitForSelector('[data-pick-role="terrorist"]');
    await sleep(200);
    await shot(pages[citizen], '26-phone-role-pick');
    await pages[citizen].click('[data-pick-role="terrorist"]');
    await pages[citizen].waitForSelector('#confirm-btn');
    await sleep(180);
    await shot(pages[citizen], '27-phone-guess-confirm');
    await pages[citizen].click('#confirm-btn');
    await pages[citizen].waitForFunction(() => document.body.innerText.includes('Sealed:'));
    await pages[citizen].click('[data-tab="log"]');
    await pages[citizen].waitForSelector('.log-item');
    const logTime = await pages[citizen].locator('.log-item .log-time').first().textContent().catch(() => '');
    if (!/\d{1,2}:\d{2}/.test(logTime || '')) throw new Error('Private log item missing timestamp: ' + logTime);
    // Living players can switch the Log tab to the same public info log as the TV.
    await pages[citizen].click('[data-log-tab="public"]');
    await pages[citizen].waitForSelector('.publog-card', { timeout: 5000 });
    await pages[citizen].click('[data-log-tab="private"]');
    await pages[citizen].waitForSelector('.log-item');
    await sleep(200);
    await shot(pages[citizen], '28-phone-log');
    await pages[citizen].click('[data-tab="play"]');
    await pages[citizen].waitForSelector('.hero-card');

    // ---------------- Terrorist releases the virus on the non-holder citizen ----------------
    await pages[t1].click('[data-open-action="use_virus"]');
    await pages[t1].waitForSelector('.sheet');
    await sleep(180);
    await shot(pages[t1], '29-phone-target-sheet');
    await pages[t1].locator('.target-row', { hasText: seedP.name }).click();
    await pages[t1].waitForSelector('#confirm-btn');
    await pages[t1].click('#confirm-btn');
    await pages[t1].waitForFunction(() => document.body.innerText.includes('Virus already released'));

    // ---------------- Researcher R1 mission on a non-holder (the other Terrorist) ----------------
    await pages[r1].click('[data-open-action="research"]');
    await pages[r1].waitForSelector('.sheet');
    await pages[r1].locator('.target-row', { hasText: NAMES[t2] }).click();
    await pages[r1].waitForSelector('#confirm-btn');
    await pages[r1].click('#confirm-btn');
    await pages[r1].waitForFunction(() => document.body.innerText.includes('Submitted this round'));

    // ---------------- Officer shoots the Journalist ----------------
    await pages[officer].click('[data-open-action="shoot"]');
    await pages[officer].waitForSelector('.sheet');
    await pages[officer].locator('.target-row', { hasText: NAMES[journalist] }).click();
    await pages[officer].waitForSelector('#confirm-btn');
    await pages[officer].click('#confirm-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await sleep(600);
    await shot(tv, '30-tv-death-reveal');
    await waitFor(async () => (await pages[journalist].locator('.elim-overlay').count()) === 1, 7000, 'journalist eliminated overlay');
    await sleep(250);
    await shot(pages[journalist], '31-phone-eliminated');
    await pages[journalist].click('[data-close-elim]');
    await sleep(150);
    // Eliminated viewers ("spectating") get a Public log tab showing the same TV log.
    const pubTab = pages[journalist].locator('[data-tab="log"]');
    await pubTab.waitFor({ timeout: 5000 });
    const pubLabel = (await pubTab.innerText()).trim();
    if (!/public log/i.test(pubLabel)) throw new Error('Eliminated viewer tab missing Public log: ' + pubLabel);
    await pubTab.click();
    await pages[journalist].waitForSelector('.publog-card .pl-entry', { timeout: 5000 });
    const deadLogText = await pages[journalist].locator('.publog-card').innerText();
    if (!/eliminated/i.test(deadLogText)) throw new Error('Public log missing elimination: ' + deadLogText.slice(0, 160));
    await shot(pages[journalist], '31c-phone-dead-public-log');
    await skipReveals();
    await tv.waitForSelector('.dash');

    // ---------------- Host: pause, resume, end round 1 → round 2 ----------------
    await host.click('#pause-btn');
    await tv.waitForSelector('.dash.paused', { timeout: 6000 });
    await sleep(250);
    await shot(tv, '32-tv-paused');
    await host.waitForSelector('#resume-btn');
    await host.click('#resume-btn');
    await tv.waitForSelector('.dash.paused', { state: 'detached' });

    await host.click('#end-round-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await sleep(1400);
    await shot(tv, '33-tv-reveal-round1-results');
    await skipReveals();
    // Round 1 is over: the TV waits for the host, who presses Start Round 2.
    await tv.waitForSelector('.dash.waiting', { timeout: 8000 });
    await host.waitForFunction(() => document.body.innerText.includes('Start Round 2'), null, { timeout: 8000 });
    await sleep(250);
    await shot(tv, '33b-tv-waiting-for-host');
    await shot(host, '33c-host-between-rounds');
    await host.click('#start-round-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await sleep(700);
    await shot(tv, '33d-tv-reveal-round2');
    await skipReveals();
    await tv.waitForSelector('.dash:not(.waiting)', { timeout: 8000 });
    await tv.waitForFunction(() => document.querySelector('.dr-num')?.textContent === '2', null, { timeout: 7000 });
    await pages[0].waitForFunction(() => document.querySelector('.round-pill')?.textContent.includes('2'));
    await dismissAllAlerts();
    await sleep(350);
    await shot(tv, '34-tv-dashboard-r2');

    // ---------------- Round 2: Researcher mission on the holder → progress 1 at R3 ----------------
    await pages[r2].click('[data-open-action="research"]');
    await pages[r2].waitForSelector('.sheet');
    await pages[r2].locator('.target-row', { hasText: holderP.name }).click();
    await pages[r2].waitForSelector('#confirm-btn');
    await pages[r2].click('#confirm-btn');
    await pages[r2].waitForFunction(() => document.body.innerText.includes('Submitted this round'));
    await host.click('#end-round-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await sleep(2000);
    await shot(tv, '35-tv-reveal-cure-progress');
    await skipReveals();
    await tv.waitForSelector('.dash.waiting', { timeout: 8000 });
    await host.waitForFunction(() => document.body.innerText.includes('Start Round 3'), null, { timeout: 8000 });
    await host.click('#start-round-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await skipReveals();
    await tv.waitForSelector('.dash:not(.waiting)', { timeout: 8000 });
    await tv.waitForFunction(() => document.querySelector('.dr-num')?.textContent === '3', null, { timeout: 7000 });
    await dismissAllAlerts();
    await sleep(300);
    await shot(tv, '36-tv-dashboard-r3');

    // ---------------- Round 3: second successful mission → cure → Citizens win ----------------
    await pages[r1].click('[data-open-action="research"]');
    await pages[r1].waitForSelector('.sheet');
    await pages[r1].locator('.target-row', { hasText: holderP.name }).click();
    await pages[r1].waitForSelector('#confirm-btn');
    await pages[r1].click('#confirm-btn');
    await pages[r1].waitForFunction(() => document.body.innerText.includes('Submitted this round'));
    await host.click('#end-round-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await sleep(2700);
    await shot(tv, '37-tv-reveal-cure-complete');
    const finalState = await skipReveals();
    if (finalState !== 'result') throw new Error('Expected TV result screen, got ' + finalState);
    await sleep(700);
    await shot(tv, '38-tv-result');

    for (const p of pages) await p.waitForSelector('.result-screen', { timeout: 9000 });
    await dismissAllAlerts();
    await sleep(500);
    const citizenText = await pages[citizen].locator('.result-screen').innerText();
    for (const needle of ['Secret Keeper bonus', 'Sealed role guesses', 'Correct — guesser +2']) {
      if (!citizenText.includes(needle)) throw new Error('Phone result missing: ' + needle);
    }
    if (!citizenText.includes('Victory!')) throw new Error('Citizen should see Victory!');
    const tvResultText = await tv.locator('.tv-result').innerText();
    if (!tvResultText.includes('CITIZENS WIN')) throw new Error('TV result missing winner');
    // Both result screens explain how the win happened (result.win → winExplanation).
    await tv.waitForSelector('.tvr-why .tvr-why-headline', { timeout: 6000 });
    const tvWhyText = await tv.locator('.tvr-why').innerText();
    if (!/HOW THE WIN HAPPENED/i.test(tvWhyText)) throw new Error('TV result missing win-explanation kicker: ' + tvWhyText.slice(0, 120));
    if (!/Cure developed/i.test(tvWhyText)) throw new Error('TV win explanation missing cure headline: ' + tvWhyText.slice(0, 160));
    if ((await tv.locator('.tvr-why .tvr-why-row').count()) < 1) throw new Error('TV win explanation has no evidence rows');
    await pages[citizen].waitForSelector('.res-why .res-why-headline', { timeout: 6000 });
    const phoneWhyText = await pages[citizen].locator('.res-why').innerText();
    if (!/WHY THIS RESULT/i.test(phoneWhyText)) throw new Error('Phone result missing win-explanation kicker: ' + phoneWhyText.slice(0, 120));
    if (!/Cure developed/i.test(phoneWhyText)) throw new Error('Phone win explanation missing cure headline: ' + phoneWhyText.slice(0, 160));
    if ((await pages[citizen].locator('.res-why .res-why-row').count()) < 1) throw new Error('Phone win explanation has no evidence rows');
    // Phone rules stay reachable on the final result screen.
    for (const p of pages) await p.waitForSelector('#v-rules-btn', { timeout: 6000 });
    await pages[citizen].click('#v-rules-btn');
    await pages[citizen].waitForSelector('.rules-overlay .rules-panel', { timeout: 5000 });
    await pages[citizen].click('.rules-overlay [data-close-rules]');
    await pages[citizen].waitForSelector('.rules-overlay', { state: 'detached' });
    await shot(pages[citizen], '39-phone-result-citizen', { fullPage: true });
    await shot(host, '40-host-game-ended');

    const res = st.result;
    log('result:', JSON.stringify({ winner: res.winner, reason: res.reason, guesses: res.guesses.length }));
    // Global points: 100 + delta
    const userPoints = {};
    for (const pl of st.order) {
      const p = srv.liveRooms.get(room.code).players.get(pl);
      userPoints[p.name] = 100 + res.points[p.id];
    }

    // ---------------- Finish game → waiting room with updated points ----------------
    await host.click('#finish-game-btn');
    await host.waitForSelector('#start-game-btn', { timeout: 9000 });
    await tv.waitForSelector('.tw-root', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.waiting-room', { timeout: 9000 });
    await sleep(500);
    const citizenPts = await waitingPoints(pages[citizen]);
    log('citizen global points after game:', citizenPts, '(expected', userPoints[NAMES[citizen]] + ')');
    if (Number(citizenPts) !== userPoints[NAMES[citizen]]) throw new Error('Waiting room did not show updated global points');
    await shot(pages[citizen], '41-phone-waiting-after-game');
    await shot(host, '42-host-waiting-after-game');
    await shot(tv, '43-tv-waiting-after-game');

    // ---------------- Admin: updated users & points, adjust points, delete session ----------------
    await admin.click('#refresh-btn');
    await sleep(600);
    await admin.click('[data-admin-tab="users"]');
    await admin.waitForSelector('[data-admin-panel="users"] .data-row', { state: 'visible' });
    const adminText = await admin.locator('#dash-app').innerText();
    for (const n of NAMES) if (!adminText.includes(n)) throw new Error('Admin overview missing user ' + n);
    const firstUserId = NAMES[citizen];
    // adjust points through the admin UI for the first user row matching the citizen's user id
    const citizenUserRow = admin.locator('.data-row', { hasText: NAMES[citizen] }).first();
    await citizenUserRow.locator('.dr-pts-input').fill('777');
    await citizenUserRow.locator('[data-set-points]').click();
    await sleep(700);
    await pages[citizen].waitForFunction(
      () => {
        const w = document.querySelector('.waiting-room');
        const v = w?.dataset?.points ?? w?.querySelector('.pc-value')?.textContent;
        return String(v ?? '').trim() === '777';
      },
      null,
      { timeout: 7000 },
    );
    await admin.click('#refresh-btn');
    await sleep(600);
    await shot(admin, '44-admin-overview-users');
    await shot(admin, '45-admin-overview-full', { fullPage: true });

    // Admin deletes the session from its detail drawer → host, TV and players are all sent back
    await admin.click('[data-admin-tab="sessions"]');
    await admin.waitForSelector('.session-row', { state: 'visible' });
    await admin.locator('.session-row').first().click();
    await admin.waitForSelector('.session-detail', { state: 'visible' });
    await admin.locator('.session-detail [data-delete-session]').first().click();
    await host.waitForSelector('#f-key', { timeout: 9000 });
    await tv.waitForSelector('#tv-code-input', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('#name-input', { timeout: 9000 });
    await sleep(400);
    await shot(admin, '46-admin-after-delete');

    log('DONE. errors:', errors.length);
    if (errors.length) for (const e of errors) console.log('  ', e);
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
