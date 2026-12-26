'use strict';
/** القصص وتلفون خربان ومين كتبها وكمّلها والقنبلة ولوحة P، بأربعة متصفحات:  node tools/e2e-more.js <مجلد اللقطات> [رابط منشور]
 *  على الموقع المنشور تُفحص الألعاب وحدها، لأن مفتاح الأدمن لا يُستعمل هنا. */
const path = require('path');
const crypto = require('crypto');
const { spawn } = require('child_process');
const { open } = require('./browser');
const [out = require('os').tmpdir(), live = ''] = process.argv.slice(2);
const base = live || 'http://localhost:7895';
const KEY = crypto.randomBytes(18).toString('hex'); // مفتاح لهذا الاختبار وحده
let srv;
if (!live) srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'inherit', env: { ...process.env, PORT: 7895, SNAP: '', ADMIN_HASH: crypto.createHash('sha256').update(KEY).digest('hex') } });
process.on('exit', () => srv && srv.kill());

open(out, async ({ page, ok, wait, errors }) => {
  await wait(1200);
  const P = [await page('سلمى', 1440, 900), await page('كريم', 1440, 900), await page('هبة', 390, 844), await page('رنا', 1440, 900)];
  const [a, b, c] = P;
  await a.go(live ? base : `${base}/#admin=${KEY}`);
  await a.ev("if($('#dlg').open)close()"); await a.shot('m0-home');
  await a.ev("document.querySelector('.m-story').click();document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()");
  ok('فتح الروم', await a.until('S'));
  const code = await a.ev('return S.code');
  await Promise.all(P.slice(1).map(async (p) => { await p.go(`${base}/s/${code}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`); ok(`دخول ${p.name}`, await p.until('S')); }));
  const phase = (x, ms) => a.until(`S.phase==='${x}'`, ms);
  const each = (f) => Promise.all(P.map((p, i) => p.ev(f(i))));
  const noScroll = async (n) => ok(`لا تمرير جانبي: ${n}`, await c.ev('return document.documentElement.scrollWidth<=innerWidth&&document.querySelector("#court").scrollWidth<=document.querySelector("#court").clientWidth'));
  const mode = async (m) => { if (!await a.ev("return S.phase==='lobby'")) { await a.ev("say('lobby')"); await phase('lobby'); } await a.ev(`say('mode',{mode:'${m}'})`); await a.until(`S.mode==='${m}'`); await wait(200); await a.shot(`m-lobby-${m}`); await a.ev("document.querySelector('#bar [data-act=start]').click()"); };
  const shots = (n) => Promise.all([a.shot(n), c.shot(`${n}-phone`)]);

  // القصص
  await a.until("S.mode==='story'"); await a.shot('m1-lobby'); await c.shot('m1-lobby-phone');
  await a.ev("document.querySelector('#bar [data-act=start]').click()"); ok('القصص بدأت', await phase('write'));
  await wait(300); await shots('m1-write');
  const T = ['دخلت بطة على البنك وطلبت قرض.', 'المدير وافق بس بشرط: يكون الضامن بطريق.', 'وفجأة انقطعت الكهربا وصار الكل يغني.', 'وعاشوا بسعادة، ما عدا البطريق.'];
  if (!live) {
    // لوحة P وسط الصمت
    const press = "document.body.dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP',bubbles:true}))";
    await b.ev(press); ok('P لا يعمل عند غير الأدمن', await b.ev("return !$('#dlg').open"));
    await a.ev("document.querySelector('#ans').dispatchEvent(new KeyboardEvent('keydown',{code:'KeyP',bubbles:true}))"); ok('P لا يفتح وأنت تكتب', await a.ev("return !$('#dlg').open"));
    ok('الشات مقفل قبل الصلاحية', await a.ev("return $('#chattext').disabled"));
    await a.ev(press); ok('P يفتح اللوحة', await a.until("$('#cplist .cprow')")); await wait(200); await a.shot('m2-panel');
    await a.ev("document.querySelector('[data-free=chat]').click()"); ok('صلاحية الكتابة', await a.until("!$('#chattext').disabled"));
    await a.ev("say('chat',{text:'أنا أكتب وقت الصمت'})"); ok('وصلت للكل', await c.until("document.querySelector('.msg p')?.textContent.includes('وقت الصمت')"));
    await a.until("$('[data-free=talk]')&&$('[data-free=chat]').checked"); await a.ev("document.querySelector('[data-free=talk]').click()"); ok('صلاحية الكلام مع بقاء الكتابة', await a.until("S.me.speak&&S.me.voice==='free'&&S.me.chat==='all'"));
    ok('غيره ما زال مكتومًا', await b.ev("return !S.me.speak&&!S.me.chat"));
    await a.ev(`document.querySelectorAll('.cprow [data-act=cpedit].row')[1].click()`); await a.until("$('#stname')"); await wait(200); await a.shot('m2-edit');
    await a.ev("$('#stname').value='بطاطا';$('[data-form=admedit]').requestSubmit()"); ok('تغيير الاسم وصل للكل', await c.until("S.players.some(p=>p.name==='بطاطا')"));
    ok('يرجع إلى لوحة الروم', await a.ev("return $('#dlg').dataset.kind==='cp'")); await a.ev(press); ok('P يغلقها', await a.ev("return !$('#dlg').open"));
    await a.shot('m2-after');
  }
  for (let s = 0; s < 4; s++) {
    await a.until(`S.round.step===${s + 1}`);
    if (s === 1) await shots('m1-next');
    // كريم لا يضغط إرسال: مسودته تُرسل وحدها، ولا تنتقل إلى القصة التالية
    if (s === 2) { ok('الخانة فارغة في كل خطوة', (await each(() => "return $('#ans').value")).every((x) => x === '')); }
    await each((i) => `$('#ans').value='${T[s]}';${s === 1 && i === 1 ? '' : "$('[data-form=answer]').requestSubmit()"}`);
    if (s === 1) ok('المسودة تُرسل وحدها في 20 ثانية', await a.until('S.round.step===3', 22000));
  }
  ok('القراءة', await phase('read')); await wait(500); await shots('m1-read1');
  await a.until('S.round.book.parts.length===3', 20000); await wait(500); await shots('m1-read3');
  while (await a.ev("return S.phase==='read'")) { await a.ev("say('skip')"); await wait(180); }
  ok('كل القصص كاملة', await a.ev('return S.round.books.length===4&&S.round.books.every(b=>b.parts.length===4)'));
  await wait(200); await shots('m1-vote'); await noScroll('القصص');
  await each(() => "document.querySelector('.book:not(:disabled)').click()"); ok('نتيجة القصص', await phase('result')); await wait(300); await shots('m1-result');

  // تلفون خربان
  await mode('phone'); await phase('write'); await each((i) => `$('#ans').value='${['قطة بتسوق باص', 'جمل على مرجيحة', 'بطيخة لابسة نظارة', 'سمكة بتمشي كلبها'][i]}';$('[data-form=answer]').requestSubmit()`);
  ok('الكل يرسم', (await Promise.all(P.map((p) => p.until("S.me.task==='draw'&&!$('#easel').hidden")))).every(Boolean)); await wait(300);
  const drawing = `const c=document.querySelector('#easel canvas');c.scrollIntoView({block:'center'});const r=c.getBoundingClientRect();c.setPointerCapture=()=>{};const f=(t,x,y)=>c.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerId:1,clientX:r.left+x*r.width,clientY:r.top+y*r.height,button:0}));f('pointerdown',.7,.5);for(let i=0;i<50;i++){f('pointermove',.5+.2*Math.cos(i/7.9),.5+.3*Math.sin(i/7.9));await new Promise(r=>setTimeout(r,6))}f('pointerup',.7,.5);`;
  await each(() => drawing); await wait(200); await shots('m3-draw');
  await b.ev('location.reload()'); await wait(2500); await b.until("S&&!$('#easel').hidden"); await wait(500);
  const dark = "const d=document.querySelector('#easel canvas').getContext('2d').getImageData(0,0,1000,680).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]<120)n++;return n";
  ok('الرسمة بقيت بعد إعادة فتح الصفحة', await b.ev(dark) > 2000);
  await each(() => "document.querySelector('[data-act=sentdraw]').click()");
  ok('وصف الرسمة', await a.until("S.me.task==='text'&&document.querySelector('.prev .sketch')?.naturalWidth")); await wait(200); await shots('m3-describe');
  await each(() => "$('#ans').value='بيضة زعلانة';$('[data-form=answer]').requestSubmit()"); await a.until("S.me.task==='draw'"); await wait(200);
  await each(() => drawing); await wait(200); await each(() => "document.querySelector('[data-act=sentdraw]').click()");
  await phase('read'); for (let i = 0; i < 3; i++) { await a.ev("say('skip')"); await wait(250); } await wait(500); await shots('m3-read');
  while (await a.ev("return S.phase==='read'")) { await a.ev("say('skip')"); await wait(180); }
  await wait(500); await shots('m3-vote'); ok('الرسومات تفتح', await a.ev("return [...document.querySelectorAll('.sketch')].length===8&&[...document.querySelectorAll('.sketch')].every(i=>i.naturalWidth)"));
  await each(() => "document.querySelector('.book:not(:disabled)').click()"); await phase('result'); await wait(400); await shots('m3-result'); await noScroll('تلفون خربان');

  // مين كتبها
  await mode('whose'); await phase('write'); await shots('m4-write');
  await each((i) => `$('#ans').value='${['بنام وأنا لابس كندرة', 'أكلت معجون أسنان', 'بخاف من الفراشات', 'بحكي مع الثلاجة'][i]}';$('[data-form=answer]').requestSubmit()`);
  await phase('vote'); await wait(300); await shots('m4-vote'); await each(() => "document.querySelector('.tile:not(:disabled)').click()"); await phase('read'); await wait(300); await shots('m4-reveal');
  for (let i = 1; i < 4; i++) { await a.ev("say('skip')"); await phase('vote'); await each(() => "document.querySelector('.tile:not(:disabled)').click()"); await phase('read'); }
  await a.ev("say('skip')"); ok('نتيجة مين كتبها', await phase('result')); await wait(300); await shots('m4-result');

  // كمّلها
  await mode('cards'); await phase('write'); await wait(200); const J = P[(await each(() => 'return S.me.id')).indexOf(await a.ev('return S.round.judge'))]; const pl = P.filter((p) => p !== J);
  await pl[0].shot('m5-hand'); await c.shot('m5-hand-phone'); await Promise.all(pl.map((p) => p.ev("document.querySelectorAll('.hand button')[2].click()"))); await phase('vote'); await wait(200); await J.shot('m5-judge'); await c.shot('m5-judge-phone');
  await J.ev("document.querySelector('.card').click()"); ok('كمّلها', await phase('result')); await wait(4300); await shots('m5-result');

  // القنبلة
  await mode('bomb'); await phase('act'); const ids = await each(() => 'return S.me.id'); let n = 0;
  for (; n < 7; n++) { const p = P[ids.indexOf(await a.ev('return S.round.star'))]; await p.until('S.round.star===S.me.id&&$("#guess")'); if (n === 5) { await p.shot('m6-mine'); await shots('m6-bomb'); } await p.ev(`$('#guess').value='كلمة${'ابتثجحخ'[n]}';$('[data-form=guess]').requestSubmit()`); await a.until(`S.round.count===${n + 1}`); }
  ok('القنبلة تنتقل', n === 7); ok('انفجرت وحدها', await phase('result', 50000)); await wait(2000); await a.shot('m6-boom'); await wait(2500); await shots('m6-result'); await noScroll('القنبلة');
  await a.ev("openDialog('rules')"); await wait(200); await a.shot('m7-rules');
  ok('بلا أخطاء في المتصفحات', !errors.length, errors.join('\n').slice(0, 900));
});
