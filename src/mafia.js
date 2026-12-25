'use strict';
/**
 * منطق المافيا. الدورة: الأدوار، ثم [ليل، صباح، كلام بالدور، نقاش، تصويت، كلمة أخيرة، قرار] حتى يفوز فريق.
 * لا يخرج دور أحد من هنا إلا عبر seesRole().
 */
const crypto = require('crypto');

const ROLES = { mafia: 'مافيا', citizen: 'مواطن', doctor: 'طبيب', sniper: 'قناص' };
const MIN = 5;
const ROLES_MS = 9000;
const MORNING_MS = 8000;
const OUT_MS = 7500;
const NIGHT_MIN_MS = 8000; // لا ينتهي الليل أسرع من هذا، فلا تفضح السرعة من له دور

const uid = () => crypto.randomBytes(4).toString('hex');
const any = (a) => a[crypto.randomInt(a.length)];
function shuffle(a) { for (let i = a.length - 1; i > 0; i--) { const j = crypto.randomInt(i + 1); [a[i], a[j]] = [a[j], a[i]]; } return a; }
/** عدد المافيا: تلقائي أو كما اختار المضيف، ولا يزيد أبدًا عن ثلث اللاعبين. */
const mafiaCount = (n, want) => Math.max(1, Math.min(want || (n < 7 ? 1 : n < 11 ? 2 : 3), Math.floor((n - 1) / 3)));

module.exports = ({ byId, present, setPhase, log, resync, startTurns }) => {
  const isMafia = (r, id) => r.roles.get(id) === 'mafia';
  const alive = (room) => room.round.ids.filter((id) => room.round.alive.has(id));
  const active = (room) => alive(room).map((id) => byId(room, id)).filter((p) => p && present(p));
  const playing = (room) => !!room.round && !['lobby', 'end'].includes(room.phase);

  function start(room, list) {
    const ids = list.map((p) => p.id);
    const o = room.opts;
    const deck = Array(mafiaCount(ids.length, o.mafia)).fill('mafia');
    if (o.doctor) deck.push('doctor');
    if (o.sniper) deck.push('sniper');
    while (deck.length < ids.length) deck.push('citizen');
    shuffle(deck);
    room.round = {
      id: uid(), kind: 'mafia', ids, names: new Map(list.map((p) => [p.id, p.name])), roles: new Map(ids.map((id, i) => [id, deck[i]])), alive: new Set(ids),
      day: 0, at: 0, picks: new Map(), bullet: true, lastSave: '', news: null, votes: new Map(), ready: new Set(), accused: '', out: null, win: ''
    };
    setPhase(room, 'roles', ROLES_MS);
  }

  function night(room) {
    const r = room.round;
    Object.assign(r, { day: r.day + 1, at: Date.now(), news: null, accused: '', out: null });
    r.picks.clear(); r.votes.clear(); r.ready.clear();
    setPhase(room, 'night', room.opts.night * 1000);
  }
  /** من له فعل هذه الليلة. رصاصة القناص واحدة، ولا تُطلق في الليلة الأولى. */
  function canAct(room, id) {
    const r = room.round;
    if (room.phase !== 'night' || !r.alive.has(id)) return false;
    const role = r.roles.get(id);
    return role === 'mafia' || role === 'doctor' || (role === 'sniper' && r.bullet && r.day > 1);
  }
  function canTarget(room, me, id) {
    const r = room.round;
    if (!canAct(room, me) || !r.alive.has(id)) return false;
    const role = r.roles.get(me);
    if (role === 'mafia') return !isMafia(r, id);
    if (role === 'doctor') return id !== r.lastSave;
    return id !== me;
  }
  function pick(room, p, d) {
    const r = room.round;
    if (!canAct(room, p.id)) return null;
    const hold = d.id === '' && r.roles.get(p.id) === 'sniper';
    if (!hold && !canTarget(room, p.id, d.id)) return { error: 'لا يمكنك اختيار هذا اللاعب.' };
    r.picks.set(p.id, d.id);
    settle(room);
    return { ok: true };
  }
  /** صاحب أكثر الأصوات، و null عند التعادل أو بلا أصوات. */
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
  function dawn(room) {
    const r = room.round;
    const by = (role) => alive(room).filter((id) => r.roles.get(id) === role && r.picks.get(id));
    const hit = top(by('mafia').map((id) => r.picks.get(id)));
    const victim = hit.max ? any(hit.list) : ''; // اختلفت المافيا بالتساوي: القرعة بين اختياراتهم
    const doc = by('doctor')[0];
    const save = doc ? r.picks.get(doc) : '';
    const gun = by('sniper')[0];
    const shot = gun ? r.picks.get(gun) : '';
    if (shot) r.bullet = false;
    r.lastSave = save;
    const dead = [];
    if (victim && victim !== save) dead.push({ id: victim, by: 'mafia' });
    if (shot && shot !== save && shot !== victim) dead.push({ id: shot, by: 'sniper' });
    r.news = { dead, saved: !!save && (save === victim || save === shot) };
    for (const x of dead) kill(room, x.id);
    setPhase(room, 'morning', MORNING_MS);
  }
  function winner(room) {
    const r = room.round;
    const m = alive(room).filter((id) => isMafia(r, id)).length;
    return !m ? 'town' : m >= r.alive.size - m ? 'mafia' : '';
  }
  function finish(room, win) {
    const r = room.round;
    r.win = win;
    for (const p of room.players) if (r.roles.has(p.id) && (isMafia(r, p.id) === (win === 'mafia'))) p.score += 1;
    setPhase(room, 'end');
    for (const p of room.players) resync(room, p);
  }
  function eject(room) {
    const r = room.round;
    const id = r.accused;
    r.out = id ? { id } : { id: '' };
    if (id && r.alive.has(id)) kill(room, id);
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
        if (Date.now() - r.at < NIGHT_MIN_MS || on.some((p) => canAct(room, p.id) && !r.picks.has(p.id))) return false;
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
      const t = top(r.votes.values());
      r.accused = t.list.length === 1 && t.list[0] !== 'skip' ? t.list[0] : '';
      const p = r.accused && byId(room, r.accused);
      if (p && present(p) && room.opts.last) setPhase(room, 'last', room.opts.last * 1000); else eject(room);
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
    for (const m of [r.picks, r.votes]) { m.delete(id); for (const [k, v] of m) if (v === id) m.delete(k); }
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
    return isMafia(r, me) && isMafia(r, id);
  }
  /** الأموات والمتفرجون يتكلمون مع بعض فقط. وليلًا المافيا وحدها، ويسمعها الأموات من اللاعبين. */
  function hears(room, a, b) {
    const r = room.round;
    if (!r.alive.has(a)) return !r.alive.has(b);
    if (room.phase === 'night') return isMafia(r, a) && (isMafia(r, b) || (r.roles.has(b) && !r.alive.has(b)));
    if (room.phase === 'last') return a === r.accused;
    if (room.phase === 'talk') return true;
    return room.phase === 'vote' && !room.opts.quiet;
  }
  function chatChannel(room, id) {
    const r = room.round;
    if (!r.alive.has(id)) return 'dead';
    if (room.phase === 'night') return isMafia(r, id) ? 'mafia' : '';
    return ['talk', 'turns', 'morning'].includes(room.phase) || (room.phase === 'vote' && !room.opts.quiet) ? 'all' : '';
  }
  function canRead(room, id, ch) {
    const r = room.round;
    if (ch === 'all') return true;
    if (!r || !r.roles) return false;
    if (ch === 'dead') return room.phase === 'end' || !r.alive.has(id);
    return room.phase === 'end' ? r.roles.has(id) : isMafia(r, id) || (r.roles.has(id) && !r.alive.has(id));
  }

  function view(room, me) {
    const r = room.round;
    const over = room.phase === 'end';
    const role = (id) => (seesRole(room, me.id, id) ? r.roles.get(id) : '');
    const mates = isMafia(r, me.id) || (r.roles.has(me.id) && !r.alive.has(me.id));
    const counted = ['last', 'out'].includes(room.phase);
    const deal = {};
    const dealt = [...r.roles.values()];
    for (const k of Object.keys(ROLES)) deal[k] = dealt.filter((x) => x === k).length;
    return {
      id: r.id, kind: 'mafia', day: r.day, deal, alive: r.alive.size,
      news: room.phase === 'morning' && r.news ? { saved: r.news.saved, dead: r.news.dead.map((x) => ({ ...x, name: r.names.get(x.id), role: role(x.id) })) } : null,
      accused: r.accused, accusedName: r.names.get(r.accused) || '',
      out: room.phase === 'out' && r.out ? { id: r.out.id, name: r.names.get(r.out.id) || '', role: r.out.id ? role(r.out.id) : '' } : null,
      votes: counted ? [...r.votes].map(([by, to]) => ({ by, to, name: r.names.get(by) })) : [],
      win: r.win, left: room.opts.reveal || over ? alive(room).filter((id) => isMafia(r, id)).length : null,
      cast: over ? r.ids.map((id) => ({ id, name: r.names.get(id), role: r.roles.get(id), alive: r.alive.has(id) })) : [],
      picks: room.phase === 'night' && mates ? [...r.picks].filter(([id]) => isMafia(r, id)).map(([by, to]) => ({ by, to })) : []
    };
  }
  function mine(room, me) {
    const r = room.round;
    if (!r.roles.has(me.id)) return { role: '', alive: false };
    const act = canAct(room, me.id);
    return { role: r.roles.get(me.id), alive: r.alive.has(me.id), act, bullet: r.bullet, pick: r.picks.has(me.id) ? r.picks.get(me.id) : null, targets: act ? alive(room).filter((id) => canTarget(room, me.id, id)) : [], lastSave: r.roles.get(me.id) === 'doctor' ? r.lastSave : '' };
  }
  return { start, settle, pick, vote, drop, seesRole, hears, chatChannel, canRead, view, mine, playing };
};
Object.assign(module.exports, { ROLES, MIN, mafiaCount });
