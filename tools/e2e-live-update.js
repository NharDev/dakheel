// غرفة مفتوحة على الموقع المنشور أثناء نشر حقيقي
const { open } = require('./browser');
const base = 'https://dakheel-qiuq.onrender.com';
open(process.argv[2], async ({ page, ok, wait, errors }) => {
  const P = [await page('سلمى', 1440, 900), await page('كريم', 1440, 900), await page('هبة', 390, 844)];
  const [a, b, c] = P;
  await a.go(base);
  await a.ev("document.querySelector('[data-m=quip]').click();document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()");
  await a.until('S', 20000);
  const code = await a.ev('return S.code');
  for (const p of [b, c]) { await p.go(`${base}/s/${code}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`); await p.until('S', 20000); }
  await a.ev('await toggleMic()'); await b.ev('await toggleMic()');
  const ids = await Promise.all(P.map((p) => p.ev('return S.me.id')));
  const build = await a.ev('return CATALOG.BUILD');
  const begin = async () => { await a.ev("say('start')"); await a.until("S.phase==='write'"); await b.ev("say('answer',{round:S.round.id,text:'جواب كريم'})"); await a.ev("document.querySelector('#ans').value='مسودة'"); await wait(500); };
  await begin(); console.log('READY', code, build);
  const boot = () => fetch(`${base}/_boot`, { headers: { connection: 'close' }, signal: AbortSignal.timeout(5000) }).then((r) => r.json()).then((b) => b.boot).catch(() => '');
  const old = await boot();
  let was = null, moved = 0, cut = 0;
  const spy = setInterval(async () => { if (cut) return; const b = await boot(); if (b && b !== old && !cut) cut = Date.now(); }, 200);
  for (const t = Date.now(); Date.now() - t < 9 * 60000;) {
    const x = await a.ev("return {b:CATALOG.BUILD,up:document.body.classList.contains('offline'),s:S&&{r:S.round&&S.round.id,q:S.round&&S.round.prompt,ph:S.phase,left:S.endsAt-Date.now()-skew}}").catch(() => null);
    if (!x || x.up || x.b !== build || cut) { moved = Date.now(); break; }
    was = x.s;
    if (x.s.left < 15000 || x.s.ph !== 'write') { try { await a.ev("say('lobby')"); await a.until("S.phase==='lobby'"); await begin(); } catch { continue; } } // الصفحة تعيد فتح نفسها الآن
    await wait(300);
  }
  ok('بدأ الانتقال', !!moved);
  const fresh = await Promise.all(P.map(async (p) => { for (let i = 0; i < 300; i++) { if (await p.ev(`return !!S&&!!bootId&&bootId!=='${old}'&&wsReady()&&!document.body.classList.contains('offline')`).catch(() => false)) return true; await wait(200); } return false; }));
  ok('كل الصفحات رجعت وحدها', fresh.every(Boolean), `${((Date.now() - (cut || moved)) / 1000).toFixed(1)}ث من تبدّل الرابط`);
  clearInterval(spy);
  await a.until('!S.pause', 25000);
  const n = await a.ev("return {r:S.round&&S.round.id,q:S.round&&S.round.prompt,ph:S.phase,left:S.endsAt-Date.now()-skew,on:S.players.every(p=>p.on),n:S.players.length,d:document.querySelector('#ans')?.value,h:S.me.host,c:S.code}");
  console.log(JSON.stringify({ was, n }));
  ok('نفس الغرفة والجولة والسؤال', n.c === code && n.r === was.r && n.q === was.q && n.ph === 'write');
  ok('لم يُطرد أحد ونفس المقاعد والمضيف', n.on && n.n === 3 && n.h && (await Promise.all(P.map((p) => p.ev('return S.me.id')))).join() === ids.join());
  ok('الوقت توقف أثناء الانتقال', Math.abs(was.left - n.left) < 8000, `${Math.round(was.left / 1000)} ثم ${Math.round(n.left / 1000)}`);
  ok('الجواب والمسودة باقيان', n.d === 'مسودة' && await b.ev("return S.me.answer==='جواب كريم'"));
  ok('المايك رجع لمن فتحه فقط', await a.until('Voice.on', 8000) && await b.until('Voice.on', 8000) && !(await c.ev('return Voice.on')));
  await a.shot('live-after');
  ok('بلا أخطاء', !errors.length, errors.join('\n').slice(0, 400));
});
