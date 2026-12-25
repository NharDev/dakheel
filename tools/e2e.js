'use strict';
/** ثلاثة متصفحات حقيقية بمايك وهمي يلعبون جولة كاملة:  node tools/e2e.js <مجلد اللقطات> [http://localhost:7880] [?relay] */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocket } = require('ws');
const [out = os.tmpdir(), base = 'http://localhost:7880', extra = ''] = process.argv.slice(2);
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-'));
const proc = spawn(EDGE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--use-fake-device-for-media-stream', '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
let bad = 0;
const ok = (name, v, more = '') => { if (!v) bad++; console.log(v ? 'ok  ' : 'FAIL', name, more); };
let ws; let seq = 0; const calls = new Map(); const errors = [];
const cdp = (method, params = {}, sessionId) => new Promise((res, rej) => { const id = ++seq; calls.set(id, { res, rej }); ws.send(JSON.stringify({ id, method, params, sessionId })); });

async function page(name, w, h) {
  const { browserContextId } = await cdp('Target.createBrowserContext');
  const { targetId } = await cdp('Target.createTarget', { url: 'about:blank', browserContextId });
  const { sessionId: s } = await cdp('Target.attachToTarget', { targetId, flatten: true });
  await cdp('Runtime.enable', {}, s); await cdp('Page.enable', {}, s);
  await cdp('Emulation.setDeviceMetricsOverride', { width: w, height: h, deviceScaleFactor: 1, mobile: false }, s);
  const p = {
    name,
    async ev(code) { const r = await cdp('Runtime.evaluate', { expression: `(async()=>{${code}})()`, awaitPromise: true, returnByValue: true, userGesture: true }, s); if (r.exceptionDetails) throw new Error(`${name}: ${r.exceptionDetails.exception.description}`); return r.result.value; },
    async go(u) { await cdp('Page.navigate', { url: u }, s); await wait(1800); },
    async shot(f) { const { data } = await cdp('Page.captureScreenshot', { format: 'png' }, s); fs.writeFileSync(path.join(out, `${f}.png`), Buffer.from(data, 'base64')); },
    async until(code, ms = 15000) { for (const t = Date.now(); Date.now() - t < ms; await wait(150)) if (await p.ev(`return !!(${code})`)) return true; return false; }
  };
  return p;
}
(async () => {
  const f = path.join(dir, 'DevToolsActivePort');
  while (!fs.existsSync(f)) await wait(100);
  await wait(200);
  const [port, wsPath] = fs.readFileSync(f, 'utf8').split('\n');
  ws = new WebSocket(`ws://127.0.0.1:${port}${wsPath}`);
  await new Promise((r) => ws.on('open', r));
  ws.on('message', (m) => {
    const d = JSON.parse(m);
    if (d.id) { const c = calls.get(d.id); calls.delete(d.id); if (d.error) c.rej(new Error(d.error.message)); else c.res(d.result); }
    if (d.method === 'Runtime.exceptionThrown') errors.push(d.params.exceptionDetails.exception?.description || d.params.exceptionDetails.text);
  });
  const P = [await page('سلمى', 1440, 900), await page('كريم', 1440, 900), await page('هبة', 390, 844)];
  const [a, b, c] = P;
  await a.go(base + (extra && `/${extra}`));
  await a.shot('1-home');
  await a.ev(`document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()`);
  ok('فتح الروم', await a.until('S'));
  const code = await a.ev('return S.code');
  for (const p of [b, c]) { await p.go(`${base}/s/${code}${extra}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`); ok(`دخول ${p.name}`, await p.until('S')); }
  // المايك الوهمي صفير، والعزل الذكي يحذفه، فنختبر النقل بلا عزل
  for (const p of P) await p.ev(`Prefs.sound.noise='off';Prefs.sound.echo=false;Prefs.sound.agc=false;window.H={};setInterval(()=>S&&S.players.forEach(p=>{if(p.id!==S.me.id&&Voice.speaking(p.num,p.id))H[p.id]=Date.now()}),80);await toggleMic()`);
  const linked = extra ? 'Voice.stats().sends.length===2&&Voice.stats().sends.every(x=>x[1])' : 'Voice.stats().gets.length===2&&Voice.stats().gets.every(x=>x[0]==="connected")';
  for (const p of P) ok(`${p.name}: ${extra ? 'الصوت عبر السيرفر' : 'اتصال مباشر مع الاثنين'}`, await p.until(linked, 20000), JSON.stringify(await p.ev('return Voice.stats()')));
  const hears = 'S.players.filter(p=>p.id!==S.me.id).every(p=>Date.now()-(H[p.id]||0)<2500)';
  for (const p of P) ok(`${p.name} يسمع الاثنين`, await p.until(hears, 12000));
  await a.shot('2-lobby'); await c.shot('2-lobby-phone');
  await a.ev(`document.querySelector('[data-act=start]').click()`);
  ok('بدأت الكتابة', await a.until('S.phase==="write"'));
  await wait(2200);
  for (const p of P) ok(`${p.name}: صمت وقت الكتابة`, !(await p.ev('return S.players.some(p=>p.speak||(p.id!==S.me.id&&Voice.speaking(p.num,p.id)))')));
  const qs = await Promise.all(P.map((p) => p.ev('return S.me.question')));
  ok('سؤالان فقط، وواحد مختلف', new Set(qs).size === 2, JSON.stringify(qs));
  // كتابة لا تضيع حين يجيب غيره
  const type = await a.ev('return S.round.type');
  if (type !== 'who') await a.ev(`document.querySelector('#ans').value='77'`);
  await a.shot('3-write'); await c.shot('3-write-phone');
  const reply = (p, v) => p.ev(`if(S.round.type==='who')document.querySelector('.whos button').click();else{document.querySelector('#ans').value='${v}';document.querySelector('[data-form=answer]').requestSubmit()}`);
  await reply(b, type === 'num' ? '5' : 'مع أصحابي على البحر');
  await wait(400);
  if (type !== 'who') ok('المسودة باقية', await a.ev(`return document.querySelector('#ans').value==='77'`));
  await reply(a, '77'); await reply(c, type === 'num' ? '٣' : 'ما بعرف');
  ok('بدأ النقاش', await a.until('S.phase==="talk"'));
  ok('عاد الصوت في النقاش', await a.until(hears, 12000));
  const odd = P[qs.findIndex((q) => qs.filter((x) => x === q).length === 1)];
  ok('الدخيل وحده يرى التنبيه', (await Promise.all(P.map((p) => p.ev(`return !!document.querySelector('.secret')`)))).every((v, i) => v === (P[i] === odd)));
  await a.shot('4-talk'); await odd.shot('4-talk-odd'); await c.shot('4-talk-phone');
  for (const p of [a, b]) await p.ev(`document.querySelector('[data-act=ready]').click()`);
  ok('بدأ التصويت', await a.until('S.phase==="vote"'));
  await a.shot('5-vote');
  const oddId = await odd.ev('return S.me.id');
  for (const p of P) await p.ev(`(document.querySelector('.card[data-id="${oddId}"]:not(:disabled)')||document.querySelector('.card:not(:disabled)')).click()`);
  ok('النتيجة', await a.until('S.phase==="result"&&S.round.caught'));
  await wait(1900); await a.shot('6-reveal'); await wait(2200); await a.shot('7-result'); await c.shot('7-result-phone');
  // انقطاع ثم عودة إلى نفس المقعد
  await b.ev('lost()');
  ok('عودة بعد انقطاع', await b.until('wsReady()&&!document.body.classList.contains("offline")', 8000) && await a.until('S.players.every(p=>p.on)'));
  ok('الصوت بعد العودة', await b.until(hears, 12000));
  await a.ev(`openDialog('guard')`); await wait(300); await a.shot('8-guard');
  await a.ev(`openDialog('person',{id:S.players[1].id})`); await wait(300); await a.shot('9-person');
  await a.ev(`openDialog('sound')`); await wait(300); await a.shot('10-sound'); await a.ev('close()');
  await a.ev(`document.querySelector('[data-act=skip]').click()`);
  ok('الجولة التالية', await a.until('S.no===2&&S.phase==="write"'));
  ok('بلا أخطاء في المتصفحات', !errors.length, errors.join('\n').slice(0, 600));
})().catch((e) => { bad++; console.error(e); }).finally(() => { proc.kill(); setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* يبقى مؤقتًا */ } process.exit(bad ? 1 : 0); }, 600); });
