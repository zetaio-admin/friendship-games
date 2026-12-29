// Whisoo App-Wide Internationalization (i18n) Engine
// Supports 7 languages: en, fr, zh, es, ko, ja, pt
// Auto-detects from ?lang= -> localStorage('whisoo_lang') -> navigator.languages -> 'en'
// Provides:
//   1) Explicit key lookup t(key, vars) & data-i18n attributes
//   2) Localized game metadata tGame(gameId, field, fallback)
//   3) Lossless WeakMap DOM phrase & pattern translation across SPA & in-game views
//   4) Auto-mounted compact language switcher beside [data-theme-toggle]

const STORAGE_KEY = 'whisoo_lang';

export const SUPPORTED_LANGS = [
  { code: 'en', label: 'English', short: 'EN' },
  { code: 'fr', label: 'Français', short: 'FR' },
  { code: 'zh', label: '中文', short: '中文' },
  { code: 'es', label: 'Español', short: 'ES' },
  { code: 'ko', label: '한국어', short: '한국어' },
  { code: 'ja', label: '日本語', short: '日本語' },
  { code: 'pt', label: 'Português', short: 'PT' },
];

const SUPPORTED_SET = new Set(SUPPORTED_LANGS.map((l) => l.code));

const localeCache = new Map();
const listeners = new Set();
const ORIGINAL_TEXT = new WeakMap();
const ORIGINAL_ATTR = new WeakMap();

let currentLang = 'en';
let initialized = false;
let observer = null;
let pendingFrame = 0;
let applyingDom = false;

export function normalizeLang(raw) {
  const s = String(raw || '').trim().toLowerCase().replace(/_/g, '-');
  if (!s) return '';
  if (SUPPORTED_SET.has(s)) return s;
  const base = s.split('-')[0];
  if (SUPPORTED_SET.has(base)) return base;
  return '';
}

export function detectInitialLang() {
  try {
    const qs = new URLSearchParams(location.search).get('lang');
    const fromUrl = normalizeLang(qs);
    if (fromUrl) {
      try {
        localStorage.setItem(STORAGE_KEY, fromUrl);
      } catch {}
      return fromUrl;
    }
  } catch {}
  try {
    const saved = normalizeLang(localStorage.getItem(STORAGE_KEY));
    if (saved) return saved;
  } catch {}
  try {
    const navList = Array.isArray(navigator.languages) && navigator.languages.length
      ? navigator.languages
      : [navigator.language];
    for (const candidate of navList) {
      const match = normalizeLang(candidate);
      if (match) return match;
    }
  } catch {}
  return 'en';
}

export function getLang() {
  return currentLang;
}

function buildLookup(loc) {
  if (!loc || loc._phraseMap) return loc;
  const map = new Map();
  const ciMap = new Map();
  const phrases = loc.phrases || {};
  for (const [k, v] of Object.entries(phrases)) {
    const norm = k.replace(/\s+/g, ' ').trim();
    map.set(norm, v);
    ciMap.set(norm.toLowerCase(), v);
  }
  loc._phraseMap = map;
  loc._phraseCiMap = ciMap;
  return loc;
}

export async function loadLocale(code) {
  const lang = normalizeLang(code) || 'en';
  if (localeCache.has(lang)) return localeCache.get(lang);
  try {
    const mod = await import(`/js/shared/locales/${lang}.js?v=66`);
    const loc = buildLookup(mod.default || mod);
    localeCache.set(lang, loc);
    return loc;
  } catch {
    if (lang !== 'en') return loadLocale('en');
    const empty = buildLookup({ keys: {}, games: {}, phrases: {}, patterns: [] });
    localeCache.set('en', empty);
    return empty;
  }
}

function activeLocale() {
  return localeCache.get(currentLang) || localeCache.get('en') || null;
}

function fallbackLocale() {
  return localeCache.get('en') || null;
}

function interpolate(str, vars) {
  if (!vars || typeof str !== 'string') return str;
  return str.replace(/\{(\w+)\}/g, (_, k) => (vars[k] != null ? String(vars[k]) : `{${k}}`));
}

export function t(key, vars, fallback = '') {
  const loc = activeLocale();
  const en = fallbackLocale();
  const raw = loc?.keys?.[key] ?? en?.keys?.[key] ?? fallback ?? key;
  return interpolate(String(raw), vars);
}

export function tGame(gameId, field, fallback = '') {
  if (!gameId) return fallback;
  const loc = activeLocale();
  const en = fallbackLocale();
  const val = loc?.games?.[gameId]?.[field] ?? en?.games?.[gameId]?.[field];
  return val || fallback;
}

export function translatePhrase(raw) {
  if (currentLang === 'en' || !raw || typeof raw !== 'string') return raw;
  const loc = activeLocale();
  if (!loc) return raw;
  const lead = raw.match(/^\s*/)?.[0] || '';
  const trail = raw.match(/\s*$/)?.[0] || '';
  const core = raw.slice(lead.length, raw.length - trail.length);
  if (!core || core.length > 260) return raw;
  const norm = core.replace(/\s+/g, ' ');

  let translated = loc._phraseMap?.get(norm);
  if (!translated) translated = loc._phraseCiMap?.get(norm.toLowerCase());

  if (!translated && Array.isArray(loc.patterns)) {
    for (const [re, repl] of loc.patterns) {
      if (re.test(norm)) {
        translated = typeof repl === 'function' ? norm.replace(re, repl) : norm.replace(re, repl);
        break;
      }
    }
  }
  if (!translated) return raw;
  return `${lead}${translated}${trail}`;
}

const SKIP_TAGS = new Set(['SCRIPT', 'STYLE', 'NOSCRIPT', 'TEXTAREA', 'CODE', 'PRE', 'SVG', 'TITLE']);

function shouldSkipElement(el) {
  if (!el || el.nodeType !== 1) return false;
  if (SKIP_TAGS.has(el.tagName)) return true;
  if (el.hasAttribute('data-no-i18n') || el.hasAttribute('data-lang-select')) return true;
  if (el.closest?.('[data-no-i18n], [data-lang-select]')) return true;
  return false;
}

function getAttrOriginals(el) {
  let rec = ORIGINAL_ATTR.get(el);
  if (!rec) {
    rec = {};
    ORIGINAL_ATTR.set(el, rec);
  }
  return rec;
}

export function applyI18nDom(root = document.body) {
  if (!root || typeof document === 'undefined') return;
  applyingDom = true;
  try {
    // 1. Explicit data-i18n attributes
    const scope = root.nodeType === 9 ? root : root;
    const explicit = scope.querySelectorAll?.('[data-i18n], [data-i18n-placeholder], [data-i18n-title], [data-i18n-aria]') || [];
    for (const el of explicit) {
      const k = el.getAttribute('data-i18n');
      if (k) {
        const rec = getAttrOriginals(el);
        if (rec._text == null) rec._text = el.textContent;
        const val = currentLang === 'en' ? (activeLocale()?.keys?.[k] || rec._text) : t(k, null, rec._text);
        if (el.textContent !== val) el.textContent = val;
      }
      const pk = el.getAttribute('data-i18n-placeholder');
      if (pk) {
        const rec = getAttrOriginals(el);
        if (rec.placeholder == null) rec.placeholder = el.getAttribute('placeholder') || '';
        const val = currentLang === 'en' ? (activeLocale()?.keys?.[pk] || rec.placeholder) : t(pk, null, rec.placeholder);
        if (el.getAttribute('placeholder') !== val) el.setAttribute('placeholder', val);
      }
      const tk = el.getAttribute('data-i18n-title');
      if (tk) {
        const rec = getAttrOriginals(el);
        if (rec.title == null) rec.title = el.getAttribute('title') || '';
        const val = currentLang === 'en' ? (activeLocale()?.keys?.[tk] || rec.title) : t(tk, null, rec.title);
        if (el.getAttribute('title') !== val) el.setAttribute('title', val);
      }
      const ak = el.getAttribute('data-i18n-aria');
      if (ak) {
        const rec = getAttrOriginals(el);
        if (rec['aria-label'] == null) rec['aria-label'] = el.getAttribute('aria-label') || '';
        const val = currentLang === 'en' ? (activeLocale()?.keys?.[ak] || rec['aria-label']) : t(ak, null, rec['aria-label']);
        if (el.getAttribute('aria-label') !== val) el.setAttribute('aria-label', val);
      }
    }

    // 2. Lossless WeakMap text-node phrase translation across SPA & game UIs
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT, null);
    let node;
    while ((node = walker.nextNode())) {
      const parent = node.parentElement;
      if (!parent || shouldSkipElement(parent)) continue;
      if (parent.hasAttribute('data-i18n')) continue;

      if (!ORIGINAL_TEXT.has(node)) {
        const initial = node.nodeValue || '';
        if (!initial.trim()) continue;
        ORIGINAL_TEXT.set(node, initial);
      }
      const orig = ORIGINAL_TEXT.get(node);
      if (orig == null) continue;

      const target = currentLang === 'en' ? orig : translatePhrase(orig);
      if (node.nodeValue !== target) {
        node.nodeValue = target;
      }
    }

    // 3. Placeholders on inputs without data-i18n-placeholder
    const inputs = scope.querySelectorAll?.('input[placeholder], textarea[placeholder]') || [];
    for (const el of inputs) {
      if (el.hasAttribute('data-i18n-placeholder') || shouldSkipElement(el)) continue;
      const rec = getAttrOriginals(el);
      if (rec.placeholder == null) rec.placeholder = el.getAttribute('placeholder') || '';
      const target = currentLang === 'en' ? rec.placeholder : translatePhrase(rec.placeholder);
      if (el.getAttribute('placeholder') !== target) el.setAttribute('placeholder', target);
    }

    // 4. Sync language select controls
    document.querySelectorAll('[data-lang-select]').forEach((sel) => {
      if (sel.value !== currentLang) sel.value = currentLang;
    });
  } finally {
    applyingDom = false;
  }
}

function scheduleDomApply() {
  if (pendingFrame || applyingDom) return;
  pendingFrame = requestAnimationFrame(() => {
    pendingFrame = 0;
    if (document.body) applyI18nDom(document.body);
  });
}

function ensureObserver() {
  if (observer || typeof MutationObserver === 'undefined' || !document.body) return;
  observer = new MutationObserver((mutations) => {
    if (applyingDom || currentLang === 'en') return;
    for (const m of mutations) {
      if (m.type === 'childList' && (m.addedNodes.length || m.removedNodes.length)) {
        scheduleDomApply();
        return;
      }
      if (m.type === 'characterData') {
        const node = m.target;
        const val = node.nodeValue || '';
        const orig = ORIGINAL_TEXT.get(node);
        // If app code programmatically replaced a text node with new English copy, update baseline
        if (orig != null && val !== translatePhrase(orig)) {
          ORIGINAL_TEXT.set(node, val);
          scheduleDomApply();
          return;
        }
      }
    }
  });
  observer.observe(document.body, { childList: true, subtree: true, characterData: true });
}

function ensureLangStyles() {
  if (typeof document === 'undefined' || document.getElementById('whisoo-i18n-style')) return;
  const st = document.createElement('style');
  st.id = 'whisoo-i18n-style';
  st.textContent = `
    .whisoo-lang-select {
      appearance: none;
      -webkit-appearance: none;
      height: 34px;
      padding: 0 22px 0 9px;
      border-radius: 5px;
      border: 1px solid var(--line-2, rgba(244, 239, 228, 0.24));
      background-color: var(--surface-2, rgba(30, 27, 24, 0.9));
      background-image: url("data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='10' height='6' viewBox='0 0 10 6'%3E%3Cpath fill='%23E6A83A' d='M1 1l4 4 4-4'/%3E%3C/svg%3E");
      background-repeat: no-repeat;
      background-position: right 7px center;
      color: var(--ink, #F4EFE4);
      font-family: var(--font-mono, ui-monospace, SFMono-Regular, Menlo, monospace);
      font-size: 0.72rem;
      font-weight: 700;
      letter-spacing: 0.04em;
      cursor: pointer;
      line-height: 1;
      flex-shrink: 0;
    }
    .whisoo-lang-select:hover {
      border-color: var(--accent, #E6A83A);
    }
    .whisoo-lang-select option {
      background: #161412;
      color: #F4EFE4;
    }
    :root[data-theme='light'] .whisoo-lang-select option {
      background: #FFFFFF;
      color: #12100E;
    }
    .whisoo-lang-float {
      position: fixed;
      top: 10px;
      right: 12px;
      z-index: 900;
    }
  `;
  document.head.appendChild(st);
}

function createLangSelectEl() {
  const sel = document.createElement('select');
  sel.className = 'whisoo-lang-select';
  sel.setAttribute('data-lang-select', '');
  sel.setAttribute('aria-label', 'Language');
  sel.title = 'Language';
  for (const item of SUPPORTED_LANGS) {
    const opt = document.createElement('option');
    opt.value = item.code;
    opt.textContent = item.short;
    opt.title = item.label;
    sel.appendChild(opt);
  }
  sel.value = currentLang;
  return sel;
}

export function mountLangPickers() {
  if (typeof document === 'undefined' || !document.body) return;
  // Do not clutter /admin or full-bleed embedded TV stage
  if (/\/admin\b/i.test(location.pathname)) return;
  const qs = new URLSearchParams(location.search);
  const isMeetTvEmbed = qs.get('embed') === 'meet' && /\/tv\b/i.test(location.pathname);
  if (isMeetTvEmbed) return;

  ensureLangStyles();

  // 1. Mount into explicit [data-lang-slot] containers
  document.querySelectorAll('[data-lang-slot]').forEach((slot) => {
    if (slot.querySelector('[data-lang-select]')) return;
    slot.appendChild(createLangSelectEl());
  });

  // 2. Mount beside visible [data-theme-toggle] buttons inside headers/topbars
  document.querySelectorAll('[data-theme-toggle]').forEach((btn) => {
    // Skip mobile-drawer full-width button if desktop header already has one inside same container
    if (btn.closest('.mobile-nav-actions')) return;
    const parent = btn.parentElement;
    if (!parent || parent.querySelector('[data-lang-select]')) return;
    parent.insertBefore(createLangSelectEl(), btn);
  });

  // 3. Sync values on all pickers
  document.querySelectorAll('[data-lang-select]').forEach((sel) => {
    if (sel.value !== currentLang) sel.value = currentLang;
  });
}

export function renderLangPickerHtml(extraClass = '') {
  const opts = SUPPORTED_LANGS.map(
    (l) => `<option value="${l.code}"${l.code === currentLang ? ' selected' : ''}>${l.short}</option>`,
  ).join('');
  return `<select class="whisoo-lang-select ${extraClass}" data-lang-select aria-label="Language" title="Language">${opts}</select>`;
}

export async function setLang(code, { persist = true, broadcast = true } = {}) {
  const next = normalizeLang(code) || 'en';
  currentLang = next;
  if (typeof document !== 'undefined') {
    document.documentElement.lang = next;
  }
  if (persist) {
    try {
      localStorage.setItem(STORAGE_KEY, next);
    } catch {}
  }
  await loadLocale('en');
  if (next !== 'en') {
    await loadLocale(next);
  }
  if (typeof document !== 'undefined' && document.body) {
    ensureObserver();
    mountLangPickers();
    applyI18nDom(document.body);
  }
  if (broadcast && typeof document !== 'undefined') {
    document.querySelectorAll('iframe').forEach((frame) => {
      try {
        frame.contentWindow?.postMessage({ type: 'whisoo:lang-change', lang: next }, location.origin);
      } catch {}
    });
  }
  for (const fn of listeners) {
    try {
      fn(next);
    } catch {}
  }
  return next;
}

export function onLangChange(fn) {
  if (typeof fn === 'function') listeners.add(fn);
  return () => listeners.delete(fn);
}

export function refreshLangUi() {
  mountLangPickers();
  if (currentLang !== 'en' && document.body) {
    applyI18nDom(document.body);
  }
}

export async function initI18n() {
  if (!initialized) {
    initialized = true;
    currentLang = detectInitialLang();
    if (typeof document !== 'undefined') {
      document.documentElement.lang = currentLang;
      document.addEventListener('change', (e) => {
        const sel = e.target?.closest?.('[data-lang-select]');
        if (!sel) return;
        setLang(sel.value);
      });
    }
    if (typeof window !== 'undefined') {
      window.addEventListener('storage', (e) => {
        if (e.key === STORAGE_KEY && e.newValue) {
          const next = normalizeLang(e.newValue);
          if (next && next !== currentLang) {
            setLang(next, { persist: false, broadcast: false });
          }
        }
      });
      window.addEventListener('message', (e) => {
        if (e.origin !== location.origin) return;
        if (e.data?.type === 'whisoo:lang-change' && e.data.lang) {
          const next = normalizeLang(e.data.lang);
          if (next && next !== currentLang) {
            setLang(next, { persist: false, broadcast: false });
          }
        }
      });
    }
  }
  await setLang(currentLang, { persist: false, broadcast: false });
  return currentLang;
}
