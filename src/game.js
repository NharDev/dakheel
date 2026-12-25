'use strict';
/**
 * منطق «مين الدخيل»: الغرف واللاعبون والجولات. لا يعرف شيئًا عن الشبكة.
 * كل ما يخص الدخيل يبقى هنا حتى مرحلة النتيجة: view() هي الباب الوحيد لما يراه كل لاعب.
 */
const crypto = require('crypto');
const { CATS, ALL } = require('./questions');

const PHASES = { lobby: 'قبل البداية', write: 'الكتابة', talk: 'النقاش', vote: 'التصويت', result: 'النتيجة', end: 'النتيجة النهائية' };
/** القيم المسموحة لكل إعداد، والأولى في DEFAULTS. الصفر في النقاش: بلا وقت. */
const OPTS = { rounds: [3, 5, 8, 12], write: [30, 60, 90], talk: [60, 120, 180, 0], vote: [20, 30, 60] };
const DEFAULTS = { rounds: 5, write: 60, talk: 120, vote: 30, show: true, quiet: true, cats: Object.keys(CATS) };

const MIN = 3;
const MAX = 12;
const MAX_ROOMS = 500;
const RESULT_MS = 25_000;
const VOID_MS = 8000;
const HOST_GRACE = 45_000;
const SEAT_GRACE = 10 * 60_000;
const CHECK_MS = 45_000; // مهلة الرد على «هل أنت هنا؟»
const GONE_MS = 15_000; // انقطاع أطول من هذا يُحسب غيابًا
const WAIT_MS = 3 * 60_000; // أطول انتظار على الباب
const AFK_KICK_MS = 5 * 60_000;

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
const lookOf = (n) => (Number.isInteger(n) && n >= 0 && n < 1e6 ? n : crypto.randomInt(1e5));
const deviceOf = (d) => (/^[a-f0-9]{32}$/.test(d.device) ? d.device : '');
const byId = (room, id) => room.players.find((p) => p.id === id);
const hostOf = (room) => room.players.find((p) => p.host);
const present = (p) => p.connected && !p.afk;

function emit(room, type, payload, only) { room.out.push({ type, payload, only }); }
function post(room, m) {
  const full = { id: uid(4), at: now(), ...m };
  room.chat.push(full);
  if (room.chat.length > 300) room.chat.shift();
  emit(room, 'chat', full);
}
const log = (room, text) => post(room, { sys: true, text });
const history = (room) => ({ chat: room.chat });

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
    seenAt: now(), check: 0, afk: 0, gone: false, net: 0, connected: true, goneAt: 0, hold: 0, mic: false, silenced: false, score: 0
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
    code: newCode(), phase: 'lobby', endsAt: 0, no: 0, round: null, used: [], opts: { ...DEFAULTS, cats: [...DEFAULTS.cats] },
    players: [], nextNum: 1, locked: false, chat: [],
    // الحارس: حساب واحد لكل جهاز، موافقة على كل دخول، دقائق الخمول قبل السؤال، إخراج من يبقى AFK
    guard: { device: true, everyone: false, idle: 10, kick: false }, waiting: [], barred: new Set(),
    activeAt: now(), out: []
  };
  rooms.set(room.code, room);
  return { room, player: addPlayer(room, ask) };
}
function comeBack(room, p, d) {
  Object.assign(p, { hold: 0, mic: d.mic === true, connected: true, goneAt: 0, gone: false, net: 0 });
  here(p);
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
  const mine = twins.find((p) => !p.connected && p.name === ask.name);
  if (mine) return comeBack(room, mine, d);
  if (room.locked) return err('الروم مقفل الآن.');
  const no = full(room, ask);
  if (no) return no;
  let why = '';
  if (ask.device && room.barred.has(ask.device)) why = 'أُخرج من هذا الروم سابقًا';
  else if (room.guard.device && twins.length) why = `نفس جهاز ${twins[0].name}`;
  else if (room.guard.device && !ask.device) why = 'جهازه غير معروف';
  else if (room.guard.everyone) why = 'الدخول بموافقتك';
  if (!why) return { room, player: addPlayer(room, ask) };
  if (room.waiting.length >= 20 || (ask.device && room.waiting.filter((w) => w.device === ask.device).length >= 2)) return err('طلبات الدخول كثيرة الآن، انتظر رد المضيف.');
  const w = { ...ask, id: uid(5), why, at: now() };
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
  if (!r || !['write', 'talk', 'vote'].includes(room.phase) || !r.ids.includes(p.id)) return;
  if (r.odd === p.id) return cancelRound(room, 'خرج الدخيل من الروم، فأُلغيت الجولة.');
  r.ids = r.ids.filter((id) => id !== p.id);
  r.answers.delete(p.id);
  r.votes.delete(p.id);
  r.ready.delete(p.id);
  for (const [k, v] of r.votes) if (v === p.id) r.votes.delete(k);
  if (r.ids.length < MIN) return cancelRound(room, 'لم يبقَ عدد كافٍ من اللاعبين.');
  settle(room);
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
  emit(room, 'fx', { kind: phase });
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
  setPhase(room, 'result', VOID_MS);
}
function nextStep(room) {
  const r = room.round;
  if (r && r.void) return startRound(room, true);
  if (room.no >= room.opts.rounds) return setPhase(room, 'end');
  return startRound(room);
}
/** ينقل الجولة إلى ما بعدها إذا أنهى كل الحاضرين ما عليهم، أو إذا انتهى الوقت (force). */
function settle(room, force) {
  const r = room.round;
  const on = r ? r.ids.map((id) => byId(room, id)).filter((p) => p && present(p)) : [];
  if (room.phase === 'write') {
    if (!force && on.some((p) => !r.answers.has(p.id))) return false;
    if (!r.answers.has(r.odd)) { cancelRound(room, 'واحد مهم ما جاوب بالوقت، نعيد بسؤال جديد.'); return true; }
    if (r.answers.size < 2) { cancelRound(room, 'ما وصلت أجوبة كافية، نعيد بسؤال جديد.'); return true; }
    r.order = [...r.ids];
    for (let i = r.order.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [r.order[i], r.order[j]] = [r.order[j], r.order[i]]; }
    setPhase(room, 'talk', room.opts.talk * 1000);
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

function patrol(room, t) {
  let changed = false;
  for (const w of [...room.waiting]) if (t - w.at > WAIT_MS) { refuse(room, w, 'لم يرد المضيف على طلبك. جرّب مرة ثانية.'); changed = true; }
  for (const p of [...room.players]) {
    if (!p.connected) {
      if (t - p.goneAt > SEAT_GRACE) { removePlayer(room, p); changed = true; }
      else if (!p.gone && t - p.goneAt > GONE_MS) { p.gone = true; log(room, `${p.name} غير متصل`); settle(room); changed = true; }
    } else if (p.check && t >= p.check) {
      p.check = 0;
      p.afk = t;
      log(room, `${p.name} لا يرد (AFK)`);
      settle(room);
      changed = true;
    } else if (!p.check && !p.afk && room.guard.idle && t - p.seenAt > room.guard.idle * 60_000) {
      p.check = t + CHECK_MS;
      emit(room, 'fx', { kind: 'check' }, p.id);
      changed = true;
    } else if (p.afk && room.guard.kick && !p.host && t - p.afk > AFK_KICK_MS) {
      expel(room, p, 'بقي AFK', false);
      changed = true;
    }
  }
  return changed;
}

function canSpeak(room, p) {
  // hold: السيرفر أُعيد للتو والمتكلم في طريق عودته، فلا نقطع صوته المباشر
  if (!p || !(p.connected || p.hold > now()) || p.silenced || p.afk) return false;
  return !(room.phase === 'write' && room.opts.quiet);
}
const canHear = () => true;

// ------------------------------------------------------------------ الأوامر

const hostActs = {
  start(room) { return room.phase === 'lobby' ? startRound(room) : null; },
  /** المضيف يتخطى ما بقي من وقت المرحلة. */
  skip(room) {
    if (['write', 'talk', 'vote'].includes(room.phase)) { settle(room, true); return OK; }
    if (room.phase === 'result') { nextStep(room); return OK; }
    return null;
  },
  /** يرجع إلى البداية، وتُمسح النقاط. */
  lobby(room) {
    if (room.phase === 'lobby') return null;
    room.round = null;
    room.no = 0;
    for (const p of room.players) p.score = 0;
    setPhase(room, 'lobby');
    return OK;
  },
  opts(room, p, d) {
    if (room.phase !== 'lobby') return err('الإعدادات تتغير قبل البداية فقط.');
    for (const k of Object.keys(OPTS)) if (OPTS[k].includes(d[k])) room.opts[k] = d[k];
    for (const k of ['show', 'quiet']) if (typeof d[k] === 'boolean') room.opts[k] = d[k];
    if (Array.isArray(d.cats)) {
      const cats = Object.keys(CATS).filter((c) => d.cats.includes(c));
      if (!cats.length) return err('اختر نوعًا واحدًا على الأقل.');
      room.opts.cats = cats;
    }
    return OK;
  },
  lock(room, p, d) { room.locked = d.on === true; log(room, room.locked ? 'أقفل المضيف الروم' : 'فتح المضيف الروم'); return OK; },
  guard(room, p, d) {
    for (const k of ['device', 'everyone', 'kick']) if (typeof d[k] === 'boolean') room.guard[k] = d[k];
    if ([0, 3, 5, 10, 20].includes(d.idle)) room.guard.idle = d.idle;
    return OK;
  },
  admit(room, p, d) {
    const w = room.waiting.find((x) => x.id === d.id);
    if (!w) return null;
    if (d.accept !== true) { refuse(room, w, 'لم يوافق المضيف على دخولك.'); return OK; }
    const no = full(room, w);
    if (no) return no;
    room.waiting = room.waiting.filter((x) => x !== w);
    if (w.device) room.barred.delete(w.device);
    emit(room, '_door', { id: w.id, player: addPlayer(room, w) });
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
    if (room.phase !== 'write' || !r.ids.includes(p.id) || d.round !== r.id) return null;
    let text = clean(d.text, 80);
    if (r.type === 'who') { if (!r.ids.includes(d.id)) return err('اختر واحدًا من اللاعبين.'); text = r.names.get(d.id); }
    if (r.type === 'num') {
      const n = Number(text.replace(/[٠-٩]/g, (c) => c.charCodeAt(0) - 0x660).replace('٫', '.'));
      if (!text || !Number.isFinite(n) || Math.abs(n) > 1e9) return err('اكتب رقمًا.');
      text = String(n);
    }
    if (!text) return err('اكتب جوابك.');
    r.answers.set(p.id, text);
    settle(room);
    return OK;
  },
  ready(room, p, d) {
    const r = room.round;
    if (room.phase !== 'talk' || !r.ids.includes(p.id)) return null;
    if (d.on === true) r.ready.add(p.id); else r.ready.delete(p.id);
    settle(room);
    return OK;
  },
  vote(room, p, d) {
    const r = room.round;
    if (room.phase !== 'vote' || !r.ids.includes(p.id) || !r.ids.includes(d.id) || d.id === p.id) return null;
    r.votes.set(p.id, d.id);
    settle(room);
    return OK;
  },
  /** حركة على الجهاز. الكلام في المايك يكفي وحده جوابًا على سؤال الحارس. */
  alive(room, p, d) {
    if (d.talk !== true || !(p.check || p.afk)) return null;
    here(p);
    return OK;
  },
  here(room, p) {
    if (!p.check && !p.afk) return null;
    if (p.afk) log(room, `عاد ${p.name}`);
    here(p);
    return OK;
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
    const text = clean(d.text, 300);
    if (!text) return null;
    if (p.silenced) return err('كتم المضيف صوتك.');
    if (room.phase === 'write' && room.opts.quiet) return err('المحادثة تقف وقت الكتابة.');
    post(room, { by: p.id, name: p.name, color: p.color, text });
    return null;
  }
};

function act(room, p, type, d) {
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
  players: r.players.map((p) => ({ id: p.id, tid: p.tid, name: p.name, host: p.host, look: p.look, color: p.color, frame: p.frame, title: p.title, pic: picUrl(r, p), locked: p.locked, on: p.connected }))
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
  const t = byId(room, d.id);
  return t && has(adminActs, op) ? adminActs[op](room, t, d) : err('لم يعد هذا الشخص في الروم.');
}

// ------------------------------------------------------------------ الدورة والعرض

function disconnect(room, p) { Object.assign(p, { connected: false, goneAt: now(), mic: false, check: 0, afk: 0 }); }
function leave(room, p) { log(room, `غادر ${p.name}`); removePlayer(room, p); }

/** نبضة كل ثانية. ترجع true إذا تغيرت الحالة. */
function tick(room) {
  const t = now();
  let changed = patrol(room, t);
  if (room.endsAt && room.endsAt <= t && room.players.some((p) => p.connected)) {
    if (room.phase === 'result') nextStep(room); else settle(room, true);
    changed = true;
  }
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
  const shown = ['talk', 'vote', 'result'].includes(phase) && r && !r.void;
  const over = phase === 'result' && r;
  const mine = !!r && r.ids.includes(me.id);
  return {
    now: now(), code: room.code, phase, endsAt: room.endsAt, no: room.no, opts: room.opts, locked: room.locked,
    players: room.players.map((p) => ({
      id: p.id, tid: p.tid, num: p.num, name: p.name, host: p.host, look: p.look, color: p.color, frame: p.frame, title: p.title, pic: picUrl(room, p),
      on: p.connected, mic: p.mic, speak: canSpeak(room, p), silenced: p.silenced, afk: !!p.afk, net: p.net, score: p.score,
      in: !!r && r.ids.includes(p.id),
      done: !!r && ((phase === 'write' && r.answers.has(p.id)) || (phase === 'talk' && r.ready.has(p.id)) || (phase === 'vote' && r.votes.has(p.id)))
    })),
    round: r && {
      id: r.id, type: r.type, void: over ? r.void : '',
      question: over || (shown && room.opts.show) ? r.main : '',
      answers: shown ? r.order.filter((id) => r.ids.includes(id)).map((id) => ({ id, name: r.names.get(id), text: r.answers.get(id) || '' })) : [],
      ...(over && !r.void ? { odd: r.odd, oddName: r.names.get(r.odd), other: r.other, caught: r.caught, points: r.points, votes: [...r.votes].map(([by, to]) => ({ by, to, name: r.names.get(by) })) } : {})
    },
    guard: me.host ? room.guard : null,
    waiting: me.host ? room.waiting.map((w) => ({ id: w.id, name: w.name, look: w.look, why: w.why })) : [],
    me: {
      id: me.id, host: me.host, locked: me.locked, check: me.check, afk: !!me.afk, speak: canSpeak(room, me), hear: true, in: mine,
      question: mine && !(over && r.void) ? (me.id === r.odd ? r.other : r.main) : '', answer: (mine && r.answers.get(me.id)) || '', vote: (mine && r.votes.get(me.id)) || '', ready: mine && r.ready.has(me.id)
    }
  };
}

function sweep() {
  const t = now();
  for (const room of rooms.values()) if (!room.players.some((p) => p.connected) && t - room.activeAt > 30 * 60_000) rooms.delete(room.code);
}

module.exports = { rooms, PHASES, OPTS, CATS, MIN, MAX, createRoom, joinRoom, cancelWait, act, disconnect, leave, tick, view, history, canSpeak, canHear, sweep, adminList, adminDo };
