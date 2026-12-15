import assert from 'node:assert/strict';
import { openDatabase, type Sql } from '../server/db.ts';
import { createApp, type Config } from '../server/app.ts';

export type App = ReturnType<typeof createApp>;

export const testConfig: Config = {
  appName: 'Test Ledger',
  priceUsd: 15,
  proPriceUsd: 35,
  trialDays: 14,
  paymentInstructions: 'Pay us.',
  supportContact: '',
  secureCookies: false,
  allowSignup: true,
  trustProxy: false,
};

export function setup(overrides: Partial<Config> = {}) {
  const sql = openDatabase(':memory:');
  const app = createApp(sql, { ...testConfig, ...overrides });
  return { sql, app };
}

export interface Res<T = any> {
  status: number;
  body: T;
}

/** A browser-like client: remembers the session cookie between requests. */
export class Client {
  app: App;
  cookie = '';

  constructor(app: App) {
    this.app = app;
  }

  async req<T = any>(method: string, path: string, body?: unknown): Promise<Res<T>> {
    const headers: Record<string, string> = {};
    if (this.cookie) headers.cookie = this.cookie;
    let payload: string | undefined;
    if (method !== 'GET') {
      headers['content-type'] = 'application/json';
      payload = JSON.stringify(body ?? {});
    }
    const res = await this.app.request(path, { method, headers, body: payload });
    const set = res.headers.get('set-cookie');
    if (set) {
      const m = /al_session=([^;]*)/.exec(set);
      if (m) this.cookie = m[1] ? `al_session=${m[1]}` : '';
    }
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null };
  }

  get<T = any>(path: string) {
    return this.req<T>('GET', path);
  }
  post<T = any>(path: string, body?: unknown) {
    return this.req<T>('POST', path, body);
  }
  put<T = any>(path: string, body?: unknown) {
    return this.req<T>('PUT', path, body);
  }
  patch<T = any>(path: string, body?: unknown) {
    return this.req<T>('PATCH', path, body);
  }

  /** Request that must succeed; returns the body. */
  async ok<T = any>(method: string, path: string, body?: unknown): Promise<T> {
    const r = await this.req<T>(method, path, body);
    assert.ok(r.status >= 200 && r.status < 300, `${method} ${path} → ${r.status} ${JSON.stringify(r.body)}`);
    return r.body;
  }
}

let n = 0;
export async function signup(app: App, opts: { company?: string; baseCurrency?: string; currencies?: string[] } = {}) {
  const c = new Client(app);
  const email = `owner${++n}@example.com`;
  await c.ok('POST', '/api/auth/signup', {
    companyName: opts.company ?? `Agency ${n}`,
    name: 'Owner',
    phone: '0750 123 4567',
    email,
    password: 'correct horse battery',
    baseCurrency: opts.baseCurrency ?? 'USD',
    currencies: opts.currencies ?? ['USD', 'IQD'],
  });
  return Object.assign(c, { email });
}

/** A staff member's first sign-in: with the password the owner gave them,
 *  then their own, as the app asks. */
export async function staffSignIn(app: App, email: string, given: string) {
  const c = new Client(app);
  await c.ok('POST', '/api/auth/login', { email, password: given });
  await c.ok('POST', '/api/me/password', { newPassword: `${given} mine` });
  return c;
}

/** Dollars (or any currency) to hundredths. */
export const m = (x: number) => Math.round(x * 100);

/** Every entry balances in each currency, and in the base currency. */
export function assertLedgerBalanced(sql: Sql) {
  const perCurrency = sql.all(
    `SELECT entry_id, currency, SUM(amount) AS s FROM journal_lines GROUP BY entry_id, currency HAVING s != 0`,
  );
  assert.deepEqual([...perCurrency], [], 'every entry balances per currency');
  const base = sql.all(`SELECT entry_id, SUM(base_amount) AS s FROM journal_lines GROUP BY entry_id HAVING s != 0`);
  assert.deepEqual([...base], [], 'every entry balances in base currency');
}

/** Move a signed-in client's company onto the Pro plan. */
export async function makePro(sql: Sql, c: Client) {
  const me = await c.ok('GET', '/api/me');
  sql.run(`UPDATE companies SET plan = 'pro' WHERE id = ?`, me.company.id);
}

export async function accountId(c: Client, predicate: (a: any) => boolean): Promise<number> {
  const { accounts } = await c.ok('GET', '/api/accounts');
  const a = accounts.find(predicate);
  assert.ok(a, 'account exists');
  return a.id;
}

/** A native app: sends its token in a header and never stores cookies. */
export class AppClient {
  app: App;
  token = '';
  headers: Record<string, string>;
  constructor(app: App, headers: Record<string, string> = { 'x-folio-client': 'ios/1.0 (1)' }) {
    this.app = app;
    this.headers = headers;
  }
  async req(method: string, path: string, body?: unknown, extra: Record<string, string> = {}) {
    const headers: Record<string, string> = { ...this.headers, ...extra };
    if (this.token) headers.authorization = `Bearer ${this.token}`;
    if (method !== 'GET') headers['content-type'] = 'application/json';
    const res = await this.app.request(path, { method, headers, body: method === 'GET' ? undefined : JSON.stringify(body ?? {}) });
    const text = await res.text();
    return { status: res.status, body: text ? JSON.parse(text) : null, headers: res.headers };
  }
  async signIn(email: string, password: string, device = 'Test iPhone') {
    const r = await this.req('POST', '/api/auth/token', { email, password, device });
    assert.equal(r.status, 201, JSON.stringify(r.body));
    assert.equal(r.headers.get('set-cookie'), null, 'apps get a token, not a cookie');
    this.token = r.body.token;
    return r.body;
  }
}
