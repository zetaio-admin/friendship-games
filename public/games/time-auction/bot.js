// Simulated-player brain for Time Auction — used only by the Admin → Game tester.
// Same contract as every game's bot module:
//   export function actions(view, ctx) -> action | action[] | null
// Receives the player's private view (mod.playerView) and proposes actions.
// Holding is two actions: hold_start on one scheduler tick, hold_end on the
// next — the server measures the hold with its own clock, exactly like a phone.

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!view || !you || view.ended) return [];
  if (view.step !== 'bidding') return [];

  if (you.isHolding) {
    return [{ type: 'hold_end' }];
  }
  if (you.canHold) {
    // Every sane bot bids; the server's tick spacing sets the actual hold length.
    if (you.remainingMs <= 0) return [];
    return [{ type: 'hold_start' }];
  }
  return [];
}

/** Human-readable description of an action, for the admin test-bench activity log. */
export function describe(action) {
  if (!action) return '';
  if (action.type === 'hold_start') return 'pressed HOLD TO BID';
  if (action.type === 'hold_end') return 'released — bid locked';
  if (action.type === 'pass') return 'passed (0s)';
  return action.type || '';
}

export default { actions, describe };
