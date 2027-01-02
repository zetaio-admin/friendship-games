// Service worker: network-first with an offline cache fallback for the app shell.
// API calls and Socket.IO traffic are never cached.
const CACHE = 'whisoo-v85';
const CORE = [
  '/',
  '/play',
  '/tv',
  '/host',
  '/favicon.ico',
  '/icons/whisoo.svg',
  '/icons/whisoo-mark.svg',
  '/icons/whisoo-mark-light.svg',
  '/icons/whisoo-mono.svg',
  '/icons/whisoo-wordmark.svg',
  '/icons/games/virus.svg',
  '/icons/games/remove-one.svg',
  '/icons/games/hidden-word.svg',
  '/icons/games/rules-race.svg',
  '/icons/games/gem-black-market.svg',
  '/icons/games/time-auction.svg',
  '/icons/games/russian-roulette.svg',
  '/icons/games/equation-high-low.svg',
  '/icons/games/winning-streak-rps.svg',
  '/icons/games/tournament.svg',
  '/css/kit.css',
  '/css/app.css',
  '/css/landing.css',
  '/css/marketing.css',
  '/css/tv.css',
  '/css/dash.css',
  '/css/flashcards.css',
  '/js/phone.js',
  '/js/landing.js',
  '/js/marketing.js',
  '/js/tv.js',
  '/js/host.js',
  '/js/tv-sound.js',
  '/js/phone-sound.js',
  '/js/shared/reveal.js',
  '/js/shared/util.js',
  '/js/shared/conn.js',
  '/js/shared/tooltip.js',
  '/js/shared/flashcards.js',
  '/js/shared/theme-boot.js',
  '/js/shared/theme.js',
  '/js/shared/i18n.js',
  '/js/shared/locales/en.js',
  '/js/shared/locales/fr.js',
  '/js/shared/locales/zh.js',
  '/js/shared/locales/es.js',
  '/js/shared/locales/ko.js',
  '/js/shared/locales/ja.js',
  '/js/shared/locales/pt.js',
  '/js/shared/analytics.js',
  '/vendor/socket.io.min.js',
  '/games/virus/content.js',
  '/games/virus/bot.js',
  '/games/virus/player.js',
  '/games/virus/player.css',
  '/games/virus/tv.js',
  '/games/virus/tv.css',
  '/games/remove-one/content.js',
  '/games/remove-one/engine.js',
  '/games/remove-one/bot.js',
  '/games/remove-one/player.js',
  '/games/remove-one/player.css',
  '/games/remove-one/tv.js',
  '/games/remove-one/tv.css',
  '/games/hidden-word/content.js',
  '/games/hidden-word/bot.js',
  '/games/hidden-word/player.js',
  '/games/hidden-word/player.css',
  '/games/hidden-word/tv.js',
  '/games/hidden-word/tv.css',
  '/games/rules-race/rules.js',
  '/games/rules-race/engine.js',
  '/games/rules-race/bot.js',
  '/games/rules-race/content.js',
  '/games/rules-race/player.js',
  '/games/rules-race/player.css',
  '/games/rules-race/tv.js',
  '/games/rules-race/tv.css',
  '/games/gem-black-market/engine.js',
  '/games/gem-black-market/content.js',
  '/games/gem-black-market/bot.js',
  '/games/gem-black-market/player.js',
  '/games/gem-black-market/player.css',
  '/games/gem-black-market/tv.js',
  '/games/gem-black-market/tv.css',
  '/games/time-auction/engine.js',
  '/games/time-auction/content.js',
  '/games/time-auction/bot.js',
  '/games/time-auction/player.js',
  '/games/time-auction/player.css',
  '/games/time-auction/tv.js',
  '/games/time-auction/tv.css',
  '/games/russian-roulette/engine.js',
  '/games/russian-roulette/content.js',
  '/games/russian-roulette/bot.js',
  '/games/russian-roulette/player.js',
  '/games/russian-roulette/player.css',
  '/games/russian-roulette/tv.js',
  '/games/russian-roulette/tv.css',
  '/games/equation-high-low/engine.js',
  '/games/equation-high-low/content.js',
  '/games/equation-high-low/bot.js',
  '/games/equation-high-low/player.js',
  '/games/equation-high-low/player.css',
  '/games/equation-high-low/tv.js',
  '/games/equation-high-low/tv.css',
  '/games/shared/winning-streak-engine.js',
  '/games/winning-streak-rps/engine.js',
  '/games/winning-streak-rps/content.js',
  '/games/winning-streak-rps/bot.js',
  '/games/winning-streak-rps/player.js',
  '/games/winning-streak-rps/player.css',
  '/games/winning-streak-rps/tv.js',
  '/games/winning-streak-rps/tv.css',
  '/manifest.webmanifest',
  '/icons/icon-192.png',
  '/icons/icon-512.png',
  '/icons/favicon-32.png',
  '/icons/apple-touch-icon.png',
];

self.addEventListener('install', (event) => {
  self.skipWaiting();
  event.waitUntil(
    caches
      .open(CACHE)
      .then((cache) => cache.addAll(CORE))
      .catch(() => {}),
  );
});

self.addEventListener('activate', (event) => {
  event.waitUntil(
    caches
      .keys()
      .then((keys) => Promise.all(keys.filter((k) => k !== CACHE).map((k) => caches.delete(k))))
      .then(() => self.clients.claim()),
  );
});

self.addEventListener('fetch', (event) => {
  const req = event.request;
  if (req.method !== 'GET') return;
  const url = new URL(req.url);
  if (url.origin !== self.location.origin) return;
  if (url.pathname.startsWith('/api/') || url.pathname.includes('/socket.io')) return; // live traffic

  if (req.mode === 'navigate') {
    event.respondWith(
      fetch(req)
        .then((res) => {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
          return res;
        })
        .catch(() => caches.match(req).then((r) => r || caches.match('/'))),
    );
    return;
  }

  event.respondWith(
    fetch(req)
      .then((res) => {
        if (res && res.ok) {
          const copy = res.clone();
          caches.open(CACHE).then((c) => c.put(req, copy)).catch(() => {});
        }
        return res;
      })
      .catch(() => caches.match(req)),
  );
});
