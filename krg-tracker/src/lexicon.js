// Keyword lexicon for the Baghdad–Erbil national dialogue (Dec 2026).
// Terms are written naturally; they are normalized at load time (see text.js),
// so Arabic/Kurdish spelling variants (ك/ک, ي/ی, ة/ه, ە/ه, ڕ/ر, ڵ/ل, ێ/ی, ۆ/و,
// hamza forms, diacritics) all match. Latin terms match at the start of a word
// (so "kurd" matches "Kurdish"); Arabic-script terms match anywhere, because
// Arabic/Kurdish attach prefixes (و، ب، ل، ال) directly to the word.
//
// Edit freely: add a term to the right list and restart.

// ── Relevance ────────────────────────────────────────────────────────────────

// Kurdistan side: places, parties, people.
export const KURD = [
  // English
  'kurdistan', 'krg', 'kurdish', 'kurds', 'erbil', 'irbil', 'arbil', 'sulaimani', 'sulaymaniyah',
  'slemani', 'duhok', 'dohuk', 'barzani', 'talabani', 'kdp', 'puk', 'hawramani', 'peshmerga',
  // Arabic
  'كردستان', 'كوردستان', 'الكرد', 'الكورد', 'الكردي', 'الكوردي', 'أربيل', 'اربيل', 'السليمانية',
  'دهوك', 'بارزاني', 'طالباني', 'البيشمركة', 'هورامي', 'الإقليم',
  // Sorani
  'کوردستان', 'هەولێر', 'سلێمانی', 'دهۆک', 'بارزانی', 'تاڵەبانی', 'پارتی', 'یەکێتی', 'پێشمەرگە',
  'هەورامی', 'هەرێم',
  // Kurmanji (Latin)
  'hewlêr', 'herêm', 'barzanî', 'talabanî', 'pdk', 'ynk', 'pêşmerge',
];

// Federal side: Baghdad institutions and people.
export const FED = [
  'baghdad', 'federal', 'zaidi', 'zaidan', 'judicial council', 'supreme court', 'federal court',
  'coordination framework', 'halbousi', 'amedi', 'amidi', 'somo', 'oil ministry', 'finance ministry',
  'iraqi government', 'iraqi pm', 'iraqi prime minister',
  'بغداد', 'الاتحادي', 'الزيدي', 'زيدان', 'مجلس القضاء', 'المحكمة الاتحادية', 'الإطار التنسيقي',
  'الحلبوسي', 'آميدي', 'سومو', 'وزارة النفط', 'وزارة المالية', 'الحكومة العراقية',
  'بەغدا', 'فیدراڵ', 'زەیدی', 'زەیدان', 'دادوەری', 'چوارچێوەی هەماهەنگی', 'حەلبووسی', 'ئامێدی',
  'سۆمۆ', 'وەزارەتی نەوت', 'وەزارەتی دارایی', 'حکوومەتی عێراق',
  'bexda', 'zeydî', 'zeydan', 'helbûsî', 'amêdî',
];

// Dispute topics.
export const TOPIC = [
  'dialogue', 'talks', 'negotiat', 'border crossing', 'crossings', 'customs', 'oil export',
  'oil', 'crude', 'budget', 'salar', 'payroll', 'constitution', 'revenue', 'agreement', 'deal', 'summit',
  'الحوار', 'حوار', 'مفاوضات', 'المنافذ', 'منفذ', 'الكمارك', 'الجمارك', 'النفط', 'نفط',
  'صادرات', 'الموازنة', 'موازنة', 'الرواتب', 'رواتب', 'الدستور', 'دستوري', 'اتفاق', 'الإيرادات',
  'گفتوگۆ', 'دیالۆگ', 'دانوستان', 'دەروازە', 'گومرگ', 'نەوت', 'هەناردە', 'بودجە',
  'مووچە', 'دەستوور', 'ڕێککەوتن', 'داهات',
  'diyalog', 'danûstandin', 'deriyên sînor', 'gumrik', 'petrol', 'neft', 'budce', 'mûçe',
  'destûr', 'lihevkirin',
];

// A single hit on any of these makes an item relevant on its own.
export const STRONG = [
  'national dialogue', 'erbil baghdad', 'baghdad erbil', 'erbil and baghdad', 'baghdad and erbil',
  'irbil baghdad', 'baghdad irbil', 'zaidan', 'kurdistan region s share', 'region s borders',
  'الحوار الوطني', 'أربيل وبغداد', 'بغداد وأربيل', 'أربيل و بغداد', 'بغداد و أربيل', 'أربيل بغداد',
  'بغداد أربيل', 'فائق زيدان', 'منافذ الإقليم', 'منافذ إقليم',
  'گفتوگۆی نیشتمانی', 'دیالۆگی نیشتمانی', 'گفتوگۆی نیشتیمانی', 'دیالۆگی نیشتیمانی', 'هەولێر و بەغدا', 'بەغدا و هەولێر', 'هەولێر بەغدا',
  'بەغدا هەولێر', 'زەیدان',
  'diyaloga niştimanî', 'hewlêr û bexda', 'bexda û hewlêr', 'zeydan',
];

// Outlet names and Telegram signatures are removed before matching, otherwise
// every Baghdad Today post would "mention Baghdad" and every Kurdistan24 post
// would "mention Kurdistan".
export const OUTLET_NAMES = /(?:كوردستان|كردستان|کوردستان|kurdistan)\s*24|\bk24\w*|بغداد اليوم|baghdad\s*today|baghdadtoday|شفق\s*نيوز|shafaq(?:\s*news)?|ڕووداو|رووداو|روداو|rudaw\w*|kurdistan\s*watch|هاوڵاتی|hawlati\w*|كوردستان تي في|kurdistan\s*tv/gi;

// Sports headlines are never relevant (e.g. the Peshmerga football club).
export const SPORTS = [
  // only unambiguous phrases: "الدوري" alone also means "periodic", "هدف" sits inside "تستهدف",
  // and "league" alone matches "Arab League"
  'premier league', 'stars league', 'football', 'soccer', 'fifa',
  'الدوري الممتاز', 'دوري نجوم العراق', 'دوري النجوم', 'كرة القدم', 'كرة السلة',
  'تۆپی پێ', 'خولی نایابی', 'لیگی نایاب',
  'futbol',
]

// ── Phone alerts: what counts as "about the dialogue" ──────────────────────
// An alert needs a dialogue headline (STRONG terms or a meeting status), or a
// headline about one of the disputed files plus a Kurdish or federal actor.

export const DISPUTE = [
  'dialogue', 'talks', 'negotiat', 'border crossing', 'crossings', 'customs', 'oil', 'crude', 'smuggl', 'somo',
  'budget', 'salar', 'revenue', 'constitution', 'federal court', 'federalism', 'agreement', 'deal', 'decision',
  'decree', 'legal action', 'lawsuit', 'barrack',
  'الحوار', 'حوار', 'مفاوضات', 'المنافذ', 'منفذ', 'المعابر', 'الكمارك', 'الجمارك', 'النفط', 'نفط', 'تهريب', 'سومو',
  'الموازنة', 'موازنة', 'الرواتب', 'رواتب', 'الإيرادات', 'الدستور', 'دستوري', 'الفيدرالية', 'المحكمة الاتحادية',
  'اتفاق', 'تفاهم', 'قرارات', 'قرار', 'إجراءات قانونية', 'باراك', 'براك', 'المبعوث الأميركي', 'الملفات العالقة', 'الخلافات',
  'گفتوگۆ', 'دیالۆگ', 'دانوستان', 'دەروازە', 'گومرگ', 'نەوت', 'قاچاخ', 'سۆمۆ', 'بودجە', 'مووچە', 'داهات',
  'دەستوور', 'فیدراڵی', 'ڕێککەوتن', 'بڕیار', 'باراک', 'نێردەی', 'کێشە هەڵپەسێردراوەکان', 'کێشەکان',
  'diyalog', 'danûstandin', 'deriyên sînor', 'gumrik', 'petrol', 'neft', 'qaçax', 'budce', 'mûçe', 'destûr',
  'lihevkirin', 'biryar', 'barrack', 'pirsgirêk',
];

// Dispute words that are about the Baghdad–Erbil fight by themselves (no Baghdad word needed).
export const DISPUTE_FEDERAL = [
  'smuggl', 'somo', 'border crossing', 'crossings', 'barrack', 'federal court', 'national dialogue',
  'تهريب', 'التهريب', 'سومو', 'المنافذ', 'المعابر', 'باراك', 'براك', 'المحكمة الاتحادية', 'الحوار الوطني',
  'قاچاخ', 'سۆمۆ', 'دەروازە سنوورییەکان', 'باراک', 'بەڕاک', 'دادگای فیدراڵی', 'گفتوگۆی نیشتمانی',
  'qaçax', 'barrack', 'diyaloga niştimanî',
];

// The federal side, for alerts: Baghdad terms or simply "Iraq/Iraqi".
export const IRAQ = ['iraq', 'العراق', 'العراقي', 'العراقية', 'عێراق', 'iraq'];

// Never alerted (still shown on the dashboard): markets, health, weather, culture, conferences.
export const NOISE = [
  'exchange rate', 'usd iqd', 'dollar', 'gold price', 'weather', 'rain', 'flood', 'meningitis', 'aids', 'cinema', 'film festival',
  'festival', 'meps', 'forum', 'hate speech', 'newspaper',
  'سعر الصرف', 'أسعار الدولار', 'الدولار', 'دولار العراق', 'أسعار الذهب', 'الذهب', 'أمطار', 'الطقس', 'سيول', 'السحايا', 'الإيدز', 'السينما',
  'مهرجان', 'ملتقى', 'منتدى', 'خطاب الكراهية', 'التحريض', 'الحملات الموجهة', 'صحيفة',
  'نرخی دۆلار', 'دۆلار', 'تەڵا', 'زێڕ', 'باران', 'کەشوهەوا', 'سەحایا', 'ئایدز', 'سینەما', 'فێستیڤاڵ', 'کۆڕبەندی', 'مێپس', 'هاندان', 'ڕق و کینە', 'رق و کینە', 'ڕۆژنامەی',
  'dolar', 'baran', 'sînema', 'festîval', 'forûm', 'kîn û nefret',
];

// ── Breaking / push triggers (only applied to relevant items) ───────────────

export const BREAKING = [
  'breaking', 'urgent', 'agreement reached', 'reach agreement', 'reached agreement', 'reach a deal',
  'deal reached', 'agree on', 'agrees on', 'agreed', 'walk out', 'walks out', 'walked out', 'walkout',
  'storm out', 'storms out', 'stormed out', 'withdraw', 'withdrew', 'pull out', 'pulls out', 'pulled out', 'quit',
  'boycott', 'collapse', 'fail', 'deadlock', 'stalled', 'postpone', 'delayed', 'final statement',
  'joint statement', 'closing statement', 'breakthrough', 'ultimatum', 'clash', 'troops',
  'deploy', 'seize', 'takeover', 'take over', 'takes over', 'took over', 'ruling', 'rules that', 'decree', 'suspend', 'halt',
  'sanction', 'ends without', 'signed', 'signing',
  'عاجل', 'اتفقوا', 'الاتفاق على', 'توصل', 'التوصل', 'انسحاب', 'انسحب', 'ينسحب', 'مقاطعة', 'يقاطع',
  'فشل', 'انهيار', 'طريق مسدود', 'تأجيل', 'البيان الختامي', 'بيان ختامي', 'بيان مشترك', 'انفراج', 'مهلة', 'اشتباك', 'نشر قوات', 'انتشار قوات', 'سيطرة', 'قرار',
  'تعليق', 'إيقاف', 'توقيع',
  'بەپەلە', 'گەیشتنە ڕێککەوتن', 'ڕێککەوتن کرا', 'کشانەوە', 'کشایەوە', 'بایکۆت', 'شکست',
  'سەرنەکەوتوو', 'دواخستن', 'دواخرا', 'ڕاگەیەندراوی کۆتایی', 'بەیاننامەی کۆتایی',
  'بەیاننامەی هاوبەش', 'کۆتایی هات', 'کۆتایی پێهات', 'ئەنجامی', 'پێکدادان', 'بڕیار',
  'هەڵپەسێردرا', 'واژۆ',
  'lezgîn', 'vekişîn', 'boykot', 'têkçûn', 'paşxistin', 'daxuyaniya dawî', 'daxuyaniya hevbeş',
  'bi dawî bû', 'encam', 'biryar', 'îmze',
];

// Emoji that Telegram newsrooms use to flag urgent posts.
export const BREAKING_EMOJI = /[\u{1F534}\u{1F6A8}\u{26A1}\u{203C}]/u; // 🔴 🚨 ⚡ ‼

// ── Tone lexicon (headline-level, used for the stakeholder scoreboard) ──────

export const CONCILIATORY = [
  'agreement', 'agree', 'positive', 'constructive', 'understanding', 'consensus', 'welcom', 'cooperat',
  'compromise', 'resolv', 'calm', 'de escalat', 'breakthrough', 'progress', 'optimis', 'reconcil',
  'solution', 'unified position', 'partnership',
  'اتفاق', 'اتفقوا', 'إيجابي', 'تفاهم', 'توافق', 'ترحيب', 'يرحب', 'رحب', 'تعاون', 'تهدئة', 'تفاؤل',
  'انفراج', 'حلحلة', 'حل الخلافات', 'حل المشاكل', 'التوصل إلى', 'شراكة', 'موقف موحد',
  'ڕێککەوتن', 'ئەرێنی', 'تێگەیشتن', 'هاوکاری', 'چارەسەر', 'پێشوازی', 'گەشبین', 'ئارامی',
  'هەڵوێستی یەکگرتوو', 'هاوبەشی',
  'lihevkirin', 'erênî', 'hevkarî', 'çareserî', 'pozîtîf', 'helwesta yekgirtî',
];

export const HARDLINE = [
  'reject', 'refus', 'unconstitutional', 'violat', 'illegal', 'escalat', 'ultimatum', 'boycott',
  'walkout', 'walk out', 'walks out', 'walked out', 'threat', 'warn', 'accus', 'smuggl', 'sanction', 'punish', 'deadlock',
  'collapse', 'fail', 'condemn', 'lawsuit', 'legal action', 'overreach', 'crackdown', 'seize', 'slam',
  'deny', 'deni', 'confront',
  'رفض', 'يرفض', 'ترفض', 'غير دستوري', 'غير قانوني', 'انتهاك', 'خرق', 'تصعيد', 'مقاطعة', 'انسحاب',
  'تهديد', 'يهدد', 'يحذر', 'تحذير', 'اتهام', 'يتهم', 'تهريب', 'عقوبات', 'يدين', 'إدانة', 'فشل',
  'انهيار', 'تجاوز', 'ينفي', 'مواجهة',
  'ڕەتکرد', 'ڕەتدە', 'ڕەتی کرد', 'ڕەتی دەکاتەوە', 'نادەستووری', 'پێشێل', 'نایاسایی', 'هەڕەشە',
  'ئاگاداری دەکاتەوە', 'ئاگادارکردنەوە', 'تۆمەت', 'قاچاخ', 'بایکۆت', 'کشانەوە', 'شکست', 'ئیدانە',
  'سەرکۆنە', 'ڕووبەڕوو',
  'red dike', 'redkir', 'binpêkirin', 'gef', 'hişyarî', 'boykot', 'têkçûn', 'qaçax',
];

// ── Stakeholders ─────────────────────────────────────────────────────────────

export const ACTORS = [
  {
    id: 'krg', name: 'KRG', full: 'Kurdistan Regional Government (Masrour & Nechirvan Barzani, spokesman Hawramani)',
    aliases: [
      'krg', 'kurdistan regional government', 'kurdistan region government', 'hawramani', 'masrour',
      'nechirvan', 'kurdistan region presidency',
      'حكومة إقليم كردستان', 'حكومة إقليم كوردستان', 'حكومة الإقليم', 'هورامي', 'مسرور', 'نيجيرفان',
      'حکوومەتی هەرێم', 'هەورامی', 'مەسرور', 'نێچیرڤان', 'سەرۆکایەتی هەرێم',
      'hikûmeta herêm', 'hewramî', 'mesrûr', 'nêçîrvan',
    ],
  },
  {
    id: 'kdp', name: 'KDP', full: 'Kurdistan Democratic Party (Masoud Barzani)',
    aliases: [
      'kdp', 'kurdistan democratic party', 'masoud barzani', 'barzani',
      'الديمقراطي الكردستاني', 'الديمقراطي الكوردستاني', 'مسعود بارزاني', 'بارزاني',
      'پارتی', 'مەسعود بارزانی', 'بارزانی',
      'pdk', 'mesûd barzanî', 'barzanî',
    ],
  },
  {
    id: 'puk', name: 'PUK', full: 'Patriotic Union of Kurdistan (Bafel & Qubad Talabani)',
    aliases: [
      'puk', 'patriotic union', 'talabani', 'bafel', 'qubad',
      'الاتحاد الوطني الكردستاني', 'الاتحاد الوطني الكوردستاني', 'طالباني', 'بافل', 'قوباد',
      'یەکێتی', 'تاڵەبانی', 'بافڵ', 'قوباد',
      'ynk', 'talabanî', 'bafil',
    ],
  },
  {
    id: 'fedgov', name: 'Federal Govt', full: 'Federal government (PM Ali al-Zaidi, spokesman Haider al-Aboudi, Oil & Finance ministries, SOMO)',
    aliases: [
      'zaidi', 'aboudi', 'iraqi prime minister', 'iraqi pm', 'federal government', 'baghdad government',
      'iraqi government', 'oil ministry', 'finance ministry', 'somo',
      'الزيدي', 'العبودي', 'الحكومة الاتحادية', 'الحكومة العراقية', 'حكومة بغداد', 'وزارة النفط', 'وزارة المالية', 'سومو',
      'زەیدی', 'عەبوودی', 'حکوومەتی فیدراڵ', 'حکوومەتی عێراق', 'حکوومەتی بەغدا', 'وەزارەتی نەوت', 'وەزارەتی دارایی', 'سۆمۆ',
      'zeydî', 'hikûmeta federal', 'hikûmeta iraqê',
    ],
  },
  {
    id: 'judiciary', name: 'Judiciary', full: 'Supreme Judicial Council (Faiq Zaidan) & Federal Supreme Court',
    aliases: [
      'zaidan', 'judicial council', 'federal supreme court', 'supreme court', 'federal court',
      'زيدان', 'مجلس القضاء', 'المحكمة الاتحادية',
      'زەیدان', 'ئەنجوومەنی باڵای دادوەری', 'دادگای باڵای فیدراڵی', 'دادگای فیدراڵی',
      'zeydan', 'dadgeha federal',
    ],
  },
  {
    id: 'cf', name: 'Coord. Framework', full: 'Shiite Coordination Framework & allied factions',
    aliases: [
      'coordination framework', 'maliki', 'khazali', 'amiri', 'hakim', 'asaib', 'kataib', 'factions',
      'الإطار التنسيقي', 'الإطار', 'المالكي', 'الخزعلي', 'العامري', 'الحكيم', 'العصائب', 'الكتائب', 'الفصائل',
      'چوارچێوەی هەماهەنگی', 'مالیکی', 'خەزعەلی', 'عامری', 'حەکیم', 'حەشد',
      'çarçoveya hevahengiyê', 'malikî',
    ],
  },
  {
    id: 'presparl', name: 'President & Parl.', full: 'President Nizar Amedi & Speaker Haibat al-Halbousi',
    aliases: [
      'amedi', 'amidi', 'iraqi president', 'president of iraq', 'halbousi', 'parliament speaker',
      'iraqi parliament', 'council of representatives',
      'آميدي', 'رئيس الجمهورية', 'الحلبوسي', 'مجلس النواب', 'البرلمان العراقي',
      'ئامێدی', 'سەرۆک کۆمار', 'حەلبووسی', 'پەرلەمانی عێراق', 'ئەنجوومەنی نوێنەران',
      'amêdî', 'helbûsî', 'serokkomar',
    ],
  },
  {
    id: 'us', name: 'United States', full: 'US government (envoy Tom Barrack, State Dept, White House)',
    aliases: [
      'united states', 'u.s.', 'washington', 'american', 'barrack', 'trump', 'state department',
      'us embassy', 'us envoy',
      'واشنطن', 'الولايات المتحدة', 'الأمريكي', 'الأميركي', 'الأمريكية', 'الأميركية', 'باراك', 'براك', 'ترامب',
      'ئەمریکا', 'واشنتن', 'باراک', 'ترەمپ',
      'amerîka', 'waşington', 'trump',
    ],
  },
  {
    id: 'iran', name: 'Iran', full: 'Iran (government, Tehran press)',
    aliases: [
      'iran', 'tehran',
      'إيران', 'طهران', 'الإيراني',
      'ئێران', 'تاران',
      'îran', 'tehran',
    ],
  },
];

// ── Meeting status (start time, arrivals, start, end, postponement) ─────────
// Only applied to relevant items that are clearly about THE dialogue
// (MEETING_CONTEXT), so a KDP–PUK meeting in Slemani does not trigger it.

export const MEETING_CONTEXT = [
  'national dialogue', 'dialogue', 'zaidan', 'baghdad meeting', 'baghdad talks', 'meeting in baghdad',
  'talks in baghdad', 'baghdad summit', 'four presidencies', 'heads of the four',
  'الحوار الوطني', 'الحوار', 'حوار', 'زيدان', 'اجتماع بغداد', 'الاجتماع في بغداد', 'اجتماع الرئاسات',
  'الرئاسات الأربع', 'الرئاسات الاربع',
  'گفتوگۆی نیشتمانی', 'گفتوگۆی نیشتیمانی', 'دیالۆگی نیشتیمانی', 'گفتوگۆ', 'دیالۆگ', 'زەیدان', 'کۆبوونەوەی بەغدا', 'سەرۆکایەتییە چوارەکە',
  'diyaloga niştimanî', 'diyalog', 'zeydan', 'civîna bexdayê',
  // arrivals in Baghdad on the day are about the meeting too
  'arrives in baghdad', 'arrived in baghdad', 'lands in baghdad', 'landed in baghdad',
  'يصل إلى بغداد', 'وصل إلى بغداد', 'يصل الى بغداد', 'وصل الى بغداد', 'يصل بغداد', 'وصل بغداد', 'إلى بغداد',
  'گەیشتە بەغدا', 'گەیشتنە بەغدا', 'gihîşt bexdayê',
];

// Time-of-day phrases that count as a reported start time even without digits.
export const MEETING_TIMING = [
  'noon', 'midday', 'this morning', 'this afternoon', 'this evening', 'later today', 'within hours', 'start time', 'o clock',
  'ظهرا', 'ظهراً', 'ظهر اليوم', 'صباح اليوم', 'مساء اليوم', 'عصر اليوم', 'بعد ساعات', 'موعد انطلاق', 'موعد بدء', 'موعد عقد',
  'نیوەڕۆ', 'ئەمڕۆ بەیانی', 'دوای چەند کاتژمێرێک', 'nîvro', 'îro sibê',
];

// Words that, right before a clock time anywhere in a summary, make it the meeting's
// scheduled time (Shafaq 15:15 on 1 Dec: "الاجتماع المقرر عقده عند الساعة السادسة مساءً").
export const SCHEDULE_CONTEXT = [
  'scheduled', 'set to', 'due to', 'will be held', 'will begin', 'will start', 'to be held', 'expected to begin', 'starts at',
  'المقرر', 'من المقرر', 'يعقد', 'تعقد', 'سيعقد', 'ستعقد', 'عقده', 'موعد', 'تنطلق', 'ينطلق', 'سينطلق', 'يبدأ', 'تبدأ',
  'دیاریکراوە', 'بڕیارە', 'دەبەسترێت', 'بەڕێوەدەچێت', 'دەست پێدەکات',
  'dê pêk were', 'dest pê dike',
];

// A clock time or an explicit scheduling phrase → "start time reported".
export const MEETING_SCHEDULE = [
  'set to begin', 'set to start', 'scheduled to begin', 'scheduled to start', 'scheduled for', 'will begin at',
  'will start at', 'begins at', 'starts at', 'start at', 'kick off at', 'kicks off at', 'convene at',
  'to be held at', 'start time', 'o clock', 'noon', 'midday',
  'موعد', 'الساعة', 'ظهرا', 'ظهر اليوم', 'صباح اليوم', 'مساء اليوم', 'سينطلق', 'ستنطلق', 'تنطلق', 'ينطلق',
  'سيبدأ', 'ستبدأ', 'يبدأ', 'تبدأ', 'سيعقد', 'ستعقد', 'في تمام',
  'کاتژمێر', 'دەست پێدەکات', 'دەستپێدەکات', 'دەست پێ دەکات', 'بەڕێوەدەچێت', 'دەبەسترێت', 'نیوەڕۆ',
  'saet', 'dest pê dike', 'destpêdike', 'nîvro',
];

// Arrivals are split by tense. Only unambiguous past tense counts as "arrived" (and,
// like "started", needs two outlets to alert). Present/future forms ("arrives",
// "يصل", "دەگاتە") are expected arrivals: on 1 Dec Kurdistan24 wrote "Barzani arrives
// in Baghdad at 2 p.m." and Baghdad Today "Barzani arrives (يصل) in Baghdad".
export const MEETING_ARRIVAL = [
  'arrived', 'has arrived', 'have arrived', 'landed in', 'has landed',
  'وصل إلى بغداد', 'وصل الى بغداد', '^وصل', '^وصلت', '^ووصل', '^ووصلت',
  'گەیشتە', 'گەیشتنە',
  'gihîşt', 'gihişt',
];

export const MEETING_ARRIVING = [
  'arrive', 'arrives', 'arriving', 'will arrive', 'heads to baghdad', 'head to baghdad', 'heading to baghdad',
  'en route', 'lands in', 'due in baghdad',
  'يصل إلى بغداد', 'يصل الى بغداد', '^يصل', '^تصل', '^سيصل', '^ستصل', 'وصول', 'يتوجه', 'تتوجه', 'متوجها',
  'دەگاتە', 'بەڕێکەوت', 'ڕۆیشت بۆ بەغدا',
  'diçe bexdayê', 'dê bigihîje',
]

export const MEETING_STARTED = [
  // Past/perfect forms only: present tense ("begins", "kicks off") and nouns ("انطلاق أعمال",
  // "افتتاح") are often future in headlines, and "الجاري" ("ongoing") is used loosely.
  'began', 'has begun', 'have begun', 'kicked off', 'got under way', 'got underway', 'is under way', 'is underway',
  'started', 'commenced', 'convened', 'is meeting now',
  '^انطلقت أعمال', '^انطلقت اعمال', '^بدأت أعمال', '^بدأت اعمال', '^انطلق الحوار', '^بدأ الحوار', '^انعقد', '^انعقدت',
  '^وانطلقت', '^وبدأت', '^وبدأ الحوار',
  'يعقد الآن', 'تعقد الآن',
  'دەستی پێکرد', 'دەستیپێکرد', 'دەست پێکرا', 'دەستپێکرا', 'دەستی پێ کرد', 'بەسترا',
  'ستیپێکرد', // misspelling seen in Awene's 17:13 post on 1 Dec
  'dest pê kir', 'destpêkir',
]

export const MEETING_ENDED = [
  'ended', 'ends', 'concluded', 'concludes', 'wrapped up', 'wraps up', 'final statement', 'closing statement',
  'adjourned', 'after the meeting', 'post meeting',
  'انتهى', 'انتهت', 'انتهاء', 'اختتام', 'اختتم', 'اختتمت', 'البيان الختامي', 'بعد انتهاء',
  'کۆتایی هات', 'کۆتایی پێهات', 'تەواو بوو', 'بەیاننامەی کۆتایی', 'ڕاگەیەندراوی کۆتایی', 'دوای کۆتایی',
  'bi dawî bû', 'daxuyaniya dawî', 'piştî civînê',
];

// Headlines about what happens BEFORE the dialogue ("…concluded, heading together to the
// dialogue", "met MPs ahead of the session") are never a start/end of the dialogue itself
// (Kurdistan24 17:58 and Al Hadath 16:49 on 1 Dec).
export const PRE_DIALOGUE = [
  'ahead of', 'before the', 'heading to', 'head to', 'heads to', 'on their way to', 'prior to', 'in preparation for',
  'قبيل', 'قبل اجتماع', 'قبل جلسة', 'قبل الحوار', 'التوجه', 'يتوجه', 'يتوجهان', 'يتوجهون', 'متوجهين', 'نحو اجتماع', 'تمهيدا', 'تمهيداً',
  'پێش کۆبوونەوە', 'پێش دیالۆگ', 'پێش گفتوگۆ', 'بەرەو کۆبوونەوە', 'بەرەو دیالۆگ', 'ئامادەکاری',
  'berî civîn', 'berî diyalog', 'ber bi civîn',
];

export const MEETING_POSTPONED = [
  'postpone', 'rescheduled', 'put off', 'called off', 'cancelled', 'canceled',
  'تأجيل', 'تأجل', 'تاجيل', 'أرجئ', 'إرجاء', 'إلغاء', 'ألغي',
  'دواخرا', 'دواخستن', 'هەڵوەشایەوە', 'هەڵوەشێندرایەوە',
  'hate paşxistin', 'paşxistin', 'betal',
];
