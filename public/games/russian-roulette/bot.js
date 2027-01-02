// Simulated-player brain for Russian Roulette (Cylinder Strategy Edition).
// Used by Admin → Game tester & automated tests.
// Contract:
//   export function actions(view, ctx) -> action | action[] | null
//   export function describe(action, view) -> string

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  const cyl = view?.cylinder;
  if (!view || !you || !cyl || view.ended) return [];
  if (view.step !== 'modify' || !you.isCurrentTurn || !you.alive || you.excluded) return [];
  if (view.timer?.paused) return [];

  // Already acted on this turn → end turn cleanly!
  if (you.hasActedThisTurn) {
    return [{ type: 'end_turn' }];
  }

  const m = cyl.total || 3;
  const peekCount = cyl.peekCount || 1;
  const me = (view.players || []).find((p) => p.id === you.id);
  const myChIdx = me?.pointedChamberLabel ? me.pointedChamberLabel.charCodeAt(0) - 65 : 0;

  // Choose visibility based on remaining free moves
  let visibility = null;
  if (you.secretMovesLeft > 0 && you.openMovesLeft > 0) {
    visibility = rng() < 0.55 ? 'secret' : 'open';
  } else if (you.secretMovesLeft > 0) {
    visibility = 'secret';
  } else if (you.openMovesLeft > 0) {
    visibility = 'open';
  } else {
    return [{ type: 'end_turn' }];
  }

  // If our own private peek intel says our currently aligned chamber is LIVE, rotate or shift it away!
  const privateLiveIndices = new Set();
  for (const entry of you.secretLog || []) {
    if (entry.round === view.round && entry.kind === 'peek') {
      for (const r of entry.results || []) {
        if (r.state === 'live') privateLiveIndices.add(r.index);
      }
    }
  }
  if (privateLiveIndices.has(myChIdx)) {
    if (rng() < 0.55) {
      return [{ type: 'rotate', visibility, direction: rng() < 0.5 ? 'cw' : 'ccw' }];
    }
    return [{ type: 'move_bullet', visibility, chamber: myChIdx, direction: rng() < 0.5 ? 'left' : 'right' }];
  }

  const roll = rng();
  if (roll < 0.45) {
    // Peek our own aligned chamber (and a neighbor if 2 bullets are loaded)
    const picks = [myChIdx];
    if (peekCount === 2) {
      const other = (myChIdx + 1 + Math.floor(rng() * Math.max(1, m - 1))) % m;
      picks.push(other === myChIdx ? (myChIdx + 1) % m : other);
    }
    return [{ type: 'peek', visibility, chambers: picks }];
  }
  if (roll < 0.78) {
    return [{ type: 'rotate', visibility, direction: rng() < 0.5 ? 'cw' : 'ccw' }];
  }
  const targetCh = Math.floor(rng() * m);
  return [{ type: 'move_bullet', visibility, chamber: targetCh, direction: rng() < 0.5 ? 'left' : 'right' }];
}

export function describe(action) {
  if (!action) return '';
  const vis = action.visibility === 'secret' ? 'secretly' : 'openly';
  if (action.type === 'peek') return `${vis} peeked chambers`;
  if (action.type === 'rotate') return `${vis} rotated cylinder ${action.direction}`;
  if (action.type === 'move_bullet') return `${vis} moved a bullet ${action.direction}`;
  if (action.type === 'buy_extra_open') return 'bought an extra open move';
  if (action.type === 'buy_extra_secret') return 'secretly bought an extra secret move';
  if (action.type === 'end_turn' || action.type === 'pass_turn') return 'ended turn';
  return action.type || '';
}

export default { actions, describe };
