/* global mafiaSetup, altOn, boardOpen, gifImg, Easel, Stats, CATALOG, Art, PFPS, Voice, Sfx, Prefs, Admin, mafiaScreens, party, partySetup, nextGame, stage, joke, flyMeme, MEMES */
const { PHASES, MODES, OPTS, ROLES, CATS, MAX } = CATALOG;
const $ = (s, r = document) => r.querySelector(s);
const esc = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`);
const icon = Art.icon;
const NET = ['اتصال جيد', 'اتصال متوسط', 'اتصال ضعيف'];

let ws;
let S = null; // آخر حالة من السيرفر
let skew = 0;
let chats = [];
let tab = 'chat';
let unread = 0;
let session = null; // { code, token }
let wantMic = false;
let selfTalking = false;
let retry = 0;
let waiting = null; // { code } على الباب بانتظار المضيف
let beatAt = 0;
let bootId = ''; // أي نسخة من السيرفر نحن متصلون بها
let dialAt = 0; // متى بدأ الاتصال الحالي
let arriving = false; // شاشة «نرجّعك إلى الروم» ظاهرة
let editing = ''; // رقم الجولة التي يعدّل فيها جوابه
let autoSent = ''; // رقم الجولة التي أُرسلت مسودتها وحدها عند انتهاء الوقت
const store = {
  get: (k, s = localStorage) => { try { return JSON.parse(s.getItem(k)); } catch { return null; } },
  set: (k, v, s = localStorage) => { try { s.setItem(k, JSON.stringify(v)); } catch { /* التخزين مقفل */ } },
  del: (k, s = localStorage) => { try { s.removeItem(k); } catch { /* التخزين مقفل */ } }
};
let myLook = store.get('look');
myLook = Number.isInteger(myLook) && myLook >= 0 ? Art.norm(myLook) : Art.random();
const setLook = (n) => { myLook = n; store.set('look', n); };
const myCard = () => { const s = store.get('style') || {}; return { look: myLook, color: s.color, frame: s.frame, pic: s.pic }; };

const wsReady = () => !!ws && ws.readyState === 1;
/** صورة الشخص: المرفوعة أو الافتراضية، مع إطارها. */
const face = (p) => (p.pic ? `<img class="pfp ${p.frame ? `fr-${p.frame}` : ''}" src="${esc(p.pic)}" alt="">` : Art.pfp(p.look, p.frame ? `fr-${p.frame}` : ''));
const nameTag = (p, more = '') => `<b${p.color ? ` style="color:${p.color}"` : ''}>${esc(p.name)}${more}</b>`;
const say = (type, payload = {}) => { if (wsReady()) ws.send(JSON.stringify({ type, payload })); else toast('انقطع الاتصال، نحاول الآن.'); };
const byId = (id) => S.players.find((p) => p.id === id);
/** من خرج من الروم يبقى اسمه في جولته، بصورة رمادية. */
const who = (id, name) => byId(id) || { id, name, look: 8, num: -1, gone: true };
const clock = (at) => new Date(at).toLocaleTimeString('ar', { hour: '2-digit', minute: '2-digit' });
const mmss = (ms) => { const s = Math.max(0, Math.ceil(ms / 1000)); return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`; };

function toast(text) {
  const t = document.createElement('div');
  t.textContent = text;
  $('#toasts').append(t);
  setTimeout(() => t.remove(), 3800);
}
/** يحدّث الجزء فقط إذا تغير، ويحافظ على التركيز لمستخدمي لوحة المفاتيح. */
function paint(el, html) {
  if (el._html === html) return;
  const a = document.activeElement;
  const key = el.contains(a) && a.dataset.k;
  // خانة data-keep لا تفقد ما كُتب فيها حين تصل حالة جديدة
  const kept = [...el.querySelectorAll('[data-keep]')].map((x) => ({ x, v: x.value, on: x === a, s: x.selectionStart, e: x.selectionEnd }));
  el._html = html;
  el.innerHTML = html;
  for (const { x, v, on: typing, s, e } of kept) { const again = $(`#${x.id}`, el); if (!again) continue; again.value = v; if (typing) { again.focus({ preventScroll: true }); again.setSelectionRange(s, e); } }
  if (key) $(`[data-k="${CSS.escape(key)}"]`, el)?.focus();
}
const btn = (act, ic, label, cls = '', data = '') => `<button type="button" class="${cls}" data-act="${act}" data-k="${act}" aria-label="${label}" ${data}>${ic ? icon(ic) : ''}<span>${label}</span></button>`;

// ------------------------------------------------------------------ الاتصال

let redial;
function connect(then) {
  beatAt = 0;
  dialAt = Date.now();
  clearTimeout(redial);
  ws = new WebSocket(`${location.protocol === 'https:' ? 'wss' : 'ws'}://${location.host}`);
  ws.binaryType = 'arraybuffer';
  ws.onopen = () => { retry = 0; if (Admin.key) say('admin', { key: Admin.key }); then && then(); };
  ws.onmessage = ({ data }) => {
    if (typeof data !== 'string') return Voice.receive(data);
    const { type, payload } = JSON.parse(data);
    if (on[type]) on[type](payload);
  };
  ws.onclose = (e) => {
    const update = !!e && e.code === 4001; // السيرفر يتحدّث، والروم محفوظ عنده
    if (update && (session || waiting)) return comeBack();
    if (waiting) { const { code } = waiting; waiting = null; home(code); return toast('انقطع الاتصال أثناء الانتظار، جرّب مرة ثانية.'); }
    if (!session) { if (arriving) { home(); toast('انقطع الاتصال، جرّب مرة ثانية.'); } return; }
    document.body.classList.add('offline');
    if (!S) arrive('نعيد الاتصال', 'لحظات ونرجّعك إلى الروم.');
    redial = setTimeout(rejoin, Math.min(5000, 400 * 2 ** retry++));
  };
}

const rejoin = () => { if (session) connect(() => say('join', { code: session.code, token: session.token, device: Prefs.device, keep: true, mic: wantMic })); };
// رجع النت: لا ننتظر دور المحاولة القادمة
addEventListener('online', () => { if (session && (!ws || ws.readyState > 1) && !document.body.classList.contains('updating')) rejoin(); });
/** بدل صفحة فارغة: يعرف ماذا يحدث، ويقدر يخرج في أي لحظة. */
function arrive(title, text) {
  arriving = true;
  document.body.dataset.phase = 'home';
  $('#room').hidden = true;
  $('#home').hidden = false;
  $('#home').innerHTML = `<div class="intro" role="status"><span class="spin"></span><h1>${title}</h1><p>${text}</p></div><div class="desk">${btn('giveup', null, 'ارجع إلى الصفحة الأولى', 'ghost')}</div>`;
}

// ------------------------------------------------------------------ التحديث وسط اللعب

/** السيرفر سلّم الروم لنسخة جديدة: ننتظرها، ثم نعيد فتح الصفحة إن تغيّرت الواجهة أو نتصل فقط إن لم تتغير. */
async function comeBack() {
  clearTimeout(redial);
  const of = session;
  if (!S && session) arrive('نحدّث اللعبة', 'ثوانٍ ونرجّعك إلى نفس المكان.');
  document.body.classList.add('offline', 'updating');
  for (;;) {
    const b = await fetch('/_boot', { cache: 'no-store', signal: AbortSignal.timeout?.(6000) }).then((r) => r.json()).catch(() => null);
    if (b && b.build && !b.moving) { if (b.build !== CATALOG.BUILD && refresh(b.build)) return; break; }
    await new Promise((r) => setTimeout(r, 300 + Math.random() * 300));
    if (session !== of) return; // خرج أثناء الانتظار
  }
  if (waiting) { const { code } = waiting; waiting = null; document.body.classList.remove('offline', 'updating'); enter('join', { code, name: store.get('name'), ...myCard() }); return; }
  rejoin();
}
/** أخبرنا السيرفر أن نسخة جديدة قادمة: نراقب الرابط، وننتقل لحظة تبدّله دون انتظار انقطاع الاتصال. */
let spying = false;
async function watchMove() {
  if (spying) return;
  spying = true;
  const was = bootId;
  for (const end = Date.now() + 120_000; Date.now() < end && session && bootId === was;) {
    const b = await fetch('/_boot', { cache: 'no-store', signal: AbortSignal.timeout?.(4000) }).then((r) => r.json()).catch(() => null);
    if (b && b.boot && b.boot !== was) {
      if (session && bootId === was && !document.body.classList.contains('updating')) { if (ws) { ws.onclose = ws.onmessage = ws.onopen = null; ws.close(); } comeBack(); }
      break;
    }
    await new Promise((r) => setTimeout(r, 350 + Math.random() * 150));
  }
  spying = false;
}
/** يعيد فتح الصفحة على النسخة الجديدة ويحفظ أين كان. مرة واحدة لكل نسخة، حتى لا تدور الصفحة إن بقي ملف قديم. */
function refresh(build) {
  if (store.get('tried', sessionStorage) === build) return false;
  store.set('tried', build, sessionStorage);
  const value = (id) => $(id)?.value || '';
  store.set('resume', {
    mic: wantMic || Voice.on, tab, side: document.body.classList.contains('sideopen'), memes: memesOpen, editing, autoSent, scene: played, round: S && S.round && S.round.id,
    keep: Object.fromEntries([...document.querySelectorAll('#play [data-keep]')].map((x) => [x.id, x.value])), board: boardOpen, chat: value('#chattext'), scroll: $('#court').scrollTop, door: waiting && waiting.code
  }, sessionStorage);
  location.reload();
  return true;
}
/** بعد إعادة الفتح: نفس التبويب والمسودات والمكان، والمايك يعود وحده. */
let back = store.get('resume', sessionStorage);
store.del('resume', sessionStorage);
if (back) ({ tab, editing, autoSent } = back);
function restore() {
  if (!back) return;
  const b = back;
  back = null;
  if (b.memes) acts.memes();
  if (b.board) acts.board();
  document.body.classList.toggle('sideopen', b.side);
  $('#chattext').value = b.chat;
  if (S.round && S.round.id === b.round) for (const [k, v] of Object.entries(b.keep || { ans: b.ans, guess: b.guess })) if (v && $(`#${k}`)) $(`#${k}`).value = v;
  $('#court').scrollTop = b.scroll;
  toast('تحدّثت اللعبة، وكملنا من نفس المكان.');
  if (b.mic) toggleMic().then(() => Voice.unlock()).then(nowLine).catch(() => {});
}
// المتصفح قد يوقف الصوت بعد إعادة الفتح حتى أول لمسة، فأي ضغطة تكفي
document.addEventListener('pointerdown', () => { if (S && Voice.locked()) Voice.unlock().then(nowLine).catch(() => {}); }, true);
/** نبضة من جهة المتصفح: إذا لم يرد السيرفر 10 ثوانٍ فالاتصال ميت ولو بدا مفتوحًا، فنعيده. */
setInterval(() => {
  if (ws && ws.readyState === 0 && Date.now() - dialAt > 10_000) return lost(); // اتصال لا يفتح ولا يفشل
  if (!wsReady() || !(session || waiting)) return;
  if (!beatAt) { beatAt = Date.now(); ws.send('{"type":"beat"}'); } else if (Date.now() - beatAt > 10_000) lost();
}, 4000);
function lost() {
  if (!ws || ws.readyState > 1) return;
  const dead = ws;
  const { onclose } = dead;
  dead.onclose = dead.onmessage = null;
  dead.close();
  onclose();
}
addEventListener('offline', lost);

/** نخبر الحارس أن صاحب الجهاز يتحرك أو يتكلم. */
let aliveAt = 0;
function active(talk) {
  if (!S || Date.now() - aliveAt < 10_000 || !wsReady()) return;
  aliveAt = Date.now();
  ws.send(JSON.stringify({ type: 'alive', payload: { talk } }));
}
for (const k of ['pointerdown', 'pointermove', 'keydown', 'wheel', 'touchstart']) addEventListener(k, () => active(false), { passive: true });

function enter(type, payload) {
  Voice.unlock().catch(() => {});
  const go = () => say(type, { ...payload, device: Prefs.device });
  if (wsReady()) go(); else connect(go);
}
function quit(text) {
  session = null;
  if ($('#check').open) $('#check').close();
  S = null;
  wantMic = false;
  Voice.quit();
  store.del('session', sessionStorage);
  if ($('#dlg').open) $('#dlg').close();
  $('#splash').hidden = true;
  $('#board').hidden = $('#easel').hidden = $('#gifs').hidden = true;
  history.replaceState(null, '', '/');
  document.title = 'مين الدخيل؟';
  document.body.classList.remove('offline', 'updating', 'sideopen');
  clearTimeout(redial);
  home();
  if (text) toast(text);
}

const on = {
  beat() { beatAt = 0; },
  waiting(d) { waiting = d; home(); },
  refused(d) { const { code } = waiting || {}; waiting = null; home(code); toast(d.text); },
  soon: () => watchMove(),
  joined(d) {
    waiting = null;
    bootId = d.boot;
    session = { code: d.code, token: d.token };
    document.body.classList.remove('offline', 'updating');
    if (d.build !== CATALOG.BUILD && refresh(d.build)) return;
    $('#update').hidden = d.build === CATALOG.BUILD;
    store.set('session', session, sessionStorage);
    store.set('seat', session);
    history.replaceState(null, '', `/s/${d.code}`);
    if (wantMic) say('mic', { on: true });
    Easel.forget();
    Voice.rejoin();
    if (d.soon) watchMove();
  },
  state(s) {
    const first = !S;
    S = s;
    skew = s.now - Date.now();
    arriving = false;
    if (first) { $('#home').hidden = true; $('#home').innerHTML = ''; $('#room').hidden = false; }
    Voice.sync(s);
    render();
    if (first) restore();
  },
  history(h) { chats = h.chat; if (S) panel(); },
  chat(m) {
    if (chats.some((x) => x.id === m.id)) return;
    chats.push(m);
    if (!m.sys && (tab !== 'chat' || !$('#side').getClientRects().length)) unread++;
    if (S) { panel(); tabs(); bar(); }
  },
  react: (d) => flyMeme(d),
  rtc: (d) => Voice.onsignal(d),
  peer_reset: (d) => { Voice.reset(d.id); if (S) Voice.sync(S); },
  note(d) { if (!d.moving) toast(d.text); else if (!S) arrive('الموقع يتحدّث الآن', 'تدخل الروم خلال ثوانٍ.'); },
  fail(d) {
    toast(d.text);
    if (S) { $('#play')._html = null; render(); }
    if (d.code === 'no_room' || d.code === 'need_name') {
      const code = session && session.code;
      if (session) quit();
      store.del('seat');
      if (d.code === 'need_name' && code) home(code);
    }
    if (arriving) home();
  },
  fx(d) {
    Sfx.play(d.kind);
    if (d.kind === 'knock') toast(`${d.name} يحاول الدخول (${d.why})`);
    // الكشف يحتاج حالة النتيجة، وهي تصل بعد الإشارة مباشرة
    if (splash[d.kind] && Prefs.ui.splash) setTimeout(() => S && splash[d.kind](d), 60);
  },
  kicked: (d) => quit(`أُخرجت من الروم: ${d.why}`),
  replaced: () => quit('فُتحت اللعبة من نافذة أخرى.')
};

let splashTimer;
/** المشهد يخص مرحلته: إذا انتقلت اللعبة قبله يختفي ولا يغطي ما بعده. */
const sceneOf = () => `${S.phase}${S.round ? S.round.id : ''}${S.round && S.round.day ? S.round.day : ''}`;
function show(html, cls, ms) {
  const el = $('#splash');
  el.className = cls;
  el.dataset.of = sceneOf();
  el.innerHTML = html;
  el.hidden = false;
  clearTimeout(splashTimer);
  splashTimer = setTimeout(() => { el.hidden = true; }, ms);
}
const splash = {
  result() {
    const r = S.round;
    if (!r || r.void || !r.odd) return;
    show(`<p>الدخيل هو</p><span class="halo">${face(who(r.odd, r.oddName))}</span><b>${esc(r.oddName)}</b><p>${r.caught ? 'وانكشف' : 'ونجا منكم'}</p><p class="meme">${joke(r.caught ? 'caught' : 'escaped')}</p>`, 'reveal', 3800);
    Sfx.play('boom');
    setTimeout(() => Sfx.play(r.caught === (r.odd === S?.me.id) ? 'womp' : 'win'), 1300);
  }
};

// ------------------------------------------------------------------ الصفحة الأولى

let homeTab = 'create';
let memesOpen = false;
let homeMode = MODES[store.get('mode')] ? store.get('mode') : 'odd';
const homeFace = () => { const s = store.get('style') || {}; return face({ look: myLook, pic: s.pic, frame: s.frame }); };
const MODE_TEXT = { odd: 'سؤال للكل، وسؤال مختلف لواحد', draw: 'ارسم والباقي يخمّن', fib: 'اكذب، واكشف الحقيقة', stop: 'ست كلمات بنفس الحرف', rather: 'خياران، والأغلبية تربح', quip: 'اكتب، والأضحك يفوز', who: 'صوّتوا على بعض', taboo: 'اشرحها بلا كلمات ممنوعة', spy: 'الكل يعرف الكلمة إلا واحد', mafia: 'ليل وقتل ونقاش وتصويت', story: 'كل واحد يكمّل قصة غيره', phone: 'اكتب، ارسم، خمّن، واضحك', whose: 'اعترافات بلا أسماء', cards: 'بطاقات مضحكة وحكم', bomb: 'كلمة بسرعة قبل ما تنفجر' };
const MODE_ICON = { odd: 'people', draw: 'pen', fib: 'mask', stop: 'grid', rather: 'split', quip: 'meme', who: 'hand1', taboo: 'taboo', spy: 'spy', mafia: 'mafia', story: 'book', phone: 'phone', whose: 'quill', cards: 'cards', bomb: 'bomb' };
/** بطاقات اختيار اللعبة، في الصفحة الأولى وفي الروم للمضيف. */
const modeCards = (sel, act) => `<div class="modes">${Object.entries(MODES).map(([k, m]) => `<button type="button" class="mode m-${k}" data-act="${act}" data-m="${k}" data-k="m${k}" aria-pressed="${k === sel}">${icon(MODE_ICON[k])}<span><b>${m.name}</b><small>${MODE_TEXT[k]}</small><small>من ${m.min} إلى ${MAX}</small></span></button>`).join('')}</div>`;
/**
 * جدار الصور خلف الصفحة الأولى، يتحرك بلا نهاية: كل صف نسختان متطابقتان،
 * فحين تخرج الأولى تكون الثانية في مكانها تمامًا ولا يظهر أي قطع.
 */
const modeAbout = () => `${MODE_TEXT[homeMode]}، من ${MODES[homeMode].min} إلى ${MAX} لاعبًا`;
let wallSize = '';
function wall() {
  const el = $('#wall');
  const w = innerWidth / (Prefs.ui.zoom / 100);
  const h = innerHeight / (Prefs.ui.zoom / 100);
  const tile = w < 620 ? 96 : 150;
  const step = tile + 14;
  // الجدار مائل، فيحتاج أكثر من عرض الشاشة وارتفاعها ليغطي زواياها
  const per = Math.ceil((w * 1.12 + h * 0.2) / step) + 1;
  const rows = Math.ceil((h * 1.1 + w * 0.16) / step) + 1;
  if (wallSize === `${per}x${rows}`) return;
  wallSize = `${per}x${rows}`;
  const bag = [];
  const next = () => { if (!bag.length) bag.push(...PFPS.map((_, k) => k).sort(() => Math.random() - 0.5)); return bag.pop(); };
  el.style.setProperty('--tile', `${tile}px`);
  el.innerHTML = Array.from({ length: rows }, (_, r) => {
    const half = Array.from({ length: per }, () => `<img src="/pfp/${next()}.webp" alt="" draggable="false">`).join('');
    return `<div style="--t:${per * (5 + (r * 7) % 4)}s;--at:-${(r * 13) % 40}s"${r % 2 ? ' class="back"' : ''}>${half}${half}</div>`;
  }).join('');
}
addEventListener('resize', () => { if (!$('#home').hidden) wall(); });
const TAGS = ['خمس عشرة لعبة بالصوت مع أصحابك. افتح روم، أرسل الرابط، والعبوا.', 'الساكت من أول الجولة؟ مشبوه.', 'صاحبك اللي بيقول «والله مو أنا» هو.', 'هون الصداقات بتنتهي بتصويت.', 'لا تثق بحدا صورته حمامة.'];
setInterval(() => { const t = $('#tag'); if (t) { t.dataset.n = (+t.dataset.n + 1) % TAGS.length; t.textContent = TAGS[t.dataset.n]; t.style.animation = 'none'; void t.offsetWidth; t.style.animation = ''; } }, 5000);
function home(code = (/^\/s\/([A-Za-z0-9]+)/.exec(location.pathname) || [])[1]) {
  $('#room').hidden = true;
  const el = $('#home');
  arriving = false;
  el.hidden = false;
  document.body.dataset.phase = 'home';
  delete document.body.dataset.mode;
  wall();
  if (waiting) {
    el.innerHTML = `<div class="intro"><h1>على الباب</h1><p>وصل طلبك إلى المضيف، وتدخل فور موافقته.</p></div><div class="desk">${btn('cancel_wait', null, 'ألغِ الطلب', 'ghost')}</div>`;
    return;
  }
  const seat = store.get('seat');
  const me = `<div class="ident"><button type="button" class="myface" data-act="pics" data-for="home" aria-label="غيّر صورتك"><span id="myface">${homeFace()}</span><i>${icon('pen')}</i></button><label>اسمك<input name="name" required maxlength="20" autocomplete="nickname" value="${esc(store.get('name') || '')}"></label></div>`;
  const back = seat && (!code || seat.code === code) ? `<button type="button" class="ghost wide" data-act="resume">ارجع إلى مقعدك في الروم <bdi>${esc(seat.code)}</bdi></button>` : '';
  const form = code ? 'join' : homeTab;
  el.innerHTML = `<div class="intro"><h1>مين الدخيل؟</h1><p${code ? '' : ' id="tag" data-n="0"'}>${code ? `أصحابك في الروم <bdi>${esc(code.toUpperCase())}</bdi>. اكتب اسمك وادخل.` : TAGS[0]}</p></div>
  <div class="desk">${code ? '' : `<div class="switch">${[['create', 'افتح روم'], ['code', 'عندي رمز']].map(([k, l]) => `<button type="button" data-act="hometab" data-t="${k}" aria-pressed="${k === homeTab}">${l}</button>`).join('')}</div>`}
  ${form === 'join' ? `<form data-form="join"><input type="hidden" name="code" value="${esc(code)}">${me}<button class="solid wide">ادخل الروم</button></form>`
    : form === 'code' ? '<form data-form="code"><input name="code" required maxlength="5" minlength="5" autocapitalize="characters" autocomplete="off" dir="ltr" class="code" aria-label="رمز الروم" placeholder="ABCDE"><button class="solid wide">التالي</button></form>'
      : `<form data-form="create">${modeCards(homeMode, 'homemode').replace('"modes"', '"modes mini"')}<p id="modeabout">${modeAbout()}</p>${me}<button class="solid wide">افتح الروم</button></form>`}
  ${back}${code ? '<button type="button" class="link" data-act="fresh">أريد فتح روم جديد</button>' : ''}</div>
  <div class="foot">${btn('dlg', 'palette', 'الثيمات', 'link', 'data-kind="ui" data-k="themes"')}${btn('dlg', 'cup', 'مستواي', 'link', 'data-kind="stats" data-k="stats"')}${btn('dlg', 'gear', 'الإعدادات', 'link', 'data-kind="sound"')}${Admin.key ? btn('admin', 'shield', 'لوحة الأدمن', 'link') : ''}</div>`;
}

// ------------------------------------------------------------------ الروم

function render() {
  document.body.dataset.phase = S.phase;
  document.body.dataset.mode = S.mode;
  top_();
  nowLine();
  queue();
  play();
  seats();
  tabs();
  panel();
  bar();
  live();
  Easel.sync();
  Reader.tick();
  Stats.watch();
  if ($('#splash').dataset.of !== sceneOf()) $('#splash').hidden = true;
  stage();
  const c = $('#check');
  const ask = S.me.check || S.me.afk;
  document.title = ask ? 'هل أنت هنا؟' : `${PHASES[S.phase]} | مين الدخيل؟`;
  if (ask) {
    paint(c, `<h2>هل أنت هنا؟</h2><p>${S.me.afk ? 'سُجّلت AFK لأنك لم ترد، وتكمل اللعبة بدونك.' : 'إذا لم ترد خلال <time data-end="' + S.me.check + '"></time> تكمل اللعبة بدونك.'}</p>${btn('here', null, S.me.afk ? 'رجعت' : 'أنا هنا', 'solid wide')}`);
    if (!c.open) c.showModal();
  } else if (c.open) c.close();
}

function top_() {
  const ic = (act, i, l, d) => btn(act, i, l, 'ic', `title="${l}" ${d}`);
  paint($('#top'), `<div class="brand"><h1>${MODES[S.mode].name}</h1><button type="button" class="link codebtn" data-act="copy" data-k="copytop" title="انسخ الرابط"><bdi>${S.code}</bdi>${icon(S.locked ? 'lock' : 'copy')}</button></div>
  <div class="tools">${btn('copy', 'plus', 'ادعُ أصحابك', 'ghost')}${S.me.role ? btn('dlg', S.me.role, `دورك: ${ROLES[S.me.role]}`, `rolechip r-${S.me.role}`, 'data-kind="role"') : ''}${ic('dlg', 'book', 'القوانين', 'data-kind="rules"')}${S.me.host ? ic('dlg', 'shield', 'إدارة الروم', 'data-kind="guard"') : ''}${Admin.key ? ic('admin', 'crown', 'لوحة الأدمن', '') : ''}${ic('dlg', 'palette', 'الثيمات', 'data-kind="ui" data-k="themes"')}${ic('dlg', 'gear', 'الإعدادات', 'data-kind="sound"')}${ic('dlg', 'leave', 'خروج', 'data-kind="leave"')}</div>`);
}
function nowLine() {
  const wait = S.pause ? `<div class="line pause"><p>الوقت متوقف. ${S.pause.length ? `ننتظر رجوع ${S.pause.map(esc).join(' و')} بعد التحديث` : 'نكمل الآن'}</p>${S.me.host ? `<div>${btn('skip', null, 'أكملوا بدونهم', 'ghost', 'data-k="go"')}</div>` : ''}</div>` : '';
  paint($('#now'), wait + (Voice.locked() ? `<div class="line"><p>صوت الروم متوقف في متصفحك.</p><div>${btn('unlock', null, 'شغّل الصوت', 'solid')}</div></div>` : ''));
}
function queue() {
  paint($('#queue'), S.waiting.length ? `<ul>${S.waiting.map((w) => `<li class="door"><div class="face">${Art.pfp(w.look)}</div><p><b>${esc(w.name)}</b> يحاول الدخول<span>${esc(w.why)}</span></p><div>${btn('admit', null, 'وافق', 'yes', `data-id="${w.id}" data-v="1"`)}${btn('admit', null, 'ارفض', 'no', `data-id="${w.id}"`)}</div></li>`).join('')}</ul>` : '');
}

/** بعض الألعاب تستعمل المرحلة نفسها لفعل آخر. */
const phaseName = () => ({ phonewrite: S.me.task === 'draw' ? 'الرسم' : '', cardswrite: 'اختيار البطاقة', cardsvote: 'الحكم', whoseread: 'الكشف', whosevote: 'التخمين', bombact: 'القنبلة' }[S.mode + S.phase] || PHASES[S.phase]);
/** رأس المرحلة: رقم الجولة واسم المرحلة والوقت. */
const head = (note = '') => `<div class="qhead"><span>${S.mode === 'mafia' ? (S.round.day ? `اليوم ${S.round.day}` : '') : `${['taboo', 'draw'].includes(S.mode) ? 'الدور' : 'الجولة'} ${S.no} من ${S.round.total || S.opts.rounds}`}</span><b>${phaseName()}</b>${S.endsAt ? `<time data-end="${S.endsAt}" data-total="1"></time>` : `<span>${note || 'بلا وقت'}</span>`}</div>`;
const LABEL = { mafia: ['عدد المافيا', (n) => n || 'تلقائي'], night: ['مدة الليل', (n) => `${n} ث`], turn: ['دور كل لاعب في الكلام', (n) => (n ? `${n} ث` : 'بدون')], last: ['الكلمة الأخيرة', (n) => (n ? `${n} ث` : 'بدون')], act: ['وقت الشرح', (n) => `${n} ث`], rounds: ['عدد الجولات', (n) => n], write: ['وقت الكتابة', (n) => `${n} ث`], talk: ['وقت النقاش', (n) => (n ? `${n / 60} د` : 'مفتوح')], vote: ['وقت التصويت', (n) => `${n} ث`] };

const screens = {
  lobby() {
    const o = S.opts;
    const fun = !!party[S.mode];
    const n = S.players.filter((p) => p.on && !p.afk).length;
    const pick = (k) => seg(LABEL[k][0], `o-${k}`, OPTS[S.mode][k].map((v) => [v, LABEL[k][1](v)]), o[k], `data-opt="${k}"`);
    const flag = (k, l) => `<label class="check"><input type="checkbox" data-opt="${k}" data-k="o${k}"${o[k] ? ' checked' : ''}> ${l}</label>`;
    const maf = S.mode === 'mafia';
    const { min } = MODES[S.mode];
    const set = maf ? mafiaSetup() : fun ? partySetup() : !S.me.host ? `<p class="sum">${o.rounds} جولات، ${o.write} ثانية للكتابة، و${o.talk ? `${o.talk / 60} دقيقة للنقاش` : 'نقاش بلا وقت'}. الأسئلة: ${o.cats.map((c) => CATS[c]).join('، ')}.</p>`
        : `<div class="setup"><fieldset class="cats"><legend>أنواع الأسئلة</legend><div>${Object.entries(CATS).map(([k, l]) => `<label><input type="checkbox" data-cat="${k}" data-k="c${k}"${o.cats.includes(k) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
      <div class="pair2">${pick('rounds')}${pick('talk')}${pick('write')}${pick('vote')}${pick('turn')}</div>${flag('show', 'اكشف سؤال الأغلبية وقت النقاش')}${flag('quiet', 'اكتم المايكات وقت الكتابة والتصويت')}</div>`;
    return `<section class="lobby"><div class="invite"><p>رمز الروم</p><strong dir="ltr">${S.code}</strong>${btn('copy', 'copy', 'انسخ رابط الدعوة', 'solid', 'data-k="copybig"')}</div>
      ${S.me.host ? `${modeCards(S.mode, 'mode').replace('"modes"', '"modes mini"')}<p id="modeabout">${MODE_TEXT[S.mode]}</p><div class="mid">${btn('anymode', 'dice', 'لعبة عشوائية', 'link')}</div>` : ''}
      ${set}${n < min ? `<p class="sum strong">نحتاج ${min} لاعبين على الأقل لنبدأ.</p>` : S.me.host ? '' : '<p class="sum strong">بانتظار المضيف ليبدأ.</p>'}</section>`;
  },
  write() {
    const r = S.round;
    if (!S.me.in) return `<section class="q">${head()}<h2>دخلت أثناء الجولة</h2><p class="sub">تتفرج على هذه، وتلعب من الجولة القادمة.</p></section>`;
    const sent = S.me.answer && editing !== r.id;
    const list = S.players.filter((p) => p.in);
    const form = sent ? `<div class="sent"><p>${esc(S.me.answer)}</p>${btn('edit', 'pen', 'عدّل جوابك', 'link')}</div>`
      : r.type === 'who' ? `<div class="whos">${list.map((p) => `<button type="button" data-act="who" data-id="${p.id}"><span class="face">${face(p)}</span><span>${esc(p.name)}</span></button>`).join('')}</div>`
        : `<form data-form="answer" class="ansform"><input id="ans" data-keep name="text" required maxlength="80" autocomplete="off" ${r.type === 'num' ? 'inputmode="decimal" placeholder="اكتب رقمًا"' : 'placeholder="اكتب جوابك"'} aria-label="جوابك" value="${esc(S.me.answer)}"><button class="solid">أرسل</button></form>`;
    return `<section class="q">${head()}<h2>${esc(S.me.question)}</h2>${form}<p class="sub">${sent ? 'وصل جوابك. ننتظر الباقين.' : 'قد تكون أنت الدخيل. لا تقل سؤالك لأحد.'}</p></section>`;
  },
  talk() {
    const on = S.players.filter((p) => p.in && p.on && !p.afk);
    const need = Math.floor(on.length / 2) + 1;
    return `<section class="q">${head()}${question()}<p class="sub">اسألوا بعض ليش هذا الجواب. التصويت يبدأ عندما يجهز ${need}، والجاهزون الآن ${on.filter((p) => p.done).length}.</p></section>${cards()}`;
  },
  vote() {
    const on = S.players.filter((p) => p.in && p.on && !p.afk);
    return `<section class="q">${head()}<h2>${S.me.in ? 'مين الدخيل؟' : 'اللاعبون يصوّتون'}</h2><p class="sub">${S.round.question ? `السؤال كان: ${esc(S.round.question)}` : S.me.in ? `سؤالك كان: ${esc(S.me.question)}` : ''}</p><p class="sub">${S.me.in ? (S.me.vote ? 'سُجّل صوتك، وتقدر تغيّره حتى ينتهي التصويت.' : 'اضغط على صاحب الجواب الغريب.') : ''} صوّت ${on.filter((p) => p.done).length} من ${on.length}.</p></section>${cards()}`;
  },
  result() {
    const r = S.round;
    const next = S.me.host ? btn('skip', null, r.void ? 'أعد الجولة' : S.no >= S.opts.rounds ? 'النتيجة النهائية' : 'الجولة التالية', 'solid') : '';
    if (r.void) return `<section class="q">${head()}<h2>${esc(r.void)}</h2>${next}</section>`;
    const o = who(r.odd, r.oddName);
    return `<section class="q res">${head()}<div class="odd"><span class="halo">${face(o)}</span><div><p>${r.caught ? 'انكشف الدخيل' : 'نجا الدخيل'}</p><h2>${esc(r.oddName)}</h2></div></div>
      <div class="two qs"><p><small>سؤال الكل</small>${esc(r.question)}</p><p class="x"><small>سؤال الدخيل</small>${esc(r.other)}</p></div>${next}</section>${cards()}`;
  },
  end() {
    const list = [...S.players].sort((a, b) => b.score - a.score);
    const top = list[0].score;
    const wins = list.filter((p) => p.score === top);
    return `<section class="q">${top ? `<p class="sub">${wins.length > 1 ? 'تعادل في المركز الأول' : 'الفائز'}</p><h2 class="win">${wins.map((p) => esc(p.name)).join(' و')}</h2>` : '<h2>لا أحد أخذ نقاطًا</h2>'}
      <ol class="rank">${list.map((p) => `<li class="${top && p.score === top ? 'first' : ''}"><b>${list.findIndex((x) => x.score === p.score) + 1}</b><span class="face">${face(p)}</span>${nameTag(p, p.id === S.me.id ? ' (أنت)' : '')}${cups(p)}<em>${p.score}</em></li>`).join('')}</ol></section>${nextGame()}`;
  }
};
/** كم لعبة فاز بها في هذا الروم. */
const cups = (p) => (p.wins ? `<span class="cups" title="فاز بـ ${p.wins}">${icon('cup')}${p.wins}</span>` : '');
/** وقت النقاش: سؤال الأغلبية إن كان مكشوفًا، وتنبيه خاص بالدخيل لا يراه غيره. */
/** وقت الأدوار: السؤال بخط صغير فوق المتكلم، ومع تنبيه الدخيل. */
function oddNote() {
  const q = S.round.question;
  return `${q ? `<p class="sub">${esc(q)}</p>` : ''}${S.me.in && q && S.me.question !== q ? `<div class="secret"><b>أنت الدخيل</b><p>سؤالك كان: ${esc(S.me.question)}</p></div>` : ''}`;
}
function question() {
  const q = S.round.question;
  if (!q) return `<h2>${S.me.in ? esc(S.me.question) : 'تناقشوا في الأجوبة'}</h2>${S.me.in ? '<p class="sub">هذا سؤالك أنت، وقد لا يكون سؤال الباقين.</p>' : ''}`;
  return `<h2>${esc(q)}</h2>${S.me.in && S.me.question !== q ? `<div class="secret"><b>أنت الدخيل</b><p>سؤالك كان: ${esc(S.me.question)}<br>لا أحد يرى هذا غيرك. أقنعهم أنك جاوبت على سؤالهم.</p></div>` : ''}`;
}
function cards() {
  const r = S.round;
  const voting = S.phase === 'vote' && S.me.in;
  const over = S.phase === 'result';
  return `<section class="cards">${r.answers.map((a) => {
    const p = who(a.id, a.name);
    const mine = a.id === S.me.id;
    const votes = over ? r.votes.filter((v) => v.to === a.id) : [];
    const pts = over && r.points[a.id];
    return `<button type="button" class="card${over && r.odd === a.id ? ' x' : ''}${S.me.vote === a.id && !over ? ' picked' : ''}${p.on === false ? ' away' : ''}${S.turn === a.id ? ' now' : ''}" data-act="${voting ? 'vote' : 'person'}" data-id="${a.id}" data-k="a${a.id}" data-num="${p.num}" ${voting && mine ? 'disabled' : ''} ${voting ? `aria-pressed="${S.me.vote === a.id}"` : ''}>
      <span class="halo">${face(p)}${p.mic ? `<i>${icon('mic')}</i>` : ''}</span><span class="txt">${nameTag(p, mine ? ' (أنت)' : '')}<strong${a.text ? '' : ' class="none1"'}>${esc(a.text) || 'لم يجب'}</strong></span>
      ${p.done && !over ? `<i class="ok" title="${S.phase === 'vote' ? 'صوّت' : 'جاهز'}">${icon('check')}</i>` : ''}${pts ? `<em class="pts" dir="ltr">+${pts}</em>` : ''}
      ${votes.length ? `<small class="by">صوّت له: ${votes.map((v) => esc(v.name)).join('، ')}</small>` : ''}</button>`;
  }).join('')}</section>`;
}
function play() {
  const el = $('#play');
  // خطوة جديدة: ما بقي في خانة الخطوة السابقة لا ينتقل إليها
  const rid = S.round ? S.round.id : '';
  if (el.dataset.rid !== rid) { el.dataset.rid = rid; el.querySelectorAll('[data-keep]').forEach((x) => x.removeAttribute('data-keep')); }
  // التركيز على خانة الجواب مرة واحدة في كل جولة، وعلى الجوال لا نفتح لوحة المفاتيح في وجهه
  paint(el, (S.round && S.round.kind === 'mafia' ? mafiaScreens : (S.round && party[S.round.kind]) || screens)[S.phase]());
  const key = `${S.phase}${S.round && S.round.id}${editing}${S.mode === 'bomb' && S.round ? S.round.star : ''}`;
  if (el.dataset.key !== key) {
    el.dataset.key = key;
    $('#court').scrollTo({ top: 0, behavior: 'instant' });
    if (S.phase === 'write' && matchMedia('(pointer:fine)').matches) $('#ans')?.focus();
    if (S.phase === 'act' && matchMedia('(pointer:fine)').matches) $('#guess')?.focus();
    if (S.phase === 'write' && matchMedia('(pointer:fine)').matches) $('#w0')?.focus();
  }
}

function seat(p) {
  const badge = p.silenced ? `<i class="bad" title="مكتوم">${icon('quiet')}</i>` : p.mic ? `<i title="المايك مفتوح">${icon('mic')}</i>` : '';
  const line = !p.on ? 'غير متصل' : p.afk ? 'AFK' : S.mode === 'cards' && S.round && ['write', 'vote'].includes(S.phase) && p.id === S.round.judge ? 'الحكم' : S.mode === 'cards' && S.phase === 'vote' ? '' : S.mode === 'bomb' && S.phase === 'act' && p.in ? (p.id === S.round.star ? 'معه القنبلة' : '') : S.phase === 'write' && p.in ? (p.done ? (['story', 'phone', 'cards'].includes(S.mode) ? 'خلّص' : 'جاوب') : S.mode === 'cards' ? 'يختار' : S.mode === 'phone' && S.me.task === 'draw' ? 'يرسم' : 'يكتب') : S.phase === 'vote' && p.in ? (p.done ? 'خلّص' : 'يختار') : S.mode === 'draw' && S.phase === 'act' && p.in ? (p.id === S.round.star ? 'يرسم' : p.done ? 'عرفها' : 'يخمّن') : S.round && !p.in && S.phase !== 'end' ? 'يتفرج' : p.host ? 'المضيف' : '';
  return `<button type="button" class="seat${p.on && !p.afk ? '' : ' away'}${['write', 'vote', 'act'].includes(S.phase) && p.done ? ' done' : ''}" data-act="person" data-id="${p.id}" data-k="p${p.id}" data-num="${p.num}">
    <span class="halo">${face(p)}${badge}</span><span class="plate">${nameTag(p, p.id === S.me.id ? ' (أنت)' : '')}${p.title ? `<em class="ttl">${esc(p.title)}</em>` : ''}<small>${line}</small></span></button>`;
}
/** في الكتابة والبداية كل اللاعبين هنا. بعدها تصير البطاقات هي المقاعد، ويبقى هنا المتفرجون. */
function seats() {
  const all = ['lobby', 'write', 'act'].includes(S.phase) || (['story', 'phone', 'cards'].includes(S.mode) && ['read', 'vote'].includes(S.phase)) || (S.mode === 'bomb' && S.phase === 'result') || (['quip', 'fib', 'stop', 'rather'].includes(S.mode) && S.phase === 'vote') || (['taboo', 'draw', 'stop'].includes(S.mode) && S.phase === 'result') || (S.round && S.round.void);
  const list = S.phase === 'end' ? [] : S.players.filter((p) => all || !p.in);
  paint($('#seats'), list.length ? `${all ? '' : '<h3>يتفرجون</h3>'}<div class="seats">${list.map(seat).join('')}</div>` : '');
}

function tabs() {
  const list = [['chat', 'المحادثة', unread], ['people', 'اللاعبون', S.players.length]];
  paint($('#tabs'), list.map(([k, l, c]) => `<button type="button" data-act="tab" data-tab="${k}" data-k="t${k}" aria-pressed="${tab === k}">${l}${c ? ` <em>${c}</em>` : ''}</button>`).join('') + btn('side', 'x', 'أغلق', 'closer'));
  $('#chatform').hidden = tab !== 'chat';
  if (tab !== 'chat' || !S.me.chat) $('#gifs').hidden = true;
  const { chat } = S.me;
  $('#chattext').disabled = $('#gifbtn').disabled = !chat;
  $('#chattext').placeholder = { all: 'اكتب رسالة', mafia: 'رسالة للمافيا فقط', dead: 'رسالة للأموات فقط' }[chat] || (S.me.voice === 'muted' ? 'كتم المضيف صوتك' : S.me.voice === 'hush' ? 'أنت مكتوم اليوم' : 'المحادثة مقفلة الآن');
}
function panel() {
  const el = $('#panel');
  const stick = el.scrollHeight - el.scrollTop - el.clientHeight < 60 || el.dataset.tab !== tab;
  if (tab === 'chat') {
    paint(el, chats.map((m) => (m.sys ? `<p class="sys">${esc(m.text)}</p>` : `<article class="msg${m.ch && m.ch !== 'all' ? ` ch-${m.ch}` : ''}">${m.ch && m.ch !== 'all' ? `<em>${m.ch === 'mafia' ? 'المافيا' : 'الأموات'}</em>` : ''}<b${m.color ? ` style="color:${m.color}"` : ''}>${esc(m.name)}</b><small>${clock(m.at)}</small>${m.gif ? gifImg(m.gif) : `<p>${esc(m.text)}</p>`}</article>`)).join(''));
  } else {
    paint(el, [...S.players].sort((a, b) => b.score - a.score).map((p) => `<button type="button" class="row${p.on && !p.afk ? '' : ' away'}" data-act="person" data-id="${p.id}" data-k="r${p.id}" data-num="${p.num}"><span class="face">${face(p)}</span><span class="nm">${nameTag(p)}<small>${[p.host ? 'المضيف' : '', p.role ? ROLES[p.role] : '', p.alive === false && p.in ? 'خارج اللعبة' : '', p.on ? (p.afk ? 'AFK' : '') : 'غير متصل'].filter(Boolean).join('، ')}</small></span>${cups(p)}${p.silenced ? icon('quiet') : p.mic ? icon('mic') : ''}${p.on ? `<i class="net n${p.net}" role="img" aria-label="${NET[p.net]}" title="${NET[p.net]}"></i>` : ''}<em class="score">${p.score}</em></button>`).join(''));
  }
  el.dataset.tab = tab;
  if (stick && tab === 'chat') el.scrollTo({ top: el.scrollHeight, behavior: 'instant' });
}

/** من يسمعني الآن؟ سطر واحد فوق الشريط، ولونه لون الحالة. */
function voiceLine() {
  const v = S.me.voice;
  if (['lobby', 'end'].includes(S.phase) && !['muted', 'free'].includes(v)) return '';
  const now = byId(S.turn || (S.round && S.round.accused));
  const text = {
    free: 'صلاحية الأدمن: الكل يسمعك في كل وقت', open: 'الكلام مفتوح، والكل يسمعك', turn: S.phase === 'act' && !S.opts.quiet ? 'دورك، والكل يسمعك' : 'دورك، الكل يسمعك وحدك', mafia: 'تسمعك المافيا فقط', dead: S.me.in ? S.round.deal && S.round.deal.medium && S.phase === 'night' ? 'تسمع الكل، ويسمعك الأموات والوسيط' : 'تسمع الكل، ولا يسمعك إلا الأموات' : 'تتفرج، ولا يسمعك اللاعبون',
    wait: now && S.phase === 'act' ? `يشرح ${esc(now.name)}، والتخمين كتابة` : now ? `يتكلم ${esc(now.name)}، انتظر` : 'انتظر دورك', closed: 'المايكات مقفلة في هذه المرحلة', muted: 'كتم المضيف صوتك', hush: 'كتمك الكاتم اليوم. لا تتكلم ولا تكتب، لكنك تصوّت'
  }[v];
  return `<p class="vline v-${v}"><i></i>${text}${Voice.on || !['open', 'turn', 'mafia', 'free'].includes(v) ? '' : '. مايكك مغلق'}</p>`;
}
function bar() {
  const mic = Voice.on
    ? btn('mic', S.me.speak ? 'mic' : 'quiet', S.me.speak ? 'المايك مفتوح' : 'لا يُسمع الآن', S.me.speak ? 'live' : 'wait')
    : btn('mic', 'micoff', 'افتح المايك', S.phase === 'lobby' && S.me.host ? '' : 'solid');
  const h = S.me.host;
  const maf = S.mode === 'mafia';
  const ready = S.phase === 'talk' && S.me.in && (!maf || S.me.alive) ? btn('ready', 'vote', S.me.ready ? 'لست جاهزًا' : 'جاهز للتصويت', S.me.ready ? 'active' : '') : '';
  const pass = S.phase === 'last' && S.me.voice === 'turn' ? btn('pass', 'check', 'أنهيت كلامي', 'solid') : '';
  const few = S.players.filter((p) => p.on && !p.afk).length < MODES[S.mode].min;
  const go = h && S.phase === 'lobby' ? btn('start', 'next', 'ابدأ اللعبة', few ? '' : 'solid', few ? 'disabled' : '') : '';
  const label = { write: 'أنهِ الكتابة', turns: 'تخطَّ الدور', talk: 'ابدأ التصويت', roles: maf ? 'ابدأ الليل' : 'ابدأ التلميحات', act: S.mode === 'bomb' ? '' : 'أنهِ الدور', read: 'التالي', guess: 'أكمل', morning: 'ابدأ النقاش', out: 'أكمل', ...(maf ? {} : { vote: 'أنهِ التصويت' }) }[S.phase];
  const skip = h && label ? btn('skip', 'next', label) : '';
  const stop = h && !['lobby', 'end'].includes(S.phase) ? btn('dlg', 'x', 'أوقف اللعبة', '', 'data-kind="stop"') : '';
  const memes = S.me.chat ? btn('memes', 'meme', 'ميمز', memesOpen ? 'active' : '') : '';
  const strip = memes && memesOpen ? `<div class="memes">${MEMES.map((n) => `<button type="button" data-act="react" data-n="${n}" data-k="mm${n}" aria-label="أرسل ميم"><img src="/pfp/${n}.webp" alt=""></button>`).join('')}</div>` : '';
  paint($('#bar'), `${strip}${voiceLine()}<div class="dock">${mic}${ready}${pass}${memes}${S.me.chat ? btn('board', 'sound', 'أصوات', boardOpen ? 'active' : '') : ''}${btn('side', 'chat', unread ? `المحادثة (${unread})` : 'المحادثة', 'sider')}</div>${go || skip || stop ? `<div class="dock">${go}${skip}${stop}</div>` : ''}`);
}

/** ما يتغير بين رسائل السيرفر: العدّادات وهالة المتكلم وإرسال المسودة قبل انتهاء الوقت. */
let lastTick = 0;
function live() {
  if (!S) return;
  const t = S.pause ? S.now : Date.now() + skew;
  document.querySelectorAll('[data-end]').forEach((e) => {
    const left = +e.dataset.end - t;
    const text = mmss(left);
    if (e.textContent !== text) e.textContent = text;
    e.classList.toggle('hot', left < 10_000);
  });
  document.querySelectorAll('[data-num]').forEach((e) => {
    const mine = e.dataset.id === S.me.id;
    e.classList.toggle('talking', mine ? selfTalking : Voice.speaking(+e.dataset.num, e.dataset.id));
  });
  const left = S.endsAt - t;
  if (S.endsAt && ['write', 'vote', 'night', 'turns', 'act', 'guess'].includes(S.phase) && left > 0 && left < 5000 && lastTick !== Math.ceil(left / 1000)) { lastTick = Math.ceil(left / 1000); Sfx.play('tick'); }
  if (S.phase === 'write' && S.endsAt && left < 1300 && autoSent !== S.round.id) {
    autoSent = S.round.id;
    const v = $('#ans')?.value.trim();
    if (v && v !== S.me.answer) forms.answer({ text: v });
    if (S.mode === 'phone') Easel.done();
    if (S.mode === 'stop' && $('#w0') && !S.me.answer) forms.words();
  }
}
setInterval(live, 150);

// ------------------------------------------------------------------ النوافذ

/** اختيار من خيارات قليلة ظاهرة كلها. o: كائن أو أزواج [قيمة، نص]. */
const seg = (label, name, o, sel, attr = '') => `<fieldset class="seg"><legend>${label}</legend><div>${(Array.isArray(o) ? o : Object.entries(o)).map(([k, l]) => `<label><input type="radio" name="${name}" value="${k}" data-k="${name}${k}"${k === sel ? ' checked' : ''} ${attr}><span>${l}</span></label>`).join('')}</div></fieldset>`;
const slider = (label, v, min, max, step, unit, attr) => `<label class="range"><span>${label}<output>${v}${unit}</output></span><input type="range" min="${min}" max="${max}" step="${step}" value="${v}" style="--p:${((v - min) / (max - min)) * 100}%" data-unit="${unit}" ${attr}></label>`;
document.addEventListener('input', ({ target: e }) => {
  if (e.type !== 'range') return;
  e.style.setProperty('--p', `${((e.value - e.min) / (e.max - e.min)) * 100}%`);
  $('output', e.parentElement).textContent = e.value + e.dataset.unit;
});
const field = (label, html) => `<label>${label}${html}</label>`;
const options = (o, sel) => Object.entries(o).map(([k, l]) => `<option value="${k}"${k === sel ? ' selected' : ''}>${esc(l)}</option>`).join('');

const opened = {}; // ما يُنفَّذ بعد فتح نافذة معينة
const dialogs = {
  guard() {
    const g = S.guard;
    const box = (k, l) => `<label class="check"><input type="checkbox" data-guard="${k}"${g[k] ? ' checked' : ''}> ${l}</label>`;
    return `<h2>إدارة الروم</h2><div class="stack"><h3>الباب</h3><label class="check"><input type="checkbox" data-lock="1"${S.locked ? ' checked' : ''}> اقفل الروم فلا يدخله أحد جديد</label>${box('device', 'حساب واحد لكل جهاز، وما زاد يحتاج موافقتك')}${box('everyone', 'كل من يدخل يحتاج موافقتك')}<p class="hint">من تخرجه لا يعود من جهازه إلا بموافقتك. الروم يتسع لـ ${MAX} لاعبًا.</p>
    <h3>الحضور</h3>${field('اسأل «هل أنت هنا؟» بعد خمول', `<select data-guard="idle">${options({ 3: '3 دقائق', 5: '5 دقائق', 10: '10 دقائق', 20: '20 دقيقة', 0: 'لا تسأل' }, String(g.idle))}</select>`)}${box('kick', 'أخرج من يبقى AFK خمس دقائق')}<h3>المرح</h3>${box('board', 'اسمح بالساوند بورد')}<p class="hint">لكتم لاعب أو إخراجه أو تسليمه الاستضافة، اضغط على صورته.</p></div>`;
  },
  person({ id }) {
    const p = byId(id);
    if (!p) return '<h2>غادر الروم</h2>';
    const top = `<div class="who"><span class="face">${face(p)}</span><div><h2>${esc(p.name)}</h2><p>${p.host ? 'المضيف، ' : ''}${p.score} نقطة، <bdi>#${p.tid}</bdi></p></div></div>`;
    if (p.id === S.me.id) return top + dialogs.me(p);
    const route = Voice.route(p.id);
    const vol = slider('صوته عندك أنت', Voice.volume(p.id), 0, 100, 5, '%', `data-volume="${p.id}"`) + (route ? `<p class="hint">${route}</p>` : '');
    const d = `data-id="${p.id}"`;
    return top + vol + (S.me.host ? `<h3>للمضيف</h3><div class="grid">${btn('mute', null, p.silenced ? 'ألغِ الكتم' : 'اكتمه عن الكل', 'ghost', `${d} data-v="${p.silenced ? '' : 1}"`)}${btn('hand_over', null, 'سلّمه الاستضافة', 'ghost', d)}${btn('kick', null, 'أخرجه', 'no', d)}</div>` : '');
  },
  stop: () => `<h2>توقف اللعبة؟</h2><p>يرجع الكل إلى البداية وتُمسح النقاط.</p><div class="acts">${btn('lobby', null, 'أوقفها', 'no')}${btn('close', null, 'أكملوا', 'ghost')}</div>`,
  leave: () => `<h2>تغادر الروم؟</h2><p>${S.me.host ? 'تنتقل الاستضافة إلى لاعب آخر.' : 'يصبح مقعدك فارغًا وتضيع نقاطك.'}</p><div class="acts">${btn('leave', null, 'غادر', 'no')}${btn('close', null, 'ابقَ', 'ghost')}</div>`
};
function openDialog(kind, args = {}) {
  const d = $('#dlg');
  if (Voice.testing) Voice.test(false);
  d.dataset.kind = kind;
  d.innerHTML = `<button type="button" class="closex" data-act="close" aria-label="أغلق">${icon('x')}</button>${dialogs[kind](args)}`;
  d.classList.toggle('big-dlg', kind.startsWith('adm'));
  if (!d.open) d.showModal();
  d.scrollTo({ top: 0, behavior: 'instant' });
  if (opened[kind]) opened[kind]();
}
$('#dlg').addEventListener('close', () => { if (Voice.testing) Voice.test(false); });
$('#check').addEventListener('cancel', (e) => e.preventDefault());
$('#dlg').addEventListener('click', (e) => { if (e.target === e.currentTarget) e.target.close(); });
const close = () => $('#dlg').close();

// ------------------------------------------------------------------ الأفعال

async function toggleMic() {
  if (Voice.on) { wantMic = false; Voice.stop(); say('mic', { on: false }); return bar(); }
  try {
    await Voice.unlock();
    await Voice.start();
    if (!S || !Voice.on) return Voice.stop();
    wantMic = true;
    say('mic', { on: true });
    render();
  } catch (e) { toast(e.message); }
}
const send = (type, f = () => ({})) => (d) => { say(type, f(d)); if ($('#dlg').open) close(); };
const idv = (d) => ({ id: d.id, on: !!d.v });
const acts = {
  dlg: (d) => openDialog(d.kind, d),
  person: (d) => openDialog('person', d),
  close,
  here: () => say('here'),
  admit: (d) => say('admit', { id: d.id, accept: !!d.v }),
  cancel_wait() { const { code } = waiting; waiting = null; say('cancel_wait'); home(code); },
  tab(d) { tab = d.tab; if (tab === 'chat') unread = 0; tabs(); panel(); bar(); },
  side() { document.body.classList.toggle('sideopen'); if (document.body.classList.contains('sideopen')) acts.tab({ tab: 'chat' }); },
  mic: toggleMic,
  unlock: () => Voice.unlock().then(nowLine),
  start: () => say('start'),
  mode: (d) => say('mode', { mode: d.m }),
  homemode(d) { homeMode = d.m; store.set('mode', homeMode); document.querySelectorAll('.mode').forEach((b) => b.setAttribute('aria-pressed', b.dataset.m === homeMode)); $('#modeabout').innerHTML = modeAbout(); },
  pass: () => say('pass'),
  memes() { memesOpen = !memesOpen; if (memesOpen && boardOpen) acts.board(); bar(); },
  anymode() { const l = Object.keys(MODES).filter((k) => k !== S.mode && S.players.filter((p) => p.on && !p.afk).length >= MODES[k].min); if (!l.length) return toast('تحتاجون لاعبين أكثر.'); const m = l[Math.floor(Math.random() * l.length)]; Sfx.play('pop'); say(S.phase === 'end' ? 'next' : 'mode', { mode: m }); },
  react: (d) => say('react', { n: +d.n }),
  pick(d) { Sfx.play('pick'); say('pick', { id: d.id, ...(altOn() ? { alt: true } : {}) }); },
  skip: () => say('skip'),
  lobby: send('lobby'),
  edit() { editing = S.round.id; render(); },
  who(d) { editing = ''; Sfx.play('pick'); say('answer', { round: S.round.id, id: d.id }); },
  ready: () => say('ready', { on: !S.me.ready }),
  vote(d) { Sfx.play('pick'); say('vote', { id: d.id }); },
  mute: send('mute', idv),
  kick: send('kick', idv),
  hand_over: send('hand_over', idv),
  leave() { say('leave'); store.del('seat'); quit(); },
  async copy() {
    const url = `${location.origin}/s/${S.code}`;
    try { await navigator.clipboard.writeText(url); toast('نُسخ رابط الدعوة، أرسله لأصحابك.'); } catch { prompt('انسخ الرابط', url); }
  },
  update() { store.del('tried', sessionStorage); refresh('manual'); },
  giveup() { if (ws) { ws.onclose = ws.onmessage = ws.onopen = null; ws.close(); ws = null; } quit(); },
  resume() { const s = store.get('seat'); if (s) { session = s; enter('join', s); } },
  hometab(d) { homeTab = d.t; home(); },
  fresh() { history.replaceState(null, '', '/'); home(); }
};
document.addEventListener('click', (e) => {
  const b = e.target.closest('[data-act]');
  if (b && acts[b.dataset.act]) acts[b.dataset.act](b.dataset);
});
document.addEventListener('change', ({ target: e }) => {
  const { guard, opt, cat, lock } = e.dataset;
  if (guard) say('guard', { [guard]: guard === 'idle' ? +e.value : e.checked });
  if (lock) say('lock', { on: e.checked });
  if (opt) say('opts', { [opt]: e.type === 'checkbox' ? e.checked : +e.value });
  if (cat) say('opts', { cats: [...document.querySelectorAll('[data-cat]:checked')].map((x) => x.dataset.cat) });
});

const forms = {
  create(f) { store.set('name', f.name); enter('create', { ...f, ...myCard(), mode: homeMode }); },
  join(f) { store.set('name', f.name); enter('join', { ...f, ...myCard() }); },
  code(f) { history.replaceState(null, '', `/s/${encodeURIComponent(f.code.toUpperCase())}`); home(); },
  answer(f) { editing = ''; say('answer', { round: S.round.id, text: f.text }); },
  chat(f, form) { const text = $('#chattext').value.trim(); if (text) say('chat', { text }); form.reset(); }
};
document.addEventListener('submit', (e) => {
  const kind = e.target.dataset.form;
  if (!kind) return;
  e.preventDefault();
  forms[kind](Object.fromEntries(new FormData(e.target, e.submitter)), e.target);
});

Voice.onframe = (bytes) => { if (wsReady() && ws.bufferedAmount < 32_000) ws.send(bytes); };
Voice.signal = (to, data) => { if (wsReady()) say('rtc', { to, data }); };
Voice.relay = (to, on) => { if (wsReady()) say('relay', { to, on }); };
Voice.onlevel = (t) => { selfTalking = t; if (t) active(true); };

// ------------------------------------------------------------------ البداية

/** يستدعيها extra.js بعد أن يكتمل تحميل كل الملفات. */
function start() {
  if (back && back.door) { const { door } = back; back = null; document.body.dataset.phase = 'home'; return enter('join', { code: door, name: store.get('name'), ...myCard() }); }
  const saved = store.get('session', sessionStorage);
  if (saved && location.pathname.toUpperCase() === `/S/${saved.code}`) {
    arrive(back ? 'تحدّثت اللعبة' : 'نرجّعك إلى الروم', 'لحظات وتكمل من نفس المكان.');
    session = saved;
    connect(() => say('join', { ...saved, device: Prefs.device }));
  } else home();
}
