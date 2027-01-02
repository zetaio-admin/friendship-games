// Russian Roulette (Cylinder Strategy) — TV Broadcast Stage
// Circular seated player avatars around a central rotating revolver cylinder
// with chambers A..M, live open/secret modification telemetry, and dramatic
// Host-clicked clockwise firing with metallic click & gunshot Web Audio Foley.
import { tvSlides, publicEventMeta } from './content.js';
import { esc, timerAttrs, tickCountdowns } from '/js/shared/util.js';
import { bigReveal, confetti } from '/js/shared/reveal.js';
import { avatarHTML, avatarFromRoom } from '/js/shared/avatars.js';

let root = null;
let sound = null;
let stageEl = null;
let revealEl = null;
let rulesEl = null;
let hintEl = null;
let cornerEl = null;

let payload = null;
let skew = 0;
let phase = null;
let sceneName = 'none';
let prevDrawn = new Set();

let eventsInit = false;
let lastEventId = 0;
let queue = [];
let queueRunning = false;
let showingResult = false;
let waitResolve = null;

let rulesOpen = false;
let rulesIndex = 0;

let lastTickSec = null;
let tickTimer = null;
let keyHandler = null;
let unlockHandler = null;
let prevGunDeg = 0;
let lastGunRound = 0;

const AVATAR_TONES = ['#E6A83A', '#3B82F6', '#2FB37E', '#E03C31', '#A855F7', '#F97316', '#14B8A6', '#EC4899', '#84CC16', '#6366F1', '#F59E0B', '#06B6D4'];

function initialsOf(name) {
  const parts = String(name || '?').trim().split(/\s+/).filter(Boolean);
  if (!parts.length) return '?';
  if (parts.length === 1) return parts[0].slice(0, 2).toUpperCase();
  return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
}

function mount(el, c) {
  root = el;
  sound = c.sound;
  resetAll();
  root.innerHTML = `
    <div class="rr-tv-stage" id="rr-tv-stage"></div>
    <div class="tv-reveal rr-tv-reveal" id="rr-tv-reveal" aria-live="polite"></div>
    <div class="tv-rules-overlay rr-tv-rules" id="rr-tv-rules"></div>
    <div class="tv-corner">
      <button type="button" data-rr-btn="sound" title="Mute / unmute (M)" aria-label="Mute or unmute sound">🔊</button>
      <button type="button" data-rr-btn="rules" title="How to play (R)" aria-label="Show how to play">?</button>
      <button type="button" data-rr-btn="fullscreen" title="Fullscreen (F)" aria-label="Toggle fullscreen">⛶</button>
    </div>
    <div class="tv-sound-hint" id="rr-sound-hint">🔊 Click anywhere to switch sound on</div>`;
  stageEl = root.querySelector('#rr-tv-stage');
  revealEl = root.querySelector('#rr-tv-reveal');
  rulesEl = root.querySelector('#rr-tv-rules');
  hintEl = root.querySelector('#rr-sound-hint');
  cornerEl = root.querySelector('.tv-corner');

  tickTimer = setInterval(tick, 150);
  keyHandler = (e) => onKey(e);
  window.addEventListener('keydown', keyHandler);

  cornerEl.addEventListener('click', (e) => {
    const btn = e.target.closest('[data-rr-btn]');
    if (!btn) return;
    const action = btn.dataset.rrBtn;
    if (sound?.ctx) sound.playClick?.();
    if (action === 'sound') toggleMute();
    else if (action === 'rules') toggleRules();
    else if (action === 'fullscreen') toggleFullscreen();
  });

  revealEl.addEventListener('click', () => {
    if (waitResolve) waitResolve();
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
  phase = null;
  sceneName = 'none';
  prevDrawn = new Set();
  eventsInit = false;
  lastEventId = 0;
  queue = [];
  queueRunning = false;
  showingResult = false;
  waitResolve = null;
  rulesOpen = false;
  rulesIndex = 0;
  lastTickSec = null;
  prevGunDeg = 0;
  lastGunRound = 0;
}

function unmount() {
  cancelReveal();
  if (tickTimer) clearInterval(tickTimer);
  tickTimer = null;
  if (keyHandler) window.removeEventListener('keydown', keyHandler);
  if (unlockHandler) {
    window.removeEventListener('pointerdown', unlockHandler);
    window.removeEventListener('keydown', unlockHandler);
  }
  keyHandler = null;
  unlockHandler = null;
  if (sound) sound.scene('none');
  root = null;
  stageEl = null;
  revealEl = null;
  rulesEl = null;
  hintEl = null;
  cornerEl = null;
  sound = null;
  payload = null;
}

function swapScene(name) {
  if (sceneName === name) return;
  sceneName = name;
  sound?.scene?.(name);
}

function update(p) {
  if (!root) return;
  payload = p;
  skew = p.serverNow - Date.now();
  const room = p.room;
  const view = p.view;
  if (!room || !view) return;

  if (room.phase === 'dealing') {
    handleDealing(room);
    return;
  }

  const events = view.events || [];
  if (phase !== 'playing' && phase !== 'ended') {
    const fromDeal = phase === 'dealing';
    hideReveal();
    cancelReveal();
    queue = [];
    queueRunning = false;
    showingResult = false;
    closeRules();
    phase = room.phase;
    eventsInit = true;
    lastEventId = fromDeal ? 0 : events.reduce((m, e) => Math.max(m, e.id), 0);
    if (!fromDeal && view.phase === 'ended') {
      showResult(false);
    } else {
      swapScene(view.step === 'firing' ? 'tension' : 'game');
      renderDashboard();
    }
  } else {
    phase = room.phase;
  }

  if (!eventsInit) {
    eventsInit = true;
    lastEventId = 0;
  }
  const fresh = events.filter((e) => e.id > lastEventId);
  if (fresh.length) {
    lastEventId = Math.max(...fresh.map((e) => e.id));
    queue.push(...fresh);
  }
  if (!queueRunning && !showingResult) renderDashboard();
  if (queue.length && !queueRunning) {
    processQueue();
  } else if (room.phase === 'ended' && !queueRunning && !showingResult) {
    showResult(true);
  }
}

function handleDealing(room) {
  const drawnNames = new Set(room.players.filter((x) => x.drawn).map((x) => x.name));
  if (phase !== 'dealing') {
    hideReveal();
    cancelReveal();
    queue = [];
    queueRunning = false;
    showingResult = false;
    closeRules();
    eventsInit = false;
    lastEventId = 0;
    phase = 'dealing';
    prevDrawn = new Set();
    swapScene('deal');
    sound?.playAlert?.();
    renderDealing(room, new Set());
    prevDrawn = drawnNames;
    return;
  }
  const newly = new Set([...drawnNames].filter((n) => !prevDrawn.has(n)));
  for (const _ of newly) sound?.playDraw?.();
  if (drawnNames.size === room.players.length && prevDrawn.size < room.players.length) sound?.playAllDrawn?.();
  prevDrawn = drawnNames;
  renderDealing(room, newly);
}

function renderDealing(room, newly) {
  if (!stageEl) return;
  const players = room.players || [];
  const drawn = players.filter((p) => p.drawn).length;
  const total = players.length;
  const all = total > 0 && drawn === total;
  const waitingOn = players.filter((p) => !p.drawn).map((p) => p.name);
  stageEl.innerHTML = `
    <div class="rr-tv-deal">
      <header class="rr-deal-head">
        <div class="rr-eyebrow">RUSSIAN ROULETTE · THE DRAW</div>
        <h1 class="rr-deal-title">DRAW YOUR <em>SEAT NUMBER</em></h1>
        <p class="rr-deal-sub">Tap the card on your phone to draw Seat #1–#${total}. Chamber A starts aimed at #1, B at #2, clockwise around the gun.</p>
      </header>
      <div class="rr-deal-grid">
        ${players
          .map(
            (p) => `
          <div class="rr-dcard ${p.drawn ? 'drawn' : ''} ${newly.has(p.name) ? 'just' : ''}">
            <div class="rr-dcard-face">${avatarHTML(avatarFromRoom(payload?.room, p), { size: 44, animated: true, decorative: true })}</div>
            <div class="rr-dcard-name">${esc(p.name)}</div>
            <div class="rr-dcard-st">${p.drawn ? 'SEATED' : 'DRAWING…'}</div>
          </div>`,
          )
          .join('')}
      </div>
      <div class="rr-deal-foot ${all ? 'all' : ''}">
        <b>${drawn} / ${total}</b>
        <span>${all ? 'ALL SEATS DRAWN — WAITING FOR HOST TO LOAD ROUND 1' : `WAITING FOR: ${esc(waitingOn.join(' · '))}`}</span>
      </div>
    </div>`;
}

// ---------------------------------------------------------------------------
// Circular Table + Central Revolver SVG Renderer
// ---------------------------------------------------------------------------

function buildCircularArenaHTML(v) {
  const allActive = (v.players || []).filter((p) => !p.excluded);
  const cyl = v.cylinder;
  const m = cyl?.total || 0;
  const rotOffset = cyl?.publicRotationOffset || 0;
  const stepAngle = m > 0 ? 360 / m : 60;
  const cylinderDeg = rotOffset * stepAngle;

  // Map each player's round shot result if already fired this round
  const shotByPlayer = new Map();
  for (const r of cyl?.firingResults || []) {
    shotByPlayer.set(r.playerId, r);
  }

  // Eliminated players leave the circle and stay in the Eliminated side panel!
  // During 'firing', keep this round's seated ring geometry stable (previous rounds' deaths are already gone;
  // a player shot earlier in the same firing pass leaves an empty vacated slot while moving to the side panel).
  const players =
    v.step === 'firing'
      ? allActive
          .filter((p) => p.roundSeatIdx !== null && p.roundSeatIdx !== undefined)
          .sort((a, b) => a.roundSeatIdx - b.roundSeatIdx)
      : allActive.filter((p) => p.alive);
  const n = players.length;

  // Compute seat angle for every circle player (clockwise starting at 12 o'clock = -90deg)
  const seatAngleMap = new Map();
  players.forEach((p, i) => {
    const deg = (i / Math.max(1, n)) * 360;
    seatAngleMap.set(p.id, deg);
  });

  // Determine which seat the central revolver muzzle is currently pointing toward
  let muzzleDeg = 0;
  let muzzleActive = false;
  const firingSubstep = cyl?.firingSubstep || 'ready';
  const latestShot = cyl?.latestShot || null;
  if (v.step === 'firing') {
    if (firingSubstep === 'result' && latestShot) {
      muzzleDeg = seatAngleMap.get(latestShot.playerId) ?? 0;
      muzzleActive = true;
    } else if (cyl?.nextTarget) {
      muzzleDeg = seatAngleMap.get(cyl.nextTarget.id) ?? 0;
      muzzleActive = true;
    }
  } else if (v.step === 'modify' && v.currentPlayer) {
    muzzleDeg = seatAngleMap.get(v.currentPlayer.id) ?? 0;
    muzzleActive = true;
  }

  // Keep continuous clockwise rotation during firing so the gun never snaps backward across 360->0
  if (v.round !== lastGunRound) {
    lastGunRound = v.round;
    prevGunDeg = muzzleDeg;
  }
  let targetGunDeg = muzzleDeg;
  if (v.step === 'firing') {
    while (targetGunDeg < prevGunDeg - 1) targetGunDeg += 360;
    if (targetGunDeg - prevGunDeg > 360) targetGunDeg -= 360;
  }
  const startGunDeg = v.step === 'firing' ? prevGunDeg : targetGunDeg;
  prevGunDeg = targetGunDeg;

  // Render SVG cylinder chambers A..M rotated by cylinderDeg
  const chamberRadius = m >= 9 ? 54 : 50;
  const chamberDotR = m >= 10 ? 11 : m >= 7 ? 13 : 15;
  const chamberNodes = (cyl?.chambers || [])
    .map((ch, idx) => {
      // Chamber i sits at angle (idx / M) * 360 - 90deg inside the rotating cylinder group
      const rad = ((idx / Math.max(1, m)) * 360 - 90) * (Math.PI / 180);
      const cx = 100 + Math.cos(rad) * chamberRadius;
      const cy = 100 + Math.sin(rad) * chamberRadius;
      // Chamber status is NEVER shown on TV until that chamber is actually fired!
      const st = ch.fired ? `fired-${ch.outcome}` : 'unknown';
      const fill =
        st === 'fired-live'
          ? '#E03C31'
          : st === 'fired-blank'
            ? '#2FB37E'
            : '#1F1C19';
      const stroke =
        st === 'fired-live'
          ? '#FF7B72'
          : st === 'fired-blank'
            ? '#6EE7B7'
            : 'rgba(244,239,228,0.34)';
      // Counter-rotate letter so A, B, C... stay upright!
      return `
        <g transform="translate(${cx.toFixed(1)}, ${cy.toFixed(1)}) rotate(${(-cylinderDeg).toFixed(1)})">
          <circle r="${chamberDotR}" fill="${fill}" stroke="${stroke}" stroke-width="2" />
          <text y="1" text-anchor="middle" dominant-baseline="central" fill="#F4EFE4" font-family="IBM Plex Mono, monospace" font-weight="700" font-size="${m >= 10 ? 10 : 12}">${esc(ch.label)}</text>
        </g>`;
    })
    .join('');

  // Render seated player avatars around the outer ring (radius ~41.5% of arena container)
  const seatCards = players
    .map((p, i) => {
      const deg = (i / Math.max(1, n)) * 360;
      const rad = (deg - 90) * (Math.PI / 180);
      const xPct = 50 + Math.cos(rad) * 41.5;
      const yPct = 50 + Math.sin(rad) * 41.5;
      const shot = shotByPlayer.get(p.id) || null;
      const isJustShotLive =
        v.step === 'firing' && firingSubstep === 'result' && latestShot?.playerId === p.id && latestShot?.outcome === 'live';
      // Once the gun has moved past someone eliminated earlier this firing pass, vacate their circle seat cleanly
      if (!p.alive && !isJustShotLive) {
        return `
          <div class="rr-seat-node is-vacated" style="left:${xPct.toFixed(2)}%;top:${yPct.toFixed(2)}%">
            <div class="rr-vacated-ring" aria-label="Seat #${p.number} vacated">OUT</div>
          </div>`;
      }
      const color = AVATAR_TONES[(p.number - 1) % AVATAR_TONES.length];
      const classes = [
        'rr-seat-node',
        p.alive ? 'is-alive' : 'is-dead',
        p.isCurrentTurn ? 'is-turn' : '',
        p.isFiringTarget ? 'is-target' : '',
        shot ? `shot-${shot.outcome}` : '',
      ]
        .filter(Boolean)
        .join(' ');
      const chBadge = p.pointedChamberLabel
        ? `<span class="rr-seat-ch" title="Chamber currently aligned">${esc(p.pointedChamberLabel)}</span>`
        : '';
      const isActiveAim = v.step === 'firing' && cyl?.firingActive && firingSubstep === 'aiming' && p.isFiringTarget;
      const statusTag = shot
        ? shot.outcome === 'live'
          ? `<span class="rr-seat-tag is-bang">BANG · ${esc(shot.chamberLabel)}</span>`
          : `<span class="rr-seat-tag is-safe">CLICK · ${esc(shot.chamberLabel)}</span>`
        : isActiveAim
          ? '<span class="rr-seat-tag is-aim">AIMING</span>'
          : p.isCurrentTurn
            ? '<span class="rr-seat-tag is-turn">TURN</span>'
            : '';
      return `
        <div class="${classes}" style="left:${xPct.toFixed(2)}%;top:${yPct.toFixed(2)}%">
          <div class="rr-avatar" style="--av:${color}">
            ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 52, animated: p.alive, dead: !p.alive, decorative: true })}
            <span class="rr-av-num">#${p.number}</span>
            ${chBadge}
          </div>
          <div class="rr-seat-name">${esc(p.name)}</div>
          ${statusTag}
        </div>`;
    })
    .join('');

  const isFiring = v.step === 'firing';
  const isBangBeat = isFiring && firingSubstep === 'result' && latestShot?.outcome === 'live';
  const isClickBeat = isFiring && firingSubstep === 'result' && latestShot?.outcome === 'blank';
  const isAimBeat = isFiring && firingSubstep === 'aiming';

  const centerHubSvg = isFiring
    ? `
        <svg class="rr-gun-svg rr-revolver-svg ${isBangBeat ? 'is-bang' : isClickBeat ? 'is-click' : isAimBeat ? 'is-aiming' : 'is-ready'}" viewBox="0 0 240 240" aria-label="Revolver aiming clockwise">
          <defs>
            <linearGradient id="rrBarrelSteel" x1="0%" y1="0%" x2="100%" y2="0%">
              <stop offset="0%" stop-color="#221F1C" />
              <stop offset="35%" stop-color="#6B655D" />
              <stop offset="55%" stop-color="#9A9389" />
              <stop offset="100%" stop-color="#2B2723" />
            </linearGradient>
            <linearGradient id="rrGripWood" x1="0%" y1="0%" x2="100%" y2="100%">
              <stop offset="0%" stop-color="#7C4A26" />
              <stop offset="50%" stop-color="#4A2A14" />
              <stop offset="100%" stop-color="#241309" />
            </linearGradient>
            <radialGradient id="rrMuzzleGlow" cx="50%" cy="50%" r="50%">
              <stop offset="0%" stop-color="#FFF7C2" />
              <stop offset="40%" stop-color="#FF9D2E" />
              <stop offset="78%" stop-color="#E03C31" />
              <stop offset="100%" stop-color="rgba(224,60,49,0)" />
            </radialGradient>
            <radialGradient id="rrFrameSteel" cx="50%" cy="45%" r="58%">
              <stop offset="0%" stop-color="#3E3A34" />
              <stop offset="100%" stop-color="#171513" />
            </radialGradient>
          </defs>

          <!-- Faint outer reference compass ring -->
          <circle cx="120" cy="120" r="106" fill="none" stroke="rgba(224,60,49,0.22)" stroke-width="1.5" stroke-dasharray="4 6" />

          <!-- Rotating Full Top-Down Revolver pointing at 12 o'clock (0deg) -->
          <g class="rr-revolver-rot" data-start-deg="${startGunDeg.toFixed(1)}" data-target-deg="${targetGunDeg.toFixed(1)}" style="transform: rotate(${startGunDeg.toFixed(1)}deg); transform-origin: 120px 120px;">
            <g class="rr-revolver-recoil">
              <!-- Pulsing laser sight beam when rotating/aiming -->
              ${
                isAimBeat
                  ? `<line x1="120" y1="22" x2="120" y2="0" stroke="#FF4A3F" stroke-width="2.5" stroke-dasharray="4 3" class="rr-laser" />`
                  : ''
              }

              <!-- Muzzle flash blast on BANG! -->
              ${
                isBangBeat
                  ? `<g class="rr-muzzle-flash">
                      <circle cx="120" cy="14" r="24" fill="url(#rrMuzzleGlow)" />
                      <polygon points="120,0 113,17 98,10 110,24 120,18 130,24 142,10 127,17" fill="#FFF4B8" />
                    </g>`
                  : ''
              }

              <!-- Relief metallic glint on CLICK -->
              ${
                isClickBeat
                  ? `<g class="rr-click-spark">
                      <circle cx="120" cy="120" r="36" fill="none" stroke="#6EE7B7" stroke-width="3" opacity="0.85" />
                      <polygon points="120,16 116,24 124,24" fill="#6EE7B7" />
                    </g>`
                  : ''
              }

              <!-- Front sight & Steel Barrel -->
              <rect x="118.2" y="20" width="3.6" height="10" rx="1.5" fill="#E03C31" />
              <rect x="111" y="24" width="18" height="62" rx="4" fill="url(#rrBarrelSteel)" stroke="#12100E" stroke-width="1.5" />
              <!-- Ventilated barrel top rib -->
              <rect x="117" y="28" width="6" height="52" rx="1.5" fill="#23201D" opacity="0.72" />
              <line x1="120" y1="32" x2="120" y2="76" stroke="rgba(244,239,228,0.28)" stroke-width="1" stroke-dasharray="4 4" />

              <!-- Receiver frame -->
              <rect x="97" y="80" width="46" height="72" rx="12" fill="url(#rrFrameSteel)" stroke="#E6A83A" stroke-opacity="0.55" stroke-width="1.8" />

              <!-- Fluted Cylinder housed right inside the revolver frame -->
              <circle cx="120" cy="116" r="28" fill="#181614" stroke="#E6A83A" stroke-width="2" />
              <g style="transform: rotate(${cylinderDeg.toFixed(1)}deg); transform-origin: 120px 116px;">
                ${(cyl?.chambers || [])
                  .map((ch, idx) => {
                    const rad = ((idx / Math.max(1, m)) * 360 - 90) * (Math.PI / 180);
                    const cx = 120 + Math.cos(rad) * 18;
                    const cy = 116 + Math.sin(rad) * 18;
                    const fill =
                      ch.outcome === 'live' || ch.publicState === 'live'
                        ? '#E03C31'
                        : ch.outcome === 'blank' || ch.publicState === 'blank'
                          ? '#2FB37E'
                          : '#302B26';
                    return `<circle cx="${cx.toFixed(1)}" cy="${cy.toFixed(1)}" r="${m >= 9 ? 4.2 : 5.4}" fill="${fill}" stroke="#F4EFE4" stroke-opacity="0.5" stroke-width="1" />`;
                  })
                  .join('')}
              </g>
              <circle cx="120" cy="116" r="6" fill="#0C0B0A" stroke="#E6A83A" stroke-width="1.5" />

              <!-- Trigger Guard & Hammer -->
              <ellipse cx="120" cy="160" rx="15" ry="11" fill="none" stroke="#6B655D" stroke-width="3" />
              <rect x="116" y="150" width="8" height="14" rx="3" fill="${isAimBeat ? '#E03C31' : '#E6A83A'}" />

              <!-- Wood & Brass Revolver Grip -->
              <path d="M107 166 Q104 206 112 220 Q120 225 128 220 Q136 206 133 166 Z" fill="url(#rrGripWood)" stroke="#E6A83A" stroke-opacity="0.5" stroke-width="1.6" />
              <circle cx="120" cy="196" r="4" fill="#E6A83A" opacity="0.75" />
            </g>
          </g>
        </svg>`
    : `
        <svg class="rr-gun-svg" viewBox="0 0 200 200" aria-label="Revolver cylinder with ${m} chambers">
          <defs>
            <radialGradient id="rrSteel" cx="50%" cy="45%" r="55%">
              <stop offset="0%" stop-color="#35312C" />
              <stop offset="100%" stop-color="#141210" />
            </radialGradient>
          </defs>
          <!-- Rotating pointer aimed at active seat -->
          <g class="rr-muzzle-grp ${muzzleActive ? 'is-on' : ''}" style="transform: rotate(${muzzleDeg.toFixed(1)}deg); transform-origin: 100px 100px;">
            <rect x="95" y="4" width="10" height="32" rx="3" fill="#E6A83A" />
            <polygon points="100,0 92,11 108,11" fill="#F6C76B" />
          </g>
          <!-- Revolver cylinder body -->
          <circle cx="100" cy="100" r="76" fill="url(#rrSteel)" stroke="rgba(230,168,58,0.45)" stroke-width="2.5" />
          <g class="rr-cyl-wheel" style="transform: rotate(${cylinderDeg.toFixed(1)}deg); transform-origin: 100px 100px;">
            ${chamberNodes}
          </g>
          <!-- Center axle -->
          <circle cx="100" cy="100" r="17" fill="#0C0B0A" stroke="#E6A83A" stroke-width="2" />
          <text x="100" y="96" text-anchor="middle" fill="#E6A83A" font-family="IBM Plex Mono, monospace" font-weight="700" font-size="11">${cyl?.bulletsLoaded ?? 0}🔫</text>
          <text x="100" y="109" text-anchor="middle" fill="#B7AEA0" font-family="IBM Plex Mono, monospace" font-weight="600" font-size="8">${m} CH</text>
        </svg>`;

  // Floating broadcast callout at bottom of arena during live firing so gun stays 100% visible!
  let firingCalloutHtml = '';
  if (isFiring) {
    if (!cyl?.firingActive || firingSubstep === 'ready') {
      firingCalloutHtml = `<div class="rr-fire-callout is-ready"><b>REVOLVER LOCKED</b><span>Waiting for Host to start clockwise firing (#1 → #${m})</span></div>`;
    } else if (firingSubstep === 'aiming' && cyl?.nextTarget) {
      firingCalloutHtml = `<div class="rr-fire-callout is-aim"><b>AIMING AT #${cyl.nextTarget.number} ${esc(cyl.nextTarget.name)}</b><span>Barrel rotating into position…</span></div>`;
    } else if (firingSubstep === 'result' && latestShot) {
      firingCalloutHtml =
        latestShot.outcome === 'live'
          ? `<div class="rr-fire-callout is-bang"><b>💥 BANG! #${latestShot.playerNumber} ${esc(latestShot.playerName)} ELIMINATED</b><span>Chamber ${esc(latestShot.chamberLabel)} held a LIVE bullet!</span></div>`
          : `<div class="rr-fire-callout is-click"><b>✓ CLICK! #${latestShot.playerNumber} ${esc(latestShot.playerName)} SURVIVES</b><span>Chamber ${esc(latestShot.chamberLabel)} was BLANK!</span></div>`;
    }
  }

  return `
    <div class="rr-arena ${isFiring ? 'is-firing' : ''} ${isBangBeat ? 'is-bang-shake' : ''}">
      <div class="rr-table-ring" aria-hidden="true"></div>
      <div class="rr-gun-hub ${isFiring ? 'is-revolver' : ''}">
        ${centerHubSvg}
        ${
          v.step === 'modify' && cyl?.secretChangesCount > 0
            ? `<div class="rr-secret-pill">${cyl.secretChangesCount} secret move${cyl.secretChangesCount === 1 ? '' : 's'} hidden</div>`
            : isFiring
              ? `<div class="rr-secret-pill is-fire">${cyl?.firingActive ? `AUTO-FIRING · ${cyl.shotsCompleted}/${m}` : 'HOST READY TO FIRE'}</div>`
              : ''
        }
      </div>
      ${seatCards}
      ${firingCalloutHtml}
    </div>`;
}

function renderDashboard() {
  if (!stageEl || !payload) return;
  const v = payload.view;
  if (!v || v.phase === 'dealing' || v.phase === 'ended') return;
  const cyl = v.cylinder;
  const t = v.timer || {};
  const passLabel =
    v.step === 'firing'
      ? `FIRING CLOCKWISE (${(cyl?.firingIndex ?? 0) + 1}/${cyl?.firingTotal ?? 0})`
      : v.step === 'round_end'
        ? `ROUND ${v.round} COMPLETE`
        : v.pass === 2
          ? `PASS 2 · #N → #1 (TURN ${v.turnNumber}/${v.turnTotal})`
          : `PASS 1 · #1 → #N (TURN ${v.turnNumber}/${v.turnTotal})`;

  let headline = '';
  if (v.step === 'modify' && v.currentPlayer) {
    headline = `#${v.currentPlayer.number} ${v.currentPlayer.name}’S TURN — PEEK, ROTATE, OR MOVE BULLET`;
  } else if (v.step === 'firing') {
    if (!cyl?.firingActive || cyl.firingSubstep === 'ready') {
      headline = `HOST: PRESS START FIRING TO ROTATE & FIRE CLOCKWISE (#1 → #${cyl?.total ?? 0})`;
    } else if (cyl.firingSubstep === 'aiming' && cyl.nextTarget) {
      headline = `REVOLVER ROTATING ONTO #${cyl.nextTarget.number} ${cyl.nextTarget.name}…`;
    } else if (cyl.latestShot) {
      headline =
        cyl.latestShot.outcome === 'live'
          ? `BANG! CHAMBER ${cyl.latestShot.chamberLabel} ELIMINATED #${cyl.latestShot.playerNumber} ${cyl.latestShot.playerName}`
          : `CLICK! CHAMBER ${cyl.latestShot.chamberLabel} SPARED #${cyl.latestShot.playerNumber} ${cyl.latestShot.playerName}`;
    }
  } else if (v.step === 'round_end') {
    headline = `ROUND ${v.round} OVER — WAITING FOR HOST TO LOAD ROUND ${v.nextRound}`;
  }

  const recentFeed = (v.events || [])
    .slice(-10)
    .reverse()
    .map((ev) => {
      const m = publicEventMeta(ev);
      if (!m) return '';
      return `<div class="rr-feed-row tone-${esc(m.tone)}">
        <span class="rr-feed-badge">${esc(m.badge)}</span>
        <div class="rr-feed-txt"><b>${esc(m.title)}</b><span>${esc(m.sub)}</span></div>
      </div>`;
    })
    .filter(Boolean)
    .join('');

  const eliminatedPlayers = (v.players || [])
    .filter((p) => !p.excluded && !p.alive)
    .sort((a, b) => (a.deathRound ?? 99) - (b.deathRound ?? 99) || a.number - b.number);

  const eliminatedHtml = eliminatedPlayers.length
    ? `<div class="rr-elim-box">
        <div class="rr-rail-head"><h3>ELIMINATED</h3><span>${eliminatedPlayers.length} out of circle</span></div>
        <div class="rr-elim-list">
          ${eliminatedPlayers
            .map((p) => {
              const color = AVATAR_TONES[(p.number - 1) % AVATAR_TONES.length];
              return `<div class="rr-elim-chip">
                ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 28, animated: false, dead: true, decorative: true })}
                <span class="rr-elim-who"><b>#${p.number} ${esc(p.name)}</b><small>Out Rd ${p.deathRound ?? v.round}</small></span>
              </div>`;
            })
            .join('')}
        </div>
      </div>`
    : '';

  stageEl.innerHTML = `
    <div class="rr-tv-dash ${v.step === 'firing' ? 'is-firing' : ''}">
      <header class="rr-tv-top">
        <div class="rr-tv-brand">
          <span class="rr-tv-mark" aria-hidden="true">◎</span>
          <div>
            <div class="rr-tv-title">RUSSIAN ROULETTE</div>
            <div class="rr-tv-sub">ROUND ${v.round} · ${cyl?.bulletsLoaded ?? 0} BULLET${cyl?.bulletsLoaded === 1 ? '' : 'S'} IN ${cyl?.total ?? 0} CHAMBERS</div>
          </div>
        </div>
        <div class="rr-tv-phase-pill">${esc(passLabel)}</div>
        <div class="rr-tv-timer ${t.paused ? 'paused' : ''} ${v.step !== 'modify' ? 'waiting' : ''}">
          <div class="time" ${timerAttrs(t, v.roundMs, skew)}>--:--</div>
          <div class="lbl">${v.step === 'firing' ? 'HOST FIRE' : v.step === 'round_end' ? 'RELOAD' : t.paused ? 'PAUSED' : 'TURN LEFT'}</div>
        </div>
      </header>
      <div class="rr-tv-banner ${v.step === 'firing' ? 'is-fire' : ''}">
        <span class="rr-bn-kicker">ON STAGE</span>
        <b>${esc(headline)}</b>
      </div>
      <div class="rr-tv-body">
        <section class="rr-tv-arena-wrap">${buildCircularArenaHTML(v)}</section>
        <aside class="rr-tv-rail">
          ${eliminatedHtml}
          <div class="rr-rail-box">
            <div class="rr-rail-head"><h3>TABLE LOG</h3><span>Open &amp; Firing</span></div>
            <div class="rr-feed">${recentFeed || '<div class="rr-feed-empty">Round started — waiting for Seat #1…</div>'}</div>
          </div>
          <div class="rr-rail-legend">
            <div><i class="dot live"></i><span>Fired BANG (LIVE)</span></div>
            <div><i class="dot blank"></i><span>Fired CLICK (BLANK)</span></div>
            <div><i class="dot unk"></i><span>Unfired Chamber (Hidden)</span></div>
          </div>
        </aside>
      </div>
    </div>`;
  tickCountdowns(stageEl, skew);
  // Trigger smooth clockwise CSS rotation of the revolver barrel after mount
  const revEl = stageEl.querySelector('.rr-revolver-rot');
  if (revEl && revEl.dataset.targetDeg !== revEl.dataset.startDeg) {
    const tgt = revEl.dataset.targetDeg;
    requestAnimationFrame(() => {
      requestAnimationFrame(() => {
        if (revEl.isConnected) revEl.style.transform = `rotate(${tgt}deg)`;
      });
    });
  }
}

// ---------------------------------------------------------------------------
// Reveal Queue & Sound Effects
// ---------------------------------------------------------------------------

function showReveal(html, { tone = '', fx = '' } = {}) {
  if (!revealEl) return;
  revealEl.className = 'tv-reveal rr-tv-reveal';
  if (tone) revealEl.dataset.tone = tone;
  else delete revealEl.dataset.tone;
  void revealEl.offsetWidth;
  revealEl.className = `tv-reveal rr-tv-reveal show${fx === 'shake' ? ' is-shake' : ''}`;
  revealEl.innerHTML = `<div class="rv-wrap">${html}<div class="rv-skip">Tap or press Space to continue</div></div>`;
}

function hideReveal() {
  if (!revealEl) return;
  revealEl.className = 'tv-reveal rr-tv-reveal';
  delete revealEl.dataset.tone;
  revealEl.innerHTML = '';
}

function wait(ms) {
  return new Promise((resolve) => {
    const done = () => {
      clearTimeout(timer);
      if (waitResolve === done) waitResolve = null;
      resolve();
    };
    const timer = setTimeout(done, ms);
    waitResolve = done;
  });
}

function cancelReveal() {
  if (waitResolve) waitResolve();
  waitResolve = null;
}

async function processQueue() {
  if (queueRunning) return;
  queueRunning = true;
  try {
    while (queue.length) {
      if (!root || !payload) break;
      const ev = queue.shift();
      await handleEvent(ev);
    }
  } catch (err) {
    console.error('[russian-roulette tv] reveal failed', err);
  } finally {
    queueRunning = false;
  }
  if (!root || !payload) return;
  if (payload.room?.phase === 'ended') {
    if (!showingResult) showResult(true);
  } else {
    hideReveal();
    renderDashboard();
    swapScene(payload.view?.step === 'firing' ? 'tension' : 'game');
  }
}

async function handleEvent(ev) {
  if (ev.type === 'round_started') {
    sound?.playCylinderSpin?.();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: `ROUND ${ev.round} · CYLINDER LOADED`,
        title: `${ev.bullets} BULLET${ev.bullets === 1 ? '' : 'S'} IN ${ev.chambers} CHAMBERS`,
        sub: `Chamber A points at #1, B at #2… Take turns #1→#${ev.chambers} and back #${ev.chambers}→#1!`,
        foot: '1 Free Open Move + 1 Free Secret Move each round',
      }),
      { tone: 'spot' },
    );
    await wait(4200);
    return;
  }
  if (ev.type === 'open_rotate') {
    sound?.playCylinderSpin?.();
    renderDashboard();
    const dirLabel = ev.direction === 'cw' ? 'CLOCKWISE ↻' : 'ANTICLOCKWISE ↺';
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: `OPEN ROTATE · #${ev.actorNumber} ${ev.actorName}`,
        title: `ROTATED 1 STEP ${dirLabel}`,
        sub: 'Cylinder alignment shifted publicly around the table.',
      }),
      { tone: 'spot' },
    );
    await wait(3800);
    return;
  }
  if (ev.type === 'open_move_bullet') {
    sound?.playGunPass?.();
    renderDashboard();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: `OPEN BULLET SHIFT · #${ev.actorNumber} ${ev.actorName}`,
        title: `SHIFTED CHAMBER ${ev.fromLabel} → ${ev.toLabel}`,
        sub: `Only #${ev.actorNumber} ${ev.actorName} sees whether a bullet moved on their phone.`,
        foot: 'Chamber state stays hidden on TV — talk it out!',
      }),
      { tone: 'spot' },
    );
    await wait(4400);
    return;
  }
  if (ev.type === 'open_peek') {
    sound?.playCardFlip?.();
    const chList = (ev.chambers || []).map((c) => `Chamber ${c}`).join(' & ');
    showReveal(
      bigReveal({
        tone: 'sky',
        kicker: `OPEN PEEK · #${ev.actorNumber} ${ev.actorName}`,
        title: `CHECKED ${chList.toUpperCase()}`,
        sub: `Only #${ev.actorNumber} ${ev.actorName} sees the answer on their phone.`,
        foot: 'Chamber state stays hidden on TV — talk it out!',
      }),
      { tone: 'sky' },
    );
    await wait(4600);
    return;
  }
  if (ev.type === 'extra_open_bought') {
    sound?.playSelect?.();
    renderDashboard();
    showReveal(
      bigReveal({
        tone: 'spot',
        kicker: `EXTRA MOVE · #${ev.actorNumber} ${ev.actorName}`,
        title: 'BOUGHT +1 OPEN MOVE',
        sub: `Costs ${ev.cost ?? 1} game point (deducted at game end).`,
      }),
      { tone: 'spot' },
    );
    await wait(3400);
    return;
  }
  if (ev.type === 'secret_move') {
    sound?.playWhisperPing?.();
    renderDashboard();
    showReveal(
      bigReveal({
        tone: 'sky',
        kicker: `SECRET MOVE · #${ev.actorNumber} ${ev.actorName}`,
        title: 'MADE A SECRET MOVE',
        sub: 'Peek, rotate, or bullet shift — hidden from the entire table.',
      }),
      { tone: 'sky' },
    );
    await wait(3200);
    return;
  }
  if (ev.type === 'firing_started') {
    swapScene('tension');
    sound?.playCylinderSpin?.();
    renderDashboard();
    showReveal(
      bigReveal({
        tone: 'flame',
        kicker: `ROUND ${ev.round} · MODIFICATIONS LOCKED`,
        title: 'THE REVOLVER IS LOADED',
        sub: `Host presses Start Firing — the gun will rotate clockwise from #${ev.firstTargetNumber} ${ev.firstTargetName} and fire automatically!`,
        foot: 'Eyes on the gun…',
      }),
      { tone: 'flame' },
    );
    await wait(4200);
    return;
  }
  if (ev.type === 'firing_aim') {
    swapScene('tension');
    hideReveal();
    sound?.playCylinderSpin?.();
    setTimeout(() => {
      if (root && payload?.view?.step === 'firing' && payload?.view?.cylinder?.firingSubstep === 'aiming') {
        sound?.playRevolverCock?.();
      }
    }, 850);
    renderDashboard();
    return;
  }
  if (ev.type === 'shot_blank') {
    hideReveal();
    sound?.playDryClick?.();
    renderDashboard();
    return;
  }
  if (ev.type === 'shot_live') {
    hideReveal();
    sound?.playGunshot?.();
    renderDashboard();
    return;
  }
  if (ev.type === 'round_ended') {
    sound?.playCheckpoint?.();
    renderDashboard();
    return;
  }
}

function showResult(withSound) {
  if (!revealEl || !payload) return;
  const res = payload.view?.result;
  if (!res) return;
  showingResult = true;
  swapScene('result');
  cancelReveal();
  revealEl.className = 'tv-reveal rr-tv-reveal show result';
  delete revealEl.dataset.tone;
  const rows = (res.players || [])
    .map(
      (p) => `<div class="rr-end-row ${p.rank === 1 ? 'champ' : ''}">
        <span class="rk">#${p.rank}</span>
        ${avatarHTML(avatarFromRoom(payload?.room, p), { size: 32, animated: true, dead: !p.alive, decorative: true })}
        <span class="who"><b>#${p.number} ${esc(p.name)}</b><small>${esc(p.detail)}</small></span>
        <span class="delta ${p.points > 0 ? 'pos' : p.points < 0 ? 'neg' : ''}">${p.points > 0 ? '+' : ''}${p.points}<small>◆ GEMS</small></span>
      </div>`,
    )
    .join('');
  revealEl.innerHTML = `<div class="rr-tv-result-wrap">
    ${confetti(42)}
    <div class="rr-tv-result">
      <div class="rr-eyebrow">RUSSIAN ROULETTE · FINAL SETTLEMENT</div>
      <h1>${esc(res.headline)}</h1>
      <p>${esc(res.subline)} · All Open &amp; Secret move costs deducted.</p>
      <div class="rr-end-list">${rows}</div>
    </div>
  </div>`;
  if (withSound) sound?.playWin?.();
}

// ---------------------------------------------------------------------------
// Rules Overlay, Keyboard & Ticker
// ---------------------------------------------------------------------------

function openRules() {
  if (!payload) return;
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
function renderRulesOverlay() {
  if (!rulesEl) return;
  const slides = tvSlides();
  rulesIndex = ((rulesIndex % slides.length) + slides.length) % slides.length;
  const s = slides[rulesIndex];
  rulesEl.innerHTML = `<div class="rvt">
    <div class="rvt-top">
      <div><div class="slide-kicker">${esc(s.kicker)}</div><h2 class="slide-title">${esc(s.title)}</h2></div>
      <div class="rvt-nav"><span>${rulesIndex + 1} / ${slides.length}</span><span class="rvt-keys">← → change · Esc close</span></div>
    </div>
    <div class="rvt-body slide-body"><div class="slide-inner">${s.html}</div></div>
  </div>`;
}
function onKey(e) {
  if (e.target && /INPUT|TEXTAREA|SELECT/.test(e.target.tagName)) return;
  if (e.key === 'm' || e.key === 'M') return toggleMute();
  if (e.key === 'f' || e.key === 'F') return toggleFullscreen();
  if (e.key === 'r' || e.key === 'R') return toggleRules();
  if (rulesOpen) {
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); rulesIndex++; renderRulesOverlay(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); rulesIndex--; renderRulesOverlay(); }
    else if (e.key === 'Escape') closeRules();
    return;
  }
  if ((e.key === ' ' || e.key === 'Enter') && waitResolve) {
    e.preventDefault();
    waitResolve();
  }
}
function toggleMute() {
  if (!sound) return;
  const muted = sound.toggleMute();
  const btn = cornerEl?.querySelector('[data-rr-btn="sound"]');
  if (btn) btn.textContent = muted ? '🔇' : '🔊';
}
function toggleFullscreen() {
  try {
    if (!document.fullscreenElement) document.documentElement.requestFullscreen?.();
    else document.exitFullscreen?.();
  } catch {}
}
function tick() {
  if (!root) return;
  if (stageEl) tickCountdowns(stageEl, skew);
  const v = payload?.view;
  if (!v || v.phase !== 'playing' || v.step !== 'modify' || showingResult || queueRunning) {
    lastTickSec = null;
    return;
  }
  const t = v.timer;
  if (!t || t.paused || !t.endsAt) {
    lastTickSec = null;
    return;
  }
  const sec = Math.ceil((t.endsAt - (Date.now() + skew)) / 1000);
  if (sec <= 5 && sec > 0 && sec !== lastTickSec) {
    lastTickSec = sec;
    sound?.playTick?.(sec);
  }
}

export function waitingSlides() {
  return tvSlides();
}

export default { mount, update, unmount, waitingSlides };
