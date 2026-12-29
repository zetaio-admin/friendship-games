// Rules Race — copy, rules, slides and small shared render helpers for TV + phone.

export const CATEGORY_META = {
  move: { label: 'Movement', tone: 'mint' },
  ticket: { label: 'Tickets', tone: 'sky' },
  prison: { label: 'Prison', tone: 'flame' },
  sabotage: { label: 'Sabotage', tone: 'flame' },
};

/** Cameo silhouette used for racer tokens (TV + phone). */
export const RACER_ICON =
  '<svg viewBox="0 0 24 24" aria-hidden="true"><circle cx="12" cy="8.2" r="3.6" fill="currentColor"/><path d="M4.5 20.4c.6-4 3.7-6.4 7.5-6.4s6.9 2.4 7.5 6.4z" fill="currentColor"/></svg>';

/** Inline SVG icons (Midnight Studio: icons are inline SVG, never emoji). */
export const ICONS = {
  lock: '<svg class="rr-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="5" y="10.6" width="14" height="9.4" rx="2.4" fill="currentColor"/><path d="M8.2 10.6V8a3.8 3.8 0 0 1 7.6 0v2.6" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/></svg>',
  ticket:
    '<svg class="rr-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M4 8.2A2.2 2.2 0 0 1 6.2 6h11.6A2.2 2.2 0 0 1 20 8.2v1.6a2.2 2.2 0 0 0 0 4.4v1.6a2.2 2.2 0 0 1-2.2 2.2H6.2A2.2 2.2 0 0 1 4 15.8v-1.6a2.2 2.2 0 0 0 0-4.4z" fill="none" stroke="currentColor" stroke-width="2" stroke-linejoin="round"/><path d="M9.4 7.8v8.4" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-dasharray="0.1 2.6"/></svg>',
  die: '<svg class="rr-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="3.6" fill="none" stroke="currentColor" stroke-width="2"/><circle cx="8.6" cy="8.6" r="1.5" fill="currentColor"/><circle cx="15.4" cy="8.6" r="1.5" fill="currentColor"/><circle cx="12" cy="12" r="1.5" fill="currentColor"/><circle cx="8.6" cy="15.4" r="1.5" fill="currentColor"/><circle cx="15.4" cy="15.4" r="1.5" fill="currentColor"/></svg>',
  again:
    '<svg class="rr-svg" viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M19.2 12a7.2 7.2 0 1 1-2.1-5.1" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round"/><path d="M19.6 4.6v3.8h-3.8" fill="none" stroke="currentColor" stroke-width="2.2" stroke-linecap="round" stroke-linejoin="round"/></svg>',
  briefcase:
    '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="3.4" y="7.4" width="17.2" height="11.8" rx="2.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M9 7.4V6a2 2 0 0 1 2-2h2a2 2 0 0 1 2 2v1.4" fill="none" stroke="currentColor" stroke-width="2"/><path d="M3.6 12.8h16.8" stroke="currentColor" stroke-width="2"/></svg>',
  bars: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><rect x="4" y="4" width="16" height="16" rx="2.6" fill="none" stroke="currentColor" stroke-width="2"/><path d="M8.7 4.4v15.2M12 4.4v15.2M15.3 4.4v15.2" stroke="currentColor" stroke-width="1.8"/></svg>',
  flag: '<svg viewBox="0 0 24 24" aria-hidden="true" focusable="false"><path d="M6.2 21V3.6" stroke="currentColor" stroke-width="2.4" stroke-linecap="round"/><path d="M7.4 4.4h10.8l-2.6 3.9 2.6 3.9H7.4z" fill="currentColor"/></svg>',
};

export function categoryMeta(category) {
  return CATEGORY_META[category] || { label: 'Rule', tone: 'spot' };
}

export function faceLabel(face) {
  if (face === 'prison') return 'PRISON';
  if (face === 'escape') return 'ESCAPE PRISON';
  return String(face ?? '');
}

export function faceShort(face) {
  if (face === 'prison') return 'PRISON';
  if (face === 'escape') return 'ESCAPE';
  return String(face ?? '·');
}

/** Visual die face: pips for 1/2/3, bars for prison, open-door arrow for escape. */
export function dieFaceHTML(face, extraClass = '') {
  const cls = `rr-die-face ${extraClass}`.trim();
  if (face === 'prison') {
    return `<span class="${cls} is-prison" role="img" aria-label="Prison">
      <span class="rr-die-bars" aria-hidden="true"><i></i><i></i><i></i></span>
      <span class="rr-die-word">PRISON</span>
    </span>`;
  }
  if (face === 'escape') {
    return `<span class="${cls} is-escape" role="img" aria-label="Escape prison">
      <span class="rr-die-key" aria-hidden="true">⇥</span>
      <span class="rr-die-word">ESCAPE</span>
    </span>`;
  }
  const n = Number(face);
  if (n >= 1 && n <= 3) {
    const pips = Array.from({ length: n }, () => '<i></i>').join('');
    return `<span class="${cls} is-num n${n}" role="img" aria-label="${n}">
      <span class="rr-pips" aria-hidden="true">${pips}</span>
    </span>`;
  }
  return `<span class="${cls} is-empty" role="img" aria-label="No roll yet"><span class="rr-die-blank" aria-hidden="true">?</span></span>`;
}

/** Short ticker line for a public event (TV + phone flashes). */
export function eventTicker(ev) {
  if (!ev) return null;
  switch (ev.type) {
    case 'prep_started':
      return { tag: 'PREP', tone: 'spot', text: `Set 1 personal rule — pick a card or build your own (${ev.prepSeconds}s).` };
    case 'rule_picked':
      return { tag: 'PREP', tone: 'spot', text: `${ev.playerName} picked a personal rule (${ev.pickedCount}/${ev.totalPlayers}).` };
    case 'race_started': {
      const order = (ev.turnOrder || []).map((t) => t.name).join(' → ');
      return { tag: 'RACE', tone: 'mint', text: `Round 1 — race started. Turn order: ${order}` };
    }
    case 'turn_started': {
      const turnTag = ev.turnNumber && ev.turnTotal ? `TURN ${ev.turnNumber}/${ev.turnTotal}` : 'TURN';
      const where = ev.raceRound != null && ev.turnNumber && ev.turnTotal ? ` — Round ${ev.raceRound}, Turn ${ev.turnNumber} of ${ev.turnTotal}` : '';
      return { tag: turnTag, tone: 'spot', text: `${ev.playerName}'s turn to roll${where}.` };
    }
    case 'roll':
      return {
        tag: ev.extra ? 'BONUS ROLL' : 'ROLL',
        tone: ev.face === 'prison' ? 'flame' : ev.face === 'escape' ? 'sky' : 'paper',
        text: `${ev.playerName} rolled ${faceLabel(ev.face)}${ev.extra ? ' (bonus)' : ''}.`,
      };
    case 'rule_fired':
      if (ev.kind === 'personal') {
        return { tag: 'PERSONAL RULE', tone: 'personal', text: `${ev.ownerName}'s personal rule fired.`, personal: true };
      }
      return { tag: 'GROUP RULE', tone: 'group', text: `Group rule: ${ev.ruleText}` };
    case 'ticket_gained':
      if (ev.reason === 'others') return { tag: 'TICKET', tone: 'sky', text: `Everyone else gained ${ev.amount} ticket${ev.amount === 1 ? '' : 's'}.` };
      return { tag: 'TICKET', tone: 'sky', text: `${ev.playerName} gained ${ev.amount} escape ticket${ev.amount === 1 ? '' : 's'}.` };
    case 'die_move':
      return { tag: 'MOVE', tone: 'mint', text: `${ev.playerName} moved ${ev.from} → ${ev.to}.` };
    case 'rule_move':
      return { tag: 'RULE MOVE', tone: 'mint', text: `${ev.playerName} moved ${ev.from} → ${ev.to} by a rule.` };
    case 'prison_blocked':
      return { tag: 'PRISON', tone: 'sky', text: `${ev.playerName} is safe on START — prison ignored.` };
    case 'rule_retreat':
      return { tag: 'SABOTAGE', tone: 'flame', text: `${ev.playerName} retreated ${ev.amount} tile${ev.amount === 1 ? '' : 's'} (${ev.from} → ${ev.to}).` };
    case 'tickets_lost':
      return {
        tag: 'SABOTAGE',
        tone: 'flame',
        text: ev.all ? `${ev.playerName} lost all their escape tickets.` : `${ev.playerName} lost ${ev.amount} escape ticket${ev.amount === 1 ? '' : 's'}.`,
      };
    case 'ticket_stolen':
      return { tag: 'SABOTAGE', tone: 'flame', text: `${ev.toName} stole ${ev.amount} escape ticket${ev.amount === 1 ? '' : 's'} from ${ev.fromName}.` };
    case 'turn_skip_set':
      return { tag: 'SABOTAGE', tone: 'flame', text: `${ev.playerName} will miss ${ev.turns > 1 ? `their next ${ev.turns} turns` : 'their next turn'}.` };
    case 'turn_skipped': {
      const where = ev.raceRound != null && ev.turnNumber && ev.turnTotal ? ` (Round ${ev.raceRound} · Turn ${ev.turnNumber}/${ev.turnTotal})` : '';
      return { tag: 'SKIP', tone: 'flame', text: `${ev.playerName} misses their turn${where}${ev.turnsLeft > 0 ? ` — ${ev.turnsLeft} more to skip` : ''}.` };
    }
    case 'player_imprisoned':
      return { tag: 'PRISON', tone: 'flame', text: `${ev.playerName} was sent to the prison cell.` };
    case 'prison_escape':
      return {
        tag: 'ESCAPE',
        tone: 'sky',
        text: `${ev.playerName} escaped prison${ev.via === 'ticket' ? ' with a ticket' : ''}${ev.via === 'roll' ? ' — and rolls again' : ' — and rolls immediately'}.`,
      };
    case 'office_landed':
      return { tag: 'OFFICE', tone: 'gold', text: `${ev.playerName} landed on office tile ${ev.tile}.` };
    case 'office_resolved': {
      // Changing the group rule gets its own, fuller line from group_rule_changed.
      if (ev.choice === 'group_rule') return null;
      let text = `${ev.playerName} took an escape ticket.`;
      if (ev.choice === 'roll_again') text = `${ev.playerName} took a bonus roll.`;
      return { tag: 'OFFICE', tone: 'gold', text };
    }
    case 'group_rule_changed':
      return { tag: 'NEW GROUP RULE', tone: 'group', text: `${ev.byName} set the group rule: “${ev.ruleText}”` };
    case 'player_finished':
      return { tag: 'FINISH', tone: 'mint', text: `${ev.playerName} finished in place ${ev.place}!` };
    case 'round_completed':
      return {
        tag: 'ROUND COMPLETE',
        tone: 'round',
        text: `Round ${ev.round} complete — starting Round ${ev.nextRound}.`,
      };
    case 'rule_change_opened':
      return {
        tag: 'RULE CHANGE',
        tone: 'group',
        text: `Round ${ev.afterRound} complete — rule-change window open (${ev.seconds}s): swap or keep your secret rule.`,
      };
    case 'rule_change_closed':
      return { tag: 'RULE CHANGE', tone: 'round', text: `Rule changes locked after Round ${ev.afterRound} — starting Round ${ev.raceRound}.` };
    case 'game_over':
      return { tag: 'GAME OVER', tone: 'mint', text: `${ev.winnerName} wins Rules Race!` };
    default:
      return null;
  }
}

// ---------------------------------------------------------------------------
// Rules copy (phone briefing + rules sheet)
// ---------------------------------------------------------------------------

export function rulesSections() {
  return [
    {
      heading: 'The idea',
      html: `<p>Everyone races a token along a tile track from <b>Start</b> to <b>Finish</b>. Before the race, each player secretly sets one <b>personal rule</b> — pick one of four cards or <b>build your own</b> from trigger + effect blocks. During the race, anyone who lands on an <b>office tile</b> can set a public <b>group rule</b> that applies to the whole table.</p>
        <p>When you reach the finish tile you are done and earn your placing. Finish order decides the game-night points.</p>
        <p><b>Rounds vs turns:</b> the race runs in continuous <b>rounds</b>. In each round every active racer takes one <b>turn</b>, one player at a time in the fixed turn order. After each roll, the TV shows the roll boldly and resolves all matching rules sequentially before unlocking the next player’s Roll button. Rounds flow automatically — with a <b>rule-change window</b> opening every 3 complete rounds.</p>`,
    },
    {
      heading: 'Prep: your secret personal rule',
      html: `<p>After the draw, every phone shows <b>4 personal rule cards</b> and a <b>“Build your own”</b> tab. Set <b>1</b> rule secretly — it stays pinned to your phone until you change it in a rule-change window. Nobody else sees its text; the table only hears “<i>Name</i>'s personal rule fired” when it triggers.</p>
        <ul>
          <li><b>Build your own rule</b> from blocks: choose <b>who</b> it watches (I / anyone), the <b>event</b> (roll 1, 2 or 3 — pick several faces if you like — or prison, escape, office), then the <b>effect</b> — helpful (<b>move +1/+2</b>, <b>gain 1/2 escape tickets</b>, or on prison <b>treat the roll as a 1/2</b>) or <b>sabotage</b> (<b>retreat 1/2</b>, <b>lose all/1 tickets</b>, <b>miss next turn</b>, or — watching anyone — <b>steal 1 ticket</b>). Your phone previews the exact wording and letter count.</li>
          <li><b>Sabotage cards:</b> the rule pool now mixes helpful and nasty rules. Personal sabotage rules that watch <b>anyone</b> hit whoever rolled (retreat them, strip their tickets, steal a ticket, or make them miss a turn); self-watching ones can backfire on you. Group rules can do the same to every roller — or hit <b>everyone else</b> with a ticket loss.</li>
          <li><b>Turn order</b> = number of letters in the chosen or built rule (spaces, digits and symbols ignored). <b>Shorter rules act first.</b> Turn order is fixed for the race — changing your rule later does not reorder turns.</li>
          <li>If two rules have the same letter count, the private <b>seat draw</b> (your racer number from the draw at the start) breaks the tie — lower number goes first.</li>
          <li>If the draft timer runs out, your first card is picked automatically.</li>
        </ul>`,
    },
    {
      heading: 'Rule change windows — every 3 rounds',
      html: `<p>After every <b>3 complete rounds</b> (each active player has taken one turn per round), a <b>rule-change window</b> opens instead of the next round starting straight away.</p>
        <ul>
          <li>Every racing player gets <b>4 fresh personal rule cards</b> (never their current rule) on their phone — and may also <b>build a brand-new rule</b> from blocks.</li>
          <li>Secretly <b>swap</b> to one of the new cards, swap to a rule you built, or <b>keep</b> your current rule. The table only hears that the window happened — never who changed or what they picked.</li>
          <li>If you have already finished, you sit this window out. Your turn order stays exactly the same.</li>
          <li>The window has the draft timer; if it runs out (or the host forces it), anyone undecided <b>keeps their current rule</b>, and the next round starts right away.</li>
        </ul>`,
    },
    {
      heading: 'Turns, the die & your roll',
      html: `<p>The standard die has six faces: <b>1, 1, 2, 3, PRISON, ESCAPE PRISON</b>.</p>
        <ul>
          <li><b>1, 2 or 3</b> — move forward that many tiles.</li>
          <li><b>PRISON</b> — your token goes to the prison cell. Your place on the track is saved. <b>Safe on START:</b> while your token is still on tile 0 (START), a PRISON roll cannot send you to prison — it is ignored (the face still counts for rules that trigger on prison).</li>
          <li><b>ESCAPE PRISON</b> — if you are in prison, you are released and <b>roll again immediately</b>. If you are not in prison, nothing happens.</li>
          <li>Reaching or passing the <b>Finish</b> tile finishes you. Finished players are skipped and their personal rules stop firing.</li>
          <li><b>Turn vs round:</b> on your turn you roll the die (and choose any office benefit). When every active racer has taken their turn in a round, the next round begins automatically — with a rule-change window opening first after Rounds 3, 6, 9…</li>
        </ul>`,
    },
    {
      heading: 'Rules fire sequentially (Group first, #1 → #n)',
      html: `<p>After each roll, the roll result stays pinned visibly while rules resolve one step at a time (the next player’s Roll button stays locked until every rule finishes):</p>
        <ul>
          <li><b>1. Group rule fires FIRST (#1 → #n):</b> the active public group rule resolves first (sweeping players <b>#1 to #n</b> when it applies to others) and <b>takes precedence over conflicting personal rules</b> on the same player.</li>
          <li><b>2. Personal rules fire SECOND (#1 → #n):</b> matching secret personal rules announce and apply sequentially from player <b>#1 to #n</b>. If a personal rule contradicts what the group rule just did to the same player, the <b>group rule applies</b>.</li>
          <li><b>Personal “anyone” rules exclude you:</b> personal rules watching <b>anyone</b> only trigger when <b>another player</b> causes the event — never when the rule’s owner does.</li>
          <li><b>3. Group rules countering personal rules:</b> group rules can react whenever anyone moves forward, gains/loses/steals tickets, retreats, avoids prison, or triggers any effect <b>due to a personal rule</b>.</li>
          <li>Rule movement is added after the die movement. Movement from a rule can finish you, but <b>landing on an office by rule movement gives no office benefit</b>.</li>
          <li>A rule that converts PRISON into a move counts as a die move of that many tiles.</li>
          <li><b>Sabotage timing:</b> retreat happens after the die (and rule) movement; losing/stealing tickets is immediate; a skipped turn is consumed the next time that player would roll (they are marked as having acted for that round).</li>
        </ul>`,
    },
    {
      heading: 'Prison & escape tickets',
      html: `<p>While in prison, you roll each turn as normal:</p>
        <ul>
          <li><b>Numbers</b> do not move you; <b>PRISON</b> keeps you in; only <b>ESCAPE PRISON</b> frees you — then you roll again immediately.</li>
          <li>If you hold an <b>escape ticket</b>, you may spend 1 ticket before rolling: leave prison and roll immediately.</li>
          <li>You can still collect tickets from rules while in prison. Escape rules fire whenever you leave prison (by ticket or by rolling escape).</li>
        </ul>`,
    },
    {
      heading: 'Offices & the group rule',
      html: `<p>Three tiles on the track are <b>offices</b>. If the <b>die movement itself</b> ends on an office (not rule movement), choose one benefit:</p>
        <ul>
          <li><b>Escape ticket</b> — gain 1 ticket.</li>
          <li><b>Roll again</b> — take one bonus roll immediately. The bonus roll never opens another office.</li>
          <li><b>Change the group rule</b> — replace the current group rule with one of two offered cards (the current rule is never offered back) or <b>build your own group rule</b> from blocks: when anyone rolls 1, 2 or 3, rolls prison, escapes prison, lands on an office, or <b>does something due to a personal rule</b> (moves forward, gains/loses/steals tickets, retreats, misses a turn, avoids prison, or triggers any personal rule) → helpful (move +1/+2, gain 1/2 tickets, everyone else gains 1 ticket), sabotage (retreat 1/2, lose all/1 tickets, miss next turn, everyone else loses 1 ticket), or on prison treat it as a 1/2 instead. Group rules always take precedence over personal rules.</li>
        </ul>
        <p>The <b>current group rule</b> is public and shown on the TV and every phone. There is no group rule until someone sets one.</p>`,
    },
    {
      heading: 'Final ranking & points',
      html: `<p>Players rank by <b>finish order</b>. (If the race ever ends early, unfinished players rank by furthest tile, then escape tickets, then seat draw.)</p>
        <div class="rr-pay-table">
          <div><span>1st place</span><b>+4</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
          <div><span>Everyone else</span><b>0</b></div>
        </div>
        <p>At game end every personal rule is revealed on the final screen.</p>`,
    },
    {
      heading: 'Timers & host',
      html: `<p>The <b>turn timer</b> runs only during the current racer's turn: if you do not roll in time, the die rolls for you. Office choice timer: if you do not choose, you take an <b>escape ticket</b>. Draft timer: unpicked hands auto-pick their first card. Rule-change timer: undecided players keep their current rule.</p>
        <p><b>Turns and rounds run automatically</b> one player at a time in the fixed order — after each roll, rules resolve step-by-step on the TV before the next player can roll. The host can pause/resume the clock, force the current step to resolve immediately (including skipping rule resolution or closing a rule-change window), or restart the game.</p>`,
    },
  ];
}

export function renderRulesHTML() {
  return `<div class="rules-doc rr-rules-doc">${rulesSections()
    .map((s) => `<details class="rule-sec" open><summary>${s.heading}</summary><div class="rule-body">${s.html}</div></details>`)
    .join('')}</div>`;
}

// ---------------------------------------------------------------------------
// TV slides (waiting room + pre-game briefing carousel)
// ---------------------------------------------------------------------------

export function tvSlides() {
  return [
    {
      kicker: 'RULES RACE · THE SECRET',
      title: 'Write the rules. Then race.',
      html: `<p class="rr-slide-lead">Every player secretly sets one <b>personal rule</b> — pick a card or build your own from blocks. Then everyone races along the tile track — and the table shares one public <b>group rule</b>.</p>
        <div class="rr-slide-two">
          <div class="rr-slide-pill"><b>Personal rule</b><span>Secret on your phone. Shorter rule = earlier turn.</span></div>
          <div class="rr-slide-pill"><b>Group rule</b><span>Public on the TV. Set by landing on an office.</span></div>
        </div>
        <p class="rr-slide-note">Only the fact that a personal rule fired is announced — never its text, until the game ends.</p>`,
    },
    {
      kicker: 'THE BOARD',
      title: 'A rectangular track around the prison',
      html: `<ul class="rr-slide-list">
          <li><b>Track tiles</b> frame the board clockwise from Start to Finish. Tokens move forward by the die.</li>
          <li><b>3 office tiles</b> are marked with a briefcase. Land on one <b>by die roll</b> to choose a benefit.</li>
          <li><b>Prison cell</b> sits in the spare frame cell beside Finish and Start. Rolled PRISON? Your token goes there until you escape — unless you are still safe on START (tile 0).</li>
          <li><b>Centre stage</b> shows the big rolled die face and who rolled it.</li>
          <li><b>Finish tile:</b> reaching it finishes you. Finish order decides the ranking.</li>
        </ul>`,
    },
    {
      kicker: 'TURN ORDER',
      title: 'Shorter rule, earlier turn',
      html: `<p class="rr-slide-lead">Your personal rule card shows its <b>letter count</b>. The fewest letters acts first; ties go to the lower private seat draw from the start.</p>
        <ul class="rr-slide-list">
          <li>Pick 1 of your 4 cards — or build your own rule from blocks — during the draft. The library mixes helpful and sabotage cards (retreat, strip/steal tickets, miss a turn). Turn order is fixed for the whole race.</li>
          <li>Your chosen rule stays visible on your phone, secret from everyone else.</li>
          <li>When it triggers, the TV shows “<i>Name</i>'s personal rule fired” without revealing the rule.</li>
        </ul>`,
    },
    {
      kicker: 'ROUNDS & TURNS',
      title: 'Continuous rounds & rule-change windows',
      html: `<p class="rr-slide-lead"><b>Rounds flow automatically:</b> each round every active racer takes one <b>turn</b>, one player at a time. After each roll, the TV shows the roll result boldly and resolves matching <b>Group rules (#1 → #n)</b> then <b>Personal rules (#1 → #n)</b> before the next player rolls. After <b>Rounds 3, 6 and 9…</b>, a <b>rule-change window</b> opens.</p>
        <ul class="rr-slide-list">
          <li>Each racing phone gets <b>4 fresh personal rule cards</b> — secretly swap to a card, build and swap to a new rule, or keep your current rule.</li>
          <li>Nobody learns who changed or what they picked. Finished players sit out; turn order never changes.</li>
          <li>Window timer runs out (or host forces) → undecided players keep their current rule, and the next round starts straight away.</li>
        </ul>`,
    },
    {
      kicker: 'THE DIE',
      title: '1 · 1 · 2 · 3 · PRISON · ESCAPE PRISON',
      html: `<ul class="rr-slide-list">
          <li><b>Numbers</b> move your token forward. Reaching Finish finishes you.</li>
          <li><b>PRISON</b> sends your token to the prison cell — but not while you are still on the START tile (tile 0). Numbers do nothing inside — only ESCAPE PRISON or a ticket gets you out.</li>
          <li><b>ESCAPE PRISON</b> frees a prisoner and they roll again immediately; outside prison it does nothing.</li>
          <li>Rolling a number lands your token; then rules resolve sequentially (<b>Group rule first #1 → #n</b>, then <b>Personal rules #1 → #n</b> — Group rule wins any conflict).</li>
        </ul>`,
    },
    {
      kicker: 'OFFICES & THE GROUP RULE',
      title: 'Bend the game for everyone',
      html: `<p class="rr-slide-lead">Landing on an office <b>by die roll</b> lets you choose:</p>
        <div class="rr-slide-three">
          <div class="rr-slide-pill"><b>Ticket</b><span>+1 escape ticket</span></div>
          <div class="rr-slide-pill"><b>Bonus roll</b><span>Roll again — never opens another office</span></div>
          <div class="rr-slide-pill"><b>Group rule</b><span>Pick an offered rule or build helpful/sabotage rules</span></div>
        </div>
        <p class="rr-slide-note">Rule movement onto an office gives no benefit. The current group rule is always shown on screen.</p>`,
    },
    {
      kicker: 'PRISON & TICKETS',
      title: 'One face out — or spend a ticket',
      html: `<ul class="rr-slide-list">
          <li>On your turn in prison, roll: only <b>ESCAPE PRISON</b> releases you — then roll immediately.</li>
          <li>Hold a ticket? Spend it before rolling to walk out and roll immediately.</li>
          <li>Tickets come from offices and rule effects. You can still gain them in prison.</li>
        </ul>`,
    },
    {
      kicker: 'FINAL SCORE',
      title: 'How the race pays out',
      html: `<p class="rr-slide-lead">Finish order sets the ranking. Unfinished players (if the race ends early) rank by furthest tile → tickets → seat draw.</p>
        <div class="rr-slide-table">
          <div><span>1st place</span><b>+4 game points</b></div>
          <div><span>2nd place</span><b>+2</b></div>
          <div><span>3rd place</span><b>+1</b></div>
          <div><span>Second-last</span><b>−1</b></div>
          <div><span>Last place</span><b>−2</b></div>
          <div><span>Everyone else</span><b>0</b></div>
        </div>
        <p class="rr-slide-note">At the end, all personal rules and the group rule are revealed on the final board.</p>`,
    },
  ];
}
