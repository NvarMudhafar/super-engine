/**
 * Folio's home page at https://folioiraq.com, in English (/), Kurdish (/ckb/)
 * and Arabic (/ar/):
 *
 *   npm run site     → site/  (index.html, ckb/index.html, ar/index.html, site.css, fonts, pictures…)
 *
 * Built on the brand kit (brand-kit/BRAND.md, platform/06-messaging.md,
 * 07-voice.md, 08-identity.md): numbers are the hero, one fold per surface, the
 * double rule under the figure that matters, route strings and
 * real screens from the demo agency. The server's web front (Caddy) serves
 * site/ straight from the current release, so `sudo folio update` publishes a
 * change. Edit this file, never site/; test/site.test.ts fails while the two
 * disagree, or when a price or a plan here no longer matches the app.
 *
 * Plain HTML and one stylesheet, plus count.js: a few lines that count a visit
 * (the page, and where the visitor came from) on our own server, with no
 * cookies and nothing kept in the browser (server/site-stats.ts). No outside
 * requests.
 */
import { copyFileSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createHash } from 'node:crypto';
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

/** The brand-kit icon for each line of the services strip and each tile. */
type Icon = 'flight' | 'ticket-change' | 'visa' | 'hotel' | 'umrah' | 'package' | 'transport' | 'insurance' | 'wallet' | 'bank' | 'statement' | 'invoice' | 'reminder' | 'exchange' | 'other' | 'cash';
const SERVICE_ICONS: Icon[] = ['flight', 'ticket-change', 'visa', 'hotel', 'umrah', 'package', 'transport', 'insurance'];
const TILE_ICONS: Icon[] = ['flight', 'invoice', 'visa', 'insurance', 'wallet', 'bank', 'other', 'statement'];

const TEXT = {
  en: {
    title: 'Folio · Accounting for travel agencies',
    description: `The account book built for travel agencies in Kurdistan and Iraq: bookings, profit, who owes you and what you owe suppliers, in dollars and dinars, in Arabic, Kurdish or English. ${TRIAL_DAYS} days free.`,
    homeLabel: 'Folio home',
    navLabel: 'Sections',
    navFeatures: 'Features',
    navHow: 'How it works',
    navPricing: 'Pricing',
    navFaq: 'Questions',
    signIn: 'Sign in',
    startShort: 'Start free trial',
    eyebrow: 'Accounting for travel agencies in Kurdistan and Iraq',
    h1: 'Know the profit before the customer leaves.',
    leadShort: 'Accounting for travel agencies in Kurdistan and Iraq. Record each booking once and see its profit and who owes you, in dollars and dinars.',
    lead: 'Record each booking once. Folio shows its profit, who owes you and what you owe every supplier, in dollars and dinars kept apart, in Kurdish, Arabic or English.',
    start: 'Start your free trial',
    demo: 'Book a free demo',
    trust: [`${TRIAL_DAYS} days free, no card`, 'Unlimited staff', 'We set it up at your counter'],
    phoneAlt: 'Folio on iPhone: this month’s sales and profit, what customers owe and the cash you have',
    oneTicket: 'Profit on one ticket',
    price: 'Price',
    cost: 'Cost',
    servicesH: 'One book for everything you sell',
    services: ['Flight tickets', 'Ticket changes', 'Visas', 'Hotels', 'Umrah & Hajj', 'Packages', 'Transport', 'Insurance'],
    whyH: '“What did you earn yesterday?”',
    whyP: 'Most agencies here keep the answer in a daftar or a spreadsheet and find out weeks later. Folio answers it before you close for the day.',
    beforeT: 'With a daftar or Excel',
    before: ['Profit known at the end of the month, if at all', 'Dollars and dinars added up by hand', 'Customer debts in one notebook, suppliers in another', 'Invoices written by hand or in Word', 'Everyone sees everything, or no one sees anything'],
    afterT: 'With Folio',
    after: ['Profit on every booking, the moment you save it', 'Dollars stay dollars, dinars stay dinars, at the rate you agreed', 'Every customer and supplier balance in one list', 'A4 invoices with your logo, in three languages', 'Each person sees only what their role allows'],
    featuresH: 'Built around the counter, not the accountant',
    rows: [
      ['Profit at the counter', 'Every booking shows its profit as you type.', 'Each booking holds what the customer pays and what it costs you. Folio adds it up per day, per month and per service, so you see which tickets, visas and packages really earn.'],
      ['Dollars and dinars', 'Dollars stay dollars. Dinars stay dinars.', 'A balance in each currency, at the rate you actually agreed. A customer can pay for a dollar ticket in dinars and it settles exactly, to the dinar. Folio never adds the two together.'],
      ['Who owes you', 'Every debt, how old it is, and a reminder in one tap.', 'See what each customer owes and for how long: 0–30, 31–60, 61–90 and over 90 days. Send a polite WhatsApp reminder or a statement in their language, straight from the list.'],
      ['Your name on the paper', 'Invoices and vouchers your customers trust.', 'A4 invoices, receipts, statements, itineraries and hotel vouchers with your logo and colour, in Kurdish, Arabic or English. Cost and profit never appear on them.'],
    ],
    // The pictures beside each row: the demo agency's own figures.
    customerPaid: 'Customer paid',
    customer: 'Shilan Karim',
    bookingLine: 'Ticket',
    paidInDinars: 'Paid in dinars',
    dollarRate: 'Dollar rate',
    leftToPay: 'Left to pay',
    paid: 'Paid',
    owe: 'Customers owe you',
    ages: ['0–30 days', '31–60 days', '61–90 days', 'Over 90 days'],
    reminder: 'WhatsApp reminder',
    reminderText: 'Hello Karwan, a friendly reminder from {agency}: {amount} is still due for booking {ref}. Thank you.',
    invoice: 'Invoice',
    billTo: 'Karwan Aziz',
    paidSoFar: 'Paid so far',
    madeWith: 'Made with folioiraq.com',
    tradeH: 'Made for the travel trade',
    tradeP: 'The everyday jobs of an Iraqi agency, already in the book.',
    tiles: [
      ['Paste a PNR', 'Copy a reservation from Amadeus, Galileo or Sabre and paste it. Passengers, flights, dates, tickets and passports fill themselves in.'],
      ['Itineraries and hotel vouchers', 'An itinerary for flights and a hotel voucher for your travellers, with no prices, ready to print or send.'],
      ['Visa stages', 'Every visa moves from received to submitted, approved and delivered, so you always know whose passport is where.'],
      ['Passport warnings', 'Folio warns you when a passport ends before the trip or within six months of it, before the customer reaches the airport.'],
      ['Cash, bank and wallets', 'Every cash box, bank account and FIB, FastPay or ZainCash wallet, each in its own currency. Close the day with what is really in the drawer.'],
      ['What you owe suppliers', 'What you owe every ticketing agent, hotel and visa office, with a statement for each.'],
      ['Everyone sees only what they should', 'Separate sign-ins for the owner, accountants and sales agents. Agents never see cost or profit, and every change is on record.'],
      ['iPhone and any computer', 'The same books in the iPhone app and the browser. Export everything to Excel any time: your data is yours.'],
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
    paysH: 'One ticket pays for the month.',
    paysP: '{plan} is {price} a month for the whole agency. The profit on one ticket, like {profit} on {route}, covers it twice.',
    faqH: 'Questions agencies ask',
    faq: [
      ['My daftar works fine. Why change?', 'It got you this far. But can it tell you this month’s profit right now? Put yesterday’s tickets into Folio during the free trial and see.'],
      ['I already have an accountant.', 'Keep them. Folio gives them clean entries from the counter, and Pro adds the journal and the trial balance. Their month end gets shorter.'],
      ['Will my staff see my profit?', 'No. Sales agents never see cost, profit or supplier balances. The server never sends it to them.'],
      ['Is it really in Kurdish and Arabic?', 'Every screen, invoice and statement, in Sorani Kurdish, Iraqi Arabic or English, with the digits 0–9.'],
      ['What if I want to leave?', 'Export everything to Excel from Settings, any time. Your data is yours.'],
      ['How do I pay?', 'Monthly or yearly, by FIB, FastPay, ZainCash, bank transfer or cash. A year costs ten months.'],
    ],
    tagline: 'Every ticket, every dinar, in balance.',
    demoH: 'See your agency’s profit today.',
    demoP: 'A free 20-minute demo at your agency or on a video call. Message us and we will set it up.',
    whatsapp: 'Message us on WhatsApp',
    whatsappShort: 'WhatsApp',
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
    navLabel: 'بەشەکان',
    navFeatures: 'تایبەتمەندییەکان',
    navHow: 'چۆن کار دەکات',
    navPricing: 'نرخەکان',
    navFaq: 'پرسیارەکان',
    signIn: ckb('Sign in'),
    startShort: 'تاقیکردنەوەی بەخۆڕایی',
    eyebrow: 'ژمێریاری بۆ نووسینگەکانی گەشت و گوزار لە کوردستان و عێراق',
    h1: 'پێش ئەوەی کڕیار بڕوات، قازانجەکە بزانە.',
    leadShort: 'ژمێریاری بۆ نووسینگەکانی گەشت و گوزار لە کوردستان و عێراق. هەر حجزێک یەک جار تۆمار بکە و قازانجەکەی و کێ قەرزارتە ببینە، بە دۆلار و دینار.',
    lead: 'هەر حجزێک یەک جار تۆمار بکە. فۆلیۆ قازانجەکەی، کێ قەرزارتە و تۆ چەند قەرزاری هەر دابینکەرێکیت نیشان دەدات، بە دۆلار و دینار بە جیا، بە کوردی، عەرەبی یان ئینگلیزی.',
    start: 'بەخۆڕایی تاقیی بکەرەوە',
    demo: 'داوای نمایشێکی بەخۆڕایی بکە',
    trust: [`${TRIAL_DAYS} ڕۆژ بەخۆڕایی، بێ کارتی بانکی`, 'کارمەندی بێسنوور', 'لە نووسینگەکەت بۆت ڕێکدەخەین'],
    phoneAlt: 'فۆلیۆ لەسەر ئایفۆن: فرۆش و قازانجی ئەم مانگە، قەرزی کڕیاران و پارەی بەردەستت',
    oneTicket: 'قازانجی یەک بلیت',
    price: ckb('Price'),
    cost: ckb('Cost'),
    servicesH: 'یەک دەفتەر بۆ هەموو ئەو شتانەی دەیفرۆشیت',
    services: [ckb('Flight tickets'), ckb('Ticket changes'), ckb('Visa'), ckb('Hotel'), ckb('Umrah & Hajj'), ckb('Package'), ckb('Transport'), ckb('Insurance')],
    whyH: '«دوێنێ چەندت قازانج کرد؟»',
    whyP: 'زۆربەی نووسینگەکانی ئێرە وەڵامەکەیان لە دەفتەرێک یان Excel دایە و چەند هەفتەیەک دواتر دەیزانن. فۆلیۆ پێش داخستنی نووسینگە وەڵامت دەداتەوە.',
    beforeT: 'بە دەفتەر یان Excel',
    before: ['قازانج کۆتایی مانگ دەزانرێت، ئەگەر بزانرێت', 'دۆلار و دینار بە دەست پێکەوە کۆ دەکرێنەوە', 'قەرزی کڕیاران لە دەفتەرێک، هی دابینکەران لە دەفتەرێکی تر', 'پسووڵە بە دەست یان لە Word دەنووسرێت', 'یان هەموو کەس هەموو شت دەبینێت، یان کەس هیچ نابینێت'],
    afterT: 'بە فۆلیۆ',
    after: ['قازانجی هەر حجزێک، هەر کە پاشەکەوتی دەکەیت', 'دۆلار هەر دۆلارە، دینار هەر دینارە، بەو نرخەی ڕێکەوتوون', 'باڵانسی هەموو کڕیار و دابینکەرێک لە یەک لیستدا', 'پسووڵەی A4 بە لۆگۆی خۆت، بە سێ زمان', 'هەرکەس تەنها ئەوە دەبینێت کە ڕۆڵەکەی ڕێگەی پێدەدات'],
    featuresH: 'بۆ کاری ڕۆژانەی نووسینگەکەت دروستکراوە',
    rows: [
      ['قازانجی هەر حجزێک', 'قازانجەکە هەر ئەو کاتە دەبینیت.', 'کە حجزێک تۆمار دەکەیت، نرخی فرۆشتن و تێچووەکەی دەنووسیت و فۆلیۆ یەکسەر قازانجەکەت پیشان دەدات. پاشان بۆ هەر ڕۆژ، مانگ و خزمەتگوزارییەک کۆی دەکاتەوە، بۆ ئەوەی بزانیت کام بلیت، ڤیزا یان پاکێج زیاتر قازانج دەکات.'],
      ['دۆلار و دینار', 'دۆلار و دینار تێکەڵ نابن.', 'هەر دراوێک حسابی جیای خۆی هەیە، بەو نرخەی لەگەڵ کڕیار ڕێککەوتوویت. کڕیار دەتوانێت پارەی بلیتێکی دۆلاری بە دینار بدات و حسابەکە تا دوایین دینار ڕاست دەبێت.'],
      ['قەرزەکان', 'بزانە کێ قەرزارتە و لە کەیەوە.', 'قەرزی هەر کڕیارێک بەپێی ماوەکەی دەبینیت: 0–30، 31–60، 61–90 و زیاتر لە 90 ڕۆژ. بە یەک دەست لێدان بیرخستنەوەیەکی ڕێزدارانە یان کەشف حساب بە واتسئاپ بنێرە.'],
      ['پسووڵە و ڤاوچەر', 'پسووڵە بە ناو و لۆگۆی نووسینگەکەت.', 'پسووڵە، وەسڵ، کەشف حساب، خشتەی گەشت و ڤاوچەری هۆتێل بە قەبارەی A4، بە کوردی، عەرەبی یان ئینگلیزی. تێچوو و قازانج هەرگیز لەسەریان دەرناکەون.'],
    ],
    customerPaid: ckb('Customer paid'),
    customer: 'شیلان کەریم',
    bookingLine: ckb('Ticket'),
    paidInDinars: 'بە دینار دراوە',
    dollarRate: ckb('Dollar rate'),
    leftToPay: ckb('Left to pay'),
    paid: ckb('Paid'),
    owe: ckb('Customers owe you'),
    ages: [ckb('0–30 days'), ckb('31–60 days'), ckb('61–90 days'), ckb('Over 90 days')],
    reminder: ckb('WhatsApp reminder'),
    reminderText: 'سڵاو کاک کاروان، بیرخستنەوەیەکی دۆستانەیە لە {agency}: هێشتا {amount} لەسەر حجزی {ref} ماوە. سوپاس.',
    invoice: ckb('Invoice'),
    billTo: 'کاروان عەزیز',
    paidSoFar: ckb('Paid so far'),
    madeWith: 'بە folioiraq.com دروستکراوە',
    tradeH: 'دروستکراوە بۆ کاری گەشت و گوزار',
    tradeP: 'کارە ڕۆژانەکانی نووسینگەیەکی عێراقی، هەر لە ئێستاوە لە دەفتەرەکەدان.',
    tiles: [
      [ckb('Paste a PNR'), 'حجزێک لە Amadeus، Galileo یان Sabre کۆپی بکە و دایبنێ. گەشتیاران، فڕینەکان، بەروارەکان، بلیتەکان و پاسپۆرتەکان خۆیان پڕ دەبنەوە.'],
      ['خشتەی گەشت و ڤاوچەری هۆتێل', 'خشتەی گەشت بۆ فڕین و ڤاوچەری هۆتێل بۆ گەشتیارەکانت، بێ نرخ، ئامادەی چاپ یان ناردن.'],
      ['قۆناغەکانی ڤیزا', 'هەر ڤیزایەک لە وەرگیراوەوە بۆ پێشکەشکراو، پەسەندکراو و ڕادەستکراو دەڕوات، بۆیە هەمیشە دەزانیت پاسپۆرتی کێ لە کوێیە.'],
      ['ئاگاداری پاسپۆرت', 'فۆلیۆ ئاگادارت دەکاتەوە کاتێک پاسپۆرتێک پێش گەشتەکە یان لە ماوەی شەش مانگدا بەسەر دەچێت، پێش ئەوەی کڕیار بگاتە فڕۆکەخانە.'],
      ['قاسە، بانک و جزدان', 'هەر قاسە، حسابی بانکی و جزدانێکی FIB، FastPay یان ZainCash، هەریەکە بە دراوی خۆی. ڕۆژەکە بەو پارەیە دابخە کە بەڕاستی لە قاسەکەدایە.'],
      ['قەرزی دابینکەران', 'ئەوەی قەرزاری هەر بریکارێکی بلیت، هۆتێل و نووسینگەیەکی ڤیزایت، لەگەڵ کەشف حسابێک بۆ هەریەکەیان.'],
      ['هەرکەس تەنها ئەوە دەبینێت کە پێویستە', 'چوونەژوورەوەی جیا بۆ خاوەن، ژمێریار و فرۆشیاران. فرۆشیاران هەرگیز تێچوو و قازانج نابینن، و هەموو گۆڕانکارییەک تۆمار دەکرێت.'],
      ['ئایفۆن و هەر کۆمپیوتەرێک', 'هەمان دەفتەر لە ئەپی ئایفۆن و لە وێبگەڕدا. هەر کاتێک بتەوێت هەموو شتێک بۆ Excel دەربهێنە: داتاکانت هی خۆتن.'],
    ],
    howH: 'سێ هەنگاو لە ڕۆژێکدا',
    steps: [
      ['حجزەکە تۆمار بکە', 'کڕیارەکە، بلیت، ڤیزا یان هۆتێلەکە، ئەوەی دەیدات و ئەوەی بۆت تێدەچێت. تەنها خولەکێک، لەسەر کۆمپیوتەر یان مۆبایل.'],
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
    paysH: 'یەک بلیت پارەی مانگەکە دەداتەوە.',
    paysP: 'پلانی {plan} مانگانە {price}ـە بۆ هەموو نووسینگەکە. قازانجی یەک بلیت، وەک {profit} لەسەر {route}، دوو جار پارەکەی دەداتەوە.',
    faqH: 'ئەو پرسیارانەی نووسینگەکان دەیکەن',
    faq: [
      ['دەفتەرەکەم باش کار دەکات. بۆچی بیگۆڕم؟', 'دەفتەرەکەت تا ئێرە هێنایت. بەڵام دەتوانێت ئێستا قازانجی ئەم مانگەت پێ بڵێت؟ لە ماوەی تاقیکردنەوەی بەخۆڕاییدا حجزەکانی دوێنێ لە فۆلیۆدا تۆمار بکە و ببینە.'],
      ['ژمێریارم هەیە.', 'بیهێڵەرەوە. فۆلیۆ هەموو تۆمارەکانی بە ڕێکوپێکی دەداتێ، و پلانی پرۆ دەفتەری ڕۆژانە و میزانی پێداچوونەوەشی تێدایە. کۆتایی مانگەکەی کورتتر دەبێت.'],
      ['کارمەندەکانم قازانجەکەم دەبینن؟', 'نەخێر. فرۆشیاران هەرگیز تێچوو، قازانج یان باڵانسی دابینکەران نابینن. سێرڤەرەکە هەرگیز بۆیان نانێرێت.'],
      ['بەڕاستی بە کوردی و عەرەبییە؟', 'هەموو شاشەیەک، پسووڵەیەک و کەشف حسابێک، بە کوردیی سۆرانی، عەرەبیی عێراقی یان ئینگلیزی، بە ژمارەکانی 0–9.'],
      ['ئەگەر بمەوێت واز بهێنم؟', 'هەر کاتێک لە ڕێکخستنەکانەوە هەموو شتێک بۆ Excel دەربهێنە. داتاکانت هی خۆتن.'],
      ['چۆن پارە بدەم؟', 'مانگانە یان ساڵانە بە FIB، FastPay، ZainCash، گواستنەوەی بانکی یان کاش. ساڵێک نرخی دە مانگ دەکات.'],
    ],
    tagline: 'هەموو بلیتێک، هەموو دینارێک، لە جێی خۆیدا.',
    demoH: 'هەر ئەمڕۆ قازانجی نووسینگەکەت ببینە.',
    demoP: 'نمایشێکی بەخۆڕایی 20 خولەکی لە نووسینگەکەت یان بە پەیوەندی ڤیدیۆیی. نامەمان بۆ بنێرە و ڕێکی دەخەین.',
    whatsapp: 'لە واتسئاپ نامەمان بۆ بنێرە',
    whatsappShort: ckb('WhatsApp'),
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
    navLabel: 'الأقسام',
    navFeatures: 'المزايا',
    navHow: 'طريقة العمل',
    navPricing: 'الأسعار',
    navFaq: 'الأسئلة',
    signIn: ar('Sign in'),
    startShort: 'جرّبه مجاناً',
    eyebrow: 'حسابات مكاتب السفر والسياحة في العراق',
    h1: 'اعرف الربح قبل أن يغادر الزبون.',
    leadShort: 'حسابات مكاتب السفر والسياحة في العراق. سجّل كل حجز مرة واحدة واعرف ربحه ومن عليه لك، بالدولار والدينار.',
    lead: 'سجّل كل حجز مرة واحدة. يُظهر لك فوليو ربحه، ومن عليه لك، وما عليك لكل مجهّز، بالدولار والدينار كلٌّ على حدة، بالعربية أو الكوردية أو الإنجليزية.',
    start: ar('Start your free trial'),
    demo: 'اطلب عرضاً مجانياً',
    trust: [`${TRIAL_DAYS} يوماً مجاناً، بلا بطاقة`, 'موظفون بلا حدود', 'نجهّزه لك في مكتبك'],
    phoneAlt: 'فوليو على الآيفون: مبيعات هذا الشهر وربحه، وديون الزبائن، والنقد الموجود لديك',
    oneTicket: 'ربح تذكرة واحدة',
    price: ar('Price'),
    cost: ar('Cost'),
    servicesH: 'دفتر واحد لكل ما تبيعه',
    services: [ar('Flight tickets'), ar('Ticket changes'), 'الفيز', 'الفنادق', ar('Umrah & Hajj'), 'البكجات', ar('Transport'), 'التأمين'],
    whyH: '«كم ربحت أمس؟»',
    whyP: 'أغلب المكاتب هنا تحتفظ بالجواب في دفتر أو ملف Excel وتعرفه بعد أسابيع. فوليو يجيبك قبل أن تغلق المكتب.',
    beforeT: 'بالدفتر أو Excel',
    before: ['الربح يُعرف آخر الشهر، إن عُرف', 'الدولار والدينار يُجمعان باليد', 'ديون الزبائن في دفتر، والمجهّزون في دفتر آخر', 'الفواتير تُكتب باليد أو في Word', 'إما أن يرى الجميع كل شيء، أو لا يرى أحد شيئاً'],
    afterT: 'مع فوليو',
    after: ['ربح كل حجز لحظة حفظه', 'الدولار يبقى دولاراً والدينار ديناراً، بالسعر المتفق عليه', 'رصيد كل زبون ومجهّز في قائمة واحدة', 'فواتير A4 بشعارك، بثلاث لغات', 'كل شخص يرى ما يسمح به دوره فقط'],
    featuresH: 'مصمَّم للكاونتر، لا للمحاسب',
    rows: [
      ['الربح عند الكاونتر', 'ربح كل حجز يظهر وأنت تكتب.', 'كل حجز يتضمّن ما يدفعه الزبون وكلفته عليك. ويجمعه فوليو لكل يوم وكل شهر وكل خدمة، فتعرف أي التذاكر والفيز والبكجات تربح فعلاً.'],
      ['الدولار والدينار', 'الدولار يبقى دولاراً. والدينار ديناراً.', 'رصيد منفصل لكل عملة، بالسعر الذي اتفقتم عليه فعلاً. يستطيع الزبون أن يدفع ثمن تذكرة مسعّرة بالدولار بالدينار، فيُسدَّد الحساب بدقة حتى آخر دينار. ولا يجمع فوليو العملتين أبداً.'],
      ['من عليه لك', 'كل دين، وعمره، وتذكير بلمسة واحدة.', 'اعرف كم على كل زبون ومنذ متى: 0–30 و31–60 و61–90 وأكثر من 90 يوماً. أرسل تذكيراً لطيفاً أو كشف حساب بلغته عبر الواتساب، مباشرة من القائمة.'],
      ['اسمك على الورق', 'فواتير وفاوتشرات يثق بها زبائنك.', 'فواتير ووصولات وكشوف حساب وخطوط سير وفاوتشرات فنادق بحجم A4 بشعار مكتبك ولونه، بالعربية أو الكوردية أو الإنجليزية. الكلفة والربح لا يظهران عليها أبداً.'],
    ],
    customerPaid: ar('Customer paid'),
    customer: 'شيلان كريم',
    bookingLine: ar('Ticket'),
    paidInDinars: 'دُفع بالدينار',
    dollarRate: ar('Dollar rate'),
    leftToPay: ar('Left to pay'),
    paid: ar('Paid'),
    owe: ar('Customers owe you'),
    ages: [ar('0–30 days'), ar('31–60 days'), ar('61–90 days'), ar('Over 90 days')],
    reminder: ar('WhatsApp reminder'),
    reminderText: 'مرحباً كاروان، تذكير ودّي من {agency}: ما زال مبلغ {amount} مستحقاً على الحجز {ref}. شكراً لكم.',
    invoice: ar('Invoice'),
    billTo: 'كاروان عزيز',
    paidSoFar: ar('Paid so far'),
    madeWith: 'صُنع بواسطة folioiraq.com',
    tradeH: 'مصمَّم لعمل السفر والسياحة',
    tradeP: 'أعمال المكتب العراقي اليومية، موجودة في الدفتر من الآن.',
    tiles: [
      [ar('Paste a PNR'), 'انسخ الحجز من Amadeus أو Galileo أو Sabre والصقه. تُملأ أسماء المسافرين والرحلات والتواريخ والتذاكر والجوازات تلقائياً.'],
      ['خط سير الرحلة وفاوتشر الفندق', 'خط سير للرحلات وفاوتشر للفندق لمسافريك، بلا أسعار، جاهز للطباعة أو الإرسال.'],
      ['مراحل الفيزا', 'تنتقل كل فيزا من الاستلام إلى التقديم فالموافقة فالتسليم، فتعرف دائماً أين جواز كل زبون.'],
      ['تنبيهات الجواز', 'ينبّهك فوليو إذا كان الجواز ينتهي قبل السفر أو خلال ستة أشهر منه، قبل أن يصل الزبون إلى المطار.'],
      ['القاصة والمصرف والمحافظ', 'كل قاصة وحساب مصرفي ومحفظة FIB أو FastPay أو ZainCash، كلٌّ بعملته. أغلق اليوم بالمبلغ الموجود فعلاً في القاصة.'],
      ['ما عليك للمجهّزين', 'ما عليك لكل وكيل تذاكر وفندق ومكتب فيز، مع كشف حساب لكل منهم.'],
      ['كلٌّ يرى ما يخصّه فقط', 'دخول منفصل للمالك والمحاسبين وموظفي المبيعات. موظفو المبيعات لا يرون الكلفة ولا الربح، وكل تعديل مسجَّل.'],
      ['الآيفون وأي حاسوب', 'الدفاتر نفسها في تطبيق الآيفون وفي المتصفح. صدّر كل شيء إلى Excel متى شئت: بياناتك ملكك.'],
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
    paysH: 'تذكرة واحدة تغطي الشهر.',
    paysP: 'الباقة {plan} بسعر {price} شهرياً للمكتب كله. ربح تذكرة واحدة، مثل {profit} على {route}، يغطيها مرتين.',
    faqH: 'أسئلة تطرحها المكاتب',
    faq: [
      ['دفتري يكفيني. لماذا أغيّره؟', 'أوصلك دفترك إلى هنا. لكن هل يخبرك الآن بربح هذا الشهر؟ سجّل حجوزات أمس في فوليو خلال التجربة المجانية وانظر بنفسك.'],
      ['عندي محاسب.', 'احتفظ به. فوليو يعطيه قيوداً مرتّبة من الكاونتر، والباقة الاحترافية تضيف دفتر اليومية وميزان المراجعة. فيصبح إغلاق الشهر أقصر.'],
      ['هل سيرى موظفيّ أرباحي؟', 'لا. موظفو المبيعات لا يرون الكلفة ولا الربح ولا أرصدة المجهّزين، فالخادم لا يرسلها إليهم أصلاً.'],
      ['هل هو بالعربية والكوردية فعلاً؟', 'كل شاشة وفاتورة وكشف حساب، بالعربية العراقية أو الكوردية السورانية أو الإنجليزية، بالأرقام 0–9.'],
      ['وإذا أردت التوقف؟', 'صدّر كل شيء إلى Excel من الإعدادات متى شئت. بياناتك ملكك.'],
      ['كيف أدفع؟', 'شهرياً أو سنوياً عبر FIB أو FastPay أو ZainCash أو بتحويل مصرفي أو نقداً. السنة بسعر عشرة أشهر.'],
    ],
    tagline: 'كل تذكرة، كل دينار، في مكانه.',
    demoH: 'اعرف ربح مكتبك اليوم.',
    demoP: 'عرض مجاني لمدة 20 دقيقة في مكتبك أو عبر مكالمة فيديو. راسلنا ونرتّب لك الموعد.',
    whatsapp: 'راسلنا على الواتساب',
    whatsappShort: ar('WhatsApp'),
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

/** A service or money icon from the brand kit (24-px grid, 1.75-px stroke, currentColor). */
function icon(name: Icon): string {
  return readFileSync(join(root, 'brand-kit/icons', `icon-${name}.svg`), 'utf8')
    .trim()
    .replace(/<title>[^<]*<\/title>/, '')
    .replace(/ role="img"/, '')
    .replace(/ width="24" height="24"/, '')
    .replace('<svg ', '<svg class="ico" aria-hidden="true" focusable="false" ');
}

const CHECK = '<svg class="tick" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M4 10.5l4 4 8-9" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round"/></svg>';
const DASH = '<svg class="tick" viewBox="0 0 20 20" aria-hidden="true" focusable="false"><path d="M5 10h10" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round"/></svg>';

/** The tagline, broken only between its phrases (after each comma), never inside one. */
const phrases = (s: string) => s.split(/(?<=[,،]) /).map((part) => `<span class="nb">${esc(part)}</span>`).join(' ');

/**
 * A file's address carries a stamp of its contents (site.css?v=…), so a browser
 * that kept an older copy (Instagram's did) fetches the new one after a change.
 */
const version = (text: string) => createHash('sha256').update(text).digest('hex').slice(0, 10);

/** Number ranges (0–30) keep their order inside Kurdish and Arabic. */
const ranges = (html: string) => html.replace(/\d+–\d+/g, (r) => `<bdi dir="ltr">${r.replace('–', '-')}</bdi>`);
/** The classic Kurdish and Arabic page keeps its en dash in number ranges. */
const classicRanges = (html: string) => html.replace(/\d+–\d+/g, (r) => `<bdi dir="ltr">${r}</bdi>`);

/** Text that must read left to right inside Kurdish and Arabic: amounts, codes, numbers. */
const ltr = (s: string) => `<bdi dir="ltr">${esc(s)}</bdi>`;

/** Escape a sentence, then put isolated left-to-right values in its {slots}. */
const fill = (s: string, values: Record<string, string>) => esc(s).replace(/\{(\w+)\}/g, (_, k: string) => ltr(values[k]));


const usd = (n: number) => `$${n.toLocaleString('en-US', { minimumFractionDigits: 2, maximumFractionDigits: 2 })}`;
const iqd = (n: number) => `${n.toLocaleString('en-US')} IQD`;

function head(lang: Lang, L: typeof TEXT.en, path: string, cssFile = 'site.css', css = CSS): string {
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
<meta name="color-scheme" content="light only">
<link rel="icon" href="/favicon.svg" type="image/svg+xml">
<link rel="apple-touch-icon" href="/apple-touch-icon.png">
<link rel="preload" href="/fonts/${lang === 'en' ? 'manrope' : 'noto-kufi-arabic'}.woff2" as="font" type="font/woff2" crossorigin>
<link rel="stylesheet" href="/${cssFile}?v=${version(css)}">
<script src="/count.js?v=${version(COUNT_JS)}" defer></script>
<script src="/page.js?v=${version(PAGE_JS)}" defer></script>`;
}

/** The pictures beside the four feature rows, drawn from the demo agency's figures. */
function rowPictures(L: typeof TEXT.en): string[] {
  const profit = `<figure class="vis figure-card" aria-hidden="true">
<p class="label">${esc(L.oneTicket)}</p>
<p class="big" dir="ltr">+$44<small>.00</small></p>
<dl class="sum"><div><dt class="route" dir="ltr"><abbr title="Erbil">EBL</abbr> → <abbr title="Istanbul">IST</abbr></dt></div><div><dt>${esc(L.price)}</dt><dd>${ltr(usd(412))}</dd></div><div><dt>${esc(L.cost)}</dt><dd>${ltr(usd(368))}</dd></div></dl>
</figure>`;

  const dinars = `<figure class="vis paper" aria-hidden="true">
<div class="paper-head"><div><strong>${esc(L.customerPaid)}</strong><span>${esc(L.customer)}</span></div><span class="chip paid">${esc(L.paid)}</span></div>
<dl class="lines">
<div><dt>${esc(L.bookingLine)} · <span class="route" dir="ltr"><abbr title="Erbil">EBL</abbr> → <abbr title="Istanbul">IST</abbr></span></dt><dd>${ltr(usd(150))}</dd></div>
<div><dt>${esc(L.paidInDinars)}</dt><dd>${ltr(iqd(219000))}</dd></div>
<div><dt>${esc(L.dollarRate)}</dt><dd>${ltr('1,460')}</dd></div>
<div class="total"><dt>${esc(L.leftToPay)}</dt><dd>${ltr(usd(0))}</dd></div>
</dl>
</figure>`;

  // What the demo agency's customers owe, by age; the four add up to the phone's $14,953.45.
  const ages = [6120, 4380, 2700, 1753.45];
  const most = Math.max(...ages);
  const owes = `<div class="vis stack" aria-hidden="true">
<figure class="paper">
<div class="paper-head"><div><strong>${esc(L.owe)}</strong></div><strong class="owed">${ltr(usd(14953.45))}</strong></div>
<ul class="ages">${ages.map((n, i) => `<li><span>${ranges(esc(L.ages[i]))}</span><span class="age-bar"><i class="a${i}" style="width:${Math.round((n / most) * 100)}%"></i></span><b>${ltr(usd(n))}</b></li>`).join('')}</ul>
</figure>
<figure class="bubble"><span class="bubble-label">${icon('reminder')}${esc(L.reminder)}</span><p>${fill(L.reminderText, { agency: 'Demo Travel', amount: usd(412), ref: 'B-1042' })}</p></figure>
</div>`;

  const invoice = `<figure class="vis paper invoice" aria-hidden="true">
<div class="fold small"></div>
<div class="inv-top"><span class="agency">Demo Travel &amp; Tourism</span><span class="inv-no">${esc(L.invoice)} ${ltr('B-1042')}</span></div>
<p class="bill">${esc(L.billTo)}</p>
<dl class="lines">
<div><dt>${esc(L.bookingLine)} · <span class="route" dir="ltr"><abbr title="Erbil">EBL</abbr> → <abbr title="Istanbul">IST</abbr></span></dt><dd>${ltr(usd(412))}</dd></div>
<div><dt>${esc(L.paidSoFar)}</dt><dd>${ltr(usd(262))}</dd></div>
<div class="total"><dt>${esc(L.leftToPay)}</dt><dd>${ltr(usd(150))}</dd></div>
</dl>
<p class="credit">${esc(L.madeWith)}</p>
</figure>`;

  return [profit, dinars, owes, invoice];
}

function homePage(lang: Lang): string {
  const L = TEXT[lang];
  // The tagline in the other languages, in the footer (no Kurdish letters on the Arabic page).
  const others = (['en', 'ckb', 'ar'] as Lang[]).filter((l) => l !== lang && !(lang === 'ar' && l === 'ckb'));
  const home = HOME[lang];
  const appQuery = lang === 'en' ? '' : `?lang=${lang}`;
  const signup = `${APP}/signup${appQuery}`;
  const signin = `${APP}/${appQuery}`;
  const wa = `https://wa.me/${WHATSAPP_DIGITS}?text=${encodeURIComponent(L.whatsappText)}`;
  const brand = { en: logo('folio-horizontal-positive.svg', 'logo'), ckb: logo('folio-sorani-first-positive.svg', 'logo sorani'), ar: logo('folio-arabic-first-positive.svg', 'logo sorani') }[lang];
  const names: Record<Lang, string> = { ckb: 'کوردی', ar: 'عربي', en: 'English' };
  const langLinks = (['ckb', 'ar', 'en'] as Lang[])
    .map((l) => (l === lang ? `<span aria-current="page">${names[l]}</span>` : `<a href="${HOME[l]}" lang="${l}" hreflang="${l}">${names[l]}</a>`))
    .join('');
  const pictures = rowPictures(L);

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
<header class="bar">
<div class="top container">
<a class="home" href="${home}" aria-label="${esc(L.homeLabel)}">${brand}</a>
<nav class="main" aria-label="${esc(L.navLabel)}"><a href="#features">${esc(L.navFeatures)}</a><a href="#how">${esc(L.navHow)}</a><a href="#pricing">${esc(L.navPricing)}</a><a href="#faq">${esc(L.navFaq)}</a></nav>
<div class="actions">
<span class="langs">${langLinks}</span>
<a class="signin" href="${signin}">${esc(L.signIn)}</a>
<a class="btn solid" href="${signup}">${esc(L.startShort)}</a>
</div>
</div>
</header>

<main>
<section class="hero">
<div class="container hero-grid">
<div class="pitch">
<h1>${esc(L.h1)}</h1>
<p class="lead">${esc(L.lead)}</p>
<p class="lead-short">${esc(L.leadShort)}</p>
<div class="ctas">
<a class="btn big solid" href="${signup}">${esc(L.start)}</a>
<a class="btn big outline" href="#demo">${esc(L.demo)}</a>
</div>
<ul class="trust">${L.trust.map((t) => `<li>${CHECK}<span>${esc(t)}</span></li>`).join('')}</ul>
</div>
<div class="stage">
<div class="fold" aria-hidden="true"></div>
<div class="phone"><img src="/img/phone-home-${lang}.webp" width="320" height="657" alt="${esc(L.phoneAlt)}" fetchpriority="high"></div>
<figure class="float" aria-hidden="true">
<figcaption>${esc(L.oneTicket)}</figcaption>
<p class="big" dir="ltr">+$44.00</p>
<dl class="sum"><div><dt class="route" dir="ltr"><abbr title="Erbil">EBL</abbr> → <abbr title="Istanbul">IST</abbr></dt></div><div><dt>${esc(L.price)}</dt><dd>${ltr(usd(412))}</dd></div><div><dt>${esc(L.cost)}</dt><dd>${ltr(usd(368))}</dd></div></dl>
</figure>
</div>
</div>
</section>

<section class="services" aria-labelledby="services-h">
<div class="container strip">
<div class="strip-head">
<h2 id="services-h">${esc(L.servicesH)}</h2>
<p>${esc(L.eyebrow)}</p>
</div>
<ul>${L.services.map((s, i) => `<li>${icon(SERVICE_ICONS[i])}<span>${esc(s)}</span></li>`).join('')}</ul>
</div>
</section>

<section id="why" class="section">
<div class="container">
<div class="head split">
<h2 class="quote">${esc(L.whyH)}</h2>
<p class="sub">${esc(L.whyP)}</p>
</div>
<table class="versus">
<thead><tr><th scope="col">${esc(L.beforeT)}</th><th scope="col">${esc(L.afterT)}</th></tr></thead>
<tbody>
${L.before.map((t, i) => `<tr><td>${DASH}<span>${esc(t)}</span></td><td>${CHECK}<span>${esc(L.after[i])}</span></td></tr>`).join('\n')}
</tbody>
</table>
</div>
</section>

<section id="features" class="section tint">
<div class="container features">
<div class="pin">
<h2>${esc(L.featuresH)}</h2>
<a class="btn solid" href="${signup}">${esc(L.start)}</a>
</div>
<div class="rows">
${L.rows
  .map(
    ([kicker, h, p], i) => `<article class="row">
<figure class="pic">${pictures[i]}<figcaption class="cap">${esc(kicker)}</figcaption></figure>
<div class="row-copy"><h3>${esc(h)}</h3><p>${ranges(esc(p))}</p><a class="more" href="${signup}">${esc(L.start)}</a></div>
</article>`,
  )
  .join('\n')}
</div>
</div>
</section>

<section id="trade" class="section">
<div class="container">
<div class="head split">
<h2>${esc(L.tradeH)}</h2>
<p class="sub">${esc(L.tradeP)}</p>
</div>
<div class="grid">
${L.tiles.map(([h, p], i) => `<article class="tile">${icon(TILE_ICONS[i])}<h3>${esc(h)}</h3><p>${esc(p)}</p></article>`).join('\n')}
</div>
</div>
</section>

<section id="how" class="section ink">
<div class="container">
<h2>${esc(L.howH)}</h2>
<ol class="steps">
${L.steps.map(([h, p], i) => `<li><span class="num">${i + 1}</span><h3>${esc(h)}</h3><p>${esc(p)}</p></li>`).join('\n')}
</ol>
</div>
</section>

<section id="pricing" class="section">
<div class="container">
<div class="head split">
<h2>${esc(L.pricingH)}</h2>
<p class="sub">${esc(L.pricingP)}</p>
</div>
<div class="plans">
${plans}
</div>
<p class="fine">${esc(L.pricingNote)}</p>
<aside class="pays">
<p class="pays-figure" dir="ltr">+$44.00</p>
<div><h3>${esc(L.paysH)}</h3><p>${fill(L.paysP, { plan: L.plan.basic, price: `$${PRICES.basic}`, profit: '+' + usd(44), route: 'EBL → IST' })}</p></div>
</aside>
</div>
</section>

<section id="faq" class="section tint">
<div class="container faq-wrap">
<h2>${esc(L.faqH)}</h2>
<div class="faq">
${L.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${ranges(esc(a))}</p></details>`).join('\n')}
</div>
</div>
</section>

<section id="demo" class="dark">
<div class="container demo">
<div>
<p class="sign">${phrases(L.tagline)}</p>
<h2>${esc(L.demoH)}</h2>
<p>${esc(L.demoP)}</p>
</div>
<div class="ctas">
<a class="btn big light" href="${esc(wa)}">${esc(L.whatsapp)}</a>
<a class="btn big ghost" href="tel:+${WHATSAPP_DIGITS}">${ltr(WHATSAPP)}</a>
<a class="btn big ghost" href="${signup}">${esc(L.start)}</a>
</div>
</div>
</section>
</main>

<footer class="foot">
<div class="container">
<div class="foot-brand">
${logo('folio-horizontal-positive.svg', 'logo mast')}
<div class="foot-lines">
<span>${esc(L.footerLine)}</span>
${others.map((o) => `<span class="foot-tag" lang="${o}" dir="${o === 'en' ? 'ltr' : 'rtl'}">${esc(TEXT[o].tagline)}</span>`).join('\n')}
</div>
</div>
<div class="foot-end">
<nav class="links" aria-label="Folio"><a href="${signin}">${esc(L.signIn)}</a><a href="${APP}/terms" hreflang="en">${esc(L.terms)}</a><a href="${APP}/privacy" hreflang="en">${esc(L.privacy)}</a><a href="mailto:${EMAIL}">${ltr(EMAIL)}</a></nav>
<span class="copy">${ltr('© 2026')} ${{ en: 'Folio', ckb: 'فۆلیۆ', ar: 'فوليو' }[lang]}</span>
</div>
</div>
</footer>

<div class="stick" aria-hidden="true"><a class="btn solid" href="${signup}" tabindex="-1">${esc(L.startShort)}</a><a class="btn outline" href="${esc(wa)}" tabindex="-1">${esc(L.whatsappShort)}</a></div>
</body>
</html>
`;
}

/** The classic page's pictures beside its four feature rows (Kurdish and Arabic). */
function classicRowPictures(L: typeof TEXT.en): string[] {
  const profit = `<figure class="vis figure-card" aria-hidden="true">
<p class="label">${esc(L.oneTicket)}</p>
<p class="big" dir="ltr">+$44<small>.00</small></p>
<div class="figure-foot"><span class="route" dir="ltr">EBL → IST</span><span>${esc(L.price)} <b>${ltr(usd(412))}</b> · ${esc(L.cost)} <b>${ltr(usd(368))}</b></span></div>
</figure>`;

  const dinars = `<figure class="vis paper" aria-hidden="true">
<div class="paper-head"><div><strong>${esc(L.customerPaid)}</strong><span>${esc(L.customer)}</span></div><span class="chip paid">${esc(L.paid)}</span></div>
<dl class="lines">
<div><dt>${esc(L.bookingLine)} · <span class="route" dir="ltr">EBL → IST</span></dt><dd>${ltr(usd(150))}</dd></div>
<div><dt>${esc(L.paidInDinars)}</dt><dd>${ltr(iqd(219000))}</dd></div>
<div><dt>${esc(L.dollarRate)}</dt><dd>${ltr('1,460')}</dd></div>
<div class="total"><dt>${esc(L.leftToPay)}</dt><dd>${ltr(usd(0))}</dd></div>
</dl>
</figure>`;

  // What the demo agency's customers owe, by age; the four add up to the phone's $14,953.45.
  const ages = [6120, 4380, 2700, 1753.45];
  const most = Math.max(...ages);
  const owes = `<div class="vis stack" aria-hidden="true">
<figure class="paper">
<div class="paper-head"><div><strong>${esc(L.owe)}</strong></div><strong class="owed">${ltr(usd(14953.45))}</strong></div>
<ul class="ages">${ages.map((n, i) => `<li><span>${classicRanges(esc(L.ages[i]))}</span><span class="age-bar"><i class="a${i}" style="width:${Math.round((n / most) * 100)}%"></i></span><b>${ltr(usd(n))}</b></li>`).join('')}</ul>
</figure>
<figure class="bubble"><span class="bubble-label">${icon('reminder')}${esc(L.reminder)}</span><p>${fill(L.reminderText, { agency: 'Demo Travel', amount: usd(412), ref: 'B-1042' })}</p></figure>
</div>`;

  const invoice = `<figure class="vis paper invoice" aria-hidden="true">
<div class="fold small"></div>
<div class="inv-top"><span class="agency">Demo Travel &amp; Tourism</span><span class="inv-no">${esc(L.invoice)} ${ltr('B-1042')}</span></div>
<p class="bill">${esc(L.billTo)}</p>
<dl class="lines">
<div><dt>${esc(L.bookingLine)} · <span class="route" dir="ltr">EBL → IST</span></dt><dd>${ltr(usd(412))}</dd></div>
<div><dt>${esc(L.paidSoFar)}</dt><dd>${ltr(usd(262))}</dd></div>
<div class="total"><dt>${esc(L.leftToPay)}</dt><dd>${ltr(usd(150))}</dd></div>
</dl>
<p class="credit">${esc(L.madeWith)}</p>
</figure>`;

  return [profit, dinars, owes, invoice];
}

/** The classic home page, kept for Kurdish and Arabic while English has the new design. */
function classicHomePage(lang: Lang): string {
  const L = TEXT[lang];
  // The tagline in the other languages, in the footer (no Kurdish letters on the Arabic page).
  const others = (['en', 'ckb', 'ar'] as Lang[]).filter((l) => l !== lang && !(lang === 'ar' && l === 'ckb'));
  const home = HOME[lang];
  const appQuery = lang === 'en' ? '' : `?lang=${lang}`;
  const signup = `${APP}/signup${appQuery}`;
  const signin = `${APP}/${appQuery}`;
  const wa = `https://wa.me/${WHATSAPP_DIGITS}?text=${encodeURIComponent(L.whatsappText)}`;
  const brand = { en: logo('folio-horizontal-positive.svg', 'logo'), ckb: logo('folio-sorani-first-positive.svg', 'logo sorani'), ar: logo('folio-arabic-first-positive.svg', 'logo sorani') }[lang];
  const names: Record<Lang, string> = { ckb: 'کوردی', ar: 'عربي', en: 'English' };
  const langLinks = (['ckb', 'ar', 'en'] as Lang[])
    .map((l) => (l === lang ? `<span aria-current="page">${names[l]}</span>` : `<a href="${HOME[l]}" lang="${l}" hreflang="${l}">${names[l]}</a>`))
    .join('');
  const pictures = classicRowPictures(L);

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
${head(lang, L, home, 'classic.css', CLASSIC_CSS)}
</head>
<body>
<header class="bar">
<div class="top wrap">
<a class="home" href="${home}" aria-label="${esc(L.homeLabel)}">${brand}</a>
<nav class="main" aria-label="${esc(L.navLabel)}"><a href="#features">${esc(L.navFeatures)}</a><a href="#how">${esc(L.navHow)}</a><a href="#pricing">${esc(L.navPricing)}</a><a href="#faq">${esc(L.navFaq)}</a></nav>
<div class="actions">
<span class="langs">${langLinks}</span>
<a class="signin" href="${signin}">${esc(L.signIn)}</a>
<a class="btn solid" href="${signup}">${esc(L.startShort)}</a>
</div>
</div>
</header>

<main>
<section class="hero wrap">
<div class="panel">
<div class="fold" aria-hidden="true"></div>
<div class="pitch">
<p class="eyebrow">${esc(L.eyebrow)}</p>
<h1>${esc(L.h1)}</h1>
<p class="lead">${esc(L.lead)}</p>
<p class="lead-short">${esc(L.leadShort)}</p>
<div class="ctas">
<a class="btn big light" href="${signup}">${esc(L.start)}</a>
<a class="btn big ghost" href="#demo">${esc(L.demo)}</a>
</div>
<ul class="trust">${L.trust.map((t) => `<li>${CHECK}<span>${esc(t)}</span></li>`).join('')}</ul>
</div>
<div class="show">
<div class="phone"><img src="/img/phone-home-${lang}.webp" width="320" height="657" alt="${esc(L.phoneAlt)}" fetchpriority="high"></div>
<figure class="float" aria-hidden="true">
<p class="label">${esc(L.oneTicket)}</p>
<p class="big" dir="ltr">+$44.00</p>
<p class="small"><span class="route" dir="ltr">EBL → IST</span> · ${esc(L.price)} ${ltr(usd(412))} · ${esc(L.cost)} ${ltr(usd(368))}</p>
</figure>
</div>
</div>
</section>

<section class="services wrap" aria-labelledby="services-h">
<h2 id="services-h">${esc(L.servicesH)}</h2>
<ul>${L.services.map((s, i) => `<li>${icon(SERVICE_ICONS[i])}<span>${esc(s)}</span></li>`).join('')}</ul>
</section>

<section id="why" class="wrap section">
<h2>${esc(L.whyH)}</h2>
<p class="sub">${esc(L.whyP)}</p>
<div class="compare">
<article class="side before"><h3>${esc(L.beforeT)}</h3><ul>${L.before.map((t) => `<li>${DASH}<span>${esc(t)}</span></li>`).join('')}</ul></article>
<article class="side after"><h3>${esc(L.afterT)}</h3><ul>${L.after.map((t) => `<li>${CHECK}<span>${esc(t)}</span></li>`).join('')}</ul></article>
</div>
</section>

<section id="features" class="band">
<div class="wrap section">
<h2 class="center">${esc(L.featuresH)}</h2>
${L.rows
  .map(
    ([kicker, h, p], i) => `<article class="row">
<div class="row-copy"><p class="kicker">${esc(kicker)}</p><h3>${esc(h)}</h3><p>${classicRanges(esc(p))}</p><a class="more" href="${signup}">${esc(L.start)} <span aria-hidden="true">${lang === 'en' ? '→' : '←'}</span></a></div>
${pictures[i]}
</article>`,
  )
  .join('\n')}
</div>
</section>

<section id="trade" class="wrap section">
<h2>${esc(L.tradeH)}</h2>
<p class="sub">${esc(L.tradeP)}</p>
<div class="grid">
${L.tiles.map(([h, p], i) => `<article class="tile">${icon(TILE_ICONS[i])}<h3>${esc(h)}</h3><p>${esc(p)}</p></article>`).join('\n')}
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
<aside class="pays">
<p class="pays-figure" dir="ltr">+$44.00</p>
<div><h3>${esc(L.paysH)}</h3><p>${fill(L.paysP, { plan: L.plan.basic, price: `$${PRICES.basic}`, profit: '+' + usd(44), route: 'EBL → IST' })}</p></div>
</aside>
</section>

<section id="faq" class="band">
<div class="wrap section faq-wrap">
<h2>${esc(L.faqH)}</h2>
<div class="faq">
${L.faq.map(([q, a]) => `<details><summary>${esc(q)}</summary><p>${esc(a)}</p></details>`).join('\n')}
</div>
</div>
</section>

<section id="demo" class="dark">
<div class="wrap demo">
<div>
<p class="sign">${phrases(L.tagline)}</p>
<h2>${esc(L.demoH)}</h2>
<p>${esc(L.demoP)}</p>
</div>
<div class="ctas">
<a class="btn big light" href="${esc(wa)}">${esc(L.whatsapp)}</a>
<a class="btn big ghost" href="tel:+${WHATSAPP_DIGITS}">${ltr(WHATSAPP)}</a>
<a class="btn big ghost" href="${signup}">${esc(L.start)}</a>
</div>
</div>
</section>
</main>

<footer class="foot wrap">
<div class="foot-brand">
${logo('folio-horizontal-positive.svg', 'logo small')}
<span>${esc(L.footerLine)}</span>
${others.map((o) => `<span class="foot-tag" lang="${o}" dir="${o === 'en' ? 'ltr' : 'rtl'}">${esc(TEXT[o].tagline)}</span>`).join('\n')}
</div>
<div class="foot-end">
<nav class="links" aria-label="Folio"><a href="${signin}">${esc(L.signIn)}</a><a href="${APP}/terms" hreflang="en">${esc(L.terms)}</a><a href="${APP}/privacy" hreflang="en">${esc(L.privacy)}</a><a href="mailto:${EMAIL}">${ltr(EMAIL)}</a></nav>
<span class="copy">${ltr('© 2026')} ${{ en: 'Folio', ckb: 'فۆلیۆ', ar: 'فوليو' }[lang]}</span>
</div>
</footer>

<div class="stick" aria-hidden="true"><a class="btn solid" href="${signup}" tabindex="-1">${esc(L.startShort)}</a><a class="btn outline" href="${esc(wa)}" tabindex="-1">${esc(L.whatsappShort)}</a></div>
</body>
</html>
`;
}

const CLASSIC_CSS = `/* Written by scripts/site.ts: edit that, then npm run site. */
@font-face{font-family:Manrope;src:url(/fonts/manrope.woff2) format('woff2');font-weight:200 800;font-display:swap}
@font-face{font-family:'Noto Kufi Arabic';src:url(/fonts/noto-kufi-arabic.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{color-scheme:light;--bg:#F5F7F6;--ink:#0B2A27;--muted:#4E6461;--teal:#0C5E57;--teal-dark:#0A4A45;--mint:#DCEFE9;--line:#D5DEDB;--hair:#E6ECEA;--apricot:#F0956A;--apricot-700:#A6532C;--apricot-100:#FDECE3;--deep:#0B2A27;--ease:cubic-bezier(.2,.8,.2,1)}
*{box-sizing:border-box}
html{overflow-x:clip;scroll-behavior:smooth;scroll-padding-top:84px;-webkit-text-size-adjust:100%}
body{margin:0;overflow-x:clip;background:var(--bg);color:var(--ink);font:16px/1.55 Manrope,'Noto Kufi Arabic','Helvetica Neue',Arial,sans-serif;font-variant-numeric:tabular-nums lining-nums}
[lang=ckb],[lang=ar]{font-family:'Noto Kufi Arabic',Manrope,sans-serif}
[lang=en]{font-family:Manrope,'Noto Kufi Arabic',sans-serif}
[dir=rtl] body,body[dir=rtl]{line-height:1.8}
a{color:var(--teal)}a:hover{color:var(--teal-dark)}
a:focus-visible,summary:focus-visible{outline:3px solid var(--apricot);outline-offset:2px;border-radius:6px}
bdi{unicode-bidi:isolate}
[dir=ltr]{unicode-bidi:isolate}
.nb{white-space:nowrap}
.wrap{max-width:1200px;margin:0 auto;padding-inline:24px}
h1,h2,h3{margin:0}
[dir=rtl] h1,[dir=rtl] h2,[dir=rtl] h3{letter-spacing:0!important}
.route{font-weight:700;letter-spacing:.06em;font-family:Manrope,sans-serif;white-space:nowrap}

/* Header: stays in reach while the page scrolls. */
.bar{position:sticky;top:0;z-index:20;background:var(--bg);border-bottom:1px solid transparent}
@media (hover:hover) and (pointer:fine){@supports (animation-timeline:scroll()){.bar{animation:barline linear both;animation-timeline:scroll();animation-range:0 80px}}}
@media not ((hover:hover) and (pointer:fine)){.bar{border-bottom-color:var(--line)}}
@keyframes barline{to{border-bottom-color:var(--line)}}
.top{display:flex;flex-wrap:wrap;gap:12px 28px;align-items:center;padding-block:14px}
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

.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 20px;border-radius:999px;text-decoration:none;font-size:15px;font-weight:700;text-align:center;transition:background-color .16s var(--ease),transform .16s var(--ease)}
.btn:active{transform:translateY(1px)}
.btn.solid{background:var(--teal);color:#fff}.btn.solid:hover{background:var(--teal-dark);color:#fff}
.btn.outline{border:1.5px solid var(--teal);color:var(--teal)}.btn.outline:hover{background:var(--mint)}
.btn.big{min-height:52px;padding:0 28px;font-size:16px}
.btn.light{background:#fff;color:var(--teal);font-weight:800}.btn.light:hover{background:var(--mint);color:var(--teal-dark)}
.btn.ghost{border:1px solid var(--mint);color:#fff}.btn.ghost:hover{background:var(--teal-dark);color:#fff}

/* Hero: a teal page of the account book, ruled, with the one fold. */
.hero{padding-block:12px 40px}
.panel{--f:72px;position:relative;background:var(--teal);color:#fff;border-radius:0 0 28px 28px;clip-path:polygon(0 0,calc(100% - var(--f)) 0,100% var(--f),100% 100%,0 100%);padding:clamp(36px,5.5vw,72px) clamp(24px,5.5vw,72px) 0;display:grid;grid-template-columns:minmax(0,1.1fr) minmax(0,.9fr);gap:40px;align-items:end;overflow:hidden}
.fold{position:absolute;top:0;right:0;width:var(--f);height:var(--f);background:var(--apricot);clip-path:polygon(0 0,0 100%,100% 100%);transform-origin:top;animation:fold .24s var(--ease) .2s both}
@keyframes fold{from{transform:scaleY(0)}}
.fold.small{--f:24px;animation:none}
.pitch{display:flex;flex-direction:column;gap:20px;padding-bottom:clamp(36px,5.5vw,72px);align-self:center}
.eyebrow{margin:0;display:inline-flex;align-self:flex-start;align-items:center;gap:8px;background:var(--teal-dark);color:var(--mint);border-radius:999px;padding:6px 14px;font-size:14px;font-weight:700}
.hero h1{font-size:clamp(40px,5.4vw,68px);line-height:1.02;font-weight:800;letter-spacing:-.035em;text-wrap:balance}
[dir=rtl] .hero h1{font-size:clamp(32px,4vw,52px);line-height:1.45;text-wrap:balance}
.lead{margin:0;font-size:19px;line-height:1.6;max-width:560px;color:#fff}
.lead-short{display:none;margin:0;font-size:17px;line-height:1.55;color:#fff}
.ctas{display:flex;flex-wrap:wrap;gap:12px}
.trust{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:8px 20px;font-size:14px;font-weight:600;color:var(--mint)}
.trust li{display:flex;gap:6px;align-items:center}
.trust .tick{width:18px;height:18px;margin:0;color:var(--apricot)}
.show{position:relative;display:flex;justify-content:center;min-width:0}
.phone{width:min(320px,100%);background:var(--deep);border-radius:46px 46px 0 0;padding:12px 12px 0;box-shadow:0 -8px 40px rgba(11,42,39,.35)}
.phone img{display:block;width:100%;height:auto;border-radius:36px 36px 0 0;aspect-ratio:320/520;object-fit:cover;object-position:top}
.float{position:absolute;inset-inline-start:max(0px,calc(50% - 300px));bottom:56px;margin:0;background:#fff;color:var(--ink);border-radius:14px;padding:16px 20px;box-shadow:0 16px 40px rgba(11,42,39,.28);min-width:230px;animation:rise .5s var(--ease) .35s both}
.float .label{margin:0;font-size:13px;font-weight:700;color:var(--muted)}
.float .big{margin:2px 0 0;font-size:40px;line-height:1.1;font-weight:800;color:var(--teal);letter-spacing:-.02em;padding-bottom:6px;border-bottom:4px double var(--teal);text-align:left}
.float .small{margin:8px 0 0;font-size:13px;color:var(--muted);white-space:nowrap}
@keyframes rise{from{opacity:0;transform:translateY(8px)}}
@keyframes enter{from{opacity:0;transform:translateY(10px)}}
@keyframes lift{from{opacity:0;transform:translateY(40px)}}
.pitch>*{animation:enter .5s var(--ease) both}
.pitch>:nth-child(2){animation-delay:.06s}.pitch>:nth-child(3){animation-delay:.12s}.pitch>:nth-child(4){animation-delay:.18s}.pitch>:nth-child(5){animation-delay:.24s}
.phone{animation:lift .7s var(--ease) .1s both}
.services li{animation:enter .4s var(--ease) both}
.services li:nth-child(2){animation-delay:.04s}.services li:nth-child(3){animation-delay:.08s}.services li:nth-child(4){animation-delay:.12s}.services li:nth-child(5){animation-delay:.16s}.services li:nth-child(6){animation-delay:.2s}.services li:nth-child(7){animation-delay:.24s}.services li:nth-child(8){animation-delay:.28s}
.services li{transition:border-color .16s var(--ease),transform .16s var(--ease)}
.services li:hover{border-color:var(--teal);transform:translateY(-1px)}
.tile{transition:border-color .2s var(--ease),transform .2s var(--ease),box-shadow .2s var(--ease)}
.tile:hover{transform:translateY(-3px);box-shadow:0 10px 24px rgba(11,42,39,.08)}
.tile .ico{transition:background-color .2s var(--ease),color .2s var(--ease)}
.tile:hover .ico{background:var(--teal);color:#fff}
.more span{display:inline-block;transition:transform .16s var(--ease)}
.more:hover span{transform:translateX(3px)}
[dir=rtl] .more:hover span{transform:translateX(-3px)}
.vis{transition:transform .25s var(--ease)}
.row:hover .vis{transform:translateY(-3px)}
.plan .fold,.invoice .fold{transform-origin:top;transition:transform .24s var(--ease)}
.plan.featured:hover .fold,.row:hover .invoice .fold{transform:scaleY(.55)}
.age-bar i{transform-origin:left;animation:grow .9s var(--ease) .3s both}
[dir=rtl] .age-bar i{transform-origin:right}
@keyframes grow{from{transform:scaleX(0)}}
.faq details[open] p{animation:enter .25s var(--ease) both}

/* What agencies sell. */
.services{padding-block:16px 80px;display:flex;flex-direction:column;gap:18px;align-items:center;text-align:center}
.services h2{font-size:15px;font-weight:700;color:var(--muted);letter-spacing:.02em}
.services ul{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;justify-content:center;gap:8px}
.services li{display:flex;align-items:center;gap:8px;background:#fff;border:1px solid var(--line);border-radius:999px;padding:7px 14px 7px 10px;font-size:14px;font-weight:700}
[dir=rtl] .services li{padding:7px 10px 7px 14px}
.ico{width:24px;height:24px;flex:none;color:var(--teal)}

.section{padding-block:0 96px}
.section h2,.dark h2{font-size:clamp(30px,3.4vw,44px);line-height:1.12;font-weight:800;letter-spacing:-.025em;margin-bottom:10px;text-wrap:balance}
[dir=rtl] .section h2,[dir=rtl] .dark h2{line-height:1.5;font-size:clamp(26px,2.9vw,38px)}
.center{text-align:center}
.sub{margin:0 0 36px;font-size:18px;line-height:1.6;color:var(--muted);max-width:680px}

/* Daftar against Folio. */
.compare{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(380px,100%),1fr));gap:16px}
.side{border-radius:14px;padding:28px;display:flex;flex-direction:column;gap:16px}
.side h3{font-size:20px;font-weight:800}
.side ul{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.side li{display:flex;gap:10px;align-items:flex-start;font-size:16px;line-height:1.5}
.before{background:transparent;border:1px dashed var(--line);color:var(--muted)}
.before .tick{color:var(--muted)}
.after{background:#fff;border:2px solid var(--teal)}
.after h3{color:var(--teal)}
.tick{flex:none;width:20px;height:20px;margin-top:2px;color:var(--teal)}

/* Feature rows, each with its picture. */
.band{background:#fff;border-block:1px solid var(--line)}
.band .section{padding-block:96px}
#features h2{margin-bottom:64px}
#trade{padding-top:96px}
#why{padding-top:8px}
.row{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:clamp(32px,6vw,88px);align-items:center}
.row+.row{margin-top:88px}
.row:nth-of-type(even) .row-copy{order:2}
.row-copy{display:flex;flex-direction:column;align-items:flex-start}
.kicker{margin:0 0 12px;display:flex;align-items:center;gap:10px;font-size:14px;font-weight:800;color:var(--teal);text-transform:uppercase;letter-spacing:.08em}
[dir=rtl] .kicker{text-transform:none;letter-spacing:0;font-size:15px}
.row-copy h3{font-size:clamp(24px,2.4vw,32px);line-height:1.2;font-weight:800;letter-spacing:-.015em;margin-bottom:14px;text-wrap:balance}
[dir=rtl] .row-copy h3{font-size:clamp(22px,2vw,27px);font-weight:700;line-height:1.65}
[dir=rtl] .row-copy>p:not(.kicker){font-size:16px;line-height:1.9}
.row-copy>p:not(.kicker){margin:0 0 18px;font-size:17px;line-height:1.65;color:var(--muted);max-width:520px}
.more{font-weight:800;text-decoration:none;font-size:15px}
.more:hover{text-decoration:underline}
.vis{margin:0}
.paper{position:relative;background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:24px}
.paper-head{display:flex;justify-content:space-between;align-items:flex-start;gap:12px;margin-bottom:12px}
.paper-head div{display:flex;flex-direction:column}
.paper-head strong{font-size:18px;font-weight:800}
.paper-head span{font-size:14px;color:var(--muted)}
.chip{border-radius:999px;padding:3px 12px;font-size:13px;font-weight:700;white-space:nowrap}
.chip.paid{background:var(--mint);color:var(--teal)}
.lines{margin:0;display:flex;flex-direction:column}
.lines div{display:flex;justify-content:space-between;gap:12px;padding:11px 0;border-bottom:1px solid var(--line);font-size:15px}
.lines dt{color:var(--muted)}
.lines dd{margin:0;font-weight:700;white-space:nowrap}
.lines .total{border-bottom:4px double var(--teal);font-size:17px}
.lines .total dt{color:var(--ink);font-weight:800}
.lines .total dd{color:var(--teal);font-weight:800}

.figure-card{background:var(--bg);border:1px solid var(--line);border-radius:14px;padding:clamp(24px,3vw,40px)}
.figure-card .label{margin:0;font-size:18px;font-weight:700;color:var(--muted)}
.figure-card .big{margin:0;font-size:clamp(64px,8vw,112px);line-height:1.05;font-weight:800;color:var(--teal);letter-spacing:-.04em;padding-bottom:8px;border-bottom:5px double var(--teal);text-align:left}
.figure-card .big small{font-size:.42em;letter-spacing:0}
.figure-foot{display:flex;flex-wrap:wrap;justify-content:space-between;gap:6px 16px;margin-top:14px;font-size:15px;color:var(--muted)}
.figure-foot .route{color:var(--ink)}
.figure-foot b{color:var(--ink)}

.stack{display:flex;flex-direction:column;gap:14px}
.stack .paper{width:100%;margin:0}
.owed{color:var(--apricot-700);font-size:20px!important}
.ages{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:12px}
.ages li{display:grid;grid-template-columns:minmax(96px,auto) 1fr auto;align-items:center;gap:12px;font-size:14px}
.ages li span:first-child{color:var(--muted);white-space:nowrap}
.ages b{font-weight:700;min-width:84px;text-align:end}
.age-bar{height:12px;background:var(--hair);border-radius:999px;overflow:hidden;display:flex}
.age-bar i{display:block;height:100%;border-radius:999px}
.age-bar .a0{background:#B7DDD3}.age-bar .a1{background:#4FA593}.age-bar .a2{background:#0C5E57}.age-bar .a3{background:#0B2A27}
.bubble{margin:0;align-self:flex-end;max-width:88%;background:var(--mint);border-radius:18px 18px 4px 18px;padding:14px 18px}
[dir=rtl] .bubble{align-self:flex-start;border-radius:18px 18px 18px 4px}
.bubble-label{display:flex;align-items:center;gap:6px;font-size:13px;font-weight:800;color:var(--teal);margin-bottom:4px}
.bubble-label .ico{width:18px;height:18px}
.bubble p{margin:0;font-size:15px;line-height:1.6}

.invoice{background:#fff;box-shadow:0 1px 0 var(--line),0 12px 32px rgba(11,42,39,.10);clip-path:polygon(0 0,calc(100% - 24px) 0,100% 24px,100% 100%,0 100%);border-start-end-radius:0}
[dir=rtl] .invoice{border-start-end-radius:14px;border-top-right-radius:0}
.invoice .fold{--f:24px}
.inv-top{display:flex;justify-content:space-between;align-items:baseline;gap:12px;flex-wrap:wrap;padding-bottom:12px;border-bottom:2px solid var(--ink)}
.agency{font-family:Manrope,sans-serif;font-size:18px;font-weight:800}
.inv-no{font-size:14px;font-weight:700;color:var(--muted)}
.bill{margin:14px 0 4px;font-size:15px;font-weight:700}
.credit{margin:18px 0 0;font-size:12px;color:var(--muted);text-align:center}

/* The travel trade. */
.grid{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(260px,100%),1fr));gap:16px}
.tile{background:#fff;border:1px solid var(--line);border-radius:14px;padding:24px;display:flex;flex-direction:column;gap:10px;transition:border-color .16s var(--ease)}
.tile:hover{border-color:var(--teal)}
.tile .ico{width:40px;height:40px;padding:8px;background:var(--mint);border-radius:10px;margin-bottom:4px}
.tile h3{font-size:18px;line-height:1.35;font-weight:800}
.tile p,.steps p{margin:0;font-size:15px;line-height:1.6;color:var(--muted)}

.band h2{margin-bottom:32px}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(auto-fit,minmax(min(300px,100%),1fr));gap:32px;counter-reset:s}
.steps li{display:flex;flex-direction:column;gap:10px}
.num{width:48px;height:48px;border-radius:999px;background:var(--teal);color:#fff;display:flex;align-items:center;justify-content:center;font-size:19px;font-weight:800}
.steps h3{font-size:20px;line-height:1.4;font-weight:800}

#pricing{padding-top:96px}
.plans{display:grid;grid-template-columns:repeat(auto-fit,minmax(min(360px,100%),1fr));gap:16px;align-items:start}
.plan{position:relative;background:#fff;border:1px solid var(--line);border-radius:14px;padding:28px;display:flex;flex-direction:column;gap:12px}
.plan.featured{border:2px solid var(--teal);border-start-end-radius:0;clip-path:polygon(0 0,calc(100% - 24px) 0,100% 24px,100% 100%,0 100%)}
[dir=rtl] .plan.featured{border-start-end-radius:14px;border-top-right-radius:0}
.plan h3{font-size:14px;font-weight:700;letter-spacing:.08em;text-transform:uppercase;color:var(--muted)}
[dir=rtl] .plan h3{font-size:16px}
.plan.featured h3{color:var(--teal)}
.price{margin:0;font-size:48px;line-height:1.1;font-weight:800}
.price span{font-size:16px;font-weight:600;color:var(--muted)}
.year{margin:4px 0 0;font-size:14px;color:var(--muted)}
.for{margin:0;font-size:16px;color:var(--muted)}
.plan ul{list-style:none;margin:4px 0 8px;padding:0;display:flex;flex-direction:column;gap:8px}
.plan li{display:flex;gap:10px;align-items:flex-start;font-size:15px;line-height:1.5}
.plan .btn{align-self:stretch}
.fine{margin:16px 0 0;font-size:14px;color:var(--muted)}
.pays{margin-top:24px;display:flex;flex-wrap:wrap;align-items:center;gap:16px 32px;background:var(--mint);border-radius:14px;padding:24px 28px}
.pays-figure{margin:0;font-size:44px;line-height:1.1;font-weight:800;color:var(--teal);letter-spacing:-.02em;padding-bottom:4px;border-bottom:4px double var(--teal)}
.pays div{flex:1 1 360px}
.pays h3{font-size:20px;font-weight:800;margin-bottom:4px}
.pays p{margin:0;font-size:16px;line-height:1.6;color:var(--ink)}

/* Questions. */
.faq-wrap{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,2fr);gap:24px 64px;align-items:start}
.faq-wrap h2{margin:0}
.faq{display:flex;flex-direction:column;border-top:1px solid var(--line)}
.faq details{border-bottom:1px solid var(--line)}
.faq summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:16px;padding:20px 0;font-size:18px;font-weight:800;transition:color .16s var(--ease)}
.faq summary:hover{color:var(--teal)}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:'+';flex:none;width:32px;height:32px;border-radius:999px;background:var(--mint);color:var(--teal);display:flex;align-items:center;justify-content:center;font:800 20px/1 Manrope,sans-serif;transition:transform .16s var(--ease)}
.faq details[open] summary::after{transform:rotate(45deg)}
.faq p{margin:0 0 20px;font-size:16px;line-height:1.7;color:var(--muted);max-width:720px}

.dark{background:var(--deep);color:#fff}
.demo{padding-block:88px;display:flex;flex-wrap:wrap;gap:28px 48px;align-items:center;justify-content:space-between}
.demo>div:first-child{flex:1 1 460px}
.sign{margin:0 0 10px;font-size:16px;font-weight:700;color:var(--apricot)}
.demo p:not(.sign){margin:0;font-size:18px;line-height:1.6;color:var(--mint)}
.demo .ctas{flex:0 1 420px}
.demo .ctas .btn{flex:1 1 100%}

.foot{padding-block:40px;display:flex;flex-direction:column;gap:20px;font-size:14px;color:var(--muted)}
.foot-brand{display:flex;flex-wrap:wrap;align-items:center;gap:8px 24px;padding-bottom:20px;border-bottom:1px solid var(--line)}
.foot-brand .logo{margin-inline-end:4px}
.foot-tag{color:var(--muted);opacity:.85}
.foot-end{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:12px 24px}
.foot .links{display:flex;flex-wrap:wrap;gap:8px 20px}

.stick{display:none}

.missing{padding-block:64px;display:flex;flex-direction:column;gap:16px;align-items:flex-start}
.missing h1{font-size:40px;font-weight:800;margin-top:24px}
.missing p{margin:0;font-size:18px;color:var(--muted)}

/* Scroll: things settle into place as they come into view (a fade and a short rise,
   with translate so hover transforms still work). Only where the browser ties
   animations to scrolling and the reader has not asked for less motion;
   everywhere else the page is simply there. Computers only: phones' in-app
   browsers (Instagram, Facebook) claim support and then leave things hidden. */
@supports (animation-timeline:view()){
@media (prefers-reduced-motion:no-preference) and (hover:hover) and (pointer:fine){
@keyframes reveal{from{opacity:0;translate:0 28px}}
@keyframes reveal-side{from{opacity:0;translate:-36px 0}}
@keyframes reveal-side-rtl{from{opacity:0;translate:36px 0}}
@keyframes drift{to{translate:0 -36px}}
.section>h2,.section>.sub,.side,.row-copy,.tile,.steps li,.plan,.pays,.fine,.faq details,.demo>div,.services h2{animation:reveal linear both;animation-timeline:view();animation-range:entry 5% cover 28%}
.row .vis{animation:reveal-side linear both;animation-timeline:view();animation-range:entry 5% cover 32%}
.row:nth-of-type(odd) .vis{animation-name:reveal-side-rtl}
[dir=rtl] .row .vis{animation-name:reveal-side-rtl}
[dir=rtl] .row:nth-of-type(odd) .vis{animation-name:reveal-side}
.tile:nth-child(4n+2),.steps li:nth-child(2),.plan:nth-child(2),.side.after,.faq details:nth-child(even){animation-range:entry 12% cover 34%}
.tile:nth-child(4n+3),.steps li:nth-child(3){animation-range:entry 18% cover 40%}
.tile:nth-child(4n+4){animation-range:entry 24% cover 46%}
.age-bar i{animation:grow linear both;animation-timeline:view();animation-range:entry 20% cover 45%}
.show{animation:drift linear both;animation-timeline:scroll();animation-range:0 700px}
/* Stacked rows: rise straight up, so nothing waits beside the screen's edge. */
@media (max-width:960px){.row .vis,.row:nth-of-type(odd) .vis,[dir=rtl] .row .vis,[dir=rtl] .row:nth-of-type(odd) .vis{animation-name:reveal}}
}}
@media (prefers-reduced-motion:reduce){
*,*::before,*::after{animation-duration:.12s!important;animation-delay:0s!important;transition-duration:.12s!important}
html{scroll-behavior:auto}
}

@media (max-width:960px){
.panel{grid-template-columns:1fr;gap:8px}
.pitch{padding-bottom:16px}
.row{grid-template-columns:1fr}
.row:nth-of-type(even) .row-copy{order:0}
.faq-wrap{grid-template-columns:1fr}
nav.main{display:none}
}
@media (max-width:640px){
html{scroll-padding-top:72px}
.top{padding-block:10px;gap:10px 14px}
.top{flex-wrap:nowrap}
.logo{height:30px}.logo.sorani{height:30px}
.actions{gap:10px 14px;flex-wrap:nowrap;margin-inline-start:auto}
.langs [aria-current]{display:none}
.signin{white-space:nowrap}
.actions .btn{display:none}
.langs{gap:10px}
.panel{--f:44px;padding:calc(var(--f) + 8px) 20px 0;border-radius:0 0 20px 20px}
.hero{padding-inline:12px}
/* First screen: headline, one line of pitch, one button, and the product in view. */
.pitch{gap:14px;padding-bottom:20px}
.eyebrow,.lead,.float{display:none}
.lead-short{display:block}
.hero h1{font-size:38px}
[dir=rtl] .hero h1{font-size:30px}
.ctas .btn{flex:1 1 100%}
.hero .btn.ghost{min-height:0;padding:4px 0;border:0;font-size:15px;text-decoration:underline;text-underline-offset:3px}
.hero .btn.ghost:hover{background:none}
.trust{font-size:13px;gap:4px 14px}
[dir=rtl] .trust{font-size:12px;line-height:1.7}
[dir=rtl] .lead-short{font-size:15px;line-height:1.75}
.phone{width:min(250px,72%);padding:9px 9px 0;border-radius:36px 36px 0 0}
.phone img{border-radius:28px 28px 0 0;aspect-ratio:320/400}
/* Shorter page: no repeated links, compact rows, one alignment. */
.services{padding-bottom:48px;align-items:flex-start;text-align:start}
.services ul{justify-content:flex-start}
.services li{font-size:14px;padding:6px 12px 6px 10px}
.center{text-align:start}
#features h2{margin-bottom:40px}
.more{display:none}
.row-copy>p:not(.kicker){margin-bottom:0}
.row{gap:24px}
.figure-card .big{font-size:64px}
.tile{display:grid;grid-template-columns:40px minmax(0,1fr);column-gap:14px;row-gap:4px;padding:16px;align-items:start}
.tile .ico{grid-row:1/3;margin:0}
.tile h3{font-size:16px;align-self:center}
.tile p{font-size:14px;line-height:1.55}
.grid{gap:10px}
.steps{gap:24px}
.steps li{display:grid;grid-template-columns:40px minmax(0,1fr);column-gap:14px;row-gap:4px}
.steps .num{width:40px;height:40px;font-size:17px;grid-row:1/3}
.steps h3{font-size:17px;align-self:center}
.demo{padding-block:56px}
.demo .ctas .btn:nth-child(3){display:none}
.faq summary{font-size:16px;padding:16px 0}
.sub{font-size:16px;margin-bottom:24px}
.compare{gap:12px}
.side{gap:12px}
.side h3{font-size:18px}
.side ul{gap:8px}
.side li{font-size:15px}
.plan{gap:10px}
.plan li{font-size:14px}
.plan ul{gap:6px}
.price{font-size:40px}
.pays{padding:20px;gap:8px}
.pays-figure{display:none}
.pays h3{font-size:18px}
.pays p{font-size:15px}
.section{padding-bottom:64px}
.band .section{padding-block:64px}
#pricing,#trade{padding-top:64px}
.row+.row{margin-top:56px}
.paper,.side,.plan{padding:20px}
.ages li{grid-template-columns:1fr auto;gap:4px 12px}
.ages .age-bar{grid-column:1/-1;grid-row:2}
.foot{padding-bottom:96px}
.stick{display:flex;position:fixed;inset-inline:0;bottom:0;z-index:30;gap:10px;padding:10px 12px calc(10px + env(safe-area-inset-bottom));background:#fff;border-top:1px solid var(--line)}
.stick .btn{flex:1;white-space:nowrap;padding:0 12px;font-size:14px}
.stick .btn.solid{flex:1.6}
.js-stick .stick{translate:0 110%;transition:translate .25s var(--ease)}
.js-stick .stick.show{translate:0 0}
}
`;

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
<link rel="stylesheet" href="/site.css?v=${version(CSS)}">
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

const CSS = `/* Hallmark · shape: Marquee Hero, swapped to a Stage hero (draw 45606c) · genre: modern-minimal · theme: brand · redesign: full
 * paper: oklch(97.4% 0.002 165) · accent: oklch(43.5% 0.073 186) · display: Manrope · body: Manrope, Noto Kufi Arabic · hero: Stage · nav: edge-aligned · footer: mast · signature: the profit on one ticket, +$44.00, under the brand's double rule beside the real app
 * axes: light/geometric-sans/cool · posture: committed · contrast: pass · fold: pass · v2.0.0 */
/* Hallmark · pre-emit critique: P4 H4 E4 S5 R4 V4 · weakest: P, the argument is the old one (profit before the customer leaves); kept it and made the daftar against Folio a line-by-line table so a reader can disagree with each row */
/* Hallmark · waive 44c · the phone stands centred on its own teal page, and that page meets the text one gap away · the stage is the visual, the phone sits on it */
/* Hallmark · waive 78 · the services strip heads a ruled band of eight names, set at the item size on purpose · the strip is a list, not a section */
/* Hallmark · waive 77 · the services strip is one band of one line and its list, once a page · one book for everything you sell, set as one line under the hero */
/* Hallmark · dismissed 59 · ten sections because the services strip is a thin ruled band under the hero, not a section of its own */
/* Hallmark · dismissed 23 · the profit figure in Folio Teal over the double rule is the brand kit's own device, and the stage is the declared committed posture */
/* Hallmark · dismissed F4 · .btn.light is the same primary turned for the deep band; each screen has one filled primary */
/* Hallmark · dropped the h3 on "With a daftar or Excel" and "With Folio" · both now head the table's columns as th */
/* Hallmark · dismissed 58 · the words are the owner's in three languages and a redesign keeps them; the hero lead is replaced on phones by its short version */
/* Written by scripts/site.ts: edit that, then npm run site. */
@font-face{font-family:Manrope;src:url(/fonts/manrope.woff2) format('woff2');font-weight:200 800;font-display:swap}
@font-face{font-family:'Noto Kufi Arabic';src:url(/fonts/noto-kufi-arabic.woff2) format('woff2');font-weight:100 900;font-display:swap}
:root{
color-scheme:light;
--space-3xs:2px;--space-2xs:4px;--space-xs:8px;--space-sm:12px;--space-md:16px;--space-lg:24px;--space-xl:40px;--space-2xl:64px;--space-3xl:96px;--space-4xl:144px;
--text-xs:.8125rem;--text-sm:.875rem;--text-md:1rem;--text-lg:1.125rem;--text-xl:1.5625rem;
--text-display-s:clamp(2.25rem,4vw + .5rem,3.75rem);--text-display:clamp(2.75rem,4.6vw + 1rem,5.5rem);
--text-section:clamp(2rem,2.5vw + 1rem,3.5rem);--text-title:clamp(1.25rem,.75vw + .875rem,1.625rem);--text-lead:clamp(1.125rem,.35vw + 1rem,1.375rem);
--ease-out:cubic-bezier(.16,1,.3,1);--ease-in:cubic-bezier(.7,0,.84,0);--ease-in-out:cubic-bezier(.65,0,.35,1);
--dur-micro:120ms;--dur-short:220ms;--dur-long:420ms;
--container:1440px;--gutter:64px;--gap-columns:32px;--section-gap-s:120px;--section-gap:144px;--section-gap-l:176px;--bar-h:72px;
--z-raised:10;--z-sticky:200;--z-sticky-nav:300;
/* The brand kit: Cloud paper, Deep ink, Folio Teal, Mint, and Apricot for the one fold. */
--color-paper:oklch(97.4% .002 165);--color-paper-2:oklch(93.8% .007 174);--color-paper-3:oklch(93.6% .022 175);--color-card:oklch(99.6% .002 175);
--color-ink:oklch(26.1% .037 186);--color-ink-2:oklch(37% .061 187);--color-muted:oklch(48.4% .027 186);--color-rule:oklch(89.3% .011 174);
--color-accent:oklch(43.5% .073 186);--color-accent-ink:oklch(99.6% .002 175);--color-focus:oklch(50% .09 186);
--color-fold:oklch(75.5% .124 46);--color-fold-ink:oklch(53.7% .121 44);
--color-on-dark:oklch(99.6% .002 175);--color-on-dark-2:oklch(93.6% .022 175);--color-dark-rule:oklch(40% .04 186);
--color-age-0:oklch(86.7% .042 178);--color-age-1:oklch(66.3% .088 178);--color-age-2:var(--color-accent);--color-age-3:var(--color-ink);
--shadow-card:0 1px 2px oklch(26% .037 186 / .06);--shadow-float:0 18px 40px oklch(26% .037 186 / .22);
--font-display:Manrope,'Noto Kufi Arabic',ui-sans-serif,system-ui,sans-serif;--font-body:Manrope,'Noto Kufi Arabic',ui-sans-serif,system-ui,sans-serif;--font-kufi:'Noto Kufi Arabic',Manrope,ui-sans-serif,system-ui,sans-serif;
--radius-card:16px;--radius-inner:8px;--radius-pill:999px;
--tracking-display:-.035em}
*,*::before,*::after{box-sizing:border-box}
html,body{overflow-x:clip}
html{scroll-behavior:smooth;scroll-padding-top:calc(var(--bar-h) + var(--space-lg));-webkit-text-size-adjust:100%;scrollbar-color:var(--color-muted) var(--color-paper)}
body{margin:0;background:var(--color-paper);color:var(--color-ink);font-family:var(--font-body);font-size:var(--text-md);line-height:1.55;font-variant-numeric:tabular-nums lining-nums;-webkit-font-smoothing:antialiased;caret-color:var(--color-accent)}
[lang=ckb],[lang=ar]{font-family:var(--font-kufi)}
[lang=en]{font-family:var(--font-body)}
[dir=rtl] body,body[dir=rtl]{line-height:1.8}
::selection{background:var(--color-paper-3);color:var(--color-ink)}
a{color:var(--color-accent);text-decoration-thickness:1px;text-underline-offset:.16em;transition:color var(--dur-micro) var(--ease-out)}
a:hover{color:var(--color-ink-2)}
:focus-visible{outline:2px solid var(--color-focus);outline-offset:3px;border-radius:6px}
.dark :focus-visible,.ink :focus-visible{outline-color:var(--color-fold)}
bdi{unicode-bidi:isolate}
[dir=ltr]{unicode-bidi:isolate}
.nb{white-space:nowrap}
h1,h2,h3{margin:0;font-family:inherit;font-weight:800;font-synthesis:none;letter-spacing:var(--tracking-display);line-height:1.05;overflow-wrap:break-word;min-width:0;text-wrap:balance}
h2{font-size:var(--text-section);max-width:22ch}
h3{font-size:var(--text-title);line-height:1.2;letter-spacing:-.015em;max-width:40ch}
[dir=rtl] h1,[dir=rtl] h2,[dir=rtl] h3{letter-spacing:0;font-weight:700}
[dir=rtl] h2{line-height:1.45;font-size:clamp(1.75rem,2vw + 1rem,2.75rem)}
[dir=rtl] h3{line-height:1.6}
p{margin:0;text-wrap:pretty}
img{max-width:100%;height:auto;display:block}
svg{display:block}
.container{width:100%;max-width:var(--container);margin-inline:auto;padding-inline:var(--gutter)}
.route{font-weight:700;font-family:var(--font-body);white-space:nowrap}
.ico{width:24px;height:24px;flex:none;color:var(--color-accent)}
.tick{flex:none;width:20px;height:20px;margin-top:var(--space-2xs);color:var(--color-accent)}

/* Buttons: one filled primary, outlined secondaries; every state. */
.btn{display:inline-flex;align-items:center;justify-content:center;min-height:44px;padding:0 var(--space-lg);border-radius:var(--radius-pill);border:1.5px solid transparent;text-decoration:none;font-size:15px;font-weight:700;text-align:center;white-space:nowrap;transition:background-color var(--dur-micro) var(--ease-out),color var(--dur-micro) var(--ease-out),border-color var(--dur-micro) var(--ease-out),transform var(--dur-micro) var(--ease-out)}
.btn:active{transform:translateY(1px)}
.btn.solid{background:var(--color-accent);color:var(--color-accent-ink)}
.btn.solid:hover{background:var(--color-ink-2);color:var(--color-accent-ink)}
.btn.outline{border-color:var(--color-accent);color:var(--color-accent)}
.btn.outline:hover{background:var(--color-paper-3);color:var(--color-ink-2)}
.btn.big{min-height:52px;padding:0 28px;font-size:16px}
.btn.light{background:var(--color-on-dark);color:var(--color-accent);font-weight:800}
.btn.light:hover{background:var(--color-paper-3);color:var(--color-ink-2)}
.btn.ghost{border-color:var(--color-dark-rule);color:var(--color-on-dark)}
.btn.ghost:hover{border-color:var(--color-on-dark-2);color:var(--color-on-dark)}

/* The bar: a wordmark at one edge, the actions at the other. */
.bar{position:sticky;top:0;z-index:var(--z-sticky-nav);background:var(--color-paper);border-bottom:1px solid var(--color-rule)}
.top{display:flex;gap:var(--space-sm) var(--space-xl);align-items:center;min-height:var(--bar-h)}
.home{display:block;line-height:0;border-radius:6px}
.logo{height:34px;width:auto;display:block}
.logo.sorani{height:40px}
nav.main{display:flex;gap:var(--space-2xs) var(--space-lg);font-size:15px;font-weight:700;white-space:nowrap}
nav.main a{color:var(--color-ink);text-decoration:none}
nav.main a:hover{color:var(--color-accent)}
.actions{margin-inline-start:auto;display:flex;gap:var(--space-sm) var(--space-lg);align-items:center}
.langs{display:flex;gap:var(--space-sm);font-size:14px;font-weight:700}
.langs a{text-decoration:none}
.langs [aria-current]{color:var(--color-muted)}
.signin{font-size:15px;font-weight:700;text-decoration:none;white-space:nowrap}
abbr[title]{text-decoration:none;cursor:help}

/* Hero: the headline set big on the paper; the real app on a teal page with the fold. */
.hero{padding-block:var(--space-2xl) var(--space-3xl)}
.hero-grid{display:grid;grid-template-columns:minmax(0,1fr) minmax(0,1fr);gap:var(--space-2xl);align-items:center;min-height:min(calc(100svh - var(--bar-h) - var(--space-2xl) - var(--space-3xl)),760px)}
.pitch{display:flex;flex-direction:column;gap:var(--space-lg)}
.hero h1{font-size:var(--text-display);line-height:1;max-width:13ch}
[dir=rtl] .hero h1{font-size:clamp(2.25rem,3vw + 1rem,4rem);line-height:1.4;max-width:16ch}
.lead{font-size:var(--text-lead);line-height:1.5;max-width:46ch;color:var(--color-ink-2)}
.lead-short{display:none;font-size:17px;line-height:1.55;color:var(--color-ink-2)}
.ctas{display:flex;flex-wrap:wrap;gap:var(--space-sm);margin-top:var(--space-xs)}
.trust{list-style:none;margin:0;padding:0;display:flex;flex-wrap:wrap;gap:var(--space-xs) var(--space-md);font-size:14px;font-weight:700;color:var(--color-muted)}
.trust li{display:flex;gap:var(--space-xs);align-items:center}
.trust .tick{width:18px;height:18px;margin:0}
.stage{--f:64px;position:relative;height:min(600px,70svh);min-height:520px;background:var(--color-accent);border-radius:var(--radius-card);border-start-end-radius:0;clip-path:polygon(0 0,calc(100% - var(--f)) 0,100% var(--f),100% 100%,0 100%);display:flex;justify-content:center;align-items:flex-end;overflow:hidden}
[dir=rtl] .stage{clip-path:polygon(var(--f) 0,100% 0,100% 100%,0 100%,0 var(--f));border-start-end-radius:var(--radius-card);border-start-start-radius:0}
.fold{position:absolute;top:0;inset-inline-end:0;width:var(--f);height:var(--f);background:var(--color-fold);clip-path:polygon(0 0,0 100%,100% 100%)}
[dir=rtl] .stage>.fold{clip-path:polygon(100% 0,0 100%,100% 100%)}
.phone{width:min(330px,78%);background:var(--color-ink);border-radius:46px 46px 0 0;padding:var(--space-sm) var(--space-sm) 0}
.phone img{width:100%;border-radius:36px 36px 0 0;aspect-ratio:320/560;object-fit:cover;object-position:top}
.float{position:absolute;inset-inline-start:var(--space-lg);bottom:var(--space-xl);margin:0;background:var(--color-card);color:var(--color-ink);border-radius:var(--radius-card);padding:var(--space-md) var(--space-lg);box-shadow:var(--shadow-float);min-width:240px}
.float figcaption{font-size:13px;font-weight:700;color:var(--color-muted)}
.float .big{margin-top:var(--space-3xs);font-size:44px;line-height:1.1;font-weight:800;color:var(--color-accent);letter-spacing:-.02em;padding-bottom:var(--space-xs);border-bottom:4px double var(--color-accent);text-align:left}
.sum{margin:var(--space-xs) 0 0;display:flex;flex-wrap:wrap;gap:var(--space-2xs) var(--space-md);font-size:13px;color:var(--color-muted)}
.sum div{display:flex;gap:var(--space-2xs)}
.sum dt.route{color:var(--color-ink)}
.sum dd{margin:0;font-weight:700;color:var(--color-ink)}

/* What agencies sell: a ruled strip under the hero. */
.services{border-block:2px solid var(--color-ink)}
.strip{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:var(--space-lg) var(--gap-columns);align-items:center;padding-block:var(--space-xl)}
.strip-head{display:flex;flex-direction:column;gap:var(--space-2xs)}
.strip-head h2{font-size:var(--text-title);line-height:1.25;letter-spacing:-.015em}
.strip-head p{font-size:15px;color:var(--color-muted)}
.services ul{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(4,minmax(0,1fr));gap:var(--space-md) var(--space-lg)}
.services li{display:flex;align-items:center;gap:var(--space-xs);font-size:16px;font-weight:700}

/* Sections. */
.section{padding-block:var(--section-gap)}
.section.tint{background:var(--color-paper-2)}
.head{display:flex;flex-direction:column;gap:var(--space-md);margin-bottom:var(--space-2xl)}
.head.split{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:var(--space-lg) var(--gap-columns);align-items:end}
.sub{font-size:var(--text-lg);line-height:1.6;color:var(--color-muted);max-width:52ch}
.quote{font-size:var(--text-display-s);max-width:16ch}

/* Daftar against Folio, line by line. */
.versus{width:100%;border-collapse:collapse;table-layout:fixed;font-size:var(--text-lg)}
.versus th{text-align:start;font-size:15px;font-weight:700;color:var(--color-muted);padding:0 0 var(--space-md);border-bottom:2px solid var(--color-ink)}
.versus th+th{color:var(--color-accent)}
.versus td{vertical-align:top;padding:var(--space-lg) var(--space-xl) var(--space-lg) 0;border-bottom:1px solid var(--color-rule);line-height:1.5}
[dir=rtl] .versus td{padding:var(--space-lg) 0 var(--space-lg) var(--space-xl)}
.versus td{display:table-cell}
.versus td>*{vertical-align:top}
.versus td .tick{display:inline-block;margin-inline-end:var(--space-sm);vertical-align:-4px}
.versus td:first-child{color:var(--color-muted)}
.versus td:first-child .tick{color:var(--color-muted)}
.versus td:last-child{font-weight:700}

/* Feature rows: the head stays in view while the four pictures pass. */
.features{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:var(--gap-columns)}
.pin{position:sticky;top:calc(var(--bar-h) + var(--space-2xl));align-self:start;display:flex;flex-direction:column;align-items:flex-start;gap:var(--space-xl)}
.pin h2{max-width:12ch}
.rows{display:flex;flex-direction:column}
.row{display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:var(--space-2xl);align-items:center;padding-block:var(--space-2xl);border-top:1px solid var(--color-rule)}
.row:first-child{padding-top:0;border-top:0}
.row:last-child{padding-bottom:0}
.pic{margin:0;display:flex;flex-direction:column;gap:var(--space-sm);min-width:0}
.pic>.vis{width:100%}
.cap{font-size:14px;font-weight:700;color:var(--color-accent)}
.row-copy{display:flex;flex-direction:column;align-items:flex-start;gap:var(--space-md)}
.row-copy p{font-size:17px;line-height:1.65;color:var(--color-muted)}
[dir=rtl] .row-copy p{font-size:16px;line-height:1.9}
.more{font-weight:700;font-size:15px}
.vis{margin:0}
.paper{position:relative;background:var(--color-card);border:1px solid var(--color-rule);border-radius:var(--radius-card);padding:var(--space-lg)}
.paper-head{display:flex;justify-content:space-between;align-items:flex-start;gap:var(--space-sm);margin-bottom:var(--space-sm)}
.paper-head div{display:flex;flex-direction:column}
.paper-head strong{font-size:18px;font-weight:800}
.paper-head span{font-size:14px;color:var(--color-muted)}
.chip{border-radius:var(--radius-pill);padding:var(--space-2xs) var(--space-sm);font-size:13px;font-weight:700;white-space:nowrap}
.chip.paid{background:var(--color-paper-3);color:var(--color-accent)}
.lines{margin:0;display:flex;flex-direction:column}
.lines div{display:flex;justify-content:space-between;gap:var(--space-sm);padding:var(--space-sm) 0;border-bottom:1px solid var(--color-rule);font-size:15px}
.lines dt{color:var(--color-muted)}
.lines dd{margin:0;font-weight:700;white-space:nowrap}
.lines .total{border-bottom:4px double var(--color-accent);font-size:17px}
.lines .total dt{color:var(--color-ink);font-weight:800}
.lines .total dd{color:var(--color-accent);font-weight:800}
.figure-card{background:var(--color-card);border:1px solid var(--color-rule);border-radius:var(--radius-card);padding:var(--space-xl)}
.figure-card .label{font-size:18px;font-weight:700;color:var(--color-muted)}
.figure-card .big{font-size:clamp(4rem,7vw,7rem);line-height:1.05;font-weight:800;color:var(--color-accent);letter-spacing:-.04em;padding-bottom:var(--space-xs);border-bottom:5px double var(--color-accent);text-align:left}
.figure-card .big small{font-size:.42em;letter-spacing:0}
.figure-card .sum{margin-top:var(--space-md);font-size:15px;justify-content:space-between}
.stack{display:flex;flex-direction:column;gap:var(--space-md)}
.owed{color:var(--color-fold-ink);font-size:20px!important}
.ages{list-style:none;margin:0;padding:0;display:flex;flex-direction:column;gap:var(--space-sm)}
.ages li{display:grid;grid-template-columns:minmax(96px,auto) minmax(0,1fr) auto;align-items:center;gap:var(--space-sm);font-size:14px}
.ages li span:first-child{color:var(--color-muted);white-space:nowrap}
.ages b{font-weight:700;min-width:84px;text-align:end}
.age-bar{height:12px;background:var(--color-paper-2);border-radius:var(--radius-pill);overflow:hidden;display:flex}
.age-bar i{display:block;height:100%;border-radius:var(--radius-pill)}
.age-bar .a0{background:var(--color-age-0)}.age-bar .a1{background:var(--color-age-1)}.age-bar .a2{background:var(--color-age-2)}.age-bar .a3{background:var(--color-age-3)}
.bubble{margin:0;align-self:flex-end;max-width:88%;background:var(--color-paper-3);border-radius:18px 18px 4px 18px;padding:var(--space-sm) var(--space-md)}
[dir=rtl] .bubble{align-self:flex-start;border-radius:18px 18px 18px 4px}
.bubble-label{display:flex;align-items:center;gap:var(--space-2xs);font-size:13px;font-weight:800;color:var(--color-accent);margin-bottom:var(--space-2xs)}
.bubble-label .ico{width:18px;height:18px}
.bubble p{font-size:15px;line-height:1.6}
.invoice{box-shadow:var(--shadow-card);clip-path:polygon(0 0,calc(100% - 24px) 0,100% 24px,100% 100%,0 100%);border-start-end-radius:0}
[dir=rtl] .invoice{border-start-end-radius:var(--radius-card);border-top-right-radius:0}
.fold.small{--f:24px;width:24px;height:24px}
.inv-top{display:flex;justify-content:space-between;align-items:baseline;gap:var(--space-sm);flex-wrap:wrap;padding-bottom:var(--space-sm);border-bottom:2px solid var(--color-ink)}
.agency{font-family:var(--font-body);font-size:18px;font-weight:800}
.inv-no{font-size:14px;font-weight:700;color:var(--color-muted)}
.bill{margin:var(--space-md) 0 var(--space-2xs);font-size:15px;font-weight:700}
.credit{margin-top:var(--space-md);font-size:12px;color:var(--color-muted);text-align:center}

/* The travel trade: an index of eight jobs, two columns of hairline rows. */
.grid{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));column-gap:var(--space-2xl);border-bottom:1px solid var(--color-rule)}
.tile{display:grid;grid-template-columns:24px minmax(0,1fr);column-gap:var(--space-md);row-gap:var(--space-xs);padding-block:var(--space-lg);border-top:1px solid var(--color-rule)}
.tile .ico{margin-top:var(--space-3xs)}
.tile h3{font-size:19px;line-height:1.35;letter-spacing:-.01em}
.tile p{grid-column:2;font-size:15px;line-height:1.6;color:var(--color-muted);max-width:52ch}

/* Three steps, on the ink. */
.ink{background:var(--color-ink);color:var(--color-on-dark)}
.ink h2{margin-bottom:var(--space-2xl)}
.steps{list-style:none;margin:0;padding:0;display:grid;grid-template-columns:repeat(3,minmax(0,1fr));gap:var(--gap-columns)}
.steps li{display:flex;flex-direction:column;gap:var(--space-sm);padding-top:var(--space-lg);border-top:1px solid var(--color-dark-rule)}
.num{font-size:var(--text-display-s);line-height:1;font-weight:800;color:var(--color-fold);letter-spacing:-.03em}
.steps h3{color:var(--color-on-dark)}
.steps p{font-size:16px;line-height:1.6;color:var(--color-on-dark-2);max-width:48ch}

/* Pricing. */
.plans{display:grid;grid-template-columns:repeat(2,minmax(0,1fr));gap:var(--gap-columns);align-items:stretch}
.plan{position:relative;background:var(--color-card);border:1px solid var(--color-rule);border-radius:var(--radius-card);padding:var(--space-xl);display:flex;flex-direction:column;gap:var(--space-sm)}
.plan.featured{border:2px solid var(--color-accent);border-start-end-radius:0;clip-path:polygon(0 0,calc(100% - 24px) 0,100% 24px,100% 100%,0 100%)}
[dir=rtl] .plan.featured{border-start-end-radius:var(--radius-card);border-top-right-radius:0}
.plan h3{font-size:var(--text-title)}
.plan.featured h3{color:var(--color-accent)}
.price{font-size:var(--text-display-s);line-height:1.05;font-weight:800;letter-spacing:-.03em}
.price span{font-size:16px;font-weight:400;color:var(--color-muted);letter-spacing:0}
.year,.for{font-size:15px;color:var(--color-muted)}
.plan ul{list-style:none;margin:var(--space-xs) 0 var(--space-lg);padding:var(--space-md) 0 0;border-top:1px solid var(--color-rule);display:flex;flex-direction:column;gap:var(--space-xs);flex:1}
.plan li{display:flex;gap:var(--space-sm);align-items:flex-start;font-size:15px;line-height:1.5}
.plan .btn{align-self:stretch}
.fine{margin-top:var(--space-md);font-size:14px;color:var(--color-muted)}
.pays{margin-top:var(--space-3xl);display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:var(--space-lg) var(--gap-columns);align-items:end}
.pays .pays-figure{font-size:clamp(4.5rem,9vw,9rem);line-height:.95;font-weight:800;color:var(--color-accent);letter-spacing:-.045em;padding-bottom:var(--space-sm);border-bottom:6px double var(--color-accent);text-align:left}
.pays div{display:flex;flex-direction:column;gap:var(--space-xs);padding-bottom:var(--space-sm)}
.pays p{font-size:17px;line-height:1.6;color:var(--color-ink-2)}

/* Questions. */
.faq-wrap{display:grid;grid-template-columns:minmax(0,4fr) minmax(0,8fr);gap:var(--space-lg) var(--gap-columns);align-items:start}
.faq-wrap h2{max-width:10ch}
[dir=rtl] .faq-wrap h2{max-width:none}
.faq{display:flex;flex-direction:column;border-top:2px solid var(--color-ink)}
.faq details{border-bottom:1px solid var(--color-rule)}
.faq summary{list-style:none;cursor:pointer;display:flex;justify-content:space-between;align-items:center;gap:var(--space-md);padding:var(--space-lg) 0;font-size:19px;font-weight:700;border-radius:6px;transition:color var(--dur-micro) var(--ease-out)}
.faq summary:hover{color:var(--color-accent)}
.faq summary::-webkit-details-marker{display:none}
.faq summary::after{content:'+';flex:none;width:32px;height:32px;border-radius:var(--radius-pill);border:1.5px solid var(--color-accent);color:var(--color-accent);display:flex;align-items:center;justify-content:center;font-weight:700;font-size:20px;line-height:1;transition:transform var(--dur-short) var(--ease-in-out)}
.faq details[open] summary::after{transform:rotate(45deg)}
.faq p{margin:0 0 var(--space-lg);font-size:17px;line-height:1.7;color:var(--color-muted);max-width:62ch}

/* The close: the demo, on the deep. */
.dark{background:var(--color-ink);color:var(--color-on-dark)}
.demo{padding-block:var(--section-gap-s);display:grid;grid-template-columns:minmax(0,7fr) minmax(0,5fr);gap:var(--space-xl) var(--gap-columns);align-items:end}
.demo>div:first-child{display:flex;flex-direction:column;gap:var(--space-md)}
.sign{font-size:16px;font-weight:700;color:var(--color-fold)}
.demo h2{font-size:var(--text-display-s);max-width:16ch}
.demo p:not(.sign){font-size:var(--text-lg);line-height:1.6;color:var(--color-on-dark-2);max-width:46ch}
.demo .ctas{flex-direction:column;margin:0}
.demo .ctas .btn{width:100%}

/* The footer: the wordmark large over the links. */
.foot{padding-block:var(--space-3xl) var(--space-xl);font-size:14px;color:var(--color-muted)}
.foot-brand{display:flex;flex-wrap:wrap;align-items:flex-end;justify-content:space-between;gap:var(--space-lg);padding-bottom:var(--space-xl);border-bottom:1px solid var(--color-rule)}
.logo.mast{height:clamp(56px,7vw,96px)}
.foot-lines{display:flex;flex-direction:column;gap:var(--space-2xs);align-items:flex-end;text-align:end}
.foot-end{display:flex;flex-wrap:wrap;align-items:center;justify-content:space-between;gap:var(--space-sm) var(--space-lg);padding-top:var(--space-lg)}
.foot .links{display:flex;flex-wrap:wrap;gap:var(--space-xs) var(--space-lg)}
.foot .links a{white-space:nowrap}
.foot .links{font-size:14px}

.stick{display:none}

.missing{padding-block:var(--space-2xl);display:flex;flex-direction:column;gap:var(--space-md);align-items:flex-start}
.missing h1{font-size:var(--text-section);margin-top:var(--space-lg)}
.missing p{font-size:18px;color:var(--color-muted)}

@media (max-width:75rem){
.hero-grid{gap:var(--space-2xl)}
.services ul{grid-template-columns:repeat(2,minmax(0,1fr))}
}
@media (max-width:60rem){
:root{--gutter:24px;--section-gap-s:80px;--section-gap:96px;--section-gap-l:120px}
nav.main{display:none}
.hero{padding-block:var(--space-xl) var(--space-2xl)}
.hero-grid,.strip,.head.split,.features,.row,.faq-wrap,.demo,.pays{grid-template-columns:minmax(0,1fr)}
.hero-grid{min-height:0;gap:var(--space-xl)}
.stage{height:auto;min-height:0;padding-top:var(--space-2xl)}
.pin{position:static}
.pin h2{max-width:none}
.grid{grid-template-columns:minmax(0,1fr)}
.steps,.plans{grid-template-columns:minmax(0,1fr)}
}
@media (max-width:40rem){
:root{--gutter:16px;--section-gap-s:56px;--section-gap:72px;--gap-columns:16px;--bar-h:60px}
.top{gap:var(--space-sm)}
.logo,.logo.sorani{height:30px}
.actions{gap:var(--space-sm)}
.langs [aria-current]{display:none}
.signin{white-space:nowrap}
.actions .btn{display:none}
.langs{gap:var(--space-sm)}
/* First screen: the headline, one line of pitch, one button, and the product in view. */
.hero{padding-block:var(--space-lg) var(--space-xl)}
.pitch{gap:var(--space-md)}
.lead,.float{display:none}
.lead-short{display:block}
.hero h1{font-size:2.5rem}
[dir=rtl] .hero h1{font-size:1.9rem}
.ctas .btn{flex:1 1 100%}
.hero .btn.outline{min-height:0;padding:var(--space-2xs) 0;border:0;font-size:15px;text-decoration:underline;text-underline-offset:3px}
.hero .btn.outline:hover{background:none}
.trust{font-size:13px;gap:var(--space-2xs) var(--space-md)}
[dir=rtl] .trust{font-size:12px;line-height:1.7}
[dir=rtl] .lead-short{font-size:15px;line-height:1.75}
.stage{--f:40px;padding-top:var(--space-xl)}
.phone{width:min(250px,72%);padding:var(--space-xs) var(--space-xs) 0;border-radius:36px 36px 0 0}
.phone img{border-radius:28px 28px 0 0;aspect-ratio:320/400}
.services ul{gap:var(--space-sm) var(--space-md)}
.services li{font-size:15px}
.strip{padding-block:var(--space-lg)}
.head{margin-bottom:var(--space-xl)}
.quote{font-size:var(--text-section)}
.sub{font-size:16px}
.versus{font-size:15px;table-layout:auto}
.versus thead{display:none}
.versus tr{display:block;padding-block:var(--space-md);border-bottom:1px solid var(--color-rule)}
.versus td,[dir=rtl] .versus td{display:flex;padding:var(--space-2xs) 0;border:0}
.row{gap:var(--space-lg);padding-block:var(--space-xl)}
.more{display:none}
.row-copy p{font-size:16px}
.figure-card{padding:var(--space-lg)}
.figure-card .big{font-size:4rem}
.paper,.plan{padding:20px}
.ages li{grid-template-columns:minmax(0,1fr) auto;gap:var(--space-2xs) var(--space-sm)}
.ages .age-bar{grid-column:1/-1;grid-row:2}
.tile{padding-block:var(--space-md)}
.tile h3{font-size:17px}
.tile p{font-size:14px;line-height:1.55}
.num{font-size:2.5rem}
.pays{margin-top:var(--space-2xl)}
.pays .pays-figure{font-size:4rem}
.faq summary{font-size:16px;padding:var(--space-md) 0}
.demo h2{font-size:var(--text-section)}
.demo .ctas .btn:nth-child(3){display:none}
.foot{padding-bottom:var(--space-3xl)}
.foot-lines{align-items:flex-start;text-align:start}
.stick{display:flex;position:fixed;inset-inline:0;bottom:0;z-index:var(--z-sticky);gap:var(--space-sm);padding:var(--space-sm) var(--space-sm) calc(var(--space-sm) + env(safe-area-inset-bottom));background:var(--color-card);border-top:1px solid var(--color-rule)}
.stick .btn{flex:1;padding:0 var(--space-sm);font-size:14px}
.stick .btn.solid{flex:1.6}
.js-stick .stick{transform:translateY(110%);transition:transform var(--dur-short) var(--ease-out)}
.js-stick .stick.show{transform:none}
}
@media (prefers-reduced-motion:reduce){
*,*::before,*::after{animation-duration:.01ms!important;animation-iteration-count:1!important;transition-duration:.01ms!important}
html{scroll-behavior:auto}
}
`;

/**
 * The visit counter. Only on folioiraq.com itself (not previews or copies).
 * A link shared as folioiraq.com/?ref=whatsapp counts as coming from WhatsApp.
 */
const COUNT_JS = `// Written by scripts/site.ts. Counts this visit on Folio's own server: the page and
// where the visitor came from. No cookies, nothing kept in the browser.
(function () {
  if (!/(^|\\.)folioiraq\\.com$/.test(location.hostname)) return;
  var q = new URLSearchParams(location.search);
  var from = q.get('ref') || q.get('utm_source') || document.referrer || '';
  var url = '/hit?p=' + encodeURIComponent(location.pathname) + '&s=' + encodeURIComponent(from);
  try { fetch(url, { keepalive: true, credentials: 'omit' }).catch(function () {}); } catch (e) {}
})();
`;

/** The phone action bar comes in once the hero's own button has scrolled out of view. */
const PAGE_JS = `// Written by scripts/site.ts. On phones, shows the bottom bar (Start free trial,
// WhatsApp) once the hero's own button has scrolled out of view.
(function () {
  var bar = document.querySelector('.stick');
  var cta = document.querySelector('.hero .ctas');
  if (!bar || !cta || !('IntersectionObserver' in window)) return;
  document.documentElement.classList.add('js-stick');
  new IntersectionObserver(function (entries) {
    var e = entries[0];
    bar.classList.toggle('show', !e.isIntersecting && e.boundingClientRect.top < 0);
  }).observe(cta);
})();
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
    'ckb/index.html': classicHomePage('ckb'),
    'ar/index.html': classicHomePage('ar'),
    '404.html': notFoundPage(),
    'site.css': CSS,
    'classic.css': CLASSIC_CSS,
    'count.js': COUNT_JS,
    'page.js': PAGE_JS,
    'robots.txt': ROBOTS,
    'sitemap.xml': SITEMAP,
  };
}

/**
 * Files copied as they are, site path → source. The phone pictures are the
 * iPhone app's home screen from the demo agency (marketing/screenshots), made
 * small. The other picture, og.png (the 1200×630 preview WhatsApp and Facebook
 * show for a link), is a picture of the hero; replace it by hand if the hero changes.
 */
export const COPIED: Record<string, string> = {
  'fonts/manrope.woff2': 'web/brand/fonts/manrope-variable.woff2',
  'fonts/noto-kufi-arabic.woff2': 'web/brand/fonts/noto-kufi-arabic-variable.woff2',
  'favicon.svg': 'public/icons/folio-favicon.svg',
  'apple-touch-icon.png': 'public/icons/folio-app-icon-180.png',
  'img/phone-home-en.webp': 'marketing/site/phone-home-en.webp',
  'img/phone-home-ckb.webp': 'marketing/site/phone-home-ckb.webp',
  'img/phone-home-ar.webp': 'marketing/site/phone-home-ar.webp',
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
