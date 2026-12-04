/**
 * CSV files that open cleanly in Excel: UTF-8 with a byte-order mark (so
 * Kurdish shows correctly), commas, CRLF line ends, amounts as plain
 * numbers and dates as YYYY-MM-DD.
 */
import { CURRENCIES, type Currency } from '../../shared/domain.ts';

export type Cell = string | number | null | undefined;

export interface Column<R> {
  label: string;
  value: (row: R) => Cell;
  /** Text people typed (names, notes): guarded against spreadsheet formulas. */
  typed?: boolean;
}

/**
 * A cell starting with = + - @ (or a tab or carriage return) can run as a
 * formula when the file is opened in a spreadsheet, so typed text gets a
 * leading apostrophe, as OWASP recommends for CSV injection.
 */
const FORMULA = /^[=+\-@\t\r]/;
const QUOTE = /[",\r\n]|^\s|\s$/;

export function csvCell(value: Cell, typed = false): string {
  if (value == null) return '';
  // Direction isolates keep mixed Kurdish and Latin text in order on screen;
  // a spreadsheet cell doesn't need them.
  let s = String(value).replace(/[\u2066-\u2069]/g, '');
  if (typed && FORMULA.test(s)) s = `'${s}`;
  return QUOTE.test(s) ? `"${s.replace(/"/g, '""')}"` : s;
}

export function toCsv<R>(columns: Column<R>[], rows: R[]): string {
  const lines = [columns.map((c) => csvCell(c.label)).join(',')];
  for (const row of rows) lines.push(columns.map((c) => csvCell(c.value(row), c.typed)).join(','));
  return `\uFEFF${lines.join('\r\n')}\r\n`;
}

/** Hundredths to a plain number with the currency's decimals: 119600 USD → "1196.00". */
export function csvAmount(minor: number | null | undefined, cur: Currency | string | null | undefined): string {
  if (minor == null) return '';
  const decimals = cur && cur in CURRENCIES ? CURRENCIES[cur as Currency].decimals : 2;
  return (minor / 100).toFixed(decimals);
}

/** What happened when the file was offered. */
export type SaveOutcome = 'saved' | 'declined';

/**
 * Hand the file to the person. Inside claude.ai the page may not download
 * by itself, so it asks through the `downloads` capability (they confirm);
 * anywhere else it is an ordinary browser download.
 */
export async function saveFile(filename: string, text: string, type = 'text/csv'): Promise<SaveOutcome> {
  const host = (window as unknown as { claude?: { use(name: string): Promise<unknown> } }).claude;
  if (host) {
    const downloads = (await host.use('downloads').catch(() => null)) as {
      save(r: { filename: string; data: Blob }): Promise<unknown>;
    } | null;
    if (downloads) {
      try {
        await downloads.save({ filename, data: new Blob([text], { type }) });
        return 'saved';
      } catch (e) {
        if ((e as { code?: string }).code === 'declined') return 'declined';
        throw new Error((e as { message?: string }).message || 'The file could not be saved here.');
      }
    }
  }
  const url = URL.createObjectURL(new Blob([text], { type }));
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.append(a);
  a.click();
  a.remove();
  setTimeout(() => URL.revokeObjectURL(url), 10_000);
  return 'saved';
}
