// Simulated-player brain for Remove One — used only by the Admin → Game tester.
// Same contract as every game's bot module:
//   export function actions(view, ctx) -> action | action[] | null
// Receives the player's private view (mod.playerView) and proposes actions.

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!you || view.ended) return [];
  const out = [];

  if (view.step === 'play' && you.canPlay) {
    const avail = Array.isArray(you.available) ? you.available.slice() : [];
    if (avail.length >= 2) {
      let a;
      let b;
      if (rng() < 0.55) {
        // Lean low: the lowest number nobody keeps wins, so low cards are useful bait.
        const sorted = avail.slice().sort((x, y) => x - y);
        const span = Math.min(3, sorted.length - 1);
        a = sorted[Math.floor(rng() * (span + 1))];
        const rest = sorted.filter((n) => n !== a);
        b = rest[Math.floor(rng() * Math.min(3, rest.length))];
      } else {
        const rest = avail.slice();
        const i = Math.floor(rng() * rest.length);
        a = rest.splice(i, 1)[0];
        b = pick(rng, rest);
      }
      out.push({ type: 'play', cards: [Math.min(a, b), Math.max(a, b)] });
    }
  }

  if (view.step === 'keep' && you.canKeep) {
    const opts = Array.isArray(you.keepOptions) ? you.keepOptions : [];
    if (opts.length) {
      const card = opts.length > 1 && rng() < 0.35 ? pick(rng, opts) : Math.min(...opts);
      out.push({ type: 'keep', card });
    }
  }

  return out;
}

/** Human-readable description of an action, for the admin test-bench activity log. */
export function describe(action) {
  if (!action) return '';
  if (action.type === 'play') {
    const cards = Array.isArray(action.cards) ? action.cards : [];
    return `played cards ${cards[0]} & ${cards[1]} face down`;
  }
  if (action.type === 'keep') return `kept card ${action.card}`;
  return action.type || '';
}

export default { actions, describe };
