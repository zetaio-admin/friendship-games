// Simulated-player brain for Hidden Word — used only by the Admin → Game tester.
// Same contract as every game's bot module:
//   export function actions(view, ctx) -> action | action[] | null
// May be async: Hidden Word's bot asks the same similarity scorer real players
// use (`ctx.similarity`) for a related clue / a plausible guess. It only ever
// sees its own phone view (playerView) and public clues.
import { WORD_BANK } from './words.js';

function pick(rng, arr) {
  return arr[Math.floor(rng() * arr.length)];
}

function norm(w) {
  return String(w ?? '')
    .toLowerCase()
    .trim()
    .replace(/[^a-z' -]/g, '');
}

function validClue(w, hidden, used) {
  const clean = norm(w);
  if (!clean || clean.includes(' ')) return false;
  if (clean === hidden) return false;
  if (used.has(clean)) return false;
  if (/^[a-z][a-z'-]*$/.test(clean) === false) return false;
  const hiddenTokens = hidden.split(' ').filter((t) => t.length >= 3);
  if (hiddenTokens.length > 1 && hiddenTokens.some((ht) => clean === ht || clean === ht + 's' || ht === clean + 's')) {
    return false;
  }
  return true;
}

async function findClue(view, ctx) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view.you || {};
  const hidden = norm(you.hiddenWord);
  const threshold = Number(view.threshold) || 95;
  const used = new Set((view.clues || []).map((c) => norm(c.word)).filter(Boolean));
  used.add(hidden);
  const sim = ctx.similarity;

  if (sim && typeof sim.closest === 'function' && hidden) {
    const exclude = [...used];
    let best = null;
    for (let attempt = 0; attempt < 4; attempt++) {
      let cand = null;
      try {
        cand = await sim.closest(hidden, exclude);
      } catch {
        cand = null;
      }
      if (!cand || !cand.word) break;
      const word = norm(cand.word);
      if (!validClue(word, hidden, used)) {
        exclude.push(word);
        continue;
      }
      let score = Number(cand.score);
      if (!Number.isFinite(score) && typeof sim.score === 'function') {
        try {
          const res = await sim.score(hidden, word);
          score = Number(res?.score);
        } catch {
          score = NaN;
        }
      }
      best = { word, score: Number.isFinite(score) ? score : 0 };
      if (best.score >= threshold) return { type: 'clue', word };
      // Keep looking for a closer related word; remember the best so far.
      exclude.push(word);
      used.add(word);
    }
    if (best) return { type: 'clue', word: best.word };
  }

  // Offline / no scorer: give a random unused word from the bank so the turn
  // still plays out (the clue just scores low).
  const pool = WORD_BANK.map(norm).filter((w) => validClue(w, hidden, used));
  if (pool.length) return { type: 'clue', word: pick(rng, pool) };
  return null;
}

async function findGuess(view, ctx) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const clues = (view.clues || []).map((c) => norm(c.word)).filter(Boolean);
  const lastClue = clues[clues.length - 1] || null;
  const sim = ctx.similarity;
  if (lastClue && sim && typeof sim.closest === 'function') {
    try {
      // The hidden word is the reference word most related to the setter's clue.
      const cand = await sim.closest(lastClue, clues);
      if (cand && cand.word) {
        const word = norm(cand.word);
        if (word && word !== lastClue) return { type: 'guess', words: [word] };
      }
    } catch {
      /* fall through to a simple guess */
    }
  }
  const pool = WORD_BANK.map(norm).filter((w) => w && !clues.includes(w));
  if (lastClue) return { type: 'guess', words: [lastClue] };
  if (pool.length) return { type: 'guess', words: [pick(rng, pool)] };
  return null;
}

export async function actions(view, ctx = {}) {
  const rng = typeof ctx.rng === 'function' ? ctx.rng : Math.random;
  const you = view?.you;
  if (!view || !you || view.ended) return [];

  if (view.step === 'pick' && you.isSetter) {
    const env = Array.isArray(you.envelope) ? you.envelope.filter(Boolean) : [];
    if (!env.length) return [];
    return [{ type: 'pick_word', word: pick(rng, env) }];
  }

  if (view.step === 'clue' && you.isSetter) {
    const clue = await findClue(view, ctx);
    return clue ? [clue] : [];
  }

  if (view.step === 'guess' && you.canGuess) {
    const guess = await findGuess(view, ctx);
    return guess ? [guess] : [];
  }

  return [];
}

/** Human-readable description of an action, for the admin test-bench activity log. */
export function describe(action) {
  if (!action || !action.type) return '';
  if (action.type === 'pick_word') return `picked “${action.word}”`;
  if (action.type === 'clue') return `clued “${action.word}”`;
  if (action.type === 'guess') {
    const words = Array.isArray(action.words) ? action.words : [action.word].filter(Boolean);
    return `guessed ${words.map((w) => `“${w}”`).join(', ') || '(blank)'}`;
  }
  if (action.type === 'buy_extra') return 'bought an extra answer slot';
  return action.type;
}

export default { actions, describe };
