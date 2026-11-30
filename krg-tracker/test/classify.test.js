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
