// Rules Race — phone UI ("Midnight Studio").
// Prep draft (4 cards → pick 1), pinned secret PERSONAL RULE card, compact
// public GROUP RULE strip, one hero (roll / ticket escape / office choice /
// waiting), calm waiting state, and the final ranking with all rules revealed.
import {
  renderRulesHTML, categoryMeta, faceLabel, faceShort, dieFaceHTML, eventTicker, RACER_ICON, ICONS, tvSlides,
} from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { stageSteps } from '/js/shared/reveal.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;

let busy = false;
let selectedRuleId = null;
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
  resetState();
  tickTimer = setInterval(tick, 200);
}

function resetState() {
  payload = null;
  view = null;
  busy = false;
  selectedRuleId = null;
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

  // playing (prep / turn / office)
  const stepKey = view.step === 'prep' ? 'prep' : `${view.round}:${view.step}`;
  if (stepKey !== lastStepKey) {
    const prev = lastStepKey;
    lastStepKey = stepKey;
    busy = false;
    selectedRuleId = null;
    if (view.step === 'prep') {
      sfx('playRound');
      vibe([25, 35, 25]);
    } else if (view.step === 'turn' && view.you?.isYourTurn) {
      sfx('playAlert');
      vibe([30, 40, 30]);
    } else if (view.step === 'office' && view.you?.canChooseOffice) {
      sfx('playSelect');
      vibe(20);
    } else if (prev && prev !== 'prep') {
      // calm turn-handover cue
      if (view.step === 'turn') sfx('playTap');
    }
  }

  if (!eventsInit) {
    eventsInit = true;
    lastEventId = (view.events || []).reduce((m, e) => Math.max(m, e.id), 0);
  }
  if (!noticesInit) {
    noticesInit = true;
    lastNoticeId = (view.notices || []).reduce((m, n) => Math.max(m, n.id), 0);
  }

  // Fresh private notices → own personal rule fired (dramatic self card).
  for (const n of view.notices || []) {
    if (n.id <= lastNoticeId) continue;
    lastNoticeId = Math.max(lastNoticeId, n.id);
    if (n.type === 'rule_fired') {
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

  // Fresh public events → calm alerts for others / group changes / finishes.
  for (const ev of view.events || []) {
    if (ev.id <= lastEventId) continue;
    lastEventId = Math.max(lastEventId, ev.id);
    if (ev.type === 'rule_fired' && ev.kind === 'personal') {
      if (ev.ownerId !== view.you?.id) {
        queueAlert({
          kicker: 'PERSONAL RULE',
          title: `${ev.ownerName}'s rule fired`,
          sub: 'The rule stays secret — only the firing is announced.',
          tone: 'calm',
        });
      }
    } else if (ev.type === 'group_rule_changed') {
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
    }
  }

  // Keep the draft selection valid.
  if (view.step === 'prep' && selectedRuleId) {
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
    // Other players' news: non-blocking flash that sits just under the pinned
    // secret-rule card (over the group-rule strip area) so the rule text stays
    // readable and the turn controls never move.
    alertEl.setAttribute('role', 'status');
    alertEl.setAttribute('aria-live', 'polite');
    const ruleEl = root?.querySelector('.rr-my-rule');
    let top = 230;
    if (ruleEl) {
      const rb = ruleEl.getBoundingClientRect();
      if (rb.height > 0) top = Math.round(rb.bottom + 6);
    } else {
      const head = root?.querySelector('.rr-head');
      top = head ? Math.round(head.getBoundingClientRect().bottom + 5) : 96;
    }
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
  root.innerHTML = renderPlaying();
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
        <p>Keep this number in mind — if two personal rules have the same letter count, the lower racer number goes first.</p>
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

function personalRuleCardHTML(you) {
  const rule = you?.personalRule;
  if (!rule) {
    return `<section class="rr-my-rule is-empty" aria-label="Your secret personal rule">
      <div class="rr-my-rule-top"><span class="rr-my-kicker">YOUR SECRET RULE</span><span class="rr-secret-pill">PRIVATE</span></div>
      <p class="rr-my-empty">No personal rule yet.</p>
    </section>`;
  }
  const cm = categoryMeta(rule.category);
  const fired = Number(you.ruleFiredCount) || 0;
  return `<section class="rr-my-rule ${fired ? 'has-fired' : ''}" aria-label="Your secret personal rule">
    <div class="rr-my-rule-top">
      <span class="rr-my-kicker">YOUR SECRET RULE</span>
      <span class="rr-secret-pill">${ICONS.lock} ONLY YOU SEE THIS</span>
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
// Playing
// ---------------------------------------------------------------------------

function renderPlaying() {
  const you = view.you || {};
  const prep = view.step === 'prep';
  const chip = prep ? 'DRAFT' : view.step === 'office' ? 'OFFICE' : `TURN ${view.round}`;
  const stepChip = prep ? 'PICK RULE' : view.step === 'office' ? 'BENEFIT' : you.isYourTurn ? 'YOUR ROLL' : 'RACE';
  let body = '';
  if (prep) body = renderPrep();
  else body = `${personalRuleCardHTML(you)}${groupStripHTML(view.groupRule)}${renderRaceHero(you)}${renderYouStrip(you)}`;
  return `<div class="rr-playing rr-step-${esc(view.step)}">
    ${renderHead(chip, stepChip)}
    <div class="rr-body">${body}</div>
  </div>`;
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
        <span class="rr-rule-card-pick">${sel ? '✓ Selected' : 'Tap to select'}</span>
      </button>`;
    })
    .join('');
  return `<section class="rr-hero rr-prep">
      <div class="rr-hero-kicker">PREP · ${picked}/${total} PICKED</div>
      <h2 class="rr-hero-title">Choose your secret personal rule</h2>
      <p class="rr-hero-sub">Pick 1 of 4. <b>Shorter rule (fewer letters) = earlier turn.</b> Only you will see the rule you choose — the table only hears when it fires.</p>
      <div class="rr-rule-hand" role="radiogroup" aria-label="Personal rule cards">${cards}</div>
      <p class="rr-prep-note">If the timer runs out, your first card is picked automatically.</p>
      <div class="rr-confirm-dock">
        <button type="button" class="btn primary big block rr-confirm-btn" id="rr-confirm-rule" ${selectedRuleId && !busy ? '' : 'disabled'}>
          ${selectedRuleId ? 'Lock in my personal rule' : 'Select a rule card first'}
        </button>
      </div>
    </section>`;
}

function renderRaceHero(you) {
  const curName = view.currentPlayerName || 'the next player';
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
    return `<section class="rr-hero rr-office">
      <div class="rr-hero-kicker">OFFICE TILE ${esc(you.officeOptions.tile)} · YOUR CHOICE</div>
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
      </div>
      <p class="rr-prep-note">Timer runs out → you automatically take an escape ticket.</p>
    </section>`;
  }

  if (you.isYourTurn) {
    const prison = !!you.inPrison;
    return `<section class="rr-hero rr-turn ${prison ? 'in-prison' : ''}">
      <div class="rr-hero-kicker">YOUR TURN · TILE ${you.pos} / ${view.trackLength}${prison ? ' · IN PRISON' : ''}</div>
      <h2 class="rr-hero-title">${prison ? 'Get out of prison' : 'Roll the die'}</h2>
      <p class="rr-hero-sub">${
        prison
          ? 'Numbers do nothing in prison. Roll for <b>ESCAPE PRISON</b> — or spend a ticket to walk out and roll immediately.'
          : 'The die has 1 · 1 · 2 · 3 · PRISON · ESCAPE PRISON. Your personal rule can fire on the roll.'
      }</p>
      <div class="rr-turn-actions">
        <button type="button" class="btn primary big block rr-roll-btn" id="rr-roll-btn" ${busy ? 'disabled' : ''}>
          <span class="rr-roll-ico" aria-hidden="true">${ICONS.die}</span>
          <span>${prison ? 'ROLL TO ESCAPE' : 'ROLL THE DIE'}</span>
        </button>
        ${
          you.canEscape
            ? `<button type="button" class="btn ghost block rr-escape-btn" id="rr-escape-btn" ${busy ? 'disabled' : ''}>
                ${ICONS.ticket} Spend ticket &amp; roll <span class="rr-esc-count">(${you.tickets} held)</span>
              </button>`
            : ''
        }
      </div>
      <p class="rr-prep-note">${prison && !you.canEscape ? 'No escape tickets — only the ESCAPE PRISON face frees you.' : 'If the clock runs out, the die rolls automatically.'}</p>
    </section>`;
  }

  // Not your turn
  const pendingOther = you.pendingOffice;
  const cur = (view.players || []).find((p) => p.id === view.currentPlayerId);
  const waitingTitle = pendingOther
    ? `Waiting for ${pendingOther.playerName}…`
    : `Waiting for ${curName} to roll…`;
  const waitingSub = pendingOther
    ? `${pendingOther.playerName} landed on office tile ${pendingOther.tile} and is choosing a benefit.`
    : cur
      ? `${cur.name} is at tile ${cur.pos}/${view.trackLength}${cur.inPrison ? ' and is in the prison cell' : ''}.`
      : 'The race is in progress.';
  return `<section class="rr-hero rr-waiting">
    <div class="rr-hero-kicker">${pendingOther ? 'OFFICE CHOICE' : 'NOT YOUR TURN'}</div>
    <h2 class="rr-hero-title">${esc(waitingTitle)}</h2>
    <p class="rr-hero-sub">${esc(waitingSub)}</p>
    ${lastRoll ? `<div class="rr-last-roll-line"><span class="rr-last-die">${dieFaceHTML(lastRoll.face)}</span><span>${esc(lastLine)}</span></div>` : ''}
  </section>`;
}

function renderYouStrip(you) {
  const status = you.finished
    ? `Finished · place ${you.finishOrder ?? '?'}`
    : you.inPrison
      ? 'In the prison cell'
      : `Tile ${you.pos} / ${view.trackLength}`;
  return `<div class="rr-you-strip">
    <div class="rr-you-stat"><span>YOUR TILE</span><b>${you.finished ? '✓' : you.pos}</b></div>
    <div class="rr-you-stat"><span>TICKETS</span><b class="rr-ticket-count"><span class="rr-ticket-ico" aria-hidden="true">${ICONS.ticket}</span>${you.tickets}</b></div>
    <div class="rr-you-stat"><span>STATUS</span><b class="rr-you-status">${esc(status)}</b></div>
  </div>`;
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
        <div class="rr-result-kicker">GAME OVER · ${esc(res.round)} TURNS · ${esc(res.trackLength)} TILES</div>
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
  if (view.step === 'prep') {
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
    const confirm = root.querySelector('#rr-confirm-rule');
    if (confirm) {
      confirm.addEventListener('click', async () => {
        if (busy || !selectedRuleId) return;
        busy = true;
        render();
        const res = await ctx.send({ type: 'choose_personal_rule', ruleId: selectedRuleId });
        busy = false;
        if (!res?.ok) {
          ctx?.toast?.(res?.error || 'Could not lock in that rule.', 'error');
          sfx('playLose');
        } else {
          sfx('playLock');
          vibe([25, 35]);
        }
        render();
      });
    }
    return;
  }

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
        sfx('playLock');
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
        sfx('playCheckpoint');
        vibe(22);
      }
      render();
    });
  });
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
