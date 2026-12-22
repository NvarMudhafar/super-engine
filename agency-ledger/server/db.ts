import { DatabaseSync, type SQLInputValue } from 'node:sqlite';
import { mkdirSync } from 'node:fs';
import { dirname } from 'node:path';

/**
 * Thin wrapper over node:sqlite. Every query in the app is synchronous, so a
 * transaction is simply "everything between BEGIN and COMMIT on this thread";
 * no request can interleave with another one's writes.
 */

type Param = SQLInputValue | boolean | undefined;

function bind(params: Param[]): SQLInputValue[] {
  return params.map((p) => (p === undefined ? null : typeof p === 'boolean' ? (p ? 1 : 0) : p));
}

export class Sql {
  readonly db: DatabaseSync;
  #cache = new Map<string, ReturnType<DatabaseSync['prepare']>>();
  #depth = 0;

  constructor(db: DatabaseSync) {
    this.db = db;
  }

  #stmt(sql: string) {
    let s = this.#cache.get(sql);
    if (!s) {
      s = this.db.prepare(sql);
      this.#cache.set(sql, s);
    }
    return s;
  }

  all<T = Record<string, unknown>>(sql: string, ...params: Param[]): T[] {
    return this.#stmt(sql).all(...bind(params)) as T[];
  }

  get<T = Record<string, unknown>>(sql: string, ...params: Param[]): T | undefined {
    return this.#stmt(sql).get(...bind(params)) as T | undefined;
  }

  run(sql: string, ...params: Param[]): { changes: number; id: number } {
    const r = this.#stmt(sql).run(...bind(params));
    return { changes: Number(r.changes), id: Number(r.lastInsertRowid) };
  }

  /** Run `fn` atomically. Nested calls join the outer transaction. */
  tx<T>(fn: () => T): T {
    if (this.#depth > 0) {
      this.#depth++;
      try {
        return fn();
      } finally {
        this.#depth--;
      }
    }
    this.db.exec('BEGIN IMMEDIATE');
    this.#depth = 1;
    try {
      const result = fn();
      this.db.exec('COMMIT');
      return result;
    } catch (err) {
      this.db.exec('ROLLBACK');
      throw err;
    } finally {
      this.#depth = 0;
    }
  }

  /** Next value of a per-company counter (booking numbers, voucher numbers…). */
  next(companyId: number, key: string): number {
    const row = this.get<{ value: number }>(
      `INSERT INTO counters (company_id, key, value) VALUES (?, ?, 1)
       ON CONFLICT (company_id, key) DO UPDATE SET value = value + 1
       RETURNING value`,
      companyId,
      key,
    );
    return row!.value;
  }
}

export function openDatabase(file: string): Sql {
  if (file !== ':memory:') mkdirSync(dirname(file), { recursive: true });
  const db = new DatabaseSync(file);
  db.exec('PRAGMA foreign_keys = ON; PRAGMA busy_timeout = 5000;');
  if (file !== ':memory:') db.exec('PRAGMA journal_mode = WAL; PRAGMA synchronous = NORMAL;');
  const sql = new Sql(db);
  migrate(sql);
  return sql;
}

/**
 * Schema migrations, applied in order and recorded in `meta.schema_version`.
 * Never edit a migration that has shipped — append a new one.
 */
export const MIGRATIONS: string[] = [
  /* 1 — initial schema */ `
  CREATE TABLE companies (
    id              INTEGER PRIMARY KEY,
    name            TEXT NOT NULL,
    base_currency   TEXT NOT NULL,
    currencies      TEXT NOT NULL,            -- JSON array of enabled currency codes
    phone           TEXT,
    email           TEXT,
    address         TEXT,
    city            TEXT,
    invoice_note    TEXT,
    trial_ends_at   TEXT NOT NULL,            -- YYYY-MM-DD, last day of the trial
    paid_until      TEXT,                     -- YYYY-MM-DD, last paid day
    suspended       INTEGER NOT NULL DEFAULT 0,
    rates_updated_at TEXT,
    created_at      TEXT NOT NULL
  );

  CREATE TABLE users (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    email           TEXT NOT NULL UNIQUE COLLATE NOCASE,
    name            TEXT NOT NULL,
    password_hash   TEXT NOT NULL,
    role            TEXT NOT NULL CHECK (role IN ('owner', 'accountant', 'agent')),
    active          INTEGER NOT NULL DEFAULT 1,
    is_platform_admin INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL,
    last_login_at   TEXT
  );
  CREATE INDEX users_company ON users(company_id);

  CREATE TABLE sessions (
    token_hash      TEXT PRIMARY KEY,
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    created_at      TEXT NOT NULL,
    expires_at      TEXT NOT NULL
  );
  CREATE INDEX sessions_user ON sessions(user_id);

  CREATE TABLE rates (
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    currency        TEXT NOT NULL,
    per_usd         REAL NOT NULL,            -- units of this currency per 1 USD
    PRIMARY KEY (company_id, currency)
  );

  CREATE TABLE counters (
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    key             TEXT NOT NULL,
    value           INTEGER NOT NULL,
    PRIMARY KEY (company_id, key)
  );

  CREATE TABLE accounts (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    code            TEXT NOT NULL,
    name            TEXT NOT NULL,
    type            TEXT NOT NULL CHECK (type IN ('asset', 'liability', 'equity', 'income', 'expense')),
    role            TEXT NOT NULL,            -- money | receivable | payable | revenue | cost | expense | equity | opening | fx
    currency        TEXT,                     -- money accounts hold exactly one currency
    money_kind      TEXT,                     -- cash | bank | wallet
    service         TEXT,                     -- revenue / cost accounts: which service
    system          INTEGER NOT NULL DEFAULT 0,
    archived        INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL,
    UNIQUE (company_id, code)
  );
  CREATE INDEX accounts_company ON accounts(company_id, role);

  CREATE TABLE parties (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    kind            TEXT NOT NULL CHECK (kind IN ('customer', 'supplier')),
    name            TEXT NOT NULL,
    category        TEXT,
    phone           TEXT,
    email           TEXT,
    notes           TEXT,
    archived        INTEGER NOT NULL DEFAULT 0,
    created_at      TEXT NOT NULL
  );
  CREATE INDEX parties_company ON parties(company_id, kind, name);

  CREATE TABLE journal_entries (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    number          INTEGER NOT NULL,
    date            TEXT NOT NULL,
    kind            TEXT NOT NULL,            -- booking | refund | receipt | payment | expense | transfer | opening | journal | reversal
    source_type     TEXT,                     -- booking | voucher
    source_id       INTEGER,
    memo            TEXT,
    reverses_id     INTEGER REFERENCES journal_entries(id),
    reversed_by_id  INTEGER REFERENCES journal_entries(id),
    created_by      INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL,
    UNIQUE (company_id, number)
  );
  CREATE INDEX entries_company_date ON journal_entries(company_id, date);
  CREATE INDEX entries_source ON journal_entries(company_id, source_type, source_id);

  CREATE TABLE journal_lines (
    id              INTEGER PRIMARY KEY,
    entry_id        INTEGER NOT NULL REFERENCES journal_entries(id),
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    date            TEXT NOT NULL,            -- copy of the entry date, for fast range queries
    account_id      INTEGER NOT NULL REFERENCES accounts(id),
    party_id        INTEGER REFERENCES parties(id),
    currency        TEXT NOT NULL,
    amount          INTEGER NOT NULL,         -- hundredths; debit positive, credit negative
    base_amount     INTEGER NOT NULL,         -- the same in the company's base currency, at the posting-day rate
    memo            TEXT
  );
  CREATE INDEX lines_account ON journal_lines(company_id, account_id, date);
  CREATE INDEX lines_party ON journal_lines(company_id, party_id, date);
  CREATE INDEX lines_entry ON journal_lines(entry_id);

  CREATE TABLE bookings (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    number          INTEGER NOT NULL,
    date            TEXT NOT NULL,
    service         TEXT NOT NULL,
    customer_id     INTEGER NOT NULL REFERENCES parties(id),
    supplier_id     INTEGER REFERENCES parties(id),
    description     TEXT,                     -- route, hotel, visa type…
    passengers      TEXT,
    reference       TEXT,                     -- PNR, ticket number, voucher number
    travel_date     TEXT,
    return_date     TEXT,
    price           INTEGER NOT NULL,
    price_currency  TEXT NOT NULL,
    cost            INTEGER NOT NULL,
    cost_currency   TEXT NOT NULL,
    price_base      INTEGER NOT NULL,
    cost_base       INTEGER NOT NULL,
    refunded_price  INTEGER NOT NULL DEFAULT 0,
    refunded_cost   INTEGER NOT NULL DEFAULT 0,
    refunded_price_base INTEGER NOT NULL DEFAULT 0,
    refunded_cost_base  INTEGER NOT NULL DEFAULT 0,
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'void')),
    void_reason     TEXT,
    agent_id        INTEGER REFERENCES users(id),
    entry_id        INTEGER REFERENCES journal_entries(id),
    notes           TEXT,
    created_by      INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL,
    updated_at      TEXT NOT NULL,
    UNIQUE (company_id, number)
  );
  CREATE INDEX bookings_company_date ON bookings(company_id, date);
  CREATE INDEX bookings_customer ON bookings(company_id, customer_id);
  CREATE INDEX bookings_supplier ON bookings(company_id, supplier_id);

  CREATE TABLE booking_refunds (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    booking_id      INTEGER NOT NULL REFERENCES bookings(id),
    date            TEXT NOT NULL,
    customer_amount INTEGER NOT NULL,         -- credited back to the customer, in the price currency
    supplier_amount INTEGER NOT NULL,         -- credited back by the supplier, in the cost currency
    note            TEXT,
    entry_id        INTEGER REFERENCES journal_entries(id),
    created_by      INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL
  );
  CREATE INDEX refunds_booking ON booking_refunds(booking_id);

  CREATE TABLE vouchers (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    type            TEXT NOT NULL CHECK (type IN ('receipt', 'payment', 'expense', 'transfer')),
    number          INTEGER NOT NULL,
    date            TEXT NOT NULL,
    money_account_id INTEGER NOT NULL REFERENCES accounts(id),
    amount          INTEGER NOT NULL,         -- in the money account's currency
    party_id        INTEGER REFERENCES parties(id),
    applied_currency TEXT,                    -- receipt/payment: currency of the party balance it settles
    applied_amount  INTEGER,
    counter_account_id INTEGER REFERENCES accounts(id), -- expense: the expense account; transfer: destination
    counter_amount  INTEGER,                  -- transfer: amount arriving, in the destination currency
    booking_id      INTEGER REFERENCES bookings(id),
    reference       TEXT,
    memo            TEXT,
    status          TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'void')),
    void_reason     TEXT,
    entry_id        INTEGER REFERENCES journal_entries(id),
    created_by      INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL,
    UNIQUE (company_id, type, number)
  );
  CREATE INDEX vouchers_company_date ON vouchers(company_id, date);
  CREATE INDEX vouchers_party ON vouchers(company_id, party_id);

  CREATE TABLE subscription_payments (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    date            TEXT NOT NULL,
    months          INTEGER NOT NULL,
    amount          INTEGER NOT NULL,         -- hundredths of USD
    method          TEXT NOT NULL,
    reference       TEXT,
    note            TEXT,
    period_from     TEXT NOT NULL,
    period_to       TEXT NOT NULL,
    recorded_by     INTEGER REFERENCES users(id),
    created_at      TEXT NOT NULL
  );

  CREATE TABLE audit_log (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    user_id         INTEGER REFERENCES users(id),
    action          TEXT NOT NULL,
    detail          TEXT,
    created_at      TEXT NOT NULL
  );
  CREATE INDEX audit_company ON audit_log(company_id, id);
  `,
  /* 2 — plans */ `
  ALTER TABLE companies ADD COLUMN plan TEXT NOT NULL DEFAULT 'basic';
  ALTER TABLE subscription_payments ADD COLUMN plan TEXT NOT NULL DEFAULT 'basic';
  `,
  /* 3 — the exchange rate a sale was agreed at */ `
  ALTER TABLE bookings ADD COLUMN rates TEXT;           -- JSON: units of each currency per 1 USD
  `,
  /* 4 — ticket changes: sales and cost accounts for companies that predate them */ `
  INSERT INTO accounts (company_id, code, name, type, role, service, system, created_at)
  SELECT c.id, '4009', 'Sales – Ticket changes', 'income', 'revenue', 'change', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM companies c
  WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.company_id = c.id AND a.role = 'revenue' AND a.service = 'change');
  INSERT INTO accounts (company_id, code, name, type, role, service, system, created_at)
  SELECT c.id, '5009', 'Cost of sales – Ticket changes', 'expense', 'cost', 'change', 1, strftime('%Y-%m-%dT%H:%M:%fZ', 'now')
  FROM companies c
  WHERE NOT EXISTS (SELECT 1 FROM accounts a WHERE a.company_id = c.id AND a.role = 'cost' AND a.service = 'change');
  `,
  /* 5 — a password someone else set (a new login, or a reset) must be replaced at the next sign-in */ `
  ALTER TABLE users ADD COLUMN password_temporary INTEGER NOT NULL DEFAULT 0;
  `,
  /* 6 — apps beside the website: device sessions, retry-safe writes, a change counter to sync by */ `
  ALTER TABLE sessions ADD COLUMN kind TEXT NOT NULL DEFAULT 'web';   -- web (cookie) | app (bearer token)
  ALTER TABLE sessions ADD COLUMN device TEXT;                        -- "Nvar's iPhone"
  ALTER TABLE sessions ADD COLUMN last_used_at TEXT;
  ALTER TABLE companies ADD COLUMN data_version INTEGER NOT NULL DEFAULT 0;
  ALTER TABLE companies ADD COLUMN data_changed_at TEXT;
  CREATE TABLE idempotency_keys (
    user_id         INTEGER NOT NULL REFERENCES users(id) ON DELETE CASCADE,
    key             TEXT NOT NULL,
    method          TEXT NOT NULL,
    path            TEXT NOT NULL,
    status          INTEGER,                  -- null while the first request is still running
    body            TEXT,
    created_at      TEXT NOT NULL,
    PRIMARY KEY (user_id, key)
  );
  CREATE INDEX idempotency_created ON idempotency_keys(created_at);
  `,
  /* 7 — push notifications to the app, per app sign-in (signing out stops them) */ `
  ALTER TABLE sessions ADD COLUMN push_token TEXT;
  ALTER TABLE sessions ADD COLUMN push_env TEXT;                      -- production | sandbox
  ALTER TABLE sessions ADD COLUMN push_lang TEXT;                     -- en | ckb | ar
  `,
  /* 8 — the agency's logo, printed on invoices, receipts and statements (server/logo.ts) */ `
  CREATE TABLE company_logos (
    company_id      INTEGER PRIMARY KEY REFERENCES companies(id) ON DELETE CASCADE,
    data            TEXT NOT NULL,            -- data: URL, PNG / JPEG / WebP
    updated_at      TEXT NOT NULL
  );
  ALTER TABLE companies ADD COLUMN logo_updated_at TEXT;             -- null: no logo
  `,
  /* 9 — how printed documents look: the highlight colour and the folded corner */ `
  ALTER TABLE companies ADD COLUMN doc_accent TEXT;                  -- #RRGGBB; null: Folio's apricot
  ALTER TABLE companies ADD COLUMN doc_fold INTEGER NOT NULL DEFAULT 1;
  `,
  /* 10 — staff removed from a team (server/erase.ts): never listed, email freed */ `
  ALTER TABLE users ADD COLUMN removed_at TEXT;
  `,
  /* 11 — an agency's own monthly price, kept until a date (shared/domain.ts: agencyPrices) */ `
  ALTER TABLE companies ADD COLUMN price_basic_usd REAL;            -- null: the list price (PRICE_USD)
  ALTER TABLE companies ADD COLUMN price_pro_usd REAL;              -- null: the list price (PRO_PRICE_USD)
  ALTER TABLE companies ADD COLUMN price_locked_until TEXT;         -- YYYY-MM-DD, the last day it applies
  `,
  /* 12 — no founding price after all (December 2026): the $15 / $35 that the
     first version of 11 gave agencies that had paid comes off, so nobody pays
     less than the list price ($20 / $40). */ `
  UPDATE companies SET price_basic_usd = NULL, price_pro_usd = NULL, price_locked_until = NULL
   WHERE price_basic_usd = 15 AND price_pro_usd = 35;
  `,
  /* 13 — the trip beyond the sale (shared/travel.ts): flights and tickets,
     passports, and where a visa application is */ `
  ALTER TABLE bookings ADD COLUMN segments TEXT;          -- JSON: [{airline, flight, cls, date, from, to, depart, arrive, nextDay}]
  ALTER TABLE bookings ADD COLUMN tickets TEXT;           -- JSON: [{number, passenger}]
  ALTER TABLE bookings ADD COLUMN passports TEXT;         -- JSON: [{name, number, nationality, expiry}]
  ALTER TABLE bookings ADD COLUMN visa_status TEXT;       -- visas: received | submitted | approved | rejected | delivered
  ALTER TABLE bookings ADD COLUMN visa_status_at TEXT;
  UPDATE bookings SET visa_status = 'delivered', visa_status_at = updated_at WHERE service = 'visa';
  `,
  /* 14 — visits to the home page, counted without cookies (server/site-stats.ts) */ `
  CREATE TABLE site_views (
    day     TEXT NOT NULL,                 -- YYYY-MM-DD (UTC)
    page    TEXT NOT NULL,                 -- / · /ckb/ · /ar/
    source  TEXT NOT NULL,                 -- Google, Facebook, Direct… (sourceName)
    views   INTEGER NOT NULL,
    PRIMARY KEY (day, page, source)
  );
  CREATE TABLE site_visitors (
    day     TEXT NOT NULL,
    visitor TEXT NOT NULL,                 -- a hash with that day's salt: meaningless once the salt is gone
    page    TEXT NOT NULL,                 -- where they arrived
    source  TEXT NOT NULL,                 -- where they came from
    PRIMARY KEY (day, visitor)
  );
  CREATE TABLE site_salts (
    day  TEXT PRIMARY KEY,
    salt TEXT NOT NULL                     -- only today's is kept
  );
  `,
  /* 15 — more than one thing in a booking (server/bookings.ts): two tickets on
     different routes, a hotel and a visa. Each item has its own service,
     supplier, price and cost; the booking keeps their totals and a summary.
     Every booking so far becomes a booking of one item; refunds are per item. */ `
  CREATE TABLE booking_items (
    id              INTEGER PRIMARY KEY,
    company_id      INTEGER NOT NULL REFERENCES companies(id),
    booking_id      INTEGER NOT NULL REFERENCES bookings(id),
    position        INTEGER NOT NULL,
    service         TEXT NOT NULL,
    description     TEXT,
    reference       TEXT,
    travel_date     TEXT,
    return_date     TEXT,
    supplier_id     INTEGER REFERENCES parties(id),
    price           INTEGER NOT NULL,          -- in the booking's price currency
    cost            INTEGER NOT NULL,          -- in the booking's cost currency
    price_base      INTEGER NOT NULL DEFAULT 0,
    cost_base       INTEGER NOT NULL DEFAULT 0,
    refunded_price  INTEGER NOT NULL DEFAULT 0,
    refunded_cost   INTEGER NOT NULL DEFAULT 0,
    refunded_price_base INTEGER NOT NULL DEFAULT 0,
    refunded_cost_base  INTEGER NOT NULL DEFAULT 0
  );
  CREATE INDEX booking_items_booking ON booking_items(booking_id, position);
  CREATE INDEX booking_items_supplier ON booking_items(company_id, supplier_id);
  INSERT INTO booking_items
    (company_id, booking_id, position, service, description, reference, travel_date, return_date, supplier_id,
     price, cost, price_base, cost_base, refunded_price, refunded_cost, refunded_price_base, refunded_cost_base)
    SELECT company_id, id, 1, service, description, reference, travel_date, return_date, supplier_id,
           price, cost, price_base, cost_base, refunded_price, refunded_cost, refunded_price_base, refunded_cost_base
      FROM bookings;
  ALTER TABLE booking_refunds ADD COLUMN item_id INTEGER REFERENCES booking_items(id);
  UPDATE booking_refunds SET item_id = (SELECT i.id FROM booking_items i WHERE i.booking_id = booking_refunds.booking_id);
  `,
  /* 16 — passengers per item: two tickets can be for two different people.
     The booking keeps everyone on it (search, passports, the itinerary). */ `
  ALTER TABLE booking_items ADD COLUMN passengers TEXT;
  UPDATE booking_items SET passengers = (SELECT b.passengers FROM bookings b WHERE b.id = booking_items.booking_id);
  `,
  /* 17 — flights and ticket numbers per item, so each ticket has its own
     itinerary. What a booking had goes on its first ticket item. */ `
  ALTER TABLE booking_items ADD COLUMN segments TEXT;   -- JSON, as bookings.segments
  ALTER TABLE booking_items ADD COLUMN tickets TEXT;    -- JSON, as bookings.tickets
  UPDATE booking_items
     SET segments = (SELECT b.segments FROM bookings b WHERE b.id = booking_items.booking_id),
         tickets = (SELECT b.tickets FROM bookings b WHERE b.id = booking_items.booking_id)
   WHERE id = (SELECT i.id FROM booking_items i
                WHERE i.booking_id = booking_items.booking_id AND i.service IN ('flight', 'change')
                ORDER BY i.position, i.id LIMIT 1);
  `,
  /* 18 — each item in its own currencies, and how many of it were sold: a
     ticket in dollars and a visa in dinars on one booking, three of the same
     ticket on one line. price and cost stay the line's totals (three tickets at
     $100 is a price of $300). The booking's own price and cost are now those in
     its first item's currency; totals come from the items, per currency. */ `
  ALTER TABLE booking_items ADD COLUMN quantity INTEGER NOT NULL DEFAULT 1;
  ALTER TABLE booking_items ADD COLUMN price_currency TEXT NOT NULL DEFAULT 'USD';
  ALTER TABLE booking_items ADD COLUMN cost_currency TEXT NOT NULL DEFAULT 'USD';
  UPDATE booking_items
     SET price_currency = (SELECT b.price_currency FROM bookings b WHERE b.id = booking_items.booking_id),
         cost_currency = (SELECT b.cost_currency FROM bookings b WHERE b.id = booking_items.booking_id);
  `,
];

function migrate(sql: Sql) {
  sql.db.exec('CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)');
  const row = sql.get<{ value: string }>(`SELECT value FROM meta WHERE key = 'schema_version'`);
  let version = row ? Number(row.value) : 0;
  while (version < MIGRATIONS.length) {
    sql.tx(() => {
      sql.db.exec(MIGRATIONS[version]);
      version++;
      sql.run(
        `INSERT INTO meta (key, value) VALUES ('schema_version', ?)
         ON CONFLICT (key) DO UPDATE SET value = excluded.value`,
        String(version),
      );
    });
  }
}
