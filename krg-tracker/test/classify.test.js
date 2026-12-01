import test from 'node:test';
import assert from 'node:assert/strict';
import { classify } from '../src/classify.js';
import { normalize, detectLang } from '../src/text.js';
import { parseTelegram, parseRudaw, parseGoogleNews } from '../src/fetchers.js';

test('English: national dialogue headline is relevant with both Kurdish parties', () => {
  const c = classify({ title: 'KDP, PUK to Attend Baghdad National Dialogue with Joint Delegation' });
  assert.equal(c.relevant, true);
  assert.ok(c.actors.includes('kdp') && c.actors.includes('puk'));
  assert.equal(c.toneActor, 'kdp');
});

test('Arabic: Coordination Framework + al-Zaidi on the dialogue', () => {
  const c = classify({ title: 'بحضور الزيدي.. الإطار التنسيقي يبحث ملفات الحوار الوطني والموازنة' });
  assert.equal(c.relevant, true);
  assert.ok(c.actors.includes('fedgov') && c.actors.includes('cf'));
  assert.equal(c.toneActor, 'fedgov');
});

test('Sorani: agreement reached is breaking and conciliatory, with or without ڕ', () => {
  for (const title of ['هەولێر و بەغدا گەیشتنە ڕێککەوتن', 'هەولێر و بەغدا گەیشتنە رێککەوتن']) {
    const c = classify({ title });
    assert.equal(c.relevant, true, title);
    assert.equal(c.breaking, true, title);
    assert.equal(c.tone, 1, title);
  }
});

test('Kurmanji (Latin): joint KDP/PUK delegation', () => {
  const c = classify({ title: 'PDK û YNK bi şandeke hevbeş beşdarî civîna "Diyaloga Niştimanî" ya li Bexdayê dibin' });
  assert.equal(c.relevant, true);
  assert.ok(c.actors.includes('kdp') && c.actors.includes('puk'));
});

test('hardline tone is attributed to the headline subject', () => {
  const c = classify({ title: 'Mansour Barzani rejects Iraqi oil smuggling claims, demands impartial court hearing' });
  assert.equal(c.relevant, true);
  assert.equal(c.tone, -1);
  assert.equal(c.toneActor, 'kdp');
});

test('walkout is breaking', () => {
  const c = classify({ title: 'Kurdish delegation walks out of Baghdad dialogue' });
  assert.equal(c.relevant, true);
  assert.equal(c.breaking, true);
});

test('unrelated news is not relevant', () => {
  assert.equal(classify({ title: 'Trump to discuss new Gaza plan with Peace Council' }).relevant, false);
  assert.equal(classify({ title: 'Real Madrid beat Barcelona 2-1' }).relevant, false);
});

test("outlet names don't count as mentions (Baghdad Today signature)", () => {
  const c = classify({ title: 'أربيل تحذر المواطنين من مغادرة منازلهم بسبب أمطار غزيرة', summary: 'بغداد اليوم - أربيل' });
  assert.equal(c.relevant, false);
});

test('body-only keywords do not make an off-topic headline relevant', () => {
  const c = classify({ title: 'کاتێک تەڵاق دەبێتە گەڕانەوە بۆ ماڵی خۆت', summary: 'هەرێم فیدراڵ بودجە دەستوور' });
  assert.equal(c.relevant, false);
});

test('normalization unifies Arabic and Kurdish spellings', () => {
  assert.equal(normalize('كوردستان'), normalize('کوردستان'));
  assert.equal(normalize('إقليم'), normalize('اقليم'));
  assert.equal(normalize('Hewlêr'), ' hewler ');
});

test('language detection', () => {
  assert.equal(detectLang('هەولێر و بەغدا گەیشتنە ڕێککەوتن'), 'ku');
  assert.equal(detectLang('الإطار التنسيقي يبحث ملفات الحوار الوطني'), 'ar');
  assert.equal(detectLang('PDK û YNK beşdarî Diyaloga Niştimanî dibin'), 'ku');
  assert.equal(detectLang('KDP and PUK attend the dialogue'), 'en');
});

test('Telegram parser reads text posts and skips media-only posts', () => {
  const html = `
  <div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message" data-post="kurdistanwatch/101">
    <div class="tgme_widget_message_text js-message_text" dir="auto"><i class="emoji"><b>🔴</b></i> KDP walks out of Baghdad talks<br/>More details soon &amp; updates.</div>
    <time datetime="2026-12-01T09:15:00+00:00" class="time">12:15</time></div></div>
  <div class="tgme_widget_message_wrap js-widget_message_wrap"><div class="tgme_widget_message" data-post="kurdistanwatch/102">
    <a class="tgme_widget_message_photo_wrap"></a><time datetime="2026-12-01T09:16:00+00:00" class="time">12:16</time></div></div>`;
  const items = parseTelegram(html, 'kurdistanwatch');
  assert.equal(items.length, 1);
  assert.equal(items[0].title, '🔴 KDP walks out of Baghdad talks');
  assert.equal(items[0].summary, 'More details soon & updates.');
  assert.equal(items[0].link, 'https://t.me/kurdistanwatch/101');
  assert.equal(items[0].seq, 101);
  assert.equal(items[0].published, Date.parse('2026-12-01T09:15:00Z'));
  assert.equal(classify(items[0]).breaking, true);
});

test('Rudaw parser keeps each card title with its own link', () => {
  const html = `
  <a class="block" href="/english/categories/kurdistan/1080403"><article class="x"><div><img alt="Mansour Barzani rejects claims" src="a.jpg"/></div></article></a>
  <a class="block" href="/english/categories/iraq/1080401"><article class="x"><div>no image here</div></article></a>
  <a class="block" href="/english/categories/iraq/1080404"><article class="x"><img alt="Talks open in Baghdad &amp; Erbil" /></article></a>`;
  const items = parseRudaw(html, 'english');
  assert.deepEqual(items.map((i) => [i.seq, i.title]), [[1080404, 'Talks open in Baghdad & Erbil'], [1080403, 'Mansour Barzani rejects claims']]);
});

test('Google News parser strips the " - Outlet" suffix', () => {
  const xml = `<?xml version="1.0"?><rss><channel><item><title>Baghdad and Erbil open talks - Reuters</title><link>https://news.google.com/x</link><pubDate>Tue, 01 Dec 2026 08:00:00 GMT</pubDate><description>&lt;a&gt;x&lt;/a&gt;</description><source url="https://reuters.com">Reuters</source></item></channel></rss>`;
  const [it] = parseGoogleNews(xml);
  assert.equal(it.title, 'Baghdad and Erbil open talks');
  assert.equal(it.via, 'Reuters');
  assert.equal(it.summary, '');
});

// ── Meeting status ─────────────────────────────────────────────────────────

import { extractTime } from '../src/classify.js';

test('start time reported (English, Arabic, Sorani)', () => {
  const cases = [
    ['Baghdad national dialogue set to begin at 11 am with Kurdish leaders', '11 am'],
    ['انطلاق الحوار الوطني بين بغداد وأربيل الساعة الحادية عشرة صباحاً', 'الساعة الحادية عشرة صباحاً'],
    ['الحوار الوطني بين بغداد وأربيل يبدأ الساعة ١١:٠٠', 'الساعة 11:00'],
    ['گفتوگۆی نیشتمانی لە بەغدا کاتژمێر 11 دەست پێدەکات', 'کاتژمێر 11'],
  ];
  for (const [title, time] of cases) {
    const c = classify({ title });
    assert.equal(c.meeting, 'schedule', title);
    assert.equal(c.meetingTime, time, title);
  }
});

test('meeting started / ended / postponed / arrival', () => {
  assert.equal(classify({ title: 'Baghdad-Erbil national dialogue kicked off in Baghdad' }).meeting, 'started');
  assert.equal(classify({ title: 'انطلقت أعمال الحوار الوطني بين بغداد وأربيل' }).meeting, 'started');
  assert.equal(classify({ title: 'گفتوگۆی نیشتمانی لە بەغدا دەستی پێکرد' }).meeting, 'started');
  assert.equal(classify({ title: 'National dialogue between Baghdad and Erbil concludes with joint statement' }).meeting, 'ended');
  assert.equal(classify({ title: 'اختتام الحوار الوطني بين بغداد وأربيل' }).meeting, 'ended');
  assert.equal(classify({ title: 'تأجيل الحوار الوطني بين بغداد وأربيل إلى الأسبوع المقبل' }).meeting, 'postponed');
  assert.equal(classify({ title: 'Masrour Barzani arrived in Baghdad for national dialogue' }).meeting, 'arrival');
  assert.equal(classify({ title: 'Masrour Barzani arrives in Baghdad for national dialogue' }).meeting, 'arriving');
});

test('no false meeting status', () => {
  // future tense without a time is not a start time, and never "started"
  assert.equal(classify({ title: 'يبدأ الحوار الوطني بين بغداد وأربيل غداً' }).meeting, null);
  assert.equal(classify({ title: 'انطلاق الحوار الوطني بين بغداد وأربيل ظهر اليوم' }).meeting, 'schedule');
  // a clock time in the summary counts when the summary is about scheduling
  const s = classify({ title: 'Baghdad national dialogue: Kurdish leaders gather', summary: 'The meeting is scheduled to begin at 11:30 local time.' });
  assert.equal(s.meeting, 'schedule');
  assert.equal(s.meetingTime, '11:30');
  // side meetings and summary-only mentions (real headlines from 28–30 Nov)
  assert.equal(classify({ title: 'KDP-PUK Meeting Concludes in Sulaimani With Key Decisions', summary: 'ahead of the national dialogue in Baghdad' }).meeting, null);
  assert.equal(classify({ title: 'باجتماعه الـ303.. الإطار التنسيقي يناقش الموازنة والحوار الوطني بحضور الزيدي' }).meeting, null);
  // English headline present tense is ambiguous on its own: an expected arrival, never a confirmed one
  assert.equal(classify({ title: 'PUK President Talabani Arrives in Baghdad Ahead of Tuesday’s National Dialogue' }).meeting, 'arriving');
  assert.equal(classify({ title: 'Masrour Barzani arrived in Baghdad' }).meeting, 'arrival');
  // other meetings / reached-agreement wording
  assert.equal(classify({ title: 'PUK and KDP leaders conclude high-level meeting in Slemani' }).meeting, null);
  assert.equal(classify({ title: 'توصل بغداد وأربيل الى تفاهم بشأن الرواتب' }).meeting, null);
  assert.equal(classify({ title: 'Real Madrid match starts at 9 pm' }).meeting, null);
  assert.equal(extractTime('خلال الساعة المقبلة'), null);
});

test('sports headlines are not relevant', () => {
  assert.equal(classify({ title: 'أربع مواجهات تفتتح الجولة 15 من الدوري الممتاز.. والبيشمركة يتربع على الصدارة' }).relevant, false);
  assert.equal(classify({ title: 'Erbil SC beat Baghdad club in Iraqi football league' }).relevant, false);
  // political headlines that contain sports-like words still are
  assert.equal(classify({ title: 'عقد الإطار التنسيقي اجتماعه الدوري بحضور الزيدي لبحث الحوار الوطني مع أربيل' }).relevant, true);
  assert.equal(classify({ title: 'برلماني فرنسي: قرارات بغداد تستهدف مستقبل كوردستان الاقتصادي والسياسي' }).relevant, true);
  assert.equal(classify({ title: 'شوان محمد طه: تصريحات الزيدي تجاه الإقليم غير دستورية والدستور وحده العقد الذي يربط أربيل ببغداد' }).relevant, true);
});

import { timeToEnglish } from '../src/classify.js';

test('clock times are converted to English', () => {
  assert.equal(timeToEnglish('الساعة الحادية عشرة صباحاً'), '11 a.m.');
  assert.equal(timeToEnglish('الساعة الثانية عشرة ظهراً'), '12 noon');
  assert.equal(timeToEnglish('الساعة الثانية ظهرا'), '2 p.m.');
  assert.equal(timeToEnglish('الساعة العاشرة والنصف صباحا'), '10:30 a.m.');
  assert.equal(timeToEnglish('الساعة ١١:٠٠'), '11:00');
  assert.equal(timeToEnglish('کاتژمێر 11ی بەیانی'), '11 a.m.');
  assert.equal(timeToEnglish('11 am'), '11 am');
  const c = classify({ title: 'انطلاق الحوار الوطني بين بغداد وأربيل الساعة الحادية عشرة صباحاً' });
  assert.equal(c.meetingTimeEn, '11 a.m.');
});

test('phone alerts only for items about the dialogue (real headlines from 1 Dec)', () => {
  const yes = [
    'Mansour Barzani rejects Iraqi oil smuggling claims, demands impartial court hearing',
    'اجتمع السيد بافل جلال طالباني رئيس الاتحاد الوطني الكوردستاني في بغداد، مع القاضي فائق زيدان رئيس مجلس القضاء الأعلى.',
    "Hikma: Baghdad Talks Will Not Be About 'Winners and Losers'",
    'Iraq PM meets Kurdistan oil companies with US envoy Barrack to discuss higher output',
    'من المقرر أن يعقد اليوم الثلاثاء، اجتماع الحوار الوطني العراقي رفيع المستوى في العاصمة بغداد',
  ];
  const no = [
    'بمشاركة كوردستانية واسعة.. اختتام فعاليات ملتقى السينما الكوردية في السليمانية',
    'السليمانية تسجل 23 إصابة بفيروس الإيدز وتطمئن بشأن التهاب السحايا',
    'USD/IQD exchange rate stabilizes in Baghdad, Erbil',
    'أسعار الدولار في بغداد واربيل صباح الثلاثاء',
    'ديندار زيباري: مواجهة خطاب الكراهية والتحريض ضد إقليم كوردستان مسؤولية دستورية ومؤسسية',
    'Ahmet Karamus: Calls for democratic national unity agreement in Southern Kurdistan',
    "Iraq envoy in Tehran condemns Iranian newspaper's comparison of Al Zaidi to Saddam",
  ];
  for (const t of yes) assert.equal(classify({ title: t, summary: 'Baghdad Erbil Kurdistan Region' }).core, true, t);
  for (const t of no) assert.equal(classify({ title: t, summary: '' }).core, false, t);
  // dispute words that imply Baghdad need no Baghdad word
  assert.equal(classify({ title: 'أحزاب معارضة: مكافحة التهريب يجب ألا تكون ذريعة للمساس بالحقوق الدستورية لإقليم كوردستان' }).core, true);
  assert.equal(classify({ title: 'فيديو | رئيس الوزراء يستقبل ممثلي الشركات النفطية في الإقليم بحضور براك' }).core, true);
});

test('loose wording is not a start (real posts from 1 Dec)', () => {
  // Kurdistan24 Arabic 12:05: "...if the national dialogue underway (الجاري) in Baghdad fails"
  assert.equal(classify({ title: '● شدد عضو البرلمان العراقي زيرك زيباري على أن حقوق إقليم كوردستان الدستورية خط أحمر، مؤكداً أن الإقليم سيلجأ إلى المحكمة الاتحادية في حال فشل الحوار الوطني الجاري في بغداد.' }).meeting, null);
  // PUKmedia 10:32: "is held/will be held" (يعقد)
  assert.equal(classify({ title: 'اجتماع الحوار الوطني يعقد في بغداد بمشاركة الرئيس بافل جلال طالباني' }).meeting, null);
  assert.equal(classify({ title: 'Baghdad national dialogue begins Tuesday with Kurdish leaders' }).meeting, null);
  assert.equal(classify({ title: 'انطلاق أعمال الحوار الوطني بين بغداد وأربيل اليوم' }).meeting, null);
});

test('arrivals with the name between verb and place; gold prices never alert (real posts from 1 Dec)', () => {
  const a = classify({ title: '● وصل رئيس حكومة إقليم كوردستان مسرور بارزاني إلى بغداد، الثلاثاء 1 كانون الأول 2026، لإجراء حوار صريح يرتكز على الدستور كمرجعية أساسية لحل' });
  assert.equal(a.meeting, 'arrival');
  assert.equal(a.core, true);
  assert.equal(classify({ title: 'Gold prices edge lower in Baghdad, Erbil' }).core, false);
  assert.equal(classify({ title: 'انخفاض طفيف بأسعار الذهب في بغداد وأربيل' }).core, false);
  // "التواصل" (communication) must not read as "وصل" (arrived)
  assert.equal(classify({ title: 'التواصل بين بغداد وأربيل مستمر قبل الحوار الوطني' }).meeting, null);
});

test('an arrival time is not the meeting start time (Kurdistan24, 12:55 on 1 Dec)', () => {
  const c = classify({ title: 'مراسل كوردستان 24: مسرور بارزاني يصل بغداد في الساعة الثانية' });
  assert.equal(c.meeting, 'arriving');
  assert.equal(c.meetingTimeEn, '2:00');
});

test('"من بعد ظهر اليوم" means p.m. (Kurdistan24, 13:00 on 1 Dec)', () => {
  const c = classify({ title: '● يصل رئيس وزراء إقليم كوردستان مسرور بارزاني إلى بغداد في الساعة الثانية من بعد ظهر اليوم؛ للمشاركة في اجتماع يهدف إلى تقريب وجهات النظر بين حكومتي الإقليم والعراق.' });
  assert.equal(c.meeting, 'arriving');
  assert.equal(c.meetingTimeEn, '2 p.m.');
  assert.equal(timeToEnglish('الساعة الثانية عشرة ظهراً'), '12 noon');
});

test('present-tense arrival is "arriving", past tense is "arrived" (Baghdad Today 13:11, Kurdistan24 12:40)', () => {
  assert.equal(classify({ title: 'مسرور بارزاني يصل بغداد على رأس وفد كردي موحد لبحث الملفات العالقة' }).meeting, 'arriving');
  assert.equal(classify({ title: '● وصل رئيس حكومة إقليم كوردستان مسرور بارزاني إلى بغداد لإجراء حوار صريح' }).meeting, 'arrival');
});

test('"this evening" counts as a reported start time (ANF, 12:47 on 1 Dec)', () => {
  const c = classify({ title: 'بغداد وهولير على طاولة "الحوار الوطني" مساء اليوم لبحث الملفات العالقة منذ 2003' });
  assert.equal(c.meeting, 'schedule');
  assert.equal(c.meetingTimeEn, 'this evening');
});

test('a scheduled time deep in the summary is found (Shafaq, 15:15 on 1 Dec)', () => {
  const c = classify({
    title: 'كواليس اجتماع بغداد وأربيل.. مقترحات لإدارة المنافذ وضبط النفط ولجان لتنفيذ التفاهمات',
    summary: 'شفق نيوز- بغداد كشف مصدر سياسي مطلع، يوم الثلاثاء، عن أجندة اجتماع الحوار الوطني المرتقب في بغداد مساء اليوم، والذي دعا إليه رئيس مجلس القضاء الأعلى فائق زيدان، لبحث تسوية الخلافات بين الحكومة الاتحادية وحكومة إقليم كوردستان، وسط طرح مقترحات تتعلق بإدارة المنافذ الحدودية. وقال المصدر لوكالة شفق نيوز، إن الاجتماع المقرر عقده عند الساعة السادسة مساءً، سيضع الخطوط العريضة لتسوية الملفات الخلافية',
  });
  assert.equal(c.meeting, 'schedule');
  assert.equal(c.meetingTimeEn, '6 p.m.');
  // a time that is not preceded by scheduling wording is ignored
  assert.equal(classify({ title: 'اجتماع بغداد وأربيل', summary: 'وأعلنت وزارة النفط في الساعة الثالثة عصراً ارتفاع الصادرات' }).meeting, null);
});

test('direction marks in Telegram text are removed (Al Hadath, 16:49 on 1 Dec)', async () => {
  const { stripHtml } = await import('../src/text.js');
  assert.equal(stripHtml('&rlm;مصادر عراقية للحدث'), 'مصادر عراقية للحدث');
});

test('Awene misspelling of "began" is read as a start report (one outlet: still unconfirmed)', () => {
  assert.equal(classify({ title: '🔴کۆبوونەوەی دیالۆگی نیشتیمانی ستیپێکرد' }).meeting, 'started');
});

test('side meetings before the dialogue are not its start or end (1 Dec)', () => {
  assert.notEqual(classify({ title: "عاجل: اختتام الاجتماع بين مسرور بارزاني وبافل طالباني، والتوجه معاً نحو اجتماع 'الحوار الوطني' بصوت وموقف موحد" }).meeting, 'ended');
  assert.notEqual(classify({ title: 'مصادر عراقية للحدث: مسرور بارزاني اجتمع في بغداد مع نواب الديمقراطي الكردستاني قبيل جلسة الحوار' }).meeting, 'started');
  // the real thing still counts
  assert.equal(classify({ title: 'اختتام الحوار الوطني بين بغداد وأربيل' }).meeting, 'ended');
});
