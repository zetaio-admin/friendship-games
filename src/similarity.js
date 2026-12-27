/**
 * Hidden Word — AI similarity scoring service.
 *
 * How the 0–100% score works (and why it is model-agnostic):
 *
 *  1. EMBEDDINGS (primary, when a provider key is configured).
 *     Each word/phrase is sent to any OpenAI-compatible `/embeddings` endpoint
 *     (Vercel AI Gateway, OpenAI, or a custom provider). We then measure the
 *     cosine similarity between the clue vector and the hidden-word vector.
 *     Raw cosine values depend heavily on the model (and drift between
 *     models), so instead of showing raw cosine we calibrate it against a
 *     fixed reference vocabulary of common nouns (public/games/hidden-word/
 *     words.js):
 *
 *        score% = percentile of cos(clue, hidden) among { cos(ref, hidden) }
 *
 *     i.e. "this clue is closer to the hidden word than X% of common nouns
 *     are". The hidden word itself is excluded from the reference set, and a
 *     non-exact clue is capped at 99.9%. Reaching the threshold (default 95%)
 *     means the clue is in the top ~5% of related common nouns — the same
 *     feel as the show's 95% gauge, whatever embedding model is used.
 *
 *  2. WORDNET / DATAMUSE (keyless fallback, used when no embeddings provider
 *     is configured or the provider errors). Datamuse's `ml=` endpoint is
 *     backed by WordNet; relatedness ranks are mapped onto the same 0–100
 *     scale (rank 0 ≈ 96.8%, dropping ~1.15 per rank). Reverse lookups are
 *     capped below the threshold. This keeps the game playable with zero API
 *     keys (e.g. local dev / previews) at the cost of being less nuanced
 *     than a real embedding model.
 *
 *  3. LEXICAL (last resort when the network is unavailable). A small
 *     character/prefix similarity capped at 60% so it can never reach the
 *     default threshold on its own.
 *
 * Configuration (all optional):
 *   AI_GATEWAY_API_KEY            Vercel AI Gateway key → https://ai-gateway.vercel.sh/v1
 *                                 (model defaults to openai/text-embedding-3-small)
 *   OPENAI_API_KEY                Direct OpenAI → https://api.openai.com/v1
 *                                 (model defaults to text-embedding-3-small)
 *   HIDDEN_WORD_EMBEDDINGS_API_KEY / HIDDEN_WORD_EMBEDDINGS_URL / HIDDEN_WORD_EMBEDDINGS_MODEL
 *                                 Explicit custom OpenAI-compatible provider
 *                                 (URL may be a base like https://host/v1 or the
 *                                 full .../embeddings endpoint).
 *   HIDDEN_WORD_SCORER            auto (default) | embeddings | wordnet | lexical
 *   HIDDEN_WORD_PROVIDER_TIMEOUT_MS  (default 8000)
 *   HIDDEN_WORD_PROVIDER_COOLDOWN_MS (default 60000, after a provider failure)
 *
 * Secrets are never logged or returned by describe().
 */
import { CALIBRATION_ANCHORS } from '../public/games/hidden-word/words.js';

// Decoupled calibration anchors: ~240 balanced single-word nouns across 20
// everyday domains — completely independent of the 3,000+ playable WORD_BANK.
export const REFERENCE_WORDS = CALIBRATION_ANCHORS;

const DEFAULT_GATEWAY_BASE = 'https://ai-gateway.vercel.sh/v1';
const DEFAULT_GATEWAY_MODEL = 'openai/text-embedding-3-small';
const DEFAULT_OPENAI_BASE = 'https://api.openai.com/v1';
const DEFAULT_OPENAI_MODEL = 'text-embedding-3-small';
const DEFAULT_BATCH_SIZE = 96; // safe for OpenAI (2048), Voyage (1000), and Gemini (100)
const DATAMUSE_URL = 'https://api.datamuse.com/words';

// WordNet-fallback calibration constants (documented in the header).
const WN_FORWARD_TOP = 96.8;
const WN_FORWARD_STEP = 1.15;
const WN_FORWARD_FLOOR = 62;
const WN_REVERSE_TOP = 93.8;
const WN_REVERSE_STEP = 1.0;
const WN_REVERSE_FLOOR = 25;

export function normalizeTerm(raw) {
  return String(raw ?? '')
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/['’]/g, '')
    .replace(/[^a-z0-9]+/g, ' ')
    .trim()
    .replace(/\s+/g, ' ');
}

function round1(n) {
  return Math.round(n * 10) / 10;
}

function clamp(n, lo, hi) {
  return Math.max(lo, Math.min(hi, n));
}

/** Cosine similarity between two equal-length numeric vectors. */
export function cosine(a, b) {
  if (!a || !b || a.length === 0 || a.length !== b.length) return 0;
  let dot = 0;
  let na = 0;
  let nb = 0;
  for (let i = 0; i < a.length; i++) {
    const x = a[i];
    const y = b[i];
    dot += x * y;
    na += x * x;
    nb += y * y;
  }
  if (na === 0 || nb === 0) return 0;
  return dot / Math.sqrt(na * nb);
}

/** Number of entries in sorted ascending array that are strictly < value. */
function lowerBound(sorted, value) {
  let lo = 0;
  let hi = sorted.length;
  while (lo < hi) {
    const mid = (lo + hi) >> 1;
    if (sorted[mid] < value) lo = mid + 1;
    else hi = mid;
  }
  return lo;
}

/**
 * Percentile of `raw` within the reference vocabulary's similarities to the
 * target. `refScores` must be sorted ascending and already exclude the target
 * (and ideally the clue itself).
 */
export function percentileScore(raw, refScores) {
  if (!refScores || refScores.length === 0) return 0;
  const below = lowerBound(refScores, raw);
  return clamp((below / refScores.length) * 100, 0, 100);
}

/** Standard normal CDF Φ(z) via Abramowitz & Stegun erf approximation (max err < 1.5e-7). */
function normalCdf(z) {
  const sign = z < 0 ? -1 : 1;
  const x = Math.abs(z) / Math.SQRT2;
  const t = 1 / (1 + 0.3275911 * x);
  const poly =
    (((((1.061405429 * t - 1.453152027) * t + 1.421413741) * t - 0.284496736) * t + 0.254829592) * t);
  const erf = 1 - poly * Math.exp(-x * x);
  return 0.5 * (1 + sign * erf);
}

/**
 * Smooth Z-score calibration against a balanced anchor distribution:
 *   z = (raw - mean) / std  →  Φ(z) * 100
 * Eliminates finite-sample step jumps and category crowding while preserving
 * the intuitive percentile scale (z = +1.645σ ≈ 95.0%).
 */
export function zScorePercent(raw, refScores) {
  if (!refScores || refScores.length < 2) return percentileScore(raw, refScores);
  let sum = 0;
  for (let i = 0; i < refScores.length; i++) sum += refScores[i];
  const mean = sum / refScores.length;
  let sq = 0;
  for (let i = 0; i < refScores.length; i++) {
    const d = refScores[i] - mean;
    sq += d * d;
  }
  const std = Math.sqrt(sq / (refScores.length - 1));
  if (!Number.isFinite(std) || std < 1e-6) return percentileScore(raw, refScores);
  return clamp(normalCdf((raw - mean) / std) * 100, 0, 100);
}

function roundVec(vec) {
  return Array.isArray(vec) ? vec.map((v) => Math.round(v * 1e5) / 1e5) : vec;
}

/** Character-level fallback similarity, capped at 60 (can't pass 95 alone). */
export function lexicalScore(target, clue) {
  const a = normalizeTerm(target).replace(/\s+/g, '');
  const b = normalizeTerm(clue).replace(/\s+/g, '');
  if (!a || !b) return 0;
  if (a === b) return 100;
  let prefix = 0;
  while (prefix < a.length && prefix < b.length && a[prefix] === b[prefix]) prefix += 1;
  const prefixPart = (prefix / Math.max(a.length, b.length)) * 45;
  // Sørensen–Dice coefficient over character bigrams.
  const bigrams = (s) => {
    const m = new Map();
    for (let i = 0; i < s.length - 1; i++) {
      const g = s.slice(i, i + 2);
      m.set(g, (m.get(g) || 0) + 1);
    }
    return m;
  };
  const ba = bigrams(a);
  const bb = bigrams(b);
  let shared = 0;
  let total = 0;
  for (const [g, n] of ba) {
    total += n;
    const o = bb.get(g) || 0;
    shared += Math.min(n, o);
  }
  for (const n of bb.values()) total += n;
  const dice = total === 0 ? 0 : (2 * shared) / total;
  // Also reward shared prefix when short words share only 1–2 letters.
  const score = prefixPart + dice * 30;
  return round1(clamp(score, 0, 60));
}

function resolveProvider(env) {
  const mode = String(env.HIDDEN_WORD_SCORER || 'auto').trim().toLowerCase();
  if (mode === 'wordnet' || mode === 'lexical') {
    return { mode, provider: null };
  }
  const customKey = env.HIDDEN_WORD_EMBEDDINGS_API_KEY;
  const customUrl = env.HIDDEN_WORD_EMBEDDINGS_URL || env.HIDDEN_WORD_EMBEDDINGS_BASE_URL;
  const customModel = env.HIDDEN_WORD_EMBEDDINGS_MODEL;
  const gatewayKey = env.AI_GATEWAY_API_KEY || env.VERCEL_AI_GATEWAY_API_KEY;
  const openaiKey = env.OPENAI_API_KEY;

  let base = null;
  let key = null;
  let model = null;
  let label = null;

  if (customKey && customUrl) {
    base = String(customUrl).trim();
    key = String(customKey).trim();
    model = customModel || DEFAULT_OPENAI_MODEL;
    label = 'Custom embeddings';
  } else if (gatewayKey) {
    base = customUrl ? String(customUrl).trim() : DEFAULT_GATEWAY_BASE;
    key = String(customKey || gatewayKey).trim();
    model = customModel || DEFAULT_GATEWAY_MODEL;
    label = 'Vercel AI Gateway';
  } else if (openaiKey) {
    base = customUrl ? String(customUrl).trim() : DEFAULT_OPENAI_BASE;
    key = String(customKey || openaiKey).trim();
    model = customModel || DEFAULT_OPENAI_MODEL;
    label = 'OpenAI';
  }

  if (!base || !key) {
    // No provider configured. Honor an explicit 'embeddings' request only to
    // report the fallback honestly — scoring will use WordNet/lexical.
    return { mode: 'wordnet', provider: null };
  }
  if (mode === 'embeddings' || mode === 'auto') {
    const baseTrim = base.replace(/\/+$/, '');
    const endpoint = /\/embeddings$/i.test(baseTrim) ? baseTrim : `${baseTrim}/embeddings`;
    return {
      mode: 'embeddings',
      provider: { endpoint, key, model, label, timeoutMs: Number(env.HIDDEN_WORD_PROVIDER_TIMEOUT_MS) || 8000 },
    };
  }
  return { mode: 'wordnet', provider: null };
}

/**
 * Create a similarity service.
 * @param {object} [opts]
 * @param {object} [opts.env]         environment variables (default process.env)
 * @param {Function} [opts.fetchImpl] fetch implementation (tests inject a fake)
 * @param {string[]} [opts.referenceWords] reference vocabulary override (tests)
 * @param {number} [opts.maxCache]    max cached word vectors in memory
 * @param {object} [opts.logger]      console-like logger (tests)
 */
export function createSimilarity(opts = {}) {
  const env = opts.env || process.env;
  const store = opts.store || null;
  const persistVectors = !!store && opts.persistVectors !== false;
  const fetchImpl = opts.fetchImpl || globalThis.fetch;
  const logger = opts.logger || console;
  const refWords = (opts.referenceWords || REFERENCE_WORDS).map((w) => normalizeTerm(w)).filter(Boolean);
  const refWordsUnique = [...new Set(refWords)];
  const maxCache = opts.maxCache || 6000;
  const batchSize = Math.max(1, Math.min(512, Math.trunc(Number(opts.batchSize || env.HIDDEN_WORD_EMBEDDINGS_BATCH_SIZE) || DEFAULT_BATCH_SIZE)));
  const cooldownMs = Number(env.HIDDEN_WORD_PROVIDER_COOLDOWN_MS) || 60000;

  const resolved = resolveProvider(env);
  const provider = resolved.provider;
  const forcedWordnet = resolved.mode === 'wordnet';
  const forcedLexical = resolved.mode === 'lexical';

  // Vector cache (memory + optional persistent KV/SQLite backing via opts.store
  // so anchors and previously played words require 0 API calls across restarts).
  const vecCache = new Map(); // `${model}|${text}` -> number[]
  const inflight = new Map(); // `${model}|${text}` -> Promise<number[]>
  let refCache = null; // { model, words, matrix: number[][], promise? }
  let providerCooldownUntil = 0;
  let warnedProvider = false;

  // Datamuse cache: word -> { at, list: string[] | null }
  const relatedCache = new Map();
  const RELATED_TTL_MS = 6 * 60 * 60 * 1000;
  const RELATED_FAIL_TTL_MS = 60 * 1000;

  const modelSlug = () => encodeURIComponent(String(provider?.model || 'none')).slice(0, 80);
  const vecKey = (text) => `${provider?.model || 'none'}|${text}`;
  const storeAnchorKey = () => `dp:hwvec:anchors:${modelSlug()}`;
  const storeWordKey = (text) => `dp:hwvec:w:${modelSlug()}:${text}`;

  function trimVecCache() {
    while (vecCache.size > maxCache) {
      const first = vecCache.keys().next().value;
      vecCache.delete(first);
    }
  }

  async function embedChunk(texts) {
    if (!provider) throw new Error('No embeddings provider configured');
    const res = await fetchImpl(provider.endpoint, {
      method: 'POST',
      headers: {
        Authorization: `Bearer ${provider.key}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({ model: provider.model, input: texts }),
      signal: AbortSignal.timeout(provider.timeoutMs),
    });
    if (!res.ok) {
      throw new Error(`embeddings provider responded HTTP ${res.status}`);
    }
    const json = await res.json();
    const rows = Array.isArray(json?.data)
      ? json.data
      : Array.isArray(json?.embeddings)
        ? json.embeddings.map((embedding, index) => ({ index, embedding }))
        : null;
    if (!rows || rows.length !== texts.length) {
      throw new Error('embeddings provider returned an unexpected payload');
    }
    const out = new Array(texts.length);
    rows.forEach((row, i) => {
      const idx = Number.isInteger(row?.index) ? row.index : i;
      const emb = row?.embedding;
      if (!Array.isArray(emb) || emb.length === 0 || !emb.every((x) => Number.isFinite(x))) {
        throw new Error('embeddings provider returned a malformed vector');
      }
      out[idx] = emb;
    });
    if (out.some((v) => !v)) throw new Error('embeddings provider returned incomplete vectors');
    return out;
  }

  /** Chunk large batches so providers with smaller caps (e.g. Gemini 100/batch) always succeed. */
  async function embedBatch(texts) {
    if (!texts || texts.length === 0) return [];
    if (texts.length <= batchSize) return embedChunk(texts);
    const out = [];
    for (let i = 0; i < texts.length; i += batchSize) {
      const chunk = texts.slice(i, i + batchSize);
      const vecs = await embedChunk(chunk);
      for (const v of vecs) out.push(v);
    }
    return out;
  }

  async function ensureWords(words) {
    const needLookup = [];
    for (const raw of words) {
      const text = normalizeTerm(raw);
      if (!text) continue;
      const key = vecKey(text);
      if (!vecCache.has(key) && !inflight.has(key) && !needLookup.includes(text)) needLookup.push(text);
    }
    // Check persistent store (SQLite/KV) before spending an API call.
    const missing = [];
    if (needLookup.length > 0 && persistVectors && typeof store.getMany === 'function') {
      try {
        const stored = await store.getMany(needLookup.map((t) => storeWordKey(t)));
        needLookup.forEach((text, i) => {
          const vec = stored?.[i];
          if (Array.isArray(vec) && vec.length > 0) vecCache.set(vecKey(text), vec);
          else missing.push(text);
        });
        trimVecCache();
      } catch {
        missing.push(...needLookup);
      }
    } else {
      missing.push(...needLookup);
    }
    if (missing.length > 0) {
      const pending = embedBatch(missing);
      for (const text of missing) inflight.set(vecKey(text), pending);
      try {
        const vectors = await pending;
        const toSave = [];
        missing.forEach((text, i) => {
          if (!vecCache.has(vecKey(text))) vecCache.set(vecKey(text), vectors[i]);
          if (persistVectors && typeof store.set === 'function') toSave.push([text, vectors[i]]);
        });
        trimVecCache();
        if (toSave.length > 0) {
          await Promise.all(toSave.map(([t, v]) => store.set(storeWordKey(t), roundVec(v)).catch(() => {})));
        }
      } finally {
        for (const text of missing) inflight.delete(vecKey(text));
      }
    }
    // Wait for anything already in flight that we need.
    for (const raw of words) {
      const text = normalizeTerm(raw);
      if (!text) continue;
      const key = vecKey(text);
      if (!vecCache.has(key)) {
        const p = inflight.get(key);
        if (p) {
          await p;
        }
      }
    }
    const out = new Map();
    for (const raw of words) {
      const text = normalizeTerm(raw);
      const vec = vecCache.get(vecKey(text));
      if (text && vec) out.set(text, vec);
    }
    return out;
  }

  async function ensureReference() {
    if (!provider) throw new Error('No embeddings provider configured');
    if (refCache && refCache.model === provider.model && refCache.matrix) return refCache;
    if (!refCache || refCache.model !== provider.model || refCache.promise == null) {
      const words = refWordsUnique.slice();
      const promise = (async () => {
        // Load persisted anchor matrix from SQLite/KV if it matches this exact model & anchor list.
        if (persistVectors && typeof store.get === 'function') {
          try {
            const saved = await store.get(storeAnchorKey());
            if (
              saved &&
              saved.model === provider.model &&
              Array.isArray(saved.words) &&
              Array.isArray(saved.matrix) &&
              saved.words.length === words.length &&
              saved.matrix.length === words.length &&
              saved.words.every((w, i) => w === words[i])
            ) {
              return { model: provider.model, words, matrix: saved.matrix };
            }
          } catch {
            /* fall through to fresh embed */
          }
        }
        const matrix = await embedBatch(words);
        if (persistVectors && typeof store.set === 'function') {
          await store
            .set(storeAnchorKey(), { model: provider.model, words, matrix: matrix.map(roundVec) })
            .catch(() => {});
        }
        return { model: provider.model, words, matrix };
      })();
      // Store the in-flight promise so concurrent callers share one request,
      // but never cache a rejected promise.
      const holder = { model: provider.model, words: null, matrix: null, promise };
      refCache = holder;
      try {
        const entry = await promise;
        refCache = entry;
        return entry;
      } catch (err) {
        if (refCache === holder) refCache = null;
        throw err;
      }
    }
    return refCache.promise;
  }

  function scoreWithReference(targetText, clueText, targetVec, clueVec, entry) {
    const raw = cosine(clueVec, targetVec);
    const refScores = [];
    for (let i = 0; i < entry.words.length; i++) {
      const w = entry.words[i];
      if (w === targetText || w === clueText) continue;
      refScores.push(cosine(entry.matrix[i], targetVec));
    }
    // Use smooth Z-score Gaussian CDF on full balanced anchor sets (30+ words);
    // keep exact rank percentile for tiny synthetic reference sets.
    if (refScores.length >= 30) {
      return round1(clamp(zScorePercent(raw, refScores), 0, 99.9));
    }
    refScores.sort((a, b) => a - b);
    const pct = percentileScore(raw, refScores);
    return round1(clamp(pct, 0, 99.9));
  }

  function markProviderFailure(err) {
    providerCooldownUntil = Date.now() + cooldownMs;
    if (!warnedProvider) {
      warnedProvider = true;
      const msg = err && err.message ? err.message : String(err);
      try {
        logger.warn(`[hidden-word] embeddings scorer unavailable (${msg}); falling back to WordNet`);
      } catch {
        /* ignore logger errors */
      }
    }
  }

  function embeddingsUsable() {
    return !!provider && !forcedWordnet && !forcedLexical && Date.now() >= providerCooldownUntil;
  }

  async function scoreEmbeddings(target, clue) {
    const targetText = normalizeTerm(target);
    const clueText = normalizeTerm(clue);
    const entry = await ensureReference();
    const vecs = await ensureWords([targetText, clueText]);
    const targetVec = vecs.get(targetText);
    const clueVec = vecs.get(clueText);
    if (!targetVec || !clueVec) throw new Error('embeddings provider returned incomplete vectors');
    return scoreWithReference(targetText, clueText, targetVec, clueVec, entry);
  }

  async function closestEmbeddings(target, excludeSet) {
    const targetText = normalizeTerm(target);
    const entry = await ensureReference();
    const vecs = await ensureWords([targetText]);
    const targetVec = vecs.get(targetText);
    if (!targetVec) throw new Error('embeddings provider returned incomplete vectors');
    let best = null;
    let bestRaw = -Infinity;
    const refScores = [];
    const candidates = [];
    for (let i = 0; i < entry.words.length; i++) {
      const w = entry.words[i];
      const raw = cosine(entry.matrix[i], targetVec);
      if (w === targetText || excludeSet.has(w)) continue;
      candidates.push({ w, raw });
      refScores.push(raw);
    }
    if (candidates.length === 0) return null;
    refScores.sort((a, b) => a - b);
    for (const c of candidates) {
      if (c.raw > bestRaw) {
        bestRaw = c.raw;
        best = c;
      }
    }
    if (!best) return null;
    const rawPct = refScores.length >= 30 ? zScorePercent(bestRaw, refScores) : percentileScore(bestRaw, refScores);
    const pct = round1(clamp(rawPct, 0, 99.9));
    return { word: best.w, score: pct, mode: 'embeddings' };
  }

  // ---- WordNet (Datamuse) fallback ----------------------------------------

  async function relatedWords(word) {
    const key = normalizeTerm(word);
    if (!key) return null;
    const cached = relatedCache.get(key);
    const now = Date.now();
    if (cached && now - cached.at < (cached.list ? RELATED_TTL_MS : RELATED_FAIL_TTL_MS)) {
      return cached.list;
    }
    try {
      const url = `${DATAMUSE_URL}?ml=${encodeURIComponent(key)}&max=60`;
      const res = await fetchImpl(url, {
        headers: { Accept: 'application/json' },
        signal: AbortSignal.timeout(5000),
      });
      if (!res.ok) throw new Error(`datamuse responded HTTP ${res.status}`);
      const json = await res.json();
      const list = Array.isArray(json)
        ? json
            .map((row) => normalizeTerm(row?.word))
            .filter((w) => w && /^[a-z]+$/.test(w))
        : null;
      if (!list) throw new Error('datamuse returned an unexpected payload');
      relatedCache.set(key, { at: now, list });
      if (relatedCache.size > 2000) {
        const first = relatedCache.keys().next().value;
        relatedCache.delete(first);
      }
      return list;
    } catch {
      relatedCache.set(key, { at: now, list: null });
      return null;
    }
  }

  function wordnetForwardScore(rank) {
    if (rank === 0) return WN_FORWARD_TOP;
    return round1(clamp(WN_FORWARD_TOP - WN_FORWARD_STEP * rank, WN_FORWARD_FLOOR, WN_FORWARD_TOP));
  }

  function wordnetReverseScore(rank) {
    return round1(clamp(WN_REVERSE_TOP - WN_REVERSE_STEP * rank, WN_REVERSE_FLOOR, WN_REVERSE_TOP));
  }

  async function scoreWordnet(target, clue) {
    const targetText = normalizeTerm(target);
    const clueText = normalizeTerm(clue);
    if (!targetText || !clueText) return { score: 0, mode: 'lexical' };
    const clueHead = clueText.split(' ')[0];
    const targetParts = targetText.split(' ');
    const targetTail = targetParts[targetParts.length - 1];
    // Query full multi-word target first (Datamuse supports ml=rain+boot).
    const [forward, reverse] = await Promise.all([relatedWords(targetText), relatedWords(clueText)]);
    let best = null;
    if (forward) {
      const rank = forward.indexOf(clueText);
      if (rank >= 0) best = { score: wordnetForwardScore(rank), mode: 'wordnet', relation: 'forward' };
      else if (clueHead !== clueText) {
        const headRank = forward.indexOf(clueHead);
        if (headRank >= 0) best = { score: wordnetForwardScore(headRank + 4), mode: 'wordnet', relation: 'forward' };
      }
    }
    if (reverse) {
      const rank = reverse.indexOf(targetText) >= 0 ? reverse.indexOf(targetText) : reverse.indexOf(targetTail);
      if (rank >= 0) {
        const score = wordnetReverseScore(rank);
        if (!best || score > best.score) best = { score, mode: 'wordnet', relation: 'reverse' };
      }
    }
    const lex = lexicalScore(targetText, clueText);
    if (best) {
      // Never let a WordNet hit be beaten by lexical noise.
      return best.score >= lex ? best : { score: lex, mode: 'lexical' };
    }
    return { score: lex, mode: 'lexical' };
  }

  async function closestWordnet(target, excludeSet) {
    const targetText = normalizeTerm(target);
    const list = await relatedWords(targetText);
    if (!list) return null;
    for (let i = 0; i < list.length; i++) {
      const w = list[i];
      if (w === targetText || excludeSet.has(w)) continue;
      return { word: w, score: wordnetForwardScore(i), mode: 'wordnet' };
    }
    return null;
  }

  // ---- Public API ---------------------------------------------------------

  /**
   * Warm caches so the first real clue is fast. Best effort — never throws.
   */
  async function prepare(target) {
    const text = normalizeTerm(target);
    if (!text) return;
    if (embeddingsUsable()) {
      try {
        await Promise.all([ensureReference(), ensureWords([text])]);
        return;
      } catch (err) {
        markProviderFailure(err);
      }
    }
    if (!forcedLexical) {
      // Warm the WordNet cache for the target while the setter is picking.
      await relatedWords(text);
    }
  }

  /**
   * Score how close `clue` is to the hidden `target`, 0–100 (1 decimal).
   * @returns {Promise<{score:number, mode:'exact'|'embeddings'|'wordnet'|'lexical', model?:string}>}
   */
  async function score(target, clue) {
    const targetText = normalizeTerm(target);
    const clueText = normalizeTerm(clue);
    if (!targetText || !clueText) return { score: 0, mode: 'lexical' };
    if (targetText === clueText) return { score: 100, mode: 'exact' };
    if (embeddingsUsable()) {
      try {
        const pct = await scoreEmbeddings(targetText, clueText);
        return { score: pct, mode: 'embeddings', model: provider.model };
      } catch (err) {
        markProviderFailure(err);
      }
    }
    if (forcedLexical) return { score: lexicalScore(targetText, clueText), mode: 'lexical' };
    return scoreWordnet(targetText, clueText);
  }

  /**
   * Auto-reveal helper: the closest unused reference word to `target`.
   * @returns {Promise<{word:string, score:number, mode:string}|null>}
   */
  async function closest(target, exclude = []) {
    const targetText = normalizeTerm(target);
    if (!targetText) return null;
    const excludeSet = new Set(exclude.map(normalizeTerm).filter(Boolean));
    excludeSet.add(targetText);
    if (embeddingsUsable()) {
      try {
        return await closestEmbeddings(targetText, excludeSet);
      } catch (err) {
        markProviderFailure(err);
      }
    }
    if (forcedLexical) return null;
    try {
      return await closestWordnet(targetText, excludeSet);
    } catch {
      return null;
    }
  }

  /** Human-readable scorer identity for the rules overlay / host panels. */
  function describe() {
    if (provider && !forcedWordnet && !forcedLexical) {
      return {
        mode: 'embeddings',
        provider: provider.label,
        model: provider.model,
        label: `${provider.label} · ${provider.model}`,
      };
    }
    if (forcedLexical) {
      return { mode: 'lexical', provider: null, model: null, label: 'Lexical similarity (offline fallback)' };
    }
    return {
      mode: 'wordnet',
      provider: 'Datamuse WordNet',
      model: null,
      label: 'WordNet relatedness via Datamuse (keyless fallback)',
    };
  }

  return { score, prepare, closest, describe };
}
