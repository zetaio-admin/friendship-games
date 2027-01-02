// Equation High-Low — TV screen UI ("Midnight Studio").
// Shows the poker table, pot, open cards, special modifiers (× / √), live
// betting turn, simultaneous formula lock-in progress, full showdown equation
// reveal (High 20 / Low 1 / Swing), and final chip ranking.
import { ICONS, cardHTML, eventLine, tvSlides, formatNumber } from './content.js';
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
let phase = null;
let rulesOpen = false;
let rulesIndex = 0;
let tickTimer = null;
let keyHandler = null;
let unlockHandler = null;
let lastEventId = 0;
let resultShownFor = '';

function mount(el, c) {
  root = el;
  ctx = c;
  sound = c.sound;
  resetState();
  root.innerHTML = `
    <div class="ehl-tv-stage" id="ehl-tv-stage"></div>
    <div class="tv-rules-overlay ehl-tv-rules" id="ehl-tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-ehl-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-ehl-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-ehl-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
    </div>
    <div class="tv-sound-hint" id="ehl-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#ehl-tv-stage');
  rulesEl = root.querySelector('#ehl-tv-rules');
  hintEl = root.querySelector('#ehl-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);
  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-ehl-btn]');
    if (!btn) return;
    const action = btn.dataset.ehlBtn;
    if (sound?.ctx) sound.playClick?.();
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
    sound.unlock?.();
    if (hintEl) hintEl.classList.add('hidden');
  }
}

function resetState() {
  payload = null;
  skew = 0;
  phase = null;
  rulesOpen = false;
  rulesIndex = 0;
  lastEventId = 0;
  resultShownFor = '';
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
  if (sound) sound.scene('none');
  root = null;
  stageEl = null;
  rulesEl = null;
  hintEl = null;
  cornerEl = null;
  ctx = null;
  sound = null;
  payload = null;
}

function update(p) {
  if (!root) return;
  payload = p;
  skew = Number.isFinite(p?.serverNow) ? p.serverNow - Date.now() : 0;
  const room = p?.room;
  const view = p?.view;
  if (!room || !view) return;

  if (room.phase === 'dealing' || view.phase === 'dealing') {
    phase = 'dealing';
    renderDeal(room, view);
    return;
  }

  if (room.phase === 'ended' || view.phase === 'ended') {
    const key = `${room.code || ''}:${view.result?.round || 'ended'}`;
    phase = 'ended';
    closeRules();
    renderResult(view.result, view);
    if (resultShownFor !== key) {
      resultShownFor = key;
      sound?.playCelebrate?.();
    }
    return;
  }

  const fromDeal = phase === 'dealing';
  phase = 'playing';
  closeRules();
  if (fromDeal) {
    lastEventId = (view.events || []).reduce((m, e) => Math.max(m, e.id), 0);
    sound?.playRoundStart?.();
  } else {
    const fresh = (view.events || []).filter((e) => e.id > lastEventId);
    if (fresh.length) {
      lastEventId = Math.max(...fresh.map((e) => e.id));
      for (const ev of fresh) {
        if (ev.type === 'hand_started' || ev.type === 'street2_dealt') sound?.playDraw?.();
        else if (ev.type === 'special_drawn') sound?.playAlert?.();
        else if (ev.type === 'bet_action') {
          if (ev.action === 'fold') sound?.playSabotage?.();
          else if (ev.action === 'raise' || ev.action === 'bet' || ev.action === 'all_in') sound?.playGavel?.();
          else sound?.playTap?.();
        } else if (ev.type === 'build_opened') sound?.playRoundStart?.();
        else if (ev.type === 'equation_locked') sound?.playLock?.();
        else if (ev.type === 'hand_resolved') {
          if (ev.reason === 'swing') sound?.playStageSlam?.();
          else sound?.playCheckpoint?.();
        }
      }
    }
  }
  renderGame(view);
}

// ---------------------------------------------------------------------------
// Dealing
// ---------------------------------------------------------------------------

function renderDeal(room, view) {
  if (!stageEl) return;
  stageEl.className = 'ehl-tv-stage is-deal';
  const players = room.players || [];
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  const waiting = players.filter((p) => !p.drawn).map((p) => p.name);
  const cols = total <= 8 ? 4 : total <= 10 ? 5 : 6;
  stageEl.innerHTML = `
    <div class="ehl-deal-tv">
      <header class="ehl-deal-head">
        <div class="ehl-deal-bug"><span class="ehl-stage-chip">EQUATION HIGH-LOW</span><span class="ehl-step-chip">SEAT DRAW</span></div>
        <h1 class="ehl-deal-title">DRAW YOUR <em>SEAT</em></h1>
        <p class="ehl-deal-sub">Tap the card on your phone to draw your seat around the poker table (${view.totalHands} hands · ${view.startChips} starting chips).</p>
      </header>
      <div class="ehl-deal-grid" style="--ehl-deal-cols:${cols}">
        ${players
          .map(
            (p) => `<div class="ehl-dt-card ${p.drawn ? 'drawn' : ''}">
              <div class="ehl-dt-back">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 42, animated: true, decorative: true })}</div>
              <div class="ehl-dt-name">${esc(p.name)}</div>
              <div class="ehl-dt-status">${p.drawn ? 'SEATED' : 'DRAWING…'}</div>
            </div>`,
          )
          .join('')}
      </div>
      <div class="ehl-deal-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL SEATED — WAITING FOR THE HOST TO DEAL HAND 1' : `STILL TO DRAW: ${esc(waiting.join(' · '))}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Playing & Showdown Reveal
// ---------------------------------------------------------------------------

function stageRibbonText(view) {
  if (view.timer?.paused) return { kicker: 'PAUSED', text: 'Clock paused by the host' };
  const active = (view.players || []).filter((p) => p.inHand && !p.folded);
  if (view.step === 'bet1') {
    return {
      kicker: 'STREET 1 · BETTING',
      text: `${view.currentPlayerName || 'Player'} to act · 1 hidden + 1 open card · Current bet ${view.currentBet}`,
    };
  }
  if (view.step === 'bet2') {
    return {
      kicker: 'STREET 2 · FINAL BETTING',
      text: `${view.currentPlayerName || 'Player'} to act · All 3 open cards dealt · Current bet ${view.currentBet}`,
    };
  }
  if (view.step === 'build') {
    const locked = active.filter((p) => p.submitted).length;
    return {
      kicker: 'BUILD FORMULAS',
      text: `${locked} of ${active.length} contenders locked in · Targeting HIGH (20), LOW (1), or SWING`,
    };
  }
  if (view.step === 'reveal' && view.reveal) {
    const rev = view.reveal;
    if (rev.reason === 'fold') {
      return {
        kicker: 'POT WON BY FOLD',
        text: `${rev.highWinners?.[0]?.name || 'Winner'} took ${rev.pot} chips · Waiting for Host to start Hand ${view.nextRound}`,
      };
    }
    if (rev.reason === 'swing') {
      const names = (rev.highWinners || []).map((w) => w.name).join(', ');
      return {
        kicker: 'SWING SWEEP!',
        text: `${names} won BOTH High (20) & Low (1) for ALL ${rev.pot} chips · Waiting for Host to start Hand ${view.nextRound}`,
      };
    }
    const hiTxt = (rev.highWinners || []).map((w) => `${w.name} (${formatNumber(w.value)})`).join(', ') || 'None';
    const loTxt = (rev.lowWinners || []).map((w) => `${w.name} (${formatNumber(w.value)})`).join(', ') || 'None';
    return {
      kicker: `HAND ${rev.hand} SHOWDOWN`,
      text: `HIGH (20): ${hiTxt}  ·  LOW (1): ${loTxt}  ·  Host starts Hand ${view.nextRound}`,
    };
  }
  return { kicker: 'EQUATION HIGH-LOW', text: 'Place your bets and build your sharpest formula.' };
}

function showdownBannerHTML(view) {
  const rev = view.reveal;
  if (!rev) return '';
  if (rev.reason === 'fold') {
    const w = rev.highWinners?.[0];
    return `<div class="ehl-showdown-bar is-fold">
      <div class="ehl-sd-col">
        <span class="ehl-sd-kicker">UNCONTESTED POT</span>
        <b class="ehl-sd-val">${esc(w?.name || 'Winner')} wins +${rev.pot} chips</b>
        <span class="ehl-sd-sub">Everyone else folded — hidden card stays secret.</span>
      </div>
      <div class="ehl-sd-host">WAITING FOR HOST TO START HAND ${view.nextRound}</div>
    </div>`;
  }
  if (rev.reason === 'swing') {
    const winners = rev.highWinners || [];
    return `<div class="ehl-showdown-bar is-swing">
      <div class="ehl-sd-col">
        <span class="ehl-sd-kicker">SWING SWEEP · 100% OF POT (${rev.pot} CHIPS)</span>
        <b class="ehl-sd-val">${winners.map((w) => esc(w.name)).join(' & ')} WON BOTH SIDES!</b>
        <span class="ehl-sd-sub">${winners.map((w) => `High ${formatNumber(w.value)} · +${w.payout} chips`).join(' · ')}</span>
      </div>
      <div class="ehl-sd-host">WAITING FOR HOST TO START HAND ${view.nextRound}</div>
    </div>`;
  }
  const hi = rev.highWinners || [];
  const lo = rev.lowWinners || [];
  return `<div class="ehl-showdown-bar is-split">
    <div class="ehl-sd-side is-high">
      <span class="ehl-sd-kicker">${ICONS.up} HIGH WINNER (TARGET 20)</span>
      ${
        hi.length
          ? hi
              .map(
                (w) =>
                  `<b class="ehl-sd-val">${esc(w.name)} · ${formatNumber(w.value)} <em>+${w.payout}</em></b>
                   <span class="ehl-sd-eq">${esc(w.text)}</span>`,
              )
              .join('')
          : '<b class="ehl-sd-val is-empty">No High contenders</b>'
      }
    </div>
    <div class="ehl-sd-side is-low">
      <span class="ehl-sd-kicker">${ICONS.down} LOW WINNER (TARGET 1)</span>
      ${
        lo.length
          ? lo
              .map(
                (w) =>
                  `<b class="ehl-sd-val">${esc(w.name)} · ${formatNumber(w.value)} <em>+${w.payout}</em></b>
                   <span class="ehl-sd-eq">${esc(w.text)}</span>`,
              )
              .join('')
          : '<b class="ehl-sd-val is-empty">No Low contenders</b>'
      }
    </div>
    <div class="ehl-sd-host">
      ${rev.carryOut ? `<span>${rev.carryOut} odd chip carried to Hand ${view.nextRound}</span>` : ''}
      <b>WAITING FOR HOST · HAND ${view.nextRound}</b>
    </div>
  </div>`;
}

function seatCardHTML(p, view) {
  const isReveal = view.step === 'reveal' && view.reveal;
  const entry = isReveal ? (view.reveal.entries || []).find((e) => e.id === p.id) : null;
  const won = entry?.won || 0;
  const stateTag = p.eliminated
    ? '<span class="ehl-seat-tag is-busted">BUSTED</span>'
    : p.folded
      ? '<span class="ehl-seat-tag is-fold">FOLDED</span>'
      : entry?.isSwingWinner
        ? `<span class="ehl-seat-tag is-swing">SWING +${won}</span>`
        : entry?.isHighWinner
          ? `<span class="ehl-seat-tag is-high">HIGH +${won}</span>`
          : entry?.isLowWinner
            ? `<span class="ehl-seat-tag is-low">LOW +${won}</span>`
            : entry?.swingFailed
              ? '<span class="ehl-seat-tag is-fail">SWING MISSED</span>'
              : p.isCurrent
                ? '<span class="ehl-seat-tag is-turn">ACTING</span>'
                : view.step === 'build' && p.submitted
                  ? '<span class="ehl-seat-tag is-locked">LOCKED ✓</span>'
                  : p.allIn
                    ? '<span class="ehl-seat-tag is-allin">ALL-IN</span>'
                    : p.streetBet > 0
                      ? `<span class="ehl-seat-tag is-bet">BET ${p.streetBet}</span>`
                      : '';

  const cards = (entry?.hand || p.cards || []).map((c) => cardHTML(c, { size: 'sm' })).join('');
  const mods = `${p.hasMul ? '<span class="ehl-mod is-mul">×</span>' : ''}${p.hasSqrt ? '<span class="ehl-mod is-sqrt">√</span>' : ''}`;

  let eqBlock = '';
  if (entry && !entry.folded && view.reveal?.reason !== 'fold') {
    const tLabel = entry.target === 'swing' ? 'SWING' : entry.target === 'low' ? 'LOW (1)' : 'HIGH (20)';
    const lines = [];
    if (entry.eqHigh) {
      lines.push(
        `<div class="ehl-seat-eq-row"><span class="ehl-eq-side is-high">20</span><code>${esc(entry.eqHigh.text)}</code><b>= ${formatNumber(entry.eqHigh.value)}</b></div>`,
      );
    }
    if (entry.eqLow) {
      lines.push(
        `<div class="ehl-seat-eq-row"><span class="ehl-eq-side is-low">1</span><code>${esc(entry.eqLow.text)}</code><b>= ${formatNumber(entry.eqLow.value)}</b></div>`,
      );
    }
    eqBlock = `<div class="ehl-seat-eq ${entry.swingFailed ? 'is-failed' : ''}">
      <span class="ehl-seat-target is-${esc(entry.target || 'high')}">${esc(tLabel)}</span>
      ${lines.join('')}
    </div>`;
  }

  return `<article class="ehl-seat ${p.isCurrent ? 'is-current' : ''} ${p.folded ? 'is-folded' : ''} ${p.eliminated ? 'is-eliminated' : ''} ${won > 0 ? 'is-winner' : ''}">
    <div class="ehl-seat-head">
      <div class="ehl-seat-who">
        ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 28, animated: !p.eliminated, dead: !!p.eliminated, decorative: true })}
        <span class="ehl-seat-num">#${p.seat}</span>
        <b>${esc(p.name)}</b>
        ${p.isDealer ? '<span class="ehl-dealer-btn" title="Dealer">D</span>' : ''}
      </div>
      <div class="ehl-seat-chips">${ICONS.chip}<span>${p.chips}</span></div>
    </div>
    <div class="ehl-seat-cards">
      ${cards || '<span class="ehl-no-cards">Sitting out</span>'}
      ${mods ? `<div class="ehl-seat-mods">${mods}</div>` : ''}
    </div>
    ${eqBlock}
    <div class="ehl-seat-foot">
      <span class="ehl-seat-in">In pot: ${p.handContribution || 0}</span>
      ${stateTag}
    </div>
  </article>`;
}

function renderGame(view) {
  if (!stageEl) return;
  stageEl.className = 'ehl-tv-stage is-game';
  const ribbon = stageRibbonText(view);
  const players = view.players || [];
  const ranked = players.slice().sort((a, b) => b.chips - a.chips || a.seat - b.seat);
  const feedLines = (view.events || [])
    .slice()
    .reverse()
    .map(eventLine)
    .filter(Boolean)
    .slice(0, 14);
  const isReveal = view.step === 'reveal';
  const cols = players.length <= 4 ? 2 : players.length <= 6 ? 3 : 4;

  stageEl.innerHTML = `
    <header class="ehl-tv-top">
      <div class="ehl-tv-brand">
        <span class="ehl-brand-mark">${ICONS.brand}</span>
        <div>
          <div class="ehl-brand-kicker">WHISOO · EQUATION HIGH-LOW</div>
          <div class="ehl-brand-title">EQUATION HIGH-LOW</div>
        </div>
      </div>
      <div class="ehl-tv-chips">
        <span class="ehl-chip is-hand">HAND ${view.round} / ${view.totalHands}</span>
        <span class="ehl-chip is-pot">${ICONS.chip} POT ${isReveal && view.reveal ? view.reveal.pot : view.pot}</span>
        <span class="ehl-chip is-targets">HIGH 20 · LOW 1</span>
        ${
          isReveal
            ? `<span class="ehl-chip is-clock is-idle">HOST TO START</span>`
            : `<span class="ehl-chip is-clock" ${timerAttrs(view.timer, view.roundMs, skew)}>--:--</span>`
        }
      </div>
    </header>
    <div class="ehl-now-ribbon ${view.timer?.paused ? 'is-paused' : ''} ${isReveal ? 'is-reveal' : ''}">
      <span class="ehl-now-kicker">${esc(ribbon.kicker)}</span>
      <span class="ehl-now-text">${esc(ribbon.text)}</span>
    </div>
    ${isReveal ? showdownBannerHTML(view) : ''}
    <div class="ehl-tv-grid">
      <section class="ehl-table-grid" style="--ehl-cols:${cols}">
        ${players.map((p) => seatCardHTML(p, view)).join('')}
      </section>
      <aside class="ehl-tv-rail">
        <section class="ehl-rail-card ehl-standings-card">
          <div class="ehl-rail-kicker">CHIP LEADERBOARD</div>
          <ol class="ehl-standings">
            ${ranked
              .map(
                (p, i) => `<li class="${p.eliminated ? 'is-out' : ''}">
                  <span class="ehl-st-rank">${i + 1}</span>
                  <b class="wh-pl-id">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 22, animated: !p.eliminated, dead: !!p.eliminated, decorative: true })}<span>${esc(p.name)}</span></b>
                  <span class="ehl-st-chips">${p.chips}</span>
                </li>`,
              )
              .join('')}
          </ol>
        </section>
        <section class="ehl-rail-card ehl-feed-card">
          <div class="ehl-rail-kicker">TABLE LOG</div>
          <div class="ehl-feed">
            ${
              feedLines.length
                ? feedLines
                    .map(
                      (l) => `<div class="ehl-feed-line tone-${esc(l.tone)}">
                        <span class="ehl-feed-tag">${esc(l.tag)}</span>
                        <span class="ehl-feed-text">${esc(l.text)}</span>
                      </div>`,
                    )
                    .join('')
                : '<p class="ehl-rail-empty">Waiting for the first bet.</p>'
            }
          </div>
        </section>
      </aside>
    </div>`;
  tickCountdowns(stageEl, skew);
}

// ---------------------------------------------------------------------------
// Final Verdict
// ---------------------------------------------------------------------------

function renderResult(res, view) {
  if (!stageEl || !res) return;
  stageEl.className = 'ehl-tv-stage is-result';
  const players = (res.players || []).slice().sort((a, b) => a.rank - b.rank);
  const winner = players[0];
  stageEl.innerHTML = `
    <div class="ehl-tv-result-wrap">
      ${winner ? confetti(40) : ''}
      <div class="ehl-tv-result">
        <header class="ehl-tv-res-head">
          <div class="ehl-tv-res-kicker">EQUATION HIGH-LOW · GAME OVER · ${res.round} HANDS</div>
          <h1>${esc((winner?.name || 'CHAMPION').toUpperCase())} WINS</h1>
          <p class="ehl-tv-res-sub">${esc(res.subline || '')}</p>
        </header>
        <section class="ehl-res-list">
          ${players
            .map(
              (p) => `<div class="ehl-res-row ${p.rank === 1 ? 'is-winner' : ''}">
                <span class="ehl-res-rank">${p.rank}</span>
                ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 32, animated: true, decorative: true })}
                <div class="ehl-res-who">
                  <b>${esc(p.name)}</b>
                  <span>#${p.seat} · ${esc(p.detail || '')}</span>
                </div>
                <span class="ehl-res-chips">${ICONS.chip} ${p.chips}</span>
                <span class="ehl-res-pts ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}"><b>${p.points > 0 ? '+' : ''}${p.points}</b><small>◆ GEMS</small></span>
              </div>`,
            )
            .join('')}
        </section>
        <p class="ehl-tv-res-host">Host: press “Return everyone to the waiting room” to finish.</p>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Tick / Keyboard / Rules Overlay
// ---------------------------------------------------------------------------

function tick() {
  if (stageEl) tickCountdowns(stageEl, skew);
}

function renderRulesOverlay() {
  if (!rulesEl) return;
  const slides = tvSlides();
  const len = slides.length;
  rulesIndex = ((rulesIndex % len) + len) % len;
  const s = slides[rulesIndex];
  rulesEl.innerHTML = `<div class="rvt">
    <div class="rvt-top">
      <div>
        <div class="slide-kicker">${esc(s.kicker)}</div>
        <h2 class="slide-title">${esc(s.title)}</h2>
      </div>
      <div class="rvt-nav"><span>${rulesIndex + 1} / ${len}</span><span class="rvt-keys">← → change slide · Esc close</span></div>
    </div>
    <div class="rvt-body slide-body"><div class="slide-inner">${s.html}</div></div>
    <div class="slide-dots">${slides.map((_, i) => `<span class="${i === rulesIndex ? 'on' : ''}"></span>`).join('')}</div>
  </div>`;
}

function openRules() {
  if (!rulesEl) return;
  rulesOpen = true;
  rulesIndex = 0;
  rulesEl.classList.add('show');
  renderRulesOverlay();
}

function closeRules() {
  if (!rulesOpen) return;
  rulesOpen = false;
  if (rulesEl) {
    rulesEl.classList.remove('show');
    rulesEl.innerHTML = '';
  }
}

function toggleRules() {
  if (rulesOpen) closeRules();
  else openRules();
}

function onKey(e) {
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  const k = e.key;
  if (k === 'm' || k === 'M') return toggleMute();
  if (k === 'f' || k === 'F') return toggleFullscreen();
  if (k === 'r' || k === 'R') return toggleRules();
  if (rulesOpen) {
    if (k === 'ArrowRight' || k === ' ') {
      e.preventDefault();
      rulesIndex++;
      renderRulesOverlay();
    } else if (k === 'ArrowLeft') {
      e.preventDefault();
      rulesIndex--;
      renderRulesOverlay();
    } else if (k === 'Escape') {
      closeRules();
    }
  }
}

function toggleMute() {
  if (!sound) return;
  const muted = sound.toggleMute?.();
  const btn = cornerEl?.querySelector('[data-ehl-btn="sound"]');
  if (btn) btn.textContent = muted ? '🔇' : '🔊';
}

function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}

export function waitingSlides() {
  return tvSlides();
}
export function briefingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides, briefingSlides };
