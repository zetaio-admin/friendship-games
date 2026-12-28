// Simulated-player brain for Russian Roulette — used by Admin → Game tester & tests.
// Contract:
//   export function actions(view, ctx) -> action | action[] | null
//   export function describe(action, view) -> string

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!view || !you || view.ended) return [];
  if (view.step !== 'turn' || !you.isCurrentTurn || !you.alive || you.excluded) return [];
  if (view.timer?.paused) return [];

  // 1. If we just peeked this chamber, act on the secret knowledge!
  if (you.peekResult === 'live') {
    if (you.canPass) return [{ type: 'pass' }];
    if (you.canSpin) return [{ type: 'spin' }];
    return [{ type: 'pull' }];
  }
  if (you.peekResult === 'blank') {
    return [{ type: 'pull' }];
  }

  // 2. Check if the revolver was just passed directly to us (strong danger cue!).
  const events = Array.isArray(view.events) ? view.events : [];
  const latest = events.length ? events[events.length - 1] : null;
  const passedToUs = latest && latest.type === 'gun_passed' && latest.toId === you.id;

  if (passedToUs) {
    if (you.canSpin && rng() < 0.72) return [{ type: 'spin' }];
    if (you.canPeek && rng() < 0.5) return [{ type: 'peek' }];
    if (you.canPass && rng() < 0.45) return [{ type: 'pass' }];
  }

  // 3. Otherwise weigh live cylinder odds for tactical token usage.
  const cyl = view.cylinder;
  const odds = cyl && cyl.remaining > 0 ? cyl.remainingBullets / cyl.remaining : 0.33;

  if (you.canPeek) {
    const peekChance = odds >= 0.45 ? 0.42 : 0.16;
    if (rng() < peekChance) return [{ type: 'peek' }];
  }

  if (you.canPass && odds >= 0.5 && rng() < 0.28) {
    return [{ type: 'pass' }];
  }

  if (you.canSpin && odds >= 0.5 && rng() < 0.18) {
    return [{ type: 'spin' }];
  }

  // 4. Default: pull the trigger!
  return [{ type: 'pull' }];
}

export function describe(action, view) {
  if (!action) return '';
  if (action.type === 'pull') return 'pulled the trigger';
  if (action.type === 'peek') return 'secretly peeked the chamber';
  if (action.type === 'spin') return 'spun the cylinder';
  if (action.type === 'pass') {
    const target = view?.you?.passTarget?.name;
    return target ? `passed the revolver to ${target}` : 'passed the revolver';
  }
  return action.type || '';
}

export default { actions, describe };
