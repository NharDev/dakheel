/* global S, $, esc, btn, icon, say, toast, on, acts, forms, dialogs, store, paint, bar, Board, Sfx, MODES, MODE_ICON, memesOpen, openDialog, face, homeFace, byId, editing */
/** الساوند بورد، وصور GIF، ولوحة الرسم، ومستوى اللاعب. */

// ------------------------------------------------------------------ الساوند بورد

let boardOpen = false;
const mySounds = () => store.get('sounds') || [];
function drawBoard() {
  const own = mySounds();
  $('#board').innerHTML = `<div class="pads">${Board.names.map((n, i) => `<button type="button" data-act="sound" data-n="${i}">${n}</button>`).join('')}
    ${own.map((x, i) => `<span class="mine1"><button type="button" data-act="sound" data-own="${i}">${esc(x.label)}</button><button type="button" data-act="delsound" data-i="${i}" aria-label="احذف ${esc(x.label)}">${icon('x')}</button></span>`).join('')}
    ${own.length < 6 ? `<label class="addpad">${icon('plus')}أضف صوتك<input type="file" id="newsound" accept="audio/*"></label>` : ''}</div>`;
}
acts.board = () => {
  boardOpen = !boardOpen;
  if (boardOpen) { drawBoard(); if (memesOpen) acts.memes(); }
  $('#board').hidden = !boardOpen;
  if (S) bar();
};
acts.sound = (d) => say('sound', d.own === undefined ? { n: +d.n } : { own: mySounds()[d.own].data, label: mySounds()[d.own].label });
acts.delsound = (d) => { store.set('sounds', mySounds().filter((_, i) => i !== +d.i)); drawBoard(); };
document.addEventListener('change', async ({ target: e }) => {
  if (e.id !== 'newsound' || !e.files[0]) return;
  const f = e.files[0];
  try {
    if (f.size > 12e6) throw new Error('big');
    const data = await Board.trim(f);
    store.set('sounds', [...mySounds(), { label: f.name.replace(/\.\w+$/, '').slice(0, 18), data }].slice(0, 6));
    if (!mySounds().some((x) => x.data === data)) toast('ذاكرة المتصفح ممتلئة، احذف صوتًا قديمًا.');
    else toast('أُضيف صوتك. نأخذ منه أول أربع ثوانٍ ونصف.');
  } catch { toast('لم نستطع قراءة هذا الصوت، جرّب ملفًا آخر.'); }
  drawBoard();
});
on.sound = (d) => {
  if (d.own) Board.own(d.own); else Board.play(d.n);
  const at = [...document.querySelectorAll(`#court [data-id="${CSS.escape(d.id)}"]`)].map((x) => ($('.halo,.pic', x) || x).getBoundingClientRect()).find((r) => r.width && r.bottom > 0 && r.top < innerHeight);
  const t = document.createElement('div');
  t.className = 'said';
  t.innerHTML = `${icon('sound')}${at ? '' : `${esc(d.name)}: `}${esc(d.own ? d.label || 'صوت' : Board.names[d.n])}`;
  t.style.left = `${at ? Math.min(innerWidth - 70, Math.max(70, at.left + at.width / 2)) : innerWidth / 2}px`;
  t.style.top = `${at ? Math.max(70, at.top) : innerHeight * 0.55}px`;
  document.documentElement.append(t);
  setTimeout(() => t.remove(), 1900);
};

// ------------------------------------------------------------------ صور GIF

const gifUrl = (id, size = '200') => `https://i.giphy.com/media/${id}/${size}.webp`;
const gifImg = (id) => `<img class="gif" src="${gifUrl(esc(id))}" alt="GIF" loading="lazy">`;
const Gif = { q: '', at: 0, more: false, busy: false, list: [], tag: 0 };
const GIF_TOPICS = { '': 'رائج', laugh: 'ضحك', 'shocked reaction': 'صدمة', suspicious: 'شك', 'cat meme': 'قطط', dance: 'رقص', facepalm: 'إحباط', bye: 'باي' };
function askGifs(q, at = 0) {
  if (Gif.busy && at) return;
  Object.assign(Gif, { q, at, busy: true, tag: Gif.tag + 1 });
  if (!at) { Gif.list = []; $('#giflist').innerHTML = '<p class="none">نبحث...</p>'; }
  document.querySelectorAll('#giftopics button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.q === q));
  say('gifs', { q, at, tag: Gif.tag });
}
on.gifs = (d) => {
  if (d.tag !== Gif.tag) return;
  Object.assign(Gif, { busy: false, more: !!d.more, list: Gif.list.concat(d.list) });
  if (d.off) { $('#giflist').innerHTML = '<p class="none">بحث الـGIF ليس مفعّلًا بعد. انسخ رابط أي صورة من giphy.com وألصقه في المحادثة، وتظهر متحركة.</p>'; return; }
  if (!Gif.list.length) { $('#giflist').innerHTML = `<p class="none">${d.fail ? 'لم يرد موقع Giphy. جرّب بعد قليل.' : 'لا نتائج. جرّب كلمة ثانية.'}</p>`; return; }
  // عمودان: كل صورة تذهب إلى الأقصر
  const cols = [[], []]; const h = [0, 0];
  for (const g of Gif.list) { const c = h[0] <= h[1] ? 0 : 1; cols[c].push(g); h[c] += g.r; }
  $('#giflist').innerHTML = cols.map((c) => `<div>${c.map((g) => `<button type="button" data-act="sendgif" data-g="${esc(g.id)}" aria-label="${esc(g.t || 'GIF')}" style="aspect-ratio:${(1 / g.r).toFixed(3)}"><img src="${gifUrl(esc(g.id), '200w')}" alt="" loading="lazy"></button>`).join('')}</div>`).join('');
};
acts.gifs = () => {
  const el = $('#gifs');
  el.hidden = !el.hidden;
  if (el.hidden) return;
  if (!el.innerHTML) {
    el.innerHTML = `<form data-form="gifs"><input id="gifq" name="q" maxlength="50" autocomplete="off" placeholder="ابحث عن GIF" aria-label="ابحث عن GIF"></form><nav id="giftopics">${Object.entries(GIF_TOPICS).map(([q, l]) => `<button type="button" data-act="giftopic" data-q="${q}">${l}</button>`).join('')}</nav><div id="giflist"></div><small dir="ltr">Powered by GIPHY</small>`;
    $('#giflist').addEventListener('scroll', (e) => { const l = e.target; if (Gif.more && !Gif.busy && l.scrollHeight - l.scrollTop - l.clientHeight < 300) askGifs(Gif.q, Gif.at + 24); });
  }
  askGifs(Gif.q);
  if (matchMedia('(pointer:fine)').matches) $('#gifq').focus();
};
acts.giftopic = (d) => { $('#gifq').value = ''; askGifs(d.q); };
acts.sendgif = (d) => { say('chat', { gif: d.g }); $('#gifs').hidden = true; };
forms.gifs = (f) => askGifs(f.q.trim());
let gifTimer;
document.addEventListener('input', ({ target: e }) => { if (e.id === 'gifq') { clearTimeout(gifTimer); gifTimer = setTimeout(() => askGifs(e.value.trim()), 450); } });

// ------------------------------------------------------------------ لوحة الرسم

const INKS = ['#1b1b1b', '#ffffff', '#8c8c8c', '#d7342c', '#f08a24', '#f5cf33', '#3aa655', '#1f8a9e', '#2f6fde', '#7b48c9', '#e56fa5', '#8a5a34'];
const PENS = [6, 14, 30, 54];
const Easel = (() => {
  const W = 1000; const H = 680;
  let round = ''; let list = []; let color = 0; let pen = 1; let n = 0;
  let live = null; // الخط الذي أرسمه الآن: { x, y, p }
  const el = () => $('#easel');
  const cx = () => $('canvas', el()).getContext('2d');
  /** في «تلفون خربان» كل واحد يرسم لوحته وحده، ولا يراها أحد حتى القراءة. */
  const solo = () => S.mode === 'phone' && S.phase === 'write' && S.me.task === 'draw' && (!S.me.answer || editing === S.round.id);
  const mineNow = () => !!S && (solo() || (S.phase === 'act' && S.mode === 'draw' && S.round.star === S.me.id));
  function line(s) {
    const g = cx();
    g.strokeStyle = INKS[s.c]; g.lineWidth = s.w; g.lineCap = g.lineJoin = 'round';
    g.beginPath(); g.moveTo(s.p[0], s.p[1]);
    if (s.p.length === 2) g.lineTo(s.p[0] + 0.1, s.p[1]);
    for (let i = 2; i < s.p.length; i += 2) g.lineTo(s.p[i], s.p[i + 1]);
    g.stroke();
  }
  function all() { const g = cx(); g.fillStyle = '#fff'; g.fillRect(0, 0, W, H); list.forEach(line); }
  function add(s) { list.push(s); line(s); }
  function apply(d) {
    if (d.k === 's') return add(d);
    if (d.k === 'c') list = []; else { const last = list.length && list[list.length - 1].n; list = list.filter((x) => x.n !== last); }
    return all();
  }
  const tools = () => `<div class="inks">${INKS.map((c, i) => `<button type="button" data-act="inkcolor" data-c="${i}" style="background:${c}" aria-label="لون ${i + 1}" aria-pressed="${i === color}"></button>`).join('')}</div>
    <div class="pens">${PENS.map((w, i) => `<button type="button" data-act="pen" data-w="${i}" aria-label="حجم ${i + 1}" aria-pressed="${i === pen}"><i style="width:${w / 2 + 3}px;height:${w / 2 + 3}px"></i></button>`).join('')}<button type="button" data-act="undo">تراجع</button><button type="button" data-act="wipe">امسح الكل</button></div>`;
  function flush() {
    if (!live || live.p.length <= live.sent) return;
    const p = live.p.slice(Math.max(0, live.sent - 2)); // نبدأ من آخر نقطة أُرسلت حتى لا ينقطع الخط
    live.sent = live.p.length;
    const s = { k: 's', n, c: color, w: PENS[pen], p };
    list.push(s);
    say('ink', s);
  }
  setInterval(flush, 60);
  function point(e) {
    const r = $('canvas', el()).getBoundingClientRect();
    return [((e.clientX - r.left) / r.width) * W, ((e.clientY - r.top) / r.height) * H].map((v) => Math.round(Math.max(-40, Math.min(1040, v))));
  }
  function down(e) {
    if (!mineNow() || e.button) return;
    e.preventDefault();
    e.target.setPointerCapture(e.pointerId);
    n += 1;
    live = { p: point(e), sent: 0 };
    line({ c: color, w: PENS[pen], p: live.p });
  }
  function move(e) {
    if (!live) return;
    for (const x of e.getCoalescedEvents?.().length ? e.getCoalescedEvents() : [e]) {
      const p = point(x); const l = live.p.length;
      if (Math.hypot(p[0] - live.p[l - 2], p[1] - live.p[l - 1]) < 3) continue;
      live.p.push(...p);
      line({ c: color, w: PENS[pen], p: live.p.slice(-4) });
      if (live.p.length - live.sent > 200) flush();
    }
  }
  function up() { flush(); live = null; }
  const mark = (sel, v, k) => el().querySelectorAll(sel).forEach((b) => b.setAttribute('aria-pressed', +b.dataset[k] === v));
  acts.inkcolor = (d) => { color = +d.c; mark('.inks button', color, 'c'); };
  acts.pen = (d) => { pen = +d.w; mark('.pens [data-w]', pen, 'w'); };
  acts.undo = () => { up(); say('ink', { k: 'u' }); apply({ k: 'u' }); };
  acts.wipe = () => { live = null; say('ink', { k: 'c' }); apply({ k: 'c' }); };
  on.ink = (d) => { if (d.round === round) apply(d); };
  on.inkall = (d) => { if (d.round !== round || (mineNow() && list.length > d.ink.length)) return; list = d.ink.slice(); n = list.reduce((m, x) => Math.max(m, x.n), n); all(); };
  return {
    /** عاد الاتصال: قد يكون فاتنا جزء من الرسمة. */
    forget() { round = ''; },
    /** يرسل ما بقي من الخط الأخير قبل أن تنتقل الرسمة. */
    done: () => flush(),
    sync() {
      const show = !!S && !!S.round && (solo() || (S.mode === 'draw' && ['act', 'result'].includes(S.phase) && !S.round.void));
      el().hidden = !show;
      if (!show) { round = ''; live = null; return; }
      if (!$('canvas', el())) {
        el().innerHTML = `<canvas width="${W}" height="${H}" aria-label="الرسمة"></canvas><div class="tools1"></div>`;
        const c = $('canvas', el());
        c.addEventListener('pointerdown', down); c.addEventListener('pointermove', move);
        for (const k of ['pointerup', 'pointercancel', 'lostpointercapture']) c.addEventListener(k, up);
      }
      if (round !== S.round.id) { round = S.round.id; list = []; live = null; all(); say('inkall'); }
      if (!mineNow()) live = null;
      el().classList.toggle('mine2', mineNow());
      paint($('.tools1', el()), mineNow() ? tools() : '');
    }
  };
})();

// ------------------------------------------------------------------ مستوى اللاعب

/** محفوظ في متصفحه فقط: كم لعبة لعب وكم فاز، ومستواه. */
const RANKS = ['مبتدئ', 'مشبوه', 'محقق', 'ذيب', 'داهية', 'أسطورة'];
const Stats = {
  last: '',
  get: () => store.get('stats') || { xp: 0, played: {}, won: {} },
  level(xp) { const l = Math.floor(Math.sqrt(xp / 40)); return { l: l + 1, from: l * l * 40, to: (l + 1) * (l + 1) * 40, rank: RANKS[Math.min(RANKS.length - 1, Math.floor(l / 3))] }; },
  /** نهاية كل لعبة تُحسب مرة واحدة، حتى لو أُعيد فتح الصفحة. */
  watch() {
    if (S.phase !== 'end' || !S.me.in || !S.round) return;
    const s = Stats.get();
    if (s.last === S.round.id) return;
    const me = byId(S.me.id);
    const top = Math.max(...S.players.map((p) => p.score));
    const won = S.mode === 'mafia' ? !!(S.round.cast.find((c) => c.id === me.id) || {}).won : top > 0 && me.score === top;
    const before = Stats.level(s.xp).l;
    s.last = S.round.id;
    s.played[S.mode] = (s.played[S.mode] || 0) + 1;
    if (won) s.won[S.mode] = (s.won[S.mode] || 0) + 1;
    s.xp += 15 + (won ? 25 : 0) + Math.min(20, me.score * 2);
    store.set('stats', s);
    const now = Stats.level(s.xp);
    if (now.l > before) { toast(`وصلت إلى المستوى ${now.l}: ${now.rank}`); Sfx.play('win'); }
  }
};
dialogs.stats = () => {
  const s = Stats.get();
  const v = Stats.level(s.xp);
  const sum = (o) => Object.values(o).reduce((a, b) => a + b, 0);
  const rows = Object.keys(MODES).filter((k) => s.played[k]).sort((a, b) => s.played[b] - s.played[a]);
  return `<h2>مستواك</h2><div class="lvl"><span class="halo">${S ? face(byId(S.me.id)) : homeFace()}</span><div><b>المستوى ${v.l}</b><p>${v.rank}</p><i style="--w:${Math.round(((s.xp - v.from) / (v.to - v.from)) * 100)}%"></i><small>${v.to - s.xp} نقطة للمستوى القادم</small></div></div>
    ${rows.length ? `<p>لعبت ${sum(s.played)}، وفزت ${sum(s.won)}.</p><ul class="lvls">${rows.map((k) => `<li class="m-${k}">${icon(MODE_ICON[k])}<b>${MODES[k].name}</b><small>لعبت ${s.played[k]}</small><em>${icon('cup')}${s.won[k] || 0}</em></li>`).join('')}</ul>` : '<p>لم تكمل أي لعبة بعد. أول لعبة تكملها ترفع مستواك.</p>'}
    <p class="hint">محفوظ في هذا المتصفح فقط.</p>`;
};
