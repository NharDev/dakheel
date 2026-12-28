'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const fs = require('fs');
const path = require('path');
const v8 = require('v8');
const g = require('../src/game');
const { CLIPS, teamsOf, spanOf, RATE } = require('../src/dub');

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
const pcm = (frames = 10, fill = 7) => Buffer.alloc(RATE / 50 * frames, fill);
const pick = (t, id) => t.ps.forEach((p) => g.act(t.room, p, 'vote', { id }));
const recordAll = (t, p) => g.view(t.room, p).me.lines.forEach((n) => assert.ok(g.act(t.room, p, 'take', { round: t.r().id, n, pcm: pcm() }).ok));

test('المقاطع: 15 على الأقل، وكل جملة داخل المقطع ولا تتداخل، وملفاتها موجودة', () => {
  assert.ok(CLIPS.length >= 15);
  assert.equal(new Set(CLIPS.map((c) => c.id)).size, CLIPS.length);
  for (const c of CLIPS) {
    let last = 0;
    for (const l of c.lines) {
      assert.ok(l.s >= last - 0.001 && l.e > l.s && l.e <= c.dur + 0.01, `${c.id}: ${l.en}`);
      assert.ok((l.en || l.x) && l.ar && c.cast[l.c], c.id);
      assert.equal(!!l.x, l.c >= c.core, c.id);
      assert.ok(l.t, `${c.id}: بلا نبرة: ${l.ar}`);
      assert.ok(l.e - l.s <= 9, `${c.id}: ${l.ar}`);
      last = l.e;
    }
    assert.ok(c.core >= 1 && c.cast.length >= 4 && c.cast.every((_, i) => c.lines.some((l) => l.c === i)), c.id);
    assert.ok(c.from && c.by && /^[a-f0-9]{6}$/.test(c.v));
    for (const x of ['mp4', 'm4a', 'webp']) assert.ok(fs.statSync(path.join(__dirname, `../public/dub/${c.id}.${x}`)).size > 1200, `${c.id}.${x}`);
  }
});

test('التوزيع: كل دور لشخص واحد، ولكل لاعب دور، ولا يسجل أحد شخصيتين مهما كان العدد', () => {
  for (const c of CLIPS) for (let n = 1; n <= 12; n++) {
    const ids = Array.from({ length: n }, (_, i) => `p${i}`);
    const teams = teamsOf(c, ids);
    assert.deepEqual(teams.flatMap((t) => t.ids).sort(), [...ids].sort());
    const sizes = teams.map((t) => t.ids.length);
    assert.ok(Math.max(...sizes) - Math.min(...sizes) <= 1);
    for (const t of teams) {
      assert.deepEqual([...new Set(t.by.filter(Boolean))].sort(), [...t.ids].sort(), `${c.id} ${n}`);
      c.cast.forEach((_, k) => assert.equal(new Set(c.lines.map((l, i) => (l.c === k ? t.by[i] : null)).filter((v) => v !== null)).size, 1, `${c.id} ${n}: ${c.cast[k]}`));
      t.ids.forEach((id) => assert.equal(new Set(c.lines.filter((_, i) => t.by[i] === id).map((l) => l.c)).size, 1, `${c.id} ${n}: شخصية واحدة لكل لاعب`));
      if (t.ids.length >= c.core) assert.ok(c.lines.every((l, i) => l.x || t.by[i]), c.id);
      if (t.ids.length <= c.core) assert.ok(c.lines.every((l, i) => !l.x || !t.by[i]), c.id);
    }
  }
});

test('العرض يبدأ من الراوي وينتهي بالمعلّق فقط إذا سجّلا', () => {
  const c = CLIPS[0];
  assert.deepEqual(spanOf(c, () => false), [c.from0, c.to0]);
  assert.deepEqual(spanOf(c, (i) => !c.lines[i].x), [c.from0, c.to0]);
  const at = (name) => (i) => c.cast[c.lines[i].c] === name;
  assert.deepEqual(spanOf(c, at('الراوي')), [0, c.to0]);
  assert.ok(spanOf(c, at('المعلّق'))[1] > c.to0 + 4 && spanOf(c, at('الإعلان'))[1] <= c.dur);
});

test('العدد لا يناسب المشهد: المضيف يقرر التأقلم، أو من يمثّل والباقي جمهور، أو مشهدًا ثانيًا', () => {
  const t = table(5);
  pick(t, 'robot'); // شخصيتان وخمسة لاعبين
  assert.equal(t.room.phase, 'vote'); assert.equal(t.v(1).round.stage, 'cast'); assert.equal(t.v(1).round.clip, 'robot');
  assert.ok((g.act(t.room, t.ps[1], 'cast', { how: 'all' }) || { error: 1 }).error);
  assert.equal(g.act(t.room, t.ps[1], 'vote', { id: 'ice' }), null);
  assert.ok(g.act(t.room, t.host, 'cast', { how: 'few', ids: t.ps.map((p) => p.id) }).error);
  g.act(t.room, t.host, 'cast', { how: 'back' }); assert.equal(t.v(0).round.stage, 'pick');
  pick(t, 'robot');
  const two = [t.ps[1].id, t.ps[3].id];
  assert.ok(g.act(t.room, t.host, 'cast', { how: 'few', ids: two }).ok);
  assert.equal(t.room.phase, 'act');
  assert.equal(t.v(0).me.lines.length, 0); assert.ok(t.v(1).me.lines.length && t.v(3).me.lines.length);
  assert.equal(g.act(t.room, t.ps[0], 'fin', { on: true }), null);
  for (const i of [1, 3]) { recordAll(t, t.ps[i]); g.act(t.room, t.ps[i], 'fin', { on: true }); }
  assert.equal(t.room.phase, 'read'); expire(t.room);
  t.ps.forEach((p, i) => assert.ok(g.act(t.room, p, 'vote', { id: i === 1 ? two[1] : two[0] }).ok)); // الجمهور يصوّت
  assert.equal(t.room.phase, 'result'); assert.equal(t.ps[1].score, 4);
});

test('التأقلم مع عدد كبير: فريقان، ولكل فريق عرض وحده', () => {
  const t = table(9);
  pick(t, 'robot'); expire(t.room); // المضيف لم يرد: نتأقلم
  assert.equal(t.room.phase, 'act'); assert.equal(t.r().teams.length, 2);
  t.ps.forEach((p) => { assert.ok(g.view(t.room, p).me.lines.length); recordAll(t, p); });
  t.ps.forEach((p) => g.act(t.room, p, 'fin', { on: true }));
  assert.equal(t.room.phase, 'read'); assert.equal(t.v(0).round.part, 0);
  expire(t.room); assert.equal(t.room.phase, 'read'); assert.equal(t.v(0).round.part, 1);
  assert.equal(t.v(0).round.spans.length, 2);
  expire(t.room); assert.equal(t.room.phase, 'vote'); assert.equal(t.v(0).round.stage, 'best');
});

test('إعادة التسجيل: رفع قديم وصل متأخرًا لا يحل محل الأحدث', () => {
  const t = table(3, { ask: false }); pick(t, 'fatty');
  const n = t.v(0).me.lines[0];
  const send = (mark, v) => g.act(t.room, t.ps[0], 'take', { round: t.r().id, n, mark, pcm: Buffer.alloc(3200, v) });
  assert.ok(send('aaaaaaaa.p1.1', 1).ok); assert.equal(t.v(0).me.takes[n], 'aaaaaaaa');
  assert.ok(send('cccccccc.p1.3', 3).ok); assert.ok(send('bbbbbbbb.p1.2', 2).ok);
  assert.equal(t.v(0).me.takes[n], 'cccccccc'); assert.equal(g.pcm(t.room.code, 'cccccccc')[0], 3); assert.equal(g.pcm(t.room.code, 'aaaaaaaa'), null);
  assert.ok(send('dddddddd.p2.1', 4).ok); assert.equal(t.v(0).me.takes[n], 'dddddddd'); // فتح الصفحة من جديد
  assert.ok(send('', 5).ok); assert.notEqual(t.v(0).me.takes[n], 'dddddddd');
});

test('بلا سؤال: التأقلم يبدأ وحده', () => {
  const t = table(3, { ask: false }); pick(t, 'hammer'); assert.equal(t.room.phase, 'act');
  assert.ok(t.ps.every((_, i) => t.v(i).me.lines.length >= 1));
});

test('جولة كاملة: تصويت، ثم صمت تام وتسجيل، ثم عرض للكل، ثم نقاط', () => {
  const t = table(4);
  assert.equal(t.room.phase, 'vote'); assert.equal(t.v(0).round.stage, 'pick');
  assert.ok(g.hears(t.room, t.ps[0], t.ps[1]));
  assert.equal(g.act(t.room, t.ps[0], 'vote', { id: 'ما في هيك' }), null);
  pick(t, 'aot');
  assert.equal(t.room.phase, 'act'); assert.equal(t.r().clip, 'aot');
  for (const a of t.ps) for (const b of t.ps) assert.ok(!g.hears(t.room, a, b));
  assert.ok(g.act(t.room, t.ps[0], 'chat', { text: 'مرحبا' }).error);
  // جملة غيري، وتسجيل تالف أو أطول من الجملة: مرفوض
  const mine = t.v(0).me.lines;
  const other = t.v(1).me.lines[0];
  const id = t.r().id;
  assert.equal(g.act(t.room, t.ps[0], 'take', { round: id, n: other, pcm: pcm() }), null);
  assert.ok(g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: '<svg>' }).error);
  assert.ok(g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: Buffer.alloc(101) }).error);
  assert.ok(g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: pcm(1900) }).error);
  // إعادة التسجيل تمحو القديم
  g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: pcm(5) });
  const old = t.v(0).me.takes[mine[0]];
  g.act(t.room, t.ps[0], 'take', { round: id, n: mine[0], pcm: pcm(6) });
  assert.equal(g.pcm(t.room.code, old), null);
  assert.equal(g.pcm(t.room.code, t.v(0).me.takes[mine[0]]).length, 6 * RATE / 50);
  // لا أحد يعرف رقم تسجيل غيره قبل العرض
  assert.ok(!JSON.stringify(t.v(1)).includes(t.v(0).me.takes[mine[0]]));
  t.ps.forEach((p) => recordAll(t, p));
  assert.equal(t.room.phase, 'act');
  g.act(t.room, t.ps[0], 'fin', { on: true }); assert.ok(t.v(1).players[0].done);
  g.act(t.room, t.ps[0], 'fin', { on: false }); assert.ok(!t.v(1).players[0].done);
  t.ps.forEach((p) => g.act(t.room, p, 'fin', { on: true }));
  assert.equal(t.room.phase, 'read');
  const v = t.v(1).round;
  assert.equal(v.takes.length, CLIPS.find((c) => c.id === 'aot').lines.filter((l) => !l.x).length);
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
  const t = table(4, { quiet: true, rounds: 2, ask: false });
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

const away = (t, i, ms = 0) => { g.disconnect(t.room, t.ps[i]); t.ps[i].goneAt -= ms; };
const back = (t, i) => g.joinRoom({ code: t.room.code, token: t.ps[i].token });
test('الرابع انقطع وقت البداية ثم رجع: يدخل نفس الجولة ويُحسب', () => {
  const t = table(4); g.act(t.room, t.host, 'lobby', {}); away(t, 3); g.act(t.room, t.host, 'start', {});
  assert.equal(t.r().ids.length, 3); back(t, 3);
  assert.equal(t.r().ids.length, 4); assert.ok(t.v(3).me.in);
  pick(t, 'spidey'); // أربع شخصيات: على قدّهم، فلا سؤال
  assert.equal(t.room.phase, 'act'); assert.ok(t.ps.every((_, i) => t.v(i).me.lines.length));
});
test('رجع والمضيف يقرر: يبدأ التسجيل إذا صار العدد على قدّ المشهد', () => {
  const t = table(4); away(t, 3, 20_000); t.ps.slice(0, 3).forEach((p) => g.act(t.room, p, 'vote', { id: 'spidey' }));
  assert.equal(t.v(0).round.stage, 'cast'); back(t, 3); assert.equal(t.room.phase, 'act'); assert.ok(t.v(3).me.lines.length);
});
test('رجع أو دخل وهم يسجلون: يأخذ دورًا فارغًا، ودور غيره لا يتغير', () => {
  const t = table(4, { ask: false }); away(t, 3, 20_000); t.ps.slice(0, 3).forEach((p) => g.act(t.room, p, 'vote', { id: 'fatty' }));
  assert.equal(t.room.phase, 'act'); const before = [0, 1, 2].map((i) => t.v(i).me.lines); assert.equal(t.v(3).me.lines.length, 0);
  t.room.endsAt = Date.now() + 5000; back(t, 3);
  assert.ok(t.v(3).me.lines.length); assert.ok(t.room.endsAt > Date.now() + 30_000);
  assert.deepEqual([0, 1, 2].map((i) => t.v(i).me.lines), before);
  const n = g.joinRoom({ code: t.room.code, name: 'جديد', device: dev() }).player;
  assert.ok(g.view(t.room, n).me.lines.length); recordAll(t, n);
  back(t, 3); assert.equal(new Set(t.r().teams[0].by.filter(Boolean)).size, 5);
});
test('انقطع وهو يسجل ثم رجع: دوره وتسجيله باقيان', () => {
  const t = table(3, { ask: false }); pick(t, 'fatty'); recordAll(t, t.ps[1]); const { lines, takes } = t.v(1).me;
  away(t, 1, 60_000); g.tick(t.room); back(t, 1); assert.deepEqual([t.v(1).me.lines, t.v(1).me.takes], [lines, takes]);
});
test('المضيف حدد من يمثّل: القادم جمهور يصوّت ولا يأخذ دورًا', () => {
  const t = table(4); pick(t, 'robot'); g.act(t.room, t.host, 'cast', { how: 'few', ids: [t.ps[0].id, t.ps[1].id] });
  const n = g.joinRoom({ code: t.room.code, name: 'جديد', device: dev() }).player; const m = g.view(t.room, n).me; assert.ok(m.in); assert.equal(m.lines.length, 0);
});
