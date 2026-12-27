// Marketing landing page interactions: mobile nav, header scroll state,
// reveal-on-scroll (respects prefers-reduced-motion), hero mock countdown,
// live game shelf from /api/games, footer year.
import { detectBase, apiGet } from '/js/shared/conn.js';

const header = document.getElementById('site-header');
const toggle = document.getElementById('nav-toggle');
const nav = document.getElementById('site-nav');
const reducedMotion = () => window.matchMedia('(prefers-reduced-motion: reduce)').matches;

// ---------------------------------------------------------------------------
// Mobile navigation
// ---------------------------------------------------------------------------

function setNav(open) {
  document.body.classList.toggle('nav-open', open);
  if (toggle) {
    toggle.setAttribute('aria-expanded', String(open));
    toggle.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  }
}

if (toggle && nav) {
  toggle.addEventListener('click', () => setNav(!document.body.classList.contains('nav-open')));
  nav.addEventListener('click', (e) => {
    if (e.target.closest('a')) setNav(false);
  });
  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && document.body.classList.contains('nav-open')) {
      setNav(false);
      toggle.focus();
    }
  });
  document.addEventListener('click', (e) => {
    if (document.body.classList.contains('nav-open') && !e.target.closest('.site-header')) setNav(false);
  });
  window.addEventListener('resize', () => {
    if (window.innerWidth > 900 && document.body.classList.contains('nav-open')) setNav(false);
  });
}

// ---------------------------------------------------------------------------
// Header scroll state
// ---------------------------------------------------------------------------

if (header) {
  const onScroll = () => header.classList.toggle('scrolled', window.scrollY > 8);
  onScroll();
  window.addEventListener('scroll', onScroll, { passive: true });
}

// ---------------------------------------------------------------------------
// Reveal on scroll
// ---------------------------------------------------------------------------

const revealEls = Array.from(document.querySelectorAll('[data-reveal]'));
if ('IntersectionObserver' in window && !reducedMotion()) {
  const io = new IntersectionObserver(
    (entries) => {
      for (const entry of entries) {
        if (entry.isIntersecting) {
          entry.target.classList.add('in-view');
          io.unobserve(entry.target);
        }
      }
    },
    { threshold: 0.1, rootMargin: '0px 0px -36px 0px' },
  );
  revealEls.forEach((el) => io.observe(el));
} else {
  revealEls.forEach((el) => el.classList.add('in-view'));
}

// ---------------------------------------------------------------------------
// Hero mock TV countdown (purely decorative)
// ---------------------------------------------------------------------------

const timerEl = document.getElementById('mock-timer');
if (timerEl && !reducedMotion()) {
  const START = 12 * 60 + 48;
  let secs = START;
  setInterval(() => {
    if (document.hidden) return;
    secs = secs <= 0 ? START : secs - 1;
    const m = String(Math.floor(secs / 60)).padStart(2, '0');
    const s = String(secs % 60).padStart(2, '0');
    timerEl.textContent = `${m}:${s}`;
  }, 1000);
}

// ---------------------------------------------------------------------------
// Game shelf — hydrated from the server's game registry (/api/games) so any
// game added to src/games.js appears here automatically. The static HTML
// inside #game-shelf is the no-JS / offline fallback.
// ---------------------------------------------------------------------------

const ACCENT_FALLBACK = '#9a8cff';
// Engine metadata still carries the old broadcast accents; map them to the
// Midnight Studio palette so the shelf stays on-theme.
const ACCENT_MAP = { '#e5484d': '#f0645f', '#e8b85a': '#9a8cff', '#6a94ff': '#60a5fa', '#ff5436': '#f0645f' };
const escHtml = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
const safeAccent = (c) => {
  const v = String(c || '').toLowerCase();
  if (ACCENT_MAP[v]) return ACCENT_MAP[v];
  return /^#[0-9a-fA-F]{3,8}$/.test(v) ? v : ACCENT_FALLBACK;
};

function shelfMoreCard() {
  return `<article class="shelf-card shelf-more">
    <div class="shelf-top"><span class="shelf-num">Next on the shelf</span><span class="pill pill-soon">In the lab</span></div>
    <h3>More games on the way</h3>
    <p class="shelf-tag">Same room, same TV, same points.</p>
    <p class="shelf-desc">Friendship Games is a platform, not a single title. New games plug into sessions, phones, the TV stage and global points — when they’re added, they show up right here.</p>
    <div class="shelf-foot"><span class="shelf-meta"><svg class="ico" aria-hidden="true"><use href="#i-spark" /></svg>Built to grow</span></div>
  </article>`;
}

function shelfCard(game, index) {
  const isVirus = game.id === 'virus';
  const num = String(index + 1).padStart(2, '0');
  const metas = [];
  if (game.playersLabel) {
    metas.push(`<span class="shelf-meta"><svg class="ico" aria-hidden="true"><use href="#i-users" /></svg>${escHtml(game.playersLabel)}</span>`);
  } else if (game.minPlayers) {
    const range = game.maxPlayers != null ? `${escHtml(game.minPlayers)}–${escHtml(game.maxPlayers)}` : `${escHtml(game.minPlayers)}+`;
    metas.push(`<span class="shelf-meta"><svg class="ico" aria-hidden="true"><use href="#i-users" /></svg>${range} players</span>`);
  }
  if (game.durationLabel) {
    metas.push(`<span class="shelf-meta"><svg class="ico" aria-hidden="true"><use href="#i-clock" /></svg>${escHtml(game.durationLabel)}</span>`);
  }
  const link = isVirus
    ? `<a class="link-arrow" href="#virus">How it plays<svg class="ico" aria-hidden="true"><use href="#i-arrow" /></svg></a>`
    : `<a class="link-arrow" href="/play">Join a game<svg class="ico" aria-hidden="true"><use href="#i-arrow" /></svg></a>`;
  return `<article class="shelf-card" style="--gc: ${safeAccent(game.accent)}">
    <div class="shelf-top"><span class="shelf-num">Game ${num}</span><span class="pill">Playable now</span></div>
    <h3>${escHtml(game.title)}</h3>
    ${game.tagline ? `<p class="shelf-tag">${escHtml(game.tagline)}</p>` : ''}
    <p class="shelf-desc">${escHtml(game.description || '')}</p>
    <div class="shelf-foot">${metas.join('')}${link}</div>
  </article>`;
}

async function hydrateGameShelf() {
  const shelf = document.getElementById('game-shelf');
  if (!shelf) return;
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/games');
    const games = res.ok && res.json && Array.isArray(res.json.games) ? res.json.games : null;
    if (!games || !games.length) return; // keep the server-rendered fallback card
    shelf.innerHTML = games.map(shelfCard).join('') + shelfMoreCard();
  } catch {
    /* static fallback stays in place */
  }
}
hydrateGameShelf();

// ---------------------------------------------------------------------------
// Pricing & Pass checkout wiring (hydrates checkout URLs from /api/billing/plans)
// ---------------------------------------------------------------------------

let livePlans = {};
function applyPricingVisibility(enabled) {
  document.querySelectorAll('[data-pricing-only]').forEach((el) => {
    el.hidden = !enabled;
  });
  document.querySelectorAll('[data-pricing-off]').forEach((el) => {
    el.hidden = !!enabled;
  });
}

async function hydrateBillingPlans() {
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/billing/plans');
    const enabled = !!(res.ok && res.json && res.json.pricingEnabled);
    applyPricingVisibility(enabled);
    if (enabled && Array.isArray(res.json.plans)) {
      for (const p of res.json.plans) livePlans[p.id] = p;
    }
  } catch {
    applyPricingVisibility(false);
  }
}
hydrateBillingPlans();

const passModal = document.getElementById('pass-modal');
const passModalTitle = document.getElementById('pass-modal-title');
const passModalBadge = document.getElementById('pass-modal-badge');
const passModalCopy = document.getElementById('pass-modal-copy');
const passModalClose = document.getElementById('pass-modal-close');

function closePassModal() {
  if (passModal) passModal.hidden = true;
}
if (passModalClose) passModalClose.addEventListener('click', closePassModal);
if (passModal) {
  passModal.addEventListener('click', (e) => {
    if (e.target === passModal) closePassModal();
  });
}
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape' && passModal && !passModal.hidden) closePassModal();
});

document.addEventListener('click', (e) => {
  const trigger = e.target.closest?.('[data-buy-plan]');
  if (!trigger) return;
  const planId = trigger.dataset.buyPlan;
  const plan = livePlans[planId];
  if (plan && plan.checkoutUrl) {
    e.preventDefault();
    window.location.href = plan.checkoutUrl;
    return;
  }
  if (trigger.tagName === 'BUTTON' || trigger.getAttribute('href') === '#pricing') {
    e.preventDefault();
    if (passModal) {
      if (passModalBadge) passModalBadge.textContent = plan ? `${plan.priceLabel} · ${plan.cadence}` : 'Prepaid pass';
      if (passModalTitle) passModalTitle.textContent = plan ? plan.name : 'Game Night Pass';
      if (passModalCopy) {
        passModalCopy.textContent =
          'Self-serve checkout activates as soon as Stripe or Lemon Squeezy links are configured. Already have a host creation key? Open the host dashboard to start your room right away.';
      }
      passModal.hidden = false;
    }
  }
});

// ---------------------------------------------------------------------------
// Footer year
// ---------------------------------------------------------------------------

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());

// ---------------------------------------------------------------------------
// FAQ: one open at a time keeps the section tidy
// ---------------------------------------------------------------------------

const faqItems = Array.from(document.querySelectorAll('.faq-list details'));
faqItems.forEach((d) => {
  d.addEventListener('toggle', () => {
    if (!d.open) return;
    for (const other of faqItems) {
      if (other !== d && other.open) other.open = false;
    }
  });
});
