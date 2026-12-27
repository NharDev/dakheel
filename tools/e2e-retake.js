'use strict';
/** إعادة التسجيل: آخر تسجيل هو الذي يصل ويُسمع، حتى لو كان الرفع بطيئًا.  node tools/e2e-retake.js <مجلد> [رابط] */
const path = require('path');
const { spawn, execFileSync } = require('child_process');
const { open } = require('./browser');
const [out = require('os').tmpdir(), live = ''] = process.argv.slice(2);
// مايك تعلو نغمته مع الوقت: من تردد التسجيل نعرف أي محاولة هو
const voice = path.join(out, 'sweep.wav');
execFileSync('ffmpeg', ['-v', 'error', '-y', '-f', 'lavfi', '-i', "aevalsrc='0.4*sin(2*PI*(200*t+10*t*t))':s=48000:d=120", voice]);
process.env.FAKE_WAV = voice;
const base = live || 'http://localhost:7898';
let srv;
if (!live) srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'inherit', env: { ...process.env, PORT: 7898, SNAP: '' } });
process.on('exit', () => srv && srv.kill());
const HZ = 'const hz=(x,r)=>{let n=0;const a=Math.floor(x.length*.3),b=Math.floor(x.length*.7);for(let i=a+1;i<b;i++)if(x[i-1]<0&&x[i]>=0)n++;return Math.round(n/((b-a)/r))};';
open(out, async ({ page, ok, wait, errors }) => {
  await wait(1200);
  const P = [await page('سلمى', 1440, 900), await page('كريم', 900, 700), await page('هبة', 900, 700)];
  const [a] = P;
  await a.go(base);
  await a.ev("if($('#dlg').open)close();homeMode='dub';document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()");
  await a.until('S'); const code = await a.ev('return S.code');
  await Promise.all(P.slice(1).map(async (p) => { await p.go(`${base}/s/${code}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`); await p.until('S'); }));
  await a.ev("say('mode',{mode:'dub'})"); await a.until("S.mode==='dub'"); await wait(200);
  await a.ev("say('start')"); await a.until("S.phase==='vote'"); for (const p of P) await p.ev("say('vote',{id:'fatty'})");
  ok('بدأ التسجيل', await a.until("S.phase==='act'&&Recorder.on", 8000));
  const rec = async () => {
    await a.ev("window.old=Dub.screen.run;$('[data-act=dubrec]').click()"); await a.until("Dub.state==='rec'", 6000);
    ok('يسمع نفسه', await a.until("Dub.state==='mine'&&Dub.screen.run&&Dub.screen.run.takes[0]&&Dub.screen.run.takes[0].buf", 14000));
    return a.ev(`${HZ}return hz(Dub.screen.run.takes[0].buf.getChannelData(0),32000)`);
  };
  const kept = () => a.ev(`${HZ}const n=S.me.lines[0];const x=new Int16Array(await (await fetch('/v/'+S.code+'/'+S.me.takes[n])).arrayBuffer());return hz(x,32000)`);
  const same = async (hz) => { let k; for (let i = 0; i < 20; i++) { k = await kept().catch(() => 0); if (Math.abs(k - hz) < 6) return [true, k]; await wait(500); } return [false, k]; };
  const h1 = await rec(); let r = await same(h1); ok('الأول وصل', r[0], `${h1} / ${r[1]}`);
  await a.gc(); await wait(300); await a.gc();
  const h2 = await rec(); r = await same(h2); ok('الثاني حل محله', h2 > h1 + 20 && r[0], `${h2} / ${r[1]}`);
  await a.ev("window.realFetch=fetch;let k=0;window.fetch=(u,o)=>o&&o.method==='POST'?new Promise(f=>setTimeout(f,[9000,200][k++]||300)).then(()=>realFetch(u,o)):realFetch(u,o)");
  const h3 = await rec(); const h4 = await rec(); await wait(8000); r = await same(h4);
  ok('مع رفع بطيء: يبقى الأخير', h4 > h3 && r[0], `${h3} ثم ${h4} / السيرفر ${r[1]}`);
  await a.ev("document.querySelector('[data-act=dubmine]').click()"); await a.until("Dub.state==='mine'&&Dub.screen.run");
  ok('«اسمع صوتك» يشغّل الأخير', Math.abs(await a.ev(`${HZ}return hz(Dub.screen.run.takes[0].buf.getChannelData(0),32000)`) - h4) < 6);
  await a.ev("say('fin',{on:true})"); await a.until('S.me.fin'); await a.ev("document.querySelector('[data-act=dubfin]').click()"); await a.until('!S.me.fin&&$("[data-act=dubrec]")');
  const h5 = await rec(); r = await same(h5); ok('بعد «عدّل تسجيلي»', h5 > h4 && r[0], `${h5} / ${r[1]}`);
  // المايك انقطع بين تسجيلين
  await a.ev("Recorder.on.stream.getTracks()[0].stop()"); const h6 = await rec(); ok('بعد انقطاع المايك: يفتح وحده ويسجل', h6 > 150 && h6 !== h5, h6);
  // «خلّصت» مباشرة بعد التسجيل ورفع بطيء
  await a.ev("window.fetch=(u,o)=>o&&o.method==='POST'?new Promise(f=>setTimeout(f,2500)).then(()=>realFetch(u,o)):realFetch(u,o)");
  const h7 = await rec(); await a.ev("acts.dubfin({on:'1'})"); await a.until('S.me.fin'); const k7 = await kept(); ok('«خلّصت» تنتظر الرفع', Math.abs(k7 - h7) < 6, `${h7} / ${k7}`);
  ok('لا أخطاء', !errors.length, errors.slice(0, 3).join(' | '));
});
