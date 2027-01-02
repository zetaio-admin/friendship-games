// Whisoo Dedicated Games Library Page (/games)
// - Desktop: Master-detail split workspace (select any game on left -> instant 4-card
//   visual briefing + host tips + full plain-English rules on right)
// - Mobile: Tap any game card -> swipe-to-dismiss bottom sheet with swipeable 4-card deck
// - Lists all 8 live games (hydrated from /api/games) + all 11 upcoming studio briefs as "Coming Soon"
import { detectBase, apiGet } from '/js/shared/conn.js';
import { initMarketingShell, esc, track } from '/js/shared/marketing-shell.js';
import { LIVE_GAME_ORDER, LIVE_GAMES, COMING_SOON_GAMES } from '/js/shared/catalog.js';
import { mountFlashcardDeck, plainRulesHTML } from '/js/shared/flashcards.js';

const { wireSheet } = initMarketingShell();
const gameSheet = wireSheet('game-sheet');

let selectedId = LIVE_GAME_ORDER[0];
let activeFilter = 'all';
let desktopDeckCleanup = null;
let mobileDeckCleanup = null;

function renderDesktopInspector(gameId) {
  const g = LIVE_GAMES[gameId];
  if (!g) return;
  const host = document.getElementById('desktop-inspector');
  if (!host) return;
  if (typeof desktopDeckCleanup === 'function') {
    desktopDeckCleanup();
    desktopDeckCleanup = null;
  }

  host.innerHTML = `
    <div class="inspector-head">
      <img class="game-emblem" src="/icons/games/${esc(g.id)}.svg" alt="" width="48" height="48" />
      <div>
        ${g.seriesTitle ? `<div class="mono-num" style="font-size:11px;color:var(--brass);letter-spacing:0.08em;text-transform:uppercase;margin-bottom:2px">${esc(g.seriesTitle)}</div>` : ''}
        <h2>${esc(g.title)}</h2>
        <div class="mono-num" style="font-size:12px;color:var(--tungsten)">${esc(g.players)} · ${esc(g.time)} · ${esc(g.energy)}</div>
      </div>
    </div>
    <p style="margin:0 0 14px;font-size:14.5px;color:var(--chalk-soft)">${esc(g.hook)}</p>
    <div id="desktop-fc-host"></div>
    <div class="inspector-tips">
      <h4>Host tips for the room</h4>
      <ul>${g.hostTips.map((tip) => `<li>${esc(tip)}</li>`).join('')}</ul>
    </div>
    <details style="margin:12px 0 16px">
      <summary style="cursor:pointer;font-weight:600;font-size:14px;color:var(--brass)">Full plain-English rules</summary>
      <div style="margin-top:10px;font-size:14px;color:var(--chalk-soft)">${plainRulesHTML(g.id)}</div>
    </details>
    <div style="display:flex;gap:10px;flex-wrap:wrap">
      <button type="button" class="btn btn-brass" style="flex:1" data-inspector-trial>Host Tonight for Free</button>
      <a href="${esc(g.seoPath)}" class="btn btn-outline btn-sm">Full game page →</a>
    </div>`;

  const fcHost = document.getElementById('desktop-fc-host');
  if (fcHost) {
    const deck = mountFlashcardDeck(fcHost, g.id);
    desktopDeckCleanup = deck?.destroy || null;
  }
  host.querySelector('[data-inspector-trial]')?.addEventListener('click', () => {
    document.querySelector('[data-open-trial]')?.click();
  });
}

function openMobileSheet(gameId) {
  const g = LIVE_GAMES[gameId];
  if (!g) return;
  const titleEl = document.getElementById('sheet-game-title');
  const metaEl = document.getElementById('sheet-game-meta');
  const deckHost = document.getElementById('sheet-flashcard-host');
  const tipsHost = document.getElementById('sheet-tips-host');
  const rulesHost = document.getElementById('sheet-rules-host');
  const guideLink = document.getElementById('sheet-guide-link');

  if (titleEl) titleEl.textContent = g.title;
  if (metaEl) metaEl.textContent = `${g.players} · ${g.time} · ${g.energy}`;
  if (typeof mobileDeckCleanup === 'function') {
    mobileDeckCleanup();
    mobileDeckCleanup = null;
  }
  if (deckHost) {
    const deck = mountFlashcardDeck(deckHost, g.id);
    mobileDeckCleanup = deck?.destroy || null;
  }
  if (tipsHost) {
    tipsHost.innerHTML = `<h4>Host tips</h4><ul>${g.hostTips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>`;
  }
  if (rulesHost) rulesHost.innerHTML = plainRulesHTML(g.id);
  if (guideLink) guideLink.href = g.seoPath;
  gameSheet.open();
}

function renderLiveGames() {
  const grid = document.getElementById('live-games-list');
  if (!grid) return;
  const ids = LIVE_GAME_ORDER.filter((id) => activeFilter === 'all' || LIVE_GAMES[id].sizes.includes(activeFilter));
  if (!ids.includes(selectedId) && ids.length) selectedId = ids[0];

  grid.innerHTML = ids
    .map((id) => {
      const g = LIVE_GAMES[id];
      const active = id === selectedId;
      return `
        <button type="button" class="game-card ${active ? 'is-selected' : ''}" data-select-game="${id}">
          <div class="game-card-head">
            <img class="game-emblem" src="/icons/games/${id}.svg" alt="" width="44" height="44" />
            ${g.seriesTitle ? `<span class="game-badge-featured">${esc(g.seriesTitle)}</span>` : g.featured ? '<span class="game-badge-featured">Host favorite</span>' : ''}
          </div>
          <h3>${esc(g.title)}</h3>
          <p>${esc(g.hook)}</p>
          <div class="meta-pills">
            <span class="meta-pill">${esc(g.players)}</span>
            <span class="meta-pill">${esc(g.time)}</span>
            <span class="meta-pill">${esc(g.energy)}</span>
          </div>
          <div class="game-card-foot">
            <span>${esc(g.bestFor)}</span>
            <span>Explain →</span>
          </div>
        </button>`;
    })
    .join('');

  grid.querySelectorAll('[data-select-game]').forEach((btn) => {
    btn.addEventListener('click', () => {
      selectedId = btn.dataset.selectGame;
      track('game_select', selectedId);
      renderLiveGames();
      if (window.innerWidth < 981) {
        openMobileSheet(selectedId);
      } else {
        renderDesktopInspector(selectedId);
      }
    });
  });

  if (window.innerWidth >= 981) {
    renderDesktopInspector(selectedId);
  }
}

function renderComingSoon() {
  const grid = document.getElementById('coming-soon-grid');
  if (!grid) return;
  grid.innerHTML = COMING_SOON_GAMES.map(
    (g) => `
      <article class="soon-card">
        <div class="game-card-head">
          <span class="game-badge-soon">Coming soon</span>
          <span class="mono-num" style="font-size:11px;color:var(--tungsten)">${esc(g.players)}</span>
        </div>
        <h3>${esc(g.title)}</h3>
        <p>${esc(g.hook)}</p>
        <div class="meta-pills">
          <span class="meta-pill">${esc(g.time)}</span>
          <span class="meta-pill">${esc(g.energy)}</span>
        </div>
      </article>`,
  ).join('');
}

document.querySelectorAll('[data-game-filter]').forEach((btn) => {
  btn.addEventListener('click', () => {
    activeFilter = btn.dataset.gameFilter || 'all';
    document.querySelectorAll('[data-game-filter]').forEach((b) => b.setAttribute('aria-selected', String(b === btn)));
    renderLiveGames();
  });
});

renderLiveGames();
renderComingSoon();

// Hydrate live game count dynamically
(async () => {
  try {
    const base = await detectBase();
    const r = await apiGet(base, '/games');
    const count = Array.isArray(r.json?.games) ? r.json.games.length : LIVE_GAME_ORDER.length;
    const allBtn = document.getElementById('games-filter-all');
    if (allBtn && count) allBtn.textContent = `All live (${count})`;
  } catch {}
})();
