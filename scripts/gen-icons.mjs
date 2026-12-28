// Free 100% local production asset generator for Whisoo ("The Dual-OO Stage").
// Renders crisp PNG favicons, Apple Touch icon, PWA icons (incl. full-bleed maskable),
// favicon.ico, and 1200x630 Open Graph social card directly from master SVGs via Playwright.
//
// Usage: npm run icons
// Optional proof sheet: node scripts/gen-icons.mjs --proof /path/to/proof.png

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(__dirname, '..');
const ICONS_DIR = path.join(ROOT, 'public', 'icons');
const BRAND_DIR = path.join(ROOT, 'public', 'brand');
const PUBLIC_DIR = path.join(ROOT, 'public');

const STUDIO_FONTS_LINK = `<link rel="stylesheet" href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wdth,wght@12..96,75..100,700..800&family=IBM+Plex+Mono:wght@500;600;700&family=Newsreader:ital,opsz,wght@0,6..72,400..500;1,6..72,400..500&family=Onest:wght@400;500;600;700&display=swap">`;

const CHROME_CANDIDATES = [
  process.env.CHROME_PATH,
  '/Applications/Google Chrome.app/Contents/MacOS/Google Chrome',
  '/Applications/Chromium.app/Contents/MacOS/Chromium',
  '/usr/bin/chromium',
  '/usr/bin/chromium-browser',
  '/usr/bin/google-chrome',
].filter(Boolean);

function findChrome() {
  for (const p of CHROME_CANDIDATES) {
    if (fs.existsSync(p)) return p;
  }
  return undefined;
}

// Wrap one or more PNG buffers in a standard single/multi-image .ico container
function encodeIcoFromPngs(entries) {
  const count = entries.length;
  const header = Buffer.alloc(6);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type: ICO
  header.writeUInt16LE(count, 4);

  const dir = Buffer.alloc(16 * count);
  let offset = 6 + 16 * count;
  entries.forEach((e, i) => {
    const base = i * 16;
    dir[base] = e.size >= 256 ? 0 : e.size;
    dir[base + 1] = e.size >= 256 ? 0 : e.size;
    dir[base + 2] = 0;
    dir[base + 3] = 0;
    dir.writeUInt16LE(1, base + 4); // planes
    dir.writeUInt16LE(32, base + 6); // bpp
    dir.writeUInt32LE(e.png.length, base + 8);
    dir.writeUInt32LE(offset, base + 12);
    offset += e.png.length;
  });

  return Buffer.concat([header, dir, ...entries.map((e) => e.png)]);
}

function readSvg(relPath) {
  return fs.readFileSync(path.join(ICONS_DIR, relPath), 'utf8').trim();
}

function iconPageHtml({ size, scalePct = 82, radiusPct = 0, bg = '#0C0B0A', markSvg }) {
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: ${size}px; height: ${size}px; background: transparent; overflow: hidden; }
    .tile {
      width: ${size}px; height: ${size}px;
      background: ${bg};
      border-radius: ${radiusPct}%;
      display: flex; align-items: center; justify-content: center;
    }
    .tile svg { width: ${scalePct}%; height: auto; display: block; }
  </style></head><body><div class="tile">${markSvg}</div></body></html>`;
}

function ogCardHtml(markSvg, gameSvgs) {
  const iconsRow = gameSvgs
    .map(
      (g) => `<div class="g-chip">${g.svg}</div>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8">${STUDIO_FONTS_LINK}<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body {
      width: 1200px; height: 630px;
      background: #0C0B0A;
      color: #F4EFE4;
      font-family: 'Onest', -apple-system, BlinkMacSystemFont, "Helvetica Neue", Arial, sans-serif;
      overflow: hidden;
    }
    .card {
      position: relative;
      width: 1200px; height: 630px;
      padding: 58px 72px 52px;
      display: flex; flex-direction: column; justify-content: space-between;
      background:
        radial-gradient(640px 420px at 88% 18%, rgba(230, 168, 58, 0.14), transparent 72%),
        radial-gradient(520px 360px at 14% 92%, rgba(224, 60, 49, 0.08), transparent 70%),
        #0C0B0A;
      border: 1px solid rgba(244, 239, 228, 0.12);
    }
    .top {
      display: flex; align-items: center; justify-content: space-between;
    }
    .brand {
      display: flex; align-items: center; gap: 18px;
    }
    .brand svg { width: 68px; height: auto; }
    .word {
      font-family: 'Bricolage Grotesque', -apple-system, sans-serif;
      font-size: 40px; font-weight: 800; letter-spacing: 0.03em; color: #F4EFE4;
    }
    .pill {
      display: inline-flex; align-items: center; gap: 10px;
      padding: 10px 18px; border-radius: 4px;
      border: 1px solid rgba(244, 239, 228, 0.18);
      background: #161412;
      font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 16px; font-weight: 700; letter-spacing: 0.12em; color: #F4EFE4;
    }
    .dot { width: 10px; height: 10px; border-radius: 999px; background: #E03C31; }
    .mid { max-width: 980px; }
    h1 {
      font-family: 'Bricolage Grotesque', -apple-system, sans-serif;
      font-size: 74px; line-height: 0.98; font-weight: 800; letter-spacing: -0.028em;
      color: #F4EFE4; margin-bottom: 18px;
    }
    h1 span { color: #E6A83A; }
    .quote {
      font-family: 'Newsreader', Georgia, serif;
      font-style: italic; font-size: 30px; line-height: 1.3; color: #F4EFE4; margin-bottom: 10px;
    }
    p {
      font-size: 24px; line-height: 1.38; color: #9B9286; max-width: 840px;
    }
    .bottom {
      display: flex; align-items: center; justify-content: space-between;
      padding-top: 26px; border-top: 1px solid rgba(244, 239, 228, 0.14);
    }
    .games { display: flex; align-items: center; gap: 14px; }
    .g-chip {
      width: 56px; height: 56px; border-radius: 8px;
      background: #161412; border: 1px solid rgba(244, 239, 228, 0.14);
      display: flex; align-items: center; justify-content: center;
    }
    .g-chip svg { width: 38px; height: 38px; }
    .url {
      font-family: 'IBM Plex Mono', ui-monospace, SFMono-Regular, Menlo, monospace;
      font-size: 22px; font-weight: 700; color: #E6A83A; letter-spacing: 0.04em;
    }
  </style></head><body>
    <div class="card">
      <div class="top">
        <div class="brand">${markSvg}<span class="word">WHISOO</span></div>
        <div class="pill"><span class="dot"></span>ON AIR · TV + PHONES</div>
      </div>
      <div class="mid">
        <h1>Turn any TV into a <span>live game show.</span></h1>
        <div class="quote">One table. Every mind in the room.</div>
        <p>Friends scan a QR code and scheme secretly from their phones — zero app installs.</p>
      </div>
      <div class="bottom">
        <div class="games">${iconsRow}</div>
        <div class="url">whisoo.com</div>
      </div>
    </div>
  </body></html>`;
}

function socialSquareHtml(markSvg, gameSvgs) {
  const iconsRow = gameSvgs.map((g) => `<div class="g-chip">${g.svg}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8">${STUDIO_FONTS_LINK}<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 1080px; height: 1080px; background: #0C0B0A; color: #F4EFE4; font-family: 'Onest', sans-serif; overflow: hidden; }
    .wrap {
      width: 1080px; height: 1080px; padding: 78px;
      display: flex; flex-direction: column; justify-content: space-between;
      background: radial-gradient(680px 540px at 85% 15%, rgba(230,168,58,0.16), transparent 72%), #0C0B0A;
      border: 1px solid rgba(244,239,228,0.14);
    }
    .top { display: flex; justify-content: space-between; align-items: center; }
    .brand { display: flex; align-items: center; gap: 18px; }
    .brand svg { width: 72px; height: auto; }
    .brand span { font-family: 'Bricolage Grotesque', sans-serif; font-weight: 800; font-size: 40px; letter-spacing: 0.03em; }
    .tag { font-family: 'IBM Plex Mono', monospace; font-size: 18px; font-weight: 700; color: #E6A83A; letter-spacing: 0.12em; }
    h1 { font-family: 'Bricolage Grotesque', sans-serif; font-weight: 800; font-size: 98px; line-height: 0.96; letter-spacing: -0.03em; margin-bottom: 28px; }
    h1 span { color: #E6A83A; }
    .quote { font-family: 'Newsreader', Georgia, serif; font-style: italic; font-size: 42px; line-height: 1.25; color: #F4EFE4; margin-bottom: 18px; }
    .sub { font-size: 28px; line-height: 1.45; color: #9B9286; max-width: 780px; }
    .bottom { display: flex; justify-content: space-between; align-items: center; padding-top: 34px; border-top: 1px solid rgba(244,239,228,0.16); }
    .games { display: flex; gap: 14px; }
    .g-chip { width: 68px; height: 68px; border-radius: 10px; background: #161412; border: 1px solid rgba(244,239,228,0.14); display: flex; align-items: center; justify-content: center; }
    .g-chip svg { width: 44px; height: 44px; }
    .url { font-family: 'IBM Plex Mono', monospace; font-size: 24px; font-weight: 700; color: #E6A83A; }
  </style></head><body>
    <div class="wrap">
      <div class="top">
        <div class="brand">${markSvg}<span>WHISOO</span></div>
        <div class="tag">● ON AIR</div>
      </div>
      <div>
        <h1>Turn any TV into a <span>live game show.</span></h1>
        <div class="quote">One table. Every mind in the room.</div>
        <div class="sub">Strategic mind-games on the big screen. Secret hands on every phone. Zero app downloads.</div>
      </div>
      <div class="bottom">
        <div class="games">${iconsRow}</div>
        <div class="url">whisoo.com</div>
      </div>
    </div>
  </body></html>`;
}

function socialStoryHtml(markSvg, gameSvgs) {
  const iconsGrid = gameSvgs
    .map((g) => `<div class="g-chip">${g.svg}<span>${g.label}</span></div>`)
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8">${STUDIO_FONTS_LINK}<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 1080px; height: 1920px; background: #0C0B0A; color: #F4EFE4; font-family: 'Onest', sans-serif; overflow: hidden; }
    .wrap {
      width: 1080px; height: 1920px; padding: 120px 84px 110px;
      display: flex; flex-direction: column; justify-content: space-between;
      background: radial-gradient(840px 640px at 50% 18%, rgba(230,168,58,0.16), transparent 70%), #0C0B0A;
    }
    .top { display: flex; justify-content: space-between; align-items: center; }
    .brand { display: flex; align-items: center; gap: 20px; }
    .brand svg { width: 84px; height: auto; }
    .brand span { font-family: 'Bricolage Grotesque', sans-serif; font-weight: 800; font-size: 46px; letter-spacing: 0.03em; }
    .pill { font-family: 'IBM Plex Mono', monospace; font-size: 20px; font-weight: 700; padding: 12px 20px; border-radius: 6px; background: #161412; border: 1px solid rgba(244,239,228,0.18); color: #E6A83A; letter-spacing: 0.12em; }
    h1 { font-family: 'Bricolage Grotesque', sans-serif; font-weight: 800; font-size: 112px; line-height: 0.95; letter-spacing: -0.03em; margin-bottom: 34px; }
    h1 span { color: #E6A83A; }
    .quote { font-family: 'Newsreader', Georgia, serif; font-style: italic; font-size: 48px; line-height: 1.25; color: #F4EFE4; margin-bottom: 24px; }
    .sub { font-size: 32px; line-height: 1.45; color: #9B9286; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 18px; }
    .g-chip { background: #161412; border: 1px solid rgba(244,239,228,0.14); border-radius: 14px; padding: 26px 12px 20px; display: flex; flex-direction: column; align-items: center; gap: 14px; }
    .g-chip svg { width: 68px; height: 68px; }
    .g-chip span { font-family: 'IBM Plex Mono', monospace; font-size: 13px; color: #9B9286; letter-spacing: 0.06em; text-align: center; }
    .cta { background: #E6A83A; color: #0C0B0A; border-radius: 12px; padding: 30px; text-align: center; font-family: 'Bricolage Grotesque', sans-serif; font-weight: 800; font-size: 38px; letter-spacing: -0.01em; }
  </style></head><body>
    <div class="wrap">
      <div class="top">
        <div class="brand">${markSvg}<span>WHISOO</span></div>
        <div class="pill">● LIVE STUDIO</div>
      </div>
      <div>
        <h1>Turn any TV into a <span>live game show.</span></h1>
        <div class="quote">One table. Every mind in the room.</div>
        <div class="sub">Scan the QR on the TV. Keep your secrets on your phone. Try your first game night free.</div>
      </div>
      <div class="grid">${iconsGrid}</div>
      <div class="cta">Try 1 Night Free → whisoo.com</div>
    </div>
  </body></html>`;
}

function socialBannerHtml(markSvg, gameSvgs) {
  const iconsRow = gameSvgs.map((g) => `<div class="g-chip">${g.svg}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8">${STUDIO_FONTS_LINK}<style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    html, body { width: 1500px; height: 500px; background: #0C0B0A; color: #F4EFE4; font-family: 'Onest', sans-serif; overflow: hidden; }
    .wrap {
      width: 1500px; height: 500px; padding: 64px 86px;
      display: flex; align-items: center; justify-content: space-between; gap: 48px;
      background: radial-gradient(720px 420px at 85% 50%, rgba(230,168,58,0.16), transparent 72%), #0C0B0A;
      border: 1px solid rgba(244,239,228,0.12);
    }
    .left { max-width: 780px; }
    .brand { display: flex; align-items: center; gap: 20px; margin-bottom: 24px; }
    .brand svg { width: 78px; height: auto; }
    .brand span { font-family: 'Bricolage Grotesque', sans-serif; font-weight: 800; font-size: 46px; letter-spacing: 0.03em; }
    .quote { font-family: 'Newsreader', Georgia, serif; font-style: italic; font-size: 42px; line-height: 1.2; color: #F4EFE4; margin-bottom: 14px; }
    .sub { font-family: 'IBM Plex Mono', monospace; font-size: 18px; letter-spacing: 0.1em; color: #E6A83A; text-transform: uppercase; }
    .right { display: grid; grid-template-columns: repeat(4, 1fr); gap: 14px; }
    .g-chip { width: 84px; height: 84px; border-radius: 12px; background: #161412; border: 1px solid rgba(244,239,228,0.14); display: flex; align-items: center; justify-content: center; }
    .g-chip svg { width: 52px; height: 52px; }
  </style></head><body>
    <div class="wrap">
      <div class="left">
        <div class="brand">${markSvg}<span>WHISOO</span></div>
        <div class="quote">One table. Every mind in the room.</div>
        <div class="sub">LIVE TV + PHONE MIND-GAMES · WHISOO.COM</div>
      </div>
      <div class="right">${iconsRow}</div>
    </div>
  </body></html>`;
}

function proofSheetHtml({ whisooSvg, markSvg, monoSvg, gameSvgs, seatSvgs }) {
  const gameGrid = gameSvgs
    .map(
      (g) => `<div class="cell"><div class="ico">${g.svg}</div><div class="lbl">${g.label}</div></div>`,
    )
    .join('');
  const seatGrid = seatSvgs
    .map(
      (s) => `<div class="cell"><div class="ico seat">${s.svg}</div><div class="lbl">${s.label}</div></div>`,
    )
    .join('');
  return `<!doctype html><html><head><meta charset="utf-8"><style>
    * { box-sizing: border-box; margin: 0; padding: 0; }
    body {
      width: 1280px; background: #0C0B0A; color: #F4EFE4; padding: 40px 48px;
      font-family: ui-monospace, SFMono-Regular, Menlo, monospace;
    }
    h2 { font-size: 13px; letter-spacing: 0.14em; color: #9B9286; margin: 26px 0 14px; text-transform: uppercase; }
    h2:first-child { margin-top: 0; }
    .row { display: flex; gap: 20px; align-items: center; flex-wrap: wrap; }
    .box {
      background: #161412; border: 1px solid rgba(244,239,228,0.14); border-radius: 10px;
      padding: 18px 22px; display: flex; flex-direction: column; align-items: center; gap: 10px;
    }
    .box.light { background: #F4EFE4; color: #0C0B0A; }
    .box .lbl { font-size: 11px; color: #9B9286; }
    .box.light .lbl { color: #5C544B; }
    .mono-dark { color: #F4EFE4; }
    .mono-light { color: #0C0B0A; }
    .grid { display: grid; grid-template-columns: repeat(4, 1fr); gap: 16px; }
    .cell {
      background: #161412; border: 1px solid rgba(244,239,228,0.12); border-radius: 10px;
      padding: 20px 14px 14px; display: flex; flex-direction: column; align-items: center; gap: 12px;
    }
    .ico svg { width: 64px; height: 64px; display: block; }
    .ico.seat svg { width: 52px; height: 52px; display: block; }
    .cell .lbl { font-size: 11px; letter-spacing: 0.08em; color: #9B9286; }
    .blur { filter: blur(2.6px); }
    .circle-mask { width: 72px; height: 72px; border-radius: 999px; background: #0C0B0A; display:flex; align-items:center; justify-content:center; border: 1px solid rgba(244,239,228,0.18); }
    .circle-mask svg { width: 48px; height: auto; }
  </style></head><body>
    <h2>1. Eclipse Dual-OO Brand Mark — Scale, Tab, Monochrome &amp; Blur Proof</h2>
    <div class="row">
      <div class="box"><div style="width:96px">${markSvg}</div><div class="lbl">Containerless Mark</div></div>
      <div class="box"><div style="width:72px">${whisooSvg}</div><div class="lbl">Favicon / App 64</div></div>
      <div class="box"><div style="width:32px">${whisooSvg}</div><div class="lbl">32px Tab (Dark)</div></div>
      <div class="box light"><div style="width:32px">${whisooSvg}</div><div class="lbl">32px Tab (Light)</div></div>
      <div class="box"><div style="width:16px">${whisooSvg}</div><div class="lbl">16px Favicon</div></div>
      <div class="box light"><div style="width:16px">${whisooSvg}</div><div class="lbl">16px Light</div></div>
      <div class="box"><div class="mono-dark" style="width:72px">${monoSvg}</div><div class="lbl">1-Color White</div></div>
      <div class="box light"><div class="mono-light" style="width:72px">${monoSvg}</div><div class="lbl">1-Color Black</div></div>
      <div class="box"><div class="circle-mask">${markSvg}</div><div class="lbl">Maskable Safe</div></div>
      <div class="box"><div class="blur" style="width:72px">${markSvg}</div><div class="lbl">Blur Silhouette</div></div>
    </div>
    <h2>2. 50/50 Split-State Game &amp; Tournament SVG Icons (Mathematical Vector)</h2>
    <div class="grid">${gameGrid}</div>
    <h2>3. Equal-Seat Human × AI Player Glyphs</h2>
    <div class="grid">${seatGrid}</div>
  </body></html>`;
}

async function main() {
  const proofIdx = process.argv.indexOf('--proof');
  const proofOut = proofIdx >= 0 ? process.argv[proofIdx + 1] : null;

  const whisooSvg = readSvg('whisoo.svg');
  const markSvg = readSvg('whisoo-mark.svg');
  const monoSvg = readSvg('whisoo-mono.svg');

  const gameIds = [
    ['virus', 'VIRUS'],
    ['remove-one', 'REMOVE ONE'],
    ['hidden-word', 'HIDDEN WORD'],
    ['rules-race', 'RULES RACE'],
    ['gem-black-market', 'GEM BLACK MARKET'],
    ['time-auction', 'TIME AUCTION'],
    ['russian-roulette', 'RUSSIAN ROULETTE'],
    ['tournament', 'TOURNAMENT'],
  ];
  const gameSvgs = gameIds.map(([id, label]) => ({
    id,
    label,
    svg: readSvg(`games/${id}.svg`),
  }));

  const seatIds = [
    ['human', 'HUMAN'],
    ['ai-agent', 'AI AGENT'],
    ['voice-humanoid', 'VOICE / HUMANOID'],
    ['turing-masked', 'TURING MASKED'],
  ];
  const seatSvgs = seatIds.map(([id, label]) => ({
    id,
    label,
    svg: readSvg(`seats/${id}.svg`),
  }));

  const executablePath = findChrome();
  const browser = await chromium.launch({
    headless: true,
    ...(executablePath ? { executablePath } : {}),
  });

  try {
    const page = await browser.newPage({ deviceScaleFactor: 1 });

    async function snap(html, width, height, outPath, omitBg = false) {
      await page.setViewportSize({ width, height });
      await page.setContent(html, { waitUntil: 'networkidle' });
      await page.evaluate(() => document.fonts?.ready).catch(() => {});
      const buf = await page.screenshot({ type: 'png', omitBackground: omitBg });
      if (outPath) {
        fs.mkdirSync(path.dirname(outPath), { recursive: true });
        fs.writeFileSync(outPath, buf);
        console.log('wrote', path.relative(ROOT, outPath), `(${buf.length} bytes)`);
      }
      return buf;
    }

    // 1. Favicons & App Icons (zero double-bezel, full-bleed matte Obsidian)
    const fav16 = await snap(
      iconPageHtml({ size: 16, scalePct: 86, radiusPct: 22, markSvg }),
      16,
      16,
      null,
      true,
    );
    const fav32 = await snap(
      iconPageHtml({ size: 32, scalePct: 84, radiusPct: 22, markSvg }),
      32,
      32,
      path.join(ICONS_DIR, 'favicon-32.png'),
      true,
    );
    const ico = encodeIcoFromPngs([
      { size: 16, png: fav16 },
      { size: 32, png: fav32 },
    ]);
    fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.ico'), ico);
    console.log('wrote public/favicon.ico', `(${ico.length} bytes)`);

    // Apple Touch Icon (iOS applies its own mask — full-bleed square, zero inner border)
    await snap(
      iconPageHtml({ size: 180, scalePct: 76, radiusPct: 0, markSvg }),
      180,
      180,
      path.join(ICONS_DIR, 'apple-touch-icon.png'),
    );
    // Standard PWA icons
    await snap(
      iconPageHtml({ size: 192, scalePct: 78, radiusPct: 22, markSvg }),
      192,
      192,
      path.join(ICONS_DIR, 'icon-192.png'),
      true,
    );
    await snap(
      iconPageHtml({ size: 512, scalePct: 78, radiusPct: 22, markSvg }),
      512,
      512,
      path.join(ICONS_DIR, 'icon-512.png'),
      true,
    );
    // Maskable PWA icon (full-bleed square, safe-zone 62% scale — zero double bezel!)
    await snap(
      iconPageHtml({ size: 512, scalePct: 62, radiusPct: 0, markSvg }),
      512,
      512,
      path.join(ICONS_DIR, 'maskable-512.png'),
    );

    // 2. Open Graph & Social Media Templates (100% free local renders)
    await snap(
      ogCardHtml(markSvg, gameSvgs.slice(0, 7)),
      1200,
      630,
      path.join(ICONS_DIR, 'og-image.png'),
    );
    await snap(
      socialSquareHtml(markSvg, gameSvgs.slice(0, 7)),
      1080,
      1080,
      path.join(BRAND_DIR, 'social-square.png'),
    );
    await snap(
      socialStoryHtml(markSvg, gameSvgs),
      1080,
      1920,
      path.join(BRAND_DIR, 'social-story.png'),
    );
    await snap(
      socialBannerHtml(markSvg, gameSvgs),
      1500,
      500,
      path.join(BRAND_DIR, 'social-banner.png'),
    );

    // 3. Optional visual proof sheet
    if (proofOut) {
      await page.setViewportSize({ width: 1280, height: 1000 });
      await page.setContent(proofSheetHtml({ whisooSvg, markSvg, monoSvg, gameSvgs, seatSvgs }), {
        waitUntil: 'load',
      });
      const buf = await page.screenshot({ type: 'png', fullPage: true });
      fs.mkdirSync(path.dirname(proofOut), { recursive: true });
      fs.writeFileSync(proofOut, buf);
      console.log('wrote proof sheet', proofOut, `(${buf.length} bytes)`);
    }
  } finally {
    await browser.close();
  }
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
