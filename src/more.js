'use strict';
/**
 * سلسلة القصص (story)، تلفون خربان (phone)، مين كتبها (whose)، كمّلها (cards)، القنبلة (bomb).
 * party.js هو من يستدعيها. وما يخفى عن لاعب لا يخرج إلا من view و mine هنا.
 */
const { STARTS, SCENES, WHOSE, HOLES, FILLS, BOMBS } = require('./packs2');

const KINDS = ['story', 'phone', 'whose', 'cards', 'bomb'];
const BOOKS = ['story', 'phone'];
const PAD_MAX = 9000; // أرقام الرسمة الواحدة في «تلفون خربان»
const HAND = 6;
const INKS = ['#1b1b1b', '#ffffff', '#8c8c8c', '#d7342c', '#f08a24', '#f5cf33', '#3aa655', '#1f8a9e', '#2f6fde', '#7b48c9', '#e56fa5', '#8a5a34'];

/** الرسمة كملف SVG. كل ما فيها أعداد فحصها السيرفر، فلا نص من اللاعب يدخلها. */
const svg = (ink) => `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 1000 680"><rect width="1000" height="680" fill="#fff"/><g fill="none" stroke-linecap="round" stroke-linejoin="round">${ink.map((s) => `<path stroke="${INKS[s.c]}" stroke-width="${s.w}" d="M${s.p.length === 2 ? `${s.p[0]} ${s.p[1]}h.1` : s.p.join(' ')}"/>`).join('')}</g></svg>`;

module.exports = ({ MIN, RESULT_MS, plain, byId, present, setPhase, err, OK, fx, give, draw, any, shuffle, uid, cancel, onOf, tally }) => {
  const isBook = (r) => BOOKS.includes(r.kind);

  function begin(room, r) {
    if (isBook(r)) {
      r.seats = shuffle([...r.ids]);
      const list = r.kind === 'story' ? STARTS : SCENES;
      Object.assign(r, { books: r.seats.map((by) => ({ by, parts: [], idea: draw(room, list) })), step: -1, steps: Math.min(r.seats.length, r.kind === 'phone' ? 8 : 12), pads: new Map(), art: new Map(), at: 0, shown: 0 });
      return step(room);
    }
    if (r.kind === 'whose') {
      Object.assign(r, { prompt: draw(room, WHOSE), at: 0, log: [] });
      return setPhase(room, 'write', room.opts.write * 1000);
    }
    if (r.kind === 'cards') {
      const deck = shuffle([...FILLS]);
      Object.assign(r, { prompt: draw(room, HOLES), judge: r.ids[(room.no - 1) % r.ids.length], hands: new Map(), win: '' });
      for (const id of r.ids) if (id !== r.judge) r.hands.set(id, deck.splice(0, HAND));
      return setPhase(room, 'write', room.opts.write * 1000);
    }
    Object.assign(r, { prompt: draw(room, BOMBS), star: any(r.ids), done: [] });
    // لا أحد يعرف متى تنفجر: بين نصف الوقت المختار وكله
    return setPhase(room, 'act', Math.round(room.opts.act * 1000 * (0.5 + Math.random() / 2)));
  }

  // -------------------------------------------------------- القصص والرسم

  /** من يمسك أي دفتر الآن: كل خطوة ينتقل الدفتر إلى اللاعب التالي. */
  const bookOf = (r, id) => { const i = r.seats.indexOf(id); return i < 0 ? null : r.books[(i - r.step + r.seats.length * 2) % r.seats.length]; };
  const taskOf = (r, id) => { const last = r.kind === 'phone' && bookOf(r, id).parts.at(-1); return last && !last.art ? 'draw' : 'text'; };
  function step(room) {
    const r = room.round;
    r.step += 1;
    r.id = uid(); // جواب متأخر من خطوة سابقة لا يدخل في هذه
    r.answers.clear();
    r.pads.clear();
    const drawing = r.ids.some((id) => taskOf(r, id) === 'draw');
    setPhase(room, 'write', (drawing ? room.opts.act : room.opts.write) * 1000);
    return OK;
  }
  function turnPage(room) {
    const r = room.round;
    for (const id of r.seats) {
      const book = bookOf(r, id);
      if (taskOf(r, id) === 'draw') {
        const pad = r.pads.get(id);
        if (!pad || !pad.ink.length) continue;
        const key = uid();
        r.art.set(key, svg(pad.ink));
        book.parts.push({ by: id, art: key });
      } else {
        const text = r.answers.get(id) || (r.step ? '' : book.idea); // من لم يبدأ تبدأ قصته بالفكرة المقترحة
        if (text) book.parts.push({ by: id, text });
      }
    }
    if (r.step + 1 < r.steps) return step(room);
    return read(room, 1);
  }
  /** القراءة أمام الكل، جزء بعد جزء، وكل جزء يأخذ وقتًا على قدر طوله. */
  function read(room, shown) {
    const r = room.round;
    r.shown = shown;
    const part = r.books[r.at].parts[shown - 1];
    const last = shown === r.books[r.at].parts.length;
    setPhase(room, 'read', (part.art ? 5500 : 2600 + part.text.length * 75) + (last ? 2500 : 0));
    return OK;
  }
  /** خطوط الرسم تُحفظ عند السيرفر أولًا بأول، فلا تضيع بتحديث الصفحة ولا بانتهاء الوقت. */
  function pad(room, p) {
    const r = room.round;
    if (room.phase !== 'write' || r.kind !== 'phone' || !r.ids.includes(p.id) || !r.seats.includes(p.id) || taskOf(r, p.id) !== 'draw') return null;
    if (!r.pads.has(p.id)) r.pads.set(p.id, { ink: [], size: 0, max: PAD_MAX });
    return r.pads.get(p.id);
  }

  // -------------------------------------------------------- الأوامر

  function take(room, p, d, clean) {
    const r = room.round;
    if (r.kind === 'cards') {
      const hand = r.hands.get(p.id);
      if (!hand || !Number.isInteger(d.n) || !hand[d.n]) return null;
      r.answers.set(p.id, hand[d.n]);
    } else if (isBook(r) && taskOf(r, p.id) === 'draw') {
      const my = pad(room, p);
      if (!my.ink.length) return err('ارسم شيئًا أولًا.');
      r.answers.set(p.id, '1');
    } else {
      const text = clean(d.text, r.kind === 'story' ? 160 : 80);
      if (!text) return err(r.kind === 'story' ? 'اكتب ولو جملة قصيرة.' : 'اكتب شيئًا أولًا.');
      r.answers.set(p.id, text);
    }
    settle(room);
    return OK;
  }
  function vote(room, p, d) {
    const r = room.round;
    if (isBook(r)) { if (!/^\d+$/.test(d.id) || !r.books[d.id] || r.books[d.id].by === p.id) return null; }
    else if (r.kind === 'cards') { if (p.id !== r.judge || !/^\d+$/.test(d.id) || !r.order[d.id]) return null; }
    else if (!r.ids.includes(d.id) || d.id === p.id) return null;
    r.votes.set(p.id, d.id);
    settle(room);
    return OK;
  }
  /** القنبلة: كلمة جديدة من النوع المطلوب تنقلها إلى اللاعب التالي. */
  function toss(room, p, text) {
    const r = room.round;
    if (room.phase !== 'act' || r.star !== p.id) return null;
    const key = plain(text);
    if (key.length < 2) return err('اكتب كلمة كاملة.');
    if (r.done.some((x) => plain(x.text) === key)) return err('انقالت من قبل! غيرها بسرعة.');
    r.done.push({ name: r.names.get(p.id), text });
    hand(room);
    fx(room, 'toss');
    return OK;
  }
  function hand(room) {
    const r = room.round;
    const all = [...r.names.keys()]; // ترتيب ثابت حتى لو خرج أحد
    const from = all.indexOf(r.star);
    for (let i = 1; i <= all.length; i++) {
      const id = all[(from + i) % all.length];
      const p = byId(room, id);
      if (r.ids.includes(id) && p && present(p)) { r.star = id; return; }
    }
  }

  function guessed(room) {
    const r = room.round;
    const id = r.order[r.at];
    const right = [...r.votes].filter(([by, to]) => by !== id && to === id).map(([by]) => by);
    for (const by of right) give(room, by, 1);
    if (!right.length) give(room, id, 2);
    r.log.push({ id, text: r.answers.get(id), right });
    setPhase(room, 'read', 7000);
  }
  function askWho(room) {
    const r = room.round;
    r.id = uid();
    r.votes.clear();
    setPhase(room, 'vote', room.opts.vote * 1000);
  }

  function settle(room, force) {
    const r = room.round;
    const { phase } = room;
    const on = onOf(room);
    if (phase === 'write') {
      if (!force && on.some((p) => !r.answers.has(p.id) && p.id !== r.judge)) return false;
      if (isBook(r)) { turnPage(room); return true; }
      if (r.answers.size < 2) { cancel(room, 'ما وصلت أجوبة كافية، نجرّب غيره.'); return true; }
      room.voids = 0;
      r.order = shuffle([...r.answers.keys()]);
      if (r.kind === 'whose') { r.order = r.order.slice(0, 6); askWho(room); } else setPhase(room, 'vote', room.opts.vote * 1000);
      return true;
    }
    if (phase === 'read') {
      if (!force) return false;
      if (r.kind === 'whose') {
        r.at += 1;
        if (r.at < r.order.length) askWho(room); else setPhase(room, 'result', RESULT_MS);
      } else if (r.shown < r.books[r.at].parts.length) read(room, r.shown + 1);
      else if (r.at + 1 < r.books.length) { r.at += 1; read(room, 1); }
      else setPhase(room, 'vote', room.opts.vote * 1000);
      return true;
    }
    if (phase === 'vote') {
      if (r.kind === 'cards') {
        if (!r.votes.has(r.judge) && !force) return false;
        const pick = r.votes.get(r.judge);
        if (pick !== undefined) { r.win = r.order[pick]; give(room, r.win, 1); }
        setPhase(room, 'result', 12_000);
        return true;
      }
      if (!force && on.some((p) => !r.votes.has(p.id))) return false;
      if (r.kind === 'whose') { guessed(room); return true; }
      for (const [k, n] of tally(r)) give(room, r.books[k].by, n);
      setPhase(room, 'result', 40_000);
      return true;
    }
    if (phase === 'act') {
      if (!force) {
        if (on.some((p) => p.id === r.star)) return false;
        hand(room); // من يمسكها غاب
        return true;
      }
      for (const id of r.ids) if (id !== r.star) give(room, id, 1);
      setPhase(room, 'result', 9000);
      return true;
    }
    return false;
  }
  /** هل يدخل القادم الجولة الآن؟ ونجهز له ما يحتاجه. */
  function enlist(room, p) {
    const r = room.round;
    if (r.kind === 'bomb') return room.phase === 'act';
    if (room.phase !== 'write') return false;
    if (isBook(r)) {
      if (r.step !== 0 || r.seats.includes(p.id)) return false; // انتقلت الدفاتر، فينتظر التالية
      r.seats.push(p.id);
      r.books.push({ by: p.id, parts: [], idea: draw(room, r.kind === 'story' ? STARTS : SCENES) });
      r.steps = Math.min(r.seats.length, r.kind === 'phone' ? 8 : 12);
    }
    if (r.kind === 'cards' && !r.hands.has(p.id)) {
      const held = new Set([...r.hands.values()].flat());
      r.hands.set(p.id, shuffle(FILLS.filter((x) => !held.has(x))).slice(0, HAND));
    }
    return true;
  }
  /** خرج لاعب، وحُذف من ids قبل وصولنا هنا. */
  function drop(room, id) {
    const r = room.round;
    if (['write', 'act'].includes(room.phase) && r.ids.length < MIN) return cancel(room, 'لم يبقَ عدد كافٍ من اللاعبين.');
    if (r.kind === 'cards' && r.judge === id) return cancel(room, 'خرج الحكم من الروم، فأُلغيت الجولة.');
    if (r.kind === 'bomb' && r.star === id) return hand(room);
    return settle(room);
  }

  // -------------------------------------------------------- ما يراه كل لاعب

  function view(room, v) {
    const r = room.round;
    const { phase } = room;
    const over = phase === 'result' && !r.void;
    const name = (id) => r.names.get(id);
    const page = (b, n = 99) => ({ by: b.by, name: name(b.by), parts: b.parts.slice(0, n).map((x) => ({ ...x, name: name(x.by) })) });
    if (isBook(r)) {
      Object.assign(v, { step: r.step + 1, steps: r.steps });
      if (phase === 'read') v.book = { ...page(r.books[r.at], r.shown), at: r.at + 1, of: r.books.length, left: r.books[r.at].parts.length - r.shown };
      if (phase === 'vote' || over) v.books = r.books.map((b, i) => ({ k: String(i), ...page(b), by1: over ? [...r.votes].filter(([, to]) => to === String(i)).map(([id]) => name(id)) : [] }));
    }
    if (r.kind === 'whose') {
      Object.assign(v, { at: r.at + 1, of: r.order.length, text: ['vote', 'read'].includes(phase) ? r.answers.get(r.order[r.at]) : '' });
      if (phase === 'read' || over) v.log = r.log.map((x) => ({ ...x, name: name(x.id), right: x.right.map(name) }));
      if (phase === 'read') v.votes = [...r.votes].filter(([by]) => by !== r.order[r.at]).map(([by, to]) => ({ by, to }));
    }
    if (r.kind === 'cards') {
      Object.assign(v, { judge: r.judge, judgeName: name(r.judge) });
      if (phase === 'vote' || over) v.answers = r.order.map((id, i) => ({ k: String(i), text: r.answers.get(id), ...(over ? { id, name: name(id), win: id === r.win } : {}) }));
    }
    if (r.kind === 'bomb') Object.assign(v, { star: r.star, starName: name(r.star), done: r.done.slice(-8), count: r.done.length });
    return v;
  }
  function mine(room, me) {
    const r = room.round;
    if (isBook(r)) {
      if (room.phase !== 'write' || !r.seats.includes(me.id)) return {};
      const b = bookOf(r, me.id);
      const task = taskOf(r, me.id);
      const parts = r.kind === 'story' && !room.opts.last ? b.parts : b.parts.slice(-1);
      return { task, idea: r.step ? '' : b.idea, prev: parts.map((x) => ({ text: x.text, art: x.art })), hidden: b.parts.length - parts.length, answer: r.answers.get(me.id) || '' };
    }
    if (r.kind === 'whose') return { answer: r.answers.get(me.id) || '', own: ['vote', 'read'].includes(room.phase) && r.order[r.at] === me.id };
    if (r.kind === 'cards') return { answer: r.answers.get(me.id) || '', hand: r.hands.get(me.id) || [], own: String(r.order.indexOf(me.id)) };
    return {};
  }
  return { is: (kind) => KINDS.includes(kind), begin, enlist, take, vote, toss, settle, drop, view, mine, pad };
};
module.exports.KINDS = KINDS;
