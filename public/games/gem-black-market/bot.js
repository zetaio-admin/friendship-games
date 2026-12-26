// Simulated-player brain for Gem Black Market — used only by the Admin → Game
// tester. Same contract as every game's bot module:
//   export function actions(view, ctx) -> action | action[] | null
// Receives only the player's private view (mod.playerView) and proposes
// actions. ctx.rng is optional (deterministic tests inject their own).
//
// Brain:
//   • Opening bid: bid 0 (occasionally 1) to lead first.
//   • Swap turn: holding a bomb → swap with a random other player (the only
//     legal target). Holding a gem → random legal target: another player 70%,
//     a buyer slot 20%, the trash 10%. Never peeks.
//   • Reveal / not your turn: no action (host-paced).

function pickIndex(rng, len) {
  const i = Math.floor(rng() * len);
  return i >= 0 && i < len ? i : 0;
}

export function actions(view, ctx = {}) {
  const rng = typeof ctx?.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!you || view?.ended) return [];
  const out = [];

  if (view.step === 'bid' && you.canBid) {
    const amount = rng() < 0.15 ? 1 : 0;
    out.push({ type: 'bid_order', amount });
    return out;
  }

  if (view.step === 'swap' && you.canSwap) {
    const others = (Array.isArray(view.players) ? view.players : [])
      .filter((p) => p && p.id && p.id !== you.id)
      .map((p) => p.id);
    const card = you.card;

    if (card && card.kind === 'bomb') {
      // A bomb can only be swapped with another player.
      if (others.length) {
        out.push({ type: 'swap', targetKind: 'player', targetPlayerId: others[pickIndex(rng, others.length)] });
      }
      return out;
    }

    const roll = rng();
    if (roll < 0.7 && others.length) {
      out.push({ type: 'swap', targetKind: 'player', targetPlayerId: others[pickIndex(rng, others.length)] });
    } else if (roll < 0.9) {
      out.push({ type: 'swap', targetKind: 'slot', slotIndex: pickIndex(rng, 3) });
    } else {
      out.push({ type: 'swap', targetKind: 'trash' });
    }
  }

  return out;
}

/** Human-readable description of an action, for the admin test-bench activity log. */
export function describe(action, view) {
  if (!action) return '';
  if (action.type === 'bid_order') return `bid ${action.amount} for first player`;
  if (action.type === 'swap') {
    let kind = action.targetKind;
    if (!kind) {
      if (action.targetId != null) kind = 'player';
      else if (action.slotIndex != null) kind = 'slot';
      else kind = 'trash';
    }
    if (kind === 'player') {
      const id = action.targetPlayerId ?? action.targetId;
      const target = (view?.players || []).find((p) => p && p.id === id);
      return `swapped with ${target?.name || id || 'another player'}`;
    }
    if (kind === 'slot') {
      const idx = Number.isInteger(Number(action.slotIndex)) ? Number(action.slotIndex) : 0;
      return `swapped with buyer slot ${idx + 1}`;
    }
    if (kind === 'trash') return 'swapped with the trash';
    return 'swapped';
  }
  return action.type || '';
}

export default { actions, describe };
