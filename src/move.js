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

const api = { BOOT, moving: false, until: 0, peer: 0 };
const pack = () => zlib.gzipSync(v8.serialize({ at: Date.now(), rooms: [...game.rooms.values()].map((r) => ({ ...r, out: [], waiting: [] })) }), { level: 1 });
/** يعود كل واحد إلى مقعده حين يتصل متصفحه من جديد، وتبدأ مهلة غيابه من الآن. */
function unpack(buf) {
  const now = Date.now();
  const d = v8.deserialize(zlib.gunzipSync(buf));
  // نسخة أقدم كانت ترسل القائمة وحدها
  const { at, rooms } = Array.isArray(d) ? { at: now, rooms: d } : d;
  for (const room of rooms) {
    if (game.rooms.has(room.code)) continue;
    game.adopt(room);
    game.freeze(room, at);
    for (const p of room.players) { if (p.connected) Object.assign(p, { goneAt: now, hold: now + 8000 }); p.connected = false; }
    game.rooms.set(room.code, room);
  }
}

const boot = () => fetch(`${URL_}/_boot`, { signal: AbortSignal.timeout(5000) }).then((r) => r.json()).catch(() => ({}));
/** هل ننتظر غرف من نسخة سابقة ما زالت تعمل؟ */
/** back: لاعب معه مقعد، فننتظر رومه حتى لو فُتح بعد أن بدأت هذه النسخة. */
api.expecting = (back) => Date.now() < (back ? Math.max(api.until, api.peer) : api.until);
api.listen = async () => {
  if (!KEY || !URL_) return;
  const b = await boot();
  if (!b.boot || b.boot === BOOT) return;
  api.peer = Date.now() + 4 * 60_000;
  if (b.courts) api.until = api.peer;
};

/** يسلّم الغرف إن كان الرابط العام يصل إلى نسخة أخرى. close يغلق الاتصالات ليعود أصحابها إلى النسخة الجديدة. */
api.handoff = async (close) => {
  if (!KEY || !URL_ || api.moving || !game.rooms.size) return false;
  const b = await boot();
  if (!b.boot || b.boot === BOOT || api.moving) return false;
  api.moving = true; // من هنا لا يتغير شيء حتى يصل كل شيء
  const body = pack();
  const at = String(Date.now());
  const ok = await fetch(`${URL_}/_handoff`, { method: 'POST', body, headers: { 'x-at': at, 'x-from': BOOT, 'x-sig': sign(at, body) }, signal: AbortSignal.timeout(15_000) })
    .then((r) => r.ok).catch(() => false);
  if (!ok) { api.moving = false; return false; }
  game.rooms.clear();
  close();
  console.log('سُلّمت الغرف إلى النسخة الجديدة');
  return true;
};
api.receive = (req, res, done) => {
  const say = (code) => { res.writeHead(code, { 'Content-Type': 'text/plain' }); res.end(String(code)); };
  if (!KEY) return say(404);
  const { 'x-at': at = '', 'x-from': from = '', 'x-sig': sig = '' } = req.headers;
  if (from === BOOT || Math.abs(Date.now() - at) > 60_000) return say(409);
  const parts = [];
  let size = 0;
  req.on('data', (c) => { size += c.length; if (size > MAX) req.destroy(); else parts.push(c); });
  req.on('end', () => {
    const body = Buffer.concat(parts);
    if (!same(String(sig), sign(at, body))) return say(403);
    try { unpack(body); } catch (e) { console.error('handoff', e); return say(500); }
    api.until = api.peer = 0;
    say(200);
    done();
  });
};
/** عند طلب الإيقاف: نحاول التسليم حتى تنتهي المهلة. */
api.stop = async (close) => {
  for (let i = 0; KEY && i < 24 && game.rooms.size; i++) { if (await api.handoff(close)) break; await wait(1000); }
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
