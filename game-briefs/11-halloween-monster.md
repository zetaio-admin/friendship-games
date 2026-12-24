# Halloween Monster — S2 · Day 3

| | |
|---|---|
| **Season** | The Devil's Plan: Death Room S2 (2025), Day 3 main match |
| **Players** | 11 in the show → **8–12** |
| **Tier** | A |
| **Priority** | 11 |
| **Effort** | M–L |
| **Suggested id** | `halloween-monster` |

## Premise
A chaotic RPG-flavoured bidding brawl: everyone starts with a dagger, can lock in a three-person alliance, and bids victory points to attack monster cards across three battlefields. Last hit takes the loot; allies split their spoils evenly. And there's a hidden PvP twist.

## Show rules (per the S2 episode summaries)
- **Setup:** each player starts with a **dagger**; players may form a **locked alliance of up to 3**.
- **Each round (three battlefields):** players secretly choose a battlefield and a weapon, then **bid victory points** to attack monster cards; attacks resolve in descending bid order.
- **Monsters:** the **last hit** on a monster takes its points/loot; defeated monsters are replaced. Alliances may transfer points before settlement; **alliance points are split evenly**; solo players keep their own.
- **Hidden twist:** a secret rule about vulnerable attack positions allows one player to eliminate another (in the show, Lee Sedol was eliminated this way). Make this an optional twist or a scoring penalty in the party version.
- **Scoring:** the highest scorers share **6 Pieces** (in the show).

## Party adaptation
- 8–12 players; three battlefields shown on TV each round; phones: pick battlefield + weapon, bid VP (simultaneous, secret), join/leave alliance (locked once formed), transfer points to allies before settlement.
- Remove player elimination: the hidden twist becomes a bounded effect (e.g., one "ambush" per game that steals a monster's loot or halves a rival's bid) — or leave it out entirely; keep it simple and legal.
- `optionDefs`: `rounds` (e.g., 6–10), `bidSeconds` (20–40), `allianceMax` (default 3), `alliancesOn` (on/off).
- Payout: suggested **1st +4, 2nd +2, 3rd +1, second-last −1, last −2** (or the show's "top scorers share 6" mapped to top-2 players).

## TV / phone split
- **TV:** three battlefields with the monster cards (scores, HP, loot), attack order reveal each round, alliance emblems, points transfer ticker, live scoreboard, final standings.
- **Phone:** battlefield + weapon picker, bid slider/numpad, alliance panel (invite/accept, locked tag), transfer composer, your victory points, log of attacks.

## Engine sketch
- State: `battlefields[3]` each with monster cards `{ id, name, hp, points, loot }`, `players[id] = { vp, weapon, allianceId, ambushUsed, lastHitCount }`, `alliances`, `bids`, `phase: 'bid' | 'resolve' | 'ended'`, `events`, timer.
- Actions: `{ type:'bid', battlefield, weapon, amount }`, `{ type:'alliance_invite', targetId }`, `{ type:'alliance_accept', inviteId }`, `{ type:'transfer', targetId, amount }`.
- Resolution (server): validate bids; attack monsters in descending bid order; apply last-hit loot; replace defeated monsters; split alliance points evenly; apply any twist; next round.
- Result: final VP ranking + payout; `players[{ id, name, rank, vp, points }]`; `headline`.
- Redaction: bids/weapons/alliance invites private until resolution; monsters/HP public.

## Build notes
- Verify exact combat rules (monster HP, bid-as-damage, weapon effects, loot rules, rounds per game) from the episode transcript before coding; the summary above captures structure only.
- The resolution engine is the complex part — write it pure with seeded rng and test every step.

## Test checklist
- Alliance locking & cap; secret bids; attack ordering & ties; last-hit loot & monster replacement; alliance split; transfers; twist bounds; round loop & end; payout; redaction; socket test + browser QA.

## Sources
- [The Devil's Plan: Death Room — Wikipedia](https://en.wikipedia.org/wiki/The_Devil%27s_Plan)
- [Einverne — S2 guide](https://games.einverne.info/guides/the-devils-plan-2)
- [tradergod/DevilsPlan — S2 index](https://github.com/tradergod/DevilsPlan)
