'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const g = require('../src/game');
const { ALL } = require('../src/questions');

const dev = () => crypto.randomBytes(16).toString('hex');
function table(n = 4, opts = {}) {
  const { room, player } = g.createRoom({ name: 'ل0', device: dev() });
  const ps = [player];
  for (let i = 1; i < n; i++) ps.push(g.joinRoom({ code: room.code, name: `ل${i}`, device: dev() }).player);
  g.act(room, player, 'opts', { cats: ['food'], turn: 0, ...opts });
  return { room, ps, host: player };
}
const answerAll = (room, ps) => ps.forEach((p, i) => g.act(room, p, 'answer', { round: room.round.id, text: `جواب ${i}` }));
const expire = (room) => { room.endsAt = Date.now() - 1; g.tick(room); };

test('كل الأزواج سليمة ومعرّفاتها لا تتكرر', () => {
  assert.equal(new Set(ALL.map((q) => q.id)).size, ALL.length);
  for (const q of ALL) assert.ok(q.a && q.b && q.a !== q.b && ['num', 'who', 'text'].includes(q.type), q.id);
});

test('واحد فقط يأخذ السؤال الثاني، ولا يتسرب شيء قبل النتيجة', () => {
  const { room, ps, host } = table(5);
  assert.ok(g.act(room, host, 'start', {}).ok);
  const qs = ps.map((p) => g.view(room, p).me.question);
  assert.equal(qs.filter((q) => q === room.round.main).length, 4);
  assert.equal(qs.filter((q) => q === room.round.other).length, 1);
  const plain = ps.find((p) => p.id !== room.round.odd);
  const leak = (v) => JSON.stringify(v).includes(room.round.other) || 'odd' in v.round;
  assert.ok(!leak(g.view(room, plain)));
  answerAll(room, ps.slice(0, 4));
  assert.deepEqual(g.view(room, plain).round.answers, []);
  answerAll(room, ps);
  assert.equal(room.phase, 'talk');
  assert.equal(g.view(room, plain).round.answers.length, 5);
  assert.ok(!leak(g.view(room, plain)));
  ps.slice(0, 3).forEach((p) => g.act(room, p, 'ready', { on: true }));
  assert.equal(room.phase, 'vote');
  assert.ok(!leak(g.view(room, plain)));
});

test('النقاط: كشف الدخيل بنقطة، ونجاته بنقطتين، والتعادل نجاة', () => {
  for (const mode of ['caught', 'escape', 'tie']) {
    const { room, ps, host } = table(4);
    g.act(room, host, 'start', {});
    answerAll(room, ps);
    g.act(room, host, 'skip', {});
    const odd = ps.find((p) => p.id === room.round.odd);
    const rest = ps.filter((p) => p !== odd);
    assert.equal(g.act(room, odd, 'vote', { id: odd.id }), null);
    const hits = { caught: 3, escape: 0, tie: 2 }[mode];
    rest.forEach((p, i) => g.act(room, p, 'vote', { id: i < hits ? odd.id : rest[(i + 1) % 3].id }));
    g.act(room, odd, 'vote', { id: rest[0].id });
    assert.equal(room.phase, 'result');
    assert.equal(room.round.caught, mode === 'caught');
    assert.equal(odd.score, mode === 'caught' ? 0 : 2);
    assert.equal(rest.reduce((s, p) => s + p.score, 0), hits);
    assert.equal(g.view(room, host).round.odd, odd.id);
  }
});

test('الصوت مقفل وقت الكتابة ومفتوح بعدها، والمكتوم لا يُسمع', () => {
  const { room, ps, host } = table(3);
  assert.ok(g.hears(room, ps[1], host));
  g.act(room, host, 'start', {});
  assert.ok(!g.hears(room, ps[1], host));
  assert.ok(g.act(room, ps[1], 'chat', { text: 'سؤالي هو' }).error);
  answerAll(room, ps);
  assert.ok(g.hears(room, ps[1], host));
  g.act(room, host, 'mute', { id: ps[1].id, on: true });
  assert.ok(!g.hears(room, ps[1], host));
});

test('انتهاء الوقت يكمل اللعبة حتى النتيجة النهائية ثم من جديد', () => {
  const { room, ps, host } = table(3, { rounds: 3 });
  g.act(room, host, 'start', {});
  for (let i = 1; i <= 3; i++) {
    assert.equal(room.no, i);
    answerAll(room, ps);
    expire(room);
    assert.equal(room.phase, 'vote');
    expire(room);
    assert.equal(room.phase, 'result');
    expire(room);
  }
  assert.equal(room.phase, 'end');
  g.act(room, host, 'lobby', {});
  assert.ok(room.players.every((p) => p.score === 0));
  assert.ok(g.act(room, host, 'start', {}).ok);
});

test('الدخيل لم يجب أو خرج: تُعاد الجولة ولا تُحسب', () => {
  const { room, ps, host } = table(4);
  g.act(room, host, 'start', {});
  answerAll(room, ps.filter((p) => p.id !== room.round.odd));
  assert.equal(room.phase, 'write');
  expire(room);
  assert.ok(room.round.void);
  assert.equal(g.view(room, host).round.odd, undefined);
  expire(room);
  assert.equal(room.phase, 'write');
  assert.equal(room.no, 1);
  g.leave(room, ps.find((p) => p.id === room.round.odd));
  assert.ok(room.round.void);
  assert.equal(room.players.filter((p) => p.host).length, 1);
});

test('من يدخل أثناء الجولة يتفرج ثم يلعب، ومن انقطع لا يوقفها', () => {
  const { room, ps, host } = table(4);
  g.act(room, host, 'start', {});
  const late = g.joinRoom({ code: room.code, name: 'متأخر', device: dev() }).player;
  assert.equal(g.view(room, late).me.question, '');
  assert.equal(g.act(room, late, 'answer', { round: room.round.id, text: 'س' }), null);
  const gone = ps.find((p) => p.id !== room.round.odd && !p.host);
  g.disconnect(room, gone);
  answerAll(room, ps.filter((p) => p !== gone));
  assert.equal(room.phase, 'talk');
  expire(room); expire(room); expire(room);
  assert.ok(room.round.ids.includes(late.id));
});

test('أنواع الأجوبة: رقم بالعربي، واسم من الموجودين', () => {
  const a = table(3, { cats: ['num'] });
  g.act(a.room, a.host, 'start', {});
  assert.ok(g.act(a.room, a.host, 'answer', { round: a.room.round.id, text: 'كثير' }).error);
  g.act(a.room, a.host, 'answer', { round: a.room.round.id, text: '١٢' });
  assert.equal(a.room.round.answers.get(a.host.id), '12');
  const b = table(3, { cats: ['us'] });
  g.act(b.room, b.host, 'start', {});
  assert.ok(g.act(b.room, b.host, 'answer', { round: b.room.round.id, id: 'x' }).error);
  g.act(b.room, b.host, 'answer', { round: b.room.round.id, id: b.ps[2].id });
  assert.equal(b.room.round.answers.get(b.host.id), 'ل2');
});

test('الباب: نفس الجهاز ينتظر، والمطرود لا يعود وحده، والمقفل لا يدخله أحد', () => {
  const { room, ps, host } = table(3);
  const again = g.joinRoom({ code: room.code, name: 'توأم', device: ps[1].device });
  assert.ok(again.waiting);
  g.act(room, host, 'admit', { id: again.waiting, accept: true });
  assert.equal(room.players.length, 4);
  const { device } = ps[2];
  g.act(room, host, 'kick', { id: ps[2].id });
  assert.ok(g.joinRoom({ code: room.code, name: 'ل2', device }).waiting);
  assert.ok(g.act(room, ps[1], 'kick', { id: host.id }).error);
  g.act(room, host, 'lock', { on: true });
  assert.ok(g.joinRoom({ code: room.code, name: 'جديد', device: dev() }).error);
});
