// Rules Race — rule-card pools shared by the engine, content (TV/phone copy)
// and the test-bench bot. Cards are small declarative trigger/effect specs the
// engine can execute deterministically (free-text letter blocks are replaced
// by a curated pool, as described in game-briefs/05-rules-race.md).
//
// A card's `letters` count (A–Z only, spaces/punctuation ignored) sets the turn
// order: shorter personal rules act earlier, ties broken by the private seat
// draw.

export function letterCount(text) {
  const m = String(text || '').match(/[A-Za-z]/g);
  return m ? m.length : 0;
}

function def(spec) {
  return Object.freeze({ ...spec, letters: letterCount(spec.text) });
}

/**
 * Triggers:
 *   { on:'roll', who:'self'|'any', faces:[1,2,3] }
 *   { on:'prison', who:'self'|'any' }
 *   { on:'escape', who:'self'|'any' }   (actually escaping prison — ticket or escape roll)
 *   { on:'office', who:'self'|'any' }   (die-roll landing on an office tile)
 *
 * Effects:
 *   { type:'move', n }            move the owner (personal) / roller (group) +n tiles
 *   { type:'ticket', n }          gain n escape tickets
 *   { type:'ticket_others', n }   group only: everyone except the roller gains n tickets
 *   { type:'ignore_prison', n }   a rolled prison face counts as moving n tiles instead
 */
export const PERSONAL_RULES = Object.freeze(
  [
    { id: 'p_own1_move', category: 'move', text: 'When I roll a 1, move 1 extra.', trigger: { on: 'roll', who: 'self', faces: [1] }, effect: { type: 'move', n: 1 } },
    { id: 'p_own2_move', category: 'move', text: 'When I roll a 2, move 1 extra.', trigger: { on: 'roll', who: 'self', faces: [2] }, effect: { type: 'move', n: 1 } },
    { id: 'p_own3_ticket', category: 'ticket', text: 'When I roll a 3, gain 1 escape ticket.', trigger: { on: 'roll', who: 'self', faces: [3] }, effect: { type: 'ticket', n: 1 } },
    { id: 'p_own3_move', category: 'move', text: 'When I roll a 3, move 1 extra.', trigger: { on: 'roll', who: 'self', faces: [3] }, effect: { type: 'move', n: 1 } },
    { id: 'p_own12_move', category: 'move', text: 'When I roll a 1 or 2, move 1 extra.', trigger: { on: 'roll', who: 'self', faces: [1, 2] }, effect: { type: 'move', n: 1 } },
    { id: 'p_any1_move', category: 'move', text: 'When anyone rolls a 1, I move 1 extra.', trigger: { on: 'roll', who: 'any', faces: [1] }, effect: { type: 'move', n: 1 } },
    { id: 'p_any2_move', category: 'move', text: 'When anyone rolls a 2, I move 1 extra.', trigger: { on: 'roll', who: 'any', faces: [2] }, effect: { type: 'move', n: 1 } },
    { id: 'p_any3_ticket', category: 'ticket', text: 'When anyone rolls a 3, I gain 1 escape ticket.', trigger: { on: 'roll', who: 'any', faces: [3] }, effect: { type: 'ticket', n: 1 } },
    { id: 'p_prison_ticket', category: 'prison', text: 'When I roll prison, gain 1 escape ticket.', trigger: { on: 'prison', who: 'self' }, effect: { type: 'ticket', n: 1 } },
    { id: 'p_any_prison_ticket', category: 'prison', text: 'When anyone rolls prison, I gain 1 ticket.', trigger: { on: 'prison', who: 'any' }, effect: { type: 'ticket', n: 1 } },
    { id: 'p_prison_ignore', category: 'prison', text: 'When I roll prison, treat it as a 1 instead.', trigger: { on: 'prison', who: 'self' }, effect: { type: 'ignore_prison', n: 1 } },
    { id: 'p_escape_move', category: 'move', text: 'When I escape prison, move 1 extra.', trigger: { on: 'escape', who: 'self' }, effect: { type: 'move', n: 1 } },
    { id: 'p_office_ticket', category: 'ticket', text: 'When I land on an office, gain 1 ticket.', trigger: { on: 'office', who: 'self' }, effect: { type: 'ticket', n: 1 } },
    { id: 'p_any_escape_move', category: 'move', text: 'When anyone escapes prison, I move 1 extra.', trigger: { on: 'escape', who: 'any' }, effect: { type: 'move', n: 1 } },
    { id: 'p_own1_ticket', category: 'ticket', text: 'When I roll a 1, gain 1 escape ticket.', trigger: { on: 'roll', who: 'self', faces: [1] }, effect: { type: 'ticket', n: 1 } },
    { id: 'p_any1_ticket', category: 'ticket', text: 'When anyone rolls a 1, I gain 1 ticket.', trigger: { on: 'roll', who: 'any', faces: [1] }, effect: { type: 'ticket', n: 1 } },
  ].map(def),
);

export const GROUP_RULES = Object.freeze(
  [
    { id: 'g_any1_move', category: 'move', text: 'When anyone rolls a 1, they move 1 extra.', trigger: { on: 'roll', who: 'any', faces: [1] }, effect: { type: 'move', n: 1 } },
    { id: 'g_any2_ticket', category: 'ticket', text: 'When anyone rolls a 2, they gain 1 escape ticket.', trigger: { on: 'roll', who: 'any', faces: [2] }, effect: { type: 'ticket', n: 1 } },
    { id: 'g_any3_move', category: 'move', text: 'When anyone rolls a 3, they move 1 extra.', trigger: { on: 'roll', who: 'any', faces: [3] }, effect: { type: 'move', n: 1 } },
    { id: 'g_any23_move', category: 'move', text: 'When anyone rolls a 2 or 3, they move 1 extra.', trigger: { on: 'roll', who: 'any', faces: [2, 3] }, effect: { type: 'move', n: 1 } },
    { id: 'g_any_prison_ticket', category: 'prison', text: 'When anyone rolls prison, they gain 1 ticket.', trigger: { on: 'prison', who: 'any' }, effect: { type: 'ticket', n: 1 } },
    { id: 'g_any_escape_move2', category: 'move', text: 'When anyone escapes prison, they move 2 extra.', trigger: { on: 'escape', who: 'any' }, effect: { type: 'move', n: 2 } },
    { id: 'g_any_office_ticket', category: 'ticket', text: 'When anyone lands on an office, they gain 1 ticket.', trigger: { on: 'office', who: 'any' }, effect: { type: 'ticket', n: 1 } },
    { id: 'g_any1_others_ticket', category: 'ticket', text: 'When anyone rolls a 1, everyone else gains 1 ticket.', trigger: { on: 'roll', who: 'any', faces: [1] }, effect: { type: 'ticket_others', n: 1 } },
    { id: 'g_any_prison_ignore', category: 'prison', text: 'When anyone rolls prison, treat it as a 1 instead.', trigger: { on: 'prison', who: 'any' }, effect: { type: 'ignore_prison', n: 1 } },
  ].map(def),
);

const personalMap = new Map(PERSONAL_RULES.map((r) => [r.id, r]));
const groupMap = new Map(GROUP_RULES.map((r) => [r.id, r]));

export function personalRule(id) {
  return personalMap.get(id) || null;
}

export function groupRule(id) {
  return groupMap.get(id) || null;
}

export function cardCategoryLabel(category) {
  if (category === 'move') return 'Movement';
  if (category === 'ticket') return 'Tickets';
  if (category === 'prison') return 'Prison';
  return 'Rule';
}
