'use strict';
/** سبعة متصفحات حقيقية بمايك وهمي يلعبون مافيا كاملة:  node tools/e2e-mafia.js <مجلد اللقطات> [http://localhost:7880] [?relay] */
const { open } = require('./browser');
const [out = require('os').tmpdir(), base = 'http://localhost:7880', extra = ''] = process.argv.slice(2);
const NAMES = ['سلمى', 'كريم', 'هبة', 'سامي', 'ليان', 'مجد', 'رنا'];

open(out, async ({ page, ok, wait, errors }) => {
  const P = [];
  for (const [i, n] of NAMES.entries()) P.push(await page(n, i === 2 ? 390 : 1440, i === 2 ? 844 : 900));
  const [a, , phone] = P;
  await a.go(base + (extra && `/${extra}`));
  await wait(1200); await a.shot('m1-home');
  await a.ev(`document.querySelector('.myface').click()`); await wait(1200); await a.shot('m2-picker');
  await a.ev(`document.querySelector('[data-act=piccat][data-c=animal]').click();document.querySelectorAll('#picgrid button')[3].click();document.querySelector('[data-act=picok]').click()`);
  ok('الصورة المختارة ظهرت', await a.ev(`return document.querySelector('#myface img').src.endsWith('/pfp/'+(myLook-1000)+'.webp')`));
  await a.ev(`document.querySelector('.m-mafia').click();document.querySelector('[name=name]').value='سلمى';document.querySelector('form').requestSubmit()`);
  ok('فتح روم مافيا', await a.until('S&&S.mode==="mafia"'));
  const code = await a.ev('return S.code');
  for (const p of P.slice(1)) {
    await p.go(`${base}/s/${code}${extra}`);
    if (p === phone) { await p.shot('m1-home-phone'); await p.ev(`document.querySelector('.myface').click()`); await wait(900); await p.shot('m2-picker-phone'); await p.ev('close()'); }
    await p.ev(`document.querySelector('[name=name]').value='${p.name}';document.querySelector('form').requestSubmit()`);
    ok(`دخول ${p.name}`, await p.until('S'));
  }
  for (const p of P) await p.ev(`Prefs.sound.noise='off';Prefs.sound.echo=false;Prefs.sound.agc=false;window.H={};setInterval(()=>S&&S.players.forEach(p=>{if(p.id!==S.me.id&&Voice.speaking(p.num,p.id))H[p.id]=Date.now()}),80);await toggleMic()`);
  const link = extra ? 'Voice.stats().sends.length===6&&Voice.stats().sends.every(x=>x[1])' : 'Voice.stats().gets.length===6&&Voice.stats().gets.every(x=>x[0]==="connected")';
  for (const p of P) ok(`${p.name}: الصوت موصول بالكل`, await p.until(link, 25000));
  const ids = await Promise.all(P.map((p) => p.ev('return S.me.id')));
  /**
   * الممنوع: لا يصل منه شيء طوال القياس. والمسموح: يجب أن يصل.
   * نقيس الطاقة التي وصلت فعلًا عبر WebRTC، لأن مؤشر «يتكلم» يفوته صفير المايك الوهمي القصير أحيانًا. عبر الخادم نعتمد المؤشر.
   */
  const energy = () => Promise.all(P.map((p) => p.ev('return Object.fromEntries(await Promise.all(S.players.filter(x=>x.id!==S.me.id).map(async x=>[x.id,((await Voice.received(x.id))||{energy:0}).energy])))')));
  const heard = async (label, want) => {
    await wait(1200); await Promise.all(P.map((p) => p.ev('H={}')));
    const from = await energy();
    const t = Date.now(); let leak = []; let miss = [];
    do {
      await wait(500);
      const [got, now] = await Promise.all([Promise.all(P.map((p) => p.ev('return Object.keys(H)'))), energy()]);
      leak = []; miss = [];
      P.forEach((l, i) => P.forEach((s, j) => { if (i === j) return; const id = ids[j]; const h = got[i].includes(id) || now[i][id] - from[i][id] > 0.01; if (h && !want(j, i)) leak.push(`${s.name}>${l.name}`); if (!h && want(j, i)) miss.push(`${s.name}>${l.name}`); }));
    } while (!leak.length && (Date.now() - t < 3500 || (miss.length && Date.now() - t < 15000)));
    ok(label, !leak.length && !miss.length, `${leak.length ? `تسرّب: ${leak.join(' ')}` : ''} ${miss.length ? `لم يصل: ${miss.join(' ')}` : `${((Date.now() - t) / 1000).toFixed(1)}ث`}`);
  };
  await heard('البداية: الكل يسمع الكل', () => true);
  await a.ev("acts.memes();document.querySelector('.memes [data-act=react]').click()");
  ok('الميم وصل للكل', (await Promise.all(P.map((p) => p.until("document.querySelector('.fly')", 2500)))).every(Boolean));
  await wait(350); await a.shot('m3-meme'); await a.ev('acts.memes()');
  await a.shot('m3-lobby'); await phone.shot('m3-lobby-phone');
  await a.ev(`say('opts',{mafia:2,turn:25,talk:300,night:45,vote:60,last:20})`); await wait(300);
  await a.ev(`document.querySelector('[data-act=start]').click()`);
  ok('الأدوار', await a.until('S.phase==="roles"'));
  await wait(3600);
  const roles = await Promise.all(P.map((p) => p.ev('return S.me.role')));
  console.log('     ', NAMES.map((n, i) => `${n}=${roles[i]}`).join(' '));
  for (const r of ['mafia', 'sheikh', 'doctor', 'sniper', 'citizen']) await P[roles.indexOf(r)].shot(`m4-role-${r}`);
  await phone.shot('m4-role-phone');
  const seen = await Promise.all(P.map((p) => p.ev('return S.players.filter(x=>x.role).length')));
  const M = roles.filter((r) => r === 'mafia').length;
  ok('لا يرى أحد دور غيره إلا المافيا', seen.every((n, i) => n === (roles[i] === 'mafia' ? M : 1)), String(seen));
  const at = (r) => roles.indexOf(r);
  const is = (i, r) => roles[i] === r;
  ok('الليل', await a.until('S.phase==="night"', 12000));
  await wait(2800);
  await heard('الليل: صوت المافيا للمافيا فقط', (s, l) => is(s, 'mafia') && is(l, 'mafia'));
  const doc = P[at('doctor')], maf = P[at('mafia')], sn = P[at('sniper')], cit = P[at('citizen')];
  await maf.shot('m5-night-mafia'); await cit.shot('m5-night-citizen'); await phone.shot('m5-night-phone');
  await maf.ev("say('react',{n:6})"); await wait(500);
  ok('ميم المافيا ليلًا للمافيا فقط', (await Promise.all(P.map((p) => p.ev("return !!document.querySelector('.fly')")))).every((v, i) => v === is(i, 'mafia')));
  ok('المحادثة مقفلة على المواطن ليلًا', await cit.ev(`return document.querySelector('#chattext').disabled`));
  const victim = at('citizen');
  const mafs = P.filter((_, i) => is(i, 'mafia'));
  for (const p of mafs) await p.ev(`document.querySelector('.tile[data-id="${ids[victim]}"]').click()`);
  await wait(400); await maf.shot('m5-night-picked');
  await doc.ev(`document.querySelector('.tile[data-id="${ids[at('doctor')]}"]').click()`);
  const sh = P[at('sheikh')];
  await sh.ev(`document.querySelector('.tile[data-id="${ids[at('mafia')]}"]').click()`);
  ok('الصباح بعد اكتمال الأفعال', await a.until('S.phase==="morning"', 12000));
  ok('مات من اختارته المافيا', await a.ev(`return S.round.news.dead[0].id==='${ids[victim]}'`));
  ok('الشيخ وحده يعرف النتيجة', (await Promise.all(P.map((p) => p.ev('return (S.me.notes||[]).filter(n=>n.kind==="sheikh"&&n.bad).length')))).every((n, i) => n === (is(i, 'sheikh') ? 1 : 0)));
  await wait(2200); await a.shot('m6-morning'); await sh.shot('m6-morning-sheikh'); await wait(2800); await a.shot('m6-morning2');
  ok('الكلام بالدور', await a.until('S.phase==="turns"', 12000));
  const spk = ids.indexOf(await a.ev('return S.turn'));
  await heard('الدور: صاحبه وحده مسموع', (s, l) => s === spk && l !== s);
  await P[spk].shot('m7-turn-me'); await phone.shot('m7-turn-phone');
  await P[spk].ev(`document.querySelector('.q [data-act=pass]').click()`);
  ok('إنهاء الكلام ينقل الدور', await a.until(`S.turn!=='${ids[spk]}'`, 4000));
  for (let i = 0; i < 6; i++) if (await a.ev('return S.phase==="turns"')) { await a.ev(`say('skip')`); await wait(400); }
  ok('النقاش', await a.until('S.phase==="talk"', 4000));
  await heard('النقاش: الأحياء للكل، والميت لا يسمعه حي', (s) => s !== victim);
  await a.shot('m8-talk'); await P[victim].shot('m8-talk-dead');
  await a.ev(`say('skip')`);
  ok('التصويت', await a.until('S.phase==="vote"'));
  await heard('التصويت: صمت', () => false);
  const goal = ids[at('mafia')];
  const living = P.filter((_, i) => i !== victim);
  await living[0].shot('m9-vote');
  for (const p of living) await p.ev(`say('vote',{id:S.me.id==='${goal}'?'skip':'${goal}'})`);
  ok('الكلمة الأخيرة', await a.until('S.phase==="last"'));
  await heard('الكلمة الأخيرة: المتهم وحده', (s, l) => s === at('mafia') && l !== s);
  await a.shot('m10-last');
  ok('القرار', await a.until('S.phase==="out"', 25000));
  await wait(2700); await a.shot('m11-eject'); await wait(2000); await a.shot('m11-eject2');
  ok('كُشف دوره للكل', (await Promise.all(P.map((p) => p.ev('return S.round.out.role')))).every((r) => r === 'mafia'));
  ok('الليلة الثانية', await a.until('S.phase==="night"&&S.round.day===2', 12000));
  await wait(2800);
  const last = roles.lastIndexOf('mafia');
  if (last !== at('mafia')) {
    await sn.shot('m12-sniper');
    await sn.ev(`document.querySelector('.tile[data-id="${ids[last]}"]').click()`);
    const target = ids.find((id, i) => i !== victim && !is(i, 'mafia') && !is(i, 'doctor'));
    await P[last].ev(`say('pick',{id:'${target}'})`);
    await doc.ev(`say('pick',{id:'${target}'})`);
    await sh.ev(`say('pick',{id:'${ids[last]}'})`);
  }
  ok('القناص أنهى اللعبة وفازت المدينة', await a.until('S.phase==="end"&&S.round.win==="town"', 24000));
  await wait(2500); await a.shot('m13-win'); await wait(3200); await a.shot('m13-end'); await phone.shot('m13-end-phone');
  await heard('النهاية: الكل يسمع الكل', () => true);
  await a.ev(`document.querySelector('.nextup [data-m=mafia]').click()`);
  ok('لعبة ثانية مباشرة', await phone.until('S.phase==="roles"&&S.me.alive'));
  ok('بلا أخطاء في المتصفحات', !errors.length, errors.join('\n').slice(0, 800));
});
