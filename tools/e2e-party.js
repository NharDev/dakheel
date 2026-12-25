'use strict';
/** أربعة متصفحات تلعب الألعاب الخفيفة الأربع وراء بعض بنفس الروم:  node tools/e2e-party.js <مجلد اللقطات> [http://localhost:7880] */
const { open } = require('./browser');
const [out = require('os').tmpdir(), base = 'http://localhost:7880'] = process.argv.slice(2);

open(out, async ({ page, ok, wait, errors }) => {
  const P = [await page('سلمى', 1440, 900), await page('كريم', 1440, 900), await page('هبة', 390, 844), await page('رنا', 1440, 900)];
  const [a, b, c] = P;
  await a.go(base); await wait(400); await a.shot('p0-home');
  await a.ev("document.querySelector('[data-m=quip]').click();document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()");
  ok('فتح الروم', await a.until('S'));
  const code = await a.ev('return S.code');
  await c.go(base); await c.shot('p0-home-phone');
  await Promise.all(P.slice(1).map(async (p) => { await p.go(`${base}/s/${code}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`); ok(`دخول ${p.name}`, await p.until('S')); }));
  const ids = await Promise.all(P.map((p) => p.ev('return S.me.id')));
  const phase = (x, ms) => a.until(`S.phase==='${x}'`, ms);
  const all = (js) => Promise.all(P.map((p) => p.ev(js)));
  await all("Prefs.sound.noise='off';Prefs.sound.echo=false;Prefs.sound.agc=false;window.H={};setInterval(()=>S&&S.players.forEach(p=>{if(p.id!==S.me.id&&Voice.speaking(p.num,p.id))H[p.id]=Date.now()}),80);await toggleMic()");
  ok('الصوت اتصل', (await Promise.all(P.map((p) => p.until('Voice.stats().gets.length===3&&Voice.stats().gets.every(x=>x[0]==="connected")', 25000)))).every(Boolean));
  await wait(300); await a.shot('p1-lobby'); await c.shot('p1-lobby-phone');

  // أضحك جواب
  await a.ev("document.querySelector('#bar [data-act=start]').click()");
  ok('أضحك جواب: الكتابة', await phase('write'));
  await a.shot('p2-quip-write');
  for (let r = 0; r < 5; r++) {
    await phase('write');
    await Promise.all(P.map((p, i) => p.ev(`document.querySelector('#ans').value='${['قال إنه رايح يجيب خبز ورجع بعد سنتين', 'والله مو أنا', 'نسيت السؤال', 'البسّ أكل الواجب'][i]}';document.querySelector('[data-form=answer]').requestSubmit()`)));
    if (!await phase('vote')) ok('تصويت', false);
    if (!r) { ok('بلا أسماء', await a.ev('return S.round.answers.every(x=>!x.id)')); await a.shot('p3-quip-vote'); await c.shot('p3-quip-vote-phone'); }
    await Promise.all(P.map((p, i) => p.ev(`[...document.querySelectorAll('.quip:not(:disabled)')].find(x=>x.textContent.includes('${i ? 'خبز' : 'البسّ'}')).click()`)));
    if (!await phase('result')) ok('نتيجة', false);
    if (!r) { await wait(2600); await a.shot('p4-quip-reveal'); await wait(1600); await a.shot('p4-quip-result'); }
    await a.ev("document.querySelector('.q [data-act=skip]').click()");
  }
  ok('أضحك جواب: النهاية', await phase('end'));
  await wait(300); ok('المشهد القديم لا يغطي النهاية', await a.ev("return document.querySelector('#splash').hidden"));
  await b.ev("document.querySelector('.nextup [data-m=who]').click()");
  await c.ev("document.querySelector('.nextup [data-m=spy]').click()");
  ok('اقتراحات الفريق', await a.until('S.wish.length===2'));
  ok('كأس للفائز', await a.ev("return S.players[0].wins===1&&!!document.querySelector('.rank .cups')"));
  await wait(300); await a.shot('p5-end'); await c.shot('p5-end-phone');

  // مين فينا: من شاشة النهاية مباشرة
  await a.ev("document.querySelector('.nextup [data-m=who]').click()");
  ok('انتقلوا إلى مين فينا بنفس الفريق', await phase('vote') && await c.until("S.mode==='who'"));
  ok('النقاط من الصفر', await a.ev('return S.no===1&&S.players.every(p=>!p.score)'));
  await a.shot('p6-who');
  for (let r = 0; r < 10; r++) {
    await phase('vote');
    await Promise.all(P.map((p, i) => p.ev(`document.querySelector('.tile[data-id="${ids[i < 3 ? 1 : 0]}"]').click()`)));
    if (!await phase('result')) ok('نتيجة', false);
    if (!r) { await wait(2600); await a.shot('p7-who-reveal'); await wait(1600); await a.shot('p7-who-result'); await c.shot('p7-who-result-phone'); }
    await a.ev("document.querySelector('.q [data-act=skip]').click()");
  }
  ok('مين فينا: النهاية', await phase('end'));

  // لا تقولها
  await a.ev("document.querySelector('.nextup [data-m=taboo]').click()");
  ok('لا تقولها بدأت', await phase('act'));
  await wait(3600);
  const star = await a.ev('return S.round.star'); const judge = await a.ev('return S.round.judge');
  const at = (id) => P[ids.indexOf(id)];
  ok('المتكلم وحده مسموع', (await Promise.all(P.map((p) => p.ev(`return S.players.filter(x=>x.id!==S.me.id).every(x=>(Date.now()-(H[x.id]||0)<3000)===(x.id==='${star}')||(x.id==='${star}'&&S.me.id==='${star}'))`)))).every(Boolean));
  const word = await at(star).ev('return S.me.word');
  const rest = P.filter((p, i) => ![star, judge].includes(ids[i]));
  ok('الكلمة مخفية عن المخمّنين', (await Promise.all(rest.map((p) => p.ev(`return !JSON.stringify(S).includes('"word"')`)))).every(Boolean));
  await rest[0].ev("document.querySelector('#guess').focus();document.querySelector('#guess').value='نص لم يُرسل'");
  await rest[1].ev("document.querySelector('#guess').value='تخمين غلط';document.querySelector('[data-form=guess]').requestSubmit()");
  await wait(400);
  ok('ما يكتبه لا يضيع', await rest[0].ev("return document.querySelector('#guess').value==='نص لم يُرسل'&&document.activeElement.id==='guess'"));
  await at(star).shot('p8-taboo-star'); await at(judge).shot('p8-taboo-judge'); await rest[0].shot('p8-taboo-guess'); await c.shot('p8-taboo-phone');
  await rest[0].ev(`document.querySelector('#guess').value='${word}';document.querySelector('[data-form=guess]').requestSubmit()`);
  ok('التخمين الصحيح يُحسب', await a.until("S.round.done.length===1&&S.round.done[0].how==='hit'"));
  await at(judge).ev("document.querySelector('[data-act=burn]').click()"); await at(star).ev("document.querySelector('.q [data-act=pass]').click()");
  ok('الحكم والتخطي', await a.until('S.round.done.length===3'));
  for (let i = 0; i < 4; i++) { await phase('act'); await a.ev("document.querySelector('#bar [data-act=skip]').click()"); await phase('result'); if (!i) { await wait(300); await a.shot('p9-taboo-result'); } await a.ev("document.querySelector('.q [data-act=skip]').click()"); }
  ok('لا تقولها: النهاية', await phase('end'));

  // الجاسوس
  await a.ev("document.querySelector('.nextup [data-m=spy]').click()");
  ok('الجاسوس بدأت', await phase('roles'));
  const spies = await all('return !!S.me.spy');
  const spy = P[spies.indexOf(true)];
  ok('جاسوس واحد', spies.filter(Boolean).length === 1);
  await wait(2600); await spy.shot('p10-spy-role'); await P.find((p) => p !== spy).shot('p10-crowd-role');
  ok('أدوار الكلام', await phase('turns', 9000)); await wait(600); await c.shot('p11-spy-turns-phone'); await a.shot('p11-spy-turns');
  for (let i = 0; i < 4; i++) { const t = await a.ev('return S.turn'); if (t) await at(t).ev("document.querySelector('.q [data-act=pass]').click()"); await wait(400); }
  ok('النقاش', await phase('talk'));
  for (const p of [a, b, c]) await p.ev("document.querySelector('[data-act=ready]')?.click()");
  ok('التصويت', await phase('vote'));
  const sid = ids[P.indexOf(spy)];
  await Promise.all(P.map((p) => p.ev(`(document.querySelector('.tile[data-id="${sid}"]:not(:disabled)')||document.querySelector('.tile:not(:disabled)')).click()`)));
  ok('فرصة الجاسوس', await phase('guess'));
  await wait(4100); await spy.shot('p12-spy-guess');
  await spy.ev("document.querySelector('.opts button').click()");
  ok('نتيجة الجاسوس', await phase('result')); await wait(500); await a.shot('p13-spy-result'); await c.shot('p13-spy-result-phone');
  await a.ev("openDialog('rules')"); await wait(300); await a.shot('p14-rules');
  ok('لا تمرير جانبي على الجوال', await c.ev('return document.documentElement.scrollWidth<=innerWidth&&document.querySelector("#court").scrollWidth<=document.querySelector("#court").clientWidth'));
  ok('بلا أخطاء في المتصفحات', !errors.length, errors.join('\n').slice(0, 600));
});
