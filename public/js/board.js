/** أصوات الساوند بورد: كلها مصنوعة هنا بالكود، فلا ملفات تُحمّل ولا مقاطع منسوخة. */
const Board = (() => {
  let C; let out; let T; let G = 1;
  const noiseOf = new WeakMap();
  const noiseBuf = () => {
    if (!noiseOf.has(C)) {
      const b = C.createBuffer(1, C.sampleRate * 2, C.sampleRate);
      const d = b.getChannelData(0);
      for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
      noiseOf.set(C, b);
    }
    return noiseOf.get(C);
  };
  /** غلاف الصوت: صعود سريع ثم هبوط. hold: يبقى عاليًا قبل الهبوط. */
  function env(at, len, level, { a = 0.006, hold = 0 } = {}) {
    const g = new GainNode(C, { gain: 0 });
    const vol = level * G;
    const t = T + at;
    g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(vol, t + a);
    if (hold) g.gain.setValueAtTime(vol, t + Math.max(a, hold));
    g.gain.exponentialRampToValueAtTime(0.0001, t + len);
    return g;
  }
  const chain = (...n) => { n.reduce((a, b) => { a.connect(b); return b; }).connect(out); };
  const filt = (type, frequency, Q = 1, gain = 0) => new BiquadFilterNode(C, { type, frequency, Q, gain });
  /** نغمة. path: [[زمن، تردد]...] لانزلاق التردد. */
  function tone(at, len, f, vol, type = 'sine', o = {}) {
    const osc = new OscillatorNode(C, { type, frequency: f });
    for (const [dt, to] of o.path || []) osc.frequency.exponentialRampToValueAtTime(to, T + at + dt);
    osc.frequency.setValueAtTime(f, T + at);
    for (const [dt, to] of o.path || []) osc.frequency.exponentialRampToValueAtTime(to, T + at + dt);
    if (o.vib) { const l = new OscillatorNode(C, { frequency: o.vib[0] }); const g = new GainNode(C, { gain: o.vib[1] }); l.connect(g).connect(osc.frequency); l.start(T + at); l.stop(T + at + len); }
    chain(osc, ...(o.via || []), env(at, len, vol, o));
    osc.start(T + at);
    osc.stop(T + at + len + 0.02);
  }
  function noise(at, len, vol, via, o = {}) {
    const s = new AudioBufferSourceNode(C, { buffer: noiseBuf(), loop: true, playbackRate: o.rate || 1 });
    chain(s, ...via, env(at, len, vol, o));
    s.start(T + at, Math.random());
    s.stop(T + at + len + 0.02);
  }
  const drum = (at, f, vol) => { tone(at, 0.22, f, vol, 'sine', { path: [[0.2, f * 0.5]] }); noise(at, 0.05, vol * 0.4, [filt('bandpass', 1200)]); };
  const cymbal = (at, len, vol) => noise(at, len, vol, [filt('highpass', 6000)]);
  /** حنجرة بسيطة: موجة منشار تمر على ترددات الفم. */
  function voice(at, len, f, vol, formants, path, o = {}) {
    for (const [ff, q, g] of formants) tone(at, len, f, vol * g, 'sawtooth', { path, via: [filt('bandpass', ff, q)], a: 0.03, ...o });
  }
  const horn = (at, len, k = 1) => { for (const f of [466, 470, 588, 700]) tone(at, len, f * k, 0.13, 'sawtooth', { a: 0.01, hold: len * 0.8, via: [filt('bandpass', 1500, 0.6)] }); };
  const brass = (at, len, f, to, vib) => { tone(at, len, f, 0.3, 'sawtooth', { path: [[len, to]], via: [filt('lowpass', 1300, 3)], a: 0.04, hold: len * 0.7, vib }); };
  const glass = (at) => { noise(at, 0.25, 0.7, [filt('highpass', 3500)]); for (let i = 0; i < 16; i++) tone(at + 0.02 + Math.random() * 0.5, 0.18, 2200 + Math.random() * 5200, 0.1, 'triangle'); };

  const LIST = [
    ['بوم', () => { tone(0, 1.9, 82, 0.95, 'sine', { path: [[1.4, 34]] }); tone(0, 1.2, 55, 0.5, 'triangle', { path: [[1, 30]] }); noise(0, 0.09, 0.8, [filt('lowpass', 900)]); noise(0.02, 1.1, 0.13, [filt('lowpass', 320)]); }],
    ['بوق الهواء', () => { horn(0, 0.16); horn(0.2, 0.16); horn(0.4, 0.16); horn(0.6, 0.85); }],
    ['بَدُم تسس', () => { drum(0, 190, 0.8); drum(0.17, 130, 0.9); cymbal(0.38, 0.9, 0.55); drum(0.38, 80, 0.5); }],
    ['يا خسارة', () => { [[311, 0], [294, 0.36], [277, 0.72]].forEach(([f, t]) => brass(t, 0.34, f, f * 0.98)); brass(1.08, 1.3, 262, 225, [6, 9]); }],
    ['صراصير', () => { for (let k = 0; k < 3; k++) for (let i = 0; i < 6; i++) tone(k * 0.8 + i * 0.045, 0.035, 4300 + (i % 2) * 160, 0.28, 'sine'); }],
    ['فلتت', () => { tone(0, 0.85, 95, 0.75, 'sawtooth', { path: [[0.25, 78], [0.5, 110], [0.85, 48]], via: [filt('lowpass', 520, 4)], vib: [31, 24], hold: 0.6 }); noise(0, 0.8, 0.16, [filt('bandpass', 260, 2)], { hold: 0.5 }); }],
    ['نطّة', () => { tone(0, 0.9, 130, 0.55, 'triangle', { path: [[0.12, 420], [0.9, 190]], vib: [17, 60] }); }],
    ['خدش الأسطوانة', () => { for (const [t, l, a, b] of [[0, 0.16, 700, 2600], [0.17, 0.12, 2400, 600], [0.3, 0.34, 900, 260]]) { const f = filt('bandpass', a, 2.5); f.frequency.setValueAtTime(a, T + t); f.frequency.exponentialRampToValueAtTime(b, T + t + l); noise(t, l, 0.95, [f], { hold: l * 0.6 }); tone(t, l, a / 2, 0.16, 'sawtooth', { path: [[l, b / 2]] }); } }],
    ['تصفيق', () => { for (let i = 0; i < 85; i++) { const t = Math.random() ** 0.9 * 2; noise(t, 0.045, 0.3 * (1 - t / 2.4), [filt('bandpass', 900 + Math.random() * 1500, 1.4)], { a: 0.002 }); } }],
    ['طبول التشويق', () => { for (let i = 0; i < 38; i++) noise(i * 0.042, 0.06, 0.1 + i * 0.011, [filt('bandpass', 420, 0.7)], { a: 0.002 }); cymbal(1.65, 1, 0.6); drum(1.65, 90, 0.9); }],
    ['دن دن دَنننن', () => { for (const [t, l, f] of [[0, 0.32, 147], [0.38, 0.32, 139], [0.76, 1.7, 104]]) for (const k of [1, 1.19, 2, 2.38]) tone(t, l, f * k, 0.2, 'sawtooth', { via: [filt('lowpass', 1500)], a: 0.015, hold: l * 0.6 }); drum(0.76, 60, 0.7); }],
    ['كمان حزين', () => { [[659, 0, 0.55], [587, 0.52, 0.5], [523, 1, 0.5], [494, 1.48, 1.1]].forEach(([f, t, l]) => tone(t, l, f, 0.32, 'sawtooth', { a: 0.09, hold: l * 0.6, vib: [5.5, f * 0.012], via: [filt('peaking', 2400, 1.5, 6), filt('lowpass', 3200)] })); }],
    ['ضحك الجمهور', () => { for (let p = 0; p < 7; p++) { const f = 130 + Math.random() * 190; let t = Math.random() * 0.25; for (let i = 0; i < 8; i++) { voice(t, 0.13, f * (1.15 - i * 0.03), 0.42 * (1 - i * 0.08), [[760, 5, 1], [1250, 6, 0.6]], [[0.12, f * 0.9]], { a: 0.02 }); t += 0.17 + Math.random() * 0.05; } } }],
    ['غلط', () => { for (const f of [146, 155]) tone(0, 0.75, f, 0.32, 'square', { hold: 0.65, via: [filt('lowpass', 1800)] }); }],
    ['صح', () => { [[1319, 0], [1760, 0.09]].forEach(([f, t]) => { tone(t, 0.9, f, 0.34, 'sine'); tone(t, 0.4, f * 2.76, 0.1, 'sine'); }); }],
    ['عملة', () => { tone(0, 0.08, 1047, 0.25, 'square'); tone(0.08, 0.5, 1568, 0.25, 'square'); }],
    ['انتهت اللعبة', () => { [[494, 0], [415, 0.17], [349, 0.34], [330, 0.51], [262, 0.72], [196, 0.95]].forEach(([f, t], i) => tone(t, i === 5 ? 0.8 : 0.18, f, 0.24, 'square')); tone(0.95, 0.8, 98, 0.3, 'triangle'); }],
    ['وقع', () => { tone(0, 1.15, 1700, 0.3, 'sine', { path: [[1.15, 230]], hold: 1.05, vib: [7, 14] }); drum(1.2, 85, 1); glass(1.22); }],
    ['بْرَه', () => { voice(0, 0.5, 118, 1.7, [[620, 6, 1], [1150, 7, 0.55], [2500, 9, 0.18]], [[0.12, 125], [0.5, 82]], { hold: 0.26 }); noise(0, 0.05, 0.35, [filt('lowpass', 600)]); noise(0.36, 0.2, 0.12, [filt('bandpass', 1000, 1)]); }],
    ['كاش', () => { noise(0, 0.05, 0.6, [filt('bandpass', 2600, 2)]); noise(0.1, 0.07, 0.6, [filt('bandpass', 1500, 2)]); for (const f of [2093, 2637, 4186]) tone(0.2, 1, f, 0.2, 'sine'); }],
    ['شخير', () => { for (const t of [0, 1.15]) { noise(t, 0.6, 0.55, [filt('bandpass', 300, 3)], { a: 0.2, hold: 0.45 }); tone(t, 0.6, 62, 0.4, 'sawtooth', { a: 0.2, vib: [24, 18], via: [filt('lowpass', 420)] }); tone(t + 0.68, 0.36, 900, 0.1, 'sine', { path: [[0.36, 520]], a: 0.06 }); } }],
    ['زجاج مكسور', () => glass(0)],
    ['ديك', () => { for (const [t, l, f, p] of [[0, 0.16, 520, [[0.16, 640]]], [0.2, 0.13, 640, [[0.13, 700]]], [0.36, 0.2, 760, [[0.2, 940]]], [0.58, 0.85, 980, [[0.3, 900], [0.85, 470]]]]) voice(t, l, f, 0.85, [[1100, 3, 1], [2300, 4, 0.7]], p, { hold: l * 0.6 }); }],
    ['بطة', () => { for (const t of [0, 0.27, 0.54]) voice(t, 0.2, 235, 1.3, [[1150, 5, 1], [2100, 6, 0.6]], [[0.05, 265], [0.2, 185]], { a: 0.012 }); }],
    ['خطأ بالجهاز', () => { for (const [f, t] of [[415, 0], [311, 0], [262, 0.02], [208, 0.02]]) tone(t, 1, f, 0.2, 'triangle'); tone(0, 0.05, 1200, 0.15, 'square'); }]
  ];
  // موازنة العلو بينها، مقيسة من تسجيل كل صوت
  const LOUD = [0.8, 1.7, 0.85, 1, 3, 0.6, 1.2, 1.8, 6, 0.75, 1, 1, 4.5, 0.55, 1.2, 1.7, 1.5, 0.75, 1.1, 1.4, 2.2, 0.95, 0.9, 2.2, 1.4];
  /** يعزف الصوت n على سياق صوتي ومخرج معين. */
  function render(n, ctx, node, at = ctx.currentTime + 0.02) { C = ctx; out = node; T = at; G = LOUD[n]; LIST[n][1](); }

  let ctx; let master;
  function ready() {
    ctx = ctx || new AudioContext();
    if (ctx.state === 'suspended') ctx.resume();
    if (!master) { master = new GainNode(ctx); master.connect(new DynamicsCompressorNode(ctx, { threshold: -8, ratio: 12 })).connect(ctx.destination); }
    master.gain.value = Prefs.sound.board / 100;
    return ctx;
  }
  const may = () => Prefs.sound.board > 0 && navigator.userActivation?.hasBeenActive !== false;
  return {
    names: LIST.map((x) => x[0]), render,
    play(n) { if (LIST[n] && may()) { ready(); render(n, ctx, master); } },
    /** صوت رفعه لاعب: نشغّل منه خمس ثوانٍ على الأكثر. */
    async own(url) {
      if (!may()) return;
      try {
        const buf = await ready().decodeAudioData(await (await fetch(url)).arrayBuffer());
        const s = new AudioBufferSourceNode(ctx, { buffer: buf });
        s.connect(master); s.start(); s.stop(ctx.currentTime + 5);
      } catch { /* ملف تالف: لا نسمع شيئًا */ }
    },
    /** يقص أول 4.5 ثوانٍ من أي ملف صوت ويحوله إلى WAV صغير. */
    async trim(file) {
      const src = await ready().decodeAudioData(await file.arrayBuffer());
      const rate = 16000;
      const off = new OfflineAudioContext(1, Math.ceil(Math.min(4.5, src.duration) * rate), rate);
      const s = new AudioBufferSourceNode(off, { buffer: src }); s.connect(off.destination); s.start();
      const d = (await off.startRendering()).getChannelData(0);
      const b = new DataView(new ArrayBuffer(44 + d.length * 2));
      const str = (at, t) => [...t].forEach((c, i) => b.setUint8(at + i, c.charCodeAt(0)));
      str(0, 'RIFF'); b.setUint32(4, 36 + d.length * 2, true); str(8, 'WAVEfmt '); b.setUint32(16, 16, true); b.setUint16(20, 1, true); b.setUint16(22, 1, true); b.setUint32(24, rate, true); b.setUint32(28, rate * 2, true); b.setUint16(32, 2, true); b.setUint16(34, 16, true); str(36, 'data'); b.setUint32(40, d.length * 2, true);
      const top = d.reduce((m, x) => Math.max(m, Math.abs(x)), 0.01);
      for (let i = 0; i < d.length; i++) b.setInt16(44 + i * 2, (d[i] / top) * 29000, true);
      return new Promise((ok, no) => { const r = new FileReader(); r.onload = () => ok(r.result); r.onerror = no; r.readAsDataURL(new Blob([b.buffer], { type: 'audio/wav' })); });
    }
  };
})();
/* global Prefs */
