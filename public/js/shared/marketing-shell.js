// Shared shell for Whisoo marketing pages (/, /pricing, /games):
// - Translucent broadcast header scroll state & play.whisoo.com apex link routing
// - 1:1 pointer drag swipe-to-dismiss bottom sheets
// - Live POST /api/trial/claim signup with typo suggestions, smart Open-Inbox button
//   (Gmail/Outlook/Yahoo/iCloud/Proton + iOS message://, never mailto:), and analytics
import { detectBase, apiPost } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';

export const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

export function track(event, target = '') {
  try {
    if (typeof window.whisooTrack === 'function') window.whisooTrack(event, target);
  } catch {}
}

export function initMarketingShell() {
  initTheme();

  // Route host/join buttons to play.whisoo.com when on whisoo.com
  const onWhisooApex = /^(www\.)?whisoo\.com$/i.test(location.hostname);
  if (onWhisooApex) {
    document.querySelectorAll('[data-app-href]').forEach((el) => {
      el.setAttribute('href', 'https://play.whisoo.com' + el.dataset.appHref);
    });
  }

  // Header scroll elevation
  const header = document.getElementById('site-header');
  const syncScroll = () => {
    if (header) header.classList.toggle('is-scrolled', window.scrollY > 8);
  };
  window.addEventListener('scroll', syncScroll, { passive: true });
  syncScroll();

  // Toast helper
  const toastHost = document.getElementById('toast-host');
  let toastTimer = null;
  function showToast(msg) {
    if (!toastHost || !msg) return;
    toastHost.textContent = msg;
    toastHost.classList.add('is-visible');
    clearTimeout(toastTimer);
    toastTimer = setTimeout(() => toastHost.classList.remove('is-visible'), 3000);
  }

  // Swipe-to-dismiss bottom sheets
  function wireSheet(backdropId, onClose) {
    const backdrop = document.getElementById(backdropId);
    if (!backdrop) return { open: () => {}, close: () => {} };
    const panel = backdrop.querySelector('.sheet-panel');
    const handle = backdrop.querySelector('.sheet-handle');
    let startY = 0;
    let currentDy = 0;
    let dragging = false;

    function open() {
      backdrop.classList.add('is-open');
      backdrop.setAttribute('aria-hidden', 'false');
      document.body.classList.add('sheet-open');
    }
    function close() {
      backdrop.classList.remove('is-open');
      backdrop.setAttribute('aria-hidden', 'true');
      document.body.classList.remove('sheet-open');
      if (panel) {
        panel.style.transform = '';
        panel.style.transition = '';
      }
      if (typeof onClose === 'function') onClose();
    }

    backdrop.addEventListener('click', (e) => {
      if (e.target === backdrop) close();
    });
    backdrop.querySelectorAll('[data-close-sheet]').forEach((btn) => btn.addEventListener('click', close));
    document.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' && backdrop.classList.contains('is-open')) close();
    });

    const dragTarget = handle || panel;
    if (dragTarget && panel) {
      dragTarget.addEventListener('pointerdown', (e) => {
        if (window.innerWidth >= 768) return;
        if (panel.scrollTop > 0 && e.target !== handle) return;
        dragging = true;
        startY = e.clientY;
        currentDy = 0;
        panel.style.transition = 'none';
        dragTarget.setPointerCapture?.(e.pointerId);
      });
      dragTarget.addEventListener('pointermove', (e) => {
        if (!dragging) return;
        currentDy = Math.max(0, e.clientY - startY);
        panel.style.transform = `translateY(${currentDy}px)`;
      });
      const endDrag = () => {
        if (!dragging) return;
        dragging = false;
        panel.style.transition = '';
        if (currentDy > 100) close();
        else panel.style.transform = '';
      };
      dragTarget.addEventListener('pointerup', endDrag);
      dragTarget.addEventListener('pointercancel', endDrag);
    }

    return { open, close, el: backdrop };
  }

  // Smart Open-Inbox button (never uses mailto: which opens a Compose draft!)
  function inboxActionForEmail(email) {
    const domain = String(email || '').trim().toLowerCase().split('@')[1] || '';
    const isIOS = /iPhone|iPad|iPod/i.test(navigator.userAgent);
    const providers = {
      'gmail.com': { label: 'Open Gmail ↗', url: 'https://mail.google.com/mail/u/0/#search/from%3Awhisoo' },
      'googlemail.com': { label: 'Open Gmail ↗', url: 'https://mail.google.com/mail/u/0/#search/from%3Awhisoo' },
      'outlook.com': { label: 'Open Outlook ↗', url: 'https://outlook.live.com/mail/0/' },
      'hotmail.com': { label: 'Open Outlook ↗', url: 'https://outlook.live.com/mail/0/' },
      'live.com': { label: 'Open Outlook ↗', url: 'https://outlook.live.com/mail/0/' },
      'yahoo.com': { label: 'Open Yahoo Mail ↗', url: 'https://mail.yahoo.com/' },
      'icloud.com': { label: 'Open iCloud Mail ↗', url: isIOS ? 'message://' : 'https://www.icloud.com/mail/' },
      'me.com': { label: 'Open iCloud Mail ↗', url: isIOS ? 'message://' : 'https://www.icloud.com/mail/' },
      'proton.me': { label: 'Open Proton Mail ↗', url: 'https://mail.proton.me/' },
      'protonmail.com': { label: 'Open Proton Mail ↗', url: 'https://mail.proton.me/' },
    };
    if (providers[domain]) return providers[domain];
    if (isIOS) return { label: 'Open Apple Mail ↗', url: 'message://' };
    return null;
  }

  // Persistent client device ID for trial anti-abuse
  function getDeviceId() {
    try {
      let id = localStorage.getItem('whisoo_did');
      if (!id) {
        id = (crypto.randomUUID?.() || `${Date.now()}-${Math.random().toString(36).slice(2)}`).slice(0, 48);
        localStorage.setItem('whisoo_did', id);
      }
      return id;
    } catch {
      return '';
    }
  }

  // Common email typo helper
  const TYPO_MAP = {
    'gmial.com': 'gmail.com',
    'gamil.com': 'gmail.com',
    'gmal.com': 'gmail.com',
    'gmail.con': 'gmail.com',
    'outlok.com': 'outlook.com',
    'hotmial.com': 'hotmail.com',
    'yaho.com': 'yahoo.com',
    'icloud.con': 'icloud.com',
  };

  // Wire Free Trial Sheet (#trial-sheet)
  const trialSheet = wireSheet('trial-sheet');
  const step1 = document.getElementById('trial-step-1');
  const step2 = document.getElementById('trial-step-2');
  const form = document.getElementById('trial-form');
  const emailInput = document.getElementById('trial-email');
  const hpInput = document.getElementById('trial-website');
  const optInInput = document.getElementById('trial-optin');
  const errEl = document.getElementById('trial-email-error');
  const typoHint = document.getElementById('trial-typo-hint');
  const typoSug = document.getElementById('trial-typo-suggestion');
  const typoApply = document.getElementById('trial-typo-apply');
  const submitBtn = document.getElementById('trial-submit-btn');
  const confirmedEmailEl = document.getElementById('trial-confirmed-email');
  const inboxBtn = document.getElementById('trial-inbox-btn');
  const inboxFallback = document.getElementById('trial-inbox-fallback');
  const resendBtn = document.getElementById('trial-resend');
  const changeEmailBtn = document.getElementById('trial-change-email');

  let lastClaimEmail = '';
  let lastSource = 'direct';
  let busy = false;

  const showErr = (msg) => {
    if (!errEl) return;
    errEl.textContent = msg;
    errEl.classList.toggle('is-visible', !!msg);
  };

  emailInput?.addEventListener('blur', () => {
    const val = (emailInput.value || '').trim();
    const parts = val.split('@');
    if (parts.length === 2 && TYPO_MAP[parts[1].toLowerCase()]) {
      const fixed = `${parts[0]}@${TYPO_MAP[parts[1].toLowerCase()]}`;
      if (typoSug) typoSug.textContent = fixed;
      if (typoHint) typoHint.classList.add('is-visible');
      if (typoApply) {
        typoApply.onclick = () => {
          emailInput.value = fixed;
          typoHint.classList.remove('is-visible');
        };
      }
    } else if (typoHint) {
      typoHint.classList.remove('is-visible');
    }
  });

  function openTrialSheet(source = 'cta') {
    lastSource = source || 'cta';
    if (step1) step1.hidden = false;
    if (step2) step2.hidden = true;
    showErr('');
    trialSheet.open();
    track('trial_open', lastSource);
  }

  async function submitTrialClaim(email, isResend = false) {
    if (busy) return;
    busy = true;
    if (submitBtn) {
      submitBtn.disabled = true;
      submitBtn.textContent = isResend ? 'Resending…' : 'Sending link…';
    }
    showErr('');
    try {
      const base = await detectBase();
      const params = new URLSearchParams(location.search);
      const res = await apiPost(base, '/trial/claim', {
        email,
        website: hpInput?.value || '',
        marketingOptIn: !!optInInput?.checked,
        deviceId: getDeviceId(),
        source: lastSource,
        utmSource: params.get('utm_source') || '',
        utmMedium: params.get('utm_medium') || '',
        utmCampaign: params.get('utm_campaign') || '',
        utmContent: params.get('utm_content') || '',
        refCode: params.get('ref') || '',
      });
      if (!res.ok) {
        showErr(res.error || 'Could not send your trial link right now. Please check your email and try again.');
        return;
      }
      lastClaimEmail = email;
      if (confirmedEmailEl) confirmedEmailEl.textContent = email;
      const inbox = inboxActionForEmail(email);
      if (inboxBtn && inboxFallback) {
        if (inbox) {
          inboxBtn.textContent = inbox.label;
          inboxBtn.href = inbox.url;
          inboxBtn.hidden = false;
          inboxFallback.hidden = true;
        } else {
          inboxBtn.hidden = true;
          inboxFallback.hidden = false;
        }
      }
      if (step1) step1.hidden = true;
      if (step2) step2.hidden = false;
      if (isResend) showToast('Link re-sent — check your inbox.');
      else track('trial_claimed', lastSource);
    } finally {
      busy = false;
      if (submitBtn) {
        submitBtn.disabled = false;
        submitBtn.textContent = 'Email My 1-Click Host Link';
      }
    }
  }

  form?.addEventListener('submit', (e) => {
    e.preventDefault();
    const email = (emailInput?.value || '').trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
      showErr('Enter a valid email address like alex@gmail.com.');
      return;
    }
    submitTrialClaim(email, false);
  });

  resendBtn?.addEventListener('click', () => {
    if (lastClaimEmail) submitTrialClaim(lastClaimEmail, true);
  });

  changeEmailBtn?.addEventListener('click', () => {
    if (step1) step1.hidden = false;
    if (step2) step2.hidden = true;
    showErr('');
  });

  document.querySelectorAll('[data-open-trial]').forEach((btn) => {
    btn.addEventListener('click', () => openTrialSheet(btn.dataset.openTrial || 'cta'));
  });

  return { wireSheet, openTrialSheet, showToast };
}
