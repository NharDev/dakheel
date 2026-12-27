'use strict';
/**
 * تحديث حقيقي وسط اللعب: نسخة قديمة تعمل، ثم تبدأ نسخة جديدة بواجهة مختلفة خلف نفس الرابط كما يفعل Render.
 *   node tools/e2e-update.js <مجلد اللقطات>
 */
const fs = require('fs');
const net = require('net');
const os = require('os');
const path = require('path');
const { spawn } = require('child_process');
const { open } = require('./browser');
const [out = os.tmpdir()] = process.argv.slice(2);
const root = path.join(__dirname, '..');
const FRONT = 7890;
const base = `http://localhost:${FRONT}`;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// رابط واحد ثابت، والنسخة خلفه تتبدل. الاتصالات المفتوحة تبقى مع القديمة.
let target = 7891;
const idle = new Set();
net.createServer((c) => {
  const up = net.connect(target, '127.0.0.1');
  c.once('data', (d) => { if (/upgrade: websocket/i.test(d.toString('latin1'))) idle.delete(c); });
  idle.add(c);
  c.pipe(up).pipe(c);
  for (const [x, y] of [[c, up], [up, c]]) { x.on('error', () => y.destroy()); x.on('close', () => { idle.delete(c); y.destroy(); }); }
}).listen(FRONT);

const next = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-new-'));
for (const f of ['server.js', 'package.json', 'src', 'public']) fs.cpSync(path.join(root, f), path.join(next, f), { recursive: true });
fs.symlinkSync(path.join(root, 'node_modules'), path.join(next, 'node_modules'), 'junction');
fs.appendFileSync(path.join(next, 'public/css/game.css'), '\n#newbuild{color:red}\n');
const run = (cwd, port) => spawn(process.execPath, ['server.js'], { cwd, stdio: 'inherit', env: { ...process.env, PORT: port, RENDER_EXTERNAL_URL: base, HANDOFF_KEY: 'local-test-only' } });
const procs = [run(root, 7891)];
process.on('exit', () => { for (const p of procs) p.kill(); });

open(out, async ({ page, ok, wait, errors }) => {
  await sleep(1200);
  const P = [await page('سلمى', 1440, 900), await page('كريم', 1440, 900), await page('هبة', 390, 844), await page('رنا', 1440, 900)];
  const [a, b, c, d] = P;
  await a.go(base);
  await a.ev("homeMode='quip';document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()");
  await a.until('S');
  const code = await a.ev('return S.code');
  await Promise.all(P.slice(1).map(async (p) => { await p.go(`${base}/s/${code}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`); await p.until('S'); }));
  const all = (js) => Promise.all(P.map((p) => p.ev(js)));
  const hook = "window.H={};setInterval(()=>S&&S.players.forEach(p=>{if(p.id!==S.me.id&&Voice.speaking(p.num,p.id))H[p.id]=Date.now()}),80)";
  await all(`Prefs.set('sound','noise','off');Prefs.set('sound','echo',false);Prefs.set('sound','agc',false);${hook}`);
  for (const p of [a, b, c]) await p.ev('await toggleMic()'); // رنا مايكها مغلق ويجب أن يبقى مغلقًا
  await a.ev("document.querySelector('#bar [data-act=start]').click()");
  ok('بدأت اللعبة على النسخة القديمة', (await Promise.all(P.map((p) => p.until("S.phase==='write'")))).every(Boolean));
  await b.ev("say('answer',{round:S.round.id,text:'جواب كريم'})");
  await a.ev("document.querySelector('#ans').value='مسودة لم تُرسل'"); await a.ev("document.querySelector('#chattext').value='نص بالمحادثة'");
  await c.ev("acts.tab({tab:'people'})");
  await wait(400);
  const ids = await all('return S.me.id');
  const was = await a.ev('return {round:S.round.id,prompt:S.round.prompt,build:CATALOG.BUILD,no:S.no}');

  procs.push(run(next, 7892));
  await sleep(2500);
  const left = await a.ev('return S.endsAt-Date.now()-skew');
  const t0 = Date.now();
  target = 7892; for (const x of idle) x.destroy(); // Render يحوّل الرابط
  for (let i = 0; i < 200; i++) { const v = await a.ev("return document.body.classList.contains('updating')||CATALOG.BUILD!=='"+was.build+"'").catch(() => false); if (v) break; await sleep(60); }
  await a.shot('u1-updating').catch(() => {}); // الصفحة قد تكون تعيد فتح نفسها الآن
  const t1 = Date.now();
  ok('كل الصفحات تحدّثت وحدها', (await Promise.all(P.map(async (p) => { for (let i = 0; i < 100; i++) { const v = await p.ev(`return typeof CATALOG!=='undefined'&&CATALOG.BUILD!=='${was.build}'&&typeof S!=='undefined'&&!!S`).catch(() => false); if (v) return true; await wait(150); } return false; }))).every(Boolean), `${((Date.now() - t1) / 1000).toFixed(1)}ث`);
  ok('الوقت رجع يمشي بعد عودة الكل', await a.until('!S.pause', 9000), `${((Date.now() - t1) / 1000).toFixed(1)}ث`);
  await a.shot('u2-back'); await c.shot('u2-back-phone');
  const now = await a.ev("return {round:S.round.id,prompt:S.round.prompt,no:S.no,phase:S.phase,on:S.players.every(p=>p.on),n:S.players.length,left:S.endsAt-Date.now()-skew,draft:document.querySelector('#ans').value,chat:document.querySelector('#chattext').value,host:S.me.host}");
  ok('نفس الجولة والسؤال والمرحلة', now.round === was.round && now.prompt === was.prompt && now.no === was.no && now.phase === 'write');
  ok('لم يُطرد أحد ونفس المقاعد', now.on && now.n === 4 && now.host && (await all('return S.me.id')).join() === ids.join());
  ok('الوقت لم يضع أثناء التحديث', now.left > left - (t1 - t0) - 1500, `قبل ${Math.round(left / 1000)} بعد ${Math.round(now.left / 1000)}`);
  ok('المسودات باقية', now.draft === 'مسودة لم تُرسل' && now.chat === 'نص بالمحادثة', JSON.stringify([now.draft, now.chat]));
  ok('جواب كريم باقٍ', await b.ev("return S.me.answer==='جواب كريم'"));
  ok('نفس التبويب عند هبة', await c.ev("return tab==='people'"));
  ok('المايك رجع لمن كان مفتوحًا فقط', await a.until('Voice.on', 8000) && await b.until('Voice.on', 8000) && await c.until('Voice.on', 8000) && !(await d.ev('return Voice.on')));
  await all(hook);
  await Promise.all(P.map((p, i) => i === 1 ? null : p.ev(`say('answer',{round:S.round.id,text:'جواب ${i}'})`)));
  ok('اللعبة تكمل بعد التحديث', await a.until("S.phase==='vote'"));
  ok('الصوت رجع بين الكل', (await Promise.all(P.map((p) => p.until("S.players.filter(x=>x.id!==S.me.id&&x.mic).length>=2&&S.players.filter(x=>x.id!==S.me.id&&x.mic).every(x=>Date.now()-(H[x.id]||0)<2500)", 15000)))).every(Boolean), JSON.stringify(await d.ev('return [Voice.locked(),Voice.stats().gets]')));
  ok('لا زر تحديث معلّق ولا دوران', await a.ev("return document.querySelector('#update').hidden") && await a.ev('return wsReady()'));
  ok('بلا أخطاء في المتصفحات', !errors.length, errors.join('\n').slice(0, 600));
  // شاشة الرجوع: لا صفحة فارغة، والخروج منها يعمل
  await c.ev("arrive('الموقع يتحدّث الآن','تدخل الروم خلال ثوانٍ.')"); await wait(300);
  await c.shot('u3-arriving');
  await c.ev("document.querySelector('[data-act=giveup]').click()");
  ok('زر الخروج يرجع إلى الصفحة الأولى', await c.until("!S&&!arriving&&!!document.querySelector('#home form')"));
  await c.ev("document.querySelector('[data-act=resume]').click()");
  ok('ويقدر يرجع إلى مقعده', await c.until('S&&S.players.length===4'));
});
