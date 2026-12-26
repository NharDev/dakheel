'use strict';
/**
 * بحث GIF عبر Giphy. المفتاح في إعدادات الخادم (GIPHY_KEY) ولا يصل إلى المتصفح أبدًا.
 * المتصفح يأخذ أرقام الصور فقط، ويعرضها من خوادم Giphy.
 */
const KEY = process.env.GIPHY_KEY || '';
const API = process.env.GIPHY_API || 'https://api.giphy.com/v1/gifs';
const PER = 24;
const KEEP_MS = 30 * 60_000;
const cache = new Map(); // الطلب -> { at, body: وعد }

async function ask(q, at) {
  const p = new URLSearchParams({ api_key: KEY, limit: PER, offset: at, rating: 'pg', ...(q ? { q, lang: /[\u0600-\u06ff]/.test(q) ? 'ar' : 'en' } : {}) });
  const r = await fetch(`${API}/${q ? 'search' : 'trending'}?${p}`, { signal: AbortSignal.timeout(6000) });
  if (!r.ok) throw new Error(`giphy ${r.status}`);
  const d = await r.json();
  const list = d.data.filter((g) => /^[A-Za-z0-9]{8,40}$/.test(g.id)).map((g) => {
    const s = g.images.fixed_width || {};
    return { id: g.id, r: Math.min(2, Math.max(0.4, s.height / s.width || 1)), t: String(g.title || '').slice(0, 60) };
  });
  return { list, more: (d.pagination || {}).total_count > at + PER };
}
exports.search = async (word, offset) => {
  if (!KEY) return { off: true, list: [] };
  const q = String(word || '').trim().slice(0, 50).toLowerCase();
  const at = Number.isInteger(offset) && offset > 0 && offset < 500 ? offset : 0;
  const key = `${at}:${q}`;
  let hit = cache.get(key);
  if (!hit || Date.now() - hit.at > KEEP_MS) {
    if (cache.size > 300) cache.delete(cache.keys().next().value);
    cache.set(key, hit = { at: Date.now(), body: ask(q, at) });
  }
  try { return { q, at, ...await hit.body }; } catch (e) {
    cache.delete(key);
    console.error('gifs', e.message); // الرسالة بلا الرابط، فلا يظهر المفتاح في السجل
    return { q, at, list: [], fail: true };
  }
};
