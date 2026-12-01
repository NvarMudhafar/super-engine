// Text utilities: HTML stripping, Arabic/Kurdish/Latin normalization, language detection.

const NAMED = { rlm: '', lrm: '', zwnj: '\u200c', zwj: '', amp: '&', lt: '<', gt: '>', quot: '"', apos: "'", nbsp: ' ', laquo: '«', raquo: '»', hellip: '…', mdash: '—', ndash: '–', rsquo: '’', lsquo: '‘', rdquo: '”', ldquo: '“' };

export function decodeEntities(s) {
  return String(s ?? '').replace(/&(#x[0-9a-f]+|#\d+|[a-z]+);/gi, (m, e) => {
    if (e[0] === '#') {
      const code = e[1] === 'x' || e[1] === 'X' ? parseInt(e.slice(2), 16) : parseInt(e.slice(1), 10);
      try { return Number.isFinite(code) ? String.fromCodePoint(code) : m; } catch { return m; }
    }
    return NAMED[e.toLowerCase()] ?? m;
  });
}

export function stripHtml(s) {
  return decodeEntities(
    String(s ?? '')
      .replace(/<(script|style)[\s\S]*?<\/\1>/gi, ' ')
      .replace(/<br\s*\/?>/gi, '\n')
      .replace(/<\/(p|div|li|h\d)>/gi, '\n')
      .replace(/<[^>]+>/g, ''),
  )
    .replace(/[ \t ]+/g, ' ')
    .replace(/ *\n[\s]*/g, '\n')
    .trim();
}

// Map Arabic and Kurdish letter variants onto one skeleton so that spelling
// differences between outlets (and between Arabic and Sorani orthography)
// do not defeat keyword matching.
const LETTER_MAP = {
  'ك': 'ک', 'ي': 'ی', 'ى': 'ی', 'ة': 'ه', 'ە': 'ه', 'ۀ': 'ه', 'ھ': 'ه', 'ڕ': 'ر', 'ڵ': 'ل',
  'ێ': 'ی', 'ۆ': 'و', 'ٱ': 'ا', 'ؤ': 'و', 'أ': 'ا', 'إ': 'ا', 'آ': 'ا',
};
const LETTER_RE = new RegExp(`[${Object.keys(LETTER_MAP).join('')}]`, 'g');

export function normalize(s) {
  let t = String(s ?? '').normalize('NFKC').toLowerCase();
  // Decompose, then drop Latin combining marks (ê→e, ş→s) and Arabic harakat/hamza marks.
  t = t.normalize('NFD').replace(/[̀-ًͯ-ٰٟ]/g, '');
  t = t.replace(LETTER_RE, (c) => LETTER_MAP[c]);
  t = t.replace(/[ـ​-‏؜⁦-⁩]/g, ''); // tatweel, zero-width, bidi marks
  t = t.replace(/[٠-٩]/g, (d) => String(d.charCodeAt(0) - 0x0660));
  t = t.replace(/[۰-۹]/g, (d) => String(d.charCodeAt(0) - 0x06F0));
  t = t.replace(/[^\p{L}\p{N}]+/gu, ' ').trim();
  return ` ${t} `;
}

const LATIN_TERM = /^[a-z0-9 ]+$/;

// Compile a list of terms into matchers that report the first index of a hit.
export function compileTerms(terms) {
  const seen = new Set();
  const out = [];
  for (const raw of terms) {
    // A leading "^" makes an Arabic-script term match only at the start of a word
    // (so "بدأ الحوار" = "began" does not match inside "يبدأ الحوار" = "begins").
    const wordStart = raw.startsWith('^');
    const n = normalize(wordStart ? raw.slice(1) : raw).trim();
    if (!n || seen.has(n)) continue;
    seen.add(n);
    out.push({ raw: wordStart ? raw.slice(1) : raw, needle: LATIN_TERM.test(n) || wordStart ? ` ${n}` : n });
  }
  return out;
}

export function findTerms(compiled, normText) {
  const hits = [];
  for (const t of compiled) {
    const i = normText.indexOf(t.needle);
    if (i !== -1) hits.push({ term: t.raw, index: i });
  }
  return hits;
}

const KURDISH_LETTERS = /[ەێۆڵڕڤ]/g; // ە ێ ۆ ڵ ڕ ڤ
const KURMANJI_LETTERS = /[êîûşçÊÎÛŞÇ]/g;

export function detectLang(text, fallback = 'en') {
  const t = String(text ?? '');
  const arabicScript = (t.match(/[؀-ۿ]/g) || []).length;
  const latin = (t.match(/[A-Za-z]/g) || []).length;
  if (arabicScript > latin) return (t.match(KURDISH_LETTERS) || []).length >= 2 ? 'ku' : 'ar';
  if (latin > 0) return (t.match(KURMANJI_LETTERS) || []).length >= 2 ? 'ku' : 'en';
  return fallback;
}

const STOP = new Set(normalize(
  'the a an of to in on for and with from by at as is are was be after over amid about its it this that new says said ' +
  'في من على إلى الى عن مع بعد أن ان التي الذي هذا هذه قال يقول و لە بۆ و لەگەڵ کە ئەو ئەم دوای',
).trim().split(' '));

export function tokens(normText) {
  return new Set(normText.trim().split(' ').filter((w) => w.length >= 3 && !STOP.has(w)));
}

export function jaccard(a, b) {
  if (!a.size || !b.size) return 0;
  let inter = 0;
  for (const w of a) if (b.has(w)) inter++;
  return inter / (a.size + b.size - inter);
}

export function parseDate(s) {
  if (!s) return null;
  const t = Date.parse(String(s).trim());
  return Number.isFinite(t) ? t : null;
}
