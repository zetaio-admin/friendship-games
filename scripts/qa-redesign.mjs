// Redesign visual QA — captures the "Game Night Broadcast" UI for BOTH games at
// phone 390×844 + 320×568 and TV 1920×1080 + 1366×768 into ./qa/redesign:
// waiting rooms, deal / draw, play (partial submissions), dramatic elimination
// reveal + phone alerts, cure / round-result / checkpoint reveals, final results
// and the session final standings.
// Usage: node scripts/qa-redesign.mjs
process.env.ADMIN_KEY = 'qa-admin-key';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'qa', 'redesign');
fs.mkdirSync(OUT, { recursive: true });

const PORT = 3200;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Rex', 'Nia', 'Omar'];

const errors = [];
const log = (...a) => console.log('[redesign]', ...a);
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
    await sleep(80);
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
  const srv = createAppServer({ port: PORT, quiet: true, store });
  await new Promise((resolve) => srv.httpServer.listen(PORT, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });

  const shot = async (page, name, opts = {}) => {
    await page.screenshot({ path: path.join(OUT, name + '.png'), ...opts });
    log('shot', name);
  };

  // All phone pages (filled after join); shared by the alert-dismiss helpers.
  const pages = [];

  // Skip TV reveal cards (works for .tv-reveal and .ro-tv-reveal).
  const skipReveals = async (page, sel = '.tv-reveal') => {
    const vp = page.viewportSize();
    for (let i = 0; i < 160; i++) {
      const st = await page.evaluate((s) => {
        const r = document.querySelector(s);
        if (!r) return 'none';
        if (r.classList.contains('result')) return 'result';
        return r.classList.contains('show') ? 'show' : 'none';
      }, sel);
      if (st === 'result' || st === 'none') return st;
      await page.mouse.click(vp.width / 2, vp.height / 2);
      await sleep(110);
    }
    throw new Error('reveals did not finish');
  };

  // Tap through phone Big Reveal alerts ([data-dismiss-alert]) so controls stay clickable.
  const dismissAlerts = async (page) => {
    let quiet = 0;
    for (let i = 0; i < 160 && quiet < 4; i++) {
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
        await sleep(80);
      }
    }
  };
  const dismissAll = async () => {
    for (const p of pages) await dismissAlerts(p);
  };

  // Wait until the currently visible TV Big Reveal / result title matches text.
  const waitRevealTitle = (page, needle, sel = '.tv-reveal') =>
    page.waitForFunction(
      ({ s, n }) => {
        const r = document.querySelector(s);
        if (!r || !r.classList.contains('show')) return false;
        const t = r.querySelector('.br-title, .tvr-head h1, .ro-tvr-head h1');
        return !!t && t.textContent.toLowerCase().includes(n.toLowerCase());
      },
      { s: sel, n: needle },
      { timeout: 12000, polling: 60 },
    );

  // Public-event alerts are sound-only on phones now: assert no blocking alert overlay appears.
  const assertNoPhoneAlert = async (page, where) => {
    if ((await page.locator('.v-alert-layer').count()) > 0) throw new Error('Phone showed a blocking public alert overlay: ' + where);
  };

  // Host force-resolves one whole Remove One round: play → keep → result, then
  // optionally starts the next round.
  const forceRound = async (host, { next = true } = {}) => {
    await host.waitForSelector('#end-round-btn', { timeout: 8000 });
    await host.click('#end-round-btn'); // play → keep
    await host.waitForSelector('#end-round-btn', { timeout: 8000 });
    await host.click('#end-round-btn'); // keep → result
    if (next) {
      await host.waitForSelector('#start-round-btn', { timeout: 8000 });
      await host.click('#start-round-btn');
    }
  };

  try {
    // ---------------- Admin + host + TVs ----------------
    const adminCtx = await browser.newContext({ viewport: { width: 1320, height: 940 } });
    const admin = await adminCtx.newPage();
    attach(admin, 'admin');
    await admin.goto(`${URL}/admin`);
    await admin.waitForSelector('#admin-key');
    await admin.fill('#admin-key', 'qa-admin-key');
    await admin.click('#admin-login button[type=submit]');
    await admin.waitForSelector('.stat-row');
    await admin.click('[data-admin-tab="settings"]');
    await admin.fill('#default-points', '25');
    await admin.click('#settings-form button[type=submit]');
    await sleep(450);
    await admin.click('[data-admin-tab="keys"]');
    await admin.fill('#key-label', 'Redesign night');
    await admin.click('#keys-form button[type=submit]');
    await admin.waitForSelector('.key-row .key-id');
    const keyId = (await admin.locator('.key-row .key-id').first().textContent()).trim();

    const hostCtx = await browser.newContext({ viewport: { width: 1320, height: 940 } });
    const host = await hostCtx.newPage();
    attach(host, 'host');
    await host.goto(`${URL}/host`);
    await host.waitForSelector('#f-key');
    await host.fill('#f-key', keyId);
    await host.fill('#f-host', 'Game Master');
    await host.fill('#f-session', 'Broadcast Night');
    await host.fill('#f-points', '100');
    await host.click('#create-btn');
    await host.waitForSelector('.dash-wrap', { timeout: 10000 });
    await host.waitForSelector('.join-code');
    const code = (await host.locator('.join-code').textContent()).trim();
    log('session code', code);

    const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    const tv = await tvCtx.newPage();
    attach(tv, 'tv1920');
    await tv.goto(`${URL}/tv`);
    await tv.waitForSelector('#tv-code-input');
    await shot(tv, '00-tv-landing-1920');
    await tv.fill('#tv-code-input', code);
    await tv.click('#tv-code-form button[type=submit]');
    await host.waitForSelector('[data-approve-tv]', { timeout: 9000 });
    await host.click('[data-approve-tv]');
    await tv.waitForSelector('.tw-root', { timeout: 10000 });

    const tvHref = await host.locator('#open-tv-link').getAttribute('href');
    const tvSmCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
    const tvSm = await tvSmCtx.newPage();
    attach(tvSm, 'tv1366');
    await tvSm.goto(tvHref.startsWith('http') ? tvHref : `${URL}${tvHref}`);
    await tvSm.waitForSelector('.tw-root', { timeout: 10000 });

    // ---------------- 8 phones: 0–5 @390×844, 6–7 @320×568 ----------------
    for (let i = 0; i < NAMES.length; i++) {
      const small = i >= 6;
      const ctx = await browser.newContext({
        viewport: small ? { width: 320, height: 568 } : { width: 390, height: 844 },
        deviceScaleFactor: 2,
        isMobile: true,
        hasTouch: true,
      });
      const page = await ctx.newPage();
      attach(page, NAMES[i]);
      await page.goto(`${URL}/play?session=${code}`);
      await page.waitForSelector('#name-input');
      if (i === 0) await shot(page, '00-phone-landing-390');
      if (i === 6) await shot(page, '00-phone-landing-320');
      await page.fill('#name-input', NAMES[i]);
      await page.fill('#phrase-input', `${NAMES[i]} takes the crown!`);
      await page.click('#join-btn');
      await page.waitForSelector('.waiting-room', { timeout: 9000 });
      pages.push(page);
    }
    await waitFor(async () => (await tv.locator('.ltv-player').count()) === 8, 8000, 'tv 8 members');
    await waitFor(async () => (await host.locator('.member-row').count()) === 8, 8000, 'host 8 members');
    await sleep(700);
    await shot(tv, '01-tv-waiting-1920');
    await shot(tvSm, '01-tv-waiting-1366');
    await shot(pages[0], '01-phone-waiting-390');
    await shot(pages[6], '01-phone-waiting-320');

    // Waiting-screen doors: How to play + Roles & characters (one tap from the calm waiting screen)
    await pages[0].waitForSelector('#characters-btn:not([hidden])', { timeout: 8000 });
    await pages[0].click('#characters-btn');
    await pages[0].waitForSelector('#characters-overlay');
    await sleep(300);
    await shot(pages[0], '01b-phone-characters-390');
    await pages[0].click('#characters-overlay .char-card >> nth=0');
    await sleep(300);
    await shot(pages[0], '01c-phone-characters-open-390');
    await pages[0].keyboard.press('Escape');
    await sleep(200);
    await pages[0].click('#rules-btn');
    await pages[0].waitForSelector('.rules-overlay');
    await sleep(350);
    await shot(pages[0], '01d-phone-rules-390');
    await pages[0].keyboard.press('Escape');
    await sleep(200);
    await pages[6].click('#characters-btn');
    await pages[6].waitForSelector('#characters-overlay');
    await sleep(300);
    await shot(pages[6], '01e-phone-characters-320');
    await pages[6].keyboard.press('Escape');
    await sleep(300);

    // =========================================================================
    // THE VIRUS GAME
    // =========================================================================
    await host.waitForSelector('[data-opt="roundMinutes"]');
    await host.selectOption('[data-opt="roundMinutes"]', '30');
    await sleep(300);
    await host.click('#start-game-btn');
    // Pre-game briefing gate (real sessions): TV guide + phone rules screen before the draw.
    await waitFor(
      async () => (await host.locator('#start-dealing-btn').count()) > 0 || (await host.locator('#begin-btn').count()) > 0,
      9000,
      'briefing or dealing panel',
    );
    if (await host.locator('#start-dealing-btn').count()) {
      await tv.waitForSelector('.tv-briefing .tv-briefing-slide .slide-card', { timeout: 10000 });
      await tvSm.waitForSelector('.tv-briefing .tv-briefing-slide .slide-card', { timeout: 10000 });
      await pages[0].waitForSelector('.briefing-screen .briefing-doc', { timeout: 10000 });
      await pages[6].waitForSelector('.briefing-screen .briefing-doc', { timeout: 10000 });
      await sleep(450);
      await shot(tv, '01f-tv-briefing-1920');
      await shot(tvSm, '01g-tv-briefing-1366');
      await shot(pages[0], '01i-phone-briefing-390');
      await shot(pages[6], '01j-phone-briefing-320');
      await tv.click('[data-briefing-next]');
      await sleep(350);
      await shot(tv, '01h-tv-briefing-slide2-1920');
      await host.click('#start-dealing-btn');
    }
    await host.waitForSelector('#begin-btn', { timeout: 9000 });
    await tv.waitForSelector('.deal-tv', { timeout: 10000 });
    await tvSm.waitForSelector('.deal-tv', { timeout: 10000 });
    for (const p of pages) await p.waitForSelector('.deal-screen', { timeout: 10000 });
    await sleep(350);
    await shot(tv, '02-virus-deal-1920');
    await shot(tvSm, '02-virus-deal-1366');
    await shot(pages[0], '02-virus-deal-back-390');
    await shot(pages[6], '02-virus-deal-back-320');

    for (let i = 0; i < 4; i++) {
      await pages[i].click('#draw-btn');
      await pages[i].waitForSelector('.reveal-card');
    }
    await waitFor(async () => (await tv.locator('.dt-card.drawn').count()) === 4, 5000, '4 drawn');
    await sleep(350);
    await shot(tv, '03-virus-deal-half-1920');
    for (let i = 4; i < 8; i++) {
      await pages[i].click('#draw-btn');
      await pages[i].waitForSelector('.reveal-card');
    }
    await waitFor(async () => (await tv.locator('.dt-card.drawn').count()) === 8, 5000, '8 drawn');
    await waitFor(async () => !(await host.locator('#begin-btn').isDisabled()), 7000, 'begin enabled');
    await sleep(400);
    await shot(tv, '03-virus-deal-all-1920');
    await shot(pages[0], '03-virus-deal-revealed-390');
    await shot(pages[6], '03-virus-deal-revealed-320');

    await host.click('#begin-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await sleep(450);
    await shot(tv, '04-virus-reveal-round1-1920');
    await shot(tvSm, '04-virus-reveal-round1-1366');
    await skipReveals(tv);
    await skipReveals(tvSm);
    await tv.waitForSelector('.dash', { timeout: 9000 });
    await tv.waitForFunction(() => document.querySelector('.dr-num')?.textContent === '1');
    for (const p of pages) await p.waitForSelector('.hero-role h2', { timeout: 9000 });
    await dismissAll();
    await sleep(400);
    await shot(tv, '04-virus-dashboard-1920');
    await shot(tvSm, '04-virus-dashboard-1366');

    const roles = [];
    for (const p of pages) roles.push((await p.locator('.hero-role h2').textContent()).trim());
    log('roles:', roles.map((r, i) => `${NAMES[i]}=${r}`).join(', '));

    // White-box: antibody holder + a seed target (like qa-smoke). Looked up before
    // choosing the elimination victim so the holder is never the one shot.
    const room = [...srv.liveRooms.values()].find((r) => r.sessionId);
    const st = room.gameState;
    const holderP = Object.values(st.players).find((p) => p.antibody);
    let seedP = Object.values(st.players).find((p) => p.role === 'citizen' && !p.antibody);
    const holderIdx = NAMES.indexOf(holderP.name);

    const idxAll = (role) => roles.map((r, i) => (r === role ? i : -1)).filter((i) => i >= 0);
    const terrorists = idxAll('Terrorist');
    const researchers = idxAll('Researcher');
    const officer = roles.indexOf('Officer');
    const citizens = idxAll('Ordinary Citizen');
    // Victim: a 320px phone (index 6 or 7), preferring one that is not officer/terrorist/researcher
    // and never the antibody holder (a dead holder would make the cure impossible).
    const isCore = (i) => i === officer || terrorists.includes(i) || researchers.includes(i);
    const allIdx = NAMES.map((_, i) => i);
    const victimPool = [
      [6, 7].filter((i) => !isCore(i) && i !== holderIdx),
      [6, 7].filter((i) => i !== officer && i !== holderIdx),
      [6, 7].filter((i) => i !== holderIdx),
      allIdx.filter((i) => !isCore(i) && i !== holderIdx),
      allIdx.filter((i) => i !== officer && i !== holderIdx),
      allIdx.filter((i) => i !== holderIdx),
    ];
    const p320 = victimPool.find((c) => c.length)[0];
    const victimIs320 = p320 >= 6;
    // Actors still alive after the elimination (never the victim).
    // The virus seed target must still be alive after the elimination and not the antibody holder.
    seedP =
      Object.values(st.players).find((p) => p.alive && p.role === 'citizen' && !p.antibody && p.name !== NAMES[p320]) ||
      Object.values(st.players).find((p) => p.alive && !p.antibody && p.name !== NAMES[p320]) ||
      seedP;
    const t1 = terrorists.find((i) => i !== p320);
    const researcher = researchers.find((i) => i !== p320);
    const alertPhone = citizens.find((i) => i !== p320) ?? [0, 1, 2, 3, 4, 5].find((i) => ![p320, officer, t1, researcher].includes(i));
    log('roles idx:', { t1, researcher, officer, victim: `${p320} ${NAMES[p320]}`, victimIs320, alertPhone, holder: holderP.name });

    // Phone play screens (390 terrorist + citizen, 320 sample)
    await shot(pages[t1], '04-virus-phone-play-terrorist-390');
    await shot(pages[alertPhone], '04-virus-phone-play-citizen-390');
    await shot(pages[p320], victimIs320 ? '04-virus-phone-play-320' : '04-virus-phone-play-390-b');

    // ---------------- Dramatic elimination: Officer shoots the 320px phone ----------------
    await pages[officer].click('[data-open-action="shoot"]');
    await pages[officer].waitForSelector('.sheet');
    await sleep(150);
    await shot(pages[officer], '05-virus-phone-target-sheet-390');
    await pages[officer].locator('.target-row', { hasText: NAMES[p320] }).click();
    await pages[officer].waitForSelector('#confirm-btn');
    await pages[officer].click('#confirm-btn');

    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await sleep(500);
    await shot(tv, '05-virus-tv-death-reveal-1920');
    await shot(tvSm, '05-virus-tv-death-reveal-1366');
    await pages[p320].waitForSelector('.elim-overlay', { timeout: 7000 });
    await sleep(300);
    await shot(pages[p320], victimIs320 ? '05-virus-phone-eliminated-320' : '05-virus-phone-eliminated-390');
    await sleep(650);
    await assertNoPhoneAlert(pages[alertPhone], 'death reveal');
    await shot(pages[alertPhone], '05-virus-phone-no-blocking-alert-390');

    // Dismiss everything, then pause / resume the clock for the paused state.
    await dismissAll();
    await pages[p320].click('[data-close-elim]');
    await skipReveals(tv);
    await skipReveals(tvSm);
    await tv.waitForSelector('.dash');

    await host.click('#pause-btn');
    await tv.waitForSelector('.dash.paused', { timeout: 6000 });
    await pages[alertPhone].waitForSelector('.v-banner.paused', { timeout: 6000 });
    await sleep(300);
    await shot(tv, '06-virus-paused-1920');
    await shot(pages[alertPhone], '06-virus-phone-paused-390');
    await host.waitForSelector('#resume-btn');
    await host.click('#resume-btn');
    await tv.waitForSelector('.dash.paused', { state: 'detached' });

    // Round 1 actions: release virus + research the antibody holder → PROGRESS at round end.
    await pages[t1].click('[data-open-action="use_virus"]');
    await pages[t1].waitForSelector('.sheet');
    await pages[t1].locator('.target-row', { hasText: seedP.name }).click();
    await pages[t1].waitForSelector('#confirm-btn');
    await pages[t1].click('#confirm-btn');
    await pages[t1].waitForFunction(() => document.body.innerText.includes('Virus already released'));
    await pages[researcher].click('[data-open-action="research"]');
    await pages[researcher].waitForSelector('.sheet');
    await pages[researcher].locator('.target-row', { hasText: holderP.name }).click();
    await pages[researcher].waitForSelector('#confirm-btn');
    await pages[researcher].click('#confirm-btn');
    await pages[researcher].waitForFunction(() => document.body.innerText.includes('Submitted this round'));
    await dismissAll();

    await host.click('#end-round-btn');
    // Reveal sequence: ROUND 1 OVER → CURE PROGRESS → NO ONE FELL → N INFECTED → WAITING FOR HOST
    // Phones only play the loud cue — no blocking visual alert layer — so players stay unblocked.
    await sleep(650);
    await assertNoPhoneAlert(pages[alertPhone], 'cure progress reveal');
    await shot(pages[alertPhone], '07-virus-phone-no-alert-390');
    await waitRevealTitle(tv, 'PROGRESS');
    await sleep(200);
    await shot(tv, '07-virus-tv-reveal-cure-progress-1920');
    await waitRevealTitle(tv, 'INFECTED');
    await sleep(180);
    await shot(tv, '07-virus-tv-reveal-infected-1920');
    await dismissAll();
    await skipReveals(tv);
    await skipReveals(tvSm);
    await tv.waitForSelector('.dash.waiting', { timeout: 8000 });
    await host.waitForFunction(() => document.body.innerText.includes('Start Round 2'), null, { timeout: 8000 });
    await pages[alertPhone].waitForSelector('.v-banner.waiting', { timeout: 6000 });
    await sleep(300);
    await shot(tv, '08-virus-tv-waiting-for-host-1920');
    await shot(pages[alertPhone], '08-virus-phone-waiting-host-390');

    // Round 2 → research holder → CURE COMPLETE → results
    await host.click('#start-round-btn');
    await tv.waitForSelector('.tv-reveal.show', { timeout: 7000 });
    await skipReveals(tv);
    await skipReveals(tvSm);
    await tv.waitForSelector('.dash:not(.waiting)', { timeout: 8000 });
    await tv.waitForFunction(() => document.querySelector('.dr-num')?.textContent === '2', null, { timeout: 7000 });
    for (const p of pages) await p.waitForFunction(() => document.querySelector('.round-pill')?.textContent.includes('2'), null, { timeout: 8000 });
    await dismissAll();
    await sleep(300);
    await shot(tv, '08-virus-dashboard-r2-1920');
    await shot(tvSm, '08-virus-dashboard-r2-1366');
    await shot(pages[t1], '08-virus-phone-round2-390');

    await pages[researcher].click('[data-open-action="research"]');
    await pages[researcher].waitForSelector('.sheet');
    await pages[researcher].locator('.target-row', { hasText: holderP.name }).click();
    await pages[researcher].waitForSelector('#confirm-btn');
    await pages[researcher].click('#confirm-btn');
    await pages[researcher].waitForFunction(() => document.body.innerText.includes('Submitted this round'));
    await dismissAll();

    await host.click('#end-round-btn');
    // A game-ending cure skips the phone alert queue — the phones jump straight to the verdict.
    await waitRevealTitle(tv, 'CURE COMPLETE');
    await sleep(200);
    await shot(tv, '09-virus-tv-reveal-cure-complete-1920');
    const finalState = await skipReveals(tv);
    await skipReveals(tvSm);
    if (finalState !== 'result') throw new Error('Expected TV verdict screen after cure, got ' + finalState);
    await sleep(700);
    await shot(tv, '10-virus-tv-result-1920');
    await shot(tvSm, '10-virus-tv-result-1366');
    for (const p of pages) await p.waitForSelector('.result-screen', { timeout: 9000 });
    await sleep(600);
    await shot(pages[alertPhone], '09-virus-phone-verdict-390');
    await shot(pages[alertPhone], '10-virus-phone-result-390', { fullPage: true });
    await shot(pages[p320], victimIs320 ? '10-virus-phone-result-320' : '10-virus-phone-result-390-b');

    // Win explanation ("how the win happened"): TV card + phone card, readable and tappable.
    const tvWhy = await tv.locator('.tvr-why').innerText();
    if (!/how the win happened/i.test(tvWhy) || !/cure developed by the researchers/i.test(tvWhy) || !/cure completed at the end of round 2/i.test(tvWhy)) {
      throw new Error('TV win-explanation card incomplete: ' + tvWhy.replace(/\s+/g, ' '));
    }
    await tvSm.locator('.tvr-why').waitFor({ timeout: 6000 });
    const phoneWhy = await pages[0].locator('.res-why').innerText();
    if (!/why this result/i.test(phoneWhy) || !/cure developed by the researchers/i.test(phoneWhy) || !/cure completed at the end of round 2/i.test(phoneWhy)) {
      throw new Error('Phone win-explanation card incomplete: ' + phoneWhy.replace(/\s+/g, ' '));
    }
    const moreBtn = pages[0].locator('.res-why-more summary');
    const moreBox = (await moreBtn.count()) ? await moreBtn.boundingBox() : null;
    if (!moreBox || moreBox.height < 44) throw new Error('Phone "More detail" fold missing or under 44px: ' + JSON.stringify(moreBox));
    await moreBtn.click();
    await pages[0].waitForSelector('.res-why-more[open] .res-why-row', { timeout: 4000 });
    await sleep(250);
    await shot(pages[0], '10-virus-phone-result-details-390', { fullPage: true });
    await moreBtn.click();
    for (const [label, pg] of [['tv1920', tv], ['tv1366', tvSm], ['phone390', pages[0]], ['phone320', pages[p320]]]) {
      const ov = await pg.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
      if (ov > 1) throw new Error(`Verdict screen overflows horizontally on ${label} by ${ov}px`);
    }

    // Finish game → waiting room (both TVs refresh to the new waiting layout)
    await host.click('#finish-game-btn');
    await host.waitForSelector('#start-game-btn', { timeout: 9000 });
    await tv.waitForSelector('.tw-root', { timeout: 9000 });
    await tvSm.waitForSelector('.tw-root', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.waiting-room', { timeout: 9000 });
    await sleep(500);
    await shot(tv, '11-tv-waiting-after-game-1920');
    await shot(pages[0], '11-phone-waiting-after-game-390');

    // =========================================================================
    // REMOVE ONE
    // =========================================================================
    await host.waitForSelector('#game-select');
    await host.selectOption('#game-select', 'remove-one');
    await host.waitForSelector('[data-opt="cycles"]', { timeout: 6000 });
    await host.selectOption('[data-opt="cycles"]', '1');
    await sleep(250);
    await host.selectOption('[data-opt="playSeconds"]', '90');
    await sleep(250);
    await host.selectOption('[data-opt="keepSeconds"]', '40');
    await sleep(250);
    await waitFor(async () => !(await host.locator('#start-game-btn').isDisabled()), 5000, 'start enabled');
    await host.click('#start-game-btn');
    await waitFor(
      async () => (await host.locator('#start-dealing-btn').count()) > 0 || (await host.locator('#begin-btn').count()) > 0,
      9000,
      'briefing or dealing panel (Remove One)',
    );
    if (await host.locator('#start-dealing-btn').count()) {
      await tv.waitForSelector('.tv-briefing .tv-briefing-slide .slide-card', { timeout: 10000 });
      await pages[0].waitForSelector('.briefing-screen .briefing-doc', { timeout: 10000 });
      await sleep(450);
      await shot(tv, '11b-ro-tv-briefing-1920');
      await shot(pages[0], '11c-ro-phone-briefing-390');
      await host.click('#start-dealing-btn');
    }
    await host.waitForSelector('#begin-btn', { timeout: 9000 });

    await tv.waitForSelector('.ro-tv-deal', { timeout: 10000 });
    await tvSm.waitForSelector('.ro-tv-deal', { timeout: 10000 });
    for (const p of pages) await p.waitForSelector('.ro-deal', { timeout: 10000 });
    await sleep(350);
    await shot(tv, '12-ro-tv-deal-1920');
    await shot(tvSm, '12-ro-tv-deal-1366');
    await shot(pages[0], '12-ro-phone-deal-390');
    await shot(pages[6], '12-ro-phone-deal-320');

    for (let i = 0; i < NAMES.length; i++) {
      await pages[i].click('#ro-draw-btn');
      await pages[i].waitForSelector('.ro-draw-reveal', { timeout: 6000 });
    }
    await waitFor(async () => (await tv.locator('.ro-dt-card.drawn').count()) === 8, 6000, 'tv 8 drawn');
    await waitFor(async () => !(await host.locator('#begin-btn').isDisabled()), 7000, 'begin enabled');
    await sleep(400);
    await shot(tv, '12-ro-tv-deal-all-1920');
    await shot(pages[0], '12-ro-phone-deal-revealed-390');

    await host.click('#begin-btn');
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 });
    await sleep(400);
    await shot(tv, '13-ro-tv-reveal-round1-1920');
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await tv.waitForSelector('.ro-tv-dash', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.ro-hand', { timeout: 9000 });
    await dismissAll();
    await sleep(350);
    await shot(tv, '13-ro-tv-dash-play-1920');
    await shot(pages[0], '13-ro-phone-play-390');
    await shot(pages[6], '13-ro-phone-play-320');

    // Partial submissions: Ana plays 1 & 2; Bo, Cy, Dee play 3 & 4.
    await pages[0].click('[data-card="1"]');
    await pages[0].click('[data-card="2"]');
    await pages[0].waitForSelector('#ro-play-confirm:not([disabled])');
    await sleep(150);
    await shot(pages[0], '13-ro-phone-play-selected-390');
    await pages[0].click('#ro-play-confirm');
    await pages[0].waitForSelector('.ro-panel.locked', { timeout: 6000 });
    await sleep(200);
    await shot(pages[0], '13-ro-phone-play-locked-390');
    for (let i = 1; i < 4; i++) {
      await pages[i].click('[data-card="3"]');
      await pages[i].click('[data-card="4"]');
      await pages[i].waitForSelector('#ro-play-confirm:not([disabled])');
      await pages[i].click('#ro-play-confirm');
      await pages[i].waitForSelector('.ro-panel.locked, [data-keep]', { timeout: 6000 });
    }
    await tv.waitForFunction(() => document.body.innerText.includes('4 / 8 LOCKED IN'), null, { timeout: 6000 });
    await sleep(350);
    await shot(tv, '13-ro-tv-dash-play-partial-1920');
    await shot(tvSm, '13-ro-tv-dash-play-partial-1366');

    for (let i = 4; i < 8; i++) {
      await pages[i].click('[data-card="3"]');
      await pages[i].click('[data-card="4"]');
      await pages[i].waitForSelector('#ro-play-confirm:not([disabled])');
      await pages[i].click('#ro-play-confirm');
      await pages[i].waitForSelector('.ro-panel.locked, [data-keep]', { timeout: 6000 });
    }
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 });
    await sleep(450);
    await shot(tv, '14-ro-tv-reveal-pairs-1920');
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await tv.waitForFunction(() => document.body.innerText.includes('KEEP ONE CARD'), null, { timeout: 8000 });
    await tv.waitForSelector('.ro-tv-dash', { timeout: 8000 });
    for (const p of pages) await p.waitForSelector('[data-keep]', { timeout: 9000 });
    await dismissAll();
    await sleep(350);
    await shot(tv, '14-ro-tv-dash-keep-1920');
    await shot(tvSm, '14-ro-tv-dash-keep-1366');
    await shot(pages[0], '14-ro-phone-keep-390');
    await shot(pages[6], '14-ro-phone-keep-320');

    // Ana keeps 1; everyone else keeps 3 (void) → Ana wins with 1.
    await pages[0].click('[data-keep="1"]');
    await pages[0].click('#ro-keep-confirm');
    for (let i = 1; i < NAMES.length; i++) {
      await pages[i].click('[data-keep="3"]');
      await pages[i].click('#ro-keep-confirm');
    }
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 });
    await waitRevealTitle(tv, 'WINS WITH', '.ro-tv-reveal');
    await sleep(350);
    await shot(tv, '15-ro-tv-reveal-round-result-1920');
    await pages[0].waitForSelector('.ro-result-step', { timeout: 8000 });
    await sleep(400);
    await shot(pages[0], '15-ro-phone-round-result-390');
    await shot(pages[6], '15-ro-phone-round-result-320');
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await tv.waitForSelector('.ro-tv-dash', { timeout: 8000 });
    await host.waitForSelector('#start-round-btn', { timeout: 7000 });

    // Force rounds 2 and 3 → round 3 result carries the CHECKPOINT card.
    await host.click('#start-round-btn'); // start round 2
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 });
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await tv.waitForFunction(() => document.body.innerText.includes('ROUND 2'), null, { timeout: 6000 }).catch(() => {});
    await sleep(500);
    await forceRound(host, { next: true }); // round 2 resolves → round 3 starts
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 }).catch(() => {});
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await forceRound(host, { next: false }); // round 3 resolves → checkpoint

    await waitRevealTitle(tv, 'SAFE', '.ro-tv-reveal');
    await sleep(300);
    await shot(tv, '16-ro-tv-reveal-checkpoint-1920');
    await pages[0].waitForSelector('.ro-checkpoint-card', { timeout: 9000 });
    await sleep(300);
    await shot(pages[0], '16-ro-phone-result-checkpoint-390');
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await tv.waitForSelector('.ro-tv-dash', { timeout: 8000 });
    await host.waitForSelector('#start-round-btn', { timeout: 8000 });

    // Rounds 4, 5, 6 (final) via host force-resolve.
    await host.click('#start-round-btn'); // round 4
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 }).catch(() => {});
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await forceRound(host, { next: true }); // round 4 → start 5
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 }).catch(() => {});
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await forceRound(host, { next: true }); // round 5 → start 6
    await tv.waitForSelector('.ro-tv-reveal.show', { timeout: 8000 }).catch(() => {});
    await skipReveals(tv, '.ro-tv-reveal');
    await skipReveals(tvSm, '.ro-tv-reveal');
    await forceRound(host, { next: false }); // round 6 → ended

    await host.waitForSelector('#finish-game-btn', { timeout: 9000 });
    const roState = await skipReveals(tv, '.ro-tv-reveal').catch(() => 'result');
    await skipReveals(tvSm, '.ro-tv-reveal').catch(() => {});
    await sleep(500);
    await tv.waitForSelector('.ro-tv-result', { timeout: 9000 });
    await tvSm.waitForSelector('.ro-tv-result', { timeout: 9000 }).catch(() => {});
    for (const p of pages) await p.waitForSelector('.ro-ended', { timeout: 9000 });
    await sleep(500);
    await shot(tv, '17-ro-tv-result-1920');
    await shot(tvSm, '17-ro-tv-result-1366');
    await shot(pages[0], '17-ro-phone-result-390', { fullPage: true });
    await shot(pages[6], '17-ro-phone-result-320');
    log('remove-one reveal end state:', roState);

    // Waiting room → host ends the night → final standings (podium + confetti)
    await host.click('#finish-game-btn');
    await host.waitForSelector('#start-game-btn', { timeout: 9000 });
    await tv.waitForSelector('.tw-root', { timeout: 9000 });
    await tvSm.waitForSelector('.tw-root', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.waiting-room', { timeout: 9000 });
    await sleep(400);
    await host.click('#end-session-btn');
    await host.waitForSelector('.final-wrap', { timeout: 9000 });
    await tv.waitForSelector('.tv-final', { timeout: 9000 });
    await tvSm.waitForSelector('.tv-final', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.final-screen', { timeout: 9000 });
    await sleep(1100);
    await shot(tv, '18-tv-final-standings-1920');
    await shot(tvSm, '18-tv-final-standings-1366');
    await shot(pages[0], '18-phone-final-ranking-390');
    await shot(pages[6], '18-phone-final-ranking-320');

    // Close the session → everyone released
    await host.click('#close-session-btn');
    await host.waitForSelector('#f-key', { timeout: 9000 });
    await tv.waitForSelector('#tv-code-input', { timeout: 9000 });

    const files = fs.readdirSync(OUT).filter((f) => f.endsWith('.png')).sort();
    log('captured', files.length, 'screenshots →', OUT);
    log('DONE. errors:', errors.length);
    if (errors.length) for (const e of errors) console.log('  ', e);
  } finally {
    await browser.close();
    await srv.close();
  }
  if (errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[redesign] FAILED:', err);
  process.exitCode = 1;
});
