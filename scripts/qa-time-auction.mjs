// Browser QA for Time Auction + the game-night session flow (system Chrome via playwright-core):
// landing shelf → admin key → host creates session → TV → 4 phones → host picks Time Auction →
// briefing → private draw + private full token catalogue → gemstone-value lots →
// green BIDDING WINDOW OPEN light with participants only (no live hold/bid status) →
// blind holds (no elapsed timer, frozen budget clock, lock) → pause/resume/force-close →
// reveals → remaining lots → highest-gem-value final result + settlement → back to lobby.
// Screenshots go to ./qa/time-auction.
// Usage: node scripts/qa-time-auction.mjs
process.env.ADMIN_KEY = 'qa-admin-key';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA_DIR = path.join(__dirname, '..', 'qa', 'time-auction');
fs.mkdirSync(QA_DIR, { recursive: true });

const PORT = 3107;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['Ana', 'Ben', 'Cid', 'Dee'];

const errors = [];
const log = (...a) => console.log('[qa-ta]', ...a);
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

/** Press and hold the phone's HOLD TO BID button for `ms`, then release. */
async function holdButton(page, ms, { waitLocked = true } = {}) {
  const btn = page.locator('#ta-hold-btn');
  await btn.waitFor({ state: 'visible', timeout: 8000 });
  await page.waitForFunction(() => document.querySelector('#ta-hold-btn')?.classList.contains('mode-ready'), null, {
    timeout: 8000,
  });
  await btn.scrollIntoViewIfNeeded();
  const box = await btn.boundingBox();
  if (!box) throw new Error('HOLD TO BID button has no box');
  const x = box.x + box.width / 2;
  const y = box.y + box.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.waitForFunction(
    () => {
      const c = document.querySelector('#ta-hold-btn')?.className || '';
      return /mode-(starting|held)/.test(c);
    },
    null,
    { timeout: 4000 },
  );
  await sleep(ms);
  await page.mouse.up();
  if (waitLocked) {
    await page.waitForFunction(
      () => {
        const c = document.querySelector('#ta-hold-btn')?.className || '';
        return /mode-locked/.test(c) || !document.querySelector('#ta-hold-btn');
      },
      null,
      { timeout: 6000 },
    );
  }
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
  const getRoom = () => [...srv.liveRooms.values()].find((r) => r.sessionId && r.gameState);
  const waitRoom = (pred, timeout, label) =>
    waitFor(() => {
      const room = getRoom();
      return !!room && pred(room);
    }, timeout, label);

  try {
    // ---------------- Landing shelf shows Time Auction ----------------
    const landCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const landing = await landCtx.newPage();
    attach(landing, 'landing');
    await landing.goto(`${URL}/`);
    await waitFor(
      async () => (await landing.locator('.shelf-card h3').allTextContents()).some((t) => t.includes('Time Auction')),
      9000,
      'Time Auction shelf card',
    );
    const shelf = await landing.locator('.shelf-card h3').allTextContents();
    log('shelf:', shelf.join(' | '));
    await landing.locator('#game-shelf').scrollIntoViewIfNeeded();
    await sleep(350);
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
    await admin.fill('#key-label', 'Time Auction QA');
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
    await host.fill('#f-session', 'Time Auction Night');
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

    // ---------------- 4 phones join ----------------
    const pages = [];
    const contexts = [];
    for (const name of NAMES) {
      const small = name === 'Dee';
      const ctx = await browser.newContext({
        viewport: small ? { width: 320, height: 568 } : { width: 390, height: 844 },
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
      // Some revisions of the platform ask for a winning phrase on join.
      if (await page.locator('#phrase-input').count()) await page.fill('#phrase-input', 'Time is mine');
      await page.click('#join-btn');
      await page.waitForSelector('.waiting-room', { timeout: 9000 });
      pages.push(page);
    }
    await waitFor(async () => (await host.locator('.member-row').count()) === 4, 8000, 'host 4 members');
    await waitFor(async () => (await tv.locator('.ltv-player').count()) === 4, 8000, 'tv 4 members');
    await sleep(300);
    await shot(host, '01-host-lobby');
    await shot(tv, '02-tv-lobby');

    // ---------------- Host picks Time Auction (9 lots, 5:00 budgets, 15s bid, 3s reveal) ----------------
    await host.waitForSelector('#game-select');
    await host.selectOption('#game-select', 'time-auction');
    await host.waitForSelector('[data-opt="lots"]', { timeout: 6000 });
    await host.selectOption('[data-opt="lots"]', '9');
    await sleep(200);
    await host.selectOption('[data-opt="startSeconds"]', '300');
    await sleep(200);
    await host.selectOption('[data-opt="bidWindowSeconds"]', '15');
    await sleep(200);
    await host.selectOption('[data-opt="revealSeconds"]', '3');
    await sleep(300);
    await shot(host, '03-host-setup-time-auction');
    await waitFor(async () => !(await host.locator('#start-game-btn').isDisabled()), 5000, 'start enabled');
    await host.click('#start-game-btn');

    // ---------------- Pre-game briefing gate: TV guide + phone rules ----------------
    await host.waitForSelector('#start-dealing-btn', { timeout: 9000 });
    await tv.waitForSelector('.tv-briefing', { timeout: 10000 });
    await tv.waitForFunction(() => (document.querySelector('#tv-briefing-slide')?.innerText || '').trim().length > 0, null, {
      timeout: 10000,
    });
    for (const p of pages) await p.waitForSelector('.briefing-screen', { timeout: 10000 });
    await pages[0].waitForSelector('#briefing-rules .ta-rule-sec', { timeout: 9000 });
    if (await pages[0].locator('#ta-draw-btn').count()) throw new Error('Time Auction draw must stay locked during the briefing');
    const briefTxt = await pages[0].locator('#briefing-rules').innerText();
    if (!/one hold per lot/i.test(briefTxt) || !/all-pay/i.test(briefTxt)) {
      throw new Error('Phone briefing missing core rules copy');
    }
    if (!/gemstone/i.test(briefTxt) || !/type multiplier × karat/i.test(briefTxt) || !/auction order stays hidden/i.test(briefTxt)) {
      throw new Error('Phone briefing missing gemstone value / hidden auction order copy');
    }
    if (!/never shows who is holding/i.test(briefTxt)) throw new Error('Phone briefing missing no-live-holding privacy copy');
    await sleep(350);
    await shot(pages[0], '04-phone-briefing');
    await shot(tv, '05-tv-briefing');
    await host.click('#start-dealing-btn');

    // ---------------- The draw ----------------
    await host.waitForSelector('#begin-btn', { timeout: 9000 });
    await tv.waitForSelector('.ta-tv-deal', { timeout: 10000 });
    for (const p of pages) await p.waitForSelector('.ta-deal', { timeout: 10000 });
    await sleep(300);
    await shot(tv, '06-tv-draw-empty');
    await shot(pages[0], '07-phone-draw-back');

    const drawNums = [];
    for (let i = 0; i < pages.length; i++) {
      await pages[i].click('#ta-draw-btn');
      await pages[i].waitForSelector('.ta-draw-reveal', { timeout: 6000 });
      drawNums.push((await pages[i].locator('.ta-draw-reveal b').textContent()).trim());
    }
    await waitFor(async () => (await tv.locator('.ta-dt-card.drawn').count()) === 4, 6000, 'tv 4 drawn');
    await waitFor(async () => !(await host.locator('#begin-btn').isDisabled()), 7000, 'begin enabled');
    // Before ANY bidding: every phone privately shows the full set of tokens on auction.
    const expectedTokens = getRoom().gameState.lots.map((t) => ({ id: t.id, label: t.label, value: t.value }));
    for (let i = 0; i < pages.length; i++) {
      await pages[i].waitForSelector('.ta-deal .ta-token-preview .ta-token-chip', { timeout: 6000 });
      const info = await pages[i].evaluate(() => ({
        labels: [...document.querySelectorAll('.ta-deal .ta-token-preview .ta-token-chip-txt b')].map((el) => el.textContent.trim()),
        values: [...document.querySelectorAll('.ta-deal .ta-token-preview .ta-token-chip-val')].map((el) => el.textContent.trim()),
        formulas: [...document.querySelectorAll('.ta-deal .ta-token-preview .ta-token-chip-txt small')].map((el) => el.textContent.trim()),
        icons: document.querySelectorAll('.ta-deal .ta-token-preview .ta-token-chip svg.ta-gem-ico').length,
        title: document.querySelector('.ta-deal .ta-token-preview')?.innerText || '',
      }));
      if (info.labels.length !== expectedTokens.length) {
        throw new Error(`phone ${NAMES[i]} preview should list all ${expectedTokens.length} tokens, got ${info.labels.length}`);
      }
      if (info.icons !== expectedTokens.length) throw new Error(`phone ${NAMES[i]} preview missing gemstone pictures`);
      if (info.labels.slice().sort().join('|') !== expectedTokens.map((t) => t.label).sort().join('|')) {
        throw new Error(`phone ${NAMES[i]} preview token set mismatch: ${info.labels.join(', ')}`);
      }
      if (!info.values.every((v) => /^\d+ pts?$/.test(v))) throw new Error(`phone ${NAMES[i]} preview missing token values`);
      if (!info.formulas.every((f) => /× \d+K = \d+ pts/.test(f))) throw new Error(`phone ${NAMES[i]} preview missing type × karat formula`);
      if (!/ONLY YOU SEE THIS/i.test(info.title) || !/auction order is hidden/i.test(info.title)) {
        throw new Error(`phone ${NAMES[i]} preview missing private/hidden-order copy`);
      }
      // The catalogue order is stable and must NOT reveal the shuffled auction order.
      const auctionOrderLabels = expectedTokens.map((t) => t.label);
      if (info.labels.join('|') === auctionOrderLabels.join('|')) {
        throw new Error('phone preview exposed the auction order');
      }
    }
    const tvsPreview = await tv.locator('#ta-tv-stage').innerText();
    for (const t of expectedTokens) {
      if (tvsPreview.includes(`${t.value} pts`)) throw new Error('TV leaked the private token catalogue before the lot opened');
    }
    await sleep(350);
    await shot(pages[0], '08-phone-draw-revealed');
    await shot(pages[3], '08b-phone-draw-preview-320', { fullPage: true });
    await shot(tv, '09-tv-draw-all');
    // TV must never expose anyone's private tie-break number.
    if (drawNums.some((n) => !/^[1-9]$/.test(n))) throw new Error('Unexpected draw number on phone: ' + drawNums.join(','));
    const tvDealTxt = await tv.locator('.ta-tv-deal').innerText();
    if (/YOUR (PRIVATE )?TIE-BREAK NUMBER/i.test(tvDealTxt)) throw new Error('TV leaked private draw copy');

    await host.click('#begin-btn');

    // ---------------- Lot 1: one real hold + natural 15s deadline; paused reveal screenshots ----------------
    await waitRoom((r) => r.gameState.round === 1 && r.gameState.step === 'bidding', 6000, 'lot 1 bidding');
    for (const p of pages) await p.waitForSelector('.ta-bid-panel', { timeout: 9000 });
    const lot1 = getRoom().gameState.lots[0];
    await tv.waitForSelector('.ta-window-light.is-open', { timeout: 5000 });
    await pages[0].waitForSelector('.ta-window-state.is-open', { timeout: 5000 });
    const tvOpen = await tv.locator('.ta-tv-dash').innerText();
    if (!/BIDDING WINDOW OPEN/i.test(tvOpen)) throw new Error('TV missing the green bidding-window-open light');
    if (!/PARTICIPANTS/i.test(tvOpen)) throw new Error('TV participants table missing');
    if (!tvOpen.toLowerCase().includes(lot1.label.toLowerCase()) || !new RegExp(`${lot1.value}\\s*pts`, 'i').test(tvOpen)) {
      throw new Error(`TV lot card missing gemstone value: expected ${lot1.label} / ${lot1.value} pts`);
    }
    if (!(await tv.locator('.ta-hold-tile.participant').count())) throw new Error('TV should list participants during bidding');
    if ((await tv.locator('.ta-hold-tile.holding, .ta-hold-tile.placed').count()) > 0) {
      throw new Error('TV must not show per-player holding/placed tiles');
    }
    if (/\bholding now\b|\bbids in\b|\bbid in\b/i.test(tvOpen)) throw new Error('TV leaked live holding/bid-in progress copy');
    if (!(await tv.locator('.ta-tv-lot-card .ta-gem-hero').count())) throw new Error('TV lot card missing gemstone picture');
    if (!(await pages[0].locator('.ta-lot-gem .ta-gem-lot').count())) throw new Error('Phone lot card missing gemstone picture');
    const phoneOpenTxt = await pages[0].locator('.ta-bid-panel').innerText();
    if (!/BIDDING WINDOW OPEN/i.test(phoneOpenTxt)) throw new Error('Phone missing green bidding-window state');
    if (!phoneOpenTxt.toLowerCase().includes(lot1.label.toLowerCase()) || !new RegExp(`${lot1.value}\\s*pts`, 'i').test(phoneOpenTxt)) {
      throw new Error('Phone lot card missing gemstone label/value');
    }
    if (!/\d+ × \d+K = \d+ pts/.test(phoneOpenTxt)) throw new Error('Phone lot card missing type × karat formula');
    if (await pages[0].locator('#ta-live-note').count()) throw new Error('Phone still renders the removed live holding note');
    if (await pages[0].locator('#ta-hold-elapsed').count()) throw new Error('Phone still renders the removed live hold elapsed timer');

    // Fast real hold immediately (before screenshots can eat into the 15s window).
    await holdButton(pages[0], 900);
    await waitRoom(
      (r) =>
        r.gameState.round === 1 &&
        r.gameState.step === 'bidding' &&
        Object.keys(r.gameState.lotBids || {}).length === 1 &&
        !Object.values(r.gameState.players).some((p) => p.holdingSince != null),
      4000,
      'lot 1: Ana locked and nobody holding',
    );
    // The TV/phone bidding view is identical before and after a bid — capture it now.
    await sleep(200);
    await shot(tv, '10-tv-bidding-open-1920');
    await shot(pages[1], '11-phone-bidding-open-390');
    await shot(pages[3], '11b-phone-bidding-open-320');

    // The tokens sheet can be re-opened during play with the same private catalogue.
    await pages[2].click('#ta-history-btn');
    await pages[2].waitForSelector('.ta-sheet .ta-token-preview .ta-token-chip', { timeout: 5000 });
    const sheetTokens = await pages[2].locator('.ta-sheet .ta-token-preview .ta-token-chip').count();
    if (sheetTokens !== expectedTokens.length) throw new Error('Tokens sheet should list all auction tokens');
    await pages[2].click('.ta-sheet [data-close-sheet="1"]');
    await sleep(150);

    const tvLiveTxt = await tv.locator('.ta-tv-dash').innerText();
    if (/\b\d\.\d+s\b/.test(tvLiveTxt)) throw new Error('TV leaked a live bid duration');
    if (/1\s*\/\s*4 bids in|bids in/i.test(tvLiveTxt)) throw new Error('TV still shows live bid counts');
    if ((await tv.locator('.ta-hold-tile.holding, .ta-hold-tile.placed').count()) > 0) {
      throw new Error('TV revealed Ana holding/placed after her bid');
    }
    if (!(await tv.locator('.ta-window-light.is-open').count())) throw new Error('Green bidding light should stay open for the whole window');
    const oppLiveTxt = await pages[1].locator('.ta-bid-panel').innerText();
    if (/\b0\.\d+s\b/.test(oppLiveTxt)) throw new Error('Opponent phone leaked Ana bid duration');
    if (/holding|bid locked/i.test(oppLiveTxt)) throw new Error('Opponent phone leaked live holding progress');

    // Let the 15s bid window expire naturally: Ana's auto-closed hold wins lot 1.
    await waitRoom(
      (r) => r.gameState.round === 1 && r.gameState.step === 'reveal' && r.gameState.lastReveal?.winnerName === 'Ana',
      30000,
      'lot 1 natural deadline reveal (Ana wins)',
    );
    for (const p of pages) await p.waitForSelector('.ta-reveal-panel', { timeout: 6000 });
    // Freeze the reveal timer so screenshots/assertions can't race the auto-advance.
    await host.click('#pause-btn');
    await waitRoom((r) => r.gameState.round === 1 && r.gameState.step === 'reveal' && r.gameState.timer?.paused === true, 5000, 'lot 1 reveal paused');
    await sleep(300);
    const tvRevealTxt = await tv.locator('.ta-tv-stage-panel.step-reveal').innerText();
    if (!tvRevealTxt.toLowerCase().includes(`ana wins ${lot1.label}`.toLowerCase())) {
      throw new Error(`Wrong lot 1 winner on TV: expected Ana wins ${lot1.label}: ` + tvRevealTxt.slice(0, 220));
    }
    if (!new RegExp(`\\+?${lot1.value}\\s*pts`, 'i').test(tvRevealTxt)) {
      throw new Error('TV reveal missing the gemstone value');
    }
    if (!tvRevealTxt.includes(`${lot1.multiplier} × ${lot1.karat}K`)) throw new Error('TV reveal missing the type × karat formula');
    if (!(await tv.locator('.ta-tv-reveal-hero .ta-gem-hero').count())) throw new Error('TV reveal missing the gemstone picture');
    if (!/\b\d+\.\d+s\b/.test(tvRevealTxt)) throw new Error('TV reveal missing bid durations');
    if (!/no bid/i.test(tvRevealTxt)) throw new Error('TV reveal missing passed player row');
    const phone0Reveal = await pages[0].locator('.ta-reveal-panel').innerText();
    if (!phone0Reveal.toLowerCase().includes(`you won ${lot1.label}`.toLowerCase())) throw new Error('Phone reveal missing win outcome: ' + phone0Reveal.slice(0, 180));
    if (!new RegExp(`\\+?${lot1.value}\\s*pts`, 'i').test(phone0Reveal)) throw new Error('Phone reveal missing won gem value');
    if (!(await pages[0].locator('.ta-reveal-gem-coin .ta-gem-lot').count())) throw new Error('Phone reveal missing gemstone picture');
    const tvRailTxt = await tv.locator('.ta-tv-rail').innerText();
    if (!/TIME LEFT/i.test(tvRailTxt)) throw new Error('TV rail did not reveal remaining times');
    if (!/Ben/i.test(tvRailTxt)) throw new Error('TV rail missing players');
    if (!/\d:\d\d\.\d/.test(tvRailTxt)) throw new Error('TV rail missing precise remaining clocks at reveal');
    if (!/Gem value leaders/i.test(tvRailTxt)) throw new Error('TV rail should be labelled gem value leaders');
    if (!tvRailTxt.includes(String(lot1.value))) throw new Error('TV rail missing Ana’s gem value');
    await shot(tv, '19-tv-lot1-reveal');
    await shot(pages[0], '20-phone-lot1-reveal');
    await shot(pages[1], '21-phone-lot1-reveal-passed');
    log('lot 1 natural reveal OK');

    // Host force-advances from the paused reveal → lot 2 (frozen clock means no race).
    await host.click('#end-round-btn');
    await waitRoom((r) => r.gameState.round === 2 && r.gameState.step === 'bidding', 6000, 'lot 2 bidding');
    for (const p of pages) await p.waitForSelector('.ta-bid-panel', { timeout: 6000 });
    const lot2Head = await pages[0].locator('.ta-round').innerText();
    if (!/LOT 2/i.test(lot2Head)) throw new Error('Expected LOT 2, got ' + lot2Head);
    const anaValue = (await pages[0].locator('.ta-tokens b').textContent()).trim();
    if (anaValue !== String(lot1.value)) throw new Error(`Ana gem value not reflected on phone: expected ${lot1.value}, got ${anaValue}`);
    const anaGemCount = (await pages[0].locator('.ta-tokens small').textContent()).trim();
    if (!/^1 gem$/i.test(anaGemCount)) throw new Error('Ana gem count not reflected on phone: ' + anaGemCount);

    // ---------------- Lot 2: pause/resume, locked-bid UI, force-close active hold ----------------
    await host.click('#pause-btn');
    await waitRoom((r) => r.gameState.round === 2 && r.gameState.timer?.paused === true, 5000, 'lot 2 paused');
    for (const p of pages) await p.waitForSelector('.ta-banner.paused', { timeout: 5000 });
    const pausedMode = await pages[0].locator('#ta-hold-btn').getAttribute('class');
    if (!/mode-paused/.test(pausedMode || '')) throw new Error('Hold button not paused: ' + pausedMode);
    await shot(pages[0], '23-phone-paused');
    await host.click('#resume-btn');
    await waitRoom((r) => r.gameState.round === 2 && r.gameState.timer?.paused === false, 5000, 'resumed');
    await waitFor(async () => (await pages[0].locator('.ta-banner.paused').count()) === 0, 5000, 'paused banner gone');

    // Ana holds ~0.7s and locks. The locked UI must show the real server duration/budget.
    await holdButton(pages[0], 700);
    const anaLockedTxt = await pages[0].locator('.ta-bid-panel').innerText();
    if (!/BID LOCKED/i.test(anaLockedTxt) || !/held/i.test(anaLockedTxt)) throw new Error('Ana lock card missing');
    if (/0\.0s/.test(anaLockedTxt)) throw new Error('Locked bid UI shows 0.0s: ' + anaLockedTxt.slice(0, 220));
    const anaLockedClock = (await pages[0].locator('#ta-budget-clock').textContent()).trim();
    if (anaLockedClock === '0:00') throw new Error('Budget clock reset to 0:00 after a small bid');
    const lockedDurMatch = anaLockedTxt.match(/(\d+\.\d+)s/);
    if (!lockedDurMatch || Number(lockedDurMatch[1]) < 0.4) throw new Error('Locked bid duration looks wrong: ' + anaLockedTxt.slice(0, 200));
    await waitRoom((r) => Object.keys(r.gameState.lotBids || {}).length === 1, 4000, 'Ana bid locked server-side');
    if ((await tv.locator('.ta-hold-tile.placed, .ta-hold-tile.holding').count()) > 0) {
      throw new Error('TV must not mark Ana as placed/holding after she locks a bid');
    }
    if (!/BIDDING WINDOW OPEN/i.test(await tv.locator('.ta-tv-dash').innerText())) throw new Error('TV green window light missing after a bid locks');
    const oppTxt = await pages[1].locator('.ta-bid-panel').innerText();
    if (/\b0\.[5-9]s\b/.test(oppTxt)) throw new Error('Opponent phone leaked Ana bid duration');
    await shot(pages[0], '15-phone-bid-locked');

    // Ben holds and stays down while the host force-closes the lot.
    await pages[1].locator('#ta-hold-btn').scrollIntoViewIfNeeded();
    const benBox = await pages[1].locator('#ta-hold-btn').boundingBox();
    await pages[1].mouse.move(benBox.x + benBox.width / 2, benBox.y + benBox.height / 2);
    await pages[1].mouse.down();
    await pages[1].waitForFunction(() => /mode-(starting|held)/.test(document.querySelector('#ta-hold-btn')?.className || ''), null, {
      timeout: 4000,
    });
    await sleep(900);
    if ((await tv.locator('.ta-hold-tile.holding, .ta-hold-tile.placed').count()) > 0) {
      throw new Error('TV revealed Ben holding while the window was still open');
    }
    if (!/BIDDING WINDOW OPEN/i.test(await tv.locator('.ta-tv-dash').innerText())) throw new Error('TV green window light went out early');
    const benHeldTxt = await pages[1].locator('.ta-bid-panel').innerText();
    if (/\b\d+\.\d+s\b/.test(benHeldTxt)) throw new Error('Phone shows an elapsed hold duration while holding');
    const lot2 = getRoom().gameState.lots[1];
    if (getRoom().gameState.step === 'bidding') await host.click('#end-round-btn');
    await waitRoom((r) => r.gameState.round === 2 && r.gameState.step === 'reveal', 5000, 'force close → lot 2 reveal');
    await pages[1].mouse.up().catch(() => {});
    for (const p of pages) await p.waitForSelector('.ta-reveal-panel', { timeout: 5000 });
    const l2 = await tv.locator('.ta-tv-stage-panel.step-reveal').innerText();
    if (!l2.toLowerCase().includes(`ben wins ${lot2.label}`.toLowerCase())) {
      throw new Error(`Force-closed active hold should win lot 2 (${lot2.label}) for Ben: ` + l2.slice(0, 220));
    }
    // Let the 3s reveal auto-advance → lot 3.
    await waitRoom((r) => r.gameState.round === 3 && r.gameState.step === 'bidding', 9000, 'lot 3 auto-start');
    log('lot 2 pause/resume/lock/force-active OK');

    // ---------------- Lot 3: holding-state check + force-close active hold ----------------
    for (const p of pages) await p.waitForSelector('.ta-bid-panel', { timeout: 6000 });
    await pages[0].locator('#ta-hold-btn').scrollIntoViewIfNeeded();
    const anaBox = await pages[0].locator('#ta-hold-btn').boundingBox();
    await pages[0].mouse.move(anaBox.x + anaBox.width / 2, anaBox.y + anaBox.height / 2);
    await pages[0].mouse.down();
    await pages[0].waitForFunction(() => /mode-(starting|held)/.test(document.querySelector('#ta-hold-btn')?.className || ''), null, {
      timeout: 4000,
    });
    await sleep(350);
    if ((await tv.locator('.ta-hold-tile.holding, .ta-hold-tile.placed').count()) > 0) {
      throw new Error('TV revealed Ana holding on lot 3');
    }
    if (!/BIDDING WINDOW OPEN/i.test(await tv.locator('.ta-tv-dash').innerText())) throw new Error('TV green window light missing on lot 3');
    if (await pages[0].locator('#ta-live-note').count()) throw new Error('Phone live holding note should be removed');
    if (await pages[0].locator('#ta-hold-elapsed').count()) throw new Error('Phone hold elapsed timer should be removed');
    const budgetDuringHold = (await pages[0].locator('#ta-budget-clock').textContent()).trim();
    await sleep(450);
    const budgetAfterWait = (await pages[0].locator('#ta-budget-clock').textContent()).trim();
    if (budgetDuringHold !== budgetAfterWait) throw new Error('Budget clock ticked while holding — it should stay frozen until the bid locks');
    const anaHeldTxt = await pages[0].locator('.ta-bid-panel').innerText();
    if (/\b\d+\.\d+s\b/.test(anaHeldTxt)) throw new Error('Phone shows an elapsed hold duration while holding');
    const lot3 = getRoom().gameState.lots[2];
    if (getRoom().gameState.step === 'bidding') await host.click('#end-round-btn');
    await waitRoom((r) => r.gameState.round === 3 && r.gameState.step === 'reveal', 5000, 'lot 3 force reveal');
    await pages[0].mouse.up().catch(() => {});
    for (const p of pages) await p.waitForSelector('.ta-reveal-panel', { timeout: 5000 });
    const l3 = await tv.locator('.ta-tv-stage-panel.step-reveal').innerText();
    if (!l3.toLowerCase().includes(`ana wins ${lot3.label}`.toLowerCase())) {
      throw new Error(`Expected Ana to win lot 3 (${lot3.label}): ` + l3.slice(0, 200));
    }
    await waitRoom((r) => r.gameState.round === 4 && r.gameState.step === 'bidding', 9000, 'lot 4 auto-start');
    log('lot 3 holding state + force active OK');

    // ---------------- Lots 4–9: quick alternating holds + host force; reveal timers auto-advance ----------------
    for (let lot = 4; lot <= 9; lot++) {
      await waitRoom((r) => r.gameState.round === lot && r.gameState.step === 'bidding', 6000, `lot ${lot} bidding`);
      for (const p of pages) await p.waitForSelector('.ta-bid-panel', { timeout: 6000 });
      const bidderIdx = lot % 2 === 0 ? 2 : 0; // Cid on even lots, Ana on odd lots
      const bidderName = NAMES[bidderIdx];
      await holdButton(pages[bidderIdx], 550);
      await waitFor(
        () => {
          const r = getRoom();
          const st = r.gameState;
          if (st.ended || st.round > lot || (st.round === lot && st.step === 'reveal')) return true;
          if (st.round !== lot || st.step !== 'bidding') return false;
          const bidderId = Object.values(st.players).find((p) => p.name === bidderName)?.id;
          return !!st.lotBids?.[bidderId] && st.players[bidderId]?.holdingSince == null;
        },
        5000,
        `lot ${lot} bid recorded (or lot already revealed)`,
      );
      if (getRoom().gameState.round === lot && getRoom().gameState.step === 'bidding') {
        await host.click('#end-round-btn');
      }
      await waitFor(
        () => {
          const st = getRoom().gameState;
          return st.ended || (st.round === lot && st.step === 'reveal') || (st.round > lot && st.step === 'bidding');
        },
        6000,
        `lot ${lot} reveal`,
      );
      if (lot < 9) {
        await waitFor(
          () => {
            const st = getRoom().gameState;
            return st.round > lot && (st.step === 'bidding' || (lot + 1 === 9 && st.ended));
          },
          10000,
          `lot ${lot + 1} auto-start`,
        );
      } else {
        await waitFor(() => getRoom().gameState?.ended === true, 10000, 'game ended after final reveal');
      }
    }

    // ---------------- Final result + settlement ----------------
    await host.waitForSelector('#finish-game-btn', { timeout: 9000 });
    await tv.waitForSelector('.ta-tv-reveal.show.result .ta-tv-result', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.ta-ended', { timeout: 9000 });
    await sleep(500);
    await shot(tv, '29-tv-final-result');
    await shot(host, '30-host-game-ended');
    await shot(pages[0], '31-phone-game-ended', { fullPage: true });

    const room = getRoom();
    const res = room.gameState.result;
    log('result', res.winnerName, 'values', res.players.map((p) => `${p.name}:${p.tokenValue}pts/${p.tokens}g(${p.points})`).join(' '));
    if (res.players.length !== 4) throw new Error('Expected 4 result rows');
    if ('champion' !== res.winner) throw new Error('Result winner field should be champion');
    const winnerRow = res.players.find((p) => p.id === res.winnerId);
    const maxValue = Math.max(...res.players.map((p) => p.tokenValue));
    if (!winnerRow || winnerRow.tokenValue !== maxValue) {
      throw new Error('Winner does not have the highest gem value');
    }
    for (const p of res.players) {
      const sum = (p.wonTokens || []).reduce((a, t) => a + t.value, 0);
      if (p.tokenValue !== sum) throw new Error(`${p.name} tokenValue ${p.tokenValue} != wonTokens sum ${sum}`);
      if ((p.wonTokens || []).length !== p.tokens) throw new Error(`${p.name} token count mismatch`);
    }
    if (!res.players.every((p) => Number.isFinite(res.points[p.id]))) throw new Error('Missing payout points');
    const tvFinalTxt = await tv.locator('.ta-tv-result').innerText();
    if (!/wins!/i.test(tvFinalTxt)) throw new Error('TV final board missing winner');
    if (!new RegExp(`${maxValue}\\s*PTS`, 'i').test(tvFinalTxt)) throw new Error('TV final board missing gem value for the winner');
    if (!/gem value/i.test(tvFinalTxt)) throw new Error('TV final board missing gem value copy');
    const anaEndTxt = await pages[0].locator('.ta-ended').innerText();
    if (!/Final standings/i.test(anaEndTxt) || !/You finished/i.test(anaEndTxt)) {
      throw new Error('Phone end screen missing standings/placement');
    }
    if (!/gem value/i.test(anaEndTxt)) throw new Error('Phone end screen missing gem value copy');
    // 320px phone (Dee) end screen has no horizontal overflow.
    const deeOverflow = await pages[3].evaluate(() => document.documentElement.scrollWidth - window.innerWidth);
    if (deeOverflow > 2) throw new Error('320px phone has horizontal overflow: ' + deeOverflow + 'px');
    const anaId = Object.values(room.gameState.players).find((p) => p.name === 'Ana').id;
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
    if (!hostText.includes('Time Auction — ')) throw new Error('Host history missing Time Auction result label');
    await shot(host, '32-host-waiting-after-game');
    await shot(pages[0], '33-phone-waiting-after-game');

    log('DONE. errors:', errors.length);
    if (errors.length) for (const e of errors) console.log('  ', e);
  } finally {
    await browser.close();
    await srv.close();
  }
  if (errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[qa-ta] FAILED:', err);
  for (const e of errors) console.error('  ', e);
  process.exit(1);
});
