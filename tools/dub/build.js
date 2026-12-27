'use strict';
// node tools/dub/build.js <مجلد الملفات الأصلية> : يقص المقاطع إلى public/dub ويكتب src/clips.js
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const list = require('./list');
const raw = process.argv[2];
const root = path.join(__dirname, '../..');
const out = path.join(root, 'public/dub');
fs.mkdirSync(out, { recursive: true });
const ff = (...a) => new Promise((ok, no) => execFile('ffmpeg', ['-v', 'error', '-y', ...a], (e, _, s) => (e ? no(new Error(s)) : ok())));
const r2 = (n) => Math.round(n * 100) / 100;

(async () => {
  const clips = [];
  for (const c of list) {
    const src = path.join(raw, `${c.raw}.mkv`);
    const n = c.cut.length;
    const cuts = c.cut.map(([a, b], i) => `[0:v]trim=${a - c.t0}:${b - c.t0},setpts=PTS-STARTPTS[v${i}];[0:a]atrim=${a - c.t0}:${b - c.t0},asetpts=PTS-STARTPTS,afade=t=in:d=0.04,afade=t=out:st=${b - a - 0.06}:d=0.06[a${i}]`).join(';');
    const join = c.cut.map((_, i) => `[v${i}][a${i}]`).join('');
    const base = path.join(out, c.id);
    await ff('-i', src, '-filter_complex', `${cuts};${join}concat=n=${n}:v=1:a=1[v][a];[v]fps=24,scale=-2:'min(ih,432)',format=yuv420p[vo];[a]loudnorm=I=-16:TP=-1.5,aresample=44100[ao]`,
      '-map', '[vo]', '-an', '-c:v', 'libx264', '-preset', 'slow', '-crf', '27', '-g', '24', '-movflags', '+faststart', `${base}.mp4`, '-map', '[ao]', '-vn', '-ac', '1', '-c:a', 'aac', '-b:a', '80k', '-movflags', '+faststart', `${base}.m4a`);
    await ff('-ss', String(c.shot - c.t0), '-i', src, '-frames:v', '1', '-vf', 'scale=-2:270', '-c:v', 'libwebp', '-quality', '78', `${base}.webp`);
    let dur = 0;
    const at = c.cut.map(([a, b]) => { const x = { a, b, off: dur - a }; dur += b - a; return x; });
    const map = (t, id) => { const s = at.find((x) => t >= x.a - 0.01 && t <= x.b + 0.01); if (!s) throw new Error(`${id}: ${t} خارج القطع`); return r2(t + s.off); };
    const lines = c.lines.map(([who, s, e, en, ar]) => ({ c: who, s: map(s, c.id), e: map(e, c.id), en, ar }));
    lines.forEach((l, i) => { if (l.e <= l.s || (i && l.s < lines[i - 1].e - 0.001)) throw new Error(`${c.id}: الجملة ${i} تتداخل`); });
    clips.push({ id: c.id, name: c.name, from: c.from, by: c.by, v: require('crypto').createHash('md5').update(fs.readFileSync(`${base}.mp4`)).update(fs.readFileSync(`${base}.m4a`)).digest('hex').slice(0, 6), dur: r2(dur), cast: c.cast, lines });
    console.log(c.id, r2(dur), 's', lines.length, 'جمل', Math.round((fs.statSync(`${base}.mp4`).size + fs.statSync(`${base}.m4a`).size) / 1024), 'KB');
  }
  fs.writeFileSync(path.join(root, 'src/clips.js'), `'use strict';\n// يكتبه tools/dub/build.js من tools/dub/list.js، فلا تعدّله هنا.\nmodule.exports = [\n${clips.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n];\n`);
})().catch((e) => { console.error(e.message); process.exit(1); });
