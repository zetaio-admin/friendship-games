// Winning Streak Series #1: Rock Paper Scissors — Pure Rules Engine.
// Built on the reusable Winning Streak Series engine so upcoming Winning Streak
// games share the exact same gauntlet, Best-of-3 2-way tiebreaker, and 3+-way
// mini-streak tiebreaker architecture.

import { createWinningStreakGame, POINTS_PAYOUT } from '../shared/winning-streak-engine.js';

export const MIN_PLAYERS = 5;
export const MAX_PLAYERS = Infinity;
export const MOVES = Object.freeze(['rock', 'paper', 'scissors']);

const MOVE_LABELS = Object.freeze({
  rock: 'Rock',
  paper: 'Paper',
  scissors: 'Scissors',
});

const BEATS = Object.freeze({
  rock: 'scissors',
  paper: 'rock',
  scissors: 'paper',
});

const VERB = Object.freeze({
  rock: 'crushes',
  paper: 'covers',
  scissors: 'cuts',
});

export function compareRps(moveA, moveB) {
  if (moveA === moveB) return 'draw';
  return BEATS[moveA] === moveB ? 'challenger' : 'opponent';
}

export function describeClash(challengerMove, opponentMove, outcome, { timedOut = null } = {}) {
  if (timedOut === 'opponent') {
    return {
      challengerMove,
      opponentMove: null,
      label: `${MOVE_LABELS[challengerMove] || 'Move'} wins (rival timed out)`,
      verb: 'forfeit',
      timedOut,
    };
  }
  if (timedOut === 'challenger') {
    return {
      challengerMove: null,
      opponentMove,
      label: `${MOVE_LABELS[opponentMove] || 'Move'} wins (challenger timed out)`,
      verb: 'forfeit',
      timedOut,
    };
  }
  if (outcome === 'draw') {
    return {
      challengerMove,
      opponentMove,
      label: `Both threw ${MOVE_LABELS[challengerMove]} — Rethrow!`,
      verb: 'ties',
      timedOut: null,
    };
  }
  const winMove = outcome === 'challenger' ? challengerMove : opponentMove;
  const loseMove = outcome === 'challenger' ? opponentMove : challengerMove;
  return {
    challengerMove,
    opponentMove,
    label: `${MOVE_LABELS[winMove]} ${VERB[winMove]} ${MOVE_LABELS[loseMove]}`,
    verb: VERB[winMove],
    timedOut: null,
  };
}

export const meta = {
  id: 'winning-streak-rps',
  series: 'winning-streak',
  seriesTitle: 'Winning Streak Series',
  title: 'Winning Streak: Rock Paper Scissors',
  shortTitle: 'Winning Streak: RPS',
  tagline: 'Face the whole table in order. Longest streak takes the crown.',
  description:
    'Players step up in turn order to challenge every other player one by one at Rock Paper Scissors. One loss ends your run — longest streak wins. Ties for 1st go to a Best-of-3 face-off (2 players) or a tiebreaker Winning Streak (3+ players).',
  minPlayers: MIN_PLAYERS,
  maxPlayers: null,
  playersLabel: '5+ players',
  durationLabel: '15–25 min',
  accent: '#f25c54',
  tournament: { minBatchSize: 5, idealBatchSize: 6, maxBatchSize: 8 },
  optionDefs: [
    {
      key: 'turnSeconds',
      label: 'Throw timer',
      type: 'select',
      default: 15,
      choices: [
        { value: 10, label: '10 seconds (lightning)' },
        { value: 15, label: '15 seconds (standard)' },
        { value: 20, label: '20 seconds (table talk)' },
        { value: 30, label: '30 seconds (mind games)' },
      ],
    },
  ],
};

const rpsDuel = {
  create(challengerId, opponentId) {
    return {
      challengerId,
      opponentId,
      picks: {}, // { [playerId]: 'rock' | 'paper' | 'scissors' }
      lockedOrder: [],
    };
  },

  validate(duel, playerId, action) {
    if (action.type !== 'throw') return { ok: false, error: 'Pick Rock, Paper, or Scissors.' };
    if (duel.picks[playerId]) return { ok: false, error: 'Your throw is already locked in.' };
    const move = String(action.move || '').toLowerCase();
    if (!MOVES.includes(move)) return { ok: false, error: 'Choose Rock, Paper, or Scissors.' };
    return { ok: true };
  },

  apply(duel, playerId, action) {
    const move = String(action.move || '').toLowerCase();
    duel.picks[playerId] = move;
    duel.lockedOrder.push(playerId);

    const cMove = duel.picks[duel.challengerId];
    const oMove = duel.picks[duel.opponentId];
    if (!cMove || !oMove) return { resolved: false };

    const outcome = compareRps(cMove, oMove);
    return {
      resolved: true,
      outcome,
      summary: describeClash(cMove, oMove, outcome),
    };
  },

  onTimeout(duel, _now, rng = Math.random) {
    const cMove = duel.picks[duel.challengerId] || null;
    const oMove = duel.picks[duel.opponentId] || null;

    if (cMove && !oMove) {
      return {
        resolved: true,
        outcome: 'challenger',
        summary: describeClash(cMove, null, 'challenger', { timedOut: 'opponent' }),
      };
    }
    if (!cMove && oMove) {
      return {
        resolved: true,
        outcome: 'opponent',
        summary: describeClash(null, oMove, 'opponent', { timedOut: 'challenger' }),
      };
    }
    // Neither player picked in time — auto-throw random moves for both so the room never stalls
    const autoC = cMove || MOVES[Math.floor(rng() * MOVES.length)];
    const autoO = oMove || MOVES[Math.floor(rng() * MOVES.length)];
    duel.picks[duel.challengerId] = autoC;
    duel.picks[duel.opponentId] = autoO;
    const outcome = compareRps(autoC, autoO);
    return {
      resolved: true,
      outcome,
      summary: describeClash(autoC, autoO, outcome),
    };
  },

  publicView(duel, { reveal }) {
    const challengerLocked = !!duel.picks[duel.challengerId];
    const opponentLocked = !!duel.picks[duel.opponentId];
    return {
      challengerLocked,
      opponentLocked,
      // Strict secrecy: never expose moves until both lock in / reveal phase
      challengerMove: reveal ? duel.picks[duel.challengerId] || null : null,
      opponentMove: reveal ? duel.picks[duel.opponentId] || null : null,
    };
  },

  playerView(duel, playerId, { reveal }) {
    const isChallenger = playerId === duel.challengerId;
    const isOpponent = playerId === duel.opponentId;
    const inDuel = isChallenger || isOpponent;
    const myChoice = inDuel ? duel.picks[playerId] || null : null;
    return {
      canAct: inDuel && !myChoice && !reveal,
      locked: inDuel && !!myChoice,
      myChoice,
    };
  },

  describeAction(action) {
    if (action?.type === 'throw') {
      const m = MOVE_LABELS[String(action.move || '').toLowerCase()] || action.move;
      return { kind: 'throw', text: `locked in ${m}` };
    }
    return { kind: 'action', text: String(action?.type || 'action') };
  },
};

const engine = createWinningStreakGame({
  meta,
  duel: rpsDuel,
});

export const {
  createGame,
  beginRound1,
  handleAction,
  handleHostAction,
  onTimer,
  excludePlayer,
  describePlayerAction,
  isEnded,
  publicView,
  playerView,
} = engine;

export { POINTS_PAYOUT };
export default engine;
