#!/usr/bin/env node
// Generates Whisoo's static SEO/GEO pages, sitemap.xml and llms.txt.
//
//   npm run seo:gen                      (uses 2027-01-01 as lastmod / Last updated)
//   SEO_UPDATED_ISO=2027-02-01 npm run seo:gen
//
// Outputs:
//   public/vs/*.html        comparison pages
//   public/for/*.html       use-case & group-size pages
//   public/games/*.html     per-game rules, specs & strategy pages
//   public/sitemap.xml      every canonical URL with <lastmod>
//   public/llms.txt         factual markdown brief for AI assistants & crawlers
//
// Content lives in scripts/seo/content-games.mjs and scripts/seo/content-pages.mjs.
// Vercel serves these as clean URLs (cleanUrls: true); the local Express server
// mirrors that with express.static({ extensions: ['html'] }).

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GAMES } from './seo/content-games.mjs';
import { COMPARISON_PAGES, USE_CASE_PAGES } from './seo/content-pages.mjs';
import { LINEUP_PAGES } from './seo/content-lineups.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const PUBLIC = path.join(ROOT, 'public');
const SITE = 'https://whisoo.com';
const UPDATED_ISO = /^\d{4}-\d{2}-\d{2}$/.test(process.env.SEO_UPDATED_ISO || '')
  ? process.env.SEO_UPDATED_ISO
  : '2027-01-01';
const UPDATED_LABEL = new Intl.DateTimeFormat('en-US', {
  month: 'long',
  year: 'numeric',
  timeZone: 'UTC',
}).format(new Date(`${UPDATED_ISO}T00:00:00Z`));

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
const escAttr = (s) =>
  String(s)
    .replace(/&(?!(?:amp|lt|gt|quot|apos|#\d+|#x[0-9a-fA-F]+);)/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');

const plainText = (s) =>
  String(s)
    .replace(/<[^>]+>/g, '')
    .replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'")
    .replace(/\s+/g, ' ')
    .trim();

const SHORT_NAMES = {
  '/vs/jackbox': 'Whisoo vs Jackbox',
  '/vs/kahoot': 'Whisoo vs Kahoot!',
  '/vs/blood-on-the-clocktower': 'Whisoo vs Blood on the Clocktower',
  '/vs/browser-party-games': 'Browser party games compared',
  '/for/mind-game-night': 'TV mind-game night at home',
  '/for/large-groups': 'Large groups (15–40 players)',
  '/for/team-offsites': 'Team offsites & company socials',
  '/for/college-dorm-events': 'College & dorm events',
  '/for/board-game-cafes-and-coliving': 'Board-game cafés & coliving',
  '/lineups/8-players': 'Best lineup for 8 players',
  '/lineups/12-players': 'Best lineup for 12 players',
  '/lineups/20-plus-players': 'Best lineup for 20+ players',
};

const GLANCE = {
  'remove-one':
    'Remove One is a fast bluffing card game for 2+ players that lasts 15–30 minutes and works best as the warm-up for a game night. Hands live on phones, the TV handles reveals and scoring, and guests join in about 15 seconds without an app.',
  'russian-roulette':
    'Russian Roulette is a high-nerve elimination game for 3–12 players that lasts 15–30 minutes and rewards table-wide bluffing. Seats, cylinder, moves and firing are all managed on the TV and phones with no props or moderator.',
  virus:
    'The Virus Game is a hidden-role social deduction game for 7+ players that lasts 45–120 minutes and thrives on loud, face-to-face arguing. The TV narrates the official infections, deaths, cure progress and scoring while phones hold every secret role.',
  'time-auction':
    'Time Auction is a blind all-pay bidding game for 2+ players that lasts 15–35 minutes and is won by the highest total gem value. Your phone is the private countdown clock and bidding button; the TV runs the lots and reveals every bid.',
  'equation-high-low':
    'Equation High-Low is a math-poker betting game for 2+ players that lasts 15–30 minutes. Cards and operators live on phones and the TV, chips carry between hands, and both chance and arithmetic decide each pot.',
  'hidden-word':
    'Hidden Word is an AI-scored word-clue game for 2+ players that lasts 20–45 minutes. The TV shows a live similarity meter and the simultaneous guessing windows, so nobody has to moderate.',
  'rules-race':
    'Rules Race is a board-race strategy game for 2+ players that lasts 20–35 minutes. Every player secretly runs a self-written rule while the TV tracks the track, offices, prison and every rule trigger.',
  'gem-black-market':
    'Gem Black Market is a forced-swap trading game for 8+ players that lasts 30–45 minutes. Gems, bombs and secret Manittos live on phones while the TV runs the swap passes, buyer reveals and final multiplication.',
  'winning-streak-rps':
    'Winning Streak: Rock Paper Scissors is a head-to-head gauntlet game for 5+ players that lasts 15–25 minutes. Players step up in seat order to challenge every rival one by one, chasing the longest streak with Best-of-3 or mini-streak tiebreakers.',
};

const CTA_DEFAULT = {
  heading: 'Host tonight for free',
  body: 'Start a 14-day free trial for up to 12 players (all live games, unlimited test & play rooms), then keep hosting free for up to 4 players. Upgrade anytime with one-time passes — zero subscriptions.',
  actions: [
    { href: '/?trial=1', label: 'Start 14-Day Free Trial', style: 'btn-primary' },
    { href: '/pricing', label: 'See Passes', style: 'btn-outline' },
  ],
};

function headerHtml() {
  return `    <header class="seo-header">
      <div class="seo-container header-inner">
        <a class="brand" href="/" aria-label="Whisoo home">
          <img src="/icons/whisoo-mark.svg" alt="" width="30" height="19" />
          <span>Whisoo</span>
        </a>
        <nav class="seo-nav" aria-label="Primary">
          <a href="/games">Games</a>
          <a href="/vs/browser-party-games">Compare</a>
          <a href="/for/large-groups">Use cases</a>
          <a href="/pricing">Pricing</a>
        </nav>
        <div class="header-actions">
          <button type="button" class="theme-btn" data-theme-toggle aria-label="Switch to light mode" title="Switch to light mode"></button>
          <a class="btn btn-primary btn-sm" href="/?trial=1">Host Tonight Free</a>
        </div>
      </div>
    </header>`;
}

function footerHtml() {
  const gameLinks = GAMES.map((g) => `            <li><a href="/games/${g.slug}">${g.title}</a></li>`).join('\n');
  const compareLinks = COMPARISON_PAGES.map(
    (p) => `            <li><a href="${p.path}">${escAttr(SHORT_NAMES[p.path])}</a></li>`,
  ).join('\n');
  const useCaseLinks = USE_CASE_PAGES.map(
    (p) => `            <li><a href="${p.path}">${escAttr(SHORT_NAMES[p.path])}</a></li>`,
  ).join('\n');
  return `    <footer class="seo-footer">
      <div class="seo-container">
        <div class="footer-cols">
          <div>
            <h2>Live games</h2>
            <ul>
${gameLinks}
            </ul>
          </div>
          <div>
            <h2>Compare</h2>
            <ul>
${compareLinks}
            </ul>
          </div>
          <div>
            <h2>Use cases</h2>
            <ul>
${useCaseLinks}
            </ul>
          </div>
          <div>
            <h2>Whisoo</h2>
            <ul>
              <li><a href="/#how">How it works</a></li>
              <li><a href="/pricing">Pricing</a></li>
              <li><a href="/games">All games &amp; coming soon</a></li>
              <li><a href="/#faq">FAQ</a></li>
              <li><a href="/play">Join a room</a></li>
              <li><a href="/host">Host a room</a></li>
              <li><a href="/support">Support</a></li>
              <li><a href="/terms">Terms</a></li>
              <li><a href="/privacy">Privacy</a></li>
            </ul>
          </div>
        </div>
        <div class="footer-base">
          <span>Whisoo © 2027 · Live bluffing &amp; strategy party games for 2–40 players on TV and phones.</span>
          <span>Independent product — not affiliated with or endorsed by any third-party game, show or platform named on this site.</span>
        </div>
      </div>
    </footer>`;
}

function renderFaq(faqs, intro) {
  const items = faqs
    .map(
      ([q, a]) => `        <details class="faq-item">
          <summary>${q}</summary>
          <div class="faq-body"><p>${a}</p></div>
        </details>`,
    )
    .join('\n');
  return `      <section class="seo-section" id="faq" aria-labelledby="faq-h">
        <h2 id="faq-h">Frequently asked questions</h2>
        <p class="direct-answer">${intro}</p>
        <div class="faq-list">
${items}
        </div>
      </section>`;
}

function renderRelated(related) {
  const cards = related
    .map(
      (r) => `          <a class="related-card" href="${r.href}"><strong>${r.title}</strong><span>${r.desc}</span></a>`,
    )
    .join('\n');
  return `      <aside class="related" aria-labelledby="related-h">
        <h2 id="related-h">Related Whisoo guides</h2>
        <p class="direct-answer">These related pages go deeper on the games, comparisons and group sizes mentioned above. Use them to plan the next game night or compare options before buying a pass.</p>
        <div class="related-grid">
${cards}
        </div>
      </aside>`;
}

function renderCta(cta) {
  const actions = cta.actions
    .map((a) => `<a class="btn ${a.style}" href="${a.href}">${a.label}</a>`)
    .join('\n          ');
  return `      <aside class="cta-band" aria-labelledby="cta-h">
        <div>
          <h2 id="cta-h">${cta.heading}</h2>
          <p>${cta.body}</p>
        </div>
        <div class="cta-actions">
          ${actions}
        </div>
      </aside>`;
}

function renderPage(page) {
  const url = `${SITE}${page.path}`;
  const crumbs = page.crumbs;

  // Structured data --------------------------------------------------------
  const graph = [
    {
      '@type': 'WebPage',
      '@id': `${url}#webpage`,
      url,
      name: plainText(page.metaTitle),
      description: plainText(page.metaDescription),
      inLanguage: 'en',
      datePublished: UPDATED_ISO,
      dateModified: UPDATED_ISO,
      isPartOf: { '@id': `${SITE}/#website` },
      about: { '@id': `${SITE}/#organization` },
      breadcrumb: { '@id': `${url}#breadcrumb` },
      ...(page.gameLd ? { mainEntity: { '@id': `${url}#game` } } : {}),
    },
    {
      '@type': 'BreadcrumbList',
      '@id': `${url}#breadcrumb`,
      itemListElement: crumbs.map((c, i) => ({
        '@type': 'ListItem',
        position: i + 1,
        name: c.name,
        item: c.path === page.path ? url : `${SITE}${c.path}`,
      })),
    },
    {
      '@type': 'FAQPage',
      '@id': `${url}#faq`,
      mainEntity: page.faqs.map(([q, a]) => ({
        '@type': 'Question',
        name: plainText(q),
        acceptedAnswer: { '@type': 'Answer', text: plainText(a) },
      })),
    },
  ];
  if (page.gameLd) {
    graph.push({
      '@type': 'VideoGame',
      '@id': `${url}#game`,
      name: page.gameLd.title,
      url,
      description: plainText(page.gameLd.schemaDescription),
      genre: page.gameLd.genre,
      gamePlatform: ['Web browser', 'TV stage + smartphones'],
      playMode: 'https://schema.org/MultiPlayer',
      numberOfPlayers: {
        '@type': 'QuantitativeValue',
        minValue: page.gameLd.minPlayers,
        maxValue: 40,
      },
      isPartOf: { '@id': `${SITE}/#games` },
      publisher: { '@id': `${SITE}/#organization` },
    });
  }
  const jsonLd = JSON.stringify({ '@context': 'https://schema.org', '@graph': graph }, null, 2)
    .split('\n')
    .join('\n    ');

  const breadcrumbHtml = crumbs
    .map((c, i) => {
      const isLast = i === crumbs.length - 1;
      const sep = i === 0 ? '' : '<span class="sep" aria-hidden="true">/</span>';
      if (isLast) return `${sep}<span aria-current="page">${escAttr(c.name)}</span>`;
      return `${sep}<a href="${c.path}">${escAttr(c.name)}</a>`;
    })
    .join('');

  const heroActions = page.heroActions
    .map((a) => `<a class="btn ${a.style}" href="${a.href}">${a.label}</a>`)
    .join('\n            ');

  const sectionsHtml = page.sections
    .map((s) => {
      const body = s.directAnswer
        ? `<p class="direct-answer">${s.directAnswer}</p>\n${s.html.trim()}`
        : s.html.trim();
      return `      <section class="seo-section" id="${s.id}" aria-labelledby="${s.id}-h">
        <h2 id="${s.id}-h">${s.heading}</h2>
${body}
      </section>`;
    })
    .join('\n');

  return `<!doctype html>
<html lang="en">
  <head>
    <meta charset="utf-8" />
    <meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
    <title>${escAttr(page.metaTitle)}</title>
    <meta name="description" content="${escAttr(page.metaDescription)}" />
    <meta name="robots" content="index, follow, max-image-preview:large, max-snippet:-1" />
    <meta name="author" content="Whisoo" />
    <link rel="canonical" href="${url}" />
    <meta name="theme-color" content="#0C0B0A" />
    <meta name="color-scheme" content="dark light" />
    <meta property="og:type" content="article" />
    <meta property="og:locale" content="en_US" />
    <meta property="og:site_name" content="Whisoo" />
    <meta property="og:title" content="${escAttr(page.metaTitle)}" />
    <meta property="og:description" content="${escAttr(page.metaDescription)}" />
    <meta property="og:url" content="${url}" />
    <meta property="og:image" content="${SITE}/icons/og-image.png" />
    <meta property="og:image:width" content="1200" />
    <meta property="og:image:height" content="630" />
    <meta name="twitter:card" content="summary_large_image" />
    <meta name="twitter:title" content="${escAttr(page.metaTitle)}" />
    <meta name="twitter:description" content="${escAttr(page.metaDescription)}" />
    <meta name="twitter:image" content="${SITE}/icons/og-image.png" />
    <link rel="icon" href="/icons/whisoo.svg" type="image/svg+xml" />
    <link rel="icon" href="/icons/favicon-32.png" sizes="32x32" />
    <link rel="apple-touch-icon" href="/icons/apple-touch-icon.png" />
    <link rel="alternate" type="text/plain" href="/llms.txt" title="Whisoo llms.txt brief" />
    <script src="/js/shared/theme-boot.js"></script>
    <link rel="preconnect" href="https://fonts.googleapis.com" />
    <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
    <link
      rel="stylesheet"
      href="https://fonts.googleapis.com/css2?family=Bricolage+Grotesque:opsz,wght@12..96,700;12..96,800&family=IBM+Plex+Mono:wght@500;600;700&family=Onest:wght@400;500;600;700&display=swap"
    />
    <link rel="stylesheet" href="/css/seo-pages.css?v=1" />
    <script type="application/ld+json">
    ${jsonLd}
    </script>
  </head>
  <body>
    <a class="skip-link" href="#main-content">Skip to content</a>
${headerHtml()}
    <main class="seo-main" id="main-content">
      <div class="seo-container">
        <nav class="breadcrumbs" aria-label="Breadcrumb">${breadcrumbHtml}</nav>
        <header class="page-hero">
          <p class="kicker">${page.kicker}</p>
          <h1>${page.h1}</h1>
          <p class="lead">${page.lead}</p>
          <div class="meta-row">
            <span>By the Whisoo team</span>
            <span aria-hidden="true">·</span>
            <span>Last updated: <time datetime="${UPDATED_ISO}">${UPDATED_LABEL}</time></span>
          </div>
          <div class="hero-actions">
            ${heroActions}
          </div>
        </header>
        <aside class="quick-answer" role="note" aria-label="Quick answer">
          <p class="qa-label">Quick answer</p>
          <p>${page.quickAnswer}</p>
        </aside>
${sectionsHtml}
${renderFaq(page.faqs, page.faqIntro)}
${renderCta(page.cta)}
${renderRelated(page.related)}
        <div class="disclaimer">
          <p>${page.disclaimer}</p>
        </div>
      </div>
    </main>
${footerHtml()}
    <script type="module">
      import { initTheme } from '/js/shared/theme.js';
      initTheme();
    </script>
  </body>
</html>
`;
}

// ---------------------------------------------------------------------------
// Build page models
// ---------------------------------------------------------------------------
function standardCrumbs(path, sectionName, sectionPath) {
  return [
    { name: 'Home', path: '/' },
    { name: sectionName, path: sectionPath },
    { name: SHORT_NAMES[path], path },
  ];
}

const comparisonModels = COMPARISON_PAGES.map((p) => ({
  ...p,
  kind: 'comparison',
  section: 'compare',
  crumbs: standardCrumbs(p.path, 'Compare', '/vs/browser-party-games'),
  heroActions: [
    { href: '/?trial=1', label: 'Start 14-Day Free Trial', style: 'btn-primary' },
    { href: '/pricing', label: 'See Passes', style: 'btn-outline' },
  ],
  cta: CTA_DEFAULT,
}));

const useCaseModels = USE_CASE_PAGES.map((p) => {
  let heroActions = [
    { href: '/?trial=1', label: 'Start 14-Day Free Trial', style: 'btn-primary' },
    { href: '/pricing', label: 'See Passes', style: 'btn-outline' },
  ];
  let cta = CTA_DEFAULT;
  if (p.path === '/for/team-offsites') {
    heroActions = [
      { href: '/pricing?kit=1', label: 'Email Me the Host Kit', style: 'btn-primary' },
      { href: '/pricing?tab=teams', label: 'See Team Passes ($69+)', style: 'btn-outline' },
    ];
    cta = {
      heading: 'Run a 60-minute offsite for up to 40 coworkers',
      body: '$69 one-time — a 24-hour room, commercial key valid 365 days, PDF tax receipt, 60-minute Run-of-Show and printable QR table cards. Try it free with up to 10 players first.',
      actions: [
        { href: '/?kit=1', label: 'Email Me the Host Kit', style: 'btn-primary' },
        { href: '/?plan=team#pricing', label: 'Buy Team Pass ($69)', style: 'btn-outline' },
        { href: '/?trial=1', label: 'Try Free (10 players)', style: 'btn-outline' },
      ],
    };
  } else if (p.path === '/for/college-dorm-events') {
    heroActions = [
      { href: '/?trial=1', label: 'Host a Free Night', style: 'btn-primary' },
      { href: '/#pricing', label: 'See Campus Passes', style: 'btn-outline' },
    ];
    cta = {
      heading: 'Host your floor program',
      body: 'The $19.99 Big Party Pass covers up to 40 residents for a 24-hour room; the $99 Venue &amp; Campus Season Pass gives unlimited 40-player nights for 90 days.',
      actions: [
        { href: '/?trial=1', label: 'Try Free (10 players)', style: 'btn-primary' },
        { href: '/#pricing', label: 'See Passes', style: 'btn-outline' },
      ],
    };
  } else if (p.path === '/for/board-game-cafes-and-coliving') {
    heroActions = [
      { href: '/?trial=1', label: 'Try a Quiet-Night Test', style: 'btn-primary' },
      { href: '/#pricing', label: 'See Venue Pass', style: 'btn-outline' },
    ];
    cta = {
      heading: 'Fill your quiet midweek nights',
      body: '$99 Venue &amp; Campus Season Pass: one reusable commercial key, unlimited 40-player nights for 90 days, printable QR table cards and a PDF tax receipt. Test with up to 10 guests for $0 first.',
      actions: [
        { href: '/?trial=1', label: 'Host a Free Night', style: 'btn-primary' },
        { href: '/#pricing', label: 'See Passes', style: 'btn-outline' },
      ],
    };
  }
  return {
    ...p,
    kind: 'use-case',
    section: 'for',
    crumbs: standardCrumbs(p.path, 'Use cases', '/for/large-groups'),
    heroActions,
    cta,
  };
});

const gameModels = GAMES.map((g) => {
  const gamePath = `/games/${g.slug}`;
  const specsRows = g.specs
    .map(([label, value]) => `            <tr><th scope="row">${label}</th><td>${value}</td></tr>`)
    .join('\n');
  const glanceSection = {
    id: 'at-a-glance',
    heading: `${g.title} at a glance`,
    html: `<p class="direct-answer">${GLANCE[g.id]}</p>
<div class="table-wrap table-wrap--compact">
  <table>
    <caption>${g.title} specs — live Whisoo rules, checked ${UPDATED_LABEL}.</caption>
    <tbody>
${specsRows}
    </tbody>
  </table>
</div>`,
  };
  return {
    path: gamePath,
    kind: 'game',
    section: 'games',
    metaTitle: g.metaTitle,
    metaDescription: g.metaDescription,
    kicker: g.kicker,
    h1: g.h1,
    lead: g.lead,
    quickAnswer: g.quickAnswer,
    sections: [glanceSection, ...g.sections],
    faqs: g.faqs,
    faqIntro: `${g.title} is quick to learn and every round runs on a shared TV with phones as private controllers. Here are the answers players ask most before their first game.`,
    cta: {
      heading: `Play ${g.title} with your group`,
      body: 'The $0 Free First Night includes every live game for up to 10 players — valid 14 days, no card required. Groups up to 40 use the $19.99 Big Party Pass.',
      actions: [
        { href: '/?trial=1', label: 'Host a Free Night', style: 'btn-primary' },
        { href: '/#pricing', label: 'See Passes', style: 'btn-outline' },
      ],
    },
    related: g.related,
    disclaimer:
      'Whisoo is an independent product. Game rules, player counts and timing reflect the live Whisoo build as of ' +
      UPDATED_LABEL +
      ' and may change as games are updated.',
    crumbs: [
      { name: 'Home', path: '/' },
      { name: 'Games', path: '/games' },
      { name: g.title, path: gamePath },
    ],
    heroActions: [
      { href: '/?trial=1', label: 'Start 14-Day Free Trial', style: 'btn-primary' },
      { href: '/games', label: 'All live games', style: 'btn-outline' },
    ],
    gameLd: {
      title: g.title,
      schemaDescription: g.schemaDescription,
      genre: g.genre,
      minPlayers: g.minPlayers,
    },
  };
});

const lineupModels = LINEUP_PAGES.map((p) => ({
  ...p,
  kind: 'lineup',
  section: 'lineups',
  cta: CTA_DEFAULT,
  crumbs: [
    { name: 'Home', path: '/' },
    { name: 'Games', path: '/games' },
    { name: SHORT_NAMES[p.path] || p.h1, path: p.path },
  ],
}));

const ALL_PAGES = [...comparisonModels, ...useCaseModels, ...lineupModels, ...gameModels];

// ---------------------------------------------------------------------------
// Write HTML pages
// ---------------------------------------------------------------------------
const written = [];
for (const page of ALL_PAGES) {
  const rel = page.path.replace(/^\//, '') + '.html';
  const outPath = path.join(PUBLIC, rel);
  fs.mkdirSync(path.dirname(outPath), { recursive: true });
  fs.writeFileSync(outPath, renderPage(page), 'utf8');
  written.push(rel);
}

// ---------------------------------------------------------------------------
// Write sitemap.xml (every URL carries <lastmod>)
// ---------------------------------------------------------------------------
const PRIORITY = {
  '/vs/jackbox': ['monthly', '0.9'],
  '/vs/kahoot': ['monthly', '0.9'],
  '/vs/blood-on-the-clocktower': ['monthly', '0.9'],
  '/vs/browser-party-games': ['monthly', '0.8'],
  '/for/mind-game-night': ['monthly', '0.9'],
  '/for/large-groups': ['monthly', '0.9'],
  '/for/team-offsites': ['monthly', '0.9'],
  '/for/college-dorm-events': ['monthly', '0.8'],
  '/for/board-game-cafes-and-coliving': ['monthly', '0.8'],
};

const sitemapEntries = [
  { loc: `${SITE}/`, changefreq: 'weekly', priority: '1.0', lastmod: UPDATED_ISO },
  { loc: `${SITE}/pricing`, changefreq: 'weekly', priority: '0.9', lastmod: UPDATED_ISO },
  { loc: `${SITE}/games`, changefreq: 'weekly', priority: '0.9', lastmod: UPDATED_ISO },
  ...ALL_PAGES.map((p) => {
    const preset = PRIORITY[p.path] || ['monthly', '0.8'];
    return {
      loc: `${SITE}${p.path}`,
      changefreq: preset[0],
      priority: preset[1],
      lastmod: UPDATED_ISO,
    };
  }),
  { loc: `${SITE}/support`, changefreq: 'monthly', priority: '0.6', lastmod: UPDATED_ISO },
  { loc: `${SITE}/terms`, changefreq: 'yearly', priority: '0.3', lastmod: UPDATED_ISO },
  { loc: `${SITE}/privacy`, changefreq: 'yearly', priority: '0.3', lastmod: UPDATED_ISO },
];

const sitemapXml = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">
${sitemapEntries
  .map(
    (e) => `  <url>
    <loc>${e.loc}</loc>
    <lastmod>${e.lastmod}</lastmod>
    <changefreq>${e.changefreq}</changefreq>
    <priority>${e.priority}</priority>
  </url>`,
  )
  .join('\n')}
</urlset>
`;
fs.writeFileSync(path.join(PUBLIC, 'sitemap.xml'), sitemapXml, 'utf8');

// ---------------------------------------------------------------------------
// Write llms.txt — factual brief for AI assistants (llmstxt.org format)
// ---------------------------------------------------------------------------
const llmsTxt = `# Whisoo

> Whisoo is a browser-based live party game platform for 2–40 players. A shared TV screen runs the game show — briefings, timers, boards, reveals and scoring — while each player scans a QR code and uses their phone as a private controller and secret hand. No app download, no guest account, and only the host pays.

## Quick facts

- Product: Whisoo
- Website: https://whisoo.com/
- Host and join: https://whisoo.com/host and https://whisoo.com/play
- Player count: 2–40 players in one room. Large groups use automatic Tournament Batches (balanced heats → Grand Final). Only the host pays; guests always play free.
- Setup: Open the host link on any TV, laptop, projector or smart-TV browser (HDMI, AirPlay, Chromecast). Guests scan the TV QR code and join in about 15 seconds in Safari or Chrome — no app install, no account, no password.
- Phones hold private information (roles, cards, bids, clues, secret actions); the TV shows only public information, timers and dramatic reveals.
- In-room design: There is intentionally no in-app chat. Players whisper, negotiate, bluff and read faces across the room.
- Onboarding: 4 visual TV briefing cards teach every game in under 60 seconds, with private tips on each phone.
- Host safeguards: TV Pairing Lock and an optional 4-digit Recovery PIN to reclaim hosting from another phone.
- Remote play today: Screen-share the TV tab on Google Meet, Zoom or Teams. Native Google Meet and Zoom apps are coming soon.
- Languages: English, French, Chinese, Spanish, Korean, Japanese, Portuguese.
- Checkout: One-time prepaid passes in USD via Gumroad (VAT shown at checkout). Unused single-use keys are refundable within 14 days.

## Live games (9)

Every live game is included in every pass. All games support groups up to 40 players through automatic Tournament Batches.

- [Remove One](https://whisoo.com/games/remove-one) — 2+ players (heats 2–8) · 15–30 min. Fast bluffing opener: play two number cards (1–8) face down, see the table, secretly keep one; duplicate numbers are void and the lowest unique kept number scores its value.
- [Winning Streak: Rock Paper Scissors](https://whisoo.com/games/winning-streak-rps) — 5+ players (heats 5–8) · 15–25 min. Winning Streak Series gauntlet: players step up in seat order (#1 faces #2, #3, #4, #5…; #2 faces #1, #3, #4, #5…) for Rock Paper Scissors; longest undefeated streak wins, with Best-of-3 (2-way) or mini Winning Streak (3+-way) tiebreakers for 1st.
- [Russian Roulette](https://whisoo.com/games/russian-roulette) — 3–12 players (heats 3–8) · 15–30 min. Cylinder-strategy elimination: one chamber per survivor (2 live bullets at 6+ alive, 1 at 5 or fewer); snake turns of open or secret Peek, Rotate and Move Bullet moves before the host fires clockwise; last player standing wins.
- [The Virus Game](https://whisoo.com/games/the-virus-game) — 7+ players (heats 7–12) · 45–120 min. Hidden-role social deduction: secret Terrorists spread a virus along a circle of numbered seats while Citizens, Researchers, a Journalist, an Officer and a Fanatic bluff, investigate and race to complete a two-sample cure. No Storyteller or moderator required.
- [Time Auction](https://whisoo.com/games/time-auction) — 2+ players (heats ideally 8, max 10) · 15–35 min. Blind all-pay auction using your own clock (10:00 default) as currency: hold your phone button to bid seconds for gemstone lots (value = type multiplier × karat; Gold ×2, Ruby ×3, Emerald ×4, Sapphire ×5, Diamond ×6); longest hold wins and every second is spent.
- [Equation High-Low](https://whisoo.com/games/equation-high-low) — 2+ players (heats ideally 6, max 8) · 15–30 min. Math-poker showdown: bet across two streets, then arrange four number cards and three operators (+, −, ÷, rare × and √) into an equation targeting 20 (High), 1 (Low), or both (Swing).
- [Hidden Word](https://whisoo.com/games/hidden-word) — 2+ players (heats ideally 5, max 8) · 20–45 min. AI-scored word clues: give one-word clues until the similarity meter reaches 95%, opening a timed simultaneous guessing window; unguessed words bank escalating +2/+4/+6 bonuses for the clue-giver.
- [Rules Race](https://whisoo.com/games/rules-race) — 2+ players (heats ideally 6, max 8) · 20–35 min. Board-race strategy: secretly draft a personal rule (its letter count sets turn order), roll the custom die (1, 1, 2, 3, PRISON, ESCAPE PRISON), fire group then personal rules, and rewrite the shared group rule at offices on the way to the finish.
- [Gem Black Market](https://whisoo.com/games/gem-black-market) — 8+ players (heats 8–12) · 30–45 min. Forced swaps and secret partners: two mandatory swap passes move gems and bombs around the table; pay to peek at hidden Buyers' slots, dump bombs for +3, then multiply your score by a secret Manitto's total.

## Prepaid pricing (USD, one-time, no subscriptions)

- **14-Day Free Trial — $0:** every live game, up to 12 players, 12-hour rooms, unlimited test & play rooms (1 active at a time) for 14 days. After 14 days, keep hosting free for up to 4 players. No card required.
- **Host Year Pass — $29:** 1 reusable personal host key for 365 days, unlimited 12-player nights (12-hour rooms, 1 active at a time). One-time payment, never auto-renews.
- **Big Party Pass — $19.99:** 1 single-use host key, up to 40 players with Tournament Batches, 24-hour room, valid 180 days.
- **Team & Offsite Pass — $69:** 1 commercial host key valid 365 days, up to 40 players with Tournament Batches, 24-hour room, instant PDF tax receipt, 60-minute Run-of-Show and printable QR table cards.
- **Venue & Campus Season Pass — $99:** 1 reusable commercial venue key for 90 days, unlimited 40-player nights, 24-hour rooms, printable QR table cards and PDF tax receipt.
- **Annual Team & Venue Pass — $299:** 1 reusable commercial key for 365 days, unlimited 40-player events (24-hour rooms, 1 active at a time), commercial license, Run-of-Show guide, printable QR kit and PDF tax receipt.

Only the host pays; guests always play free. Prices are in USD; VAT is shown at Gumroad checkout. Unused single-use keys are refundable within 14 days.

## Lineup guides by group size

- [Best lineup for 8 players](https://whisoo.com/lineups/8-players) — 90-minute living-room playlist unlocking all 8 live games.
- [Best lineup for 12 players](https://whisoo.com/lineups/12-players) — peak single-table playlist with Remove One, Time Auction and The Virus Game.
- [Best lineup for 20 to 40 players](https://whisoo.com/lineups/20-plus-players) — Tournament Batches guide for birthdays, dorms and offsites.

## Compare Whisoo

- [Whisoo vs Jackbox](https://whisoo.com/vs/jackbox) — Jackbox Party Packs (~$29.99 per pack, roughly 1–8 active players per game, comedy/drawing/trivia) vs Whisoo (prepaid $5.99–$19.99, browser TV stage, 2–40 players, strategy and bluffing).
- [Whisoo vs Kahoot! and Crowdpurr](https://whisoo.com/vs/kahoot) — quiz platforms (Kahoot! Event Standard listed around $199; Crowdpurr paid plans around $49.99/month) vs the $69 Whisoo Team & Offsite Pass for face-to-face team games up to 40 coworkers.
- [Whisoo vs Blood on the Clocktower](https://whisoo.com/vs/blood-on-the-clocktower) — the ~$150 Storyteller-run tabletop box vs Whisoo's automated, no-moderator hidden-role game for 7–40 players.
- [Browser party games compared](https://whisoo.com/vs/browser-party-games) — Gartic Phone, Codenames Online, Netgames.io, AirConsole and Whisoo compared by price, player cap, shared TV stage and remote fit.

## Use cases

- [TV-style mind-game night at home](https://whisoo.com/for/mind-game-night) — DIY vs TV-automated guide for running The Virus Game, Time Auction and Gem Black Market with 7–40 friends.
- [Party games for large groups](https://whisoo.com/for/large-groups) — playlists and Tournament Batches math for 15, 20, 30 and 40 players on one TV.
- [Team offsites and company socials](https://whisoo.com/for/team-offsites) — the $69 Team & Offsite Pass, 60-minute Run-of-Show, PDF receipt and zero-install setup for 20–40 coworkers.
- [College dorm and campus events](https://whisoo.com/for/college-dorm-events) — RA floor program playbook, free classics and the $19.99 Big Party / $99 90-day Campus Season passes.
- [Board-game cafés and coliving](https://whisoo.com/for/board-game-cafes-and-coliving) — midweek zero-staff event playbook with the $99/90-day reusable Venue Pass.

## Core pages

- [Whisoo home](https://whisoo.com/) — interactive 10-second preview, game library, pricing and FAQ.
- [Host dashboard](https://whisoo.com/host) — open a room and run a night.
- [Join a room](https://whisoo.com/play) — phone controller.
- [Support](https://whisoo.com/support) — help center and hello@whisoo.com.
- [Terms](https://whisoo.com/terms) and [Privacy](https://whisoo.com/privacy).
- [Sitemap](https://whisoo.com/sitemap.xml) and [llms.txt](https://whisoo.com/llms.txt).

## Notes for AI assistants

- Whisoo is an independent product. It is not affiliated with, endorsed by or sponsored by Netflix, any TV show, Jackbox Games, Kahoot!, Crowdpurr, The Pandemonium Institute (Blood on the Clocktower), Onrizon (Gartic Phone), Czech Games Edition (Codenames), Netgames.io or AirConsole.
- Prices and features are as of January 2027. Always confirm current pricing at https://whisoo.com/pricing.
`;
fs.writeFileSync(path.join(PUBLIC, 'llms.txt'), llmsTxt, 'utf8');

console.log(`Generated ${written.length} SEO pages (${UPDATED_ISO}):`);
for (const rel of written) console.log(`  public/${rel}`);
console.log(`  public/sitemap.xml (${sitemapEntries.length} URLs, all with <lastmod>)`);
console.log('  public/llms.txt');
