'use strict';
/** الدوبلاج بثلاثة متصفحات ومايك وهمي: اختيار، وتسجيل، وعرض بأصوات اللاعبين، وتصويت.  node tools/e2e-dub.js <مجلد اللقطات> [رابط منشور] */
const path = require('path');
const fs = require('fs');
const { spawn, execFileSync } = require('child_process');
const { open } = require('./browser');
const [out = require('os').tmpdir(), live = ''] = process.argv.slice(2);
// المايك الوهمي يتكلم كلامًا حقيقيًا (صوت أحد المشاهد)، فنقارن ما سُجّل بالأصل
const voice = path.join(out, 'voice.wav');
const clip0 = require('../src/clips').find((c) => c.id === 'robot');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-i', path.join(__dirname, `../public/dub/${clip0.id}.m4a`), '-af', 'pan=mono|c0=c0,atrim=6,asetpts=PTS-STARTPTS,highpass=f=120,highpass=f=120,volume=0.8', '-ar', '48000', voice]);
process.env.FAKE_WAV = voice;
const pcmOf = (f, rate, ...more) => { const b = execFileSync('ffmpeg', ['-v', 'error', '-i', f, ...more, '-ac', '1', '-ar', String(rate), '-f', 's16le', '-'], { maxBuffer: 1e9 }); return Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), (x) => x / 32768); };
/** أفضل موضع لمقطع x داخل y، وكم يشبهه من 0 إلى 1. */
function match(x, y, from = 0, to = y.length - x.length) {
  let best = [0, 0];
  let xx = 0;
  for (const v of x) xx += v * v;
  for (let l = Math.max(0, from); l <= Math.min(to, y.length - x.length); l++) { let xy = 0; let yy = 0; for (let i = 0; i < x.length; i++) { xy += x[i] * y[l + i]; yy += y[l + i] * y[l + i]; } const r = Math.abs(xy) / Math.sqrt(xx * yy + 1e-9); if (r > best[1]) best = [l, r]; }
  return best;
}
const thin = (x, k) => Float32Array.from({ length: Math.floor(x.length / k) }, (_, i) => { let s = 0; for (let j = 0; j < k; j++) s += x[i * k + j]; return s / k; });
/** لاعب آلي: يرفع تسجيلًا لكل جمله ثم يقول خلّصت. */
function bot(code, name, pcm) {
  const ws = new (require('ws').WebSocket)(base.replace(/^http/, 'ws'));
  const say = (type, payload = {}) => ws.send(JSON.stringify({ type, payload }));
  let last = ''; let token = '';
  ws.on('open', () => say('join', { device: require('crypto').randomBytes(16).toString('hex'), code, name, look: 1000 }));
  ws.on('message', async (raw, bin) => {
    if (bin) return;
    const { type, payload: s } = JSON.parse(raw);
    if (s && s.token) token = s.token;
    if (type === 'state' && s.phase === 'vote' && s.round.stage === 'pick' && !s.me.vote) { say('vote', { id: 'yowai' }); return; }
    if (type !== 'state' || s.phase !== 'act' || last === s.round.id || !s.me.lines) return;
    last = s.round.id;
    const body = Buffer.from(Int16Array.from(pcm.subarray(0, 48000), (x) => x * 32767).buffer);
    for (const n of s.me.lines) { const r = await fetch(`${base}/v/${code}/${s.round.id}/${n}`, { method: 'POST', headers: { 'X-Seat': token }, body }); if (!r.ok) console.log(name, r.status, await r.text()); }
    say('fin', { on: true });
  });
}
const PORT = 7899;
const base = live || `http://localhost:${PORT}`;
let srv;
if (!live) srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'inherit', env: { ...process.env, PORT, SNAP: '' } });
process.on('exit', () => srv && srv.kill());

open(out, async ({ page, ok, wait, errors }) => {
  await wait(1200);
  const P = [await page('سلمى', 1440, 900), await page('كريم', 1440, 900), await page('هبة', 390, 844)];
  const [a, b, c] = P;
  await a.go(base);
  await a.ev("if($('#dlg').open)close();homeMode='dub';document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()");
  ok('فتح الروم', await a.until('S'));
  const code = await a.ev('return S.code');
  await Promise.all(P.slice(1).map(async (p) => { await p.go(`${base}/s/${code}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`); ok(`دخول ${p.name}`, await p.until('S')); }));
  await a.ev("say('mode',{mode:'dub'})"); await a.until("S.mode==='dub'"); await wait(300);
  const both = (n) => Promise.all([a.shot(n), c.shot(`${n}-phone`)]);
  const flat = async (n) => { for (const p of [a, c]) ok(`لا تمرير جانبي ${n} ${p.name}`, await p.ev('return document.documentElement.scrollWidth<=innerWidth&&$("#court").scrollWidth<=$("#court").clientWidth')); };
  await both('d0-lobby');
  await a.ev("document.querySelector('#bar [data-act=start]').click()");
  ok('الاختيار', await a.until("S.phase==='vote'&&document.querySelectorAll('.clip').length>=15"));
  ok('كل الصور المصغرة تفتح', await a.until("(document.querySelectorAll('.clip img').forEach(i=>i.loading='eager'),[...document.querySelectorAll('.clip img')].every(i=>i.naturalWidth))"));
  await b.ev("say('vote',{id:'robot'})"); await wait(300); await both('d1-pick'); await flat('الاختيار');
  // المعاينة: صورة تتحرك وصوت
  await a.ev("openDialog('clip',{id:'smoke'})");
  ok('المعاينة تعمل بالصوت', await a.until("$('#dlg video').currentTime>7.2&&Studio.live()")); await a.shot('d2-preview');
  await a.ev('close()'); await wait(200); ok('إغلاقها يوقفها', await a.ev("return $('#dlg video').paused"));
  await a.ev("document.querySelector('[data-id=robot].pickclip').click()"); await c.ev("say('vote',{id:'robot'})");
  // ثلاثة لاعبين وشخصيتان: المضيف يقرر
  ok('سؤال المضيف: عددكم أكثر', await a.until("S.phase==='vote'&&S.round.stage==='cast'&&document.querySelectorAll('.opt1').length===2&&document.querySelectorAll('.crew button').length===3"));
  ok('غير المضيف يرى الخيارات بلا أزرار', await c.ev("return document.querySelectorAll('.opt1').length===2&&!$('[data-act=dubcast]')"));
  await wait(300); await both('d2a-many'); await flat('التوزيع');
  await a.ev("$('[data-how=back]').click()"); ok('مشهد ثانٍ', await a.until("S.round.stage==='pick'&&document.querySelector('.clip')"));
  for (const p of P) await p.ev("say('vote',{id:'smoke'})");
  ok('سؤال المضيف: عددكم أقل', await a.until("S.round.stage==='cast'&&S.round.clip==='smoke'&&!$('.crew')")); await wait(300); await both('d2b-less');
  await a.ev("$('[data-how=back]').click()"); await a.until("S.round.stage==='pick'"); for (const p of P) await p.ev("say('vote',{id:'robot'})");
  await a.until("S.round.stage==='cast'&&$('[data-how=all]')"); await wait(200); await a.ev("$('[data-how=all]').click()");
  ok('التسجيل بدأ بالمقطع الفائز', await a.until("S.phase==='act'&&S.round.clip==='robot'"));
  ok('صمت تام: لا كلام ولا محادثة', (await Promise.all(P.map((p) => p.ev("return !S.me.speak&&!S.me.chat&&!S.me.to.length")))).every(Boolean));
  ok('كل دور لشخص واحد، وأحدهم الراوي', await a.ev("const r=Object.values(S.round.teams[0].roles).flat();return S.round.teams.length===1&&r.length===3&&new Set(r).size===3&&r.includes(2)"));
  ok('الأصلي يُسمع وحده عند الوصول', await a.until("Dub.state==='listen'&&!$('#dub video').paused", 6000)); await wait(350); await both('d3-act'); await flat('التسجيل');
  // قياس: هل يظهر المايك في التسجيل؟ كل لاعب يسجل كل جمله بالأزرار
  const rec = async (p, i) => {
    const lines = await p.ev('return S.me.lines');
    for (let k = 0; k < lines.length; k++) {
      const n = lines[k];
      await p.ev(`document.querySelector('.dots [data-i="${k}"]').click()`); await wait(150);
      await p.ev("$('[data-act=dubrec]').click()");
      if (k === 0) { await p.until("Dub.state==='count'&&$('.count')", 5000); if (i !== 1) await p.shot(`d4-count${i}`); await p.until("Dub.state==='rec'&&$('.dline.on .when[data-go=\"1\"]')", 9000); await wait(250); if (i !== 1) await p.shot(`d5-rec${i}`); }
      ok(`${p.name} سجل الجملة ${n}`, await p.until(`S.me.takes[${n}]`, 14000));
      if (k === 0) { ok(`${p.name} يسمع نفسه`, await p.until("Dub.state==='mine'", 4000)); if (i !== 1) await p.shot(`d6-mine${i}`); }
    }
  };
  await Promise.all(P.map(rec));
  // الجودة: ما يرجع من السيرفر مقابل ما قيل في المايك
  // نفس مرشح المسجّل (70 هرتز)، وإلا اختلف طور الصوت العميق
  const said = pcmOf(voice, 32000, '-af', 'highpass=f=70:t=q:w=1.122');
  for (const p of P) {
    const raw = await p.ev("const n=S.me.lines[0];const b=new Uint8Array(await (await fetch(`/v/${S.code}/${S.me.takes[n]}`)).arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return btoa(s)");
    const b = Buffer.from(raw, 'base64');
    const take = Float32Array.from(new Int16Array(b.buffer.slice(b.byteOffset, b.byteOffset + b.length)), (x) => x / 32768);
    fs.writeFileSync(path.join(out, `take-${P.indexOf(p)}.s16`), b);
    const loud = (a) => take.subarray(a, a + 16000).reduce((n, v) => n + v * v, 0); // أعلى نصف ثانية: الصمت لا يُقارن
    let from = 0;
    for (let a = 0; a + 16000 <= take.length; a += 3200) if (loud(a) > loud(from)) from = a;
    const one = take.subarray(from, from + 16000);
    const [l] = match(thin(one, 16), thin(said, 16));
    const [, r] = match(one, said, (l - 2) * 16, (l + 2) * 16);
    ok(`${p.name}: التسجيل مطابق لصوته`, r > 0.97, `${r.toFixed(4)}، ${(take.length / 32000).toFixed(2)} ث`);
  }
  // إعادة فتح الصفحة لا تضيّع التسجيلات
  const had = await b.ev('return Object.keys(S.me.takes).length'); await b.ev('location.reload()'); await wait(1500);
  ok('بعد إعادة الفتح: التسجيلات باقية', await b.until(`typeof S!=='undefined'&&S&&Object.keys(S.me.takes||{}).length===${had}&&Dub.count()===${had}`)); 
  await a.ev("document.querySelector('[data-act=dubfin].solid').click()"); ok('خلّصت', await a.until('S.me.fin')); await wait(200); await a.shot('d7-wait');
  // نلتقط ما يخرج من السماعة أثناء العرض
  const tap = "Studio.wake();window.an=new AnalyserNode(Studio.ctx,{fftSize:2048});Studio.vol.connect(an);window.log=[];setInterval(()=>{const r=Dub.screen.run;if(!r||!r.clock)return;const d=new Float32Array(2048);an.getFloatTimeDomainData(d);log.push([r.clock(),Math.max(...d.map(Math.abs)),$('#dub video').currentTime])},50)";
  await Promise.all([a, c].map((p) => p.ev(tap)));
  await b.ev("say('fin',{on:true})"); await c.ev("say('fin',{on:true})");
  ok('العرض بدأ عند الكل', (await Promise.all(P.map((p) => p.until("S.phase==='read'")))).every(Boolean)); await wait(800); await both('d8-lead');
  await a.until('Dub.screen.run&&Dub.screen.run.clock()>8'); await both('d9-watch'); ok('العرض: اسم المدبلج بلا ترجمة', await a.ev("const x=$('#dub .subs');return !!x.querySelector('.act1 b')&&!x.querySelector('p')")); await flat('العرض');
  const at = await Promise.all([a, c].map((p) => p.ev('return [Dub.screen.run.clock(),$("#dub video").currentTime,Date.now()]')));
  ok('الكل في نفس اللحظة', Math.abs((at[0][0] - at[0][2] / 1000) - (at[1][0] - at[1][2] / 1000)) < 0.25, JSON.stringify(at.map((x) => x.slice(0, 2))));
  ok('الصورة مع الساعة', at.every((x) => Math.abs(x[0] - x[1]) < 0.35));
  await a.until('Dub.screen.run&&Dub.screen.run.clock()>14.8', 20000); await both('d10-watch');
  ok('التصويت بعد العرض', await a.until("S.phase==='vote'&&S.round.stage==='best'", 30000));
  for (const p of [a, c]) {
    const m = await p.ev("const L=CATALOG.CLIPS.find(c=>c.id==='robot').lines.filter(l=>l.c<3);return L.map(l=>+Math.max(0,...log.filter(x=>x[0]>l.s&&x[0]<l.e+.3).map(x=>x[1])).toFixed(2))");
    ok(`${p.name} سمع كل الجمل المدبلجة`, m.every((x) => x > 0.05), JSON.stringify(m));
    const drift = await p.ev('return Math.max(...log.filter(x=>x[0]>1&&x[0]<21).map(x=>Math.abs(x[0]-x[2])))'); ok(`${p.name} الصورة لا تتأخر`, drift < 0.6, drift.toFixed(2));
  }
  // تداخل الأصوات: ندبلج كل الجمل بتسجيل صامت، فكل ما يبقى داخل الجملة من كلام هو صوت الممثل الأصلي
  if (!live) {
    const left = await a.ev(`const out={};const band=async(c,takes)=>{const song=await Studio.song(c);const o=new OfflineAudioContext(1,Math.ceil(c.dur*16000),16000);const h=new BiquadFilterNode(o,{type:'highpass',frequency:350});h.connect(new BiquadFilterNode(o,{type:'highpass',frequency:350})).connect(o.destination);Studio.wire(o,h,{clip:c,song,takes,now:0,p:0,to:c.dur});return (await o.startRendering()).getChannelData(0)};
      const rms=(x,s,e)=>{let n=0;for(let i=Math.round(s*16000);i<e*16000;i++)n+=x[i]*x[i];return Math.sqrt(n/((e-s)*16000))};
      for(const c of CATALOG.CLIPS){const list=c.lines.map((l,n)=>({l,n})).filter(x=>!x.l.x).map(({l,n})=>({n,buf:Studio.ctx.createBuffer(1,Math.round((l.e-l.s+.4)*32000),32000)}));const [x,y]=[await band(c,[]),await band(c,list)];
      out[c.id]=Math.max(...list.filter(t=>c.lines[t.n].k).map(t=>{const l=c.lines[t.n];return 20*Math.log10((rms(y,l.s,l.e)+1e-6)/(rms(x,l.s,l.e)+1e-6))}),-99);}return out`);
    ok('لا يبقى صوت الممثل تحت التسجيل', Object.values(left).every((x) => x < -18), JSON.stringify(Object.fromEntries(Object.entries(left).map(([k, v]) => [k, Math.round(v)]))));
  }
  await wait(300); await both('d11-best');
  // الفيديو المحمّل: يفتح، وفيه صورة وصوت بنفس طول المشهد، وصوته غير متأخر
  for (const mode of ['mp4', 'mov']) {
    const enc = await a.ev(`${mode === 'mov' ? 'const K=window.AudioEncoder;window.AudioEncoder=undefined;' : ''}const f=await dubFile(clipBy(S.round.clip),S.round.takes,S.round.spans[0]);${mode === 'mov' ? 'window.AudioEncoder=K;' : ''}const b=new Uint8Array(await f.arrayBuffer());let s='';for(let i=0;i<b.length;i+=8192)s+=String.fromCharCode(...b.subarray(i,i+8192));return [f.name,btoa(s)]`);
    const file = path.join(out, `dub.${mode}`);
    ok(`التحميل ${mode}`, enc[0].endsWith(mode), enc[0]);
    fs.writeFileSync(file, Buffer.from(enc[1], 'base64'));
    const info = JSON.parse(execFileSync('ffprobe', ['-v', 'error', '-show_streams', '-show_format', '-of', 'json', file]));
    const C = require('../src/clips').find((x) => x.id === 'robot');
    ok('فيه صورة وصوت', info.streams.map((s) => s.codec_name).join() === `h264,${mode === 'mp4' ? 'aac' : 'pcm_s16le'}` && Math.abs(info.format.duration - C.to0) < 0.2, info.streams.map((s) => `${s.codec_name} ${s.duration}`).join('، '));
    const gap = pcmOf(path.join(__dirname, '../public/dub/robot.m4a'), 8000, '-af', 'pan=mono|c0=c0').subarray(16.5 * 8000, 18 * 8000);
    const [l, r] = match(gap, pcmOf(file, 8000), 16.2 * 8000, 16.8 * 8000);
    ok('الصوت مع الصورة', r > 0.95 && Math.abs(l / 8000 - 16.5) < 0.03, `${Math.round((l / 8000 - 16.5) * 1000)} مللي ثانية، تطابق ${r.toFixed(3)}`);
  }
  await a.ev("document.querySelector('[data-act=dubagain]').click()"); ok('إعادة المشهد', await a.until("$('#dub video').currentTime>1&&!$('#dub video').paused", 6000));
  await a.ev("document.querySelector('#play .card:not([disabled])').click()"); const pick = await a.ev('return S.players.find(p=>p.name==="كريم").id'); await wait(200);
  await a.ev(`say('vote',{id:'${pick}'})`); await c.ev(`say('vote',{id:'${pick}'})`); await b.ev("say('vote',{id:S.players[0].id})");
  ok('النتيجة', await a.until("S.phase==='result'")); await wait(900); await a.shot('d12-star'); await wait(3600); await both('d13-result'); await flat('النتيجة');
  ok('كريم أخذ نقطتين', await a.ev("return S.players.find(p=>p.name==='كريم').score===2"));
  await a.ev("say('skip')"); ok('النهاية', await a.until("S.phase==='end'")); ok('المايك أُغلق بعد التسجيل', await b.ev('return !Voice.on&&!Recorder.on'));
  // عدد أكبر من كل أدوار المشهد: فريقان، ونسختان
  if (!live) {
    await b.ev("say('leave')"); await wait(400);
    await a.ev("say('lobby')"); await a.until("S.phase==='lobby'");
    for (let i = 0; i < 4; i++) bot(code, `آلي ${i + 1}`, pcmOf(voice, 32000));
    ok('دخل الآليون', await a.until('S.players.filter(p=>p.on).length>=6')); await wait(300);
    await a.ev("say('start')"); await a.until("S.phase==='vote'"); for (const p of [a, c]) await p.ev("say('vote',{id:'yowai'})");
    ok('التأقلم يقترح فريقين', await a.until("S.round.stage==='cast'&&$('.opt1').textContent.includes('فريقين')")); await wait(200); await a.shot('d14-teams'); await a.ev("$('[data-how=all]').click()");
    ok('فريقان', await a.until("S.phase==='act'&&S.round.teams.length===2")); await wait(500);
    await Promise.all([a, c].map(async (p) => { for (const n of await p.ev('return S.me.lines')) await p.ev(`await fetch('/v/'+S.code+'/'+S.round.id+'/${n}',{method:'POST',headers:{'X-Seat':session.token},body:new Int16Array(32000).map((_,i)=>8000*Math.sin(i/9))})`); await p.ev("say('fin',{on:true})"); }));
    ok('نسخة الفريق الأول', await a.until("S.phase==='read'&&S.round.part===0", 15000)); await a.until('Dub.screen.run&&Dub.screen.run.clock()>1'); await a.shot('d15-team1');
    ok('ثم نسخة الفريق الثاني', await a.until("S.phase==='read'&&S.round.part===1&&Dub.screen.run&&Dub.screen.run.clock()>7", 45000)); await a.shot('d16-team2');
    ok('ثم التصويت، وزر لكل نسخة', await a.until("S.phase==='vote'&&document.querySelectorAll('.parts button').length===2", 45000)); await a.ev("$('.parts [data-i=\"0\"]').click()"); await wait(500);
    ok('الزر يشغّل نسخة الأول', await a.ev("return $('.parts [data-i=\"0\"]').getAttribute('aria-pressed')==='true'&&!!Dub.screen.run")); await both('d17-parts');
  }
  ok('لا أخطاء في المتصفحات', !errors.length, errors.slice(0, 3).join(' | '));
});
