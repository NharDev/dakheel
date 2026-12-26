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

test('المحتوى الجديد: لا تكرار، وكل معلومة فيها فراغ', () => {
  for (const l of [packs.DRAW.map(plain), packs.FIBS.map((f) => f[0]), packs.RATHER.map((x) => x.join())]) assert.equal(new Set(l).size, l.length);
  assert.ok(packs.FIBS.every((f) => f[0].includes('___') && f[1]));
});

test('ارسم وخمّن: الكلمة للرسام وحده، والأسرع يأخذ أكثر، وتنتهي حين يعرف الكل', () => {
  const t = table('draw');
  const star = t.ps.find((p) => p.id === t.r().star);
  const rest = t.ps.filter((p) => p !== star);
  const { word } = t.r();
  assert.equal(g.view(t.room, star).me.word, word);
  assert.ok(rest.every((p) => !g.view(t.room, p).me.word && !JSON.stringify(g.view(t.room, p).round).includes(word)));
  assert.ok(!g.hears(t.room, star, rest[0]) && g.hears(t.room, rest[0], rest[1]));
  t.room.out = [];
  const line = { k: 's', n: 1, c: 0, w: 8, p: [10, 10, 50, 60] };
  g.act(t.room, rest[0], 'ink', line); assert.equal(t.room.out.length, 0);
  g.act(t.room, star, 'ink', { ...line, p: [1, 'x'] }); g.act(t.room, star, 'ink', { ...line, c: 99 }); assert.equal(t.room.out.length, 0);
  g.act(t.room, star, 'ink', line);
  assert.ok(t.room.out.length === 1 && !t.room.out[0].only(star) && t.room.out[0].only(rest[0]));
  g.act(t.room, rest[0], 'inkall', {}); assert.equal(t.room.out[1].payload.ink.length, 1);
  g.act(t.room, star, 'ink', { k: 'u' }); assert.equal(t.r().ink.length, 0);
  assert.equal(g.act(t.room, star, 'guess', { text: word }), null);
  g.act(t.room, rest[0], 'guess', { text: 'غلط' });
  rest.forEach((p) => g.act(t.room, p, 'guess', { text: word }));
  assert.equal(t.room.phase, 'result');
  assert.deepEqual([star, ...rest].map((p) => p.score), [3, 3, 2, 1]);
  assert.ok(t.r().feed.every((f) => f.text !== word));
});

test('فشّرها: الجواب الصحيح لا يُقبل ككذبة، وكل من ينخدع نقطة لصاحبها', () => {
  const t = table('fib');
  const { truth, id } = t.r();
  assert.ok(g.act(t.room, t.ps[0], 'answer', { round: id, text: truth }).error);
  ['كذبة', 'كذبه', 'ثانية', 'ثالثة'].forEach((text, i) => g.act(t.room, t.ps[i], 'answer', { round: id, text }));
  assert.equal(t.room.phase, 'vote');
  assert.ok(t.r().list.length === 4 && !JSON.stringify(t.v(0).round).includes('truth')); // الكذبتان المتطابقتان خيار واحد
  const at = (f) => String(t.r().list.findIndex(f));
  const lie = at((x) => x.by.includes(t.ps[0].id));
  assert.equal(g.act(t.room, t.ps[1], 'vote', { id: lie }), null);
  g.act(t.room, t.ps[0], 'vote', { id: at((x) => x.truth) }); g.act(t.room, t.ps[1], 'vote', { id: at((x) => x.truth) });
  g.act(t.room, t.ps[2], 'vote', { id: lie }); g.act(t.room, t.ps[3], 'vote', { id: lie });
  assert.deepEqual(t.ps.map((p) => p.score), [4, 4, 0, 0]);
});

test('إنسان حيوان جماد: الحرف والتكرار والاعتراض', () => {
  const t = table('stop');
  t.r().letter = 'ب'; t.room.endsAt = Date.now() + 60_000;
  const send = (i, list, done = true) => g.act(t.room, t.ps[i], 'answer', { round: t.r().id, list, done });
  send(0, ['باسم', 'البطة', 'بصل', 'باب', 'بلجيكا', 'بيتزا']);
  assert.ok(t.room.endsAt - Date.now() < 13_000 && t.r().first === t.ps[0].id);
  send(1, ['بلال', 'بطة', 'تفاح', '', 'بولندا', 'بخخخ']);
  send(2, [], false); send(3, ['بدر', '', '', '', '', ''], false);
  assert.equal(t.room.phase, 'vote');
  const key = `5:${t.ps[1].id}`;
  assert.equal(g.act(t.room, t.ps[1], 'vote', { id: key }), null);
  [0, 2].forEach((i) => g.act(t.room, t.ps[i], 'vote', { id: key }));
  assert.equal(t.v(0).me.no[0], key);
  t.ps.forEach((p) => g.act(t.room, p, 'vote', { id: 'ok' }));
  assert.equal(t.room.phase, 'result');
  assert.deepEqual(t.ps.map((p) => p.score), [11, 5, 0, 2]);
});

test('لو خيّروك: الأغلبية تأخذ نقطة، والتعادل بلا نقاط', () => {
  const t = table('rather', 3);
  assert.equal(g.act(t.room, t.ps[0], 'vote', { id: t.ps[1].id }), null);
  ['a', 'a', 'b'].forEach((id, i) => g.act(t.room, t.ps[i], 'vote', { id }));
  assert.deepEqual(t.ps.map((p) => p.score), [1, 1, 0]);
  assert.deepEqual(t.v(0).round.sides.map((s) => s.n), [2, 1]);
});

test('لعب عشوائي للألعاب الجديدة: كلها تصل إلى النهاية', () => {
  for (const mode of ['draw', 'fib', 'stop', 'rather']) for (let k = 0; k < 40; k++) {
    const t = table(mode, 3 + (k % 5));
    for (let s = 0; !['end', 'lobby'].includes(t.room.phase); s++) {
      assert.ok(s < 300, mode);
      const r = t.r();
      for (const p of [...t.room.players]) {
        if (!t.r()) break;
        if (Math.random() < 0.5) g.act(t.room, p, 'answer', { round: r.id, text: 'س' + s, list: ['ا', 'ب'], done: true });
        if (Math.random() < 0.7) g.act(t.room, p, 'vote', { id: ['a', 'b', '0', '1', 'ok'][Math.floor(Math.random() * 5)] });
        if (Math.random() < 0.2) g.act(t.room, p, 'guess', { text: r.word || 'x' });
        g.view(t.room, p);
      }
      if (k % 7 === 0 && s === 2 && t.room.players.length > 4) g.leave(t.room, t.room.players[1]);
      expire(t.room);
    }
  }
});

test('الدردشة: رابط giphy فقط يصير صورة، والساوند بورد له مهلة وصلاحية', () => {
  const t = table('rather', 3);
  const gifOf = (d) => { t.room.out = []; g.act(t.room, t.ps[0], 'chat', d); return (t.room.out[0] || { payload: {} }).payload; };
  assert.equal(gifOf({ text: 'https://giphy.com/gifs/cat-funny-JIX9t2j0ZTN9S' }).gif, 'JIX9t2j0ZTN9S');
  assert.equal(gifOf({ text: 'https://media.giphy.com/media/JIX9t2j0ZTN9S/giphy.gif' }).gif, 'JIX9t2j0ZTN9S');
  assert.equal(gifOf({ gif: 'JIX9t2j0ZTN9S' }).gif, 'JIX9t2j0ZTN9S');
  for (const text of ['https://evil.com/gifs/JIX9t2j0ZTN9S', 'https://evilgiphy.com/media/JIX9t2j0ZTN9S/x.gif', 'مرحبا']) assert.equal(gifOf({ text }).gif, undefined, text);
  assert.equal(gifOf({ gif: '"><img src=x>' }).gif, undefined);
  t.room.out = [];
  const snd = (i, d) => g.act(t.room, t.ps[i], 'sound', d);
  snd(0, { n: 3 }); snd(0, { n: 3 }); snd(1, { n: 99 }); snd(1, { n: 1 });
  assert.equal(t.room.out.length, 1);
  t.room.soundAt = 0; snd(1, { own: 'data:text/html;base64,AAAA' }); assert.equal(t.room.out.length, 1);
  snd(1, { own: 'data:audio/mpeg;base64,AAAA', label: 'صوتي' }); assert.equal(t.room.out.length, 2);
  g.act(t.room, t.host, 'guard', { board: false });
  t.room.soundAt = 0; assert.ok(snd(2, { n: 1 }).error);
});
