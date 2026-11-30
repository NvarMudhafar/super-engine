import { CURRENCIES, type Currency } from '../../shared/domain.ts';

export type Rates = Partial<Record<Currency, number>>;
export type Balances = Partial<Record<Currency, number>>;

const SYMBOL: Partial<Record<Currency, string>> = { USD: '$', EUR: '€', GBP: '£' };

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
  return symbol ? `${sign}${symbol}${abs}` : `${sign}${abs} ${cur}`;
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

export function balancesText(b: Balances | undefined, empty = '—'): string {
  const entries = Object.entries(b ?? {}).filter(([, v]) => v) as [Currency, number][];
  if (entries.length === 0) return empty;
  return entries.map(([cur, v]) => money(v, cur)).join(' · ');
}

const dateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', year: 'numeric', timeZone: 'UTC' });
const shortDateFmt = new Intl.DateTimeFormat('en-GB', { day: 'numeric', month: 'short', timeZone: 'UTC' });

export function date(iso: string | null | undefined, short = false): string {
  if (!iso) return '—';
  const d = new Date(iso.length === 10 ? `${iso}T00:00:00Z` : iso);
  if (Number.isNaN(d.getTime())) return iso;
  return (short ? shortDateFmt : dateFmt).format(d);
}

export function dateTime(iso: string | null | undefined): string {
  if (!iso) return '—';
  const d = new Date(iso);
  return d.toLocaleString('en-GB', { day: 'numeric', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' });
}

export function monthName(ym: string): string {
  const d = new Date(`${ym}-01T00:00:00Z`);
  return d.toLocaleString('en-GB', { month: 'long', year: 'numeric', timeZone: 'UTC' });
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
