// Whisoo ON-AIR STUDIO marketing page interactions:
// - Broadcast nav scroll elevation + accessible mobile drawer
// - Working Live Dual-Screen Sync Simulator (Time Auction hold-to-bid, Virus release, Victory Podium reveal)
// - Asymmetric 6-Game Broadcast Program Ledger hydrated from /api/games with TV vs Phone schematics
// - Live prepaid pass Gumroad checkout hydration from /api/billing/plans (+ fallback modal when disabled)
// - 4-Step Interactive Demo Modal with explicit Pause/Play toggle, Escape/backdrop close, focus restoration

import { detectBase, apiGet, apiPost } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';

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
// 1. Broadcast Header scroll state + Accessible Mobile Drawer
// ---------------------------------------------------------------------------
const siteHeader = document.getElementById('site-header');
const menuBtn = document.getElementById('nav-menu-btn');
const mobileDrawer = document.getElementById('mobile-drawer');

function syncHeaderScroll() {
  if (!siteHeader) return;
  siteHeader.classList.toggle('is-scrolled', window.scrollY > 12);
}
window.addEventListener('scroll', syncHeaderScroll, { passive: true });
syncHeaderScroll();

function setMobileDrawer(open) {
  if (!menuBtn || !mobileDrawer) return;
  menuBtn.setAttribute('aria-expanded', String(open));
  menuBtn.setAttribute('aria-label', open ? 'Close navigation menu' : 'Open navigation menu');
  mobileDrawer.hidden = !open;
}

menuBtn?.addEventListener('click', () => {
  const isOpen = menuBtn.getAttribute('aria-expanded') === 'true';
  setMobileDrawer(!isOpen);
});

document.querySelectorAll('[data-drawer-close]').forEach((link) => {
  link.addEventListener('click', () => setMobileDrawer(false));
});

// ---------------------------------------------------------------------------
// 2. Working Live Dual-Screen Sync Simulator (3 Live Channels)
// ---------------------------------------------------------------------------
const simTabs = Array.from(document.querySelectorAll('[data-sim-channel]'));
const simTvPanels = Array.from(document.querySelectorAll('[data-sim-tv]'));
const simPhonePanels = Array.from(document.querySelectorAll('[data-sim-phone]'));
const simViewport = document.getElementById('sim-viewport');
const simTvProgram = document.getElementById('sim-tv-program');
const simTvClock = document.getElementById('sim-tv-clock');
const phoneHeaderTag = document.getElementById('phone-header-tag');

const CHANNEL_META = {
  auction: {
    prefix: 'TIME AUCTION · ',
    short: 'LOT 04 / 13',
    clock: '00:11',
    phoneTag: 'PLAYER PHONE · MAYA',
  },
  virus: {
    prefix: 'THE VIRUS GAME · ',
    short: 'ROUND 3',
    clock: '04:19',
    phoneTag: 'PRIVATE ROLE · SEAT #7',
  },
  podium: {
    prefix: 'FINAL STANDINGS · ',
    short: 'FRIDAY NIGHT',
    clock: 'FINALE',
    phoneTag: 'HOST CUE DECK · FINALE',
  },
};

let activeChannel = 'auction';

function selectSimChannel(channel) {
  if (!CHANNEL_META[channel]) return;
  activeChannel = channel;
  simTabs.forEach((btn) => {
    const active = btn.dataset.simChannel === channel;
    btn.classList.toggle('is-active', active);
    btn.setAttribute('aria-selected', String(active));
    if (active && simViewport) simViewport.setAttribute('aria-labelledby', btn.id);
  });
  simTvPanels.forEach((p) => {
    p.hidden = p.dataset.simTv !== channel;
  });
  simPhonePanels.forEach((p) => {
    p.hidden = p.dataset.simPhone !== channel;
  });
  const meta = CHANNEL_META[channel];
  if (simTvProgram) {
    simTvProgram.innerHTML = `<span class="tv-prog-full">${esc(meta.prefix)}</span>${esc(meta.short)}`;
  }
  if (simTvClock) simTvClock.textContent = meta.clock;
  if (phoneHeaderTag) phoneHeaderTag.textContent = meta.phoneTag;
}

simTabs.forEach((btn) => {
  btn.addEventListener('click', () => selectSimChannel(btn.dataset.simChannel));
});

// ---- Channel 01: Time Auction (Real Hold-to-Bid + Single-Click Burst) ----
const INITIAL_BUDGET_MS = 272800; // 04:32.80
let auctionBudgetMs = INITIAL_BUDGET_MS;
let auctionHolding = false;
let auctionHoldStart = 0;
let auctionLastHoldMs = 0;
let auctionRaf = 0;
let auctionLotWon = false;

const phoneAuctionClock = document.getElementById('phone-auction-clock');
const phoneAuctionHold = document.getElementById('phone-auction-hold');
const phoneAuctionHint = document.getElementById('phone-auction-hint');
const btnAuctionHold = document.getElementById('btn-auction-hold');
const btnAuctionReset = document.getElementById('btn-auction-reset');
const auctionMeterLabel = document.getElementById('auction-meter-label');
const auctionMeterVal = document.getElementById('auction-meter-val');
const auctionMeterFill = document.getElementById('auction-meter-fill');
const auctionChyron = document.getElementById('auction-chyron');
const auctionMayaPts = document.getElementById('auction-maya-pts');

function fmtClockMs(ms) {
  const clamped = Math.max(0, Math.round(ms));
  const mins = Math.floor(clamped / 60000);
  const secs = Math.floor((clamped % 60000) / 1000);
  const cs = Math.floor((clamped % 1000) / 10);
  return `${String(mins).padStart(2, '0')}:${String(secs).padStart(2, '0')}.${String(cs).padStart(2, '0')}`;
}

function fmtHoldSec(ms) {
  return `${(Math.max(0, ms) / 1000).toFixed(2)}s`;
}

function updateAuctionUI(liveHoldMs) {
  const liveBudget = Math.max(0, auctionBudgetMs - liveHoldMs);
  if (phoneAuctionClock) {
    phoneAuctionClock.textContent = fmtClockMs(liveBudget);
    phoneAuctionClock.classList.toggle('is-burning', auctionHolding);
  }
  const shownHold = auctionHolding ? liveHoldMs : auctionLastHoldMs;
  if (phoneAuctionHold) phoneAuctionHold.textContent = fmtHoldSec(shownHold);
  if (auctionMeterVal) auctionMeterVal.textContent = fmtHoldSec(shownHold);
  if (auctionMeterFill) {
    const pct = Math.min(100, (shownHold / 6000) * 100);
    auctionMeterFill.style.width = `${pct.toFixed(1)}%`;
  }
}

function auctionTick() {
  if (!auctionHolding) return;
  const elapsed = performance.now() - auctionHoldStart;
  updateAuctionUI(elapsed);
  if (auctionMeterLabel) {
    auctionMeterLabel.textContent = 'LIVE BID IN PROGRESS — burning private clock…';
  }
  auctionRaf = requestAnimationFrame(auctionTick);
}

function commitAuctionBid(holdMs) {
  auctionBudgetMs = Math.max(0, auctionBudgetMs - holdMs);
  auctionLastHoldMs = holdMs;
  auctionHolding = false;
  if (auctionRaf) cancelAnimationFrame(auctionRaf);
  auctionRaf = 0;

  btnAuctionHold?.classList.remove('is-holding');
  if (btnAuctionHold) btnAuctionHold.textContent = 'Hold to Bid Again';

  const won = holdMs >= 4200;
  if (won && !auctionLotWon) {
    auctionLotWon = true;
    if (auctionMayaPts) auctionMayaPts.textContent = '42 pts';
  }

  updateAuctionUI(0);

  if (auctionMeterLabel) {
    auctionMeterLabel.textContent = won
      ? `LOT 04 WON — Maya outlasted Leo (4.20s)`
      : `Bid locked at ${fmtHoldSec(holdMs)} — Leo leads at 4.20s`;
  }
  if (auctionChyron) {
    auctionChyron.textContent = won
      ? `SOLD! Maya held ${fmtHoldSec(holdMs)} and stole the Imperial Ruby (+18 pts) to take 1st place.`
      : `Maya burned ${fmtHoldSec(holdMs)} (all-pay). Hold past 4.20s to beat Leo’s hidden bid.`;
  }
  if (phoneAuctionHint) {
    phoneAuctionHint.textContent = `Deducted ${fmtHoldSec(holdMs)} from private clock`;
  }
}

function startAuctionHold() {
  if (auctionHolding) return;
  auctionHolding = true;
  auctionHoldStart = performance.now();
  btnAuctionHold?.classList.add('is-holding');
  if (btnAuctionHold) btnAuctionHold.textContent = 'Burning Clock… Release';
  auctionRaf = requestAnimationFrame(auctionTick);
}

function endAuctionHold() {
  if (!auctionHolding) return;
  const elapsed = performance.now() - auctionHoldStart;
  // A quick tap/click (< 220ms) commits a crisp 4.35s winning burst so both press-hold and single-click work cleanly.
  const effectiveMs = elapsed < 220 ? 4350 : elapsed;
  commitAuctionBid(effectiveMs);
}

let pointerBidHandled = false;

btnAuctionHold?.addEventListener('pointerdown', (e) => {
  e.preventDefault();
  pointerBidHandled = true;
  startAuctionHold();
});
window.addEventListener('pointerup', () => {
  if (auctionHolding) endAuctionHold();
});
btnAuctionHold?.addEventListener('pointercancel', () => {
  if (auctionHolding) endAuctionHold();
});
btnAuctionHold?.addEventListener('click', () => {
  if (pointerBidHandled) {
    pointerBidHandled = false;
    return;
  }
  commitAuctionBid(4350);
});
btnAuctionHold?.addEventListener('keydown', (e) => {
  if ((e.key === ' ' || e.key === 'Enter') && !e.repeat) {
    e.preventDefault();
    startAuctionHold();
  }
});
btnAuctionHold?.addEventListener('keyup', (e) => {
  if (e.key === ' ' || e.key === 'Enter') {
    e.preventDefault();
    endAuctionHold();
  }
});

btnAuctionReset?.addEventListener('click', () => {
  if (auctionRaf) cancelAnimationFrame(auctionRaf);
  auctionHolding = false;
  auctionBudgetMs = INITIAL_BUDGET_MS;
  auctionLastHoldMs = 0;
  auctionLotWon = false;
  if (btnAuctionHold) {
    btnAuctionHold.classList.remove('is-holding');
    btnAuctionHold.textContent = 'Hold to Bid';
  }
  if (auctionMayaPts) auctionMayaPts.textContent = '24 pts';
  if (auctionMeterLabel) auctionMeterLabel.textContent = 'Blind auction open — press your phone to bid';
  if (auctionChyron) auctionChyron.textContent = 'All-pay blind bid: hold longer than Leo’s 4.20s to steal Lot 04.';
  if (phoneAuctionHint) phoneAuctionHint.textContent = 'Press & hold (or tap) to burn live ms';
  updateAuctionUI(0);
});

// ---- Channel 02: The Virus Game (Live Secret Release) ----
let virusReleased = false;
const btnVirusRelease = document.getElementById('btn-virus-release');
const btnVirusReset = document.getElementById('btn-virus-reset');
const virusInfectedCount = document.getElementById('virus-infected-count');
const virusSeatIvy = document.getElementById('virus-seat-ivy');
const virusLog = document.getElementById('virus-log');
const virusChyron = document.getElementById('virus-chyron');
const phoneVirusHint = document.getElementById('phone-virus-hint');

function setVirusState(released) {
  virusReleased = released;
  if (virusInfectedCount) virusInfectedCount.textContent = released ? '4' : '3';
  virusSeatIvy?.classList.toggle('is-infected', released);
  if (btnVirusRelease) {
    btnVirusRelease.textContent = released ? 'Virus Released — Seat #6 Infected' : 'Release Virus';
  }
  if (virusChyron) {
    virusChyron.textContent = released
      ? 'ALERT · Outbreak spread to #6 Ivy — 4 players infected across the circle.'
      : 'Waiting on secret phone actions before round resolution.';
  }
  if (phoneVirusHint) {
    phoneVirusHint.textContent = released ? 'TV roster & chyron updated live' : 'Updates TV infection count live';
  }
  if (virusLog) {
    virusLog.innerHTML = released
      ? `<li class="is-new">ALERT · #6 Ivy contracted the virus silently.</li>
         <li>Round 3 opened — whispers active.</li>
         <li>Cure research reached 1 of 2 samples.</li>`
      : `<li>Round 3 opened — whispers active.</li>
         <li>Cure research reached 1 of 2 samples.</li>
         <li>Seat 04 Kai eliminated at dawn.</li>`;
  }
}

btnVirusRelease?.addEventListener('click', () => setVirusState(true));
btnVirusReset?.addEventListener('click', () => setVirusState(false));

// ---- Channel 03: Victory Podium (Live Secret Winning Phrase Reveal) ----
let podiumRevealed = false;
const btnPodiumReveal = document.getElementById('btn-podium-reveal');
const btnPodiumReset = document.getElementById('btn-podium-reset');
const podiumQuoteBox = document.getElementById('podium-quote-box');
const podiumStatusTag = document.getElementById('podium-status-tag');
const podiumColWinner = document.getElementById('podium-col-winner');
const phonePodiumHint = document.getElementById('phone-podium-hint');

function setPodiumState(revealed) {
  podiumRevealed = revealed;
  if (podiumQuoteBox) {
    podiumQuoteBox.classList.toggle('is-revealed', revealed);
    podiumQuoteBox.textContent = revealed
      ? '“Crown stays with me all season long.”'
      : 'Secret Winning Phrase sealed — trigger Reveal Winner on the phone deck.';
  }
  if (podiumStatusTag) {
    podiumStatusTag.textContent = revealed
      ? '♫ VICTORY THEME PLAYING · CHAMPION CROWNED'
      : 'SESSION FINALE · 4 GAMES PLAYED';
  }
  podiumColWinner?.classList.toggle('is-crowned', revealed);
  if (btnPodiumReveal) {
    btnPodiumReveal.textContent = revealed ? 'Winner Revealed on TV' : 'Reveal Winner';
  }
  if (phonePodiumHint) {
    phonePodiumHint.textContent = revealed ? 'Maya’s Winning Phrase is live on screen' : 'Triggers TV finale chyron';
  }
}

btnPodiumReveal?.addEventListener('click', () => setPodiumState(true));
btnPodiumReset?.addEventListener('click', () => setPodiumState(false));

// Subtle live broadcast clock tick on Virus channel when visible
let virusSecs = 4 * 60 + 19;
setInterval(() => {
  if (document.hidden || activeChannel !== 'virus' || !simTvClock) return;
  virusSecs = virusSecs <= 0 ? 4 * 60 + 19 : virusSecs - 1;
  simTvClock.textContent = `${String(Math.floor(virusSecs / 60)).padStart(2, '0')}:${String(virusSecs % 60).padStart(2, '0')}`;
}, 1000);

// ---------------------------------------------------------------------------
// 3. Asymmetric 6-Game Broadcast Program Ledger (Hydrated from /api/games)
// ---------------------------------------------------------------------------
const GAME_SCHEMATICS = {
  virus: {
    code: 'CH 01',
    defaultTitle: 'The Virus Game',
    defaultTagline: 'Whispers, hidden roles, and a spreading infection.',
    defaultDesc:
      'Hidden Terrorists release a virus that spreads along a circle of numbers while Citizens race to develop a cure — and neutral roles chase points of their own.',
    defaultPlayers: '7+ · big table (up to pass limit)',
    defaultDuration: '45–120 min',
    isBig: true,
    tvCopy: 'Public seat circle, round timer, alive/infected counts, and dawn outbreak reveals.',
    phoneCopy: 'Your hidden role, secret partner, and private action deck (Release Virus, Research Cure, Seal Guess).',
    tvHtml: `
      <div class="sch-row is-alert"><span>Infected count</span><strong>3 / 7 ALIVE</strong></div>
      <div class="sch-row"><span>Cure research progress</span><strong>1 / 2 LABS</strong></div>
      <div class="sch-row"><span>Round 3 clock</span><strong>04:19</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-alert"><span>Role</span><strong>TERRORIST #7</strong></div>
      <div class="sch-row"><span>Partner</span><strong>#2 LEO</strong></div>
      <div class="sch-btn-mock is-alert">Release Virus</div>
    `,
  },
  'remove-one': {
    code: 'CH 02',
    defaultTitle: 'Remove One',
    defaultTagline: 'Play two cards. Keep one. Don’t get matched.',
    defaultDesc:
      'Everyone plays two cards face down, then secretly keeps one. Duplicate numbers cancel out — the lowest unique number wins points across three deck cycles.',
    defaultPlayers: '2+ · up to pass limit',
    defaultDuration: '15–30 min',
    isBig: false,
    tvCopy: 'Revealed 2-card pairs, voided duplicate matches struck out, lowest unique winner, and checkpoint bonuses.',
    phoneCopy: 'Your private hand of cards 1–8, face-down pair selector, and secret keep-one lock.',
    tvHtml: `
      <div class="sch-cards">
        <div class="sch-card is-void">1</div>
        <div class="sch-card is-void">1</div>
        <div class="sch-card is-picked">2</div>
        <div class="sch-card">5</div>
      </div>
      <div class="sch-row is-brass"><span>Lowest unique wins</span><strong>CARD 2 · +2 PTS</strong></div>
      <div class="sch-row"><span>Checkpoint tally</span><strong>ROUND 3 / 6</strong></div>
    `,
    phoneHtml: `
      <div class="sch-cards">
        <div class="sch-card is-picked">2</div>
        <div class="sch-card">4</div>
        <div class="sch-card is-picked">6</div>
        <div class="sch-card is-void">8</div>
      </div>
      <div class="sch-btn-mock">Keep Card 2 · Return 6</div>
    `,
  },
  'hidden-word': {
    code: 'CH 03',
    defaultTitle: 'Hidden Word',
    defaultTagline: 'AI semantic clues — push past 95% proximity or pay.',
    defaultDesc:
      'Each setter works through five given nouns, giving one-word clues until a clue scores 95% or higher on the AI similarity engine — triggering an all-table guessing race.',
    defaultPlayers: '2+ · up to pass limit',
    defaultDuration: '30–60 min',
    isBig: false,
    tvCopy: 'Live AI semantic similarity bar, 20-clue history log, stage multiplier (1 → 2 → 6 pts), and guess timer.',
    phoneCopy: 'Setter’s secret 5-word envelope or guessers’ simultaneous answer input + extra slot purchase.',
    tvHtml: `
      <div class="sch-row is-brass"><span>Clue #07 · “glacier”</span><strong>96.4% HIT</strong></div>
      <div class="sch-meter"><span style="width:96%"></span></div>
      <div class="sch-row"><span>Guessing window</span><strong>OPEN · STAGE 2</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row"><span>Envelope word 2/5</span><strong>ICEBERG</strong></div>
      <div class="sch-row is-brass"><span>Setter bank</span><strong>+2 PTS</strong></div>
      <div class="sch-btn-mock">Submit Clue / Guess</div>
    `,
  },
  'rules-race': {
    code: 'CH 04',
    defaultTitle: 'Rules Race',
    defaultTagline: 'Draft secret rules that bend every dice roll.',
    defaultDesc:
      'Every player secretly picks a personal movement rule before racing down a shared tile track. Land on an office to grab an escape ticket, roll again, or rewrite the public group rule.',
    defaultPlayers: '2+ · up to pass limit',
    defaultDuration: '20–35 min',
    isBig: false,
    tvCopy: 'Full tile race board, live dice rolls, Prison cell status, and the active public Group Rule.',
    phoneCopy: 'Your secret Personal Rule card (only you know why you jumped forward) plus Escape Ticket actions.',
    tvHtml: `
      <div class="sch-row is-brass"><span>Active Group Rule</span><strong>ROLL 1 → +2 TILES</strong></div>
      <div class="sch-row"><span>Board leader</span><strong>ZOE · TILE 19</strong></div>
      <div class="sch-row is-alert"><span>In Prison</span><strong>KAI (0 TICKETS)</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-brass"><span>Personal Rule</span><strong>SECRET TRIGGER</strong></div>
      <div class="sch-row"><span>Escape Tickets</span><strong>2 HELD</strong></div>
      <div class="sch-btn-mock">Roll Standard Die</div>
    `,
  },
  'gem-black-market': {
    code: 'CH 05',
    defaultTitle: 'Gem Black Market',
    defaultTagline: 'Forced swaps, dumped bombs, and a secret Manitto ally.',
    defaultDesc:
      'Two forced swap passes send gems and bombs around the table. Dump a bomb for +3 points, pay to peek at Buyers’ slots, and multiply your total by your secret Manitto partner.',
    defaultPlayers: '8+ · big table (up to pass limit)',
    defaultDuration: '30–45 min',
    isBig: true,
    tvCopy: 'Active CW/CCW swap order, hidden Buyers’ demand slots, trash pile, and dramatic round scoring.',
    phoneCopy: 'Your private gem or Bomb (−6 / −4), swap target picker, Pay-to-Peek spy tool, and Manitto status.',
    tvHtml: `
      <div class="sch-row"><span>Swap Pass 2 (CCW)</span><strong>TURN: SEAT #4</strong></div>
      <div class="sch-row is-brass"><span>Buyers’ Demand</span><strong>3 SEALED SLOTS</strong></div>
      <div class="sch-row is-alert"><span>Bomb dump bonus</span><strong>+3 PTS INSTANT</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-alert"><span>Current Hand</span><strong>BOMB −6</strong></div>
      <div class="sch-row"><span>Secret Manitto</span><strong>REVEALED AT END</strong></div>
      <div class="sch-btn-mock">Swap Card / Peek (−1)</div>
    `,
  },
  'time-auction': {
    code: 'CH 06',
    defaultTitle: 'Time Auction',
    defaultTagline: 'Hold to bid. Spend your own clock to steal the gems.',
    defaultDesc:
      'Every player starts with a private clock. Each lot is a blind all-pay auction for a gemstone token — hold your phone to bid, longest hold wins, and every second burned is gone forever.',
    defaultPlayers: '2+ · up to pass limit',
    defaultDuration: '15–35 min',
    isBig: false,
    tvCopy: 'Current gemstone lot (type × karat value), silent blind bidding window, and post-lot duration reveal.',
    phoneCopy: 'Your private remaining clock, full unsorted token catalogue, and tactile Hold-to-Bid trigger.',
    tvHtml: `
      <div class="sch-row is-brass"><span>Lot 04 · Ruby</span><strong>6 KT × 3 = 18 PTS</strong></div>
      <div class="sch-meter"><span style="width:72%"></span></div>
      <div class="sch-row"><span>Bid visibility</span><strong>BLIND ALL-PAY</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-brass"><span>Private Clock</span><strong>04:32.80</strong></div>
      <div class="sch-row"><span>Catalogue</span><strong>13 LOTS VIEWED</strong></div>
      <div class="sch-btn-mock">Hold to Bid</div>
    `,
  },
  'russian-roulette': {
    code: 'CH 07',
    defaultTitle: 'Russian Roulette',
    defaultTagline: '33% live chambers. Peek, pass, spin — or pull the trigger.',
    defaultDesc:
      'A rotating cylinder loaded with live rounds scaled to ~33% of active players. Pull the trigger to survive and score Nerve points, or burn your 1× Peek, 1× Pass, and 1× Spin tokens to out-bluff the table. Larger teams run in Quarterfinal → Grand Final heats.',
    defaultPlayers: '6+ · big table (or tournament batches)',
    defaultDuration: '10–25 min',
    isBig: true,
    tvCopy: 'Rotating precision SVG cylinder, live chamber odds, shooter spotlight, faint eliminated seats, and round action log.',
    phoneCopy: 'Giant Pull Trigger button, private 1× Chamber Check shield, 1× Pass the Gun betrayal, and 1× Spin Cylinder.',
    tvHtml: `
      <div class="sch-row is-alert"><span>Cylinder Odds</span><strong>3 LIVE / 9 CHAMBERS (33%)</strong></div>
      <div class="sch-row is-brass"><span>Holding Gun</span><strong>SEAT #4 · MAYA</strong></div>
      <div class="sch-row"><span>Last Shot</span><strong>CLICK · +1 NERVE</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-alert"><span>Private Peek</span><strong>LIVE ROUND</strong></div>
      <div class="sch-row"><span>Tactics Left</span><strong>PASS 1× · SPIN 1×</strong></div>
      <div class="sch-btn-mock is-alert">Pull Trigger / Pass</div>
    `,
  },
};

let catalogGames = Object.entries(GAME_SCHEMATICS).map(([id, s]) => ({
  id,
  title: s.defaultTitle,
  tagline: s.defaultTagline,
  description: s.defaultDesc,
  playersText: s.defaultPlayers,
  durationText: s.defaultDuration,
  isBig: s.isBig,
  ...s,
}));

const ledgerEl = document.getElementById('program-ledger');
const dossierIcon = document.getElementById('dossier-icon');
const dossierCode = document.getElementById('dossier-code');
const dossierPlayers = document.getElementById('dossier-players');
const dossierDuration = document.getElementById('dossier-duration');
const dossierTitle = document.getElementById('dossier-title');
const dossierDesc = document.getElementById('dossier-desc');
const dossierTvSchematic = document.getElementById('dossier-tv-schematic');
const dossierTvCopy = document.getElementById('dossier-tv-copy');
const dossierPhoneSchematic = document.getElementById('dossier-phone-schematic');
const dossierPhoneCopy = document.getElementById('dossier-phone-copy');

const KNOWN_GAME_ICONS = new Set([
  'virus',
  'remove-one',
  'hidden-word',
  'rules-race',
  'gem-black-market',
  'time-auction',
  'russian-roulette',
  'tournament',
]);

function gameIconUrl(id) {
  return KNOWN_GAME_ICONS.has(id) ? `/icons/games/${id}.svg` : '/icons/whisoo-mark.svg';
}

let selectedGameId = 'virus';

function renderDossier(gameId) {
  const g = catalogGames.find((item) => item.id === gameId) || catalogGames[0];
  if (!g) return;
  selectedGameId = g.id;

  if (dossierIcon) {
    dossierIcon.innerHTML = `<img src="${esc(gameIconUrl(g.id))}" alt="" width="40" height="40">`;
  }
  if (dossierCode) dossierCode.textContent = g.code;
  if (dossierPlayers) dossierPlayers.textContent = g.playersText;
  if (dossierDuration) dossierDuration.textContent = g.durationText;
  if (dossierTitle) dossierTitle.textContent = g.title;
  if (dossierDesc) dossierDesc.textContent = g.description;
  if (dossierTvSchematic) dossierTvSchematic.innerHTML = g.tvHtml;
  if (dossierTvCopy) dossierTvCopy.textContent = g.tvCopy;
  if (dossierPhoneSchematic) dossierPhoneSchematic.innerHTML = g.phoneHtml;
  if (dossierPhoneCopy) dossierPhoneCopy.textContent = g.phoneCopy;

  ledgerEl?.querySelectorAll('[data-game-id]').forEach((row) => {
    const active = row.dataset.gameId === g.id;
    row.classList.toggle('is-active', active);
    row.setAttribute('aria-selected', String(active));
  });
}

function renderLedgerRows() {
  if (!ledgerEl) return;
  ledgerEl.innerHTML = catalogGames
    .map(
      (g, idx) => `
      <button class="ledger-row${g.id === selectedGameId ? ' is-active' : ''}" type="button" role="option" aria-selected="${g.id === selectedGameId}" data-game-id="${esc(g.id)}">
        <span class="ledger-ico" aria-hidden="true"><img src="${esc(gameIconUrl(g.id))}" alt="" width="30" height="30" loading="lazy"></span>
        <div class="ledger-main">
          <div class="ledger-title-line">
            <span class="ledger-title"><span class="ledger-ch">${String(idx + 1).padStart(2, '0')}</span> ${esc(g.title)}</span>
            <span class="ledger-dur">${esc(g.durationText)}</span>
          </div>
          <span class="ledger-hook">${esc(g.tagline)}</span>
          <span class="ledger-players${g.isBig ? ' is-big' : ''}">${esc(g.playersText)}</span>
        </div>
      </button>`,
    )
    .join('');

  ledgerEl.querySelectorAll('[data-game-id]').forEach((row) => {
    row.addEventListener('click', () => renderDossier(row.dataset.gameId));
  });
}

renderLedgerRows();
renderDossier(selectedGameId);

async function hydrateGames() {
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/games');
    const games = res.ok && Array.isArray(res.json?.games) ? res.json.games : null;
    if (!games || !games.length) return;

    catalogGames = games.map((g, i) => {
      const sch = GAME_SCHEMATICS[g.id] || {
        code: `CH ${String(i + 1).padStart(2, '0')}`,
        isBig: Number(g.minPlayers) >= 7,
        tvCopy: 'Public stage clock, standings, and dramatic round reveals.',
        phoneCopy: 'Private actions, secret hands, and real-time room sync.',
        tvHtml: `<div class="sch-row is-brass"><span>Live TV Stage</span><strong>ACTIVE</strong></div>`,
        phoneHtml: `<div class="sch-btn-mock">Private Controller</div>`,
      };
      const min = Number(g.minPlayers) || 2;
      const isBig = min >= 7;
      const playersText = isBig
        ? `${min}+ · big table (up to pass limit)`
        : g.maxPlayers != null
          ? `${min}–${g.maxPlayers} players`
          : `${min}+ · up to pass limit`;

      return {
        ...sch,
        id: g.id,
        code: `CH ${String(i + 1).padStart(2, '0')}`,
        title: g.title || sch.defaultTitle,
        tagline: g.tagline || sch.defaultTagline || '',
        description: g.description || sch.defaultDesc || '',
        playersText,
        durationText: g.durationLabel || sch.defaultDuration || '',
        isBig,
      };
    });

    renderLedgerRows();
    renderDossier(selectedGameId);
    updateDynamicGameCopy(catalogGames);
  } catch {
    /* keep static fallback schematics */
  }
}

function updateDynamicGameCopy(list) {
  const count = Array.isArray(list) ? list.length : 0;
  if (!count) return;
  document.querySelectorAll('[data-game-count-label]').forEach((el) => {
    el.textContent = `${count} live games & growing`;
  });
  document.querySelectorAll('[data-all-games-phrase]').forEach((el) => {
    el.textContent = `all ${count} games`;
  });
  document.querySelectorAll('[data-all-games-cap]').forEach((el) => {
    el.textContent = `All ${count} games`;
  });
  const faqEl = document.getElementById('faq-player-counts');
  if (faqEl) {
    const small = list.filter((g) => !g.isBig).map((g) => `<strong>${esc(g.title)}</strong>`);
    const big = list.filter((g) => g.isBig).map((g) => `<strong>${esc(g.title)}</strong>`);
    const joinList = (arr) =>
      arr.length <= 1 ? arr[0] || '' : `${arr.slice(0, -1).join(', ')}, and ${arr[arr.length - 1]}`;
    faqEl.innerHTML = `${small.length ? `${joinList(small)} start at just <strong>2 players</strong>. ` : ''}${
      big.length ? `${joinList(big)} are tuned for larger tables (6–8+ players). ` : ''
    }Big groups (up to 40 players) can also play in built-in <strong>Tournament Batches</strong> (Quarterfinals → Grand Final).`;
  }
}
hydrateGames();

// ---------------------------------------------------------------------------
// 4. Live Prepaid Pass Checkout Hydration (/api/billing/plans)
// ---------------------------------------------------------------------------
let livePlans = {};
let pricingEnabled = false;
let isStagingSite = /^(staging|play-staging)\./i.test(location.hostname);

async function hydratePlans() {
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/billing/plans');
    if (res.ok && res.json) {
      pricingEnabled = !!res.json.pricingEnabled;
      if (res.json.staging) isStagingSite = true;
      for (const p of res.json.plans || []) livePlans[p.id] = p;
      if (isStagingSite) {
        const pricingSec = document.getElementById('pricing');
        if (pricingSec) pricingSec.hidden = true;
        document.querySelectorAll('a[href="#pricing"], [data-open-trial]').forEach((el) => {
          el.hidden = true;
        });
      } else if (pricingEnabled) {
        document.querySelectorAll('[data-buy-plan]').forEach((el) => {
          const plan = livePlans[el.dataset.buyPlan || 'night'];
          if (plan?.checkoutUrl && el.tagName === 'A') {
            el.setAttribute('href', plan.checkoutUrl);
          }
        });
      }
    }
  } catch {
    /* graceful fallback modal when offline or disabled */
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
  bundle: { name: '5-Night Bundle', badge: '$15.99 · 5 host keys' },
  party: { name: 'Party & Team Pass', badge: '$12.99 · Up to 40 players' },
};

function closePassModal() {
  if (!passModal || passModal.hidden) return;
  passModal.hidden = true;
  if (lastPassTrigger && typeof lastPassTrigger.focus === 'function') {
    lastPassTrigger.focus();
  }
  lastPassTrigger = null;
}

document.getElementById('pass-close')?.addEventListener('click', closePassModal);
passModal?.addEventListener('click', (e) => {
  if (e.target === passModal) closePassModal();
});

document.addEventListener('click', async (e) => {
  const link = e.target.closest?.('[data-buy-plan]');
  if (!link) return;
  e.preventDefault();
  await plansReady;
  const id = link.dataset.buyPlan || 'night';
  const plan = livePlans[id];
  if (pricingEnabled && plan?.checkoutUrl) {
    window.location.href = plan.checkoutUrl;
    return;
  }
  lastPassTrigger = link;
  const fb = FALLBACK_LABELS[id] || FALLBACK_LABELS.night;
  if (passBadge) passBadge.textContent = plan ? `${plan.priceLabel} · ${plan.cadence}` : fb.badge;
  if (passTitle) passTitle.textContent = plan ? plan.name : fb.name;
  if (passCopy) {
    passCopy.textContent =
      'Self-serve checkout is opening soon. Already have a Whisoo host creation key? Open the Host Dashboard now to start your game night immediately.';
  }
  if (passModal) {
    passModal.hidden = false;
    passModal.querySelector('.modal-surface')?.focus();
  }
});

// ---------------------------------------------------------------------------
// 5. 4-Step Interactive Demo Modal (Pause/Play toggle + Focus Restoration)
// ---------------------------------------------------------------------------
const DEMO_SCENES = [
  {
    title: '1. Host opens a private session & locks the TV',
    caption:
      'Redeem your single-use key, set an optional 4-digit Recovery PIN, and pair the living-room TV via private link or 4-digit host approval.',
    html: `
      <div class="tv-kpi-strip" style="margin-bottom:14px">
        <div class="tv-kpi"><span class="kpi-label">Room Code</span><strong class="kpi-val">GVWZ</strong></div>
        <div class="tv-kpi"><span class="kpi-label">TV Lock</span><strong class="kpi-val">ACTIVE</strong></div>
        <div class="tv-kpi"><span class="kpi-label">Players</span><strong class="kpi-val">9</strong></div>
      </div>
      <div class="sch-row is-brass" style="margin-bottom:8px"><span>Host Recovery PIN</span><strong>SET · 4 DIGITS</strong></div>
      <div class="sch-row" style="margin-bottom:8px"><span>QR Lobby</span><strong>9 FRIENDS SCANNED IN 15s</strong></div>
      <div class="sch-row"><span>Next Cue</span><strong>LAUNCH THE VIRUS GAME</strong></div>
    `,
  },
  {
    title: '2. Every phone becomes a private game controller',
    caption:
      'Zero app installs. Secret roles, hidden cards, blind bid clocks, and private clues appear strictly on each player’s phone browser.',
    html: `
      <div class="sch-row is-alert" style="margin-bottom:10px"><span>Private Screen · Maya</span><strong>TERRORIST #7</strong></div>
      <div class="sch-row" style="margin-bottom:10px"><span>Secret Partner</span><strong>#2 LEO</strong></div>
      <div class="sch-row" style="margin-bottom:12px"><span>Table Status</span><strong>KEEP HIDDEN FROM NEIGHBORS</strong></div>
      <div style="display:grid;grid-template-columns:1fr 1fr;gap:10px">
        <div class="sch-btn-mock is-alert">Release Virus</div>
        <div class="sch-btn-mock">Seal Guess</div>
      </div>
    `,
  },
  {
    title: '3. Big-screen tension, timers & live reveals',
    caption:
      'The shared TV orchestrates every countdown, public broadcast chyron, and round resolution with studio audio cues.',
    html: `
      <div class="tv-kpi-strip" style="margin-bottom:14px">
        <div class="tv-kpi"><span class="kpi-label">Alive</span><strong class="kpi-val">7</strong></div>
        <div class="tv-kpi is-alert"><span class="kpi-label">Infected</span><strong class="kpi-val">4</strong></div>
        <div class="tv-kpi"><span class="kpi-label">Cure Lab</span><strong class="kpi-val">1 / 2</strong></div>
      </div>
      <div class="tv-chyron is-alert">Round 3 resolved — Cure lab advanced to 1/2 while outbreak reached Seat #6 Ivy.</div>
    `,
  },
  {
    title: '4. Cumulative scoreboard & Winning Phrase podium',
    caption:
      'Play back-to-back games in one room. End Session triggers confetti, the victory theme, and blasts the winner’s secret Winning Phrase onto the TV.',
    html: `
      <div class="demo-podium-scene">
        <div class="tv-podium-quote is-revealed">“Crown stays with me all season long.”</div>
        <div class="demo-podium-bars">
          <div class="podium-col p2">
            <span class="podium-score">28 pts</span>
            <div class="podium-block"><span>2</span></div>
            <span class="podium-name">Leo</span>
          </div>
          <div class="podium-col p1 is-crowned">
            <span class="podium-score">42 pts</span>
            <div class="podium-block"><span>1</span></div>
            <span class="podium-name">Maya</span>
          </div>
          <div class="podium-col p3">
            <span class="podium-score">19 pts</span>
            <div class="podium-block"><span>3</span></div>
            <span class="podium-name">Sam</span>
          </div>
        </div>
      </div>
    `,
  },
];

const demoModal = document.getElementById('demo-modal');
const demoStage = document.getElementById('demo-stage');
const demoTitle = document.getElementById('demo-title');
const demoCaption = document.getElementById('demo-caption');
const demoStepBtns = Array.from(document.querySelectorAll('[data-demo-step]'));
const demoAutoplayToggle = document.getElementById('demo-autoplay-toggle');

let demoIdx = 0;
let demoTimer = null;
let demoPaused = false;
let lastDemoTrigger = null;

function syncAutoplayButton() {
  if (!demoAutoplayToggle) return;
  demoAutoplayToggle.textContent = demoPaused ? 'Play' : 'Pause';
  demoAutoplayToggle.setAttribute('aria-pressed', String(demoPaused));
}

function startDemoTimer() {
  if (demoTimer) clearInterval(demoTimer);
  demoTimer = null;
  if (demoPaused) return;
  demoTimer = setInterval(() => renderDemoStep(demoIdx + 1), 6000);
}

function renderDemoStep(idx) {
  demoIdx = ((idx % DEMO_SCENES.length) + DEMO_SCENES.length) % DEMO_SCENES.length;
  const sc = DEMO_SCENES[demoIdx];
  if (demoTitle) demoTitle.textContent = sc.title;
  if (demoCaption) demoCaption.textContent = sc.caption;
  if (demoStage) demoStage.innerHTML = sc.html;
  demoStepBtns.forEach((b, i) => {
    const active = i === demoIdx;
    b.classList.toggle('is-active', active);
    b.setAttribute('aria-selected', String(active));
  });
}

function openDemo(startIdx = 0, triggerEl = null) {
  if (!demoModal) return;
  lastDemoTrigger = triggerEl || document.activeElement;
  demoPaused = false;
  syncAutoplayButton();
  renderDemoStep(startIdx);
  demoModal.hidden = false;
  demoModal.querySelector('.modal-surface')?.focus();
  startDemoTimer();
}

function closeDemo() {
  if (!demoModal || demoModal.hidden) return;
  demoModal.hidden = true;
  if (demoTimer) clearInterval(demoTimer);
  demoTimer = null;
  if (lastDemoTrigger && typeof lastDemoTrigger.focus === 'function') {
    lastDemoTrigger.focus();
  }
  lastDemoTrigger = null;
}

document.querySelectorAll('[data-open-demo]').forEach((btn) => {
  btn.addEventListener('click', (e) => {
    e.preventDefault();
    openDemo(Number(btn.dataset.openDemo) || 0, btn);
  });
});

demoStepBtns.forEach((b) => {
  b.addEventListener('click', () => {
    renderDemoStep(Number(b.dataset.demoStep) || 0);
    if (!demoPaused) startDemoTimer();
  });
});

demoAutoplayToggle?.addEventListener('click', () => {
  demoPaused = !demoPaused;
  syncAutoplayButton();
  startDemoTimer();
});

document.getElementById('demo-close')?.addEventListener('click', closeDemo);
document.getElementById('demo-buy-link')?.addEventListener('click', closeDemo);
demoModal?.addEventListener('click', (e) => {
  if (e.target === demoModal) closeDemo();
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closeDemo();
    closePassModal();
    closeTrialModal();
    setMobileDrawer(false);
  }
});

// ---------------------------------------------------------------------------
// 6. Silent UTM / Referrer Funnel Capture + Progressive 2-Step Free Trial Modal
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
    referrer: saved.referrer || document.referrer || '',
  };
  try {
    sessionStorage.setItem(UTM_STORAGE_KEY, JSON.stringify(next));
  } catch {}
  return next;
}

const attribution = captureAttribution();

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
const trialEmailForm = document.getElementById('trial-email-form');
const trialEmailInput = document.getElementById('trial-email');
const trialWebsiteInput = document.getElementById('trial-website');
const trialMarketingOptIn = document.getElementById('trial-marketing-optin');
const trialError = document.getElementById('trial-error');
const trialSubmitBtn = document.getElementById('trial-submit');
const trialSentTitle = document.getElementById('trial-sent-title');
const trialSentEmail = document.getElementById('trial-sent-email');
const trialSentCopy = document.getElementById('trial-sent-copy');
const trialPhoneBox = document.getElementById('trial-phone-box');
const trialPhoneForm = document.getElementById('trial-phone-form');
const trialPhoneInput = document.getElementById('trial-phone');
const trialPhoneSubmitBtn = document.getElementById('trial-phone-submit');
const trialPhoneError = document.getElementById('trial-phone-error');
const trialPhoneOk = document.getElementById('trial-phone-ok');

let lastTrialTrigger = null;
let currentLeadToken = '';
let trialBusy = false;
let trialPhoneBusy = false;

function resetTrialModalToStep1() {
  if (trialStep1) trialStep1.hidden = false;
  if (trialStep2) trialStep2.hidden = true;
  if (trialError) {
    trialError.textContent = '';
    trialError.hidden = true;
  }
  if (trialPhoneError) {
    trialPhoneError.textContent = '';
    trialPhoneError.hidden = true;
  }
  if (trialPhoneOk) {
    trialPhoneOk.textContent = '';
    trialPhoneOk.hidden = true;
  }
  if (trialPhoneForm) trialPhoneForm.hidden = false;
  if (trialPhoneBox) trialPhoneBox.hidden = false;
}

function openTrialModal(triggerEl = null) {
  if (!trialModal) return;
  lastTrialTrigger = triggerEl || document.activeElement;
  resetTrialModalToStep1();
  trialModal.hidden = false;
  requestAnimationFrame(() => trialEmailInput?.focus());
}

function closeTrialModal() {
  if (!trialModal || trialModal.hidden) return;
  trialModal.hidden = true;
  if (lastTrialTrigger && typeof lastTrialTrigger.focus === 'function') {
    lastTrialTrigger.focus();
  }
  lastTrialTrigger = null;
}

document.addEventListener('click', (e) => {
  const openTrigger = e.target.closest?.('[data-open-trial]');
  if (openTrigger) {
    e.preventDefault();
    setMobileDrawer(false);
    openTrialModal(openTrigger);
    return;
  }
  const closeTrigger = e.target.closest?.('[data-trial-close]');
  if (closeTrigger) {
    e.preventDefault();
    closeTrialModal();
  }
});

trialModal?.addEventListener('click', (e) => {
  if (e.target === trialModal) closeTrialModal();
});

trialEmailForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (trialBusy) return;
  const email = String(trialEmailInput?.value || '').trim();
  if (!email) {
    if (trialError) {
      trialError.textContent = 'Please enter your email address.';
      trialError.hidden = false;
    }
    trialEmailInput?.focus();
    return;
  }
  trialBusy = true;
  if (trialError) trialError.hidden = true;
  if (trialSubmitBtn) {
    trialSubmitBtn.disabled = true;
    trialSubmitBtn.textContent = 'Sending pass…';
  }
  try {
    const base = await detectBase();
    const res = await apiPost(base, '/trial/claim', {
      email,
      website: String(trialWebsiteInput?.value || ''),
      marketingOptIn: !!trialMarketingOptIn?.checked,
      deviceId: getOrCreateDeviceId(),
      deviceHints: collectDeviceHints(),
      utmSource: attribution.utmSource,
      utmMedium: attribution.utmMedium,
      utmCampaign: attribution.utmCampaign,
      utmContent: attribution.utmContent,
      referrer: attribution.referrer,
      sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
    });
    if (!res.ok) {
      if (trialError) {
        trialError.textContent = res.error || 'Could not send your Free Host Pass. Please try again.';
        trialError.hidden = false;
      }
      return;
    }
    currentLeadToken = res.json?.leadToken || '';
    if (trialSentTitle) {
      trialSentTitle.textContent = res.json?.resent ? 'Pass re-sent — check your inbox!' : 'Check your inbox!';
    }
    if (trialSentEmail) trialSentEmail.textContent = res.json?.email || email;
    if (trialSentCopy && res.json?.alreadySent) {
      trialSentCopy.innerHTML = `We already sent your 1-click Free Host Pass to <strong>${esc(res.json.email || email)}</strong>. Check your inbox (and spam folder) — it’s valid for 7 days.`;
    } else if (trialSentCopy) {
      const countText = catalogGames.length ? `all ${catalogGames.length} games` : 'all games included';
      trialSentCopy.innerHTML = `We emailed your 1-click Free Host Pass to <strong>${esc(res.json?.email || email)}</strong>. Open it anytime in the next 7 days (${esc(countText)}, up to 8 players).`;
    }
    if (trialPhoneBox) {
      trialPhoneBox.hidden = !currentLeadToken || !!res.json?.hasPhone;
    }
    if (trialStep1) trialStep1.hidden = true;
    if (trialStep2) trialStep2.hidden = false;
    requestAnimationFrame(() => {
      if (trialPhoneBox && !trialPhoneBox.hidden) trialPhoneInput?.focus();
      else document.getElementById('trial-done-btn')?.focus();
    });
  } catch {
    if (trialError) {
      trialError.textContent = 'Network error. Please check your connection and try again.';
      trialError.hidden = false;
    }
  } finally {
    trialBusy = false;
    if (trialSubmitBtn) {
      trialSubmitBtn.disabled = false;
      trialSubmitBtn.textContent = 'Email My Free Pass';
    }
  }
});

trialPhoneForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (trialPhoneBusy || !currentLeadToken) return;
  const phone = String(trialPhoneInput?.value || '').trim();
  if (!phone) {
    if (trialPhoneError) {
      trialPhoneError.textContent = 'Enter a phone or WhatsApp number, or tap Done to skip.';
      trialPhoneError.hidden = false;
    }
    return;
  }
  trialPhoneBusy = true;
  if (trialPhoneError) trialPhoneError.hidden = true;
  if (trialPhoneSubmitBtn) {
    trialPhoneSubmitBtn.disabled = true;
    trialPhoneSubmitBtn.textContent = 'Saving…';
  }
  try {
    const base = await detectBase();
    const res = await apiPost(base, '/trial/phone', {
      leadToken: currentLeadToken,
      phone,
      phoneOptIn: true,
    });
    if (!res.ok) {
      if (trialPhoneError) {
        trialPhoneError.textContent = res.error || 'Could not save your number.';
        trialPhoneError.hidden = false;
      }
      return;
    }
    if (trialPhoneForm) trialPhoneForm.hidden = true;
    if (trialPhoneOk) {
      trialPhoneOk.textContent = `✓ Saved (${res.json?.phone || phone}) — we’ll only ping you for major game drops.`;
      trialPhoneOk.hidden = false;
    }
  } catch {
    if (trialPhoneError) {
      trialPhoneError.textContent = 'Network error — try again.';
      trialPhoneError.hidden = false;
    }
  } finally {
    trialPhoneBusy = false;
    if (trialPhoneSubmitBtn) {
      trialPhoneSubmitBtn.disabled = false;
      trialPhoneSubmitBtn.textContent = 'Save';
    }
  }
});

// Auto-open Free Trial modal when linked via /?trial=1 (e.g. from /host)
if (new URLSearchParams(location.search).get('trial') === '1') {
  openTrialModal();
}

// Dynamic copyright year
const yearEl = document.getElementById('year');
if (yearEl) yearEl.textContent = String(new Date().getFullYear());
