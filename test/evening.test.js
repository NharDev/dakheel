'use strict';
const test = require('node:test');
const assert = require('node:assert');
const g = require('../src/game');

function open(n, extra = {}) {
  const { room, player } = g.createRoom({ name: 'أ', mode: 'who', device: '0'.repeat(32), ...extra });
  const all = [player];
  for (let i = 1; i < n; i++) all.push(g.joinRoom({ code: room.code, name: `ل${i}`, device: String(i).padStart(32, '0') }).player);
  return { room, all, host: player };
}
const finish = (room, host) => { for (let i = 0; i < 80 && room.phase !== 'end'; i++) {
    if (room.phase === 'vote') for (const p of room.players) g.act(room, p, 'vote', { id: host.id });
    else g.act(room, host, 'skip', {});
  } assert.equal(room.phase, 'end'); };
const later = (room) => { room.endsAt = Date.now() - 1; g.tick(room); };

test('بعد النتيجة تبدأ التالية وحدها، والقائمة أولًا', () => {
  const { room, host, all } = open(4);
  assert.equal(g.act(room, host, 'plan', { list: ['mafia', 'rather', 'nope'] }).ok, true);
  assert.deepEqual(room.plan, ['mafia', 'rather']);
  g.act(room, host, 'start', {}); finish(room, host);
  assert.ok(room.endsAt > Date.now());
  g.act(room, all[1], 'wish', { mode: 'spy' });
  assert.equal(g.view(room, all[1]).up, 'rather', 'المافيا تحتاج خمسة فنتخطاها');
  later(room);
  assert.equal(room.mode, 'rather'); assert.equal(room.phase, 'vote');
  assert.deepEqual(room.plan, ['mafia']); assert.equal(room.wish.size, 0);
});
test('بلا قائمة: أكثر الأصوات، ثم المقترحات المناسبة للعدد', () => {
  const { room, host, all } = open(3);
  g.act(room, host, 'start', {}); finish(room, host);
  assert.equal(room.next.length, 4); assert.ok(!room.next.includes('mafia') && !room.next.includes('who'));
  g.act(room, all[1], 'wish', { mode: 'spy' }); g.act(room, all[2], 'wish', { mode: 'spy' }); g.act(room, host, 'wish', { mode: 'draw' });
  assert.equal(g.view(room, host).up, 'spy');
  g.act(room, all[1], 'wish', { mode: 'spy' });
  assert.equal(room.wish.has(all[1].id), false, 'ضغطة ثانية تلغي الصوت');
  later(room); assert.notEqual(room.phase, 'end');
});
test('العدّ يتوقف بأمر المضيف، ولا تبدأ لعبة بلا لاعبين كفاية', () => {
  const { room, host, all } = open(3);
  assert.equal(g.act(room, all[1], 'auto', { on: false }).error, 'هذا للمضيف فقط.');
  g.act(room, host, 'start', {}); finish(room, host);
  g.act(room, host, 'auto', { on: false }); assert.equal(room.endsAt, 0);
  g.act(room, host, 'auto', { on: true }); assert.ok(room.endsAt);
  g.disconnect(room, all[1]); g.disconnect(room, all[2]);
  later(room); assert.equal(room.phase, 'end'); assert.equal(room.endsAt, 0);
});
test('تغيير اللعبة من وسطها يبدأ نظيفًا', () => {
  const { room, host, all } = open(5, { mode: 'mafia' });
  g.act(room, host, 'start', {}); g.act(room, host, 'next', { mode: 'quip' });
  assert.equal(room.mode, 'quip'); assert.equal(room.phase, 'write'); assert.equal(room.turn, null);
  assert.equal(g.act(room, all[2], 'next', { mode: 'who' }).error, 'هذا للمضيف فقط.');
  for (const p of all) assert.equal(p.score, 0);
});
test('إعدادات المضيف المحفوظة تُطبّق إن كانت صالحة فقط', () => {
  const { room } = open(1, { mode: 'quip', setups: { quip: { rounds: 8, write: 7, quiet: 'x' }, odd: { cats: ['nope'] }, bad: { rounds: 3 }, who: null, __proto__: { rounds: 1 } } });
  assert.equal(room.opts.rounds, 8); assert.equal(room.opts.write, 60); assert.equal(room.opts.quiet, true);
  assert.ok(room.all.odd.cats.length > 1);
});
test('غرفة من نسخة أقدم تأخذ نظام السهرة', () => {
  const { room, host } = open(3);
  g.act(room, host, 'start', {}); finish(room, host);
  for (const k of ['plan', 'auto', 'played', 'next']) delete room[k];
  g.adopt(room);
  assert.equal(room.auto, true); assert.ok(room.next.length); assert.ok(g.view(room, host).up);
});
