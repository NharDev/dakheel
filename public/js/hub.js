/* global S, $, esc, btn, icon, face, who, seg, say, store, acts, dialogs, forms, close, openDialog, paint, toast, nameTag, screens, party, partySetup, partyLabel, mafiaSetup, RULES, Stats, Sfx,
   CATALOG, MODES, OPTS, CATS, MAX, LABEL, MODE_TEXT, MODE_ICON, Admin, field, options, render, homeMode:writable */
/** ما بين الألعاب: بطاقة اللعبة في الروم، ومكتبة الألعاب، وقائمة السهرة، ولوحة المضيف، والقائمة الرئيسية. */

const { GROUPS: KINDS, DEFS, PLAN_MAX } = CATALOG;
const isIdle = () => ['lobby', 'end'].includes(S.phase);
const ready1 = () => S.players.filter((p) => p.on && !p.afk).length;

// أول ما يقرأه لاعب جديد. باقي الألعاب تأخذها من قوانينها
Object.assign(RULES, {
  odd: ['مين الدخيل؟', ['الكل يصله نفس السؤال، وواحد يصله سؤال قريب منه ولا يعرف أنه الدخيل.', 'تجاوبون بصمت، ثم تنكشف الأجوبة وتتناقشون.', 'صوّتوا على الدخيل. إن نجا أخذ نقطتين.']],
  mafia: ['مافيا', ['لكل واحد دور سري. في الليل تختار المافيا ضحية.', 'في النهار تتناقشون وتصوّتون على من يخرج.', 'المدينة تفوز إذا خرجت كل المافيا.']]
});

/** كم دقيقة تأخذ اللعبة تقريبًا. الكل يخلّص عادة قبل نهاية الوقت بقليل. */
function minutes(mode, n, o = DEFS[mode]) {
  const r = o.rounds;
  const w = (o.write || 0) * 0.7;
  const v = (o.vote || 0) * 0.6;
  const t = (o.talk || (mode === 'odd' ? 150 : 0)) * 0.6;
  const s = {
    odd: () => r * (w + o.turn * n * 0.8 + t + v + 20), quip: () => r * (w + v + 15), who: () => r * (v + 8), taboo: () => r * n * (o.act + 12), spy: () => r * (o.turn * n * 0.8 + t + v + 25),
    draw: () => r * n * (o.act * 0.7 + 10), fib: () => r * (w + v + 15), stop: () => r * (w + v + 15), rather: () => r * (v + 8), story: () => r * (n * o.write * 0.9 + n * n * 4 + v + 10),
    phone: () => r * (n * (o.write + o.act) * 0.4 + n * n * 4 + v + 10), whose: () => r * (w + n * (v + 8)), cards: () => r * (w + v + 12), bomb: () => r * (o.act * 0.7 + 8), dub: () => r * (o.vote * 1.2 + o.act * 0.8 + 38 + 20), mafia: () => Math.max(2, n / 2.5) * (o.night + t + v + 35)
  }[mode]();
  return Math.max(1, Math.round(s / 60));
}
const about = (m) => `حوالي ${m === 1 ? 'دقيقة' : m === 2 ? 'دقيقتين' : m <= 10 ? `${m} دقائق` : `${m} دقيقة`}`;

// ------------------------------------------------------------------ مكتبة الألعاب

/** ماذا يحدث حين أضغط لعبة، بحسب مكاني ودوري. */
const libMode = (d) => (d.plan ? 'plan' : !S ? 'home' : !S.me.host ? (isIdle() ? 'wish' : 'look') : S.phase === 'lobby' ? 'mode' : 'next');
const LIB = {
  home: ['كل الألعاب', 'اضغط لعبة لتفتح بها رومًا.'], wish: ['اقترح لعبة', 'صورتك تظهر على اقتراحك، والمضيف يختار.'], look: ['كل الألعاب', 'بعد هذه اللعبة تقدر تقترح التالية.'],
  mode: ['اختر اللعبة', ''], next: ['اختر اللعبة التالية', 'تبدأ فورًا بنفس الفريق.'], plan: ['قائمة السهرة', `اضغط الألعاب بالترتيب الذي تريده، حتى ${PLAN_MAX} ألعاب. تبدأ كل واحدة بعد التي قبلها.`]
};
const wishers = (k) => (S ? S.wish.filter((w) => w.mode === k) : []);
const faces = (l) => (l.length ? `<span class="from">${l.map((w) => `<span class="face">${face(who(w.id, ''))}</span>`).join('')}</span>` : '');
function gameCard(k, to, note) {
  const n = S ? ready1() : 5;
  const { min, name } = MODES[k];
  const few = !!S && n < min;
  const at = to === 'plan' ? S.plan.indexOf(k) : -1;
  const on = to === 'plan' ? at >= 0 : to === 'mode' ? S.mode === k : to === 'wish' ? wishers(k).some((w) => w.id === S.me.id) : false;
  const meta = few ? `تحتاج ${min} لاعبين` : note || `${about(minutes(k, Math.max(min, n), S && S.mode === k ? S.opts : undefined))}${min > 3 ? `، من ${min} لاعبين` : ''}`;
  return `<button type="button" class="game m-${k}" data-act="gamepick" data-to="${to}" data-m="${k}" data-k="g${k}"${['mode', 'wish', 'plan'].includes(to) ? ` aria-pressed="${on}"` : ''}${(few && to === 'next') || to === 'look' ? ' disabled' : ''}>${icon(MODE_ICON[k])}<span><b>${name}</b><small>${MODE_TEXT[k]}</small><small class="meta">${meta}</small></span>${at >= 0 ? `<i class="nth">${at + 1}</i>` : ''}${faces(wishers(k))}</button>`;
}
dialogs.games = (d) => {
  const to = libMode(d);
  const [title, text] = LIB[to];
  const dice = ['mode', 'next', 'home'].includes(to) ? btn('dicepick', 'dice', 'اختاروا لي', 'ghost', `data-to="${to}"`) : '';
  return `<h2>${title}</h2><div class="libtop"><p>${text}</p>${dice}${to === 'plan' ? btn('close', null, 'تم', 'solid') : ''}</div>${Object.entries(KINDS).map(([g, l]) => `<h3>${l}</h3><div class="games">${Object.keys(MODES).filter((k) => MODES[k].group === g).map((k) => gameCard(k, to)).join('')}</div>`).join('')}`;
};
acts.gamepick = ({ m, to }) => {
  Sfx.play('pick');
  if (to === 'plan') {
    const list = S.plan.includes(m) ? S.plan.filter((k) => k !== m) : [...S.plan, m];
    return list.length > PLAN_MAX ? toast(`القائمة تتسع لـ ${PLAN_MAX} ألعاب.`) : say('plan', { list });
  }
  if (to === 'home') { homeMode = m; close(); return $('[data-form=create]').requestSubmit(); }
  if (to !== 'wish') store.set('mode', m);
  say(to, { mode: m });
  if ($('#dlg').open) close();
};
acts.dicepick = ({ to }) => {
  const l = Object.keys(MODES).filter((k) => !S || (k !== S.mode && ready1() >= MODES[k].min));
  if (!l.length) return toast('تحتاجون لاعبين أكثر.');
  acts.gamepick({ m: l[Math.floor(Math.random() * l.length)], to });
};
acts.unplan = ({ i }) => say('plan', { list: S.plan.filter((_, x) => x !== +i) });

// ------------------------------------------------------------------ الروم قبل البداية

let moreOpen = false;
let tuned = false; // غيّر المضيف إعدادًا: نحفظه لغرفه القادمة
acts.more = () => { moreOpen = !moreOpen; render(); };
const how = (k) => `<ol class="how">${RULES[k][1].slice(0, 3).map((x) => `<li>${x}</li>`).join('')}</ol>`;
const pickOpt = (k) => { const l = party[S.mode] ? partyLabel(k) : LABEL[k]; return seg(l[0], `o-${k}`, OPTS[S.mode][k].map((v) => [v, l[1](v)]), S.opts[k], `data-opt="${k}"`); };
const flagOpt = (k, l) => `<label class="check"><input type="checkbox" data-opt="${k}" data-k="o${k}"${S.opts[k] ? ' checked' : ''}> ${l}</label>`;
function oddMore() {
  const o = S.opts;
  return `<fieldset class="cats"><legend>أنواع الأسئلة</legend><div>${Object.entries(CATS).map(([k, l]) => `<label><input type="checkbox" data-cat="${k}" data-k="c${k}"${o.cats.includes(k) ? ' checked' : ''}><span>${l}</span></label>`).join('')}</div></fieldset>
    <div class="pair2">${['talk', 'write', 'vote', 'turn'].map(pickOpt).join('')}</div>${flagOpt('show', 'اكشف سؤال الأغلبية وقت النقاش')}${flagOpt('quiet', 'اكتم المايكات وقت الكتابة والتصويت')}`;
}
/** المضيف: عدد الجولات ظاهر، وباقي الإعدادات خلف زر واحد. */
function setup() {
  const maf = S.mode === 'mafia';
  if (!S.me.host) return maf ? mafiaSetup() : '';
  const more = maf ? mafiaSetup(moreOpen) : `<div class="setup">${OPTS[S.mode].rounds ? pickOpt('rounds') : ''}${moreOpen ? (S.mode === 'odd' ? oddMore() : partySetup()) : ''}</div>`;
  return `${more}${btn('more', 'gear', moreOpen ? 'أخفِ الإعدادات' : 'إعدادات أكثر', 'link', `aria-expanded="${moreOpen}"`)}`;
}
/** ما سيُلعب بعد هذه: قائمة المضيف، واقتراحات الباقين. */
function evening() {
  const h = S.me.host;
  const plan = S.plan.map((k, i) => `<li class="m-${k}">${icon(MODE_ICON[k])}<b>${MODES[k].name}</b>${h ? `<button type="button" data-act="unplan" data-i="${i}" data-k="u${i}" aria-label="احذف ${MODES[k].name}">${icon('x')}</button>` : ''}</li>`).join('');
  const asked = [...new Set(S.wish.map((w) => w.mode))].map((k) => `<li class="m-${k}">${h ? `<button type="button" class="ask" data-act="gamepick" data-to="mode" data-m="${k}" data-k="w${k}">${icon(MODE_ICON[k])}<b>${MODES[k].name}</b>${faces(wishers(k))}</button>` : `${icon(MODE_ICON[k])}<b>${MODES[k].name}</b>${faces(wishers(k))}`}</li>`).join('');
  return `<section class="side2"><h3>بعدها</h3>${plan ? `<ol class="plan">${plan}</ol>` : `<p>${h ? 'رتّب ألعاب السهرة، أو اتركها فيصوّت الكل بعد كل لعبة.' : 'تصوّتون على اللعبة التالية بعد هذه.'}</p>`}${h ? btn('dlg', 'plus', S.plan.length ? 'عدّل القائمة' : 'رتّب السهرة', 'ghost wide', 'data-kind="games" data-plan="1"') : ''}</section>
    ${asked || !h ? `<section class="side2"><h3>الاقتراحات</h3>${asked ? `<ul class="plan">${asked}</ul>` : ''}${h ? '' : btn('dlg', 'plus', 'اقترح لعبة', 'ghost wide', 'data-kind="games"')}</section>` : ''}`;
}
screens.lobby = () => {
  const k = S.mode;
  const h = S.me.host;
  const n = ready1();
  const { min, name } = MODES[k];
  if (h && tuned) { tuned = false; store.set('setups', { ...store.get('setups'), [k]: S.opts }); }
  const state = n < min ? `ناقصكم ${min - n === 1 ? 'لاعب واحد' : min - n === 2 ? 'لاعبان' : `${min - n} لاعبين`}. أرسل الرابط لأصحابك.` : h ? '' : 'بانتظار المضيف ليبدأ.';
  return `<section class="hub"><div class="pickcard m-${k}">
      <div class="phead">${icon(MODE_ICON[k])}<div><p>${h ? 'اللعبة' : 'سنلعب'}</p><h2>${name}</h2></div>${h ? btn('dlg', 'swap', 'غيّر اللعبة', 'ghost', 'data-kind="games"') : ''}</div>
      ${how(k)}<p class="long1">${about(minutes(k, Math.max(min, n), S.opts))} مع ${Math.max(min, n)} لاعبين</p>${setup()}</div>
    <aside><div class="invite"><p>رمز الروم</p><strong dir="ltr">${S.code}</strong>${btn('copy', 'copy', 'انسخ رابط الدعوة', n < min ? 'solid wide' : 'ghost wide')}</div>${state ? `<p class="sum strong">${state}</p>` : ''}${evening()}</aside></section>`;
};

// ------------------------------------------------------------------ بعد النتيجة

/** اللعبة التالية: تبدأ وحدها بالعدّ، والمضيف يقدر يبدأ غيرها فورًا، والباقون يصوّتون. */
function nextGame() {
  const h = S.me.host;
  const to = h ? 'next' : 'wish';
  const again = S.players.filter((p) => p.on && !p.afk).length >= MODES[S.mode].min;
  const planned = S.plan.includes(S.up);
  // ما صوّتوا له أولًا، ثم مقترحاتنا. وما هو ظاهر في الأعلى من القائمة لا يتكرر
  const asked = [...new Set([planned ? '' : S.up, ...S.wish.map((w) => w.mode)])].filter((k) => k && k !== S.mode);
  const list = [...asked, ...S.next.filter((k) => !asked.includes(k))].filter((k) => !(planned && k === S.up)).slice(0, Math.max(3, asked.length));
  const top = S.up && S.endsAt ? `<div class="upnext m-${S.up}">${icon(MODE_ICON[S.up])}<div><p>${planned ? 'التالية من قائمة السهرة' : wishers(S.up).length ? 'التالية بأصواتكم' : 'التالية'}</p><b>${MODES[S.up].name}</b></div><time data-end="${S.endsAt}"></time></div>` : '';
  return `<section class="nextup">${top}<h3>${h ? 'اضغط لعبة لتبدأ الآن' : planned ? 'المضيف رتّب السهرة، وتقدر تقترح غيرها' : 'صوّت للعبة التالية'}</h3>
    <div class="games">${list.map((k) => gameCard(k, to)).join('')}${again ? gameCard(S.mode, to, 'مرة ثانية') : ''}</div>
    <div>${btn('dlg', 'grid', 'كل الألعاب', 'ghost', 'data-kind="games"')}${h ? `${btn('auto', S.endsAt ? 'x' : 'next', S.endsAt ? 'أوقف العدّ' : 'شغّل العدّ التلقائي', 'ghost', `data-v="${S.endsAt ? '' : 1}"`)}${btn('lobby', 'gear', 'ارجع إلى الإعدادات', 'link')}` : ''}</div></section>`;
}
acts.auto = (d) => say('auto', { on: !!d.v });
acts.gonext = () => say('next', { mode: S.up || S.mode });

// ------------------------------------------------------------------ لوحة المضيف والقائمة

/** كل ما يخص المضيف في مكان واحد، وتتحدّث وهي مفتوحة. */
dialogs.host = () => {
  if (!S.me.host) return '<h2>المضيف</h2><p>لم تعد المضيف في هذا الروم.</p>';
  const g = S.guard;
  const box = (k, l) => `<label class="check"><input type="checkbox" data-guard="${k}"${g[k] ? ' checked' : ''}> ${l}</label>`;
  const busy = !isIdle();
  const others = S.players.filter((p) => p.id !== S.me.id);
  return `<h2>لوحة المضيف</h2><div class="stack">
    <div class="grid">${btn('dlg', 'swap', 'غيّر اللعبة', 'ghost', 'data-kind="games"')}${btn('dlg', 'plus', 'قائمة السهرة', 'ghost', 'data-kind="games" data-plan="1"')}${busy ? btn('dlg', 'x', 'أوقف اللعبة', 'no', 'data-kind="stop"') : ''}</div>
    <label class="check"><input type="checkbox" data-auto="1"${S.auto ? ' checked' : ''}> ابدأ اللعبة التالية وحدها بعد النتيجة</label>
    <h3>اللاعبون</h3>${others.length ? `<div>${others.map((p) => `<div class="cprow"><button type="button" class="row${p.on ? '' : ' away'}" data-act="person" data-id="${p.id}"><span class="face">${face(p)}</span><span class="nm"><b>${esc(p.name)}</b><small>${p.on ? (p.afk ? 'AFK' : '') : 'غير متصل'}</small></span></button><button type="button" data-act="hostmute" data-id="${p.id}" data-v="${p.silenced ? '' : 1}">${p.silenced ? 'ألغِ الكتم' : 'اكتم'}</button><button type="button" data-act="hostkick" data-id="${p.id}">أخرجه</button></div>`).join('')}</div>` : '<p class="hint">أنت وحدك الآن.</p>'}
    <h3>الباب</h3><label class="check"><input type="checkbox" data-lock="1"${S.locked ? ' checked' : ''}> اقفل الروم فلا يدخله أحد جديد</label>${box('everyone', 'كل من يدخل يحتاج موافقتك')}
    <details><summary>خيارات أكثر</summary><div class="stack">${box('device', 'حساب واحد لكل جهاز، وما زاد يحتاج موافقتك')}${box('board', 'اسمح بالساوند بورد')}${field('اسأل «هل أنت هنا؟» بعد خمول', `<select data-guard="idle">${options({ 3: '3 دقائق', 5: '5 دقائق', 10: '10 دقائق', 20: '20 دقيقة', 0: 'لا تسأل' }, String(g.idle))}</select>`)}${box('kick', 'أخرج من يبقى AFK خمس دقائق')}<p class="hint">من تخرجه لا يعود من جهازه إلا بموافقتك. الروم يتسع لـ ${MAX} لاعبًا، ولتسليم الاستضافة اضغط على صورة اللاعب.</p></div></details></div>`;
};
acts.hostmute = (d) => say('mute', { id: d.id, on: !!d.v });
acts.hostkick = (d) => { const p = S.players.find((x) => x.id === d.id); if (p) openDialog('kickask', d); };
dialogs.kickask = (d) => `<h2>تخرج ${esc(who(d.id, 'اللاعب').name)}؟</h2><p>لا يعود من جهازه إلا بموافقتك.</p><div class="acts">${btn('kick', null, 'أخرجه', 'no', `data-id="${d.id}"`)}${btn('dlg', null, 'ارجع', 'ghost', 'data-kind="host"')}</div>`;
document.addEventListener('change', ({ target: e }) => {
  if (e.dataset.auto) say('auto', { on: e.checked });
  if (e.dataset.opt || e.dataset.cat) tuned = true;
});
document.addEventListener('click', (e) => { if (e.target.closest('[data-act=preset]')) tuned = true; }, true);

const menuRow = (act, ic, l, d) => btn(act, ic, l, 'mrow', d);
dialogs.menu = () => `<h2>القائمة</h2><div class="menu">${menuRow('dlg', 'palette', 'الثيمات', 'data-kind="ui"')}${menuRow('dlg', 'sound', 'الصوت والمايك', 'data-kind="sound"')}${menuRow('dlg', 'cup', 'مستواي', 'data-kind="stats"')}${Admin.key ? menuRow('admin', 'crown', 'لوحة الأدمن', '') : ''}${S ? menuRow('dlg', 'leave', 'غادر الروم', 'data-kind="leave"') : ''}</div>`;

/** النافذة المفتوحة تتحدّث مع حالة الروم، ولا يُغلق ما فتحه المستخدم داخلها. */
const LIVE = ['host', 'games'];
let liveArgs = {};
function liveDialog() {
  const d = $('#dlg');
  if (!d.open || !LIVE.includes(d.dataset.kind)) return;
  const html = dialogs[d.dataset.kind](liveArgs);
  if (d._live === html) return;
  d._live = html;
  const wide = $('details', d)?.open;
  const y = d.scrollTop;
  const key = d.contains(document.activeElement) && document.activeElement.dataset.k;
  d.innerHTML = d.innerHTML.slice(0, d.innerHTML.indexOf('</button>') + 9) + html;
  if (wide) $('details', d).open = true;
  d.scrollTop = y;
  if (key) $(`[data-k="${CSS.escape(key)}"]`, d)?.focus({ preventScroll: true });
}

/** أول مرة يلعب هذه اللعبة: تذكير قصير فوق الشاشة، ولا يوقف شيئًا. */
function firstTime() {
  if (isIdle() || !S.me.in || S.phase === 'result' || (store.get('seen') || {})[S.mode] || Stats.get().played[S.mode]) return '';
  return `<div class="line tip"><p><b>أول مرة تلعبها؟</b> ${MODE_TEXT[S.mode]}.</p><div>${btn('dlg', null, 'كيف نلعب', 'ghost', 'data-kind="rules"')}${btn('seen', null, 'فهمت', 'ghost')}</div></div>`;
}
acts.seen = () => { store.set('seen', { ...store.get('seen'), [S.mode]: 1 }); render(); };
