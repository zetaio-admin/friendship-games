// Simulated-player brain for Winning Streak: Rock Paper Scissors
// Used by the Admin → Game tester and automated socket tests.
import { MOVES } from './engine.js';

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!you || view.ended || view.step !== 'duel' || !you.canAct) return [];

  // Slightly varied human-like RPS mix
  const move = MOVES[Math.floor(rng() * MOVES.length)];
  return [{ type: 'throw', move }];
}

export function describe(action) {
  if (!action) return '';
  if (action.type === 'throw') return `threw ${action.move}`;
  return action.type || '';
}

export default { actions, describe };
