// Shared "Big Reveal" builders — the large announcement card every game uses
// for eliminations, cure results, round banners, checkpoints and winners,
// plus the stage stepper and CSS confetti used on phones and the TV.
import { esc } from '/js/shared/util.js';

const TONES = new Set(['flame', 'spot', 'mint', 'sky', 'lime', 'paper', 'plain']);

/**
 * Big reveal card.
 * @param {object} o
 * @param {'flame'|'spot'|'mint'|'sky'|'lime'|'paper'|'plain'} [o.tone]
 * @param {string} [o.kicker]  small signal label above the headline
 * @param {string} [o.tag]     mono pill on the right (round / step / timer)
 * @param {string} [o.title]   the huge display headline
 * @param {string} [o.number]  contestant number, e.g. "#4"
 * @param {string} [o.name]    contestant name
 * @param {object} [o.role]    { name, color, icon, teamLabel } — role sticker
 * @param {string} [o.sub]     supporting sentence
 * @param {string} [o.foot]    footer line
 * @param {string} [o.extra]   trusted HTML between role and sub (pips, chips)
 * @param {string} [o.fx]      'shake' | 'flash' | 'none'
 */
export function bigReveal(o = {}) {
  const tone = TONES.has(o.tone) ? o.tone : 'spot';
  const fx = o.fx === 'shake' ? ' is-shake' : '';
  const head =
    o.kicker || o.tag
      ? `<div class="br-head">${o.kicker ? `<span class="br-kicker">${esc(o.kicker)}</span>` : '<span></span>'}${
          o.tag ? `<span class="br-tag">${esc(o.tag)}</span>` : ''
        }</div>`
      : '';
  const title = o.title ? `<div class="br-title">${esc(o.title)}</div>` : '';
  const subject =
    o.number || o.name
      ? `<div class="br-subject">${o.number ? `<span class="br-num">${esc(o.number)}</span>` : ''}${
          o.name ? `<span class="br-name">${esc(o.name)}</span>` : ''
        }</div>`
      : '';
  const role = o.role
    ? `<div class="br-role" style="--rc:${esc(o.role.color || 'var(--spot)')}">
        <span class="br-role-ico" aria-hidden="true">${o.role.icon || ''}</span>
        <span class="br-role-txt"><small>${esc(o.role.teamLabel || '')}</small><b>${esc(o.role.name || '')}</b></span>
      </div>`
    : '';
  const extra = o.extra ? `<div class="br-extra">${o.extra}</div>` : '';
  const sub = o.sub ? `<p class="br-sub">${esc(o.sub)}</p>` : '';
  const foot = o.foot ? `<div class="br-foot">${esc(o.foot)}</div>` : '';
  return `<div class="big-reveal${fx}" data-tone="${tone}"><div class="br-bar" aria-hidden="true"></div><div class="br-inner">${head}${title}${subject}${role}${extra}${sub}${foot}</div></div>`;
}

/**
 * Persistent stage stepper for phone headers.
 * @param {string[]} labels  e.g. ['Draw', 'Play', 'Verdict']
 * @param {number} current   zero-based index of the active stage
 */
export function stageSteps(labels, current) {
  return `<ol class="steps" aria-label="Game stages">${labels
    .map((label, i) => {
      const cls = i === current ? 'now' : i < current ? 'done' : 'next';
      const state = i === current ? ' aria-current="step"' : '';
      return `<li class="${cls}"${state}><i>${i + 1}</i><span>${esc(label)}</span></li>`;
    })
    .join('')}</ol>`;
}

/** CSS-only confetti layer (hidden under prefers-reduced-motion). */
export function confetti(count = 36) {
  const colors = ['var(--spot)', 'var(--paper)', 'var(--lime)', 'var(--spot)', 'var(--paper)', 'var(--flame)'];
  const pieces = Array.from({ length: count }, (_, i) => {
    const x = Math.round((i * 37 + 11) % 100);
    const w = 7 + ((i * 7) % 9);
    const h = 12 + ((i * 5) % 12);
    const dur = (2.4 + ((i * 13) % 18) / 10).toFixed(2);
    const delay = (((i * 17) % 20) / 10).toFixed(2);
    const drift = ((i * 31) % 160) - 80;
    const spin = 360 + ((i * 47) % 720);
    const c = colors[i % colors.length];
    return `<i style="--x:${x}%;--w:${w}px;--h:${h}px;--c:${c};--t:${dur}s;--d:${delay}s;--drift:${drift}px;--spin:${spin}deg"></i>`;
  }).join('');
  return `<div class="fx-confetti" aria-hidden="true">${pieces}</div>`;
}
