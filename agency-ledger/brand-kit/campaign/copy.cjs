// Folio pilot posts: every word that appears on the posts and in their captions,
// in English, Sorani (ckb) and Arabic (ar). render.cjs reads this file to build
// the posts, the review sheet and the overview page, so change text here only.
//
// Sources: platform/06-messaging.md, platform/07-voice.md, the app's own strings
// (web/lib/ckb.ts, web/lib/ar.ts) and the website. Lines marked "new" were
// written for these posts and need the closest native review.
//
// Names, bookings and amounts are made up for illustration.
'use strict';

const WA = '+964 771 771 9191';

const posts = [
  {
    id: 'p1-dollars', n: '01', ground: 'Apricot', title: 'Dollars stay dollars',
    pillar: 'Pillar 2 · Dollars and dinars, kept apart',
    en: {
      head: 'Dollars stay dollars.\nDinars stay dinars.',
      sub: 'Two balances, side by side. Never one wrong total.',
      caption: 'A dinar payment on a dollar ticket, exact to the last dinar. Folio keeps each currency’s balance apart, at the rate you actually agreed. Try it free for 14 days: folioiraq.com',
    },
    ckb: {
      head: 'دۆلار هەر دۆلارە،\nدینار هەر دینارە.',
      sub: 'دوو باڵانس لە تەنیشت یەک. هەرگیز تێکەڵ ناکرێن.',
      caption: 'پارەدانێک بە دینار بۆ بلیتێکی دۆلار، تا دوا دینار ورد. فۆلیۆ باڵانسی هەر دراوێک جیا ڕادەگرێت، بەو نرخەی بەڕاستی لەسەری ڕێککەوتوون. 14 ڕۆژ بەخۆڕایی تاقیی بکەرەوە: folioiraq.com',
    },
    ar: {
      head: 'الدولار يبقى دولاراً.\nوالدينار يبقى ديناراً.',
      sub: 'رصيدان جنباً إلى جنب، لا يُجمعان أبداً.',
      caption: 'دفعة بالدينار عن تذكرة بالدولار، دقيقة حتى آخر دينار. فوليو يُبقي رصيد كل عملة منفصلاً، بالسعر الذي اتفقتم عليه فعلاً. جرّبه مجاناً لمدة 14 يوماً: folioiraq.com',
    },
    review: [
      ['head', 'Headline', 'A dollar is still a dollar, a dinar is still a dinar.', 'Owner review',
        'Changed in review: the alternative line was chosen, and carried into platform chapter 06 and the brand book.'],
      ['sub', 'Line under the amounts', 'Two balances side by side. They are never mixed.', 'New', '«لە تەنیشت یەک» is the website’s phrase.'],
      ['caption', 'Caption', 'A payment in dinars for a dollar ticket, exact to the last dinar. Folio keeps each currency’s balance separate, at the rate you actually agreed on. Try it free for 14 days: folioiraq.com', 'New', 'Changed in review: «دۆلار» for «دۆلاری».'],
    ],
  },
  {
    id: 'p2-profit', n: '02', ground: 'White', title: 'Profit at the counter',
    pillar: 'Pillar 1 · Profit at the counter',
    route: { en: 'EBL → IST', ckb: 'EBL → IST', ar: 'BGW → IST' },
    en: {
      label: 'Profit on one ticket', price: 'Price', cost: 'Cost',
      claim: 'Know the profit before the customer leaves.',
      caption: '$412.00 from the customer, $368.00 to the supplier. Folio shows the +$44.00 as you record the booking, not at the end of the month. 14 days free: folioiraq.com',
    },
    ckb: {
      label: 'قازانجی یەک بلیت', price: 'نرخ', cost: 'تێچوو',
      claim: 'پێش ئەوەی کڕیار بڕوات، قازانجەکە بزانە.',
      caption: '$412.00 لە کڕیارەوە، $368.00 بۆ دابینکەر. فۆلیۆ قازانجی +$44.00 هەر لە کاتی تۆمارکردنی حجزەکەدا نیشان دەدات، نەک لە کۆتایی مانگدا. 14 ڕۆژ بەخۆڕایی: folioiraq.com',
    },
    ar: {
      label: 'ربح تذكرة واحدة', price: 'السعر', cost: 'الكلفة',
      claim: 'اعرف الربح قبل أن يغادر الزبون.',
      caption: '$412.00 من الزبون، و $368.00 للمجهّز. فوليو يُظهر ربح +$44.00 لحظة تسجيل الحجز، لا في آخر الشهر. 14 يوماً مجاناً: folioiraq.com',
    },
    review: [
      ['label', 'Label above the figure', 'Profit on one ticket', 'New', ''],
      ['price', 'Small label', 'Price', 'App', ''],
      ['cost', 'Small label', 'Cost', 'App', ''],
      ['claim', 'Headline', 'Before the customer leaves, know the profit.', 'Platform (06, pillar 1)', ''],
      ['caption', 'Caption', '$412.00 from the customer, $368.00 to the supplier. Folio shows the +$44.00 profit right as you record the booking, not at the end of the month. 14 days free: folioiraq.com', 'New', ''],
    ],
  },
  {
    id: 'p3-owes', n: '03', ground: 'Apricot', title: 'Who owes you?',
    pillar: 'Pillar 3 · Who owes you, who you owe',
    en: {
      head: 'Who owes you?', remind: 'Remind', total: 'Customers owe you',
      names: ['Karwan Omar', 'Shilan Ahmad', 'Aso Karim'],
      sub: 'Every customer in one list. A WhatsApp reminder in one tap.',
      caption: 'Open Folio and the list is ready: who owes you, how much, in which currency. Tap Remind and WhatsApp opens with a message already written, in Kurdish, Arabic or English.',
    },
    ckb: {
      head: 'کێ قەرزارتە؟', remind: 'بیرخستنەوە', total: 'کڕیاران قەرزارتن',
      names: ['کاروان عومەر', 'شیلان ئەحمەد', 'ئاسۆ کەریم'],
      sub: 'هەموو کڕیارێک لە یەک لیستدا. بیرخستنەوە بە واتسئاپ بە یەک کلیک.',
      caption: 'فۆلیۆ بکەرەوە و لیستەکە ئامادەیە: کێ قەرزارتە، چەند، و بە چ دراوێک. کلیک لەسەر «بیرخستنەوە» بکە، واتسئاپ بە نامەیەکی ئامادەوە دەکرێتەوە، بە کوردی، عەرەبی یان ئینگلیزی.',
    },
    ar: {
      head: 'مَن مدينٌ لك؟', remind: 'تذكير', total: 'ديونك على الزبائن',
      names: ['علي حسين', 'زينب كاظم', 'مصطفى جاسم'],
      sub: 'كل زبون في قائمة واحدة، وتذكير بالواتساب بلمسة واحدة.',
      caption: 'افتح فوليو تجد القائمة جاهزة: مَن عليه لك، وكم، وبأي عملة. اضغط «تذكير» فيُفتح واتساب ورسالة مهذّبة مكتوبة، بالعربية أو الكوردية أو الإنجليزية.',
    },
    amounts: ['$412.00', '150,000 IQD', '$86.00'],
    totals: ['$498.00', '150,000 IQD'],
    review: [
      ['head', 'Headline', 'Who owes you?', 'App (“Owes you” = قەرزارتە)',
        'The biggest words in the set. It should read as a helpful question, not an accusation. If it feels blunt, an alternative is «کێ چەندی قەرزارتە؟» (who owes you how much?).'],
      ['total', 'Card heading, above the two totals', 'Customers owe you', 'App', ''],
      ['names', 'Customer names', 'Karwan Omar · Shilan Ahmad · Aso Karim', 'Made up', 'Spelling check only.'],
      ['remind', 'Button', 'Remind', 'App', ''],
      ['sub', 'Line under the list', 'Every customer in one list. A WhatsApp reminder in one click.', 'New, from app strings', 'Changed in review: «کلیک» for «لێدان».'],
      ['caption', 'Caption', 'Open Folio and the list is ready: who owes you, how much, and in which currency. Click “Remind” and WhatsApp opens with a message ready, in Kurdish, Arabic or English.', 'New', 'Changed in review: «کلیک لەسەر … بکە», and “polite” removed.'],
    ],
  },
  {
    id: 'p4-paid', n: '04', ground: 'Cloud', title: '“I’ll pay next week.”',
    pillar: 'Story · a debt, settled in three payments',
    route: { en: 'EBL → IST', ckb: 'EBL → IST', ar: 'BGW → IST' },
    en: {
      quote: '“I’ll pay next week.”', when: 'Said in March.', name: 'Karwan Omar',
      rows: ['Price', '4 Apr · 219,000 IQD at 1,460', '9 May · cash', '12 Jun · 236,520 IQD at 1,460'],
      total: 'Left to pay',
      claim: 'Folio kept the count. Each reminder took one tap.',
      caption: 'Three payments, two currencies, three months. Folio counted each dinar payment against the dollar ticket at the agreed rate, until the balance read $0.00.',
    },
    ckb: {
      quote: '«هەفتەی داهاتوو پارە دەهێنم.»', when: 'لە مانگی ئازاردا وتی.', name: 'کاروان عومەر',
      rows: ['نرخ', '4/4/2026 · 219,000 IQD بە نرخی 1,460', '9/5/2026 · نەقد', '12/6/2026 · 236,520 IQD بە نرخی 1,460'],
      total: 'قەرزی ماوە',
      claim: 'فۆلیۆ هەژمارەکەی ڕاگرت. هەر بیرخستنەوەیەک تەنها یەک کلیک بوو.',
      caption: 'سێ پارەدان، دوو دراو، سێ مانگ. فۆلیۆ هەر پارەدانێکی دینار بەو نرخەی لەسەری ڕێککەوتن حساب کرد، تا باڵانسەکە گەیشتە $0.00.',
    },
    ar: {
      quote: '«أدفع الأسبوع القادم.»', when: 'قالها في آذار.', name: 'علي حسين',
      rows: ['السعر', '4/4/2026 · 219,000 IQD بسعر 1,460', '9/5/2026 · نقداً', '12/6/2026 · 236,520 IQD بسعر 1,460'],
      total: 'المتبقي',
      claim: 'فوليو حفظ الحساب، وكل تذكير كان بلمسة واحدة.',
      caption: 'ثلاث دفعات، بعملتين، خلال ثلاثة أشهر. احتسب فوليو كل دفعة بالدينار على التذكرة الدولارية بالسعر المتفق عليه، حتى صار الرصيد $0.00.',
    },
    amounts: ['$412.00', '−$150.00', '−$100.00', '−$162.00'],
    review: [
      ['quote', 'Headline (the customer speaking)', '“I’ll bring the money next week.”', 'Owner review',
        'Changed in review: «پارە دەهێنم» for «دەیدەم».'],
      ['when', 'Line under the headline', 'He said it in March.', 'New', 'Uses the Iraqi month name ئازار, as the voice rules ask.'],
      ['name', 'Customer on the statement', 'Karwan Omar', 'Made up', ''],
      ['rows', 'Statement lines', 'Price · 4/4/2026 · 219,000 IQD at a rate of 1,460 · 9/5/2026 · cash · 12/6/2026 · 236,520 IQD at a rate of 1,460', 'App (نرخ, نەقد, بە نرخی)', 'Dates in figures, as the voice rules ask for tables.'],
      ['total', 'Statement total', 'Debt remaining', 'Owner review', 'Changed in review: «قەرزی ماوە» for «ماوەی قەرز», also in the app («قەرزی ماوە لەسەر …»).'],
      ['claim', 'Closing line', 'Folio kept the account. Each reminder was only one click.', 'New', 'Changed in review: «هەژمار» for «حساب», «کلیک» for «لێدان».'],
      ['stamp', 'Stamp', 'Received in full (Sorani) · Paid (Arabic)', 'Owner review', 'Changed in review: «واصل» for «دراوە». The app’s status word is still «دراوە».'],
      ['caption', 'Caption', 'Three payments, two currencies, three months. Folio counted each dinar payment at the rate you agreed on, until the balance reached $0.00.', 'New', 'Changed in review: «لەسەر بلیتە دۆلارییەکە» removed.'],
    ],
  },
  {
    id: 'p5-invoice', n: '05', ground: 'Deep green', title: 'Your name on the paper',
    pillar: 'Pillar 4 · Your name on the paper',
    route: { en: 'EBL → IST', ckb: 'EBL → IST', ar: 'BGW → IST' },
    en: {
      head: 'Invoices your customers trust.',
      sub: 'Your logo, in Kurdish, Arabic or English. Cost and profit never appear.',
      logo: 'YOUR LOGO', invoice: 'Invoice B-1042', date: '12 Jun 2026', billTo: 'Bill to', name: 'Karwan Omar',
      lines: ['Ticket', 'Visa · Turkey'], totals: ['Total USD', 'Total IQD'],
      credit: 'Made with folioiraq.com',
      caption: 'Print it, or send it as a PDF on WhatsApp, with your agency’s name at the top. Your customer sees the price. Never your cost.',
    },
    ckb: {
      head: 'پسووڵەیەک کە کڕیارەکانت متمانەی پێدەکەن.',
      sub: 'بە لۆگۆی خۆت، بە کوردی، عەرەبی یان ئینگلیزی. تێچوو و قازانج هەرگیز لەسەری دەرناکەون.',
      logo: 'لۆگۆکەت', invoice: 'پسووڵەی B-1042', date: '12/6/2026', billTo: 'بە ناوی', name: 'کاروان عومەر',
      lines: ['بلیت', 'ڤیزا · تورکیا'], totals: ['کۆی گشتی USD', 'کۆی گشتی IQD'],
      credit: 'بە folioiraq.com دروستکراوە',
      caption: 'چاپی بکە یان وەک PDF بە واتسئاپ بینێرە، بە ناوی نووسینگەکەت لە سەرەوە. کڕیارەکەت نرخەکە دەبینێت، هەرگیز تێچووەکەت نابینێت.',
    },
    ar: {
      head: 'فواتير يثق بها زبائنك.',
      sub: 'بشعارك، بالعربية أو الكوردية أو الإنجليزية. الكلفة والربح لا يظهران عليها أبداً.',
      logo: 'شعارك', invoice: 'فاتورة B-1042', date: '12/6/2026', billTo: 'فاتورة باسم', name: 'علي حسين',
      lines: ['تذكرة', 'فيزا · تركيا'], totals: ['المجموع USD', 'المجموع IQD'],
      credit: 'صُنع بواسطة folioiraq.com',
      caption: 'اطبعها أو أرسلها ملف PDF عبر الواتساب، واسم مكتبك في أعلاها. زبونك يرى السعر، ولا يرى كلفتك أبداً.',
    },
    review: [
      ['head', 'Headline', 'An invoice your customers trust.', 'Owner review', 'Changed in review: «پسووڵە» for «فاتورە», now also in the app, the website and the brand platform.'],
      ['sub', 'Line under the headline', 'With your own logo, in Kurdish, Arabic or English. Cost and profit never appear on it.', 'Website', ''],
      ['logo', 'Placeholder on the invoice', 'Your logo', 'New', ''],
      ['invoice', 'Invoice title', 'Invoice B-1042', 'Owner review', 'Changed in review: «پسووڵەی» for «فاتورەی».'],
      ['billTo', 'Invoice label', 'In the name of (bill to)', 'App', ''],
      ['lines', 'Invoice lines', 'Ticket · Visa · Turkey', 'App and website', ''],
      ['totals', 'Invoice totals', 'Total USD · Total IQD', 'App', 'Two totals, never added together.'],
      ['credit', 'Small credit on the invoice', 'Made with folioiraq.com', 'Platform (06)', ''],
      ['caption', 'Caption', 'Print it or send it as a PDF on WhatsApp, with your agency’s name at the top. Your customer sees the price, never your cost.', 'New', ''],
    ],
  },
  {
    id: 'p6-trial', n: '06', ground: 'Apricot', title: '14 days free',
    pillar: 'Offer · trial and demo',
    en: {
      days: 'days\nfree.',
      sub: 'No card. Then $15 a month for the whole agency, unlimited staff.',
      visit: 'We come to your office and set it up with you.',
      cta: 'Book a free demo', wa: 'WhatsApp',
      caption: `Try everything free for 14 days, no card needed. Then Basic is $15 a month for the whole agency. Message us on WhatsApp and we’ll bring Folio to your agency: ${WA}`,
    },
    ckb: {
      days: 'ڕۆژ\nخۆڕایی',
      sub: 'بێ کارتی بانکی. پاشان مانگانە $15 بۆ هەموو نووسینگەکە، کارمەندی بێسنوور.',
      visit: 'خۆمان دێینە نووسینگەکەت و لەگەڵت ڕێکی دەخەین.',
      cta: 'داوای نمایشێکی خۆڕایی بکە', wa: 'واتسئاپ',
      caption: `14 ڕۆژ هەموو شتێک بەخۆڕایی تاقی بکەرەوە، بێ کارتی بانکی. پاشان پلانی بنەڕەتی مانگانە $15 دەبێت بۆ هەموو نووسینگەکە. لە واتسئاپ نامەمان بۆ بنێرە و فۆلیۆ دەهێنینە نووسینگەکەت: ${WA}`,
    },
    ar: {
      days: 'يوماً\nمجاناً',
      sub: 'بلا بطاقة. بعدها $15 شهرياً للمكتب كله، بعدد غير محدود من الموظفين.',
      visit: 'نأتي إلى مكتبك ونجهّزه معك.',
      cta: 'اطلب عرضاً مجانياً', wa: 'واتساب',
      caption: `جرّب كل شيء مجاناً لمدة 14 يوماً، دون بطاقة. بعدها الباقة الأساسية بـ $15 شهرياً للمكتب كله. راسلنا على الواتساب ونأتيك بفوليو إلى مكتبك: ${WA}`,
    },
    review: [
      ['days', 'Next to the big 14', 'free days', 'Owner review', 'Changed in review: «خۆڕایی» for «بەخۆڕایی».'],
      ['sub', 'Price line', 'No bank card. Then $15 a month for the whole office, unlimited staff.', 'Website and app', ''],
      ['visit', 'Promise', 'We come to your office ourselves and set it up with you.', 'New', 'Is «ڕێکی دەخەین» right for “set up (the software)”, or «دایدەمەزرێنین»?'],
      ['cta', 'Button', 'Ask for a free demo', 'Owner review', 'Changed in review: «خۆڕایی» for «بەخۆڕایی».'],
      ['wa', 'Label', 'WhatsApp', 'App', ''],
      ['caption', 'Caption', 'Try everything free for 14 days, no bank card. Then the Basic plan is $15 a month for the whole office. Send us a message on WhatsApp and we’ll bring Folio to your agency.', 'New', 'Changed in review: «نووسینگەکەت» for «سەر پێشخانەکەت».'],
    ],
  },
];

module.exports = { posts, WA, stamp: { en: 'PAID', ckb: 'واصل', ar: 'مدفوع', date: '12/6/2026' } };
