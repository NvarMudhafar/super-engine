/**
 * Bookings: one sale to one customer of one or more items (two tickets on
 * different routes, a hotel and a visa), each with its own service, supplier,
 * price and cost. A booking posts one entry:
 *
 *     Dr Customers (customer)      total price
 *                                               Cr Sales – <item's service>      item price   (each item)
 *     Dr Cost of sales – <service> item cost    Cr Suppliers (item's supplier)   item cost    (each item)
 *
 * Each item is sold in one currency and bought in one (they may differ: a
 * Turkish hotel bought in EUR and sold in USD), and items may differ from each
 * other: a ticket in dollars and a visa in dinars. The customer is then charged
 * once in each currency, and "what's left to pay" and the invoice total are
 * kept per currency, never added together. An item's price and cost are for
 * its whole quantity. Profit per booking, and per service, is exactly what the
 * P&L shows for it.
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
import type { BookingInput, BookingItemInput } from './schemas.ts';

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

export interface ItemRow {
  id: number;
  company_id: number;
  booking_id: number;
  position: number;
  service: string;
  description: string | null;
  passengers: string | null;
  segments: string | null;
  tickets: string | null;
  reference: string | null;
  travel_date: string | null;
  return_date: string | null;
  supplier_id: number | null;
  quantity: number;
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
}

export function bookingItems(sql: Sql, bookingId: number): ItemRow[] {
  return sql.all<ItemRow>(`SELECT * FROM booking_items WHERE booking_id = ? ORDER BY position, id`, bookingId);
}

/** An item to save, its currencies settled. */
type SaleItem = BookingItemInput & { priceCurrency: Currency; costCurrency: Currency };

/** The items a save is about: those sent, or the one the older fields describe. */
export function itemsOf(input: BookingInput): SaleItem[] {
  if (input.items?.length) {
    return input.items.map((i) => ({ ...i, priceCurrency: i.priceCurrency ?? input.priceCurrency, costCurrency: i.costCurrency ?? input.costCurrency }));
  }
  return [
    {
      service: input.service,
      description: input.description,
      passengers: input.passengers,
      // An older app's single item: the booking's flights are its own.
      segments: input.segments,
      tickets: input.tickets,
      reference: input.reference,
      travelDate: input.travelDate ?? null,
      returnDate: input.returnDate ?? null,
      supplierId: input.supplierId ?? null,
      price: input.price,
      priceCurrency: input.priceCurrency,
      cost: input.cost,
      costCurrency: input.costCurrency,
    },
  ];
}

/** Amounts in one currency: never added to another's. */
export interface CurrencyTotal {
  currency: Currency;
  amount: number;
  refunded: number;
}

/** What items come to in each currency, in the order the currencies first appear. */
function totalsBy(items: ItemRow[], side: 'price' | 'cost'): CurrencyTotal[] {
  const out = new Map<Currency, CurrencyTotal>();
  for (const i of items) {
    const currency = i[`${side}_currency`];
    const sum = out.get(currency) ?? { currency, amount: 0, refunded: 0 };
    sum.amount += i[side];
    sum.refunded += i[`refunded_${side}`];
    out.set(currency, sum);
  }
  const all = [...out.values()];
  // A free item's currency is not a total worth showing beside a real one.
  const real = all.filter((s) => s.amount);
  return real.length ? real : all.slice(0, 1);
}

/** The names in a passenger list, one per line or comma. */
const names = (text: string | null | undefined) => (text ?? '').split(/\r?\n|,/).map((s) => s.trim()).filter(Boolean);

/** Everyone on the booking: the booking's own list, or every item's, each name once. */
function allPassengers(input: BookingInput, items: BookingItemInput[]): string | null {
  if (!items.some((i) => i.passengers !== undefined)) return input.passengers;
  const all = [...new Set(items.flatMap((i) => names(i.passengers)))];
  return all.length ? all.join('\n') : input.passengers;
}

/** What the booking row keeps of its items: the totals, and a summary to list and search by. */
function summaryOf(items: SaleItem[]) {
  const one = items.length === 1;
  // The booking's own currencies are the first item's; its price and cost, what is sold in them.
  const priceCurrency = (items.find((i) => i.price) ?? items[0]).priceCurrency;
  const costCurrency = (items.find((i) => i.cost) ?? items[0]).costCurrency;
  const travel = items.map((i) => i.travelDate).filter((d): d is string => !!d).sort();
  const back = items.map((i) => i.returnDate ?? i.travelDate).filter((d): d is string => !!d).sort();
  const refs = [...new Set(items.map((i) => i.reference).filter((r): r is string => !!r))];
  return {
    service: items[0].service,
    supplierId: items.find((i) => i.supplierId)?.supplierId ?? null,
    description: one ? items[0].description : items.map((i) => `${(i.quantity ?? 1) > 1 ? `${i.quantity} × ` : ''}${i.description || serviceLabel(i.service)}`).join(' + '),
    reference: one ? items[0].reference : refs.join(' · ') || null,
    travelDate: one ? items[0].travelDate ?? null : travel[0] ?? null,
    returnDate: one ? items[0].returnDate ?? null : items.length && back.length && back[back.length - 1] !== travel[0] ? back[back.length - 1] : null,
    priceCurrency,
    costCurrency,
    price: items.reduce((a, i) => a + (i.priceCurrency === priceCurrency ? i.price : 0), 0),
    cost: items.reduce((a, i) => a + (i.costCurrency === costCurrency ? i.cost : 0), 0),
  };
}

/** Share a base-currency total among items in proportion to their amounts; the last takes the rounding. */
function splitBase(total: number, amounts: number[]): number[] {
  const sum = amounts.reduce((a, n) => a + n, 0);
  if (!sum) return amounts.map(() => 0);
  let given = 0;
  return amounts.map((n, i) => {
    if (i === amounts.length - 1) return total - given;
    const part = Math.round((total * n) / sum);
    given += part;
    return part;
  });
}

/** Each item's share of the base value posted in its own currency. */
function baseShares(items: SaleItem[], side: 'price' | 'cost', base: BaseValues[]): number[] {
  const out = items.map(() => 0);
  const cur = side === 'price' ? 'priceCurrency' : 'costCurrency';
  for (const b of base) {
    const at = items.flatMap((i, n) => (i[cur] === b.currency && i[side] ? [n] : []));
    splitBase(side === 'price' ? b.priceBase : b.costBase, at.map((n) => items[n][side])).forEach((v, k) => (out[at[k]] = v));
  }
  return out;
}

function writeItems(sql: Sql, ctx: Ctx, bookingId: number, items: SaleItem[], base: BaseValues[], passengers: string | null) {
  // Flights and a quantity left out of a save stay with the item in the same place.
  const before = sql.all<{ segments: string | null; tickets: string | null; quantity: number }>(
    `SELECT segments, tickets, quantity FROM booking_items WHERE booking_id = ? ORDER BY position, id`,
    bookingId,
  );
  sql.run(`DELETE FROM booking_items WHERE booking_id = ?`, bookingId);
  const prices = baseShares(items, 'price', base);
  const costs = baseShares(items, 'cost', base);
  const kept = (n: number) => {
    const q = before[n]?.quantity ?? 1;
    return items[n].price % q || items[n].cost % q ? 1 : q;
  };
  items.forEach((i, n) =>
    sql.run(
      `INSERT INTO booking_items
         (company_id, booking_id, position, service, description, passengers, segments, tickets, reference, travel_date, return_date, supplier_id,
          quantity, price, price_currency, cost, cost_currency, price_base, cost_base)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ctx.companyId,
      bookingId,
      n + 1,
      i.service,
      i.description,
      i.passengers === undefined ? passengers : i.passengers,
      i.segments === undefined ? before[n]?.segments ?? null : listJson(i.segments),
      i.tickets === undefined ? before[n]?.tickets ?? null : listJson(i.tickets),
      i.reference,
      i.travelDate ?? null,
      i.returnDate ?? null,
      i.supplierId ?? null,
      i.quantity ?? kept(n),
      i.price,
      i.priceCurrency,
      i.cost,
      i.costCurrency,
      prices[n],
      costs[n],
    ),
  );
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

function memoFor(input: Pick<BookingInput, 'passengers'>, items: SaleItem[]): string {
  const firstPax = input.passengers?.split(/\r?\n|,/)[0]?.trim();
  const s = summaryOf(items);
  const many = items[0].quantity ?? 1;
  const what = items.length === 1 ? [`${many > 1 ? `${many} × ` : ''}${serviceLabel(s.service)}`, s.description] : [s.description];
  return [...what, firstPax, s.reference].filter(Boolean).join(' · ');
}

function validate(sql: Sql, ctx: Ctx, input: BookingInput, items: SaleItem[]) {
  getParty(sql, ctx.companyId, input.customerId, 'customer');
  for (const item of items) {
    const supplier = item.supplierId ? getParty(sql, ctx.companyId, item.supplierId, 'supplier') : null;
    if (item.cost > 0 && !supplier) throw badRequest('Choose the supplier this was bought from, or set the cost to zero.');
    if (item.price === 0 && item.cost === 0) throw badRequest('Enter a selling price.');
    // The invoice shows the price of one; it has to be a whole amount.
    if (item.quantity && (item.price % item.quantity || item.cost % item.quantity)) {
      throw badRequest('The price and cost must divide evenly by the quantity.');
    }
    if (item.returnDate && item.travelDate && item.returnDate < item.travelDate) {
      throw badRequest('Return date is before the travel date.');
    }
  }
  if (input.agentId) {
    const agent = sql.get(`SELECT id FROM users WHERE id = ? AND company_id = ?`, input.agentId, ctx.companyId);
    if (!agent) throw badRequest('That sales agent is not part of this company.');
  }
  assertEnabled(sql, ctx.companyId, ...new Set(items.flatMap((i) => [i.priceCurrency, i.costCurrency])));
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
function postSale(sql: Sql, ctx: Ctx, bookingId: number, input: BookingInput, items: SaleItem[]) {
  const customer = getParty(sql, ctx.companyId, input.customerId, 'customer');
  const ar = controlAccount(sql, ctx.companyId, customer);
  // The customer is charged once in each currency the items are sold in.
  const charge = new Map<Currency, number>();
  for (const i of items) charge.set(i.priceCurrency, (charge.get(i.priceCurrency) ?? 0) + i.price);
  const lines: { accountId: number; partyId?: number; currency: Currency; amount: number }[] = [...charge].map(([currency, amount]) => ({
    accountId: ar,
    partyId: customer.id,
    currency,
    amount,
  }));
  for (const item of items) {
    lines.push({
      accountId: systemAccount(sql, ctx.companyId, 'revenue', item.service),
      currency: item.priceCurrency,
      amount: -item.price,
    });
    if (item.cost > 0 && item.supplierId) {
      const supplier = getParty(sql, ctx.companyId, item.supplierId, 'supplier');
      lines.push(
        { accountId: systemAccount(sql, ctx.companyId, 'cost', item.service), currency: item.costCurrency, amount: item.cost },
        { accountId: controlAccount(sql, ctx.companyId, supplier), partyId: supplier.id, currency: item.costCurrency, amount: -item.cost },
      );
    }
  }
  const entryId = postEntry(sql, ctx, {
    date: input.date,
    kind: 'booking',
    sourceType: 'booking',
    sourceId: bookingId,
    memo: memoFor(input, items),
    lines,
    rates: saleRates(sql, ctx.companyId, input),
  });
  const base = baseValues(sql, entryId);
  return { entryId, base, ...sumBase(base) };
}

interface BaseValues {
  currency: Currency;
  priceBase: number;
  costBase: number;
}

/** Base-currency value of the sale and its cost in an entry, for each currency in it. */
function baseValues(sql: Sql, entryId: number): BaseValues[] {
  return sql.all<BaseValues>(
    `SELECT l.currency,
            -SUM(CASE WHEN a.role = 'revenue' THEN l.base_amount ELSE 0 END) AS priceBase,
            SUM(CASE WHEN a.role = 'cost' THEN l.base_amount ELSE 0 END) AS costBase
       FROM journal_lines l JOIN accounts a ON a.id = l.account_id
      WHERE l.entry_id = ? AND a.role IN ('revenue', 'cost')
      GROUP BY l.currency`,
    entryId,
  );
}

const sumBase = (base: BaseValues[]) => ({
  priceBase: base.reduce((a, b) => a + b.priceBase, 0),
  costBase: base.reduce((a, b) => a + b.costBase, 0),
});

/** A list for a JSON column: null when empty. */
const listJson = (xs: unknown[] | null | undefined) => (xs && xs.length ? JSON.stringify(xs) : null);
const readList = <T>(s: string | null): T[] => (s ? (JSON.parse(s) as T[]) : []);

/** The trip columns for a save: what was sent, or (left out) what the booking had. */
function tripColumns(input: BookingInput, items: BookingItemInput[], b?: BookingRow) {
  const keep = <K extends 'segments' | 'tickets' | 'passports'>(k: K) => {
    // Flights and tickets: every item's, in order, once the items carry them.
    if (k !== 'passports') {
      const own = items.map((i) => i[k as 'segments' | 'tickets']);
      if (own.some((x) => x != null)) return listJson(own.flatMap((x) => (x ?? []) as unknown[]));
    }
    return input[k] === undefined ? (b ? b[k] : null) : listJson(input[k]);
  };
  // A booking with a visa in it follows the application's stage.
  const hasVisa = items.some((i) => i.service === 'visa');
  const visa = !hasVisa ? null : input.visaStatus ?? b?.visa_status ?? 'received';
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
    const items = itemsOf(input);
    input = { ...input, passengers: allPassengers(input, items) };
    validate(sql, ctx, input, items);
    const sum = summaryOf(items);
    const number = sql.next(ctx.companyId, 'booking');
    const now = nowIso();
    const trip = tripColumns(input, items);
    const { id } = sql.run(
      `INSERT INTO bookings
         (company_id, number, date, service, customer_id, supplier_id, description, passengers, reference,
          travel_date, return_date, price, price_currency, cost, cost_currency, price_base, cost_base,
          agent_id, notes, rates, segments, tickets, passports, visa_status, visa_status_at, created_by, created_at, updated_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, 0, 0, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ctx.companyId,
      number,
      input.date,
      sum.service,
      input.customerId,
      sum.supplierId,
      sum.description,
      input.passengers,
      sum.reference,
      sum.travelDate,
      sum.returnDate,
      sum.price,
      sum.priceCurrency,
      sum.cost,
      sum.costCurrency,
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
    const posted = postSale(sql, ctx, id, input, items);
    sql.run(
      `UPDATE bookings SET entry_id = ?, price_base = ?, cost_base = ? WHERE id = ?`,
      posted.entryId,
      posted.priceBase,
      posted.costBase,
      id,
    );
    writeItems(sql, ctx, id, items, posted.base, input.passengers);
    return id;
  });
}

/** Edit a booking: the old sale entry is reversed and a corrected one posted. */
export function updateBooking(sql: Sql, ctx: Ctx, id: number, input: BookingInput) {
  sql.tx(() => {
    const b = getBooking(sql, ctx.companyId, id);
    if (b.status === 'void') throw badRequest('This booking is void.');
    const had = bookingItems(sql, id);
    if (had.some((i) => i.refunded_price || i.refunded_cost)) {
      throw badRequest('This booking has refunds, so it can no longer be edited. Void it and enter it again instead.');
    }
    // An app that knows one item per booking must not fold several into one.
    if (!input.items?.length && had.length > 1) {
      throw badRequest('This booking has more than one item. Edit it on the website.');
    }
    // Nor one that knows one currency per booking turn dinars into dollars.
    const mixed = had.some((i) => i.price_currency !== had[0].price_currency || i.cost_currency !== had[0].cost_currency);
    if (mixed && input.items?.some((i) => !i.priceCurrency || !i.costCurrency)) {
      throw badRequest('This booking has items in different currencies. Edit it on the website, or update the app.');
    }
    const items = itemsOf(input);
    input = { ...input, passengers: allPassengers(input, items) };
    validate(sql, ctx, input, items);
    const sum = summaryOf(items);
    if (b.entry_id) reverseEntry(sql, ctx, b.entry_id, `Booking ${'B-' + b.number} edited`);
    const posted = postSale(sql, ctx, id, input, items);
    const trip = tripColumns(input, items, b);
    sql.run(
      `UPDATE bookings SET
         date = ?, service = ?, customer_id = ?, supplier_id = ?, description = ?, passengers = ?, reference = ?,
         travel_date = ?, return_date = ?, price = ?, price_currency = ?, cost = ?, cost_currency = ?,
         price_base = ?, cost_base = ?, agent_id = ?, notes = ?, rates = ?, entry_id = ?,
         segments = ?, tickets = ?, passports = ?, visa_status = ?, visa_status_at = ?, updated_at = ?
       WHERE id = ?`,
      input.date,
      sum.service,
      input.customerId,
      sum.supplierId,
      sum.description,
      input.passengers,
      sum.reference,
      sum.travelDate,
      sum.returnDate,
      sum.price,
      sum.priceCurrency,
      sum.cost,
      sum.costCurrency,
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
    writeItems(sql, ctx, id, items, posted.base, input.passengers);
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
 * A refund is for one item: it credits the customer (in the item's price
 * currency) and is credited by the supplier (in its cost currency). The two usually differ: what the
 * agency keeps between them, minus any supplier penalty, is its profit on the
 * cancelled sale. Paying the money back out is a separate payment voucher.
 */
export function refundBooking(
  sql: Sql,
  ctx: Ctx,
  id: number,
  input: { date: string; customerAmount: number; supplierAmount: number; note: string | null; itemId?: number | null },
): number {
  return sql.tx(() => {
    const b = getBooking(sql, ctx.companyId, id);
    if (b.status === 'void') throw badRequest('This booking is void.');
    if (input.date < b.date) throw badRequest('A refund cannot be dated before the booking.');
    if (input.customerAmount === 0 && input.supplierAmount === 0) throw badRequest('Enter a refund amount.');
    const items = bookingItems(sql, id);
    const item = input.itemId ? items.find((i) => i.id === input.itemId) : items.length === 1 ? items[0] : undefined;
    if (!item) throw badRequest(input.itemId ? 'That item is not part of this booking.' : 'Choose which item is being refunded.');
    if (input.customerAmount > item.price - item.refunded_price) {
      throw badRequest('The customer refund is more than what is left of the selling price.');
    }
    if (input.supplierAmount > item.cost - item.refunded_cost) {
      throw badRequest('The supplier refund is more than what is left of the cost.');
    }

    const customer = getParty(sql, ctx.companyId, b.customer_id, 'customer');
    const lines: { accountId: number; partyId?: number; currency: Currency; amount: number }[] = [];
    if (input.customerAmount > 0) {
      lines.push(
        {
          accountId: systemAccount(sql, ctx.companyId, 'revenue', item.service),
          currency: item.price_currency,
          amount: input.customerAmount,
        },
        {
          accountId: controlAccount(sql, ctx.companyId, customer),
          partyId: customer.id,
          currency: item.price_currency,
          amount: -input.customerAmount,
        },
      );
    }
    if (input.supplierAmount > 0) {
      if (!item.supplier_id) throw badRequest('This item has no supplier to refund from.');
      const supplier = getParty(sql, ctx.companyId, item.supplier_id, 'supplier') as PartyRow;
      lines.push(
        {
          accountId: controlAccount(sql, ctx.companyId, supplier),
          partyId: supplier.id,
          currency: item.cost_currency,
          amount: input.supplierAmount,
        },
        {
          accountId: systemAccount(sql, ctx.companyId, 'cost', item.service),
          currency: item.cost_currency,
          amount: -input.supplierAmount,
        },
      );
    }

    const { id: refundId } = sql.run(
      `INSERT INTO booking_refunds (company_id, booking_id, item_id, date, customer_amount, supplier_amount, note, created_by, created_at)
       VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)`,
      ctx.companyId,
      id,
      item.id,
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
      memo: `Refund on B-${b.number}${items.length > 1 ? ` · ${serviceLabel(item.service)}${item.description ? ` ${item.description}` : ''}` : ''}${input.note ? ` · ${input.note}` : ''}`,
      lines,
      // Valued at the sale's rate, so a full refund takes back exactly what the sale booked.
      rates: storedRates(b),
    });
    const { priceBase, costBase } = sumBase(baseValues(sql, entryId));
    // In a refund entry revenue is debited and cost credited, so both come back negated.
    sql.run(`UPDATE booking_refunds SET entry_id = ? WHERE id = ?`, entryId, refundId);
    sql.run(
      `UPDATE bookings SET
         refunded_price = refunded_price + ?, refunded_cost = refunded_cost + ?,
         refunded_price_base = refunded_price_base + ?, refunded_cost_base = refunded_cost_base + ?,
         updated_at = ?
       WHERE id = ?`,
      // The booking's own figures are in its own currencies; the items hold the rest.
      item.price_currency === b.price_currency ? input.customerAmount : 0,
      item.cost_currency === b.cost_currency ? input.supplierAmount : 0,
      -priceBase,
      -costBase,
      nowIso(),
      id,
    );
    sql.run(
      `UPDATE booking_items SET
         refunded_price = refunded_price + ?, refunded_cost = refunded_cost + ?,
         refunded_price_base = refunded_price_base + ?, refunded_cost_base = refunded_cost_base + ?
       WHERE id = ?`,
      input.customerAmount,
      input.supplierAmount,
      -priceBase,
      -costBase,
      item.id,
    );
    return refundId;
  });
}

/* --------------------------------------------------------------- reads */

/** A booking's totals in each currency, and how many things it sold when it is one item. */
export const bookingTotals = (items: ItemRow[]) => ({
  prices: totalsBy(items, 'price'),
  costs: totalsBy(items, 'cost'),
  quantity: items.length === 1 ? items[0].quantity : 1,
});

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
  if (f.service) (where.push('EXISTS (SELECT 1 FROM booking_items i WHERE i.booking_id = b.id AND i.service = ?)'), params.push(f.service));
  if (f.customerId) (where.push('b.customer_id = ?'), params.push(f.customerId));
  if (f.supplierId) (where.push('EXISTS (SELECT 1 FROM booking_items i WHERE i.booking_id = b.id AND i.supplier_id = ?)'), params.push(f.supplierId));
  if (f.agentId) (where.push('b.agent_id = ?'), params.push(f.agentId));
  const status = f.status ?? 'active';
  if (status !== 'all') (where.push('b.status = ?'), params.push(status));
  if (f.visa === 'open') where.push(`b.visa_status IN ('received', 'submitted', 'approved')`);
  else if (f.visa) (where.push(`b.visa_status = ?`), params.push(f.visa));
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

  const listed = sql.all<{ passports: string | null; services: string | null; service: string; travelDate: string | null; status: string } & Record<string, unknown>>(
    `SELECT b.id, b.number, b.date, b.service, b.status, b.description, b.passengers, b.reference,
            b.visa_status AS visaStatus, b.passports,
            (SELECT group_concat(i.service, ',') FROM booking_items i WHERE i.booking_id = b.id) AS services,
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
  const itemsById = new Map<number, ItemRow[]>();
  if (listed.length) {
    const ids = listed.map((r) => r.id as number);
    for (const i of sql.all<ItemRow>(`SELECT * FROM booking_items WHERE booking_id IN (${ids.map(() => '?').join(', ')}) ORDER BY position, id`, ...ids)) {
      const list = itemsById.get(i.booking_id);
      if (list) list.push(i);
      else itemsById.set(i.booking_id, [i]);
    }
  }
  const rows = listed.map(({ passports, services, ...r }) => ({
    ...r,
    ...bookingTotals(itemsById.get(r.id as number) ?? []),
    /** Every item's service, in order; one for most bookings. */
    services: typeof services === 'string' ? services.split(',') : [r.service],
    passportIssue: r.status === 'active' ? worstPassportIssue(readList<Passport>(passports), r.travelDate, day) : null,
  }));

  const count = sql.get<{ n: number; profit: number | null }>(
    `SELECT COUNT(*) AS n,
            SUM((b.price_base - b.refunded_price_base) - (b.cost_base - b.refunded_cost_base)) AS profit
     ${from}`,
    ...params,
  )!;
  const fromItems = from.replace('FROM bookings b', 'FROM bookings b JOIN booking_items x ON x.booking_id = b.id');
  const salesByCurrency = sql.all<{ currency: Currency; sales: number }>(
    `SELECT x.price_currency AS currency, SUM(x.price - x.refunded_price) AS sales ${fromItems} GROUP BY x.price_currency HAVING SUM(x.price) != 0`,
    ...params,
  );
  const costsByCurrency = sql.all<{ currency: Currency; costs: number }>(
    `SELECT x.cost_currency AS currency, SUM(x.cost - x.refunded_cost) AS costs ${fromItems} GROUP BY x.cost_currency HAVING SUM(x.cost) != 0`,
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
    `SELECT r.id, r.item_id AS itemId, r.date, r.customer_amount AS customerAmount, r.supplier_amount AS supplierAmount, r.note,
            i.price_currency AS customerCurrency, i.cost_currency AS supplierCurrency,
            u.name AS createdBy, r.created_at AS createdAt
       FROM booking_refunds r LEFT JOIN booking_items i ON i.id = r.item_id LEFT JOIN users u ON u.id = r.created_by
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
  const items = sql.all<ItemRow & { supplier_name: string | null }>(
    `SELECT i.*, s.name AS supplier_name FROM booking_items i LEFT JOIN parties s ON s.id = i.supplier_id
      WHERE i.booking_id = ? ORDER BY i.position, i.id`,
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
      /** The totals in each currency; one of each for most bookings. */
      ...bookingTotals(items),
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
    /** What was sold, one or more, each in its own currencies; price and cost are for its whole quantity. */
    items: items.map((i) => ({
      id: i.id,
      service: i.service,
      description: i.description,
      passengers: i.passengers,
      segments: readList<Segment>(i.segments),
      tickets: readList<Ticket>(i.tickets),
      reference: i.reference,
      travelDate: i.travel_date,
      returnDate: i.return_date,
      supplierId: i.supplier_id,
      supplierName: i.supplier_name,
      quantity: i.quantity,
      price: i.price,
      priceCurrency: i.price_currency,
      cost: i.cost,
      costCurrency: i.cost_currency,
      refundedPrice: i.refunded_price,
      refundedCost: i.refunded_cost,
      profitBase: i.price_base - i.refunded_price_base - (i.cost_base - i.refunded_cost_base),
    })),
    agent,
    refunds,
    vouchers,
    entries: entries.map((e) => ({ ...e, lines: lines.filter((l) => l.entryId === e.id) })),
  };
}

/** Move a visa application to its next stage (or any stage): no money changes. */
export function setVisaStage(sql: Sql, ctx: Ctx, id: number, stage: VisaStage) {
  const b = getBooking(sql, ctx.companyId, id);
  if (!b.visa_status) throw badRequest('Only visa bookings have a visa stage.');
  if (b.status === 'void') throw badRequest('This booking is void.');
  if (b.visa_status === stage) return b;
  sql.run(`UPDATE bookings SET visa_status = ?, visa_status_at = ?, updated_at = ? WHERE id = ?`, stage, nowIso(), nowIso(), id);
  return { ...b, visa_status: stage };
}
