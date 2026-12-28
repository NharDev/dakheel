'use strict';
/**
 * الدوبلاج (dub): تختارون مقطعًا، ثم يسجل كل لاعب جمل شخصيته وحده، ثم يُعرض المشهد بأصواتكم.
 * الجولة: vote (stage: pick) ← [stage: cast] ← act (التسجيل، والكل صامت) ← read (العرض، لكل فريق) ← vote (stage: best) ← result.
 * stage: cast تظهر فقط حين لا يساوي عدد اللاعبين عدد الشخصيات: المضيف يختار التأقلم أو من يمثّل.
 * التسجيل نفسه 32 كيلوهرتز بلا ضغط ويصل برفع مستقل لا عبر مسار المكالمات، ولا يصل رقمه إلى غير صاحبه قبل العرض.
 */
const CLIPS = require('./clips');

const LEAD_MS = 5000; // قبل العرض: يكفي لتنزيل التسجيلات
const TAIL_MS = 1500;
const CAST_MS = 45_000; // قرار المضيف، ثم نتأقلم وحدنا
const NEAR_MS = 15_000;
const RATE = 32000; // التسجيل 16 بت بلا ضغط
const SPARE = 0.6; // ثوانٍ مسموحة بعد نهاية الجملة
const clipOf = (id) => CLIPS.find((c) => c.id === id);

/**
 * يوزع أدوار المشهد على فريق واحد، وكل دور لشخص واحد: لا يقلّد اثنان صوت الشخصية نفسها أبدًا.
 * العدد مساوٍ: لكل لاعب شخصية. أكثر: يأخذ الزائدون أدوارًا إضافية (راوٍ، مؤثرات، أفكار، معلّق، إعلان).
 * أقل: لكل لاعب شخصية واحدة أيضًا، من الأكثر كلامًا، والشخصيات الباقية بصوتها الأصلي. لا يسجل أحد شخصيتين.
 */
function deal(clip, ids) {
  const owner = []; // رقم الدور -> اللاعب
  rolesOf(clip).slice(0, ids.length).forEach((c, i) => { owner[c] = ids[i]; });
  return clip.lines.map((l) => owner[l.c] || '');
}
/** الأدوار حسب أهميتها: الشخصيات من الأكثر كلامًا، ثم الأدوار الإضافية. */
function rolesOf(clip) {
  const all = clip.cast.map((_, c) => c);
  const size = all.map((c) => clip.lines.filter((l) => l.c === c).length);
  return [...all.slice(0, clip.core).sort((x, y) => size[y] - size[x]), ...all.slice(clip.core)];
}
/** فريق واحد إن كفت الأدوار، وإلا فرق متساوية: كل فريق يدبلج المشهد كله بنسخته. */
function teamsOf(clip, ids) {
  const n = Math.ceil(ids.length / clip.cast.length);
  return Array.from({ length: n }, (_, i) => ids.filter((_x, j) => j % n === i)).map((list) => ({ ids: list, by: deal(clip, list) }));
}
/** من أين إلى أين يُعرض المشهد: اللقطة الثابتة قبله وبعده تظهر فقط إذا سجّل صاحبها. */
function spanOf(clip, has) {
  let [from, to] = [clip.from0, clip.to0];
  clip.lines.forEach((l, i) => { if (has(i)) { if (l.s < from) from = 0; if (l.e > clip.to0) to = Math.max(to, Math.min(clip.dur, l.e + 0.3)); } });
  return [from, to];
}

module.exports = ({ MIN, byId, setPhase, err, OK, fx, give, any, uid, cancel, onOf, tally, shuffle }) => {
  const teamOf = (r, id) => r.teams.findIndex((x) => x.ids.includes(id));
  const linesOf = (r, id) => { const x = r.teams[teamOf(r, id)]; return x ? x.by.map((p, i) => (p === id ? i : -1)).filter((i) => i >= 0) : []; };
  /** الموجودون الآن، ومعهم من انقطع قبل ثوانٍ: غالبًا هو في طريق عودته. من غاب أطول لا يُعطى دورًا يبقى بلا صوت. */
  const near = (room) => {
    const ids = room.round.ids.filter((id) => { const p = byId(room, id); return p && !p.afk && (p.connected || Date.now() - p.goneAt < NEAR_MS); });
    return ids.length ? ids : [...room.round.ids];
  };
  const cast = (r) => r.teams.flatMap((x) => x.ids);

  function begin(room, r) {
    Object.assign(r, { stage: 'pick', clip: '', teams: [], part: 0, takes: new Map(), pcm: new Map(), raw: true });
    setPhase(room, 'vote', room.opts.vote * 1000);
  }
  function chosen(room) {
    const r = room.round;
    const n = tally(r);
    const max = Math.max(0, ...n.values());
    const fresh = CLIPS.filter((c) => !room.used.includes(`dub:${c.id}`));
    r.clip = any(max ? [...n].filter(([, v]) => v === max).map(([k]) => k) : (fresh.length ? fresh : CLIPS).map((c) => c.id));
    if (!room.used.includes(`dub:${r.clip}`)) room.used.push(`dub:${r.clip}`);
    r.votes.clear();
    if (room.opts.ask && near(room).length !== clipOf(r.clip).core) { r.stage = 'cast'; setPhase(room, 'vote', CAST_MS); return; }
    record(room);
  }
  /** ids: من يمثّل فقط، والباقي جمهور. بدونها يلعب الكل. */
  function record(room, ids) {
    const r = room.round;
    const clip = clipOf(r.clip);
    r.stage = 'best';
    r.teams = ids ? [{ ids: shuffle(ids), by: [] }] : teamsOf(clip, shuffle(near(room)));
    if (ids) r.teams[0].by = deal(clip, r.teams[0].ids);
    r.closed = !!ids && ids.length < near(room).length; // المضيف حدد من يمثّل: القادم جمهور
    const most = Math.max(...cast(r).map((id) => linesOf(r, id).length));
    setPhase(room, 'act', Math.max(room.opts.act, Math.min(420, 30 + most * 22)) * 1000); // دور طويل يحتاج وقتًا أطول
  }
  /** رجع أو دخل: يصوّت معنا، وإن كنا نسجل يأخذ دورًا لم يأخذه أحد. */
  function enlist(room, p) {
    const r = room.round;
    if (room.phase === 'result') return;
    if (!r.ids.includes(p.id)) { r.ids.push(p.id); r.names.set(p.id, p.name); }
    if (room.phase === 'vote' && r.stage === 'cast' && near(room).length === clipOf(r.clip).core) { record(room); return; } // صار العدد على قدّ المشهد
    if (room.phase !== 'act' || r.closed || cast(r).includes(p.id)) return;
    const clip = clipOf(r.clip);
    for (const x of [...r.teams].sort((m, n) => m.ids.length - n.ids.length)) {
      const c = rolesOf(clip).find((k) => clip.lines.every((l, i) => l.c !== k || !x.by[i]));
      if (c === undefined) continue;
      x.ids.push(p.id);
      clip.lines.forEach((l, i) => { if (l.c === c) x.by[i] = p.id; });
      if (room.endsAt) room.endsAt = Math.max(room.endsAt, Date.now() + Math.min(240, 40 + linesOf(r, p.id).length * 18) * 1000);
      return;
    }
  }
  /** قرار المضيف حين لا يناسب العدد المشهد. */
  function casting(room, d) {
    const r = room.round;
    if (room.phase !== 'vote' || r.stage !== 'cast') return null;
    if (d.how === 'all') { record(room); return OK; }
    if (d.how === 'back') { r.stage = 'pick'; r.clip = ''; setPhase(room, 'vote', room.opts.vote * 1000); return OK; }
    if (d.how !== 'few' || !Array.isArray(d.ids)) return null;
    const ids = r.ids.filter((id) => d.ids.includes(id));
    const { core } = clipOf(r.clip);
    if (!ids.length || ids.length > core) return err(`اختر من واحد إلى ${core}.`);
    record(room, ids);
    return OK;
  }
  function show(room) {
    if (!room.round.takes.size) return cancel(room, 'ما وصل ولا تسجيل، نجرّب مقطعًا ثانيًا.');
    room.voids = 0;
    room.round.part = -1;
    return roll(room);
  }
  const spanAt = (r, i) => spanOf(clipOf(r.clip), (n) => r.takes.has(`${n}:${r.teams[i].by[n]}`));
  /** يعرض نسخة الفريق التالي، ثم التصويت. */
  function roll(room) {
    const r = room.round;
    do r.part += 1; while (r.teams[r.part] && !acted(r).some((id) => r.teams[r.part].ids.includes(id)));
    if (!r.teams[r.part]) return setPhase(room, 'vote', room.opts.vote * 1000);
    const [from, to] = spanAt(r, r.part);
    return setPhase(room, 'read', LEAD_MS + (to - from) * 1000 + TAIL_MS);
  }

  /** تسجيل جملة: يحل محل السابق. */
  function take(room, p, d) {
    const r = room.round;
    if (room.phase !== 'act' || r.id !== d.round || !Number.isInteger(d.n) || !linesOf(r, p.id).includes(d.n)) return null;
    const line = clipOf(r.clip).lines[d.n];
    const buf = d.pcm;
    if (!Buffer.isBuffer(buf) || !buf.length || buf.length % 2 || buf.length > (line.e - line.s + SPARE) * RATE * 2) return err('التسجيل لم يصل. سجّله مرة ثانية.');
    const key = `${d.n}:${p.id}`;
    // العلامة: رقم التسجيل، ثم صفحة اللاعب، ثم ترتيب المحاولة. رفع قديم وصل متأخرًا لا يحل محل الأحدث
    const m = /^([a-f0-9]{8})\.([a-z0-9]{1,12})\.(\d{1,6})$/.exec(d.mark || '');
    r.last = r.last || new Map();
    const last = r.last.get(key);
    if (m && last && last.page === m[2] && last.no >= +m[3]) return OK;
    if (m) r.last.set(key, { page: m[2], no: +m[3] });
    r.pcm.delete(r.takes.get(key));
    const id = m && !r.pcm.has(m[1]) ? m[1] : uid();
    r.takes.set(key, id);
    r.pcm.set(id, buf);
    return OK;
  }
  /** خلّص تسجيله. وضغطة ثانية ترجعه ليعدّل ما دام غيره يسجل. */
  function done(room, p, on) {
    const r = room.round;
    if (room.phase !== 'act' || !cast(r).includes(p.id)) return null;
    if (on) r.ready.add(p.id); else r.ready.delete(p.id);
    settle(room);
    return OK;
  }
  function vote(room, p, d) {
    const r = room.round;
    if (r.stage === 'cast') return null;
    if (r.stage === 'pick' ? !clipOf(d.id) : d.id === p.id || !acted(r).includes(d.id)) return null;
    r.votes.set(p.id, d.id);
    settle(room);
    return OK;
  }
  /** من وصل له تسجيل واحد على الأقل. */
  const acted = (r) => [...new Set([...r.takes.keys()].map((k) => k.split(':')[1]))];

  function settle(room, force) {
    const r = room.round;
    const on = onOf(room);
    if (room.phase === 'vote' && r.stage === 'pick') {
      if (!force && on.some((p) => !r.votes.has(p.id))) return false;
      chosen(room);
      return true;
    }
    if (room.phase === 'vote' && r.stage === 'cast') {
      if (!force) return false;
      record(room);
      return true;
    }
    if (room.phase === 'act') {
      if (!force && on.some((p) => cast(r).includes(p.id) && !r.ready.has(p.id))) return false;
      show(room);
      return true;
    }
    if (room.phase === 'read') {
      if (!force) return false;
      roll(room);
      return true;
    }
    if (room.phase === 'vote') {
      if (!force && on.some((p) => !r.votes.has(p.id) && acted(r).some((id) => id !== p.id))) return false;
      for (const [id, n] of tally(r)) give(room, id, n);
      setPhase(room, 'result', 45_000);
      return true;
    }
    return false;
  }
  /** خرج لاعب: ما سجّله يبقى في المشهد، وما لم يسجّله يبقى بالصوت الأصلي. */
  function drop(room, id) {
    const r = room.round;
    if (room.phase !== 'read' && r.stage !== 'best' && r.ids.length < MIN) return cancel(room, 'لم يبقَ عدد كافٍ من اللاعبين.');
    for (const [k, v] of r.votes) if (v === id && r.stage === 'best') r.votes.delete(k);
    return settle(room);
  }

  function view(room, v) {
    const r = room.round;
    Object.assign(v, { stage: r.stage, clip: r.clip });
    if (r.stage === 'pick') { v.votes = [...r.votes].map(([by, to]) => ({ by, to })); return v; }
    if (r.stage === 'cast') return v;
    v.names = Object.fromEntries(cast(r).map((id) => [id, r.names.get(id)]));
    v.teams = r.teams.map((x) => ({ ids: x.ids, roles: Object.fromEntries(x.ids.map((id) => [id, [...new Set(linesOf(r, id).map((n) => clipOf(r.clip).lines[n].c))]])) }));
    v.need = Object.fromEntries(cast(r).map((id) => [id, linesOf(r, id).length]));
    v.part = r.part;
    if (room.phase === 'act') v.got = Object.fromEntries(cast(r).map((id) => [id, linesOf(r, id).filter((n) => r.takes.has(`${n}:${id}`)).length]));
    else if (!r.void) {
      v.takes = [...r.takes].map(([k, id]) => ({ n: +k.split(':')[0], by: k.split(':')[1], id }));
      v.spans = r.teams.map((_, i) => spanAt(r, i));
      v.lead = LEAD_MS;
      v.tail = TAIL_MS;
      v.acted = acted(r);
      if (room.phase === 'result') v.fans = Object.fromEntries(v.acted.map((id) => [id, [...r.votes].filter(([, to]) => to === id).map(([by]) => r.names.get(by))]));
    }
    return v;
  }
  function mine(room, me) {
    const r = room.round;
    if (room.phase !== 'act') return {};
    return { lines: linesOf(r, me.id), takes: Object.fromEntries(linesOf(r, me.id).map((n) => [n, r.takes.get(`${n}:${me.id}`)]).filter(([, id]) => id)), fin: r.ready.has(me.id) };
  }
  /** التسجيل نفسه، ويُطلب برقمه. جولة بدأت بالصيغة القديمة تُعرض بالصوت الأصلي بدل ضجيج. */
  const pcm = (room, id) => { const b = room.round && room.round.raw && room.round.pcm && room.round.pcm.get(id); return b ? Buffer.from(b) : null; };
  return { enlist, pcm, begin, casting, take, done, vote, settle, drop, view, mine };
};
Object.assign(module.exports, { CLIPS, deal, teamsOf, spanOf, RATE, LEAD_MS });
