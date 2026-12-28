'use strict';
/**
 * الغرف واللاعبون، ولعبة «مين الدخيل»، ونظام الكلام المشترك بين اللعبتين. المافيا في mafia.js، والألعاب الخفيفة في party.js.
 * view() هي الباب الوحيد لما يراه كل لاعب، و hears() الباب الوحيد لمن يسمع من.
 */
const crypto = require('crypto');
const { CATS, ALL } = require('./questions');
const makeMafia = require('./mafia');
const makeParty = require('./party');

const PHASES = {
  lobby: 'قبل البداية', write: 'الكتابة', turns: 'الكلام بالدور', talk: 'النقاش', vote: 'التصويت', result: 'النتيجة', end: 'النتيجة النهائية',
  roles: 'الأدوار', night: 'الليل', morning: 'الصباح', last: 'الكلمة الأخيرة', out: 'القرار', act: 'اللعب', read: 'القراءة', guess: 'فرصة الجاسوس'
};
const MODES = {
  odd: { name: 'مين الدخيل؟', group: 'trick', min: 3 }, story: { name: 'سلسلة القصص', group: 'laugh', min: makeParty.MIN }, phone: { name: 'تلفون خربان', group: 'draw', min: makeParty.MIN }, dub: { name: 'الدوبلاج', group: 'laugh', min: makeParty.MIN }, cards: { name: 'كمّلها', group: 'laugh', min: makeParty.MIN }, bomb: { name: 'القنبلة', group: 'fast', min: makeParty.MIN }, whose: { name: 'مين كتبها؟', group: 'laugh', min: makeParty.MIN }, quip: { name: 'أضحك جواب', group: 'laugh', min: makeParty.MIN }, who: { name: 'مين فينا؟', group: 'vote', min: makeParty.MIN },
  taboo: { name: 'لا تقولها', group: 'fast', min: makeParty.MIN }, spy: { name: 'الجاسوس', group: 'trick', min: makeParty.MIN }, draw: { name: 'ارسم وخمّن', group: 'draw', min: makeParty.MIN }, fib: { name: 'فشّرها', group: 'trick', min: makeParty.MIN },
  stop: { name: 'إنسان حيوان جماد', group: 'fast', min: makeParty.MIN }, rather: { name: 'لو خيّروك', group: 'vote', min: makeParty.MIN }, mafia: { name: 'مافيا', group: 'trick', min: makeMafia.MIN }
};
/** أنواع الألعاب، بترتيب ظهورها في المكتبة. */
const GROUPS = { laugh: 'ضحك وكتابة', trick: 'خداع وكشف', draw: 'رسم', fast: 'سرعة وكلام', vote: 'تصويت خفيف' };
/** القيم المسموحة لكل إعداد في كل لعبة. الصفر: بلا وقت للنقاش، ومُلغى للكلام بالدور والكلمة الأخيرة، وتلقائي لعدد المافيا. */
const OPTS = {
  odd: { rounds: [3, 5, 8, 12], write: [30, 60, 90], turn: [0, 10, 15, 25], talk: [60, 120, 180, 0], vote: [20, 30, 60] },
  quip: { rounds: [3, 5, 8], write: [30, 60, 90], vote: [20, 30, 45] },
  who: { rounds: [5, 10, 15], vote: [15, 25, 40] },
  taboo: { rounds: [1, 2, 3], act: [45, 60, 90] },
  spy: { rounds: [3, 5, 8], turn: [10, 15, 25], talk: [60, 120, 180], vote: [20, 30, 45] },
  draw: { rounds: [1, 2, 3], act: [60, 80, 120] },
  fib: { rounds: [3, 5, 8], write: [45, 60, 90], vote: [20, 30, 45] },
  stop: { rounds: [3, 5, 8], write: [60, 90, 120], vote: [30, 45, 60] },
  rather: { rounds: [5, 10, 15], vote: [15, 25, 40] },
  story: { rounds: [1, 2, 3], write: [20, 30, 45, 60], vote: [20, 30, 45] },
  phone: { rounds: [1, 2, 3], write: [20, 30, 45], act: [45, 60, 90], vote: [20, 30, 45] },
  whose: { rounds: [1, 2, 3, 5], write: [30, 45, 60], vote: [15, 25, 40] },
  cards: { rounds: [5, 8, 12], write: [20, 30, 45], vote: [20, 30, 45] },
  bomb: { rounds: [5, 8, 12], act: [30, 45, 60, 90] },
  dub: { rounds: [1, 2, 3], act: [90, 120, 180, 240, 300], vote: [20, 30, 45] },
  mafia: { mafia: [0, 1, 2, 3, 4], night: [20, 30, 45], turn: [0, 15, 25, 40], talk: [60, 120, 180, 300], vote: [20, 30, 60], last: [0, 10, 20] }
};
const FLAGS = { dub: ['ask', 'quiet'], odd: ['show', 'quiet'], quip: ['quiet'], who: ['secret', 'quiet'], taboo: ['quiet'], spy: ['quiet'], draw: ['quiet'], fib: ['quiet'], stop: ['quiet'], rather: ['secret'], story: ['last', 'quiet'], phone: ['quiet'], whose: ['quiet'], cards: ['quiet'], bomb: [], mafia: [...makeMafia.EXTRA, 'exact', 'reveal', 'quiet'] };
const defaults = () => ({
  odd: { rounds: 5, write: 60, turn: 15, talk: 120, vote: 30, show: true, quiet: true, cats: Object.keys(CATS) },
  quip: { rounds: 5, write: 60, vote: 30, quiet: true },
  who: { rounds: 10, vote: 25, secret: true, quiet: false },
  taboo: { rounds: 1, act: 60, quiet: true },
  spy: { rounds: 3, turn: 15, talk: 120, vote: 30, quiet: true },
  draw: { rounds: 1, act: 80, quiet: false },
  fib: { rounds: 5, write: 60, vote: 30, quiet: true },
  stop: { rounds: 5, write: 90, vote: 45, quiet: true },
  rather: { rounds: 10, vote: 25, secret: false },
  story: { rounds: 1, write: 20, vote: 30, last: true, quiet: true },
  phone: { rounds: 1, write: 30, act: 60, vote: 30, quiet: true },
  whose: { rounds: 2, write: 45, vote: 25, quiet: true },
  cards: { rounds: 5, write: 30, vote: 30, quiet: false },
  bomb: { rounds: 5, act: 45 },
  dub: { rounds: 1, act: 180, vote: 30, ask: true, quiet: false },
  mafia: { mafia: 0, night: 30, turn: 0, talk: 120, vote: 30, last: 10, ...Object.fromEntries(makeMafia.EXTRA.map((k) => [k, ['sheikh', 'doctor', 'sniper'].includes(k)])), exact: false, reveal: true, quiet: true }
});

const MIN = MODES.odd.min;
const MAX = 12;
const MAX_ROOMS = 500;
const RESULT_MS = 25_000;
const VOID_MS = 8000;
const NEXT_MS = 40_000; // بعد النتيجة النهائية تبدأ اللعبة التالية وحدها
const PLAN_MAX = 10;
const HOST_GRACE = 45_000;
const SEAT_GRACE = 10 * 60_000;
const CHECK_MS = 45_000; // مهلة الرد على «هل أنت هنا؟»
const GONE_MS = 15_000; // انقطاع أطول من هذا يُحسب غيابًا
const WAIT_MS = 3 * 60_000; // أطول انتظار على الباب
const AFK_KICK_MS = 5 * 60_000;
const DROP_MS = 90_000; // في المافيا: من غاب أطول من هذا يخرج من اللعبة
const MAX_VOIDS = 3;
const SOUNDS = 25; // عدد أصوات الساوند بورد في public/js/board.js

const rooms = new Map();
const now = () => Date.now();
const uid = (n = 6) => crypto.randomBytes(n).toString('hex');
const clean = (v, max) => String(v ?? '').replace(/[\u0000-\u001f\u007f\u200e\u200f\u202a-\u202e\u2066-\u2069]/g, ' ').replace(/\s+/g, ' ').trim().slice(0, max);
const has = (o, k) => typeof k === 'string' && Object.hasOwn(o, k);
const err = (error, code) => ({ error, code });
const OK = { ok: true };

function newCode() {
  const abc = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
  let code;
  do code = Array.from({ length: 5 }, () => abc[crypto.randomInt(abc.length)]).join(''); while (rooms.has(code));
  return code;
}
/** معرّف مؤقت من خمسة أرقام، لا يتكرر بين الموجودين في الموقع الآن. */
function tempId() {
  let t;
  do t = String(crypto.randomInt(10000, 100000)); while ([...rooms.values()].some((r) => r.players.some((p) => p.tid === t)));
  return t;
}
const lookOf = (n) => (Number.isInteger(n) && n >= 0 && n < 1e6 ? n : crypto.randomInt(16));
const deviceOf = (d) => (/^[a-f0-9]{32}$/.test(d.device) ? d.device : '');
const byId = (room, id) => room.players.find((p) => p.id === id);
const hostOf = (room) => room.players.find((p) => p.host);
const present = (p) => p.connected && !p.afk;

function emit(room, type, payload, only) { room.out.push({ type, payload, only }); }
function post(room, m) {
  const full = { id: uid(4), at: now(), ...m };
  room.chat.push(full);
  if (room.chat.length > 300) room.chat.shift();
  emit(room, 'chat', full, m.ch && m.ch !== 'all' ? (p) => canRead(room, p, m.ch) : undefined);
}
const log = (room, text) => post(room, { sys: true, text });
const history = (room, p) => ({ chat: room.chat.filter((m) => canRead(room, p, m.ch)) });
const canRead = (room, p, ch) => !ch || ch === 'all' || (!!p && mafia.canRead(room, p.id, ch));
/** تغيّر ما يحق له أن يقرأه (مات، أو انتهت اللعبة): يصله السجل من جديد. */
const resync = (room, p) => emit(room, 'history', history(room, p), p.id);

const FRAMES = new Set(['', 'gold', 'ice', 'fire', 'royal', 'rainbow']);
/** الشكل: لون الاسم والإطار والصورة المرفوعة. ما كان ناقصًا أو غير صالح يبقى كما هو. */
function restyle(p, d) {
  if (Number.isInteger(d.look) && d.look >= 0 && d.look < 1e6) p.look = d.look;
  if (d.color === '' || /^#[0-9a-f]{6}$/i.test(d.color)) p.color = d.color;
  if (FRAMES.has(d.frame)) p.frame = d.frame;
  if (d.pic === null) p.pic = null;
  else if (typeof d.pic === 'string' && d.pic.length < 90_000) {
    const m = /^data:image\/(jpeg|webp|png);base64,([A-Za-z0-9+/=]+)$/.exec(d.pic);
    if (m) p.pic = { type: `image/${m[1]}`, data: Buffer.from(m[2], 'base64'), v: uid(4) };
  }
}

// ------------------------------------------------------------------ الدخول والباب

function addPlayer(room, d) {
  const p = {
    id: uid(5), tid: tempId(), num: room.nextNum++, token: uid(16), name: d.name, host: !room.players.length,
    look: lookOf(d.look), color: '', frame: '', title: '', pic: null, locked: false, device: d.device,
    seenAt: now(), check: 0, afk: 0, gone: false, net: 0, connected: true, goneAt: 0, hold: 0, mic: false, silenced: false, score: 0, wins: 0
  };
  restyle(p, d.style);
  room.players.push(p);
  log(room, `دخل ${p.name}`);
  return p;
}
const askOf = (d) => ({ name: clean(d.name, 20), look: lookOf(d.look), device: deviceOf(d), style: { color: d.color, frame: d.frame, pic: d.pic } });

function createRoom(d) {
  if (rooms.size >= MAX_ROOMS) return err('كل الغرف مشغولة الآن، جرّب بعد قليل.');
  const ask = askOf(d);
  if (!ask.name) return err('اكتب اسمك أولًا.');
  const room = {
    code: newCode(), phase: 'lobby', endsAt: 0, no: 0, round: null, turn: null, voids: 0, queue: [], total: 0, wish: new Map(), plan: [], auto: true, played: {}, next: [], used: [], mode: has(MODES, d.mode) ? d.mode : 'odd', all: defaults(), opts: null,
    players: [], nextNum: 1, locked: false, chat: [],
    // الحارس: حساب واحد لكل جهاز، موافقة على كل دخول، دقائق الخمول قبل السؤال، إخراج من يبقى AFK
    guard: { device: true, everyone: false, idle: 10, kick: false, board: true }, waiting: [], barred: new Set(),
    activeAt: now(), out: []
  };
  // إعدادات المضيف من المرة الماضية، محفوظة في متصفحه
  if (d.setups && typeof d.setups === 'object') for (const k of Object.keys(MODES)) if (has(d.setups, k) && d.setups[k] && typeof d.setups[k] === 'object') tune(k, room.all[k], d.setups[k]);
  room.opts = room.all[room.mode];
  rooms.set(room.code, room);
  return { room, player: addPlayer(room, ask) };
}
/** دخل أو رجع وسط اللعب: يدخل الجولة الجارية ما دام دوره لم يفت، بدل أن ينتظر التالية. */
function enlist(room, p) {
  const r = room.round;
  if (!r || r.void || idle(room)) return;
  if (party.is(room)) { party.enlist(room, p); return; }
  if (room.mode !== 'odd' || room.phase !== 'write' || r.ids.includes(p.id)) return;
  r.ids.push(p.id);
  r.names.set(p.id, p.name);
}
function comeBack(room, p, d) {
  Object.assign(p, { hold: 0, mic: d.mic === true, connected: true, goneAt: 0, gone: false, net: 0 });
  here(p);
  enlist(room, p);
  return { room, player: p, returned: true };
}
function full(room, ask) {
  if (room.players.length >= MAX) return err(`الروم ممتلئ (${MAX} لاعبين).`);
  if (room.players.some((p) => p.name === ask.name)) return err('هذا الاسم مستخدم في الروم، اختر اسمًا آخر.');
  return null;
}
function joinRoom(d) {
  const room = rooms.get(clean(d.code, 8).toUpperCase());
  if (!room) return err('لا يوجد روم بهذا الرمز.', 'no_room');
  if (d.token) {
    const back = room.players.find((p) => p.token === d.token);
    if (back) return comeBack(room, back, d);
  }
  const ask = askOf(d);
  if (!ask.name) return err('اكتب اسمك أولًا.', 'need_name');
  const twins = ask.device ? room.players.filter((p) => p.device === ask.device) : [];
  // نفس الجهاز ونفس الاسم والمقعد فارغ: هو نفسه عاد
  // (واتصاله القديم قد يبدو حيًا ثواني بعد انقطاعه)
  const mine = twins.find((p) => p.name === ask.name);
  if (mine) return comeBack(room, mine, d);
  // نفس الجهاز وكتب اسمًا آخر، ومقعده السابق فارغ: يأخذه بنقاطه ودوره
  if (room.guard.device && twins.length === 1 && !twins[0].connected && !room.players.some((p) => p.name === ask.name)) {
    const [p] = twins;
    if (!p.locked) {
      log(room, `${p.name} رجع باسم ${ask.name}`);
      p.name = ask.name;
      if (room.round && room.round.names.has(p.id)) room.round.names.set(p.id, p.name);
    }
    return comeBack(room, p, d);
  }
  // رجع من جهاز أو متصفح آخر بنفس الاسم: لا نثبت أنه هو، فيقرر المضيف ثم يأخذ مقعده نفسه
  const lost = room.players.find((p) => p.name === ask.name && !p.connected);
  if (room.locked && !lost) return err('الروم مقفل الآن.');
  const no = lost ? null : full(room, ask);
  if (no) return no;
  let why = '';
  if (lost) why = 'يقول إنه نفس اللاعب المنقطع، ورجع من جهاز ثانٍ';
  else if (ask.device && room.barred.has(ask.device)) why = 'أُخرج من هذا الروم سابقًا';
  else if (room.guard.device && twins.length) why = `نفس جهاز ${twins[0].name}`;
  else if (room.guard.device && !ask.device) why = 'جهازه غير معروف';
  else if (room.guard.everyone) why = 'الدخول بموافقتك';
  if (!why) { const player = addPlayer(room, ask); enlist(room, player); return { room, player }; }
  if (room.waiting.length >= 20 || (ask.device && room.waiting.filter((w) => w.device === ask.device).length >= 2)) return err('طلبات الدخول كثيرة الآن، انتظر رد المضيف.');
  const w = { ...ask, id: uid(5), why, at: now(), seat: lost ? lost.id : '' };
  room.waiting.push(w);
  const host = hostOf(room);
  if (host) emit(room, 'fx', { kind: 'knock', name: w.name, why }, host.id);
  return { room, waiting: w.id };
}
function refuse(room, w, text) {
  room.waiting = room.waiting.filter((x) => x !== w);
  emit(room, '_door', { id: w.id, text });
}
function cancelWait(room, id) { room.waiting = room.waiting.filter((w) => w.id !== id); }

function makeHost(room, next) {
  for (const p of room.players) p.host = p === next;
  next.silenced = false;
  log(room, `صار ${next.name} المضيف`);
}
function removePlayer(room, p) {
  room.players = room.players.filter((x) => x !== p);
  if (p.host) {
    const next = room.players.find(present) || room.players.find((x) => x.connected) || room.players[0];
    if (next) makeHost(room, next);
  }
  if (!room.players.length) {
    for (const w of [...room.waiting]) refuse(room, w, 'أُغلق الروم.');
    rooms.delete(room.code);
    return;
  }
  const r = room.round;
  if (room.wish) room.wish.delete(p.id);
  if (r && room.mode === 'mafia') { mafia.drop(room, p.id); turnCheck(room); return; }
  if (r && party.is(room)) { party.drop(room, p.id); turnCheck(room); return; }
  if (!r || !['write', 'turns', 'talk', 'vote'].includes(room.phase) || !r.ids.includes(p.id)) return;
  if (r.odd === p.id) return cancelRound(room, 'خرج الدخيل من الروم، فأُلغيت الجولة.');
  r.ids = r.ids.filter((id) => id !== p.id);
  r.answers.delete(p.id);
  r.votes.delete(p.id);
  r.ready.delete(p.id);
  for (const [k, v] of r.votes) if (v === p.id) r.votes.delete(k);
  if (r.ids.length < MIN) return cancelRound(room, 'لم يبقَ عدد كافٍ من اللاعبين.');
  if (!turnCheck(room)) settle(room);
}
function expel(room, t, why, bar = true) {
  if (bar && t.device) room.barred.add(t.device);
  log(room, `أُخرج ${t.name} (${why})`);
  emit(room, 'kicked', { why }, t.id);
  removePlayer(room, t);
  return OK;
}

// ------------------------------------------------------------------ الجولات

function setPhase(room, phase, ms) {
  room.phase = phase;
  room.endsAt = ms ? now() + ms : 0;
  if (phase === 'end') {
    crown(room);
    room.next = suggest(room);
    if (room.auto && upNext(room)) room.endsAt = now() + NEXT_MS;
  }
  emit(room, 'fx', { kind: phase });
}
/** فاز باللعبة: يأخذ كأسًا تبقى معه حين ينتقل الفريق إلى لعبة ثانية. */
function crown(room) {
  const r = room.round;
  room.played[room.mode] = (room.played[room.mode] || 0) + 1;
  const top = Math.max(0, ...room.players.map((p) => p.score));
  for (const p of room.players) if (room.mode === 'mafia' ? r.won.has(p.id) : top && p.score === top) p.wins = (p.wins || 0) + 1;
}
// ------------------------------------------------------------------ السهرة: ماذا نلعب بعدها

const fits = (room, mode) => room.players.filter(present).length >= MODES[mode].min;
/** أربع ألعاب تناسب العدد: الأقل لعبًا أولًا، ومن أنواع مختلفة. */
function suggest(room) {
  const left = Object.keys(MODES).filter((k) => k !== room.mode && fits(room, k))
    .map((k) => ({ k, w: (room.played[k] || 0) + (MODES[k].group === MODES[room.mode].group ? 0.5 : 0) + crypto.randomInt(1000) / 2100 }))
    .sort((a, b) => a.w - b.w).map((x) => x.k);
  const out = [];
  for (const k of left) if (out.length < 4 && !out.some((x) => MODES[x].group === MODES[k].group)) out.push(k);
  for (const k of left) if (out.length < 4 && !out.includes(k)) out.push(k);
  return out;
}
/** اللعبة التي ستبدأ وحدها: القائمة أولًا، ثم أكثر الاقتراحات، ثم أول مقترحاتنا. */
function upNext(room) {
  const planned = room.plan.find((k) => fits(room, k));
  if (planned) return planned;
  const count = {};
  for (const k of room.wish.values()) if (fits(room, k)) count[k] = (count[k] || 0) + 1;
  const top = Object.keys(count).sort((a, b) => count[b] - count[a])[0];
  return top || room.next.find((k) => fits(room, k)) || (fits(room, room.mode) ? room.mode : '');
}
/** يبدأ لعبة بنفس الفريق من أي مكان، ويشطبها من القائمة. */
function launch(room, mode) {
  const { min, name } = MODES[mode];
  if (!fits(room, mode)) return err(`لعبة ${name} تحتاج ${min} لاعبين على الأقل.`);
  if (room.phase !== 'end' && room.phase !== 'lobby') hostActs.lobby(room);
  if (mode !== room.mode) { room.no = 0; for (const x of room.players) x.score = 0; log(room, `اللعبة الآن: ${name}`); }
  room.mode = mode;
  room.opts = room.all[mode];
  return startGame(room);
}

/** الكلام بالدور: لكل واحد وقته وحده، ثم يُفتح النقاش. مشترك بين اللعبتين. */
function startTurns(room, list) {
  room.turn = null;
  if (!room.opts.turn) return setPhase(room, 'talk', room.opts.talk * 1000);
  room.turn = { list, i: -1 };
  return nextTurn(room);
}
const speaker = (room) => (room.phase === 'turns' && room.turn ? room.turn.list[room.turn.i] : room.phase === 'act' && room.mode === 'taboo' && room.round ? room.round.star : '');
function nextTurn(room) {
  const t = room.turn;
  t.fresh = t.i < 0 && room.mode === 'odd'; // مشهد الأدوار يغطي أول ثوانٍ، فنعوّض أول متكلم
  do t.i += 1; while (t.i < t.list.length && !inTurn(room, t.list[t.i]));
  if (t.i < t.list.length) return setPhase(room, 'turns', room.opts.turn * 1000 + (t.fresh ? 4500 : 0));
  room.turn = null;
  return setPhase(room, 'talk', room.opts.talk * 1000);
}
function inTurn(room, id) {
  const p = byId(room, id);
  return !!p && present(p) && (room.mode !== 'mafia' || (room.round.alive.has(id) && room.round.hush !== id));
}
/** مكتوم، ولم تعطه الإدارة صلاحية الكتابة. */
const gagged = (p) => p.silenced && !(p.free && p.free.chat);
/** صاحب الدور غاب: لا ننتظر وقته. */
function turnCheck(room) {
  if (room.phase !== 'turns' || inTurn(room, speaker(room))) return false;
  nextTurn(room);
  return true;
}
const mafia = makeMafia({ byId, present, setPhase, log, resync, startTurns });
const party = makeParty({ emit, byId, present, setPhase, log, startTurns, err, OK, fx: (room, kind) => emit(room, 'fx', { kind }) });

function startGame(room) {
  const list = room.players.filter(present);
  const { min, name } = MODES[room.mode];
  if (list.length < min) return err(`لعبة ${name} تحتاج ${min} لاعبين على الأقل.`);
  const at = room.plan.indexOf(room.mode);
  if (at >= 0) room.plan.splice(at, 1);
  room.wish = new Map();
  room.chat = room.chat.filter((m) => !m.ch || m.ch === 'all');
  room.turn = null;
  room.voids = 0;
  if (room.mode !== 'mafia') { room.no = 0; for (const p of room.players) p.score = 0; }
  if (room.mode === 'odd') return startRound(room);
  if (party.is(room)) return party.start(room, list);
  room.no += 1;
  mafia.start(room, list);
  for (const p of room.players) resync(room, p);
  return OK;
}
function pickPair(room) {
  const open = ALL.filter((q) => room.opts.cats.includes(q.cat));
  let left = open.filter((q) => !room.used.includes(q.id));
  if (!left.length) { room.used = room.used.filter((id) => !open.some((q) => q.id === id)); left = open; }
  // نختار النوع أولًا حتى لا يطغى النوع الأكثر أسئلة
  const cats = [...new Set(left.map((q) => q.cat))];
  const cat = cats[crypto.randomInt(cats.length)];
  left = left.filter((q) => q.cat === cat);
  const q = left[crypto.randomInt(left.length)];
  room.used.push(q.id);
  const flip = crypto.randomInt(2);
  return { type: q.type, main: flip ? q.b : q.a, other: flip ? q.a : q.b };
}
function startRound(room, again) {
  const list = room.players.filter(present);
  if (list.length < MIN) {
    if (room.phase !== 'lobby') { room.round = null; setPhase(room, 'lobby'); log(room, `توقفت اللعبة، نحتاج ${MIN} لاعبين على الأقل.`); }
    return err(`نحتاج ${MIN} لاعبين على الأقل.`);
  }
  if (!again) room.no += 1;
  const ids = list.map((p) => p.id);
  room.round = {
    id: uid(4), ...pickPair(room), odd: ids[crypto.randomInt(ids.length)], ids,
    names: new Map(list.map((p) => [p.id, p.name])), answers: new Map(), votes: new Map(), ready: new Set(), order: [], points: {}, caught: false, void: ''
  };
  setPhase(room, 'write', room.opts.write * 1000);
  return OK;
}
function cancelRound(room, why) {
  room.round.void = why;
  room.voids += 1;
  room.turn = null;
  setPhase(room, 'result', VOID_MS);
}
function nextStep(room) {
  if (party.is(room)) return party.next(room);
  const r = room.round;
  if (r && r.void) {
    if (room.voids < MAX_VOIDS) return startRound(room, true);
    room.round = null;
    log(room, 'أُلغيت ثلاث جولات وراء بعض، فتوقفت اللعبة.');
    return setPhase(room, 'lobby');
  }
  if (room.no >= room.opts.rounds) return setPhase(room, 'end');
  return startRound(room);
}
/** ينقل الجولة إلى ما بعدها إذا أنهى كل الحاضرين ما عليهم، أو إذا انتهى الوقت (force). */
function settle(room, force) {
  if (room.phase === 'turns') { if (force) nextTurn(room); return !!force; }
  if (room.mode === 'mafia') return room.round ? mafia.settle(room, force) : false;
  if (party.is(room)) return party.settle(room, force);
  const r = room.round;
  const on = r ? r.ids.map((id) => byId(room, id)).filter((p) => p && present(p)) : [];
  if (room.phase === 'write') {
    if (!force && on.some((p) => !r.answers.has(p.id))) return false;
    if (!r.answers.has(r.odd)) { cancelRound(room, 'واحد مهم ما جاوب بالوقت، نعيد بسؤال جديد.'); return true; }
    if (r.answers.size < 2) { cancelRound(room, 'ما وصلت أجوبة كافية، نعيد بسؤال جديد.'); return true; }
    r.order = [...r.ids];
    for (let i = r.order.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [r.order[i], r.order[j]] = [r.order[j], r.order[i]]; }
    room.voids = 0;
    startTurns(room, [...r.order]);
    return true;
  }
  if (room.phase === 'talk') {
    const ready = on.filter((p) => r.ready.has(p.id)).length;
    if (!force && !(on.length && ready > on.length / 2)) return false;
    setPhase(room, 'vote', room.opts.vote * 1000);
    return true;
  }
  if (room.phase === 'vote') {
    if (!force && on.some((p) => !r.votes.has(p.id))) return false;
    score(room);
    return true;
  }
  return false;
}
/** من كشف الدخيل يأخذ نقطة. والدخيل يأخذ نقطتين إن لم يكن وحده صاحب أكثر الأصوات. */
function score(room) {
  const r = room.round;
  const count = {};
  for (const v of r.votes.values()) count[v] = (count[v] || 0) + 1;
  const got = count[r.odd] || 0;
  r.caught = got > 0 && Object.entries(count).every(([id, n]) => id === r.odd || n < got);
  const give = (id, n) => { const p = byId(room, id); if (p) { p.score += n; r.points[id] = n; } };
  for (const [id, v] of r.votes) if (v === r.odd && id !== r.odd) give(id, 1);
  if (!r.caught) give(r.odd, 2);
  setPhase(room, 'result', RESULT_MS);
}

// ------------------------------------------------------------------ الحارس

function here(p) { p.seenAt = now(); p.check = 0; p.afk = 0; }

function absent(room, p) {
  if (room.mode !== 'mafia' || !room.round || !mafia.playing(room) || !room.round.alive.has(p.id)) return false;
  mafia.drop(room, p.id);
  return true;
}
function patrol(room, t) {
  let changed = false;
  for (const w of [...room.waiting]) if (t - w.at > WAIT_MS) { refuse(room, w, 'لم يرد المضيف على طلبك. جرّب مرة ثانية.'); changed = true; }
  for (const p of [...room.players]) {
    if (!p.connected) {
      if (t - p.goneAt > SEAT_GRACE) { removePlayer(room, p); changed = true; }
      else if (!p.gone && t - p.goneAt > GONE_MS) { p.gone = true; log(room, `${p.name} غير متصل`); if (!turnCheck(room)) settle(room); changed = true; }
      else if (t - p.goneAt > DROP_MS && absent(room, p)) changed = true;
    } else if (p.check && t >= p.check) {
      p.check = 0;
      p.afk = t;
      log(room, `${p.name} لا يرد (AFK)`);
      if (!turnCheck(room)) settle(room);
      changed = true;
    } else if (!p.check && !p.afk && room.guard.idle && t - p.seenAt > room.guard.idle * 60_000) {
      p.check = t + CHECK_MS;
      emit(room, 'fx', { kind: 'check' }, p.id);
      changed = true;
    } else if (p.afk && t - p.afk > DROP_MS && absent(room, p)) {
      changed = true;
    } else if (p.afk && room.guard.kick && !p.host && t - p.afk > AFK_KICK_MS) {
      expel(room, p, 'بقي AFK', false);
      changed = true;
    }
  }
  return changed;
}

const idle = (room) => ['lobby', 'end'].includes(room.phase);
/** هل يصل صوت a إلى b الآن؟ hears(room, a, a) تعني: هل يُسمح له بالكلام أصلًا. */
function hears(room, a, b) {
  // hold: السيرفر أُعيد للتو والمتكلم في طريق عودته، فلا نقطع صوته المباشر
  if (!a || !b || !(a.connected || a.hold > now())) return false;
  if (a.free && a.free.talk) return true; // أعطته الإدارة حق الكلام دائمًا
  if (a.silenced || a.afk) return false;
  if (idle(room) || !room.round) return true;
  const { phase } = room;
  if (room.mode === 'mafia') {
    if (phase === 'turns' && room.round.alive.has(a.id)) return speaker(room) === a.id;
    return mafia.hears(room, a.id, b.id);
  }
  if (phase === 'turns') return speaker(room) === a.id;
  if (room.mode === 'bomb') return true;
  // الدوبلاج: صمت تام وقت التسجيل، والضحك مسموح وقت العرض إلا إن كتمه المضيف
  if (room.mode === 'dub') return phase !== 'act' && !(phase === 'read' && room.opts.quiet);
  if (phase === 'act') return room.mode === 'draw' ? party.mayTalk(room, a.id) : speaker(room) === a.id || !room.opts.quiet;
  if (phase === 'roles') return false;
  if (party.openVote(room)) return true;
  return !(room.opts.quiet && (phase === 'write' || phase === 'vote'));
}
/** وصف حال مايكه الآن، تعرضه الواجهة في سطر واحد. */
function voiceState(room, p) {
  if (p.free && p.free.talk) return 'free';
  if (p.silenced) return 'muted';
  if (!hears(room, p, p)) return room.mode === 'mafia' && room.phase !== 'night' && room.round.hush === p.id ? 'hush' : ['turns', 'last'].includes(room.phase) || (room.phase === 'act' && room.mode === 'taboo') ? 'wait' : 'closed';
  if (speaker(room) === p.id) return 'turn';
  if (room.mode === 'mafia' && mafia.playing(room)) {
    if (!room.round.alive.has(p.id)) return 'dead';
    if (room.phase === 'night') return 'mafia';
    if (room.phase === 'last') return 'turn';
  }
  return 'open';
}
function chatChannel(room, p) {
  if (p.free && p.free.chat) return 'all'; // والكتابة دائمًا، ويقرؤها الكل
  if (idle(room) || !room.round) return 'all';
  if (room.mode === 'mafia') return mafia.chatChannel(room, p.id);
  if (['roles', 'act'].includes(room.phase)) return room.mode === 'bomb' ? 'all' : '';
  if (room.mode === 'dub') return 'all';
  if (party.openVote(room)) return 'all';
  return room.opts.quiet && ['write', 'vote'].includes(room.phase) ? '' : 'all';
}

// ------------------------------------------------------------------ الأوامر

/** يطبّق الإعدادات الصالحة فقط، ويرجع خطأ إن وُجد. */
function tune(mode, o, d) {
  const list = OPTS[mode];
  for (const k of Object.keys(list)) if (list[k].includes(d[k])) o[k] = d[k];
  for (const k of FLAGS[mode]) if (typeof d[k] === 'boolean') o[k] = d[k];
  if (mode === 'odd' && Array.isArray(d.cats)) {
    const cats = Object.keys(CATS).filter((c) => d.cats.includes(c));
    if (!cats.length) return err('اختر نوعًا واحدًا على الأقل.');
    o.cats = cats;
  }
  return null;
}
const hostActs = {
  start(room) { return idle(room) ? startGame(room) : null; },
  /** لعبة ثانية بنفس الفريق مباشرة، من النهاية أو من وسط لعبة. */
  next(room, p, d) { return has(MODES, d.mode) ? launch(room, d.mode) : null; },
  /** قائمة السهرة: ما يُلعب بعدها بالترتيب. */
  plan(room, p, d) {
    if (!Array.isArray(d.list) || d.list.length > PLAN_MAX) return err(`القائمة تتسع لـ ${PLAN_MAX} ألعاب.`);
    room.plan = d.list.filter((k) => has(MODES, k));
    return OK;
  },
  /** هل تبدأ اللعبة التالية وحدها بعد النتيجة؟ */
  auto(room, p, d) {
    room.auto = d.on === true;
    if (room.phase === 'end') room.endsAt = room.auto && upNext(room) ? now() + NEXT_MS : 0;
    return OK;
  },
  /** المضيف يتخطى ما بقي من وقت المرحلة. */
  skip(room) {
    if (room.pause) { thaw(room); return OK; }
    if (!room.round || idle(room)) return null;
    // المضيف لاعب أيضًا: لا يُنهي ليلًا أو تصويتًا يناسبه
    if (room.mode === 'mafia' && ['night', 'vote', 'last'].includes(room.phase)) return err('هذه المرحلة تنتهي وحدها.');
    if (room.phase === 'act' && room.mode === 'bomb') return err('القنبلة تنفجر وحدها.');
    if (room.phase !== 'result') { settle(room, true); return OK; }
    nextStep(room);
    return OK;
  },
  /** يرجع إلى البداية، وتُمسح النقاط. */
  lobby(room) {
    if (room.phase === 'lobby') return null;
    room.round = null;
    room.turn = null;
    room.no = 0;
    room.chat = room.chat.filter((m) => !m.ch || m.ch === 'all');
    for (const p of room.players) resync(room, p);
    for (const p of room.players) p.score = 0;
    setPhase(room, 'lobby');
    return OK;
  },
  mode(room, p, d) {
    if (room.phase !== 'lobby') return err('اللعبة تتغير قبل البداية فقط.');
    if (!has(MODES, d.mode) || d.mode === room.mode) return null;
    room.mode = d.mode;
    room.opts = room.all[d.mode];
    log(room, `اللعبة الآن: ${MODES[d.mode].name}`);
    return OK;
  },
  opts(room, p, d) {
    if (room.phase !== 'lobby') return err('الإعدادات تتغير قبل البداية فقط.');
    return tune(room.mode, room.opts, d) || OK;
  },
  /** الدوبلاج: كيف نوزع الأدوار حين لا يناسب العدد المشهد. */
  cast(room, p, d) { return room.mode === 'dub' && room.round ? party.dub.casting(room, d) : null; },
  lock(room, p, d) { room.locked = d.on === true; log(room, room.locked ? 'أقفل المضيف الروم' : 'فتح المضيف الروم'); return OK; },
  guard(room, p, d) {
    for (const k of ['device', 'everyone', 'kick', 'board']) if (typeof d[k] === 'boolean') room.guard[k] = d[k];
    if ([0, 3, 5, 10, 20].includes(d.idle)) room.guard.idle = d.idle;
    return OK;
  },
  admit(room, p, d) {
    const w = room.waiting.find((x) => x.id === d.id);
    if (!w) return null;
    if (d.accept !== true) { refuse(room, w, 'لم يوافق المضيف على دخولك.'); return OK; }
    const old = w.seat && byId(room, w.seat);
    if (old && old.connected) { refuse(room, w, 'رجع صاحب هذا الاسم. ادخل باسم آخر.'); return OK; }
    const no = old ? null : full(room, w);
    if (no) return no;
    room.waiting = room.waiting.filter((x) => x !== w);
    if (w.device) room.barred.delete(w.device);
    const player = old || addPlayer(room, w);
    if (old) { old.device = w.device; comeBack(room, old, {}); } else enlist(room, player);
    emit(room, '_door', { id: w.id, player });
    return OK;
  },
  mute(room, p, d) {
    const t = byId(room, d.id);
    if (!t || t.host) return null;
    t.silenced = d.on === true;
    emit(room, 'note', { text: t.silenced ? 'كتم المضيف صوتك.' : 'أُلغي كتم صوتك.' }, t.id);
    return OK;
  },
  kick(room, p, d) { const t = byId(room, d.id); return t && !t.host ? expel(room, t, 'بقرار المضيف') : null; },
  hand_over(room, p, d) {
    const t = byId(room, d.id);
    if (!t || t.host || !t.connected) return null;
    makeHost(room, t);
    return OK;
  }
};

const playerActs = {
  answer(room, p, d) {
    const r = room.round;
    if (room.phase !== 'write' || !r || !r.ids.includes(p.id) || d.round !== r.id) return null;
    if (party.takes(room)) return party.take(room, p, d, clean);
    if (r.kind === 'stop') return party.fill(room, p, Array.isArray(d.list) ? d.list.map((x) => clean(x, 24)) : [], d.done === true);
    let text = clean(d.text, 80);
    if (r.type === 'who') { if (!r.ids.includes(d.id)) return err('اختر واحدًا من اللاعبين.'); text = r.names.get(d.id); }
    if (r.type === 'num') {
      const n = Number(text.replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x660).replace('٫', '.'));
      if (!text || !Number.isFinite(n) || Math.abs(n) > 1e9) return err('اكتب رقمًا.');
      text = String(n);
    }
    if (!text) return err('اكتب جوابك.');
    const no = r.kind === 'fib' && party.badFib(room, text);
    if (no) return err(no);
    r.answers.set(p.id, text);
    settle(room);
    return OK;
  },
  ready(room, p, d) {
    const r = room.round;
    if (room.phase !== 'talk' || !r.ids.includes(p.id) || (r.alive && !r.alive.has(p.id))) return null;
    if (d.on === true) r.ready.add(p.id); else r.ready.delete(p.id);
    settle(room);
    return OK;
  },
  /** أنهى كلمته قبل وقتها. */
  pass(room, p) {
    if (room.phase === 'act') return party.pass(room, p);
    if (room.phase === 'last' && room.round.accused === p.id) { settle(room, true); return OK; }
    if (speaker(room) !== p.id) return null;
    nextTurn(room);
    return OK;
  },
  guess(room, p, d) { return party.is(room) && room.round ? party.guess(room, p, clean(d.text, 40)) : null; },
  ink(room, p, d) { return (room.phase === 'act' && room.mode === 'draw') || (room.phase === 'write' && room.mode === 'phone') ? party.ink(room, p, d) : null; },
  /** دخل أو أعاد فتح صفحته: تصله الرسمة كاملة. */
  inkall(room, p) { if (['draw', 'phone'].includes(room.mode) && room.round) emit(room, 'inkall', { round: room.round.id, ink: party.myInk(room, p) }, p.id); return null; },
  /** الدوبلاج: تسجيل جملة، ثم «خلّصت». */
  take(room, p, d) { return room.mode === 'dub' && room.round ? party.dub.take(room, p, d) : null; },
  fin(room, p, d) { return room.mode === 'dub' && room.round ? party.dub.done(room, p, d.on === true) : null; },
  burn(room, p) { return room.phase === 'act' ? party.burn(room, p) : null; },
  /** كل لاعب يقترح اللعبة القادمة، والمضيف يختار. */
  wish(room, p, d) {
    if (!idle(room) || !has(MODES, d.mode)) return null;
    if (room.wish.get(p.id) === d.mode) room.wish.delete(p.id); else room.wish.set(p.id, d.mode);
    return OK;
  },
  pick(room, p, d) { return room.mode === 'mafia' && room.round ? mafia.pick(room, p, d) : null; },
  vote(room, p, d) {
    if (room.mode === 'mafia') return room.round ? mafia.vote(room, p, d) : null;
    if (party.is(room)) return room.round ? party.vote(room, p, d) : null;
    const r = room.round;
    if (room.phase !== 'vote' || !r.ids.includes(p.id) || !r.ids.includes(d.id) || d.id === p.id) return null;
    r.votes.set(p.id, d.id);
    settle(room);
    return OK;
  },
  /** حركة على الجهاز أو كلام في المايك: صاحبه موجود، ولا نطلب منه ضغطة. */
  alive: (room, p) => playerActs.here(room, p),
  here(room, p) {
    if (!p.check && !p.afk) return null;
    if (p.afk) log(room, `عاد ${p.name}`);
    here(p);
    enlist(room, p);
    return OK;
  },
  /** رد بصورة يظهر فوق وجهه، ولمن يحق له أن يقرأ رسالته الآن فقط. */
  react(room, p, d) {
    const ch = chatChannel(room, p);
    if (!ch || gagged(p) || !Number.isInteger(d.n) || d.n < 0 || d.n > 999 || now() - (p.reactAt || 0) < 900) return null;
    p.reactAt = now();
    emit(room, 'react', { id: p.id, n: d.n }, (x) => canRead(room, x, ch));
    return null;
  },
  /** ساوند بورد: رقم صوت من القائمة، أو صوت قصير رفعه اللاعب من جهازه. */
  sound(room, p, d) {
    const ch = chatChannel(room, p);
    const own = typeof d.own === 'string' ? d.own : '';
    if (!ch || gagged(p) || p.afk) return null;
    if (room.guard.board === false) return err('أوقف المضيف الساوند بورد.');
    if (own ? own.length > 210_000 || !/^data:audio\/[\w.+-]{2,20}(;codecs=[\w.]+)?;base64,[A-Za-z0-9+/=]+$/.test(own) : !Number.isInteger(d.n) || d.n < 0 || d.n >= SOUNDS) return null;
    const t = now();
    if (t < (p.soundAt || 0) || t - (room.soundAt || 0) < 350) return null;
    p.soundAt = t + (own ? 5000 : 1600);
    room.soundAt = t;
    emit(room, 'sound', { id: p.id, name: p.name, ...(own ? { own, label: clean(d.label, 20) } : { n: d.n }) }, (x) => canRead(room, x, ch));
    return null;
  },
  mic(room, p, d) {
    if (p.mic === (d.on === true)) return null;
    p.mic = d.on === true;
    return OK;
  },
  style(room, p, d) {
    if (p.locked) return err('شكلك مثبّت من الإدارة.');
    restyle(p, d);
    return OK;
  },
  chat(room, p, d) {
    let text = clean(d.text, 300);
    // رابط من giphy.com يتحول إلى صورة متحركة. لا نقبل روابط من أي موقع آخر.
    const link = /^https?:\/\/(?:[\w-]+\.)?giphy\.com\/(?:gifs\/|media\/|embed\/|clips\/)?(?:[^\s?#]*[-/])?([A-Za-z0-9]{8,40})(?:\/[\w.-]*|\.(?:gif|webp|mp4))?(?:[?#]\S*)?$/.exec(text);
    const gif = typeof d.gif === 'string' && /^[A-Za-z0-9]{8,40}$/.test(d.gif) ? d.gif : link ? link[1] : '';
    if (gif) text = '';
    if (!text && !gif) return null;
    if (gagged(p)) return err('كتم المضيف صوتك.');
    const ch = chatChannel(room, p);
    if (!ch) return err('المحادثة مقفلة في هذه المرحلة.');
    post(room, { by: p.id, name: p.name, color: p.color, text, ch, ...(gif ? { gif } : {}) });
    return null;
  }
};

/**
 * تحديث الموقع وسط اللعب: يتوقف الوقت من لحظة التسليم حتى يرجع كل من كان موجودًا (أو 12 ثانية)،
 * ثم يكمل من حيث وقف، فلا يضيع على أحد دور ولا تصويت وهو يعيد فتح صفحته.
 */
const RESUME_MS = 12_000;
const FREE = ['chat', 'mic', 'here', 'react', 'sound', 'inkall', 'style', 'skip']; // ما يُسمح به أثناء الانتظار
function freeze(room, at) {
  // ومن انتقل قبل الروم بلحظات عائد أيضًا
  const ids = room.players.filter((p) => p.connected || (p.goneAt && at - p.goneAt < 5000)).map((p) => p.id);
  if (idle(room) || !room.round || !ids.length) { room.pause = null; return; }
  room.pause = { at: room.pause ? room.pause.at : at, until: now() + RESUME_MS, ids };
}
const missing = (room) => room.players.filter((p) => room.pause.ids.includes(p.id) && !p.connected);
function thaw(room) {
  const gap = now() - room.pause.at;
  room.pause = null;
  if (room.endsAt) room.endsAt += gap;
  if (room.round.at) room.round.at += gap; // بداية ليل المافيا
}

function act(room, p, type, d) {
  if (room.pause && !FREE.includes(type)) return null;
  room.activeAt = now();
  p.seenAt = now();
  if (has(playerActs, type)) return playerActs[type](room, p, d);
  if (!has(hostActs, type)) return null;
  return p.host ? hostActs[type](room, p, d) : err('هذا للمضيف فقط.');
}

// ------------------------------------------------------------------ الإدارة

const picUrl = (room, p) => (p.pic ? `/p/${room.code}/${p.id}/${p.pic.v}` : '');
const adminList = () => [...rooms.values()].map((r) => ({
  code: r.code, phase: PHASES[r.phase],
  players: r.players.map((p) => ({ id: p.id, tid: p.tid, name: p.name, host: p.host, look: p.look, color: p.color, frame: p.frame, title: p.title, pic: picUrl(r, p), locked: p.locked, on: p.connected, silenced: p.silenced, free: p.free || {} }))
}));
const adminActs = {
  edit(room, t, d) {
    const name = clean(d.name, 20) || t.name;
    if (room.players.some((p) => p !== t && p.name === name)) return err('هذا الاسم مستخدم في الروم.');
    t.name = name;
    if (room.round && room.round.names.has(t.id)) room.round.names.set(t.id, name);
    restyle(t, d);
    t.title = clean(d.title, 24);
    t.locked = d.lock === true;
    emit(room, 'identity', { name, look: t.look, color: t.color, frame: t.frame, pic: t.pic ? `data:${t.pic.type};base64,${t.pic.data.toString('base64')}` : null }, t.id);
    return OK;
  },
  kick: (room, t) => expel(room, t, 'بقرار الإدارة'),
  /** صلاحية الكلام أو الكتابة في كل وقت، حتى وقت الصمت. */
  free(room, t, d) {
    t.free = { talk: d.talk === true, chat: d.chat === true };
    return OK;
  },
  mute(room, t, d) { t.silenced = d.on === true; return OK; },
  host(room, t) {
    if (t.host || !t.connected) return err('هذا الشخص غير متصل أو هو المضيف أصلًا.');
    makeHost(room, t);
    return OK;
  }
};
function adminDo(room, op, d) {
  if (op === 'say') { const text = clean(d.text, 160); if (text) emit(room, 'fx', { kind: 'announce', text }); return OK; }
  if (op === 'close') {
    for (const p of room.players) emit(room, 'kicked', { why: 'أغلقت الإدارة الروم' }, p.id);
    for (const w of [...room.waiting]) refuse(room, w, 'أُغلق الروم.');
    room.players = [];
    rooms.delete(room.code);
    return OK;
  }
  if (op === 'skip') return hostActs.skip(room) || err('لا شيء لتخطيه الآن.');
  const t = byId(room, d.id);
  return t && has(adminActs, op) ? adminActs[op](room, t, d) : err('لم يعد هذا الشخص في الروم.');
}

// ------------------------------------------------------------------ الدورة والعرض

function disconnect(room, p) { Object.assign(p, { connected: false, goneAt: now(), mic: false, check: 0, afk: 0 }); }
function leave(room, p) { log(room, `غادر ${p.name}`); removePlayer(room, p); }

/** نبضة كل ثانية. ترجع true إذا تغيرت الحالة. */
function tick(room) {
  const t = now();
  if (room.pause) {
    if (room.round && !idle(room) && missing(room).length && t < room.pause.until) return false;
    if (room.round) thaw(room); else room.pause = null;
    patrol(room, t);
    return true;
  }
  let changed = patrol(room, t);
  if (room.endsAt && room.endsAt <= t && room.players.some((p) => p.connected)) {
    if (room.phase === 'result') nextStep(room);
    else if (room.phase === 'end') { room.endsAt = 0; const k = upNext(room); if (k) launch(room, k); } else settle(room, true);
    changed = true;
  } else if (room.phase === 'night' && settle(room)) changed = true; // أنهى الكل أفعالهم
  const host = hostOf(room);
  if (host && !host.connected && t - host.goneAt > HOST_GRACE) {
    const next = room.players.find(present);
    if (next) { makeHost(room, next); changed = true; }
  }
  return changed;
}

function view(room, me) {
  const r = room.round;
  const { phase } = room;
  const maf = room.mode === 'mafia' && !!r;
  const fun = !!r && party.is(room);
  const mine = !!r && r.ids.includes(me.id);
  const done = (p) => !!r && ((phase === 'write' && r.answers.has(p.id)) || (phase === 'talk' && r.ready.has(p.id)) || (phase === 'vote' && r.votes.has(p.id)) || (phase === 'act' && ((!!r.got && r.got.includes(p.id)) || (r.kind === 'dub' && r.ready.has(p.id)))));
  return {
    now: room.pause ? room.pause.at : now(), pause: room.pause ? missing(room).map((p) => p.name) : null, code: room.code, mode: room.mode, phase, endsAt: phase === 'act' && room.mode === 'bomb' ? 0 : room.endsAt, no: room.no, opts: room.opts, locked: room.locked, turn: speaker(room),
    turnsLeft: phase === 'turns' && room.turn ? room.turn.list.length - room.turn.i - 1 : 0,
    players: room.players.map((p) => ({
      id: p.id, tid: p.tid, num: p.num, name: p.name, host: p.host, look: p.look, color: p.color, frame: p.frame, title: p.title, pic: picUrl(room, p),
      on: p.connected, mic: p.mic, speak: hears(room, p, me), silenced: p.silenced, afk: !!p.afk, net: p.net, score: p.score, wins: p.wins || 0,
      in: !!r && r.ids.includes(p.id), done: done(p),
      ...(maf ? { alive: r.alive.has(p.id), role: mafia.seesRole(room, me.id, p.id) ? r.roles.get(p.id) : '' } : {})
    })),
    wish: idle(room) ? [...room.wish].map(([id, mode]) => ({ id, mode })) : [],
    plan: room.plan, auto: room.auto, next: phase === 'end' ? room.next : [], up: phase === 'end' ? upNext(room) : '',
    round: maf ? mafia.view(room, me) : fun ? party.view(room) : r && oddView(room, r),
    guard: me.host ? room.guard : null,
    waiting: me.host ? room.waiting.map((w) => ({ id: w.id, name: w.name, look: w.look, why: w.why })) : [],
    me: {
      free: me.free || null, id: me.id, host: me.host, locked: me.locked, check: me.check, afk: !!me.afk, in: mine, hear: true,
      speak: hears(room, me, me), voice: voiceState(room, me), chat: gagged(me) ? '' : chatChannel(room, me),
      to: room.players.filter((p) => p !== me && hears(room, me, p)).map((p) => p.id), // من يُرسل إليه صوتي أصلًا
      ready: mine && r.ready.has(me.id), vote: (mine && r.votes.get(me.id)) || '',
      ...(maf ? mafia.mine(room, me) : fun ? party.mine(room, me) : { question: mine && !(phase === 'result' && r.void) ? (me.id === r.odd ? r.other : r.main) : '', answer: (mine && r.answers.get(me.id)) || '' })
    }
  };
}
function oddView(room, r) {
  const { phase } = room;
  const shown = ['turns', 'talk', 'vote', 'result'].includes(phase) && !r.void;
  const over = phase === 'result';
  return {
    id: r.id, kind: 'odd', type: r.type, void: over ? r.void : '',
    question: over || (shown && room.opts.show) ? r.main : '',
    answers: shown ? r.order.filter((id) => r.ids.includes(id)).map((id) => ({ id, name: r.names.get(id), text: r.answers.get(id) || '' })) : [],
    ...(over && !r.void ? { odd: r.odd, oddName: r.names.get(r.odd), other: r.other, caught: r.caught, points: r.points, votes: [...r.votes].map(([by, to]) => ({ by, to, name: r.names.get(by) })) } : {})
  };
}

/** غرفة وصلت من نسخة أقدم لا تعرف المافيا. */
function adopt(room) {
  if (room.all) {
    for (const [mode, d] of Object.entries(defaults())) {
      const old = room.all[mode] || (room.all[mode] = {});
      // دور جديد لم يختره مضيف الغرفة القديمة: لا يدخل لعبته وحده
      for (const [k, v] of Object.entries(d)) if (old[k] === undefined) old[k] = Object.keys(old).length && k === 'sheikh' ? false : v;
    }
    if (room.round && room.round.kind === 'mafia') mafia.adopt(room.round);
    room.wish = room.wish || new Map();
    sitting(room);
    room.queue = room.queue || [];
    return;
  }
  const all = defaults();
  Object.assign(all.odd, room.opts, { turn: 0 });
  Object.assign(room, { mode: 'odd', all, opts: all.odd, turn: null, voids: 0, queue: [], wish: new Map() });
  sitting(room);
}
/** ما أضافه نظام السهرة، ومهلة لمن يعيد فتح صفحته قبل أن تبدأ التالية. */
function sitting(room) {
  if (!room.plan) Object.assign(room, { plan: [], auto: true, played: {}, next: [] });
  if (room.phase !== 'end') return;
  if (!room.next.length) room.next = suggest(room);
  if (room.endsAt) room.endsAt = Math.max(room.endsAt, now() + 15_000);
}
function sweep() {
  const t = now();
  for (const room of rooms.values()) if (!room.players.some((p) => p.connected) && t - room.activeAt > 30 * 60_000) rooms.delete(room.code);
}

/** رسمة من «تلفون خربان» في الجولة الحالية. */
const art = (code, id) => { const room = rooms.get(code); return room ? party.art(room, id) : ''; };

/** تسجيل دوبلاج برقمه. */
const pcm = (code, id) => { const room = rooms.get(code); return room && room.mode === 'dub' ? party.dub.pcm(room, id) : null; };
module.exports = { art, pcm, CLIPS: makeParty.CLIPS, rooms, PHASES, MODES, GROUPS, PLAN_MAX, DEFS: defaults(), OPTS, FLAGS, SOUNDS, ROLES: makeMafia.ROLES, TEAMS: makeMafia.TEAMS, mafiaCount: makeMafia.mafiaCount, CATS, MAX, createRoom, joinRoom, cancelWait, act, disconnect, leave, tick, view, history, hears, adopt, freeze, sweep, adminList, adminDo };
