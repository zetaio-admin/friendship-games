// Shared accessible ? tooltip / popover for ON-AIR STUDIO (desktop hover/focus + mobile tap).
// Zero dependencies, viewport-clamped so tooltips never clip on 320px-390px phones.
import { esc } from '/js/shared/util.js';

let initialized = false;
let popEl = null;
let activeBtn = null;
let hideTimer = 0;
let openedAt = 0;
let openedViaPointer = false;

/** Render a compact inline `?` button next to a label or heading. */
export function tipBtn(text, about = 'More info') {
  if (!text) return '';
  return `<button type="button" class="tip-btn" data-tip="${esc(text)}" aria-label="${esc(about)}" aria-expanded="false">?</button>`;
}

function ensurePopover() {
  if (popEl && popEl.isConnected) return popEl;
  popEl = document.createElement('div');
  popEl.id = 'whisoo-tip';
  popEl.className = 'tip-pop';
  popEl.setAttribute('role', 'tooltip');
  popEl.hidden = true;
  document.body.appendChild(popEl);
  popEl.addEventListener('mouseenter', () => {
    if (hideTimer) clearTimeout(hideTimer);
  });
  popEl.addEventListener('mouseleave', () => scheduleHide());
  return popEl;
}

function positionPopover(btn) {
  if (!popEl || !btn || !btn.isConnected) return;
  const r = btn.getBoundingClientRect();
  const pad = 12;
  const gap = 8;
  popEl.style.left = '0px';
  popEl.style.top = '0px';
  const pw = popEl.offsetWidth;
  const ph = popEl.offsetHeight;

  let left = r.left + r.width / 2 - pw / 2;
  left = Math.max(pad, Math.min(window.innerWidth - pw - pad, left));

  let top = r.top - ph - gap;
  if (top < pad) top = r.bottom + gap;
  if (top + ph > window.innerHeight - pad) top = Math.max(pad, window.innerHeight - ph - pad);

  popEl.style.left = `${Math.round(left)}px`;
  popEl.style.top = `${Math.round(top)}px`;
}

export function hideTip() {
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = 0;
  }
  if (activeBtn) {
    activeBtn.setAttribute('aria-expanded', 'false');
    activeBtn.removeAttribute('aria-describedby');
    activeBtn = null;
  }
  if (popEl) popEl.hidden = true;
}

function scheduleHide() {
  if (hideTimer) clearTimeout(hideTimer);
  hideTimer = setTimeout(hideTip, 130);
}

function showTip(btn, viaPointer = false) {
  const text = btn?.dataset?.tip;
  if (!text) return;
  if (hideTimer) {
    clearTimeout(hideTimer);
    hideTimer = 0;
  }
  const pop = ensurePopover();
  const isNew = activeBtn !== btn || pop.hidden;
  if (activeBtn && activeBtn !== btn) {
    activeBtn.setAttribute('aria-expanded', 'false');
    activeBtn.removeAttribute('aria-describedby');
  }
  activeBtn = btn;
  if (isNew) {
    openedAt = Date.now();
    openedViaPointer = viaPointer;
  }
  pop.textContent = text;
  pop.hidden = false;
  btn.setAttribute('aria-expanded', 'true');
  btn.setAttribute('aria-describedby', pop.id);
  positionPopover(btn);
}

/** Attach delegated listeners once per document. Safe to call multiple times. */
export function initTooltips() {
  if (initialized || typeof document === 'undefined') return;
  initialized = true;

  // Prevent <label> wrappers from stealing focus onto their child <input> when tapping `?`.
  document.addEventListener('pointerdown', (e) => {
    const btn = e.target.closest?.('.tip-btn[data-tip]');
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
    }
  });

  document.addEventListener('click', (e) => {
    const btn = e.target.closest?.('.tip-btn[data-tip]');
    if (btn) {
      e.preventDefault();
      e.stopPropagation();
      const alreadyOpen = activeBtn === btn && popEl && !popEl.hidden;
      const justHovered = openedViaPointer && Date.now() - openedAt < 400;
      if (alreadyOpen && !justHovered) hideTip();
      else showTip(btn, false);
      return;
    }
    if (activeBtn && !e.target.closest?.('#whisoo-tip')) hideTip();
  });

  document.addEventListener(
    'pointerenter',
    (e) => {
      if (e.pointerType === 'touch') return;
      const btn = e.target.closest?.('.tip-btn[data-tip]');
      if (btn) showTip(btn, true);
    },
    true,
  );

  document.addEventListener(
    'pointerleave',
    (e) => {
      if (e.pointerType === 'touch') return;
      const btn = e.target.closest?.('.tip-btn[data-tip]');
      if (btn && btn === activeBtn && openedViaPointer) scheduleHide();
    },
    true,
  );

  document.addEventListener('focusin', (e) => {
    const btn = e.target.closest?.('.tip-btn[data-tip]');
    if (btn) showTip(btn, false);
  });

  document.addEventListener('focusout', (e) => {
    if (e.target === activeBtn && openedViaPointer) scheduleHide();
  });

  document.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && activeBtn) hideTip();
  });

  window.addEventListener('scroll', () => { if (activeBtn) hideTip(); }, { passive: true, capture: true });
  window.addEventListener('resize', () => { if (activeBtn) positionPopover(activeBtn); }, { passive: true });
}
