import type { Sql } from './db.ts';
import { DEFAULT_RATES, SERVICES, type Currency } from '../shared/domain.ts';
import { addDays, badRequest, nowIso, today } from './util.ts';
import type { AccountRole } from './ledger.ts';

interface ChartRow {
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  role: AccountRole;
  service?: string;
}

/** The chart of accounts every new company starts with. */
function starterChart(): ChartRow[] {
  const rows: ChartRow[] = [
    { code: '1100', name: 'Customers (receivable)', type: 'asset', role: 'receivable' },
    { code: '2100', name: 'Suppliers (payable)', type: 'liability', role: 'payable' },
    { code: '3000', name: 'Opening balances', type: 'equity', role: 'opening' },
    { code: '3100', name: "Owner's capital", type: 'equity', role: 'equity' },
    { code: '3200', name: "Owner's drawings", type: 'equity', role: 'equity' },
    { code: '3900', name: 'Currency exchange', type: 'equity', role: 'fx' },
  ];
  for (const s of SERVICES) {
    rows.push({ code: `40${s.code}`, name: `Sales – ${s.label}`, type: 'income', role: 'revenue', service: s.key });
    rows.push({ code: `50${s.code}`, name: `Cost of sales – ${s.label}`, type: 'expense', role: 'cost', service: s.key });
  }
  return rows;
}

export const STARTER_EXPENSES = [
  'Rent',
  'Salaries & wages',
  'Electricity & generator',
  'Internet & phone',
  'Marketing & advertising',
  'Bank & transfer fees',
  'Government fees & licences',
  'Office supplies & maintenance',
  'Hospitality',
  'Other expenses',
];

export interface NewCompany {
  name: string;
  /** The agency's phone, asked at sign-up; shown on its invoices too. */
  phone?: string | null;
  baseCurrency: Currency;
  currencies: Currency[];
  trialDays: number;
}

/** Create a company with its chart of accounts, cash boxes and rates. Call inside a transaction. */
export function createCompany(sql: Sql, input: NewCompany): number {
  const currencies = [...new Set<Currency>([input.baseCurrency, ...input.currencies])];
  const created = nowIso();
  const { id: companyId } = sql.run(
    `INSERT INTO companies (name, phone, base_currency, currencies, trial_ends_at, rates_updated_at, created_at)
     VALUES (?, ?, ?, ?, ?, NULL, ?)`,
    input.name,
    input.phone ?? null,
    input.baseCurrency,
    JSON.stringify(currencies),
    addDays(today(), input.trialDays),
    created,
  );

  for (const row of starterChart()) {
    sql.run(
      `INSERT INTO accounts (company_id, code, name, type, role, service, system, created_at)
       VALUES (?, ?, ?, ?, ?, ?, 1, ?)`,
      companyId,
      row.code,
      row.name,
      row.type,
      row.role,
      row.service ?? null,
      created,
    );
  }
  STARTER_EXPENSES.forEach((name, i) => {
    sql.run(
      `INSERT INTO accounts (company_id, code, name, type, role, created_at)
       VALUES (?, ?, ?, 'expense', 'expense', ?)`,
      companyId,
      `6${String(i + 1).padStart(3, '0')}`,
      name,
      created,
    );
  });
  for (const cur of currencies) {
    createMoneyAccount(sql, companyId, { name: `Cash box – ${cur}`, currency: cur, kind: 'cash' });
  }
  for (const cur of currencies) {
    sql.run(
      `INSERT INTO rates (company_id, currency, per_usd) VALUES (?, ?, ?)`,
      companyId,
      cur,
      DEFAULT_RATES[cur],
    );
  }
  return companyId;
}

function nextCode(sql: Sql, companyId: number, from: number, to: number): string {
  const used = new Set(
    sql
      .all<{ code: string }>(`SELECT code FROM accounts WHERE company_id = ?`, companyId)
      .map((r) => Number(r.code)),
  );
  for (let c = from; c <= to; c++) if (!used.has(c)) return String(c);
  throw badRequest('No free account codes left in this range.');
}

export function createMoneyAccount(
  sql: Sql,
  companyId: number,
  input: { name: string; currency: Currency; kind: string },
): number {
  const code = nextCode(sql, companyId, 1001, 1099);
  return sql.run(
    `INSERT INTO accounts (company_id, code, name, type, role, currency, money_kind, created_at)
     VALUES (?, ?, ?, 'asset', 'money', ?, ?, ?)`,
    companyId,
    code,
    input.name,
    input.currency,
    input.kind,
    nowIso(),
  ).id;
}

export function createExpenseAccount(sql: Sql, companyId: number, name: string): number {
  const code = nextCode(sql, companyId, 6001, 6999);
  return sql.run(
    `INSERT INTO accounts (company_id, code, name, type, role, created_at)
     VALUES (?, ?, ?, 'expense', 'expense', ?)`,
    companyId,
    code,
    name,
    nowIso(),
  ).id;
}

/* -------------------------------------------------------- subscription */

export type SubscriptionState = 'trial' | 'active' | 'expired' | 'suspended';

export interface Subscription {
  state: SubscriptionState;
  trialEndsAt: string;
  paidUntil: string | null;
  /** Last day the company can write data. */
  accessUntil: string;
  daysLeft: number;
  writable: boolean;
}

export function subscriptionOf(company: {
  trial_ends_at: string;
  paid_until: string | null;
  suspended: number;
}): Subscription {
  const t = today();
  const paid = company.paid_until;
  const accessUntil = paid && paid > company.trial_ends_at ? paid : company.trial_ends_at;
  const daysLeft = Math.round(
    (Date.parse(`${accessUntil}T00:00:00Z`) - Date.parse(`${t}T00:00:00Z`)) / 86_400_000,
  );
  let state: SubscriptionState;
  if (company.suspended) state = 'suspended';
  else if (paid && paid >= t) state = 'active';
  else if (company.trial_ends_at >= t) state = 'trial';
  else state = 'expired';
  return {
    state,
    trialEndsAt: company.trial_ends_at,
    paidUntil: paid,
    accessUntil,
    daysLeft,
    writable: state === 'trial' || state === 'active',
  };
}

export function audit(sql: Sql, companyId: number, userId: number | null, action: string, detail?: string) {
  sql.run(
    `INSERT INTO audit_log (company_id, user_id, action, detail, created_at) VALUES (?, ?, ?, ?, ?)`,
    companyId,
    userId,
    action,
    detail ?? null,
    nowIso(),
  );
}
