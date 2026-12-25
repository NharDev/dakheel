'use strict';
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const g = require('../src/game');

const dev = () => crypto.randomBytes(16).toString('hex');
function table(n, opts = {}) {
  const { room, player } = g.createRoom({ name: 'ل0', device: dev(), mode: 'mafia' });
  const ps = [player];
  for (let i = 1; i < n; i++) ps.push(g.joinRoom({ code: room.code, name: `ل${i}`, device: dev() }).player);
  g.act(room, player, 'opts', opts);
  return { room, ps, host: player };
}
const expire = (room) => { room.endsAt = Date.now() - 1; g.tick(room); };
/** لعبة بأدوار نعرفها: roles بترتيب اللاعبين. */
function deal(roles, opts) {
  const t = table(roles.length, opts);
  assert.ok(g.act(t.room, t.host, 'start', {}).ok);
  t.ps.forEach((p, i) => t.room.round.roles.set(p.id, roles[i]));
  assert.equal(t.room.phase, 'roles');
  expire(t.room);
  assert.equal(t.room.phase, 'night');
  return t;
}
const R = { m: 'mafia', d: 'doctor', s: 'sniper', c: 'citizen' };
const pick = (t, i, j) => g.act(t.room, t.ps[i], 'pick', { id: j === '' ? '' : t.ps[j].id });
const vote = (t, i, j) => g.act(t.room, t.ps[i], 'vote', { id: j === 'skip' ? 'skip' : t.ps[j].id });
const toVote = (t) => { while (t.room.phase !== 'vote') expire(t.room); };
const alive = (t, i) => t.room.round.alive.has(t.ps[i].id);

test('توزيع الأدوار: العدد صحيح والحد الأدنى خمسة', () => {
  const few = table(4);
  assert.ok(g.act(few.room, few.host, 'start', {}).error);
  for (const [n, m] of [[5, 1], [6, 1], [7, 2], [10, 2], [11, 3], [12, 3]]) {
    const t = table(n);
    g.act(t.room, t.host, 'start', {});
    const r = [...t.room.round.roles.values()];
    assert.equal(r.length, n);
    assert.equal(r.filter((x) => x === 'mafia').length, m, `n=${n}`);
    assert.equal(r.filter((x) => x === 'doctor').length, 1);
    assert.equal(r.filter((x) => x === 'sniper').length, 1);
  }
  assert.equal(g.mafiaCount(5, 3), 1); // المضيف لا يقدر يكسر التوازن
});

test('لا يتسرب دور أحد: كل واحد يرى نفسه، والمافيا ترى بعضها', () => {
  const t = deal([R.m, R.m, R.d, R.s, R.c, R.c, R.c]);
  const seen = (i) => g.view(t.room, t.ps[i]).players.map((p) => p.role);
  assert.deepEqual(seen(0), ['mafia', 'mafia', '', '', '', '', '']);
  assert.deepEqual(seen(4), ['', '', '', '', 'citizen', '', '']);
  pick(t, 0, 4); pick(t, 2, 5);
  const v = JSON.stringify(g.view(t.room, t.ps[5]));
  assert.ok(!/"role":"(mafia|doctor|sniper)"/.test(v) && g.view(t.room, t.ps[5]).round.picks.length === 0);
  assert.ok(g.view(t.room, t.ps[5]).players.every((p) => !p.done));
  assert.equal(g.view(t.room, t.ps[1]).round.picks.length, 1);
});

test('الليل: القتل والإنقاذ، والطبيب لا يحمي نفس الشخص ليلتين', () => {
  const t = deal([R.m, R.d, R.s, R.c, R.c, R.c]);
  assert.ok(pick(t, 0, 0).error);
  assert.equal(pick(t, 3, 0), null);
  assert.equal(pick(t, 2, 0), null); // القناص ينتظر الليلة الثانية
  pick(t, 0, 3); pick(t, 1, 3);
  expire(t.room);
  assert.equal(t.room.phase, 'morning');
  assert.ok(alive(t, 3) && t.room.round.news.saved);
  toVote(t); t.ps.forEach((p, i) => vote(t, i, 'skip'));
  assert.equal(t.room.phase, 'out');
  expire(t.room);
  assert.equal(t.room.phase, 'night');
  assert.ok(pick(t, 1, 3).error);
  pick(t, 0, 3); pick(t, 1, 1); pick(t, 2, 4);
  expire(t.room);
  assert.ok(!alive(t, 3) && !alive(t, 4));
  assert.equal(g.view(t.room, t.ps[2]).me.bullet, false);
});

test('القناص يقتل المافيا الأخيرة: يفوز المواطنون', () => {
  const t = deal([R.m, R.d, R.s, R.c, R.c]);
  expire(t.room); toVote(t); expire(t.room); expire(t.room);
  assert.equal(t.room.phase, 'night');
  pick(t, 2, 0);
  expire(t.room); expire(t.room);
  assert.equal(t.room.phase, 'end');
  assert.equal(t.room.round.win, 'town');
  assert.deepEqual(t.ps.map((p) => p.score), [0, 1, 1, 1, 1]);
});

test('التصويت: التعادل لا يُخرج أحدًا، والأكثر يقول كلمته ثم يخرج', () => {
  const t = deal([R.m, R.d, R.s, R.c, R.c]);
  expire(t.room); toVote(t);
  vote(t, 0, 3); vote(t, 1, 3); vote(t, 2, 0); vote(t, 3, 0); vote(t, 4, 'skip');
  assert.equal(t.room.phase, 'out');
  assert.equal(t.room.round.alive.size, 5);
  expire(t.room); expire(t.room); toVote(t);
  [1, 2, 3, 4].forEach((i) => vote(t, i, 0)); vote(t, 0, 1);
  assert.equal(t.room.phase, 'last');
  assert.ok(g.hears(t.room, t.ps[0], t.ps[1]) && !g.hears(t.room, t.ps[1], t.ps[0]));
  g.act(t.room, t.ps[0], 'pass', {});
  assert.equal(t.room.phase, 'out');
  assert.equal(g.view(t.room, t.ps[4]).round.out.role, 'mafia');
  expire(t.room);
  assert.equal(t.room.round.win, 'town');
});

test('المافيا تفوز حين تساوي الباقين', () => {
  const t = deal([R.m, R.c, R.c, R.c, R.c], { doctor: false, sniper: false });
  pick(t, 0, 1); expire(t.room); toVote(t);
  [0, 2, 3].forEach((i) => vote(t, i, 4)); vote(t, 4, 0);
  expire(t.room); expire(t.room);
  assert.equal(t.room.phase, 'night');
  pick(t, 0, 2); expire(t.room); expire(t.room);
  assert.equal(t.room.phase, 'end');
  assert.equal(t.room.round.win, 'mafia');
  assert.ok(g.view(t.room, t.ps[3]).players.every((p) => p.role));
});

test('الكلام: ليلًا المافيا وحدها، والأموات مع بعض، والدور لصاحبه', () => {
  const t = deal([R.m, R.m, R.d, R.s, R.c, R.c, R.c], { turn: 15 });
  const h = (a, b) => g.hears(t.room, t.ps[a], t.ps[b]);
  assert.ok(h(0, 1) && !h(0, 4) && !h(4, 0) && !h(4, 5));
  assert.deepEqual(g.view(t.room, t.ps[0]).me.to, [t.ps[1].id]);
  assert.ok(!g.view(t.room, t.ps[4]).players[0].speak);
  assert.ok(g.act(t.room, t.ps[4], 'chat', { text: 'مين المافيا' }).error);
  t.room.out = [];
  g.act(t.room, t.ps[0], 'chat', { text: 'نقتل الرابع' });
  const m = t.room.out.find((o) => o.type === 'chat');
  assert.deepEqual(t.ps.map((p) => m.only(p)), [true, true, false, false, false, false, false]);
  t.room.out = [];
  g.act(t.room, t.ps[4], 'react', { n: 1 });
  assert.equal(t.room.out.length, 0); // المواطن لا يرسل شيئًا ليلًا
  g.act(t.room, t.ps[0], 'react', { n: 1 });
  assert.deepEqual(t.ps.map((p) => t.room.out[0].only(p)), [true, true, false, false, false, false, false]);
  pick(t, 0, 4); pick(t, 1, 4); expire(t.room);
  assert.ok(!h(4, 0) && h(0, 0) === false); // الصباح إعلان، والميت لا يسمعه حي
  assert.ok(g.history(t.room, t.ps[4]).chat.some((x) => x.ch === 'mafia'));
  expire(t.room);
  assert.equal(t.room.phase, 'turns');
  const now = t.ps.findIndex((p) => p.id === t.room.turn.list[t.room.turn.i]);
  t.ps.forEach((p, i) => { if (i !== 4) assert.equal(h(i, i), i === now); });
  assert.ok(h(now, 4) && !h(4, now) && h(4, 4));
  g.act(t.room, t.ps[now], 'pass', {});
  assert.ok(!h(now, 0));
  while (t.room.phase === 'turns') expire(t.room);
  assert.equal(t.room.phase, 'talk');
  assert.ok(h(0, 5) && h(5, 0) && !h(4, 5) && h(5, 4));
  expire(t.room);
  assert.ok(!h(0, 5)); // صمت وقت التصويت
});

test('من يخرج أو يطول غيابه لا يعلّق اللعبة، ومن يدخل متأخرًا يتفرج بلا أدوار', () => {
  const t = deal([R.m, R.d, R.s, R.c, R.c, R.c]);
  const late = g.joinRoom({ code: t.room.code, name: 'متأخر', device: dev() }).player;
  assert.ok(g.view(t.room, late).players.every((p) => !p.role));
  assert.ok(!g.hears(t.room, t.ps[0], late) && !g.hears(t.room, late, t.ps[0]));
  g.disconnect(t.room, t.ps[3]);
  t.ps[3].goneAt -= 100_000; t.ps[3].gone = true;
  g.tick(t.room);
  assert.ok(!alive(t, 3));
  g.leave(t.room, t.ps[0]);
  assert.equal(t.room.phase, 'end');
  assert.equal(t.room.round.win, 'town');
  g.act(t.room, t.ps[1], 'start', {});
  assert.equal(t.room.phase, 'roles');
  assert.ok(t.room.round.ids.includes(late.id));
});

test('تبديل اللعبة قبل البداية فقط، وكل لعبة تحفظ إعداداتها', () => {
  const t = table(5, { talk: 300 });
  g.act(t.room, t.host, 'mode', { mode: 'odd' });
  assert.equal(t.room.opts.talk, 120);
  g.act(t.room, t.host, 'mode', { mode: 'mafia' });
  assert.equal(t.room.opts.talk, 300);
  g.act(t.room, t.host, 'start', {});
  assert.ok(g.act(t.room, t.host, 'mode', { mode: 'odd' }).error);
});

test('لعب عشوائي كثير: كل لعبة تنتهي ولا يعلق شيء', () => {
  for (let k = 0; k < 300; k++) {
    const t = table(5 + (k % 8), { turn: k % 2 ? 15 : 0 });
    g.act(t.room, t.host, 'start', {});
    let steps = 0;
    while (t.room.phase !== 'end') {
      assert.ok(++steps < 600, 'عالقة');
      const all = t.room.round.ids;
      for (const p of t.room.players) {
        const id = Math.random() < 0.1 ? 'skip' : all[Math.floor(Math.random() * all.length)];
        g.act(t.room, p, 'pick', { id });
        if (Math.random() < 0.8) g.act(t.room, p, 'vote', { id });
      }
      if (t.room.phase !== 'end') expire(t.room);
    }
    assert.ok(['town', 'mafia'].includes(t.room.round.win));
  }
});
