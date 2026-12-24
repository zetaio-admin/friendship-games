// Simulated-player brain for The Virus Game — used only by the Admin → Game tester.
// It receives the same private playerView a real phone gets (never hidden state) and
// returns candidate actions in priority order. The test runner tries each in turn
// and keeps the first one the engine accepts, so spent/invalid actions are harmless.
//
// Contract for any game's bot module:
//   export function actions(view, ctx) -> action | action[] | null
//   - view: the player's private view (mod.playerView(state, playerId, ctx))
//   - ctx:  { round }
//   - the runner applies at most one accepted action per bot per tick.

function rand(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

export function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const roll = (p) => rng() < p;
  const you = view?.you;
  if (!you || you.canAct === false || !you.alive) return [];

  const round = Number(view.round) || 0;
  const all = Array.isArray(view.players) ? view.players : [];
  const alive = all.filter((p) => p.alive);
  const others = alive.filter((p) => p.id !== you.id);
  const teammates = Array.isArray(view.teammates) ? view.teammates : [];
  const partnerIds = new Set(teammates.map((t) => t.id));
  const nonPartners = others.filter((p) => !partnerIds.has(p.id));
  const notices = Array.isArray(view.notices) ? view.notices : [];
  const roleTable = view.roleTable || {};
  const guessableRoles = Object.keys(roleTable).filter((k) => Number(roleTable[k]) > 0);

  // What this bot legitimately "knows": dead players' roles are public, and a
  // Journalist also remembers the results of their own investigations.
  const knownRoles = new Map();
  for (const p of all) if (!p.alive && p.role) knownRoles.set(p.id, p.role);
  for (const n of notices) {
    if (n.type === 'investigation_result' && n.targetId && n.role) knownRoles.set(n.targetId, n.role);
  }

  const out = [];

  // ---- Role abilities ----
  if (you.role === 'terrorist') {
    if (you.virusUsed === false) {
      const targets = nonPartners.length ? nonPartners : others;
      if (targets.length) out.push({ type: 'use_virus', targetId: rand(rng, targets).id });
    }
    if (you.antidoteAvailable && round >= 2 && roll(0.12)) {
      const self = alive.find((p) => p.id === you.id);
      const pool = [self, ...alive.filter((p) => partnerIds.has(p.id))].filter(Boolean);
      if (pool.length) out.push({ type: 'use_antidote', targetId: rand(rng, pool).id });
    }
    if (you.bulletAvailable && round >= 2 && roll(0.22) && nonPartners.length) {
      out.push({ type: 'use_bullet', targetId: rand(rng, nonPartners).id });
    }
  }

  if (you.role === 'officer' && you.shootAvailable && roll(0.5) && others.length) {
    out.push({ type: 'shoot', targetId: rand(rng, others).id });
  }

  if (you.role === 'journalist' && you.investigateAvailable && roll(0.75) && others.length) {
    const tried = new Set(notices.filter((n) => n.type === 'investigation_result').map((n) => n.targetId));
    const fresh = others.filter((p) => !tried.has(p.id));
    const pool = fresh.length ? fresh : others;
    out.push({ type: 'investigate', targetId: rand(rng, pool).id });
  }

  if (you.role === 'researcher' && you.researchAvailable && roll(0.75)) {
    const tried = new Set(notices.filter((n) => n.type === 'research_submitted').map((n) => n.targetId));
    const otherAlive = alive.filter((p) => p.id !== you.id);
    const fresh = otherAlive.filter((p) => !tried.has(p.id));
    const pool = fresh.length ? fresh : otherAlive;
    if (pool.length) out.push({ type: 'research', targetId: rand(rng, pool).id });
  }

  // ---- Everyone: one quick test, one sealed role guess per game ----
  if (you.testAvailable && roll(0.25)) out.push({ type: 'test' });

  if (you.guessAvailable && guessableRoles.length) {
    const guessTargets = you.role === 'terrorist' || you.role === 'researcher' ? nonPartners : others;
    if (roll(round <= 1 ? 0.35 : 0.5) && guessTargets.length) {
      const target = rand(rng, guessTargets);
      const known = knownRoles.get(target.id);
      const role = known && guessableRoles.includes(known) ? known : rand(rng, guessableRoles);
      out.push({ type: 'guess', targetId: target.id, role });
    }
  }

  return out;
}

export default { actions };
