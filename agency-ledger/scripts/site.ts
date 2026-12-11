/**
 * Folio's home page at https://folioiraq.com, in English (/) and Kurdish (/ckb/):
 *
 *   npm run site     → site/  (index.html, ckb/index.html, site.css, fonts, icons…)
 *
 * The layout is the "Website" artboard of the Folio Applications design. The
 * server's web front (Caddy) serves site/ straight from the current release,
 * so `sudo folio update` publishes a change; `sudo folio site DOMAIN` turns it
 * on once. Edit this file, never site/; test/site.test.ts fails while the two
 * disagree, or when a price or a plan here no longer matches the app.
 *
 * Plain HTML and one stylesheet: no scripts, no outside requests, nothing to
 * track visitors.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { PLAN_FEATURES, PLANS, type Plan } from '../shared/domain.ts';
import { CKB } from '../web/lib/ckb.ts';
import { AR } from '../web/lib/ar.ts';

const root = join(import.meta.dirname, '..');

export const SITE = 'https://folioiraq.com';
export const APP = 'https://app.folioiraq.com';
/** The same as the server's defaults and the live settings (PRICE_USD, PRO_PRICE_USD, TRIAL_DAYS). */
export const PRICES: Record<Plan, number> = { basic: 20, pro: 40 };
/** A year paid ahead costs this many months. */
export const YEAR_MONTHS = 10;
export const TRIAL_DAYS = 14;
const WHATSAPP = '+964 771 771 9191';
const WHATSAPP_DIGITS = '9647717719191';
const EMAIL = 'folioiqapp@gmail.com';

type Lang = 'en' | 'ckb' | 'ar';
/** Where each language's home page lives. */
const HOME: Record<Lang, string> = { en: '/', ckb: '/ckb/', ar: '/ar/' };

/** Kurdish for text the app already has, so the two say the same thing. */
function ckb(en: string): string {
  const k = CKB[en];
  if (!k) throw new Error(`No Kurdish in web/lib/ckb.ts for: ${en}`);
  return k;
}

/** Arabic for text the app already has. */
function ar(en: string): string {
  const a = AR[en];
  if (!a) throw new Error(`No Arabic in web/lib/ar.ts for: ${en}`);
  return a;
}

const TEXT = {
  en: {
    title: 'Folio · Accounting for travel agencies',
    description: `The account book built for travel agencies in Kurdistan and Iraq: bookings, profit, who owes you and what you owe suppliers, in dollars and dinars, in Arabic, Kurdish or English. ${TRIAL_DAYS} days free.`,
    homeLabel: 'Folio home',
    navFeatures: 'Features',
    navHow: 'How it works',
    navPricing: 'Pricing',
    signIn: 'Sign in',
    startShort: 'Start free trial',
    h1: 'Every ticket, every dinar, in balance.',
    tagline: 'Folio is the account book built for travel agencies in Kurdistan and Iraq. Record a booking once and see your profit, who owes you and what you owe suppliers, in dollars and dinars, in Arabic, Kurdish or English.',
    start: 'Start your free trial',
    demo: 'Book a free demo',
    trialNote: `${TRIAL_DAYS} days free. No card, nothing to install.`,
    cardTitle: 'Today',
    cardSub: 'Two bookings, both paid',
    paid: 'Paid',
    colBooking: 'Booking',
    colPrice: 'Price',
    colCost: 'Cost',
    colProfit: 'Profit',
    rowTicket: 'Ticket',
    rowVisa: 'Visa · Turkey',
    cardFoot: 'Profit, known at once',
    featuresH: 'Built for how agencies here really work',
    featuresP: 'Not general accounting with a travel tab. Everything in Folio starts from a ticket, a visa, a hotel night or an Umrah package, and no accounting knowledge is needed.',
    features: [
      ['Profit the moment you sell', 'Every booking holds what the customer pays and what it costs you, so its profit is there before the customer leaves the counter.'],
      ['Dollars and dinars side by side', 'Dollar and dinar balances stay apart, at the exchange rate you actually use. A customer can pay in dinars for a booking priced in dollars, and both stay exact.'],
      ['What you owe every supplier', 'Each airline, hotel and visa supplier has its own balance and statement. Pay them from any cash box, bank account or wallet and the balance follows.'],
      ['Who owes you, at a glance', 'Every customer’s balance in one list, and a statement ready to print or save as a PDF to send on WhatsApp.'],
      ['Invoices that print right', 'A4 invoices, receipts and statements with your agency’s logo, name and details, in Arabic, Kurdish or English. Costs and profit never appear on them.'],
      ['Every change on record', 'Separate logins for the owner, accountants and sales agents, each seeing only what their role allows, and a record of who did what.'],
    ],
    howH: 'Three steps a day',
    steps: [
      ['Record the booking', 'The customer, the ticket, visa or hotel, what they pay and what it costs you. A minute at the counter, on a computer or a phone.'],
      ['Print or send the invoice', 'An A4 invoice in Arabic, Kurdish or English, ready the moment you save.'],
      ['Collect and settle', 'Record what customers pay, pay your suppliers, and close the day with the cash that is really in the drawer.'],
    ],
    pricingH: 'Simple pricing for your agency',
    pricingP: `Try everything free for ${TRIAL_DAYS} days, no card needed. Then pay monthly or yearly by FIB, FastPay, ZainCash, bank transfer or cash. Your data stays yours: export it to Excel any time.`,
    plan: { basic: 'Basic', pro: 'Pro' } as Record<Plan, string>,
    planFor: { basic: 'Everything a travel agency needs day to day.', pro: 'For agencies with an accountant.' } as Record<Plan, string>,
    perMonth: 'a month',
    perYear: ['or', 'a year: two months free'],
    feature: (f: string) => f,
    pricingNote: 'Prices are per agency, with unlimited staff.',
    demoH: 'See your agency’s profit today.',
    demoP: 'A free 20-minute demo at your agency or on a video call. Message us and we will set it up.',
    whatsapp: 'Message us on WhatsApp',
    whatsappText: 'Hello, I would like a demo of Folio.',
    footerLine: 'Folio · Accounting for travel agencies',
    footerOther: 'ژمێریاری بۆ نووسینگەکانی گەشت و گوزار',
    terms: 'Terms of Service',
    privacy: 'Privacy Policy',
    notFoundH: 'This page isn’t here.',
    notFoundP: 'The address may be mistyped, or the page has moved.',
    backHome: 'Go to the home page',
  },
  ckb: {
    title: 'فۆلیۆ · ژمێریاری بۆ نووسینگەکانی گەشت و گوزار',
    description: `دەفتەری حساباتی تایبەت بە نووسینگەکانی گەشت و گوزار لە کوردستان و عێراق: حجز، قازانج، کێ قەرزارتە و تۆ قەرزاری کێیت، بە دۆلار و دینار، بە کوردی، عەرەبی یان ئینگلیزی. ${TRIAL_DAYS} ڕۆژ بەخۆڕایی.`,
    homeLabel: 'سەرەتای فۆلیۆ',
    navFeatures: 'تایبەتمەندییەکان',
    navHow: 'چۆن کار دەکات',
    navPricing: 'نرخەکان',
    signIn: ckb('Sign in'),
    startShort: 'تاقیکردنەوەی بەخۆڕایی',
    h1: 'هەموو بلیتێک، هەموو دینارێک، لە جێی خۆیدا.',
    tagline: 'فۆلیۆ دەفتەری حساباتی تایبەتە بە نووسینگەکانی گەشت و گوزار لە کوردستان و عێراق. هەر حجزێک یەک جار تۆمار بکە و قازانجەکەت ببینە، کێ قەرزارتە و تۆ چەندت قەرزی دابینکەرانە، بە دۆلار و دینار، بە کوردی، عەرەبی یان ئینگلیزی.',
    start: 'بەخۆڕایی تاقیی بکەرەوە',
    demo: 'داوای نمایشێکی بەخۆڕایی بکە',
    trialNote: ckb('{n} days free. No card, nothing to install.').replace('{n}', String(TRIAL_DAYS)),
    cardTitle: 'ئەمڕۆ',
    cardSub: 'دوو حجز، هەردووکیان پارەیان دراوە',
    paid: ckb('Paid'),
    colBooking: ckb('Booking'),
    colPrice: ckb('Price'),
    colCost: ckb('Cost'),
    colProfit: ckb('Profit'),
    rowTicket: 'بلیت',
    rowVisa: 'ڤیزا · تورکیا',
    cardFoot: 'قازانجەکە یەکسەر دەزانیت',
    featuresH: 'دروستکراوە بۆ ئەو شێوەیەی نووسینگەکانی ئێرە بەڕاستی کار دەکەن',
    featuresP: 'ژمێریارییەکی گشتی نییە کە بەشێکی گەشتی پێوە زیاد کرابێت. هەموو شتێک لە فۆلیۆدا لە بلیتێک، ڤیزایەک، شەوێکی هۆتێل یان پاکێجێکی عومرەوە دەست پێدەکات، و پێویست بە زانیاری ژمێریاری ناکات.',
    features: [
      ['قازانج هەر لەو کاتەی دەیفرۆشیت', 'هەر حجزێک ئەوەی کڕیار دەیدات و ئەوەی بۆ تۆ تێدەچێت لەخۆ دەگرێت، بۆیە قازانجەکەی پێش ئەوەی کڕیار بڕوات ئامادەیە.'],
      ['دۆلار و دینار لە تەنیشت یەک', 'باڵانسی دۆلار و دینار جیا دەمێننەوە، بەو نرخی ئاڵوگۆڕەی بەڕاستی بەکاری دەهێنیت. کڕیار دەتوانێت بە دینار پارەی حجزێک بدات کە نرخەکەی بە دۆلارە، و هەردووکیان ورد دەمێننەوە.'],
      ['قەرزی هەموو دابینکەرێکت', 'هەر کۆمپانیایەکی فڕۆکە، هۆتێل و ڤیزا باڵانس و کەشف حسابی خۆی هەیە. لە هەر قاسە، حسابی بانکی یان جزدانێکەوە پارەیان بدە و باڵانسەکە لەگەڵیدا دەگۆڕێت.'],
      ['کێ قەرزارتە، بە یەک سەیرکردن', 'باڵانسی هەموو کڕیارێک لە یەک لیستدا، و کەشف حسابێک ئامادە بۆ چاپکردن یان پاشەکەوتکردن وەک PDF بۆ ناردن بە واتسئاپ.'],
      ['پسووڵەی ڕێک بۆ چاپ', 'پسووڵە، وەسڵ و کەشف حسابی A4 بە لۆگۆ، ناو و زانیارییەکانی نووسینگەکەت، بە کوردی، عەرەبی یان ئینگلیزی. تێچوو و قازانج هەرگیز لەسەریان دەرناکەون.'],
      ['هەموو گۆڕانکارییەک تۆمار دەکرێت', 'چوونەژوورەوەی جیا بۆ خاوەن، ژمێریار و فرۆشیاران، هەریەکەیان تەنها ئەوە دەبینێت کە ڕۆڵەکەی ڕێگەی پێدەدات، لەگەڵ تۆمارێک لەوەی کێ چی کرد.'],
    ],
    howH: 'سێ هەنگاو لە ڕۆژێکدا',
    steps: [
      ['حجزەکە تۆمار بکە', 'کڕیارەکە، بلیت، ڤیزا یان هۆتێلەکە، ئەوەی دەیدات و ئەوەی بۆت تێدەچێت. خولەکێک لە پێشخان، لەسەر کۆمپیوتەر یان مۆبایل.'],
      ['پسووڵەکە چاپ بکە یان بینێرە', 'پسووڵەیەکی A4 بە کوردی، عەرەبی یان ئینگلیزی، هەر کە پاشەکەوتت کرد ئامادەیە.'],
      ['پارە وەربگرە و حساب پاک بکەرەوە', 'ئەوەی کڕیاران دەیدەن تۆمار بکە، پارەی دابینکەرانت بدە، و ڕۆژەکە بەو پارەیە دابخە کە بەڕاستی لە قاسەکەدایە.'],
    ],
    pricingH: 'نرخی سادە بۆ نووسینگەکەت',
    pricingP: `${TRIAL_DAYS} ڕۆژ هەموو شتێک بەخۆڕایی تاقی بکەرەوە، بێ کارتی بانکی. پاشان مانگانە یان ساڵانە بە FIB، FastPay، ZainCash، گواستنەوەی بانکی یان کاش پارە بدە. داتاکانت هی خۆتن: هەر کاتێک بتەوێت بیانبە بۆ Excel.`,
    plan: { basic: ckb('Basic'), pro: ckb('Pro') } as Record<Plan, string>,
    planFor: { basic: ckb('Everything a travel agency needs day to day.'), pro: ckb('For agencies with an accountant.') } as Record<Plan, string>,
    perMonth: 'لە مانگێکدا',
    perYear: ['یان', 'لە ساڵێکدا: دوو مانگ خۆڕایی'],
    feature: ckb,
    pricingNote: 'نرخەکان بۆ هەر نووسینگەیەکن، لەگەڵ کارمەندی بێسنوور.',
    demoH: 'هەر ئەمڕۆ قازانجی نووسینگەکەت ببینە.',
    demoP: 'نمایشێکی بەخۆڕایی 20 خولەکی لە نووسینگەکەت یان بە پەیوەندی ڤیدیۆیی. نامەمان بۆ بنێرە و ڕێکی دەخەین.',
    whatsapp: 'لە واتسئاپ نامەمان بۆ بنێرە',
    whatsappText: 'سڵاو، حەز دەکەم نمایشێکی فۆلیۆ ببینم.',
    footerLine: 'فۆلیۆ · ژمێریاری بۆ نووسینگەکانی گەشت و گوزار',
    footerOther: 'Accounting for travel agencies',
    terms: ckb('Terms of Service'),
    privacy: ckb('Privacy Policy'),
    notFoundH: '',
    notFoundP: '',
    backHome: '',
  },
  ar: {
    title: 'فوليو · حسابات مكاتب السفر والسياحة',
    description: `دفتر الحسابات المصمَّم لمكاتب السفر والسياحة في العراق: الحجوزات والأرباح، وما لك على الزبائن وما عليك للمجهّزين، بالدولار والدينار، بالعربية أو الكوردية أو الإنجليزية. ${TRIAL_DAYS} يوماً مجاناً.`,
    homeLabel: 'الصفحة الرئيسية لفوليو',
    navFeatures: 'المزايا',
    navHow: 'طريقة العمل',
    navPricing: 'الأسعار',
    signIn: ar('Sign in'),
    startShort: 'جرّبه مجاناً',
    h1: 'كل تذكرة، كل دينار، في مكانه.',
    tagline: 'فوليو دفتر حسابات مصمَّم لمكاتب السفر والسياحة في العراق. سجّل الحجز مرة واحدة واعرف ربحك، وما لك على الزبائن، وما عليك للمجهّزين، بالدولار والدينار، بالعربية أو الكوردية أو الإنجليزية.',
    start: ar('Start your free trial'),
    demo: 'اطلب عرضاً مجانياً',
    trialNote: ar('{n} days free. No card, nothing to install.').replace('{n}', String(TRIAL_DAYS)),
    cardTitle: 'اليوم',
    cardSub: 'حجزان، وكلاهما مدفوع',
    paid: ar('Paid'),
    colBooking: ar('Booking'),
    colPrice: ar('Price'),
    colCost: ar('Cost'),
    colProfit: ar('Profit'),
    rowTicket: 'تذكرة',
    rowVisa: 'فيزا · تركيا',
    cardFoot: 'الربح يظهر فوراً',
    featuresH: 'مصمَّم على طريقة عمل المكاتب هنا',
    featuresP: 'ليس برنامج محاسبة عاماً أُضيف إليه قسم للسفر. كل شيء في فوليو يبدأ من تذكرة أو فيزا أو ليلة فندق أو بكج عمرة، ولا يحتاج إلى خبرة محاسبية.',
    features: [
      ['الربح لحظة البيع', 'كل حجز يتضمّن ما يدفعه الزبون وكلفته عليك، فيظهر ربحه قبل أن يغادر الزبون المكتب.'],
      ['الدولار والدينار جنباً إلى جنب', 'تبقى أرصدة الدولار والدينار منفصلة، بسعر الصرف الذي تتعامل به فعلاً. ويستطيع الزبون أن يدفع بالدينار عن حجز سعره بالدولار، ويبقى الحسابان دقيقين.'],
      ['ما عليك لكل مجهّز', 'لكل شركة طيران وفندق ومكتب فيز رصيد وكشف حساب خاص به. ادفع له من أي قاصة أو حساب مصرفي أو محفظة، فيتحدّث الرصيد تلقائياً.'],
      ['ما لك على الزبائن بنظرة واحدة', 'رصيد كل زبون في قائمة واحدة، وكشف حساب جاهز للطباعة أو للحفظ كملف PDF وإرساله عبر الواتساب.'],
      ['فواتير تُطبع كما يجب', 'فواتير ووصولات وكشوف حساب بحجم A4 بشعار مكتبك واسمه وبياناته، بالعربية أو الكوردية أو الإنجليزية. الكلفة والربح لا يظهران عليها أبداً.'],
      ['كل تعديل مسجَّل', 'دخول منفصل للمالك والمحاسبين وموظفي المبيعات، يرى كلٌّ منهم ما يسمح به دوره فقط، مع سجل يبيّن مَن فعل ماذا.'],
    ],
    howH: 'ثلاث خطوات في اليوم',
    steps: [
      ['سجّل الحجز', 'الزبون، والتذكرة أو الفيزا أو الفندق، وما يدفعه، وكلفته عليك. دقيقة واحدة عند الكاونتر، من الحاسوب أو الهاتف.'],
      ['اطبع الفاتورة أو أرسلها', 'فاتورة A4 بالعربية أو الكوردية أو الإنجليزية، جاهزة لحظة الحفظ.'],
      ['اقبض وسدّد', 'سجّل ما يدفعه الزبائن، وادفع للمجهّزين، وأغلق اليوم بالمبلغ الموجود فعلاً في القاصة.'],
    ],
    pricingH: 'أسعار بسيطة لمكتبك',
    pricingP: `جرّب كل شيء مجاناً لمدة ${TRIAL_DAYS} يوماً، دون الحاجة إلى بطاقة. بعدها ادفع شهرياً أو سنوياً عبر FIB أو FastPay أو ZainCash أو بتحويل مصرفي أو نقداً. بياناتك ملكك: صدّرها إلى Excel متى شئت.`,
    plan: { basic: ar('Basic'), pro: ar('Pro') } as Record<Plan, string>,
    planFor: { basic: ar('Everything a travel agency needs day to day.'), pro: ar('For agencies with an accountant.') } as Record<Plan, string>,
    perMonth: 'شهرياً',
    perYear: ['أو', 'سنوياً: شهران مجاناً'],
    feature: ar,
    pricingNote: 'الأسعار لكل مكتب، مع عدد غير محدود من الموظفين.',
    demoH: 'اعرف ربح مكتبك اليوم.',
    demoP: 'عرض مجاني لمدة 20 دقيقة في مكتبك أو عبر مكالمة فيديو. راسلنا ونرتّب لك الموعد.',
    whatsapp: 'راسلنا على الواتساب',
    whatsappText: 'مرحباً، أودّ مشاهدة عرض لفوليو.',
    footerLine: 'فوليو · حسابات مكاتب السفر والسياحة',
    footerOther: 'Accounting for travel agencies',
    terms: ar('Terms of Service'),
    privacy: ar('Privacy Policy'),
    notFoundH: '',
    notFoundP: '',
    backHome: '',
  },
};

const esc = (s: string) => s.replace(/&/g, '&amp;').replace(/</g, '&lt;').replace(/>/g, '&gt;').replace(/"/g, '&quot;');

/** A logo from the brand kit, inline (no extra request), hidden from screen readers: its link is labelled. */
function logo(file: string, cls: string): string {
  return readFileSync(join(root, 'brand-kit/logo/svg', file), 'utf8')
    .trim()
    .replace(/<\?xml[^>]*>\s*/, '')
    .replace(/<title>[^<]*<\/title>/, '')
    .replace(/ role="img"/, '')
    .replace('<svg ', `<svg class="${cls}" aria-hidden="true" focusable="false" `);
}

const CHECK = '<svg class="tick" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';

/** The tagline, broken only between its phrases (after each comma), never inside one. */
const phrases = (s: string) => s.split(/(?<=[,،]) /).map((part) => `<span class="nb">${esc(part)}</span>`).join(' ');

/** Text that must read left to right inside Kurdish: amounts, codes, numbers. */
const ltr = (s: string) => `<bdi dir="ltr">${esc(s)}</bdi>`;

function head(lang: Lang, L: typeof TEXT.en, path: string): string {
  const url = SITE + path;
  return `<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>${esc(L.title)}</title>
<meta name="description" content="${esc(L.description)}">
<link rel="canonical" href="${url}">
<link rel="alternate" hreflang="en" href="${SITE}/">
<link rel="alternate" hreflang="ckb" href="${SITE}/ckb/">
<link rel="alternate" hreflang="ar" href="${SITE}/ar/">
<link rel="alternate" hreflang="x-default" href="${SITE}/">
<meta property="og:type" content="website">
<meta property="og:site_name" content="Folio">
<meta property="og:title" content="${esc(L.title)}">
<meta property="og:description" content="${esc(L.description)}">
<meta property="og:url" content="${url}">
<meta property="og:image" content="${SITE}/og.png">
<meta property="og:image:width" content="1200">
<meta property="og:image:height" content="630">
<meta property="og:locale" content="${{ en: 'en_GB', ckb: 'ckb_IQ', ar: 'ar_IQ' }[lang]}">
<meta name="twitter:card" content="summary_large_image">
<meta name="theme-color" content="#0C5E57">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/${lang === 'en' ? 'manrope' : 'noto-kufi-arabic'}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/site.css">`;
}

function homePage(lang: Lang): string {
  const L = TEXT[lang];
  const other: Lang = lang === 'en' ? 'ckb' : 'en';
  const home = HOME[lang];
  const appQuery = lang === 'en' ? '' : `?lang=${lang}`;
  const signup = `${APP}/signup${appQuery}`;
  const signin = `${APP}/${appQuery}`;
  const wa = `https://wa.me/${WHATSAPP_DIGITS}?text=${encodeURIComponent(L.whatsappText)}`;
  const brand = lang === 'ckb' ? logo('folio-sorani-first-positive.svg', 'logo sorani') : logo('folio-horizontal-positive.svg', 'logo');
  const names: Record<Lang, string> = { ckb: 'کوردی', ar: 'عربي', en: 'English' };
  const langLinks = (['ckb', 'ar', 'en'] as Lang[])
    .map((l) => (l === lang ? `<span aria-current="page">${names[l]}</span>` : `<a href="${HOME[l]}" lang="${l}" hreflang="${l}">${names[l]}</a>`))
    .join('');
  const usd = (n: number) => `$${n.toFixed(2)}`;
  const iqd = (n: number) => `${n.toLocaleString('en-US')} IQD`;

  const plans = PLANS.map((p) => {
    const featured = p === 'basic';
    return `<article class="plan${featured ? ' featured' : ''}">
${featured ? '<div class="fold small" aria-hidden="true"></div>\n' : ''}<h3>${esc(L.plan[p])}</h3>
<p class="price">${ltr(`$${PRICES[p]}`)} <span>${esc(L.perMonth)}</span></p>
<p class="year">${esc(L.perYear[0])} ${ltr(`$${PRICES[p] * YEAR_MONTHS}`)} ${esc(L.perYear[1])}</p>
<p class="for">${esc(L.planFor[p])}</p>
<ul>${PLAN_FEATURES[p].map((f) => `<li>${CHECK}<span>${esc(L.feature(f))}</span></li>`).join('')}</ul>
<a class="btn ${featured ? 'solid' : 'outline'}" href="${signup}">${esc(L.start)}</a>
</article>`;
  }).join('\n');

  return `<!doctype html>
<!-- Written by scripts/site.ts: edit that, then npm run site. -->
<html lang="${lang}" dir="${lang === 'en' ? 'ltr' : 'rtl'}">
<head>
${head(lang, L, home)}
</head>
<body>
<header class="top wrap">
<a class="home" href="${home}" aria-label="${esc(L.homeLabel)}">${brand}</a>
<nav class="main" aria-label="${esc(L.navFeatures)}"><a href="#features">${esc(L.navFeatures)}</a><a href="#how">${esc(L.navHow)}</a><a href="#pricing">${esc(L.navPricing)}</a></nav>
<div class="actions">
<span class="langs">${langLinks}</span>
<a class="signin" href="${signin}">${esc(L.signIn)}</a>
<a class="btn solid" href="${signup}">${esc(L.startShort)}</a>
</div>
</header>

<main>
<section class="hero wrap">
<div class="panel">
<div class="fold" aria-hidden="true"></div>
<div class="pitch">
<h1>${phrases(L.h1)}</h1>
<p class="other" lang="${other}" dir="${other === 'en' ? 'ltr' : 'rtl'}">${phrases(TEXT[other].h1)}</p>
<p class="lead">${esc(L.tagline)}</p>
<div class="ctas">
<a class="btn big light" href="${signup}">${esc(L.start)}</a>
<a class="btn big ghost" href="#demo">${esc(L.demo)}</a>
</div>
<p class="note">${esc(L.trialNote)}</p>
</div>
<figure class="card" aria-label="${esc(L.cardTitle)}">
<div class="card-head"><div><strong>${esc(L.cardTitle)}</strong><span>${esc(L.cardSub)}</span></div><span class="badge">${esc(L.paid)}</span></div>
<table>
<thead><tr><th scope="col">${esc(L.colBooking)}</th><th scope="col">${esc(L.colPrice)}</th><th scope="col">${esc(L.colCost)}</th><th scope="col">${esc(L.colProfit)}</th></tr></thead>
<tbody>
<tr><th scope="row">${esc(L.rowTicket)} · ${ltr('EBL → IST')}</th><td>${ltr(usd(412))}</td><td>${ltr(usd(368))}</td><td class="profit">${ltr('+' + usd(44))}</td></tr>
<tr><th scope="row">${esc(L.rowVisa)}</th><td>${ltr(iqd(150000))}</td><td>${ltr(iqd(125000))}</td><td class="profit">${ltr('+' + iqd(25000))}</td></tr>
</tbody>
</table>
<div class="card-foot"><span>${esc(L.cardFoot)}</span><strong>${ltr(`+${usd(44)} · +${iqd(25000)}`)}</strong></div>
</figure>
</div>
</section>

<section id="features" class="wrap section">
<h2>${esc(L.featuresH)}</h2>
<p class="sub">${esc(L.featuresP)}</p>
<div class="grid">
${L.features.map(([h, p]) => `<article class="tile"><h3>${esc(h)}</h3><p>${esc(p)}</p></article>`).join('\n')}
</div>
</section>

<section id="how" class="band">
<div class="wrap section">
<h2>${esc(L.howH)}</h2>
<ol class="steps">
${L.steps.map(([h, p], i) => `<li><span class="num">${i + 1}</span><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join('\n')}
</ol>
</div>
</section>

<section id="pricing" class="wrap section">
<h2>${esc(L.pricingH)}</h2>
<p class="sub">${esc(L.pricingP)}</p>
<div class="plans">
${plans}
</div>
<p class="fine">${esc(L.pricingNote)}</p>
</section>

<section id="demo" class="dark">
<div class="wrap demo">
<div>
<h2>${esc(L.demoH)}</h2>
<p>${esc(L.demoP)}</p>
</div>
<div class="ctas">
<a class="btn big light" href="${esc(wa)}">${esc(L.whatsapp)}</a>
<a class="btn big ghost" href="tel:+${WHATSAPP_DIGITS}">${ltr(WHATSAPP)}</a>
</div>
</div>
</section>
</main>

<footer class="foot wrap">
${logo('folio-horizontal-positive.svg', 'logo small')}
<span>${esc(L.footerLine)}</span>
<span lang="${other}">${esc(L.footerOther)}</span>
<nav class="links" aria-label="Folio"><a href="${signin}">${esc(L.signIn)}</a><a href="${APP}/terms" hreflang="en">${esc(L.terms)}</a><a href="${APP}/privacy" hreflang="en">${esc(L.privacy)}</a><a href="mailto:${EMAIL}">${ltr(EMAIL)}</a></nav>
<span class="copy">${ltr('© 2026')} ${{ en: 'Folio', ckb: 'فۆلیۆ', ar: 'فوليو' }[lang]}</span>
</footer>
</body>
</html>
`;
}

function notFoundPage(): string {
  const L = TEXT.en;
  return `<!doctype html>
<!-- Written by scripts/site.ts: edit that, then npm run site. -->
<html lang="en">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Not found · Folio</title>
<meta name="robots" content="noindex">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="stylesheet" href="/site.css">
</head>
<body>
<main class="wrap missing">
<a class="home" href="/" aria-label="${esc(L.homeLabel)}">${logo('folio-horizontal-positive.svg', 'logo')}</a>
<h1>${esc(L.notFoundH)}</h1>
<p>${esc(L.notFoundP)}</p>
<p><a class="btn solid" href="/">${esc(L.backHome)}</a> <a class="btn outline" href="/ckb/" lang="ckb">کوردی</a> <a class="btn outline" href="/ar/" lang="ar">عربي</a></p>
</main>
</body>
</html>
`;
}

const CSS = `/* Written by scripts/site.ts: edit that, then npm run site. */
@font-face{font-family:Manrope;src:url(/fonts/manrope.woff2) format('woff2');font-weight:200 800;font-display:swap}
@font-face{font-family:'Noto Kufi Arabic';src:url(/fonts/noto-kufi-arabic.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{color-scheme:light;--bg:#F5F7F6;--ink:#0B2A27;--muted:#4E6461;--teal:#0C5E57;--teal-dark:#0A4A45;--mint:#DCEFE9;--line:#D5DEDB;--hair:#E6ECEA;--apricot:#F0956A;--deep:#0B2A27}
*{box-sizing:border-box}
html{scroll-behavior:smooth;-webkit-text-size-adjust:100%}
body{margin:0;background:var(--bg);color:var(--ink);font:16px/1.55 Manrope,'Noto Kufi Arabic','Helvetica Neue',Arial,sans-serif}
[lang=ckb],[lang=ar]{font-family:'Noto Kufi Arabic',Manrope,sans-serif}
[dir=rtl] body,body[dir=rtl]{line-height:1.8}
a{color:var(--teal)}a:hover{color:var(--teal-dark)}
a:focus-visible{outline:3px solid var(--apricot);outline-offset:2px;border-radius:6px}
bdi{unicode-bidi:isolate}
.nb{white-space:nowrap}
.wrap{max-width:1200px;margin:0 auto;padding-inline:24px}
h1,h2,h3{margin:0}
[dir=rtl] h1,[dir=rtl] h2,[dir=rtl] h3{letter-spacing:0!important}

.top{display:flex;flex-wrap:wrap;gap:12px 28px;align-items:center;padding-block:20px}
.home{display:block;line-height:0}
.logo{height:34px;width:auto;display:block}
.logo.sorani{height:40px}
.logo.small{height:28px}
nav.main{display:flex;flex-wrap:wrap;gap:4px 22px;font-size:15px;font-weight:600}
nav.main a{color:var(--ink);text-decoration:none}
nav.main a:hover{color:var(--teal)}
.actions{margin-inline-start:auto;display:flex;flex-wrap:wrap;gap:12px 18px;align-items:center}
.langs{display:flex;gap:12px;font-size:14px;font-weight:600}
.langs a{text-decoration:none}
.langs [aria-current]{color:var(--muted)}
.signin{font-size:15px;font-weight:700;text-decoration:none}

.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border-radius:999px;text-decoration:none;font-size:15px;font-weight:700;text-align:center}
.btn.solid{background:var(--teal);color:#fff}.btn.solid:hover{background:var(--teal-dark);color:#fff}
.btn.outline{border:1.5px solid var(--teal);color:var(--teal)}.btn.outline:hover{background:var(--mint)}
.btn.big{min-height:50px;padding:0 26px;font-size:16px}
.btn.light{background:#fff;color:var(--teal);font-weight:800}.btn.light:hover{background:var(--mint);color:var(--teal-dark)}
.btn.ghost{border:1px solid var(--mint);color:#fff}.btn.ghost:hover{background:rgba(255,255,255,.1);color:#fff}

.hero{padding-block:16px 72px}
.panel{--f:72px;position:relative;background:var(--teal);color:#fff;border-radius:0 0 28px 28px;clip-path:polygon(0 0,calc(100% - var(--f)) 0,100% var(--f),100% 100%,0 100%);padding:clamp(32px,6vw,72px);display:flex;flex-wrap:wrap;gap:48px;align-items:center}
.fold{position:absolute;top:0;right:0;width:var(--f);height:var(--f);background:var(--apricot);clip-path:polygon(0 0,0 100%,100% 100%)}
.fold.small{--f:24px}
.pitch{flex:1 1 420px;min-width:0;display:flex;flex-direction:column;gap:20px}
.hero h1{font-size:clamp(40px,5vw,64px);line-height:1.04;font-weight:800;letter-spacing:-.035em;text-wrap:balance}
[dir=rtl] .hero h1{font-size:clamp(30px,3.6vw,46px);line-height:1.5;text-wrap:pretty}
.other{margin:0;font-size:20px;line-height:1.7;color:var(--mint)}
html[dir=ltr] .other{text-align:left}html[dir=rtl] .other{text-align:right}
.lead{margin:0;font-size:19px;line-height:1.6;max-width:560px}
.ctas{display:flex;flex-wrap:wrap;gap:12px}
.note{margin:0;font-size:14px;color:var(--mint)}

.card{flex:1 1 360px;min-width:0;margin:0;background:#fff;color:var(--ink);border-radius:20px;padding:22px;display:flex;flex-direction:column;gap:10px;font-variant-numeric:tabular-nums;box-shadow:0 12px 32px rgba(11,42,39,.18)}
.card-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px}
.card-head div{display:flex;flex-direction:column}
.card-head strong{font-size:18px;font-weight:800}
.card-head div span{font-size:14px;color:var(--muted)}
.badge{background:var(--mint);color:var(--teal);border-radius:999px;padding:3px 12px;font-size:13px;font-weight:700;white-space:nowrap}
.card table{width:100%;border-collapse:collapse;font-size:14px}
.card th,.card td{padding:8px 0;border-bottom:1px solid var(--hair);text-align:end;font-weight:500}
.card th:first-child{text-align:start;padding-inline-end:8px}
.card td{padding-inline-start:8px;white-space:nowrap}
.card thead th{font-size:12px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted);border-bottom-color:var(--line)}
[dir=rtl] .card thead th{letter-spacing:0;font-size:13px}
.card .profit{font-weight:800;color:var(--teal)}
.card-foot{display:flex;flex-wrap:wrap;justify-content:space-between;align-items:baseline;gap:4px 12px;padding-top:2px}
.card-foot span{font-size:14px;color:var(--muted)}
.card-foot strong{font-size:20px;font-weight:800;color:var(--teal)}

.section{padding-block:0 80px}
.section h2,.dark h2{font-size:clamp(28px,3vw,40px);line-height:1.15;font-weight:800;letter-spacing:-.02em;margin-bottom:8px;text-wrap:balance}
[dir=rtl] .section h2,[dir=rtl] .dark h2{line-height:1.5}
.sub{margin:0 0 32px;font-size:18px;line-height:1.6;color:var(--muted);max-width:660px}
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(320px,100%),1fr));gap:16px}
.tile{background:#fff;border:1px solid var(--line);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:8px}
.tile h3{font-size:19px;line-height:1.35;font-weight:800}
.tile p,.steps p{margin:0;font-size:16px;line-height:1.6;color:var(--muted)}

.band{background:#fff;border-block:1px solid var(--line)}
.band .section{padding-block:72px}
.band h2{margin-bottom:32px}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:32px}
.steps li{display:flex;flex-direction:column;gap:10px}
.num{width:44px;height:44px;border-radius:999px;background:var(--mint);color:var(--teal);display:flex;align-items:center;justify-content:center;font-size:18px;font-weight:800}
.steps h3{font-size:20px;line-height:1.4;font-weight:800}

#pricing{padding-top:80px}
.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:16px;align-items:start}
.plan{position:relative;background:#fff;border:1px solid var(--line);border-radius:14px;padding:28px;display:flex;flex-direction:column;gap:12px}
.plan.featured{border:2px solid var(--teal);border-start-end-radius:0;clip-path:polygon(0 0,calc(100% - 24px) 0,100% 24px,100% 100%,0 100%)}
[dir=rtl] .plan.featured{border-start-end-radius:14px;border-top-right-radius:0}
.plan h3{font-size:14px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
.plan.featured h3{color:var(--teal)}
.price{margin:0;font-size:44px;line-height:1.1;font-weight:800}
.price span{font-size:16px;font-weight:600;color:var(--muted)}
.year{margin:4px 0 0;font-size:14px;color:var(--muted)}
.for{margin:0;font-size:16px;color:var(--muted)}
.plan ul{list-style:none;margin:4px 0 8px;padding:0;display:flex;flex-direction:column;gap:8px}
.plan li{display:flex;gap:10px;align-items:flex-start;font-size:15px;line-height:1.5}
.tick{flex:none;width:20px;height:20px;margin-top:2px;color:var(--teal)}
.plan .btn{align-self:flex-start}
.fine{margin:16px 0 0;font-size:14px;color:var(--muted)}

.dark{background:var(--deep);color:#fff}
.demo{padding-block:72px;display:flex;flex-wrap:wrap;gap:24px 48px;align-items:center;justify-content:space-between}
.demo>div:first-child{flex:1 1 420px}
.demo p{margin:0;font-size:18px;line-height:1.6;color:var(--mint)}

.foot{padding-block:32px 40px;display:flex;flex-wrap:wrap;gap:16px 32px;align-items:center;font-size:14px;color:var(--muted)}
.foot .links{display:flex;flex-wrap:wrap;gap:8px 20px}
.foot .copy{margin-inline-start:auto}

.missing{padding-block:64px;display:flex;flex-direction:column;gap:16px;align-items:flex-start}
.missing h1{font-size:40px;font-weight:800;margin-top:24px}
.missing p{margin:0;font-size:18px;color:var(--muted)}

@media (max-width:640px){
.panel{--f:44px;padding:calc(var(--f) + 12px) 20px 28px;gap:32px}
.card{padding:16px}
.card table{font-size:13px}
.card td{white-space:normal}
.actions{margin-inline-start:0;width:100%}
.actions .btn{margin-inline-start:auto}
.lead{font-size:17px}
.foot .copy{margin-inline-start:0}
}
`;

const ROBOTS = `User-agent: *\nAllow: /\nSitemap: ${SITE}/sitemap.xml\n`;
const SITEMAP = `<?xml version="1.0" encoding="UTF-8"?>
<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9" xmlns:xhtml="http://www.w3.org/1999/xhtml">
${['/', '/ckb/', '/ar/']
  .map(
    (p) =>
      `<url><loc>${SITE}${p}</loc><xhtml:link rel="alternate" hreflang="en" href="${SITE}/"/><xhtml:link rel="alternate" hreflang="ckb" href="${SITE}/ckb/"/><xhtml:link rel="alternate" hreflang="ar" href="${SITE}/ar/"/></url>`,
  )
  .join('\n')}
</urlset>
`;

/** Every generated text file, by its path under site/. */
export function siteFiles(): Record<string, string> {
  return {
    'index.html': homePage('en'),
    'ckb/index.html': homePage('ckb'),
    'ar/index.html': homePage('ar'),
    '404.html': notFoundPage(),
    'site.css': CSS,
    'robots.txt': ROBOTS,
    'sitemap.xml': SITEMAP,
  };
}

/**
 * Files copied as they are, site path → source. The other picture, og.png (the
 * 1200×630 preview WhatsApp and Facebook show for a link), is a picture of the
 * hero, made once; replace it by hand if the hero changes.
 */
export const COPIED: Record<string, string> = {
  'fonts/manrope.woff2': 'web/brand/fonts/manrope-variable.woff2',
  'fonts/noto-kufi-arabic.woff2': 'web/brand/fonts/noto-kufi-arabic-variable.woff2',
  'favicon.svg': 'public/icons/folio-favicon.svg',
  'apple-touch-icon.png': 'public/icons/folio-app-icon-180.png',
};

if (import.meta.main) {
  for (const [path, text] of Object.entries(siteFiles())) {
    mkdirSync(dirname(join(root, 'site', path)), { recursive: true });
    writeFileSync(join(root, 'site', path), text);
  }
  for (const [path, src] of Object.entries(COPIED)) {
    mkdirSync(dirname(join(root, 'site', path)), { recursive: true });
    copyFileSync(join(root, src), join(root, 'site', path));
  }
  console.log(`Wrote site/ (${Object.keys(siteFiles()).length + Object.keys(COPIED).length} files)`);
}
