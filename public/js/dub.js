/* global S, $, esc, btn, icon, face, nameTag, who, cinema, JOKES, MODE_TEXT, box, head, acts, dialogs, opened, say, toast, party, screens, voted, nextBtn, reveal, FLAG_TEXT, RULES, render, paint, Voice, Adpcm, Sfx, Prefs, CATALOG, group, skew, wsReady, session */
/**
 * الدوبلاج: مشغّل المشهد، وغرفة التسجيل، والعرض للكل معًا.
 * الفيديو ملف بلا صوت، والصوت الأصلي ملف وحده، فنسكت الأصلي في الجملة المدبلجة فقط ونضع تسجيل اللاعب مكانها.
 */

Object.assign(JOKES, { dub: ['الأوسكار بالطريق', 'والله أحسن من الأصلي', 'وظّفوه بسبيستون', 'صاحب الصوت الأصلي استقال'] });
const clipBy = (id) => CATALOG.CLIPS.find((c) => c.id === id);
const clipFile = (c, ext) => `/dub/${c.id}.${ext}?v=${c.v}`;
const secs = (n) => `${Math.round(n)} ث`;

// ------------------------------------------------------------------ الصوت

const Studio = {
  ctx: null, songs: new Map(), takes: new Map(),
  /** يعمل بعد أول ضغطة في الصفحة. قبلها يبقى المشهد صامتًا ويلحقه الصوت حين يُسمح به. */
  wake() {
    if (!Studio.ctx) {
      Studio.ctx = new AudioContext({ latencyHint: 'interactive' });
      Studio.out = new DynamicsCompressorNode(Studio.ctx, { threshold: -3, knee: 0, ratio: 20, attack: 0.002, release: 0.1 });
      Studio.vol = new GainNode(Studio.ctx);
      Studio.vol.connect(Studio.out).connect(Studio.ctx.destination);
    }
    if (Studio.ctx.state !== 'running') Studio.ctx.resume().catch(() => {});
    Studio.vol.gain.value = Prefs.sound.volume / 100;
    if (Studio.ctx.setSinkId && Studio.sink !== Prefs.sound.out) { Studio.sink = Prefs.sound.out; Studio.ctx.setSinkId(Studio.sink).catch(() => {}); }
    return Studio.ctx;
  },
  live: () => !!Studio.ctx && Studio.ctx.state === 'running',
  /** يحفظ النتيجة، وإن فشل التنزيل ينساها لتُعاد المحاولة. */
  once(map, key, make) {
    if (!map.has(key)) map.set(key, make().catch((e) => { map.delete(key); throw e; }));
    return map.get(key);
  },
  async bytes(url) {
    for (let i = 0; ; i++) {
      try { const r = await fetch(url); if (!r.ok) throw new Error(url); return await r.arrayBuffer(); } catch (e) { if (i === 2) throw e; await new Promise((f) => setTimeout(f, 500)); }
    }
  },
  song: (c) => Studio.once(Studio.songs, c.id, async () => Studio.wake().decodeAudioData(await Studio.bytes(clipFile(c, 'm4a')))),
  take: (id) => Studio.once(Studio.takes, id, async () => {
    const b = new Uint8Array(await Studio.bytes(`/v/${session.code}/${id}`));
    return Studio.buffer(Array.from({ length: b.length / 324 }, (_, i) => Adpcm.decode(b.slice(i * 324, i * 324 + 324))));
  }),
  /** مقاطع 16 كيلوهرتز تصير صوتًا واحدًا، ويُرفع الصوت الخافت حتى يتساوى الجميع. */
  buffer(parts) {
    const all = new Float32Array(parts.reduce((n, p) => n + p.length, 0));
    let at = 0;
    for (const p of parts) { all.set(p, at); at += p.length; }
    let peak = 0;
    for (const x of all) peak = Math.max(peak, Math.abs(x));
    const k = Math.min(16, 0.8 / Math.max(peak, 0.001));
    const fade = Math.min(240, all.length >> 1);
    for (let i = 0; i < all.length; i++) all[i] *= k * Math.min(1, i / fade, (all.length - 1 - i) / fade);
    const buf = Studio.wake().createBuffer(1, all.length, 16000);
    buf.copyToChannel(all, 0);
    buf.peak = peak;
    return buf;
  }
};
document.addEventListener('pointerdown', () => { if (Studio.ctx) Studio.wake(); }, true);

// ------------------------------------------------------------------ المشغّل

/** شاشة واحدة: فيديو وترجمة، وتعمل على ساعة. الساعة محلية، أو ساعة السيرفر حين يشاهد الكل معًا. */
class Screen {
  constructor(el) {
    this.el = el;
    el.innerHTML = '<div class="screen"><video muted playsinline preload="auto" disablepictureinpicture></video><div class="veil"></div><div class="subs"></div></div>';
    this.video = $('video', el);
    this.video.muted = true;
    this.video.onloadedmetadata = () => $('.screen', el).style.setProperty('--ar', this.video.videoWidth / this.video.videoHeight);
    this.subs = $('.subs', el);
    this.veil = $('.veil', el);
    this.nodes = [];
    setInterval(() => this.tick(), 60);
  }
  show(c) {
    if (this.clip === c) return;
    this.stop();
    this.clip = c;
    this.video.poster = clipFile(c, 'webp');
    this.video.src = clipFile(c, 'mp4');
    paint(this.subs, '');
  }
  /** يقف على لقطة ساكنة. */
  still(t) { this.stop(); this.video.currentTime = t; }
  /**
   * from و to بثواني المقطع. takes: [{ n, buf }]. sound: هل نسمع الأصلي. clock: ساعة خارجية تعطي الثانية الحالية.
   * subs: كيف تُكتب الجملة الحالية.
   */
  async play({ from = 0, to = this.clip.dur, takes = [], sound = true, clock, subs, onend }) {
    this.stop();
    const run = { from, to, takes, sound, subs, onend, clock };
    this.run = run;
    const song = sound ? Studio.song(this.clip) : Promise.resolve(null);
    Promise.all([song, ...takes.map((t) => (t.buf ? t : Studio.take(t.id).then((buf) => { t.buf = buf; }).catch(() => { t.lost = true; })))]).then(([s]) => { run.song = s; run.ready = true; }, () => { run.ready = true; });
    if (clock) return this.tick();
    // محليًا: لا تبدأ الساعة قبل أن تجهز اللقطة والصوت
    const seen = new Promise((r) => { this.video.addEventListener('seeked', r, { once: true }); setTimeout(r, 1500); });
    this.video.currentTime = from;
    await seen;
    for (let i = 0; i < 60 && !run.ready && this.run === run; i++) await new Promise((r) => setTimeout(r, 50));
    if (this.run !== run) return undefined;
    const t0 = performance.now();
    run.clock = () => from + (performance.now() - t0) / 1000;
    run.begun = true;
    run.onbegin?.();
    return this.tick();
  }
  stop() {
    this.run = null;
    this.hush();
    this.video.pause();
  }
  hush() { for (const n of this.nodes) { try { n.stop(); } catch { /* انتهى وحده */ } n.disconnect(); } this.nodes = []; }
  sound(run, p) {
    const { ctx, vol } = Studio;
    const now = ctx.currentTime + 0.03;
    const at = (t) => now + Math.max(0, t - p);
    const add = (buf, gain, t, len) => {
      const n = new AudioBufferSourceNode(ctx, { buffer: buf });
      n.connect(gain).connect(vol);
      const skip = Math.max(0, p - t);
      if (skip < buf.duration) { n.start(at(t), skip, len); this.nodes.push(n); }
    };
    if (run.song) {
      const g = new GainNode(ctx, { gain: 1 });
      const { lines } = this.clip;
      for (const n of [...new Set(run.takes.filter((t) => t.buf).map((t) => t.n))].sort((a, b) => a - b)) {
        const l = lines[n];
        if (l.e <= p) continue;
        g.gain.setTargetAtTime(0, at(l.s - 0.05), 0.015);
        if (!run.takes.some((t) => t.n === n + 1 && t.buf && lines[n + 1].s - l.e < 0.15)) g.gain.setTargetAtTime(1, at(l.e), 0.03);
      }
      add(run.song, g, 0, Math.max(0.05, run.to - Math.max(0, p)));
    }
    for (const t of run.takes) if (t.buf) add(t.buf, new GainNode(ctx, { gain: 1 }), this.clip.lines[t.n].s);
  }
  tick() {
    const run = this.run;
    if (!run || !run.clock) return;
    if (!this.el.isConnected || !this.el.getClientRects().length) return this.stop();
    const p = run.clock();
    const v = this.video;
    if (p >= run.to) { this.stop(); run.onend?.(); return; }
    if (p >= 0) {
      if (v.paused) { v.currentTime = p; v.play().catch(() => {}); } else if (!v.seeking && Math.abs(v.currentTime - p) > 0.3) v.currentTime = p;
    }
    if (run.ready && !run.heard && Studio.live()) { run.heard = true; this.sound(run, p); }
    if (run.subs) paint(this.subs, run.subs(this.clip.lines.findIndex((l) => p >= l.s - 0.1 && p < l.e + 0.25), p));
  }
}

const lineText = (l) => `<p>${esc(l.ar)}</p><small dir="ltr">${esc(l.en)}</small>`;
const plainSubs = (c) => (i) => (i < 0 ? '' : `<div><b>${esc(c.cast[c.lines[i].c])}</b>${lineText(c.lines[i])}</div>`);
/** في العرض: صورة من يمثّل الجملة واسمه فوق ترجمتها. */
const castSubs = (c, r) => (i) => {
  if (i < 0) return '';
  const by = r.takes.filter((t) => t.n === i).map((t) => who(t.by, r.names[t.by]));
  return `<div>${by.length ? `<span class="act1">${by.map((p) => `<span class="face">${face(p)}</span><b>${esc(p.name)}</b>`).join('')}</span>` : `<b>${esc(c.cast[c.lines[i].c])}</b>`}${lineText(c.lines[i])}</div>`;
};

// ------------------------------------------------------------------ المشهد داخل الروم

const Dub = (() => {
  let screen = null;
  let key = ''; // المرحلة التي جهّزناها
  let at = 0; // ترتيب الجملة بين جملي
  let state = ''; // listen | count | rec | mine | all
  let own = new Map(); // رقم الجملة -> تسجيلي هنا
  let unsent = new Map(); // ما لم يؤكده السيرفر: رقم الجملة -> { pcm, was }
  let job = 0; // رقم العملية الحالية، فإذا بدأت غيرها تتوقف
  const el = () => $('#dub');
  const part = (c) => $(`.${c}`, el());
  const myLine = () => S.me.lines[at];
  const has = (n) => own.has(n) || !!(S.me.takes || {})[n];
  const nap = (ms) => new Promise((r) => setTimeout(r, ms));

  function build() {
    if (screen) return;
    el().innerHTML = '<div class="dhost"></div><div class="dside"><div class="dtop"></div><div class="dline"></div><div class="dbtns"></div></div>';
    screen = new Screen(part('dhost'));
  }
  const set = (s) => { state = s; el().dataset.state = s; draw(); };
  function halt() { job++; Voice.ontake = null; if (screen) { screen.stop(); paint(screen.veil, ''); } state = ''; if (el()) el().dataset.state = ''; }

  // -------------------------------------------------------------- التسجيل

  async function listen() {
    halt();
    const c = screen.clip;
    const l = c.lines[myLine()];
    set('listen');
    const mine = job;
    await screen.play({ from: Math.max(0, l.s - 0.15), to: Math.min(c.dur, l.e + 0.15), onend: () => { if (mine === job) { screen.still(l.s); set(''); } } });
  }
  async function hearMine() {
    halt();
    const c = screen.clip;
    const n = myLine();
    const l = c.lines[n];
    set('mine');
    const mine = job;
    const t = own.has(n) ? { n, buf: own.get(n) } : { n, id: S.me.takes[n] };
    await screen.play({ from: Math.max(0, l.s - 0.15), to: Math.min(c.dur, l.e + 0.5), takes: [t], onend: () => { if (mine === job) { screen.still(l.s); set(''); } } });
  }
  async function whole() {
    halt();
    const c = screen.clip;
    set('all');
    const mine = job;
    const takes = S.me.lines.filter(has).map((n) => (own.has(n) ? { n, buf: own.get(n) } : { n, id: S.me.takes[n] }));
    await screen.play({ takes, subs: plainSubs(c), onend: () => { if (mine === job) { paint(screen.subs, ''); go(at, false); } } });
  }
  async function record() {
    halt();
    const c = screen.clip;
    const n = myLine();
    const l = c.lines[n];
    screen.still(l.s);
    set('count');
    const mine = job;
    const ended = () => mine !== job;
    try { await Voice.arm(); } catch (e) { if (!ended()) { set(''); toast(e.message); } return; }
    if (ended()) return;
    for (const k of [3, 2, 1]) { paint(screen.veil, `<b class="count">${k}</b>`); Sfx.play('tick'); await nap(600); if (ended()) return; }
    paint(screen.veil, '<b class="onair">تسجيل</b>');
    const parts = [];
    // المايك يتأخر قليلًا عن الكلام: أول المقاطع سبقت بداية الجملة فنتركها، ونسجل بعد نهايتها ما يعوضها
    let skip = Voice.lag();
    const want = Math.ceil((l.e - l.s + 0.4) * 25);
    let finish;
    const full = new Promise((r) => { finish = r; });
    set('rec');
    el().style.setProperty('--len', `${l.e - l.s}s`);
    const t0 = performance.now();
    const run = { from: l.s, to: Math.min(c.dur, l.e + 0.4), sound: false, onend: () => {} };
    await screen.play(run);
    if (ended()) return;
    const bar = $('.fill', el());
    if (bar) bar.classList.add('go');
    Voice.ontake = (pcm) => { if (skip-- > 0) return; parts.push(pcm.slice()); if (parts.length >= want) finish(); };
    await Promise.race([full, nap((l.e - l.s) * 1000 + 1500)]);
    if (ended()) return;
    halt();
    const buf = parts.length ? Studio.buffer(parts.map((p) => Float32Array.from(p, (x) => x / 32768))) : { peak: 0 };
    if (buf.peak < 0.01) { screen.still(l.s); set(''); toast('ما سمعنا صوتك. قرّب من المايك، أو اختر مايكًا ثانيًا من القائمة ثم الصوت.'); return; }
    console.debug('take', n, parts.length, Math.round(performance.now() - t0));
    own.set(n, buf);
    let raw = '';
    for (const p of parts) for (const b of Adpcm.encode(p)) raw += String.fromCharCode(b);
    unsent.set(n, { pcm: btoa(raw), was: (S.me.takes || {})[n] || '', sent: 0 });
    flush();
    hearMine();
  }
  /** يبقى التسجيل عندنا حتى يظهر في حالة السيرفر، فانقطاع الشبكة لا يضيّعه. */
  function flush() {
    if (!S || S.phase !== 'act' || S.mode !== 'dub') return unsent.clear();
    for (const [n, x] of unsent) {
      const now = (S.me.takes || {})[n];
      if (now && now !== x.was) unsent.delete(n);
      else if (wsReady() && Date.now() - x.sent > 4000) { x.sent = Date.now(); say('take', { round: S.round.id, n, pcm: x.pcm }); }
    }
    return undefined;
  }
  setInterval(() => { if (unsent.size) flush(); }, 1000);

  function go(i, play = true) {
    halt();
    at = Math.max(0, Math.min(S.me.lines.length - 1, i));
    if (screen.clip) screen.still(screen.clip.lines[myLine()].s);
    draw();
    if (play) listen();
  }

  function draw() {
    if (!S || S.phase !== 'act') return;
    const r = S.round;
    const c = screen.clip;
    const l1 = S.me.lines;
    if (S.me.fin || !l1 || !l1.length) {
      paint(part('dtop'), ''); paint(part('dline'), '');
      paint(part('dbtns'), `${btn('duball', 'next', state === 'all' ? 'أوقف' : 'شوف المشهد', 'ghost')}${S.me.fin ? btn('dubfin', 'pen', 'عدّل تسجيلي', 'ghost', 'data-on=""') : ''}`);
      return;
    }
    const n = myLine();
    const l = c.lines[n];
    const done = l1.filter(has).length;
    const busy = ['count', 'rec'].includes(state);
    const roles = [...new Set(l1.map((x) => c.lines[x].c))];
    paint(part('dtop'), `<div class="role1"><small>${roles.length > 1 ? 'شخصياتك' : 'شخصيتك'}</small><b>${roles.map((x) => `<span class="${x === l.c ? 'now1' : ''}">${esc(c.cast[x])}</span>`).join('')}</b></div>
      <div class="dots">${l1.map((x, i) => `<button type="button" data-act="dubgo" data-i="${i}" data-k="dg${i}" class="${has(x) ? 'has' : ''}" aria-current="${i === at}" aria-label="الجملة ${i + 1}${has(x) ? '، مسجلة' : ''}"${busy ? ' disabled' : ''}>${has(x) ? icon('check') : i + 1}</button>`).join('')}</div>`);
    paint(part('dline'), `<div class="fill"></div><p>${esc(l.ar)}</p><small dir="ltr">${esc(l.en)}</small><em>${secs(l.e - l.s)}</em>`);
    const last = at === l1.length - 1;
    const missing = l1.findIndex((x) => !has(x));
    const next = done === l1.length ? btn('dubfin', 'check', 'خلّصت', 'solid', 'data-on="1"') : has(n) || !last ? btn('dubgo', 'next', 'الجملة التالية', has(n) ? 'solid' : 'ghost', `data-i="${has(n) && last ? missing : (at + 1) % l1.length}"`) : '';
    paint(part('dbtns'), busy ? btn('dubstop', 'x', 'ألغِ', 'ghost')
      : `${btn('dublisten', 'sound', state === 'listen' ? 'تسمع الأصلي...' : 'اسمع الأصلي', 'ghost')}${btn('dubrec', 'mic', has(n) ? 'أعد التسجيل' : 'سجّل صوتك', has(n) ? 'ghost' : 'recbtn')}${has(n) ? btn('dubmine', 'next', state === 'mine' ? 'تسمع صوتك...' : 'اسمع صوتك', 'ghost') : ''}${next}
        <div class="low1">${btn('duball', null, state === 'all' ? 'أوقف المشهد' : 'شوف المشهد كاملًا', 'link')}${done && done < l1.length ? btn('dubfin', null, 'يكفي، والباقي بالصوت الأصلي', 'link', 'data-on="1"') : ''}</div>`);
    if (r.stage) el().dataset.state = state;
  }

  // -------------------------------------------------------------- العرض

  function together() {
    const r = S.round;
    const c = clipBy(r.clip);
    const ends = S.endsAt;
    const clock = () => c.dur + r.tail / 1000 - (ends - Date.now() - skew) / 1000;
    screen.play({ takes: r.takes.map((t) => ({ ...t })), clock, subs: castSubs(c, r), onend: () => paint(screen.subs, '') });
    screen.run.lead = true;
  }
  function again() {
    const c = clipBy(S.round.clip);
    halt();
    set('all');
    const mine = job;
    screen.play({ takes: S.round.takes.map((t) => ({ ...t })), subs: castSubs(c, S.round), onend: () => { if (mine === job) { paint(screen.subs, ''); set(''); replay(); } } });
    replay();
  }
  function replay() { paint(part('dbtns'), S.phase === 'read' ? '' : btn('dubagain', 'next', state === 'all' ? 'من البداية' : 'شوف المشهد مرة ثانية', 'ghost')); }

  setInterval(() => {
    if (!S || !screen || S.mode !== 'dub' || S.phase !== 'read' || !screen.run) return;
    const p = screen.run.clock ? screen.run.clock() : 0;
    paint(screen.veil, S.pause ? '' : p < 0 ? `<b class="count">${Math.ceil(-p)}</b><span>يبدأ العرض</span>` : Studio.live() ? '' : '<span class="tapme">اضغط هنا ليشتغل الصوت</span>');
  }, 150);

  acts.dublisten = listen;
  acts.dubrec = record;
  acts.dubmine = hearMine;
  acts.dubstop = () => go(at, false);
  acts.dubgo = (d) => go(+d.i);
  acts.duball = () => { if (state === 'all') { paint(screen.subs, ''); go2(); } else whole(); };
  const go2 = () => (S.me.lines && S.me.lines.length && !S.me.fin ? go(at, false) : (halt(), draw()));
  acts.dubagain = again;
  acts.dubfin = (d) => { halt(); if (unsent.size) flush(); say('fin', { on: !!d.on }); };

  return {
    count: () => (S.me.lines || []).filter(has).length,
    get state() { return state; },
    get screen() { return screen; },
    /** عاد الاتصال: نعيد إرسال ما لم يصل. */
    resend() { for (const x of unsent.values()) x.sent = 0; },
    sync() {
      const on = !!S && S.mode === 'dub' && !!S.round && !S.round.void && !!S.round.clip && ['act', 'read', 'vote', 'result'].includes(S.phase);
      el().hidden = !on;
      if (!on) {
        if (key) { halt(); own.clear(); unsent.clear(); Studio.takes.clear(); Voice.disarm(); key = ''; }
        return;
      }
      build();
      const c = clipBy(S.round.clip);
      const k = `${S.round.id}${S.phase}${S.phase === 'read' ? `${S.endsAt}${!!S.pause}` : ''}`;
      if (key !== k) {
        const fresh = !key.startsWith(S.round.id);
        key = k;
        halt();
        if (fresh) { own.clear(); unsent.clear(); at = 0; }
        el().dataset.phase = S.phase;
        screen.show(c);
        paint(screen.subs, '');
        Studio.song(c).catch(() => {});
        if (S.phase === 'act') {
          if (S.me.lines && S.me.lines.length && !S.me.fin) {
            Voice.arm().catch(() => {});
            const first = S.me.lines.findIndex((n) => !has(n));
            go(first < 0 ? 0 : first);
          }
        } else {
          Voice.disarm();
          paint(part('dtop'), ''); paint(part('dline'), ''); replay();
          if (S.phase === 'read' && !S.pause) together();
          if (S.phase !== 'read') screen.still(0);
        }
      }
      if (S.phase === 'act') { flush(); draw(); }
    }
  };
})();

// ------------------------------------------------------------------ الشاشات

function clipCards() {
  const votes = group(S.round.votes);
  const top = Math.max(1, ...Object.values(votes).map((v) => v.length));
  return `<section class="clips">${CATALOG.CLIPS.map((c) => {
    const v = votes[c.id] || [];
    const mine = S.me.vote === c.id;
    return `<article class="clip${mine ? ' picked' : ''}${v.length === top ? ' lead' : ''}"><button type="button" class="pickclip" data-act="vote" data-id="${c.id}" data-k="c${c.id}" aria-pressed="${mine}"${S.me.in ? '' : ' disabled'}>
      <img src="${clipFile(c, 'webp')}" alt="" loading="lazy"><span class="len">${secs(c.dur)}</span><span class="fans">${v.map((id) => `<span class="face">${face(who(id, ''))}</span>`).join('')}</span>
      <b>${esc(c.name)}</b><small>${c.cast.map(esc).join('، ')}</small></button>${btn('dlg', 'next', 'شوفه', 'link', `data-kind="clip" data-id="${c.id}" data-k="v${c.id}"`)}</article>`;
  }).join('')}</section>`;
}
const credit = (c) => `<p class="credit"><bdi>${esc(c.from)}</bdi>، ${esc(c.by)}</p>`;

party.dub = {
  vote() {
    const r = S.round;
    if (r.stage === 'pick') return box('أي مشهد ندبلج؟', `الأكثر أصواتًا يفوز. ${voted()}`) + clipCards();
    return box('مين أحسن دوبلاج؟', `${S.me.in ? 'لا تقدر تختار نفسك. ' : ''}${voted()}`) + stars(false);
  },
  act() {
    const r = S.round;
    const c = clipBy(r.clip);
    const all = Object.entries(r.got);
    const wait = !S.me.in || !S.me.lines || !S.me.lines.length ? ['يسجلون الآن', 'دخلت أثناء الجولة. تتفرج على العرض، وتلعب من القادمة.'] : S.me.fin ? ['وصل صوتك', `خلّص ${all.filter(([id]) => (S.players.find((p) => p.id === id) || {}).done).length} من ${all.length}. العرض يبدأ حين يخلّص الكل.`] : null;
    return `<section class="q dubq">${head()}${wait ? `<h2>${wait[0]}</h2><p class="sub">${wait[1]}</p>` : `<h2>${esc(c.name)}</h2><p class="sub">اسمع الجملة ثم قلّدها بصوتك. لا أحد يسمعك حتى العرض.</p>`}</section>`;
  },
  read: () => `<section class="q dubq">${head()}<h2>بأصواتكم: ${esc(clipBy(S.round.clip).name)}</h2></section>`,
  result() {
    const r = S.round;
    if (r.void) return box(esc(r.void), '', nextBtn());
    const top = Math.max(...r.acted.map((id) => r.fans[id].length));
    const wins = r.acted.filter((id) => r.fans[id].length === top);
    return box(top ? `نجم الدوبلاج: ${wins.map((id) => esc(r.names[id])).join(' و')}` : 'ولا واحد صوّت', top ? 'كل صوت نقطة.' : '', nextBtn()) + stars(true) + credit(clipBy(r.clip));
  }
};
party.dub.end = () => screens.end();
/** من مثّل، وأي شخصية، ومن صوّت له. */
function stars(over) {
  const r = S.round;
  const c = clipBy(r.clip);
  const top = over ? Math.max(1, ...r.acted.map((id) => r.fans[id].length)) : 0;
  return `<section class="cards">${r.acted.map((id) => {
    const p = who(id, r.names[id]);
    const as = [...new Set(r.takes.filter((t) => t.by === id).map((t) => c.cast[c.lines[t.n].c]))];
    const mine = !over && S.me.vote === id;
    return `<button type="button" class="card${mine ? ' picked' : ''}${over && r.fans[id].length === top ? ' best' : ''}" data-act="${over ? 'person' : 'vote'}" data-id="${id}" data-k="d${id}"${!over && (id === S.me.id || !S.me.in) ? ' disabled' : ''}${over ? '' : ` aria-pressed="${mine}"`}>
      <span class="halo">${face(p)}</span><span class="txt">${nameTag(p, id === S.me.id ? ' (أنت)' : '')}<strong>${as.map(esc).join('، ')}</strong></span>${over && r.fans[id].length ? `<em class="pts" dir="ltr">+${r.fans[id].length}</em><small class="by">صوّت له: ${r.fans[id].map(esc).join('، ')}</small>` : ''}</button>`;
  }).join('')}</section>`;
}

dialogs.clip = ({ id }) => { const c = clipBy(id); return `<h2>${esc(c.name)}</h2><div class="dhost" data-clip="${c.id}"></div>${credit(c)}`; };
opened.clip = () => {
  const host = $('#dlg .dhost');
  const c = clipBy(host.dataset.clip);
  const sc = new Screen(host);
  const start = () => { paint(sc.veil, ''); sc.play({ subs: plainSubs(c), onend: () => paint(sc.veil, btn('replayclip', 'next', 'مرة ثانية', 'solid')) }); };
  acts.replayclip = start;
  Studio.wake();
  sc.show(c);
  start();
};

Object.assign(cinema, {
  dubresult() {
    const r = S.round;
    const top = Math.max(...r.acted.map((id) => r.fans[id].length));
    const wins = r.acted.filter((id) => r.fans[id].length === top);
    return top && wins.length === 1 ? reveal('نجم الدوبلاج', who(wins[0], r.names[wins[0]]), esc(r.names[wins[0]]), '', 'dub') : null;
  }
});
Object.assign(FLAG_TEXT, { dub: { quiet: 'اكتم المايكات وقت عرض المشهد' } });
Object.assign(RULES, {
  dub: ['الدوبلاج', ['تصوّتون على مشهد من الكرتون والأفلام القديمة، ثم يوزع الموقع الشخصيات عليكم.', 'اسمع كل جملة من شخصيتك وسجّلها بصوتك، وأعدها كما تريد، ثم انتقل للتي بعدها.', 'حين يخلّص الكل يُعرض المشهد بأصواتكم أمام الجميع، ثم تصوّتون لأحسن دوبلاج. كل صوت نقطة.', 'جملة لم تسجّلها تبقى بالصوت الأصلي.'], 'صمت تام وقت التسجيل: لا كلام ولا محادثة. وكلام مفتوح وقت الاختيار والعرض.']
});
MODE_TEXT.dub = 'سجّلوا أصواتكم على مشهد';
