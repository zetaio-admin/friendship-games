// Winning Streak: Rock Paper Scissors — TV Broadcast Stage UI.
// Public info only: secret moves stay sealed until both players lock in,
// then flip open together with live streak progress, gauntlet queue,
// Best-of-3 scoreboard, and final podium with ◆ Gems payouts.
import { MOVE_META, moveIconHTML, tvSlides } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { confetti } from '/js/shared/reveal.js';
import { avatarHTML, avatarFromRoom } from '/js/shared/avatars.js';

let root = null;
let ctx = null;
let sound = null;
let stageEl = null;
let rulesEl = null;
let hintEl = null;
let cornerEl = null;

let payload = null;
let skew = 0;
let sceneName = 'none';
let prevDrawn = new Set();
let eventsInit = false;
let lastEventId = 0;
let rulesOpen = false;
let rulesIndex = 0;
let lastTickSec = null;
let tickTimer = null;
let keyHandler = null;
let unlockHandler = null;

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c.sound;
  resetAll();
  root.innerHTML = `
    <div class="ws-tv-stage" id="ws-tv-stage"></div>
    <div class="ws-tv-rules" id="ws-tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-ws-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-ws-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-ws-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
      <button type="button" data-fg-reconnect title="Reconnect and load the latest state" aria-label="Reconnect and load the latest state"><span class="conn-ico" aria-hidden="true">↻</span></button>
    </div>
    <div class="tv-sound-hint" id="ws-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#ws-tv-stage');
  rulesEl = root.querySelector('#ws-tv-rules');
  hintEl = root.querySelector('#ws-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);

  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ws-btn]');
    if (!btn) return;
    const action = btn.dataset.wsBtn;
    if (sound?.ctx) sound.playClick();
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
  });

  unlockHandler = () => {
    sound?.unlock?.();
    if (hintEl) hintEl.classList.add('hidden');
  };
  window.addEventListener('pointerdown', unlockHandler);
  window.addEventListener('keydown', unlockHandler);
  if (sound?.ctx) {
    sound.unlock();
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetAll() {
  payload = null;
  skew = 0;
  sceneName = 'none';
  prevDrawn = new Set();
  eventsInit = false;
  lastEventId = 0;
  rulesOpen = false;
  rulesIndex = 0;
  lastTickSec = null;
}

function unmount() {
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  keyHandler = null;
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  unlockHandler = null;
  sound?.stopAmbience?.();
  root = null;
  ctx = null;
}

function onKey(e) {
  if (e.target && ['INPUT', 'TEXTAREA'].includes(e.target.tagName)) return;
  if (e.key === 'm' || e.key === 'M') toggleMute();
  else if (e.key === 'r' || e.key === 'R' || e.key === '?') toggleRules();
  else if (e.key === 'f' || e.key === 'F') toggleFullscreen();
  else if (rulesOpen && e.key === 'ArrowRight') stepRules(1);
  else if (rulesOpen && e.key === 'ArrowLeft') stepRules(-1);
  else if (rulesOpen && e.key === 'Escape') toggleRules();
}

function toggleMute() {
  if (!sound) return;
  sound.toggleMute();
  const btn = cornerEl?.querySelector('[data-ws-btn="sound"]');
  if (btn) btn.textContent = sound.muted ? '🔇' : '🔊';
}

function toggleFullscreen() {
  if (!document.fullscreenElement) document.documentElement.requestFullscreen?.().catch(() => {});
  else document.exitFullscreen?.().catch(() => {});
}

function toggleRules() {
  rulesOpen = !rulesOpen;
  if (rulesOpen) rulesIndex = 0;
  renderRulesOverlay();
}

function stepRules(delta) {
  const slides = tvSlides(payload?.view);
  rulesIndex = (rulesIndex + delta + slides.length) % slides.length;
  renderRulesOverlay();
}

function renderRulesOverlay() {
  if (!rulesEl) return;
  if (!rulesOpen) {
    rulesEl.innerHTML = '';
    rulesEl.classList.remove('is-open');
    return;
  }
  const slides = tvSlides(payload?.view);
  const s = slides[rulesIndex] || slides[0];
  rulesEl.classList.add('is-open');
  rulesEl.innerHTML = `
    <div class="ws-rules-card" style="--slide-accent:${s.accent}">
      <div class="ws-rules-kicker">${esc(s.kicker)}</div>
      <h2 class="ws-rules-title">${esc(s.title)}</h2>
      <p class="ws-rules-body">${esc(s.body)}</p>
      <div class="ws-rules-nav">
        <button type="button" data-rules-step="-1">← Prev</button>
        <span>${rulesIndex + 1} / ${slides.length}</span>
        <button type="button" data-rules-step="1">Next →</button>
        <button type="button" class="is-close" data-rules-close>Close (Esc)</button>
      </div>
    </div>`;
  rulesEl.querySelectorAll('[data-rules-step]').forEach((b) => {
    b.addEventListener('click', () => stepRules(Number(b.dataset.rulesStep)));
  });
  rulesEl.querySelector('[data-rules-close]')?.addEventListener('click', toggleRules);
}

function tick() {
  if (!stageEl || !payload?.view) return;
  tickCountdowns(stageEl, skew);
  const v = payload.view;
  if (v.phase === 'playing' && v.step === 'duel' && v.timer && !v.timer.paused && v.timer.endsAt) {
    const sec = Math.ceil((v.timer.endsAt - (Date.now() + skew)) / 1000);
    if (sec <= 5 && sec >= 1 && sec !== lastTickSec) {
      lastTickSec = sec;
      if (sound?.ctx) sound.playTick(sec);
    }
  } else {
    lastTickSec = null;
  }
}

function updateScene(v) {
  if (!sound) return;
  const target =
    v.phase === 'ended'
      ? 'victory'
      : v.stage === 'bo3' || v.stage === 'tiebreak_gauntlet'
        ? 'tension'
        : v.phase === 'playing'
          ? 'playing'
          : 'lobby';
  if (target !== sceneName) {
    sceneName = target;
    sound.scene?.(target);
  }
}

function processEvents(v) {
  const evs = Array.isArray(v?.events) ? v.events : [];
  if (!eventsInit) {
    eventsInit = true;
    lastEventId = evs.length ? evs[evs.length - 1].id : 0;
    return;
  }
  const fresh = evs.filter((e) => e.id > lastEventId);
  if (!fresh.length) return;
  lastEventId = fresh[fresh.length - 1].id;
  if (!sound?.ctx) return;

  for (const ev of fresh) {
    if (ev.type === 'challenger_up') {
      sound.playStageSlam?.();
    } else if (ev.type === 'tiebreak_bo3' || ev.type === 'tiebreak_gauntlet') {
      sound.playAlert?.();
    } else if (ev.type === 'clash_result') {
      if (ev.isDraw) sound.playCheckpoint?.();
      else if (ev.outcome === 'challenger') {
        if (ev.swept) sound.playCelebrate?.();
        else sound.playStinger?.(true);
      } else {
        sound.playStinger?.(false);
      }
    } else if (ev.type === 'game_ended') {
      sound.playWin?.('champion');
      confetti?.();
    }
  }
}

function avatarFor(playerId, name, size = 'lg', cls = '') {
  const av = avatarFromRoom(payload?.room, playerId);
  return avatarHTML(av, { size, cls, alt: name || '' });
}

function renderDealing(v, room) {
  const players = room?.players || [];
  const drawnCount = v.drawnCount ?? players.filter((p) => p.drawn).length;
  const total = v.totalPlayers ?? players.length;

  for (const p of players) {
    if (p.drawn && !prevDrawn.has(p.id)) {
      prevDrawn.add(p.id);
      if (sound?.ctx) sound.playDraw?.();
    }
  }

  stageEl.innerHTML = `
    <div class="ws-tv-shell is-dealing">
      <header class="ws-tv-head">
        <div class="ws-tv-brand">
          <span class="ws-series-pill">WINNING STREAK SERIES</span>
          <h1>Rock Paper Scissors</h1>
        </div>
        <div class="ws-tv-meta">
          <span class="ws-stat-pill">SEATS DRAWN <strong>${drawnCount} / ${total}</strong></span>
        </div>
      </header>
      <main class="ws-dealing-stage">
        <div class="ws-dealing-kicker">PRE-GAME SEAT DRAW</div>
        <h2 class="ws-dealing-title">Tap your phone to draw your Gauntlet Seat</h2>
        <p class="ws-dealing-sub">#1 steps up first to face #2, #3, #4, #5… in order. Longest undefeated streak takes the crown.</p>
        <div class="ws-seat-grid">
          ${players
            .map(
              (p) => `
            <div class="ws-seat-chip ${p.drawn ? 'is-drawn' : ''}">
              ${avatarHTML(p.avatar, { size: 'md' })}
              <span class="ws-seat-name">${esc(p.name)}</span>
              <span class="ws-seat-status">${p.drawn ? 'SEAT LOCKED ✓' : 'DRAWING…'}</span>
            </div>`,
            )
            .join('')}
        </div>
      </main>
    </div>`;
}

function renderPips(wins, target) {
  let html = '<div class="ws-bo3-pips">';
  for (let i = 0; i < target; i++) {
    html += `<span class="ws-bo3-pip ${i < wins ? 'is-won' : ''}"></span>`;
  }
  html += '</div>';
  return html;
}

function renderArena(v) {
  if (v.step === 'stage_intro' && v.introBanner) {
    const b = v.introBanner;
    const isBo3 = b.kind === 'bo3';
    return `
      <div class="ws-intro-card is-${esc(b.tone || 'spot')}">
        <div class="ws-intro-kicker">${esc(b.kicker)}</div>
        ${
          isBo3 && b.challengerId && b.opponentId
            ? `<div class="ws-intro-vs">
                <div class="ws-intro-fighter">${avatarFor(b.challengerId, '', 'xl')}</div>
                <span class="ws-vs-spark">VS</span>
                <div class="ws-intro-fighter">${avatarFor(b.opponentId, '', 'xl')}</div>
              </div>`
            : b.challengerId
              ? `<div class="ws-intro-solo">${avatarFor(b.challengerId, '', 'xl')}</div>`
              : ''
        }
        <h2 class="ws-intro-title">${esc(b.title)}</h2>
        <p class="ws-intro-sub">${esc(b.sub)}</p>
        <div class="ws-intro-bar"><span></span></div>
      </div>`;
  }

  const isReveal = v.step === 'reveal';
  const d = v.duel;
  const rev = isReveal ? v.lastReveal : null;
  const cId = isReveal ? rev?.challengerId : d?.challengerId;
  const cName = isReveal ? rev?.challengerName : d?.challengerName;
  const cDraw = isReveal ? rev?.challengerDraw : d?.challengerDraw;
  const oId = isReveal ? rev?.opponentId : d?.opponentId;
  const oName = isReveal ? rev?.opponentName : d?.opponentName;
  const oDraw = isReveal ? rev?.opponentDraw : d?.opponentDraw;

  const cMove = isReveal ? rev?.summary?.challengerMove : null;
  const oMove = isReveal ? rev?.summary?.opponentMove : null;
  const cWin = isReveal && rev?.outcome === 'challenger';
  const oWin = isReveal && rev?.outcome === 'opponent';
  const isDraw = isReveal && rev?.isDraw;

  const isBo3 = v.stage === 'bo3';
  const streakCount = isReveal ? (rev?.streakAfter ?? 0) : (v.gauntlet?.currentStreak ?? 0);

  let verdictHTML = '';
  if (isReveal && rev) {
    let tone = 'spot';
    let headline = rev.summary?.label || '';
    let badge = '';
    if (rev.isDraw) {
      tone = 'sky';
      badge = 'DRAW · THROW AGAIN!';
    } else if (isBo3) {
      tone = rev.bo3WinnerId ? 'mint' : 'spot';
      badge = rev.bo3WinnerId
        ? `${rev.winnerName.toUpperCase()} TAKES THE CROWN!`
        : `${rev.winnerName.toUpperCase()} TAKES MATCH ${v.bo3?.matchNumber || ''}!`;
    } else if (rev.outcome === 'challenger') {
      tone = rev.swept ? 'gold' : 'mint';
      badge = rev.swept
        ? `PERFECT SWEEP · STREAK ${rev.streakAfter}!`
        : `${rev.challengerName.toUpperCase()} KEEPS GOING · STREAK ${rev.streakAfter}!`;
    } else {
      tone = 'flame';
      badge = `${rev.challengerName.toUpperCase()}'S STREAK ENDED AT ${rev.streakAfter}!`;
    }
    verdictHTML = `
      <div class="ws-verdict is-${tone}">
        <div class="ws-verdict-badge">${esc(badge)}</div>
        <div class="ws-verdict-sub">${esc(headline)}</div>
      </div>`;
  } else {
    const attemptNote = d?.attempt > 1 ? `RETHROW #${d.attempt}` : isBo3 ? `BEST OF 3 · MATCH ${v.bo3?.matchNumber || 1}` : 'LOCK IN SECRETLY ON YOUR PHONE';
    verdictHTML = `
      <div class="ws-duel-prompt">
        <span>${esc(attemptNote)}</span>
      </div>`;
  }

  return `
    <div class="ws-arena ${isReveal ? 'is-reveal' : 'is-duel'}">
      <div class="ws-versus-grid">
        <div class="ws-fighter is-challenger ${cWin ? 'is-winner' : ''} ${oWin ? 'is-loser' : ''} ${isDraw ? 'is-draw' : ''}">
          <div class="ws-fighter-role">${isBo3 ? 'FINALIST A' : 'CHALLENGER'}</div>
          <div class="ws-fighter-head">
            ${avatarFor(cId, cName, 'lg')}
            <div class="ws-fighter-meta">
              <div class="ws-fighter-seat">#${cDraw || ''}</div>
              <div class="ws-fighter-name">${esc(cName || '')}</div>
            </div>
          </div>
          ${
            isBo3 && v.bo3
              ? renderPips(v.bo3.winsA, v.bo3.targetWins)
              : `<div class="ws-streak-meter">
                  <span class="ws-streak-label">LIVE STREAK</span>
                  <strong class="ws-streak-val">${streakCount}</strong>
                </div>`
          }
          <div class="ws-throw-box ${isReveal ? 'is-open' : d?.challengerLocked ? 'is-locked' : 'is-waiting'}">
            ${
              isReveal
                ? `${moveIconHTML(cMove, 'is-big')}<span class="ws-move-label">${esc(MOVE_META[cMove]?.label || (rev?.summary?.timedOut === 'challenger' ? 'TIMED OUT' : '—'))}</span>`
                : d?.challengerLocked
                  ? `<span class="ws-lock-pill">LOCKED IN ✓</span>`
                  : `<span class="ws-wait-pill">PICKING…</span>`
            }
          </div>
        </div>

        <div class="ws-vs-col">
          <div class="ws-vs-badge">VS</div>
        </div>

        <div class="ws-fighter is-defender ${oWin ? 'is-winner' : ''} ${cWin ? 'is-loser' : ''} ${isDraw ? 'is-draw' : ''}">
          <div class="ws-fighter-role">${isBo3 ? 'FINALIST B' : 'DEFENDER'}</div>
          <div class="ws-fighter-head">
            ${avatarFor(oId, oName, 'lg')}
            <div class="ws-fighter-meta">
              <div class="ws-fighter-seat">#${oDraw || ''}</div>
              <div class="ws-fighter-name">${esc(oName || '')}</div>
            </div>
          </div>
          ${
            isBo3 && v.bo3
              ? renderPips(v.bo3.winsB, v.bo3.targetWins)
              : `<div class="ws-defender-tag">STOP THE STREAK</div>`
          }
          <div class="ws-throw-box ${isReveal ? 'is-open' : d?.opponentLocked ? 'is-locked' : 'is-waiting'}">
            ${
              isReveal
                ? `${moveIconHTML(oMove, 'is-big')}<span class="ws-move-label">${esc(MOVE_META[oMove]?.label || (rev?.summary?.timedOut === 'opponent' ? 'TIMED OUT' : '—'))}</span>`
                : d?.opponentLocked
                  ? `<span class="ws-lock-pill">LOCKED IN ✓</span>`
                  : `<span class="ws-wait-pill">PICKING…</span>`
            }
          </div>
        </div>
      </div>

      ${verdictHTML}

      ${
        v.gauntlet && v.stage !== 'bo3'
          ? `<div class="ws-queue-strip">
              <span class="ws-queue-label">GAUNTLET QUEUE</span>
              <div class="ws-queue-items">
                ${v.gauntlet.opponents
                  .map(
                    (op) => `
                  <div class="ws-queue-chip is-${op.status}">
                    <span class="ws-q-seat">#${op.draw}</span>
                    <span class="ws-q-name">${esc(op.name)}</span>
                    <span class="ws-q-mark">${op.status === 'beaten' ? '✓' : op.status === 'active' ? '⚡' : '·'}</span>
                  </div>`,
                  )
                  .join('')}
              </div>
            </div>`
          : ''
      }
    </div>`;
}

function renderPlaying(v) {
  const clockHTML =
    v.step === 'duel' && v.timer
      ? `<div class="ws-clock" ${timerAttrs(v.timer, v.roundMs)}>--</div>`
      : `<div class="ws-clock is-hold">${v.step === 'reveal' ? 'RESULT' : 'NEXT'}</div>`;

  stageEl.innerHTML = `
    <div class="ws-tv-shell is-playing">
      <header class="ws-tv-head">
        <div class="ws-tv-brand">
          <span class="ws-series-pill">WINNING STREAK SERIES</span>
          <h1>${esc(v.stageTitle || 'Rock Paper Scissors')}</h1>
        </div>
        <div class="ws-tv-meta">
          <span class="ws-stat-pill">BEST STREAK <strong>${v.topStreak ?? 0}</strong></span>
          ${clockHTML}
        </div>
      </header>
      <div class="ws-tv-body">
        <main class="ws-tv-main">
          ${renderArena(v)}
        </main>
        <aside class="ws-tv-rail">
          <div class="ws-rail-head">
            <span>STREAK LEADERBOARD</span>
            <span>${v.stage === 'bo3' ? 'FINALISTS' : `${v.contenders?.length || 0} IN STAGE`}</span>
          </div>
          <div class="ws-rail-list">
            ${(v.standings || [])
              .map(
                (s) => `
              <div class="ws-rail-row ${s.isChallenger ? 'is-active' : ''} ${!s.isContender ? 'is-dim' : ''}">
                <span class="ws-rail-rank">${s.rank}</span>
                ${avatarFor(s.id, s.name, 'sm')}
                <div class="ws-rail-info">
                  <div class="ws-rail-name">#${s.draw} ${esc(s.name)}</div>
                  <div class="ws-rail-sub">${s.isChallenger ? 'ON STAGE NOW' : s.doneInStage ? `${s.duelWins}W · ${s.duelLosses}L` : 'UPCOMING'}</div>
                </div>
                <div class="ws-rail-score ${s.isChallenger ? 'is-live' : ''}">
                  ${s.liveStreak != null ? `${s.liveStreak} 🔥` : s.stageStreak != null ? s.stageStreak : s.mainStreak != null ? s.mainStreak : '—'}
                </div>
              </div>`,
              )
              .join('')}
          </div>
        </aside>
      </div>
    </div>`;
  tickCountdowns(stageEl, skew);
}

function renderEnded(v, room) {
  const res = v.result || {};
  const list = res.players || [];
  const champ = list[0];
  const champRoom = (room?.players || []).find((p) => p.id === champ?.id);
  const phrase = champRoom?.winningPhrase || '';

  stageEl.innerHTML = `
    <div class="ws-tv-shell is-ended">
      <header class="ws-tv-head">
        <div class="ws-tv-brand">
          <span class="ws-series-pill">WINNING STREAK SERIES · FINAL</span>
          <h1>Rock Paper Scissors</h1>
        </div>
      </header>
      <div class="ws-podium-layout">
        ${
          champ
            ? `<section class="ws-champ-card">
                <div class="ws-champ-kicker">STREAK CHAMPION</div>
                <div class="ws-champ-avatar">${avatarFor(champ.id, champ.name, 'xl')}</div>
                <h2 class="ws-champ-name">${esc(champ.name)}</h2>
                <p class="ws-champ-reason">${esc(res.reason || '')}</p>
                ${phrase ? `<blockquote class="ws-champ-phrase">“${esc(phrase)}”</blockquote>` : ''}
                <div class="ws-champ-stats">
                  <div><span>LONGEST STREAK</span><strong>${champ.bestStreak}</strong></div>
                  <div><span>DUEL RECORD</span><strong>${champ.duelWins}W – ${champ.duelLosses}L</strong></div>
                  <div><span>PAYOUT</span><strong class="is-gems">+${champ.points} ◆ GEMS</strong></div>
                </div>
              </section>`
            : ''
        }
        <section class="ws-final-board">
          <div class="ws-rail-head"><span>FINAL STANDINGS</span><span>◆ GEMS PAYOUT</span></div>
          <div class="ws-final-rows">
            ${list
              .map((p) => {
                const delta = p.points || 0;
                const cls = delta > 0 ? 'is-pos' : delta < 0 ? 'is-neg' : '';
                const sign = delta > 0 ? '+' : '';
                return `
                  <div class="ws-final-row ${p.rank === 1 ? 'is-first' : ''}">
                    <span class="ws-final-rank">#${p.rank}</span>
                    ${avatarFor(p.id, p.name, 'sm')}
                    <div class="ws-final-info">
                      <strong>${esc(p.name)}</strong>
                      <span>Streak ${p.mainStreak}${p.tiebreakStreaks?.length ? ` · TB ${p.tiebreakStreaks.join('/')}` : ''}${p.bo3Wins ? ` · BO3 ${p.bo3Wins}W` : ''} · ${p.duelWins}W-${p.duelLosses}L</span>
                    </div>
                    <span class="ws-final-gems ${cls}">${sign}${delta} ◆</span>
                  </div>`;
              })
              .join('')}
          </div>
        </section>
      </div>
    </div>`;
}

function update(next) {
  payload = next;
  if (typeof next?.serverNow === 'number') skew = next.serverNow - Date.now();
  const v = next?.view;
  if (!v || !stageEl) return;

  updateScene(v);
  processEvents(v);

  if (v.phase === 'dealing') {
    renderDealing(v, next.room);
  } else if (v.phase === 'ended') {
    renderEnded(v, next.room);
  } else {
    renderPlaying(v);
  }
}

export default { mount, update, unmount };
