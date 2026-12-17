/**
 * What a booking knows about the trip beyond the sale: flights and tickets,
 * passports, and where a visa application is. Shared by the server, the
 * website and the iPhone app's API.
 */

/** A flight on a ticket. */
export interface Segment {
  airline: string;
  flight: string;
  /** Booking class letter, when shown. */
  cls: string | null;
  /** YYYY-MM-DD. */
  date: string;
  from: string;
  to: string;
  /** HH:MM, local time. */
  depart: string | null;
  arrive: string | null;
  /** Arrives the day after (or later): shown as +1. */
  nextDay: boolean;
}

export interface Ticket {
  number: string;
  passenger: string | null;
}

export interface Passport {
  name: string;
  number: string;
  nationality: string | null;
  /** YYYY-MM-DD. */
  expiry: string | null;
}

/** The airlines Iraqi and Kurdish agencies sell most, for the route line. */
export const AIRLINES: Record<string, string> = {
  IA: 'Iraqi Airways',
  IF: 'Fly Baghdad',
  TK: 'Turkish Airlines',
  VF: 'AJet',
  PC: 'Pegasus',
  XQ: 'SunExpress',
  QR: 'Qatar Airways',
  EK: 'Emirates',
  FZ: 'flydubai',
  EY: 'Etihad',
  G9: 'Air Arabia',
  '3L': 'Air Arabia Abu Dhabi',
  RJ: 'Royal Jordanian',
  ME: 'Middle East Airlines',
  GF: 'Gulf Air',
  KU: 'Kuwait Airways',
  WY: 'Oman Air',
  SV: 'Saudia',
  XY: 'flynas',
  F3: 'flyadeal',
  MS: 'EgyptAir',
  J2: 'Azerbaijan Airlines',
  A3: 'Aegean',
  OS: 'Austrian',
  LH: 'Lufthansa',
  AF: 'Air France',
  KL: 'KLM',
  BA: 'British Airways',
  W5: 'Mahan Air',
  IR: 'Iran Air',
  UX: 'Air Europa',
  PS: 'Ukraine International',
  SU: 'Aeroflot',
  QS: 'Smartwings',
};

/** "TK 789", "tk789" or "IA 0123" to the airline code and flight number; null when it isn't one. */
export function parseFlightCode(text: string): { airline: string; flight: string } | null {
  const m = /^([A-Z0-9]{2})\s*(\d{1,4})$/.exec(text.trim().toUpperCase());
  return m && /[A-Z]/.test(m[1]) ? { airline: m[1], flight: m[2] } : null;
}

/** "EBL → IST → EBL" (and " · " between trips that don't connect). */
export function routeText(segments: Segment[]): string {
  const trips: string[][] = [];
  for (const s of segments) {
    const last = trips[trips.length - 1];
    if (last && last[last.length - 1] === s.from) last.push(s.to);
    else trips.push([s.from, s.to]);
  }
  return trips.map((t) => t.join(' → ')).join(' · ');
}

/** "EBL → IST → EBL, Turkish Airlines": a ticket's description from its flights. */
export function flightsDescription(segments: Segment[]): string {
  if (!segments.length) return '';
  const airlines = [...new Set(segments.map((s) => AIRLINES[s.airline] ?? s.airline))];
  return `${routeText(segments)}, ${airlines.join(' / ')}`;
}

/** A visa application, from the day the agency takes it to the day it's handed over. */
export const VISA_STAGES = ['received', 'submitted', 'approved', 'rejected', 'delivered'] as const;
export type VisaStage = (typeof VISA_STAGES)[number];
export const VISA_STAGE_LABELS: Record<VisaStage, string> = {
  received: 'Received',
  submitted: 'Submitted',
  approved: 'Approved',
  rejected: 'Rejected',
  delivered: 'Delivered',
};
/** Still being worked on: not handed over and not refused. */
export const visaOpen = (stage: string | null | undefined) => stage === 'received' || stage === 'submitted' || stage === 'approved';

/** Most countries want a passport valid this many months after arrival. */
export const PASSPORT_MONTHS = 6;

/**
 * A passport that won't do for the trip: it ends before the travel date
 * ('ends'), or less than six months after it ('short'). With no travel date,
 * today stands in. Null when it's fine or the expiry isn't known.
 */
export type PassportIssue = 'ends' | 'short';
export function passportIssue(expiry: string | null | undefined, travelDate: string | null | undefined, today: string): PassportIssue | null {
  if (!expiry) return null;
  const from = travelDate || today;
  if (expiry < from) return 'ends';
  if (expiry < addMonths(from, PASSPORT_MONTHS)) return 'short';
  return null;
}

/** The worst issue among a booking's passports. */
export function worstPassportIssue(passports: { expiry: string | null }[] | null | undefined, travelDate: string | null | undefined, today: string): PassportIssue | null {
  let worst: PassportIssue | null = null;
  for (const p of passports ?? []) {
    const issue = passportIssue(p.expiry, travelDate, today);
    if (issue === 'ends') return 'ends';
    if (issue) worst = issue;
  }
  return worst;
}

function addMonths(date: string, months: number): string {
  const [y, m, d] = date.split('-').map(Number);
  const target = new Date(Date.UTC(y, m - 1 + months, 1));
  const last = new Date(Date.UTC(target.getUTCFullYear(), target.getUTCMonth() + 1, 0)).getUTCDate();
  target.setUTCDate(Math.min(d, last));
  return target.toISOString().slice(0, 10);
}

/** Nights between check-in and check-out. */
export function nights(from: string | null | undefined, to: string | null | undefined): number | null {
  if (!from || !to || to <= from) return null;
  return Math.round((Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000);
}
