import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { MemoryStore, SqliteStore, UpstashStore, createStoreFromEnv } from '../src/core/store.js';
import { Data } from '../src/core/data.js';

function fakeUpstash() {
  const kv = new Map();
  const calls = [];
  const fetchImpl = async (url, init) => {
    assert.equal(init.method, 'POST');
    assert.match(init.headers.Authorization, /^Bearer test-token$/);
    const args = JSON.parse(init.body);
    calls.push(args);
    const [cmd, ...rest] = args;
    let result = null;
    if (cmd === 'GET') result = kv.has(rest[0]) ? kv.get(rest[0]) : null;
    else if (cmd === 'SET') {
      kv.set(rest[0], rest[1]);
      result = 'OK';
    } else if (cmd === 'DEL') result = kv.delete(rest[0]) ? 1 : 0;
    else if (cmd === 'MGET') result = rest.map((k) => (kv.has(k) ? kv.get(k) : null));
    else if (cmd === 'SCAN') {
      const mi = rest.indexOf('MATCH');
      const prefix = String(rest[mi + 1]).replace(/\*$/, '');
      result = ['0', [...kv.keys()].filter((k) => k.startsWith(prefix))];
    }
    return { ok: true, status: 200, json: async () => ({ result }) };
  };
  return { kv, calls, fetchImpl };
}

for (const [name, make] of [
  ['MemoryStore', () => new MemoryStore()],
  ['SqliteStore', () => new SqliteStore({ path: ':memory:' })],
  ['UpstashStore', () => new UpstashStore({ url: 'https://example.upstash.io', token: 'test-token', fetchImpl: fakeUpstash().fetchImpl })],
]) {
  test(`${name}: KV round-trip, getMany, list and JSON isolation`, async () => {
    const store = make();
    try {
      assert.equal(await store.get('a'), null);
      await store.set('a', { x: 1, nested: [1, 2] });
      await store.set('b', 'str');
      await store.set('pref:1', { n: 1 });
      await store.set('pref:2', { n: 2 });
      await store.set('other:1', { n: 3 });
      const a = await store.get('a');
      assert.deepEqual(a, { x: 1, nested: [1, 2] });
      a.x = 999;
      assert.equal((await store.get('a')).x, 1, 'stored values are copies');
      assert.deepEqual(await store.getMany(['a', 'missing', 'b']), [{ x: 1, nested: [1, 2] }, null, 'str']);
      const listed = await store.list('pref:');
      assert.equal(listed.length, 2);
      assert.deepEqual(listed.map((e) => e.value.n).sort(), [1, 2]);
      await store.del('a');
      assert.equal(await store.get('a'), null);
    } finally {
      store.close?.();
    }
  });
}

test('SqliteStore persists data to disk across close and reopen', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'fg-sqlite-'));
  const dbPath = path.join(dir, 'nested', 'games.db');
  try {
    const s1 = new SqliteStore({ path: dbPath });
    await s1.set('dp:room:ABCD', { round: 5, version: 12 });
    await s1.set('dp:user:u1', { id: 'u1', name: 'Ada', points: 42 });
    s1.close();

    const s2 = new SqliteStore({ path: dbPath });
    try {
      assert.deepEqual(await s2.get('dp:room:ABCD'), { round: 5, version: 12 });
      const users = await s2.list('dp:user:');
      assert.equal(users.length, 1);
      assert.equal(users[0].value.name, 'Ada');
    } finally {
      s2.close();
    }
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('UpstashStore sends the expected REST commands', async () => {
  const fake = fakeUpstash();
  const store = new UpstashStore({ url: 'https://example.upstash.io/', token: 'test-token', fetchImpl: fake.fetchImpl });
  await store.set('k1', { v: 1 });
  await store.get('k1');
  await store.getMany(['k1', 'k2']);
  await store.set('p:1', { p: 1 });
  const listed = await store.list('p:');
  assert.equal(listed.length, 1);
  await store.del('k1');
  const cmds = fake.calls.map((c) => c[0]);
  assert.deepEqual(cmds, ['SET', 'GET', 'MGET', 'SET', 'SCAN', 'MGET', 'DEL']);
  assert.equal(fake.calls[0][1], 'k1');
  assert.equal(JSON.parse(fake.calls[0][2]).v, 1);
});

test('createStoreFromEnv picks SqliteStore, UpstashStore, or MemoryStore by env vars', () => {
  const saved = { ...process.env };
  try {
    delete process.env.SQLITE_PATH;
    delete process.env.UPSTASH_REDIS_REST_URL;
    delete process.env.UPSTASH_REDIS_REST_TOKEN;
    delete process.env.KV_REST_API_URL;
    delete process.env.KV_REST_API_TOKEN;
    assert.ok(createStoreFromEnv() instanceof MemoryStore);
    process.env.SQLITE_PATH = ':memory:';
    const sq = createStoreFromEnv();
    assert.ok(sq instanceof SqliteStore);
    sq.close();
    delete process.env.SQLITE_PATH;
    process.env.KV_REST_API_URL = 'https://x.upstash.io';
    process.env.KV_REST_API_TOKEN = 'tok';
    assert.ok(createStoreFromEnv() instanceof UpstashStore);
    delete process.env.KV_REST_API_URL;
    process.env.UPSTASH_REDIS_REST_URL = 'https://y.upstash.io';
    process.env.UPSTASH_REDIS_REST_TOKEN = 'tok2';
    const s = createStoreFromEnv();
    assert.ok(s instanceof UpstashStore);
    assert.equal(s.url, 'https://y.upstash.io');
  } finally {
    for (const k of ['SQLITE_PATH', 'UPSTASH_REDIS_REST_URL', 'UPSTASH_REDIS_REST_TOKEN', 'KV_REST_API_URL', 'KV_REST_API_TOKEN']) {
      if (saved[k] === undefined) delete process.env[k];
      else process.env[k] = saved[k];
    }
  }
});

for (const [name, make] of [
  ['MemoryStore', () => new MemoryStore()],
  ['SqliteStore', () => new SqliteStore({ path: ':memory:' })],
  ['UpstashStore', () => new UpstashStore({ url: 'https://example.upstash.io', token: 'test-token', fetchImpl: fakeUpstash().fetchImpl })],
]) {
  test(`Data layer on ${name}: users, tokens, sessions, keys, settings, admin sessions`, async () => {
    const data = new Data(make());
    // settings
    assert.equal((await data.getSettings()).defaultStartingPoints, 0);
    await data.saveSettings({ defaultStartingPoints: 50 });
    assert.equal((await data.getSettings()).defaultStartingPoints, 50);

    // users + tokens
    const u = await data.createUser({ name: 'Maya', points: 100 });
    assert.match(u.id, /^[0-9a-f-]{36}$/);
    assert.equal((await data.getUserByToken(u.token)).id, u.id);
    assert.equal(await data.getUserByToken('nope'), null);
    u.points += 5;
    await data.saveUser(u);
    assert.equal((await data.getUser(u.id)).points, 105);
    const u2 = await data.createUser({ name: 'Leo', points: 0 });
    assert.equal((await data.listUsers()).length, 2);
    const many = await data.getUsers([u.id, u2.id, 'missing']);
    assert.equal(many.get(u.id).name, 'Maya');
    assert.equal(many.get(u2.id).name, 'Leo');
    assert.equal(many.has('missing'), false);
    assert.deepEqual((await data.getUsers([])).size, 0);

    // sessions + lookups
    const s = await data.createSession({ hostName: 'Host', name: 'Night', startingPoints: 30, creationKeyId: 'k1' });
    assert.match(s.code, /^[A-Z0-9]{4,5}$/);
    assert.equal((await data.getSessionByCode(s.code.toLowerCase())).id, s.id);
    assert.equal((await data.getSessionByHostToken(s.hostToken)).id, s.id);
    assert.equal(await data.getSessionByCode('ZZZZ'), null);
    s.members.push(u.id);
    await data.saveSession(s);
    const listed = await data.listSessions();
    assert.equal(listed.length, 1);
    assert.deepEqual(listed[0].members, [u.id]);
    await data.removeSessionLookups(s);
    assert.equal(await data.getSessionByCode(s.code), null);
    assert.equal(await data.getSessionByHostToken(s.hostToken), null);
    // listSessions must not accidentally match sessioncode/hosttoken keys
    const listed2 = await data.listSessions();
    assert.equal(listed2.length, 1);
    await data.deleteSessionRecord(s.id);
    assert.equal((await data.listSessions()).length, 0);

    // creation keys
    const k = await data.createKey({ label: 'party' });
    assert.match(k.id, /^[0-9a-f-]{36}$/);
    const k2 = await data.createKey({ label: 'other' });
    assert.equal((await data.listKeys()).length, 2);
    assert.equal((await data.getKey(k.id.toUpperCase())).label, 'party');
    k.usedAt = Date.now();
    await data.saveKey(k);
    assert.equal((await data.getKey(k.id)).usedAt > 0, true);
    const bare = await data.getKey(k2.id);
    bare.revokedAt = Date.now();
    await data.saveKey(bare);
    assert.equal((await data.getKey(k2.id)).revokedAt > 0, true);

    // admin sessions
    const at = await data.createAdminSession();
    assert.equal(await data.hasAdminSession(at), true);
    await data.deleteAdminSession(at);
    assert.equal(await data.hasAdminSession(at), false);
    assert.equal(await data.hasAdminSession('nope'), false);

    // user delete cleans token mapping
    await data.deleteUser(u);
    assert.equal(await data.getUserByToken(u.token), null);
    assert.equal(await data.getUser(u.id), null);
  });
}
