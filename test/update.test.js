'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const g = require('../src/game');
const dev = () => crypto.randomBytes(16).toString('hex');

function mid(mode, n = 5) {
  const { room, player } = g.createRoom({ name: 'ل0', device: dev(), mode });
  const ps = [player];
  for (let i = 1; i < n; i++) ps.push(g.joinRoom({ code: room.code, name: `ل${i}`, device: dev() }).player);
  g.act(room, player, 'start', {});
  return { room, ps };
}
/** ما تفعله move.unpack: تجميد، ثم الكل منقطع حتى يرجع. */
function moved(room, ago) {
  g.freeze(room, Date.now() - ago);
  for (const p of room.players) p.connected = false;
}
const back = (room, p) => g.joinRoom({ code: room.code, token: p.token, mic: true });

test('الوقت يتوقف حتى يرجع الكل ثم يكمل من حيث وقف', () => {
  const { room, ps } = mid('quip');
  room.endsAt = Date.now() + 10_000;
  const left = room.endsAt - Date.now();
  room.endsAt -= 7000; // مرت 7 ثوانٍ من وقت التسليم: صار الباقي 3 لو لم نجمّد
  moved(room, 7000);
  for (const p of ps.slice(0, 4)) back(room, p);
  g.tick(room);
  assert.ok(room.pause);
  assert.deepEqual(g.view(room, ps[0]).pause, ['ل4']);
  assert.equal(g.act(room, ps[0], 'answer', { round: room.round.id, text: 'x' }), null);
  assert.equal(room.phase, 'write');
  back(room, ps[4]);
  assert.equal(g.tick(room), true);
  assert.equal(room.pause, null);
  assert.ok(Math.abs(room.endsAt - Date.now() - left) < 50);
  assert.ok(g.act(room, ps[0], 'answer', { round: room.round.id, text: 'x' }).ok);
});
test('من لا يرجع لا يعلّق اللعبة، والمضيف يقدر يكمل', () => {
  const a = mid('mafia');
  moved(a.room, 1000);
  back(a.room, a.ps[0]);
  assert.equal(g.tick(a.room), false);
  a.room.pause.until = Date.now() - 1;
  g.tick(a.room);
  assert.equal(a.room.pause, null);
  const b = mid('mafia');
  moved(b.room, 1000);
  back(b.room, b.ps[0]);
  assert.ok(g.act(b.room, b.ps[0], 'skip', {}).ok);
  assert.ok(!b.room.pause && b.room.phase === 'roles');
});
test('تحديثان وراء بعض لا يضيعان الوقت، والبداية لا تتجمد', () => {
  const { room } = mid('spy');
  moved(room, 9000);
  const { at } = room.pause;
  g.freeze(room, Date.now());
  assert.ok(!room.pause || room.pause.at === at);
  const l = g.createRoom({ name: 'س', device: dev() }).room;
  g.freeze(l, Date.now());
  assert.equal(l.pause, null);
});
