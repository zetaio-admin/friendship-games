// Hidden Word end-to-end over real sockets: server async hooks + injected
// similarity scorer, v2 rules (5 given words per setter, keep clueing until
// 95% or 20 clues / timer, cumulative 1 → 2 → 6 stage bank, −2 clue-fail
// penalty ends the setter run), host-paced words and settlement.
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'test-admin-key';
const ADMIN_KEY = process.env.ADMIN_KEY;

// ---- deterministic fake similarity service ---------------------------------
const SCORES = { alpha: 88.4, beta: 96.2, gamma: 62.0, delta: 94.9, epsilon: 95.5, zeta: 97.0, eta: 96.6 };
const simCalls = { prepare: [], score: [], closest: [] };
const fakeSim = {
  async prepare(target) {
    simCalls.prepare.push(target);
  },
  async score(target, clue) {
    simCalls.score.push([target, clue]);
    const key = String(clue).toLowerCase();
    const s = SCORES[key] ?? 40;
    return { score: s, mode: 'embeddings', model: 'fake-embed' };
  },
  async closest(target, exclude) {
    simCalls.closest.push([target, exclude]);
    return { word: 'pebble', score: 84.2, mode: 'embeddings' };
  },
  describe() {
    return { mode: 'embeddings', provider: 'Fake', model: 'fake-embed', label: 'Fake word scorer' };
  },
};

// ---- harness ----------------------------------------------------------------
async function startServer(extra = {}) {
  const store = new MemoryStore();
  const srv = createAppServer({ port: 0, quiet: true, store, ...extra });
  await new Promise((resolve) => srv.httpServer.listen(0, '127.0.0.1', resolve));
  const port = srv.httpServer.address().port;
  const url = `http://127.0.0.1:${port}`;
  const peers = [];
  return {
    srv,
    url,
    store,
    track(peer) {
      peers.push(peer);
      return peer;
    },
    async close() {
      for (const p of peers) {
        try {
          p.socket.disconnect();
        } catch {}
      }
      await srv.close();
    },
  };
}

function cookieFromResponse(res, fallback = '') {
  const raw = typeof res.headers.getSetCookie === 'function' ? res.headers.getSetCookie() : [];
  const parts = raw.filter(Boolean).map((c) => c.split(';')[0]);
  return parts.length ? parts.join('; ') : fallback;
}

async function post(url, path, body, cookie = '') {
  const res = await fetch(url + path, {
    method: 'POST',
    headers: { 'Content-Type': 'application/json', ...(cookie ? { Cookie: cookie } : {}) },
    body: JSON.stringify(body ?? {}),
  });
  const json = await res.json().catch(() => ({}));
  return { status: res.status, json, cookie: cookieFromResponse(res, cookie) };
}

class Peer {
  constructor(url, { cookie = '', role = 'player', events = [] } = {}) {
    this.listeners = new Map();
    this.last = null;
    this.states = [];
    this.waiters = [];
    this.socket = ioClient(url, {
      transports: ['websocket'],
      reconnection: false,
      forceNew: true,
      auth: { role },
      extraHeaders: cookie ? { Cookie: cookie } : {},
    });
    for (const ev of events) {
      this.socket.on(ev, (payload) => {
        this.last = payload;
        this.states.push(payload);
        for (const w of [...this.waiters]) {
          if (w.pred(payload)) {
            this.waiters.splice(this.waiters.indexOf(w), 1);
            w.resolve(payload);
          }
        }
      });
    }
    this.connected = new Promise((resolve, reject) => {
      this.socket.on('connect', resolve);
      this.socket.on('connect_error', reject);
      const t = setTimeout(() => reject(new Error('socket connect timeout')), 4000);
      if (t.unref) t.unref();
    });
  }

  wait(pred = () => true, ms = 5000) {
    if (this.last && pred(this.last)) return Promise.resolve(this.last);
    return new Promise((resolve, reject) => {
      const entry = { pred, resolve };
      this.waiters.push(entry);
      const timer = setTimeout(() => {
        const i = this.waiters.indexOf(entry);
        if (i >= 0) this.waiters.splice(i, 1);
        reject(new Error('timeout waiting for state'));
      }, ms);
      const orig = entry.resolve;
      entry.resolve = (v) => {
        clearTimeout(timer);
        orig(v);
      };
    });
  }

  ack(event, payload) {
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => reject(new Error('ack timeout: ' + event)), 6000);
      const cb = (res) => {
        clearTimeout(timer);
        resolve(res);
      };
      if (payload === undefined) this.socket.emit(event, cb);
      else this.socket.emit(event, payload, cb);
    });
  }
}

async function adminLogin(env) {
  const r = await post(env.url, '/api/admin/login', { key: ADMIN_KEY });
  assert.equal(r.status, 200);
  return r.cookie;
}

async function createSession(env, adminCookie, { hostName, sessionName, startingPoints }) {
  const k = await post(env.url, '/api/admin/action', { type: 'createKeys', count: 1, label: '' }, adminCookie);
  const key = k.json.keys[0];
  const r = await post(env.url, '/api/host/create', { creationKey: key.id, hostName, sessionName, startingPoints });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { hostCookie: r.cookie, session: r.json.session };
}

async function joinPlayer(env, code, name, winningPhrase = `${name} takes the crown!`) {
  const r = await post(env.url, '/api/join', { code, name, winningPhrase });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return r;
}

function connectPlayer(env, cookie) {
  const p = env.track(new Peer(env.url, { cookie, role: 'player', events: ['player:state'] }));
  return p.connected.then(() => p);
}

function connectHost(env, cookie) {
  const p = env.track(new Peer(env.url, { cookie, role: 'host', events: ['host:state'] }));
  return p.connected.then(() => p);
}

async function connectTv(env, code) {
  const p = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
  await p.connected;
  const sess = await env.srv.data.getSessionByCode(code);
  const ack = await p.ack('tv:attach', { code, token: sess?.tvToken });
  return { peer: p, ack };
}

function letters(n) {
  let s = '';
  let x = Math.max(0, Math.floor(n));
  do {
    s = String.fromCharCode(97 + (x % 26)) + s;
    x = Math.floor(x / 26) - 1;
  } while (x >= 0);
  return s;
}

const NAMES = ['Ana', 'Ben', 'Cid', 'Dee', 'Eli', 'Fay', 'Gus', 'Hal'];

test('Hidden Word over sockets: injected scorer, new v2 flow, host-paced words, settlement', async () => {
  const env = await startServer({ similarity: fakeSim });
  try {
    // Static assets are served for the game.
    for (const file of ['content.js', 'player.js', 'player.css', 'tv.js', 'tv.css', 'words.js']) {
      const r = await fetch(`${env.url}/games/hidden-word/${file}`);
      assert.equal(r.status, 200, `GET /games/hidden-word/${file}`);
    }
    const gamesRes = await fetch(`${env.url}/api/games`).then((r) => r.json());
    const hwMeta = gamesRes.games.find((g) => g.id === 'hidden-word');
    assert.ok(hwMeta, 'hidden-word listed in /api/games');
    assert.equal(hwMeta.bots, true, 'Hidden Word now ships a bot brain for the admin test bench');
    const optionKeys = hwMeta.optionDefs?.map((o) => o.key) || [];
    assert.ok(!optionKeys.includes('turns') && !optionKeys.includes('threshold'));

    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie, {
      hostName: 'Night Host',
      sessionName: 'Hidden Word Night',
      startingPoints: 100,
    });
    const code = session.code;
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === code);

    const players = [];
    for (const name of NAMES) {
      const j = await joinPlayer(env, code, name);
      const peer = await connectPlayer(env, j.cookie);
      const st = await peer.wait((s) => s.mode === 'waiting');
      players.push({ id: st.you.id, name, cookie: j.cookie, peer });
    }
    await host.wait((s) => s.session.members.length === 8);
    const { peer: tv, ack: tvAck } = await connectTv(env, code);
    assert.equal(tvAck.ok, true);
    await tv.wait((s) => s.phase === 'waiting');

    // Host picks Hidden Word (clue timer 4 min; guess timer 10 min minimum).
    assert.equal(
      (await host.ack('host:action', { type: 'setGameSetup', gameId: 'hidden-word', options: { clueSeconds: 240, guessSeconds: 600 } })).ok,
      true,
    );
    await host.wait((s) => s.session.defaultGameId === 'hidden-word');
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'hidden-word' })).ok, true);
    // Pre-game briefing gate: starting a game opens the briefing phase first;
    // the draw only begins after the host explicitly sends startDealing.
    let hs = await host.wait((s) => s.game && s.game.gameId === 'hidden-word' && s.game.phase === 'briefing');
    assert.equal(hs.game.title, 'Hidden Word');
    let tvs = await tv.wait((s) => s.phase === 'briefing');
    assert.equal(tvs.phase, 'briefing');
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'briefing');
      assert.equal(st.room.phase, 'briefing');
    }
    // Nobody can draw or reveal during the briefing.
    assert.equal((await players[0].peer.ack('game:draw')).ok, false);
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, false);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, false);
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.gameId === 'hidden-word' && s.game.phase === 'dealing');
    assert.equal(hs.game.title, 'Hidden Word');
    assert.ok(hs.game.host?.hint, 'host dealing hint comes from the game');
    tvs = await tv.wait((s) => s.phase === 'dealing');
    assert.equal(tvs.game.view.phase, 'dealing');
    assert.equal(tvs.game.view.totalRounds, 40);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.room.phase === 'dealing');
      assert.equal(st.view.phase, 'dealing');
      assert.equal(st.view.you, null);
    }

    // The draw: everyone gets a private setter position 1..8.
    for (const p of players) {
      assert.equal((await p.peer.ack('game:draw')).ok, true);
      const st = await p.peer.wait((s) => s.view?.drawn === true);
      assert.equal(typeof st.view.you.setterPosition, 'number');
    }
    const positions = players.map((p) => p.peer.last.view.you.setterPosition).sort((a, b) => a - b);
    assert.deepEqual(positions, [1, 2, 3, 4, 5, 6, 7, 8]);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);

    // ---- WORD 1 · PICK -----------------------------------------------------
    hs = await host.wait((s) => s.game.phase === 'playing' && s.game.round === 1);
    assert.equal(hs.game.host.stepLabel, 'PICK HIDDEN WORD');
    assert.equal(hs.game.host.stats[0].label, 'Word');
    assert.equal(hs.game.host.stats[0].value, '1 / 40');
    assert.ok(Array.isArray(hs.game.host.stats) && hs.game.host.stats.length === 4);
    assert.equal(hs.game.host.roster.length, 8);
    const pickViews = await Promise.all(players.map((p) => p.peer.wait((s) => s.view?.step === 'pick' && s.view.round === 1)));
    const setterIdx = pickViews.findIndex((st) => st.view.you.isSetter);
    assert.ok(setterIdx >= 0, 'exactly one setter is flagged');
    const setter1 = players[setterIdx];
    assert.equal(pickViews.filter((st) => st.view.you.isSetter).length, 1);
    assert.equal(setter1.peer.last.view.you.envelope.length, 5);
    assert.equal(setter1.peer.last.view.you.envelopeAll.length, 5);
    assert.equal(setter1.peer.last.view.setter.position, 1);
    assert.equal(setter1.peer.last.view.setter.count, 8);
    assert.equal(setter1.peer.last.view.wordsPerSetter, 5);
    for (let i = 0; i < players.length; i++) {
      if (i !== setterIdx) {
        assert.equal(pickViews[i].view.you.envelope, null, 'given words stay private');
        assert.equal(pickViews[i].view.you.envelopeAll, null);
      }
    }
    const envelope1 = setter1.peer.last.view.you.envelope;
    tvs = await tv.wait((s) => s.phase === 'playing' && s.game.view.step === 'pick');
    assert.equal(tvs.game.view.scorer.label, 'Fake word scorer');
    assert.equal(tvs.game.view.threshold, 95);
    assert.equal(tvs.game.view.clueLimit, 20);
    assert.equal(tvs.game.view.maxStages, 3);
    assert.equal(JSON.stringify(tvs.game.view).includes(envelope1[0]), false, 'given words not on TV');

    const nonSetter = players[(setterIdx + 1) % players.length];
    assert.equal((await nonSetter.peer.ack('game:action', { type: 'pick_word', word: envelope1[0] })).ok, false);
    assert.equal((await setter1.peer.ack('game:action', { type: 'pick_word', word: 'notinthewordbank' })).ok, false);
    const hidden1 = envelope1[3];
    assert.equal((await setter1.peer.ack('game:action', { type: 'pick_word', word: hidden1 })).ok, true);

    // ---- WORD 1 · CLUE -----------------------------------------------------
    hs = await host.wait((s) => s.game.host.stepLabel === 'GIVE CLUES');
    await setter1.peer.wait((s) => s.view?.step === 'clue' && s.view.you?.hiddenWord === hidden1);
    assert.ok(simCalls.prepare.includes(hidden1), 'scorer warm-up called when the word is picked');
    const otherSt = await nonSetter.peer.wait((s) => s.view?.step === 'clue');
    assert.equal(otherSt.view.you.hiddenWord, null);
    assert.equal(JSON.stringify(otherSt.view).includes(`"${hidden1}"`), false, 'hidden word not leaked to guessers');
    tvs = await tv.wait((s) => s.game.view.step === 'clue');
    assert.equal(JSON.stringify(tvs.game.view).includes(`"${hidden1}"`), false, 'hidden word not leaked to TV');

    // Setter cannot stop early; only the setter clues.
    assert.equal((await nonSetter.peer.ack('game:action', { type: 'clue', word: 'alpha' })).ok, false);
    const stop = await setter1.peer.ack('game:action', { type: 'finish_clues' });
    assert.equal(stop.ok, false);
    assert.match(stop.error, /95%/);
    assert.equal((await setter1.peer.ack('game:action', { type: 'clue', word: 'alpha' })).ok, true);
    hs = await host.wait((s) => s.game.host.stats[2].value === '1 / 20');
    assert.equal(hs.game.host.stepLabel, 'GIVE CLUES');
    const afterClue = await nonSetter.peer.wait((s) => (s.view?.clues || []).length === 1);
    assert.deepEqual(afterClue.view.clues[0], { word: 'alpha', score: 88.4, stage: 1, auto: false });
    assert.equal(JSON.stringify(afterClue.view).includes(`"${hidden1}"`), false);
    tvs = await tv.wait((s) => s.game.view.clues.length === 1);
    assert.equal(tvs.game.view.clues[0].score, 88.4);

    // 95%+ opens guessing immediately.
    assert.equal((await setter1.peer.ack('game:action', { type: 'clue', word: 'beta' })).ok, true);
    hs = await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal(hs.game.host.stats[2].value, '0 / 7');
    for (const p of players) await p.peer.wait((s) => s.view?.step === 'guess' && s.view.round === 1);
    tvs = await tv.wait((s) => s.game.view.step === 'guess');
    assert.equal(tvs.game.view.clues.length, 2);
    const guessStarted = tvs.game.view.events.filter((e) => e.type === 'guess_started').pop();
    assert.equal(guessStarted.thresholdMet, true);

    // ---- WORD 1 · GUESS ----------------------------------------------------
    const guessers = players.filter((p) => p.id !== setter1.id);
    const winner = guessers[0];
    const buyer = guessers[1];
    assert.equal(setter1.peer.last.view.you.hiddenWord, hidden1, 'setter knows the word while guessing');
    assert.equal(JSON.stringify(winner.peer.last.view).includes(`"${hidden1}"`), false);
    assert.equal((await setter1.peer.ack('game:action', { type: 'guess', words: [hidden1] })).ok, false, 'setter cannot guess');
    assert.equal((await buyer.peer.ack('game:action', { type: 'buy_extra' })).ok, true);
    assert.equal((await buyer.peer.ack('game:action', { type: 'buy_extra' })).ok, false, 'max one extra per guess');
    const bst = await buyer.peer.wait((s) => s.view?.you?.slots === 2);
    assert.equal(bst.view.you.extrasPaid, 1);
    assert.equal(bst.view.you.canBuyExtra, false);
    assert.equal((await buyer.peer.ack('game:action', { type: 'guess', words: ['wrongword', hidden1] })).ok, true);
    assert.equal((await winner.peer.ack('game:action', { type: 'guess', words: [hidden1.toUpperCase()] })).ok, true);
    const watcher = guessers[2];
    const mid = await watcher.peer.wait((s) => s.view?.submittedCount === 2);
    assert.equal(JSON.stringify(mid.view).includes('"wrongword"'), false, 'locked guesses stay sealed');
    assert.equal(mid.view.turnResult, null);
    for (const p of guessers.slice(2)) {
      assert.equal((await p.peer.ack('game:action', { type: 'guess', words: ['nope'] })).ok, true);
    }
    hs = await host.wait((s) => s.game.host.stepLabel === 'WORD REVEAL');
    assert.equal(hs.game.awaitingNextRound, true);
    assert.equal(hs.game.nextRound, 2);
    assert.equal(hs.game.timer?.endsAt, null, 'host-paced result has no clock');
    const resTurn1 = await winner.peer.wait((s) => s.view?.step === 'result' && s.view.round === 1);
    assert.equal(resTurn1.view.turnResult.hiddenWord, hidden1);
    assert.equal(resTurn1.view.turnResult.wordIndex, 1);
    assert.equal(resTurn1.view.turnResult.nextSetter, setter1.id);
    assert.equal(resTurn1.view.turnResult.nextWordIndex, 2);
    assert.equal(resTurn1.view.you.correct, true);
    assert.equal(resTurn1.view.you.score, 1);
    assert.equal(resTurn1.view.nextRound, 2);
    const buyerTurn1 = buyer.peer.last.view;
    assert.equal(buyerTurn1.you.correct, true);
    assert.equal(buyerTurn1.you.score, 1);
    assert.equal(buyerTurn1.you.extrasPaid, 1);
    assert.equal(setter1.peer.last.view.you.correct, false);
    assert.equal(setter1.peer.last.view.you.score, 0);
    tvs = await tv.wait((s) => s.game.view.step === 'result');
    assert.equal(tvs.game.view.turnResult.hiddenWord, hidden1);
    assert.equal(tvs.game.view.turnResult.guesses.length, 7);
    assert.equal((await winner.peer.ack('game:action', { type: 'guess', words: ['x'] })).ok, false, 'no actions during result');
    assert.equal(host.last.game.awaitingNextRound, true);

    // ---- WORD 2 (same setter) · 3 failed stages pay 1 → 2 → 6 ---------------
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    hs = await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'PICK HIDDEN WORD');
    assert.equal(hs.game.awaitingNextRound, false);
    const pick2 = await setter1.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'pick');
    assert.equal(pick2.view.setter.position, 1, 'same setter continues their run');
    assert.equal(pick2.view.setter.wordIndex, 2);
    assert.equal(pick2.view.you.envelope.length, 4);
    assert.equal(pick2.view.you.envelopeAll.filter((w) => w.used).length, 1);
    const hidden2 = pick2.view.you.envelope[0];
    assert.equal((await setter1.peer.ack('game:action', { type: 'pick_word', word: hidden2 })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GIVE CLUES');

    // Stage 1: clue 'delta' 94.9 stays; 'beta' 96.2 (new word, allowed) opens guessing; nobody guesses → +1.
    assert.equal((await setter1.peer.ack('game:action', { type: 'clue', word: 'delta' })).ok, true);
    await host.wait((s) => s.game.host.stats[2].value === '1 / 20');
    assert.equal((await setter1.peer.ack('game:action', { type: 'clue', word: 'beta' })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true); // resolve guess phase, nobody submitted
    hs = await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GIVE CLUES' && s.game.host.stats[1].value === '2 / 3');
    const afterStage1 = await setter1.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'clue' && s.view.stage === 2);
    assert.equal(afterStage1.view.you.score, 1);
    assert.equal(afterStage1.view.you.wordPoints, 1);
    assert.equal(afterStage1.view.you.potentialPoints, 2);
    assert.equal(afterStage1.view.you.nextStageTotal, 6);
    const adv1 = afterStage1.view.events.filter((e) => e.type === 'stage_advanced').pop();
    assert.equal(adv1.setterPoints, 1);
    assert.equal(adv1.added, 1);
    assert.equal(adv1.stageWorth, 2);

    // Stage 2: 'epsilon' 95.5 opens guessing; host resolves with no correct guess → bank 2.
    assert.equal((await setter1.peer.ack('game:action', { type: 'clue', word: 'epsilon' })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'GIVE CLUES' && s.game.host.stats[1].value === '3 / 3');
    const afterStage2 = await setter1.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'clue' && s.view.stage === 3);
    assert.equal(afterStage2.view.you.score, 2);
    assert.equal(afterStage2.view.you.wordPoints, 2);
    const adv2 = afterStage2.view.events.filter((e) => e.type === 'stage_advanced').pop();
    assert.equal(adv2.setterPoints, 2);
    assert.equal(adv2.added, 1);
    assert.equal(adv2.stageWorth, 6);

    // Stage 3: 'zeta' 97 opens guessing; nobody guesses → setter total 6, word ends (same setter next word).
    assert.equal((await setter1.peer.ack('game:action', { type: 'clue', word: 'zeta' })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GUESS THE WORD');
    assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
    hs = await host.wait((s) => s.game.round === 2 && s.game.host.stepLabel === 'WORD REVEAL');
    assert.equal(hs.game.awaitingNextRound, true);
    assert.equal(hs.game.nextRound, 3);
    const resTurn2 = await setter1.peer.wait((s) => s.view?.round === 2 && s.view?.step === 'result');
    assert.equal(resTurn2.view.turnResult.reason, 'exhausted');
    assert.equal(resTurn2.view.turnResult.setterPoints, 6);
    assert.equal(resTurn2.view.turnResult.nextSetter, setter1.id);
    assert.equal(resTurn2.view.turnResult.nextWordIndex, 3);
    assert.deepEqual(
      resTurn2.view.turnResult.stageAwards.map((a) => ({ stage: a.stage, points: a.points, total: a.total })),
      [
        { stage: 1, points: 1, total: 1 },
        { stage: 2, points: 1, total: 2 },
        { stage: 3, points: 4, total: 6 },
      ],
    );
    assert.equal(resTurn2.view.you.score, 6);
    tvs = await tv.wait((s) => s.game.view.step === 'result' && s.game.view.round === 2);
    assert.equal(tvs.game.view.turnResult.setterPoints, 6);

    // ---- WORD 3 (same setter) · 20 low clues → −2 penalty, run ends, next setter ----
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    hs = await host.wait((s) => s.game.round === 3 && s.game.host.stepLabel === 'PICK HIDDEN WORD');
    const pick3 = await setter1.peer.wait((s) => s.view?.round === 3 && s.view?.step === 'pick');
    assert.equal(pick3.view.setter.wordIndex, 3);
    assert.equal(pick3.view.you.envelope.length, 3);
    const hidden3 = pick3.view.you.envelope[0];
    assert.equal((await setter1.peer.ack('game:action', { type: 'pick_word', word: hidden3 })).ok, true);
    await host.wait((s) => s.game.round === 3 && s.game.host.stepLabel === 'GIVE CLUES');
    for (let i = 0; i < 19; i++) {
      const r = await setter1.peer.ack('game:action', { type: 'clue', word: `low${letters(i)}` });
      assert.equal(r.ok, true, r.error);
    }
    await host.wait((s) => s.game.host.stats[2].value === '19 / 20');
    assert.equal((await setter1.peer.ack('game:action', { type: 'clue', word: `low${letters(19)}` })).ok, true);
    hs = await host.wait((s) => s.game.round === 3 && s.game.host.stepLabel === 'WORD REVEAL');
    assert.equal(hs.game.awaitingNextRound, true);
    assert.equal(hs.game.nextRound, 4);
    const failView = await setter1.peer.wait((s) => s.view?.round === 3 && s.view?.step === 'result');
    assert.equal(failView.view.turnResult.reason, 'clue_fail');
    assert.equal(failView.view.turnResult.clueFailReason, 'limit');
    assert.equal(failView.view.turnResult.penalty, 2);
    assert.equal(failView.view.turnResult.setterPoints, 0);
    assert.equal(failView.view.turnResult.hiddenWord, hidden3);
    assert.equal(failView.view.you.score, 6 - 2);
    assert.equal(failView.view.you.correct, false);
    const secondPlayer = players.find((p) => p.id === failView.view.turnResult.nextSetter);
    assert.ok(secondPlayer && secondPlayer.id !== setter1.id, 'next setter announced in the result');
    assert.equal(failView.view.turnResult.nextWordIndex, 1);
    tvs = await tv.wait((s) => s.game.view.step === 'result' && s.game.view.round === 3);
    assert.equal(tvs.game.view.turnResult.reason, 'clue_fail');
    assert.equal(tvs.game.view.turnResult.penalty, 2);
    // Round 3 played + the two remaining words of setter 1 forfeited + 7 setters × 5 words.
    assert.equal(tvs.game.view.totalRounds, 3 + 7 * 5);

    // ---- Remaining setters: each fails their first clue stage and passes on ----
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
    hs = await host.wait((s) => s.game.round === 4 && s.game.host.stepLabel === 'PICK HIDDEN WORD');
    let expectedRound = 4;
    let expectedSetterId = secondPlayer.id;
    for (let sIdx = 1; sIdx <= 7; sIdx++) {
      await host.wait((s) => s.game.round === expectedRound && s.game.host.stepLabel === 'PICK HIDDEN WORD');
      const pv = await Promise.all(players.map((p) => p.peer.wait((st) => st.view?.round === expectedRound && st.view?.step === 'pick')));
      const idx = pv.findIndex((st) => st.view.you.isSetter);
      assert.ok(idx >= 0);
      assert.equal(players[idx].id, expectedSetterId, `setter turn ${sIdx + 1} follows the announced next setter`);
      assert.equal(pv[idx].view.setter.position, sIdx + 1, `setter position ${sIdx + 1}`);
      assert.equal(pv[idx].view.setter.wordIndex, 1);
      assert.equal(pv[idx].view.you.envelope.length, 5);
      // pick → clue (auto-picked by host)
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      await host.wait((s) => s.game.round === expectedRound && s.game.host.stepLabel === 'GIVE CLUES');
      // clue → clue_fail (host forces the clue stage: −2, run ends)
      assert.equal((await host.ack('host:action', { type: 'endRound' })).ok, true);
      if (sIdx < 7) {
        hs = await host.wait((s) => s.game.round === expectedRound && s.game.host.stepLabel === 'WORD REVEAL');
        const st = await players[idx].peer.wait((st2) => st2.view?.round === expectedRound && st2.view?.step === 'result');
        assert.equal(st.view.turnResult.reason, 'clue_fail');
        assert.equal(st.view.turnResult.clueFailReason, 'host');
        assert.notEqual(st.view.turnResult.nextSetter, players[idx].id);
        expectedSetterId = st.view.turnResult.nextSetter;
        assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);
        expectedRound += 1;
      }
    }
    // Last setter failing ends the game immediately and settles.
    hs = await host.wait((s) => s.game.ended === true && s.game.settled === true);
    const result = hs.game.result;
    assert.equal(hs.game.phase, 'ended');
    assert.equal(result.winner, 'champion');
    assert.equal(result.players.length, 8);
    assert.equal(result.wordsPlayed, 10);
    assert.equal(result.totalRounds, 10);
    assert.equal(result.players[0].id, setter1.id, 'setter 1 banked 6 then lost 2 → net 4, highest');
    assert.equal(result.players[0].score, 4);
    assert.equal(result.winnerId, setter1.id);
    const payouts = [4, 2, 1, 0, 0, 0, -1, -2];
    const sortedScores = result.players.map((p) => p.score);
    for (let i = 1; i < sortedScores.length; i++) assert.ok(sortedScores[i - 1] >= sortedScores[i], 'sorted by score');
    result.players.forEach((row, i) => {
      assert.equal(row.points, payouts[i] - row.extrasPaid);
      assert.equal(result.points[row.id], row.points);
    });
    const buyerRow = result.players.find((p) => p.id === buyer.id);
    assert.equal(buyerRow.extrasPaid, 1);
    assert.equal(buyerRow.points, payouts[buyerRow.rank - 1] - 1);

    // Session scores update on host, phone and TV; history records the game.
    const hostMembers = Object.fromEntries(host.last.session.members.map((m) => [m.id, m]));
    for (const p of players) {
      assert.equal(hostMembers[p.id].points, 100 + result.points[p.id], `${p.name} session points`);
      assert.equal(hostMembers[p.id].globalPoints, 100 + result.points[p.id]);
    }
    assert.equal(host.last.session.history[0].gameId, 'hidden-word');
    assert.match(host.last.session.history[0].winnerLabel, /wins$/);
    for (const p of players) {
      const st = await p.peer.wait((s) => s.mode === 'game' && s.view?.phase === 'ended');
      assert.equal(st.you.points, 100 + result.points[p.id]);
      assert.equal(st.view.result.winnerId, result.winnerId);
    }
    const tvEnd = await tv.wait((s) => s.phase === 'ended' && s.game.view.result);
    assert.equal(tvEnd.game.view.result.winnerId, result.winnerId);
    assert.equal(tvEnd.game.view.result.players.length, 8);

    // Back to the waiting room.
    assert.equal((await host.ack('host:action', { type: 'finishGame' })).ok, true);
    await host.wait((s) => s.game === null);
    for (const p of players) await p.peer.wait((s) => s.mode === 'waiting');
  } finally {
    await env.close();
  }
});


test('Hidden Word: server handles scorer errors gracefully over sockets', async () => {
  let fail = true;
  const flakySim = {
    async prepare() {},
    async score(target, clue) {
      if (fail) throw new Error('scorer exploded');
      return { score: 91.5, mode: 'embeddings' };
    },
    async closest() {
      return null;
    },
    describe() {
      return { mode: 'embeddings', model: 'flaky', label: 'Flaky scorer' };
    },
  };
  const env = await startServer({ similarity: flakySim });
  try {
    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie, {
      hostName: 'Host',
      sessionName: 'Flaky Night',
      startingPoints: 10,
    });
    const host = await connectHost(env, hostCookie);
    await host.wait((s) => s.session.code === session.code);
    const players = [];
    for (const name of NAMES) {
      const j = await joinPlayer(env, session.code, name);
      const peer = await connectPlayer(env, j.cookie);
      await peer.wait((s) => s.mode === 'waiting');
      players.push({ id: peer.last.you.id, name, peer });
    }
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'hidden-word' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'briefing');
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    await host.wait((s) => s.game && s.game.phase === 'dealing');
    assert.equal((await host.ack('host:action', { type: 'revealAll' })).ok, true);
    await host.wait((s) => s.game.allDrawn === true);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    await host.wait((s) => s.game.phase === 'playing' && s.game.round === 1);
    const views = await Promise.all(players.map((p) => p.peer.wait((s) => s.view?.step === 'pick')));
    const setterIdx = views.findIndex((st) => st.view.you.isSetter);
    const setter = players[setterIdx];
    const word = views[setterIdx].view.you.envelope[0];
    assert.equal((await setter.peer.ack('game:action', { type: 'pick_word', word })).ok, true);
    await host.wait((s) => s.game.host.stepLabel === 'GIVE CLUES');
    // Scorer throws: the action fails cleanly and the game stays alive.
    const bad = await setter.peer.ack('game:action', { type: 'clue', word: 'sand' });
    assert.equal(bad.ok, false);
    assert.match(bad.error, /could not score/i);
    assert.equal(host.last.game.host.stepLabel, 'GIVE CLUES');
    fail = false;
    assert.equal((await setter.peer.ack('game:action', { type: 'clue', word: 'sand' })).ok, true);
    await host.wait((s) => s.game.host.stats[2].value === '1 / 20');
  } finally {
    await env.close();
  }
});
