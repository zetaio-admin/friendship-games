// The Virus Game — phone UI ("Midnight Studio").
// Stage-first: a persistent stage bar (ROUND · stage · stepper · clock), one
// hero task per tab, progressive disclosure for rules/details, big reveal
// loud sound+haptic cues on every phone (round, cure, elimination, infected) —
// public events are sound-only on phones so they never block a player mid-action.
import {
  ROLE_META, ROLE_ORDER, roleCardFor, GENERAL_TIPS, SECRECY_GUIDE, renderRulesHTML, roleTableForClient,
  noticeSummary, roleName, publicInfoLog, winExplanation,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { bigReveal, stageSteps } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let tab = 'play';
let logMode = 'private'; // living players: 'private' | 'public' inside the Log tab
let roleVeiled = false; // client-local privacy veil on the Play tab hero card
let modal = null;
let noticeQueue = [];
let seenNotices = new Set();
let seenInit = false;
let firstUpdate = true;
let wasAlive = true;
let wasEnded = false;
let elimOverlay = false;
let tickTimer = null;
let busy = false;
let lastRound = 0;
let lastTickSec = null;

// Big-reveal alerts derived from public game events (same source as the TV)
let seenEvents = new Set();
let eventsInit = false;
let alertQueue = [];
let alertActive = false;
let currentAlert = null;
let alertTimer = null;

const STAGES = ['Draw', 'Play', 'Verdict'];

const NAV = {
  play: {
    label: 'Play',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
  },
  table: {
    label: 'Table',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"><circle cx="12" cy="12" r="2.5"/><circle cx="5" cy="6" r="1.8"/><circle cx="19" cy="6" r="1.8"/><circle cx="5" cy="18" r="1.8"/><circle cx="19" cy="18" r="1.8"/><path d="M6.6 7.2l3 3M17.4 7.2l-3 3M6.6 16.8l3-3M17.4 16.8l-3-3"/></svg>',
  },
  log: {
    label: 'Log',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h11l3 3v15H5z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
  },
  card: {
    label: 'My card',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.6 1.6-2 3-2s2.4.4 3 2M14.5 10h4M14.5 14h2.5"/></svg>',
  },
};

const ACTION_UI = {
  use_virus: {
    name: 'Release the Virus',
    limit: 'Once per game · shared',
    desc: 'Infect patient zero. The virus starts spreading one number in each direction at the start of the next round.',
    btn: 'RELEASE THE VIRUS',
  },
  use_bullet: {
    name: 'Use Bullet',
    limit: 'Once per game · yours',
    desc: 'Kill a living player immediately. Their character is revealed on the TV.',
    btn: 'USE BULLET',
  },
  use_antidote: {
    name: 'Use Antidote',
    limit: 'Once per game · yours',
    desc: 'Cure a living player. Stops the spread only if given in the round they were infected.',
    btn: 'USE ANTIDOTE',
  },
  research: {
    name: 'Develop Cure',
    limit: 'Once per round · shared',
    desc: 'Run a cure mission on a living player. It succeeds only on the antibody holder. The result is announced at the start of the next round.',
    btn: 'DEVELOP CURE',
  },
  investigate: {
    name: 'Investigate',
    limit: 'Once per round',
    desc: 'Privately learn one living player’s character. Antibody status is never shown.',
    btn: 'INVESTIGATE',
  },
  shoot: {
    name: 'Shoot',
    limit: 'Once per round',
    desc: 'Kill a living player immediately. Their character is revealed on the TV.',
    btn: 'SHOOT',
  },
  test: {
    name: 'Test Yourself',
    limit: 'Once per game · everyone has one',
    desc: 'Privately check whether you are infected right now.',
    btn: 'RUN SELF-TEST',
  },
  guess: {
    name: 'Seal a Role Guess',
    limit: 'Once per game · every role',
    desc: 'Privately guess one living player’s character. Revealed at game end: correct → you +2 and they −1; wrong → you −1.',
    btn: 'SEAL A ROLE GUESS',
  },
};

const ACTIONS = {
  use_virus: {
    title: 'Release the Virus',
    confirmLabel: 'Release the virus',
    danger: true,
    allowSelf: true,
    subtitle: 'Choose patient zero. The virus spreads one number in each direction from the next round.',
    body: (t) => `Infect <b>#${t.number} ${esc(t.name)}</b> with the virus? One-time ability shared by the Terrorist team.`,
  },
  use_bullet: {
    title: 'Use Bullet',
    confirmLabel: 'Fire bullet',
    danger: true,
    allowSelf: false,
    subtitle: 'Choose a living player to kill immediately. Their role is announced on the TV.',
    body: (t) => `Shoot <b>#${t.number} ${esc(t.name)}</b>? They die now. This is your only bullet.`,
    warnPartner: true,
  },
  use_antidote: {
    title: 'Use Antidote',
    confirmLabel: 'Administer antidote',
    danger: false,
    allowSelf: true,
    subtitle: 'Choose a living player to treat. Stops the spread only in the round they were infected.',
    body: (t) => `Give your antidote to <b>#${t.number} ${esc(t.name)}</b>? You will not be told if they were infected.`,
  },
  research: {
    title: 'Develop Cure',
    confirmLabel: 'Submit mission',
    danger: false,
    allowSelf: true,
    subtitle: 'Choose a living player for this round’s cure mission. It succeeds only on the antibody holder — result at the next round.',
    body: (t) => `Run a cure mission on <b>#${t.number} ${esc(t.name)}</b>? One mission per round and no immediate answer.`,
  },
  investigate: {
    title: 'Investigate',
    confirmLabel: 'Investigate',
    danger: false,
    allowSelf: false,
    subtitle: 'Choose a living player to learn their character. Antibody status is never revealed.',
    body: (t) => `Investigate <b>#${t.number} ${esc(t.name)}</b>? Only you will see their character.`,
  },
  shoot: {
    title: 'Shoot',
    confirmLabel: 'Shoot',
    danger: true,
    allowSelf: false,
    subtitle: 'Choose a living player to kill immediately. One shot per round. Their role is announced on the TV.',
    body: (t) => `Shoot <b>#${t.number} ${esc(t.name)}</b>? They die now and their role goes public.`,
  },
  test: {
    title: 'Test Yourself',
    confirmLabel: 'Run self-test',
    danger: false,
    subtitle: 'Check privately whether you are infected right now. One test per game.',
    body: () => 'Run your one self-test now? The result appears only on this phone.',
  },
  guess: {
    title: 'Seal a Role Guess',
    confirmLabel: 'Seal this guess',
    danger: false,
    allowSelf: false,
    subtitle: 'Privately guess one living player’s character. Sealed until game end: correct → you +2 and they −1; wrong → you −1.',
    body: () => '',
  },
};

const NOTICE_ICONS = {
  test: '🧪', eye: '👁', flask: '⚗️', virus: '☣️', bullet: '🔫', antidote: '💉', skull: '☠', info: 'ℹ', trophy: '🏆', round: '◆',
};

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('v-player');
  resetState();
  tickTimer = setInterval(tick, 200);
}

function resetState() {
  payload = null;
  view = null;
  tab = 'play';
  logMode = 'private';
  roleVeiled = false;
  modal = null;
  noticeQueue = [];
  seenNotices = new Set();
  seenInit = false;
  firstUpdate = true;
  wasAlive = true;
  wasEnded = false;
  elimOverlay = false;
  busy = false;
  lastRound = 0;
  lastTickSec = null;
  seenEvents = new Set();
  eventsInit = false;
  alertQueue = [];
  alertActive = false;
  currentAlert = null;
  if (alertTimer) clearTimeout(alertTimer);
  alertTimer = null;
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (alertTimer) clearTimeout(alertTimer);
  alertTimer = null;
  closeOverlays();
  root = null;
  ctx = null;
}

function closeOverlays() {
  document.querySelectorAll('.rules-overlay').forEach((el) => el.remove());
}

function tick() {
  if (root && view && view.phase === 'playing') tickCountdowns(root, skew);
}

function sfx(name, ...args) {
  try {
    if (ctx?.sound && typeof ctx.sound[name] === 'function') ctx.sound[name](...args);
  } catch {}
}

function vibe(pattern) {
  try {
    if (ctx?.haptic) ctx.haptic(pattern);
  } catch {}
}

function logTime(ts) {
  if (!ts) return '';
  try {
    return new Date(ts).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });
  } catch {
    return '';
  }
}

function soundBtnHTML() {
  const muted = !!ctx?.sound?.muted;
  return `<button type="button" class="snd-btn" data-sound-toggle aria-pressed="${muted ? 'true' : 'false'}" aria-label="${muted ? 'Unmute sound' : 'Mute sound'}">${muted ? '🔇' : '🔊'}</button>`;
}

function rulesBtnHTML() {
  return `<button type="button" class="icon-btn rules-btn" id="v-rules-btn" data-open-rules aria-label="How to play" title="How to play">?</button>`;
}

// ---------------------------------------------------------------------------
// Update loop
// ---------------------------------------------------------------------------

function update(p, skewMs) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(skewMs) ? skewMs : p.serverNow - Date.now();
  view = p.view;
  if (!view) return;

  if (view.phase === 'dealing') {
    if (firstUpdate) firstUpdate = false;
    render();
    return;
  }

  if (!seenInit) {
    // First view of this game: everything already in the log is history, not news.
    seenNotices = new Set((view.notices || []).map((n) => n.id));
    eventsInit = true;
    seenEvents = new Set((view.events || []).map((e) => e.id));
    seenInit = true;
  }

  const fresh = (view.notices || []).filter((n) => !seenNotices.has(n.id));
  for (const n of fresh) seenNotices.add(n.id);
  for (const n of fresh) handleNotice(n);

  processEvents();

  const alive = !!view.you?.alive;
  if (firstUpdate) {
    wasAlive = alive;
    firstUpdate = false;
  }
  if (!alive && wasAlive) {
    elimOverlay = true;
    tab = 'play';
    modal = null;
    noticeQueue = [];
    alertQueue = [];
    if (alertTimer) clearTimeout(alertTimer);
    alertTimer = null;
    alertActive = false;
    currentAlert = null;
    vibe([120, 60, 220]);
    sfx('playEliminatedSelf');
  }
  wasAlive = alive;

  if (view.phase === 'ended') {
    modal = null;
    noticeQueue = [];
    elimOverlay = false;
    alertQueue = [];
    if (alertTimer) clearTimeout(alertTimer);
    alertTimer = null;
    alertActive = false;
    currentAlert = null;
    if (!wasEnded) {
      wasEnded = true;
      const res = view.result;
      const me = res?.players?.find((x) => x.id === view.you?.id);
      const won = res && ((me?.team === 'citizen' && res.winner === 'citizens') || (me?.team === 'terrorist' && res.winner === 'terrorists'));
      sfx(won ? 'playWin' : 'playLose');
      vibe(won ? [40, 60, 40, 60, 80] : [160]);
    }
  } else if (view.phase === 'playing') {
    if (lastRound && view.round > lastRound) vibe([30, 50, 30]);
    lastRound = view.round;
    flushNoticeQueue();
    pumpAlerts();
  }
  render();
}

function handleNotice(n) {
  if (n.type === 'you_died') return;
  if (n.type === 'test_result' || n.type === 'investigation_result') {
    noticeQueue.push(n);
    sfx('playAlert');
    return;
  }
  const s = noticeSummary(n);
  if (ctx?.toast) ctx.toast(`${s.title} — ${s.text}`, s.tone === 'danger' ? 'error' : 'info');
}

function flushNoticeQueue() {
  if (!modal && noticeQueue.length && view?.phase === 'playing' && !alertActive) {
    modal = { kind: 'notice', notice: noticeQueue.shift() };
  }
}

// ---------------------------------------------------------------------------
// Event → big-reveal alerts (TV and phones react to the same public events)
// ---------------------------------------------------------------------------

function processEvents() {
  if (!eventsInit || !view || view.phase === 'dealing') return;
  const events = view.events || [];
  const fresh = events.filter((e) => !seenEvents.has(e.id));
  if (!fresh.length) return;
  for (const e of fresh) seenEvents.add(e.id);
  for (const ev of fresh) enqueueEventAlerts(ev);
}

function enqueueEventAlerts(ev) {
  const myId = view.you?.id;
  if (ev.type === 'round_started') {
    alertQueue.push({ kind: 'round', round: ev.round });
  } else if (ev.type === 'round_ended') {
    alertQueue.push({
      kind: 'cure',
      round: ev.round,
      progressed: !!ev.progressed,
      completed: !!ev.completed,
      cureProgress: ev.cureProgress || 0,
    });
    const deaths = ev.virusDeaths || [];
    for (const d of deaths) {
      if (d.playerId === myId) continue; // the personal elimination overlay handles it
      alertQueue.push({ kind: 'death', d, cause: 'virus' });
    }
    if (!deaths.length && !ev.completed) alertQueue.push({ kind: 'quiet' });
    if (!ev.completed && typeof ev.infectedCount === 'number') {
      alertQueue.push({ kind: 'infected', count: ev.infectedCount });
    }
  } else if (ev.type === 'death') {
    for (const d of ev.deaths || []) {
      if (d.playerId === myId) continue;
      alertQueue.push({ kind: 'death', d, cause: 'shot' });
    }
  }
}

function alertDuration(a) {
  if (!a) return 0;
  if (a.kind === 'death') return 3600;
  if (a.kind === 'round') return a.round === 1 ? 2200 : 1700;
  if (a.kind === 'cure') return a.completed ? 2800 : a.progressed ? 2200 : 1700;
  if (a.kind === 'infected') return 1800;
  if (a.kind === 'quiet') return 1200;
  return 1600;
}

function fireAlert(a) {
  if (!a) return;
  if (a.kind === 'round') {
    sfx('playRound');
    vibe([30, 40, 30]);
  } else if (a.kind === 'death') {
    sfx('playElimination');
    vibe([90, 50, 140]);
  } else if (a.kind === 'cure') {
    sfx('playCure', a.progressed, a.completed);
    vibe(a.completed ? [30, 40, 30, 40, 60] : [30]);
  } else if (a.kind === 'infected') {
    sfx('playInfected');
    vibe([25, 40, 25]);
  } else {
    sfx('playAlert');
  }
}

function pumpAlerts() {
  // Public-event alerts are LOUD but sound/haptic only on phones: no blocking
  // visual overlay, because a player may be busy choosing a target or confirming.
  if (alertTimer || !alertQueue.length || !view || view.phase !== 'playing') return;
  const a = alertQueue.shift();
  if (!a) return;
  fireAlert(a);
  alertTimer = setTimeout(() => {
    alertTimer = null;
    pumpAlerts();
  }, a.kind === 'death' ? 520 : 360);
}

function dismissAlert() {
  if (!alertActive) return;
  if (alertTimer) {
    clearTimeout(alertTimer);
    alertTimer = null;
  }
  alertActive = false;
  currentAlert = null;
  if (!root || !view) return;
  if (view.phase === 'playing') {
    pumpAlerts();
    render();
  }
}

function alertHTML(a) {
  if (!a) return '';
  if (a.kind === 'round') {
    return bigReveal({
      tone: 'spot',
      kicker: a.round === 1 ? 'THE VIRUS GAME · LIVE' : 'THE CLOCK IS RUNNING',
      title: `ROUND ${a.round}`,
      sub: a.round === 1 ? 'Read your role card. Then start talking.' : 'Act in secret. Watch the TV.',
    });
  }
  if (a.kind === 'cure') {
    if (a.completed) {
      return bigReveal({
        tone: 'mint',
        kicker: 'CURE RESEARCH',
        title: 'CURE COMPLETE',
        extra: `<div class="br-pips"><span class="br-pip on"></span><span class="br-pip on"></span></div>`,
        sub: 'The Citizens win the game.',
      });
    }
    if (a.progressed) {
      return bigReveal({
        tone: 'mint',
        kicker: 'CURE RESEARCH',
        title: 'PROGRESS',
        extra: `<div class="br-pips"><span class="br-pip on"></span><span class="br-pip"></span></div>`,
        sub: `${a.cureProgress} of 2 missions succeeded. One more wins the game.`,
      });
    }
    return bigReveal({
      tone: 'plain',
      kicker: 'CURE RESEARCH',
      title: 'NO PROGRESS',
      extra: `<div class="br-pips"><span class="br-pip ${a.cureProgress >= 1 ? 'on' : ''}"></span><span class="br-pip"></span></div>`,
      sub: `${a.cureProgress} of 2 missions succeeded.`,
    });
  }
  if (a.kind === 'death') {
    const m = ROLE_META[a.d.role] || ROLE_META.citizen;
    return bigReveal({
      tone: 'flame',
      fx: 'shake',
      kicker: a.cause === 'virus' ? 'THE VIRUS CLAIMED THEM' : 'ELIMINATED',
      title: a.cause === 'virus' ? 'DEAD BY THE VIRUS' : 'ELIMINATED',
      number: `#${a.d.number}`,
      name: a.d.name,
      role: { name: m.name, color: m.color, teamLabel: m.teamLabel, icon: m.icon },
      sub: 'Their character is public now.',
    });
  }
  if (a.kind === 'infected') {
    return bigReveal({
      tone: 'flame',
      kicker: 'INFECTED RIGHT NOW',
      title: `${a.count} INFECTED`,
      sub: 'The TV never names the carriers.',
    });
  }
  if (a.kind === 'quiet') {
    return bigReveal({
      tone: 'plain',
      kicker: 'THE VIRUS',
      title: 'NO ONE FELL',
      sub: 'Nobody died from the virus this round.',
    });
  }
  return '';
}

// ---------------------------------------------------------------------------
// Render entry
// ---------------------------------------------------------------------------

function render() {
  if (!root || !view) return;
  if (view.phase === 'dealing') {
    root.innerHTML = renderDealing();
    bindDealing();
    return;
  }
  if (view.phase === 'ended') {
    root.innerHTML = renderResult();
    bindResult();
    return;
  }
  const you = view.you;
  const dead = !you.alive;
  if (modal && modal.kind === 'target') {
    const a = allowedActions();
    const key = modal.action === 'test' ? 'test' : modal.action;
    if (!a.some((x) => x.key === key && x.ready)) modal = null;
  }
  if (dead) {
    if (tab === 'play') tab = 'table';
    if (modal) modal = null;
    noticeQueue = [];
  }
  // Eliminated players (viewers) can still open the Log tab to read the same
  // public info log as the TV.
  const allowed = dead ? ['table', 'log', 'card'] : ['play', 'table', 'log', 'card'];
  if (!allowed.includes(tab)) tab = dead ? 'table' : 'play';

  root.innerHTML = `
    <div class="v-shell role-${you.role} ${dead ? 'is-dead' : ''}">
      ${renderHeader()}
      ${view.awaitingNextRound ? `<div class="v-banner waiting"><b>ROUND ${view.nextRound ?? view.round} IS READY</b><span>Waiting for the host to start it.</span></div>` : ''}
      ${view.timer?.paused ? '<div class="v-banner paused"><b>PAUSED</b><span>The host stopped the clock.</span></div>' : ''}
      <main class="v-main">${renderTab()}</main>
      ${renderNav(dead)}
      ${renderModal()}
      ${elimOverlay && dead ? renderElimOverlay() : ''}
    </div>`;
  bindPlaying();
  tickCountdowns(root, skew);
}

function renderHeader() {
  const you = view.you;
  const meta = ROLE_META[you.role];
  const t = view.timer || {};
  const waiting = !!view.awaitingNextRound;
  return `
    <header class="v-head" style="--rc:${meta.color}">
      <h1 class="sr-only">The Virus Game — round ${view.round}</h1>
      <div class="v-head-top">
        <div class="v-head-left">
          <span class="round-pill">ROUND ${view.round}</span>
          <span class="v-stage-name">${!you.alive ? 'SPECTATING' : waiting ? 'WAITING' : t.paused ? 'PAUSED' : 'PLAY'}</span>
        </div>
        <div class="v-head-right">
          ${rulesBtnHTML()}
          ${soundBtnHTML()}
          <div class="v-clock ${t.paused ? 'paused' : ''} ${waiting ? 'waiting' : ''}">
            <div class="v-clock-time" ${timerAttrs(t, view.roundMs, skew)}>--:--</div>
            <div class="v-clock-label">${waiting ? 'WAITING' : t.paused ? 'PAUSED' : 'LEFT'}</div>
          </div>
        </div>
      </div>
      <div class="v-steps">${stageSteps(STAGES, 1)}</div>
    </header>`;
}

function renderNav(dead) {
  const tabs = dead ? ['table', 'log', 'card'] : ['play', 'table', 'log', 'card'];
  return `<nav class="v-nav" aria-label="Sections">${tabs
    .map((key) => {
      const label = dead && key === 'log' ? 'Public log' : NAV[key].label;
      return `<button class="v-nav-btn ${tab === key ? 'active' : ''}" data-tab="${key}" ${tab === key ? 'aria-current="page"' : ''}>
        <span class="v-nav-ico">${NAV[key].icon}</span><span>${label}</span>
      </button>`;
    })
    .join('')}</nav>`;
}

function renderTab() {
  switch (tab) {
    case 'table': return renderTableTab();
    case 'log': return renderLogTab();
    case 'card': return renderCardTab();
    default: return renderPlayTab();
  }
}

// ---------------------------------------------------------------------------
// Dealing screen — STAGE 1 · THE DRAW
// ---------------------------------------------------------------------------

function renderDealing() {
  const you = view.you;
  const n = view.totalPlayers;
  const drawn = view.drawnCount;
  const allDrawn = drawn >= n;
  const bar = `
    <header class="v-head deal-head">
      <div class="v-head-top">
        <div class="v-head-left">
          <span class="round-pill gold">STAGE 1 OF 3</span>
          <span class="v-stage-name">THE DRAW</span>
        </div>
        <div class="v-head-right">${rulesBtnHTML()}${soundBtnHTML()}</div>
      </div>
      <div class="v-steps">${stageSteps(STAGES, 0)}</div>
    </header>`;

  if (!view.drawn || !you) {
    return `
      <div class="deal-screen">
        ${bar}
        <main class="deal-body">
          <div class="eyebrow">THE VIRUS GAME</div>
          <h1 class="deal-h1">DRAW YOUR <em>FATE</em></h1>
          <p class="deal-p">Tap the card. Your number and secret role stay on this phone.</p>
          <button class="draw-card" id="draw-btn" aria-label="Tap to draw your card">
            <span class="dc-back">
              <span class="dc-emblem" aria-hidden="true">◈</span>
              <span class="dc-title">TAP TO DRAW</span>
              <span class="dc-sub">Keep your screen to yourself</span>
            </span>
          </button>
          <div class="deal-progress"><span class="deal-dot"></span>${drawn} of ${n} players have drawn</div>
        </main>
      </div>`;
  }
  const meta = ROLE_META[you.role];
  const card = roleCardFor(you.role, view.roleTable);
  return `
    <div class="deal-screen drawn">
      ${bar}
      <main class="deal-body">
        <div class="reveal-card" style="--rc:${meta.color}">
          <div class="rc-num"><small>YOUR PUBLIC NUMBER</small><b>#${you.number}</b></div>
          <div class="rc-ico" aria-hidden="true">${meta.icon}</div>
          <div class="rc-team">${esc(meta.teamLabel)}</div>
          <h1>${esc(meta.name)}</h1>
          <p class="reveal-tag">${esc(card.tagline)}</p>
          ${renderDealTeammates()}
        </div>
        <div class="deal-progress">${allDrawn ? 'ALL CARDS DEALT — WAITING FOR THE HOST' : `${drawn} OF ${n} DRAWN · WAITING ON ${esc((view.players || []).filter((p) => !p.drawn).map((p) => p.name).join(', ')) || '…'}`}</div>
        <p class="hint">Full role card, abilities and tips are in <b>My card</b> once Round 1 begins.</p>
      </main>
    </div>`;
}

function renderDealTeammates() {
  if (!view.teammates?.length) return '';
  const isT = view.you.role === 'terrorist';
  const many = view.teammates.length > 1;
  return `<div class="reveal-partner">
    <span class="rp-label">${isT ? (many ? 'Your partners' : 'Your partner') : (many ? 'Your research partners' : 'Your research partner')}</span>
    ${view.teammates
      .map((t) => `<span class="rp-chip"><b>#${t.number}</b> ${esc(t.name)}</span>`)
      .join('')}
  </div>`;
}

function bindDealing() {
  syncSound();
  bindRulesButtons();
  const btn = root.querySelector('#draw-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (btn.dataset.busy) return;
      btn.dataset.busy = '1';
      btn.classList.add('drawing');
      sfx('playTap');
      vibe(25);
      const res = await ctx.draw();
      if (!res.ok) {
        delete btn.dataset.busy;
        btn.classList.remove('drawing');
        ctx.toast(res.error || 'Could not draw your card. Try again.', 'error');
      } else {
        sfx('playDraw');
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Play tab — one hero (who you are) + your moves (one tap each)
// ---------------------------------------------------------------------------

function allowedActions() {
  const you = view.you;
  const alive = you.alive && !!you.canAct;
  const list = [];
  if (you.role === 'terrorist') {
    list.push({ key: 'use_virus', ready: alive && !you.virusUsed, reason: you.virusUsed ? 'Virus already released' : 'Ready' });
    list.push({ key: 'use_bullet', ready: alive && !!you.bulletAvailable, reason: you.bulletAvailable ? 'Ready' : 'Bullet already used' });
    list.push({ key: 'use_antidote', ready: alive && !!you.antidoteAvailable, reason: you.antidoteAvailable ? 'Ready' : 'Antidote already used' });
  } else if (you.role === 'researcher') {
    list.push({
      key: 'research',
      ready: alive && !!you.researchAvailable,
      reason: you.researchAttempt
        ? `Submitted this round: #${you.researchAttempt.targetNumber} ${you.researchAttempt.targetName}`
        : you.researchAvailable ? 'Ready' : 'Used this round',
    });
  } else if (you.role === 'journalist') {
    list.push({ key: 'investigate', ready: alive && !!you.investigateAvailable, reason: you.investigateAvailable ? 'Ready' : 'Used this round' });
  } else if (you.role === 'officer') {
    list.push({ key: 'shoot', ready: alive && !!you.shootAvailable, reason: you.shootAvailable ? 'Ready' : 'Used this round' });
  }
  const guessReason = you.guess
    ? `Sealed: #${you.guess.targetNumber} ${you.guess.targetName} — ${roleName(you.guess.role)}`
    : you.guessAvailable ? 'Ready' : 'Already used';
  list.push({ key: 'guess', ready: alive && !!you.guessAvailable, reason: guessReason });
  list.push({ key: 'test', ready: alive && !!you.testAvailable, reason: you.testAvailable ? 'Ready' : 'Already used' });
  if (view.awaitingNextRound) {
    for (const item of list) {
      if (!item.ready && (item.reason === 'Ready' || item.reason === 'Used this round')) item.reason = 'Waiting for host';
    }
  }
  return list;
}

function actionRowHTML(x) {
  const ui = ACTION_UI[x.key];
  const cfg = ACTIONS[x.key];
  const can = x.ready && !busy;
  const danger = cfg.danger && x.key !== 'test';
  return `
    <div class="action-row ${x.ready ? 'ready' : 'used'}">
      <button class="btn act-btn ${danger ? 'danger' : x.key === 'test' || x.key === 'guess' ? 'gold' : 'primary'}" data-open-action="${x.key}" ${can ? '' : 'disabled'}>
        <span class="act-name">${esc(ui.btn)}</span>
        <span class="state-chip">${x.ready ? 'READY' : 'USED'}</span>
      </button>
      <div class="act-meta">
        <span>${esc(ui.limit)}</span>
        ${x.ready ? '' : `<b>${esc(x.reason)}</b>`}
      </div>
    </div>`;
}

function renderPlayTab() {
  const you = view.you;
  const meta = ROLE_META[you.role];
  const notices = view.notices || [];
  const lastTest = [...notices].reverse().find((n) => n.type === 'test_result');
  const status = allowedActions();
  const isT = you.role === 'terrorist';
  const noAbility = you.role === 'citizen' || you.role === 'fanatic';
  const waiting = !!view.awaitingNextRound;
  const rows = status.filter((x) => x.key !== 'test').map(actionRowHTML).join('');
  const testRow = actionRowHTML(status.find((x) => x.key === 'test'));

  const partner = view.teammates?.length
    ? `<div class="hero-partner">
        <span class="hp-lbl">${isT ? (view.teammates.length > 1 ? 'PARTNERS' : 'PARTNER') : (view.teammates.length > 1 ? 'RESEARCH PARTNERS' : 'RESEARCH PARTNER')}</span>
        ${view.teammates
          .map(
            (t) => `<span class="hp-chip"><b>#${t.number}</b> ${esc(t.name)}${t.alive ? '' : ' · OUT'}${isT ? ` · <i class="${t.bulletAvailable ? 'ok' : 'off'}">BULLET</i> <i class="${t.antidoteAvailable ? 'ok' : 'off'}">ANTIDOTE</i>` : ''}</span>`,
          )
          .join('')}
      </div>`
    : '';

  const hero = roleVeiled
    ? `<section class="card hero-card veiled" style="--rc:${meta.color}">
        <div class="hero-veil-row">
          <div class="hero-veil-copy">
            <div class="eyebrow">SCREEN SHIELDED · #${you.number}</div>
            <h2>ROLE HIDDEN</h2>
            <p class="hero-veil-sub">Your actions below stay ready. Tap Peek when nobody is looking.</p>
          </div>
          <button type="button" class="hero-veil-btn" data-toggle-veil aria-pressed="true">Peek</button>
        </div>
      </section>`
    : `<section class="card hero-card" style="--rc:${meta.color}">
        <div class="hero-top">
          <div class="num-medallion"><span>#</span>${you.number}</div>
          <div class="hero-role">
            <div class="eyebrow">${esc(meta.teamLabel)}</div>
            <h2>${esc(meta.name)}</h2>
          </div>
          <button type="button" class="hero-veil-btn" data-toggle-veil aria-pressed="false" aria-label="Hide role card">Hide</button>
        </div>
        <div class="hero-line">${waiting ? 'Round over — nothing to do until the next round starts.' : lastTest ? `Self-test: <b class="${lastTest.positive ? 'pos' : 'neg'}">${lastTest.positive ? 'POSITIVE' : 'NEGATIVE'}</b> · round ${lastTest.round}` : 'Tap a move to use it. Whisper in person.'}</div>
        ${partner}
      </section>`;

  // Waiting for the host: one hero + one standby card (no disabled move wall).
  if (waiting) {
    return `${hero}
      <section class="card v-standby">
        <div class="eyebrow">STAND BY</div>
        <h3>ROUND ${view.nextRound ?? view.round} IS READY</h3>
        <p>Waiting for the host to start the round. Keep whispering — actions do not count until the clock starts.</p>
      </section>`;
  }

  return `${hero}
    <section class="action-list">
      <div class="section-head"><h3>YOUR MOVES</h3><span class="muted small">Tap to use</span></div>
      ${rows}
      ${noAbility ? `<div class="card empty-actions"><p>${you.role === 'fanatic' ? 'No moves — you score by dying early. Talk someone into it.' : 'No moves — your voice and your one self-test are your tools.'}</p></div>` : ''}
      ${testRow}
    </section>`;
}

// ---------------------------------------------------------------------------
// Table tab — 3 stat chips + roster grid (public log lives in Log → Public log)
// ---------------------------------------------------------------------------

function renderTableTab() {
  const cur = view.current;
  const inf = cur.infectedCount == null ? '—' : cur.infectedCount;
  return `
    <section class="stat-strip">
      <div class="stat"><span>ALIVE</span><b>${cur.aliveCount}</b></div>
      <div class="stat"><span>INFECTED</span><b>${inf}</b></div>
      <div class="stat"><span>CURE</span><b>${cur.cureProgress}/2</b></div>
    </section>

    <section class="card">
      <div class="card-head"><h3>THE TABLE</h3><span class="muted small">roles show on death</span></div>
      <div class="roster-grid">
        ${view.players
          .map((p) => {
            if (p.alive) {
              return `<div class="roster-tile ${p.isYou ? 'you' : ''}">
                <span class="rt-num">${p.number}</span>
                <span class="rt-name">${esc(p.name)}</span>
                ${p.isYou ? '<span class="rt-you">you</span>' : ''}
              </div>`;
            }
            const rm = ROLE_META[p.role] || ROLE_META.citizen;
            return `<div class="roster-tile dead ${p.isYou ? 'you' : ''}" style="--rc:${rm.color}">
              <span class="rt-num">${p.number}</span>
              <span class="rt-name">${esc(p.name)}${p.isYou ? ' <em>you</em>' : ''}</span>
              <span class="rt-role">${rm.icon}${esc(rm.name)}</span>
            </div>`;
          })
          .join('')}
      </div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Log tab
// ---------------------------------------------------------------------------

const PUBLIC_LOG_TAGS = { research: 'Research', death: 'Death', result: 'Result' };

function renderPublicInfoLog() {
  const groups = publicInfoLog(view.events || []);
  const html = groups.length
    ? groups
        .map((g) => {
          const head = g.final ? 'Final' : `Round ${g.round}`;
          const infected = typeof g.infectedCount === 'number' ? `<span class="pl-infected">${g.infectedCount} infected</span>` : '';
          const entries = g.entries
            .map(
              (e) => `<div class="pl-entry ${esc(e.tone || 'neutral')}">
                <span class="pl-tag">${esc(PUBLIC_LOG_TAGS[e.kind] || 'Info')}</span>
                <span class="pl-text">${esc(e.text)}</span>
              </div>`,
            )
            .join('');
          return `<div class="pl-group">
            <div class="pl-group-head"><span class="pl-round">${esc(head)}</span>${infected}</div>
            ${entries}
          </div>`;
        })
        .join('')
    : '<p class="muted">No public events yet. Deaths and research results appear here after each round, newest round first.</p>';
  return `<div class="card log-card publog-card">${html}</div>`;
}

function renderLogTab() {
  const dead = !view.you?.alive;
  if (dead) {
    return `
      <div class="section-head log-head"><h3>PUBLIC LOG</h3><span class="muted small">same as the TV</span></div>
      ${renderPublicInfoLog()}`;
  }
  const mode = logMode === 'public' ? 'public' : 'private';
  if (mode === 'public') {
    return `
      <div class="log-subtabs" role="tablist" aria-label="Log view">
        <button type="button" class="log-subtab" data-log-tab="private" role="tab" aria-selected="false">Private log</button>
        <button type="button" class="log-subtab active" data-log-tab="public" role="tab" aria-selected="true">Public log</button>
      </div>
      <div class="section-head log-head"><h3>PUBLIC LOG</h3><span class="muted small">same as the TV</span></div>
      ${renderPublicInfoLog()}`;
  }
  const notices = [...(view.notices || [])].reverse();
  const items = notices
    .map((n) => {
      const s = noticeSummary(n);
      const when = logTime(n.ts);
      return `<div class="log-item ${s.tone || 'info'}">
        <div class="log-ico" aria-hidden="true">${NOTICE_ICONS[s.icon] || '•'}</div>
        <div class="log-body">
          <div class="log-title">${esc(s.title)}${n.round ? `<span class="log-round">Round ${n.round}</span>` : ''}${when ? `<time class="log-time" datetime="${esc(new Date(n.ts).toISOString())}">${esc(when)}</time>` : ''}</div>
          <p>${esc(s.text)}</p>
        </div>
      </div>`;
    })
    .join('');
  return `
    <div class="log-subtabs" role="tablist" aria-label="Log view">
      <button type="button" class="log-subtab active" data-log-tab="private" role="tab" aria-selected="true">Private log</button>
      <button type="button" class="log-subtab" data-log-tab="public" role="tab" aria-selected="false">Public log</button>
    </div>
    <div class="section-head"><h3>YOUR PRIVATE LOG</h3><span class="muted small">only you can see this</span></div>
    <div class="card log-card">${items || '<p class="muted">Nothing yet. Test results, investigations and secret actions land here.</p>'}</div>`;
}

// ---------------------------------------------------------------------------
// My card tab — the reference book (progressive disclosure)
// ---------------------------------------------------------------------------

function renderCardTab() {
  const you = view.you;
  const meta = ROLE_META[you.role];
  const card = roleCardFor(you.role, view.roleTable);
  const topHide = card.secrecy?.hide?.[0] || SECRECY_GUIDE.whyHide[0];
  const topReveal = card.secrecy?.reveal?.[0] || SECRECY_GUIDE.whenReveal[0];
  return `
    <section class="role-card-lg" style="--rc:${meta.color}">
      <div class="rcl-top">
        <div class="rcl-ico" aria-hidden="true">${meta.icon}</div>
        <div class="rcl-head">
          <div class="eyebrow">${esc(meta.teamLabel)} · secret character</div>
          <h2>${esc(meta.name)} <span class="rcl-num">#${you.number}</span></h2>
          <p class="rcl-tag">${esc(card.tagline)}</p>
        </div>
      </div>
      ${view.teammates?.length ? renderDealTeammates() : ''}

      <div class="rcl-sec rcl-win">
        <h4>How you win</h4>
        <p>${esc(card.win)}</p>
      </div>
    </section>

    <section class="card whisper-tips-card" aria-label="Whisper and secrecy tips">
      <div class="wt-kicker">WHISPER &amp; SECRECY TIPS</div>
      <p class="wt-lead">No in-app chat — step aside, whisper in person, and guard your screen.</p>
      <ul class="wt-list">
        <li><b>Keep it quiet:</b> ${esc(topHide)}</li>
        <li><b>When to speak:</b> ${esc(topReveal)}</li>
        <li><b>Price every reveal:</b> A correct sealed guess earns them +2, costs you −1, and puts your +3 Secret Keeper bonus at risk.</li>
      </ul>
    </section>

    <details class="fold">
      <summary>Your abilities &amp; what you know</summary>
      <div class="fold-body">
        <p class="rcl-summary">${esc(card.summary)}</p>
        <h5>What you know</h5>
        <ul>${card.know.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>
        <h5>Your abilities</h5>
        ${card.abilities
          .map(
            (a) => `<div class="ability">
              <div class="ability-head"><b>${esc(a.name)}</b><span class="ability-limit">${esc(a.limit)}</span></div>
              <p><span class="lbl">How:</span> ${esc(a.how)}</p>
              <p>${esc(a.detail)}</p>
              <p class="ability-advice"><span class="lbl">Tip:</span> ${esc(a.advice)}</p>
            </div>`,
          )
          .join('')}
        <h5>Your points</h5>
        <ul class="pts-list">${card.points.map((p) => `<li><span>${esc(p.label)}</span><b>${esc(p.value)}</b></li>`).join('')}</ul>
      </div>
    </details>

    <details class="fold">
      <summary>Role strategy &amp; common mistakes</summary>
      <div class="fold-body">
        <h5>Tips for success</h5>
        <ul>${card.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <h5>Why keep your identity secret</h5>
        <ul>${card.secrecy.hide.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <h5>When revealing (or bluffing) helps</h5>
        <ul>${card.secrecy.reveal.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <h5>Common mistakes to avoid</h5>
        <ul>${card.mistakes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>
    </details>

    <details class="fold">
      <summary>Tips for everyone</summary>
      <div class="fold-body"><ul>${GENERAL_TIPS.map((t) => `<li>${esc(t)}</li>`).join('')}</ul></div>
    </details>

    <details class="fold">
      <summary>Secrecy guide — when to reveal your identity</summary>
      <div class="fold-body">
        <p>${esc(SECRECY_GUIDE.intro)}</p>
        <h5>Why keep it secret</h5><ul>${SECRECY_GUIDE.whyHide.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <h5>When revealing (or bluffing) helps</h5><ul>${SECRECY_GUIDE.whenReveal.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <h5>Rules of thumb</h5><ul>${SECRECY_GUIDE.rulesOfThumb.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>
    </details>

    <details class="fold">
      <summary>Full rules — how to play</summary>
      <div class="fold-body">${renderRulesHTML(view.roleTable)}</div>
    </details>`;
}

// ---------------------------------------------------------------------------
// Modals / sheets / alerts
// ---------------------------------------------------------------------------

function renderModal() {
  if (!modal) return '';
  if (modal.kind === 'notice') return renderNoticeModal(modal.notice);
  if (modal.kind === 'target') return renderTargetSheet(modal.action);
  if (modal.kind === 'rolepick') return renderRolePickSheet(modal.targetId);
  if (modal.kind === 'confirm') return renderConfirmSheet(modal.action, modal.targetId, modal.role);
  return '';
}

function renderAlert() {
  return `<div class="v-alert-layer" role="alertdialog" aria-live="assertive" aria-label="Game update">
    <button type="button" class="v-alert-tap" data-dismiss-alert="1" aria-label="Dismiss update" tabindex="-1"></button>
    <div class="v-alert-card">${alertHTML(currentAlert)}</div>
    <button type="button" class="v-alert-hint" data-dismiss-alert="1">TAP TO CONTINUE</button>
  </div>`;
}

function renderRolePickSheet(targetId) {
  const target = view.players.find((p) => p.id === targetId);
  if (!target) return '';
  const roles = ROLE_ORDER.filter((r) => view.roleTable[r] > 0);
  return `
    <div class="sheet-backdrop" data-close-modal="1">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="Choose a character">
        <div class="sheet-grab"></div>
        <div class="sheet-head">
          <div><div class="eyebrow">SEALED GUESS · #${target.number} ${esc(target.name)}</div><h2>Which character are they?</h2></div>
          <button class="icon-btn" data-close-modal="1" aria-label="Close">✕</button>
        </div>
        <p class="sheet-sub">Guess the character, not antibodies. One guess for the whole game — it cannot be changed.</p>
        <div class="target-list">
          ${roles
            .map((r) => {
              const m = ROLE_META[r];
              return `<button class="target-row role-row" data-pick-role="${r}" style="--rc:${m.color}">
                <span class="tr-ico" aria-hidden="true">${m.icon}</span>
                <span class="tr-name">${esc(m.name)}</span>
                <span class="tr-arrow">›</span>
              </button>`;
            })
            .join('')}
        </div>
      </div>
    </div>`;
}

function renderTargetSheet(actionKey) {
  const cfg = ACTIONS[actionKey];
  const ui = ACTION_UI[actionKey];
  const teammateIds = new Set((view.teammates || []).map((t) => t.id));
  const targets = view.players
    .filter((p) => p.alive && (cfg.allowSelf || !p.isYou) && (actionKey !== 'guess' || !teammateIds.has(p.id)))
    .sort((a, b) => a.number - b.number);
  return `
    <div class="sheet-backdrop" data-close-modal="1">
      <div class="sheet" role="dialog" aria-modal="true" aria-label="${esc(cfg.title)}">
        <div class="sheet-grab"></div>
        <div class="sheet-head">
          <div><div class="eyebrow">${esc(ui.limit)}</div><h2>${esc(cfg.title)}</h2></div>
          <button class="icon-btn" data-close-modal="1" aria-label="Close">✕</button>
        </div>
        <p class="sheet-sub">${esc(cfg.subtitle)}</p>
        <div class="target-list">
          ${targets
            .map(
              (p) => `<button class="target-row" data-pick="${esc(p.id)}">
                <span class="tr-num">${p.number}</span>
                <span class="tr-name">${esc(p.name)}${p.isYou ? ' <em>you</em>' : ''}${teammateIds.has(p.id) ? ' <span class="tag-mini">partner</span>' : ''}</span>
                <span class="tr-arrow">›</span>
              </button>`,
            )
            .join('')}
        </div>
      </div>
    </div>`;
}

function renderConfirmSheet(actionKey, targetId, role) {
  const cfg = ACTIONS[actionKey];
  const target = targetId ? view.players.find((p) => p.id === targetId) : null;
  const partner = target && (view.teammates || []).some((t) => t.id === target.id);
  const warnPartner = cfg.warnPartner && partner;
  let bodyHtml;
  if (actionKey === 'guess' && target && role) {
    const rm = ROLE_META[role] || ROLE_META.citizen;
    bodyHtml = `Seal a guess that <b>#${target.number} ${esc(target.name)}</b> is a <b style="color:${rm.color}">${esc(rm.name)}</b>?<br><span class="guess-scoring">✓ Correct: you <b>+2</b>, they <b>−1</b> &nbsp;·&nbsp; ✗ Wrong: you <b>−1</b></span>`;
  } else {
    bodyHtml = cfg.body(target || {});
  }
  return `
    <div class="sheet-backdrop center" data-close-modal="1">
      <div class="sheet confirm-sheet ${cfg.danger ? 'danger' : ''}" role="dialog" aria-modal="true">
        <div class="eyebrow">Confirm · can’t be undone</div>
        <h2>${esc(cfg.title)}</h2>
        <p class="confirm-body">${bodyHtml}</p>
        ${warnPartner ? '<p class="warn-line">⚠ That is your teammate! Shooting them removes a teammate.</p>' : ''}
        <div class="confirm-actions">
          <button class="btn ghost" data-close-modal="1">Cancel</button>
          <button class="btn ${cfg.danger ? 'danger' : 'primary'}" id="confirm-btn" data-confirm="1">${esc(cfg.confirmLabel)}</button>
        </div>
      </div>
    </div>`;
}

function renderNoticeModal(n) {
  if (n.type === 'test_result') {
    const dieRound = n.round + 2;
    return `
      <div class="sheet-backdrop center">
        <div class="result-modal ${n.positive ? 'pos' : 'neg'}">
          ${bigReveal({
            tone: n.positive ? 'flame' : 'mint',
            kicker: `PRIVATE RESULT · ROUND ${n.round}`,
            title: n.positive ? 'POSITIVE' : 'NEGATIVE',
            sub: n.positive
              ? `You are infected right now. Without a cure you die at the start of round ${dieRound}.`
              : 'You are not infected right now. Your one self-test is spent.',
          })}
          <button class="btn primary big" data-close-modal="1">GOT IT</button>
        </div>
      </div>`;
  }
  const m = ROLE_META[n.role] || ROLE_META.citizen;
  return `
    <div class="sheet-backdrop center">
      <div class="result-modal reveal-role" style="--rc:${m.color}">
        ${bigReveal({
          tone: 'sky',
          kicker: `PRIVATE INTEL · ROUND ${n.round}`,
          number: `#${n.targetNumber}`,
          name: n.targetName,
          role: { name: m.name, color: m.color, teamLabel: n.role === 'citizen' ? 'Citizen team' : m.teamLabel, icon: m.icon },
          sub: n.role === 'citizen' ? 'This tells you nothing about antibodies.' : `They are on the ${m.teamLabel.toLowerCase()}.`,
        })}
        <button class="btn primary big" data-close-modal="1">GOT IT</button>
      </div>
    </div>`;
}

function renderElimOverlay() {
  const you = view.you;
  const meta = ROLE_META[you.role];
  return `
    <div class="elim-overlay" role="alertdialog" aria-modal="true" aria-label="You were eliminated">
      <div class="elim-card">
        ${bigReveal({
          tone: 'flame',
          fx: 'shake',
          kicker: you.deathRound ? `ROUND ${you.deathRound} · YOU ARE OUT` : 'YOU ARE OUT',
          title: 'YOU WERE ELIMINATED',
          number: `#${you.number}`,
          name: you.name,
          role: { name: meta.name, color: meta.color, teamLabel: meta.teamLabel, icon: meta.icon },
          sub: 'The room has been told your character.',
          foot: 'No actions · no talking · you may watch the public board',
        })}
        <button class="btn primary big" data-close-elim="1">WATCH THE BOARD</button>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Result screen — STAGE 3 · VERDICT
// ---------------------------------------------------------------------------

function renderResult() {
  const res = view.result;
  const head = `
    <header class="v-head result-head">
      <div class="v-head-top">
        <div class="v-head-left">
          <span class="round-pill gold">STAGE 3 OF 3</span>
          <span class="v-stage-name">VERDICT</span>
        </div>
        <div class="v-head-right">${rulesBtnHTML()}${soundBtnHTML()}</div>
      </div>
      <div class="v-steps">${stageSteps(STAGES, 2)}</div>
    </header>`;
  if (!res) return `<div class="result-screen">${head}<p class="muted" style="padding:18px">Game over.</p></div>`;
  const youId = view.you.id;
  const youRow = res.players.find((p) => p.id === youId);
  const yourPts = res.points[youId] || 0;
  const totalTerrorists = res.win?.terrorists?.total ?? res.win?.terrorists?.dead?.length ?? 2;
  const reasonText =
    res.reason === 'cure'
      ? 'The cure was developed.'
      : res.reason === 'terrorists_dead'
        ? totalTerrorists === 1
          ? 'The Terrorist was eliminated.'
          : totalTerrorists === 2
            ? 'Both Terrorists were eliminated.'
            : `All ${totalTerrorists} Terrorists were eliminated.`
        : res.reason === 'citizens_dead'
          ? 'All citizens were eliminated.'
          : res.reason === 'round_limit'
            ? res.winner === 'citizens'
              ? 'Round 7 ended with no Terrorist alive.'
              : 'Round 7 ended with a Terrorist still alive.'
            : 'Everyone except the antibody holder was eliminated.';
  let verdict;
  const myTeam = youRow.team === 'citizen' ? 'citizens' : youRow.team === 'terrorist' ? 'terrorists' : 'neutral';
  if (myTeam === 'neutral') verdict = `You played as a neutral and earned <b>${yourPts} point${yourPts === 1 ? '' : 's'}</b>.`;
  else if (myTeam === res.winner) verdict = `Victory! Your team won — you earned <b>${yourPts} point${yourPts === 1 ? '' : 's'}</b>.`;
  else verdict = `Defeat — your team lost, but you earned <b>${yourPts} point${yourPts === 1 ? '' : 's'}</b>.`;
  const why = winExplanation(res);
  const whyRow = (r) => `<li class="res-why-row tone-${esc(r.tone)}">
      <span class="res-why-label">${esc(r.label)}</span>
      <span class="res-why-text">${esc(r.text)}</span>
    </li>`;
  const whyPrimary = why.rows.slice(0, 2).map(whyRow).join('');
  const whyMore = why.rows.slice(2);
  const rows = res.players
    .slice()
    .sort((a, b) => a.number - b.number)
    .map((p) => {
      const rm = ROLE_META[p.role] || ROLE_META.citizen;
      return `<div class="res-row ${p.id === youId ? 'you' : ''}" style="--rc:${rm.color}">
        <span class="res-num">${p.number}</span>
        <div class="res-who">
          <span class="res-name"><b>${esc(p.name)}</b>${p.id === youId ? ' <em>you</em>' : ''}</span>
          <span class="res-role">${rm.icon}${esc(rm.name)}${p.antibody ? ' <span class="ab-badge">antibody</span>' : ''}</span>
          <span class="res-life">${p.alive ? 'alive' : `died round ${p.deathRound ?? '?'}`}</span>
        </div>
        <span class="res-pts"><b>${p.points > 0 ? '+' : ''}${p.points}</b> pt${Math.abs(p.points) === 1 ? '' : 's'}</span>
        ${p.breakdown?.length ? `<div class="res-brk">${p.breakdown.map((b) => `<span class="brk-chip">${esc(b.label)} <b>${b.value > 0 ? '+' : ''}${b.value}</b></span>`).join('')}</div>` : ''}
      </div>`;
    })
    .join('');
  return `
    <div class="result-screen">
      ${head}
      <div class="res-body">
        <div class="res-banner ${res.winner}">
          <div class="eyebrow">GAME OVER · ROUND ${res.round}</div>
          <h1>${res.winner === 'citizens' ? 'CITIZENS WIN' : 'TERRORISTS WIN'}</h1>
          <p>${esc(reasonText)}</p>
        </div>
        <section class="res-why ${esc(res.winner)}" aria-label="Why this result">
          <div class="res-why-kicker">WHY THIS RESULT</div>
          <h2 class="res-why-headline">${esc(why.headline)}</h2>
          <p class="res-why-summary">${esc(why.summary)}</p>
          <ul class="res-why-rows">${whyPrimary}</ul>
          ${
            whyMore.length
              ? `<details class="res-why-more">
                  <summary>More detail (${whyMore.length})</summary>
                  <ul class="res-why-rows">${whyMore.map(whyRow).join('')}</ul>
                </details>`
              : ''
          }
        </section>
        <div class="res-you">${verdict}</div>
        <section class="card res-table">
          <div class="card-head"><h3>FINAL REVEAL</h3><span class="muted small">all roles &amp; points</span></div>
          ${rows}
        </section>
        ${renderGuessReveal(res)}
        <p class="footnote">Waiting for the host to return everyone to the session lobby…</p>
      </div>
    </div>`;
}

function renderGuessReveal(res) {
  const sb = res.secretBonus;
  const guesses = res.guesses || [];
  const recipients = (sb?.recipients || [])
    .map((id) => res.players.find((p) => p.id === id))
    .filter(Boolean);
  return `
    <section class="card guess-reveal">
      <div class="card-head"><h3>Sealed role guesses</h3><span class="muted small">revealed now</span></div>
      ${
        guesses.length
          ? guesses
              .map((g) => {
                const m = ROLE_META[g.role] || ROLE_META.citizen;
                return `<div class="guess-row ${g.correct ? 'right' : 'wrong'}">
                  <span class="guess-mark">${g.correct ? '✓' : '✗'}</span>
                  <div class="guess-body">
                    <p><b>#${g.guesserNumber} ${esc(g.guesserName)}</b> guessed <b>#${g.targetNumber} ${esc(g.targetName)}</b> was <b style="color:${m.color}">${esc(m.name)}</b></p>
                    <span class="guess-pts">${
                      g.correct
                        ? `Correct — guesser +${g.deltaGuesser}, ${esc(g.targetName)} ${g.deltaTarget} · round ${g.round}`
                        : `Wrong — guesser ${g.deltaGuesser} point · round ${g.round}`
                    }</span>
                  </div>
                </div>`;
              })
              .join('')
          : '<p class="muted">Nobody sealed a role guess this game.</p>'
      }
    </section>
    ${
      sb
        ? `<section class="card secret-card">
            <div class="card-head"><h3>Secret Keeper bonus <span class="bonus-pill">+${sb.points}</span></h3><span class="muted small">least-guessed roles</span></div>
            <p class="muted">Everyone whose character was correctly guessed the fewest times (minimum ${sb.minCorrectGuesses}) earns +${sb.points}.</p>
            <div class="secret-chips">${recipients.map((p) => `<span class="secret-chip"><span class="sc-num">${p.number}</span>${esc(p.name)} <b>+${sb.points}</b></span>`).join('')}</div>
          </section>`
        : ''
    }`;
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

function syncSound() {
  const muted = !!ctx?.sound?.muted;
  root?.querySelectorAll('[data-sound-toggle]').forEach((b) => {
    b.textContent = muted ? '🔇' : '🔊';
    b.setAttribute('aria-pressed', muted ? 'true' : 'false');
    b.setAttribute('aria-label', muted ? 'Unmute sound' : 'Mute sound');
    b.title = muted ? 'Unmute sound' : 'Mute sound';
  });
}

function bindRulesButtons() {
  root?.querySelectorAll('[data-open-rules]').forEach((b) => {
    b.addEventListener('click', () => {
      sfx('playTap');
      showRules({
        roleTable: view?.roleTable,
        playersCount: payload?.room?.playerCount || view?.totalPlayers || view?.players?.length || 8,
      });
    });
  });
}

function bindPlaying() {
  syncSound();
  bindRulesButtons();
  root.querySelectorAll('[data-sound-toggle]').forEach((b) => {
    b.addEventListener('click', () => {
      const muted = ctx?.sound?.toggleMute?.();
      syncSound();
      if (!muted) sfx('playTap');
    });
  });

  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      tab = btn.dataset.tab;
      sfx('playTap');
      render();
      window.scrollTo(0, 0);
    });
  });

  root.querySelectorAll('[data-log-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      logMode = btn.dataset.logTab === 'public' ? 'public' : 'private';
      sfx('playTap');
      render();
    });
  });

  root.querySelectorAll('[data-toggle-veil]').forEach((btn) => {
    btn.addEventListener('click', () => {
      roleVeiled = !roleVeiled;
      sfx('playTap');
      render();
    });
  });

  root.querySelectorAll('[data-open-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      const key = btn.dataset.openAction;
      sfx('playSelect');
      modal = key === 'test' ? { kind: 'confirm', action: 'test' } : { kind: 'target', action: key };
      render();
    });
  });

  root.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target !== el && el.classList.contains('sheet-backdrop')) return;
      if (busy) return;
      modal = null;
      if (view?.phase === 'playing') {
        flushNoticeQueue();
        pumpAlerts();
      }
      render();
    });
  });

  root.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || !modal || modal.kind !== 'target') return;
      sfx('playSelect');
      if (modal.action === 'guess') {
        modal = { kind: 'rolepick', targetId: btn.dataset.pick };
      } else {
        modal = { kind: 'confirm', action: modal.action, targetId: btn.dataset.pick };
      }
      render();
    });
  });

  root.querySelectorAll('[data-pick-role]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || !modal || modal.kind !== 'rolepick') return;
      sfx('playSelect');
      modal = { kind: 'confirm', action: 'guess', targetId: modal.targetId, role: btn.dataset.pickRole };
      render();
    });
  });

  const confirmBtn = root.querySelector('#confirm-btn');
  if (confirmBtn) {
    confirmBtn.addEventListener('click', async () => {
      if (busy || !modal || modal.kind !== 'confirm') return;
      const { action, targetId, role } = modal;
      busy = true;
      modal = null;
      render();
      const payloadAction = { type: action };
      if (targetId) payloadAction.targetId = targetId;
      if (role) payloadAction.role = role;
      const res = await ctx.send(payloadAction);
      busy = false;
      if (!res.ok) {
        ctx.toast(res.error || 'That action failed.', 'error');
        sfx('playLose');
      } else {
        sfx('playLock');
        vibe(30);
      }
      if (root) {
        pumpAlerts();
        render();
      }
    });
  }

  root.querySelectorAll('[data-dismiss-alert]').forEach((el) => {
    el.addEventListener('click', () => dismissAlert());
  });

  const closeElim = root.querySelector('[data-close-elim]');
  if (closeElim) {
    closeElim.addEventListener('click', () => {
      elimOverlay = false;
      tab = 'table';
      sfx('playTap');
      pumpAlerts();
      render();
    });
  }
}

function bindResult() {
  syncSound();
  bindRulesButtons();
  root.querySelectorAll('[data-sound-toggle]').forEach((b) => {
    b.addEventListener('click', () => {
      const muted = ctx?.sound?.toggleMute?.();
      syncSound();
      if (!muted) sfx('playTap');
    });
  });
}

// ---------------------------------------------------------------------------
// Rules overlay (used from the lobby before a game starts, and exported API)
// ---------------------------------------------------------------------------

function showRules(opts = {}) {
  closeOverlays();
  const roleTable = opts.roleTable || roleTableForClient(opts.playersCount || 10);
  const overlay = document.createElement('div');
  overlay.className = 'rules-overlay';
  overlay.innerHTML = `
    <div class="rules-panel" role="dialog" aria-modal="true" aria-label="Rules">
      <header class="rules-head">
        <div><div class="eyebrow">THE VIRUS GAME</div><h2>RULES &amp; HOW TO PLAY</h2></div>
        <button class="icon-btn" data-close-rules="1" type="button" aria-label="Close rules">✕</button>
      </header>
      <div class="rules-scroll">${renderRulesHTML(roleTable)}</div>
    </div>`;
  const onKey = (e) => {
    if (e.key === 'Escape' || !overlay.isConnected) {
      document.removeEventListener('keydown', onKey);
      if (e.key === 'Escape') overlay.remove();
    }
  };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-rules]')) {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
    }
  });
}

// "Roles & characters" sheet — the real character cards (tagline, what you
// know, abilities, win condition, points) for the upcoming game in the lobby.
function showCharacters(opts = {}) {
  closeOverlays();
  const roleTable = opts.roleTable || roleTableForClient(opts.playersCount || 10);
  const n = Math.max(6, Math.min(12, Number(opts.playersCount) || 10));
  const overlay = document.createElement('div');
  overlay.className = 'rules-overlay chars-overlay';
  overlay.id = 'characters-overlay';
  const cards = ROLE_ORDER.map((r) => {
    const meta = ROLE_META[r];
    const card = roleCardFor(r, roleTable);
    if (!meta || !card) return '';
    const count = roleTable[r] || 0;
    const abilities = (card.abilities || [])
      .map(
        (a) =>
          `<div class="char-ability"><b>${esc(a.name)}</b>${a.limit ? `<em>${esc(a.limit)}</em>` : ''}${a.how ? `<p>${esc(a.how)}</p>` : ''}${a.detail ? `<p>${esc(a.detail)}</p>` : ''}</div>`,
      )
      .join('');
    const points = (card.points || []).map((pt) => `<div><b>${esc(pt.label)}</b><span>${esc(pt.value)}</span></div>`).join('');
    return `<details class="char-card r-${r}" style="--rc:${esc(meta.color)}">
      <summary class="char-head">
        <span class="char-ico" aria-hidden="true">${meta.icon}</span>
        <span class="char-who"><span class="char-team">${esc(meta.teamLabel)}</span><span class="char-name">${esc(meta.name)}</span></span>
        <span class="char-count${count ? '' : ' out'}">${count ? `×${count}` : 'Not in play'}</span>
      </summary>
      <div class="char-body">
        <p class="char-tag">${esc(card.tagline || '')}</p>
        <p>${esc(card.summary || '')}</p>
        ${card.know?.length ? `<h4>What you know</h4><ul>${card.know.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>` : ''}
        ${abilities ? `<h4>Abilities</h4>${abilities}` : ''}
        ${card.win ? `<h4>Win condition</h4><p>${esc(card.win)}</p>` : ''}
        ${points ? `<h4>Points</h4><div class="char-pts">${points}</div>` : ''}
      </div>
    </details>`;
  }).join('');
  overlay.innerHTML = `
    <div class="rules-panel chars-panel" role="dialog" aria-modal="true" aria-labelledby="chars-title">
      <header class="rules-head">
        <div><div class="eyebrow">THE VIRUS GAME</div><h2 id="chars-title">ROLES &amp; CHARACTERS</h2></div>
        <button class="icon-btn" data-close-chars="1" type="button" aria-label="Close roles and characters">✕</button>
      </header>
      <div class="rules-scroll chars-scroll">
        <p class="chars-intro">Every player is dealt one secret character. Counts are for a ${n}-player game · tap a card for the full role.</p>
        <div class="chars-list">${cards}</div>
      </div>
    </div>`;
  const onKey = (e) => {
    if (e.key === 'Escape' || !overlay.isConnected) {
      document.removeEventListener('keydown', onKey);
      if (e.key === 'Escape') overlay.remove();
    }
  };
  document.addEventListener('keydown', onKey);
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-chars]')) {
      document.removeEventListener('keydown', onKey);
      overlay.remove();
    }
  });
  overlay.querySelector('[data-close-chars]')?.focus({ preventScroll: true });
}

// Full rules HTML for the phone pre-game briefing screen (shell calls this
// while the room is in the `briefing` phase).
export function briefingHTML(opts = {}) {
  const n = Math.max(8, Math.min(12, Number(opts.playersCount) || 8));
  return renderRulesHTML(roleTableForClient(n));
}

export default {
  mount,
  update,
  unmount,
  closeOverlays,
  showRules,
  showCharacters,
  briefingHTML,
  roleTableForClient,
};
