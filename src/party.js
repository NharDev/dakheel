'use strict';
/**
 * الألعاب الخفيفة: أضحك جواب (quip)، مين فينا (who)، لا تقولها (taboo)، الجاسوس (spy).
 * كل واحدة تستعمل المراحل نفسها، وما يخفى عن لاعب لا يخرج إلا من view و mine.
 */
const crypto = require('crypto');
const { QUIPS, WHOS, TABOO, SPY } = require('./packs');

const KINDS = ['quip', 'who', 'taboo', 'spy'];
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

module.exports = ({ byId, present, setPhase, log, startTurns, err, OK, fx }) => {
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
  function give(room, id, n) { const p = byId(room, id); if (p) { p.score += n; room.round.points[id] = (room.round.points[id] || 0) + n; } }

  function start(room, list) {
    room.queue = [];
    for (let i = 0; room.mode === 'taboo' && i < room.opts.rounds; i++) room.queue.push(...shuffle(list.map((p) => p.id)));
    room.total = room.mode === 'taboo' ? room.queue.length : room.opts.rounds;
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
    if (room.mode === 'taboo') {
      while (room.queue.length && !ids.includes(star)) star = room.queue.shift();
      if (!ids.includes(star)) return setPhase(room, 'end');
    }
    if (!again) room.no += 1;
    const r = room.round = { id: uid(), kind: room.mode, ids, names: new Map(list.map((p) => [p.id, p.name])), answers: new Map(), votes: new Map(), ready: new Set(), order: [], points: {}, void: '' };
    if (room.mode === 'quip') {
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
    } else {
      Object.assign(r, { star, judge: ids[(ids.indexOf(star) + 1) % ids.length], card: draw(room, TABOO), done: [], feed: [] });
      setPhase(room, 'act', room.opts.act * 1000);
    }
    return OK;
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
    if (room.mode === 'taboo' ? !room.queue.length : room.no >= room.opts.rounds) return setPhase(room, 'end');
    return begin(room);
  }

  const tally = (r) => { const n = new Map(); for (const v of r.votes.values()) n.set(v, (n.get(v) || 0) + 1); return n; };
  function count(room) {
    const r = room.round;
    const n = tally(r);
    const max = Math.max(0, ...n.values());
    if (r.kind === 'quip') r.order.forEach((id, i) => { if (n.get(String(i))) give(room, id, n.get(String(i))); });
    if (r.kind === 'who' && max > 1) for (const [by, to] of r.votes) if (n.get(to) === max) give(room, by, 1);
    if (r.kind === 'spy') {
      r.caught = n.get(r.spy) === max && max > 0 && [...n.values()].filter((v) => v === max).length === 1;
      for (const [by, to] of r.votes) if (to === r.spy) give(room, by, 1);
      const p = byId(room, r.spy);
      if (!r.caught) give(room, r.spy, 2);
      else if (p && present(p)) return setPhase(room, 'guess', GUESS_MS);
    }
    return setPhase(room, 'result', RESULT_MS);
  }
  function settle(room, force) {
    const r = room.round;
    if (!r) return false;
    const on = onOf(room);
    const { phase } = room;
    if (phase === 'roles') { if (force) startTurns(room, shuffle([...r.ids])); return !!force; }
    if (phase === 'write') {
      if (!force && on.some((p) => !r.answers.has(p.id))) return false;
      if (r.answers.size < 2) { cancel(room, 'ما وصلت أجوبة كافية، نجرّب غيره.'); return true; }
      room.voids = 0;
      r.order = shuffle([...r.answers.keys()]);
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
      if (!force && on.some((p) => p.id === r.star)) return false;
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
    if (r.kind === 'quip') { const id = r.order[d.id]; if (!/^\d+$/.test(d.id) || !id || id === p.id) return null; }
    else if (!r.ids.includes(d.id) || (r.kind === 'spy' && d.id === p.id)) return null;
    r.votes.set(p.id, d.id);
    settle(room);
    return OK;
  }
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
    if (room.phase === 'guess' && r.spy === p.id) {
      if (!r.options.includes(text)) return null;
      r.guess = text;
      if (text === r.word) give(room, p.id, 1);
      setPhase(room, 'result', RESULT_MS);
      return OK;
    }
    if (room.phase !== 'act' || !text || !r.ids.includes(p.id) || p.id === r.star || p.id === r.judge || p.silenced) return null;
    const hit = plain(text) === plain(r.card[0]);
    r.feed.push({ id: p.id, name: p.name, text, hit });
    if (r.feed.length > 6) r.feed.shift();
    if (!hit) return OK;
    give(room, p.id, 1);
    give(room, r.star, 1);
    return flip(room, 'hit', p.name);
  }
  const pass = (room, p) => (room.phase === 'act' && room.round.star === p.id ? flip(room, 'skip') : null);
  const burn = (room, p) => (room.phase === 'act' && room.round.judge === p.id ? flip(room, 'burn') : null);

  function drop(room, id) {
    const r = room.round;
    if (!r || ['lobby', 'result', 'end'].includes(room.phase) || !r.ids.includes(id)) return;
    r.ids = r.ids.filter((x) => x !== id);
    r.votes.delete(id); r.ready.delete(id);
    if (room.phase === 'write') r.answers.delete(id);
    if (r.kind !== 'quip') for (const [k, v] of r.votes) if (v === id) r.votes.delete(k);
    if (r.kind === 'spy' && r.spy === id && room.phase !== 'guess') return cancel(room, 'خرج الجاسوس من الروم، فأُلغيت الجولة.');
    if (r.ids.length < MIN && room.phase !== 'guess') return cancel(room, 'لم يبقَ عدد كافٍ من اللاعبين.');
    if (r.judge === id) r.judge = r.ids[(r.ids.indexOf(r.star) + 1) % r.ids.length];
    settle(room);
  }

  function view(room) {
    const r = room.round;
    const { phase } = room;
    const over = phase === 'result' && !r.void;
    const name = (id) => r.names.get(id);
    const votes = [...r.votes];
    const v = { id: r.id, kind: r.kind, void: phase === 'result' ? r.void : '', total: room.total, points: over ? r.points : {}, prompt: r.prompt || '' };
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
    if (r.kind === 'taboo') Object.assign(v, { star: r.star, starName: name(r.star), judge: r.judge, judgeName: name(r.judge), done: r.done, feed: r.feed });
    return v;
  }
  function mine(room, me) {
    const r = room.round;
    if (!r.ids.includes(me.id)) return {};
    if (r.kind === 'quip') return { answer: r.answers.get(me.id) || '', own: String(r.order.indexOf(me.id)) };
    if (r.kind === 'spy') { const spy = me.id === r.spy; return { spy, word: spy ? '' : r.word, options: spy && room.phase === 'guess' ? r.options : [] }; }
    if (r.kind === 'taboo' && room.phase === 'act' && [r.star, r.judge].includes(me.id)) return { word: r.card[0], ban: r.card[1] };
    return {};
  }
  return { is, start, next, settle, vote, guess, pass, burn, drop, view, mine };
};
Object.assign(module.exports, { KINDS, MIN, plain });
