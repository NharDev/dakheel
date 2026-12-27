/** صور PFP الافتراضية (دونات بألوان، والصورة الرمادية المعروفة بألوان) وأيقونات الأزرار. */
const Art = (() => {
  // [التغطية، ظلها، الخلفية]
  const DONUTS = [
    ['#ff8fc0', '#e66ba2', '#ffe3ef'], ['#6b3f2a', '#54301f', '#f4dcc4'], ['#7cc8ff', '#55a9e6', '#dff1ff'], ['#b995ff', '#9a73e6', '#ece2ff'],
    ['#8fdc9c', '#68c078', '#e0f7e3'], ['#ffd257', '#eab52f', '#fff3cc'], ['#fff6ec', '#e8d9c8', '#c9a78a'], ['#ff7d6b', '#e25b49', '#ffe0da']
  ];
  const PEOPLE = [['#c4c9d1', '#eef0f3'], ['#5865c9', '#e6e9ff'], ['#2f9e6b', '#ddf5e9'], ['#d0483e', '#ffe2df'], ['#d08a1d', '#fff0d3'], ['#8a4fc0', '#f0e2fb'], ['#2590a8', '#d9f3f8'], ['#4b5058', '#c9cdd3']];
  const COUNT = DONUTS.length + PEOPLE.length;
  const SPRINKLES = [[50, 21, 20], [68, 27, -40], [79, 44, 75], [76, 63, 20], [62, 77, -30], [43, 79, 40], [27, 69, -60], [21, 50, 10], [29, 31, 50], [40, 27, -70], [71, 52, -20], [34, 62, 80]];
  const COLORS = ['#fff', '#ffd84d', '#58c4ff', '#ff5d8f', '#6fe08a'];

  function donut([top, dark, bg], n) {
    const bits = SPRINKLES.map(([x, y, r], i) => `<rect x="${x - 3.5}" y="${y - 1.3}" width="7" height="2.6" rx="1.3" fill="${COLORS[(i + n) % COLORS.length]}" transform="rotate(${r} ${x} ${y})"/>`).join('');
    return `<rect width="100" height="100" fill="${bg}"/><circle cx="50" cy="52" r="26" fill="none" stroke="#c98744" stroke-width="27"/><circle cx="50" cy="50" r="26" fill="none" stroke="#e3a55f" stroke-width="26"/>
      <path fill-rule="evenodd" d="M50 14c9 0 14 3 20 7s13 9 15 17-1 11 0 17-5 11-10 16-9 12-17 13-10-3-17-1-13-5-18-10-10-10-9-18-2-11 1-18 7-13 14-17 12-6 21-6zm0 23a13 13 0 100 26 13 13 0 000-26z" fill="${top}"/><path d="M50 63a13 13 0 01-13-13 13 13 0 0026 0 13 13 0 01-13 13z" fill="${dark}"/>${bits}`;
  }
  const person = ([bg, fg]) => `<rect width="100" height="100" fill="${bg}"/><circle cx="50" cy="39" r="18" fill="${fg}"/><path d="M14 100c0-24 15-36 36-36s36 12 36 36z" fill="${fg}"/>`;
  /** الصور الجاهزة أرقامها من PICS فصاعدًا، وما دونها رسومات. */
  const PICS = 1000;
  const norm = (n) => (n >= PICS ? (n < PICS + PFPS.length ? n : PICS) : n % COUNT);
  const random = () => PICS + Math.floor(Math.random() * PFPS.length);
  function pfp(look, cls = '') {
    if (look >= PICS) return `<img class="pfp ${cls}" src="/pfp/${norm(look) - PICS}.webp" alt="" draggable="false" decoding="async">`;
    const n = look % COUNT;
    return `<svg class="pfp ${cls}" viewBox="0 0 100 100" aria-hidden="true">${n < DONUTS.length ? donut(DONUTS[n], n) : person(PEOPLE[n - DONUTS.length])}</svg>`;
  }

  const I = {
    mafia: '<path d="M2 15.500c3 2.300 6.500 3 10 3s7-.7 10-3M5.500 14.500L8 6c1.500-1 2.500.3 4 .3S14.500 5 16 6l2.500 8.500M6.500 12c3.500 1.300 7.500 1.300 11 0"/>',
    citizen: '<path d="M3 20h18M5 20V10l5-4 5 4v10M15 12h4v8M9 20v-4h2v4M10 11v.1"/>',
    doctor: '<rect x="3" y="7" width="18" height="13" rx="2"/><path d="M9 7V4h6v3M12 10.500v6M9 13.500h6"/>',
    sniper: '<circle cx="12" cy="12" r="7"/><path d="M12 2v6M12 16v6M2 12h6M16 12h6"/>',
    godfather: '<path d="M3 14c3 1.800 6 2.400 9 2.400s6-.6 9-2.400M6 13l1.500-7.500c1.500-.8 3 .4 4.500.4s3-1.200 4.500-.4L18 13M7 10.500c3.200 1.200 6.800 1.200 10 0M9.500 20.500l2.500-1.500 2.500 1.500M12 19v-.1"/>',
    silencer: '<path d="M12 3a8 8 0 00-8 8c0 5 3.500 10 8 10s8-5 8-10a8 8 0 00-8-8zM8.500 9.500h.1M15.500 9.500h.1M8 15.500h8M9.500 14v3M12 14v3M14.500 14v3"/>',
    framer: '<path d="M4 20l9-9M11 9l4 4M13 7l4 4 3.500-3.500a2.800 2.800 0 00-4-4zM4 20l3.500-.8L4.800 16.500zM16 17h5M18.500 14.500v5"/>',
    sheikh: '<path d="M2 12c2.500-4.500 6-6.500 10-6.500S19.500 7.500 22 12c-2.500 4.500-6 6.500-10 6.500S4.500 16.500 2 12z"/><circle cx="12" cy="12" r="3"/>',
    lawyer: '<path d="M12 4v16M8 20h8M5 7h14M5 7l-3 6.500a3.200 3.200 0 006 0zM19 7l-3 6.500a3.200 3.200 0 006 0z"/>',
    bodyguard: '<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM12 8v8M8.500 11.500h7"/>',
    blocker: '<circle cx="12" cy="12" r="9"/><path d="M5.700 5.700l12.600 12.600"/>',
    tracker: '<path d="M8 4.500c2 0 2.800 2 2.500 4.500S9.500 12 8 12s-2.800-1-3-3.500S6 4.500 8 4.500zM5.800 14.500h4.200c0 2-.7 3-2 3s-2.200-1-2.200-3zM16.500 8c2 0 3 1.800 2.800 4s-1.300 3.500-2.800 3.500-2.700-1-2.700-3.500S14.500 8 16.500 8zM14.300 18h4.200c0 2-.8 3-2.100 3s-2.100-1-2.100-3z"/>',
    medium: '<path d="M5 21V11a7 7 0 0114 0v10l-2.300-2-2.400 2-2.300-2-2.300 2-2.400-2zM9.500 11h.1M14.500 11h.1"/>',
    mayor: '<path d="M12 3l2 4 4.500.6-3.300 3 .9 4.400L12 12.900 7.900 15l.9-4.400-3.300-3L10 7zM5 20h14M8 17.500h8"/>',
    hunter: '<path d="M4 20L17 7M13 4c4 0 7 3 7 7M17 7l3.500-3.500M4 20l1-4M4 20l4-1M8 12.500l3.500 3.500"/>',
    twin: '<circle cx="8" cy="8" r="3.200"/><circle cx="16" cy="8" r="3.200"/><path d="M2.500 20c0-4 2.500-6 5.500-6 1.700 0 3 .6 4 1.700 1-1.100 2.300-1.700 4-1.700 3 0 5.500 2 5.500 6"/>',
    jester: '<path d="M4 17L3 7l5 4 4-7 4 7 5-4-1 10zM4 20h16M3 6v.1M12 3v.1M21 6v.1"/>',
    killer: '<path d="M20 3L9 14M20 3c1 4-2 9-7 13l-4-2M9 14l3.500 3.500M10 16.500L5 21.500 2.500 19l5-5"/>',
    mask: '<path d="M3 6c6 2 12 2 18 0 0 8-3.500 13-9 13S3 14 3 6zM7.500 10.500c1-.8 2.200-.8 3 0M13.500 10.500c.8-.8 2-.8 3 0M9 15c2 1.200 4 1.200 6 0"/>',
    grid: '<rect x="3.500" y="4" width="17" height="16" rx="2"/><path d="M3.500 9.300h17M3.500 14.700h17M9.500 4v16"/>',
    split: '<path d="M12 21v-7M12 14c0-4-6-3-6-9M12 14c0-4 6-3 6-9M3 8l3-3.500L9 8M15 8l3-3.500L21 8"/>',
    sound: '<path d="M4 9.500v5h3.500l5 4v-13l-5 4zM16 9a4.200 4.200 0 010 6M18.500 6.500a8 8 0 010 11"/>',
    palette: '<path d="M12 3a9 9 0 000 18c1.700 0 2-1.200 1.400-2.300-.8-1.500.2-2.700 1.800-2.700H18a3 3 0 003-3c0-5.500-4-10-9-10zM7.500 12h.1M9.500 7.500h.1M14.500 7.500h.1"/>',
    menu: '<path d="M4 7h16M4 12h16M4 17h16"/>',
    swap: '<path d="M4 8h14M14 4l4 4-4 4M20 16H6M10 12l-4 4 4 4"/>',
    dice: '<rect x="4" y="4" width="16" height="16" rx="3.500"/><path d="M8.500 8.500h.1M15.500 8.500h.1M12 12h.1M8.500 15.500h.1M15.500 15.500h.1"/>',
    meme: '<rect x="3" y="4" width="18" height="16" rx="4"/><path d="M7.500 9.500l2.500 1-2.500 1M16.500 9.500l-2.500 1 2.500 1M8 14.500c2.500 2.500 5.500 2.500 8 0"/>',
    hand1: '<path d="M10 11V4.500a1.600 1.600 0 013.200 0V11M13.200 10.500a1.500 1.500 0 013 0v1M16.200 11.500a1.500 1.500 0 013 0V15a6 6 0 01-6 6h-1.200a6 6 0 01-5-2.700L4.500 14.500a1.600 1.600 0 012.600-1.900L10 15"/>',
    phone: '<path d="M6 3h4l1.500 5L9 10c1 2.500 2.500 4 5 5l2-2.500 5 1.500v4c0 1.500-1 2.500-2.500 2.500C10 20.500 3.500 14 3.500 5.500 3.500 4 4.500 3 6 3zM15 3l-1 3 3-.5-1 3.500"/>',
    cards: '<rect x="9" y="3.500" width="11" height="15" rx="2"/><path d="M9 7L4 8.500l3.500 12L16 18.500M12.500 9h4M12.500 12.500h4"/>',
    down: '<path d="M12 4v11M7 10.500l5 5 5-5M5 20h14"/>',
    film: '<rect x="3" y="8.500" width="18" height="12" rx="2"/><path d="M3.500 8.500L19.500 4l.6 2.600L4 11M8 7.300l2 2M13 5.900l2 2M10.500 12.500v4l3.500-2z"/>',
    bomb: '<circle cx="10.500" cy="14.500" r="7"/><path d="M15 9l2.500-2.500c1-1 2.500-.5 3.500.5M7 13.500a3.500 3.500 0 013-2.500M19.500 2.500v1.500M22.500 4l-1 1"/>',
    quill: '<path d="M20 3C11 4 6 9 5 18M20 3c0 6-3 11-10 12.500M5 18l5-7M4 21.500h12"/>',
    taboo: '<path d="M4 4h16v12H11l-5 4v-4H4zM8.500 7l7 6"/>',
    spy: '<circle cx="7" cy="14" r="4"/><circle cx="17" cy="14" r="4"/><path d="M11 13c.700-.600 1.300-.600 2 0M3 13l2.500-7M21 13l-2.500-7"/>',
    cup: '<path d="M7 4h10v6a5 5 0 01-10 0zM7 6H3.500c0 3 1.500 4.500 3.800 4.800M17 6h3.500c0 3-1.500 4.500-3.800 4.800M12 15v4M8 20h8"/>',
    book: '<path d="M4 5c3-1 6-1 8 1 2-2 5-2 8-1v13c-3-1-6-1-8 1-2-2-5-2-8-1zM12 6v13"/>',
    mic: '<rect x="9" y="3" width="6" height="11" rx="3"/><path d="M5 11a7 7 0 0014 0M12 18v3"/>',
    micoff: '<path d="M9 9v2a3 3 0 004.500 2.600M15 11V6a3 3 0 00-5.700-1.300M5 11a7 7 0 0010.500 6M19 11a7 7 0 01-.7 3M12 18v3M4 3l16 18"/>',
    hand: '<path d="M7 12V6.500a1.500 1.500 0 013 0V11V4.500a1.500 1.500 0 013 0V11V5.500a1.500 1.500 0 013 0V12V8.500a1.500 1.500 0 013 0V15a6 6 0 01-6 6h-1a6 6 0 01-5-2.700L4 14.500a1.600 1.600 0 012.600-1.900z"/>',
    object: '<path d="M8 2.500h8L21.500 8v8L16 21.500H8L2.500 16V8z"/><path d="M12 7v6M12 16.500v.1"/>',
    file: '<path d="M14 3H6v18h12V7zM14 3v4h4M9 12h6M9 16h6"/>',
    gavel: '<path d="M13 4l6 6M10 7l6 6M14.500 3L9 8.500M20 8.500L14.500 14M12 10l-8.500 8.500 2 2L14 12M12 21h9"/>',
    quiet: '<path d="M4 9v6h4l5 4V5L8 9zM17 9.500l5 5M22 9.500l-5 5"/>',
    vote: '<path d="M4 12h16v8H4zM8 12V4h8v8M10 8l1.500 1.500L14.500 6.500"/>',
    seal: '<circle cx="12" cy="9" r="6"/><path d="M8.500 14L7 22l5-3 5 3-1.500-8M9.500 9l2 2 3-3.500"/>',
    summon: '<path d="M3 6h18v13H3zM3 7l9 7 9-7"/>',
    leave: '<path d="M10 4H4v16h6M9 12h11M16 8l4 4-4 4"/>',
    chat: '<path d="M4 5h16v11H10l-5 4v-4H4z"/>',
    next: '<path d="M14 6l-6 6 6 6"/>',
    lock: '<rect x="5" y="11" width="14" height="9" rx="1"/><path d="M8 11V8a4 4 0 018 0v3"/>',
    edit: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
    copy: '<path d="M9 9h11v11H9zM5 15H4V4h11v1"/>',
    check: '<path d="M5 12.500l4.500 4.500L19 7.500"/>',
    pen: '<path d="M4 20l1-5L16 4l4 4L9 19z"/>',
    x: '<path d="M6 6l12 12M18 6L6 18"/>',
    doc: '<path d="M6 3h12v18l-3-2-3 2-3-2-3 2zM9 8h6M9 12h6"/>',
    gear: '<path d="M4 7h9M17 7h3M4 17h3M11 17h9"/><circle cx="15" cy="7" r="2.200"/><circle cx="9" cy="17" r="2.200"/>',
    shield: '<path d="M12 3l8 3v6c0 5-3.500 8-8 9-4.500-1-8-4-8-9V6zM8.500 12l2.500 2.500 4.500-5"/>',
    crown: '<path d="M3 8l4.500 4L12 5l4.500 7L21 8l-2 11H5z"/>',
    plus: '<path d="M12 5v14M5 12h14"/>',
    people: '<circle cx="9" cy="8" r="3.500"/><path d="M2.500 20c0-4 3-6 6.500-6s6.500 2 6.500 6M16 5a3.500 3.500 0 010 6.500M18 14.500c2.500.8 3.500 2.800 3.500 5.500"/>'
  };
  const icon = (k) => `<svg class="ico" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.900" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${I[k]}</svg>`;
  return { pfp, icon, norm, random, COUNT, PICS };
})();
