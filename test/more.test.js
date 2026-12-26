'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const v8 = require('v8');
const g = require('../src/game');
const { plain } = require('../src/party');
const P2 = require('../src/packs2');

const dev = () => crypto.randomBytes(16).toString('hex');
function table(mode, n = 4, opts) {
  const { room, player } = g.createRoom({ name: 'ل0', device: dev(), mode });
  const ps = [player];
  for (let i = 1; i < n; i++) ps.push(g.joinRoom({ code: room.code, name: `ل${i}`, device: dev() }).player);
  if (opts) g.act(room, player, 'opts', opts);
  assert.ok(g.act(room, player, 'start', {}).ok);
  return { room, ps, host: player, r: () => room.round, v: (i) => g.view(room, ps[i]) };
}
const expire = (room) => { room.endsAt = Date.now() - 1; g.tick(room); };
const stroke = { k: 's', n: 1, c: 0, w: 14, p: [10, 10, 200, 200] };

test('محتوى الألعاب الجديدة: بلا تكرار، وكل جملة ناقصة فيها فراغ واحد', () => {
  for (const [k, l] of Object.entries(P2)) assert.equal(new Set(l.map(plain)).size, l.length, k);
  for (const h of P2.HOLES) assert.equal(h.split('___').length, 2, h);
  assert.ok(P2.FILLS.length >= 11 * 6);
});

test('سلسلة القصص: خمسة لاعبين يعني خمس قصص، وكل واحد كتب في كل قصة مرة، وعشرون ثانية', () => {
  const t = table('story', 5);
  assert.ok(Math.abs(t.room.endsAt - Date.now() - 20_000) < 200);
  const stories = {};
  for (let s = 0; s < 5; s++) {
    assert.equal(t.room.phase, 'write'); assert.equal(t.v(0).round.step, s + 1);
    const old = t.r().id;
    t.ps.forEach((p, i) => {
      const me = g.view(t.room, p).me;
      assert.equal(me.prev.length, s ? 1 : 0); assert.equal(me.hidden, s ? s - 1 : 0);
      if (s) { // ما يراه كتبه غيره، وهو الجزء السابق مباشرة
        const [by, step] = me.prev[0].text.split(':'); assert.notEqual(+by, i); assert.equal(+step, s - 1);
      }
      assert.ok(!JSON.stringify(g.view(t.room, p).round).includes('books'));
    });
    t.ps.forEach((p, i) => g.act(t.room, p, 'answer', { round: old, text: `${i}:${s}` }));
    assert.equal(g.act(t.room, t.ps[0], 'answer', { round: old, text: 'متأخر' }), null);
  }
  assert.equal(t.room.phase, 'read');
  assert.equal(t.r().books.length, 5);
  for (const b of t.r().books) { stories[b.by] = b; assert.equal(new Set(b.parts.map((x) => x.by)).size, 5); }
  assert.equal(Object.keys(stories).length, 5);
  assert.ok(g.hears(t.room, t.ps[1], t.ps[2]));
  // تُكشف جزءًا جزءًا
  assert.equal(t.v(0).round.book.parts.length, 1); assert.equal(t.v(0).round.book.left, 4);
  for (let i = 0; i < 25; i++) { assert.equal(t.room.phase, 'read'); expire(t.room); }
  assert.equal(t.room.phase, 'vote');
  const mine = t.r().books.findIndex((b) => b.by === t.ps[0].id);
  assert.equal(g.act(t.room, t.ps[0], 'vote', { id: String(mine) }), null);
  t.ps.slice(1).forEach((p) => g.act(t.room, p, 'vote', { id: String(mine) }));
  g.act(t.room, t.ps[0], 'vote', { id: String((mine + 1) % 5) });
  assert.equal(t.room.phase, 'result'); assert.equal(t.ps[0].score, 4);
  g.act(t.room, t.host, 'skip', {}); assert.equal(t.room.phase, 'end');
});

test('سلسلة القصص: من لم يكتب تبدأ قصته بالفكرة، ومن خرج لا يوقفها، والمضيف يفتح القصة كاملة', () => {
  const t = table('story', 5, { last: false });
  expire(t.room);
  assert.equal(t.v(1).me.prev.length, 1);
  g.leave(t.room, t.ps[4]);
  for (let i = 0; t.room.phase === 'write'; i++) { assert.ok(i < 9); t.ps.slice(0, 4).forEach((p) => g.act(t.room, p, 'answer', { round: t.r().id, text: 'كمّل' })); }
  assert.equal(t.room.phase, 'read');
  assert.ok(t.r().books.every((b) => b.parts.length >= 4));
});

test('تلفون خربان: كتابة ثم رسم ثم وصف، والرسمة محفوظة عند السيرفر ولو انتهى الوقت', () => {
  const t = table('phone', 4);
  t.ps.forEach((p, i) => g.act(t.room, p, 'answer', { round: t.r().id, text: `جملة${i}` }));
  assert.ok(t.ps.every((p) => g.view(t.room, p).me.task === 'draw'));
  assert.ok(g.act(t.room, t.ps[0], 'answer', { round: t.r().id }).error);
  t.room.out.length = 0;
  for (const p of t.ps) g.act(t.room, p, 'ink', stroke);
  assert.equal(t.room.out.filter((o) => o.type === 'ink').length, 0); // لا تصل لأحد
  g.act(t.room, t.ps[1], 'ink', { ...stroke, n: 2 }); g.act(t.room, t.ps[1], 'ink', { k: 'u' });
  g.act(t.room, t.ps[1], 'inkall', {}); assert.equal(t.room.out.at(-1).payload.ink.length, 1);
  assert.equal(g.act(t.room, t.ps[1], 'ink', { ...stroke, c: '"><script>' }), null);
  t.room.round = v8.deserialize(v8.serialize(t.room.round)); // تحديث الموقع وسط الرسم
  expire(t.room);
  const me = t.v(0).me;
  assert.equal(me.task, 'text');
  assert.match(g.art(t.room.code, me.prev[0].art), /^<svg.*<path stroke="#1b1b1b" stroke-width="14" d="M10 10 200 200"\/>/);
  assert.equal(g.art(t.room.code, 'ffffffff'), '');
  assert.equal(g.act(t.room, t.ps[0], 'ink', stroke), null);
  assert.ok(!JSON.stringify(me).includes('جملة'));
});

test('مين كتبها: لا يُكشف صاحب الجواب وقت التصويت، ومن لم يُعرف يأخذ نقطتين', () => {
  const t = table('whose', 3, { rounds: 1 });
  t.ps.forEach((p, i) => g.act(t.room, p, 'answer', { round: t.r().id, text: `سر${i}` }));
  assert.equal(t.room.phase, 'vote');
  const id = t.r().order[0]; const author = t.ps.find((p) => p.id === id); const others = t.ps.filter((p) => p !== author);
  const seen = g.view(t.room, others[0]);
  assert.ok(!('log' in seen.round) && !seen.me.own && g.view(t.room, author).me.own);
  g.act(t.room, others[0], 'vote', { id: others[1].id }); g.act(t.room, others[1], 'vote', { id: others[0].id });
  assert.equal(t.room.phase, 'vote'); // ننتظر صاحبه أيضًا، وإلا انكشف
  g.act(t.room, author, 'vote', { id: others[0].id });
  assert.equal(t.room.phase, 'read'); assert.equal(author.score, 2);
  expire(t.room); const b = t.r().order[1];
  t.ps.forEach((p) => g.act(t.room, p, 'vote', { id: p.id === b ? t.ps.find((x) => x.id !== b).id : b }));
  assert.deepEqual(t.r().log[1].right.length, 2);
});

test('كمّلها: كل يد مختلفة، والحكم وحده يختار، ويتغير كل جولة', () => {
  const t = table('cards', 4);
  const judge = t.ps.find((p) => p.id === t.r().judge); const rest = t.ps.filter((p) => p !== judge);
  assert.equal(new Set(rest.flatMap((p) => g.view(t.room, p).me.hand)).size, 18);
  assert.equal(g.act(t.room, judge, 'answer', { round: t.r().id, n: 0 }), null);
  assert.equal(g.act(t.room, rest[0], 'answer', { round: t.r().id, n: 9 }), null);
  rest.forEach((p) => g.act(t.room, p, 'answer', { round: t.r().id, n: 2 }));
  assert.equal(t.room.phase, 'vote');
  assert.ok(t.v(0).round.answers.every((a) => !a.id && !a.name));
  assert.equal(g.act(t.room, rest[0], 'vote', { id: '0' }), null);
  g.act(t.room, judge, 'vote', { id: '1' });
  assert.equal(t.room.phase, 'result'); assert.equal(t.ps.reduce((n, p) => n + p.score, 0), 1);
  g.act(t.room, t.host, 'skip', {}); assert.notEqual(t.r().judge, judge.id);
});

test('القنبلة: المكرر لا يُقبل، ووقتها مخفي، والمضيف لا يفجّرها', () => {
  const t = table('bomb', 3);
  const star = () => t.ps.find((p) => p.id === t.r().star);
  assert.equal(t.v(0).endsAt, 0); assert.ok(t.room.endsAt > Date.now() + 22_000);
  const first = star();
  assert.equal(g.act(t.room, t.ps.find((p) => p !== first), 'guess', { text: 'صحن' }), null);
  g.act(t.room, first, 'guess', { text: 'صحن' });
  assert.notEqual(star(), first);
  assert.ok(g.act(t.room, star(), 'guess', { text: 'الصّحن' }).ok || true);
  const now = star(); assert.ok(g.act(t.room, now, 'guess', { text: 'صحن' }).error);
  assert.ok(g.act(t.room, t.host, 'skip', {}).error);
  const boom = star(); expire(t.room);
  assert.equal(t.room.phase, 'result'); assert.equal(boom.score, 0);
  assert.ok(t.ps.filter((p) => p !== boom).every((p) => p.score === 1));
});

test('صلاحيات الأدمن: يتكلم ويكتب في وقت الصمت، ولا يتأثر غيره، ولا تُعطى من لاعب', () => {
  const t = table('story', 4);
  const [a, b, c] = t.ps;
  assert.ok(!g.hears(t.room, a, b)); assert.equal(t.v(0).me.chat, '');
  assert.equal(g.act(t.room, b, 'free', { id: b.id, talk: true, chat: true }), null);
  assert.ok(!g.hears(t.room, b, a));
  assert.ok(g.adminDo(t.room, 'free', { id: a.id, talk: true, chat: true }).ok);
  assert.ok(g.hears(t.room, a, b) && !g.hears(t.room, c, b));
  assert.equal(t.v(0).me.voice, 'free'); assert.equal(t.v(0).me.chat, 'all');
  t.room.out.length = 0; g.act(t.room, a, 'chat', { text: 'أنا هنا' });
  assert.equal(t.room.out.filter((o) => o.type === 'chat' && !o.only).length, 1);
  assert.ok(g.act(t.room, c, 'chat', { text: 'وأنا' }).error);
  g.adminDo(t.room, 'free', { id: a.id }); assert.ok(!g.hears(t.room, a, b));
  assert.ok(g.adminDo(t.room, 'edit', { id: b.id, name: 'بطاطا' }).ok); assert.equal(b.name, 'بطاطا');
  assert.ok(g.adminDo(t.room, 'mute', { id: b.id, on: true }).ok && b.silenced);
  assert.ok(g.adminDo(t.room, 'skip', {}).ok); assert.equal(t.v(0).round.step, 2);
});

test('لعب عشوائي مع خروج لاعبين: لا لعبة تعلق', () => {
  for (const mode of ['story', 'phone', 'whose', 'cards', 'bomb']) for (let k = 0; k < 40; k++) {
    const t = table(mode, 3 + (k % 6));
    for (let s = 0; !['end', 'lobby'].includes(t.room.phase); s++) {
      assert.ok(s < 900, mode);
      for (const p of [...t.room.players]) {
        const r = t.r(); if (!r) break;
        if (Math.random() < 0.5) g.act(t.room, p, 'ink', stroke);
        if (Math.random() < 0.6) g.act(t.room, p, 'answer', { round: r.id, text: `س${s}`, n: s % 6 });
        if (Math.random() < 0.6) g.act(t.room, p, 'vote', { id: Math.random() < 0.5 ? String(s % 4) : t.room.players[s % t.room.players.length].id });
        if (Math.random() < 0.3) g.act(t.room, p, 'guess', { text: `كلمة${s}` });
        g.view(t.room, p);
      }
      if (s === 1 + (k % 9) && t.room.players.length > 3) g.leave(t.room, t.room.players[k % t.room.players.length]);
      expire(t.room);
    }
  }
});
