'use strict';
/**
 * نقل الغرف المفتوحة دون إنهائها:
 * - تحديث الموقع: النسخة القديمة تسلّم الغرف للنسخة الجديدة عبر الرابط العام، موقّعة بـ HANDOFF_KEY.
 * - إعادة تشغيل أو عطل: تُحفظ في ملف SNAP وتُسترجع منه (انظر run.js).
 */
const crypto = require('crypto');
const fs = require('fs');
const v8 = require('v8');
const zlib = require('zlib');
const game = require('./game');

const BOOT = crypto.randomBytes(6).toString('hex');
const KEY = process.env.HANDOFF_KEY || '';
const URL_ = (process.env.RENDER_EXTERNAL_URL || '').replace(/\/$/, '');
const SNAP = process.env.SNAP || '';
const MAX = 90 * 1024 * 1024;
const sign = (at, body) => crypto.createHmac('sha256', KEY).update(`${at}.`).update(body).digest('hex');
const same = (a, b) => a.length === b.length && crypto.timingSafeEqual(Buffer.from(a), Buffer.from(b));
const wait = (ms) => new Promise((r) => setTimeout(r, ms));

/**
 * moving: سلّمنا أو نسلّم الآن. peer: حتى متى ننتظر النسخة السابقة، وfrom بصمتها.
 * heir: حتى متى نراقب الرابط بسرعة لأن نسخة جديدة أخبرتنا أنها قادمة.
 */
const api = { BOOT, moving: false, peer: 0, from: '', heir: 0 };
const pack = () => zlib.gzipSync(v8.serialize({ at: Date.now(), rooms: [...game.rooms.values()].map((r) => ({ ...r, out: [], waiting: [] })) }), { level: 1 });
/** يعود كل واحد إلى مقعده حين يتصل متصفحه من جديد، وتبدأ مهلة غيابه من الآن. */
function unpack(buf) {
  const now = Date.now();
  const d = v8.deserialize(zlib.gunzipSync(buf));
  // نسخة أقدم كانت ترسل القائمة وحدها
  const { at, rooms } = Array.isArray(d) ? { at: now, rooms: d } : d;
  for (const room of rooms) {
    if (game.rooms.has(room.code)) continue;
    // روم واحد تالف لا يمنع وصول الباقي
    try {
      game.adopt(room);
      game.freeze(room, at);
      for (const p of room.players) { if (p.connected) Object.assign(p, { goneAt: now, hold: now + 8000 }); p.connected = false; }
      game.rooms.set(room.code, room);
    } catch (e) { console.error('room', room && room.code, e); }
  }
}

// اتصال جديد كل مرة: الاتصال المحفوظ قد يبقى موصولًا بالنسخة القديمة بعد أن يتبدل الرابط
const boot = () => fetch(`${URL_}/_boot`, { headers: { connection: 'close' }, signal: AbortSignal.timeout(4000) }).then((r) => r.json()).catch(() => ({}));
const post = (to, body, ms) => {
  const at = String(Date.now());
  return fetch(URL_ + to, { method: 'POST', body, headers: { connection: 'close', 'x-at': at, 'x-from': BOOT, 'x-sig': sign(at, body) }, signal: AbortSignal.timeout(ms) }).then((r) => r.ok).catch(() => false);
};
/** هل ما زالت نسخة سابقة تعمل ولم تسلّمنا غرفها؟ */
api.expecting = () => Date.now() < api.peer;
/** عند البداية: نعرف النسخة السابقة ونخبرها أننا قادمون، فتسلّم لحظة تبدّل الرابط. */
api.listen = async () => {
  if (!KEY || !URL_) return;
  for (let i = 0; i < 6; i++) {
    const b = await boot();
    if (b.boot === BOOT) return;
    if (b.boot) {
      api.from = b.boot;
      api.peer = Date.now() + 4 * 60_000;
      for (let k = 0; k < 3 && !(await post('/_heir', BOOT, 4000)); k++) await wait(500);
      return;
    }
    await wait(1000);
  }
};

/** يسلّم الغرف إن كان الرابط العام يصل إلى نسخة أخرى. close يغلق الاتصالات ليعود أصحابها إلى النسخة الجديدة. */
let asking = false;
api.handoff = async (close, failed) => {
  const heir = Date.now() < api.heir;
  // حتى بلا غرف نخبر النسخة الجديدة أننا انتهينا، فلا ينتظر أحد عندها شيئًا لن يأتي
  if (!KEY || !URL_ || api.moving || asking || !(game.rooms.size || heir)) return false;
  asking = true;
  const b = await boot();
  asking = false;
  if (!b.boot || b.boot === BOOT || api.moving) return false;
  api.moving = true; // من هنا لا يتغير شيء حتى يصل كل شيء
  let ok = false;
  try { ok = await post('/_handoff', pack(), 10_000); } catch (e) { console.error('handoff', e); }
  if (!ok) { api.moving = false; if (failed) failed(); return false; }
  game.rooms.clear();
  close();
  console.log('سُلّمت الغرف إلى النسخة الجديدة');
  return true;
};
/** نراقب الرابط كل نصف ثانية حين نعرف أن نسخة جديدة قادمة، وإلا كل 10 ثوانٍ ما دام في الروم أحد. */
let turn = 0;
api.watch = (busy, close, failed) => { if (Date.now() < api.heir || (++turn % 20 === 0 && busy)) api.handoff(close, failed); };

/** يقرأ الطلب ويتأكد أنه من نسخة أخرى من الموقع نفسه. */
function signed(req, res, then) {
  const say = (code) => { res.writeHead(code, { 'Content-Type': 'text/plain', Connection: 'close' }); res.end(String(code)); };
  if (!KEY) return say(404);
  const { 'x-at': at = '', 'x-from': from = '', 'x-sig': sig = '' } = req.headers;
  if (from === BOOT || !(Math.abs(Date.now() - at) < 60_000)) return say(409);
  const parts = [];
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size > MAX) req.destroy(); else parts.push(c); });
  req.on('end', () => {
    const body = Buffer.concat(parts);
    if (!same(String(sig), sign(at, body))) return say(403);
    then(body, from, say);
  });
}
api.heirs = (req, res, soon) => signed(req, res, (body, from, say) => { api.heir = Date.now() + 5 * 60_000; say(200); soon(); });
api.receive = (req, res, done) => signed(req, res, (body, from, say) => {
  try { unpack(body); } catch (e) { console.error('handoff', e); return say(500); }
  if (!api.from || from === api.from) api.peer = 0;
  say(200);
  done();
});
/** عند طلب الإيقاف: نحاول التسليم حتى تنتهي المهلة. */
api.stop = async (close) => {
  for (let i = 0; KEY && i < 60 && !api.moving && game.rooms.size; i++) { if (await api.handoff(close)) break; await wait(400); }
  for (let i = 0; i < 25 && api.moving && game.rooms.size; i++) await wait(400); // تسليم بدأ قبل أمر الإيقاف
  await wait(300);
  process.exit(0);
};

// ------------------------------------------------------------------ ملف الحفظ

let saved = false;
let busy = false;
api.save = async () => {
  if (!SNAP || api.moving || busy || (!game.rooms.size && !saved)) return;
  busy = true;
  try {
    await fs.promises.writeFile(`${SNAP}.tmp`, pack());
    await fs.promises.rename(`${SNAP}.tmp`, SNAP);
    saved = game.rooms.size > 0;
  } catch (e) { console.error('snap', e); }
  busy = false;
};
api.load = () => {
  if (!SNAP) return;
  try { if (Date.now() - fs.statSync(SNAP).mtimeMs < 5 * 60_000) unpack(fs.readFileSync(SNAP)); } catch (e) { if (e.code !== 'ENOENT') console.error('snap', e); }
};
/** إعادة تشغيل فورية: تعمل فقط تحت run.js لأنه هو من يعيد الخادم. */
api.restart = (close) => {
  if (!SNAP) return false;
  api.moving = true;
  fs.writeFileSync(SNAP, pack());
  close();
  setTimeout(() => process.exit(0), 250);
  return true;
};

module.exports = api;
