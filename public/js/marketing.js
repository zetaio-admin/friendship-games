// Whisoo ON-AIR STUDIO marketing page interactions:
// - Broadcast nav scroll elevation + accessible mobile drawer
// - Playable 3-Channel Dual-Screen Micro-Round Simulator (Remove One 1-Tap Bluff, Russian Roulette Peek/Pass, Night Finale)
// - Dynamic Broadcast Program Ledger hydrated from /api/games with plain-English newbie copy + TV vs Phone schematics
// - Live prepaid pass Gumroad checkout hydration from /api/billing/plans (+ fallback modal when disabled)
// - Progressive 2-Step Free Trial Modal with UTM/device funnel capture

import { detectBase, apiGet, apiPost } from '/js/shared/conn.js';
import { initTheme } from '/js/shared/theme.js';
import { tGame, onLangChange } from '/js/shared/i18n.js';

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
// 2. Playable 3-Channel Dual-Screen Micro-Round Simulator
// ---------------------------------------------------------------------------
const simTabs = Array.from(document.querySelectorAll('[data-sim-channel]'));
const simTvPanels = Array.from(document.querySelectorAll('[data-sim-tv]'));
const simPhonePanels = Array.from(document.querySelectorAll('[data-sim-phone]'));
const simViewport = document.getElementById('sim-viewport');
const simTvProgram = document.getElementById('sim-tv-program');
const simTvClock = document.getElementById('sim-tv-clock');
const phoneHeaderTag = document.getElementById('phone-header-tag');
const phoneActionCue = document.getElementById('phone-action-cue');

const CHANNEL_META = {
  'remove-one': {
    prefix: 'REMOVE ONE · ',
    short: 'ROUND 4 / 6',
    clock: '00:14',
    phoneTag: 'YOUR PHONE',
    cue: 'TAP A CARD · 1 ROUND',
  },
  roulette: {
    prefix: 'RUSSIAN ROULETTE · ',
    short: 'ROUND 3',
    clock: '00:22',
    phoneTag: 'YOUR PHONE · #1',
    cue: 'PLAY YOUR TURN',
  },
  podium: {
    prefix: 'NIGHT FINALE · ',
    short: '4 GAMES PLAYED',
    clock: 'FINALE',
    phoneTag: 'HOST PHONE',
    cue: 'REVEAL THE WINNER',
  },
};

let activeChannel = 'remove-one';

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
  if (phoneActionCue) phoneActionCue.textContent = meta.cue;
}

simTabs.forEach((btn) => {
  btn.addEventListener('click', () => selectSimChannel(btn.dataset.simChannel));
});

// ---- Channel 01: Remove One (1-Tap Bluff, 2 Playable Branches) ----
const rmSpeech = document.getElementById('rm-speech');
const rmSpeaker = document.getElementById('rm-speaker');
const rmSpeechLine = document.getElementById('rm-speech-line');
const rmChyron = document.getElementById('rm-chyron');
const rmPtsYou = document.getElementById('rm-pts-you');
const rmPtsLeo = document.getElementById('rm-pts-leo');
const rmPhonePrompt = document.getElementById('rm-phone-prompt');
const rmPhoneHint = document.getElementById('rm-phone-hint');
const btnRmKeep1 = document.getElementById('btn-rm-keep-1');
const btnRmKeep4 = document.getElementById('btn-rm-keep-4');
const btnRmReset = document.getElementById('btn-rm-reset');

const rmCards = {
  you: {
    box: document.getElementById('rm-card-you'),
    slot: document.getElementById('rm-slot-you'),
    status: document.getElementById('rm-status-you'),
  },
  leo: {
    box: document.getElementById('rm-card-leo'),
    slot: document.getElementById('rm-slot-leo'),
    status: document.getElementById('rm-status-leo'),
  },
  zoe: {
    box: document.getElementById('rm-card-zoe'),
    slot: document.getElementById('rm-slot-zoe'),
    status: document.getElementById('rm-status-zoe'),
  },
  kai: {
    box: document.getElementById('rm-card-kai'),
    slot: document.getElementById('rm-slot-kai'),
    status: document.getElementById('rm-status-kai'),
  },
};

function setRmCardState(who, stateClass, slotHtml, statusText) {
  const c = rmCards[who];
  if (!c) return;
  c.box?.classList.remove('is-win', 'is-tied', 'is-muted');
  if (stateClass) c.box?.classList.add(stateClass);
  if (c.slot) c.slot.innerHTML = slotHtml;
  if (c.status) c.status.textContent = statusText;
}

function resetRemoveOne() {
  rmSpeech?.classList.remove('is-reaction', 'is-alert');
  if (rmSpeaker) rmSpeaker.textContent = 'LEO ACROSS THE COUCH';
  if (rmSpeechLine) rmSpeechLine.textContent = '“Save yourself the trouble, I’m keeping 1.”';
  if (rmChyron) {
    rmChyron.classList.remove('is-alert');
    rmChyron.textContent = 'Lowest unique card wins +2 pts. Ties cancel each other out.';
  }
  if (rmPtsYou) rmPtsYou.textContent = '6 pts';
  if (rmPtsLeo) rmPtsLeo.textContent = '6 pts';
  if (rmPhonePrompt) rmPhonePrompt.textContent = 'Pick one card to keep. Lowest unique number wins. Ties cancel out.';
  if (rmPhoneHint) rmPhoneHint.textContent = 'Only your phone sees your pick';
  btnRmKeep1?.classList.remove('is-selected', 'is-dimmed');
  btnRmKeep4?.classList.remove('is-selected', 'is-dimmed');
  if (btnRmReset) btnRmReset.hidden = true;

  setRmCardState('you', '', '<span class="rm-mini-chip">1</span><span class="rm-mini-chip">4</span>', 'Picking…');
  setRmCardState('leo', '', '<span class="rm-mini-chip">1</span><span class="rm-mini-chip">2</span>', 'Locked');
  setRmCardState('zoe', '', '<span class="rm-mini-chip">2</span><span class="rm-mini-chip">5</span>', 'Locked');
  setRmCardState('kai', '', '<span class="rm-mini-chip">2</span><span class="rm-mini-chip">3</span>', 'Locked');
}

function playRemoveOne(pick) {
  btnRmKeep1?.classList.toggle('is-selected', pick === 1);
  btnRmKeep1?.classList.toggle('is-dimmed', pick !== 1);
  btnRmKeep4?.classList.toggle('is-selected', pick === 4);
  btnRmKeep4?.classList.toggle('is-dimmed', pick !== 4);
  if (btnRmReset) btnRmReset.hidden = false;

  rmSpeech?.classList.add('is-reaction');
  rmSpeech?.classList.toggle('is-alert', pick === 4);

  if (pick === 1) {
    // Branch A: You called Leo's bluff — Leo actually played 2, tying Zoe!
    setRmCardState('you', 'is-win', '<span class="rm-big-flip">1</span>', 'WIN +2 PTS');
    setRmCardState('leo', 'is-tied', '<span class="rm-big-flip">2</span>', 'TIED · VOID');
    setRmCardState('zoe', 'is-tied', '<span class="rm-big-flip">2</span>', 'TIED · VOID');
    setRmCardState('kai', 'is-muted', '<span class="rm-big-flip">3</span>', 'Safe · 0');
    if (rmSpeaker) rmSpeaker.textContent = 'LEO · ROOM REACTION';
    if (rmSpeechLine) rmSpeechLine.textContent = '“No way you actually called that. Who plays a 1?”';
    if (rmChyron) {
      rmChyron.classList.remove('is-alert');
      rmChyron.textContent = 'You called Leo’s bluff. Lowest unique card takes Round 4 (+2 pts).';
    }
    if (rmPtsYou) rmPtsYou.textContent = '8 pts';
    if (rmPtsLeo) rmPtsLeo.textContent = '6 pts';
    if (rmPhonePrompt) rmPhonePrompt.textContent = 'You kept 1 and stole the round. Want to see what happens if you played safe?';
    if (rmPhoneHint) rmPhoneHint.textContent = 'TV flipped all 4 cards live';
  } else {
    // Branch B: You played safe with 4 — Leo wasn't bluffing!
    setRmCardState('you', 'is-muted', '<span class="rm-big-flip">4</span>', 'Too high · 0');
    setRmCardState('leo', 'is-win', '<span class="rm-big-flip">1</span>', 'WIN +2 PTS');
    setRmCardState('zoe', 'is-tied', '<span class="rm-big-flip">2</span>', 'TIED · VOID');
    setRmCardState('kai', 'is-tied', '<span class="rm-big-flip">2</span>', 'TIED · VOID');
    if (rmSpeaker) rmSpeaker.textContent = 'LEO · ROOM REACTION';
    if (rmSpeechLine) rmSpeechLine.textContent = '“Told you I wasn’t lying. Next round’s on you.”';
    if (rmChyron) {
      rmChyron.classList.add('is-alert');
      rmChyron.textContent = 'Zoe and Kai tied on 2. Leo stole Round 4 with a 1.';
    }
    if (rmPtsYou) rmPtsYou.textContent = '6 pts';
    if (rmPtsLeo) rmPtsLeo.textContent = '8 pts';
    if (rmPhonePrompt) rmPhonePrompt.textContent = 'You played it safe and Leo took the lead. Tap 1 to call his bluff instead.';
    if (rmPhoneHint) rmPhoneHint.textContent = 'Try Keep 1 to see the bluff flip';
  }
}

btnRmKeep1?.addEventListener('click', () => playRemoveOne(1));
btnRmKeep4?.addEventListener('click', () => playRemoveOne(4));
btnRmReset?.addEventListener('click', resetRemoveOne);

// ---- Channel 02: Russian Roulette (Peek → Pass/Spin or Direct Pull) ----
const rrSpeech = document.getElementById('rr-speech');
const rrSpeaker = document.getElementById('rr-speaker');
const rrSpeechLine = document.getElementById('rr-speech-line');
const rrCylinderWrap = document.getElementById('rr-cylinder-wrap');
const rrOddsLabel = document.getElementById('rr-odds-label');
const rrSeatYou = document.getElementById('rr-seat-you');
const rrSeatYouState = document.getElementById('rr-seat-you-state');
const rrSeatLeo = document.getElementById('rr-seat-leo');
const rrSeatLeoState = document.getElementById('rr-seat-leo-state');
const rrTvBadge = document.getElementById('rr-tv-badge');
const rrBadgeKicker = document.getElementById('rr-badge-kicker');
const rrTvOutcome = document.getElementById('rr-tv-outcome');
const rrChyron = document.getElementById('rr-chyron');
const rrPeekBanner = document.getElementById('rr-peek-banner');
const rrPhonePrompt = document.getElementById('rr-phone-prompt');
const rrPhoneHint = document.getElementById('rr-phone-hint');
const rrStep1Actions = document.getElementById('rr-step1-actions');
const rrStep2Actions = document.getElementById('rr-step2-actions');
const btnRrPeek = document.getElementById('btn-rr-peek');
const btnRrPull = document.getElementById('btn-rr-pull');
const btnRrPass = document.getElementById('btn-rr-pass');
const btnRrSpin = document.getElementById('btn-rr-spin');
const btnRrReset = document.getElementById('btn-rr-reset');

function resetRoulette() {
  rrSpeech?.classList.remove('is-reaction', 'is-alert');
  if (rrSpeaker) rrSpeaker.textContent = 'MAYA FROM THE TABLE';
  if (rrSpeechLine) rrSpeechLine.textContent = '“Relax, it’s empty. Just pull it.”';
  rrCylinderWrap?.classList.remove('is-bang', 'is-safe', 'is-spun');
  if (rrOddsLabel) rrOddsLabel.textContent = '2 LIVE / 6 CHAMBERS';
  rrSeatYou?.classList.remove('is-out', 'is-safe-win');
  rrSeatYou?.classList.add('is-active-turn');
  if (rrSeatYouState) rrSeatYouState.textContent = 'Holding Gun';
  rrSeatLeo?.classList.remove('is-out', 'is-active-turn');
  if (rrSeatLeoState) rrSeatLeoState.textContent = 'Safe · 2 pts';
  rrTvBadge?.classList.remove('is-bang', 'is-safe');
  if (rrBadgeKicker) rrBadgeKicker.textContent = 'CHAMBER READY';
  if (rrTvOutcome) rrTvOutcome.textContent = 'YOUR TURN';
  if (rrChyron) {
    rrChyron.classList.add('is-alert');
    rrChyron.textContent = '1 in 3 chance the next chamber is live. You still have 1 secret Peek.';
  }
  if (rrPeekBanner) rrPeekBanner.hidden = true;
  if (rrPhonePrompt) {
    rrPhonePrompt.hidden = false;
    rrPhonePrompt.textContent = 'Your turn with the gun. Peek inside secretly, or pull the trigger.';
  }
  if (rrStep1Actions) rrStep1Actions.hidden = false;
  if (rrStep2Actions) rrStep2Actions.hidden = true;
  if (rrPhoneHint) rrPhoneHint.textContent = '1× Peek stays private on your phone';
  if (btnRrReset) {
    btnRrReset.hidden = true;
    btnRrReset.textContent = 'Reset round';
  }
}

btnRrPeek?.addEventListener('click', () => {
  if (rrPeekBanner) rrPeekBanner.hidden = false;
  if (rrPhonePrompt) rrPhonePrompt.hidden = true;
  if (rrStep1Actions) rrStep1Actions.hidden = true;
  if (rrStep2Actions) rrStep2Actions.hidden = false;
  if (rrChyron) {
    rrChyron.classList.remove('is-alert');
    rrChyron.textContent = 'A player performed a secret action on their phone…';
  }
  if (rrPhoneHint) rrPhoneHint.textContent = 'Table only sees “secret action” on TV';
  if (btnRrReset) {
    btnRrReset.hidden = false;
    btnRrReset.textContent = 'Reset round';
  }
});

btnRrPass?.addEventListener('click', () => {
  rrSpeech?.classList.add('is-reaction', 'is-alert');
  if (rrSpeaker) rrSpeaker.textContent = 'LEO · ROOM REACTION';
  if (rrSpeechLine) rrSpeechLine.textContent = '“Wait, why are you smiling? YOU PEEKED!”';
  rrCylinderWrap?.classList.add('is-bang');
  if (rrOddsLabel) rrOddsLabel.textContent = 'LIVE CHAMBER FIRED';
  rrSeatYou?.classList.remove('is-active-turn');
  rrSeatYou?.classList.add('is-safe-win');
  if (rrSeatYouState) rrSeatYouState.textContent = 'Survived · +2';
  rrSeatLeo?.classList.add('is-out');
  if (rrSeatLeoState) rrSeatLeoState.textContent = 'BANG · OUT';
  rrTvBadge?.classList.add('is-bang');
  if (rrBadgeKicker) rrBadgeKicker.textContent = 'ROUND RESULT';
  if (rrTvOutcome) rrTvOutcome.textContent = 'LEO ELIMINATED';
  if (rrChyron) {
    rrChyron.classList.add('is-alert');
    rrChyron.textContent = 'Leo is out. You survived Round 3 (+2 Nerve).';
  }
  if (rrStep2Actions) rrStep2Actions.hidden = true;
  if (rrPhoneHint) rrPhoneHint.textContent = 'Betrayal complete. Leo is out.';
});

btnRrSpin?.addEventListener('click', () => {
  rrSpeech?.classList.add('is-reaction');
  rrSpeech?.classList.remove('is-alert');
  if (rrSpeaker) rrSpeaker.textContent = 'MAYA · ROOM REACTION';
  if (rrSpeechLine) rrSpeechLine.textContent = '“No chance you just spun out of that alive.”';
  rrCylinderWrap?.classList.add('is-safe', 'is-spun');
  if (rrOddsLabel) rrOddsLabel.textContent = 'CYLINDER SPUN · EMPTY';
  rrSeatYou?.classList.remove('is-active-turn');
  rrSeatYou?.classList.add('is-safe-win');
  if (rrSeatYouState) rrSeatYouState.textContent = 'SAFE · +2';
  rrTvBadge?.classList.add('is-safe');
  if (rrBadgeKicker) rrBadgeKicker.textContent = 'ROUND RESULT';
  if (rrTvOutcome) rrTvOutcome.textContent = 'CLICK · SAFE';
  if (rrChyron) {
    rrChyron.classList.remove('is-alert');
    rrChyron.textContent = 'Cylinder spun. Empty chamber — you survive Round 3 (+2 Nerve).';
  }
  if (rrStep2Actions) rrStep2Actions.hidden = true;
  if (rrPhoneHint) rrPhoneHint.textContent = 'Empty chamber. You survived.';
});

btnRrPull?.addEventListener('click', () => {
  rrSpeech?.classList.add('is-reaction', 'is-alert');
  if (rrSpeaker) rrSpeaker.textContent = 'MAYA · ROOM REACTION';
  if (rrSpeechLine) rrSpeechLine.textContent = '“Okay, I genuinely thought it was empty. Sorry.”';
  rrCylinderWrap?.classList.add('is-bang');
  if (rrOddsLabel) rrOddsLabel.textContent = 'LIVE CHAMBER FIRED';
  rrSeatYou?.classList.remove('is-active-turn');
  rrSeatYou?.classList.add('is-out');
  if (rrSeatYouState) rrSeatYouState.textContent = 'BANG · OUT';
  rrTvBadge?.classList.add('is-bang');
  if (rrBadgeKicker) rrBadgeKicker.textContent = 'ROUND RESULT';
  if (rrTvOutcome) rrTvOutcome.textContent = 'YOU ARE OUT';
  if (rrChyron) {
    rrChyron.classList.add('is-alert');
    rrChyron.textContent = 'Live round! Use your 1× secret Peek next time before pulling.';
  }
  if (rrStep1Actions) rrStep1Actions.hidden = true;
  if (rrPhonePrompt) rrPhonePrompt.textContent = 'You trusted Maya and hit the live chamber. Reset and try Peeking first.';
  if (rrPhoneHint) rrPhoneHint.textContent = 'Never trust Maya on Round 3';
  if (btnRrReset) {
    btnRrReset.hidden = false;
    btnRrReset.textContent = 'Try Peeking first';
  }
});

btnRrReset?.addEventListener('click', resetRoulette);

// ---- Channel 03: Night Finale (Winner's Line Reveal) ----
const btnPodiumReveal = document.getElementById('btn-podium-reveal');
const btnPodiumReset = document.getElementById('btn-podium-reset');
const podiumQuoteBox = document.getElementById('podium-quote-box');
const podiumStatusTag = document.getElementById('podium-status-tag');
const podiumColWinner = document.getElementById('podium-col-winner');
const podiumSpeech = document.getElementById('podium-speech');
const podiumSpeaker = document.getElementById('podium-speaker');
const podiumSpeechLine = document.getElementById('podium-speech-line');
const phonePodiumHint = document.getElementById('phone-podium-hint');

function setPodiumState(revealed) {
  if (podiumQuoteBox) {
    podiumQuoteBox.classList.toggle('is-revealed', revealed);
    podiumQuoteBox.textContent = revealed
      ? '“Stop trusting me just because I poured your drink.”'
      : 'Maya’s secret victory line is sealed. Reveal it from the phone deck.';
  }
  if (podiumStatusTag) {
    podiumStatusTag.textContent = revealed
      ? '♫ VICTORY THEME PLAYING · CHAMPION CROWNED'
      : 'NIGHT FINALE · 4 GAMES PLAYED';
  }
  podiumSpeech?.classList.toggle('is-reaction', revealed);
  if (podiumSpeaker) {
    podiumSpeaker.textContent = revealed ? 'ZOE · ROOM REACTION' : 'LEO AT THE TABLE';
  }
  if (podiumSpeechLine) {
    podiumSpeechLine.textContent = revealed
      ? '“I knew it. Rematch right now.”'
      : '“Wait, what did Maya write two hours ago?”';
  }
  podiumColWinner?.classList.toggle('is-crowned', revealed);
  if (btnPodiumReveal) {
    btnPodiumReveal.textContent = revealed ? 'Champion Revealed on TV' : 'Reveal Tonight’s Champion';
  }
  if (phonePodiumHint) {
    phonePodiumHint.textContent = revealed ? 'Maya’s victory line is live on TV' : 'Triggers the TV finale reveal';
  }
  if (btnPodiumReset) btnPodiumReset.hidden = !revealed;
}

btnPodiumReveal?.addEventListener('click', () => setPodiumState(true));
btnPodiumReset?.addEventListener('click', () => setPodiumState(false));

// Subtle live broadcast countdown tick on active micro-round channels
let rmSecs = 14;
let rrSecs = 22;
setInterval(() => {
  if (document.hidden || !simTvClock) return;
  if (activeChannel === 'remove-one') {
    rmSecs = rmSecs <= 3 ? 14 : rmSecs - 1;
    simTvClock.textContent = `00:${String(rmSecs).padStart(2, '0')}`;
  } else if (activeChannel === 'roulette') {
    rrSecs = rrSecs <= 4 ? 22 : rrSecs - 1;
    simTvClock.textContent = `00:${String(rrSecs).padStart(2, '0')}`;
  }
}, 1000);

// ---------------------------------------------------------------------------
// 3. Dynamic Broadcast Program Ledger (Hydrated from /api/games, plain-English newbie copy)
// ---------------------------------------------------------------------------
const GAME_SCHEMATICS = {
  'remove-one': {
    code: 'CH 01',
    defaultTitle: 'Remove One',
    marketingTagline: 'Play two cards, keep one. Out-bluff the table for the lowest unique number.',
    marketingDesc:
      'The easiest 15-minute opener for any group. Everyone lays down two cards, talks trash across the table, then secretly keeps one. Matching numbers cancel out, so the lowest unique card takes the points.',
    defaultPlayers: '2+ · Great opener',
    defaultDuration: '15–30 min',
    isBig: false,
    tvCopy: 'Reveals every pair, strikes out tied numbers live, and crowns the lowest unique card.',
    phoneCopy: 'Your private cards (1–8), face-down pair picker, and secret keep-one lock.',
    tvHtml: `
      <div class="sch-cards">
        <div class="sch-card is-void">2</div>
        <div class="sch-card is-void">2</div>
        <div class="sch-card is-picked">1</div>
        <div class="sch-card">4</div>
      </div>
      <div class="sch-row is-brass"><span>Lowest unique wins</span><strong>CARD 1 · +2 PTS</strong></div>
      <div class="sch-row"><span>Round progress</span><strong>ROUND 4 / 6</strong></div>
    `,
    phoneHtml: `
      <div class="sch-cards">
        <div class="sch-card is-picked">1</div>
        <div class="sch-card">4</div>
        <div class="sch-card">6</div>
        <div class="sch-card is-void">8</div>
      </div>
      <div class="sch-btn-mock">Keep Card 1 · Return 4</div>
    `,
  },
  'russian-roulette': {
    code: 'CH 02',
    defaultTitle: 'Russian Roulette',
    marketingTagline: 'Peek, rotate, or slide bullets openly or in secret — then fire clockwise around the circle.',
    marketingDesc:
      'Strategic cylinder deduction for 3–12 players seated around a central revolver. Every survivor gets a chamber (A–N). Take turns #1→#N and back #N→#1 using Open and Secret moves — or silently buy extra secret moves with game points — before the Host fires clockwise.',
    defaultPlayers: '3–12 · Cylinder strategy',
    defaultDuration: '15–30 min',
    isBig: true,
    tvCopy: 'Circular seated table around a central rotating revolver, chamber alignment A–N, public table log, and clockwise Host firing.',
    phoneCopy: 'Open vs. Secret Peek, Rotate, and Move Bullet controls, silent extra-move buys, and a private anti-peep secret notebook.',
    tvHtml: `
      <div class="sch-row is-alert"><span>Chambers A–F</span><strong>2 LIVE / 6 SEATS</strong></div>
      <div class="sch-row is-brass"><span>Snake Turn</span><strong>PASS 2 · SEAT #4 MAYA</strong></div>
      <div class="sch-row"><span>Last Move</span><strong>SECRET MOVE · HIDDEN</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-alert"><span>Secret Peek</span><strong>CH B: LIVE · CH E: BLANK</strong></div>
      <div class="sch-row"><span>Moves Left</span><strong>OPEN 1 · SECRET 1</strong></div>
      <div class="sch-btn-mock is-alert">Rotate ↻ / Move Bullet</div>
    `,
  },
  virus: {
    code: 'CH 03',
    defaultTitle: 'The Virus Game',
    marketingTagline: 'Hunt the hidden Terrorists before their virus wipes out the room — or bluff as one.',
    marketingDesc:
      'A full-table social-deduction hunt for the hidden Terrorists. Citizens whisper across the room to spot who is lying and complete the cure, while the hidden Terrorists quietly spread an infection and try to blend in.',
    defaultPlayers: '7+ · Flagship hunt',
    defaultDuration: '45–120 min',
    isBig: true,
    tvCopy: 'Public seat circle, round countdown, alive vs. infected tally, cure progress, and dawn outbreak reveals.',
    phoneCopy: 'Your secret role (Citizen or hidden Terrorist), secret partner, and private action deck.',
    tvHtml: `
      <div class="sch-row is-alert"><span>Outbreak Status</span><strong>3 INFECTED · 7 ALIVE</strong></div>
      <div class="sch-row"><span>Cure Lab Progress</span><strong>1 / 2 SAMPLES</strong></div>
      <div class="sch-row"><span>Round 3 Clock</span><strong>04:19</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-alert"><span>Secret Role</span><strong>TERRORIST #7</strong></div>
      <div class="sch-row"><span>Secret Partner</span><strong>#2 LEO</strong></div>
      <div class="sch-btn-mock is-alert">Release Virus</div>
    `,
  },
  'time-auction': {
    code: 'CH 04',
    defaultTitle: 'Time Auction',
    marketingTagline: 'Hold your phone to bid seconds from your own private clock.',
    marketingDesc:
      'Every player starts with 5 minutes on their phone. Rare gemstones go up on the TV one by one. Press and hold your phone to bid in secret — the longest hold wins the gem, but every second you burn is gone for good.',
    defaultPlayers: '2+ · Mind-game',
    defaultDuration: '15–35 min',
    isBig: false,
    tvCopy: 'Current gemstone value, live silent bidding window, and dramatic reveal of who held longest.',
    phoneCopy: 'Your private remaining minutes, full list of upcoming gems, and tactile Hold-to-Bid button.',
    tvHtml: `
      <div class="sch-row is-brass"><span>Lot 04 · Imperial Ruby</span><strong>18 PTS</strong></div>
      <div class="sch-meter"><span style="width:72%"></span></div>
      <div class="sch-row"><span>Bidding Window</span><strong>OPEN · BLIND HOLD</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-brass"><span>Your Clock Left</span><strong>04:32.80</strong></div>
      <div class="sch-row"><span>Gems Remaining</span><strong>10 LOTS LEFT</strong></div>
      <div class="sch-btn-mock">Hold to Bid</div>
    `,
  },
  'hidden-word': {
    code: 'CH 05',
    defaultTitle: 'Hidden Word',
    marketingTagline: 'Give one-word clues to an AI meter until someone cracks the secret word.',
    marketingDesc:
      'One player gets five secret nouns and feeds one-word clues to a live AI similarity meter on the TV. The moment a clue hits 95% closeness, the whole room races on their phones to guess the exact word first.',
    defaultPlayers: '2+ · Word race',
    defaultDuration: '30–60 min',
    isBig: false,
    tvCopy: 'Live AI closeness bar, clue history, escalating clue-giver bonuses (+2 → +4 → +6 pts), and timed guessing window.',
    phoneCopy: 'Your private 5-word list when setting clues, or a fast answer keyboard when guessing.',
    tvHtml: `
      <div class="sch-row is-brass"><span>Clue #07 · “glacier”</span><strong>96.4% MATCH</strong></div>
      <div class="sch-meter"><span style="width:96%"></span></div>
      <div class="sch-row"><span>Guessing Race</span><strong>OPEN · 2× POINTS</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row"><span>Secret Word 2/5</span><strong>ICEBERG</strong></div>
      <div class="sch-row is-brass"><span>Your Points</span><strong>+2 PTS</strong></div>
      <div class="sch-btn-mock">Submit Clue / Guess</div>
    `,
  },
  'rules-race': {
    code: 'CH 06',
    defaultTitle: 'Rules Race',
    marketingTagline: 'Pick a secret personal rule that bends your dice rolls down the board.',
    marketingDesc:
      'Before racing down the TV board, everyone secretly chooses a private rule that boosts their own rolls or sabotages rivals. Land on special spaces to rewrite the public group rule or grab a jail-escape ticket.',
    defaultPlayers: '2+ · Chaotic race',
    defaultDuration: '20–35 min',
    isBig: false,
    tvCopy: 'Full racing board, live dice rolls, Prison cell status, and the active public Group Rule.',
    phoneCopy: 'Your current tile, your secret Personal Rule card, and Escape Ticket actions.',
    tvHtml: `
      <div class="sch-row is-brass"><span>Public Group Rule</span><strong>ROLL 1 → JUMP +2</strong></div>
      <div class="sch-row"><span>Race Leader</span><strong>ZOE · TILE 19</strong></div>
      <div class="sch-row is-alert"><span>In Prison</span><strong>KAI (0 TICKETS)</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-brass"><span>Personal Rule</span><strong>SECRET BOOST</strong></div>
      <div class="sch-row"><span>Escape Tickets</span><strong>2 HELD</strong></div>
      <div class="sch-btn-mock">Roll Die</div>
    `,
  },
  'gem-black-market': {
    code: 'CH 07',
    defaultTitle: 'Gem Black Market',
    marketingTagline: 'Forced swaps, hidden bombs, and a secret ally you don’t know yet.',
    marketingDesc:
      'Gems and explosive bombs circulate around the table through forced swaps. Pay to spy on what the buyers want, dump a bomb for bonus points, and score big when your secret ally is revealed at the end.',
    defaultPlayers: '8+ · Dealmaking',
    defaultDuration: '30–45 min',
    isBig: true,
    tvCopy: 'Live swap turn order, sealed buyer demand slots, dumped bombs, and dramatic end-of-round scoring.',
    phoneCopy: 'Your hidden gem or Bomb, swap target picker, spy peek button, and secret ally reveal.',
    tvHtml: `
      <div class="sch-row"><span>Swap Round 2</span><strong>TURN: SEAT #4</strong></div>
      <div class="sch-row is-brass"><span>Buyer Demand</span><strong>3 SEALED SLOTS</strong></div>
      <div class="sch-row is-alert"><span>Bomb Dump Bonus</span><strong>+3 PTS INSTANT</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-alert"><span>In Your Hand</span><strong>BOMB (−6 PTS)</strong></div>
      <div class="sch-row"><span>Secret Ally</span><strong>REVEALED AT END</strong></div>
      <div class="sch-btn-mock">Swap Card / Spy (−1)</div>
    `,
  },
  'equation-high-low': {
    code: 'CH 08',
    defaultTitle: 'Equation High-Low',
    marketingTagline: 'Build the sharpest formula. Bet High (20), Low (1), or Swing for both.',
    marketingDesc:
      'Math meets poker. Every player holds 1 hidden number card, 3 open cards, and math operators (+, −, ÷, plus rare × and √ draws). Bet across two streets, then arrange your formula closest to 20 (High) or 1 (Low) — or gamble on Swing to sweep the whole pot.',
    defaultPlayers: '2+ · Math poker',
    defaultDuration: '15–30 min',
    isBig: false,
    tvCopy: 'Live poker table, chip pot, every player’s open number cards and modifiers, plus full equation showdown reveals.',
    phoneCopy: 'Your private hidden card, poker betting controls, and an interactive Formula Builder with live evaluation.',
    tvHtml: `
      <div class="sch-row is-brass"><span>Hand 4/6 · Pot</span><strong>42 CHIPS</strong></div>
      <div class="sch-row"><span>High (20) · Maya</span><strong>10 × 2 + 1 − 1 = 20</strong></div>
      <div class="sch-row"><span>Low (1) · Kai</span><strong>6 ÷ 3 − 2 + 1 = 1</strong></div>
    `,
    phoneHtml: `
      <div class="sch-row is-brass"><span>Your Formula</span><strong>10 × 2 + 1 − 1 = 20</strong></div>
      <div class="sch-row"><span>Target</span><strong>HIGH (20) · EXACT ★</strong></div>
      <div class="sch-btn-mock">Lock In Formula</div>
    `,
  },
};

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

let catalogGames = DISPLAY_ORDER.map((id) => {
  const s = GAME_SCHEMATICS[id];
  return {
    id,
    title: s.defaultTitle,
    tagline: s.marketingTagline,
    description: s.marketingDesc,
    playersText: s.defaultPlayers,
    durationText: s.defaultDuration,
    isBig: s.isBig,
    ...s,
  };
});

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
  'equation-high-low',
  'tournament',
]);

function gameIconUrl(id) {
  return KNOWN_GAME_ICONS.has(id) ? `/icons/games/${id}.svg` : '/icons/whisoo-mark.svg';
}

let selectedGameId = 'remove-one';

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
  if (dossierTitle) dossierTitle.textContent = tGame(g.id, 'title', g.title);
  if (dossierDesc) dossierDesc.textContent = tGame(g.id, 'description', g.description);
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
            <span class="ledger-title"><span class="ledger-ch">${String(idx + 1).padStart(2, '0')}</span> ${esc(tGame(g.id, 'title', g.title))}</span>
            <span class="ledger-dur">${esc(g.durationText)}</span>
          </div>
          <span class="ledger-hook">${esc(tGame(g.id, 'tagline', g.tagline))}</span>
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

onLangChange(() => {
  renderLedgerRows();
  renderDossier(selectedGameId);
});

async function hydrateGames() {
  try {
    const base = await detectBase();
    const res = await apiGet(base, '/games');
    const games = res.ok && Array.isArray(res.json?.games) ? res.json.games : null;
    if (!games || !games.length) return;

    // Sort newcomers-friendly order first while automatically including any newly shipped games
    const sorted = [...games].sort((a, b) => {
      const ia = DISPLAY_ORDER.indexOf(a.id);
      const ib = DISPLAY_ORDER.indexOf(b.id);
      return (ia === -1 ? 999 : ia) - (ib === -1 ? 999 : ib);
    });

    catalogGames = sorted.map((g, i) => {
      const sch = GAME_SCHEMATICS[g.id] || {
        code: `CH ${String(i + 1).padStart(2, '0')}`,
        isBig: Number(g.minPlayers) >= 6,
        tvCopy: 'Public stage clock, standings, and dramatic round reveals.',
        phoneCopy: 'Private actions, secret hands, and real-time room sync.',
        tvHtml: `<div class="sch-row is-brass"><span>Live TV Stage</span><strong>ACTIVE</strong></div>`,
        phoneHtml: `<div class="sch-btn-mock">Private Controller</div>`,
      };
      const min = Number(g.minPlayers) || 2;
      const isBig = min >= 6;
      const playersText =
        sch.defaultPlayers ||
        (isBig
          ? `${min}+ · big table`
          : g.maxPlayers != null
            ? `${min}–${g.maxPlayers} players`
            : `${min}+ players`);

      return {
        ...sch,
        id: g.id,
        code: `CH ${String(i + 1).padStart(2, '0')}`,
        title: g.title || sch.defaultTitle,
        // Prefer our plain-English marketing copy so rulebook jargon never overwrites the landing page
        tagline: sch.marketingTagline || g.tagline || '',
        description: sch.marketingDesc || g.description || '',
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
  document.querySelectorAll('[data-game-count-inline]').forEach((el) => {
    el.textContent = `${count} live games`;
  });
  document.querySelectorAll('[data-game-count-label]').forEach((el) => {
    el.textContent = `${count} live games & growing`;
  });
  document.querySelectorAll('[data-all-games-phrase]').forEach((el) => {
    el.textContent = `all ${count} games`;
  });
  document.querySelectorAll('[data-all-games-cap]').forEach((el) => {
    el.textContent = `All ${count} games included`;
  });
  const faqEl = document.getElementById('faq-player-counts');
  if (faqEl) {
    const small = list.filter((g) => !g.isBig).map((g) => `<strong>${esc(g.title)}</strong>`);
    const big = list.filter((g) => g.isBig).map((g) => `<strong>${esc(g.title)}</strong>`);
    const joinList = (arr) =>
      arr.length <= 1 ? arr[0] || '' : `${arr.slice(0, -1).join(', ')}, and ${arr[arr.length - 1]}`;
    faqEl.innerHTML = `${small.length ? `${joinList(small)} start at just <strong>2 players</strong>. ` : ''}${
      big.length ? `${joinList(big)} are tuned for larger tables (6–8+ players). ` : ''
    }Big groups (up to 40 players) can also play in built-in <strong>Tournament Batches</strong> (Quarterfinals to Grand Final).`;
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
        document.querySelectorAll('a[href="#pricing"], [data-open-trial], [data-open-team-modal], [data-capture-surface]').forEach((el) => {
          el.hidden = true;
        });
      } else if (pricingEnabled) {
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
  bundle: { name: '5-Night Bundle', badge: '$15.99 · 5 shareable keys' },
  party: { name: 'Big Party Pass', badge: '$19.99 · Up to 40 players' },
  team: { name: 'Team & Offsite Pass', badge: '$69 · Commercial · 40 players' },
  venue: { name: 'Venue & Campus Season Pass', badge: '$99 · 90 days · Unlimited nights' },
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
    passCopy.textContent =
      'Self-serve checkout is opening soon. Already have a Whisoo host creation key? Open the Host Dashboard now to start your game night immediately.';
  }
  if (passModal) {
    passModal.hidden = false;
    passModal.querySelector('.modal-surface')?.focus();
  }
});

document.addEventListener('keydown', (e) => {
  if (e.key === 'Escape') {
    closePassModal();
    closeTrialModal();
    closeTeamModal();
    setMobileDrawer(false);
  }
});

// ---------------------------------------------------------------------------
// 5. Silent UTM / Referrer Funnel Capture + Progressive 2-Step Free Trial Modal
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
  if (typeof window.__whisooAttr === 'function') {
    return window.__whisooAttr();
  }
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
const trialEnrichBox = document.getElementById('trial-enrich-box');
const trialEnrichOk = document.getElementById('trial-enrich-ok');
const trialHeardDetailForm = document.getElementById('trial-heard-detail-form');
const trialHeardDetailInput = document.getElementById('trial-heard-detail');

let lastTrialTrigger = null;
let currentLeadToken = '';
let selectedLeadSegment = '';
let selectedHeardFrom = '';
let trialBusy = false;
let trialPhoneBusy = false;

function resetTrialModalToStep1() {
  if (trialStep1) trialStep1.hidden = false;
  if (trialStep2) trialStep2.hidden = true;
  selectedLeadSegment = '';
  selectedHeardFrom = '';
  document.querySelectorAll('#trial-segment-chips .enrich-chip, #trial-heard-chips .enrich-chip').forEach((c) => {
    c.classList.remove('is-active');
    c.setAttribute('aria-pressed', 'false');
  });
  if (trialHeardDetailInput) trialHeardDetailInput.value = '';
  if (trialEnrichOk) {
    trialEnrichOk.textContent = '';
    trialEnrichOk.hidden = true;
  }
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
    const attr = currentAttr();
    const res = await apiPost(base, '/trial/claim', {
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
    });
    if (!res.ok) {
      if (trialError) {
        trialError.textContent = res.error || 'Could not send your Free Host Pass. Please try again.';
        trialError.hidden = false;
      }
      return;
    }
    currentLeadToken = res.json?.leadToken || '';
    const days = res.json?.keyValidDays || 14;
    const maxP = res.json?.maxPlayers || 10;
    if (trialSentTitle) {
      trialSentTitle.textContent = res.json?.resent ? 'Pass re-sent — check your inbox!' : 'Check your inbox!';
    }
    if (trialSentEmail) trialSentEmail.textContent = res.json?.email || email;
    if (trialSentCopy && res.json?.alreadySent) {
      trialSentCopy.innerHTML = `We already sent your 1-click Free Host Pass to <strong>${esc(res.json.email || email)}</strong>. Check your inbox (and spam folder) — it’s valid for ${esc(String(days))} days (up to ${esc(String(maxP))} players).`;
    } else if (trialSentCopy) {
      const countText = catalogGames.length ? `all ${catalogGames.length} games` : 'all games included';
      trialSentCopy.innerHTML = `We emailed your 1-click Free Host Pass to <strong>${esc(res.json?.email || email)}</strong>. Open it anytime in the next ${esc(String(days))} days (${esc(countText)}, up to ${esc(String(maxP))} players).`;
    }
    if (trialEnrichBox) trialEnrichBox.hidden = !currentLeadToken;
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

// Step-2 Enrichment Chips (PATCH /api/leads/enrich)
async function patchLeadEnrich(patch) {
  if (!currentLeadToken) return;
  try {
    const base = await detectBase();
    const res = await fetch(`${base}/api/leads/enrich`, {
      method: 'PATCH',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        leadToken: currentLeadToken,
        ...patch,
        sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
      }),
    });
    if (res.ok && trialEnrichOk) {
      trialEnrichOk.textContent = '✓ Saved — we’ll tailor your game-night lineup tips.';
      trialEnrichOk.hidden = false;
    }
  } catch {}
}

document.getElementById('trial-segment-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest?.('[data-lead-segment]');
  if (!chip) return;
  selectedLeadSegment = chip.dataset.leadSegment || '';
  document.querySelectorAll('#trial-segment-chips .enrich-chip').forEach((c) => {
    const active = c === chip;
    c.classList.toggle('is-active', active);
    c.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  patchLeadEnrich({ leadSegment: selectedLeadSegment });
});

document.getElementById('trial-heard-chips')?.addEventListener('click', (e) => {
  const chip = e.target.closest?.('[data-heard-from]');
  if (!chip) return;
  selectedHeardFrom = chip.dataset.heardFrom || '';
  document.querySelectorAll('#trial-heard-chips .enrich-chip').forEach((c) => {
    const active = c === chip;
    c.classList.toggle('is-active', active);
    c.setAttribute('aria-pressed', active ? 'true' : 'false');
  });
  patchLeadEnrich({
    heardFrom: selectedHeardFrom,
    heardFromDetail: String(trialHeardDetailInput?.value || '').trim(),
  });
});

trialHeardDetailForm?.addEventListener('submit', (e) => {
  e.preventDefault();
  const detail = String(trialHeardDetailInput?.value || '').trim();
  if (!detail && !selectedHeardFrom) return;
  patchLeadEnrich({
    heardFrom: selectedHeardFrom || 'other',
    heardFromDetail: detail,
  });
});

// ---------------------------------------------------------------------------
// 6. P1 Capture Surfaces: Team/Venue Kit Modal, Later Host Bar, Remote Waitlist
// ---------------------------------------------------------------------------
const teamModal = document.getElementById('team-lead-modal');
const teamStep1 = document.getElementById('team-modal-step-1');
const teamStep2 = document.getElementById('team-modal-step-2');
const teamForm = document.getElementById('team-lead-form');
const teamError = document.getElementById('team-error');
const teamSubmitBtn = document.getElementById('team-submit');
const teamSegmentSel = document.getElementById('team-segment');
let lastTeamTrigger = null;
let teamBusy = false;

function openTeamModal(defaultSegment = 'team', triggerEl = null) {
  if (!teamModal) return;
  lastTeamTrigger = triggerEl || document.activeElement;
  if (teamStep1) teamStep1.hidden = false;
  if (teamStep2) teamStep2.hidden = true;
  if (teamError) {
    teamError.textContent = '';
    teamError.hidden = true;
  }
  if (teamSegmentSel && ['team', 'campus', 'venue'].includes(defaultSegment)) {
    teamSegmentSel.value = defaultSegment;
  }
  teamModal.hidden = false;
  requestAnimationFrame(() => document.getElementById('team-email')?.focus());
}

function closeTeamModal() {
  if (!teamModal || teamModal.hidden) return;
  teamModal.hidden = true;
  if (lastTeamTrigger && typeof lastTeamTrigger.focus === 'function') lastTeamTrigger.focus();
  lastTeamTrigger = null;
}

document.addEventListener('click', (e) => {
  const openTeam = e.target.closest?.('[data-open-team-modal]');
  if (openTeam) {
    e.preventDefault();
    openTeamModal(openTeam.dataset.openTeamModal || 'team', openTeam);
    return;
  }
  const closeTeam = e.target.closest?.('[data-team-close]');
  if (closeTeam) {
    e.preventDefault();
    closeTeamModal();
  }
});

teamModal?.addEventListener('click', (e) => {
  if (e.target === teamModal) closeTeamModal();
});

teamForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (teamBusy) return;
  const email = String(document.getElementById('team-email')?.value || '').trim();
  if (!email) {
    if (teamError) {
      teamError.textContent = 'Please enter your work or .edu email address.';
      teamError.hidden = false;
    }
    return;
  }
  teamBusy = true;
  if (teamError) teamError.hidden = true;
  if (teamSubmitBtn) {
    teamSubmitBtn.disabled = true;
    teamSubmitBtn.textContent = 'Sending kit…';
  }
  try {
    const base = await detectBase();
    const attr = currentAttr();
    const res = await apiPost(base, '/leads/team', {
      email,
      name: String(document.getElementById('team-name')?.value || '').trim(),
      organization: String(document.getElementById('team-org')?.value || '').trim(),
      leadSegment: String(teamSegmentSel?.value || 'team'),
      groupSize: String(document.getElementById('team-size')?.value || '20-40'),
      eventDate: String(document.getElementById('team-date')?.value || ''),
      marketingOptIn: !!document.getElementById('team-optin')?.checked,
      website: String(document.getElementById('team-website')?.value || ''),
      utmSource: attr.utmSource,
      utmMedium: attr.utmMedium,
      utmCampaign: attr.utmCampaign,
      utmContent: attr.utmContent,
      refCode: attr.refCode,
      referrer: attr.referrer,
      sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
    });
    if (!res.ok) {
      if (teamError) {
        teamError.textContent = res.error || 'Could not send your Host Kit. Please try again.';
        teamError.hidden = false;
      }
      return;
    }
    const sentCopy = document.getElementById('team-sent-copy');
    if (sentCopy) {
      sentCopy.innerHTML = `We emailed the 60-minute Host Run-of-Show, pass links, and a free TV preview pass to <strong>${esc(res.json?.email || email)}</strong>.`;
    }
    if (teamStep1) teamStep1.hidden = true;
    if (teamStep2) teamStep2.hidden = false;
  } catch {
    if (teamError) {
      teamError.textContent = 'Network error. Please try again.';
      teamError.hidden = false;
    }
  } finally {
    teamBusy = false;
    if (teamSubmitBtn) {
      teamSubmitBtn.disabled = false;
      teamSubmitBtn.textContent = 'Email Run-of-Show + Preview Pass';
    }
  }
});

// Inline "Not hosting this week?" (later_host)
const laterHostForm = document.getElementById('later-host-form');
let laterBusy = false;
laterHostForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (laterBusy) return;
  const emailEl = document.getElementById('later-host-email');
  const errEl = document.getElementById('later-host-error');
  const okEl = document.getElementById('later-host-ok');
  const btn = document.getElementById('later-host-submit');
  const email = String(emailEl?.value || '').trim();
  if (!email) {
    if (errEl) {
      errEl.textContent = 'Enter your email to get the 7-Game Cheat Sheet.';
      errEl.hidden = false;
    }
    return;
  }
  laterBusy = true;
  if (errEl) errEl.hidden = true;
  if (okEl) okEl.hidden = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Sending…';
  }
  try {
    const base = await detectBase();
    const attr = currentAttr();
    const res = await apiPost(base, '/leads/later-host', {
      email,
      website: String(document.getElementById('later-host-website')?.value || ''),
      utmSource: attr.utmSource,
      utmMedium: attr.utmMedium,
      utmCampaign: attr.utmCampaign,
      utmContent: attr.utmContent,
      refCode: attr.refCode,
      referrer: attr.referrer,
      sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
    });
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error || 'Could not send the cheat sheet right now.';
        errEl.hidden = false;
      }
      return;
    }
    if (emailEl) emailEl.value = '';
    if (okEl) {
      okEl.textContent = `✓ Sent the 7-Game Cheat Sheet to ${res.json?.email || email}. Your free 14-day pass timer stays paused until you activate.`;
      okEl.hidden = false;
    }
  } catch {
    if (errEl) {
      errEl.textContent = 'Network error — try again.';
      errEl.hidden = false;
    }
  } finally {
    laterBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Send Cheat Sheet';
    }
  }
});

// Inline Remote Video-Call Play Waitlist (remote_waitlist)
const waitlistForm = document.getElementById('remote-waitlist-form');
let waitlistBusy = false;
waitlistForm?.addEventListener('submit', async (e) => {
  e.preventDefault();
  if (waitlistBusy) return;
  const emailEl = document.getElementById('waitlist-email');
  const errEl = document.getElementById('waitlist-error');
  const okEl = document.getElementById('waitlist-ok');
  const btn = document.getElementById('waitlist-submit');
  const email = String(emailEl?.value || '').trim();
  if (!email) {
    if (errEl) {
      errEl.textContent = 'Enter your email to join the Remote Beta list.';
      errEl.hidden = false;
    }
    return;
  }
  waitlistBusy = true;
  if (errEl) errEl.hidden = true;
  if (okEl) okEl.hidden = true;
  if (btn) {
    btn.disabled = true;
    btn.textContent = 'Joining…';
  }
  try {
    const base = await detectBase();
    const attr = currentAttr();
    const res = await apiPost(base, '/leads/waitlist', {
      email,
      groupSize: String(document.getElementById('waitlist-size')?.value || ''),
      website: String(document.getElementById('waitlist-website')?.value || ''),
      utmSource: attr.utmSource,
      utmMedium: attr.utmMedium,
      utmCampaign: attr.utmCampaign,
      utmContent: attr.utmContent,
      refCode: attr.refCode,
      referrer: attr.referrer,
      sessionId: typeof window.__whisooSid === 'function' ? window.__whisooSid() : '',
    });
    if (!res.ok) {
      if (errEl) {
        errEl.textContent = res.error || 'Could not join the waitlist right now.';
        errEl.hidden = false;
      }
      return;
    }
    if (emailEl) emailEl.value = '';
    if (okEl) {
      okEl.textContent = `✓ Added ${res.json?.email || email} to the Remote Beta list (Zoom, Google Meet & Teams).`;
      okEl.hidden = false;
    }
  } catch {
    if (errEl) {
      errEl.textContent = 'Network error — try again.';
      errEl.hidden = false;
    }
  } finally {
    waitlistBusy = false;
    if (btn) {
      btn.disabled = false;
      btn.textContent = 'Join Beta List';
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
