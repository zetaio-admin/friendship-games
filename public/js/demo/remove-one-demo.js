// Pure browser-and-Node Remove One demo controller running on the real
// production Remove One rules engine + bot brain (zero network calls).
// Plays a 3-round mini-match (human "You" vs. 2 distinct bots: Maya & Kenji)
// ending at the Round 3 Checkpoint so newcomers feel the full bluff -> reveal ->
// score arc in under 90 seconds.
import * as engine from '../../games/remove-one/engine.js';
import * as baseBot from '../../games/remove-one/bot.js';

export const DEMO_ROUNDS = 3;

export const DEMO_BOTS = Object.freeze([
  { id: 'bot-maya', name: 'Maya', style: 'aggressive', label: 'Bluffs low' },
  { id: 'bot-kenji', name: 'Kenji', style: 'patient', label: 'Baits clashes' },
]);

function pickBotAction(state, botDef, rng) {
  const view = engine.playerView(state, botDef.id);
  const you = view?.you;
  if (!you || view.ended) return null;

  if (view.step === 'play' && you.canPlay) {
    const avail = Array.isArray(you.available) ? you.available.slice().sort((a, b) => a - b) : [];
    if (avail.length >= 2) {
      if (botDef.style === 'aggressive') {
        // Maya favors low cards plus a mid bluff card
        const a = avail[0];
        const midPool = avail.slice(1, Math.min(avail.length, 5));
        const b = midPool[Math.floor(rng() * midPool.length)] ?? avail[1];
        return { type: 'play', cards: [Math.min(a, b), Math.max(a, b)] };
      }
      if (botDef.style === 'patient') {
        // Kenji mixes a mid card with a higher sneaky survivor
        const lowIdx = avail.length > 2 ? (rng() < 0.5 ? 1 : 0) : 0;
        const a = avail[lowIdx];
        const highPool = avail.slice(Math.min(avail.length - 1, lowIdx + 1));
        const b = highPool[Math.floor(rng() * highPool.length)] ?? avail[avail.length - 1];
        return { type: 'play', cards: [Math.min(a, b), Math.max(a, b)] };
      }
    }
  }

  if (view.step === 'keep' && you.canKeep) {
    const opts = Array.isArray(you.keepOptions) ? you.keepOptions.slice().sort((a, b) => a - b) : [];
    if (opts.length === 2) {
      const played = view.roundState?.played || [];
      const otherCards = new Set();
      for (const row of played) {
        if (row.playerId !== botDef.id && Array.isArray(row.cards)) {
          for (const c of row.cards) otherCards.add(c);
        }
      }
      const [low, high] = opts;
      const lowThreatened = otherCards.has(low);
      const highThreatened = otherCards.has(high);
      if (botDef.style === 'aggressive') {
        // Maya pushes for the lowest unique unless heavily threatened
        if (!lowThreatened) return { type: 'keep', card: low };
        return { type: 'keep', card: rng() < 0.62 ? low : high };
      }
      if (botDef.style === 'patient') {
        // Kenji sidesteps obvious clashes to steal quiet points
        if (lowThreatened && !highThreatened) return { type: 'keep', card: high };
        return { type: 'keep', card: rng() < 0.45 ? low : high };
      }
    }
  }

  const fallback = baseBot.actions(view, { rng });
  return Array.isArray(fallback) && fallback.length ? fallback[0] : null;
}

function buildTableTalk(state) {
  if (state.step !== 'keep') return null;
  const played = state.roundState?.played || {};
  const youCards = played.you || [];
  const mayaCards = played['bot-maya'] || [];
  const kenjiCards = played['bot-kenji'] || [];

  const sharedMaya = youCards.find((c) => mayaCards.includes(c));
  if (sharedMaya != null) {
    return {
      speaker: 'Maya',
      quote: `“Don’t bother keeping ${sharedMaya}. That one’s mine.”`,
    };
  }
  const sharedKenji = youCards.find((c) => kenjiCards.includes(c));
  if (sharedKenji != null) {
    return {
      speaker: 'Kenji',
      quote: `“Keep ${sharedKenji} if you dare. Let’s see who blinks.”`,
    };
  }
  const sharedBots = mayaCards.find((c) => kenjiCards.includes(c));
  if (sharedBots != null) {
    return {
      speaker: 'Maya',
      quote: `“Me and Kenji both showed ${sharedBots}. Somebody’s bluffing.”`,
    };
  }
  const lowestYou = Math.min(...youCards);
  return {
    speaker: 'Kenji',
    quote: `“Everyone’s staring at that ${lowestYou}. Safe play might win this.”`,
  };
}

function computeDemoStandings(state) {
  const players = state.order.map((id) => state.players[id]);
  const sorted = players.slice().sort((a, b) => {
    const scoreDiff = engine.scoreOf(b) - engine.scoreOf(a);
    if (scoreDiff !== 0) return scoreDiff;
    if (b.marks !== a.marks) return b.marks - a.marks;
    if ((b.lastWinRound ?? -1) !== (a.lastWinRound ?? -1)) return (b.lastWinRound ?? -1) - (a.lastWinRound ?? -1);
    return a.draw - b.draw;
  });
  return sorted.map((p, idx) => ({
    rank: idx + 1,
    id: p.id,
    name: p.name,
    isYou: p.id === 'you',
    score: engine.scoreOf(p),
    cardPoints: p.cardPoints,
    marks: p.marks,
    checkpoints: p.checkpoints,
  }));
}

export function createRemoveOneDemo({ rng = Math.random, totalRounds = DEMO_ROUNDS } = {}) {
  const players = [
    { id: 'you', name: 'You' },
    { id: DEMO_BOTS[0].id, name: DEMO_BOTS[0].name },
    { id: DEMO_BOTS[1].id, name: DEMO_BOTS[1].name },
  ];
  const state = engine.createGame({
    players,
    options: { cycles: 1, playSeconds: 180, keepSeconds: 90 },
    now: Date.now(),
    rng,
  });
  engine.beginRound1(state, Date.now());

  let completedRounds = 0;
  let demoEnded = false;
  let selectedPair = [];

  function runBots() {
    if (demoEnded || state.ended) return;
    if (state.step !== 'play' && state.step !== 'keep') return;
    for (const botDef of DEMO_BOTS) {
      if (state.step === 'play' && state.pendingPlay[botDef.id]) continue;
      if (state.step === 'keep' && state.pendingKeep[botDef.id] != null) continue;
      const act = pickBotAction(state, botDef, rng);
      if (act) engine.handleAction(state, botDef.id, act, Date.now());
    }
  }

  function snapshot() {
    const view = engine.playerView(state, 'you');
    const standings = computeDemoStandings(state);
    const youRow = standings.find((r) => r.isYou) || standings[0];
    const winner = standings[0] || null;
    const cardMap = {};
    for (const c of view?.you?.cards || []) {
      cardMap[c.number] = { number: c.number, status: c.status };
    }
    return {
      round: state.round,
      totalRounds,
      completedRounds,
      step: demoEnded ? 'ended' : state.step,
      ended: demoEnded,
      selectedPair: selectedPair.slice(),
      available: view?.you?.available || [],
      cards: cardMap,
      keepOptions: view?.you?.keepOptions || [],
      played:
        state.step === 'keep'
          ? state.order.map((id) => ({
              playerId: id,
              name: state.players[id].name,
              isYou: id === 'you',
              cards: state.roundState?.played?.[id] || [],
            }))
          : state.lastRound?.played?.map((r) => ({ ...r, isYou: r.playerId === 'you' })) || null,
      lastRound: state.lastRound
        ? {
            ...state.lastRound,
            kept: state.lastRound.kept.map((k) => ({ ...k, isYou: k.playerId === 'you' })),
          }
        : null,
      tableTalk: buildTableTalk(state),
      standings,
      youRank: youRow?.rank || 1,
      winner,
    };
  }

  function toggleCard(cardNum) {
    if (demoEnded || state.step !== 'play') return { ok: false, error: 'Not choosing cards right now.' };
    const n = Number(cardNum);
    const view = engine.playerView(state, 'you');
    if (!view?.you?.available?.includes(n)) return { ok: false, error: 'Card is not available.' };
    const idx = selectedPair.indexOf(n);
    if (idx >= 0) {
      selectedPair.splice(idx, 1);
    } else if (selectedPair.length < 2) {
      selectedPair.push(n);
      selectedPair.sort((a, b) => a - b);
    } else {
      selectedPair = [selectedPair[1], n].sort((a, b) => a - b);
    }
    return { ok: true, selectedPair: selectedPair.slice() };
  }

  function submitPlay(cards = selectedPair) {
    if (demoEnded || state.step !== 'play') return { ok: false, error: 'Not in play step.' };
    if (!Array.isArray(cards) || cards.length !== 2) return { ok: false, error: 'Pick 2 cards.' };
    const res = engine.handleAction(state, 'you', { type: 'play', cards: cards.slice() }, Date.now());
    if (!res.ok) return res;
    selectedPair = [];
    runBots();
    return { ok: true, snapshot: snapshot() };
  }

  function submitKeep(card) {
    if (demoEnded || state.step !== 'keep') return { ok: false, error: 'Not in keep step.' };
    const res = engine.handleAction(state, 'you', { type: 'keep', card: Number(card) }, Date.now());
    if (!res.ok) return res;
    runBots();
    if (state.step === 'result' || state.ended) {
      completedRounds = state.round;
      if (state.round >= totalRounds || state.ended) {
        demoEnded = true;
      }
    }
    return { ok: true, snapshot: snapshot() };
  }

  function nextRound() {
    if (demoEnded) return { ok: false, error: 'Demo already finished.' };
    if (state.step !== 'result') return { ok: false, error: 'Round not finished yet.' };
    if (state.round >= totalRounds) {
      demoEnded = true;
      return { ok: true, snapshot: snapshot() };
    }
    const res = engine.handleHostAction(state, { type: 'startRound' }, Date.now());
    if (!res.ok) return res;
    selectedPair = [];
    return { ok: true, snapshot: snapshot() };
  }

  return {
    snapshot,
    toggleCard,
    submitPlay,
    submitKeep,
    nextRound,
  };
}
