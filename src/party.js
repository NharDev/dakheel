'use strict';
/**
 * الألعاب الخفيفة: أضحك جواب (quip)، مين فينا (who)، لا تقولها (taboo)، الجاسوس (spy)،
 * ارسم وخمّن (draw)، فشّرها (fib)، إنسان حيوان جماد (stop)، لو خيّروك (rather).
 * كل واحدة تستعمل المراحل نفسها، وما يخفى عن لاعب لا يخرج إلا من view و mine.
 */
const crypto = require('crypto');
const makeMore = require('./more');
const makeDub = require('./dub');
const { QUIPS, WHOS, TABOO, SPY, DRAW, FIBS, STOP, RATHER } = require('./packs');

const KINDS = ['quip', 'who', 'taboo', 'spy', 'draw', 'fib', 'stop', 'rather', ...makeMore.KINDS, 'dub'];
const QUEUED = ['taboo', 'draw']; // كل دور فيها للاعب واحد، والأدوار في طابور
const HURRY_MS = 12_000;
const INK_MAX = 60_000;
const MIN = 3;
const RESULT_MS = 16_000;
const CARD_MS = 9000;
const ROLES_MS = 7000;
const GUESS_MS = 20_000;

const uid = () => crypto.randomBytes(4).toString('hex');
const any = (a) => a[crypto.randomInt(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** للمقارنة فقط: بلا تشكيل ولا «ال» ولا فروق الهمزات والتاء المربوطة. */
const plain = (t) => String(t).replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').replace(/ى/g, 'ي').replace(/ة/g, 'ه').replace(/[^\p{L}\p{N} ]/gu, '').trim().split(/\s+/).map((w) => (w.length > 4 ? w.replace(/^ال/, '') : w)).join('');

/** أول حرف من الكلمة بعد حذف «ال». */
const starts = (text, letter) => String(text).replace(/[\u064b-\u0652\u0640]/g, '').replace(/[أإآ]/g, 'ا').trim().replace(/^ال(?=\S{2})/, '').startsWith(letter);

module.exports = ({ emit, byId, present, setPhase, log, startTurns, err, OK, fx }) => {
  const is = (room) => KINDS.includes(room.mode);
  const onOf = (room) => room.round.ids.map((id) => byId(room, id)).filter((p) => p && present(p));
  function draw(room, list) {
    const key = (i) => `${room.mode}:${i}`;
    let left = list.map((_, i) => i).filter((i) => !room.used.includes(key(i)));
    if (!left.length) { room.used = room.used.filter((k) => !String(k).startsWith(`${room.mode}:`)); left = list.map((_, i) => i); }
    const i = any(left);
    room.used.push(key(i));
    return list[i];
  }
  const tally = (r) => { const n = new Map(); for (const v of r.votes.values()) n.set(v, (n.get(v) || 0) + 1); return n; };
  function give(room, id, n) { const p = byId(room, id); if (p) { p.score += n; room.round.points[id] = (room.round.points[id] || 0) + n; } }

  const more = makeMore({ MIN, RESULT_MS, plain, byId, present, setPhase, err, OK, fx, give, draw, any, shuffle, uid, cancel, onOf, tally });

  const dub = makeDub({ MIN, byId, setPhase, err, OK, fx, give, any, uid, cancel, onOf, tally, shuffle });

  function start(room, list) {
    room.queue = [];
    room.starred = [];
    for (let i = 0; QUEUED.includes(room.mode) && i < room.opts.rounds; i++) room.queue.push(...shuffle(list.map((p) => p.id)));
    room.total = QUEUED.includes(room.mode) ? room.queue.length : room.opts.rounds;
    return begin(room);
  }
  function begin(room, again) {
    const list = room.players.filter(present);
    if (list.length < MIN) {
      room.round = null;
      setPhase(room, 'lobby');
      log(room, `توقفت اللعبة، نحتاج ${MIN} لاعبين على الأقل.`);
      return OK;
    }
    const ids = list.map((p) => p.id);
    let star = '';
    if (QUEUED.includes(room.mode)) {
      while (room.queue.length && !ids.includes(star)) star = room.queue.shift();
      if (!ids.includes(star)) return setPhase(room, 'end');
      room.starred = [...(room.starred || []), star];
    }
    if (!again) room.no += 1;
    const r = room.round = { id: uid(), kind: room.mode, ids, names: new Map(list.map((p) => [p.id, p.name])), answers: new Map(), votes: new Map(), ready: new Set(), order: [], points: {}, void: '' };
    if (more.is(room.mode)) more.begin(room, r);
    else if (room.mode === 'dub') dub.begin(room, r);
    else if (room.mode === 'quip') {
      r.prompt = draw(room, QUIPS).replace('{p}', any(list).name);
      setPhase(room, 'write', room.opts.write * 1000);
    } else if (room.mode === 'who') {
      r.prompt = draw(room, WHOS);
      setPhase(room, 'vote', room.opts.vote * 1000);
    } else if (room.mode === 'spy') {
      r.cat = any(Object.keys(SPY));
      const words = shuffle([...SPY[r.cat]]);
      const fresh = words.find((w) => !room.used.includes(`spy:${w}`)) || words[0];
      room.used.push(`spy:${fresh}`);
      r.word = fresh;
      r.options = shuffle([fresh, ...words.filter((w) => w !== fresh).slice(0, 7)]);
      r.spy = any(ids);
      setPhase(room, 'roles', ROLES_MS);
    } else if (room.mode === 'rather') {
      r.pair = draw(room, RATHER);
      setPhase(room, 'vote', room.opts.vote * 1000);
    } else if (room.mode === 'fib') {
      [r.prompt, r.truth] = draw(room, FIBS);
      r.list = [];
      setPhase(room, 'write', room.opts.write * 1000);
    } else if (room.mode === 'stop') {
      Object.assign(r, { letter: draw(room, STOP.letters), cats: STOP.cats, first: '', bad: new Map() });
      setPhase(room, 'write', room.opts.write * 1000);
    } else if (room.mode === 'draw') {
      Object.assign(r, { star, word: draw(room, DRAW), got: [], feed: [], ink: [], size: 0 });
      setPhase(room, 'act', room.opts.act * 1000);
    } else {
      Object.assign(r, { star, judge: ids[(ids.indexOf(star) + 1) % ids.length], card: draw(room, TABOO), done: [], feed: [] });
      setPhase(room, 'act', room.opts.act * 1000);
    }
    return OK;
  }
  /** لاعب رجع أو دخل وسط الجولة. ما يعتمد على توزيع سابق (دور الجاسوس، ترتيب الدفاتر) له شرطه. */
  function enlist(room, p) {
    const r = room.round;
    if (QUEUED.includes(r.kind) && !r.ids.includes(p.id) && !room.queue.includes(p.id) && !(room.starred || []).includes(p.id)) { room.queue.push(p.id); room.total += 1; }
    if (r.kind === 'dub') return dub.enlist(room, p);
    if (r.ids.includes(p.id)) return undefined;
    const { phase } = room;
    if (more.is(r.kind)) { if (!more.enlist(room, p)) return undefined; } else {
      const open = { quip: 'write', fib: 'write', stop: 'write', who: 'vote', rather: 'vote', spy: 'roles', draw: 'act', taboo: 'act' };
      if (open[r.kind] !== phase) return undefined;
    }
    r.ids.push(p.id);
    r.names.set(p.id, p.name);
    return undefined;
  }
  function cancel(room, why) {
    room.round.void = why;
    room.voids += 1;
    room.turn = null;
    setPhase(room, 'result', 6000);
  }
  function next(room) {
    if (room.round && room.round.void) {
      if (room.voids < 3) return begin(room, true);
      room.round = null;
      log(room, 'أُلغيت ثلاث جولات وراء بعض، فتوقفت اللعبة.');
      return setPhase(room, 'lobby');
    }
    if (QUEUED.includes(room.mode) ? !room.queue.length : room.no >= room.opts.rounds) return setPhase(room, 'end');
    return begin(room);
  }

  function count(room) {
    const r = room.round;
    const n = tally(r);
    const max = Math.max(0, ...n.values());
    if (r.kind === 'quip') r.order.forEach((id, i) => { if (n.get(String(i))) give(room, id, n.get(String(i))); });
    if (r.kind === 'who' && max > 1) for (const [by, to] of r.votes) if (n.get(to) === max) give(room, by, 1);
    if (r.kind === 'rather' && n.get('a') !== n.get('b')) for (const [by, to] of r.votes) if (n.get(to) === max) give(room, by, 1);
    if (r.kind === 'fib') {
      for (const [by, to] of r.votes) {
        const x = r.list[to];
        if (x.truth) give(room, by, 2); else for (const id of x.by) give(room, id, 1);
      }
    }
    if (r.kind === 'stop') for (const row of sheet(room)) for (const x of row) if (x.pts) give(room, x.id, x.pts);
    if (r.kind === 'spy') {
      r.caught = n.get(r.spy) === max && max > 0 && [...n.values()].filter((v) => v === max).length === 1;
      for (const [by, to] of r.votes) if (to === r.spy) give(room, by, 1);
      const p = byId(room, r.spy);
      if (!r.caught) give(room, r.spy, 2);
      else if (p && present(p)) return setPhase(room, 'guess', GUESS_MS);
    }
    return setPhase(room, 'result', RESULT_MS);
  }
  /** جدول الأجوبة: كلمة صحيحة لوحدها نقطتان، ومكررة نقطة. وتسقط الكلمة إن اعترض عليها أكثر من نصف الباقين. */
  function sheet(room) {
    const r = room.round;
    const half = (r.ids.length - 1) / 2;
    return r.cats.map((_, c) => {
      const row = [...r.answers].map(([id, list]) => { const text = list[c] || ''; const no = (r.bad.get(`${c}:${id}`) || new Set()).size; return { id, name: r.names.get(id), text, no, ok: !!text && starts(text, r.letter) && no <= half }; });
      for (const x of row) x.pts = !x.ok ? 0 : row.some((y) => y !== x && y.ok && plain(y.text) === plain(x.text)) ? 1 : 2;
      return row;
    });
  }
  function settle(room, force) {
    const r = room.round;
    if (!r) return false;
    if (more.is(r.kind)) return more.settle(room, force);
    if (r.kind === 'dub') return dub.settle(room, force);
    const on = onOf(room);
    const { phase } = room;
    if (phase === 'roles') { if (force) startTurns(room, shuffle([...r.ids])); return !!force; }
    if (phase === 'write') {
      if (!force && on.some((p) => !r.answers.has(p.id))) return false;
      if (r.answers.size < (r.kind === 'quip' ? 2 : 1)) { cancel(room, 'ما وصلت أجوبة كافية، نجرّب غيره.'); return true; }
      room.voids = 0;
      r.order = shuffle([...r.answers.keys()]);
      if (r.kind === 'fib') {
        const lies = new Map(); // كذبتان متطابقتان خيار واحد لصاحبيهما
        for (const [id, text] of r.answers) { const k = plain(text); if (!lies.has(k)) lies.set(k, { text, by: [] }); lies.get(k).by.push(id); }
        r.list = shuffle([{ text: r.truth, truth: true, by: [] }, ...lies.values()]);
      }
      setPhase(room, 'vote', room.opts.vote * 1000);
      return true;
    }
    if (phase === 'talk') {
      if (!force && !(on.length && on.filter((p) => r.ready.has(p.id)).length > on.length / 2)) return false;
      setPhase(room, 'vote', room.opts.vote * 1000);
      return true;
    }
    if (phase === 'vote') {
      if (!force && on.some((p) => !r.votes.has(p.id))) return false;
      if (!r.votes.size) { cancel(room, 'ولا واحد صوّت، نجرّب غيره.'); return true; }
      room.voids = 0;
      count(room);
      return true;
    }
    if (phase === 'act') {
      const busy = r.kind === 'draw' && on.filter((p) => p.id !== r.star).every((p) => r.got.includes(p.id)) ? false : on.some((p) => p.id === r.star);
      if (!force && busy) return false;
      setPhase(room, 'result', CARD_MS);
      return true;
    }
    if (phase === 'guess') {
      if (!force && on.some((p) => p.id === r.spy)) return false;
      setPhase(room, 'result', RESULT_MS);
      return true;
    }
    return false;
  }

  function vote(room, p, d) {
    const r = room.round;
    if (room.phase !== 'vote' || !r.ids.includes(p.id) || typeof d.id !== 'string') return null;
    if (more.is(r.kind)) return more.vote(room, p, d);
    if (r.kind === 'dub') return dub.vote(room, p, d);
    if (r.kind === 'quip') { const id = r.order[d.id]; if (!/^\d+$/.test(d.id) || !id || id === p.id) return null; }
    else if (r.kind === 'rather') { if (!['a', 'b'].includes(d.id)) return null; }
    else if (r.kind === 'fib') { if (!/^\d+$/.test(d.id) || !r.list[d.id] || r.list[d.id].by.includes(p.id)) return null; }
    else if (r.kind === 'stop') {
      if (d.id !== 'ok') return object(r, p, d.id);
    } else if (!r.ids.includes(d.id) || (r.kind === 'spy' && d.id === p.id)) return null;
    r.votes.set(p.id, d.id);
    settle(room);
    return OK;
  }
  /** اعتراض على كلمة في الجدول، والضغطة الثانية تسحبه. */
  function object(r, p, key) {
    const [, c, id] = /^(\d):(\w+)$/.exec(key) || [];
    if (!id || id === p.id || !r.answers.has(id) || !(r.answers.get(id) || [])[c]) return null;
    if (!r.bad.has(key)) r.bad.set(key, new Set());
    const set = r.bad.get(key);
    if (!set.delete(p.id)) set.add(p.id);
    return OK;
  }
  /** أول من يملأ كل الخانات يقصّر الوقت على الباقين. */
  function fill(room, p, list, done) {
    const r = room.round;
    const words = r.cats.map((_, i) => list[i] || '');
    r.answers.set(p.id, words);
    if (done && !r.first && words.every((w) => starts(w, r.letter))) {
      r.first = p.id;
      if (room.endsAt > Date.now() + HURRY_MS) { room.endsAt = Date.now() + HURRY_MS; fx(room, 'hurry'); }
    }
    settle(room);
    return OK;
  }
  const badFib = (room, text) => (plain(text) === plain(room.round.truth) ? 'هذا هو الجواب الصحيح! اكتب كذبة بدله.' : '');
  /** خطوط الرسام تصل للكل كما هي، وتُحفظ لمن يعيد فتح صفحته. s: خط، u: تراجع، c: مسح. */
  function ink(room, p, d) {
    const r = room.mode === 'phone' ? more.pad(room, p) : room.round;
    if (!r || (r === room.round && r.star !== p.id)) return null;
    if (d.k === 'c') { r.ink = []; r.size = 0; }
    else if (d.k === 'u') { const last = r.ink.length && r.ink[r.ink.length - 1].n; r.ink = r.ink.filter((x) => x.n !== last); r.size = r.ink.reduce((n, x) => n + x.p.length, 0); }
    else if (d.k !== 's' || !Number.isInteger(d.n) || !Number.isInteger(d.c) || d.c < 0 || d.c > 11 || !(d.w >= 1 && d.w <= 60) || !Array.isArray(d.p) || d.p.length % 2 || d.p.length > 300 || r.size > (r.max || INK_MAX) || !d.p.every((x) => Number.isInteger(x) && x >= -50 && x <= 1050)) return null;
    const x = d.k === 's' ? { k: 's', n: d.n, c: d.c, w: d.w, p: d.p } : { k: d.k };
    if (d.k === 's') { r.ink.push(x); r.size += d.p.length; }
    if (r === room.round) emit(room, 'ink', { round: r.id, ...x }, (y) => y !== p);
    return null;
  }
  const mayTalk = (room, id) => !room.opts.quiet && id !== room.round.star && !room.round.got.includes(id);
  const openVote = (room) => room.phase === 'vote' && ['quip', 'fib', 'stop', 'story', 'phone', 'whose', 'cards'].includes(room.mode);

  /** بطاقة «لا تقولها» انتهت: عُرفت، أو تُخطيت، أو قال المتكلم كلمة ممنوعة. */
  function flip(room, how, by = '') {
    const r = room.round;
    r.done.push({ w: r.card[0], ban: r.card[1], how, by });
    r.card = draw(room, TABOO);
    fx(room, how);
    return OK;
  }
  function guess(room, p, text) {
    const r = room.round;
    if (r.kind === 'bomb') return more.toss(room, p, text);
    if (room.phase === 'guess' && r.spy === p.id) {
      if (!r.options.includes(text)) return null;
      r.guess = text;
      if (text === r.word) give(room, p.id, 1);
      setPhase(room, 'result', RESULT_MS);
      return OK;
    }
    if (room.phase !== 'act' || !text || !r.ids.includes(p.id) || p.id === r.star || p.id === r.judge || p.silenced) return null;
    if (r.kind === 'draw') return guessDraw(room, p, text);
    const hit = plain(text) === plain(r.card[0]);
    r.feed.push({ id: p.id, name: p.name, text, hit });
    if (r.feed.length > 6) r.feed.shift();
    if (!hit) return OK;
    give(room, p.id, 1);
    give(room, r.star, 1);
    return flip(room, 'hit', p.name);
  }
  function guessDraw(room, p, text) {
    const r = room.round;
    if (r.got.includes(p.id)) return null;
    const hit = plain(text) === plain(r.word);
    r.feed.push({ id: p.id, name: p.name, text: hit ? 'عرفها' : text, hit });
    if (r.feed.length > 6) r.feed.shift();
    if (!hit) return OK;
    give(room, p.id, Math.max(1, 3 - r.got.length));
    give(room, r.star, 1);
    r.got.push(p.id);
    fx(room, 'hit');
    settle(room);
    return OK;
  }
  /** الرسام يبدّل كلمة صعبة، ما دام لم يعرفها أحد. */
  function swap(room, p) {
    const r = room.round;
    if (r.star !== p.id || r.got.length) return null;
    Object.assign(r, { word: draw(room, DRAW), ink: [], size: 0 });
    emit(room, 'ink', { round: r.id, k: 'c' });
    fx(room, 'skip');
    return OK;
  }
  const pass = (room, p) => (room.mode === 'draw' ? swap(room, p) : room.phase === 'act' && room.round.star === p.id ? flip(room, 'skip') : null);
  const burn = (room, p) => (room.phase === 'act' && room.mode === 'taboo' && room.round.judge === p.id ? flip(room, 'burn') : null);

  function drop(room, id) {
    const r = room.round;
    if (!r || ['lobby', 'result', 'end'].includes(room.phase) || !r.ids.includes(id)) return;
    r.ids = r.ids.filter((x) => x !== id);
    r.votes.delete(id); r.ready.delete(id);
    if (more.is(r.kind)) { if (!r.seats) r.answers.delete(room.phase === 'write' ? id : ''); more.drop(room, id); return; }
    if (r.kind === 'dub') { dub.drop(room, id); return; }
    if (room.phase === 'write') r.answers.delete(id);
    if (r.kind !== 'quip') for (const [k, v] of r.votes) if (v === id) r.votes.delete(k);
    if (r.kind === 'spy' && r.spy === id && room.phase !== 'guess') return cancel(room, 'خرج الجاسوس من الروم، فأُلغيت الجولة.');
    if (r.ids.length < MIN && room.phase !== 'guess') return cancel(room, 'لم يبقَ عدد كافٍ من اللاعبين.');
    if (r.judge && r.judge === id) r.judge = r.ids[(r.ids.indexOf(r.star) + 1) % r.ids.length];
    settle(room);
  }

  function view(room) {
    const r = room.round;
    const { phase } = room;
    const over = phase === 'result' && !r.void;
    const name = (id) => r.names.get(id);
    const votes = [...r.votes];
    const v = { id: r.id, kind: r.kind, void: phase === 'result' ? r.void : '', total: room.total, points: over ? r.points : {}, prompt: r.prompt || '' };
    if (more.is(r.kind)) return more.view(room, v);
    if (r.kind === 'dub') return dub.view(room, v);
    if (r.kind === 'quip' && (over || phase === 'vote')) {
      v.answers = r.order.map((id, i) => ({ k: String(i), text: r.answers.get(id), ...(over ? { id, name: name(id), by: votes.filter(([, to]) => to === String(i)).map(([x]) => name(x)) } : {}) }));
      if (over) v.answers.sort((a, b) => b.by.length - a.by.length);
    }
    if (r.kind === 'who' && over) {
      v.tally = [...tally(r)].map(([id, n]) => ({ id, name: name(id), n })).sort((a, b) => b.n - a.n);
      v.votes = room.opts.secret ? [] : votes.map(([by, to]) => ({ by, to }));
    }
    if (r.kind === 'spy') {
      v.cat = r.cat;
      if (over || phase === 'guess') Object.assign(v, { spy: r.spy, spyName: name(r.spy), caught: r.caught, votes: votes.map(([by, to]) => ({ by, to })) });
      if (over) Object.assign(v, { word: r.word, guess: r.guess || '' });
    }
    if (r.kind === 'rather') {
      v.pair = r.pair;
      if (over) v.sides = ['a', 'b'].map((k) => { const l = votes.filter(([, to]) => to === k); return { n: l.length, who: room.opts.secret ? [] : l.map(([id]) => ({ id, name: name(id) })) }; });
    }
    if (r.kind === 'fib' && (over || phase === 'vote')) v.list = r.list.map((x, i) => ({ k: String(i), text: x.text, ...(over ? { truth: !!x.truth, by: x.by.map((id) => ({ id, name: name(id) })), fell: votes.filter(([, to]) => to === String(i)).map(([id]) => name(id)) } : {}) }));
    if (r.kind === 'stop') {
      Object.assign(v, { letter: r.letter, cats: r.cats, firstName: name(r.first) || '' });
      if (over || phase === 'vote') v.sheet = sheet(room).map((row) => row.map((x) => ({ ...x, pts: over ? x.pts : 0 })));
    }
    if (r.kind === 'draw') Object.assign(v, { star: r.star, starName: name(r.star), got: r.got, feed: r.feed, word: over ? r.word : '', hint: over ? '' : r.word.replace(/\S/g, '_') });
    if (r.kind === 'taboo') Object.assign(v, { star: r.star, starName: name(r.star), judge: r.judge, judgeName: name(r.judge), done: r.done, feed: r.feed });
    return v;
  }
  function mine(room, me) {
    const r = room.round;
    if (!r.ids.includes(me.id)) return {};
    if (more.is(r.kind)) return more.mine(room, me);
    if (r.kind === 'dub') return dub.mine(room, me);
    if (r.kind === 'quip') return { answer: r.answers.get(me.id) || '', own: String(r.order.indexOf(me.id)) };
    if (r.kind === 'spy') { const spy = me.id === r.spy; return { spy, word: spy ? '' : r.word, options: spy && room.phase === 'guess' ? r.options : [] }; }
    if (r.kind === 'fib') return { answer: r.answers.get(me.id) || '', own: String(r.list.findIndex((x) => x.by.includes(me.id))) };
    if (r.kind === 'stop') return { answer: r.answers.has(me.id), words: r.answers.get(me.id) || [], no: [...r.bad].filter(([, set]) => set.has(me.id)).map(([k]) => k) };
    if (r.kind === 'draw') return { word: me.id === r.star || r.got.includes(me.id) ? r.word : '' };
    if (r.kind === 'taboo' && room.phase === 'act' && [r.star, r.judge].includes(me.id)) return { word: r.card[0], ban: r.card[1] };
    return {};
  }
  /** رسومات «تلفون خربان» محفوظة مع الجولة، وتُطلب بالرقم. */
  const art = (room, id) => (room.round && room.round.art && room.round.art.get(id)) || '';
  const myInk = (room, p) => (room.mode === 'phone' ? (more.pad(room, p) || { ink: [] }).ink : room.round.ink || []);
  return { enlist, dub, art, myInk, takes: (room) => more.is(room.mode), take: more.take, is, fill, badFib, ink, mayTalk, openVote, start, next, settle, vote, guess, pass, burn, drop, view, mine };
};
Object.assign(module.exports, { CLIPS: makeDub.CLIPS, KINDS, MIN, plain, starts });
