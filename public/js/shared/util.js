// Shared browser helpers (kept dependency-free so every game module can import it).

export function esc(value) {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/** mm:ss from milliseconds (rounds up so a 30:00 timer starts at 30:00 and ends at 0:00). */
export function fmtTime(ms) {
  const total = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(total / 60);
  const s = total % 60;
  return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
}

export function clamp(n, min, max) {
  return Math.min(max, Math.max(min, n));
}

export function plural(n, one, many) {
  return n === 1 ? one : many || one + 's';
}

/** Apply [data-deadline] / [data-paused-timer] elements' countdown text & progress. */
export function tickCountdowns(root, _skewMs = 0) {
  // data-deadline already has the server clock skew subtracted (see timerAttrs),
  // so compare against the local clock directly.
  const now = Date.now();
  for (const el of root.querySelectorAll('[data-deadline]')) {
    if (el.dataset.idle === '1') {
      if (el.textContent !== '--:--') el.textContent = '--:--';
      el.classList.remove('urgent', 'ended');
      continue;
    }
    const deadline = Number(el.dataset.deadline);
    const paused = el.dataset.paused === '1';
    const remaining = Number(el.dataset.remaining) || 0;
    const roundMs = Number(el.dataset.roundms) || 0;
    let ms;
    if (paused) ms = remaining;
    else ms = Math.max(0, deadline - now);
    const text = fmtTime(ms);
    if (el.textContent !== text) el.textContent = text;
    el.classList.toggle('urgent', !paused && ms <= 60_000 && ms > 0);
    el.classList.toggle('ended', !paused && ms <= 0);
    const frac = roundMs > 0 ? Math.max(0, Math.min(1, ms / roundMs)) : 0;
    if (el.dataset.ring === '1') el.style.setProperty('--progress', frac.toFixed(4));
  }
}

/** Convert a game timer object from the server into local-deadline data attributes. */
export function timerAttrs(timer, roundMs, skewMs) {
  if (!timer) return '';
  const paused = !!timer.paused;
  // No deadline and not paused = between rounds (waiting for the host to start).
  if (!paused && !timer.endsAt) return `data-idle="1" data-roundms="${roundMs || 0}"`;
  const deadline = !paused && timer.endsAt ? timer.endsAt - skewMs : 0;
  const remaining = paused ? timer.remainingMs || 0 : 0;
  return `data-deadline="${deadline}" data-paused="${paused ? '1' : '0'}" data-remaining="${remaining}" data-roundms="${roundMs || 0}"`;
}
