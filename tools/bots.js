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
  ws.on('open', () => say('join', { device: require('crypto').randomBytes(16).toString('hex'), code, name, look: 1000 + i * 8 }));
  ws.on('close', () => process.exit(0));
  ws.on('message', (raw, bin) => {
    if (bin) return;
    const { type, payload: s } = JSON.parse(raw);
    if (type === 'fail') console.log(name, s.text);
    if (type !== 'state') return;
    if (s.me.check || s.me.afk) say('here');
    if (s.phase === 'act' && s.me.in && s.round.star !== s.me.id && s.round.judge !== s.me.id && Math.random() < 0.2) setTimeout(() => say('guess', { text: any(WORDS) }), 1500);
    const key = s.phase + s.turn + (s.round ? s.round.id + s.round.day : '');
    if (key === last || !s.me.in) return;
    last = key;
    const mates = s.players.filter((p) => p.in && p.alive !== false && p.id !== s.me.id);
    if (s.mode === 'mafia' && !s.me.alive) return;
    setTimeout(() => {
      if (s.phase === 'write') say('answer', { round: s.round.id, id: any(mates).id, text: s.round.type === 'num' ? String(1 + Math.floor(Math.random() * 20)) : any(WORDS) });
      if (s.phase === 'talk') setTimeout(() => say('ready', { on: true }), 4000);
      if (s.phase === 'night' && s.me.targets && s.me.targets.length) say('pick', { id: s.round.picks.length ? s.round.picks[0].to : any(s.me.targets) });
      if (s.turn === s.me.id || s.phase === 'last') setTimeout(() => say('pass'), 3000);
      if (s.phase === 'vote') say('vote', { id: s.mode === 'quip' ? any(s.round.answers.filter((a) => a.k !== s.me.own)).k : any(mates).id });
      if (s.phase === 'guess' && s.me.options.length) say('guess', { text: any(s.me.options) });
      if (s.phase === 'end') say('wish', { mode: any(['odd', 'quip', 'who', 'taboo', 'spy']) });
    }, 1000 + Math.random() * 3000);
  });
}, i * 120));
