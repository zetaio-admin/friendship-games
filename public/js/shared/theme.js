// Shared Whisoo Theme Controller ("ON-AIR STUDIO" Dark <-> "STUDIO DAYLIGHT" Light)
// Persists in localStorage (`whisoo_theme`), syncs across tabs, swaps dark/light
// containerless Dual-OO marks, and drives every [data-theme-toggle] button.

const STORAGE_KEY = 'whisoo_theme';

export const THEME_ICONS = {
  // Show sun icon when currently dark (clicking switches to Light)
  sun: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><circle cx="12" cy="12" r="4"/><path d="M12 2v2"/><path d="M12 20v2"/><path d="m4.93 4.93 1.41 1.41"/><path d="m17.66 17.66 1.41 1.41"/><path d="M2 12h2"/><path d="M20 12h2"/><path d="m6.34 17.66-1.41 1.41"/><path d="m19.07 4.93-1.41 1.41"/></svg>',
  // Show moon icon when currently light (clicking switches to Dark)
  moon: '<svg width="17" height="17" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true"><path d="M21 12.79A9 9 0 1 1 11.21 3 7 7 0 0 0 21 12.79z"/></svg>',
};

export function getTheme() {
  const attr = document.documentElement.dataset.theme;
  if (attr === 'light' || attr === 'dark') return attr;
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (saved === 'light' || saved === 'dark') return saved;
  } catch {}
  return 'dark';
}

export function themeIconFor(mode = getTheme()) {
  return mode === 'light' ? THEME_ICONS.moon : THEME_ICONS.sun;
}

export function themeLabelFor(mode = getTheme()) {
  return mode === 'light' ? 'Switch to dark mode' : 'Switch to light mode';
}

export function syncThemeDom(mode = getTheme()) {
  document.documentElement.dataset.theme = mode;
  document.documentElement.style.colorScheme = mode;

  const meta = document.querySelector('meta[name="theme-color"]');
  if (meta) meta.setAttribute('content', mode === 'light' ? '#F5F0E6' : '#0C0B0A');

  // Swap containerless brand marks between dark-ground (chalk ring) and light-ground (obsidian ring)
  document.querySelectorAll('img[src*="whisoo-mark"]').forEach((img) => {
    if (img.hasAttribute('data-theme-static')) return;
    const target = mode === 'light' ? '/icons/whisoo-mark-light.svg' : '/icons/whisoo-mark.svg';
    if (img.getAttribute('src') !== target) img.setAttribute('src', target);
  });

  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    const label = themeLabelFor(mode);
    btn.setAttribute('aria-label', label);
    btn.setAttribute('title', label);
    btn.setAttribute('aria-pressed', String(mode === 'light'));
    const icoSlot = btn.querySelector('[data-theme-ico]');
    if (icoSlot) icoSlot.innerHTML = themeIconFor(mode);
    else btn.innerHTML = themeIconFor(mode);
    const txtSlot = btn.querySelector('[data-theme-text]');
    if (txtSlot) txtSlot.textContent = mode === 'light' ? 'Dark' : 'Light';
  });
}

export function setTheme(mode) {
  const next = mode === 'light' ? 'light' : 'dark';
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {}
  syncThemeDom(next);
  return next;
}

export function toggleTheme() {
  return setTheme(getTheme() === 'light' ? 'dark' : 'light');
}

let wired = false;
export function initTheme() {
  syncThemeDom(getTheme());
  if (wired) return;
  wired = true;

  // Delegated click listener works across dynamic SPA re-renders (Host, Admin, TV, Phone)
  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('[data-theme-toggle]');
    if (!btn) return;
    e.preventDefault();
    toggleTheme();
  });

  // Keep open tabs on the same origin in sync
  window.addEventListener('storage', (e) => {
    if (e.key === STORAGE_KEY && (e.newValue === 'light' || e.newValue === 'dark')) {
      syncThemeDom(e.newValue);
    }
  });
}

// Re-sync newly rendered DOM chunks (e.g. after innerHTML replacement)
export function refreshThemeUi() {
  syncThemeDom(getTheme());
}
