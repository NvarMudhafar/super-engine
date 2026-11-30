// Every source the tracker polls. `every` is the polling interval in seconds.
// type: rss | telegram | rudaw | gnews | bing
// group: kurdish | federal | intl | telegram | search  (drives the dashboard filters)
// lang:  en | ar | ku | auto (auto = detect per item)
// priority: always shown, and relevant posts are pushed even if not "breaking".
//
// All URLs below were checked live on 30 Nov 2026. To add a Telegram channel,
// copy a telegram line and change the handle (the channel must be public:
// https://t.me/s/<handle> has to show posts in a browser).

const gnews = (q, lang) => {
  const loc = lang === 'ar' ? 'hl=ar&gl=IQ&ceid=IQ:ar' : 'hl=en-US&gl=US&ceid=US:en';
  return `https://news.google.com/rss/search?q=${encodeURIComponent(q)}&${loc}`;
};
const bing = (q, lang) =>
  `https://www.bing.com/news/search?q=${encodeURIComponent(q)}&format=rss${lang === 'ar' ? '&setlang=ar' : ''}`;

export const SOURCES = [
  // ── Telegram (fastest) ────────────────────────────────────────────────────
  { id: 'tg-kurdistanwatch', name: 'Kurdistan Watch', type: 'telegram', handle: 'kurdistanwatch', group: 'telegram', lang: 'auto', every: 10, priority: true, home: 'https://t.me/s/kurdistanwatch' },
  { id: 'tg-k24en', name: 'Kurdistan24 English (TG)', type: 'telegram', handle: 'Kurdistan24English', group: 'telegram', lang: 'auto', every: 15 },
  { id: 'tg-k24ar', name: 'Kurdistan24 عربية (TG)', type: 'telegram', handle: 'K24Arabic', group: 'telegram', lang: 'auto', every: 15 },
  { id: 'tg-rudawar', name: 'Rudaw عربية (TG)', type: 'telegram', handle: 'rudawarabic', group: 'telegram', lang: 'auto', every: 15 },
  { id: 'tg-baghdadtoday', name: 'Baghdad Today (TG)', type: 'telegram', handle: 'baghdadtoday', group: 'telegram', lang: 'auto', every: 15 },
  { id: 'tg-hawlati', name: 'Hawlati (TG)', type: 'telegram', handle: 'hawlatinews', group: 'telegram', lang: 'auto', every: 20 },
  { id: 'tg-iraqipmo', name: 'Iraqi PM Media Office (TG)', type: 'telegram', handle: 'IraqiPMO', group: 'telegram', lang: 'auto', every: 20 },

  // ── Kurdish outlets ───────────────────────────────────────────────────────
  { id: 'rudaw-en', name: 'Rudaw', type: 'rudaw', url: 'https://www.rudaw.net/english', section: 'english', group: 'kurdish', lang: 'en', every: 40 },
  { id: 'rudaw-ckb', name: 'Rudaw کوردی', type: 'rudaw', url: 'https://www.rudaw.net/sorani', section: 'sorani', group: 'kurdish', lang: 'ku', every: 40 },
  { id: 'k24-en', name: 'Kurdistan24', type: 'rss', url: 'https://www.kurdistan24.net/en/rss.xml', group: 'kurdish', lang: 'en', every: 30 },
  { id: 'k24-ckb', name: 'Kurdistan24 کوردی', type: 'rss', url: 'https://www.kurdistan24.net/ckb/rss.xml', group: 'kurdish', lang: 'ku', every: 30 },
  { id: 'k24-ar', name: 'Kurdistan24 عربي', type: 'rss', url: 'https://www.kurdistan24.net/ar/rss.xml', group: 'kurdish', lang: 'ar', every: 30 },
  { id: 'k24-kmr', name: 'Kurdistan24 Kurmancî', type: 'rss', url: 'https://www.kurdistan24.net/kmr/rss.xml', group: 'kurdish', lang: 'ku', every: 60 },
  { id: 'shafaq-en', name: 'Shafaq News', type: 'rss', url: 'https://shafaq.com/rss/en', group: 'kurdish', lang: 'en', every: 30 },
  { id: 'shafaq-ar', name: 'شفق نيوز', type: 'rss', url: 'https://shafaq.com/rss/ar', group: 'kurdish', lang: 'ar', every: 30 },
  { id: 'shafaq-ku', name: 'Shafaq کوردی', type: 'rss', url: 'https://shafaq.com/rss/ku', group: 'kurdish', lang: 'ku', every: 60 },
  { id: 'gn-kurdish-sites', name: 'New Region · Kurdistan TV · 964 (via Google News)', type: 'gnews', group: 'kurdish', lang: 'auto', every: 60,
    url: gnews('site:thenewregion.com OR site:kurdistantv.net OR site:en.964media.com OR site:rudaw.net when:1d', 'en') },

  // ── Iraqi federal / Arabic ────────────────────────────────────────────────
  { id: 'baghdadtoday', name: 'بغداد اليوم', type: 'rss', url: 'https://baghdadtoday.news/rss', group: 'federal', lang: 'ar', every: 30 },
  { id: 'gn-iraqi-sites', name: 'INA · Alsumaria · 964 (via Google News)', type: 'gnews', group: 'federal', lang: 'auto', every: 60,
    url: gnews('site:ina.iq OR site:alsumaria.tv OR site:964media.com when:1d', 'ar') },
  { id: 'gn-ar-topic', name: 'Google News عربي', type: 'gnews', group: 'federal', lang: 'auto', every: 60,
    url: gnews('(أربيل OR كردستان OR كوردستان OR الإقليم) (بغداد OR الحوار OR زيدان OR النفط OR المنافذ) when:1d', 'ar') },

  // ── International ─────────────────────────────────────────────────────────
  { id: 'gn-wires', name: 'Reuters · AP · AFP · Bloomberg (via Google News)', type: 'gnews', group: 'intl', lang: 'en', every: 60,
    url: gnews('(Kurdistan OR Kurdish OR Erbil OR KRG OR Iraq) (site:reuters.com OR site:apnews.com OR site:afp.com OR site:bloomberg.com OR site:ft.com) when:2d', 'en') },
  { id: 'aljazeera', name: 'Al Jazeera', type: 'rss', url: 'https://www.aljazeera.com/xml/rss/all.xml', group: 'intl', lang: 'en', every: 60 },
  { id: 'almonitor', name: 'Al-Monitor', type: 'rss', url: 'https://www.al-monitor.com/rss', group: 'intl', lang: 'en', every: 90 },
  { id: 'aawsat-en', name: 'Asharq Al-Awsat', type: 'rss', url: 'https://english.aawsat.com/feed', group: 'intl', lang: 'en', every: 60 },
  { id: 'thenational', name: 'The National', type: 'rss', url: 'https://www.thenationalnews.com/arc/outboundfeeds/rss/?outputType=xml', group: 'intl', lang: 'en', every: 120 },

  // ── Wide-net searches ─────────────────────────────────────────────────────
  { id: 'gn-en-topic', name: 'Google News', type: 'gnews', group: 'search', lang: 'auto', every: 60,
    url: gnews('(Kurdistan OR KRG OR Erbil OR Kurdish) (Baghdad OR dialogue OR Zaidan OR Zaidi OR oil OR budget OR crossings) when:1d', 'en') },
  { id: 'bing-en', name: 'Bing News', type: 'bing', group: 'search', lang: 'auto', every: 60, url: bing('Kurdistan Baghdad', 'en') },
  { id: 'bing-ar', name: 'Bing News عربي', type: 'bing', group: 'search', lang: 'auto', every: 60, url: bing('أربيل بغداد', 'ar') },
];

// Shown in the Sources panel so it is clear what is (and is not) covered.
export const NOTES = [
  'X @KurdistanWatch: X no longer lets anyone read posts for free (its public timeline feed returns posts from 2025). Kurdistan Watch\'s own Telegram channel is polled every 10 s instead. For their X-only posts, turn on post notifications for @KurdistanWatch in the X app.',
  'INA, Alsumaria, 964 and The New Region block automated readers or publish no feed, so they arrive via Google News, usually 5–20 minutes after publication.',
];
