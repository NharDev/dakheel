'use strict';
/** المسار كله بالضغط على الأزرار: الصفحة الأولى، الروم، مكتبة الألعاب، قائمة السهرة، لوحة المضيف، والانتقال وحده بعد النتيجة.  node tools/e2e-hub.js <مجلد اللقطات> [رابط منشور] */
const path = require('path');
const { spawn } = require('child_process');
const { open } = require('./browser');
const [out = require('os').tmpdir(), live = ''] = process.argv.slice(2);
const base = live || 'http://localhost:7896';
let srv;
if (!live) srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'ignore', env: { ...process.env, PORT: 7896, SNAP: '' } });
process.on('exit', () => srv && srv.kill());

open(out, async ({ page, ok, wait, errors }) => {
  await wait(1200);
  const [a, b, c] = [await page('سلمى', 1440, 900), await page('كريم', 1024, 768), await page('هبة', 390, 844)];
  const P = [a, b, c];
  const hit = (p, sel) => p.ev(`const x=document.querySelector(${JSON.stringify(sel)});if(!x)throw new Error('لا يوجد: '+${JSON.stringify(sel)});x.click()`);
  const fits = async (name) => { for (const p of P) ok(`${name}: بلا تمرير أفقي عند ${p.name}`, await p.ev("return document.documentElement.scrollWidth<=innerWidth&&(!$('#court').clientWidth||$('#court').scrollWidth<=$('#court').clientWidth+1)")); };
  await a.go(base); await c.go(base); await c.shot('h1-home-phone');
  await a.ev("document.querySelector('[name=name]').value='سلمى'"); await a.shot('h1-home');
  await hit(a, '[data-kind=games]'); await wait(300); await a.shot('h2-library-home');
  await hit(a, '#dlg [data-m=quip]');
  ok('الضغط على لعبة يفتح رومًا بها', await a.until("S&&S.mode==='quip'")); const code = await a.ev('return S.code');
  await wait(400); await a.shot('h3-lobby-alone');
  // دخول برمز من نفس الصفحة، ودخول من الرابط
  await b.go(base); await b.ev(`document.querySelector('[name=name]').value='كريم';document.querySelector('.code').value='${code.toLowerCase()}';document.querySelector('[data-form=code]').requestSubmit()`); ok('الدخول بالرمز من الصفحة الأولى', await b.until('S'));
  await c.go(`${base}/s/${code}`); await c.shot('h1-join-phone'); await c.ev("document.querySelector('[name=name]').value='هبة';document.querySelector('form').requestSubmit()"); ok('الدخول من الرابط', await c.until('S')); await wait(500);
  // الإعدادات تبقى للمرة القادمة
  await hit(a, '[data-opt=rounds][value="3"]'); ok('عدد الجولات وصل للكل', await c.until('S.opts.rounds===3')); ok('إعداداتي حُفظت', await a.until("(store.get('setups')||{}).quip?.rounds===3"));
  await hit(a, '[data-act=more]'); await wait(200); await a.shot('h4-lobby-more'); await hit(a, '[data-act=more]');
  // اقتراح من لاعب، وقائمة من المضيف
  await hit(c, '.side2 [data-kind=games]'); await wait(300); await c.shot('h5-wish-phone'); await hit(c, '#dlg [data-m=bomb]'); ok('الاقتراح ظهر عند المضيف', await a.until("document.querySelector('.ask[data-m=bomb]')"));
  await hit(a, '.side2 [data-plan]'); await wait(200); await hit(a, '#dlg [data-m=rather]'); await a.until("S.plan.length===1&&document.querySelector('#dlg .nth')"); await hit(a, '#dlg [data-m=story]'); ok('القائمة بالترتيب', await b.until("S.plan.join()==='rather,story'")); await wait(200); await a.shot('h6-plan');
  await a.ev('close()'); await wait(300); for (const [p, n] of [[a, 'h7-lobby'], [b, 'h7-lobby-guest'], [c, 'h7-lobby-phone']]) await p.shot(n); await fits('الروم');
  // لوحة المضيف حيّة
  await hit(a, '[data-kind=host]'); await wait(200); await a.shot('h8-host'); await hit(a, '[data-act=hostmute]'); ok('الكتم من اللوحة، والزر يتبدّل', await a.until("[...document.querySelectorAll('[data-act=hostmute]')].some(x=>x.textContent==='ألغِ الكتم')"));
  await a.ev("[...document.querySelectorAll('[data-act=hostmute]')].find(x=>x.textContent==='ألغِ الكتم').click()"); ok('إلغاء الكتم', await a.until('S.players.every(p=>!p.silenced)'));
  await hit(a, '[data-act=hostkick]'); await wait(150); ok('الإخراج يسأل أولًا', await a.ev("return $('#dlg').dataset.kind==='kickask'&&S.players.length===3")); await a.ev('close()');
  ok('لا لوحة مضيف عند الضيف', await b.ev("return !document.querySelector('#top [data-kind=host]')"));
  await hit(b, '#top [data-kind=menu]'); await wait(250); await b.shot('h9-menu'); await b.ev('close()');
  // لعبة كاملة ثم التالية وحدها من القائمة
  await hit(a, '#bar [data-act=start]'); ok('بدأت', await c.until("S.phase==='write'")); await wait(300); ok('تذكير أول مرة', await c.ev("return !!document.querySelector('.tip')")); await c.shot('h10-tip-phone'); await a.shot('h10-write');
  await hit(c, '[data-act=seen]'); await wait(150); ok('يختفي بعد «فهمت»', await c.ev("return !document.querySelector('.tip')"));
  const toEnd = async () => { for (let i = 0; i < 40 && await a.ev("return S.phase!=='end'"); i++) { const k = await a.ev('return S.phase+(S.round?S.round.id:"")'); if (await a.ev("return S.phase==='write'")) for (const [n, p] of P.entries()) await p.ev(`say('answer',{round:S.round.id,text:'جواب ${n}'})`); else if (await a.ev("return S.phase==='vote'&&S.mode!=='rather'")) for (const p of P) await p.ev("say('vote',{id:S.mode==='quip'?S.round.answers.find(x=>x.k!==S.me.own).k:S.players[0].id})"); else await a.ev("say('skip')"); await a.until(`S.phase+(S.round?S.round.id:"")!==${JSON.stringify(k)}`, 8000); } };
  await toEnd(); ok('النهاية، والتالية من القائمة', await a.until("S.phase==='end'&&S.up==='rather'&&S.endsAt")); await wait(4200);
  for (const [p, n] of [[a, 'h11-end'], [b, 'h11-end-guest'], [c, 'h11-end-phone']]) await p.shot(n); await fits('النهاية');
  await hit(a, '[data-act=auto]'); ok('أوقف العدّ', await b.until('!S.endsAt')); await hit(a, '[data-act=auto]'); ok('شغّله من جديد', await b.until('S.endsAt'));
  ok('بدأت وحدها، وشُطبت من القائمة', await a.until("S.mode==='rather'&&S.phase==='vote'&&S.plan.join()==='story'", 45000));
  // تغيير اللعبة من وسطها، ثم التصويت بلا قائمة
  await hit(a, '[data-kind=host]'); await wait(150); await hit(a, '#dlg [data-kind=games]'); await wait(250); await a.shot('h12-switch'); await hit(a, '#dlg [data-m=who]'); ok('تغيّرت من وسط اللعبة', await c.until("S.mode==='who'&&S.phase==='vote'"));
  await a.ev("say('plan',{list:[]})"); await toEnd(); await hit(b, '.nextup [data-act=gamepick]'); const want = await b.ev("return document.querySelector('.nextup [data-act=gamepick]').dataset.m"); ok('صوت اللاعب يحدد التالية', await a.until(`S.up==='${want}'`)); await wait(300); await a.shot('h13-voted');
  await hit(a, '[data-act=gonext]'); ok('المضيف بدأها فورًا', await b.until(`S.mode==='${want}'&&S.phase!=='end'`));
  await hit(a, '[data-kind=host]'); await wait(150); await hit(a, '#dlg [data-kind=stop]'); await wait(150); await hit(a, '#dlg [data-act=lobby]'); ok('أوقف اللعبة', await b.until("S.phase==='lobby'"));
  await a.ev("say('mode',{mode:'mafia'})"); await a.until("S.mode==='mafia'"); await wait(400); await a.shot('h14-mafia'); await c.shot('h14-mafia-phone'); await hit(a, '[data-act=more]'); await wait(300); await a.shot('h14-mafia-more'); await fits('المافيا');
  ok('بلا أخطاء في المتصفح', !errors.length, errors.slice(0, 3).join(' | '));
});
