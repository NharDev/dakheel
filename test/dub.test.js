'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const v8 = require('v8');
const g = require('../src/game');
const { CLIPS, castOf, FRAME } = require('../src/dub');

const dev = () => crypto.randomBytes(16).toString('hex');
function table(n = 4, opts) {
  const { room, player } = g.createRoom({ name: 'ل0', device: dev(), mode: 'dub' });
  const ps = [player];
  for (let i = 1; i < n; i++) ps.push(g.joinRoom({ code: room.code, name: `ل${i}`, device: dev() }).player);
  if (opts) g.act(room, player, 'opts', opts);
  assert.ok(g.act(room, player, 'start', {}).ok);
  return { room, ps, host: player, r: () => room.round, v: (i) => g.view(room, ps[i]) };
}
const expire = (room) => { room.endsAt = Date.now() - 1; g.tick(room); };
const pcm = (frames = 10, fill = 7) => Buffer.alloc(FRAME * frames, fill).toString('base64');
const pick = (t, id) => t.ps.forEach((p) => g.act(t.room, p, 'vote', { id }));
const recordAll = (t, p) => g.view(t.room, p).me.lines.forEach((n) => assert.ok(g.act(t.room, p, 'take', { round: t.r().id, n, pcm: pcm() }).ok));

test('المقاطع: 15 على الأقل، وكل جملة داخل المقطع ولا تتداخل، وملفاتها موجودة', () => {
  assert.ok(CLIPS.length >= 15);
  assert.equal(new Set(CLIPS.map((c) => c.id)).size, CLIPS.length);
  for (const c of CLIPS) {
    let last = 0;
    for (const l of c.lines) {
      assert.ok(l.s >= last - 0.001 && l.e > l.s && l.e <= c.dur + 0.01, `${c.id}: ${l.en}`);
      assert.ok(l.en && l.ar && c.cast[l.c], c.id);
      last = l.e;
    }
    assert.ok(c.cast.length >= 2 && c.cast.every((_, i) => c.lines.some((l) => l.c === i)), c.id);
    assert.ok(c.from && c.by && /^[a-f0-9]{6}$/.test(c.v));
    for (const x of ['mp4', 'm4a', 'webp']) assert.ok(fs.statSync(path.join(__dirname, `../public/dub/${c.id}.${x}`)).size > 3000, `${c.id}.${x}`);
  }
});

test('التوزيع: لكل لاعب جملة على الأقل مهما كان العدد، ولا تبقى جملة بلا صاحب، ولا تنقسم شخصية بلا سبب', () => {
  for (const c of CLIPS) for (let n = 3; n <= 12; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const by = castOf(c, ids);
    assert.equal(by.length, c.lines.length);
    assert.ok(by.every((l) => l.length >= 1 && new Set(l).size === l.length), c.id);
    assert.equal(new Set(by.flat()).size, n, `${c.id} ${n}`);
    if (n <= c.lines.length) assert.ok(by.every((l) => l.length === 1), `${c.id} ${n}`);
  }
  const three = CLIPS.find((c) => c.cast.length === 3);
  const by = castOf(three, ['a', 'b', 'c']);
  three.lines.forEach((l, i) => assert.deepEqual(by[i], by[three.lines.findIndex((x) => x.c === l.c)]));
});

test('جولة كاملة: تصويت، ثم صمت تام وتسجيل، ثم عرض للكل، ثم نقاط', () => {
  const t = table(4);
  assert.equal(t.room.phase, 'vote'); assert.equal(t.v(0).round.stage, 'pick');
  assert.ok(g.hears(t.room, t.ps[0], t.ps[1]));
  assert.equal(g.act(t.room, t.ps[0], 'vote', { id: 'ما في هيك' }), null);
  pick(t, 'fired');
  assert.equal(t.room.phase, 'act'); assert.equal(t.r().clip, 'fired');
  for (const a of t.ps) for (const b of t.ps) assert.ok(!g.hears(t.room, a, b));
  assert.ok(g.act(t.room, t.ps[0], 'chat', { text: 'مرحبا' }).error);
  // جملة غيري، وتسجيل تالف أو أطول من الجملة: مرفوض
  const mine = t.v(0).me.lines;
  const other = t.v(1).me.lines[0];
  const id = t.r().id;
  assert.equal(g.act(t.room, t.ps[0], 'take', { round: id, n: other, pcm: pcm() }), null);
  assert.ok(g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: '<svg>' }).error);
  assert.ok(g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: Buffer.alloc(100).toString('base64') }).error);
  assert.ok(g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: pcm(900) }).error);
  // إعادة التسجيل تمحو القديم
  g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: pcm(5) });
  const old = t.v(0).me.takes[mine[0]];
  g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: pcm(6) });
  assert.equal(g.pcm(t.room.code, old), null);
  assert.equal(g.pcm(t.room.code, t.v(0).me.takes[mine[0]]).length, 6 * FRAME);
  // لا أحد يعرف رقم تسجيل غيره قبل العرض
  assert.ok(!JSON.stringify(t.v(1)).includes(t.v(0).me.takes[mine[0]]));
  t.ps.forEach((p) => recordAll(t, p));
  assert.equal(t.room.phase, 'act');
  g.act(t.room, t.ps[0], 'fin', { on: true }); assert.ok(t.v(1).players[0].done);
  g.act(t.room, t.ps[0], 'fin', { on: false }); assert.ok(!t.v(1).players[0].done);
  t.ps.forEach((p) => g.act(t.room, p, 'fin', { on: true }));
  assert.equal(t.room.phase, 'read');
  const v = t.v(1).round;
  assert.equal(v.takes.length, CLIPS.find((c) => c.id === 'fired').lines.length);
  assert.ok(g.hears(t.room, t.ps[0], t.ps[1]));
  assert.equal(g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: pcm() }), null);
  // تحديث الموقع وسط العرض لا يضيّع التسجيلات
  const copy = v8.deserialize(v8.serialize({ ...t.room, out: [], waiting: [] }));
  assert.equal(copy.round.pcm.size, v.takes.length);
  expire(t.room);
  assert.equal(t.room.phase, 'vote'); assert.equal(t.v(0).round.stage, 'best');
  assert.equal(g.act(t.room, t.ps[0], 'vote', { id: t.ps[0].id }), null);
  t.ps.slice(1).forEach((p) => g.act(t.room, p, 'vote', { id: t.ps[0].id }));
  g.act(t.room, t.ps[0], 'vote', { id: t.ps[1].id });
  assert.equal(t.room.phase, 'result'); assert.equal(t.ps[0].score, 3); assert.equal(t.ps[1].score, 1);
  assert.equal(t.v(0).round.fans[t.ps[0].id].length, 3);
  g.act(t.room, t.host, 'skip', {}); assert.equal(t.room.phase, 'end');
});

test('كتم العرض، وانتهاء الوقت، وخروج لاعب، ومن لم يسجل أحد', () => {
  const t = table(4, { quiet: true, rounds: 2 });
  expire(t.room); // بلا أصوات: مقطع عشوائي
  assert.equal(t.room.phase, 'act');
  const first = t.r().clip;
  recordAll(t, t.ps[1]);
  g.leave(t.room, t.ps[1]);
  assert.equal(t.room.phase, 'act');
  expire(t.room);
  assert.equal(t.room.phase, 'read');
  assert.ok(!g.hears(t.room, t.ps[0], t.ps[2]));
  assert.ok(t.v(0).round.takes.length && t.v(0).round.names[t.ps[1].id]);
  expire(t.room); expire(t.room); assert.equal(t.room.phase, 'result');
  expire(t.room); assert.equal(t.room.phase, 'vote');
  expire(t.room); assert.notEqual(t.r().clip, first);
  expire(t.room); assert.equal(t.room.phase, 'result'); assert.ok(t.r().void);
});
