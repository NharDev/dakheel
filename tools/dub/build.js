'use strict';
/**
 * node tools/dub/build.js <مجلد الملفات الأصلية> [رقم مشهد…] : يقص المقاطع إلى public/dub ويكتب src/clips.js
 * كل ملف = لقطة ثابتة للراوي (PRE) + المشهد + لقطة ثابتة للمعلّق والإعلان (POST). وتُقص الزوائد عند العرض إن لم يأخذها أحد.
 * بلا قص، لتحديث النصوص والنبرات فقط:  node tools/dub/build.js - none
 * ملف الصوت ستيريو: اليسار الصوت كاملًا، واليمين الخلفية وحدها (ما ليس في منتصف الصوت، ومعه الدمدمة) لتبقى وقت كلام اللاعب.
 */
const { execFile } = require('child_process');
const fs = require('fs');
const path = require('path');
const list = require('./list');
const tones = require('./tones');
const raw = process.argv[2];
const only = process.argv.slice(3);
const root = path.join(__dirname, '../..');
const out = path.join(root, 'public/dub');
fs.mkdirSync(out, { recursive: true });
const ff = (...a) => new Promise((ok, no) => execFile('ffmpeg', ['-hide_banner', '-nostats', '-y', ...a], { maxBuffer: 1e8 }, (e, _, s) => (e ? no(new Error(s.slice(-1500))) : ok(s))));
const r2 = (n) => Math.round(n * 100) / 100;
const PRE = 6;
const POST = 10;

/** نطاق الكلام من قناة واحدة، علوّه كل 25 مللي ثانية. */
const speech = (file, ch) => new Promise((ok, no) => execFile('ffmpeg', ['-v', 'error', '-i', file, '-af', `pan=mono|c0=c${ch},highpass=f=300,highpass=f=300,lowpass=f=3400`, '-ar', '8000', '-f', 's16le', '-'], { maxBuffer: 1e9, encoding: 'buffer' }, (e, b) => {
  if (e) return no(e);
  const r = [];
  for (let i = 0; i + 400 <= b.length; i += 400) { let s = 0; for (let j = 0; j < 400; j += 2) s += b.readInt16LE(i + j) ** 2; r.push(20 * Math.log10(1 + Math.sqrt(s / 200))); }
  return ok(r);
}));
/** هل في الخلفية صوت الممثل نفسه؟ نعم إذا كانت مسموعة وتعلو وتنخفض مع كلامه. */
function leaks(full, bed, l) {
  const cut = (x) => x.slice(Math.round(l.s * 40), Math.round(l.e * 40));
  const [a, b] = [cut(full), cut(bed)];
  const mean = (x) => x.reduce((n, v) => n + v, 0) / x.length;
  const [ma, mb] = [mean(a), mean(b)];
  let [xy, xx, yy] = [0, 0, 0];
  a.forEach((v, i) => { xy += (v - ma) * (b[i] - mb); xx += (v - ma) ** 2; yy += (b[i] - mb) ** 2; });
  return mb - ma > -30 && xy / Math.sqrt(xx * yy + 1e-9) > 0.25;
}

async function make(c) {
  const src = path.join(raw, `${c.raw}.mkv`);
  const pic = path.join(raw, `${c.pic || c.raw}.mkv`);
  const n = c.cut.length;
  const len = r2(c.cut.reduce((s, [a, b]) => s + b - a, 0));
  const base = path.join(out, c.id);
  if (!only.length || only.includes(c.id)) {
    const o = c.aoff || 0;
    const v = c.cut.map(([a, b], i) => `[0:v]trim=${a}:${b},setpts=PTS-STARTPTS[v${i}]`).join(';');
    const a = c.cut.map(([x, y], i) => `[0:a]atrim=${x + o}:${y + o},asetpts=PTS-STARTPTS,afade=t=in:d=0.04,afade=t=out:st=${y - x - 0.06}:d=0.06[a${i}]`).join(';');
    const heard = `${a};${c.cut.map((_, i) => `[a${i}]`).join('')}concat=n=${n}:v=0:a=1,aformat=channel_layouts=stereo[s]`;
    const log = await ff('-i', src, '-filter_complex', `${heard};[s]ebur128=peak=true[m]`, '-map', '[m]', '-f', 'null', '-');
    const gain = Math.min(20, -16 - +/I:\s+(-?[\d.]+) LUFS/.exec(log.slice(log.lastIndexOf('Summary')))[1]);
    const dim = "eq=brightness=-0.12:saturation=0.55:enable='lt(t,PRE)+gt(t,END)'".replace('PRE', PRE).replace('END', PRE + len);
    await ff('-i', pic, '-filter_complex', `${v};${c.cut.map((_, i) => `[v${i}]`).join('')}concat=n=${n}:v=1:a=0,fps=24,${c.gamma ? `eq=gamma=${c.gamma},` : ''}scale=-2:'min(ih,432)',tpad=start_duration=${PRE}:start_mode=clone:stop_duration=${POST}:stop_mode=clone,${dim},format=yuv420p[vo]`,
      '-map', '[vo]', '-an', '-t', String(PRE + len + POST), '-c:v', 'libx264', '-preset', 'slow', '-crf', '28', '-bf', '0', '-g', '24', '-keyint_min', '24', '-movflags', '+faststart', `${base}.mp4`);
    const pad = "aevalsrc='(sin(2*PI*110*t)+sin(2*PI*164.8*t)+0.7*sin(2*PI*220*t))*0.018*(0.8+0.2*sin(2*PI*0.4*t))':s=44100";
    await ff('-i', src, '-filter_complex', `${heard};[s]volume=${gain}dB,aresample=44100,asplit=3[x][y][z];[x]pan=mono|c0=0.5*c0+0.5*c1,alimiter=limit=0.9:level=0[full];[y]pan=mono|c0=0.5*c0-0.5*c1,volume=2.4[side];[z]pan=mono|c0=0.5*c0+0.5*c1,lowpass=f=130,lowpass=f=130[low];[side][low]amix=2:normalize=0,alimiter=limit=0.7:level=0[bed];[full][bed]join=inputs=2:channel_layout=stereo:map=0.0-FL|1.0-FR[mid];${pad}:d=${PRE},afade=t=in:d=1,afade=t=out:st=${PRE - 0.6}:d=0.6,pan=stereo|c0=c0|c1=c0[p0];${pad}:d=${POST},afade=t=in:d=0.5,afade=t=out:st=${POST - 1}:d=1,pan=stereo|c0=c0|c1=c0[p1];[p0][mid][p1]concat=n=3:v=0:a=1[ao]`,
      '-map', '[ao]', '-c:a', 'aac', '-aac_ms', '0', '-b:a', '128k', '-movflags', '+faststart', `${base}.m4a`);
    await ff('-ss', String(c.shot), '-i', pic, '-frames:v', '1', '-vf', 'scale=-2:270', '-c:v', 'libwebp', '-quality', '78', `${base}.webp`);
  }
  let dur = PRE;
  const at = c.cut.map(([a, b]) => { const x = { a, b, off: dur - a }; dur += b - a; return x; });
  const map = (t) => { const s = at.find((x) => t >= x.a - 0.01 && t <= x.b + 0.01); if (!s) throw new Error(`${c.id}: ${t} خارج القطع`); return r2(t + s.off); };
  const cast = [...c.cast, 'الراوي', ...new Set(c.more.map((m) => m[0])), 'المعلّق', 'الإعلان'];
  const who = (x) => { const i = cast.indexOf(x); if (i < 0) throw new Error(`${c.id}: ${x}`); return i; };
  const end = PRE + len;
  const lines = [
    ...c.lines.map(([w, s, e, en, ar]) => ({ c: who(w), s: map(s), e: map(e), en, ar })),
    ...c.more.map(([w, s, e, ar]) => ({ c: who(w), s: map(s), e: map(e), en: '', ar: ar.replace(/^\(|\)$/g, ''), x: ar[0] === '(' ? 'fx' : 'say' })),
    { c: who('الراوي'), s: 0.4, e: PRE - 0.3, en: '', ar: c.open, x: 'say' },
    { c: who('المعلّق'), s: r2(end + 0.3), e: r2(end + 4.8), en: '', ar: c.close[0], x: 'say' },
    { c: who('الإعلان'), s: r2(end + 5.1), e: r2(end + 9.7), en: '', ar: c.close[1], x: 'say' }
  ].sort((a, b) => a.s - b.s);
  lines.forEach((l, i) => { if (l.e <= l.s || (i && l.s < lines[i - 1].e - 0.001)) throw new Error(`${c.id}: «${l.ar}» تتداخل`); });
  if (tones[c.id].length !== lines.length) throw new Error(`${c.id}: النبرات ${tones[c.id].length} والجمل ${lines.length}`);
  const [full, bed] = await Promise.all([speech(`${base}.m4a`, 0), speech(`${base}.m4a`, 1)]);
  lines.forEach((l, i) => { l.t = tones[c.id][i]; if (l.x !== 'say' && leaks(full, bed, l)) l.k = 1; }); // k: لا نبقي من الخلفية إلا دمدمتها
  const v = require('crypto').createHash('md5').update(fs.readFileSync(`${base}.mp4`)).update(fs.readFileSync(`${base}.m4a`)).digest('hex').slice(0, 6);
  console.log(c.id, len, 's', lines.length, 'جمل', cast.length, 'أدوار', Math.round((fs.statSync(`${base}.mp4`).size + fs.statSync(`${base}.m4a`).size) / 1024), 'KB');
  return { id: c.id, name: c.name, from: c.from, by: c.by || 'الحقوق لأصحاب العمل', v, dur: r2(end + POST), from0: PRE, to0: r2(end), core: c.cast.length, cast, lines };
}

(async () => {
  const clips = [];
  const jobs = list.map((c, i) => [c, i]);
  await Promise.all([1, 2, 3].map(async () => { for (let j; (j = jobs.shift());) clips[j[1]] = await make(j[0]); }));
  fs.writeFileSync(path.join(root, 'src/clips.js'), `'use strict';\n// يكتبه tools/dub/build.js من tools/dub/list.js، فلا تعدّله هنا.\nmodule.exports = [\n${clips.map((c) => `  ${JSON.stringify(c)}`).join(',\n')}\n];\n`);
})().catch((e) => { console.error(e.message); process.exit(1); });
