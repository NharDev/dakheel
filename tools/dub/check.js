'use strict';
/** node tools/dub/check.js <نموذج whisper> [رقم مشهد…] : يقص كل جملة وحدها ويفرّغها، ثم يقارنها بالنص. يكشف القص الخاطئ. */
const { execFile } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const [model, ...only] = process.argv.slice(2);
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dubcheck-'));
fs.linkSync(model, path.join(dir, 'm.bin'));
const ff = (...a) => new Promise((ok, no) => execFile('ffmpeg', ['-v', 'error', '-y', ...a], { cwd: dir }, (e, _, s) => (e ? no(new Error(s)) : ok())));
const words = (s) => s.toLowerCase().replace(/[^a-z' ]/g, ' ').replace(/'/g, '').split(/\s+/).filter(Boolean);
(async () => {
  for (const c of require('../../src/clips').filter((x) => !only.length || only.includes(x.id))) {
    const L = c.lines.filter((l) => !l.x);
    const file = path.join(__dirname, `../../public/dub/${c.id}.m4a`);
    let at = 0;
    const slot = L.map((l) => { const s = at; at += Math.ceil(l.e - l.s) + 2; return [s, at]; });
    const g = L.map((l, i) => `[0:a]pan=mono|c0=c0,atrim=${l.s}:${l.e},asetpts=PTS-STARTPTS,apad=whole_dur=${slot[i][1] - slot[i][0]}[a${i}]`).join(';');
    await ff('-i', file, '-filter_complex', `${g};${L.map((_, i) => `[a${i}]`).join('')}concat=n=${L.length}:v=0:a=1,aresample=16000[o]`, '-map', '[o]', `${c.id}.wav`);
    await ff('-i', `${c.id}.wav`, '-af', `whisper=model=m.bin:language=${['kira', 'yowai'].includes(c.id) ? 'ja' : 'en'}:queue=14:max_len=1:destination=${c.id}.srt:format=srt`, '-f', 'null', '-');
    const sec = (x) => { const [h, m, s] = x.replace(',', '.').split(':'); return h * 3600 + m * 60 + +s; };
    const said = fs.readFileSync(path.join(dir, `${c.id}.srt`), 'utf8').split(/\r?\n\r?\n/).map((b) => b.split(/\r?\n/)).filter((b) => b.length > 2).map((b) => [sec(b[1].split(' ')[0]), b.slice(2).join(' ')]);
    console.log(`## ${c.id}`);
    L.forEach((l, i) => {
      const t = said.filter(([s]) => s >= slot[i][0] - 0.3 && s < slot[i][1] - 0.3).map((x) => x[1]).join(' ').trim();
      const a = words(l.en); const b = words(t);
      const hit = a.filter((w) => b.includes(w)).length / Math.max(1, a.length);
      console.log(hit >= 0.75 ? '  ok ' : '  ?? ', `${l.s}-${l.e}`, hit >= 0.75 ? '' : `«${l.en}» <- «${t}»`);
    });
  }
  fs.rmSync(dir, { recursive: true });
})().catch((e) => { console.error(e); process.exit(1); });
