// Tests for Pillars 1–2 of the SEO & AI-search playbook:
// /llms.txt, homepage JSON-LD (sameAs + 8-game ItemList), sitemap.xml lastmod,
// the /vs/*, /for/* and /games/* static pages, and local clean-URL serving.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const SITE = 'https://whisoo.com';

const EXPECTED_GAME_SLUGS = [
  'remove-one',
  'time-auction',
  'russian-roulette',
  'hidden-word',
  'equation-high-low',
  'rules-race',
  'the-virus-game',
  'gem-black-market',
  'winning-streak-rps',
];
const EXPECTED_COMPARISON = [
  '/vs/jackbox',
  '/vs/kahoot',
  '/vs/blood-on-the-clocktower',
  '/vs/browser-party-games',
];
const EXPECTED_USE_CASES = [
  '/for/mind-game-night',
  '/for/large-groups',
  '/for/team-offsites',
  '/for/college-dorm-events',
  '/for/board-game-cafes-and-coliving',
];
const EXPECTED_LINEUPS = [
  '/lineups/8-players',
  '/lineups/12-players',
  '/lineups/20-plus-players',
];
const EXPECTED_GAME_PATHS = EXPECTED_GAME_SLUGS.map((s) => `/games/${s}`);
const EXPECTED_ALL_PATHS = [
  ...EXPECTED_COMPARISON,
  ...EXPECTED_USE_CASES,
  ...EXPECTED_LINEUPS,
  ...EXPECTED_GAME_PATHS,
];

function readPublic(rel) {
  return fs.readFileSync(path.join(PUBLIC, rel), 'utf8');
}

function extractJsonLd(html) {
  const match = html.match(/<script type="application\/ld\+json">([\s\S]*?)<\/script>/);
  assert.ok(match, 'page must include a JSON-LD script block');
  return JSON.parse(match[1]);
}

function graphNodes(jsonLd) {
  return Array.isArray(jsonLd['@graph']) ? jsonLd['@graph'] : [jsonLd];
}

test('public/llms.txt is a complete, factual brief with every canonical page URL', () => {
  const llms = readPublic('llms.txt');
  assert.match(llms, /^# Whisoo\n/);
  assert.match(llms, /> Whisoo is a browser-based live party game platform for 2–40 players/);
  assert.match(llms, /2–40 players/);
  assert.match(llms, /QR code/);
  assert.match(llms, /Safari or Chrome/);

  // All 8 live games with durations and mechanics
  const gameFacts = [
    ['Remove One', '15–30 min'],
    ['Russian Roulette', '15–30 min'],
    ['The Virus Game', '45–120 min'],
    ['Time Auction', '15–35 min'],
    ['Equation High-Low', '15–30 min'],
    ['Hidden Word', '20–45 min'],
    ['Rules Race', '20–35 min'],
    ['Gem Black Market', '30–45 min'],
    ['Winning Streak: Rock Paper Scissors', '15–25 min'],
  ];
  for (const [name, duration] of gameFacts) {
    assert.ok(llms.includes(name), `llms.txt must name ${name}`);
    assert.ok(llms.includes(duration), `llms.txt must include duration ${duration} for ${name}`);
  }

  // Exact prepaid pricing
  for (const price of ['$0', '$29', '$19.99', '$69', '$99', '$299']) {
    assert.ok(llms.includes(price), `llms.txt must include price ${price}`);
  }
  assert.match(llms, /14-Day Free Trial — \$0/);
  assert.match(llms, /Host Year Pass — \$29/);
  assert.match(llms, /Team & Offsite Pass — \$69/);
  assert.match(llms, /Venue & Campus Season Pass — \$99/);
  assert.match(llms, /Annual Team & Venue Pass — \$299/);

  // Canonical URLs to every comparison, use-case and game page
  for (const p of EXPECTED_ALL_PATHS) {
    assert.ok(llms.includes(`${SITE}${p}`), `llms.txt must link ${SITE}${p}`);
  }
  // Trademark hygiene across llms.txt (zero third-party TV show trademarks)
  assert.equal(/Devil[’']s Plan|The Traitors|Squid Game/i.test(llms), false, 'llms.txt must not reference third-party TV show trademarks');
});

test('public/sitemap.xml lists every canonical URL with a valid lastmod and mapped file', () => {
  const xml = readPublic('sitemap.xml');
  const urls = [...xml.matchAll(/<url>([\s\S]*?)<\/url>/g)].map((m) => m[1]);
  assert.ok(urls.length >= 21, 'sitemap should include core pages plus all 17 new pages');

  const seen = new Map();
  for (const block of urls) {
    const loc = block.match(/<loc>([^<]+)<\/loc>/)?.[1];
    const lastmod = block.match(/<lastmod>([^<]+)<\/lastmod>/)?.[1];
    assert.ok(loc, 'every sitemap entry needs a <loc>');
    assert.ok(lastmod, `${loc} needs a <lastmod> timestamp`);
    assert.match(lastmod, /^\d{4}-\d{2}-\d{2}$/, `${loc} lastmod must be YYYY-MM-DD`);
    seen.set(loc, lastmod);
  }
  assert.equal(new Set(seen.keys()).size, seen.size, 'sitemap must not contain duplicate URLs');

  assert.ok(seen.has(`${SITE}/`), 'sitemap must include the homepage');
  for (const p of ['/pricing', '/games', '/support', '/terms', '/privacy', ...EXPECTED_ALL_PATHS]) {
    const loc = `${SITE}${p}`;
    assert.ok(seen.has(loc), `sitemap must include ${loc}`);
    const rel = p === '/' ? 'marketing.html' : p === '/games' ? 'games/index.html' : `${p.slice(1)}.html`;
    assert.ok(fs.existsSync(path.join(PUBLIC, rel)), `sitemap URL ${loc} must map to public/${rel}`);
  }
});

test('marketing.html JSON-LD exposes Organization sameAs profiles and all 8 games in an ItemList', () => {
  const html = readPublic('marketing.html');
  const jsonLd = extractJsonLd(html);
  const nodes = graphNodes(jsonLd);

  const org = nodes.find((n) => n['@type'] === 'Organization');
  assert.ok(org, 'Organization node required');
  const expectedSameAs = [
    'https://www.youtube.com/@playwhisoo',
    'https://www.instagram.com/whisoohq/',
    'https://www.tiktok.com/@playwhisoo',
    'https://x.com/playwhisoo',
    'https://www.linkedin.com/company/whisoo',
    'https://www.threads.com/@whisoohq',
  ];
  for (const url of expectedSameAs) {
    assert.ok(org.sameAs?.includes(url), `Organization.sameAs must include ${url}`);
  }

  const app = nodes.find((n) => n['@type'] === 'WebApplication');
  assert.ok(app, 'WebApplication node required');
  assert.equal(app.mainEntity?.['@id'], `${SITE}/#games`);

  const list = nodes.find((n) => n['@type'] === 'ItemList');
  assert.ok(list, 'ItemList node required');
  assert.equal(list.numberOfItems, 9);
  assert.equal(list.itemListElement.length, 9);

  const listedSlugs = [];
  for (const entry of list.itemListElement) {
    assert.equal(entry['@type'], 'ListItem');
    const game = entry.item;
    assert.equal(game['@type'], 'VideoGame');
    assert.ok(game.name && game.description, 'each VideoGame needs name and description');
    assert.ok(game.url.startsWith(`${SITE}/games/`), 'each VideoGame needs its canonical guide URL');
    assert.ok(game.numberOfPlayers?.minValue >= 2, 'each VideoGame needs a min player count');
    assert.equal(game.numberOfPlayers?.maxValue, 40);
    listedSlugs.push(game.url.replace(`${SITE}/games/`, ''));
  }
  assert.deepEqual(listedSlugs, EXPECTED_GAME_SLUGS);

  // Existing FAQPage and 5-question count must remain intact
  const faq = nodes.find((n) => n['@type'] === 'FAQPage');
  assert.equal(faq.mainEntity.length, 5);

  // Footer directory links every new page from the homepage
  for (const p of EXPECTED_ALL_PATHS) {
    assert.ok(html.includes(`href="${p}"`), `marketing.html must link to ${p}`);
  }
  // Trademark hygiene on marketing.html is preserved (no show title in page copy)
  assert.equal(/Devil[’']s Plan/i.test(html), false);
});

for (const pagePath of EXPECTED_ALL_PATHS) {
  const rel = `${pagePath.slice(1)}.html`;

  test(`${pagePath} page meets the AI-citation structure and schema requirements`, () => {
    const html = readPublic(rel);

    assert.match(html, new RegExp(`<link rel="canonical" href="${SITE.replace(/\//g, '\\/')}${pagePath}"\\s*/?>`));
    assert.match(html, /<meta name="description" content="[^"]{60,}"\s*\/?>/);
    assert.match(html, /<meta name="robots" content="index, follow/);
    assert.match(html, /<title>[^<]+<\/title>/);
    assert.equal((html.match(/<h1[\s>]/g) || []).length, 1, 'exactly one H1 per page');
    assert.match(html, /Last updated:\s*<time datetime="\d{4}-\d{2}-\d{2}">[A-Z][a-z]+ \d{4}<\/time>/);

    // Every content section has an H2 immediately followed by a direct-answer paragraph.
    const sections = [...html.matchAll(/<section class="seo-section"[^>]*>([\s\S]*?)<\/section>/g)];
    assert.ok(sections.length >= 3, 'page needs at least 3 content sections plus FAQ');
    for (const [, body] of sections) {
      const h2 = body.match(/<h2[^>]*>([\s\S]*?)<\/h2>/);
      assert.ok(h2, 'each section needs an H2');
      const afterH2 = body.slice(body.indexOf('</h2>') + 5);
      const direct = afterH2.match(/^\s*<p class="direct-answer">([\s\S]*?)<\/p>/);
      assert.ok(direct, `H2 "${h2[1]}" must be followed by a .direct-answer paragraph`);
      assert.ok(direct[1].replace(/<[^>]+>/g, '').length >= 60, `direct answer for "${h2[1]}" is too thin`);
    }

    // FAQPage + BreadcrumbList + WebPage JSON-LD, and VideoGame on game pages.
    const jsonLd = extractJsonLd(html);
    const nodes = graphNodes(jsonLd);
    const faq = nodes.find((n) => n['@type'] === 'FAQPage');
    assert.ok(faq && faq.mainEntity.length >= 5, 'FAQPage schema with at least 5 questions required');
    assert.ok(nodes.some((n) => n['@type'] === 'BreadcrumbList'), 'BreadcrumbList required');
    assert.ok(nodes.some((n) => n['@type'] === 'WebPage'), 'WebPage required');
    if (pagePath.startsWith('/games/')) {
      const game = nodes.find((n) => n['@type'] === 'VideoGame');
      assert.ok(game, 'game pages need VideoGame schema');
      assert.equal(game['@id'], `${SITE}${pagePath}#game`);
    }

    // Play-free CTA + internal links + stylesheet/theme wiring + trademark hygiene.
    assert.equal(/Devil[’']s Plan|The Traitors|Squid Game/i.test(html), false, `${pagePath} must not reference third-party TV show trademarks`);
    assert.ok(html.includes('href="/?trial=1"'), 'page needs a play-free CTA');
    assert.ok(
      html.includes('href="/pricing"') ||
        html.includes('href="/#pricing"') ||
        html.includes('href="/?plan=team#pricing"'),
    );
    assert.ok(html.includes('/css/seo-pages.css'));
    assert.ok(html.includes('/js/shared/theme.js'));
    assert.ok(html.includes('https://whisoo.com/games/') || html.includes('href="/games/'));
  });
}

test('local server serves clean URLs for new SEO pages, llms.txt and sitemap.xml without breaking game assets', async () => {
  const store = new MemoryStore();
  const srv = createAppServer({ store, quiet: true, env: { ...process.env } });
  await new Promise((r) => srv.httpServer.listen(0, '127.0.0.1', r));
  const { port } = srv.httpServer.address();
  const base = `http://127.0.0.1:${port}`;
  try {
    const llms = await fetch(`${base}/llms.txt`);
    assert.equal(llms.status, 200);
    assert.match(llms.headers.get('content-type') || '', /text\/plain/);
    assert.match(await llms.text(), /^# Whisoo/);

    const sitemap = await fetch(`${base}/sitemap.xml`);
    assert.equal(sitemap.status, 200);
    assert.match(await sitemap.text(), /<lastmod>\d{4}-\d{2}-\d{2}<\/lastmod>/);

    for (const p of ['/pricing', '/games', '/lineups/8-players', '/vs/jackbox', '/vs/kahoot', '/for/team-offsites', '/games/remove-one', '/games/the-virus-game']) {
      const res = await fetch(`${base}${p}`);
      assert.equal(res.status, 200, `${p} must be served at its clean URL`);
      const text = await res.text();
      assert.match(text, /<link rel="canonical"/);
    }

    // Marketing homepage keeps its existing behaviour and now links the guides
    const home = await fetch(`${base}/`, { headers: { 'X-Forwarded-Host': 'whisoo.com' }, redirect: 'manual' });
    assert.equal(home.status, 200);
    assert.match(await home.text(), /href="\/vs\/jackbox"/);

    // Existing game static assets still resolve
    const engine = await fetch(`${base}/games/virus/engine.js`);
    assert.equal(engine.status, 200);

    // Unknown clean URL still returns the custom 404 page
    const missing = await fetch(`${base}/vs/not-a-real-page`);
    assert.equal(missing.status, 404);
  } finally {
    await srv.close();
  }
});
