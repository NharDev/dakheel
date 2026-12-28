/* global Mp4, store, S, $, esc, btn, icon, face, nameTag, who, cinema, JOKES, MODE_TEXT, box, head, acts, dialogs, opened, say, toast, party, screens, voted, nextBtn, reveal, FLAG_TEXT, RULES, render, paint, Voice, Adpcm, Sfx, Prefs, CATALOG, group, skew, wsReady, session */
/**
 * الدوبلاج: مشغّل المشهد، وغرفة التسجيل، والعرض للكل معًا.
 * الفيديو ملف بلا صوت، والصوت الأصلي ملف وحده: يساره الصوت كاملًا ويمينه الخلفية وحدها. في الجملة المدبلجة نبقي الخلفية فقط ونضع تسجيل اللاعب.
 * كل ملف يبدأ بلقطة ثابتة للراوي وينتهي بلقطة للمعلّق والإعلان، ولا تُعرض إلا إذا سجّلها أحد (S.round.spans).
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
    const x = new Int16Array(await Studio.bytes(`/v/${session.code}/${id}`));
    return Studio.buffer(Float32Array.from(x, (v) => v / 32768));
  }),
  /** يساوي علو الأصوات بين اللاعبين بلا ضغط ولا قص: نقيس أعلى أجزاء الكلام لا الصمت بينها. */
  buffer(all) {
    let peak = 0;
    for (const x of all) peak = Math.max(peak, Math.abs(x));
    const loud = [];
    for (let i = 0; i + 1600 <= all.length; i += 1600) { let s = 0; for (let k = i; k < i + 1600; k++) s += all[k] * all[k]; loud.push(Math.sqrt(s / 1600)); }
    loud.sort((a, b) => a - b);
    const k = Math.min(12, 0.9 / Math.max(peak, 0.001), 0.2 / Math.max(loud[Math.floor(loud.length * 0.85)] || 0, 0.001));
    const fade = Math.min(320, all.length >> 1);
    const out = all.map((x, i) => x * k * Math.min(1, i / fade, (all.length - 1 - i) / fade));
    const buf = Studio.wake().createBuffer(1, Math.max(1, out.length), 32000);
    buf.copyToChannel(out, 0);
    buf.peak = peak;
    return buf;
  },
  /** يوصل الأصلي والتسجيلات بمخرج واحد. now: متى نبدأ على ساعة ctx، وp: من أي ثانية في المشهد. يرجع المصادر لإيقافها. */
  wire(ctx, out, { clip, song, takes, now, p, to }) {
    const nodes = [];
    const at = (t) => now + Math.max(0, t - p);
    const add = (buf, gain, t, len) => {
      const n = new AudioBufferSourceNode(ctx, { buffer: buf });
      n.connect(gain).connect(out);
      const skip = Math.max(0, p - t);
      if (skip < buf.duration) { n.start(at(t), skip, len); nodes.push(n); }
    };
    const done = takes.filter((t) => t.buf);
    if (song) {
      // full: الأصل كاملًا، bed: خلفيته وحدها
      const src = new AudioBufferSourceNode(ctx, { buffer: song });
      const split = new ChannelSplitterNode(ctx, { numberOfOutputs: 2 });
      const [full, bed] = [new GainNode(ctx, { gain: 1 }), new GainNode(ctx, { gain: 0 })];
      src.connect(split);
      split.connect(full, 0).connect(out);
      split.connect(bed, song.numberOfChannels > 1 ? 1 : 0).connect(out);
      // low: دمدمة الخلفية وحدها، للجمل التي في خلفيتها صوت الممثل (k)
      const low = new GainNode(ctx, { gain: 0 });
      const cut = [1, 2].map(() => new BiquadFilterNode(ctx, { type: 'lowpass', frequency: 170 }));
      split.connect(cut[0], song.numberOfChannels > 1 ? 1 : 0).connect(cut[1]).connect(low).connect(out);
      const mix = (t, tc, ...v) => [full, bed, low].forEach((g, i) => g.gain.setTargetAtTime(v[i], at(t), tc));
      const list = [...new Set(done.map((t) => t.n))].sort((x, y) => x - y);
      for (const [i, n] of list.entries()) {
        const l = clip.lines[n];
        const end = Studio.until(clip, done, n);
        if (end <= p) continue;
        // الراوي والأفكار فوق الأصل بعد خفضه، وغيرهم مكان الأصل
        mix(l.s - 0.1, 0.012, ...(l.x === 'say' ? [0.25, 0, 0] : l.k ? [0, 0, 1] : [0, 1, 0]));
        // لا يرجع الأصلي حتى ينتهي تسجيل اللاعب، ولا بين جملتين متلاصقتين
        const next = clip.lines[list[i + 1]];
        if (!next || next.s - end > 0.25) mix(end, 0.03, 1, 0, 0);
      }
      src.start(at(0), Math.max(0, p), Math.max(0.05, to - Math.max(0, p)));
      nodes.push(src);
    }
    for (const t of done) {
      const g = new GainNode(ctx, { gain: 1 });
      const end = Studio.until(clip, done, t.n);
      g.gain.setTargetAtTime(0, at(end - 0.06), 0.02);
      if (end > p) add(t.buf, g, clip.lines[t.n].s);
    }
    return nodes;
  },
  /** متى ينتهي تسجيل الجملة: مع آخر صوته، ولا يدخل على الجملة التي بعدها. */
  until(clip, done, n) {
    const l = clip.lines[n];
    const next = clip.lines[n + 1];
    const len = Math.max(...done.filter((t) => t.n === n).map((t) => t.buf.duration));
    return Math.min(l.s + len, next && next.s < l.s + len ? Math.max(l.e, next.s) : Infinity);
  }
};

/**
 * مسجّل الدوبلاج: مايك خام بدقته الكاملة. لا يمر بمسار المكالمات، لأن عزل الضجيج وإلغاء الصدى
 * يأكلان الصراخ والأصوات المضحكة، ولا حاجة لهما والكل صامت.
 */
const Recorder = {
  on: null, blocks: [], clean: () => store.get('dubclean') === true,
  async open() {
    if (Recorder.on) {
      // مايك قديم توقف (سماعة انفصلت، أو برنامج آخر أخذه): نفتحه من جديد بدل تسجيل صمت
      const { ctx, stream } = Recorder.on;
      const track = stream.getAudioTracks()[0];
      if (ctx.state === 'suspended') await Promise.race([ctx.resume().catch(() => {}), new Promise((r) => setTimeout(r, 400))]);
      if (ctx.state === 'running' && track.readyState === 'live' && !track.muted) return;
      Recorder.close();
    }
    const c = Recorder.clean();
    const stream = await Voice.grab({ channelCount: 1, echoCancellation: false, autoGainControl: false, noiseSuppression: c });
    const ctx = new AudioContext();
    let nodes;
    try {
      await ctx.audioWorklet.addModule('/js/worklets.js');
      const node = new AudioWorkletNode(ctx, 'raw', { numberOfOutputs: 0 });
      const src = ctx.createMediaStreamSource(stream);
      src.connect(node);
      nodes = [src, node]; // نمسكهما حتى لا يحذفهما المتصفح ويسكت المايك
      node.port.onmessage = ({ data }) => { if (Recorder.from) Recorder.blocks.push(data); };
    } catch (e) { stream.getTracks().forEach((t) => t.stop()); ctx.close(); throw e; }
    if (Recorder.on || Recorder.shut) { stream.getTracks().forEach((t) => t.stop()); ctx.close(); return; }
    Recorder.on = { stream, ctx, nodes };
    stream.getAudioTracks()[0].onended = () => Recorder.close();
  },
  start() { Recorder.blocks = []; Recorder.from = Recorder.on.ctx.currentTime + 0.04; }, // المايك يتأخر قليلًا عن الكلام
  /** يرجع التسجيل 32 كيلوهرتز، بعد حذف دمدمة ما تحت صوت الإنسان. */
  async stop(len) {
    const { from, blocks, on } = Recorder;
    Recorder.from = 0;
    Recorder.blocks = [];
    if (!on || !blocks.length) return new Float32Array(0);
    const { sampleRate } = on.ctx;
    const all = new Float32Array(blocks.length * 1024);
    blocks.forEach((b, i) => all.set(b.x, i * 1024));
    const skip = Math.max(0, Math.round((from - (blocks[0].at - 1024 / sampleRate)) * sampleRate));
    const part = all.subarray(skip, skip + Math.round(len * sampleRate));
    if (!part.length) return new Float32Array(0);
    const off = new OfflineAudioContext(1, Math.floor((part.length / sampleRate) * 32000), 32000);
    const src = off.createBuffer(1, part.length, sampleRate);
    src.copyToChannel(part, 0);
    const n = new AudioBufferSourceNode(off, { buffer: src });
    n.connect(new BiquadFilterNode(off, { type: 'highpass', frequency: 70 })).connect(off.destination);
    n.start();
    return (await off.startRendering()).getChannelData(0);
  },
  close() {
    const o = Recorder.on;
    Recorder.on = null;
    Recorder.from = 0;
    if (!o) return;
    o.stream.getTracks().forEach((t) => { t.onended = null; t.stop(); });
    o.ctx.close().catch(() => {});
    setTimeout(() => Voice.heal(), 400);
  }
};

/** المشهد بأصواتكم ملف فيديو واحد: الصورة الأصلية كما هي، ومعها الصوت المدموج. */
async function dubFile(clip, list, [from, to] = [clip.from0, clip.to0]) {
  const [song, file, ...bufs] = await Promise.all([Studio.song(clip), Studio.bytes(clipFile(clip, 'mp4')), ...list.map((t) => Studio.take(t.id))]);
  const rate = 48000;
  const off = new OfflineAudioContext(2, Math.round((to - from) * rate), rate);
  Studio.wire(off, off.destination, { clip, song, takes: list.map((t, i) => ({ n: t.n, buf: bufs[i] })), now: 0, p: from, to });
  const mix = await off.startRendering();
  const conf = { codec: 'mp4a.40.2', sampleRate: rate, numberOfChannels: 2, bitrate: 160000 };
  const base = { rate, ch: 2, frames: mix.length, from, len: to - from };
  if (window.AudioEncoder && (await AudioEncoder.isConfigSupported(conf).catch(() => ({}))).supported) {
    const chunks = [];
    let asc;
    let bad;
    const enc = new AudioEncoder({ output: (c, m) => { if (m?.decoderConfig?.description) { const d = m.decoderConfig.description; asc = new Uint8Array(d.buffer || d).slice(); } const b = new Uint8Array(c.byteLength); c.copyTo(b); chunks.push(b); }, error: (e) => { bad = e; } });
    enc.configure(conf);
    for (let i = 0; i < mix.length; i += 9600) {
      const n = Math.min(9600, mix.length - i);
      const data = new Float32Array(n * 2);
      for (const c of [0, 1]) data.set(mix.getChannelData(c).subarray(i, i + n), c * n);
      const a = new AudioData({ format: 'f32-planar', sampleRate: rate, numberOfFrames: n, numberOfChannels: 2, timestamp: Math.round((i / rate) * 1e6), data });
      enc.encode(a);
      a.close();
    }
    await enc.flush().catch((e) => { bad = e; });
    if (!bad && asc && chunks.length) return new File([Mp4.add(file, { ...base, skip: Math.max(0, Math.min(2112, chunks.length * 1024 - mix.length)), aac: { asc, chunks } })], `${clip.name}.mp4`, { type: 'video/mp4' });
  }
  // متصفح لا يضغط AAC: نضع الصوت بلا ضغط
  const pcm = new Int16Array(mix.length * 2);
  for (const c of [0, 1]) mix.getChannelData(c).forEach((x, i) => { pcm[i * 2 + c] = Math.max(-1, Math.min(1, x)) * 32767; });
  return new File([Mp4.add(file, { ...base, pcm })], `${clip.name}.mov`, { type: 'video/quicktime' });
}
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
  still(t) { this.stop(); this.video.currentTime = t; this.onpos?.(t); }
  /**
   * from و to بثواني المقطع. takes: [{ n, buf }]. sound: هل نسمع الأصلي. clock: ساعة خارجية تعطي الثانية الحالية.
   * subs: كيف تُكتب الجملة الحالية.
   */
  async play({ from = this.clip.from0, to = this.clip.to0, takes = [], sound = true, clock, subs, onend }) {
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
    this.nodes = Studio.wire(Studio.ctx, Studio.vol, { clip: this.clip, song: run.song, takes: run.takes, now: Studio.ctx.currentTime + 0.03, p, to: run.to });
  }
  tick() {
    const run = this.run;
    if (!run || !run.clock) return;
    if (!this.el.isConnected || !this.el.getClientRects().length) return this.stop();
    const p = run.clock();
    const v = this.video;
    if (p >= run.to) { this.stop(); run.onend?.(); return; }
    if (p >= run.from) {
      if (v.paused) { v.currentTime = p; v.play().catch(() => {}); } else if (!v.seeking && Math.abs(v.currentTime - p) > 0.3) v.currentTime = p;
    }
    this.onpos?.(p);
    if (run.ready && !run.heard && Studio.live()) { run.heard = true; this.sound(run, p); }
    if (run.subs) paint(this.subs, run.subs(this.clip.lines.findIndex((l) => p >= l.s - 0.1 && p < l.e + 0.25), p));
  }
}

const lineText = (l) => `<p${l.x === 'fx' ? ' class="fxline"' : ''}>${esc(l.ar)}</p>${l.en ? `<small dir="ltr">${esc(l.en)}</small>` : ''}`;
/** الأدوار الإضافية لا تظهر إلا إذا كانت في have. */
const plainSubs = (c, have = () => false) => (i) => (i < 0 || (c.lines[i].x && !have(i)) ? '' : `<div><b>${esc(c.cast[c.lines[i].c])}</b>${lineText(c.lines[i])}</div>`);
/** تسجيلات فريق واحد. */
const takesOf = (r, part) => r.takes.filter((t) => r.teams[part].ids.includes(t.by));
/** في العرض لا ترجمة: فقط من يدبلج الآن وشخصيته، في الزاوية. الجملة الأصلية بلا شيء. */
const castSubs = (c, r, part) => (i) => {
  if (i < 0) return '';
  const by = takesOf(r, part).filter((t) => t.n === i).map((t) => who(t.by, r.names[t.by]));
  return by.map((p) => `<span class="act1"><span class="face">${face(p)}</span><span><b>${esc(p.name)}</b><small>${esc(c.cast[c.lines[i].c])}</small></span></span>`).join('');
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
    const tl = document.createElement('div');
    tl.className = 'tl';
    $('.screen', el()).append(tl);
    screen.onpos = guide;
  }
  const set = (s) => { state = s; el().dataset.state = s; draw(); };
  function halt() { job++; if (screen) { screen.stop(); paint(screen.veil, ''); } state = ''; if (el()) el().dataset.state = ''; }

  // -------------------------------------------------------------- مؤشرات الكلام

  const BARS = 56;
  const shapes = new Map(); // `مشهد:جملة` -> علو الصوت الأصلي على طول الجملة
  let track = ''; // المشهد والجمل التي رُسم لها شريط الوقت
  /** علو الأصلي في الجملة، ومنه نعرف متى يتكلم ومتى يسكت. الأدوار الجديدة بلا أصل: كلام متصل. */
  function shape(c, n) {
    const k = `${c.id}:${n}`;
    if (shapes.has(k)) return shapes.get(k);
    const l = c.lines[n];
    let v = Array.from({ length: BARS }, (_, i) => (i < 2 || i > BARS - 4 ? 0.06 : 0.45 + 0.15 * Math.sin(i * 1.7)));
    if (!l.x) {
      Studio.song(c).then((song) => {
        const x = song.getChannelData(0);
        const step = ((l.e - l.s) * song.sampleRate) / BARS;
        const raw = Array.from({ length: BARS }, (_, i) => { let s = 0; const a = Math.round(l.s * song.sampleRate + i * step); for (let j = 0; j < step; j += 4) s += (x[a + j] || 0) ** 2; return Math.sqrt(s / (step / 4)); });
        const [lo, hi] = [Math.min(...raw), Math.max(...raw, 0.001)];
        shapes.set(k, raw.map((y) => Math.max(0.06, (y - lo * 0.8) / (hi - lo * 0.8))));
        draw();
      }).catch(() => {});
      return v;
    }
    shapes.set(k, v);
    return v;
  }
  const LOUD = 0.2;
  const clock = (n) => `${Math.floor(n / 60)}:${(n % 60).toFixed(1).padStart(4, '0')}`;
  /** شريط المشهد كله على الفيديو: كل جملة مكانها، وجملي ملوّنة. */
  function strip(c) {
    const mine = S.me.lines || [];
    const [from, to] = spanOf(c, mine.map((n) => c.lines[n]));
    const k = `${c.id}${mine.join()}`;
    const box = $('.tl', el());
    if (track !== k) {
      track = k;
      const pc = (t) => `${(((t - from) / (to - from)) * 100).toFixed(2)}%`;
      box.innerHTML = `<div class="tlt"><b></b><span dir="ltr"></span></div><div class="tlb">${c.lines.map((l, n) => (l.x && !mine.includes(n) ? '' : `<i class="${mine.includes(n) ? 'my' : ''}${l.x === 'fx' ? ' fx' : ''}" data-n="${n}" style="right:${pc(l.s)};width:calc(${pc(l.e)} - ${pc(l.s)})"></i>`)).join('')}<u></u></div>`;
    }
    return { box, from, to };
  }
  /** يعمل مع كل لقطة: أين وصلنا في المشهد وفي الجملة، وأي كلمة الآن، وهل أحكي أم أسكت. */
  function guide(p) {
    if (!S || S.phase !== 'act' || !screen.clip || !S.round.teams) return;
    const c = screen.clip;
    const { box, from, to } = strip(c);
    const mine = S.me.lines || [];
    $('u', box).style.right = `${Math.min(100, Math.max(0, ((p - from) / (to - from)) * 100))}%`;
    $('span', box).textContent = `${clock(Math.max(0, p - from))} / ${clock(to - from)}`;
    const now = c.lines.findIndex((l, n) => p >= l.s - 0.02 && p < l.e && (!l.x || mine.includes(n)));
    const next = mine.find((n) => c.lines[n].s > p);
    $('b', box).textContent = mine.includes(now) ? `دورك الآن: ${c.cast[c.lines[now].c]}` : next !== undefined && state === 'all' ? `دورك بعد ${Math.ceil(c.lines[next].s - p)} ث` : now >= 0 ? c.cast[c.lines[now].c] : '';
    box.querySelectorAll('i').forEach((i) => { i.classList.toggle('now', +i.dataset.n === (state === 'all' ? now : mine[at])); i.classList.toggle('has', has(+i.dataset.n)); });
    const line = part('dline');
    if (S.me.fin || !mine.length || !$('.wave', line)) return;
    const n = myLine();
    const l = c.lines[n];
    const f = (p - l.s) / (l.e - l.s);
    const v = shape(c, n);
    const i = Math.floor(f * BARS);
    const live = ['listen', 'rec', 'mine'].includes(state);
    line.classList.toggle('on', state === 'rec');
    line.querySelectorAll('.wave i').forEach((x, j) => x.classList.toggle('past', live && j <= i));
    $('.wave u', line).style.right = `${Math.min(100, Math.max(0, live ? f * 100 : 0))}%`;
    // الكلمات تمشي مع كمية الصوت لا مع الوقت، فتقف حين يسكت الممثل
    const voice = v.map((x) => (x > LOUD ? x : 0));
    const all = voice.reduce((a, x) => a + x, 0) || 1;
    const said = live ? voice.slice(0, Math.max(0, i + 1)).reduce((a, x) => a + x, 0) / all : -1;
    const words = [...line.querySelectorAll('.words span')];
    const size = words.reduce((a, w) => a + w.textContent.length, 0);
    let sum = 0;
    words.forEach((w) => { const a = sum / size; sum += w.textContent.length; w.classList.toggle('past', said >= sum / size); w.classList.toggle('now', said > 0 && said >= a && said < sum / size); });
    const talk = voice.slice(Math.max(0, i), i + 3).some(Boolean);
    const first = v.findIndex((x) => x > LOUD);
    const cue = $('.when', line);
    const say = state === 'count' ? 'استعد' : state !== 'rec' ? '' : i >= BARS || (i > first && !voice.slice(i).some(Boolean)) ? 'خلصت الجملة' : talk ? 'احكِ الآن' : i < first ? 'استنى' : 'وقفة قصيرة';
    if (cue.textContent !== say) cue.textContent = say;
    cue.dataset.go = say === 'احكِ الآن' ? '1' : '';
  }

  // -------------------------------------------------------------- التسجيل

  async function listen() {
    halt();
    const c = screen.clip;
    const l = c.lines[myLine()];
    set('listen');
    const mine = job;
    await screen.play({ from: Math.max(0, l.s - 0.15), to: Math.min(c.dur, l.e + (l.x ? 0.4 : 0.15)), onend: () => { if (mine === job) { screen.still(l.s); set(''); } } });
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
    const [from, to] = spanOf(c, takes.map((t) => c.lines[t.n]));
    await screen.play({ from, to, takes, subs: plainSubs(c, (i) => takes.some((t) => t.n === i)), onend: () => { if (mine === job) { paint(screen.subs, ''); go(at, false); } } });
  }
  const spanOf = (c, lines) => [lines.some((l) => l.s < c.from0) ? 0 : c.from0, Math.min(c.dur, Math.max(c.to0, ...lines.map((l) => (l.e > c.to0 ? l.e + 0.3 : 0))))];
  async function record() {
    halt();
    const c = screen.clip;
    const n = myLine();
    const l = c.lines[n];
    screen.still(l.s);
    set('count');
    const mine = job;
    const ended = () => mine !== job;
    try { Recorder.shut = false; await Recorder.open(); } catch (e) { if (!ended()) { set(''); toast(e.message); } return; }
    if (ended()) return;
    for (const k of [3, 2, 1]) { paint(screen.veil, `<b class="count">${k}</b>`); Sfx.play('tick'); await nap(600); if (ended()) return; }
    paint(screen.veil, '<b class="onair">تسجيل</b>');
    set('rec');
    const len = l.e - l.s + 0.4;
    const run = { from: l.s, to: Math.min(c.dur, l.e + 0.4), sound: false, onend: () => {} };
    await screen.play(run);
    if (ended()) return;
    if (!Recorder.on) { halt(); set(''); toast('انقطع المايك. جرّب مرة ثانية.'); return; }
    Recorder.start();
    await nap(len * 1000 + 120);
    if (ended()) return;
    halt();
    const now1 = job;
    const pcm = await Recorder.stop(len);
    if (now1 !== job) return;
    const buf = Studio.buffer(pcm);
    if (buf.peak < 0.006) { Recorder.close(); screen.still(l.s); set(''); toast(has(n) ? 'ما سمعنا صوتك، فبقي تسجيلك السابق. جرّب مرة ثانية.' : 'ما سمعنا صوتك. قرّب من المايك، أو اختر مايكًا ثانيًا من القائمة ثم الصوت.'); return; }
    own.set(n, buf);
    unsent.get(n)?.stop?.abort();
    unsent.set(n, { pcm: Int16Array.from(pcm, (x) => Math.max(-1, Math.min(1, x)) * 32767), id: hex(), no: ++tries, sent: 0 });
    flush();
    hearMine();
  }
  const hex = () => [...crypto.getRandomValues(new Uint8Array(4))].map((b) => b.toString(16).padStart(2, '0')).join('');
  const pageId = hex();
  let tries = 0;
  /** يبقى التسجيل عندنا حتى يظهر في حالة السيرفر، فانقطاع الشبكة لا يضيّعه. */
  function flush() {
    if (!S || S.phase !== 'act' || S.mode !== 'dub') return unsent.clear();
    for (const [n, x] of unsent) {
      if ((S.me.takes || {})[n] === x.id) unsent.delete(n);
      else if (wsReady() && !x.stop && Date.now() - x.sent > 3000) { x.sent = Date.now(); send(n, x); }
    }
    return undefined;
  }
  async function send(n, x) {
    const stop = x.stop = new AbortController();
    const late = setTimeout(() => stop.abort(), 30_000);
    const r = await fetch(`/v/${session.code}/${S.round.id}/${n}`, { method: 'POST', body: x.pcm, signal: stop.signal, headers: { 'x-seat': session.token, 'x-take': `${x.id}.${pageId}.${x.no}`, 'content-type': 'application/octet-stream' } }).catch(() => null);
    clearTimeout(late);
    x.stop = null;
    x.sent = Date.now();
    if (r && r.status === 400 && unsent.get(n) === x) { unsent.delete(n); own.delete(n); toast(await r.text()); draw(); }
  }
  setInterval(() => { if (unsent.size) flush(); }, 1000);

  function go(i, play = true) {
    halt();
    at = Math.max(0, Math.min(S.me.lines.length - 1, i));
    if (screen.clip && screen.clip.lines[myLine()]) screen.still(screen.clip.lines[myLine()].s);
    draw();
    if (play) listen();
  }

  const shut = () => { Recorder.shut = true; Recorder.close(); };
  acts.dubclean = () => { store.set('dubclean', !Recorder.clean()); Recorder.close(); draw(); };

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
    paint(part('dtop'), `<div class="role1"><small>${roles.some((x) => x >= c.core) ? 'دورك' : roles.length > 1 ? 'شخصياتك' : 'شخصيتك'}</small><b>${roles.map((x) => `<span class="${x === l.c ? 'now1' : ''}">${esc(c.cast[x])}</span>`).join('')}</b></div>
      <div class="dots">${l1.map((x, i) => `<button type="button" data-act="dubgo" data-i="${i}" data-k="dg${i}" class="${has(x) ? 'has' : ''}" aria-current="${i === at}" aria-label="الجملة ${i + 1}${has(x) ? '، مسجلة' : ''}"${busy ? ' disabled' : ''}>${has(x) ? icon('check') : i + 1}</button>`).join('')}</div>`);
    paint(part('dline'), `<div class="cue"><span class="tone">النبرة: <b>${esc(l.t)}</b></span><b class="when"></b><em>${secs(l.e - l.s)}</em></div><p class="words${l.x === 'fx' ? ' fxline' : ''}">${l.ar.split(' ').map((w) => `<span>${esc(w)}</span>`).join(' ')}</p>${l.en ? `<small dir="ltr">${esc(l.en)}</small>` : ''}${l.x ? `<small>${l.x === 'fx' ? 'اعمل هذا الصوت بتمّك أو بأي شيء حولك' : 'هذا دور جديد كتبناه للمشهد. اقرأه بأسلوبك.'}</small>` : ''}<div class="wave">${shape(c, n).map((x) => `<i style="height:${Math.round(8 + x * 92)}%"></i>`).join('')}<u></u></div>`);
    if (!screen.run) guide(state === 'count' || !state ? l.s : l.e);
    const last = at === l1.length - 1;
    const missing = l1.findIndex((x) => !has(x));
    const next = done === l1.length ? btn('dubfin', 'check', 'خلّصت', 'solid', 'data-on="1"') : has(n) || !last ? btn('dubgo', 'next', 'الجملة التالية', has(n) ? 'solid' : 'ghost', `data-i="${has(n) && last ? missing : (at + 1) % l1.length}"`) : '';
    paint(part('dbtns'), busy ? btn('dubstop', 'x', 'ألغِ', 'ghost')
      : `${btn('dublisten', 'sound', state === 'listen' ? (l.x ? 'تشوف اللقطة...' : 'تسمع الأصلي...') : l.x ? 'شوف اللقطة' : 'اسمع الأصلي', 'ghost')}${btn('dubrec', 'mic', has(n) ? 'أعد التسجيل' : 'سجّل صوتك', has(n) ? 'ghost' : 'recbtn')}${has(n) ? btn('dubmine', 'next', state === 'mine' ? 'تسمع صوتك...' : 'اسمع صوتك', 'ghost') : ''}${next}
        <div class="low1">${btn('duball', null, state === 'all' ? 'أوقف المشهد' : 'شوف المشهد كاملًا', 'link')}${btn('dubclean', null, Recorder.clean() ? 'تنقية الضجيج: شغالة' : 'تنقية الضجيج: مطفأة', 'link')}${done && done < l1.length ? btn('dubfin', null, 'يكفي، والباقي بالصوت الأصلي', 'link', 'data-on="1"') : ''}</div>`);
    if (r.stage) el().dataset.state = state;
  }

  // -------------------------------------------------------------- العرض

  let cut = 0; // أي نسخة نعرض، حين يكون في المشهد فريقان
  function together() {
    const r = S.round;
    cut = r.part;
    const [from, to] = r.spans[cut];
    const c = clipBy(r.clip);
    const ends = S.endsAt;
    const clock = () => to + r.tail / 1000 - (ends - Date.now() - skew) / 1000;
    screen.play({ from, to, takes: takesOf(r, cut).map((t) => ({ ...t })), clock, subs: castSubs(c, r, cut), onend: () => paint(screen.subs, '') });
    screen.run.lead = true;
  }
  function again() {
    const c = clipBy(S.round.clip);
    halt();
    set('all');
    const mine = job;
    const [from, to] = S.round.spans[cut];
    screen.play({ from, to, takes: takesOf(S.round, cut).map((t) => ({ ...t })), subs: castSubs(c, S.round, cut), onend: () => { if (mine === job) { paint(screen.subs, ''); set(''); replay(); } } });
    replay();
  }
  function replay() { paint(part('dbtns'), S.phase === 'read' ? '' : parts() + btn('dubagain', 'next', state === 'all' ? 'من البداية' : 'شوف المشهد مرة ثانية', 'ghost') + btn('dubsave', 'down', saving ? 'نجهّز الفيديو...' : 'نزّل الفيديو', 'solid', saving ? 'disabled' : '')); }
  /** زر لكل نسخة، حين يكون في المشهد أكثر من فريق. */
  const parts = () => { const l = S.round.teams.map((_, i) => i).filter((i) => takesOf(S.round, i).length); return l.length < 2 ? '' : `<div class="parts">${l.map((i) => `<button type="button" data-act="dubpart" data-i="${i}" data-k="dp${i}" aria-pressed="${i === cut}">نسخة الفريق ${i + 1}</button>`).join('')}</div>`; };
  acts.dubpart = (d) => { cut = +d.i; again(); };
  let saving = false;
  acts.dubsave = async () => {
    if (saving) return;
    saving = true; replay();
    try {
      const f = await dubFile(clipBy(S.round.clip), takesOf(S.round, cut), S.round.spans[cut]);
      const a = Object.assign(document.createElement('a'), { href: URL.createObjectURL(f), download: f.name });
      document.body.append(a); a.click(); a.remove();
      setTimeout(() => URL.revokeObjectURL(a.href), 60_000);
      toast('نزل الفيديو بأصواتكم.');
    } catch (e) { console.warn('save', e); toast('لم يكتمل تجهيز الفيديو. جرّب مرة ثانية.'); }
    saving = false;
    if (S && !el().hidden) replay();
  };

  setInterval(() => {
    if (!S || !screen || S.mode !== 'dub' || S.phase !== 'read' || !screen.run) return;
    const p = screen.run.clock ? screen.run.clock() - screen.run.from : 0;
    paint(screen.veil, S.pause ? '' : p < 0 ? `<b class="count">${Math.ceil(-p)}</b><span>${S.round.teams.length > 1 ? `نسخة الفريق ${S.round.part + 1}` : 'يبدأ العرض'}</span>` : Studio.live() ? '' : '<span class="tapme">اضغط هنا ليشتغل الصوت</span>');
  }, 150);

  acts.dublisten = listen;
  acts.dubrec = record;
  acts.dubmine = hearMine;
  acts.dubstop = () => go(at, false);
  acts.dubgo = (d) => go(+d.i);
  acts.duball = () => { if (state === 'all') { paint(screen.subs, ''); go2(); } else whole(); };
  const go2 = () => (S.me.lines && S.me.lines.length && !S.me.fin ? go(at, false) : (halt(), draw()));
  acts.dubagain = again;
  /** «خلّصت» تنتظر وصول آخر تسجيل، وإلا بدأ العرض بالقديم. */
  acts.dubfin = async (d) => {
    halt();
    draw();
    const round = S.round.id;
    if (d.on && unsent.size) toast('نرفع تسجيلك...');
    for (let i = 0; d.on && unsent.size && i < 150; i++) { flush(); await nap(200); if (state || !S || !S.round || S.round.id !== round || S.phase !== 'act') return; }
    say('fin', { on: !!d.on });
  };

  return {
    count: () => (S.me.lines || []).filter(has).length,
    get state() { return state; },
    get screen() { return screen; },
    /** عاد الاتصال: نعيد إرسال ما لم يصل. */
    resend() { for (const x of unsent.values()) x.sent = 0; },
    sync() {
      const on = !!S && S.mode === 'dub' && !!S.round && !S.round.void && !!S.round.clip && !!S.round.teams && ['act', 'read', 'vote', 'result', 'end'].includes(S.phase) && (S.phase !== 'end' || !!(S.round.takes || []).length);
      el().hidden = !on;
      if (!on) {
        if (key) { halt(); own.clear(); unsent.clear(); Studio.takes.clear(); shut(); key = ''; }
        return;
      }
      build();
      const c = clipBy(S.round.clip);
      const k = `${S.round.id}${S.phase}${S.phase === 'read' ? `${S.endsAt}${!!S.pause}` : ''}${S.phase === 'act' && (S.me.lines || []).length ? 'me' : ''}`; // me: أخذ دورًا وهم يسجلون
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
            Recorder.shut = false;
            Recorder.open().catch(() => {});
            const first = S.me.lines.findIndex((n) => !has(n));
            go(first < 0 ? 0 : first);
          }
        } else {
          shut();
          paint(part('dtop'), ''); paint(part('dline'), ''); replay();
          if (S.phase === 'read' && !S.pause) together();
          if (S.phase !== 'read') { if (!takesOf(S.round, cut = Math.min(cut, S.round.teams.length - 1)).length) cut = Math.max(0, S.round.teams.findIndex((_, i) => takesOf(S.round, i).length)); screen.still(c.from0); replay(); }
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
  const n = playing().length;
  return `<section class="clips">${[...CATALOG.CLIPS].reverse().sort((a, b) => Math.abs(a.core - n) - Math.abs(b.core - n)).map((c) => {
    const v = votes[c.id] || [];
    const mine = S.me.vote === c.id;
    return `<article class="clip${mine ? ' picked' : ''}${v.length === top ? ' lead' : ''}"><button type="button" class="pickclip" data-act="vote" data-id="${c.id}" data-k="c${c.id}" aria-pressed="${mine}"${S.me.in ? '' : ' disabled'}>
      <img src="${clipFile(c, 'webp')}" alt="" loading="lazy"><span class="len">${secs(Math.round(c.to0 - c.from0))}</span><span class="fans">${v.map((id) => `<span class="face">${face(who(id, ''))}</span>`).join('')}</span>
      <b>${esc(c.name)}</b><small class="${c.core === n ? 'fit' : ''}">${c.core === n ? 'على قدّكم: ' : ''}${count(c.core)}</small></button>${btn('dlg', 'next', 'شوفه', 'link', `data-kind="clip" data-id="${c.id}" data-k="v${c.id}"`)}</article>`;
  }).join('')}</section>`;
}
const count = (n) => (n === 1 ? 'شخصية واحدة' : n === 2 ? 'شخصيتان' : `${n} شخصيات`);

/** من يمثّل حين يكتفي المضيف بعدد المشهد. نبدأ باختيار عشوائي ويبدّل المضيف كما يريد. */
const crew = { round: '', ids: [] };
acts.crew = (d) => { const i = crew.ids.indexOf(d.id); if (i >= 0) crew.ids.splice(i, 1); else { crew.ids.push(d.id); if (crew.ids.length > clipBy(S.round.clip).core) crew.ids.shift(); } render(); };
acts.dubcast = (d) => say('cast', { how: d.how, ids: d.how === 'few' ? crew.ids : [] });
function castScreen() {
  const c = clipBy(S.round.clip);
  const all = playing();
  const n = all.length;
  const many = n > c.core;
  const key = `${S.round.id}${c.id}`;
  if (crew.round !== key) { crew.round = key; crew.ids = all.map((p) => [Math.random(), p.id]).sort((a, b) => a[0] - b[0]).slice(0, c.core).map((x) => x[1]); }
  crew.ids = crew.ids.filter((id) => all.some((p) => p.id === id));
  const teams = Math.ceil(n / c.cast.length);
  const extra = c.cast.slice(c.core, n);
  const adapt = teams > 1 ? `نقسمكم ${teams === 2 ? 'فريقين' : `${teams} فرق`}، وكل فريق يدبلج المشهد كله. نعرض النسخ وراء بعض وتصوّتون.`
    : many ? `نضيف للمشهد: ${extra.map(esc).join('، ')}. كل دور لشخص واحد.` : 'كل واحد شخصية واحدة، والشخصيات الباقية بصوتها الأصلي.';
  const few = `${count(c.core)} فقط، والباقي جمهور يتفرج ويصوّت.`;
  const host = S.me.host;
  const card = (how, title, text, more, label) => `<div class="opt1"><h3>${title}</h3><p>${text}</p>${more}${host ? btn('dubcast', null, label, how === 'all' ? 'solid' : 'ghost', `data-how="${how}"${how === 'few' && many && !crew.ids.length ? ' disabled' : ''}`) : ''}</div>`;
  const chips = many && host ? `<div class="crew">${all.map((p) => `<button type="button" data-act="crew" data-id="${p.id}" data-k="w${p.id}" aria-pressed="${crew.ids.includes(p.id)}"><span class="face">${face(p)}</span>${esc(p.name)}</button>`).join('')}</div>` : '';
  return box(many ? 'أنتم أكثر من شخصيات المشهد' : 'المشهد يحتاج ناسًا أكثر', `«${esc(c.name)}» فيه ${count(c.core)}، وأنتم ${n}. ${host ? 'كيف تلعبونه؟' : 'المضيف يختار كيف تلعبونه.'}`)
    + `<section class="opts2">${card('all', many ? 'تأقلم: الكل يلعب' : 'شخصية لكل واحد', adapt, '', many ? 'فعّل التأقلم' : 'ابدأ هكذا')}${many ? card('few', 'عدد المشهد فقط', few, chips, 'ابدأ بهؤلاء') : ''}</section>${host ? `<div class="center1">${btn('dubcast', null, 'اختاروا مشهدًا ثانيًا', 'link', 'data-how="back"')}</div>` : ''}`;
}
const credit = (c) => `<p class="credit"><bdi>${esc(c.from)}</bdi>، ${esc(c.by)}</p>`;

party.dub = {
  vote() {
    const r = S.round;
    if (r.stage === 'cast') return castScreen();
    if (r.stage === 'pick') return box('أي مشهد ندبلج؟', `أنتم ${playing().length} الآن، وكل المشاهد تنفع لعددكم. الأكثر أصواتًا يفوز. ${voted()}`) + clipCards();
    return box('مين أحسن دوبلاج؟', `${S.me.in ? 'لا تقدر تختار نفسك. ' : ''}${voted()}`) + stars(false);
  },
  act() {
    const r = S.round;
    const c = clipBy(r.clip);
    const all = Object.entries(r.got);
    const wait = !S.me.in ? ['يسجلون الآن', 'تتفرج على العرض، وتلعب من الجولة القادمة.'] : !(S.me.lines || []).length ? ['أنت من الجمهور', `يسجلون الآن: ${all.map(([id]) => esc(r.names[id])).join('، ')}. بعدها تتفرج وتصوّت.`] : S.me.fin ? ['وصل صوتك', `خلّص ${all.filter(([id]) => (S.players.find((p) => p.id === id) || {}).done).length} من ${all.length}. العرض يبدأ حين يخلّص الكل.`] : null;
    return `<section class="q dubq">${head()}${wait ? `<h2>${wait[0]}</h2><p class="sub">${wait[1]}</p>` : `<h2>${esc(c.name)}</h2><p class="sub">${r.teams.length > 1 ? `أنت في الفريق ${r.teams.findIndex((x) => x.ids.includes(S.me.id)) + 1}. ` : ''}اسمع الجملة ثم قلّدها بصوتك. لا أحد يسمعك حتى العرض.</p>`}</section>`;
  },
  read: () => `<section class="q dubq">${head()}<h2>بأصواتكم: ${esc(clipBy(S.round.clip).name)}${S.round.teams.length > 1 ? `، الفريق ${S.round.part + 1}` : ''}</h2></section>`,
  result() {
    const r = S.round;
    if (r.void) return box(esc(r.void), '', nextBtn());
    const top = Math.max(...r.acted.map((id) => r.fans[id].length));
    const wins = r.acted.filter((id) => r.fans[id].length === top);
    return box(top ? `نجم الدوبلاج: ${wins.map((id) => esc(r.names[id])).join(' و')}` : 'ولا واحد صوّت', top ? 'كل صوت نقطة.' : '', nextBtn() + btn('dubsave', 'down', 'نزّل الفيديو', 'ghost')) + stars(true) + credit(clipBy(r.clip));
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
Object.assign(FLAG_TEXT, { dub: { ask: 'اسألني إذا عددنا لا يناسب المشهد', quiet: 'اكتم المايكات وقت عرض المشهد' } });
Object.assign(RULES, {
  dub: ['الدوبلاج', ['تصوّتون على مشهد مشهور، ثم يوزع الموقع الشخصيات عليكم. كل شخصية لها صوت واحد.', 'عددكم لا يناسب المشهد؟ يختار المضيف: التأقلم (راوٍ ومؤثرات وأدوار إضافية، أو فريقان)، أو يلعب عدد المشهد والباقي جمهور.', 'اسمع كل جملة من شخصيتك وسجّلها بصوتك، وأعدها كما تريد، ثم انتقل للتي بعدها.', 'حين يخلّص الكل يُعرض المشهد بأصواتكم أمام الجميع، ثم تصوّتون لأحسن دوبلاج. كل صوت نقطة.', 'جملة لم تسجّلها تبقى بالصوت الأصلي.'], 'صمت تام وقت التسجيل: لا كلام ولا محادثة. وكلام مفتوح وقت الاختيار والعرض.']
});
MODE_TEXT.dub = 'سجّلوا أصواتكم على مشهد';
