// Winning Streak: Rock Paper Scissors — Phone Player UI.
// Stage-first mobile layout: crisp 3-move throw buttons when you're on stage,
// sealed lock screen so neighbors can't peek, live spectator view between runs,
// and clear final podium with ◆ Gems payout.
import { MOVE_META, moveIconHTML, renderRulesHTML } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { avatarHTML, avatarFromRoom } from '/js/shared/avatars.js';

let root = null;
let ctx = null;
let payload = null;
let view = null;
let skew = 0;
let busy = false;
let lastRenderSig = '';
let tickTimer = null;

function mount(el, c) {
  root = el;
  ctx = c;
  root.classList.add('ws-player');
  resetState();
  tickTimer = setInterval(() => {
    if (root && view && view.phase === 'playing') tickCountdowns(root, skew);
  }, 200);
}

function resetState() {
  payload = null;
  view = null;
  busy = false;
  lastRenderSig = '';
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  document.querySelectorAll('.ws-rules-overlay').forEach((el) => el.remove());
  root = null;
  ctx = null;
}

function sfx(name, ...args) {
  try {
    if (ctx?.sound && typeof ctx.sound[name] === 'function') ctx.sound[name](...args);
  } catch {}
}

function vibe(pattern) {
  try {
    ctx?.haptic?.(pattern);
  } catch {}
}

function avatarFor(playerId, size = 'sm') {
  return avatarHTML(avatarFromRoom(payload?.room, playerId), { size });
}

function openRulesModal() {
  document.querySelectorAll('.ws-rules-overlay').forEach((el) => el.remove());
  const ov = document.createElement('div');
  ov.className = 'ws-rules-overlay';
  ov.innerHTML = `
    <div class="ws-rules-sheet">
      <div class="ws-rules-sheet-head">
        <span>HOW TO PLAY</span>
        <button type="button" class="ws-rules-x" aria-label="Close">✕</button>
      </div>
      <div class="ws-rules-sheet-body">${renderRulesHTML()}</div>
    </div>`;
  ov.addEventListener('click', (e) => {
    if (e.target === ov || e.target.closest('.ws-rules-x')) ov.remove();
  });
  document.body.appendChild(ov);
}

function renderSigFor(v) {
  if (!v) return '';
  if (v.phase !== 'playing') return '';
  const y = v.you || {};
  const d = v.duel || {};
  return JSON.stringify([
    v.stage,
    v.tiebreakRound,
    v.step,
    v.round,
    d.attempt || 0,
    d.challengerId || '',
    d.opponentId || '',
    d.challengerLocked || false,
    d.opponentLocked || false,
    y.canAct || false,
    y.locked || false,
    v.lastReveal?.round || 0,
    v.lastReveal?.outcome || '',
  ]);
}

function topBarHTML(v) {
  const muted = !!ctx?.sound?.muted;
  const roleLabel = v.you?.roleLabel || 'SEAT DRAW';
  const roleTone =
    v.you?.isChallenger ? 'is-spot' : v.you?.isOpponent ? 'is-flame' : 'is-muted';
  return `
    <header class="ws-p-bar">
      <div class="ws-p-bar-left">
        <span class="ws-p-series">WINNING STREAK · RPS</span>
        <span class="ws-p-role ${roleTone}">${esc(roleLabel)}</span>
      </div>
      <div class="ws-p-bar-right">
        ${
          v.step === 'duel' && v.timer
            ? `<span class="ws-p-clock" ${timerAttrs(v.timer, v.roundMs)}>--</span>`
            : ''
        }
        <button type="button" class="ws-icon-btn" data-ws-rules aria-label="Rules">?</button>
        <button type="button" class="ws-icon-btn" data-sound-toggle aria-label="${muted ? 'Unmute' : 'Mute'}">${muted ? '🔇' : '🔊'}</button>
      </div>
    </header>`;
}

function wireCommonButtons() {
  root.querySelector('[data-ws-rules]')?.addEventListener('click', () => {
    sfx('playClick');
    openRulesModal();
  });
  root.querySelector('[data-sound-toggle]')?.addEventListener('click', () => {
    ctx?.sound?.toggleMute?.();
    const b = root.querySelector('[data-sound-toggle]');
    if (b) b.textContent = ctx?.sound?.muted ? '🔇' : '🔊';
  });
}

function renderDealing(v) {
  const drawn = !!v.drawn;
  const seat = v.you?.draw;
  root.innerHTML = `
    <div class="ws-p-shell">
      ${topBarHTML(v)}
      <main class="ws-p-center">
        <div class="ws-draw-card ${drawn ? 'is-drawn' : ''}">
          <span class="ws-draw-kicker">WINNING STREAK SERIES</span>
          <h2>${drawn ? `You are Seat #${seat}` : 'Draw Your Gauntlet Seat'}</h2>
          ${
            drawn
              ? `<div class="ws-seat-big">#${seat}</div>
                 <p class="ws-draw-copy">${
                   seat === 1
                     ? 'You step up FIRST to face the whole table!'
                     : `You step up #${seat} in order. Waiting for the rest of the room (${v.drawnCount}/${v.totalPlayers})…`
                 }</p>`
              : `<p class="ws-draw-copy">Tap below to reveal your turn order (#1–#${v.totalPlayers}) for the Winning Streak gauntlet.</p>
                 <button type="button" class="ws-btn-primary" data-ws-draw>Reveal My Seat</button>`
          }
        </div>
      </main>
    </div>`;
  wireCommonButtons();
  root.querySelector('[data-ws-draw]')?.addEventListener('click', async (e) => {
    const btn = e.currentTarget;
    if (busy) return;
    busy = true;
    btn.disabled = true;
    sfx('playClick');
    vibe(18);
    try {
      await ctx.draw?.();
    } finally {
      busy = false;
    }
  });
}

function renderActiveDuel(v) {
  const y = v.you;
  const d = v.duel;
  const isBo3 = v.stage === 'bo3';
  const rivalId = y.isChallenger ? d.opponentId : d.challengerId;
  const rivalName = y.isChallenger ? d.opponentName : d.challengerName;
  const rivalDraw = y.isChallenger ? d.opponentDraw : d.challengerDraw;
  const rivalLocked = y.isChallenger ? d.opponentLocked : d.challengerLocked;

  const statusPill = isBo3
    ? `BEST OF 3 · ${v.bo3?.winsA ?? 0} – ${v.bo3?.winsB ?? 0}`
    : y.isChallenger
      ? `YOUR LIVE STREAK: ${v.gauntlet?.currentStreak ?? 0}`
      : `STOP ${d.challengerName.toUpperCase()}'S STREAK (${v.gauntlet?.currentStreak ?? 0})`;

  if (y.locked) {
    return `
      <div class="ws-p-card is-locked-card">
        <div class="ws-p-pill">${esc(statusPill)}</div>
        <div class="ws-sealed-badge">🔒</div>
        <h2>Throw Locked In</h2>
        <p class="ws-p-sub">Kept hidden so nobody can peek at your phone.</p>
        <div class="ws-rival-row">
          ${avatarFor(rivalId, 'sm')}
          <span>${rivalLocked ? `${esc(rivalName)} locked in — revealing…` : `Waiting for #${rivalDraw} ${esc(rivalName)}…`}</span>
        </div>
      </div>`;
  }

  return `
    <div class="ws-p-card is-action-card">
      <div class="ws-p-pill">${esc(statusPill)}</div>
      <div class="ws-matchup-mini">
        ${avatarFor(rivalId, 'md')}
        <div>
          <span class="ws-mini-label">${d.attempt > 1 ? `RETHROW #${d.attempt} VS` : 'FACING NOW'}</span>
          <strong>#${rivalDraw} ${esc(rivalName)}</strong>
        </div>
      </div>
      <div class="ws-throw-grid">
        ${['rock', 'paper', 'scissors']
          .map((mId) => {
            const m = MOVE_META[mId];
            return `
              <button type="button" class="ws-throw-btn is-${mId}" data-ws-throw="${mId}" style="--move-accent:${m.color}">
                ${moveIconHTML(mId, 'is-btn')}
                <span class="ws-throw-title">${m.label}</span>
                <span class="ws-throw-hint">${m.beats}</span>
              </button>`;
          })
          .join('')}
      </div>
    </div>`;
}

function renderSpectatorDuel(v) {
  const d = v.duel;
  const y = v.you;
  const isBo3 = v.stage === 'bo3';
  const myNote =
    y.mainStreak != null && v.stage === 'gauntlet'
      ? `Your recorded streak: ${y.mainStreak}`
      : isBo3
        ? 'Watching the Best of 3 tiebreaker!'
        : `You are Seat #${y.draw} — watch the table!`;

  return `
    <div class="ws-p-card is-watch-card">
      <div class="ws-p-pill">${esc(v.stageTitle || 'LIVE CLASH')}</div>
      <div class="ws-watch-vs">
        <div class="ws-watch-side">
          ${avatarFor(d.challengerId, 'md')}
          <strong>#${d.challengerDraw} ${esc(d.challengerName)}</strong>
          <span class="ws-watch-st ${d.challengerLocked ? 'is-ok' : ''}">${d.challengerLocked ? 'LOCKED ✓' : 'PICKING…'}</span>
        </div>
        <span class="ws-watch-v">VS</span>
        <div class="ws-watch-side">
          ${avatarFor(d.opponentId, 'md')}
          <strong>#${d.opponentDraw} ${esc(d.opponentName)}</strong>
          <span class="ws-watch-st ${d.opponentLocked ? 'is-ok' : ''}">${d.opponentLocked ? 'LOCKED ✓' : 'PICKING…'}</span>
        </div>
      </div>
      <p class="ws-p-sub">${esc(myNote)}</p>
    </div>`;
}

function renderReveal(v) {
  const rev = v.lastReveal;
  const y = v.you;
  const iWon = rev.winnerId === y.id;
  const iLost = (rev.challengerId === y.id || rev.opponentId === y.id) && !rev.isDraw && !iWon;
  const tone = rev.isDraw ? 'sky' : iWon ? 'mint' : iLost ? 'flame' : 'spot';
  const headline = rev.isDraw
    ? 'Draw — Throw Again!'
    : iWon
      ? rev.swept
        ? `Perfect Sweep! Streak ${rev.streakAfter}`
        : `You Won the Clash!`
      : iLost
        ? rev.challengerId === y.id
          ? `Your Streak Ended at ${rev.streakAfter}`
          : `${rev.winnerName} Keeps Going!`
        : rev.outcome === 'challenger'
          ? `${rev.challengerName} Advances (Streak ${rev.streakAfter})`
          : `${rev.opponentName} Stopped ${rev.challengerName} at ${rev.streakAfter}`;

  return `
    <div class="ws-p-card is-reveal-card is-${tone}">
      <div class="ws-p-pill">${esc(v.stageTitle || 'RESULT')}</div>
      <h2 class="ws-rev-title">${esc(headline)}</h2>
      <p class="ws-rev-sub">${esc(rev.summary?.label || '')}</p>
      <div class="ws-rev-hands">
        <div class="ws-rev-hand ${rev.outcome === 'challenger' ? 'is-win' : ''}">
          ${moveIconHTML(rev.summary?.challengerMove, 'is-md')}
          <span>${esc(rev.challengerName)}</span>
        </div>
        <span class="ws-watch-v">VS</span>
        <div class="ws-rev-hand ${rev.outcome === 'opponent' ? 'is-win' : ''}">
          ${moveIconHTML(rev.summary?.opponentMove, 'is-md')}
          <span>${esc(rev.opponentName)}</span>
        </div>
      </div>
    </div>`;
}

function renderPlaying(v) {
  const sig = renderSigFor(v);
  if (sig && sig === lastRenderSig) {
    tickCountdowns(root, skew);
    return;
  }
  lastRenderSig = sig;

  let mainHTML = '';
  if (v.step === 'stage_intro' && v.introBanner) {
    const b = v.introBanner;
    mainHTML = `
      <div class="ws-p-card is-intro-card is-${esc(b.tone || 'spot')}">
        <div class="ws-p-pill">${esc(b.kicker)}</div>
        <h2>${esc(b.title)}</h2>
        <p class="ws-p-sub">${esc(b.sub)}</p>
      </div>`;
  } else if (v.step === 'reveal' && v.lastReveal) {
    mainHTML = renderReveal(v);
  } else if (v.step === 'duel' && v.duel) {
    mainHTML = v.you?.inDuel ? renderActiveDuel(v) : renderSpectatorDuel(v);
  }

  root.innerHTML = `
    <div class="ws-p-shell">
      ${topBarHTML(v)}
      <main class="ws-p-body">
        ${mainHTML}
        <section class="ws-mini-board">
          <div class="ws-mini-head"><span>STREAKS</span><span>BEST: ${v.topStreak ?? 0}</span></div>
          <div class="ws-mini-rows">
            ${(v.standings || [])
              .map(
                (s) => `
              <div class="ws-mini-row ${s.isYou ? 'is-you' : ''} ${s.isChallenger ? 'is-live' : ''}">
                <span>#${s.draw} ${esc(s.name)}${s.isYou ? ' (You)' : ''}</span>
                <strong>${s.liveStreak != null ? `${s.liveStreak} 🔥` : s.mainStreak != null ? s.mainStreak : '—'}</strong>
              </div>`,
              )
              .join('')}
          </div>
        </section>
      </main>
    </div>`;

  wireCommonButtons();
  tickCountdowns(root, skew);

  root.querySelectorAll('[data-ws-throw]').forEach((btn) => {
    btn.addEventListener('click', async () => {
      if (busy) return;
      const move = btn.dataset.wsThrow;
      busy = true;
      root.querySelectorAll('[data-ws-throw]').forEach((b) => (b.disabled = true));
      sfx('playClick');
      vibe(22);
      try {
        await ctx.act({ type: 'throw', move });
      } finally {
        busy = false;
      }
    });
  });
}

function renderEnded(v) {
  const res = v.result || {};
  const list = res.players || [];
  const mine = list.find((p) => p.id === v.you?.id);
  const delta = mine?.points ?? 0;
  const sign = delta > 0 ? '+' : '';

  root.innerHTML = `
    <div class="ws-p-shell">
      ${topBarHTML(v)}
      <main class="ws-p-body">
        <div class="ws-p-card is-end-card">
          <div class="ws-p-pill">GAME OVER</div>
          <h2>${esc(res.winnerLabel || 'Final Podium')}</h2>
          <p class="ws-p-sub">${esc(res.reason || '')}</p>
          ${
            mine
              ? `<div class="ws-end-you">
                  <span>Your finish: <strong>#${mine.rank}</strong> · Best streak <strong>${mine.bestStreak}</strong></span>
                  <strong class="ws-end-gems ${delta > 0 ? 'is-pos' : delta < 0 ? 'is-neg' : ''}">${sign}${delta} ◆ gems</strong>
                </div>`
              : ''
          }
        </div>
        <section class="ws-mini-board">
          <div class="ws-mini-head"><span>FINAL STANDINGS</span><span>◆ GEMS</span></div>
          <div class="ws-mini-rows">
            ${list
              .map((p) => {
                const s = p.points > 0 ? '+' : '';
                return `
                  <div class="ws-mini-row ${p.id === v.you?.id ? 'is-you' : ''}">
                    <span>#${p.rank} ${esc(p.name)} · Streak ${p.mainStreak}</span>
                    <strong>${s}${p.points} ◆</strong>
                  </div>`;
              })
              .join('')}
          </div>
        </section>
      </main>
    </div>`;
  wireCommonButtons();
}

function update(next) {
  payload = next;
  view = next?.view;
  if (typeof next?.serverNow === 'number') skew = next.serverNow - Date.now();
  if (!view || !root) return;

  if (view.phase === 'dealing') {
    lastRenderSig = '';
    renderDealing(view);
  } else if (view.phase === 'ended') {
    lastRenderSig = '';
    renderEnded(view);
  } else {
    renderPlaying(view);
  }
}

export default { mount, update, unmount };
