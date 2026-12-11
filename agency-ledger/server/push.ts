/**
 * Push notifications to the iPhone app, through Apple's push service (APNs).
 *
 * Off until the server has an APNs key. In your Apple developer account,
 * Certificates, Identifiers & Profiles → Keys → "+" with Apple Push
 * Notifications service gives a .p8 file and a key ID. Then set:
 *
 *   APNS_KEY_FILE=/etc/folio/apns.p8   APNS_KEY_ID=…   APNS_TEAM_ID=…
 *   APNS_BUNDLE_ID=com.folioiraq.app   (the app's bundle ID)
 *
 * Each app sign-in sends its device token (PUT /api/me/push), and signing out
 * drops it with the session. Sending never holds up the request that caused
 * it, and a failed push is only logged: the books are the record, a push is a
 * courtesy.
 */
import { connect, type ClientHttp2Session } from 'node:http2';
import { createPrivateKey, sign, type KeyObject } from 'node:crypto';
import { readFileSync } from 'node:fs';
import { CKB } from '../web/lib/ckb.ts';
import { AR } from '../web/lib/ar.ts';
import { can, CURRENCIES, type Currency, type Role } from '../shared/domain.ts';
import type { Sql } from './db.ts';

export interface PushConfig {
  /** The .p8 key's contents (PEM). */
  keyPem: string;
  keyId: string;
  teamId: string;
  /** The app's bundle ID: APNs calls it the topic. */
  topic: string;
  /** Where to send; tests point these at a local stand-in. */
  hosts?: { production: string; sandbox: string };
}

export function pushConfigFromEnv(env: NodeJS.ProcessEnv): PushConfig | undefined {
  if (!env.APNS_KEY_FILE || !env.APNS_KEY_ID || !env.APNS_TEAM_ID) return undefined;
  return {
    keyPem: readFileSync(env.APNS_KEY_FILE, 'utf8'),
    keyId: env.APNS_KEY_ID,
    teamId: env.APNS_TEAM_ID,
    topic: env.APNS_BUNDLE_ID || 'com.folioiraq.app',
  };
}

export type PushEnvironment = 'production' | 'sandbox';

export interface PushMessage {
  title: string;
  body: string;
  /** Read by the app when the notification is tapped, e.g. which booking to open. */
  data?: Record<string, string | number>;
  /** Notifications with one thread ID are grouped together on the phone. */
  thread?: string;
}

export type PushResult = { ok: true } | { ok: false; status: number; reason: string; gone: boolean };

const APPLE = { production: 'https://api.push.apple.com', sandbox: 'https://api.sandbox.push.apple.com' };

const b64url = (b: Buffer | string) => Buffer.from(b).toString('base64url');

export class Apns {
  private readonly cfg: PushConfig;
  private readonly key: KeyObject;
  private jwt: { token: string; at: number } | null = null;
  private readonly connections = new Map<string, ClientHttp2Session>();

  constructor(cfg: PushConfig) {
    this.cfg = cfg;
    this.key = createPrivateKey(cfg.keyPem);
  }

  /** The signed token APNs asks for. Apple wants it renewed at most every 20 minutes and at least every hour. */
  authToken(now = Date.now()): string {
    if (this.jwt && now - this.jwt.at < 40 * 60_000) return this.jwt.token;
    const head = b64url(JSON.stringify({ alg: 'ES256', kid: this.cfg.keyId }));
    const claims = b64url(JSON.stringify({ iss: this.cfg.teamId, iat: Math.floor(now / 1000) }));
    const signature = sign('sha256', Buffer.from(`${head}.${claims}`), { key: this.key, dsaEncoding: 'ieee-p1363' });
    this.jwt = { token: `${head}.${claims}.${b64url(signature)}`, at: now };
    return this.jwt.token;
  }

  private connection(env: PushEnvironment): ClientHttp2Session {
    const origin = (this.cfg.hosts ?? APPLE)[env];
    const open = this.connections.get(origin);
    if (open && !open.closed && !open.destroyed) return open;
    const session = connect(origin);
    session.on('error', () => this.connections.delete(origin));
    session.on('goaway', () => this.connections.delete(origin));
    session.on('close', () => this.connections.delete(origin));
    session.unref(); // never keep the server running just for an idle connection
    this.connections.set(origin, session);
    return session;
  }

  send(deviceToken: string, env: PushEnvironment, msg: PushMessage): Promise<PushResult> {
    const payload = JSON.stringify({
      aps: {
        alert: { title: msg.title, body: msg.body },
        sound: 'default',
        ...(msg.thread ? { 'thread-id': msg.thread } : {}),
      },
      ...(msg.data ?? {}),
    });
    return new Promise((resolve) => {
      let req;
      try {
        req = this.connection(env).request({
          ':method': 'POST',
          ':path': `/3/device/${deviceToken}`,
          authorization: `bearer ${this.authToken()}`,
          'apns-topic': this.cfg.topic,
          'apns-push-type': 'alert',
          'apns-priority': '10',
          'content-type': 'application/json',
        });
      } catch (err) {
        resolve({ ok: false, status: 0, reason: String(err), gone: false });
        return;
      }
      let status = 0;
      let body = '';
      req.setTimeout(15_000, () => req.close());
      req.on('response', (h) => (status = Number(h[':status'])));
      req.setEncoding('utf8');
      req.on('data', (d: string) => (body += d));
      req.on('error', (err) => resolve({ ok: false, status, reason: String(err), gone: false }));
      req.on('close', () => {
        if (status === 200) return resolve({ ok: true });
        let reason = '';
        try {
          reason = (JSON.parse(body) as { reason?: string }).reason ?? '';
        } catch {
          reason = body;
        }
        // The app was deleted, or the token belongs to another app or environment: stop sending to it.
        const gone = status === 410 || (status === 400 && ['BadDeviceToken', 'DeviceTokenNotForTopic'].includes(reason));
        resolve({ ok: false, status, reason: reason || 'no answer', gone });
      });
      req.end(payload);
    });
  }

  close() {
    for (const s of this.connections.values()) s.close();
    this.connections.clear();
  }
}

/* --------------------------------------------------------------- wording */

type Lang = 'en' | 'ckb' | 'ar';
const DICTIONARIES: Partial<Record<Lang, Record<string, string>>> = { ckb: CKB, ar: AR };
const DINAR = { ckb: 'دینار', ar: 'دينار' };
const LRI = '⁦';
const PDI = '⁩';
const SYMBOL: Partial<Record<Currency, string>> = { USD: '$', EUR: '€', GBP: '£' };

/** Interface text, in English, Kurdish or Arabic from the website's dictionaries. */
export function tr(key: string, lang: Lang, vars: Record<string, string | number> = {}): string {
  const text = DICTIONARIES[lang]?.[key] ?? key;
  return text.replace(/\{(\w+)\}/g, (m, k: string) => (k in vars ? String(vars[k]) : m));
}

/** "$1,196.00" / "1,450,000 IQD", as on the website; Kurdish and Arabic keep the figure in one left-to-right piece. */
export function moneyText(minor: number, cur: Currency, lang: Lang): string {
  const decimals = CURRENCIES[cur]?.decimals ?? 2;
  const abs = new Intl.NumberFormat('en-US', { minimumFractionDigits: decimals, maximumFractionDigits: decimals }).format(Math.abs(minor) / 100);
  const symbol = SYMBOL[cur];
  const figure = `${minor < 0 ? '−' : ''}${symbol ?? ''}${abs}`;
  if (lang === 'en') return symbol ? figure : `${figure} ${cur}`;
  if (symbol) return LRI + figure + PDI;
  return cur === 'IQD' ? `${LRI}${figure}${PDI} ${DINAR[lang]}` : `${LRI}${figure} ${cur}${PDI}`;
}

/* ------------------------------------------------------------- notifier */

export interface Notifier {
  /** A customer paid (a receipt): tell the owners and accountants. */
  customerPaid(companyId: number, actorId: number, voucherId: number): void;
  /** A refund someone else has to hand back in cash: tell whoever holds the cash. */
  refundToHandBack(companyId: number, actorId: number, bookingId: number, amount: number): void;
  /** Wait for pushes on their way (tests, shutdown). */
  settle(): Promise<void>;
  close(): void;
}

export function createNotifier(sql: Sql, apns: Apns | null, log: (msg: string) => void = console.warn): Notifier {
  const pending = new Set<Promise<unknown>>();

  /** App sign-ins with push turned on, of this company's people who may see it. */
  const recipients = (companyId: number, actorId: number, permission: 'finance.view' | 'cash.write') =>
    sql
      .all<{ rowid: number; role: Role; push_token: string; push_env: PushEnvironment; push_lang: Lang | null }>(
        `SELECT s.rowid, u.role, s.push_token, s.push_env, s.push_lang
           FROM sessions s JOIN users u ON u.id = s.user_id
          WHERE u.company_id = ? AND u.id != ? AND u.active = 1
            AND s.push_token IS NOT NULL AND s.expires_at > ?`,
        companyId,
        actorId,
        new Date().toISOString(),
      )
      .filter((r) => can(r.role, permission));

  const deliver = (companyId: number, actorId: number, permission: 'finance.view' | 'cash.write', make: (lang: Lang) => PushMessage) => {
    if (!apns) return;
    for (const r of recipients(companyId, actorId, permission)) {
      const job = apns
        .send(r.push_token, r.push_env, make(r.push_lang === 'ckb' || r.push_lang === 'ar' ? r.push_lang : 'en'))
        .then((res) => {
          if (res.ok) return;
          if (res.gone) sql.run(`UPDATE sessions SET push_token = NULL WHERE rowid = ? AND push_token = ?`, r.rowid, r.push_token);
          else log(`Push not delivered (${res.status} ${res.reason})`);
        })
        .catch((err) => log(`Push failed: ${String(err)}`))
        .finally(() => pending.delete(job));
      pending.add(job);
    }
  };

  return {
    customerPaid(companyId, actorId, voucherId) {
      const v = sql.get<{ amount: number; currency: Currency; party: string | null; kind: string | null; booking_id: number | null; booking: number | null }>(
        `SELECT v.amount, m.currency, p.name AS party, p.kind, v.booking_id, b.number AS booking
           FROM vouchers v JOIN accounts m ON m.id = v.money_account_id
           LEFT JOIN parties p ON p.id = v.party_id LEFT JOIN bookings b ON b.id = v.booking_id
          WHERE v.id = ? AND v.company_id = ? AND v.type = 'receipt'`,
        voucherId,
        companyId,
      );
      if (!v || v.kind !== 'customer') return;
      deliver(companyId, actorId, 'finance.view', (lang) => {
        const vars = { name: v.party ?? '', amount: moneyText(v.amount, v.currency, lang), n: v.booking ?? '' };
        return {
          title: tr('Customer paid', lang),
          body: v.booking ? tr('{name} paid {amount} · B-{n}', lang, vars) : tr('{name} paid {amount}', lang, vars),
          data: v.booking_id ? { bookingId: v.booking_id } : undefined,
          thread: 'payments',
        };
      });
    },

    refundToHandBack(companyId, actorId, bookingId, amount) {
      const b = sql.get<{ number: number; price_currency: Currency; customer: string }>(
        `SELECT b.number, b.price_currency, p.name AS customer FROM bookings b JOIN parties p ON p.id = b.customer_id
          WHERE b.id = ? AND b.company_id = ?`,
        bookingId,
        companyId,
      );
      if (!b || amount <= 0) return;
      deliver(companyId, actorId, 'cash.write', (lang) => ({
        title: tr('Refund to hand back', lang),
        body: tr('Give {name} back {amount} for B-{n}.', lang, { name: b.customer, amount: moneyText(amount, b.price_currency, lang), n: b.number }),
        data: { bookingId },
        thread: 'refunds',
      }));
    },

    async settle() {
      while (pending.size) await Promise.allSettled([...pending]);
    },

    close() {
      apns?.close();
    },
  };
}
