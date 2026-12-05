import { TIME_ZONE } from '../shared/domain.ts';

export class ApiError extends Error {
  status: number;
  /** A stable word for apps to act on; the message is for people. */
  code?: string;
  constructor(status: number, message: string, code?: string) {
    super(message);
    this.status = status;
    this.code = code;
  }
}

export const badRequest = (msg: string) => new ApiError(400, msg);
export const notFound = (what = 'Not found') => new ApiError(404, what);
export const forbidden = (msg = 'You do not have permission to do that.') => new ApiError(403, msg);

const dayFormat = new Intl.DateTimeFormat('en-CA', {
  timeZone: TIME_ZONE,
  year: 'numeric',
  month: '2-digit',
  day: '2-digit',
});

/** Today's date in Erbil, as YYYY-MM-DD. */
export function today(now = new Date()): string {
  return dayFormat.format(now);
}

export function nowIso(): string {
  return new Date().toISOString();
}

export function isIsoDate(s: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(s)) return false;
  const d = new Date(`${s}T00:00:00Z`);
  return !Number.isNaN(d.getTime()) && d.toISOString().slice(0, 10) === s;
}

export function addDays(date: string, days: number): string {
  const d = new Date(`${date}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + days);
  return d.toISOString().slice(0, 10);
}

/** Add calendar months, clamping to the end of shorter months (Jan 31 + 1 → Feb 28). */
export function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const lastDay = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, lastDay));
  return target.toISOString().slice(0, 10);
}

export function monthStart(date: string): string {
  return `${date.slice(0, 7)}-01`;
}

/** Round half away from zero, so that round(-x) === -round(x). */
export function roundSym(x: number): number {
  return Math.sign(x) * Math.round(Math.abs(x));
}
