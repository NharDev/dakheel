'use strict';
/**
 * الدوبلاج (dub): تختارون مقطعًا، ثم يسجل كل لاعب جمل شخصيته وحده، ثم يُعرض المشهد بأصواتكم.
 * الجولة: vote (stage: pick) ← act (التسجيل، والكل صامت) ← read (العرض) ← vote (stage: best) ← result.
 * التسجيل نفسه ADPCM بـ 16 كيلوهرتز، ولا يصل رقمه إلى غير صاحبه قبل العرض.
 */
const CLIPS = require('./clips');

const LEAD_MS = 5000; // قبل العرض: يكفي لتنزيل التسجيلات
const TAIL_MS = 1500;
const FRAME = 324; // 40 مللي ثانية: 4 بايت بداية و 320 للصوت
const SPARE = 0.6; // ثوانٍ مسموحة بعد نهاية الجملة
const clipOf = (id) => CLIPS.find((c) => c.id === id);

/**
 * من يقول أي جملة. الشخصية كلها للاعب واحد ما أمكن. إن زاد اللاعبون تُقسم الشخصية الأطول بينهم،
 * وإن زادوا عن الجمل نفسها يقول اثنان الجملة معًا.
 */
function castOf(clip, ids) {
  const by = clip.lines.map(() => []);
  const parts = clip.cast.map((_, c) => clip.lines.map((l, i) => (l.c === c ? i : -1)).filter((i) => i >= 0)).filter((p) => p.length);
  while (parts.length < ids.length) {
    parts.sort((a, b) => b.length - a.length);
    const big = parts[0];
    if (big.length < 2) break;
    parts.splice(0, 1, big.filter((_, i) => i % 2 === 0), big.filter((_, i) => i % 2));
  }
  parts.sort((a, b) => b.length - a.length);
  const load = new Map(ids.map((id) => [id, 0]));
  for (const p of parts) {
    const id = [...load].reduce((a, b) => (b[1] < a[1] ? b : a))[0];
    load.set(id, load.get(id) + p.length);
    for (const i of p) by[i].push(id);
  }
  let k = 0;
  for (const [id, n] of load) if (!n) by[k++ % by.length].push(id);
  return by;
}

module.exports = ({ MIN, setPhase, err, OK, fx, give, any, uid, cancel, onOf, tally }) => {
  const linesOf = (r, id) => r.by.map((l, i) => (l.includes(id) ? i : -1)).filter((i) => i >= 0);

  function begin(room, r) {
    Object.assign(r, { stage: 'pick', clip: '', by: [], takes: new Map(), pcm: new Map() });
    setPhase(room, 'vote', room.opts.vote * 1000);
  }
  function record(room) {
    const r = room.round;
    const n = tally(r);
    const max = Math.max(0, ...n.values());
    const fresh = CLIPS.filter((c) => !room.used.includes(`dub:${c.id}`));
    r.clip = any(max ? [...n].filter(([, v]) => v === max).map(([k]) => k) : (fresh.length ? fresh : CLIPS).map((c) => c.id));
    if (!room.used.includes(`dub:${r.clip}`)) room.used.push(`dub:${r.clip}`);
    r.votes.clear();
    r.stage = 'best';
    r.by = castOf(clipOf(r.clip), r.ids);
    setPhase(room, 'act', room.opts.act * 1000);
  }
  function show(room) {
    if (!room.round.takes.size) return cancel(room, 'ما وصل ولا تسجيل، نجرّب مقطعًا ثانيًا.');
    room.voids = 0;
    return setPhase(room, 'read', LEAD_MS + clipOf(room.round.clip).dur * 1000 + TAIL_MS);
  }

  /** تسجيل جملة: يحل محل السابق. */
  function take(room, p, d) {
    const r = room.round;
    if (room.phase !== 'act' || r.id !== d.round || !Number.isInteger(d.n) || !(r.by[d.n] || []).includes(p.id)) return null;
    const line = clipOf(r.clip).lines[d.n];
    const max = Math.ceil((line.e - line.s + SPARE) * 25) * FRAME;
    if (typeof d.pcm !== 'string' || d.pcm.length > max * 1.4 || !/^[A-Za-z0-9+/]+=*$/.test(d.pcm)) return err('التسجيل لم يصل. سجّله مرة ثانية.');
    const buf = Buffer.from(d.pcm, 'base64');
    if (!buf.length || buf.length % FRAME || buf.length > max) return err('التسجيل لم يصل. سجّله مرة ثانية.');
    const key = `${d.n}:${p.id}`;
    r.pcm.delete(r.takes.get(key));
    const id = uid();
    r.takes.set(key, id);
    r.pcm.set(id, buf);
    return OK;
  }
  /** خلّص تسجيله. وضغطة ثانية ترجعه ليعدّل ما دام غيره يسجل. */
  function done(room, p, on) {
    const r = room.round;
    if (room.phase !== 'act' || !r.ids.includes(p.id)) return null;
    if (on) r.ready.add(p.id); else r.ready.delete(p.id);
    settle(room);
    return OK;
  }
  function vote(room, p, d) {
    const r = room.round;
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
      record(room);
      return true;
    }
    if (room.phase === 'act') {
      if (!force && on.some((p) => !r.ready.has(p.id))) return false;
      show(room);
      return true;
    }
    if (room.phase === 'read') {
      if (!force) return false;
      setPhase(room, 'vote', room.opts.vote * 1000);
      return true;
    }
    if (room.phase === 'vote') {
      if (!force && on.some((p) => !r.votes.has(p.id))) return false;
      for (const [id, n] of tally(r)) give(room, id, n);
      setPhase(room, 'result', 45_000);
      return true;
    }
    return false;
  }
  /** خرج لاعب: ما سجّله يبقى في المشهد، وما لم يسجّله يبقى بالصوت الأصلي. */
  function drop(room, id) {
    const r = room.round;
    if (room.phase !== 'read' && r.stage === 'pick' && r.ids.length < MIN) return cancel(room, 'لم يبقَ عدد كافٍ من اللاعبين.');
    for (const [k, v] of r.votes) if (v === id && r.stage === 'best') r.votes.delete(k);
    return settle(room);
  }

  function view(room, v) {
    const r = room.round;
    Object.assign(v, { stage: r.stage, clip: r.clip });
    if (r.stage === 'pick') { v.votes = [...r.votes].map(([by, to]) => ({ by, to })); return v; }
    v.by = r.by;
    v.names = Object.fromEntries(r.by.flat().map((id) => [id, r.names.get(id)]));
    if (room.phase === 'act') v.got = Object.fromEntries(r.ids.map((id) => [id, linesOf(r, id).filter((n) => r.takes.has(`${n}:${id}`)).length]));
    else if (!r.void) {
      v.takes = [...r.takes].map(([k, id]) => ({ n: +k.split(':')[0], by: k.split(':')[1], id }));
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
  /** التسجيل نفسه، ويُطلب برقمه. */
  const pcm = (room, id) => { const b = room.round && room.round.pcm && room.round.pcm.get(id); return b ? Buffer.from(b) : null; };
  return { pcm, begin, take, done, vote, settle, drop, view, mine };
};
Object.assign(module.exports, { CLIPS, castOf, FRAME, LEAD_MS });
