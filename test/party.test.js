'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const g = require('../src/game');
const { plain } = require('../src/party');
const packs = require('../src/packs');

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

test('المحتوى: لا تكرار، والممنوعات لا تحوي الكلمة نفسها', () => {
  for (const l of [packs.QUIPS, packs.WHOS, packs.TABOO.map((t) => plain(t[0]))]) assert.equal(new Set(l).size, l.length);
  for (const [w, ban] of packs.TABOO) { assert.equal(new Set(ban).size, 4); assert.ok(!ban.map(plain).includes(plain(w)), w); }
  for (const l of Object.values(packs.SPY)) assert.equal(new Set(l).size, 12);
  assert.equal(plain('الثّلاجة'), plain('ثلاجه'));
});

test('أضحك جواب: بلا أسماء وقت التصويت، ولا أحد يصوّت لنفسه', () => {
  const t = table('quip');
  t.ps.forEach((p, i) => g.act(t.room, p, 'answer', { round: t.r().id, text: `نكتة${i}` }));
  assert.equal(t.room.phase, 'vote');
  const seen = t.v(0).round;
  assert.ok(seen.answers.length === 4 && seen.answers.every((a) => !a.id && !a.name));
  const at = (i) => String(t.r().order.indexOf(t.ps[i].id));
  assert.equal(g.act(t.room, t.ps[0], 'vote', { id: at(0) }), null);
  assert.equal(g.act(t.room, t.ps[0], 'vote', { id: '99' }), null);
  [1, 0, 0, 0].forEach((to, i) => g.act(t.room, t.ps[i], 'vote', { id: at(to) }));
  assert.equal(t.room.phase, 'result');
  assert.deepEqual(t.ps.map((p) => p.score), [3, 1, 0, 0]);
  assert.equal(t.v(2).round.answers[0].name, 'ل0');
});

test('مين فينا: من صوّت مع الأغلبية يأخذ نقطة، والأصوات سرية', () => {
  const t = table('who');
  assert.equal(t.room.phase, 'vote');
  [2, 2, 2, 0].forEach((to, i) => g.act(t.room, t.ps[i], 'vote', { id: t.ps[to].id }));
  assert.deepEqual(t.ps.map((p) => p.score), [1, 1, 1, 0]);
  const v = t.v(0).round;
  assert.ok(v.tally[0].n === 3 && v.votes.length === 0);
});

test('لا تقولها: الكلمة للمتكلم والحكم فقط، والتخمين يُقارن بلا همزات', () => {
  const t = table('taboo');
  const idx = (id) => t.ps.findIndex((p) => p.id === id);
  const star = t.ps[idx(t.r().star)], judge = t.ps[idx(t.r().judge)];
  const rest = t.ps.filter((p) => p !== star && p !== judge);
  t.r().card = ['أسد', ['a', 'b', 'c', 'd']];
  assert.equal(g.view(t.room, star).me.word, 'أسد');
  assert.equal(g.view(t.room, judge).me.word, 'أسد');
  assert.ok(rest.every((p) => !JSON.stringify(g.view(t.room, p)).includes('أسد')));
  assert.ok(g.hears(t.room, star, rest[0]) && !g.hears(t.room, rest[0], star));
  assert.equal(g.act(t.room, judge, 'guess', { text: 'اسد' }), null);
  g.act(t.room, rest[0], 'guess', { text: 'قرد' });
  g.act(t.room, rest[0], 'guess', { text: 'الاسد' });
  assert.ok(star.score === 1 && rest[0].score === 1);
  g.act(t.room, judge, 'burn', {}); g.act(t.room, star, 'pass', {});
  assert.deepEqual(t.r().done.map((d) => d.how), ['hit', 'burn', 'skip']);
  let turns = 1;
  while (t.room.phase !== 'end') { expire(t.room); if (t.room.phase === 'act') turns++; }
  assert.equal(turns, 4); // كل واحد شرح مرة
});

test('الجاسوس: لا يعرف الكلمة، وإن انكشف له فرصة', () => {
  const t = table('spy');
  const spy = t.ps.find((p) => p.id === t.r().spy);
  const { word } = t.r();
  assert.ok(!JSON.stringify(g.view(t.room, spy)).includes(word));
  assert.ok(t.ps.filter((p) => p !== spy).every((p) => g.view(t.room, p).me.word === word && !g.view(t.room, p).round.spy));
  expire(t.room);
  assert.equal(t.room.phase, 'turns');
  while (t.room.phase !== 'vote') expire(t.room);
  t.ps.forEach((p) => g.act(t.room, p, 'vote', { id: p === spy ? t.ps.find((x) => x !== spy).id : spy.id }));
  assert.equal(t.room.phase, 'guess');
  g.act(t.room, spy, 'guess', { text: word });
  assert.equal(t.room.phase, 'result');
  assert.ok(t.ps.every((p) => p.score === 1));
});

test('تبديل اللعبة بنفس الفريق من شاشة النهاية، والكؤوس تبقى', () => {
  const t = table('who', 4, { rounds: 5 });
  while (t.room.phase !== 'end') { t.ps.forEach((p) => g.act(t.room, p, 'vote', { id: t.ps[0].id })); if (t.room.phase === 'result') expire(t.room); }
  assert.ok(t.ps.every((p) => p.wins === 1 && p.score === 5));
  g.act(t.room, t.ps[1], 'wish', { mode: 'quip' });
  assert.equal(t.v(0).wish[0].mode, 'quip');
  assert.ok(g.act(t.room, t.ps[1], 'next', { mode: 'quip' }).error); // للمضيف فقط
  assert.ok(g.act(t.room, t.host, 'next', { mode: 'mafia' }).error); // العدد لا يكفي
  assert.equal(t.room.phase, 'end');
  assert.ok(g.act(t.room, t.host, 'next', { mode: 'quip' }).ok);
  assert.ok(t.room.phase === 'write' && t.room.no === 1 && t.ps.every((p) => p.score === 0 && p.wins === 1));
});

test('لعب عشوائي مع خروج لاعبين: كل الألعاب تنتهي ولا تعلق', () => {
  for (const mode of ['odd', 'quip', 'who', 'taboo', 'spy']) for (let k = 0; k < 60; k++) {
    const t = table(mode, 3 + (k % 6));
    let steps = 0;
    while (!['end', 'lobby'].includes(t.room.phase)) {
      assert.ok(++steps < 900, `${mode} عالقة في ${t.room.phase}`);
      for (const p of [...t.room.players]) {
        const other = t.room.players[Math.floor(Math.random() * t.room.players.length)];
        g.view(t.room, p);
        const { round } = t.room;
        if (round) for (const [type, d] of [['answer', { round: round.id, text: '5', id: other.id }], ['vote', { id: mode === 'quip' ? String(Math.floor(Math.random() * 6)) : other.id }], ['guess', { text: 'قطة' }], ['pass', {}], ['ready', { on: true }]]) if (Math.random() < 0.4) g.act(t.room, p, type, d);
      }
      if (Math.random() < 0.01 && t.room.players.length > 1) g.leave(t.room, t.room.players[t.room.players.length - 1]);
      if (!['end', 'lobby'].includes(t.room.phase)) expire(t.room);
    }
  }
});
