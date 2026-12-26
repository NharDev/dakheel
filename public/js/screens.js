/* global TEAMS, ROLE_INFO, isEvil, play, CATALOG, Art, PFPS, Prefs, Sfx, S, $, esc, btn, icon, face, nameTag, who, byId, PHASES, ROLES, screens, dialogs, opened, acts, show, seg, say, store, myLook, setLook, draft, stSet, openDialog, close, head, home, homeFace, partyRules, nextGame */
/** عرض الأدوار، وشاشات المافيا، ومختار الصور. */

// ------------------------------------------------------------------ الأدوار

const LINES = { odd: 'سؤالك كان غير سؤالهم. لا تنكشف.', crowd: 'بينكم دخيل واحد. اكشفوه.' };
const mafiaOf = (n) => (n === 1 ? 'مافيا واحد' : n === 2 ? 'اثنان من المافيا' : `${n} من المافيا`);

/** صف وجوه مثل Among Us: صاحب الدور في الوسط والباقون يصغرون على الجانبين. */
function lineup(list, meId) {
  const me = list.find((p) => p.id === meId);
  const rest = list.filter((p) => p !== me);
  const half = Math.ceil(rest.length / 2);
  const row = me ? [...rest.slice(0, half), me, ...rest.slice(half)] : rest;
  const mid = me ? half : (row.length - 1) / 2;
  return `<div class="lineup">${row.map((p, i) => `<span class="halo" style="--d:${Math.round(Math.abs(i - mid))}">${face(p)}</span>`).join('')}</div>`;
}

// ------------------------------------------------------------------ الميمز

/** الصور التي تُرسل كردود (أرقامها في /pfp). */
const MEMES = [0, 6, 13, 16, 21, 37, 39, 50, 58, 66, 71, 85];
const JOKES = {
  dead: ['راح وما سلّم على حدا', 'ضغط alt+F4 بالغلط', 'كان عنده دوام بكرا', 'نام وما صحي، حرفيًا', 'آخر كلامه: مو أنا', 'تم حذف اللاعب بنجاح'],
  safe: ['المافيا أخذت إجازة', 'الكل صحي، حتى اللي ما بدنا ياه', 'ولا خدش', 'ليلة هادئة بشكل مشبوه'],
  wrong: ['مبروك، طردتوا بريء', 'المافيا عم تضحك هلأ', 'أحسنتوا يا عباقرة', 'كان بيقول الصدق طول الوقت'],
  right: ['الذكاء الجماعي اشتغل أخيرًا', 'كان باين من صورته', 'انكشف وهو عم يضحك', 'قال «والله مو أنا» وكان هو'],
  skip: ['ديمقراطية بلا نتيجة', 'خفتوا تغلطوا؟', 'اجتماع كان ممكن يكون رسالة'],
  caught: ['جاوب بثقة، بس على سؤال ثاني', 'كان باين من أول كلمة', 'تمثيل: صفر من عشرة'],
  escaped: ['أوسكار أفضل ممثل', 'خدعكم كلكم وهو قاعد', 'ولا واحد شك فيه، برافو عليكم'],
  mafia: ['المدينة صارت ملكهم', 'كانوا معكم طول الوقت'],
  town: ['العدالة أخذت مجراها', 'المافيا بدها تعيد حساباتها'],
  killer: ['واحد ضد الكل، وفاز', 'كان لطيف زيادة عن اللزوم'],
  none: ['ولا واحد ضل يطفي الضو', 'تعادل بالمقبرة'],
  jester: ['انضحك عليكم كلكم', 'كان بدّه تطردوه، وشكرًا', 'أحلى طردة بحياته']
};
/** نكتة واحدة للكل في نفس اللحظة: يختارها رقم الجولة لا الحظ. */
function joke(k) {
  const seed = [...`${S.round.id}${S.round.day || ''}${k}`].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
  return JOKES[k][seed % JOKES[k].length];
}
const meme = (k) => `<p class="meme">${joke(k)}</p>`;
/** رد يطير من وجه صاحبه. */
function flyMeme({ id, n }) {
  if (!S || !(n < PFPS.length)) return;
  const at = [...document.querySelectorAll(`#court [data-id="${CSS.escape(id)}"]`)].map((e) => ($('.halo,.pic', e) || e).getBoundingClientRect()).find((r) => r.width && r.bottom > 0 && r.top < innerHeight);
  const img = Object.assign(document.createElement('img'), { src: `/pfp/${n}.webp`, alt: '', className: 'fly' });
  img.style.left = `${at ? at.left + at.width / 2 : innerWidth / 2}px`;
  img.style.top = `${at ? Math.max(130, at.top + at.height / 2) : innerHeight * 0.6}px`;
  img.style.setProperty('--r', `${Math.round(Math.random() * 40 - 20)}deg`);
  document.documentElement.append(img); // خارج body لأن تكبير الواجهة يزيح المكان
  setTimeout(() => img.remove(), 2400);
  Sfx.play('pop');
}

const cinema = {
  roles() {
    const { role } = S.me;
    if (!role) return null;
    const team = S.players.filter((p) => p.in && (isEvil(role) ? isEvil(p.role) : role === 'twin' ? p.role === 'twin' : TEAMS[role] === 'solo' ? p.id === S.me.id : true));
    const sub = role === 'twin' ? `توأمك ${team.filter((p) => p.id !== S.me.id).map((p) => esc(p.name)).join('')}` : TEAMS[role] === 'solo' ? 'لا فريق لك' : isEvil(role) ? (team.length > 1 ? `معك ${team.filter((p) => p.id !== S.me.id).map((p) => esc(p.name)).join(' و')}` : 'أنت وحدك ضدهم كلهم') : `بينكم ${mafiaOf(S.round.evil)}`;
    return [`<p>دورك</p><b>${ROLES[role]}</b><p class="ln">${ROLE_INFO[role].goal}</p>${lineup(team, S.me.id)}<p class="sb">${sub}</p>`, `role r-${role}`, 6500];
  },
  odd() {
    const mine = S.me.question !== S.round.question;
    return [`<p>أنت</p><b>${mine ? 'الدخيل' : 'مع الأغلبية'}</b><p class="ln">${mine ? LINES.odd : LINES.crowd}</p>${lineup(S.players.filter((p) => p.in && (!mine || p.id === S.me.id)), S.me.id)}`, `role r-${mine ? 'odd' : 'citizen'}`, 4200];
  },
  night: () => [`<span class="moon"></span><b>الليلة ${S.round.day}</b><p>${isEvil(S.me.role) && S.me.alive ? 'المدينة نامت. تكلموا بحرية.' : 'المدينة تنام.'}</p>`, 'nightfall', 2600],
  morning() {
    const { dead, saved } = S.round.news;
    if (!dead.length) return [`<span class="sun"></span><b>لم يمت أحد</b><p>${saved ? 'الطبيب أنقذ الضحية.' : 'مرّت الليلة بسلام.'}${S.round.hush ? ` ${esc(S.round.hushName)} مكتوم اليوم.` : ''}</p>${meme('safe')}`, 'dawn', 4200];
    return [`<p>طلع الصباح، ولم يصحُ</p><div class="lineup">${dead.map((x) => `<span class="halo dead" style="--d:0">${face(who(x.id, x.name))}</span>`).join('')}</div><b>${dead.map((x) => esc(x.name)).join(' و')}</b>${meme('dead')}`, 'dawn', 5200, 'boom'];
  },
  out() {
    const o = S.round.out;
    const left = S.round.left === null ? '' : `<p class="ln">${S.round.left ? `بقي ${mafiaOf(S.round.left)}` : 'لم يبقَ أحد من المافيا'}</p>`;
    if (!o.id) return [`<b class="type">لم يخرج أحد</b><p class="ln">${o.shield ? `المحامي أبطل الأصوات عن ${esc(o.shield)}.` : 'تعادلت الأصوات أو اخترتم التخطي.'}</p>${meme('skip')}`, 'eject', 5200];
    return [`<span class="float halo">${face(who(o.id, o.name))}</span><b class="type">${esc(o.name)} ${o.role ? (o.role === 'mafia' ? 'كان من المافيا' : isEvil(o.role) ? `كان ${ROLES[o.role]}، من المافيا` : `لم يكن مافيا، كان ${ROLES[o.role]}`) : 'خرج من المدينة'}</b>${o.also ? `<p class="ln">وأخذ معه ${esc(o.alsoName)}</p>` : o.role === 'jester' ? '<p class="ln">وهذا ما كان يريده. المهرّج فاز.</p>' : left}${o.role ? meme(o.role === 'jester' ? 'jester' : isEvil(o.role) ? 'right' : 'wrong') : ''}`, 'eject', 6800, o.role && !isEvil(o.role) ? 'womp' : ''];
  },
  end() {
    const { win, cast } = S.round;
    const team = cast.filter((c) => c.won);
    const mine = cast.find((c) => c.id === S.me.id);
    const word = mine ? (team.includes(mine) ? 'فزت' : 'خسرت') : 'انتهت اللعبة';
    return [`<b>${word}</b><p class="ln">${WIN_TEXT[win][1]}</p>${lineup(team.map((c) => who(c.id, c.name)), S.me.id)}${meme(win)}`, `role r-${WIN_TEXT[win][2]}`, 5600, mine && !team.includes(mine) ? 'womp' : 'win'];
  }
};
let played = (back && back.scene) || ''; // لا يُعاد المشهد بعد تحديث الصفحة
/** يعرض مشهد المرحلة مرة واحدة، ومن فتح صفحته من جديد يراه إن كان الوقت باقيًا. */
function stage() {
  const r = S.round;
  if (!r) { played = ''; return; }
  const maf = r.kind === 'mafia';
  const kind = maf ? S.phase : r.kind !== 'odd' ? (r.void ? '' : r.kind + S.phase) : ['turns', 'talk'].includes(S.phase) && r.question && S.me.in ? 'odd' : '';
  const key = maf ? `${r.id}${S.phase}${r.day}` : `${r.id}${kind}`;
  if (played === key || !cinema[kind]) return;
  played = key;
  if (!Prefs.ui.splash && !['roles', 'odd', 'spyroles'].includes(kind)) return;
  const c = cinema[kind]();
  if (!c) return;
  show(...c);
  // المؤثر يأتي مع لحظة الكشف في المشهد، لا مع بدايته
  if (c[3]) setTimeout(() => $('#splash').hidden || Sfx.play(c[3]), c[3] === 'boom' ? 1450 : kind === 'out' ? 3000 : 700);
}

dialogs.role = () => {
  const { role, alive } = S.me;
  const mates = S.players.filter((p) => (isEvil(role) ? isEvil(p.role) : role === 'twin' && p.role === 'twin') && p.id !== S.me.id);
  return `<div class="rolecard r-${role}">${icon(role)}<p>دورك${alive ? '' : ' (خرجت من اللعبة)'}</p><h2>${ROLES[role]}</h2><p>${ROLE_INFO[role].how}</p>${mates.length ? `<p>معك: ${mates.map((p) => `${esc(p.name)}${p.role !== role ? ` (${ROLES[p.role]})` : ''}`).join('، ')}</p>` : ''}</div>${notesBox()}<ul class="tips">${ROLE_INFO[role].play.map((x) => `<li>${x}</li>`).join('')}</ul>${btn('dlg', 'book', 'الشرح الكامل وباقي الشخصيات', 'ghost wide', `data-kind="guide" data-r="${role}"`)}<p class="hint">لا أحد يرى هذه البطاقة غيرك. انتبه إن كنت تشارك شاشتك.</p>`;
};
dialogs.rules = () => (S.mode === 'mafia' ? `<h2>قوانين المافيا</h2><div class="stack rules">
  ${btn('dlg', 'book', 'شرح كل الشخصيات', 'solid wide', 'data-kind="guide"')}
  <h3>الدورة</h3><p>ليل، ثم صباح يُعلن فيه من مات، ثم نقاش، ثم تصويت. صاحب أكثر الأصوات يقول كلمته الأخيرة ويخرج، والتعادل لا يُخرج أحدًا.</p>
  <h3>الكلام</h3><p>في الليل تتكلم المافيا وحدها. في النقاش يتكلم الأحياء. وقت التصويت صمت. من مات يسمع الكل ولا يسمعه إلا الأموات، والوسيط ليلًا. ومن كتمه الكاتم يسكت طول النهار.</p>
  <h3>الفوز</h3><p>المدينة تفوز إذا خرجت كل المافيا. المافيا تفوز إذا صار عددها مثل عدد الباقين. وإن كان السفّاح حيًا فلا يفوز أي فريق حتى يخرج، ويفوز هو إن بقي مع لاعب واحد. المهرّج يفوز إن طردتموه.</p></div>`
  : S.mode !== 'odd' ? partyRules() : `<h2>قوانين مين الدخيل</h2><div class="stack rules"><p>الكل يصله نفس السؤال، وواحد يصله سؤال قريب منه ولا يعرف أنه الدخيل.</p>
  <h3>الكلام</h3><p>وقت الكتابة صمت حتى لا يقول أحد سؤاله. بعدها كل واحد يشرح جوابه في دوره، ثم يُفتح النقاش للكل، ثم صمت وقت التصويت.</p>
  <h3>النقاط</h3><p>من صوّت على الدخيل يأخذ نقطة. وإن لم يكن الدخيل وحده صاحب أكثر الأصوات أخذ نقطتين.</p></div>`);

// ------------------------------------------------------------------ شاشات المافيا

const WIN_TEXT = { town: ['فازت المدينة', 'انكشفت المافيا كلها', 'citizen'], mafia: ['فازت المافيا', 'سيطرت المافيا على المدينة', 'mafia'], killer: ['فاز السفّاح', 'لم يبقَ من يوقفه', 'killer'], none: ['لم ينجُ أحد', 'المدينة صارت فارغة', 'odd'] };
const seenText = (x) => (x.role ? ROLES[x.role] : x.bad ? 'مافيا' : 'ليس مافيا');
/** ما عرفه الشيخ أو المتعقّب، له وحده. */
function notesBox() {
  const l = S.me.notes || [];
  if (!l.length) return '';
  return `<ul class="notes">${[...l].reverse().slice(0, 6).map((x) => `<li class="${x.bad ? 'bad' : ''}"><small>الليلة ${x.day}</small>${x.kind === 'stopped' ? 'عطّلك أحد، ولم يحدث ما اخترته.' : x.kind === 'sheikh' ? `${esc(x.name)}: <b>${seenText(x)}</b>` : x.to ? `${esc(x.name)} زار <b>${esc(x.toName)}</b>` : `${esc(x.name)} بقي في بيته`}</li>`).join('')}</ul>`;
}
/** الكاتم والملفّق يبدّلان بين الضحية وفعلهما الخاص. */
let altDay = '';
acts.altnight = (d) => { altDay = d.v ? `${S.round.id}${S.round.day}` : ''; play(); };
const altSwitch = (on) => `<div class="switch alt2">${[['', 'الضحية', S.me.pick], ['1', S.me.role === 'silencer' ? 'الكتم' : 'التلفيق', S.me.alt.pick]].map(([v, l, done]) => `<button type="button" data-act="altnight" data-v="${v}" data-k="alt${v}" aria-pressed="${!!v === on}">${l}${done !== null ? icon('check') : ''}</button>`).join('')}</div>`;
const holdBtn = (pick) => btn('pick', null, 'لا تفعل شيئًا الليلة', pick === '' ? 'active' : 'ghost', 'data-id=""');
const altOn = () => !!S.me.alt && altDay === `${S.round.id}${S.round.day}`;

const SKULL = '<i class="cross"></i>';
/** لوحة اللاعبين. act: ما يفعله الضغط، can: من يُضغط، on: المختار. */
function tiles({ act = 'person', can = () => true, on = '', tags = {} } = {}) {
  const r = S.round;
  const maf = r.kind === 'mafia';
  return `<section class="tiles">${S.players.filter((p) => p.in).map((p) => ({ ...p, alive: p.alive !== false })).sort((a, b) => b.alive - a.alive || a.num - b.num).map((p) => {
    const free = can(p);
    const seen = maf && [...S.me.notes].reverse().find((x) => x.kind === 'sheikh' && x.id === p.id);
    const note = !p.alive ? 'خارج اللعبة' : !p.on ? 'غير متصل' : p.afk ? 'AFK' : S.turn === p.id ? 'يتكلم الآن' : maf && r.hush === p.id ? 'مكتوم اليوم' : '';
    const known = seen && !p.role ? `<em class="known ${seen.bad ? 'bad' : ''}">${seenText(seen)}</em>` : '';
    const from = tags[p.id] || [];
    return `<button type="button" class="tile${p.alive ? '' : ' out'}${on === p.id ? ' picked' : ''}${S.turn === p.id || r.accused === p.id ? ' now' : ''}${p.on && !p.afk ? '' : ' away'}" data-act="${act}" data-id="${p.id}" data-k="g${p.id}" data-num="${p.num}"${free ? '' : ' disabled'}${act === 'person' ? '' : ` aria-pressed="${on === p.id}"`}>
      <span class="pic">${face(p)}${p.alive ? '' : SKULL}${p.mic && p.alive ? `<i class="mk">${icon('mic')}</i>` : ''}${p.done ? `<i class="ok">${icon('check')}</i>` : ''}${known}</span>
      ${nameTag(p, p.id === S.me.id ? ' (أنت)' : '')}<small${p.role ? ` class="r-${p.role}"` : ''}>${[p.role ? ROLES[p.role] : '', note].filter(Boolean).join('، ')}</small>
      ${from.length ? `<span class="from">${from.map((id) => `<span class="face">${face(who(id, ''))}</span>`).join('')}</span>` : ''}</button>`;
  }).join('')}</section>`;
}
const group = (list) => list.reduce((o, v) => { (o[v.to] = o[v.to] || []).push(v.by); return o; }, {});
const box = (title, sub = '', more = '', cls = '') => `<section class="q ${cls}">${head()}<h2>${title}</h2>${sub ? `<p class="sub">${sub}</p>` : ''}${more}</section>`;
const out = () => S.me.in && !S.me.alive;
const nm = (id) => esc((byId(id) || {}).name || '');

const mafiaScreens = {
  roles() {
    if (!S.me.role) return box('توزّعت الأدوار', 'دخلت أثناء اللعبة. تتفرج على هذه، وتلعب القادمة.') + tiles();
    return box(`أنت ${ROLES[S.me.role]}`, ROLE_INFO[S.me.role].how, btn('dlg', 'book', 'كيف ألعب فيه؟', 'ghost', `data-kind="guide" data-r="${S.me.role}"`), `r-${S.me.role}`) + tiles();
  },
  night() {
    const m = S.me;
    const tags = group(S.round.picks);
    if (!m.act) {
      const why = out() ? 'خرجت من اللعبة، وتسمع المافيا الآن. لا أحد من الأحياء يسمعك.' : !m.in ? 'المدينة نائمة. تتفرج من بعيد.' : m.role === 'medium' ? 'أنت تسمع الأموات الآن. لا يسمعونك.' : m.role === 'sniper' ? (m.bullet ? 'رصاصتك جاهزة من الليلة الثانية.' : 'استعملت رصاصتك.') : 'المايكات مقفلة حتى الصباح.';
      return box('المدينة نائمة', why, notesBox()) + tiles({ tags });
    }
    if (m.alt && altDay === `${S.round.id}${S.round.day}`) {
      const [q, s] = m.role === 'silencer' ? ['من تكتم غدًا؟', 'لا يتكلم ولا يكتب طول النهار.'] : ['لمن تلفّق التهمة؟', 'إن فحصه الشيخ الليلة ظهر له مافيا.'];
      return box(q, m.alt.pick ? `اخترت ${nm(m.alt.pick)}. تقدر تغيّر حتى ينتهي الليل.` : s, altSwitch(true) + holdBtn(m.alt.pick), `r-${m.role}`) + tiles({ act: 'pick', can: (p) => m.alt.targets.includes(p.id), on: m.alt.pick || '' });
    }
    const not = m.last ? `لا تقدر تختار ${nm(m.last) || 'نفس الشخص'} مرتين وراء بعض.` : '';
    const kills = ['من تقتلون الليلة؟', 'تكلموا الآن، لا يسمعكم غيركم. إن اختلفتم وانتهى الوقت أخذنا صاحب أكثر الأصوات.'];
    const t = isEvil(m.role) ? kills : { doctor: ['من تحمي الليلة؟', not || 'تقدر تحمي نفسك.'], sheikh: ['هوية من تكشف؟', 'تعرف النتيجة في الصباح، وحدك.'], lawyer: ['عمّن تدافع غدًا؟', not || 'تسقط كل الأصوات التي عليه في التصويت القادم. تقدر تختار نفسك.'], bodyguard: ['من تحرس الليلة؟', 'إن هاجمه أحد متّ أنت مكانه.'], blocker: ['من تعطّل الليلة؟', not || 'لن يحدث ما اختار أن يفعله.'], tracker: ['وراء من تمشي؟', 'تعرف في الصباح من زار.'], hunter: ['من تأخذ معك إن متّ؟', m.mark ? `اختيارك الباقي من قبل: ${esc(m.mark)}.` : 'يبقى اختيارك حتى تغيّره.'], killer: ['من تقتل الليلة؟', 'أنت وحدك، ولا أحد يعرف عنك.'], sniper: ['على من تطلق؟', 'معك رصاصة واحدة للعبة كلها.'] }[m.role];
    const hold = (m.alt ? altSwitch(false) : '') + (isEvil(m.role) ? '' : holdBtn(m.pick)) + notesBox();
    return box(t[0], m.pick ? `اخترت ${nm(m.pick)}. تقدر تغيّر حتى ينتهي الليل.` : t[1], hold, `r-${m.role}`) + tiles({ act: 'pick', can: (p) => m.targets.includes(p.id), on: m.pick || '', tags });
  },
  morning() {
    const { dead, saved } = S.round.news;
    const list = dead.map((x) => `${esc(x.name)}${x.role ? ` (${ROLES[x.role]})` : ''}`).join(' و');
    const how = { sniper: 'سُمعت رصاصة القناص في الليل.', killer: 'السفّاح كان يتجول الليلة.', guard: 'الحارس مات وهو يحمي غيره.', hunter: 'الصياد لم يمت وحده.' };
    const why = [...new Set(dead.map((x) => how[x.by]).filter(Boolean))];
    if (!dead.length && saved) why.push('الطبيب أنقذ الضحية.');
    if (S.round.hush) why.push(`${esc(S.round.hushName)} مكتوم اليوم، فلا ينتظر أحد جوابه.`);
    return box(dead.length ? `مات ${list}` : 'لم يمت أحد الليلة', why.join(' '), notesBox()) + tiles();
  },
  turns: () => turnBox() + tiles(),
  talk() {
    const on = S.players.filter((p) => p.alive && p.on && !p.afk);
    return box(out() ? 'الأحياء يتناقشون' : 'من منكم المافيا؟', `التصويت يبدأ عندما يجهز ${Math.floor(on.length / 2) + 1}، والجاهزون الآن ${on.filter((p) => p.done).length}.`, notesBox()) + tiles();
  },
  vote() {
    const on = S.players.filter((p) => p.alive && p.on && !p.afk);
    const can = S.me.alive;
    const mine = S.me.vote;
    return box(can ? 'من تُخرجون؟' : 'الأحياء يصوّتون', `${can ? (mine ? `صوتك: ${mine === 'skip' ? 'تخطي' : nm(mine)}. تقدر تغيّره. ` : 'اضغط على من تشك فيه. ') : ''}صوّت ${on.filter((p) => p.done).length} من ${on.length}.`, can ? btn('vote', null, 'تخطَّ التصويت', mine === 'skip' ? 'active' : 'ghost', 'data-id="skip"') : '')
      + tiles(can ? { act: 'vote', can: (p) => p.alive && p.id !== S.me.id, on: mine } : {});
  },
  last: () => box(`الكلمة الأخيرة لـ ${esc(S.round.accusedName)}`, S.round.accused === S.me.id ? 'الكل يسمعك وحدك. دافع عن نفسك أو ودّعهم.' : 'اسمعوا. لا أحد غيره يتكلم الآن.') + tiles({ tags: group(S.round.votes) }),
  out() {
    const o = S.round.out;
    return box(o.id ? `خرج ${esc(o.name)}${o.role ? `، وكان ${ROLES[o.role]}` : ''}` : 'لم يخرج أحد', [o.also ? `الصياد أخذ معه ${esc(o.alsoName)}${o.alsoRole ? ` (${ROLES[o.alsoRole]})` : ''}.` : '', o.shield ? `المحامي أبطل كل الأصوات عن ${esc(o.shield)}.` : ''].join(' ').trim()) + tiles({ tags: group(S.round.votes) });
  },
  end() {
    const { win, cast } = S.round;
    return `<section class="q end"><p class="sub">انتهت بعد ${S.round.day === 1 ? 'ليلة واحدة' : S.round.day === 2 ? 'ليلتين' : `${S.round.day} ليالٍ`}</p><h2 class="win r-${WIN_TEXT[win][2]}">${WIN_TEXT[win][0]}</h2>${cast.some((c) => c.won && c.role === 'jester') ? '<p class="sub">وفاز المهرّج أيضًا، لأنكم طردتموه.</p>' : ''}
      <ul class="cast">${[...cast].sort((a, b) => isEvil(b.role) - isEvil(a.role)).map((c) => { const p = who(c.id, c.name); return `<li class="r-${c.role}${c.alive ? '' : ' out'}"><span class="face">${face(p)}</span><span>${nameTag(p)}<small>${icon(c.role)}${ROLES[c.role]}${c.won ? '، فاز' : ''}</small></span>${p.gone ? '' : `<em>${p.score}</em>`}</li>`; }).join('')}</ul>
      </section>${nextGame()}`;
  }
};
/** صاحب الدور في الكلام، مشتركة بين اللعبتين. */
function turnBox(more = '') {
  const p = who(S.turn, '');
  const me = S.turn === S.me.id;
  const next = S.turnsLeft ? `بعده ${S.turnsLeft === 1 ? 'واحد' : S.turnsLeft === 2 ? 'اثنان' : S.turnsLeft}، ثم النقاش المفتوح.` : 'بعده يُفتح النقاش للكل.';
  return `<section class="q">${head()}${more}<div class="speaker" data-num="${p.num}" data-id="${p.id}"><span class="halo">${face(p)}</span><div><h2>${me ? 'دورك في الكلام' : `يتكلم ${esc(p.name)}`}</h2><p class="sub">${me ? 'الكل يسمعك وحدك.' : next}</p></div></div>${me ? btn('pass', 'check', 'أنهيت كلامي', 'solid') : ''}</section>`;
}
screens.turns = () => turnBox(oddNote()) + cards();

// ------------------------------------------------------------------ مختار الصور

const CATS_PIC = { all: 'الكل', cartoon: 'كرتون', animal: 'حيوانات', game: 'ألعاب', movie: 'أفلام وغرائب', star: 'مشاهير', art: 'رسومات' };
let picCat = 'all';
let picSel = 0;
let picFor = ''; // home: الصفحة الأولى، style: نافذة الشكل
const picList = (cat) => [...PFPS.map((c, i) => [c, Art.PICS + i]), ...Array.from({ length: Art.COUNT }, (_, i) => ['art', i])].filter(([c]) => cat === 'all' || c === cat).map(([, n]) => n);
const picGrid = () => picList(picCat).map((n) => `<button type="button" data-act="picsel" data-n="${n}" data-k="pic${n}" aria-label="صورة ${n}" aria-pressed="${n === picSel}">${Art.pfp(n).replace('<img ', '<img loading="lazy" ')}</button>`).join('');
const picBig = () => `<span class="big1">${Art.pfp(picSel)}</span>`;
dialogs.pics = () => `<h2>اختر صورتك</h2><div class="picker"><div class="side1"><div id="picbig">${picBig()}</div>${btn('picrandom', null, 'صورة عشوائية', 'ghost wide')}${btn('picok', null, 'اعتمد الصورة', 'solid wide')}</div>
  <div class="main1"><nav>${Object.entries(CATS_PIC).map(([k, l]) => `<button type="button" data-act="piccat" data-c="${k}" aria-pressed="${k === picCat}">${l}<small>${picList(k).length}</small></button>`).join('')}</nav><div id="picgrid">${picGrid()}</div></div></div>`;
opened.pics = () => $('#picgrid [aria-pressed=true]')?.scrollIntoView({ block: 'center', behavior: 'instant' });
acts.pics = (d) => { picFor = d.for; picSel = picFor === 'home' ? myLook : draft.look; openDialog('pics'); };
acts.picsel = (d) => {
  picSel = +d.n;
  $('#picbig').innerHTML = picBig();
  document.querySelectorAll('#picgrid button').forEach((b) => b.setAttribute('aria-pressed', +b.dataset.n === picSel));
};
acts.piccat = (d) => {
  picCat = d.c;
  document.querySelectorAll('.main1 nav button').forEach((b) => b.setAttribute('aria-pressed', b.dataset.c === picCat));
  $('#picgrid').innerHTML = picGrid();
  $('#picgrid').scrollTop = 0;
};
acts.picrandom = () => { const l = picList(picCat); acts.picsel({ n: l[Math.floor(Math.random() * l.length)] }); opened.pics(); };
acts.picok = () => {
  if (picFor === 'home') {
    setLook(picSel);
    if (store.get('style')) store.set('style', { ...store.get('style'), pic: null });
    $('#myface').innerHTML = homeFace();
    return close();
  }
  // نافذة الشكل: نرجع إليها بالصورة الجديدة وما غيّره فيها قبل ذلك
  const keep = { ...draft };
  openDialog(picFor === 'admin' ? 'admperson' : 'person', { id: S && S.me.id });
  Object.assign(draft, keep);
  for (const k of ['color', 'frame']) stSet(k, keep[k]);
  return stSet('look', picSel);
};
