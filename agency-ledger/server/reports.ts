import type { Sql } from './db.ts';
import { bookingRef, voucherRef, type Currency, type VoucherType } from '../shared/domain.ts';
import { addMonths, badRequest, monthStart, notFound, today, addDays } from './util.ts';
import { baseCurrency, companyRates, postEntry, reverseEntry, toBase, type Ctx } from './ledger.ts';
import { assertEnabled, bookingItems, bookingTotals } from './bookings.ts';
import { passportIssue, type Passport, type PassportIssue } from '../shared/travel.ts';

type ByCurrency = Partial<Record<Currency, number>>;

function add(map: ByCurrency, cur: Currency, amount: number) {
  map[cur] = (map[cur] ?? 0) + amount;
}

/** Value of a set of per-currency amounts in the base currency at today's rates. */
function valueNow(amounts: ByCurrency, base: Currency, rates: Partial<Record<Currency, number>>): number {
  let total = 0;
  for (const [cur, amt] of Object.entries(amounts) as [Currency, number][]) {
    total += Math.round(toBase(amt, cur, base, rates));
  }
  return total;
}

/* -------------------------------------------------------------- accounts */

export function listAccounts(sql: Sql, companyId: number, withBalances: boolean) {
  const accounts = sql.all<{
    id: number;
    code: string;
    name: string;
    type: string;
    role: string;
    currency: Currency | null;
    money_kind: string | null;
    service: string | null;
    system: number;
    archived: number;
  }>(`SELECT * FROM accounts WHERE company_id = ? ORDER BY code`, companyId);
  const balances = new Map<number, ByCurrency>();
  if (withBalances) {
    for (const r of sql.all<{ account_id: number; currency: Currency; total: number }>(
      `SELECT account_id, currency, SUM(amount) AS total FROM journal_lines WHERE company_id = ?
        GROUP BY account_id, currency HAVING SUM(amount) != 0`,
      companyId,
    )) {
      const b = balances.get(r.account_id) ?? {};
      b[r.currency] = r.total;
      balances.set(r.account_id, b);
    }
  }
  const base = baseCurrency(sql, companyId);
  const rates = companyRates(sql, companyId);
  return accounts.map((a) => {
    const bal = balances.get(a.id) ?? {};
    return {
      id: a.id,
      code: a.code,
      name: a.name,
      type: a.type,
      role: a.role,
      currency: a.currency,
      moneyKind: a.money_kind,
      service: a.service,
      system: !!a.system,
      archived: !!a.archived,
      balances: withBalances ? bal : undefined,
      baseValue: withBalances && a.role === 'money' ? safeValue(bal, base, rates) : undefined,
    };
  });
}

function safeValue(amounts: ByCurrency, base: Currency, rates: Partial<Record<Currency, number>>): number | null {
  try {
    return valueNow(amounts, base, rates);
  } catch {
    return null;
  }
}

/* ------------------------------------------------------------- dashboard */

export function dashboard(sql: Sql, companyId: number, opts: { finance: boolean; userId: number }) {
  const t = today();
  const from = monthStart(t);
  const prevFrom = addMonths(from, -1);
  const prevTo = addDays(from, -1);
  const base = baseCurrency(sql, companyId);
  const rates = companyRates(sql, companyId);

  const myBookings = sql.get<{ month: number; today: number }>(
    `SELECT SUM(date >= ?) AS month, SUM(date = ?) AS today FROM bookings
      WHERE company_id = ? AND status = 'active' AND date >= ? AND agent_id = ?`,
    from,
    t,
    companyId,
    from,
    opts.userId,
  )!;

  const recent = sql.all<{ id: number }>(
    `SELECT b.id, b.number, b.date, b.service, b.description, b.passengers, b.price, b.price_currency AS priceCurrency,
            c.name AS customerName, b.status
       FROM bookings b JOIN parties c ON c.id = b.customer_id
      WHERE b.company_id = ? ${opts.finance ? '' : 'AND b.agent_id = ?'}
      ORDER BY b.id DESC LIMIT 8`,
    companyId,
    ...(opts.finance ? [] : [opts.userId]),
  ).map((b) => {
    const { prices, quantity } = bookingTotals(bookingItems(sql, b.id));
    return { ...b, prices, quantity };
  });

  const company = sql.get<{ rates_updated_at: string | null }>(
    `SELECT rates_updated_at FROM companies WHERE id = ?`,
    companyId,
  )!;

  // For the end-of-day handover: the customer payments this user took today,
  // in the currency of the cash box or account the money went into.
  const myReceiptsToday = sql.all<{
    id: number;
    number: number;
    amount: number;
    currency: Currency;
    accountName: string;
    customerName: string | null;
    createdAt: string;
  }>(
    `SELECT v.id, v.number, v.amount, a.currency, a.name AS accountName, p.name AS customerName, v.created_at AS createdAt
       FROM vouchers v
       JOIN accounts a ON a.id = v.money_account_id
       LEFT JOIN parties p ON p.id = v.party_id
      WHERE v.company_id = ? AND v.type = 'receipt' AND v.status = 'active' AND v.date = ? AND v.created_by = ?
      ORDER BY v.id`,
    companyId,
    t,
    opts.userId,
  );
  const myTakingsToday: ByCurrency = {};
  for (const r of myReceiptsToday) add(myTakingsToday, r.currency, r.amount);

  // Trips in the next four months whose passports won't do, and visas still in hand.
  const soon = sql.all<{ id: number; number: number; travel_date: string; passports: string; customer: string }>(
    `SELECT b.id, b.number, b.travel_date, b.passports, c.name AS customer
       FROM bookings b JOIN parties c ON c.id = b.customer_id
      WHERE b.company_id = ? AND b.status = 'active' AND b.passports IS NOT NULL
        AND b.travel_date >= ? AND b.travel_date <= ?
      ORDER BY b.travel_date, b.number`,
    companyId,
    t,
    addDays(t, 120),
  );
  const passportAlerts: { bookingId: number; number: number; customerName: string; travelDate: string; name: string; expiry: string; issue: PassportIssue }[] = [];
  for (const b of soon) {
    for (const p of JSON.parse(b.passports) as Passport[]) {
      const issue = passportIssue(p.expiry, b.travel_date, t);
      if (issue && p.expiry) passportAlerts.push({ bookingId: b.id, number: b.number, customerName: b.customer, travelDate: b.travel_date, name: p.name, expiry: p.expiry, issue });
    }
  }
  const visaRows = sql.all<{ stage: string; n: number }>(
    `SELECT visa_status AS stage, COUNT(*) AS n FROM bookings
      WHERE company_id = ? AND status = 'active' AND visa_status IN ('received', 'submitted', 'approved')
      GROUP BY visa_status`,
    companyId,
  );
  const visas = { received: 0, submitted: 0, approved: 0 } as Record<'received' | 'submitted' | 'approved', number>;
  for (const r of visaRows) visas[r.stage as keyof typeof visas] = r.n;

  const common = {
    today: t,
    passportAlerts: passportAlerts.slice(0, 12),
    visas,
    month: from.slice(0, 7),
    baseCurrency: base,
    myBookingsThisMonth: myBookings.month ?? 0,
    myBookingsToday: myBookings.today ?? 0,
    myReceiptsToday,
    myTakingsToday,
    recentBookings: recent,
    ratesUpdatedAt: company.rates_updated_at,
  };
  if (!opts.finance) return common;

  const periodTotals = (a: string, b: string) => {
    const rows = sql.all<{ role: string; currency: Currency; amount: number; base: number }>(
      `SELECT a.role, l.currency, SUM(l.amount) AS amount, SUM(l.base_amount) AS base
         FROM journal_lines l JOIN accounts a ON a.id = l.account_id
        WHERE l.company_id = ? AND l.date >= ? AND l.date <= ? AND a.role IN ('revenue', 'cost', 'expense', 'fx')
        GROUP BY a.role, l.currency`,
      companyId,
      a,
      b,
    );
    const sales: ByCurrency = {};
    let salesBase = 0;
    let costBase = 0;
    let expenseBase = 0;
    let fxBase = 0;
    for (const r of rows) {
      if (r.role === 'revenue') {
        add(sales, r.currency, -r.amount);
        salesBase -= r.base;
      } else if (r.role === 'cost') costBase += r.base;
      else if (r.role === 'expense') expenseBase += r.base;
      else fxBase -= r.base;
    }
    const grossProfitBase = salesBase - costBase;
    return { sales, salesBase, costBase, expenseBase, grossProfitBase, netProfitBase: grossProfitBase - expenseBase + fxBase };
  };

  const control = (role: 'receivable' | 'payable') => {
    const out: ByCurrency = {};
    for (const r of sql.all<{ currency: Currency; total: number }>(
      `SELECT l.currency, SUM(l.amount) AS total FROM journal_lines l JOIN accounts a ON a.id = l.account_id
        WHERE l.company_id = ? AND a.role = ? GROUP BY l.currency HAVING SUM(l.amount) != 0`,
      companyId,
      role,
    )) {
      out[r.currency] = role === 'receivable' ? r.total : -r.total;
    }
    return out;
  };

  const money = listAccounts(sql, companyId, true).filter((a) => a.role === 'money' && !a.archived);
  const cashBase = money.reduce((s, a) => s + (a.baseValue ?? 0), 0);

  // Item by item, so a hotel sold with a ticket counts as a hotel.
  const byService = sql.all<{ service: string; n: number; salesBase: number; profitBase: number }>(
    `SELECT i.service, COUNT(*) AS n,
            SUM(i.price_base - i.refunded_price_base) AS salesBase,
            SUM((i.price_base - i.refunded_price_base) - (i.cost_base - i.refunded_cost_base)) AS profitBase
       FROM booking_items i JOIN bookings b ON b.id = i.booking_id
      WHERE b.company_id = ? AND b.status = 'active' AND b.date >= ? AND b.date <= ?
      GROUP BY i.service ORDER BY salesBase DESC`,
    companyId,
    from,
    t,
  );

  const debtorRows = sql.all<{ party_id: number; name: string; phone: string | null; currency: Currency; total: number }>(
    `SELECT l.party_id, p.name, p.phone, l.currency, SUM(l.amount) AS total
       FROM journal_lines l JOIN parties p ON p.id = l.party_id
      WHERE l.company_id = ? AND p.kind = 'customer'
      GROUP BY l.party_id, l.currency HAVING SUM(l.amount) != 0`,
    companyId,
  );
  // The phone is for the app's WhatsApp reminder.
  const debtors = new Map<number, { id: number; name: string; phone: string | null; balances: ByCurrency; value: number }>();
  for (const r of debtorRows) {
    const d = debtors.get(r.party_id) ?? { id: r.party_id, name: r.name, phone: r.phone, balances: {}, value: 0 };
    d.balances[r.currency] = r.total;
    debtors.set(r.party_id, d);
  }
  for (const d of debtors.values()) d.value = safeValue(d.balances, base, rates) ?? 0;
  const topDebtors = [...debtors.values()]
    .filter((d) => d.value > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 6);
  // Customers the agency owes money to: usually after a refund, sometimes an advance.
  const customersOwed = [...debtors.values()]
    .map((d) => {
      const owed: ByCurrency = {};
      for (const [cur, v] of Object.entries(d.balances) as [Currency, number][]) if (v < 0) owed[cur] = -v;
      return { id: d.id, name: d.name, balances: owed, value: safeValue(owed, base, rates) ?? 0 };
    })
    .filter((d) => Object.keys(d.balances).length > 0)
    .sort((a, b) => b.value - a.value)
    .slice(0, 8);

  const counts = sql.get<{ month: number; today: number }>(
    `SELECT SUM(date >= ?) AS month, SUM(date = ?) AS today FROM bookings
      WHERE company_id = ? AND status = 'active' AND date >= ?`,
    from,
    t,
    companyId,
    from,
  )!;

  const receivables = control('receivable');
  const payables = control('payable');
  return {
    ...common,
    bookingsThisMonth: counts.month ?? 0,
    bookingsToday: counts.today ?? 0,
    thisMonth: periodTotals(from, t),
    lastMonth: periodTotals(prevFrom, prevTo),
    receivables,
    receivablesBase: safeValue(receivables, base, rates),
    payables,
    payablesBase: safeValue(payables, base, rates),
    moneyAccounts: money.map((a) => ({
      id: a.id,
      name: a.name,
      currency: a.currency,
      moneyKind: a.moneyKind,
      balance: a.currency ? (a.balances?.[a.currency] ?? 0) : 0,
      baseValue: a.baseValue,
    })),
    cashBase,
    // "Enter the money you have now" is done once any starting balance has been
    // entered for a cash box, bank or wallet, even zero (which posts nothing).
    cashStarted: cashBase !== 0 || !!sql.get(`SELECT 1 FROM audit_log WHERE company_id = ? AND action = 'account.opening' LIMIT 1`, companyId),
    salesByService: byService,
    topDebtors,
    customersOwed,
  };
}

/* ---------------------------------------------------------- profit & loss */

interface PlRow {
  accountId: number;
  code: string;
  name: string;
  byCurrency: ByCurrency;
  base: number;
}

export function profitAndLoss(sql: Sql, companyId: number, from: string, to: string) {
  if (from > to) throw badRequest('The start date is after the end date.');
  const rows = sql.all<{
    id: number;
    code: string;
    name: string;
    role: 'revenue' | 'cost' | 'expense';
    currency: Currency;
    amount: number;
    base: number;
  }>(
    `SELECT a.id, a.code, a.name, a.role, l.currency, SUM(l.amount) AS amount, SUM(l.base_amount) AS base
       FROM journal_lines l JOIN accounts a ON a.id = l.account_id
      WHERE l.company_id = ? AND l.date >= ? AND l.date <= ? AND a.role IN ('revenue', 'cost', 'expense')
      GROUP BY a.id, l.currency
      ORDER BY a.code`,
    companyId,
    from,
    to,
  );
  const section = (role: 'revenue' | 'cost' | 'expense') => {
    const flip = role === 'revenue' ? -1 : 1;
    const byAccount = new Map<number, PlRow>();
    const total: { byCurrency: ByCurrency; base: number } = { byCurrency: {}, base: 0 };
    for (const r of rows.filter((x) => x.role === role)) {
      const row = byAccount.get(r.id) ?? { accountId: r.id, code: r.code, name: r.name, byCurrency: {}, base: 0 };
      add(row.byCurrency, r.currency, flip * r.amount);
      row.base += flip * r.base;
      add(total.byCurrency, r.currency, flip * r.amount);
      total.base += flip * r.base;
      byAccount.set(r.id, row);
    }
    return { rows: [...byAccount.values()].filter((r) => r.base !== 0 || Object.values(r.byCurrency).some((v) => v !== 0)), total };
  };
  const income = section('revenue');
  const cost = section('cost');
  const expenses = section('expense');

  const fx = sql.get<{ base: number | null }>(
    `SELECT SUM(l.base_amount) AS base FROM journal_lines l JOIN accounts a ON a.id = l.account_id
      WHERE l.company_id = ? AND l.date >= ? AND l.date <= ? AND a.role = 'fx'`,
    companyId,
    from,
    to,
  )!;
  const fxBase = -(fx.base ?? 0);

  const minus = (a: ByCurrency, b: ByCurrency): ByCurrency => {
    const out: ByCurrency = { ...a };
    for (const [cur, v] of Object.entries(b) as [Currency, number][]) out[cur] = (out[cur] ?? 0) - v;
    return out;
  };
  const grossProfit = {
    byCurrency: minus(income.total.byCurrency, cost.total.byCurrency),
    base: income.total.base - cost.total.base,
  };
  const operatingProfit = {
    byCurrency: minus(grossProfit.byCurrency, expenses.total.byCurrency),
    base: grossProfit.base - expenses.total.base,
  };
  // What refunds left with the agency: the supplier gave back more than the
  // customer got back (both at the sale's rate). Already inside the figures
  // above; reported on its own so the owner can see it.
  const refundsKept =
    sql.get<{ kept: number | null }>(
      `SELECT -SUM(l.base_amount) AS kept
         FROM journal_lines l
         JOIN journal_entries e ON e.id = l.entry_id
         JOIN accounts a ON a.id = l.account_id
        WHERE e.company_id = ? AND e.kind = 'refund' AND e.reversed_by_id IS NULL
          AND e.date >= ? AND e.date <= ? AND a.role IN ('revenue', 'cost')`,
      companyId,
      from,
      to,
    )?.kept ?? 0;
  const currencies = [...new Set(rows.map((r) => r.currency))].sort();
  return {
    from,
    to,
    baseCurrency: baseCurrency(sql, companyId),
    currencies,
    income,
    cost,
    grossProfit,
    expenses,
    operatingProfit,
    exchangeResult: fxBase,
    netProfit: operatingProfit.base + fxBase,
    refundsKept,
  };
}

/* ---------------------------------------------------------- trial balance */

export function trialBalance(sql: Sql, companyId: number, asOf: string) {
  const rows = sql.all<{
    id: number;
    code: string;
    name: string;
    type: string;
    role: string;
    currency: Currency;
    amount: number;
    base: number;
  }>(
    `SELECT a.id, a.code, a.name, a.type, a.role, l.currency, SUM(l.amount) AS amount, SUM(l.base_amount) AS base
       FROM journal_lines l JOIN accounts a ON a.id = l.account_id
      WHERE l.company_id = ? AND l.date <= ?
      GROUP BY a.id, l.currency
     HAVING SUM(l.amount) != 0 OR SUM(l.base_amount) != 0
      ORDER BY a.code, l.currency`,
    companyId,
    asOf,
  );
  const totals: Partial<Record<Currency, { debit: number; credit: number }>> = {};
  let baseDebit = 0;
  let baseCredit = 0;
  for (const r of rows) {
    const t = (totals[r.currency] ??= { debit: 0, credit: 0 });
    if (r.amount > 0) t.debit += r.amount;
    else t.credit -= r.amount;
    if (r.base > 0) baseDebit += r.base;
    else baseCredit -= r.base;
  }
  const balanced =
    baseDebit === baseCredit && Object.values(totals).every((t) => t!.debit === t!.credit);
  return {
    asOf,
    baseCurrency: baseCurrency(sql, companyId),
    rows: rows.map((r) => ({
      accountId: r.id,
      code: r.code,
      name: r.name,
      type: r.type,
      role: r.role,
      currency: r.currency,
      debit: r.amount > 0 ? r.amount : 0,
      credit: r.amount < 0 ? -r.amount : 0,
      baseDebit: r.base > 0 ? r.base : 0,
      baseCredit: r.base < 0 ? -r.base : 0,
    })),
    totals,
    baseDebit,
    baseCredit,
    balanced,
  };
}

/* ------------------------------------------------------------ sales report */

/** `x` is the row counted: the booking, or (by service and supplier) each item of it. */
const GROUPS = {
  service: { key: 'x.service', label: 'x.service', items: true },
  agent: { key: 'b.agent_id', label: "COALESCE(u.name, 'No agent')", items: false },
  customer: { key: 'b.customer_id', label: 'c.name', items: false },
  supplier: { key: 'x.supplier_id', label: "COALESCE(s.name, 'No supplier')", items: true },
  month: { key: "substr(b.date, 1, 7)", label: "substr(b.date, 1, 7)", items: false },
} as const;
export type SalesGroup = keyof typeof GROUPS;

export function salesSummary(sql: Sql, companyId: number, from: string, to: string, groupBy: SalesGroup) {
  const g = GROUPS[groupBy];
  const from_ = (items: boolean) => `FROM bookings b
      ${items ? 'JOIN booking_items x ON x.booking_id = b.id' : 'JOIN bookings x ON x.id = b.id'}
      JOIN parties c ON c.id = b.customer_id
      LEFT JOIN parties s ON s.id = x.supplier_id
      LEFT JOIN users u ON u.id = b.agent_id
     WHERE b.company_id = ? AND b.status = 'active' AND b.date >= ? AND b.date <= ?`;
  const rows = sql.all<{ key: string | number | null; label: string; n: number; salesBase: number; costBase: number }>(
    `SELECT ${g.key} AS key, ${g.label} AS label, COUNT(*) AS n,
            SUM(x.price_base - x.refunded_price_base) AS salesBase,
            SUM(x.cost_base - x.refunded_cost_base) AS costBase
       ${from_(g.items)}
      GROUP BY ${g.key}`,
    companyId,
    from,
    to,
  );
  const perCurrency = sql.all<{ key: string | number | null; currency: Currency; sales: number }>(
    // Always from the items: one booking can be sold in two currencies.
    `SELECT ${g.key} AS key, x.price_currency AS currency, SUM(x.price - x.refunded_price) AS sales
       ${from_(true)}
      GROUP BY ${g.key}, x.price_currency HAVING SUM(x.price) != 0`,
    companyId,
    from,
    to,
  );
  const out = rows.map((r) => {
    const sales: ByCurrency = {};
    for (const p of perCurrency) if (p.key === r.key) sales[p.currency] = p.sales;
    const profitBase = r.salesBase - r.costBase;
    return {
      key: r.key,
      label: r.label,
      bookings: r.n,
      sales,
      salesBase: r.salesBase,
      costBase: r.costBase,
      profitBase,
      margin: r.salesBase ? profitBase / r.salesBase : null,
    };
  });
  out.sort((a, b) => (groupBy === 'month' ? String(a.key).localeCompare(String(b.key)) : b.profitBase - a.profitBase));
  const total = out.reduce(
    (t, r) => ({
      bookings: t.bookings + r.bookings,
      salesBase: t.salesBase + r.salesBase,
      costBase: t.costBase + r.costBase,
      profitBase: t.profitBase + r.profitBase,
    }),
    { bookings: 0, salesBase: 0, costBase: 0, profitBase: 0 },
  );
  return { from, to, groupBy, baseCurrency: baseCurrency(sql, companyId), rows: out, total };
}

/* --------------------------------------------------------- journal (day book) */

export function journalList(
  sql: Sql,
  companyId: number,
  f: { from?: string; to?: string; kind?: string; limit?: number; offset?: number },
) {
  const where = ['e.company_id = ?'];
  const params: (string | number)[] = [companyId];
  if (f.from) (where.push('e.date >= ?'), params.push(f.from));
  if (f.to) (where.push('e.date <= ?'), params.push(f.to));
  if (f.kind) (where.push('e.kind = ?'), params.push(f.kind));
  const entries = sql.all<{
    id: number;
    number: number;
    date: string;
    kind: string;
    memo: string | null;
    source_type: string | null;
    source_id: number | null;
    reverses_id: number | null;
    reversed_by_id: number | null;
    created_by: string | null;
    created_at: string;
    booking_number: number | null;
    voucher_type: VoucherType | null;
    voucher_number: number | null;
  }>(
    `SELECT e.id, e.number, e.date, e.kind, e.memo, e.source_type, e.source_id, e.reverses_id, e.reversed_by_id,
            u.name AS created_by, e.created_at,
            b.number AS booking_number, v.type AS voucher_type, v.number AS voucher_number
       FROM journal_entries e
       LEFT JOIN users u ON u.id = e.created_by
       LEFT JOIN bookings b ON e.source_type = 'booking' AND b.id = e.source_id
       LEFT JOIN vouchers v ON e.source_type = 'voucher' AND v.id = e.source_id
      WHERE ${where.join(' AND ')}
      ORDER BY e.date DESC, e.id DESC LIMIT ? OFFSET ?`,
    ...params,
    Math.min(f.limit ?? 50, 200),
    f.offset ?? 0,
  );
  const { n } = sql.get<{ n: number }>(`SELECT COUNT(*) AS n FROM journal_entries e WHERE ${where.join(' AND ')}`, ...params)!;
  const ids = entries.map((e) => e.id);
  const lines = ids.length
    ? sql.all<{ entry_id: number; code: string; account: string; party: string | null; currency: Currency; amount: number; base_amount: number; memo: string | null }>(
        `SELECT l.entry_id, a.code, a.name AS account, p.name AS party, l.currency, l.amount, l.base_amount, l.memo
           FROM journal_lines l JOIN accounts a ON a.id = l.account_id LEFT JOIN parties p ON p.id = l.party_id
          WHERE l.entry_id IN (${ids.map(() => '?').join(',')}) ORDER BY l.entry_id, l.id`,
        ...ids,
      )
    : [];
  return {
    count: n,
    entries: entries.map((e) => ({
      id: e.id,
      number: e.number,
      date: e.date,
      kind: e.kind,
      memo: e.memo,
      ref:
        e.booking_number != null
          ? bookingRef(e.booking_number)
          : e.voucher_type && e.voucher_number != null
            ? voucherRef(e.voucher_type, e.voucher_number)
            : null,
      link:
        e.source_type === 'booking'
          ? `/bookings/${e.source_id}`
          : e.source_type === 'voucher'
            ? `/cash/vouchers/${e.source_id}`
            : null,
      reversesId: e.reverses_id,
      reversedById: e.reversed_by_id,
      createdBy: e.created_by,
      createdAt: e.created_at,
      lines: lines
        .filter((l) => l.entry_id === e.id)
        .map((l) => ({
          code: l.code,
          account: l.account,
          party: l.party,
          currency: l.currency,
          debit: l.amount > 0 ? l.amount : 0,
          credit: l.amount < 0 ? -l.amount : 0,
          baseAmount: l.base_amount,
          memo: l.memo,
        })),
    })),
  };
}

export function postManualJournal(
  sql: Sql,
  ctx: Ctx,
  input: {
    date: string;
    memo: string;
    lines: { accountId: number; partyId?: number | null; currency: Currency; debit: number; credit: number; memo: string | null }[];
  },
): number {
  return sql.tx(() => {
    const lines = input.lines.map((l, i) => {
      if (l.debit && l.credit) throw badRequest(`Line ${i + 1}: enter a debit or a credit, not both.`);
      if (!l.debit && !l.credit) throw badRequest(`Line ${i + 1}: enter an amount.`);
      return { accountId: l.accountId, partyId: l.partyId ?? null, currency: l.currency, amount: l.debit - l.credit, memo: l.memo };
    });
    assertEnabled(sql, ctx.companyId, ...new Set(lines.map((l) => l.currency)));
    return postEntry(sql, ctx, { date: input.date, kind: 'journal', memo: input.memo, lines });
  });
}

/** Only hand-made entries are reversed directly; documents are voided from their own page. */
export function reverseManualEntry(sql: Sql, ctx: Ctx, id: number): number {
  return sql.tx(() => {
    const e = sql.get<{ kind: string }>(`SELECT kind FROM journal_entries WHERE id = ? AND company_id = ?`, id, ctx.companyId);
    if (!e) throw notFound('Journal entry not found.');
    if (e.kind !== 'journal' && e.kind !== 'opening') {
      throw badRequest('This entry belongs to a booking or voucher — void it from there instead.');
    }
    return reverseEntry(sql, ctx, id);
  });
}

/* ------------------------------------------------------------- debt age */

/** Days owed: 0–30, 31–60, 61–90, over 90. */
export const AGE_BUCKETS = [30, 60, 90] as const;

/**
 * What each customer owes, split by how long it has been owed. Payments and
 * credits settle the oldest debts first; a payment made ahead settles the next
 * debts. Deleted or edited postings (and their reversals) are left out, so a
 * corrected booking counts once, from its date.
 */
export function receivablesAging(sql: Sql, companyId: number, day = today()) {
  const lines = sql.all<{ partyId: number; name: string; phone: string | null; currency: Currency; date: string; amount: number }>(
    `SELECT l.party_id AS partyId, p.name, p.phone, l.currency, e.date, l.amount
       FROM journal_lines l
       JOIN journal_entries e ON e.id = l.entry_id
       JOIN accounts a ON a.id = l.account_id
       JOIN parties p ON p.id = l.party_id
      WHERE l.company_id = ? AND a.role = 'receivable' AND p.kind = 'customer'
        AND e.reversed_by_id IS NULL AND e.reverses_id IS NULL
      ORDER BY l.party_id, l.currency, e.date, e.id, l.id`,
    companyId,
  );
  const base = baseCurrency(sql, companyId);
  const rates = companyRates(sql, companyId);
  const ageOf = (date: string) => Math.round((Date.parse(`${day}T00:00:00Z`) - Date.parse(`${date}T00:00:00Z`)) / 86_400_000);
  const bucketOf = (age: number) => (age <= AGE_BUCKETS[0] ? 0 : age <= AGE_BUCKETS[1] ? 1 : age <= AGE_BUCKETS[2] ? 2 : 3);

  type Row = { partyId: number; name: string; phone: string | null; currency: Currency; total: number; buckets: [number, number, number, number]; oldest: string; days: number };
  const rows: Row[] = [];
  let i = 0;
  while (i < lines.length) {
    const { partyId, name, phone, currency } = lines[i];
    const open: { date: string; left: number }[] = [];
    let ahead = 0; // paid before it was owed
    for (; i < lines.length && lines[i].partyId === partyId && lines[i].currency === currency; i++) {
      const { amount, date } = lines[i];
      if (amount > 0) {
        const used = Math.min(ahead, amount);
        ahead -= used;
        if (amount - used > 0) open.push({ date, left: amount - used });
      } else {
        let credit = -amount;
        while (credit > 0 && open.length) {
          const take = Math.min(credit, open[0].left);
          open[0].left -= take;
          credit -= take;
          if (open[0].left === 0) open.shift();
        }
        ahead += credit;
      }
    }
    if (!open.length) continue;
    const buckets: [number, number, number, number] = [0, 0, 0, 0];
    for (const o of open) buckets[bucketOf(ageOf(o.date))] += o.left;
    const total = buckets.reduce((s, x) => s + x, 0);
    rows.push({ partyId, name, phone, currency, total, buckets, oldest: open[0].date, days: ageOf(open[0].date) });
  }
  const value = (r: Row, from: number) => toBase(r.buckets.slice(from).reduce((s, x) => s + x, 0), r.currency, base, rates);
  // Longest and largest overdue first.
  rows.sort((a, b) => value(b, 3) - value(a, 3) || value(b, 1) - value(a, 1) || value(b, 0) - value(a, 0));
  const totals: Record<string, { total: number; buckets: [number, number, number, number] }> = {};
  for (const r of rows) {
    const t = (totals[r.currency] ??= { total: 0, buckets: [0, 0, 0, 0] });
    t.total += r.total;
    r.buckets.forEach((x, k) => (t.buckets[k] += x));
  }
  return { today: day, baseCurrency: base, buckets: AGE_BUCKETS, rows, totals };
}
