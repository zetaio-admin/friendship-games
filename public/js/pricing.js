// Whisoo Dedicated Pricing Page Controller (/pricing)
// - Hydrates checkout links & staging sandbox status from /api/billing/plans
// - 2-Tab switcher: Home & Parties (Free Trial, Host Year $29, Big Party $19.99)
//   and Teams & Venues (Team $69, Venue Season $99, Annual Team & Venue $299)
// - Team Host Kit bottom sheet (POST /api/leads/team) + fallback pass sheet
import { detectBase, apiGet, apiPost } from '/js/shared/conn.js';
import { initMarketingShell, track } from '/js/shared/marketing-shell.js';

const { wireSheet, openTrialSheet } = initMarketingShell();
track('pricing_view', location.search || 'default');

const kitSheet = wireSheet('kit-sheet');
const passFallbackSheet = wireSheet('pass-fallback-sheet');

function selectTab(tab) {
  const isTeams = tab === 'teams';
  const homePanel = document.getElementById('panel-home');
  const teamsPanel = document.getElementById('panel-teams');
  if (homePanel) homePanel.hidden = isTeams;
  if (teamsPanel) teamsPanel.hidden = !isTeams;
  document.querySelectorAll('[data-pricing-tab]').forEach((b) => {
    b.setAttribute('aria-selected', String(b.dataset.pricingTab === tab));
  });
}

document.querySelectorAll('[data-pricing-tab]').forEach((btn) => {
  btn.addEventListener('click', () => selectTab(btn.dataset.pricingTab));
});

const params = new URLSearchParams(location.search);
if (
  params.get('tab') === 'teams' ||
  params.get('plan') === 'team' ||
  params.get('plan') === 'venue' ||
  params.get('plan') === 'org_year' ||
  params.get('utm_medium') === 'marketplace'
) {
  selectTab('teams');
}
if (params.get('kit') === '1') {
  selectTab('teams');
  setTimeout(() => kitSheet.open(), 150);
}
if (params.get('trial') === '1') {
  setTimeout(() => openTrialSheet('pricing_deep_link'), 150);
}

// Team Host Kit submission
document.querySelectorAll('[data-open-kit]').forEach((btn) => {
  btn.addEventListener('click', () => kitSheet.open());
});

const kitForm = document.getElementById('kit-form');
kitForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  const email = (document.getElementById('kit-email')?.value || '').trim();
  const org = (document.getElementById('kit-org')?.value || '').trim();
  const errEl = document.getElementById('kit-error');
  const submitBtn = document.getElementById('kit-submit-btn');
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/.test(email)) {
    if (errEl) {
      errEl.textContent = 'Enter a valid work or campus email.';
      errEl.classList.add('is-visible');
    }
    return;
  }
  if (errEl) errEl.classList.remove('is-visible');
  if (submitBtn) {
    submitBtn.disabled = true;
    submitBtn.textContent = 'Sending kit…';
  }
  try {
    const base = await detectBase();
    const res = await apiPost(base, '/leads/team', {
      email,
      organization: org,
      leadSegment: 'team',
      source: 'pricing_kit',
    });
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error || 'Could not send Host Kit right now.';
        errEl.classList.add('is-visible');
      }
      return;
    }
    track('team_lead_submitted', 'pricing_kit');
    const s1 = document.getElementById('kit-step-1');
    const s2 = document.getElementById('kit-step-2');
    if (s1) s1.hidden = true;
    if (s2) s2.hidden = false;
  } finally {
    if (submitBtn) {
      submitBtn.disabled = false;
      submitBtn.textContent = 'Email Me the Host Kit';
    }
  }
});

// Hydrate live Gumroad checkout URLs + staging sandbox state
(async () => {
  let pricingEnabled = false;
  let planMap = new Map();
  try {
    const base = await detectBase();
    const r = await apiGet(base, '/billing/plans');
    if (r.ok && r.json) {
      pricingEnabled = !!r.json.pricingEnabled;
      const list = Array.isArray(r.json.plans) ? r.json.plans : [];
      for (const p of list) planMap.set(p.id, p);
      if (!pricingEnabled && /^(staging|play-staging)\./i.test(location.hostname)) {
        const notice = document.getElementById('staging-notice');
        if (notice) notice.hidden = false;
      }
    }
  } catch {}

  document.querySelectorAll('[data-buy-plan]').forEach((el) => {
    const planId = el.dataset.buyPlan;
    const plan = planMap.get(planId);
    el.addEventListener('click', (e) => {
      track('buy_click', planId);
      if (pricingEnabled && plan?.checkoutUrl) {
        el.href = plan.checkoutUrl;
        el.target = '_blank';
        el.rel = 'noopener noreferrer';
        return;
      }
      e.preventDefault();
      const titleEl = document.getElementById('pass-fallback-title');
      const bodyEl = document.getElementById('pass-fallback-body');
      if (titleEl) titleEl.textContent = plan?.name || 'Whisoo Host Pass';
      if (bodyEl) {
        bodyEl.textContent = pricingEnabled
          ? 'Direct checkout for this new pass is being activated now. Start with the 14-day Free Trial today (up to 12 players) or email hello@whisoo.com for instant manual invoicing.'
          : 'Live checkout is disabled in this sandbox preview. Mint a test host key in Admin or start a free trial on production.';
      }
      passFallbackSheet.open();
    });
  });
})();
