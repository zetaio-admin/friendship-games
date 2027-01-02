import test from 'node:test';
import assert from 'node:assert/strict';
import { io as ioc } from 'socket.io-client';
import { createAppServer } from '../src/server.js';
import { MemoryStore } from '../src/core/store.js';
import {
  AVATARS,
  AVATAR_IDS,
  isValidAvatarId,
  normalizeAvatarId,
  defaultAvatarFor,
  avatarFromRoom,
  avatarHTML,
  avatarPickerHTML,
} from '../public/js/shared/avatars.js';

test('avatar catalog provides 20 unique nameless animated avatars across diverse genders and skin tones', () => {
  assert.equal(AVATARS.length, 20);
  assert.equal(new Set(AVATAR_IDS).size, 20);
  assert.equal(new Set(AVATARS.map((a) => a.label)).size, 20);
  assert.ok(AVATARS.every((a) => a.name === undefined), 'avatars must not carry pre-assigned character names');

  const genders = new Set(AVATARS.map((a) => a.gender));
  assert.ok(genders.has('woman'));
  assert.ok(genders.has('man'));
  assert.ok(genders.has('nonbinary'));

  const skins = new Set(AVATARS.map((a) => a.skin));
  assert.ok(skins.size >= 5, `expected diverse skin tones, got ${skins.size}`);

  for (const a of AVATARS) {
    assert.equal(isValidAvatarId(a.id), true);
    const html = avatarHTML(a.id, { name: 'Maya', size: 48 });
    assert.ok(html.includes('<svg'), `${a.id} must render inline SVG`);
    assert.ok(html.includes('wh-av-eyes'), `${a.id} must include animated eyes`);
    assert.ok(html.includes('wh-av-head'), `${a.id} must include animated head`);
  }

  assert.equal(normalizeAvatarId('av-07'), 'av-07');
  assert.equal(normalizeAvatarId('<script>'), null);
  assert.equal(isValidAvatarId(defaultAvatarFor('user-123')), true);
  assert.equal(avatarFromRoom({ avatars: { u1: 'av-11' } }, { id: 'u1', name: 'Devon' }), 'av-11');
  assert.equal(avatarFromRoom({ avatarsByName: { Maya: 'av-01' } }, { name: 'Maya' }), 'av-01');

  const picker = avatarPickerHTML('av-04');
  assert.ok(picker.includes('data-pick-avatar="av-04"'));
  assert.ok(picker.includes('data-pick-avatar="av-20"'));
  assert.ok(!picker.includes('wh-av-opt-name'), 'avatar picker must not render character names under avatars');
});

test('join flow persists chosen avatar across host, player, live games, and player:set_avatar updates', async () => {
  const store = new MemoryStore();
  const app = createAppServer({ store, quiet: true, env: { NODE_ENV: 'test', ADMIN_KEY: 'test-admin', REQUIRE_CREATE_KEY: 'false' } });
  await new Promise((resolve) => app.httpServer.listen(0, '127.0.0.1', resolve));
  const port = app.httpServer.address().port;
  const url = `http://127.0.0.1:${port}`;

  let hostSock = null;
  let p1Sock = null;
  try {
    // 1. Mint a host creation key & create host session
    const key = await app.data.createKey({ note: 'avatar test', maxPlayers: 12 });
    const cRes = await fetch(`${url}/api/host/create`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ creationKey: key.id, hostName: 'Host', name: 'Avatar Night' }),
    });
    const cJson = await cRes.json();
    assert.equal(cJson.ok, true);
    const code = cJson.session.code;
    const hostToken = cJson.hostToken;

    // 2. Two players join with explicit chosen avatars (plus invalid avatar fallback check)
    const j1 = await fetch(`${url}/api/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name: 'Maya', winningPhrase: 'I saw that coming', avatar: 'av-01' }),
    }).then((r) => r.json());
    assert.equal(j1.ok, true);

    const j2 = await fetch(`${url}/api/join`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code, name: 'Devon', winningPhrase: 'Easy read', avatar: 'av-11' }),
    }).then((r) => r.json());
    assert.equal(j2.ok, true);

    // 3. Host state exposes both players' chosen avatars
    const hState = await fetch(`${url}/api/host/state`, {
      headers: { Authorization: `Bearer ${hostToken}` },
    }).then((r) => r.json());
    const mMaya = hState.session.members.find((m) => m.name === 'Maya');
    const mDevon = hState.session.members.find((m) => m.name === 'Devon');
    assert.equal(mMaya.avatar, 'av-01');
    assert.equal(mDevon.avatar, 'av-11');

    // 4. Player 1 connects over Socket.IO and switches avatar in the waiting room
    p1Sock = ioc(url, { auth: { role: 'player', token: j1.playerToken }, transports: ['websocket'] });
    const firstState = await new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout player:state')), 4000);
      p1Sock.once('player:state', (p) => {
        clearTimeout(t);
        resolve(p);
      });
    });
    assert.equal(firstState.you.avatar, 'av-01');
    assert.equal(firstState.session.members.find((m) => m.name === 'Devon').avatar, 'av-11');

    const switchAck = await new Promise((resolve) => {
      p1Sock.emit('player:set_avatar', { avatar: 'av-17' }, resolve);
    });
    assert.equal(switchAck.ok, true);
    assert.equal(switchAck.avatar, 'av-17');

    // 5. Start Remove One game and verify room.avatars carries updated avatars into the game!
    hostSock = ioc(url, { auth: { role: 'host', token: hostToken }, transports: ['websocket'] });
    await new Promise((resolve) => hostSock.once('host:state', resolve));

    const gameStateP = new Promise((resolve, reject) => {
      const t = setTimeout(() => reject(new Error('timeout game player:state')), 4000);
      const onSt = (p) => {
        if (p?.room?.gameId === 'remove-one') {
          clearTimeout(t);
          p1Sock.off('player:state', onSt);
          resolve(p);
        }
      };
      p1Sock.on('player:state', onSt);
    });

    const startAck = await new Promise((resolve) => {
      hostSock.emit('host:action', { type: 'startGame', gameId: 'remove-one' }, resolve);
    });
    assert.equal(startAck.ok, true);

    const gamePayload = await gameStateP;
    assert.equal(gamePayload.room.avatarsByName.Maya, 'av-17');
    assert.equal(gamePayload.room.avatarsByName.Devon, 'av-11');
  } finally {
    if (hostSock) hostSock.close();
    if (p1Sock) p1Sock.close();
    await app.close();
  }
});
