'use strict';
/** الشخصيات والثيمات والساوند بورد و GIF والألعاب الأربع الجديدة، بأربعة متصفحات وخادم خاص به:  node tools/e2e-new.js <مجلد اللقطات> [رابط منشور] */
const http = require('http');
const path = require('path');
const { spawn } = require('child_process');
const { open } = require('./browser');
const [out = require('os').tmpdir(), live = ''] = process.argv.slice(2);
const base = live || 'http://localhost:7893';
let asked = '';
// بديل محلي عن Giphy: يفحص أن المفتاح يصل من الخادم فقط
const fake = http.createServer((q, r) => { asked = q.url; const u = new URL(q.url, 'http://x'); r.end(JSON.stringify({ data: ['JIX9t2j0ZTN9S', 'ICOgUNjpvO0PC', '13CoXDiaCcCoyk', 'l3q2K5jinAlChoCLS'].map((id, i) => ({ id, title: 't', images: { fixed_width: { width: 200, height: 120 + i * 40 } } })), pagination: { total_count: u.searchParams.get('q') === 'laugh' ? 4 : 0 } })); });
let srv;
if (!live) { fake.listen(7894); srv = spawn(process.execPath, ['server.js'], { cwd: path.join(__dirname, '..'), stdio: 'inherit', env: { ...process.env, PORT: 7893, GIPHY_KEY: 'SECRETKEY', GIPHY_API: 'http://127.0.0.1:7894', SNAP: '' } }); }
process.on('exit', () => srv && srv.kill());

open(out, async ({ page, ok, wait, errors }) => {
  await wait(1200);
  const P = [await page('سلمى', 1440, 900), await page('كريم', 1440, 900), await page('هبة', 390, 844), await page('رنا', 1440, 900)];
  const [a, b, c] = P;
  await a.go(base); await a.shot('n0-home');
  await c.go(base); await c.shot('n0-home-phone');
  await a.ev("homeMode='mafia';document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()");
  ok('فتح الروم', await a.until('S'));
  const code = await a.ev('return S.code');
  await Promise.all(P.slice(1).map(async (p) => { await p.go(`${base}/s/${code}`); await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`); ok(`دخول ${p.name}`, await p.until('S')); }));
  const ids = await Promise.all(P.map((p) => p.ev('return S.me.id')));
  const at = (id) => P[ids.indexOf(id)];
  const phase = (x, ms) => a.until(`S.phase==='${x}'`, ms);
  const all = (js) => Promise.all(P.map((p) => p.ev(js)));

  // الشخصيات
  await wait(300);
  await a.ev("document.querySelector('[data-act=more]').click()"); await wait(200);
  ok('16 شخصية يختارها المضيف', await a.ev("return document.querySelectorAll('.rpick input').length===16"));
  await a.ev("document.querySelector('.rpick input[data-opt=lawyer]').click()"); ok('المضيف يضيف المحامي', await c.until('S.opts.lawyer'));
  await a.ev("document.querySelector('[data-act=preset][data-p=chaos]').click()"); ok('التوليفة الجاهزة', await c.until('S.opts.jester&&S.opts.killer&&!S.opts.sniper'));
  await wait(200); await a.ev("document.querySelector('.setup').scrollIntoView()"); await a.shot('n1-roles-host'); await a.ev("document.querySelector('.presets').scrollIntoView()"); await a.shot('n1-roles-host2');
  await c.ev("document.querySelector('.deal').scrollIntoView({block:'center'})"); await c.shot('n1-roles-guest-phone');
  await a.ev("document.querySelector('[data-k=gsheikh]').click()"); await wait(300); await a.shot('n2-guide');
  ok('لكل شخصية شرح كامل', await a.ev("return Object.keys(ROLES).every(r=>{openDialog('guide',{r});return document.querySelector('#gbody h3').textContent===ROLES[r]&&document.querySelectorAll('#gbody li').length>=2&&document.querySelector('#gbody svg').innerHTML.length>20})"));
  await c.ev("openDialog('guide',{r:'lawyer'})"); await wait(300); await c.shot('n2-guide-phone'); await all('if($("#dlg").open)close()');

  // الثيمات
  await a.ev("openDialog('ui')"); await wait(300); await a.shot('n3-themes');
  for (const t of ['ocean', 'forest', 'dusk', 'palace', 'neon', 'comic', 'paper', 'light', 'black']) { await a.ev(`Prefs.set('ui','theme','${t}');if($('#dlg').open)close()`); await wait(700); await a.ev("document.querySelector('#court').scrollTop=0"); await a.shot(`n3-theme-${t}`); }
  await a.ev("Prefs.set('ui','theme','graphite')");

  // الساوند بورد
  const levels = await a.ev(`const r=[];for(let i=0;i<Board.names.length;i++){const o=new OfflineAudioContext(1,44100*3,44100);Board.render(i,o,o.destination,0.01);const d=(await o.startRendering()).getChannelData(0);let p=0,e=0,l=0;for(let k=0;k<d.length;k++){const v=Math.abs(d[k]);if(v>p)p=v;e+=v*v;if(v>.01)l=k}r.push([Board.names[i],+p.toFixed(2),+Math.sqrt(e/Math.max(1,l)).toFixed(3),+(l/44100).toFixed(2)])}return r`);
  console.log(levels.map((x) => x.join(' ')).join(' | '));
  ok('25 صوتًا، كلها مسموعة وقصيرة', levels.length === 25 && levels.every(([, p, e, l]) => p > 0.15 && p < 3 && e > 0.02 && l > 0.1 && l < 2.9), levels.filter(([, p, e, l]) => !(p > 0.15 && p < 3 && e > 0.02 && l > 0.1 && l < 2.9)).join(' / '));
  await a.ev("document.querySelector('[data-act=board]').click()"); await wait(200); await a.shot('n4-board'); await c.ev("document.querySelector('[data-act=board]').click()"); await wait(200); await c.shot('n4-board-phone'); await c.ev('acts.board()');
  await all('window.HEARD=[];const o=Board.play;Board.play=(n)=>{HEARD.push(n);o(n)};const w=Board.own;Board.own=(u)=>{HEARD.push("own");w(u)}');
  await a.ev("document.querySelectorAll('.pads button')[1].click()"); await wait(300); await b.shot('n4-said');
  ok('الصوت وصل للكل مرة واحدة', (await all('return HEARD.join()')).every((x) => x === '1'));
  await a.ev(`const n=16000*6,b=new DataView(new ArrayBuffer(44+n*2)),s=(p,t)=>[...t].forEach((c,i)=>b.setUint8(p+i,c.charCodeAt(0)));s(0,'RIFF');b.setUint32(4,36+n*2,true);s(8,'WAVEfmt ');b.setUint32(16,16,true);b.setUint16(20,1,true);b.setUint16(22,1,true);b.setUint32(24,16000,true);b.setUint32(28,32000,true);b.setUint16(32,2,true);b.setUint16(34,16,true);s(36,'data');b.setUint32(40,n*2,true);for(let i=0;i<n;i++)b.setInt16(44+i*2,Math.sin(i/8)*9000,true);
    const dt=new DataTransfer();dt.items.add(new File([b.buffer],'صوتي.wav',{type:'audio/wav'}));const f=document.querySelector('#newsound');f.files=dt.files;f.dispatchEvent(new Event('change',{bubbles:true}))`);
  ok('رفع صوت خاص وقصّه', await a.until("document.querySelector('.mine1')") && await a.ev('return mySounds()[0].data.length<210000'));
  await wait(1800); await a.ev("document.querySelector('.mine1 button').click()"); await wait(500);
  ok('الصوت الخاص وصل', (await all('return HEARD.join()')).every((x) => x === '1,own')); await a.ev('acts.board()');

  // GIF
  await a.ev("document.querySelector('#gifbtn').click()");
  if (!live) {
    ok('نتائج GIF', await a.until("document.querySelectorAll('#giflist img').length===4")); ok('المفتاح لا يصل إلى المتصفح', asked.includes('SECRETKEY') && !(await a.ev('return document.documentElement.outerHTML+JSON.stringify(CATALOG)')).includes('SECRETKEY'));
    await a.until("[...document.querySelectorAll('#giflist img')].every(i=>i.complete&&i.naturalWidth)", 9000); await a.shot('n5-gifs');
    ok('صور Giphy تفتح فعلًا', await a.ev("return [...document.querySelectorAll('#giflist img')].filter(i=>i.naturalWidth).length>=3"));
    await a.ev("document.querySelector('#giflist button').click()");
  } else { await wait(2500); console.log('GIF على الموقع:', await a.ev("return document.querySelector('#giflist').innerText.slice(0,120)||document.querySelectorAll('#giflist img').length")); await a.shot('n5-gifs-live'); await a.ev("say('chat',{text:'https://giphy.com/gifs/cat-JIX9t2j0ZTN9S'});document.querySelector('#gifs').hidden=true"); }
  ok('وصلت للكل في المحادثة', (await Promise.all(P.map((p) => p.until("document.querySelector('.msg .gif')")))).every(Boolean));
  await b.until("document.querySelector('.msg .gif').naturalWidth"); await b.shot('n5-chat');

  // ارسم وخمّن
  const mode = async (m) => { if (await a.ev("return S.phase==='end'")) return a.ev(`say('next',{mode:'${m}'})`); if (!await a.ev("return S.phase==='lobby'")) { await a.ev("say('lobby')"); await phase('lobby'); } await a.ev(`say('mode',{mode:'${m}'})`); await a.until(`S.mode==='${m}'`); if (m === 'draw') { await wait(200); await a.shot('n6-lobby'); } return a.ev("document.querySelector('#bar [data-act=start]').click()"); };
  await mode('draw'); ok('ارسم وخمّن', await phase('act'));
  const star = at(await a.ev('return S.round.star')); const rest = P.filter((p) => p !== star);
  await wait(400);
  await star.ev(`const c=document.querySelector('#easel canvas'),r=c.getBoundingClientRect();const f=(t,x,y)=>c.dispatchEvent(new PointerEvent(t,{bubbles:true,pointerId:1,clientX:r.left+x*r.width,clientY:r.top+y*r.height,button:0}));c.setPointerCapture=()=>{};
    const draw=async(pts)=>{f('pointerdown',...pts[0]);for(const p of pts.slice(1)){f('pointermove',...p);await new Promise(r=>setTimeout(r,8))}f('pointerup',...pts.at(-1))};
    await draw(Array.from({length:50},(_,i)=>[.5+.22*Math.cos(i/7.9),.5+.3*Math.sin(i/7.9)]));acts.inkcolor({c:3});acts.pen({w:2});await draw([[.42,.42],[.43,.43]]);await draw([[.58,.42],[.59,.43]]);acts.inkcolor({c:8});await draw(Array.from({length:20},(_,i)=>[.4+i*.01,.6+.05*Math.sin(i/6)]));await draw([[.1,.1],[.2,.2]]);acts.undo()`);
  await wait(500);
  const sum = "const d=document.querySelector('#easel canvas').getContext('2d').getImageData(0,0,1000,680).data;let n=0;for(let i=0;i<d.length;i+=4)if(d[i]+d[i+1]+d[i+2]<600)n++;return n";
  const px = await Promise.all(P.map((p) => p.ev(sum)));
  ok('الرسمة وصلت للكل كما هي', px[0] > 3000 && Math.max(...px) - Math.min(...px) < Math.max(...px) * 0.02, px.join());
  await rest[0].ev('location.reload()'); await wait(2500); ok('من يعيد فتح الصفحة تصله الرسمة', await rest[0].until('S') && Math.abs(await rest[0].ev(sum) - px[0]) < px[0] * 0.02);
  await star.shot('n6-draw-star'); await rest[1].ev("document.querySelector('#guess').value='برتقالة';document.querySelector('[data-form=guess]').requestSubmit()"); await wait(300); await rest[1].shot('n6-draw-guess'); await c.shot('n6-draw-phone');
  ok('الكلمة مخفية', !(await rest[1].ev('return JSON.stringify(S)')).includes(await star.ev('return S.me.word')));
  const w = await star.ev('return S.me.word');
  for (const p of rest) await p.ev(`say('guess',{text:'${w}'})`);
  ok('عرفها الكل فانتهى الدور', await phase('result')); await wait(300); await a.shot('n6-draw-result');

  // فشّرها
  await mode('fib'); ok('فشّرها', await phase('write')); await a.shot('n7-fib-write');
  await Promise.all(P.map((p, i) => p.ev(`document.querySelector('#ans').value='${['شوربة عدس', 'ثلاث بطات', 'جدّي', 'لون بنفسجي'][i]}';document.querySelector('[data-form=answer]').requestSubmit()`)));
  ok('اختيار الحقيقة', await phase('vote')); await a.shot('n7-fib-vote'); await c.shot('n7-fib-vote-phone');
  await Promise.all(P.map((p) => p.ev("document.querySelector('.card:not(:disabled)').click()"))); ok('نتيجة فشّرها', await phase('result')); await wait(300); await a.shot('n7-fib-result');

  // إنسان حيوان جماد
  await mode('stop'); ok('إنسان حيوان', await phase('write')); await a.shot('n8-stop-write'); await c.shot('n8-stop-phone');
  const L = await a.ev('return S.round.letter');
  await b.ev("document.querySelector('#w1').value='مسودة'");
  await a.ev(`for(let i=0;i<6;i++)document.querySelector('#w'+i).value='${L}كلمة'+'ابتثجح'[i];document.querySelector('[data-form=words]').requestSubmit()`);
  ok('الأول يقصّر الوقت', await b.until('S.round.firstName')); await wait(200); await b.shot('n8-stop-hurry');
  ok('المسودة لا تضيع', await b.ev("return document.querySelector('#w1').value==='مسودة'"));
  ok('المسودات تُرسل وحدها', await phase('vote', 16000) && await a.ev("return S.round.sheet[1].some(x=>x.text==='مسودة')"));
  await Promise.all(P.slice(1).map((p) => p.ev(`document.querySelector('.sheet button[data-id="0:${ids[0]}"]').click()`))); await wait(400); await b.shot('n8-stop-sheet'); await c.shot('n8-stop-sheet-phone');
  await all("say('vote',{id:'ok'})"); ok('نتيجة الجدول', await phase('result')); ok('الاعتراض أسقط الكلمة', await a.ev(`return S.round.sheet[0].find(x=>x.id==='${ids[0]}').pts===0&&S.players.find(p=>p.id==='${ids[0]}').score===10`)); await wait(300); await a.shot('n8-stop-result');

  // لو خيّروك
  await mode('rather'); ok('لو خيّروك', await phase('vote')); await a.shot('n9-rather'); await c.shot('n9-rather-phone');
  for (let r = 0; r < 10; r++) { await phase('vote'); await Promise.all(P.map((p, i) => p.ev(`document.querySelector('.versus .side-${i ? 'a' : 'b'}').click()`))); await phase('result'); if (!r) { await wait(300); await a.shot('n9-rather-result'); await c.shot('n9-rather-result-phone'); } await a.ev("document.querySelector('.q [data-act=skip]').click()"); }
  ok('النهاية', await phase('end')); await wait(300); await a.shot('n10-end'); await b.ev("openDialog('stats')"); await wait(200); await b.shot('n10-stats');
  ok('المستوى حُسب', await b.ev('return Stats.get().won.rather===1'));
  ok('لا تمرير جانبي على الجوال', await c.ev('return document.documentElement.scrollWidth<=innerWidth&&document.querySelector("#court").scrollWidth<=document.querySelector("#court").clientWidth'));
  ok('بلا أخطاء في المتصفحات', !errors.length, errors.join('\n').slice(0, 900));
});
