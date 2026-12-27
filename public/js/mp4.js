/** يضيف مسار صوت إلى فيديو mp4 صامت دون إعادة ضغط الصورة، فيخرج الملف في لحظة وبنفس الجودة. */
const Mp4 = (() => {
  const u32 = (...n) => { const b = new Uint8Array(n.length * 4); const v = new DataView(b.buffer); n.forEach((x, i) => v.setUint32(i * 4, x)); return b; };
  const u16 = (...n) => { const b = new Uint8Array(n.length * 2); const v = new DataView(b.buffer); n.forEach((x, i) => v.setUint16(i * 2, x)); return b; };
  const str = (s) => Uint8Array.from(s, (c) => c.charCodeAt(0));
  const cat = (...l) => { const b = new Uint8Array(l.reduce((n, x) => n + x.length, 0)); let at = 0; for (const x of l) { b.set(x, at); at += x.length; } return b; };
  const boxOf = (type, ...body) => { const b = cat(...body); return cat(u32(b.length + 8), str(type), b); };
  const full = (type, flags, ...body) => boxOf(type, u32(flags), ...body);
  /** صناديق المستوى الواحد بين from و to. */
  function* boxes(b, from, to) {
    const v = new DataView(b.buffer, b.byteOffset);
    for (let at = from; at + 8 <= to;) {
      let size = v.getUint32(at);
      if (size === 1) size = v.getUint32(at + 8) * 2 ** 32 + v.getUint32(at + 12); else if (!size) size = to - at;
      if (size < 8) return;
      yield { type: String.fromCharCode(...b.subarray(at + 4, at + 8)), at, end: at + size };
      at += size;
    }
  }
  const DEEP = ['trak', 'mdia', 'minf', 'stbl'];
  /** إزاحة أماكن الصورة بعد أن يكبر صندوق moov. */
  function shift(b, from, to, by) {
    const v = new DataView(b.buffer, b.byteOffset);
    for (const x of boxes(b, from, to)) {
      if (DEEP.includes(x.type)) shift(b, x.at + 8, x.end, by);
      if (x.type === 'stco') for (let i = 0, n = v.getUint32(x.at + 12); i < n; i++) v.setUint32(x.at + 16 + i * 4, v.getUint32(x.at + 16 + i * 4) + by);
      if (x.type === 'co64') throw new Error('co64');
    }
  }
  const desc = (tag, ...body) => { const b = cat(...body); return cat(new Uint8Array([tag, 0x80, 0x80, 0x80, b.length]), b); };

  /**
   * a: { rate, ch, frames, skip, aac: { asc, chunks } } أو { rate, ch, frames, pcm }.
   * from و len: الجزء المعروض من الفيديو بالثواني.
   * skip: عينات فارغة يضعها المشفّر في البداية، ويتجاوزها المشغّل.
   */
  function track(a, id, scale, offset) {
    const n = a.aac ? a.aac.chunks.length : a.frames;
    const media = a.aac ? n * 1024 : n;
    const dur = Math.round((a.frames / a.rate) * scale);
    const matrix = u32(0x10000, 0, 0, 0, 0x10000, 0, 0, 0, 0x40000000);
    const entry = (type, ...more) => boxOf(type, u32(0), u16(0, 1), u32(0, 0), u16(a.ch, 16, 0, 0), u32(a.rate * 65536), ...more);
    const stsd = a.aac
      ? entry('mp4a', full('esds', 0, desc(3, u16(1), new Uint8Array([0]), desc(4, new Uint8Array([0x40, 0x15, 0, 0, 0]), u32(192000, 160000), desc(5, a.aac.asc)), desc(6, new Uint8Array([2])))))
      : entry('sowt');
    const sizes = a.aac ? full('stsz', 0, u32(0, n, ...a.aac.chunks.map((c) => c.length))) : full('stsz', 0, u32(a.ch * 2, n));
    return boxOf('trak',
      full('tkhd', 3, u32(0, 0, id, 0, dur, 0, 0), u16(0, 0, 0x100, 0), matrix, u32(0, 0)),
      boxOf('edts', full('elst', 0, u32(1, dur, a.skip || 0, 0x10000))),
      boxOf('mdia',
        full('mdhd', 0, u32(0, 0, a.rate, media), u16(0x55c4, 0)),
        full('hdlr', 0, u32(0), str('soun'), u32(0, 0, 0), str('Sound\0')),
        boxOf('minf', full('smhd', 0, u32(0)), boxOf('dinf', full('dref', 0, u32(1), full('url ', 1))),
          boxOf('stbl', full('stsd', 0, u32(1), stsd), full('stts', 0, u32(1, n, a.aac ? 1024 : 1)), full('stsc', 0, u32(1, 1, n, 1)), sizes, full('stco', 0, u32(1, offset))))));
  }
  /** يعرض المشغّل جزءًا من الفيديو فقط: من a.from ولمدة a.len. لا تُحذف الصورة، بل يتجاوزها. */
  function trim(b, scale, a) {
    const v = new DataView(b.buffer, b.byteOffset);
    const one = (type, from, to) => [...boxes(b, from, to)].find((x) => x.type === type);
    const len = Math.round(a.len * scale);
    v.setUint32(one('mvhd', 0, b.length).at + 24, len);
    const trak = one('trak', 0, b.length);
    v.setUint32(one('tkhd', trak.at + 8, trak.end).at + 28, len);
    const edts = one('edts', trak.at + 8, trak.end);
    const mdia = one('mdia', trak.at + 8, trak.end);
    const elst = edts && one('elst', edts.at + 8, edts.end);
    if (!elst) throw new Error('elst');
    v.setUint32(elst.at + 16, len);
    v.setUint32(elst.at + 20, v.getUint32(elst.at + 20) + Math.round(a.from * v.getUint32(one('mdhd', mdia.at + 8, mdia.end).at + 20)));
  }
  function add(file, a) {
    const src = new Uint8Array(file);
    const top = [...boxes(src, 0, src.length)];
    const moov = top.find((x) => x.type === 'moov');
    const inner = src.slice(moov.at + 8, moov.end);
    const v = new DataView(inner.buffer);
    const mvhd = [...boxes(inner, 0, inner.length)].find((x) => x.type === 'mvhd');
    const scale = v.getUint32(mvhd.at + 20);
    if (a.len) trim(inner, scale, a);
    const id = v.getUint32(mvhd.end - 4);
    v.setUint32(mvhd.end - 4, id + 1);
    const grow = track(a, id, scale, 0).length;
    // moov قبل mdat: الصورة كلها تنزاح بمقدار مسار الصوت
    shift(inner, 0, inner.length, top.find((x) => x.type === 'mdat').at > moov.at ? grow : 0);
    const data = a.aac ? cat(...a.aac.chunks) : new Uint8Array(a.pcm.buffer);
    const rest = top.filter((x) => x.type !== 'moov').map((x) => src.subarray(x.at, x.end));
    const total = src.length + grow;
    const at = top.indexOf(moov);
    rest.splice(at, 0, boxOf('moov', inner, track(a, id, scale, total + 8)));
    if (!a.aac) rest[0] = boxOf('ftyp', str('qt  '), u32(0), str('qt  '), ...Array(Math.max(0, (top[0].end - top[0].at - 20) / 4)).fill(str('qt  ')));
    return cat(...rest, boxOf('mdat', data));
  }
  return { add };
})();
if (typeof module !== 'undefined') module.exports = Mp4;
