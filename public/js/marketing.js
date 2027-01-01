// Whisoo ON-AIR STUDIO + STUDIO DAYLIGHT Marketing Page
// - Translucent broadcast nav + accessible mobile drawer
// - 10-Second Interactive Dual-Screen Stage:
//     1) Remove One (900ms staggered flip, clash strike, score jump, Peak-End CTA)
//     2) Russian Roulette: Cylinder Strategy (Secret Peek -> 1-step clockwise spin -> clockwise fire)
// - Scalable Game Explorer (hydrated from /api/games, auto-search at 12+ games)
//   + Tap-to-open 4-card swipeable visual Flashcard Sheet powered by /js/shared/flashcards.js
// - 2-Tab Pricing Switcher hydrated from /api/billing/plans (+ staging lock & fallback modal)
// - Calm 2-Step Free Host Pass Modal (POST /api/trial/claim, PATCH /api/leads/enrich, POST /api/trial/phone)
// - Slim 2-Field Team/Venue Host Kit Modal (POST /api/leads/team)

import { detectBase, apiGet, apiPost } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';
import { tGame, onLangChange } from '/js/shared/i18n.js';
import { mountFlashcardDeck, plainRulesHTML } from '/js/shared/flashcards.js';

initTheme();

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
// Toast Helper
// ---------------------------------------------------------------------------
const toastHost = document.getElementById('toast-host');
let toastTimer = null;
function showToast(msg) {
  if (!toastHost) return;
  toastHost.textContent = msg;
  toastHost.classList.add('is-visible');
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => toastHost.classList.remove('is-visible'), 3000);
}

// ---------------------------------------------------------------------------
// 1. Header Scroll Elevation & Mobile Menu
// ---------------------------------------------------------------------------
const header = document.getElementById('site-header');
const menuBtn = document.getElementById('menu-toggle');
const mobileNav = document.getElementById('mobile-nav-panel');

function syncScroll() {
  if (header) header.classList.toggle('is-scrolled', window.scrollY > 10);
}
window.addEventListener('scroll', syncScroll, { passive: true });
syncScroll();

function setMobileMenu(open) {
  if (!menuBtn || !mobileNav) return;
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.setAttribute('aria-label', open ? 'Close menu' : 'Open menu');
  mobileNav.classList.toggle('is-open', open);
  mobileNav.setAttribute('aria-hidden', String(!open));
}
menuBtn?.addEventListener('click', () => {
  setMobileMenu(menuBtn.getAttribute('aria-expanded') !== 'true');
});
mobileNav?.querySelectorAll('a').forEach((a) => {
  a.addEventListener('click', () => setMobileMenu(false));
});

// ---------------------------------------------------------------------------
// 2. Emil Kowalski Clip-Path Segmented Tabs Engine
// ---------------------------------------------------------------------------
function initClipTabs(root, onSelect) {
  if (!root) return { selectByIndex: () => {}, update: () => {} };
  const buttons = Array.from(root.querySelectorAll('.clip-tab-btn'));
  const overlay = root.querySelector('.clip-tabs-overlay');
  let activeIndex = Math.max(
    0,
    buttons.findIndex((b) => b.getAttribute('aria-selected') === 'true'),
  );

  function updateClip(index, instant) {
    const btn = buttons[index];
    if (!btn || !overlay) return;
    const totalW = root.clientWidth;
    if (!totalW) return;
    const leftPct = (btn.offsetLeft / totalW) * 100;
    const rightPct = ((totalW - (btn.offsetLeft + btn.offsetWidth)) / totalW) * 100;
    if (instant) overlay.style.transition = 'none';
    overlay.style.clipPath = `inset(3px ${Math.max(0.4, rightPct).toFixed(2)}% 3px ${Math.max(0.4, leftPct).toFixed(2)}% round 7px)`;
    if (instant) {
      overlay.getBoundingClientRect();
      overlay.style.transition = '';
    }
  }

  function select(index, fire) {
    if (index < 0 || index >= buttons.length) return;
    activeIndex = index;
    buttons.forEach((b, i) => b.setAttribute('aria-selected', String(i === index)));
    updateClip(index, false);
    if (fire && onSelect) onSelect(buttons[index], index);
  }

  buttons.forEach((btn, idx) => {
    btn.addEventListener('click', () => select(idx, true));
  });

  if (typeof ResizeObserver !== 'undefined') {
    const ro = new ResizeObserver(() => updateClip(activeIndex, true));
    ro.observe(root);
  }
  window.addEventListener('resize', () => updateClip(activeIndex, true));
  requestAnimationFrame(() => updateClip(activeIndex, true));
  if (document.fonts && document.fonts.ready) {
    document.fonts.ready.then(() => updateClip(activeIndex, true));
  }

  return {
    selectByIndex: (i, fire) => select(i, fire !== false),
    update: () => updateClip(activeIndex, true),
  };
}

// ---------------------------------------------------------------------------
// 3. Hero 10-Second Interactive Dual-Screen Stage
// ---------------------------------------------------------------------------
const tvScreen = document.getElementById('tv-screen');
const phoneDeck = document.getElementById('phone-deck');
const stageCueText = document.getElementById('stage-cue-text');

const simState = {
  tab: 'remove-one',
  roChoice: null,
  rrStep: 'start',
  timers: [],
};

function clearSimTimers() {
  simState.timers.forEach((t) => clearTimeout(t));
  simState.timers = [];
}

function scheduleSim(fn, ms) {
  const reduced = window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
  const id = setTimeout(fn, reduced ? Math.min(ms, 40) : ms);
  simState.timers.push(id);
}

// --- BEAT 1: REMOVE ONE ---
function renderRemoveOne() {
  if (!tvScreen || !phoneDeck) return;
  clearSimTimers();
  simState.roChoice = null;
  if (stageCueText) stageCueText.textContent = 'Try one round. Tap a card on your phone.';

  tvScreen.innerHTML =
    '<div class="tv-topbar">' +
      '<span class="tv-stage-label"><span class="tally-dot" aria-hidden="true"></span>ROUND 4 OF 6 · REMOVE ONE</span>' +
      '<span class="tv-screen-tag">SHARED TV</span>' +
    '</div>' +
    '<div class="tv-scorebar" id="ro-scorebar">' +
      '<div class="score-chip is-you" data-score="you"><b>You</b><span>6 pts</span></div>' +
      '<div class="score-chip" data-score="leo"><b>Leo</b><span>6 pts</span></div>' +
      '<div class="score-chip" data-score="kai"><b>Kai</b><span>5 pts</span></div>' +
      '<div class="score-chip" data-score="zoe"><b>Zoe</b><span>4 pts</span></div>' +
    '</div>' +
    '<div class="banter-bubble" id="ro-banter">' +
      '<span class="banter-speaker">Leo across the couch:</span>' +
      '<p class="banter-quote">"Save yourself the trouble. I am keeping my 1."</p>' +
    '</div>' +
    '<div class="ro-seats" id="ro-seats">' +
      '<div class="ro-seat" data-seat="leo"><span class="ro-seat-name">Leo</span><div class="ro-pair"><span class="ro-mini-card">1</span><span class="ro-mini-card">5</span></div><span class="ro-seat-status">2 shown</span></div>' +
      '<div class="ro-seat" data-seat="zoe"><span class="ro-seat-name">Zoe</span><div class="ro-pair"><span class="ro-mini-card">1</span><span class="ro-mini-card">4</span></div><span class="ro-seat-status">2 shown</span></div>' +
      '<div class="ro-seat" data-seat="kai"><span class="ro-seat-name">Kai</span><div class="ro-pair"><span class="ro-mini-card">3</span><span class="ro-mini-card">6</span></div><span class="ro-seat-status">2 shown</span></div>' +
      '<div class="ro-seat is-you" data-seat="you"><span class="ro-seat-name">You</span><div class="ro-pair"><span class="ro-mini-card">1</span><span class="ro-mini-card">2</span></div><span class="ro-seat-status">Your pair</span></div>' +
    '</div>' +
    '<div class="tv-rule-bar"><strong>Rule:</strong> Lowest unique number wins. Matching numbers cancel out.</div>';

  phoneDeck.innerHTML =
    '<div class="phone-notch" aria-hidden="true"></div>' +
    '<div class="phone-head">' +
      '<span class="phone-label">YOUR PHONE</span>' +
      '<span class="phone-lock-pill">Only you see this</span>' +
    '</div>' +
    '<p class="phone-prompt">Pick 1 card to keep. The other drops back to your hand.</p>' +
    '<div class="phone-cards">' +
      '<button type="button" class="chalk-card-btn is-brass-edge" data-ro-pick="2" data-sim-action="ro-keep-2">' +
        '<span class="chalk-card-num">2</span>' +
        '<span class="chalk-card-copy"><strong>Keep 2</strong><span>Drop 1 · dodge a clash</span></span>' +
      '</button>' +
      '<button type="button" class="chalk-card-btn" data-ro-pick="1" data-sim-action="ro-keep-1">' +
        '<span class="chalk-card-num">1</span>' +
        '<span class="chalk-card-copy"><strong>Keep 1</strong><span>Drop 2 · risk Leo\'s 1</span></span>' +
      '</button>' +
    '</div>' +
    '<div class="phone-foot-note">1 tap to reveal the table</div>';

  phoneDeck.querySelectorAll('[data-ro-pick]').forEach((btn) => {
    btn.addEventListener('click', () => runRemoveOneReveal(Number(btn.getAttribute('data-ro-pick'))));
  });
}

function runRemoveOneReveal(choice) {
  if (simState.roChoice !== null) return;
  simState.roChoice = choice;
  clearSimTimers();

  if (stageCueText) stageCueText.textContent = 'Revealing all 4 cards on TV…';

  phoneDeck.innerHTML =
    '<div class="phone-notch" aria-hidden="true"></div>' +
    '<div class="phone-head">' +
      '<span class="phone-label">LOCKED IN</span>' +
      '<span class="phone-lock-pill">Look up at TV</span>' +
    '</div>' +
    '<div class="phone-cards is-single">' +
      '<div class="chalk-card-btn is-brass-edge" style="pointer-events:none;justify-content:center;gap:12px">' +
        '<span class="chalk-card-num">' + choice + '</span>' +
        '<span class="chalk-card-copy"><strong>Kept ' + choice + '</strong><span>Flipping everyone\'s cards…</span></span>' +
      '</div>' +
    '</div>' +
    '<div class="phone-foot-note">Simultaneous TV reveal</div>';

  const kept =
    choice === 2
      ? [
          { id: 'leo', name: 'Leo', val: 1, cls: 'is-clash', label: 'CLASH' },
          { id: 'zoe', name: 'Zoe', val: 1, cls: 'is-clash', label: 'CLASH' },
          { id: 'kai', name: 'Kai', val: 3, cls: 'is-safe', label: 'SAFE' },
          { id: 'you', name: 'You', val: 2, cls: 'is-win', label: 'WINS +2' },
        ]
      : [
          { id: 'leo', name: 'Leo', val: 1, cls: 'is-clash', label: 'CLASH' },
          { id: 'zoe', name: 'Zoe', val: 1, cls: 'is-clash', label: 'CLASH' },
          { id: 'kai', name: 'Kai', val: 3, cls: 'is-win', label: 'WINS +3' },
          { id: 'you', name: 'You', val: 1, cls: 'is-clash', label: 'CLASH' },
        ];

  const seatsEl = document.getElementById('ro-seats');
  if (!seatsEl) return;
  seatsEl.innerHTML = kept
    .map(
      (k) =>
        '<div class="ro-seat' +
        (k.id === 'you' ? ' is-you' : '') +
        '" data-seat="' +
        k.id +
        '">' +
        '<span class="ro-seat-name">' +
        k.name +
        '</span>' +
        '<div class="flip-card-wrap"><div class="flip-card" data-flip="' +
        k.id +
        '">' +
        '<div class="flip-face flip-back">?</div>' +
        '<div class="flip-face flip-front ' +
        k.cls +
        '">' +
        k.val +
        '</div>' +
        '</div></div>' +
        '<span class="ro-seat-status">Locked</span>' +
        '</div>',
    )
    .join('');

  kept.forEach((k, idx) => {
    scheduleSim(() => {
      const card = seatsEl.querySelector('[data-flip="' + k.id + '"]');
      if (card) card.classList.add('is-flipped');
    }, 150 + idx * 95);
  });

  scheduleSim(() => {
    kept.forEach((k) => {
      const seat = seatsEl.querySelector('[data-seat="' + k.id + '"]');
      if (!seat) return;
      const status = seat.querySelector('.ro-seat-status');
      if (k.cls === 'is-clash') {
        seat.classList.add('is-clash');
        const front = seat.querySelector('.flip-front');
        if (front) front.classList.add('is-struck');
      } else if (k.cls === 'is-win') {
        seat.classList.add('is-win');
      }
      if (status) status.textContent = k.label;
    });

    const banter = document.getElementById('ro-banter');
    if (choice === 2) {
      const youChip = tvScreen.querySelector('[data-score="you"]');
      if (youChip) {
        youChip.querySelector('span').textContent = '8 pts ★';
        youChip.classList.add('is-boost');
      }
      if (banter) {
        banter.classList.add('is-win');
        banter.innerHTML =
          '<span class="banter-speaker">Leo:</span>' +
          '<p class="banter-quote">"Wait, you dropped your 1?! Both of us clashed!"</p>';
      }
      if (stageCueText) stageCueText.textContent = 'You stole the lead! 6 → 8 pts.';
      phoneDeck.innerHTML =
        '<div class="phone-notch" aria-hidden="true"></div>' +
        '<div class="phone-head"><span class="phone-label">ROUND WON · +2 PTS</span></div>' +
        '<div class="phone-outcome">' +
          '<span class="phone-outcome-badge is-win">LOWEST UNIQUE: 2</span>' +
          '<h3>You read the room.</h3>' +
          '<p>Leo and Zoe both kept 1 and canceled out. Your 2 took the round.</p>' +
          '<button type="button" class="btn btn-brass btn-sm" style="width:100%" data-open-trial="sim_ro_win">Host this free with friends</button>' +
          '<div class="phone-sub-actions">' +
            '<button type="button" class="phone-text-btn" id="ro-try-rr">Try Russian Roulette →</button>' +
            '<button type="button" class="phone-text-btn" id="ro-replay">Replay ↺</button>' +
          '</div>' +
        '</div>';
    } else {
      const kaiChip = tvScreen.querySelector('[data-score="kai"]');
      if (kaiChip) {
        kaiChip.querySelector('span').textContent = '8 pts ★';
        kaiChip.classList.add('is-boost');
      }
      if (banter) {
        banter.classList.add('is-alert');
        banter.innerHTML =
          '<span class="banter-speaker">Kai:</span>' +
          '<p class="banter-quote">"Thanks for fighting over 1, everyone. Easy points."</p>';
      }
      if (stageCueText) stageCueText.textContent = 'Triple clash on 1. Try keeping 2!';
      phoneDeck.innerHTML =
        '<div class="phone-notch" aria-hidden="true"></div>' +
        '<div class="phone-head"><span class="phone-label" style="color:#FF8E87">TRIPLE CLASH</span></div>' +
        '<div class="phone-outcome">' +
          '<span class="phone-outcome-badge is-loss">1 CANCELLED × 3</span>' +
          '<h3>Triple clash on 1.</h3>' +
          '<p>You, Leo, and Zoe canceled out. Kai walked away with the round on a 3.</p>' +
          '<button type="button" class="btn btn-brass btn-sm" style="width:100%" id="ro-retry-two">Try keeping 2 instead</button>' +
          '<div class="phone-sub-actions">' +
            '<button type="button" class="phone-text-btn" id="ro-try-rr">Try Russian Roulette →</button>' +
          '</div>' +
        '</div>';
    }

    document.getElementById('ro-replay')?.addEventListener('click', renderRemoveOne);
    document.getElementById('ro-retry-two')?.addEventListener('click', () => {
      renderRemoveOne();
      scheduleSim(() => runRemoveOneReveal(2), 90);
    });
    document.getElementById('ro-try-rr')?.addEventListener('click', () => heroTabsApi.selectByIndex(1, true));
  }, 640);
}

// --- BEAT 2: RUSSIAN ROULETTE (CYLINDER STRATEGY EDITION) ---
function renderRussianRoulette() {
  if (!tvScreen || !phoneDeck) return;
  clearSimTimers();
  simState.rrStep = 'start';
  if (stageCueText) stageCueText.textContent = 'Check your chamber secretly on your phone.';

  tvScreen.innerHTML =
    '<div class="tv-topbar">' +
      '<span class="tv-stage-label"><span class="tally-dot" aria-hidden="true"></span>FINAL 4 · 1 LIVE BULLET LOADED</span>' +
      '<span class="tv-secret-chyron" id="rr-secret-chyron">You used a Secret Move</span>' +
    '</div>' +
    '<div class="banter-bubble" id="rr-banter">' +
      '<span class="banter-speaker">Leo (#3):</span>' +
      '<p class="banter-quote">"I already peeked. Chamber B is empty, trust me."</p>' +
    '</div>' +
    '<div class="rr-arena">' +
      '<div class="rr-seat" data-pos="top" data-rr-seat="1"><span class="rr-seat-name">#1 Maya</span><span class="rr-seat-sub">Chamber A</span></div>' +
      '<div class="rr-seat is-you" data-pos="right" data-rr-seat="2"><span class="rr-seat-name">#2 You</span><span class="rr-seat-sub">Chamber B</span></div>' +
      '<div class="rr-seat" data-pos="bottom" data-rr-seat="3"><span class="rr-seat-name">#3 Leo</span><span class="rr-seat-sub">Chamber C</span></div>' +
      '<div class="rr-seat" data-pos="left" data-rr-seat="4"><span class="rr-seat-name">#4 Zoe</span><span class="rr-seat-sub">Chamber D</span></div>' +
      '<div class="rr-cyl-wrap" id="rr-cyl-wrap">' +
        '<svg class="rr-cyl-svg" viewBox="0 0 120 120" aria-label="4-chamber revolver cylinder">' +
          '<circle cx="60" cy="60" r="54" fill="#181512" stroke="#574E45" stroke-width="2.5"/>' +
          '<circle cx="60" cy="60" r="48" fill="none" stroke="rgba(230,168,58,0.28)" stroke-width="1" stroke-dasharray="4 4"/>' +
          '<g class="rr-cyl-rotor" id="rr-rotor">' +
            '<circle cx="60" cy="24" r="14" fill="#0C0B0A" stroke="#7A7064" stroke-width="2"/>' +
            '<text x="60" y="28" text-anchor="middle" fill="#D7D0C3" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="700">A</text>' +
            '<circle cx="96" cy="60" r="14" fill="#2A1210" stroke="#E03C31" stroke-width="2" class="rr-live-chamber"/>' +
            '<text x="96" y="64" text-anchor="middle" fill="#F4EFE4" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="700">B</text>' +
            '<circle cx="60" cy="96" r="14" fill="#0C0B0A" stroke="#7A7064" stroke-width="2"/>' +
            '<text x="60" y="100" text-anchor="middle" fill="#D7D0C3" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="700">C</text>' +
            '<circle cx="24" cy="60" r="14" fill="#0C0B0A" stroke="#7A7064" stroke-width="2"/>' +
            '<text x="24" y="64" text-anchor="middle" fill="#D7D0C3" font-family="IBM Plex Mono, monospace" font-size="11" font-weight="700">D</text>' +
            '<circle cx="60" cy="60" r="11" fill="#26221E" stroke="#E6A83A" stroke-width="2"/>' +
            '<circle cx="60" cy="60" r="3.5" fill="#E6A83A"/>' +
          '</g>' +
          '<polygon points="60,2 55,10 65,10" fill="#E6A83A"/>' +
        '</svg>' +
      '</div>' +
    '</div>' +
    '<div class="tv-rule-bar"><strong>Rule:</strong> Chambers A to D face seats #1 to #4. Secret moves stay hidden until the Host fires clockwise.</div>';

  const liveCham = tvScreen.querySelector('.rr-live-chamber');
  if (liveCham) {
    liveCham.setAttribute('fill', '#0C0B0A');
    liveCham.setAttribute('stroke', '#E6A83A');
  }

  phoneDeck.innerHTML =
    '<div class="phone-notch" aria-hidden="true"></div>' +
    '<div class="phone-head">' +
      '<span class="phone-label">YOUR SECRET MOVE</span>' +
      '<span class="phone-lock-pill">Hidden from TV</span>' +
    '</div>' +
    '<p class="phone-prompt">Check the chamber currently pointed at your seat (#2).</p>' +
    '<div class="phone-cards is-single">' +
      '<button type="button" class="chalk-card-btn is-brass-edge" id="rr-peek-btn" data-sim-action="rr-peek">' +
        '<span class="chalk-card-num">B</span>' +
        '<span class="chalk-card-copy"><strong>Peek Chamber B</strong><span>Only your phone sees inside</span></span>' +
      '</button>' +
    '</div>' +
    '<div class="phone-foot-note">1 secret move left this round</div>';

  document.getElementById('rr-peek-btn')?.addEventListener('click', handleRrPeek);
}

function handleRrPeek() {
  if (simState.rrStep !== 'start') return;
  simState.rrStep = 'peeked';
  if (stageCueText) stageCueText.textContent = 'Chamber B is LIVE! Spin it off your seat.';

  const chyron = document.getElementById('rr-secret-chyron');
  if (chyron) chyron.classList.add('is-shown');

  const banter = document.getElementById('rr-banter');
  if (banter) {
    banter.classList.add('is-alert');
    banter.innerHTML =
      '<span class="banter-speaker">Maya (#1):</span>' +
      '<p class="banter-quote">"Wait… why did you freeze? What did you just see?"</p>';
  }

  phoneDeck.innerHTML =
    '<div class="phone-notch" aria-hidden="true"></div>' +
    '<div class="phone-head">' +
      '<span class="phone-label" style="color:#FF8E87">PRIVATE PEEK RESULT</span>' +
      '<span class="phone-lock-pill">Only you see this</span>' +
    '</div>' +
    '<div class="phone-alert">' +
      '<span class="phone-alert-tag">CHAMBER B = LIVE BULLET</span>' +
      '<strong>Leo is lying. Chamber B is loaded.</strong>' +
    '</div>' +
    '<div class="phone-cards">' +
      '<button type="button" class="chalk-card-btn is-brass-edge" data-rr-move="rotate" data-sim-action="rr-rotate">' +
        '<span class="chalk-card-num">↻</span>' +
        '<span class="chalk-card-copy"><strong>Rotate 1 step right</strong><span>Moves live B onto Leo (#3)</span></span>' +
      '</button>' +
      '<button type="button" class="chalk-card-btn is-secondary" data-rr-move="stay" data-sim-action="rr-stay">' +
        '<span class="chalk-card-num" style="background:#3A342E;color:#F4EFE4">·</span>' +
        '<span class="chalk-card-copy"><strong>Stay put</strong><span>Keep B on your seat</span></span>' +
      '</button>' +
    '</div>';

  phoneDeck.querySelectorAll('[data-rr-move]').forEach((btn) => {
    btn.addEventListener('click', () => handleRrFire(btn.getAttribute('data-rr-move')));
  });
}

function handleRrFire(move) {
  if (simState.rrStep === 'firing') return;
  simState.rrStep = 'firing';
  clearSimTimers();

  const rotor = document.getElementById('rr-rotor');
  const cylWrap = document.getElementById('rr-cyl-wrap');
  const rotated = move === 'rotate';

  if (stageCueText) {
    stageCueText.textContent = rotated
      ? 'Cylinder spun silently. Host firing clockwise…'
      : 'Chamber locked. Host firing clockwise…';
  }

  phoneDeck.innerHTML =
    '<div class="phone-notch" aria-hidden="true"></div>' +
    '<div class="phone-head"><span class="phone-label">HOST FIRING CLOCKWISE</span></div>' +
    '<div class="phone-cards is-single">' +
      '<div class="chalk-card-btn is-secondary" style="pointer-events:none;justify-content:center">' +
        '<span class="chalk-card-copy" style="text-align:center"><strong>' +
        (rotated ? 'Silent spin locked ↻' : 'Holding position…') +
        '</strong><span>Watch seats #1 → #4 on TV</span></span>' +
      '</div>' +
    '</div>' +
    '<div class="phone-foot-note">Listening for CLICK or BANG…</div>';

  if (rotated && rotor) {
    rotor.style.transform = 'rotate(90deg)';
    const s1 = tvScreen.querySelector('[data-rr-seat="1"] .rr-seat-sub');
    const s2 = tvScreen.querySelector('[data-rr-seat="2"] .rr-seat-sub');
    const s3 = tvScreen.querySelector('[data-rr-seat="3"] .rr-seat-sub');
    const s4 = tvScreen.querySelector('[data-rr-seat="4"] .rr-seat-sub');
    if (s1) s1.textContent = 'Chamber D';
    if (s2) s2.textContent = 'Chamber A';
    if (s3) s3.textContent = 'Chamber B';
    if (s4) s4.textContent = 'Chamber C';
  }

  const s1Box = tvScreen.querySelector('[data-rr-seat="1"]');
  const s2Box = tvScreen.querySelector('[data-rr-seat="2"]');
  const s3Box = tvScreen.querySelector('[data-rr-seat="3"]');
  const banter = document.getElementById('rr-banter');

  scheduleSim(() => {
    if (s1Box) {
      s1Box.classList.add('is-safe');
      s1Box.querySelector('.rr-seat-sub').textContent = 'CLICK · SAFE';
    }
  }, 420);

  if (rotated) {
    scheduleSim(() => {
      if (s2Box) {
        s2Box.classList.add('is-safe');
        s2Box.querySelector('.rr-seat-sub').textContent = 'CLICK · SAFE!';
      }
    }, 880);

    scheduleSim(() => {
      const liveCham = tvScreen.querySelector('.rr-live-chamber');
      if (liveCham) {
        liveCham.setAttribute('fill', '#E03C31');
        liveCham.setAttribute('stroke', '#F4EFE4');
      }
      if (cylWrap) cylWrap.classList.add('is-bang-flash');
      if (s3Box) {
        s3Box.classList.add('is-bang');
        s3Box.querySelector('.rr-seat-sub').textContent = 'BANG! OUT';
      }
      if (banter) {
        banter.classList.remove('is-alert');
        banter.classList.add('is-win');
        banter.innerHTML =
          '<span class="banter-speaker">Leo (#3):</span>' +
          '<p class="banter-quote">"Hold on… when did you spin the cylinder?!"</p>';
      }
      if (stageCueText) stageCueText.textContent = 'CLICK! Safe. Your silent spin caught Leo.';
      phoneDeck.innerHTML =
        '<div class="phone-notch" aria-hidden="true"></div>' +
        '<div class="phone-head"><span class="phone-label">YOU SURVIVED</span></div>' +
        '<div class="phone-outcome">' +
          '<span class="phone-outcome-badge is-win">CLICK! SAFE</span>' +
          '<h3>You moved the bullet onto Leo.</h3>' +
          '<p>Your silent spin shifted Chamber B right onto his seat.</p>' +
          '<button type="button" class="btn btn-brass btn-sm" style="width:100%" data-open-trial="sim_rr_win">Host this free with friends</button>' +
          '<div class="phone-sub-actions">' +
            '<button type="button" class="phone-text-btn" id="rr-replay">Replay ↺</button>' +
            '<button type="button" class="phone-text-btn" id="rr-try-ro">Try Remove One →</button>' +
          '</div>' +
        '</div>';
      document.getElementById('rr-replay')?.addEventListener('click', renderRussianRoulette);
      document.getElementById('rr-try-ro')?.addEventListener('click', () => heroTabsApi.selectByIndex(0, true));
    }, 1340);
  } else {
    scheduleSim(() => {
      const liveCham = tvScreen.querySelector('.rr-live-chamber');
      if (liveCham) {
        liveCham.setAttribute('fill', '#E03C31');
        liveCham.setAttribute('stroke', '#F4EFE4');
      }
      if (cylWrap) cylWrap.classList.add('is-bang-flash');
      if (s2Box) {
        s2Box.classList.add('is-bang');
        s2Box.querySelector('.rr-seat-sub').textContent = 'BANG! OUT';
      }
      if (banter) {
        banter.classList.add('is-alert');
        banter.innerHTML =
          '<span class="banter-speaker">Leo (#3):</span>' +
          '<p class="banter-quote">"Should not have trusted me across the table."</p>';
      }
      if (stageCueText) stageCueText.textContent = 'BANG! Chamber B was on your seat.';
      phoneDeck.innerHTML =
        '<div class="phone-notch" aria-hidden="true"></div>' +
        '<div class="phone-head"><span class="phone-label" style="color:#FF8E87">ELIMINATED</span></div>' +
        '<div class="phone-outcome">' +
          '<span class="phone-outcome-badge is-loss">BANG! LIVE BULLET</span>' +
          '<h3>Leo bluffed you.</h3>' +
          '<p>Chamber B stayed locked on your seat. Spin it clockwise next time.</p>' +
          '<button type="button" class="btn btn-brass btn-sm" style="width:100%" id="rr-rewind-rotate">Rewind &amp; rotate right</button>' +
          '<div class="phone-sub-actions">' +
            '<button type="button" class="phone-text-btn" data-open-trial="sim_rr_loss">Host this free →</button>' +
          '</div>' +
        '</div>';
      document.getElementById('rr-rewind-rotate')?.addEventListener('click', () => {
        renderRussianRoulette();
        scheduleSim(() => {
          handleRrPeek();
          scheduleSim(() => handleRrFire('rotate'), 240);
        }, 80);
      });
    }, 920);
  }
}

const heroTabsEl = document.querySelector('[data-clip-tabs="hero"]');
const heroTabsApi = initClipTabs(heroTabsEl, (btn) => {
  const tab = btn.getAttribute('data-tab');
  simState.tab = tab;
  if (tab === 'russian-roulette') renderRussianRoulette();
  else renderRemoveOne();
});
renderRemoveOne();

// ---------------------------------------------------------------------------
// 4. Scalable Game Explorer (Hydrated from /api/games + Shared flashcards.js)
// ---------------------------------------------------------------------------
const DISPLAY_ORDER = [
  'remove-one',
  'russian-roulette',
  'virus',
  'time-auction',
  'equation-high-low',
  'hidden-word',
  'rules-race',
  'gem-black-market',
];

const CURATED_GAME_META = {
  'remove-one': {
    name: 'Remove One',
    pill: '2–8p · 15m',
    meta: '2+ players (heats 2–8) · 15–30 min',
    starter: true,
    hasHeroDemo: true,
    buckets: ['small', 'table', 'tournament'],
    hook: 'Reveal two numbers, drop one in secret, and keep the lowest unique card.',
  },
  'russian-roulette': {
    name: 'Russian Roulette',
    pill: '3–12p · 20m',
    meta: '3–12 players (heats 3–8) · 15–30 min',
    starter: false,
    hasHeroDemo: true,
    buckets: ['small', 'table', 'tournament'],
    hook: 'Secretly peek, spin, or slide live bullets around the table before firing starts.',
  },
  virus: {
    name: 'The Virus Game',
    pill: '7–12p · 45m',
    meta: '7+ players (heats 7–12) · 45–120 min',
    starter: false,
    hasHeroDemo: false,
    buckets: ['table', 'tournament'],
    hook: 'Cure a spreading room outbreak before secret terrorists infect every seat.',
  },
  'time-auction': {
    name: 'Time Auction',
    pill: '2–40p · 20m',
    meta: '2+ players (no cap) · 15–35 min',
    starter: false,
    hasHeroDemo: false,
    buckets: ['small', 'table', 'tournament'],
    hook: 'Hold your phone button to bid seconds from your five-minute clock for gems.',
  },
  'equation-high-low': {
    name: 'Equation High-Low',
    pill: '2–8p · 25m',
    meta: '2+ players (heats 2–8) · 15–30 min',
    starter: false,
    hasHeroDemo: false,
    buckets: ['small', 'table', 'tournament'],
    hook: 'Bet poker chips, then arrange four cards closest to 20 or 1.',
  },
  'hidden-word': {
    name: 'Hidden Word',
    pill: '2–8p · 25m',
    meta: '2+ players (heats 2–8) · 20–45 min',
    starter: false,
    hasHeroDemo: false,
    buckets: ['small', 'table', 'tournament'],
    hook: 'Give one-word clues until the AI meter hits 95% and opens room guessing.',
  },
  'rules-race': {
    name: 'Rules Race',
    pill: '2–8p · 25m',
    meta: '2+ players (heats 2–8) · 20–35 min',
    starter: false,
    hasHeroDemo: false,
    buckets: ['small', 'table', 'tournament'],
    hook: 'Race across a board where every player moves by a secret rule.',
  },
  'gem-black-market': {
    name: 'Gem Black Market',
    pill: '8–12p · 35m',
    meta: '8+ players (heats 8–12) · 30–45 min',
    starter: false,
    hasHeroDemo: false,
    buckets: ['table', 'tournament'],
    hook: 'Force card swaps around the room to dump bombs and hold top gems.',
  },
};

let catalogGames = DISPLAY_ORDER.map((id) => ({
  id,
  ...CURATED_GAME_META[id],
  icon: `/icons/games/${id}.svg`,
}));

const gamesGrid = document.getElementById('games-grid');
const tournamentNote = document.getElementById('tournament-note');
const gamesSearchWrap = document.getElementById('games-search-wrap');
const gamesSearchInput = document.getElementById('games-search-input');
const gamesFilterAllBtn = document.getElementById('games-filter-all-btn');
const gamesFilterAllGhost = document.getElementById('games-filter-all-ghost');
let activeGameFilter = 'all';
let activeSearchQuery = '';

function renderGamesGrid() {
  if (!gamesGrid) return;
  const q = activeSearchQuery.trim().toLowerCase();
  const filtered = catalogGames.filter((g) => {
    const bucketOk = activeGameFilter === 'all' || g.buckets.includes(activeGameFilter);
    if (!bucketOk) return false;
    if (!q) return true;
    const label = tGame(g.id, 'title', g.name).toLowerCase();
    return label.includes(q) || g.hook.toLowerCase().includes(q) || g.meta.toLowerCase().includes(q);
  });

  if (!filtered.length) {
    gamesGrid.innerHTML = '<div class="games-empty-note">No games match that search. Try clearing the search filter.</div>';
    return;
  }

  gamesGrid.innerHTML = filtered
    .map((g) => {
      const displayName = tGame(g.id, 'title', g.name);
      return (
        '<button type="button" class="game-tile" data-game-id="' +
        esc(g.id) +
        '" data-buckets="' +
        esc(g.buckets.join(' ')) +
        '">' +
        '<div class="game-tile-top">' +
          '<div class="game-icon-box"><img src="' +
          esc(g.icon) +
          '" alt="" width="30" height="30" loading="lazy" /></div>' +
          '<span class="game-meta-pill">' +
          esc(g.pill) +
          '</span>' +
        '</div>' +
        '<h3>' +
        esc(displayName) +
        (g.starter ? '<span class="starter-tag">Start here</span>' : '') +
        '</h3>' +
        '<p class="game-hook">' +
        esc(g.hook) +
        '</p>' +
        '<span class="game-tile-foot"><span>Preview 4-card rules</span><span class="game-tile-arrow" aria-hidden="true">→</span></span>' +
        '</button>'
      );
    })
    .join('');

  gamesGrid.querySelectorAll('[data-game-id]').forEach((tile) => {
    tile.addEventListener('click', () => openGameSheet(tile.getAttribute('data-game-id'), tile));
  });
}

const gamesTabsEl = document.querySelector('[data-clip-tabs="games"]');
const gamesTabsApi = initClipTabs(gamesTabsEl, (btn) => {
  activeGameFilter = btn.getAttribute('data-filter') || 'all';
  if (tournamentNote) tournamentNote.classList.toggle('is-visible', activeGameFilter === 'tournament');
  renderGamesGrid();
});

gamesSearchInput?.addEventListener('input', () => {
  activeSearchQuery = gamesSearchInput.value || '';
  renderGamesGrid();
});

renderGamesGrid();
onLangChange(() => renderGamesGrid());

// Hydrate live game library from /api/games so future games #9..#40+ appear automatically
async function hydrateGames() {
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/games');
    const games = res.ok && Array.isArray(res.json?.games) ? res.json.games : null;
    if (!games || !games.length) return;

    const sorted = [...games].sort((a, b) => {
      const ia = DISPLAY_ORDER.indexOf(a.id);
      const ib = DISPLAY_ORDER.indexOf(b.id);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });

    catalogGames = sorted.map((g) => {
      const curated = CURATED_GAME_META[g.id];
      if (curated) {
        return {
          id: g.id,
          name: g.title || curated.name,
          pill: curated.pill,
          meta: curated.meta,
          starter: curated.starter,
          hasHeroDemo: curated.hasHeroDemo,
          buckets: curated.buckets,
          hook: curated.hook,
          icon: `/icons/games/${g.id}.svg`,
        };
      }
      const min = Number(g.minPlayers) || 2;
      const max = g.maxPlayers != null ? Number(g.maxPlayers) : 12;
      const buckets = [];
      if (min <= 5) buckets.push('small');
      buckets.push('table', 'tournament');
      const dur = g.durationLabel || '20m';
      return {
        id: g.id,
        name: g.title || g.id,
        pill: `${min}–${max}p · ${dur}`,
        meta: `${min}+ players · ${dur}`,
        starter: false,
        hasHeroDemo: false,
        buckets,
        hook: g.tagline || g.description || 'Live TV and phone mind-game for the whole room.',
        icon: `/icons/games/${g.id}.svg`,
      };
    });

    // Update filter tab #1 dynamically to "All (N)"
    const allLabel = `All (${catalogGames.length})`;
    if (gamesFilterAllBtn) gamesFilterAllBtn.textContent = allLabel;
    if (gamesFilterAllGhost) gamesFilterAllGhost.textContent = allLabel;
    if (gamesSearchWrap) gamesSearchWrap.hidden = catalogGames.length < 12;

    renderGamesGrid();
    requestAnimationFrame(() => gamesTabsApi.update());
  } catch {
    /* keep static fallback catalog */
  }
}
hydrateGames();

// ---------------------------------------------------------------------------
// 5. Game Flashcard Sheet (Desktop Modal / Apple Rubber-Band Mobile Drawer)
// ---------------------------------------------------------------------------
const sheetBackdrop = document.getElementById('game-sheet-backdrop');
const gameSheet = document.getElementById('game-sheet');
const sheetIcon = document.getElementById('sheet-game-icon');
const sheetTitle = document.getElementById('sheet-game-title');
const sheetMeta = document.getElementById('sheet-game-meta');
const sheetDeckMount = document.getElementById('sheet-deck-mount');
const sheetRulesToggle = document.getElementById('sheet-rules-toggle');
const sheetRulesCollapse = document.getElementById('sheet-rules-collapse');
const sheetRulesDoc = document.getElementById('sheet-rules-doc');
const sheetTryHeroBtn = document.getElementById('sheet-try-hero-btn');
const sheetHostBtn = document.getElementById('sheet-host-btn');
const sheetGuideLink = document.getElementById('sheet-guide-link');
// Canonical /games/<slug> guide for every live game (see scripts/gen-seo-pages.mjs)
const GAME_GUIDE_SLUGS = {
  'remove-one': 'remove-one',
  'russian-roulette': 'russian-roulette',
  virus: 'the-virus-game',
  'time-auction': 'time-auction',
  'equation-high-low': 'equation-high-low',
  'hidden-word': 'hidden-word',
  'rules-race': 'rules-race',
  'gem-black-market': 'gem-black-market',
};
let currentSheetGame = null;
let lastSheetTrigger = null;
let activeDeckInstance = null;

function openGameSheet(gameId, triggerEl) {
  const game = catalogGames.find((g) => g.id === gameId);
  if (!game || !sheetBackdrop || !sheetDeckMount) return;
  currentSheetGame = game;
  lastSheetTrigger = triggerEl || document.activeElement;

  const displayName = tGame(game.id, 'title', game.name);
  if (sheetIcon) sheetIcon.innerHTML = `<img src="${esc(game.icon)}" alt="" width="30" height="30" />`;
  if (sheetTitle) sheetTitle.textContent = displayName;
  if (sheetMeta) sheetMeta.textContent = game.meta;
  if (sheetTryHeroBtn) sheetTryHeroBtn.hidden = !game.hasHeroDemo;
  if (sheetGuideLink) {
    const slug = GAME_GUIDE_SLUGS[game.id];
    sheetGuideLink.hidden = !slug;
    if (slug) sheetGuideLink.setAttribute('href', `/games/${slug}`);
  }

  // Reset plain rules accordion
  if (sheetRulesToggle) sheetRulesToggle.setAttribute('aria-expanded', 'false');
  if (sheetRulesCollapse) sheetRulesCollapse.style.maxHeight = '0px';
  if (sheetRulesDoc) sheetRulesDoc.innerHTML = plainRulesHTML(game.id);

  // Clean up previous flashcard deck and mount production swipeable deck
  if (activeDeckInstance && typeof activeDeckInstance.destroy === 'function') {
    activeDeckInstance.destroy();
    activeDeckInstance = null;
  }
  activeDeckInstance = mountFlashcardDeck(sheetDeckMount, game.id, { variant: 'phone' });

  sheetBackdrop.classList.add('is-open');
  sheetBackdrop.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => document.getElementById('close-game-sheet')?.focus());
}

function closeGameSheet() {
  if (!sheetBackdrop || !sheetBackdrop.classList.contains('is-open')) return;
  sheetBackdrop.classList.remove('is-open');
  sheetBackdrop.setAttribute('aria-hidden', 'true');
  if (gameSheet) gameSheet.style.transform = '';
  document.body.style.overflow = '';
  if (activeDeckInstance && typeof activeDeckInstance.destroy === 'function') {
    activeDeckInstance.destroy();
    activeDeckInstance = null;
  }
  if (lastSheetTrigger && typeof lastSheetTrigger.focus === 'function') lastSheetTrigger.focus();
  lastSheetTrigger = null;
}

document.getElementById('close-game-sheet')?.addEventListener('click', closeGameSheet);
sheetBackdrop?.addEventListener('click', (e) => {
  if (e.target === sheetBackdrop) closeGameSheet();
});

sheetRulesToggle?.addEventListener('click', () => {
  const open = sheetRulesToggle.getAttribute('aria-expanded') === 'true';
  sheetRulesToggle.setAttribute('aria-expanded', String(!open));
  if (sheetRulesCollapse) {
    sheetRulesCollapse.style.maxHeight = open ? '0px' : `${sheetRulesCollapse.scrollHeight + 24}px`;
  }
});

sheetTryHeroBtn?.addEventListener('click', () => {
  const id = currentSheetGame?.id;
  closeGameSheet();
  document.getElementById('interactive-stage')?.scrollIntoView({ behavior: 'smooth', block: 'center' });
  if (id === 'russian-roulette') heroTabsApi.selectByIndex(1, true);
  else heroTabsApi.selectByIndex(0, true);
});

sheetHostBtn?.addEventListener('click', () => {
  closeGameSheet();
  openTrialModal(sheetHostBtn);
});

// Mobile bottom-sheet drag-to-dismiss with Apple rubber-band resistance
const sheetHandle = document.getElementById('sheet-drag-handle');
let sheetStartY = 0;
let sheetDeltaY = 0;
let sheetDragging = false;

sheetHandle?.addEventListener(
  'touchstart',
  (e) => {
    if (window.innerWidth > 640 || !gameSheet) return;
    sheetStartY = e.touches[0].clientY;
    sheetDeltaY = 0;
    sheetDragging = true;
    gameSheet.style.transition = 'none';
  },
  { passive: true },
);

sheetHandle?.addEventListener(
  'touchmove',
  (e) => {
    if (!sheetDragging || !gameSheet) return;
    const raw = e.touches[0].clientY - sheetStartY;
    sheetDeltaY = raw < 0 ? raw * 0.18 : raw;
    gameSheet.style.transform = `translateY(${sheetDeltaY}px)`;
  },
  { passive: true },
);

sheetHandle?.addEventListener('touchend', () => {
  if (!sheetDragging || !gameSheet) return;
  sheetDragging = false;
  gameSheet.style.transition = '';
  if (sheetDeltaY > 90) closeGameSheet();
  else gameSheet.style.transform = '';
});

// ---------------------------------------------------------------------------
// 6. Pricing 2-Tab Switcher + Live /api/billing/plans Hydration
// ---------------------------------------------------------------------------
const pricingPanelHome = document.getElementById('pricing-panel-home');
const pricingPanelTeams = document.getElementById('pricing-panel-teams');

initClipTabs(document.querySelector('[data-clip-tabs="pricing"]'), (btn) => {
  const isTeams = btn.getAttribute('data-pricing-tab') === 'teams';
  if (pricingPanelHome) pricingPanelHome.hidden = isTeams;
  if (pricingPanelTeams) pricingPanelTeams.hidden = !isTeams;
});

let livePlans = {};
let pricingEnabled = false;
let isStagingSite = /^(staging|play-staging)\./i.test(location.hostname);

// Reliable smooth-scroll for in-page anchor links (e.g. "See Passes" -> #pricing)
document.addEventListener('click', (e) => {
  const anchor = e.target.closest?.('a[href^="#"]');
  if (!anchor) return;
  const hash = anchor.getAttribute('href') || '';
  if (hash.length <= 1) return;
  const target = document.getElementById(hash.slice(1));
  if (!target || target.hidden) return;
  e.preventDefault();
  setMobileMenu(false);
  target.scrollIntoView({ behavior: 'smooth', block: 'start' });
  try {
    history.replaceState(null, '', hash);
  } catch {}
});

async function hydratePlans() {
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/billing/plans');
    if (res.ok && res.json) {
      pricingEnabled = !!res.json.pricingEnabled;
      if (res.json.staging) isStagingSite = true;
      for (const p of res.json.plans || []) livePlans[p.id] = p;
      if (!isStagingSite && pricingEnabled) {
        document.querySelectorAll('[data-buy-plan]').forEach((el) => {
          const plan = livePlans[el.dataset.buyPlan || 'night'];
          if (plan?.checkoutUrl && el.tagName === 'A') {
            const decorated =
              typeof window.__whisooDecorateCheckoutUrl === 'function'
                ? window.__whisooDecorateCheckoutUrl(plan.checkoutUrl)
                : plan.checkoutUrl;
            el.setAttribute('href', decorated);
          }
        });
      }
    }
  } catch {
    /* fallback pass modal handles offline or disabled checkout */
  }
}
const plansReady = hydratePlans();

const passModal = document.getElementById('pass-modal');
const passTitle = document.getElementById('pass-modal-title');
const passBadge = document.getElementById('pass-modal-badge');
const passCopy = document.getElementById('pass-modal-copy');
let lastPassTrigger = null;

const FALLBACK_LABELS = {
  night: { name: 'Game Night Pass', badge: '$5.99 · One-time pass' },
  bundle: { name: '5-Night Bundle', badge: '$15.99 · 5 shareable keys' },
  party: { name: 'Big Party Pass', badge: '$19.99 · Up to 40 players' },
  team: { name: 'Team & Offsite Pass', badge: '$69 · Commercial · 40 players' },
  venue: { name: 'Venue & Campus Season Pass', badge: '$99 · 90 days · Unlimited nights' },
};

function closePassModal() {
  if (!passModal || !passModal.classList.contains('is-open')) return;
  passModal.classList.remove('is-open');
  passModal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (lastPassTrigger && typeof lastPassTrigger.focus === 'function') lastPassTrigger.focus();
  lastPassTrigger = null;
}

document.getElementById('pass-close')?.addEventListener('click', closePassModal);
passModal?.addEventListener('click', (e) => {
  if (e.target === passModal) closePassModal();
});
document.getElementById('pass-claim-free-btn')?.addEventListener('click', () => {
  closePassModal();
});

document.addEventListener('click', async (e) => {
  const link = e.target.closest?.('[data-buy-plan]');
  if (!link) return;
  e.preventDefault();
  await plansReady;
  const id = link.dataset.buyPlan || 'night';
  const plan = livePlans[id];
  if (pricingEnabled && plan?.checkoutUrl) {
    const decorated =
      typeof window.__whisooDecorateCheckoutUrl === 'function'
        ? window.__whisooDecorateCheckoutUrl(plan.checkoutUrl)
        : plan.checkoutUrl;
    window.location.href = decorated;
    return;
  }
  lastPassTrigger = link;
  const fb = FALLBACK_LABELS[id] || FALLBACK_LABELS.night;
  if (passBadge) passBadge.textContent = plan ? `${plan.priceLabel} · ${plan.cadence}` : fb.badge;
  if (passTitle) passTitle.textContent = plan ? plan.name : fb.name;
  if (passCopy) {
    passCopy.textContent = isStagingSite
      ? 'Staging sandbox preview — live Gumroad checkout is disabled on staging. Mint a test host key from the staging Admin Dashboard to host a room.'
      : 'Self-serve checkout is opening soon. Start with your Free 1st Night Pass right now, or open the Host Dashboard if you already have a key.';
  }
  if (passModal) {
    passModal.classList.add('is-open');
    passModal.setAttribute('aria-hidden', 'false');
    document.body.style.overflow = 'hidden';
    requestAnimationFrame(() => passTitle?.focus());
  }
});

// ---------------------------------------------------------------------------
// 7. FAQ Measured-Height Accordions
// ---------------------------------------------------------------------------
document.querySelectorAll('#faq-list .faq-item').forEach((item) => {
  const trigger = item.querySelector('.faq-trigger');
  const panel = item.querySelector('.faq-panel');
  if (!trigger || !panel) return;
  trigger.addEventListener('click', () => {
    const isOpen = item.classList.contains('is-open');
    document.querySelectorAll('#faq-list .faq-item.is-open').forEach((other) => {
      if (other !== item) {
        other.classList.remove('is-open');
        other.querySelector('.faq-trigger')?.setAttribute('aria-expanded', 'false');
        const op = other.querySelector('.faq-panel');
        if (op) op.style.maxHeight = '0px';
      }
    });
    item.classList.toggle('is-open', !isOpen);
    trigger.setAttribute('aria-expanded', String(!isOpen));
    panel.style.maxHeight = isOpen ? '0px' : `${panel.scrollHeight}px`;
  });
});

// ---------------------------------------------------------------------------
// 8. Attribution, Visit Ping & Calm 2-Step Free Host Pass Modal (#trial-modal)
// ---------------------------------------------------------------------------
const UTM_STORAGE_KEY = 'whisoo_utm_v1';
const VISIT_SENT_KEY = 'whisoo_visit_sent_v1';
const DEVICE_ID_KEY = 'whisoo_did_v1';

function getOrCreateDeviceId() {
  try {
    let id = localStorage.getItem(DEVICE_ID_KEY) || '';
    if (!/^[a-zA-Z0-9_-]{12,64}$/.test(id)) {
      if (crypto?.randomUUID) id = crypto.randomUUID().replace(/-/g, '');
      else id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 14)}`;
      localStorage.setItem(DEVICE_ID_KEY, id);
    }
    return id;
  } catch {
    return '';
  }
}

function collectDeviceHints() {
  try {
    return {
      tz: Intl.DateTimeFormat().resolvedOptions().timeZone || '',
      lang: navigator.language || '',
      plat: navigator.userAgentData?.platform || navigator.platform || '',
      scr: `${screen?.width || 0}x${screen?.height || 0}x${screen?.colorDepth || 0}`,
      cores: String(navigator.hardwareConcurrency || ''),
    };
  } catch {
    return {};
  }
}

function captureAttribution() {
  if (typeof window.__whisooAttr === 'function') return window.__whisooAttr();
  let saved = {};
  try {
    saved = JSON.parse(sessionStorage.getItem(UTM_STORAGE_KEY) || '{}') || {};
  } catch {}
  const sp = new URLSearchParams(location.search);
  const next = {
    utmSource: sp.get('utm_source') || saved.utmSource || '',
    utmMedium: sp.get('utm_medium') || saved.utmMedium || '',
    utmCampaign: sp.get('utm_campaign') || saved.utmCampaign || '',
    utmContent: sp.get('utm_content') || saved.utmContent || '',
    refCode: sp.get('ref_code') || sp.get('ref') || saved.refCode || '',
    referrer: saved.referrer || document.referrer || '',
  };
  try {
    sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

const attribution = captureAttribution();
function currentAttr() {
  return typeof window.__whisooAttr === 'function' ? window.__whisooAttr() : attribution;
}

(async function recordLandingVisit() {
  try {
    if (sessionStorage.getItem(VISIT_SENT_KEY)) return;
    sessionStorage.setItem(VISIT_SENT_KEY, '1');
    const base = await detectBase();
    apiPost(base, '/funnel/visit', {
      utmSource: attribution.utmSource,
      referrer: attribution.referrer,
    }).catch(() => {});
  } catch {}
})();

const trialModal = document.getElementById('trial-modal');
const trialStep1 = document.getElementById('trial-step-1');
const trialStep2 = document.getElementById('trial-step-2');
const trialForm = document.getElementById('trial-email-form');
const trialEmailInput = document.getElementById('trial-email');
const trialWebsiteInput = document.getElementById('trial-website');
const trialMarketingOptIn = document.getElementById('trial-marketing-optin');
const trialEmailError = document.getElementById('trial-email-error');
const trialSubmitBtn = document.getElementById('trial-submit-btn');
const trialTypoHint = document.getElementById('trial-typo-hint');
const trialTypoSugg = document.getElementById('trial-typo-suggestion');
const trialTypoApply = document.getElementById('trial-typo-apply');
const trialConfirmedEmail = document.getElementById('trial-confirmed-email');
const trialStep2Title = document.getElementById('trial-step2-title');
const trialSentCopy = document.getElementById('trial-sent-copy');
const trialResendBtn = document.getElementById('trial-resend-btn');
const trialChangeEmailBtn = document.getElementById('trial-change-email-btn');
const trialEnrichBlock = document.getElementById('trial-enrich-block');
const chipsSavedMsg = document.getElementById('chips-saved-msg');
const waDetails = document.getElementById('wa-details');
const waForm = document.getElementById('wa-form');
const waPhone = document.getElementById('wa-phone');
const waSubmitBtn = document.getElementById('wa-submit-btn');
const waFeedback = document.getElementById('wa-feedback');

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]{2,}$/;
const TYPO_DOMAINS = {
  'gmial.com': 'gmail.com',
  'gmal.com': 'gmail.com',
  'gamil.com': 'gmail.com',
  'gmail.co': 'gmail.com',
  'yaho.com': 'yahoo.com',
  'yahoo.co': 'yahoo.com',
  'outlok.com': 'outlook.com',
  'hotmial.com': 'hotmail.com',
  'icloud.co': 'icloud.com',
};

let lastTrialTrigger = null;
let currentLeadToken = '';
let lastSubmittedEmail = '';
let trialBusy = false;
let waBusy = false;
let resendTimer = null;

function setTrialError(msg) {
  if (!trialEmailError) return;
  if (msg) {
    trialEmailError.textContent = msg;
    trialEmailError.classList.add('is-visible');
    trialEmailInput?.classList.add('is-error');
  } else {
    trialEmailError.classList.remove('is-visible');
    trialEmailInput?.classList.remove('is-error');
  }
}

function checkTypo(val) {
  const parts = String(val || '').trim().split('@');
  if (parts.length !== 2) return null;
  const fixed = TYPO_DOMAINS[parts[1].toLowerCase()];
  return fixed ? `${parts[0]}@${fixed}` : null;
}

function resetTrialToStep1(preserveEmail = false) {
  if (trialStep1) trialStep1.hidden = false;
  if (trialStep2) trialStep2.hidden = true;
  if (!preserveEmail && trialEmailInput) trialEmailInput.value = '';
  setTrialError('');
  trialTypoHint?.classList.remove('is-visible');
  chipsSavedMsg?.classList.remove('is-visible');
  document.querySelectorAll('#host-chips .host-chip').forEach((c) => c.classList.remove('is-selected'));
  if (waDetails) waDetails.open = false;
  if (waForm) waForm.hidden = false;
  if (waFeedback) {
    waFeedback.hidden = true;
    waFeedback.textContent = '';
    waFeedback.classList.remove('is-error');
  }
}

function openTrialModal(triggerEl = null) {
  if (!trialModal) return;
  lastTrialTrigger = triggerEl || document.activeElement;
  resetTrialToStep1(false);
  if (isStagingSite) {
    setTrialError('Staging sandbox preview — live free-pass emails are disabled on staging. Mint a test key in Admin.');
  }
  trialModal.classList.add('is-open');
  trialModal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => trialEmailInput?.focus());
}

function closeTrialModal() {
  if (!trialModal || !trialModal.classList.contains('is-open')) return;
  trialModal.classList.remove('is-open');
  trialModal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (lastTrialTrigger && typeof lastTrialTrigger.focus === 'function') lastTrialTrigger.focus();
  lastTrialTrigger = null;
}

document.addEventListener('click', (e) => {
  const openBtn = e.target.closest?.('[data-open-trial]');
  if (openBtn) {
    e.preventDefault();
    setMobileMenu(false);
    openTrialModal(openBtn);
    return;
  }
  if (e.target.closest?.('[data-close-trial]')) {
    e.preventDefault();
    closeTrialModal();
  }
});

trialModal?.addEventListener('click', (e) => {
  if (e.target === trialModal) closeTrialModal();
});

trialEmailInput?.addEventListener('blur', () => {
  const val = trialEmailInput.value.trim();
  const suggestion = checkTypo(val);
  if (suggestion && trialTypoHint && trialTypoSugg) {
    trialTypoSugg.textContent = suggestion;
    trialTypoHint.classList.add('is-visible');
  } else {
    trialTypoHint?.classList.remove('is-visible');
  }
  if (val && !EMAIL_RE.test(val)) {
    setTrialError('Enter a valid email like alex@gmail.com.');
  } else {
    setTrialError('');
  }
});

trialEmailInput?.addEventListener('input', () => {
  if (trialEmailInput.classList.contains('is-error')) setTrialError('');
});

trialTypoApply?.addEventListener('click', () => {
  if (trialTypoSugg && trialEmailInput) {
    trialEmailInput.value = trialTypoSugg.textContent || '';
    trialTypoHint?.classList.remove('is-visible');
    setTrialError('');
    trialEmailInput.focus();
  }
});

async function submitTrialEmail(email, isResend = false) {
  const base = await detectBase();
  const attr = currentAttr();
  return apiPost(base, '/trial/claim', {
    email,
    website: String(trialWebsiteInput?.value || ''),
    marketingOptIn: !!trialMarketingOptIn?.checked,
    deviceId: getOrCreateDeviceId(),
    deviceHints: collectDeviceHints(),
    utmSource: attr.utmSource,
    utmMedium: attr.utmMedium,
    utmCampaign: attr.utmCampaign,
    utmContent: attr.utmContent,
    refCode: attr.refCode,
    referrer: attr.referrer,
    sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
    resend: isResend,
  });
}

trialForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (trialBusy) return;
  const val = String(trialEmailInput?.value || '').trim();
  if (!EMAIL_RE.test(val)) {
    setTrialError('Enter a valid email like alex@gmail.com.');
    trialEmailInput?.focus();
    return;
  }

  trialBusy = true;
  setTrialError('');
  if (trialSubmitBtn) {
    trialSubmitBtn.disabled = true;
    trialSubmitBtn.textContent = 'Sending link…';
  }

  try {
    const res = await submitTrialEmail(val, false);
    if (!res.ok) {
      setTrialError(res.error || 'Could not send your Free Host Pass. Please try again.');
      return;
    }

    currentLeadToken = res.json?.leadToken || '';
    lastSubmittedEmail = res.json?.email || val;
    const days = res.json?.keyValidDays || 14;
    const maxP = res.json?.maxPlayers || 10;

    if (trialStep2Title) {
      trialStep2Title.textContent = res.json?.resent ? 'Link re-sent' : 'Check your inbox';
    }
    if (trialConfirmedEmail) trialConfirmedEmail.textContent = lastSubmittedEmail;
    if (trialSentCopy) {
      trialSentCopy.innerHTML = res.json?.alreadySent
        ? `We already sent your 1-click host link to <strong style="color:var(--chalk)">${esc(lastSubmittedEmail)}</strong>. Check Promotions or Spam — it stays valid for ${esc(String(days))} days (up to ${esc(String(maxP))} players).`
        : `We sent your 1-click host link to <strong style="color:var(--chalk)">${esc(lastSubmittedEmail)}</strong>. Check Promotions or Spam if it takes more than a minute.`;
    }
    if (trialEnrichBlock) trialEnrichBlock.hidden = !currentLeadToken;
    if (waDetails) waDetails.hidden = !currentLeadToken || !!res.json?.hasPhone;

    if (trialStep1) trialStep1.hidden = true;
    if (trialStep2) trialStep2.hidden = false;
    // Calm confirmation: focus lands on Step-2 heading, NEVER on the phone input
    requestAnimationFrame(() => trialStep2Title?.focus());
  } catch {
    setTrialError('Network error. Check your connection and try again.');
  } finally {
    trialBusy = false;
    if (trialSubmitBtn) {
      trialSubmitBtn.disabled = false;
      trialSubmitBtn.textContent = 'Send My Free Host Link';
    }
  }
});

trialResendBtn?.addEventListener('click', async () => {
  if (trialResendBtn.disabled || !lastSubmittedEmail) return;
  trialResendBtn.disabled = true;
  let secs = 30;
  trialResendBtn.textContent = `Resend in ${secs}s`;
  clearInterval(resendTimer);
  resendTimer = setInterval(() => {
    secs -= 1;
    if (secs <= 0) {
      clearInterval(resendTimer);
      trialResendBtn.disabled = false;
      trialResendBtn.textContent = 'Resend link';
    } else {
      trialResendBtn.textContent = `Resend in ${secs}s`;
    }
  }, 1000);

  try {
    const res = await submitTrialEmail(lastSubmittedEmail, true);
    if (res.ok) showToast(`Link resent to ${lastSubmittedEmail}.`);
    else showToast(res.error || 'Could not resend right now.');
  } catch {
    showToast('Network error while resending.');
  }
});

trialChangeEmailBtn?.addEventListener('click', () => {
  resetTrialToStep1(true);
  requestAnimationFrame(() => {
    trialEmailInput?.focus();
    trialEmailInput?.select();
  });
});

// Step-2 Optional 1-Tap Host Chips (PATCH /api/leads/enrich)
document.querySelectorAll('#host-chips .host-chip').forEach((chip) => {
  chip.addEventListener('click', async () => {
    document.querySelectorAll('#host-chips .host-chip').forEach((c) => c.classList.remove('is-selected'));
    chip.classList.add('is-selected');
    if (chipsSavedMsg) chipsSavedMsg.classList.add('is-visible');
    if (!currentLeadToken) return;
    try {
      const base = await detectBase();
      await fetch(`${base}/api/leads/enrich`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          leadToken: currentLeadToken,
          leadSegment: chip.getAttribute('data-segment') || '',
          sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
        }),
      });
    } catch {}
  });
});

// Step-2 Collapsed Optional WhatsApp Reminder (POST /api/trial/phone)
waForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (waBusy || !currentLeadToken) return;
  const phone = String(waPhone?.value || '').trim();
  if (!phone) {
    if (waFeedback) {
      waFeedback.textContent = 'Enter a phone or WhatsApp number.';
      waFeedback.classList.add('is-error');
      waFeedback.hidden = false;
    }
    return;
  }
  waBusy = true;
  if (waSubmitBtn) {
    waSubmitBtn.disabled = true;
    waSubmitBtn.textContent = 'Saving…';
  }
  try {
    const base = await detectBase();
    const res = await apiPost(base, '/trial/phone', {
      leadToken: currentLeadToken,
      phone,
      phoneOptIn: true,
    });
    if (!res.ok) {
      if (waFeedback) {
        waFeedback.textContent = res.error || 'Could not save your number.';
        waFeedback.classList.add('is-error');
        waFeedback.hidden = false;
      }
      return;
    }
    waForm.hidden = true;
    if (waFeedback) {
      waFeedback.textContent = `✓ Saved (${res.json?.phone || phone}). We will only ping you for major drops.`;
      waFeedback.classList.remove('is-error');
      waFeedback.hidden = false;
    }
  } catch {
    if (waFeedback) {
      waFeedback.textContent = 'Network error. Please try again.';
      waFeedback.classList.add('is-error');
      waFeedback.hidden = false;
    }
  } finally {
    waBusy = false;
    if (waSubmitBtn) {
      waSubmitBtn.disabled = false;
      waSubmitBtn.textContent = 'Save';
    }
  }
});

// ---------------------------------------------------------------------------
// 9. Slim 2-Field Team & Venue Host Kit Modal (#kit-modal -> POST /api/leads/team)
// ---------------------------------------------------------------------------
const kitModal = document.getElementById('kit-modal');
const kitStep1 = document.getElementById('kit-step-1');
const kitStep2 = document.getElementById('kit-step-2');
const kitForm = document.getElementById('kit-form');
const kitEmail = document.getElementById('kit-email');
const kitWebsite = document.getElementById('kit-website');
const kitEmailErr = document.getElementById('kit-email-error');
const kitSubmitBtn = document.getElementById('kit-submit-btn');
const kitSentCopy = document.getElementById('kit-sent-copy');
const kitStep2Title = document.getElementById('kit-step2-title');
let selectedKitSetting = 'team';
let lastKitTrigger = null;
let kitBusy = false;

function openKitModal(defaultSetting = 'team', triggerEl = null) {
  if (!kitModal) return;
  lastKitTrigger = triggerEl || document.activeElement;
  selectedKitSetting = ['team', 'campus', 'venue'].includes(defaultSetting) ? defaultSetting : 'team';
  if (kitStep1) kitStep1.hidden = false;
  if (kitStep2) kitStep2.hidden = true;
  if (kitEmailErr) {
    kitEmailErr.textContent = isStagingSite
      ? 'Staging sandbox preview — live Host Kit emails are disabled on staging.'
      : 'Enter a valid email address.';
    kitEmailErr.classList.toggle('is-visible', isStagingSite);
  }
  kitEmail?.classList.remove('is-error');
  document.querySelectorAll('#kit-setting-chips .host-chip').forEach((c) => {
    c.classList.toggle('is-selected', c.getAttribute('data-setting') === selectedKitSetting);
  });
  kitModal.classList.add('is-open');
  kitModal.setAttribute('aria-hidden', 'false');
  document.body.style.overflow = 'hidden';
  requestAnimationFrame(() => kitEmail?.focus());
}

function closeKitModal() {
  if (!kitModal || !kitModal.classList.contains('is-open')) return;
  kitModal.classList.remove('is-open');
  kitModal.setAttribute('aria-hidden', 'true');
  document.body.style.overflow = '';
  if (lastKitTrigger && typeof lastKitTrigger.focus === 'function') lastKitTrigger.focus();
  lastKitTrigger = null;
}

document.addEventListener('click', (e) => {
  const openTeam = e.target.closest?.('[data-open-team-modal]');
  if (openTeam) {
    e.preventDefault();
    openKitModal(openTeam.dataset.openTeamModal || 'team', openTeam);
    return;
  }
  if (e.target.closest?.('[data-close-kit]')) {
    closeKitModal();
  }
});

kitModal?.addEventListener('click', (e) => {
  if (e.target === kitModal) closeKitModal();
});

document.querySelectorAll('#kit-setting-chips .host-chip').forEach((chip) => {
  chip.addEventListener('click', () => {
    selectedKitSetting = chip.getAttribute('data-setting') || 'team';
    document.querySelectorAll('#kit-setting-chips .host-chip').forEach((c) => c.classList.remove('is-selected'));
    chip.classList.add('is-selected');
  });
});

kitForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (kitBusy) return;
  const email = String(kitEmail?.value || '').trim();
  const valid = EMAIL_RE.test(email);
  kitEmail?.classList.toggle('is-error', !valid);
  if (kitEmailErr) {
    kitEmailErr.textContent = 'Enter a valid email address.';
    kitEmailErr.classList.toggle('is-visible', !valid);
  }
  if (!valid) {
    kitEmail?.focus();
    return;
  }
  kitBusy = true;
  if (kitSubmitBtn) {
    kitSubmitBtn.disabled = true;
    kitSubmitBtn.textContent = 'Sending kit…';
  }
  try {
    const base = await detectBase();
    const attr = currentAttr();
    const res = await apiPost(base, '/leads/team', {
      email,
      leadSegment: selectedKitSetting,
      groupSize: '20-40',
      website: String(kitWebsite?.value || ''),
      utmSource: attr.utmSource,
      utmMedium: attr.utmMedium,
      utmCampaign: attr.utmCampaign,
      utmContent: attr.utmContent,
      refCode: attr.refCode,
      referrer: attr.referrer,
      sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
    });
    if (!res.ok) {
      if (kitEmailErr) {
        kitEmailErr.textContent = res.error || 'Could not send your Host Kit. Please try again.';
        kitEmailErr.classList.add('is-visible');
      }
      return;
    }
    if (kitSentCopy) {
      kitSentCopy.innerHTML = `We emailed the 60-minute Host Run-of-Show and a solo TV preview pass to <strong style="color:var(--chalk)">${esc(res.json?.email || email)}</strong>.`;
    }
    if (kitStep1) kitStep1.hidden = true;
    if (kitStep2) kitStep2.hidden = false;
    requestAnimationFrame(() => kitStep2Title?.focus());
  } catch {
    if (kitEmailErr) {
      kitEmailErr.textContent = 'Network error. Please try again.';
      kitEmailErr.classList.add('is-visible');
    }
  } finally {
    kitBusy = false;
    if (kitSubmitBtn) {
      kitSubmitBtn.disabled = false;
      kitSubmitBtn.textContent = 'Send Host Kit PDF';
    }
  }
});

// Global ESC closes any open overlay
window.addEventListener('keydown', (e) => {
  if (e.key !== 'Escape') return;
  closeGameSheet();
  closeTrialModal();
  closeKitModal();
  closePassModal();
  if (mobileNav && mobileNav.classList.contains('is-open')) setMobileMenu(false);
});

// Deep links from static SEO pages:
//   /?trial=1      → open the Free Host Pass modal
//   /?kit=1        → open the Team & Venue Host Kit modal (Team & Offsite page CTA)
//   /?plan=team#pricing → select the Teams & Venues pricing tab and scroll to pricing
const landingParams = new URLSearchParams(location.search);
if (landingParams.get('trial') === '1') {
  openTrialModal();
}
if (landingParams.get('kit') === '1') {
  openKitModal('team');
}
if (landingParams.get('plan') === 'team') {
  document.querySelector('[data-pricing-tab="teams"]')?.click();
  if (location.hash === '#pricing') {
    requestAnimationFrame(() => document.getElementById('pricing')?.scrollIntoView({ block: 'start' }));
  }
}

// Dynamic copyright year
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());
