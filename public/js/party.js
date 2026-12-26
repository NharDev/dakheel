/* global store, CATALOG, MODES, MAX, S, $, esc, btn, icon, face, nameTag, who, screens, cinema, JOKES, meme, tiles, group, box, turnBox, lineup, head, seg, acts, forms, say, Sfx, LABEL, editing, nm */
/** شاشات الألعاب الخفيفة، واختيار اللعبة القادمة من شاشة النهاية. */

Object.assign(JOKES, {
  who: ['الشعب قال كلمته', 'ما في دخان بلا نار', 'اعترف وخلّصنا', 'حتى أمه صوّتت له'],
  quip: ['وظّفوه كوميدي', 'ضحكنا غصب عنّا', 'نكتة بابا، بس نجحت', 'هاي بتنحط بإطار'],
  spyin: ['كان يهز راسه وهو مش فاهم إشي', 'المخابرات فصلته من الشغل', 'نظارة وشنب ما بيكفوا'],
  spyout: ['جيمس بوند بنفسه', 'قعد بينكم وضحك عليكم', 'ولا واحد انتبه، عيب عليكم']
});
const times = (n) => (n === 1 ? 'صوت واحد' : n === 2 ? 'صوتان' : n < 11 ? `${n} أصوات` : `${n} صوتًا`);
const playing = () => S.players.filter((p) => p.in && p.on && !p.afk);
const voted = () => `صوّت ${playing().filter((p) => p.done).length} من ${playing().length}.`;
const watch = () => (S.me.in ? '' : '<p class="sub">دخلت أثناء الجولة، وتلعب من القادمة.</p>');
const lastRound = () => S.no >= (S.round.total || S.opts.rounds);
const nextBtn = () => (S.me.host ? btn('skip', null, S.round.void ? 'أعد الجولة' : lastRound() ? 'النتيجة النهائية' : ['taboo', 'draw'].includes(S.mode) ? 'الدور التالي' : 'الجولة التالية', 'solid') : '');
const ask = (r) => `مين فينا ${esc(r.prompt)}؟`;

/** كلمة الجاسوس أو تنبيهه، تبقى ظاهرة طول الجولة. */
const spyNote = () => (!S.me.in ? '' : S.me.spy ? `<div class="secret"><b>أنت الجاسوس</b><p>كلهم يعرفون الكلمة إلا أنت. كل ما تعرفه أنها: ${esc(S.round.cat)}.</p></div>` : `<div class="word1"><small>${esc(S.round.cat)}</small><b>${esc(S.me.word)}</b></div>`);

const quipCards = (over) => `<section class="cards">${S.round.answers.map((a) => {
  const own = !over && a.k === S.me.own;
  const p = over && who(a.id, a.name);
  const pick = !over && S.me.vote === a.k;
  return `<button type="button" class="card quip${pick ? ' picked' : ''}${over && a.by.length && a.by.length === S.round.answers[0].by.length ? ' best' : ''}" data-act="${over ? 'person' : 'vote'}" data-id="${over ? a.id : a.k}" data-k="q${a.k}"${!over && (own || !S.me.in) ? ' disabled' : ''}${over ? '' : ` aria-pressed="${pick}"`}>
    ${over ? `<span class="halo">${face(p)}</span>` : ''}<span class="txt">${over ? nameTag(p) : own ? '<b>جوابك</b>' : ''}<strong>${esc(a.text)}</strong></span>
    ${over && a.by.length ? `<em class="pts" dir="ltr">+${a.by.length}</em><small class="by">ضحك له: ${a.by.map(esc).join('، ')}</small>` : ''}</button>`;
}).join('')}</section>`;

const party = {
  quip: {
    write() {
      const r = S.round;
      const sent = S.me.answer && editing !== r.id;
      const form = !S.me.in ? watch() : sent ? `<div class="sent"><p>${esc(S.me.answer)}</p>${btn('edit', 'pen', 'عدّل جوابك', 'link')}</div>`
        : `<form data-form="answer" class="ansform"><input id="ans" data-keep name="text" required maxlength="80" autocomplete="off" placeholder="اكتب أضحك جواب عندك" aria-label="جوابك" value="${esc(S.me.answer)}"><button class="solid">أرسل</button></form>`;
      return `<section class="q">${head()}<h2>${esc(r.prompt)}</h2>${form}<p class="sub">${sent ? 'وصل جوابك. ننتظر الباقين.' : 'لن يظهر اسمك على جوابك وقت التصويت.'}</p></section>`;
    },
    vote: () => box(esc(S.round.prompt), `${S.me.in ? 'اضغط على أضحك جواب. ' : ''}${voted()}`) + quipCards(false),
    result: () => box(esc(S.round.prompt), '', nextBtn()) + quipCards(true)
  },
  who: {
    vote: () => box(ask(S.round), `${S.me.in ? 'صوّت لأكثر واحد، ومسموح تختار نفسك. ' : ''}${voted()}`) + tiles(S.me.in ? { act: 'vote', on: S.me.vote } : {}),
    result() {
      const r = S.round;
      const top = r.tally[0].n;
      const bars = `<ul class="tally">${r.tally.map((t) => `<li class="${t.n === top ? 'top1' : ''}"><span class="face">${face(who(t.id, t.name))}</span><b>${esc(t.name)}</b><i style="--w:${(t.n / top) * 100}%"></i><em>${t.n}</em></li>`).join('')}</ul>`;
      return box(ask(r), top > 1 ? 'من صوّت مع الأغلبية أخذ نقطة.' : 'كل واحد في وادٍ، ولا نقاط هذه الجولة.', bars + nextBtn()) + (r.votes.length ? tiles({ tags: group(r.votes) }) : '');
    }
  },
  taboo: {
    act() {
      const r = S.round;
      const m = S.me;
      const star = r.star === m.id;
      const judge = r.judge === m.id;
      const hits = r.done.filter((d) => d.how === 'hit').length;
      const card = m.word ? `<div class="tcard"><b>${esc(m.word)}</b><p>لا ${star ? 'تقل' : 'يقول'}:</p><div>${m.ban.map((w) => `<span>${esc(w)}</span>`).join('')}</div></div>` : '';
      const body = star ? `<h2>اشرح الكلمة بصوتك</h2>${card}${btn('pass', 'next', 'تخطَّ الكلمة', 'ghost')}`
        : judge ? `<h2>أنت الحكم على ${esc(r.starName)}</h2>${card}${btn('burn', 'x', 'قال كلمة ممنوعة', 'no buzz')}`
          : `<h2>شو قصد ${esc(r.starName)}؟</h2>${m.in ? '<form data-form="guess" class="ansform"><input id="guess" data-keep name="text" required maxlength="40" autocomplete="off" placeholder="اكتب تخمينك بسرعة" aria-label="تخمينك"><button class="solid">خمّن</button></form>' : watch()}`;
      return `<section class="q">${head()}<div class="tab1"><span class="halo" data-num="${(who(r.star) || {}).num}" data-id="${r.star}">${face(who(r.star, r.starName))}</span><p>عرفوا <b>${hits}</b></p></div>${body}
        <div class="feed" aria-live="polite">${[...r.feed].reverse().map((f) => `<p class="${f.hit ? 'hit' : ''}"><b>${esc(f.name)}</b>${esc(f.text)}</p>`).join('')}</div></section>`;
    },
    result() {
      const { done, starName } = S.round;
      const hits = done.filter((d) => d.how === 'hit').length;
      return box(hits ? `${esc(starName)} وصّل ${hits === 1 ? 'كلمة واحدة' : hits === 2 ? 'كلمتين' : hits < 11 ? `${hits} كلمات` : `${hits} كلمة`}` : `${esc(starName)} ما وصّل ولا كلمة`, hits ? '' : 'خيرها بغيرها.',
        `<ul class="words">${done.map((d) => `<li class="w-${d.how}"><b>${esc(d.w)}</b><small>${d.how === 'hit' ? `عرفها ${esc(d.by)}` : d.how === 'burn' ? 'قال كلمة ممنوعة' : 'تخطاها'}</small></li>`).join('')}</ul>${nextBtn()}`);
    }
  },
  spy: {
    roles: () => box('توزّعت الكلمة', 'كل واحد يقول تلميحًا واحدًا عن الكلمة. لا تكن واضحًا فيعرفها الجاسوس، ولا غامضًا فيشكّوا فيك.', spyNote()) + tiles(),
    turns: () => turnBox(spyNote()) + tiles(),
    talk: () => box('مين الجاسوس؟', `التصويت يبدأ عندما يجهز ${Math.floor(playing().length / 2) + 1}، والجاهزون الآن ${playing().filter((p) => p.done).length}.`, spyNote()) + tiles(),
    vote: () => box('مين الجاسوس؟', `${S.me.in ? 'اضغط على من تشك فيه. ' : ''}${voted()}`, spyNote()) + tiles(S.me.in ? { act: 'vote', can: (p) => p.id !== S.me.id, on: S.me.vote } : {}),
    guess: () => (S.me.spy ? box('انكشفت. ما هي الكلمة؟', 'فرصة أخيرة لتأخذ نقطة.', `<div class="opts">${S.me.options.map((w) => `<button type="button" data-act="guess" data-w="${esc(w)}" data-k="w${esc(w)}">${esc(w)}</button>`).join('')}</div>`)
      : box(`انكشف ${esc(S.round.spyName)}`, 'يحاول الآن أن يعرف الكلمة. لا أحد يساعده.')) + tiles({ tags: group(S.round.votes) }),
    result() {
      const r = S.round;
      const g = !r.caught ? '' : r.guess === r.word ? 'لكنه عرف الكلمة، فأخذ نقطة.' : r.guess ? `وخمّن «${esc(r.guess)}» غلط.` : 'ولم يخمّن شيئًا.';
      return `<section class="q res">${head()}<div class="odd"><span class="halo">${face(who(r.spy, r.spyName))}</span><div><p>${r.caught ? 'انكشف الجاسوس' : 'نجا الجاسوس'}</p><h2>${esc(r.spyName)}</h2></div></div><div class="word1"><small>الكلمة كانت</small><b>${esc(r.word)}</b></div>${g ? `<p class="sub">${g}</p>` : ''}${nextBtn()}</section>${tiles({ tags: group(r.votes) })}`;
    }
  }
};
Object.assign(party, {
  draw: {
    act() {
      const r = S.round;
      const star = r.star === S.me.id;
      const gap = r.hint.split(' ').map((w) => `<i>${w.length}</i>`).join('');
      const top = star ? `<div class="word1"><small>ارسم</small><b>${esc(S.me.word)}</b></div>${r.got.length ? '' : btn('pass', 'next', 'كلمة ثانية', 'ghost')}`
        : S.me.word ? `<div class="word1"><small>عرفتها</small><b>${esc(S.me.word)}</b></div><p class="sub">لا تقلها للباقين.</p>`
          : `<h2>شو بيرسم ${esc(r.starName)}؟</h2><p class="hintw">${r.hint.includes(' ') ? 'كلمتان' : 'كلمة'}، عدد الحروف ${gap}</p>${S.me.in ? '<form data-form="guess" class="ansform"><input id="guess" data-keep name="text" required maxlength="40" autocomplete="off" placeholder="اكتب تخمينك" aria-label="تخمينك"><button class="solid">خمّن</button></form>' : watch()}`;
      return `<section class="q">${head()}${top}<div class="feed" aria-live="polite">${[...r.feed].reverse().map((f) => `<p class="${f.hit ? 'hit' : ''}"><b>${esc(f.name)}</b>${esc(f.text)}</p>`).join('')}</div></section>`;
    },
    result() {
      const r = S.round;
      const names = r.got.map((id) => esc(who(id, '').name)).join('، ');
      return box(`الكلمة: ${esc(r.word)}`, r.got.length ? `عرفها بالترتيب: ${names}` : 'ولا واحد عرفها.', nextBtn());
    }
  },
  fib: {
    write() {
      const r = S.round;
      const sent = S.me.answer && editing !== r.id;
      const form = !S.me.in ? watch() : sent ? `<div class="sent"><p>${esc(S.me.answer)}</p>${btn('edit', 'pen', 'عدّل كذبتك', 'link')}</div>`
        : `<form data-form="answer" class="ansform"><input id="ans" data-keep name="text" required maxlength="80" autocomplete="off" placeholder="اكتب كذبة مقنعة" aria-label="كذبتك" value="${esc(S.me.answer)}"><button class="solid">أرسل</button></form>`;
      return `<section class="q">${head()}<h2>${gapText(r.prompt)}</h2>${form}<p class="sub">${sent ? 'وصلت كذبتك. ننتظر الباقين.' : 'المعلومة حقيقية وناقصة. املأ الفراغ بكذبة يصدقها أصحابك.'}</p></section>`;
    },
    vote: () => box(gapText(S.round.prompt), `${S.me.in ? 'واحد من هذه هو الصحيح. أي واحد؟ ' : ''}${voted()}`) + `<section class="cards">${S.round.list.map((x) => `<button type="button" class="card quip${S.me.vote === x.k ? ' picked' : ''}" data-act="vote" data-id="${x.k}" data-k="f${x.k}"${S.me.own === x.k || !S.me.in ? ' disabled' : ''} aria-pressed="${S.me.vote === x.k}"><span class="txt">${S.me.own === x.k ? '<b>كذبتك</b>' : ''}<strong>${esc(x.text)}</strong></span></button>`).join('')}</section>`,
    result() {
      const r = S.round;
      const list = [...r.list].sort((a, b) => b.truth - a.truth || b.fell.length - a.fell.length);
      return box(gapText(r.prompt, r.list.find((x) => x.truth).text), 'من عرف الحقيقة أخذ نقطتين، وكل من انخدع نقطة لصاحب الكذبة.', nextBtn()) + `<section class="cards">${list.map((x) => `<div class="card quip${x.truth ? ' best' : ''}"><span class="txt"><b>${x.truth ? 'الحقيقة' : `كذبة ${x.by.map((p) => esc(p.name)).join(' و')}`}</b><strong>${esc(x.text)}</strong></span><small class="by">${x.fell.length ? `${x.truth ? 'عرفها' : 'انخدع بها'}: ${x.fell.map(esc).join('، ')}` : x.truth ? 'ولا واحد عرفها' : 'لم تخدع أحدًا'}</small></div>`).join('')}</section>`;
    }
  },
  stop: {
    write() {
      const r = S.round;
      const sent = S.me.answer && editing !== r.id;
      const words = S.me.words || [];
      const form = !S.me.in ? watch() : sent ? `<div class="sent"><p>${words.filter(Boolean).map(esc).join('، ') || 'لا شيء'}</p>${btn('edit', 'pen', 'عدّل', 'link')}</div>`
        : `<form data-form="words" class="stopform">${r.cats.map((c, i) => `<label>${c}<input id="w${i}" data-keep maxlength="24" autocomplete="off" placeholder="${r.letter}" value="${esc(words[i] || '')}"></label>`).join('')}<button class="solid wide">خلّصت</button></form>`;
      return `<section class="q">${head()}<div class="letter"><small>الحرف</small><b>${r.letter}</b></div>${r.firstName ? `<p class="sub hurry">${esc(r.firstName)} خلّص! أسرعوا.</p>` : ''}${form}<p class="sub">${sent ? 'وصلت كلماتك. ننتظر الباقين.' : 'كلمة لكل خانة تبدأ بالحرف. أول من يملؤها كلها يترك للباقين 12 ثانية.'}</p></section>`;
    },
    vote: () => `<section class="q wideq">${head()}<h2>في كلمة غلط؟</h2><p class="sub">${S.me.in ? 'اضغط على أي كلمة لتعترض عليها. تسقط إن اعترض أكثر من نصف الباقين. ' : ''}${voted()}</p>${sheet(true)}${S.me.in ? btn('vote', 'check', S.me.vote ? 'سُجّلت موافقتك' : 'انتهيت من المراجعة', S.me.vote ? 'active' : 'solid', 'data-id="ok"') : ''}</section>`,
    result: () => `<section class="q wideq">${head()}<h2>حرف ${S.round.letter}</h2><p class="sub">الكلمة التي لم يكتبها غيرك بنقطتين، والمكررة بنقطة.</p>${sheet(false)}${nextBtn()}</section>`
  },
  rather: {
    vote: () => box('لو خيّروك؟', voted(), `<div class="versus">${['a', 'b'].map((k, i) => `<button type="button" class="side-${k}" data-act="vote" data-id="${k}" data-k="r${k}" aria-pressed="${S.me.vote === k}"${S.me.in ? '' : ' disabled'}>${esc(S.round.pair[i])}</button>`).join('<i>أو</i>')}</div>`),
    result() {
      const { sides, pair } = S.round;
      const all = sides[0].n + sides[1].n;
      return box(sides[0].n === sides[1].n ? 'انقسمتم بالنص' : `الأغلبية: ${esc(pair[sides[0].n > sides[1].n ? 0 : 1])}`, sides[0].n === sides[1].n ? 'تعادل، ولا نقاط هذه الجولة.' : 'كل من كان مع الأغلبية أخذ نقطة.', `<div class="versus over">${sides.map((s, i) => `<div class="side-${'ab'[i]}${s.n > sides[1 - i].n ? ' won1' : ''}" style="--w:${Math.round((s.n / all) * 100)}%"><b>${Math.round((s.n / all) * 100)}%</b><span>${esc(pair[i])}</span><span class="from">${s.who.map((p) => `<span class="face" title="${esc(p.name)}">${face(who(p.id, p.name))}</span>`).join('')}</span></div>`).join('')}</div>${nextBtn()}`);
    }
  }
});
const gapText = (t, fill = '') => esc(t).replace('___', fill ? `<mark>${esc(fill)}</mark>` : '<i class="gap"></i>');
/** جدول «إنسان حيوان جماد»: صف لكل لاعب، وعمود لكل خانة. */
function sheet(live) {
  const r = S.round;
  const people = (r.sheet[0] || []).map((x) => x.id);
  const sum = (id) => r.sheet.reduce((n, row) => n + row.find((x) => x.id === id).pts, 0);
  return `<div class="sheet"><table><thead><tr><th></th>${r.cats.map((c) => `<th>${c}</th>`).join('')}${live ? '' : '<th>المجموع</th>'}</tr></thead><tbody>${people.map((id) => `<tr><th>${esc(r.sheet[0].find((x) => x.id === id).name)}</th>${r.sheet.map((row, c) => {
    const x = row.find((y) => y.id === id);
    const key = `${c}:${id}`;
    const cls = !x.text ? 'none2' : x.ok ? `pt${live ? '' : x.pts}` : 'bad2';
    return `<td class="${cls}">${!x.text ? '' : live && S.me.in && id !== S.me.id ? `<button type="button" data-act="vote" data-id="${key}" data-k="s${key}" aria-pressed="${S.me.no.includes(key)}">${esc(x.text)}${x.no ? `<em>${x.no}</em>` : ''}</button>` : `<span>${esc(x.text)}${live && x.no ? `<em>${x.no}</em>` : ''}</span>`}</td>`;
  }).join('')}${live ? '' : `<td><b>${sum(id)}</b></td>`}</tr>`).join('')}</tbody></table></div>`;
}
forms.words = () => { const f = $('[data-form=words]'); editing = ''; if (f) say('answer', { round: S.round.id, list: S.round.cats.map((_, i) => $(`#w${i}`).value.trim()), done: true }); };

for (const [k, set] of Object.entries(party)) {
  const { result } = set;
  set.result = () => (S.round.void ? box(esc(S.round.void), '', nextBtn()) : result());
  set.end = () => screens.end();
  party[k] = set;
}

// ------------------------------------------------------------------ المشاهد

const reveal = (top, p, big, low, joke1, long) => [`<p>${top}</p><span class="halo">${face(p)}</span><b${long ? ' class="long"' : ''}>${big}</b>${low ? `<p>${low}</p>` : ''}${meme(joke1)}`, 'reveal', 3800, 'boom'];
Object.assign(cinema, {
  spyroles: () => (!S.me.in ? null : S.me.spy ? [`<p>أنت</p><b>الجاسوس</b><p class="ln">الكل يعرف الكلمة إلا أنت. مثّل أنك تعرفها.</p>${lineup(S.players.filter((p) => p.id === S.me.id), S.me.id)}`, 'role r-odd', 4800]
    : [`<p>${esc(S.round.cat)}</p><b>${esc(S.me.word)}</b><p class="ln">بينكم جاسوس لا يعرف هذه الكلمة.</p>${lineup(S.players.filter((p) => p.in), S.me.id)}`, 'role r-citizen', 4800]),
  whoresult() {
    const [a, b] = S.round.tally;
    return a.n < 2 || (b && b.n === a.n) ? null : reveal(ask(S.round), who(a.id, a.name), esc(a.name), times(a.n), 'who');
  },
  quipresult() {
    const [a, b] = S.round.answers;
    return !a.by.length || (b && b.by.length === a.by.length) ? null : reveal(esc(S.round.prompt), who(a.id, a.name), esc(a.text), esc(a.name), 'quip', true);
  },
  spyguess: () => reveal('الجاسوس هو', who(S.round.spy, S.round.spyName), esc(S.round.spyName), 'وانكشف', 'spyin'),
  spyresult: () => (S.round.caught ? null : reveal('الجاسوس كان', who(S.round.spy, S.round.spyName), esc(S.round.spyName), 'ونجا منكم', 'spyout'))
});

// ------------------------------------------------------------------ الإعدادات والقوانين

const FLAG_TEXT = { quip: { quiet: 'اكتم المايكات وقت الكتابة' }, who: { secret: 'أصوات سرية', quiet: 'اكتم المايكات وقت التصويت' }, draw: { quiet: 'اكتم المايكات وقت الرسم' }, fib: { quiet: 'اكتم المايكات وقت الكتابة' }, stop: { quiet: 'اكتم المايكات وقت الكتابة' }, rather: { secret: 'أصوات سرية' }, taboo: { quiet: 'المتكلم وحده مسموع، والباقي يخمّن كتابة' }, spy: { quiet: 'اكتم المايكات وقت التصويت' } };
function partySetup() {
  const o = S.opts;
  const list = Object.entries(CATALOG.OPTS[S.mode]);
  if (!S.me.host) return `<p class="sum">${list.map(([k, l]) => `${partyLabel(k)[0]}: ${partyLabel(k)[1](o[k] ?? l[0])}`).join('، ')}.</p>`;
  return `<div class="setup"><div class="pair2">${list.map(([k, l]) => seg(partyLabel(k)[0], `o-${k}`, l.map((v) => [v, partyLabel(k)[1](v)]), o[k], `data-opt="${k}"`)).join('')}</div>${CATALOG.FLAGS[S.mode].map((k) => `<label class="check"><input type="checkbox" data-opt="${k}" data-k="o${k}"${o[k] ? ' checked' : ''}> ${FLAG_TEXT[S.mode][k]}</label>`).join('')}</div>`;
}
const partyLabel = (k) => (k === 'rounds' && S.mode === 'taboo' ? ['كم مرة يشرح كل لاعب', (n) => n] : k === 'rounds' && S.mode === 'draw' ? ['كم مرة يرسم كل لاعب', (n) => n] : k === 'act' && ['draw', 'phone'].includes(S.mode) ? ['وقت الرسم', (n) => `${n} ث`] : k === 'act' && S.mode === 'bomb' ? ['أطول وقت قبل الانفجار', (n) => `${n} ث`] : k === 'write' && S.mode === 'story' ? ['وقت كل كتابة', (n) => `${n} ث`] : k === 'write' && S.mode === 'cards' ? ['وقت اختيار البطاقة', (n) => `${n} ث`] : k === 'vote' && S.mode === 'stop' ? ['وقت المراجعة', (n) => `${n} ث`] : LABEL[k]);

const RULES = {
  draw: ['ارسم وخمّن', ['كل دور فيه رسام تصله كلمة يرسمها، والباقون يكتبون تخمينهم.', 'أول من يعرفها يأخذ ثلاث نقاط، والثاني نقطتين، والباقي نقطة. والرسام يأخذ نقطة عن كل من عرفها.', 'ممنوع كتابة الكلمة أو حروفها في الرسمة.'], 'الكل يتكلم ما عدا الرسام ومن عرف الكلمة، حتى لا يفضحها.'],
  fib: ['فشّرها', ['تظهر معلومة حقيقية وفيها فراغ، وكل واحد يملؤه بكذبة مقنعة.', 'تظهر الكذبات مع الجواب الحقيقي، ويختار كل واحد ما يصدّقه.', 'من عرف الحقيقة يأخذ نقطتين، وكل من ينخدع بكذبتك يعطيك نقطة.'], 'صمت وقت الكتابة، وكلام مفتوح وقت الاختيار.'],
  stop: ['إنسان حيوان جماد', ['يظهر حرف، وتملأ ست خانات بكلمات تبدأ به. «ال» التعريف لا تُحسب.', 'أول من يملؤها كلها يترك للباقين 12 ثانية.', 'بعدها تراجعون الكلمات، وتسقط أي كلمة يعترض عليها أكثر من نصف الباقين.', 'الكلمة التي لم يكتبها غيرك بنقطتين، والمكررة بنقطة.'], 'صمت وقت الكتابة، وكلام مفتوح وقت المراجعة.'],
  rather: ['لو خيّروك', ['يظهر خياران، وكل واحد يختار واحدًا.', 'من كان مع الأغلبية يأخذ نقطة، والتعادل بلا نقاط.'], 'الكلام مفتوح طول اللعبة. دافعوا عن اختياركم.'],
  quip: ['أضحك جواب', ['يظهر موقف مضحك، وكل واحد يكتب جوابه.', 'تظهر الأجوبة بلا أسماء وتصوّتون لأضحكها. لا أحد يصوّت لنفسه.', 'كل صوت نقطة لصاحب الجواب.'], 'صمت وقت الكتابة، وكلام مفتوح وقت الأجوبة والضحك.'],
  who: ['مين فينا؟', ['يظهر سؤال عن مجموعتكم، وكل واحد يصوّت لمن ينطبق عليه أكثر.', 'من صوّت مع الأغلبية يأخذ نقطة، فخمّن رأي الكل لا رأيك وحدك.'], 'الكلام مفتوح طول اللعبة، إلا إن كتمه المضيف وقت التصويت.'],
  taboo: ['لا تقولها', ['كل دور فيه متكلم يشرح كلمات، وتحت كل كلمة أربع ممنوعات لا يقولها ولا يقول الكلمة نفسها.', 'الباقون يكتبون تخمينهم. من يعرفها يأخذ نقطة، والمتكلم مثله.', 'الحكم يرى البطاقة، ويضغط الزر الأحمر إن قال المتكلم كلمة ممنوعة.'], 'المتكلم وحده مسموع، حتى لا يصرخ أحد بالجواب.'],
  spy: ['الجاسوس', ['الكل تصله نفس الكلمة إلا واحدًا يعرف نوعها فقط.', 'كل واحد يقول تلميحًا، ثم تتناقشون وتصوّتون.', 'من صوّت على الجاسوس يأخذ نقطة. إن نجا أخذ نقطتين، وإن انكشف فله نقطة إن عرف الكلمة.'], 'كل واحد في دوره، ثم نقاش مفتوح، ثم صمت وقت التصويت.']
};
const partyRules = () => { const [t, l, v] = RULES[S.mode]; return `<h2>قوانين ${t}</h2><div class="stack rules">${l.map((x) => `<p>${x}</p>`).join('')}<h3>الكلام</h3><p>${v}</p></div>`; };

// ------------------------------------------------------------------ اللعبة القادمة

/** المضيف يضغط لعبة فتبدأ فورًا بنفس الفريق، وغيره يقترح. */
function nextGame() {
  const h = S.me.host;
  const n = S.players.filter((p) => p.on && !p.afk).length;
  const mine = (S.wish.find((w) => w.id === S.me.id) || {}).mode;
  return `<section class="nextup"><h3>${h ? 'اختر اللعبة القادمة، وتبدأ فورًا بنفس الفريق' : 'شو نلعب بعدها؟ اقترح على المضيف'}</h3><div class="modes">${Object.entries(MODES).map(([k, m]) => {
    const by = S.wish.filter((w) => w.mode === k);
    return `<button type="button" class="mode m-${k}" data-act="${h ? 'nextgame' : 'wish'}" data-m="${k}" data-k="n${k}"${h ? '' : ` aria-pressed="${mine === k}"`}${n < m.min ? ' disabled' : ''}>${icon(MODE_ICON[k])}<span><b>${m.name}</b><small>${n < m.min ? `تحتاج ${m.min} لاعبين` : k === S.mode ? 'مرة ثانية' : MODE_TEXT[k]}</small></span>${by.length ? `<span class="from">${by.map((w) => `<span class="face">${face(who(w.id, ''))}</span>`).join('')}</span>` : ''}</button>`;
  }).join('')}</div>${h ? `<div>${btn('anymode', 'dice', 'لعبة عشوائية', 'link')}${btn('lobby', 'gear', 'غيّر الإعدادات أولًا', 'link')}</div>` : ''}</section>`;
}
acts.nextgame = (d) => say('next', { mode: d.m });
acts.wish = (d) => { Sfx.play('pick'); say('wish', { mode: d.m }); };
acts.burn = () => say('burn');
acts.guess = (d) => say('guess', { text: d.w });
forms.guess = (f, form) => { say('guess', { text: f.text }); form.reset(); };
