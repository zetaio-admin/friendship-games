// Simulated-player brain for Rules Race — used only by the Admin → Game tester.
// Contract: export function actions(view, ctx) -> action | action[] | null.
// It only ever sees the phone's private view.
function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

// Sabotage cards can slow a race to a crawl if a bot keeps shooting itself in
// the foot. Bots prefer helpful cards (and a steal is fine — it only hurts the
// bot when the bot steals from itself, which is a no-op); they only fall back
// to harmful cards when every card in hand is a self-harming sabotage card.
function isHarmfulCard(card) {
  if (!card || card.category !== 'sabotage') return false;
  const t = String(card.text || '').toLowerCase();
  return /retreat|miss|lose/.test(t);
}
function pickRuleCard(hand) {
  const helpful = hand.filter((c) => !isHarmfulCard(c));
  const pool = helpful.length ? helpful : hand.filter((c) => /steal/i.test(String(c.text || '')));
  const list = pool.length ? pool : hand;
  return list.slice().sort((a, b) => a.letters - b.letters || a.id.localeCompare(b.id))[0];
}

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!view || !you || view.ended) return [];

  if (view.step === 'prep' && you.canPickRule && Array.isArray(you.hand) && you.hand.length) {
    // Choose the shortest helpful rule card to act earlier in the race.
    const best = pickRuleCard(you.hand);
    return { type: 'choose_personal_rule', ruleId: best.id };
  }

  if (view.step === 'change' && you.canChangeRule) {
    const hand = Array.isArray(you.hand) ? you.hand : [];
    const helpful = hand.filter((c) => !isHarmfulCard(c));
    // Sometimes swap to one of the fresh helpful cards, otherwise keep the current rule.
    if (helpful.length && rng() < 0.55) {
      return { type: 'change_personal_rule', ruleId: pick(rng, helpful).id };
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
    const helpfulOffered = offered.filter((g) => g.category !== 'sabotage');
    const roll = rng();
    if (helpfulOffered.length && roll < 0.35) {
      const choice = pick(rng, helpfulOffered);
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
