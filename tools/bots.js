'use strict';
/** لاعبون آليون للتجربة وحدك:  node tools/bots.js ABCDE [العدد=4] [http://localhost:7880]  */
const { WebSocket } = require('ws');
const [code, n = '4', base = 'http://localhost:7880'] = process.argv.slice(2);
if (!code) { console.log('اكتب رمز الروم بعد الأمر.'); process.exit(1); }
const NAMES = ['سامي', 'ليان', 'كرم', 'نور', 'هادي', 'رنا', 'مجد', 'تالا', 'يوسف', 'جود', 'ديما'];
const WORDS = ['بطاطا', 'أكيد البحر', 'ما بعرف والله', 'النوم', 'أخوي الصغير', 'شوكولاتة', 'أضحك وأهرب'];
const any = (a) => a[Math.floor(Math.random() * a.length)];
NAMES.slice(0, +n).forEach((name, i) => setTimeout(() => {
  const ws = new WebSocket(base.replace(/^http/, 'ws'));
  const say = (type, payload = {}) => ws.readyState === 1 && ws.send(JSON.stringify({ type, payload }));
  let last = '';
  ws.on('open', () => say('join', { device: require('crypto').randomBytes(16).toString('hex'), code, name, look: i * 7 }));
  ws.on('close', () => process.exit(0));
  ws.on('message', (raw, bin) => {
    if (bin) return;
    const { type, payload: s } = JSON.parse(raw);
    if (type === 'fail') console.log(name, s.text);
    if (type !== 'state') return;
    if (s.me.check || s.me.afk) say('here');
    const key = s.phase + (s.round ? s.round.id : '');
    if (key === last || !s.me.in) return;
    last = key;
    const mates = s.players.filter((p) => p.in && p.id !== s.me.id);
    setTimeout(() => {
      if (s.phase === 'write') say('answer', { round: s.round.id, id: any(mates).id, text: s.round.type === 'num' ? String(1 + Math.floor(Math.random() * 20)) : any(WORDS) });
      if (s.phase === 'talk') setTimeout(() => say('ready', { on: true }), 4000);
      if (s.phase === 'vote') say('vote', { id: any(mates).id });
    }, 1000 + Math.random() * 3000);
  });
}, i * 120));
