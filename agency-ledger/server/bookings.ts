/**
 * Bookings: one sale of one service to one customer, usually bought from one
 * supplier. A booking posts
 *
 *     Dr Customers (customer)      price        Cr Sales – <service>      price
 *     Dr Cost of sales – <service> cost         Cr Suppliers (supplier)   cost
 *
 * in the price and cost currencies respectively (they may differ: a Turkish
 * hotel bought in EUR and sold in USD). Profit per booking is therefore
 * exactly what the P&L shows for it.
 */
import type { Sql } from './db.ts';
import { isCurrency, serviceLabel, type Currency } from '../shared/domain.ts';
import { passportIssue, worstPassportIssue, type Passport, type Segment, type Ticket, type VisaStage } from '../shared/travel.ts';
import { badRequest, notFound, nowIso } from './util.ts';
import {
  controlAccount,
  getParty,
  postEntry,
  reverseEntry,
  systemAccount,
  type Ctx,
  type PartyRow,
} from './ledger.ts';
import type { BookingInput } from './schemas.ts';

export interface BookingRow {
  id: number;
  company_id: number;
  number: number;
  date: string;
  service: string;
  customer_id: number;
  supplier_id: number | null;
  description: string | null;
  passengers: string | null;
  reference: string | null;
  travel_date: string | null;
  return_date: string | null;
  price: number;
  price_currency: Currency;
  cost: number;
  cost_currency: Currency;
  price_base: number;
  cost_base: number;
  refunded_price: number;
  refunded_cost: number;
  refunded_price_base: number;
  refunded_cost_base: number;
  status: 'active' | 'void';
  void_reason: string | null;
  agent_id: number | null;
  entry_id: number | null;
  notes: string | null;
  rates: string | null;
  segments: string | null;
  tickets: string | null;
  passports: string | null;
  visa_status: VisaStage | null;
  visa_status_at: string | null;
  created_by: number | null;
  created_at: string;
  updated_at: string;
}

export function enabledCurrencies(sql: Sql, companyId: number): Currency[] {
  const row = sql.get<{ currencies: string }>(`SELECT currencies FROM companies WHERE id = ?`, companyId);
  return row ? (JSON.parse(row.currencies) as Currency[]) : [];
}

export function assertEnabled(sql: Sql, companyId: number, ...curs: Currency[]) {
  const enabled = enabledCurrencies(sql, companyId);
  for (const c of curs) {
    if (!enabled.includes(c)) throw badRequest(`${c} is not switched on for this company (Settings → Company).`);
  }
}

export function getBooking(sql: Sql, companyId: number, id: number): BookingRow {
  const b = sql.get<BookingRow>(`SELECT * FROM bookings WHERE id = ? AND company_id = ?`, id, companyId);
  if (!b) throw notFound('Booking not found.');
  return b;
}

function memoFor(input: Pick<BookingInput, 'service' | 'description' | 'passengers' | 'reference'>): string {
  const firstPax = input.passengers?.split(/\r?\n|,/)[0]?.trim();
  return [serviceLabel(input.service), input.description, firstPax, input.reference].filter(Boolean).join(' · ');
}

function validate(sql: Sql, ctx: Ctx, input: BookingInput) {
  getParty(sql, ctx.companyId, input.customerId, 'customer');
  const supplier = input.supplierId ? getParty(sql, ctx.companyId, input.supplierId, 'supplier') : null;
  if (input.cost > 0 && !supplier) throw badRequest('Choose the supplier this was bought from, or set the cost to zero.');
  if (input.price === 0 && input.cost === 0) throw badRequest('Enter a selling price.');
  if (input.returnDate && input.travelDate && input.returnDate < input.travelDate) {
    throw badRequest('Return date is before the travel date.');
  }
  if (input.agentId) {
    const agent = sql.get(`SELECT id FROM users WHERE id = ? AND company_id = ?`, input.agentId, ctx.companyId);
    if (!agent) throw badRequest('That sales agent is not part of this company.');
  }
  assertEnabled(sql, ctx.companyId, input.priceCurrency, input.costCurrency);
}

/**
 * The rates a sale was agreed at: only switched-on currencies other than the
 * dollar (which is always 1). Null when none were given.
 */
function saleRates(sql: Sql, companyId: number, input: BookingInput): Partial<Record<Currency, number>> | null {
  if (!input.rates) return null;
  const enabled = enabledCurrencies(sql, companyId);
  const out: Partial<Record<Currency, number>> = {};
  for (const [cur, rate] of Object.entries(input.rates)) {
    if (!isCurrency(cur) || cur === 'USD') continue;
    if (!enabled.includes(cur)) throw badRequest(`${cur} is not switched on for this company (Settings → Company).`);
    out[cur] = rate;
  }
  return Object.keys(out).length ? out : null;
}

function ratesJson(sql: Sql, companyId: number, input: BookingInput): string | null {
  const r = saleRates(sql, companyId, input);
  return r ? JSON.stringify(r) : null;
}

function storedRates(b: { rates: string | null }): Partial<Record<Currency, number>> | null {
  return b.rates ? (JSON.parse(b.rates) as Partial<Record<Currency, number>>) : null;
}

/** Post the sale entry and return its id with the base values of price and cost. */
function postSale(sql: Sql, ctx: Ctx, bookingId: number, input: BookingInput) {
  const customer = getParty(sql, ctx.companyId, input.customerId, 'customer');
  const ar = controlAccount(sql, ctx.companyId, customer);
  const lines = [
    { accountId: ar, partyId: customer.id, currency: input.priceCurrency, amount: input.price },
    {
      accountId: systemAccount(sql, ctx.companyId, 'revenue', input.service),
      currency: input.priceCurrency,
      amount: -input.price,
    },
  ];
  if (input.cost > 0 && input.supplierId) {
    const supplier = getParty(sql, ctx.companyId, input.supplierId, 'supplier');
    lines.push(
      {
        accountId: systemAccount(sql, ctx.companyId, 'cost', input.service),
        currency: input.costCurrency,
        amount: input.cost,
      },
      {
        accountId: controlAccount(sql, ctx.companyId, supplier),
        partyId: supplier.id,
        currency: input.costCurrency,
        amount: -input.cost,
      },
    );
  }
  const entryId = postEntry(sql, ctx, {
    date: input.date,
    kind: 'booking',
    sourceType: 'booking',
    sourceId: bookingId,
    memo: memoFor(input),
    lines,
    rates: saleRates(sql, ctx.companyId, input),
  });
  return { entryId, ...baseValues(sql, entryId) };
}

/** Base-currency value of the customer charge and supplier cost in an entry. */
function baseValues(sql: Sql, entryId: number) {
  const rows = sql.all<{ role: string; base: number }>(
    `SELECT a.role, SUM(l.base_amount) AS base
       FROM journal_lines l JOIN accounts a ON a.id = l.account_id
      WHERE l.entry_id = ? AND a.role IN ('revenue', 'cost')
      GROUP BY a.role`,
    entryId,
  );
  const revenue = rows.find((r) => r.role === 'revenue')?.base ?? 0;
  const cost = rows.find((r) => r.role === 'cost')?.base ?? 0;
  return { priceBase: -revenue, costBase: cost };
}

/** A list for a JSON column: null when empty. */
const listJson = (xs: unknown[] | null | undefined) => (xs && xs.length ? JSON.stringify(xs) : null);
const readList = <T>(s: string | null): T[] => (s ? (JSON.parse(s) as T[]) : []);

/** The trip columns for a save: what was sent, or (left out) what the booking had. */
function tripColumns(input: BookingInput, b?: BookingRow) {
  const keep = <K extends 'segments' | 'tickets' | 'passports'>(k: K) =>
    input[k] === undefined ? (b ? b[k] : null) : listJson(input[k]);
  const visa = input.service !== 'visa' ? null : input.visaStatus ?? (b?.service === 'visa' ? b.visa_status : null) ?? 'received';
  return {
    segments: keep('segments'),
    tickets: keep('tickets'),
    passports: keep('passports'),
    visaStatus: visa,
    visaStatusAt: visa === null ? null : visa === b?.visa_status ? b.visa_status_at : nowIso(),
  };
}

export function createBooking(sql: Sql, ctx: Ctx, input: BookingInput): number {
  return sql.tx(() => {
    validate(sql, ctx, input);
    const number = sql.next(ctx.companyId, 'booking');
    const now = nowIso();
    const trip = tripColumns(input);
    const { id } = sql.run(
      `INSERT INTO bookings
         (company_id, number, date, service, customer_id, supplier_id, description, passengers, reference,
          travel_date, return_date, price, price_currency, cost, cost_currency, price_base, cost_base,
          agent_id, notes, rates, segments, tickets, passports, visa_status, visa_status_at, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ctx.companyId,
      number,
      input.date,
      input.service,
      input.customerId,
      input.supplierId ?? null,
      input.description,
      input.passengers,
      input.reference,
      input.travelDate ?? null,
      input.returnDate ?? null,
      input.price,
      input.priceCurrency,
      input.cost,
      input.costCurrency,
      input.agentId ?? ctx.userId,
      input.notes,
      ratesJson(sql, ctx.companyId, input),
      trip.segments,
      trip.tickets,
      trip.passports,
      trip.visaStatus,
      trip.visaStatusAt,
      ctx.userId,
      now,
      now,
    );
    const posted = postSale(sql, ctx, id, input);
    sql.run(
      `UPDATE bookings SET entry_id = ?, price_base = ?, cost_base = ? WHERE id = ?`,
      posted.entryId,
      posted.priceBase,
      posted.costBase,
      id,
    );
    return id;
  });
}

/** Edit a booking: the old sale entry is reversed and a corrected one posted. */
export function updateBooking(sql: Sql, ctx: Ctx, id: number, input: BookingInput) {
  sql.tx(() => {
    const b = getBooking(sql, ctx.companyId, id);
    if (b.status === 'void') throw badRequest('This booking is void.');
    if (b.refunded_price || b.refunded_cost) {
      throw badRequest('This booking has refunds, so it can no longer be edited. Void it and enter it again instead.');
    }
    validate(sql, ctx, input);
    if (b.entry_id) reverseEntry(sql, ctx, b.entry_id, `Booking ${'B-' + b.number} edited`);
    const posted = postSale(sql, ctx, id, input);
    const trip = tripColumns(input, b);
    sql.run(
      `UPDATE bookings SET
         date = ?, service = ?, customer_id = ?, supplier_id = ?, description = ?, passengers = ?, reference = ?,
         travel_date = ?, return_date = ?, price = ?, price_currency = ?, cost = ?, cost_currency = ?,
         price_base = ?, cost_base = ?, agent_id = ?, notes = ?, rates = ?, entry_id = ?,
         segments = ?, tickets = ?, passports = ?, visa_status = ?, visa_status_at = ?, updated_at = ?
       WHERE id = ?`,
      input.date,
      input.service,
      input.customerId,
      input.supplierId ?? null,
      input.description,
      input.passengers,
      input.reference,
      input.travelDate ?? null,
      input.returnDate ?? null,
      input.price,
      input.priceCurrency,
      input.cost,
      input.costCurrency,
      posted.priceBase,
      posted.costBase,
      input.agentId ?? b.agent_id,
      input.notes,
      ratesJson(sql, ctx.companyId, input),
      posted.entryId,
      trip.segments,
      trip.tickets,
      trip.passports,
      trip.visaStatus,
      trip.visaStatusAt,
      nowIso(),
      id,
    );
  });
}

/** Void: reverse the sale and every refund, keeping the record for the audit trail. */
export function voidBooking(sql: Sql, ctx: Ctx, id: number, reason: string) {
  sql.tx(() => {
    const b = getBooking(sql, ctx.companyId, id);
    if (b.status === 'void') throw badRequest('This booking is already void.');
    const entries = sql.all<{ id: number }>(
      `SELECT id FROM journal_entries
        WHERE company_id = ? AND source_type = 'booking' AND source_id = ?
          AND kind IN ('booking', 'refund') AND reversed_by_id IS NULL`,
      ctx.companyId,
      id,
    );
    for (const e of entries) reverseEntry(sql, ctx, e.id, `Booking B-${b.number} voided: ${reason}`);
    sql.run(
      `UPDATE bookings SET status = 'void', void_reason = ?, updated_at = ? WHERE id = ?`,
      reason,
      nowIso(),
      id,
    );
  });
}

/**
 * A refund credits the customer (in the price currency) and is credited by
 * the supplier (in the cost currency). The two usually differ: what the
 * agency keeps between them, minus any supplier penalty, is its profit on the
 * cancelled sale. Paying the money back out is a separate payment voucher.
 */
export function refundBooking(
  sql: Sql,
  ctx: Ctx,
  id: number,
  input: { date: string; customerAmount: number; supplierAmount: number; note: string | null },
): number {
  return sql.tx(() => {
    const b = getBooking(sql, ctx.companyId, id);
    if (b.status === 'void') throw badRequest('This booking is void.');
    if (input.date < b.date) throw badRequest('A refund cannot be dated before the booking.');
    if (input.customerAmount === 0 && input.supplierAmount === 0) throw badRequest('Enter a refund amount.');
    if (input.customerAmount > b.price - b.refunded_price) {
      throw badRequest('The customer refund is more than what is left of the selling price.');
    }
    if (input.supplierAmount > b.cost - b.refunded_cost) {
      throw badRequest('The supplier refund is more than what is left of the cost.');
    }

    const customer = getParty(sql, ctx.companyId, b.customer_id, 'customer');
    const lines: { accountId: number; partyId?: number; currency: Currency; amount: number }[] = [];
    if (input.customerAmount > 0) {
      lines.push(
        {
          accountId: systemAccount(sql, ctx.companyId, 'revenue', b.service),
          currency: b.price_currency,
          amount: input.customerAmount,
        },
        {
          accountId: controlAccount(sql, ctx.companyId, customer),
          partyId: customer.id,
          currency: b.price_currency,
          amount: -input.customerAmount,
        },
      );
    }
    if (input.supplierAmount > 0) {
      const supplier = getParty(sql, ctx.companyId, b.supplier_id!, 'supplier') as PartyRow;
      lines.push(
        {
          accountId: controlAccount(sql, ctx.companyId, supplier),
          partyId: supplier.id,
          currency: b.cost_currency,
          amount: input.supplierAmount,
        },
        {
          accountId: systemAccount(sql, ctx.companyId, 'cost', b.service),
          currency: b.cost_currency,
          amount: -input.supplierAmount,
        },
      );
    }

    const { id: refundId } = sql.run(
      `INSERT INTO booking_refunds (company_id, booking_id, date, customer_amount, supplier_amount, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
      ctx.companyId,
      id,
      input.date,
      input.customerAmount,
      input.supplierAmount,
      input.note,
      ctx.userId,
      nowIso(),
    );
    const entryId = postEntry(sql, ctx, {
      date: input.date,
      kind: 'refund',
      sourceType: 'booking',
      sourceId: id,
      memo: `Refund on B-${b.number}${input.note ? ` · ${input.note}` : ''}`,
      lines,
      // Valued at the sale's rate, so a full refund takes back exactly what the sale booked.
      rates: storedRates(b),
    });
    const { priceBase, costBase } = baseValues(sql, entryId);
    // In a refund entry revenue is debited and cost credited, so both come back negated.
    sql.run(`UPDATE booking_refunds SET entry_id = ? WHERE id = ?`, entryId, refundId);
    sql.run(
      `UPDATE bookings SET
         refunded_price = refunded_price + ?, refunded_cost = refunded_cost + ?,
         refunded_price_base = refunded_price_base + ?, refunded_cost_base = refunded_cost_base + ?,
         updated_at = ?
       WHERE id = ?`,
      input.customerAmount,
      input.supplierAmount,
      -priceBase,
      -costBase,
      nowIso(),
      id,
    );
    return refundId;
  });
}

/* --------------------------------------------------------------- reads */

export interface BookingFilters {
  from?: string;
  to?: string;
  service?: string;
  customerId?: number;
  supplierId?: number;
  agentId?: number;
  status?: 'active' | 'void' | 'all';
  /** For passport warnings (YYYY-MM-DD). */
  today?: string;
  /** Visas at this stage, or 'open' for those still being worked on. */
  visa?: VisaStage | 'open';
  q?: string;
  limit?: number;
  offset?: number;
}

export function listBookings(sql: Sql, companyId: number, f: BookingFilters) {
  const where = ['b.company_id = ?'];
  const params: (string | number)[] = [companyId];
  if (f.from) (where.push('b.date >= ?'), params.push(f.from));
  if (f.to) (where.push('b.date <= ?'), params.push(f.to));
  if (f.service) (where.push('b.service = ?'), params.push(f.service));
  if (f.customerId) (where.push('b.customer_id = ?'), params.push(f.customerId));
  if (f.supplierId) (where.push('b.supplier_id = ?'), params.push(f.supplierId));
  if (f.agentId) (where.push('b.agent_id = ?'), params.push(f.agentId));
  const status = f.status ?? 'active';
  if (status !== 'all') (where.push('b.status = ?'), params.push(status));
  if (f.visa === 'open') where.push(`b.service = 'visa' AND b.visa_status IN ('received', 'submitted', 'approved')`);
  else if (f.visa) (where.push(`b.service = 'visa' AND b.visa_status = ?`), params.push(f.visa));
  if (f.q) {
    const like = `%${f.q.replace(/[\\%_]/g, (m) => `\\${m}`)}%`;
    where.push(`(b.passengers LIKE ? ESCAPE '\\' OR b.reference LIKE ? ESCAPE '\\' OR b.description LIKE ? ESCAPE '\\'
                 OR c.name LIKE ? ESCAPE '\\' OR CAST(b.number AS TEXT) = ?)`);
    params.push(like, like, like, like, f.q.replace(/^B-/i, ''));
  }
  const from = `FROM bookings b
    JOIN parties c ON c.id = b.customer_id
    LEFT JOIN parties s ON s.id = b.supplier_id
    LEFT JOIN users u ON u.id = b.agent_id
    WHERE ${where.join(' AND ')}`;

  const listed = sql.all<{ passports: string | null; travelDate: string | null; status: string } & Record<string, unknown>>(
    `SELECT b.id, b.number, b.date, b.service, b.status, b.description, b.passengers, b.reference,
            b.visa_status AS visaStatus, b.passports,
            b.travel_date AS travelDate, b.price, b.price_currency AS priceCurrency, b.cost, b.cost_currency AS costCurrency,
            b.refunded_price AS refundedPrice, b.refunded_cost AS refundedCost,
            (b.price_base - b.refunded_price_base) - (b.cost_base - b.refunded_cost_base) AS profitBase,
            b.customer_id AS customerId, c.name AS customerName,
            b.supplier_id AS supplierId, s.name AS supplierName,
            b.agent_id AS agentId, u.name AS agentName
     ${from}
     ORDER BY b.date DESC, b.number DESC
     LIMIT ? OFFSET ?`,
    ...params,
    Math.min(f.limit ?? 100, 500),
    f.offset ?? 0,
  );
  // A warning for a current booking whose passport won't do for the trip; the passports themselves stay on the booking.
  const day = f.today ?? new Date().toISOString().slice(0, 10);
  const rows = listed.map(({ passports, ...r }) => ({
    ...r,
    passportIssue: r.status === 'active' ? worstPassportIssue(readList<Passport>(passports), r.travelDate, day) : null,
  }));

  const count = sql.get<{ n: number; profit: number | null }>(
    `SELECT COUNT(*) AS n,
            SUM((b.price_base - b.refunded_price_base) - (b.cost_base - b.refunded_cost_base)) AS profit
     ${from}`,
    ...params,
  )!;
  const salesByCurrency = sql.all<{ currency: Currency; sales: number }>(
    `SELECT b.price_currency AS currency, SUM(b.price - b.refunded_price) AS sales ${from} GROUP BY b.price_currency`,
    ...params,
  );
  const costsByCurrency = sql.all<{ currency: Currency; costs: number }>(
    `SELECT b.cost_currency AS currency, SUM(b.cost - b.refunded_cost) AS costs ${from} GROUP BY b.cost_currency`,
    ...params,
  );

  const totals: Record<string, { sales: number; costs: number }> = {};
  for (const r of salesByCurrency) (totals[r.currency] ??= { sales: 0, costs: 0 }).sales = r.sales;
  for (const r of costsByCurrency) (totals[r.currency] ??= { sales: 0, costs: 0 }).costs = r.costs;

  return { rows, count: count.n, profitBase: count.profit ?? 0, totals };
}

export function bookingDetail(sql: Sql, companyId: number, id: number, today = new Date().toISOString().slice(0, 10)) {
  const b = getBooking(sql, companyId, id);
  const customer = getParty(sql, companyId, b.customer_id);
  const supplier = b.supplier_id ? getParty(sql, companyId, b.supplier_id) : null;
  const agent = b.agent_id
    ? sql.get<{ id: number; name: string }>(`SELECT id, name FROM users WHERE id = ?`, b.agent_id)
    : null;
  const refunds = sql.all(
    `SELECT r.id, r.date, r.customer_amount AS customerAmount, r.supplier_amount AS supplierAmount, r.note,
            u.name AS createdBy, r.created_at AS createdAt
       FROM booking_refunds r LEFT JOIN users u ON u.id = r.created_by
      WHERE r.booking_id = ? ORDER BY r.date, r.id`,
    id,
  );
  const vouchers = sql.all(
    `SELECT v.id, v.type, v.number, v.date, v.amount, a.currency, a.name AS accountName, v.party_id AS partyId,
            v.applied_currency AS appliedCurrency, v.applied_amount AS appliedAmount, v.status
       FROM vouchers v JOIN accounts a ON a.id = v.money_account_id
      WHERE v.company_id = ? AND v.booking_id = ? ORDER BY v.date, v.id`,
    companyId,
    id,
  );
  const entries = sql.all<{ id: number; number: number; date: string; kind: string; memo: string | null }>(
    `SELECT id, number, date, kind, memo FROM journal_entries
      WHERE company_id = ? AND source_type = 'booking' AND source_id = ? ORDER BY id`,
    companyId,
    id,
  );
  const lines = sql.all(
    `SELECT l.entry_id AS entryId, a.code, a.name AS account, p.name AS party, l.currency, l.amount, l.base_amount AS baseAmount
       FROM journal_lines l JOIN accounts a ON a.id = l.account_id LEFT JOIN parties p ON p.id = l.party_id
      WHERE l.entry_id IN (SELECT id FROM journal_entries WHERE company_id = ? AND source_type = 'booking' AND source_id = ?)
      ORDER BY l.entry_id, l.id`,
    companyId,
    id,
  );
  return {
    booking: {
      id: b.id,
      number: b.number,
      date: b.date,
      service: b.service,
      status: b.status,
      voidReason: b.void_reason,
      description: b.description,
      passengers: b.passengers,
      reference: b.reference,
      travelDate: b.travel_date,
      returnDate: b.return_date,
      price: b.price,
      priceCurrency: b.price_currency,
      cost: b.cost,
      costCurrency: b.cost_currency,
      refundedPrice: b.refunded_price,
      refundedCost: b.refunded_cost,
      profitBase: b.price_base - b.refunded_price_base - (b.cost_base - b.refunded_cost_base),
      notes: b.notes,
      rates: storedRates(b),
      segments: readList<Segment>(b.segments),
      tickets: readList<Ticket>(b.tickets),
      passports: readList<Passport>(b.passports).map((p) => ({ ...p, issue: passportIssue(p.expiry, b.travel_date, today) })),
      visaStatus: b.visa_status,
      visaStatusAt: b.visa_status_at,
      customerId: b.customer_id,
      supplierId: b.supplier_id,
      agentId: b.agent_id,
      createdAt: b.created_at,
      updatedAt: b.updated_at,
    },
    customer: { id: customer.id, name: customer.name, phone: customer.phone, email: customer.email },
    supplier: supplier ? { id: supplier.id, name: supplier.name } : null,
    agent,
    refunds,
    vouchers,
    entries: entries.map((e) => ({ ...e, lines: lines.filter((l) => l.entryId === e.id) })),
  };
}

/** Move a visa application to its next stage (or any stage): no money changes. */
export function setVisaStage(sql: Sql, ctx: Ctx, id: number, stage: VisaStage) {
  const b = getBooking(sql, ctx.companyId, id);
  if (b.service !== 'visa') throw badRequest('Only visa bookings have a visa stage.');
  if (b.status === 'void') throw badRequest('This booking is void.');
  if (b.visa_status === stage) return b;
  sql.run(`UPDATE bookings SET visa_status = ?, visa_status_at = ?, updated_at = ? WHERE id = ?`, stage, nowIso(), nowIso(), id);
  return { ...b, visa_status: stage };
}
