// Rules Race — phone UI ("Midnight Studio").
// Prep draft (4 cards → pick 1), pinned secret PERSONAL RULE card, compact
// public GROUP RULE strip, one hero (roll / ticket escape / office choice /
// waiting), calm waiting state, and the final ranking with all rules revealed.
import {
  renderRulesHTML, categoryMeta, faceLabel, faceShort, dieFaceHTML, eventTicker, RACER_ICON, ICONS, tvSlides,
} from './content.js';
import { buildPersonalRule, buildGroupRule, PERSONAL_RULE_ACTIONS, personalRuleActionLabel } from './rules.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { stageSteps } from '/js/shared/reveal.js';
import { tipBtn, initTooltips } from '/js/shared/tooltip.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let busy = false;
let selectedRuleId = null;
let ruleVeiled = false;
let buildState = defaultBuildState();
let officeBuild = defaultGroupBuildState();
let lastStepKey = '';
let lastDrawnCount = 0;
let tickTimer = null;
let rulesOverlayEl = null;
let rulesPrevFocus = null;
let rulesKeyHandler = null;

let alertQueue = [];
let alertActive = false;
let alertEl = null;
let alertTimer = null;
let alertPrevFocus = null;
const ALERT_MS = 2600;
const OWN_ALERT_MS = 3200;

const STAGES = ['Draw', 'Draft', 'Race', 'Verdict'];
const TOKEN_COLORS = ['spot', 'sky', 'mint', 'lime', 'flame'];

// ---------------------------------------------------------------------------
// Lifecycle
// ---------------------------------------------------------------------------

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('rr-player');
  initTooltips();
  resetState();
  tickTimer = setInterval(tick, 200);
}

function resetState() {
  payload = null;
  view = null;
  busy = false;
  selectedRuleId = null;
  ruleVeiled = false;
  buildState = defaultBuildState();
  officeBuild = defaultGroupBuildState();
  lastStepKey = '';
  lastDrawnCount = 0;
  lastEventId = 0;
  lastNoticeId = 0;
  eventsInit = false;
  noticesInit = false;
  alertQueue = [];
  alertActive = false;
  clearAlert();
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  clearAlert();
  alertQueue = [];
  alertActive = false;
  closeRulesOverlay();
  closeOverlays();
  root = null;
  ctx = null;
  payload = null;
  view = null;
}

function closeOverlays() {
  closeRulesOverlay();
  clearAlert();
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

function soundBtnHTML() {
  const muted = !!ctx?.sound?.muted;
  return `<button type="button" class="rr-icon-btn snd-btn" data-sound-toggle aria-pressed="${muted ? 'true' : 'false'}" aria-label="${muted ? 'Unmute sound' : 'Mute sound'}">${muted ? '🔇' : '🔊'}</button>`;
}

function rulesBtnHTML() {
  return `<button type="button" class="rr-icon-btn" data-rr-rules="1" aria-label="How to play" title="How to play">?</button>`;
}

// ---------------------------------------------------------------------------
// State updates
// ---------------------------------------------------------------------------

let lastEventId = 0;
let lastNoticeId = 0;
let lastResolvingBeatKey = '';
let eventsInit = false;
let noticesInit = false;

function update(p, skewMs) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(skewMs) ? skewMs : (p.serverNow || Date.now()) - Date.now();
  view = p.view;
  if (!view) return;

  if (view.phase === 'dealing') {
    if (view.drawn && view.drawnCount >= view.totalPlayers && lastDrawnCount < view.totalPlayers) {
      sfx('playAllDrawn');
    }
    lastDrawnCount = view.drawnCount || 0;
    const key = 'dealing';
    if (key !== lastStepKey) {
      lastStepKey = key;
      busy = false;
      selectedRuleId = null;
      if (view.drawnCount >= view.totalPlayers) sfx('playAllDrawn');
      else sfx('playDraw');
    }
    render();
    return;
  }

  if (view.phase === 'ended') {
    const key = 'ended';
    if (key !== lastStepKey) {
      lastStepKey = key;
      busy = false;
      selectedRuleId = null;
      eventsInit = true;
      lastEventId = (view.events || []).reduce((m, e) => Math.max(m, e.id), 0);
      noticesInit = true;
      lastNoticeId = (view.notices || []).reduce((m, n) => Math.max(m, n.id), 0);
      clearAlert();
      alertQueue = [];
      alertActive = false;
      sfx('playWin');
      vibe([40, 60, 40, 60, 80]);
    }
    render();
    return;
  }

  // playing (prep / change / resolving / turn / office)
  const stepKey =
    view.step === 'prep'
      ? 'prep'
      : view.step === 'change'
        ? `change:${view.changeAfterRound ?? view.raceRound}`
        : view.step === 'resolving'
          ? `resolving:${view.resolving?.id ?? view.round}`
          : `${view.round}:${view.step}`;
  if (stepKey !== lastStepKey) {
    const prev = lastStepKey;
    lastStepKey = stepKey;
    busy = false;
    selectedRuleId = null;
    buildState = defaultBuildState();
    officeBuild = defaultGroupBuildState();
    if (view.step === 'prep' || view.step === 'change') {
      sfx('playRound');
      vibe([25, 35, 25]);
    } else if (view.step === 'turn' && view.you?.isYourTurn) {
      sfx('playAlert');
      vibe([30, 40, 30]);
    } else if (view.step === 'office' && view.you?.canChooseOffice) {
      sfx('playSelect');
      vibe(20);
    } else if (prev && prev !== 'prep' && prev !== 'change') {
      if (view.step === 'turn') sfx('playTap');
    }
  }

  // Haptic + audio pulse when your personal rule fires on a sequential resolving beat.
  const resBeat = view.step === 'resolving' ? view.resolving : null;
  const beatKey = resBeat ? `${resBeat.id}:${resBeat.beatSeq}` : '';
  if (resBeat && beatKey !== lastResolvingBeatKey) {
    lastResolvingBeatKey = beatKey;
    if (resBeat.isYourRule) {
      sfx(resBeat.overriddenByGroup ? 'playGavel' : 'playElimination');
      vibe([35, 45, 35]);
    } else if (resBeat.hitsYou && resBeat.kind !== 'roll') {
      sfx(resBeat.deltaTone === 'crimson' ? 'playSabotage' : 'playSelect');
      vibe(20);
    }
  } else if (!resBeat) {
    lastResolvingBeatKey = '';
  }

  if (!eventsInit) {
    eventsInit = true;
    lastEventId = (view.events || []).reduce((m, e) => Math.max(m, e.id), 0);
  }
  if (!noticesInit) {
    noticesInit = true;
    lastNoticeId = (view.notices || []).reduce((m, n) => Math.max(m, n.id), 0);
  }

  // Fresh private notices → own personal rule fired (skip blocking modal during
  // live sequential resolving because the pinned secret rule + resolving hero already show it).
  for (const n of view.notices || []) {
    if (n.id <= lastNoticeId) continue;
    lastNoticeId = Math.max(lastNoticeId, n.id);
    if (n.type === 'rule_fired' && view.step !== 'resolving') {
      queueAlert(
        {
          kicker: 'YOUR PERSONAL RULE FIRED',
          title: 'RULE FIRED',
          text: n.text || view.you?.personalRule?.text || '',
          sub: 'This trigger came from your secret personal rule.',
          tone: 'rule',
          dramatic: true,
        },
        OWN_ALERT_MS,
        { dramatic: true },
      );
    }
  }

  // Fresh public events → calm alerts for group changes / finishes / rule change windows.
  for (const ev of view.events || []) {
    if (ev.id <= lastEventId) continue;
    lastEventId = Math.max(lastEventId, ev.id);
    if (ev.type === 'group_rule_changed') {
      queueAlert({
        kicker: 'NEW GROUP RULE',
        title: 'Group rule changed',
        text: ev.ruleText,
        sub: `Set by ${ev.byName} — applies to everyone from the next roll.`,
        tone: 'group',
      });
    } else if (ev.type === 'player_finished') {
      if (ev.playerId === view.you?.id) {
        queueAlert({
          kicker: 'FINISH LINE',
          title: `You finished in place ${ev.place}!`,
          sub: 'Your token is done — watch the rest of the race.',
          tone: 'mint',
        });
      } else {
        queueAlert({
          kicker: 'FINISH LINE',
          title: `${ev.playerName} finished`,
          sub: `Place ${ev.place}`,
          tone: 'calm',
        });
      }
    } else if (ev.type === 'rule_change_opened' && !view.you?.finished) {
      queueAlert(
        {
          kicker: 'RULE CHANGE WINDOW',
          title: `Round ${ev.afterRound} complete — swap your rule?`,
          text: 'Pick one of 4 fresh cards, build your own, or keep your current rule.',
          sub: 'Only you see your choice. Turn order stays the same.',
          tone: 'group',
        },
        2600,
      );
    } else if (ev.type === 'turn_skipped' && ev.playerId === view.you?.id) {
      queueAlert({
        kicker: 'TURN SKIPPED',
        title: 'Your turn was skipped',
        sub: ev.turnsLeft > 0 ? `${ev.turnsLeft} more skipped turn${ev.turnsLeft === 1 ? '' : 's'}.` : 'You will roll again next round.',
        tone: 'calm',
      });
    }
  }

  // Keep the draft / rule-change selection valid.
  if ((view.step === 'prep' || view.step === 'change') && selectedRuleId) {
    const hand = view.you?.hand || [];
    if (!hand.some((c) => c.id === selectedRuleId)) selectedRuleId = null;
  }

  pumpAlerts();
  render();
}

// ---------------------------------------------------------------------------
// Alerts (own rule fired dramatic; others calm)
// ---------------------------------------------------------------------------

function queueAlert(alert, ms = ALERT_MS, opts = {}) {
  const entry = { ...alert, ms, opts };
  if (alert.tone === 'calm') {
    // Calm alerts are non-blocking top flashes: keep only the newest one queued.
    if (alertActive && alertEl && !alertEl.classList.contains('is-dramatic') && !alertQueue.some((a) => a.dramatic || a.tone === 'group')) {
      // replace the calm alert currently on screen
      clearAlert();
      alertActive = false;
    }
    alertQueue = alertQueue.filter((a) => a.tone !== 'calm');
    entry.ms = alert.tone === 'group' ? 2600 : 1600;
    alertQueue.push(entry);
  } else if (alert.dramatic) {
    // Own personal rule fired jumps ahead of queued calm notices.
    alertQueue.unshift(entry);
  } else {
    alertQueue.push(entry);
    if (alertQueue.length > 4) alertQueue = alertQueue.slice(0, 4);
  }
  if (!alertActive) showNextAlert();
}

function pumpAlerts() {
  if (!alertActive && alertQueue.length) showNextAlert();
}

function showNextAlert() {
  const next = alertQueue.shift();
  if (!next) {
    alertActive = false;
    return;
  }
  alertActive = true;
  clearAlert();
  const dramatic = !!next.dramatic;
  alertEl = document.createElement('div');
  alertEl.className = `rr-alert-overlay ${dramatic ? 'is-dramatic' : 'is-calm'}`;
  alertEl.setAttribute('data-dismiss-alert', '1');
  if (dramatic) {
    // Own rule fired: blocking-feel card that takes focus so keyboard / AT
    // users get it and can dismiss with Enter, Space or Escape.
    alertEl.setAttribute('role', 'alertdialog');
    alertEl.setAttribute('aria-modal', 'true');
    alertEl.setAttribute('aria-label', next.kicker || 'Game alert');
    alertEl.tabIndex = -1;
  } else {
    // Other players' news: non-blocking flash anchored below the Tile HUD so
    // the secret rule & primary roll hero stay unobstructed.
    alertEl.setAttribute('role', 'status');
    alertEl.setAttribute('aria-live', 'polite');
    const hudEl = root?.querySelector('.rr-tile-hud') || root?.querySelector('.rr-head');
    const top = hudEl ? Math.round(hudEl.getBoundingClientRect().bottom + 6) : 112;
    alertEl.style.setProperty('--rr-alert-top', `${top}px`);
  }
  alertEl.innerHTML = `<div class="rr-alert-card tone-${esc(next.tone || 'spot')}">
    ${dramatic ? `<span class="rr-alert-burst" aria-hidden="true">${RACER_ICON}</span>` : ''}
    <div class="rr-alert-kicker">${esc(next.kicker || 'ALERT')}</div>
    <div class="rr-alert-title">${esc(next.title || '')}</div>
    ${next.text ? `<p class="rr-alert-text">${esc(next.text)}</p>` : ''}
    ${next.sub ? `<p class="rr-alert-sub">${esc(next.sub)}</p>` : ''}
    ${dramatic ? '<div class="rr-alert-hint">Tap to dismiss</div>' : ''}
  </div>`;
  document.body.appendChild(alertEl);
  alertEl.addEventListener('click', () => dismissAlert(), { once: true });
  if (dramatic) {
    alertPrevFocus = document.activeElement;
    alertEl.addEventListener('keydown', (e) => {
      if (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ' || e.key === 'Spacebar') {
        e.preventDefault();
        dismissAlert();
      }
    });
    try {
      alertEl.focus({ preventScroll: true });
    } catch {}
    sfx('playElimination');
    vibe([45, 60, 45, 60]);
  } else {
    sfx('playSelect');
    vibe(12);
  }
  alertTimer = setTimeout(() => {
    if (document.querySelector('.rr-rules-overlay')) {
      alertTimer = setTimeout(() => dismissAlert(), 1000);
      return;
    }
    dismissAlert();
  }, next.ms || ALERT_MS);
}

function clearAlert() {
  if (alertTimer) clearTimeout(alertTimer);
  alertTimer = null;
  if (alertEl) {
    alertEl.remove();
    alertEl = null;
  }
  alertPrevFocus = null;
}

function dismissAlert() {
  if (alertTimer) clearTimeout(alertTimer);
  alertTimer = null;
  if (alertEl) {
    alertEl.remove();
    alertEl = null;
  }
  alertActive = false;
  if (alertQueue.length) {
    showNextAlert();
    return;
  }
  const prev = alertPrevFocus;
  alertPrevFocus = null;
  if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
    try {
      prev.focus({ preventScroll: true });
    } catch {}
  }
}

// ---------------------------------------------------------------------------
// Render — common shell
// ---------------------------------------------------------------------------

function stageIndex() {
  if (view.phase === 'dealing') return 0;
  if (view.phase === 'ended') return 3;
  if (view.step === 'prep') return 1;
  return 2;
}

/**
 * Rules Race keeps two clocks apart: the host-started full ROUND and the
 * individual TURN a racer takes inside it. The server view exposes both.
 */
function roundTurnMeta(v) {
  if (!v) return { roundNumber: 1, nextRound: 1, turnNumber: 0, turnTotal: 0 };
  const step = v.step;
  let roundNumber = Number.isFinite(v.roundNumber) ? v.roundNumber : null;
  let nextRound = Number.isFinite(v.nextRound) ? v.nextRound : null;
  if (roundNumber == null) {
    if (step === 'change') roundNumber = Math.max(1, v.changeAfterRound ?? v.raceRound ?? 1);
    else if (step === 'wait') roundNumber = Math.max(1, (v.awaitingRound ?? 2) - 1);
    else if (step === 'prep') roundNumber = 1;
    else roundNumber = Math.max(1, v.raceRound || 1);
  }
  if (nextRound == null) {
    if (step === 'wait' && v.awaitingRound != null) nextRound = v.awaitingRound;
    else if (step === 'change') nextRound = roundNumber + 1;
    else nextRound = roundNumber;
  }
  const turnNumber = Number.isFinite(v.turnNumber) ? v.turnNumber : 0;
  const turnTotal = Number.isFinite(v.turnTotal) ? v.turnTotal : 0;
  return { roundNumber, nextRound, turnNumber, turnTotal };
}

function renderHead(chip, stepChip, idleClock = false) {
  const t = view.timer || {};
  const idx = stageIndex();
  return `
    <header class="rr-head">
      <h1 class="sr-only">Rules Race</h1>
      <div class="rr-head-top">
        <div class="rr-head-l">
          <span class="rr-round">${esc(chip)}</span>
          ${stepChip ? `<span class="rr-step rr-step-${esc(view.step || 'deal')}">${esc(stepChip)}</span>` : ''}
        </div>
        <div class="rr-head-r">
          ${rulesBtnHTML()}
          ${soundBtnHTML()}
          <div class="rr-clock ${t.paused ? 'paused' : ''} ${idleClock ? 'idle' : ''}">
            <div class="rr-clock-time" ${idleClock ? 'data-idle="1"' : timerAttrs(t, view.roundMs, skew)}>--:--</div>
            <div class="rr-clock-label">${idleClock ? '—' : t.paused ? 'PAUSED' : 'LEFT'}</div>
          </div>
        </div>
      </div>
      <div class="rr-steps">${stageSteps(STAGES, idx)}</div>
    </header>`;
}

function render() {
  if (!root || !view) return;
  if (view.phase === 'dealing') {
    root.innerHTML = renderDealing();
    bindDealing();
    return;
  }
  if (view.phase === 'ended') {
    root.innerHTML = renderEnded();
    bindCommon();
    return;
  }
  const scrollerBefore = root.querySelector('.rr-body');
  const keepTop = scrollerBefore ? scrollerBefore.scrollTop : 0;
  root.innerHTML = renderPlaying();
  const scrollerAfter = root.querySelector('.rr-body');
  if (scrollerAfter && keepTop > 0) scrollerAfter.scrollTop = keepTop;
  bindCommon();
  bindPlaying();
  tickCountdowns(root, skew);
}

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

function renderDealing() {
  const room = payload.room || {};
  const players = room.players || [];
  const all = view.drawnCount >= view.totalPlayers;
  const waitingOn = players.filter((p) => !p.drawn).map((p) => p.name);
  const body = !view.drawn
    ? `<button type="button" class="rr-draw-card" id="rr-draw-btn" ${busy ? 'disabled' : ''}>
        <span class="rr-draw-q" aria-hidden="true">?</span>
        <span class="rr-draw-call">Tap to draw your racer</span>
        <span class="rr-draw-note">Your racer number is your tiebreak in the rule draft</span>
      </button>`
    : `<div class="rr-draw-reveal">
        <div class="rr-draw-kicker">YOUR RACER</div>
        <div class="rr-draw-number">#${view.you?.seat ?? '?'}</div>
        <p>Tie-breaker if two rules have equal letters.</p>
      </div>`;
  return `<div class="rr-deal ${view.drawn ? 'drawn' : ''}">
    ${renderHead('DRAW', 'THE DRAW', true)}
    <div class="rr-deal-body">
      ${body}
      <div class="rr-deal-progress"><span class="pulse-dot"></span>${view.drawnCount} of ${view.totalPlayers} players have drawn</div>
      <div class="rr-deal-foot">${all ? 'ALL DRAWN — WAITING FOR THE HOST TO BEGIN' : `WAITING ON ${esc(waitingOn.join(' · ')) || '…'}`}</div>
    </div>
  </div>`;
}

function bindDealing() {
  const btn = root.querySelector('#rr-draw-btn');
  if (btn) {
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      const res = await ctx.draw();
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Could not draw. Try again.', 'error');
        render();
      } else {
        sfx('playDraw');
        vibe(20);
      }
    });
  }
}

// ---------------------------------------------------------------------------
// Personal rule card (pinned, secret)
// ---------------------------------------------------------------------------

function personalRuleCardHTML(you, isFiringNow = false) {
  const rule = you?.personalRule;
  if (!rule) {
    return `<section class="rr-my-rule is-empty" aria-label="Your secret personal rule">
      <div class="rr-my-rule-top"><span class="rr-my-kicker">YOUR SECRET RULE</span><span class="rr-secret-pill">PRIVATE</span></div>
      <p class="rr-my-empty">No personal rule yet.</p>
    </section>`;
  }
  const cm = categoryMeta(rule.category);
  const fired = Number(you.ruleFiredCount) || 0;
  const firingCls = isFiringNow ? ' is-firing' : '';
  if (ruleVeiled) {
    return `<section class="rr-my-rule is-veiled${fired ? ' has-fired' : ''}${firingCls}" aria-label="Your secret personal rule (veiled)">
      <button type="button" class="rr-my-veil-btn" data-toggle-rule-veil="1" aria-pressed="true">
        <span class="rr-my-rule-top">
          <span class="rr-my-kicker">${isFiringNow ? 'YOUR SECRET RULE · FIRING NOW' : 'YOUR SECRET RULE · VEILED'}</span>
          <span class="rr-shutter-pill">${ICONS.lock} TAP TO PEEK</span>
        </span>
        <span class="rr-my-veiled-copy">Tap to reveal your personal rule</span>
        <span class="rr-my-foot">
          ${fired ? `<span class="rr-fired-badge">FIRED ×${fired}</span>` : '<span class="rr-armed-badge">ARMED</span>'}
        </span>
      </button>
    </section>`;
  }
  return `<section class="rr-my-rule ${fired ? 'has-fired' : ''}${firingCls}" aria-label="Your secret personal rule">
    <div class="rr-my-rule-top">
      <span class="rr-my-kicker">${isFiringNow ? 'YOUR SECRET RULE · FIRING NOW' : 'YOUR SECRET RULE'}</span>
      <button type="button" class="rr-shutter-pill" data-toggle-rule-veil="1" aria-pressed="false" aria-label="Hide secret personal rule">${ICONS.lock} HIDE</button>
    </div>
    <p class="rr-my-text">${esc(rule.text)}</p>
    <div class="rr-my-foot">
      <span class="rr-cat tone-${cm.tone}">${esc(cm.label)}</span>
      <span class="rr-my-letters"><b>${rule.letters}</b> letters</span>
      ${fired ? `<span class="rr-fired-badge">FIRED ×${fired}</span>` : '<span class="rr-armed-badge">ARMED</span>'}
    </div>
  </section>`;
}

function groupStripHTML(g) {
  if (!g) {
    return `<div class="rr-group-strip is-empty"><span class="rr-group-kicker">GROUP RULE · PUBLIC</span><span class="rr-group-none">No group rule yet — offices can set one.</span></div>`;
  }
  return `<div class="rr-group-strip has-rule"><div class="rr-group-strip-top"><span class="rr-group-kicker">GROUP RULE · PUBLIC</span><span class="rr-gg-cat tone-${categoryMeta(g.category).tone}">${esc(categoryMeta(g.category).label)}</span></div><p>“${esc(g.text)}”</p></div>`;
}

// ---------------------------------------------------------------------------
// Rule builder (compose trigger + effect blocks; same grammar as the engine)
// ---------------------------------------------------------------------------

function defaultBuildState() {
  return { mode: 'card', on: 'roll', who: 'self', faces: [1], effect: { type: 'move', n: 1 } };
}

function defaultGroupBuildState() {
  return { open: false, on: 'roll', faces: [1], action: 'move', effect: { type: 'move', n: 1 } };
}

function effectChoices(kind, on, who) {
  const out = [
    { type: 'move', n: 1, label: 'Move +1' },
    { type: 'move', n: 2, label: 'Move +2' },
    { type: 'ticket', n: 1, label: 'Gain 1 ticket' },
    { type: 'ticket', n: 2, label: 'Gain 2 tickets' },
  ];
  if (kind === 'group') out.push({ type: 'ticket_others', n: 1, label: 'Everyone else +1 ticket' });
  out.push(
    { type: 'retreat', n: 1, label: 'Retreat 1' },
    { type: 'retreat', n: 2, label: 'Retreat 2' },
    { type: 'lose_tickets', n: 'all', label: 'Lose all tickets' },
    { type: 'lose_tickets', n: 1, label: 'Lose 1 ticket' },
    { type: 'skip_turn', n: 1, label: 'Miss next turn' },
  );
  if (kind === 'group') out.push({ type: 'lose_tickets_others', n: 1, label: 'Everyone else −1 ticket' });
  if (kind === 'personal' && who === 'any') out.push({ type: 'steal_ticket', n: 1, label: 'Steal 1 ticket' });
  if (on === 'prison' && (kind === 'group' || who === 'self')) {
    out.push({ type: 'ignore_prison', n: 1, label: 'Treat as 1' });
    out.push({ type: 'ignore_prison', n: 2, label: 'Treat as 2' });
  }
  return out;
}

/** Keep the builder's blocks valid for the chosen trigger; returns allowed effects + build result. */
function normalizeBuildState(st, kind) {
  const who = kind === 'group' ? 'any' : st.who === 'any' ? 'any' : 'self';
  const validOns = kind === 'group' ? ['roll', 'prison', 'escape', 'office', 'personal_rule'] : ['roll', 'prison', 'escape', 'office'];
  const on = validOns.includes(st.on) ? st.on : 'roll';
  let faces = [];
  if (on === 'roll') {
    const picked = Array.isArray(st.faces) ? st.faces.map(Number).filter((f) => [1, 2, 3].includes(f)) : [];
    faces = [...new Set(picked)].sort((a, b) => a - b);
    if (!faces.length) faces = [1];
  }
  const action = PERSONAL_RULE_ACTIONS.includes(st.action) ? st.action : 'move';
  const choices = effectChoices(kind, on, who);
  const cur = st.effect || {};
  const eff = choices.find((c) => c.type === cur.type && String(c.n) === String(cur.n)) || choices[0];
  st.who = who;
  st.on = on;
  st.faces = faces;
  st.action = action;
  st.effect = { type: eff.type, n: eff.n };
  const trigger =
    on === 'roll'
      ? { on, who, faces }
      : on === 'personal_rule'
        ? { on, who, action }
        : { on, who };
  const rule = kind === 'group' ? buildGroupRule(trigger, st.effect) : buildPersonalRule(trigger, st.effect);
  return { choices, rule };
}

function buildActionParts(st, kind) {
  normalizeBuildState(st, kind);
  const who = kind === 'group' ? 'any' : st.who;
  const trigger =
    st.on === 'roll'
      ? { on: 'roll', who, faces: [...st.faces] }
      : st.on === 'personal_rule'
        ? { on: 'personal_rule', who, action: st.action }
        : { on: st.on, who };
  return { trigger, effect: { type: st.effect.type, n: st.effect.n } };
}

function ruleModeTabsHTML() {
  const mode = buildState.mode === 'build' ? 'build' : 'card';
  return `<div class="rr-mode-tabs" role="tablist" aria-label="How to set your rule">
    <button type="button" role="tab" aria-selected="${mode === 'card'}" class="rr-mode-tab ${mode === 'card' ? 'is-active' : ''}" data-rule-mode="card">Pick a card</button>
    <button type="button" role="tab" aria-selected="${mode === 'build'}" class="rr-mode-tab ${mode === 'build' ? 'is-active' : ''}" data-rule-mode="build">Build your own</button>
  </div>`;
}

function builderPanelHTML(kind, st, prefix) {
  const norm = normalizeBuildState(st, kind);
  const isGroup = kind === 'group';
  const rule = norm.rule;
  const evs = isGroup
    ? [['roll', 'Roll'], ['prison', 'Prison'], ['escape', 'Escape'], ['office', 'Office'], ['personal_rule', 'Personal rule']]
    : [['roll', 'Roll'], ['prison', 'Prison'], ['escape', 'Escape'], ['office', 'Office']];
  const whoRow = isGroup
    ? '<span class="rr-bstatic">Anyone</span>'
    : `<button type="button" class="rr-bchip ${st.who === 'self' ? 'is-on' : ''}" data-${prefix}-who="self" aria-pressed="${st.who === 'self'}">I</button>
       <button type="button" class="rr-bchip ${st.who === 'any' ? 'is-on' : ''}" data-${prefix}-who="any" aria-pressed="${st.who === 'any'}">Anyone else</button>`;
  const effKey = `${st.effect.type}:${st.effect.n}`;
  return `<div class="rr-builder ${isGroup ? 'rr-builder-group' : ''}">
    <div class="rr-build-block">
      <div class="rr-build-k"><span>1</span> WHEN</div>
      <div class="rr-build-row">
        <span class="rr-build-lbl">${isGroup ? 'Who' : 'Trigger'}</span>
        <div class="rr-chip-row" role="group" aria-label="Who the rule watches">${whoRow}</div>
      </div>
      <div class="rr-build-row">
        <span class="rr-build-lbl">Event</span>
        <div class="rr-chip-row" role="group" aria-label="Trigger event">
          ${evs.map(([v, label]) => `<button type="button" class="rr-bchip ${st.on === v ? 'is-on' : ''}" data-${prefix}-on="${v}" aria-pressed="${st.on === v}">${label}</button>`).join('')}
        </div>
      </div>
      ${st.on === 'roll' ? `<div class="rr-build-row">
        <span class="rr-build-lbl">Faces</span>
        <div class="rr-chip-row" role="group" aria-label="Roll faces (pick one or more)">
          ${[1, 2, 3].map((f) => `<button type="button" class="rr-bchip rr-bchip-face ${st.faces.includes(f) ? 'is-on' : ''}" data-${prefix}-face="${f}" aria-pressed="${st.faces.includes(f)}" aria-label="Face ${f}">${f}</button>`).join('')}
        </div>
      </div>` : ''}
      ${isGroup && st.on === 'personal_rule' ? `<div class="rr-build-row">
        <span class="rr-build-lbl">Due to rule</span>
        <div class="rr-chip-row" role="group" aria-label="Personal rule action to counter">
          ${PERSONAL_RULE_ACTIONS.map((actKey) => `<button type="button" class="rr-bchip ${st.action === actKey ? 'is-on' : ''}" data-${prefix}-action="${actKey}" aria-pressed="${st.action === actKey}">${esc(personalRuleActionLabel(actKey))}</button>`).join('')}
        </div>
      </div>` : ''}
    </div>
    <div class="rr-build-block">
      <div class="rr-build-k"><span>2</span> THEN</div>
      <div class="rr-build-row">
        <span class="rr-build-lbl">Effect</span>
        <div class="rr-chip-row rr-build-effects" role="group" aria-label="Rule effect">
          ${norm.choices.map((c) => {
            const k = `${c.type}:${c.n}`;
            return `<button type="button" class="rr-bchip ${effKey === k ? 'is-on' : ''}" data-${prefix}-effect="${k}" aria-pressed="${effKey === k}">${esc(c.label)}</button>`;
          }).join('')}
        </div>
      </div>
    </div>
    <div class="rr-build-preview ${rule.ok ? '' : 'is-invalid'}" aria-live="polite">
      <div class="rr-build-preview-top">
        <span class="rr-build-preview-k">${isGroup ? 'GROUP RULE PREVIEW' : 'YOUR RULE PREVIEW'}</span>
        ${rule.ok ? `<span class="rr-rule-letters"><b>${rule.rule.letters}</b> letters</span>` : ''}
      </div>
      ${rule.ok
        ? `<p class="rr-build-sentence">“${esc(rule.rule.text)}”</p>
           <div class="rr-build-preview-foot">
             <span class="rr-cat tone-${categoryMeta(rule.rule.category).tone}">${esc(categoryMeta(rule.rule.category).label)}</span>
             <span>${isGroup ? 'Group rules take precedence over personal rules.' : st.who === 'any' ? 'Only triggers for other players (never you) · shorter rule = earlier turn.' : 'Only you see this · shorter rule = earlier turn.'}</span>
           </div>`
        : `<p class="rr-build-error">${esc(rule.error || 'Adjust the blocks to finish your rule.')}</p>`}
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Playing
// ---------------------------------------------------------------------------

/** Tile-position HUD: always visible above the scrolling body (tile first, then personal rule). */
function tileHudHTML(you, v) {
  const y = you || {};
  const L = Math.max(1, Number(v?.trackLength) || 0);
  const finished = !!y.finished;
  const pos = finished ? L : Math.max(0, Math.min(L, Number(y.pos) || 0));
  const pct = L ? Math.max(0, Math.min(100, (pos / L) * 100)) : 0;
  const skip = Number(y.skipTurns) || 0;
  const tickets = Number(y.tickets) || 0;
  const bits = [];
  if (finished) bits.push(`FINISHED${y.finishOrder ? ` #${y.finishOrder}` : ''}`);
  else {
    if (y.inPrison) bits.push('IN PRISON CELL');
    if (skip > 0) bits.push(`MISSES ${skip} TURN${skip === 1 ? '' : 'S'}`);
  }
  const status = bits.join(' · ');
  const tone = finished ? 'mint' : y.inPrison ? 'flame' : skip > 0 ? 'lime' : 'spot';
  const offices = Array.isArray(v?.offices) ? v.offices : [];
  const markers = offices
    .filter((t) => Number(t) > 0 && Number(t) < L)
    .map((t) => `<i class="rr-tile-marker is-office" style="left:${(Number(t) / L) * 100}%" title="Office tile ${t}"></i>`)
    .join('');
  return `<section class="rr-tile-hud tone-${tone}" aria-label="Your tile position: ${finished ? 'finished' : `tile ${pos} of ${L}`}">
    <div class="rr-tile-hud-top">
      <div class="rr-tile-hud-pos">
        <span class="rr-tile-hud-k">YOUR TILE</span>
        <span class="rr-tile-hud-num"><b>${finished ? '✓' : pos}</b><small>/ ${L}</small></span>
      </div>
      <div class="rr-tile-hud-side">
        <span class="rr-hud-chip rr-hud-tickets${y.inPrison && !finished && tickets > 0 ? ' is-ready' : ''}" aria-label="${tickets} escape ticket${tickets === 1 ? '' : 's'}">
          <span class="rr-hud-ticket-ico" aria-hidden="true">${ICONS.ticket}</span><b>${tickets}</b><small>TICKET${tickets === 1 ? '' : 'S'}</small>
        </span>
        ${status ? `<span class="rr-hud-chip rr-hud-state">${esc(status)}</span>` : ''}
      </div>
    </div>
    <div class="rr-tile-progress" role="progressbar" aria-valuemin="0" aria-valuemax="${L}" aria-valuenow="${pos}" aria-label="Track progress">
      <span class="rr-tile-progress-fill" style="width:${pct}%"></span>
      ${markers}
      <i class="rr-tile-marker is-finish" style="left:calc(100% - 4px)" title="Finish"></i>
    </div>
  </section>`;
}

function renderPlaying() {
  const you = view.you || {};
  const prep = view.step === 'prep';
  const change = view.step === 'change';
  const resolving = view.step === 'resolving';
  const meta = roundTurnMeta(view);
  const chip = `ROUND ${meta.roundNumber}`;
  const showTurn = !prep && !change && meta.turnTotal > 0;
  const stepChip = prep
    ? 'PICK RULE'
    : change
      ? you.canChangeRule
        ? 'SWAP RULE'
        : 'DECIDED'
      : resolving
        ? view.resolving?.stepTotal > 0 && view.resolving?.kind !== 'roll'
          ? `RULES ${view.resolving.stepIndex}/${view.resolving.stepTotal}`
          : 'RESOLVING'
        : showTurn
          ? `TURN ${meta.turnNumber}/${meta.turnTotal}`
          : view.step === 'office'
            ? 'BENEFIT'
            : you.isYourTurn
              ? 'YOUR ROLL'
              : 'RACE';
  const isMyRuleFiring = !!(resolving && view.resolving?.isYourRule);
  let body = '';
  if (prep) body = renderPrep();
  else if (change) {
    body = `${personalRuleCardHTML(you, false)}${renderChangeHero(you)}${groupStripHTML(view.groupRule)}`;
  } else if (resolving) {
    body = `${personalRuleCardHTML(you, isMyRuleFiring)}${renderResolvingHero(you)}${groupStripHTML(view.groupRule)}`;
  } else {
    body = `${personalRuleCardHTML(you, false)}${renderRaceHero(you)}${groupStripHTML(view.groupRule)}`;
  }
  return `<div class="rr-playing rr-step-${esc(view.step)}">
    ${renderHead(chip, stepChip, resolving)}
    ${tileHudHTML(you, view)}
    <div class="rr-body">${body}</div>
  </div>`;
}

function renderResolvingHero(you) {
  const res = view.resolving;
  if (!res) {
    return `<section class="rr-hero rr-waiting rr-resolving">
      <div class="rr-hero-kicker">RESOLVING</div>
      <h2 class="rr-hero-title">Eyes on the TV…</h2>
      <p class="rr-hero-sub">Rules are resolving before the next roller takes their turn.</p>
    </section>`;
  }
  const roll = res.roll || {};
  const isMeRoller = roll.playerId === you.id;
  const beatMs = Math.max(150, Number(res.durationMs) || 2200);
  const movedTxt =
    Number.isFinite(roll.from) && Number.isFinite(roll.to) && roll.to !== roll.from
      ? ` (Tile ${roll.from} → ${roll.to})`
      : '';
  const rollSummaryText = roll.outcome === 'ticket_escaped'
    ? `${isMeRoller ? 'You' : roll.playerName} used an escape ticket`
    : `${isMeRoller ? 'You' : `#${roll.seat ?? '?'} ${roll.playerName}`} rolled ${faceLabel(roll.face)}${movedTxt}`;
  const pinStrip = `<div class="rr-phone-roll-pin">
    <span class="rr-last-die">${dieFaceHTML(roll.face)}</span>
    <span class="rr-phone-pin-txt"><b>RECENT ROLL</b> · ${esc(rollSummaryText)}</span>
  </div>`;
  const beatBar = `<div class="rr-beat-bar" data-beat-seq="${esc(res.beatSeq)}" style="--beat-ms:${beatMs}ms"><i></i></div>`;
  const nextBadge = you.isNextRoller
    ? '<div class="rr-next-roller-pill">You roll next — waiting for rules to finish</div>'
    : '';
  const sweepHTML = res.sweep?.seats?.length
    ? `<div class="rr-seat-rail">${res.sweep.seats
        .map((s) => `<span class="rr-rail-seat is-${esc(s.status)}">#${s.seat}${s.status === 'done' ? ' ✓' : s.status === 'active' ? ' ●' : ''}</span>`)
        .join('')}</div>`
    : '';

  // Beat 0: Bold Roll Result
  if (res.kind === 'roll') {
    return `<section class="rr-hero rr-resolving rr-resolving-roll" data-beat-seq="${esc(res.beatSeq)}">
      <div class="rr-hero-kicker">${isMeRoller ? 'YOUR ROLL' : `ROLL RESULT · #${roll.seat ?? '?'} ${esc(roll.playerName || '')}`}</div>
      <div class="rr-phone-roll-big">
        <span class="rr-phone-big-die">${dieFaceHTML(roll.face)}</span>
        <div class="rr-phone-roll-meta">
          <h2 class="rr-hero-title">${esc(res.headline || `ROLLED ${faceLabel(roll.face)}`)}</h2>
          ${res.deltaLabel ? `<span class="rr-delta-pill tone-${esc(res.deltaTone || 'spot')}">${esc(res.deltaLabel)}</span>` : ''}
        </div>
      </div>
      ${res.stepTotal > 0 ? `<p class="rr-hero-sub">${res.stepTotal} rule${res.stepTotal === 1 ? '' : 's'} resolving sequentially next…</p>` : '<p class="rr-hero-sub">Next turn coming right up.</p>'}
      ${nextBadge}
      ${beatBar}
    </section>`;
  }

  // Beats 1..N: 3 contextual states (Your Rule Fired / Hits You / Watching)
  const isGroup = res.kind === 'group' || res.kind === 'meta_group';
  const stepLabel = res.stepTotal > 0 ? `STEP ${res.stepIndex} OF ${res.stepTotal}` : 'RESOLVING';
  let kicker = isGroup ? `GROUP RULE · ${stepLabel}` : `PERSONAL RULE · ${stepLabel}`;
  let title = '';
  let sub = '';
  let toneCls = isGroup ? 'is-group' : 'is-personal';

  if (res.isYourRule) {
    toneCls = res.overriddenByGroup ? 'is-override' : 'is-your-rule';
    kicker = res.overriddenByGroup ? `OVERRIDDEN BY GROUP RULE · ${stepLabel}` : `YOUR PERSONAL RULE FIRED · ${stepLabel}`;
    title = res.overriddenByGroup ? 'Group rule took precedence' : 'Your secret rule fired!';
    sub = res.overriddenByGroup
      ? 'The active group rule contradicted your rule on the same player, so the group rule applied.'
      : 'Only you see your wording above — the table only hears that your rule fired.';
  } else if (res.hitsYou) {
    toneCls = res.deltaTone === 'crimson' ? 'is-hit-bad' : 'is-hit-good';
    kicker = isGroup ? `GROUP RULE HITS YOU · ${stepLabel}` : `SECRET RULE HITS YOU · ${stepLabel}`;
    title = isGroup ? 'Group rule applies to you' : `${res.ownerName || 'A player'}’s rule hits you`;
    sub = isGroup && res.ruleText ? `“${res.ruleText}”` : 'Watch the effect below — their wording stays secret.';
  } else {
    kicker = `EYES ON THE TV · ${isGroup ? 'GROUP RULE' : 'PERSONAL RULE'} · ${stepLabel}`;
    title = isGroup ? (res.targetName ? `Group rule → #${res.targetSeat ?? '?'} ${res.targetName}` : 'Group rule firing') : (res.headline || 'Personal rule firing');
    sub = isGroup && res.ruleText
      ? `“${res.ruleText}”`
      : res.overriddenByGroup
        ? 'Group rule overrides conflicting personal rule.'
        : 'Resolving rules sequentially from #1 to last before the next roll.';
  }

  return `<section class="rr-hero rr-resolving ${toneCls}" data-beat-seq="${esc(res.beatSeq)}">
    ${pinStrip}
    <div class="rr-hero-kicker">${esc(kicker)}</div>
    <h2 class="rr-hero-title">${esc(title)}</h2>
    ${res.overriddenByGroup ? '<span class="rr-res-tag is-override">GROUP RULE OVERRIDES PERSONAL</span>' : ''}
    ${sweepHTML}
    ${res.deltaLabel ? `<div class="rr-delta-pill tone-${esc(res.deltaTone || 'spot')}">${esc(res.deltaLabel)}</div>` : ''}
    <p class="rr-hero-sub">${esc(sub)}</p>
    ${nextBadge}
    ${beatBar}
  </section>`;
}

function renderChangeHero(you) {
  const afterRound = view.changeAfterRound ?? view.raceRound ?? 1;
  const active = (view.players || []).filter((p) => !p.finished);
  const decided = active.filter((p) => p.changeDone).length;
  if (you.finished) {
    return `<section class="rr-hero rr-waiting rr-change-wait">
      <div class="rr-hero-kicker">RULE CHANGE WINDOW · AFTER ROUND ${afterRound}</div>
      <h2 class="rr-hero-title">You already finished</h2>
      <p class="rr-hero-sub">Finished racers sit out the rule-change window. Other players may swap or keep their secret rule before the host starts the next round.</p>
    </section>`;
  }
  if (!you.canChangeRule) {
    return `<section class="rr-hero rr-waiting rr-change-wait">
      <div class="rr-hero-kicker">RULE CHANGE WINDOW · AFTER ROUND ${afterRound}</div>
      <h2 class="rr-hero-title">Rule choice locked in</h2>
      <p class="rr-hero-sub">${decided} of ${active.length} racers have decided. Your rule for the next round is set — waiting for the other racers.</p>
    </section>`;
  }
  const hand = you.hand || [];
  const building = buildState.mode === 'build';
  const norm = building ? normalizeBuildState(buildState, 'personal') : null;
  const canConfirm = building ? !!norm.rule.ok : !!selectedRuleId;
  const primaryLabel = building
    ? (norm.rule.ok ? 'Swap to built rule' : 'Finish building your rule')
    : (selectedRuleId ? 'Swap to this rule' : 'Select a new card first');
  const cards = hand
    .map((c) => {
      const cm = categoryMeta(c.category);
      const sel = selectedRuleId === c.id;
      return `<button type="button" class="rr-rule-card ${sel ? 'is-selected' : ''}" data-pick-rule="${esc(c.id)}" role="radio" aria-checked="${sel ? 'true' : 'false'}" ${busy ? 'disabled' : ''}>
        <span class="rr-rule-card-top">
          <span class="rr-cat tone-${cm.tone}">${esc(cm.label)}</span>
          <span class="rr-rule-letters"><b>${c.letters}</b> letters</span>
        </span>
        <span class="rr-rule-card-text">${esc(c.text)}</span>
        <span class="rr-rule-card-pick">${sel ? '✓ Selected' : 'Tap to swap to this rule'}</span>
      </button>`;
    })
    .join('');
  return `<section class="rr-hero rr-prep rr-change">
      <div class="rr-hero-kicker">RULE CHANGE · AFTER ROUND ${afterRound} · ${decided}/${active.length} DECIDED</div>
      <h2 class="rr-hero-title">Change your personal rule?</h2>
      <p class="rr-hero-sub">Every 3 complete rounds you may swap your secret rule. Pick one of these <b>4 fresh cards</b>, <b>build your own</b> from blocks — or keep the rule shown above. <b>Turn order stays the same.</b></p>
      ${ruleModeTabsHTML()}
      ${building
        ? builderPanelHTML('personal', buildState, 'b')
        : `<div class="rr-rule-hand" role="radiogroup" aria-label="New personal rule cards">${cards}</div>`}
      <p class="rr-prep-note">Timer runs out (or host forces) → you keep your current rule.</p>
      <div class="rr-confirm-dock rr-change-dock">
        <div class="rr-change-actions">
          <button type="button" class="btn primary big block rr-confirm-btn" id="rr-change-confirm" ${canConfirm && !busy ? '' : 'disabled'}>
            ${primaryLabel}
          </button>
          <button type="button" class="btn ghost block rr-keep-btn" id="rr-keep-rule" ${busy ? 'disabled' : ''}>Keep my current rule</button>
        </div>
      </div>
    </section>`;
}

function renderPrep() {
  const you = view.you || {};
  const hand = you.hand || [];
  const picked = (view.players || []).filter((p) => p.hasPicked).length;
  const total = (view.players || []).length;
  if (!you.canPickRule) {
    return `<section class="rr-hero rr-picked">
      <div class="rr-hero-kicker">RULE LOCKED IN</div>
      <h2 class="rr-hero-title">Waiting for the other players…</h2>
      <p class="rr-hero-sub">${picked} of ${total} players have picked their secret personal rule. The race starts automatically when everyone is in.</p>
      ${personalRuleCardHTML(you)}
    </section>`;
  }
  const building = buildState.mode === 'build';
  const norm = building ? normalizeBuildState(buildState, 'personal') : null;
  const canConfirm = building ? !!norm.rule.ok : !!selectedRuleId;
  const primaryLabel = building
    ? (norm.rule.ok ? 'Build & lock in rule' : 'Finish building your rule')
    : (selectedRuleId ? 'Lock in my personal rule' : 'Select a rule card first');
  const cards = hand
    .map((c) => {
      const cm = categoryMeta(c.category);
      const sel = selectedRuleId === c.id;
      return `<button type="button" class="rr-rule-card ${sel ? 'is-selected' : ''}" data-pick-rule="${esc(c.id)}" role="radio" aria-checked="${sel ? 'true' : 'false'}" ${busy ? 'disabled' : ''}>
        <span class="rr-rule-card-top">
          <span class="rr-cat tone-${cm.tone}">${esc(cm.label)}</span>
          <span class="rr-rule-letters"><b>${c.letters}</b> letters</span>
        </span>
        <span class="rr-rule-card-text">${esc(c.text)}</span>
        ${sel ? '<span class="rr-rule-card-pick">✓ Selected</span>' : ''}
      </button>`;
    })
    .join('');
  return `<section class="rr-hero rr-prep">
      <div class="rr-hero-kicker">PREP · ${picked}/${total} PICKED</div>
      <h2 class="rr-hero-title">Choose your secret personal rule</h2>
      <p class="rr-hero-sub">Shorter rule = earlier turn. Stays secret until it fires. ${tipBtn('Pick 1 of 4 cards or build your own. Fewer letters = earlier turn order; ties go to lower racer number.', 'About personal rules')}</p>
      ${ruleModeTabsHTML()}
      ${building
        ? builderPanelHTML('personal', buildState, 'b')
        : `<div class="rr-rule-hand" role="radiogroup" aria-label="Personal rule cards">${cards}</div>`}
      <p class="rr-prep-note">If the timer runs out, your first card is picked automatically.</p>
      <div class="rr-confirm-dock">
        <button type="button" class="btn primary big block rr-confirm-btn" id="rr-confirm-rule" ${canConfirm && !busy ? '' : 'disabled'}>
          ${primaryLabel}
        </button>
      </div>
    </section>`;
}

function renderRaceHero(you) {
  const curName = view.currentPlayerName || 'the next player';
  const meta = roundTurnMeta(view);
  const turnText = meta.turnTotal > 0 ? `TURN ${meta.turnNumber}/${meta.turnTotal}` : '';
  const lastRoll = view.lastRoll;
  const lastLine = lastRoll
    ? `${lastRoll.playerName} rolled ${faceLabel(lastRoll.face)}${lastRoll.extra ? ' (bonus)' : ''}`
    : '';

  if (you.finished) {
    return `<section class="rr-hero rr-waiting rr-finished">
      <div class="rr-hero-kicker">FINISHED · PLACE ${you.finishOrder ?? '?'}</div>
      <h2 class="rr-hero-title">You reached the finish!</h2>
      <p class="rr-hero-sub">Your token is done. Watch the rest of the race — the host returns everyone once all racers finish.</p>
    </section>`;
  }

  if (you.canChooseOffice && you.officeOptions) {
    const groups = you.officeOptions.groupRules || [];
    const gb = officeBuild.open ? normalizeBuildState(officeBuild, 'group') : null;
    return `<section class="rr-hero rr-office">
      <div class="rr-hero-kicker">ROUND ${meta.roundNumber}${turnText ? ` · ${turnText}` : ''} · OFFICE TILE ${esc(you.officeOptions.tile)} · YOUR CHOICE</div>
      <h2 class="rr-hero-title">Choose one benefit</h2>
      <p class="rr-hero-sub">The die landed you on an office. Pick one:</p>
      <div class="rr-office-opts">
        <button type="button" class="rr-choice-btn" data-office="ticket" ${busy ? 'disabled' : ''}>
          <span class="rr-choice-ico rr-choice-ico-ticket" aria-hidden="true">${ICONS.ticket}</span>
          <span class="rr-choice-body"><b>Escape ticket</b><small>Gain 1 ticket to leave prison later</small></span>
        </button>
        <button type="button" class="rr-choice-btn" data-office="roll_again" ${busy ? 'disabled' : ''}>
          <span class="rr-choice-ico rr-choice-ico-again" aria-hidden="true">${ICONS.again}</span>
          <span class="rr-choice-body"><b>Roll again</b><small>Take a bonus roll — never opens another office</small></span>
        </button>
        ${
          groups.length
            ? `<div class="rr-office-groups">
                <div class="rr-office-groups-k">OR REPLACE THE GROUP RULE ${view.groupRule ? `(current: “${esc(view.groupRule.text)}”)` : '(none set yet)'}</div>
                ${groups
                  .map(
                    (g) => `<button type="button" class="rr-choice-btn rr-group-choice" data-office-group="${esc(g.id)}" ${busy ? 'disabled' : ''}>
                      <span class="rr-cat tone-${categoryMeta(g.category).tone}">${esc(categoryMeta(g.category).label)}</span>
                      <span class="rr-choice-body"><b>${esc(g.text)}</b><small>Applies to everyone from the next roll</small></span>
                    </button>`,
                  )
                  .join('')}
              </div>`
            : ''
        }
        <button type="button" class="rr-choice-btn rr-build-toggle ${officeBuild.open ? 'is-open' : ''}" data-office-build-toggle aria-expanded="${officeBuild.open}" ${busy ? 'disabled' : ''}>
          <span class="rr-choice-ico rr-choice-ico-build" aria-hidden="true">${ICONS.die}</span>
          <span class="rr-choice-body"><b>Build your own group rule</b><small>Compose it from blocks — applies to everyone from the next roll</small></span>
        </button>
        ${
          officeBuild.open
            ? `<div class="rr-office-builder">
                ${builderPanelHTML('group', officeBuild, 'gb')}
                <div class="rr-build-actions">
                  <button type="button" class="btn primary big block rr-confirm-btn" id="rr-build-group-confirm" ${gb.rule.ok && !busy ? '' : 'disabled'}>
                    ${gb.rule.ok ? 'Set this group rule' : 'Finish building your rule'}
                  </button>
                  <button type="button" class="btn ghost block rr-keep-btn" data-office-build-cancel ${busy ? 'disabled' : ''}>Back to office options</button>
                </div>
              </div>`
            : ''
        }
      </div>
      <p class="rr-prep-note">Timer runs out → you automatically take an escape ticket.</p>
    </section>`;
  }

  if (you.isYourTurn) {
    const prison = !!you.inPrison;
    const ticketEscape = prison && !!you.canEscape;
    return `<section class="rr-hero rr-turn ${prison ? 'in-prison' : ''}">
      <div class="rr-hero-kicker">YOUR TURN${turnText ? ` · ${turnText}` : ''} · TILE ${you.pos} / ${view.trackLength}${prison ? ' · IN PRISON CELL' : ''}</div>
      <h2 class="rr-hero-title">${ticketEscape ? 'Use a ticket to escape' : prison ? 'Get out of prison' : 'Roll the die'}</h2>
      <p class="rr-hero-sub">${
        ticketEscape
          ? `You are in the prison cell (tile ${you.pos} saved). You hold <b>${you.tickets} escape ticket${you.tickets === 1 ? '' : 's'}</b> — spend one to walk out and roll immediately. Or roll for <b>ESCAPE PRISON</b>.`
          : prison
            ? 'Numbers do nothing in prison. Roll for <b>ESCAPE PRISON</b> — or spend a ticket to walk out and roll immediately.'
            : 'The die has 1 · 1 · 2 · 3 · PRISON · ESCAPE PRISON. Your personal rule can fire on the roll.'
      }</p>
      <div class="rr-turn-actions">
        ${
          ticketEscape
            ? `<button type="button" class="btn primary big block rr-escape-btn rr-escape-primary" id="rr-escape-btn" ${busy ? 'disabled' : ''}>
                <span class="rr-esc-ico" aria-hidden="true">${ICONS.ticket}</span>
                <span>USE TICKET &amp; ROLL</span>
                <span class="rr-esc-count">${you.tickets} held</span>
              </button>
              <button type="button" class="btn ghost block rr-roll-btn rr-roll-secondary" id="rr-roll-btn" ${busy ? 'disabled' : ''}>
                <span class="rr-roll-ico" aria-hidden="true">${ICONS.die}</span>
                <span>ROLL TO ESCAPE INSTEAD</span>
              </button>`
            : `<button type="button" class="btn primary big block rr-roll-btn" id="rr-roll-btn" ${busy ? 'disabled' : ''}>
                <span class="rr-roll-ico" aria-hidden="true">${ICONS.die}</span>
                <span>${prison ? 'ROLL TO ESCAPE' : 'ROLL THE DIE'}</span>
              </button>`
        }
      </div>
      <p class="rr-prep-note">${prison && !you.canEscape ? 'No escape tickets — only the ESCAPE PRISON face frees you.' : ticketEscape ? 'Spending a ticket walks you out of prison, then you roll the die immediately.' : 'If the clock runs out, the die rolls automatically.'}</p>
    </section>`;
  }

  // Not your turn
  const pendingOther = you.pendingOffice;
  const cur = (view.players || []).find((p) => p.id === view.currentPlayerId);
  const waitingTitle = pendingOther
    ? `Waiting for ${pendingOther.playerName}…`
    : `Waiting for ${curName} to roll…`;
  const roundTurnLine = meta.turnTotal > 0 ? `Turn ${meta.turnNumber} of ${meta.turnTotal} in Round ${meta.roundNumber}. ` : `Round ${meta.roundNumber}. `;
  const waitingSub = pendingOther
    ? `${roundTurnLine}${pendingOther.playerName} landed on office tile ${pendingOther.tile} and is choosing a benefit.`
    : cur
      ? `${roundTurnLine}${cur.name} is at tile ${cur.pos}/${view.trackLength}${cur.inPrison ? ' and is in the prison cell' : ''}.`
      : `Round ${meta.roundNumber} is in progress.`;
  return `<section class="rr-hero rr-waiting">
    <div class="rr-hero-kicker">${pendingOther ? 'OFFICE CHOICE' : 'NOT YOUR TURN'}${turnText ? ` · ${turnText}` : ''}</div>
    <h2 class="rr-hero-title">${esc(waitingTitle)}</h2>
    <p class="rr-hero-sub">${esc(waitingSub)}</p>
    ${lastRoll ? `<div class="rr-last-roll-line"><span class="rr-last-die">${dieFaceHTML(lastRoll.face)}</span><span>${esc(lastLine)}</span></div>` : ''}
  </section>`;
}

// ---------------------------------------------------------------------------
// Ended
// ---------------------------------------------------------------------------

function ordinal(n) {
  const v = Number(n);
  if (!Number.isFinite(v)) return '—';
  const s = ['th', 'st', 'nd', 'rd'];
  const mod = v % 100;
  return v + (s[(mod - 20) % 10] || s[mod] || s[0]);
}

function renderEnded() {
  const res = view.result;
  const youId = view.you?.id;
  if (!res) return `<div class="rr-ending">${renderHead('VERDICT', '', true)}<p class="muted">Game over.</p></div>`;
  const players = (res.players || []).slice().sort((a, b) => a.rank - b.rank);
  const mine = players.find((p) => p.id === youId);
  const winner = players[0];
  const myPts = mine?.points ?? 0;
  const verdict = mine
    ? mine.rank === 1
      ? `Champion! You won Rules Race and earned <b>${myPts} point${Math.abs(myPts) === 1 ? '' : 's'}</b>.`
      : `You finished <b>${ordinal(mine.rank)}</b> and earned <b>${myPts} point${Math.abs(myPts) === 1 ? '' : 's'}</b>.`
    : '';
  const rows = players
    .map((p) => {
      const tone = TOKEN_COLORS[((p.seat || p.rank) - 1) % TOKEN_COLORS.length];
      const isYou = p.id === youId;
      const status = p.finished ? `Finished ${ordinal(p.finishOrder)}` : `Tile ${p.pos}/${res.trackLength}`;
      return `<div class="rr-res-row ${p.rank === 1 ? 'is-winner' : ''} ${isYou ? 'is-you' : ''}" style="--tc:var(--${tone})">
        <span class="rr-res-rank">${p.rank}</span>
        <span class="rr-res-cameo rr-tok-${tone}">${RACER_ICON}</span>
        <div class="rr-res-who">
          <b>${esc(p.name)}${isYou ? ' <em>you</em>' : ''}</b>
          <span class="rr-res-sub">${esc(status)} · #${esc(p.seat)} · fired ${esc(p.ruleFiredCount || 0)}×</span>
          <span class="rr-res-rule"><b>Rule (${p.letters} letters):</b> “${esc(p.ruleText || '—')}”</span>
        </div>
        <span class="rr-res-pts ${p.points < 0 ? 'neg' : p.points > 0 ? 'pos' : ''}"><b>${p.points > 0 ? '+' : ''}${p.points}</b><small>PTS</small></span>
      </div>`;
    })
    .join('');
  const g = res.groupRule;
  return `<div class="rr-ending">
    ${renderHead('VERDICT', 'RACE OVER', true)}
    <div class="rr-end-body">
      <div class="rr-result-banner ${mine?.rank === 1 ? 'win' : ''}">
        <div class="rr-result-kicker">GAME OVER · ${esc(res.roundsPlayed ?? '—')} ROUND${(res.roundsPlayed ?? 1) === 1 ? '' : 'S'} · ${esc(res.turns ?? res.round)} TURNS · ${esc(res.trackLength)} TILES</div>
        <h1>${esc((winner?.name || 'WINNER').toUpperCase())} WINS</h1>
        <p>${esc(res.subline || '')}</p>
      </div>
      <div class="rr-result-you">${verdict}</div>
      <section class="card rr-result-card">
        <div class="rr-card-head"><h3>FINAL RANKING</h3><span class="muted small">all rules revealed</span></div>
        <div class="rr-result-list">${rows}</div>
      </section>
      <section class="card rr-end-group">
        <div class="rr-card-head"><h3>GROUP RULE</h3><span class="muted small">${g ? 'public' : 'none set'}</span></div>
        ${g ? `<p class="rr-end-group-text">“${esc(g.text)}”</p>` : '<p class="muted">No one set a group rule this race.</p>'}
      </section>
      <p class="rr-end-foot">Waiting for the host to return everyone to the session lobby…</p>
    </div>
  </div>`;
}

// ---------------------------------------------------------------------------
// Bindings
// ---------------------------------------------------------------------------

function bindCommon() {
  root.querySelectorAll('[data-rr-rules]').forEach((btn) => {
    btn.addEventListener('click', () => {
      sfx('playTap');
      showRules();
    });
  });
}

function bindPlaying() {
  bindCommon();
  root.querySelectorAll('[data-toggle-rule-veil]').forEach((btn) => {
    btn.addEventListener('click', () => {
      ruleVeiled = !ruleVeiled;
      sfx('playTap');
      vibe(8);
      render();
    });
  });
  if (view.step === 'prep' || view.step === 'change') {
    const isChange = view.step === 'change';
    root.querySelectorAll('[data-rule-mode]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (busy) return;
        const mode = btn.dataset.ruleMode === 'build' ? 'build' : 'card';
        if (buildState.mode === mode) return;
        buildState.mode = mode;
        normalizeBuildState(buildState, 'personal');
        sfx('playTap');
        vibe(8);
        render();
      });
    });
    root.querySelectorAll('[data-pick-rule]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (busy) return;
        const id = btn.dataset.pickRule;
        selectedRuleId = selectedRuleId === id ? null : id;
        sfx('playSelect');
        vibe(8);
        render();
      });
    });
    // Rule-builder block controls
    root.querySelectorAll('[data-b-who]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (busy) return;
        buildState.who = btn.dataset.bWho === 'any' ? 'any' : 'self';
        normalizeBuildState(buildState, 'personal');
        sfx('playTap');
        render();
      });
    });
    root.querySelectorAll('[data-b-on]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (busy) return;
        buildState.on = btn.dataset.bOn;
        normalizeBuildState(buildState, 'personal');
        sfx('playTap');
        render();
      });
    });
    root.querySelectorAll('[data-b-face]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (busy) return;
        const f = Number(btn.dataset.bFace);
        const has = buildState.faces.includes(f);
        if (has && buildState.faces.length === 1) return;
        buildState.faces = has ? buildState.faces.filter((x) => x !== f) : [...buildState.faces, f];
        normalizeBuildState(buildState, 'personal');
        sfx('playTap');
        render();
      });
    });
    root.querySelectorAll('[data-b-effect]').forEach((btn) => {
      btn.addEventListener('click', () => {
        if (busy) return;
        const [type, nRaw] = String(btn.dataset.bEffect || '').split(':');
        buildState.effect = { type, n: nRaw === 'all' ? 'all' : Number(nRaw) || 1 };
        normalizeBuildState(buildState, 'personal');
        sfx('playTap');
        render();
      });
    });
    const confirm = root.querySelector(isChange ? '#rr-change-confirm' : '#rr-confirm-rule');
    if (confirm) {
      confirm.addEventListener('click', async () => {
        if (busy) return;
        const building = buildState.mode === 'build';
        let action = null;
        if (building) {
          const norm = normalizeBuildState(buildState, 'personal');
          if (!norm.rule.ok) return;
          const parts = buildActionParts(buildState, 'personal');
          action = { type: 'build_personal_rule', trigger: parts.trigger, effect: parts.effect };
        } else {
          if (!selectedRuleId) return;
          action = isChange
            ? { type: 'change_personal_rule', ruleId: selectedRuleId }
            : { type: 'choose_personal_rule', ruleId: selectedRuleId };
        }
        busy = true;
        render();
        const res = await ctx.send(action);
        busy = false;
        if (!res?.ok) {
          ctx?.toast?.(res?.error || (isChange ? 'Could not change that rule.' : 'Could not lock in that rule.'), 'error');
          sfx('playLose');
        } else {
          sfx('playLock');
          vibe([25, 35]);
        }
        render();
      });
    }
    const keep = root.querySelector('#rr-keep-rule');
    if (keep) {
      keep.addEventListener('click', async () => {
        if (busy) return;
        busy = true;
        render();
        const res = await ctx.send({ type: 'keep_personal_rule' });
        busy = false;
        if (!res?.ok) {
          ctx?.toast?.(res?.error || 'Could not keep your rule.', 'error');
          sfx('playLose');
        } else {
          sfx('playTap');
          vibe(12);
        }
        render();
      });
    }
    return;
  }
  if (view.step === 'resolving') return;

  const rollBtn = root.querySelector('#rr-roll-btn');
  if (rollBtn) {
    rollBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      const res = await ctx.send({ type: 'roll' });
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'The roll did not go through.', 'error');
        sfx('playLose');
      } else {
        sfx('playDiceRoll');
        vibe(20);
      }
      render();
    });
  }
  const escBtn = root.querySelector('#rr-escape-btn');
  if (escBtn) {
    escBtn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      const res = await ctx.send({ type: 'escape' });
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Could not spend the ticket.', 'error');
        sfx('playLose');
      } else {
        sfx('playCheckpoint');
        vibe(20);
      }
      render();
    });
  }
  root.querySelectorAll('[data-office]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      const res = await ctx.send({ type: 'office_choice', choice: btn.dataset.office });
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Could not take that benefit.', 'error');
        sfx('playLose');
      } else {
        sfx('playLock');
        vibe(18);
      }
      render();
    });
  });
  root.querySelectorAll('[data-office-group]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (busy) return;
      busy = true;
      render();
      const res = await ctx.send({ type: 'office_choice', choice: 'group_rule', ruleId: btn.dataset.officeGroup });
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Could not change the group rule.', 'error');
        sfx('playLose');
      } else {
        sfx('playGavel');
        vibe(22);
      }
      render();
    });
  });
  root.querySelectorAll('[data-office-build-toggle]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      officeBuild.open = !officeBuild.open;
      if (officeBuild.open) normalizeBuildState(officeBuild, 'group');
      sfx('playTap');
      vibe(8);
      render();
      // Bring the freshly opened builder panel (and its confirm button) into view.
      if (officeBuild.open) {
        const scroller = root.querySelector('.rr-body');
        if (scroller) scroller.scrollTop = scroller.scrollHeight;
      }
    });
  });
  root.querySelectorAll('[data-office-build-cancel]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      officeBuild.open = false;
      sfx('playTap');
      render();
    });
  });
  root.querySelectorAll('[data-gb-on]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      officeBuild.on = btn.dataset.gbOn;
      normalizeBuildState(officeBuild, 'group');
      sfx('playTap');
      render();
    });
  });
  root.querySelectorAll('[data-gb-action]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      officeBuild.action = btn.dataset.gbAction;
      normalizeBuildState(officeBuild, 'group');
      sfx('playTap');
      render();
    });
  });
  root.querySelectorAll('[data-gb-face]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      const f = Number(btn.dataset.gbFace);
      const has = officeBuild.faces.includes(f);
      if (has && officeBuild.faces.length === 1) return;
      officeBuild.faces = has ? officeBuild.faces.filter((x) => x !== f) : [...officeBuild.faces, f];
      normalizeBuildState(officeBuild, 'group');
      sfx('playTap');
      render();
    });
  });
  root.querySelectorAll('[data-gb-effect]').forEach((btn) => {
    btn.addEventListener('click', () => {
      if (busy) return;
      const [type, nRaw] = String(btn.dataset.gbEffect || '').split(':');
      officeBuild.effect = { type, n: nRaw === 'all' ? 'all' : Number(nRaw) || 1 };
      normalizeBuildState(officeBuild, 'group');
      sfx('playTap');
      render();
    });
  });
  const gbConfirm = root.querySelector('#rr-build-group-confirm');
  if (gbConfirm) {
    gbConfirm.addEventListener('click', async () => {
      if (busy) return;
      const norm = normalizeBuildState(officeBuild, 'group');
      if (!norm.rule.ok) return;
      const parts = buildActionParts(officeBuild, 'group');
      busy = true;
      render();
      const res = await ctx.send({ type: 'office_choice', choice: 'group_rule', trigger: parts.trigger, effect: parts.effect });
      busy = false;
      if (!res?.ok) {
        ctx?.toast?.(res?.error || 'Could not set that group rule.', 'error');
        sfx('playLose');
      } else {
        officeBuild.open = false;
        sfx('playCheckpoint');
        vibe(22);
      }
      render();
    });
  }
}

// ---------------------------------------------------------------------------
// Rules overlay + briefing export
// ---------------------------------------------------------------------------

function showRules() {
  closeRulesOverlay();
  rulesPrevFocus = document.activeElement;
  rulesOverlayEl = document.createElement('div');
  rulesOverlayEl.className = 'rr-rules-overlay';
  rulesOverlayEl.innerHTML = `
    <div class="rr-rules-panel" role="dialog" aria-modal="true" aria-label="Rules Race rules">
      <header class="rr-rules-head">
        <div><div class="eyebrow">RULES RACE</div><h2>Rules &amp; how to play</h2></div>
        <button type="button" class="rr-icon-btn" data-close-rr-rules="1" aria-label="Close rules">✕</button>
      </header>
      <div class="rr-rules-scroll">${renderRulesHTML()}</div>
    </div>`;
  document.body.appendChild(rulesOverlayEl);
  rulesOverlayEl.addEventListener('click', (e) => {
    if (e.target === rulesOverlayEl || e.target.closest('[data-close-rr-rules]')) closeRulesOverlay();
  });
  // Esc closes; Tab stays inside the sheet (close button + section summaries).
  rulesKeyHandler = (e) => {
    if (!rulesOverlayEl) return;
    if (e.key === 'Escape') {
      e.preventDefault();
      closeRulesOverlay();
      return;
    }
    if (e.key !== 'Tab') return;
    const items = [...rulesOverlayEl.querySelectorAll('button, summary, [href], [tabindex]:not([tabindex="-1"])')].filter(
      (el) => !el.disabled && el.offsetParent !== null,
    );
    if (!items.length) return;
    const first = items[0];
    const last = items[items.length - 1];
    const active = document.activeElement;
    if (e.shiftKey && (active === first || !rulesOverlayEl.contains(active))) {
      e.preventDefault();
      last.focus();
    } else if (!e.shiftKey && (active === last || !rulesOverlayEl.contains(active))) {
      e.preventDefault();
      first.focus();
    }
  };
  document.addEventListener('keydown', rulesKeyHandler, true);
  const closeBtn = rulesOverlayEl.querySelector('[data-close-rr-rules]');
  if (closeBtn) {
    try {
      closeBtn.focus({ preventScroll: true });
    } catch {}
  }
}

function closeRulesOverlay() {
  if (rulesKeyHandler) {
    document.removeEventListener('keydown', rulesKeyHandler, true);
    rulesKeyHandler = null;
  }
  if (rulesOverlayEl) {
    rulesOverlayEl.remove();
    rulesOverlayEl = null;
  }
  document.querySelectorAll('.rr-rules-overlay').forEach((el) => el.remove());
  const prev = rulesPrevFocus;
  rulesPrevFocus = null;
  if (prev && typeof prev.focus === 'function' && document.contains(prev)) {
    try {
      prev.focus({ preventScroll: true });
    } catch {}
  }
}

// Full rules HTML for the phone pre-game briefing screen.
export function briefingHTML() {
  return renderRulesHTML();
}

export function waitingSlides() {
  return tvSlides();
}

export default {
  mount,
  update,
  unmount,
  closeOverlays,
  showRules,
};
