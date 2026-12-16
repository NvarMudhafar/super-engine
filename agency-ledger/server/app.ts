import { Hono, type Context } from 'hono';
import { deleteCookie, getCookie, setCookie } from 'hono/cookie';
import { secureHeaders } from 'hono/secure-headers';
import type { ContentfulStatusCode } from 'hono/utils/http-status';
import { getConnInfo } from '@hono/node-server/conninfo';
import type { Sql } from './db.ts';
import {
  CURRENCY_CODES,
  DEFAULT_RATES,
  ROLE_PERMISSIONS,
  agencyPrices,
  can,
  isCurrency,
  type Currency,
  type Permission,
  type Plan,
  type PriceLock,
  type VoucherType,
} from '../shared/domain.ts';
import {
  RateLimiter,
  SESSION_COOKIE,
  SESSION_DAYS,
  APP_SESSION_DAYS,
  createSession,
  deleteSession,
  deleteUserSessions,
  dummyPasswordHash,
  hashPassword,
  userForToken,
  verifyPassword,
  type SessionUser,
} from './auth.ts';
import {
  audit,
  createCompany,
  createExpenseAccount,
  createMoneyAccount,
  subscriptionOf,
  type Subscription,
} from './company.ts';
import { ApiError, addDays, addMonths, badRequest, forbidden, isIsoDate, monthStart, notFound, nowIso, today } from './util.ts';
import * as S from './schemas.ts';
import { bookingDetail, createBooking, getBooking, listBookings, refundBooking, setVisaStage, updateBooking, voidBooking } from './bookings.ts';
import { parsePnr, pnrDates, pnrDescription } from '../shared/pnr.ts';
import { VISA_STAGES, type VisaStage } from '../shared/travel.ts';
import { createVoucher, listVouchers, voidVoucher, voucherDetail } from './vouchers.ts';
import {
  accountLedger,
  accountOpening,
  createParty,
  listParties,
  partyDetail,
  partyOpening,
  partyStatement,
  updateParty,
} from './parties.ts';
import {
  dashboard,
  journalList,
  listAccounts,
  postManualJournal,
  profitAndLoss,
  reverseManualEntry,
  salesSummary,
  trialBalance,
  type SalesGroup,
 receivablesAging } from './reports.ts';
import { companyRates, getAccount, getParty, type Ctx } from './ledger.ts';
import { LOGO_MAX_BODY, checkLogo, getLogo, setLogo } from './logo.ts';
import { EXPORTS, exportRows, type ExportName } from './export.ts';
import { deleteCompany, removeUser } from './erase.ts';
import { Apns, createNotifier, pushConfigFromEnv, type PushConfig } from './push.ts';
import { createMailer, mailConfigFromEnv, type MailConfig } from './mail.ts';
import { recordHit, siteStats } from './site-stats.ts';

export interface Config {
  appName: string;
  /** Monthly price per company, in USD. */
  priceUsd: number;
  /** Monthly price of the Pro plan, in USD. */
  proPriceUsd: number;
  trialDays: number;
  /** Shown on the billing page: how to pay you (FIB number, bank details…). */
  paymentInstructions: string;
  supportContact: string;
  secureCookies: boolean;
  allowSignup: boolean;
  /** Trust X-Forwarded-For for client IPs (only behind your own reverse proxy). */
  trustProxy: boolean;
  /** iPhone app builds below this are asked to update (MIN_IOS_BUILD). */
  minIosBuild?: number;
  /** Apple push notifications for the iPhone app; off when absent (see server/push.ts). */
  push?: PushConfig;
  /** Emails to whoever runs Folio, e.g. a new sign-up; off when absent (see server/mail.ts). */
  mail?: MailConfig;
}

/** Bumped when the API changes in a way older apps can't follow. */
export const API_VERSION = 1;

export function configFromEnv(env: NodeJS.ProcessEnv = process.env): Config {
  return {
    appName: env.APP_NAME || 'Folio',
    priceUsd: Number(env.PRICE_USD || 20),
    proPriceUsd: Number(env.PRO_PRICE_USD || 40),
    trialDays: Number(env.TRIAL_DAYS || 14),
    // One line in an environment file: write \n where a new line should start.
    paymentInstructions:
      env.PAYMENT_INSTRUCTIONS?.replace(/\\n/g, '\n') ||
      'Pay by FIB, FastPay, ZainCash, bank transfer or cash, then send us the reference and your company name. We extend your subscription the same day.',
    supportContact: env.SUPPORT_CONTACT || '',
    secureCookies: env.COOKIE_SECURE ? env.COOKIE_SECURE === 'true' : env.NODE_ENV === 'production',
    allowSignup: env.ALLOW_SIGNUP !== 'false',
    trustProxy: env.TRUST_PROXY === 'true',
    minIosBuild: Number(env.MIN_IOS_BUILD || 0),
    push: pushConfigFromEnv(env),
    mail: mailConfigFromEnv(env),
  };
}

interface CompanyRow {
  id: number;
  name: string;
  base_currency: Currency;
  currencies: string;
  phone: string | null;
  email: string | null;
  address: string | null;
  city: string | null;
  invoice_note: string | null;
  trial_ends_at: string;
  paid_until: string | null;
  suspended: number;
  rates_updated_at: string | null;
  created_at: string;
  plan: Plan;
  logo_updated_at: string | null;
  doc_accent: string | null;
  doc_fold: number;
  price_basic_usd: number | null;
  price_pro_usd: number | null;
  price_locked_until: string | null;
}

/** The agency's own price, if it has one that still applies. */
function priceLock(co: CompanyRow, day = today()): PriceLock | null {
  if (co.price_basic_usd == null || co.price_pro_usd == null || !co.price_locked_until || day > co.price_locked_until) return null;
  return { basic: co.price_basic_usd, pro: co.price_pro_usd, until: co.price_locked_until };
}

type AppEnv = {
  Variables: { user: SessionUser; company: CompanyRow; sub: Subscription; token: string };
};
type C = Context<AppEnv>;

/* --------------------------------------------------------------- helpers */

async function body(c: C): Promise<unknown> {
  try {
    return await c.req.json();
  } catch {
    throw badRequest('The request body is not valid JSON.');
  }
}

function idParam(c: C, name = 'id'): number {
  const n = Number(c.req.param(name));
  if (!Number.isSafeInteger(n) || n <= 0) throw notFound();
  return n;
}

function qDate(c: C, name: string): string | undefined {
  const v = c.req.query(name);
  if (!v) return undefined;
  if (!isIsoDate(v)) throw badRequest(`${name} must be a date (YYYY-MM-DD).`);
  return v;
}

function qInt(c: C, name: string): number | undefined {
  const v = c.req.query(name);
  if (!v) return undefined;
  const n = Number(v);
  if (!Number.isSafeInteger(n) || n < 0) throw badRequest(`${name} must be a whole number.`);
  return n;
}

function need(c: C, permission: Permission) {
  if (!can(c.get('user').role, permission)) throw forbidden();
}

function ctxOf(c: C): Ctx {
  return { companyId: c.get('user').company_id, userId: c.get('user').id };
}

function finance(c: C): boolean {
  return can(c.get('user').role, 'finance.view');
}

function isPro(c: C): boolean {
  return c.get('company').plan === 'pro';
}

/** The accountant's tools: Pro plan, and a role that may see the books. */
function needPro(c: C) {
  need(c, 'finance.view');
  if (!isPro(c)) throw forbidden('This is part of the Pro plan. The owner can upgrade under Subscription.');
}

/**
 * Staff without finance access (sales agents) never receive cost, profit or
 * supplier balances from the API — hiding them in the UI alone would not be enough.
 */
const COST_FIELDS = ['cost', 'refundedCost', 'profitBase'] as const;
function withoutCosts<T extends object>(row: T): Omit<T, (typeof COST_FIELDS)[number]> {
  const copy = { ...row } as Record<string, unknown>;
  for (const f of COST_FIELDS) delete copy[f];
  return copy as Omit<T, (typeof COST_FIELDS)[number]>;
}

function companyJson(co: CompanyRow) {
  return {
    id: co.id,
    name: co.name,
    baseCurrency: co.base_currency,
    currencies: JSON.parse(co.currencies) as Currency[],
    phone: co.phone,
    email: co.email,
    address: co.address,
    city: co.city,
    invoiceNote: co.invoice_note,
    /** When the logo last changed (null: none). Fetch it from /api/company/logo?v=… when this changes. */
    logoVersion: co.logo_updated_at,
    /** Printed documents: highlight colour ("#RRGGBB", null: Folio's apricot) and folded corner. */
    docAccent: co.doc_accent,
    docFold: !!co.doc_fold,
    ratesUpdatedAt: co.rates_updated_at,
    createdAt: co.created_at,
    plan: co.plan,
  };
}

function isUniqueViolation(err: unknown): err is Error {
  return err instanceof Error && /UNIQUE constraint failed/.test(err.message);
}

/* ------------------------------------------------------------------- app */

/** An easy-to-read one-off password such as "k7mp-3xq9-hdw2": no 0/o, 1/l/i. */
function temporaryPassword(): string {
  const letters = 'abcdefghjkmnpqrstuvwxyz23456789';
  const limit = 256 - (256 % letters.length); // drop the remainder so every letter is equally likely
  const chars: string[] = [];
  while (chars.length < 12) {
    for (const b of crypto.getRandomValues(new Uint8Array(16))) {
      if (b < limit && chars.length < 12) chars.push(letters[b % letters.length]);
    }
  }
  return [chars.slice(0, 4), chars.slice(4, 8), chars.slice(8)].map((g) => g.join('')).join('-');
}

/** "Chrome · Mac", for the list of signed-in devices. Brand names only, so it reads the same in Kurdish. */
function browserLabel(ua: string): string | null {
  const browser = /Edg\//.test(ua) ? 'Edge' : /Chrome\//.test(ua) ? 'Chrome' : /Firefox\//.test(ua) ? 'Firefox' : /Safari\//.test(ua) ? 'Safari' : null;
  const os = /iPhone/.test(ua) ? 'iPhone' : /iPad/.test(ua) ? 'iPad' : /Android/.test(ua) ? 'Android' : /Mac OS X/.test(ua) ? 'Mac' : /Windows/.test(ua) ? 'Windows' : /Linux/.test(ua) ? 'Linux' : null;
  return [browser, os].filter(Boolean).join(' · ') || null;
}

/** "Authorization: Bearer <token>", sent by native apps instead of a cookie. */
function bearerToken(c: Context): string | null {
  const m = /^Bearer\s+(\S+)$/i.exec(c.req.header('authorization') ?? '');
  return m ? m[1] : null;
}

export function createApp(sql: Sql, config: Config) {
  const listPrices: Record<Plan, number> = { basic: config.priceUsd, pro: config.proPriceUsd };
  /** What this agency pays a month for each plan today: its own price while it lasts, else the list price. */
  const pricesOf = (co: CompanyRow) => agencyPrices(listPrices, priceLock(co), today());
  const app = new Hono<AppEnv>();
  const notifier = createNotifier(sql, config.push ? new Apns(config.push) : null);
  const mailer = createMailer(config.mail);
  const hitLimiter = new RateLimiter(120, 60 * 60_000);
  const loginLimiter = new RateLimiter(10, 15 * 60_000);

  const passwordIsTemporary = (userId: number) =>
    !!sql.get<{ t: number }>(`SELECT password_temporary AS t FROM users WHERE id = ?`, userId)?.t;
  const ipLimiter = new RateLimiter(60, 15 * 60_000);

  const clientIp = (c: C): string => {
    if (config.trustProxy) {
      const fwd = c.req.header('x-forwarded-for');
      if (fwd) return fwd.split(',')[0].trim();
    }
    try {
      return getConnInfo(c).remote.address ?? 'unknown';
    } catch {
      return 'unknown';
    }
  };

  const startSession = (c: C, userId: number) => {
    const token = createSession(sql, userId, { kind: 'web', device: browserLabel(c.req.header('user-agent') ?? '') });
    setCookie(c, SESSION_COOKIE, token, {
      httpOnly: true,
      sameSite: 'Lax',
      secure: config.secureCookies,
      path: '/',
      maxAge: SESSION_DAYS * 86_400,
    });
  };

  app.onError((err, c) => {
    if (err instanceof ApiError) {
      return c.json(err.code ? { error: err.message, code: err.code } : { error: err.message }, err.status as ContentfulStatusCode);
    }
    if (isUniqueViolation(err)) {
      const msg = err.message.includes('users.email')
        ? 'An account with this email already exists.'
        : 'That already exists.';
      return c.json({ error: msg }, 409);
    }
    console.error(err);
    return c.json({ error: 'Something went wrong on our side. Please try again.' }, 500);
  });

  app.use(
    '*',
    secureHeaders({
      contentSecurityPolicy: {
        defaultSrc: ["'self'"],
        scriptSrc: ["'self'"],
        styleSrc: ["'self'", "'unsafe-inline'"],
        imgSrc: ["'self'", 'data:'],
        connectSrc: ["'self'"],
        frameAncestors: ["'none'"],
        baseUri: ["'self'"],
        formAction: ["'self'"],
      },
      crossOriginEmbedderPolicy: false,
    }),
  );

  // The API only speaks JSON. Requiring it on every write also blocks
  // cross-site form posts, since a browser cannot send JSON cross-origin
  // without a CORS preflight that this server never approves.
  app.use('/api/*', async (c, next) => {
    if (!['GET', 'HEAD', 'OPTIONS'].includes(c.req.method)) {
      if (!(c.req.header('content-type') ?? '').startsWith('application/json')) {
        return c.json({ error: 'Requests must be sent as JSON.' }, 415);
      }
    }
    c.header('Cache-Control', 'no-store');
    // Apps say who they are: "X-Folio-Client: ios/1.0 (7)". Builds too old for
    // this server are asked to update instead of failing in odd ways.
    const client = /^ios\/[\w.]+ \((\d+)\)$/.exec(c.req.header('x-folio-client') ?? '');
    if (client && Number(client[1]) < (config.minIosBuild ?? 0)) {
      throw new ApiError(426, 'This version of Folio is too old. Please update it from the App Store.', 'upgrade_required');
    }
    await next();
  });

  /* ------------------------------------------------------- public routes */

  app.get('/api/health', (c) => c.json({ ok: true }));

  // The home page's visit counter (site/count.js, through Caddy's /hit). Always
  // an empty answer, counted or not, so it tells a caller nothing.
  app.get('/api/site/hit', (c) => {
    const ip = clientIp(c);
    if (hitLimiter.take(`hit:${ip}`)) {
      recordHit(sql, {
        page: c.req.query('p') ?? '',
        source: c.req.query('s') ?? '',
        ip,
        userAgent: c.req.header('user-agent') ?? '',
        day: new Date().toISOString().slice(0, 10),
      });
    }
    return c.body(null, 204);
  });

  app.get('/api/public-config', (c) =>
    c.json({
      appName: config.appName,
      priceUsd: config.priceUsd,
      trialDays: config.trialDays,
      allowSignup: config.allowSignup,
      currencies: CURRENCY_CODES,
      apiVersion: API_VERSION,
      minIosBuild: config.minIosBuild ?? 0,
      push: !!config.push,
    }),
  );

  app.post('/api/auth/signup', async (c) => {
    if (!config.allowSignup) throw forbidden('New sign-ups are closed. Please contact us.');
    if (!ipLimiter.take(`signup:${clientIp(c)}`)) throw new ApiError(429, 'Too many attempts. Try again later.');
    const input = S.parse(S.signupInput, await body(c));
    const exists = sql.get(`SELECT id FROM users WHERE email = ?`, input.email);
    if (exists) throw new ApiError(409, 'An account with this email already exists.');
    const hash = await hashPassword(input.password);
    const userId = sql.tx(() => {
      const companyId = createCompany(sql, {
        name: input.companyName,
        phone: input.phone,
        baseCurrency: input.baseCurrency,
        currencies: input.currencies,
        trialDays: config.trialDays,
      });
      const { id } = sql.run(
        `INSERT INTO users (company_id, email, name, password_hash, role, created_at, last_login_at)
         VALUES (?, ?, ?, ?, 'owner', ?, ?)`,
        companyId,
        input.email,
        input.name,
        hash,
        nowIso(),
        nowIso(),
      );
      audit(sql, companyId, id, 'company.created', input.companyName);
      return id;
    });
    startSession(c, userId);
    mailer
      ?.send(
        `New agency on Folio: ${input.companyName}`,
        [
          `${input.companyName} just signed up for a ${config.trialDays}-day trial.`,
          '',
          `Owner: ${input.name}`,
          `Phone: ${input.phone}`,
          `Email: ${input.email}`,
          `Currency: ${input.baseCurrency}`,
          `When: ${new Date().toISOString().slice(0, 16).replace('T', ' ')} UTC`,
          '',
          'See every agency on the Admin page: https://app.folioiraq.com/admin',
        ].join('\n'),
      )
      .catch(() => {});
    return c.json({ ok: true }, 201);
  });

  app.post('/api/auth/login', async (c) => {
    const input = S.parse(S.loginInput, await body(c));
    const ip = clientIp(c);
    if (!ipLimiter.take(`login:${ip}`) || !loginLimiter.take(input.email)) {
      throw new ApiError(429, 'Too many sign-in attempts. Wait 15 minutes and try again.');
    }
    const user = sql.get<{ id: number; company_id: number; password_hash: string; active: number }>(
      `SELECT id, company_id, password_hash, active FROM users WHERE email = ?`,
      input.email,
    );
    const ok = await verifyPassword(input.password, user?.password_hash ?? (await dummyPasswordHash()));
    if (!user || !ok) throw new ApiError(401, 'Email or password is incorrect.');
    if (!user.active) throw new ApiError(401, 'This user has been switched off. Ask your company owner.');
    loginLimiter.reset(input.email);
    sql.run(`UPDATE users SET last_login_at = ? WHERE id = ?`, nowIso(), user.id);
    audit(sql, user.company_id, user.id, 'user.login', ip);
    startSession(c, user.id);
    return c.json({ ok: true });
  });

  // Native apps sign in for a bearer token instead of a cookie; they keep it in
  // the device's keychain and send it as "Authorization: Bearer <token>".
  app.post('/api/auth/token', async (c) => {
    const input = S.parse(S.tokenInput, await body(c));
    const ip = clientIp(c);
    if (!ipLimiter.take(`login:${ip}`) || !loginLimiter.take(input.email)) {
      throw new ApiError(429, 'Too many sign-in attempts. Wait 15 minutes and try again.');
    }
    const user = sql.get<{ id: number; company_id: number; password_hash: string; active: number }>(
      `SELECT id, company_id, password_hash, active FROM users WHERE email = ?`,
      input.email,
    );
    const ok = await verifyPassword(input.password, user?.password_hash ?? (await dummyPasswordHash()));
    if (!user || !ok) throw new ApiError(401, 'Email or password is incorrect.');
    if (!user.active) throw new ApiError(401, 'This user has been switched off. Ask your company owner.');
    loginLimiter.reset(input.email);
    sql.run(`UPDATE users SET last_login_at = ? WHERE id = ?`, nowIso(), user.id);
    audit(sql, user.company_id, user.id, 'user.login', `${input.device} (app) ${ip}`);
    const token = createSession(sql, user.id, { kind: 'app', device: input.device });
    const expiresAt = new Date(Date.now() + APP_SESSION_DAYS * 86_400_000).toISOString();
    return c.json({ token, expiresAt }, 201);
  });

  app.post('/api/auth/logout', (c) => {
    const token = bearerToken(c) ?? getCookie(c, SESSION_COOKIE);
    if (token) deleteSession(sql, token);
    deleteCookie(c, SESSION_COOKIE, { path: '/' });
    return c.json({ ok: true });
  });

  /* ------------------------------------------------- authenticated routes */

  app.use('/api/*', async (c, next) => {
    const token = bearerToken(c) ?? getCookie(c, SESSION_COOKIE);
    const user = token ? userForToken(sql, token) : null;
    if (!user || !token) throw new ApiError(401, 'Please sign in.');
    const company = sql.get<CompanyRow>(`SELECT * FROM companies WHERE id = ?`, user.company_id)!;
    const sub = subscriptionOf(company);
    c.set('user', user);
    c.set('company', company);
    c.set('sub', sub);
    c.set('token', token);

    // Someone else chose this password (a new login, or a reset): nothing else
    // works until the user picks their own.
    if (passwordIsTemporary(user.id)) {
      const allowed = (c.req.method === 'GET' && c.req.path === '/api/me') || (c.req.method === 'POST' && c.req.path === '/api/me/password');
      if (!allowed) throw new ApiError(403, 'Choose your own password first.', 'password_change_required');
    }

    const writing = !['GET', 'HEAD', 'OPTIONS'].includes(c.req.method);
    const exempt = c.req.path.startsWith('/api/admin/') || c.req.path === '/api/me/password' || c.req.path === '/api/me/push';
    if (writing && !sub.writable && !exempt) {
      throw new ApiError(
        402,
        sub.state === 'suspended'
          ? 'This account is suspended. Your data is safe and still readable — contact us to restore it.'
          : 'Your subscription has ended, so the account is read-only. Your data is safe — renew to keep working.',
        'read_only',
      );
    }

    // A write sent again with the same Idempotency-Key (an app retrying on a
    // bad connection) gets the first answer back instead of happening twice.
    const key = writing ? c.req.header('idempotency-key') : undefined;
    if (key !== undefined) {
      if (!/^[\w.:-]{8,200}$/.test(key)) throw badRequest('Idempotency-Key must be 8–200 letters, digits or - _ . :');
      const seen = sql.get<{ method: string; path: string; status: number | null; body: string | null }>(
        `SELECT method, path, status, body FROM idempotency_keys WHERE user_id = ? AND key = ?`,
        user.id,
        key,
      );
      if (seen) {
        if (seen.method !== c.req.method || seen.path !== c.req.path) {
          throw new ApiError(422, 'This Idempotency-Key was already used for a different request.');
        }
        if (seen.status === null) throw new ApiError(409, 'The same request is still being handled. Try again in a moment.');
        return new Response(seen.body, {
          status: seen.status,
          headers: { 'content-type': 'application/json', 'cache-control': 'no-store', 'idempotent-replayed': 'true' },
        });
      }
      sql.run(
        `INSERT INTO idempotency_keys (user_id, key, method, path, created_at) VALUES (?, ?, ?, ?, ?)`,
        user.id,
        key,
        c.req.method,
        c.req.path,
        nowIso(),
      );
      if (Math.random() < 0.02) sql.run(`DELETE FROM idempotency_keys WHERE created_at < ?`, new Date(Date.now() - 2 * 86_400_000).toISOString());
    }

    await next();

    if (key !== undefined) {
      if (c.res.status >= 500) {
        // Nothing was decided: let the retry try again.
        sql.run(`DELETE FROM idempotency_keys WHERE user_id = ? AND key = ?`, user.id, key);
      } else {
        sql.run(`UPDATE idempotency_keys SET status = ?, body = ? WHERE user_id = ? AND key = ?`, c.res.status, await c.res.clone().text(), user.id, key);
      }
    }
    // Every change to the books bumps the company's counter, so other devices
    // know to refresh (GET /api/sync). Your own sign-ins and settings don't.
    if (writing && c.res.status < 400 && !c.req.path.startsWith('/api/me/')) {
      sql.run(`UPDATE companies SET data_version = data_version + 1, data_changed_at = ? WHERE id = ?`, nowIso(), company.id);
    }
  });

  /* --------------------------------------------------------- devices, sync */

  // Cheap enough to ask every few seconds: has anything changed since I last looked?
  app.get('/api/sync', (c) => {
    const row = sql.get<{ data_version: number; data_changed_at: string | null }>(
      `SELECT data_version, data_changed_at FROM companies WHERE id = ?`,
      c.get('company').id,
    )!;
    return c.json({ version: row.data_version, changedAt: row.data_changed_at });
  });

  app.get('/api/me/devices', (c) => {
    const me = c.get('user');
    const rows = sql.all<{ id: number; kind: string; device: string | null; created_at: string; last_used_at: string | null }>(
      `SELECT rowid AS id, kind, device, created_at, last_used_at FROM sessions
        WHERE user_id = ? AND expires_at > ? ORDER BY COALESCE(last_used_at, created_at) DESC`,
      me.id,
      nowIso(),
    );
    return c.json({
      devices: rows.map((r) => ({
        id: r.id,
        kind: r.kind,
        device: r.device,
        createdAt: r.created_at,
        lastUsedAt: r.last_used_at,
        current: r.id === me.session_id,
      })),
    });
  });

  // Everywhere but here.
  app.delete('/api/me/devices', (c) => {
    const me = c.get('user');
    deleteUserSessions(sql, me.id, c.get('token'));
    audit(sql, me.company_id, me.id, 'user.signed_out_elsewhere');
    return c.json({ ok: true });
  });

  // This app sign-in's push notifications: on with the phone's token, off without.
  app.put('/api/me/push', async (c) => {
    const me = c.get('user');
    const input = S.parse(S.pushInput, await body(c));
    const session = sql.get<{ kind: string }>(`SELECT kind FROM sessions WHERE rowid = ?`, me.session_id);
    if (session?.kind !== 'app') throw badRequest('Notifications are for the Folio app.');
    sql.tx(() => {
      // One phone, one sign-in: a token left on an older sign-in would send that account's news here too.
      sql.run(`UPDATE sessions SET push_token = NULL WHERE push_token = ? AND rowid != ?`, input.token, me.session_id);
      sql.run(
        `UPDATE sessions SET push_token = ?, push_env = ?, push_lang = ? WHERE rowid = ?`,
        input.token,
        input.environment,
        input.language,
        me.session_id,
      );
    });
    return c.json({ ok: true, sending: !!config.push });
  });

  app.delete('/api/me/push', (c) => {
    sql.run(`UPDATE sessions SET push_token = NULL WHERE rowid = ?`, c.get('user').session_id);
    return c.json({ ok: true });
  });

  // Sign a lost phone (or a forgotten browser) out.
  app.delete('/api/me/devices/:id', (c) => {
    const me = c.get('user');
    const { changes } = sql.run(`DELETE FROM sessions WHERE rowid = ? AND user_id = ?`, idParam(c), me.id);
    if (!changes) throw notFound('That device is not signed in.');
    audit(sql, me.company_id, me.id, 'user.device_signed_out', String(c.req.param('id')));
    return c.json({ ok: true });
  });

  app.get('/api/me', (c) => {
    const user = c.get('user');
    const company = c.get('company');
    return c.json({
      user: {
        id: user.id,
        name: user.name,
        email: user.email,
        role: user.role,
        isPlatformAdmin: !!user.is_platform_admin,
        mustChangePassword: passwordIsTemporary(user.id),
      },
      permissions: ROLE_PERMISSIONS[user.role],
      company: companyJson(company),
      subscription: c.get('sub'),
      rates: companyRates(sql, company.id),
      today: today(),
      product: {
        appName: config.appName,
        // This agency's own monthly prices (its own price while it lasts).
        prices: pricesOf(company),
        supportContact: config.supportContact,
      },
    });
  });

  app.post('/api/me/password', async (c) => {
    const input = S.parse(S.changePasswordInput, await body(c));
    const user = c.get('user');
    const row = sql.get<{ password_hash: string; password_temporary: number }>(
      `SELECT password_hash, password_temporary FROM users WHERE id = ?`,
      user.id,
    )!;
    if (!row.password_temporary && !(input.currentPassword && (await verifyPassword(input.currentPassword, row.password_hash)))) {
      throw badRequest('Your current password is not correct.');
    }
    if (row.password_temporary && (await verifyPassword(input.newPassword, row.password_hash))) {
      throw badRequest('Choose a new password, not the temporary one.');
    }
    const hash = await hashPassword(input.newPassword);
    sql.run(`UPDATE users SET password_hash = ?, password_temporary = 0 WHERE id = ?`, hash, user.id);
    deleteUserSessions(sql, user.id, c.get('token'));
    audit(sql, user.company_id, user.id, 'user.password_changed');
    return c.json({ ok: true });
  });

  /* ------------------------------------------------------------ company */

  app.patch('/api/company', async (c) => {
    need(c, 'company.manage');
    const input = S.parse(S.companyUpdate, await body(c));
    const co = c.get('company');
    let currencies = JSON.parse(co.currencies) as Currency[];
    let base = co.base_currency;
    sql.tx(() => {
      const hasEntries = !!sql.get(`SELECT 1 FROM journal_entries WHERE company_id = ? LIMIT 1`, co.id);
      if (input.baseCurrency && input.baseCurrency !== base) {
        if (hasEntries) throw badRequest('The base currency cannot change once transactions exist.');
        base = input.baseCurrency;
      }
      if (input.currencies) {
        const next = [...new Set(input.currencies)];
        if (!next.includes(base)) next.unshift(base);
        for (const cur of currencies.filter((x) => !next.includes(x))) {
          const used = sql.get(`SELECT 1 FROM journal_lines WHERE company_id = ? AND currency = ? LIMIT 1`, co.id, cur);
          const account = sql.get(
            `SELECT 1 FROM accounts WHERE company_id = ? AND currency = ? AND archived = 0 LIMIT 1`,
            co.id,
            cur,
          );
          if (used || account) throw badRequest(`${cur} is in use, so it cannot be switched off.`);
        }
        for (const cur of next) {
          sql.run(
            `INSERT INTO rates (company_id, currency, per_usd) VALUES (?, ?, ?) ON CONFLICT DO NOTHING`,
            co.id,
            cur,
            DEFAULT_RATES[cur],
          );
        }
        currencies = next;
      }
      sql.run(
        `UPDATE companies SET name = ?, phone = ?, email = ?, address = ?, city = ?, invoice_note = ?,
                              base_currency = ?, currencies = ?, doc_accent = ?, doc_fold = ?
          WHERE id = ?`,
        input.name ?? co.name,
        input.phone !== undefined ? input.phone : co.phone,
        input.email !== undefined ? input.email : co.email,
        input.address !== undefined ? input.address : co.address,
        input.city !== undefined ? input.city : co.city,
        input.invoiceNote !== undefined ? input.invoiceNote : co.invoice_note,
        base,
        JSON.stringify(currencies),
        input.docAccent !== undefined ? (input.docAccent?.toUpperCase() ?? null) : co.doc_accent,
        input.docFold !== undefined ? (input.docFold ? 1 : 0) : co.doc_fold,
        co.id,
      );
      audit(sql, co.id, c.get('user').id, 'company.updated');
    });
    return c.json({ ok: true });
  });

  // The logo is its own request (it can be a few hundred KB), fetched only when
  // company.logoVersion changes; everyone in the agency prints with it.
  app.get('/api/company/logo', (c) => {
    c.header('Cache-Control', 'private, max-age=31536000, immutable'); // the URL carries ?v=<version>
    return c.json({ logo: getLogo(sql, c.get('company').id) });
  });

  app.put('/api/company/logo', async (c) => {
    need(c, 'company.manage');
    if (Number(c.req.header('content-length') ?? 0) > LOGO_MAX_BODY) throw badRequest('The logo is too large. Use a picture under 300 KB.');
    const raw = await c.req.text();
    if (raw.length > LOGO_MAX_BODY) throw badRequest('The logo is too large. Use a picture under 300 KB.');
    let parsed: unknown;
    try {
      parsed = JSON.parse(raw);
    } catch {
      throw badRequest('The request body is not valid JSON.');
    }
    const input = S.parse(S.logoInput, parsed);
    setLogo(sql, c.get('company').id, checkLogo(input.logo));
    audit(sql, c.get('company').id, c.get('user').id, 'company.logo_changed');
    return c.json({ ok: true });
  });

  app.delete('/api/company/logo', (c) => {
    need(c, 'company.manage');
    setLogo(sql, c.get('company').id, null);
    audit(sql, c.get('company').id, c.get('user').id, 'company.logo_removed');
    return c.json({ ok: true });
  });

  app.put('/api/rates', async (c) => {
    need(c, 'settings.manage');
    const input = S.parse(S.ratesInput, await body(c));
    const co = c.get('company');
    const enabled = JSON.parse(co.currencies) as Currency[];
    const changes: string[] = [];
    sql.tx(() => {
      for (const [cur, rate] of Object.entries(input.rates)) {
        if (!isCurrency(cur) || !enabled.includes(cur)) throw badRequest(`${cur} is not switched on for this company.`);
        if (cur === 'USD') continue;
        sql.run(
          `INSERT INTO rates (company_id, currency, per_usd) VALUES (?, ?, ?)
           ON CONFLICT (company_id, currency) DO UPDATE SET per_usd = excluded.per_usd`,
          co.id,
          cur,
          rate,
        );
        changes.push(`${cur} ${rate}`);
      }
      sql.run(`UPDATE companies SET rates_updated_at = ? WHERE id = ?`, nowIso(), co.id);
      audit(sql, co.id, c.get('user').id, 'rates.updated', changes.join(', '));
    });
    return c.json({ rates: companyRates(sql, co.id) });
  });

  app.get('/api/audit', (c) => {
    need(c, 'users.manage');
    const rows = sql.all(
      `SELECT a.id, a.action, a.detail, a.created_at AS createdAt, u.name AS userName
         FROM audit_log a LEFT JOIN users u ON u.id = a.user_id
        WHERE a.company_id = ? ORDER BY a.id DESC LIMIT 200`,
      c.get('user').company_id,
    );
    return c.json({ rows });
  });

  /* -------------------------------------------------------------- users */

  app.get('/api/users', (c) => {
    const full = can(c.get('user').role, 'users.manage');
    const rows = sql.all<{
      id: number;
      name: string;
      email: string;
      role: string;
      active: number;
      created_at: string;
      last_login_at: string | null;
    }>(`SELECT * FROM users WHERE company_id = ? AND removed_at IS NULL ORDER BY active DESC, name`, c.get('user').company_id);
    return c.json({
      users: rows.map((u) =>
        full
          ? {
              id: u.id,
              name: u.name,
              email: u.email,
              role: u.role,
              active: !!u.active,
              createdAt: u.created_at,
              lastLoginAt: u.last_login_at,
            }
          : { id: u.id, name: u.name, role: u.role, active: !!u.active },
      ),
    });
  });

  app.post('/api/users', async (c) => {
    need(c, 'users.manage');
    const input = S.parse(S.userInput, await body(c));
    if (sql.get(`SELECT id FROM users WHERE email = ?`, input.email)) {
      throw new ApiError(409, 'An account with this email already exists.');
    }
    const hash = await hashPassword(input.password);
    const me = c.get('user');
    const { id } = sql.run(
      `INSERT INTO users (company_id, email, name, password_hash, password_temporary, role, created_at) VALUES (?, ?, ?, ?, 1, ?, ?)`,
      me.company_id,
      input.email,
      input.name,
      hash,
      input.role,
      nowIso(),
    );
    audit(sql, me.company_id, me.id, 'user.created', `${input.name} <${input.email}> as ${input.role}`);
    return c.json({ id }, 201);
  });

  app.patch('/api/users/:id', async (c) => {
    need(c, 'users.manage');
    const input = S.parse(S.userUpdate, await body(c));
    const me = c.get('user');
    const id = idParam(c);
    const target = sql.get<{ id: number; role: string; active: number; name: string }>(
      `SELECT id, role, active, name FROM users WHERE id = ? AND company_id = ? AND removed_at IS NULL`,
      id,
      me.company_id,
    );
    if (!target) throw notFound('User not found.');
    const hash = input.password ? await hashPassword(input.password) : null;
    sql.tx(() => {
      const losingOwner =
        target.role === 'owner' && ((input.role && input.role !== 'owner') || input.active === false);
      if (losingOwner) {
        const owners = sql.get<{ n: number }>(
          `SELECT COUNT(*) AS n FROM users WHERE company_id = ? AND role = 'owner' AND active = 1`,
          me.company_id,
        )!;
        if (owners.n <= 1) throw badRequest('A company needs at least one active owner.');
      }
      sql.run(
        `UPDATE users SET name = COALESCE(?, name), role = COALESCE(?, role), active = COALESCE(?, active),
                          password_hash = COALESCE(?, password_hash),
                          password_temporary = CASE WHEN ? IS NULL THEN password_temporary ELSE ? END
          WHERE id = ?`,
        input.name ?? null,
        input.role ?? null,
        input.active === undefined ? null : input.active ? 1 : 0,
        hash,
        hash,
        id === me.id ? 0 : 1, // a password set for someone else is temporary
        id,
      );
      // Their other sessions end; an owner editing themselves stays signed in here.
      if (input.active === false || hash) deleteUserSessions(sql, id, id === me.id ? c.get('token') : undefined);
      const what = Object.keys(input).filter((k) => k !== 'password');
      if (hash) what.push('password');
      audit(sql, me.company_id, me.id, 'user.updated', `${target.name}: ${what.join(', ')}`);
    });
    return c.json({ ok: true });
  });

  // Someone leaves the team for good: they can't sign in, their email is free
  // for a new account, and their name stays on what they recorded.
  app.delete('/api/users/:id', (c) => {
    need(c, 'users.manage');
    const me = c.get('user');
    const id = idParam(c);
    const target = sql.get<{ id: number; role: string; active: number; name: string; email: string; is_platform_admin: number }>(
      `SELECT id, role, active, name, email, is_platform_admin FROM users WHERE id = ? AND company_id = ? AND removed_at IS NULL`,
      id,
      me.company_id,
    );
    if (!target) throw notFound('User not found.');
    if (target.id === me.id) throw badRequest('You cannot remove yourself.');
    if (target.is_platform_admin) throw badRequest('This account runs the platform and cannot be removed.');
    sql.tx(() => {
      if (target.role === 'owner' && target.active) {
        const owners = sql.get<{ n: number }>(
          `SELECT COUNT(*) AS n FROM users WHERE company_id = ? AND role = 'owner' AND active = 1`,
          me.company_id,
        )!;
        if (owners.n <= 1) throw badRequest('A company needs at least one active owner.');
      }
      removeUser(sql, target.id);
      audit(sql, me.company_id, me.id, 'user.removed', `${target.name} <${target.email}>`);
    });
    return c.json({ ok: true });
  });

  /* ----------------------------------------------------------- accounts */

  app.get('/api/accounts', (c) => {
    const finance = can(c.get('user').role, 'finance.view');
    return c.json({ accounts: listAccounts(sql, c.get('user').company_id, finance) });
  });

  app.post('/api/accounts', async (c) => {
    need(c, 'settings.manage');
    const input = S.parse(S.accountInput, await body(c));
    const co = c.get('company');
    if (input.role === 'money' && !(JSON.parse(co.currencies) as Currency[]).includes(input.currency)) {
      throw badRequest(`${input.currency} is not switched on for this company.`);
    }
    const id = sql.tx(() =>
      input.role === 'money'
        ? createMoneyAccount(sql, co.id, { name: input.name, currency: input.currency, kind: input.moneyKind })
        : createExpenseAccount(sql, co.id, input.name),
    );
    audit(sql, co.id, c.get('user').id, 'account.created', input.name);
    return c.json({ id }, 201);
  });

  app.patch('/api/accounts/:id', async (c) => {
    need(c, 'settings.manage');
    const input = S.parse(S.accountUpdate, await body(c));
    const companyId = c.get('user').company_id;
    const a = getAccount(sql, companyId, idParam(c));
    if (input.archived) {
      if (a.system) throw badRequest('Built-in accounts cannot be archived.');
      const bal = sql.get<{ n: number }>(
        `SELECT COUNT(*) AS n FROM (SELECT currency FROM journal_lines WHERE account_id = ?
           GROUP BY currency HAVING SUM(amount) != 0)`,
        a.id,
      )!;
      if (bal.n > 0) throw badRequest('Move the balance out of this account before archiving it.');
    }
    sql.run(
      `UPDATE accounts SET name = ?, archived = ? WHERE id = ?`,
      input.name ?? a.name,
      input.archived ?? !!a.archived,
      a.id,
    );
    audit(sql, companyId, c.get('user').id, 'account.updated', a.name);
    return c.json({ ok: true });
  });

  app.post('/api/accounts/:id/opening', async (c) => {
    need(c, 'journal.write');
    const input = S.parse(S.openingInput, await body(c));
    const entryId = accountOpening(sql, ctxOf(c), idParam(c), input);
    const a = getAccount(sql, c.get('user').company_id, idParam(c));
    audit(sql, a.company_id, c.get('user').id, 'account.opening', `${a.name}: ${input.amount / 100} ${a.currency}`);
    return c.json({ entryId }, 201);
  });

  app.get('/api/accounts/:id/ledger', (c) => {
    need(c, 'finance.view');
    // A cash box's history is everyday; any other account's is an accountant's tool.
    if (getAccount(sql, c.get('user').company_id, idParam(c)).role !== 'money') needPro(c);
    const t = today();
    return c.json(
      accountLedger(sql, c.get('user').company_id, idParam(c), qDate(c, 'from') ?? monthStart(t), qDate(c, 'to') ?? t),
    );
  });

  /* ------------------------------------------------------------ parties */

  app.get('/api/parties', (c) => {
    const kind = c.req.query('kind');
    if (kind !== 'customer' && kind !== 'supplier') throw badRequest('kind must be customer or supplier.');
    const hideBalances = kind === 'supplier' && !finance(c);
    const parties = listParties(sql, c.get('user').company_id, {
      kind,
      q: c.req.query('q')?.trim() || undefined,
      archived: c.req.query('archived') === '1',
      withBalance: !hideBalances && c.req.query('withBalance') === '1',
      limit: qInt(c, 'limit'),
    });
    return c.json({ parties: hideBalances ? parties.map((p) => ({ ...p, balances: {} })) : parties });
  });

  app.post('/api/parties', async (c) => {
    need(c, 'parties.write');
    const input = S.parse(S.partyInput, await body(c));
    const id = createParty(sql, c.get('user').company_id, input);
    return c.json({ id }, 201);
  });

  app.get('/api/parties/:id', (c) => {
    const p = partyDetail(sql, c.get('user').company_id, idParam(c));
    return c.json(p.kind === 'supplier' && !finance(c) ? { ...p, balances: {} } : p);
  });

  app.patch('/api/parties/:id', async (c) => {
    need(c, 'parties.write');
    const input = S.parse(S.partyUpdate, await body(c));
    updateParty(sql, c.get('user').company_id, idParam(c), input);
    return c.json({ ok: true });
  });

  app.get('/api/parties/:id/statement', (c) => {
    const t = today();
    const from = qDate(c, 'from') ?? addMonths(monthStart(t), -2);
    const to = qDate(c, 'to') ?? t;
    if (from > to) throw badRequest('The start date is after the end date.');
    const statement = partyStatement(sql, c.get('user').company_id, idParam(c), from, to);
    if (statement.party.kind === 'supplier' && !finance(c)) throw forbidden();
    return c.json(statement);
  });

  app.post('/api/parties/:id/opening', async (c) => {
    need(c, 'journal.write');
    const input = S.parse(S.openingInput, await body(c));
    if (!input.currency) throw badRequest('Choose a currency.');
    const entryId = partyOpening(sql, ctxOf(c), idParam(c), {
      date: input.date,
      currency: input.currency,
      amount: input.amount,
    });
    const p = getParty(sql, c.get('user').company_id, idParam(c));
    audit(sql, p.company_id, c.get('user').id, 'party.opening', `${p.name}: ${input.amount / 100} ${input.currency}`);
    return c.json({ entryId }, 201);
  });

  /* ----------------------------------------------------------- bookings */

  app.get('/api/bookings', (c) => {
    const status = c.req.query('status');
    const visa = c.req.query('visa');
    const list = listBookings(sql, c.get('user').company_id, {
        today: today(),
        visa: visa === 'open' || (VISA_STAGES as readonly string[]).includes(visa ?? '') ? (visa as VisaStage | 'open') : undefined,
        from: qDate(c, 'from'),
        to: qDate(c, 'to'),
        service: c.req.query('service') || undefined,
        customerId: qInt(c, 'customerId'),
        supplierId: qInt(c, 'supplierId'),
        agentId: qInt(c, 'agentId'),
        status: status === 'void' || status === 'all' ? status : 'active',
        q: c.req.query('q')?.trim() || undefined,
        limit: qInt(c, 'limit'),
        offset: qInt(c, 'offset'),
      });
    if (finance(c)) return c.json(list);
    const totals: Record<string, { sales: number }> = {};
    for (const [cur, t] of Object.entries(list.totals)) if (t.sales) totals[cur] = { sales: t.sales };
    return c.json({ rows: list.rows.map(withoutCosts), count: list.count, totals });
  });

  app.post('/api/bookings', async (c) => {
    need(c, 'bookings.write');
    const input = S.parse(S.bookingInput, await body(c));
    const id = createBooking(sql, ctxOf(c), input);
    return c.json({ id }, 201);
  });

  app.get('/api/bookings/:id', (c) => {
    const detail = bookingDetail(sql, c.get('user').company_id, idParam(c), today());
    if (finance(c)) return c.json(isPro(c) ? detail : { ...detail, entries: [] });
    return c.json({
      ...detail,
      booking: withoutCosts(detail.booking),
      // Each item's cost and profit too.
      items: detail.items.map(({ cost: _c, refundedCost: _rc, profitBase: _p, ...i }) => i),
      refunds: detail.refunds.map((r) => ({ ...r, supplierAmount: undefined })),
      // A supplier payment linked to the booking would reveal the cost.
      vouchers: detail.vouchers.filter((v) => v.type === 'receipt'),
      entries: [],
    });
  });

  app.put('/api/bookings/:id', async (c) => {
    need(c, 'bookings.manage');
    const input = S.parse(S.bookingInput, await body(c));
    updateBooking(sql, ctxOf(c), idParam(c), input);
    return c.json({ ok: true });
  });

  // A visa application's stage: anyone who sells can move it on (no money changes).
  app.post('/api/bookings/:id/visa', async (c) => {
    need(c, 'bookings.write');
    const { status } = S.parse(S.visaStageInput, await body(c));
    const id = idParam(c);
    const b = setVisaStage(sql, ctxOf(c), id, status);
    audit(sql, c.get('user').company_id, c.get('user').id, 'booking.visa_stage', `B-${b.number}: ${status}`);
    return c.json({ visaStatus: status });
  });

  // A reservation pasted from Amadeus, Galileo or Sabre, read into what a
  // booking needs (the website reads it in the browser; the app asks here).
  app.post('/api/pnr', async (c) => {
    need(c, 'bookings.write');
    const { text, date } = S.parse(S.pnrInput, await body(c));
    const pnr = parsePnr(text, date ?? today());
    return c.json({ ...pnr, description: pnrDescription(pnr.segments), ...pnrDates(pnr.segments) });
  });

  app.post('/api/bookings/:id/void', async (c) => {
    need(c, 'bookings.manage');
    const { reason } = S.parse(S.voidInput, await body(c));
    const id = idParam(c);
    voidBooking(sql, ctxOf(c), id, reason);
    audit(sql, c.get('user').company_id, c.get('user').id, 'booking.voided', `#${id}: ${reason}`);
    return c.json({ ok: true });
  });

  app.post('/api/bookings/:id/refunds', async (c) => {
    // Sales agents record refunds; only someone with cash access hands the money back.
    need(c, 'bookings.refund');
    const input = S.parse(S.refundInput, await body(c));
    const id = idParam(c);
    if (input.payBackFrom) need(c, 'cash.write');
    const result = sql.tx(() => {
      const refundId = refundBooking(sql, ctxOf(c), id, input);
      if (!input.payBackFrom || input.customerAmount === 0) return { id: refundId, voucherId: null };
      // One step for the counter: credit the customer and hand the money back.
      const b = getBooking(sql, c.get('user').company_id, id);
      const voucherId = createVoucher(sql, ctxOf(c), {
        type: 'payment',
        date: input.date,
        moneyAccountId: input.payBackFrom,
        amount: input.customerAmount,
        partyId: b.customer_id,
        appliedCurrency: b.price_currency,
        bookingId: b.id,
        reference: null,
        memo: 'Refund handed back',
      });
      return { id: refundId, voucherId };
    });
    // Recorded at the counter by someone without the cash: whoever holds it is told.
    if (!result.voucherId && input.customerAmount > 0) {
      notifier.refundToHandBack(c.get('user').company_id, c.get('user').id, id, input.customerAmount);
    }
    return c.json(result, 201);
  });

  /* ----------------------------------------------------------- vouchers */

  app.get('/api/vouchers', (c) => {
    const role = c.get('user').role;
    let type = c.req.query('type') as VoucherType | undefined;
    if (type && !['receipt', 'payment', 'expense', 'transfer'].includes(type)) throw badRequest('Unknown voucher type.');
    // Staff without finance access see only the customer payments they took
    // themselves, never the agency's takings as a whole.
    let createdBy: number | undefined;
    if (!can(role, 'finance.view')) {
      if (!can(role, 'receipts.write')) throw forbidden();
      type = 'receipt';
      createdBy = c.get('user').id;
    }
    const status = c.req.query('status');
    return c.json(
      listVouchers(sql, c.get('user').company_id, {
        type,
        from: qDate(c, 'from'),
        to: qDate(c, 'to'),
        accountId: qInt(c, 'accountId'),
        partyId: qInt(c, 'partyId'),
        createdBy,
        status: status === 'active' || status === 'void' ? status : 'all',
        limit: qInt(c, 'limit'),
        offset: qInt(c, 'offset'),
      }),
    );
  });

  app.post('/api/vouchers', async (c) => {
    const input = S.parse(S.voucherInput, await body(c));
    need(c, input.type === 'receipt' ? 'receipts.write' : 'cash.write');
    const id = createVoucher(sql, ctxOf(c), input);
    if (input.type === 'receipt') notifier.customerPaid(c.get('user').company_id, c.get('user').id, id);
    return c.json({ id }, 201);
  });

  app.get('/api/vouchers/:id', (c) => {
    const detail = voucherDetail(sql, c.get('user').company_id, idParam(c));
    const role = c.get('user').role;
    if (!can(role, 'finance.view') && !(detail.voucher.type === 'receipt' && can(role, 'receipts.write'))) {
      throw forbidden();
    }
    return c.json(finance(c) && isPro(c) ? detail : { ...detail, lines: [] });
  });

  app.post('/api/vouchers/:id/void', async (c) => {
    need(c, 'cash.write');
    const { reason } = S.parse(S.voidInput, await body(c));
    const id = idParam(c);
    voidVoucher(sql, ctxOf(c), id, reason);
    audit(sql, c.get('user').company_id, c.get('user').id, 'voucher.voided', `#${id}: ${reason}`);
    return c.json({ ok: true });
  });

  /* ------------------------------------------------------------ reports */

  app.get('/api/dashboard', (c) => {
    const user = c.get('user');
    return c.json(dashboard(sql, user.company_id, { finance: can(user.role, 'finance.view'), userId: user.id }));
  });

  // Who owes what, by how long it has been owed (Basic and Pro).
  app.get('/api/reports/aging', (c) => {
    need(c, 'finance.view');
    return c.json(receivablesAging(sql, c.get('user').company_id, today()));
  });

  app.get('/api/reports/pnl', (c) => {
    need(c, 'finance.view');
    const t = today();
    return c.json(profitAndLoss(sql, c.get('user').company_id, qDate(c, 'from') ?? monthStart(t), qDate(c, 'to') ?? t));
  });

  app.get('/api/reports/trial-balance', (c) => {
    needPro(c);
    return c.json(trialBalance(sql, c.get('user').company_id, qDate(c, 'asOf') ?? today()));
  });

  app.get('/api/reports/sales', (c) => {
    need(c, 'finance.view');
    const t = today();
    const groupBy = (c.req.query('groupBy') ?? 'service') as SalesGroup;
    if (!['service', 'agent', 'customer', 'supplier', 'month'].includes(groupBy)) throw badRequest('Unknown grouping.');
    if (groupBy !== 'service') needPro(c);
    return c.json(
      salesSummary(sql, c.get('user').company_id, qDate(c, 'from') ?? monthStart(t), qDate(c, 'to') ?? t, groupBy),
    );
  });

  app.get('/api/journal', (c) => {
    needPro(c);
    return c.json(
      journalList(sql, c.get('user').company_id, {
        from: qDate(c, 'from'),
        to: qDate(c, 'to'),
        kind: c.req.query('kind') || undefined,
        limit: qInt(c, 'limit'),
        offset: qInt(c, 'offset'),
      }),
    );
  });

  app.post('/api/journal', async (c) => {
    needPro(c);
    need(c, 'journal.write');
    const input = S.parse(S.journalInput, await body(c));
    const id = postManualJournal(sql, ctxOf(c), input);
    audit(sql, c.get('user').company_id, c.get('user').id, 'journal.posted', input.memo);
    return c.json({ id }, 201);
  });

  app.post('/api/journal/:id/reverse', (c) => {
    needPro(c);
    need(c, 'journal.write');
    const id = reverseManualEntry(sql, ctxOf(c), idParam(c));
    audit(sql, c.get('user').company_id, c.get('user').id, 'journal.reversed', `entry ${c.req.param('id')}`);
    return c.json({ id }, 201);
  });

  /* ------------------------------------------------------------- export */

  // Everything, for Excel. Only people who can see the books, so a sales agent
  // can't take the customer list; every export shows in "Who did what".
  app.get('/api/export/:name', (c) => {
    need(c, 'finance.view');
    const name = c.req.param('name') as ExportName;
    if (!EXPORTS.includes(name)) throw notFound();
    if (name === 'journal') needPro(c);
    const co = c.get('company');
    const rows = exportRows(sql, co.id, name);
    audit(sql, co.id, c.get('user').id, 'data.exported', `${name}: ${rows.length} rows`);
    return c.json({ rows, baseCurrency: co.base_currency, currencies: JSON.parse(co.currencies) as Currency[] });
  });

  /* ------------------------------------------------------------ billing */

  app.get('/api/billing', (c) => {
    need(c, 'company.manage');
    const payments = sql.all(
      `SELECT date, plan, months, amount, method, reference, period_from AS periodFrom, period_to AS periodTo
         FROM subscription_payments WHERE company_id = ? ORDER BY id DESC`,
      c.get('user').company_id,
    );
    const company = c.get('company');
    return c.json({
      subscription: c.get('sub'),
      plan: company.plan,
      prices: pricesOf(company),
      priceLock: priceLock(company),
      paymentInstructions: config.paymentInstructions,
      supportContact: config.supportContact,
      payments,
    });
  });

  /* ----------------------------------------------- platform administration */

  const requireAdmin = (c: C) => {
    if (!c.get('user').is_platform_admin) throw notFound();
  };

  app.get('/api/admin/site', (c) => {
    requireAdmin(c);
    return c.json(siteStats(sql, new Date().toISOString().slice(0, 10), 30));
  });

  app.get('/api/admin/companies', (c) => {
    requireAdmin(c);
    const rows = sql.all<CompanyRow & {
      users: number;
      bookings: number;
      last_activity: string | null;
      owner_name: string | null;
      owner_email: string | null;
      owner_login: string | null;
    }>(
      `SELECT c.*,
              (SELECT COUNT(*) FROM users u WHERE u.company_id = c.id AND u.active = 1) AS users,
              (SELECT COUNT(*) FROM bookings b WHERE b.company_id = c.id) AS bookings,
              (SELECT MAX(created_at) FROM journal_entries e WHERE e.company_id = c.id) AS last_activity,
              (SELECT name FROM users u WHERE u.company_id = c.id AND u.role = 'owner' AND u.removed_at IS NULL ORDER BY id LIMIT 1) AS owner_name,
              (SELECT email FROM users u WHERE u.company_id = c.id AND u.role = 'owner' AND u.removed_at IS NULL ORDER BY id LIMIT 1) AS owner_email,
              (SELECT MAX(last_login_at) FROM users u WHERE u.company_id = c.id) AS owner_login
         FROM companies c ORDER BY c.id DESC`,
    );
    const companies = rows.map((r) => ({
      id: r.id,
      name: r.name,
      city: r.city,
      phone: r.phone,
      createdAt: r.created_at,
      users: r.users,
      bookings: r.bookings,
      lastActivity: r.last_activity,
      lastLogin: r.owner_login,
      ownerName: r.owner_name,
      ownerEmail: r.owner_email,
      plan: r.plan,
      subscription: subscriptionOf(r),
      // Its own monthly prices today, and the lock behind them if it has one.
      prices: pricesOf(r),
      priceLock: priceLock(r),
    }));
    const payingList = companies.filter((x) => x.subscription.state === 'active');
    const paying = payingList.length;
    const revenue = sql.get<{ month: number | null; total: number | null }>(
      `SELECT SUM(CASE WHEN date >= ? THEN amount END) AS month, SUM(amount) AS total FROM subscription_payments`,
      monthStart(today()),
    )!;
    return c.json({
      companies,
      summary: {
        companies: companies.length,
        paying,
        trial: companies.filter((x) => x.subscription.state === 'trial').length,
        expired: companies.filter((x) => x.subscription.state === 'expired').length,
        pro: companies.filter((x) => x.plan === 'pro').length,
        // Each paying agency at its own price for its plan.
        mrrUsd: payingList.reduce((s, x) => s + x.prices[x.plan], 0),
        collectedThisMonth: revenue.month ?? 0,
        collectedTotal: revenue.total ?? 0,
      },
      prices: listPrices,
    });
  });

  app.get('/api/admin/companies/:id/payments', (c) => {
    requireAdmin(c);
    return c.json({
      payments: sql.all(
        `SELECT p.*, u.name AS recordedBy FROM subscription_payments p LEFT JOIN users u ON u.id = p.recorded_by
          WHERE p.company_id = ? ORDER BY p.id DESC`,
        idParam(c),
      ),
    });
  });

  app.post('/api/admin/companies/:id/payments', async (c) => {
    requireAdmin(c);
    const input = S.parse(S.subscriptionPaymentInput, await body(c));
    const id = idParam(c);
    const result = sql.tx(() => {
      const co = sql.get<CompanyRow>(`SELECT * FROM companies WHERE id = ?`, id);
      if (!co) throw notFound('Company not found.');
      const t = today();
      // A new period starts the day after current access ends, or today if it already has.
      const currentEnd = co.paid_until && co.paid_until > co.trial_ends_at ? co.paid_until : co.trial_ends_at;
      const periodFrom = currentEnd >= t ? addDays(currentEnd, 1) : t;
      const periodTo = addDays(addMonths(periodFrom, input.months), -1);
      const plan = input.plan ?? co.plan;
      sql.run(
        `INSERT INTO subscription_payments
           (company_id, plan, date, months, amount, method, reference, note, period_from, period_to, recorded_by, created_at)
         VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
        id,
        plan,
        input.date ?? t,
        input.months,
        input.amount,
        input.method,
        input.reference,
        input.note,
        periodFrom,
        periodTo,
        c.get('user').id,
        nowIso(),
      );
      sql.run(`UPDATE companies SET paid_until = ?, suspended = 0, plan = ? WHERE id = ?`, periodTo, plan, id);
      audit(sql, id, null, 'subscription.paid', `${plan}, ${input.months} month(s) via ${input.method}, until ${periodTo}`);
      return { periodFrom, periodTo };
    });
    return c.json(result, 201);
  });

  app.post('/api/admin/companies/:id/plan', async (c) => {
    requireAdmin(c);
    const { plan } = S.parse(S.planInput, await body(c));
    const id = idParam(c);
    const { changes } = sql.run(`UPDATE companies SET plan = ? WHERE id = ?`, plan, id);
    if (!changes) throw notFound('Company not found.');
    audit(sql, id, null, 'subscription.plan_changed', plan);
    return c.json({ ok: true, plan });
  });

  // An agency's own price, kept until a date (two prices and a date), or back
  // to the list price.
  app.post('/api/admin/companies/:id/price', async (c) => {
    requireAdmin(c);
    const input = S.parse(S.priceLockInput, await body(c));
    const id = idParam(c);
    const co = sql.get<CompanyRow>(`SELECT * FROM companies WHERE id = ?`, id);
    if (!co) throw notFound('Company not found.');
    const t = today();
    let lock: PriceLock | null;
    if (input.clear) {
      lock = null;
    } else {
      if (input.basic === undefined || input.pro === undefined || !input.until) {
        throw badRequest('Give both prices and the date they are kept until.');
      }
      if (input.until < t) throw badRequest('The date the price is kept until must be today or later.');
      lock = { basic: input.basic, pro: input.pro, until: input.until };
    }
    const usd = (n: number) => '$' + n;
    sql.tx(() => {
      sql.run(
        `UPDATE companies SET price_basic_usd = ?, price_pro_usd = ?, price_locked_until = ? WHERE id = ?`,
        lock?.basic ?? null,
        lock?.pro ?? null,
        lock?.until ?? null,
        id,
      );
      audit(
        sql,
        id,
        null,
        lock ? 'subscription.price_kept' : 'subscription.price_released',
        lock
          ? `${usd(lock.basic)} Basic / ${usd(lock.pro)} Pro a month until ${lock.until}`
          : `back to ${usd(listPrices.basic)} / ${usd(listPrices.pro)}`,
      );
    });
    return c.json({ priceLock: lock, prices: agencyPrices(listPrices, lock, t) });
  });

  app.post('/api/admin/companies/:id/suspend', async (c) => {
    requireAdmin(c);
    const input = S.parse(S.suspendInput, await body(c));
    const id = idParam(c);
    const { changes } = sql.run(`UPDATE companies SET suspended = ? WHERE id = ?`, input.suspended, id);
    if (!changes) throw notFound('Company not found.');
    audit(sql, id, null, input.suspended ? 'subscription.suspended' : 'subscription.restored');
    return c.json({ ok: true });
  });

  app.get('/api/admin/companies/:id/users', (c) => {
    requireAdmin(c);
    const users = sql.all<{ id: number; name: string; email: string; role: string; last_login_at: string | null }>(
      `SELECT id, name, email, role, last_login_at FROM users WHERE company_id = ? AND active = 1
        ORDER BY CASE role WHEN 'owner' THEN 0 WHEN 'accountant' THEN 1 ELSE 2 END, name`,
      idParam(c),
    );
    return c.json({ users: users.map((u) => ({ id: u.id, name: u.name, email: u.email, role: u.role, lastLoginAt: u.last_login_at })) });
  });

  // For someone locked out (there is no email reset): a temporary password,
  // shown once to the platform admin to pass on. Their sessions end, and they
  // choose their own password the next time they sign in.
  app.post('/api/admin/companies/:id/users/:userId/password', async (c) => {
    requireAdmin(c);
    const companyId = idParam(c);
    const userId = Number(c.req.param('userId'));
    const target = sql.get<{ id: number; name: string }>(
      `SELECT id, name FROM users WHERE id = ? AND company_id = ? AND active = 1`,
      userId,
      companyId,
    );
    if (!target) throw notFound('User not found.');
    const password = temporaryPassword();
    const hash = await hashPassword(password);
    sql.tx(() => {
      sql.run(`UPDATE users SET password_hash = ?, password_temporary = 1 WHERE id = ?`, hash, target.id);
      deleteUserSessions(sql, target.id);
      loginLimiter.reset(sql.get<{ email: string }>(`SELECT email FROM users WHERE id = ?`, target.id)!.email);
      audit(sql, companyId, null, 'user.password_reset_by_platform', target.name);
    });
    return c.json({ password });
  });

  app.post('/api/admin/companies/:id/trial', async (c) => {
    requireAdmin(c);
    const input = S.parse(S.extendTrialInput, await body(c));
    const id = idParam(c);
    const co = sql.get<CompanyRow>(`SELECT * FROM companies WHERE id = ?`, id);
    if (!co) throw notFound('Company not found.');
    const t = today();
    const trialEnds = addDays(co.trial_ends_at > t ? co.trial_ends_at : t, input.days);
    sql.run(`UPDATE companies SET trial_ends_at = ? WHERE id = ?`, trialEnds, id);
    audit(sql, id, null, 'subscription.trial_extended', `until ${trialEnds}`);
    return c.json({ trialEndsAt: trialEnds });
  });

  // An agency closed for good: everything in it, and its people's accounts,
  // so their emails can sign up again. Its name must be typed to confirm.
  app.delete('/api/admin/companies/:id', async (c) => {
    requireAdmin(c);
    const { confirm } = S.parse(S.deleteCompanyInput, await body(c));
    const id = idParam(c);
    const me = c.get('user');
    const co = sql.get<{ id: number; name: string }>(`SELECT id, name FROM companies WHERE id = ?`, id);
    if (!co) throw notFound('Company not found.');
    const runsPlatform = co.id === me.company_id || sql.get(`SELECT 1 FROM users WHERE company_id = ? AND is_platform_admin = 1`, id);
    if (runsPlatform) throw badRequest('This agency runs the platform and cannot be deleted.');
    if (confirm.trim() !== co.name.trim()) throw badRequest('Type the agency name exactly as shown to delete it.');
    const counts = sql.get<{ users: number; bookings: number }>(
      `SELECT (SELECT COUNT(*) FROM users WHERE company_id = ?) AS users, (SELECT COUNT(*) FROM bookings WHERE company_id = ?) AS bookings`,
      id,
      id,
    )!;
    sql.tx(() => {
      deleteCompany(sql, id);
      // Noted in the platform operator's own log: the agency's log is gone with it.
      audit(sql, me.company_id, me.id, 'company.deleted', `${co.name} (#${id}): ${counts.users} people, ${counts.bookings} bookings`);
    });
    return c.json({ ok: true });
  });

  app.all('/api/*', (c) => c.json({ error: 'Not found.' }, 404));

  return Object.assign(app, { notifier });
}
