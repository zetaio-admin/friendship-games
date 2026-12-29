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
 *   { on:'personal_rule', who:'any', action:'any'|'move'|'ticket'|'retreat'|'lose_tickets'|'skip_turn'|'steal_ticket'|'ignore_prison' }
 *       (group only: fires whenever anyone does X due to a personal rule)
 *
 * Personal-rule scope:
 *   who:'self' -> only when the owner themselves triggers the event
 *   who:'any'  -> only when ANOTHER player (not the owner) triggers the event
 *
 * Precedence:
 *   Group rules always fire before and take precedence over personal rules.
 *
 * Effects:
 *   { type:'move', n }               move the owner (personal) / roller (group) +n tiles
 *   { type:'ticket', n }             gain n escape tickets
 *   { type:'ticket_others', n }      group only: everyone except the roller gains n tickets
 *   { type:'ignore_prison', n }      a rolled prison face counts as moving n tiles instead
 *   { type:'retreat', n }            target retreats up to n tiles (floor 0)
 *   { type:'lose_tickets', n }       target loses 'all' or up to n escape tickets
 *   { type:'lose_tickets_others', n } group only: everyone except the roller loses up to n tickets
 *   { type:'skip_turn', n }          target misses their next n turns (cap 6)
 *   { type:'steal_ticket', n }       personal only (who:'any'): owner steals n tickets from the roller
 *
 * Sabotage target rules:
 *   group rule          -> the roller
 *   personal who:'self' -> the owner (who is the roller when the trigger is 'self')
 *   personal who:'any'  -> the roller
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
    // Sabotage cards — hurt the roller (or the owner) instead of helping.
    { id: 'p_any1_retreat1', category: 'sabotage', text: 'When anyone rolls a 1, they retreat 1 tile.', trigger: { on: 'roll', who: 'any', faces: [1] }, effect: { type: 'retreat', n: 1 } },
    { id: 'p_any2_retreat1', category: 'sabotage', text: 'When anyone rolls a 2, they retreat 1 tile.', trigger: { on: 'roll', who: 'any', faces: [2] }, effect: { type: 'retreat', n: 1 } },
    { id: 'p_any3_retreat2', category: 'sabotage', text: 'When anyone rolls a 3, they retreat 2 tiles.', trigger: { on: 'roll', who: 'any', faces: [3] }, effect: { type: 'retreat', n: 2 } },
    { id: 'p_any3_lose_all', category: 'sabotage', text: 'When anyone rolls a 3, they lose all their escape tickets.', trigger: { on: 'roll', who: 'any', faces: [3] }, effect: { type: 'lose_tickets', n: 'all' } },
    { id: 'p_any2_lose1', category: 'sabotage', text: 'When anyone rolls a 2, they lose 1 escape ticket.', trigger: { on: 'roll', who: 'any', faces: [2] }, effect: { type: 'lose_tickets', n: 1 } },
    { id: 'p_any_prison_lose_all', category: 'sabotage', text: 'When anyone rolls prison, they lose all their escape tickets.', trigger: { on: 'prison', who: 'any' }, effect: { type: 'lose_tickets', n: 'all' } },
    { id: 'p_any_office_lose1', category: 'sabotage', text: 'When anyone lands on an office, they lose 1 escape ticket.', trigger: { on: 'office', who: 'any' }, effect: { type: 'lose_tickets', n: 1 } },
    { id: 'p_any1_skip', category: 'sabotage', text: 'When anyone rolls a 1, they miss their next turn.', trigger: { on: 'roll', who: 'any', faces: [1] }, effect: { type: 'skip_turn', n: 1 } },
    { id: 'p_any_prison_skip', category: 'sabotage', text: 'When anyone rolls prison, they miss their next turn.', trigger: { on: 'prison', who: 'any' }, effect: { type: 'skip_turn', n: 1 } },
    { id: 'p_any3_steal', category: 'sabotage', text: 'When anyone rolls a 3, I steal 1 escape ticket from them.', trigger: { on: 'roll', who: 'any', faces: [3] }, effect: { type: 'steal_ticket', n: 1 } },
    { id: 'p_any2_steal', category: 'sabotage', text: 'When anyone rolls a 2, I steal 1 escape ticket from them.', trigger: { on: 'roll', who: 'any', faces: [2] }, effect: { type: 'steal_ticket', n: 1 } },
    { id: 'p_own1_retreat', category: 'sabotage', text: 'When I roll a 1, retreat 1 tile.', trigger: { on: 'roll', who: 'self', faces: [1] }, effect: { type: 'retreat', n: 1 } },
    { id: 'p_own1_lose_all', category: 'sabotage', text: 'When I roll a 1, lose all my escape tickets.', trigger: { on: 'roll', who: 'self', faces: [1] }, effect: { type: 'lose_tickets', n: 'all' } },
    { id: 'p_own2_skip', category: 'sabotage', text: 'When I roll a 2, miss my next turn.', trigger: { on: 'roll', who: 'self', faces: [2] }, effect: { type: 'skip_turn', n: 1 } },
    { id: 'p_own_prison_lose_all', category: 'sabotage', text: 'When I roll prison, lose all my escape tickets.', trigger: { on: 'prison', who: 'self' }, effect: { type: 'lose_tickets', n: 'all' } },
    { id: 'p_any_escape_lose1', category: 'sabotage', text: 'When anyone escapes prison, they lose 1 escape ticket.', trigger: { on: 'escape', who: 'any' }, effect: { type: 'lose_tickets', n: 1 } },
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
    // Sabotage group rules — hit the roller (or everyone else) instead of helping.
    { id: 'g_any1_retreat1', category: 'sabotage', text: 'When anyone rolls a 1, they retreat 1 tile.', trigger: { on: 'roll', who: 'any', faces: [1] }, effect: { type: 'retreat', n: 1 } },
    { id: 'g_any2_retreat1', category: 'sabotage', text: 'When anyone rolls a 2, they retreat 1 tile.', trigger: { on: 'roll', who: 'any', faces: [2] }, effect: { type: 'retreat', n: 1 } },
    { id: 'g_any3_retreat2', category: 'sabotage', text: 'When anyone rolls a 3, they retreat 2 tiles.', trigger: { on: 'roll', who: 'any', faces: [3] }, effect: { type: 'retreat', n: 2 } },
    { id: 'g_any2_lose_all', category: 'sabotage', text: 'When anyone rolls a 2, they lose all their escape tickets.', trigger: { on: 'roll', who: 'any', faces: [2] }, effect: { type: 'lose_tickets', n: 'all' } },
    { id: 'g_any3_lose1', category: 'sabotage', text: 'When anyone rolls a 3, they lose 1 escape ticket.', trigger: { on: 'roll', who: 'any', faces: [3] }, effect: { type: 'lose_tickets', n: 1 } },
    { id: 'g_any_prison_lose_all', category: 'sabotage', text: 'When anyone rolls prison, they lose all their escape tickets.', trigger: { on: 'prison', who: 'any' }, effect: { type: 'lose_tickets', n: 'all' } },
    { id: 'g_any_office_lose1', category: 'sabotage', text: 'When anyone lands on an office, they lose 1 escape ticket.', trigger: { on: 'office', who: 'any' }, effect: { type: 'lose_tickets', n: 1 } },
    { id: 'g_any1_skip', category: 'sabotage', text: 'When anyone rolls a 1, they miss their next turn.', trigger: { on: 'roll', who: 'any', faces: [1] }, effect: { type: 'skip_turn', n: 1 } },
    { id: 'g_any_prison_skip', category: 'sabotage', text: 'When anyone rolls prison, they miss their next turn.', trigger: { on: 'prison', who: 'any' }, effect: { type: 'skip_turn', n: 1 } },
    { id: 'g_any_office_skip', category: 'sabotage', text: 'When anyone lands on an office, they miss their next turn.', trigger: { on: 'office', who: 'any' }, effect: { type: 'skip_turn', n: 1 } },
    { id: 'g_any2_others_lose1', category: 'sabotage', text: 'When anyone rolls a 2, everyone else loses 1 escape ticket.', trigger: { on: 'roll', who: 'any', faces: [2] }, effect: { type: 'lose_tickets_others', n: 1 } },
    { id: 'g_any_prison_ignore2', category: 'prison', text: 'When anyone rolls prison, treat it as a 2 instead.', trigger: { on: 'prison', who: 'any' }, effect: { type: 'ignore_prison', n: 2 } },
    { id: 'g_any_escape_lose1', category: 'sabotage', text: 'When anyone escapes prison, they lose 1 escape ticket.', trigger: { on: 'escape', who: 'any' }, effect: { type: 'lose_tickets', n: 1 } },
    // Personal-rule counter / meta group rules — fire whenever anyone does X due to a personal rule.
    { id: 'g_pr_move_retreat2', category: 'sabotage', text: 'Whenever anyone moves forward due to a personal rule, they retreat 2 tiles.', trigger: { on: 'personal_rule', who: 'any', action: 'move' }, effect: { type: 'retreat', n: 2 } },
    { id: 'g_pr_move_lose_all', category: 'sabotage', text: 'Whenever anyone moves forward due to a personal rule, they lose all their escape tickets.', trigger: { on: 'personal_rule', who: 'any', action: 'move' }, effect: { type: 'lose_tickets', n: 'all' } },
    { id: 'g_pr_move_others_ticket', category: 'ticket', text: 'Whenever anyone moves forward due to a personal rule, everyone else gains 1 ticket.', trigger: { on: 'personal_rule', who: 'any', action: 'move' }, effect: { type: 'ticket_others', n: 1 } },
    { id: 'g_pr_move_skip', category: 'sabotage', text: 'Whenever anyone moves forward due to a personal rule, they miss their next turn.', trigger: { on: 'personal_rule', who: 'any', action: 'move' }, effect: { type: 'skip_turn', n: 1 } },
    { id: 'g_pr_ticket_retreat1', category: 'sabotage', text: 'Whenever anyone gains a ticket due to a personal rule, they retreat 1 tile.', trigger: { on: 'personal_rule', who: 'any', action: 'ticket' }, effect: { type: 'retreat', n: 1 } },
    { id: 'g_pr_ticket_lose_all', category: 'sabotage', text: 'Whenever anyone gains a ticket due to a personal rule, they lose all their escape tickets.', trigger: { on: 'personal_rule', who: 'any', action: 'ticket' }, effect: { type: 'lose_tickets', n: 'all' } },
    { id: 'g_pr_retreat_move2', category: 'move', text: 'Whenever anyone retreats due to a personal rule, they move 2 extra.', trigger: { on: 'personal_rule', who: 'any', action: 'retreat' }, effect: { type: 'move', n: 2 } },
    { id: 'g_pr_retreat_ticket', category: 'ticket', text: 'Whenever anyone retreats due to a personal rule, they gain 1 escape ticket.', trigger: { on: 'personal_rule', who: 'any', action: 'retreat' }, effect: { type: 'ticket', n: 1 } },
    { id: 'g_pr_steal_skip', category: 'sabotage', text: 'Whenever anyone steals a ticket due to a personal rule, they miss their next turn.', trigger: { on: 'personal_rule', who: 'any', action: 'steal_ticket' }, effect: { type: 'skip_turn', n: 1 } },
    { id: 'g_pr_any_retreat1', category: 'sabotage', text: 'Whenever anyone triggers a personal rule, they retreat 1 tile.', trigger: { on: 'personal_rule', who: 'any', action: 'any' }, effect: { type: 'retreat', n: 1 } },
    { id: 'g_pr_any_move1', category: 'move', text: 'Whenever anyone triggers a personal rule, they move 1 extra.', trigger: { on: 'personal_rule', who: 'any', action: 'any' }, effect: { type: 'move', n: 1 } },
    { id: 'g_pr_ignore_prison_retreat2', category: 'sabotage', text: 'Whenever anyone avoids prison due to a personal rule, they retreat 2 tiles.', trigger: { on: 'personal_rule', who: 'any', action: 'ignore_prison' }, effect: { type: 'retreat', n: 2 } },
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
  if (category === 'sabotage') return 'Sabotage';
  return 'Rule';
}

// ---------------------------------------------------------------------------
// Rule builder — compose a machine-executable personal / group rule from a
// small trigger + effect grammar. Builders are pure and never throw: they
// return { ok: true, rule } with a canonical, deterministic rule object (same
// inputs -> same id and text) or { ok: false, error } with a readable reason.
// ---------------------------------------------------------------------------

const TRIGGER_ONS = ['roll', 'prison', 'escape', 'office'];
const GROUP_TRIGGER_ONS = ['roll', 'prison', 'escape', 'office', 'personal_rule'];
export const PERSONAL_RULE_ACTIONS = Object.freeze([
  'any',
  'move',
  'ticket',
  'retreat',
  'lose_tickets',
  'skip_turn',
  'steal_ticket',
  'ignore_prison',
]);

const PERSONAL_RULE_ACTION_PHRASE = Object.freeze({
  any: 'triggers a personal rule',
  move: 'moves forward due to a personal rule',
  ticket: 'gains a ticket due to a personal rule',
  retreat: 'retreats due to a personal rule',
  lose_tickets: 'loses tickets due to a personal rule',
  skip_turn: 'misses a turn due to a personal rule',
  steal_ticket: 'steals a ticket due to a personal rule',
  ignore_prison: 'avoids prison due to a personal rule',
});

export function personalRuleActionLabel(action) {
  const map = {
    any: 'Triggers any',
    move: 'Moves forward',
    ticket: 'Gains ticket',
    retreat: 'Retreats',
    lose_tickets: 'Loses tickets',
    skip_turn: 'Misses turn',
    steal_ticket: 'Steals ticket',
    ignore_prison: 'Avoids prison',
  };
  return map[action] || 'Triggers any';
}

function isPlainObject(v) {
  return !!v && typeof v === 'object' && !Array.isArray(v);
}

function toInt(v) {
  return typeof v === 'number' && Number.isInteger(v) ? v : null;
}

function rollFacesLabel(faces) {
  if (faces.length === 1) return `a ${faces[0]}`;
  if (faces.length === 2) return `a ${faces[0]} or ${faces[1]}`;
  return `a ${faces.slice(0, -1).join(', ')} or ${faces[faces.length - 1]}`;
}

function normalizeTrigger(raw, kind) {
  if (!isPlainObject(raw)) return { error: 'Choose a trigger for your rule.' };
  const on = raw.on;
  const allowedOns = kind === 'group' ? GROUP_TRIGGER_ONS : TRIGGER_ONS;
  if (typeof on !== 'string' || !allowedOns.includes(on)) {
    if (on === 'personal_rule' && kind === 'personal') {
      return { error: 'Personal-rule triggers are only available for group rules.' };
    }
    return {
      error:
        kind === 'group'
          ? 'Choose a valid trigger: roll, prison, escape, office or personal rule.'
          : 'Choose a valid trigger: roll, prison, escape or office.',
    };
  }
  let who;
  if (kind === 'group') {
    if (raw.who !== undefined && raw.who !== null && raw.who !== 'any') {
      return { error: 'Group rules always trigger for anyone.' };
    }
    who = 'any';
  } else {
    if (raw.who !== 'self' && raw.who !== 'any') {
      return { error: 'Choose who the trigger applies to: self or any.' };
    }
    who = raw.who;
  }
  if (on === 'personal_rule') {
    const action = raw.action == null ? 'any' : raw.action;
    if (typeof action !== 'string' || !PERSONAL_RULE_ACTIONS.includes(action)) {
      return { error: 'Choose a valid personal-rule action.' };
    }
    return { trigger: { on, who, action } };
  }
  if (on === 'roll') {
    if (!Array.isArray(raw.faces) || raw.faces.length === 0) {
      return { error: 'Choose at least one roll face (1, 2 or 3).' };
    }
    const faces = [];
    for (const f of raw.faces) {
      const num = toInt(f);
      if (num === null || num < 1 || num > 3) {
        return { error: 'Roll faces must be 1, 2 or 3.' };
      }
      if (!faces.includes(num)) faces.push(num);
    }
    faces.sort((a, b) => a - b);
    return { trigger: { on, who, faces } };
  }
  // Non-roll triggers never carry faces.
  return { trigger: { on, who } };
}

function normalizeEffect(raw, kind, trigger) {
  if (!isPlainObject(raw)) return { error: 'Choose an effect for your rule.' };
  const type = raw.type;
  const allowed =
    kind === 'group'
      ? ['move', 'ticket', 'ticket_others', 'ignore_prison', 'retreat', 'lose_tickets', 'skip_turn', 'lose_tickets_others']
      : ['move', 'ticket', 'ignore_prison', 'retreat', 'lose_tickets', 'skip_turn', 'steal_ticket'];
  if (typeof type !== 'string' || !allowed.includes(type)) {
    if (type === 'ticket_others' && kind === 'personal') {
      return { error: 'Personal rules cannot give tickets to other players.' };
    }
    if (type === 'lose_tickets_others' && kind === 'personal') {
      return { error: 'Personal rules cannot take tickets from other players.' };
    }
    if (type === 'steal_ticket' && kind === 'group') {
      return { error: 'Group rules cannot steal tickets.' };
    }
    return { error: 'Choose a valid effect: move, ticket, retreat, lose tickets, skip turn or steal ticket.' };
  }
  if (type === 'ignore_prison') {
    const permitted =
      kind === 'group' ? trigger.on === 'prison' : trigger.on === 'prison' && trigger.who === 'self';
    if (!permitted) {
      return {
        error:
          kind === 'group'
            ? 'Ignore prison only works on a prison trigger.'
            : 'Ignore prison only works when I roll prison myself.',
      };
    }
    const n = toInt(raw.n);
    if (n !== 1 && n !== 2) return { error: 'Prison amount must be 1 or 2.' };
    return { effect: { type, n } };
  }
  if (type === 'ticket_others') {
    const n = toInt(raw.n);
    if (n !== 1) return { error: 'Giving everyone else a ticket must be exactly 1 ticket.' };
    return { effect: { type, n: 1 } };
  }
  if (type === 'lose_tickets_others') {
    const n = toInt(raw.n);
    if (n !== 1) return { error: 'Taking tickets from everyone else must be exactly 1 ticket.' };
    return { effect: { type, n: 1 } };
  }
  if (type === 'steal_ticket') {
    if (trigger.who !== 'any') {
      return { error: 'Stealing a ticket only works when anyone triggers it.' };
    }
    const n = toInt(raw.n);
    if (n !== 1) return { error: 'Stealing a ticket must be exactly 1 ticket.' };
    return { effect: { type, n: 1 } };
  }
  if (type === 'lose_tickets') {
    if (raw.n === 'all') return { effect: { type, n: 'all' } };
    const n = toInt(raw.n);
    if (n !== 1 && n !== 2) return { error: 'Losing tickets must be all, 1 or 2.' };
    return { effect: { type, n } };
  }
  const n = toInt(raw.n);
  if (n !== 1 && n !== 2) {
    const label =
      type === 'move'
        ? 'Move'
        : type === 'ticket'
          ? 'Ticket'
          : type === 'retreat'
            ? 'Retreat'
            : type === 'skip_turn'
              ? 'Skip-turn'
              : 'Prison';
    return { error: `${label} amount must be 1 or 2.` };
  }
  return { effect: { type, n } };
}

function personalRuleText(trigger, effect) {
  let prefix;
  if (trigger.on === 'roll') {
    prefix =
      trigger.who === 'self'
        ? `When I roll ${rollFacesLabel(trigger.faces)}, `
        : `When anyone rolls ${rollFacesLabel(trigger.faces)}, `;
  } else if (trigger.on === 'prison') {
    prefix = trigger.who === 'self' ? 'When I roll prison, ' : 'When anyone rolls prison, ';
  } else if (trigger.on === 'escape') {
    prefix = trigger.who === 'self' ? 'When I escape prison, ' : 'When anyone escapes prison, ';
  } else {
    prefix = trigger.who === 'self' ? 'When I land on an office, ' : 'When anyone lands on an office, ';
  }
  const plural = effect.n === 1 ? '' : 's';
  let tail;
  if (effect.type === 'move') {
    tail = trigger.who === 'self' ? `move ${effect.n} extra.` : `I move ${effect.n} extra.`;
  } else if (effect.type === 'ticket') {
    tail = `${trigger.who === 'self' ? '' : 'I '}gain ${effect.n} escape ticket${plural}.`;
  } else if (effect.type === 'retreat') {
    tail = trigger.who === 'self' ? `retreat ${effect.n} tile${plural}.` : `they retreat ${effect.n} tile${plural}.`;
  } else if (effect.type === 'lose_tickets') {
    if (effect.n === 'all') {
      tail = trigger.who === 'self' ? 'lose all my escape tickets.' : 'they lose all their escape tickets.';
    } else {
      tail =
        trigger.who === 'self'
          ? `lose ${effect.n} escape ticket${plural}.`
          : `they lose ${effect.n} escape ticket${plural}.`;
    }
  } else if (effect.type === 'skip_turn') {
    if (trigger.who === 'self') {
      tail = effect.n === 1 ? 'miss my next turn.' : `miss my next ${effect.n} turns.`;
    } else {
      tail = effect.n === 1 ? 'they miss their next turn.' : `they miss their next ${effect.n} turns.`;
    }
  } else if (effect.type === 'steal_ticket') {
    tail = `I steal ${effect.n} escape ticket from them.`;
  } else {
    tail = `treat it as a ${effect.n} instead.`;
  }
  return prefix + tail;
}

function groupRuleText(trigger, effect) {
  let prefix;
  if (trigger.on === 'roll') prefix = `When anyone rolls ${rollFacesLabel(trigger.faces)}, `;
  else if (trigger.on === 'prison') prefix = 'When anyone rolls prison, ';
  else if (trigger.on === 'escape') prefix = 'When anyone escapes prison, ';
  else if (trigger.on === 'personal_rule') {
    prefix = `Whenever anyone ${PERSONAL_RULE_ACTION_PHRASE[trigger.action] || PERSONAL_RULE_ACTION_PHRASE.any}, `;
  } else prefix = 'When anyone lands on an office, ';
  const plural = effect.n === 1 ? '' : 's';
  let tail;
  if (effect.type === 'move') tail = `they move ${effect.n} extra.`;
  else if (effect.type === 'ticket') tail = `they gain ${effect.n} escape ticket${plural}.`;
  else if (effect.type === 'ticket_others') tail = `everyone else gains ${effect.n} ticket${plural}.`;
  else if (effect.type === 'retreat') tail = `they retreat ${effect.n} tile${plural}.`;
  else if (effect.type === 'lose_tickets') {
    tail = effect.n === 'all' ? 'they lose all their escape tickets.' : `they lose ${effect.n} escape ticket${plural}.`;
  } else if (effect.type === 'skip_turn') {
    tail = effect.n === 1 ? 'they miss their next turn.' : `they miss their next ${effect.n} turns.`;
  } else if (effect.type === 'lose_tickets_others') {
    tail = `everyone else loses ${effect.n} escape ticket${plural}.`;
  } else tail = `treat it as a ${effect.n} instead.`;
  return prefix + tail;
}

function effectCategory(effect) {
  if (effect.type === 'ignore_prison') return 'prison';
  if (effect.type === 'move') return 'move';
  if (effect.type === 'ticket' || effect.type === 'ticket_others') return 'ticket';
  return 'sabotage';
}

function builtRuleId(kind, trigger, effect) {
  const detail =
    trigger.on === 'roll'
      ? trigger.faces.join('')
      : trigger.on === 'personal_rule'
        ? trigger.action || 'any'
        : 'x';
  const prefix = kind === 'group' ? 'built_g' : 'built_p';
  return `${prefix}_${trigger.on}_${trigger.who}_${detail}_${effect.type}_${effect.n}`;
}

function buildRule(kind, trigger, effect) {
  try {
    const t = normalizeTrigger(trigger, kind);
    if (t.error) return { ok: false, error: t.error };
    const e = normalizeEffect(effect, kind, t.trigger);
    if (e.error) return { ok: false, error: e.error };
    const text = kind === 'group' ? groupRuleText(t.trigger, e.effect) : personalRuleText(t.trigger, e.effect);
    const rule = {
      id: builtRuleId(kind, t.trigger, e.effect),
      built: true,
      kind,
      category: effectCategory(e.effect),
      text,
      letters: letterCount(text),
      trigger: t.trigger,
      effect: e.effect,
    };
    return { ok: true, rule };
  } catch {
    return { ok: false, error: 'Could not build that rule.' };
  }
}

export function buildPersonalRule(trigger, effect) {
  return buildRule('personal', trigger, effect);
}

export function buildGroupRule(trigger, effect) {
  return buildRule('group', trigger, effect);
}
