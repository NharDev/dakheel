/* global Art, Voice, Prefs, $, S, store, on, acts, forms, dialogs, btn, esc, field, say, toast, openDialog, close, connect, face, wsReady, setLook, start, splash, show */
/** الشكل الشخصي ولوحة الأدمن. */

// ------------------------------------------------------------------ الشكل الشخصي

const FRAMES = { '': 'بدون', gold: 'ذهبي', ice: 'جليدي', fire: 'ناري', royal: 'ملكي', rainbow: 'متحرك' };
const NAME_COLORS = ['', '#e9c46a', '#f2a097', '#8fd6ab', '#7cc8ff', '#c7a6ff', '#ff8fc0'];
let draft = null; // { look, color, frame, picUrl للمعاينة, pic: لم يتغير | null | data url }

function styler(p, kind = 'style') {
  draft = { name: p.name, look: Art.norm(p.look), color: p.color, frame: p.frame, picUrl: p.pic, pic: undefined };
  return `<div class="preview" id="stprev">${stPreview()}</div>
  ${btn('pics', null, 'اختر من الصور الجاهزة', 'solid wide', `data-for="${kind}"`)}
  <label class="filebtn">أو ارفع صورة من جهازك<input type="file" id="stfile" accept="image/*"></label>
  <fieldset class="colors"><legend>لون الاسم</legend>${NAME_COLORS.map((c) => `<button type="button" data-act="st" data-key="color" data-v="${c}" style="background:${c || 'var(--ink)'}" aria-label="${c || 'بلا لون'}" aria-pressed="${c === p.color}"></button>`).join('')}<input type="color" id="stcolor" value="${p.color || '#ffffff'}" aria-label="لون آخر"></fieldset>
  <fieldset class="frames"><legend>إطار الصورة</legend>${Object.entries(FRAMES).map(([k, l]) => `<button type="button" data-act="st" data-key="frame" data-v="${k}" aria-pressed="${k === p.frame}">${l}</button>`).join('')}</fieldset>`;
}
const stPreview = () => `<span class="halo">${face({ look: draft.look, pic: draft.picUrl, frame: draft.frame })}</span><b${draft.color ? ` style="color:${draft.color}"` : ''}>${esc(draft.name)}</b>`;
function stSet(k, v) {
  draft[k] = v;
  if (k === 'look') { draft.pic = null; draft.picUrl = ''; }
  if ($('#stprev')) $('#stprev').innerHTML = stPreview();
  document.querySelectorAll(`[data-act="st"][data-key="${k}"]`).forEach((b) => b.setAttribute('aria-pressed', b.dataset.v === String(v)));
}
acts.st = (d) => stSet(d.key, d.key === 'look' ? +d.v : d.v);
const stData = () => ({ look: draft.look, color: draft.color, frame: draft.frame, ...(draft.pic === undefined ? {} : { pic: draft.pic }) });
document.addEventListener('input', ({ target: e }) => {
  if (e.id === 'stcolor') stSet('color', e.value);
  if (e.id === 'stname') stSet('name', e.value);
});
document.addEventListener('change', async ({ target: e }) => {
  if (e.id !== 'stfile' || !e.files[0]) return;
  try {
    const bmp = await createImageBitmap(e.files[0]);
    const c = Object.assign(document.createElement('canvas'), { width: 192, height: 192 });
    const s = Math.min(bmp.width, bmp.height);
    c.getContext('2d').drawImage(bmp, (bmp.width - s) / 2, (bmp.height - s) / 2, s, s, 0, 0, 192, 192);
    const url = c.toDataURL('image/jpeg', 0.82);
    stSet('picUrl', url);
    draft.pic = url;
  } catch { toast('لم نستطع قراءة هذه الصورة، جرّب صورة أخرى.'); }
});
dialogs.me = (p) => (S.me.locked
  ? '<p>شكلك مثبّت من الإدارة.</p>'
  : `${styler(p)}<div class="acts">${btn('savestyle', null, 'احفظ شكلي', 'solid')}</div>`);
acts.savestyle = () => {
  const d = stData();
  const old = store.get('style') || {};
  store.set('style', { color: d.color, frame: d.frame, pic: d.pic === undefined ? old.pic : d.pic });
  setLook(d.look);
  say('style', d);
  close();
};
/** الإدارة غيّرت اسمه أو صورته: يتغير عنده أيضًا وفي زياراته القادمة. */
on.identity = (d) => {
  store.set('name', d.name);
  setLook(Art.norm(d.look));
  store.set('style', { color: d.color, frame: d.frame, pic: d.pic });
  toast('حدّثت الإدارة اسمك أو شكلك.');
};

// ------------------------------------------------------------------ لوحة الأدمن

const Admin = { key: store.get('admin'), ok: false, rooms: [], at: null, find: '' };
{
  const m = /^#admin=([\w-]{20,})$/.exec(location.hash);
  if (m) {
    Admin.key = m[1];
    Admin.fresh = true;
    history.replaceState(null, '', location.pathname + location.search);
  }
}
const adminDo = (op, d = {}) => { if (wsReady()) say('admin_do', { op, code: Admin.at && Admin.at.code, id: Admin.at && Admin.at.id, ...d }); };
on.admin = (d) => {
  Admin.ok = d.ok;
  if (!d.ok) { store.del('admin'); Admin.key = null; if (Admin.fresh) toast('رابط الأدمن غير صحيح.'); return; }
  store.set('admin', Admin.key);
  if (Admin.fresh) { Admin.fresh = false; toast('صار هذا الجهاز جهاز الأدمن.'); acts.admin(); }
};
on.admin_list = (d) => { Object.assign(Admin, d); if ($('#cplist')) $('#cplist').innerHTML = cpList(); if ($('#dlg').open && $('#dlg').dataset.kind === 'cp' && !$('#cplist')) openDialog('cp'); if ($('#admlist')) $('#admlist').innerHTML = adminList(); };
on.admin_ok = (d) => { if (!$('#cplist')) toast(d.text); };
acts.admin = () => { Admin.cp = false; Admin.at = null; openDialog('admin'); if (wsReady()) say('admin_list'); else connect(() => say('admin_list')); };
setInterval(() => { if ($('#admlist,#cplist') && $('#dlg').open) { if (wsReady()) say('admin_list'); } }, 2500);
const admRoom = () => Admin.at && Admin.rooms.find((r) => r.code === Admin.at.code);

function adminList() {
  const q = Admin.find.trim().replace(/^#/, '').toLowerCase();
  const rooms = Admin.rooms.map((r) => ({ ...r, hit: r.players.filter((p) => !q || p.tid.includes(q) || p.name.toLowerCase().includes(q)) })).filter((r) => r.hit.length || r.code.toLowerCase().includes(q));
  return rooms.length ? rooms.map((r) => `<section class="admroom"><div class="linkrow"><b dir="ltr">${r.code}</b><small>${r.phase}</small>${btn('admroom', null, 'إدارة', 'ghost', `data-code="${r.code}"`)}</div>
    ${r.hit.map((p) => `<button type="button" class="row${p.on ? '' : ' away'}" data-act="admperson" data-code="${r.code}" data-id="${p.id}"><span class="face">${face(p)}</span><span class="nm"><b${p.color ? ` style="color:${p.color}"` : ''}>${esc(p.name)}</b><small>${p.host ? 'المضيف' : 'لاعب'}</small></span><small dir="ltr">#${p.tid}</small></button>`).join('')}</section>`).join('') : '<p class="none">لا أحد مطابق الآن.</p>';
}
dialogs.admin = () => `<h2>لوحة الأدمن</h2><div class="stack"><input id="admfind" value="${esc(Admin.find)}" placeholder="ابحث بالاسم أو المعرّف المؤقت أو رمز الروم" aria-label="بحث">
  <div id="admlist">${adminList()}</div>
  <details><summary>الموقع كله</summary><div class="stack"><form data-form="admsay" class="inline"><input name="text" required maxlength="160" placeholder="إعلان يظهر لكل الغرف" aria-label="إعلان"><button class="solid">أرسل</button></form>
  ${btn('admrestart', null, 'أعد تشغيل الخادم مع حفظ الغرف', 'ghost wide')}<p class="hint">ينقطع الاتصال ثانيتين تقريبًا ثم يعود الجميع إلى مقاعدهم.</p></div></details></div>`;
document.addEventListener('input', ({ target: e }) => { if (e.id === 'admfind') { Admin.find = e.value; $('#admlist').innerHTML = adminList(); } });
acts.admperson = (d) => { Admin.at = { code: d.code, id: d.id }; openDialog('admperson'); };
acts.admroom = (d) => { Admin.at = { code: d.code }; openDialog('admroom'); };
dialogs.admperson = () => {
  const r = admRoom();
  const p = r && r.players.find((x) => x.id === Admin.at.id);
  if (!p) return `<h2>غادر الروم</h2>${btn('admin', null, 'ارجع', 'ghost')}`;
  return `<h2>${esc(p.name)}</h2><p>المعرّف المؤقت <b dir="ltr">#${p.tid}</b>، في الروم <b dir="ltr">${r.code}</b></p><form data-form="admedit">
    <div class="two">${field('الاسم', `<input id="stname" name="name" required maxlength="20" value="${esc(p.name)}">`)}${field('لقب تحت الاسم', `<input name="title" maxlength="24" value="${esc(p.title)}">`)}</div>
    ${styler(p, 'admin')}
    <label class="check"><input type="checkbox" name="lock"${p.locked ? ' checked' : ''}> ثبّت الشكل فلا يقدر يغيّره</label>
    <button class="solid wide">طبّق عند الجميع</button></form>
    <div class="acts">${p.host ? '' : btn('admdo', null, 'اجعله المضيف', 'ghost', 'data-op="host"')}${btn('admdo', null, 'أخرجه', 'no', 'data-op="kick"')}${btn(Admin.cp ? 'cp' : 'admin', null, 'ارجع', 'ghost')}</div>`;
};
dialogs.admroom = () => {
  const r = admRoom();
  if (!r) return `<h2>أُغلق الروم</h2>${btn('admin', null, 'ارجع', 'ghost')}`;
  return `<h2>الروم <bdi>${r.code}</bdi></h2><p>${r.phase}</p>
    <form data-form="admsay" class="inline"><input name="text" required maxlength="160" placeholder="إعلان لهذا الروم" aria-label="إعلان"><button class="ghost">أرسل</button></form>
    <div class="acts">${btn('admdo', null, 'أغلق الروم', 'no', 'data-op="close"')}${btn('admin', null, 'ارجع', 'ghost')}</div>`;
};
acts.admdo = (d) => { adminDo(d.op); admBack(); };
acts.admrestart = () => { adminDo('restart'); close(); };
forms.admedit = (f) => { adminDo('edit', { name: f.name, title: f.title, lock: !!f.lock, ...stData() }); admBack(); };
forms.admsay = (f, form) => { adminDo('say', { ...f, code: Admin.at && Admin.at.code }); form.reset(); };

// ------------------------------------------------------------------ لوحة P: التحكم بالروم الذي أنا فيه

const admBack = () => (Admin.cp && S ? acts.cp() : acts.admin());
acts.cp = () => { Admin.cp = true; Admin.at = { code: S.code }; openDialog('cp'); say('admin_list'); };
const cpRoom = () => Admin.rooms.find((r) => S && r.code === S.code);
const power = (p, k, l) => `<label class="check"><input type="checkbox" data-free="${k}" data-id="${p.id}"${p.free[k] ? ' checked' : ''}> ${l}</label>`;
function cpList() {
  const r = cpRoom();
  if (!r) return '<p class="none">لحظات...</p>';
  const me = r.players.find((p) => p.id === S.me.id);
  return `${me ? `<div class="powers">${power(me, 'talk', 'أتكلم في أي وقت، ويسمعني الكل')}${power(me, 'chat', 'أكتب في المحادثة في أي وقت')}</div>` : ''}
    <div>${r.players.map((p) => `<div class="cprow"><button type="button" class="row${p.on ? '' : ' away'}" data-act="cpedit" data-id="${p.id}"><span class="face">${face(p)}</span><span class="nm"><b${p.color ? ` style="color:${p.color}"` : ''}>${esc(p.name)}</b><small>${[p.id === S.me.id ? 'أنت' : '', p.host ? 'المضيف' : '', p.on ? '' : 'غير متصل'].filter(Boolean).join('، ')}</small></span></button>
      <button type="button" data-act="cpedit" data-id="${p.id}">الاسم والصورة</button>${p.id === S.me.id ? '' : `<button type="button" data-act="cpmute" data-id="${p.id}" data-v="${p.silenced ? '' : 1}" aria-pressed="${p.silenced}">${p.silenced ? 'ألغِ الكتم' : 'اكتم'}</button>`}</div>`).join('')}</div>`;
}
dialogs.cp = () => `<h2>التحكم بالروم</h2><p>يفتح ويغلق بزر <kbd>P</kbd>، على هذا الجهاز فقط.</p><div class="stack"><div id="cplist" class="stack">${cpList()}</div>
  ${['lobby', 'end'].includes(S.phase) ? '' : btn('cpskip', 'next', 'تخطَّ هذه المرحلة', 'ghost wide')}
  <form data-form="admsay" class="inline"><input name="text" required maxlength="160" placeholder="إعلان يظهر لكل من في الروم" aria-label="إعلان"><button class="ghost">أرسل</button></form>${btn('admin', null, 'كل الغرف', 'link')}</div>`;
acts.cpedit = (d) => { Admin.at = { code: S.code, id: d.id }; openDialog('admperson'); };
acts.cpmute = (d) => adminDo('mute', { id: d.id, on: !!d.v });
acts.cpskip = () => { adminDo('skip'); close(); };
document.addEventListener('change', ({ target: e }) => {
  if (!e.dataset.free) return;
  const set = Object.fromEntries([...document.querySelectorAll('[data-free]')].map((x) => [x.dataset.free, x.checked]));
  adminDo('free', { id: e.dataset.id, ...set });
});
addEventListener('keydown', (e) => {
  if (e.code !== 'KeyP' || e.repeat || e.ctrlKey || e.metaKey || e.altKey || !S || !Admin.ok) return;
  if (e.target.matches('input:not([type=checkbox],[type=radio],[type=range]),textarea,select,[contenteditable]')) return;
  e.preventDefault();
  if ($('#dlg').open && $('#dlg').dataset.kind === 'cp') close(); else acts.cp();
});

splash.announce = (d) => show(`<p>إعلان من الإدارة</p><b>${esc(d.text)}</b>`, 'result', 6000);

start();
if (Admin.key && !wsReady()) { if (!S && Admin.fresh) connect(); }
