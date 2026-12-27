// Gem Black Market — full 8-phone Playwright QA pass.
// Drives a real 2-round game through the UI: admin key → host session → 8
// phones + 2 TVs → briefing slides → private draw → secret opening bid →
// swaps with a buyer-slot swap, a trash swap, bomb rules and a private peek →
// Round 1 reveal (host-gated) → host starts Round 2 → final Manitto reveal and
// settlement. Captures screenshots at 1920/1366 TVs and 390/320 phones.
process.env.ADMIN_KEY = 'qa-admin-key';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const OUT = path.join(__dirname, '..', 'qa', 'gem-black-market');
fs.mkdirSync(OUT, { recursive: true });
const PORT = 3294;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Rex', 'Nia', 'Omar'];
const errors = [];
const log = (...a) => console.log('[gbm-qa]', ...a);
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function waitFor(fn, timeout = 12000, label = 'condition') {
  const t0 = Date.now();
  for (;;) {
    let ok = false;
    try { ok = await fn(); } catch { ok = false; }
    if (ok) return;
    if (Date.now() - t0 > timeout) throw new Error('Timed out waiting for: ' + label);
    await sleep(80);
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
let pages = [];
let tv = null;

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
  await admin.fill('#key-label', 'Gem Black Market QA');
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
  await host.fill('#f-session', 'Gem Black Market Night');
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
  tv = await tvCtx.newPage(); attach(tv, 'tv1920');
  await tv.goto(tvUrl);
  await tv.waitForSelector('.tw-root', { timeout: 10000 });
  const tvSmCtx = await browser.newContext({ viewport: { width: 1366, height: 768 } });
  const tvSm = await tvSmCtx.newPage(); attach(tvSm, 'tv1366');
  await tvSm.goto(tvUrl);
  await tvSm.waitForSelector('.tw-root', { timeout: 10000 });

  // 8 phones: 6 at 390×844, 2 at 320×568
  pages = [];
  for (let i = 0; i < 8; i++) {
    const small = i >= 6;
    const ctx = await browser.newContext({ viewport: small ? { width: 320, height: 568 } : { width: 390, height: 844 }, deviceScaleFactor: 2, isMobile: true, hasTouch: true });
    const page = await ctx.newPage(); attach(page, NAMES[i]);
    await page.goto(`${URL}/play?session=${code}`);
    await page.waitForSelector('#name-input');
    await page.fill('#name-input', NAMES[i]);
    await page.fill('#phrase-input', `${NAMES[i]} owns the market!`);
    await page.click('#join-btn');
    await page.waitForSelector('.waiting-room', { timeout: 9000 });
    pages.push(page);
  }
  await waitFor(async () => (await host.locator('.member-row').count()) === 8, 9000, 'host sees 8 members');
  await sleep(350);

  // Select Gem Black Market + quick options (2 rounds, 45s swaps, 20s bid, 1-pt peek)
  await host.waitForSelector('#game-select');
  await host.selectOption('#game-select', 'gem-black-market');
  await host.waitForSelector('[data-opt="rounds"]', { timeout: 6000 });
  const optKeys = await host.evaluate(() => [...document.querySelectorAll('[data-opt]')].map((el) => el.dataset.opt));
  if (JSON.stringify(optKeys) !== JSON.stringify(['rounds', 'swapSeconds', 'bidSeconds', 'peekCost'])) {
    throw new Error('Gem Black Market setup options mismatch: ' + JSON.stringify(optKeys));
  }
  await host.selectOption('[data-opt="rounds"]', '2');
  await host.selectOption('[data-opt="swapSeconds"]', '45');
  await host.selectOption('[data-opt="bidSeconds"]', '20');
  await host.selectOption('[data-opt="peekCost"]', '1');
  await sleep(250);
  await shot(host, '00-host-setup-gem-black-market');
  await host.click('#start-game-btn');

  // Briefing: TV slides + phone rules doc
  await host.waitForSelector('#start-dealing-btn', { timeout: 9000 });
  await tv.waitForSelector('.tv-briefing .tv-briefing-slide .slide-card', { timeout: 9000 });
  await pages[0].waitForSelector('.briefing-screen .briefing-doc', { timeout: 9000 });
  await pages[6].waitForSelector('.briefing-screen .briefing-doc', { timeout: 9000 });
  await sleep(350);
  const briefTxt = await pages[0].locator('.briefing-doc').innerText();
  const briefChecks = ['Opening bid', 'two mandatory swap passes', 'Diamond bonus', 'Manitto'];
  for (const piece of briefChecks) {
    if (!briefTxt.includes(piece)) throw new Error(`phone briefing missing rules copy: ${piece}`);
  }
  if (!/Each peek costs 1 point/i.test(briefTxt)) throw new Error('phone briefing should show the configured 1-point peek cost');
  await shot(tv, '01-tv-briefing-1920');
  await shot(tvSm, '01-tv-briefing-1366');
  await shot(pages[0], '01-phone-briefing-390');
  await shot(pages[6], '01-phone-briefing-320');
  await tv.click('[data-briefing-next]');
  await sleep(320);
  await shot(tv, '01b-tv-briefing-slide2-1920');
  await host.click('#start-dealing-btn');

  // Dealing: private draw on every phone
  await tv.waitForSelector('.gbm-deal .gbm-dt-card', { timeout: 9000 });
  for (const p of pages) await p.waitForSelector('#gbm-draw-btn', { timeout: 9000 });
  await sleep(300);
  await shot(tv, '02-tv-deal-empty-1920');
  await shot(pages[0], '02-phone-deal-back-390');
  await shot(pages[6], '02-phone-deal-back-320');
  for (let i = 0; i < 4; i++) {
    await pages[i].click('#gbm-draw-btn');
    await pages[i].waitForSelector('.gbm-draw-reveal', { timeout: 5000 });
  }
  await waitFor(async () => (await tv.locator('.gbm-dt-card.drawn').count()) === 4, 5000, '4 drawn on TV');
  await sleep(250);
  await shot(tv, '03-tv-deal-half-1920');
  for (let i = 4; i < 8; i++) {
    await pages[i].click('#gbm-draw-btn');
    await pages[i].waitForSelector('.gbm-draw-reveal', { timeout: 5000 });
  }
  await waitFor(async () => (await tv.locator('.gbm-dt-card.drawn').count()) === 8, 5000, '8 drawn on TV');
  await waitFor(async () => !(await host.locator('#begin-btn').isDisabled()), 7000, 'host Begin Round 1 enabled');
  await sleep(300);
  await shot(tv, '04-tv-deal-all-1920');
  await shot(pages[0], '04-phone-drawn-390');
  await shot(pages[6], '04-phone-drawn-320');
  const drawTxt = await pages[0].locator('.gbm-draw-reveal').innerText();
  if (!/YOUR PRIVATE DRAW NUMBER/.test(drawTxt)) throw new Error('phone should show the private draw number after drawing');

  // Round 1 → opening bid
  await host.click('#begin-btn');
  await tv.waitForSelector('.gbm-screen.gbm-dash[data-scene="bid"]', { timeout: 9000 });
  for (const p of pages) await p.waitForSelector('.gbm-shell.gbm-step-bid', { timeout: 9000 });
  await sleep(350);
  await shot(tv, '05-tv-bid-open-1920');
  await shot(tvSm, '05-tv-bid-open-1366');
  await shot(pages[0], '05-phone-bid-390');
  await shot(pages[6], '05-phone-bid-320');

  // Phone 0 bids 3; phone 1 bids 1; the rest bid 0. The last bid resolves
  // the opening bid immediately, so only the first seven show the locked view.
  const bidAmounts = [3, 1, 0, 0, 0, 0, 0, 0];
  for (let i = 0; i < pages.length; i++) {
    const page = pages[i];
    if (bidAmounts[i] > 0) {
      await page.click(`[data-gbm-bid-amount="${bidAmounts[i]}"]`);
      await sleep(60);
    }
    await page.click('#gbm-bid-confirm');
    if (i === 0) {
      await page.waitForSelector('.gbm-bid-locked', { timeout: 6000 });
      await sleep(160);
      await shot(tv, '06-tv-bid-half-1920');
      await shot(page, '06-phone-bid-locked-390');
      await shot(pages[6], '06-phone-bid-waiting-320');
    } else if (i < pages.length - 1) {
      await page.waitForSelector('.gbm-bid-locked', { timeout: 6000 });
    }
  }

  // Deal resolves the opening bid; swap pass 1 opens
  await tv.waitForSelector('.gbm-screen.gbm-dash[data-scene="swap"]', { timeout: 9000 });
  for (const p of pages) await p.waitForSelector('.gbm-shell.gbm-step-swap', { timeout: 9000 });
  await sleep(300);
  const tvSwapTxt = await tv.locator('.gbm-screen').innerText();
  if (!/CLOCKWISE/.test(tvSwapTxt)) throw new Error('TV should announce the clockwise swap pass');
  if (/Diamond \d|Copper \d|Silver \d|Gold \d|Bomb −/.test(tvSwapTxt)) throw new Error('TV leaks a card label during play');
  await shot(tv, '07-tv-swap-start-1920');
  await shot(tvSm, '07-tv-swap-start-1366');
  await shot(pages[0], '07-phone-swap-waiting-390');
  await shot(pages[6], '07-phone-swap-waiting-320');

  const actorIdx = async () => {
    const flags = [];
    for (let i = 0; i < pages.length; i++) {
      flags.push(await pages[i].evaluate(() => !!document.querySelector('.gbm-turn.is-mine')));
    }
    const actives = flags.map((f, i) => (f ? i : -1)).filter((i) => i >= 0);
    return actives;
  };

  // Wait until exactly one phone is the current actor.
  await waitFor(async () => (await actorIdx()).length === 1, 8000, 'exactly one phone has the turn');

  // Peek from a waiting (non-actor) phone at buyer slot 1; ensure only that phone shows the result.
  const peekerIdx = (await actorIdx())[0] === 1 ? 2 : 1;
  await pages[peekerIdx].click('[data-gbm-peek="slot"][data-peek-index="0"]');
  await pages[peekerIdx].waitForSelector('.gbm-peeks .gbm-peek-result', { timeout: 6000 });
  await sleep(200);
  const peekTxt = await pages[peekerIdx].locator('.gbm-peeks').innerText();
  if (!/Buyer slot 1/.test(peekTxt)) throw new Error('peek result should name Buyer slot 1, got: ' + peekTxt);
  if (!/(Diamond|Gold|Silver|Copper|Bomb)/.test(peekTxt)) throw new Error('peek result should reveal the card label, got: ' + peekTxt);
  const peekPageTxt = await pages[peekerIdx].locator('.gbm-shell').innerText();
  if (!/spent 1 point to peek/i.test(peekPageTxt)) throw new Error('peek ticker should announce the 1-point cost');
  if (!/Peek\s*−1|Peek\s*-1/.test(peekPageTxt)) throw new Error('ledger should show the peek cost chip');
  for (let i = 0; i < pages.length; i++) {
    if (i === peekerIdx) continue;
    const leaked = await pages[i].evaluate(() => !!document.querySelector('.gbm-peek-result'));
    if (leaked) throw new Error(`peek result leaked onto ${NAMES[i]}'s phone`);
  }
  await shot(pages[peekerIdx], peekerIdx === 6 ? '08-phone-peek-320' : '08-phone-peek-390');
  // Peeking does not consume the swap turn.
  if ((await actorIdx()).length !== 1) throw new Error('peek must not change whose swap turn it is');

  let slotSwaps = 0;
  let trashSwaps = 0;
  let playerSwaps = 0;
  let bombTurns = 0;

  const driveOneSwap = async (plan) => {
    await waitFor(async () => (await actorIdx()).length === 1, 9000, 'one swap actor');
    const idx = (await actorIdx())[0];
    const page = pages[idx];
    const info = await page.evaluate(() => ({
      bomb: !!document.querySelector('.gbm-hero.is-bomb, .gbm-bomb-note'),
      slotTabDisabled: !!document.querySelector('[data-gbm-tab="slot"]')?.disabled,
      trashTabDisabled: !!document.querySelector('[data-gbm-tab="trash"]')?.disabled,
    }));
    if (info.bomb) {
      if (!info.slotTabDisabled || !info.trashTabDisabled) {
        throw new Error('bomb holder must have buyer-slot and trash tabs disabled');
      }
      bombTurns += 1;
    }
    const chosen = info.bomb ? 'player' : plan;
    if (chosen === 'slot') {
      await page.click('[data-gbm-tab="slot"]');
      await page.waitForSelector('[data-gbm-target="slot"][data-slot-index="1"]', { timeout: 4000 });
      await page.click('[data-gbm-target="slot"][data-slot-index="1"]');
    } else if (chosen === 'trash') {
      await page.click('[data-gbm-tab="trash"]');
      await page.waitForSelector('[data-gbm-target="trash"]', { timeout: 4000 });
      await page.click('[data-gbm-target="trash"]');
    } else {
      await page.click('[data-gbm-tab="players"]');
      const target = page.locator('[data-gbm-target="player"]').first();
      await target.waitFor({ state: 'visible', timeout: 4000 });
      await target.click();
    }
    await page.waitForSelector('#gbm-swap-confirm:not([disabled])', { timeout: 5000 });
    if (chosen === 'slot' && !slotSwaps) await shot(page, idx === 6 ? '09-phone-swap-slot-320' : '09-phone-swap-slot-390');
    if (chosen === 'trash' && !trashSwaps) await shot(page, '09b-phone-swap-trash-390');
    const beforeTurn = await page.evaluate(() => (document.querySelector('.gbm-turn')?.innerText || '') + '|' + !!document.querySelector('.gbm-turn.is-mine'));
    await page.click('#gbm-swap-confirm');
    // The last player of the clockwise pass also leads the reverse pass, so the
    // same phone can stay "is-mine" across two consecutive turns: wait for the
    // turn header to change (or the turn to leave this phone) instead.
    await waitFor(async () => {
      const st = await page.evaluate(() => ({
        mine: !!document.querySelector('.gbm-turn.is-mine'),
        turnTxt: (document.querySelector('.gbm-turn')?.innerText || '') + '|' + !!document.querySelector('.gbm-turn.is-mine'),
      }));
      return !st.mine || st.turnTxt !== beforeTurn;
    }, 8000, 'swap locks in and turn passes');
    if (chosen === 'slot') slotSwaps += 1;
    else if (chosen === 'trash') trashSwaps += 1;
    else playerSwaps += 1;
    return { idx, chosen, bomb: info.bomb };
  };

  // Round 1 has 16 swaps (8 cw + 8 ccw); try slot then trash during the clockwise pass.
  let sawCcw = false;
  for (let t = 0; t < 16; t++) {
    const beforePass = await tv.evaluate(() => document.querySelector('.gbm-screen.gbm-dash')?.textContent?.includes('REVERSE PASS') || false);
    let plan = 'player';
    if (t < 8) {
      if (slotSwaps === 0) plan = 'slot';
      else if (trashSwaps === 0) plan = 'trash';
    }
    const out = await driveOneSwap(plan);
    if (t === 2) {
      await sleep(220);
      await shot(tv, '10-tv-swap-mid-1920');
      await shot(tvSm, '10b-tv-swap-mid-1366');
      await shot(pages[out.idx === 6 ? 0 : 6], '10c-phone-swap-waiting-320');
    }
    if (t === 7) {
      await waitFor(async () => tv.evaluate(() => document.querySelector('.gbm-screen.gbm-dash')?.getAttribute('data-scene') === 'swap' && /REVERSE PASS/.test(document.querySelector('.gbm-screen')?.textContent || '')), 8000, 'reverse pass banner');
      sawCcw = true;
      await sleep(220);
      await shot(tv, '11-tv-reverse-pass-1920');
    }
  }
  if (!sawCcw) throw new Error('reverse swap pass never appeared');
  if (!slotSwaps) throw new Error('no buyer-slot swap happened in Round 1');
  if (!trashSwaps) throw new Error('no trash swap happened in Round 1');
  log('round 1 swaps:', { slotSwaps, trashSwaps, playerSwaps, bombTurns });

  // Round 1 reveal pauses for the host.
  await tv.waitForSelector('.gbm-screen.gbm-dash[data-scene="reveal"]', { timeout: 9000 });
  await waitFor(async () => ((await host.locator('#start-round-btn').textContent()) || '').includes('Start Round 2'), 9000, 'host shows Start Round 2');
  for (const p of pages) await p.waitForSelector('.gbm-rr-hero', { timeout: 9000 });
  await sleep(450);
  const revealTxt = await tv.locator('.gbm-screen').innerText();
  if (!/ROUND 1 REVEAL|ROUND REVEAL/.test(revealTxt)) throw new Error('TV round reveal heading missing');
  if (!/BUYERS/i.test(revealTxt)) throw new Error('TV reveal should show the Buyers’ slot');
  if (!/Start Round 2/.test(await host.locator('.dash-wrap').innerText())) throw new Error('host should prompt to start Round 2');
  const phoneReveal = await pages[0].locator('.gbm-shell').innerText();
  if (!/YOUR RESULT/.test(phoneReveal)) throw new Error('phone reveal should show the player’s round result');
  const revealRows = await pages[0].locator('.gbm-rr-row').count();
  if (revealRows !== 8) throw new Error('phone reveal should list 8 player rows, got ' + revealRows);
  await shot(tv, '12-tv-reveal-r1-1920');
  await shot(tvSm, '12b-tv-reveal-r1-1366');
  await shot(pages[0], '12c-phone-reveal-r1-390', { fullPage: true });
  await shot(pages[6], '12d-phone-reveal-r1-320', { fullPage: true });
  await shot(host, '12e-host-waiting-r2-1320');

  // Host starts Round 2 — fresh deal, straight into swaps (no second bid).
  await host.click('#start-round-btn');
  await tv.waitForSelector('.gbm-screen.gbm-dash[data-scene="swap"]', { timeout: 9000 });
  await waitFor(async () => tv.evaluate(() => /ROUND\s*2/.test(document.querySelector('.gbm-roundbox')?.textContent || '')), 8000, 'TV shows Round 2');
  for (const p of pages) await p.waitForSelector('.gbm-shell.gbm-step-swap', { timeout: 9000 });
  await sleep(300);
  const r2Txt = await tv.locator('.gbm-screen').innerText();
  if (!/CLOCKWISE/.test(r2Txt)) throw new Error('Round 2 should open in the clockwise pass');
  await shot(tv, '13-tv-round2-start-1920');
  await shot(pages[0], '13b-phone-round2-start-390');

  // Round 2 has 16 swaps too; final swap ends the game immediately.
  for (let t = 0; t < 16; t++) await driveOneSwap('player');
  await waitFor(async () => tv.evaluate(() => !!document.querySelector('#gbm-tv-reveal.show.result .gbm-result')), 12000, 'TV result reveal');
  await waitFor(async () => !!(await host.locator('.result-banner').count()), 10000, 'host result banner');
  for (const p of pages) await p.waitForSelector('.gbm-ended .gbm-end-row', { timeout: 10000 });
  await sleep(700);
  await shot(tv, '20-tv-result-1920');
  await shot(tvSm, '20b-tv-result-1366');
  await shot(pages[0], '21-phone-result-390', { fullPage: true });
  await shot(pages[6], '21b-phone-result-320', { fullPage: true });
  await shot(host, '21c-host-result-1320');

  // Result checks on phone, TV and host.
  const endRows = await pages[0].locator('.gbm-end-row').count();
  if (endRows !== 8) throw new Error('phone result should rank 8 players, got ' + endRows);
  const manittoRows = await pages[0].locator('.gbm-manitto-row').count();
  if (manittoRows !== 8) throw new Error('phone result should reveal 8 Manitto links, got ' + manittoRows);
  const eqTxt = await pages[0].locator('.gbm-end-you .gbm-eq-say').innerText();
  if (!/×/.test(eqTxt) || !/Manitto/.test(eqTxt) || !/=/.test(eqTxt)) throw new Error('phone final-score equation missing: ' + eqTxt);
  const tvResTxt = await tv.locator('#gbm-tv-reveal.show.result .gbm-result').innerText();
  if (!/WINS GEM BLACK MARKET/i.test(tvResTxt)) throw new Error('TV result missing the winner headline');
  if (!/MANITTO/i.test(tvResTxt)) throw new Error('TV result missing the Manitto reveal section');
  const tvResRows = await tv.locator('#gbm-tv-reveal.show.result .gbm-result').evaluate((el) => el.querySelectorAll('[class*="row"], [class*="chain"]').length);
  if (tvResRows < 8) throw new Error('TV result should show all 8 players, found ' + tvResRows);
  const hostResTxt = await host.locator('.result-banner').innerText();
  if (!hostResTxt.trim()) throw new Error('host result banner is empty');
  // TV rules overlay opens from the corner ? button and closes with Escape.
  await tv.evaluate(() => document.querySelector('[data-gbm-btn="rules"]')?.click());
  await tv.waitForSelector('#gbm-tv-rules.show, #gbm-tv-rules.is-open, #gbm-tv-rules .gbm-rules-panel, #gbm-tv-rules .slide-card', { timeout: 4000 }).catch(() => {});
  await sleep(250);
  await shot(tv, '22-tv-rules-overlay-1920');
  await tv.keyboard.press('Escape');
  await sleep(200);

  // Phone rules overlay opens and closes on the ended screen.
  await pages[0].click('[data-gbm-rules]');
  await pages[0].waitForSelector('.gbm-rules-overlay .gbm-rules-panel', { timeout: 5000 });
  await sleep(200);
  const rulesTxt = await pages[0].locator('.gbm-rules-panel').innerText();
  if (!/two swap passes|two mandatory swap passes/i.test(rulesTxt)) throw new Error('phone rules sheet missing swap rules');
  await shot(pages[0], '22b-phone-rules-390');
  await pages[0].click('[data-close-gbm-rules]');
  await sleep(200);
  if (await pages[0].locator('.gbm-rules-overlay').count()) throw new Error('phone rules overlay did not close');

  // No horizontal overflow on the small phone or small TV.
  const overflow = async (page) => page.evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
  const ovPhone = await overflow(pages[6]);
  const ovTv = await overflow(tvSm);
  log('overflow px phone320/tv1366:', ovPhone, ovTv);
  if (ovPhone > 2) throw new Error('320px phone has horizontal overflow: ' + ovPhone + 'px');
  if (ovTv > 2) throw new Error('1366 TV has horizontal overflow: ' + ovTv + 'px');
  log('final result:', (await pages[0].locator('.gbm-end-banner h1').innerText()).trim());
} catch (err) {
  errors.push('[qa] ' + (err && err.stack ? err.stack : String(err)));
  try { await shot(tv, 'zz-failure-tv'); } catch {}
  try { await shot(pages?.[0], 'zz-failure-phone'); } catch {}
} finally {
  await browser.close();
  await srv.close();
}

if (errors.length) {
  console.error('[gbm-qa] ERRORS:\n' + errors.join('\n'));
  process.exit(1);
}
log('OK — 0 errors');
