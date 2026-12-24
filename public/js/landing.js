// Marketing landing page interactions: mobile nav, header scroll state,
// reveal-on-scroll (respects prefers-reduced-motion), hero mock countdown, footer year.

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
