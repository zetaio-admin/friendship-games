// Browser QA for Hidden Word + the game-night session flow (system Chrome via playwright-core):
// landing shelf → admin key → host creates session → TV → 8 phones → host picks Hidden Word →
// the draw → turn 1 played through the phone UI (pick word, scored clues, threshold, extra
// answer, reveal) → host force-resolves turn 2 → turn 3 finishes the game → ended screens +
// score settlement → back to lobby → host "End session" → final ranking → close session.
// Uses a deterministic in-process fake similarity service (createAppServer({ similarity })).
// Screenshots go to ./qa/hidden-word.
// Usage: node scripts/qa-hidden-word.mjs
process.env.ADMIN_KEY = 'qa-admin-key';

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const QA_DIR = path.join(__dirname, '..', 'qa', 'hidden-word');
fs.mkdirSync(QA_DIR, { recursive: true });

const PORT = 3104;
const URL = `http://127.0.0.1:${PORT}`;
const CHROME = '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome';
const NAMES = ['Ana', 'Ben', 'Cid', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];

// Scripted scorer: clues in SCORES return fixed percentages; everything else 40%.
const SCORES = { pebble: 88.4, foam: 96.2, coral: 62.0, breeze: 94.9 };
const scriptedSimilarity = {
  async prepare() {},
  async score(target, clue) {
    const s = SCORES[String(clue).toLowerCase()] ?? 40;
    return { score: s, mode: 'embeddings', model: 'qa-scripted' };
  },
  async closest() {
    return { word: 'shore', score: 84.2, mode: 'embeddings' };
  },
  describe() {
    return { mode: 'embeddings', provider: 'QA', model: 'qa-scripted', label: 'Scripted QA scorer' };
  },
};

const errors = [];
const log = (...a) => console.log('[qa-hw]', ...a);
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
  const srv = createAppServer({ port: PORT, quiet: true, store, similarity: scriptedSimilarity });
  await new Promise((resolve) => srv.httpServer.listen(PORT, '127.0.0.1', resolve));
  const browser = await chromium.launch({
    executablePath: CHROME,
    headless: true,
    args: ['--autoplay-policy=no-user-gesture-required', '--mute-audio'],
  });
  const shot = async (page, name, opts = {}) => {
    await page.screenshot({ path: path.join(QA_DIR, name + '.png'), ...opts });
  };
  let host = null;
  let tv = null;
  let pages = [];

  async function dismissAlerts(page) {
    for (let i = 0; i < 8; i++) {
      const has = await page.evaluate(() => !!document.querySelector('.hw-alert-layer'));
      if (!has) return;
      await page.locator('.hw-alert-hint').click({ force: true }).catch(() => {});
      await sleep(140);
    }
  }

  async function dismissAllAlerts(pages) {
    for (const p of pages) await dismissAlerts(p);
  }

  async function skipTvReveals() {
    for (let i = 0; i < 400; i++) {
      const state = await tv.evaluate(() => {
        if (document.querySelector('.hw-tv-result')) return 'result';
        const r = document.querySelector('.hw-tv-reveal');
        if (!r) return 'none';
        if (r.classList.contains('show')) return 'show';
        return 'none';
      });
      if (state === 'result') return 'result';
      if (state === 'show') {
        await tv.mouse.click(960, 540);
        await sleep(90);
        continue;
      }
      const dash = await tv.evaluate(() => !!document.querySelector('.hw-tv-dash'));
      if (dash) return 'none';
      await sleep(100);
    }
    throw new Error('TV reveals did not settle');
  }

  async function hostWaitText(re, label, timeout = 8000) {
    await waitFor(
      async () => re.test(await host.evaluate(() => document.body.innerText)),
      timeout,
      label || String(re),
    );
  }

  async function findSetterPage(pages) {
    let idx = -1;
    await waitFor(
      async () => {
        const flags = [];
        for (const p of pages) {
          flags.push(await p.evaluate(() => !!document.querySelector('.hw-pick')));
        }
        idx = flags.findIndex(Boolean);
        return flags.filter(Boolean).length === 1;
      },
      9000,
      'exactly one setter phone shows the envelope picker',
    );
    return idx;
  }

  async function playPick(setterPage, wordIndex = 0) {
    await dismissAlerts(setterPage);
    await setterPage.waitForSelector('.hw-word-card', { timeout: 8000 });
    await setterPage.locator('.hw-word-card').nth(wordIndex).click();
    await setterPage.waitForSelector('#hw-pick-confirm:not([disabled])', { timeout: 5000 });
    await setterPage.click('#hw-pick-confirm');
  }

  async function submitClue(setterPage, word) {
    await setterPage.waitForSelector('#hw-clue-input', { timeout: 8000 });
    await setterPage.fill('#hw-clue-input', word);
    await setterPage.click('#hw-clue-send');
  }

  async function lockGuess(page, words) {
    await dismissAlerts(page);
    await page.waitForSelector('#hw-guess-form', { timeout: 8000 });
    const inputs = words.filter((_, i) => i === 0 || i === 1);
    await page.fill('#hw-guess-1', inputs[0] ?? '');
    if (inputs.length > 1) await page.waitForSelector('#hw-guess-2', { timeout: 5000 });
    if (inputs.length > 1) await page.fill('#hw-guess-2', inputs[1]);
    await page.click('#hw-guess-send');
  }

  try {
    // ---------------- Landing shelf shows Hidden Word ----------------
    const landCtx = await browser.newContext({ viewport: { width: 1280, height: 900 } });
    const landing = await landCtx.newPage();
    attach(landing, 'landing');
    await landing.goto(`${URL}/`);
    await waitFor(
      async () => (await landing.locator('.shelf-card h3').allTextContents()).some((t) => t.includes('Hidden Word')),
      9000,
      'Hidden Word shelf card',
    );
    const shelf = await landing.locator('.shelf-card h3').allTextContents();
    log('shelf:', shelf.join(' | '));
    if (!shelf.some((t) => t.includes('Hidden Word'))) throw new Error('Landing shelf missing Hidden Word');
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
    await admin.fill('#key-label', 'Hidden Word QA');
    await admin.click('#keys-form button[type=submit]');
    await admin.waitForSelector('.key-row .key-id');
    const keyId = (await admin.locator('.key-row .key-id').first().textContent()).trim();

    // ---------------- Host creates the game-night session ----------------
    const hostCtx = await browser.newContext({ viewport: { width: 1280, height: 940 } });
    host = await hostCtx.newPage();
    attach(host, 'host');
    await host.goto(`${URL}/host`);
    await host.waitForSelector('#f-key');
    await host.fill('#f-key', keyId);
    await host.fill('#f-host', 'Game Master');
    await host.fill('#f-session', 'Hidden Word Night');
    await host.fill('#f-points', '20');
    await host.click('#create-btn');
    await host.waitForSelector('.dash-wrap', { timeout: 10000 });
    await host.waitForSelector('.join-code');
    const code = (await host.locator('.join-code').textContent()).trim();
    log('session code', code);

    // ---------------- TV connects ----------------
    const tvCtx = await browser.newContext({ viewport: { width: 1920, height: 1080 } });
    tv = await tvCtx.newPage();
    attach(tv, 'tv');
    await tv.goto(`${URL}/tv`);
    await tv.fill('#tv-code-input', code);
    await tv.click('#tv-code-form button[type=submit]');
    await tv.waitForSelector('.tw-root', { timeout: 10000 });

    // ---------------- 8 phones join ----------------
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
      await page.click('#join-btn');
      await page.waitForSelector('.waiting-room', { timeout: 9000 });
      pages.push(page);
    }
    await waitFor(async () => (await host.locator('.member-row').count()) === 8, 8000, 'host 8 members');
    await waitFor(async () => (await tv.locator('.ltv-player').count()) === 8, 8000, 'tv 8 members');
    const pcValue = await waitingPoints(pages[0]);
    if (pcValue !== '20') throw new Error('Expected starting phone points 20, got ' + pcValue);
    await sleep(400);
    await shot(host, '01-host-lobby');
    await shot(tv, '02-tv-lobby-waiting');

    // ---------------- Host picks Hidden Word (3 turns) ----------------
    await host.waitForSelector('#game-select');
    await host.selectOption('#game-select', 'hidden-word');
    await host.waitForSelector('[data-opt="turns"]', { timeout: 6000 });
    await host.selectOption('[data-opt="turns"]', '3');
    await sleep(250);
    await host.selectOption('[data-opt="threshold"]', '95');
    await sleep(250);
    await host.selectOption('[data-opt="clueSeconds"]', '45');
    await sleep(250);
    await host.selectOption('[data-opt="guessSeconds"]', '30');
    await sleep(300);
    await shot(host, '03-host-setup-hidden-word');
    await waitFor(async () => !(await host.locator('#start-game-btn').isDisabled()), 5000, 'start enabled');
    await host.click('#start-game-btn');

    // ---------------- The Draw ----------------
    await host.waitForSelector('#begin-btn', { timeout: 9000 });
    await tv.waitForSelector('.hw-tv-deal', { timeout: 10000 });
    for (const p of pages) await p.waitForSelector('.hw-deal', { timeout: 10000 });
    await sleep(350);
    await shot(host, '04-host-deal');
    await shot(tv, '05-tv-deal-empty');
    await shot(pages[0], '06-phone-deal-back');
    for (const p of pages) {
      await p.click('#hw-draw-btn');
      await p.waitForSelector('.hw-draw-reveal', { timeout: 6000 });
    }
    await waitFor(async () => (await tv.locator('.hw-dt-card.drawn').count()) === 8, 6000, 'tv 8 drawn');
    await waitFor(async () => !(await host.locator('#begin-btn').isDisabled()), 7000, 'begin enabled');
    await sleep(350);
    await shot(pages[0], '07-phone-deal-revealed');
    await shot(tv, '08-tv-deal-all');
    await host.click('#begin-btn');

    // ---------------- TURN 1 · PICK ----------------
    await tv.waitForSelector('.hw-tv-reveal.show', { timeout: 8000 });
    await sleep(350);
    await shot(tv, '09-tv-reveal-turn1');
    await skipTvReveals();
    await tv.waitForSelector('.hw-tv-dash.step-pick, .hw-tv-panel.step-pick', { timeout: 9000 }).catch(() => {});
    await tv.waitForSelector('.hw-tv-dash', { timeout: 9000 });
    let setterIdx = await findSetterPage(pages);
    let setterPage = pages[setterIdx];
    const guesserPages = () => pages.filter((_, i) => i !== setterIdx);
    await hostWaitText(/PICK HIDDEN WORD/i, 'host pick label');
    await sleep(400);
    await tv.evaluate(() => document.querySelector('.hw-alert-layer')?.remove());
    await shot(tv, '10-tv-dash-pick');
    await shot(host, '11-host-playing-pick');
    await shot(setterPage, '12-phone-pick-setter');
    await shot(guesserPages()[0], '13-phone-pick-guesser');

    await playPick(setterPage, 1);
    // ---------------- TURN 1 · CLUE ----------------
    await hostWaitText(/GIVE CLUES/i, 'host clue label');
    await setterPage.waitForSelector('.hw-secret-word', { timeout: 8000 });
    await dismissAlerts(setterPage);
    await sleep(300);
    await shot(setterPage, '14-phone-clue-setter-empty');
    await shot(guesserPages()[0], '15-phone-clue-guesser-waiting');
    await skipTvReveals();
    await tv.waitForSelector('.hw-tv-dash', { timeout: 8000 });
    await waitFor(async () => (await tv.locator('.hw-tv-panel.step-clue').count()) > 0, 6000, 'tv clue panel');
    await sleep(350);
    await shot(tv, '16-tv-dash-clue-empty');

    // Clue 1: pebble → 88.4% (close, below 95%).
    await submitClue(setterPage, 'pebble');
    await setterPage.waitForSelector('.hw-score-fb', { timeout: 8000 });
    await waitFor(async () => (await setterPage.locator('.hw-score-fb b').textContent()).includes('88.4'), 6000, 'setter score feedback 88.4');
    await waitFor(async () => (await guesserPages()[0].locator('.hw-clue').count()) >= 1, 6000, 'guesser clue list');
    // TV reveal card for the scored clue
    await sleep(400);
    await shot(tv, '17-tv-reveal-clue-88');
    await skipTvReveals();
    await tv.waitForSelector('.hw-tv-dash', { timeout: 8000 });
    await waitFor(async () => (await tv.locator('.hw-gauge-val').textContent()).includes('88.4'), 6000, 'tv gauge 88.4');
    await sleep(400);
    await shot(tv, '18-tv-dash-clue-running');
    await shot(setterPage, '19-phone-clue-setter-scored');
    await shot(guesserPages()[0], '20-phone-clue-guesser-scored');
    // 1366 TV + 320 phone checks
    await tv.setViewportSize({ width: 1366, height: 768 });
    await sleep(450);
    await shot(tv, '21-tv-dash-clue-1366');
    const tvFits = await tv.evaluate(() => {
      const d = document.querySelector('.hw-tv-dash');
      return d ? d.scrollHeight <= d.clientHeight + 4 && d.scrollWidth <= d.clientWidth + 4 : false;
    });
    if (!tvFits) log('WARN: TV dashboard overflows at 1366x768');
    await tv.setViewportSize({ width: 1920, height: 1080 });
    await setterPage.setViewportSize({ width: 320, height: 640 });
    await sleep(450);
    await shot(setterPage, '22-phone-clue-setter-320');
    const phoneFits = await setterPage.evaluate(() => document.documentElement.scrollWidth <= window.innerWidth + 1);
    if (!phoneFits) throw new Error('Phone layout scrolls horizontally at 320px');
    await setterPage.setViewportSize({ width: 390, height: 844 });
    await sleep(250);

    // Clue 2: foam → 96.2% → threshold reached, guessing opens.
    await submitClue(setterPage, 'foam');
    await hostWaitText(/GUESS THE WORD/i, 'host guess label');
    for (const p of pages) await p.waitForSelector('.hw-guess-form, .hw-wait-panel', { timeout: 9000 });
    await tv.waitForSelector('.hw-tv-reveal.show', { timeout: 8000 });
    await sleep(400);
    await shot(tv, '23-tv-reveal-clue-threshold');
    await skipTvReveals();
    await tv.waitForSelector('.hw-tv-dash', { timeout: 8000 });
    await waitFor(async () => (await tv.locator('.hw-tv-panel.step-guess').count()) > 0, 6000, 'tv guess panel');
    await sleep(350);
    await shot(tv, '24-tv-dash-guess');
    await shot(host, '25-host-playing-guess');
    await shot(setterPage, '26-phone-guess-setter-wait');
    await shot(guesserPages()[0], '27-phone-guess-form');

    // ---------------- TURN 1 · GUESS ----------------
    const hidden = (await setterPage.locator('.hw-secret-word').first().textContent()).trim();
    log('hidden word:', hidden);
    if (!hidden) throw new Error('Setter phone did not show the hidden word');
    const buyer = guesserPages()[1];
    const winner = guesserPages()[0];
    await dismissAlerts(buyer);
    await buyer.waitForSelector('#hw-buy-extra', { timeout: 8000 });
    await buyer.click('#hw-buy-extra');
    await buyer.waitForSelector('#hw-guess-2', { timeout: 6000 });
    await sleep(250);
    await shot(buyer, '28-phone-guess-extra-slot');
    // Another guesser who locks in early must not leak their word to the table.
    await lockGuess(winner, [hidden]);
    await winner.waitForSelector('.hw-panel.locked', { timeout: 7000 });
    await lockGuess(buyer, ['nope', hidden]);
    await buyer.waitForSelector('.hw-panel.locked', { timeout: 7000 });
    // Remaining guessers submit 'nope'; the last one resolves the turn.
    const rest = guesserPages().slice(2);
    for (const p of rest) {
      await lockGuess(p, ['nope']);
      await p.waitForSelector('.hw-panel.locked, .hw-result-step', { timeout: 8000 });
    }
    await host.waitForSelector('#start-round-btn', { timeout: 9000 });
    // Phones show the reveal + result step (dismiss the reveal alert first).
    await dismissAllAlerts(pages);
    for (const p of pages) await p.waitForSelector('.hw-result-step', { timeout: 9000 });
    // TV reveal card
    await tv.waitForSelector('.hw-tv-reveal.show', { timeout: 9000 });
    await sleep(450);
    await shot(tv, '29-tv-reveal-turn-result');
    await sleep(250);
    await shot(setterPage, '30-phone-result-setter');
    await shot(winner, '31-phone-result-winner');
    const resultText = await winner.locator('.hw-result-step').innerText();
    if (!resultText.includes('Correct!')) throw new Error('Winner phone result missing Correct!: ' + resultText);
    await skipTvReveals();
    await tv.waitForSelector('.hw-tv-dash', { timeout: 8000 });
    await waitFor(async () => (await tv.locator('.hw-tv-panel.step-result').count()) > 0, 6000, 'tv result panel');
    await sleep(350);
    await shot(tv, '32-tv-dash-result-waiting-host');
    await shot(host, '33-host-result-waiting');

    // ---------------- TURN 2 · host force-resolves all 3 failed stages ----------------
    await host.click('#start-round-btn');
    await hostWaitText(/PICK HIDDEN WORD/i, 'turn 2 pick');
    for (const p of pages) await p.waitForSelector('.hw-pick, .hw-wait-panel', { timeout: 9000 });
    setterIdx = await findSetterPage(pages);
    setterPage = pages[setterIdx];
    await dismissAllAlerts(pages);
    // pick → clue → guess → stage 2 clue → guess → stage 3 clue → guess → result
    const expectSeq = [/GIVE CLUES/i, /GUESS THE WORD/i, /GIVE CLUES/i, /GUESS THE WORD/i, /GIVE CLUES/i, /GUESS THE WORD/i];
    for (let i = 0; i < expectSeq.length; i++) {
      await host.waitForSelector('#end-round-btn', { timeout: 6000 });
      await sleep(140);
      await host.click('#end-round-btn');
      await hostWaitText(expectSeq[i], 'turn 2 force step ' + (i + 1));
    }
    await host.waitForSelector('#end-round-btn', { timeout: 6000 });
    await sleep(140);
    await host.click('#end-round-btn'); // final guess → result (setter banks +6)
    await host.waitForSelector('#start-round-btn', { timeout: 9000 });
    await skipTvReveals();
    await tv.waitForSelector('.hw-tv-dash', { timeout: 8000 });
    await waitFor(async () => (await tv.locator('.hw-tv-panel.step-result').count()) > 0, 6000, 'tv turn 2 result panel');
    await sleep(350);
    await shot(tv, '34-tv-dash-turn2-result');
    await shot(host, '35-host-turn2-result');

    // ---------------- TURN 3 (final) · played through phone UI ----------------
    await host.click('#start-round-btn');
    await hostWaitText(/PICK HIDDEN WORD/i, 'turn 3 pick');
    for (const p of pages) await p.waitForSelector('.hw-pick, .hw-wait-panel', { timeout: 9000 });
    setterIdx = await findSetterPage(pages);
    setterPage = pages[setterIdx];
    await skipTvReveals();
    await dismissAllAlerts(pages);
    await playPick(setterPage, 0);
    await hostWaitText(/GIVE CLUES/i, 'turn 3 clue');
    await setterPage.waitForSelector('.hw-secret-word', { timeout: 8000 });
    await submitClue(setterPage, 'coral'); // 62% → below threshold
    await hostWaitText(/GIVE CLUES/i, 'turn 3 clue stays open');
    await waitFor(
      async () => /62(\.0)?%/.test(await setterPage.locator('.hw-score-fb b').textContent()),
      6000,
      'turn 3 clue scored',
    );
    // Host forces the clue stage to end → auto-revealed closest word → guessing opens.
    await host.click('#end-round-btn');
    await hostWaitText(/GUESS THE WORD/i, 'turn 3 guess');
    for (const p of pages) await p.waitForSelector('.hw-guess-form, .hw-wait-panel', { timeout: 9000 });
    const hidden3 = (await setterPage.locator('.hw-secret-word').first().textContent()).trim();
    const g3 = pages.filter((_, i) => i !== setterIdx);
    await lockGuess(g3[0], [hidden3]);
    await g3[0].waitForSelector('.hw-panel.locked', { timeout: 7000 });
    for (const p of g3.slice(1)) {
      await lockGuess(p, ['nope']);
      await p.waitForSelector('.hw-panel.locked, .hw-ended, .hw-result-step', { timeout: 8000 }).catch(() => {});
    }
    // Final turn → game ends immediately and settles.
    await host.waitForSelector('#finish-game-btn', { timeout: 9000 });
    await skipTvReveals();
    await tv.waitForSelector('.hw-tv-result', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.hw-ended', { timeout: 9000 });
    await sleep(600);
    await shot(tv, '36-tv-final-result');
    await shot(host, '37-host-game-ended');
    await shot(pages[0], '38-phone-game-ended', { fullPage: true });

    // Cross-check the settled game-night scores against authoritative state.
    const room = [...srv.liveRooms.values()].find((r) => r.sessionId);
    const res = room.gameState.result;
    log('result scores:', res.players.map((p) => `${p.name}:${p.score}(${p.points})`).join(' '));
    const winnerName = res.winnerName;
    const tvTxt = await tv.locator('.hw-tv-result').innerText();
    if (!tvTxt.includes(winnerName)) throw new Error('TV final screen missing winner ' + winnerName);
    const firstId = Object.values(room.gameState.players).find((p) => p.name === 'Ana').id;
    const expectedAna = 20 + res.points[firstId];
    const anaSt = await pages[0].evaluate(() => document.body.innerText);
    if (!/final standings|final ranking|on the TV/i.test(anaSt)) throw new Error('Phone end screen missing final standings');
    log('Ana delta', res.points[firstId], '→ expected tonight total', expectedAna);

    // ---------------- Back to the waiting room ----------------
    await host.click('#finish-game-btn');
    await host.waitForSelector('#start-game-btn', { timeout: 9000 });
    await tv.waitForSelector('.tw-root', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.waiting-room', { timeout: 9000 });
    await sleep(500);
    const anaPts = await waitingPoints(pages[0]);
    if (Number(anaPts) !== expectedAna) throw new Error(`Waiting room showed ${anaPts}, expected ${expectedAna}`);
    const hostText = await host.locator('.dash-wrap').innerText();
    if (!hostText.includes('Hidden Word — ')) throw new Error('Host history missing Hidden Word result label');
    await shot(host, '39-host-waiting-after-game');
    await shot(tv, '40-tv-waiting-after-game');
    await shot(pages[0], '41-phone-waiting-after-game');

    // ---------------- Host ends the game night → final ranking reveal ----------------
    await host.click('#end-session-btn');
    await host.waitForSelector('.final-wrap', { timeout: 9000 });
    await tv.waitForSelector('.tv-final', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('.final-screen', { timeout: 9000 });
    await sleep(900);
    await shot(host, '42-host-final-ranking', { fullPage: true });
    await shot(tv, '43-tv-final-standings');
    await shot(pages[0], '44-phone-final-ranking');

    // ---------------- Close session → everyone released ----------------
    await host.click('#close-session-btn');
    await host.waitForSelector('#f-key', { timeout: 9000 });
    await tv.waitForSelector('#tv-code-input', { timeout: 9000 });
    for (const p of pages) await p.waitForSelector('#name-input', { timeout: 9000 });

    log('DONE. errors:', errors.length);
    if (errors.length) for (const e of errors) console.log('  ', e);
  } finally {
    await browser.close();
    await srv.close();
  }
  if (errors.length) process.exitCode = 1;
}

main().catch((err) => {
  console.error('[qa-hw] FAILED:', err);
  for (const e of errors) console.error('  ', e);
  process.exit(1);
});
