/**
 * Reading a reservation (PNR) as the ticketing screens show it: Amadeus,
 * Galileo / Travelport and Sabre. An agent copies the display and pastes it;
 * this pulls out what a booking needs, with no airline contract or API:
 *
 *   - the record locator (the GDS's, or the airline's when that's all there is)
 *   - passengers, in the order listed ("MOHAMMAD ALI" from "ALI/MOHAMMAD MR")
 *   - flights: airline, number, class, date, from, to, departure and arrival
 *   - ticket numbers ("235-2401234567"), with the passenger when the display says
 *   - passports from SSR DOCS: number, nationality, expiry
 *
 * Anything it can't find is left out, never guessed. Pure: the website reads a
 * paste in the browser, and the server reads one for the iPhone app
 * (POST /api/pnr), with the same results.
 */

export interface PnrSegment {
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

export interface PnrTicket {
  number: string;
  passenger: string | null;
}

export interface PnrPassport {
  name: string;
  number: string;
  nationality: string | null;
  /** YYYY-MM-DD. */
  expiry: string | null;
}

export interface Pnr {
  locator: string | null;
  passengers: string[];
  segments: PnrSegment[];
  tickets: PnrTicket[];
  passports: PnrPassport[];
}

const MONTHS = ['JAN', 'FEB', 'MAR', 'APR', 'MAY', 'JUN', 'JUL', 'AUG', 'SEP', 'OCT', 'NOV', 'DEC'];
const TITLES = /\s+(MR|MRS|MS|MISS|MSTR|MASTER|DR|CHD|INF|PROF|SHEIKH)\.?$/;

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

/** "15JAN" (+ "85" or "2027") to YYYY-MM-DD; a missing year is the one that puts it nearest after `after`. */
function day(token: string, after: string): string | null {
  const m = /^(\d{1,2})([A-Z]{3})(\d{2}|\d{4})?$/.exec(token);
  if (!m) return null;
  const month = MONTHS.indexOf(m[2]);
  if (month < 0) return null;
  const d = Number(m[1]);
  const pad = (n: number) => String(n).padStart(2, '0');
  if (m[3]) {
    const y = m[3].length === 4 ? Number(m[3]) : 2000 + Number(m[3]);
    return `${y}-${pad(month + 1)}-${pad(d)}`;
  }
  // No year: this year's date if it isn't well before `after`, else next year's.
  let y = Number(after.slice(0, 4));
  const iso = (year: number) => `${year}-${pad(month + 1)}-${pad(d)}`;
  if (iso(y) < shift(after, -60)) y++;
  return iso(y);
}

function shift(date: string, days: number): string {
  const t = new Date(`${date}T00:00:00Z`);
  t.setUTCDate(t.getUTCDate() + days);
  return t.toISOString().slice(0, 10);
}

/** "0310", "310A", "1250A", "850P" to "03:10", "03:10", "00:50", "20:50". */
function time(token: string | undefined): string | null {
  if (!token) return null;
  const m = /^(\d{1,2})(\d{2})([APN])?$/.exec(token);
  if (!m) return null;
  let h = Number(m[1]);
  const min = m[2];
  if (m[3] === 'P' && h < 12) h += 12;
  if (m[3] === 'A' && h === 12) h = 0;
  if (h > 23 || Number(min) > 59) return null;
  return `${String(h).padStart(2, '0')}:${min}`;
}

/** "ALI/MOHAMMAD MR" to "MOHAMMAD ALI". */
export function readableName(gds: string): string {
  const clean = gds.replace(/\(.*$/, '').trim().replace(TITLES, '').trim();
  const [surname, given] = clean.split('/').map((s) => s.trim().replace(/\s+/g, ' '));
  return given ? `${given} ${surname}` : surname;
}

/** A flight line in any of the three displays. */
const SEGMENT = new RegExp(
  [
    '^\\s*\\d{1,2}\\.?\\s+', // line number
    '([A-Z0-9]{2})\\s*(\\d{1,4})\\s*([A-Z])?\\s+', // airline, flight, class
    '(\\d{1,2}[A-Z]{3})\\s+', // date
    '(?:[A-Z]{2}\\s+|\\d\\s+|\\*?[A-Z]{2}\\s+)?', // weekday (Sabre/Amadeus digit, Galileo letters)
    '([A-Z]{3})\\s?([A-Z]{3})\\s*\\*?\\s*', // from, to
    '[A-Z]{2}\\d{1,3}\\s+', // status and seats (HK2, SS1, TK3)
    '(\\d{3,4}[APN]?)\\s+(\\d{3,4}[APN]?)', // departs, arrives
    '([^\\n]*)$',
  ].join(''),
);

export function parsePnr(text: string, today: string): Pnr {
  const lines = text
    .toUpperCase()
    .replace(/\r/g, '')
    .split('\n')
    .map((l) => l.replace(/\s+$/, ''));

  /* ------------------------------------------------------------ flights */
  const segments: PnrSegment[] = [];
  let firstSegmentLine = lines.length;
  let airlineLocator: string | null = null;
  let after = today;
  lines.forEach((line, i) => {
    const m = SEGMENT.exec(line);
    if (!m) return;
    const [, airline, flight, cls, dateToken, from, to, dep, arr, rest] = m;
    const date = day(dateToken, after);
    if (!date || from === to) return;
    firstSegmentLine = Math.min(firstSegmentLine, i);
    after = date;
    // An arrival day shown after the times (Amadeus "26JAN"), or +1 / ‡ / ¥ (Galileo, Sabre).
    const arrivalDay = /^\s*(?:\+1|#1|‡|¥1?|\*1)/.test(rest) || (() => {
      const next = /^\s*(\d{1,2}[A-Z]{3})\b/.exec(rest);
      const d = next && day(next[1], date);
      return !!d && d > date;
    })();
    segments.push({
      airline,
      flight: String(Number(flight)),
      cls: cls ?? null,
      date,
      from,
      to,
      depart: time(dep),
      arrive: time(arr),
      nextDay: arrivalDay,
    });
    const own = /\b([A-Z0-9]{2})\/([A-Z0-9]{6})\b/.exec(rest) ?? /\*([A-Z0-9]{6})\b/.exec(rest);
    if (own && !airlineLocator) airlineLocator = own[own.length - 1];
  });

  /* ------------------------------------------------------------- record locator */
  let locator: string | null = null;
  for (const line of lines) {
    // Amadeus: the RP line ends with it.
    const rp = /^RP\/\S+.*\s([A-Z0-9]{6})\s*$/.exec(line);
    if (rp) {
      locator = rp[1];
      break;
    }
  }
  if (!locator) {
    // Sabre: the signature line, "… 0915/12DEC26 SFMQ2P".
    for (const line of lines) {
      const s = /\b\d{4}\/\d{2}[A-Z]{3}\d{2}\s+([A-Z]{6})\b/.exec(line);
      if (s) {
        locator = s[1];
        break;
      }
    }
  }
  if (!locator) {
    // Galileo: the first line starts with it ("SFMQ2P/LB EBLOU …"), or the first line is only it.
    const first = lines.find((l) => l.trim()) ?? '';
    const g = /^\s*([A-Z0-9]{6})\/[A-Z0-9]{2}\s/.exec(first) ?? /^\s*([A-Z0-9]{6})\s*$/.exec(first);
    if (g && /[A-Z]/.test(g[1])) locator = g[1];
  }
  locator ??= airlineLocator;

  /* ------------------------------------------------------------- passengers */
  const passengers: string[] = [];
  const gdsNames: string[] = [];
  const nameArea = lines.slice(0, firstSegmentLine === lines.length ? lines.length : firstSegmentLine);
  for (const line of nameArea) {
    if (/^RP\//.test(line)) continue;
    // "1.ALI/MOHAMMAD MR  2.ALI/FATIMA MRS" or "1.1ALI/MOHAMMAD MR 2.1ALI/FATIMA MRS"
    const re = /(?:^|\s)\d{1,2}\.\d?([A-Z][A-Z' -]*\/[A-Z][A-Z' -]*?)(?=\s*\(|\s{2,}|\s+\d{1,2}\.\d?[A-Z]|$)(\([^)]*\))?/g;
    for (const m of line.matchAll(re)) {
      const raw = m[1].trim();
      gdsNames.push(raw.replace(TITLES, '').trim());
      passengers.push(readableName(raw));
      // An infant travelling on this passenger's lap: "(INFALI/SARA/10JAN25)" or "(INF/SARA/10JAN25)".
      const inf = m[2] && /^\(INF([A-Z' -]*)\/([A-Z' -]+)/.exec(m[2]);
      if (inf) {
        const surname = inf[1].trim() || raw.split('/')[0].trim();
        passengers.push(`${inf[2].trim()} ${surname}`);
        gdsNames.push(`${surname}/${inf[2].trim()}`);
      }
    }
  }

  /* ------------------------------------------------------------- tickets */
  const tickets: PnrTicket[] = [];
  const seen = new Set<string>();
  const nameByNumber = (n: number) => (n >= 1 && n <= passengers.length ? passengers[n - 1] : null);
  for (const line of lines) {
    if (!/\b(FA|FHE|TKT|TKTT|TE|TICKET|ETKT|TKNE)\b|^\s*\d+\.\s+[A-Z0-9]{2}‡/.test(line)) continue;
    for (const m of line.matchAll(/\b(\d{3})[- ]?(\d{4})[ ]?(\d{6})\b/g)) {
      const number = `${m[1]}-${m[2]}${m[3]}`;
      if (seen.has(number)) continue;
      seen.add(number);
      // Amadeus "…/P2", Sabre "-AT ALI/M" or "1.1ALI MOHAMMAD MR".
      const p = /\/P(\d{1,2})\b/.exec(line);
      let passenger = p ? nameByNumber(Number(p[1])) : null;
      if (!passenger) {
        const byName = gdsNames.findIndex((g) => {
          const [sur, giv] = g.split('/');
          return line.includes(`${sur}/${giv}`) || line.includes(`${sur} ${giv}`) || (giv && line.includes(`${sur}/${giv[0]}`));
        });
        if (byName >= 0) passenger = passengers[byName];
      }
      tickets.push({ number, passenger });
    }
  }
  // Sabre's accounting line shows the airline code and ten digits: "TK‡ 2401234567".
  if (!tickets.length) {
    const sabreAirline = segments[0]?.airline;
    for (const line of lines) {
      const m = /^\s*\d+\.\s+([A-Z0-9]{2})[‡ ]\s*(\d{10})\//.exec(line);
      if (m && sabreAirline) {
        const p = gdsNames.findIndex((g) => line.includes(g.replace('/', ' ')));
        tickets.push({ number: m[2], passenger: p >= 0 ? passengers[p] : null });
      }
    }
  }

  /* ------------------------------------------------------------- passports (SSR DOCS) */
  const passports: PnrPassport[] = [];
  for (const line of lines) {
    // …DOCS TK HK1 P/IRQ/A12345678/IRQ/12JAN85/M/15MAR27/ALI/MOHAMMAD…
    const m = /DOCS[A-Z0-9 ]*?[ \/]P\/([A-Z]{3})?\/([A-Z0-9]{5,20})\/([A-Z]{3})?\/(\d{2}[A-Z]{3}\d{2})?\/([A-Z]{1,2})?\/(\d{2}[A-Z]{3}\d{2})\/([A-Z' -]+)\/([A-Z' -]+?)(?=\/|-|\s{2,}|$)/.exec(line);
    if (!m) continue;
    const [, , number, nationality, , , expiryToken, surname, given] = m;
    const expiryMatch = /^(\d{2})([A-Z]{3})(\d{2})$/.exec(expiryToken);
    const expiry = expiryMatch ? day(`${expiryMatch[1]}${expiryMatch[2]}${2000 + Number(expiryMatch[3])}`, today) : null;
    if (passports.some((p) => p.number === number)) continue;
    passports.push({ name: `${given.trim()} ${surname.trim()}`, number, nationality: nationality ?? null, expiry });
  }

  return { locator, passengers, segments, tickets, passports };
}

/** "EBL → IST → EBL" (and " · " between trips that don't connect). */
export function routeText(segments: PnrSegment[]): string {
  const trips: string[][] = [];
  for (const s of segments) {
    const last = trips[trips.length - 1];
    if (last && last[last.length - 1] === s.from) last.push(s.to);
    else trips.push([s.from, s.to]);
  }
  return trips.map((t) => t.join(' → ')).join(' · ');
}

/** "EBL → IST → EBL, Turkish Airlines": the booking's description from its flights. */
export function pnrDescription(segments: PnrSegment[]): string {
  if (!segments.length) return '';
  const airlines = [...new Set(segments.map((s) => AIRLINES[s.airline] ?? s.airline))];
  return `${routeText(segments)}, ${airlines.join(' / ')}`;
}

/** Departure and, for a trip that comes back (or a later last flight), the return date. */
export function pnrDates(segments: PnrSegment[]): { travelDate: string | null; returnDate: string | null } {
  if (!segments.length) return { travelDate: null, returnDate: null };
  const first = segments[0];
  const last = segments[segments.length - 1];
  const back = segments.length > 1 && last.date > first.date && (last.to === first.from || segments.some((s, i) => i > 0 && s.from !== segments[i - 1].to));
  return { travelDate: first.date, returnDate: back ? last.date : null };
}
