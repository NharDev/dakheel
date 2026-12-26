'use strict';
/**
 * منطق المافيا. الدورة: الأدوار، ثم [ليل، صباح، كلام بالدور، نقاش، تصويت، كلمة أخيرة، قرار] حتى يفوز فريق.
 * لا يخرج دور أحد من هنا إلا عبر seesRole()، ولا نتيجة الشيخ والمتعقّب إلا عبر mine().
 */
const crypto = require('crypto');

const ROLES = {
  mafia: 'مافيا', godfather: 'الزعيم', silencer: 'الكاتم', framer: 'الملفّق',
  citizen: 'مواطن', sheikh: 'الشيخ', doctor: 'طبيب', lawyer: 'المحامي', sniper: 'قناص', bodyguard: 'الحارس',
  blocker: 'المعطّل', tracker: 'المتعقّب', medium: 'الوسيط', mayor: 'العمدة', hunter: 'الصياد', twin: 'التوأم',
  jester: 'المهرّج', killer: 'السفّاح'
};
/** فريق كل دور. solo: يلعب لنفسه. */
const TEAMS = Object.fromEntries(Object.keys(ROLES).map((k) => [k, ['mafia', 'godfather', 'silencer', 'framer'].includes(k) ? 'mafia' : ['jester', 'killer'].includes(k) ? 'solo' : 'town']));
/** ما يختاره المضيف. المافيا وحدها إجبارية، والمواطن يملأ ما بقي من المقاعد. */
const EXTRA = Object.keys(ROLES).filter((k) => !['mafia', 'citizen'].includes(k));
const SEATS = { twin: 2 };
const MIN = 5;
const ROLES_MS = 9000;
const MORNING_MS = 9000;
const OUT_MS = 7500;
const NIGHT_MIN_MS = 8000; // لا ينتهي الليل أسرع من هذا، فلا تفضح السرعة من له دور
const ACTORS = ['sheikh', 'doctor', 'lawyer', 'bodyguard', 'blocker', 'tracker', 'hunter', 'killer'];
const NO_REPEAT = ['doctor', 'lawyer', 'blocker', 'silencer']; // لا يختار نفس الشخص ليلتين وراء بعض

const uid = () => crypto.randomBytes(4).toString('hex');
const any = (a) => a[crypto.randomInt(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** عدد فريق المافيا: تلقائي أو كما اختار المضيف، ويبقى دائمًا أقل من نصف اللاعبين. */
const mafiaCount = (n, want) => Math.max(1, Math.min(want || (n < 7 ? 1 : n < 11 ? 2 : 3), Math.floor((n - 1) / 2)));
/** الأدوار الموزعة لعدد n. إن اختار المضيف أدوارًا أكثر من المقاعد نأخذ منها بالقرعة. */
function deckFor(n, o) {
  const evil = mafiaCount(n, o.mafia);
  const fill = (list, seats, rest) => {
    const out = [];
    for (const k of shuffle(list.filter((x) => o[x]))) if (out.length + (SEATS[k] || 1) <= seats) out.push(...Array(SEATS[k] || 1).fill(k));
    while (out.length < seats) out.push(rest);
    return out;
  };
  return shuffle([...fill(EXTRA.filter((k) => TEAMS[k] === 'mafia'), evil, 'mafia'), ...fill(EXTRA.filter((k) => TEAMS[k] !== 'mafia'), n - evil, 'citizen')]);
}
const fresh = () => ({ picks: new Map(), alt: new Map(), last: {}, notes: new Map(), hush: '', shield: '', mark: '', voided: 0, won: new Set() });

module.exports = ({ byId, present, setPhase, log, resync, startTurns }) => {
  const isMafia = (r, id) => TEAMS[r.roles.get(id)] === 'mafia';
  const alive = (room) => room.round.ids.filter((id) => room.round.alive.has(id));
  const active = (room) => alive(room).map((id) => byId(room, id)).filter((p) => p && present(p));
  const playing = (room) => !!room.round && !['lobby', 'end'].includes(room.phase);

  function start(room, list) {
    const ids = list.map((p) => p.id);
    const deck = deckFor(ids.length, room.opts);
    room.round = {
      id: uid(), kind: 'mafia', ids, names: new Map(list.map((p) => [p.id, p.name])), roles: new Map(ids.map((id, i) => [id, deck[i]])), alive: new Set(ids),
      day: 0, at: 0, bullet: true, news: null, votes: new Map(), ready: new Set(), accused: '', out: null, win: '', ...fresh()
    };
    setPhase(room, 'roles', ROLES_MS);
  }
  /** جولة وصلت من نسخة أقدم: نكمل ما لم تكن تعرفه. */
  function adopt(r) {
    for (const [k, v] of Object.entries(fresh())) if (r[k] === undefined) r[k] = v;
    if (r.lastSave) r.last.doctor = r.lastSave;
  }

  function night(room) {
    const r = room.round;
    Object.assign(r, { day: r.day + 1, at: Date.now(), news: null, accused: '', out: null, hush: '', shield: '', voided: 0 });
    for (const m of [r.picks, r.alt, r.votes, r.ready]) m.clear();
    setPhase(room, 'night', room.opts.night * 1000);
  }
  /** من له فعل هذه الليلة. رصاصة القناص واحدة، ولا تُطلق في الليلة الأولى. */
  function canAct(room, id) {
    const r = room.round;
    if (room.phase !== 'night' || !r.alive.has(id)) return false;
    const role = r.roles.get(id);
    return isMafia(r, id) || ACTORS.includes(role) || (role === 'sniper' && r.bullet && r.day > 1);
  }
  /** الكاتم والملفّق لهما فعل ثانٍ فوق اختيار الضحية مع فريقهما. */
  const canAlt = (room, id) => canAct(room, id) && ['silencer', 'framer'].includes(room.round.roles.get(id));
  function canTarget(room, me, id, alt) {
    const r = room.round;
    if (!(alt ? canAlt : canAct)(room, me) || !r.alive.has(id)) return false;
    const role = r.roles.get(me);
    if (NO_REPEAT.includes(role) && (role !== 'silencer' || alt) && r.last[role] === id) return false;
    if (isMafia(r, me)) return !isMafia(r, id);
    return id !== me || role === 'doctor' || role === 'lawyer';
  }
  function pick(room, p, d) {
    const r = room.round;
    const alt = d.alt === true;
    if (!(alt ? canAlt : canAct)(room, p.id)) return null;
    // الامتناع مسموح لكل فعل إلا اختيار ضحية المافيا
    const hold = d.id === '' && (alt || !isMafia(r, p.id));
    if (!hold && !canTarget(room, p.id, d.id, alt)) return { error: 'لا يمكنك اختيار هذا اللاعب.' };
    r[alt ? 'alt' : 'picks'].set(p.id, d.id);
    settle(room);
    return { ok: true };
  }
  /** صاحب أكثر الأصوات. */
  function top(votes) {
    const n = new Map();
    for (const v of votes) n.set(v, (n.get(v) || 0) + 1);
    const max = Math.max(0, ...n.values());
    return { max, list: [...n].filter(([, c]) => c === max).map(([id]) => id) };
  }

  function kill(room, id) {
    room.round.alive.delete(id);
    const p = byId(room, id);
    if (p) resync(room, p);
  }
  function note(r, id, n) { if (id) { if (!r.notes.has(id)) r.notes.set(id, []); r.notes.get(id).push({ day: r.day, ...n }); } }
  /** ترتيب الليل: التعطيل، ثم الهجوم، ثم الحماية، ثم من يأخذه الصياد معه، ثم ما يعرفه الشيخ والمتعقّب. */
  function dawn(room) {
    const r = room.round;
    const holder = (role) => alive(room).find((id) => r.roles.get(id) === role) || '';
    const stopped = r.picks.get(holder('blocker')) || '';
    const got = (role, map = r.picks) => { const id = holder(role); return id && id !== stopped ? map.get(id) || '' : ''; };

    const gang = alive(room).filter((id) => isMafia(r, id) && id !== stopped && r.picks.get(id));
    const hit = top(gang.map((id) => r.picks.get(id)));
    const boss = got('godfather');
    // اختلفت المافيا بالتساوي: كلمة الزعيم، وإلا فالقرعة بين اختياراتهم
    const victim = !hit.max ? '' : hit.list.includes(boss) ? boss : any(hit.list);
    const shot = got('sniper');
    if (shot) r.bullet = false;
    const save = got('doctor');
    const guarded = got('bodyguard');
    const guard = holder('bodyguard');
    r.mark = got('hunter') || r.mark;

    const hits = new Map();
    for (const [id, by] of [[victim, 'mafia'], [shot, 'sniper'], [got('killer'), 'killer']]) if (id && !hits.has(id)) hits.set(id, by);
    const dead = [];
    const fall = (id, by) => { if (!dead.some((x) => x.id === id)) dead.push({ id, by }); };
    let saved = false;
    for (const [id, by] of hits) {
      if (id === save) saved = true;
      else if (id === guarded && id !== guard) fall(guard, 'guard');
      else fall(id, by);
    }
    const hunter = holder('hunter');
    if (dead.some((x) => x.id === hunter) && r.alive.has(r.mark)) fall(r.mark, 'hunter');

    const seer = holder('sheikh');
    const seen = got('sheikh');
    if (seen) {
      const role = r.roles.get(seen);
      const framed = got('framer', r.alt) === seen;
      const bad = framed || (isMafia(r, seen) && role !== 'godfather');
      note(r, seer, { kind: 'sheikh', id: seen, name: r.names.get(seen), bad, role: !room.opts.exact ? '' : framed ? 'mafia' : role === 'godfather' ? 'citizen' : role });
    }
    const follow = got('tracker');
    if (follow) {
      let to = follow === stopped ? '' : r.picks.get(follow) || '';
      if (to === follow || (isMafia(r, follow) && to !== victim)) to = '';
      note(r, holder('tracker'), { kind: 'tracker', id: follow, name: r.names.get(follow), to, toName: r.names.get(to) || '' });
    }
    if (stopped && (r.picks.get(stopped) || r.alt.get(stopped))) note(r, stopped, { kind: 'stopped' });

    r.last = { doctor: save, lawyer: got('lawyer'), silencer: got('silencer', r.alt), blocker: stopped };
    for (const x of dead) kill(room, x.id);
    r.shield = r.alive.has(r.last.lawyer) ? r.last.lawyer : '';
    r.hush = r.alive.has(r.last.silencer) ? r.last.silencer : '';
    r.news = { dead, saved };
    setPhase(room, 'morning', MORNING_MS);
  }
  function winner(room) {
    const r = room.round;
    const n = r.alive.size;
    const m = alive(room).filter((id) => isMafia(r, id)).length;
    const k = alive(room).some((id) => r.roles.get(id) === 'killer');
    if (!n) return 'none';
    if (k) return n <= 2 ? 'killer' : ''; // ما دام السفّاح حيًا فلا أحد سيطر على المدينة
    return !m ? 'town' : m >= n - m ? 'mafia' : '';
  }
  function finish(room, win) {
    const r = room.round;
    r.win = win;
    for (const [id, role] of r.roles) if (TEAMS[role] === win || role === win) r.won.add(id);
    for (const p of room.players) if (r.won.has(p.id)) p.score += r.roles.get(p.id) === 'jester' || win === 'killer' ? 2 : 1;
    setPhase(room, 'end');
    for (const p of room.players) resync(room, p);
  }
  function eject(room) {
    const r = room.round;
    const id = r.accused;
    const also = id && r.roles.get(id) === 'hunter' && r.mark !== id && r.alive.has(r.mark) ? r.mark : '';
    r.out = { id: id || '', also, shield: r.voided ? r.shield : '' };
    if (id && r.roles.get(id) === 'jester') r.won.add(id); // هذا بالضبط ما كان يريده
    for (const x of [id, also]) if (x && r.alive.has(x)) kill(room, x);
    setPhase(room, 'out', OUT_MS);
  }

  /** ينقل المرحلة إن اكتمل ما فيها، أو إن انتهى وقتها (force). */
  function settle(room, force) {
    const r = room.round;
    const on = active(room);
    const { phase } = room;
    if (phase === 'roles') { if (force) night(room); return !!force; }
    if (phase === 'night') {
      if (!force) {
        if (Date.now() - r.at < NIGHT_MIN_MS || on.some((p) => (canAct(room, p.id) && !r.picks.has(p.id)) || (canAlt(room, p.id) && !r.alt.has(p.id)))) return false;
        if (new Set(on.filter((p) => isMafia(r, p.id)).map((p) => r.picks.get(p.id))).size > 1) return false;
      }
      dawn(room);
      return true;
    }
    if (phase === 'morning' || phase === 'out') {
      if (!force) return false;
      const win = winner(room);
      if (win) finish(room, win);
      else if (phase === 'out') night(room);
      else startTurns(room, shuffle(alive(room)));
      return true;
    }
    if (phase === 'talk') {
      if (!force && !(on.length && on.filter((p) => r.ready.has(p.id)).length > on.length / 2)) return false;
      setPhase(room, 'vote', room.opts.vote * 1000);
      return true;
    }
    if (phase === 'vote') {
      if (!force && on.some((p) => !r.votes.has(p.id))) return false;
      const list = [...r.votes].flatMap(([by, to]) => (to === r.shield ? [] : r.roles.get(by) === 'mayor' ? [to, to] : [to]));
      r.voided = r.shield ? [...r.votes.values()].filter((to) => to === r.shield).length : 0;
      const t = top(list);
      r.accused = t.list.length === 1 && t.list[0] !== 'skip' ? t.list[0] : '';
      const p = r.accused && byId(room, r.accused);
      if (p && present(p) && room.opts.last && r.hush !== r.accused) setPhase(room, 'last', room.opts.last * 1000); else eject(room);
      return true;
    }
    if (phase === 'last') { if (force) eject(room); return !!force; }
    return false;
  }
  function vote(room, p, d) {
    const r = room.round;
    if (room.phase !== 'vote' || !r.alive.has(p.id) || d.id === p.id || !(d.id === 'skip' || r.alive.has(d.id))) return null;
    r.votes.set(p.id, d.id);
    settle(room);
    return { ok: true };
  }
  /** خرج أو طال انقطاعه: يُحسب خارج اللعبة، وقد يحسم ذلك الفوز. */
  function drop(room, id) {
    const r = room.round;
    if (!playing(room) || !r.alive.has(id)) return;
    kill(room, id);
    for (const m of [r.picks, r.alt, r.votes]) { m.delete(id); for (const [k, v] of m) if (v === id) m.delete(k); }
    r.ready.delete(id);
    log(room, `${r.names.get(id)} خارج اللعبة`);
    const win = winner(room);
    if (win) finish(room, win);
    else if (room.phase === 'last' && r.accused === id) eject(room);
    else settle(room);
  }

  // ---------------------------------------------------------------- من يعرف ومن يسمع

  function seesRole(room, me, id) {
    const r = room.round;
    if (!r.roles.has(id)) return false;
    if (me === id || room.phase === 'end') return true;
    if (!r.alive.has(id) && room.opts.reveal) return true;
    if (r.roles.has(me) && !r.alive.has(me)) return true; // الأموات يعرفون الجميع
    return (isMafia(r, me) && isMafia(r, id)) || (r.roles.get(me) === 'twin' && r.roles.get(id) === 'twin');
  }
  const isMedium = (room, id) => room.phase === 'night' && room.round.alive.has(id) && room.round.roles.get(id) === 'medium';
  /** الأموات والمتفرجون يتكلمون مع بعض فقط، ويسمع الوسيط الأموات ليلًا. وليلًا المافيا وحدها، ويسمعها الأموات من اللاعبين. */
  function hears(room, a, b) {
    const r = room.round;
    if (!r.alive.has(a)) return !r.alive.has(b) || (r.roles.has(a) && isMedium(room, b));
    if (room.phase === 'night') return isMafia(r, a) && (isMafia(r, b) || (r.roles.has(b) && !r.alive.has(b)));
    if (r.hush === a) return false;
    if (room.phase === 'last') return a === r.accused;
    if (room.phase === 'talk') return true;
    return room.phase === 'vote' && !room.opts.quiet;
  }
  function chatChannel(room, id) {
    const r = room.round;
    if (!r.alive.has(id)) return 'dead';
    if (room.phase === 'night') return isMafia(r, id) ? 'mafia' : '';
    if (r.hush === id) return '';
    return ['talk', 'turns', 'morning'].includes(room.phase) || (room.phase === 'vote' && !room.opts.quiet) ? 'all' : '';
  }
  function canRead(room, id, ch) {
    const r = room.round;
    if (ch === 'all') return true;
    if (!r || !r.roles) return false;
    if (ch === 'dead') return room.phase === 'end' || !r.alive.has(id) || isMedium(room, id);
    return room.phase === 'end' ? r.roles.has(id) : isMafia(r, id) || (r.roles.has(id) && !r.alive.has(id));
  }

  function view(room, me) {
    const r = room.round;
    const over = room.phase === 'end';
    const role = (id) => (id && seesRole(room, me.id, id) ? r.roles.get(id) : '');
    const mates = isMafia(r, me.id) || (r.roles.has(me.id) && !r.alive.has(me.id));
    const counted = ['last', 'out'].includes(room.phase);
    const deal = {};
    const dealt = [...r.roles.values()];
    for (const k of Object.keys(ROLES)) if (dealt.includes(k)) deal[k] = dealt.filter((x) => x === k).length;
    const o = r.out;
    return {
      id: r.id, kind: 'mafia', day: r.day, deal, evil: [...r.roles.keys()].filter((id) => isMafia(r, id)).length, alive: r.alive.size,
      hush: ['night', 'roles', 'end'].includes(room.phase) ? '' : r.hush, hushName: r.names.get(r.hush) || '',
      news: room.phase === 'morning' && r.news ? { saved: r.news.saved, dead: r.news.dead.map((x) => ({ ...x, name: r.names.get(x.id), role: role(x.id) })) } : null,
      accused: r.accused, accusedName: r.names.get(r.accused) || '',
      out: room.phase === 'out' && o ? { id: o.id, name: r.names.get(o.id) || '', role: role(o.id), also: o.also || '', alsoName: r.names.get(o.also) || '', alsoRole: role(o.also), shield: r.names.get(o.shield) || '' } : null,
      // صوت العمدة يظهر مرتين لأنه يُحسب مرتين
      votes: counted ? [...r.votes].flatMap(([by, to]) => Array(r.roles.get(by) === 'mayor' ? 2 : 1).fill({ by, to, name: r.names.get(by) })) : [],
      win: r.win, left: room.opts.reveal || over ? alive(room).filter((id) => isMafia(r, id)).length : null,
      cast: over ? r.ids.map((id) => ({ id, name: r.names.get(id), role: r.roles.get(id), alive: r.alive.has(id), won: r.won.has(id) })) : [],
      picks: room.phase === 'night' && mates ? [...r.picks].filter(([id, to]) => to && isMafia(r, id)).map(([by, to]) => ({ by, to })) : []
    };
  }
  function mine(room, me) {
    const r = room.round;
    if (!r.roles.has(me.id)) return { role: '', alive: false, notes: [] };
    const role = r.roles.get(me.id);
    const act = canAct(room, me.id);
    const can = (alt) => alive(room).filter((id) => canTarget(room, me.id, id, alt));
    const chosen = (m) => (m.has(me.id) ? m.get(me.id) : null);
    return {
      role, alive: r.alive.has(me.id), act, bullet: r.bullet, pick: chosen(r.picks), targets: act ? can() : [],
      alt: canAlt(room, me.id) ? { pick: chosen(r.alt), targets: can(true) } : null,
      last: r.last[role] || '', notes: r.notes.get(me.id) || [], mark: role === 'hunter' ? r.names.get(r.mark) || '' : '', shut: room.phase !== 'night' && r.hush === me.id
    };
  }
  return { start, settle, pick, vote, drop, seesRole, hears, chatChannel, canRead, view, mine, playing, adopt };
};
Object.assign(module.exports, { ROLES, TEAMS, EXTRA, MIN, mafiaCount, deckFor });
