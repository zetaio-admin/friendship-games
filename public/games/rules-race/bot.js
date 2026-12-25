// Simulated-player brain for Rules Race — used only by the Admin → Game tester.
// Contract: export function actions(view, ctx) -> action | action[] | null.
// It only ever sees the phone's private view.
function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!view || !you || view.ended) return [];

  if (view.step === 'prep' && you.canPickRule && Array.isArray(you.hand) && you.hand.length) {
    // Choose the shortest rule card to act earlier in the race.
    const best = you.hand.slice().sort((a, b) => a.letters - b.letters || a.id.localeCompare(b.id))[0];
    return { type: 'choose_personal_rule', ruleId: best.id };
  }

  if (view.step === 'change' && you.canChangeRule) {
    const hand = Array.isArray(you.hand) ? you.hand : [];
    // Sometimes swap to one of the fresh cards, otherwise keep the current rule.
    if (hand.length && rng() < 0.55) {
      return { type: 'change_personal_rule', ruleId: pick(rng, hand).id };
    }
    return { type: 'keep_personal_rule' };
  }

  if (view.step === 'turn' && you.isYourTurn) {
    if (you.inPrison && you.canEscape) return { type: 'escape' };
    if (you.canRoll) return { type: 'roll' };
    return [];
  }

  if (view.step === 'office' && you.canChooseOffice) {
    const offered = you.officeOptions?.groupRules || [];
    const roll = rng();
    if (offered.length && roll < 0.35) {
      const choice = pick(rng, offered);
      return { type: 'office_choice', choice: 'group_rule', ruleId: choice.id };
    }
    if (roll < 0.8) return { type: 'office_choice', choice: 'ticket' };
    return { type: 'office_choice', choice: 'roll_again' };
  }

  return [];
}

export function describe(action) {
  if (!action || !action.type) return '';
  if (action.type === 'choose_personal_rule') return 'picked a personal rule';
  if (action.type === 'change_personal_rule') return 'changed their personal rule';
  if (action.type === 'keep_personal_rule') return 'kept their personal rule';
  if (action.type === 'roll') return 'rolled the die';
  if (action.type === 'escape') return 'spent an escape ticket';
  if (action.type === 'office_choice') {
    if (action.choice === 'ticket') return 'took an escape ticket';
    if (action.choice === 'roll_again') return 'took a bonus roll';
    if (action.choice === 'group_rule') return 'changed the group rule';
  }
  return action.type;
}

export default { actions, describe };
