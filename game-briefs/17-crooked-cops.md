# Crooked Cops — S2 · Day 1

| | |
|---|---|
| **Season** | The Devil's Plan: Death Room S2 (2025), Day 1 main match |
| **Players** | 14 in the show → **8–14** |
| **Tier** | A (played with 14) |
| **Priority** | 16 (flagship — deepest build) |
| **Effort** | L (graph map, teams, hidden movement, team chat, voting) |
| **Suggested id** | `crooked-cops` |

## Premise
A hidden-movement team thriller on a subway map: two thieves slip between stations collecting hidden Pieces while three police teams track them from radio clues and vote on arrests. But two of the cops are secretly on the thieves' payroll — and every team ends the game voting on whether it had a mole.

## Show rules (per the S2 episode summaries)
- **Roles (14):** **2 thieves**, **12 cops in three colour teams of 4**; among the cops, **2 corrupt cops** secretly help the thieves. Nobody knows who is corrupt except the corrupt cops and the thieves.
- **Map:** a subway map (176 stations in the show), with **28 stations secretly holding Pieces**.
- **Moves:** both sides move **up to 2 stations per round**; the thieves' moves are hidden, the cops patrol as teams.
- **Cops:** get movement clues via "radio" and **vote on arrests**. An arrest by a corrupt cop is **invalid** (and/or sabotages the team — verify the show rule).
- **Winning:** Thieves + undetected corrupt cops win Pieces (4 each per the recap) if the thieves escape with the loot / aren't caught. At the end, each team votes on whether it had a mole (affects outcomes — verify).
- The show ran this as Day 1 main match; rankings led to prison assignments.

## Party adaptation
- 8–14 players: for smaller sessions keep ratios — e.g. **8: 2 thieves + 2 teams of 3 (1 corrupt)**; **10–14: 2 thieves + 3 teams (2 corrupt)**. Pick team counts in `createGame` from N.
- **Map:** ship a compact graph of named stations (e.g. 40–60 stations on 3–4 lines) instead of 176; 8–12 Piece stations hidden at setup. TV renders the map with public events (radio clues, arrests, team positions if the show's version is semi-public); phones show secret moves and team chat.
- **Team chat** is the one place the platform's "no in-app chat" rule bends — teams need a private channel to coordinate. Implement a `team_chat` action rendered on phones (or a team notes feed on the TV? No — private to the team, ideally with a rate limit and no images). Alternatively, keep chat out and use in-person huddles if that's acceptable for the table; the brief recommends phone team chat for parity with the show.
- **Clock:** rounds with a movement + radio window (e.g. 45–75 s); host pause/resume/force.
- Payout: suggested **winning side (thieves + corrupt cops) +3 or +4 each**; cops who catch both thieves / arrest correctly share a smaller bonus; keep it simple and document (e.g., identical to the show: winning side +4 each, everyone else 0; plus a small +1 for a correct final mole vote).

## TV / phone split
- **TV:** subway map with lines/stations; public timeline of radio clues, patrol positions, arrest attempts and results; round counter/timer; caught/escaped status; the final role/mole reveal with each team's vote.
- **Phone:** your role; thieves → hidden move target (up to 2 stations) + loot list + partner status; cops → team chat, patrol move, arrest nomination/vote; corrupt cops → private line to the thieves' side (or shared secret channel); mole-vote ballot at the end; personal objectives.

## Engine sketch
- State: `graph` (stations + edges), `piecesAt` (hidden station→pieces), `roleAssignments` (thieves, corrupt, teams), `positions` (cops public per team, thieves hidden), `round`, `phase: 'move' | 'arrest_vote' | 'resolve' | 'mole_vote' | 'ended'`, `arrestVotes`, `events`, `timer`.
- Actions: `{ type:'thief_move', to }` (≤2 edges, hidden), `{ type:'cop_move', to }`, `{ type:'arrest_nominate', station }`, `{ type:'arrest_vote', yes }`, `{ type:'team_chat', text }`, `{ type:'mole_vote', targetId }`.
- Resolution: apply moves; cops' radio clue (true/false from corrupt cops — verify mechanic); collect Pieces on arrival; resolve arrests (corrupt arrests invalid); check escape/capture; end → winning side + payout; `players[{ id, name, role, team, points }]`; `headline` (e.g. "The Thieves get away").
- Redaction: roles & corrupt identities server-only until the final reveal; thief positions hidden from cops (except clues); chat scoped per team (thieves + corrupt cops share their own channel).

## Build notes
- This is the largest build on the shelf: start with the pure graph + role/team setup and hidden-movement engine tests; then the map renderer; then chat + votes; then reveals. A 40-station map and 3 teams is plenty.
- Anti-cheat: all roles and hidden positions live server-side; per-socket payloads must be filtered per audience (team chat to team only; thief view only for thieves).
- Verify exact numbers (stations, Piece count, movement, radio clue system, arrest & mole vote rules, payout) from the S2 transcripts before coding.

## Test checklist
- Role/team composition per player count; hidden move validation (≤2 edges, no impossible hops); Piece pickup & reservation; arrest voting incl. corrupt invalidation; radio clue generation; mole vote resolution; capture/escape win conditions; payout; strict redaction tests per role; socket integration for an 8- and 14-player room; browser QA of the map + one round.

## Sources
- [The Devil's Plan: Death Room — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S2 guide](https://games.einverne.info/guides/the-devils-plan-2)
- [Dexerto — S2 match results](https://www.dexerto.com/tv-movies/the-devils-plan-season-2-winners-eliminations-match-results-3190302/)
- [tradergod/DevilsPlan — S2 index](https://github.com/tradergod/DevilsPlan)
