'use strict';
/** الدوبلاج بثلاثة متصفحات ومايك وهمي: اختيار، وتسجيل، وعرض بأصوات اللاعبين، وتصويت.  node tools/e2e-dub.js <مجلد اللقطات> [رابط منشور] */
const path = require('path');
const { spawn } = require('child_process');
const { open } = require('./browser');
const [out = require('os').tmpdir(), live = ''] = process.argv.slice(2);
const PORT = 7896;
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
  // نغمة المايك الوهمي يحذفها عازل الضجيج لأنها ليست كلامًا
  for (const p of P) await p.ev("Prefs.sound.noise='off';Prefs.sound.agc=false");
  const both = (n) => Promise.all([a.shot(n), c.shot(`${n}-phone`)]);
  const flat = async (n) => { for (const p of [a, c]) ok(`لا تمرير جانبي ${n} ${p.name}`, await p.ev('return document.documentElement.scrollWidth<=innerWidth&&$("#court").scrollWidth<=$("#court").clientWidth')); };
  await both('d0-lobby');
  await a.ev("document.querySelector('#bar [data-act=start]').click()");
  ok('الاختيار', await a.until("S.phase==='vote'&&document.querySelectorAll('.clip').length>=15"));
  ok('كل الصور المصغرة تفتح', await a.until("(document.querySelectorAll('.clip img').forEach(i=>i.loading='eager'),[...document.querySelectorAll('.clip img')].every(i=>i.naturalWidth))"));
  await b.ev("say('vote',{id:'popeye-who'})"); await wait(300); await both('d1-pick'); await flat('الاختيار');
  // المعاينة: صورة تتحرك وصوت
  await a.ev("openDialog('clip',{id:'fired'})");
  ok('المعاينة تعمل بالصوت', await a.until("$('#dlg video').currentTime>1.2&&Studio.live()")); await a.shot('d2-preview');
  await a.ev('close()'); await wait(200); ok('إغلاقها يوقفها', await a.ev("return $('#dlg video').paused"));
  await a.ev("document.querySelector('[data-id=popeye-who].pickclip').click()"); await c.ev("say('vote',{id:'popeye-who'})");
  ok('التسجيل بدأ بالمقطع الفائز', await a.until("S.phase==='act'&&S.round.clip==='popeye-who'"));
  ok('صمت تام: لا كلام ولا محادثة', (await Promise.all(P.map((p) => p.ev("return !S.me.speak&&!S.me.chat&&!S.me.to.length")))).every(Boolean));
  ok('الأصلي يُسمع وحده عند الوصول', await a.until("Dub.state==='listen'&&!$('#dub video').paused", 6000)); await wait(350); await both('d3-act'); await flat('التسجيل');
  // قياس: هل يظهر المايك في التسجيل؟ كل لاعب يسجل كل جمله بالأزرار
  const rec = async (p, i) => {
    const lines = await p.ev('return S.me.lines');
    for (let k = 0; k < lines.length; k++) {
      const n = lines[k];
      await p.ev(`document.querySelector('.dots [data-i="${k}"]').click()`); await wait(150);
      await p.ev("$('[data-act=dubrec]').click()");
      if (k === 0) { await p.until("Dub.state==='count'&&$('.count')", 5000); if (i !== 1) await p.shot(`d4-count${i}`); await p.until("Dub.state==='rec'&&$('.fill.go')", 9000); await wait(250); if (i !== 1) await p.shot(`d5-rec${i}`); }
      ok(`${p.name} سجل الجملة ${n}`, await p.until(`S.me.takes[${n}]`, 14000));
      if (k === 0) { ok(`${p.name} يسمع نفسه`, await p.until("Dub.state==='mine'", 4000)); if (i !== 1) await p.shot(`d6-mine${i}`); }
    }
  };
  await Promise.all(P.map(rec));
  // إعادة فتح الصفحة لا تضيّع التسجيلات
  const had = await b.ev('return Object.keys(S.me.takes).length'); await b.ev('location.reload()'); await wait(1500);
  ok('بعد إعادة الفتح: التسجيلات باقية', await b.until(`typeof S!=='undefined'&&S&&Object.keys(S.me.takes||{}).length===${had}&&Dub.count()===${had}`)); 
  await a.ev("document.querySelector('[data-act=dubfin].solid').click()"); ok('خلّصت', await a.until('S.me.fin')); await wait(200); await a.shot('d7-wait');
  // نلتقط ما يخرج من السماعة أثناء العرض
  const tap = "Studio.wake();window.an=new AnalyserNode(Studio.ctx,{fftSize:2048});Studio.vol.connect(an);window.log=[];setInterval(()=>{const r=Dub.screen.run;if(!r||!r.clock)return;const d=new Float32Array(2048);an.getFloatTimeDomainData(d);log.push([r.clock(),Math.max(...d.map(Math.abs)),$('#dub video').currentTime])},50)";
  await Promise.all([a, c].map((p) => p.ev(tap)));
  await b.ev("say('fin',{on:true})"); await c.ev("say('fin',{on:true})");
  ok('العرض بدأ عند الكل', (await Promise.all(P.map((p) => p.until("S.phase==='read'")))).every(Boolean)); await wait(800); await both('d8-lead');
  await a.until('Dub.screen.run&&Dub.screen.run.clock()>2'); await both('d9-watch'); await flat('العرض');
  const at = await Promise.all([a, c].map((p) => p.ev('return [Dub.screen.run.clock(),$("#dub video").currentTime,Date.now()]')));
  ok('الكل في نفس اللحظة', Math.abs((at[0][0] - at[0][2] / 1000) - (at[1][0] - at[1][2] / 1000)) < 0.25, JSON.stringify(at.map((x) => x.slice(0, 2))));
  ok('الصورة مع الساعة', at.every((x) => Math.abs(x[0] - x[1]) < 0.35));
  await a.until('Dub.screen.run&&Dub.screen.run.clock()>14.5', 20000); await both('d10-watch');
  ok('التصويت بعد العرض', await a.until("S.phase==='vote'&&S.round.stage==='best'", 30000));
  for (const p of [a, c]) {
    const m = await p.ev("const L=CATALOG.CLIPS.find(c=>c.id==='popeye-who').lines;return L.map(l=>+Math.max(0,...log.filter(x=>x[0]>l.s&&x[0]<l.e+.3).map(x=>x[1])).toFixed(2))");
    ok(`${p.name} سمع كل الجمل المدبلجة`, m.every((x) => x > 0.05), JSON.stringify(m));
    const drift = await p.ev('return Math.max(...log.filter(x=>x[0]>1&&x[0]<21).map(x=>Math.abs(x[0]-x[2])))'); ok(`${p.name} الصورة لا تتأخر`, drift < 0.6, drift.toFixed(2));
  }
  await wait(300); await both('d11-best');
  await a.ev("document.querySelector('[data-act=dubagain]').click()"); ok('إعادة المشهد', await a.until("$('#dub video').currentTime>1&&!$('#dub video').paused", 6000));
  await a.ev("document.querySelector('#play .card:not([disabled])').click()"); const pick = await a.ev('return S.players.find(p=>p.name==="كريم").id'); await wait(200);
  await a.ev(`say('vote',{id:'${pick}'})`); await c.ev(`say('vote',{id:'${pick}'})`); await b.ev("say('vote',{id:S.players[0].id})");
  ok('النتيجة', await a.until("S.phase==='result'")); await wait(900); await a.shot('d12-star'); await wait(3600); await both('d13-result'); await flat('النتيجة');
  ok('كريم أخذ نقطتين', await a.ev("return S.players.find(p=>p.name==='كريم').score===2"));
  await a.ev("say('skip')"); ok('النهاية', await a.until("S.phase==='end'")); ok('المايك أُغلق بعد التسجيل', await b.ev('return !Voice.on&&!Voice.testing'));
  ok('لا أخطاء في المتصفحات', !errors.length, errors.slice(0, 3).join(' | '));
});
