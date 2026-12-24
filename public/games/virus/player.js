// The Virus Game — phone UI. Handles dealing, playing, and ended phases.
import {
  ROLE_META, ROLE_ORDER, ROLE_CARDS, GENERAL_TIPS, SECRECY_GUIDE, renderRulesHTML, roleTableForClient,
  eventSummary, noticeSummary, roleName,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let tab = 'play';
let modal = null;
let noticeQueue = [];
let seenNotices = new Set();
let seenInit = false;
let firstUpdate = true;
let wasAlive = true;
let elimOverlay = false;
let tickTimer = null;
let busy = false;
let lastRound = 0;
let lastPhase = null;

const NAV = {
  play: {
    label: 'Play',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M13 2L4 14h7l-1 8 9-12h-7l1-8z"/></svg>',
  },
  table: {
    label: 'Table',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"><circle cx="12" cy="12" r="2.5"/><circle cx="5" cy="6" r="1.8"/><circle cx="19" cy="6" r="1.8"/><circle cx="5" cy="18" r="1.8"/><circle cx="19" cy="18" r="1.8"/><path d="M6.6 7.2l3 3M17.4 7.2l-3 3M6.6 16.8l3-3M17.4 16.8l-3-3"/></svg>',
  },
  log: {
    label: 'Log',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><path d="M5 3h11l3 3v15H5z"/><path d="M8 9h8M8 13h8M8 17h5"/></svg>',
  },
  card: {
    label: 'My card',
    icon: '<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"><rect x="3" y="5" width="18" height="14" rx="2"/><circle cx="9" cy="11" r="2"/><path d="M6 16c.6-1.6 1.6-2 3-2s2.4.4 3 2M14.5 10h4M14.5 14h2.5"/></svg>',
  },
};

const ACTION_UI = {
  use_virus: {
    name: 'Release the Virus',
    limit: 'Once per game · shared with your partner',
    desc: 'Infect patient zero. The virus starts spreading one number in each direction at the start of the next round.',
    btn: 'Release the Virus',
  },
  use_bullet: {
    name: 'Use Bullet',
    limit: 'Once per game · yours alone',
    desc: 'Kill a living player immediately. Their character is revealed on the TV.',
    btn: 'Use Bullet',
  },
  use_antidote: {
    name: 'Use Antidote',
    limit: 'Once per game · yours alone',
    desc: 'Cure a living player. Stops the spread only if given in the round they were infected.',
    btn: 'Use Antidote',
  },
  research: {
    name: 'Develop Cure',
    limit: 'Once per round · shared with your partner',
    desc: 'Run a cure mission on a living player. It succeeds only on the antibody holder. The result is announced at the start of the next round.',
    btn: 'Choose a player',
  },
  investigate: {
    name: 'Investigate',
    limit: 'Once per round',
    desc: 'Privately learn one living player\'s character. Antibody status is never shown.',
    btn: 'Investigate a player',
  },
  shoot: {
    name: 'Shoot',
    limit: 'Once per round · every round',
    desc: 'Kill a living player immediately. Their character is revealed on the TV.',
    btn: 'Shoot a player',
  },
  test: {
    name: 'Test Yourself',
    limit: 'Once per game · everyone has one',
    desc: 'Privately check whether you are infected right now.',
    btn: 'Run self-test',
  },
  guess: {
    name: 'Seal a Role Guess',
    limit: 'Once per game · every role',
    desc: 'Privately guess one living player\'s character. Revealed at game end: correct → you +2 and they −1; wrong → you −1.',
    btn: 'Seal a role guess',
  },
};

const ACTIONS = {
  use_virus: {
    title: 'Release the Virus',
    confirmLabel: 'Release the virus',
    danger: true,
    allowSelf: true,
    subtitle: 'Choose patient zero — any living player. The virus starts spreading at the start of the next round, one number in each direction.',
    body: (t) => `Infect <b>#${t.number} ${esc(t.name)}</b> with the virus? This is a one-time ability shared by the Terrorist team.`,
  },
  use_bullet: {
    title: 'Use Bullet',
    confirmLabel: 'Fire bullet',
    danger: true,
    allowSelf: false,
    subtitle: 'Choose a living player to kill immediately. Their name, number, and character are announced on the TV.',
    body: (t) => `Shoot <b>#${t.number} ${esc(t.name)}</b>? They die immediately. This is your only bullet.`,
    warnPartner: true,
  },
  use_antidote: {
    title: 'Use Antidote',
    confirmLabel: 'Administer antidote',
    danger: false,
    allowSelf: true,
    subtitle: 'Choose a living player to treat. Cures an infected player; stops the spread only if given in the round they were infected.',
    body: (t) => `Give your antidote to <b>#${t.number} ${esc(t.name)}</b>? You will not be told whether they were infected.`,
  },
  research: {
    title: 'Develop Cure',
    confirmLabel: 'Submit mission',
    danger: false,
    allowSelf: true,
    subtitle: 'Choose a living player for this round\'s cure mission. It succeeds only if they are the antibody holder. Results are announced at the start of the next round.',
    body: (t) => `Run a cure-development mission on <b>#${t.number} ${esc(t.name)}</b>? Your team gets one mission per round and no immediate answer.`,
  },
  investigate: {
    title: 'Investigate',
    confirmLabel: 'Investigate',
    danger: false,
    allowSelf: false,
    subtitle: 'Choose a living player to learn their character. Antibody status is never revealed.',
    body: (t) => `Investigate <b>#${t.number} ${esc(t.name)}</b>? You will learn their character privately.`,
  },
  shoot: {
    title: 'Shoot',
    confirmLabel: 'Shoot',
    danger: true,
    allowSelf: false,
    subtitle: 'Choose a living player to kill immediately. One shot per round. The victim\'s character is announced on the TV.',
    body: (t) => `Shoot <b>#${t.number} ${esc(t.name)}</b>? They die immediately and their character is revealed.`,
  },
  test: {
    title: 'Test Yourself',
    confirmLabel: 'Run self-test',
    danger: false,
    subtitle: 'Find out privately whether you are infected right now. This is your only test for the entire game.',
    body: () => 'Run your one self-test now? It cannot be reused. The result appears only on your phone.',
  },
  guess: {
    title: 'Seal a Role Guess',
    confirmLabel: 'Seal this guess',
    danger: false,
    allowSelf: false,
    subtitle: 'Privately guess one living player\'s character. It stays sealed until the end of the game, then scores: correct → you +2 and they −1; wrong → you −1.',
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
  modal = null;
  noticeQueue = [];
  seenNotices = new Set();
  seenInit = false;
  firstUpdate = true;
  wasAlive = true;
  elimOverlay = false;
  busy = false;
  lastRound = 0;
  lastPhase = null;
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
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
    seenInit = true;
  }

  const fresh = (view.notices || []).filter((n) => !seenNotices.has(n.id));
  for (const n of fresh) seenNotices.add(n.id);
  for (const n of fresh) handleNotice(n);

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
    if (ctx?.haptic) ctx.haptic([120, 60, 220]);
  }
  wasAlive = alive;

  if (view.phase === 'ended') {
    modal = null;
    noticeQueue = [];
    elimOverlay = false;
  } else if (view.phase === 'playing') {
    if (lastRound && view.round > lastRound) {
      if (ctx?.haptic) ctx.haptic([30, 50, 30]);
    }
    lastRound = view.round;
    flushNoticeQueue();
  }
  lastPhase = view.phase;
  render();
}

function handleNotice(n) {
  if (n.type === 'you_died') return;
  if (n.type === 'test_result' || n.type === 'investigation_result') {
    noticeQueue.push(n);
    return;
  }
  const s = noticeSummary(n);
  if (ctx?.toast) ctx.toast(`${s.title} — ${s.text}`, s.tone === 'danger' ? 'error' : 'info');
}

function flushNoticeQueue() {
  if (!modal && noticeQueue.length && view?.phase === 'playing') {
    modal = { kind: 'notice', notice: noticeQueue.shift() };
  }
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
    // if the action is no longer possible, close the sheet
    const a = allowedActions();
    const key = modal.action === 'test' ? 'test' : modal.action;
    if (!a.some((x) => x.key === key && x.ready)) modal = null;
  }
  if (dead) {
    if (tab === 'play' || tab === 'log') tab = 'table';
    // Eliminated players can't act, but the host must still be able to run the clock.
    if (modal && modal.kind !== 'host' && modal.kind !== 'hostConfirm') modal = null;
    noticeQueue = [];
  }
  const allowed = dead ? ['table', 'card'] : ['play', 'table', 'log', 'card'];
  if (!allowed.includes(tab)) tab = dead ? 'table' : 'play';

  root.innerHTML = `
    <div class="v-shell role-${you.role} ${dead ? 'is-dead' : ''}">
      ${renderHeader()}
      ${view.timer?.paused ? '<div class="paused-banner">⏸ Host paused the clock — take a breath</div>' : ''}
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
  return `
    <header class="v-head" style="--rc:${meta.color}">
      <div class="v-head-left">
        <span class="round-pill">ROUND ${view.round}</span>
        <span class="v-id"><b>#${you.number}</b> ${esc(meta.short)}</span>
      </div>
      <div class="v-head-right">
        <div class="v-clock ${t.paused ? 'paused' : ''}">
          <div class="v-clock-time" ${timerAttrs(t, view.roundMs, skew)}>--:--</div>
          <div class="v-clock-label">${t.paused ? 'PAUSED' : 'TIME LEFT'}</div>
        </div>
        ${payload?.room?.you?.isHost ? '<button class="host-btn" data-host-panel="1" aria-label="Host controls">Host</button>' : ''}
      </div>
    </header>`;
}

function renderNav(dead) {
  const tabs = dead ? ['table', 'card'] : ['play', 'table', 'log', 'card'];
  return `<nav class="v-nav" aria-label="Sections">${tabs
    .map(
      (key) => `<button class="v-nav-btn ${tab === key ? 'active' : ''}" data-tab="${key}">
        <span class="v-nav-ico">${NAV[key].icon}</span><span>${NAV[key].label}</span>
      </button>`,
    )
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
// Dealing screen
// ---------------------------------------------------------------------------

function renderDealing() {
  const you = view.you;
  const n = view.totalPlayers;
  const drawn = view.drawnCount;
  const allDrawn = drawn >= n;
  if (!view.drawn || !you) {
    return `
      <div class="deal-screen">
        <div class="deal-head">
          <div class="eyebrow">THE VIRUS GAME</div>
          <h1>The Draw</h1>
          <p class="muted">Everyone draws their fate at the same time. Your number and secret character appear only on your own phone.</p>
        </div>
        <button class="draw-card" id="draw-btn" aria-label="Tap to draw your card">
          <span class="dc-back">
            <span class="dc-emblem">☠</span>
            <span class="dc-title">Tap to draw your fate</span>
            <span class="dc-sub">Keep your screen private</span>
          </span>
        </button>
        <div class="deal-progress"><span class="deal-dot"></span>${drawn} of ${n} players have drawn</div>
        <p class="hint">Wait for everyone to draw — the host will then start Round 1.</p>
      </div>`;
  }
  const meta = ROLE_META[you.role];
  const card = ROLE_CARDS[you.role];
  return `
    <div class="deal-screen drawn">
      <div class="eyebrow">THE VIRUS GAME · THE DRAW</div>
      <div class="reveal-card" style="--rc:${meta.color}">
        <div class="reveal-num"><span>Your number is public</span><b>#${you.number}</b></div>
        <div class="reveal-ico">${meta.icon}</div>
        <div class="reveal-team">${esc(meta.teamLabel)}</div>
        <h1>${esc(meta.name)}</h1>
        <p class="reveal-tag">${esc(card.tagline)}</p>
        ${renderDealTeammates()}
        <p class="reveal-summary">${esc(card.summary)}</p>
        <p class="reveal-hint">Full role card, abilities, tips, and secrecy guide are in the <b>My card</b> tab once Round 1 begins.</p>
      </div>
      <div class="deal-progress">${allDrawn ? 'All cards drawn — take a breath' : `${drawn} of ${n} drawn`}</div>
      <p class="hint">${allDrawn ? 'Waiting for the host to start Round 1…' : `Waiting for ${n - drawn} more player${n - drawn === 1 ? '' : 's'} to draw…`}</p>
      ${
        payload?.room?.you?.isHost
          ? allDrawn
            ? '<button class="btn primary big deal-host-btn" id="begin-btn">Begin Round 1</button>'
            : '<button class="btn ghost deal-host-btn" id="reveal-all-btn">Host: reveal remaining cards</button>'
          : ''
      }
    </div>`;
}

function renderDealTeammates() {
  if (!view.teammates?.length) return '';
  const isT = view.you.role === 'terrorist';
  return `<div class="reveal-partner">
    <span class="rp-label">${isT ? 'Your partner' : 'Your research partner'}</span>
    ${view.teammates
      .map((t) => `<span class="rp-chip"><b>#${t.number}</b> ${esc(t.name)}</span>`)
      .join('')}
    <span class="rp-note">${isT ? 'You both know each other. Nobody else knows either of you.' : 'You know each other. Nobody else knows either of you.'}</span>
  </div>`;
}

function bindDealing() {
  const beginBtn = root.querySelector('#begin-btn');
  if (beginBtn) {
    beginBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      beginBtn.disabled = true;
      beginBtn.textContent = 'Starting…';
      const res = await ctx.host({ type: 'begin' });
      busy = false;
      if (!res.ok) ctx.toast(res.error || 'Could not start Round 1.', 'error');
      if (root) render();
    });
  }
  const revealBtn = root.querySelector('#reveal-all-btn');
  if (revealBtn) {
    revealBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      const res = await ctx.host({ type: 'revealAll' });
      busy = false;
      if (!res.ok) ctx.toast(res.error || 'Could not reveal the remaining cards.', 'error');
      if (root) render();
    });
  }
  const btn = root.querySelector('#draw-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (btn.dataset.busy) return;
      btn.dataset.busy = '1';
      btn.classList.add('drawing');
      if (ctx?.haptic) ctx.haptic(25);
      const res = await ctx.draw();
      if (!res.ok) {
        delete btn.dataset.busy;
        btn.classList.remove('drawing');
        ctx.toast(res.error || 'Could not draw your card. Try again.', 'error');
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Play tab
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
  return list;
}

function renderPlayTab() {
  const you = view.you;
  const meta = ROLE_META[you.role];
  const notices = view.notices || [];
  const lastTest = [...notices].reverse().find((n) => n.type === 'test_result');
  const status = allowedActions();

  const cardsHtml = status
    .filter((x) => x.key !== 'test')
    .map((x) => {
      const ui = ACTION_UI[x.key];
      const can = x.ready && !busy;
      return `
        <div class="action-card ${x.ready ? 'ready' : 'used'}">
          <div class="ac-top"><div class="ac-name">${esc(ui.name)}</div><span class="state-chip ${x.ready ? 'ready' : 'used'}">${esc(x.reason)}</span></div>
          <div class="ac-limit">${esc(ui.limit)}</div>
          <p class="ac-desc">${esc(ui.desc)}</p>
          <button class="btn ${ACTIONS[x.key].danger ? 'danger' : 'primary'}" data-open-action="${x.key}" ${can ? '' : 'disabled'}>${esc(ui.btn)}</button>
        </div>`;
    })
    .join('');

  const testState = status.find((x) => x.key === 'test');
  const noAbility = you.role === 'citizen' || you.role === 'fanatic';
  const roleTip = you.role === 'fanatic'
    ? 'You have no abilities — the Fanatic scores only by dying early. Convince someone to eliminate you (tips in My card).'
    : 'You have no special abilities. Your voice in the room, the number circle, and your one self-test are your tools.';

  return `
    <section class="card hero-card" style="--rc:${meta.color}">
      <div class="hero-top">
        <div class="num-medallion"><span>#</span>${you.number}</div>
        <div class="hero-role">
          <div class="eyebrow">${esc(meta.teamLabel)}</div>
          <h2>${esc(meta.name)}</h2>
          <p class="muted">${lastTest ? `Last self-test: <b class="${lastTest.positive ? 'pos' : 'neg'}">${lastTest.positive ? 'POSITIVE' : 'negative'}</b> · round ${lastTest.round}` : 'You haven\'t tested yourself yet.'}</p>
        </div>
      </div>
    </section>

    ${view.teammates?.length ? renderTeammatesCard() : ''}

    <section class="action-list">
      <div class="section-head"><h3>Your actions</h3><span class="muted small">Use them any time this round</span></div>
      ${cardsHtml}
      ${noAbility ? `<div class="card empty-actions"><p>${esc(roleTip)}</p></div>` : ''}
      <div class="action-card test ${testState.ready ? 'ready' : 'used'}">
        <div class="ac-top"><div class="ac-name">${esc(ACTION_UI.test.name)}</div><span class="state-chip ${testState.ready ? 'ready' : 'used'}">${esc(testState.reason)}</span></div>
        <div class="ac-limit">${esc(ACTION_UI.test.limit)}</div>
        <p class="ac-desc">${esc(ACTION_UI.test.desc)}</p>
        <button class="btn gold" data-open-action="test" ${testState.ready && !busy ? '' : 'disabled'}>${esc(ACTION_UI.test.btn)}</button>
      </div>
    </section>

    <p class="play-foot">Talk in person — the app has no chat. Whisper carefully; you never know who is watching.</p>`;
}

function renderTeammatesCard() {
  const isT = view.you.role === 'terrorist';
  return `
    <section class="card team-card">
      <div class="card-head"><h3>${isT ? 'Your partner' : 'Your research partner'}</h3><span class="badge secret">Secret</span></div>
      ${view.teammates
        .map(
          (t) => `
        <div class="tm-row ${t.alive ? '' : 'dead'}">
          <span class="tm-num">#${t.number}</span>
          <span class="tm-name">${esc(t.name)}</span>
          <span class="tm-status">${t.alive ? 'alive' : `eliminated${t.deathRound ? ' R' + t.deathRound : ''}`}</span>
          ${isT ? `<span class="chip ${t.bulletAvailable ? '' : 'off'}">Bullet ${t.bulletAvailable ? 'ready' : 'used'}</span><span class="chip ${t.antidoteAvailable ? '' : 'off'}">Antidote ${t.antidoteAvailable ? 'ready' : 'used'}</span>` : ''}
        </div>`,
        )
        .join('')}
      <p class="hint">${isT ? 'One shared Virus; separate bullets and antidotes. Agree on a plan in whispers — don\'t make it obvious you two always talk.' : 'One mission per round, shared. Agree on a target in whispers. Don\'t make it obvious you two always talk.'}</p>
    </section>`;
}

// ---------------------------------------------------------------------------
// Table tab
// ---------------------------------------------------------------------------

function renderTableTab() {
  const cur = view.current;
  const inf = cur.infectedCount == null ? '—' : cur.infectedCount;
  const events = [...(view.events || [])].reverse();
  const feed = events
    .map((ev) => {
      const s = eventSummary(ev);
      return `<div class="feed-item ${s.tone || 'info'}">
        <div class="feed-round">${ev.round ? `R${ev.round}` : '•'}</div>
        <div class="feed-body"><div class="feed-title">${esc(s.title)}</div>${s.lines.map((l) => `<p>${esc(l)}</p>`).join('')}</div>
      </div>`;
    })
    .join('');
  return `
    <section class="stat-strip">
      <div class="stat"><span>Alive</span><b>${cur.aliveCount}</b></div>
      <div class="stat"><span>Infected <em>(last announced)</em></span><b>${inf}</b></div>
      <div class="stat"><span>Cure research</span><b>${cur.cureProgress} / 2</b></div>
    </section>

    <section class="card">
      <div class="card-head"><h3>The table</h3><span class="muted small">Numbers are public · roles revealed on death</span></div>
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
              <span class="rt-round">eliminated${p.deathRound ? ' · round ' + p.deathRound : ''}</span>
            </div>`;
          })
          .join('')}
      </div>
    </section>

    <section class="card">
      <div class="card-head"><h3>Announcements</h3><span class="muted small">Newest first</span></div>
      <div class="feed">${feed || '<p class="muted">Nothing yet.</p>'}</div>
    </section>`;
}

// ---------------------------------------------------------------------------
// Log tab
// ---------------------------------------------------------------------------

function renderLogTab() {
  const notices = [...(view.notices || [])].reverse();
  const items = notices
    .map((n) => {
      const s = noticeSummary(n);
      return `<div class="log-item ${s.tone || 'info'}">
        <div class="log-ico">${NOTICE_ICONS[s.icon] || '•'}</div>
        <div class="log-body">
          <div class="log-title">${esc(s.title)}${n.round ? `<span class="log-round">Round ${n.round}</span>` : ''}</div>
          <p>${esc(s.text)}</p>
        </div>
      </div>`;
    })
    .join('');
  return `
    <div class="section-head"><h3>Your private log</h3><span class="muted small">Only you can see this</span></div>
    <div class="card log-card">${items || '<p class="muted">Nothing yet. Your test results, investigations, and secret actions will be recorded here.</p>'}</div>
    <p class="footnote">Public announcements are on the Table tab.</p>`;
}

// ---------------------------------------------------------------------------
// Card tab (role card + tips + secrecy + rules)
// ---------------------------------------------------------------------------

function renderCardTab() {
  const you = view.you;
  const meta = ROLE_META[you.role];
  const card = ROLE_CARDS[you.role];
  return `
    <section class="role-card-lg" style="--rc:${meta.color}">
      <div class="rcl-top">
        <div class="rcl-ico">${meta.icon}</div>
        <div>
          <div class="eyebrow">${esc(meta.teamLabel)} · secret character</div>
          <h2>${esc(meta.name)} <span class="rcl-num">#${you.number}</span></h2>
          <p class="rcl-tag">${esc(card.tagline)}</p>
        </div>
      </div>
      <p class="rcl-summary">${esc(card.summary)}</p>
      ${view.teammates?.length ? renderDealTeammates() : ''}

      <div class="rcl-sec">
        <h4>What you know</h4>
        <ul>${card.know.map((k) => `<li>${esc(k)}</li>`).join('')}</ul>
      </div>

      <div class="rcl-sec">
        <h4>Your abilities</h4>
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
      </div>

      <div class="rcl-sec">
        <h4>How you win</h4>
        <p>${esc(card.win)}</p>
      </div>

      <div class="rcl-sec">
        <h4>Your points</h4>
        <ul class="pts-list">${card.points.map((p) => `<li><span>${esc(p.label)}</span><b>${esc(p.value)}</b></li>`).join('')}</ul>
        <p class="hint">Everyone also gets one sealed role guess (correct → you +2 and they −1; wrong → you −1). At game end, the least-guessed roles share the Secret Keeper bonus (+3). See Full rules below.</p>
      </div>

      <div class="rcl-sec tips-sec">
        <h4>Tips for success</h4>
        <ul>${card.tips.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>

      <div class="rcl-sec secrecy-sec">
        <h4>${esc(SECRECY_GUIDE.title)}</h4>
        <h5>Why keep your identity secret</h5>
        <ul>${card.secrecy.hide.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
        <h5>When revealing (or bluffing) helps</h5>
        <ul>${card.secrecy.reveal.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>

      <div class="rcl-sec mistakes-sec">
        <h4>Common mistakes to avoid</h4>
        <ul>${card.mistakes.map((t) => `<li>${esc(t)}</li>`).join('')}</ul>
      </div>
    </section>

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
// Modals / sheets
// ---------------------------------------------------------------------------

function renderModal() {
  if (!modal) return '';
  if (modal.kind === 'notice') return renderNoticeModal(modal.notice);
  if (modal.kind === 'target') return renderTargetSheet(modal.action);
  if (modal.kind === 'rolepick') return renderRolePickSheet(modal.targetId);
  if (modal.kind === 'confirm') return renderConfirmSheet(modal.action, modal.targetId, modal.role);
  if (modal.kind === 'host') return renderHostSheet();
  if (modal.kind === 'hostConfirm') return renderHostConfirm(modal.action);
  return '';
}

function renderHostSheet() {
  const t = view.timer || {};
  const paused = !!t.paused;
  return `
    <div class="sheet-backdrop" data-close-modal="1">
      <div class="sheet host-sheet" role="dialog" aria-modal="true" aria-label="Host controls">
        <div class="sheet-grab"></div>
        <div class="sheet-head">
          <div><div class="eyebrow">Host controls · room ${esc(payload.room.code)}</div><h2>Run the game</h2></div>
          <button class="icon-btn" data-close-modal="1" aria-label="Close">✕</button>
        </div>
        <p class="sheet-sub">You are also a player — host powers only control the clock and the flow. They never reveal anyone's secret character.</p>
        <button class="btn ${paused ? 'primary' : 'ghost'}" data-host-action="${paused ? 'resume' : 'pause'}">${paused ? '▶ Resume the clock' : '⏸ Pause the clock'}</button>
        <button class="btn ghost" data-host-action="endRoundAsk">⏭ End round now — resolve &amp; start the next round</button>
        <p class="hint">Ending the round early triggers the normal start-of-round sequence: antibody recovery, cure mission result, virus spread, virus deaths and the TV announcement.</p>
      </div>
    </div>`;
}

function renderHostConfirm(action) {
  const label = action === 'endRound' ? 'End round now' : action;
  return `
    <div class="sheet-backdrop center" data-close-modal="1">
      <div class="sheet confirm-sheet" role="dialog" aria-modal="true">
        <div class="eyebrow">Host · confirm</div>
        <h2>${esc(label)}?</h2>
        <p class="confirm-body">This immediately ends round ${view.round}. The virus will spread, infected players due to die will be announced, and round ${view.round + 1} will begin with a fresh clock.</p>
        <div class="confirm-actions">
          <button class="btn ghost" data-close-modal="1">Cancel</button>
          <button class="btn primary" id="host-confirm-btn" data-host-confirm="${esc(action)}">Yes, end round</button>
        </div>
      </div>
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
          <div><div class="eyebrow">Sealed guess · #${target.number} ${esc(target.name)}</div><h2>Which character are they?</h2></div>
          <button class="icon-btn" data-close-modal="1" aria-label="Close">✕</button>
        </div>
        <p class="sheet-sub">Guess the character, not antibodies — "Ordinary Citizen" is correct even for the antibody holder. Choose carefully: you get one sealed guess for the whole game and it cannot be changed.</p>
        <div class="target-list">
          ${roles
            .map((r) => {
              const m = ROLE_META[r];
              return `<button class="target-row role-row" data-pick-role="${r}" style="--rc:${m.color}">
                <span class="tr-ico">${m.icon}</span>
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
    bodyHtml = `Seal a guess that <b>#${target.number} ${esc(target.name)}</b> is a <b style="color:${rm.color}">${esc(rm.name)}</b>?<br><span class="guess-scoring">✓ Correct: you <b>+2</b>, they <b>−1</b> &nbsp;·&nbsp; ✗ Wrong: you <b>−1</b><br>Sealed until the end of the game. This uses your only guess.</span>`;
  } else {
    bodyHtml = cfg.body(target || {});
  }
  return `
    <div class="sheet-backdrop center" data-close-modal="1">
      <div class="sheet confirm-sheet ${cfg.danger ? 'danger' : ''}" role="dialog" aria-modal="true">
        <div class="eyebrow">Confirm · can't be undone</div>
        <h2>${esc(cfg.title)}</h2>
        <p class="confirm-body">${bodyHtml}</p>
        ${warnPartner ? '<p class="warn-line">⚠ That is your partner! Shooting them removes your teammate.</p>' : ''}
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
          <div class="eyebrow">Round ${n.round} · Private result</div>
          <div class="rm-big">${n.positive ? 'POSITIVE' : 'NEGATIVE'}</div>
          <p>${n.positive
            ? `You are infected right now. If nothing changes, you will die at the start of round ${dieRound} — unless you are cured, or you are secretly the antibody holder.`
            : 'You are not infected right now. Your once-per-game test has been used.'}</p>
          <button class="btn primary big" data-close-modal="1">Got it</button>
        </div>
      </div>`;
  }
  const m = ROLE_META[n.role] || ROLE_META.citizen;
  return `
    <div class="sheet-backdrop center">
      <div class="result-modal reveal-role" style="--rc:${m.color}">
        <div class="eyebrow">Round ${n.round} · Investigation result</div>
        <div class="rm-role-ico">${m.icon}</div>
        <div class="rm-role-line">#${n.targetNumber} ${esc(n.targetName)} is…</div>
        <div class="rm-big role">${esc(m.name)}</div>
        <p class="muted">${n.role === 'citizen' ? 'This tells you nothing about antibodies.' : esc(m.teamLabel)}</p>
        <button class="btn primary big" data-close-modal="1">Got it</button>
      </div>
    </div>`;
}

function renderElimOverlay() {
  const you = view.you;
  const meta = ROLE_META[you.role];
  return `
    <div class="elim-overlay">
      <div class="elim-card" style="--rc:${meta.color}">
        <div class="eyebrow">${you.deathRound ? `Round ${you.deathRound}` : 'Eliminated'}</div>
        <div class="elim-skull">☠</div>
        <h1>ELIMINATED</h1>
        <p>You were the <b>${esc(meta.name)}</b>. The room has been told your character.</p>
        <p class="muted">You can no longer take actions or communicate. You may watch the public board.</p>
        <button class="btn primary big" data-close-elim="1">View public board</button>
        ${payload?.room?.you?.isHost ? '<button class="btn ghost" data-elim-host="1" style="margin-top:10px">Open host controls</button>' : ''}
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Result screen
// ---------------------------------------------------------------------------

function renderResult() {
  const res = view.result;
  if (!res) return `<div class="result-screen"><p class="muted">Game over.</p></div>`;
  const youId = view.you.id;
  const youRow = res.players.find((p) => p.id === youId);
  const yourPts = res.points[youId] || 0;
  const isHost = !!payload?.room?.you?.isHost;
  const reasonText =
    res.reason === 'cure'
      ? 'The cure was developed.'
      : res.reason === 'terrorists_dead'
        ? 'Both Terrorists were eliminated.'
        : 'Everyone except the antibody holder was eliminated.';
  let verdict;
  const myTeam = youRow.team === 'citizen' ? 'citizens' : youRow.team === 'terrorist' ? 'terrorists' : 'neutral';
  if (myTeam === 'neutral') verdict = `You played as a neutral and earned <b>${yourPts} point${yourPts === 1 ? '' : 's'}</b>.`;
  else if (myTeam === res.winner) verdict = `Victory! Your team won — you earned <b>${yourPts} point${yourPts === 1 ? '' : 's'}</b>.`;
  else verdict = `Defeat — your team lost, but you earned <b>${yourPts} point${yourPts === 1 ? '' : 's'}</b>.`;
  const rows = res.players
    .slice()
    .sort((a, b) => a.number - b.number)
    .map((p) => {
      const rm = ROLE_META[p.role] || ROLE_META.citizen;
      return `<div class="res-row ${p.id === youId ? 'you' : ''}" style="--rc:${rm.color}">
        <span class="res-num">${p.number}</span>
        <div class="res-who">
          <span class="res-name"><b>${esc(p.name)}</b>${p.id === youId ? ' <em>you</em>' : ''}</span>
          <span class="res-role">${rm.icon}${esc(rm.name)}${p.antibody ? ' <span class="ab-badge">antibody holder</span>' : ''}</span>
          <span class="res-life">${p.alive ? 'alive' : `died round ${p.deathRound ?? '?'}`}</span>
        </div>
        <span class="res-pts"><b>${p.points}</b> pt${Math.abs(p.points) === 1 ? '' : 's'}</span>
        ${p.breakdown?.length ? `<div class="res-brk">${p.breakdown.map((b) => `<span class="brk-chip">${esc(b.label)} <b>${b.value > 0 ? '+' : ''}${b.value}</b></span>`).join('')}</div>` : ''}
      </div>`;
    })
    .join('');
  return `
    <div class="result-screen">
      <div class="res-banner ${res.winner}">
        <div class="eyebrow">GAME OVER · ROUND ${res.round}</div>
        <h1>${res.winner === 'citizens' ? 'CITIZENS WIN' : 'TERRORISTS WIN'}</h1>
        <p>${esc(reasonText)}</p>
      </div>
      <div class="res-you">${verdict}</div>
      ${renderGuessReveal(res)}
      <section class="card res-table">
        <div class="card-head"><h3>Final reveal</h3><span class="muted small">All roles &amp; points</span></div>
        ${rows}
      </section>
      ${
        isHost
          ? `<button class="btn primary big" id="rematch-btn">Play again — back to lobby</button>`
          : `<p class="footnote">Waiting for the host to start a rematch…</p>`
      }
      <button class="btn ghost subtle" id="res-leave-btn">Leave room</button>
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
      <div class="card-head"><h3>Sealed role guesses</h3><span class="muted small">Revealed now</span></div>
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
            <div class="card-head"><h3>Secret Keeper bonus <span class="bonus-pill">+${sb.points}</span></h3><span class="muted small">Least-guessed roles</span></div>
            <p class="muted">Every player whose character was correctly guessed the fewest times (minimum: ${sb.minCorrectGuesses}) earns +${sb.points}.</p>
            <div class="secret-chips">${recipients.map((p) => `<span class="secret-chip"><span class="sc-num">${p.number}</span>${esc(p.name)} <b>+${sb.points}</b></span>`).join('')}</div>
          </section>`
        : ''
    }`;
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

function bindPlaying() {
  root.querySelectorAll('[data-tab]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      tab = btn.dataset.tab;
      render();
      root.scrollTop = 0;
      const main = root.querySelector('.v-main');
      if (main) main.scrollTop = 0;
      window.scrollTo(0, 0);
    });
  });

  root.querySelectorAll('[data-open-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      const key = btn.dataset.openAction;
      if (key === 'test') {
        modal = { kind: 'confirm', action: 'test' };
      } else {
        modal = { kind: 'target', action: key };
      }
      render();
    });
  });

  root.querySelectorAll('[data-close-modal]').forEach((el) => {
    el.addEventListener('click', (e) => {
      if (e.target !== el && el.classList.contains('sheet-backdrop')) return;
      if (busy) return;
      modal = null;
      if (view?.phase === 'playing') flushNoticeQueue();
      render();
    });
  });

  root.querySelectorAll('[data-pick]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy || !modal || modal.kind !== 'target') return;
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
      const payload = { type: action };
      if (targetId) payload.targetId = targetId;
      if (role) payload.role = role;
      const res = await ctx.send(payload);
      busy = false;
      if (!res.ok) ctx.toast(res.error || 'That action failed.', 'error');
      else if (ctx?.haptic) ctx.haptic(30);
      if (root) render();
    });
  }

  const hostPanelBtn = root.querySelector('[data-host-panel]');
  if (hostPanelBtn) {
    hostPanelBtn.addEventListener('click', () => {
      if (busy) return;
      modal = { kind: 'host' };
      render();
    });
  }

  root.querySelectorAll('[data-host-action]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (busy || !modal || modal.kind !== 'host') return;
      const action = btn.dataset.hostAction;
      if (action === 'endRoundAsk') {
        modal = { kind: 'hostConfirm', action: 'endRound' };
        render();
        return;
      }
      if (action === 'pause' || action === 'resume') {
        busy = true;
        const res = await ctx.host({ type: action });
        busy = false;
        if (!res.ok) ctx.toast(res.error || 'Could not change the clock.', 'error');
        modal = null;
        if (root) render();
      }
    });
  });

  const hostConfirmBtn = root.querySelector('#host-confirm-btn');
  if (hostConfirmBtn) {
    hostConfirmBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      modal = null;
      render();
      const res = await ctx.host({ type: hostConfirmBtn.dataset.hostConfirm });
      busy = false;
      if (!res.ok) ctx.toast(res.error || 'Could not end the round.', 'error');
      if (root) render();
    });
  }

  const closeElim = root.querySelector('[data-close-elim]');
  if (closeElim) {
    closeElim.addEventListener('click', () => {
      elimOverlay = false;
      tab = 'table';
      render();
    });
  }
  const elimHost = root.querySelector('[data-elim-host]');
  if (elimHost) {
    elimHost.addEventListener('click', () => {
      elimOverlay = false;
      tab = 'table';
      modal = { kind: 'host' };
      render();
    });
  }
}

function bindResult() {
  const rematch = root.querySelector('#rematch-btn');
  if (rematch) {
    rematch.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      rematch.disabled = true;
      rematch.textContent = 'Resetting…';
      const res = await ctx.host({ type: 'rematch' });
      busy = false;
      if (!res.ok) ctx.toast(res.error || 'Could not start a rematch.', 'error');
      if (root) render();
    });
  }
  const leave = root.querySelector('#res-leave-btn');
  if (leave) {
    leave.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      await ctx.leave();
      busy = false;
    });
  }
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
        <div><div class="eyebrow">THE VIRUS GAME</div><h2>Rules &amp; how to play</h2></div>
        <button class="icon-btn" data-close-rules="1" aria-label="Close rules">✕</button>
      </header>
      <div class="rules-scroll">${renderRulesHTML(roleTable)}</div>
    </div>`;
  document.body.appendChild(overlay);
  overlay.addEventListener('click', (e) => {
    if (e.target === overlay || e.target.closest('[data-close-rules]')) overlay.remove();
  });
}

export default {
  mount,
  update,
  unmount,
  closeOverlays,
  showRules,
  roleTableForClient,
};
