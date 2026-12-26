'use strict';
/** تحديث حقيقي بسيرفرين خلف رابط واحد يتبدل كما يفعل Render. لا أحد يجوز أن يبقى معلّقًا. */
const test = require('node:test');
const assert = require('node:assert');
const crypto = require('crypto');
const net = require('net');
const path = require('path');
const { spawn } = require('child_process');
const WebSocket = require('ws');

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const device = () => crypto.randomBytes(16).toString('hex');
let port = 17900;

async function world(t) {
  const front = port++;
  const base = `http://127.0.0.1:${front}`;
  const w = { base, target: 0, procs: [] };
  const conns = new Set();
  const proxy = net.createServer((c) => {
    const up = net.connect(w.target, '127.0.0.1');
    c.once('data', (d) => { if (/upgrade: websocket/i.test(d.toString('latin1'))) conns.delete(c); });
    conns.add(c);
    c.pipe(up).pipe(c);
    for (const [x, y] of [[c, up], [up, c]]) { x.on('error', () => y.destroy()); x.on('close', () => { conns.delete(c); y.destroy(); }); }
  }).listen(front, '127.0.0.1');
  w.run = async () => {
    const p = port++;
    const child = spawn(process.execPath, [path.join(__dirname, '..', 'server.js')], { stdio: 'ignore', env: { ...process.env, SNAP: '', PORT: p, RENDER_EXTERNAL_URL: base, HANDOFF_KEY: 'local-test-only' } });
    w.procs.push(child);
    if (!w.target) w.target = p;
    for (let i = 0; i < 80; i++) { if (await fetch(`http://127.0.0.1:${p}/healthz`).then((r) => r.ok).catch(() => false)) break; await sleep(100); }
    await sleep(700);
    return { port: p, child };
  };
  w.cut = (s) => { w.target = s.port; for (const c of conns) c.destroy(); };
  w.join = (type, payload) => new Promise((resolve, reject) => {
    const ws = new WebSocket(base.replace('http', 'ws'));
    const c = { ws, got: [], closed: 0 };
    ws.on('message', (d, bin) => { if (!bin) c.got.push(JSON.parse(d)); });
    ws.on('close', (code) => { c.closed = code; });
    ws.on('error', reject);
    ws.on('open', () => { ws.send(JSON.stringify({ type, payload: { name: 'سلمى', device: device(), ...payload } })); resolve(c); });
  });
  t.after(() => { for (const p of w.procs) p.kill('SIGKILL'); proxy.close(); for (const c of conns) c.destroy(); });
  return w;
}
/** ينتظر رسالة من نوع معيّن، ويرجع كم أخذت. */
async function until(fn, ms) {
  const t0 = Date.now();
  while (Date.now() - t0 < ms) { const v = fn(); if (v) return { v, took: Date.now() - t0 }; await sleep(25); }
  return null;
}
const msg = (c, type) => () => c.got.find((m) => m.type === type);

test('مقعد قديم لروم أُغلق: السيرفر الجديد لا يتجمد، والجواب فوري', { timeout: 40_000 }, async (t) => {
  const w = await world(t);
  await w.run();
  w.cut(await w.run());
  const c = await w.join('join', { code: 'ZZZZZ', token: 'x'.repeat(32) });
  await sleep(1500);
  assert.ok(await fetch(`${w.base}/healthz`, { signal: AbortSignal.timeout(3000) }).then((r) => r.ok).catch(() => false), 'السيرفر متجمد');
  assert.ok(await until(msg(c, 'fail'), 4000), 'لم يصل جواب');
  c.ws.terminate();
});

test('الكل أعاد فتح صفحته وقت التحديث: الروم يصل خلال ثوانٍ', { timeout: 40_000 }, async (t) => {
  const w = await world(t);
  await w.run();
  const a = await w.join('create', { mode: 'quip' });
  const { v } = await until(msg(a, 'joined'), 3000);
  const next = await w.run();
  a.ws.terminate();
  await sleep(300);
  w.cut(next);
  const b = await w.join('join', v.payload);
  const r = await until(msg(b, 'state'), 6000);
  assert.ok(r, 'بقي معلّقًا خارج الروم');
  t.diagnostic(`رجع خلال ${r.took}ms`);
  b.ws.terminate();
});

test('روم مفتوح: ينتقل بسرعة ومرة واحدة', { timeout: 40_000 }, async (t) => {
  const w = await world(t);
  await w.run();
  const a = await w.join('create', { mode: 'quip' });
  const { v } = await until(msg(a, 'joined'), 3000);
  const next = await w.run();
  assert.ok(await until(msg(a, 'soon'), 2000), 'لم يصل التنبيه قبل التبديل');
  w.cut(next);
  const r = await until(() => a.closed, 4000);
  assert.ok(r, 'النسخة القديمة تأخرت بالتسليم');
  assert.equal(r.v, 4001);
  t.diagnostic(`سُلّم خلال ${r.took}ms`);
  const b = await w.join('join', v.payload);
  assert.ok(await until(msg(b, 'state'), 1500));
  b.ws.terminate();
});

test('النسخة القديمة ماتت قبل التسليم: ينتهي الانتظار بجواب واضح', { timeout: 60_000 }, async (t) => {
  const w = await world(t);
  const old = await w.run();
  const a = await w.join('create', { mode: 'quip' });
  const { v } = await until(msg(a, 'joined'), 3000);
  const next = await w.run();
  old.child.kill('SIGKILL');
  w.cut(next);
  const b = await w.join('join', v.payload);
  assert.ok(await until(msg(b, 'note'), 2000));
  assert.ok(await until(msg(b, 'fail'), 24_000), 'انتظار بلا نهاية');
  b.ws.terminate();
});
