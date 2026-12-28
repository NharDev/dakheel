'use strict';
/** الانقطاع والرجوع: اللاعب الرابع يغيب ويعود في كل مرحلة ويبقى معنا.  node tools/e2e-return.js <مجلد> [رابط] */
const path = require('path');
const { spawn } = require('child_process');
const { open } = require('./browser');
const [out = require('os').tmpdir(), live = ''] = process.argv.slice(2);
const base = live || 'http://localhost:7897';
let srv;
if (!live) srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'inherit', env: { ...process.env, PORT: 7897, SNAP: '' } });
process.on('exit', () => srv && srv.kill());
open(out, async ({ page, ok, wait, errors }) => {
  await wait(1000);
  const P = []; for (const n of ['سلمى', 'كريم', 'هبة', 'رامي']) P.push(await page(n, n === 'رامي' ? 390 : 1100, 800));
  const [a, , , d] = P;
  await a.go(base);
  await a.ev("if($('#dlg').open)close();homeMode='dub';document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()");
  await a.until('S'); const code = await a.ev('return S.code');
  const enter = async (p) => { await p.go(`${base}/s/${code}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('[data-form=join]').requestSubmit()`); return p.until('S'); };
  await Promise.all(P.slice(1).map(enter));
  const cut = () => d.ev('ws.onclose=null;ws.close()');
  const seen = (n) => a.until(`S.players.filter(p=>p.on&&p.in).length===${n}`);
  await a.ev("say('mode',{mode:'dub'})"); await a.until("S.mode==='dub'&&S.players.length===4");
  await cut(); await a.until('S.players.some(p=>!p.on)'); await a.ev("say('start')"); await a.until("S.phase==='vote'");
  ok('بدأت بثلاثة وهو غائب', await seen(3));
  await d.ev('rejoin()'); ok('رجع: صار معنا في نفس الجولة', await seen(4));
  ok('العدد الظاهر 4', await a.until("$('#play').textContent.includes('أنتم 4 الآن')&&document.querySelectorAll('.clip .fit').length>0")); await a.shot('r1-pick');
  ok('سبعة مشاهد لأربعة على الأقل', await a.ev("return [...document.querySelectorAll('.clip')].filter(x=>x.querySelector('.fit')).length") >= 7);
  // أغلق النافذة ودخل من الرابط باسمه، واتصاله القديم ما زال يبدو حيًا
  await d.ev("store.del('session',sessionStorage)"); ok('دخل من الرابط: نفس المقعد', await enter(d) && await a.until('S.players.length===4&&S.players.every(p=>p.on)'), await a.ev('return S.players.map(p=>p.name).join()'));
  for (const p of P) await p.ev("say('vote',{id:'cockpit'})");
  ok('أربعة ومشهد بأربع شخصيات: يبدأ بلا سؤال', await a.until("S.phase==='act'"));
  const roles = () => a.ev('return Object.values(S.round.teams[0].roles).map(x=>x.length)');
  ok('لكل لاعب شخصية واحدة', (await roles()).join() === '1,1,1,1', (await roles()).join());
  const lines = await d.ev('return S.me.lines.join()');
  await cut(); await wait(500); await d.ev('rejoin()');
  ok('انقطع وهو يسجل: رجع لنفس دوره', await a.until('S.players.every(p=>p.on)') && await d.ev(`return S.me.lines.join()==='${lines}'`));
  // مشهد ثانٍ: يغيب وقت التوزيع، ويرجع وهم يسجلون
  await a.ev("say('lobby')"); await a.until("S.phase==='lobby'"); await a.ev("say('opts',{ask:false})"); await cut(); await wait(300);
  await a.ev("say('start')"); await a.until("S.phase==='vote'"); for (const p of P.slice(0, 3)) await p.ev("say('vote',{id:'smoke'})");
  ok('ثلاثة ومشهد بخمس: شخصية واحدة لكل لاعب', await a.until("S.phase==='act'") && (await roles()).join() === '1,1,1');
  await d.ev('rejoin()'); ok('رجع وهم يسجلون: أخذ دورًا وظهر المسجّل', await d.until("S.me.lines&&S.me.lines.length&&$('[data-act=dubrec]')")); await wait(400); await d.shot('r2-late');
  await d.ev("$('[data-act=dubrec]').click()"); ok('وسجّل', await d.until('Object.keys(S.me.takes).length>0', 15000));
  ok('لا أخطاء', !errors.length, errors.slice(0, 3).join(' | '));
});
