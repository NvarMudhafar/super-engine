/**
 * The double-entry ledger.
 *
 * Every business action (a booking, a refund, money received or paid, an
 * expense, a transfer) becomes one journal entry made of lines. Each line hits
 * one account, optionally one customer/supplier, in one currency.
 *
 * Invariants enforced here, on every write:
 *
 *  1. Within an entry, the lines of each currency sum to exactly zero. There is
 *     no conversion inside the books: dollars balance against dollars and
 *     dinars against dinars. When one entry spans two currencies (a customer
 *     pays dinars against a dollar debt; dollars are exchanged for dinars), the
 *     "Currency exchange" account takes the other side in each currency. Its
 *     balance, valued in the base currency, is the exchange gain or loss.
 *
 *  2. Each line also carries `base_amount`: its value in the company's base
 *     currency at that day's rate. Rounding is settled per currency so the
 *     base amounts of an entry also sum to exactly zero, which makes the
 *     base-currency trial balance and P&L exact.
 *
 *  3. Nothing is ever edited or deleted. Mistakes are undone by a reversing
 *     entry, so the history stays auditable.
 */
import type { Sql } from './db.ts';
import { CURRENCIES, isCurrency, type Currency } from '../shared/domain.ts';
import { ApiError, badRequest, notFound, nowIso, roundSym } from './util.ts';

export interface Ctx {
  companyId: number;
  userId: number | null;
}

export type EntryKind =
  | 'booking'
  | 'refund'
  | 'receipt'
  | 'payment'
  | 'expense'
  | 'transfer'
  | 'opening'
  | 'journal'
  | 'reversal';

export interface LineInput {
  accountId: number;
  partyId?: number | null;
  currency: Currency;
  /** Hundredths. Debit positive, credit negative. */
  amount: number;
  memo?: string | null;
}

export interface EntryInput {
  date: string;
  kind: EntryKind;
  sourceType?: 'booking' | 'voucher' | null;
  sourceId?: number | null;
  memo?: string | null;
  lines: LineInput[];
  /** Rates for this entry only (units per 1 USD), over the company's current ones. */
  rates?: Partial<Record<Currency, number>> | null;
}

export type AccountRole =
  | 'money'
  | 'receivable'
  | 'payable'
  | 'revenue'
  | 'cost'
  | 'expense'
  | 'equity'
  | 'opening'
  | 'fx';

export interface AccountRow {
  id: number;
  company_id: number;
  code: string;
  name: string;
  type: 'asset' | 'liability' | 'equity' | 'income' | 'expense';
  role: AccountRole;
  currency: Currency | null;
  money_kind: string | null;
  service: string | null;
  system: number;
  archived: number;
}

export interface PartyRow {
  id: number;
  company_id: number;
  kind: 'customer' | 'supplier';
  name: string;
  category: string | null;
  phone: string | null;
  email: string | null;
  notes: string | null;
  archived: number;
  created_at: string;
}

/* ------------------------------------------------------------- lookups */

export function getAccount(sql: Sql, companyId: number, id: number): AccountRow {
  const a = sql.get<AccountRow>(`SELECT * FROM accounts WHERE id = ? AND company_id = ?`, id, companyId);
  if (!a) throw notFound('Account not found.');
  return a;
}

export function systemAccount(sql: Sql, companyId: number, role: AccountRole, service?: string): number {
  const row = service
    ? sql.get<{ id: number }>(
        `SELECT id FROM accounts WHERE company_id = ? AND role = ? AND service = ? AND system = 1`,
        companyId,
        role,
        service,
      )
    : sql.get<{ id: number }>(
        `SELECT id FROM accounts WHERE company_id = ? AND role = ? AND system = 1 ORDER BY code LIMIT 1`,
        companyId,
        role,
      );
  if (!row) throw new ApiError(500, `System account missing: ${role}${service ? `/${service}` : ''}`);
  return row.id;
}

export function getParty(sql: Sql, companyId: number, id: number, kind?: 'customer' | 'supplier'): PartyRow {
  const p = sql.get<PartyRow>(`SELECT * FROM parties WHERE id = ? AND company_id = ?`, id, companyId);
  if (!p || (kind && p.kind !== kind)) throw notFound(kind ? `${kind === 'customer' ? 'Customer' : 'Supplier'} not found.` : 'Not found.');
  return p;
}

/** The control account a party's balance lives in. */
export function controlAccount(sql: Sql, companyId: number, party: PartyRow): number {
  return systemAccount(sql, companyId, party.kind === 'customer' ? 'receivable' : 'payable');
}

export function baseCurrency(sql: Sql, companyId: number): Currency {
  const row = sql.get<{ base_currency: Currency }>(`SELECT base_currency FROM companies WHERE id = ?`, companyId);
  if (!row) throw notFound('Company not found.');
  return row.base_currency;
}

/** Current rates for a company, as units per 1 USD. */
export function companyRates(sql: Sql, companyId: number): Partial<Record<Currency, number>> {
  const out: Partial<Record<Currency, number>> = { USD: 1 };
  for (const r of sql.all<{ currency: Currency; per_usd: number }>(
    `SELECT currency, per_usd FROM rates WHERE company_id = ?`,
    companyId,
  )) {
    out[r.currency] = r.per_usd;
  }
  return out;
}

/** Convert an amount (hundredths) to the base currency at the given rates. */
export function toBase(
  amount: number,
  currency: Currency,
  base: Currency,
  rates: Partial<Record<Currency, number>>,
): number {
  if (currency === base) return amount;
  const from = rates[currency];
  const to = rates[base];
  if (!from || !to) {
    throw badRequest(`Set an exchange rate for ${!from ? currency : base} in Settings → Exchange rates first.`);
  }
  return (amount * to) / from;
}

/* ------------------------------------------------------------- posting */

interface ResolvedLine extends LineInput {
  baseAmount: number;
}

/**
 * Validate and post a journal entry. Returns the entry id.
 * Must be called inside `sql.tx` together with whatever document it belongs to.
 */
export function postEntry(sql: Sql, ctx: Ctx, input: EntryInput): number {
  const lines = input.lines.filter((l) => l.amount !== 0);
  if (lines.length < 2) throw badRequest('An entry needs at least two non-zero lines.');

  const accounts = new Map<number, AccountRow>();
  for (const l of lines) {
    if (!Number.isSafeInteger(l.amount)) throw badRequest('Amounts must be whole hundredths.');
    if (!isCurrency(l.currency)) throw badRequest(`Unknown currency ${String(l.currency)}.`);

    let acct = accounts.get(l.accountId);
    if (!acct) {
      acct = getAccount(sql, ctx.companyId, l.accountId);
      accounts.set(acct.id, acct);
    }
    if (acct.archived) throw badRequest(`Account "${acct.name}" is archived.`);
    if (acct.role === 'money' && acct.currency !== l.currency) {
      throw badRequest(`"${acct.name}" only holds ${acct.currency}.`);
    }

    const isControl = acct.role === 'receivable' || acct.role === 'payable';
    if (isControl) {
      if (!l.partyId) throw badRequest(`Lines on "${acct.name}" need a customer or supplier.`);
      const party = getParty(sql, ctx.companyId, l.partyId);
      const expected = acct.role === 'receivable' ? 'customer' : 'supplier';
      if (party.kind !== expected) throw badRequest(`"${party.name}" is not a ${expected}.`);
    } else if (l.partyId) {
      throw badRequest(`Only customer and supplier accounts take a party.`);
    }
  }

  const sums = new Map<Currency, number>();
  for (const l of lines) sums.set(l.currency, (sums.get(l.currency) ?? 0) + l.amount);
  for (const [cur, sum] of sums) {
    if (sum !== 0) throw badRequest(`Entry does not balance in ${cur} (off by ${sum / 100}).`);
  }

  const base = baseCurrency(sql, ctx.companyId);
  const rates = { ...companyRates(sql, ctx.companyId), ...(input.rates ?? {}), USD: 1 };
  const resolved: ResolvedLine[] = lines.map((l) => ({ ...l, baseAmount: 0 }));

  // Settle rounding per currency: every line but the largest is rounded on
  // its own, and the largest takes whatever makes the currency sum to zero.
  for (const cur of sums.keys()) {
    const group = resolved.filter((l) => l.currency === cur);
    let largest = group[0];
    for (const l of group) if (Math.abs(l.amount) > Math.abs(largest.amount)) largest = l;
    let rest = 0;
    for (const l of group) {
      if (l === largest) continue;
      l.baseAmount = roundSym(toBase(l.amount, cur, base, rates));
      rest += l.baseAmount;
    }
    largest.baseAmount = -rest;
  }

  return insertEntry(sql, ctx, input, resolved);
}

function insertEntry(
  sql: Sql,
  ctx: Ctx,
  header: Omit<EntryInput, 'lines'> & { reversesId?: number },
  lines: ResolvedLine[],
): number {
  const number = sql.next(ctx.companyId, 'journal');
  const { id } = sql.run(
    `INSERT INTO journal_entries
       (company_id, number, date, kind, source_type, source_id, memo, reverses_id, created_by, created_at)
     VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
    ctx.companyId,
    number,
    header.date,
    header.kind,
    header.sourceType ?? null,
    header.sourceId ?? null,
    header.memo ?? null,
    header.reversesId ?? null,
    ctx.userId,
    nowIso(),
  );
  for (const l of lines) {
    sql.run(
      `INSERT INTO journal_lines
         (entry_id, company_id, date, account_id, party_id, currency, amount, base_amount, memo)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      id,
      ctx.companyId,
      header.date,
      l.accountId,
      l.partyId ?? null,
      l.currency,
      l.amount,
      l.baseAmount,
      l.memo ?? null,
    );
  }
  return id;
}

/**
 * Post the exact mirror image of an entry, dated the same day, so the pair
 * nets to zero in every report for every period.
 */
export function reverseEntry(sql: Sql, ctx: Ctx, entryId: number, memo?: string): number {
  const e = sql.get<{
    id: number;
    number: number;
    date: string;
    kind: EntryKind;
    source_type: 'booking' | 'voucher' | null;
    source_id: number | null;
    memo: string | null;
    reversed_by_id: number | null;
  }>(`SELECT * FROM journal_entries WHERE id = ? AND company_id = ?`, entryId, ctx.companyId);
  if (!e) throw notFound('Journal entry not found.');
  if (e.kind === 'reversal') throw badRequest('A reversal cannot itself be reversed.');
  if (e.reversed_by_id) throw badRequest('This entry has already been reversed.');

  const lines = sql.all<{
    account_id: number;
    party_id: number | null;
    currency: Currency;
    amount: number;
    base_amount: number;
    memo: string | null;
  }>(`SELECT * FROM journal_lines WHERE entry_id = ? ORDER BY id`, e.id);

  const reversalId = insertEntry(
    sql,
    ctx,
    {
      date: e.date,
      kind: 'reversal',
      sourceType: e.source_type,
      sourceId: e.source_id,
      memo: memo ?? `Reversal of J-${e.number}${e.memo ? ` (${e.memo})` : ''}`,
      reversesId: e.id,
    },
    lines.map((l) => ({
      accountId: l.account_id,
      partyId: l.party_id,
      currency: l.currency,
      amount: -l.amount,
      baseAmount: -l.base_amount,
      memo: l.memo,
    })),
  );
  sql.run(`UPDATE journal_entries SET reversed_by_id = ? WHERE id = ?`, reversalId, e.id);
  return reversalId;
}

/** Decimal places used to display a currency. */
export function decimals(cur: Currency): number {
  return CURRENCIES[cur].decimals;
}
