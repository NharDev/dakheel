'use strict';
/** متصفح حقيقي بمايك وهمي لاختبارات e2e. */
const { spawn } = require('child_process');
const fs = require('fs');
const os = require('os');
const path = require('path');
const { WebSocket } = require('ws');
const EDGE = ['C:/Program Files (x86)/Microsoft/Edge/Application/msedge.exe', 'C:/Program Files/Google/Chrome/Application/chrome.exe'].find(fs.existsSync);
const wait = (ms) => new Promise((r) => setTimeout(r, ms));
exports.open = (out, run) => {
let bad = 0;
const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'dk-'));
const proc = spawn(EDGE, ['--headless=new', '--remote-debugging-port=0', `--user-data-dir=${dir}`, '--use-fake-device-for-media-stream', ...(process.env.FAKE_WAV ? [`--use-file-for-fake-audio-capture=${process.env.FAKE_WAV}`] : []), '--use-fake-ui-for-media-stream', '--autoplay-policy=no-user-gesture-required', '--mute-audio', '--disable-background-timer-throttling', '--disable-renderer-backgrounding', '--disable-backgrounding-occluded-windows', '--no-first-run', 'about:blank'], { stdio: 'ignore' });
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
    /** ينظف ذاكرة الصفحة كما يفعل المتصفح وحده بعد مدة. */
    gc: () => cdp('HeapProfiler.collectGarbage', {}, s),
    async go(u) { await cdp('Page.navigate', { url: u }, s); await wait(1500); await p.until("document.readyState==='complete'&&typeof S!=='undefined'"); await wait(300); },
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
  await run({ page, ok, wait, errors });
})().catch((e) => { bad++; console.error(e); }).finally(() => { proc.kill(); setTimeout(() => { try { fs.rmSync(dir, { recursive: true, force: true }); } catch { /* يبقى مؤقتًا */ } process.exit(bad ? 1 : 0); }, 600); });
};
