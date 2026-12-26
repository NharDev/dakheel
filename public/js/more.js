/* global S, $, esc, btn, icon, face, nameTag, who, screens, cinema, JOKES, tiles, group, box, head, acts, forms, say, store, toast, editing, party, watch, voted, nextBtn, gapText, reveal, FLAG_TEXT, RULES, render, Sfx, lineup */
/** شاشات سلسلة القصص، وتلفون خربان، ومين كتبها، وكمّلها، والقنبلة. */

Object.assign(JOKES, {
  tale: ['نوبل للأدب بالطريق', 'ولا واحد فيكم طبيعي', 'هاي لازم تصير فيلم', 'المؤلفون بحاجة لإجازة'],
  cards: ['الحكم ذوقه غريب', 'هاي بتوصل للمحكمة', 'ضحكة من القلب'],
  bomb: ['بووووم', 'كان لازم تحكي أي إشي', 'مخه علّق بأهم لحظة', 'راح وراحت معه الكلمة']
});

// ------------------------------------------------------------------ القصة والرسمة

const sketch = (id) => `<img class="sketch" src="/d/${S.code}/${id}.svg" alt="رسمة" width="1000" height="680">`;
const partOf = (x, names = true) => `<li class="${x.art ? 'pic1' : ''}">${names ? `<span class="face">${face(who(x.by, x.name))}</span>` : ''}<div>${names ? `<small>${esc(x.name)}</small>` : ''}${x.art ? sketch(x.art) : `<p>${esc(x.text)}</p>`}</div></li>`;
const tale = (parts) => `<ol class="tale">${parts.map((x) => partOf(x)).join('')}</ol>`;
const isStory = () => S.mode === 'story';

/** قارئ آلي: يعمل فقط إن كان في الجهاز صوت عربي. */
const Reader = {
  last: '',
  voice: () => (window.speechSynthesis ? speechSynthesis.getVoices().find((v) => /^ar/i.test(v.lang)) : null),
  on: () => store.get('reader') === true,
  tick() {
    const b = S.phase === 'read' && S.round.book;
    if (!b) { if (Reader.last && window.speechSynthesis) speechSynthesis.cancel(); Reader.last = ''; return; }
    const key = `${S.round.id}:${b.at}:${b.parts.length}`;
    if (key === Reader.last) return;
    Reader.last = key;
    if (b.parts.length > 1) document.querySelector('.readq .tale li:last-child')?.scrollIntoView({ block: 'nearest', behavior: 'smooth' });
    const x = b.parts.at(-1);
    const v = Reader.on() && x.text && Reader.voice();
    if (!v) return;
    speechSynthesis.cancel();
    speechSynthesis.speak(Object.assign(new SpeechSynthesisUtterance(x.text), { voice: v, lang: v.lang, rate: 1.05 }));
  }
};
acts.reader = () => { store.set('reader', !Reader.on()); Reader.last = ''; if (!Reader.on()) speechSynthesis.cancel(); render(); };

function bookWrite() {
  const r = S.round;
  const m = S.me;
  if (!m.in || !m.task) return box('الكل يكتب الآن', 'دخلت أثناء الجولة. تتفرج على القراءة، وتلعب من القادمة.');
  const story = isStory();
  const drawing = m.task === 'draw';
  const sent = m.answer && editing !== r.id;
  const last = r.step === r.steps;
  const title = drawing ? 'ارسم هذه الجملة' : !m.prev.length ? (story ? 'ابدأ قصتك' : 'اكتب جملة غريبة تنرسم') : story ? (last ? 'اكتب نهاية القصة' : 'كمّل القصة') : 'شو هاي الرسمة؟';
  const prev = m.prev.length ? `<div class="prev">${m.hidden ? `<small>${m.hidden === 1 ? 'قبلها جزء مخفي' : `قبلها ${m.hidden} أجزاء مخفية`}، وهذا آخر ما كُتب:</small>` : ''}${m.prev.map((x) => (x.art ? sketch(x.art) : `<p>${esc(x.text)}</p>`)).join('')}</div>` : '';
  const max = story ? 160 : 80;
  const form = sent ? `<div class="sent">${drawing ? '' : `<p>${esc(m.answer)}</p>`}${btn('edit', 'pen', drawing ? 'كمّل الرسمة' : 'عدّل', 'link')}</div>`
    : drawing ? btn('sentdraw', 'check', 'خلّصت الرسمة', 'solid')
      : `<form data-form="answer" class="taleform"><textarea id="ans" data-keep name="text" required maxlength="${max}" rows="${story ? 3 : 2}" placeholder="${m.idea ? `فكرة: ${esc(m.idea)}` : story ? 'وفجأة...' : 'صف الرسمة بجملة'}" aria-label="${title}">${esc(m.answer)}</textarea><button class="solid wide">أرسل</button></form>`;
  const note = sent ? (last ? 'وصلت. القراءة بعد لحظات.' : 'وصلت. ننتظر الباقين، ثم تصلك قصة غيرك.'.replace('قصة غيرك', story ? 'قصة غيرك' : 'ورقة غيرك'))
    : drawing ? 'بلا حروف. تُحفظ وحدها إن انتهى الوقت.' : m.idea ? 'إن لم تكتب شيئًا نبدأ بالفكرة المكتوبة في الخانة.' : 'ما كتبته يُرسل وحده إن انتهى الوقت.';
  return `<section class="q">${head()}<p class="steps">${Array.from({ length: r.steps }, (_, i) => `<i class="${i < r.step - 1 ? 'past' : i === r.step - 1 ? 'here1' : ''}"></i>`).join('')}</p><h2>${title}</h2>${prev}${form}<p class="sub">${note}</p></section>`;
}
function bookRead() {
  const b = S.round.book;
  const what = isStory() ? 'قصة' : 'ورقة';
  return `<section class="q readq">${head()}<h2>${what} ${esc(b.name)}</h2><p class="sub">${b.at} من ${b.of}</p>${tale(b.parts)}${Reader.voice() ? btn('reader', 'sound', Reader.on() ? 'أوقف القارئ الآلي' : 'اقرأها بصوت آلي', 'link') : ''}</section>`;
}
const bookVote = () => box(isStory() ? 'أي قصة أضحك؟' : 'أي ورقة أضحك؟', `${S.me.in ? 'لا تقدر تختار التي بدأتها أنت. ' : ''}${voted()}`) + `<section class="books">${S.round.books.map((b) => `<button type="button" class="card book${S.me.vote === b.k ? ' picked' : ''}" data-act="vote" data-id="${b.k}" data-k="b${b.k}"${b.by === S.me.id || !S.me.in ? ' disabled' : ''} aria-pressed="${S.me.vote === b.k}"><b>بدأها ${esc(b.name)}</b>${b.parts.map((x) => (x.art ? sketch(x.art) : `<span>${esc(x.text)}</span>`)).join('')}</button>`).join('')}</section>`;
function bookResult() {
  const list = [...S.round.books].sort((a, b) => b.by1.length - a.by1.length);
  const top = list[0].by1.length;
  const wins = list.filter((b) => b.by1.length === top);
  return box(top ? `الأضحك: التي بدأها ${wins.map((b) => esc(b.name)).join(' و')}` : 'ولا واحد صوّت', top ? 'كل صوت نقطة لمن بدأها.' : 'هذه كلها مرة ثانية.', nextBtn())
    + `<section class="tales">${list.map((b) => `<article class="q${top && b.by1.length === top ? ' best' : ''}"><header><h3>بدأها ${esc(b.name)}</h3>${b.by1.length ? `<small>صوّت لها: ${b.by1.map(esc).join('، ')}</small>` : ''}</header>${tale(b.parts)}${isStory() ? btn('copytale', 'copy', 'انسخ القصة', 'link', `data-b="${b.k}"`) : ''}</article>`).join('')}</section>`;
}
acts.copytale = async (d) => {
  const text = S.round.books.find((b) => b.k === d.b).parts.map((x) => x.text).join('\n');
  try { await navigator.clipboard.writeText(text); toast('نُسخت القصة.'); } catch { prompt('انسخ القصة', text); }
};
acts.sentdraw = () => { editing = ''; Easel.done(); say('answer', { round: S.round.id }); };
// Enter يرسل، وShift+Enter سطر جديد
document.addEventListener('keydown', (e) => { if (e.key === 'Enter' && !e.shiftKey && !e.isComposing && e.target.matches?.('.taleform textarea')) { e.preventDefault(); e.target.form.requestSubmit(); } });

// ------------------------------------------------------------------ الشاشات

const cardText = (t) => gapText(S.round.prompt, t);
const moreScreens = {
  story: { write: bookWrite, read: bookRead, vote: bookVote, result: bookResult },
  phone: { write: bookWrite, read: bookRead, vote: bookVote, result: bookResult },
  whose: {
    write() {
      const r = S.round;
      const sent = S.me.answer && editing !== r.id;
      const form = !S.me.in ? watch() : sent ? `<div class="sent"><p>${esc(S.me.answer)}</p>${btn('edit', 'pen', 'عدّل جوابك', 'link')}</div>`
        : `<form data-form="answer" class="ansform"><input id="ans" data-keep name="text" required maxlength="80" autocomplete="off" placeholder="جاوب بصراحة" aria-label="جوابك" value="${esc(S.me.answer)}"><button class="solid">أرسل</button></form>`;
      return `<section class="q">${head()}<h2>${esc(r.prompt)}</h2>${form}<p class="sub">${sent ? 'وصل جوابك. ننتظر الباقين.' : 'سيحاولون معرفة أنه جوابك. إن لم يعرفك أحد أخذت نقطتين.'}</p></section>`;
    },
    vote: () => box('مين كتب هذا؟', `${esc(S.round.prompt)} (${S.round.at} من ${S.round.of})`, `<blockquote class="said1">${esc(S.round.text)}</blockquote><p class="sub">${S.me.own ? 'هذا جوابك أنت. اضغط على أي واحد حتى لا تنكشف. ' : ''}${voted()}</p>`) + tiles(S.me.in ? { act: 'vote', can: (p) => p.id !== S.me.id, on: S.me.vote } : {}),
    read() {
      const x = S.round.log.at(-1);
      return box(`كتبها ${esc(x.name)}`, x.right.length ? `عرفه: ${x.right.map(esc).join('، ')}` : 'ولا واحد عرفه، فأخذ نقطتين.', `<span class="halo big1">${face(who(x.id, x.name))}</span><blockquote class="said1">${esc(x.text)}</blockquote>`) + tiles({ tags: group(S.round.votes) });
    },
    result: () => box(esc(S.round.prompt), '', nextBtn()) + `<section class="cards">${S.round.log.map((x) => `<div class="card quip"><span class="halo">${face(who(x.id, x.name))}</span><span class="txt"><b>${esc(x.name)}</b><strong>${esc(x.text)}</strong></span><small class="by">${x.right.length ? `عرفه: ${x.right.map(esc).join('، ')}` : 'ولا واحد عرفه'}</small></div>`).join('')}</section>`
  },
  cards: {
    write() {
      const judge = S.round.judge === S.me.id;
      const title = cardText(S.me.answer);
      if (!S.me.in) return box(title, watch());
      if (judge) return box(title, 'أنت الحكم هذه الجولة. تختار الأضحك بعد أن يضع الكل بطاقاتهم.');
      return box(title, `الحكم: ${esc(S.round.judgeName)}. ${S.me.answer ? 'وُضعت بطاقتك، وتقدر تبدّلها.' : 'اختر البطاقة التي تُضحكه.'}`) + `<section class="hand">${S.me.hand.map((c, i) => `<button type="button" data-act="playcard" data-n="${i}" data-k="h${i}" aria-pressed="${c === S.me.answer}">${esc(c)}</button>`).join('')}</section>`;
    },
    vote() {
      const judge = S.round.judge === S.me.id;
      return box(judge ? 'اختر الأضحك' : `${esc(S.round.judgeName)} يختار الأضحك`, judge ? 'لا ترى من وضع كل بطاقة.' : 'اضحكوا بصوت عالٍ حتى تؤثروا عليه.') + `<section class="cards">${S.round.answers.map((a) => `<button type="button" class="card quip" data-act="vote" data-id="${a.k}" data-k="c${a.k}"${judge ? '' : ' disabled'}><span class="txt">${a.k === S.me.own ? '<b>بطاقتك</b>' : ''}<strong>${cardText(a.text)}</strong></span></button>`).join('')}</section>`;
    },
    result() {
      const win = S.round.answers.find((a) => a.win);
      return box(win ? cardText(win.text) : 'الحكم لم يختر', win ? `بطاقة ${esc(win.name)}` : 'لا نقاط هذه الجولة.', nextBtn()) + `<section class="cards">${S.round.answers.map((a) => `<div class="card quip${a.win ? ' best' : ''}"><span class="halo">${face(who(a.id, a.name))}</span><span class="txt"><b>${esc(a.name)}</b><strong>${esc(a.text)}</strong></span></div>`).join('')}</section>`;
    }
  },
  bomb: {
    act() {
      const r = S.round;
      const me = r.star === S.me.id;
      return `<section class="q${me ? ' mybomb' : ''}">${head('متى تنفجر؟')}<div class="bomb1"><span class="halo" data-num="${(who(r.star) || {}).num}" data-id="${r.star}">${face(who(r.star, r.starName))}</span>${icon('bomb')}</div><h2>${esc(r.prompt)}</h2>
        ${me ? '<form data-form="guess" class="ansform"><input id="guess" data-keep name="text" required maxlength="40" autocomplete="off" placeholder="القنبلة معك! اكتب بسرعة" aria-label="كلمتك"><button class="solid">ارمِها</button></form>' : `<p class="sub">${S.me.in ? `القنبلة مع ${esc(r.starName)}. فكّر بكلمة قبل أن تصلك.` : 'دخلت أثناء الجولة، وتلعب من القادمة.'}</p>`}
        <div class="feed">${[...r.done].reverse().slice(0, 5).map((x) => `<p><b>${esc(x.name)}</b>${esc(x.text)}</p>`).join('')}</div></section>`;
    },
    result: () => box(`انفجرت مع ${esc(S.round.starName)}`, `${S.round.count === 0 ? 'ولا كلمة انقالت' : S.round.count === 1 ? 'بعد كلمة واحدة' : S.round.count === 2 ? 'بعد كلمتين' : `الكلمات التي انقالت: ${S.round.count}`}. كل الباقين أخذوا نقطة.`, `<span class="halo big1 burnt">${face(who(S.round.star, S.round.starName))}</span>${nextBtn()}`)
  }
};
acts.playcard = (d) => { Sfx.play('pick'); say('answer', { round: S.round.id, n: +d.n }); };
for (const [k, set] of Object.entries(moreScreens)) {
  const { result } = set;
  set.result = () => (S.round.void ? box(esc(S.round.void), '', nextBtn()) : result());
  set.end = () => screens.end();
  party[k] = set;
}

Object.assign(cinema, {
  bombresult: () => reveal('انفجرت مع', who(S.round.star, S.round.starName), esc(S.round.starName), '', 'bomb'),
  cardsresult() { const w = S.round.answers.find((a) => a.win); return w ? reveal(cardText(w.text), who(w.id, w.name), esc(w.name), '', 'cards') : null; }
});

/** دقات القنبلة: تتسارع مع الوقت، ولا تقول متى تنفجر. */
let fuse = 0;
let fuseOf = '';
let fuseAt = 0;
setInterval(() => {
  if (!S || S.mode !== 'bomb' || S.phase !== 'act' || S.pause) return;
  if (fuseOf !== S.round.id) { fuseOf = S.round.id; fuseAt = Date.now(); }
  if (Date.now() < fuse) return;
  fuse = Date.now() + Math.max(260, 950 - (Date.now() - fuseAt) / 60);
  Sfx.play('tick');
}, 60);

Object.assign(FLAG_TEXT, { story: { last: 'كل واحد يرى آخر جزء فقط، لا القصة كلها', quiet: 'اكتم المايكات وقت الكتابة' }, phone: { quiet: 'اكتم المايكات وقت الكتابة والرسم' }, whose: { quiet: 'اكتم المايكات وقت الكتابة' }, cards: { quiet: 'اكتم المايكات وقت اختيار البطاقات' }, bomb: {} });
Object.assign(RULES, {
  story: ['سلسلة القصص', ['كل واحد يبدأ قصة، ومعه عشرون ثانية (والمضيف يغيّرها).', 'ثم تنتقل كل قصة إلى اللاعب التالي ليكمّلها، حتى يكتب الكل في كل القصص. خمسة لاعبين يعني خمس قصص.', 'يرى كل واحد آخر جزء فقط، إلا إن سمح المضيف بقراءة القصة كلها.', 'في النهاية تُقرأ القصص أمام الكل جزءًا جزءًا، ثم تصوّتون للأضحك. كل صوت نقطة لمن بدأها.'], 'صمت وقت الكتابة، وكلام مفتوح وقت القراءة والتصويت.'],
  phone: ['تلفون خربان', ['كل واحد يكتب جملة. التالي يرسمها، والذي بعده يصف الرسمة دون أن يرى الجملة، وهكذا.', 'في النهاية ترون كيف تحوّلت كل جملة، وتصوّتون للأضحك. كل صوت نقطة لمن بدأها.', 'ممنوع كتابة حروف في الرسمة.'], 'صمت وقت الكتابة والرسم، وكلام مفتوح بعدها.'],
  whose: ['مين كتبها؟', ['يظهر سؤال شخصي، وكل واحد يجاوب بصراحة.', 'تظهر الأجوبة واحدًا واحدًا بلا أسماء، وتخمّنون صاحب كل جواب.', 'كل تخمين صحيح نقطة، ومن لم يعرفه أحد يأخذ نقطتين.', 'حين يظهر جوابك أنت، صوّت على غيرك حتى لا تنكشف.'], 'صمت وقت الكتابة، وكلام مفتوح وقت التخمين.'],
  cards: ['كمّلها', ['تظهر جملة ناقصة، ومع كل لاعب ست بطاقات مضحكة.', 'كل واحد يضع البطاقة التي تكمّلها، والحكم يختار الأضحك دون أن يعرف صاحبها.', 'صاحب البطاقة المختارة يأخذ نقطة، والحكم يتغير كل جولة.'], 'الكلام مفتوح طول اللعبة، إلا إن كتمه المضيف وقت الاختيار.'],
  bomb: ['القنبلة', ['يظهر نوع، مثل «شيء في المطبخ»، والقنبلة مع واحد منكم.', 'اكتب كلمة من هذا النوع لترميها على الذي بعدك. الكلمة المكررة لا تُقبل.', 'لا أحد يعرف متى تنفجر. من تنفجر معه يخسر، والباقون يأخذون نقطة.'], 'الكلام والمحادثة مفتوحان طول اللعبة. وتّروه.']
});
