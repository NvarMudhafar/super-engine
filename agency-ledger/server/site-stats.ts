/**
 * Visits to the home page (folioiraq.com), counted without cookies.
 *
 * The page's count.js asks for /hit (Caddy hands it to GET /api/site/hit) with
 * the page and where the visitor came from. A visitor is told apart from
 * others only for the day, by a hash of their IP address and browser with a
 * random salt that is replaced every day and then forgotten, so yesterday's
 * hashes can't be tied to anyone, even by us. No IP address is stored.
 */
import { createHash, randomBytes } from 'node:crypto';
import type { Sql } from './db.ts';

export const SITE_PAGES = ['/', '/ckb/', '/ar/'] as const;
/** Robots, link previews and test browsers: not visitors. */
const ROBOT = /bot|crawl|spider|slurp|preview|headless|lighthouse|facebookexternalhit|whatsapp|telegram|curl|wget|python|node-fetch|axios|monitor|uptime/i;

/** Where a visit came from, in words the owner knows: "Google", "Facebook", or the site's name. */
export function sourceName(raw: string): string {
  const s = raw.trim().toLowerCase().slice(0, 300);
  if (!s) return 'Direct';
  let host = s;
  try {
    if (/^https?:\/\//.test(s)) host = new URL(s).hostname;
  } catch {
    return 'Other';
  }
  host = host.replace(/^www\.|^m\.|^l\.|^lm\./, '');
  const known: [RegExp, string][] = [
    [/(^|\.)google\.|^googleads/, 'Google'],
    [/(^|\.)bing\.com$/, 'Bing'],
    [/facebook|^fb(\.|$)/, 'Facebook'],
    [/instagram|^ig$/, 'Instagram'],
    [/whatsapp|^wa(\.me)?$/, 'WhatsApp'],
    [/telegram|^t\.me$/, 'Telegram'],
    [/tiktok/, 'TikTok'],
    [/^(t\.co|twitter\.com|x\.com|twitter|x)$/, 'X'],
    [/linkedin|lnkd\.in/, 'LinkedIn'],
    [/youtube|youtu\.be/, 'YouTube'],
    [/snapchat/, 'Snapchat'],
    [/folioiraq\.com$/, 'Folio'],
    [/^(chatgpt\.com|chat\.openai\.com|claude\.ai|perplexity\.ai|gemini\.google\.com)$/, 'AI assistants'],
  ];
  for (const [re, name] of known) if (re.test(host)) return name;
  return /^[a-z0-9.-]{1,80}$/.test(host) ? host : 'Other';
}

/** Today's salt, made on first use; older ones are deleted, so their hashes go with them. */
function saltFor(sql: Sql, day: string): string {
  const row = sql.get<{ salt: string }>(`SELECT salt FROM site_salts WHERE day = ?`, day);
  if (row) return row.salt;
  const salt = randomBytes(16).toString('hex');
  sql.run(`INSERT OR IGNORE INTO site_salts (day, salt) VALUES (?, ?)`, day, salt);
  sql.run(`DELETE FROM site_salts WHERE day < ?`, day);
  return sql.get<{ salt: string }>(`SELECT salt FROM site_salts WHERE day = ?`, day)!.salt;
}

export interface Hit {
  page: string;
  source: string;
  ip: string;
  userAgent: string;
  day: string;
}

/** Counts one page view; false when it isn't counted (a robot, or a page that isn't ours). */
export function recordHit(sql: Sql, hit: Hit): boolean {
  if (!hit.userAgent || ROBOT.test(hit.userAgent)) return false;
  const page = (SITE_PAGES as readonly string[]).includes(hit.page) ? hit.page : null;
  if (!page) return false;
  const source = sourceName(hit.source);
  const visitor = createHash('sha256').update(`${saltFor(sql, hit.day)}|${hit.ip}|${hit.userAgent}`).digest('hex').slice(0, 20);
  sql.tx(() => {
    sql.run(
      `INSERT INTO site_views (day, page, source, views) VALUES (?, ?, ?, 1)
       ON CONFLICT (day, page, source) DO UPDATE SET views = views + 1`,
      hit.day,
      page,
      source,
    );
    // The first source a visitor came from that day is theirs.
    sql.run(`INSERT OR IGNORE INTO site_visitors (day, visitor, page, source) VALUES (?, ?, ?, ?)`, hit.day, visitor, page, source);
  });
  return true;
}

export interface SiteStats {
  from: string;
  to: string;
  totals: { visitors: number; views: number; signups: number };
  days: { day: string; visitors: number; views: number; signups: number }[];
  /** Visitors by where they came from; Folio's own pages left out. */
  sources: { source: string; visitors: number }[];
  /** Visitors by the language of the page they arrived on. */
  pages: { page: string; visitors: number }[];
}

function addDays(day: string, n: number): string {
  const d = new Date(`${day}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() + n);
  return d.toISOString().slice(0, 10);
}

export function siteStats(sql: Sql, today: string, days = 30): SiteStats {
  const from = addDays(today, -(days - 1));
  const visitors = new Map(
    sql.all<{ day: string; n: number }>(`SELECT day, COUNT(*) AS n FROM site_visitors WHERE day >= ? GROUP BY day`, from).map((r) => [r.day, r.n]),
  );
  const views = new Map(
    sql.all<{ day: string; n: number }>(`SELECT day, SUM(views) AS n FROM site_views WHERE day >= ? GROUP BY day`, from).map((r) => [r.day, r.n]),
  );
  const signups = new Map(
    sql
      .all<{ day: string; n: number }>(`SELECT substr(created_at, 1, 10) AS day, COUNT(*) AS n FROM companies WHERE substr(created_at, 1, 10) >= ? GROUP BY day`, from)
      .map((r) => [r.day, r.n]),
  );
  const list = Array.from({ length: days }, (_, i) => {
    const day = addDays(from, i);
    return { day, visitors: visitors.get(day) ?? 0, views: views.get(day) ?? 0, signups: signups.get(day) ?? 0 };
  });
  const sum = (k: 'visitors' | 'views' | 'signups') => list.reduce((a, d) => a + d[k], 0);
  return {
    from,
    to: today,
    totals: { visitors: sum('visitors'), views: sum('views'), signups: sum('signups') },
    days: list,
    sources: sql.all<{ source: string; visitors: number }>(
      `SELECT source, COUNT(*) AS visitors FROM site_visitors WHERE day >= ? AND source != 'Folio' GROUP BY source ORDER BY visitors DESC, source LIMIT 8`,
      from,
    ),
    pages: sql.all<{ page: string; visitors: number }>(
      `SELECT page, COUNT(*) AS visitors FROM site_visitors WHERE day >= ? GROUP BY page ORDER BY visitors DESC`,
      from,
    ),
  };
}
