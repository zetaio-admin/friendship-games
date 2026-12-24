import test from 'node:test';
import assert from 'node:assert/strict';
import {
  createSimilarity,
  cosine,
  percentileScore,
  lexicalScore,
  normalizeTerm,
} from '../src/similarity.js';

// ---------------------------------------------------------------------------
// Fake embedding provider: a tiny hand-built vector space.
// ---------------------------------------------------------------------------
const VECTORS = {
  beach: [1, 0, 0],
  sea: [0.99, 0.14, 0], // nearly parallel → above every reference
  sand: [0.9, 0.3, 0], // close
  wave: [0.8, 0.5, 0], // medium
  coast: [0.85, 0.4, 0.05],
  car: [0, 1, 0], // unrelated
  rocket: [0, 0.3, 0.95],
  banana: [0, 0.6, 0.8],
  cat: [-0.5, 0.5, 0.7],
  beachball: [1, 0, 0],
};

const REF_WORDS = ['sand', 'wave', 'coast', 'car', 'rocket', 'banana', 'cat'];

function makeEmbedFetch({ calls = [], failStatus = 0, mutate } = {}) {
  return async (url, init) => {
    calls.push({ url: String(url), init });
    if (String(url).includes('datamuse')) {
      calls.push({ url: 'datamuse-unexpected' });
      return { ok: false, status: 500, json: async () => [] };
    }
    if (failStatus) {
      return { ok: false, status: failStatus, json: async () => ({ error: 'nope' }) };
    }
    const body = JSON.parse(init.body);
    const inputs = body.input;
    let data = inputs.map((text, index) => ({
      index,
      embedding: VECTORS[normalizeTerm(text)] || [0, 0, 1 + inputs.length * 0], // unique fallback
    }));
    if (mutate) data = mutate(data, inputs);
    return { ok: true, status: 200, json: async () => ({ data }) };
  };
}

function gatewayEnv(extra = {}) {
  return { AI_GATEWAY_API_KEY: 'test-gateway-key', ...extra };
}

// ---------------------------------------------------------------------------
// Math helpers
// ---------------------------------------------------------------------------

test('cosine handles vectors', () => {
  assert.ok(Math.abs(cosine([1, 0], [1, 0]) - 1) < 1e-12);
  assert.ok(Math.abs(cosine([1, 0], [0, 1])) < 1e-12);
  assert.equal(cosine([1, 0], [1, 0, 0]), 0);
  assert.equal(cosine([], []), 0);
  assert.equal(cosine([0, 0], [1, 1]), 0);
});

test('percentileScore computes rank position', () => {
  const sorted = [0.1, 0.2, 0.3, 0.4];
  assert.equal(percentileScore(0.05, sorted), 0);
  assert.equal(percentileScore(0.25, sorted), 50);
  assert.equal(percentileScore(0.4, sorted), 75);
  assert.equal(percentileScore(0.9, sorted), 100);
  assert.equal(percentileScore(0.5, []), 0);
});

test('lexicalScore stays capped at 60 for non-exact words', () => {
  assert.equal(lexicalScore('beach', 'beach'), 100);
  const near = lexicalScore('beach', 'beech');
  assert.ok(near > 0 && near <= 60);
  const far = lexicalScore('beach', 'zebra');
  assert.ok(far >= 0 && far < near);
  assert.ok(lexicalScore('elephant', 'elephantine') <= 60);
  assert.equal(lexicalScore('!!!', '???'), 0);
});

test('normalizeTerm strips case, accents and punctuation', () => {
  assert.equal(normalizeTerm('  Café-Au-Lait! '), 'cafe au lait');
  assert.equal(normalizeTerm("don't"), 'dont');
});

// ---------------------------------------------------------------------------
// Embeddings mode
// ---------------------------------------------------------------------------

test('embeddings: uses gateway defaults, batches reference vocab, caches vectors', async () => {
  const calls = [];
  const logger = { warn: () => {} };
  const sim = createSimilarity({
    env: gatewayEnv(),
    fetchImpl: makeEmbedFetch({ calls }),
    referenceWords: REF_WORDS,
    logger,
  });
  const desc = sim.describe();
  assert.equal(desc.mode, 'embeddings');
  assert.equal(desc.provider, 'Vercel AI Gateway');
  assert.equal(desc.model, 'openai/text-embedding-3-small');
  assert.match(desc.label, /text-embedding-3-small/);
  assert.equal(desc.key, undefined);

  // prepare warms the reference vocab + target in 2 batch calls (or 1 + 1).
  await sim.prepare('beach');
  const embedCalls = calls.filter((c) => c.url.includes('/embeddings'));
  assert.equal(embedCalls.length, 2);
  const refCall = embedCalls[0];
  assert.equal(refCall.url, 'https://ai-gateway.vercel.sh/v1/embeddings');
  assert.equal(refCall.init.method, 'POST');
  assert.equal(refCall.init.headers.Authorization, 'Bearer test-gateway-key');
  assert.equal(refCall.init.headers['Content-Type'], 'application/json');
  const refBody = JSON.parse(refCall.init.body);
  assert.equal(refBody.model, 'openai/text-embedding-3-small');
  assert.deepEqual(refBody.input, REF_WORDS);
  const targetBody = JSON.parse(embedCalls[1].init.body);
  assert.deepEqual(targetBody.input, ['beach']);

  // First score: only the clue needs a new embedding (target + ref cached).
  const res = await sim.score('beach', 'sand');
  assert.equal(res.mode, 'embeddings');
  assert.equal(res.model, 'openai/text-embedding-3-small');
  assert.equal(calls.filter((c) => c.url.includes('/embeddings')).length, 3);
  assert.deepEqual(JSON.parse(calls.at(-1).init.body).input, ['sand']);

  // Second score 'sand' again: fully cached, no new request.
  const res2 = await sim.score('beach', 'sand');
  assert.equal(res2.score, res.score);
  assert.equal(calls.filter((c) => c.url.includes('/embeddings')).length, 3);
});

test('embeddings: percentile calibration, exact word, 99.9 cap', async () => {
  const sim = createSimilarity({
    env: gatewayEnv(),
    fetchImpl: makeEmbedFetch(),
    referenceWords: REF_WORDS,
    logger: { warn: () => {} },
  });

  // Exact word → 100, no provider call needed.
  const exact = await sim.score('Beach', 'beach');
  assert.deepEqual(exact, { score: 100, mode: 'exact' });

  // 'car' is perpendicular to target → only refs with negative cosine rank below.
  // Compute expected percentile with the same math so the test is exact.
  const targetVec = VECTORS.beach;
  const carVec = VECTORS.car;
  const carCos = cosine(carVec, targetVec);
  const refCos = REF_WORDS.filter((w) => w !== 'beach' && w !== 'car').map((w) => cosine(VECTORS[w], targetVec));
  const expectedCar = Math.round(percentileScore(carCos, [...refCos].sort((a, b) => a - b)) * 10) / 10;

  const car = await sim.score('beach', 'car');
  assert.equal(car.mode, 'embeddings');
  assert.equal(car.score, expectedCar);
  assert.ok(car.score < 60, `unrelated clue should be low, got ${car.score}`);

  // 'sea' is almost parallel to target (cos ≈ 0.990) and higher than every reference.
  const sea = await sim.score('beach', 'sea');
  assert.equal(sea.mode, 'embeddings');
  assert.equal(sea.score, 99.9); // capped — only the exact word scores 100

  // 'wave' should sit between.
  const wave = await sim.score('beach', 'wave');
  assert.ok(wave.score > expectedCar && wave.score < 99.9, `wave ${wave.score} between ${expectedCar} and 99.9`);
});

test('embeddings: custom provider URL forms and OPENAI_API_KEY default', async () => {
  const urls = [];
  const fetchImpl = async (url, init) => {
    urls.push(String(url));
    const body = JSON.parse(init.body);
    return {
      ok: true,
      json: async () => ({ data: body.input.map((t, index) => ({ index, embedding: [1, 0] })) }),
    };
  };
  // Full endpoint URL is used as-is.
  let sim = createSimilarity({
    env: { HIDDEN_WORD_EMBEDDINGS_API_KEY: 'custom', HIDDEN_WORD_EMBEDDINGS_URL: 'https://example.test/v1/embeddings', HIDDEN_WORD_EMBEDDINGS_MODEL: 'my-model' },
    fetchImpl,
    referenceWords: ['a', 'b'],
    logger: { warn: () => {} },
  });
  assert.equal(sim.describe().model, 'my-model');
  await sim.score('a', 'b');
  assert.equal(urls[0], 'https://example.test/v1/embeddings');
  assert.ok(urls.every((u) => u === 'https://example.test/v1/embeddings'));

  // Base URL gets /embeddings appended; OPENAI_API_KEY picks OpenAI base + default model.
  urls.length = 0;
  sim = createSimilarity({
    env: { OPENAI_API_KEY: 'sk-test' },
    fetchImpl,
    referenceWords: ['a', 'b'],
    logger: { warn: () => {} },
  });
  assert.equal(sim.describe().model, 'text-embedding-3-small');
  assert.equal(sim.describe().provider, 'OpenAI');
  await sim.score('a', 'b');
  assert.ok(urls.includes('https://api.openai.com/v1/embeddings'));
});

test('embeddings: provider failure falls back to WordNet, warns once, and cools down', async () => {
  const warns = [];
  const datamuseCalls = [];
  let embedCalls = 0;
  const fetchImpl = async (url, init) => {
    const u = String(url);
    if (u.includes('/embeddings')) {
      embedCalls += 1;
      return { ok: false, status: 401, json: async () => ({ error: 'unauthorized' }) };
    }
    if (u.includes('api.datamuse.com')) {
      datamuseCalls.push(u);
      const word = decodeURIComponent(new URL(u).searchParams.get('ml'));
      const lists = {
        beach: ['seashore', 'coast', 'shore', 'sand'],
        sea: ['ocean', 'beach', 'water'],
      };
      return { ok: true, json: async () => (lists[word] || []).map((w, i) => ({ word: w, score: 100 - i })) };
    }
    throw new Error(`unexpected url ${u}`);
  };
  const sim = createSimilarity({
    env: gatewayEnv({ HIDDEN_WORD_PROVIDER_COOLDOWN_MS: '60000' }),
    fetchImpl,
    referenceWords: REF_WORDS,
    logger: { warn: (m) => warns.push(m) },
  });
  const res = await sim.score('beach', 'shore');
  assert.equal(res.mode, 'wordnet');
  assert.equal(res.score, 94.5); // rank 2: 96.8 - 2 * 1.15
  assert.equal(warns.length, 1);
  assert.equal(warns[0].includes('401'), true);
  assert.equal(warns[0].includes('test-gateway-key'), false);
  assert.equal(embedCalls, 1);

  // Second call during cooldown skips the embeddings endpoint entirely.
  const res2 = await sim.score('beach', 'seashore');
  assert.equal(res2.mode, 'wordnet');
  assert.equal(res2.score, 96.8);
  assert.equal(embedCalls, 1);
  assert.equal(warns.length, 1);
  assert.ok(datamuseCalls.length >= 2);
});

test('embeddings: malformed payload triggers fallback', async () => {
  const fetchImpl = async (url) => {
    if (String(url).includes('/embeddings')) {
      return { ok: true, json: async () => ({ data: [{ index: 0, embedding: [1, 0] }] }) }; // wrong length
    }
    return { ok: true, json: async () => [] };
  };
  const sim = createSimilarity({
    env: gatewayEnv(),
    fetchImpl,
    referenceWords: REF_WORDS,
    logger: { warn: () => {} },
  });
  const res = await sim.score('beach', 'sea');
  assert.equal(res.mode, 'lexical'); // WordNet returned no list → lexical last resort
  assert.ok(res.score <= 60);
});

test('closest: embeddings mode picks the nearest unused reference word', async () => {
  const sim = createSimilarity({
    env: gatewayEnv(),
    fetchImpl: makeEmbedFetch(),
    referenceWords: REF_WORDS,
    logger: { warn: () => {} },
  });
  // sand = [0.9,0.3,0] is the closest reference; excluding it should give wave or coast.
  const first = await sim.closest('beach', ['car']);
  assert.equal(first.mode, 'embeddings');
  assert.equal(first.word, 'sand');
  assert.ok(first.score > 60 && first.score <= 99.9);
  const second = await sim.closest('beach', ['sand', 'car']);
  assert.ok(['wave', 'coast'].includes(second.word));
  assert.ok(second.score < first.score);
  // Excluding everything returns null.
  const none = await sim.closest('beach', [...REF_WORDS, 'beach']);
  assert.equal(none, null);
});

// ---------------------------------------------------------------------------
// WordNet fallback mode
// ---------------------------------------------------------------------------

function datamuseFetch(lists) {
  const calls = [];
  const impl = async (url) => {
    calls.push(String(url));
    const word = decodeURIComponent(new URL(url).searchParams.get('ml'));
    const list = lists[word] || [];
    return { ok: true, json: async () => list.map((w, i) => ({ word: w, score: 1000 - i })) };
  };
  impl.calls = calls;
  return impl;
}

test('wordnet mode: forward rank mapping, reverse cap, closest, lexical last resort', async () => {
  const fetchImpl = datamuseFetch({
    beach: ['seashore', 'coast', 'shore', 'sand'],
    sea: ['beach', 'ocean'],
  });
  const sim = createSimilarity({
    env: { HIDDEN_WORD_SCORER: 'wordnet' },
    fetchImpl,
    referenceWords: REF_WORDS,
    logger: { warn: () => {} },
  });
  assert.equal(sim.describe().mode, 'wordnet');
  assert.match(sim.describe().label, /WordNet/);

  assert.equal((await sim.score('beach', 'seashore')).score, 96.8);
  assert.equal((await sim.score('beach', 'coast')).score, 95.6); // 96.8 - 1.15 = 95.65 → 95.6 (float)
  assert.equal((await sim.score('beach', 'shore')).score, 94.5);
  assert.equal((await sim.score('beach', 'sand')).score, 93.4);

  // Reverse lookup: target 'beach' is in ml('sea'), capped below the 95% threshold.
  const reverse = await sim.score('beach', 'sea');
  assert.equal(reverse.mode, 'wordnet');
  assert.equal(reverse.score, 93.8);
  assert.ok(reverse.score < 95);

  // No relation → lexical fallback capped at 60.
  const unrelated = await sim.score('beach', 'beachfront');
  assert.equal(unrelated.mode, 'lexical');
  assert.ok(unrelated.score <= 60);

  // Exact word still 100.
  assert.deepEqual(await sim.score('beach', 'beach'), { score: 100, mode: 'exact' });

  // closest skips excluded and target words.
  const c1 = await sim.closest('beach', ['seashore', 'coast']);
  assert.deepEqual(c1, { word: 'shore', score: 94.5, mode: 'wordnet' });
  const c2 = await sim.closest('beach', ['seashore', 'coast', 'shore', 'sand']);
  assert.equal(c2, null);

  // Caching: repeated queries don't refetch ml lists.
  const before = fetchImpl.calls.length;
  await sim.score('beach', 'coast');
  assert.equal(fetchImpl.calls.length, before);
});

test('wordnet mode: network failure degrades to lexical without throwing', async () => {
  const warned = [];
  const fetchImpl = async () => {
    throw new Error('offline');
  };
  const sim = createSimilarity({
    env: { HIDDEN_WORD_SCORER: 'wordnet' },
    fetchImpl,
    referenceWords: REF_WORDS,
    logger: { warn: () => {} },
  });
  const res = await sim.score('beach', 'beech');
  assert.equal(res.mode, 'lexical');
  assert.ok(res.score > 0 && res.score <= 60);
  assert.equal(await sim.closest('beach', []), null);
  assert.equal(warned.length, 0);
});

test('lexical forced mode never calls any network', async () => {
  let called = 0;
  const sim = createSimilarity({
    env: { HIDDEN_WORD_SCORER: 'lexical', AI_GATEWAY_API_KEY: 'ignored' },
    fetchImpl: async () => {
      called += 1;
      throw new Error('should not be called');
    },
    referenceWords: REF_WORDS,
    logger: { warn: () => {} },
  });
  assert.equal(sim.describe().mode, 'lexical');
  const res = await sim.score('beach', 'beachball');
  assert.equal(res.mode, 'lexical');
  assert.ok(res.score <= 60);
  await sim.prepare('beach');
  await sim.closest('beach', []);
  assert.equal(called, 0);
});

test('auto mode with no keys uses WordNet and describe reports fallback', () => {
  const sim = createSimilarity({ env: {}, fetchImpl: async () => ({ ok: true, json: async () => [] }), logger: { warn: () => {} } });
  const d = sim.describe();
  assert.equal(d.mode, 'wordnet');
  assert.equal(d.provider, 'Datamuse WordNet');
  assert.match(d.label, /Datamuse/);
});

test('score handles empty/missing input safely', async () => {
  const sim = createSimilarity({ env: {}, fetchImpl: async () => ({ ok: true, json: async () => [] }), logger: { warn: () => {} } });
  assert.deepEqual(await sim.score('', 'sea'), { score: 0, mode: 'lexical' });
  assert.deepEqual(await sim.score('beach', ''), { score: 0, mode: 'lexical' });
  assert.equal(await sim.closest('', []), null);
  await sim.prepare('');
  await sim.prepare(null);
});
