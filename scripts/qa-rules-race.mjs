process.env.ADMIN_KEY = 'qa-admin-key';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'qa', 'rules-race');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 3293;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Rex', 'Nia', 'Omar'];
const errors = [];
const log = (...a) => console.log('[rr-qa]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout = 9000, label = 'condition') {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = await fn(); } catch { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeout) throw new Error('Timed out waiting for: ' + label);
    await sleep(70);
  }
}
function attach(page, label) {
  page.on('pageerror', (err) => errors.push(`[pageerror ${label}] ${err.message}`));
  page.on('console', (msg) => { if (msg.type() === 'error') errors.push(`[console ${label}] ${msg.text()}`); });
  page.on('dialog', (d) => d.accept());
}

const store = new MemoryStore();
const srv = createAppServer({ port: PORT, quiet: true, store });
await new Promise((r) => srv.httpServer.listen(PORT, '127.0.0.1', r));
const browser = await chromium.launch({ executablePath: CHROME, headless: true, args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'] });
const shot = async (page, name, opts = {}) => { await page.screenshot({ path: path.join(OUT, name + '.png'), ...opts }); log('shot', name); };

try {
  // Admin key via UI
  const adminCtx = await browser.newContext({ viewport: { width: 1320, height: 940 } });
  const admin = await adminCtx.newPage(); attach(admin, 'admin');
  await admin.goto(`${URL}/admin`);
  await admin.waitForSelector('#admin-key');
  await admin.fill('#admin-key', 'qa-admin-key');
  await admin.click('#admin-login button[type=submit]');
  await admin.waitForSelector('.stat-row');
  await admin.click('[data-admin-tab="keys"]');
  await admin.fill('#key-label', 'Rules Race QA');
  await admin.click('#keys-form button[type=submit]');
  await admin.waitForSelector('.key-row .key-id');
  const keyId = (await admin.locator('.key-row .key-id').first().textContent()).trim();

  // Host create session via UI
  const hostCtx = await browser.newContext({ viewport: { width: 1320, height: 940 } });
  const host = await hostCtx.newPage(); attach(host, 'host');
  await host.goto(`${URL}/host`);
  await host.waitForSelector('#f-key');
  await host.fill('#f-key', keyId);
  await host.fill('#f-host', 'Game Master');
  await host.fill('#f-session', 'Rules Race Night');
  await host.fill('#f-points', '100');
  await host.click('#create-btn');
  await host.waitForSelector('.dash-wrap', { timeout: 10000 });
  await host.waitForSelector('.join-code');
  const code = (await host.locator('.join-code').textContent()).trim();
  log('code', code);

  // TVs
  const tvHref = await host.locator('#open-tv-link').getAttribute('href');
  const tvUrl = tvHref.startsWith('http') ? tvHref : `${URL}${tvHref}`;
  const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
  const tv = await tvCtx.newPage(); attach(tv, 'tv1920');
  await tv.goto(tvUrl);
  await tv.waitForSelector('.tw-root', { timeout: 10000 });
  const tvSmCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const tvSm = await tvSmCtx.newPage(); attach(tvSm, 'tv1366');
  await tvSm.goto(tvUrl);
  await tvSm.waitForSelector('.tw-root', { timeout: 10000 });

  // Phones
  const pages = [];
  for (let i = 0; i < 8; i++) {
    const small = i >= 6;
    const ctx = await browser.newContext({ viewport: small ? { width: 320, height: 568 } : { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); attach(page, NAMES[i]);
    await page.goto(`${URL}/play?session=${code}`);
    await page.waitForSelector('#name-input');
    await page.fill('#name-input', NAMES[i]);
    await page.fill('#phrase-input', `${NAMES[i]} bends every rule!`);
    await page.click('#join-btn');
    await page.waitForSelector('.waiting-room', { timeout: 9000 });
    pages.push(page);
  }
  await waitFor(async () => (await host.locator('.member-row').count()) === 8, 9000, 'host 8 members');
  await sleep(350);

  // Select Rules Race
  await host.waitForSelector('#game-select');
  await host.selectOption('#game-select', 'rules-race');
  await host.waitForSelector('[data-opt="trackLength"]', { timeout: 6000 });
  await host.selectOption('[data-opt="trackLength"]', '20');
  await host.selectOption('[data-opt="turnSeconds"]', '90');
  await host.selectOption('[data-opt="prepSeconds"]', '120');
  await sleep(250);
  await shot(host, '00-host-setup-rules-race');
  await host.click('#start-game-btn');

  // Briefing
  await host.waitForSelector('#start-dealing-btn', { timeout: 9000 });
  await tv.waitForSelector('.tv-briefing .tv-briefing-slide .slide-card', { timeout: 9000 });
  await pages[0].waitForSelector('.briefing-screen .briefing-doc', { timeout: 9000 });
  await pages[6].waitForSelector('.briefing-screen .briefing-doc', { timeout: 9000 });
  await sleep(350);
  await shot(tv, '01-tv-briefing-1920');
  await shot(tvSm, '01-tv-briefing-1366');
  await shot(pages[0], '01-phone-briefing-390');
  await shot(pages[6], '01-phone-briefing-320');
  await tv.click('[data-briefing-next]');
  await sleep(300);
  await shot(tv, '01b-tv-briefing-slide2-1920');
  await host.click('#start-dealing-btn');

  // Dealing
  await tv.waitForSelector('.rr-deal-tv .rr-dt-card', { timeout: 9000 });
  for (const p of pages) await p.waitForSelector('#rr-draw-btn', { timeout: 9000 });
  await sleep(300);
  await shot(tv, '02-tv-deal-empty-1920');
  await shot(pages[0], '02-phone-deal-back-390');
  await shot(pages[6], '02-phone-deal-back-320');
  for (let i = 0; i < 4; i++) { await pages[i].click('#rr-draw-btn'); await pages[i].waitForSelector('.rr-draw-reveal', { timeout: 5000 }); }
  await waitFor(async () => (await tv.locator('.rr-dt-card.drawn').count()) === 4, 5000, '4 drawn');
  await sleep(300);
  await shot(tv, '03-tv-deal-half-1920');
  for (let i = 4; i < 8; i++) { await pages[i].click('#rr-draw-btn'); await pages[i].waitForSelector('.rr-draw-reveal', { timeout: 5000 }); }
  await waitFor(async () => (await tv.locator('.rr-dt-card.drawn').count()) === 8, 5000, '8 drawn');
  await waitFor(async () => !(await host.locator('#begin-btn').isDisabled()), 7000, 'begin enabled');
  await sleep(300);
  await shot(tv, '04-tv-deal-all-1920');
  await shot(pages[0], '04-phone-drawn-390');
  await shot(pages[6], '04-phone-drawn-320');

  const clickHelpfulCard = async (page, selector = '[data-pick-rule]') => {
    const ok = await page.evaluate((sel) => {
      const cards = [...document.querySelectorAll(sel)];
      if (!cards.length) return false;
      const info = (el) => {
        const cat = (el.querySelector('.rr-cat')?.textContent || '').toLowerCase();
        const txt = (el.querySelector('.rr-rule-card-text')?.textContent || '').toLowerCase();
        return { cat, txt, selected: el.classList.contains('is-selected') };
      };
      // Already have a helpful card selected? Keep it (clicking again would toggle it off).
      if (cards.some((el) => info(el).selected && info(el).cat !== 'sabotage')) return true;
      const pool = cards.filter((el) => !info(el).selected);
      const list = pool.length ? pool : cards;
      const score = (el) => {
        const { cat, txt } = info(el);
        if (cat !== 'sabotage') return 0;
        // Prefer steal (self-harm no-op) over retreat/miss/lose if only sabotage is offered.
        return 10 + (/retreat|miss|lose/.test(txt) ? 5 : 0) - (/steal/.test(txt) ? 2 : 0) + txt.length / 100;
      };
      list.sort((a, b) => score(a) - score(b));
      list[0].click();
      return true;
    }, selector);
    await sleep(80);
    return ok;
  };
  // Begin → prep draft
  await host.click('#begin-btn');
  await tv.waitForSelector('.rr-tv-grid .rr-track .rr-tile', { timeout: 9000 });
  for (const p of pages) await p.waitForSelector('.rr-prep .rr-rule-card', { timeout: 9000 });
  await sleep(350);
  await shot(tv, '05-tv-prep-1920');
  await shot(tvSm, '05-tv-prep-1366');
  await shot(pages[0], '05-phone-prep-390');
  await shot(pages[6], '05-phone-prep-320');
  // select helpful card on one phone to show selected state
  await clickHelpfulCard(pages[0]);
  await sleep(120);
  await shot(pages[0], '05b-phone-prep-selected-390');
  await pages[6].click('[data-rule-mode="build"]');
  await sleep(120);
  await shot(pages[6], '05f-phone-rule-builder-320');
  await pages[6].click('[data-rule-mode="card"]');
  await sleep(80);
  await clickHelpfulCard(pages[6]);
  await sleep(120);
  await shot(pages[6], '05c-phone-prep-selected-320');
  // pick all
  for (let i = 0; i < 8; i++) {
    const p = pages[i];
    const hasConfirm = await p.locator('#rr-confirm-rule').count();
    if (!hasConfirm) continue;
    if (i === 0) {
      // Exercise the rule BUILDER end-to-end on the first phone in prep.
      await p.click('[data-rule-mode="build"]');
      await sleep(140);
      const preview0 = (await p.locator('.rr-build-sentence').textContent()) || '';
      if (!preview0.includes('When I roll a 1, move 1 extra.')) {
        throw new Error(`rule builder default preview mismatch: ${preview0}`);
      }
      await shot(p, '05d-phone-rule-builder-390');
      // Sabotage blocks: lose tickets, miss a turn, steal, retreat.
      const expectPreview = async (needle) => {
        await sleep(100);
        const pv = (await p.locator('.rr-build-sentence').textContent()) || '';
        if (!pv.includes(needle)) throw new Error(`rule builder preview mismatch: wanted “${needle}”, got “${pv}”`);
        return pv;
      };
      await p.click('[data-b-effect="lose_tickets:all"]');
      await expectPreview('When I roll a 1, lose all my escape tickets.');
      await p.click('[data-b-who="any"]');
      await expectPreview('When anyone rolls a 1, they lose all their escape tickets.');
      await p.click('[data-b-effect="skip_turn:1"]');
      await expectPreview('When anyone rolls a 1, they miss their next turn.');
      await p.click('[data-b-effect="steal_ticket:1"]');
      await expectPreview('When anyone rolls a 1, I steal 1 escape ticket from them.');
      await p.click('[data-b-effect="retreat:1"]');
      await expectPreview('When anyone rolls a 1, they retreat 1 tile.');
      // Finish with the helpful ticket rule so the race stays brisk.
      await p.click('[data-b-effect="ticket:1"]');
      await expectPreview('When anyone rolls a 1, I gain 1 escape ticket.');
      await shot(p, '05e-phone-rule-builder-selected-390');
      await p.click('#rr-confirm-rule');
    } else {
      await clickHelpfulCard(p);
      await p.click('#rr-confirm-rule');
    }
  }
  await tv.waitForSelector('.rr-tile.is-current-tile', { timeout: 9000 });
  await waitFor(async () => (await tv.locator('.rr-token').count()) === 8, 6000, '8 tokens');
  const hudText = (await pages[0].locator('.rr-tile-hud').first().innerText().catch(() => '')) || '';
  if (!/YOUR TILE/i.test(hudText)) throw new Error('phone tile-position HUD missing after prep: ' + hudText);
  await sleep(400);
  await shot(tv, '06-tv-race-start-1920');
  await shot(tvSm, '06-tv-race-start-1366');
  // find current phone
  const findAction = async () => {
    for (let i = 0; i < pages.length; i++) {
      const p = pages[i];
      const info = await p.evaluate(() => {
        const q = (s) => document.querySelector(s);
        // In prison with a ticket: use the highlighted ticket-escape first.
        if (q('#rr-escape-btn') && !q('#rr-escape-btn').disabled) return { kind: 'escape' };
        if (q('#rr-roll-btn') && !q('#rr-roll-btn').disabled) return { kind: 'roll' };
        if (q('[data-office-group]')) return { kind: 'office' };
        if (q('[data-office]')) return { kind: 'office-direct' };
        return null;
      });
      if (info) return { i, ...info };
    }
    return null;
  };
  // First action: screenshot current player turn + waiting phone
  let actInfo = await findAction();
  // wait until turn action appears
  await waitFor(async () => (await findAction()) !== null, 6000, 'first turn action');
  actInfo = await findAction();
  const currentPhone = pages[actInfo.i];
  const waitingPhone = pages[(actInfo.i + 1) % 8];
  await shot(currentPhone, `07-phone-turn-${actInfo.i === 6 ? '320' : '390'}`);
  await shot(waitingPhone, `07b-phone-waiting-${(actInfo.i + 1) % 8 === 6 ? '320' : '390'}`);
  await shot(tv, '07-tv-turn-1920');

  // Round vs turn differentiation: the fixed host-started round and the
  // individual player's turn must be shown separately on TV, phone and host.
  await waitFor(async () => (await tv.locator('#rr-round-chip').count()) > 0 && (await tv.locator('#rr-turn-chip').count()) > 0, 4000, 'TV round/turn chips');
  const tvChips = await tv.evaluate(() => ({
    round: document.querySelector('#rr-round-chip')?.textContent?.trim() || '',
    turn: document.querySelector('#rr-turn-chip')?.textContent?.trim() || '',
  }));
  if (!/^ROUND 1$/.test(tvChips.round)) throw new Error(`TV round chip should read ROUND 1, got "${tvChips.round}"`);
  if (!/^TURN \d+\/8(?: · .+)?$/.test(tvChips.turn)) throw new Error(`TV turn chip should read TURN n/8 · name, got "${tvChips.turn}"`);
  for (const [label, page] of [['current', currentPhone], ['waiting', waitingPhone]]) {
    const head = await page.evaluate(() => ({
      round: document.querySelector('.rr-round')?.textContent?.trim() || '',
      step: document.querySelector('.rr-step')?.textContent?.trim() || '',
    }));
    if (!/^ROUND 1$/.test(head.round)) throw new Error(`${label} phone round pill should read ROUND 1, got "${head.round}"`);
    if (!/^TURN \d+\/8$/.test(head.step)) throw new Error(`${label} phone step chip should read TURN n/8, got "${head.step}"`);
  }
  await waitFor(async () => (await host.locator('.live-turn').count()) > 0, 5000, 'host round/turn readout');
  const hostHead = (await host.locator('.live-head .eyebrow').first().textContent()).trim();
  if (!/^ROUND 1 · TURN \d+\/8 · /.test(hostHead)) throw new Error(`host eyebrow should show ROUND 1 · TURN n/8, got "${hostHead}"`);
  await shot(host, '07e-host-round-turn-1320');
  const waitingHead = await waitingPhone.evaluate(() => document.querySelector('.rr-hero-kicker')?.textContent?.trim() || '');
  if (!/NOT YOUR TURN|OFFICE CHOICE/.test(waitingHead)) throw new Error(`waiting phone hero should say NOT YOUR TURN, got "${waitingHead}"`);

  // Drive the race
  let actions = 0;
  let shotOffice = false;
  let shotGroupRule = false;
  let shotPrison = false;
  let shotMoved = false;
  let shotCenter = false;
  let shotFinish = false;
  let shotJailPhone = false;
  let shotWait = false;
  const maybeShotFinishReveal = async () => {
    if (shotFinish) return false;
    const isFinish = await tv.evaluate(() => !!document.querySelector('.rr-tv-reveal.show .rr-finish-roll'));
    if (!isFinish) return false;
    await sleep(180);
    await shot(tv, '15-tv-finish-reveal-1920');
    await shot(tvSm, '15b-tv-finish-reveal-1366');
    shotFinish = true;
    return true;
  };
  let choseGroupRule = false;
  let changeWindowsSeen = 0;
  let lastTvMode = 'play';
  const tvSig = () => tv.evaluate(() => `${document.querySelector('#rr-turn-chip')?.textContent}|${document.querySelector('#rr-now-text')?.textContent}|${document.querySelector('.rr-dice-last')?.textContent}|${document.querySelector('.rr-tv-res-head h1')?.textContent || ''}`);
  const tvMode = () =>
    tv.evaluate(() => {
      if (document.querySelector('.rr-tv-result')) return 'ended';
      if (document.querySelector('.rr-now-ribbon.is-wait')) return 'wait';
      if (document.querySelector('.rr-now-ribbon.is-change')) return 'change';
      return 'play';
    });
  const dismissAlertsOn = async (page) => {
    for (let a = 0; a < 4; a++) {
      await page.evaluate(() => { document.querySelector('[data-dismiss-alert]')?.click(); });
      await sleep(120);
      if (!(await page.locator('.rr-alert-overlay').count())) break;
    }
  };
  const startedAt = Date.now();
  while (actions < 2400 && Date.now() - startedAt < 300000) {
    const mode = await tvMode();
    if (mode === 'ended') break;
    if (mode === 'wait') {
      // Between-rounds gate: bots have stopped; admin/host must start the next round.
      const waitChips = await tv.evaluate(() => ({
        round: document.querySelector('#rr-round-chip')?.textContent?.trim() || '',
        turn: document.querySelector('#rr-turn-chip')?.textContent?.trim() || '',
      }));
      const completedRound = Number((waitChips.round.match(/^ROUND (\d+)$/) || [])[1]);
      if (!completedRound) throw new Error(`TV round chip should stay on the completed round while waiting, got "${waitChips.round}"`);
      if (waitChips.turn !== 'HOST WAIT') throw new Error(`TV turn chip should read HOST WAIT between rounds, got "${waitChips.turn}"`);
      if (completedRound === 1) {
        await waitFor(async () => ((await host.locator('#start-round-btn').textContent()) || '').includes('Start Round 2'), 6000, 'host button says Start Round 2');
        await waitFor(
          async () => /ROUND 1 COMPLETE/.test((await host.locator('.live-head .eyebrow').first().textContent()) || ''),
          5000,
          'host eyebrow shows Round 1 complete',
        );
        const waitPhone = await pages[0].evaluate(() => ({
          round: document.querySelector('.rr-round')?.textContent?.trim() || '',
          step: document.querySelector('.rr-step')?.textContent?.trim() || '',
          kicker: document.querySelector('.rr-hero-kicker')?.textContent?.trim() || '',
        }));
        if (waitPhone.round !== 'ROUND 1' || waitPhone.step !== 'HOST WAIT') {
          throw new Error(`phone wait header should read ROUND 1 / HOST WAIT, got "${waitPhone.round}" / "${waitPhone.step}"`);
        }
        if (!/ROUND 1 COMPLETE/.test(waitPhone.kicker)) throw new Error(`phone wait hero should read ROUND 1 COMPLETE, got "${waitPhone.kicker}"`);
      }
      if (!shotWait) {
        await sleep(300);
        await shot(tv, '13-tv-waiting-host-1920');
        await shot(tvSm, '13b-tv-waiting-host-1366');
        await dismissAlertsOn(pages[0]);
        await shot(pages[0], '13c-phone-waiting-host-390');
        await shot(pages[6], '13d-phone-waiting-host-320');
        await shot(host, '13e-host-waiting-host-1320');
        shotWait = true;
      }
      lastTvMode = mode;
      actions += 1;
      const startBtn = host.locator('#start-round-btn');
      await startBtn.waitFor({ state: 'visible', timeout: 8000 });
      await startBtn.click();
      await waitFor(async () => (await tvMode()) !== 'wait', 8000, 'host starts next round');
      await waitFor(
        async () => (await tv.locator('#rr-round-chip').textContent())?.trim() === `ROUND ${completedRound + 1}`,
        5000,
        'TV shows the host-started round number',
      );
      await waitFor(
        async () => /^TURN \d+\/\d+/.test((await tv.locator('#rr-turn-chip').textContent())?.trim() || ''),
        5000,
        'TV turns restart inside the new round',
      );
      await sleep(120);
      continue;
    }
    if (mode === 'change') {
      if (lastTvMode !== 'change') {
        changeWindowsSeen += 1;
        await sleep(350);
        await shot(tv, '14-tv-rule-change-1920');
        await shot(tvSm, '14b-tv-rule-change-1366');
        // Pick an active phone for the change-choice screenshot (swap on window 1).
        // Prefer the 320px phone for the change-choice portrait when it is active.
        let shotIdx = -1;
        for (const i of [6, 0, 1, 2, 3, 4, 5, 7]) {
          const hasChoice = await pages[i].evaluate(() => !!document.querySelector('#rr-keep-rule, #rr-change-confirm'));
          if (hasChoice) { shotIdx = i; break; }
        }
        if (shotIdx >= 0) {
          await dismissAlertsOn(pages[shotIdx]);
          await shot(pages[shotIdx], shotIdx === 6 ? '14c-phone-rule-change-320' : '14d-phone-rule-change-390');
        }
      }
      lastTvMode = mode;
      actions += 1;
      // First change window: one phone swaps to a fresh card; everyone else keeps.
      let swapped = false;
      for (let i = 0; i < pages.length; i++) {
        const page = pages[i];
        const state = await page.evaluate(() => ({
          pick: !!document.querySelector('[data-pick-rule]'),
          keep: !!document.querySelector('#rr-keep-rule'),
          confirm: !!document.querySelector('#rr-change-confirm'),
        }));
        if (!state.pick && !state.keep) continue;
        if (changeWindowsSeen === 1 && !swapped && state.pick) {
          await clickHelpfulCard(page);
          await sleep(120);
          await page.evaluate(() => document.querySelector('#rr-change-confirm:not([disabled])')?.click());
          swapped = true;
          await sleep(140);
        } else if (state.keep) {
          await page.evaluate(() => document.querySelector('#rr-keep-rule')?.click());
          await sleep(90);
        }
      }
      await waitFor(async () => (await tvMode()) !== 'change', 8000, 'change window closes');
      await sleep(150);
      continue;
    }
    lastTvMode = mode;
    const info = await findAction();
    if (!info) {
      // maybe waiting on reveal or animation
      await maybeShotFinishReveal();
      await sleep(80);
      // click reveal skip if open
      await tv.evaluate(() => { const r = document.querySelector('.rr-tv-reveal.show'); if (r) r.click(); });
      continue;
    }
    await maybeShotFinishReveal();
    const page = pages[info.i];
    const beforeSig = await tvSig();
    if (!shotMoved && actions >= 3) {
      await sleep(250);
      await shot(tvSm, '08-tv-race-moved-1366');
      shotMoved = true;
    }
    if (info.kind === 'office') {
      if (!shotOffice) {
        for (let a = 0; a < 4; a++) {
          await page.evaluate(() => { document.querySelector('[data-dismiss-alert]')?.click(); });
          await sleep(140);
          if (!(await page.locator('.rr-alert-overlay').count())) break;
        }
        await sleep(200);
        await shot(page, info.i === 6 ? '09-phone-office-320' : '09-phone-office-390');
        await shot(tv, '09b-tv-office-1920');
        shotOffice = true;
      }
      const groups = await page.locator('[data-office-group]').count();
      if (!choseGroupRule && groups) {
        // Exercise the GROUP rule builder end-to-end from the office.
        await page.evaluate(() => document.querySelector('[data-office-build-toggle]')?.click());
        await sleep(180);
        await page.evaluate(() => document.querySelector('[data-gb-on="roll"]')?.click());
        await sleep(60);
        await page.evaluate(() => document.querySelector('[data-gb-effect="ticket:1"]')?.click());
        await sleep(120);
        const gPrev = (await page.locator('.rr-build-sentence').textContent()) || '';
        if (!gPrev.includes('When anyone rolls a 1, they gain 1 escape ticket.')) {
          throw new Error(`group rule builder preview mismatch: ${gPrev}`);
        }
        for (let a = 0; a < 4; a++) {
          await page.evaluate(() => { document.querySelector('[data-dismiss-alert]')?.click(); });
          await sleep(120);
          if (!(await page.locator('.rr-alert-overlay').count())) break;
        }
        await page.evaluate(() => {
          const el = document.querySelector('.rr-office-builder');
          const body = document.querySelector('.rr-body');
          if (el && body) {
            el.scrollIntoView({ block: 'start' });
            body.scrollTop = Math.max(0, body.scrollTop - 270);
          }
        });
        await sleep(120);
        await shot(page, info.i === 6 ? '09c-phone-group-builder-320' : '09c-phone-group-builder-390');
        await page.evaluate(() => document.querySelector('#rr-build-group-confirm:not([disabled])')?.click());
        choseGroupRule = true;
        await waitFor(async () => (await tvSig()) !== beforeSig, 5000, 'tv after group rule');
        await sleep(500);
        await shot(tv, '10-tv-group-rule-1920');
        await shot(tvSm, '10-tv-group-rule-1366');
        await sleep(1800);
        await shot(tv, '10b-tv-group-rule-dash-1920');
        if (!shotGroupRule) { shotGroupRule = true; }
      } else {
        await page.evaluate(() => document.querySelector('[data-office]')?.click());
        await waitFor(async () => (await tvSig()) !== beforeSig, 5000, 'tv after office choice');
      }
    } else if (info.kind === 'escape') {
      if (!shotJailPhone) {
        await shot(page, info.i === 6 ? '11b-phone-prison-ticket-320' : '11b-phone-prison-ticket-390');
        shotJailPhone = true;
      }
      await page.evaluate(() => document.querySelector('#rr-escape-btn')?.click());
    } else if (info.kind === 'roll') {
      await page.evaluate(() => document.querySelector('#rr-roll-btn')?.click());
    } else if (info.kind === 'office-direct') {
      await page.evaluate(() => document.querySelector('[data-office]')?.click());
    }
    actions++;
    // wait for TV to change or reveal
    const t0 = Date.now();
    while (Date.now() - t0 < 2500) {
      const sig = await tvSig();
      if (sig !== beforeSig) break;
      const reveal = await tv.evaluate(() => !!document.querySelector('.rr-tv-reveal.show'));
      if (reveal) { await maybeShotFinishReveal(); await sleep(150); await tv.evaluate(() => document.querySelector('.rr-tv-reveal.show')?.click()); }
      await sleep(35);
    }
    await sleep(40);
    // finish an open reveal quickly (capturing the finish reveal with its die/roll first)
    await maybeShotFinishReveal();
    const revealOpen = await tv.evaluate(() => !!document.querySelector('.rr-tv-reveal.show'));
    if (revealOpen) await tv.evaluate(() => document.querySelector('.rr-tv-reveal.show')?.click());
    if (!shotJailPhone) {
      for (let i = 0; i < pages.length; i++) {
        const hasTicketEscape = await pages[i].evaluate(() => !!document.querySelector('#rr-escape-btn.rr-escape-primary'));
        if (hasTicketEscape) {
          await sleep(120);
          await shot(pages[i], i === 6 ? '11b-phone-prison-ticket-320' : '11b-phone-prison-ticket-390');
          shotJailPhone = true;
          break;
        }
      }
    }
    if (info.kind === 'roll' && !shotCenter) {
      await sleep(260);
      await tv.evaluate(() => document.querySelector('.rr-tv-reveal.show')?.click());
      await sleep(220);
      await shot(tv, '07c-tv-center-roll-1920');
      await shot(tvSm, '07d-tv-center-roll-1366');
      shotCenter = true;
    }
    if (!shotPrison) {
      const jailed = await tv.evaluate(() => document.querySelectorAll('.rr-token.in-prison').length);
      if (jailed > 0) {
        await sleep(300);
        await shot(tv, '11-tv-prison-1920');
        shotPrison = true;
      }
    }
    if (info.i === 0 && actions % 9 === 0) {
      await sleep(250);
      await shot(pages[0], '12-phone-race-mid-390');
      await shot(tvSm, '12-tv-race-mid-1366');
    }
    if (actions === 14) {
      await sleep(250);
      await shot(tv, '12b-tv-race-mid-1920');
      await shot(tvSm, '12c-tv-race-mid-1366');
      // capture current phone with fired badge / rule card
      const cur = await findAction();
      if (cur) await shot(pages[cur.i], '12d-phone-turn-mid-390');
    }
  }
  log('actions', actions, '| change windows:', changeWindowsSeen, '| waiting-host shot:', shotWait, '| finish reveal shot:', shotFinish);
  if (!changeWindowsSeen) throw new Error('No rule-change window appeared in the QA race');
  if (!shotWait) throw new Error('No between-rounds waiting-for-host state appeared in the QA race');
  const ended = await tv.evaluate(() => !!document.querySelector('.rr-tv-result'));
  if (ended) {
    await sleep(700);
    await shot(tv, '20-tv-result-1920');
    await shot(tvSm, '20-tv-result-1366');
    for (const p of pages) await p.waitForSelector('.rr-ending', { timeout: 9000 });
    await sleep(400);
    await shot(pages[0], '21-phone-result-390', { fullPage: true });
    await shot(pages[6], '21-phone-result-320', { fullPage: true });
  } else {
    log('race did not finish in cap');
    await shot(tv, '20-tv-race-unfinished-1920');
  }
  // test phone rules overlay from a phone in ended/race state
  await pages[0].click('[data-rr-rules]');
  await pages[0].waitForSelector('.rr-rules-overlay .rr-rules-doc', { timeout: 5000 }).catch(() => {});
  await sleep(300);
  await shot(pages[0], '22-phone-rules-overlay-390');
  // Content assertions
  const tvResultShown = await tv.locator('.rr-tv-result').count();
  log('tv result shown:', tvResultShown);
  if (ended) {
    const rows = await pages[0].locator('.rr-ending .rr-res-row').count();
    if (rows !== 8) throw new Error('phone result should list 8 players, got ' + rows);
    const tvRows = await tv.locator('.rr-tv-res-list .rr-res-row').count();
    if (tvRows !== 8) throw new Error('TV result should list 8 players, got ' + tvRows);
    const tvTxt = await tv.locator('.rr-tv-result').innerText();
    if (!/WINS/.test(tvTxt) || !/PERSONAL RULES REVEALED/i.test(tvTxt)) throw new Error('TV result missing winner/reveal copy');
  }
  log('ERRORS', errors.length);
  for (const e of errors) console.log(e);
  if (errors.length) process.exitCode = 1;
} catch (e) {
  console.error('QA FAILED', e);
  for (const er of errors) console.log(er);
  process.exitCode = 1;
} finally {
  await browser.close();
  await srv.close();
}
