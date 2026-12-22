import { CURRENCIES, type Currency } from '../../shared/domain.ts';
import { FSI, getLang, LRI, PDI } from './i18n.tsx';

export type Rates = Partial<Record<Currency, number>>;
export type Balances = Partial<Record<Currency, number>>;

const SYMBOL: Partial<Record<Currency, string>> = { USD: '$', EUR: '€', GBP: '£' };
/** The dinar after an amount: Kurdish and Arabic spell it differently (ی / ي). */
const DINAR = { ckb: 'دینار', ar: 'دينار' };
const DOLLAR = { ckb: 'دۆلار', ar: 'دولار' };

const formatters = new Map<string, Intl.NumberFormat>();
function nf(decimals: number, compact = false) {
  const key = `${decimals}:${compact}`;
  let f = formatters.get(key);
  if (!f) {
    f = new Intl.NumberFormat('en-US', compact
      ? { notation: 'compact', maximumFractionDigits: 1 }
      : { minimumFractionDigits: decimals, maximumFractionDigits: decimals });
    formatters.set(key, f);
  }
  return f;
}

/** Hundredths → "$1,234.50", "1,450,000 IQD", "−€20.00". */
export function money(minor: number | null | undefined, cur: Currency, opts: { compact?: boolean; sign?: boolean } = {}): string {
  if (minor == null) return '—';
  const value = minor / 100;
  const abs = nf(CURRENCIES[cur].decimals, opts.compact).format(Math.abs(value));
  const sign = value < 0 ? '−' : opts.sign && value > 0 ? '+' : '';
  const symbol = SYMBOL[cur];
  // U+2060 keeps "−" and "$" together when a line wraps.
  const figure = symbol ? `${sign}${sign ? '\u2060' : ''}${symbol}${abs}` : `${sign}${abs}`;
  const lang = getLang();
  if (lang === 'en') return symbol ? figure : `${figure} ${cur}`;
  // Kurdish and Arabic read right to left: keep the figure (and its minus
  // sign) in one left-to-right piece. Dinars read as "دینار" (Kurdish) or
  // "دينار" (Arabic) after the amount.
  if (symbol) return LRI + figure + PDI;
  return cur === 'IQD' ? `${LRI}${figure}${PDI} ${DINAR[lang]}` : `${LRI}${figure} ${cur}${PDI}`;
}

/** A profit or loss: "+$25.00" or "−$10.00". The sign carries the meaning,
 *  so it reads right without colour; profitTone() adds the colour. */
export function profitText(minor: number | null | undefined, cur: Currency, opts: { compact?: boolean } = {}): string {
  return money(minor, cur, { ...opts, sign: true });
}

/** Class for a profit figure: Folio teal when up, red when down. */
export function profitTone(minor: number | null | undefined): '' | 'pos' | 'neg' {
  return minor == null || minor === 0 ? '' : minor < 0 ? 'neg' : 'pos';
}

/** A number with the currency's decimals and no symbol, for inputs and tables. */
export function plain(minor: number, cur: Currency): string {
  return nf(CURRENCIES[cur].decimals).format(minor / 100);
}

/** Parse what someone typed ("1,450,000", "99.5") into hundredths, or null. */
export function parseMoney(text: string, cur: Currency): number | null {
  const cleaned = text.replace(/[,\s]/g, '').replace(/[^\d.-]/g, '');
  if (!cleaned || cleaned === '-' || cleaned === '.') return null;
  const n = Number(cleaned);
  if (!Number.isFinite(n)) return null;
  const decimals = CURRENCIES[cur].decimals;
  const factor = 10 ** decimals;
  return Math.round(Math.round(n * factor) * (100 / factor));
}

/** Round hundredths to what the currency actually uses (whole dinars for IQD). */
export function roundTo(minor: number, cur: Currency): number {
  const step = 100 / 10 ** CURRENCIES[cur].decimals;
  return Math.round(minor / step) * step;
}

/** "$900.00 · 375,000 IQD": totals in each currency, less what was refunded unless told otherwise. */
export function totalsText(list: { currency: Currency; amount: number; refunded?: number }[], gross = false): string {
  return list.map((s) => money(s.amount - (gross ? 0 : (s.refunded ?? 0)), s.currency)).join(' · ');
}

export function balancesText(b: Balances | undefined, empty = '—'): string {
  const entries = Object.entries(b ?? {}).filter(([, v]) => v) as [Currency, number][];
  if (entries.length === 0) return empty;
  return entries.map(([cur, v]) => money(v, cur)).join(' · ');
}

/*
 * Dates. Browsers carry no Kurdish calendar names, and their Arabic ones are
 * Egyptian ("يناير"), so both are put together here with the month names used
 * in Iraq, and Western digits to match the amounts beside them:
 * "1 کانوونی یەکەم 2026", "1 كانون الأول 2026".
 */
const CKB_MONTHS = [
  'کانوونی دووەم',
  'شوبات',
  'ئازار',
  'نیسان',
  'ئایار',
  'حوزەیران',
  'تەممووز',
  'ئاب',
  'ئەیلوول',
  'تشرینی یەکەم',
  'تشرینی دووەم',
  'کانوونی یەکەم',
];

const AR_MONTHS = [
  'كانون الثاني',
  'شباط',
  'آذار',
  'نيسان',
  'أيار',
  'حزيران',
  'تموز',
  'آب',
  'أيلول',
  'تشرين الأول',
  'تشرين الثاني',
  'كانون الأول',
];

/** Iraqi month names in the current right-to-left language, or null in English. */
function months(): string[] | null {
  const lang = getLang();
  return lang === 'ckb' ? CKB_MONTHS : lang === 'ar' ? AR_MONTHS : null;
}

const dateFormats = new Map<string, Intl.DateTimeFormat>();
function df(opts: Intl.DateTimeFormatOptions, key: string): Intl.DateTimeFormat {
  let f = dateFormats.get(key);
  if (!f) {
    f = new Intl.DateTimeFormat('en-GB', opts);
    dateFormats.set(key, f);
  }
  return f;
}

export function date(iso: string | null | undefined, short = false): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  const names = months();
  if (names) {
    const dm = `${d.getUTCDate()} ${names[d.getUTCMonth()]}`;
    // Isolated, so the day number stays with its month next to Latin text.
    return FSI + (short ? dm : `${dm} ${d.getUTCFullYear()}`) + PDI;
  }
  return short
    ? df({ day: 'numeric', month: 'short', timeZone: 'UTC' }, 'short').format(d)
    : df({ day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' }, 'long').format(d);
}

/** A moment in Kurdistan's time, e.g. a sign-in. */
export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  if (months()) {
    const [day, time] = new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad', hourCycle: 'h23', year: 'numeric', month: '2-digit', day: '2-digit', hour: '2-digit', minute: '2-digit' })
      .format(d)
      .split(', ');
    return `${FSI}${date(day)}، ${LRI}${time}${PDI}${PDI}`;
  }
  return df({ day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit', timeZone: 'Asia/Baghdad' }, 'time').format(d);
}

export function monthName(ym: string): string {
  const d = new Date(`${ym}-01T00:00:00Z`);
  const names = months();
  if (names) return `${FSI}${names[d.getUTCMonth()]} ${d.getUTCFullYear()}${PDI}`;
  return df({ month: 'long', year: 'numeric', timeZone: 'UTC' }, 'month').format(d);
}

/* ------------------------------------------------------------ exchange */

/**
 * The way people quote a pair here: 1 unit of the stronger currency in units
 * of the weaker one ("1 USD = 1,500 IQD"), never 0.000667.
 */
export function pair(a: Currency, b: Currency, rates: Rates) {
  const ra = rates[a] ?? 0;
  const rb = rates[b] ?? 0;
  const [major, minor] = ra <= rb ? [a, b] : [b, a];
  const rate = ra && rb ? (rates[minor]! / rates[major]!) : 0;
  return { major, minor, rate };
}

/** Convert an amount between two currencies at a quoted major→minor rate. */
export function convert(minorUnits: number, from: Currency, to: Currency, major: Currency, rate: number): number {
  if (from === to || !rate) return minorUnits;
  const raw = from === major ? minorUnits * rate : minorUnits / rate;
  return roundTo(raw, to);
}

/** Value in the base currency at the given rates (hundredths), or null if a rate is missing. */
export function toBase(minorUnits: number, cur: Currency, base: Currency, rates: Rates): number | null {
  if (cur === base) return minorUnits;
  const from = rates[cur];
  const to = rates[base];
  if (!from || !to) return null;
  return Math.round((minorUnits * to) / from);
}

/** "1 USD = 1,460 IQD"; in Kurdish "1 دۆلار = 1,460 دینار", in Arabic "1 دولار = 1,460 دينار". */
export function usdRate(cur: Currency, rate: number): string {
  const lang = getLang();
  return lang === 'en'
    ? `1 USD = ${rateText(rate)} ${cur}`
    : `1 ${DOLLAR[lang]} = ${rateText(rate)} ${cur === 'IQD' ? DINAR[lang] : cur}`;
}

export function rateText(r: number): string {
  if (!r) return '—';
  const digits = r >= 100 ? 0 : r >= 1 ? 4 : 6;
  return new Intl.NumberFormat('en-US', { maximumFractionDigits: digits }).format(r);
}

export function todayIso(): string {
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Baghdad' }).format(new Date());
}

export function addMonthsIso(iso: string, months: number): string {
  const [y, m] = iso.split('-').map(Number);
  const d = new Date(Date.UTC(y, m - 1 + months, 1));
  return d.toISOString().slice(0, 10);
}

export function monthStartIso(iso: string): string {
  return `${iso.slice(0, 7)}-01`;
}

export function monthEndIso(iso: string): string {
  const [y, m] = iso.split('-').map(Number);
  return new Date(Date.UTC(y, m, 0)).toISOString().slice(0, 10);
}
