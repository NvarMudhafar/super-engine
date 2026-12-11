// Folio brand applications: builds each template in English, Sorani and Arabic as
// HTML (src/), then renders PNG (png/) and PDF (pdf/) with Playwright.
//
//   node brand-kit/applications/render.cjs          (from agency-ledger/)
//
// Edit the words in STRINGS below, never inside src/: src/ is rewritten on every run.
// Needs Playwright with Chromium (npx playwright install chromium, if missing).
'use strict';
const fs = require('fs');
const path = require('path');
const { pathToFileURL } = require('url');
const { chromium } = require('playwright');

const HERE = __dirname;
const KIT = path.join(HERE, '..');
const ROOT = path.join(KIT, '..');
const SRC = path.join(HERE, 'src');
const read = (p) => fs.readFileSync(p, 'utf8');
const logo = (name) => read(path.join(KIT, 'logo/svg', `folio-${name}.svg`)).replace(/<title>.*?<\/title>/, '');
const QR = read(path.join(HERE, 'whatsapp-qr.svg'));

const C = {
  teal: '#0C5E57', deep: '#0B2A27', apricot: '#F0956A', mint: '#DCEFE9', cloud: '#F5F7F6',
  muted: '#4E6461', a700: '#A6532C', a100: '#FDECE3', line: '#E6ECEA', border: '#D5DEDB',
  teal800: '#0A4A45', teal600: '#127065',
};

const PHONE = '+964 771 771 9191';

// ----------------------------------------------------------------------------- words
const STRINGS = {
  en: {
    dir: 'ltr', lockup: 'horizontal',
    series: 'Agency maths',
    fig: { label: 'Profit on this booking', route: 'Ticket', pays: 'Customer pays', cost: 'You pay the supplier', claim: 'Known at the counter, before the customer leaves.' },
    quote: { big: 'A dollar is a dollar. A dinar is a dinar.', sub: 'Adding them together is not a total. It is a guess.', sign: 'From the Folio manifesto' },
    story: { kicker: 'Agency maths', h: 'A dollar ticket, paid in dinars.', sub: 'Exact to the dinar, at the rate you agreed.', cta: 'Book a free demo', wa: 'WhatsApp' },
    cover: { tag: 'Every ticket, every dinar, in balance.', other: 'هەموو بلیتێک، هەموو دینارێک، لە جێی خۆیدا.', otherLang: 'ckb', desc: 'The account book for travel agencies in Kurdistan and Iraq' },
    badge: 'Folio partner accountant',
    one: {
      title: 'Know where your agency stands — today, in dollars and dinars.',
      lead: 'Folio is the account book built for travel agencies in Kurdistan and Iraq. Record a booking once, and Folio keeps the profit, the debts and the cash.',
      qs: [
        ['Did I make money?', 'Each booking holds what the customer pays and what it costs you. Profit appears as you type: per booking, per day, per month.'],
        ['Who owes me?', 'Every customer’s balance in dollars and dinars, with a statement ready to send on WhatsApp.'],
        ['Who do I owe?', 'Each airline, hotel and visa supplier has its own balance and statement.'],
        ['How much cash do I have?', 'Cash boxes, bank accounts and FIB, FastPay and ZainCash wallets, with a daily closing.'],
      ],
      today: 'Today', two: 'Two bookings, both paid', paid: 'Paid', cols: ['Booking', 'Price', 'Cost', 'Profit'],
      visa: 'Visa · Turkey', ticket: 'Ticket', known: 'Profit, known at once',
      made: 'Made for here', madeList: ['Kurdish, Arabic and English', 'Dollars and dinars kept apart', 'FIB, FastPay, ZainCash, bank, cash', 'Owner, accountant and agent sign-ins', 'Invoices with your own logo', 'Export to Excel any time'],
      plans: [['Basic', '$20', 'a month', 'Everything a travel agency needs day to day.'], ['Pro', '$40', 'a month', 'For agencies with an accountant: detailed P&L, journal, trial balance.']],
      planNote: '14 days free · no card · unlimited staff · per agency',
      cta: 'Book a free 20-minute demo at your agency', ctaSub: 'Scan to message us on WhatsApp',
    },
    card: { name: '[Your name]', role: '[Role] · Folio' },
  },
  ckb: {
    dir: 'rtl', lockup: 'sorani-first',
    series: 'بیرکاریی نووسینگە',
    fig: { label: 'قازانجی ئەم حجزە', route: 'بلیت', pays: 'کڕیار دەدات', cost: 'تۆ پارە بە دابینکەر دەدەیت', claim: 'لە پێشخانەوە دەزانرێت، پێش ئەوەی کڕیار بڕوات.' },
    quote: { big: 'دۆلار دۆلارە. دینار دینارە.', sub: 'کۆکردنەوەیان پێکەوە کۆی گشتی نییە. مەزەندەیە.', sign: 'لە مانیفێستی فۆلیۆوە' },
    story: { kicker: 'بیرکاریی نووسینگە', h: 'بلیتی دۆلار، بە دینار پارەی دراوە.', sub: 'تا دینار ورد، بەو نرخەی ڕێککەوتوون.', cta: 'داوای نمایشێکی بەخۆڕایی بکە', wa: 'واتسئاپ' },
    cover: { tag: 'هەموو بلیتێک، هەموو دینارێک، لە جێی خۆیدا.', other: 'Every ticket, every dinar, in balance.', otherLang: 'en', desc: 'دەفتەری حساب بۆ نووسینگەکانی گەشت و گوزار لە کوردستان و عێراق' },
    badge: 'ژمێریاری هاوبەشی فۆلیۆ',
    one: {
      title: 'هەر ئەمڕۆ بزانە نووسینگەکەت لە کوێ وەستاوە، بە دۆلار و دینار.',
      lead: 'فۆلیۆ دەفتەری حساباتی تایبەتە بە نووسینگەکانی گەشت و گوزار لە کوردستان و عێراق. هەر حجزێک یەک جار تۆمار بکە، فۆلیۆ قازانج، قەرز و پارەی قاسەکەت ڕێک دەخات.',
      qs: [
        ['قازانجم کرد؟', 'هەر حجزێک ئەوەی کڕیار دەیدات و ئەوەی بۆ تۆ تێدەچێت لەخۆ دەگرێت، بۆیە قازانجەکەی پێش ئەوەی کڕیار بڕوات ئامادەیە.'],
        ['کێ قەرزارمە؟', 'باڵانسی هەموو کڕیارێک بە دۆلار و دینار لە یەک لیستدا، و کەشف حسابێک ئامادە بۆ ناردن بە واتسئاپ.'],
        ['من قەرزاری کێم؟', 'هەر کۆمپانیایەکی فڕۆکە، هۆتێل و ڤیزا باڵانس و کەشف حسابی خۆی هەیە.'],
        ['چەند پارەم لە قاسەدایە؟', 'قاسەکان، حسابە بانکییەکان و جزدانەکانی FIB، FastPay و ZainCash، لەگەڵ داخستنی ڕۆژانە.'],
      ],
      today: 'ئەمڕۆ', two: 'دوو حجز، هەردووکیان پارەیان دراوە', paid: 'دراوە', cols: ['حجز', 'نرخ', 'تێچوو', 'قازانج'],
      visa: 'ڤیزا · تورکیا', ticket: 'بلیت', known: 'قازانجەکە یەکسەر دەزانیت',
      made: 'بۆ ئێرە دروستکراوە', madeList: ['کوردی، عەرەبی و ئینگلیزی', 'دۆلار و دینار جیا دەمێننەوە', 'FIB، FastPay، ZainCash، بانک، کاش', 'چوونەژوورەوەی جیا بۆ خاوەن، ژمێریار و فرۆشیار', 'پسووڵە بە لۆگۆی خۆت', 'هەر کاتێک بیبە بۆ Excel'],
      plans: [['بنەڕەتی', '$20', 'لە مانگێکدا', 'هەموو ئەوەی نووسینگەیەکی گەشت ڕۆژانە پێویستیەتی.'], ['پرۆ', '$40', 'لە مانگێکدا', 'بۆ ئەو نووسینگانەی ژمێریاریان هەیە.']],
      planNote: '14 ڕۆژ بەخۆڕایی · بێ کارتی بانکی · کارمەندی بێسنوور',
      cta: 'نمایشێکی بەخۆڕایی 20 خولەکی لە نووسینگەکەت', ctaSub: 'بۆ نامەناردن لە واتسئاپ سکانی بکە',
    },
    card: { name: '[ناوت]', role: '[ڕۆڵ] · فۆلیۆ' },
  },
  ar: {
    dir: 'rtl', lockup: 'arabic-first',
    series: 'حساب المكتب',
    fig: { label: 'ربح هذا الحجز', route: 'تذكرة', pays: 'يدفع الزبون', cost: 'تدفع للمجهّز', claim: 'تعرفه عند الكاونتر، قبل أن يغادر الزبون.' },
    quote: { big: 'الدولار دولار. والدينار دينار.', sub: 'جمعهما معاً ليس مجموعاً. إنه تخمين.', sign: 'من بيان فوليو' },
    story: { kicker: 'حساب المكتب', h: 'تذكرة بالدولار، مدفوعة بالدينار.', sub: 'دقيقة حتى آخر دينار، بالسعر الذي اتفقتما عليه.', cta: 'اطلب عرضاً مجانياً', wa: 'واتساب',
      card: { title: 'تسديد بالدينار', ref: 'الحجز B-1042 · تذكرة', price: 'السعر', rate: 'سعر الصرف', pays: 'يسدّد' } },
    cover: { tag: 'كل تذكرة، كل دينار، في مكانه.', other: 'Every ticket, every dinar, in balance.', otherLang: 'en', desc: 'دفتر الحسابات لمكاتب السفر والسياحة في العراق' },
    badge: 'محاسب شريك لفوليو',
    one: {
      title: 'اعرف أين يقف مكتبك — اليوم، بالدولار والدينار.',
      lead: 'فوليو دفتر حسابات مصمَّم لمكاتب السفر والسياحة في العراق. سجّل الحجز مرة واحدة، ويتولّى فوليو الربح والديون والنقد.',
      qs: [
        ['هل ربحت؟', 'كل حجز يتضمّن ما يدفعه الزبون وكلفته عليك، فيظهر ربحه قبل أن يغادر الزبون المكتب.'],
        ['من عليه لي؟', 'رصيد كل زبون بالدولار والدينار في قائمة واحدة، وكشف حساب جاهز للإرسال عبر الواتساب.'],
        ['ما الذي عليّ؟', 'لكل شركة طيران وفندق ومكتب فيز رصيد وكشف حساب خاص به.'],
        ['كم في القاصة؟', 'القاصات والحسابات المصرفية ومحافظ FIB وFastPay وZainCash، مع إغلاق يومي.'],
      ],
      today: 'اليوم', two: 'حجزان، وكلاهما مدفوع', paid: 'مدفوع', cols: ['الحجز', 'السعر', 'الكلفة', 'الربح'],
      visa: 'فيزا · تركيا', ticket: 'تذكرة', known: 'الربح يظهر فوراً',
      made: 'مصمَّم لهنا', madeList: ['العربية والكوردية والإنجليزية', 'الدولار والدينار منفصلان', 'FIB وFastPay وZainCash والمصرف والنقد', 'دخول منفصل للمالك والمحاسب والموظف', 'فواتير بشعار مكتبك', 'صدّر إلى Excel متى شئت'],
      plans: [['الأساسية', '$20', 'شهرياً', 'كل ما يحتاجه مكتب السفر في عمله اليومي.'], ['الاحترافية', '$40', 'شهرياً', 'للمكاتب التي لديها محاسب.']],
      planNote: '14 يوماً مجاناً · بلا بطاقة · موظفون بلا حدود',
      cta: 'عرض مجاني لمدة 20 دقيقة في مكتبك', ctaSub: 'امسح الرمز لمراسلتنا على الواتساب',
    },
    card: { name: '[الاسم]', role: '[المنصب] · فوليو' },
  },
};

// ----------------------------------------------------------------------------- shared css
const fontDir = path.relative(SRC, path.join(KIT, 'fonts')).split(path.sep).join('/');
const BASE = `
@font-face{font-family:Manrope;src:url("${fontDir}/Manrope%5Bwght%5D.ttf") format("truetype");font-weight:200 800}
@font-face{font-family:"Noto Kufi Arabic";src:url("${fontDir}/NotoKufiArabic%5Bwght%5D.ttf") format("truetype");font-weight:100 900}
*{box-sizing:border-box;margin:0;padding:0}
body{font-family:Manrope,"Noto Kufi Arabic",sans-serif;color:${C.deep};-webkit-font-smoothing:antialiased;font-weight:500}
html[dir=rtl] body{font-family:"Noto Kufi Arabic",Manrope,sans-serif;font-weight:400}
[lang=en]{font-family:Manrope,sans-serif}
.nb{white-space:nowrap}
.num{font-family:Manrope;font-variant-numeric:tabular-nums lining-nums;direction:ltr;unicode-bidi:isolate;white-space:nowrap}
.folio{font-family:Manrope;font-weight:700;letter-spacing:.06em;font-variant-numeric:tabular-nums;direction:ltr;unicode-bidi:isolate}
.logo svg{display:block;width:auto}
.folded{position:relative;clip-path:polygon(0 0,calc(100% - var(--f)) 0,100% var(--f),100% 100%,0 100%)}
.flap{position:absolute;top:0;right:0;width:var(--f);height:var(--f);background:${C.apricot};clip-path:polygon(0 0,0 100%,100% 100%)}
.dbl{display:inline-block;background:linear-gradient(currentColor,currentColor) left bottom 10px/100% var(--r,4px) no-repeat,linear-gradient(currentColor,currentColor) left bottom/100% var(--r,4px) no-repeat}
`;
// Break a tagline only between its phrases (after each comma), never inside one.
const phrases = (t) => t.split(/(?<=[,،]) /).map((p) => `<span class="nb">${p}</span>`).join(' ');
const page = (lang, w, h, css, body, extraHead = '') => `<!DOCTYPE html>
<html lang="${lang}" dir="${STRINGS[lang].dir}">
<head><meta charset="utf-8"><title>Folio</title>${extraHead}
<style>${BASE}html,body{width:${w};height:${h}}${css}</style></head>
<body>${body}</body></html>
`;
const ruling = (bg, rule, margin, dir, step = 40, mx = 120) => `background-color:${bg};background-image:
  linear-gradient(${margin},${margin}),linear-gradient(${margin},${margin}),
  repeating-linear-gradient(180deg,transparent 0 ${step - 1}px,${rule} ${step - 1}px ${step}px);
  background-size:1.5px 100%,1.5px 100%,100% 100%;background-repeat:no-repeat,no-repeat,repeat;
  background-position:${dir === 'rtl' ? `right ${mx}px top 0,right ${mx + 6}px top 0` : `${mx}px 0,${mx + 6}px 0`},0 0;`;

// ----------------------------------------------------------------------------- templates
function figurePost(lang) {
  const s = STRINGS[lang], f = s.fig;
  const css = `
body{background:${C.cloud};padding:64px}
.page{--f:72px;background:#fff;border-radius:28px;height:952px;padding:72px 80px 64px;display:flex;flex-direction:column}
header{display:flex;gap:20px;align-items:baseline;font-size:26px;color:${C.muted}}
header .folio{color:${C.teal};font-size:26px}
.label{margin-top:44px;font-size:34px;font-weight:700;color:${C.muted}}
html[dir=rtl] .label{font-weight:500;font-size:30px;line-height:1.6}
.hero{margin-top:6px;font:800 180px/1 Manrope;letter-spacing:-.03em;color:${C.teal};padding-bottom:30px;--r:5px;align-self:flex-start}
.rows{margin-top:32px;border-top:1px solid ${C.border}}
.row{display:flex;justify-content:space-between;align-items:baseline;padding:14px 0;border-bottom:1px solid ${C.line};font-size:30px;line-height:1.3}
html[dir=rtl] .row{font-size:28px;line-height:1.55}
.row .num{font-weight:700}
.code{font:700 30px Manrope;letter-spacing:.06em}
.claim{margin-top:auto;padding-top:28px;font-size:40px;font-weight:800;line-height:1.2;max-width:820px}
html[dir=rtl] .claim{font-weight:700;font-size:31px;line-height:1.65;max-width:none}
footer{margin-top:28px;display:flex;justify-content:space-between;align-items:center;font-size:24px;color:${C.muted}}
footer .logo svg{height:60px}`;
  const body = `<div class="page folded"><div class="flap"></div>
<header><span class="folio">F·01</span><span>${s.series}</span></header>
<div class="label">${f.label}</div>
<div class="hero num dbl">+$44.00</div>
<div class="rows">
<div class="row"><span>${f.route} · <bdi dir="ltr" class="code">EBL → IST</bdi></span></div>
<div class="row"><span>${f.pays}</span><span class="num">$412.00</span></div>
<div class="row"><span>${f.cost}</span><span class="num">$368.00</span></div>
</div>
<p class="claim">${f.claim}</p>
<footer><span class="logo">${logo(`${s.lockup}-positive`)}</span><span class="num">folioiraq.com</span></footer>
</div>`;
  return page(lang, '1080px', '1080px', css, body);
}

function quotePost(lang) {
  const s = STRINGS[lang], q = s.quote;
  const css = `
body{background:${C.deep}}
.page{--f:72px;width:1080px;height:1080px;${ruling(C.teal, C.teal800, C.teal600, s.dir)};color:#fff;padding:120px ${s.dir === 'rtl' ? '176px' : '96px'} 96px ${s.dir === 'rtl' ? '96px' : '176px'};display:flex;flex-direction:column}
.big{font:800 92px/1.08 Manrope;letter-spacing:-.025em;margin-top:auto}
html[dir=rtl] .big{font:700 76px/1.75 "Noto Kufi Arabic";letter-spacing:0}
.sub{margin-top:48px;font-size:40px;line-height:1.35;color:${C.mint};max-width:760px}
html[dir=rtl] .sub{font-size:36px;line-height:1.9}
footer{margin-top:auto;display:flex;justify-content:space-between;align-items:center;color:${C.mint};font-size:24px}
footer .logo svg{height:72px}
.folio{color:${C.mint};font-size:26px}`;
  const body = `<div class="page folded"><div class="flap"></div>
<div><span class="folio">F·02</span></div>
<p class="big">${q.big}</p>
<p class="sub">${q.sub}</p>
<footer><span class="logo">${logo('symbol-reverse')}</span><span>${q.sign}</span></footer>
</div>`;
  return page(lang, '1080px', '1080px', css, body);
}

function story(lang) {
  const s = STRINGS[lang], t = s.story;
  const shot = path.join(ROOT, 'marketing/screenshots/iphone', lang, '05-customer-paid-in-dinars.png');
  const hasShot = fs.existsSync(shot);
  const shotRel = path.relative(SRC, shot).split(path.sep).join('/');
  const visual = hasShot
    ? `<div class="phone"><img src="${shotRel}" alt=""></div>`
    : `<div class="pay"><div class="ptitle">${t.card.title}</div>
<div class="prow"><span>${t.card.ref} <bdi dir="ltr" class="code">EBL → IST</bdi></span></div>
<div class="prow"><span>${t.card.price}</span><span class="num">$804.00</span></div>
<div class="prow"><span>${t.card.rate}</span><span class="num">1 USD = 1,460 IQD</span></div>
<div class="phero num dbl">1,173,840 IQD</div>
<div class="pnote">${t.card.pays} <span class="num">$804.00</span></div></div>`;
  const css = `
body{background:${C.cloud};padding:240px 80px 200px;display:flex;flex-direction:column;align-items:stretch}
.kicker{display:flex;gap:18px;font-size:30px;color:${C.muted}}.kicker .folio{color:${C.teal};font-size:30px}
h1{margin-top:28px;font:800 84px/1.05 Manrope;letter-spacing:-.025em}
html[dir=rtl] h1{font:700 68px/1.6 "Noto Kufi Arabic";letter-spacing:0}
.sub{margin-top:24px;font-size:38px;color:${C.muted};line-height:1.35}
html[dir=rtl] .sub{font-size:34px;line-height:1.8}
.phone{margin:56px auto 48px;width:580px;height:760px;border:14px solid ${C.deep};border-radius:64px;overflow:hidden;background:#fff}
.phone img{width:100%;display:block}
.pay{margin-top:64px;background:#fff;border:2px solid ${C.border};border-radius:28px;padding:56px}
.ptitle{font-size:36px;font-weight:700;margin-bottom:24px}
.prow{display:flex;justify-content:space-between;font-size:32px;padding:16px 0;border-bottom:1px solid ${C.line}}
.prow .num{font-weight:700}.code{font:700 30px Manrope;letter-spacing:.06em}
.phero{margin-top:40px;font:800 104px/1 Manrope;color:${C.teal};padding-bottom:26px;--r:4px}
.pnote{margin-top:20px;font-size:34px;color:${C.muted}}
.cta{--f:72px;margin-top:auto;background:${C.teal};color:#fff;border-radius:28px;padding:48px 56px;display:flex;justify-content:space-between;align-items:center}
html[dir=rtl] .cta{padding-top:96px}
.pay{margin-bottom:48px}
.cta b{display:block;font-size:44px;font-weight:800}
html[dir=rtl] .cta b{font-weight:700;font-size:38px;line-height:1.6}
.cta span{font-size:30px;color:${C.mint}}
.cta .logo svg{height:96px}`;
  const body = `<div class="kicker"><span class="folio">F·03</span><span>${t.kicker}</span></div>
<h1>${t.h}</h1><p class="sub">${t.sub}</p>
${visual}
<div class="cta folded"><div class="flap"></div><div><b>${t.cta}</b><span>${t.wa} · <span class="num">${PHONE}</span></span></div><span class="logo">${logo('symbol-reverse')}</span></div>`;
  return page(lang, '1080px', '1920px', css, body);
}

function cover(lang) {
  const s = STRINGS[lang], c = s.cover;
  const css = `
body{background:${C.deep}}
.page{--f:72px;width:1640px;height:624px;${ruling(C.teal, C.teal800, C.teal600, s.dir, 40, 200)};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;text-align:center;padding:0 260px}
.logo svg{height:110px}
.tag{margin-top:28px;font:800 64px/1.1 Manrope;letter-spacing:-.02em}
html[dir=rtl] .tag{font:700 52px/1.7 "Noto Kufi Arabic";letter-spacing:0}
.other{margin-top:12px;font-size:30px;color:${C.mint}}
.other[lang=ckb],.other[lang=ar]{font-family:"Noto Kufi Arabic";line-height:1.8}
.desc{margin-top:18px;font-size:22px;color:${C.mint};opacity:.85}`;
  const body = `<div class="page folded"><div class="flap"></div>
<span class="logo">${logo(`${s.lockup}-reverse`)}</span>
<p class="tag">${phrases(c.tag)}</p>
<p class="other" lang="${c.otherLang}" dir="${c.otherLang === 'en' ? 'ltr' : 'rtl'}">${phrases(c.other)}</p>
<p class="desc">${c.desc}</p></div>`;
  return page(lang, '1640px', '624px', css, body);
}

function badge(lang) {
  const s = STRINGS[lang];
  const css = `
body{background:transparent;display:inline-block}
.b{display:inline-flex;align-items:center;gap:22px;padding:18px 40px 18px 26px;border:3px solid ${C.teal};border-radius:999px;background:#fff;font-size:36px;font-weight:800;color:${C.teal};white-space:nowrap}
html[dir=rtl] .b{padding:14px 26px 14px 40px;font-weight:700;font-size:32px;line-height:1.8}
.b .logo svg{height:64px}`;
  return page(lang, 'auto', 'auto', css, `<div class="b"><span class="logo">${logo('symbol-positive')}</span><span>${s.badge}</span></div>`);
}

function onePager(lang) {
  const s = STRINGS[lang], o = s.one;
  const css = `
@page{size:A4;margin:0}
body{width:210mm;height:297mm;padding:14mm 16mm 12mm;display:flex;flex-direction:column;font-size:9.5pt;line-height:1.45;background:#fff}
html[dir=rtl] body{font-size:8.6pt;line-height:1.7}
html[dir=rtl] .grid{margin-top:6mm;gap:4mm}
html[dir=rtl] .q{padding:4mm 4.5mm}
html[dir=rtl] .mid,html[dir=rtl] .plans{margin-top:5.5mm}
html[dir=rtl] .made li{padding:.9mm 0}
.top{display:flex;justify-content:space-between;align-items:center;border-bottom:.5pt solid ${C.border};padding-bottom:5mm}
.top .logo svg{height:13mm}
.top .d{text-align:end;color:${C.muted};font-size:8.5pt}
.top .d b{display:block;color:${C.deep};font-size:9pt}
h1{margin-top:8mm;font:800 25pt/1.12 Manrope;letter-spacing:-.02em;max-width:150mm}
html[dir=rtl] h1{font:700 19pt/1.55 "Noto Kufi Arabic";letter-spacing:0;margin-top:6mm}
.lead{margin-top:4mm;font-size:11pt;color:${C.muted};max-width:160mm}
html[dir=rtl] .lead{font-size:10pt}
.grid{margin-top:8mm;display:grid;grid-template-columns:1fr 1fr;gap:5mm}
.q{border:.75pt solid ${C.border};border-radius:4mm;padding:5mm}
.q h2{font-size:12.5pt;font-weight:800;color:${C.teal};margin-bottom:1.5mm}
html[dir=rtl] .q h2{font-weight:700;font-size:11.5pt}
.mid{margin-top:7mm;display:grid;grid-template-columns:1.25fr 1fr;gap:6mm;align-items:stretch}
.today{--f:8mm;border:.75pt solid ${C.border};border-radius:4mm;padding:5mm}
.today .flap{top:-.75pt;right:-.75pt}
.th{display:flex;justify-content:space-between;align-items:center;margin-bottom:3mm;padding-right:9mm}
.th b{font-size:11pt}.chip{background:${C.mint};color:${C.teal};border-radius:99px;padding:.6mm 3mm;font-size:8pt;font-weight:700}
.th span{color:${C.muted};font-size:8.5pt}
table{width:100%;border-collapse:collapse;font-size:8.5pt}
th{text-align:start;color:${C.muted};font-weight:600;font-size:7.5pt;padding:1.5mm 0;border-bottom:.5pt solid ${C.border}}
td{padding:2mm 0;border-bottom:.5pt solid ${C.line}}
td.n,th.n{text-align:end}
td.p{color:${C.teal};font-weight:700}
.code{font:700 8pt Manrope;letter-spacing:.06em}
.known{display:flex;justify-content:space-between;align-items:baseline;margin-top:3mm}
.known span{color:${C.muted}}
.known .num{font:800 12pt Manrope;color:${C.teal};padding-bottom:2.6mm;--r:.7pt}
.made{background:${C.cloud};border-radius:4mm;padding:5mm}
.made h3{font-size:11pt;font-weight:800;margin-bottom:2mm}
html[dir=rtl] .made h3{font-weight:700}
.made li{list-style:none;padding:1.3mm 0;border-bottom:.5pt solid ${C.border};display:flex;gap:2.5mm;align-items:center}
.made li::before{content:"";flex:none;width:2mm;height:2mm;background:${C.teal};clip-path:polygon(0 0,0 100%,100% 100%)}
.plans{margin-top:7mm;display:grid;grid-template-columns:1fr 1fr 1.7fr;gap:5mm;align-items:stretch}
.plan{border:.75pt solid ${C.border};border-radius:4mm;padding:4.5mm 5mm}
.plan b{font-size:11pt}
.plan .price{font:800 22pt/1.1 Manrope;color:${C.teal};margin-top:1mm}
.plan .price small{font:500 8.5pt "Noto Kufi Arabic",Manrope;color:${C.muted};margin-inline-start:1.5mm}
.plan p{color:${C.muted};margin-top:1mm;font-size:8.5pt}
.cta{background:${C.teal};color:#fff;border-radius:4mm;padding:4.5mm 5mm;display:flex;gap:4mm;align-items:center}
.cta .qr{flex:none;width:22mm;height:22mm;background:#fff;border-radius:2mm;padding:2mm}
.cta .qr svg{width:100%;height:100%;display:block}
.cta b{font-size:10.5pt;line-height:1.3;display:block}
html[dir=rtl] .cta b{font-size:9.5pt;line-height:1.7}
.cta span{display:block;color:${C.mint};font-size:8pt;margin-top:1mm}
.cta .num{font-weight:700;color:#fff;font-size:10pt}
.note{margin-top:3mm;color:${C.muted};font-size:8.5pt;text-align:center}
.foot{margin-top:auto;padding-top:4mm;border-top:.5pt solid ${C.border};display:flex;justify-content:space-between;color:${C.muted};font-size:8pt;gap:4mm}
.foot [lang=ckb],.foot [lang=ar]{font-family:"Noto Kufi Arabic"}`;
  const rows = `<tr><td>${o.ticket} · <bdi dir="ltr" class="code">EBL → IST</bdi></td><td class="n"><span class="num">$412.00</span></td><td class="n"><span class="num">$368.00</span></td><td class="n p"><span class="num">+$44.00</span></td></tr>
<tr><td>${o.visa}</td><td class="n"><span class="num">150,000 IQD</span></td><td class="n"><span class="num">125,000 IQD</span></td><td class="n p"><span class="num">+25,000 IQD</span></td></tr>`;
  const body = `<div class="top"><span class="logo">${logo(`${s.lockup}-positive`)}</span><div class="d"><b>${s.cover.desc}</b><span class="num">folioiraq.com</span></div></div>
<h1>${o.title}</h1><p class="lead">${o.lead}</p>
<div class="grid">${o.qs.map(([q, a]) => `<div class="q"><h2>${q}</h2><p>${a}</p></div>`).join('')}</div>
<div class="mid"><div class="today folded"><div class="flap"></div>
<div class="th"><div><b>${o.today}</b> <span>${o.two}</span></div><span class="chip">${o.paid}</span></div>
<table><thead><tr><th>${o.cols[0]}</th><th class="n">${o.cols[1]}</th><th class="n">${o.cols[2]}</th><th class="n">${o.cols[3]}</th></tr></thead><tbody>${rows}</tbody></table>
<div class="known"><span>${o.known}</span><span class="num dbl">+$44.00 · +25,000 IQD</span></div></div>
<div class="made"><h3>${o.made}</h3><ul>${o.madeList.map((m) => `<li>${m}</li>`).join('')}</ul></div></div>
<div class="plans">${o.plans.map(([n, p, per, d]) => `<div class="plan"><b>${n}</b><div class="price">${p}<small>${per}</small></div><p>${d}</p></div>`).join('')}
<div class="cta"><div class="qr">${QR}</div><div><b>${o.cta}</b><span>${o.ctaSub}</span><span class="num">${PHONE}</span></div></div></div>
<p class="note">${o.planNote}</p>
<div class="foot"><span lang="en" dir="ltr">Every ticket, every dinar, in balance.</span><span lang="ckb" dir="rtl">هەموو بلیتێک، هەموو دینارێک، لە جێی خۆیدا.</span><span lang="ar" dir="rtl">كل تذكرة، كل دينار، في مكانه.</span></div>`;
  return page(lang, '210mm', '297mm', css, body);
}

function businessCard() {
  // 85 × 55 mm trim, 3 mm bleed; two pages: front (Sorani + English), back (teal).
  const css = `
@page{size:91mm 61mm;margin:0}
html,body{width:91mm}
.side{width:91mm;height:61mm;position:relative;overflow:hidden;page-break-after:always;break-after:page}
.front{background:#fff;padding:8mm}
.front .flap{position:absolute;top:3mm;right:3mm;width:6mm;height:6mm;background:${C.apricot};clip-path:polygon(0 0,0 100%,100% 100%)}
.front .logo svg{height:9mm}
.who{position:absolute;left:8mm;bottom:8mm;right:8mm;display:flex;justify-content:space-between;align-items:flex-end}
.who b{display:block;font-size:10pt;font-weight:800}
.who .r{font-size:7pt;color:${C.muted}}
.who .ckb{font-family:"Noto Kufi Arabic";direction:rtl;text-align:right;font-size:7pt;color:${C.muted};line-height:1.8}
.who .ckb b{font-size:9pt;font-weight:700;color:${C.deep}}
.contact{position:absolute;left:8mm;top:21mm;font-size:7.5pt;line-height:1.6}
.contact .num{font-weight:700}
.back{background:${C.teal};color:#fff;display:flex;flex-direction:column;align-items:center;justify-content:center;gap:4mm}
.back .logo svg{height:18mm}
.back p{font-size:8pt;font-weight:700}
.back span{font-size:7pt;color:${C.mint}}`;
  const body = `<div class="side front"><div class="flap"></div><span class="logo">${logo('bilingual-positive')}</span>
<div class="contact"><div class="num">${PHONE}</div><div class="num">folioiraq.com</div></div>
<div class="who"><div><b>${STRINGS.en.card.name}</b><span class="r">${STRINGS.en.card.role}</span></div><div class="ckb"><b>${STRINGS.ckb.card.name}</b><br>${STRINGS.ckb.card.role}</div></div></div>
<div class="side back"><span class="logo">${logo('symbol-reverse')}</span><p>Every ticket, every dinar, in balance.</p><span>folioiraq.com</span></div>`;
  return page('en', '91mm', 'auto', css, body);
}

function emailSignature() {
  const icon = 'https://folioiraq.com/apple-touch-icon.png';
  const row = (lang, name, role, tag) => `<table role="presentation" cellpadding="0" cellspacing="0" border="0" dir="${lang === 'en' ? 'ltr' : 'rtl'}" style="font-family:${lang === 'en' ? 'Manrope,Arial,sans-serif' : "'Noto Kufi Arabic',Tahoma,sans-serif"};color:#0B2A27;margin:24px 0">
  <tr><td style="padding-${lang === 'en' ? 'right' : 'left'}:12px;vertical-align:top"><img src="${icon}" width="36" height="36" alt="Folio" style="display:block;border-radius:8px"></td>
  <td style="vertical-align:top;font-size:13px;line-height:1.5">
    <strong style="font-size:14px">${name}</strong><br><span style="color:#4E6461">${role}</span><br>
    <a href="https://wa.me/9647717719191" style="color:#0C5E57;text-decoration:none"><span dir="ltr">${PHONE}</span></a> · <a href="https://folioiraq.com" style="color:#0C5E57;text-decoration:none">folioiraq.com</a><br>
    <span style="color:#4E6461;font-size:12px">${tag}</span></td></tr></table>`;
  return `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Folio email signatures</title></head>
<body style="margin:24px;font-family:Arial,sans-serif;color:#0B2A27">
<!-- Copy one table into your email client's signature settings. Replace the name and role.
     The icon loads from folioiraq.com/apple-touch-icon.png; keep that file published. -->
${row('en', '[Your name]', '[Role] · Folio', 'Every ticket, every dinar, in balance.')}
${row('ckb', '[ناوت]', '[ڕۆڵ] · فۆلیۆ', 'هەموو بلیتێک، هەموو دینارێک، لە جێی خۆیدا.')}
${row('ar', '[الاسم]', '[المنصب] · فوليو', 'كل تذكرة، كل دينار، في مكانه.')}
</body></html>
`;
}

// ----------------------------------------------------------------------------- render
const JOBS = [];
for (const lang of ['en', 'ckb', 'ar']) {
  JOBS.push({ name: `social-figure-${lang}`, html: figurePost(lang), w: 1080, h: 1080 });
  JOBS.push({ name: `social-quote-${lang}`, html: quotePost(lang), w: 1080, h: 1080 });
  JOBS.push({ name: `story-${lang}`, html: story(lang), w: 1080, h: 1920 });
  JOBS.push({ name: `facebook-cover-${lang}`, html: cover(lang), w: 1640, h: 624 });
  JOBS.push({ name: `partner-badge-${lang}`, html: badge(lang), element: '.b', transparent: true, scale: 2 });
  JOBS.push({ name: `one-pager-${lang}`, html: onePager(lang), pdf: { format: 'A4' }, preview: { w: 794, h: 1123 } });
}
JOBS.push({ name: 'business-card', html: businessCard(), pdf: { width: '91mm', height: '61mm' }, preview: { w: 344, h: 461 } });

(async () => {
  fs.mkdirSync(SRC, { recursive: true });
  for (const d of ['png', 'pdf']) fs.mkdirSync(path.join(HERE, d), { recursive: true });
  fs.writeFileSync(path.join(HERE, 'email-signature.html'), emailSignature());
  const browser = await chromium.launch();
  for (const job of JOBS) {
    const file = path.join(SRC, `${job.name}.html`);
    fs.writeFileSync(file, job.html);
    const vp = job.pdf ? job.preview : { width: job.w || 1200, height: job.h || 400 };
    const pageObj = await browser.newPage({ viewport: { width: vp.width || vp.w, height: vp.height || vp.h }, deviceScaleFactor: job.scale || (job.pdf ? 2 : 1) });
    await pageObj.goto(pathToFileURL(file).href);
    await pageObj.evaluate(() => document.fonts.ready);
    if (job.pdf) {
      await pageObj.pdf({ path: path.join(HERE, 'pdf', `${job.name}.pdf`), printBackground: true, ...job.pdf });
      await pageObj.screenshot({ path: path.join(HERE, 'png', `${job.name}-preview.png`), fullPage: true });
    } else if (job.element) {
      await pageObj.locator(job.element).screenshot({ path: path.join(HERE, 'png', `${job.name}.png`), omitBackground: !!job.transparent });
    } else {
      await pageObj.screenshot({ path: path.join(HERE, 'png', `${job.name}.png`) });
    }
    await pageObj.close();
    console.log('made', job.name);
  }
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
