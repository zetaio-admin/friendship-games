// Whisoo marketing landing page interactions:
// - Interactive hero TV/Phone/Podium switcher + animated countdown
// - Interactive Live Demo modal (4 scenes with auto-advance)
// - Live 6-game lineup hydrated from /api/games
// - Prepaid pass checkout wiring from /api/billing/plans (with graceful modal fallback)
import { detectBase, apiGet } from '/js/shared/conn.js';

const esc = (v) =>
  String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

// Route host/join buttons to play.whisoo.com when hosted on whisoo.com, or keep relative locally.
const onWhisooApex = /^(www\.)?whisoo\.com$/i.test(location.hostname);
const APP_ORIGIN = onWhisooApex ? 'https://play.whisoo.com' : '';

if (APP_ORIGIN) {
  document.querySelectorAll('[data-app-href]').forEach((el) => {
    el.setAttribute('href', APP_ORIGIN + el.dataset.appHref);
  });
}

// ---------------------------------------------------------------------------
// 1. Hero interactive preview tabs (TV Stage / Secret Phone / Final Podium)
// ---------------------------------------------------------------------------
const stageTabs = Array.from(document.querySelectorAll('[data-stage-tab]'));
const stagePanels = Array.from(document.querySelectorAll('[data-stage-panel]'));
function selectStage(name) {
  stageTabs.forEach((b) => b.setAttribute('aria-selected', String(b.dataset.stageTab === name)));
  stagePanels.forEach((p) => {
    p.hidden = p.dataset.stagePanel !== name;
  });
}
stageTabs.forEach((b) => b.addEventListener('click', () => selectStage(b.dataset.stageTab)));

// Decorative live clock tick
const clockEl = document.getElementById('hero-clock');
if (clockEl) {
  let secs = 11 * 60 + 42;
  setInterval(() => {
    if (document.hidden) return;
    secs = secs <= 0 ? 11 * 60 + 42 : secs - 1;
    clockEl.textContent = `${String(Math.floor(secs / 60)).padStart(2, '0')}:${String(secs % 60).padStart(2, '0')}`;
  }, 1000);
}

// ---------------------------------------------------------------------------
// 2. Interactive Live Demo Modal (4-scene walkthrough)
// ---------------------------------------------------------------------------
const DEMO_SCENES = [
  {
    title: '1. Host opens a private session & locks the TV',
    caption: 'Paste a single-use pass key, set an optional 4-digit recovery PIN, and pair the living-room TV via private link or 1-click host approval.',
    html: `<div class="stage-screen">
      <div class="sc-top"><span class="sc-live"><i></i>HOST DASHBOARD · SESSION GVWZ</span><span class="pill pill-mint">🔒 1 TV paired</span></div>
      <div class="sc-stat-row">
        <div class="sc-stat"><span>Players</span><b>9</b></div>
        <div class="sc-stat mint"><span>TV Lock</span><b>Active</b></div>
        <div class="sc-stat"><span>Games</span><b>6 Ready</b></div>
      </div>
      <div class="sc-feed">
        <div><b>✓</b> Maya, Leo, Zoe, Kai + 5 others scanned the TV QR code</div>
        <div><b>✓</b> Everyone locked in a secret Winning Phrase for the final podium</div>
        <div><b>▶</b> Host picks <b>The Virus Game</b> and taps <b>Start Game</b></div>
      </div>
    </div>`,
  },
  {
    title: '2. Every phone becomes a private game controller',
    caption: 'Zero app downloads. Secret roles, hidden cards, sealed bids, and private clues appear only on each player’s phone while the TV runs the rules and clock.',
    html: `<div class="stage-screen">
      <div class="sc-top"><span class="sc-live"><i></i>PHONE CONSOLE · MAYA</span><span class="pill">SECRET SCREEN</span></div>
      <div class="sc-phone-wrap">
        <div class="sc-role-head"><span class="sc-role-title">Terrorist #7</span><span class="pill">Team · ×2</span></div>
        <div class="sc-feed"><div>Partner: <b>#2 Leo</b> · Keep this screen hidden from the table.</div></div>
        <div class="sc-phone-actions">
          <div class="sc-phone-btn red">Release Virus</div>
          <div class="sc-phone-btn">Seal Guess</div>
        </div>
      </div>
    </div>`,
  },
  {
    title: '3. Big-screen drama, timers & cinematic reveals',
    caption: 'The TV orchestrates every countdown, public announcement, and round reveal with built-in studio sound effects and dynamic background music.',
    html: `<div class="stage-screen">
      <div class="sc-top"><span class="sc-live"><i></i>THE VIRUS GAME · ROUND 3</span><span class="sc-clock">04:19</span></div>
      <div class="sc-tv-grid">
        <div>
          <div class="sc-stat-row">
            <div class="sc-stat"><span>Alive</span><b>7</b></div>
            <div class="sc-stat red"><span>Infected</span><b>3</b></div>
            <div class="sc-stat mint"><span>Cure</span><b>1/2</b></div>
          </div>
          <div class="sc-feed" style="margin-top:0.65rem">
            <div><b>⚡</b> Round 3 resolved — cure mission progressed!</div>
            <div><b>☠</b> #5 Nia succumbed to the virus</div>
          </div>
        </div>
        <div class="sc-roster">
          <div class="sc-player"><b>1</b>Maya</div>
          <div class="sc-player"><b>2</b>Leo</div>
          <div class="sc-player"><b>3</b>Zoe</div>
          <div class="sc-player out"><b>4</b>Kai</div>
          <div class="sc-player"><b>6</b>Ivy</div>
          <div class="sc-player"><b>7</b>Rex</div>
        </div>
      </div>
    </div>`,
  },
  {
    title: '4. Victory soundtrack & Winning Phrase podium',
    caption: 'Play multiple games in the same night with cumulative standings. When the host ends the session, confetti drops, victory music plays, and the winner’s secret Winning Phrase lights up the TV.',
    html: `<div class="stage-screen">
      <div class="sc-top"><span class="sc-live"><i></i>FINAL STANDINGS · FRIDAY NIGHT</span><span class="pill pill-accent">♫ Victory theme</span></div>
      <div class="sc-podium-wrap">
        <div class="sc-winner">♛ MAYA WINS</div>
        <blockquote class="sc-quote">“Crown stays with me all season long!”</blockquote>
        <div class="sc-bars">
          <div class="sc-bar p2"><small>LEO · 28</small>2</div>
          <div class="sc-bar p1"><small>MAYA · 42</small>1</div>
          <div class="sc-bar p3"><small>SAM · 19</small>3</div>
        </div>
      </div>
    </div>`,
  },
];

const demoModal = document.getElementById('demo-modal');
const demoStage = document.getElementById('demo-stage');
const demoTitle = document.getElementById('demo-title');
const demoCaption = document.getElementById('demo-caption');
const demoStepBtns = Array.from(document.querySelectorAll('[data-demo-step]'));
let demoIdx = 0;
let demoTimer = null;

function renderDemoStep(idx) {
  demoIdx = ((idx % DEMO_SCENES.length) + DEMO_SCENES.length) % DEMO_SCENES.length;
  const sc = DEMO_SCENES[demoIdx];
  if (demoTitle) demoTitle.textContent = sc.title;
  if (demoCaption) demoCaption.textContent = sc.caption;
  if (demoStage) demoStage.innerHTML = sc.html;
  demoStepBtns.forEach((b, i) => b.classList.toggle('active', i === demoIdx));
}
function openDemo(startIdx = 0) {
  if (!demoModal) return;
  renderDemoStep(startIdx);
  demoModal.hidden = false;
  if (demoTimer) clearInterval(demoTimer);
  demoTimer = setInterval(() => renderDemoStep(demoIdx + 1), 6500);
}
function closeDemo() {
  if (demoModal) demoModal.hidden = true;
  if (demoTimer) clearInterval(demoTimer);
  demoTimer = null;
}

document.querySelectorAll('[data-open-demo]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    openDemo(Number(btn.dataset.openDemo) || 0);
  });
});
demoStepBtns.forEach((b) => {
  b.addEventListener('click', () => {
    if (demoTimer) clearInterval(demoTimer);
    renderDemoStep(Number(b.dataset.demoStep) || 0);
  });
});
document.getElementById('demo-close')?.addEventListener('click', closeDemo);
demoModal?.addEventListener('click', (e) => {
  if (e.target === demoModal) closeDemo();
});

// ---------------------------------------------------------------------------
// 3. Hydrate all 6 games live from /api/games
// ---------------------------------------------------------------------------
const ACCENT_MAP = { '#e5484d': '#f0645f', '#e8b85a': '#9a8cff', '#6a94ff': '#60a5fa', '#ff5436': '#f0645f' };
const pickAccent = (c) => ACCENT_MAP[String(c || '').toLowerCase()] || (/^#[0-9a-f]{3,8}$/i.test(c || '') ? c : '#9a8cff');

async function hydrateGames() {
  const grid = document.getElementById('games-grid');
  if (!grid) return;
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/games');
    const games = res.ok && Array.isArray(res.json?.games) ? res.json.games : null;
    if (!games || !games.length) return;
    grid.innerHTML = games
      .map((g, i) => {
        const players = g.playersLabel
          ? `${g.playersLabel}${g.maxPlayers == null ? ' (up to pass limit)' : ''}`
          : g.maxPlayers != null
            ? `${g.minPlayers}–${g.maxPlayers} players`
            : `${g.minPlayers}+ players (up to pass limit)`;
        return `<article class="game-card" style="--gc:${pickAccent(g.accent)}">
          <div class="gc-top"><span class="gc-num">Game ${String(i + 1).padStart(2, '0')}</span><span class="pill pill-mint">Playable now</span></div>
          <h3>${esc(g.title)}</h3>
          ${g.tagline ? `<p class="gc-tag">${esc(g.tagline)}</p>` : ''}
          <p class="gc-desc">${esc(g.description || '')}</p>
          <div class="gc-meta"><span>👥 ${esc(players)}</span>${g.durationLabel ? `<span>⏱ ${esc(g.durationLabel)}</span>` : ''}</div>
        </article>`;
      })
      .join('');
  } catch {
    /* keep static 6-game fallback */
  }
}
hydrateGames();

// ---------------------------------------------------------------------------
// 4. Buy Pass CTA wiring (redirects to live Gumroad/Stripe URL when enabled,
//    or opens a clean pass modal while PRICING_ENABLED=false)
// ---------------------------------------------------------------------------
let livePlans = {};
let pricingEnabled = false;

async function hydratePlans() {
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/billing/plans');
    if (res.ok && res.json) {
      pricingEnabled = !!res.json.pricingEnabled;
      for (const p of res.json.plans || []) livePlans[p.id] = p;
      if (pricingEnabled) {
        document.querySelectorAll('[data-buy-plan]').forEach((el) => {
          const plan = livePlans[el.dataset.buyPlan || 'night'];
          if (plan?.checkoutUrl && el.tagName === 'A') el.setAttribute('href', plan.checkoutUrl);
        });
      }
    }
  } catch {}
}
const plansReady = hydratePlans();

const passModal = document.getElementById('pass-modal');
const passTitle = document.getElementById('pass-modal-title');
const passBadge = document.getElementById('pass-modal-badge');
const passCopy = document.getElementById('pass-modal-copy');

const FALLBACK_LABELS = {
  night: { name: 'Game Night Pass', badge: '€5.99 · One-time pass' },
  bundle: { name: '5-Night Bundle', badge: '€15.99 · 5 host keys' },
  party: { name: 'Party & Team Pass', badge: '€12.99 · Up to 40 players' },
};

function closePassModal() {
  if (passModal) passModal.hidden = true;
}
document.getElementById('pass-close')?.addEventListener('click', closePassModal);
passModal?.addEventListener('click', (e) => {
  if (e.target === passModal) closePassModal();
});
document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeDemo();
    closePassModal();
  }
});

document.addEventListener('click', async (e) => {
  const btn = e.target.closest?.('[data-buy-plan]');
  if (!btn) return;
  e.preventDefault();
  await plansReady;
  const id = btn.dataset.buyPlan || 'night';
  const plan = livePlans[id];
  if (pricingEnabled && plan?.checkoutUrl) {
    window.location.href = plan.checkoutUrl;
    return;
  }
  const fb = FALLBACK_LABELS[id] || FALLBACK_LABELS.night;
  if (passBadge) passBadge.textContent = plan ? `${plan.priceLabel} · ${plan.cadence}` : fb.badge;
  if (passTitle) passTitle.textContent = plan ? plan.name : fb.name;
  if (passCopy) {
    passCopy.textContent =
      'Self-serve checkout is opening soon. Already have a Whisoo host creation key? Open the Host Dashboard now to start your game night immediately.';
  }
  if (passModal) passModal.hidden = false;
});

const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());
