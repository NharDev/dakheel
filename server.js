'use strict';
/** سيرفر مين الدخيل: ملفات الواجهة + WebSocket للحالة وللصوت. المنفذ 7880 أو PORT. */
const http = require('http');
const fs = require('fs');
const path = require('path');
const zlib = require('zlib');
const { WebSocketServer } = require('ws');
const crypto = require('crypto');
const game = require('./src/game');
const move = require('./src/move');
const gifs = require('./src/gifs');

const gzip = require('util').promisify(zlib.gzip);

const PORT = Number(process.env.PORT || 7880);
const PUBLIC = path.join(__dirname, 'public');
const TYPES = {
  '.html': 'text/html; charset=utf-8', '.css': 'text/css; charset=utf-8', '.js': 'text/javascript; charset=utf-8',
  '.svg': 'image/svg+xml', '.png': 'image/png', '.webp': 'image/webp', '.txt': 'text/plain; charset=utf-8', '.xml': 'application/xml; charset=utf-8', '.json': 'application/json', '.wasm': 'application/wasm', '.mp4': 'video/mp4', '.m4a': 'audio/mp4'
};
// بصمة مفتاح الأدمن فقط. المفتاح نفسه في متصفح صاحب الموقع وحده.
const ADMIN = process.env.ADMIN_HASH || '184067b84cb584a7a445f5bc145e37c7718d7cfa8a7f9434a1f50176309bbbe2';
const isAdmin = (key) => crypto.timingSafeEqual(crypto.createHash('sha256').update(String(key || '')).digest(), Buffer.from(ADMIN, 'hex'));
/** يتغير مع كل تحديث للواجهة، فيعرف المتصفح القديم أن هناك نسخة أحدث. */
const FACTS = { PHASES: game.PHASES, MODES: game.MODES, GROUPS: game.GROUPS, DEFS: game.DEFS, PLAN_MAX: game.PLAN_MAX, OPTS: game.OPTS, FLAGS: game.FLAGS, ROLES: game.ROLES, TEAMS: game.TEAMS, CATS: game.CATS, CLIPS: game.CLIPS, MAX: game.MAX };
const BUILD = ['js', 'css'].flatMap((d) => fs.readdirSync(path.join(PUBLIC, d)).sort().map((f) => `${d}/${f}`)).concat('index.html')
  .reduce((h, f) => h.update(fs.readFileSync(path.join(PUBLIC, f))), crypto.createHash('md5').update(JSON.stringify(FACTS))).digest('hex').slice(0, 10);
/** كل ملف له رقم من محتواه، فالتحديث ينزّل ما تغيّر فقط والباقي من ذاكرة المتصفح. */
const TAG = new Map();
const tagOf = (url) => {
  if (!TAG.has(url)) { let t = BUILD; try { t = crypto.createHash('md5').update(fs.readFileSync(path.join(PUBLIC, url))).digest('hex').slice(0, 10); } catch { /* catalog.js يولّده السيرفر */ } TAG.set(url, t); }
  return TAG.get(url);
};
const PAGE = Buffer.from(fs.readFileSync(path.join(PUBLIC, 'index.html'), 'utf8').replace(/(src|href)="(\/(?:js|css)\/[\w.-]+)"/g, (_, a, f) => `${a}="${f}?v=${tagOf(f)}"`));
const FOREVER = { 'Cache-Control': 'public, max-age=31536000, immutable' };
const CATALOG = `window.CATALOG=${JSON.stringify({ BUILD, ...FACTS })};`;

function send(res, status, type, body, extra) {
  res.writeHead(status, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Referrer-Policy': 'same-origin', 'Cache-Control': 'no-cache', ...extra });
  res.end(body);
}
function origin(req) {
  const host = /^[\w.-]+(:\d+)?$/.test(req.headers.host || '') ? req.headers.host : 'localhost';
  return `${/^(localhost|127\.)/.test(host) ? 'http' : 'https'}://${host}`;
}

const server = http.createServer((req, res) => {
  if (req.method === 'POST' && req.url === '/_handoff') return move.receive(req, res, unpark);
  if (req.method === 'POST' && req.url === '/_heir') return move.heirs(req, res, soon);
  if (req.method === 'POST' && req.url.startsWith('/v/')) return upload(req, res);
  if (req.method !== 'GET' && req.method !== 'HEAD') return send(res, 405, TYPES['.txt'], 'Method Not Allowed');
  let url;
  try { url = decodeURIComponent(req.url.split('?')[0]); } catch { return send(res, 400, TYPES['.txt'], 'Bad Request'); }
  if (url === '/healthz') return send(res, 200, TYPES['.json'], JSON.stringify({ ok: true, courts: game.rooms.size, now: Date.now() }));
  if (url === '/_boot') return send(res, 200, TYPES['.json'], JSON.stringify({ boot: move.BOOT, courts: game.rooms.size, build: BUILD, moving: move.moving }), { 'Cache-Control': 'no-store', Connection: 'close' });
  const pic = /^\/p\/([A-Z0-9]{5})\/([a-f0-9]{10})\/([a-f0-9]{8})$/.exec(url);
  if (pic) {
    const p = (game.rooms.get(pic[1]) || { players: [] }).players.find((x) => x.id === pic[2]);
    if (!p || !p.pic) return send(res, 404, TYPES['.txt'], 'غير موجود');
    return send(res, 200, p.pic.type, p.pic.data, { 'Cache-Control': 'private, max-age=86400' });
  }
  const sketch = /^\/d\/([A-Z0-9]{5})\/([a-f0-9]{8})\.svg$/.exec(url);
  if (sketch) { const body = game.art(sketch[1], sketch[2]); return body ? send(res, 200, TYPES['.svg'], body, { 'Cache-Control': 'private, max-age=86400' }) : send(res, 404, TYPES['.txt'], 'غير موجود'); }
  const take = /^\/v\/([A-Z0-9]{5})\/([a-f0-9]{8})$/.exec(url);
  if (take) { const body = game.pcm(take[1], take[2]); return body ? send(res, 200, 'application/octet-stream', body, { 'Cache-Control': 'private, max-age=86400' }) : send(res, 404, TYPES['.txt'], 'غير موجود'); }
  if (url === '/js/catalog.js') return send(res, 200, TYPES['.js'], CATALOG, fresh(req, BUILD));
  if (url === '/robots.txt') return send(res, 200, TYPES['.txt'], `User-agent: *\nDisallow: /s/\nSitemap: ${origin(req)}/sitemap.xml\n`);
  if (url === '/sitemap.xml') return send(res, 200, TYPES['.xml'], `<?xml version="1.0" encoding="UTF-8"?><urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9"><url><loc>${origin(req)}/</loc></url></urlset>`);

  if (url === '/' || url === '/index.html' || /^\/s\/[A-Za-z0-9]{1,8}\/?$/.test(url)) return send(res, 200, TYPES['.html'], PAGE);
  const file = path.join(PUBLIC, url);
  if (url.includes('\0') || !file.startsWith(PUBLIC + path.sep)) return send(res, 404, TYPES['.txt'], 'غير موجود');
  serveFile(req, res, file, /^\/(vendor|pfp|dub)\//.test(url) ? FOREVER : /^\/(js|css)\/[\w.-]+$/.test(url) && req.url.includes('?v=') ? fresh(req, tagOf(url)) : {});
});
/** يُحفظ للأبد فقط إذا كان الرقم المطلوب هو رقم ملفنا: وقت التبديل قد يصل طلب النسخة الجديدة إلى القديمة. */
function fresh(req, tag) { const v = /\?v=([a-f0-9]+)$/.exec(req.url); return v ? (v[1] === tag ? FOREVER : { 'Cache-Control': 'no-store' }) : {}; }

/** الفيديو والصوت: سفاري لا يشغّلهما إلا إذا رد السيرفر على طلب جزء من الملف. */
function media(req, res, file, size, type, extra) {
  const m = /^bytes=(\d*)-(\d*)$/.exec(req.headers.range || '');
  let from = 0;
  let to = size - 1;
  if (m && (m[1] || m[2])) {
    if (m[1]) { from = +m[1]; if (m[2]) to = Math.min(to, +m[2]); } else from = Math.max(0, size - m[2]);
    if (from > to) { res.writeHead(416, { 'Content-Range': `bytes */${size}` }); return res.end(); }
  }
  res.writeHead(m ? 206 : 200, { 'Content-Type': type, 'X-Content-Type-Options': 'nosniff', 'Accept-Ranges': 'bytes', 'Content-Length': to - from + 1, ...(m ? { 'Content-Range': `bytes ${from}-${to}/${size}` } : {}), ...extra });
  if (req.method === 'HEAD') return res.end();
  const s = fs.createReadStream(file, { start: from, end: to });
  s.on('error', () => res.destroy());
  res.on('close', () => s.destroy());
  return s.pipe(res);
}

/** الضغط مرة واحدة لكل ملف وخارج الخيط الرئيسي: ضغط ملف كبير مع كل طلب كان سيوقف الصوت عن كل الغرف. */
const packed = new Map(); // الملف -> { mtime, body: وعد }
async function serveFile(req, res, file, extra) {
  try {
    const { mtimeMs, size } = await fs.promises.stat(file);
    const ext = path.extname(file);
    const type = TYPES[ext] || 'application/octet-stream';
    if (ext === '.mp4' || ext === '.m4a') return media(req, res, file, size, type, extra);
    if (ext === '.gz' || ext === '.png' || ext === '.webp' || !/\bgzip\b/.test(req.headers['accept-encoding'] || '')) return send(res, 200, type, await fs.promises.readFile(file), extra);
    let p = packed.get(file);
    if (!p || p.mtime !== mtimeMs) packed.set(file, p = { mtime: mtimeMs, body: fs.promises.readFile(file).then(gzip) });
    send(res, 200, type, await p.body, { ...extra, 'Content-Encoding': 'gzip', Vary: 'Accept-Encoding' });
  } catch {
    packed.delete(file);
    send(res, 404, TYPES['.txt'], 'غير موجود');
  }
}

// ------------------------------------------------------------------ الاتصالات

const sockets = new Map(); // code -> Map(playerId -> ws)
const door = new Map(); // رقم طلب الدخول -> ws ينتظر موافقة المضيف
const socketsOf = (room) => sockets.get(room.code) || new Map();
const tell = (ws, type, payload) => { if (ws && ws.readyState === 1) ws.send(JSON.stringify({ type, payload })); };

/** يرسل ما تجمّع من أحداث، ثم الحالة الجديدة لكل شخص بما يحق له أن يراه. */
function flush(room, stateChanged) {
  const map = socketsOf(room);
  for (const { type, payload, only } of room.out.splice(0)) {
    if (type === '_door') {
      const ws = door.get(payload.id);
      door.delete(payload.id);
      if (ws) ws.waiting = null;
      if (!payload.player) tell(ws, 'refused', { text: payload.text });
      else if (ws && ws.readyState === 1) attach(ws, room, payload.player);
      else game.leave(room, payload.player);
      continue;
    }
    if (typeof only === 'string') {
      const ws = map.get(only);
      tell(ws, type, payload);
      if (type === 'kicked' && ws) { map.delete(only); ws.room = ws.player = null; }
    } else {
      for (const ws of map.values()) if (!only || only(ws.player)) tell(ws, type, payload);
    }
  }
  if (stateChanged) for (const ws of map.values()) tell(ws, 'state', game.view(room, ws.player));
}

/** keep: عاد من الصفحة نفسها، فاتصالاته الصوتية المباشرة ما زالت حية ولا نطلب من أحد إعادتها. */
function attach(ws, room, player, keep) {
  if (!sockets.has(room.code)) sockets.set(room.code, new Map());
  const map = sockets.get(room.code);
  ws.relay = new Set();
  for (const [id, other] of map) if (id !== player.id && !keep) { other.relay.delete(player.id); tell(other, 'peer_reset', { id: player.id }); }
  const old = map.get(player.id);
  if (old && old !== ws) { old.room = old.player = null; tell(old, 'replaced', {}); old.close(4000); }
  map.set(player.id, ws);
  ws.room = room;
  ws.player = player;
  tell(ws, 'joined', { code: room.code, token: player.token, build: BUILD, boot: move.BOOT, soon: Date.now() < move.heir });
  tell(ws, 'history', game.history(room, player));
  flush(room, true);
}
function leaveDoor(ws) {
  if (!ws.waiting) return;
  const { room, id } = ws.waiting;
  ws.waiting = null;
  door.delete(id);
  game.cancelWait(room, id);
  flush(room, true);
}
function detach(ws) {
  const { room, player } = ws;
  ws.room = ws.player = null;
  if (!room) return null;
  const map = socketsOf(room);
  if (map.get(player.id) !== ws) return null;
  map.delete(player.id);
  if (!map.size) sockets.delete(room.code);
  return { room, player };
}

/** دلو رموز: يسمح بدفعة ثم معدل ثابت. */
function bucket(size, rate) {
  let tokens = size;
  let at = Date.now();
  return () => {
    const t = Date.now();
    tokens = Math.min(size, tokens + ((t - at) / 1000) * rate);
    at = t;
    if (tokens < 1) return false;
    tokens -= 1;
    return true;
  };
}

/** تسجيل الدوبلاج: بايتات خام، وصاحبها يُعرف برمز مقعده. 503 تعني أعد المحاولة بعد لحظة. */
const uploads = new WeakMap();
function upload(req, res) {
  const m = /^\/v\/([A-Z0-9]{5})\/([\w-]{1,40})\/(\d{1,3})$/.exec(req.url);
  const no = (code, text) => { req.resume(); return send(res, code, TYPES['.txt'], text); };
  if (move.moving) return no(503, 'الموقع يتحدّث الآن.');
  const room = m && game.rooms.get(m[1]);
  const seat = String(req.headers['x-seat'] || '');
  const player = room && seat && room.players.find((p) => p.token === seat);
  if (!player) return no(404, 'غير موجود');
  if (!uploads.has(player)) uploads.set(player, bucket(12, 1));
  if (!uploads.get(player)()) return no(429, 'مهلًا قليلًا.');
  const parts = [];
  let size = 0;
  req.on('data', (b) => { size += b.length; if (size > 4_000_000) req.destroy(); else parts.push(b); });
  req.on('error', () => {});
  return req.on('end', () => {
    if (move.moving) return send(res, 503, TYPES['.txt'], 'الموقع يتحدّث الآن.');
    const r = game.act(room, player, 'take', { round: m[2], n: +m[3], mark: String(req.headers['x-take'] || ''), pcm: Buffer.concat(parts) });
    if (!r || r.error) return send(res, 400, TYPES['.txt'], (r && r.error) || 'انتهى وقت التسجيل.');
    send(res, 200, TYPES['.txt'], 'ok');
    return flush(room, true);
  });
}

/** مقطع صوت: يمر فقط إذا كان للمتكلم حق الكلام الآن. */
function relayVoice(ws, data) {
  const { room, player } = ws;
  if (!room || !player.mic || data.length < 5 || data.length > 420 || !game.hears(room, player, player)) return;
  const frame = Buffer.allocUnsafe(data.length + 2);
  frame.writeUInt16LE(player.num & 0xffff, 0);
  data.copy(frame, 2);
  for (const other of socketsOf(room).values()) {
    if (other !== ws && ws.relay.has(other.player.id) && other.readyState === 1 && other.bufferedAmount < 48_000 && game.hears(room, player, other.player)) other.send(frame);
  }
}

const PARK_MS = 20_000; // أطول انتظار لأي شخص، ثم يصله جواب واضح
const parked = new Set(); // رسائل تنتظر: دخول لغرف في طريقها من النسخة السابقة، أو ما وصل أثناء التسليم
/** نأخذ القائمة كاملة أولًا: من يُعاد وضعه فيها أثناء المرور ينتظر المرة القادمة، وإلا دار السيرفر بلا نهاية. */
function unpark() {
  const list = [...parked];
  parked.clear();
  for (const x of list) if (x.ws.readyState === 1) { try { onMessage(x.ws, x.raw, x.at); } catch (e) { console.error('unpark', e); } }
}
/** ننبّه المتصفحات قبل التبديل: لحظته يقطع Render الاتصالات القديمة، وقد لا تصل إشارة الإغلاق إلا بعد 10 ثوانٍ. */
const soon = () => wss.clients.forEach((c) => tell(c, 'soon', {}));
const closeAll = () => wss.clients.forEach((c) => c.close(4001));

function onAdmin(ws, type, d) {
  if (type === 'admin') { ws.admin = isAdmin(d.key); return tell(ws, 'admin', { ok: ws.admin }); }
  if (!ws.admin) return undefined;
  if (type === 'admin_list') return tell(ws, 'admin_list', { rooms: game.adminList() });
  if (d.op === 'restart') return move.restart(closeAll) ? undefined : tell(ws, 'fail', { text: 'إعادة التشغيل متاحة على الموقع المنشور فقط.' });
  const targets = d.op === 'say' && !d.code ? [...game.rooms.values()] : [game.rooms.get(d.code)].filter(Boolean);
  if (!targets.length) return tell(ws, 'fail', { text: d.op === 'say' ? 'لا توجد غرف مفتوحة الآن.' : 'أُغلق هذا الروم.' });
  for (const room of targets) {
    const r = game.adminDo(room, d.op, d);
    if (r && r.error) tell(ws, 'fail', { text: r.error });
    else if (room === targets[0]) tell(ws, 'admin_ok', { text: 'تم.' });
    flush(room, !!(r && r.ok));
  }
  return tell(ws, 'admin_list', { rooms: game.adminList() });
}

function onMessage(ws, raw, at = Date.now()) {
  if (move.moving) { if (parked.size < 5000) parked.add({ ws, raw, at }); return; }
  const msg = JSON.parse(raw.toString());
  if (!msg || typeof msg.type !== 'string') return;
  const d = msg.payload && typeof msg.payload === 'object' ? msg.payload : {};
  if (msg.type === 'beat') return tell(ws, 'beat', {});
  if (msg.type === 'cancel_wait') return leaveDoor(ws);
  if (/^admin(_list|_do)?$/.test(msg.type)) return onAdmin(ws, msg.type, d);
  if (msg.type === 'join' && d.code && move.expecting() && Date.now() - at < PARK_MS && !game.rooms.has(String(d.code).toUpperCase())) {
    const again = [...parked].some((x) => x.ws === ws);
    parked.add({ ws, raw, at });
    return again ? undefined : tell(ws, 'note', { text: 'الموقع يتحدّث الآن، تدخل الروم خلال لحظات.', moving: true });
  }
  if (msg.type === 'create' || msg.type === 'join') {
    leaveDoor(ws);
    const r = msg.type === 'create' ? game.createRoom(d) : game.joinRoom(d);
    if (r.error) return tell(ws, 'fail', { text: r.error, code: r.code });
    if (ws.room) { const at = detach(ws); if (at && at.player !== r.player) { game.leave(at.room, at.player); flush(at.room, true); } }
    if (r.waiting) {
      ws.waiting = { room: r.room, id: r.waiting };
      door.set(r.waiting, ws);
      tell(ws, 'waiting', { code: r.room.code, n: r.room.players.length });
      return flush(r.room, true);
    }
    return attach(ws, r.room, r.player, r.returned && d.keep === true);
  }
  const { room, player } = ws;
  if (!room) return;
  if (msg.type === 'leave') {
    detach(ws);
    game.leave(room, player);
    return flush(room, true);
  }
  // تعارف جهازين لاتصال الصوت المباشر: نمرر الرسالة كما هي داخل الروم نفسها فقط
  if (msg.type === 'rtc') return tell(socketsOf(room).get(d.to), 'rtc', { from: player.id, data: d.data && typeof d.data === 'object' ? d.data : {} });
  if (msg.type === 'relay') { if (d.on === true && room.players.some((p) => p.id === d.to)) ws.relay.add(d.to); else ws.relay.delete(d.to); return; }
  if (msg.type === 'gifs') { gifs.search(d.q, d.at).then((r) => tell(ws, 'gifs', { ...r, tag: d.tag })); return; }
  const r = game.act(room, player, msg.type, d);
  if (r && r.error) tell(ws, 'fail', { text: r.error });
  flush(room, !!(r && r.ok));
}

const wss = new WebSocketServer({ server, maxPayload: 700 * 1024 });
wss.on('connection', (ws) => {
  if (wss.clients.size > 1500) return ws.close(1013);
  if (move.moving) return ws.close(4001); // سلّمنا الغرف، والمتصفح يعيد المحاولة حتى يصل النسخة الجديدة
  ws.pongAt = ws.pingAt = Date.now();
  ws.waiting = null;
  ws.admin = false;
  ws.room = ws.player = null;
  ws.relay = new Set();
  const rtcOk = bucket(600, 60);
  const textOk = bucket(30, 6);
  const voiceOk = bucket(60, 30);
  const inkOk = bucket(80, 25); // خطوط الرسم
  ws.on('error', () => ws.terminate());
  ws.on('pong', () => {
    ws.pongAt = Date.now();
    const rtt = ws.pongAt - ws.pingAt;
    setNet(ws, rtt < 180 ? 0 : rtt < 450 ? 1 : 2);
  });
  ws.on('message', (raw, isBinary) => {
    try {
      if (isBinary) { if (voiceOk()) relayVoice(ws, raw); return; }
      const head = raw.toString('utf8', 0, 20);
      if (!(/^\{"type":"(rtc|relay)"/.test(head) ? raw.length < 16_000 && rtcOk() : /^\{"type":"ink"/.test(head) ? raw.length < 4000 && inkOk() : textOk())) return;
      onMessage(ws, raw);
    } catch (e) {
      if (!(e instanceof SyntaxError)) console.error('WS', e);
    }
  });
  ws.on('close', () => {
    leaveDoor(ws);
    const at = detach(ws);
    if (!at) return;
    game.disconnect(at.room, at.player);
    flush(at.room, true);
  });
});

/** جودة اتصال الشخص كما يراها الخادم: 0 جيدة، 1 متوسطة، 2 ضعيفة. */
function setNet(ws, net) {
  if (!ws.player || ws.player.net === net) return;
  ws.player.net = net;
  flush(ws.room, true);
}

const timers = [
  setInterval(() => { if (!move.moving) for (const room of game.rooms.values()) { const c = game.tick(room); if (c || room.out.length) flush(room, c); } }, 1000),
  // نبض كل 8 ثوانٍ: من لا يرد 24 ثانية يُعد أوفلاين فعلًا، ولو بقي اتصاله مفتوحًا شكليًا
  setInterval(() => wss.clients.forEach((ws) => {
    const quiet = Date.now() - ws.pongAt;
    if (quiet > 24_000) return ws.terminate();
    if (quiet > 12_000) setNet(ws, 2);
    ws.pingAt = Date.now();
    ws.ping();
  }), 8000),
  setInterval(game.sweep, 5 * 60_000),
  setInterval(move.save, 10_000),
  setInterval(() => { if (parked.size && !move.moving && (!move.expecting() || [...parked].some((x) => Date.now() - x.at >= PARK_MS))) unpark(); }, 500),
  // بعد كل نشر يصبح الرابط العام عند النسخة الجديدة، فنسلّمها الغرف فورًا دون انتظار أمر الإيقاف
  setInterval(() => move.watch(sockets.size > 0, closeAll, unpark), 500)
];
server.on('close', () => timers.forEach(clearInterval));

if (require.main === module) {
  move.load();
  server.listen(PORT, () => { console.log(`مين الدخيل يعمل على http://localhost:${PORT}`); move.listen(); });
  process.on('SIGTERM', () => move.stop(closeAll));
}
module.exports = { server, wss };
