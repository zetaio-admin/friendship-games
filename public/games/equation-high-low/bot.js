// Simulated-player brain for Equation High-Low — used only by Admin → Game tester.
// Sees only the private phone view (playerView).
import { bestEquationFor, HIGH_TARGET, LOW_TARGET } from './engine.js';

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!view || !you || view.ended) return [];

  // Betting streets (bet1 / bet2)
  if ((view.step === 'bet1' || view.step === 'bet2') && you.isYourTurn) {
    const hand = you.hand || [];
    let strength = 0.5;
    if (hand.length === 4) {
      const hi = bestEquationFor(hand, you.ops, you.hasSqrt, HIGH_TARGET);
      const lo = bestEquationFor(hand, you.ops, you.hasSqrt, LOW_TARGET);
      const dHi = hi ? Math.abs(hi.value - HIGH_TARGET) : 10;
      const dLo = lo ? Math.abs(lo.value - LOW_TARGET) : 10;
      const bestDist = Math.min(dHi, dLo);
      strength = bestDist <= 0.5 ? 0.92 : bestDist <= 2 ? 0.72 : bestDist <= 4 ? 0.48 : 0.25;
    } else {
      // Street 1: high cards (8–10) or special modifiers (× / √) raise confidence.
      const maxVal = Math.max(0, ...hand.map((c) => c.value ?? 0));
      strength = maxVal >= 8 || you.hasMul || you.hasSqrt ? 0.74 : 0.5;
    }

    const r = rng();
    if (you.canRaise && strength > 0.7 && r < 0.42) {
      const amt = Math.min(you.maxRaise, Math.max(1, Math.min(3, Math.ceil(you.maxRaise * 0.35))));
      return { type: 'raise', amount: amt };
    }
    if (you.canCheck) return { type: 'check' };
    if (you.canCall) {
      // Fold occasionally when weak and facing a steep raise.
      if (strength < 0.35 && you.toCall >= 4 && r < 0.55) return { type: 'fold' };
      return { type: 'call' };
    }
    return { type: 'fold' };
  }

  // Simultaneous equation build & target declaration
  if (view.step === 'build' && you.canSubmitEquation && Array.isArray(you.hand) && you.hand.length === 4) {
    const hi = bestEquationFor(you.hand, you.ops, you.hasSqrt, HIGH_TARGET);
    const lo = bestEquationFor(you.hand, you.ops, you.hasSqrt, LOW_TARGET);
    const dHi = hi ? Math.abs(hi.value - HIGH_TARGET) : Infinity;
    const dLo = lo ? Math.abs(lo.value - LOW_TARGET) : Infinity;

    // Go for a daring SWING if both High and Low are razor sharp!
    if (hi && lo && dHi <= 0.6 && dLo <= 0.6 && rng() < 0.65) {
      return {
        type: 'submit_equation',
        target: 'swing',
        eqHigh: { cardIds: hi.cardIds, ops: hi.ops, sqrtIndex: hi.sqrtIndex },
        eqLow: { cardIds: lo.cardIds, ops: lo.ops, sqrtIndex: lo.sqrtIndex },
      };
    }

    if (dHi <= dLo && hi) {
      return {
        type: 'submit_equation',
        target: 'high',
        eqHigh: { cardIds: hi.cardIds, ops: hi.ops, sqrtIndex: hi.sqrtIndex },
      };
    }
    if (lo) {
      return {
        type: 'submit_equation',
        target: 'low',
        eqLow: { cardIds: lo.cardIds, ops: lo.ops, sqrtIndex: lo.sqrtIndex },
      };
    }
  }

  return [];
}

export function describe(action) {
  if (!action?.type) return '';
  if (action.type === 'check') return 'checked';
  if (action.type === 'call') return 'called';
  if (action.type === 'fold') return 'folded';
  if (action.type === 'raise') return `raised ${action.amount}`;
  if (action.type === 'submit_equation') return `locked ${String(action.target || '').toUpperCase()}`;
  return action.type;
}

export default { actions, describe };
