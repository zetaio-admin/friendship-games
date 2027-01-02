// Gem Black Market end-to-end over real sockets: briefing gate → private draw →
// opening bid privacy → dealt swaps with peeks and passes → round reveal,
// host-started next round → final manitto multiplication + settlement, plus the
// all-bots admin test bench run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioClient } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';

process.env.ADMIN_KEY = 'test-admin-key';
const ADMIN_KEY = process.env.ADMIN_KEY;

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function startServer(store = new MemoryStore(), extra = {}) {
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

async function get(url, path, cookie = '') {
  const res = await fetch(url + path, { headers: cookie ? { Cookie: cookie } : {} });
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

  wait(pred = () => true, ms = 6000) {
    if (this.last && pred(this.last)) return Promise.resolve(this.last);
    return new Promise((resolve, reject) => {
      const entry = { pred, resolve };
      this.waiters.push(entry);
      const timer = setTimeout(() => {
        const i = this.waiters.indexOf(entry);
        if (i >= 0) this.waiters.splice(i, 1);
        const last = this.last;
        const summary = last
          ? JSON.stringify({
              phase: last.phase,
              view: last.view && {
                phase: last.view.phase,
                step: last.view.step,
                round: last.view.round,
                pass: last.view.pass,
                turnIndex: last.view.turnIndex,
                currentPlayerId: last.view.currentPlayerId,
                peeks: last.view.you?.peeks?.length,
                canSwap: last.view.you?.canSwap,
                card: last.view.you?.card,
              },
              game: last.game && { phase: last.game.phase, ended: last.game.ended, awaitingNextRound: last.game.awaitingNextRound },
            })
          : 'null';
        reject(new Error(`timeout waiting for state: ${pred} | last=${summary}`));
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

async function adminAction(env, cookie, action) {
  return post(env.url, '/api/admin/action', action, cookie);
}

async function createKey(env, adminCookie) {
  const r = await adminAction(env, adminCookie, { type: 'createKeys', count: 1, label: 'gem-black-market' });
  assert.equal(r.json.ok, true);
  return r.json.keys[0];
}

async function createSession(env, adminCookie) {
  const key = await createKey(env, adminCookie);
  const r = await post(env.url, '/api/host/create', {
    creationKey: key.id,
    hostName: 'Host',
    sessionName: 'Gem Black Market Night',
    startingPoints: 10,
  });
  assert.equal(r.status, 200, JSON.stringify(r.json));
  return { hostCookie: r.cookie, session: r.json.session };
}

async function joinPlayer(env, code, name, winningPhrase = `${name} takes the crown!`) {
  return post(env.url, '/api/join', { code, name, winningPhrase });
}

async function connectPlayer(env, cookie) {
  const p = env.track(new Peer(env.url, { cookie, role: 'player', events: ['player:state'] }));
  await p.connected;
  return p;
}

async function connectHost(env, cookie) {
  const p = env.track(new Peer(env.url, { cookie, role: 'host', events: ['host:state'] }));
  await p.connected;
  return p;
}

async function connectTv(env, code) {
  const p = env.track(new Peer(env.url, { role: 'tv', events: ['tv:state'] }));
  await p.connected;
  const sess = await env.srv.data.getSessionByCode(code);
  await p.ack('tv:attach', { code, token: sess?.tvToken });
  return p;
}

const cardText = (c) => {
  if (!c || c.hidden) return 'hidden';
  if (c.kind === 'bomb' || c.type === 'bomb') return `Bomb ${c.value}`;
  return `${c.type} ${c.value}`;
};

/**
 * Perform the current swap actor's move and return the TV state after it.
 * `plan` picks the target kind for non-bomb turns:
 *   'slot' → buyer slot index 1 (never 0, so the slot-0 peek stays valid)
 *   'trash' → trash
 *   'player' → another player
 */
async function driveSwap({ host, tv, phones, phoneById, plan = 'player' }) {
  const before = await tv.wait((s) => s.game?.view?.step === 'swap' && s.game.view.currentPlayerId, 8000);
  const actorId = before.game.view.currentPlayerId;
  const actorPhone = phoneById.get(actorId);
  assert.ok(actorPhone, `phone for current actor ${actorId}`);
  const st = await actorPhone.wait(
    (s) => s.view?.step === 'swap' && s.view?.you?.id === actorId && s.view.you.canSwap,
    8000,
  );
  const card = st.view.you.card;
  const others = st.view.players.filter((p) => p.id !== actorId).map((p) => p.id);
  const revBefore = before.rev;

  if (card && card.kind === 'bomb') {
    // Bombs can only go to another player.
    const slotTry = await actorPhone.ack('game:action', { type: 'swap', targetKind: 'slot', slotIndex: 1 });
    assert.equal(slotTry.ok, false, 'bomb cannot be swapped into a buyer slot');
    const trashTry = await actorPhone.ack('game:action', { type: 'swap', targetKind: 'trash' });
    assert.equal(trashTry.ok, false, 'bomb cannot be swapped into the trash');
    const res = await actorPhone.ack('game:action', { type: 'swap', targetKind: 'player', targetPlayerId: others[0] });
    assert.equal(res.ok, true, res.error);
    await tv.wait((s) => s.rev > revBefore, 6000);
    return { actorId, kind: 'player', card };
  }

  let kind = plan;
  let res;
  if (kind === 'slot') {
    res = await actorPhone.ack('game:action', { type: 'swap', targetKind: 'slot', slotIndex: 1 });
  } else if (kind === 'trash') {
    res = await actorPhone.ack('game:action', { type: 'swap', targetKind: 'trash' });
  } else {
    res = await actorPhone.ack('game:action', { type: 'swap', targetKind: 'player', targetPlayerId: others[0] });
  }
  assert.equal(res.ok, true, res.error);
  await tv.wait((s) => s.rev > revBefore, 6000);
  return { actorId, kind, card };
}

// ---------------------------------------------------------------------------

test('Gem Black Market over sockets: briefing → draw → private bid → swaps & peeks → reveal → host starts Round 2 → manitto result settles', async () => {
  const env = await startServer();
  try {
    const adminCookie = await adminLogin(env);
    const { hostCookie, session } = await createSession(env, adminCookie);
    const code = session.code;
    const names = ['Maya', 'Leo', 'Zoe', 'Kai', 'Ivy', 'Rex', 'Nia', 'Omar'];
    const cookies = [];
    for (const name of names) {
      const r = await joinPlayer(env, code, name);
      assert.equal(r.status, 200, JSON.stringify(r.json));
      cookies.push(r.cookie);
    }
    const host = await connectHost(env, hostCookie);
    const tv = await connectTv(env, code);
    const phones = [];
    for (const c of cookies) phones.push(await connectPlayer(env, c));

    let hs = await host.wait((s) => s.session.code === code && s.session.members.length === 8);
    let ts = await tv.wait((s) => s.session.code === code);
    assert.ok(hs.games.some((g) => g.id === 'gem-black-market' && g.bots === true));
    assert.equal(ts.session.code, code);

    // Quick setup: 2 rounds, 45s swaps, 20s bid, 1-point peeks.
    assert.equal(
      (
        await host.ack('host:action', {
          type: 'setGameSetup',
          gameId: 'gem-black-market',
          options: { rounds: 2, swapSeconds: 45, bidSeconds: 20, peekCost: 1 },
        })
      ).ok,
      true,
    );
    assert.equal((await host.ack('host:action', { type: 'startGame', gameId: 'gem-black-market' })).ok, true);
    hs = await host.wait((s) => s.game && s.game.gameId === 'gem-black-market' && s.game.phase === 'briefing');
    ts = await tv.wait((s) => s.phase === 'briefing' && s.game?.gameId === 'gem-black-market');
    assert.equal(ts.game.title, 'Gem Black Market');
    assert.equal(ts.game.view, null, 'briefing sends no game view yet');

    // Drawing is locked during the briefing.
    const p0 = await phones[0].wait((s) => s.room?.phase === 'briefing' && s.room?.gameId === 'gem-black-market');
    assert.equal(p0.room.gameTitle, 'Gem Black Market');
    assert.equal((await phones[0].ack('game:draw')).ok, false);
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, false);

    // Open the card draw.
    assert.equal((await host.ack('host:action', { type: 'startDealing' })).ok, true);
    ts = await tv.wait((s) => s.phase === 'dealing' && s.game?.gameId === 'gem-black-market');
    assert.equal(ts.game.view.phase, 'dealing');
    assert.equal(JSON.stringify(ts).includes('"draw"'), false, 'no draws leak on TV');
    for (const p of phones) {
      const res = await p.ack('game:draw');
      assert.equal(res.ok, true, res.error);
    }
    const draws = [];
    for (const p of phones) {
      const st = await p.wait((s) => s.view?.phase === 'dealing' && s.view.drawn === true && s.view.you);
      assert.ok(st.view.you.draw >= 1 && st.view.you.draw <= 8);
      draws.push(st.view.you.draw);
    }
    assert.equal(new Set(draws).size, 8, 'private draw numbers are unique');

    // Begin Round 1 → opening bid.
    assert.equal((await host.ack('host:action', { type: 'beginRound1' })).ok, true);
    ts = await tv.wait((s) => s.phase === 'playing' && s.game?.view?.step === 'bid', 6000);
    assert.equal(ts.game.view.phase, 'playing');
    assert.equal(ts.game.view.round, 1);
    assert.equal(ts.game.view.roundsTotal, 2);
    assert.equal(JSON.stringify(ts).includes('"kind":"gem"'), false, 'no cards dealt/revealed during bid');

    // Phone 0 bids 4; the other phones must not see its amount.
    const bidViews = [];
    for (let i = 0; i < phones.length; i++) {
      const st = await phones[i].wait((s) => s.view?.phase === 'playing' && s.view?.step === 'bid' && s.view?.you);
      assert.equal(st.view.you.canBid, true);
      assert.equal(st.view.you.card, null, 'no card is held during the opening bid');
      bidViews.push(st);
    }
    const amounts = [4, 0, 0, 1, 0, 2, 0, 0];
    const p0Id = bidViews[0].view.you.id;
    const r0 = await phones[0].ack('game:action', { type: 'bid_order', amount: amounts[0] });
    assert.equal(r0.ok, true, r0.error);
    const p0Bid = await phones[0].wait((s) => s.view?.step === 'bid' && s.view?.you?.bid === 4);
    assert.equal(p0Bid.view.you.canBid, false);
    for (let i = 1; i < phones.length; i++) {
      const st = phones[i].last;
      assert.equal(st.view.you.bid, null, `phone ${i} must not see another player's bid`);
    }
    const tvDuringBid = await tv.wait((s) => s.rev > ts.rev);
    assert.equal(JSON.stringify(tvDuringBid).includes('"amount":4'), false, 'TV must not leak a bid amount before resolution');
    for (let i = 1; i < phones.length; i++) {
      const res = await phones[i].ack('game:action', { type: 'bid_order', amount: amounts[i] });
      assert.equal(res.ok, true, res.error);
    }

    // All bids in → winner leads; fresh deal; swap pass 1 begins.
    ts = await tv.wait((s) => s.game?.view?.step === 'swap' && s.game.view.pass === 'cw', 6000);
    assert.equal(ts.game.view.bid.resolved, true);
    assert.equal(ts.game.view.bid.winnerId, p0Id);
    assert.equal(ts.game.view.bid.amount, 4);
    assert.equal(ts.game.view.round, 1);
    assert.equal(ts.game.view.turnIndex, 0);
    assert.equal(ts.game.view.currentPlayerId, p0Id);
    assert.equal(ts.game.view.turnOrder[0].id, p0Id);
    assert.equal(ts.game.view.turnOrder.length, 8);
    // turn order is the draw-sorted ring rotated so the bid winner leads.
    const order = ts.game.view.turnOrder;
    const sortedDraws = order.map((o) => o.draw).sort((a, b) => a - b);
    const winPos = sortedDraws.indexOf(order[0].draw);
    assert.deepEqual(
      order.map((o) => o.draw),
      [...sortedDraws.slice(winPos), ...sortedDraws.slice(0, winPos)],
      'turn order wraps ascending draw order from the bid winner',
    );

    // TV hides every card during play; each phone sees only its own card.
    const tvJson = JSON.stringify(ts);
    assert.equal(tvJson.includes('"kind":"gem"'), false, 'TV must not reveal gem cards during play');
    assert.equal(tvJson.includes('"kind":"bomb"'), false, 'TV must not reveal bomb cards during play');
    assert.equal(ts.game.view.buyersSlot.every((c) => c.hidden === true), true);
    assert.equal(ts.game.view.trash.hidden, true);
    assert.equal(ts.game.view.players.every((p) => p.cardHidden === true), true);

    // Identify each phone's player id and capture private cards.
    const phoneById = new Map();
    const cardById = new Map();
    for (let i = 0; i < phones.length; i++) {
      const st = await phones[i].wait((s) => s.view?.step === 'swap' && s.view?.you?.card, 6000);
      const id = st.view.you.id;
      phoneById.set(id, phones[i]);
      cardById.set(id, st.view.you.card);
      assert.ok(cardById.get(id).kind === 'gem' || cardById.get(id).kind === 'bomb');
      // Round 1 bid winner carries their bid cost; others cost nothing.
      assert.equal(st.view.you.ledger.bidCost, id === p0Id ? 4 : 0);
      // No other player's card data is exposed in this phone's payload.
      const othersCards = st.view.players.filter((p) => p.id !== id);
      assert.equal(othersCards.some((p) => 'card' in p && p.card), false);
    }
    assert.equal(new Set([...cardById.values()].map(cardText)).size > 1, true);

    // Peek 1: phone held by the second player peeks at buyer slot 0.
    const peeker1 = phones[1];
    const peek1Id = (await peeker1.wait((s) => s.view?.step === 'swap' && s.view?.you)).view.you.id;
    const peek1Res = await peeker1.ack('game:action', { type: 'peek', where: 'slot', index: 0 });
    assert.equal(peek1Res.ok, true, peek1Res.error);
    const peek1View = await peeker1.wait((s) => s.view?.you?.peeks?.length === 1);
    const slot0Peek = peek1View.view.you.peeks[0].card;
    assert.ok(slot0Peek && (slot0Peek.kind === 'gem' || slot0Peek.kind === 'bomb'));
    assert.equal(peek1View.view.you.ledger.peekCost, 1);
    assert.equal(peek1View.view.notices.some((n) => n.type === 'peek_result'), true);
    // Other phones don't receive the peeked card.
    for (const p of phones) {
      if (p === peeker1) continue;
      const st = await p.wait((s) => s.view?.you && s.view.you.peeks.length === 0);
      assert.equal(st.view.you.peeks.length, 0, 'peek result only goes to the peeker');
      assert.equal(JSON.stringify(st.view.notices || []).includes('peek_result'), false);
    }
    const tvAfterPeek = await tv.wait((s) => (s.game?.view?.events || []).some((e) => e.type === 'peeked'));
    assert.equal(JSON.stringify(tvAfterPeek.game.view).includes(cardText(slot0Peek)), false, 'TV must not leak a peeked card');
    assert.equal(JSON.stringify(tvAfterPeek.game.view).includes(JSON.stringify(slot0Peek)), false);

    // Undealt slot 0 changes: never swap with slot 0. Round 1 plan cycles
    // slot 1 → trash → players for non-bomb turns.
    let trashSwapped = false;
    let slotSwapped = false;
    let playerSwaps = 0;
    let trashPeek = null;
    let combinedSwaps = 0;

    const runRound = async (roundNo) => {
      let current = await tv.wait((s) => s.game?.view?.step === 'swap', 8000);
      const roundOrder = current.game.view.turnOrder.map((o) => o.id);
      for (let passIdx = 0; passIdx < 2; passIdx++) {
        for (let t = 0; t < 8; t++) {
          current = await tv.wait((s) => s.game?.view?.step === 'swap', 8000);
          assert.equal(current.game.view.pass, passIdx === 0 ? 'cw' : 'ccw');
          assert.equal(current.game.view.turnIndex, t);
          assert.equal(current.game.view.round, roundNo);
          const expectedActor = passIdx === 0 ? roundOrder[t] : roundOrder[7 - t];
          assert.equal(current.game.view.currentPlayerId, expectedActor, 'pass order follows draw order then reverses');

          // Peek the trash once it has been swapped and will no longer change.
          if (roundNo === 1 && passIdx === 1 && t === 0) {
            const peeker2 = phones[2];
            const pr = await peeker2.ack('game:action', { type: 'peek', where: 'trash' });
            assert.equal(pr.ok, true, pr.error);
            const pv = await peeker2.wait((s) => s.view?.you?.peeks?.length === 1);
            trashPeek = pv.view.you.peeks[0].card;
            assert.ok(trashPeek && (trashPeek.kind === 'gem' || trashPeek.kind === 'bomb'));
            assert.equal(pv.view.you.ledger.peekCost, 1);
          }

          let plan = 'player';
          if (roundNo === 1 && passIdx === 0) {
            const actorPhone = phoneById.get(expectedActor);
            const ast = await actorPhone.wait(
              (s) => s.view?.step === 'swap' && s.view?.you?.id === expectedActor && s.view.you.canSwap,
              8000,
            );
            const isBomb = ast.view.you.card && ast.view.you.card.kind === 'bomb';
            if (!isBomb && !slotSwapped) plan = 'slot';
            else if (!isBomb && slotSwapped && !trashSwapped) plan = 'trash';
          }
          const out = await driveSwap({ host, tv, phones, phoneById, plan });
          if (plan !== 'player') {
            assert.equal(out.kind, plan, `planned ${plan} swap happened (actor held ${cardText(out.card)})`);
          }
          if (out.kind === 'slot') slotSwapped = true;
          else if (out.kind === 'trash') trashSwapped = true;
          else playerSwaps += 1;
          combinedSwaps += 1;
        }
        if (passIdx === 0) {
          const next = await tv.wait((s) => s.game?.view?.step === 'swap' && s.game.view.pass === 'ccw', 8000);
          assert.equal(next.game.view.turnIndex, 0);
        }
      }
    };

    await runRound(1);
    assert.equal(combinedSwaps, 16);
    assert.equal(slotSwapped, true, 'a buyer-slot swap happened');
    assert.equal(trashSwapped, true, 'a trash swap happened');
    assert.ok(playerSwaps >= 10, 'player swaps happened');

    // Round reveal pauses for the host (awaitingNextRound).
    let reveal = await tv.wait((s) => s.game?.view?.step === 'reveal', 8000);
    assert.equal(reveal.game.view.awaitingNextRound, true);
    assert.equal(reveal.game.view.awaitingRound, 2);
    assert.equal(reveal.game.view.phase, 'playing');
    assert.equal(reveal.game.view.ended, false);
    const rr1 = reveal.game.view.roundReveal;
    assert.equal(rr1.round, 1);
    assert.equal(rr1.hands.length, 8);
    assert.equal(rr1.scores.length, 8);
    assert.equal(rr1.buyersSlot.length, 3);
    assert.equal(rr1.finalRound, false);
    // Peek results match the revealed board.
    assert.deepEqual(rr1.buyersSlot[0], slot0Peek, 'slot 0 peek matches the revealed card');
    assert.deepEqual(rr1.trash, trashPeek, 'trash peek matches the revealed card');
    // Round 1 scores are computed from the revealed math.
    for (const row of rr1.scores) {
      const slotCounts = new Map();
      for (const c of rr1.buyersSlot) if (c && c.kind === 'gem') slotCounts.set(c.type, (slotCounts.get(c.type) || 0) + 1);
      let expected = row.bombBonus + row.diamondBonus - row.peekCost - row.bidCost;
      if (row.card.kind === 'gem') {
        const cnt = slotCounts.get(row.card.type) || 0;
        expected += cnt > 0 ? row.card.value * cnt : 0;
      } else {
        expected += row.card.value;
      }
      assert.equal(row.roundScore, expected, `row ${row.name} round score`);
      if (row.card.kind === 'gem') {
        assert.equal(row.gemPoints, (slotCounts.get(row.card.type) || 0) > 0 ? row.card.value * (slotCounts.get(row.card.type) || 0) : 0);
        assert.equal(row.diamondBonus, (slotCounts.get(row.card.type) || 0) > 0 && row.card.type === 'diamond' ? 1 : 0);
      }
    }
    // Sum of peeks charged in round 1 is 2 points total.
    assert.equal(rr1.scores.reduce((a, r) => a + r.peekCost, 0), 2);
    assert.equal(rr1.scores.find((r) => r.playerId === p0Id).bidCost, 4);
    // Next leader rule: −6 holder, else −4 holder, else previous first.
    const h6 = rr1.hands.find((h) => h.card.kind === 'bomb' && h.card.value === -6);
    const h4 = rr1.hands.find((h) => h.card.kind === 'bomb' && h.card.value === -4);
    if (h6) {
      assert.equal(rr1.nextFirstPlayerId, h6.playerId);
      assert.equal(rr1.nextFirstReason, 'minus6');
    } else if (h4) {
      assert.equal(rr1.nextFirstPlayerId, h4.playerId);
      assert.equal(rr1.nextFirstReason, 'minus4');
    } else {
      assert.equal(rr1.nextFirstPlayerId, p0Id);
      assert.equal(rr1.nextFirstReason, 'previous');
    }
    // Phones can now see all revealed cards and their own round score.
    const revealPhone = await phones[0].wait((s) => s.view?.step === 'reveal' && s.view?.roundReveal?.round === 1);
    assert.equal(revealPhone.view.roundReveal.hands.length, 8);
    assert.equal(revealPhone.view.you.roundScores.length, 1);
    assert.equal(revealPhone.view.you.roundScores[0].round, 1);
    // Host-only manual advance: startRound begins Round 2.
    assert.equal((await host.ack('host:action', { type: 'startRound' })).ok, true);

    let round2 = await tv.wait((s) => s.game?.view?.round === 2 && s.game.view.step === 'swap', 8000);
    assert.equal(round2.game.view.pass, 'cw');
    assert.equal(round2.game.view.turnIndex, 0);
    assert.equal(round2.game.view.roundReveal, null);
    assert.equal(round2.game.view.awaitingNextRound, false);
    assert.equal(round2.game.view.currentPlayerId, rr1.nextFirstPlayerId, 'leader rule sets Round 2 first player');
    assert.equal(round2.game.view.firstPlayerReason, rr1.nextFirstReason);
    assert.equal(round2.game.view.bid.resolved, true, 'bid result kept for display');
    // Round 2 deal is fresh: bid cost resets, 8 new cards, new buyers/trash.
    for (const p of phones) {
      const st = await p.wait((s) => s.view?.round === 2 && s.view?.you?.card, 6000);
      assert.equal(st.view.you.ledger.bidCost, 0, 'only Round 1 charges the winning bid');
      assert.equal(st.view.you.ledger.peekCost, 0);
      assert.equal(st.view.you.peeks.length, 0);
    }
    const round2Cards = [];
    for (const p of phones) {
      const st = await p.wait((s) => s.view?.round === 2 && s.view?.you?.card, 6000);
      round2Cards.push(cardText(st.view.you.card));
    }
    assert.equal(round2Cards.length, 8);

    // Drive both Round 2 passes; the final swap ends the game immediately.
    await runRound(2);

    const ended = await tv.wait((s) => s.phase === 'ended' && s.game?.view?.ended === true, 10000);
    assert.equal(ended.game.view.phase, 'ended');
    assert.equal(ended.game.view.ended, true);
    assert.equal(ended.game.view.awaitingNextRound, false);
    const res = ended.game.view.result;
    assert.equal(res.winner, 'champion');
    assert.equal(res.reason, 'completed');
    assert.equal(res.players.length, 8);
    assert.equal(res.manitto.length, 8);
    assert.equal(res.roundReveals.length, 2);
    assert.equal(res.round, 2);
    // Manitto is a single cycle with no self-partners; every partner is another player.
    const map = new Map(res.manitto.map((m) => [m.fromId, m.toId]));
    for (const row of res.players) {
      assert.notEqual(row.partnerId, row.id, 'manitto is never yourself');
      assert.equal(map.get(row.id), row.partnerId);
      assert.equal(row.total + 0, row.ownScore * row.partnerScore + 0, 'final score = own × partner'); // normalize -0 from JSON
      assert.equal(row.detail.length > 0, true);
    }
    // Ranking order and payouts: +4, +2, +1, 0, 0, 0, −1, −2.
    assert.deepEqual(
      res.players.map((p) => p.rank),
      [1, 2, 3, 4, 5, 6, 7, 8],
    );
    assert.deepEqual(
      res.players.map((p) => p.points),
      [4, 2, 1, 0, 0, 0, -1, -2],
    );
    assert.equal(res.players[0].team, 'champion');
    for (let i = 1; i < res.players.length; i++) {
      const a = res.players[i - 1];
      const b = res.players[i];
      assert.ok(a.total > b.total || (a.total === b.total && (a.ownScore > b.ownScore || (a.ownScore === b.ownScore && a.draw < b.draw))));
    }
    assert.equal(res.headline, `${res.winnerName.toUpperCase()} WINS GEM BLACK MARKET`);
    // Round 2 reveal archived.
    assert.equal(res.roundReveals[1].finalRound, true);
    assert.equal(res.roundReveals[1].round, 2);

    // Settled into the session: members get starting points + game payout.
    await sleep(80);
    const settledHost = await host.wait((s) => s.game?.ended === true && s.game.settled === true, 6000);
    const startPts = settledHost.session.startingPoints;
    for (const m of settledHost.session.members) {
      assert.equal(m.points, startPts + (res.points[m.id] || 0), `session points for ${m.name}`);
    }
    // Phones receive the final result with their own manitto reveal.
    for (const p of phones) {
      const st = await p.wait((s) => s.view?.ended === true && s.view?.result, 6000);
      assert.equal(st.view.result.manitto.length, 8);
      assert.equal(st.view.you.peeks.length, 0, 'round 2 had no peeks');
    }
  } finally {
    await env.close();
  }
});

test('admin test bench: Gem Black Market bots run a full game, honour host-paced rounds, and settle', async () => {
  const env = await startServer(new MemoryStore(), {
    testTiming: { dealStartMs: 0, drawMs: 4, beginRoundMs: 4, tickMs: 6, stepMs: 6 },
  });
  try {
    const adminCookie = await adminLogin(env);
    const created = await adminAction(env, adminCookie, {
      type: 'testSession',
      gameId: 'gem-black-market',
      bots: 8,
      botSpeed: 'fast',
    });
    assert.equal(created.json.ok, true, JSON.stringify(created.json));
    const info = created.json.session;
    assert.equal(info.gameId, 'gem-black-market');
    assert.equal(info.bots, 8);
    const host = await connectHost(env, created.cookie);
    const tv = await connectTv(env, info.code);
    let hs = await host.wait((s) => s.session.code === info.code);
    assert.equal(hs.session.sandbox, true);

    assert.equal((await adminAction(env, adminCookie, { type: 'testStart', sessionId: info.id })).json.ok, true);
    const started = await host.wait(
      (s) => s.game && s.game.phase === 'playing' && s.game.gameId === 'gem-black-market',
      8000,
    );
    assert.equal(started.game.round, 1);
    const startedTv = await tv.wait((s) => s.phase === 'playing' && s.game?.gameId === 'gem-black-market', 8000);
    assert.equal(startedTv.game.view.roundsTotal, 2, 'test bench quick options use 2 rounds');
    assert.equal(startedTv.game.view.round, 1);

    // Round 1 runs bots through bid + both swap passes, then pauses for the host.
    let roundsDriven = 0;
    let ends = null;
    for (let guard = 0; guard < 20; guard++) {
      const st = await host.wait(
        (s) => s.game && (s.game.ended === true || s.game.awaitingNextRound === true),
        25000,
      );
      if (st.game.ended) {
        ends = st;
        break;
      }
      assert.equal(st.game.awaitingNextRound, true);
      assert.equal(st.game.nextRound, 2);
      const nx = await adminAction(env, adminCookie, { type: 'testNextRound', sessionId: info.id });
      assert.equal(nx.json.ok, true, `${nx.json.error} | host game=${JSON.stringify(st.game)} | session=${JSON.stringify({code:info.code})}`);
      roundsDriven += 1;
    }
    assert.ok(ends, 'game should end after driving rounds (drove ' + roundsDriven + ')');
    assert.equal(roundsDriven, 1, 'exactly one host start-round gate between Round 1 and Round 2');
    ends = await host.wait((s) => s.game && s.game.ended === true && s.game.settled === true, 10000);
    const res = ends.game.result;
    assert.equal(res.winner, 'champion');
    assert.equal(res.players.length, 8);
    assert.equal(res.manitto.length, 8);
    assert.equal(res.reason, 'completed');
    assert.equal(res.roundReveals.length, 2);
    assert.match(res.headline, /WINS GEM BLACK MARKET$/);
    assert.deepEqual(
      res.players.map((p) => p.points),
      [4, 2, 1, 0, 0, 0, -1, -2],
    );
    assert.equal(res.players.every((p) => p.total === p.ownScore * p.partnerScore), true);
    // Round 1 bid winner (if any bot bid) only affects round 1; everything settled.
    const startPts = ends.session.startingPoints;
    for (const m of ends.session.members) {
      assert.equal(m.points, startPts + (res.points[m.id] || 0));
    }
    const tvs = await tv.wait((s) => s.phase === 'ended' && s.game?.gameId === 'gem-black-market', 8000);
    assert.equal(tvs.game.view.result.winner, 'champion');
    const ov = await get(env.url, '/api/admin/overview', adminCookie);
    assert.equal(ov.json.users.length, 0, 'bot profiles stay out of global users');
    const log = await adminAction(env, adminCookie, { type: 'getLog', sessionId: info.id });
    assert.equal(log.json.ok, true);
    assert.equal(log.json.games.length, 1);
    const entries = log.json.games[0].entries;
    assert.ok(entries.length > 0);
    assert.ok(entries.some((e) => /bid \d+ points/.test(e.text)), 'logs bids');
    assert.ok(entries.some((e) => /swapped with/.test(e.text)), 'logs swaps');
    assert.ok(entries.some((e) => /started Round 2/.test(e.text)), 'logs host-started Round 2');

    assert.equal((await adminAction(env, adminCookie, { type: 'closeSession', sessionId: info.id })).json.ok, true);
    await sleep(80);
    assert.equal((await env.srv.data.listUsers()).length, 0, 'bot profiles are removed on close');
  } finally {
    await env.close();
  }
});
